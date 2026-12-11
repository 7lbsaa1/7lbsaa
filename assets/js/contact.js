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

  var MAX_BYTES = 5 * 1024 * 1024;            /* the converted JPEG we send */
  var MAX_ORIGINAL_BYTES = 15 * 1024 * 1024;  /* sent as-is, only if we cannot read it here */
  var MAX_SOURCE_BYTES = 40 * 1024 * 1024;    /* refused before we touch it */
  var MAX_SIDE = 1600;

  /* what we are willing to pass through untouched when the browser cannot
     decode the file: the type and the extension both go with it */
  var KINDS = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
    'image/heic': 'heic', 'image/heif': 'heic', 'image/avif': 'avif',
    'image/bmp': 'bmp', 'image/tiff': 'tif'
  };

  var picked = null;   /* { blob, ext, type } */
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
    if (thumb) { thumb.style.display = ''; thumb.removeAttribute('src'); }
    if (fileInput) fileInput.value = '';
    if (photoName) photoName.textContent = 'اختار صورة — أي صيغة';
  }

  /* the type and extension of a file we may have to send untouched */
  function kindOf(file) {
    var t = (file.type || '').toLowerCase();
    if (t === 'image/jpg') t = 'image/jpeg';
    if (KINDS[t]) return { type: t, ext: KINDS[t] };
    var m = /\.([a-z0-9]{2,5})$/i.exec(file.name || '');
    var e = m ? m[1].toLowerCase() : '';
    if (e === 'jpeg') e = 'jpg';
    if (e === 'tiff') e = 'tif';
    for (var k in KINDS) {
      if (KINDS[k] === e) return { type: k === 'tif' ? 'image/tiff' : (e === 'jpg' ? 'image/jpeg' : k), ext: e };
    }
    return null;
  }

  /* ---- decode: bitmap first, <img> second. A phone photo can fail the first
     one and still decode through the second, so neither is assumed. ---- */
  function fromBitmap(file) {
    if (typeof window.createImageBitmap !== 'function') return Promise.reject(new Error('no bitmap'));
    return Promise.resolve().then(function () {
      return createImageBitmap(file, { imageOrientation: 'from-image' });
    }).catch(function () {
      /* a big camera file may only decode at a smaller size */
      return createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth: MAX_SIDE, resizeQuality: 'high' });
    }).then(function (bmp) {
      if (!bmp || !bmp.width || !bmp.height) throw new Error('decode');
      return {
        node: bmp, w: bmp.width, h: bmp.height,
        release: function () { try { bmp.close(); } catch (e) { /* ignore */ } }
      };
    });
  }

  function fromImg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      var done = false;
      var timer = setTimeout(function () { finish(new Error('timeout')); }, 25000);
      function finish(err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) { URL.revokeObjectURL(url); reject(err); return; }
        resolve({
          node: img, w: img.naturalWidth || img.width, h: img.naturalHeight || img.height,
          release: function () { URL.revokeObjectURL(url); }
        });
      }
      img.onload = function () { finish(null); };
      img.onerror = function () { finish(new Error('decode')); };
      try { img.decoding = 'async'; } catch (e) { /* ignore */ }
      img.src = url;
    });
  }

  /* shrink to MAX_SIDE, halving first when the source is far bigger, so a
     very large photo never becomes one huge canvas */
  function toCanvas(node, w, h) {
    var scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    var tw = Math.max(1, Math.round(w * scale));
    var th = Math.max(1, Math.round(h * scale));
    var cur = node, cw = w, ch = h;
    while (cw > tw * 2 && ch > th * 2) {
      var halfW = Math.max(tw, Math.round(cw / 2));
      var halfH = Math.max(th, Math.round(ch / 2));
      var mid = document.createElement('canvas');
      mid.width = halfW; mid.height = halfH;
      var mctx = mid.getContext('2d');
      if (!mctx) throw new Error('canvas');
      mctx.drawImage(cur, 0, 0, halfW, halfH);
      cur = mid; cw = halfW; ch = halfH;
    }
    var out = document.createElement('canvas');
    out.width = tw; out.height = th;
    var ctx = out.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.drawImage(cur, 0, 0, tw, th);
    return out;
  }

  /* toBlob is the normal path; when it hands back nothing (or throws on a
     big canvas) toDataURL gets one more try */
  function encode(canvas) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var timer = setTimeout(function () { settle(null); }, 20000);
      function fromDataUrl() {
        try {
          var data = canvas.toDataURL('image/jpeg', 0.85);
          var m = /^data:image\/jpeg;base64,([\s\S]+)$/.exec(data);
          if (!m) throw new Error('encode');
          var bin = atob(m[1]);
          var bytes = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          resolve(new Blob([bytes], { type: 'image/jpeg' }));
        } catch (e) { reject(new Error('encode')); }
      }
      function settle(blob) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (blob) resolve(blob); else fromDataUrl();
      }
      try {
        canvas.toBlob(function (blob) { settle(blob); }, 'image/jpeg', 0.85);
      } catch (e) { settle(null); }
    });
  }

  function shrink(file) {
    return fromBitmap(file).then(null, function () { return fromImg(file); })
      .then(function (src) {
        var canvas;
        try { canvas = toCanvas(src.node, src.w, src.h); }
        finally { src.release(); }
        return encode(canvas);
      })
      .then(function (blob) {
        if (!blob || !blob.size) throw new Error('encode');
        if (blob.size > MAX_BYTES) throw new Error('toobig');
        return blob;
      });
  }

  function setPicked(blob, ext, type, note) {
    picked = { blob: blob, ext: ext, type: type };
    if (pickedUrl) { URL.revokeObjectURL(pickedUrl); pickedUrl = ''; }
    pickedUrl = URL.createObjectURL(blob);
    if (thumb) {
      thumb.style.display = '';
      thumb.onerror = function () { thumb.style.display = 'none'; };
      thumb.src = pickedUrl;
    }
    if (preview) preview.hidden = false;
    if (photoName) photoName.textContent = note;
  }

  if (fileInput) {
    fileInput.addEventListener('change', function () {
      clear();
      var file = fileInput.files && fileInput.files[0];
      if (!file) { resetPhoto(); return; }
      /* Anything the browser can read is accepted - png, webp, gif, bmp,
         avif, heic - and every one of those leaves here as a small JPEG.
         The 5 MB cap is checked on the converted file, not on what was picked. */
      if (file.size > MAX_SOURCE_BYTES) {
        show('الصورة كبيرة أوي — جرب صورة أصغر من 40 ميجا.', 'err'); resetPhoto(); return;
      }
      shrink(file).then(function (blob) {
        setPicked(blob, 'jpg', 'image/jpeg', 'الصورة اتظبطت — اضغط لتغييرها');
      }, function (err) {
        if (err && err.message === 'toobig') {
          show('الصورة لسه كبيرة بعد الضغط — جرب صورة أصغر.', 'err'); resetPhoto(); return;
        }
        /* The browser could not read this file (HEIC from some phones, an odd
           profile, a photo too large to decode). Send the original bytes
           rather than turning the visitor away. */
        var kind = kindOf(file);
        if (!kind || file.size > MAX_ORIGINAL_BYTES) {
          show('مش قادرين نقرا الصورة دي — جرب صورة بصيغة تانية أو صورة أصغر.', 'err');
          resetPhoto(); return;
        }
        setPicked(file, kind.ext, kind.type, 'الصورة هتتبعت زي ما هي');
      });
    });
  }
  if (clearBtn) clearBtn.addEventListener('click', function () { resetPhoto(); });

  function uploadPhoto() {
    if (!picked) return Promise.resolve(null);
    var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(16).slice(2, 10);
    var path = 'msg/' + id + '.' + picked.ext;
    return fetch(base + '/storage/v1/object/message-photos/' + path, {
      method: 'POST',
      headers: {
        'apikey': cfg.supabaseAnonKey,
        'Authorization': 'Bearer ' + cfg.supabaseAnonKey,
        'Content-Type': picked.type,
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
