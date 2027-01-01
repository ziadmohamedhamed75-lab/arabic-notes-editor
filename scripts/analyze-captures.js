/* تحليل الكانفاسات المخطوفة (نسخة الخطاف v2: عناصر canvas مباشرة) */
(() => {
  const caps = (window.__caps || []).filter((c) => c && c.width > 300 && c.height > 100);
  if (!caps.length) return JSON.stringify({ error: "NO CAPTURES" });
  const analyze = (canvas) => {
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return { w, h, err: "no ctx" };
    const data = ctx.getImageData(0, 0, w, h).data;
    const darkIn = (y0, y1) => {
      let d = 0;
      for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, Math.floor(y1)); y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (data[i] < 130 && data[i + 1] < 130 && data[i + 2] < 130) d++;
        }
      }
      return d;
    };
    const upperDark = darkIn(0, h * 0.55);
    const lowerDark = darkIn(h * 0.55, h);
    return { w, h, upperDark, lowerDark, textVisibleInLower: lowerDark > 40 };
  };
  const results = caps.map(analyze);
  /* ستريب من النص السفلي لآخر كانفاس للمعاينة البصرية */
  const last = caps[caps.length - 1];
  const strip = document.createElement("canvas");
  const sw = Math.min(600, last.width);
  strip.width = sw;
  strip.height = Math.round((last.height * 0.45) * (sw / last.width));
  const sctx = strip.getContext("2d");
  sctx.fillStyle = "#ffffff";
  sctx.fillRect(0, 0, strip.width, strip.height);
  sctx.drawImage(last, 0, last.height * 0.55, last.width, last.height * 0.45, 0, 0, strip.width, strip.height);
  window.__stripUrl = strip.toDataURL("image/jpeg", 0.55);
  return JSON.stringify(results);
})()
