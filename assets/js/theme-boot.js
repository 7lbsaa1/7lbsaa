/* Theme boot — runs twice (head and top of body) so nothing flashes the wrong
   colour before the page paints. Keeps the site's original rule: light unless
   the visitor saved dark. */
(function () {
  var root = document.documentElement;
  root.classList.add('js');
  var saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) { /* private mode */ }
  var dark = saved === 'dark';
  root.classList.toggle('dark-mode', dark);
  if (document.body) document.body.classList.toggle('dark-mode', dark);
})();
