"use client";

/* ============================================================
 * واجهة المين ثريد لمحرك تصنيع الـPDF في الـWorker
 * ------------------------------------------------------------
 * — كل الصفحات/الصور بتتبعت للـWorker فورًا (والذاكرة بتنتقل
 *   بره المين ثريد بـ transferables — فالبرنامج يفضل خفيف وسريع)
 * — لو الـWorker مش متاح (متصفح قديم مثلًا) بنشتغل بنفس المحرك
 *   محليًا — لسه أسرع بكتير من jsPDF لأن مفيش إعادة ضغط صور
 * — آخر خطوة: الملف النهائي بيرجع Blob ويتنزل فورًا
 * ============================================================ */

import { PdfBytesBuilder, type JpegDim } from "./pdf-writer";

interface WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: unknown) => void) | null;
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
  terminate: () => void;
}

export interface PdfAddImageSpec {
  jpeg: ArrayBuffer;
  /** إحداثيات بالنقاط (pt) — yTop من فوق الصفحة */
  xPt: number;
  yTopPt: number;
  wPt: number;
  hPt: number;
  /** مقاس الصورة لو معروف مسبقًا (وإلا بيتقرا من هيدر الـJPEG) */
  dim?: JpegDim;
}

/** شغلة PDF واحدة — عاملها: beginPage → addImage ... → finishAndDownload
 * (كل الشغل التقيل بيحصل في الـWorker، والمين ثريد بيفضل فاضي للواجهة) */
export class PdfDownloadJob {
  private worker: WorkerLike | null = null;
  private local: PdfBytesBuilder | null = null;
  private finished = false;
  private ready: Promise<boolean>;

  private constructor(ready: Promise<boolean>, pending: WorkerLike | null) {
    this.ready = ready.then((ok) => {
      if (ok && pending) {
        this.worker = pending;
      } else {
        if (pending) pending.terminate();
        this.worker = null;
        if (!this.local) this.local = new PdfBytesBuilder();
      }
      return ok;
    });
  }

  /** بيعمل Worker وبيستنى إشارة الجاهزية — لو فشل بيرجع job يشتغل محلي */
  static async create(): Promise<PdfDownloadJob> {
    const { ok, worker } = await PdfDownloadJob.boot();
    return new PdfDownloadJob(Promise.resolve(ok), worker);
  }

  private static async boot(): Promise<{
    ok: boolean;
    worker: WorkerLike | null;
  }> {
    try {
      if (typeof Worker === "undefined") return { ok: false, worker: null };
      const w = new Worker(
        new URL("./pdf-build.worker.ts", import.meta.url),
        { type: "module" }
      ) as unknown as WorkerLike;
      const ok = await new Promise<boolean>((res) => {
        const t = setTimeout(() => res(false), 4000);
        w.onmessage = (e: MessageEvent) => {
          if ((e.data as { type?: string } | null)?.type === "ready") {
            clearTimeout(t);
            res(true);
          }
        };
        w.onerror = () => {
          clearTimeout(t);
          res(false);
        };
      });
      if (!ok) {
        w.terminate();
        return { ok: false, worker: null };
      }
      return { ok: true, worker: w };
    } catch {
      return { ok: false, worker: null };
    }
  }

  private async useWorker(): Promise<boolean> {
    await this.ready;
    return !!this.worker;
  }

  /** فتح صفحة جديدة (بالنقاط pt) */
  async beginPage(wPt: number, hPt: number): Promise<void> {
    if (await this.useWorker()) {
      this.worker!.postMessage({ type: "beginPage", wPt, hPt });
    } else {
      this.local!.beginPage(wPt, hPt);
    }
  }

  /** إضافة صورة JPEG — البايتات بتنتقل للـWorker (transfer) فالذاكرة تفضل خفيفة */
  async addImage(spec: PdfAddImageSpec): Promise<void> {
    if (await this.useWorker()) {
      this.worker!.postMessage(
        {
          type: "addImage",
          jpeg: spec.jpeg,
          xPt: spec.xPt,
          yTopPt: spec.yTopPt,
          wPt: spec.wPt,
          hPt: spec.hPt,
        },
        [spec.jpeg]
      );
    } else {
      this.local!.addImage(
        spec.jpeg,
        spec.xPt,
        spec.yTopPt,
        spec.wPt,
        spec.hPt,
        spec.dim
      );
    }
  }

  /** صورة تغطي الصفحة كلها — الاختصار المستخدم في التنزيل العادي والمجمّع */
  async addPage(spec: PdfAddImageSpec): Promise<void> {
    await this.beginPage(spec.wPt, spec.hPt);
    await this.addImage({
      jpeg: spec.jpeg,
      xPt: 0,
      yTopPt: 0,
      wPt: spec.wPt,
      hPt: spec.hPt,
      dim: spec.dim,
    });
  }

  /** تجميع الملف النهائي في الـWorker وتنزيله على طول — بيرجع عدد الصفحات */
  async finishAndDownload(name: string): Promise<number> {
    await this.useWorker();
    if (this.finished) return 0;
    this.finished = true;
    if (this.worker) {
      const w = this.worker;
      const res = await new Promise<{ blob: Blob; pages: number }>(
        (resolve, reject) => {
          w.onmessage = (e: MessageEvent) => {
            const d = e.data as
              | { type?: string; blob?: Blob; pages?: number }
              | null;
            if (d?.type === "done" && d.blob) {
              resolve({ blob: d.blob, pages: d.pages ?? 0 });
            }
          };
          w.onerror = () =>
            reject(new Error("pdf worker failed while finishing"));
          w.postMessage({ type: "finish" });
        }
      );
      w.terminate();
      this.worker = null;
      triggerDownload(res.blob, name);
      return res.pages;
    }
    // الوضع المحلي الاحتياطي — نفس المحرك بدون Worker
    const b = this.local ?? (this.local = new PdfBytesBuilder());
    const { parts } = b.finish();
    const blob = new Blob(parts as BlobPart[], { type: "application/pdf" });
    const pages = b.pageCount;
    triggerDownload(blob, name);
    return pages;
  }
}

/** تنزيل الملف على الجهاز — لينك مؤقت بيتعمل ويمسح بعد الكليك */
function triggerDownload(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
