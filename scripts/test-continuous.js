/* اختبار عملي لتصدير الملف المتواصل — نفس خطوات exportContinuousPdf حرفيًا
 * وبعدين فحص بالبكسلات: هل النص المكتوب تحت الصورة بيظهر في الرندر النهائي؟ */
(async () => {
  try {
    const content = document.querySelector(".doc-content");
    if (!content) return "NO CONTENT ELEMENT";

    /* 1) إدراج بلوك صورة + فقرة نص تحتها — نفس بنية الـPDF المرفوع بالظبط */
    const c = document.createElement("canvas");
    c.width = 300; c.height = 150;
    const cx = c.getContext("2d");
    cx.fillStyle = "#7c3aed"; cx.fillRect(0, 0, 300, 150);
    cx.fillStyle = "#ffffff"; cx.font = "bold 28px sans-serif";
    cx.textAlign = "center"; cx.fillText("صورة", 150, 82);
    const url = c.toDataURL("image/png");
    const block = document.createElement("div");
    block.className = "pdf-block";
    block.setAttribute("contenteditable", "false");
    block.innerHTML =
      '<div class="pdf-img-wrap" style="width:300px"><img src="' + url + '" draggable="false"></div>';
    const p = document.createElement("p");
    p.textContent = "نص تجريبي تحت الصورة يا صاحبي";
    content.appendChild(block);
    content.appendChild(p);
    await new Promise((r) => setTimeout(r, 300));

    /* 2) نفس مسار التصدير المتواصل: نسخة + مرحلة خارج الشاشة + html2canvas */
    const W = Math.max(320, Math.round(content.getBoundingClientRect().width));
    const stage = document.createElement("div");
    stage.style.cssText = "position:fixed;top:0;left:-99999px;margin:0;padding:0;background:#ffffff;";
    const mover = document.createElement("div");
    mover.style.cssText = "width:" + W + "px;background:#ffffff;";
    const clone = content.cloneNode(true);
    mover.appendChild(clone);
    stage.appendChild(mover);
    document.body.appendChild(stage);
    const imgs = Array.from(clone.querySelectorAll("img"));
    await Promise.all(imgs.map((im) => new Promise((res) => {
      if (im.complete && im.naturalWidth > 0) res(null);
      else { im.addEventListener("load", () => res(null), { once: true }); im.addEventListener("error", () => res(null), { once: true }); }
    })));
    await document.fonts.ready;
    const H = Math.max(100, Math.round(clone.getBoundingClientRect().height));
    const h2c = (await import("html2canvas-pro")).default;
    const canvas = await h2c(clone, {
      backgroundColor: "#ffffff", useCORS: true, imageTimeout: 4000, logging: false,
      scale: 1.5, width: W, height: H,
    });
    stage.remove();

    /* 3) فحص بالبكسلات: النص المفروض يكون في النص السفلي من الصورة */
    const w = canvas.width, h = canvas.height;
    const data = canvas.getContext("2d").getImageData(0, 0, w, h).data;
    const darkIn = (y0, y1) => {
      let dark = 0;
      for (let y = Math.floor(y0); y < Math.floor(y1); y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (r < 120 && g < 120 && b < 120) dark++;
        }
      }
      return dark;
    };
    const topDark = darkIn(0, h * 0.6);      // منطقة الصورة (بنفسجي غامق هنا؟ فصورنا بنفسجي — نعد البكسل غير الأبيض بدل الغامق)
    const nonWhiteIn = (y0, y1) => {
      let n = 0;
      for (let y = Math.floor(y0); y < Math.floor(y1); y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) n++;
        }
      }
      return n;
    };
    const bottomNonWhite = nonWhiteIn(h * 0.6, h); // النص تحت الصورة لازم يدي بكسلات غير بيضا
    const bottomDark = darkIn(h * 0.6, h);
    const result = JSON.stringify({
      canvasW: w, canvasH: h,
      bottomNonWhitePixels: bottomNonWhite,
      bottomDarkTextPixels: bottomDark,
      textVisible: bottomDark > 50,
    });

    /* 4) ستريب مصغّر من أسفل الصورة للمعاينة البصرية */
    const strip = document.createElement("canvas");
    strip.width = Math.min(700, w);
    strip.height = Math.round((h * 0.4) * (Math.min(700, w) / w));
    const sctx = strip.getContext("2d");
    sctx.fillStyle = "#ffffff"; sctx.fillRect(0, 0, strip.width, strip.height);
    sctx.drawImage(canvas, 0, h * 0.6, w, h * 0.4, 0, 0, strip.width, strip.height);
    window.__stripUrl = strip.toDataURL("image/jpeg", 0.6);
    return result;
  } catch (e) {
    return "ERR: " + (e && e.message ? e.message : String(e));
  }
})()
