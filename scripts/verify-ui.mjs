import { spawn } from 'node:child_process';
import { mkdir, writeFile, mkdtemp, readdir, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const cdpPort=process.env.HWASAEK_CDP_PORT||9226; // verify-all gives each check its own browser
const siteUrl=new URL(process.env.HWASAEK_URL || 'http://127.0.0.1:4173/').href;

const profile = await mkdtemp(path.join(tmpdir(), 'hwasaek-ui-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--disable-gpu', '--in-process-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: ['ignore','ignore','pipe'] });
let browserLog = '';
chrome.stderr.on('data', chunk => { browserLog = (browserLog + chunk).slice(-5000); });
let socket;
try {
  let target;
  for (let i = 0; i < 40; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json()).find(t => t.type === 'page'); if (target) break; } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  assert(target, 'Headless Chrome did not start');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  socket.addEventListener('close', e => console.log('Browser socket closed:', e.code, e.reason));
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let nextId = 0;
  const pending = new Map();
  const errors = [];
  const fileChooserEvents=[];
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.text);
    if (data.method === 'Page.fileChooserOpened') fileChooserEvents.push(data.params);
    if (pending.has(data.id)) { const p = pending.get(data.id); pending.delete(data.id); data.error ? p.reject(data.error) : p.resolve(data.result); }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}, socket state ${socket.readyState}`)); }, 15000);
    pending.set(id, {resolve: value => { clearTimeout(timeout); resolve(value); }, reject: error => { clearTimeout(timeout); reject(error); }});
    socket.send(JSON.stringify({id, method, params}));
  });
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: siteUrl });
  // The intro comes first on a visit; the first-visit guide waits for it.
  await waitFor("Boolean(document.getElementById('web-intro')?.open)");
  assert.equal(await evaluate("document.getElementById('onboarding-dialog').open"),false,'The guide waits for the intro');
  await evaluate("document.getElementById('web-intro-start').click()");
  await waitFor("Boolean(window.HwasaekPhotoEngine?.workerActive)&&document.getElementById('onboarding-dialog').open");
  const tourTapStarted=Date.now();
  await evaluate("document.getElementById('onboarding-next').click()");
  assert.equal(await evaluate("document.getElementById('onboarding-title').textContent"),'색 고르고 담기');
  assert(Date.now()-tourTapStarted<1000,'Onboarding advances while the real model is working');
  console.log('Onboarding during real worker inference:',Date.now()-tourTapStarted,'ms');
  await evaluate("document.getElementById('onboarding-back').click()");
  for (let i=0;i<360;i++) { if (await evaluate("document.readyState === 'complete' && document.querySelectorAll('.swatch').length === 24 && typeof livePhoto !== 'undefined' && livePhoto && photoAssessment?.status === 'ready'")) break; await new Promise(r=>setTimeout(r,250)); }
  assert.equal(await evaluate("document.getElementById('portrait').naturalWidth > 0"), true);
  assert.equal(await evaluate('document.title'),'화색 | 내 사진으로 메이크업 미리보기');
  assert.equal(await evaluate("document.querySelector('.brand').getAttribute('aria-label')"),'화색 홈');
  assert.equal(await evaluate("document.querySelector('.brand-symbol img').complete && document.querySelector('.brand-symbol img').naturalWidth > 0"),true,'New logo loads');
  assert.equal(await evaluate("document.querySelectorAll('.swatch').length"), 24);
  assert.equal(await evaluate("document.getElementById('intensity-section').hidden"),true,'Foundation has no strength control');
  await mkdir('screenshots',{recursive:true});
  assert.equal(await evaluate("document.getElementById('onboarding-dialog').open"),true,'First visit starts onboarding automatically');
  const tourInitial=await evaluate('JSON.stringify(state)');
  const click=async selector=>{await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');const point=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});};
  for(const [width,height] of [[375,667],[440,956],[768,1024],[1440,900]]){
    await evaluate("document.getElementById('onboarding-close').click()");
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<=800});
    await click('#show-onboarding');await click('#info-guide');
    for(let step=0;step<4;step++){
      await waitFor("document.getElementById('onboarding-card').style.visibility === 'visible'");
      await new Promise(r=>setTimeout(r,220));
      assert.equal(await evaluate("(()=>{const r=document.getElementById('onboarding-card').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()"),true,'Onboarding card fits the viewport');
      const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(`screenshots/onboarding-${width}-${step+1}.png`,Buffer.from(shot.data,'base64'));
      if(step===1){
        await click('#tab-lip');assert.equal(await evaluate('activeTab'),'foundation','Onboarding blocks background editing');
        if(width<=440)assert.equal(await evaluate("(()=>{const paths=Array.from(document.querySelectorAll('[data-tour-arrow]')),a=paths[0].getPointAtLength(0),b=paths[1].getPointAtLength(0);return Math.abs(a.x-b.x)>document.getElementById('onboarding-card').offsetWidth*.25})()"),true,'Mobile coach arrows use separate lanes');
      }
      if(step===3){
        const text=await evaluate("document.getElementById('onboarding-content').textContent");assert(text.includes('웹 콘텐츠에 다크 모드 강제 적용')&&text.includes('밝은 웹페이지')&&text.includes('밝은 화면 모드'));
        await click('#onboarding-back');assert.equal(await evaluate("document.getElementById('onboarding-title').textContent"),'저장과 보관');await click('#onboarding-next');
      }
      await click('#onboarding-next');
    }
    await waitFor("!document.getElementById('onboarding-dialog').open && document.activeElement.id==='show-onboarding'");
    assert.equal(await evaluate('JSON.stringify(state)'),tourInitial,'Help preserves all makeup settings');
  }
  await evaluate("localStorage.removeItem('hwasaek.onboarding.v1');localStorage.setItem('colormatch.onboarding.v1','seen')");
  await send('Page.reload');
  for(let i=0;i<360;i++){if(await evaluate("document.readyState==='complete' && typeof livePhoto!=='undefined' && Boolean(livePhoto)"))break;await new Promise(r=>setTimeout(r,250));}
  assert.equal(await evaluate("document.getElementById('onboarding-dialog').open"),false,'Returning visit does not show either onboarding');
  assert.equal(await evaluate("localStorage.getItem('hwasaek.onboarding.v1')"),'seen','Rename migrates the existing visitor preference');
  await click('#show-onboarding');await click('#info-guide');assert.equal(await evaluate("document.getElementById('onboarding-dialog').open"),true,'Help replays from first step on returning visits');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor("!document.getElementById('onboarding-dialog').open");
  for(const width of [320,375,440]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
    // On phones the full eye menu lives in the expanded color sheet.
    await evaluate("setEditorView('colors');document.getElementById('tab-eyes').click();document.querySelector('[data-eye-tool=liner]').click()");
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const before=await evaluate("({scroll:document.querySelector('.eye-menu').scrollLeft,tabs:Array.from(document.querySelectorAll('[data-eye-tool]')).map(b=>({left:b.getBoundingClientRect().left,width:b.getBoundingClientRect().width}))})");
    await evaluate("document.getElementById('liner-toggle').click()");
    assert.equal(await evaluate("document.querySelector('[data-eye-tool=liner] .tool-dot').hidden"),false);
    const after=await evaluate("({scroll:document.querySelector('.eye-menu').scrollLeft,tabs:Array.from(document.querySelectorAll('[data-eye-tool]')).map(b=>({left:b.getBoundingClientRect().left,width:b.getBoundingClientRect().width}))})");
    assert.deepEqual(after,before,'Enabling eyeliner does not shift any tab or scroll position');assert(before.tabs[1].width>=94,'Eyeliner reserves a wider tab');
    await screenshot(`liner-tab-stable-${width}`);await evaluate("document.getElementById('liner-toggle').click()");
  }
  await evaluate('history=[]');
  await send('Emulation.setDeviceMetricsOverride',{width:375,height:667,deviceScaleFactor:1,mobile:true});
  await evaluate("setEditorView('colors');document.getElementById('tab-eyes').click();document.querySelector('[data-eye-tool=shadow]').click();document.querySelector('.eye-menu').scrollLeft=0");
  await waitFor("document.querySelector('.eye-menu-wrap').classList.contains('can-scroll-next')");await screenshot('mobile-eye-tabs-start');
  const cue=await evaluate("(()=>{const b=document.querySelector('.eye-menu-cue-next'),r=b.getBoundingClientRect();return {width:r.width,height:r.height,icon:b.querySelector('svg').getBoundingClientRect().width}})()");
  assert(cue.width>=44&&cue.height>=44&&cue.icon>=28,'Overflow control has a large outlined icon and touch target');
  await click('.eye-menu-cue-next');await waitFor("!document.querySelector('.eye-menu-wrap').classList.contains('can-scroll-next')");
  assert.equal(await evaluate('eyeTool'),'shadow','Overflow arrow scrolls without selecting a tool');
  await click('.eye-menu-cue-prev');await waitFor("document.querySelector('.eye-menu').scrollLeft<1");
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  const swipe=await evaluate("(()=>{const r=document.querySelector('.eye-menu').getBoundingClientRect();return{x:r.left+r.width*.85,y:r.top+r.height/2,move:r.width*.7}})()");
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:swipe.x,y:swipe.y,id:1}]});
  for(let i=1;i<=6;i++)await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:swipe.x-swipe.move*i/6,y:swipe.y,id:1}]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await waitFor("document.querySelector('.eye-menu').scrollLeft>40");
  assert.equal(await evaluate('eyeTool'),'shadow','Swiping tabs does not change the selected tool');
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await evaluate("document.querySelector('[data-eye-tool=shadow]').focus({preventScroll:true})");
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'End',code:'End',windowsVirtualKeyCode:35});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'End',code:'End',windowsVirtualKeyCode:35});
  assert.equal(await evaluate('eyeTool'),'lens');
  await waitFor("!document.querySelector('.eye-menu-wrap').classList.contains('can-scroll-next')");await screenshot('mobile-eye-tabs-end');
  await click('[data-eye-tool=aegyo]');assert.equal(await evaluate('eyeTool'),'aegyo','A revealed tab can be selected with a pointer');
  for(const width of [320,375,600,801,1024,1440]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:width>800?1100:844,deviceScaleFactor:1,mobile:width<=800});
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    assert.equal(await evaluate("(()=>{const a=document.querySelector('.brand-area').getBoundingClientRect(),b=document.getElementById('header-actions').getBoundingClientRect();return a.right<=b.left+1&&b.right<=innerWidth})()"),true,'Logo help and header actions do not overlap');
    if(width>800)assert.equal(await evaluate("(()=>{const m=document.querySelector('.eye-menu').getBoundingClientRect();return Array.from(document.querySelectorAll('[data-eye-tool]')).every(b=>{const r=b.getBoundingClientRect();return r.left>=m.left-1&&r.right<=m.right+1})})()"),true,'PC shows all six eye tools without scrolling');
  }
  await evaluate("setEditorView('normal');document.getElementById('tab-foundation').click()");
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  await evaluate("document.querySelectorAll('.swatch')[9].click(); document.getElementById('tab-lip').click(); document.querySelectorAll('.swatch')[6].click(); document.getElementById('tab-blush').click(); document.querySelectorAll('.swatch')[2].click(); document.getElementById('tab-eyes').click(); document.querySelector('[data-eye-tool=liner]').click(); document.getElementById('liner-toggle').click(); document.querySelector('[data-eye-tool=aegyo]').click(); document.getElementById('aegyo-toggle').click(); document.querySelector('[data-eye-tool=shadow]').click(); document.querySelectorAll('.swatch')[6].click();");
  assert.equal(await evaluate("document.getElementById('liner-toggle').getAttribute('aria-checked')"), 'true');
  assert.equal(await evaluate("document.getElementById('aegyo-toggle').getAttribute('aria-checked')"), 'true');
  await evaluate("document.querySelector('.no-color').click()");
  assert.equal(await evaluate('state.eyes.color'), null);
  assert.equal(await evaluate('state.eyes.liner'), true);
  assert.equal(await evaluate('state.eyes.aegyo && state.eyes.aegyoIntensity === 40'), true);
  await evaluate("document.getElementById('undo-button').click(); document.getElementById('tab-hair').click(); document.querySelectorAll('.swatch')[8].click()");
  assert.notEqual(await evaluate('state.hair.color'), null);
  await evaluate("document.getElementById('tab-foundation').click()");
  assert.equal(await evaluate("document.querySelector('.swatch[aria-pressed=true]').getAttribute('aria-label')"), '21호 뉴트럴');
  assert.equal(await evaluate("document.querySelector('.swatch[aria-pressed=true] span:last-child').textContent"), '21호 뉴트럴','Swatches show color names instead of internal codes');
  await evaluate("document.getElementById('compare-view').click(); document.getElementById('split-slider').value=35; document.getElementById('split-slider').dispatchEvent(new Event('input',{bubbles:true}))");
  assert.equal(await evaluate("document.getElementById('comparison-original').style.clipPath"), 'inset(0px 65% 0px 0px)');
  await evaluate("document.getElementById('original-button').click()");
  assert.equal(await evaluate("document.getElementById('split-slider').hidden"), true);
  assert.equal(await evaluate('originalMode && !comparisonMode'),true,'Original view exits split comparison');
  assert.equal(await evaluate("document.getElementById('original-button').textContent"),'적용 후 보기');
  await evaluate("document.getElementById('original-button').click()");
  assert.equal(await evaluate('!originalMode && !comparisonMode'),true,'One button toggles back to the edited photo');
  await evaluate("document.getElementById('compare-view').click();document.getElementById('compare-view').click()");
  assert.equal(await evaluate('!originalMode && !comparisonMode'),true,'Comparison toggles off to the edited photo');
  await evaluate("setComparison(false); document.getElementById('tab-lip').click()");
  await mkdir('screenshots', {recursive:true});
  async function screenshot(name) {
    await evaluate("document.getElementById('toast').classList.remove('visible')");
    await new Promise(r=>setTimeout(r,250));
    const shot = await send('Page.captureScreenshot', {format:'png', captureBeyondViewport:true});
    await writeFile(`screenshots/${name}.png`, Buffer.from(shot.data,'base64'));
  }
  // Makeup swatches must retain their actual colors when the browser requests auto darkening.
  await send('Emulation.setDeviceMetricsOverride', {width:1024,height:768,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setEmulatedMedia', {features:[{name:'prefers-color-scheme',value:'dark'}]});
  await send('Emulation.setAutoDarkModeOverride', {enabled:true});
  await evaluate("document.getElementById('tab-foundation').click()");
  await screenshot('tablet-auto-dark');
  const tabletColors=await evaluate("({scheme:getComputedStyle(document.documentElement).colorScheme,paper:getComputedStyle(document.querySelector('.editor')).backgroundColor,swatch:getComputedStyle(document.querySelector('.swatch-circle')).backgroundColor})");
  console.log('Tablet auto-dark colors:',tabletColors);
  assert.equal(tabletColors.paper,'rgb(255, 255, 255)','Auto darkening must preserve the light editor background');
  assert.equal(tabletColors.swatch,'rgb(245, 223, 211)','Auto darkening must preserve foundation 13N');
  // Computed CSS can remain unchanged while auto darkening alters the painted pixels.
  const tabletShot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
  const paintedSwatch=await evaluate(`(async()=>{const image=new Image();image.src='data:image/png;base64,${tabletShot.data}';await image.decode();const rect=document.querySelector('.swatch-circle').getBoundingClientRect();const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d');ctx.drawImage(image,Math.floor(rect.x+rect.width/2),Math.floor(rect.y+rect.height/2),1,1,0,0,1,1);return Array.from(ctx.getImageData(0,0,1,1).data)})()`);
  assert.deepEqual(paintedSwatch,[245,223,211,255],'The painted foundation chip must match its actual RGB color');
  await send('Emulation.setAutoDarkModeOverride', {enabled:false});
  await send('Emulation.setEmulatedMedia', {features:[]});
  await send('Emulation.setDeviceMetricsOverride', {width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  await evaluate("document.getElementById('tab-lip').click()");
  async function checkZoom(screenshotName) {
    // Zoom works in place: no separate photo window.
    await evaluate("setComparison(true); photoZoom.reset()");
    const before = await evaluate("JSON.stringify({state,tab:activeTab})");
    await evaluate("document.getElementById('photo-zoom-in').click();document.getElementById('photo-zoom-in').click()");
    assert.equal(await evaluate("document.getElementById('photo-zoom-value').textContent"),'150%');
    assert.equal(await evaluate("document.getElementById('portrait').style.transform!=='' && document.getElementById('portrait').style.transform === document.getElementById('rendered-photo').style.transform && document.getElementById('portrait').style.transform === document.querySelector('#comparison-original img').style.transform"),true,'All photo layers share zoom');
    assert.equal(await evaluate("document.getElementById('split-slider').hidden"), false,'Comparison stays available while zoomed');
    if (screenshotName) await screenshot(screenshotName);
    await evaluate("document.getElementById('photo-zoom-out').click()");
    assert.equal(await evaluate("document.getElementById('photo-zoom-value').textContent"),'125%');
    await evaluate("document.getElementById('photo-zoom-reset').click()");
    assert.equal(await evaluate("document.getElementById('photo-zoom-value').textContent"),'100%');
    // Phones rest with the photo filling the frame; larger screens rest untransformed.
    assert.equal(await evaluate("photoZoom.atHome&&!document.querySelector('.portrait-viewport').classList.contains('is-zoomed')&&(phoneLayout.matches||document.getElementById('portrait').style.transform==='')"),true,'Reset returns to the resting view');
    await evaluate("for(let i=0;i<20;i++)document.getElementById('photo-zoom-in').click()");
    assert.equal(await evaluate("document.getElementById('photo-zoom-value').textContent === '400%' && document.getElementById('photo-zoom-in').disabled"),true);
    await evaluate("for(let i=0;i<20;i++)document.getElementById('photo-zoom-out').click()");
    assert.equal(await evaluate("document.getElementById('photo-zoom-value').textContent === '50%' && document.getElementById('photo-zoom-out').disabled"),true);
    for(const scale of [50,75]){
      if(scale===75)await evaluate("document.getElementById('photo-zoom-in').click()");
      // Button zooms glide for about a third of a second; compare the settled photo.
      await evaluate("new Promise(resolve=>setTimeout(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)),420))");
      const points=await evaluate("(()=>{const f=$('portrait-frame').getBoundingClientRect(),v=document.querySelector('.portrait-viewport').getBoundingClientRect(),y=Math.max(v.top+15,Math.min(v.bottom-15,f.top+f.height/2));return [[f.left+f.width*.05,y-8],[f.left+f.width*.05,y+8],[f.right-f.width*.05,y-8],[f.right-f.width*.05,y+8]]})()");
      const sample=async()=>{const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});return evaluate(`(async()=>{const image=new Image();image.src='data:image/png;base64,${shot.data}';await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const c=canvas.getContext('2d');c.drawImage(image,0,0);return ${JSON.stringify(points)}.map(([x,y])=>Array.from(c.getImageData(Math.floor(x),Math.floor(y),1,1).data))})()`);};
      const withOriginal=await sample();
      if(screenshotName)await screenshot(`${screenshotName}-${scale}`);
      await evaluate("$('comparison-original').style.visibility='hidden'");
      const withoutOriginal=await sample();
      await evaluate("$('comparison-original').style.removeProperty('visibility')");
      // A painted box changes pixels by tens of levels; edge antialiasing by one or two.
      const close=(a,b)=>a.every((pixel,i)=>pixel.every((value,j)=>Math.abs(value-b[i][j])<=4));
      assert(close(withOriginal,withoutOriginal),`${scale}% comparison must not paint a box outside the scaled photo: ${JSON.stringify([withOriginal,withoutOriginal])}`);
      assert.equal(await evaluate("getComputedStyle($('comparison-original')).backgroundColor"),'rgba(0, 0, 0, 0)');
      await evaluate("$('original-button').click()");
      assert.equal(await evaluate('originalMode&&!comparisonMode'),true,'Original view works while zoomed out');
      assert(close(await sample(),withoutOriginal),'Original view also leaves the photo surround unchanged');
      await evaluate("$('compare-view').click()");
    }
    await evaluate("document.getElementById('photo-zoom-reset').click()");
    assert.equal(await evaluate("JSON.stringify({state,tab:activeTab})"),before,'Zoom never changes makeup or the active tab');
    await evaluate("setComparison(false)");
  }
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
  assert.equal(await evaluate("getComputedStyle(document.getElementById('save-button')).backgroundColor"), 'rgb(91, 33, 182)');
  await screenshot('desktop');
  for(const width of [1440,1024,900,820,768,601,600,390,320]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:width>800?1100:844,deviceScaleFactor:1,mobile:width<1100});
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const placement=await evaluate("(()=>{const frame=document.getElementById('portrait-frame').getBoundingClientRect(),inside=id=>{const r=document.getElementById(id).getBoundingClientRect();return r.left>=frame.left-1&&r.right<=frame.right+1&&r.top>=frame.top-1&&r.bottom<=frame.bottom+1};const left=document.querySelector('.overlay-top-left').getBoundingClientRect(),right=document.querySelector('.overlay-top-right').getBoundingClientRect();return{photoTools:inside('upload-button')&&inside('compare-view'),separate:left.right<=right.left,unique:document.querySelectorAll('#upload-button').length===1&&document.querySelectorAll('#save-button').length===1&&document.querySelectorAll('#save-open').length===1,save:document.getElementById('save-open').parentElement.id||document.getElementById('save-open').parentElement.className,undoInHeader:Boolean(document.getElementById('undo-button').closest('.header'))}})()");
    assert(placement.photoTools,'Photo tools sit on the photo at every width');
    assert(placement.separate,'Left and right photo tools never overlap');
    assert(placement.unique,'Moving controls never creates duplicate buttons');
    assert(placement.undoInHeader,'Undo and clear-all live in the header');
    assert.equal(placement.save,'header-actions','Save sits in the header on every screen size');
    assert.equal(await evaluate("Array.from(document.querySelectorAll('.photo-overlay button:not([hidden]),.header button')).filter(b=>b.getBoundingClientRect().width).every(b=>b.getBoundingClientRect().height>=36)"),true,'Photo and header buttons keep large touch targets');
    assert.equal(await evaluate('document.documentElement.scrollWidth<=window.innerWidth'),true,'Photo tools never cause horizontal page overflow');
    if(width===1024||width===768)await screenshot('photo-actions-'+width);
    if(width===320)await screenshot('mobile-undo-320');
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1024,height:1100,deviceScaleFactor:1,mobile:true});
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  await send('Page.setInterceptFileChooserDialog',{enabled:true});
  const uploadPoint=await evaluate("(()=>{const r=document.getElementById('upload-button').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()");
  await send('Input.dispatchMouseEvent',{type:'mousePressed',...uploadPoint,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',...uploadPoint,button:'left',clickCount:1});
  for(let i=0;i<20&&!fileChooserEvents.length;i++)await new Promise(r=>setTimeout(r,50));
  assert.equal(fileChooserEvents.length,1,'The relocated tablet button opens the native file picker');
  await send('Page.setInterceptFileChooserDialog',{enabled:false});
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  await checkZoom('desktop-zoom');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate("setEditorView('normal');new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
  assert.equal(await evaluate("Boolean(document.querySelector('.header #save-open'))&&!document.getElementById('photo-dialog')&&!document.getElementById('photo-size-button')"),true,'Phones save from the header; the separate photo window is gone');
  const photoHeight=await evaluate("document.getElementById('portrait-frame').getBoundingClientRect().height");
  assert(photoHeight>=innerHeightOf(844)*.55,'The photo uses most of a phone screen: '+photoHeight);
  assert.equal(await evaluate("!document.getElementById('quick-bar').hidden&&getComputedStyle(document.getElementById('editor-panel')).display==='none'"),true,'Phones start with the one-row quick bar');
  await evaluate("document.getElementById('photo-big-button').click()");
  assert(await evaluate("document.getElementById('portrait-frame').getBoundingClientRect().height")>photoHeight+20,'Photo grows when the color rows fold away');
  assert.equal(await evaluate("getComputedStyle(document.getElementById('zoom-controls')).display"),'flex','Zoom buttons appear with the larger photo');
  await evaluate("document.getElementById('photo-big-button').click()");
  assert(Math.abs(await evaluate("document.getElementById('portrait-frame').getBoundingClientRect().height")-photoHeight)<3,'Photo returns to its normal size');
  await evaluate("document.getElementById('quick-more').click()");
  assert.equal(await evaluate("getComputedStyle(document.getElementById('editor-panel')).display!=='none'&&document.querySelector('.editor').getBoundingClientRect().height>innerHeight*.5"),true,'All colors open as a taller sheet');
  await evaluate("document.getElementById('tab-eyes').click()");
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
  assert.equal(await evaluate('document.documentElement.scrollHeight <= window.innerHeight'), true, 'Page must fit the mobile viewport');
  const portraitBefore = await evaluate("document.getElementById('portrait-frame').getBoundingClientRect().top");
  await evaluate("document.getElementById('editor-panel').scrollTop = 300");
  assert.equal(await evaluate("document.getElementById('portrait-frame').getBoundingClientRect().top"), portraitBefore, 'Portrait must stay visible while palette scrolls');
  assert.equal(await evaluate("document.getElementById('editor-panel').scrollTop > 0"), true);
  await evaluate("document.getElementById('editor-panel').scrollTop = 0");
  await screenshot('mobile-eyes');
  const setRange=async(id,value)=>evaluate(`(()=>{const el=document.getElementById(${JSON.stringify(id)});el.value=${value};el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await evaluate("document.querySelector('[data-eye-tool=liner]').click()");
  assert.equal(await evaluate("document.getElementById('color-section').hidden && document.getElementById('intensity-section').hidden && !document.getElementById('liner-settings').hidden"),true);
  await setRange('liner-thickness',80); await setRange('liner-length',70); await setRange('liner-intensity',95);
  assert.equal(await evaluate('state.eyes.linerThickness === 80 && state.eyes.linerLength === 70 && state.eyes.linerIntensity === 95'),true);
  await evaluate("document.getElementById('undo-button').click()");
  assert.equal(await evaluate('state.eyes.linerIntensity'),75,'Undo only last slider change');
  await screenshot('mobile-liner');
  assert.equal(await evaluate("document.querySelector('.eye-menu').getBoundingClientRect().width > document.getElementById('editor-panel').clientWidth*.8"),true,'Mobile eye tabs use the panel width');
  await evaluate("document.getElementById('reset-eye-tool').click()");
  assert.equal(await evaluate('!state.eyes.liner && Boolean(state.eyes.color) && state.eyes.aegyo'),true,'Liner reset preserves shadow and aegyo');
  await evaluate("document.getElementById('undo-button').click(); document.querySelector('[data-eye-tool=aegyo]').click()");
  await setRange('aegyo-position',35);
  assert.equal(await evaluate('state.eyes.aegyoPosition'),35);
  await screenshot('mobile-aegyo');
  await evaluate("document.querySelector('[data-eye-tool=shadow]').click()");
  assert.equal(await evaluate("!document.getElementById('shadow-settings').hidden"),true);
  await setRange('shadow-height',100);await setRange('shadow-width',100);
  await evaluate("document.getElementById('shadow-settings').scrollIntoView({block:'end'})");
  await screenshot('mobile-shadow-range');
  await evaluate("document.querySelector('[data-eye-tool=liner]').click();document.querySelector('[data-eye-tool=shadow]').click()");
  assert.equal(await evaluate('state.eyes.shadowHeight === 100 && state.eyes.shadowWidth === 100'),true,'Shadow dimensions survive menu changes');
  await evaluate("document.getElementById('reset-part').click()");
  assert.equal(await evaluate('!state.eyes.color && state.eyes.liner && state.eyes.aegyo'),true,'Shadow reset preserves other eye tools');
  assert.equal(await evaluate('state.eyes.shadowHeight === 50 && state.eyes.shadowWidth === 50'),true,'Shadow reset restores both dimensions');
  await evaluate("document.getElementById('undo-button').click(); document.getElementById('tab-blush').click()");
  await setRange('blush-size',85);
  await evaluate("document.getElementById('blush-settings').scrollIntoView({block:'end'})");
  await screenshot('mobile-blush');
  assert.equal(await evaluate('state.blush.size'),85);
  for (const tool of ['shadow','liner','aegyo']) {
    await evaluate(`document.getElementById('tab-eyes').click();document.querySelector('[data-eye-tool=${tool}]').click()`);
    assert.equal(await evaluate("document.querySelectorAll('[data-eye-tool][aria-pressed=true]').length"),1);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),true);
  }
  await evaluate("setEditorView('normal');document.getElementById('tab-lip').click()");
  await screenshot('mobile');
  await checkZoom('mobile-zoom');
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await evaluate("setComparison(false);document.getElementById('tab-hair').click();photoZoom.reset()");
  const touchCenter=await evaluate("(()=>{const r=document.querySelector('.portrait-viewport').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()");
  const touches=distance=>[{x:touchCenter.x-distance,y:touchCenter.y,id:1},{x:touchCenter.x+distance,y:touchCenter.y,id:2}];
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touches(40)});
  await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touches(80)});
  await new Promise(r=>setTimeout(r,150));
  assert(await evaluate("parseInt(document.getElementById('photo-zoom-value').textContent)")>=190,'Real touch pinch zooms in');
  await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touches(50)});
  await new Promise(r=>setTimeout(r,150));
  const pinchedDown=await evaluate("parseInt(document.getElementById('photo-zoom-value').textContent)");
  assert(pinchedDown<150,'Real touch pinch zooms out: '+pinchedDown);
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await evaluate('originalMode'),false,'A pinch never triggers the hold-to-compare view');
  await evaluate("document.getElementById('photo-zoom-in').click();document.getElementById('photo-zoom-in').click()");
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touchCenter.x,y:touchCenter.y,id:1}]});
  await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touchCenter.x+45,y:touchCenter.y,id:1}]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await evaluate("!document.getElementById('portrait').style.transform.startsWith('translate(0px,')"),true,'Zoomed image pans with one finger');
  await screenshot('mobile-pinch-zoom');
  await evaluate("photoZoom.reset()");
  // Holding the photo shows the original until release.
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touchCenter.x,y:touchCenter.y,id:1}]});
  await new Promise(r=>setTimeout(r,650));
  assert.equal(await evaluate('originalMode'),true,'Holding the photo shows the original');
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await waitFor('!originalMode');
  // Lips and eyes zoom to themselves on phones; other tabs return to the resting
  // view, which fills the frame around the whole face.
  await evaluate("document.getElementById('tab-lip').click()");
  assert(await evaluate('!photoZoom.atHome&&photoZoom.scale>(restingView()?.scale||1)*1.2'),'Lip tab zooms to the lips');
  await evaluate("document.getElementById('tab-hair').click()");
  assert.equal(await evaluate('photoZoom.atHome'),true,'Hair tab returns to the resting view');
  await evaluate('new Promise(resolve=>setTimeout(resolve,420))');
  assert.equal(await evaluate("(()=>{const v=document.querySelector('.portrait-viewport').getBoundingClientRect(),p=livePhoto.points,w=livePhoto.base.width,h=livePhoto.base.height,img=$('portrait'),r=img.getBoundingClientRect(),fit=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight),cw=img.naturalWidth*fit,ch=img.naturalHeight*fit,left=r.left+(r.width-cw)/2,top=r.top+(r.height-ch)/2;const xs=p.map(q=>left+q.x/w*cw),ys=p.map(q=>top+q.y/h*ch);return Math.min(...xs)>=v.left-1&&Math.max(...xs)<=v.right+1&&Math.min(...ys)>=v.top-1&&Math.max(...ys)<=v.bottom+1})()"),true,'The resting view keeps the whole face on screen');
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 1, mobile: true });
  for (const tab of ['foundation','lip','blush','eyes','hair']) {
    await evaluate(`document.getElementById('tab-${tab}').click()`);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true, `${tab} overflows at 320px`);
  }
  for(const tool of ['shadow','liner','aegyo']) {
    await evaluate(`document.getElementById('tab-eyes').click();document.querySelector('[data-eye-tool=${tool}]').click()`);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth && document.documentElement.scrollHeight <= window.innerHeight'),true,tool+' fits 320px');
  }
  await checkZoom();
  // Exercise the expanded palettes and point/lens editing against the real sample.
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evaluate("setEditorView('colors');window.qaFeatureState=clone(state)");
  for(const part of ['lip','blush','eyes']){
    await evaluate(`document.getElementById('tab-${part}').click();if(activeTab==='eyes')document.querySelector('[data-eye-tool=shadow]').click()`);
    for(const family of ['레드','핑크','코랄','오렌지','브라운/누드','플럼/버건디']){
      await evaluate(`[...document.querySelectorAll('#tone-filters button')].find(b=>b.textContent===${JSON.stringify(family)}).click();document.querySelectorAll('.swatch')[1].click()`);
      assert.equal(await evaluate("[...document.querySelectorAll('#tone-filters [aria-label=\"색상 계열\"] button[aria-pressed=true]')].map(b=>b.textContent).join()"),family,'One color family chip is on');
      assert.equal(await evaluate('state[activeTab].color.family'),family);
      assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),true,'Palette filters fit the screen');
    }
    await evaluate("[...document.querySelectorAll('#tone-filters button')].find(b=>b.textContent==='전체').click()");
  }
  await evaluate("[...document.querySelectorAll('#tone-filters button')].find(b=>b.textContent==='글로시').click();document.querySelectorAll('.swatch')[5].click()");
  assert.equal(await evaluate("state.eyes.shadowFinish==='gloss' && state.eyes.color.finish==='gloss' && document.querySelectorAll('#swatch-grid .gloss-swatch').length===48"),true);
  await screenshot('mobile-gloss-palette');
  await evaluate("document.querySelector('[data-eye-tool=liner]').click()");
  await setRange('liner-angle',-30);
  assert.equal(await evaluate('state.eyes.linerAngle'),-30);
  await screenshot('mobile-liner-direction');
  await evaluate("document.querySelector('[data-eye-tool=lens]').click()");
  assert.equal(await evaluate('livePhoto.lensAvailable'),true,'Real iris landmarks enable lenses');
  await evaluate("document.querySelectorAll('.swatch')[8].click()");
  await setRange('lens-ring',85);
  assert.equal(await evaluate('state.eyes.lensColor.code'), 'C08');
  await screenshot('mobile-lenses');
  await evaluate("document.getElementById('reset-part').click()");
  assert.equal(await evaluate("!state.eyes.lensColor && Boolean(state.eyes.color) && state.eyes.linerAngle===-30"),true,'Lens reset preserves other eye effects');
  await evaluate("document.getElementById('undo-button').click();document.getElementById('tab-foundation').click();document.querySelector('[data-skin-tool=moles]').click()");
  const clickPoint=async(x,y)=>{await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});};
  for(const landmark of [205,425,151]){
    await evaluate("document.getElementById('add-mole').click()");
    const point=await evaluate(`(()=>{const rect=moleImageRect(),p=livePhoto.points[${landmark}];return{x:rect.left+p.x/livePhoto.base.width*rect.width,y:rect.top+p.y/livePhoto.base.height*rect.height}})()`);
    await clickPoint(point.x,point.y);
  }
  assert.equal(await evaluate('state.foundation.moles.length'),3,'Three real photo taps create three marks');
  assert.equal(await evaluate("document.getElementById('add-mole').disabled"),true);
  await evaluate("document.querySelector('#mole-list button').click()");
  await setRange('mole-size',85);
  const oldMole=await evaluate('clone(state.foundation.moles[0])');
  const mark=await evaluate("(()=>{const r=document.querySelector('[data-mole-index=\"0\"]').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()");
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:mark.x,y:mark.y,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:mark.x+10,y:mark.y+12,buttons:1});
  await new Promise(r=>setTimeout(r,80));
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:mark.x+10,y:mark.y+12,button:'left',clickCount:1});
  assert.notDeepEqual(await evaluate('state.foundation.moles[0]'),oldMole,'Marks drag in photo coordinates');
  await evaluate("document.getElementById('undo-button').click()");
  assert.deepEqual(await evaluate('state.foundation.moles[0]'),oldMole,'Undo reverses a full drag');
  await evaluate("document.querySelector('[data-mole-move=right]').click()");
  assert(await evaluate('state.foundation.moles[0].x')>oldMole.x,'Arrow controls adjust mark position');
  await screenshot('mobile-beauty-marks');
  await evaluate("setEditorView('photo');document.getElementById('photo-zoom-in').click();document.getElementById('photo-zoom-in').click()");
  // Zoom and the photo-view change glide for 0.34s; measure the mark once the photo has stopped.
  await new Promise(r=>setTimeout(r,700));
  const zoomedMark=await evaluate("(()=>{const r=document.querySelector('[data-mole-index=\"0\"]').getBoundingClientRect(),image=moleImageRect();return{x:r.left+r.width/2,y:r.top+r.height/2,width:image.width,oldX:state.foundation.moles[0].x}})()");
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:zoomedMark.x,y:zoomedMark.y,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:zoomedMark.x+8,y:zoomedMark.y+8,buttons:1});
  await new Promise(r=>setTimeout(r,80));
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:zoomedMark.x+8,y:zoomedMark.y+8,button:'left',clickCount:1});
  await screenshot('mobile-mark-zoom');
  const movedMarkX=await evaluate('state.foundation.moles[0].x');
  assert(Math.abs(movedMarkX-zoomedMark.oldX-8/zoomedMark.width)<.002,'Mark drag follows zoomed photo coordinates: '+JSON.stringify({zoomedMark,movedMarkX}));
  await evaluate("photoZoom.reset();setEditorView('colors')");
  await evaluate("document.querySelector('[data-skin-tool=foundation]').click();document.querySelectorAll('.swatch')[9].click();document.getElementById('reset-part').click()");
  assert.equal(await evaluate('state.foundation.moles.length'),3,'Foundation reset preserves beauty marks');
  await evaluate("document.querySelector('[data-skin-tool=moles]').click()");
  await evaluate("document.getElementById('delete-mole').click()");
  assert.equal(await evaluate('state.foundation.moles.length'),2);
  await evaluate("document.getElementById('reset-moles').click()");
  assert.equal(await evaluate('state.foundation.moles.length'),0);
  await evaluate("state=window.qaFeatureState;skinTool='foundation';eyeTool='shadow';selectedMole=-1;moleArmed=false;activeTab='foundation';render()");
  // Hair and brows share six blonde shades, while retaining independent controls.
  await evaluate("window.qaBlondeState=clone(state);document.getElementById('tab-hair').click();Array.from(document.querySelectorAll('#tone-filters button')).find(b=>b.textContent==='블론드').click()");
  assert.equal(await evaluate("document.querySelectorAll('#swatch-grid .swatch').length"),7,'Six blondes and the none option are available');
  await evaluate("document.querySelectorAll('#swatch-grid .swatch')[2].click()");
  assert.equal(await evaluate('state.hair.color.code'),'H20');
  await setRange('intensity',75);
  for(const [width,height] of [[320,740],[375,667],[440,956],[768,1024],[1440,1100]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<=800});
    await evaluate("setEditorView('colors');document.getElementById('tab-hair').click()");
    assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'The extra hair filter does not overflow the page');
    assert.equal(await evaluate("Array.from(document.querySelectorAll('#swatch-grid .swatch')).every(b=>{const r=b.getBoundingClientRect();return r.width>=44&&r.height>=44&&parseFloat(getComputedStyle(b).fontSize)>=11})"),true,'Blonde swatches retain readable labels and touch targets');
    await screenshot(`blonde-hair-${width}`);
    await evaluate("document.getElementById('tab-eyes').click();document.querySelector('[data-eye-tool=brow]').click()");
    assert.equal(await evaluate("document.querySelectorAll('#brow-palette button').length"),24,'Twenty-three brow colors and none are available');
    await evaluate("Array.from(document.querySelectorAll('#brow-palette button')).find(b=>b.getAttribute('aria-label')==='눈썹 골든 블론드').click()");
    await evaluate("document.querySelector('#brow-palette button[aria-pressed=true]').scrollIntoView({block:'nearest'})");
    await screenshot(`blonde-brow-${width}`);
    assert.equal(await evaluate('state.eyes.browColor.hex===state.hair.color.hex'),true,'Golden blonde matches across hair and brows');
  }
  await evaluate("document.getElementById('reset-eye-tool').click()");assert.equal(await evaluate('!state.eyes.browColor&&state.hair.color.code===\'H20\''),true,'Brow reset keeps the selected hair color');
  await evaluate("document.getElementById('undo-button').click()");assert.equal(await evaluate('state.eyes.browColor.code'),'B10','Undo restores the blonde brow');
  await evaluate("state=window.qaBlondeState;hairCategory='전체';activeTab='foundation';eyeTool='shadow';render()");
  // Keep one analysis pending to check the loading state and cancellation deterministically.
  await send('DOM.enable');
  const doc = await send('DOM.getDocument');
  const fileInput = await send('DOM.querySelector', { nodeId:doc.root.nodeId, selector:'#photo-input' });
  await evaluate('window.qaOriginalAnalyze=window.HwasaekPhotoEngine.analyze; window.HwasaekPhotoEngine.analyze=()=>new Promise(()=>{})');
  await send('DOM.setFileInputFiles', {nodeId:fileInput.nodeId,files:[path.resolve('scripts/fixtures/tied-portrait.png')]});
  for (let i=0;i<30;i++) { if(await evaluate("document.getElementById('portrait-frame').classList.contains('photo-mode')")) break; await new Promise(r=>setTimeout(r,100)); }
  assert.equal(await evaluate("document.getElementById('rendered-photo').hidden"), true);
  assert.equal(await evaluate('state.foundation.moles.length===0 && history.every(snapshot=>snapshot.foundation.moles.length===0)'),true,'New photos clear mark positions and their old undo snapshots');
  assert.equal(await evaluate("document.getElementById('save-button').disabled"), true);
  await evaluate("window.HwasaekPhotoEngine.analyze=window.qaOriginalAnalyze; document.getElementById('return-sample').click()");
  for(let i=0;i<100;i++){if(await evaluate('Boolean(livePhoto)'))break;await new Promise(r=>setTimeout(r,100));}
  await evaluate("document.getElementById('reset-all').click()");
  assert.equal(await evaluate("document.getElementById('look-summary').textContent"), '아직 적용한 메이크업이 없어요.');
  await evaluate("document.getElementById('undo-button').click()");
  assert.notEqual(await evaluate("document.getElementById('look-summary').textContent"), '아직 적용한 메이크업이 없어요.');
  await send('Browser.setDownloadBehavior', { behavior:'allow', downloadPath:path.resolve('screenshots') });
  const exportStarted = Date.now();
  assert.equal(await evaluate("document.getElementById('save-button').disabled"),false,'Export is available after restored real analysis');
  await evaluate("document.getElementById('save-button').click()");
  await waitFor("!savingImage && document.getElementById('toast').textContent.includes('저장했어요')",30);
  assert.equal(await evaluate("document.getElementById('toast').textContent"), '이미지를 저장했어요.');
  let exported;
  for (let i=0;i<200;i++) { // the file lands a little after the toast, later still when checks run together
    for (const name of await readdir('screenshots')) {
      if (!/^hwasaek-\d+\.png$/.test(name)) continue;
      const info = await stat(path.join('screenshots',name));
      if (info.mtimeMs >= exportStarted && info.size > 1000) exported = name;
    }
    if (exported) break;
    await new Promise(r=>setTimeout(r,100));
  }
  assert(exported, 'A complete exported PNG must exist on disk');
  // Test application recovery with controlled analysis results, not a claim of model accuracy.
  const unavailable={foundation:false,lip:false,blush:false,eyes:false,hair:false};
  async function uploadAgain() {
    await send('DOM.setFileInputFiles',{nodeId:fileInput.nodeId,files:[path.resolve('scripts/fixtures/tied-portrait.png')]});
  }
  function innerHeightOf(height){return height;}
  async function waitFor(expression,seconds=3) {
    for(let i=0;i<seconds*20;i++){if(await evaluate(expression))return;await new Promise(r=>setTimeout(r,50));}
    assert.fail(`UI did not settle: ${expression}; ${await evaluate("JSON.stringify({savingImage,disabled:document.getElementById('save-button').disabled,toast:document.getElementById('toast').textContent})")}`);
  }
  const rejectedPhotos=[
    ['no-face','얼굴을 찾지 못했어요. 얼굴이 보이는 다른 사진을 선택해주세요.'],
    ['multiple-faces','얼굴이 여러 명 보여요. 한 사람만 나온 사진을 선택해주세요.'],
    ['side-face','얼굴이 옆으로 많이 돌아가 있어요. 양쪽 눈과 입이 보이는 정면 사진을 선택해주세요.'],
    ['small-face','얼굴이 너무 작게 보여요. 얼굴 부분을 잘라내거나 더 가까이 찍은 사진을 선택해주세요.'],
    ['cropped-face','얼굴 일부가 사진 밖으로 잘려 있어요. 이마부터 턱까지 보이는 사진을 선택해주세요.'],
  ];
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  for(const [code,message] of rejectedPhotos){
    await evaluate(`window.HwasaekPhotoEngine.analyze=async()=>({assessment:${JSON.stringify({status:'blocked',code,message,available:unavailable})}})`);
    await uploadAgain();
    await waitFor(`photoAssessment?.code === ${JSON.stringify(code)}`);
    assert.equal(await evaluate("document.getElementById('photo-status-message').textContent"),message);
    assert.equal(await evaluate("document.getElementById('rendered-photo').hidden"),true);
    assert.equal(await evaluate("document.getElementById('save-button').disabled"),true);
    assert.equal(await evaluate("Array.from(document.querySelectorAll('.swatch')).every(b=>b.disabled)"),true);
    if(code==='no-face')await screenshot('photo-no-face');
  }
  await evaluate("window.HwasaekPhotoEngine.analyze=async()=>{throw new Error('model-timeout')}");
  await uploadAgain();
  await waitFor("photoAssessment?.code === 'model-error'");
  assert.equal(await evaluate("document.getElementById('retry-analysis').hidden"),false);
  assert.equal(await evaluate("document.getElementById('photo-status-message').textContent.includes('사진의 문제는 아니에요')"),true);
  await screenshot('photo-model-error');
  await evaluate(`window.HwasaekPhotoEngine.analyze=async(image)=>({assessment:{status:'limited',code:'partial',message:'눈 위치가 불확실해 눈 화장은 꺼두었어요.',available:{foundation:true,lip:true,blush:true,eyes:false,hair:false}},renderer:{base:image,render(target){target.width=image.naturalWidth;target.height=image.naturalHeight;target.getContext('2d').drawImage(image,0,0)}}})`);
  await evaluate("document.getElementById('retry-analysis').click()");
  await waitFor("photoAssessment?.code === 'partial'");
  await evaluate("document.getElementById('tab-eyes').click()");
  assert.equal(await evaluate("document.getElementById('liner-toggle').disabled && document.getElementById('aegyo-toggle').disabled"),true);
  await evaluate("document.querySelector('[data-eye-tool=lens]').click()");
  assert.equal(await evaluate("document.getElementById('lens-ring').disabled && Array.from(document.querySelectorAll('.swatch')).every(button=>button.disabled)"),true,'Uncertain eyes disable lenses');
  await evaluate("document.getElementById('tab-lip').click()");
  assert.equal(await evaluate("document.querySelector('.swatch').disabled"),false);
  assert.equal(await evaluate("document.getElementById('rendered-photo').hidden"),false);
  await checkZoom();
  await evaluate("window.HwasaekPhotoEngine.analyze=()=>new Promise(resolve=>{window.qaResolveAnalysis=resolve})");
  await uploadAgain();
  await waitFor("typeof window.qaResolveAnalysis === 'function' && photoAssessment?.status === 'loading'");
  await evaluate(`window.HwasaekPhotoEngine.analyze=window.qaOriginalAnalyze; document.getElementById('use-sample-photo').click(); window.qaResolveAnalysis({assessment:${JSON.stringify({status:'blocked',code:'no-face',message:'STALE RESULT',available:unavailable})}})`);
  await waitFor("sampleMode && Boolean(livePhoto) && document.getElementById('photo-status').hidden");
  assert.equal(await evaluate("document.getElementById('portrait').getAttribute('src')"),'assets/sample-long-hair.jpg');
  const brokenImage=path.join(profile,'broken.png');
  await writeFile(brokenImage,Buffer.from('not an image'));
  await send('DOM.setFileInputFiles',{nodeId:fileInput.nodeId,files:[brokenImage]});
  await waitFor("document.getElementById('toast').textContent.includes('사진을 읽을 수 없어요')");
  assert.equal(await evaluate('sampleMode'),true);
  assert.deepEqual(errors, []);
  console.log('PASS: makeup UI, PNG export, zoom, mobile layout, rejected photo states, model-error recovery, partial feature restriction, stale analysis cancellation, corrupt file handling. Model outputs were simulated for recovery tests.');
  console.log('Screenshots: screenshots/desktop.png, screenshots/mobile.png');
  await send('Browser.close');
} catch(error) {
  console.error(browserLog);
  throw error;
} finally {
  if (socket) socket.close();
  chrome.kill();
  if(path.dirname(path.resolve(profile)) === path.resolve(tmpdir()) && path.basename(profile).startsWith('hwasaek-ui-')) {
    await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100}).catch(error=>console.error('Temporary browser profile cleanup:',error.code));
  }
}
