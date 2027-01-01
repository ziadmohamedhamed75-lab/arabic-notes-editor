/* مصفوفة عزل: الحي ضد النسخة × الخيارات العادية ضد خيارات المصدّر الهندسية */
(async () => {
  const h2c = window.__h2c;
  if (typeof h2c !== "function") return "NO __h2c";

  const paintStat = (canvas) => {
    const w = canvas.width, h = canvas.height;
    if (!w || !h) return { w, h, nonWhite: -1 };
    const d = canvas.getContext("2d").getImageData(0, 0, w, h).data;
    let nw = 0;
    for (let i = 0; i < d.length; i += 16) {
      if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) nw++;
    }
    return { w, h, nonWhite: nw };
  };

  const baseOpts = {
    backgroundColor: "#ffffff",
    useCORS: true,
    imageTimeout: 4000,
    logging: false,
    onclone: async (doc) => { try { await doc.fonts.ready; } catch {} },
  };

  const content = document.querySelector(".doc-content");
  const W = Math.max(320, Math.round(content.getBoundingClientRect().width));
  const H = Math.max(100, Math.round(content.getBoundingClientRect().height));
  const rect = content.getBoundingClientRect();

  /* النسخة في مرحلة ظاهرة (نفس مسار المصدّر الحالي) */
  const stage = document.createElement("div");
  stage.style.cssText = "position:fixed;top:0;left:0;z-index:-1;pointer-events:none;margin:0;padding:0;background:#ffffff;";
  const mover = document.createElement("div");
  mover.style.cssText = "width:" + W + "px;background:#ffffff;";
  const clone = content.cloneNode(true);
  mover.appendChild(clone);
  stage.appendChild(mover);
  document.body.appendChild(stage);
  await Promise.all(Array.from(clone.querySelectorAll("img")).map((im) =>
    new Promise((res) => { if (im.complete) res(null); else { im.onload = () => res(null); im.onerror = () => res(null); } })
  ));

  const geoOpts = {
    x: Math.round(rect.left),
    y: Math.round(rect.top),
    width: Math.ceil(rect.width),
    height: Math.ceil(rect.height),
    windowWidth: window.innerWidth,
    windowHeight: window.innerHeight,
    scrollX: 0,
    scrollY: 0,
  };

  const out = {};

  /* A: الحي + خيارات أساسية بس */
  try { out.A_liveBase = JSON.stringify(paintStat(await h2c(content, baseOpts))); }
  catch (e) { out.A_liveBase = "ERR " + e.message; }

  /* B: الحي + خيارات هندسية (زي المصدّر) */
  try { out.B_liveGeo = JSON.stringify(paintStat(await h2c(content, { ...baseOpts, scale: 1.5, ...geoOpts }))); }
  catch (e) { out.B_liveGeo = "ERR " + e.message; }

  /* C: النسخة + خيارات أساسية بس */
  try { out.C_cloneBase = JSON.stringify(paintStat(await h2c(clone, baseOpts))); }
  catch (e) { out.C_cloneBase = "ERR " + e.message; }

  /* D: النسخة + خيارات هندسية */
  try { out.D_cloneGeo = JSON.stringify(paintStat(await h2c(clone, { ...baseOpts, scale: 1.5, ...geoOpts }))); }
  catch (e) { out.D_cloneGeo = "ERR " + e.message; }

  /* E: النسخة + هندسية بس من غير onclone */
  try {
    const o = { ...baseOpts }; delete o.onclone;
    out.E_cloneGeoNoOnclone = JSON.stringify(paintStat(await h2c(clone, { ...o, scale: 1.5, ...geoOpts })));
  } catch (e) { out.E_cloneGeoNoOnclone = "ERR " + e.message; }

  stage.remove();
  return JSON.stringify(out);
})()
