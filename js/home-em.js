/* The page scrolls normally. Only the opening exercise shares a pinned frame. */
(function () {
  'use strict';

  const story = document.querySelector('.storm');
  const backdrop = document.querySelector('.hero-backdrop');
  const scenes = Array.from(story.querySelectorAll('.storm-scene'));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let active = -1;
  let start = 0;
  let height = 0;

  function showScene() {
    if (!height) return;
    const position = Math.round((window.scrollY - start) / height);
    const next = Math.min(scenes.length - 1, Math.max(0, position));
    if (next === active) return;
    if (active >= 0) scenes[active].classList.remove('is-active');
    scenes[next].classList.add('is-active');
    active = next;
  }

  function fitStory() {
    const view = backdrop.getBoundingClientRect();
    const fits = !reduced.matches && view.height > 0 &&
      scenes.every(scene => scene.scrollHeight <= view.height + 1);
    height = fits ? view.height : 0;
    start = story.getBoundingClientRect().top + window.scrollY - view.top;
    story.classList.toggle('is-pinned', fits);
    showScene();
  }

  fitStory();
  window.addEventListener('scroll', showScene, { passive: true });
  window.addEventListener('resize', fitStory);
  window.addEventListener('pageshow', fitStory);
  reduced.addEventListener('change', fitStory);
  document.fonts.ready.then(fitStory);

  // Leave the screenshots visible when animation or observation is unavailable.
  if (!reduced.matches && 'IntersectionObserver' in window) {
    const reveal = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('entering');
        reveal.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -6% 0px' });
    document.querySelectorAll('[data-rise]').forEach(item => reveal.observe(item));
  }
})();
