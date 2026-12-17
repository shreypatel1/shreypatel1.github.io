/*
 * wavefield.js
 * Interactive water surface behind the page.
 * Thin contour lines ride a slow ocean swell and a real 2D wave simulation:
 * a click or tap drops a ripple train into the water, moving the pointer
 * leaves a faint wake, and ripples spread, interfere, collide and reflect
 * off the edges of the screen before they settle.
 * Colors come from the CSS custom properties --wave-line and --wave-accent.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- tunables
  var DPR_CAP = 1.5;            // max device pixel ratio used for the canvas
  var LINE_SPACING_MIN = 26;    // px between contour lines (small screens)
  var LINE_SPACING_MAX = 36;    // px between contour lines (large screens)
  var LINES_PER_VIEWPORT = 27;  // target number of lines across the viewport height
  var STEP_MIN = 8;             // px between samples along a line
  var STEP_MAX = 14;
  var SAMPLES_PER_WIDTH = 120;  // target samples across the viewport width
  var MAX_SAMPLES = 4200;       // hard cap on samples per frame
  var DOT_EVERY = 8;            // draw a lattice dot every N samples
  var DOT_SIZE = 1.5;           // lattice dot size in css px
  var LINE_WIDTH = 1;           // contour stroke width in css px

  // ambient ocean swell: travelling sines (amplitude px, wavenumber, speed, phase per line)
  var SWELL = [
    { amp: 3.6, k: 0.0048, w: 0.42, row: 0.44 },
    { amp: 2.2, k: 0.0093, w: -0.61, row: 0.83 },
    { amp: 1.2, k: 0.0197, w: 0.97, row: 0.29 }
  ];

  // cursor bend
  var CURSOR_RADIUS = 170;      // px, visual radius of influence
  var CURSOR_PUSH = 11;         // px, how far lines spread apart near the pointer
  var CURSOR_LIFT = 5;          // px, how much lines rise under the pointer
  var CURSOR_EASE = 7;          // pointer trailing speed (higher = snappier)
  var STRENGTH_EASE_IN = 5;     // how fast the bend appears
  var STRENGTH_EASE_OUT = 1.6;  // how fast the bend decays after leave or touch end
  var HIGHLIGHT_ALPHA = 0.5;    // accent alpha at the pointer
  var HIGHLIGHT_RADIUS = 1.7;   // highlight gradient radius as a multiple of CURSOR_RADIUS

  // water simulation (2D wave equation on a height field)
  var SIM_CELL = 9;             // css px per simulation cell
  var SIM_MAX_CELLS = 15000;    // cell budget; cells grow on big screens
  var SIM_HZ = 60;              // fixed simulation rate
  var SIM_MAX_STEPS = 3;        // most steps run in one frame
  var WAVE_C2 = 0.15;           // (wave speed * dt / cell)^2, stable below 0.5
  var DAMPING = 0.996;          // energy kept per step
  var SMOOTHING = 0.0015;      // viscosity that fades short ripples faster than long ones
  var REST_LEVEL = 0.0025;      // field counts as calm below this height
  var DISPLACE = 24;            // px of line lift per unit of height
  var SHADE = 3.2;              // how strongly slopes catch light on the water surface
  var SHADE_LIT = 0.42;         // max alpha of lit slopes
  var SHADE_DARK = 0.34;        // max alpha of shaded slopes
  var DROP_AMP = 1.15;          // height of a click drop
  var DROP_RADIUS = 46;         // px, size of the dropped ripple train
  var DROP_WAVELENGTH = 40;     // px between rings in the dropped train
  var WAKE_AMP = 0.05;          // height added per wake splash at full speed
  var WAKE_RADIUS = 18;         // px
  var WAKE_SPEED = 1400;        // px/s pointer speed that gives a full wake splash
  var WAKE_EVERY = 24;          // ms between wake splashes
  var CREST_LEVELS = [0.05, 0.13, 0.26];
  var CREST_ALPHA = [0.22, 0.3, 0.42];
  var AUTO_DROP_MIN = 7000;     // ms, idle raindrop interval range
  var AUTO_DROP_MAX = 11000;
  var AUTO_DROP_IDLE = 3500;    // ms without input before raindrops start
  var AUTO_DROP_SCALE = 0.45;   // raindrops are softer than clicks

  // frame pacing
  var IDLE_MS = 4000;           // ms without input (and calm water) before throttling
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
  var hs = new Float32Array(0);  // water height at each sample of the line being drawn
  var swellX = [];               // per swell: Float32Array of k * x for each sample

  var lineColor = FALLBACK_LINE;
  var accentColor = FALLBACK_ACCENT;
  var lineStr = '';
  var dotStr = '';
  var accentRGB = '';
  var crestStr = [];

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
  var wakeX = 0;
  var wakeY = 0;
  var wakeT = 0;

  // simulation grid
  var cell = SIM_CELL;
  var gw = 0;
  var gh = 0;
  var hCur = new Float32Array(0);
  var hPrev = new Float32Array(0);
  var simActive = false;
  var shadeCanvas = null;
  var shadeCtx = null;
  var shadeImg = null;
  var simAcc = 0;
  var nextAutoDrop = 0;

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
    crestStr = CREST_ALPHA.map(function (a) { return rgba(accentColor, clamp(a * accentColor.a, 0, 1)); });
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
    hs = new Float32Array(nx);
    var x0 = -step;
    for (var i = 0; i < nx; i++) xs[i] = x0 + i * step;

    swellX = SWELL.map(function (sw) {
      var arr = new Float32Array(nx);
      for (var i = 0; i < nx; i++) arr[i] = sw.k * xs[i];
      return arr;
    });

    layoutSim();

    if (!hasPointer) {
      easedX = pointerX = vw * 0.5;
      easedY = pointerY = vh * 0.35;
    }
  }

  // The water covers the viewport exactly, so its edges act as walls that
  // ripples bounce off.
  function layoutSim() {
    cell = SIM_CELL;
    while (Math.ceil(vw / cell) * Math.ceil(vh / cell) > SIM_MAX_CELLS) cell += 1;
    gw = Math.ceil(vw / cell) + 1;
    gh = Math.ceil(vh / cell) + 1;
    hCur = new Float32Array(gw * gh);
    hPrev = new Float32Array(gw * gh);
    simActive = false;
    simAcc = 0;
    if (!shadeCanvas) {
      shadeCanvas = document.createElement('canvas');
      shadeCtx = shadeCanvas.getContext('2d');
    }
    shadeCanvas.width = gw;
    shadeCanvas.height = gh;
    shadeImg = shadeCtx ? shadeCtx.createImageData(gw, gh) : null;
  }

  // ------------------------------------------------------------------ water
  // Drop a ripple train: a ring-shaped bump that starts at rest, so it splits
  // into rings running outward at the wave speed.
  function drop(x, y, scale, radiusPx, wavelengthPx) {
    if (!gw) return;
    var r = radiusPx / cell;
    var k = (2 * Math.PI) / (Math.max(wavelengthPx, cell * 3.5) / cell);
    var gx = x / cell;
    var gy = y / cell;
    var reach = Math.ceil(r * 2.2);
    var i0 = Math.max(1, Math.floor(gx - reach)), i1 = Math.min(gw - 2, Math.ceil(gx + reach));
    var j0 = Math.max(1, Math.floor(gy - reach)), j1 = Math.min(gh - 2, Math.ceil(gy + reach));
    var inv = 1 / (r * r);
    for (var j = j0; j <= j1; j++) {
      var dy = j - gy;
      var row = j * gw;
      for (var i = i0; i <= i1; i++) {
        var dx = i - gx;
        var d2 = dx * dx + dy * dy;
        var v = -scale * Math.cos(Math.sqrt(d2) * k) * Math.exp(-d2 * inv);
        hCur[row + i] += v;
        hPrev[row + i] += v;
      }
    }
    simActive = true;
  }

  // A small soft splash with no rings, used for the pointer wake.
  function splash(x, y, amp, radiusPx) {
    if (!gw) return;
    var r = radiusPx / cell;
    var gx = x / cell;
    var gy = y / cell;
    var reach = Math.ceil(r * 2);
    var i0 = Math.max(1, Math.floor(gx - reach)), i1 = Math.min(gw - 2, Math.ceil(gx + reach));
    var j0 = Math.max(1, Math.floor(gy - reach)), j1 = Math.min(gh - 2, Math.ceil(gy + reach));
    var inv = 1 / (r * r);
    for (var j = j0; j <= j1; j++) {
      var dy = j - gy;
      var row = j * gw;
      for (var i = i0; i <= i1; i++) {
        var dx = i - gx;
        hCur[row + i] -= amp * Math.exp(-(dx * dx + dy * dy) * inv);
      }
    }
    simActive = true;
  }

  // One step of the damped 2D wave equation (leapfrog). The border cells stay
  // at zero, which reflects waves back into the field.
  function simStep() {
    var c2 = WAVE_C2;
    var sm = SMOOTHING;
    var damp = DAMPING;
    var w = gw;
    var peak = 0;
    for (var j = 1; j < gh - 1; j++) {
      var row = j * w;
      for (var i = 1; i < w - 1; i++) {
        var idx = row + i;
        var h = hCur[idx];
        var lap = hCur[idx - 1] + hCur[idx + 1] + hCur[idx - w] + hCur[idx + w] - 4 * h;
        var p = hPrev[idx];
        var lapP = hPrev[idx - 1] + hPrev[idx + 1] + hPrev[idx - w] + hPrev[idx + w] - 4 * p;
        // the viscosity term damps short ripples faster than long ones, like real water
        var next = (2 * h - p + c2 * lap + sm * (lap - lapP)) * damp;
        hPrev[idx] = next;
        var a = next < 0 ? -next : next;
        if (a > peak) peak = a;
      }
    }
    var t = hPrev;
    hPrev = hCur;
    hCur = t;
    return peak;
  }

  function updateSim(dt) {
    if (!simActive) return;
    simAcc += dt;
    var steps = 0;
    var peak = 0;
    var stepDt = 1 / SIM_HZ;
    while (simAcc >= stepDt && steps < SIM_MAX_STEPS) {
      peak = simStep();
      simAcc -= stepDt;
      steps++;
    }
    if (simAcc > stepDt) simAcc = 0;
    if (steps && peak < REST_LEVEL) {
      hCur.fill(0);
      hPrev.fill(0);
      simActive = false;
    }
  }

  function heightAt(x, y) {
    var gx = x / cell;
    var gy = y / cell;
    if (gx < 0 || gy < 0 || gx >= gw - 1 || gy >= gh - 1) return 0;
    var i = gx | 0;
    var j = gy | 0;
    var fx = gx - i;
    var fy = gy - j;
    var idx = j * gw + i;
    var a = hCur[idx], b = hCur[idx + 1], c = hCur[idx + gw], d = hCur[idx + gw + 1];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }

  function scheduleAutoDrop(now) {
    nextAutoDrop = now + AUTO_DROP_MIN + Math.random() * (AUTO_DROP_MAX - AUTO_DROP_MIN);
  }

  // ------------------------------------------------------------------- draw
  // Light the water surface from the upper left: slopes facing the light glow
  // in the line color, slopes facing away darken, like sun on ripples.
  function drawShading() {
    if (!shadeImg) return;
    var d = shadeImg.data;
    var w = gw;
    var lr = lineColor.r, lg = lineColor.g, lb = lineColor.b;
    var litMax = SHADE_LIT * 255, darkMax = SHADE_DARK * 255;
    for (var j = 0; j < gh; j++) {
      var row = j * w;
      var up = j > 0 ? row - w : row;
      var dn = j < gh - 1 ? row + w : row;
      for (var i = 0; i < w; i++) {
        var idx = row + i;
        var l = i > 0 ? idx - 1 : idx;
        var r = i < w - 1 ? idx + 1 : idx;
        var slope = (hCur[l] - hCur[r] + hCur[up - row + idx] - hCur[dn - row + idx]) * SHADE;
        var o = idx * 4;
        if (slope > 0) {
          d[o] = lr; d[o + 1] = lg; d[o + 2] = lb;
          d[o + 3] = slope > 1 ? litMax : slope * litMax;
        } else {
          d[o] = 0; d[o + 1] = 0; d[o + 2] = 0;
          d[o + 3] = slope < -1 ? darkMax : -slope * darkMax;
        }
      }
    }
    shadeCtx.putImageData(shadeImg, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(shadeCanvas, 0, 0, gw, gh, -cell * 0.5, -cell * 0.5, gw * cell, gh * cell);
  }

  function strokeCrests(level, nPts) {
    var open = false;
    for (var i = 0; i < nPts; i++) {
      if (hs[i] >= level) {
        if (!open) {
          var i0 = i > 0 ? i - 1 : i;
          ctx.moveTo(xs[i0], ys[rowBase + i0]);
          open = true;
        }
        ctx.lineTo(xs[i], ys[rowBase + i]);
      } else if (open) {
        ctx.lineTo(xs[i], ys[rowBase + i]);
        open = false;
      }
    }
  }

  var rowBase = 0;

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
    var water = simActive;
    var j, i, b;

    if (water) drawShading();

    var sw0 = SWELL[0], sw1 = SWELL[1], sw2 = SWELL[2];
    var kx0 = swellX[0], kx1 = swellX[1], kx2 = swellX[2];
    var ph0 = sw0.w * t, ph1 = sw1.w * t, ph2 = sw2.w * t;

    // stroke style: plain color, or a radial highlight that follows the pointer
    var baseStroke = lineStr;
    if (cursorOn) {
      var hr = CURSOR_RADIUS * HIGHLIGHT_RADIUS;
      var grad = ctx.createRadialGradient(ex, ey, 0, ex, ey, hr);
      var mixA = lineColor.a + (HIGHLIGHT_ALPHA * accentColor.a - lineColor.a) * s;
      var midA = lineColor.a + (HIGHLIGHT_ALPHA * 0.35 * accentColor.a - lineColor.a) * s;
      grad.addColorStop(0, 'rgba(' + accentRGB + ',' + mixA.toFixed(3) + ')');
      grad.addColorStop(0.45, 'rgba(' + accentRGB + ',' + midA.toFixed(3) + ')');
      grad.addColorStop(1, lineStr);
      baseStroke = grad;
    }
    ctx.lineWidth = LINE_WIDTH;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (j = 0; j < ny; j++) {
      var y0 = top + j * spacing;
      var r0 = sw0.row * j, r1 = sw1.row * j, r2 = sw2.row * j;
      var dyC = y0 - ey;
      var lineCursor = cursorOn && (dyC < reachC && dyC > -reachC);
      var base = j * nx;
      var crest = 0;

      ctx.strokeStyle = baseStroke;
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

        var h = 0;
        if (water) {
          h = heightAt(x, y0);
          y -= h * DISPLACE;
          if (h > crest) crest = h;
        }
        hs[i] = h;

        ys[base + i] = y;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // wave crests catch the light: brighter the higher they ride
      if (crest >= CREST_LEVELS[0]) {
        rowBase = base;
        for (b = 0; b < CREST_LEVELS.length; b++) {
          if (crest < CREST_LEVELS[b]) break;
          ctx.strokeStyle = crestStr[b];
          ctx.lineWidth = LINE_WIDTH + b * 0.35;
          ctx.beginPath();
          strokeCrests(CREST_LEVELS[b], nx);
          ctx.stroke();
        }
        ctx.lineWidth = LINE_WIDTH;
      }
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

    if (now >= nextAutoDrop) {
      if (now - lastInput > AUTO_DROP_IDLE) {
        drop(vw * (0.12 + Math.random() * 0.76), vh * (0.12 + Math.random() * 0.76),
          AUTO_DROP_SCALE, DROP_RADIUS * 0.8, DROP_WAVELENGTH);
      }
      scheduleAutoDrop(now);
    }

    updateSim(dt);
  }

  function frame(now) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);

    var idle = (now - lastInput > IDLE_MS) && !simActive && !touchDown;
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

  function calmWater() {
    if (hCur.length) {
      hCur.fill(0);
      hPrev.fill(0);
    }
    simActive = false;
  }

  function drawStatic() {
    strength = 0;
    calmWater();
    time = 12;
    draw();
  }

  function refresh() {
    if (reducedMotion) drawStatic();
    else if (!running) draw();
  }

  // ----------------------------------------------------------------- input
  function addWake(x, y, now) {
    var dtMs = now - wakeT;
    if (dtMs < WAKE_EVERY) return;
    if (dtMs < 200) {
      var dx = x - wakeX;
      var dy = y - wakeY;
      var speed = Math.sqrt(dx * dx + dy * dy) / (dtMs / 1000);
      var amt = Math.min(speed / WAKE_SPEED, 1);
      if (amt > 0.08) splash(x, y, WAKE_AMP * amt, WAKE_RADIUS);
    }
    wakeX = x;
    wakeY = y;
    wakeT = now;
  }

  function onPointerMove(e) {
    if (reducedMotion) return;
    var now = performance.now();
    if (e.pointerType === 'touch') {
      if (!touchDown || e.pointerId !== touchId) return;
    } else {
      strengthTarget = 1;
    }
    if (!hasPointer) {
      easedX = e.clientX;
      easedY = e.clientY;
      wakeX = e.clientX;
      wakeY = e.clientY;
      wakeT = now;
      hasPointer = true;
    }
    pointerX = e.clientX;
    pointerY = e.clientY;
    addWake(e.clientX, e.clientY, now);
    lastInput = now;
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
    wakeX = e.clientX;
    wakeY = e.clientY;
    wakeT = now;
    lastInput = now;
    scheduleAutoDrop(now);
    drop(e.clientX, e.clientY, DROP_AMP, DROP_RADIUS, DROP_WAVELENGTH);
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

    var now = performance.now();
    lastInput = now - IDLE_MS;
    scheduleAutoDrop(now - AUTO_DROP_MIN + 2500);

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
