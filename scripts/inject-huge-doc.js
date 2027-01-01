(async () => {
  const mkImg = (label, w, h, color) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, 90);
    ctx.fillRect(0, h - 90, w, 90);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.min(w, h) / 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111111";
    ctx.font = "bold 64px Cairo, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, h / 2);
    return cv.toDataURL("image/jpeg", 0.92);
  };

  const colors = ["#7c3aed", "#0ea5e9", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4", "#f97316", "#22c55e", "#e11d48", "#a855f7", "#0284c7", "#d97706", "#059669", "#dc2626", "#9333ea", "#0891b2", "#ea580c", "#16a34a", "#be123c", "#0d9488"];
  let html = '<h1>تجربة تجاوز حد الـ PDF — 21 صورة وكلام كتير</h1>';
  html += '<p>دي الفقرة الافتتاحية في أول المستند، لازم تظهر أول حاجة في أول صفحة من الملف النهائي.</p>';
  for (let i = 0; i < 21; i += 1) {
    const d = mkImg("صورة رقم " + (i + 1), 1000, 1414, colors[i]);
    html += `<div class="pdf-block" contenteditable="false"><div class="pdf-img-wrap"><img src="${d}" alt="صفحة ${i + 1} من 21" draggable="false" /></div></div>`;
    html += `<p>كلام تحت الصورة رقم ${i + 1} — علامة مرجعية للتأكد من الترتيب والاكتمال في الملف النهائي.</p>`;
  }
  html += '<h2>الخاتمة النهائية بعد كل الصور</h2>';
  html += '<p>لو الكلام ده ظهر في آخر صفحة من الملف يبقى مفيش أي محتوى اتضيع من الآخر خالص والتصدير سليم مية مية.</p>';

  const c = document.querySelector(".doc-content");
  c.innerHTML = html;
  c.dispatchEvent(new InputEvent("input", { bubbles: true }));
  const imgs = c.querySelectorAll("img");
  await Promise.all(
    Array.from(imgs).map(
      (im) =>
        new Promise((res) => {
          if (im.complete) return res();
          im.onload = () => res();
          im.onerror = () => res();
          setTimeout(res, 4000);
        })
    )
  );
  await new Promise((r) => setTimeout(r, 300));
  return JSON.stringify({
    blocks: c.querySelectorAll(".pdf-block").length,
    imgs: imgs.length,
    contentH: Math.round(c.scrollHeight),
    contentW: Math.round(c.getBoundingClientRect().width),
    expectedPdfMm: Math.round((c.scrollHeight * 210) / c.getBoundingClientRect().width),
  });
})()
