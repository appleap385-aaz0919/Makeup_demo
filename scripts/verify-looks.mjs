// Looks, library, save sheet and resume. Runs the real sample model in local Chrome.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {browserTask,pause} from './browser-test.mjs';
import {startStaticServer} from './static-server.mjs';
// Without HWASAEK_URL, serve this checkout in-process for the duration of the check.
const local=process.env.HWASAEK_URL?null:await startStaticServer();
const site=new URL(process.env.HWASAEK_URL||local.url);
const out='screenshots/looks';await mkdir(out,{recursive:true});
try{
await browserTask(async({send,evaluate,navigate,errors})=>{
  const shot=async name=>{await evaluate("document.getElementById('toast').classList.remove('visible')");await pause(250);await writeFile(`${out}/${name}.png`,Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));};
  const waitFor=async(expression,seconds=60)=>{for(let i=0;i<seconds*10;i++){if(await evaluate(expression))return;await pause(100);}assert.fail('Timed out: '+expression);};
  const idb=key=>evaluate(`new Promise(resolve=>{const r=indexedDB.open('hwasaek',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>{const g=r.result.transaction('kv').objectStore('kv').get(${JSON.stringify(key)});g.onsuccess=()=>{const v=g.result;resolve(v instanceof Blob?{blob:v.size}:v??null);};g.onerror=()=>resolve(null);};r.onerror=()=>resolve(null);})`);
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('hwasaek.onboarding.v1','seen')"});
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await navigate(site.href);
  // The intro opens once per visit, over the sample photo that is already loading.
  await waitFor("document.getElementById('web-intro')?.open",10);
  await shot('intro');
  await evaluate("document.getElementById('web-intro-start').click()");
  assert.equal(await evaluate("document.getElementById('web-intro').open"),false);
  await waitFor("typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment?.status==='ready'",180);
  assert.equal(await evaluate("sampleMode&&!document.getElementById('sample-badge').hidden&&document.getElementById('sample-badge').textContent"),'SAMPLE');
  assert.equal(await evaluate("document.getElementById('resume-prompt').hidden"),true,'Nothing to continue on a first visit');
  assert.equal(await evaluate("document.getElementById('looks-button').hidden"),true,'No looks button before anything is collected');

  // Collect two looks and reject a duplicate.
  await evaluate("document.getElementById('add-look').click()");
  assert.equal(await evaluate("document.getElementById('toast').textContent"),'색을 하나 이상 입힌 뒤에 담을 수 있어요.');
  await evaluate("selectTab('hair');document.querySelectorAll('#quick-swatches .quick-swatch')[6].click();document.getElementById('add-look').click()");
  assert.equal(await evaluate('HwasaekLooks.looks.length'),1);
  await evaluate("document.getElementById('add-look').click()");
  assert.equal(await evaluate("document.getElementById('toast').textContent"),'이미 담은 룩이에요.');
  await evaluate("selectTab('lip');document.querySelectorAll('#quick-swatches .quick-swatch')[3].click();document.getElementById('add-look').click()");
  assert.equal(await evaluate('HwasaekLooks.looks.length'),2);
  // The visible label may shorten to the count when the bottom row is busy; the name stays whole.
  assert.equal(await evaluate("!document.getElementById('looks-button').hidden&&document.getElementById('looks-button').getAttribute('aria-label')"),'담은 룩 2');
  assert.equal(await evaluate("['담은 룩 2','2'].includes(document.getElementById('looks-label').textContent)"),true);
  // A pointer left over the add button (a tap on a phone) must not hide its label.
  const add=await evaluate("(()=>{const r=document.getElementById('add-look').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()");
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...add});
  assert.equal(await evaluate("(()=>{const b=document.getElementById('add-look'),c=getComputedStyle(b);return b.matches(':hover')&&c.color!==c.backgroundColor&&c.color==='rgb(255, 255, 255)'})()"),true,'Add button label stays visible while hovered');
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:5,y:400});
  assert.equal(await evaluate("document.querySelectorAll('#looks-thumbs img').length"),2,'The looks button previews the collected looks');
  await shot('editor-with-looks');

  // Compare side by side, then apply one.
  await evaluate("document.getElementById('looks-button').click()");
  assert.equal(await evaluate("document.getElementById('looks-screen').open&&document.querySelectorAll('.look-tile img').length"),2);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('.look-tile img')).every(img=>img.src.startsWith('data:image/jpeg'))"),true,'Tiles are rendered by the real renderer');
  assert.equal(await evaluate("document.getElementById('looks-diff').textContent"),'다른 부위: 립','The summary names what differs');
  assert.equal(await evaluate("document.getElementById('looks-apply').disabled"),true,'Choose before applying');
  await shot('looks-compare');
  const lookA=await evaluate('JSON.stringify(HwasaekLooks.looks[0].state)');
  await evaluate("document.querySelectorAll('.look-choose')[0].click();document.getElementById('looks-apply').click()");
  assert.equal(await evaluate('JSON.stringify(state)'),lookA,'Applying a look restores its exact settings');
  assert.equal(await evaluate("document.getElementById('looks-screen').open"),false);
  await evaluate("document.getElementById('undo-button').click()");
  assert.notEqual(await evaluate('JSON.stringify(state)'),lookA,'Undo returns to the edit before applying');

  // Keep a look from the save sheet.
  await evaluate("document.getElementById('save-open').click()");
  assert.equal(await evaluate("document.getElementById('save-sheet').open&&!document.getElementById('save-button').disabled"),true);
  await shot('save-sheet');
  await evaluate("document.getElementById('sheet-keep').click()");
  assert.equal(await evaluate("document.getElementById('keep-dialog').open&&!document.getElementById('save-sheet').open"),true);
  assert.equal(await evaluate("document.getElementById('keep-dialog-note').textContent"),'미리보기 사진과 함께 보관해요.','Sample looks keep a preview');
  await evaluate("document.getElementById('keep-name').value='데이트 룩';document.getElementById('keep-confirm').click()");
  await waitFor("HwasaekLooks.library.length===1");
  assert.equal((await idb('library')).length,1,'The library is stored on the device');
  await evaluate("HwasaekLooks.openLooks('library')");
  assert.equal(await evaluate("document.querySelector('.library-item strong').textContent"),'데이트 룩');
  assert.equal(await evaluate("Boolean(document.querySelector('.library-preview img'))"),true);
  await shot('library');
  await evaluate("document.getElementById('looks-back').click()");

  // Your own photo: ask once whether to keep it, then keep it.
  await send('DOM.enable');const doc=await send('DOM.getDocument');
  const input=await send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#photo-input'});
  await send('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[path.resolve('scripts/fixtures/portrait.jpg')]});
  await waitFor("!sampleMode&&Boolean(livePhoto)&&photoAssessment?.status==='ready'",180);
  assert.equal(await evaluate('HwasaekLooks.looks.length'),2,'Looks are color sets and stay when the photo changes');
  assert.equal(await evaluate("document.getElementById('keep-prompt').hidden"),true,'No question before editing the photo');
  await evaluate("selectTab('hair');for(const i of [3,4,5])document.querySelectorAll('#quick-swatches .quick-swatch')[i].click()");
  await waitFor("!document.getElementById('keep-prompt').hidden",5);
  assert.equal(await evaluate("document.getElementById('keep-prompt-text').textContent"),'이 사진을 이 휴대폰에만 보관해 둘게요. 서버로 보내지 않고, 언제든 지울 수 있어요.');
  await shot('keep-prompt');
  await evaluate("document.getElementById('keep-prompt-yes').click()");
  assert.equal(await evaluate("localStorage.getItem('hwasaek.keepPhoto.v1')"),'yes');
  await evaluate('HwasaekLooks.persistNow()');
  await waitFor("true");
  const photo=await idb('photo'),session=await idb('session');
  assert(photo?.blob>10000,'The kept photo is stored on the device');
  assert.equal(session.hasPhoto,true);assert.equal(session.looks.length,2);
  const savedState=JSON.stringify(session.state);

  // Reload: no intro again in the same visit; the editor offers to continue, and continuing restores everything.
  await navigate(site.href);
  await waitFor("!document.getElementById('resume-prompt').hidden",60);
  assert.equal(await evaluate("Boolean(document.getElementById('web-intro')?.open)"),false,'The intro shows once per visit');
  assert.equal(await evaluate("!document.getElementById('resume-thumb').hidden"),true);
  assert.equal(await evaluate("document.getElementById('resume-button').textContent"),'담은 룩 이어서 비교하기');
  assert.equal(await evaluate("document.getElementById('resume-photo-note').textContent"),'보관한 사진으로 이어서 할 수 있어요');
  await shot('resume-prompt');
  await waitFor("typeof livePhoto!=='undefined'&&Boolean(livePhoto)",180);
  await evaluate("document.getElementById('resume-button').click()");
  await waitFor("!sampleMode&&Boolean(livePhoto)&&photoAssessment?.status==='ready'&&document.getElementById('looks-screen').open",180);
  assert.equal(await evaluate('JSON.stringify(state)'),savedState,'Continuing restores the saved edit');
  assert.equal(await evaluate('HwasaekLooks.looks.length'),2,'Continuing restores collected looks');
  await shot('resume-looks');
  await evaluate("document.getElementById('looks-tab-library').click()");

  // Turning photo keeping off deletes the photo right away; clearing removes everything.
  await evaluate("document.getElementById('keep-photo-switch').click()");
  await evaluate('HwasaekLooks.persistNow()');await pause(300);
  assert.equal(await idb('photo'),null,'Turning keeping off deletes the stored photo');
  assert.equal((await idb('session')).hasPhoto,false);
  await evaluate("document.getElementById('clear-kept').click()");
  assert.equal(await evaluate("document.getElementById('clear-kept').textContent"),'한 번 더 누르면 모두 지워요','Clearing everything needs a second tap');
  await evaluate("document.getElementById('clear-kept').click()");await pause(300);
  assert.equal(await idb('library'),null);assert.equal(await evaluate('HwasaekLooks.library.length'),0);
  await evaluate("document.getElementById('looks-back').click()");

  // Editing after a reload dismisses the offer to continue. 'Delete all' removed the
  // session, so the current edit is saved first.
  await evaluate('HwasaekLooks.persistNow()');
  await navigate(site.href);
  await waitFor("!document.getElementById('resume-prompt').hidden",60);
  await waitFor("typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment?.status==='ready'",180);
  await evaluate("selectTab('lip');document.querySelectorAll('#quick-swatches .quick-swatch')[2].click()");
  assert.equal(await evaluate("document.getElementById('resume-prompt').hidden"),true,'Editing dismisses the offer to continue');
  // My choices: counted from looks acted on (here, three saved photos with coral lips).
  for(const i of [0,1,2]){await evaluate(`selectTab('lip');mutate(()=>{state.lip.color=lips.filter(c=>c.family==='코랄')[${i}];});document.getElementById('save-button').click()`);await waitFor('!savingImage',30);}
  await evaluate("HwasaekLooks.openLooks('library')");
  assert.equal(await evaluate("!document.getElementById('taste').hidden"),true,'My choices appear after three looks');
  assert.match(await evaluate("document.getElementById('taste-list').innerText"),/립스틱\s+코랄\s+3\/3/,'Lips: coral, 3 of 3');
  assert.equal(await evaluate("[...document.querySelectorAll('#taste-list li,#library-list li')].every(li=>getComputedStyle(li).marginTop==='0px')"),true,'Lists in the looks screen do not take the dialog list spacing');
  await shot('taste');
  await evaluate("document.getElementById('looks-back').click()");
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
  assert.deepEqual(errors,[]);
  console.log('PASS: collect and compare looks, keep in library, ask once to keep the photo, resume after reload, turn keeping off, clear all, intro once per visit.');
});
}finally{await local?.close();}
