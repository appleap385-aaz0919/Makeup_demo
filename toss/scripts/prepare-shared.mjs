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
// Adapt generated copies only. The editor and Android sources stay untouched.
let app = await readFile(path.join(shared, 'app.js'), 'utf8');
if ((app.match(/window\.HwasaekApp\?\.isAndroid/g) || []).length !== 4) throw new Error('Review shared export integration');
app = app.replaceAll('window.HwasaekApp?.isAndroid', 'window.HwasaekApp?.isToss');
app = replaceOnce(app, "notify('사진 앱의 Pictures/Hwasaek에 저장했어요.');", "notify('저장 화면을 열었어요. 저장할 위치를 선택해주세요.');");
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
await writeFile(path.join(shared, 'photo-engine.js'), engine);
for (const name of ['privacy.html', 'terms.html', 'support.html']) await cp(path.join(toss, 'pages', name), path.join(shared, name));
html = html.replace(/<script src="[^"]+" defer><\/script>/g, '').replace(/\s*<meta name="google-adsense-account"[^>]+>/, '');
html = html.replace(/href="([^"/]+\.css)"/g, 'href="/$1"');
html = html.replace('width=device-width, initial-scale=1', 'width=device-width, initial-scale=1, viewport-fit=cover');
html = html.replace('</head>', '<link rel="stylesheet" href="/src/toss.css"><script type="module" src="/src/bootstrap.js"></script></head>');
html = html.replace('</body>', '<div id="toss-startup" role="status">화색을 준비하고 있어요.</div></body>');
await writeFile(path.join(toss, 'index.html'), html);
await writeFile(path.join(toss, 'src/shared-scripts.json'), JSON.stringify(scripts));
console.log('Toss-only shared copies prepared; web/Android source files were not changed.');
