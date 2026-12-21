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

// Use the actual bar and heading positions when an ancestor intercepts a view
// timeline or when the browser has no native scroll-driven animations.
(() => {
  const nav = document.querySelector('body > .navbar');
  if (!nav) return;
  const supportsView = CSS.supports('animation-timeline: view()') &&
    CSS.supports('animation-range: exit-crossing 0% exit-crossing 100%');
  const headings = document.querySelectorAll(`
    .storm-copy, .services .words, .services .map-notes, .services .banner .utility, .library-hero .field,
    :is(main, .career-hero) :is(
      h1, h2, h3, h4, h5, h6, .night-label, .flag, .eyebrow, .career-eyebrow,
      .article-meta, .hero-badge, .product, .bw-label, .au-eyebrow, .au-eyebrow-c
    ):not(.storm-copy *, .services .words *, .turn-card *, .sr-only, .visually-hidden)
  `);
  const fallback = [...headings].filter(el => {
    if (el.matches('.map-notes') || !supportsView || getComputedStyle(el).animationName !== 'pass-behind-nav') return true;
    for (let parent = el.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
      if (!['clip', 'visible'].includes(getComputedStyle(parent).overflowY)) return true;
    }
    return false;
  });
  if (!fallback.length) return;
  fallback.forEach(el => el.classList.add('clip-at-pill'));
  // Read geometry together before writing any styles. A zero inset must not
  // crop shadows or keyboard focus rings on controls below the pill.
  function cut() {
    const bottom = nav.getBoundingClientRect().bottom;
    const heights = fallback.map(el => {
      const r = el.getBoundingClientRect();
      return Math.min(r.height, Math.max(0, bottom - r.top));
    });
    fallback.forEach((el, i) => {
      const clip = heights[i] > 0 ? 'inset(' + heights[i] + 'px -12px 0)' : '';
      if (el.style.getPropertyValue('--pill-clip') !== clip) el.style.setProperty('--pill-clip', clip);
    });
  }
  cut();
  window.addEventListener('scroll', cut, { passive: true });
  window.addEventListener('resize', cut);
  window.addEventListener('pageshow', cut);
  const observer = new ResizeObserver(cut);
  observer.observe(nav);
  observer.observe(document.body);
})();
