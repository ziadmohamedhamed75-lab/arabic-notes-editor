import { sanitizeAiText } from "./text-clean";

/* ============ تنفيذ أوامر الـ AI على المستند — «انت فاهميني» ============
 * المستخدم بيكتب بالعربي العادي: «امسح كلمة كذا وحط مكانها كذا»،
 * «خلي الكلمة دي باللون الأصفر»، «شيل الخيار ده» — والـ AI بيرجّع أفعال
 * JSON منظمة، والملف ده اللي بينفذها على الـ DOM فعليًا:
 * • الاستبدال والمسح والتلوين بيشتغلوا حتى لو الكلمة متفرقة على أكثر من
 *   عنصر جوه نفس الفقرة (كلمة ملوّنة جوه سطر عادي مثلًا) — لأن بنعمل
 *   خريطة تطبيع للنص (مسافات مضغوطة وحروف إنجليزي بلا حساسية للحالة)
 *   وكل حرف مُطبَّع شايل عنوانه الأصلي، فبنبني Range مظبوط ونشتغل عليه.
 * • حذف السطر بيشيل الفقرة/الخيار كامل من مكانها (li أو p أو عنوان).
 * • إدراج سطر جديد بيحطه بعد الفقرة المطلوبة بنفس اتجاه تلقائي.
 * مفيش أي كلام بيتخترع — لو النص المطلوب مش موجود بنرجّع «مش لقيته». */

/** فعل واحد من أفعال الـ AI */
export interface AiAction {
  type:
    | "replace"
    | "deleteWord"
    | "deleteBlock"
    | "color"
    | "bold"
    | "underline"
    | "insertAfter"
    | "append"
    | "annotateImage"
    | "highlightImage"
    | "editImage";
  find?: string;
  replace?: string;
  text?: string;
  color?: string;
  /** annotateImage/highlightImage — رقم صورة الصفحة (1-based بنفس ترتيب الصور المتبوعة للـ AI) */
  page?: number;
  /** نسب مئوية 0-100 من مقاس الصورة الأصلي */
  xPct?: number;
  yPct?: number;
  wPct?: number;
  hPct?: number;
  /** مقاس الخط بالبكسل على الصورة الأصلية — اختياري */
  size?: number;
}

/** نتيجة تنفيذ فعل واحد — بتتعرض للمستخدم في بانل الـ AI */
export interface AiApplyResult {
  ok: boolean;
  label: string;
}

/* ---------------- التطبيع والمطابقة ---------------- */

/** حروف إضافية بتتطبّع — إزالة علامات التشكيل عشان «الجزء» تطابق «الجزءَ» */
const TASHKEEL_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
/* نسخة فحص لكل حرف — من غير g عشان lastIndex ما يتتحركش ويلخبط الفحص */
const TASHKEEL_ONE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/;

/** تطبيع نص للمطابقة: تشكيل ورموز خفية تتشال، مسافات تتضغط، إنجليزي بلا حالة */
export function normText(s: string): string {
  return (s || "")
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, "")
    .replace(TASHKEEL_RE, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** الوسوم اللي بنعتبرها فقرات — حدود «السطر» في المستند */
const BLOCK_TAGS = new Set([
  "P",
  "LI",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "PRE",
  "BLOCKQUOTE",
  "TD",
  "TH",
]);

/** الفقرة الأنسب للتطبيق من عنصر مبدئي — بنطلع لحد أقرب li/p/عنوان
 * عشان حذف «الخيار» يشيل السطر كامل مش الكلمة بس */
function blockOf(el: Element | null): HTMLElement | null {
  let cur = el;
  let best: HTMLElement | null = null;
  while (cur && cur !== document.body) {
    if (BLOCK_TAGS.has(cur.tagName)) best = cur as HTMLElement;
    cur = cur.parentElement;
  }
  return best;
}

/** هل العنصر ده فقرة «ورقية»؟ — بيمشي على الأحفاد: الفقرة الحقيقية
 * ما جواهاش فقرات تانية (المحتوى جواها سطرية بس) */
function isLeafBlock(el: Element): boolean {
  for (const child of el.querySelectorAll("*")) {
    if (BLOCK_TAGS.has(child.tagName)) return false;
    if (child.tagName === "DIV" && /img-block|img-cell|pdf-img-wrap|img-row/.test(child.className))
      return false;
  }
  return true;
}

/** حرف عربي؟ — عشان اتجاه النص المرسوم على الصورة يتعمل صح */
const AR_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/* ---------------- الصور: كتابة وتظليل في مكانها جوه الملف ----------------
 * لما الملف متصور خالص (PDF صفحات صور)، الأجوبة والتعديلات لازم تتكتب
 * على الصورة نفسها في مكانها — جنب السؤال، مش في آخر الملف.
 * بنرسم على كانفاس بمقاس الصورة الأصلي وبرجّع الـ dataURL مكانه —
 * فالتعديل بيبقى جزء من الملف فعلًا (بيتحفظ ويطلع في التصدير). */

function clampN(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** صور المستند اللي الـ AI شايفها — بنفس فلترة collectDocImages (data: بس وبالترتيب)
 * عشان رقم «الصورة N» عند الموديل يطابق نفس الصورة هنا */
function docImages(root: HTMLElement): HTMLImageElement[] {
  return Array.from(root.querySelectorAll("img")).filter(
    (im) => (im.currentSrc || im.src || "").startsWith("data:image/")
  ) as HTMLImageElement[];
}

function loadImageEl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("الصورة معرفتش تتحمل"));
    im.src = src;
  });
}

function mimeOf(src: string): string {
  const m = /^data:(image\/[a-z+]+);/.exec(src);
  return m?.[1] ?? "image/png";
}

/** رسم نص على صورة صفحة في مكان محدد بالنسب — بيرجع وصف النتيجة للعرض */
async function annotateImageOn(
  root: HTMLElement,
  a: AiAction
): Promise<AiApplyResult> {
  const imgs = docImages(root);
  const page = Math.round(clampN(a.page, 0, 99, 0));
  if (!page || page > imgs.length) {
    return {
      ok: false,
      label: `مش لاقي صفحة رقم ${page || "؟"} — الملف فيه ${imgs.length} صورة`,
    };
  }
  const text = sanitizeAiText(clip(a.text, 600));
  if (!text) return { ok: false, label: "الكتابة ناقصة — AI ما بعتش النص" };
  const img = imgs[page - 1]!;
  const src = img.currentSrc || img.src;
  const nat = await loadImageEl(src);
  const w = nat.naturalWidth;
  const h = nat.naturalHeight;
  if (!w || !h) return { ok: false, label: "الصورة فاضية — معرفتش أكتب عليها" };

  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  if (!ctx) return { ok: false, label: "معرفتش أجهز الكانفاس للكتابة" };
  ctx.drawImage(nat, 0, 0, w, h);

  const isAr = AR_RE.test(text);
  const size = clampN(a.size, 12, Math.round(w * 0.12), Math.round(w * 0.024));
  const lineH = size * 1.4;
  const x0 = (clampN(a.xPct, 0, 100, 8) / 100) * w;
  const y0 = (clampN(a.yPct, 0, 100, 20) / 100) * h;
  const margin = w * 0.025;
  const maxW = Math.max(w * 0.1, w - x0 - margin);

  ctx.font = `700 ${size}px Amiri, Cairo, "Noto Naskh Arabic", Tahoma, Arial, sans-serif`;
  ctx.textBaseline = "alphabetic";
  ctx.direction = isAr ? "rtl" : "ltr";
  ctx.textAlign = isAr ? "right" : "left";

  /* تقسيم النص لأسطر: السطر الحقيقي من الـ JSON + \\n المكتوبة حرفيًا احتياط،
   * ولف بالكلمات عشان ما يطلعش بره الصورة */
  const lines: string[] = [];
  for (const raw of text.split(/\r?\n|\\n/)) {
    const words = raw.split(/\s+/).filter(Boolean);
    let cur = "";
    for (const wd of words) {
      const trial = cur ? `${cur} ${wd}` : wd;
      if (ctx.measureText(trial).width <= maxW || !cur) cur = trial;
      else {
        lines.push(cur);
        cur = wd;
      }
    }
    lines.push(cur);
    if (lines.length >= 18) break;
  }
  const clean = lines.filter((l) => l.trim()).slice(0, 18);
  if (!clean.length) return { ok: false, label: "النص فاضي بعد التنضيف" };

  /* إزاحة خط الأساس بنفس معادلة محرر الصورة، ورفع الكلام لو هيطلع من تحت الصورة */
  const m = ctx.measureText("Agسلام12");
  const asc = m.fontBoundingBoxAscent ?? size;
  const desc = m.fontBoundingBoxDescent ?? size * 0.3;
  const baseOff = (lineH - (asc + desc)) / 2 + asc;
  let top = y0;
  const blockH = clean.length * lineH;
  if (top + blockH > h - size) top = Math.max(size * 0.6, h - blockH - size * 1.2);
  if (top + blockH > h) return { ok: false, label: "المكان المطلوب بره الصورة" };

  ctx.fillStyle = COLOR_RE.test(a.color ?? "") ? a.color! : "#dc2626";
  const ax = isAr ? x0 + maxW : x0;
  clean.forEach((ln, i) => ctx.fillText(ln, ax, top + i * lineH + baseOff));

  img.src = cv.toDataURL(mimeOf(src), 0.95);
  const short = clean[0]!.slice(0, 40);
  return {
    ok: true,
    label: `كتبنا على صفحة ${page}: «${short}${clean[0]!.length > 40 ? "…" : ""}»`,
  };
}

/** تظليل/تلوين كلمة أو منطقة جوه صورة صفحة بمستطيل شفاف */
async function highlightImageOn(
  root: HTMLElement,
  a: AiAction
): Promise<AiApplyResult> {
  const imgs = docImages(root);
  const page = Math.round(clampN(a.page, 0, 99, 0));
  if (!page || page > imgs.length) {
    return {
      ok: false,
      label: `مش لاقي صفحة رقم ${page || "؟"} — الملف فيه ${imgs.length} صورة`,
    };
  }
  const img = imgs[page - 1]!;
  const src = img.currentSrc || img.src;
  const nat = await loadImageEl(src);
  const w = nat.naturalWidth;
  const h = nat.naturalHeight;
  if (!w || !h) return { ok: false, label: "الصورة فاضية — معرفتش أظلل عليها" };

  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  if (!ctx) return { ok: false, label: "معرفتش أجهز الكانفاس للتظليل" };
  ctx.drawImage(nat, 0, 0, w, h);

  const x = (clampN(a.xPct, 0, 100, 0) / 100) * w;
  const y = (clampN(a.yPct, 0, 100, 0) / 100) * h;
  const bw = (clampN(a.wPct, 0.5, 100, 20) / 100) * w;
  const bh = (clampN(a.hPct, 0.5, 100, 4) / 100) * h;
  ctx.globalAlpha = 0.34;
  ctx.fillStyle = COLOR_RE.test(a.color ?? "") ? a.color! : "#facc15";
  ctx.fillRect(x, y, Math.min(bw, w - x), Math.min(bh, h - y));
  ctx.globalAlpha = 1;

  img.src = cv.toDataURL(mimeOf(src), 0.95);
  return { ok: true, label: `ظللنا على صفحة ${page} في المكان المطلوب` };
}

/** متوسط لون ورق الصورة من شريطين رفيعين فوق وتحت المنطقة — بنستبعد
 * البكسلات الغامقة (الكتابة) عشان المسح ياخد لون الورق مش لون الحروف */
function sampleBackground(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): string {
  const band = Math.max(2, Math.round(h * 0.6));
  const strips: Array<[number, number, number, number]> = [];
  const above = y - band - 2;
  const below = y + h + 2;
  if (above >= 0) strips.push([x, above, w, band]);
  if (below + band <= ctx.canvas.height) strips.push([x, below, w, band]);
  if (!strips.length) strips.push([x, y, w, h]);
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  try {
    for (const [sx, sy, sw, sh] of strips) {
      const cw = Math.max(1, Math.min(sw, ctx.canvas.width - sx));
      const ch = Math.max(1, Math.min(sh, ctx.canvas.height - sy));
      const d = ctx.getImageData(sx, sy, cw, ch).data;
      for (let i = 0; i < d.length; i += 4) {
        const rr = d[i]!;
        const gg = d[i + 1]!;
        const bb = d[i + 2]!;
        const lum = 0.299 * rr + 0.587 * gg + 0.114 * bb;
        /* الأغمق من 110 غالبًا حروف — مش ورق */
        if (lum < 110) continue;
        r += rr;
        g += gg;
        b += bb;
        n += 1;
      }
    }
  } catch {
    return "#ffffff";
  }
  if (!n) return "#ffffff";
  const hex = (v: number) =>
    Math.round(v / n)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/** لون الكتابة المناسب للخلفية — غامق على فاتح وفاتح على غامق */
function pickTextColor(bg: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(bg);
  if (!m) return "#111111";
  const lum =
    0.299 * parseInt(m[1]!, 16) +
    0.587 * parseInt(m[2]!, 16) +
    0.114 * parseInt(m[3]!, 16);
  return lum > 140 ? "#111111" : "#ffffff";
}

/** تعديل كتابة موجودة جوه صورة صفحة — ده اللي بيخلي أوامر زي
 * «خلي فلان جايب 30 مش 26» تتنفذ في الملف المتصور نفسه فعلًا:
 * بنمسح منطقة الكلمة القديمة بلون ورق الصورة من حواليها (مش مربع أبيض)
 * وناخد لون الورق من شريطين فوق وتحت، ونعتمر النص الجديد بمقاس
 * يليق بمكانها — فالتعديل بيبقى جزء من الصورة نفسها بيتحفظ ويصدّر */
async function editImageOn(
  root: HTMLElement,
  a: AiAction
): Promise<AiApplyResult> {
  const imgs = docImages(root);
  const page = Math.round(clampN(a.page, 0, 99, 0));
  if (!page || page > imgs.length) {
    return {
      ok: false,
      label: `مش لاقي صفحة رقم ${page || "؟"} — الملف فيه ${imgs.length} صورة`,
    };
  }
  const text = sanitizeAiText(clip(a.text, 120)).replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, label: "القيمة الجديدة ناقصة — AI ما بعتش text" };
  const img = imgs[page - 1]!;
  const src = img.currentSrc || img.src;
  const nat = await loadImageEl(src);
  const w = nat.naturalWidth;
  const h = nat.naturalHeight;
  if (!w || !h) return { ok: false, label: "الصورة فاضية — معرفتش أعدل عليها" };

  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { ok: false, label: "معرفتش أجهز الكانفاس للتعديل" };
  ctx.drawImage(nat, 0, 0, w, h);

  /* منطقة الكتابة القديمة — بنوسعها شوية عشان تاخد حروف الكلمة كلها */
  const rx = (clampN(a.xPct, 0, 100, 0) / 100) * w;
  const ry = (clampN(a.yPct, 0, 100, 0) / 100) * h;
  const rw = (clampN(a.wPct, 0.3, 100, 14) / 100) * w;
  const rh = (clampN(a.hPct, 0.3, 100, 4) / 100) * h;
  const growX = Math.min(rw * 0.18, w * 0.008);
  const growY = Math.min(rh * 0.35, h * 0.006);
  const x0 = Math.max(0, rx - growX);
  const y0 = Math.max(0, ry - growY);
  const x1 = Math.min(w, rx + rw + growX);
  const y1 = Math.min(h, ry + rh + growY);
  if (x1 - x0 < 2 || y1 - y0 < 2) {
    return { ok: false, label: "مكان الكتابة القديمة مش مظبوط — جرب تاني" };
  }

  const bg = sampleBackground(
    ctx,
    Math.round(x0),
    Math.round(y0),
    Math.round(x1 - x0),
    Math.round(y1 - y0)
  );
  ctx.fillStyle = bg;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

  /* الكتابة الجديدة — المقاس يبدأ من ارتفاع المنطقة وبيتضبط على العرض */
  const isAr = AR_RE.test(text);
  let size = Math.max(9, (y1 - y0) * 0.78);
  const setFont = (s: number) => {
    ctx.font = `700 ${s}px Amiri, Cairo, "Noto Naskh Arabic", Tahoma, Arial, sans-serif`;
  };
  setFont(size);
  const maxTextW = (x1 - x0) * 0.94;
  for (let i = 0; i < 14 && ctx.measureText(text).width > maxTextW; i += 1) {
    size *= 0.88;
    setFont(size);
  }
  ctx.fillStyle = COLOR_RE.test(a.color ?? "") ? a.color! : pickTextColor(bg);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = isAr ? "rtl" : "ltr";
  ctx.fillText(text, (x0 + x1) / 2, (y0 + y1) / 2 + size * 0.06);

  img.src = cv.toDataURL(mimeOf(src), 0.95);
  return {
    ok: true,
    label: `عدّلنا في صفحة ${page} — الكتابة بقت «${text.slice(0, 30)}»`,
  };
}

/** عناصر مش المفروض الـ AI يلمسها — المعادلات وصفحات المعاينة المقلدة */
function skipEl(el: Element | null): boolean {
  return !!el?.closest?.("script, style, .math-rendered, .pdf-page, [data-ai-skip]");
}

/* ---------------- خرائط النص المُطبَّع ---------------- */

interface NormPoint {
  node: Text;
  off: number;
}

interface NormMap {
  norm: string;
  /** كل حرف مُطبَّع شايل مكانه الأصلي — بنستخدمه نبني Range مظبوط */
  map: NormPoint[];
}

/** بناء خريطة نص فقرة: التطبيع بتاعنا + لكل حرف مُطبَّع موقعه الأصلي */
function buildNormMap(root: Element): NormMap {
  const norm: string[] = [];
  const map: NormPoint[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (skipEl(n.parentElement)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let lastWasSpace = norm.length > 0 && norm[norm.length - 1] === " ";
  let node: Node | null = walker.nextNode();
  while (node) {
    const t = node.nodeValue ?? "";
    for (let i = 0; i < t.length; i += 1) {
      let ch = t[i]!;
      if (/[\u00AD\u200B-\u200D\uFEFF]/.test(ch)) continue;
      if (TASHKEEL_ONE.test(ch)) continue;
      if (/\s/.test(ch)) {
        if (lastWasSpace) continue;
        ch = " ";
        lastWasSpace = true;
      } else {
        lastWasSpace = false;
      }
      const low = ch.toLowerCase();
      /* أول حرف في الفقرة ما يحتاجش مسافة في الأول */
      if (norm.length === 0 && low === " ") continue;
      norm.push(low);
      map.push({ node: node as Text, off: i });
    }
    node = walker.nextNode();
  }
  return { norm: norm.join(""), map };
}

/** أحسن نافذة متشابهة لـ f جوه norm — بترجع مكانها وطولها ونسبة التطابق.
 * بتنفع لما الموديل ينقل السطر بفرق بسيط (كلمة ناقصة أو علامة متغيرة):
 * بنجرب أطوال قريبة من طول المطلوب وبنعدّ الحروف المتطابقة مكان بمكان */
function bestFuzzyWindow(
  norm: string,
  f: string
): { start: number; len: number; score: number } | null {
  if (f.length < 8) return null; /* النص القصير — المطابقة التقريبة بتلغبط */
  const min = Math.max(1, f.length - 3);
  const max = Math.min(f.length + 6, norm.length);
  let best: { start: number; len: number; score: number } | null = null;
  for (let len = min; len <= max; len += 1) {
    for (let i = 0; i + len <= norm.length; i += 1) {
      let m = 0;
      for (let j = 0; j < len; j += 1) if (norm[i + j] === f[j]) m += 1;
      const score = m / f.length;
      if (!best || score > best.score) best = { start: i, len, score };
      if (best.score > 0.97) return best;
    }
  }
  return best && best.score >= 0.75 ? best : null;
}

/** أول Range بيطابق نص مطلوب جوه عنصر — بيرجع null لو مش موجود.
 * بنحط أوفست بعد آخر حرف في الماتش عشان الرينج يقفل صح.
 * لو المطابقة الحرفية فشلت بنجرب مطابقة تقريبية عشان أمر الـ AI يمشي
 * حتى لو النص منقول بفرق بسيط — والنتيجة بتتعرض للمستخدم في البانل */
function findRange(root: Element, find: string): Range | null {
  const f = normText(find);
  if (!f) return null;
  const { norm, map } = buildNormMap(root);
  let start = norm.indexOf(f);
  let len = f.length;
  if (start < 0) {
    const w = bestFuzzyWindow(norm, f);
    if (!w) return null;
    start = w.start;
    len = w.len;
  }
  if (start < 0 || map.length === 0) return null;
  const endIdx = Math.min(start + len - 1, map.length - 1);
  const a = map[start]!;
  const b = map[endIdx]!;
  try {
    const r = document.createRange();
    r.setStart(a.node, a.off);
    r.setEnd(b.node, b.off + 1);
    return r;
  } catch {
    return null;
  }
}

/* ---------------- فقرات المستند ---------------- */

/** كل الفقرات الحقيقية في المستند — بالترتيب، من غير المكرر ولا الفاضي */
function listBlocks(root: HTMLElement): HTMLElement[] {
  const seen = new Set<Element>();
  const out: HTMLElement[] = [];
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (seen.has(el) || skipEl(el)) continue;
    if (!BLOCK_TAGS.has(el.tagName) && !(el.tagName === "DIV" && isLeafBlock(el))) continue;
    if (!isLeafBlock(el)) continue;
    /* الخلية اللي جوه سطر الجدول بتحسب لوحدها — بس لو السطر نفسه فاضي */
    const he = el as HTMLElement;
    const text = normText(he.innerText || he.textContent || "");
    if (!text) continue;
    /* لو في سطر أعلى (li جوه td جوه p) بناخد الأعمق المفيد */
    out.push(he);
    seen.add(el);
  }
  return out;
}

/** قاموس المستند المرقّم — ده اللي الـ AI بيشوفه عشان يعرف فيه إيه */
export function collectInventory(root: HTMLElement): string {
  const lines: string[] = [];
  for (const el of listBlocks(root)) {
    const text = (el.innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    lines.push(text);
    if (lines.length >= 400) break;
  }
  return lines.map((l, i) => `${i + 1}| ${l}`).join("\n");
}

/* ---------------- الأفعال ---------------- */

const COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

function clip(s: unknown, max = 500): string {
  return typeof s === "string" ? s.slice(0, max) : "";
}

function wrapRange(r: Range, style: Partial<CSSStyleDeclaration>): boolean {
  try {
    const span = document.createElement("span");
    Object.assign(span.style, style);
    span.appendChild(r.extractContents());
    r.insertNode(span);
    return true;
  } catch {
    return false;
  }
}

/** تشابه الكلمات بين سطرين — لنضرب المطلوب بالسطر اللي شبهه لو الحرفي فشل */
function wordOverlap(hay: string, needle: string): number {
  const hw = new Set(hay.split(" ").filter(Boolean));
  const nw = needle.split(" ").filter(Boolean);
  if (!nw.length) return 0;
  let m = 0;
  for (const w of nw) if (hw.has(w)) m += 1;
  return m / nw.length;
}

/** تنفيذ أفعال الـ AI على عنصر المستند — وترجيع نتيجة كل فعل للعرض.
 * async عشان الكتابة والتظليل على الصور بيحمل الصورة ويقابلها كانفاس */
export async function applyAiActions(
  root: HTMLElement,
  actions: AiAction[]
): Promise<AiApplyResult[]> {
  const results: AiApplyResult[] = [];
  for (const raw of actions.slice(0, 30)) {
    const a = raw ?? ({} as AiAction);
    const find = clip(a.find, 400);
    try {
      switch (a.type) {
        case "replace": {
          const replace = sanitizeAiText(clip(a.replace, 400));
          if (!find || !replace) {
            results.push({ ok: false, label: "استبدال ناقص — AI ما بعتش النصين" });
            break;
          }
          const r = findRange(root, find);
          if (!r) {
            results.push({ ok: false, label: `مش لاقي «${find}»` });
            break;
          }
          r.deleteContents();
          r.insertNode(document.createTextNode(replace));
          results.push({ ok: true, label: `«${find}» بقت «${replace}»` });
          break;
        }
        case "deleteWord": {
          if (!find) {
            results.push({ ok: false, label: "مسح كلمة ناقص — AI ما بعتش الكلمة" });
            break;
          }
          const r = findRange(root, find);
          if (!r) {
            results.push({ ok: false, label: `مش لاقي «${find}»` });
            break;
          }
          r.deleteContents();
          results.push({ ok: true, label: `شيلنا «${find}»` });
          break;
        }
        case "deleteBlock": {
          if (!find) {
            results.push({ ok: false, label: "مسح سطر ناقص — AI ما بعتش نص السطر" });
            break;
          }
          const f = normText(find);
          const blocks = listBlocks(root);
          /* بنختار أقرب سطر للمطلوب: مطابقة كاملة أو تضمين بنسبة كويسة
           * أو تشابه كلمات — عشان «السؤال التالت كله» يمشي حتى لو النص
           * منقول بفرق بسيط */
          let target: HTMLElement | null = null;
          let bestScore = 0;
          for (const b of blocks) {
            const t = normText(b.innerText || b.textContent || "");
            if (!t) continue;
            let s = 0;
            if (t === f) s = 1;
            else if (t.includes(f) && f.length >= t.length * 0.6) s = 0.95;
            else if (f.includes(t) && t.length >= f.length * 0.6) s = 0.9;
            else s = wordOverlap(t, f);
            if (s > bestScore) {
              bestScore = s;
              target = b;
            }
          }
          if (!target || bestScore < 0.7) {
            results.push({ ok: false, label: `مش لاقي سطر بـ «${find}»` });
            break;
          }
          /* الـ li أو الخلية هي وحدة الحذف الحقيقية */
          const outer =
            target.closest("li") ??
            (BLOCK_TAGS.has(target.tagName) ? target : blockOf(target));
          (outer ?? target).remove();
          results.push({ ok: true, label: `شيلنا السطر: ${find.slice(0, 60)}` });
          break;
        }
        case "color": {
          const color = clip(a.color, 20);
          if (!find || !COLOR_RE.test(color)) {
            results.push({ ok: false, label: "تلوين ناقص أو لون مش صحيح" });
            break;
          }
          const r = findRange(root, find);
          if (!r) {
            results.push({ ok: false, label: `مش لاقي «${find}»` });
            break;
          }
          const ok = wrapRange(r, { color });
          results.push(
            ok
              ? { ok: true, label: `خلّينا «${find}» باللون ${color}` }
              : { ok: false, label: `معرفتش ألوّن «${find}»` }
          );
          break;
        }
        case "bold":
        case "underline": {
          if (!find) {
            results.push({ ok: false, label: "الأمر ناقص — AI ما بعتش النص" });
            break;
          }
          const r = findRange(root, find);
          if (!r) {
            results.push({ ok: false, label: `مش لاقي «${find}»` });
            break;
          }
          const ok = wrapRange(
            r,
            a.type === "bold" ? { fontWeight: "700" } : { textDecoration: "underline" }
          );
          results.push(
            ok
              ? {
                  ok: true,
                  label: a.type === "bold" ? `عَرّضنا «${find}»` : `حطّينا خط تحت «${find}»`,
                }
              : { ok: false, label: `معرفتش أعملها على «${find}»` }
          );
          break;
        }
        case "insertAfter": {
          const text = sanitizeAiText(clip(a.text, 600));
          if (!find || !text) {
            results.push({ ok: false, label: "إدراج سطر ناقص" });
            break;
          }
          const blocks = listBlocks(root);
          const target = blocks.find((b) =>
            normText(b.innerText || b.textContent || "").includes(normText(find))
          );
          if (!target) {
            results.push({ ok: false, label: `مش لاقي السطر اللي قبل «${find}»` });
            break;
          }
          /* النص متعدد الأسطر بيتقسم فقرات — كل سطر فقرة زي المحرر بالظبط */
          const newLines = text
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 12);
          if (!newLines.length) {
            results.push({ ok: false, label: "النص الجديد فاضي بعد التنضيف" });
            break;
          }
          let anchor = target.closest("li") ?? target;
          for (const ln of newLines) {
            const p = document.createElement("p");
            p.setAttribute("dir", "auto");
            p.textContent = ln;
            anchor.parentElement?.insertBefore(p, anchor.nextSibling);
            anchor = p;
          }
          results.push({
            ok: true,
            label: `حطّينا ${newLines.length} ${newLines.length === 1 ? "سطر جديد" : "سطور جديدة"} بعد «${find.slice(0, 40)}»`,
          });
          break;
        }
        case "append": {
          const text = sanitizeAiText(clip(a.text, 600));
          const newLines = text
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 12);
          if (!newLines.length) {
            results.push({ ok: false, label: "إضافة سطر ناقص" });
            break;
          }
          for (const ln of newLines) {
            const p = document.createElement("p");
            p.setAttribute("dir", "auto");
            p.textContent = ln;
            root.appendChild(p);
          }
          results.push({ ok: true, label: `ضفنا في آخر المستند: ${newLines[0]!.slice(0, 50)}` });
          break;
        }
        case "annotateImage": {
          results.push(await annotateImageOn(root, a));
          break;
        }
        case "highlightImage": {
          results.push(await highlightImageOn(root, a));
          break;
        }
        case "editImage": {
          results.push(await editImageOn(root, a));
          break;
        }
        default:
          results.push({ ok: false, label: `نوع أمر مش معروف: ${clip(a.type, 30)}` });
      }
    } catch (e) {
      results.push({
        ok: false,
        label: `غلط في تنفيذ «${clip(a.type, 20)}»: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  }
  return results;
}
