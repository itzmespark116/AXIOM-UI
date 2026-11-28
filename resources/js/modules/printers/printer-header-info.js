const infoEl = document.getElementById("info");

if (infoEl) {
  // value in JSON -> [extra dot class, label text]
  const config = {
    CONNECTION: {
      none: [null, "CONNECTION"],
      healthy: ["on", "CONNECTED"],
      warn: ["warn", "CONNECTED"],
      disconnected: ["off", "DISCONNECTED"],
    },
    REC: {
      none: [null, "REC"],
      off: [null, "REC"],
      stby: ["warn", "STBY"],
      on: ["active", "REC"],
    },
  };

  // what a click sets: [on value, off value]
  const toggle = {
    CONNECTION: ["healthy", "disconnected"],
    REC: ["on", "off"],
  };

  let states = {};

  const render = () => {
    infoEl.replaceChildren();

    Object.keys(config).forEach((key) => {
      const map = config[key];
      const [extra, label] = map[states[key]] || map.none;

      const button = document.createElement("button");
      button.addEventListener("click", () => {
        const [onValue, offValue] = toggle[key];
        states[key] = states[key] === onValue ? offValue : onValue;
        render();

        // the software listens for this and writes states.json
        if (typeof window.onStateChange === "function") {
          window.onStateChange(key, states[key], { ...states });
        }
      });

      const dot = document.createElement("div");
      dot.className = "dot";
      if (extra) dot.classList.add(extra);

      const span = document.createElement("span");
      span.textContent = label;

      button.append(dot, span);
      infoEl.append(button);
    });
  };

  fetch("resources/data/states.json", { cache: "no-store" })
    .then((res) => res.json())
    .then((data) => {
      states = data.states || {};
      render();
    })
    .catch(() => render());
}
