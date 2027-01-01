"use client";

/* محرر الصورة المباشر — بيفتح فوق الصورة نفسها في الورقة، من غير أي صفحة أو
 * مربع تاني (المستخدم طلب صراحةً: «اكتب في الصوره مباشرة من غير ما دخلتني
 * علي صفحه تنيه»):
 * • دوس على أي مكان في الصورة واكتب — الكلام بيظهر قدامك وأنت بتكتب،
 *   وبياخد حجم ولون شكل الكلام اللي جنبك (لو كلمة مكتوبة بالبرنامج بياخد
 *   خصائصها بالتمام، ولو كلام مطبوع في الصورة بنقيسه من بكسلاته)
 * • اللون الأبيض هو الافتراضي، ولو المكان اللي واقف عليه فاتح بيبدأ أسود
 *   تلقائيًا عشان الكلام يبان — وكمان الكلام الحي ليه ظل خفيف فميبقاش مختفي
 * • الممحاة: حدد الجزء بمستطيل سحبة واحدة — أول ما تسيب الإيد بيتشال خالص
 *   من الصورة من غير أي لون أبيض ولا خط رمادي: المكان بيتعبّى بلون الخلفية
 *   نفسه لو موحّد، أو بتعبئة هرمية push-pull لو الخلفية متغيرة — والمعاينة
 *   بتطابق الناتج بالبكسل بالظبط
 * • «غطّي» مستطيل بلون على كلمة كاملة، «حرّك» تحديد وتحريك ومسح أي تعديل
 * • «نفس اللي قبلها» بضغطة واحدة: جلسة كتابة جاهزة جنب آخر كلمة على نفس
 *   السطر وبخصائصها بالتمام، ودبل كليك يفتح الكلام الموجود تاني في مكانه
 * كل التعديلات بترسم بإحداثيات الصورة الحقيقية (الريزوليوشن الكامل) فالنص
 * بيفضل حاد، ولما تدوس «تم» بتتحفر جوه الصورة نفسها. */

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Bold,
  Check,
  Eraser,
  MousePointer2,
  RotateCcw,
  Square,
  Trash2,
  Type,
  Wand2,
  X,
} from "lucide-react";

type Tool = "text" | "erase" | "mask" | "select";

/** جهة رسو الكلمة — شمال (افتراضي، الكانفاس بيكبر لليمين) أو يمين
 * (لما بتكتب ورا كلمة بالعربي فالكلام بيكبر لشمال بعيد عن الكلمة) */
type TextAnchor = "left" | "right";

/** نفس ستاك خطوط المستند — الكلام اللي على الصورة يبان زي الكلام في الورقة */
const FONT_STACK = `Amiri, Cairo, "Noto Naskh Arabic", sans-serif`;

/** حرف عربي؟ — عشان نعرف الكلمة الجديدة بتكبر لشمال ولا لليمين */
const AR_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** بالاتجاه RTL والخط العريض مع بعض بيطلع شكل الكلام اللي على الورقة */
function fontOf(o: { size: number; bold: boolean }): string {
  return `${o.bold ? "700 " : "400 "}${o.size}px ${FONT_STACK}`;
}

interface TextOvl {
  id: number;
  kind: "text";
  x: number;
  y: number;
  text: string;
  size: number;
  color: string;
  bg: string | null;
  bold: boolean;
  /** جهة الرسو — بتحدد الكلام بيكبر في أنهي اتجاه */
  anchor?: TextAnchor;
}

/** منطقة ممحاة واحدة — الجزء ده بيتشال خالص من الصورة (inpainting).
 * مستطيل بالريزوليوشن الكامل: المستخدم بيحدد الجزء سحبة واحدة والمعاينة
 * بتطابق الناتج بالبكسل — من غير تكرير ولا فرك */
interface EraseOvl {
  id: number;
  kind: "erase";
  x: number;
  y: number;
  w: number;
  h: number;
}

/** دايرة تغطية واحدة — نقطة ممحاة أو مستطيل تغطية */
interface Stamp {
  x: number;
  y: number;
  d: number;
}

interface MaskOvl {
  id: number;
  kind: "mask";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  /** لو التغطية بفرشاة الممحاة — دواير على طول المسار بدل المستطيل */
  stamps?: Stamp[];
}

type Ovl = TextOvl | MaskOvl | EraseOvl;

/** خصائص الكتابة اللي بيتورّثها الكلام الجديد من الكلمة اللي قبله */
interface TextPropsInherit {
  size: number;
  color: string;
  bg: string | null;
  bold: boolean;
}

/** جلسة كتابة حية — contentEditable فوق الكانفاس في نفس المكان */
interface EditSession extends TextPropsInherit {
  seq: number;
  isNew: boolean;
  id?: number;
  x: number;
  y: number;
  value: string;
  anchor: TextAnchor;
}

const TEXT_COLORS = [
  /* الأبيض أول حاجة — هو الافتراضي زي ما المستخدم طلب */
  "#ffffff", "#111111", "#374151", "#6b7280", "#d1d5db", "#78350f", "#b45309",
  "#dc2626", "#991b1b", "#ea580c", "#fb923c", "#f59e0b", "#fbbf24", "#fef08a",
  "#166534", "#16a34a", "#65a30d", "#a3e635", "#4ade80", "#0c4a6e", "#1d4ed8",
  "#0284c7", "#38bdf8", "#7c3aed", "#a78bfa", "#c026d3", "#db2777", "#f472b6",
];
/* أبيض الأول — تغطية المستندات الممسوحة بتبقى زي ورقة المستند */
const MASK_COLORS = ["#ffffff", "#f5efe0", "#000000", "#e5e7eb"];

/** تنبيه التباين التلقائي — مرة واحدة في عمر الصفحة بس */
let toldContrast = false;

/* ---------- مطابقة خط الأساس بين الكتابة الحية والكانفاس ----------
 * ده كان سبب «الكلمة بتتحرك من مكانها بعد ما بتكتبها»:
 * • العنصر الحي (contentEditable) بيحط السطر بقواعد CSS: ارتفاع صندوق السطر
 *   1.35×الحجم، والحروف بتنزل نص الفرق بين صندوق السطر ومقاسات الخط الحقيقية
 *   (نص-leading) — وخطوط عربية زي Amiri ليها صعود وهبوط أكبر من حجم الخط
 *   فالفرق بيطلع كبير.
 * • الكانفاس كان بيرسم بـ textBaseline="top" — وده بيحط أعلى مربع الحرف
 *   مش نفس مكان سطر CSS فالكلمة كانت بتقفز أول ما تتحفظ.
 * الحل: بنقيس صعود وهبوط الخط الفعلي (fontBoundingBoxAscent/Descent) وبنحسب
 * إزاحة خط الأساس بنفس معادلة CSS بالظبط، فالمرسوم يطابق الحي بالبكسل. */
const baselineCache = new Map<string, number>();
function baselineOffsetOf(
  ctx: CanvasRenderingContext2D,
  size: number,
  bold: boolean,
  lineH: number
): number {
  const key = `${document.fonts.status}|${size}|${bold ? 1 : 0}|${Math.round(lineH * 100)}`;
  const hit = baselineCache.get(key);
  if (hit != null) return hit;
  ctx.font = fontOf({ size, bold });
  const m = ctx.measureText("Agسلام12");
  const asc = m.fontBoundingBoxAscent ?? size;
  const desc = m.fontBoundingBoxDescent ?? size * 0.3;
  /* نفس معادلة CSS: نص-الـleading + الصعود = مكان خط الأساس من أول السطر */
  const off = (lineH - (asc + desc)) / 2 + asc;
  baselineCache.set(key, off);
  return off;
}

/** صندوق أي تعديل بإحداثيات الصورة الحقيقية — للتحديد بالنقلة وللإطار */
function ovlBox(
  o: Ovl,
  ctx: CanvasRenderingContext2D
): { x: number; y: number; w: number; h: number } {
  if (o.kind === "mask") {
    if (o.stamps) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const s of o.stamps) {
        minX = Math.min(minX, s.x - s.d / 2);
        minY = Math.min(minY, s.y - s.d / 2);
        maxX = Math.max(maxX, s.x + s.d / 2);
        maxY = Math.max(maxY, s.y + s.d / 2);
      }
      return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    }
    return { x: o.x, y: o.y, w: o.w, h: o.h };
  }
  if (o.kind === "erase") {
    return { x: o.x, y: o.y, w: o.w, h: o.h };
  }
  ctx.font = fontOf(o);
  const lines = o.text.split("\n");
  let maxW = 0;
  for (const ln of lines) maxW = Math.max(maxW, ctx.measureText(ln || " ").width);
  const x = o.anchor === "right" ? o.x - maxW : o.x;
  return { x, y: o.y, w: maxW, h: lines.length * o.size * 1.35 };
}

/* ---------- المحو الحقيقي (inpainting) ----------
 * الجزء المحدد بيتشال خالص من الصورة ومكانه بيتعبّى من الخلفية اللي حوالينه:
 * • لو الخلفية لون واحد تقريبًا (ورق مستندات وسكان) — بنملّي بلون الخلفية
 *   نفسه: نتيجة نضيفة من غير أي خطوط ولا مواجع
 * • لو الخلفية صورة/متدرجة — تعبئة هرمية push-pull: بننزل بمستويات أخشن
 *   وأخشن وبنرجع بالعكس، فالحفرة بتتملّى بانسيابية من غير الخطوط الرمادية
 *   اللي كانت بتظهر مع التعبئة الموجية القديمة
 * والحفرة نفسها بتنفخ 2px قبل التعبئة عشان تبلع حواف الحروف الناعمة
 * اللي بتسيب شبح رفيع لو ما اتشالتش */

/** تمريرة تنعيم 3×3 جوّه الحفرة بس — بتنعّم مواجع التعبئة */
function blurHolePass(
  from: Uint8ClampedArray,
  to: Uint8ClampedArray,
  hole: Uint8Array,
  ew: number,
  eh: number
) {
  for (let y = 0; y < eh; y += 1) {
    for (let x = 0; x < ew; x += 1) {
      const i = y * ew + x;
      if (!hole[i]) {
        to[i * 4] = from[i * 4];
        to[i * 4 + 1] = from[i * 4 + 1];
        to[i * 4 + 2] = from[i * 4 + 2];
        to[i * 4 + 3] = from[i * 4 + 3];
        continue;
      }
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= eh) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= ew) continue;
          const j = ny * ew + nx;
          r += from[j * 4];
          g += from[j * 4 + 1];
          b += from[j * 4 + 2];
          n += 1;
        }
      }
      to[i * 4] = r / n;
      to[i * 4 + 1] = g / n;
      to[i * 4 + 2] = b / n;
      to[i * 4 + 3] = 255;
    }
  }
}

/** متوسط لون الخلفية الموحدة حوالين الحفرة — لو الورق لونه واحد بنرجع اللون،
 * ولو الخلفية فيها تفاصيل كتير بنرجع null (نستعمل التعبئة الهرمية) */
function uniformBgColor(
  d: Uint8ClampedArray,
  known: Uint8Array
): { r: number; g: number; b: number } | null {
  let n = 0;
  const hist = new Uint32Array(256);
  for (let i = 0; i < known.length; i += 1) {
    if (!known[i]) continue;
    const j = i * 4;
    const lum = 0.2126 * d[j]! + 0.7152 * d[j + 1]! + 0.0722 * d[j + 2]!;
    hist[Math.min(255, Math.round(lum))]! += 1;
    n += 1;
  }
  if (!n) return null;
  let medLum = 0;
  let acc = 0;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v]!;
    if (acc >= n / 2) {
      medLum = v;
      break;
    }
  }
  let r = 0;
  let g = 0;
  let b = 0;
  let cnt = 0;
  for (let i = 0; i < known.length; i += 1) {
    if (!known[i]) continue;
    const j = i * 4;
    const lum = 0.2126 * d[j]! + 0.7152 * d[j + 1]! + 0.0722 * d[j + 2]!;
    if (Math.abs(lum - medLum) <= 26) {
      r += d[j]!;
      g += d[j + 1]!;
      b += d[j + 2]!;
      cnt += 1;
    }
  }
  if (!cnt || cnt / n < 0.8) return null;
  return { r: r / cnt, g: g / cnt, b: b / cnt };
}

/** تعبئة هرمية push-pull — بديل التعبئة الموجية: بنبني هرم مستويات أخشن
 * (كل مستوى نص مقاس اللي قبله)، القمة بتتملّى من المعروف، وبنرجع لتحت
 * بنعينة bilinear — النتيجة انسيابية من غير الخطوط الرمادية اللي كانت
 * بتظهر لما الموجات بتسحب لون الحروف المجاورة جوّه الحفرة */
function pushPullFill(
  d: Uint8ClampedArray,
  hole: Uint8Array,
  ew: number,
  eh: number
) {
  interface Lvl {
    w: number;
    h: number;
    r: Float32Array;
    g: Float32Array;
    b: Float32Array;
    known: Uint8Array;
  }
  const mk = (w: number, h: number): Lvl => ({
    w,
    h,
    r: new Float32Array(w * h),
    g: new Float32Array(w * h),
    b: new Float32Array(w * h),
    known: new Uint8Array(w * h),
  });
  const levels: Lvl[] = [mk(ew, eh)];
  const l0 = levels[0]!;
  for (let i = 0; i < hole.length; i += 1) {
    if (hole[i]) continue;
    l0.known[i] = 1;
    l0.r[i] = d[i * 4]!;
    l0.g[i] = d[i * 4 + 1]!;
    l0.b[i] = d[i * 4 + 2]!;
  }
  /* PUSH: مستويات أخشن وأخشن — متوسط البكسلات المعروفة بس */
  for (;;) {
    const p = levels[levels.length - 1]!;
    if (p.w <= 1 && p.h <= 1) break;
    const lvl = mk(Math.max(1, Math.ceil(p.w / 2)), Math.max(1, Math.ceil(p.h / 2)));
    for (let y = 0; y < lvl.h; y += 1) {
      for (let x = 0; x < lvl.w; x += 1) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let c = 0;
        for (let dy = 0; dy < 2; dy += 1) {
          const sy = y * 2 + dy;
          if (sy >= p.h) continue;
          for (let dx = 0; dx < 2; dx += 1) {
            const sx = x * 2 + dx;
            if (sx >= p.w) continue;
            const si = sy * p.w + sx;
            if (!p.known[si]) continue;
            sr += p.r[si]!;
            sg += p.g[si]!;
            sb += p.b[si]!;
            c += 1;
          }
        }
        if (c > 0) {
          const i = y * lvl.w + x;
          lvl.r[i] = sr / c;
          lvl.g[i] = sg / c;
          lvl.b[i] = sb / c;
          lvl.known[i] = 1;
        }
      }
    }
    levels.push(lvl);
  }
  /* لو القمة كلها مجهولة (حفرة بتغطي المنطقة كلها) — متوسط المعروف العام */
  const top = levels[levels.length - 1]!;
  if (!top.known[0]) {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let c = 0;
    for (let i = 0; i < l0.known.length; i += 1) {
      if (!l0.known[i]) continue;
      sr += l0.r[i]!;
      sg += l0.g[i]!;
      sb += l0.b[i]!;
      c += 1;
    }
    if (c > 0) {
      top.r[0] = sr / c;
      top.g[0] = sg / c;
      top.b[0] = sb / c;
      top.known[0] = 1;
    }
  }
  /* PULL: رجوع من الأخشن للأدق — كل بكسل مجهول بياخد bilinear من اللي فوقه */
  for (let li = levels.length - 1; li > 0; li -= 1) {
    const cur = levels[li]!;
    const par = levels[li - 1]!;
    for (let y = 0; y < par.h; y += 1) {
      for (let x = 0; x < par.w; x += 1) {
        const i = y * par.w + x;
        if (par.known[i]) continue;
        const gx = (x + 0.5) / 2 - 0.5;
        const gy = (y + 0.5) / 2 - 0.5;
        const x0 = Math.max(0, Math.min(cur.w - 1, Math.floor(gx)));
        const x1 = Math.min(cur.w - 1, x0 + 1);
        const y0 = Math.max(0, Math.min(cur.h - 1, Math.floor(gy)));
        const y1 = Math.min(cur.h - 1, y0 + 1);
        const fx = Math.max(0, Math.min(1, gx - x0));
        const fy = Math.max(0, Math.min(1, gy - y0));
        const i00 = y0 * cur.w + x0;
        const i10 = y0 * cur.w + x1;
        const i01 = y1 * cur.w + x0;
        const i11 = y1 * cur.w + x1;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        par.r[i] =
          cur.r[i00]! * w00 + cur.r[i10]! * w10 + cur.r[i01]! * w01 + cur.r[i11]! * w11;
        par.g[i] =
          cur.g[i00]! * w00 + cur.g[i10]! * w10 + cur.g[i01]! * w01 + cur.g[i11]! * w11;
        par.b[i] =
          cur.b[i00]! * w00 + cur.b[i10]! * w10 + cur.b[i01]! * w01 + cur.b[i11]! * w11;
        par.known[i] = 1;
      }
    }
  }
  for (let i = 0; i < hole.length; i += 1) {
    if (!hole[i]) continue;
    d[i * 4] = l0.r[i]!;
    d[i * 4 + 1] = l0.g[i]!;
    d[i * 4 + 2] = l0.b[i]!;
    d[i * 4 + 3] = 255;
  }
}

/** محو حقيقي: المنطقة المحددة في الماسك بتتشال خالص وبتتعبّى من حواليها */
function healHole(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  bw: number,
  bh: number,
  mask: Uint8Array
) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  if (bw <= 0 || bh <= 0 || x0 > W - 1 || y0 > H - 1) return;
  /* مساحة أوسع حوالين الحفرة عشان العينة اللي بنعتمد عليها تبقى كافية */
  const ex0 = Math.max(0, x0 - 14);
  const ey0 = Math.max(0, y0 - 14);
  const ex1 = Math.min(W - 1, x0 + bw - 1 + 14);
  const ey1 = Math.min(H - 1, y0 + bh - 1 + 14);
  const ew = ex1 - ex0 + 1;
  const eh = ey1 - ey0 + 1;
  const snap = ctx.getImageData(ex0, ey0, ew, eh);
  const d = snap.data;
  const hole = new Uint8Array(ew * eh);
  let unknown = 0;
  for (let y = 0; y < bh; y += 1) {
    const gy = y0 + y - ey0;
    if (gy < 0 || gy >= eh) continue;
    for (let x = 0; x < bw; x += 1) {
      const gx = x0 + x - ex0;
      if (gx < 0 || gx >= ew) continue;
      if (mask[y * bw + x]) {
        hole[gy * ew + gx] = 1;
        unknown += 1;
      }
    }
  }
  if (!unknown) return;
  /* نفخ الحفرة 2px — بتبلع حواف الحروف الناعمة اللي حوالين الجزء المحدود،
   * دي كانت بتسيب شبح رمادي رفيع (زي خط) بعد التعبئة */
  const grown = hole.slice();
  for (let y = 0; y < eh; y += 1) {
    for (let x = 0; x < ew; x += 1) {
      if (!grown[y * ew + x]) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= eh) continue;
        for (let dx = -2; dx <= 2; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= ew) continue;
          const j = ny * ew + nx;
          if (!hole[j]) {
            hole[j] = 1;
            unknown += 1;
          }
        }
      }
    }
  }
  void grown;
  const known = new Uint8Array(ew * eh);
  for (let i = 0; i < known.length; i += 1) known[i] = hole[i] ? 0 : 1;
  /* اختيار طريقة التعبئة: خلفية موحدة (ورق) = لون الخلفية نفسه،
   * وخلفية متغيرة (صورة) = تعبئة هرمية من غير خطوط */
  const bg = uniformBgColor(d, known);
  if (bg) {
    for (let i = 0; i < hole.length; i += 1) {
      if (!hole[i]) continue;
      d[i * 4] = bg.r;
      d[i * 4 + 1] = bg.g;
      d[i * 4 + 2] = bg.b;
      d[i * 4 + 3] = 255;
    }
  } else {
    pushPullFill(d, hole, ew, eh);
  }
  /* تمريرتين تنعيم جوّه الحفرة بس — بيهمّش حد التعبئة في الخلفية */
  const tmp = new Uint8ClampedArray(d.length);
  blurHolePass(d, tmp, hole, ew, eh);
  blurHolePass(tmp, d, hole, ew, eh);
  ctx.putImageData(snap, ex0, ey0);
}

/** محو مستطيل محدد سحبة واحدة — الماسك هو المستطيل نفسه (بنفخه جوه
 * healHole بـ2px) وبعدها تعبئة من حواليين من غير أي لون أبيض */
function healRect(
  ctx: CanvasRenderingContext2D,
  r: { x: number; y: number; w: number; h: number }
) {
  const bx0 = Math.max(0, Math.floor(r.x));
  const by0 = Math.max(0, Math.floor(r.y));
  const bx1 = Math.min(ctx.canvas.width - 1, Math.ceil(r.x + r.w) - 1);
  const by1 = Math.min(ctx.canvas.height - 1, Math.ceil(r.y + r.h) - 1);
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;
  if (bw <= 0 || bh <= 0) return;
  const mask = new Uint8Array(bw * bh);
  mask.fill(1);
  healHole(ctx, bx0, by0, bw, bh, mask);
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** ظبط مقاس كانفاس بالريزوليوشن المطلوب — دالة خارجية عشان القاعدة
 * react-hooks/immutability ما تعترضش على تعديل الكانفاس جوه الـhooks */
function fitCanvas(cv: HTMLCanvasElement, w: number, h: number): void {
  if (cv.width !== w) cv.width = w;
  if (cv.height !== h) cv.height = h;
}

/** هندسة عرض الصورة جوه صندوقها — زي object-fit بالظبط.
 * صفحات الـ PDF بتتعرف بـ object-fit: contain (الصورة بتتظبط جوه الصندوق
 * وبيبقى حواف فاضية لو الشكل مختلف) — وده كان سبب «الكلمة اتحركت من
 * مكانها بعد ما اتحفظت»: الكانفاس كان بيتعرض مشدود على الصندوق كله بينما
 * الصورة نفسها متظبطة بـ contain — فالكلمة بتتسجل في بكسل طبيعي غلط.
 * بنرجّع مقياس المحتوى الحقيقي وإزاحته جوه الصندوق عشان الرسم والكتابة
 * والحفظ كلهم يمشوا على نفس الخريطة — اللي انت شايفه هو اللي هيتحفظ */
function containGeom(
  boxW: number,
  boxH: number,
  natW: number,
  natH: number,
  fit: string
): { scale: number; ox: number; oy: number } {
  if (!boxW || !boxH || !natW || !natH) {
    return { scale: 1, ox: 0, oy: 0 };
  }
  if (fit === "contain") {
    const s = Math.min(boxW / natW, boxH / natH);
    return { scale: s, ox: (boxW - natW * s) / 2, oy: (boxH - natH * s) / 2 };
  }
  if (fit === "cover") {
    const s = Math.max(boxW / natW, boxH / natH);
    return { scale: s, ox: (boxW - natW * s) / 2, oy: (boxH - natH * s) / 2 };
  }
  if (fit === "none") {
    return { scale: 1, ox: (boxW - natW) / 2, oy: (boxH - natH) / 2 };
  }
  if (fit === "scale-down") {
    const s = Math.min(1, boxW / natW, boxH / natH);
    return { scale: s, ox: (boxW - natW * s) / 2, oy: (boxH - natH * s) / 2 };
  }
  return { scale: boxW / natW, ox: 0, oy: 0 }; /* fill */
}

export default function ImageInlineEditor({
  img,
  seq,
  startPt,
  scrollEl,
  onSave,
  onClose,
}: {
  img: HTMLImageElement | null;
  seq: number;
  startPt: { x: number; y: number } | null;
  scrollEl: HTMLElement | null;
  onSave: (dataUrl: string) => void;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const editElRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const sampleRef = useRef<HTMLCanvasElement | null>(null);
  /* كانفاس مخفي فيه الصورة بعد كل المحوات — المرجع اللي بنرسم منه
   * عشان المنطقة الممسوحة تختفي فورًا من الشاشة مش بس من الملف */
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const baseSigRef = useRef<string>("");
  const histRef = useRef<Ovl[][]>([]);
  const nextIdRef = useRef(1);
  const nextSeqRef = useRef(1);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const rectRef = useRef<Rect | null>(null);
  const natRef = useRef<{ w: number; h: number } | null>(null);
  const ovlsRef = useRef<Ovl[]>([]);
  const editingRef = useRef<EditSession | null>(null);
  const dragRef = useRef<
    | null
    | { mode: "move" | "mask" | "erase"; startX: number; startY: number; grabX: number; grabY: number; id?: number }
  >(null);
  const eraseRectRef = useRef<null | { x: number; y: number; w: number; h: number }>(null);
  const maskPreviewRef = useRef<null | { x: number; y: number; w: number; h: number }>(null);
  /* نقطة دبل كليك بإحداثيات الصورة الحقيقية — أول ما الصورة تتهيأ بنبدأ
   * جلسة الكتابة من هنا (الكيرت جاهز يكتب على طول) */
  const pendingPtRef = useRef<{ x: number; y: number } | null>(null);
  /* آخر نسخة من الحفظ والإغلاق — عشان معالجات window (الضغط بره / الكيبورد)
   * تقرا النسخة الأخيرة من غير ما تعيد تسجيل نفسها */
  const saveRef = useRef<() => void>(() => {});
  const closeRef = useRef<() => void>(() => {});

  const [rect, setRect] = useState<Rect | null>(null);
  /* هندسة المحتوى الحقيقي جوه صندوق الصورة — بتتحدث مع أي تغيير في مقاس الصندوق */
  const [geom, setGeom] = useState<{ scale: number; ox: number; oy: number }>({
    scale: 0,
    ox: 0,
    oy: 0,
  });
  const fitRef = useRef("fill");
  const geomKeyRef = useRef("");
  const [natSize, setNatSize] = useState<{ w: number; h: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [ovls, setOvls] = useState<Ovl[]>([]);
  const [selId, setSelId] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>("text");
  const [editing, setEditing] = useState<EditSession | null>(null);
  const [txtSize, setTxtSize] = useState(28);
  /* الأبيض افتراضي — طلب صريح من المستخدم، وبينفع على الصور الغامقة */
  const [txtColor, setTxtColor] = useState("#ffffff");
  const [txtBold, setTxtBold] = useState(false);
  const [txtBg, setTxtBg] = useState<string | null>(null);
  const [brushSize, setBrushSize] = useState(30);
  const [maskColor, setMaskColor] = useState("#ffffff");
  const [maskPreview, setMaskPreview] = useState<
    null | { x: number; y: number; w: number; h: number }
  >(null);
  const [erasePreview, setErasePreview] = useState<null | {
    x: number;
    y: number;
    w: number;
    h: number;
  }>(null);
  const [barH, setBarH] = useState(96);

  /* آخر نسخة من الإغلاق — بتتحدّث في effect مش في الرندر */
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  /* ---------- التتبع اللحظي لمكان الصورة في الشاشة ----------
   * المحرر بيغطي الصورة بالظبط — لتحريك rAF خفيف بينقص أي تغيير
   * (سكرول، تقريب، إعادة ترتيب) والطبقة تفضل ملزوقة بالصورة */
  useEffect(() => {
    if (!img) return;
    imgRef.current = img;
    let raf = 0;
    let last = "";
    const loop = () => {
      if (!img.isConnected) {
        closeRef.current();
        return;
      }
      const r = img.getBoundingClientRect();
      const key = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
      if (key !== last) {
        last = key;
        const nr = { x: r.left, y: r.top, w: r.width, h: r.height };
        rectRef.current = nr;
        setRect(nr);
        const nat = natRef.current;
        if (nat && nr.w > 0 && nr.h > 0) {
          const g = containGeom(nr.w, nr.h, nat.w, nat.h, fitRef.current);
          const gk = `${g.scale.toFixed(5)},${Math.round(g.ox)},${Math.round(g.oy)}`;
          if (gk !== geomKeyRef.current) {
            geomKeyRef.current = gk;
            setGeom(g);
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [img, seq]);

  /* ---------- تحميل مقاس الصورة الحقيقي + تجهيز أول جلسة كتابة ---------- */
  useEffect(() => {
    if (!img) return;
    let alive = true;
    const init = () => {
      if (!alive) return;
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        toast.error("معرفتش أفتح الصورة دي — جرّب صورة تانية");
        closeRef.current();
        return;
      }
      natRef.current = { w, h };
      setNatSize({ w, h });
      /* object-fit الحقيقي بتاع الصورة — صفحات الـ PDF contain وغيرها fill */
      fitRef.current = (window.getComputedStyle(img).objectFit || "fill").trim();
      setTxtSize(Math.max(16, Math.min(72, Math.round(h / 40))));
      setBrushSize(Math.max(14, Math.round(h / 40)));
      setReady(true);
      /* دبل كليك على مكان في الصورة → جلسة كتابة تبدأ من هناك على طول */
      const rc = img.getBoundingClientRect();
      rectRef.current = { x: rc.left, y: rc.top, w: rc.width, h: rc.height };
      const g0 = containGeom(rc.width, rc.height, w, h, fitRef.current);
      geomKeyRef.current = `${g0.scale.toFixed(5)},${Math.round(g0.ox)},${Math.round(g0.oy)}`;
      setGeom(g0);
      if (startPt && g0.scale > 0) {
        /* الضغطة بتتحول لإحداثيات الصورة الحقيقية — ولو وقعت على حافة
         * فاضية (letterbox) بتتقص على أقرب نقطة جوه المحتوى */
        const nx = Math.max(0, Math.min(w, (startPt.x - rc.left - g0.ox) / g0.scale));
        const ny = Math.max(0, Math.min(h, (startPt.y - rc.top - g0.oy) / g0.scale));
        pendingPtRef.current = { x: nx, y: ny };
      }
    };
    if (img.complete && img.naturalWidth) {
      const t = setTimeout(init, 0);
      return () => {
        alive = false;
        clearTimeout(t);
      };
    }
    img.addEventListener("load", init, { once: true });
    img.addEventListener("error", () => {
      if (!alive) return;
      toast.error("معرفتش أفتح الصورة دي — جرّب صورة تانية");
      closeRef.current();
    }, { once: true });
    return () => {
      alive = false;
    };
  }, [img, seq, startPt]);

  /* ---------- إدارة التعديلات ---------- */

  const applyOvls = useCallback((next: Ovl[]) => {
    ovlsRef.current = next;
    setOvls(next);
  }, []);

  const pushHist = useCallback(() => {
    histRef.current.push(ovlsRef.current.map((o) => ({ ...o })));
    if (histRef.current.length > 60) histRef.current.shift();
  }, []);

  const undo = useCallback(() => {
    const prev = histRef.current.pop();
    if (!prev) return;
    applyOvls(prev);
    setSelId(null);
  }, [applyOvls]);

  const deleteSelected = useCallback(() => {
    if (selId == null) return;
    pushHist();
    applyOvls(ovlsRef.current.filter((o) => o.id !== selId));
    setSelId(null);
  }, [selId, pushHist, applyOvls]);

  const patchSel = useCallback(
    (patch: Partial<TextOvl>) => {
      applyOvls(
        ovlsRef.current.map((o) => (o.id === selId && o.kind === "text" ? { ...o, ...patch } : o))
      );
    },
    [selId, applyOvls]
  );

  /* ---------- الكتابة المباشرة ---------- */

  /** سطوع الخلفية تحت النقطة (0 = أسود، 255 = أبيض) — عشان الكتابة متبقاش مخفية.
   * لو الكانفاس م tainted بنرجّع null ونبقى على الأبيض الافتراضي */
  const bgLumAt = useCallback((p: { x: number; y: number }): number | null => {
    const im = imgRef.current;
    const nat = natRef.current;
    if (!im || !nat) return null;
    try {
      if (!sampleRef.current) sampleRef.current = document.createElement("canvas");
      const c = sampleRef.current;
      c.width = 8;
      c.height = 8;
      const cx = c.getContext("2d");
      if (!cx) return null;
      const s = Math.max(10, Math.round(nat.h * 0.02));
      cx.clearRect(0, 0, 8, 8);
      cx.drawImage(im, p.x - s / 2, p.y - s / 2, s, s, 0, 0, 8, 8);
      const d = cx.getImageData(0, 0, 8, 8).data;
      let lum = 0;
      for (let i = 0; i < 64; i += 1) {
        lum += 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
      }
      return lum / 64;
    } catch {
      return null;
    }
  }, []);

  /** قياس خصائص الكلام المطبوع في الصورة نفسها من بكسلاته — لما بتكتب
   * جنب كلمة مطبوعة (مش مكتوبة بالبرنامج) بنقيس ارتفاع الحروف ولونها
   * حوالين النقطة، فالكلمة الجديدة تطلع بنفس الحجم واللون والشكل.
   * بترجع null لو مفيش حروف واضحة حوالين النقطة */
  const sampleTextStyleAt = useCallback(
    (p: { x: number; y: number }): { size: number; color: string } | null => {
      const im = imgRef.current;
      const nat = natRef.current;
      if (!im || !nat) return null;
      try {
        if (!sampleRef.current) sampleRef.current = document.createElement("canvas");
        const c = sampleRef.current;
        const w = 480;
        const h = 120;
        c.width = w;
        c.height = h;
        const cx = c.getContext("2d");
        if (!cx) return null;
        cx.clearRect(0, 0, w, h);
        /* نافذة القياس: سطر تقريبًا حوالين النقطة بإحداثيات الصورة الحقيقية */
        const sx = Math.max(0, Math.min(nat.w - 8, Math.round(p.x - w / 2)));
        const sy = Math.max(0, Math.min(nat.h - 8, Math.round(p.y - h / 2)));
        const sw = Math.min(w, nat.w - sx);
        const sh = Math.min(h, nat.h - sy);
        if (sw < 40 || sh < 24) return null;
        cx.drawImage(im, sx, sy, sw, sh, 0, 0, sw, sh);
        const d = cx.getImageData(0, 0, sw, sh).data;
        /* سطوع الخلفية: متوسط حواف النافذة (فوق وتحت) — الحروف في النص */
        let bgSum = 0;
        let bgN = 0;
        const edgeRow = (y: number) => {
          for (let x = 0; x < sw; x += 2) {
            const i = (y * sw + x) * 4;
            bgSum += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
            bgN += 1;
          }
        };
        for (let y = 0; y < Math.min(8, sh); y += 1) edgeRow(y);
        for (let y = Math.max(0, sh - 8); y < sh; y += 1) edgeRow(y);
        if (!bgN) return null;
        const bgLum = bgSum / bgN;
        /* بكسلات الحروف: مختلفة عن الخلفية بدرجة واضحة */
        let tr = 0;
        let tg = 0;
        let tb = 0;
        let tn = 0;
        const rowCount = new Int32Array(sh);
        for (let y = 0; y < sh; y += 1) {
          for (let x = 0; x < sw; x += 1) {
            const i = (y * sw + x) * 4;
            const lum = 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
            if (Math.abs(lum - bgLum) <= 60) continue;
            rowCount[y]! += 1;
            if (tn < 4000) {
              tr += d[i]!;
              tg += d[i + 1]!;
              tb += d[i + 2]!;
              tn += 1;
            }
          }
        }
        /* سطر الحروف: أول وآخر صف فيه حروف كفاية */
        let first = -1;
        let last = -1;
        const minRow = Math.max(2, Math.round(sw * 0.008));
        for (let y = 0; y < sh; y += 1) {
          if (rowCount[y]! >= minRow) {
            if (first < 0) first = y;
            last = y;
          }
        }
        if (first < 0 || last - first < 6 || tn < 120) return null;
        const glyphH = last - first + 1;
        /* ارتفاع الحروف ≈ 72% من حجم الخط (الكابيتال/الأسانسيّن) */
        const size = Math.max(12, Math.min(90, Math.round(glyphH * 1.35)));
        const hex = (v: number) =>
          Math.max(0, Math.min(255, Math.round(v)))
            .toString(16)
            .padStart(2, "0");
        return { size, color: `#${hex(tr / tn)}${hex(tg / tn)}${hex(tb / tn)}` };
      } catch {
        return null;
      }
    },
    []
  );

  const startEditing = useCallback((s: EditSession) => {
    editingRef.current = s;
    setEditing(s);
    setSelId(null);
  }, []);

  /** خصائص الكلمة الحالية تبقى هي خصائص «الكلمة اللي قبلها» الجاية */
  const inheritDefaults = useCallback((es: EditSession) => {
    setTxtSize(es.size);
    setTxtColor(es.color);
    setTxtBold(es.bold);
    setTxtBg(es.bg);
  }, []);

  /** فتح جلسة كتابة جديدة في نقطة — مع تباين تلقائي: الأبيض افتراضي،
   * ولو الخلفية تحت النقطة فاتحة بيبدأ أسود عشان الكلام يبان فورًا.
   * الدوس جنب أي كلمة مكتوبة على نفس السطر = الكتابة بتبدأ جمبه على طول،
   * وبتاخد خصائصها بالظبط (حجم وخط ولون وسمك) زي ما المستخدم طلب.
   * ولو مفيش كلمة مكتوبة والدوس جنب كلام مطبوع في الصورة نفسها،
   * بنقيس حجم ولون الحروف المطبوعة من بكسلاتها فالكلمة الجديدة تطلع
   * بنفس شكل الكلام اللي قبلها */
  const startSessionAt = useCallback(
    (p: { x: number; y: number }) => {
      const nat = natRef.current;
      if (!nat) return;
      /* أقرب كلمة مكتوبة؟ لو موجودة بناخد خصائصها بالظبط */
      let near: TextOvl | null = null;
      let bestD = Infinity;
      for (const o of ovlsRef.current) {
        if (o.kind !== "text") continue;
        const dx = p.x - o.x;
        const dy = p.y - o.y;
        const d = dy * dy * 9 + dx * dx;
        if (d < bestD) {
          bestD = d;
          near = o;
        }
      }
      let color = "#ffffff";
      let estSize: number | null = null;
      let pos = { x: p.x, y: p.y };
      let anchor: TextAnchor = "left";
      if (near) {
        color = near.color;
        /* لو الدوس حصل جنب الكلمة على نفس السطر — نبدأ جمبه على طول:
         * شمال الكلمة = كمل وراها (كلام بيكبر لشمال، رسو يمين)،
         * يمين الكلمة = ابدأ قبلها (كلام بيكبر لليمين بعيد عنها) */
        const ctx = canvasRef.current?.getContext("2d");
        const b = ctx ? ovlBox(near, ctx) : { x: near.x, y: near.y, w: 40, h: 40 };
        const band = near.size * 1.1;
        const sameLine = p.y >= b.y - band && p.y <= b.y + b.h + band;
        const gap = Math.max(6, near.size * 0.18);
        const nearEdge = Math.min(Math.abs(p.x - b.x), Math.abs(p.x - (b.x + b.w)));
        if (sameLine && nearEdge < near.size * 3.5) {
          if (p.x < b.x) {
            pos = { x: Math.max(2, b.x - gap), y: b.y };
            anchor = "right";
          } else if (p.x > b.x + b.w) {
            pos = { x: Math.min(nat.w - 2, b.x + b.w + gap), y: b.y };
            anchor = "left";
          }
        }
      } else {
        /* مفيش كلمة مكتوبة جنبها — بنقيس الكلام المطبوع في الصورة نفسها:
         * لو في حروف حوالين النقطة بناخد حجمها ولونها عشان الكلمة الجديدة
         * تطلع بنفس شكل الكلام اللي قبلها (طلب المستخدم بالحرف) */
        const est = sampleTextStyleAt(p);
        if (est) {
          color = est.color;
          estSize = est.size;
        } else {
          /* ولا حروف ولا كلمة — تباين تلقائي حسب سطوع الخلفية:
           * أبيض على الغامق (الافتراضي)، وأسود على الفاتح عشان يبان */
          const lum = bgLumAt(p);
          if (lum != null && lum > 145) {
            color = "#111111";
            if (!toldContrast) {
              toldContrast = true;
              toast.info(
                "اللون الأبيض هو الافتراضي — بس المكان ده فاتح فبدأنا أسود عشان الكلام يبان. تقدر تغيّر اللون من شريط الصورة"
              );
            }
          }
        }
      }
      startEditing({
        seq: nextSeqRef.current++,
        isNew: true,
        x: Math.round(pos.x),
        y: Math.round(pos.y),
        value: "",
        anchor,
        size: near ? near.size : (estSize ?? txtSize),
        bg: near ? near.bg : txtBg,
        bold: near ? near.bold : txtBold,
        color,
      });
    },
    [bgLumAt, sampleTextStyleAt, txtSize, txtBg, txtBold, startEditing]
  );

  /* دبل كليك على مكان في الصورة → أول ما تجهز بنبدأ الكتابة من نفس النقطة */
  useEffect(() => {
    if (!ready) return;
    const p = pendingPtRef.current;
    if (!p) return;
    pendingPtRef.current = null;
    startSessionAt(p);
  }, [ready, startSessionAt]);

  /** خلاص الكتابة: بيرجّع القايمة الجديدة (أو null لو مفيش جلسة) —
   * refs بتتحدث فورًا عشان الحفظ يقرا النسخة النهائية قبل رندر React */
  const commitEditing = useCallback((): Ovl[] | null => {
    const es = editingRef.current;
    if (!es) return null;
    editingRef.current = null;
    setEditing(null);
    const raw = editElRef.current?.innerText ?? es.value ?? "";
    const text = raw
      .replace(/\r/g, "")
      .replace(/\u00a0/g, " ")
      .replace(/\n+$/, "")
      .replace(/^\n+/, "");
    setSelId(null);
    if (!text.trim()) {
      /* فضّي كلمة موجودة = شيلها من الصورة */
      if (!es.isNew && es.id != null) {
        pushHist();
        applyOvls(ovlsRef.current.filter((o) => o.id !== es.id));
        return ovlsRef.current;
      }
      return null;
    }
    pushHist();
    if (es.isNew) {
      const id = nextIdRef.current;
      nextIdRef.current += 1;
      applyOvls([
        ...ovlsRef.current,
        {
          id,
          kind: "text",
          x: Math.round(es.x),
          y: Math.round(es.y),
          text,
          size: es.size,
          color: es.color,
          bg: es.bg,
          bold: es.bold,
          anchor: es.anchor ?? "left",
        },
      ]);
    } else {
      applyOvls(
        ovlsRef.current.map((o) =>
          o.id === es.id && o.kind === "text"
            ? { ...o, text, size: es.size, color: es.color, bg: es.bg, bold: es.bold, anchor: es.anchor ?? "left" }
            : o
        )
      );
    }
    inheritDefaults(es);
    return ovlsRef.current;
  }, [applyOvls, inheritDefaults, pushHist]);

  const discardEditing = useCallback(() => {
    editingRef.current = null;
    setEditing(null);
  }, []);

  const patchEditing = useCallback((patch: Partial<TextPropsInherit>) => {
    const es = editingRef.current;
    if (!es) return;
    const next = { ...es, ...patch };
    editingRef.current = next;
    setEditing(next);
  }, []);

  const applyTextProps = useCallback(
    (p: Partial<TextPropsInherit>) => {
      if (editingRef.current) {
        patchEditing(p);
        return;
      }
      if (selId != null) {
        patchSel(p as Partial<TextOvl>);
        return;
      }
      if (p.size !== undefined) setTxtSize(p.size);
      if (p.color !== undefined) setTxtColor(p.color);
      if (p.bg !== undefined) setTxtBg(p.bg);
      if (p.bold !== undefined) setTxtBold(p.bold);
    },
    [selId, patchEditing, patchSel]
  );

  /** زرار «نفس اللي قبلها» — بضغطة واحدة:
   * • لو مفيش جلسة كتابة شغالة: بيبقى جلسة كتابة جاهزة جنب آخر كلمة مكتوبة
   *   على نفس السطر بالظبط (جمبها مباشرة) وبخصائصها بالتمام — حجم وخط ولون
   *   وسمك وخلفية — فأنت بتكتب بس، وكل حاجة تانية مظبوطة لوحدها
   * • ولو في جلسة شغالة أو كلمة محددة: خصائصها بتتحوّل لخصائص الكلمة
   *   اللي قبلها بالظبط */
  const inheritPrevWord = useCallback(() => {
    const curId = editingRef.current?.id;
    let prev: TextOvl | null = null;
    for (let i = ovlsRef.current.length - 1; i >= 0; i -= 1) {
      const o = ovlsRef.current[i]!;
      if (o.kind !== "text") continue;
      if (curId != null && o.id === curId) continue; /* الكلمة اللي بتتعدل مش مرجع لنفسها */
      prev = o;
      break;
    }
    if (!prev) {
      toast.info("مفيش كلمة مكتوبة على الصورة قبل كده — اكتب كلمة الأول وبعدين اضغط الزرار ده");
      return;
    }
    if (!editingRef.current) {
      /* مفيش جلسة شغالة — نبدأ جلسة جديدة جمب الكلمة على نفس السطر */
      const nat = natRef.current;
      const ctx = canvasRef.current?.getContext("2d");
      if (!nat || !ctx) return;
      const b = ovlBox(prev, ctx);
      const gap = Math.max(6, prev.size * 0.18);
      /* كلمة عربية = الكلام الجديد بيكبر لشمالها، وكلام لاتيني = ليمينها */
      const rtl = AR_RE.test(prev.text);
      const pos = rtl
        ? { x: Math.max(2, Math.round(b.x - gap)), y: Math.round(b.y) }
        : {
            x: Math.min(nat.w - 2, Math.round(b.x + b.w + gap)),
            y: Math.round(b.y),
          };
      startEditing({
        seq: nextSeqRef.current++,
        isNew: true,
        x: pos.x,
        y: pos.y,
        value: "",
        anchor: rtl ? "right" : "left",
        size: prev.size,
        color: prev.color,
        bg: prev.bg,
        bold: prev.bold,
      });
      toast.success("اكتب على طول — الكلام هيطلع جمب الكلمة اللي قبلها بنفس حجمها وخطها ولونها ✅", {
        duration: 2600,
      });
      return;
    }
    applyTextProps({ size: prev.size, color: prev.color, bg: prev.bg, bold: prev.bold });
    toast.success("الخط والحجم واللون بقوا زي الكلمة اللي قبلها بالظبط ✅", { duration: 2200 });
  }, [applyTextProps, startEditing]);

  /* تركيز عنصر الكتابة وحط المؤشر في الآخر مع كل جلسة جديدة */
  useEffect(() => {
    if (!editing) return;
    const el = editElRef.current;
    const es = editingRef.current;
    if (!el || !es) return;
    el.innerText = es.value ?? "";
    el.focus();
    try {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
    } catch {
      /* مش مهم لو المؤشر ما اتظبطش — الكتابة شغالة برضه */
    }
  }, [editing?.seq]);

  /* ---------- الرسم ---------- */

  /** تجهيز كانفاس الأساس: الصورة الأصلية + كل المحوات المطبّقة عليها خالص
   * (inpainting) — بيتعمل مرة واحدة بس لما مجموعة المحوات تتغير،
   * وكل الرسم بعدها بيبدأ منه عشان الممسوح يختفي فورًا من الشاشة */
  const ensureBase = useCallback(() => {
    const nat = natRef.current;
    const im = imgRef.current;
    if (!nat || !im) return null;
    const erases = ovlsRef.current.filter((o) => o.kind === "erase");
    const sig = erases
      .map(
        (o) =>
          `${o.id}:${Math.round(o.x)},${Math.round(o.y)},${Math.round(o.w)},${Math.round(o.h)}`
      )
      .join("|");
    if (sig === baseSigRef.current && baseRef.current) return baseRef.current;
    if (!baseRef.current) baseRef.current = document.createElement("canvas");
    const bc = baseRef.current;
    fitCanvas(bc, nat.w, nat.h);
    const bctx = bc.getContext("2d");
    if (!bctx) return null;
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, nat.w, nat.h);
    bctx.drawImage(im, 0, 0, nat.w, nat.h);
    for (const o of erases) healRect(bctx, o);
    baseSigRef.current = sig;
    return bc;
  }, []);

  /** رسم التعديلات — على الكانفاس الشفاف فوق الصورة (المحوات المطبّقة ظاهرة منه
   * فورًا لأنه بيبدأ من كانفاس الأساس)، أو على كانفاس الحفظ بعد ما الصورة اترسمت (final = true) */
  const draw = useCallback(
    (target?: HTMLCanvasElement, final = false, list?: Ovl[]) => {
      const cv = target ?? canvasRef.current;
      const nat = natRef.current;
      if (!cv || !nat || (!ready && !final)) return;
      fitCanvas(cv, nat.w, nat.h);
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const items = list ?? ovlsRef.current;
      const hideId = editingRef.current && !editingRef.current.isNew ? editingRef.current.id : null;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, nat.w, nat.h);
      /* الأساس: الصورة بعد كل المحوات — الممسوح بيبقى اختفى خالص من غير أي لون */
      const base = final ? ensureBase() : ready ? ensureBase() : null;
      if (base) ctx.drawImage(base, 0, 0);
      /* alphabetic + إزاحة محسوبة من مقاسات الخط — عشان الكلمة المرسومة
       * تقعد في نفس مكان الكلمة الحية بالبكسل (بدل textBaseline="top"
       * اللي كان بيخلّي الكلمة تقفز أول ما تتحفظ) */
      ctx.textBaseline = "alphabetic";
      ctx.direction = "rtl";
      for (const o of items) {
        if (o.kind === "erase") continue; /* محو مطبّق على الأساس أصلاً */
        if (o.kind === "mask") {
          /* تغطية بلون — الجزء المحدود بياخد اللون المختار */
          ctx.fillStyle = o.color || "#ffffff";
          if (o.stamps) {
            for (const s of o.stamps) {
              ctx.beginPath();
              ctx.arc(s.x, s.y, s.d / 2, 0, Math.PI * 2);
              ctx.fill();
            }
          } else {
            ctx.fillRect(o.x, o.y, o.w, o.h);
          }
        } else {
          if (o.id === hideId) continue; /* الكلمة دي مفتوحة للتعديل — بتترسم من العنصر الحي */
          ctx.font = fontOf(o);
          ctx.textAlign = o.anchor === "right" ? "right" : "left";
          const lines = o.text.split("\n");
          const lineH = o.size * 1.35;
          if (o.bg) {
            const b = ovlBox(o, ctx);
            ctx.fillStyle = o.bg;
            ctx.fillRect(
              b.x - Math.round(o.size * 0.15),
              b.y - Math.round(o.size * 0.1),
              Math.ceil(b.w + o.size * 0.3),
              Math.ceil(lines.length * lineH + o.size * 0.2)
            );
          }
          ctx.fillStyle = o.color;
          const baseOff = baselineOffsetOf(ctx, o.size, o.bold, lineH);
          /* نفس الظل الخفيف بتاع الكلمة الحية — عشان المعاينة مطابقة للشكل
           * اللي المستخدم شافه وأنت بتكتب (والحفظ النهائي بيفضل نضيف من غير ظل) */
          if (!final) {
            ctx.shadowColor = "rgba(0,0,0,0.45)";
            ctx.shadowBlur = 2;
            ctx.shadowOffsetY = 1;
          }
          lines.forEach((ln, i) =>
            ctx.fillText(ln, o.x, o.y + i * lineH + baseOff)
          );
          if (!final) {
            ctx.shadowColor = "transparent";
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
          }
        }
      }
      if (final) return;
      if (maskPreview) {
        ctx.fillStyle = maskColor;
        ctx.fillRect(maskPreview.x, maskPreview.y, maskPreview.w, maskPreview.h);
        ctx.strokeStyle = "#0284c7";
        ctx.lineWidth = Math.max(2, nat.w / 400);
        ctx.strokeRect(maskPreview.x, maskPreview.y, maskPreview.w, maskPreview.h);
      }
      if (erasePreview) {
        /* معاينة الجزء اللي هيتشال — مستطيل شفاف بحدود متقطعة مطابق للناتج
         * بالبكسل بالظبط: اللي بتشوفه هو اللي هيتشال، من غير أي لون أبيض */
        ctx.fillStyle = "rgba(2,132,199,0.20)";
        ctx.fillRect(erasePreview.x, erasePreview.y, erasePreview.w, erasePreview.h);
        ctx.strokeStyle = "#0284c7";
        ctx.lineWidth = Math.max(2, nat.w / 400);
        ctx.setLineDash([Math.max(6, nat.w / 120), Math.max(6, nat.w / 120)]);
        ctx.strokeRect(erasePreview.x, erasePreview.y, erasePreview.w, erasePreview.h);
        ctx.setLineDash([]);
      }
      const sel = items.find((o) => o.id === selId);
      if (sel) {
        const b = ovlBox(sel, ctx);
        ctx.strokeStyle = "#0284c7";
        ctx.lineWidth = Math.max(2, nat.w / 350);
        ctx.setLineDash([Math.max(6, nat.w / 120), Math.max(6, nat.w / 120)]);
        ctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12);
        ctx.setLineDash([]);
      }
    },
    [ovls, selId, maskPreview, erasePreview, maskColor, natSize, ready, ensureBase]
  );

  useEffect(() => {
    draw();
  }, [draw, ready, natSize, rect]);

  /* استنى خطوط العربية تخلص تحميل قبل أول رسم */
  useEffect(() => {
    let alive = true;
    void document.fonts.ready.then(() => {
      if (alive) draw();
    });
    return () => {
      alive = false;
    };
  }, [draw]);

  /* ---------- الحفظ ---------- */

  /** تطبيق كل التعديلات على الصورة الأصلية بالريزوليوشن الكامل وبنفس نوع الملف.
   * لو مفيش أي تعديل بنقفل بس من غير إعادة ترميز — عشان الجودة ما تتأثرش */
  const save = useCallback(() => {
    const nat = natRef.current;
    if (!nat) {
      closeRef.current();
      return;
    }
    commitEditing();
    if (!ovlsRef.current.length) {
      closeRef.current();
      return;
    }
    const out = document.createElement("canvas");
    out.width = nat.w;
    out.height = nat.h;
    draw(out, true, ovlsRef.current);
    const im = imgRef.current;
    const mime = im && /^data:image\/png/i.test(im.src)
      ? "image/png"
      : im && /^data:image\/webp/i.test(im.src)
        ? "image/webp"
        : "image/jpeg";
    onSave(out.toDataURL(mime, 0.95));
  }, [commitEditing, draw, onSave]);

  /* آخر نسخة من الحفظ — بتتحدّث في effect بعد كل تغيير */
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  /* ---------- الكيبورد ----------
   * capture على window عشان يقصّد اختصارات المستند (Ctrl+Z بتاع التراجع
   * بيبقى بتاع التعديلات هنا مش بتاع نص الورقة) — ولما بتكتب في عنصر
   * الكتابة الحي بنسيبه عادي للنص */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing =
        !!t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable);
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (editingRef.current) commitEditing();
        else saveRef.current();
        return;
      }
      if (typing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.stopPropagation();
        undo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selId != null) {
        e.preventDefault();
        e.stopPropagation();
        deleteSelected();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [selId, deleteSelected, undo, commitEditing]);

  /* ---------- الضغط بره الصورة = حفظ وخلاص ----------
   * capture على window — أي ضغطة مش جوه المحرر بتتحفظ التعديلات وتقفل،
   * فالكتابة بتكمل في المستند عادي من غير خطوة زيادة */
  useEffect(() => {
    const h = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("[data-inline-editor]")) return;
      saveRef.current();
    };
    window.addEventListener("pointerdown", h, true);
    return () => window.removeEventListener("pointerdown", h, true);
  }, []);

  /* ---------- الماوس واللمس ---------- */

  const toNat = (e: { clientX: number; clientY: number }) => {
    const cv = canvasRef.current!;
    const r = cv.getBoundingClientRect();
    const nat = natRef.current;
    const s = r.width / (nat?.w || 1);
    return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!natSize || !ready) return;
    /* مهم جدًا: منع السلوك الافتراضي عشان المتصفح ما يطلقش mousedown
     * بعدها — الـ mousedown بيسرق التركيز من عنصر الكتابة الحي فور ما
     * بنعمله focus، فالكتابة بتروح في مكان غلط ومفيش حاجة بتظهر
     * (ده كان سبب «بتكتب ومفيش أي حاجة بتظهر») */
    e.preventDefault();
    const p = toNat(e);
    /* نقلة على الصورة = خلاص الكلام اللي مكتوب حالًا */
    if (editingRef.current) commitEditing();
    if (tool === "text") {
      startSessionAt(p);
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* لو البوينتر مش نشط السحب بيشتغل عادي بره الكابتشر */
    }
    if (tool === "erase") {
      dragRef.current = { mode: "erase", startX: p.x, startY: p.y, grabX: 0, grabY: 0 };
      eraseRectRef.current = { x: p.x, y: p.y, w: 0, h: 0 };
      setErasePreview({ x: p.x, y: p.y, w: 0, h: 0 });
      return;
    }
    if (tool === "mask") {
      dragRef.current = { mode: "mask", startX: p.x, startY: p.y, grabX: 0, grabY: 0 };
      maskPreviewRef.current = { x: p.x, y: p.y, w: 0, h: 0 };
      setMaskPreview({ x: p.x, y: p.y, w: 0, h: 0 });
      return;
    }
    /* وضع التحديد: بنقّب من فوق لتحت — آخر تعديل مرسوم هو اللي بيتلمس الأول */
    const ctx = canvasRef.current?.getContext("2d");
    for (let i = ovls.length - 1; i >= 0; i -= 1) {
      const o = ovls[i]!;
      const b = ctx ? ovlBox(o, ctx) : { x: o.x, y: o.y, w: 40, h: 40 };
      if (p.x >= b.x - 6 && p.x <= b.x + b.w + 6 && p.y >= b.y - 6 && p.y <= b.y + b.h + 6) {
        setSelId(o.id);
        pushHist();
        dragRef.current = {
          mode: "move",
          startX: p.x,
          startY: p.y,
          grabX: p.x - o.x,
          grabY: p.y - o.y,
          id: o.id,
        };
        return;
      }
    }
    setSelId(null);
  };

  /** دبل كليك على كلام موجود = افتحه وعدّله في مكانه على الصورة */
  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!natSize || !ready) return;
    if (editingRef.current) commitEditing();
    const p = toNat(e);
    const ctx = canvasRef.current?.getContext("2d");
    for (let i = ovlsRef.current.length - 1; i >= 0; i -= 1) {
      const o = ovlsRef.current[i]!;
      if (o.kind !== "text") continue;
      const b = ctx ? ovlBox(o, ctx) : { x: o.x, y: o.y, w: 40, h: 40 };
      if (p.x >= b.x - 6 && p.x <= b.x + b.w + 6 && p.y >= b.y - 6 && p.y <= b.y + b.h + 6) {
        startEditing({
          seq: nextSeqRef.current++,
          isNew: false,
          id: o.id,
          x: o.x,
          y: o.y,
          value: o.text,
          size: o.size,
          color: o.color,
          bg: o.bg,
          bold: o.bold,
          anchor: o.anchor ?? "left",
        });
        return;
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d || !natSize) return;
    const p = toNat(e);
    if (d.mode === "mask") {
      const pv = {
        x: Math.min(d.startX, p.x),
        y: Math.min(d.startY, p.y),
        w: Math.abs(p.x - d.startX),
        h: Math.abs(p.y - d.startY),
      };
      maskPreviewRef.current = pv;
      setMaskPreview(pv);
    } else if (d.mode === "erase") {
      const pv = {
        x: Math.min(d.startX, p.x),
        y: Math.min(d.startY, p.y),
        w: Math.abs(p.x - d.startX),
        h: Math.abs(p.y - d.startY),
      };
      eraseRectRef.current = pv;
      setErasePreview(pv);
    } else if (d.mode === "move" && d.id != null) {
      const nx = Math.round(p.x - d.grabX);
      const ny = Math.round(p.y - d.grabY);
      applyOvls(
        ovlsRef.current.map((o) => {
          if (o.id !== d.id) return o;
          const dx = nx - o.x;
          const dy = ny - o.y;
          if (o.kind === "mask" && o.stamps) {
            return {
              ...o,
              x: nx,
              y: ny,
              stamps: o.stamps.map((s) => ({ ...s, x: s.x + dx, y: s.y + dy })),
            };
          }
          return { ...o, x: nx, y: ny };
        })
      );
    }
  };

  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d?.mode === "mask") {
      const pv = maskPreviewRef.current;
      maskPreviewRef.current = null;
      if (pv && pv.w >= 4 && pv.h >= 4) {
        pushHist();
        const id = nextIdRef.current;
        nextIdRef.current += 1;
        applyOvls([...ovlsRef.current, { id, kind: "mask", ...pv, color: maskColor }]);
        setSelId(id);
      }
      setMaskPreview(null);
    } else if (d?.mode === "erase") {
      let pv = eraseRectRef.current;
      eraseRectRef.current = null;
      setErasePreview(null);
      if (!pv) return;
      /* دوسة واحدة من غير سحب = مربع صغير حوالين النقطة بحجم الممحاة */
      if (pv.w < 4 && pv.h < 4) {
        pv = {
          x: pv.x + pv.w / 2 - brushSize / 2,
          y: pv.y + pv.h / 2 - brushSize / 2,
          w: brushSize,
          h: brushSize,
        };
      }
      pushHist();
      const id = nextIdRef.current;
      nextIdRef.current += 1;
      /* محو فوري بمستطيل محدد سحبة واحدة: الجزء بيتشال خالص من الصورة —
       * المكان بيتعبّى من البكسلات اللي حواليه (inpainting) من غير أي
       * لون أبيض ولا أي أثر، والصورة نفسها ما بتتلمسش */
      applyOvls([
        ...ovlsRef.current,
        { id, kind: "erase", x: pv.x, y: pv.y, w: pv.w, h: pv.h },
      ]);
    }
  };

  const switchTool = (t: Tool) => {
    if (editingRef.current) commitEditing();
    setTool(t);
    setSelId(null);
  };

  /* سكرول بالعجلة فوق المحرر بيفرّغ لمنطقة السكرول — عشان الصفحة تتحرك
   * عادي وإنت واقف على الصورة (المحرر فوقها مش مسموح يقف السكرول عنك) */
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !scrollEl) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      scrollEl.scrollBy({ top: e.deltaY, left: e.deltaX });
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, [scrollEl]);

  /* قياس ارتفاع شريط الأدوات — عشان نعرف نحطه فوق ولا تحت الصورة.
   * ResizeObserver بيبعت أول قياس بنفسه أول ما يبدأ المتابعة */
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const ro = new ResizeObserver(() => setBarH(bar.offsetHeight || 96));
    ro.observe(bar);
    return () => ro.disconnect();
  });

  if (!img || !rect) return null;

  /* العناصر الحية: خصائص الكتابة النشطة (جلسة كتابة / كلمة محددة / إعدادات الأداة) */
  const selText = ovls.find((o) => o.id === selId && o.kind === "text") as TextOvl | undefined;
  const activeText: TextPropsInherit | null = editing
    ? { size: editing.size, color: editing.color, bg: editing.bg, bold: editing.bold }
    : selText
      ? { size: selText.size, color: selText.color, bg: selText.bg, bold: selText.bold }
      : tool === "text"
        ? { size: txtSize, color: txtColor, bg: txtBg, bold: txtBold }
        : null;

  const hint =
    tool === "text"
      ? "دوس على أي مكان واكتب — الكلام بياخد شكل الكلام اللي جنبك، ولو دوسيت جنب كلمة مكتوبة هيبدأ جمبه على نفس السطر"
      : tool === "erase"
        ? "اسحب مستطيل حوالين الجزء اللي عايز تشيله — أول ما تسيب الإيد بيتشال خالص من غير أي لون، ودوسة واحدة بتمسح مربع صغير"
        : tool === "mask"
          ? "اسحب مستطيل على الكلمة اللي عايز تغطيها — بتتغطى باللون اللي اخترته"
          : "دوس على كلمة أو تعديل عشان تختاره — اسحب تحرّكه، وديبل كليك على كلام يفتحه تاني، وديليت يمسحه";

  const ratio = geom.scale > 0 ? geom.scale : rect.w / (natSize?.w || 1);
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const barW = Math.min(700, vw - 16);
  const barLeft = Math.max(8, Math.min(vw - barW - 8, rect.x + rect.w / 2 - barW / 2));
  const above = rect.y - barH - 10;
  const below = rect.y + rect.h + 10;
  let barTop: number;
  if (above >= 74) barTop = above;
  else if (below + barH <= vh - 8) barTop = below;
  else barTop = Math.max(74, Math.min(Math.max(74, vh - barH - 8), rect.y + 10));

  const toolBtn = (active: boolean) =>
    `inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-extrabold transition ${
      active ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
    }`;

  return (
    <>
      {/* طبقة الكتابة والتغطية — ملزوقة بالصورة نفسها في الورقة */}
      <div
        ref={rootRef}
        data-inline-editor=""
        className="fixed z-[110]"
        style={{ top: rect.y, left: rect.x, width: rect.w, height: rect.h }}
      >
        <canvas
          ref={canvasRef}
          className="absolute touch-none"
          style={{
            /* الكانفاس بيتعرض بنفس هندسة الصورة نفسها (contain) — عشان
             * اللي المستخدم شايفه وأنت بتكتب هو بالبكسل اللي هيتحفظ */
            width: natSize ? Math.round(natSize.w * ratio) : rect.w,
            height: natSize ? Math.round(natSize.h * ratio) : rect.h,
            left: geom.ox,
            top: geom.oy,
            outline: "2px dashed #0ea5e9",
            outlineOffset: -2,
            cursor:
              tool === "text" ? "text" : tool === "erase" || tool === "mask" ? "crosshair" : "default",
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={onDoubleClick}
        />
        {editing && (
          <div
            ref={editElRef}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="اكتب على الصورة مباشرة"
            dir="rtl"
            spellCheck={false}
            className="absolute z-10 outline-2 outline-dashed outline-offset-2 outline-sky-400"
            style={{
              /* رسو شمال = الكلام بيكبر لليمين — رسو يمين = بيكبر لشمال
               * (لما بتكمل ورا كلمة عربية فالكلام الجديد بيكبر بعيد عنها) */
              ...(editing.anchor === "right"
                ? { right: Math.max(0, rect.w - geom.ox - editing.x * ratio) }
                : { left: geom.ox + editing.x * ratio }),
              top: geom.oy + editing.y * ratio,
              fontSize: editing.size * ratio,
              lineHeight: 1.35,
              minHeight: editing.size * 1.35 * ratio,
              color: editing.color,
              fontWeight: editing.bold ? 700 : 400,
              background: editing.bg ?? "transparent",
              fontFamily: FONT_STACK,
              whiteSpace: "pre",
              cursor: "text",
              caretColor: editing.color,
              /* ظل خفيف على الكلام الحي — عشان يبان على أي خلفية وأنت بتكتب */
              textShadow:
                "0 1px 2px rgba(0,0,0,0.45), 0 0 4px rgba(0,0,0,0.30)",
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") {
                e.preventDefault();
                commitEditing();
              } else if (e.key === "Enter") {
                /* سطر جديد من غير ديفات — الكانفاس بيرسم بسطرين فبس */
                e.preventDefault();
                document.execCommand("insertLineBreak");
              }
            }}
            onPaste={(e) => {
              /* لصق نص عادي بس — لو صقّت صورة أو HTML يتلخبط التنسيق */
              e.preventDefault();
              const t = e.clipboardData?.getData("text/plain") ?? "";
              if (t) document.execCommand("insertText", false, t);
            }}
          />
        )}
      </div>

      {/* شريط الأدوات الصغير — فوق الصورة (أو تحتها لو مفيش مساحة) */}
      <div
        ref={barRef}
        data-inline-editor=""
        dir="rtl"
        className="fixed z-[115] max-w-[700px] rounded-xl border border-zinc-700 bg-zinc-900/97 p-2 shadow-2xl backdrop-blur"
        style={{ top: barTop, left: barLeft, width: barW }}
        role="toolbar"
        aria-label="أدوات تعديل الصورة"
      >
        <div className="flex flex-wrap items-center gap-1.5 text-zinc-100">
          <button
            type="button"
            title="اكتب على الصورة مباشرة — دوس واكتب، الكلام بيظهر وأنت بتكتب"
            aria-label="أداة الكتابة على الصورة"
            aria-pressed={tool === "text"}
            className={toolBtn(tool === "text")}
            onClick={() => switchTool("text")}
          >
            <Type className="h-4 w-4" strokeWidth={2.5} />
            اكتب
          </button>
          <button
            type="button"
            title="حدّد الجزء اللي عايز تشيله بمستطيل — أول ما تسيب الإيد بيتشال خالص من الصورة من غير أي لون، ودوسة واحدة بتمسح مربع صغير"
            aria-label="أداة الممحاة — حدد الجزء وبيتشال خالص"
            aria-pressed={tool === "erase"}
            className={toolBtn(tool === "erase")}
            onClick={() => switchTool("erase")}
          >
            <Eraser className="h-4 w-4" strokeWidth={2.5} />
            امسح
          </button>
          <button
            type="button"
            title="غطّي كلمة كاملة — اسحب مستطيل عليها"
            aria-label="أداة تغطية كلمة بمستطيل"
            aria-pressed={tool === "mask"}
            className={toolBtn(tool === "mask")}
            onClick={() => switchTool("mask")}
          >
            <Square className="h-4 w-4" strokeWidth={2.5} />
            غطّي
          </button>
          <button
            type="button"
            title="حدد وحرّك أي تعديل أو امسحه — دبل كليك يفتح الكلام تاني"
            aria-label="أداة التحديد والتحريك"
            aria-pressed={tool === "select"}
            className={toolBtn(tool === "select")}
            onClick={() => switchTool("select")}
          >
            <MousePointer2 className="h-4 w-4" strokeWidth={2.5} />
            حرّك
          </button>

          {tool === "erase" && (
            <>
              <span className="mx-1 h-5 w-px bg-zinc-700" aria-hidden />
              <button
                type="button"
                title="ممحاة أصغر — للحروف الصغيرة"
                aria-label="صغّر الممحاة"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 transition hover:bg-zinc-700"
                onClick={() => setBrushSize((v) => Math.max(8, v - 8))}
              >
                −
              </button>
              <input
                type="range"
                min={8}
                max={200}
                value={Math.min(200, brushSize)}
                aria-label="حجم الممحاة"
                title="حجم مربع الدوسة الواحدة — صغيرة للحرف وكبيرة للكلمة"
                className="w-20 accent-sky-500"
                onChange={(e) => setBrushSize(Number(e.target.value))}
              />
              <button
                type="button"
                title="ممحاة أكبر — للكلمات والسطور"
                aria-label="كبّر الممحاة"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 transition hover:bg-zinc-700"
                onClick={() => setBrushSize((v) => Math.min(200, v + 8))}
              >
                +
              </button>
            </>
          )}

          {tool === "mask" && (
            <>
              <span className="mx-1 h-5 w-px bg-zinc-700" aria-hidden />
              <span className="text-[11.5px] font-extrabold text-zinc-400">لون التغطية:</span>
              {MASK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  title={
                    c === "#ffffff"
                      ? "أبيض — زي ورقة المستند"
                      : c === "#f5efe0"
                        ? "ورقي فاتح"
                        : c === "#000000"
                          ? "أسود"
                          : "رمادي فاتح"
                  }
                  aria-label={`لون التغطية ${c}`}
                  className={`h-7 w-7 rounded-full border shadow-sm transition hover:scale-110 ${
                    maskColor === c ? "border-sky-500 ring-2 ring-sky-400" : "border-zinc-600"
                  }`}
                  style={{ background: c }}
                  onClick={() => setMaskColor(c)}
                />
              ))}
            </>
          )}

          {activeText && (
            <>
              <span className="mx-1 h-5 w-px bg-zinc-700" aria-hidden />
              <button
                type="button"
                title="خط عريض"
                aria-label="خط عريض"
                aria-pressed={activeText.bold}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition ${
                  activeText.bold
                    ? "bg-sky-600 text-white"
                    : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                }`}
                onClick={() => applyTextProps({ bold: !activeText.bold })}
              >
                <Bold className="h-4 w-4" strokeWidth={2.5} />
              </button>
              <button
                type="button"
                title="صغّر الكلام"
                aria-label="صغّر الكلام"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 transition hover:bg-zinc-700"
                onClick={() => applyTextProps({ size: Math.max(10, activeText.size - 4) })}
              >
                −
              </button>
              <input
                type="range"
                min={10}
                max={160}
                value={Math.min(160, activeText.size)}
                aria-label="حجم كلام الصورة"
                title="حجم الكلام"
                className="w-20 accent-sky-500"
                onChange={(e) => applyTextProps({ size: Number(e.target.value) })}
              />
              <button
                type="button"
                title="كبّر الكلام"
                aria-label="كبّر الكلام"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 transition hover:bg-zinc-700"
                onClick={() => applyTextProps({ size: Math.min(200, activeText.size + 4) })}
              >
                +
              </button>
              <span className="text-[11.5px] font-extrabold text-zinc-400">اللون:</span>
              {TEXT_COLORS.slice(0, 14).map((c) => (
                <button
                  key={c}
                  type="button"
                  title={c === "#111111" ? "أسود" : c === "#ffffff" ? "أبيض" : "ملون"}
                  aria-label={`لون الكلام ${c}`}
                  className={`h-6 w-6 rounded-full border shadow-sm transition hover:scale-110 ${
                    activeText.color === c ? "border-sky-500 ring-2 ring-sky-400" : "border-zinc-600"
                  }`}
                  style={{ background: c }}
                  onClick={() => applyTextProps({ color: c })}
                />
              ))}
              <label
                className="flex cursor-pointer items-center gap-1.5 text-[11.5px] font-extrabold text-zinc-400"
                title="لون من عندك"
              >
                <input
                  type="color"
                  aria-label="لون كلام الصورة من عندك"
                  className="h-6 w-8 cursor-pointer rounded-md border border-zinc-600 bg-zinc-800 p-0.5"
                  onChange={(e) => applyTextProps({ color: e.target.value })}
                />
              </label>
              <button
                type="button"
                title="خلفية بيضاء ورا الكلام — بتخلي الكلام الجديد شكله زي ورقة المستند"
                aria-label="خلفية بيضاء ورا الكلام"
                aria-pressed={!!activeText.bg}
                className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] font-extrabold transition ${
                  activeText.bg
                    ? "bg-sky-600 text-white"
                    : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                }`}
                onClick={() => applyTextProps({ bg: activeText.bg ? null : "#ffffff" })}
              >
                خلفية
              </button>
              <button
                type="button"
                title="خُد خصائص الكلمة اللي قبلها بالظبط — خط وحجم ولون وخلفية بضغطة واحدة"
                aria-label="نفس الكلمة اللي قبلها — وراثة الخصائص"
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-2 text-[12px] font-extrabold text-white shadow transition hover:bg-violet-500"
                onClick={inheritPrevWord}
              >
                <Wand2 className="h-4 w-4" strokeWidth={2.5} />
                نفس اللي قبلها
              </button>
            </>
          )}

          <span className="mx-1 h-5 w-px bg-zinc-700" aria-hidden />
          <button
            type="button"
            title="رجّع آخر خطوة (Ctrl+Z)"
            aria-label="تراجع خطوة"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 transition hover:bg-zinc-700"
            onClick={undo}
          >
            <RotateCcw className="h-4 w-4" strokeWidth={2.5} />
          </button>
          <button
            type="button"
            title="امسح التعديل المحدد"
            aria-label="امسح التعديل المحدد"
            disabled={selId == null}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 transition hover:bg-zinc-700 disabled:opacity-40"
            onClick={deleteSelected}
          >
            <Trash2 className="h-4 w-4" strokeWidth={2.5} />
          </button>

          <span className="flex-1" aria-hidden />
          <button
            type="button"
            title="سيب التعديلات من غير حفظ"
            aria-label="إلغاء تعديل الصورة"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zinc-800 px-3 text-[12.5px] font-extrabold text-zinc-300 transition hover:bg-zinc-700"
            onClick={() => {
              discardEditing();
              closeRef.current();
            }}
          >
            <X className="h-4 w-4" strokeWidth={2.5} />
            إلغاء
          </button>
          <button
            type="button"
            title="طبّق التعديلات على الصورة نفسها — أو دوس بره الصورة"
            aria-label="حفظ تعديلات الصورة"
            disabled={!ready}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-[12.5px] font-extrabold text-white shadow transition hover:bg-emerald-500 disabled:opacity-50"
            onClick={save}
          >
            <Check className="h-4 w-4" strokeWidth={3} />
            تم
          </button>
        </div>
        {/* الملاحظة اتشالت خالص وأنت بتكتب — المستخدم طلب شيل الجملة دي.
         * بتبان بس لأدوات تانية (ممحاة/تغطية/تحديد) كتلميح قصير */}
        {!editing && (
          <p className="mt-1.5 text-center text-[11.5px] font-extrabold leading-4 text-zinc-400">
            {hint}
          </p>
        )}
      </div>
    </>
  );
}
