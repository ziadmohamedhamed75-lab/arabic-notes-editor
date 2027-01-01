/* بناء مستند طويل (يدخل مسار التقطيع) — 14 وحدة صورة+نص، كل وحدة ~850px */
(() => {
  const content = document.querySelector(".doc-content");
  content.innerHTML = "";
  for (let i = 1; i <= 14; i++) {
    const c = document.createElement("canvas");
    c.width = 400; c.height = 560;
    const cx = c.getContext("2d");
    cx.fillStyle = i % 2 ? "#7c3aed" : "#0ea5e9";
    cx.fillRect(0, 0, 400, 560);
    cx.fillStyle = "#ffffff";
    cx.font = "bold 40px sans-serif";
    cx.textAlign = "center";
    cx.fillText("صفحة " + i, 200, 290);
    const url = c.toDataURL("image/png");
    const block = document.createElement("div");
    block.className = "pdf-block";
    block.setAttribute("contenteditable", "false");
    block.innerHTML =
      '<div class="pdf-img-wrap" style="width:520px"><img src="' + url + '" draggable="false"></div>';
    const p = document.createElement("p");
    p.textContent = "الكلام المكتوب تحت الصورة رقم " + i + " — لازم يظهر في الملف النهائي";
    content.appendChild(block);
    content.appendChild(p);
  }
  const h = content.getBoundingClientRect().height;
  return "content height=" + Math.round(h) + "px (sliceH=10000 — لازم يدخل مسار التقطيع)";
})()
