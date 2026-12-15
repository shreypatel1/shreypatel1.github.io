/*
 * wavefield.js
 * Interactive wave field / sonar grid background.
 * Draws thin contour lines that swell gently, bend around the pointer,
 * and get pushed by expanding sonar rings on click or tap.
 * Colors come from the CSS custom properties --wave-line and --wave-accent.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- tunables
  var DPR_CAP = 1.5;            // max device pixel ratio used for the canvas
  var LINE_SPACING_MIN = 28;    // px between contour lines (small screens)
  var LINE_SPACING_MAX = 40;    // px between contour lines (large screens)
  var LINES_PER_VIEWPORT = 25;  // target number of lines across the viewport height
  var STEP_MIN = 10;            // px between samples along a line
  var STEP_MAX = 16;
  var SAMPLES_PER_WIDTH = 100;  // target samples across the viewport width
  var MAX_SAMPLES = 3200;       // hard cap on samples per frame
  var DOT_EVERY = 8;            // draw a lattice dot every N samples
  var DOT_SIZE = 1.5;           // lattice dot size in css px
  var LINE_WIDTH = 1;           // contour stroke width in css px

  // ambient swell: three travelling sines (amplitude px, wavenumber, speed, phase per line)
  var SWELL = [
    { amp: 3.2, k: 0.0062, w: 0.55, row: 0.48 },
    { amp: 2.1, k: 0.0117, w: -0.83, row: 0.91 },
    { amp: 1.3, k: 0.0231, w: 1.27, row: 0.27 }
  ];

  // cursor
  var CURSOR_RADIUS = 180;      // px, visual radius of influence
  var CURSOR_PUSH = 15;         // px, how far lines spread apart near the pointer
  var CURSOR_LIFT = 7;          // px, how much lines rise under the pointer
  var CURSOR_EASE = 7;          // pointer trailing speed (higher = snappier)
  var STRENGTH_EASE_IN = 5;     // how fast the bend appears
  var STRENGTH_EASE_OUT = 1.6;  // how fast the bend decays after leave or touch end
  var HIGHLIGHT_ALPHA = 0.55;   // accent alpha at the pointer
  var HIGHLIGHT_RADIUS = 1.7;   // highlight gradient radius as a multiple of CURSOR_RADIUS

  // sonar pings
  var MAX_RINGS = 4;
  var RING_LIFE = 1.6;          // seconds
  var RING_AMP = 13;            // px push at the ring front
  var RING_WIDTH = 24;          // px, base thickness of the ring front
  var RING_ALPHA = 0.42;        // ring stroke alpha at birth
  var AUTO_PING_MIN = 6000;     // ms, idle auto ping interval range
  var AUTO_PING_MAX = 9000;
  var AUTO_PING_IDLE = 3000;    // ms without input before auto pings start
  var AUTO_PING_SCALE = 0.6;    // auto pings are softer than user pings

  // frame pacing
  var IDLE_MS = 4000;           // ms without input (and no rings) before throttling
  var IDLE_FPS = 30;
  var RESIZE_DEBOUNCE = 140;    // ms

  var FALLBACK_LINE = { r: 108, g: 207, b: 228, a: 0.14 };
  var FALLBACK_ACCENT = { r: 255, g: 138, b: 76, a: 1 };

  // ------------------------------------------------------------------- state
  var canvas = null;
  var ctx = null;
  var dpr = 1;
  var vw = 0;
  var vh = 0;

  var spacing = 34;
  var step = 14;
  var nx = 0;
  var ny = 0;
  var top = 0;
  var xs = new Float32Array(0);
  var ys = new Float32Array(0);
  var swellX = [];              // per swell: Float32Array of k * x for each sample

  var lineColor = FALLBACK_LINE;
  var accentColor = FALLBACK_ACCENT;
  var lineStr = '';
  var dotStr = '';
  var accentRGB = '';

  var pointerX = 0;
  var pointerY = 0;
  var easedX = 0;
  var easedY = 0;
  var hasPointer = false;
  var strength = 0;
  var strengthTarget = 0;
  var touchDown = false;
  var touchId = -1;
  var lastInput = 0;

  var ringX = new Float32Array(MAX_RINGS);
  var ringY = new Float32Array(MAX_RINGS);
  var ringAge = new Float32Array(MAX_RINGS);
  var ringScale = new Float32Array(MAX_RINGS);
  var ringMax = new Float32Array(MAX_RINGS);
  var ringCount = 0;
  var nextAutoPing = 0;

  var time = 0;
  var rafId = 0;
  var running = false;
  var lastFrame = 0;
  var userPaused = false;
  var reducedMotion = false;
  var resizeTimer = 0;
  var motionQuery = null;
  var started = false;

  // ----------------------------------------------------------------- colors
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function parseColor(str, fallback) {
    if (!str) return fallback;
    var s = str.trim().toLowerCase();
    var m;
    if (s.charAt(0) === '#') {
      var hex = s.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        hex = hex.split('').map(function (c) { return c + c; }).join('');
      }
      if (hex.length !== 6 && hex.length !== 8) return fallback;
      var n = parseInt(hex.slice(0, 6), 16);
      if (isNaN(n)) return fallback;
      return {
        r: (n >> 16) & 255,
        g: (n >> 8) & 255,
        b: n & 255,
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
      };
    }
    m = s.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      var parts = m[1].replace(/\//g, ' ').replace(/,/g, ' ').trim().split(/\s+/);
      if (parts.length < 3) return fallback;
      var ch = function (p) {
        return p.indexOf('%') > -1 ? parseFloat(p) * 2.55 : parseFloat(p);
      };
      var a = 1;
      if (parts.length > 3) {
        a = parts[3].indexOf('%') > -1 ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
      }
      var c = { r: ch(parts[0]), g: ch(parts[1]), b: ch(parts[2]), a: a };
      if (isNaN(c.r) || isNaN(c.g) || isNaN(c.b) || isNaN(c.a)) return fallback;
      c.r = clamp(Math.round(c.r), 0, 255);
      c.g = clamp(Math.round(c.g), 0, 255);
      c.b = clamp(Math.round(c.b), 0, 255);
      c.a = clamp(c.a, 0, 1);
      return c;
    }
    return fallback;
  }

  function rgba(c, a) {
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a.toFixed(3) + ')';
  }

  function readColors() {
    var cs = getComputedStyle(document.documentElement);
    lineColor = parseColor(cs.getPropertyValue('--wave-line'), FALLBACK_LINE);
    accentColor = parseColor(cs.getPropertyValue('--wave-accent'), FALLBACK_ACCENT);
    lineStr = rgba(lineColor, lineColor.a);
    dotStr = rgba(lineColor, clamp(lineColor.a * 1.9, 0, 1));
    accentRGB = accentColor.r + ',' + accentColor.g + ',' + accentColor.b;
  }

  // ----------------------------------------------------------------- layout
  // The canvas is sized in CSS (100lvh where supported), so mobile toolbar
  // show and hide does not change its box and does not force a re-layout.
  function measureViewport() {
    return {
      w: canvas.clientWidth || window.innerWidth || document.documentElement.clientWidth || 1,
      h: canvas.clientHeight || window.innerHeight || document.documentElement.clientHeight || 1,
      d: Math.min(window.devicePixelRatio || 1, DPR_CAP)
    };
  }

  function layout() {
    var size = measureViewport();
    vw = size.w;
    vh = size.h;
    dpr = size.d;

    canvas.width = Math.max(1, Math.round(vw * dpr));
    canvas.height = Math.max(1, Math.round(vh * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    spacing = clamp(Math.round(vh / LINES_PER_VIEWPORT), LINE_SPACING_MIN, LINE_SPACING_MAX);
    step = clamp(vw / SAMPLES_PER_WIDTH, STEP_MIN, STEP_MAX);

    ny = Math.ceil((vh + spacing * 2) / spacing) + 1;
    nx = Math.ceil((vw + step * 2) / step) + 1;
    while (nx * ny > MAX_SAMPLES && step < 40) {
      step += 1;
      nx = Math.ceil((vw + step * 2) / step) + 1;
    }
    top = -spacing + ((vh + spacing * 2) - (ny - 1) * spacing) / 2;

    xs = new Float32Array(nx);
    ys = new Float32Array(nx * ny);
    var x0 = -step;
    for (var i = 0; i < nx; i++) xs[i] = x0 + i * step;

    swellX = SWELL.map(function (sw) {
      var arr = new Float32Array(nx);
      for (var i = 0; i < nx; i++) arr[i] = sw.k * xs[i];
      return arr;
    });

    if (!hasPointer) {
      easedX = pointerX = vw * 0.5;
      easedY = pointerY = vh * 0.35;
    }
  }

  // ------------------------------------------------------------------ rings
  function addRing(x, y, scale) {
    var idx;
    if (ringCount < MAX_RINGS) {
      idx = ringCount++;
    } else {
      // replace the oldest ring
      idx = 0;
      for (var i = 1; i < ringCount; i++) if (ringAge[i] > ringAge[idx]) idx = i;
    }
    ringX[idx] = x;
    ringY[idx] = y;
    ringAge[idx] = 0;
    ringScale[idx] = scale;
    ringMax[idx] = Math.min(900, Math.max(vw, vh) * 0.62) * (0.7 + 0.3 * scale);
  }

  function updateRings(dt) {
    var i = 0;
    while (i < ringCount) {
      ringAge[i] += dt;
      if (ringAge[i] >= RING_LIFE) {
        var last = --ringCount;
        ringX[i] = ringX[last];
        ringY[i] = ringY[last];
        ringAge[i] = ringAge[last];
        ringScale[i] = ringScale[last];
        ringMax[i] = ringMax[last];
      } else {
        i++;
      }
    }
  }

  function scheduleAutoPing(now) {
    nextAutoPing = now + AUTO_PING_MIN + Math.random() * (AUTO_PING_MAX - AUTO_PING_MIN);
  }

  // ------------------------------------------------------------------- draw
  // reusable scratch for per-ring values within a frame
  var rRadius = new Float32Array(MAX_RINGS);
  var rAmp = new Float32Array(MAX_RINGS);
  var rInvW = new Float32Array(MAX_RINGS);
  var rReach = new Float32Array(MAX_RINGS);
  var rDy = new Float32Array(MAX_RINGS);
  var rActive = new Uint8Array(MAX_RINGS);

  function draw() {
    ctx.clearRect(0, 0, vw, vh);

    var s = strength;
    var cursorOn = s > 0.002;
    var sigma = CURSOR_RADIUS * 0.5;
    var inv2s2 = 1 / (2 * sigma * sigma);
    var invSigma = 1 / sigma;
    var reachC = sigma * 3;
    var ex = easedX;
    var ey = easedY;
    var t = time;
    var k, j, i;

    for (k = 0; k < ringCount; k++) {
      var p = ringAge[k] / RING_LIFE;
      var ease = 1 - (1 - p) * (1 - p) * (1 - p);
      var fade = (1 - p) * (1 - p);
      rRadius[k] = ringMax[k] * ease;
      rAmp[k] = RING_AMP * ringScale[k] * fade;
      var wdt = RING_WIDTH * (1 + p * 1.4);
      rInvW[k] = 1 / wdt;
      rReach[k] = rRadius[k] + wdt * 3;
    }

    var sw0 = SWELL[0], sw1 = SWELL[1], sw2 = SWELL[2];
    var kx0 = swellX[0], kx1 = swellX[1], kx2 = swellX[2];
    var ph0 = sw0.w * t, ph1 = sw1.w * t, ph2 = sw2.w * t;

    // stroke style: plain color, or a radial highlight that follows the pointer
    if (cursorOn) {
      var hr = CURSOR_RADIUS * HIGHLIGHT_RADIUS;
      var grad = ctx.createRadialGradient(ex, ey, 0, ex, ey, hr);
      var mixA = lineColor.a + (HIGHLIGHT_ALPHA * accentColor.a - lineColor.a) * s;
      var midA = lineColor.a + (HIGHLIGHT_ALPHA * 0.35 * accentColor.a - lineColor.a) * s;
      grad.addColorStop(0, 'rgba(' + accentRGB + ',' + mixA.toFixed(3) + ')');
      grad.addColorStop(0.45, 'rgba(' + accentRGB + ',' + midA.toFixed(3) + ')');
      grad.addColorStop(1, lineStr);
      ctx.strokeStyle = grad;
    } else {
      ctx.strokeStyle = lineStr;
    }
    ctx.lineWidth = LINE_WIDTH;
    ctx.lineJoin = 'round';

    for (j = 0; j < ny; j++) {
      var y0 = top + j * spacing;
      var r0 = sw0.row * j, r1 = sw1.row * j, r2 = sw2.row * j;
      var dyC = y0 - ey;
      var lineCursor = cursorOn && (dyC < reachC && dyC > -reachC);
      var anyRing = false;
      for (k = 0; k < ringCount; k++) {
        rDy[k] = y0 - ringY[k];
        rActive[k] = (rDy[k] < rReach[k] && rDy[k] > -rReach[k]) ? 1 : 0;
        if (rActive[k]) anyRing = true;
      }
      var base = j * nx;

      ctx.beginPath();
      for (i = 0; i < nx; i++) {
        var x = xs[i];
        var y = y0 +
          sw0.amp * Math.sin(kx0[i] + ph0 + r0) +
          sw1.amp * Math.sin(kx1[i] + ph1 + r1) +
          sw2.amp * Math.sin(kx2[i] + ph2 + r2);

        if (lineCursor) {
          var dxC = x - ex;
          if (dxC < reachC && dxC > -reachC) {
            var g = Math.exp(-(dxC * dxC + dyC * dyC) * inv2s2);
            y += s * g * (CURSOR_PUSH * dyC * invSigma - CURSOR_LIFT);
          }
        }

        if (anyRing) {
          for (k = 0; k < ringCount; k++) {
            if (!rActive[k]) continue;
            var dxr = x - ringX[k];
            if (dxr > rReach[k] || dxr < -rReach[k]) continue;
            var dyr = rDy[k];
            var d = Math.sqrt(dxr * dxr + dyr * dyr);
            var q = (d - rRadius[k]) * rInvW[k];
            if (q > 3 || q < -3) continue;
            var gr = Math.exp(-0.5 * q * q);
            y += rAmp[k] * gr * (dyr / (d + 8) - 0.35);
          }
        }

        ys[base + i] = y;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // sparse lattice dots riding on the lines, so the field reads as a grid
    ctx.fillStyle = dotStr;
    ctx.beginPath();
    var half = DOT_SIZE * 0.5;
    for (j = 0; j < ny; j++) {
      var off = (j & 1) ? (DOT_EVERY >> 1) : 0;
      var row = j * nx;
      for (i = off; i < nx; i += DOT_EVERY) {
        ctx.rect(xs[i] - half, ys[row + i] - half, DOT_SIZE, DOT_SIZE);
      }
    }
    ctx.fill();

    // ping rings
    if (ringCount) {
      ctx.lineWidth = 1.2;
      for (k = 0; k < ringCount; k++) {
        var pr = ringAge[k] / RING_LIFE;
        var a = RING_ALPHA * accentColor.a * Math.pow(1 - pr, 1.5) * (0.55 + 0.45 * ringScale[k]);
        if (a < 0.004 || rRadius[k] < 1) continue;
        ctx.strokeStyle = 'rgba(' + accentRGB + ',' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(ringX[k], ringY[k], rRadius[k], 0, Math.PI * 2);
        ctx.stroke();
        if (rRadius[k] > 40) {
          ctx.strokeStyle = 'rgba(' + accentRGB + ',' + (a * 0.35).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(ringX[k], ringY[k], rRadius[k] * 0.72, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }

  // ------------------------------------------------------------------- loop
  function update(dt, now) {
    time += dt;

    var ef = 1 - Math.exp(-dt * CURSOR_EASE);
    easedX += (pointerX - easedX) * ef;
    easedY += (pointerY - easedY) * ef;

    var rate = strengthTarget > strength ? STRENGTH_EASE_IN : STRENGTH_EASE_OUT;
    strength += (strengthTarget - strength) * (1 - Math.exp(-dt * rate));
    if (strength < 0.001 && strengthTarget === 0) strength = 0;

    updateRings(dt);

    if (now >= nextAutoPing) {
      if (now - lastInput > AUTO_PING_IDLE) {
        addRing(vw * (0.1 + Math.random() * 0.8), vh * (0.1 + Math.random() * 0.8), AUTO_PING_SCALE);
      }
      scheduleAutoPing(now);
    }
  }

  function frame(now) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);

    var idle = (now - lastInput > IDLE_MS) && ringCount === 0 && !touchDown;
    var elapsed = now - lastFrame;
    if (idle && elapsed < 1000 / IDLE_FPS - 2) return;

    var dt = Math.min(elapsed / 1000, 0.05);
    lastFrame = now;
    update(dt, now);
    draw();
  }

  function canAnimate() {
    return started && !!ctx && !userPaused && !reducedMotion && !document.hidden;
  }

  function startLoop() {
    if (running || !canAnimate()) return;
    running = true;
    lastFrame = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function stopLoop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function drawStatic() {
    strength = 0;
    ringCount = 0;
    time = 12;
    draw();
  }

  function refresh() {
    if (reducedMotion) drawStatic();
    else if (!running) draw();
  }

  // ----------------------------------------------------------------- input
  function onPointerMove(e) {
    if (reducedMotion) return;
    if (e.pointerType === 'touch') {
      if (!touchDown || e.pointerId !== touchId) return;
    } else {
      strengthTarget = 1;
    }
    if (!hasPointer) {
      easedX = e.clientX;
      easedY = e.clientY;
      hasPointer = true;
    }
    pointerX = e.clientX;
    pointerY = e.clientY;
    lastInput = performance.now();
  }

  function onPointerDown(e) {
    if (reducedMotion) return;
    var now = performance.now();
    if (e.pointerType === 'touch') {
      touchDown = true;
      touchId = e.pointerId;
      easedX = pointerX = e.clientX;
      easedY = pointerY = e.clientY;
      hasPointer = true;
      strengthTarget = 1;
    } else {
      pointerX = e.clientX;
      pointerY = e.clientY;
      strengthTarget = 1;
    }
    lastInput = now;
    scheduleAutoPing(now);
    addRing(e.clientX, e.clientY, 1);
  }

  function onPointerUp(e) {
    if (e.pointerType === 'touch' && e.pointerId === touchId) {
      touchDown = false;
      touchId = -1;
      strengthTarget = 0;
      lastInput = performance.now();
    }
  }

  function onPointerLeaveWindow(e) {
    if (!e.relatedTarget && e.pointerType !== 'touch') strengthTarget = 0;
  }

  function onBlur() {
    strengthTarget = 0;
    touchDown = false;
    touchId = -1;
  }

  // ------------------------------------------------------------ lifecycle
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var size = measureViewport();
      if (size.w === vw && size.h === vh && size.d === dpr) return;
      layout();
      refresh();
    }, RESIZE_DEBOUNCE);
  }

  function onVisibility() {
    if (document.hidden) stopLoop();
    else startLoop();
  }

  function onMotionChange() {
    reducedMotion = !!(motionQuery && motionQuery.matches);
    if (reducedMotion) {
      stopLoop();
      strengthTarget = 0;
      touchDown = false;
      drawStatic();
    } else {
      startLoop();
    }
  }

  function init() {
    if (started || !document.body) return;
    started = true;

    canvas = document.createElement('canvas');
    canvas.className = 'wavefield';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(canvas, document.body.firstChild);
    ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.parentNode.removeChild(canvas);
      return;
    }

    readColors();
    layout();

    if (window.matchMedia) {
      motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      reducedMotion = motionQuery.matches;
      if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotionChange);
      else if (motionQuery.addListener) motionQuery.addListener(onMotionChange);
    }

    var passive = { passive: true };
    window.addEventListener('pointermove', onPointerMove, passive);
    window.addEventListener('pointerdown', onPointerDown, passive);
    window.addEventListener('pointerup', onPointerUp, passive);
    window.addEventListener('pointercancel', onPointerUp, passive);
    document.addEventListener('pointerout', onPointerLeaveWindow, passive);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize, passive);
    document.addEventListener('visibilitychange', onVisibility);

    if (window.MutationObserver) {
      new MutationObserver(function () {
        readColors();
        refresh();
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }

    var now = performance.now();
    lastInput = now - IDLE_MS;
    scheduleAutoPing(now - AUTO_PING_MIN + 2500);

    if (reducedMotion) drawStatic();
    else {
      draw();
      startLoop();
    }
  }

  window.Wavefield = {
    pause: function () {
      userPaused = true;
      stopLoop();
    },
    resume: function () {
      userPaused = false;
      if (reducedMotion) refresh();
      else startLoop();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
