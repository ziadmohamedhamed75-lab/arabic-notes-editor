"use client";

import { useEffect } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * نافزة تأكيد جوه البرنامج نفسه — مش نافزة المتصفح الخارجية.
 * بتتقفل بـ Escape أو بزرار الإلغاء، و Enter بيأكد.
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "تأكيد",
  cancelLabel = "إلغاء",
  danger = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Enter") {
        e.preventDefault();
        onConfirm();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, onConfirm]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between px-6 pt-5">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
              danger ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-600"
            }`}
          >
            {danger ? <Trash2 className="h-6 w-6" /> : <AlertTriangle className="h-6 w-6" />}
          </div>
          <button
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="rounded-full p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="px-6 pt-3 pb-1">
          <h2 className="text-[17px] font-black text-zinc-900">{title}</h2>
          <p className="mt-2 text-[13.5px] font-semibold leading-relaxed text-zinc-500">
            {message}
          </p>
        </div>

        <div className="flex items-center gap-2.5 px-6 py-5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 flex-1 rounded-xl border border-zinc-200 bg-white text-[13.5px] font-extrabold text-zinc-700 transition hover:bg-zinc-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            autoFocus
            className={`h-10 flex-1 rounded-xl text-[13.5px] font-extrabold text-white shadow-md transition ${
              danger
                ? "bg-red-600 shadow-red-600/25 hover:bg-red-500"
                : "bg-violet-600 shadow-violet-600/25 hover:bg-violet-500"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
