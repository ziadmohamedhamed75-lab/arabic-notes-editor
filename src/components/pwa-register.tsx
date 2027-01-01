"use client";

/* تسجيل الـ Service Worker + التحديث التلقائي
 * (بيتسجل بس في نسخة الإنتاج عشان وضع التطوير ما يتلخبطش)
 *
 * ⚠️ أهم جزء: لما نسخة جديدة من البرنامج تتركب (controllerchange)
 * الصفحة بتتحدّث لوحدها مرة واحدة — فالمستخدم بياخد أحدث نسخة فورًا
 * من غير ما يعرف ولا يحتاج يعمل refresh يدوي — ده اللي كان بيبقى
 * سبب «النسخة القديمة واقفة وحاجات مش شغالة» بعد كل تحديث.
 *
 * وفي وضع التطوير بنسجّل أي سوابر قديم مسجّل على الموقع ونفضّي
 * الكاشات — عشان لو كان متسجل من نسخة إنتاج قديمة ميثبطش التحديثات. */
import { useEffect } from "react";

const RELOAD_FLAG = "notes.sw.reloaded";

export default function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production") {
      /* وضع التطوير: أي سوابر قديم من نسخة إنتاج قديمة بيتسجّل نهائيًا
       * وكل الكاشات بتتنضف — التحديثات توصل فورًا بلا وساطة */
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
      if ("caches" in window) {
        caches
          .keys()
          .then((keys) =>
            Promise.all(keys.map((k) => caches.delete(k)))
          )
          .catch(() => {});
      }
      return;
    }

    /* لما السوابر الجديد ياخد التحكم → ريفرش مرة واحدة بس (بحماية من اللوب) */
    const onController = () => {
      try {
        if (sessionStorage.getItem(RELOAD_FLAG)) return;
        sessionStorage.setItem(RELOAD_FLAG, "1");
        window.location.reload();
      } catch {
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener("controllerchange", onController);

    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* ignore */
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onController);
    };
  }, []);
  return null;
}
