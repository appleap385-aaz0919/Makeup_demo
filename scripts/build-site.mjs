import { access, cp, mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './prepare-i18n.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'dist');
const files = [
  'index.html', 'app.js', 'hair-guide.js', 'share.js', 'looks.js', 'native-app.js', 'face-quality.js', 'photo-engine.js',
  'photo-worker.js', 'photo-zoom.js', 'color-palettes.js', 'onboarding.js', 'i18n.js', 'locales',
  ...(await readdir(root)).filter(name => name.endsWith('.css')),
  'privacy.html', 'terms.html', 'support.html', 'android-release.json', 'app-ads.txt', 'assets', 'vendor'
];
// Validate inputs before replacing only this repository's generated output.
await access(path.join(root, 'vendor/vision/ready.json'));
for (const file of files) await access(path.join(root, file));
if (path.dirname(output) !== root || path.basename(output) !== 'dist') throw new Error('Invalid build output path');
await rm(output, { recursive: true, force: true });
await mkdir(output);
for (const file of files) await cp(path.join(root, file), path.join(output, file), { recursive: true });
// Android App Links: the site proves which signed app may open its look links.
// Only the web deploy needs it; the Android bundle task leaves it out.
const assetLinks = path.join(root, '.well-known', 'assetlinks.json');
if (await access(assetLinks).then(() => true, () => false)) {
  const links = JSON.parse(await (await import('node:fs/promises')).readFile(assetLinks, 'utf8'));
  const ok = Array.isArray(links) && links.some(item => item?.target?.package_name === 'app.hwasaek.android' && item.target.sha256_cert_fingerprints?.length > 0 && item.target.sha256_cert_fingerprints.every(f => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f)));
  if (!ok) throw new Error('.well-known/assetlinks.json must name app.hwasaek.android with SHA-256 fingerprints');
  await mkdir(path.join(output, '.well-known'));
  await cp(assetLinks, path.join(output, '.well-known', 'assetlinks.json'));
}
console.log('HWASAEK static files prepared in dist/ (including bundled models).');
