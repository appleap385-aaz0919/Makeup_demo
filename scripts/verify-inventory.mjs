// Feature and palette inventory. The owner's rule: an improvement or a UI change never drops an
// existing feature or palette color without their approval. This check lists every palette color
// and every control the editor offers, per part and per tool, and compares the list with the saved
// baseline. Anything missing fails the check unless scripts/inventory-moves.json records an
// approved move or rename for it. Additions pass and are listed.
//   npm run verify:inventory            compare with the baseline
//   npm run verify:inventory -- --update write the current list as the new baseline (only after the
//                                        owner approved every difference it reports)
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {browserTask,pause} from './browser-test.mjs';
import {startStaticServer} from './static-server.mjs';

const baselinePath=new URL('./inventory-baseline.json',import.meta.url);
const movesPath=new URL('./inventory-moves.json',import.meta.url);
const update=process.argv.includes('--update');
const local=process.env.HWASAEK_URL?null:await startStaticServer();
const site=new URL(process.env.HWASAEK_URL||local.url);

// Runs in the page. Text is normalized so that counts such as "(48)" or "24가지" do not count as changes.
const collectors=`
  window.__inv={
    norm:t=>String(t||'').replace(/\\s+/g,' ').replace(/\\s*\\(\\d+\\)$/,'').trim(),
    visible:e=>Boolean(e.offsetParent||e.getClientRects().length),
    label(e){
      if(e.id){const l=document.querySelector('label[for="'+e.id+'"]');if(l)return this.norm(l.textContent);}
      return this.norm(e.getAttribute('aria-label')||e.closest('label')?.textContent||e.textContent||e.title);
    },
    view(root){
      const r=root?document.querySelector(root):document;const out={choices:[],options:[],ranges:[],switches:[],colorInputs:0,swatches:0};
      for(const e of r.querySelectorAll('button,[role=tab],[role=switch],a[href]')){
        if(!this.visible(e)||e.closest('.swatch-grid,.quick-swatches,#brow-palette,#liner-palette'))continue;
        if(e.matches('.swatch,.quick-swatch'))continue;
        const t=e.getAttribute('role')==='switch'?null:this.norm(e.textContent||e.getAttribute('aria-label'));
        if(e.getAttribute('role')==='switch')out.switches.push(this.label(e));else if(t)out.choices.push(t);
      }
      for(const s of r.querySelectorAll('select'))if(this.visible(s))for(const o of s.options)out.options.push(this.norm(o.text));
      for(const i of r.querySelectorAll('input[type=range]'))if(this.visible(i))out.ranges.push(this.label(i));
      for(const i of r.querySelectorAll('input[type=color]'))if(this.visible(i))out.colorInputs++;
      out.swatches=[...r.querySelectorAll('.swatch,.quick-swatch,.detail-palette button')].filter(e=>this.visible(e)).length;
      for(const k of ['choices','options','ranges','switches'])out[k]=[...new Set(out[k])].sort();
      return out;
    }
  };`;

async function collect({evaluate,send,navigate}){
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('hwasaek.onboarding.v1','seen')"});
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await navigate(site.href);
  for(let i=0;i<100;i++){if(await evaluate("Boolean(document.getElementById('web-intro')?.open)")){await evaluate("document.getElementById('web-intro-start').click()");break;}await pause(100);}
  for(let i=0;i<1800;i++){if(await evaluate("typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment?.status==='ready'"))break;await pause(100);}
  assert.equal(await evaluate("photoAssessment?.status"),'ready','The sample photo must finish analysis');
  await evaluate(collectors);

  const palettesNow=await evaluate(`(()=>{
    const row=c=>[c.name,c.hex.toLowerCase(),c.finish||''].join('|');
    const out={};
    for(const [k,v] of Object.entries(palettes))out[k]=v.map(row).sort();
    for(const k of ['lens','liner','brow'])out[k]=MakeupPalettes[k].map(row).sort();
    return out;})()`);

  // Every interactive element the page holds, hidden dialogs included, keyed by id or by its words.
  const controls=await evaluate(`(()=>{const out=new Set();
    for(const e of document.querySelectorAll('button,a[href],input,select,[role=switch],[role=tab],[role=menuitem]')){
      if(e.closest('.swatch-grid,.quick-swatches,#brow-palette,#liner-palette,#looks-list,#library-list'))continue;
      if(e.matches('.swatch,.quick-swatch'))continue;
      const words=__inv.label(e);out.add(e.id?e.tagName.toLowerCase()+'#'+e.id:e.tagName.toLowerCase()+':'+words);}
    return [...out].sort();})()`);

  // What each part and tool offers, folded and opened.
  const views={};
  const viewOf=async key=>{
    await evaluate("setEditorView('normal')");await pause(350);
    const folded=await evaluate("__inv.view('#quick-bar')");
    await evaluate("setEditorView('colors')");await pause(450);
    const sheet=await evaluate("__inv.view('#editor-panel')");
    await evaluate("setEditorView('normal')");await pause(300);
    views[key]={folded,sheet};
  };
  for(const tab of ['foundation','lip','blush','hair']){await evaluate(`selectTab(${JSON.stringify(tab)})`);await viewOf(tab);}
  await evaluate("selectTab('foundation');skinTool='moles';render()");
  await evaluate("setEditorView('colors')");await pause(450);
  views['foundation:moles']={sheet:await evaluate("__inv.view('#editor-panel')")};
  await evaluate("setEditorView('normal');skinTool='foundation';render()");
  await evaluate("state.eyes.liner=true;state.eyes.lashes=true;state.eyes.aegyo=true;render()");
  for(const tool of ['shadow','liner','brow','lashes','aegyo','lens']){await evaluate(`selectTab('eyes');selectEyeTool(${JSON.stringify(tool)})`);await viewOf('eyes:'+tool);}

  // The save sheet and the photo overlay hold features too.
  await evaluate("selectTab('hair')");
  const overlay=await evaluate("[...document.querySelectorAll('.overlay-chip')].map(e=>e.id+':'+__inv.label(e)).sort()");
  return {palettes:palettesNow,controls,views,overlay};
}

function diff(base,now,moves){
  // An approved move counts only while the feature is really at its destination.
  const has=key=>{const [trail,item]=key.split(' :: ');const list=trail.split(' > ').reduce((node,k)=>node?.[k],now);return Array.isArray(list)&&list.includes(item);};
  const approved=new Set(moves.filter(m=>m.to.every(has)).map(m=>m.from));const missing=[],added=[];
  const walk=(a,b,trail)=>{
    if(Array.isArray(a)){const bs=new Set(b||[]);for(const x of a){const key=trail+' :: '+x;if(!bs.has(x)&&!approved.has(key))missing.push(key);}
      const as=new Set(a);for(const x of b||[])if(!as.has(x))added.push(trail+' :: '+x);return;}
    if(a&&typeof a==='object'){for(const k of Object.keys(a))walk(a[k],b?.[k],trail?trail+' > '+k:k);return;}
    if(typeof a==='number'&&typeof b==='number'&&b<a&&!approved.has(trail))missing.push(`${trail} :: ${a} → ${b}`);
  };
  walk(base,now,'');return {missing,added};
}

try{
  await browserTask(async tools=>{
    const now=await collect(tools);
    const counts=Object.fromEntries(Object.entries(now.palettes).map(([k,v])=>[k,v.length]));
    console.log('Palettes:',JSON.stringify(counts));
    console.log('Controls:',now.controls.length,'· Views:',Object.keys(now.views).join(', '));
    if(update){await writeFile(baselinePath,JSON.stringify(now,null,1)+'\n');console.log('Baseline written.');return;}
    const base=JSON.parse(await readFile(baselinePath,'utf8'));
    const moves=JSON.parse(await readFile(movesPath,'utf8')).moves||[];
    const {missing,added}=diff(base,now,moves);
    if(added.length)console.log('Added (allowed):\n  '+added.join('\n  '));
    if(missing.length){console.error('Missing (needs the owner\'s approval and an entry in scripts/inventory-moves.json):\n  '+missing.join('\n  '));process.exitCode=1;}
    else console.log('Inventory check passed: nothing from the baseline is missing.');
  });
}finally{await local?.close();}
