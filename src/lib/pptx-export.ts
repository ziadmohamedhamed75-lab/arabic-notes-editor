/* ============ تصدير PowerPoint (.pptx) — كل صفحة شريحة كاملة ============
 * الطريقة القديمة كانت بتكتب الشرائح نص — وكانت بتفشل في الحالات الحقيقية:
 * • المعادلات (KaTeX) بتطلع كود خام مكسور ({s }txet\3t_f = بدل المعادلة!)
 * • الإنجليزي جوه فقرة عربي بيتقلب حروفه (bidi) فالكلام يبقى مش مفهوم
 * • الكلام الطويل بيعدي حدود الشريحة بيطلع مقصوص في البرنامج
 * • أول شريحة بتطلع حروف مشوهة خالص
 * الطريقة دلوقتي (زي الـPDF بالظبط): بنقسّم المستند صفحات بنفس محرك
 * التقسيم، ونصوّر كل صفحة لقطة JPEG عالية الدقة، وكل صفحة بتاخد شريحة
 * لوحدها بتملاها من حيط لحيت — فالمعادلات والخطوط والألوان والاتجاهات
 * بتطلع زي المحرر بالمللي، ومفيش أي نص مكسور خالص. */

import pptxgen from "pptxgenjs";
import { buildPdfPages, snapshotPagesToJpegs, type PptxPageShot } from "./paginate";
import { safeFileBase } from "./docx-export";

export interface PptxExportOptions {
  title?: string;
  showHeader?: boolean;
  now?: Date;
  /** عرض الورقة اللي التقسيم بيتقاس عليه — زي عرض المحرر الحالي */
  paperW?: number;
  /** تقدّم التصوير — للإشعار الحي في الواجهة */
  onProgress?: (done: number, total: number) => void;
}

/** بناء ملف الـ pptx من لقطات الصفحات: الشريحة بتتظبط على وسيط نسب
 * الصفحات فالصفحة بتملأ الشريحة من حيط لحيت، والصفحات الشاذة بتتركب
 * جوه الشريحة بتناسق (fit) من غير تشويه */
async function buildPptxFromShots(
  shots: PptxPageShot[],
  title: string
): Promise<Blob> {
  const pptx = new pptxgen();
  pptx.rtlMode = true;
  pptx.author = "محرر المستندات";

  /* نسبة الصفحات (طول/عرض): الوسيط عشان الشريحة تناسب أغلب الصفحات */
  const aspects = shots
    .map((s) => s.hPx / Math.max(1, s.wPx))
    .sort((a, b) => a - b);
  const med = aspects[Math.floor(aspects.length / 2)] ?? 1.414;
  const W = 13.333; /* عرض ثابت كبير — دقة أعلى للصفحة على الشاشة */
  const H = Math.max(2, Math.min(56, W * med)); /* حد PowerPoint الأقصى 56 إنش */
  pptx.defineLayout({ name: "PAGE", width: W, height: H });
  pptx.layout = "PAGE";

  for (const s of shots) {
    const slide = pptx.addSlide();
    slide.background = { color: "FFFFFF" };
    const wIn = Math.max(0.2, s.wPx / 96);
    const hIn = Math.max(0.2, s.hPx / 96);
    const k = Math.min(W / wIn, H / hIn);
    const w = wIn * k;
    const h = hIn * k;
    slide.addImage({
      data: `image/jpeg;base64,${await blobToBase64(s.jpeg)}`,
      x: (W - w) / 2,
      y: (H - h) / 2,
      w,
      h,
    });
  }

  void title;
  /* الكتابة الأساسية Blob — ولو المتصفح رفض (ذاكرة أو دعم) بنرجّع
   * ArrayBuffer ونعمل منه Blob بإيدينا، فالتنزيل ميبهظش أبدًا */
  try {
    return (await pptx.write({ outputType: "blob" })) as Blob;
  } catch {
    const buf = (await pptx.write({ outputType: "arraybuffer" })) as ArrayBuffer;
    return new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    });
  }
}

/** Blob → base64 (من غير البادئة data:) على دفعات عشان السلاسل العملاقة */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result ?? "");
      const b64 = s.slice(s.indexOf(",") + 1);
      if (b64) resolve(b64);
      else reject(new Error("اللقطة معرفتش تتحول base64"));
    };
    r.onerror = () => reject(new Error("اللقطة معرفتش تتقري"));
    r.readAsDataURL(blob);
  });
}

/** التصدير نفسه — بياخد عنصر محتوى المستند ويرجّع Blob جاهز للتنزيل */
export async function exportPptx(
  contentEl: HTMLElement,
  opts: PptxExportOptions = {}
): Promise<{ blob: Blob; fileName: string }> {
  const now = opts.now ?? new Date();
  const title = (opts.title ?? "").trim();

  /* تقسيم المستند صفحات بنفس محرك الـPDF — مربع العنوان والتاريخ بيتحط
   * في أول صفحة زي المحرر بالظبط لما يكون ظاهر */
  const b = buildPdfPages({
    contentEl,
    title,
    now,
    paperW: opts.paperW,
    showHeader: opts.showHeader !== false,
  });

  const shots: PptxPageShot[] = [];
  await snapshotPagesToJpegs(b.pages, (s) => shots.push(s), opts.onProgress);
  if (shots.length === 0) {
    throw new Error("معرفتش أصوّر صفحات المستند عشان الشرائح");
  }

  const blob = await buildPptxFromShots(shots, title);
  return { blob, fileName: `${safeFileBase(title)}.pptx` };
}
