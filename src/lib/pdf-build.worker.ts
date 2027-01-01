/* ============================================================
 * Web Worker تصنيع ملفات الـPDF
 * ------------------------------------------------------------
 * ده سر إن البرنامج ما بيهنجش أبدًا أثناء التنزيل:
 * تجميع الملف وكتابة البايتات كله بيحصل هنا بره الخيط الرئيسي،
 * فالمستخدم يقدر يكتب ويعمل أي حاجة عادي طول التنزيل،
 * وآخر ملف جاهز بيرجع Blob واحد للمين ثريد ينزل على طول.
 * ============================================================ */

import { PdfBytesBuilder } from "./pdf-writer";

/* أنواع مختصرة لبيئة الـWorker — من غير ما نلمس إعدادات tsconfig */
interface WorkerCtx {
  onmessage: ((e: MessageEvent) => void) | null;
  postMessage: (msg: unknown) => void;
}
const ctx = self as unknown as WorkerCtx;

const builder = new PdfBytesBuilder();

interface AddImageMsg {
  type: "addImage";
  jpeg: ArrayBuffer;
  xPt: number;
  yTopPt: number;
  wPt: number;
  hPt: number;
}

ctx.onmessage = (e: MessageEvent) => {
  const msg = e.data as
    | { type: "beginPage"; wPt: number; hPt: number }
    | AddImageMsg
    | { type: "finish" };
  if (msg.type === "beginPage") {
    builder.beginPage(msg.wPt, msg.hPt);
  } else if (msg.type === "addImage") {
    builder.addImage(msg.jpeg, msg.xPt, msg.yTopPt, msg.wPt, msg.hPt);
  } else if (msg.type === "finish") {
    const { parts, total } = builder.finish();
    const blob = new Blob(parts as BlobPart[], { type: "application/pdf" });
    ctx.postMessage({ type: "done", blob, pages: builder.pageCount, total });
  }
};

/* إشارة جاهزية — الكلينت بيستناها قبل ما يبعت أول صفحة */
ctx.postMessage({ type: "ready" });
