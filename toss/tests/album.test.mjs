import test from 'node:test';
import assert from 'node:assert/strict';
import { selectAlbumPhoto } from '../src/album.js';
function mock(current, answer='allowed', errors=[]) {
  const calls=[];
  const sdk={getPermission:async p=>{calls.push(['check',p]);return current;},openPermissionDialog:async p=>{calls.push(['request',p]);return answer;},
    fetchAlbumItems:Object.assign(async options=>{calls.push(['pick',options]);const error=errors.shift();if(error)throw error;return [];},{isSupported:()=>true})};
  return {sdk,calls};
}
test('first-use permission is requested before native album access',async()=>{
  const {sdk,calls}=mock('notDetermined');assert.deepEqual(await selectAlbumPhoto(sdk),[]);
  assert.deepEqual(calls.map(c=>c[0]),['check','request','pick']);assert.deepEqual(calls[1][1],{name:'photos',access:'read'});
});
test('denial does not open album and a later user retry can allow access',async()=>{
  const {sdk,calls}=mock('denied','denied');await assert.rejects(selectAlbumPhoto(sdk),{code:'PHOTO_PERMISSION_DENIED'});
  assert(!calls.some(c=>c[0]==='pick'));sdk.openPermissionDialog=async()=> 'allowed';await selectAlbumPhoto(sdk);assert(calls.some(c=>c[0]==='pick'));
});
test('allowed users do not receive another permission dialog',async()=>{
  const {sdk,calls}=mock('allowed');await selectAlbumPhoto(sdk);assert.deepEqual(calls.map(c=>c[0]),['check','pick']);
});
test('stale native permission is requested and retried once; other errors propagate',async()=>{
  const {sdk,calls}=mock('allowed','allowed',[Object.assign(new Error(),{code:'NOT_ALLOWED'})]);await selectAlbumPhoto(sdk);
  assert.deepEqual(calls.map(c=>c[0]),['check','pick','request','pick']);
  const bad=mock('allowed','allowed',[Object.assign(new Error('invalid'),{code:'INVALID_DATA'})]);await assert.rejects(selectAlbumPhoto(bad.sdk),{code:'INVALID_DATA'});
});
