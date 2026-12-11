/* Messages admin (repcntact.html).
   Sign-in goes through Supabase Auth; every read and write is a REST call made
   with the signed-in user's token, so row level security decides what exists.
   No service key, no secrets, nothing stored beyond this tab's sessionStorage. */
(function () {
  'use strict';

  var cfg = window.SITE_CONFIG || {};
  var base = (cfg.supabaseUrl || '').replace(/\/+$/, '');
  var key = cfg.supabaseAnonKey || '';
  var ready = !!(base && key);

  var loginCard = document.getElementById('loginCard');
  var adminCard = document.getElementById('adminCard');
  var loginForm = document.getElementById('loginForm');
  var loginMsg = document.getElementById('loginMsg');
  var listEl = document.getElementById('msgList');
  var whoEl = document.getElementById('who');
  var countEl = document.getElementById('count');
  var logoutBtn = document.getElementById('logout');
  var refreshBtn = document.getElementById('refresh');

  var session = null;

  function say(el, text, kind) {
    if (!el) return;
    el.textContent = text;
    el.className = 'form-msg on ' + (kind || 'err');
  }

  function save() {
    try {
      if (session) sessionStorage.setItem('adminSession', JSON.stringify(session));
      else sessionStorage.removeItem('adminSession');
    } catch (e) { /* private mode */ }
  }

  function load() {
    try {
      var raw = sessionStorage.getItem('adminSession');
      session = raw ? JSON.parse(raw) : null;
    } catch (e) { session = null; }
  }

  function tokenExpired() {
    if (!session) return true;
    return !session.expires_at || session.expires_at * 1000 - 30000 < Date.now();
  }

  function refreshToken() {
    if (!session || !session.refresh_token) return Promise.reject(new Error('no session'));
    return fetch(base + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { 'apikey': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    }).then(function (r) {
      if (!r.ok) throw new Error('refresh failed');
      return r.json();
    }).then(function (d) {
      session = {
        access_token: d.access_token,
        refresh_token: d.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
        email: (d.user && d.user.email) || session.email
      };
      save();
      return session.access_token;
    });
  }

  function withToken() {
    if (!tokenExpired()) return Promise.resolve(session.access_token);
    return refreshToken();
  }

  function api(path, options) {
    options = options || {};
    return withToken().then(function (token) {
      var headers = options.headers || {};
      headers['apikey'] = key;
      headers['Authorization'] = 'Bearer ' + token;
      if (options.body) headers['Content-Type'] = 'application/json';
      return fetch(base + '/rest/v1/' + path, {
        method: options.method || 'GET',
        headers: headers,
        body: options.body
      });
    });
  }

  var byId = {};

  /* The photo stays a small thumbnail in the card. Clicking it opens the full
     image over the page, with a close button, instead of a new tab. A fresh
     short-lived link is asked for on every open, so an old one can never be reused. */
  var lbEl = null, lbImg = null, lbNote = null;
  function lightbox(url, path) {
    if (!lbEl) {
      lbEl = el('div', 'msg-lb');
      lbEl.setAttribute('role', 'dialog');
      lbEl.setAttribute('aria-modal', 'true');
      lbImg = el('img', 'msg-lb-img');
      lbImg.alt = 'صورة مرفقة';
      lbNote = el('a', 'msg-file-chip');
      lbNote.hidden = true;
      var lbClose = el('button', 'msg-lb-x', '\u00d7');
      lbClose.type = 'button';
      lbClose.setAttribute('aria-label', 'اقفل الصورة');
      lbEl.appendChild(lbImg);
      lbEl.appendChild(lbNote);
      lbEl.appendChild(lbClose);
      document.body.appendChild(lbEl);
      var shut = function () {
        lbEl.classList.remove('is-open');
        lbImg.removeAttribute('src');
        lbNote.hidden = true;
      };
      lbClose.addEventListener('click', shut);
      lbEl.addEventListener('click', function (e) { if (e.target === lbEl) shut(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') shut(); });
    }
    /* A format the browser cannot draw (HEIC from a phone, TIFF) still has to
       be reachable: the same bytes are offered as a download instead. */
    lbNote.hidden = true;
    lbImg.hidden = false;
    lbImg.onerror = function () {
      lbImg.hidden = true;
      lbNote.hidden = false;
      lbNote.href = url;
      lbNote.download = fileName(path);
      lbNote.textContent = 'نزّل الصورة (' + extOf(path) + ')';
    };
    lbImg.src = url;
    lbEl.classList.add('is-open');
  }

  function extOf(path) {
    var m = /\.([a-z0-9]{2,5})$/i.exec(path || '');
    return m ? m[1].toLowerCase() : 'jpg';
  }

  function fileName(path) {
    return 'photo.' + extOf(path);
  }

  function openPhoto(path) {
    photoMeta(path).then(function (meta) { if (meta) lightbox(meta.url, path); });
  }

  /* Photos come back as bytes, not as a link, so nothing here can expire.
     The bytes live in this tab as a blob URL for as long as the page is open,
     and the same URL feeds both the thumbnail and the full-size lightbox.
     The bucket has no read policy, so the edge function is the only way in. */
  var photoUrls = {};
  var photoPending = {};

  function photoMeta(path) {
    if (photoUrls[path]) return Promise.resolve(photoUrls[path]);
    if (photoPending[path]) return photoPending[path];
    photoPending[path] = withToken().then(function (token) {
      return fetch(base + '/functions/v1/message-photo', {
        method: 'POST',
        headers: { 'apikey': key, 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: path })
      });
    }).then(function (res) {
      if (!res.ok) return null;
      var type = (res.headers.get('content-type') || '').split(';')[0].trim();
      if (type.indexOf('image/') !== 0) type = 'image/' + (extOf(path) === 'jpg' ? 'jpeg' : extOf(path));
      return res.blob().then(function (blob) {
        if (!blob) return null;
        return { url: URL.createObjectURL(blob), type: type };
      });
    }).catch(function () { return null; }).then(function (meta) {
      delete photoPending[path];
      if (meta) photoUrls[path] = meta;
      return meta;
    });
    return photoPending[path];
  }

  function forgetPhoto(path) {
    var meta = photoUrls[path];
    if (meta && meta.url) {
      try { URL.revokeObjectURL(meta.url); } catch (e) { /* older browsers */ }
    }
    delete photoUrls[path];
  }

  function deletePhoto(path) {
    return withToken().then(function (token) {
      return fetch(base + '/functions/v1/message-photo', {
        method: 'POST',
        headers: { 'apikey': key, 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', path: path })
      });
    });
  }

  function fmtDate(iso) {
    try {
      var d = new Date(iso);
      var date = new Intl.DateTimeFormat('ar-EG', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
      var time = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
      return date + ' · ' + time;
    } catch (e) { return iso; }
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function render(rows) {
    listEl.textContent = '';
    byId = {};
    rows.forEach(function (r) { byId[r.id] = r; });
    if (!rows.length) {
      listEl.appendChild(el('div', 'empty', 'مفيش رسايل لحد دلوقتي.'));
      return;
    }
    rows.forEach(function (row) {
      var card = el('article', 'msg' + (row.status === 'new' ? ' is-new' : ''));

      var top = el('div', 'msg-top');
      top.appendChild(el('div', 'msg-subject', row.subject || '(بدون موضوع)'));
      top.appendChild(el('div', 'msg-meta', fmtDate(row.created_at)));
      card.appendChild(top);

      var meta = el('div', 'msg-meta');
      meta.textContent = row.full_name + ' · ' + row.email;
      card.appendChild(meta);

      var body = el('p', 'msg-body', row.message);
      card.appendChild(body);

      if (row.photo_path) {
        var link = el('a', 'msg-thumb-link');
        link.href = '#';
        link.dataset.path = row.photo_path;
        link.setAttribute('role', 'button');
        link.setAttribute('aria-label', 'افتح الصورة بالحجم الكامل');
        var img = el('img', 'msg-thumb');
        img.alt = 'صورة مرفقة';
        img.loading = 'lazy';
        link.appendChild(img);
        link.addEventListener('click', function (e) {
          if (link.dataset.download === '1') return;   /* let the browser take the file */
          e.preventDefault();
          openPhoto(link.dataset.path);
        });
        card.appendChild(link);
        loadThumb(link, row.photo_path);
      }

      var actions = el('div', 'msg-actions');
      if (row.status === 'new') {
        var readBtn = el('button', '', 'علّم كمقروء');
        readBtn.type = 'button';
        readBtn.addEventListener('click', function () { setStatus(row.id, 'read'); });
        actions.appendChild(readBtn);
      }
      var delBtn = el('button', '', 'امسح');
      delBtn.type = 'button';
      delBtn.addEventListener('click', function () {
        if (window.confirm('تمسح الرسالة دي؟')) remove(row.id);
      });
      actions.appendChild(delBtn);
      card.appendChild(actions);

      listEl.appendChild(card);
    });

  }

  /* A thumbnail the browser cannot draw (HEIC, TIFF) turns into a download
     chip with the same bytes, so the attachment is never a dead image. */
  function loadThumb(link, path) {
    photoMeta(path).then(function (meta) {
      if (!meta) { link.remove(); return; }
      var im = link.querySelector('img');
      if (!im) return;
      im.onerror = function () {
        im.remove();
        link.dataset.download = '1';
        link.removeAttribute('role');
        link.setAttribute('aria-label', 'نزّل الصورة المرفقة');
        link.href = meta.url;
        link.download = fileName(path);
        link.appendChild(el('span', 'msg-file-chip', 'نزّل الصورة (' + extOf(path) + ')'));
      };
      im.src = meta.url;
    });
  }

  function loadMessages() {
    listEl.textContent = '';
    listEl.appendChild(el('div', 'empty', 'بيتم التحميل...'));
    api('contact_messages?select=id,full_name,email,subject,message,status,created_at,photo_path&order=created_at.desc&limit=200')
      .then(function (res) {
        if (res.status === 401 || res.status === 403) throw new Error('auth');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (rows) {
        if (!Array.isArray(rows)) throw new Error('bad payload');
        if (countEl) countEl.textContent = rows.length + ' رسالة';
        render(rows);
      })
      .catch(function (err) {
        if (err.message === 'auth') { signOut('انتهت الجلسة، سجّل الدخول تاني.'); return; }
        listEl.textContent = '';
        listEl.appendChild(el('div', 'empty', 'مش قادرين نجيب الرسايل. جرب تحدّث الصفحة.'));
      });
  }

  function setStatus(id, status) {
    api('contact_messages?id=eq.' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Prefer': 'return=minimal' },
      body: JSON.stringify({ status: status })
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      loadMessages();
    }).catch(function () {
      window.alert('مش عارفين نعدّل الرسالة. جرب تاني.');
    });
  }

  function remove(id) {
    var row = byId[id] || {};
    var photo = row.photo_path ? deletePhoto(row.photo_path).catch(function () {}) : Promise.resolve();
    photo.then(function () {
      return api('contact_messages?id=eq.' + encodeURIComponent(id), {
        method: 'DELETE',
        headers: { 'Prefer': 'return=minimal' }
      });
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      if (row.photo_path) forgetPhoto(row.photo_path);
      loadMessages();
    }).catch(function () {
      window.alert('مش عارفين نمسح الرسالة. جرب تاني.');
    });
  }

  function showAdmin() {
    loginCard.hidden = true;
    adminCard.hidden = false;
    if (whoEl) whoEl.textContent = 'مسجّل كـ ' + (session.email || '');
    loadMessages();
  }

  function showLogin(text) {
    loginCard.hidden = false;
    adminCard.hidden = true;
    if (text) say(loginMsg, text, 'err');
  }

  function signOut(text) {
    session = null;
    save();
    showLogin(text || '');
  }

  if (!ready) {
    showLogin('الإعداد لسه مش مكتمل: مفيش اتصال بقاعدة البيانات.');
    return;
  }

  loginForm.addEventListener('submit', function (e) {
    e.preventDefault();
    loginMsg.textContent = '';
    loginMsg.className = 'form-msg';
    var email = loginForm.email.value.trim();
    var pass = loginForm.password.value;
    if (!email || !pass) { say(loginMsg, 'اكتب الإيميل والباسورد.', 'err'); return; }
    var btn = loginForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    fetch(base + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { 'apikey': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, password: pass })
    }).then(function (r) {
      if (r.status === 400 || r.status === 401) throw new Error('bad');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      if (!d.access_token) throw new Error('bad');
      session = {
        access_token: d.access_token,
        refresh_token: d.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
        email: (d.user && d.user.email) || email
      };
      save();
      loginForm.reset();
      showAdmin();
    }).catch(function (err) {
      say(loginMsg, err.message === 'bad' ? 'الإيميل أو الباسورد غلط.' : 'مش قادرين نسجّل الدخول دلوقتي. جرب تاني.', 'err');
    }).then(function () {
      btn.disabled = false;
    });
  });

  if (logoutBtn) logoutBtn.addEventListener('click', function () { signOut(''); });
  if (refreshBtn) refreshBtn.addEventListener('click', loadMessages);

  load();
  if (session && !tokenExpired()) showAdmin();
  else if (session && session.refresh_token) {
    refreshToken().then(showAdmin).catch(function () { showLogin('انتهت الجلسة، سجّل الدخول تاني.'); });
  } else {
    showLogin('');
  }
})();
