// Hair techniques as people use them: removing a color, tied-hair photos, applied looks, focus,
// the guide line, slot names per language and pictures that leave the screen. On the real models.
import assert from 'node:assert/strict';
import {browserTask,pause} from './browser-test.mjs';
import {startStaticServer} from './static-server.mjs';
const local=process.env.HWASAEK_URL?null:await startStaticServer();
const site=new URL(process.env.HWASAEK_URL||local.url);
try{await browserTask(async({send,evaluate,navigate,errors})=>{
  const waitFor=async(x,seconds=120)=>{for(let i=0;i<seconds*10;i++){if(await evaluate(x))return;await pause(100);}assert.fail('Timed out: '+x);};
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('hwasaek.onboarding.v1','seen')"});
  await send('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:1,mobile:true});
  await navigate(site.href);await waitFor("document.getElementById('web-intro')?.open",15);await evaluate("document.getElementById('web-intro-start').click()");
  await waitFor("Boolean(livePhoto)&&photoAssessment?.status==='ready'");
  await evaluate(`window.H=n=>hairs.find(c=>c.name===n);window.px=()=>{const c=document.getElementById('rendered-photo'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<d.length;i+=148)h=(h*31+d[i]*7+d[i+1]*3+d[i+2]+d[i+3])|0;return h;};
    window.toastText=()=>document.querySelector('.toast').textContent;window.photo=async f=>usePhotoFile(new File([await(await fetch(f)).blob()],'a',{type:f.endsWith('png')?'image/png':'image/jpeg'}));0`);

  // A picture that leaves the screen waits for the finished edge, and never longer than its limit.
  await evaluate("livePhoto.settled(20000)");assert.equal(await evaluate("livePhoto.edge!==undefined&&!livePhoto.edgePending"),true,'The hair edge arrives');
  assert.equal(await evaluate(`(async()=>{const r=Object.create(Object.getPrototypeOf(livePhoto));r.edgePending=true;r.edgeReady=new Promise(()=>{});const a=performance.now();await r.settled(200);return performance.now()-a<2000;})()`),true,'A lost edge never blocks saving');

  // Back to one color, 없음 really clears the hair.
  await evaluate("selectTab('hair')");const bare=await evaluate('px()');
  await evaluate("chooseColor(H('실버'));selectHairStyle('ombre');hairSlot='color';chooseColor(H('초콜릿'));selectHairStyle('solid')");
  assert.notEqual(await evaluate('px()'),bare);await evaluate('chooseColor(null)');
  assert.deepEqual(await evaluate("[px(),hasEffect('hair'),document.getElementById('hair-guide').hidden,document.getElementById('reset-all').disabled]"),[bare,false,true,true],'None after a gradient leaves the natural hair and nothing to reset');

  // Focus stays on the pressed technique and slot.
  await evaluate("setEditorView('colors')");
  for(const selector of ['#hair-style-chips button:nth-child(2)','#hair-slots button:nth-child(1)'])assert.equal(await evaluate(`(()=>{const q=document.querySelector('${selector}');q.focus();q.click();return document.activeElement===document.querySelector('${selector}');})()`),true,'Focus stays: '+selector);
  await evaluate("setEditorView('normal')");

  // The guide line stays inside the photo area, also when zoomed in.
  for(const zoom of [1,3]){
    await evaluate(`photoZoom.focus(.5,.7,${zoom});0`);await pause(400);
    const line=await evaluate("(()=>{showHairLine();const l=document.getElementById('hair-line');if(l.hidden)return 'hidden';const a=l.getBoundingClientRect(),s=l.firstChild.getBoundingClientRect(),v=document.querySelector('.preview-section .portrait-viewport').getBoundingClientRect();return a.left>=v.left-1&&a.right<=v.right+1&&a.top>=v.top&&a.top<=v.bottom&&s.left>=v.left&&s.top>=v.top-1;})()");
    assert(line===true||line==='hidden',`Guide line inside the photo at zoom ${zoom}`);if(zoom===1)assert.equal(line,true,'Guide line shows');
  }

  // Pressing a part glides the photo to it: from any panel height, after a pinch or a button zoom, and while comparing.
  await evaluate(`window.glide=async tab=>{const width=()=>document.getElementById('rendered-photo').getBoundingClientRect().width,a=width(),seen=[];document.getElementById('tab-'+tab).click();const t=performance.now();while(performance.now()-t<520){await new Promise(requestAnimationFrame);seen.push(width());}
    const z=seen.at(-1),far=Math.abs(z-a);return {ratio:z/a,smooth:seen.filter(v=>Math.abs(v-a)>far*.05&&Math.abs(v-z)>far*.05).length>=3};};0`);
  const usual="state=clone(initial);if(comparisonMode)document.getElementById('compare-view').click();setEditorView('normal');selectTab('foundation');";
  for(const [name,setup] of Object.entries({plain:'','after + button':"document.getElementById('photo-zoom-in').click()",comparing:"document.getElementById('compare-view').click()",'two-color hair':"state.hair.style='split';state.hair.color2=H('실버');render()",'color sheet':"setEditorView('colors')"})){
    await evaluate(usual+setup);await pause(500);const heights=new Set();
    for(const [tab,closer] of [['lip',true],['blush',false],['eyes',true],['hair',false]]){
      const move=await evaluate(`glide('${tab}')`);assert(move.smooth,`${name}: the photo glides to ${tab}`);assert(closer?move.ratio>1.1:move.ratio<.9,`${name}: ${tab} view ${move.ratio}`);
      if(name==='plain')heights.add(await evaluate("document.querySelector('.preview-section .portrait-viewport').clientHeight"));
    }
    if(name==='plain')assert.equal(heights.size,1,'Tabs keep the photo area the same size');
  }
  // A view set by hand stays while the same part is edited.
  await evaluate(usual+"selectTab('lip')");await pause(450);await evaluate("document.getElementById('photo-zoom-out').click()");await pause(450);
  assert.equal(await evaluate("(()=>{const a=photoZoom.scale;chooseColor(palettes.lip[2]);setEditorView('colors');setEditorView('normal');return Math.abs(photoZoom.scale-a)<.01;})()"),true,'Editing keeps a hand-set view');
  // Comparing a gradient keeps the ends in view.
  await evaluate(usual+"state.hair.style='ombre';state.hair.color2=H('실버');selectTab('hair')");await pause(450);
  assert.equal(await evaluate("(()=>{const a=photoZoom.scale;document.getElementById('compare-view').click();const same=Math.abs(photoZoom.scale-a)<.01;document.getElementById('compare-view').click();return same;})()"),true,'Comparing keeps the hair ends in view');
  await evaluate(usual+"state.hair.style='ombre';selectTab('hair')");

  // Slot names read as places on the hair, not as directions.
  const slots={ko:['위','아래'],en:['Top','Ends'],ja:['上','下'],'zh-CN':['上','下'],es:['Arriba','Puntas'],};
  for(const [language,names] of [...Object.entries(slots),['ko',slots.ko]]){
    await evaluate(`HwasaekI18n.setLanguage('${language}');render()`);await pause(120);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('#quick-slots .slot-label')].map(n=>n.textContent)"),names,'Slot names in '+language);
  }
  assert.equal(await evaluate("HwasaekLooks.lookName({...clone(initial),hair:{...clone(initial.hair),style:'ombre',color2:H('애쉬 베이지')}})"),'그라데이션 · 원래 머리 → 애쉬 베이지');
  assert.equal(await evaluate("HwasaekLooks.lookName({...clone(initial),lip:{...clone(initial.lip),color:palettes.lip[0]},hair:{...clone(initial.hair),style:'ombre',color2:H('애쉬 베이지')}})"),await evaluate("'그라데이션 · 원래 머리 → 애쉬 베이지 · '+palettes.lip[0].name"),'Looks that differ in the lips read differently');

  // A gradient carried to a tied-hair photo shows one color; that color is the one being edited.
  await evaluate("state=clone(initial);Object.assign(state.hair,{style:'ombre',color:H('초콜릿'),intensity:80,color2:H('라벤더'),intensity2:80});render();photo('scripts/fixtures/tied-portrait.png')");
  await waitFor("Boolean(livePhoto)&&photoAssessment?.status==='ready'&&!sampleMode&&!livePhoto.edgePending");
  await evaluate("hairSlot='color2';selectTab('hair')");
  assert.match(await evaluate('toastText()'),/한 가지 색으로/,'Says why one color shows');
  assert.deepEqual(await evaluate("[hairLocked('ombre'),document.getElementById('quick-slots').hidden,document.getElementById('quick-name').textContent,/초콜릿 80%/.test(document.getElementById('look-summary').textContent)]"),[true,true,'초콜릿',true]);
  let before=await evaluate('px()');await evaluate("chooseColor(H('플래티넘 블론드'))");assert.notEqual(await evaluate('px()'),before,'A tapped color shows on the photo');
  before=await evaluate('px()');await evaluate("(()=>{const q=document.getElementById('quick-strength');q.value=15;q.dispatchEvent(new Event('input',{bubbles:true}));})()");await pause(200);assert.notEqual(await evaluate('px()'),before,'The strength slider shows on the photo');
  await evaluate('chooseColor(null)');assert.equal(await evaluate("hasEffect('hair')"),false,'None clears it');
  // Applying a gradient look here keeps the reason on screen instead of the usual message.
  await evaluate("notify('');state=withDefaults({hair:{style:'ombre',color2:H('라벤더')}});render();notifyApplied('이 룩으로 바꿨어요.')");assert.match(await evaluate('toastText()'),/한 가지 색으로/);
  await evaluate("state=clone(initial);render();notifyApplied('이 룩으로 바꿨어요.')");assert.equal(await evaluate('toastText()'),'이 룩으로 바꿨어요.');
  // Hair that was not found at all is a different message.
  assert.equal(await evaluate("(()=>{const was=photoAssessment;photoAssessment={...was,available:{...was.available,hair:false}};state.hair.style='ombre';state.hair.color2=H('라벤더');const shown=hairShownInOneColor();photoAssessment=was;return shown;})()"),false);
  assert.deepEqual(errors,[]);
  console.log('Hair techniques in use verified.');
});}finally{await local?.close();}
