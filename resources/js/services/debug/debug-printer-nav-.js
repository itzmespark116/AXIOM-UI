// Optional debugging for printer-nav.js ─ no devtools needed.
// Load it only when you need it:
//   <script src="resources/js/modules/components/printer-nav-debug.js"></script>
// printer-nav.js works without it (its log/warn calls simply do nothing).
//
// Where the log goes:
//   ─ an on-screen panel: click the small "LOG" button (bottom-right) or press Ctrl+Shift+L
//     (panel buttons: Copy, Save .log file, Clear, Close)
//   ─ localStorage, so the log survives a restart or a crash (last 500 lines)
//   ─ optionally your own sink, e.g. PrinterNavDebug.setSink((line) => /* write it somewhere */)
//
// Console helpers (if you do have a console):
//   PrinterNavDebug.show() / hide() / save() / clear() / text()
//   PrinterNavDebug.enable() / disable()   verbose logging on/off (warnings always log)
//   PrinterNavDebug.capabilities()         which methods this OnFramer build has
//   PrinterNavDebug.dump()                 write current nav states + capabilities to the log
(function () {
  "use strict";

  const STORE_KEY = "printernav.debuglog";
  const MAX_LINES = 500;
  const KNOWN = [
    "minimize",
    "maximize",
    "unmaximize",
    "restore",
    "fullscreen",
    "exitFullscreen",
    "close",
    "isFullscreen",
    "isMaximized",
    "getState",
  ];

  let enabled = true; // loading this script is the opt-in
  let sink = null;
  let lines = [];
  let panel = null;
  let pre = null;

  // ──── storage ──────────────────────────────────────────────────────
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "[]");
    if (Array.isArray(saved)) lines = saved;
  } catch (e) {
    lines = [];
  }
  const persist = () => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(lines));
    } catch (e) {
      /* storage unavailable: the on-screen log still works */
    }
  };

  // ──── recording ────────────────────────────────────────────────────
  const stamp = () => new Date().toISOString().slice(11, 23); // HH:MM:SS.mmm
  const safeJSON = (v) => {
    try {
      return JSON.stringify(v);
    } catch (e) {
      return String(v);
    }
  };
  const fmt = (a) =>
    typeof a === "string"
      ? a
      : a instanceof Error
        ? a.stack || a.message
        : safeJSON(a);

  function record(level, args) {
    const line =
      stamp() + " " + level.padEnd(5) + " " + args.map(fmt).join(" ");
    lines.push(line);
    if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
    persist();
    refresh();
    if (sink) {
      try {
        sink(line);
      } catch (e) {
        /* a broken sink must never break the app */
      }
    }
  }

  // ──── OnFramer capabilities ───────────────────────────────────────
  function capabilities() {
    const f = typeof OnFramer !== "undefined" ? OnFramer : window.OnFramer;
    const all = [];
    if (f) for (const k in f) all.push(k + ":" + typeof f[k]);
    const source = window.OnFramer
      ? "window.OnFramer"
      : f
        ? "global binding (not a window property)"
        : "none";
    const report = { present: !!f, source, all };
    for (const n of KNOWN) report[n] = f ? typeof f[n] : "n/a";
    return report;
  }

  // Argument count and source of the OnFramer methods that matter, so the log
  // shows how this build really works (setPosition, monitorInfo, ...).
  const SOURCE_OF = [
    "setPosition",
    "monitorInfo",
    "maximize",
    "restore",
    "fullscreen",
    "exitFullscreen",
    "minimize",
    "isMinimized",
  ];
  function sources() {
    const f = typeof OnFramer !== "undefined" ? OnFramer : window.OnFramer;
    const out = {};
    if (!f) return out;
    for (const n of SOURCE_OF) {
      if (typeof f[n] !== "function") continue;
      let src;
      try {
        src = Function.prototype.toString.call(f[n]);
      } catch (e) {
        src = "?";
      }
      out[n] = {
        args: f[n].length,
        src: src.replace(/\s+/g, " ").slice(0, 600),
      };
    }
    return out;
  }

  // ──── actions on the log ──────────────────────────────────────────
  const text = () => lines.join("\n") + "\n";

  function save() {
    const name =
      "printer-nav-" +
      new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) +
      ".log";
    const url = URL.createObjectURL(new Blob([text()], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    record("INFO", [
      "saved log as",
      name,
      "(if nothing downloaded, use Copy instead)",
    ]);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text();
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    record("INFO", ["log copied to clipboard"]);
  }

  function clear() {
    lines = [];
    persist();
    refresh();
  }

  // ──── on-screen panel ─────────────────────────────────────────────
  function refresh() {
    if (!pre) return;
    pre.textContent = text();
    pre.scrollTop = pre.scrollHeight;
  }

  function el(tag, css, label, onclick) {
    const e = document.createElement(tag);
    e.style.cssText = css;
    if (label) e.textContent = label;
    if (onclick) e.addEventListener("click", onclick);
    return e;
  }

  function buildUI() {
    if (panel || !document.body) return;
    const btnCss =
      "font:12px monospace;padding:3px 8px;margin-right:6px;cursor:pointer;" +
      "background:#222;color:#ddd;border:1px solid #555;border-radius:4px;";

    panel = el(
      "div",
      "position:fixed;left:0;right:0;bottom:0;height:40%;z-index:2147483646;display:none;" +
        "flex-direction:column;background:rgba(10,10,10,.94);color:#cfc;" +
        "font:12px/1.4 monospace;border-top:1px solid #555;",
    );
    const bar = el(
      "div",
      "padding:6px;border-bottom:1px solid #444;flex:none;",
    );
    bar.append(
      el("button", btnCss, "Copy", copy),
      el("button", btnCss, "Save .log", save),
      el("button", btnCss, "Clear", clear),
      el("button", btnCss, "Close", () => toggle(false)),
    );
    pre = el(
      "pre",
      "margin:0;padding:8px;overflow:auto;flex:1;white-space:pre-wrap;user-select:text;",
    );
    panel.append(bar, pre);

    const toggleBtn = el(
      "button",
      "position:fixed;right:8px;bottom:8px;z-index:2147483647;" +
        btnCss +
        "margin:0;opacity:.7;",
      "LOG",
      () => toggle(),
    );
    document.body.append(panel, toggleBtn);
    refresh();
  }

  function toggle(force) {
    buildUI();
    if (!panel) return;
    const show = force === undefined ? panel.style.display === "none" : force;
    panel.style.display = show ? "flex" : "none";
    if (show) refresh();
  }

  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && (e.key === "L" || e.key === "l")) toggle();
  });

  // Catch failures from anywhere, including OnFramer itself.
  window.addEventListener("error", (e) =>
    record("ERROR", [e.message, (e.filename || "") + ":" + (e.lineno || 0)]),
  );
  window.addEventListener("unhandledrejection", (e) =>
    record("ERROR", ["unhandled rejection:", e.reason]),
  );

  // ──── public API ───────────────────────────────────────────────────
  window.PrinterNavDebug = {
    log(...args) {
      if (enabled) record("LOG", args);
    },
    warn(...args) {
      record("WARN", args);
    },
    enable() {
      enabled = true;
    },
    disable() {
      enabled = false;
    },
    capabilities,
    sources,
    dump() {
      const nav = window.PrinterNav;
      record("INFO", [
        "states",
        nav ? nav.getStates() : "PrinterNav not loaded",
      ]);
      record("INFO", ["OnFramer", capabilities()]);
      record("INFO", ["OnFramer sources", sources()]);
    },
    show: () => toggle(true),
    hide: () => toggle(false),
    save,
    clear,
    text,
    setSink(fn) {
      sink = typeof fn === "function" ? fn : null;
    },
  };

  // ──── startup ──────────────────────────────────────────────────────
  if (lines.length) lines.push("----- new session -----");
  record("INFO", ["debug started", location.href]);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", buildUI);
  } else {
    buildUI();
  }
  // OnFramer may attach late, so record what it offers once everything has loaded.
  window.addEventListener("load", () => {
    record("INFO", ["OnFramer", capabilities()]);
    record("INFO", ["OnFramer sources", sources()]);
  });
})();
