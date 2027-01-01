"use client";

/* ============ شاشة التثبيت الكاملة — ?install=1 (طلب المستخدم) ============
 * أي حد يمسح QR التثبيت بيتفتح البرنامج بمعامل ?install=1:
 * • البرنامج نفسه مش بيبان ولا لحظة — سكريبت فوري في layout بيغطي كل حاجة
 *   بخلفية صلبة وبيقبض حدث التثبيت قبل أي حاجة (window.__notesBip)
 * • جملة المطور كلها بالإنجليزي (طلب المستخدم):
 *   Developed & Programmed by: Eng. Ziad Mohamed Hamed —
 *   Autotronics Dept., Delta Technological University
 * • زرار «تثبيت التطبيق على جهازك الآن 📲» شغال من أول ضغطة:
 *   بيستخدم الحدث المقبوض + بيحاول يجيبه تاني لو لسه ما وصلش —
 *   ولو المتصفح مش بيدعم (iOS) بيعرض خطوات الإضافة للشاشة الرئيسية
 * • شريط تقدم حقيقي أثناء التثبيت + رسالة نجاح ورجوع تلقائي للبرنامج
 * • التطبيق مثبت خلاص؟ رسالة نجاح وزرار «ادخل البرنامج دلوقتي» */

import { useEffect, useRef, useState } from "react";
import {
  X,
  Download,
  Smartphone,
  Share2,
  PlusSquare,
  CheckCircle2,
  Loader2,
  Monitor,
  MoreVertical,
} from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Phase = "ready" | "installing" | "done";

const cleanUrl = () => {
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete("install");
    const qs = u.searchParams.toString();
    window.history.replaceState({}, "", u.pathname + (qs ? `?${qs}` : "") + u.hash);
  } catch {
    /* تجاهل — التنضيف مش حرج */
  }
};

/* الدخول للبرنامج — بنضيف الرابط ونعيد التحميل عشان التطبيق يفتح نضيف */
const enterApp = () => {
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete("install");
    window.location.replace(u.pathname + (u.searchParams.toString() ? `?${u.searchParams.toString()}` : "") + u.hash);
  } catch {
    window.location.replace(window.location.pathname);
  }
};

/* شاشة التثبيت — بتشتغل من أول سطر HTML قبل React (في layout.tsx) */
function removeSplash() {
  try {
    document.getElementById("install-splash")?.remove();
  } catch {
    /* مش موجودة — عادي */
  }
}

export default function PwaInstallBanner() {
  const [show, setShow] = useState(false);
  const [ios, setIos] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [phase, setPhase] = useState<Phase>("ready");
  const [progress, setProgress] = useState(0);
  const [manual, setManual] = useState(false);
  const deferredRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [hasDeferred, setHasDeferred] = useState(false);
  const progTimerRef = useRef(0);
  /* مرجع حي للمرحلة — عشان المؤقتات التلقائية ماتشتغلش بعد ما التثبيت يبدأ */
  const phaseRef = useRef<Phase>("ready");
  const setPhaseLive = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  useEffect(() => {
    /* شاشة الانتظار الفورية خلاص ليها بديل React — نشيلها ونشيل الغطاء الصلب
     * عشان كارت التثبيت نفسه يبان (كان متغطي عليه بأبيض — باج اتصلح) */
    removeSplash();
    document.documentElement.classList.add("install-ready");

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setStandalone(isStandalone);

    const ua = navigator.userAgent;
    const isIos =
      /iphone|ipad|ipod/i.test(ua) ||
      (/Macintosh/.test(ua) && "ontouchend" in document);
    setIos(isIos);

    const capture = (e: BeforeInstallPromptEvent) => {
      deferredRef.current = e;
      setHasDeferred(true);
      setManual(false);
    };
    /* الحدث ممكن يكون اتبض قبله في سكريبت الـlayout — نجيبه من هناك أول حاجة */
    const early = (window as unknown as { __notesBip?: BeforeInstallPromptEvent }).__notesBip;
    if (early) capture(early);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      capture(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setPhaseLive("done");
      setProgress(100);
      setShow(true);
      deferredRef.current = null;
      setHasDeferred(false);
      if (progTimerRef.current) window.clearInterval(progTimerRef.current);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    /* فحص ?install=1 — جاي من مسح QR التثبيت (طلب المستخدم) */
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("install") === "1") {
      setShow(true);
      if (!isStandalone) {
        /* التثبيت الرسمي تلقائي أول ما الحدث يوصل — بيخلي التثبيت بضغطة
         * واحدة على نافذة النظام نفسها، ولو راضي مش مشكلة — الزرار شغال */
        let tries = 0;
        const iv = window.setInterval(() => {
          tries += 1;
          if (phaseRef.current !== "ready" || progTimerRef.current) {
            window.clearInterval(iv);
            return;
          }
          const d = deferredRef.current;
          if (d) {
            window.clearInterval(iv);
            void d
              .prompt()
              .then(() => d.userChoice)
              .then((choice) => {
                /* الحدث بيتستهلك بعد أول prompt — نفضّيه عشان الخطوات
                 * اليدوية تقدر تظهر لو المستخدم رفض (طلب المستخدم) */
                deferredRef.current = null;
                setHasDeferred(false);
                if (choice.outcome === "accepted") startProgress();
                else setManual(true);
              })
              .catch(() => {
                deferredRef.current = null;
                setHasDeferred(false);
                setManual(true);
              });
          } else if (tries >= 12) {
            window.clearInterval(iv);
            /* 6 ثواني من غير حدث تثبيت — نعرض الخطوات اليدوية تحت الزرار */
            setManual(true);
          }
        }, 500);
      }
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      if (progTimerRef.current) window.clearInterval(progTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* شريط التقدم أثناء التثبيت — بيتسلق بثبات وبيقف عند 90%
   * لين حدث appinstalled يكمل 100% ويرجع للبرنامج لوحده */
  const startProgress = () => {
    setPhaseLive("installing");
    setProgress(4);
    if (progTimerRef.current) window.clearInterval(progTimerRef.current);
    progTimerRef.current = window.setInterval(() => {
      setProgress((p) => (p < 90 ? p + Math.max(1, (90 - p) / 14) : p));
    }, 450);
  };

  /* زرار التثبيت — بيشتغل من أول ضغطة: الحدث المقبوض فورًا،
   * ولو لسه ما وصلش بنستنى ثواني شوية ونحاول تاني (طلب المستخدم) */
  const installNow = async () => {
    if (phaseRef.current !== "ready") return;
    if (deferredRef.current) {
      const d = deferredRef.current;
      deferredRef.current = null;
      try {
        await d.prompt();
        const choice = await d.userChoice;
        setHasDeferred(false);
        if (choice.outcome === "accepted") startProgress();
        else setManual(true);
      } catch {
        setHasDeferred(false);
        setManual(true);
      }
      return;
    }
    /* مفيش حدث لسه — بنستنى لغاية 8 ثواني بنص ثانية كل مرة */
    let tries = 0;
    const iv = window.setInterval(async () => {
      tries += 1;
      const d = (window as unknown as { __notesBip?: BeforeInstallPromptEvent }).__notesBip;
      if (d) {
        window.clearInterval(iv);
        setHasDeferred(true);
        try {
          await d.prompt();
          const choice = await d.userChoice;
          setHasDeferred(false);
          if (choice.outcome === "accepted") startProgress();
          else setManual(true);
        } catch {
          setHasDeferred(false);
          setManual(true);
        }
        return;
      }
      if (tries >= 16) {
        window.clearInterval(iv);
        /* المتصفح مش هيبعت حدث تثبيت (Firefox أو موبايل قديم) — الخطوات اليدوية */
        setManual(true);
      }
    }, 500);
  };

  /* خلي الشاشة ظاهرة طول ما ?install=1 شغال — البرنامج متغطي بخلفية صلبة */
  useEffect(() => {
    if (!show) {
      removeSplash();
      document.documentElement.classList.add("install-ready");
    }
  }, [show]);

  if (!show) return null;

  /* ===== التطبيق مثبت خلاص (standalone) — رسالة نجاح + دخول البرنامج ===== */
  if (standalone) {
    return (
      <div className="install-ov install-full" role="dialog" aria-modal="true" aria-label="التطبيق مثبت بالفعل">
        <div className="install-card" dir="rtl">
          <div className="install-icon" aria-hidden="true">
            <CheckCircle2 className="h-8 w-8 text-white" />
          </div>
          <h2 className="install-title">التطبيق مثبت عندك خلاص ✅</h2>
          <p className="install-sub">
            أنت فاتح نسخة المتصفح دلوقتي — دوس الزرار وهيدخلك للبرنامج المثبت
            نفسه كأيقونة على جهازك، بفتح أسرع وبيشتغل من غير نت
          </p>
          <button type="button" className="install-btn" onClick={enterApp}>
            <CheckCircle2 className="h-4.5 w-4.5" />
            ادخل البرنامج دلوقتي
          </button>
          <p className="install-credit-en" dir="ltr">
            Developed &amp; Programmed by: <b>Eng. Ziad Mohamed Hamed</b>
            <br />
            Autotronics Dept., Delta Technological University
          </p>
        </div>
      </div>
    );
  }

  /* ===== شريط التقدم أثناء التثبيت (طلب المستخدم: يعرّف فضله أد إيه) ===== */
  if (phase === "installing" || phase === "done") {
    const done = phase === "done";
    return (
      <div className="install-ov install-full" role="dialog" aria-modal="true" aria-label="جاري تثبيت التطبيق">
        <div className="install-card" dir="rtl">
          <div className="install-icon" aria-hidden="true">
            {done ? <CheckCircle2 className="h-8 w-8 text-white" /> : <Download className="h-8 w-8 text-white" />}
          </div>
          <h2 className="install-title">
            {done ? "تم تثبيت التطبيق بنجاح ✅" : "جاري تثبيت التطبيق..."}
          </h2>
          <p className="install-sub">
            {done
              ? "التطبيق نزل على جهازك كأيقونة مستقلة — هيدخلك للبرنامج دلوقتي تلقائيًا، ولو مش لاقيته هتلاقي أيقونة Notes على الشاشة الرئيسية أو في قايمة البرامج"
              : "النظام بيينزّل البرنامج كأيقونة مستقلة على جهازك — ثواني وخلص، وأول ما يخلص هنفتحه لك لوحنا"}
          </p>
          <div className="install-progress" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
            <span className="install-progress-bar" style={{ width: `${Math.min(100, progress)}%` }} />
            <b className="install-progress-num" dir="ltr">{Math.min(100, Math.round(progress))}%</b>
          </div>
          {done && (
            <button type="button" className="install-btn" onClick={enterApp}>
              <CheckCircle2 className="h-4.5 w-4.5" />
              ادخل البرنامج دلوقتي
            </button>
          )}
          <p className="install-credit-en" dir="ltr">
            Developed &amp; Programmed by: <b>Eng. Ziad Mohamed Hamed</b>
            <br />
            Autotronics Dept., Delta Technological University
          </p>
        </div>
      </div>
    );
  }

  /* ===== الآيفون: خطوات الإضافة للشاشة الرئيسية (سفاري مش بيدعم التثبيت التلقائي) ===== */
  if (ios) {
    return (
      <div className="install-ov install-full" role="dialog" aria-modal="true" aria-label="تثبيت التطبيق على الآيفون">
        <div className="install-card" dir="rtl">
          <button
            type="button"
            className="install-close"
            aria-label="دخل البرنامج من غير تثبيت"
            onClick={() => {
              setShow(false);
              cleanUrl();
            }}
          >
            <X className="h-4 w-4" />
          </button>
          <div className="install-icon install-icon-ios" aria-hidden="true">
            <Smartphone className="h-7 w-7 text-white" />
          </div>
          <h2 className="install-title">ثبّت برنامج Notes على الآيفون</h2>
          <p className="install-sub">
            الآيفون بيضيف التطبيق من سفاري نفسه بخطوتين بسيطتين — الأيقونة
            هتنزل على الشاشة الرئيسية ويفتح كبرنامج مستقل من غير شريط المتصفح
          </p>
          <div className="install-steps">
            <div className="install-step">
              <Share2 className="h-4 w-4 shrink-0 text-violet-600" />
              <span>
                <b>1) دوس زرار المشاركة</b> — المربع والسهم لفوق في شريط سفاري تحت أو فوق
              </span>
            </div>
            <div className="install-step">
              <PlusSquare className="h-4 w-4 shrink-0 text-violet-600" />
              <span>
                <b>2) اختار «Add to Home Screen»</b> — إضافة إلى الشاشة الرئيسية من القايمة
              </span>
            </div>
            <div className="install-step">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                <b>3) دوس «إضافة»</b> — وخلص! افتح البرنامج من أيقونته زي أي برنامج
              </span>
            </div>
          </div>
          <p className="install-credit-en" dir="ltr">
            Developed &amp; Programmed by: <b>Eng. Ziad Mohamed Hamed</b>
            <br />
            Autotronics Dept., Delta Technological University
          </p>
        </div>
      </div>
    );
  }

  /* ===== أندرويد / كمبيوتر: شاشة تثبيت كاملة بملء الشاشة ===== */
  return (
    <div className="install-ov install-full" role="dialog" aria-modal="true" aria-label="تثبيت التطبيق">
      <div className="install-card" dir="rtl">
        <button
          type="button"
          className="install-close"
          aria-label="دخل البرنامج من غير تثبيت"
          onClick={() => {
            setShow(false);
            cleanUrl();
          }}
        >
          <X className="h-4 w-4" />
        </button>
        <div className="install-icon" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="أيقونة برنامج Notes" width={64} height={64} />
        </div>
        <h2 className="install-title">ثبّت برنامج Notes على جهازك</h2>
        <p className="install-sub">
          بينزل كبرنامج مستقل من غير شريط المتصفح — بيفتح أسرع بكتير
          وبيشتغل حتى من غير نت، وكل ملخصاتك محفوظة على جهازك
        </p>
        <button
          type="button"
          className="install-btn"
          onClick={() => void installNow()}
          disabled={phase !== "ready"}
        >
          {phase === "ready" ? (
            <>
              <Download className="h-4.5 w-4.5" />
              تثبيت التطبيق على جهازك الآن 📲
            </>
          ) : (
            <>
              <Loader2 className="h-4.5 w-4.5 animate-spin" />
              جاري التجهيز...
            </>
          )}
        </button>
        {/* الخطوات اليدوية — بتظهر لو حدث التثبيت مش متاح أو المستخدم رفض (طلب المستخدم) */}
        {manual && (
          <div className="install-steps">
            <div className="install-step">
              <MoreVertical className="h-4 w-4 shrink-0 text-violet-600" />
              <span>
                <b>أندرويد:</b> افتح قايمة كروم (النقط التلاتة ⋮ فوق) واختار
                «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»
              </span>
            </div>
            <div className="install-step">
              <Monitor className="h-4 w-4 shrink-0 text-violet-600" />
              <span>
                <b>كمبيوتر / لابتوب:</b> دوس أيقونة التثبيت الصغيرة اللي جنب
                عنوان التبويبة فوق — أو من القايمة ⋮ اختار «تثبيت Notes»
              </span>
            </div>
          </div>
        )}
        <p className="install-credit-en" dir="ltr">
          Developed &amp; Programmed by: <b>Eng. Ziad Mohamed Hamed</b>
          <br />
          Autotronics Dept., Delta Technological University
        </p>
      </div>
    </div>
  );
}
