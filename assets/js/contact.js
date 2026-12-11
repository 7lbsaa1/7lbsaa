/* Contact form -> Supabase (public.contact_messages) with an optional photo.
   The anon key can only INSERT a row and only upload into the private
   message-photos bucket. It cannot read, list or sign anything back. */
(function () {
  'use strict';

  var form = document.getElementById('contactForm');
  if (!form) return;
  var msg = document.getElementById('formMsg');
  var btn = form.querySelector('button[type="submit"]');
  var cfg = window.SITE_CONFIG || {};
  var base = (cfg.supabaseUrl || '').replace(/\/+$/, '');
  var ready = !!(base && cfg.supabaseAnonKey);

  var fileInput = document.getElementById('photo');
  var photoName = document.getElementById('photoName');
  var preview = document.getElementById('photoPreview');
  var thumb = document.getElementById('photoThumb');
  var clearBtn = document.getElementById('photoClear');
  var MAX_BYTES = 5 * 1024 * 1024;
  var MAX_SOURCE_BYTES = 40 * 1024 * 1024;
  var MAX_SIDE = 1600;
  var picked = null;      // { blob, name }
  var pickedUrl = '';

  function show(text, kind) {
    msg.textContent = text;
    msg.className = 'form-msg on ' + kind;
  }

  function clear() {
    msg.textContent = '';
    msg.className = 'form-msg';
  }

  var EMAIL = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

  /* ---------- the optional photo ---------- */
  function resetPhoto() {
    picked = null;
    if (pickedUrl) { URL.revokeObjectURL(pickedUrl); pickedUrl = ''; }
    if (preview) preview.hidden = true;
    if (fileInput) fileInput.value = '';
    if (photoName) photoName.textContent = 'اختار صورة — أي صيغة، لحد 5 ميجا';
  }

  /* decode, shrink to a sane size, always hand the server a JPEG */
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        var scale = Math.min(1, MAX_SIDE / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * scale));
        var ch = Math.max(1, Math.round(h * scale));
        var canvas = document.createElement('canvas');
        canvas.width = cw; canvas.height = ch;
        var ctx = canvas.getContext('2d');
        if (!ctx) { URL.revokeObjectURL(url); reject(new Error('canvas')); return; }
        ctx.drawImage(img, 0, 0, cw, ch);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (blob) {
          if (!blob) { reject(new Error('encode')); return; }
          resolve(blob);
        }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }

  if (fileInput) {
    fileInput.addEventListener('change', function () {
      clear();
      var file = fileInput.files && fileInput.files[0];
      if (!file) { resetPhoto(); return; }
      /* Anything the browser can decode is accepted - png, webp, gif, bmp,
         avif, heic on phones - and every one of them leaves here as a JPEG.
         The 5 MB cap is checked on the converted file, not on what was picked. */
      if (file.size > MAX_SOURCE_BYTES) {
        show('الصورة كبيرة أوي — جرب صورة أصغر من 40 ميجا.', 'err'); resetPhoto(); return;
      }
      shrink(file).then(function (blob) {
        if (!blob || blob.type !== 'image/jpeg') throw new Error('encode');
        if (blob.size > MAX_BYTES) { show('الصورة لسه كبيرة بعد الضغط — جرب صورة أصغر.', 'err'); resetPhoto(); return; }
        picked = { blob: blob, name: 'photo.jpg' };
        if (pickedUrl) URL.revokeObjectURL(pickedUrl);
        pickedUrl = URL.createObjectURL(blob);
        if (thumb) thumb.src = pickedUrl;
        if (preview) preview.hidden = false;
        if (photoName) photoName.textContent = 'الصورة اتظبطت — اضغط لتغييرها';
      }).catch(function () {
        show('مش قادرين نقرا الصورة دي — جرب صورة بصيغة تانية.', 'err');
        resetPhoto();
      });
    });
  }
  if (clearBtn) clearBtn.addEventListener('click', function () { resetPhoto(); });

  function uploadPhoto() {
    if (!picked) return Promise.resolve(null);
    var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(16).slice(2, 10);
    var path = 'msg/' + id + '.jpg';
    return fetch(base + '/storage/v1/object/message-photos/' + path, {
      method: 'POST',
      headers: {
        'apikey': cfg.supabaseAnonKey,
        'Authorization': 'Bearer ' + cfg.supabaseAnonKey,
        'Content-Type': 'image/jpeg',
        'x-upsert': 'false',
        'cache-control': 'max-age=3600'
      },
      body: picked.blob
    }).then(function (res) {
      if (!res.ok) throw new Error('upload ' + res.status);
      return path;
    });
  }

  /* ---------- submit ---------- */
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    clear();

    var name = form.full_name.value.trim();
    var email = form.email.value.trim();
    var subject = form.subject.value.trim();
    var body = form.message.value.trim();
    var trap = form.website.value.trim();

    if (trap) { show('تم إرسال رسالتك، شكراً!', 'ok'); return; }
    if (name.length < 2) { show('اكتب اسمك الكامل.', 'err'); form.full_name.focus(); return; }
    if (!EMAIL.test(email)) { show('اكتب بريد إلكتروني صحيح.', 'err'); form.email.focus(); return; }
    if (body.length < 5) { show('اكتب رسالتك (٥ حروف على الأقل).', 'err'); form.message.focus(); return; }

    var last = 0;
    try { last = parseInt(sessionStorage.getItem('contactSent') || '0', 10) || 0; } catch (err) { last = 0; }
    if (Date.now() - last < 30000) {
      show('استنى شوية قبل ما تبعت رسالة تانية.', 'err');
      return;
    }

    if (!ready) {
      show('الإرسال مش متاح دلوقتي. جرب تاني بعد شوية.', 'err');
      return;
    }

    btn.disabled = true;
    btn.textContent = picked ? 'بنرفع الصورة...' : 'بيتبعت...';

    uploadPhoto().then(function (path) {
      btn.textContent = 'بيتبعت...';
      var row = { full_name: name, email: email, subject: subject, message: body };
      if (path) row.photo_path = path;
      return fetch(base + '/rest/v1/contact_messages', {
        method: 'POST',
        headers: {
          'apikey': cfg.supabaseAnonKey,
          'Authorization': 'Bearer ' + cfg.supabaseAnonKey,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify(row)
      });
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      form.reset();
      resetPhoto();
      try { sessionStorage.setItem('contactSent', String(Date.now())); } catch (err) { /* ignore */ }
      show('وصلتنا رسالتك. شكراً إنك كتبتلنا، هنرد عليك على ' + email, 'ok');
    }).catch(function (err) {
      var up = err && /^upload/.test(err.message || '');
      show(up
        ? 'الصورة مش اترفعت. جرب تاني أو ابعت الرسالة من غير صورة.'
        : 'مش عارفين نبعت الرسالة دلوقتي. جرب تاني، أو كلمنا على فيسبوك.', 'err');
    }).then(function () {
      btn.disabled = false;
      btn.textContent = 'إرسال الرسالة';
    });
  });
})();
