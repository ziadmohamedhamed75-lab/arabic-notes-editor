"use client";

import { useEffect, useMemo, useState } from "react";
import { X, Sparkles, Sigma, Wand2 } from "lucide-react";
import { renderTexToHtml } from "@/lib/doc-utils";

interface EquationDialogProps {
  open: boolean;
  initialTex: string;
  onClose: () => void;
  onInsert: (tex: string, display: boolean) => void;
  onConvertAll: (simple: boolean) => void;
}

const TEMPLATES: { label: string; tex: string }[] = [
  { label: "x²", tex: "x^2" },
  { label: "a/b", tex: "\\frac{a}{b}" },
  { label: "√x", tex: "\\sqrt{x}" },
  { label: "∫", tex: "\\int_{0}^{\\infty} f(x)\\,dx" },
  { label: "Σ", tex: "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}" },
  { label: "E=mc²", tex: "E = mc^2" },
  { label: "جذر تربيعي", tex: "\\sqrt{b^2 - 4ac}" },
  { label: "معادلة تربيعية", tex: "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}" },
];

export default function EquationDialog({
  open,
  initialTex,
  onClose,
  onInsert,
  onConvertAll,
}: EquationDialogProps) {
  if (!open) return null;
  return (
    <EquationDialogInner
      key={initialTex}
      initialTex={initialTex}
      onClose={onClose}
      onInsert={onInsert}
      onConvertAll={onConvertAll}
    />
  );
}

function EquationDialogInner({
  initialTex,
  onClose,
  onInsert,
  onConvertAll,
}: {
  initialTex: string;
  onClose: () => void;
  onInsert: (tex: string, display: boolean) => void;
  onConvertAll: (simple: boolean) => void;
}) {
  const [tex, setTex] = useState(initialTex);
  const [display, setDisplay] = useState(false);
  const [simple, setSimple] = useState(true);

  // close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const previewHtml = useMemo(() => {
    if (!tex.trim()) return "";
    return renderTexToHtml(tex, display);
  }, [tex, display]);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-900/40 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="إدراج معادلة رياضية"
      >
        {/* header */}
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 text-violet-600">
              <Sigma className="h-4 w-4" />
            </span>
            <h3 className="text-base font-extrabold text-zinc-900">
              {initialTex ? "تعديل المعادلة" : "إدراج معادلة رياضية"}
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

        <div className="space-y-3 px-4 py-4">
          {/* input */}
          <div>
            <label className="mb-1 block text-xs font-bold text-zinc-500">
              اكتب المعادلة بصيغة LaTeX (يدعم النص العربي جوه المعادلة):
            </label>
            <textarea
              value={tex}
              onChange={(e) => setTex(e.target.value)}
              rows={3}
              dir="ltr"
              spellCheck={false}
              placeholder="مثال: x^2 + \frac{a}{b} أو \sqrt{b^2-4ac}"
              className="latex-input w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-900 outline-none transition focus:border-violet-400 focus:bg-white focus:ring-2 focus:ring-violet-200"
            />
          </div>

          {/* live preview */}
          {tex.trim() && (
            <div>
              <span className="mb-1 block text-xs font-bold text-zinc-500">
                الشكل الطبيعي (معاينة مباشرة):
              </span>
              <div className="min-h-[54px] overflow-x-auto rounded-xl border border-zinc-200 bg-white p-3 text-center text-zinc-900">
                <span dangerouslySetInnerHTML={{ __html: previewHtml }} />
              </div>
            </div>
          )}

          {/* templates */}
          <div>
            <span className="mb-1.5 block text-xs font-bold text-zinc-500">
              قوالب جاهزة:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATES.map((t) => (
                <button
                  key={t.label}
                  onClick={() => setTex(t.tex)}
                  className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-bold text-zinc-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* options */}
          <div className="flex flex-wrap gap-4 rounded-xl bg-zinc-50 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-[13px] font-bold text-zinc-600">
              <input
                type="checkbox"
                checked={display}
                onChange={(e) => setDisplay(e.target.checked)}
                className="h-4 w-4 accent-violet-600"
              />
              معادلة منفصلة في سطر لوحدها
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-[13px] font-bold text-zinc-600">
              <input
                type="checkbox"
                checked={simple}
                onChange={(e) => setSimple(e.target.checked)}
                className="h-4 w-4 accent-violet-600"
              />
              التقط المعادلات البسيطة (زي x^2 و H_2O)
            </label>
          </div>

          {/* actions */}
          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <button
              onClick={() => tex.trim() && onInsert(tex, display)}
              disabled={!tex.trim()}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-600 text-sm font-extrabold text-white shadow-md shadow-violet-600/25 transition hover:bg-violet-500 disabled:opacity-40"
            >
              <Sparkles className="h-4 w-4" />
              {initialTex ? "حفظ التعديل" : "إدراج في المستند"}
            </button>
            <button
              onClick={() => onConvertAll(simple)}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 text-sm font-extrabold text-violet-700 transition hover:bg-violet-100"
            >
              <Wand2 className="h-4 w-4" />
              تحويل كل معادلات المستند
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
