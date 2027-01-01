"use client";

/* ============ بانل الـ AI — «انت فاهميني» ============
 * المستخدم بيكتب بالعربي العادي: «امسحلي الكلمه دي وحط الكلمه دي»،
 * «خلي الكلمه دي باللون الاصفر»، «شيل الخيار ده»، «حل الملف ده» —
 * والـ AI بينفّذ على المستند في المكان نفسه (حتى الصور) بدل ما
 * المستخدم يقعد يحدد ويكتب بإيده.
 * البانل عائم وينجرف لأي مكان من الهيدر بالماوس (المكان بيتحفظ)،
 * وبيفضل مفتوح عشان أوامر ورا بعض، والنتايج بتتعرض مرتبة:
 * أسطر ملخصة مرقمة + تفاصيل اللي اتنفذ فعلاً — والرجوع بزرار التراجع. */

import { useCallback, useEffect, useRef, useState } from "react";
import { GripVertical, Loader2, Send, Sparkles, X } from "lucide-react";

export interface AiTurnResult {
  say: string;
  /** ملخص مرتب سطر بسطر — بيظهر مرقم في البانل */
  lines?: string[];
  results: Array<{ ok: boolean; label: string }>;
}

interface Turn {
  role: "user" | "ai";
  text: string;
  lines?: string[];
  results?: Array<{ ok: boolean; label: string }>;
}

const EXAMPLES = [
  "امسح كلمة hello وحط مكانها hi",
  "خلي السؤال التاني كله باللون الأصفر",
  "شيل الخيار c) Expansion",
  "حل الملف ده",
];

const POS_KEY = "ai-panel-pos";

/** المكان المحفوظ للنافزة — بيتصلّح لو الشاشة تغيرت وعادت أصغر */
function restorePos(): { x: number; y: number } | null {
  try {
    const raw = localStorage.getItem(POS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as { x?: unknown; y?: unknown };
    if (typeof p.x !== "number" || typeof p.y !== "number") return null;
    return {
      x: Math.min(Math.max(8, p.x), Math.max(8, window.innerWidth - 140)),
      y: Math.min(Math.max(8, p.y), Math.max(8, window.innerHeight - 90)),
    };
  } catch {
    return null;
  }
}

export default function AiEditPanel({
  open,
  onClose,
  onSubmit,
  docName,
}: {
  open: boolean;
  onClose: () => void;
  /** بينفذ الأمر على المستند النشط — بيرمي Error برسالة عربية لو فشل */
  onSubmit: (
    prompt: string,
    history: Array<{ role: "user" | "assistant"; content: string }>
  ) => Promise<AiTurnResult>;
  /** اسم الملف المفتوح اللي الـ AI بيقراه — بيظهر في الهيدر */
  docName?: string;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /* مكان النافزة — null = الوضع الافتراضي (تحت شمال)، وغير كده المكان المحفوظ */
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    dx: number;
    dy: number;
    w: number;
    h: number;
  } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  /* فتح البانل = الكتابة جاهزة على طول + استرجاع آخر مكان محفوظ */
  useEffect(() => {
    if (open) {
      setPos(restorePos());
      const t = setTimeout(() => inputRef.current?.focus(), 120);
      return () => clearTimeout(t);
    }
    setBusy(false);
    setError("");
  }, [open]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, busy]);

  /* Esc يقفل البانل — بس ما يسرقش الاختصارات وأنت بتكتب */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  /* ---------- السحب: هد الهيدر بيدخل النافزة لأي مكان في الشاشة ---------- */
  const clampPos = useCallback((x: number, y: number) => {
    const w = panelRef.current?.offsetWidth ?? 400;
    const h = panelRef.current?.offsetHeight ?? 480;
    return {
      x: Math.min(Math.max(6, x), Math.max(6, window.innerWidth - w - 6)),
      y: Math.min(Math.max(6, y), Math.max(6, window.innerHeight - Math.min(h, 120) - 6)),
    };
  }, []);

  const onHeaderDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const el = panelRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    dragRef.current = {
      dx: e.clientX - r.left,
      dy: e.clientY - r.top,
      w: r.width,
      h: r.height,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    e.preventDefault();
  };

  const onHeaderMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setPos(clampPos(e.clientX - d.dx, e.clientY - d.dy));
  };

  const onHeaderUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    setPos((p) => {
      if (p) {
        try {
          localStorage.setItem(POS_KEY, JSON.stringify(p));
        } catch {
          /* التخزين ممكن يكون مقفول — مش مشكلة، المكان بيفضل للجلسة */
        }
      }
      return p;
    });
  };

  if (!open) return null;

  const send = async (raw?: string) => {
    const prompt = (raw ?? value).trim();
    if (!prompt || busy) return;
    setValue("");
    setError("");
    setTurns((t) => [...t, { role: "user", text: prompt }]);
    setBusy(true);
    try {
      const history = turns
        .filter((t) => t.role === "user" || t.role === "ai")
        .slice(-4)
        .map((t) => ({
          role: t.role === "user" ? ("user" as const) : ("assistant" as const),
          content: t.results?.length
            ? `${t.text} → ${t.results.map((r) => `${r.ok ? "تم" : "مش لاقي"}: ${r.label}`).join("؛ ")}`
            : t.text,
        }));
      const res = await onSubmit(prompt, history);
      setTurns((t) => [
        ...t,
        { role: "ai", text: res.say, lines: res.lines, results: res.results },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حصلت مشكلة — جرب تاني");
    } finally {
      setBusy(false);
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  };

  return (
    <div
      ref={panelRef}
      dir="rtl"
      data-ai-panel=""
      style={pos ? { left: pos.x, top: pos.y, bottom: "auto" } : undefined}
      className={`fixed bottom-4 left-4 z-[125] flex max-h-[min(560px,calc(100dvh-90px))] w-[400px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900/97 text-zinc-100 shadow-2xl backdrop-blur ${
        dragging ? "select-none" : ""
      }`}
      role="dialog"
      aria-label="مساعد الـ AI لتعديل المستند"
    >
      {/* الهيدر — مقبض السحب */}
      <div
        onPointerDown={onHeaderDown}
        onPointerMove={onHeaderMove}
        onPointerUp={onHeaderUp}
        onPointerCancel={onHeaderUp}
        className={`flex touch-none items-center gap-2 border-b border-zinc-700/70 bg-gradient-to-l from-fuchsia-600/25 to-violet-600/25 px-2.5 py-2.5 ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
        title="اسحب من هنا عشان تنقل النافزة لأي مكان"
      >
        <GripVertical
          aria-hidden
          className="h-4.5 w-4.5 shrink-0 text-zinc-400"
        />
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-fuchsia-500/25 text-fuchsia-300">
          <Sparkles className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-extrabold leading-tight">AI — عدّل المستند بالكلام</div>
          <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] leading-tight text-zinc-400">
            <span className="shrink-0">بيقرا من الملف المفتوح:</span>
            <span className="truncate font-bold text-fuchsia-300">
              {docName || "المستند المفتوح"}
            </span>
          </div>
        </div>
        <button
          type="button"
          title="اقفل البانل"
          aria-label="اقفل بانل الـ AI"
          onClick={onClose}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 transition hover:bg-zinc-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* المحادثة */}
      <div ref={listRef} className="sb-noscroll flex-1 space-y-2.5 overflow-y-auto px-3 py-2.5">
        {turns.length === 0 && !busy && (
          <div className="space-y-2 pt-1">
            <p className="text-[12.5px] leading-relaxed text-zinc-400">
              أنا بقرا الملف المفتوح نفسه (نصه وصوره) — قولي عايز إيه وأنا هفهمك، والتعديل بيتطبق في الملف نفسه على طول:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => void send(ex)}
                  className="rounded-full border border-zinc-600 bg-zinc-800/80 px-2.5 py-1 text-[11.5px] font-bold text-zinc-300 transition hover:border-fuchsia-500/60 hover:bg-fuchsia-500/15 hover:text-fuchsia-200"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={t.role === "user" ? "flex justify-start" : "flex justify-end"}>
            <div
              className={`max-w-[94%] rounded-xl px-2.5 py-1.5 text-[12.5px] leading-relaxed ${
                t.role === "user"
                  ? "bg-zinc-800 font-bold text-zinc-200"
                  : "bg-fuchsia-500/15 text-fuchsia-100"
              }`}
            >
              {t.text && (
                <div className="whitespace-pre-wrap font-bold">{t.text}</div>
              )}
              {/* الملخص المرتب — سطر بسطر، كل سطر لوحده وبتوجيه تلقائي
                * عشان الأجوبة الإنجليزي تظهر LTR والعربي RTL من غير لخبطة */}
              {t.lines && t.lines.length > 0 && (
                <ol className="mt-1.5 space-y-1">
                  {t.lines.map((ln, j) => (
                    <li
                      key={j}
                      dir="auto"
                      className="flex items-start gap-1.5 rounded-lg bg-zinc-900/70 px-2 py-1 text-[11.5px] leading-relaxed text-zinc-100"
                    >
                      <span
                        aria-hidden
                        className="mt-[1px] shrink-0 font-extrabold text-fuchsia-400"
                      >
                        {j + 1}.
                      </span>
                      <span className="min-w-0 flex-1 break-words">{ln}</span>
                    </li>
                  ))}
                </ol>
              )}
              {t.results && t.results.length > 0 && (
                <ul
                  className={`mt-1.5 space-y-1 border-t border-fuchsia-500/25 pt-1.5 ${
                    t.lines && t.lines.length > 0 ? "" : "mt-1.5"
                  }`}
                >
                  {t.results.map((r, j) => (
                    <li
                      key={j}
                      className={`flex items-start gap-1.5 text-[11.5px] ${
                        r.ok ? "text-emerald-300" : "text-amber-300"
                      }`}
                    >
                      <span aria-hidden>{r.ok ? "✅" : "⚠️"}</span>
                      <span className="min-w-0 flex-1">{r.label}</span>
                    </li>
                  ))}
                </ul>
              )}
              {t.role === "ai" && (!t.results || t.results.length === 0) && (
                <div className="mt-1 text-[11px] text-zinc-400">
                  مفيش تعديلات — لو النص مش موجود في المستند اكتبه بالحرف زي ما هو ظاهر
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-[12.5px] font-bold text-fuchsia-300">
            <Loader2 className="h-4 w-4 animate-spin" />
            الـ AI بيفكر وينفّذ...
          </div>
        )}
        {error && (
          <div className="rounded-lg bg-red-500/15 px-2.5 py-1.5 text-[12px] font-bold leading-relaxed text-red-300">
            {error}
          </div>
        )}
      </div>

      {/* الإدخال */}
      <div className="border-t border-zinc-700/70 bg-zinc-900/60 p-2">
        <div className="flex items-end gap-1.5">
          <textarea
            ref={inputRef}
            rows={2}
            value={value}
            placeholder="اكتب الأمر هنا... مثلاً: حل الملف ده — أو خلي كلمة كذا باللون الأصفر"
            className="max-h-28 min-h-[44px] flex-1 resize-none rounded-xl border border-zinc-600 bg-zinc-800 px-3 py-2 text-[12.5px] leading-relaxed text-zinc-100 outline-none transition placeholder:text-zinc-500 focus:border-fuchsia-500/70"
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button
            type="button"
            title="نفّذ الأمر"
            aria-label="نفّذ أمر الـ AI"
            disabled={busy || !value.trim()}
            onClick={() => void send()}
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-fuchsia-600 text-white shadow transition hover:bg-fuchsia-500 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
        <div className="mt-1 px-0.5 text-[10.5px] leading-snug text-zinc-500">
          اسحب النافزة من الهيدر لأي مكان · Enter ينفّذ · Shift+Enter سطر جديد · التراجع بـ Ctrl+Z
        </div>
      </div>
    </div>
  );
}
