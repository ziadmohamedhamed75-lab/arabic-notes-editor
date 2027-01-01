(async () => {
  const mkImg = (label, w, h, color) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, 70);
    ctx.fillRect(0, h - 70, w, 70);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.min(w, h) / 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111111";
    ctx.font = "bold 44px Cairo, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, h / 2);
    return cv.toDataURL("image/jpeg", 0.92);
  };

  const d1 = mkImg("صفحة PDF رقم ١", 1000, 1414, "#7c3aed");
  const d2 = mkImg("صفحة PDF رقم ٢", 1000, 1414, "#0ea5e9");
  const d3 = mkImg("صفحة PDF رقم ٣", 1000, 1414, "#f59e0b");

  const wrap = (src, n, total) =>
    `<div class="pdf-img-wrap"><img src="${src}" alt="صفحة ${n} من ${total}" draggable="false" /></div>`;

  const html = `
<h1>عنوان تجربة التصدير</h1>
<p>دي فقرة افتتاحية طويلة عشان نختبر التنسيق العربي في الملف النهائي، لازم الكلام يطلع منفصل فقرات واضحة زي ما هو في المحرر بالظبط من غير ما يدخل في بعضه ولا تختفي صور من الملف النهائي المُنزّل على الجهاز.</p>
<div class="pdf-block" contenteditable="false">${wrap(d1, 1, 3)}</div>
<p>ده كلام مكتوب **تحت الصورة الأولى** — لازم يظهر في الملف المنزّل.</p>
<p>ودي فقرة تانية جاية بين الصورتين، لازم تفضل في مكانها الصح بعد الصورة الأولى وقبل الصورة التانية بالظبط زي الترتيب في المحرر.</p>
<div class="pdf-block" contenteditable="false"><div class="pdf-row" contenteditable="false">${wrap(d2, 2, 3)}${wrap(d3, 3, 3)}</div></div>
<p>وكلام تحت الصورة التانية والتالتة — لازم يظهر كمان في الملف.</p>
<h2>الخاتمة</h2>
<p>الفقرة الأخيرة من المستند، لو الكلام ده ظهر بعد الصور يبقى الترتيب سليم والتصدير مظبوط.</p>
`;

  const c = document.querySelector(".doc-content");
  c.innerHTML = html;
  // حرّك الكاريت عشان أي منطق save يشوف المحتوى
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
  return JSON.stringify({
    blocks: c.querySelectorAll(".pdf-block").length,
    imgs: imgs.length,
    ps: c.querySelectorAll("p").length,
  });
})()
