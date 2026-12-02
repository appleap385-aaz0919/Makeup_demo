import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {browserTask} from './browser-test.mjs';

const output = new URL('../android/store-listing/media/', import.meta.url);
const captures = new URL('../screenshots/info-footer/android-final/', import.meta.url);
await mkdir(output, {recursive:true});
const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 48 48"><rect width="48" height="48" fill="#5b21b6"/><g fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"><path d="M21 10h6M15 16h18"/><ellipse cx="24" cy="29" rx="8.5" ry="7"/></g></svg>`;
const screenshot = (await readFile(new URL('editor-en.png', captures))).toString('base64');
const feature = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500"><rect width="1024" height="500" fill="#f6f0fc"/><circle cx="898" cy="260" r="280" fill="#e5d6f7"/><text x="64" y="88" fill="#5b21b6" font-family="Arial,sans-serif" font-size="22" font-weight="700" letter-spacing="4">HWASAEK</text><g fill="#2c1745" font-family="Arial,sans-serif" font-size="54" font-weight="700"><text x="64" y="192">Your next look,</text><text x="64" y="258">in your photo.</text></g><text x="66" y="314" fill="#665474" font-family="Arial,sans-serif" font-size="23">Makeup and hair color preview</text><g><circle cx="88" cy="391" r="24" fill="#bc4766"/><circle cx="154" cy="391" r="24" fill="#e59b8b"/><circle cx="220" cy="391" r="24" fill="#a97e93"/><circle cx="286" cy="391" r="24" fill="#816150"/><circle cx="352" cy="391" r="24" fill="#5b21b6"/></g><rect x="675" y="21" width="214" height="458" rx="16" fill="#fff"/><image x="679" y="25" width="206" height="450" href="data:image/png;base64,${screenshot}" preserveAspectRatio="xMidYMid meet"/></svg>`;
await browserTask(async ({send,evaluate}) => {
  const render = async (file,svg,width,height) => {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await evaluate(`document.documentElement.innerHTML=${JSON.stringify('<head><style>html,body{margin:0;background:#fff}svg{display:block}</style></head><body>'+svg+'</body>')}`);
    await evaluate('Promise.all([...document.images].map(i=>i.decode()))');
    await evaluate('document.fonts.ready');
    const result = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(new URL(file,output),Buffer.from(result.data,'base64'));
  };
  await render('icon.png',icon,512,512);
  await render('feature.png',feature,1024,500);
  for (const [locale,code] of [['ko-KR','ko'],['en-US','en'],['ja-JP','ja'],['zh-CN','zh-CN'],['es-ES','es']]) {
    await mkdir(new URL(`${locale}/`,output),{recursive:true});
    for (const name of ['editor','eyes']) {
      const png=(await readFile(new URL(`${name}-${code}.png`,captures))).toString('base64');
      // Preserve the complete real capture at its original aspect ratio on a 9:16 canvas.
      const frame=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="1080" height="1920" fill="#f6f0fc"/><image x="0" y="0" width="1080" height="1920" href="data:image/png;base64,${png}" preserveAspectRatio="xMidYMid meet"/></svg>`;
      await render(`${locale}/${name}.png`,frame,1080,1920);
    }
  }
});
console.log('Prepared 512px icon, 1024×500 feature graphic and two actual app screenshots per language.');
