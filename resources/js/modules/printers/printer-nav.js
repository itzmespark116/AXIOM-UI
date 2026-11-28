(function () {
  "use strict";

  // Data lives in resources/data/, resolved from this script's own location
  // (resources/js/modules/components/ -> ../../../data/). Falls back to a
  // page-relative path if currentScript is unavailable (e.g. type="module").
  const SCRIPT_SRC = document.currentScript && document.currentScript.src;
  const DATA_DIR = SCRIPT_SRC
    ? new URL("../../../data/", SCRIPT_SRC).href
    : "resources/data/";
  const NAV_URL = DATA_DIR + "nav.json";
  const STATES_URL = DATA_DIR + "states.json";

  const VERSION = "2026-11-24.6";

  // Items with these actions are window controls. They are not printed here;
  // printer-window-controls.js prints and handles them.
  const WINDOW_ACTIONS = new Set([
    "minimize",
    "maximize",
    "fullscreen",
    "restore",
    "close",
  ]);
  const isWindowControl = (item) => WINDOW_ACTIONS.has(item.action);

  let navData = null;
  let navEl = null; // the <nav> element that holds the printed sections
  let states = {};
  let ready = false;
  const elements = new Map(); // item.id -> { el, item }
  const actions = {}; // action name -> function (see registerAction)

  const log = (...a) =>
    window.PrinterNavDebug && window.PrinterNavDebug.log(...a);
  const warn = (...a) =>
    window.PrinterNavDebug && window.PrinterNavDebug.warn(...a);

  const loadJSON = (url) =>
    fetch(url).then((r) => {
      if (!r.ok) throw new Error(url + " -> HTTP " + r.status);
      return r.json();
    });

  // Every class a state can add, so they can be cleared before re-applying
  function stateClasses(item) {
    return ["off", ...(item.onClasses || []), ...(item.offClasses || [])];
  }

  // true  -> on icons  (+ onClasses,  e.g. "healthy")
  // false -> .off class -> off icons (+ offClasses, e.g. "critical")
  function applyState(el, item) {
    if (!item.state) return;
    el.classList.remove(...stateClasses(item));
    if (states[item.state] === false) {
      el.classList.add("off", ...(item.offClasses || []));
    } else {
      el.classList.add(...(item.onClasses || []));
    }
  }

  function buildItem(item) {
    const iconBase = (navData && navData.iconBase) || "";
    const div = document.createElement("button");
    div.className = ["icon", ...(item.classes || [])].join(" ");
    if (item.id) div.dataset.id = item.id;
    if (item.action) {
      div.dataset.action = item.action;
      div.addEventListener("click", () => run(item.action));
    }
    if (item.label)
      div.appendChild(document.createComment(" " + item.label + " "));

    // each key in "icons" is also the <img> class (on, on-hover, off, off-hover)
    for (const [cls, file] of Object.entries(item.icons || {})) {
      const img = document.createElement("img");
      img.src = iconBase + file;
      img.className = cls;
      div.appendChild(img);
    }

    applyState(div, item);
    elements.set(item.id || item, { el: div, item });
    return div;
  }

  function buildSections() {
    const result = [];
    navData.sections.forEach((section, index) => {
      const items = section.items.filter((item) => !isWindowControl(item));
      if (items.length === 0) return;
      const sec = document.createElement("div");
      sec.className = section.class;
      sec.dataset.sectionIndex = index; // lets other modules find their place
      if (section.label)
        sec.appendChild(document.createComment(" " + section.label + " "));
      for (const item of items) sec.appendChild(buildItem(item));
      result.push(sec);
    });
    return result;
  }

  // Prints only if an element with id="nav" exists.
  // <nav id="nav"> is filled directly; any other element gets a <nav> inside it.
  function print() {
    const target = document.getElementById("nav");
    if (!target) return;
    elements.clear();
    target.replaceChildren();
    if (target.tagName === "NAV") {
      navEl = target;
    } else {
      navEl = document.createElement("nav");
      target.appendChild(navEl);
    }
    navEl.append(...buildSections());
  }

  // Run one action. Never throws.
  function run(name) {
    const fn = actions[name];
    if (!fn) return warn("unknown action '" + name + "'");
    log("click", name, { ...states });
    try {
      return Promise.resolve(fn()).catch((err) =>
        warn("action '" + name + "' failed", err),
      );
    } catch (err) {
      warn("action '" + name + "' failed", err);
    }
  }

  function setState(key, value) {
    states[key] = value;
    for (const { el, item } of elements.values()) {
      if (item.state === key) applyState(el, item);
    }
  }

  async function init() {
    if (!document.getElementById("nav")) return;
    const [navJSON, statesJSON] = await Promise.all([
      loadJSON(NAV_URL),
      loadJSON(STATES_URL),
    ]);
    navData = navJSON.nav;
    states = statesJSON.states;
    ready = false;
    print();
    ready = true;
    log("printer-nav loaded", VERSION);
    // Other modules (e.g. printer-window-controls.js) hook in here.
    document.dispatchEvent(new CustomEvent("printer-nav:ready"));
  }

  // setState toggles classes in place, so the CSS transitions still animate.
  window.PrinterNav = {
    setState,
    getStates: () => ({ ...states }),
    registerAction(name, fn) {
      actions[name] = fn;
    },
    isWindowControl,
    buildItem, // builds a button and registers it so setState updates it
    getNav: () => navData,
    getRoot: () => navEl,
    isReady: () => ready,
    reload: init,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
