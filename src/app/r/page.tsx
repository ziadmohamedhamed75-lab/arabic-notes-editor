"use client";

/* ============ صفحة قارئ كود الـ QR — /r ============
 * الكود بيتحول لرابط البرنامج ده، والملخص موجود على طريقين:
 *  1) سحابي (#p=..&u=..) — الطريق الأساسي: الرابط فيه معرف صغير، والصفحة
 *     بتسحب المحتوى كامل من المخزن السحابي عشان تدعم أي حجم ملخص
 *     (نصوص وألوان وصور وجداول) — طلب المستخدم النهائي للـQR.
 *  2) مضغوط (#data=..) — الطريق الاحتياطي القديم: المحتوى المضغوط جوه الرابط.
 * والصفحة بتعرض الملخص بنفس الخط والألوان والتنسيق بالظبط زي المحرر
 * (RTL يمين، جداول، صور، اتجاهات) — وبتشتغل على الموبايل والكمبيوتر
 * + شريط تقدم القراءة أعلى الشاشة زي صفحة الويب بالظبط (طلب المستخدم)
 * + بادج المطور فوق في الأول متلون زي البرنامج ومن غير كلمة via */

import { useEffect, useRef, useState } from "react";
import {
  readQrPayload,
  readShareRef,
  fetchCloudShare,
  type QrPayload,
} from "@/lib/qr-share";
import { isExportSignatureEnabled } from "@/lib/doc-utils";

export default function QrReaderPage() {
  const [payload, setPayload] = useState<QrPayload | null>(null);
  const [err, setErr] = useState<string>("");
  /* شريط تقدم القراءة — بيتملّى مع السكرول زي صفحة الويب بالظبط (طلب المستخدم) */
  const progRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    /* فك قفل اللمس عن body في الصفحة دي بس — globals بيقفل pinch-zoom
     * للبرنامج الرئيسي، وهنا عايزين الزوم بالصوابع يشتغل عادي (طلب المستخدم) */
    const prevTouch = document.body.style.touchAction;
    document.body.style.touchAction = "auto";
    return () => {
      document.body.style.touchAction = prevTouch;
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const ref = readShareRef(window.location.hash);
        if (!ref) {
          setErr("الرابط ناقص — امسح الكود تاني من البرنامج الأساسي وابعتلي الرابط كامل");
          return;
        }
        if (ref.kind === "packed") {
          const data = readQrPayload(ref.data);
          if (!data || !data.h.trim()) {
            setErr("معرفتش نقرا الملخص من الكود — لو الكود قديم امسحه تاني من البرنامج");
            return;
          }
          setPayload(data);
          return;
        }
        /* سحابي — بنجرب محاولتين لو النت ضعيف */
        let data: QrPayload | null = null;
        for (let attempt = 0; attempt < 2 && !data; attempt++) {
          data = await fetchCloudShare(ref.p, ref.u);
          if (!data && attempt === 0) await new Promise((r) => setTimeout(r, 900));
        }
        if (!data || !data.h.trim()) {
          setErr(
            "معرفتش نجيب الملخص من السحابة — اتأكد إن النت شغال وامسح الكود تاني"
          );
          return;
        }
        setPayload(data);
      } catch {
        setErr("حصلت مشكلة في فتح الملخص — امسح الكود تاني");
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  /* تحديث شريط التقدم — برسم إطار واحد من غير أي إعادة رندر (أداء ناعم) */
  useEffect(() => {
    let raf = 0;
    let ticking = false;
    const upd = () => {
      ticking = false;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 4 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      if (progRef.current) progRef.current.style.width = `${(p * 100).toFixed(1)}%`;
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        raf = requestAnimationFrame(upd);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    upd();
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <main className="qr-page">
      {/* شريط تقدم القراءة — أعلى الشاشة خالص بيملى مع السكرول */}
      <div ref={progRef} className="qr-progress" aria-hidden />
      {payload ? (
        <article className="qr-card">
          <header className="qr-card-head">
            {/* بادج المطور — فوق في الأول متلون زي البرنامج بالظبط (طلب المستخدم) */}
            {isExportSignatureEnabled() && (
              <div
                className="qr-brand"
                dir="ltr"
                contentEditable={false}
                style={{ userSelect: "none", WebkitUserSelect: "none" }}
                translate="no"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fde68a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3z" />
                </svg>
                <span className="qb-1">Created by</span>
                <span className="qb-2">Eng. Ziad Hamed</span>
                <span className="qb-sep" aria-hidden />
                <span className="qb-3">DTU - Autotronics</span>
              </div>
            )}
            <h1 className="qr-title">{payload.t || "بدون عنوان"}</h1>
          </header>
          <div
            className="doc-content qr-doc"
            dangerouslySetInnerHTML={{ __html: payload.h }}
          />
        </article>
      ) : err ? (
        <div className="qr-error-card">
          <div className="qr-error-icon" aria-hidden="true">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <circle cx="12" cy="12" r="9.2" />
              <path d="M12 7.6v5.2M12 16.2h.01" />
            </svg>
          </div>
          <p className="qr-error-text">{err}</p>
        </div>
      ) : (
        <div className="qr-loading-card">
          <span className="qr-spinner" aria-hidden="true" />
          جاري الفتح...
        </div>
      )}
    </main>
  );
}
