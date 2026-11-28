const brandEl = document.getElementById("brand");

if (brandEl) {
  fetch("resources/data/brand.json")
    .then((res) => res.json())
    .then((data) => {
      const img = document.createElement("img");
      img.src = data.brand.icon;

      const h1 = document.createElement("h1");
      h1.textContent = data.brand["software-name"];

      brandEl.append(img, h1);
    })
    .catch((err) => console.error("Could not load brand data:", err));
}
