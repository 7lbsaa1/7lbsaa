/* ==========================================================================
   Pushpin tear footer — vanilla port of the 21st.dev React component.
   Same tear maths, same opening sequence, same pin; no React, no build step.
   ========================================================================== */
(function () {
  'use strict';

  var RIDGE_N = 84, START = 1.06, FLAPS = 6;

  function clamp01(v) { return Number.isFinite(v) ? (v < 0 ? 0 : v > 1 ? 1 : v) : 0; }

  /* mulberry32 — seedable, so the same seed tears the same edge everywhere */
  function rng(seed) {
    var a = (Number.isFinite(seed) ? Math.floor(seed) : 0) >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ridge x positions, shared by every seed so one tear can morph into another */
  var XS = (function () {
    var r = rng(911), out = [], i, u, j;
    for (i = 0; i < RIDGE_N; i++) {
      u = i / (RIDGE_N - 1);
      j = (i > 0 && i < RIDGE_N - 1) ? (r() - 0.5) * (0.8 / RIDGE_N) : 0;
      out.push(-0.02 + u * 1.04 + j);
    }
    return out;
  })();

  function ridgeFloor(x) {
    var d = Math.abs(x - 0.5);
    if (d < 0.13) return 0.39;
    if (d < 0.25) return 0.43;
    return 0.5;
  }

  function makeTear(seed, n) {
    n = n || RIDGE_N;
    var r = rng(seed);
    var ph = [r() * 6.283, r() * 6.283, r() * 6.283];
    var ys = [], rim = [], lag = [], i, x, d, base, wander, spike, jag;
    for (i = 0; i < n; i++) {
      x = XS[Math.min(i, XS.length - 1)];
      d = Math.min(1, Math.abs(x - 0.5) * 2);
      base = 0.43 + 0.3 * Math.pow(d, 1.35);
      wander = (0.022 * Math.sin(x * 7 + ph[0]) + 0.016 * Math.sin(x * 13 + ph[1]) + 0.01 * Math.sin(x * 29 + ph[2])) * (0.45 + 0.55 * d);
      spike = r() < 0.16 ? 2.3 : 1;
      jag = (r() - 0.5) * 0.022 * spike;
      ys.push(Math.min(0.8, Math.max(ridgeFloor(x), base + wander + jag)));
      rim.push(1.2 + r() * 3.6);
      lag.push(Math.min(0.48, d * 0.4 + 0.04 + 0.03 * Math.sin(x * 23 + ph[1]) + r() * 0.012));
    }
    var slots = [0.05, 0.19, 0.33, 0.67, 0.81, 0.95];
    var up = r() < 0.5 ? [2, 4] : [1, 3];
    var flaps = slots.map(function (slot, k) {
      var fx = slot + (r() - 0.5) * 0.05;
      var span = 3 + Math.floor(r() * 5);
      var at = Math.max(0, Math.min(n - 1 - span, Math.round(fx * (n - 1))));
      var dir = up.indexOf(k) > -1 ? -1 : 1;
      var outer = (k === 0 || k === slots.length - 1);
      var len = dir < 0 ? 0.022 + r() * 0.022 : (outer ? 0.085 + r() * 0.04 : 0.045 + r() * 0.05);
      return { at: at, span: span, len: len, skew: (r() - 0.5) * 1.1, dir: dir, jag: [r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5] };
    });
    return { ys: ys, rim: rim, lag: lag, flaps: flaps };
  }

  /* ease out with a small overshoot: the paper rips a hair too far and settles */
  function easeTear(t) {
    var x = clamp01(t);
    if (x === 0 || x === 1) return x;
    var c1 = 0.9;
    return 1 + (c1 + 1) * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }
  function easeInOut(t) {
    var x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
  function introYs(tear, t) {
    return tear.ys.map(function (y, i) { return START + (y - START) * easeTear((t - tear.lag[i]) / 0.5); });
  }
  function morphYs(from, to, t) {
    return to.ys.map(function (y, i) {
      var a = (from[i] === undefined) ? y : from[i];
      return a + (y - a) * easeInOut((t - to.lag[i] * 0.6) / 0.6);
    });
  }
  function flapOpen(tear, f, t) { return easeTear((t - tear.lag[f.at] - 0.18) / 0.32); }

  /* a flap: the ridge segment it hangs from, then two jagged free edges meeting at its tip */
  function flapPoly(ys, f, W, H, open) {
    var b = Math.min(ys.length - 1, f.at + f.span);
    var top = [], k;
    for (k = f.at; k <= b; k++) top.push([XS[k] * W, ys[k] * H]);
    var A = top[0], B = top[top.length - 1];
    var mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    var L = f.len * H * Math.max(0, open);
    var tip = [mx + f.skew * L, my + f.dir * L];
    function side(P, Q, j0, j1) {
      var dx = Q[0] - P[0], dy = Q[1] - P[1];
      var len = Math.hypot(dx, dy) || 1;
      var nx = -dy / len, ny = dx / len;
      return [
        [P[0] + dx / 3 + nx * j0 * 0.22 * L, P[1] + dy / 3 + ny * j0 * 0.22 * L],
        [P[0] + (dx * 2) / 3 + nx * j1 * 0.22 * L, P[1] + (dy * 2) / 3 + ny * j1 * 0.22 * L]
      ];
    }
    return top.concat(side(B, tip, f.jag[0], f.jag[1]), [tip], side(tip, A, f.jag[2], f.jag[3]));
  }

  function n1(v) { return Math.round(v * 10) / 10; }
  function polyD(pts) {
    return pts.length ? 'M' + pts.map(function (p) { return n1(p[0]) + ' ' + n1(p[1]); }).join('L') + 'Z' : '';
  }
  function sheetD(ys, W, H, off) {
    var d = 'M-20 -20L' + (W + 20) + ' -20', i;
    for (i = ys.length - 1; i >= 0; i--) d += 'L' + n1(XS[i] * W) + ' ' + n1(ys[i] * H - (off ? off[i] : 0));
    return d + 'Z';
  }

  /* ---------- the stage svg ---------- */
  function stageMarkup() {
    var grads = '', paths = '', k;
    for (k = 0; k < FLAPS * 2; k++) {
      grads += '<linearGradient id="tpf-fg' + k + '" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0" stop-color="var(--tpf-flap-a)"/>' +
        '<stop offset=".5" stop-color="var(--tpf-flap-b)"/>' +
        '<stop offset="1" stop-color="var(--tpf-flap-c)"/></linearGradient>';
      paths += '<path id="tpf-flap' + k + '" fill="url(#tpf-fg' + k + ')"/>';
    }
    return '' +
      '<svg class="tpf-stage" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">' +
        '<defs>' +
          '<radialGradient id="tpf-v" cx=".5" cy=".78" r=".75">' +
            '<stop offset=".45" stop-color="#fff" stop-opacity="0"/>' +
            '<stop offset="1" stop-color="#0d1c38" stop-opacity=".07"/>' +
          '</radialGradient>' +
          '<linearGradient id="tpf-l" x1="0" y1="0" x2=".35" y2="1">' +
            '<stop offset="0" stop-color="#fff" stop-opacity=".13"/>' +
            '<stop offset=".55" stop-color="#fff" stop-opacity="0"/>' +
            '<stop offset="1" stop-color="#001033" stop-opacity=".12"/>' +
          '</linearGradient>' +
          '<pattern id="tpf-g" width="160" height="160" patternUnits="userSpaceOnUse">' +
            '<image id="tpf-gimg" width="160" height="160"/>' +
          '</pattern>' +
          '<filter id="tpf-d" x="-5%" y="-5%" width="110%" height="120%">' +
            '<feDropShadow dx="0" dy="3" stdDeviation="3.5" flood-color="#0a1a3a" flood-opacity=".3"/>' +
          '</filter>' +
          '<filter id="tpf-f" x="-30%" y="-30%" width="160%" height="170%">' +
            '<feDropShadow dx="-2" dy="4" stdDeviation="4" flood-color="#0a1a3a" flood-opacity=".26"/>' +
          '</filter>' +
          grads +
          '<path id="tpf-s"/>' +
        '</defs>' +
        '<rect class="tpf-paper" width="100%" height="100%"/>' +
        '<rect width="100%" height="100%" fill="url(#tpf-v)" class="tpf-vignette"/>' +
        '<rect width="100%" height="100%" fill="url(#tpf-g)" opacity=".3"/>' +
        '<g class="tpf-sheet-g" filter="url(#tpf-d)">' +
          '<path id="tpf-rim" class="tpf-rim"/>' +
          '<use href="#tpf-s" class="tpf-sheet"/>' +
        '</g>' +
        '<use href="#tpf-s" fill="url(#tpf-l)"/>' +
        '<use href="#tpf-s" fill="url(#tpf-g)" opacity=".45"/>' +
        '<g filter="url(#tpf-f)">' + paths + '</g>' +
      '</svg>';
  }

  function init(root) {
    if (!root || root.dataset.ready === '1') return;
    root.dataset.ready = '1';

    var wrap = root.querySelector('.tpf-stagewrap');
    if (wrap) wrap.innerHTML = stageMarkup();

    var svg = root.querySelector('.tpf-stage');
    var sheetRef = root.querySelector('#tpf-s');
    var rimRef = root.querySelector('#tpf-rim');
    var flapRefs = [], gradRefs = [], k;
    for (k = 0; k < FLAPS * 2; k++) {
      flapRefs.push(root.querySelector('#tpf-flap' + k));
      gradRefs.push(root.querySelector('#tpf-fg' + k));
    }
    var pinRef = root.querySelector('.tpf-pin');
    var timers = [];

    function later(fn, ms) { timers.push(window.setTimeout(fn, ms)); }

    var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var still = !!(mq && mq.matches);

    var stage = 0, hit = false, visible = false;

    var s = {
      W: 0, H: 0,
      seed: parseInt(root.dataset.seed || '7', 10) || 7,
      tear: makeTear(parseInt(root.dataset.seed || '7', 10) || 7),
      prev: null,
      from: [],
      ys: [],
      mode: 'wait',
      t0: 0,
      dur: 1,
      raf: 0,
      px: -1e4,
      py: -1e4,
      lift: new Array(FLAPS).fill(0),
      still: still,
      busy: false
    };

    /* ---- drawing ---- */
    function frame(now) {
      s.raf = 0;
      if (!s.W || !s.H) measure();
      var W = s.W, H = s.H, tear = s.tear;
      if (!W || !H) { s.raf = requestAnimationFrame(frame); return; }
      var busy = false, ys;
      var open = new Array(FLAPS).fill(1);
      var openOld = new Array(FLAPS).fill(0);
      if (s.mode === 'wait') {
        ys = tear.ys.map(function () { return START; });
        open.fill(0);
      } else if (s.mode === 'intro') {
        var p = (now - s.t0) / s.dur;
        ys = introYs(tear, Math.min(1, p));
        tear.flaps.forEach(function (f, i) { open[i] = flapOpen(tear, f, Math.min(1, p)); });
        if (p >= 1) s.mode = 'rest'; else busy = true;
      } else if (s.mode === 'morph') {
        var q = (now - s.t0) / s.dur;
        ys = morphYs(s.from, tear, Math.min(1, q));
        open.fill(easeTear((q - 0.5) / 0.5));
        openOld.fill(1 - easeInOut(q / 0.35));
        if (q >= 1) s.mode = 'rest'; else busy = true;
      } else {
        ys = tear.ys;
      }
      s.ys = ys;

      /* flaps lift towards a nearby pointer */
      tear.flaps.forEach(function (f, i) {
        var b = Math.min(ys.length - 1, f.at + f.span);
        var mx = ((XS[f.at] + XS[b]) / 2) * W;
        var my = ((ys[f.at] + ys[b]) / 2) * H;
        var target = s.still ? 0 : clamp01(1 - Math.hypot(s.px - mx, s.py - my) / (0.2 * Math.max(W, 520)));
        s.lift[i] += (target - s.lift[i]) * 0.14;
        if (Math.abs(target - s.lift[i]) > 0.003) busy = true;
        open[i] *= 1 + 0.32 * s.lift[i];
      });

      if (sheetRef) sheetRef.setAttribute('d', sheetD(ys, W, H, tear.rim));
      if (rimRef) rimRef.setAttribute('d', sheetD(ys, W, H));

      function draw(i, f, o) {
        var el = flapRefs[i], g = gradRefs[i];
        if (!el || !g) return;
        if (!f || o < 0.01) { el.setAttribute('d', ''); return; }
        var pts = flapPoly(ys, f, W, H, o);
        el.setAttribute('d', polyD(pts));
        var b = Math.min(ys.length - 1, f.at + f.span);
        var tip = pts[f.span + 3];
        g.setAttribute('x1', String(((XS[f.at] + XS[b]) / 2) * W));
        g.setAttribute('y1', String(((ys[f.at] + ys[b]) / 2) * H));
        g.setAttribute('x2', String(tip[0]));
        g.setAttribute('y2', String(tip[1]));
      }
      for (var i = 0; i < FLAPS; i++) {
        draw(i, tear.flaps[i], open[i]);
        draw(FLAPS + i, s.prev ? s.prev.flaps[i] : null, openOld[i]);
      }
      if (busy) s.raf = requestAnimationFrame(frame);
    }

    /* draw now — used when the state changes, so a throttled rAF can never
       leave the footer blank */
    function draw() {
      if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
      frame(performance.now());
    }
    /* coalesce pointer moves into one frame */
    function kick() {
      if (!s.raf) s.raf = requestAnimationFrame(frame);
    }

    /* size */
    function measure() {
      s.W = root.clientWidth;
      s.H = root.clientHeight;
      if (svg && s.W && s.H) {
        svg.setAttribute('width', String(s.W));
        svg.setAttribute('height', String(s.H));
        svg.setAttribute('viewBox', '0 0 ' + s.W + ' ' + s.H);
      }
    }
    measure();
    draw();
    var ro = new ResizeObserver(function () { measure(); draw(); });
    ro.observe(root);

    /* paper grain, once */
    (function grain() {
      var c = document.createElement('canvas');
      c.width = c.height = 160;
      var g = c.getContext('2d');
      if (!g) return;
      var img = g.createImageData(160, 160);
      var r = rng(42), i, v;
      for (i = 0; i < img.data.length; i += 4) {
        v = r() < 0.5 ? 0 : 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = Math.floor(r() * 46);
      }
      g.putImageData(img, 0, 0);
      var el = root.querySelector('#tpf-gimg');
      if (el) el.setAttribute('href', c.toDataURL());
    })();

    /* the opening: chrome, pin, rip */
    function open1() {
      if (!visible || stage > 0) return;
      if (still) {
        stage = 3;
        root.classList.add('s1', 's2', 's3');
        s.mode = 'rest';
        draw();
        return;
      }
      stage = 1; root.classList.add('s1');
      later(function () { stage = 2; root.classList.add('s2'); }, 640);
      later(function () {
        hit = true;
        stage = 3;
        root.classList.add('s3', 'is-hit');
        s.mode = 'intro';
        s.t0 = performance.now();
        s.dur = 1550;
        draw();
      }, 1140);
      later(function () { hit = false; root.classList.remove('is-hit'); }, 1480);
    }

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { visible = true; open1(); io.disconnect(); }
        });
      }, { threshold: 0.22 });
      io.observe(root);
    } else {
      visible = true;
      open1();
    }
    later(function () {
      if (stage > 0) return;
      var r = root.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.78 && r.bottom > 0) { visible = true; open1(); }
    }, 1200);

    /* pointer: tilt the pin, lift the nearest flaps */
    root.addEventListener('pointermove', function (e) {
      if (s.still) return;
      var r = root.getBoundingClientRect();
      s.px = e.clientX - r.left;
      s.py = e.clientY - r.top;
      var tilt = Math.max(-9, Math.min(9, (s.px / r.width - 0.5) * 18));
      if (pinRef) pinRef.style.setProperty('--tilt', tilt.toFixed(2) + 'deg');
      kick();
    }, { passive: true });
    root.addEventListener('pointerleave', function () {
      s.px = s.py = -1e4;
      if (pinRef) pinRef.style.setProperty('--tilt', '0deg');
      kick();
    });

    /* pull the pin: re-tear in place */
    function repin() {
      if (s.busy || stage < 3) return;
      var next = s.seed + 1;
      function swap() {
        s.seed = next;
        s.prev = s.tear;
        s.from = s.ys.length ? s.ys : s.tear.ys;
        s.tear = makeTear(next);
      }
      if (s.still) {
        swap(); s.prev = null; s.mode = 'rest'; draw();
        return;
      }
      s.busy = true;
      if (pinRef) pinRef.dataset.pin = 'lift';
      later(function () {
        swap();
        s.mode = 'morph';
        s.t0 = performance.now();
        s.dur = 1150;
        draw();
      }, 300);
      later(function () { if (pinRef) pinRef.dataset.pin = 'stab'; }, 1280);
      later(function () {
        if (pinRef) delete pinRef.dataset.pin;
        s.busy = false;
      }, 1720);
    }
    if (pinRef) pinRef.addEventListener('click', repin);

    /* back to top */
    var up = root.querySelector('.tpf-up');
    if (up) {
      up.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: s.still ? 'auto' : 'smooth' });
      });
    }

    /* live local clock, 12-hour, Arabic meridiem */
    var clock = root.querySelector('.tpf-clock');
    if (clock) {
      var zone = clock.dataset.zone || 'Africa/Cairo';
      var hEl = clock.querySelector('.tpf-clock-h');
      var mEl = clock.querySelector('.tpf-clock-m');
      var mer = clock.querySelector('.tpf-clock-mer');
      var fmt;
      try {
        fmt = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone });
      } catch (err) {
        fmt = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
      }
      var tick = function () {
        var parts = fmt.formatToParts(new Date());
        var h = '', m = '', ap = '';
        parts.forEach(function (p) {
          if (p.type === 'hour') h = p.value;
          else if (p.type === 'minute') m = p.value;
          else if (p.type === 'dayPeriod') ap = p.value;
        });
        if (hEl) hEl.textContent = h;
        if (mEl) mEl.textContent = m;
        if (mer) mer.textContent = /p/i.test(ap) ? 'م' : 'ص';
      };
      tick();
      window.setInterval(tick, 10000);
    }

    window.addEventListener('pagehide', function () {
      timers.forEach(function (id) { clearTimeout(id); });
      if (s.raf) cancelAnimationFrame(s.raf);
      ro.disconnect();
    });
  }

  function boot() {
    var f = document.getElementById('siteFooter');
    if (f) init(f);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
