// Development-only fixtures, removed from the production bundle by Vite.
const fixture = window.__tossPreview = { adCase: new URLSearchParams(location.search).get('adCase') || 'earned', picks: [], saves: [], events: [], urls: [], capture: false, photoPermission:'notDetermined', permissionRequests:0, permissionResult:'allowed' };
export async function getPermission() { return fixture.photoPermission; }
export function getPlatformOS() { return new URLSearchParams(location.search).get('os') || 'android'; }
export async function openPermissionDialog() { fixture.permissionRequests++;return fixture.photoPermission=fixture.permissionResult; }
export function getOperationalEnvironment() { return 'sandbox'; }
export const SafeArea = { get: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), subscribe: () => () => {} };
export const graniteEvent = { addEventListener: (_, { onEvent }) => { fixture.back = onEvent; return () => {}; } };
export async function closeView() { fixture.closed = true; }
export async function openURL(url) { fixture.urls.push(url); }
export async function setSecureScreen({ enabled }) { fixture.capture = enabled; return { enabled }; }
export const fetchAlbumItems = Object.assign(async () => { const item = fixture.picks.shift(); if (item instanceof Error) throw item; return item ? [item] : []; }, { isSupported: () => true });
export async function saveBase64Data(data) { fixture.saves.push(data); }
export const loadFullScreenAd = Object.assign(({ onEvent, onError }) => {
  const timer = setTimeout(() => { if (fixture.adCase === 'no-fill') onError(new Error('No fill')); else onEvent({ type: 'loaded' }); }, 40);
  return () => clearTimeout(timer);
}, { isSupported: () => true });
export const showFullScreenAd = Object.assign(({ onEvent }) => {
  const outcome = fixture.adCase; fixture.events.push('show');
  const timer = setTimeout(() => {
    if (outcome === 'show-error') { onEvent({ type: 'failedToShow' }); return; }
    if (outcome !== 'cancelled') onEvent({ type: 'userEarnedReward', data: { unitType: 'image', unitAmount: 1 } });
    onEvent({ type: 'dismissed' });
  }, 500);
  return () => clearTimeout(timer);
}, { isSupported: () => true });
