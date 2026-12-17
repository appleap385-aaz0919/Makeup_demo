import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
await mkdir('artifacts',{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-gpu','--in-process-gpu']});
const results=[];
try {
  for(const os of ['ios','android','unknown']){
    const page=await browser.newPage({viewport:{width:375,height:667}});
    await page.goto(`http://127.0.0.1:4174/?preview=1&os=${os}`);
    await page.locator('#toss-intro[open]').waitFor();
    // Exercise the real platform confirmation method; the host OS is mocked.
    await page.evaluate(()=>{window.copyResult=null;HwasaekApp.confirmSave().then(()=>copyResult=true).catch(()=>copyResult=false);});
    const popup=page.locator('.toss-export-dialog');await popup.waitFor();
    const advertised=await popup.locator('p').textContent();assert(advertised.includes('광고'));
    assert(advertised.includes(os==='ios'?'‘이미지 저장’':os==='android'?'공유하지 않으려면':'화면 안내에 따라'));
    await popup.locator('[value=cancel]').click();await page.waitForFunction(()=>window.copyResult===false);
    await page.evaluate(async os=>{const {confirmExport}=await import('/src/popup.js');window.copyResult=null;confirmExport(false,os).then(value=>copyResult=value);},os);
    await popup.waitFor();const plain=await popup.locator('p').textContent();assert(!plain.includes('광고'));
    assert(!plain.includes('저장할 위치'));assert(!plain.includes('저장했어요'));
    await page.screenshot({path:`artifacts/export-copy-${os}.png`});
    await popup.locator('[value=confirm]').click();await page.waitForFunction(()=>window.copyResult===true);
    results.push({os,withAd:advertised,withoutAd:plain,after:await page.evaluate(()=>HwasaekApp.exportNotice)});
    await page.close();
  }
  await writeFile('artifacts/export-copy.json',JSON.stringify({status:'passed',scope:'Real confirmation UI; SDK OS mocked; actual native save behavior unchanged',results},null,2));
  console.log('PASS: iOS/Android/fallback copy, ads/no-ads, confirm/cancel');
} finally {await browser.close();}
