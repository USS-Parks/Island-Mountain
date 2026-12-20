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
    // A smooth jump to a later section briefly passes the film on page load.
    // Wait for it to leave view and return before fetching the full video.
    var target = location.hash && document.getElementById(location.hash.slice(1));
    var skipFirstView = target && (featured.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING);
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
        var latest = entries[entries.length - 1];
        if (!latest.isIntersecting || latest.intersectionRatio < 0.15) {
          skipFirstView = false;
          return;
        }
        if (skipFirstView) return;
        featureObserver.disconnect();
        startFilm();
      }, { threshold: 0.15 });
      featureObserver.observe(featured);
    } else if (!skipFirstView) {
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
