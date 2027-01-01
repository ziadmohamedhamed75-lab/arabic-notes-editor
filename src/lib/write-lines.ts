/* ============ طبقة النص الحقيقية من الملف ============
 * بنحوّل ناتج /api/pdf-text-layer (سطور PDF بحجمها ولونها وخطها ومكانها)
 * لسطور جاهزة للعرض كنص DOM قابل للتحرير داخل وضع «الكتابة في الملف نفسه»:
 * • كل سطر عنصر مستقل مكانه بالمللي — فمفيش إعادة تدفق ولا حاجة بتقعد
 *   في غير مكانها، والكتابة الجديدة بتنمو من نفس نقطة البداية.
 * • الحجم بيخزن كنسبة من عرض الصفحة (زي باقي المحرر) فالشكل ثابت مهما
 *   كانت دقة الصورة أو مقاس الشاشة.
 * • اسم الخط بيتحوّل لمجموعة خطوط CSS قريبة من خط الملف الأصلي. */

export interface FileWriteRun {
  t: string;
  /** حجم الخط كنسبة من عرض الصفحة (0.022 ≈ نص عادي) */
  sizePct: number;
  color: string;
  bold: boolean;
  italic: boolean;
  font: string;
}

export interface FileWriteLine {
  id: string;
  rtl: boolean;
  /** rtl: بعد نهاية السطر (يمين) عن حرف الصفحة — ltr: بداية السطر من الشمال */
  anchorPct: number;
  /** أعلى السطر كنسبة من ارتفاع الصفحة */
  yPct: number;
  /** ارتفاع السطر كنسبة من عرض الصفحة (للـ line-height) */
  lhPct: number;
  runs: FileWriteRun[];
  /** سطر المستخدم الجديد (بيلف بنص طويل بدل ما يقص) */
  isNew?: boolean;
}

export interface PdfLayerLine {
  x0: number;
  x1: number;
  ytop: number;
  ybot: number;
  rtl: boolean;
  runs: {
    t: string;
    size: number;
    color: string;
    bold: boolean;
    italic: boolean;
    font: string;
    asc: number;
    desc: number;
    oy: number;
  }[];
}

export interface PdfLayerPage {
  w: number;
  h: number;
  bg: string;
  lines: PdfLayerLine[];
}

export interface PdfLayerDoc {
  pages: PdfLayerPage[];
}

const AR_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** اسم خط الـPDF ← عيلة خطوط CSS قريبة منه (metric-compatible الأول) */
export function cssFontStack(pdfFont: string): string {
  const f = (pdfFont || "").toLowerCase();
  const base = pdfFont.split(/[+,]/).pop() || pdfFont;
  if (f.includes("times")) return `'Times New Roman', 'Liberation Serif', serif`;
  if (f.includes("georgia")) return `Georgia, 'Times New Roman', serif`;
  if (f.includes("cambria")) return `Cambria, Caladea, 'Times New Roman', serif`;
  if (f.includes("garamond")) return `Garamond, 'Times New Roman', serif`;
  if (f.includes("arial") || f.includes("helvetica"))
    return `Arial, 'Liberation Sans', sans-serif`;
  if (f.includes("calibri") || f.includes("carlito"))
    return `Calibri, Carlito, 'Segoe UI', sans-serif`;
  if (f.includes("candara")) return `Candara, Calibri, sans-serif`;
  if (f.includes("tahoma")) return `Tahoma, 'Segoe UI', sans-serif`;
  if (f.includes("verdana")) return `Verdana, Tahoma, sans-serif`;
  if (f.includes("amiri")) return `Amiri, 'Noto Naskh Arabic', serif`;
  if (f.includes("scheherazade")) return `'Scheherazade New', 'Noto Naskh Arabic', serif`;
  if (f.includes("noto")) return `'Noto Naskh Arabic', 'Noto Sans Arabic', sans-serif`;
  if (
    f.includes("arabic") ||
    f.includes("naskh") ||
    AR_RE.test(base)
  )
    return `'Traditional Arabic', 'Simplified Arabic', 'Noto Naskh Arabic', serif`;
  if (f.includes("courier") || f.includes("mono"))
    return `'Courier New', 'Liberation Mono', monospace`;
  if (f.includes("cairo")) return `Cairo, 'Segoe UI', sans-serif`;
  return `'${base.replace(/["']/g, "").trim() || "Segoe UI"}', Tahoma, sans-serif`;
}

/** صفحة من ناتج الـAPI ← سطور وضع الكتابة (بالنِسَب) */
export function pdfLayerToWriteLines(pg: PdfLayerPage): FileWriteLine[] {
  const W = pg.w > 0 ? pg.w : 595;
  const H = pg.h > 0 ? pg.h : 842;
  const out: FileWriteLine[] = [];
  for (const l of pg.lines) {
    const runs = l.runs.filter((r) => r.t.length > 0);
    if (!runs.length) continue;
    const fruns: FileWriteRun[] = runs.map((r) => ({
      t: r.t,
      sizePct: r.size / W,
      color: r.color || "#1a1a1a",
      bold: !!r.bold,
      italic: !!r.italic,
      font: cssFontStack(r.font),
    }));
    const big = runs.reduce((a, b) => (Math.abs(b.size) > Math.abs(a.size) ? b : a));
    const lhPts = Math.max(
      2,
      (Math.abs(big.asc || 0.8) + Math.abs(big.desc || 0.2)) * big.size
    );
    out.push({
      id: `fl-${out.length}-${Math.random().toString(36).slice(2, 7)}`,
      rtl: !!l.rtl,
      anchorPct: l.rtl ? ((W - l.x1) / W) * 100 : (l.x0 / W) * 100,
      yPct: (l.ytop / H) * 100,
      lhPct: lhPts / W,
      runs: fruns,
    });
  }
  return out;
}

/** طلب طبقة النص من السيرفر — لو فشل بيرجّع null والمحرر يكمّل عادي */
export async function fetchPdfTextLayer(
  file: File,
  password?: string
): Promise<PdfLayerDoc | null> {
  try {
    const buf = await file.arrayBuffer();
    const res = await fetch("/api/pdf-text-layer", {
      method: "POST",
      headers: {
        "content-type": "application/pdf",
        ...(password ? { "x-pdf-password": password } : {}),
      },
      body: buf,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as PdfLayerDoc;
    if (!data || !Array.isArray(data.pages)) return null;
    return data;
  } catch {
    return null;
  }
}
