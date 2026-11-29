/* Defer below-the-fold looping videos. Each carries preload="none",
   muted/loop/playsinline, and data-lazy instead of autoplay; playback
   starts just before the video scrolls into view and pauses when it
   leaves, so page load never pays for footage nobody is looking at. */
(function () {
  var vids = document.querySelectorAll('video[data-lazy]');
  var featured = document.querySelector('video[data-play-on-view]');
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var saveData = navigator.connection && navigator.connection.saveData;

  // Start the featured film once after its poster has had a chance to paint.
  if (featured && !reduced && !saveData) {
    var startFilm = function () {
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          if (featured.currentTime === 0 && featured.paused) {
            featured.play().catch(function () {});
          }
        });
      });
    };
    if ('IntersectionObserver' in window) {
      var featureObserver = new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) {
          featureObserver.disconnect();
          startFilm();
        }
      }, { threshold: 0.15 });
      featureObserver.observe(featured);
    } else {
      startFilm();
    }
  }

  if (!vids.length) return;
  if (reduced) {
    // Show the poster / first frame, never animate.
    vids.forEach(function (v) { v.preload = 'metadata'; });
    return;
  }

  if (!('IntersectionObserver' in window)) {
    vids.forEach(function (v) {
      v.preload = 'metadata';
      v.play().catch(function () {});
    });
    return;
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) {
        e.target.play().catch(function () {});
      } else {
        e.target.pause();
      }
    });
  }, { rootMargin: '400px 0px' });

  vids.forEach(function (v) { io.observe(v); });
})();
