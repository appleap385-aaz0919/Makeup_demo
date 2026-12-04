// A prepared ad is consumed once. Only an earned reward followed by dismissal
// allows rewarded export; no inventory/load/show failure allows free export.
export function createRewardGate(sdk, id, { waitMs = 2500 } = {}) {
  let stage = 'idle', cachedAt = 0, loadCleanup, showCleanup, disposed = false;
  const configured = Boolean(id);
  function prepare() {
    if (disposed || !configured || stage === 'loading' || stage === 'ready') return;
    if (!sdk.loadFullScreenAd.isSupported() || !sdk.showFullScreenAd.isSupported()) { stage = 'unavailable'; return; }
    stage = 'loading';
    try {
      loadCleanup?.();
      loadCleanup = sdk.loadFullScreenAd({ options: { adGroupId: id },
        onEvent: event => { if (!disposed && stage === 'loading' && event.type === 'loaded') { stage = 'ready'; cachedAt = Date.now(); } },
        onError: () => { if (!disposed && stage === 'loading') stage = 'unavailable'; },
      });
    } catch { stage = 'unavailable'; }
  }
  async function authorize() {
    if (disposed || !configured) return 'unavailable';
    if (stage === 'ready' && Date.now() - cachedAt > 55 * 60 * 1000) stage = 'idle';
    prepare();
    const started = Date.now();
    while (stage === 'loading' && Date.now() - started < waitMs && !disposed) await new Promise(resolve => setTimeout(resolve, 40));
    if (stage !== 'ready' || disposed) return 'unavailable';
    stage = 'showing';
    return new Promise(resolve => {
      let earned = false, finished = false;
      function finish(outcome) {
        if (finished) return;
        finished = true; stage = 'idle';
        // Defer cleanup so synchronous SDK mocks and callbacks are also safe.
        queueMicrotask(() => { showCleanup?.(); showCleanup = undefined; prepare(); });
        resolve(outcome);
      }
      try {
        showCleanup = sdk.showFullScreenAd({ options: { adGroupId: id },
          onEvent: event => {
            if (finished || disposed) return;
            if (event.type === 'userEarnedReward') earned = true;
            if (event.type === 'dismissed') finish(earned ? 'earned' : 'cancelled');
            if (event.type === 'failedToShow') finish('unavailable');
          }, onError: () => finish('unavailable'),
        });
      } catch { finish('unavailable'); }
    });
  }
  return { configured, prepare, authorize, dispose() { disposed = true; loadCleanup?.(); showCleanup?.(); }, get stage() { return stage; } };
}
