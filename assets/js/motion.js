/* Motion and interaction layer: scroll reveals, card glow and tilt, header state.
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
    ".edu"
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

  /* ---------- 5. Header state ---------- */

  var header = null;
  var scrolled = false;
  var headerTick = false;

  function updateHeader() {
    headerTick = false;
    var s = (window.scrollY || root.scrollTop) > 8;
    if (s !== scrolled) {
      scrolled = s;
      header.classList.toggle("is-scrolled", s);
    }
  }

  function initHeader() {
    header = document.querySelector(".site-header");
    if (!header) return;
    window.addEventListener("scroll", function () {
      if (!headerTick) { headerTick = true; raf(updateHeader); }
    }, { passive: true });
    window.addEventListener("pageshow", updateHeader);
    updateHeader();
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

    onChange(reduceMq, function () {
      if (isReduced()) {
        revealAll();
      } else if (!observer) {
        initReveal();
      }
      syncPointerModes();
    });
    onChange(fineMq, syncPointerModes);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
