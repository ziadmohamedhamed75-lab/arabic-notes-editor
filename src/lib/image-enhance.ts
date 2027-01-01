/* ============ تحسين جودة الصور — وحدة مستقلة بالكامل (v2) ============
 * الدرس المهم من «الزفت»: الشحذ العشوائي القوي على مصدر طيّع بيطوّر الحروف
 * ويطلع هالة — نص المستند بيطلع عجينة سودا. فالخوارزمية دلوقتي بتحسّس
 * نوع الصورة الأول:
 *
 * ١) وضع المستند (نص على خلفية فاتحة):
 *    - تكبير تدريجي ×2 (خطوات ×1.6 عشان مش قفزة بيكسل)
 *    - شحذ على الحدود بس (edge-masked): الحروف الحادة بتتشحذ قوي،
 *      والنقط الطريّة حوالين الحروف بتنعّم — مش تتضخم
 *    - تبييض الخلفية بمنحنى ناعم (smoothstep) — المضبب الرمادي بيبقى أبيض
 *      نضيف من غير ما يكسر الحواف، واللون مش بيتأثر (نفس المنحنى للقنوات)
 *
 * ٢) وضع الصور العادية (صور فوتوغرافية / رسومات ملوّنة):
 *    - نفس التكبير + شحذ خفيف (0.45) + شد كنتراست مئيني مخفّف
 *
 * كله جوه المتصفح بالـ Canvas — من غير سيرفر ولا نت. */

/** أقصى عدد بكسل مسموح بعد التكبير — حد أمان للذاكرة عشان البرنامج مايهنجش */
const MAX_OUT_PIXELS = 12_000_000;

/** معامل التكبير الافتراضي — الضعف بالظبط */
const DEFAULT_SCALE = 2;

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    // لو الصورة من مصدر خارجي بنجرب التحميل بدون كوكيز عشان الـ Canvas مايتلوثش
    if (/^https?:/i.test(src)) im.crossOrigin = "anonymous";
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("صورة غير صالحة"));
    im.src = src;
  });
}

const yieldToUI = () => new Promise<void>((r) => setTimeout(r, 24));

/** تكبير تدريجي: كل خطوة ×1.6 بالـ smoothing العالي — الجودة بتفضل حادة */
function upscaleTo(
  source: HTMLImageElement | HTMLCanvasElement,
  tw: number,
  th: number
): HTMLCanvasElement {
  let cur: HTMLImageElement | HTMLCanvasElement = source;
  let cw = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  let ch = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  while (cw < tw) {
    const nw = Math.min(tw, Math.round(cw * 1.6));
    const nh = Math.round((ch * nw) / cw);
    const c = document.createElement("canvas");
    c.width = nw;
    c.height = nh;
    const ctx = c.getContext("2d");
    if (!ctx) break;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(cur, 0, 0, nw, nh);
    cur = c;
    cw = nw;
    ch = nh;
  }
  // آخر خطوة: نضبط المقاس النهائي بالظبط (لو التقريب فرّق بكسل أو اتنين)
  if (cw !== tw || ch !== th) {
    const c = document.createElement("canvas");
    c.width = tw;
    c.height = th;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(cur, 0, 0, tw, th);
    }
    return c;
  }
  return cur instanceof HTMLCanvasElement ? cur : document.createElement("canvas");
}

/** Box blur منفصل (أفقي ثم رأسي) بنافذة زحلقة — أسرع من فلتر الـ canvas
 * وشغال في كل المتصفحات من غير استثناءات. بييجي نسخة مضببة للمعالجة. */
function boxBlur(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  r: number
): Uint8ClampedArray {
  const tmp = new Uint8ClampedArray(src.length);
  const out = new Uint8ClampedArray(src.length);
  const win = r * 2 + 1;
  // المرحلة الأفقية
  for (let y = 0; y < h; y += 1) {
    const row = y * w * 4;
    for (let c = 0; c < 3; c += 1) {
      let sum = 0;
      for (let i = -r; i <= r; i += 1) {
        const xi = Math.min(w - 1, Math.max(0, i));
        sum += src[row + xi * 4 + c];
      }
      for (let x = 0; x < w; x += 1) {
        tmp[row + x * 4 + c] = sum / win;
        const addX = Math.min(w - 1, x + r + 1);
        const subX = Math.max(0, x - r);
        sum += src[row + addX * 4 + c] - src[row + subX * 4 + c];
      }
    }
    // قناة الشفافية تتنقل زي ما هي
    for (let x = 0; x < w; x += 1) tmp[row + x * 4 + 3] = src[row + x * 4 + 3];
  }
  // المرحلة الرأسية
  for (let x = 0; x < w; x += 1) {
    const col = x * 4;
    for (let c = 0; c < 3; c += 1) {
      let sum = 0;
      for (let i = -r; i <= r; i += 1) {
        const yi = Math.min(h - 1, Math.max(0, i));
        sum += tmp[yi * w * 4 + col + c];
      }
      for (let y = 0; y < h; y += 1) {
        out[y * w * 4 + col + c] = sum / win;
        const addY = Math.min(h - 1, y + r + 1);
        const subY = Math.max(0, y - r);
        sum += tmp[addY * w * 4 + col + c] - tmp[subY * w * 4 + col + c];
      }
    }
    for (let y = 0; y < h; y += 1) out[y * w * 4 + col + 3] = src[y * w * 4 + col + 3];
  }
  return out;
}

/** smoothstep من 0 لـ 1 بين حدين — منحنى ناعم من غير أي كسر */
function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export type ImageKind = "document" | "photo";

/** تحسيس نوع الصورة: مستند (نص/سكان على خلفية فاتحة محايدة) ولا صورة عادية؟
 * المستند = أغلبيته فاتح وفيه نسبة سودا معنى، والخلفية مش ملوّنة (تشبّع واطي)
 * عشان شريحة Canva ملوّنة متتسبش في وضع التبييض الغلط. */
function detectImageKind(data: Uint8ClampedArray): ImageKind {
  const n = Math.floor(data.length / 4);
  let light = 0;
  let dark = 0;
  let satSum = 0;
  let satN = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum >= 185) light += 1;
    // حروف النص بياخد ~0.2% بس من البكسلات في الصفحة — العتبة لازم تكون أوطى من كده
    if (lum < 160) dark += 1;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    if (mx > 40) {
      satSum += (mx - mn) / mx;
      satN += 1;
    }
  }
  const lightRatio = light / n;
  const darkRatio = dark / n;
  const meanSat = satN ? satSum / satN : 0;
  if (lightRatio >= 0.5 && darkRatio >= 0.002 && meanSat < 0.14) return "document";
  return "photo";
}

/** منحنى الدرجات لوضع المستند — نفس المنحنى للقنوات التلاتة عشان الألوان
 * متتحرفش: بيببّض الخلفية الرمادية بمنحنى ناعم وبيعمّق الحروف شويّة.
 * بيتبني من هيستوجرام الإضاءة: مين الخلفية = المئين 92، وين الحروف = المئين 5. */
function buildDocLut(data: Uint8ClampedArray): Uint8ClampedArray {
  const hist = new Uint32Array(256);
  const n = Math.floor(data.length / 4);
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    hist[lum] += 1;
  }
  const pct = (p: number) => {
    let acc = 0;
    const target = n * p;
    for (let v = 0; v < 256; v += 1) {
      acc += hist[v];
      if (acc >= target) return v;
    }
    return 255;
  };
  const bg = Math.max(200, Math.min(255, pct(0.92)));
  const lut = new Uint8ClampedArray(256);
  // رأس التبييض: من 18 درجة تحت الخلفية — ناعم فمايكسرش الحواف
  const wStart = bg - 18;
  for (let v = 0; v < 256; v += 1) {
    const wWhite = smoothstep(wStart, bg + 4, v);
    let out = v + (255 - v) * wWhite;
    // تعميق النص الطريّ — المدى أوسع عشان الحروف الرمادية الباهتة تقرب للسود
    // من غير ما تتحول عجينة (المنحنى ناعم فمفيش كسر ولا هالة)
    const wDark = 1 - smoothstep(45, 160, v);
    out *= 1 - 0.2 * wDark;
    lut[v] = out;
  }
  return lut;
}

export interface EnhanceResult {
  /** الصورة المحسّنة جاهزة للعرض (dataURL) */
  dataUrl: string;
  /** عرض الصورة الجديد بالبيكسل الحقيقي */
  width: number;
  /** طول الصورة الجديد بالبيكسل الحقيقي */
  height: number;
  /** معامل التكبير اللي اتحقق فعلًا (ممكن يقل لو الصورة كبيرة أصلًا) */
  scale: number;
  /** نوع الصورة اللي اتحسس — وضع المستند ولا وضع الصور العادية */
  kind: ImageKind;
}

/**
 * تحسين صورة موجودة (dataURL في الغالب): بتحسّس نوعها الأول وتطبّق
 * المسار المناسب. بييرجّع الصورة الجديدة مع مقاسها ومعامل التكبير.
 */
export async function enhanceImageSrc(
  src: string,
  opts?: { scale?: number }
): Promise<EnhanceResult> {
  const img = await loadImg(src);
  const w0 = img.naturalWidth;
  const h0 = img.naturalHeight;
  if (!w0 || !h0) throw new Error("صورة غير صالحة");

  // معامل التكبير: الافتراضي ×2 — ولو الصورة كبيرة أصلًا بنقلله عشان الذاكرة
  let s = opts?.scale ?? DEFAULT_SCALE;
  const px0 = w0 * h0;
  if (px0 >= MAX_OUT_PIXELS) {
    s = 1;
  } else {
    s = Math.min(s, Math.sqrt(MAX_OUT_PIXELS / px0));
  }
  s = Math.max(1, s);
  const tw = Math.round(w0 * s);
  const th = Math.round(h0 * s);

  await yieldToUI();

  // 1) التكبير التدريجي + قراءة البكسلات
  const canvas = upscaleTo(img, tw, th);
  const ctx = canvas.getContext("2d");
  if (!ctx || canvas.width !== tw || canvas.height !== th) {
    throw new Error("فشل تجهيز الصورة");
  }
  const base = ctx.getImageData(0, 0, tw, th);

  // تحسيس النوع على نسخة مصغّرة سريعة — أسرع وأدق من الصورة الكاملة
  await yieldToUI();
  const probe = document.createElement("canvas");
  const pw = Math.max(32, Math.min(240, Math.round(tw / 8)));
  const ph = Math.max(32, Math.min(240, Math.round((th * pw) / tw)));
  probe.width = pw;
  probe.height = ph;
  const pctx = probe.getContext("2d");
  let kind: ImageKind = "photo";
  if (pctx) {
    pctx.drawImage(canvas, 0, 0, pw, ph);
    kind = detectImageKind(pctx.getImageData(0, 0, pw, ph).data);
  }

  if (kind === "document") {
    /* ---------- وضع المستند: نص على خلفية فاتحة ---------- */
    await yieldToUI();
    // نسخة مضببة ناعمة (نصف بكسل) — بيقيس حدا الحروف من غير ما يتأثر بالنقط
    const half = Math.max(1, Math.round(s));
    const soft = boxBlur(base.data, tw, th, half);
    for (let i = 0; i < base.data.length; i += 4) {
      // مقدار «الحدّ»: فرق البكسل عن النسخة المضببة
      const dr = base.data[i] - soft[i];
      const dg = base.data[i + 1] - soft[i + 1];
      const db = base.data[i + 2] - soft[i + 2];
      const mag = Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db));
      // الحد الحقيقي (الحروف والخطوط) يتشحذ قوي، والنقط الطريّة تنعّم
      const wEdge = smoothstep(5, 26, mag);
      const k = 1.0 * wEdge - 0.45 * (1 - wEdge);
      base.data[i] += dr * k;
      base.data[i + 1] += dg * k;
      base.data[i + 2] += db * k;
    }
    await yieldToUI();
    // تبييض الخلفية وتعميق الحروف بنفس المنحنى للقنوات — الألوان بتفضل بأمانها
    const lut = buildDocLut(base.data);
    for (let i = 0; i < base.data.length; i += 4) {
      base.data[i] = lut[base.data[i]];
      base.data[i + 1] = lut[base.data[i + 1]];
      base.data[i + 2] = lut[base.data[i + 2]];
    }
  } else {
    /* ---------- وضع الصور العادية: شحذ خفيف + شد مخفّف ---------- */
    await yieldToUI();
    const soft = boxBlur(base.data, tw, th, 1);
    for (let i = 0; i < base.data.length; i += 4) {
      base.data[i] += 0.45 * (base.data[i] - soft[i]);
      base.data[i + 1] += 0.45 * (base.data[i + 1] - soft[i + 1]);
      base.data[i + 2] += 0.45 * (base.data[i + 2] - soft[i + 2]);
    }
    await yieldToUI();
    // شد كنتراست مئيني لكل قناة — مخفّف (65%) عشان مايصابش بالهيستيريا
    const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
    const n = Math.floor(base.data.length / 4);
    for (let i = 0; i < base.data.length; i += 4) {
      hist[0][base.data[i]] += 1;
      hist[1][base.data[i + 1]] += 1;
      hist[2][base.data[i + 2]] += 1;
    }
    const cut = Math.max(1, Math.round(n * 0.006));
    for (let c = 0; c < 3; c += 1) {
      let acc = 0;
      let lo = 0;
      for (let v = 0; v < 256; v += 1) {
        acc += hist[c][v];
        if (acc > cut) {
          lo = v;
          break;
        }
      }
      acc = 0;
      let hi = 255;
      for (let v = 255; v >= 0; v -= 1) {
        acc += hist[c][v];
        if (acc > cut) {
          hi = v;
          break;
        }
      }
      // الصورة أصلاً على المدى الكامل أو شبه موحّدة — من غير تعديل
      if ((lo <= 3 && hi >= 252) || hi - lo < 20) continue;
      for (let i = 0; i < base.data.length; i += 4) {
        const v = base.data[i + c];
        base.data[i + c] = v + ((v - lo) * 255 / (hi - lo) - v) * 0.65;
      }
    }
  }

  ctx.putImageData(base, 0, 0);

  // 4) الإخراج: PNG يفضل PNG (بدون أي تلف للحروف)، والباقي JPEG جودة عالية
  const isPng = /^data:image\/png/i.test(src);
  let dataUrl: string;
  if (isPng) {
    dataUrl = canvas.toDataURL("image/png");
  } else {
    const out = document.createElement("canvas");
    out.width = tw;
    out.height = th;
    const octx = out.getContext("2d");
    if (!octx) throw new Error("فشل تجهيز الصورة");
    octx.fillStyle = "#ffffff";
    octx.fillRect(0, 0, tw, th);
    octx.drawImage(canvas, 0, 0);
    dataUrl = out.toDataURL("image/jpeg", 0.94);
  }

  return { dataUrl, width: tw, height: th, scale: s, kind };
}
