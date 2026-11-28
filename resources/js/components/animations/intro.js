document.addEventListener("DOMContentLoaded", () => {
  const intro = document.querySelector(".intro");
  const iframe = document.querySelector("main");

  if (!intro || !iframe) return;

  const root = getComputedStyle(document.documentElement);
  const value = root.getPropertyValue("--intro-dur").trim();

  const duration = parseFloat(value) * (value.endsWith("ms") ? 1 : 1000);

  intro.classList.add("active");
  iframe.classList.remove("active");

  setTimeout(() => {
    intro.classList.remove("active");
    iframe.classList.add("active");
  }, duration);
});
