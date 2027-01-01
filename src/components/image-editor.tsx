"use client";

/* =====================================================================
 * محرر الصور (In-Image Text Editor) — طلب المستخدم
 * نافذة تعديل احترافية على أي صورة جوه المحرر باستخدام HTML5 Canvas:
 *  1) المسح الذكي: فرشاة أو تحديد مستطيل بيلقط لون الخلفية حوالين الكلام
 *     تلقائيًا ويمسح النص القديم بنفس اللون بالظبط (من غير أثر أبيض)
 *  2) الكتابة المطابقة: مربع نص بخط المستندات (Times/Cambria Math/Arial/
 *     Cairo...) وحجم بالبكسل وBold/Italic ولون مع قطارة، وحركة بالماوس
 *     أو بأسهم الكيبورد بالبكسل، ودوران 0.1 درجة، وشفافية ونعومة الحبر،
 *     وتباعد حروف عشان الكلمة الجديدة تاخد نفس عرض القديمة
 *  3) النسخ من الصورة (Clone/Stamp): فرشاة نسخ بمصدر ثابت أو تحديد مربع
 *     بيتحول طبقة متحركة بتلف بالدرجة عشان تطابق الرموز 100%
 *  4) Math Overlay: معادلات KaTeX (كسور وجذور وأسس) بقت طبقة شفافة
 *     متحركة جوه الصورة بنفس خط المعادلات
 *  5) زووم لحد 400% وتحريك + Undo/Redo + حفظ بيستبدل الصورة فورًا
 * ===================================================================== */

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  X,
  Save,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Eraser,
  Square,
  Type,
  Copy,
  Pipette,
  Sigma,
  Move,
  Trash2,
  Bold,
  Italic,
  RotateCcw,
  Plus,
  Crosshair,
} from "lucide-react";
import { ensureKatex } from "@/lib/doc-utils";

/* ----------------------------- الأنواع ----------------------------- */

type Tool = "pan" | "eraser" | "rect" | "clone" | "text" | "picker" | "math";

type BaseLayer = {
  id: string;
  x: number;
  y: number;
  rot: number; // درجة بدقة 0.1
  opacity: number; // 0.5..1
  blur: number; // 0..1 px
};
type TextLayer = BaseLayer & {
  kind: "text";
  text: string;
  font: string;
  size: number;
  bold: boolean;
  italic: boolean;
  color: string;
  spacing: number; // px
};
type StampLayer = BaseLayer & {
  kind: "stamp";
  patch: HTMLCanvasElement;
  w: number;
  h: number;
  scale: number;
};
type MathLayer = BaseLayer & {
  kind: "math";
  url: string; // dataURL للمعادلة المرسومة
  w: number;
  h: number;
  scale: number;
};
type Layer = TextLayer | StampLayer | MathLayer;

type HistEntry = { base: HTMLCanvasElement; layers: Layer[] };

const FONTS = [
  "Times New Roman",
  "Cambria Math",
  "Arial",
  "Cairo",
  "Amiri",
  "Tahoma",
  "Georgia",
  "Courier New",
];

const LINE_H = 1.35;

/* ------------------------- أدوات مساعدة ------------------------- */

let idSeq = 0;
const newId = () => `L${Date.now().toString(36)}${(idSeq += 1)}`;

const isRtlText = (s: string) => /[\u0590-\u08FF]/.test(s.slice(0, 40));

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const med = (arr: number[]) => {
  if (!arr.length) return 255;
  arr.sort((a, b) => a - b);
  return arr[arr.length >> 1];
};

/** لقطة لون الخلفية حوالين نقطة — متوسط الوسيط لعينات على حلقة دائرية */
function sampleBgRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  natW: number,
  natH: number
): string {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const N = 28;
  for (let i = 0; i < N; i += 1) {
    const a = (i / N) * Math.PI * 2 + 0.1;
    const r = innerR + ((outerR - innerR) * (i % 5)) / 4;
    const x = Math.round(clamp(cx + Math.cos(a) * r, 0, natW - 1));
    const y = Math.round(clamp(cy + Math.sin(a) * r, 0, natH - 1));
    const d = ctx.getImageData(x, y, 1, 1).data;
    if (d[3] < 10) continue;
    rs.push(d[0]);
    gs.push(d[1]);
    bs.push(d[2]);
  }
  if (!rs.length) return "#ffffff";
  return `rgb(${med(rs)}, ${med(gs)}, ${med(bs)})`;
}

/** لقطة لون الخلفية حوالين مستطيل — عينات على الحواف من بره شويه */
function sampleBgRect(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  natW: number,
  natH: number
): string {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const push = (x: number, y: number) => {
    const px = Math.round(clamp(x, 0, natW - 1));
    const py = Math.round(clamp(y, 0, natH - 1));
    const d = ctx.getImageData(px, py, 1, 1).data;
    if (d[3] < 10) return;
    rs.push(d[0]);
    gs.push(d[1]);
    bs.push(d[2]);
  };
  const pad = 4;
  const x0 = clamp(rx - pad, 0, natW - 1);
  const x1 = clamp(rx + rw + pad, 0, natW - 1);
  const y0 = clamp(ry - pad, 0, natH - 1);
  const y1 = clamp(ry + rh + pad, 0, natH - 1);
  const stepX = Math.max(3, rw / 18);
  const stepY = Math.max(3, rh / 12);
  for (let x = x0; x <= x1; x += stepX) {
    for (let k = 0; k < 3; k += 1) {
      push(x, y0 - (k % 3) * 2);
      push(x, y1 + (k % 3) * 2);
    }
  }
  for (let y = y0; y <= y1; y += stepY) {
    for (let k = 0; k < 3; k += 1) {
      push(x0 - (k % 3) * 2, y);
      push(x1 + (k % 3) * 2, y);
    }
  }
  if (!rs.length) return "#ffffff";
  return `rgb(${med(rs)}, ${med(gs)}, ${med(bs)})`;
}

/* ---------------------- KaTeX → صورة شفافة ---------------------- */

let katexCssCache: string | null = null;

/** CSS بتاع KaTeX من الصفحة مع خطوطه متحوّلة dataURL — عشان المعادلة
 * ترسم جوه SVG foreignObject بنفس شكلها في المستند بالظبط */
async function getKatexCssInline(): Promise<string> {
  if (katexCssCache) return katexCssCache;
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList | null = null;
    try {
      rules = (sheet as CSSStyleSheet).cssRules;
    } catch {
      continue;
    }
    if (!rules) continue;
    for (const rule of Array.from(rules)) {
      const t = rule.cssText ?? "";
      if (t.includes("katex") || t.includes("KaTeX")) parts.push(t);
    }
  }
  let css = parts.join("\n");
  const urls = Array.from(
    new Set(
      Array.from(css.matchAll(/url\(([^)]+)\)/g)).map((m) =>
        m[1].replace(/^["']|["']$/g, "")
      )
    )
  );
  for (const u of urls) {
    try {
      const res = await fetch(u);
      const blob = await res.blob();
      const b64 = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.onerror = () => reject(new Error("font read"));
        fr.readAsDataURL(blob);
      });
      css = css.split(u).join(b64);
    } catch {
      /* خط مش متاح — بنكمل من غيره */
    }
  }
  katexCssCache = css;
  return css;
}

const mathImgCache = new Map<string, HTMLImageElement>();

/** معادلة KaTeX → صورة PNG شفافة بنفس خط المعادلات */
async function katexToImage(
  latex: string,
  fontSize: number,
  color: string
): Promise<{ url: string; w: number; h: number } | null> {
  try {
    const katex = await ensureKatex();
    const html = katex.renderToString(latex, {
      throwOnError: false,
      output: "html",
    });
    const css = await getKatexCssInline();
    /* قياس الحجم الحقيقي في الـDOM الأول */
    const probe = document.createElement("div");
    probe.style.cssText = `position:fixed;left:-99999px;top:0;visibility:hidden;font-size:${fontSize}px;color:${color};`;
    probe.innerHTML = html;
    document.body.appendChild(probe);
    const inner =
      (probe.querySelector(".katex") as HTMLElement | null) ?? probe;
    const rect = inner.getBoundingClientRect();
    const w = Math.max(8, Math.ceil(rect.width) + 6);
    const h = Math.max(8, Math.ceil(rect.height) + 6);
    document.body.removeChild(probe);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
      `<foreignObject width="100%" height="100%">` +
      `<div xmlns="http://www.w3.org/1999/xhtml">` +
      `<style>${css}</style>` +
      `<div style="font-size:${fontSize}px;color:${color};">${html}</div>` +
      `</div></foreignObject></svg>`;
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("katex svg"));
      img.src = url;
    });
    mathImgCache.set(url, img);
    return { url, w, h };
  } catch {
    return null;
  }
}

/* ---------------------- رسم الطبقات ---------------------- */

function fontOf(L: TextLayer): string {
  const style = L.italic ? "italic " : "";
  const weight = L.bold ? "700 " : "400 ";
  return `${style}${weight}${L.size}px "${L.font}"`;
}

function layerBox(
  L: Layer,
  mctx: CanvasRenderingContext2D
): { w: number; h: number } {
  if (L.kind === "text") {
    mctx.font = fontOf(L);
    try {
      mctx.letterSpacing = `${L.spacing}px`;
    } catch {
      /* متصفح قديم */
    }
    let w = 8;
    for (const ln of L.text.split("\n"))
      w = Math.max(w, mctx.measureText(ln).width);
    return { w: w + 2, h: L.text.split("\n").length * L.size * LINE_H };
  }
  const s = L.kind === "stamp" ? L.scale : L.scale;
  return { w: L.w * s, h: L.h * s };
}

function drawLayer(
  ctx: CanvasRenderingContext2D,
  L: Layer,
  imgs: Map<string, HTMLImageElement>
): void {
  ctx.save();
  ctx.globalAlpha = clamp(L.opacity, 0.05, 1);
  if (L.blur > 0.02) ctx.filter = `blur(${L.blur}px)`;
  ctx.translate(L.x, L.y);
  ctx.rotate((L.rot * Math.PI) / 180);
  if (L.kind === "text") {
    ctx.font = fontOf(L);
    ctx.textBaseline = "top";
    try {
      ctx.letterSpacing = `${L.spacing}px`;
    } catch {
      /* متصفح قديم */
    }
    ctx.direction = isRtlText(L.text) ? "rtl" : "ltr";
    ctx.fillStyle = L.color;
    L.text.split("\n").forEach((ln, i) => {
      ctx.fillText(ln, 0, i * L.size * LINE_H);
    });
  } else if (L.kind === "stamp") {
    ctx.drawImage(L.patch, 0, 0, L.w, L.h, 0, 0, L.w * L.scale, L.h * L.scale);
  } else {
    const im = imgs.get(L.url) ?? null;
    if (im) ctx.drawImage(im, 0, 0, L.w, L.h, 0, 0, L.w * L.scale, L.h * L.scale);
  }
  ctx.restore();
}

/* ============================ المكوّن ============================ */

export default function ImageEditorDialog({
  src,
  onClose,
  onSave,
}: {
  src: string;
  onClose: () => void;
  onSave: (dataUrl: string) => void;
}) {
  /* الحاوية والكانفسات */
  const viewRef = useRef<HTMLDivElement | null>(null);
  const dispRef = useRef<HTMLCanvasElement | null>(null);
  const ovRef = useRef<HTMLCanvasElement | null>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const mctxRef = useRef<CanvasRenderingContext2D | null>(null);

  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const natRef = useRef<{ w: number; h: number } | null>(null);
  const [ready, setReady] = useState(false);

  /* الأدوات والحالة */
  const [tool, setTool] = useState<Tool>("pan");
  const prevToolRef = useRef<Tool>("pan");
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const [brush, setBrush] = useState(22);
  const brushRef = useRef(22);
  const [cloneMode, setCloneMode] = useState<"brush" | "rect">("brush");
  const cloneModeRef = useRef<"brush" | "rect">("brush");
  const [hasCloneSrc, setHasCloneSrc] = useState(false);

  /* الطبقات */
  const [layers, setLayers] = useState<Layer[]>([]);
  const layersRef = useRef<Layer[]>([]);
  const setLayersBoth = (next: Layer[]) => {
    layersRef.current = next;
    setLayers(next);
  };
  const [selId, setSelId] = useState<string | null>(null);
  const selIdRef = useRef<string | null>(null);
  const selectLayer = (id: string | null) => {
    selIdRef.current = id;
    setSelId(id);
  };

  /* خصائص النص الجديد (والمحدد لو فيه) */
  const [text, setText] = useState("نص جديد");
  const [font, setFont] = useState("Times New Roman");
  const [size, setSize] = useState(28);
  const [bold, setBold] = useState(false);
  const [italic, setItalic] = useState(false);
  const [color, setColor] = useState("#111111");
  const [spacing, setSpacing] = useState(0);
  const [rot, setRot] = useState(0);
  const [opacity, setOpacity] = useState(100);
  const [blur, setBlur] = useState(0);
  const [scale, setScale] = useState(100);

  /* المعادلات */
  const [latex, setLatex] = useState("\\frac{a}{b} + \\sqrt{x^2+1}");
  const [mathSize, setMathSize] = useState(60);
  const [mathBusy, setMathBusy] = useState(false);

  /* التاريخ */
  const histRef = useRef<HistEntry[]>([]);
  const histIdxRef = useRef(-1);
  const [histVer, setHistVer] = useState(0);

  /* تفاعل المؤشر */
  type Stroke = {
    color: string;
    last: { x: number; y: number } | null;
    snap: HTMLCanvasElement | null;
    off: { x: number; y: number } | null;
  };
  const strokeRef = useRef<Stroke | null>(null);
  const rectDragRef = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [rectPreview, setRectPreview] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const cloneSrcRef = useRef<{ x: number; y: number } | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ d0: number; z0: number; mid: { x: number; y: number } } | null>(null);
  const dragLayerRef = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const cursorRef = useRef<{ x: number; y: number } | null>(null);

  /* اللوحة بترسم من غير ريندر — الرسم المستمر على الكانفس.
   * مهم: بننادي redrawAll من خلال ref حي عشان الأول rAF المسجل
   * ما ياخدش نسخة قديمة من الدالة بـnat لسه null (ده كان سبب
   * إن الفرشاة كانت بترسم على الأساس والشاشة ما بتفعّلش) */
  const redrawRef = useRef<() => void>(() => {});
  const rafRef = useRef(0);
  const scheduleDraw = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      redrawRef.current();
    });
  }, []);

  /* ---------- رسم كل حاجة ---------- */
  function redrawAll() {
    const nat0 = natRef.current;
    if (!nat0) return;
    const disp = dispRef.current;
    const base = baseRef.current;
    const ov = ovRef.current;
    if (!disp || !base || !ov) return;
    /* الطبقة الأساسية + الطبقات */
    if (disp.width !== nat0.w || disp.height !== nat0.h) {
      disp.width = nat0.w;
      disp.height = nat0.h;
    }
    const dctx = disp.getContext("2d");
    if (!dctx) return;
    dctx.clearRect(0, 0, nat0.w, nat0.h);
    dctx.drawImage(base, 0, 0);
    for (const L of layersRef.current) drawLayer(dctx, L, mathImgCache);
    /* البريو على الطبقة العلوية */
    if (ov.width !== nat0.w || ov.height !== nat0.h) {
      ov.width = nat0.w;
      ov.height = nat0.h;
    }
    const octx = ov.getContext("2d");
    if (!octx) return;
    octx.clearRect(0, 0, nat0.w, nat0.h);
    /* حلقة الفرشاة */
    const cur = cursorRef.current;
    const t = toolRef.current;
    if (
      cur &&
      (t === "eraser" || (t === "clone" && cloneModeRef.current === "brush"))
    ) {
      octx.save();
      octx.lineWidth = 1.5 / zoomRef.current;
      octx.strokeStyle = "rgba(124, 58, 237, 0.95)";
      octx.beginPath();
      octx.arc(cur.x, cur.y, brushRef.current / 2, 0, Math.PI * 2);
      octx.stroke();
      octx.strokeStyle = "rgba(255,255,255,0.75)";
      octx.beginPath();
      octx.arc(cur.x, cur.y, brushRef.current / 2 + 1.5 / zoomRef.current, 0, Math.PI * 2);
      octx.stroke();
      octx.restore();
    }
    /* علامة مصدر النسخ */
    const cs = cloneSrcRef.current;
    if (cs && t === "clone") {
      octx.save();
      octx.strokeStyle = "#f59e0b";
      octx.lineWidth = 2 / zoomRef.current;
      const r = Math.max(9, 14 / zoomRef.current);
      octx.beginPath();
      octx.moveTo(cs.x - r, cs.y);
      octx.lineTo(cs.x + r, cs.y);
      octx.moveTo(cs.x, cs.y - r);
      octx.lineTo(cs.x, cs.y + r);
      octx.stroke();
      octx.beginPath();
      octx.arc(cs.x, cs.y, r, 0, Math.PI * 2);
      octx.stroke();
      octx.restore();
    }
    /* مربع التحديد أثناء السحب */
    const rd = rectDragRef.current;
    if (rd) {
      octx.save();
      octx.strokeStyle = "#7c3aed";
      octx.lineWidth = 2 / zoomRef.current;
      octx.setLineDash([6 / zoomRef.current, 4 / zoomRef.current]);
      octx.strokeRect(
        Math.min(rd.x0, rd.x1),
        Math.min(rd.y0, rd.y1),
        Math.abs(rd.x1 - rd.x0),
        Math.abs(rd.y1 - rd.y0)
      );
      octx.restore();
    }
    /* إطار الطبقة المحددة */
    const sel = layersRef.current.find((l) => l.id === selIdRef.current);
    if (sel) {
      const m = mctxRef.current;
      if (m) {
        const b = layerBox(sel, m);
        octx.save();
        octx.translate(sel.x, sel.y);
        octx.rotate((sel.rot * Math.PI) / 180);
        octx.strokeStyle = "rgba(217, 70, 239, 0.9)";
        octx.lineWidth = 1.5 / zoomRef.current;
        octx.setLineDash([5 / zoomRef.current, 4 / zoomRef.current]);
        octx.strokeRect(-2, -2, b.w + 4, b.h + 4);
        octx.restore();
      }
    }
  }

  const toolRef = useRef<Tool>("pan");
  redrawRef.current = redrawAll;
  useEffect(() => {
    toolRef.current = tool;
    if (tool !== "picker" && tool !== "clone") cursorRef.current = cursorRef.current;
    redrawAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, ready]);

  /* ---------- التاريخ ---------- */
  const snapshotBase = (): HTMLCanvasElement => {
    const base = baseRef.current!;
    const c = document.createElement("canvas");
    c.width = base.width;
    c.height = base.height;
    c.getContext("2d")!.drawImage(base, 0, 0);
    return c;
  };
  /* ---------- التاريخ — نموذج «التثبيت بعد التعديل» ----------
   * كل تعديل بيتثبت snapshot بعد ما يحصل عشان أول تراجع يرجّع
   * آخر خطوة فعلًا (كان التراجع الأول بيطلع شكليًا بلا تغيير) */
  const commitHist = useCallback(() => {
    if (!baseRef.current) return;
    const entry: HistEntry = {
      base: snapshotBase(),
      layers: layersRef.current.map((l) => ({ ...l })),
    };
    const h = histRef.current;
    if (histIdxRef.current < h.length - 1) h.length = histIdxRef.current + 1;
    h.push(entry);
    while (h.length > 14) {
      h.shift();
    }
    histIdxRef.current = h.length - 1;
    setHistVer((v) => v + 1);
  }, []);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitSoon = useCallback(() => {
    if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    commitTimerRef.current = setTimeout(() => {
      commitTimerRef.current = null;
      commitHist();
    }, 500);
  }, [commitHist]);

  const applyHist = (idx: number) => {
    const h = histRef.current;
    if (idx < 0 || idx >= h.length) return;
    const e = h[idx];
    const base = baseRef.current;
    if (!base) return;
    const bctx = base.getContext("2d")!;
    bctx.clearRect(0, 0, base.width, base.height);
    bctx.drawImage(e.base, 0, 0);
    /* صور المعادلات جاهزة في الكاش قبل الرسم */
    for (const L of e.layers) {
      if (L.kind === "math" && !mathImgCache.has(L.url)) {
        const im = new Image();
        im.onload = () => redrawAll();
        im.src = L.url;
        mathImgCache.set(L.url, im);
      }
    }
    setLayersBoth(e.layers.map((l) => ({ ...l })));
    histIdxRef.current = idx;
    setHistVer((v) => v + 1);
    redrawAll();
  };
  const undo = () => {
    if (histIdxRef.current > 0) applyHist(histIdxRef.current - 1);
  };
  const redo = () => {
    if (histIdxRef.current < histRef.current.length - 1)
      applyHist(histIdxRef.current + 1);
  };

  /* ---------- تحميل الصورة الأول ---------- */
  useEffect(() => {
    let alive = true;
    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      /* صور ضخمة من الكاميرا بنصغّرها شويه عشان الذاكرة والأداء */
      const MAX = 2600;
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      const k = Math.min(1, MAX / Math.max(w, h));
      w = Math.max(1, Math.round(w * k));
      h = Math.max(1, Math.round(h * k));
      const base = document.createElement("canvas");
      base.width = w;
      base.height = h;
      const bctx = base.getContext("2d")!;
      bctx.imageSmoothingQuality = "high";
      bctx.drawImage(img, 0, 0, w, h);
      baseRef.current = base;
      mctxRef.current = document.createElement("canvas").getContext("2d");
      natRef.current = { w, h };
      setNat({ w, h });
      setReady(true);
      histRef.current = [];
      histIdxRef.current = -1;
      setLayersBoth([]);
      selectLayer(null);
      requestAnimationFrame(() => {
        commitHist();
        redrawAll();
      });
    };
    img.onerror = () => {
      toast.error("معرفتش أحمّل الصورة — جرب تاني");
      onClose();
    };
    img.src = src;
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  /* الرسم مع كل تغيير للطبقات أو المحدد */
  useEffect(() => {
    if (ready) redrawAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers, selId, rectPreview, ready]);

  /* ---------- إحداثيات الصورة من المؤشر ---------- */
  const toImg = (clientX: number, clientY: number) => {
    const ov = ovRef.current;
    if (!ov || !nat) return null;
    const r = ov.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * nat.w,
      y: ((clientY - r.top) / r.height) * nat.h,
    };
  };

  /* ---------- إضافة نص جديد ---------- */
  const addTextAt = (x: number, y: number) => {
    const L: TextLayer = {
      id: newId(),
      kind: "text",
      text,
      font,
      size,
      bold,
      italic,
      color,
      spacing,
      x: Math.round(x),
      y: Math.round(y - size / 2),
      rot: 0,
      opacity: opacity / 100,
      blur: blur,
    };
    setLayersBoth([...layersRef.current, L]);
    selectLayer(L.id);
    commitHist();
  };

  /* ---------- تحديث الطبقة المحددة ---------- */
  const patchSel = (patch: Partial<TextLayer> & Partial<StampLayer> & Partial<MathLayer>) => {
    const id = selIdRef.current;
    if (!id) return null;
    const next = layersRef.current.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l));
    setLayersBoth(next);
    return next.find((l) => l.id === id) ?? null;
  };

  const deleteSel = () => {
    const id = selIdRef.current;
    if (!id) return;
    setLayersBoth(layersRef.current.filter((l) => l.id !== id));
    selectLayer(null);
    commitHist();
  };

  /* ---------- المعادلة ---------- */
  const addMath = async () => {
    if (!latex.trim() || !nat) return;
    setMathBusy(true);
    const res = await katexToImage(latex, mathSize, color);
    setMathBusy(false);
    if (!res) {
      toast.error("المعادلة ما اترسمتش — راجع الصيغة وجرب تاني");
      return;
    }
    const L: MathLayer = {
      id: newId(),
      kind: "math",
      url: res.url,
      w: res.w,
      h: res.h,
      x: Math.round((nat.w - res.w) / 2),
      y: Math.round((nat.h - res.h) / 2),
      rot: 0,
      opacity: opacity / 100,
      blur: blur,
      scale: 1,
    };
    setLayersBoth([...layersRef.current, L]);
    selectLayer(L.id);
    commitHist();
    toast.success("المعادلة اتضافت — اسحبها وحطها مكانها بالظبط");
  };

  /* ---------- قطارة اللون ---------- */
  const pickColor = (x: number, y: number) => {
    const base = baseRef.current;
    if (!base) return;
    const c = base
      .getContext("2d")!
      .getImageData(Math.round(clamp(x, 0, nat!.w - 1)), Math.round(clamp(y, 0, nat!.h - 1)), 1, 1).data;
    const hex =
      "#" +
      [c[0], c[1], c[2]]
        .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0"))
        .join("");
    setColor(hex);
    if (selIdRef.current) patchSel({ color: hex });
    toast.success(`لقطت لون الحبر ${hex.toUpperCase()} — الكتابة الجديدة بنفس اللون`);
    /* نرجّع للأداة اللي كانت */
    setTool(prevToolRef.current === "picker" ? "pan" : prevToolRef.current);
  };

  /* ---------- الفرشاة (مسح ذكي / نسخ) ---------- */
  const dab = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  const paintLine = (x0: number, y0: number, x1: number, y1: number) => {
    const st = strokeRef.current;
    const base = baseRef.current;
    if (!st || !base) return;
    const ctx = base.getContext("2d")!;
    const r = brushRef.current / 2;
    if (toolRef.current === "eraser") {
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(dist / Math.max(1, r / 3)));
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        dab(ctx, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, st.color);
      }
    } else if (toolRef.current === "clone" && cloneModeRef.current === "brush" && st.snap && st.off) {
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(dist / Math.max(1, r / 3)));
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const px = x0 + (x1 - x0) * t;
        const py = y0 + (y1 - y0) * t;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(st.snap, -st.off.x, -st.off.y);
        ctx.restore();
      }
    }
    scheduleDraw();
  };

  /* ---------- نهاية مستطيل المسح الذكي / نسخ المربع ---------- */
  const finishRect = () => {
    const rd = rectDragRef.current;
    const base = baseRef.current;
    if (!rd || !base || !nat) return;
    const rx = Math.min(rd.x0, rd.x1);
    const ry = Math.min(rd.y0, rd.y1);
    const rw = Math.abs(rd.x1 - rd.x0);
    const rh = Math.abs(rd.y1 - rd.y0);
    rectDragRef.current = null;
    setRectPreview(null);
    if (rw < 3 || rh < 3) {
      redrawAll();
      return;
    }
    const ctx = base.getContext("2d")!;
    if (toolRef.current === "rect") {
      /* مسح ذكي بمستطيل — بنلقط لون الخلفية من بره الحواف وبنملّي بنفس اللون */
      const color = sampleBgRect(ctx, rx, ry, rw, rh, nat.w, nat.h);
      ctx.fillStyle = color;
      ctx.fillRect(rx, ry, rw, rh);
      commitHist();
      scheduleDraw();
      toast.success("مسحت التحديد بلون الخلفية نفسها — من غير أي أثر");
    } else if (toolRef.current === "clone" && cloneModeRef.current === "rect") {
      /* نسخ مربع — بيتحول طبقة متحركة بتلف وتتنقل */
      const pw = Math.min(Math.round(rw), nat.w);
      const ph = Math.min(Math.round(rh), nat.h);
      const patch = document.createElement("canvas");
      patch.width = pw;
      patch.height = ph;
      patch
        .getContext("2d")!
        .drawImage(base, Math.round(rx), Math.round(ry), pw, ph, 0, 0, pw, ph);
      const L: StampLayer = {
        id: newId(),
        kind: "stamp",
        patch,
        w: pw,
        h: ph,
        x: Math.round(rx),
        y: Math.round(ry),
        rot: 0,
        opacity: 1,
        blur: 0,
        scale: 1,
      };
      setLayersBoth([...layersRef.current, L]);
      selectLayer(L.id);
      commitHist();
      toast.success("الرقعة اتنسخت — حرّكها ولفّها لمكانها بالظبط");
    }
    scheduleDraw();
  };

  /* ---------- البوينتر ---------- */
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!nat || !baseRef.current) return;
    const p = toImg(e.clientX, e.clientY);
    if (!p) return;
    /* قفل المؤشر لو متاح — ممكن يرمي استثناء لو المؤشر مش نشط
     * (أو المكان فات بين الحين والآخر على بعض المتصفحات) فبنتجاهله */
    try {
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      /* عادي — بنكمل من غير قفل */
    }
    pointersRef.current.set(e.pointerId, p);

    /* قرص بإصصين = زووم */
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchRef.current = {
        d0: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        z0: zoomRef.current,
        mid: {
          x: (pts[0].x + pts[1].x) / 2,
          y: (pts[0].y + pts[1].y) / 2,
        },
      };
      strokeRef.current = null;
      dragLayerRef.current = null;
      return;
    }

    const t = toolRef.current;

    /* القطارة */
    if (t === "picker") {
      pickColor(p.x, p.y);
      return;
    }

    /* أدوات الرسم على الأساس */
    if (t === "eraser") {
      const ctx = baseRef.current.getContext("2d")!;
      const color = sampleBgRing(ctx, p.x, p.y, brushRef.current / 2 + 2, brushRef.current / 2 + 10, nat.w, nat.h);
      strokeRef.current = { color, last: p, snap: null, off: null };
      dab(ctx, p.x, p.y, brushRef.current / 2, color);
      scheduleDraw();
      return;
    }
    if (t === "rect") {
      rectDragRef.current = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      return;
    }
    if (t === "clone") {
      if (cloneModeRef.current === "rect") {
        rectDragRef.current = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
        return;
      }
      if (!cloneSrcRef.current) {
        cloneSrcRef.current = { x: p.x, y: p.y };
        setHasCloneSrc(true);
        toast.info("اتحددت نقطة المصدر — دلوقتي امسح فوق المكان اللي عايز النسخ يروح له");
        return;
      }
      /* بداية ضربة نسخ — لقطة من الأساس عشان المصدر ما يتأثرش أثناء الرسم */
      const snap = document.createElement("canvas");
      snap.width = nat.w;
      snap.height = nat.h;
      snap.getContext("2d")!.drawImage(baseRef.current, 0, 0);
      strokeRef.current = {
        color: "",
        last: p,
        snap,
        off: { x: cloneSrcRef.current.x - p.x, y: cloneSrcRef.current.y - p.y },
      };
      paintLine(p.x, p.y, p.x, p.y);
      return;
    }
    if (t === "text") {
      /* ضغطة على طبقة موجودة = تحديد وسحب، على الفاضي = نص جديد */
      const hit = layerAtPoint(p.x, p.y);
      if (hit) {
        selectLayer(hit.id);
        dragLayerRef.current = { id: hit.id, dx: p.x - hit.x, dy: p.y - hit.y, moved: false };
      } else {
        addTextAt(p.x, p.y);
      }
      return;
    }
    if (t === "pan" || t === "math") {
      const hit = layerAtPoint(p.x, p.y);
      if (hit) {
        selectLayer(hit.id);
        dragLayerRef.current = { id: hit.id, dx: p.x - hit.x, dy: p.y - hit.y, moved: false };
      } else {
        selectLayer(null);
      }
    }
  };

  const layerAtPoint = (px: number, py: number): Layer | null => {
    const m = mctxRef.current;
    if (!m) return null;
    const arr = layersRef.current;
    for (let i = arr.length - 1; i >= 0; i -= 1) {
      const L = arr[i];
      const b = layerBox(L, m);
      const a = (-L.rot * Math.PI) / 180;
      const dx = px - L.x;
      const dy = py - L.y;
      const lx = dx * Math.cos(a) - dy * Math.sin(a);
      const ly = dx * Math.sin(a) + dy * Math.cos(a);
      if (lx >= -6 && lx <= b.w + 6 && ly >= -6 && ly <= b.h + 6) return L;
    }
    return null;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = toImg(e.clientX, e.clientY);
    if (!p || !nat) return;

    /* قرص زووم بإصصين */
    if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, p);
    if (pointersRef.current.size === 2 && pinchRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const z = clamp((d / Math.max(1, pinchRef.current.d0)) * pinchRef.current.z0, 0.25, 4);
      zoomRef.current = z;
      setZoom(z);
      return;
    }

    cursorRef.current = p;
    const t = toolRef.current;

    if (strokeRef.current) {
      const st = strokeRef.current;
      if (st.last) paintLine(st.last.x, st.last.y, p.x, p.y);
      st.last = p;
      return;
    }
    if (rectDragRef.current) {
      rectDragRef.current.x1 = p.x;
      rectDragRef.current.y1 = p.y;
      scheduleDraw();
      return;
    }
    const dl = dragLayerRef.current;
    if (dl) {
      const L = layersRef.current.find((l) => l.id === dl.id);
      if (L) {
        const nx = Math.round(p.x - dl.dx);
        const ny = Math.round(p.y - dl.dy);
        if (nx !== L.x || ny !== L.y) {
          dl.moved = true;
          const next = layersRef.current.map((l) =>
            l.id === dl.id ? { ...l, x: nx, y: ny } : l
          );
          setLayersBoth(next);
          return;
        }
      }
    }
    scheduleDraw();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (rectDragRef.current) {
      finishRect();
      return;
    }
    if (strokeRef.current) {
      const wasStroke = toolRef.current === "eraser" || toolRef.current === "clone";
      strokeRef.current = null;
      scheduleDraw();
      /* الضربة خلصت — بنثبت خطوة تاريخ بعد التعديل (نموذج التثبيت بعد) */
      if (wasStroke) commitHist();
      return;
    }
    if (dragLayerRef.current) {
      const moved = dragLayerRef.current.moved;
      dragLayerRef.current = null;
      if (moved) commitHist();
    }
  };

  /* ---------- عجلة الماوس = زووم (Ctrl) ---------- */
  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const z = clamp(zoomRef.current * (e.deltaY < 0 ? 1.12 : 0.9), 0.25, 4);
    zoomRef.current = z;
    setZoom(z);
  };

  const setZoomBoth = (z: number) => {
    const v = clamp(z, 0.25, 4);
    zoomRef.current = v;
    setZoom(v);
  };

  /* ---------- الكيبورد — بمراجع حية عشان undo/redo/patch ما يتجمدوش ---------- */
  const kbRef = useRef<{ undo: () => void; redo: () => void; onClose: () => void; del: () => void }>({
    undo: () => {},
    redo: () => {},
    onClose: () => {},
    del: () => {},
  });
  kbRef.current = { undo, redo, onClose, del: deleteSel };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === "z") {
          e.preventDefault();
          if (e.shiftKey) kbRef.current.redo();
          else kbRef.current.undo();
        } else if (e.key.toLowerCase() === "y") {
          e.preventDefault();
          kbRef.current.redo();
        }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        kbRef.current.onClose();
        return;
      }
      const id = selIdRef.current;
      if (!id) return;
      const L = layersRef.current.find((l) => l.id === id);
      if (!L) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        kbRef.current.del();
        return;
      }
      const step = e.shiftKey ? 10 : 1;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const mv = moves[e.key];
      if (mv) {
        e.preventDefault();
        patchSel({ x: L.x + mv[0], y: L.y + mv[1] });
        scheduleDraw();
        commitSoon();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- الحفظ ---------- */
  const saveNow = () => {
    if (!nat || !baseRef.current) return;
    const out = document.createElement("canvas");
    out.width = nat.w;
    out.height = nat.h;
    const ctx = out.getContext("2d")!;
    ctx.drawImage(baseRef.current, 0, 0);
    for (const L of layersRef.current) drawLayer(ctx, L, mathImgCache);
    onSave(out.toDataURL("image/png"));
  };

  const sel = layers.find((l) => l.id === selId) ?? null;

  /* تحميل قيم المحدد في اللوحة */
  useEffect(() => {
    if (!sel) return;
    if (sel.kind === "text") {
      setText(sel.text);
      setFont(sel.font);
      setSize(sel.size);
      setBold(sel.bold);
      setItalic(sel.italic);
      setColor(sel.color);
      setSpacing(sel.spacing);
    }
    setRot(Math.round(sel.rot * 10) / 10);
    setOpacity(Math.round(sel.opacity * 100));
    setBlur(sel.blur);
    if (sel.kind !== "text") setScale(Math.round(sel.scale * 100));
  }, [selId]); // eslint-disable-line react-hooks/exhaustive-deps

  /* الشكل */
  const toolBtn = (active: boolean) =>
    `flex flex-col items-center gap-1 rounded-xl px-2.5 py-2 text-[11px] font-bold transition ${
      active
        ? "bg-gradient-to-b from-violet-600 to-fuchsia-600 text-white shadow-md shadow-violet-900/30"
        : "text-zinc-300 hover:bg-white/10"
    }`;

  const sliderCls =
    "w-full accent-violet-500 cursor-pointer";
  const panelLbl = "text-[11.5px] font-bold text-zinc-400";
  const numInput =
    "w-14 rounded-lg bg-zinc-800 border border-zinc-600 px-1.5 py-1 text-center text-[13px] font-black text-white";

  return (
    <div className="fixed inset-0 z-[200] flex flex-col bg-zinc-950" role="dialog" aria-label="محرر الصور">
      {/* الشريط العلوي */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-3.5 py-1.5 text-[12.5px] font-black text-zinc-200 ring-1 ring-zinc-700 transition hover:bg-zinc-700"
            title="اقفل من غير حفظ (Esc)"
          >
            <X className="h-4 w-4" />
            اقفل
          </button>
          <span className="hidden text-[13px] font-black text-white sm:inline">تعديل الصورة</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={undo}
            disabled={histIdxRef.current <= 0}
            className="rounded-lg bg-zinc-800 p-2 text-zinc-200 ring-1 ring-zinc-700 transition enabled:hover:bg-zinc-700 disabled:opacity-35"
            title="رجوع خطوة (Ctrl+Z)"
            aria-label="تراجع"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={histIdxRef.current >= histRef.current.length - 1}
            className="rounded-lg bg-zinc-800 p-2 text-zinc-200 ring-1 ring-zinc-700 transition enabled:hover:bg-zinc-700 disabled:opacity-35"
            title="تقدم خطوة (Ctrl+Y)"
            aria-label="إعادة"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <span className="mx-1 h-6 w-px bg-zinc-700" />
          <button
            type="button"
            onClick={() => setZoomBoth(zoomRef.current * 0.8)}
            className="rounded-lg bg-zinc-800 p-2 text-zinc-200 ring-1 ring-zinc-700 transition hover:bg-zinc-700"
            title="صغّر"
            aria-label="تصغير"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomBoth(1)}
            className="min-w-[52px] rounded-lg bg-zinc-800 px-2 py-1.5 text-[12.5px] font-black text-violet-300 ring-1 ring-zinc-700 transition hover:bg-zinc-700"
            title="ارجع للنسبة الأصلية"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoomBoth(zoomRef.current * 1.25)}
            className="rounded-lg bg-zinc-800 p-2 text-zinc-200 ring-1 ring-zinc-700 transition hover:bg-zinc-700"
            title="كبّر (لحد 400%)"
            aria-label="تكبير"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <span className="mx-1 h-6 w-px bg-zinc-700" />
          <button
            type="button"
            onClick={saveNow}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-l from-violet-600 to-fuchsia-600 px-4 py-2 text-[13px] font-black text-white shadow-lg shadow-violet-900/40 transition hover:brightness-110"
            title="استبدل الصورة في المستند بالنسخة المعدلة"
          >
            <Save className="h-4 w-4" />
            حفظ التعديلات
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
        {/* لوحة الأدوات */}
        <aside
          className="flex shrink-0 flex-col gap-3 overflow-y-auto border-zinc-800 bg-zinc-900 p-3 lg:w-72 lg:border-l"
          dir="rtl"
        >
          {/* الأدوات */}
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ["pan", Move, "تحديد وتحريك"],
                ["eraser", Eraser, "مسح ذكي"],
                ["rect", Square, "مسح مستطيل"],
                ["clone", Copy, "نسخ من الصورة"],
                ["text", Type, "كتابة"],
                ["picker", Pipette, "قطارة اللون"],
                ["math", Sigma, "معادلة"],
              ] as [Tool, React.ComponentType<{ className?: string }>, string][]
            ).map(([t, Ic, label]) => (
              <button
                key={t}
                type="button"
                className={toolBtn(tool === t)}
                onClick={() => {
                  if (t === "clone" && cloneSrcRef.current) {
                    /* مصدر موجود — بنفضل فيه */
                  }
                  if (tool !== "picker") prevToolRef.current = tool;
                  setTool(t);
                }}
                title={label}
              >
                <Ic className="h-4.5 w-4.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* خيارات الأداة */}
          {(tool === "eraser" || tool === "clone") && (
            <div className="rounded-xl bg-zinc-800/60 p-2.5 ring-1 ring-zinc-700">
              <div className={panelLbl}>
                {tool === "eraser" ? "حجم فرشاة المسح (بكسل)" : "حجم فرشاة النسخ (بكسل)"}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="range"
                  min={4}
                  max={90}
                  value={brush}
                  onChange={(e) => {
                    setBrush(Number(e.target.value));
                    brushRef.current = Number(e.target.value);
                  }}
                  onPointerUp={commitHist}
                    onTouchEnd={commitHist}
                    onKeyUp={commitHist}
                    className={sliderCls}
                />
                <span className="w-8 text-center text-[12.5px] font-black text-white">{brush}</span>
              </div>
              {tool === "eraser" && (
                <p className="mt-2 text-[11px] leading-5 text-zinc-400">
                  امسك بالفرشاة على الكلام — بتلقط لون الورقة حوالين الكلام تلقائيًا وتمسح بنفس اللون بالظبط.
                </p>
              )}
              {tool === "clone" && (
                <>
                  <div className="mt-2 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCloneMode("brush");
                        cloneModeRef.current = "brush";
                      }}
                      className={`flex-1 rounded-lg px-2 py-1.5 text-[12px] font-black transition ${
                        cloneMode === "brush" ? "bg-violet-600 text-white" : "bg-zinc-700 text-zinc-300"
                      }`}
                    >
                      فرشاة نسخ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCloneMode("rect");
                        cloneModeRef.current = "rect";
                      }}
                      className={`flex-1 rounded-lg px-2 py-1.5 text-[12px] font-black transition ${
                        cloneMode === "rect" ? "bg-violet-600 text-white" : "bg-zinc-700 text-zinc-300"
                      }`}
                    >
                      تحديد مربع
                    </button>
                  </div>
                  {cloneMode === "brush" ? (
                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          cloneSrcRef.current = null;
                          setHasCloneSrc(false);
                          redrawAll();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600/90 px-2.5 py-1.5 text-[12px] font-black text-white transition hover:bg-amber-600"
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        {hasCloneSrc ? "غيّر نقطة المصدر" : "حدد نقطة المصدر"}
                      </button>
                      <p className="text-[11px] leading-4 text-zinc-400">
                        {hasCloneSrc
                          ? "امسح في أي مكان — بينسخ من المصدر بنفس الخط 100%"
                          : "دوس على الرمز اللي عايز تنسخه الأول"}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-[11px] leading-5 text-zinc-400">
                      حدد مربع حوالين الرمز أو الجزء — بيتحول رقعة تقدر تسحبها وتلفّها بالدرجة لأي مكان.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* خصائص الطبقة المحددة أو خصائص الكتابة الجديدة */}
          <div className="rounded-xl bg-zinc-800/60 p-2.5 ring-1 ring-zinc-700">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[12.5px] font-black text-violet-300">
                {sel ? "خصائص المحدد" : tool === "text" ? "خصائص الكتابة الجديدة" : "خصائص الكتابة"}
              </span>
              {sel && (
                <button
                  type="button"
                  onClick={deleteSel}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600/90 px-2 py-1 text-[11.5px] font-black text-white transition hover:bg-red-600"
                  title="امسح المحدد (Delete)"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  امسح
                </button>
              )}
            </div>

            {/* النص */}
            {(!sel || sel.kind === "text") && (
              <>
                <textarea
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (sel?.kind === "text") patchSel({ text: e.target.value });
                  }}
                  onBlur={commitHist}
                  rows={2}
                  className="w-full resize-none rounded-lg bg-zinc-800 border border-zinc-600 px-2 py-1.5 text-[14px] font-bold text-white outline-none focus:border-violet-500"
                  placeholder="اكتب الكلام الجديد هنا..."
                  dir="auto"
                />
                <div className="mt-2">
                  <div className={panelLbl}>نوع الخط</div>
                  <select
                    value={font}
                    onChange={(e) => {
                      setFont(e.target.value);
                      if (sel?.kind === "text") patchSel({ font: e.target.value });
                      commitHist();
                    }}
                    className="mt-1 w-full rounded-lg bg-zinc-800 border border-zinc-600 px-2 py-1.5 text-[13px] font-bold text-white outline-none focus:border-violet-500"
                  >
                    {FONTS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  <div className={panelLbl}>الحجم</div>
                  <button
                    type="button"
                    onClick={() => {
                      const v = Math.max(6, size - 1);
                      setSize(v);
                      if (sel?.kind === "text") patchSel({ size: v });
                    }}
                    className="h-7 w-7 rounded-lg bg-zinc-700 text-[15px] font-black text-white transition hover:bg-zinc-600"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    value={size}
                    onChange={(e) => {
                      const v = clamp(Number(e.target.value) || 12, 4, 300);
                      setSize(v);
                      if (sel?.kind === "text") patchSel({ size: v });
                    }}
                    onBlur={commitHist}
                    onKeyUp={commitHist}
                    className={numInput}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = Math.min(300, size + 1);
                      setSize(v);
                      if (sel?.kind === "text") patchSel({ size: v });
                    }}
                    className="h-7 w-7 rounded-lg bg-zinc-700 text-[15px] font-black text-white transition hover:bg-zinc-600"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBold(!bold);
                      if (sel?.kind === "text") patchSel({ bold: !bold });
                      commitHist();
                    }}
                    className={`ml-auto h-8 w-8 rounded-lg transition ${
                      bold ? "bg-violet-600 text-white" : "bg-zinc-700 text-zinc-300 hover:bg-zinc-600"
                    }`}
                    title="عريض Bold"
                  >
                    <Bold className="mx-auto h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setItalic(!italic);
                      if (sel?.kind === "text") patchSel({ italic: !italic });
                      commitHist();
                    }}
                    className={`h-8 w-8 rounded-lg transition ${
                      italic ? "bg-violet-600 text-white" : "bg-zinc-700 text-zinc-300 hover:bg-zinc-600"
                    }`}
                    title="مائل Italic"
                  >
                    <Italic className="mx-auto h-4 w-4" />
                  </button>
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  <div className={panelLbl}>اللون</div>
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => {
                      setColor(e.target.value);
                      if (sel?.kind === "text") patchSel({ color: e.target.value });
                      commitHist();
                    }}
                    className="h-8 w-10 cursor-pointer rounded-lg border border-zinc-600 bg-zinc-800"
                    title="لون النص"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (tool !== "picker") prevToolRef.current = tool;
                      setTool("picker");
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-black transition ${
                      tool === "picker" ? "bg-violet-600 text-white" : "bg-zinc-700 text-zinc-200 hover:bg-zinc-600"
                    }`}
                    title="قطارة — دوس على الحبر في الصورة تاخد لونه بالظبط"
                  >
                    <Pipette className="h-3.5 w-3.5" />
                    قطارة
                  </button>
                </div>
                <div className="mt-2">
                  <div className={panelLbl}>تباعد الحروف ({spacing.toFixed(1)} بكسل)</div>
                  <input
                    type="range"
                    min={-5}
                    max={15}
                    step={0.5}
                    value={spacing}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setSpacing(v);
                      if (sel?.kind === "text") patchSel({ spacing: v });
                    }}
                    onPointerUp={commitHist}
                    onTouchEnd={commitHist}
                    onKeyUp={commitHist}
                    className={sliderCls}
                  />
                </div>
              </>
            )}

            {/* حجم الرقعة أو المعادلة */}
            {sel && sel.kind !== "text" && (
              <div className="mt-1">
                <div className={panelLbl}>الحجم ({Math.round(scale)}%)</div>
                <input
                  type="range"
                  min={30}
                  max={250}
                  value={scale}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setScale(v);
                    patchSel({ scale: v / 100 });
                  }}
                  onPointerUp={commitHist}
                    onTouchEnd={commitHist}
                    onKeyUp={commitHist}
                    className={sliderCls}
                />
              </div>
            )}

            {/* مشتركة: دوران وشفافية ونعومة */}
            <div className={sel ? "mt-2" : "mt-2"}>
              <div className={panelLbl}>دوران دقيق ({rot.toFixed(1)}°)</div>
              <div className="flex items-center gap-1.5">
                <input
                  type="range"
                  min={-15}
                  max={15}
                  step={0.1}
                  value={rot}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setRot(v);
                    if (sel) patchSel({ rot: v });
                  }}
                  onPointerUp={commitHist}
                    onTouchEnd={commitHist}
                    onKeyUp={commitHist}
                    className={sliderCls}
                />
                <button
                  type="button"
                  onClick={() => {
                    setRot(0);
                    if (sel) patchSel({ rot: 0 });
                  }}
                  className="h-7 w-7 shrink-0 rounded-lg bg-zinc-700 text-zinc-200 transition hover:bg-zinc-600"
                  title="رجّع الدوران صفر"
                >
                  <RotateCcw className="mx-auto h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2">
                <div className={panelLbl}>شفافية الحبر ({opacity}%)</div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  value={opacity}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setOpacity(v);
                    if (sel) patchSel({ opacity: v / 100 });
                  }}
                  onPointerUp={commitHist}
                    onTouchEnd={commitHist}
                    onKeyUp={commitHist}
                    className={sliderCls}
                />
              </div>
              <div className="mt-2">
                <div className={panelLbl}>نعومة الحبر ({blur.toFixed(1)} بكسل)</div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={blur}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setBlur(v);
                    if (sel) patchSel({ blur: v });
                  }}
                  onPointerUp={commitHist}
                    onTouchEnd={commitHist}
                    onKeyUp={commitHist}
                    className={sliderCls}
                />
              </div>
            </div>
          </div>

          {/* المعادلات */}
          {tool === "math" && (
            <div className="rounded-xl bg-zinc-800/60 p-2.5 ring-1 ring-zinc-700">
              <div className={panelLbl}>معادلة LaTeX — بتتحول طبقة شفافة متحركة</div>
              <textarea
                value={latex}
                onChange={(e) => setLatex(e.target.value)}
                rows={2}
                dir="ltr"
                className="mt-1.5 w-full resize-none rounded-lg bg-zinc-800 border border-zinc-600 px-2 py-1.5 text-left text-[13px] font-bold text-white outline-none focus:border-violet-500"
                placeholder="\\frac{a}{b} أو \\sqrt{x^2} أو x^{2n}"
              />
              <p className="mt-1 text-[11px] leading-4 text-zinc-400">
                كسور: <span dir="ltr">{"\\frac{a}{b}"}</span> — جذور: <span dir="ltr">{"\\sqrt{x}"}</span> — أسس:{" "}
                <span dir="ltr">{"x^2"}</span>
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <div className={panelLbl}>القاعدة</div>
                <input
                  type="number"
                  value={mathSize}
                  onChange={(e) => setMathSize(clamp(Number(e.target.value) || 60, 16, 200))}
                  onBlur={commitHist}
                  className={numInput}
                />
                <button
                  type="button"
                  onClick={() => void addMath()}
                  disabled={mathBusy}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-gradient-to-l from-violet-600 to-fuchsia-600 px-3 py-2 text-[12.5px] font-black text-white transition enabled:hover:brightness-110 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {mathBusy ? "بيجهز..." : "أضف المعادلة"}
                </button>
              </div>
            </div>
          )}

          {/* تلميحات */}
          <div className="rounded-xl bg-zinc-800/40 p-2.5 text-[11px] leading-5 text-zinc-400 ring-1 ring-zinc-700/60">
            <p>• الأسهم بتحرك المحدد بالبكسل — وShift مع السهم = 10 بكسل</p>
            <p>• Ctrl + عجلة الماوس = زووم لحد 400% — وإصصين على الشاشة = قرص</p>
            <p>• Ctrl+Z رجوع و Ctrl+Y تقدم — وDelete يمسح المحدد</p>
          </div>
        </aside>

        {/* منطقة العرض */}
        <div
          ref={viewRef}
          className="relative min-h-0 flex-1 overflow-auto bg-zinc-950 p-4"
          onWheel={onWheel}
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.07) 1px, transparent 0)",
            backgroundSize: "22px 22px",
          }}
        >
          {!ready && (
            <div className="flex h-full items-center justify-center text-[14px] font-black text-zinc-500">
              جاري فتح الصورة...
            </div>
          )}
          {ready && nat && (
            <div className="mx-auto" style={{ width: nat.w * zoom, maxWidth: "100%" }}>
              <div
                className="relative mx-auto shadow-2xl shadow-black/60 ring-1 ring-zinc-800"
                style={{ width: nat.w * zoom, height: nat.h * zoom }}
              >
                <canvas
                  ref={dispRef}
                  style={{ width: nat.w * zoom, height: nat.h * zoom }}
                  className="absolute inset-0 block"
                />
                <canvas
                  ref={ovRef}
                  className={`absolute inset-0 block touch-none ${
                    tool === "pan" || tool === "math"
                      ? "cursor-grab"
                      : tool === "picker"
                        ? "cursor-crosshair"
                        : tool === "text"
                          ? "cursor-text"
                          : "cursor-crosshair"
                  }`}
                  style={{ width: nat.w * zoom, height: nat.h * zoom }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onPointerLeave={() => {
                    cursorRef.current = null;
                    scheduleDraw();
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
