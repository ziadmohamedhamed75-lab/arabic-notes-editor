"use client";

import { useEffect } from "react";
import {
  X,
  PenLine,
  Sigma,
  ImagePlus,
  CalendarDays,
  Eye,
  Save,
  Sparkles,
} from "lucide-react";

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

const TIPS = [
  {
    icon: PenLine,
    title: "اكتب براحتك",
    desc: "اكتب أي حاجة في الصفحة البيضا، وشريط التنسيق (غامق، عناوين، قوائم، ألوان، تظليل) بيظهر أول ما تدوس جوه الصفحة.",
  },
  {
    icon: Sigma,
    title: "المعادلات بالشكل الطبيعي",
    desc: "اكتب المعادلة بين دولارين زي $x^2$ أو \\frac{a}{b}، وبعدين دوس زرار «معادلة» واختار «تحويل كل معادلات المستند». دبل كليك على أي معادلة يخلّيك تعدّلها.",
  },
  {
    icon: ImagePlus,
    title: "الصور",
    desc: "ارفع من زرار «صورة»، أو اعمل لصق (Ctrl+V) للصورة من الكليبورد، أو اسحبها وحطها جوه الصفحة على طول.",
  },
  {
    icon: CalendarDays,
    title: "غلاف أول صفحة",
    desc: "أول صفحة بتتملى لوحدها بالتاريخ والساعة الحقيقية واسم الشهر (ميلادي + هجري) وإجمالي عدد الصفحات.",
  },
  {
    icon: Eye,
    title: "المعاينة والتنزيل",
    desc: "دوس «معاينة» تشوف شكل الـ PDF النهائي صفحة صفحة قبل التنزيل، وبعدين «تنزيل PDF» ينزل ملف A4 على جهازك.",
  },
  {
    icon: Save,
    title: "الحفظ التلقائي",
    desc: "ملفك بيتحفظ لوحده وأنت بتكتب في المتصفح، وتقدر تفتح أي ملف قديم من «ملفاتي». Ctrl+S بتحفظ فوراً.",
  },
];

export default function HelpModal({ open, onClose }: HelpModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-900/40 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="دليل الاستخدام"
      >
        {/* header */}
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 text-violet-600">
              <Sparkles className="h-4 w-4" />
            </span>
            <h3 className="text-base font-extrabold text-zinc-900">
              شرح البرنامج — إزاي تستخدمه؟
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="إغلاق"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* body */}
        <div className="nice-scroll flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {TIPS.map((t) => (
            <div key={t.title} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <t.icon className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0">
                <p className="text-[13.5px] font-extrabold text-zinc-900">
                  {t.title}
                </p>
                <p className="text-[12.5px] leading-6 text-zinc-500">{t.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* footer */}
        <div className="border-t border-zinc-100 px-5 py-3">
          <button
            onClick={onClose}
            className="h-10 w-full rounded-xl bg-violet-600 text-sm font-extrabold text-white shadow-md shadow-violet-600/25 transition hover:bg-violet-500"
          >
            يلا نبدأ
          </button>
        </div>
      </div>
    </div>
  );
}
