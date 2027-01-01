"use client";

/* ============ عرض الملف والكتابة في الملف نفسه — نسخة النص الحقيقي ============
 * نص الملف نفسه بقى نص حقيقي قدام المستخدم (مش صورة):
 * • تقف بالماوس جمب أي كلمة بالظبط وميظهر مؤشر الكتابة هناك على طول،
 *   وتكتب عادي جدًا — والكتابة بتاخد شكل ولون وحجم ونوع خط السطر اللي
 *   جمبها من الملف نفسه، فمفيش أي فرق بين كتابتك ونص الملف.
 * • بتقدر تمسح أي حرف أو كلمة من نص الملف نفسه بزرار Backspace من
 *   الكيبورد، وتقدر تتحرك بالأسهم بين السطور زي أي محرر نص.
 * • التحديد بالماوس تحديد نص حقيقي — تحدد الكلام اللي انت عايزه براحتك
 *   بالظبط، وشريط «حجم الخط» اللي فوق بتسحب بيه الخط يكبر أو يصغر على
 *   الكلام المحدد، وألوان الكتابة بتتلون على التحديد.
 * • أداة «تحديد» للمربعات والصور: مستطيل انت اللي بترسمه بالماوس بالظبط
 *   (من غير ما البرنامج يلزق في حاجة)، و«امسح المحدد» بيمسحه بلون الورق
 *   اللي حواليه فالخلفية مبتبوظش.
 * • الممحاة لسه شغالة للصور والرسومات بلون الورق من حواليها.
 * • تراجع لكل خطوة، والحفظ بيصوّر النص الحقيقي جوه بكسلات الصفحة فبيطلع
 *   في الـPDF والـWord والباور بوينت زي ما انت شايفه بالمللي.
 * سكرول واحد بس لكل الصفحات، ومن غير أي مربع كتابة ولا لغبطة. */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Eraser,
  FilePenLine,
  Loader2,
  MousePointerClick,
  PenLine,
  Save,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { FileWriteLine } from "@/lib/write-lines";

export interface FileWritePageInput {
  id: string;
  src: string;
  /** لو الصفحة جاية من المستند نفسه — عند الحفظ بنستبدل صورتها هي نفسها */
  el?: HTMLImageElement;
  page: number;
  count: number;
  /** نص الملف الأصلي كسطور حقيقية (من /api/pdf-text-layer) — لو فاضي
   * فالصفحة بتشتغل بالوضع العادي (كتابة جديدة بس) */
  lines?: FileWriteLine[];
  /** اتجاه الصفحة الافتراضي للسطور الجديدة — لو مفيش سطور أصلي نرجع له */
  rtlPage?: boolean;
}

export interface FileWriteSaveItem {
  id: string;
  el?: HTMLImageElement;
  dataUrl: string;
}

/** خطوة ممحاة: نقاط بنِسَب + حجم الفرشاة + لون الورق المتلقط من حوالين الفرشاة */
interface Stroke {
  pts: { x: number; y: number }[];
  sizePct: number;
  color: string;
}

/** مسح بالتحديد: مستطيل المستخدم رسمه بالماوس بالظبط + لون الورق حواليه */
interface RectFill {
  x0Pct: number;
  y0Pct: number;
  x1Pct: number;
  y1Pct: number;
  color: string;
}

interface PageState {
  strokes: Stroke[];
  rects: RectFill[];
}

const EMPTY_PAGE: PageState = { strokes: [], rects: [] };

type UndoStep =
  | { pid: string; kind: "dom"; html: string }
  | { pid: string; kind: "paint"; snap: PageState };

interface SelBoxState {
  pid: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  /** التحديد تحت شوية ولا فوق — عشان الشريط ما يغطيهوش */
  below: boolean;
}

interface FileWriteModeProps {
  open: boolean;
  fileName: string;
  pages: FileWritePageInput[];
  onClose: () => void;
  onSave: (items: FileWriteSaveItem[]) => void;
}

const AR_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/* ألوان الكتابة على الملف — قصادية وسريعة */
const WRITE_COLORS = [
  "#1a1a1a",
  "#dc2626",
  "#1d4ed8",
  "#166534",
  "#c026d3",
  "#ea580c",
];

/* أحجام الممحاة (نسبة من عرض الصفحة) */
const BRUSHES = [
  { label: "صغير", pct: 1.2 },
  { label: "وسط", pct: 2.4 },
  { label: "كبير", pct: 4.5 },
];

/* حجم نص الصفحة الافتراضي للكتابة الجديدة في الفراغ */
const DEFAULT_SIZE_PCT = 0.021;

const DEFAULT_FONT_STACK =
  'Cairo, "Segoe UI", Tahoma, "Noto Naskh Arabic", sans-serif';

function clampPct(v: number, max = 96): number {
  return Math.max(0, Math.min(max, v));
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** بناء HTML سطور الملف — كل سطر عنصر مكانه بالنِسَب، والحجم بيتحسب بـ
 * calc من متغير --pw (عرض الصفحة) فالشكل ثابت لو الشاشة اتغيرت، والنص
 * ما بيتمسحش من الـDOM لو React عمل re-render (الـHTML نفسه متخزن) */
function buildLinesHtml(lines: FileWriteLine[]): string {
  return lines
    .map((l) => {
      const pos = l.rtl
        ? `right:${l.anchorPct.toFixed(3)}%`
        : `left:${l.anchorPct.toFixed(3)}%`;
      const wh = l.isNew ? "pre-wrap" : "pre";
      const maxw = l.isNew ? "max-width:94%;" : "";
      const runs = l.runs
        .map((r) => {
          const w = r.bold ? "700" : "400";
          const st = r.italic ? "italic" : "normal";
          const txt = r.t.length ? escapeHtml(r.t) : "\u200b";
          return `<span style="font-family:${escapeHtml(r.font)};font-size:calc(${r.sizePct.toFixed(6)} * var(--pw));color:${r.color};font-weight:${w};font-style:${st};">${txt}</span>`;
        })
        .join("");
      return `<div class="wl"${l.isNew ? ' data-user="1"' : ""} dir="${l.rtl ? "rtl" : "ltr"}" style="position:absolute;top:${l.yPct.toFixed(3)}%;${pos};line-height:calc(${l.lhPct.toFixed(6)} * var(--pw));white-space:${wh};${maxw}">${runs}</div>`;
    })
    .join("");
}

/* ---------- أدوات الألوان المشتركة ---------- */

function hex2(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");
}

function rgbStr(r: number, g: number, b: number): string {
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
}

/** اللون الغالب (mode) من مجموعة بكسلات — سلّم 32 درجة عشان نلمّع ضوضاء JPEG */
function modeColor(pixels: number[][]): [number, number, number] | null {
  if (!pixels.length) return null;
  const bins = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (const [r, g, b] of pixels) {
    const key = `${r >> 3}_${g >> 3}_${b >> 3}`;
    const cur = bins.get(key);
    if (cur) {
      cur.n += 1;
      cur.r += r;
      cur.g += g;
      cur.b += b;
    } else {
      bins.set(key, { n: 1, r, g, b });
    }
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const v of bins.values()) {
    if (!best || v.n > best.n) best = v;
  }
  if (!best) return null;
  return [best.r / best.n, best.g / best.n, best.b / best.n];
}

function modeColorHex(pixels: number[][]): string | null {
  const rgb = modeColor(pixels);
  return rgb ? rgbStr(rgb[0], rgb[1], rgb[2]) : null;
}

/** رسم خط ممحاة على الكانفاس — دوائر متراكبة على طول المسار بلون الورق */
function paintStroke(
  ctx: CanvasRenderingContext2D,
  s: Stroke,
  W: number,
  H: number
): void {
  const r = Math.max(1, (s.sizePct / 100) * W);
  ctx.fillStyle = s.color;
  const px = (v: number, axis: "x" | "y") =>
    axis === "x" ? (v / 100) * W : (v / 100) * H;
  let prev = s.pts[0];
  for (let i = 1; i < s.pts.length; i += 1) {
    const cur = s.pts[i]!;
    const dist = Math.hypot(
      px(cur.x, "x") - px(prev.x, "x"),
      px(cur.y, "y") - px(prev.y, "y")
    );
    const step = Math.max(1, Math.ceil(dist / (r / 3)));
    for (let k = 1; k <= step; k += 1) {
      const ix = px(prev.x, "x") + ((px(cur.x, "x") - px(prev.x, "x")) * k) / step;
      const iy = px(prev.y, "y") + ((px(cur.y, "y") - px(prev.y, "y")) * k) / step;
      ctx.beginPath();
      ctx.arc(ix, iy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    prev = cur;
  }
  if (s.pts.length === 1 && prev) {
    ctx.beginPath();
    ctx.arc(px(prev.x, "x"), px(prev.y, "y"), r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** رسم مستطيل المسح بالتحديد — تعبئة بلون الورق من حوالين التحديد */
function paintRect(
  ctx: CanvasRenderingContext2D,
  r: RectFill,
  W: number,
  H: number
): void {
  const x = (Math.min(r.x0Pct, r.x1Pct) / 100) * W;
  const y = (Math.min(r.y0Pct, r.y1Pct) / 100) * H;
  const w = (Math.abs(r.x1Pct - r.x0Pct) / 100) * W;
  const h = (Math.abs(r.y1Pct - r.y0Pct) / 100) * H;
  ctx.fillStyle = r.color;
  ctx.fillRect(x, y, Math.max(1, w), Math.max(1, h));
}

/* ---------- مساعدة المؤشر والسطور ---------- */

function placeCaretAt(el: HTMLElement, atEnd: boolean): void {
  try {
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(!atEnd);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
  } catch {
    /* مش مهم */
  }
}

function lineIsEmpty(line: Element): boolean {
  return (line.textContent ?? "").replace(/\u200b/g, "").trim() === "";
}

/** السطور اللي في صفحة معينة (عناصر .wl على مستوى الحاوية) */
function linesOf(tl: HTMLElement | null): HTMLElement[] {
  if (!tl) return [];
  return Array.from(tl.querySelectorAll(":scope > .wl")) as HTMLElement[];
}

/** تقسيم الـspans اللي التحديد بتاعها جزئي — عشان التنسيق يتطبق على
 * الجزء المحدد بس. بيرجّع قايمة الـspans اللي جوه التحديد بالكامل. */
function collectSelSpans(r: Range): HTMLElement[] {
  const anchorEl =
    r.commonAncestorContainer instanceof Element
      ? r.commonAncestorContainer
      : r.commonAncestorContainer.parentElement;
  const tl = anchorEl?.closest(".tl") as HTMLElement | null;
  if (!tl) return [];
  const out: HTMLElement[] = [];
  for (const sp of Array.from(tl.querySelectorAll(".wl span"))) {
    if (!r.intersectsNode(sp)) continue;
    let fully = false;
    try {
      const sBefore = r.comparePoint(sp, 0);
      const after = r.comparePoint(sp, sp.childNodes.length);
      fully = sBefore !== -1 && after !== 1;
    } catch {
      fully = false;
    }
    if (fully) {
      out.push(sp as HTMLElement);
      continue;
    }
    /* جزئي: نقسم عقدة النص عند بداية ونهاية التحديد ونلف الجزء الأوسط */
    const spEl = sp as HTMLElement;
    const tn = Array.from(spEl.childNodes).find(
      (n) => n.nodeType === Node.TEXT_NODE && r.intersectsNode(n)
    ) as Text | undefined;
    if (!tn || tn.length === 0) {
      out.push(spEl);
      continue;
    }
    let s = 0;
    let e = tn.length;
    if (r.startContainer === tn) s = r.startOffset;
    if (r.endContainer === tn) e = r.endOffset;
    if (r.startContainer === spEl) s = 0;
    if (r.endContainer === spEl) e = tn.length;
    if (s <= 0 && e >= tn.length) {
      out.push(spEl);
      continue;
    }
    const tail = tn.length - e;
    if (tail > 0) tn.splitText(e);
    let mid: Text = tn;
    if (s > 0) mid = tn.splitText(s);
    const wrap = document.createElement("span");
    wrap.style.cssText = spEl.style.cssText;
    mid.replaceWith(wrap);
    wrap.appendChild(mid);
    out.push(wrap);
  }
  return out;
}

/** احتياط لو التصوير بـhtml2canvas فشل: رسم كل span على الكانفاس بإيدينا */
function manualBake(
  tl: HTMLElement,
  natW: number,
  natH: number,
  dispW: number,
  dispH: number,
  wrap: HTMLElement
): HTMLCanvasElement | null {
  const cv = document.createElement("canvas");
  cv.width = natW;
  cv.height = natH;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  const k = natW / Math.max(1, dispW);
  const wrect = wrap.getBoundingClientRect();
  for (const line of linesOf(tl)) {
    const dir = line.getAttribute("dir") === "rtl" ? "rtl" : "ltr";
    for (const sp of Array.from(line.querySelectorAll("span"))) {
      const el = sp as HTMLElement;
      const txt = el.textContent ?? "";
      if (!txt || !txt.replace(/\u200b/g, "").trim()) continue;
      const rect = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize) * k;
      if (fs <= 0) continue;
      ctx.font = `${cs.fontStyle === "italic" ? "italic " : ""}${cs.fontWeight || 400} ${fs}px ${cs.fontFamily}`;
      ctx.fillStyle = cs.color;
      ctx.direction = dir === "rtl" ? "rtl" : "ltr";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      const m = ctx.measureText("Xg");
      const asc = (m as TextMetrics & { fontBoundingBoxAscent?: number })
        .fontBoundingBoxAscent ?? fs * 0.82;
      const desc = (m as TextMetrics & { fontBoundingBoxDescent?: number })
        .fontBoundingBoxDescent ?? fs * 0.24;
      const h = rect.height || (asc + desc) / k;
      const x = (rect.left - wrect.left) * k;
      const baseline = (rect.top - wrect.top) * k + (h - (asc + desc)) / 2 + asc;
      ctx.fillText(txt.replace(/\u200b/g, ""), x, baseline);
    }
  }
  void dispH;
  return cv;
}

export default function FileWriteMode({
  open,
  fileName,
  pages,
  onClose,
  onSave,
}: FileWriteModeProps) {
  const [tool, setTool] = useState<"text" | "erase" | "pick">("text");
  const [brushPct, setBrushPct] = useState(BRUSHES[1]!.pct);
  const [states, setStates] = useState<Record<string, PageState>>({});
  const [saving, setSaving] = useState(false);
  const [exitArmed, setExitArmed] = useState(false);
  const [dispW, setDispW] = useState(860);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  /** شريط التحديد العائم (للنص المحدد بالماوس) */
  const [selBox, setSelBox] = useState<SelBoxState | null>(null);
  /** قيمة شريط حجم الخط المعروضة (px على مقاس العرض الحالي) */
  const [sliderSize, setSliderSize] = useState(18);
  /** التحديد بالمستطيل (أداة تحديد) */
  const [pickSel, setPickSel] = useState<{
    pid: string;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  const imgRefs = useRef<Record<string, HTMLImageElement | null>>({});
  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const wrapRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const tlRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const sampleRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const undoRef = useRef<UndoStep[]>([]);
  const [undoLen, setUndoLen] = useState(0);
  const liveStrokeRef = useRef<{ pageId: string; stroke: Stroke } | null>(null);
  const rectDragRef = useRef<{
    pid: string;
    x0: number;
    y0: number;
    active: boolean;
  } | null>(null);
  /** الـspans المحددة حاليًا (للتطبيق المتكرر أثناء سحب الشريط) */
  const selSpansRef = useRef<{
    pid: string;
    spans: HTMLElement[];
    sizes: number[];
    base: number;
    undoPushed: boolean;
  } | null>(null);
  const sliderBaseRef = useRef<number | null>(null);
  /** لقطة التحديد النصي الحالي — الشريط والألوان بيشتغلوا عليها حتى لو
   * المتصفح فرّغ التحديد مع الدوستة بره الصفحة */
  const selRangeRef = useRef<{ pid: string; range: Range } | null>(null);
  /** حرس السحب: أثناء سحب شريط الخط ممنوع selectionchange يلمس اللقطة */
  const sliderActiveRef = useRef(false);
  /** حرس شريط التحديد العائم — الدوستة على الألوان/المسح ما تفرّغش اللقطة */
  const toolbarGuardRef = useRef(false);

  const linesHtmlOf = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of pages) {
      map[p.id] = buildLinesHtml(p.lines ?? []);
    }
    return map;
  }, [pages]);

  /* عرض الصفحة المناسب: يقعد في الشاشة من غير سكرول جانبي */
  useEffect(() => {
    if (!open) return;
    setTool("text");
    setPickSel(null);
    setSelBox(null);
    const fit = () =>
      setDispW(Math.max(360, Math.min(940, window.innerWidth - 64)));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [open]);

  /* قفل سكرول الصفحة الرئيسية */
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const stateOf = useCallback(
    (pid: string): PageState => states[pid] ?? EMPTY_PAGE,
    [states]
  );

  const pushUndo = useCallback((step: UndoStep) => {
    undoRef.current.push(step);
    if (undoRef.current.length > 60) undoRef.current.shift();
    setUndoLen(undoRef.current.length);
  }, []);

  const handleUndo = useCallback(() => {
    const last = undoRef.current.pop();
    setUndoLen(undoRef.current.length);
    if (!last) return;
    if (last.kind === "dom") {
      const tl = tlRefs.current[last.pid];
      if (tl) tl.innerHTML = last.html;
      setSelBox(null);
      selSpansRef.current = null;
    } else {
      setStates((s) => ({ ...s, [last.pid]: last.snap }));
    }
    setPickSel(null);
  }, []);

  /* ---------- إعادة رسم طبقة المسح من الحالة ---------- */
  const repaint = useCallback(
    (pid: string) => {
      const cv = canvasRefs.current[pid];
      const img = imgRefs.current[pid];
      const ratio = ratios[pid] ?? 1.414;
      if (!cv || !img || !img.naturalWidth) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = dispW;
      const H = dispW * ratio;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
      }
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const st = states[pid];
      if (!st) return;
      for (const s of st.strokes) paintStroke(ctx, s, W, H);
      for (const r of st.rects) paintRect(ctx, r, W, H);
    },
    [dispW, ratios, states]
  );

  useEffect(() => {
    if (!open) return;
    for (const p of pages) repaint(p.id);
  }, [open, pages, repaint]);

  /* ---------- كانفاس العيّنة: لقط ألوان الورق ---------- */
  const ensureSample = useCallback((pid: string): HTMLCanvasElement | null => {
    if (sampleRefs.current[pid]) return sampleRefs.current[pid];
    const img = imgRefs.current[pid];
    if (!img || !img.naturalWidth) return null;
    const k = Math.min(1, 1000 / img.naturalWidth);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    sampleRefs.current[pid] = c;
    return c;
  }, []);

  /** بكسلات إطار من حوالين مستطيل (بالنِسَب) — من غير جوه المستطيل نفسه */
  const ringPixels = useCallback(
    (pid: string, x0: number, y0: number, x1: number, y1: number): number[][] => {
      const c = ensureSample(pid);
      if (!c) return [];
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) return [];
      const pad = Math.max(4, Math.round(c.width * 0.015));
      const X0 = Math.max(0, Math.round((x0 / 100) * c.width) - pad);
      const X1 = Math.min(c.width - 1, Math.round((x1 / 100) * c.width) + pad);
      const Y0 = Math.max(0, Math.round((y0 / 100) * c.height) - pad);
      const Y1 = Math.min(c.height - 1, Math.round((y1 / 100) * c.height) + pad);
      const w = X1 - X0 + 1;
      const h = Y1 - Y0 + 1;
      if (w <= 0 || h <= 0) return [];
      const d = ctx.getImageData(X0, Y0, w, h).data;
      const out: number[][] = [];
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const gx = X0 + x;
          const gy = Y0 + y;
          const inside =
            gx >= X0 + pad && gx <= X1 - pad && gy >= Y0 + pad && gy <= Y1 - pad;
          if (inside) continue;
          const i = (y * w + x) * 4;
          if (d[i + 3]! < 40) continue;
          out.push([d[i]!, d[i + 1]!, d[i + 2]!]);
        }
      }
      return out;
    },
    [ensureSample]
  );

  /** لون الورق من إطار حوالين المستطيل */
  const ringColor = useCallback(
    (pid: string, x0: number, y0: number, x1: number, y1: number): string => {
      const got = modeColorHex(ringPixels(pid, x0, y0, x1, y1));
      if (got) return got;
      const c = ensureSample(pid);
      if (!c) return "#ffffff";
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) return "#ffffff";
      const d = ctx.getImageData(0, 0, c.width, Math.min(c.height, 12)).data;
      const px: number[][] = [];
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3]! < 40) continue;
        px.push([d[i]!, d[i + 1]!, d[i + 2]!]);
      }
      return modeColorHex(px) ?? "#ffffff";
    },
    [ensureSample, ringPixels]
  );

  /* ---------- الكتابة: وقوف بالمؤشر وكتابة حقيقية في نص الملف ---------- */

  /** سطر جديد في نقطة الدوسة — بياخد شكل ولون وحجم أقرب سطر في الملف */
  const createLineAt = useCallback(
    (pid: string, xPct: number, yPct: number) => {
      const tl = tlRefs.current[pid];
      const wrap = wrapRefs.current[pid];
      if (!tl || !wrap) return;
      pushUndo({ pid, kind: "dom", html: tl.innerHTML });
      const ratio = ratios[pid] ?? 1.414;
      const dispH = dispW * ratio;
      /* أقرب سطر للدوسة — منه بناخد الشكل واللون والحجم والاتجاه */
      const lines = linesOf(tl);
      let best: HTMLElement | null = null;
      let bestD = Infinity;
      const wrect = wrap.getBoundingClientRect();
      for (const ln of lines) {
        const r = ln.getBoundingClientRect();
        const cx = (r.left + r.right) / 2 - wrect.left;
        const cy = (r.top + r.bottom) / 2 - wrect.top;
        const dx = (xPct / 100) * wrect.width - cx;
        const dy = (yPct / 100) * wrect.height - cy;
        const d = Math.hypot(dx, dy * 1.6);
        if (d < bestD) {
          bestD = d;
          best = ln;
        }
      }
      let sizePct = DEFAULT_SIZE_PCT;
      let color = "#1a1a1a";
      let font = DEFAULT_FONT_STACK;
      let bold = false;
      let italic = false;
      let rtl = true;
      if (best) {
        rtl = best.getAttribute("dir") === "rtl";
        const spans = Array.from(best.querySelectorAll("span")) as HTMLElement[];
        /* أقرب span أفقيًا جوه السطر */
        let span = spans[0] ?? null;
        let sd = Infinity;
        const xAbs = (xPct / 100) * wrect.width;
        for (const sp of spans) {
          const r = sp.getBoundingClientRect();
          const cx = (r.left + r.right) / 2 - wrect.left;
          const d = Math.abs(xAbs - cx);
          if (d < sd) {
            sd = d;
            span = sp;
          }
        }
        if (span) {
          const cs = getComputedStyle(span);
          const fs = parseFloat(cs.fontSize);
          if (fs > 0) sizePct = fs / dispW;
          color = rgbStrFromComputed(cs.color) ?? color;
          font = cs.fontFamily || font;
          bold = (parseInt(cs.fontWeight, 10) || 400) >= 600;
          italic = cs.fontStyle === "italic" || cs.fontStyle === "oblique";
        }
      } else {
        rtl = !(pages.find((p) => p.id === pid)?.rtlPage === false);
        /* لون الحبر من حوالين الدوسة (للصفحات من غير طبقة نص) */
        color = sampleInk(pid, xPct, yPct);
      }
      const lhPx = Math.max(10, sizePct * dispW * 1.45);
      const div = document.createElement("div");
      div.className = "wl";
      div.dataset.user = "1";
      div.setAttribute("dir", rtl ? "rtl" : "ltr");
      div.style.cssText = `position:absolute;white-space:pre-wrap;max-width:94%;line-height:${lhPx}px;`;
      if (rtl) div.style.right = `${clampPct(100 - xPct, 99)}%`;
      else div.style.left = `${clampPct(xPct, 99)}%`;
      div.style.top = `${clampPct(yPct - (lhPx / 2 / dispH) * 100, 94)}%`;
      const span = document.createElement("span");
      const w = bold ? "700" : "400";
      const st = italic ? "italic" : "normal";
      span.style.cssText = `font-family:${font};font-size:${sizePct * dispW}px;color:${color};font-weight:${w};font-style:${st};`;
      span.textContent = "\u200b";
      div.appendChild(span);
      tl.appendChild(div);
      setTimeout(() => {
        if (!div.isConnected) return;
        tl.focus();
        placeCaretAt(span, true);
      }, 0);
    },
    [dispW, pages, pushUndo, ratios]
  );

  function rgbStrFromComputed(rgb: string): string | null {
    const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(rgb || "");
    if (!m) return null;
    return rgbStr(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  /** لون الحبر القريب من نقطة الدوسة — للصفحات من غير طبقة نص */
  function sampleInk(pid: string, xPct: number, yPct: number): string {
    const c = ensureSample(pid);
    if (!c) return "#1a1a1a";
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return "#1a1a1a";
    const R = Math.max(10, Math.round(c.width * 0.04));
    const x = Math.round((xPct / 100) * c.width);
    const y = Math.round((yPct / 100) * c.height);
    const x0 = Math.max(0, x - R);
    const y0 = Math.max(0, y - R);
    const x1 = Math.min(c.width - 1, x + R);
    const y1 = Math.min(c.height - 1, y + R);
    const d = ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1).data;
    let lumBest = 765;
    let best: [number, number, number] = [26, 26, 26];
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3]! < 40) continue;
      const lum = d[i]! + d[i + 1]! + d[i + 2]!;
      if (lum < lumBest) {
        lumBest = lum;
        best = [d[i]!, d[i + 1]!, d[i + 2]!];
      }
    }
    if (lumBest >= 720) return "#1a1a1a";
    return rgbStr(...best);
  }

  /** دوسة على طبقة النص: لو داخل سطر موجود — مؤشر عادي (المتصفح بيكمل)،
   * لو في فراغ — سطر جديد هناك */
  const onTlPointerDown = useCallback(
    (e: React.PointerEvent, pid: string) => {
      if (tool !== "text") return;
      const target = e.target as HTMLElement;
      const insideLine = !!target.closest?.(".wl");
      setSelBox(null);
      setPickSel(null);
      if (insideLine) return; // مؤشر عادي جوه النص — المتصفح يكمّل
      e.preventDefault();
      const wrap = wrapRefs.current[pid];
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const xPct = clampPct(((e.clientX - rect.left) / rect.width) * 100, 100);
      const yPct = clampPct(((e.clientY - rect.top) / rect.height) * 100, 100);
      createLineAt(pid, xPct, yPct);
    },
    [createLineAt, tool]
  );

  /** Backspace في أول السطر = دمج بالسطر اللي قبله (زي أي محرر نص)،
   * Delete في آخر السطر = يسحب أول حرف من السطر اللي بعده،
   * والأسهم بتتنقل بين السطور — كل ده نص حقيقي زي وورد بالظبط */
  const onTlKeyDown = useCallback(
    (e: React.KeyboardEvent, pid: string) => {
      const tl = e.currentTarget as HTMLElement;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        tl.blur();
        return;
      }
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      const anchorEl =
        r.startContainer instanceof Element
          ? r.startContainer
          : r.startContainer.parentElement;
      const line = anchorEl?.closest(".wl") as HTMLElement | null;
      if (!line) return;
      const lines = linesOf(tl);
      const idx = lines.indexOf(line);

      if (e.key === "Backspace" && r.collapsed) {
        const pre = document.createRange();
        pre.setStart(line, 0);
        pre.setEnd(r.startContainer, r.startOffset);
        const charsBefore = pre.toString().replace(/\u200b/g, "").length;
        if (charsBefore > 0) return; // مسح حرف عادي — المتصفح يكمّل
        e.preventDefault();
        if (lineIsEmpty(line)) {
          pushUndo({ pid, kind: "dom", html: tl.innerHTML });
          line.remove();
          const prev = idx > 0 ? lines[idx - 1] : null;
          if (prev) placeCaretAt(prev, true);
          return;
        }
        const prev = idx > 0 ? lines[idx - 1] : null;
        if (!prev) return; // أول سطر — مفيش حاجة قبله
        pushUndo({ pid, kind: "dom", html: tl.innerHTML });
        const junction = document.createRange();
        junction.setStart(prev, prev.childNodes.length);
        junction.collapse(true);
        while (line.firstChild) prev.appendChild(line.firstChild);
        line.remove();
        sel.removeAllRanges();
        sel.addRange(junction);
        return;
      }

      if (e.key === "Delete" && r.collapsed) {
        const post = document.createRange();
        post.setStart(r.startContainer, r.startOffset);
        post.setEnd(line, line.childNodes.length);
        const charsAfter = post.toString().replace(/\u200b/g, "").length;
        if (charsAfter > 0) return;
        const next = idx >= 0 && idx < lines.length - 1 ? lines[idx + 1] : null;
        if (!next) return;
        e.preventDefault();
        pushUndo({ pid, kind: "dom", html: tl.innerHTML });
        if (lineIsEmpty(next)) {
          next.remove();
          return;
        }
        const walker = document.createTreeWalker(next, NodeFilter.SHOW_TEXT);
        const tn = walker.nextNode() as Text | null;
        if (tn && tn.length > 0) {
          const del = document.createRange();
          del.setStart(tn, 0);
          del.setEnd(tn, Math.min(tn.length, tn.data.charCodeAt(0) === 0x200b ? 2 : 1));
          del.deleteContents();
        }
        return;
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const cur = r.getBoundingClientRect();
        if (!cur || (!cur.width && !cur.height)) return;
        const target =
          e.key === "ArrowUp"
            ? idx > 0
              ? lines[idx - 1]
              : null
            : idx >= 0 && idx < lines.length - 1
              ? lines[idx + 1]
              : null;
        if (!target) return;
        e.preventDefault();
        const trect = target.getBoundingClientRect();
        const y = e.key === "ArrowUp" ? trect.top + trect.height * 0.3 : trect.bottom - trect.height * 0.3;
        const got = document.caretRangeFromPoint(cur.left + cur.width / 2, y);
        if (got) {
          sel.removeAllRanges();
          sel.addRange(got);
        }
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const rtl = line.getAttribute("dir") === "rtl";
        const pre = document.createRange();
        pre.setStart(line, 0);
        pre.setEnd(r.startContainer, r.startOffset);
        const atStart = pre.toString().replace(/\u200b/g, "").length === 0;
        const post = document.createRange();
        post.setStart(r.startContainer, r.startOffset);
        post.setEnd(line, line.childNodes.length);
        const atEnd = post.toString().replace(/\u200b/g, "").length === 0;
        /* سهم الشمال في سطر عربي (RTL) بيمشي للإمبراطorialية اللي قبله
         * منطقيًا — والسهم اليمين للسطر اللي بعده، والعكس في الإنجليزي */
        const goPrev = (rtl && e.key === "ArrowRight") || (!rtl && e.key === "ArrowLeft");
        const goNext = (rtl && e.key === "ArrowLeft") || (!rtl && e.key === "ArrowRight");
        if (goPrev && atStart && idx > 0) {
          e.preventDefault();
          placeCaretAt(lines[idx - 1]!, true);
        } else if (goNext && atEnd && idx < lines.length - 1) {
          e.preventDefault();
          placeCaretAt(lines[idx + 1]!, false);
        }
      }
    },
    [handleUndo, pushUndo]
  );

  /** تنضيف السطور الفاضية عند الخروج من صفحة */
  const cleanupEmptyLines = useCallback((pid: string) => {
    const tl = tlRefs.current[pid];
    if (!tl) return;
    const sel = window.getSelection();
    const activeLine =
      sel && sel.rangeCount
        ? ((sel.getRangeAt(0).startContainer instanceof Element
            ? (sel.getRangeAt(0).startContainer as Element)
            : sel.getRangeAt(0).startContainer.parentElement
          )?.closest(".wl") as Element | null)
        : null;
    for (const ln of linesOf(tl)) {
      if (ln !== activeLine && lineIsEmpty(ln)) ln.remove();
    }
  }, []);

  /* ---------- شريط التحديد العائم + تطبيق الشكل على النص المحدد ----------
   * لقطة التحديد بتتخزن أول ما التحديد يتعمل — عشان دوسة على الشريط أو
   * الألوان (اللي بتفرّغ التحديد في المتصفح) ما تبوظش الهدف */

  useEffect(() => {
    if (!open) return;
    const onSelChange = () => {
      /* أثناء سحب شريط الخط أو دوستة على شريط التحديد — ممنوع نلمس اللقطة */
      if (sliderActiveRef.current || toolbarGuardRef.current) return;
      const s = window.getSelection();
      if (!s || !s.rangeCount || s.isCollapsed) {
        setSelBox(null);
        selRangeRef.current = null;
        selSpansRef.current = null;
        sliderBaseRef.current = null;
        return;
      }
      const r = s.getRangeAt(0);
      const anchorEl =
        r.startContainer instanceof Element
          ? r.startContainer
          : r.startContainer.parentElement;
      const line = anchorEl?.closest(".wl") as HTMLElement | null;
      if (!line) {
        setSelBox(null);
        selRangeRef.current = null;
        selSpansRef.current = null;
        return;
      }
      const pid = line.closest("[data-pid]")?.getAttribute("data-pid") ?? "";
      const wrap = wrapRefs.current[pid];
      if (!wrap) return;
      const rect = r.getBoundingClientRect();
      const wrect = wrap.getBoundingClientRect();
      const w = wrect.width || 1;
      const h = wrect.height || 1;
      setSelBox({
        pid,
        xPct: ((rect.left - wrect.left) / w) * 100,
        yPct: ((rect.top - wrect.top) / h) * 100,
        wPct: (rect.width / w) * 100,
        hPct: (rect.height / h) * 100,
        below: rect.top - wrect.top < 56,
      });
      /* لقطة التحديد — الشريط والألوان بيشتغلوا عليها لاحقًا */
      try {
        selRangeRef.current = { pid, range: r.cloneRange() };
      } catch {
        selRangeRef.current = null;
      }
      selSpansRef.current = null;
      sliderBaseRef.current = null;
      /* قيمة الشريط = حجم أول span جوه التحديد (من غير أي قسمة) */
      const sp = line.querySelector("span");
      if (sp) {
        const fs = parseFloat(getComputedStyle(sp).fontSize);
        if (fs > 0) setSliderSize(Math.round(fs));
      }
    };
    document.addEventListener("selectionchange", onSelChange);
    return () => document.removeEventListener("selectionchange", onSelChange);
  }, [open]);

  /** تطبيق خاصية على النص المحدد — شغال على لقطة التحديد المحفوظة
   * (مش التحديد الحي اللي المتصفح بيفرغه مع الدوستة على الشريط) */
  const applyToSelection = useCallback(
    (pid: string, kind: "size" | "color" | "weight", value: string) => {
      const tl = tlRefs.current[pid];
      if (!tl) return;
      let r: Range | null = null;
      try {
        r = selRangeRef.current?.pid === pid ? selRangeRef.current.range : null;
      } catch {
        r = null;
      }
      if (!r) {
        const sel = window.getSelection();
        if (sel && sel.rangeCount) r = sel.getRangeAt(0);
      }
      if (!r || r.collapsed) return;
      pushUndo({ pid, kind: "dom", html: tl.innerHTML });
      const spans = collectSelSpans(r);
      if (!spans.length) return;
      for (const sp of spans) {
        if (kind === "size") sp.style.fontSize = value;
        else if (kind === "color") sp.style.color = value;
        else sp.style.fontWeight = value;
      }
      /* نرجّع التحديد على الـspans بعد القسمة + نحدّث اللقطة */
      try {
        const nr = document.createRange();
        nr.setStartBefore(spans[0]!);
        nr.setEndAfter(spans[spans.length - 1]!);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(nr);
        selRangeRef.current = { pid, range: nr.cloneRange() };
      } catch {
        /* التحديد الجديد فشل — التطبيق اتم بنجاح برضه */
      }
      selSpansRef.current = null;
    },
    [pushUndo]
  );

  /** سحب شريط حجم الخط: أول دوسة بتجمّع الـspans من لقطة التحديد، والسحب
   * بيغيّر الحجم على طول — والتراجع بيتسجل قبل أول تغيير */
  const onSliderPointerDown = useCallback(() => {
    sliderActiveRef.current = true;
    sliderBaseRef.current = null;
    const snap = selRangeRef.current;
    if (!snap || !tlRefs.current[snap.pid]) {
      selSpansRef.current = null;
      return;
    }
    let spans: HTMLElement[] = [];
    try {
      spans = collectSelSpans(snap.range);
    } catch {
      spans = [];
    }
    if (!spans.length) {
      selSpansRef.current = null;
      return;
    }
    const sizes = spans.map((sp) => parseFloat(getComputedStyle(sp).fontSize));
    selSpansRef.current = {
      pid: snap.pid,
      spans,
      sizes,
      base: sliderSize,
      undoPushed: false,
    };
    sliderBaseRef.current = sliderSize;
  }, [sliderSize]);

  /* آخر سحب للشريط = نخلّي الحرس */
  useEffect(() => {
    if (!open) return;
    const off = () => {
      sliderActiveRef.current = false;
      toolbarGuardRef.current = false;
    };
    window.addEventListener("pointerup", off);
    window.addEventListener("pointercancel", off);
    return () => {
      window.removeEventListener("pointerup", off);
      window.removeEventListener("pointercancel", off);
    };
  }, [open]);

  const onSliderInput = useCallback(
    (v: number) => {
      const cap = selSpansRef.current;
      if (cap && cap.spans.length && sliderBaseRef.current) {
        const tl = tlRefs.current[cap.pid];
        if (tl && !cap.undoPushed) {
          pushUndo({ pid: cap.pid, kind: "dom", html: tl.innerHTML });
          cap.undoPushed = true;
        }
        const factor = v / Math.max(1, sliderBaseRef.current);
        cap.spans.forEach((sp, i) => {
          const orig = cap.sizes[i] || parseFloat(getComputedStyle(sp).fontSize);
          if (orig > 0) sp.style.fontSize = `${Math.max(4, orig * factor)}px`;
        });
        setSliderSize(v);
        return;
    }
      /* مفيش تحديد — الشريط بيظبط حجم الكتابة الجديدة */
      setSliderSize(v);
    },
    [pushUndo]
  );

  /** مسح النص المحدد بزرار الشريط أو Delete/Backspace — على لقطة التحديد */
  const deleteTextSelection = useCallback(() => {
    const snap = selRangeRef.current;
    let pid = "";
    let r: Range | null = null;
    if (snap) {
      pid = snap.pid;
      r = snap.range;
    } else {
      const s = window.getSelection();
      if (s && s.rangeCount) {
        r = s.getRangeAt(0);
        const anchorEl =
          r.startContainer instanceof Element
            ? r.startContainer
            : r.startContainer.parentElement;
        const line = anchorEl?.closest(".wl") as HTMLElement | null;
        pid = line?.closest("[data-pid]")?.getAttribute("data-pid") ?? "";
      }
    }
    if (!r || r.collapsed || !pid) return;
    const tl = tlRefs.current[pid];
    if (!tl) return;
    pushUndo({ pid, kind: "dom", html: tl.innerHTML });
    r.deleteContents();
    window.getSelection()?.removeAllRanges();
    selRangeRef.current = null;
    for (const ln of linesOf(tl)) {
      if (lineIsEmpty(ln)) ln.remove();
    }
    setSelBox(null);
    selSpansRef.current = null;
  }, [pushUndo]);

  /* ---------- أداة التحديد (مستطيل المستخدم بالظبط — من غير لزوق) ---------- */

  const onWrapPointerDown = useCallback(
    (e: React.PointerEvent, pid: string) => {
      if (tool !== "pick") return;
      e.preventDefault();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* المؤشر اتفك — بنكمل */
      }
      const wrap = wrapRefs.current[pid];
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      rectDragRef.current = {
        pid,
        x0: clampPct(((e.clientX - rect.left) / rect.width) * 100, 100),
        y0: clampPct(((e.clientY - rect.top) / rect.height) * 100, 100),
        active: true,
      };
      setPickSel(null);
    },
    [tool]
  );

  const onWrapPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const d = rectDragRef.current;
      if (!d || !d.active) return;
      const wrap = wrapRefs.current[d.pid];
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      setPickSel({
        pid: d.pid,
        x0: d.x0,
        y0: d.y0,
        x1: clampPct(((e.clientX - rect.left) / rect.width) * 100, 100),
        y1: clampPct(((e.clientY - rect.top) / rect.height) * 100, 100),
      });
    },
    []
  );

  const onWrapPointerUp = useCallback(() => {
    const d = rectDragRef.current;
    if (!d) return;
    d.active = false;
    setPickSel((cur) => {
      if (!cur || cur.pid !== d.pid) return cur;
      const tiny =
        Math.abs(cur.x1 - cur.x0) < 0.4 && Math.abs(cur.y1 - cur.y0) < 0.4;
      return tiny ? null : cur;
    });
  }, []);

  /** توسيع التحديد للسطر اللي قريب منه — من سطور النص الحقيقية نفسها */
  const expandPickToLine = useCallback(() => {
    const sel = pickSel;
    if (!sel) return;
    const tl = tlRefs.current[sel.pid];
    const wrap = wrapRefs.current[sel.pid];
    if (!tl || !wrap) return;
    const wrect = wrap.getBoundingClientRect();
    const w = wrect.width || 1;
    const h = wrect.height || 1;
    const r0 = {
      left: (Math.min(sel.x0, sel.x1) / 100) * w,
      right: (Math.max(sel.x0, sel.x1) / 100) * w,
      top: (Math.min(sel.y0, sel.y1) / 100) * h,
      bottom: (Math.max(sel.y0, sel.y1) / 100) * h,
    };
    let best: HTMLElement | null = null;
    let bestOverlap = -1;
    for (const ln of linesOf(tl)) {
      const lr = ln.getBoundingClientRect();
      const L = {
        left: lr.left - wrect.left,
        right: lr.right - wrect.left,
        top: lr.top - wrect.top,
        bottom: lr.bottom - wrect.top,
      };
      const ox = Math.min(r0.right, L.right) - Math.max(r0.left, L.left);
      const oy = Math.min(r0.bottom, L.bottom) - Math.max(r0.top, L.top);
      const overlap = Math.max(0, ox) * Math.max(0, oy);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        best = ln;
      }
    }
    if (!best) return;
    const lr = best.getBoundingClientRect();
    const pad = 3;
    setPickSel({
      pid: sel.pid,
      x0: clampPct(((lr.left - wrect.left - pad) / w) * 100, 100),
      x1: clampPct(((lr.right - wrect.left + pad) / w) * 100, 100),
      y0: clampPct(((lr.top - wrect.top - pad) / h) * 100, 100),
      y1: clampPct(((lr.bottom - wrect.top + pad) / h) * 100, 100),
    });
  }, [pickSel]);

  /** مسح المحدد: مستطيل بلون الورق من حواليه + شيل نص أي سطر جوه
   * المستطيل (النص الحقيقي) — الحاجة بتشيل نضيفة والخلفية بترجع زي ما كانت */
  const deletePick = useCallback(() => {
    const sel = pickSel;
    if (!sel) return;
    pushUndo({ pid: sel.pid, kind: "paint", snap: JSON.parse(JSON.stringify(stateOf(sel.pid))) });
    const color = ringColor(sel.pid, sel.x0, sel.y0, sel.x1, sel.y1);
    setStates((s) => ({
      ...s,
      [sel.pid]: {
        ...(s[sel.pid] ?? EMPTY_PAGE),
        rects: [
          ...(s[sel.pid]?.rects ?? []),
          {
            x0Pct: Math.min(sel.x0, sel.x1),
            y0Pct: Math.min(sel.y0, sel.y1),
            x1Pct: Math.max(sel.x0, sel.x1),
            y1Pct: Math.max(sel.y0, sel.y1),
            color,
          },
        ],
      },
    }));
    /* شيل نص أي سطر يقع جوه المستطيل — عشان المسح يشمل نص الملف نفسه */
    const tl = tlRefs.current[sel.pid];
    if (tl) {
      const wrap = wrapRefs.current[sel.pid];
      if (wrap) {
        const wrect = wrap.getBoundingClientRect();
        const w = wrect.width || 1;
        const h = wrect.height || 1;
        const r0 = {
          left: (Math.min(sel.x0, sel.x1) / 100) * w,
          right: (Math.max(sel.x0, sel.x1) / 100) * w,
          top: (Math.min(sel.y0, sel.y1) / 100) * h,
          bottom: (Math.max(sel.y0, sel.y1) / 100) * h,
        };
        for (const ln of linesOf(tl)) {
          const lr = ln.getBoundingClientRect();
          const L = {
            left: lr.left - wrect.left,
            right: lr.right - wrect.left,
            top: lr.top - wrect.top,
            bottom: lr.bottom - wrect.top,
          };
          const ox = Math.min(r0.right, L.right) - Math.max(r0.left, L.left);
          const oy = Math.min(r0.bottom, L.bottom) - Math.max(r0.top, L.top);
          if (ox > 4 && oy > Math.max(4, lr.height * 0.4)) ln.remove();
        }
      }
    }
    setPickSel(null);
  }, [pickSel, pushUndo, ringColor, stateOf]);

  /* ---------- الممحاة ---------- */

  const eraseStart = useCallback(
    (e: React.PointerEvent, pid: string) => {
      if (tool !== "erase") return;
      e.preventDefault();
      e.stopPropagation();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* المؤشر اتفك */
      }
      const wrap = wrapRefs.current[pid];
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const x = clampPct(((e.clientX - rect.left) / rect.width) * 100, 100);
      const y = clampPct(((e.clientY - rect.top) / rect.height) * 100, 100);
      pushUndo({
        pid,
        kind: "paint",
        snap: JSON.parse(JSON.stringify(stateOf(pid))),
      });
      const half = brushPct / 2;
      const color = ringColor(pid, x - half, y - half, x + half, y + half);
      const stroke: Stroke = { pts: [{ x, y }], sizePct: brushPct, color };
      liveStrokeRef.current = { pageId: pid, stroke };
      const cv = canvasRefs.current[pid];
      const ratio = ratios[pid] ?? 1.414;
      if (cv) {
        const ctx = cv.getContext("2d");
        if (ctx) paintStroke(ctx, stroke, dispW, dispW * ratio);
      }
    },
    [brushPct, dispW, pushUndo, ratios, ringColor, stateOf, tool]
  );

  const eraseMove = useCallback(
    (e: React.PointerEvent) => {
      const live = liveStrokeRef.current;
      if (!live) return;
      const wrap = wrapRefs.current[live.pageId];
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const x = clampPct(((e.clientX - rect.left) / rect.width) * 100, 100);
      const y = clampPct(((e.clientY - rect.top) / rect.height) * 100, 100);
      const last = live.stroke.pts[live.stroke.pts.length - 1]!;
      if (Math.hypot(x - last.x, y - last.y) < 0.25) return;
      live.stroke.pts.push({ x, y });
      const cv = canvasRefs.current[live.pageId];
      const ratio = ratios[live.pageId] ?? 1.414;
      if (cv) {
        const ctx = cv.getContext("2d");
        if (ctx)
          paintStroke(
            ctx,
            { ...live.stroke, pts: [last, { x, y }] },
            dispW,
            dispW * ratio
          );
      }
    },
    [dispW, ratios]
  );

  const eraseEnd = useCallback(() => {
    const live = liveStrokeRef.current;
    if (!live) return;
    liveStrokeRef.current = null;
    setStates((s) => ({
      ...s,
      [live.pageId]: {
        ...(s[live.pageId] ?? EMPTY_PAGE),
        strokes: [...(s[live.pageId]?.strokes ?? []), live.stroke],
      },
    }));
  }, []);

  /* ---------- اختصارات الكيبورد العامة ---------- */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (pickSel) {
          e.preventDefault();
          setPickSel(null);
          return;
        }
        const target = e.target as HTMLElement | null;
        if (target?.isContentEditable) return; // المؤشر شغال — بره
      }
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        pickSel &&
        !["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName ?? "") &&
        !(e.target as HTMLElement)?.isContentEditable
      ) {
        e.preventDefault();
        deletePick();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pickSel, deletePick]);

  /* ---------- الحفظ: النص الحقيقي والمسح بيتصوروا جوه بكسلات الصفحة ---------- */

  const handleSave = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      try {
        await document.fonts.ready;
      } catch {
        /* الخطوط مش جاهزة — نكمل */
      }
      const items: FileWriteSaveItem[] = [];
      for (const p of pages) {
        const img = imgRefs.current[p.id];
        if (!img || !img.complete || !img.naturalWidth) {
          throw new Error("صفحة لسه متحملتش — استنى ثانية وجرب تاني");
        }
        const tl = tlRefs.current[p.id];
        if (tl) cleanupEmptyLines(p.id);
        const st = states[p.id] ?? EMPTY_PAGE;
        const nw = img.naturalWidth;
        const nh = img.naturalHeight;
        const ratio = ratios[p.id] ?? nh / nw;
        const dispH = dispW * ratio;
        const c = document.createElement("canvas");
        c.width = nw;
        c.height = nh;
        const ctx = c.getContext("2d");
        if (!ctx) throw new Error("المتصفح معرفش يجهز الصفحة — جرب تاني");
        ctx.drawImage(img, 0, 0, nw, nh);
        for (const s of st.strokes) paintStroke(ctx, s, nw, nh);
        for (const r of st.rects) paintRect(ctx, r, nw, nh);
        /* نص الصفحة الحقيقي بيتصور طبقة فوق طبقة — WYSIWYG بالمللي */
        if (tl) {
          const hasText = linesOf(tl).some((ln) => !lineIsEmpty(ln));
          if (hasText) {
            let textCv: HTMLCanvasElement | null = null;
            try {
              const { default: html2canvas } = await import("html2canvas-pro");
              textCv = (await html2canvas(tl, {
                scale: nw / Math.max(1, dispW),
                backgroundColor: null,
                logging: false,
                useCORS: true,
              })) as HTMLCanvasElement;
            } catch {
              textCv = null;
            }
            if (!textCv || !textCv.width) {
              textCv = manualBake(tl, nw, nh, dispW, dispH, wrapRefs.current[p.id]!);
            }
            if (textCv && textCv.width) {
              ctx.drawImage(textCv, 0, 0, nw, nh);
            }
            textCv = null;
          }
        }
        const du = c.toDataURL("image/jpeg", 0.92);
        c.width = 0;
        c.height = 0;
        items.push({ id: p.id, el: p.el, dataUrl: du });
      }
      onSave(items);
    } catch (err) {
      const { toast } = await import("sonner");
      toast.error(
        err instanceof Error ? err.message : "معرفتش أحفظ التعديلات — جرب تاني"
      );
    } finally {
      setSaving(false);
    }
  }, [cleanupEmptyLines, dispW, onSave, pages, ratios, saving, states]);

  const armed = exitArmed;

  if (!open) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[140] flex flex-col bg-zinc-100"
      role="dialog"
      aria-label="عرض الملف والكتابة في الملف نفسه"
      data-file-write="1"
    >
      {/* شريط الأدوات */}
      <div className="z-10 shrink-0 border-b border-zinc-200 bg-white shadow-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
              <FilePenLine className="h-4 w-4" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13.5px] font-black leading-tight text-zinc-900">
                عرض الملف والكتابة في الملف نفسه
              </span>
              <span className="truncate text-[11px] font-semibold leading-tight text-zinc-500">
                {fileName} — {pages.length} {pages.length === 1 ? "صفحة" : "صفحات"}
              </span>
            </span>
          </div>

          <span className="mx-1 h-7 w-px shrink-0 bg-zinc-200" aria-hidden />

          {/* أدوات الكتابة والتحديد والمسح */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTool("text");
                setPickSel(null);
              }}
              aria-pressed={tool === "text"}
              title="كتابة — قف بالماوس جمب أي كلمة واكتب عادي، وامسح بأي Backspace زي نص الملف بالظبط"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-black transition ${
                tool === "text"
                  ? "bg-violet-600 text-white shadow-sm shadow-violet-600/25"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
              }`}
            >
              <PenLine className="h-3.5 w-3.5" />
              كتابة
            </button>
            <button
              type="button"
              onClick={() => {
                setTool("pick");
                setSelBox(null);
                selSpansRef.current = null;
              }}
              aria-pressed={tool === "pick"}
              title="تحديد — ارسم مستطيل بالماوس على أي حاجة عايز تمسحها، وانت اللي بتحدد بالظبط"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-black transition ${
                tool === "pick"
                  ? "bg-sky-600 text-white shadow-sm shadow-sky-600/25"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
              }`}
            >
              <MousePointerClick className="h-3.5 w-3.5" />
              تحديد
            </button>
            <button
              type="button"
              onClick={() => {
                setTool("erase");
                setPickSel(null);
              }}
              aria-pressed={tool === "erase"}
              title="ممحاة — بتمسح بلون الورق اللي حواليها فمش بتعمل بقع"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-black transition ${
                tool === "erase"
                  ? "bg-amber-500 text-white shadow-sm shadow-amber-500/25"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
              }`}
            >
              <Eraser className="h-3.5 w-3.5" />
              ممحاة
            </button>
            {tool === "erase" && (
              <span className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1">
                {BRUSHES.map((b) => (
                  <button
                    key={b.label}
                    type="button"
                    onClick={() => setBrushPct(b.pct)}
                    aria-pressed={brushPct === b.pct}
                    className={`rounded-md px-2 py-1 text-[11.5px] font-extrabold transition ${
                      brushPct === b.pct
                        ? "bg-white text-zinc-900 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </span>
            )}
          </div>

          <span className="mx-1 h-7 w-px shrink-0 bg-zinc-200" aria-hidden />

          {/* شريط تكبير وتصغير الخط — تحدد الكلام وتسحب عشان تكبر أو تصغّر */}
          <span
            className="flex items-center gap-2 rounded-lg bg-zinc-100 px-2.5 py-1.5"
            title="حجم الخط — حدد الكلام بالماوس وبعدين اسحب الشريط ده يكبر أو يصغر"
          >
            <span className="text-[11.5px] font-black text-zinc-500">حجم الخط</span>
            <input
              type="range"
              min={6}
              max={72}
              step={1}
              value={sliderSize}
              aria-label="حجم الخط"
              onPointerDown={onSliderPointerDown}
              onChange={(e) => onSliderInput(Number(e.target.value))}
              className="h-1.5 w-32 cursor-pointer accent-violet-600"
            />
            <span className="w-7 text-center text-[11.5px] font-black tabular-nums text-zinc-700">
              {sliderSize}
            </span>
          </span>

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoLen === 0}
            title="تراجع عن آخر خطوة (أو Ctrl+Z)"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 transition hover:bg-zinc-200 disabled:opacity-40"
          >
            <Undo2 className="h-4 w-4" />
          </button>

          <span className="flex-1" />

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            title="حفظ — الكتابة والمسح بيتصوروا جوه صفحات الملف نفسها في المستند"
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-[13.5px] font-black text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            حفظ في المستند
          </button>
          <button
            type="button"
            onClick={() => {
              if (armed) {
                setExitArmed(false);
                onClose();
              } else {
                setExitArmed(true);
                setTimeout(() => setExitArmed(false), 2600);
              }
            }}
            title="خروج من وضع الكتابة في الملف"
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-black transition ${
              armed
                ? "bg-red-600 text-white shadow-md shadow-red-600/25"
                : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
            }`}
          >
            {armed ? "متأكد؟ دوس تاني" : <><X className="h-4 w-4" />خروج</>}
          </button>
        </div>
        {/* سطر إرشاد صغير — بدون لغبطة */}
        <div className="border-t border-zinc-100 bg-zinc-50/80 px-4 py-1.5 text-center text-[11.5px] font-bold text-zinc-500">
          {tool === "text"
            ? "قف بالماوس جمب أي كلمة واكتب عادي زي وورد بالظبط — وكتّابك بياخد شكل ولون وحجم نص الملف، وامسح بأي Backspace من الكيبورد"
            : tool === "pick"
              ? "ارسم مستطيل بالماوس على الحاجة اللي عايز تمسحها — انت اللي بتحدد بالظبط، وبعدين «امسح المحدد» ودي بتشيله بلون الورق اللي حواليه"
              : "مرّر الممحاة على أي حاجة تمسحها — بتاخد لون الورق اللي حواليها فمش بتعمل بقع رمادية"}
        </div>
      </div>

      {/* الصفحات — سكرول واحد */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-5">
        <div className="mx-auto flex flex-col items-center gap-8">
          {pages.map((p) => {
            const ratio = ratios[p.id] ?? 1.414;
            const dispH = dispW * ratio;
            const pickHere = pickSel?.pid === p.id ? pickSel : null;
            const boxHere = selBox?.pid === p.id ? selBox : null;
            return (
              <div key={p.id} className="flex flex-col items-center gap-2">
                <span className="rounded-full bg-white px-3 py-1 text-[11.5px] font-black text-zinc-500 shadow-sm">
                  صفحة {p.page} من {p.count}
                </span>
                <div
                  ref={(el) => {
                    wrapRefs.current[p.id] = el;
                  }}
                  data-pid={p.id}
                  className={`relative overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-zinc-200 ${
                    tool === "text" ? "cursor-text" : tool === "pick" ? "cursor-crosshair" : ""
                  }`}
                  style={
                    {
                      width: dispW,
                      height: dispH,
                      "--pw": `${dispW}px`,
                    } as React.CSSProperties
                  }
                  onPointerDown={(e) => onWrapPointerDown(e, p.id)}
                  onPointerMove={onWrapPointerMove}
                  onPointerUp={onWrapPointerUp}
                  onPointerCancel={onWrapPointerUp}
                >
                  <img
                    ref={(el) => {
                      imgRefs.current[p.id] = el;
                    }}
                    src={p.src}
                    alt={`صفحة ${p.page} من ${p.count}`}
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full select-none"
                    onLoad={() => {
                      const im = imgRefs.current[p.id];
                      if (im && im.naturalWidth) {
                        setRatios((r) =>
                          r[p.id] === im.naturalHeight / im.naturalWidth
                            ? r
                            : { ...r, [p.id]: im.naturalHeight / im.naturalWidth }
                        );
                      }
                    }}
                  />
                  {/* طبقة الممحاة */}
                  <canvas
                    ref={(el) => {
                      canvasRefs.current[p.id] = el;
                    }}
                    className={`absolute inset-0 z-10 ${
                      tool === "erase" ? "cursor-cell" : "pointer-events-none"
                    }`}
                    style={{ width: dispW, height: dispH }}
                    onPointerDown={(e) => eraseStart(e, p.id)}
                    onPointerMove={eraseMove}
                    onPointerUp={eraseEnd}
                    onPointerCancel={eraseEnd}
                    onPointerLeave={eraseEnd}
                  />
                  {/* طبقة النص الحقيقية — تقف فيها بالمؤشر وتكتب وتمسح.
                    * السطور بتتحقن من الـref مرة واحدة بس (بيما فيش
                    * dangerouslySetInnerHTML) — فـReact عمره ما بيكتب
                    * innerHTML تاني وكل تعديلات المستخدم بتفضل مكانها،
                    * والتراجع بيرجّع الـHTML القديم على نفس العنصر */}
                  <div
                    ref={(el) => {
                      tlRefs.current[p.id] = el;
                      if (el && el.dataset.init !== "1") {
                        el.innerHTML = linesHtmlOf[p.id] ?? "";
                        el.dataset.init = "1";
                      }
                    }}
                    className="tl absolute inset-0 z-20 outline-none"
                    style={{
                      pointerEvents: tool === "text" ? "auto" : "none",
                      userSelect: tool === "text" ? "text" : "none",
                      fontFamily: DEFAULT_FONT_STACK,
                      caretColor: "#1a1a1a",
                    }}
                    contentEditable={tool === "text"}
                    suppressContentEditableWarning
                    spellCheck={false}
                    onPointerDown={(e) => onTlPointerDown(e, p.id)}
                    onKeyDown={(e) => onTlKeyDown(e, p.id)}
                    onBlur={() => cleanupEmptyLines(p.id)}
                  />

                  {/* شريط التحديد النصي العائم — ألوان ومسح على الكلام المحدد */}
                  {boxHere && tool === "text" && (
                    <div
                      className="absolute z-30 flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-1.5 py-1 shadow-lg"
                      style={{
                        left: `${clampPct(boxHere.xPct, 55)}%`,
                        top: boxHere.below
                          ? `calc(${boxHere.yPct + boxHere.hPct}% + 8px)`
                          : `calc(${boxHere.yPct}% - 46px)`,
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        toolbarGuardRef.current = true;
                      }}
                    >
                      {WRITE_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          title="لون الكلام المحدد"
                          onClick={() => applyToSelection(p.id, "color", c)}
                          aria-label={`لون ${c}`}
                          className="h-5.5 w-5.5 rounded-full border border-zinc-200 transition hover:scale-110"
                          style={{ background: c }}
                        />
                      ))}
                      <span className="mx-0.5 h-5 w-px bg-zinc-200" aria-hidden />
                      <button
                        type="button"
                        title="نص عريض"
                        onClick={() => applyToSelection(p.id, "weight", "700")}
                        className="h-7 w-7 rounded-lg text-[14px] font-black text-zinc-700 transition hover:bg-zinc-100"
                      >
                        B
                      </button>
                      <button
                        type="button"
                        title="نص عادي"
                        onClick={() => applyToSelection(p.id, "weight", "400")}
                        className="h-7 w-7 rounded-lg text-[13px] font-bold text-zinc-500 transition hover:bg-zinc-100"
                      >
                        B̄
                      </button>
                      <span className="mx-0.5 h-5 w-px bg-zinc-200" aria-hidden />
                      <button
                        type="button"
                        title="امسح الكلام المحدد من الملف"
                        onClick={deleteTextSelection}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-red-600 transition hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {/* مربع التحديد بالماوس + شريط المسح */}
                  {pickHere && (
                    <div
                      className="pointer-events-none absolute z-20 border-2 border-dashed border-sky-500"
                      style={{
                        left: `${Math.min(pickHere.x0, pickHere.x1)}%`,
                        top: `${Math.min(pickHere.y0, pickHere.y1)}%`,
                        width: `${Math.abs(pickHere.x1 - pickHere.x0)}%`,
                        height: `${Math.abs(pickHere.y1 - pickHere.y0)}%`,
                      }}
                    />
                  )}
                  {pickHere && (
                    <div
                      className="absolute z-30 flex items-center gap-1 rounded-xl border border-sky-200 bg-white px-1.5 py-1 shadow-lg"
                      style={{
                        left: `${clampPct(Math.min(pickHere.x0, pickHere.x1), 60)}%`,
                        top:
                          (Math.min(pickHere.y0, pickHere.y1) / 100) * dispH > 64
                            ? `calc(${Math.min(pickHere.y0, pickHere.y1)}% - 46px)`
                            : `calc(${Math.max(pickHere.y0, pickHere.y1)}% + 10px)`,
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        title="وسّع التحديد للسطر كله"
                        onClick={expandPickToLine}
                        className="h-7 rounded-lg px-2 text-[12px] font-black text-sky-700 transition hover:bg-sky-50"
                      >
                        وسّع للسطر
                      </button>
                      <button
                        type="button"
                        title="امسح الحاجة المحددة — بتتشيل بلون الورق اللي حواليها"
                        onClick={deletePick}
                        className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-red-600 px-2.5 text-[12px] font-black text-white transition hover:bg-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        امسح المحدد
                      </button>
                      <button
                        type="button"
                        title="إلغاء التحديد"
                        onClick={() => setPickSel(null)}
                        className="h-7 w-7 rounded-lg text-zinc-500 transition hover:bg-zinc-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
