import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),dist=path.join(root,'dist');
const scripts=JSON.parse(await readFile(path.join(root,'src/shared-scripts.json'),'utf8'));
for(const file of [...scripts,'photo-worker.js','vendor/vision/ready.json','vendor/vision/face_landmarker.task','vendor/vision/selfie_multiclass.tflite','vendor/vision/wasm/vision_wasm_internal.wasm','privacy.html','terms.html','support.html'])assert((await stat(path.join(dist,file))).isFile(),`Missing Toss asset: ${file}`);
assert((await readFile(path.join(dist,'app.js'),'utf8')).includes('window.HwasaekApp?.isToss'));
assert((await readFile(path.join(dist,'photo-engine.js'),'utf8')).includes('bundled-model-unavailable'));
assert((await readFile(path.join(dist,'photo-engine.js'),'utf8')).includes('faceTask.detect(input)'));
assert((await readFile(path.join(dist,'photo-worker.js'),'utf8')).includes('new ImageData(new Uint8ClampedArray(rgba)'));
assert(!(await readFile(path.join(dist,'index.html'),'utf8')).includes('google-adsense-account'));
let bytes=0;
async function inspect(folder){for(const entry of await readdir(folder,{withFileTypes:true})){const name=path.join(folder,entry.name);if(entry.isDirectory())await inspect(name);else{bytes+=(await stat(name)).size;if(folder===path.join(dist,'assets')&&entry.name.endsWith('.js'))assert(!(await readFile(name,'utf8')).includes('__tossPreview'),'Preview fixture leaked into release');}}}
await inspect(dist);assert(bytes<=100*1024*1024,'Unpacked Toss bundle exceeds 100MB');
console.log(`Toss bundle assets checked: ${(bytes/1024/1024).toFixed(1)} MiB, actual models/worker present, no preview fixtures.`);
