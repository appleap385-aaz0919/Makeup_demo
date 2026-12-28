import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
const server=spawn('node',['../server.js'],{windowsHide:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
try{
const p=await browser.newPage();
p.on('pageerror',e=>console.log(e.message));
await p.goto("http://127.0.0.1:4173");
await p.waitForFunction("typeof livePhoto!=='undefined' && !!livePhoto",null,{timeout:90000});
console.log(await p.evaluate("([livePhoto.base.width,livePhoto.base.height,livePhoto.available,lips.slice(0,4),shadows.slice(0,3)])"));
for(const [idx,key] of [[-1,'original'],[6,'ash'],[9,'rose'],[18,'honey'],[9,'look']]){
 const data=await p.evaluate(({idx,key})=>{
 const s=clone(initial),c=document.createElement('canvas');
 if(idx>=0)s.hair={color:hairs[idx],intensity:90};
 if(key==='look'){s.lip.color=lips.find(x=>x.name==='베이비 핑크')||lips[2];s.lip.intensity=85;s.eyes.color=shadows.find(x=>x.name==='샴페인')||shadows[0];s.eyes.liner=true;s.eyes.intensity=75;s.blush.color=blushes.find(x=>x.name==='페일 피치')||blushes[0];}
 livePhoto.render(c,s);
 return c.toDataURL().split(',')[1];
 },{idx,key});
 await writeFile('assets/'+key+'.png',Buffer.from(data,'base64'));console.log(key,data.length);
}
}finally{await browser.close();server.kill()}
