"use client";

/* محرر الصورة نفسها — عدّل الكلام اللي جوه الصورة:
 * • «اكتب»: دوس على أي مكان في الصورة واكتب على طول — الكلام بيظهر قدامك وأنت
 *   بتكتب (مفيش مربع تانية)، واللون الأبيض هو الافتراضي عشان يبان على أي صورة
 *   غامقة، وبياخد خط وحجم ولون الكلمة اللي قبله تلقائيًا
 * • «امسح»: ممحاة بتشيل الحرف أو الكلمة خالص من الصورة — المكان بيتعبّى من
 *   البكسلات اللي حواليه تلقائيًا (محو حقيقي) — مش بوقعة بيضا مكانه
 * • «غطّي»: اسحب مستطيل على الكلمة اللي عايز تغطيها بلون مختار (للمستندات)
 * • «حرّك»: حدد أي تعديل وحركه أو امسحه — ودبل كليك على كلام يفتحه تاني في مكانه
 * كل التعديلات بتترسم فوق الصورة الأصلية، ولما تحفظ بيتطبق عليها بالريزوليوشن
 * الكامل (مش الشكل المصغّر على الشاشة) فالنص بيفضل حاد 100%. */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bold,
  Check,
  Eraser,
  MousePointer2,
  RotateCcw,
  Square,
  Trash2,
  Type,
  X,
} from "lucide-react";

type Tool = "text" | "erase" | "mask" | "select";

/** نفس ستاك خطوط المستند — الكلام اللي على الصورة يبان زي الكلام في الورقة */
const FONT_STACK = `Amiri, Cairo, "Noto Naskh Arabic", sans-serif`;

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
}

interface Stamp {
  /** مركز الدايرة وإطمتها — نقطة محو واحدة */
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
  /** لو المحو بفرشاة — نقاط الدواير بدل المستطيل */
  stamps?: Stamp[];
  /** محو حقيقي: الجزء بيتشال خالص والمكان بيتعبّى من البكسلات اللي حواليه */
  heal?: boolean;
}

type Ovl = TextOvl | MaskOvl;

/** خصائص الكتابة اللي بيتورّثها الكلام الجديد من الكلمة اللي قبله */
interface TextPropsInherit {
  size: number;
  color: string;
  bg: string | null;
  bold: boolean;
}

/** جلسة كتابة مباشرة على الصورة — contentEditable فوق الكانفاس في نفس المكان */
interface EditSession extends TextPropsInherit {
  /** رقم فريد للجلسة — عشان تأثير التركيز ميتشغلش تاني مع تغيير الخصائص */
  seq: number;
  isNew: boolean;
  /** لو بنتعدل كلمة موجودة */
  id?: number;
  x: number;
  y: number;
  value: string;
}

const TEXT_COLORS = [
  /* الأبيض أول حاجة — هو الافتراضي عشان الكلام يبان على الصور الغامقة */
  "#ffffff", "#111111", "#374151", "#6b7280", "#d1d5db", "#78350f", "#b45309",
  "#dc2626", "#991b1b", "#ea580c", "#fb923c", "#f59e0b", "#fbbf24", "#fef08a",
  "#166534", "#16a34a", "#65a30d", "#a3e635", "#4ade80", "#0c4a6e", "#1d4ed8",
  "#0284c7", "#38bdf8", "#7c3aed", "#a78bfa", "#c026d3", "#db2777", "#f472b6",
];
const MASK_COLORS = ["#ffffff", "#fef9c3", "#000000", "#e5e7eb"];

/** صندوق أي تعديل بإحداثيات الصورة الحقيقية — للتحديد بالنقلة وللإطار */
function ovlBox(o: Ovl, ctx: CanvasRenderingContext2D): { x: number; y: number; w: number; h: number } {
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
  ctx.font = fontOf(o);
  const lines = o.text.split("\n");
  let maxW = 0;
  for (const ln of lines) maxW = Math.max(maxW, ctx.measureText(ln || " ").width);
  return { x: o.x, y: o.y, w: maxW, h: lines.length * o.size * 1.35 };
}

/* ---------- \u0627\u0644\u0645\u062d\u0648 \u0627\u0644\u062d\u0642\u064a\u0642\u064a (inpainting) ---------- */

/** \u062a\u0645\u0631\u064a\u0631\u0629 \u062a\u0646\u0639\u064a\u0645 3\u00d73 \u062c\u0648\u0647 \u0627\u0644\u062d\u0641\u0631\u0629 \u0628\u0633 \u2014 \u0628\u062a\u0646\u0639\u0651\u0645 \u0645\u0648\u062c\u0627\u062a \u0627\u0644\u062a\u0639\u0628\u0626\u0629 */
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

/** \u0645\u062d\u0648 \u062d\u0642\u064a\u0642\u064a: \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0645\u062d\u062f\u062f \u0641\u064a \u0627\u0644\u0645\u0627\u0633\u0643 \u0628\u064a\u062a\u0634\u0627\u0644 \u062e\u0627\u0644\u0635 \u0645\u0646 \u0627\u0644\u0635\u0648\u0631\u0629 \u0648\u0645\u0643\u0627\u0646\u0647
 * \u0628\u064a\u062a\u0639\u0628\u0651\u0649 \u0645\u0648\u062c\u0629 \u0645\u0648\u062c\u0629 \u0645\u0646 \u0628\u0631\u0647 \u0644\u062c\u0648\u0647 \u0628\u0645\u062a\u0648\u0633\u0637 \u062c\u064a\u0631\u0627\u0646\u0647 \u0627\u0644\u0645\u0639\u0631\u0648\u0641\u064a\u0646\u060c \u0628\u0639\u062f\u064a\u0646 \u062a\u0646\u0639\u064a\u0645
 * \u062e\u0641\u064a\u0641 \u062c\u0648\u0647 \u0627\u0644\u062d\u0641\u0631\u0629 \u2014 \u0641\u0627\u0644\u0646\u062a\u064a\u062c\u0629 \u062a\u0631\u062c\u0639 \u0634\u0643\u0644 \u0627\u0644\u062e\u0644\u0641\u064a\u0629 \u0627\u0644\u0644\u064a \u062d\u0648\u0627\u0644\u064a\u0646 \u0645\u0646 \u063a\u064a\u0631 \u0623\u064a \u0644\u0648\u0646 \u0633\u0627\u062f. */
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
  /* \u0645\u0633\u0627\u062d\u0629 \u0623\u0648\u0633\u0639 \u062d\u0648\u0627\u0644\u064a\u0646 \u0627\u0644\u062d\u0641\u0631\u0629 \u0639\u0634\u0627\u0646 \u0627\u0644\u0639\u064a\u0646\u0629 \u0627\u0644\u0644\u064a \u0628\u0646\u0639\u062a\u0645\u062f \u0639\u0644\u064a\u0647\u0627 \u062a\u0628\u0642\u0649 \u0643\u0627\u0641\u064a\u0629 */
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
  const known = new Uint8Array(ew * eh);
  for (let i = 0; i < known.length; i += 1) known[i] = hole[i] ? 0 : 1;
  /* \u0645\u0648\u062c\u0627\u062a \u0627\u0644\u062a\u0639\u0628\u0626\u0629: \u0643\u0644 \u0645\u0648\u062c\u0629 \u0628\u0646\u0645\u0644\u064a \u0628\u0643\u0633\u0644\u0627\u062a \u0627\u0644\u062d\u0641\u0631\u0629 \u0627\u0644\u0644\u064a \u0644\u064a\u0647\u0627 \u062c\u064a\u0631\u0627\u0646 \u0645\u0639\u0631\u0648\u0641\u064a\u0646 */
  let guard = ew * eh + 8;
  while (unknown > 0 && guard > 0) {
    guard -= 1;
    const wave: number[] = [];
    for (let y = 0; y < eh; y += 1) {
      for (let x = 0; x < ew; x += 1) {
        const i = y * ew + x;
        if (known[i]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const ny = y + dy;
          if (ny < 0 || ny >= eh) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            if (!dx && !dy) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= ew) continue;
            const j = ny * ew + nx;
            if (!known[j]) continue;
            r += d[j * 4];
            g += d[j * 4 + 1];
            b += d[j * 4 + 2];
            n += 1;
          }
        }
        if (n >= 2) {
          d[i * 4] = r / n;
          d[i * 4 + 1] = g / n;
          d[i * 4 + 2] = b / n;
          d[i * 4 + 3] = 255;
          wave.push(i);
        }
      }
    }
    if (!wave.length) break;
    for (const i of wave) known[i] = 1;
    unknown -= wave.length;
  }
  /* \u0644\u0648 \u0641\u0636\u0644\u062a \u0628\u0643\u0633\u0644\u0627\u062a \u0645\u062d\u0628\u0648\u0633\u0629 (\u062d\u0627\u0644\u0629 \u0646\u0627\u062f\u0631\u0629) \u0628\u0646\u0645\u0644\u064a\u0647\u0627 \u0628\u0645\u062a\u0648\u0633\u0637 \u062d\u0627\u0641\u0629 \u0627\u0644\u0645\u0633\u0627\u062d\u0629 */
  if (unknown > 0) {
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < known.length; i += 1) {
      if (known[i]) {
        r += d[i * 4];
        g += d[i * 4 + 1];
        b += d[i * 4 + 2];
        n += 1;
      }
    }
    if (n > 0) {
      for (let i = 0; i < known.length; i += 1) {
        if (!known[i]) {
          d[i * 4] = r / n;
          d[i * 4 + 1] = g / n;
          d[i * 4 + 2] = b / n;
          d[i * 4 + 3] = 255;
        }
      }
    }
  }
  /* \u062a\u0645\u0631\u064a\u0631\u062a\u064a\u0646 \u062a\u0646\u0639\u064a\u0645 \u062c\u0648\u0647 \u0627\u0644\u062d\u0641\u0631\u0629 \u0628\u0633 \u2014 \u0639\u0634\u0627\u0646 \u0645\u0648\u062c\u0627\u062a \u0627\u0644\u062a\u0639\u0628\u0626\u0629 \u0645\u0627 \u062a\u0633\u064a\u0628\u0634 \u062e\u0637\u0648\u0637 */
  const tmp = new Uint8ClampedArray(d.length);
  blurHolePass(d, tmp, hole, ew, eh);
  blurHolePass(tmp, d, hole, ew, eh);
  ctx.putImageData(snap, ex0, ey0);
}

/** \u0645\u062d\u0648 \u062d\u0642\u064a\u0642\u064a \u0628\u0641\u0631\u0634\u0627\u0629 \u0627\u0644\u0645\u0645\u062d\u0627\u0629 \u2014 \u0645\u0627\u0633\u0643 \u0627\u0644\u062f\u0648\u0627\u0626\u0631 \u0648\u0628\u0639\u062f\u0647\u0627 \u062a\u0639\u0628\u0626\u0629 \u0645\u0646 \u062d\u0648\u0627\u0644\u064a\u0646 */
function healStamps(ctx: CanvasRenderingContext2D, stamps: Stamp[]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of stamps) {
    x0 = Math.min(x0, s.x - s.d / 2);
    y0 = Math.min(y0, s.y - s.d / 2);
    x1 = Math.max(x1, s.x + s.d / 2);
    y1 = Math.max(y1, s.y + s.d / 2);
  }
  const bx0 = Math.max(0, Math.floor(x0));
  const by0 = Math.max(0, Math.floor(y0));
  const bx1 = Math.min(ctx.canvas.width - 1, Math.ceil(x1));
  const by1 = Math.min(ctx.canvas.height - 1, Math.ceil(y1));
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;
  if (bw <= 0 || bh <= 0) return;
  const mask = new Uint8Array(bw * bh);
  for (const s of stamps) {
    const r = s.d / 2 + 1;
    const sx0 = Math.max(0, Math.floor(s.x - r) - bx0);
    const sx1 = Math.min(bw - 1, Math.ceil(s.x + r) - bx0);
    const sy0 = Math.max(0, Math.floor(s.y - r) - by0);
    const sy1 = Math.min(bh - 1, Math.ceil(s.y + r) - by0);
    const r2 = r * r;
    for (let y = sy0; y <= sy1; y += 1) {
      for (let x = sx0; x <= sx1; x += 1) {
        const dx = bx0 + x - s.x;
        const dy = by0 + y - s.y;
        if (dx * dx + dy * dy <= r2) mask[y * bw + x] = 1;
      }
    }
  }
  healHole(ctx, bx0, by0, bw, bh, mask);
}

export default function ImageEditorDialog({
  open,
  src,
  onSave,
  onClose,
}: {
  open: boolean;
  src: string;
  onSave: (dataUrl: string) => void;
  onClose: () => void;
}) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const editElRef = useRef<HTMLDivElement | null>(null);
  const histRef = useRef<Ovl[][]>([]);
  const nextIdRef = useRef(1);
  const nextSeqRef = useRef(1);
  /* الستايت متوازي refs — عشان معالجات الأحداث والحفظ تقرا آخر حالة
   * حتى لو React ما رندرش لسه */
  const ovlsRef = useRef<Ovl[]>([]);
  const editingRef = useRef<EditSession | null>(null);
  const dragRef = useRef<
    | null
    | { mode: "move" | "mask" | "erase"; startX: number; startY: number; grabX: number; grabY: number; id?: number }
  >(null);
  const eraseStampsRef = useRef<Stamp[]>([]);
  /* آخر مستطيل تغطية أثناء السحب — ref متوازي للستايت عشان pointerup ما يضيعش
   * لو الأحداث (down/move/up) وصلت ورا بعض قبل ما React يعيد الرندر */
  const maskPreviewRef = useRef<null | { x: number; y: number; w: number; h: number }>(null);

  const [natSize, setNatSize] = useState<{ w: number; h: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [loadFail, setLoadFail] = useState(false);
  const [ovls, setOvls] = useState<Ovl[]>([]);
  const [selId, setSelId] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>("text");
  const [editing, setEditing] = useState<EditSession | null>(null);
  const [txtSize, setTxtSize] = useState(28);
  /* الأبيض افتراضي — أغلب الكتابة على الصور بتكون على خلفيات غامقة */
  const [txtColor, setTxtColor] = useState("#ffffff");
  const [txtBold, setTxtBold] = useState(false);
  const [txtBg, setTxtBg] = useState<string | null>(null);
  const [brushSize, setBrushSize] = useState(30);
  const [maskColor, setMaskColor] = useState("#ffffff");
  const [maskPreview, setMaskPreview] = useState<
    null | { x: number; y: number; w: number; h: number }
  >(null);
  const [erasePreview, setErasePreview] = useState<Stamp[] | null>(null);
  const [fitScale, setFitScale] = useState(1);

  /* فتح المحرر: تحميل الصورة الأصلية بالريزوليوشن الكامل.
   * الحالة بتترسم من الأول مع كل فتح — المكوّن بيتعمله remount بمفتاح جديد
   * (شوف key في doc-editor) فمش محتاجين نصفّر أي حاجة هنا */
  useEffect(() => {
    if (!open || !src) return;
    let alive = true;
    const img = new Image();
    img.src = src;
    const done = () => {
      if (!alive) return;
      imgRef.current = img;
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        setLoadFail(true);
        return;
      }
      setNatSize({ w, h });
      setTxtSize(Math.max(16, Math.min(72, Math.round(h / 40))));
      setBrushSize(Math.max(14, Math.round(h / 40)));
      setReady(true);
    };
    if (img.complete && img.naturalWidth) {
      const t = setTimeout(done, 0);
      return () => {
        alive = false;
        clearTimeout(t);
      };
    }
    img.onload = done;
    img.onerror = () => {
      if (alive) setLoadFail(true);
    };
    return () => {
      alive = false;
    };
  }, [open, src]);

  /* حساب نسبة العرض عشان الصورة الكبيرة تدخل الشاشة وتفضل قابلة للسكرول */
  useEffect(() => {
    if (!open || !natSize) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const calc = () => {
      const r = wrap.getBoundingClientRect();
      const maxW = Math.max(120, r.width - 40);
      const maxH = Math.max(120, r.height - 40);
      setFitScale(Math.max(0.05, Math.min(1, maxW / natSize.w, maxH / natSize.h)));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [open, natSize]);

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

  /* ---------- الكتابة المباشرة على الصورة ---------- */

  /** خصائص الكلام الجديد: بيتورّث من أقرب كلمة مكتوبة على الصورة —
   * «الكلمة اللي قبله» — ولو مفيش ياخد الإعدادات اللي تحت (الحجم واللون) */
  const nextTextProps = useCallback(
    (p: { x: number; y: number }): TextPropsInherit => {
      let best: TextOvl | null = null;
      let bestD = Infinity;
      for (const o of ovlsRef.current) {
        if (o.kind !== "text") continue;
        const dx = p.x - o.x;
        const dy = p.y - o.y;
        /* نفس السطر أقرب بكتير من السطر اللي فوق أو تحت */
        const d = dy * dy * 9 + dx * dx;
        if (d < bestD) {
          bestD = d;
          best = o;
        }
      }
      if (best) return { size: best.size, color: best.color, bg: best.bg, bold: best.bold };
      return { size: txtSize, color: txtColor, bg: txtBg, bold: txtBold };
    },
    [txtSize, txtColor, txtBg, txtBold]
  );

  const startEditing = useCallback((s: EditSession) => {
    editingRef.current = s;
    setEditing(s);
    setSelId(null);
  }, []);

  /** خصائص الكلمة الحالية تبقى هي خصائص «الكلمة اللي قبلها» الجاية — سلسلة الوراثة */
  const inheritDefaults = useCallback((es: EditSession) => {
    setTxtSize(es.size);
    setTxtColor(es.color);
    setTxtBold(es.bold);
    setTxtBg(es.bg);
  }, []);

  /** خلاص الكتابة: بترجّع قايمة التعديلات الجديدة (أو null لو مفيش جلسة) —
   * بتتحدث refs فورًا عشان الحفظ يقرا النسخة النهائية حتى قبل رندر React */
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
        },
      ]);
    } else {
      applyOvls(
        ovlsRef.current.map((o) =>
          o.id === es.id && o.kind === "text"
            ? { ...o, text, size: es.size, color: es.color, bg: es.bg, bold: es.bold }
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

  /* تغيير خصائص الكتابة النشطة: جلسة الكتابة الحية / الكلمة المحددة / الإعدادات الافتراضية */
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

  /* فتح جلسة الكتابة: تركيز العنصر وحط المؤشر في الآخر */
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

  /* الرسم: الصورة الأصلية + كل التعديلات فوقها بإحداثيات الصورة الحقيقية.
   * final = بيتطبق على كانفاس الحفظ — من غير إطار التحديد ولا معاينة المحو.
   * list = قايمة بديلة (للحفظ بعد خلاص الكتابة فورًا قبل رندر React) */
  const draw = useCallback(
    (target?: HTMLCanvasElement, final = false, list?: Ovl[]) => {
      const cv = target ?? canvasRef.current;
      const img = imgRef.current;
      if (!cv || !img || !natSize || (!ready && !final)) return;
      if (cv.width !== natSize.w) cv.width = natSize.w;
      if (cv.height !== natSize.h) cv.height = natSize.h;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      const items = list ?? ovlsRef.current;
      const hideId = editingRef.current && !editingRef.current.isNew ? editingRef.current.id : null;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, natSize.w, natSize.h);
      ctx.drawImage(img, 0, 0, natSize.w, natSize.h);
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.direction = "rtl";
      for (const o of items) {
        if (o.kind === "mask") {
          /* المحو الحقيقي: المنطقة بتتشال خالص والمكان بيتعبّى من حوالينا */
          if (o.heal && o.stamps) {
            healStamps(ctx, o.stamps);
            continue;
          }
          ctx.fillStyle = o.color;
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
          const lines = o.text.split("\n");
          const lineH = o.size * 1.35;
          if (o.bg) {
            let maxW = 0;
            for (const ln of lines) maxW = Math.max(maxW, ctx.measureText(ln || " ").width);
            ctx.fillStyle = o.bg;
            ctx.fillRect(
              o.x - Math.round(o.size * 0.15),
              o.y - Math.round(o.size * 0.1),
              Math.ceil(maxW + o.size * 0.3),
              Math.ceil(lines.length * lineH + o.size * 0.2)
            );
          }
          ctx.fillStyle = o.color;
          lines.forEach((ln, i) => ctx.fillText(ln, o.x, o.y + i * lineH));
        }
      }
      if (final) return;
      if (maskPreview) {
        ctx.fillStyle = maskColor;
        ctx.fillRect(maskPreview.x, maskPreview.y, maskPreview.w, maskPreview.h);
        ctx.strokeStyle = "#0284c7";
        ctx.lineWidth = Math.max(2, natSize.w / 400);
        ctx.strokeRect(maskPreview.x, maskPreview.y, maskPreview.w, maskPreview.h);
      }
      if (erasePreview && erasePreview.length) {
        /* معاينة شفافة — بتورّي الجزء اللي هيتشال خالص والمكان هيتعبّى من حواليه */
        ctx.fillStyle = "rgba(14,165,233,0.35)";
        for (const s of erasePreview) {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.d / 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = "#0284c7";
        ctx.lineWidth = Math.max(2, natSize.w / 400);
        const b = ovlBox(
          { id: -1, kind: "mask", x: 0, y: 0, w: 0, h: 0, color: maskColor, stamps: erasePreview },
          ctx
        );
        ctx.setLineDash([Math.max(6, natSize.w / 120), Math.max(6, natSize.w / 120)]);
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        ctx.setLineDash([]);
      }
      const sel = items.find((o) => o.id === selId);
      if (sel) {
        const b = ovlBox(sel, ctx);
        ctx.strokeStyle = "#0284c7";
        ctx.lineWidth = Math.max(2, natSize.w / 350);
        ctx.setLineDash([Math.max(6, natSize.w / 120), Math.max(6, natSize.w / 120)]);
        ctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12);
        ctx.setLineDash([]);
      }
    },
    [ovls, selId, maskPreview, erasePreview, maskColor, natSize, ready]
  );

  useEffect(() => {
    if (!open) return;
    draw();
  }, [open, draw]);

  /* استنى خطوط العربية تخلص تحميل قبل أول رسم — الكتابة على الصورة لازم تطلع صح */
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void document.fonts.ready.then(() => {
      if (alive) draw();
    });
    return () => {
      alive = false;
    };
  }, [open, draw]);

  /* ---------- الكيبورد ---------- */

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (editingRef.current) {
          commitEditing();
          return;
        }
        onClose();
        return;
      }
      const t = e.target as HTMLElement | null;
      const typing =
        !!t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable);
      if (typing) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selId != null) {
        e.preventDefault();
        deleteSelected();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, selId, deleteSelected, undo, onClose, commitEditing]);

  /* ---------- الماوس واللمس ---------- */

  const toNat = (e: { clientX: number; clientY: number }) => {
    const cv = canvasRef.current!;
    const r = cv.getBoundingClientRect();
    const s = r.width / (natSize?.w || 1);
    return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s };
  };

  /** شوط فرشاة المحو: بنحط دواير على طول المسار بين نقطتين عشان الخط يطلع متصل */
  const stampPath = (from: Stamp, to: { x: number; y: number }): Stamp[] => {
    const out: Stamp[] = [];
    const step = Math.max(4, from.d / 3);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    const n = Math.max(1, Math.ceil(dist / step));
    for (let i = 1; i <= n; i += 1) {
      out.push({ x: from.x + (dx * i) / n, y: from.y + (dy * i) / n, d: from.d });
    }
    return out;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!natSize || !ready) return;
    const p = toNat(e);
    /* نقلة على الصورة = خلاص الكلام اللي مكتوب حالًا */
    if (editingRef.current) commitEditing();
    if (tool === "text") {
      startEditing({
        seq: nextSeqRef.current++,
        isNew: true,
        x: p.x,
        y: p.y,
        value: "",
        ...nextTextProps(p),
      });
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* لو البوينتر مش نشط (أحداث صناعية/حالات سريعة) السحب بيشتغل عادي بره الكابتشر */
    }
    if (tool === "erase") {
      const st: Stamp = { x: p.x, y: p.y, d: brushSize };
      dragRef.current = { mode: "erase", startX: p.x, startY: p.y, grabX: 0, grabY: 0 };
      eraseStampsRef.current = [st];
      setErasePreview([st]);
      return;
    }
    if (tool === "mask") {
      dragRef.current = { mode: "mask", startX: p.x, startY: p.y, grabX: 0, grabY: 0 };
      setMaskPreview({ x: p.x, y: p.y, w: 0, h: 0 });
      return;
    }
    /* وضع التحديد: بنقّب من فوق لتحت — آخر تعديل مرسوم هو اللي بيتلمس الأول */
    const ctx = canvasRef.current?.getContext("2d");
    for (let i = ovls.length - 1; i >= 0; i -= 1) {
      const o = ovls[i]!;
      if (o.kind === "mask" && o.heal) continue; /* المحوات الحقيقية مدمجة في البكسلات — مينفعش تتحرك */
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
      /* ref جنب الستايت — عشان pointerup يقرا آخر مستطيل حتى لو الأحداث
       * وصلت ورا بعض بسرعة قبل ما React يرجع يرندر */
      maskPreviewRef.current = pv;
      setMaskPreview(pv);
    } else if (d.mode === "erase") {
      const last = eraseStampsRef.current[eraseStampsRef.current.length - 1];
      if (!last) return;
      const add = stampPath(last, p);
      if (!add.length) return;
      eraseStampsRef.current = [...eraseStampsRef.current, ...add];
      setErasePreview(eraseStampsRef.current);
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
      const stamps = eraseStampsRef.current;
      eraseStampsRef.current = [];
      setErasePreview(null);
      if (stamps.length) {
        pushHist();
        const id = nextIdRef.current;
        nextIdRef.current += 1;
        const b = stamps.reduce(
          (acc, s) => ({
            x0: Math.min(acc.x0, s.x - s.d / 2),
            y0: Math.min(acc.y0, s.y - s.d / 2),
            x1: Math.max(acc.x1, s.x + s.d / 2),
            y1: Math.max(acc.y1, s.y + s.d / 2),
          }),
          { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
        );
        applyOvls([
          ...ovlsRef.current,
          {
            id,
            kind: "mask",
            x: b.x0,
            y: b.y0,
            w: b.x1 - b.x0,
            h: b.y1 - b.y0,
            color: "",
            heal: true,
            stamps,
          },
        ]);
      }
    }
  };

  const switchTool = (t: Tool) => {
    if (editingRef.current) commitEditing();
    setTool(t);
    setSelId(null);
  };

  /* الحفظ: تطبيق كل التعديلات على الصورة الأصلية ببناءها الكامل، وبنفس نوع الملف */
  const save = () => {
    const img = imgRef.current;
    if (!img || !natSize) return;
    commitEditing();
    const out = document.createElement("canvas");
    out.width = natSize.w;
    out.height = natSize.h;
    draw(out, true, ovlsRef.current);
    const mime = /^data:image\/png/i.test(src)
      ? "image/png"
      : /^data:image\/webp/i.test(src)
        ? "image/webp"
        : "image/jpeg";
    onSave(out.toDataURL(mime, 0.95));
  };

  if (!open) return null;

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
      ? "دوس على أي مكان في الصورة واكتب على طول — الكلام بيظهر قدامك وأنت بتكتب، وبياخد خط وحجم الكلمة اللي قبله"
      : tool === "erase"
        ? "حطّ على الحرف أو الكلمة وهي هتتشال خالص من الصورة — والمكان هيتعبّى تلقائيًا من الصورة اللي حواليه، من غير لون أبيض"
        : tool === "mask"
          ? "اسحب على الكلمة اللي عايز تشيلها وهي تتغطى باللون اللي اخترته من الفوق"
          : "دوس على كلمة أو محو عشان تختاره — اسحب تحرّكه، وديبل كليك على كلام يفتحه تاني، وديليت يمسحه";

  const dispW = natSize ? Math.round(natSize.w * fitScale) : 0;
  const dispH = natSize ? Math.round(natSize.h * fitScale) : 0;
  const ratio = natSize && natSize.w ? dispW / natSize.w : 1;

  return (
    <div
      className="fixed inset-0 z-[130] flex flex-col bg-zinc-950/85 backdrop-blur-sm"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="محرر الصورة — عدّل الكلام اللي جوه الصورة"
    >
      {/* شريط الأدوات */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100">
        <span className="ml-1 text-[13px] font-black text-zinc-400">عدّل الصورة:</span>
        <button
          type="button"
          title="اكتب على الصورة مباشرة — دوس واكتب، الكلام بيظهر وأنت بتكتب"
          aria-label="أداة الكتابة على الصورة"
          aria-pressed={tool === "text"}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-extrabold transition ${
            tool === "text" ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
          }`}
          onClick={() => switchTool("text")}
        >
          <Type className="h-4 w-4" strokeWidth={2.5} />
          اكتب
        </button>
        <button
          type="button"
          title="ممحاة بتشيل الحرف أو الكلمة خالص من الصورة — والمكان بيتعبّى من اللي حواليه"
          aria-label="أداة ممحاة تشيل حرف أو كلمة خالص من الصورة"
          aria-pressed={tool === "erase"}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-extrabold transition ${
            tool === "erase" ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
          }`}
          onClick={() => switchTool("erase")}
        >
          <Eraser className="h-4 w-4" strokeWidth={2.5} />
          امسح
        </button>
        <button
          type="button"
          title="غطّي كلمة وتشيلها — اسحب مستطيل عليها"
          aria-label="أداة تغطية كلمة بمستطيل"
          aria-pressed={tool === "mask"}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-extrabold transition ${
            tool === "mask" ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
          }`}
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
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-extrabold transition ${
            tool === "select" ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
          }`}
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
              title="حجم الممحاة — صغيرة للحرف وكبيرة للكلمة"
              className="w-24 accent-sky-500"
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
                title={c === "#ffffff" ? "أبيض — زي ورقة المستند" : c === "#fef9c3" ? "أصفر فاتح — زي قلم التحديد" : c === "#000000" ? "أسود" : "رمادي فاتح"}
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
                activeText.bold ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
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
              className="w-24 accent-sky-500"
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
                activeText.bg ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
              }`}
              onClick={() => applyTextProps({ bg: activeText.bg ? null : "#ffffff" })}
            >
              خلفية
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
            onClose();
          }}
        >
          <X className="h-4 w-4" strokeWidth={2.5} />
          إلغاء
        </button>
        <button
          type="button"
          title="طبّق التعديلات على الصورة نفسها"
          aria-label="حفظ تعديلات الصورة"
          disabled={!ready}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-[12.5px] font-extrabold text-white shadow transition hover:bg-emerald-500 disabled:opacity-50"
          onClick={save}
        >
          <Check className="h-4 w-4" strokeWidth={3} />
          حفظ التعديلات
        </button>
      </div>

      {/* مساحة الصورة — الكانفاس وعنصر الكتابة الحية فوقه في نفس المكان */}
      <div
        ref={wrapRef}
        className="flex flex-1 items-center justify-center overflow-auto p-5"
        onPointerDown={(e) => {
          /* نقلة على الهامش بره الصورة = خلاص الكتابة وإلغاء التحديد.
           * ⚠️ بنشوف target مش editingRef عشان نقلة الكانفاس نفسها بتوصل هنا
           * بعد ما معالج الكانفاس يفتح جلسة الكتابة — فلو قفلناها هنا
           * هتتقفل في نفس اللحظة اللي اتفتحت فيها ومش هتبان أبدًا */
          if (e.target === e.currentTarget) {
            if (editingRef.current) commitEditing();
            setSelId(null);
          }
        }}
      >
        {ready && natSize ? (
          <div className="relative shrink-0" style={{ width: dispW, height: dispH }}>
            <canvas
              ref={canvasRef}
              className="absolute left-0 top-0 touch-none rounded-md bg-white shadow-2xl"
              style={{
                width: dispW,
                height: dispH,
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
                  left: editing.x * ratio,
                  top: editing.y * ratio,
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
        ) : (
          <p className="text-[14px] font-extrabold text-zinc-400">
            {loadFail ? "معرفتش أفتح الصورة دي — جرّب صورة تانية" : "بنجهز الصورة..."}
          </p>
        )}
      </div>

      {/* شريط التلميح — الكتابة بتحصل على الصورة نفسها مش في مربع */}
      <div className="border-t border-zinc-800 bg-zinc-900 px-3 py-2.5">
        {editing ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12.5px] font-extrabold text-sky-300">
              اكتب على الصورة على طول — الكلام بيظهر مكان المؤشر، ولما تخلص دوس Esc أو دوس بره الصورة
            </p>
            <button
              type="button"
              aria-label="خلص تعديل الكلام"
              title="خلص الكلام — تقدر تكمل في أي مكان تاني"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-[12.5px] font-extrabold text-white transition hover:bg-sky-500"
              onClick={commitEditing}
            >
              <Check className="h-4 w-4" strokeWidth={3} />
              تم
            </button>
          </div>
        ) : (
          <p className="text-center text-[12.5px] font-extrabold text-zinc-400">{hint}</p>
        )}
      </div>
    </div>
  );
}
