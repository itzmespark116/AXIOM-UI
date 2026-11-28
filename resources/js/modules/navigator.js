/* ------------------------------------------------------------ */
/* Navigation */
/* ------------------------------------------------------------ */

const Navigation = {
  frame: document.getElementById("page-frame"),

  routes: {
    info: "vehicle-info.html",
    "live-data": "livedata.html",
    dtc: "diagnostics.html",
    help: "help.html",
    obd: "connection.html",
    settings: "settings.html",
    license: "settings-license.html",
    account: "settings-account.html",
  },

  ignored: ["minimize", "restore", "maximize", "fullscreen", "close"],

  get isBase() {
    return window.location.pathname.endsWith("/base.html");
  },

  init() {
    const params = new URLSearchParams(window.location.search);
    const page = params.get("page");

    if (this.isBase && page) {
      this.navigate(page);
    }

    document.addEventListener("click", (event) => {
      const element = event.target.closest("[data-id]");
      if (!element) return;

      const id = element.getAttribute("data-id");
      if (!id || this.ignored.includes(id)) return;

      if (id === "home") {
        window.location.href = "index.html";
        return;
      }

      if (id === "back") {
        if (this.isBase && this.frame) {
          this.frame.contentWindow.history.back();
        } else {
          history.back();
        }
        return;
      }

      if (id === "refresh") {
        if (this.isBase && this.frame) {
          this.frame.contentWindow.location.reload();
        } else {
          location.reload();
        }
        return;
      }

      const page = this.routes[id] || id;

      if (this.isBase) {
        this.navigate(page);
      } else {
        window.location.href = `base.html?page=${encodeURIComponent(page)}`;
      }
    });
  },

  navigate(page) {
    if (!this.frame) return;

    this.frame.src = page;
  },
};

Navigation.init();
