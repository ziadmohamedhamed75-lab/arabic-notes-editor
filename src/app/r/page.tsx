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
 * + بادج المطور فوق في الأول متلون زي البرنامج ومن غير كلمة via
 * + شريط أدوات علوي عائم بسيط (طلب المستخدم):
 *   - وضع ليلي/نهاري وبيتحفظ في المتصفح
 *   - تكبير وتصغير الخط (A- / A+) وبيتحفظ
 *   - زرار لمبة «إبقاء الشاشة مضاءة» — Screen Wake Lock API:
 *     • بيتفعل تلقائيًا أول ما الصفحة تفتح وبعد الرجوع للتاب (visibilitychange)
 *     • لون الزرار بيتبدل وهو شغال + إشعار بسيط
 *     • كله جوه try/catch — لو المتصفح مش بيدعم الميزة مفيش أي خطأ في الصفحة
 * + شريط أزرار سريع تحت التوقيع مباشرة (طلب المستخدم):
 *   • «تحميل PDF» — بيطبع الصفحة من المتصفح (حفظ كـ PDF منسق بضغطة)
 *   • «مشاركة» — Web Share API وبديل نسخ الرابط
 *   • «حفظ في التطبيق» — بيسجل نسخة في «مستنداتي» بنفس نظام حفظ المحرر
 *     وبيفتح البرنامج الرئيسي عليها فورًا (?doc=) عشان القارئ يعدلها */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  readQrPayload,
  readShareRef,
  fetchCloudShare,
  type QrPayload,
} from "@/lib/qr-share";
import { isExportSignatureEnabled, saveDoc, newId } from "@/lib/doc-utils";

/* شكل Sentinel بتاع Wake Lock — مش معرف في types المتصفح القديمة فبنكتبه إحنا */
type WakeSentinel = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, fn: () => void) => void;
};

export default function QrReaderPage() {
  const [payload, setPayload] = useState<QrPayload | null>(null);
  const [err, setErr] = useState<string>("");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [font, setFont] = useState(19);
  const [wakeOn, setWakeOn] = useState(false);
  const [toast, setToast] = useState("");
  const [savedDone, setSavedDone] = useState(false);
  /* شريط تقدم القراءة — بيتملّى مع السكرول زي صفحة الويب بالظبط (طلب المستخدم) */
  const progRef = useRef<HTMLDivElement>(null);
  const wakeRef = useRef<WakeSentinel | null>(null);
  /* المطلوب: إبقاء الشاشة مضاءة — بتتحكم في إعادة التفعيل التلقائي (طلب المستخدم) */
  const wakeWantRef = useRef(true);
  const toastTimer = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2400);
  }, []);

  /* استعادة التفضيلات المحفوظة — نفس مفاتيح صفحة الويب المنزلة عشان يتسقوا */
  useEffect(() => {
    try {
      const t = localStorage.getItem("zr-reader-theme");
      if (t === "dark" || t === "light") setTheme(t);
      else if (
        window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches
      )
        setTheme("dark");
    } catch {
      /* تجاهل — الوضع الافتراضي نهاري */
    }
    try {
      const f = parseInt(localStorage.getItem("zr-reader-font") || "", 10);
      if (!isNaN(f) && f >= 10 && f <= 80) setFont(f);
    } catch {
      /* تجاهل — الحجم الافتراضي */
    }
  }, []);

  useEffect(() => {
    /* فك قفل اللمس عن body في الصفحة دي بس — globals بيقفل pinch-zoom
     * للبرنامج الرئيسي، وهنا عايزين الزوم بالصوابع يشتغل عادي (طلب المستخدم) */
    const prevTouch = document.body.style.touchAction;
    document.body.style.touchAction = "auto";
    return () => {
      document.body.style.touchAction = prevTouch;
    };
  }, []);

  /* ====== Screen Wake Lock — إبقاء الشاشة مضاءة (طلب المستخدم) ====== */
  const requestWake = useCallback(async (): Promise<boolean> => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<WakeSentinel> };
      };
      if (!nav.wakeLock) return false;
      const sentinel = await nav.wakeLock.request("screen");
      wakeRef.current = sentinel;
      setWakeOn(true);
      const onRelease = () => {
        wakeRef.current = null;
        setWakeOn(false);
      };
      if (typeof sentinel.addEventListener === "function") {
        sentinel.addEventListener("release", onRelease);
      } else if (sentinel.released) {
        onRelease();
      }
      return true;
    } catch {
      /* المتصفح رفض أو مش بيدعم — من غير أي خطأ في الصفحة (طلب المستخدم) */
      setWakeOn(false);
      return false;
    }
  }, []);

  const releaseWake = useCallback(async () => {
    try {
      await wakeRef.current?.release();
    } catch {
      /* تجاهل — الشاشة هتقفل لوحدها عادي */
    }
    wakeRef.current = null;
    setWakeOn(false);
  }, []);

  /* تفعيل تلقائي أول ما الصفحة تفتح + أول لمسة لو المتصفح منع التلقائي
   * + إعادة التفعيل تلقائيًا لو القارئ خرج من التاب ورجع (طلب المستخدم) */
  useEffect(() => {
    wakeWantRef.current = true;
    void requestWake();
    const onTouch = () => {
      if (wakeWantRef.current && !wakeRef.current) void requestWake();
    };
    window.addEventListener("pointerdown", onTouch, { passive: true });
    const onVis = () => {
      if (
        document.visibilityState === "visible" &&
        wakeWantRef.current &&
        !wakeRef.current
      ) {
        void requestWake();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pointerdown", onTouch);
      document.removeEventListener("visibilitychange", onVis);
      wakeWantRef.current = false;
      void releaseWake();
    };
  }, [requestWake, releaseWake]);

  const toggleWake = () => {
    if (wakeOn) {
      wakeWantRef.current = false;
      void releaseWake().then(() => {
        showToast("اتطفاى إبقاء الشاشة — بتوفر بطارية");
      });
    } else {
      wakeWantRef.current = true;
      void requestWake().then((ok) => {
        showToast(
          ok
            ? "تم تفعيل وضع إبقاء الشاشة مضاءة"
            : "المتصفح ده مش بيدعم الميزة دي — جرب متصفح تاني"
        );
      });
    }
  };

  /* ====== الوضع الليلي/النهاري — بيتحفظ في المتصفح ====== */
  const toggleTheme = () => {
    setTheme((t) => {
      const next = t === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("zr-reader-theme", next);
      } catch {
        /* تجاهل */
      }
      return next;
    });
  };

  /* ====== تكبير وتصغير الخط — بيتحفظ في المتصفح ====== */
  const changeFont = (delta: number) => {
    setFont((f) => {
      const n = Math.min(80, Math.max(10, f + delta));
      try {
        localStorage.setItem("zr-reader-font", String(n));
      } catch {
        /* تجاهل */
      }
      return n;
    });
  };

  /* ====== تحميل PDF — بيطبع الصفحة من المتصفح (حفظ كـ PDF منسق بضغطة) ====== */
  const downloadPdf = () => {
    try {
      window.print();
    } catch {
      /* تجاهل — بعض المتصفحات القديمة */
    }
  };

  /* ====== مشاركة — Web Share API ولو مش متاح بننسخ الرابط (طلب المستخدم) ====== */
  const shareDoc = async () => {
    const url = window.location.href;
    const title = payload?.t || "ملخص من «Notes»";
    try {
      if (navigator.share) {
        await navigator.share({ title, text: `${title}`, url });
        return;
      }
      throw new Error("no-share");
    } catch (e) {
      /* المستخدم لغى أو API مش متاح — بننسخ الرابط بدل ما تحصل مشكلة */
      try {
        await navigator.clipboard.writeText(url);
        showToast("اتنسخ الرابط — ابعته لأي حد على واتساب أو أي حتة ✅");
      } catch {
        showToast("مشاركة مش متاحة في المتصفح ده");
      }
    }
  };

  /* ====== حفظ في التطبيق — نسخة في «مستنداتي» + فتح المحرر عليها (طلب المستخدم) ====== */
  const saveToApp = () => {
    if (!payload || savedDone) return;
    try {
      const id = newId();
      saveDoc({
        id,
        title: payload.t || "بدون عنوان",
        html: payload.h,
        updatedAt: Date.now(),
        createdAt: Date.now(),
      });
      setSavedDone(true);
      showToast("اتحفظت في «مستنداتي» — بنفتحلك البرنامج عليها...");
      setTimeout(() => {
        window.location.href = `/?doc=${encodeURIComponent(id)}`;
      }, 800);
    } catch {
      showToast("معرفتش أحفظ — المتصفح مبلغي عن مساحة");
    }
  };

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
    <main className="qr-page" data-qr-theme={theme}>
      {/* شريط تقدم القراءة — أعلى الشاشة خالص بيملى مع السكرول */}
      <div ref={progRef} className="qr-progress" aria-hidden />

      {/* شريط الأدوات العلوي العائم — بسيط وأنيق بنفس هوية البرنامج (طلب المستخدم) */}
      <div className="qr-toolbar" dir="rtl">
        <span className="qr-tb-label" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12h3M19 12h3M5.5 5.5l2 2M16.5 16.5l2 2M5.5 18.5l2-2M16.5 7.5l2-2" /><circle cx="12" cy="12" r="3.6" /></svg>
          أدوات القراءة
        </span>
        <div className="qr-tb-actions">
          {/* زرار اللمبة — إبقاء الشاشة مضاءة (Screen Wake Lock API) */}
          <button
            type="button"
            className={wakeOn ? "qr-tb-btn qr-wake-on" : "qr-tb-btn"}
            onClick={toggleWake}
            aria-pressed={wakeOn}
            title={wakeOn ? "الشاشة مش هتقفل — دوس تطفيه وتوفر بطارية" : "إبقاء الشاشة مضاءة أثناء القراءة — بيتفعل لوحده أول ما تفتح"}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill={wakeOn ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.4 10.9c.7.6 1.4 1.6 1.4 2.6v.5h4v-.5c0-1 .7-2 1.4-2.6A6 6 0 0 0 12 3z" />
            </svg>
            {wakeOn ? "الشاشة مضاءة" : "إبقاء الشاشة"}
          </button>
          {/* الوضع الليلي/النهاري */}
          <button
            type="button"
            className="qr-tb-btn"
            onClick={toggleTheme}
            title="حوّل بين الوضع الليلي والنهاري"
          >
            {theme === "dark" ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
            )}
            {theme === "dark" ? "نهاري" : "ليلي"}
          </button>
          {/* تكبير وتصغير الخط */}
          <span className="qr-font-box" dir="ltr">
            <button type="button" className="qr-fs-side" onClick={() => changeFont(-1)} aria-label="تصغير الخط" title="صغّر الخط">A-</button>
            <b className="qr-fs-val">{font}</b>
            <button type="button" className="qr-fs-side qr-fs-plus" onClick={() => changeFont(1)} aria-label="تكبير الخط" title="كبّر الخط">A+</button>
          </span>
        </div>
      </div>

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
            {/* شريط الأزرار السريع — تحت التوقيع مباشرة (طلب المستخدم) */}
            <div className="qr-quick-row" dir="rtl">
              <button type="button" className="qr-quick-btn qr-qb-pdf" onClick={downloadPdf} title="نزّل الملخص ملف PDF منسق على موبايلك بضغطة">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" /></svg>
                تحميل PDF
              </button>
              <button type="button" className="qr-quick-btn qr-qb-share" onClick={() => void shareDoc()} title="ابعت الملخص لأصحابك — مشاركة الموبايل أو نسخ الرابط">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
                مشاركة
              </button>
              <button
                type="button"
                className={savedDone ? "qr-quick-btn qr-qb-save done" : "qr-quick-btn qr-qb-save"}
                onClick={saveToApp}
                title="احفظ نسخة في «مستنداتي» وافتح البرنامج عشان تعدل عليها"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
                {savedDone ? "اتحفظت ✓" : "حفظ في التطبيق"}
              </button>
            </div>
            <h1 className="qr-title">{payload.t || "بدون عنوان"}</h1>
          </header>
          <div
            className="doc-content qr-doc"
            style={{ fontSize: `${font}px` }}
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

      {/* إشعار بسيط — أسفل الشاشة من غير ما يزعج القراءة */}
      {toast ? (
        <div className="qr-toast" role="status" dir="rtl">
          {toast}
        </div>
      ) : null}
    </main>
  );
}
