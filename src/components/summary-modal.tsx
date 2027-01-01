"use client";

import { useEffect } from "react";
import { Copy, X, Loader2, FileText } from "lucide-react";
import { toast } from "sonner";

interface SummaryModalProps {
  open: boolean;
  loading: boolean;
  summary: string;
  onClose: () => void;
}

export default function SummaryModal({
  open,
  loading,
  summary,
  onClose,
}: SummaryModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      toast.success("تم نسخ الملخص");
    } catch {
      toast.error("مقدرش أنسخ، جرب تاني");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-900/40 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="ملخص المستند"
      >
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 text-violet-600">
              <FileText className="h-4 w-4" />
            </span>
            <h3 className="text-base font-extrabold text-zinc-900">ملخص المستند</h3>
          </div>
          <div className="flex items-center gap-1">
            {summary && !loading && (
              <button
                onClick={copy}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-zinc-200 px-2.5 text-xs font-bold text-zinc-600 transition hover:bg-zinc-50"
              >
                <Copy className="h-3.5 w-3.5" />
                نسخ
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="إغلاق"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="nice-scroll flex-1 overflow-y-auto px-4 py-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-zinc-500">
              <Loader2 className="h-8 w-8 animate-spin text-violet-600" />
              <p className="text-sm font-bold">الذكاء الاصطناعي بيقرأ مستندك...</p>
            </div>
          ) : summary ? (
            <div className="whitespace-pre-wrap text-[15px] leading-8 text-zinc-700">
              {summary}
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-zinc-400">
              مفيش ملخص متاح — اكتب حاجة في المستند الأول وجرب تاني
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
