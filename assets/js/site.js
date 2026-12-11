/* Hub behaviour: theme switch, scroll reveal, cursor glow on the cards. */
(function () {
  'use strict';

  /* ---------- theme ---------- */
  var toggle = document.getElementById('themeToggle');
  if (toggle) {
    var sync = function () {
      toggle.checked = document.body.classList.contains('dark-mode');
    };
    sync();
    toggle.addEventListener('change', function () {
      var dark = toggle.checked;
      document.body.classList.toggle('dark-mode', dark);
      document.documentElement.classList.toggle('dark-mode', dark);
      try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (e) { /* ignore */ }
    });
  }

  /* ---------- reveal on scroll ---------- */
  var revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { entry.target.classList.add('in'); io.unobserve(entry.target); }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- cursor glow ----------
     Only wired where a real pointer exists, so nothing can park a glow in the
     middle of a card on a touch screen. The CSS also gates the glow layers on
     (hover:hover) and (pointer:fine). */
  var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (fine) {
    document.querySelectorAll('.card[data-glow]').forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        var x = e.clientX - r.left;
        var y = e.clientY - r.top;
        card.style.setProperty('--x', x.toFixed(1));
        card.style.setProperty('--y', y.toFixed(1));
        card.style.setProperty('--xp', (x / r.width).toFixed(3));
      }, { passive: true });
      card.addEventListener('pointerleave', function () {
        card.style.setProperty('--x', '-9999');
        card.style.setProperty('--y', '-9999');
      });
    });
  }
})();
