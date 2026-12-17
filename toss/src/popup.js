export function exportCopy(withAd, os) {
  const guide = os === 'ios'
    ? '공유 화면에서 ‘이미지 저장’을 선택하면 사진 앱에 저장돼요.'
    : os === 'android'
      ? '사진을 저장한 뒤 공유 화면이 열려요. 공유하지 않으려면 닫아도 돼요.'
      : '기기의 저장·공유 화면이 열려요. 화면 안내에 따라 사진을 저장해주세요.';
  return {
    description: (withAd ? '광고를 끝까지 보면 저장을 진행해요. 광고가 없으면 바로 진행해요.\n\n' : '') + guide,
    action: withAd ? '광고 보고 저장' : os === 'android' ? '사진 저장' : '저장 화면 열기',
    after: os === 'ios' ? guide : '저장·공유 요청을 전달했어요. 갤러리에서 사진을 확인해주세요.',
  };
}
export function confirmExport(withAd, os) {
  const copy = exportCopy(withAd, os);
  const dialog = document.createElement('dialog'); dialog.className = 'toss-export-dialog';
  dialog.setAttribute('aria-labelledby', 'toss-export-title'); dialog.setAttribute('aria-describedby', 'toss-export-description');
  dialog.innerHTML = '<h2 id="toss-export-title">사진을 저장할까요?</h2><p id="toss-export-description"></p><div class="toss-popup-actions"><button value="cancel">취소</button><button value="confirm"></button></div>';
  dialog.querySelector('p').textContent = copy.description;
  const confirm = dialog.querySelector('[value=confirm]'); confirm.textContent = copy.action;
  document.body.append(dialog);
  return new Promise(resolve => {
    const previous = document.activeElement;
    dialog.addEventListener('click', event => { if (event.target.matches('button')) dialog.close(event.target.value); });
    dialog.addEventListener('close', () => { const accepted = dialog.returnValue === 'confirm'; dialog.remove(); previous?.focus(); resolve(accepted); }, { once: true });
    dialog.showModal(); dialog.querySelector('[value=cancel]').focus();
  });
}
