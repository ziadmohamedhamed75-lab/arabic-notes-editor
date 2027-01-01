/* ============ layout صفحة قارئ الـQR (/r) ============
 * 1) ستايل المعادلات (KaTeX) للصفحة دي بس — المحتوى المشترك بيفهم فيه
 *    معادلات محفوظة، ومن غير الستايل ده المعادلة بتترندر مرتين
 *    (HTML + MathML) فوق بعض = «الحاجات داخلة في بعض» (طلب المستخدم).
 * 2) viewport مخصوص (طلب المستخدم): الزوم بالصوابع شغال عادي جدًا من
 *    المتصفح في صفحة القراءة — البرنامج الرئيسي بيقفل زوم الصفحة عشان
 *    زوم الكتابة بتاعه، لكن صفحة الـQR لازم تتزوم عادي بأصصين.
 * (viewport لازم يكون في Server Component — مش في الصفحة الـclient) */
import type { Viewport } from "next";
import "katex/dist/katex.min.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

export default function QrReaderLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
