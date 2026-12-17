import { albumPhotoToFile } from './photo.js';
import { createRewardGate } from './reward-gate.js';
import { confirmExport, exportCopy } from './popup.js';
import { selectAlbumPhoto } from './album.js';

export function createTossPlatform(sdk, adId) {
  const gate = createRewardGate(sdk, adId);
  const os = sdk.Device?.os || sdk.getPlatformOS?.();
  let begin;
  const whenStarted = new Promise(resolve => { begin = resolve; });
  let worker, picking = false, confirmed = false, confirmationExpires = 0;
  const status = { captureProtection: false, environment: sdk.getOperationalEnvironment() };
  const show = message => window.notify ? window.notify(message) : console.warn(message);
  let policySequence = 0;
  async function openPolicy(name) {
    const sequence = ++policySequence;
    try {
      const response = await fetch(new URL(name, document.baseURI)); if (!response.ok) throw new Error();
      const source = new DOMParser().parseFromString(await response.text(), 'text/html').querySelector('main');
      if (!source || sequence !== policySequence) return;
      let dialog = document.querySelector('.toss-policy-dialog');
      if (!dialog) {
        dialog = document.createElement('dialog'); dialog.className = 'toss-policy-dialog'; dialog.setAttribute('aria-label', '서비스 정책');
        const close = document.createElement('button'); close.className = 'toss-policy-close'; close.textContent = '닫기'; close.addEventListener('click', () => dialog.close());
        dialog.append(close, document.createElement('article')); document.body.append(dialog);
        dialog.addEventListener('close', () => { ++policySequence; dialog.remove(); }, { once: true });
      }
      dialog.querySelector('article').replaceChildren(...source.childNodes);
      dialog.scrollTop = 0; if (!dialog.open) dialog.showModal();
    } catch { show('안내를 불러오지 못했어요. 다시 눌러주세요.'); }
  }
  function cancelExport() { confirmed = false; worker?.terminate(); worker = undefined; }
  async function pickPhoto(input) {
    if (picking) return;
    picking = true; const button = document.getElementById('upload-button'); button.disabled = true;
    try {
      const items = await selectAlbumPhoto(sdk);
      if (!items.length) return;
      const file = albumPhotoToFile(items[0]);
      const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (error) {
      show(error.message || '사진을 가져오지 못했어요. 다시 선택해주세요.');
    } finally { picking = false; button.disabled = false; }
  }
  async function saveCanvas(canvas) {
    if (!confirmed || Date.now() > confirmationExpires) throw new Error('저장 버튼을 다시 눌러주세요.');
    confirmed = false;
    const rgba = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const currentWorker = new Worker(new URL('./export-worker.js', import.meta.url), { type: 'module' }); worker = currentWorker;
    // Catch preparation errors immediately while the independent ad promise runs.
    const prepared = new Promise(resolve => {
      const timer = setTimeout(() => { currentWorker.terminate(); resolve({ error: true }); }, 30000);
      const finish = data => { clearTimeout(timer); resolve(data); };
      currentWorker.onmessage = ({ data }) => finish(data);
      currentWorker.onerror = () => finish({ error: true });
      currentWorker.postMessage({ width: canvas.width, height: canvas.height, rgba: rgba.buffer }, [rgba.buffer]);
    });
    try {
      const outcome = await gate.authorize();
      if (outcome === 'cancelled') throw new Error('광고 시청을 마치지 않아 저장을 취소했어요. 편집 내용은 그대로 남아 있어요.');
      const image = await prepared;
      if (image.error || !image.data) throw new Error('사진을 준비하지 못했어요. 다시 시도해주세요.');
      if (outcome === 'unavailable' && gate.configured) show('광고를 불러올 수 없어 광고 없이 저장해요.');
      await sdk.saveBase64Data({ data: image.data, fileName: `hwasaek-${Date.now()}.png`, mimeType: 'image/png' });
    } finally { currentWorker.terminate(); if (worker === currentWorker) worker = undefined; }
  }
  const api = {
    isAndroid: false, isToss: true, whenStarted, start: () => begin(), exportNotice: exportCopy(false, os).after,
    async confirmSave() {
      if (!await confirmExport(gate.configured, os)) throw Object.assign(new Error(''), { handled: true });
      confirmed = true; confirmationExpires = Date.now() + 45000;
    },
    saveCanvas,
    async request(type) { if (type === 'cancelSave') cancelExport(); },
  };
  function attach() {
    document.addEventListener('click', event => {
      if (event.target.id === 'photo-input') {
        event.preventDefault(); event.stopImmediatePropagation(); pickPhoto(event.target); return;
      }
      const link = event.target.closest('a[href]'); if (!link) return;
      const url = new URL(link.href, document.baseURI), name = url.pathname.split('/').at(-1);
      if (url.origin === location.origin && ['privacy.html', 'terms.html', 'support.html'].includes(name)) {
        event.preventDefault(); event.stopImmediatePropagation(); openPolicy(name);
      } else if (url.protocol === 'mailto:' || url.protocol === 'https:' && url.origin !== location.origin) {
        event.preventDefault(); event.stopImmediatePropagation();
        sdk.openURL(url.href).catch(() => show('링크를 열지 못했어요. 다시 눌러주세요.'));
      }
    }, true);
    try {
      const updateInsets = insets => document.documentElement.style.setProperty('--toss-safe-bottom', `${Math.max(0, insets.bottom || 0)}px`);
      updateInsets(sdk.SafeArea.get()); sdk.SafeArea.subscribe({ onEvent: updateInsets });
    } catch { /* env(safe-area-inset-bottom) remains the fallback. */ }
    sdk.setSecureScreen({ enabled: true }).then(result => { status.captureProtection = Boolean(result.enabled); }).catch(() => {});
    sdk.graniteEvent.addEventListener('backEvent', { onEvent: () => {
      const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
      if (dialog) dialog.close(); else sdk.closeView();
    } });
    const tour = document.getElementById('onboarding-dialog');
    if (tour.open) tour.addEventListener('close', gate.prepare, { once: true }); else gate.prepare();
    window.addEventListener('pagehide', () => { cancelExport(); gate.dispose(); }, { once: true });
  }
  return { api, attach, status };
}
