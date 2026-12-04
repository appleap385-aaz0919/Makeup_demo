import test from 'node:test';
import assert from 'node:assert/strict';
import { albumPhotoToFile } from '../src/photo.js';
import { createRewardGate } from '../src/reward-gate.js';

function mock(outcome = 'earned') {
  let shows = 0, loads = 0;
  const sdk = {
    loadFullScreenAd: Object.assign(({ onEvent, onError }) => { loads++; if (outcome === 'no-fill') onError(); else if (outcome !== 'waiting') onEvent({ type: 'loaded' }); return () => {}; }, { isSupported: () => true }),
    showFullScreenAd: Object.assign(({ onEvent, onError }) => { shows++; if (outcome === 'error') onError(); else { if (outcome === 'earned') onEvent({ type: 'userEarnedReward' }); onEvent({ type: 'dismissed' }); onEvent({ type: 'dismissed' }); } return () => {}; }, { isSupported: () => true }),
  };
  return { sdk, get shows() { return shows; }, get loads() { return loads; } };
}
test('reward is required; dismissal alone cancels, and duplicate callbacks settle once', async () => {
  for (const [outcome, expected] of [['earned', 'earned'], ['cancelled', 'cancelled'], ['error', 'unavailable'], ['no-fill', 'unavailable'], ['waiting', 'unavailable']]) {
    const fixture = mock(outcome), gate = createRewardGate(fixture.sdk, 'test', { waitMs: 45 });
    assert.equal(await gate.authorize(), expected, outcome); gate.dispose();
    assert.equal(fixture.shows, ['earned', 'cancelled', 'error'].includes(outcome) ? 1 : 0);
  }
});
test('unconfigured and unsupported ads allow free export without an SDK show', async () => {
  const fixture = mock(), gate = createRewardGate(fixture.sdk, '');
  gate.prepare(); assert.equal(await gate.authorize(), 'unavailable'); assert.equal(fixture.shows, 0); assert.equal(fixture.loads, 0);
  const unsupported = mock(); unsupported.sdk.loadFullScreenAd.isSupported = () => false;
  assert.equal(await createRewardGate(unsupported.sdk, 'test').authorize(), 'unavailable'); assert.equal(unsupported.shows, 0);
});
test('preloading is reused and the next ad is prepared after consumption', async () => {
  const fixture = mock(), gate = createRewardGate(fixture.sdk, 'test');
  gate.prepare(); gate.prepare(); assert.equal(fixture.loads, 1);
  assert.equal(await gate.authorize(), 'earned'); await new Promise(resolve => queueMicrotask(resolve));
  assert.equal(fixture.shows, 1); assert.equal(fixture.loads, 2); assert.equal(gate.stage, 'ready'); gate.dispose();
});
test('album data is validated and its MIME comes from actual bytes', () => {
  const file = albumPhotoToFile({ type: 'PHOTO', dataUri: 'data:image/jpeg;base64,iVBORw0KGgo=' });
  assert.equal(file.type, 'image/png'); assert.equal(file.size, 8);
  for (const dataUri of ['file:///private/photo.jpg', 'https://example.com/photo.jpg', 'data:text/html;base64,PHNjcmlwdD4=', 'YWJjZA==']) assert.throws(() => albumPhotoToFile({ type: 'PHOTO', dataUri }));
  assert.throws(() => albumPhotoToFile({ type: 'VIDEO', dataUri: '/9j/AA==' }));
});
