/* The official home is https://7lbsaa.vercel.app/.
   GitHub Pages is kept as a redirect so anyone arriving from an old link or a
   Google result lands on the Vercel one. The test repo (github.io/test-7lbsaa)
   is left alone. GitHub Pages cannot send a real 301, so this is the closest:
   a redirect before the page paints, plus the canonical link in the head. */
(function () {
  var host = location.hostname;
  var path = location.pathname;
  if (host !== '7lbsaa1.github.io') return;
  if (!/^\/7lbsaa(\/|$)/.test(path)) return;
  var rest = path.replace(/^\/7lbsaa/, '') || '/';
  location.replace('https://7lbsaa.vercel.app' + rest + location.search + location.hash);
})();
