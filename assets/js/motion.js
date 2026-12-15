/* Motion and interaction layer: scroll reveals, card glow and tilt, header
   state, hero scroll scene, parallax and the sticky scroll story.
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
    ".photo:not(.story-photo)"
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
  var MAX_TILT = 4;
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
    initScrollEngine();

    onChange(reduceMq, function () {
      if (isReduced()) {
        revealAll();
      } else if (!observer) {
        initReveal();
      }
      syncPointerModes();
      for (var i = 0; i < stories.length; i++) stories[i].sync();
      requestMeasure();
    });
    onChange(fineMq, syncPointerModes);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
