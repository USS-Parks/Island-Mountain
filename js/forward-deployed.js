// The map and job aid remain full-size links when dialogs are unavailable.
(() => {
  const dialog = document.querySelector('#zoom');
  if (!dialog || typeof dialog.showModal !== 'function') return;

  const image = dialog.querySelector('img');
  const button = dialog.querySelector('.magnify');
  const viewport = dialog.querySelector('section');

  function resetZoom() {
    button.setAttribute('aria-pressed', 'false');
    viewport.scrollTo(0, 0);
  }

  document.querySelectorAll('[data-zoom]').forEach(link => {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const source = document.getElementById(link.dataset.zoom);
      image.src = link.href;
      image.alt = source.alt;
      dialog.querySelector('#view-title').textContent = source.alt;
      dialog.showModal();
      resetZoom();
    });
  });

  button.addEventListener('click', event => {
    if (button.getAttribute('aria-pressed') === 'true') {
      resetZoom();
      return;
    }
    const box = image.getBoundingClientRect();
    const x = event.detail ? (event.clientX - box.left) / box.width : 0.5;
    const y = event.detail ? (event.clientY - box.top) / box.height : 0.5;
    button.style.setProperty('--native-width', image.naturalWidth + 'px');
    button.setAttribute('aria-pressed', 'true');
    viewport.scrollTo(x * image.width - viewport.clientWidth / 2, y * image.height - viewport.clientHeight / 2);
  });

  dialog.querySelector('.dismiss').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
})();
