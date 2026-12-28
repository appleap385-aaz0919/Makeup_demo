// Buttons over the photo must never overlap, in every combination of photo states.
import assert from 'node:assert/strict';
import {browserTask,pause} from './browser-test.mjs';
import {startStaticServer} from './static-server.mjs';
const local=process.env.HWASAEK_URL?null:await startStaticServer();
const site=new URL(process.env.HWASAEK_URL||local.url);
const overlaps=`(()=>{
  const ids=['upload-button','compare-view','original-button','photo-big-button','zoom-controls','zoom-fit-button','looks-button','add-look','split-handle'];
  const boxes=ids.map(id=>{const e=document.getElementById(id);if(!e)return null;const r=e.getBoundingClientRect();return {id,r,visible:!e.closest('[hidden]')&&r.width>0&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden'};}).filter(b=>b?.visible);
  const view=document.querySelector('.portrait-viewport').getBoundingClientRect(),hits=[];
  for(const b of boxes)if(b.id!=='split-handle'&&(b.r.left<view.left-1||b.r.right>view.right+1||b.r.top<view.top-1||b.r.bottom>view.bottom+1))hits.push(b.id+' leaves the photo');
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i].r,b=boxes[j].r;if(a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom)hits.push(boxes[i].id+' × '+boxes[j].id);}
  return hits;})()`;
try{
await browserTask(async({send,evaluate,navigate,errors})=>{
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('hwasaek.onboarding.v1','seen');sessionStorage.setItem('hwasaek.intro.v1','seen')"});
  const failures=[];let checked=0;
  for(const lang of ['ko','es'])for(const [w,h] of [[320,568],[360,640],[390,844]]){
    await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:true});
    await navigate(`${site.href}?lang=${lang}`);
    for(let i=0;i<900&&!await evaluate("typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment?.status==='ready'");i++)await pause(100);
    await evaluate("selectTab('hair');document.querySelectorAll('#quick-swatches .quick-swatch')[5].click();document.getElementById('add-look').click();selectTab('lip');document.querySelectorAll('#quick-swatches .quick-swatch')[3].click();document.getElementById('add-look').click()");
    for(const compare of [false,true])for(const big of [false,true])for(const zoomed of [false,true])for(const original of compare?[false,true]:[false]){
      await evaluate(`setEditorView(${big?"'photo'":"'normal'"});setComparison(${compare});photoZoom.reset(false);${zoomed?"document.getElementById('photo-zoom-in').click();photoZoom.focus(.5,.6,2.4);":''}${original?"document.getElementById('original-button').click();":''}`);
      await pause(450);
      const hits=await evaluate(overlaps);checked++;
      if(hits.length)failures.push(`${lang} ${w}x${h} compare=${compare} big=${big} zoomed=${zoomed} original=${original}: ${hits.join(', ')}`);
      if(original)await evaluate("document.getElementById('original-button').click()");
    }
  }
  assert.deepEqual(failures,[],'Photo buttons overlap:\n'+failures.join('\n'));

  // Dragging the panel's top edge settles on the nearest view; a tap on the grip expands.
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await navigate(`${site.href}?lang=ko`);
  for(let i=0;i<900&&!await evaluate("typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment?.status==='ready'");i++)await pause(100);
  const center=selector=>evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`);
  const drag=async(selector,dy)=>{const p=await center(selector);await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});for(let i=1;i<=8;i++){await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x,y:p.y+dy*i/8}]});await pause(16);}await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(350);return evaluate('editorView');};
  const tap=async selector=>{const p=await center(selector);await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(350);return evaluate('editorView');};
  assert.equal(await evaluate("getComputedStyle(document.getElementById('panel-handle')).display!=='none'"),true,'The collapsed panel shows a drag grip');
  assert.equal(await drag('#panel-handle',-150),'colors','Dragging the grip up opens all colors');
  assert.equal(await drag('#sheet-title',150),'normal','Dragging the sheet bar down folds it');
  assert.equal(await drag('#panel-handle',100),'photo','Dragging down from normal enlarges the photo');
  assert.equal(await drag('#panel-handle',-100),'normal','Dragging up from photo big returns to normal');
  assert.equal(await drag('#panel-handle',-20),'normal','A short drag does not change the view');
  assert.equal(await tap('#panel-handle'),'colors','Tapping the grip opens all colors');
  assert.equal(await tap('#sheet-close'),'normal');
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});

  // Lens size grows the colored iris outward (circle-lens look); the default stays as before.
  const ring=`(()=>{const c=document.getElementById('rendered-photo').getContext('2d'),i=livePhoto.irises[0],r=Math.max(i.rx,i.ry);let s=0;for(let a=0;a<24;a++){const t=a/24*Math.PI*2,d=c.getImageData(Math.round(i.center.x+Math.cos(t)*r*1.15),Math.round(i.center.y+Math.sin(t)*r*1.15),1,1).data;s+=d[0]+d[1]+d[2];}return s/24/3;})()`;
  await evaluate("selectTab('eyes');selectEyeTool('lens');mutate(()=>{state.eyes.lensColor=MakeupPalettes.lens[8];state.eyes.lensSize=0;})");
  const outsideDefault=await evaluate(ring);
  await evaluate("const r=document.getElementById('lens-size');r.value=100;r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}))");
  assert.equal(await evaluate("state.eyes.lensSize"),100);
  assert.equal(await evaluate("document.getElementById('lens-size-value').textContent"),'+25%');
  const outsideLarge=await evaluate(ring);
  assert(outsideLarge<outsideDefault-15,`A larger lens covers the white just outside the iris (${outsideDefault.toFixed(0)} → ${outsideLarge.toFixed(0)})`);
  await evaluate("document.getElementById('undo-button').click()");
  assert.equal(await evaluate("state.eyes.lensSize"),0,'Undo restores the lens size');
  assert.deepEqual(errors,[]);
  console.log(`PASS: photo buttons stay apart in ${checked} combinations (ko/es, 320-390px); panel drag settles on photo/normal/colors; lens size enlarges the iris.`);
});
}finally{await local?.close();}
