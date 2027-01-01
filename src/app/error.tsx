"use client";

/* ============ حاجز أخطاء الصفحة — بدل شاشة الـcrash الإنجليزية ============
 * لو حصل أي خطأ غير متوقع في البرنامج، المستخدم بيلاقي شاشة عربية شيك
 * بتفسر له إيه اللي حصل — والخطأ بيتسجل في الـConsole للمطور.
 *
 * ✅ الزرار بقى مضمون 100% (كان بيبان ميت لما reset بيرجع يولّع نفس
 * الخطأ فورًا والمستخدم يدوس ومفيش حاجة بتحصل): الأول بنحاول نرجّع
 * البرنامج فورًا من غير تحميل (reset)، ولو الشاشة لسه موجودة بعدها
 * بجزء من الثانية بنعمل تحميل كامل للصفحة أوتوماتيك — يعني الضغطة
 * عمرها ما تطلع ميتة زي ما كان حصل عند المستخدم («بدوس جرّب تاني
 * ومفيش حاجة بتحصل»)، والتحميل بيحصل بس لما المستخدم يدوس بنفسه
 * فمفيش حلقة تحميل لوحدها أبدًا. */

import { useEffect, useRef, useState } from "react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    console.error("[Notes] حصل خطأ غير متوقع:", error);
  }, [error]);

  const retry = () => {
    setBusy(true);
    try {
      reset();
    } catch {
      /* reset رجع ولّع الخطأ تاني — نكمل لتحميل كامل */
    }
    window.setTimeout(() => {
      // الشاشة اتشالت يعني reset نجع — البرنامج رجع شغال من غير تحميل
      if (!aliveRef.current) return;
      // الشاشة لسه موجودة — reset ماتجبش نتيجة → تحميل كامل للصفحة
      window.location.reload();
    }, 550);
  };

  return (
    <main
      dir="rtl"
      className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 bg-gradient-to-b from-violet-50 to-white p-6 text-center"
      style={{ fontFamily: "'Cairo', Tahoma, sans-serif" }}
    >
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-100 text-3xl shadow-inner">
        <span aria-hidden="true">🛠️</span>
      </div>
      <h1 className="text-xl font-black text-zinc-800">حصلت عرطلة بسيطة</h1>
      <p className="max-w-sm text-[13.5px] font-bold leading-7 text-zinc-500">
        البرنامج وقف لحظة بسبب خطأ غير متوقع — دوس «جرّب تاني» وهيرجع يشتغل
        على طول، ومستنداتك محفوظة برضه
      </p>
      <button
        type="button"
        onClick={retry}
        disabled={busy}
        className="rounded-xl bg-gradient-to-l from-violet-600 to-fuchsia-600 px-6 py-2.5 text-[14px] font-black text-white shadow-lg shadow-violet-600/30 transition hover:brightness-110 disabled:opacity-70"
      >
        {busy ? "بيجرب يرجع..." : "جرّب تاني"}
      </button>
    </main>
  );
}
