"use client";

/* ============================================================
 * محوّل الملفات الشامل — ارفع أي ملف من جهازك وحوّله وانزله أي صيغة
 * ------------------------------------------------------------
 * الاستيراد (أي صيغة → بنية مستند موحّدة):
 * • PDF   → صفحات صور (محرك الرفع نفسه بالظبط) + نص قابل للاستخراج
 * • DOCX  → mammoth بيحوّله HTML وبنقطّعه فقرات وصور
 * • PPTX  → jszip بيقرأ الشرائح: نصوص كل فقرة + صور كل شريحة
 * • TXT / Markdown / HTML → فقرات وعناوين
 * • صور   → صورة بلوك واحد
 * التحويل (البنية الموحّدة → أي صيغة نازلة):
 * • PDF   → محرك التقسيم والتصوير بتاع البرنامج نفسه (A4 حقيقي)
 * • Word / PowerPoint → نفس مصدّرات المحرر بالظبط (نص وصور RTL قابلين للتعديل)
 * • TXT   → استخراج نص صافي
 * • PNG/JPG → تصوير كل صفحة صورة، وأكتر من صفحة في ملف ZIP واحد
 * كله محلي في المتصفح — مفيش رفع ولا سيرفر.
 * ============================================================ */

import { PdfPasswordError, getPdfjs, pdfToPageImages, waitForImages } from "./doc-utils";
import { exportDocx } from "./docx-export";
import { exportPptx } from "./pptx-export";
import { parseJpegSize } from "./pdf-writer";

export type ConvKind = "pdf" | "docx" | "pptx" | "txt" | "md" | "html" | "image" | "unknown";
export type ConvTarget = "pdf" | "docx" | "pptx" | "txt" | "jpg" | "png";

export interface ConvImgBlock {
  kind: "img";
  src: string;
  w: number;
  h: number;
}

export interface ConvTextBlock {
  kind: "text";
  /** HTML داخلي (b/i/u/br) — بيتحط في عنصر فقرة عند البناء */
  html: string;
  tag: "p" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "li" | "quote";
}

export type ConvBlock = ConvImgBlock | ConvTextBlock;

export interface ConvPage {
  blocks: ConvBlock[];
}

export interface ConvDoc {
  kind: ConvKind;
  title: string;
  pages: ConvPage[];
  /** الصفحات كلها صور جاهزة (PDF/PPTX/صور) — التحويل للصور بياخدها مباشرة */
  imagesOnly: boolean;
}

/** اسم الملف من غير الامتداد — بيبقى عنوان المستند واسم الملف النازل */
export function convTitle(name: string): string {
  const base = (name || "").replace(/\.[a-z0-9]+$/i, "").trim();
  return base || "مستند";
}

export function detectConvKind(name: string, mime: string): ConvKind {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (ext === "docx" || mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    return "docx";
  if (ext === "pptx" || mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation")
    return "pptx";
  if (ext === "txt" || ext === "text" || mime.startsWith("text/plain")) return "txt";
  if (ext === "md" || ext === "markdown") return "md";
  if (ext === "html" || ext === "htm" || mime === "text/html") return "html";
  if (["png", "jpg", "jpeg", "webp", "gif", "bmp"].includes(ext) || mime.startsWith("image/"))
    return "image";
  return "unknown";
}

const ESC_RE = /[&<>"']/g;
function esc(s: string): string {
  return s.replace(ESC_RE, (c) => `&#${c.charCodeAt(0)};`);
}

/** نص عادي → فقرة HTML (سطر جديد = <br>) */
function textPara(s: string): string {
  return esc(s).replace(/\n/g, "<br>");
}

/** أي صورة src → مقاسها الحقيقي (بعد ما تتحمل) */
function imgSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve({ w: im.naturalWidth || 800, h: im.naturalHeight || 600 });
    im.onerror = () => resolve({ w: 800, h: 600 });
    im.src = src;
  });
}

function dataUrlFromBytes(bytes: Uint8Array, ext: string): string {
  const mime =
    /png/i.test(ext)
      ? "image/png"
      : /jpe?g/i.test(ext)
        ? "image/jpeg"
        : /gif/i.test(ext)
          ? "image/gif"
          : /webp/i.test(ext)
            ? "image/webp"
            : /bmp/i.test(ext)
              ? "image/bmp"
              : "image/png";
  let bin = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CH));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

/* ---------------- الاستيراد ---------------- */

/** PDF → صفحات صور + استخراج النص لكل صفحة (لتحويل TXT) */
async function importPdf(
  file: File,
  onProgress?: (done: number, total: number) => void
): Promise<{ pages: ConvPage[]; texts: string[] }> {
  const imgs = await pdfToPageImages(file, onProgress);
  const pages: ConvPage[] = [];
  const texts: string[] = [];
  for (const pg of imgs) {
    const { w, h } = await imgSize(pg.dataUrl);
    pages.push({ blocks: [{ kind: "img", src: pg.dataUrl, w, h }] });
    texts.push("");
  }
  /* استخراج النص — لو فشل نكمل بالصور عادي (التحويل مش بيقف) */
  try {
    const pdfjs = await getPdfjs();
    const buf = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
    for (let n = 1; n <= doc.numPages; n += 1) {
      try {
        const page = await doc.getPage(n);
        const tc = await page.getTextContent();
        const txt = tc.items
          .map((it) => ("str" in it ? it.str : ""))
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        texts[n - 1] = txt;
        page.cleanup();
      } catch {
        /* صفحة مش راضية تدي نص — نسيبها فاضية */
      }
    }
  } catch {
    /* الملف متأمن أو مش قارينص — الصور تكفي */
  }
  return { pages, texts };
}

/** HTML (من mammoth أو ملف) → صفحات بلوكات */
function parseHtmlToPages(html: string): ConvPage[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const blocks: ConvBlock[] = [];
  const pushImg = asyncMutableImg(blocks);
  const walk = (parent: Element): void => {
    for (const el of Array.from(parent.children)) {
      const tag = el.tagName.toLowerCase();
      if (tag === "script" || tag === "style" || tag === "head") continue;
      if (tag === "img") {
        const src = el.getAttribute("src") ?? "";
        if (src) pushImg(src);
        continue;
      }
      if (/^(p|h[1-6]|li|blockquote|pre)$/.test(tag)) {
        const txt = (el.textContent ?? "").trim();
        const hasImg = !!el.querySelector("img");
        if (!txt && !hasImg) continue;
        const btag =
          tag === "blockquote"
            ? "quote"
            : tag === "pre"
              ? "p"
              : (/^h[1-6]$/.test(tag) ? (tag as "h1") : tag === "li" ? "li" : "p");
        if (hasImg) {
          /* صور جوه الفقرة — بتطلع بلوكات صور لوحدها قبل النص */
          for (const im of Array.from(el.querySelectorAll("img"))) {
            const src = im.getAttribute("src") ?? "";
            if (src) pushImg(src);
          }
        }
        if (txt) blocks.push({ kind: "text", html: el.innerHTML, tag: btag });
        continue;
      }
      if (tag === "ul" || tag === "ol") {
        walk(el);
        continue;
      }
      if (tag === "table") {
        /* كل صف بيتحول سطر — أبسط شكل قابل للاستخدام */
        for (const tr of Array.from(el.querySelectorAll("tr"))) {
          const cells = Array.from(tr.querySelectorAll("td,th"))
            .map((td) => (td.textContent ?? "").trim())
            .filter(Boolean);
          if (cells.length) blocks.push({ kind: "text", html: textPara(cells.join(" — ")), tag: "p" });
        }
        continue;
      }
      if (el.children.length) {
        walk(el);
        const directImgs = tag === "div" || tag === "figure" || tag === "span" ? el.querySelectorAll(":scope > img") : [];
        for (const im of Array.from(directImgs)) {
          const src = im.getAttribute("src") ?? "";
          if (src) pushImg(src);
        }
        continue;
      }
      const txt = (el.textContent ?? "").trim();
      if (txt) blocks.push({ kind: "text", html: textPara(txt), tag: "p" });
    }
  };
  walk(doc.body);
  if (!blocks.length) {
    const txt = (doc.body.textContent ?? "").trim();
    if (txt) blocks.push({ kind: "text", html: textPara(txt), tag: "p" });
  }
  return splitIntoPages(blocks);
}

/** helper بسيط: بيرجع دالة تضيف بلوك صور (مقاسها بيتقارن بعدين قبل البناء) */
function asyncMutableImg(list: ConvBlock[]): (src: string) => void {
  return (src: string) => {
    list.push({ kind: "img", src, w: 0, h: 0 });
  };
}

/** تقطيع البلوكات لصفحات منطقية — ~12 بلوك نص للصفحة عشان الصفحات ماتبقاش ضخمة */
function splitIntoPages(blocks: ConvBlock[]): ConvPage[] {
  const pages: ConvPage[] = [];
  let cur: ConvBlock[] = [];
  let textCount = 0;
  for (const b of blocks) {
    if (b.kind === "text") textCount += 1;
    cur.push(b);
    if (textCount >= 12) {
      pages.push({ blocks: cur });
      cur = [];
      textCount = 0;
    }
  }
  if (cur.length) pages.push({ blocks: cur });
  return pages.length ? pages : [{ blocks: [] }];
}

/** DOCX → HTML → بلوكات (mammoth بيحوّل الصور dataURL لوحده) */
async function importDocx(file: File): Promise<ConvPage[]> {
  const mammoth = await import("mammoth");
  const buf = await file.arrayBuffer();
  const res = await mammoth.convertToHtml({ arrayBuffer: buf });
  return parseHtmlToPages(res.value);
}

/** PPTX → الشرائح نص وصور (jszip بيقرأ الـXML مباشرة) */
async function importPptx(
  file: File,
  onProgress?: (done: number, total: number) => void
): Promise<ConvPage[]> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slideNames = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => {
      const na = Number(/slide(\d+)\.xml/.exec(a)?.[1] ?? 0);
      const nb = Number(/slide(\d+)\.xml/.exec(b)?.[1] ?? 0);
      return na - nb;
    });
  const pages: ConvPage[] = [];
  for (let i = 0; i < slideNames.length; i += 1) {
    const name = slideNames[i]!;
    const xml = (await zip.file(name)?.async("string")) ?? "";
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const blocks: ConvBlock[] = [];
    /* فقرات النص: a:p → كل a:t جواها */
    for (const p of Array.from(doc.getElementsByTagName("a:p"))) {
      const parts: string[] = [];
      for (const t of Array.from(p.getElementsByTagName("a:t"))) parts.push(t.textContent ?? "");
      const txt = parts.join("").trim();
      if (txt) blocks.push({ kind: "text", html: textPara(txt), tag: "p" });
    }
    /* الصور: blip r:embed → rels → media */
    try {
      const relsName = name.replace(/slides\//, "slides/_rels/") + ".rels";
      const relsXml = (await zip.file(relsName)?.async("string")) ?? "";
      const rels = new DOMParser().parseFromString(relsXml, "application/xml");
      const relMap = new Map<string, string>();
      for (const rel of Array.from(rels.getElementsByTagName("Relationship"))) {
        relMap.set(rel.getAttribute("Id") ?? "", rel.getAttribute("Target") ?? "");
      }
      const blips = Array.from(doc.getElementsByTagName("a:blip"));
      for (const blip of blips) {
        const rid =
          blip.getAttribute("r:embed") ??
          blip.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed") ??
          "";
        const target = relMap.get(rid);
        if (!target) continue;
        const mediaPath = "ppt/" + target.replace(/^\.\.\//, "").replace(/^\/+/, "");
        const f = zip.file(mediaPath);
        if (!f) continue;
        const ext = mediaPath.split(".").pop() ?? "png";
        const bytes = new Uint8Array(await f.async("arraybuffer"));
        const src = dataUrlFromBytes(bytes, ext);
        const { w, h } = await imgSize(src);
        blocks.push({ kind: "img", src, w, h });
      }
    } catch {
      /* صور الشريحة دي فشلت — النص يكمل عادي */
    }
    pages.push({ blocks });
    onProgress?.(i + 1, slideNames.length);
  }
  return pages;
}

/** TXT / Markdown → فقرات وعناوين */
function importPlain(text: string, isMd: boolean): ConvPage[] {
  const blocks: ConvBlock[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) {
      blocks.push({ kind: "text", html: textPara(buf.join("\n")), tag: "p" });
      buf = [];
    }
  };
  for (const line of lines) {
    if (isMd) {
      const h = /^(#{1,6})\s+(.*)$/.exec(line);
      if (h) {
        flush();
        const lvl = Math.min(6, h[1]!.length);
        blocks.push({ kind: "text", html: textPara(h[2] ?? ""), tag: `h${lvl}` as ConvTextBlock["tag"] });
        continue;
      }
      if (/^\s*[-*+]\s+/.test(line)) {
        flush();
        blocks.push({ kind: "text", html: textPara(line.replace(/^\s*[-*+]\s+/, "")), tag: "li" });
        continue;
      }
    }
    if (line.trim() === "") {
      flush();
      continue;
    }
    buf.push(line);
  }
  flush();
  return splitIntoPages(blocks);
}

/** أي ملف → بنية مستند موحّدة — نقطة الدخول للمحوّل */
export async function importToConv(
  file: File,
  onProgress?: (done: number, total: number) => void
): Promise<ConvDoc> {
  const kind = detectConvKind(file.name, file.type);
  const title = convTitle(file.name);
  if (kind === "unknown") {
    throw new Error("صيغة الملف مش مدعومة — جرّب PDF أو Word أو PowerPoint أو TXT أو صورة");
  }
  if (kind === "pdf") {
    try {
      const { pages, texts } = await importPdf(file, onProgress);
      return { kind, title, pages, imagesOnly: true, ...({ texts } as object) } as ConvDoc & { texts: string[] };
    } catch (err) {
      if (err instanceof PdfPasswordError) {
        throw new Error("الملف متأمن بباسورد — اكتب الباسورد وافتحه في المحرر الأول وبعدين حوّله");
      }
      throw err;
    }
  }
  if (kind === "docx") {
    return { kind, title, pages: await importDocx(file), imagesOnly: false };
  }
  if (kind === "pptx") {
    return { kind, title, pages: await importPptx(file, onProgress), imagesOnly: true };
  }
  if (kind === "image") {
    const src = await fileToDataUrl(file);
    const { w, h } = await imgSize(src);
    return {
      kind,
      title,
      pages: [{ blocks: [{ kind: "img", src, w, h }] }],
      imagesOnly: true,
    };
  }
  const text = await file.text();
  return {
    kind,
    title,
    pages: importPlain(text, kind === "md"),
    imagesOnly: false,
  };
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}

/** الصور اللي مقاسها 0 (من HTML) بيتقارن مقاسها الحقيقي قبل البناء */
async function resolveImgSizes(doc: ConvDoc): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const pg of doc.pages) {
    for (const b of pg.blocks) {
      if (b.kind === "img" && (!b.w || !b.h)) {
        jobs.push(
          imgSize(b.src).then(({ w, h }) => {
            b.w = w;
            b.h = h;
          })
        );
      }
    }
  }
  await Promise.all(jobs);
}

/* ---------------- بناء DOM بنية المحرر ---------------- */

/** عرض صورة داخل الورقة — صفحة PDF كاملة تاخد عرض الورقة تقريبًا،
 * والصور العادية بتفضل بمقاسها الطبيعي (مع حد أقصى) */
function imgWidthPx(b: ConvImgBlock): number {
  if (b.w >= 900) return 700; /* صفحة PDF/سكان — عرض الورقة تقريبًا */
  return Math.min(640, Math.max(120, b.w || 400));
}

/** بناء عنصر محتوى بنفس بنية المحرر — كل مصدّرات البرنامج بتشتغل عليه مباشرة.
 * العنصر بيتعلّق خارج الشاشة عشان الستايلات والخطوط تتطبق صح */
export async function buildConvContentEl(doc: ConvDoc): Promise<HTMLElement> {
  await resolveImgSizes(doc);
  const root = document.createElement("div");
  root.className = "paper conv-paper";
  root.style.cssText =
    "position:fixed;left:-30000px;top:0;width:794px;min-height:200px;pointer-events:none;z-index:-1;";
  const content = document.createElement("div");
  content.className = "doc-content";
  root.appendChild(content);
  const frag = document.createDocumentFragment();
  for (const pg of doc.pages) {
    for (const b of pg.blocks) {
      if (b.kind === "img") {
        const wrap = document.createElement("div");
        wrap.className = "img-block";
        const im = document.createElement("img");
        im.src = b.src;
        im.style.width = `${imgWidthPx(b)}px`;
        im.alt = "";
        wrap.appendChild(im);
        frag.appendChild(wrap);
      } else {
        const tag = b.tag === "quote" ? "blockquote" : b.tag;
        const el = document.createElement(tag === "li" ? "p" : tag);
        el.innerHTML = b.html;
        if (b.tag === "li") {
          el.style.paddingInlineStart = "1.4em";
          const dot = document.createElement("span");
          dot.textContent = "• ";
          el.prepend(dot);
        }
        frag.appendChild(el);
      }
    }
  }
  content.appendChild(frag);
  document.body.appendChild(root);
  return content;
}

/* ---------------- التنزيل ---------------- */

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** صفحات مبنية → صور dataURL (نفس خدعة التصوير المثبتة في exportPagesToPdf:
 * كل صفحة بتترفع لنافذة ثابتة عند (0,0) وبتتصور منها) */
async function pagesToImageDataUrls(
  pages: HTMLElement[],
  type: "image/jpeg" | "image/png",
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  const html2canvas = (await import("html2canvas-pro")).default;
  const out: string[] = [];
  for (let i = 0; i < pages.length; i += 1) {
    const pageEl = pages[i]!;
    const w = Math.ceil(pageEl.offsetWidth);
    const h = Math.ceil(pageEl.offsetHeight);
    const win = document.createElement("div");
    win.style.cssText = `position:fixed;top:0;left:0;z-index:-1;pointer-events:none;overflow:hidden;width:${w}px;height:${h}px;background:#ffffff;`;
    const parent = pageEl.parentElement;
    win.appendChild(pageEl);
    document.body.appendChild(win);
    try {
      const canvas = await html2canvas(pageEl, {
        scale: Math.min(2.2, Math.max(1.5, 1600 / Math.max(1, w))),
        backgroundColor: "#ffffff",
        useCORS: true,
        imageTimeout: 4000,
        logging: false,
        x: 0,
        y: 0,
        width: w,
        height: h,
        windowWidth: window.innerWidth,
        windowHeight: window.innerHeight,
        scrollX: 0,
        scrollY: 0,
      });
      out.push(canvas.toDataURL(type, 0.92));
      canvas.width = 0;
      canvas.height = 0;
    } finally {
      if (parent) parent.insertBefore(pageEl, parent.firstChild);
      else win.removeChild(pageEl);
      win.remove();
    }
    onProgress?.(i + 1, pages.length);
  }
  return out;
}

export interface ConvResult {
  fileName: string;
  /** عدد صفحات/شرائح الملف النازل (للرسالة) */
  count: number;
}

/** الصيغ المدعومة لكل نوع ملف — الواجهة بتعرض منها المتاح بس */
export function availableTargets(kind: ConvKind): ConvTarget[] {
  if (kind === "image") return ["pdf", "docx", "pptx", "jpg", "png"];
  if (kind === "unknown") return [];
  return ["pdf", "docx", "pptx", "txt", "jpg", "png"];
}

export const TARGET_LABEL: Record<ConvTarget, string> = {
  pdf: "PDF",
  docx: "Word",
  pptx: "PowerPoint",
  txt: "TXT",
  jpg: "صور JPG",
  png: "صور PNG",
};

/* ---------------- مسار الجودة الأصلية (مستند صفحات صور) ----------------
 * لما المستند كله صفحات صور (PDF مرفوع أو صورة) مفيش لازمة نعيد نصّفه
 * على صفحات A4 ولا نتصوره بـhtml2canvas — بنبني الملف النازل من صور
 * الصفحات نفسها: مفيش تضرير ولا تصغير ولا عناوين زيادة — جودة أصلى */

/** هل المستند كله صور صفحات؟ (PDF/صور مرفوعة — من غير أي نص) */
function docIsPagesOnly(doc: ConvDoc): boolean {
  const blocks = doc.pages.flatMap((p) => p.blocks);
  return blocks.length > 0 && blocks.every((b) => b.kind === "img");
}

/* ---------------- تقطيع الصفحات الطويلة (متواصل) ----------------
 * ملفات «متواصل» بتيجي صفحة واحدة عملاقة (نسبة طول/عرض ممكن توصل 20×) —
 * لو نزّلتها صفحة/شريحة واحدة بتطلع صغيرة مش مقروءة، ولو PDF بتعدي حد
 * مقاس صفحة الـPDF نفسه. بنقطّعها لصفحات طبيعية (نسبة A4) عند أقرب سطر
 * فاضي (صف بيضا) قريب من نقطة القص — فالمحتوى بيكمّل من غير ما حرف يتقص */

/** صفحات طويلة تعدي نسبة A4 بكتير؟ (متواصل) */
function hasTallPages(doc: ConvDoc): boolean {
  return doc.pages.some((pg) =>
    pg.blocks.some((b) => b.kind === "img" && b.h / Math.max(1, b.w) > 2.5)
  );
}

/** أقرب صف فاضي (بيض) حوالين الصف yTarget — بنرسم شريط رفيع حوالين النقطة
 * وندوّر على الصف اللي فيه أكتر عدد بكسلات بيضا، فالقص بيقع بين السطور */
async function findWhiteCutRow(
  im: HTMLImageElement,
  w: number,
  yTarget: number,
  win: number,
  yMin: number,
  yMax: number
): Promise<number> {
  const y0 = Math.max(0, yTarget - win);
  const y1 = Math.min(im.naturalHeight, yTarget + win);
  const h = y1 - y0;
  if (h <= 4) return yTarget;
  const cv = document.createElement("canvas");
  cv.width = Math.min(600, w);
  cv.height = h;
  const cx = cv.getContext("2d");
  if (!cx) return yTarget;
  /* بنرسم الشريط مصغّر عرضيًا — كفاية للحكم على البياض وبأداء أسرع */
  const sw = cv.width;
  cx.drawImage(im, 0, y0, w, h, 0, 0, sw, h);
  const d = cx.getImageData(0, 0, sw, h).data;
  let bestRow = -1;
  let bestScore = -1;
  for (let y = 0; y < h; y += 1) {
    let white = 0;
    for (let x = 0; x < sw; x += 1) {
      const i = (y * sw + x) * 4;
      const lum = 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
      if (lum > 205) white += 1;
    }
    /* بنفضّل الصف الأبعد عن حدود الملف (عشان ما نقصّوش أول/آخر سطر في الصفحة) */
    const nearEdge = y < 6 || y > h - 7;
    const score = white * (nearEdge ? 0.55 : 1);
    if (score > bestScore) {
      bestScore = score;
      bestRow = y;
    }
  }
  void yMin;
  void yMax;
  const cut = y0 + (bestRow >= 0 ? bestRow : Math.floor(h / 2));
  return cut;
}

/** تقطيع صفحات المتواصل الطويلة لصفحات عادية — بيشتغل على أي مستند صور صفحات */
async function splitTallPages(
  doc: ConvDoc,
  onProgress?: (msg: string) => void
): Promise<ConvDoc> {
  if (!hasTallPages(doc)) return doc;
  const total = doc.pages.reduce(
    (n, pg) => n + pg.blocks.filter((b) => b.kind === "img" && b.h / Math.max(1, b.w) > 2.5).length,
    0
  );
  onProgress?.("الملف متواصل — بقسّم الصفحة الطويلة لصفحات عادية...");
  const pages: ConvPage[] = [];
  for (const pg of doc.pages) {
    for (const b of pg.blocks) {
      if (b.kind !== "img" || b.h / Math.max(1, b.w) <= 2.5) {
        pages.push({ blocks: [b] });
        continue;
      }
      const im = new Image();
      im.src = b.src;
      await im.decode();
      const w = b.w;
      const h = im.naturalHeight || b.h;
      const chunkH = Math.round(w * 1.294); /* قطعة بنسبة A4 */
      const n = Math.max(1, Math.ceil(h / chunkH));
      let y = 0;
      for (let i = 0; i < n; i += 1) {
        const y0 = y;
        let y1 = Math.min(h, y0 + chunkH);
        if (i < n - 1) {
          /* نقص عند أقرب سطر فاضي قريب من نقطة القص — من غير ما نقص حرف */
          const cut = await findWhiteCutRow(im, w, y1, 90, y0 + 200, h - 200);
          if (cut > y0 + 200 && cut < y1 + 90) y1 = cut;
        }
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = y1 - y0;
        const cx = cv.getContext("2d");
        if (!cx) continue;
        cx.fillStyle = "#ffffff";
        cx.fillRect(0, 0, w, cv.height);
        cx.drawImage(im, 0, y0, w, y1 - y0, 0, 0, w, y1 - y0);
        const src = cv.toDataURL("image/jpeg", 0.92);
        pages.push({ blocks: [{ kind: "img", src, w, h: y1 - y0 }] });
        y = y1;
        onProgress?.(
          `بقسّم الصفحة الطويلة — ${pages.filter((p) => p.blocks.length).length} صفحة لحد دلوقتي...`
        );
        await new Promise((r) => setTimeout(r, 0));
      }
      void total;
    }
  }
  return { ...doc, pages };
}

/** dataURL → بايتات */
async function dataUrlBytes(src: string): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(src);
  return new Uint8Array(await res.arrayBuffer());
}

/** صورة (أي نوع) → بايتات JPEG — لو الجيبيج أصلاً بترجع زي ما هي من غير لمسة */
async function asJpegBytes(
  src: string
): Promise<{ bytes: Uint8Array<ArrayBuffer>; w: number; h: number }> {
  const raw = await dataUrlBytes(src);
  if (raw[0] === 0xff && raw[1] === 0xd8) {
    const dim = parseJpegSize(raw) ?? { w: 1300, h: 1840, comp: 3 };
    return { bytes: raw, w: dim.w, h: dim.h };
  }
  const { w, h } = await imgSize(src);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const cx = cv.getContext("2d");
  if (!cx) throw new Error("معرفش أقرا الصورة");
  const im = new Image();
  im.src = src;
  await im.decode();
  cx.drawImage(im, 0, 0, w, h);
  const du = cv.toDataURL("image/jpeg", 0.92);
  return { bytes: await dataUrlBytes(du), w, h };
}

/** صورة → بايتات PNG (بتفك وتترمز تاني بس من الأصل — مفيش تصوير صفحة) */
async function asPngBytes(
  src: string
): Promise<{ bytes: Uint8Array<ArrayBuffer>; w: number; h: number }> {
  const { w, h } = await imgSize(src);
  const im = new Image();
  im.src = src;
  await im.decode();
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const cx = cv.getContext("2d");
  if (!cx) throw new Error("معرفش أقرا الصورة");
  cx.drawImage(im, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/png"));
  if (!blob) throw new Error("معرفش أرمز الصورة PNG");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
}

/** PDF/صور → ملف PDF جديد: كل صفحة بمقاسها الحقيقي بالظبط (النقطة = 0.75 بكسل) */
async function pagesOnlyToPdf(
  doc: ConvDoc,
  onProgress?: (msg: string) => void
): Promise<ConvResult> {
  const { PdfDownloadJob } = await import("./pdf-job");
  const imgs = doc.pages.flatMap((p) => p.blocks).filter((b): b is ConvImgBlock => b.kind === "img");
  const job = await PdfDownloadJob.create();
  for (let i = 0; i < imgs.length; i += 1) {
    onProgress?.(`بجهّز صفحة ${i + 1} من ${imgs.length}...`);
    const { bytes, w, h } = await asJpegBytes(imgs[i]!.src);
    await job.addPage({
      jpeg: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      xPt: 0,
      yTopPt: 0,
      wPt: Math.max(1, Math.round(w * 0.75)),
      hPt: Math.max(1, Math.round(h * 0.75)),
    });
    await new Promise((r) => setTimeout(r, 4));
  }
  const fileName = `${doc.title}.pdf`;
  const count = await job.finishAndDownload(fileName);
  return { fileName, count };
}

/** PDF/صور → صور JPG/PNG: كل صفحة بتنزل زي ما هي — ولو أكتر من صفحة ZIP واحد */
async function pagesOnlyToImages(
  doc: ConvDoc,
  target: "jpg" | "png",
  onProgress?: (msg: string) => void
): Promise<ConvResult> {
  const imgs = doc.pages.flatMap((p) => p.blocks).filter((b): b is ConvImgBlock => b.kind === "img");
  const mime = target === "png" ? "image/png" : "image/jpeg";
  const ext = target === "png" ? "png" : "jpg";
  const parts: { name: string; bytes: Uint8Array<ArrayBuffer> }[] = [];
  for (let i = 0; i < imgs.length; i += 1) {
    onProgress?.(`بجهّز الصورة ${i + 1} من ${imgs.length}...`);
    const got = target === "png" ? await asPngBytes(imgs[i]!.src) : await asJpegBytes(imgs[i]!.src);
    parts.push({ name: `${doc.title}-${String(i + 1).padStart(2, "0")}.${ext}`, bytes: got.bytes });
  }
  if (parts.length === 1) {
    const one = parts[0]!;
    downloadBlob(new Blob([one.bytes], { type: mime }), `${doc.title}.${ext}`);
    return { fileName: `${doc.title}.${ext}`, count: 1 };
  }
  onProgress?.("بجمع الصور في ملف ZIP...");
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const p of parts) zip.file(p.name, p.bytes);
  const zipBlob = await zip.generateAsync({ type: "blob" });
  const fileName = `${doc.title}-صور.zip`;
  downloadBlob(zipBlob, fileName);
  return { fileName, count: parts.length };
}

/** التحويل نفسه — بياخد الملف والصيغة المطلوبة وينزّل الناتج على الجهاز */
export async function convertFile(
  file: File,
  target: ConvTarget,
  onProgress?: (msg: string) => void
): Promise<ConvResult> {
  const kind = detectConvKind(file.name, file.type);
  if (!availableTargets(kind).includes(target)) {
    throw new Error("الصيغة دي مش متاحة للملف ده");
  }
  onProgress?.("بقرأ الملف...");
  const imported = await importToConv(file);
  /* صفحات المتواصل الطويلة (نسبة أطول من 2.5×) بتتقطع لصفحات عادية عند
   * أقرب سطر فاضي — عشان الشرائح والصفحات تطلع كبيرة مقروءة ومفيش صفحة
   * عملاقة صغيرة ولا حروف مقصوصة */
  const doc = await splitTallPages(imported, onProgress);
  const base = doc.title;
  const pagesOnly = docIsPagesOnly(doc);

  /* مسار الجودة الأصلية: مستند صفحات صور (PDF/صورة) — الملف النازل بيتبني
   * من صور الصفحات نفسها مباشرة: PDF بمقاس الصفحات الأصلي، وصور من غير
   * إعادة تصوير — مفيش تصغير ولا تشويه ولا صفحات فاضية */
  if (pagesOnly && (target === "pdf" || target === "jpg" || target === "png")) {
    if (target === "pdf") {
      onProgress?.("بجمّع الـ PDF بالصفحات الأصلية...");
      return await pagesOnlyToPdf(doc, onProgress);
    }
    return await pagesOnlyToImages(doc, target, onProgress);
  }

  const contentEl = await buildConvContentEl(doc);
  try {
    await document.fonts.ready;
    await waitForImages(contentEl);
    const { buildPdfPages } = await import("./paginate");
    const now = new Date();

    if (target === "pdf") {
      onProgress?.("بجهّز صفحات الـ PDF...");
      const b = buildPdfPages({
        contentEl,
        title: doc.title,
        now,
        paperW: 794,
        showHeader: true,
      });
      onProgress?.(`بصوّر ${b.total} صفحة...`);
      const { exportPagesToPdf } = await import("./paginate");
      await exportPagesToPdf(b.pages, doc.title);
      return { fileName: `${base}.pdf`, count: b.total };
    }

    if (target === "docx") {
      onProgress?.("بجهّز ملف الـ Word...");
      const { blob, fileName } = await exportDocx(contentEl, {
        title: doc.title,
        showHeader: !pagesOnly,
        now,
      });
      downloadBlob(blob, fileName);
      return { fileName, count: doc.pages.length };
    }

    if (target === "pptx") {
      onProgress?.("بجهّز شرائح الـ PowerPoint...");
      const { blob, fileName } = await exportPptx(contentEl, {
        title: doc.title,
        showHeader: !pagesOnly,
        now,
      });
      downloadBlob(blob, fileName);
      return { fileName, count: doc.pages.length };
    }

    if (target === "txt") {
      onProgress?.("بستخرج النص...");
      const chunks: string[] = [];
      /* لو الـ PDF أصلاً فيله نص مستخرج — بنستخدمه الأول */
      const pdfTexts = (doc as ConvDoc & { texts?: string[] }).texts;
      if (doc.kind === "pdf" && pdfTexts?.some((t) => t.trim())) {
        for (let i = 0; i < pdfTexts.length; i += 1) {
          const t = (pdfTexts[i] ?? "").trim();
          if (t) chunks.push(t);
        }
      } else {
        const tmp = document.createElement("div");
        for (const pg of doc.pages) {
          for (const b of pg.blocks) {
            if (b.kind === "text") {
              tmp.innerHTML = b.html;
              chunks.push((tmp.textContent ?? "").trim());
            } else {
              chunks.push("[صورة]");
            }
          }
        }
      }
      const blob = new Blob([chunks.filter(Boolean).join("\n\n")], {
        type: "text/plain;charset=utf-8",
      });
      downloadBlob(blob, `${base}.txt`);
      return { fileName: `${base}.txt`, count: doc.pages.length };
    }

    /* صور JPG / PNG */
    onProgress?.("بجهّز الصفحات...");
    const b = buildPdfPages({
      contentEl,
      title: doc.title,
      now,
      paperW: 794,
      showHeader: true,
    });
    const mime = target === "png" ? "image/png" : "image/jpeg";
    onProgress?.(`بصوّر ${b.total} صفحة...`);
    const dataUrls = await pagesToImageDataUrls(b.pages, mime, (d, t) =>
      onProgress?.(`بصوّر ${d} من ${t}...`)
    );
    const ext = target === "png" ? "png" : "jpg";
    if (dataUrls.length === 1) {
      const bin = atob(dataUrls[0]!.split(",")[1] ?? "");
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      downloadBlob(new Blob([bytes], { type: mime }), `${base}.${ext}`);
      return { fileName: `${base}.${ext}`, count: 1 };
    }
    onProgress?.("بجمع الصور في ملف ZIP...");
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    dataUrls.forEach((du, i) => {
      const bin = atob(du.split(",")[1] ?? "");
      const bytes = new Uint8Array(bin.length);
      for (let j = 0; j < bin.length; j += 1) bytes[j] = bin.charCodeAt(j);
      zip.file(`${base}-${String(i + 1).padStart(2, "0")}.${ext}`, bytes);
    });
    const zipBlob = await zip.generateAsync({ type: "blob" });
    downloadBlob(zipBlob, `${base}-صور.zip`);
    return { fileName: `${base}-صور.zip`, count: dataUrls.length };
  } finally {
    contentEl.closest(".conv-paper")?.remove();
  }
}
