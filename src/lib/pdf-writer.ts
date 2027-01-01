/* ============================================================
 * محرّك PDF خالص — من غير أي مكتبة (بديل jsPDF في مسارات التنزيل)
 * ------------------------------------------------------------
 * ليه؟ jsPDF بيحط صور الـ JPEG على المين ثريد وبيعيد ضغطها
 * (deflate) صفحة ورا صفحة، وبيجمّع الملف النهائي كله مرة واحدة
 * بشكل متزامن — مع الملفات الكبيرة (متواصل) ده كان بيهدّي
 * البرنامج كله ويهنّجه ويوقّفه خالص.
 * المحرك ده:
 * — بيحط بايتات JPEG الخام جوه الـPDF مباشرة بفلتر /DCTDecode
 *   (الـPDF بيدعم الجيبيج أصلاً — مفيش إعادة ضغطة ولا تأخير)
 * — كل الشغل جمع بايتات رخيص، فيقدر يشتغل جوه Web Worker
 *   من غير ما يلمس الواجهة خالص — والبرنامج يفضل سريع وحي
 * — بيقرا مقاس الصورة من هيدر الـJPEG نفسه (SOF) في ميكروثواني
 * ============================================================ */

/** مقاس صورة JPEG + عدد القنوات (عشان نختار فضاء الألوان الصح) */
export interface JpegDim {
  w: number;
  h: number;
  comp: number;
}

/** قرا مقاس الـJPEG من الهيدر — بيمشي على الماركرات لحد SOF
 * (بيشتغل مع baseline وprogressive) — مفيش فك ترميز كامل ولا كانفاس */
export function parseJpegSize(b: Uint8Array): JpegDim | null {
  if (b.length < 12 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i += 1;
      continue;
    }
    // ممكن يكون فيه حشوة 0xFF قبل الماركر الحقيقي
    let m = b[i + 1]!;
    if (m === 0xff) {
      i += 1;
      continue;
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd9)) {
      i += 2;
      continue;
    }
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const h = (b[i + 5]! << 8) | b[i + 6]!;
      const w = (b[i + 7]! << 8) | b[i + 8]!;
      return { w, h, comp: b[i + 9]! };
    }
    i += 2 + len;
  }
  return null;
}

/* ============ تنسيق أرقام صغيرة نضيفة للـPDF ============ */
function fmt(n: number): string {
  const r = Math.round(n * 10000) / 10000;
  return Object.is(r, -0) ? "0" : String(r);
}

interface ImgRec {
  obj: number;
  dim: JpegDim;
  bytes: ArrayBuffer;
}

interface OpenPage {
  wPt: number;
  hPt: number;
  content: string[];
  imgs: ImgRec[];
}

/** مجمّع ملف PDF — بايتات بس، مفيش DOM ولا مكتبات:
 * يشتغل في المين ثريد وفي الـWorker بنفس السهولة.
 * الاستخدام: beginPage → addImage ... → finish
 * (آخر صفحة لو لسه مفتوحة بتتقفل لوحدها في finish) */
export class PdfBytesBuilder {
  private parts: (Uint8Array | ArrayBuffer)[] = [];
  private len = 0;
  private nextObj = 3; // 1 = Catalog، 2 = Pages — بيتكتبوا في الآخر
  private offsets: number[] = []; // إزاحة كل أوبجكت (index = رقم الأوبجكت − 1)
  private kids: number[] = []; // أرقام أوبجكتات الصفحات
  private open: OpenPage | null = null;
  private closed = 0;

  constructor() {
    this.pushStr("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
  }

  get pageCount(): number {
    return this.closed + (this.open ? 1 : 0);
  }

  private pushStr(s: string): void {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i += 1) b[i] = s.charCodeAt(i) & 0xff;
    this.parts.push(b);
    this.len += b.length;
  }

  private pushBytes(b: ArrayBuffer): void {
    this.parts.push(b);
    this.len += b.byteLength;
  }

  private startObj(): number {
    const obj = this.nextObj;
    this.nextObj += 1;
    this.offsets[obj - 1] = this.len;
    this.pushStr(`${obj} 0 obj\n`);
    return obj;
  }

  /** فتح صفحة جديدة بمقاس بالنقاط (pt) */
  beginPage(wPt: number, hPt: number): void {
    this.closePage();
    this.open = {
      wPt: Math.max(1, wPt),
      hPt: Math.max(1, hPt),
      content: [],
      imgs: [],
    };
  }

  /** إضافة صورة JPEG للصفحة المفتوحة — الإحداثيات من فوق (yTop).
   * المقاس لو متبعتش بيتحسب من هيدر الـJPEG لوحده. */
  addImage(
    jpeg: ArrayBuffer,
    xPt: number,
    yTopPt: number,
    wPt: number,
    hPt: number,
    dimOverride?: JpegDim
  ): void {
    const p = this.open;
    if (!p) throw new Error("pdf-writer: addImage without beginPage");
    const dim =
      dimOverride ??
      parseJpegSize(new Uint8Array(jpeg)) ?? { w: 1300, h: 1840, comp: 3 };
    const rec: ImgRec = { obj: this.nextObj, dim, bytes: jpeg };
    this.nextObj += 1;
    p.imgs.push(rec);
    const yPdf = p.hPt - yTopPt - hPt;
    p.content.push(
      `q\n${fmt(wPt)} 0 0 ${fmt(hPt)} ${fmt(xPt)} ${fmt(yPdf)} cm\n/Im${p.imgs.length - 1} Do\nQ\n`
    );
  }

  /** قفل الصفحة الحالية وكتابة أوبجكتاتها (صور + محتوى + صفحة) */
  private closePage(): void {
    const p = this.open;
    if (!p) return;
    this.open = null;

    // المحتوى: تعليمات رسم الصور
    const contentObj = this.startObj();
    const contentStr = p.content.join("");
    this.pushStr(`<< /Length ${contentStr.length} >>\nstream\n`);
    this.pushStr(contentStr);
    this.pushStr("\nendstream\nendobj\n");

    // أوبجكت الصفحة
    const pageObj = this.startObj();
    const xobjs = p.imgs
      .map((im, i) => `/Im${i} ${im.obj} 0 R`)
      .join(" ");
    this.pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(p.wPt)} ${fmt(p.hPt)}] ` +
        `/Resources << /ProcSet [/PDF /ImageC] /XObject << ${xobjs} >> >> ` +
        `/Contents ${contentObj} 0 R >>\nendobj\n`
    );
    this.kids.push(pageObj);

    // بايتات الصور نفسها — زي ما هي بدون أي إعادة ضغط
    for (const im of p.imgs) {
      this.offsets[im.obj - 1] = this.len;
      this.pushStr(`${im.obj} 0 obj\n`);
      const cs =
        im.dim.comp === 1
          ? "DeviceGray"
          : im.dim.comp === 4
            ? "DeviceCMYK"
            : "DeviceRGB";
      this.pushStr(
        `<< /Type /XObject /Subtype /Image /Width ${im.dim.w} /Height ${im.dim.h} ` +
          `/ColorSpace /${cs} /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.byteLength} >>\n` +
          "stream\n"
      );
      this.pushBytes(im.bytes);
      this.pushStr("\nendstream\nendobj\n");
    }
    this.closed += 1;
  }

  /** تجميع الملف النهائي — بيرجع الأجزاء جاهزة لـ Blob مباشرة
   * (بدون نسخة موحدة عملاقة في الذاكرة) */
  finish(): { parts: (Uint8Array | ArrayBuffer)[]; total: number } {
    this.closePage();

    // 1) الفهرس (Catalog)
    this.offsets[0] = this.len;
    this.pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    // 2) شجرة الصفحات
    this.offsets[1] = this.len;
    const kids = this.kids.map((k) => `${k} 0 R`).join(" ");
    this.pushStr(
      `2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${this.kids.length} >>\nendobj\n`
    );

    // 3) جدول xref
    const startxref = this.len;
    const count = this.nextObj - 1;
    let xref = `xref\n0 ${count + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= count; i += 1) {
      const off = this.offsets[i - 1] ?? 0;
      xref += `${String(off).padStart(10, "0")} 00000 n \n`;
    }
    this.pushStr(xref);
    this.pushStr(
      `trailer\n<< /Size ${count + 1} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`
    );
    return { parts: this.parts, total: this.len };
  }
}
