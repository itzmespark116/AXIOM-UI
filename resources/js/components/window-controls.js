(function () {
  "use strict";

  // Window controls for printer-nav. Prints the icon buttons directly into its own element:
  //   <div id="window-controls">      -> minimize, maximize/restore, close
  //   <div id="window-controls-all">  -> fullscreen | minimize | maximize | close
  // Needs printer-nav.js on the same page. Load order does not matter.

  const VERSION = "2026-11-24.9";

  // Actions printed into #window-controls. Fullscreen is left out. Maximize is the
  // maximize/restore toggle (its icon follows the "maximized" state), so a separate
  // "restore" item is only printed when nav.json has no "maximize" item.
  const BASIC_ACTIONS = ["minimize", "maximize", "restore", "close"];

  // Fixed order for #window-controls-all. The "maximize" slot falls back to "restore"
  // when nav.json has no "maximize" item.
  const ALL_ORDER = ["fullscreen", "minimize", "maximize", "close"];

  // OnFramer is looked up at call time, so it can load late or be absent.
  // Window actions read the real window state where OnFramer can report it,
  // wait for transitions to settle, and verify that the call took effect.
  const log = (...a) =>
    window.PrinterNavDebug && window.PrinterNavDebug.log(...a);
  const warn = (...a) =>
    window.PrinterNavDebug && window.PrinterNavDebug.warn(...a);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const SETTLE_MS = 250; // time for a window transition to finish (when readable)
  const GAP_MS = 120; // short gap between two commands that must not overlap

  const nav = () => window.PrinterNav;
  const setState = (key, value) => nav() && nav().setState(key, value);
  const getStates = () => (nav() ? nav().getStates() : {});

  // Original markup used a bare `OnFramer`. If it is a top-level const/let it is NOT a
  // property of window, so look up the bare name first.
  const getFramer = () =>
    typeof OnFramer !== "undefined" ? OnFramer : window.OnFramer;

  const CALL_TIMEOUT_MS = 1500;
  const hang = (ms) => new Promise((r) => setTimeout(() => r(undefined), ms));

  // Invoke an OnFramer method. The method is called synchronously (inside the click),
  // and a call that never answers can't block anything for longer than the timeout.
  async function call(name, ...args) {
    return Promise.race([
      Promise.resolve(getFramer()[name](...args)),
      hang(CALL_TIMEOUT_MS),
    ]);
  }

  const framer = (method) => {
    const f = getFramer();
    return f && typeof f[method] === "function" ? f : null;
  };

  // First name that is a function (called) or a boolean (read); undefined if none.
  async function probe(...names) {
    const f = getFramer();
    if (!f) return undefined;
    for (const n of names) {
      const v = f[n];
      if (typeof v === "function") {
        try {
          return await Promise.race([
            Promise.resolve(v.call(f)),
            hang(CALL_TIMEOUT_MS),
          ]);
        } catch (err) {
          log(n + "() threw", err);
        }
      } else if (typeof v === "boolean") {
        return v;
      }
    }
    return undefined;
  }

  // ──── Window state ────────────────────────────────────────────────────
  // OnFramer can't report the window state here (it only takes commands), so the real
  // state is read from the window size: fullscreen covers the whole screen, maximized
  // covers the work area (screen minus taskbar). When the two sizes are equal (no taskbar)
  // they can't be told apart, and the script tracks the state itself instead.
  const near = (a, b, tol = 3) => Math.abs(a - b) <= tol;

  function geo() {
    const s = window.screen;
    if (!s || !window.innerWidth) return null;
    return {
      iw: window.innerWidth,
      ih: window.innerHeight,
      sw: s.width,
      sh: s.height,
      aw: s.availWidth,
      ah: s.availHeight,
      ax: s.availLeft || 0,
      ay: s.availTop || 0,
      dpr: window.devicePixelRatio || 1,
    };
  }

  function geoState() {
    const g = geo();
    if (!g || (near(g.sw, g.aw) && near(g.sh, g.ah))) return {};
    const fullscreen = near(g.iw, g.sw) && near(g.ih, g.sh);
    const maximized = !fullscreen && near(g.iw, g.aw) && near(g.ih, g.ah);
    return { fullscreen, maximized };
  }

  const hasProbes = () => {
    const f = getFramer();
    return (
      !!f &&
      [
        "getState",
        "getWindowState",
        "isFullscreen",
        "isFullScreen",
        "isMaximized",
      ].some((n) => typeof f[n] === "function" || typeof f[n] === "boolean")
    );
  };
  const canVerify = () => hasProbes() || geoState().fullscreen !== undefined;

  // Wait until the window size stops changing (a transition has finished).
  async function settleGeometry(max = 900) {
    const t0 = Date.now();
    let last = "";
    await wait(80);
    while (Date.now() - t0 < max) {
      const g = geo();
      const key = g ? g.iw + "x" + g.ih : "";
      if (key === last) return;
      last = key;
      await wait(80);
    }
  }

  // Pause after a command: wait for the result when it can be read back, else a short gap.
  async function pause(ms = SETTLE_MS) {
    if (hasProbes()) await wait(ms);
    else if (geoState().fullscreen !== undefined) await settleGeometry();
    else await wait(GAP_MS);
  }

  // { fullscreen, maximized } ─ each undefined when it can't be told.
  async function readWindow() {
    let fs;
    let mx;
    const st = await probe("getState", "getWindowState");
    if (typeof st === "string") {
      const s = st.toLowerCase();
      fs = s.includes("full");
      mx = s.includes("max");
    } else {
      fs = await probe("isFullscreen", "isFullScreen");
      mx = await probe("isMaximized");
    }
    const g = geoState();
    return {
      fullscreen: fs !== undefined ? !!fs : g.fullscreen,
      maximized: mx !== undefined ? !!mx : g.maximized,
    };
  }

  // Where nothing can be read, fall back to the last state we recorded.
  const isFs = (w) =>
    w.fullscreen !== undefined ? w.fullscreen : getStates().windowed === false;
  const isMax = (w) =>
    w.maximized !== undefined ? w.maximized : getStates().maximized === true;

  // Pull the real state into the nav states (icons update through setState).
  async function syncState(quiet) {
    const w = await readWindow();
    if (!quiet || w.fullscreen !== undefined || w.maximized !== undefined) {
      const g = geo();
      log(
        "sync",
        w,
        g && {
          inner: g.iw + "x" + g.ih,
          screen: g.sw + "x" + g.sh,
          avail: g.aw + "x" + g.ah,
          dpr: g.dpr,
        },
      );
    }
    if (w.fullscreen !== undefined) setState("windowed", !w.fullscreen);
    if (w.maximized !== undefined) setState("maximized", w.maximized);
    return w;
  }

  // OnFramer.fullscreen() is the one toggle for both directions. The state flips first
  // (optimistic) so it can never go stale between actions.
  async function leaveFullscreen() {
    setState("windowed", true);
    if (framer("fullscreen")) await call("fullscreen");
    else if (document.fullscreenElement) await document.exitFullscreen();
    if (canVerify()) await pause();
    else await wait(GAP_MS);
  }

  // Resize and move the window to x, y, w, h (CSS pixels).
  // Tries OnFramer.setPosition first, then window.resizeTo / moveTo.
  async function place(x, y, w, h) {
    const g0 = geo();
    const reached = () => {
      const g = geo();
      return !!g && near(g.iw, w, 24) && near(g.ih, h, 24);
    };

    const f = getFramer();
    if (f && typeof f.setPosition === "function") {
      const arity = f.setPosition.length;
      const tryFramer = async (k) => {
        const [X, Y, W, H] = [x, y, w, h].map((v) => Math.round(v * k));
        const args =
          arity === 1
            ? [{ x: X, y: Y, width: W, height: H, w: W, h: H }]
            : arity === 2
              ? [X, Y]
              : [X, Y, W, H];
        log("setPosition", { arity, args, scale: k });
        await call("setPosition", ...args);
        await settleGeometry();
      };
      await tryFramer(1);
      if (reached()) return true;
      // Size changed but is wrong: the host may expect device pixels, so retry scaled once.
      const g1 = geo();
      const changed = g0 && g1 && (g1.iw !== g0.iw || g1.ih !== g0.ih);
      if (changed && g1.dpr !== 1) {
        await tryFramer(g1.dpr);
        if (reached()) return true;
      }
    }

    if (typeof window.resizeTo === "function") {
      log("resizeTo/moveTo", { w, h, x, y });
      try {
        window.resizeTo(w, h);
        window.moveTo(x, y);
      } catch (err) {
        log("resizeTo threw", err);
      }
      await settleGeometry();
      if (reached()) return true;
    }
    return false;
  }

  // Leave the maximized state and land on a centered window, restoreScale of the
  // display (nav.json: window.restoreScale, default 0.8).
  async function restoreCentered() {
    const g = geo();
    const cfg = (nav() && nav().getNav() && nav().getNav().window) || {};
    const scale = Math.min(1, Math.max(0.3, Number(cfg.restoreScale) || 0.8));
    setState("maximized", false);

    const back = ["unmaximize", "restore"].find((n) => framer(n));
    if (back) {
      await call(back);
      await pause();
    }
    if (!g) return warn("restore: no screen size available");

    const w = Math.round(g.aw * scale);
    const h = Math.round(g.ah * scale);
    const x = g.ax + Math.round((g.aw - w) / 2);
    const y = g.ay + Math.round((g.ah - h) / 2);
    log("restore target", { w, h, x, y, scale, dpr: g.dpr });
    if (await place(x, y, w, h)) return;

    // Better maximized than left half moved at an odd size.
    warn(
      "could not resize the window to",
      { w, h, x, y },
      "(see the OnFramer sources in the log)",
    );
    setState("maximized", true);
    await call("maximize");
    await pause();
  }

  const actions = {
    async minimize() {
      const f = framer("minimize");
      if (!f) return warn("minimize needs OnFramer");
      await call("minimize");
    },

    async maximize() {
      const f = framer("maximize");
      if (!f) return warn("maximize needs OnFramer");

      let w = await readWindow();
      if (isFs(w)) {
        // A fullscreen window usually ignores maximize, so leave fullscreen first.
        await leaveFullscreen();
        w = await readWindow();
      }
      const wasMax = isMax(w);
      log("maximize", { wasMax });

      if (wasMax) {
        await restoreCentered();
        return;
      }
      setState("maximized", true);
      await call("maximize");
      await pause();
      if (canVerify()) await syncState();
    },

    async fullscreen() {
      const f = framer("fullscreen");
      if (!f) {
        // Browser fallback; "fullscreenchange" updates the state.
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
        return;
      }

      const wasFs = isFs(await readWindow());
      const g0 = geo();
      log("fullscreen", { wasFs });
      setState("windowed", wasFs); // after the toggle it is fullscreen exactly when it wasn't
      await call("fullscreen");
      if (!canVerify()) return await wait(GAP_MS);

      await pause();
      const after = await syncState();
      const g1 = geo();
      const nothingHappened = g0 && g1 && g0.iw === g1.iw && g0.ih === g1.ih;
      if (after.fullscreen !== wasFs || !nothingHappened) return;

      // The window did not move at all. Retry once, but only when nothing happened,
      // because fullscreen() is a toggle and a second call would undo a success.
      warn("fullscreen did not change the window");
      if (wasFs && framer("exitFullscreen")) {
        await call("exitFullscreen");
      } else if (!wasFs && framer("restore")) {
        // A maximized window often rejects fullscreen: restore it first, then retry.
        setState("maximized", false);
        await call("restore");
        await pause();
        await call("fullscreen");
      } else {
        return;
      }
      await pause();
      await syncState();
    },

    async restore() {
      log("restore");
      if (isFs(await readWindow())) await leaveFullscreen();
      await restoreCentered();
    },

    async close() {
      const f = framer("close");
      if (f) await call("close");
      else window.close();
    },
  };

  // Run one action. Never rejects.
  function exec(name) {
    let result;
    try {
      result = actions[name](); // called synchronously, like the original onclick
    } catch (err) {
      warn("action '" + name + "' failed", err);
      return Promise.resolve();
    }
    return Promise.resolve(result).catch((err) =>
      warn("action '" + name + "' failed", err),
    );
  }

  // Clicks are never dropped. Minimize and close fire immediately. Window state
  // actions run strictly one after another, so rapid clicks stay in order and each
  // one sees the state the previous one left behind.
  let tail = null;
  let active = 0;
  function run(name) {
    if (name === "close" || name === "minimize") return exec(name);

    active++;
    const mine = (tail = tail ? tail.then(() => exec(name)) : exec(name));
    mine.finally(() => {
      active--;
      if (tail === mine) tail = null;
    });
    return mine;
  }

  // ──── Printing ────────────────────────────────────────────────────────
  // #window-controls      minimize, maximize (or restore if there is no maximize), close,
  //                       in the order of nav.json
  // #window-controls-all  fullscreen | minimize | maximize | close
  function pickBasic(items) {
    const hasMaximize = items.some((i) => i.action === "maximize");
    return items.filter(
      (i) =>
        BASIC_ACTIONS.includes(i.action) &&
        !(i.action === "restore" && hasMaximize),
    );
  }

  function pickAll(items) {
    const byAction = (a) => items.find((i) => i.action === a);
    return ALL_ORDER.map((a) =>
      a === "maximize"
        ? byAction("maximize") || byAction("restore")
        : byAction(a),
    ).filter(Boolean);
  }

  // A percentage margin is relative to the parent's width, so "50% of its own width"
  // has to be measured. The margin follows the element whenever its width changes
  // (icons loading, state changes).
  const observers = [];
  function halfWidthMarginRight(el) {
    const apply = () => {
      el.style.marginRight = el.offsetWidth * 0.5 + "px";
    };
    apply();
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(apply);
      ro.observe(el);
      observers.push(ro);
    } else {
      el.querySelectorAll("img").forEach((img) =>
        img.addEventListener("load", apply),
      );
    }
  }

  // Prints the icon buttons directly into the target: no <nav>, no section wrappers.
  function printInto(target, all) {
    const P = nav();
    const data = P.getNav();

    const items = data.sections.flatMap((section) =>
      section.items.filter(P.isWindowControl),
    );
    const picked = all ? pickAll(items) : pickBasic(items);

    observers.splice(0).forEach((ro) => ro.disconnect());
    const buttons = picked.map((item) => P.buildItem(item));
    target.replaceChildren(...buttons);

    if (all) {
      const fs = buttons.find((b) => b.dataset.action === "fullscreen");
      if (fs) halfWidthMarginRight(fs);
    }
  }

  function mount() {
    const P = nav();
    if (!P || !P.isReady() || !P.getNav()) return false;

    const basic = document.getElementById("window-controls");
    const all = document.getElementById("window-controls-all");
    if (!basic && !all) return false; // nothing to print into

    if (basic) printInto(basic, false);
    if (all) printInto(all, true);

    log(
      "printer-window-controls loaded",
      VERSION,
      "| OnFramer:",
      getFramer() ? "found" : "NOT found",
    );
    syncState().catch((err) => log("initial sync failed", err));
    return true;
  }

  let registered = false;
  function onReady() {
    const P = nav();
    if (!P) return;
    if (!registered) {
      registered = true;
      for (const name of Object.keys(actions)) {
        P.registerAction(name, () => run(name));
      }
      P.sync = syncState;
    }
    mount();
  }

  // Keep icons right when the window changes without a click
  // (title bar double click, F11, Esc, snapping, resize).
  let syncTimer;
  const scheduleSync = () => {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => !active && registered && syncState(true), 200);
  };
  window.addEventListener("resize", scheduleSync);
  window.addEventListener("focus", scheduleSync);
  document.addEventListener("fullscreenchange", () => {
    if (!framer("fullscreen"))
      setState("windowed", !document.fullscreenElement);
  });

  // printer-nav.js fires this after every print (including PrinterNav.reload()).
  document.addEventListener("printer-nav:ready", onReady);
  // If printer-nav.js already finished before this script loaded:
  if (nav() && nav().isReady()) onReady();
})();
