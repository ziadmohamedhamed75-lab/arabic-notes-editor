import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import PwaRegister from "@/components/pwa-register";
import GfontsLoader from "@/components/gfonts-loader";

export const metadata: Metadata = {
  title: "Notes",
  description:
    "Notes — برنامج كتابة مستندات عربي كامل: اكتب، حط صور، ارفع ملف PDF وحرر صفحاته، حوّل المعادلات بضغطة واحدة، عاين الملف النهائي ونزّله على جهازك.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon-192.png",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "Notes",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  /* قفلنا زوم الصفحة الأصلي مرة تانية (طلب المستخدم): البرنامج كان «بيرعش»
   * على كروم الموبايل عشان زوم الصفحة الأصلي بيقعك مع كل لمسة — والزوم
   * دلوقتي بيتحكم فيه سكربتنا بنفسنا: قرص بإصصين بيكبر منطقة الكتابة
   * حوالين مكان إصصيك بالظبط (بالـtransform) من غير أي رعشة،
   * والتكة المطولة بتحديد النص شغالة زي الفل لأن القفل بيخص الزوم بس */
  maximumScale: 1,
  userScalable: false,
  themeColor: "#7c3aed",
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
            ملفات الخطوط نفسها بتتحمل بس لما الخط يتستخدم فعلًا (مفيش وزن زيادة).
            ⚡ سرعة التشغيل: ملف CSS خطوط جوجل كان render-blocking — على شبكة
            الموبايل الضعيفة كان بيوقف أول رسمة للبرنامج ثواني. دلوقتي بيتحمل
            غير حاجب (media=print) ومكوّن GfontsLoader بيقلبه media=all بعد
            الترطيب (useEffect) — النص بيظهر فورًا بخط الجهاز وخطوط كايرو
            بتركب فوقه بنعومة، ومن غير أي تعارض hydration */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- false positive في App Router */}
        <link
          id="notes-gfonts"
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800;900&family=Amiri:wght@400;700&family=Tajawal:wght@400;500;700&family=Almarai:wght@400;700&family=El+Messiri:wght@400;700&family=Changa:wght@400;700&family=Reem+Kufi:wght@400;700&family=Lalezar&family=Noto+Naskh+Arabic:wght@400;700&family=Scheherazade+New:wght@400;700&family=Markazi+Text:wght@400;700&family=Aref+Ruqaa:wght@400;700&display=swap"
          rel="stylesheet"
          media="print"
          suppressHydrationWarning
        />
      </head>
      <body className="antialiased bg-background text-foreground">
        {/* ===== شاشة التثبيت الفورية عند مسح QR التثبيت (?install=1) — طلب المستخدم =====
          * السكريبتين دول بيشتغلوا قبل ما أي محتوى من البرنامج يتفك أصلاً:
          * • بيعلم html بكلاس install-mode — والـCSS بيغطي البرنامج بالكامل
          *   بخلفية صلبة من غير شفافية — المحرر مش باين ولا لحظة واحدة
          * • بيقبض حدث beforeinstallprompt أول أول ما ييجي — عشان زرار
          *   «تثبيت التطبيق» يشتغل من أول ضغطة ومش يطلب منك تني
          * (Next.js بيرمي السكريبتات المخصصة من الـ head — أول الـ body
          *  بيجي قبل ما المحرر نفسه يتفك فبيدي نفس نتيجة الصفر-وميض) */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var sp=new URLSearchParams(location.search);var st=(window.matchMedia&&window.matchMedia("(display-mode: standalone)").matches)||(window.navigator&&window.navigator.standalone===true);if(sp.get("install")==="1"&&!st){document.documentElement.classList.add("install-mode");}window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__notesBip=e;});}catch(err){}})();`,
          }}
        />
        {/* ===== شاشة انتظار التثبيت الصلبة — بتظهر فورًا قبل هيdration بتاع React =====
          * اللي فتح بـ ?install=1 بيشوف شاشة تثبيت نضيفة من أول بكسل —
          * البرنامج نفسه مش بيبان ولا لحظة (طلب المستخدم)، ولما تخلص
          * التثبيت بيرجع للبرنامج لوحده من غير ريفرش يدوي */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(!document.documentElement.classList.contains("install-mode"))return;function splash(txt){var d=document.getElementById("install-splash");if(!d){d=document.createElement("div");d.id="install-splash";d.setAttribute("dir","rtl");d.innerHTML='<div class="is-box"><img src="/icon-192.png" alt="Notes" width="72" height="72"/><span class="is-spin" aria-hidden="true"></span><b class="is-txt">جاري تجهيز شاشة التثبيت…</b><span class="is-credit" dir="ltr">Developed & Programmed by: Eng. Ziad Mohamed Hamed — Autotronics Dept., Delta Technological University</span></div>';}if(txt){d.querySelector(".is-txt").textContent=txt;}return d;}if(document.body){splash();}else{document.addEventListener("DOMContentLoaded",function(){splash();});}window.addEventListener("appinstalled",function(){var d=splash("تم تثبيت التطبيق بنجاح ✅ جاري فتح البرنامج…");d.classList.add("is-done");setTimeout(function(){var u=new URL(location.href);u.searchParams.delete("install");location.replace(u.pathname+(u.search||"")+u.hash);},1400);});}catch(e){}})();`,
          }}
        />
        <PwaRegister />
        <GfontsLoader />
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
