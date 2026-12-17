import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import { browserTask, pause } from './browser-test.mjs';

const root=process.cwd(),out=path.join(root,'screenshots/play-registration/expanded-third');
await mkdir(out,{recursive:true});
const previous=['mobile-intro.png','mobile-makeup.png','tablet-intro.png','tablet-makeup.png'];
const digest=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
const oldHashes=new Map(await Promise.all(previous.map(async name=>[name,await digest(path.join(root,'screenshots/play-registration/native-final',name))])));
const look=JSON.parse(await readFile(path.join(root,'toss/registration/03-expanded-verification.json'),'utf8')).settings;
assert.equal(look.foundation.moles.length,0);
const captures=[];
await browserTask(async({send,evaluate,navigate,errors})=>{
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('hwasaek.onboarding.v1','seen');localStorage.setItem('hwasaek.language','ko');"});
  await send('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:3,mobile:true});
  await navigate('http://127.0.0.1:4173/');
  async function ready(expression){for(let i=0;i<900;i++){if(await evaluate(expression))return;await pause(200);}throw Error('Timeout: '+expression);}
  await ready("typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment?.status==='ready'");
  await send('DOM.enable');const doc=await send('DOM.getDocument');
  const input=await send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#photo-input'});
  await send('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[path.resolve(root,'../hwasaek-site/assets/before.png')]});
  await ready("!sampleMode&&Boolean(livePhoto)&&photoAssessment?.status==='ready'");
  await evaluate(`state=clone(${JSON.stringify(look)});activeTab='eyes';eyeTool='liner';render();setComparison(true);document.getElementById('photo-size-button').click();`);
  await pause(3500);
  for(const variant of [
    {name:'mobile-expanded',width:360,height:640,dpr:3,pixels:[1080,1920]},
    {name:'tablet-7-expanded',width:720,height:1280,dpr:2,pixels:[1440,2560]},
    {name:'tablet-10-expanded',width:900,height:1600,dpr:1.6,pixels:[1440,2560]},
  ]){
    await send('Emulation.setDeviceMetricsOverride',{width:variant.width,height:variant.height,deviceScaleFactor:variant.dpr,mobile:true});
    await pause(400);
    await evaluate("document.getElementById('photo-zoom-reset').click();for(let i=0;i<6;i++)document.getElementById('photo-zoom-in').click();");
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const status=await evaluate("(()=>{const line=document.getElementById('split-line').getBoundingClientRect(),view=document.querySelector('#photo-dialog .portrait-viewport').getBoundingClientRect();return {zoom:document.getElementById('photo-zoom-value').textContent,comparison:comparisonMode,moles:state.foundation.moles.length,fullDivider:line.top<=view.top+1&&line.bottom>=view.bottom-1,dialog:document.getElementById('photo-dialog').open,assessment:photoAssessment.status};})()");
    assert.equal(status.zoom,'250%');assert.equal(status.moles,0);assert(status.comparison&&status.fullDivider&&status.dialog);assert.equal(status.assessment,'ready');
    const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    const bytes=Buffer.from(shot.data,'base64');
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],variant.pixels);
    assert.equal(bytes[24],8);assert.equal(bytes[25],2,'24-bit RGB PNG with no alpha');
    assert(bytes.length<8*1024*1024);assert.equal(variant.pixels[0]/variant.pixels[1],9/16);
    await writeFile(path.join(out,`${variant.name}.png`),bytes);
    captures.push({...variant,bytes:bytes.length,...status});console.log('Captured',variant.name,variant.pixels.join('x'));
  }
  assert.deepEqual(errors,[]);
});
for(const [name,hash] of oldHashes)assert.equal(await digest(path.join(root,'screenshots/play-registration/native-final',name)),hash);
await writeFile(path.join(out,'verification.json'),JSON.stringify({status:'passed',source:'Shared Android 1.0.4 WebView editor rendered in Chrome with real bundled models; not native Android device captures',portrait:'Homepage user-provided virtual portrait',look,captures,existingImagesUnchanged:true},null,2));
console.log('PASS: Google Play PNG size/ratio/alpha/file limits, actual models, 250% comparison, no moles, old screenshots unchanged');
