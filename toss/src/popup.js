export function confirmExport(withAd) {
  const dialog = document.createElement('dialog'); dialog.className = 'toss-export-dialog';
  dialog.setAttribute('aria-labelledby', 'toss-export-title'); dialog.setAttribute('aria-describedby', 'toss-export-description');
  dialog.innerHTML = '<h2 id="toss-export-title">사진을 저장할까요?</h2><p id="toss-export-description"></p><div class="toss-popup-actions"><button value="cancel">취소</button><button value="confirm"></button></div>';
  dialog.querySelector('p').textContent = withAd ? '광고를 끝까지 보면 사진 저장 화면이 열려요. 광고가 없으면 바로 저장할 수 있어요.' : '저장 화면에서 사진을 저장할 위치를 선택해주세요.';
  const confirm = dialog.querySelector('[value=confirm]'); confirm.textContent = withAd ? '광고 보고 저장' : '저장 화면 열기';
  document.body.append(dialog);
  return new Promise(resolve => {
    const previous = document.activeElement;
    dialog.addEventListener('click', event => { if (event.target.matches('button')) dialog.close(event.target.value); });
    dialog.addEventListener('close', () => { const accepted = dialog.returnValue === 'confirm'; dialog.remove(); previous?.focus(); resolve(accepted); }, { once: true });
    dialog.showModal(); dialog.querySelector('[value=cancel]').focus();
  });
}
