const permission = { name: 'photos', access: 'read' };
function denied() {
  return Object.assign(new Error('사진을 선택하려면 화색의 사진 접근을 허용해주세요. ‘사진 바꾸기’를 다시 누르면 권한을 요청해요.'), { code: 'PHOTO_PERMISSION_DENIED' });
}
export async function selectAlbumPhoto(sdk) {
  const pick = sdk.Device?.getAlbumItems || sdk.fetchAlbumItems;
  if (!pick?.isSupported() || typeof sdk.getPermission !== 'function' || typeof sdk.openPermissionDialog !== 'function') {
    throw new Error('토스 앱을 최신 버전으로 업데이트한 뒤 다시 선택해주세요.');
  }
  const current = await sdk.getPermission(permission);
  if (current !== 'allowed' && await sdk.openPermissionDialog(permission) !== 'allowed') throw denied();
  const options = { types: ['PHOTO'], maxCount: 1, maxWidth: 1600, base64: true };
  try { return await pick(options); }
  catch (error) {
    // A native permission may change after the bridge's initial check.
    if (error.code !== 'NOT_ALLOWED') throw error;
    if (await sdk.openPermissionDialog(permission) !== 'allowed') throw denied();
    try { return await pick(options); }
    catch (retryError) {
      if (retryError.code === 'NOT_ALLOWED') throw new Error('사진 접근을 완료하지 못했어요. 화색을 닫았다가 다시 열어 사진을 선택해주세요.');
      throw retryError;
    }
  }
}
