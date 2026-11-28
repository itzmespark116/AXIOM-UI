fetch("resources/data/brand.json")
  .then((response) => response.json())
  .then((brand) => {
    document.getElementById("hero").innerHTML = `
                <img src="${brand.brand.icon}">
                <div class="text">
                    <h1>${brand.brand["software-name"]}</h1>
                    <h3><i>${brand.brand.author}</i></h3>
                </div>
        `;
  });
