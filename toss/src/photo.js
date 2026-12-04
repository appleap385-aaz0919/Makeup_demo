export function albumPhotoToFile(item) {
  if (!item || item.type !== 'PHOTO' || typeof item.dataUri !== 'string') throw new Error('사진을 읽을 수 없어요. 다른 사진을 선택해주세요.');
  const source = item.dataUri;
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([\s\S]+)$/.exec(source);
  if (source.startsWith('data:') && !match || source.startsWith('file:') || source.startsWith('http')) throw new Error('사진 데이터를 가져오지 못했어요. 다시 선택해주세요.');
  const encoded = (match ? match[2] : source).replace(/\s/g, '');
  if (!encoded || encoded.length > 28_000_000) throw new Error('20MB 이하의 사진을 선택해주세요.');
  const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
  let type;
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) type = 'image/jpeg';
  else if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) type = 'image/png';
  else if (String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') type = 'image/webp';
  else throw new Error('JPG, PNG, WebP 사진을 선택해주세요.');
  if (bytes.length > 20 * 1024 * 1024) throw new Error('20MB 이하의 사진을 선택해주세요.');
  return new File([bytes], `selected.${type.split('/')[1]}`, { type });
}
