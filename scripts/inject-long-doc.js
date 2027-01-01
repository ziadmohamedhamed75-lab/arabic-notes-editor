(async () => {
  const mkImg = (label, w, h, color) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, 80);
    ctx.fillRect(0, h - 80, w, 80);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.min(w, h) / 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111111";
    ctx.font = "bold 60px Cairo, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, h / 2);
    return cv.toDataURL("image/jpeg", 0.92);
  };

  const colors = ["#7c3aed", "#0ea5e9", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4", "#f97316", "#22c55e", "#e11d48"];
  let html = '<h1>تجربة المستند الطويل — تقسيم الشرائح</h1>';
  for (let i = 0; i < 10; i += 1) {
    const d = mkImg("صورة رقم " + (i + 1), 1000, 1414, colors[i]);
    html += `<div class="pdf-block" contenteditable="false"><div class="pdf-img-wrap"><img src="${d}" alt="صفحة ${i + 1} من 10" draggable="false" /></div></div>`;
    html += `<p>كلام تحت الصورة رقم ${i + 1} — لازم يظهر في المكان الصح ومراتبه سليم مع باقي الفقرات اللي حواليه في الملف النهائي بدون أي تداخل أو ضياع.</p>`;
    html += `<p>فقرة إضافية بعد الصورة رقم ${i + 1} عشان نطوّل المحتوى ونضمن إنه يعدي حد الشرائح المتحرك في التصدير المتواصل.</p>`;
  }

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
          setTimeout(res, 3000);
        })
    )
  );
  const rect = c.getBoundingClientRect();
  return JSON.stringify({
    blocks: c.querySelectorAll(".pdf-block").length,
    imgs: imgs.length,
    contentH: Math.round(c.scrollHeight),
    contentW: Math.round(rect.width),
  });
})()
