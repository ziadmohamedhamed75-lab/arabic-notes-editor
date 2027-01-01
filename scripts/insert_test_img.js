(() => {
  const c = document.querySelector(".doc-content");
  const b = document.createElement("div");
  b.className = "img-block";
  b.setAttribute("contenteditable", "false");
  b.setAttribute("data-ts", String(Date.now()));
  const img = document.createElement("img");
  img.src =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120"><rect width="300" height="120" fill="#eef2ff"/><text x="150" y="70" font-size="28" text-anchor="middle" fill="#4338ca">TEST IMG</text></svg>'
    );
  img.draggable = false;
  b.appendChild(img);
  const p = document.createElement("p");
  p.appendChild(document.createElement("br"));
  c.appendChild(b);
  c.appendChild(p);
  return "inserted";
})()
