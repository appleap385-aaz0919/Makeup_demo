import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const toss = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.dirname(toss), shared = path.join(toss, '.shared');
await mkdir(shared, { recursive: true });
let html = await readFile(path.join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map(match => match[1]).filter(name => name !== 'native-app.js');
for (const name of [...scripts, 'photo-worker.js', ...(await readdir(root)).filter(name => name.endsWith('.css')), 'assets', 'vendor']) {
  await cp(path.join(root, name), path.join(shared, name), { recursive: true });
}
function replaceOnce(source, from, to) {
  if (source.split(from).length !== 2) throw new Error(`Shared source changed; review Toss integration: ${from.slice(0, 65)}`);
  return source.replace(from, to);
}
await cp(path.join(root, 'android/app/src/main/assets/intro-reference.png'), path.join(shared, 'assets/toss-intro-reference.png'));
await cp(path.join(toss, 'src/photo-worker.js'), path.join(shared, 'photo-worker.js'));
// Adapt generated copies only. The editor and Android sources stay untouched.
let app = await readFile(path.join(shared, 'app.js'), 'utf8');
if ((app.match(/window\.HwasaekApp\?\.isAndroid/g) || []).length !== 4) throw new Error('Review shared export integration');
app = app.replaceAll('window.HwasaekApp?.isAndroid', 'window.HwasaekApp?.isToss');
app = replaceOnce(app, "notify('사진 앱의 Pictures/Hwasaek에 저장했어요.');", 'notify(window.HwasaekApp.exportNotice);');
app = replaceOnce(app, 'const result = await window.HwasaekPhotoEngine.analyze(image,message=>{', 'let result = await window.HwasaekPhotoEngine.analyze(image,message=>{');
app = replaceOnce(app, 'photoAssessment = result.assessment;', `if(sampleMode&&result.assessment.code==='no-face'){
      // Keep the first analysis parallel with intro. Only a failed built-in
      // sample gets one fresh attempt after the host's intro transition.
      await window.HwasaekApp.whenStarted;
      if(sequence!==photoSequence)return;
      result=await window.HwasaekPhotoEngine.analyze(image,()=>{},()=>sequence===photoSequence);
      if(sequence!==photoSequence)return;
    }
    photoAssessment = result.assessment;`);
app = replaceOnce(app, "} else showPhotoStatus(photoAssessment.status,livePhoto?'일부 기능만 사용할 수 있어요':'다른 사진이 필요해요',photoAssessment.message,Boolean(livePhoto));", "} else if(sampleMode&&!livePhoto) showPhotoStatus('error','샘플 분석을 다시 시도해주세요','샘플 사진의 얼굴 분석을 완료하지 못했어요. 다시 시도하거나 내 사진을 선택해주세요.',true); else showPhotoStatus(photoAssessment.status,livePhoto?'일부 기능만 사용할 수 있어요':'다른 사진이 필요해요',photoAssessment.message,Boolean(livePhoto));");
await writeFile(path.join(shared, 'app.js'), app);
let tour = await readFile(path.join(shared, 'onboarding.js'), 'utf8');
tour = replaceOnce(tour, 'const inApp=Boolean(window.HwasaekApp?.isAndroid);', 'const inApp=Boolean(window.HwasaekApp?.isToss);');
tour = replaceOnce(tour, "pages[1].items[1][2]='광고 시청 후 사진을 저장해요. 광고를 제공할 수 없으면 광고 없이 저장해요.';", "pages[1].items[1][2]='완성한 사진의 저장 화면을 열어요. 광고가 제공되는 경우 시청 후 저장할 수 있어요.';");
// Keep the information dialog, including policy and language links.
tour = replaceOnce(tour, "help.addEventListener('click',inApp?open:showInfo);", "help.addEventListener('click',showInfo);");
await writeFile(path.join(shared, 'onboarding.js'), tour);
let i18n = await readFile(path.join(shared, 'i18n.js'), 'utf8');
i18n = replaceOnce(i18n, "document.addEventListener('DOMContentLoaded',()=>{", "(document.readyState==='loading'?cb=>document.addEventListener('DOMContentLoaded',cb):cb=>cb())(()=>{");
await writeFile(path.join(shared, 'i18n.js'), i18n);
let engine = await readFile(path.join(shared, 'photo-engine.js'), 'utf8');
engine = replaceOnce(engine, 'localAssets = Boolean(manifest?.ok);', "localAssets = Boolean(manifest?.ok);if(!localAssets)throw new Error('bundled-model-unavailable');");
engine = replaceOnce(engine, 'try { result = faceTask.detect(base); }', "const input=base.getContext('2d').getImageData(0,0,base.width,base.height);\n    try { result = faceTask.detect(input); }");
engine = replaceOnce(engine, 'const segmented = segmentTask.segment(base);', 'const segmented = segmentTask.segment(input);');
engine = replaceOnce(engine, 'const worker=getWorker(),bitmap=await createImageBitmap(base),id=++jobId;', "const worker=getWorker(),pixels=base.getContext('2d').getImageData(0,0,base.width,base.height),id=++jobId;");
engine = replaceOnce(engine, "if(!isCurrent()){bitmap.close();throw new Error('cancelled');}", "if(!isCurrent())throw new Error('cancelled');");
engine = replaceOnce(engine, 'worker.postMessage({id,bitmap},[bitmap]);', 'worker.postMessage({id,width:base.width,height:base.height,rgba:pixels.data.buffer},[pixels.data.buffer]);');
engine = replaceOnce(engine, "const base=canvas(bitmap.width,bitmap.height);base.getContext('2d').drawImage(bitmap,0,0);", "const base=canvas(bitmap.width,bitmap.height);base.getContext('2d').putImageData(bitmap,0,0);");
await writeFile(path.join(shared, 'photo-engine.js'), engine);
for (const name of ['privacy.html', 'terms.html', 'support.html']) await cp(path.join(toss, 'pages', name), path.join(shared, name));
html = html.replace(/<script src="[^"]+" defer><\/script>/g, '').replace(/\s*<meta name="google-adsense-account"[^>]+>/, '');
html = html.replace(/href="([^"/]+\.css)"/g, 'href="/$1"');
html = html.replace('width=device-width, initial-scale=1', 'width=device-width, initial-scale=1, viewport-fit=cover');
html = html.replace('</head>', '<link rel="stylesheet" href="/src/toss.css"><script type="module" src="/src/bootstrap.js"></script></head>');
html = html.replace('</body>', '<div id="toss-startup" role="status">화색을 준비하고 있어요.</div></body>');
html = html.replace('</body>', `<dialog id="toss-intro" aria-labelledby="toss-intro-title">
  <div class="toss-intro-content">
    <p class="toss-intro-brand">화색</p>
    <div class="toss-intro-portrait" aria-hidden="true"><img src="/assets/toss-intro-reference.png" alt=""></div>
    <h1 id="toss-intro-title">화색에 오신 걸<br>환영해요</h1>
    <p class="toss-intro-lead">내 사진에 메이크업과 헤어 색상을 적용하고<br>전후 모습을 비교해 보세요.</p>
    <div class="toss-intro-notes"><p>브랜드와 관계없는 가상 색상표예요.<br>사진의 조명과 원래 색상에 따라 결과가 달라질 수 있어요.</p><p>사진과 얼굴 분석은 기기 안에서만 처리하며 서버로 보내지 않아요.</p></div>
    <button id="toss-intro-start" type="button">확인하고 시작 <span aria-hidden="true">→</span></button>
    <nav aria-label="서비스 정책"><a href="privacy.html">개인정보 처리방침</a><a href="terms.html">이용약관</a></nav>
  </div>
</dialog></body>`);
await writeFile(path.join(toss, 'index.html'), html);
await writeFile(path.join(toss, 'src/shared-scripts.json'), JSON.stringify(scripts));
console.log('Toss-only shared copies prepared; web/Android source files were not changed.');
