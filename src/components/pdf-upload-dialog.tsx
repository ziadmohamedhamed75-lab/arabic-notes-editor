"use client";

import { useEffect, useRef, useState } from "react";
import {
  FileText,
  Loader2,
  X,
  ImageDown,
  Images,
  LayoutPanelTop,
  LockKeyhole,
  TriangleAlert,
} from "lucide-react";

interface PdfUploadDialogProps {
  open: boolean;
  fileName: string;
  pageCount: number;
  loading: boolean;
  /** الملف متأمن بباسورد — نعرض حقل باسورد بدل الخيارين لحد ما يفتح */
  needPassword: boolean;
  /** الباسورد اللي المستخدم كتبه اترد — نعرض تنبيه فوق الحقل */
  wrongPassword: boolean;
  /** تقدم القراءة بالصفحات — بيملي مع كل صفحة بتخلص من الملف */
  progress: { done: number; total: number };
  onUnlock: (password: string) => void;
  /** الخيار العادي — قراءة الملف وإدراج كل صفحة لوحدها في المحرر بالترتيب
   * (خيار «كل صورتين جنب بعض» اتشال نهائيًا — كل صفحة لوحدها تلقائي) */
  onInsert: () => void;
  /** تنزيل صفحات محددة (من… إلى…) — كل صفحة ملف صورة لوحدها مرتب بالأرقام */
  onDownloadImages: (from: number, to: number) => void;
  /** تنزيل صفحات محددة كملف PDF واحد مجمّع */
  onDownloadPdf: (from: number, to: number) => void;
  onClose: () => void;
}

export default function PdfUploadDialog({
  open,
  fileName,
  pageCount,
  loading,
  needPassword,
  wrongPassword,
  progress,
  onUnlock,
  onInsert,
  onDownloadImages,
  onDownloadPdf,
  onClose,
}: PdfUploadDialogProps) {
  /* حقل الباسورد uncontrolled بمفتاح مرتبط بالملف — بيفضّي لوحده لما الملف يتغير
   * من غير setState جوه effect (الـ lint بيمنعها) */
  const passInputRef = useRef<HTMLInputElement>(null);
  /* مدى التنزيل «من صفحة… لحد صفحة…» — القيم نصية عشان الحقل يفضل حر
   * والتحقق بيحصل قبل تفعيل الزراير. المُكوّن بيتركم من جديد مع كل ملف
   * (بالمفتاح في المستند الأب) فالقيم الافتراضية بترجع صح مع كل ملف */
  const [from, setFrom] = useState("1");
  const [to, setTo] = useState(String(Math.max(1, Math.min(pageCount, 10))));

  /* التحقق من مدى التنزيل: الرقمين جوه عدد الصفحات و«من» قبل «لحد» —
   * الزراير بتتقفل لحد ما المدى يبقى سليم */
  const fromNum = parseInt(from, 10);
  const toNum = parseInt(to, 10);
  const rangeValid =
    Number.isFinite(fromNum) &&
    Number.isFinite(toNum) &&
    fromNum >= 1 &&
    fromNum <= pageCount &&
    toNum >= fromNum &&
    toNum <= pageCount;

  useEffect(() => {
    if (!open || !needPassword || loading) return;
    // نجيب حقل الباسورد في الفوكس على طول — يكتب على طول من غير ما يدوس الأول
    const t = setTimeout(() => passInputRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [open, needPassword, loading, fileName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, loading, onClose]);

  if (!open) return null;

  const submitPassword = () => {
    const pass = passInputRef.current?.value.trim() ?? "";
    if (!pass) {
      passInputRef.current?.focus();
      return;
    }
    onUnlock(pass);
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 sm:px-7">
          <div className="flex items-start gap-2.5">
            {needPassword ? (
              <LockKeyhole className="mt-1 h-5 w-5 shrink-0 text-zinc-700" />
            ) : (
              <FileText className="mt-1 h-5 w-5 shrink-0 text-zinc-700" />
            )}
            <h2 className="text-[17px] font-black leading-relaxed text-zinc-900 sm:text-lg">
              {needPassword
                ? "الملف ده متأمن بباسورد:"
                : loading
                  ? "بنقرا الملف..."
                  : `تحب تعمل إيه بالملف؟ (${pageCount} ${pageCount === 1 ? "صفحة" : "صفحات"}):`}
            </h2>
          </div>
          <button
            onClick={onClose}
            disabled={loading}
            aria-label="إغلاق"
            className="shrink-0 rounded-full p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-40"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <p className="px-5 pt-2.5 text-[13px] font-semibold leading-relaxed text-zinc-500 sm:px-7">
          {needPassword
            ? `اكتب باسورد "${fileName}" وهنعرضه على طول — لو مش عارف الباسورد شيله من الملف الأصلي وارفعه تاني.`
            : loading
              ? `جاري قراءة "${fileName}" وتجهيز المحتوى...`
              : "اقراه في المحرر زي العادي — أو نزّل صفحاته على جهازك صور لوحدها أو ملف PDF واحد مجمّع"}
        </p>

        {/* password step */}
        {needPassword ? (
          <div className="px-5 py-6 sm:px-7">
            {wrongPassword && (
              <div className="mb-4 flex items-center gap-2.5 rounded-2xl border-2 border-red-200 bg-red-50 px-4 py-3 text-[13px] font-extrabold text-red-700">
                <TriangleAlert className="h-4.5 w-4.5 shrink-0" />
                الباسورد ده غلط — جرب تاني
              </div>
            )}
            <div className="flex items-center gap-2.5">
              <input
                key={`${fileName}-${needPassword ? "locked" : "normal"}-${loading ? "l" : "r"}`}
                ref={passInputRef}
                type="password"
                placeholder="اكتب باسورد الملف هنا"
                aria-label="باسورد الملف"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submitPassword();
                  }
                }}
                className="h-11 flex-1 rounded-2xl border-2 border-zinc-200 bg-white px-4 text-[15px] font-bold text-zinc-900 outline-none transition placeholder:font-semibold placeholder:text-zinc-400 focus:border-violet-400"
              />
              <button
                type="button"
                onClick={submitPassword}
                className="h-11 shrink-0 rounded-2xl bg-violet-600 px-6 text-[15px] font-black text-white shadow-md shadow-violet-600/20 transition hover:bg-violet-700 active:scale-[0.98]"
              >
                افتح الملف
              </button>
            </div>
          </div>
        ) : loading ? (
          <div className="flex flex-col items-center gap-3 py-14 text-zinc-500">
            <Loader2 className="h-7 w-7 animate-spin text-violet-600" />
            {progress.total > 0 ? (
              <>
                <span className="text-sm font-extrabold">
                  بنقرا صفحة {progress.done} من {progress.total}...
                </span>
                <div
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={progress.total}
                  aria-valuenow={progress.done}
                  className="h-2 w-3/5 overflow-hidden rounded-full bg-zinc-100"
                >
                  <div
                    className="h-full rounded-full bg-violet-600 transition-all duration-200"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((progress.done / progress.total) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </>
            ) : (
              <span className="text-sm font-extrabold">برجاء الانتظار...</span>
            )}
          </div>
        ) : (
          <div className="space-y-3.5 px-5 py-5 sm:px-7">
            {/* الخيار العادي — إدراج في المحرر: كل صفحة لوحدها تلقائي */}
            <button
              type="button"
              onClick={onInsert}
              className="group flex w-full items-center gap-4 rounded-2xl border-2 border-amber-200 bg-amber-50/50 px-4 py-4 text-right transition hover:-translate-y-0.5 hover:border-amber-400 hover:bg-amber-50 hover:shadow-lg hover:shadow-amber-600/10"
            >
              <LayoutPanelTop className="h-8 w-8 shrink-0 text-zinc-800" strokeWidth={1.8} />
              <span className="flex flex-col gap-1">
                <span className="text-[15px] font-black text-zinc-900">
                  اقرا الملف وحطه في المحرر (العادي)
                </span>
                <span className="text-xs font-semibold leading-relaxed text-zinc-500">
                  كل صفحة هتندخل لوحدها بالترتيب تلقائي — وبعد كل صفحة فقرة فاضية تكتب فيها تحت الصورة
                </span>
              </span>
            </button>

            {/* تنزيل كل الصفحات — كل صفحة صورة لوحدها */}
            <button
              type="button"
              onClick={() => onDownloadImages(1, pageCount)}
              className="group flex w-full items-center gap-4 rounded-2xl border-2 border-blue-200 bg-blue-50/50 px-4 py-4 text-right transition hover:-translate-y-0.5 hover:border-blue-400 hover:bg-blue-50 hover:shadow-lg hover:shadow-blue-600/10"
            >
              <ImageDown className="h-8 w-8 shrink-0 text-zinc-800" strokeWidth={1.8} />
              <span className="flex flex-col gap-1">
                <span className="text-[15px] font-black text-zinc-900">
                  نزّل كل الصفحات صور على الجهاز
                </span>
                <span className="text-xs font-semibold leading-relaxed text-zinc-500">
                  كل صفحة تنزل ملف صورة لوحدها — بالأرقام بالترتيب: صفحة 1، صفحة 2...
                </span>
              </span>
            </button>

            {/* تنزيل صفحات محددة — من صفحة لحد صفحة */}
            <div className="rounded-2xl border-2 border-violet-200 bg-violet-50/50 px-4 py-4">
              <div className="flex items-center gap-3">
                <Images className="h-7 w-7 shrink-0 text-zinc-800" strokeWidth={1.8} />
                <span className="flex flex-col gap-0.5">
                  <span className="text-[15px] font-black text-zinc-900">
                    نزّل صفحات محددة من الملف
                  </span>
                  <span className="text-xs font-semibold leading-relaxed text-zinc-500">
                    اكتب «من صفحة» و«لحد صفحة» — ونزّلهم صور لوحدها أو ملف PDF واحد
                  </span>
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <span className="text-[13px] font-black text-zinc-600">من صفحة</span>
                <input
                  type="number"
                  min={1}
                  max={pageCount}
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  aria-label="من صفحة"
                  className="h-10 w-24 rounded-xl border-2 border-zinc-200 bg-white px-3 text-center text-[15px] font-black text-zinc-900 outline-none transition focus:border-violet-400"
                />
                <span className="text-[13px] font-black text-zinc-600">لحد صفحة</span>
                <input
                  type="number"
                  min={1}
                  max={pageCount}
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  aria-label="لحد صفحة"
                  className="h-10 w-24 rounded-xl border-2 border-zinc-200 bg-white px-3 text-center text-[15px] font-black text-zinc-900 outline-none transition focus:border-violet-400"
                />
              </div>
              {!rangeValid && (
                <p className="mt-2 text-center text-[11.5px] font-extrabold leading-relaxed text-red-600">
                  اكتب رقمين جوه عدد صفحات الملف (1 إلى {pageCount}) — و«من صفحة» قبل «لحد صفحة»
                </p>
              )}
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!rangeValid}
                  onClick={() => onDownloadImages(fromNum, toNum)}
                  className="rounded-xl bg-blue-600 px-3 py-2.5 text-[13px] font-black text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  نزّلهم صور لوحدها
                </button>
                <button
                  type="button"
                  disabled={!rangeValid}
                  onClick={() => onDownloadPdf(fromNum, toNum)}
                  className="rounded-xl bg-violet-600 px-3 py-2.5 text-[13px] font-black text-white shadow-md shadow-violet-600/20 transition hover:bg-violet-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  نزّلهم ملف PDF واحد
                </button>
              </div>
            </div>
          </div>
        )}

        {/* footer */}
        <div className="px-5 pb-5 sm:px-7">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-full px-5 py-2 text-[13px] font-black text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-40"
          >
            إنهاء
          </button>
        </div>
      </div>
    </div>
  );
}
