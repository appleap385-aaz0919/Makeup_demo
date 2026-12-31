// The salon card in every language and technique: nothing cut off, overlapping or untranslated,
// and the words say what the photo shows. Also matching brows, on the real sample.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserTask,pause} from './browser-test.mjs';
import {startStaticServer} from './static-server.mjs';
const local=process.env.HWASAEK_URL?null:await startStaticServer();
const site=new URL(process.env.HWASAEK_URL||local.url),out='screenshots/salon';await mkdir(out,{recursive:true});
try{await browserTask(async({send,evaluate,navigate,errors})=>{
  const waitFor=async(x,seconds=120)=>{for(let i=0;i<seconds*10;i++){if(await evaluate(x))return;await pause(100);}assert.fail('Timed out: '+x);};
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('hwasaek.onboarding.v1','seen')"});
  await send('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:1,mobile:true});
  await navigate(site.href);await waitFor("document.getElementById('web-intro')?.open",15);await evaluate("document.getElementById('web-intro-start').click()");
  await waitFor("Boolean(livePhoto)&&photoAssessment?.status==='ready'");
  // Record each line of text with its box while the real card is drawn.
  await evaluate(`window.__card=hair=>{const by=n=>n?hairs.find(c=>c.name===n):null,s={...clone(initial.hair),...hair,color:by(hair.color),color2:by(hair.color2)};
    const lines=[],proto=CanvasRenderingContext2D.prototype,real=proto.fillText;
    proto.fillText=function(t,x,y,...r){const m=this.measureText(t);if(this.canvas.width===1080)lines.push({t:String(t),x,y,r:x+m.width,top:y-m.actualBoundingBoxAscent,bottom:y+m.actualBoundingBoxDescent});return real.call(this,t,x,y,...r);};
    let canvas;try{canvas=HwasaekShare.salonCard(s);}finally{proto.fillText=real;}
    return {size:[canvas.width,canvas.height],lines,url:canvas.toDataURL('image/jpeg',.85)};};0`);
  const cases={
    solid:{color:'애쉬 그레이',intensity:80},
    ombre:{style:'ombre',color2:'애쉬 베이지',intensity2:80,position:45},
    ombreTwo:{style:'ombre',color:'다크 브라운',intensity:55,color2:'플래티넘 블론드',intensity2:90,position:30},
    root:{style:'root',color:'와인 레드',intensity:75,color2:'소프트 블랙',intensity2:70,position:45},
    underneath:{style:'underneath',color2:'라벤더',intensity2:85,position:70},
    split:{style:'split',color:'딥 그린',intensity:80,color2:'핑크 베이지',intensity2:80},
  };
  const said={},problems=[],expect=(ok,message)=>{if(!ok)problems.push(message);};
  for(const language of ['ko','en','ja','zh-CN','es']){
    await evaluate(`HwasaekI18n.setLanguage(${JSON.stringify(language)})`);await pause(150);
    for(const [name,hair] of Object.entries(cases)){
      const card=await evaluate(`__card(${JSON.stringify(hair)})`),where=`${language} ${name}`;
      await writeFile(`${out}/${language}-${name}.jpg`,Buffer.from(card.url.split(',')[1],'base64'));
      assert.deepEqual(card.size,[1080,1350],where);
      for(const line of card.lines){
        expect(line.r<=1040&&line.bottom<=1330,`${where}: inside the card: ${line.t}`);
        expect(!line.t.includes('…'),`${where}: not cut short: ${line.t}`);
        if(language!=='ko')expect(!/[가-힣]/.test(line.t),`${where}: translated: ${line.t}`);
      }
      for(const [i,a] of card.lines.entries())for(const b of card.lines.slice(i+1))expect(a.r<=b.x||b.r<=a.x||a.bottom<=b.top||b.bottom<=a.top,`${where}: no overlap: ${a.t} / ${b.t}`);
      if(language==='ko')said[name]=card.lines.map(line=>line.t).join('\n');
    }
  }
  assert.deepEqual(problems,[],'Card text');
  await evaluate("HwasaekI18n.setLanguage('ko')");
  for(const [name,words] of Object.entries({solid:['애쉬 그레이','#92949D','진하기 80%','밝기(레벨) 8~9','검은 머리에서 탈색: 2~3회 필요할 수 있어요'],ombre:['그라데이션','원래 머리','시술하지 않아요','애쉬 베이지','진하기 80%','밝기(레벨) 8~9'],root:['뿌리 염색','기장','뿌리','소프트 블랙','이마 높이까지 색이 달라요'],underneath:['밑단 투톤','밑단','라벤더'],split:['좌우 반반','왼쪽','오른쪽','사진에 보이는 왼쪽과 오른쪽이에요']}))
    for(const word of words)assert(said[name].includes(word),`${name} card says ${word}: ${said[name]}`);
  // The named place follows the photo: the line at the chin reads as the jawline.
  assert.deepEqual(await evaluate(`(()=>{const e=livePhoto.hairExtent,at=y=>hairPlace({style:'ombre',position:(y-e.eyes)/(e.bottom-e.eyes)*100});return [at(e.eyes+10),at(e.chin),at(e.chin+(e.chin-e.forehead)*.45),at(e.bottom)];})()`),['귀','턱선','어깨','가슴']);

  // A gradient over natural hair can go on a card, from the button to the preview.
  await evaluate("state=clone(initial);selectTab('hair');chooseColor(hairs.find(c=>c.name==='애쉬 베이지'));selectHairStyle('ombre');document.getElementById('save-open').click()");
  assert.equal(await evaluate("document.getElementById('sheet-salon').disabled"),false,'A gradient over natural hair makes a card');
  await evaluate("document.getElementById('sheet-salon').click()");await waitFor("document.getElementById('card-dialog').open&&document.getElementById('card-preview').naturalWidth===1080",30);
  await evaluate("document.getElementById('card-close').click()");await pause(300);

  // Matching brows: same color beside natural hair colors, a neutral one beside vivid colors.
  const brow=await evaluate(`(()=>{const out={};for(const color of palettes.hair){state=clone(initial);state.hair.color=color;out[color.name]=browMatch()?.name||null;}return out;})()`);
  const vivid={'와인 레드':'로즈 브라운','라벤더':'토프','딥 블루':'차콜','딥 그린':'차콜'};
  assert.equal(Object.keys(brow).length,24);for(const [hair,match] of Object.entries(brow))assert.equal(match,vivid[hair]||hair,`Brow for ${hair}`);
  const rules=await evaluate(`(()=>{const h=n=>hairs.find(c=>c.name===n),t=x=>{state=clone(initial);Object.assign(state.hair,x);return browMatch()?.name||null;};
    return {natural:t({style:'ombre',color2:h('밀크티')}),top:t({style:'ombre',color:h('초콜릿'),color2:h('밀크티')}),root:t({style:'root',color:h('밀크티'),color2:h('다크 브라운')}),split:t({style:'split',color:h('밀크티'),color2:h('초콜릿')}),custom:t({color:{code:'CUSTOM',name:'직접 고른 색상',hex:'#123456'}})};})()`);
  assert.deepEqual(rules,{natural:null,top:'초콜릿',root:'다크 브라운',split:null,custom:null});
  await evaluate("state=clone(initial);history=[];selectTab('hair');chooseColor(hairs.find(c=>c.name==='밀크티'));setEditorView('colors');document.getElementById('brow-match').click()");
  assert.deepEqual(await evaluate("[state.eyes.browColor.name,state.eyes.browIntensity,document.getElementById('brow-match').disabled,document.getElementById('brow-match-text').textContent]"),['밀크티',60,true,'눈썹을 머리색에 맞췄어요']);
  assert(await evaluate("document.getElementById('brow-match').getBoundingClientRect().height>=44"),'Touch size');
  await evaluate("document.getElementById('undo-button').click()");assert.equal(await evaluate("state.eyes.browColor===null&&!document.getElementById('brow-match').disabled&&state.hair.color.name==='밀크티'"),true,'Undo brings the brows back');
  assert.deepEqual(errors,[]);
  console.log('Salon card and matching brows verified.');
});}finally{await local?.close();}
