"use client";

import { useEffect } from "react";

/**
 * تحميل خطوط جوجل غير حاجب للرسمة الأولى:
 * الرابط في layout بيتحمل بـ media="print" (بيتزوّد من غير ما يوقّف أول رسم)،
 * وده المكوّن بيقلبه media="all" بعد الترطيب — فمفيش أي تعارض hydration
 * ولا سكربت inline بيعدّل DOM قبل React.
 */
export default function GfontsLoader() {
  useEffect(() => {
    const l = document.getElementById("notes-gfonts") as HTMLLinkElement | null;
    if (l) l.media = "all";
  }, []);
  return null;
}
