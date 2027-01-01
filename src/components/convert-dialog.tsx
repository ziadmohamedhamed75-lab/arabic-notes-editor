"use client";

/* حوار تحويل الملفات — ارفع أي ملف من جهازك وحوّله وانزله أي صيغة عايزها:
 * PDF / Word / PowerPoint / TXT / صور JPG أو PNG — كله محلي في المتصفح */

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FileUp, Loader2, RefreshCw, X } from "lucide-react";
import {
  availableTargets,
  convertFile,
  detectConvKind,
  TARGET_LABEL,
  type ConvDoc,
  type ConvTarget,
} from "@/lib/convert-core";

const KIND_LABEL: Record<string, string> = {
  pdf: "ملف PDF",
  docx: "ملف Word",
  pptx: "ملف PowerPoint",
  txt: "ملف نصي TXT",
  md: "ملف Markdown",
  html: "صفحة HTML",
  image: "صورة",
  unknown: "صيغة غير معروفة",
};

function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function ConvertFileDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<string>("unknown");
  const [target, setTarget] = useState<ConvTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setFile(null);
      setKind("unknown");
      setTarget(null);
      setBusy(false);
      setProgress("");
      setError("");
      setDragOver(false);
    }
  }, [open]);

  if (!open) return null;

  const pickFile = (f: File | null | undefined) => {
    if (!f) return;
    const k = detectConvKind(f.name, f.type);
    setFile(f);
    setKind(k);
    setError("");
    setTarget(null);
    if (k === "unknown") {
      setError("الصيغة دي مش مدعومة — جرّب PDF أو Word (.docx) أو PowerPoint (.pptx) أو TXT أو Markdown أو HTML أو صورة");
    }
  };

  const run = async () => {
    if (!file || !target || busy) return;
    setBusy(true);
    setError("");
    setProgress("بقرأ الملف...");
    try {
      const res = await convertFile(file, target, (msg) => setProgress(msg));
      toast.success(
        `اتحوّل ونزل على جهازك ✅ (${res.fileName}) — ${res.count > 1 ? `${res.count} صفحة/شريحة` : "صفحة واحدة"}`,
        { duration: 6000 }
      );
      onClose();
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "حصلت مشكلة في التحويل — جرب تاني");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const targets = availableTargets(kind as never);

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="تحويل الملفات"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        dir="rtl"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl"
      >
        {/* الهيدر */}
        <div className="flex items-center justify-between border-b border-zinc-100 bg-gradient-to-l from-sky-50 to-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white shadow">
              <RefreshCw className="h-4.5 w-4.5" strokeWidth={2.5} />
            </span>
            <div>
              <h2 className="text-[15px] font-black text-zinc-800">تحويل الملفات</h2>
              <p className="text-[11.5px] font-extrabold text-zinc-400">
                ارفع أي ملف وحوّله وانزله أي صيغة — من غير رفع لأي سيرفر
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="قفل حوار التحويل"
            disabled={busy}
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-600 disabled:opacity-40"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="px-5 py-4">
          {/* منطقة الرفع */}
          <div
            role="button"
            tabIndex={0}
            aria-label="ارفع ملف للتحويل — دوس أو اسحب الملف هنا"
            onClick={() => !busy && inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (!busy) inputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (!busy) pickFile(e.dataTransfer.files?.[0]);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition ${
              dragOver
                ? "border-sky-500 bg-sky-50"
                : file
                  ? "border-emerald-300 bg-emerald-50/60"
                  : "border-zinc-300 bg-zinc-50 hover:border-sky-400 hover:bg-sky-50/50"
            }`}
          >
            <FileUp
              className={`h-8 w-8 ${file ? "text-emerald-600" : "text-zinc-400"}`}
              strokeWidth={2}
            />
            {file ? (
              <>
                <p className="text-[13.5px] font-black text-zinc-700">
                  {file.name}
                </p>
                <p className="text-[11.5px] font-extrabold text-zinc-400">
                  {KIND_LABEL[kind] ?? kind} — {fmtSize(file.size)} · دوس لتغيير الملف
                </p>
              </>
            ) : (
              <>
                <p className="text-[13.5px] font-black text-zinc-600">
                  دوس هنا أو اسحب الملف وشيله جوه
                </p>
                <p className="text-[11.5px] font-extrabold text-zinc-400">
                  PDF · Word (.docx) · PowerPoint (.pptx) · TXT · Markdown · HTML · صور
                </p>
              </>
            )}
            <input
              ref={inputRef}
              type="file"
              className="hidden"
              accept=".pdf,.docx,.pptx,.txt,.md,.markdown,.html,.htm,.png,.jpg,.jpeg,.webp,.gif,.bmp"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
          </div>

          {/* اختيار الصيغة */}
          {file && kind !== "unknown" && (
            <div className="mt-4">
              <p className="mb-2 text-[12.5px] font-black text-zinc-600">
                عايز تحوّله لإيه؟
              </p>
              <div className="grid grid-cols-3 gap-2">
                {targets.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={target === t}
                    onClick={() => setTarget(t)}
                    className={`rounded-xl border px-3 py-2.5 text-[13px] font-black transition ${
                      target === t
                        ? "border-sky-600 bg-sky-600 text-white shadow"
                        : "border-zinc-200 bg-white text-zinc-600 hover:border-sky-300 hover:bg-sky-50"
                    }`}
                  >
                    {TARGET_LABEL[t]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* الخطأ */}
          {error && (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] font-extrabold leading-5 text-red-700">
              {error}
            </p>
          )}

          {/* زرار التحويل */}
          <button
            type="button"
            disabled={!file || !target || busy}
            onClick={() => void run()}
            className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 text-[14px] font-black text-white shadow transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? (
              <>
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
                {progress || "بتحوّل..."}
              </>
            ) : (
              <>
                <RefreshCw className="h-4.5 w-4.5" strokeWidth={2.5} />
                حوّل وانزّل
              </>
            )}
          </button>
          <p className="mt-2.5 text-center text-[11px] font-extrabold leading-4 text-zinc-400">
            PDF وWord وPowerPoint بيتحولوا نص وصور قابلين للتعديل — الصور بتطلع صفحة صفحة ولو
            أكتر من صفحة بتنزل في ملف ZIP واحد
          </p>
        </div>
      </div>
    </div>
  );
}

/* ConvDoc مستورد عشان النوع يفضل متاح للواجهة المستقبلية */
export type { ConvDoc };
