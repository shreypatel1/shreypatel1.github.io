/* Motion and interaction layer: scroll reveals, card glow and tilt, header
   state, hero scroll scene, parallax, the sticky scroll story, stat counters,
   the pinned home sequence, section entrances and tints, the experience
   timeline and magnetic primary buttons.
   Progressive: every page works fully without this script. */
(function () {
  "use strict";

  var root = document.documentElement;
  var hasMM = typeof window.matchMedia === "function";
  var reduceMq = hasMM ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var fineMq = hasMM ? window.matchMedia("(hover: hover) and (pointer: fine)") : null;

  function isReduced() { return !!(reduceMq && reduceMq.matches); }
  function isFine() { return !!(fineMq && fineMq.matches); }
  function onChange(mq, fn) {
    if (!mq) return;
    if (mq.addEventListener) mq.addEventListener("change", fn);
    else if (mq.addListener) mq.addListener(fn);
  }
  var raf = window.requestAnimationFrame
    ? window.requestAnimationFrame.bind(window)
    : function (fn) { return window.setTimeout(fn, 16); };

  /* ---------- 1. Scroll reveals ---------- */

  var REVEAL_SEL = [
    ".hero h1",
    ".hero-roles li",
    ".cta",
    ".highlight-list li",
    ".section-head",
    ".contact h2",
    ".card",
    ".tl-item",
    ".pub",
    ".skill-group",
    ".edu",
    ".reveal-stagger > *",
    ".photo:not(.story-photo):not(.seq-photo)"
  ].join(",");

  var STEP_MS = 60;
  var HERO_STEP_MS = 90;
  var MAX_STAGGER = 6;
  var observer = null;

  function byDocOrder(a, b) {
    return a.compareDocumentPosition(b) & 4 ? -1 : 1;
  }

  /* Elements that enter together share a stagger only with their own siblings,
     so a lone item scrolled into view never waits on earlier ones. */
  function groupKey(el) {
    return el.closest(".hero") || el.parentElement;
  }

  function show(list, animate) {
    list.sort(byDocOrder);
    var counts = new Map();
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (animate) {
        var key = groupKey(el);
        var n = counts.get(key) || 0;
        counts.set(key, n + 1);
        var step = el.closest(".hero") ? HERO_STEP_MS : STEP_MS;
        el.style.setProperty("--reveal-delay", Math.min(n, MAX_STAGGER - 1) * step + "ms");
      } else {
        el.classList.add("reveal-instant");
      }
      el.classList.add("is-in");
    }
  }

  function revealAll() {
    if (observer) { observer.disconnect(); observer = null; }
    var els = document.querySelectorAll(".reveal:not(.is-in)");
    for (var i = 0; i < els.length; i++) els[i].classList.add("is-in", "reveal-instant");
    root.classList.remove("motion-ready");
  }

  function onIntersect(entries) {
    var batch = [];
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      batch.push(entry.target);
    }
    if (batch.length) show(batch, true);
  }

  /* True when the browser has already shown this page, so content seen on
     first paint is not hidden again just to animate it back in. */
  function alreadyPainted() {
    try {
      var p = performance.getEntriesByType("paint");
      return !!(p && p.length);
    } catch (e) {
      return false;
    }
  }

  function initReveal() {
    if (isReduced() || !("IntersectionObserver" in window)) return;

    var els = Array.prototype.slice.call(document.querySelectorAll(REVEAL_SEL))
      .filter(function (el) { return !el.classList.contains("is-in"); });
    if (!els.length) return;

    /* One layout pass at start-up to split visible content from the rest. */
    var vh = window.innerHeight || root.clientHeight;
    var now = [];
    var later = [];
    for (var i = 0; i < els.length; i++) {
      var r = els[i].getBoundingClientRect();
      var visible = r.width > 0 && r.top < vh && r.bottom > 0;
      (visible ? now : later).push(els[i]);
    }
    var animateNow = !alreadyPainted();

    for (var j = 0; j < els.length; j++) els[j].classList.add("reveal");
    show(now, animateNow);

    observer = new IntersectionObserver(onIntersect, {
      rootMargin: "0px 0px -8% 0px",
      threshold: 0
    });
    for (var k = 0; k < later.length; k++) observer.observe(later[k]);

    root.classList.add("motion-ready");
  }

  /* ---------- 2. Pointer glow and card tilt ---------- */

  var GLOW_SEL = ".card, .tl-item, .pub, .skill-group";
  var MAX_TILT = 6;
  var trackOn = false;
  var tiltOn = false;
  var active = null;
  var box = null;
  var lastX = 0;
  var lastY = 0;
  var frame = 0;

  /* Cached in page coordinates, so scrolling never needs a fresh read. */
  function measure(el) {
    var r = el.getBoundingClientRect();
    return {
      left: r.left + window.scrollX,
      top: r.top + window.scrollY,
      w: r.width || 1,
      h: r.height || 1
    };
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  function apply() {
    frame = 0;
    if (!active || !box) return;
    var x = lastX - box.left;
    var y = lastY - box.top;
    var s = active.style;
    s.setProperty("--mx", x.toFixed(1) + "px");
    s.setProperty("--my", y.toFixed(1) + "px");
    if (tiltOn && active.classList.contains("card")) {
      var nx = clamp01(x / box.w) - 0.5;
      var ny = clamp01(y / box.h) - 0.5;
      s.setProperty("--ry", (nx * 2 * MAX_TILT).toFixed(2) + "deg");
      s.setProperty("--rx", (-ny * 2 * MAX_TILT).toFixed(2) + "deg");
      /* Unitless cursor offset from the center, for the sheen and photo drift. */
      s.setProperty("--px", nx.toFixed(3));
      s.setProperty("--py", ny.toFixed(3));
    }
  }

  function queue(e) {
    lastX = e.pageX;
    lastY = e.pageY;
    if (!frame) frame = raf(apply);
  }

  function clearTilt(el) {
    el.style.removeProperty("--rx");
    el.style.removeProperty("--ry");
    el.style.removeProperty("--px");
    el.style.removeProperty("--py");
  }

  function onEnter(e) {
    if (!trackOn || e.pointerType === "touch") return;
    active = e.currentTarget;
    box = measure(active);
    queue(e);
  }

  function onMove(e) {
    if (!trackOn || e.pointerType === "touch") return;
    if (e.currentTarget !== active || !box) { onEnter(e); return; }
    queue(e);
  }

  function onLeave(e) {
    var el = e.currentTarget;
    if (el === active) { active = null; box = null; }
    clearTilt(el);
  }

  function initPointer() {
    var els = document.querySelectorAll(GLOW_SEL);
    var opts = { passive: true };
    for (var i = 0; i < els.length; i++) {
      els[i].addEventListener("pointerenter", onEnter, opts);
      els[i].addEventListener("pointermove", onMove, opts);
      els[i].addEventListener("pointerleave", onLeave, opts);
    }
    window.addEventListener("resize", function () { box = null; }, opts);
  }

  function syncPointerModes() {
    trackOn = !isReduced();
    tiltOn = trackOn && isFine();
    root.classList.toggle("tilt-on", tiltOn);
    if (!tiltOn) {
      var cards = document.querySelectorAll(".card");
      for (var i = 0; i < cards.length; i++) clearTilt(cards[i]);
    }
    if (!trackOn) { active = null; box = null; }
  }

  /* ---------- 5. Scroll engine ----------
     One passive scroll listener. Layout is read only in measure(), which runs
     on start, resize, load and size changes. Per-frame work only writes
     transform and opacity. */

  var narrowMq = hasMM ? window.matchMedia("(max-width: 860px)") : null;
  function isNarrow() { return !!(narrowMq && narrowMq.matches); }

  var hasTranslate = !!(window.CSS && CSS.supports && CSS.supports("translate", "0px 1px"));

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  /* Page offset that ignores transforms, so animated elements can be measured
     without resetting them first. */
  function docTop(el) {
    var y = 0;
    while (el) { y += el.offsetTop; el = el.offsetParent; }
    return y;
  }

  var jobs = [];
  var vh = 0;
  var vw = 0;
  var ticking = false;
  var needMeasure = true;

  function runFrame() {
    ticking = false;
    if (needMeasure) {
      needMeasure = false;
      vh = window.innerHeight || root.clientHeight;
      vw = root.clientWidth || window.innerWidth;
      for (var i = 0; i < jobs.length; i++) if (jobs[i].measure) jobs[i].measure();
    }
    var y = window.scrollY || root.scrollTop || 0;
    for (var j = 0; j < jobs.length; j++) jobs[j].update(y);
  }

  function requestFrame() {
    if (!ticking) { ticking = true; raf(runFrame); }
  }

  function requestMeasure() {
    needMeasure = true;
    requestFrame();
  }

  function initScrollEngine() {
    var opts = { passive: true };
    window.addEventListener("scroll", requestFrame, opts);
    window.addEventListener("resize", requestMeasure, opts);
    window.addEventListener("load", requestMeasure);
    window.addEventListener("pageshow", requestMeasure);
    if ("ResizeObserver" in window && document.body) {
      var seen = false;
      new ResizeObserver(function () {
        if (seen) requestMeasure();
        seen = true;
      }).observe(document.body);
    }
    onChange(narrowMq, requestMeasure);
    /* First pass runs now, so the hero is in its start state before paint. */
    needMeasure = true;
    runFrame();
  }

  /* ---------- 6. Header state ---------- */

  function initHeader() {
    var header = document.querySelector(".site-header");
    if (!header) return;
    var scrolled = false;
    jobs.push({
      update: function (y) {
        var s = y > 8;
        if (s !== scrolled) {
          scrolled = s;
          header.classList.toggle("is-scrolled", s);
        }
      }
    });
  }

  /* ---------- 7. Home hero: inset image grows to full bleed ---------- */

  function initHero() {
    var fig = document.querySelector("[data-hero-media]");
    var frame = fig && fig.querySelector("[data-hero-frame]");
    if (!frame) return;
    var img = frame.querySelector("img");
    var copy = document.querySelector("[data-hero-copy]");

    var st = { on: false, top: 0, h: 0, range: 1, s0: 1, lift: 0.3, zoom: 0.1, lastY: -1, parked: false };

    function clear() {
      frame.style.transform = "";
      if (img) img.style.transform = "";
      if (copy) { copy.style.transform = ""; copy.style.opacity = ""; }
      fig.classList.remove("is-live");
    }

    jobs.push({
      measure: function () {
        st.on = !isReduced();
        st.lastY = -1;
        st.parked = false;
        if (!st.on) { clear(); return; }
        fig.classList.add("is-live");
        st.top = docTop(fig);
        st.h = frame.offsetHeight || 1;
        var fw = frame.offsetWidth || vw || 1;
        var gutter = 16;
        if (copy) gutter = parseFloat(window.getComputedStyle(copy).paddingLeft) || gutter;
        var column = Math.min(vw, 1100) - 2 * gutter;
        var target = clamp(column, vw * 0.62, vw * 0.94);
        st.s0 = clamp(target / fw, 0.5, 1);
        st.range = Math.max(vh * 0.4, st.top + st.h / 2 - vh / 2);
        var narrow = isNarrow();
        st.lift = narrow ? 0.15 : 0.3;
        st.zoom = narrow ? 0.06 : 0.1;
      },
      update: function (y) {
        if (!st.on || y === st.lastY) return;
        /* Past the hero: write the final state once, then stay idle. */
        var past = y > st.top + st.h + vh;
        if (past && st.parked) return;
        st.parked = past;
        st.lastY = y;

        var t = clamp(y / st.range, 0, 1);
        var e = t * (2 - t);
        var s = st.s0 + (1 - st.s0) * e;
        frame.style.transform = "scale(" + s.toFixed(4) + ")";
        if (img) img.style.transform = "scale(" + (1 + st.zoom * (1 - e)).toFixed(4) + ")";
        if (copy) {
          var cy = Math.min(y, st.top + st.h) * st.lift;
          copy.style.transform = "translate3d(0," + cy.toFixed(1) + "px,0)";
          copy.style.opacity = clamp(1 - t * 0.9, 0.1, 1).toFixed(3);
        }
      }
    });
  }

  /* ---------- 8. Parallax: [data-parallax="0.15"] ----------
     Positive values drift slower than the page, negative values faster.
     Offset is zero when the element is centered in the viewport, or at the
     top of the page for elements that start above the middle of the first
     screen, so nothing is displaced on load. Uses the
     individual translate property so it composes with other transforms. */

  function initParallax() {
    var els = document.querySelectorAll("[data-parallax]");
    if (!els.length) return;
    var items = [];
    for (var i = 0; i < els.length; i++) {
      var f = parseFloat(els[i].getAttribute("data-parallax"));
      if (!isFinite(f) || f === 0) continue;
      items.push({ el: els[i], f: clamp(f, -0.5, 0.5), top: 0, h: 0, d0: 0, last: null });
    }
    if (!items.length) return;
    var on = false;
    var scale = 1;

    function write(it, px) {
      var v = px === null ? "" : px.toFixed(1) + "px";
      if (v === it.last) return;
      it.last = v;
      if (hasTranslate) it.el.style.translate = v ? "0 " + v : "";
      else it.el.style.transform = v ? "translate3d(0," + v + ",0)" : "";
    }

    jobs.push({
      measure: function () {
        on = !isReduced();
        scale = isNarrow() ? 0.5 : 1;
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          if (!on) { write(it, null); continue; }
          it.top = docTop(it.el);
          it.h = it.el.offsetHeight;
          it.d0 = Math.min(0, it.top + it.h / 2 - vh / 2);
        }
      },
      update: function (y) {
        if (!on) return;
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          var d = it.top + it.h / 2 - (y + vh / 2);
          if (Math.abs(d) > vh + it.h) continue;
          write(it, -(d - it.d0) * it.f * scale);
        }
      }
    });
  }

  /* ---------- 9. Sticky scroll story: [data-story] ----------
     Markup: each .story-step holds its own .story-visual and .story-text, so
     without JS (or with reduced motion) the story reads as a stacked list.
     When enabled, the visuals move into the sticky .story-frames stage and
     the step nearest the reading line drives which one shows. */

  var stories = [];

  function setupStory(el) {
    var frames = el.querySelector(".story-frames");
    var list = el.querySelector(".story-steps");
    if (!frames || !list) return;
    var steps = Array.prototype.slice.call(list.querySelectorAll(".story-step"));
    if (!steps.length) return;
    var visuals = steps.map(function (s) { return s.querySelector(".story-visual"); });
    var dots = Array.prototype.slice.call(el.querySelectorAll(".story-dots a"));
    var fills = dots.map(function (d) { return d.querySelector(".story-dot-fill"); });
    var lastFill = fills.map(function () { return -1; });
    var numEl = el.querySelector("[data-story-num]");
    var nameEl = el.querySelector("[data-story-name]");
    var n = steps.length;

    var st = { on: false, io: null, narrow: null, active: -1, top: 0, h: 1, line: 0.5 };

    function pad(i) { return (i < 9 ? "0" : "") + (i + 1); }

    function setActive(i) {
      if (i === st.active || i < 0) return;
      st.active = i;
      for (var k = 0; k < n; k++) {
        var is = k === i;
        steps[k].classList.toggle("is-active", is);
        if (visuals[k]) visuals[k].classList.toggle("is-active", is);
        if (dots[k]) {
          if (is) dots[k].setAttribute("aria-current", "step");
          else dots[k].removeAttribute("aria-current");
        }
      }
      if (numEl) numEl.textContent = pad(i);
      if (nameEl) nameEl.textContent = steps[i].getAttribute("data-name") || "";
    }

    function onSteps(entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) setActive(steps.indexOf(entries[i].target));
      }
    }

    function observe() {
      if (st.io) st.io.disconnect();
      st.narrow = isNarrow();
      /* A thin band at the reading line: mid screen on wide layouts, lower on
         phones where the sticky stage covers the top of the screen. */
      st.line = st.narrow ? 0.68 : 0.5;
      var margin = st.narrow ? "-66% 0px -30% 0px" : "-48% 0px -48% 0px";
      st.io = new IntersectionObserver(onSteps, { rootMargin: margin, threshold: 0 });
      for (var i = 0; i < n; i++) st.io.observe(steps[i]);
    }

    function enable() {
      if (st.on) return;
      st.on = true;
      for (var i = 0; i < n; i++) if (visuals[i]) frames.appendChild(visuals[i]);
      frames.setAttribute("aria-hidden", "true");
      el.classList.add("story-on");
      st.active = -1;
      setActive(0);
      observe();
    }

    function disable() {
      if (!st.on) return;
      st.on = false;
      if (st.io) { st.io.disconnect(); st.io = null; }
      for (var i = 0; i < n; i++) {
        if (!visuals[i]) continue;
        visuals[i].classList.remove("is-active");
        steps[i].insertBefore(visuals[i], steps[i].firstChild);
        steps[i].classList.remove("is-active");
      }
      frames.removeAttribute("aria-hidden");
      el.classList.remove("story-on");
      for (var k = 0; k < fills.length; k++) {
        if (fills[k]) fills[k].style.transform = "";
        lastFill[k] = -1;
      }
      st.active = -1;
    }

    function sync() {
      if (isReduced() || !("IntersectionObserver" in window)) disable();
      else {
        enable();
        if (st.narrow !== isNarrow()) observe();
      }
    }

    jobs.push({
      measure: function () {
        sync();
        if (!st.on) return;
        st.top = docTop(list);
        st.h = list.offsetHeight || 1;
      },
      update: function (y) {
        if (!st.on || !fills.length) return;
        var p = clamp((y + vh * st.line - st.top) / st.h, 0, 1);
        for (var i = 0; i < fills.length; i++) {
          if (!fills[i]) continue;
          var f = Math.round(clamp(p * n - i, 0, 1) * 1000) / 1000;
          if (f === lastFill[i]) continue;
          lastFill[i] = f;
          fills[i].style.transform = "scaleX(" + f + ")";
        }
      }
    });

    stories.push({ sync: sync });
    sync();
  }

  function initStories() {
    var els = document.querySelectorAll("[data-story]");
    for (var i = 0; i < els.length; i++) setupStory(els[i]);
  }

  /* ---------- 10. Stat counters: [data-count] ----------
     The HTML holds the real value, so without JS, with reduced motion and for
     screen readers the number is always right. With motion on, a counter
     that starts off screen counts up once it scrolls into view. */

  var counters = [];

  function formatCount(c, v) {
    return c.dec ? v.toFixed(c.dec) : String(Math.round(v));
  }

  function finishCounter(c) {
    if (c.raf) { window.cancelAnimationFrame && window.cancelAnimationFrame(c.raf); c.raf = 0; }
    c.done = true;
    c.el.textContent = c.text;
    c.el.style.minWidth = "";
    c.el.classList.remove("is-counting");
  }

  function finishAllCounters() {
    for (var i = 0; i < counters.length; i++) if (!counters[i].done) finishCounter(counters[i]);
  }

  function runCounter(c) {
    if (c.done || c.raf) return;
    if (isReduced()) { finishCounter(c); return; }
    var t0 = 0;
    var dur = 900 + Math.min(c.target, 20) * 40;
    c.el.classList.add("is-counting");
    function step(ts) {
      if (!t0) t0 = ts;
      var t = clamp01((ts - t0) / dur);
      var e = 1 - Math.pow(1 - t, 3);
      c.el.textContent = formatCount(c, c.target * e);
      if (t < 1 && !c.done) c.raf = raf(step);
      else { c.raf = 0; finishCounter(c); }
    }
    c.raf = raf(step);
  }

  function initCounters() {
    var els = document.querySelectorAll("[data-count]");
    if (!els.length || isReduced() || !("IntersectionObserver" in window)) return;
    var vh0 = window.innerHeight || root.clientHeight;
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (!entries[i].isIntersecting) continue;
        io.unobserve(entries[i].target);
        for (var k = 0; k < counters.length; k++) {
          if (counters[k].el === entries[i].target) runCounter(counters[k]);
        }
      }
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.5 });

    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var text = (el.textContent || "").trim();
      var target = parseFloat(el.getAttribute("data-count"));
      if (!isFinite(target) || !text) continue;
      var r = el.getBoundingClientRect();
      if (r.top < vh0 && r.bottom > 0) continue; /* already on screen: leave it */
      var dot = text.indexOf(".");
      var c = { el: el, text: text, target: target, dec: dot < 0 ? 0 : text.length - dot - 1, raf: 0, done: false };
      /* The moving digits are hidden from assistive tech; a quiet copy of
         the real value stands in for them. */
      var sr = document.createElement("span");
      sr.className = "visually-hidden";
      sr.textContent = text;
      el.parentNode.insertBefore(sr, el);
      el.setAttribute("aria-hidden", "true");
      el.style.minWidth = text.length + "ch";
      el.textContent = formatCount(c, 0);
      counters.push(c);
      io.observe(el);
    }
    window.addEventListener("beforeprint", finishAllCounters);
  }

  /* ---------- 11. Pinned sequence: [data-seq] ----------
     Markup is a plain list of statements, each with its own background. With
     motion on, the section grows tall, its inner stage pins under the header
     and scroll progress crossfades the panels and scales their type. */

  function initSequence() {
    var el = document.querySelector("[data-seq]");
    if (!el) return;
    var sticky = el.querySelector(".seq-sticky");
    var panels = Array.prototype.slice.call(el.querySelectorAll(".seq-panel"));
    if (!sticky || panels.length < 2) return;
    var n = panels.length;
    var copies = panels.map(function (p) { return p.querySelector(".seq-copy"); });
    var bgs = panels.map(function (p) { return p.querySelector(".seq-bg"); });
    var fill = el.querySelector(".seq-bar-fill");
    var numEl = el.querySelector("[data-seq-num]");
    var header = document.querySelector(".site-header");
    var cache = panels.map(function () { return { po: "", co: "", ct: "", bt: "" }; });

    var st = { on: false, top: 0, range: 1, last: -1, active: -1, parked: false, narrow: false };

    function pad(i) { return (i < 9 ? "0" : "") + (i + 1); }

    function setStyle(node, prop, key, c, v) {
      if (!node || c[key] === v) return;
      c[key] = v;
      node.style[prop] = v;
    }

    function clear() {
      el.classList.remove("seq-on");
      el.style.removeProperty("--seq-top");
      for (var i = 0; i < n; i++) {
        panels[i].style.opacity = "";
        if (copies[i]) { copies[i].style.opacity = ""; copies[i].style.transform = ""; }
        if (bgs[i]) bgs[i].style.transform = "";
        panels[i].classList.remove("is-active");
        cache[i] = { po: "", co: "", ct: "", bt: "" };
      }
      if (fill) fill.style.transform = "";
      st.active = -1;
    }

    /* Ramp that is 1 inside |d| <= hold and 0 beyond out. */
    function windowed(a, hold, out) {
      if (a <= hold) return 1;
      if (a >= out) return 0;
      var t = (a - hold) / (out - hold);
      return 1 - t * t * (3 - 2 * t);
    }

    jobs.push({
      measure: function () {
        var want = !isReduced();
        if (!want) { if (st.on) clear(); st.on = false; return; }
        if (!st.on) { st.on = true; el.classList.add("seq-on"); }
        st.narrow = isNarrow();
        var hh = header ? header.offsetHeight : 0;
        el.style.setProperty("--seq-top", hh + "px");
        st.top = docTop(el) - hh;
        st.range = Math.max(1, el.offsetHeight - sticky.offsetHeight);
        st.last = -1;
        st.parked = false;
      },
      update: function (y) {
        if (!st.on) return;
        var p = clamp((y - st.top) / st.range, 0, 1);
        /* Far outside the section: settle once, then idle. */
        var away = y + vh < st.top - vh || y > st.top + st.range + vh * 2;
        if (away && st.parked) return;
        st.parked = away;
        if (p === st.last) return;
        st.last = p;

        var lift = st.narrow ? 40 : 80;
        var best = 0;
        var bestA = 9;
        for (var i = 0; i < n; i++) {
          var d = p * n - (i + 0.5);
          var a = Math.abs(d);
          if (a < bestA) { bestA = a; best = i; }
          /* The first panel is fully on before the scrub starts, the last
             stays on after it ends. */
          var dc = (i === 0 && d < 0) || (i === n - 1 && d > 0) ? 0 : d;
          var ac = Math.abs(dc);
          var po = windowed(ac, 0.35, 0.65);
          var co = windowed(ac, 0.3, 0.5);
          var s = 1 - dc * 0.08;
          var ty = -dc * lift;
          var bs = 1.1 - 0.1 * clamp(d + 0.5, 0, 1);
          var c = cache[i];
          setStyle(panels[i], "opacity", "po", c, po.toFixed(3));
          setStyle(copies[i], "opacity", "co", c, co.toFixed(3));
          setStyle(copies[i], "transform", "ct", c,
            "translate3d(0," + ty.toFixed(1) + "px,0) scale(" + s.toFixed(4) + ")");
          setStyle(bgs[i], "transform", "bt", c, "scale(" + bs.toFixed(4) + ")");
        }
        if (best !== st.active) {
          for (var k = 0; k < n; k++) panels[k].classList.toggle("is-active", k === best);
          st.active = best;
          if (numEl) numEl.textContent = pad(best);
        }
        if (fill) fill.style.transform = "scaleX(" + p.toFixed(4) + ")";
      }
    });
  }

  /* ---------- 12. Section entrances and tints ----------
     Each later section's content rises and settles to full size as it enters.
     A soft tint layer per section fades with how much of the screen the
     section fills, so neighbouring sections crossfade as the page scrolls. */

  function initSections() {
    var main = document.querySelector("main");
    if (!main) return;
    var secs = Array.prototype.slice.call(main.querySelectorAll("section.section"));
    var items = [];
    for (var i = 0; i < secs.length; i++) {
      var sec = secs[i];
      if (sec.classList.contains("mtl-page")) continue;
      var tint = document.createElement("div");
      tint.className = "sec-tint";
      tint.setAttribute("aria-hidden", "true");
      tint.setAttribute("data-tone", sec.classList.contains("section-alt") ? "gold" : "cyan");
      sec.insertBefore(tint, sec.firstChild);
      sec.classList.add("has-tint");
      var wrap = null;
      var skip = sec === main.firstElementChild || sec.classList.contains("page-first") ||
        sec.hasAttribute("data-story");
      if (!skip) {
        for (var k = 0; k < sec.children.length; k++) {
          if (sec.children[k].classList.contains("wrap")) { wrap = sec.children[k]; break; }
        }
      }
      items.push({ sec: sec, tint: tint, wrap: wrap, top: 0, h: 1, to: "", wt: "" });
    }
    if (!items.length) return;
    var on = false;
    var rise = 56;
    var shrink = 0.035;

    function reset(it) {
      it.tint.style.opacity = "";
      if (it.wrap) it.wrap.style.transform = "";
      it.to = "";
      it.wt = "";
    }

    jobs.push({
      measure: function () {
        on = !isReduced();
        var narrow = isNarrow();
        rise = narrow ? 28 : 56;
        shrink = narrow ? 0 : 0.035;
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          if (!on) { reset(it); continue; }
          it.top = docTop(it.sec);
          it.h = it.sec.offsetHeight || 1;
          it.wt = "-";
        }
        root.classList.toggle("tint-on", on);
      },
      update: function (y) {
        if (!on) return;
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          var top = it.top;
          var bottom = top + it.h;
          var cover = (Math.min(y + vh, bottom) - Math.max(y, top)) / Math.min(vh, it.h);
          var o = clamp(cover, 0, 1);
          o = o * o * (3 - 2 * o);
          var ov = o.toFixed(2);
          if (ov !== it.to) { it.to = ov; it.tint.style.opacity = ov; }

          if (!it.wrap) continue;
          var e = clamp((y + vh - top) / (vh * 0.55), 0, 1);
          var wt;
          if (e >= 1) wt = "";
          else {
            var k = 1 - Math.pow(1 - e, 3);
            wt = "translate3d(0," + ((1 - k) * rise).toFixed(1) + "px,0)" +
              (shrink ? " scale(" + (1 - shrink * (1 - k)).toFixed(4) + ")" : "");
          }
          if (wt !== it.wt) { it.wt = wt; it.wrap.style.transform = wt; }
        }
      }
    });
  }

  /* ---------- 13. Experience timeline ----------
     The rail fills with scroll progress and the role crossing the middle of
     the screen is marked current; roles above it are marked past. */

  function initTimeline() {
    var list = document.querySelector("ol.timeline");
    if (!list) return;
    var items = Array.prototype.slice.call(list.querySelectorAll(":scope > .tl-item"));
    if (!items.length) return;
    var fillEl = document.createElement("span");
    fillEl.className = "tl-fill";
    fillEl.setAttribute("aria-hidden", "true");
    var cursor = document.createElement("span");
    cursor.className = "tl-cursor";
    cursor.setAttribute("aria-hidden", "true");

    var st = { on: false, top: 0, h: 1, rail: 1, tops: [], cur: -2, lastF: "", docH: 0 };

    function setCurrent(idx) {
      if (idx === st.cur) return;
      st.cur = idx;
      for (var i = 0; i < items.length; i++) {
        items[i].classList.toggle("is-current", i === idx);
        items[i].classList.toggle("is-past", i < idx);
      }
    }

    function off() {
      list.classList.remove("tl-live");
      if (fillEl.parentNode) fillEl.parentNode.removeChild(fillEl);
      if (cursor.parentNode) cursor.parentNode.removeChild(cursor);
      for (var i = 0; i < items.length; i++) items[i].classList.remove("is-current", "is-past");
      st.cur = -2;
      st.lastF = "";
    }

    jobs.push({
      measure: function () {
        st.on = !isReduced();
        if (!st.on) { off(); return; }
        if (!fillEl.parentNode) { list.insertBefore(fillEl, list.firstChild); list.insertBefore(cursor, fillEl.nextSibling); }
        list.classList.add("tl-live");
        st.top = docTop(list);
        st.h = list.offsetHeight || 1;
        st.rail = fillEl.offsetHeight || st.h;
        st.tops = items.map(function (it) { return docTop(it); });
        st.docH = Math.max(root.scrollHeight, document.body ? document.body.scrollHeight : 0);
        st.lastF = "";
      },
      update: function (y) {
        if (!st.on) return;
        var line = y + vh * 0.5;
        var p = clamp((line - st.top) / st.h, 0, 1);
        var idx = 0;
        for (var i = 0; i < st.tops.length; i++) if (st.tops[i] <= line) idx = i;
        if (y + vh >= st.docH - 4) idx = items.length - 1;
        setCurrent(idx);
        var f = p.toFixed(4);
        if (f === st.lastF) return;
        st.lastF = f;
        fillEl.style.transform = "scaleY(" + f + ")";
        cursor.style.transform = "translate3d(0," + (p * st.rail).toFixed(1) + "px,0)";
        cursor.style.opacity = p > 0 && p < 1 ? "1" : "0";
      }
    });
  }

  /* ---------- 14. Magnetic primary buttons ----------
     Fine pointers only: the button leans a few pixels toward the cursor and a
     soft highlight follows it. Uses the individual translate property, so the
     hover and press transforms still apply. */

  var MAG_SEL = ".btn-primary";
  var magOn = false;

  function initMagnetic() {
    var els = document.querySelectorAll(MAG_SEL);
    if (!els.length || !hasTranslate) return;
    var cur = null;
    var r = null;
    var mx = 0;
    var my = 0;
    var queued = 0;

    function write() {
      queued = 0;
      if (!cur || !r || !magOn) return;
      var x = mx - r.left;
      var y = my - r.top;
      var nx = clamp(x / r.w, 0, 1) - 0.5;
      var ny = clamp(y / r.h, 0, 1) - 0.5;
      cur.style.translate = (nx * 8).toFixed(1) + "px " + (ny * 6).toFixed(1) + "px";
      cur.style.setProperty("--bx", x.toFixed(1) + "px");
      cur.style.setProperty("--by", y.toFixed(1) + "px");
    }

    function enter(e) {
      if (!magOn || e.pointerType === "touch") return;
      cur = e.currentTarget;
      var b = cur.getBoundingClientRect();
      r = { left: b.left, top: b.top, w: b.width || 1, h: b.height || 1 };
      move(e);
    }
    function move(e) {
      if (!magOn || e.pointerType === "touch") return;
      if (e.currentTarget !== cur || !r) { enter(e); return; }
      mx = e.clientX;
      my = e.clientY;
      if (!queued) queued = raf(write);
    }
    function leave(e) {
      var el = e.currentTarget;
      el.style.translate = "";
      if (el === cur) { cur = null; r = null; }
    }
    var opts = { passive: true };
    for (var i = 0; i < els.length; i++) {
      els[i].addEventListener("pointerenter", enter, opts);
      els[i].addEventListener("pointermove", move, opts);
      els[i].addEventListener("pointerleave", leave, opts);
    }
    window.addEventListener("scroll", function () { r = null; cur = null; }, opts);
  }

  function syncMagnetic() {
    magOn = !isReduced() && isFine() && hasTranslate;
    root.classList.toggle("mag-on", magOn);
    if (!magOn) {
      var els = document.querySelectorAll(MAG_SEL);
      for (var i = 0; i < els.length; i++) els[i].style.translate = "";
    }
  }

  /* ---------- Start ---------- */

  function start() {
    try {
      initReveal();
    } catch (err) {
      revealAll();
    }
    initPointer();
    syncPointerModes();
    initHeader();
    initHero();
    initParallax();
    initStories();
    try { initCounters(); } catch (err) { finishAllCounters(); }
    initSequence();
    initSections();
    initTimeline();
    initMagnetic();
    syncMagnetic();
    initScrollEngine();

    onChange(reduceMq, function () {
      if (isReduced()) {
        revealAll();
      } else if (!observer) {
        initReveal();
      }
      if (isReduced()) finishAllCounters();
      syncPointerModes();
      syncMagnetic();
      for (var i = 0; i < stories.length; i++) stories[i].sync();
      requestMeasure();
    });
    onChange(fineMq, function () { syncPointerModes(); syncMagnetic(); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
