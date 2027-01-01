"use client";

import { useEffect, useState } from "react";
import { Check, FileText, FolderOpen, Loader2, X } from "lucide-react";
import { listDocsFull, type StoredDoc } from "@/lib/doc-utils";

/* ============ صفحة «اختيار مكان الصور» ============
 * المستخدم بيحدد من هنا مرة واحدة الملف اللي سكرين شوت يوتيوب هيتحط فيه
 * تلقائي — الاختيار بيتسجل ويقعد محفوظ حتى بعد إغلاق البرنامج،
 * ولو عايز يغير المكان يدوس تاني على الزرار ويختار ملف تاني. */

interface ShotDestDialogProps {
  open: boolean;
  /** الملف المختار حاليًا (لو موجود) — بيتعلم عليه */
  currentId: string | null;
  onPick: (id: string, title: string) => void;
  onClose: () => void;
}

export default function ShotDestDialog({
  open,
  currentId,
  onPick,
  onClose,
}: ShotDestDialogProps) {
  const [docs, setDocs] = useState<StoredDoc[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void listDocsFull().then((list) => {
      if (alive) setDocs(list);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-sm">
      <div className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 sm:px-7">
          <div className="flex items-start gap-2.5">
            <FolderOpen className="mt-1 h-5 w-5 shrink-0 text-zinc-700" />
            <div>
              <h2 className="text-[17px] font-black leading-relaxed text-zinc-900 sm:text-lg">
                اختيار مكان الصور
              </h2>
              <p className="mt-0.5 text-[12.5px] font-semibold leading-relaxed text-zinc-500">
                اختار الملف اللي سكرين شوت الفيديو هيتحط فيه{" "}
                <span className="font-black text-zinc-700">تلقائي وعلطول</span> —
                وبعد ما تختار مرة، كل سكرين بعد كده هتروح له لوحده
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="إغلاق"
            className="shrink-0 rounded-full p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* قايمة الملفات */}
        <div className="nice-scroll mt-4 min-h-0 flex-1 overflow-y-auto px-5 pb-2 sm:px-7">
          {docs === null ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[13px] font-bold text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              بيجيب الملفات…
            </div>
          ) : docs.length === 0 ? (
            <div className="py-10 text-center">
              <FileText className="mx-auto h-10 w-10 text-zinc-300" />
              <p className="mt-3 text-[13.5px] font-bold leading-relaxed text-zinc-500">
                مفيش ملفات لسه — اعمل ملف جديد من القايمة الجانبية الأول
                وبعدين اختاره من هنا
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {docs.map((d) => {
                const selected = d.id === currentId;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onPick(d.id, d.title)}
                    className={`flex w-full items-center gap-3 rounded-2xl border-2 px-3.5 py-3 text-right transition ${
                      selected
                        ? "border-violet-400 bg-violet-50 shadow-sm shadow-violet-600/10"
                        : "border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50"
                    }`}
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        selected ? "bg-violet-600 text-white" : "bg-zinc-100 text-zinc-500"
                      }`}
                    >
                      <FileText className="h-4.5 w-4.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-black text-zinc-900">
                        {d.title.trim() || "بدون عنوان"}
                      </span>
                      <span className="block text-[11.5px] font-semibold text-zinc-400">
                        آخر تعديل: {new Date(d.updatedAt).toLocaleString("ar-EG")}
                      </span>
                    </span>
                    {selected && (
                      <span className="flex shrink-0 items-center gap-1 rounded-full bg-violet-600 px-2 py-0.5 text-[10.5px] font-black text-white">
                        <Check className="h-3 w-3" />
                        المكان الحالي
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* footer */}
        <div className="border-t border-zinc-100 px-5 py-3.5 sm:px-7">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-5 py-2 text-[13px] font-black text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
