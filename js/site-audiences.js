/* Keep native details behavior for touch, mouse and keyboard users. */
(() => {
  'use strict';
  const menus = [...document.querySelectorAll('details.audience-nav')];
  const sidebar = document.querySelector('.mobile-sidebar');
  const button = document.querySelector('.hamburger');
  const desktop = window.matchMedia('(min-width: 1321px)');

  const closeOutside = target => {
    for (const menu of menus) {
      if (menu.open && !menu.contains(target)) menu.open = false;
    }
  };
  document.addEventListener('click', event => closeOutside(event.target));
  document.addEventListener('focusin', event => closeOutside(event.target));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const open = menus.find(menu => menu.open);
    if (open) {
      event.preventDefault();
      open.open = false;
      open.querySelector('summary').focus();
    } else if (sidebar?.classList.contains('open')) {
      button.click();
      button.focus();
    }
  });
  if (!sidebar || !button) return;

  // main.js manages the drawer and scroll position. Mirror its state for keyboard access.
  sidebar.id = sidebar.id || 'mobile-site-navigation';
  button.setAttribute('aria-controls', sidebar.id);
  function syncDrawer() {
    const visible = sidebar.classList.contains('open');
    sidebar.inert = !visible;
    button.setAttribute('aria-expanded', String(visible));
    button.setAttribute('aria-label', visible ? 'Close menu' : 'Menu');
    if (!visible) {
      const menu = sidebar.querySelector('.audience-nav');
      if (menu) menu.open = false;
    }
  }
  new MutationObserver(syncDrawer).observe(sidebar, { attributes: true, attributeFilter: ['class'] });
  syncDrawer();
  desktop.addEventListener('change', () => {
    closeOutside(null);
    if (desktop.matches && sidebar.classList.contains('open')) button.click();
  });
})();
