/* تشخيص عميق لـhtml2canvas-pro: تجارب متعددة لمعرفة إيه اللي بيرندر وماشي */
(async () => {
  try {
    const mod = await import(
      "http://localhost:3000/_next/static/chunks/node_modules_html2canvas-pro_dist_html2canvas-pro_esm_b15a70c4.js"
    );
    const h2c = mod.default;
    if (!h2c) return "NO DEFAULT EXPORT";

    const content = document.querySelector(".doc-content");
    const results = {};

    /* تجربة 1: المحتوى الحي على الشاشة مباشرة — بدون أي خيارات */
    try {
      const c1 = await h2c(content);
      results.livePlain = countDark(c1) + " dark / " + c1.width + "x" + c1.height;
    } catch (e) {
      results.livePlain = "ERR: " + e.message;
    }

    /* تجربة 2: النسخة في المرحلة خارج الشاشة — بدون خيارات */
    try {
      const W = Math.max(320, Math.round(content.getBoundingClientRect().width));
      const stage = document.createElement("div");
      stage.style.cssText = "position:fixed;top:0;left:-99999px;margin:0;padding:0;background:#ffffff;";
      const mover = document.createElement("div");
      mover.style.cssText = "width:" + W + "px;background:#ffffff;";
      const clone = content.cloneNode(true);
      mover.appendChild(clone);
      stage.appendChild(mover);
      document.body.appendChild(stage);
      await Promise.all(Array.from(clone.querySelectorAll("img")).map((im) =>
        new Promise((res) => {
          if (im.complete) res(null);
          else { im.onload = () => res(null); im.onerror = () => res(null); }
        })
      ));
      await document.fonts.ready;
      const c2 = await h2c(clone);
      results.clonePlain = countDark(c2) + " dark / " + c2.width + "x" + c2.height;
      results.cloneDims = "clone " + clone.getBoundingClientRect().width + "x" + clone.getBoundingClientRect().height +
        " | live " + content.getBoundingClientRect().width + "x" + content.getBoundingClientRect().height;
      stage.remove();
    } catch (e) {
      results.clonePlain = "ERR: " + e.message;
    }

    return JSON.stringify(results);

    function countDark(canvas) {
      const w = canvas.width, h = canvas.height;
      if (!w || !h) return "empty";
      const d = canvas.getContext("2d").getImageData(0, 0, w, h).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 16) {
        if (d[i] < 200 && d[i + 1] < 200 && d[i + 2] < 200) n++;
      }
      return n;
    }
  } catch (e) {
    return "IMPORT ERR: " + (e && e.message ? e.message : String(e));
  }
})()
