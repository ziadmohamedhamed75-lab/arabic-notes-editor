import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: "محرر المستندات — اكتب وحوّل لـ PDF",
  description:
    "برنامج كتابة مستندات عربي كامل: اكتب، حط صور، ارفع ملف PDF وحرر صفحاته، حوّل المعادلات بضغطة واحدة، عاين الملف النهائي ونزّله PDF على جهازك مع عدّاد صفحات وشريط تاريخ ووقت أول الصفحة.",
  icons: {
    icon: "https://z-cdn.chatglm.cn/z-ai/static/logo.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#ececec",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        {/* قاعدة Pages Router مش بتنطبق على App Router — الرابط ده في root layout
            بيتحمّل مع كل الصفحات أصلًا، وخطوط التصدير (Cairo/Amiri) معتمدة عليه.
            المعراب بتاع «الخط المنسق»: كل خط أصلي بياخد نظيره الشيك المختلف عنه —
            ملفات الخطوط نفسها بتتحمل بس لما الخط يتستخدم فعلًا (مفيش وزن زيادة) */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- false positive في App Router */}
        <link
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800;900&family=Amiri:wght@400;700&family=Tajawal:wght@400;500;700&family=Almarai:wght@400;700&family=El+Messiri:wght@400;700&family=Changa:wght@400;700&family=Reem+Kufi:wght@400;700&family=Lalezar&family=Noto+Naskh+Arabic:wght@400;700&family=Scheherazade+New:wght@400;700&family=Markazi+Text:wght@400;700&family=Aref+Ruqaa:wght@400;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased bg-background text-foreground">
        {children}
        <Toaster
          position="bottom-left"
          duration={4000}
          visibleToasts={3}
          theme="light"
          toastOptions={{
            style: {
              fontFamily: "'Cairo', Tahoma, sans-serif",
            },
          }}
        />
      </body>
    </html>
  );
}
