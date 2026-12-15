/* Dark is the default theme; the toggle stores the choice. */
(function () {
  var root = document.documentElement;
  var meta = document.querySelector('meta[name="theme-color"]');
  function isLight() { return root.getAttribute("data-theme") === "light"; }
  function sync(btn) {
    var light = isLight();
    btn.setAttribute("aria-label", light ? "Switch to dark mode" : "Switch to light mode");
    if (meta) meta.setAttribute("content", light ? "#f3f6f8" : "#0e1115");
  }
  document.querySelectorAll(".theme-toggle").forEach(function (btn) {
    btn.hidden = false;
    sync(btn);
    btn.addEventListener("click", function () {
      if (isLight()) root.removeAttribute("data-theme"); else root.setAttribute("data-theme", "light");
      try { localStorage.setItem("theme", isLight() ? "light" : "dark"); } catch (e) {}
      sync(btn);
    });
  });
})();
