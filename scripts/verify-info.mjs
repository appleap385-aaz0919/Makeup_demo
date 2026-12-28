import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserTask} from './browser-test.mjs';
const folder='screenshots/info-footer';await mkdir(folder,{recursive:true});
await browserTask(async({send,evaluate,navigate,pause,errors})=>{
  await send('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:2,mobile:true});
  const site=new URL(process.env.HWASAEK_URL||'http://127.0.0.1:4173/');site.searchParams.set('lang','ko');await navigate(site.href);
  await evaluate("document.getElementById('web-intro').close()");
  for(let i=0;i<40&&!await evaluate("document.getElementById('onboarding-dialog').open");i++)await pause(50);
  await evaluate("document.getElementById('onboarding-dialog').close()");
  const state=await evaluate('JSON.stringify(state)');
  for(const width of [320,360,440,768,1280]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:2,mobile:width<768});
    await evaluate("document.getElementById('show-onboarding').click()");
    assert(await evaluate("document.getElementById('info-dialog').open"));
    for(const language of ['ko','en','ja','zh-CN','es']){
      await evaluate(`(()=>{const s=document.getElementById('info-language');s.value=${JSON.stringify(language)};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(50);
      assert.equal(await evaluate('HwasaekI18n.language'),language);
      assert.equal(await evaluate('JSON.stringify(state)'),state,'Footer language change preserves edits');
      assert.equal(await evaluate("document.getElementById('info-language').options.length"),5);
      const layout=await evaluate("(()=>{const d=document.getElementById('info-dialog').getBoundingClientRect(),items=[...document.querySelectorAll('.info-links>a,.info-language')].map(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,y:(r.top+r.bottom)/2}});return {dialog:d.right<=innerWidth&&d.left>=0,items,top:document.querySelector('.info-metadata').getBoundingClientRect().top,bottom:document.querySelector('.info-links').getBoundingClientRect().bottom}})()");
      assert(layout.dialog,'Dialog fits '+width+'/'+language);
      assert(layout.items.every(n=>n.left>=0&&n.right<=width),'Footer fits '+width+'/'+language);
      assert(layout.items.every(n=>Math.abs(n.y-layout.items[0].y)<1),'Footer controls share one row');
      assert(layout.top>=layout.bottom,'Contact is directly below policies');
      if(language==='ko')assert(await evaluate("[...document.querySelectorAll('.info-links>a')].every(a=>{const r=document.createRange();r.selectNodeContents(a);return [...r.getClientRects()].length===1})"),'Korean policy labels stay on one line at '+width);
      if(width===360||language==='ko')await writeFile(`${folder}/web-${width}-${language}.png`,Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    }
    await evaluate("document.getElementById('info-close').click()");
  }
  await evaluate("document.getElementById('show-onboarding').click();document.getElementById('info-guide').click()");
  assert(await evaluate("document.getElementById('onboarding-dialog').open"),'Guide remains available');
  assert.equal(await evaluate("document.getElementById('info-dialog').open"),false);
  assert.deepEqual(errors,[]);
});
console.log('Information footer: five languages at 320/360/440/768/1280px passed');
