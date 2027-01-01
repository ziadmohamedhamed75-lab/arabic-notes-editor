/* تجارب منظمة على html2canvas-pro المكشوفة في window.__h2c */
(async () => {
  const h2c = window.__h2c;
  if (typeof h2c !== "function") return "NO __h2c — شغل التصدير الأول";

  /* عناصر اختبار بسيطة على الشاشة */
  const mk = (html, style) => {
    const d = document.createElement("div");
    d.style.cssText =
      (style || "position:fixed;top:0;left:0;width:300px;height:100px;background:#ffffff;z-index:9999;") +
      "font-family:sans-serif;";
    d.innerHTML = html;
    document.body.appendChild(d);
    return d;
  };

  const paintStat = (canvas) => {
    const w = canvas.width, h = canvas.height;
    if (!w || !h) return { w, h, nonWhite: -1, dark: -1 };
    const d = canvas.getContext("2d").getImageData(0, 0, w, h).data;
    let nw = 0, dk = 0;
    for (let i = 0; i < d.length; i += 16) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (r < 245 || g < 245 || b < 245) nw++;
      if (r < 130 && g < 130 && b < 130) dk++;
    }
    return { w, h, nonWhite: nw, dark: dk };
  };

  const out = {};

  /* 1) خلفية حمراء بس — أبسط رندر ممكن */
  try {
    const el = mk("", "position:fixed;top:0;left:0;width:300px;height:100px;background:#ff0000;z-index:9999;");
    const c = await h2c(el);
    out.redBg = JSON.stringify(paintStat(c));
    el.remove();
  } catch (e) { out.redBg = "ERR " + e.message; }

  /* 2) نص لاتيني */
  try {
    const el = mk('<span style="color:#000;font-size:30px">HELLO TEST</span>', "position:fixed;top:120px;left:0;width:300px;height:100px;background:#ffffff;z-index:9999;");
    const c = await h2c(el);
    out.latinText = JSON.stringify(paintStat(c));
    el.remove();
  } catch (e) { out.latinText = "ERR " + e.message; }

  /* 3) نص عربي بنفس خط المحرر */
  try {
    const el = mk('<span style="color:#000;font-size:30px;font-family:Cairo">نص تجريبي يا صاحبي</span>', "position:fixed;top:240px;left:0;width:300px;height:100px;background:#ffffff;z-index:9999;");
    const c = await h2c(el);
    out.arabicText = JSON.stringify(paintStat(c));
    el.remove();
  } catch (e) { out.arabicText = "ERR " + e.message; }

  /* 4) صورة dataURL */
  try {
    const cc = document.createElement("canvas");
    cc.width = 200; cc.height = 100;
    const cx = cc.getContext("2d");
    cx.fillStyle = "#7c3aed"; cx.fillRect(0, 0, 200, 100);
    const el = mk('<img src="' + cc.toDataURL("image/png") + '" width="200" height="100">', "position:fixed;top:360px;left:0;width:300px;height:120px;background:#ffffff;z-index:9999;");
    const c = await h2c(el);
    out.dataUrlImg = JSON.stringify(paintStat(c));
    el.remove();
  } catch (e) { out.dataUrlImg = "ERR " + e.message; }

  /* 5) المحتوى الحي نفسه (.doc-content) */
  try {
    const content = document.querySelector(".doc-content");
    const c = await h2c(content);
    out.liveContent = JSON.stringify(paintStat(c));
  } catch (e) { out.liveContent = "ERR " + e.message; }

  return JSON.stringify(out);
})()
