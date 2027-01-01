"use client";

/* ============ حاجز أخطاء الجذر — آخر خط دفاع ============
 * لو الـlayout نفسه وقع، الشاشة دي بتنوب عن شاشة الـcrash الإنجليزية
 * بشاشة عربية فيها زرار إعادة تحميل مضمون: الأول reset فوري، ولو
 * الشاشة لسه موجودة بعده بجزء من الثانية تحميل كامل للصفحة —
 * الضغطة عمرها ما تطلع ميتة (زي ما حصل عند المستخدم). */

import { useEffect, useRef, useState } from "react";

export default function GlobalAppError({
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
    console.error("[Notes] خطأ في الجذر:", error);
  }, [error]);

  const retry = () => {
    setBusy(true);
    try {
      reset();
    } catch {
      /* reset رجع ولّع الخطأ تاني — نكمل لتحميل كامل */
    }
    window.setTimeout(() => {
      if (!aliveRef.current) return; // reset نجع — الشاشة اتشالت
      window.location.reload();
    }, 550);
  };

  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          fontFamily: "'Cairo', Tahoma, sans-serif",
          margin: 0,
          background: "linear-gradient(to bottom, #f5f3ff, #ffffff)",
          minHeight: "100dvh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "18px",
          padding: "24px",
          textAlign: "center",
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 18,
            background: "#ede9fe",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 30,
          }}
          aria-hidden="true"
        >
          🛠️
        </div>
        <h1 style={{ fontSize: 20, fontWeight: 900, color: "#27272a", margin: 0 }}>
          البرنامج وقف لحظة
        </h1>
        <p
          style={{
            fontSize: 13.5,
            fontWeight: 700,
            color: "#71717a",
            lineHeight: 1.9,
            maxWidth: 380,
            margin: 0,
          }}
        >
          حصل خطأ غير متوقع — دوس الزرار وهيرجع يشتغل على طول، ومستنداتك
          محفوظة
        </p>
        <button
          type="button"
          onClick={retry}
          disabled={busy}
          style={{
            border: "none",
            borderRadius: 12,
            padding: "11px 26px",
            fontSize: 14,
            fontWeight: 900,
            color: "#ffffff",
            background: "linear-gradient(to left, #7c3aed, #d946ef)",
            boxShadow: "0 10px 24px rgba(124,58,237,0.3)",
            cursor: "pointer",
            fontFamily: "inherit",
            opacity: busy ? 0.7 : 1,
          }}
        >
          {busy ? "بيجرب يرجع..." : "إعادة التحميل"}
        </button>
      </body>
    </html>
  );
}
