"use client";

import { useEffect } from "react";
import { Columns2, Images, RectangleVertical, X } from "lucide-react";

interface ImageLayoutDialogProps {
  open: boolean;
  count: number;
  onChoose: (mode: "single" | "pair") => void;
  onClose: () => void;
}

/**
 * لما تبعت أكتر من صورة مرة واحدة — بتختار الشكل:
 * كل صورة لوحدها في سطر بالعرض الكامل، ولا كل اتنين جنب بعض
 * وبيتلصقوا عادي في السطور من غير فراغات ولا مشاكل.
 */
export default function ImageLayoutDialog({
  open,
  count,
  onChoose,
  onClose,
}: ImageLayoutDialogProps) {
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
    <div className="fixed inset-0 z-[115] flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 sm:px-7">
          <div className="flex items-start gap-2.5">
            <Images className="mt-1 h-5 w-5 shrink-0 text-zinc-700" />
            <h2 className="text-[17px] font-black leading-relaxed text-zinc-900 sm:text-lg">
              تحب الصور ({count}) تتعرض إزاي؟
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="إغلاق"
            className="shrink-0 rounded-full p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <p className="px-5 pt-2.5 text-[13px] font-semibold leading-relaxed text-zinc-500 sm:px-7">
          كل صورة لوحدها وتحت بعض، ولا كل اتنين جنب بعض وبيتلصقوا عادي من غير
          فراغات ومشاكل؟
        </p>

        {/* choices */}
        <div className="grid grid-cols-1 gap-3.5 px-5 py-5 sm:grid-cols-2 sm:px-7">
          {/* pair mode — two side by side */}
          <button
            type="button"
            onClick={() => onChoose("pair")}
            className="group flex flex-col items-center rounded-2xl border-2 border-blue-200 bg-blue-50/50 px-4 py-6 text-center transition hover:-translate-y-0.5 hover:border-blue-400 hover:bg-blue-50 hover:shadow-lg hover:shadow-blue-600/10"
          >
            <Columns2 className="h-9 w-9 text-zinc-800" strokeWidth={1.8} />
            <span className="mt-3 text-[15px] font-black text-zinc-900">
              كل اتنين جنب بعض
            </span>
            <span className="mt-1.5 text-xs font-semibold leading-relaxed text-zinc-500">
              اتنين في كل سطر جنب بعض وبيتلصقوا عادي ومتراصين
            </span>
          </button>

          {/* single mode — each image alone */}
          <button
            type="button"
            onClick={() => onChoose("single")}
            className="group flex flex-col items-center rounded-2xl border-2 border-amber-200 bg-amber-50/50 px-4 py-6 text-center transition hover:-translate-y-0.5 hover:border-amber-400 hover:bg-amber-50 hover:shadow-lg hover:shadow-amber-600/10"
          >
            <RectangleVertical className="h-9 w-9 text-zinc-800" strokeWidth={1.8} />
            <span className="mt-3 text-[15px] font-black text-zinc-900">
              كل صورة لوحدها
            </span>
            <span className="mt-1.5 text-xs font-semibold leading-relaxed text-zinc-500">
              كل صورة في سطر بالعرض الكامل وواحدة تحت التانية
            </span>
          </button>
        </div>

        {/* footer */}
        <div className="px-5 pb-5 sm:px-7">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-5 py-2 text-[13px] font-black text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}
