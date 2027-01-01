"use client";

import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  FileText,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  NotebookPen,
  Check,
  X,
  Undo2,
} from "lucide-react";
import { formatRelativeTime, type StoredDoc, type TrashedDoc } from "@/lib/doc-utils";

/* ============ قايمة المستندات — تضيف وتسمي وتعدل الاسم وتمسح براحتك
 * تغيير الاسم بيحصل في نفس المكان بالظبط (حقل صغير مكان الاسم)
 * من غير أي نافذة منبثقة — زي ما المستخدم طلب بالظبط ============ */

interface DocsSidebarProps {
  docs: StoredDoc[];
  currentId: string;
  open: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, newTitle: string) => void;
  onDelete: (id: string) => void;
  /* المحذوفات: المستندات الممسوحة — بتترجع بزرار ومش بتتمسح نهائي غير بتأكيد */
  trash: TrashedDoc[];
  onRestoreDoc: (id: string) => void;
  onDeleteForever: (id: string) => void;
}

export default function DocsSidebar({
  docs,
  currentId,
  open,
  onToggle,
  onSelect,
  onNew,
  onRename,
  onDelete,
  trash,
  onRestoreDoc,
  onDeleteForever,
}: DocsSidebarProps) {
  // التسمية في نفس المكان: المستند اللي بنعدل اسمه دلوقتي + قيمة الحقل
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);
  // قايمة المحذوفات — بتفتح وتقفل بزرار واحد
  const [trashOpen, setTrashOpen] = useState(false);

  // أول ما التسمية تفتح — نحدد الكلام كله عشان تكتب على طول من غير ما تمسح بإيدك
  useEffect(() => {
    if (renamingId) {
      const t = setTimeout(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      }, 30);
      return () => clearTimeout(t);
    }
  }, [renamingId]);

  const startRename = (d: StoredDoc) => {
    setRenamingId(d.id);
    setRenameVal(d.title ?? "");
  };

  const commitRename = () => {
    if (!renamingId) return;
    const id = renamingId;
    const val = renameVal.trim();
    setRenamingId(null);
    setRenameVal("");
    const original = docs.find((x) => x.id === id)?.title ?? "";
    // مفيش تغيير حقيقي؟ من غير حفظ ولا إشعار — مفيش لغبطة
    if (val === original.trim()) return;
    onRename(id, val);
  };

  const cancelRename = () => {
    setRenamingId(null);
    setRenameVal("");
  };

  // سهم القايمة لما تكون مقفولة — زرار صغير وشيك فوق في اليمين
  if (!open) {
    return (
      <button
        type="button"
        title="افتح قايمة المستندات — أضيف أو أفتح أي مستند"
        aria-label="افتح قايمة المستندات"
        onClick={onToggle}
        className="fixed right-2.5 top-2.5 z-[70] inline-flex h-7 items-center gap-1 rounded-full border border-zinc-200 bg-white/95 px-2 text-zinc-600 shadow-md shadow-zinc-900/10 backdrop-blur transition hover:scale-[1.06] hover:text-zinc-900"
      >
        <NotebookPen className="h-3.5 w-3.5 text-violet-600" />
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
    );
  }

  return (
    <aside
      className="fixed bottom-0 right-0 top-0 z-[70] flex w-64 flex-col border-l border-zinc-200 bg-white shadow-[-8px_0_30px_rgba(0,0,0,0.08)]"
      aria-label="قايمة المستندات"
    >
      {/* راس القايمة */}
      <div className="flex shrink-0 items-center justify-between gap-1 px-3.5 pb-2 pt-3">
        <span className="text-[13.5px] font-black text-zinc-900">مستنداتي</span>
        <button
          type="button"
          title="اقفل القايمة"
          aria-label="اقفل قايمة المستندات"
          onClick={onToggle}
          className="rounded-full p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* زرار مستند جديد */}
      <div className="shrink-0 px-3 pb-2">
        <button
          type="button"
          onClick={onNew}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-violet-600 text-[12.5px] font-extrabold text-white shadow-sm shadow-violet-600/25 transition hover:bg-violet-500"
        >
          <Plus className="h-4 w-4" />
          مستند جديد
        </button>
      </div>

      {/* لستة المستندات — مرتبة حسب تاريخ إضافتها */}
      <div className="sb-noscroll flex-1 overflow-y-auto px-2.5 pb-3">
        {docs.length === 0 ? (
          <p className="px-2 pt-6 text-center text-[12px] font-bold leading-relaxed text-zinc-400">
            مفيش مستندات محفوظة لسه — دوس «مستند جديد» وابدأ اكتب،
            وكل حاجة بتتحفظ لوحدها هنا.
          </p>
        ) : (
          docs.map((d) => {
            const active = d.id === currentId;
            const isRenaming = renamingId === d.id;
            if (isRenaming) {
              // ✅ التسمية في نفس المكان: حقل صغير مكان اسم المستند بالظبط
              return (
                <div
                  key={d.id}
                  className="mb-1 rounded-xl border border-violet-300 bg-violet-50 px-2 py-2"
                >
                  <input
                    ref={renameInputRef}
                    value={renameVal}
                    onChange={(e) => setRenameVal(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitRename();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        cancelRename();
                      }
                    }}
                    onBlur={commitRename}
                    placeholder="اكتب اسم المستند..."
                    aria-label="اسم المستند"
                    spellCheck={false}
                    className="h-8 w-full rounded-lg border border-violet-300 bg-white px-2.5 text-[12.5px] font-extrabold text-zinc-800 outline-none transition placeholder:font-semibold placeholder:text-zinc-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
                  />
                  <div className="mt-1.5 flex items-center justify-between px-0.5">
                    <span className="text-[10px] font-bold text-violet-500">
                      Enter يحفظ — Esc يلغي
                    </span>
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        title="احفظ الاسم"
                        aria-label="احفظ الاسم"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={commitRename}
                        className="rounded-full bg-violet-600 p-1 text-white transition hover:bg-violet-500"
                      >
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </button>
                      <button
                        type="button"
                        title="إلغاء"
                        aria-label="إلغاء تغيير الاسم"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={cancelRename}
                        className="rounded-full border border-zinc-200 bg-white p-1 text-zinc-500 transition hover:bg-zinc-50"
                      >
                        <X className="h-3 w-3" strokeWidth={3} />
                      </button>
                    </span>
                  </div>
                </div>
              );
            }
            return (
              <div
                key={d.id}
                className={`group relative mb-1 rounded-xl border px-2.5 py-2 transition ${
                  active
                    ? "border-violet-200 bg-violet-50"
                    : "border-transparent hover:border-zinc-200 hover:bg-zinc-50"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(d.id)}
                  className="block w-full text-right"
                  title={d.title ? `افتح «${d.title}»` : "افتح المستند"}
                >
                  <span className="flex items-start gap-2">
                    <FileText
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        active ? "text-violet-600" : "text-zinc-400"
                      }`}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-[12.5px] font-extrabold ${
                          active ? "text-violet-800" : "text-zinc-700"
                        }`}
                      >
                        {d.title?.trim() ? d.title : "بدون عنوان"}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] font-bold text-zinc-400">
                        {formatRelativeTime(d.updatedAt)}
                      </span>
                    </span>
                  </span>
                </button>
                {/* زراير التعديل والمسح — على الموبايل والتاتش ظاهرة دايمًا (الموبايل مافيهوش
                 * hover فكانوا مش بيظهروا خالص — طلب المستخدم)، وعلى الديسكتوب ببيان مع الماوس */}
                <span className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-white/95 p-0.5 shadow-sm ring-1 ring-zinc-100 opacity-100 transition [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100">
                  <button
                    type="button"
                    title="عدل اسم المستند هنا في نفس المكان"
                    aria-label="عدل اسم المستند"
                    onClick={(e) => {
                      e.stopPropagation();
                      startRename(d);
                    }}
                    className="rounded-full p-1.5 text-zinc-400 transition hover:bg-violet-50 hover:text-violet-700 active:scale-90"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="امسح المستند"
                    aria-label="امسح المستند"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(d.id);
                    }}
                    className="rounded-full p-1.5 text-zinc-400 transition hover:bg-red-50 hover:text-red-600 active:scale-90"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* المحذوفات: المستندات الممسوحة — بتترجع بزرار ومش بتتمسح علطول */}
      {trash.length > 0 && (
        <div className="shrink-0 border-t border-zinc-100 px-2.5 pb-2 pt-1.5">
          <button
            type="button"
            onClick={() => setTrashOpen((v) => !v)}
            className="flex h-8 w-full items-center gap-1.5 rounded-lg px-1.5 text-[12px] font-extrabold text-zinc-500 transition hover:bg-zinc-50 hover:text-zinc-700"
            title="المستندات اللي مسحتها — بتترجع بزرار واحد، والمسح النهائي من هنا برضه"
            aria-expanded={trashOpen}
          >
            <Trash2 className="h-3.5 w-3.5 text-zinc-400" />
            <span>المحذوفات</span>
            <span className="min-w-[18px] rounded-full bg-zinc-100 px-1.5 text-center text-[10.5px] leading-4 text-zinc-500">
              {trash.length}
            </span>
            <ChevronDown
              className={`ms-auto h-3.5 w-3.5 text-zinc-400 transition-transform ${trashOpen ? "rotate-180" : ""}`}
            />
          </button>
          {trashOpen && (
            <div className="mt-1 max-h-52 space-y-1 overflow-y-auto nice-scroll">
              {trash.map((t) => (
                <div
                  key={t.id}
                  className="rounded-lg border border-zinc-100 bg-zinc-50/70 px-2 py-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11.5px] font-extrabold text-zinc-500">
                        {t.title?.trim() ? t.title : "بدون عنوان"}
                      </span>
                      <span className="block text-[10px] font-bold text-zinc-400">
                        اتمسح {formatRelativeTime(t.deletedAt)}
                      </span>
                    </span>
                    <button
                      type="button"
                      title="رجّع المستند — بيرجع في القايمة بمحتواه كله"
                      aria-label="رجّع المستند من المحذوفات"
                      onClick={() => onRestoreDoc(t.id)}
                      className="rounded-full bg-white p-1.5 text-zinc-400 shadow-sm transition hover:bg-emerald-50 hover:text-emerald-600 active:scale-90"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="امسح نهائي — مش هيرجع بعد كده"
                      aria-label="امسح المستند نهائيًا"
                      onClick={() => onDeleteForever(t.id)}
                      className="rounded-full bg-white p-1.5 text-zinc-400 shadow-sm transition hover:bg-red-50 hover:text-red-600 active:scale-90"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <p className="px-1 pt-0.5 text-[9.5px] font-bold leading-relaxed text-zinc-400">
                اللي في المحذوفات بيفضل ممكن ترجعه لمدة شهر، وبعد كده بيتمسح لوحده.
              </p>
            </div>
          )}
        </div>
      )}

      <p className="shrink-0 border-t border-zinc-100 px-3.5 py-2 text-[10.5px] font-bold leading-relaxed text-zinc-400">
        كل مستند بيتحفظ لوحده — تقدر ترجع لأي واحد في أي وقت.
      </p>
    </aside>
  );
}
