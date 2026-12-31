import { chromium } from 'playwright-core';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifacts = path.join(root, 'artifacts'); await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--disable-gpu', '--in-process-gpu'] });
const errors = [], requests = [];
try {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 } });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.method() === 'POST') requests.push(request.url()); });
  await page.goto('http://127.0.0.1:4174/?preview=1');
  await page.waitForFunction(() => window.HwasaekToss && window.HwasaekTour);
  assert.equal(await page.evaluate(() => HwasaekApp.isToss && !HwasaekApp.isAndroid), true);
  await page.locator('#toss-intro-start').click();
  await page.locator('#onboarding-next').click();
  assert.equal(await page.locator('#onboarding-title').textContent(), '색 고르고 담기');
  await page.locator('#onboarding-next').click();
  assert.equal(await page.locator('#onboarding-title').textContent(), '저장과 보관');
  await page.locator('#onboarding-next').click();
  assert.equal(await page.locator('#onboarding-dialog').evaluate(dialog => dialog.open), false, 'No Samsung browser page in Toss');
  await page.waitForFunction(() => typeof livePhoto !== 'undefined' && livePhoto && photoAssessment.status === 'ready', null, { timeout: 180000 });
  console.log('PASS: actual bundled face/skin/hair models ready; three-page onboarding');
  assert.equal(await page.evaluate(() => __tossPreview.capture), true, 'Capture SDK was requested (mock only)');
  await page.evaluate(() => { state.lip.color = lips[2]; state.hair.color = hairs[2]; state.eyes.color = shadows[2]; render(); setComparison(true); });
  await page.evaluate(() => setEditorView('photo'));
  await page.locator('#photo-zoom-out').click({ clickCount: 2 });
  // Real clickCount does not imply two click events on every platform.
  await page.evaluate(() => { $('photo-zoom-reset').click(); $('photo-zoom-out').click(); $('photo-zoom-out').click(); });
  assert.equal(await page.locator('#photo-zoom-value').textContent(), '50%');
  assert.equal(await page.locator('#comparison-original').evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)');
  await page.screenshot({ path: path.join(artifacts, 'zoom-50.png') });
  await page.evaluate(() => { $('photo-zoom-reset').click(); for (let i=0;i<6;i++) $('photo-zoom-in').click(); });
  assert.equal(await page.locator('#photo-zoom-value').textContent(), '250%');
  assert.equal(await page.evaluate(() => { const line=$('split-line').getBoundingClientRect(), view=document.querySelector('.portrait-viewport').getBoundingClientRect(); return line.top <= view.top+1 && line.bottom >= view.bottom-1; }), true);
  await page.evaluate(() => { photoZoom.reset(); setEditorView('normal'); });
  const look = await page.evaluate(() => JSON.stringify(state));
  await page.locator('#save-open').click();await page.locator('#save-button').click(); await page.locator('.toss-export-dialog [value=cancel]').click();
  await page.waitForFunction(() => !savingImage); assert.equal(await page.evaluate(() => __tossPreview.saves.length), 0);
  await page.locator('#save-open').click();await page.locator('#save-button').click();
  await page.screenshot({ path: path.join(artifacts, 'save-confirm.png') });
  await page.locator('.toss-export-dialog [value=confirm]').click();
  await page.waitForFunction(() => __tossPreview.saves.length === 1 && !savingImage, null, { timeout: 30000 });
  const pixels = await page.evaluate(async () => {
    const image = new Image(); image.src = 'data:image/png;base64,' + __tossPreview.saves[0].data; await image.decode();
    const result=document.createElement('canvas'), base=document.createElement('canvas');
    result.width=base.width=image.width;result.height=base.height=image.height;
    result.getContext('2d').drawImage(image,0,0);base.getContext('2d').drawImage(livePhoto.base,0,0);
    const a=result.getContext('2d').getImageData(0,0,image.width,image.height).data,b=base.getContext('2d').getImageData(0,0,image.width,image.height).data;
    let leftDifference=0,rightDifference=0;for(let y=0;y<image.height;y+=10)for(let x=0;x<image.width;x+=10){const i=(y*image.width+x)*4,d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);if(x<image.width*.5)leftDifference+=d;else rightDifference+=d;}
    return { width:image.width,height:image.height,leftDifference,rightDifference };
  });
  assert(pixels.width > 300 && pixels.height > 300); assert.equal(pixels.leftDifference, 0); assert(pixels.rightDifference > 100);
  assert.equal(await page.evaluate(() => JSON.stringify(state)), look);
  await page.evaluate(() => { __tossPreview.adCase='cancelled'; });
  await page.locator('#save-open').click();await page.locator('#save-button').click();await page.locator('.toss-export-dialog [value=confirm]').click();
  await page.waitForFunction(() => !savingImage);assert.equal(await page.evaluate(() => __tossPreview.saves.length), 1);
  assert.equal(await page.evaluate(() => JSON.stringify(state)), look, 'Ad cancellation retains edits');
  console.log('PASS: worker-generated PNG pixels, comparison export, confirmation cancel and early ad close (SDK fixtures)');
  for (const [width,height] of [[320,640],[375,667],[440,956],[768,1024]]) {
    await page.setViewportSize({ width,height });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1), true, `No horizontal overflow ${width}`);
    await page.screenshot({ path:path.join(artifacts,`editor-${width}.png`) });
  }
  await page.setViewportSize({ width:375,height:667 });
  await page.locator('#show-onboarding').click();
  assert.equal(await page.locator('#info-language option').count(),5);
  await page.locator('#info-dialog a[href*="privacy.html"]').click();await page.locator('.toss-policy-dialog h1').waitFor();
  assert.equal(await page.locator('.toss-policy-dialog h1').textContent(),'개인정보 처리방침');
  await page.locator('.toss-policy-dialog a[href="https://toss.im/privacy-policy"]').click();
  assert.equal(await page.evaluate(()=>__tossPreview.urls.at(-1)),'https://toss.im/privacy-policy','Required external policy uses SDK without navigating the editor');
  await page.locator('.toss-policy-dialog a[href*="terms.html"]').click();await page.waitForFunction(()=>document.querySelector('.toss-policy-dialog h1')?.textContent==='이용약관');
  await page.screenshot({path:path.join(artifacts,'policy.png')});
  await page.evaluate(()=>__tossPreview.back());await page.locator('.toss-policy-dialog').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>JSON.stringify(state)),look,'Policies do not navigate away or lose the photo/edit state');
  await page.locator('#info-close').click();
  const oldPhoto=await page.evaluate(() => photoUrl);
  await page.locator('#upload-button').click();await page.waitForFunction(() => !$('upload-button').disabled);assert.equal(await page.evaluate(() => photoUrl),oldPhoto);
  assert.equal(await page.evaluate(()=>__tossPreview.permissionRequests),1,'First-use request occurs before opening album');
  await page.evaluate(() => { __tossPreview.photoPermission='denied';__tossPreview.permissionResult='denied'; });
  await page.locator('#upload-button').click();await page.waitForFunction(() => !$('upload-button').disabled);assert.equal(await page.evaluate(() => photoUrl),oldPhoto);
  assert.equal(await page.evaluate(()=>__tossPreview.permissionRequests),2,'Denied access can be explicitly requested again');
  await page.evaluate(()=>{__tossPreview.permissionResult='allowed';});
  await page.evaluate(async () => { const bytes=new Uint8Array(await (await fetch('assets/sample-long-hair.jpg')).arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));__tossPreview.picks.push({type:'PHOTO',dataUri:btoa(raw)}); });
  await page.locator('#upload-button').click();
  await page.waitForFunction(() => !sampleMode && photoAssessment?.status==='ready' && Boolean(livePhoto),null,{timeout:180000});
  await page.screenshot({ path:path.join(artifacts,'selected-photo.png') });
  console.log('PASS: SDK photo cancel/denied/selected paths; selected photo uses actual model analysis');
  await page.goto('http://127.0.0.1:4174/?preview=1&adCase=no-fill');
  await page.locator('#toss-intro-start').click();
  await page.waitForFunction(() => typeof livePhoto!=='undefined' && Boolean(livePhoto),null,{timeout:180000});
  await page.locator('#save-open').click();await page.locator('#save-button').click();await page.locator('.toss-export-dialog [value=confirm]').click();
  await page.waitForFunction(() => __tossPreview.saves.length===1&&!savingImage,null,{timeout:30000});
  assert.equal(await page.evaluate(() => __tossPreview.events.length),0,'No show when there is no inventory');
  assert.equal(requests.length,0,'No photo upload/API POSTs');
  for(const name of ['privacy','terms','support']){
    await page.goto(`http://127.0.0.1:4174/${name}.html`);assert.equal(await page.locator('h1').count(),1);
    const text=await page.locator('body').textContent();assert(!text.includes('Pictures/Hwasaek'));assert(!text.includes('Vercel'));
  }
  // Deliberately inject only the first no-face result. The retry must run the
  // actual model after Start, and a genuinely blank photo must still be blocked.
  await page.route('**/photo-engine.js*',async route=>{
    const response=await route.fetch();const source=await response.text();
    await route.fulfill({response,body:source.replace('{analyze,get workerActive()',"{analyze:async(...args)=>{if(!window.__initialSampleProbe){window.__initialSampleProbe=1;return {assessment:{status:'blocked',code:'no-face',message:'Injected first-result failure',available:{}}};}window.__initialSampleProbe++;return analyze(...args);},get workerActive()")});
  });
  await page.goto('http://127.0.0.1:4174/?preview=1');
  await page.waitForFunction(()=>window.__initialSampleProbe===1);
  await page.locator('#toss-intro[open]').waitFor();
  assert.equal(await page.locator('#toss-intro').evaluate(el=>el.open),true);
  await page.locator('#toss-intro-start').click();
  await page.waitForFunction(()=>photoAssessment?.status==='ready'&&Boolean(livePhoto),null,{timeout:180000});
  assert.equal(await page.evaluate(()=>__initialSampleProbe),2);
  const blank=await page.evaluate(async()=>{const canvas=document.createElement('canvas');canvas.width=480;canvas.height=640;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,480,640);const image=new Image();image.src=canvas.toDataURL();await image.decode();return (await HwasaekPhotoEngine.analyze(image)).assessment.code;});
  assert.equal(blank,'no-face','Blank photos are still correctly rejected');
  await page.unroute('**/photo-engine.js*');
  console.log('PASS: initial sample failure recovery (first result injected), actual-model retry and genuine blank-photo rejection');
  await page.goto('http://127.0.0.1:4174/');await page.waitForFunction(() => document.getElementById('toss-startup').getAttribute('role')==='alert');
  assert((await page.locator('#toss-startup').textContent()).includes('토스 앱에서'));
  assert.deepEqual(errors,[]);
  const jsFiles=(await readdir(path.join(root,'dist/assets'))).filter(name=>name.endsWith('.js'));
  for(const file of jsFiles){const text=await readFile(path.join(root,'dist/assets',file),'utf8');assert(!text.includes('__tossPreview'),'Production bundle must not include fixtures');assert(!text.includes('개발 미리보기'),'No preview UI in release');}
  await writeFile(path.join(artifacts,'verification.json'),JSON.stringify({status:'passed',pixels,errors,photoPosts:requests,scope:'Chrome + real models; Toss SDK mocked; physical Toss not tested'},null,2));
  console.log('PASS: no-fill free save, policies, release fixture exclusion; Android/iOS Toss SDK still requires real-app testing');
} finally { await browser.close(); }
