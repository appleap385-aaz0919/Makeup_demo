import scripts from './shared-scripts.json';
import { createTossPlatform } from './platform.js';
import { showIntro } from './intro.js';

const startup = document.getElementById('toss-startup');
try {
  // Preview fixtures exist only in the development server. Production always
  // uses Toss's real SDK and never reports a simulated save as a real save.
  const preview = import.meta.env.DEV && new URLSearchParams(location.search).get('preview') === '1';
  if (!preview && !window.__appsInTossConstants) throw new Error('토스 앱에서 화색을 열어주세요.');
  const sdk = preview ? await import('./preview-sdk.js') : await import('@apps-in-toss/web-framework');
  const adId = import.meta.env.VITE_TOSS_REWARDED_AD_GROUP_ID || (preview ? 'ait-ad-test-rewarded-id' : '');
  const platform = createTossPlatform(sdk, adId); window.HwasaekApp = platform.api;
  window.HwasaekToss = { status: platform.status };
  for (const name of scripts) await new Promise((resolve, reject) => {
    const script = document.createElement('script'); script.src = new URL(name, document.baseURI).href;
    script.onload = resolve; script.onerror = () => reject(new Error('화색을 불러오지 못했어요. 잠시 후 다시 열어주세요.')); document.head.append(script);
  });
  platform.attach(); showIntro(); startup.remove();
  if (preview) {
    const banner = document.createElement('div'); banner.className = 'toss-preview'; banner.textContent = '개발 미리보기 · 토스 권한·광고·저장은 모의 동작입니다'; document.body.append(banner);
  }
} catch (error) {
  startup.textContent = error.message || '화색을 시작하지 못했어요. 잠시 후 다시 열어주세요.';
  startup.setAttribute('role', 'alert');
}
