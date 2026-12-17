import { chromium } from 'playwright-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'registration'); await mkdir(out, { recursive:true });
const thirdOnly=process.argv.includes('--third-only');
const protectedFiles=thirdOnly?['01-intro.png','02-makeup-compare.png','hwasaek-logo-600.png']:[];
const digest=async name=>createHash('sha256').update(await readFile(path.join(out,name))).digest('hex');
const previousHashes=new Map(await Promise.all(protectedFiles.map(async name=>[name,await digest(name)])));
const browser = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-gpu','--in-process-gpu'] });
try {
  const context=await browser.newContext({viewport:{width:636,height:1048},deviceScaleFactor:1});
  const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://localhost:4174/?preview=1');
  await page.locator('#toss-intro[open]').waitFor();
  // Hide the developer-only banner in submission images; SDK evidence remains mocked.
  await page.addStyleTag({content:'.toss-preview{display:none!important}body:has(.toss-preview){padding-bottom:0!important}'});
  if(!thirdOnly)await page.screenshot({path:path.join(out,'01-intro.png')});
  assert.equal(await page.locator('#onboarding-dialog').evaluate(el=>el.open),false);
  await page.locator('#toss-intro a[href*="privacy.html"]').click();
  await page.locator('.toss-policy-dialog h1').waitFor();
  await page.locator('.toss-policy-close').click();
  assert.equal(await page.locator('#toss-intro').evaluate(el=>el.open),true);
  await page.locator('#toss-intro-start').click();
  await page.locator('#onboarding-next').click(); await page.locator('#onboarding-next').click();
  await page.waitForFunction(()=>typeof livePhoto!=='undefined'&&livePhoto&&photoAssessment?.status==='ready',null,{timeout:180000});
  await page.locator('#photo-input').setInputFiles(path.resolve(root,'../../hwasaek-site/assets/before.png'));
  await page.waitForFunction(()=>!sampleMode&&livePhoto&&photoAssessment?.status==='ready',null,{timeout:180000});
  await page.evaluate(()=>{
    state.lip.color=lips.find(c=>c.hex.toLowerCase()==='#e89db6')||lips[2];state.lip.intensity=62;state.lip.finish='gloss';
    state.blush.color=blushes.find(c=>c.family==='코랄')||blushes[2];state.blush.intensity=28;
    state.eyes.color=shadows.find(c=>c.name==='샴페인')||shadows[24];state.eyes.intensity=32;
    state.eyes.liner=true;state.eyes.linerColor=MakeupPalettes.liner[1];state.eyes.linerIntensity=55;
    state.hair.color=hairs.find(c=>c.name==='로즈 브라운')||hairs[2];state.hair.intensity=48;
    activeTab='lip';render();setComparison(true);
    const handle=document.getElementById('panel-resizer');
    for(const key of ['Home','ArrowUp','ArrowUp'])handle.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));
  });
  await page.waitForTimeout(4000); // Let the genuine photo-import toast dismiss.
  if(!thirdOnly)await page.screenshot({path:path.join(out,'02-makeup-compare.png')});
  await page.evaluate(()=>{
    state.foundation.color=foundations.find(c=>c.code==='17N');state.foundation.moles=[];
    state.lip.color=lips.find(c=>c.name==='로즈 핑크');state.lip.intensity=82;state.lip.finish='gloss';
    state.blush.intensity=38;
    state.eyes.color=shadows.find(c=>c.name==='샌드 브라운');state.eyes.intensity=42;
    state.eyes.liner=true;state.eyes.linerColor=MakeupPalettes.liner[0];state.eyes.linerThickness=60;state.eyes.linerLength=58;state.eyes.linerIntensity=88;
    state.eyes.browColor=hairs.find(c=>c.name==='다크 브라운');state.eyes.browIntensity=58;
    state.hair.color=hairs.find(c=>c.name==='와인 레드');state.hair.intensity=70;
    activeTab='eyes';eyeTool='liner';render();setComparison(true);
  });
  await page.locator('#photo-size-button').click();
  await page.evaluate(()=>{document.getElementById('photo-zoom-reset').click();for(let i=0;i<6;i++)document.getElementById('photo-zoom-in').click();});
  assert.equal(await page.locator('#photo-zoom-value').textContent(),'250%');
  assert.equal(await page.evaluate(()=>state.foundation.moles.length),0);
  assert.equal(await page.locator('#photo-dialog').evaluate(el=>el.open),true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(()=>{const line=document.getElementById('split-line').getBoundingClientRect(),view=document.querySelector('#photo-dialog .portrait-viewport').getBoundingClientRect();return line.top<=view.top+1&&line.bottom>=view.bottom-1;}),true);
  await page.screenshot({path:path.join(out,'03-hair-compare.png')});
  const file=await readFile(path.join(out,'03-hair-compare.png'));
  assert.equal(file.readUInt32BE(16),636);assert.equal(file.readUInt32BE(20),1048);
  await writeFile(path.join(out,'03-expanded-verification.json'),JSON.stringify({status:'passed',size:'636x1048',zoom:'250%',portrait:'Homepage user-provided virtual portrait',comparison:true,settings:await page.evaluate(()=>state),errors,scope:'Real editor and models; browser capture, Toss SDK mocked'},null,2));
  if(thirdOnly){
    for(const [name,hash] of previousHashes)assert.equal(await digest(name),hash,`${name} must remain unchanged`);
    assert.deepEqual(errors,[]);console.log('PASS: 250% expanded comparison, stronger makeup, no moles, 636x1048; first/second/logo hashes unchanged');
  }else{
  // A relaunch always shows intro, but returning users do not repeat onboarding.
  await page.reload();await page.locator('#toss-intro[open]').waitFor();
  await page.locator('#toss-intro-start').click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator('#onboarding-dialog').evaluate(el=>el.open),false);
  for(const [width,height] of [[320,640],[375,667],[440,956],[768,1024]]){
    await page.setViewportSize({width,height});await page.reload();await page.locator('#toss-intro[open]').waitFor();
    assert(await page.locator('#toss-intro').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Intro has no horizontal overflow');
    await page.screenshot({path:path.join(root,`artifacts/intro-${width}.png`)});
  }
  const svg=await readFile(path.join(root,'../assets/logo.svg'),'utf8');
  const logo=await browser.newPage({viewport:{width:600,height:600},deviceScaleFactor:1});
  await logo.setContent(`<style>body{margin:0;background:#5b21b6}svg{display:block;width:600px;height:600px}</style>${svg}`);
  await logo.screenshot({path:path.join(out,'hwasaek-logo-600.png')});
  assert.deepEqual(errors,[]);
  await writeFile(path.join(out,'verification.json'),JSON.stringify({status:'passed',screenshots:'636x1048',portraitSource:'../../hwasaek-site/assets/before.png (user-provided virtual portrait)',logo:'600x600 opaque PNG',scope:'Actual web UI and bundled models, Toss SDK mocked; native Toss navigation is not part of web capture',checks:['intro each relaunch','onboarding first visit only','intro policy and return','320/375/440/768 no overflow'],errors},null,2));
  console.log('PASS: registration images, intro/relaunch/first-use/policy/responsive checks');
  }
} finally {await browser.close();}
