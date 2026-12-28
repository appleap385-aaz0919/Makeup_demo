import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserTask} from './browser-test.mjs';
const site=new URL(process.env.HWASAEK_URL||'http://127.0.0.1:4173/');
const at=(path)=>new URL(path,site).href;
const out='screenshots/i18n';await mkdir(out,{recursive:true});
const results=[];
await browserTask(async({send,evaluate,navigate,pause,errors})=>{
  await send('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:2,mobile:true});
  await navigate(at('?lang=en'));
  // The intro opens first, translated like the rest of the page.
  assert.equal(await evaluate("document.getElementById('web-intro').open&&!/[가-힣]/.test(document.getElementById('web-intro').innerText)"),true,'Intro is shown and translated');
  await evaluate("document.getElementById('web-intro-start').click()");
  for(let i=0;i<40&&!await evaluate("document.getElementById('onboarding-dialog').open");i++)await pause(50);
  await evaluate("document.getElementById('onboarding-dialog').close()");
  for(let i=0;i<240;i++){if(await evaluate("Boolean(livePhoto)&&photoAssessment?.status!=='loading'"))break;await pause(250);}
  assert(await evaluate('Boolean(livePhoto)'),'Real sample model ready');
  assert.deepEqual(await evaluate("['ko-KR','en-US','ja-JP','zh-CN','zh-Hans-SG','zh-TW','zh-Hant','es-MX','fr-FR'].map(HwasaekI18n.normalize)"),['ko','en','ja','zh-CN','zh-CN','en','en','es','en']);
  await evaluate("activeTab='lip';state.lip.color=lips[0];state.lip.intensity=67;render()");
  const edited=await evaluate('JSON.stringify(state)');
  for(const language of ['ko','en','ja','zh-CN','es']){
    console.log('Checking language',language);
    await evaluate(`HwasaekI18n.setLanguage(${JSON.stringify(language)})`);await pause(60);
    assert.equal(await evaluate('document.documentElement.lang'),language);
    assert.equal(await evaluate("document.querySelector('.language-select').getAttribute('aria-label')"),await evaluate("HwasaekI18n.t('언어')"),'Language selector accessible name follows selected language');
    assert.equal(await evaluate('JSON.stringify(state)'),edited,'Switch preserves edit state');
    const untranslated=[];
    for(const tab of ['foundation','lip','blush','eyes','hair']){
      await evaluate(`activeTab=${JSON.stringify(tab)};render()`);await pause(40);
      if(tab==='eyes')for(const tool of ['shadow','liner','brow','lashes','aegyo','lens']){await evaluate(`eyeTool=${JSON.stringify(tool)};render()`);await pause(40);untranslated.push(...await evaluate(visibleKorean()));}
      else untranslated.push(...await evaluate(visibleKorean()));
    }
    if(language!=='ko')assert.equal(untranslated.length,0,'Untranslated visible copy: '+JSON.stringify([...new Set(untranslated)]));
    await evaluate("activeTab='lip';render()");await pause(50);
    assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'No page overflow');
    const clipped=await evaluate("[...document.querySelectorAll('.header-actions button, .photo-overlay button:not([hidden])')].filter(b=>b.getBoundingClientRect().right>innerWidth).map(b=>b.id+':'+Math.round(b.getBoundingClientRect().right))");
    assert.deepEqual(clipped,[],'Header actions fully visible');
    const before=await evaluate("livePhoto.base.toDataURL()");await evaluate(`HwasaekI18n.setLanguage(${JSON.stringify(language)})`);assert.equal(await evaluate('livePhoto.base.toDataURL()'),before,'Original pixels unchanged');
    await evaluate("document.getElementById('toast').classList.remove('visible')");
    await writeFile(`${out}/editor-${language}.png`,Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    for(const page of ['privacy','terms','support']){
      await navigate(at(`${page}.html?lang=${language}`));
      if(language!=='ko')assert.deepEqual(await evaluate(visibleKorean()),[],`Policy translation ${language}/${page}`);
      assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Policy overflow');
    }
    results.push({language,realModel:true,editPreserved:true,policyPages:3});
    await navigate(at('./'));await evaluate("document.getElementById('onboarding-dialog').close()");
    assert.equal(await evaluate('HwasaekI18n.language'),language,'Saved choice survives restart');
    for(let i=0;i<240;i++){if(await evaluate("Boolean(livePhoto)&&photoAssessment?.status!=='loading'"))break;await pause(250);}
    await evaluate("activeTab='lip';state.lip.color=lips[0];state.lip.intensity=67;render()");
  }
  assert.deepEqual(errors,[]);
});
await writeFile(`${out}/verification.json`,JSON.stringify(results,null,2));console.log('Five-language browser verification passed');
function visibleKorean(){return `(()=>{const found=[];const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const n=walker.currentNode,p=n.parentElement;if(!p||p.closest('script,style,[translate="no"],select')||!/[가-힣]/.test(n.nodeValue))continue;const r=document.createRange();r.selectNodeContents(n);if([...r.getClientRects()].some(b=>b.width&&b.height)&&getComputedStyle(p).visibility!=='hidden')found.push(n.nodeValue.trim());}return found.filter(Boolean)})()`;}
