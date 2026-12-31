// Sharing: look links (colors only), question and salon cards. Real sample model in local Chrome.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserTask,pause} from './browser-test.mjs';
import {startStaticServer} from './static-server.mjs';
const local=process.env.HWASAEK_URL?null:await startStaticServer();
const site=new URL(process.env.HWASAEK_URL||local.url);
const out='screenshots/share';await mkdir(out,{recursive:true});
try{
await browserTask(async({send,evaluate,navigate,errors})=>{
  const shot=async name=>{await evaluate("document.getElementById('toast').classList.remove('visible')");await pause(300);await writeFile(`${out}/${name}.png`,Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));};
  const waitFor=async(expression,seconds=180)=>{for(let i=0;i<seconds*10;i++){if(await evaluate(expression))return;await pause(100);}assert.fail('Timed out: '+expression);};
  const ready="typeof livePhoto!=='undefined'&&Boolean(livePhoto)&&photoAssessment?.status==='ready'";
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"window.__rejections=[];addEventListener('unhandledrejection',e=>window.__rejections.push(String(e.reason&&(e.reason.stack||e.reason.message)||e.reason)));localStorage.setItem('hwasaek.onboarding.v1','seen');sessionStorage.setItem('hwasaek.intro.v1','seen');navigator.clipboard.writeText=text=>{window.__copied=text;return Promise.resolve();};"});
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await navigate(site.href);await waitFor(ready);

  // Links round-trip every color and setting except moles, and clamp or drop bad values.
  const look=await evaluate(`(()=>{mutate(()=>{state.lip.color=lips[7];state.lip.finish='gloss';state.lip.intensity=72;state.hair.color=palettes.hair[10];state.hair.intensity=80;
    state.eyes.color=shadows.find(c=>c.finish==='gloss');state.eyes.shadowFinish='gloss';state.eyes.liner=true;state.eyes.linerColor=MakeupPalettes.liner[3];state.eyes.linerAngle=-20;
    state.eyes.browColor=MakeupPalettes.brow[2];state.eyes.lensColor=MakeupPalettes.lens[4];state.eyes.lensSize=60;state.eyes.aegyo=true;state.eyes.aegyoPosition=-40;
    state.blush.color=blushes[5];state.blush.size=70;state.foundation.color=palettes.foundation[9];});return JSON.stringify(state);})()`);
  const code=await evaluate('HwasaekShare.encodeLook(state)');
  assert(code.length<700,'Links stay short: '+code.length);
  assert.equal(await evaluate(`JSON.stringify(HwasaekShare.decodeLook(${JSON.stringify(code)}))`),look,'A link restores the exact look');
  for(const bad of ['','x','1.','1.!!!','1.'+'A'.repeat(3000)])assert.equal(await evaluate(`HwasaekShare.decodeLook(${JSON.stringify(bad)})`),null,'Bad link rejected: '+bad.slice(0,8));
  const hostile=await evaluate(`(()=>{const b=s=>btoa(unescape(encodeURIComponent(JSON.stringify(s)))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
    const d=HwasaekShare.decodeLook('1.'+b({lip:{color:'#b52333',intensity:999,finish:'<img src=x onerror=alert(1)>',evil:1},eyes:{linerAngle:-500,liner:'yes'},foundation:{moles:[{x:.5,y:.5,size:40}]},__proto__:{x:1}}));
    return {name:d.lip.color?.name,palette:lips.includes(d.lip.color),intensity:d.lip.intensity,finish:d.lip.finish,evil:'evil' in d.lip,angle:d.eyes.linerAngle,liner:d.eyes.liner,moles:d.foundation.moles.length};})()`);
  assert.deepEqual(hostile,{name:'클래식 레드',palette:true,intensity:100,finish:'matte',evil:false,angle:-35,liner:false,moles:0},'Link values are mapped to palette colors and clamped');

  // Sending a link: share sheet if present, otherwise the clipboard.
  await evaluate("document.getElementById('save-open').click()");
  assert.equal(await evaluate("document.getElementById('sheet-link').hidden"),false,'The web offers look links');
  await evaluate("navigator.share=undefined;document.getElementById('sheet-link').click()");await pause(200);
  const copied=await evaluate('window.__copied');
  assert(copied?.startsWith(site.href)&&copied.includes('?look=1.'),'The link is copied: '+copied);
  assert.equal(await evaluate("document.getElementById('toast').textContent"),'링크를 복사했어요. 사진 없이 색 조합만 담겨 있어요.');

  // Opening the link applies the colors on the sample, cleans the address and skips the resume offer.
  await evaluate('HwasaekLooks.persistNow()');
  await evaluate("state=JSON.parse(JSON.stringify(initial));render()");
  await navigate(copied);await waitFor(ready);await waitFor("history.length>0",10);
  assert.equal(await evaluate('JSON.stringify(state)'),look,'The received look is applied');
  assert.equal(await evaluate('location.search'),'','The look parameter is removed from the address');
  assert.equal(await evaluate("document.getElementById('resume-prompt').hidden"),true,'No resume offer over a received look');
  assert.equal(await evaluate("document.getElementById('app-open').hidden"),true,'No app offer outside Android');
  // KakaoTalk and other in-app browsers never hand links to the app, so Android browsers offer it.
  const chromeUa=await evaluate('navigator.userAgent');
  await send('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (Linux; Android 14; SM-F700N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 KAKAOTALK/25.1.0'});
  // Record the automatic launch instead of leaving the page.
  const {identifier:launchHook}=await send('Page.addScriptToEvaluateOnNewDocument',{source:"window.__launched=[];HTMLAnchorElement.prototype.click=function(){window.__launched.push(this.href)}"});
  await navigate(copied);await waitFor("!document.getElementById('app-open').hidden",30);
  const intent=await evaluate("document.getElementById('app-open-link').getAttribute('href')");
  const linkCode=copied.split('?look=')[1];
  assert.equal(intent,`intent://hwasaek.vercel.app/?look=${linkCode}#Intent;scheme=https;package=app.hwasaek.android;S.browser_fallback_url=${encodeURIComponent('https://play.google.com/store/apps/details?id=app.hwasaek.android')};end`,'Android hands the same look to the app or the Play Store: '+intent);
  assert.deepEqual(await evaluate('window.__launched'),[intent],'Android goes to the app or the Play Store at once');
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:launchHook});
  await waitFor(ready);
  await shot('android-app-offer');
  await evaluate("document.getElementById('app-open-close').click()");
  assert.equal(await evaluate("document.getElementById('app-open').hidden"),true,'The offer can be dismissed');
  await send('Emulation.setUserAgentOverride',{userAgent:chromeUa});
  await evaluate("document.getElementById('undo-button').click()");
  assert.equal(await evaluate('Object.keys(state).some(changedPart)'),false,'Undo returns to the plain sample');
  await evaluate("document.getElementById('undo-button')");
  await navigate(site.href+'?look=1.broken');await waitFor(ready);
  await waitFor("document.getElementById('toast').textContent.includes('링크를 열지 못했어요')",5);

  // Question card: needs two looks; makes a 1080x1350 image of up to four.
  await evaluate("state=JSON.parse(JSON.stringify(initial));render();document.getElementById('save-open').click()");
  assert.equal(await evaluate("document.getElementById('sheet-ask').disabled&&document.getElementById('sheet-ask-note').textContent"),'룩을 2개 이상 담으면 만들 수 있어요');
  assert.equal(await evaluate("document.getElementById('sheet-salon').disabled&&document.getElementById('sheet-salon-note').textContent"),'머리색을 고르면 만들 수 있어요');
  await shot('save-sheet-empty');
  await evaluate("document.getElementById('save-sheet').close()");
  for(const [tab,i] of [['hair',6],['lip',3],['hair',12]])await evaluate(`selectTab('${tab}');document.querySelectorAll('#quick-swatches .quick-swatch')[${i}].click();document.getElementById('add-look').click()`);
  assert.equal(await evaluate('HwasaekLooks.looks.length'),3);
  await evaluate("document.getElementById('save-open').click()");
  assert.equal(await evaluate("!document.getElementById('sheet-ask').disabled&&document.getElementById('sheet-ask-note').textContent"),'담은 룩 3개를 카드 한 장으로 만들어요');
  await shot('save-sheet-ready');
  await evaluate("document.getElementById('sheet-ask').click()");
  await waitFor("document.getElementById('card-dialog').open&&document.getElementById('card-preview').naturalWidth>0",20);
  assert.deepEqual(await evaluate("[document.getElementById('card-preview').naturalWidth,document.getElementById('card-preview').naturalHeight]"),[1080,1350]);
  const varied=c=>`(()=>{const img=document.getElementById('card-preview'),k=document.createElement('canvas');k.width=108;k.height=135;const x=k.getContext('2d');x.drawImage(img,0,0,108,135);const d=x.getImageData(0,0,108,135).data;const set=new Set();for(let i=0;i<d.length;i+=4*7)set.add((d[i]>>4)+'-'+(d[i+1]>>4)+'-'+(d[i+2]>>4));return set.size;})()`;
  assert(await evaluate(varied())>60,'The card has photos in it');
  await shot('question-card');
  // Three looks: all are on the card by default; one can be left out, but never below two.
  assert.equal(await evaluate("!document.getElementById('card-pick').hidden&&document.querySelectorAll('.card-pick-option[aria-pressed=true]').length"),3,'Every look starts on the card');
  assert.equal(await evaluate("getComputedStyle(document.getElementById('card-dialog')).outlineStyle"),'none','No outline around the sheet');
  const firstCard=await evaluate("document.getElementById('card-preview').src");
  await evaluate("document.querySelectorAll('.card-pick-option')[1].click()");
  await waitFor(`document.getElementById('card-preview').src!==${JSON.stringify(firstCard)}&&document.getElementById('card-preview').naturalWidth>0`,20);
  assert.equal(await evaluate("document.querySelectorAll('.card-pick-option[aria-pressed=true]').length"),2,'A look can be left out');
  await evaluate("document.querySelectorAll('.card-pick-option')[0].click()");await pause(200);
  assert.equal(await evaluate("document.getElementById('toast').textContent"),'2개 이상 골라 주세요.');
  assert.equal(await evaluate("document.querySelectorAll('.card-pick-option[aria-pressed=true]').length"),2,'Two looks stay on the card');
  await shot('question-card-picked');
  await evaluate("document.getElementById('card-save').click()");
  assert.equal(await evaluate("document.getElementById('toast').textContent"),'이미지를 저장했어요.');
  assert.equal(await evaluate("document.getElementById('card-dialog').open"),false);

  // Salon card: needs a hair color.
  await evaluate("document.getElementById('save-open').click()");
  assert.equal(await evaluate("!document.getElementById('sheet-salon').disabled"),true);
  await evaluate("document.getElementById('sheet-salon').click()");
  await waitFor("document.getElementById('card-dialog').open&&document.getElementById('card-preview').naturalWidth>0",20);
  assert.equal(await evaluate("document.getElementById('card-title').textContent"),'미용실 카드');
  assert(await evaluate(varied())>60);
  await shot('salon-card');
  // Several hair colors among the screen and the collected looks: one is chosen for the card.
  const hairs=await evaluate("document.querySelectorAll('.card-pick-option').length");
  assert(hairs>=2&&await evaluate("!document.getElementById('card-pick').hidden"),'Hair colors to choose from: '+hairs);
  const firstSalon=await evaluate("document.getElementById('card-preview').src");
  await evaluate("document.querySelectorAll('.card-pick-option')[1].click()");
  await waitFor(`document.getElementById('card-preview').src!==${JSON.stringify(firstSalon)}&&document.getElementById('card-preview').naturalWidth>0`,20);
  assert.equal(await evaluate("document.querySelectorAll('.card-pick-option')[1].getAttribute('aria-pressed')"),'true');
  await evaluate("document.getElementById('card-close').click()");
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);

  // Phones: a web page cannot write to the photo library, so saving opens the share sheet
  // (its "Save image" goes to Photos). If iOS refuses the sheet after a slow export, a preview
  // asks for one more tap. Sheets open with focus on the sheet, not on their close button.
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`const coarse=window.matchMedia.bind(window);window.matchMedia=q=>q==='(pointer: coarse)'?{matches:true,media:q,addEventListener(){},removeEventListener(){}}:coarse(q);
    window.__shared=[];navigator.canShare=()=>true;navigator.share=async data=>{if(window.__denyShare){window.__denyShare=false;throw new DOMException('activation','NotAllowedError');}window.__shared.push(data.files?.[0]?.name||data.url);};`});
  await navigate(site.href);await waitFor(ready);
  await evaluate("selectTab('hair');document.querySelectorAll('#quick-swatches .quick-swatch')[6].click();document.getElementById('save-open').click()");
  assert.equal(await evaluate("document.activeElement===document.getElementById('save-sheet')"),true,'The sheet itself takes focus');
  assert.equal(await evaluate("document.getElementById('save-button-note').textContent"),"공유 창에서 '이미지 저장'을 누르면 사진 앱에 저장돼요");
  await evaluate("document.getElementById('save-button').click()");await waitFor('window.__shared.length===1',20);
  assert.match(await evaluate('window.__shared[0]'),/^hwasaek-\d+\.png$/,'Photo save goes to the share sheet');
  await evaluate("window.__denyShare=true;document.getElementById('save-open').click();document.getElementById('save-button').click()");
  await waitFor("document.getElementById('card-dialog').open",20);
  assert.deepEqual(await evaluate("[document.getElementById('card-title').textContent,document.getElementById('card-save').hidden,document.getElementById('card-share').textContent]"),['사진 저장',true,'저장하거나 보내기'],'A refused sheet falls back to a one-tap preview');
  assert.equal(await evaluate("document.activeElement===document.getElementById('card-dialog')"),true,'The preview opens without a focus box on Close');
  await evaluate("document.getElementById('card-share').click()");await waitFor('window.__shared.length===2',5);
  await waitFor("!document.getElementById('card-dialog').open",5);await pause(300); // the close event runs a task later and clears the card; a person cannot act inside that gap
  await evaluate("document.getElementById('save-open').click();document.getElementById('sheet-salon').click()");
  await waitFor("document.getElementById('card-dialog').open&&document.getElementById('card-preview').naturalWidth>0",20);
  assert.equal(await evaluate("document.getElementById('card-save').hidden&&!document.getElementById('card-share').hidden"),true,'Phones get one button for save or send');
  await evaluate("document.getElementById('card-share').click()");await waitFor('window.__shared.length===3',5);
  assert.match(await evaluate('window.__shared[2]'),/^hwasaek-salon-\d+\.png$/);
  // Toss saves images but cannot send them: asking a friend (and look links) are left out there.
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(window,'HwasaekApp',{configurable:true,get(){return {isToss:true,isAndroid:false,confirmSave(){},saveCanvas(){},whenStarted:Promise.resolve()};},set(){}});"});
  await navigate(site.href+'?toss');await waitFor(ready);
  await evaluate("document.getElementById('save-open').click()");
  assert.equal(await evaluate("[...document.querySelectorAll('#save-sheet .sheet-option,#save-sheet .save-button')].filter(b=>!b.hidden).map(b=>b.querySelector('strong').textContent).join(' / ')"),'사진 저장 / 미용실 카드 만들기 / 보관함에 넣기 / 보관함 보기','Toss sheet');
  // Android sends look links through the native share sheet (no ad) and receives them from App Links.
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"window.__links=[];Object.defineProperty(window,'HwasaekApp',{configurable:true,get(){return {isAndroid:true,canShareImages:true,canShareLinks:true,shareLink(text,url){window.__links.push([text,url]);return Promise.resolve({ok:true});},confirmSave(){},confirmShare(){},saveCanvas(){},shareCanvas(){},request(){return Promise.resolve({});},start(){},whenStarted:Promise.resolve()};},set(){}});"});
  await navigate(site.href+'?android');await waitFor(ready);
  await evaluate("selectTab('lip');document.querySelectorAll('#quick-swatches .quick-swatch')[5].click();document.getElementById('save-open').click()");
  assert.equal(await evaluate("document.getElementById('sheet-link').hidden"),false,'Android offers look links');
  await evaluate("document.getElementById('sheet-link').click()");await waitFor('window.__links.length===1',5);
  const [linkText,appLink]=await evaluate('window.__links[0]');
  assert(appLink.startsWith('https://hwasaek.vercel.app/?look=1.'),'App links point at the public web app: '+appLink);
  assert.equal(linkText,'화색에서 만든 룩이에요. 내 사진에도 입혀 볼 수 있어요.');
  const sent=await evaluate('JSON.stringify(state)');
  await evaluate("document.getElementById('reset-all').click()");
  await evaluate(`HwasaekShare.receive(${JSON.stringify(new URL(appLink).searchParams.get('look'))})`);
  assert.equal(await evaluate('JSON.stringify(state)'),sent,'A look the app was opened with applies');
  await evaluate("HwasaekShare.receive('1.broken')");
  assert.equal(await evaluate("document.getElementById('toast').textContent"),'링크를 열지 못했어요. 링크가 잘렸는지 확인해 주세요.');
  assert.deepEqual(await evaluate('window.__rejections'),[],'No unhandled rejections');
  assert.deepEqual(errors,[]);
  console.log('PASS: look links round-trip and reject bad input, received looks apply on the sample, question and salon cards render and save; phones save through the share sheet with a one-tap fallback; sheets open without a focus box; Android sends and receives look links; Android browsers send a received look to the app or the Play Store.');
});
}finally{await local?.close();}
