// The Android intro is a native Java view, so Toss needs its own web view.
export function showIntro() {
  const dialog = document.getElementById('toss-intro');
  dialog.showModal();
  dialog.addEventListener('cancel', event => event.preventDefault());
  document.getElementById('toss-intro-start').addEventListener('click', () => {
    dialog.close(); dialog.remove(); window.HwasaekApp.start();
  }, { once: true });
}
