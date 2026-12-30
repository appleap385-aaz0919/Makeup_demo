// Regression checks for the 1.0.5 release review: stale quick-editor handlers, received looks on an
// unavailable part, crafted look links, moles across photos, turning photo keeping off, sheet backdrops.
import assert from 'node:assert/strict';
import {browserTask,pause} from './browser-test.mjs';
import {startStaticServer} from './static-server.mjs';
const local=process.env.HWASAEK_URL?null:await startStaticServer();
const site=new URL(process.env.HWASAEK_URL||local.url);
const b64=value=>'1.'+Buffer.from(JSON.stringify(value)).toString('base64url');
try{
await browserTask(async({send,evaluate,navigate,errors})=>{
  const waitFor=async(expression,seconds=60)=>{for(let i=0;i<seconds*10;i++){if(await evaluate(expression))return;await pause(100);}assert.fail('Timed out: '+expression);};
  const idb=key=>evaluate(`new Promise(resolve=>{const r=indexedDB.open('hwasaek',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>{const g=r.result.transaction('kv').objectStore('kv').get(${JSON.stringify(key)});g.onsuccess=()=>{const v=g.result;resolve(v instanceof Blob?{blob:v.size}:v??null);};g.onerror=()=>resolve(null);};r.onerror=()=>resolve(null);})`);
  const idbPut=(key,value)=>evaluate(`new Promise(resolve=>{const r=indexedDB.open('hwasaek',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>{const tx=r.result.transaction('kv','readwrite');tx.objectStore('kv').put(${value},${JSON.stringify(key)});tx.oncomplete=()=>resolve(true);};})`);
  const tap=async(x,y)=>{for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});await pause(150);};
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('hwasaek.onboarding.v1','seen')"});
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await navigate(site.href);
  await waitFor("document.getElementById('web-intro')?.open",10);
  await evaluate("document.getElementById('web-intro-start').click()");
  await waitFor("typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment?.status==='ready'",180);

  // 1. Phone liner and brow buttons still work after 모두 지우기 and undo replace the state object.
  await evaluate("selectTab('eyes');selectEyeTool('liner')");
  await evaluate("document.querySelectorAll('#quick-swatches .quick-swatch')[2].click()");
  assert.equal(await evaluate('state.eyes.liner'),true,'Liner applies');
  await evaluate("document.getElementById('reset-all').click()");
  assert.equal(await evaluate('state.eyes.liner'),false);
  await evaluate("document.querySelectorAll('#quick-swatches .quick-swatch')[2].click()");
  assert.equal(await evaluate('state.eyes.liner'),true,'Liner applies again after 모두 지우기');
  await evaluate("document.getElementById('undo-button').click()");
  await evaluate("document.querySelectorAll('#quick-swatches .quick-swatch')[3].click()");
  assert.equal(await evaluate('state.eyes.liner&&state.eyes.linerColor.code===MakeupPalettes.liner[2].code'),true,'Liner applies after undo');
  await evaluate("selectEyeTool('brow');document.getElementById('reset-all').click();document.querySelectorAll('#quick-swatches .quick-swatch')[2].click()");
  assert.equal(await evaluate('Boolean(state.eyes.browColor)'),true,'Brow applies after 모두 지우기');
  await evaluate("selectEyeTool('lashes');document.getElementById('reset-all').click()");

  // 2. A received look applies even when the open tool's part is unavailable on this photo.
  const lipCode=await evaluate("(()=>{const s=clone(initial);s.lip.color=palettes.lip[5];return HwasaekShare.encodeLook(s);})()");
  await evaluate("window.__lens=livePhoto.lensAvailable;livePhoto.lensAvailable=false;selectEyeTool('lens')");
  await evaluate(`HwasaekShare.receive(${JSON.stringify(lipCode)})`);
  assert.equal(await evaluate('state.lip.color?.code===palettes.lip[5].code'),true,'Received look applied on an unavailable tool');
  await evaluate("livePhoto.lensAvailable=window.__lens;document.getElementById('reset-all').click()");

  // 3. A crafted link cannot remove the liner color that drawing reads.
  assert.equal(await evaluate(`Boolean(HwasaekShare.decodeLook(${JSON.stringify(b64({eyes:{liner:true,linerColor:null}}))}).eyes.linerColor)`),true,'Null liner color is ignored');
  assert.equal(await evaluate(`HwasaekShare.decodeLook(${JSON.stringify(b64({lip:{color:null}}))}).lip.color`),null,'Other colors may still be cleared');

  // 4. Moles belong to the photo they were placed on.
  await evaluate("selectTab('lip');document.querySelectorAll('#quick-swatches .quick-swatch')[3].click();state.foundation.moles=[{x:.5,y:.5,size:40}];render();document.getElementById('add-look').click()");
  assert.equal(await evaluate('HwasaekLooks.looks.at(-1).state.foundation.moles.length'),1);
  await evaluate('clearMolesForNewPhoto();render()');
  assert.equal(await evaluate('HwasaekLooks.looks.every(look=>look.state.foundation.moles.length===0)'),true,'A new photo drops collected moles');
  await evaluate("state.foundation.moles=[{x:.3,y:.3,size:40}];render();HwasaekLooks.openLooks('current')");
  await waitFor("document.getElementById('looks-screen').open",5);
  await evaluate("document.querySelector('#looks-grid [aria-pressed], #looks-grid button')?.click();document.getElementById('looks-apply').disabled||document.getElementById('looks-apply').click()");
  assert.equal(await evaluate('JSON.stringify(state.foundation.moles)'),JSON.stringify([{x:.3,y:.3,size:40}]),'Applying a look keeps the moles of the photo on screen');
  if(await evaluate("document.getElementById('looks-screen').open"))await evaluate("document.getElementById('looks-screen').close()");

  // 5. Turning photo keeping off deletes the kept photo even with nothing new to save.
  await idbPut('photo',"new Blob(['x'],{type:'image/jpeg'})");
  await idbPut('session',"{updatedAt:Date.now(),sampleMode:false,hasPhoto:true,tab:'lip',state:clone(initial),looks:[],thumb:'data:,'}");
  await evaluate("localStorage.setItem('hwasaek.keepPhoto.v1','yes')");
  await evaluate("HwasaekLooks.openLooks('library')");
  await waitFor("document.getElementById('looks-screen').open",5);
  assert.equal(await evaluate("document.getElementById('keep-photo-switch').getAttribute('aria-checked')"),'true');
  await evaluate("document.getElementById('keep-photo-switch').click()");
  await waitFor("document.getElementById('keep-photo-switch').getAttribute('aria-checked')==='false'",5);await pause(800);
  assert.equal(await idb('photo'),null,'Kept photo deleted');
  assert.equal((await idb('session'))?.hasPhoto,false,'Resume no longer offers the photo');
  await evaluate("document.getElementById('looks-screen').close()");

  // 6. Only a tap outside a sheet closes it; its own padding does not.
  await evaluate("document.getElementById('save-open').click()");
  await waitFor("document.getElementById('save-sheet').open",5);
  const box=await evaluate("(()=>{const r=document.getElementById('save-sheet').getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom};})()");
  await tap(box.left+4,box.bottom-4);
  assert.equal(await evaluate("document.getElementById('save-sheet').open"),true,'Tap on sheet padding keeps it open');
  await tap(box.left+20,Math.max(5,box.top-30));
  assert.equal(await evaluate("document.getElementById('save-sheet').open"),false,'Tap on the backdrop closes it');

  assert.deepEqual(errors,[],'No page exceptions');
  console.log('PASS: liner/brow after reset and undo, received look on unavailable part, crafted null liner, moles per photo, keeping off deletes photo, sheet backdrop taps.');
});
}finally{await local?.close();}
