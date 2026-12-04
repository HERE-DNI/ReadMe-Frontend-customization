/* =============================================================================
   HERE Documentation — shared sub page behaviour
   Figma: "Documentation site 2026"

   Progressive enhancement only. Every page that loads this file stays fully
   readable and navigable if the script never runs.

     1. Scroll spy       keeps the "On this page" side nav in sync
     2. Smooth scrolling anchors land below the sticky navbar
     3. Theme toggle     flips the HDS light/dark theme
     4. Copy buttons     copy a code sample to the clipboard
     5. Media play       generic hook for video/demo embeds
     6. Footer           language switch + cookie preferences

   Section order is read from the side navigation in the DOM, so pages do not
   need to repeat their section list here.
   ========================================================================== */

(function () {
  "use strict";

  // Loaded once from ReadMe global JS and again by the page loaders, so later runs only rescan.
  if (window.__hereDocShell) {
    window.__hereDocShell.scan();
    return;
  }

  var NAVBAR_OFFSET = 88; // 64px sticky navbar + 24px breathing room
  var ROOT_SELECTOR = ".hgs";

  // ReadMe swaps page content without a reload, so the root and its sections are re-read on every route.
  var root = null;
  var entries = [];
  var activeId = null;
  var settling = true; // true until the first user scroll or click after a scan
  var resizeObserver = null;
  var scroller = null; // inner scroll container, or null when the window scrolls

  /* -------------------------------------------------------------------------
     Helpers
     ---------------------------------------------------------------------- */

  function prefersReducedMotion() {
    return (
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function toArray(nodeList) {
    return Array.prototype.slice.call(nodeList);
  }

  function closestInRoot(target, selector) {
    if (!root || !target || !target.closest) return null;
    var el = target.closest(selector);
    return el && root.contains(el) ? el : null;
  }

  // ReadMe scrolls an inner container with a hashed class, so find it by computed overflow.
  function findScroller(el) {
    var node = el ? el.parentElement : null;
    while (node && node !== document.body && node !== document.documentElement) {
      var overflowY = window.getComputedStyle(node).overflowY;
      if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function scrollTopOf() {
    return scroller ? scroller.scrollTop : window.scrollY;
  }

  function viewportHeight() {
    return scroller ? scroller.clientHeight : window.innerHeight;
  }

  function scrollHeightOf() {
    return scroller ? scroller.scrollHeight : document.documentElement.scrollHeight;
  }

  function viewportTop() {
    return scroller ? scroller.getBoundingClientRect().top : 0;
  }

  // Space to keep clear at the top of the viewport; a scroller may start below the sticky navbar.
  function topOffset() {
    if (!scroller) return NAVBAR_OFFSET;
    return Math.max(0, NAVBAR_OFFSET - viewportTop()) + 24;
  }

  // Offset of the element within the scroll content.
  function pageTop(el) {
    return el.getBoundingClientRect().top - viewportTop() + scrollTopOf();
  }

  /**
   * The table of contents is one <hds-vertical-navigation-sub-list-item> per
   * section, each wrapping an <a href="#section-id">. That anchor hash is what
   * ties a nav item back to its section, and the DOM order defines the page
   * order used by the scroll spy.
   */
  function getTocEntries() {
    return toArray(
      root.querySelectorAll(".hgs-toc hds-vertical-navigation-sub-list-item")
    )
      .map(function (item) {
        var link = item.querySelector("a[href^='#']");
        var id = link ? link.getAttribute("href").slice(1) : null;
        return {
          item: item,
          link: link,
          id: id,
          section: id ? document.getElementById(id) : null,
        };
      })
      .filter(function (entry) {
        return entry.section;
      });
  }

  /* -------------------------------------------------------------------------
     1 + 2. Side navigation: scroll spy and smooth anchor scrolling
     ---------------------------------------------------------------------- */

  function setActive(id) {
    if (!id) return;
    activeId = id;

    entries.forEach(function (entry) {
      var isActive = entry.id === id;
      // The item selects itself on click, so set the property and the attribute and always reconcile.
      if (entry.item.selected !== isActive) {
        entry.item.selected = isActive;
      }
      if (entry.item.hasAttribute("selected") !== isActive) {
        if (isActive) {
          entry.item.setAttribute("selected", "");
        } else {
          entry.item.removeAttribute("selected");
        }
      }
      if (entry.link) {
        var ariaValue = isActive ? "true" : "false";
        if (entry.link.getAttribute("aria-current") !== ariaValue) {
          entry.link.setAttribute("aria-current", ariaValue);
        }
      }
    });
  }

  /**
   * Pick the last section whose top edge has passed the navbar. Reading
   * position beats intersection ratios here because the sections have very
   * different heights.
   */
  function syncOnScroll() {
    if (!entries.length) return;

    var scrollY = scrollTopOf();
    var probe = scrollY + topOffset() + 8;
    var current = entries[0];

    for (var i = 0; i < entries.length; i += 1) {
      if (pageTop(entries[i].section) <= probe) {
        current = entries[i];
      }
    }

    // Only a scrollable page that the user has scrolled can be "at the bottom".
    var docHeight = scrollHeightOf();
    var atBottom =
      scrollY > 0 &&
      docHeight > viewportHeight() + 50 &&
      viewportHeight() + scrollY >= docHeight - 2;
    if (atBottom) {
      current = entries[entries.length - 1];
    } else if (settling && scrollY <= 0) {
      // Unscrolled load: honour a #hash that matches a section, else start at the first one.
      var hashId = window.location.hash.slice(1);
      current = entries[0];
      for (var j = 0; j < entries.length; j += 1) {
        if (hashId && entries[j].id === hashId) current = entries[j];
      }
    }

    setActive(current.id);
  }

  var scrollScheduled = false;
  function onScroll() {
    if (scrollTopOf() > 0) settling = false;
    if (scrollScheduled) return;
    scrollScheduled = true;
    window.requestAnimationFrame(function () {
      scrollScheduled = false;
      syncOnScroll();
    });
  }

  // Re-sync after layout settles (load, HDS upgrade, root resize), once per frame.
  var resyncScheduled = false;
  function scheduleResync() {
    if (resyncScheduled) return;
    resyncScheduled = true;
    window.requestAnimationFrame(function () {
      resyncScheduled = false;
      syncOnScroll();
    });
  }
  // The HDS item selects itself on click and fires subListItemSelect, so mirror that into the single selection.
  function onSubListItemSelect(event) {
    for (var i = 0; i < entries.length; i += 1) {
      if (entries[i].item === event.target) {
        settling = false;
        setActive(entries[i].id);
        return;
      }
    }
  }
  // Smooth scroll for in-page anchors that point at a section of the shell.
  function onAnchorClick(event) {
    if (!root) return;
    var link = event.target.closest && event.target.closest("a[href^='#']");
    if (!link) return;

    var id = link.getAttribute("href").slice(1);
    if (!id) return;

    var target = document.getElementById(id);
    if (!target || !root.contains(target)) return;

    event.preventDefault();

    var scrollOptions = {
      top: pageTop(target) - topOffset(),
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    };
    if (scroller) scroller.scrollTo(scrollOptions);
    else window.scrollTo(scrollOptions);

    settling = false;
    setActive(id);

    // Keep the URL shareable without triggering a second native jump.
    if (window.history && window.history.pushState) {
      window.history.pushState(null, "", "#" + id);
    }
  }

  // hds-button has no href, so link buttons carry data-hgs-href instead of an inline onclick.
  function onLinkButtonClick(event) {
    var button = closestInRoot(event.target, "[data-hgs-href]");
    if (!button) return;

    var href = button.getAttribute("data-hgs-href");
    if (!href) return;

    if (button.getAttribute("data-hgs-target") === "_blank") {
      window.open(href, "_blank", "noopener");
    } else {
      window.location.assign(href);
    }
  }

  /* -------------------------------------------------------------------------
     3. Theme toggle — swaps the HDS theme applied to the shell root
     ---------------------------------------------------------------------- */

  var THEMES = {
    light: "hds-web-product-light-theme",
    dark: "hds-web-product-dark-theme",
  };
  var STORAGE_KEY = "hgs-theme";

  function applyTheme(mode) {
    root.setAttribute("data-theme", THEMES[mode] || THEMES.light);

    var toggle = root.querySelector("[data-hgs-theme-toggle]");
    if (toggle) {
      var goingDark = mode !== "dark";
      // HDS names the light-mode icon "weather-clear-day" in the weather set.
      toggle.setAttribute(
        "icon",
        goingDark ? "clear-night" : "weather-clear-day"
      );
      toggle.setAttribute("icon-category", "weather");
      toggle.setAttribute(
        "aria-label",
        goingDark ? "Switch to dark mode" : "Switch to light mode"
      );
    }
  }

  function readStoredTheme() {
    try {
      return window.localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      return null;
    }
  }

  function storeTheme(mode) {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch (err) {
      /* Private browsing — the toggle still works for this page view. */
    }
  }

  function initTheme() {
    var stored = readStoredTheme();
    var initial =
      stored === "dark" || stored === "light"
        ? stored
        : window.matchMedia &&
          window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";

    applyTheme(initial);
  }

  function onThemeToggleClick(event) {
    if (!closestInRoot(event.target, "[data-hgs-theme-toggle]")) return;
    var next =
      root.getAttribute("data-theme") === THEMES.dark ? "light" : "dark";
    applyTheme(next);
    storeTheme(next);
  }

  /* -------------------------------------------------------------------------
     4. Code sample copy buttons
     `data-hgs-copy` points at the id of the <pre> holding the sample.
     ---------------------------------------------------------------------- */

  async function onCopyClick(event) {
    var button = closestInRoot(event.target, "[data-hgs-copy]");
    if (!button) return;

    var source = document.getElementById(button.getAttribute("data-hgs-copy"));
    if (!source) return;

    var text = source.innerText;
    var copied = false;

    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch (err) {
      // Clipboard API needs a secure context; fall back to a temp textarea.
      try {
        var scratch = document.createElement("textarea");
        scratch.value = text;
        scratch.setAttribute("readonly", "");
        scratch.style.position = "fixed";
        scratch.style.opacity = "0";
        document.body.appendChild(scratch);
        scratch.select();
        copied = document.execCommand("copy");
        document.body.removeChild(scratch);
      } catch (fallbackErr) {
        copied = false;
      }
    }

    var original = button.textContent.trim();
    button.textContent = copied ? "Copied" : "Press Ctrl+C";
    window.setTimeout(function () {
      button.textContent = original;
    }, 1600);
  }

  // Keep the gutter as tall and as scrolled as the visible code box.
  function syncGutter(pre, gutter) {
    if (pre.getAttribute("data-hgs-gutter-bound")) return;
    pre.setAttribute("data-hgs-gutter-bound", "true");
    function setHeight() {
      gutter.style.height = pre.clientHeight + "px";
      gutter.scrollTop = pre.scrollTop;
    }
    setHeight();
    if (window.ResizeObserver) new ResizeObserver(setHeight).observe(pre);
    else window.addEventListener("resize", setHeight);
    pre.addEventListener(
      "scroll",
      function () {
        gutter.scrollTop = pre.scrollTop;
      },
      { passive: true }
    );
  }
  // Figma code blocks show line numbers; the gutter sits beside the <pre> so copy only picks up the code.
  function addLineNumbers() {
    toArray(root.querySelectorAll(".hgs-code__panel > .hgs-code__pre")).forEach(
      function (pre) {
        var panel = pre.parentNode;
        var existing = panel.querySelector(":scope > .hgs-code__gutter");
        if (existing) {
          syncGutter(pre, existing);
          return;
        }

        var count = pre.textContent.replace(/\n$/, "").split("\n").length;
        var numbers = [];
        for (var i = 1; i <= count; i += 1) numbers.push(i);

        var gutter = document.createElement("span");
        gutter.className = "hgs-code__gutter";
        gutter.setAttribute("aria-hidden", "true");
        gutter.textContent = numbers.join("\n");
        panel.insertBefore(gutter, pre);
        syncGutter(pre, gutter);
      }
    );
  }

  // Prism files load in dependency order from jsDelivr, pinned and checked with SRI.
  var PRISM_BASE = "https://cdn.jsdelivr.net/npm/prismjs@1.29.0/components/prism-";
  var PRISM_FILES = [
    { name: "core", integrity: "sha384-MXybTpajaBV0AkcBaCPT4KIvo0FzoCiWXgcihYsw4FUkEz0Pv3JGV6tk2G8vJtDc" },
    { name: "markup", integrity: "sha384-HkMr0bZB9kBW4iVtXn6nd35kO/L/dQtkkUBkL9swzTEDMdIe5ExJChVDSnC79aNA" },
    { name: "clike", integrity: "sha384-7LHwxHIDSHTBleLmgDWZbC/IMJsfYfFVOihKhvsrxYW4j47YQcRwZja4ToFE3bA8" },
    { name: "javascript", integrity: "sha384-D44bgYYKvaiDh4cOGlj1dbSDpSctn2FSUj118HZGmZEShZcO2v//Q5vvhNy206pp" },
    { name: "bash", integrity: "sha384-9WmlN8ABpoFSSHvBGGjhvB3E/D8UkNB9HpLJjBQFC2VSQsM1odiQDv4NbEo+7l15" },
    { name: "json", integrity: "sha384-RhrmFFMb0ZCHImjFMpR/UE3VEtIVTCtNrtKQqXCzqXZNJala02N3UbVhi+qzw3CY" },
  ];
  // Visible .hgs-code__lang labels mapped to Prism language names.
  var PRISM_LABELS = {
    html: "markup",
    javascript: "javascript",
    bash: "bash",
    curl: "bash",
    shell: "bash",
    json: "json",
  };
  var prismState = "idle";
  var prismWaiting = [];
  function hasPrismCore() {
    return !!(window.Prism && typeof window.Prism.highlightElement === "function");
  }
  function loadPrismFile(file, done) {
    if (file.name === "core" ? hasPrismCore() : window.Prism && window.Prism.languages && window.Prism.languages[file.name]) {
      done();
      return;
    }
    if (file.name !== "core" && !hasPrismCore()) {
      done();
      return;
    }
    if (file.name === "core") {
      // Manual mode stops Prism from highlighting the whole ReadMe page on load.
      window.Prism = window.Prism || {};
      window.Prism.manual = true;
    }
    var script = document.createElement("script");
    script.src = PRISM_BASE + file.name + ".min.js";
    script.integrity = file.integrity;
    script.crossOrigin = "anonymous";
    script.async = false;
    script.onload = done;
    script.onerror = done;
    document.head.appendChild(script);
  }
  function ensurePrism(callback) {
    if (prismState === "ready") {
      callback();
      return;
    }
    prismWaiting.push(callback);
    if (prismState === "loading") return;
    prismState = "loading";
    var index = 0;
    function next() {
      if (index >= PRISM_FILES.length) {
        prismState = "ready";
        var queued = prismWaiting;
        prismWaiting = [];
        queued.forEach(function (fn) {
          fn();
        });
        return;
      }
      loadPrismFile(PRISM_FILES[index++], next);
    }
    next();
  }
  function codeLanguage(code) {
    var match = /(?:^|\s)language-(\S+)/.exec(code.className || "");
    if (match) return match[1];
    var panel = code.closest(".hgs-code__panel");
    var label = panel && panel.querySelector(".hgs-code__lang");
    var key = label ? label.textContent.trim().toLowerCase() : "";
    return PRISM_LABELS[key] || null;
  }
  function highlightBlocks() {
    if (!root || !hasPrismCore()) return;
    toArray(root.querySelectorAll(".hgs-code__pre code")).forEach(function (code) {
      if (code.getAttribute("data-hgs-highlighted")) return;
      var lang = codeLanguage(code);
      if (!lang || !window.Prism.languages[lang]) return;
      if (!/(?:^|\s)language-/.test(code.className)) {
        code.className = (code.className ? code.className + " " : "") + "language-" + lang;
      }
      code.setAttribute("data-hgs-highlighted", "true");
      window.Prism.highlightElement(code);
    });
  }
  function highlightCode() {
    var pending = toArray(root.querySelectorAll(".hgs-code__pre code")).some(function (code) {
      return !code.getAttribute("data-hgs-highlighted");
    });
    if (pending) ensurePrism(highlightBlocks);
  }
  /* -------------------------------------------------------------------------
     5. Media play buttons — placeholder for the real player/demo
     ---------------------------------------------------------------------- */

  function onMediaClick(event) {
    var playButton = closestInRoot(event.target, "[data-hgs-video]");
    if (!playButton) return;

    /**
     * Replace this with the real embed (hds-modal + iframe, or an inline
     * <video>). Dispatching an event keeps that swap to a single place.
     */
    playButton.dispatchEvent(
      new CustomEvent("hgs:video-play", {
        bubbles: true,
        detail: { slug: playButton.getAttribute("data-hgs-video") },
      })
    );
  }

  /* -------------------------------------------------------------------------
     6. Footer — cookie preferences and language switch
     ---------------------------------------------------------------------- */

  function onCookiePrefsClick(event) {
    if (!closestInRoot(event.target, "[data-hgs-cookie-prefs]")) return;
    event.preventDefault();
    try {
      window.utag.gdpr.showConsentPreferences();
    } catch (err) {
      /* Consent manager not loaded on this route. */
    }
  }

  function currentLang() {
    return /\/ja(\/|$|\?)/.test(window.location.href) ? "ja" : "en";
  }

  function initLanguageSwitch() {
    var current = currentLang();
    toArray(root.querySelectorAll(".hgs-footer__lang button[data-lang]")).forEach(
      function (button) {
        var lang = button.getAttribute("data-lang");
        button.setAttribute("aria-pressed", lang === current ? "true" : "false");
      }
    );
  }

  function onLanguageClick(event) {
    var button = closestInRoot(event.target, ".hgs-footer__lang button[data-lang]");
    if (!button) return;

    var lang = button.getAttribute("data-lang");
    if (lang === currentLang()) return;
    window.location.assign(
      lang === "ja" ? "https://docs.here.com/ja" : "https://docs.here.com/"
    );
  }

  /* -------------------------------------------------------------------------
     Boot
     ---------------------------------------------------------------------- */

  function isCurrent(node) {
    if (!node || node !== root || !node.isConnected) return false;
    return !entries.length || entries[0].section.isConnected;
  }

  // ReadMe can swap the scroll container between routes, so rebind the listener and observer on every scan.
  function bindScroller(el) {
    if (el !== scroller) {
      if (scroller) scroller.removeEventListener("scroll", onScroll);
      scroller = el;
      if (scroller) scroller.addEventListener("scroll", onScroll, { passive: true });
    }
    if (resizeObserver && scroller) {
      try {
        resizeObserver.observe(scroller);
      } catch (err) {
        /* Observing is best effort. */
      }
    }
  }

  function scan() {
    var next = document.querySelector(ROOT_SELECTOR);
    bindScroller(findScroller(next));
    if (isCurrent(next)) return;

    root = next;
    entries = [];
    activeId = null;
    if (!root) return;

    entries = getTocEntries();
    settling = true;
    observeRoot();
    initTheme();
    initLanguageSwitch();
    addLineNumbers();
    highlightCode();
    syncOnScroll();
  }

  function observeRoot() {
    if (!window.ResizeObserver || !root) return;
    try {
      if (!resizeObserver) resizeObserver = new ResizeObserver(scheduleResync);
      resizeObserver.disconnect();
      resizeObserver.observe(root);
      if (scroller) resizeObserver.observe(scroller);
    } catch (err) {
      /* Without ResizeObserver the load and scroll hooks still apply. */
    }
  }
  var scanScheduled = false;
  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    window.requestAnimationFrame(function () {
      scanScheduled = false;
      scan();
    });
  }

  window.__hereDocShell = { scan: scan };

  // Listeners are attached once and delegated, so they keep working across SPA routes.
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  window.addEventListener("load", scheduleResync);
  // Capture phase, because hds-vertical-navigation stops subListItemSelect before it reaches the document.
  document.addEventListener("subListItemSelect", onSubListItemSelect, true);
  // Capture phase, because the HDS item stops click propagation before it reaches the document.
  document.addEventListener("click", onAnchorClick, true);
  if (window.customElements && window.customElements.whenDefined) {
    window.customElements
      .whenDefined("hds-vertical-navigation-sub-list-item")
      .then(scheduleResync);
  }
  document.addEventListener("click", function (event) {
    onLinkButtonClick(event);
    onThemeToggleClick(event);
    onCopyClick(event);
    onMediaClick(event);
    onCookiePrefsClick(event);
    onLanguageClick(event);
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scan);
  } else {
    scan();
  }

  try {
    new MutationObserver(scheduleScan).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  } catch (err) {
    /* Very old browsers: the shell still binds to the root present at load. */
  }
})();
