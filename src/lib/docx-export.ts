/* تصدير المستند إلى ملف Word حقيقي (.docx) — نصوص وصور ومعادلات قابلين للتعديل في برنامج الوورد.
 * بنمشي على DOM المستند زي ما هو بالظبط:
 * • كل فقرة بتفضل فقرة — بالاتجاه RTL وحجم الخط والخط اللي مكتوبين في المستند
 * • كل صورة (ملصوقة أو صفحة PDF) بتنزل بصورتها الأصلية وبمقاسها الظاهر
 * • المعادلات المحوّلة (KaTeX) بتنزل صورة PNG عالية الدقة شبه المحرر بالمللي —
 *   الكود الخام (\frac و \text) كان بيطلع في الوورد مش مفهوم خالص،
 *   وأي كود LaTeX سايب في نص عادي بيتحول لنص مقروء (x² و 16/2 و Δx)
 * • مربع العنوان والتاريخ بيتضمن لو ظاهر في المحرر
 * مفيش رفع ولا سيرفر — كله محلي في المتصفح بمكتبة docx. */

import {
  AlignmentType,
  Document,
  Header,
  ImageRun,
  ImportedXmlComponent,
  LineRuleType,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import {
  formatClock,
  formatDayName,
  formatFullDate,
  isExportSignatureEnabled,
} from "./doc-utils";
import { cleanExportText, latexToPlain } from "./text-clean";

/** عرض جسم صفحة A4 بهوامش 2سم تقريبًا بالبيكسل (96dpi) — أي صورة أعرض بيتصغّر ليه */
const MAX_IMG_W = 640;
const MIN_IMG_W = 40;

const AR_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

export interface DocxExportOptions {
  title?: string;
  showHeader?: boolean;
  now?: Date;
}

export function safeFileBase(name: string): string {
  const base = (name || "").trim() || "مستند";
  return (
    base
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .slice(0, 80)
      .trim() || "مستند"
  );
}

/** أي عنصر نصي inline بيجيب ستايله المحسوب — عشان الوورد يبان زي المحرر */
interface RunStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  sizeHp?: number; // حجم النص بنصف النقطة (half-points)
  font?: string;
  /** لون النص hex من غير # — زي ما الوورد والباور بوينت بيحبوا */
  color?: string;
}

function styleOf(el: Element): RunStyle {
  try {
    const cs = getComputedStyle(el);
    const st: RunStyle = {};
    const fw = parseInt(cs.fontWeight || "400", 10) || 400;
    if (fw >= 600) st.bold = true;
    if (cs.fontStyle === "italic" || cs.fontStyle === "oblique") st.italics = true;
    if ((cs.textDecorationLine || "").includes("underline")) st.underline = true;
    const fs = parseFloat(cs.fontSize);
    if (fs && fs > 0) st.sizeHp = Math.max(8, Math.round(fs * 1.5));
    const ff = (cs.fontFamily || "")
      .split(",")[0]
      ?.trim()
      .replace(/^["']|["']$/g, "");
    if (ff && ff.toLowerCase() !== "inherit") st.font = ff;
    const col = rgbToHex(cs.color);
    if (col) st.color = col;
    return st;
  } catch {
    return {};
  }
}

/** لون النص المحسوب «rgb(r, g, b)» بيتحول لـ hex — الوورد والباور بوينت بيحبوا hex */
function rgbToHex(rgb: string): string | undefined {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(rgb || "");
  if (!m) return undefined;
  const h = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0");
  return `${h(m[1]!)}${h(m[2]!)}${h(m[3]!)}`;
}

function mergeStyle(parent: RunStyle, child: RunStyle): RunStyle {
  return { ...parent, ...Object.fromEntries(Object.entries(child).filter(([, v]) => v !== undefined)) };
}

export type RunSpec =
  | { kind: "text"; text: string; st: RunStyle; rtl: boolean }
  | { kind: "br" }
  | { kind: "img"; el: HTMLImageElement; w: number; h: number }
  | { kind: "math"; el: HTMLElement; w: number; h: number; st: RunStyle };

export interface ParaSpec {
  runs: RunSpec[];
  centered?: boolean;
}

export interface WalkCtx {
  paras: ParaSpec[];
  buf: RunSpec[];
  /** عناصر مترصية بـ position absolute/fixed — طبقات الكتابة القديمة فوق الملفات —
   * بتتشال من التصدير لأنها في الوورد بتطلع أسطر عايمة بتلخبط المكان */
  skipDepth?: number;
}

export type { RunStyle };

/** إغلاق الفقرة الحالية — الفقرات الفاضية (مسافات وبواقي HTML) مش بتتنزل أصلًا
 * عشان الكلام والصور يفضلوا ملزقين بعض زي ما هم في البرنامج بالظبط.
 * الفقرة اللي فيها «br» لوحده (آخر سطر فاضي في الـ contentEditable) بتتشال هي كمان —
 * كانت بتنزل سطر فاضي بعد آخر صورة. بنسبها للفقرات اللي فيها نص أو صورة أو معادلة بس.
 * المعادلة لوحدها على سطر كانت بتتاسك أصلًا — فكانت أسطر المعادلات بتختفي من
 * ملف الوورد خالص («المعادلات مش في مكانها») — دلوقتي الفقرة فيها math بتتنزل زي ما هي */
export function flushBuf(ctx: WalkCtx): void {
  if (!ctx.buf.length) return;
  const meaningful = ctx.buf.some(
    (r) =>
      r.kind === "img" ||
      r.kind === "math" ||
      (r.kind === "text" && r.text.trim() !== "")
  );
  if (meaningful) ctx.paras.push({ runs: ctx.buf });
  ctx.buf = [];
}

/** هل العنصر ده مخفي أو طبقة عايمة؟ — العناصر المخفية (display:none / visibility:hidden)
 * وطبقات الكتابة القديمة المترصية absolute فوق الملفات مكانهاش في ملف الوورد:
 * كانت بتتنزل أسطر عايمة في نص الملف — دي كانت سبب «كلام زايد متلغبط في الوورد» */
export function isHiddenOrOverlay(el: Element): boolean {
  try {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return true;
    /* طبقات مترصية absolute/fixed — لكن جوه المعادلات (KaTeX) ممنوع نلمسها
     * لأن معادلة معروضة قبل ما توصل هنا بتنزل كأكبر عنصر للمعادلة نفسها */
    if (
      (cs.position === "absolute" || cs.position === "fixed") &&
      !(el instanceof HTMLElement && el.classList.contains("math-rendered")) &&
      !el.closest(".math-rendered")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** عرض الصورة الظاهر في المستند (مقاس الورقة الحقيقي — مش متأثر بتقريب الشاشة) */
function imgDisplaySize(el: HTMLImageElement): { w: number; h: number } {
  const nw = el.naturalWidth || el.width || 0;
  const nh = el.naturalHeight || el.height || 0;
  let w = 0;
  try {
    w = el.clientWidth || parseFloat(el.style.width) || 0;
  } catch {
    w = 0;
  }
  if (!w || w < MIN_IMG_W) w = nw || 300;
  const h = nh && nw ? (w * nh) / nw : w;
  if (w > MAX_IMG_W) {
    const k = MAX_IMG_W / w;
    return { w: MAX_IMG_W, h: Math.round(h * k) };
  }
  return { w: Math.round(w), h: Math.round(h) };
}

export function imgSpec(el: HTMLImageElement): RunSpec {
  const { w, h } = imgDisplaySize(el);
  return { kind: "img", el, w, h };
}

/** تاج بلوك ولا لأ — بنفرق بينه وبين العناصر الـ inline عشان نعرف المسافات اللي بينهم */
export function isBlockTag(tag: string): boolean {
  return /^(P|DIV|H[1-6]|UL|OL|LI|TABLE|THEAD|TBODY|TFOOT|TR|TD|TH|BLOCKQUOTE|PRE|SECTION|ARTICLE|FIGURE|FIGCAPTION)$/.test(
    tag
  );
}

/** المشي العودي على المحتوى — يجمع النصوص والصور في فقرات بالترتيب */
export function walkContent(el: Element, ctx: WalkCtx, st: RunStyle): void {
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      let v = child.nodeValue ?? "";
      if (!v) continue;
      if (!v.trim()) {
        /* مسافات وفواصل أسطر HTML: لو واقفة بين عنصرين inline جوه نص حقيقي
         * خليها مسافة واحدة، ولو بين بلوكات (بواقي تنسيق الـ DOM) شيلها خالص —
         * دي كانت سبب المسافات الكبيرة اللي كانت بتطلع بين الكلام والصور في الوورد */
        const prev = (child as Element).previousElementSibling;
        const next = (child as Element).nextElementSibling;
        const betweenInline =
          !!prev && !isBlockTag(prev.tagName) && !!next && !isBlockTag(next.tagName);
        if (!betweenInline || ctx.buf.length === 0) continue;
        v = " ";
      } else {
        /* نص حقيقي: فواكل السطور الجديدة والتكرارات — زي سلوك HTML بالظبط */
        v = v.replace(/\s+/g, " ");
      }
      ctx.buf.push({ kind: "text", text: v, st, rtl: AR_RE.test(v) });
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const e = child as Element;
    /* المخفي وطبقات الكتابة العايمة مالهمش مكان في الوورد — بيتشالوا قبل أي حاجة */
    if (isHiddenOrOverlay(e)) continue;
    const tag = e.tagName;
    if (tag === "BR") {
      ctx.buf.push({ kind: "br" });
      continue;
    }
    if (tag === "IMG") {
      ctx.buf.push(imgSpec(e as HTMLImageElement));
      continue;
    }
    const cl = e.classList;
    /* المعادلات المحوّلة (KaTeX): بنتصورها صورة عالية الدقة وقت التصدير —
     * كانت بتنزل كود LaTeX الخام فكان بيطلع في الوورد مش مفهوم خالص */
    if (cl.contains("math-rendered")) {
      let mw = 0;
      let mh = 0;
      try {
        const rect = (e as HTMLElement).getBoundingClientRect();
        mw = rect.width;
        mh = rect.height;
      } catch {
        mw = 0;
        mh = 0;
      }
      /* ستايل المعادلة نفسها (حجم الخط اللي بيتبها في المحرر) — عشان
       * معادلة الـ OMML تنزل في الوورد بحجم الكلام اللي حواليها بالظبط */
      ctx.buf.push({ kind: "math", el: e as HTMLElement, w: mw, h: mh, st: mergeStyle(st, styleOf(e)) });
      continue;
    }
    /* حاويات الصور — كل صورة فقرة لوحدها في النص */
    if (cl.contains("img-block") || cl.contains("pdf-block") || cl.contains("img-row")) {
      flushBuf(ctx);
      for (const im of Array.from(e.querySelectorAll("img"))) {
        ctx.paras.push({ runs: [imgSpec(im as HTMLImageElement)], centered: true });
      }
      continue;
    }
    /* عناصر يتمسح من ملف الوورد — بواقي طبقات المعاينة والتحديد */
    if (
      cl.contains("img-sel") ||
      cl.contains("pdf-measure") ||
      cl.contains("doc-header") ||
      cl.contains("no-export") ||
      tag === "SCRIPT" ||
      tag === "STYLE"
    ) {
      continue;
    }
    const isBlock = isBlockTag(tag);
    if (isBlock) {
      flushBuf(ctx);
      /* الجدول: كل خلية بتبقى فقرة لوحدها — أبسط شكل قابل للتعديل في الوورد */
      walkContent(e, ctx, mergeStyle(st, styleOf(e)));
      continue;
    }
    /* عنصر inline — نمشي جواه وندمج الستايل */
    walkContent(e, ctx, mergeStyle(st, styleOf(e)));
  }
}

/** فك أي مصدر صورة لبايتات — الوورد بيقبل PNG وJPEG بس، فأنواع تانية (webp أو روابط)
 * بتفك وتتحول JPEG بجودة عالية. لو فشلت الصورة بنرجّع null وبنكمّل من غيرها. */
export async function imageSrcToBytes(
  src: string
): Promise<{ bytes: Uint8Array; type: "jpg" | "png" } | null> {
  try {
    const direct = /^data:image\/(png|jpe?g);base64,([\s\S]*)$/i.exec(src);
    if (direct) {
      const bin = atob(direct[2]!);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return { bytes, type: /png/i.test(direct[1]!) ? "png" : "jpg" };
    }
    let dataUrl = src;
    if (!src.startsWith("data:")) {
      const res = await fetch(src, { mode: "cors" });
      if (!res.ok) return null;
      const blob = await res.blob();
      dataUrl = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.onerror = () => reject(fr.error);
        fr.readAsDataURL(blob);
      });
    }
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return null;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const cx = c.getContext("2d");
    if (!cx) return null;
    cx.drawImage(img, 0, 0, w, h);
    const du = c.toDataURL("image/jpeg", 0.92);
    const m = /^data:image\/jpe?g;base64,([\s\S]*)$/i.exec(du);
    if (!m) return null;
    const bin = atob(m[1]!);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return { bytes, type: "jpg" };
  } catch {
    return null;
  }
}

/** تصوير عنصر المعادلة (KaTeX) لصورة PNG شفافة عالية الدقة —
 * نفس فكرة الباور بوينت: الصورة بتطلع في الوورد زي المحرر بالمللي */
async function mathElToPng(
  el: HTMLElement
): Promise<{ bytes: Uint8Array; w: number; h: number } | null> {
  try {
    const rect = el.getBoundingClientRect();
    const dw = Math.max(8, Math.ceil(rect.width || el.offsetWidth || 0));
    const dh = Math.max(6, Math.ceil(rect.height || el.offsetHeight || 0));
    if (!dw || !dh) return null;
    const { default: html2canvas } = await import("html2canvas-pro");
    const scale = Math.min(4, Math.max(2, Math.round(900 / dw)));
    const cv = await html2canvas(el, {
      scale,
      backgroundColor: null,
      logging: false,
      useCORS: true,
    });
    const blob: Blob | null = await new Promise((res) =>
      cv.toBlob((b) => res(b), "image/png")
    );
    if (!blob) return null;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { bytes, w: dw, h: dh };
  } catch {
    return null;
  }
}

/** تحويل معادلة (KaTeX/LaTeX) لكود OMML الأصلي بتاع الوورد —
 * MathML من KaTeX ← OMML بمكتبة mathml2omml. بيرجّع null لو فشل
 * عشان النقطة الاحتياطية (صورة PNG) تشتغل بداله. */
export async function latexToOmml(latex: string): Promise<string | null> {
  try {
    if (!latex.trim()) return null;
    const katex = (await import("katex")).default;
    const { mml2omml } = await import("mathml2omml");
    const html = katex.renderToString(latex, { output: "mathml", displayMode: false });
    const mm = /<math[\s\S]*<\/math>/.exec(html);
    if (!mm) return null;
    /* عنصر annotation بيتحط من KaTeX للدلالة — مبيتترجمش فبنشيله قبل التحويل */
    const clean = mm[0].replace(/<annotation[\s\S]*?<\/annotation>/g, "");
    const omml = String(mml2omml(clean)).trim();
    /* لو المحوّل رجّع معادلة عرض ملفوفة (oMathPara) بتفكها لمعادلة سطر عادية:
     * معادلة العرض في الوورد بتتنزل في نص الصفحة (متمركزة لوحدها) فكانت
     * أسطر المعادلات بتطلع عايمة في وسط الورد بدل ما تقعد مع الكلام على اليمين */
    const inline = omml
      .replace(/<m:oMathParaPr>[\s\S]*?<\/m:oMathParaPr>/g, "")
      .replace(/^<m:oMathPara[^>]*>/, "")
      .replace(/<\/m:oMathPara>$/, "")
      .trim();
    return inline.startsWith("<m:oMath") ? inline : null;
  } catch {
    return null;
  }
}

/** تحط حجم خط صريح جوه كل run في كود المعادلة OMML —
 * من غيرها الوورد بيطلّع المعادلة بحجمه الافتراضي اللي بيطلع أكبر من الكلام
 * حواليها — وده كان سبب «المقاسات متلغبطة» في الوورد: الكلام بحجم والمعادلة
 * بحجم تاني في نفس السطر. دلوقتي كل حرف في المعادلة بياخد نفس حجم الكلام */
export function injectOmmlSize(omml: string, sizeHp?: number): string {
  const sz = Math.max(8, Math.round(sizeHp ?? 24));
  const wpr = `<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr>`;
  /* الأول: w:rPr فاضي (ممكن ييجي كده من مكتبة التحويل) بيتبدل بالحجم الكامل —
   * وبعدين أي m:r لسه من غير w:rPr بياخد واحد بالحجم الصريح،
   * واللي عنده أصلًا مش بيتلمس عشان مايتكررش ويبوظ الـ XML */
  return omml
    .replace(/<w:rPr\s*\/>|<w:rPr><\/w:rPr>/g, wpr)
    .replace(
      /(<m:r(?:\s[^>]*)?>)(<m:rPr>[\s\S]*?<\/m:rPr>)?(?!<w:rPr)/g,
      (_m, open: string, rpr: string | undefined) => `${open}${rpr ?? ""}${wpr}`
    );
}

/** اتجاه الفقرة من أول حرف قوي — ده بالظبط منطق dir="auto" في المحرر:
 * أول حرف عربي بيخلي الفقرة RTL، وأول حرف لاتيني LTR، والأرقام والمسافات
 * وعلامات الترقيم محايدة ما بتحددش الاتجاه. الفقرة من غير نص (صور بس)
 * بتاخد اتجاه المستند الافتراضي RTL.
 * ده كان سبب «الحاجات مش في مكانها» في الوورد: كل الفقرات كانت بتتنزل
 * RTL حتى الإنجليزي — فالنقط والأقواس وصور المعادلات كانت بتتققلب
 * وأسطر السؤال الإنجليزي بتتلخبط. دلوقتي كل فقرة بتنزل باتجاهها الحقيقي
 * زي ما بتظهر في المحرر حرفيًا */
export function paraDir(runs: RunSpec[]): "rtl" | "ltr" {
  for (const r of runs) {
    if (r.kind !== "text") continue;
    for (const ch of r.text) {
      if (AR_RE.test(ch)) return "rtl";
      const c = ch.codePointAt(0) ?? 0;
      const latin =
        (c >= 0x41 && c <= 0x5a) || /* A-Z */
        (c >= 0x61 && c <= 0x7a) || /* a-z */
        (c >= 0xc0 && c <= 0x24f) || /* حروف لاتينية ممتدة */
        (c >= 0x370 && c <= 0x4ff); /* يوناني/سيريلي */
      if (latin) return "ltr";
    }
  }
  return "rtl";
}

/** تحويل فقرات المستند لعناصر الوورد — نفس قواعد المحرر بالمللي:
 * كل فقرة باتجاهها (عربي RTL محاذاة يمين / إنجليزي LTR محاذاة شمال) —
 * الإنجليزي كان بينزل بمحاذاة يمين فكان شكله مقصوص ومش في مكانها،
 * دلوقتي بياخد محاذاة الشمال الطبيعية زي أي ملف إنجليزي، والوسط للصور
 * والعناوين الوسطية */
export function parasToDocxChildren(
  paras: ParaSpec[],
  headerChildren: Paragraph[],
  bytesOf: Map<HTMLImageElement, { bytes: Uint8Array; type: "jpg" | "png" } | null>,
  mathOf?: Map<HTMLElement, { bytes: Uint8Array; w: number; h: number } | null>,
  ommlOf?: Map<HTMLElement, string | null>
): Paragraph[] {
  const children: Paragraph[] = [...headerChildren];
  for (const p of paras) {
    const runs = p.runs.flatMap((r) => runToDocx(r, bytesOf, mathOf, ommlOf));
    const hasImg = p.runs.some((r) => r.kind === "img");
    const ltr = paraDir(p.runs) === "ltr";
    children.push(
      new Paragraph({
        /* الفقرة الإنجليزية (dir="auto" بيقراها LTR) بتنزل LTR بمحاذاة
         * شمال — عشان النقط والأقواس وصور المعادلات ما تتققلبش والسطر
         * يبقى شكله طبيعي زي المحرر. الفقرة العربية تفضل RTL يمين */
        bidirectional: !ltr,
        alignment: p.centered
          ? AlignmentType.CENTER
          : ltr
            ? AlignmentType.LEFT
            : undefined,
        /* مسافات مضبوطة بالظبط: تباعد سطر واحد (240 = 1.0) ومسافة بعد قصيرة —
         * عشان الصور تقعد تحت الكلام ملزقة زي ما هم في البرنامج، من غير
         * المسافات الافتراضية الكبيرة اللي الوورد بيحطها لو سيبناها له */
        spacing: {
          before: 0,
          after: hasImg ? 40 : 100,
          line: 240,
          lineRule: LineRuleType.AUTO,
        },
        children: runs,
      })
    );
  }
  if (children.length === 0) {
    children.push(new Paragraph({ bidirectional: true, children: [] }));
  }
  return children;
}

export function runToDocx(
  r: RunSpec,
  bytesOf: Map<HTMLImageElement, { bytes: Uint8Array; type: "jpg" | "png" } | null>,
  mathOf?: Map<HTMLElement, { bytes: Uint8Array; w: number; h: number } | null>,
  ommlOf?: Map<HTMLElement, string | null>
): (TextRun | ImageRun)[] {
  if (r.kind === "br") return [new TextRun({ text: "", break: 1 })];
  if (r.kind === "text") {
    /* أي كود LaTeX أو Markdown سايب في النص بيتنضف قبل ما ينزل الوورد */
    const text = cleanExportText(r.text);
    return [
      new TextRun({
        text,
        bold: r.st.bold,
        italics: r.st.italics,
        underline: r.st.underline ? {} : undefined,
        size: r.st.sizeHp,
        font: r.st.font,
        color: r.st.color,
        rightToLeft: r.rtl,
      }),
    ];
  }
  if (r.kind === "math") {
    /* الأولوية الأولى: معادلة Word أصلية (OMML) — بتقعد جوه السطر نفسه
     * زي أي معادلة في وورد، مش صورة عايمة فوق الكلام — ده كان سبب
     * «الكلام بيتلغط والمكان مش مظبوط» في المعادلات والإنجليزي */
    const omml = ommlOf?.get(r.el);
    if (omml) {
      try {
        /* حجم المعادلة = حجم الكلام اللي حواليها بالظبط — من غيرها
         * المعادلة بتنزل بحجم تاني فالمقاسات بتطلع متلغبطة في الملف */
        const sized = injectOmmlSize(omml, r.st.sizeHp);
        /* ImportedXmlComponent شغال كطفل فقرة وقت التعبئة — النوع مش معلن
         * في typings بتاع docx فبنمرّه على TextRun cast */
        return [ImportedXmlComponent.fromXmlString(sized) as unknown as TextRun];
      } catch {
        /* OMML فشل — نكمل على الصورة */
      }
    }
    const got = mathOf?.get(r.el);
    if (got) {
      let w = Math.max(8, Math.round(got.w || 60));
      let h = Math.max(6, Math.round(got.h || 20));
      const capW = 620;
      if (w > capW) {
        h = Math.max(6, Math.round((h * capW) / w));
        w = capW;
      }
      return [
        new ImageRun({
          data: got.bytes,
          type: "png",
          transformation: { width: w, height: h },
        }),
      ];
    }
    /* احتياط لو التصوير فشل: كود المعادلة بيتحول لنص عادي مقروء —
     * ممنوع الكود الخام ينزل في الوورد خالص */
    const tex = latexToPlain(r.el.getAttribute("data-latex") ?? r.el.textContent ?? "");
    return [
      new TextRun({
        text: tex || " ",
        italics: true,
        size: r.st.sizeHp,
        font: r.st.font,
        color: r.st.color,
      }),
    ];
  }
  const got = bytesOf.get(r.el);
  if (!got) return [new TextRun({ text: "[صورة]", bold: true, rightToLeft: true })];
  return [
    new ImageRun({
      data: got.bytes,
      type: got.type,
      transformation: { width: Math.max(1, r.w), height: Math.max(1, r.h) },
    }),
  ];
}

/** التصدير نفسه — بياخد عنصر محتوى المستند ويرجّع Blob جاهز للتنزيل مع اسم الملف */
export async function exportDocx(
  contentEl: HTMLElement,
  opts: DocxExportOptions = {}
): Promise<{ blob: Blob; fileName: string }> {
  /* فقرة العنوان والتاريخ — زي مربع المحرر بالظبط لو ظاهر */
  const headerChildren: Paragraph[] = [];
  const title = (opts.title ?? "").trim();
  const now = opts.now ?? new Date();
  if (opts.showHeader !== false && (title || opts.showHeader)) {
    if (title) {
      headerChildren.push(
        new Paragraph({
          bidirectional: true,
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: title,
              bold: true,
              size: 32,
              font: "Cairo",
              rightToLeft: true,
            }),
          ],
        })
      );
    }
    headerChildren.push(
      new Paragraph({
        bidirectional: true,
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: `${formatDayName(now)}، ${formatFullDate(now)} — ${formatClock(now)}`,
            size: 20,
            color: "666666",
            rightToLeft: true,
          }),
        ],
      })
    );
  }

  /* المشي على المحتوى */
  const ctx: WalkCtx = { paras: [], buf: [] };
  walkContent(contentEl, ctx, {});
  flushBuf(ctx);

  /* فك كل الصور مرة واحدة بالتوازي — مفيش تكرار فك لنفس الصورة */
  const imgEls = new Set<HTMLImageElement>();
  for (const p of ctx.paras) {
    for (const r of p.runs) if (r.kind === "img") imgEls.add(r.el);
  }
  const entries = await Promise.all(
    Array.from(imgEls).map(async (el) => {
      const got = await imageSrcToBytes(el.getAttribute("src") ?? "");
      return [el, got] as const;
    })
  );
  const bytesOf = new Map(entries);

  /* تصوير كل المعادلات مرة واحدة بالتوازي — بتنزل صور PNG زي المحرر */
  const mathEls = new Set<HTMLElement>();
  for (const p of ctx.paras) {
    for (const r of p.runs) if (r.kind === "math") mathEls.add(r.el);
  }
  const mathEntries = await Promise.all(
    Array.from(mathEls).map(async (el) => [el, await mathElToPng(el)] as const)
  );
  const mathOf = new Map(mathEntries);

  /* معادلات Word أصلية (OMML) لكل معادلة — الأولوية قبل صور الـPNG:
   * المعادلة بتقعد جوه السطر نفسه بالظبط وبتفضل قابلة للتعديل في وورد */
  const ommlEntries = await Promise.all(
    Array.from(mathEls).map(async (el) => [
      el,
      await latexToOmml(el.getAttribute("data-latex") ?? ""),
    ] as const)
  );
  const ommlOf = new Map(ommlEntries);

  const children = parasToDocxChildren(ctx.paras, headerChildren, bytesOf, mathOf, ommlOf);

  /* توقيع شيك في فوتر كل صفحة Word — نفس جملة الـPDF بالظبط،
   * وبيختفي لو مفتاح التوقيع مقفول من الصفحة الرئيسية (طلب المستخدم) */
  const signatureHeader = isExportSignatureEnabled()
    ? {
        /* التوقيع فوق في الملف مش تحت (طلب المستخدم: «التوقيع لما ينزل في أي كلف
         * يكون فوق في الملف مش تحت») — Header بدل Footer */
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: "Created by ", color: "6B7280", size: 18 }),
                  new TextRun({
                    text: "Eng. Ziad Hamed",
                    color: "7C3AED",
                    size: 18,
                    bold: true,
                  }),
                  new TextRun({ text: "  |  ", color: "D1D5DB", size: 18 }),
                  new TextRun({
                    text: "DTU - Autotronics",
                    color: "B45309",
                    size: 18,
                    bold: true,
                  }),
                ],
              }),
            ],
          }),
        },
      }
    : {};

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: "Amiri", size: 24 },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
          },
        },
        ...signatureHeader,
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  return { blob, fileName: `${safeFileBase(title)}.docx` };
}
