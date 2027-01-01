"use client";

import { useEffect } from "react";
import { Copy, Printer, Radical, X } from "lucide-react";
import { toast } from "sonner";
import { renderTexToHtml } from "@/lib/doc-utils";

/* ============ تلخيص المعادلات ============
 * زرار بيلف على المستند بيلقط كل معادلة وحلها — حتى لو بينهم كلام عادي —
 * ويفتحهم في صفحة نضيفة: المعادلة فوق وحلها تحتها، والكلام اللي ملوش لازمة بيتشال.
 *
 * بنوعين معادلات بيتلقطوا:
 * ١) معادلات KaTeX المدروجة من زرار المعادلات — بنمسكها من data-latex بتاعها
 *    ونعيد رسمها هنا بشكلها الجميل.
 * ٢) معادلات مكتوبة نص عادي زي «6x^2 - 7 = 0» أو «س + 3 = 5» — بتنلقط بالأنماط الرياضية.
 * سطور الحل (إذن، الناتج، ننقل، نقسم، مجال التحديد...) بتتلزق بالمعادلة اللي قبلها،
 * والكلام العامي اللي مفيهوش إشارة حل بيتشال من الملخص. */

export interface EqSeg {
  kind: "text" | "math";
  text: string;
  latex?: string;
}

export interface EqLine {
  kind: "eq" | "sol";
  segs: EqSeg[];
  plain: string;
  hasMathSpan: boolean;
}

export interface EqGroup {
  title: string;
  lines: EqLine[];
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const toAr = (n: number): string => String(n).replace(/\d/g, (d) => AR_DIGITS[+d]);

const hasArabic = (s: string): boolean => /[\u0600-\u06FF]/.test(s);

const eqWord = (n: number): string => {
  if (n === 0) return "مفيش معادلات";
  if (n === 1) return "معادلة واحدة";
  if (n === 2) return "معادلتين";
  if (n <= 10) return `${toAr(n)} معادلات`;
  return `${toAr(n)} معادلة`;
};

/* ---------- تصنيف السطور ---------- */

const MATH_CHARS_RE = /[0-9٠-٩=≈≠≤≥±√∛^²³⁴⁵⁶⁷⁸⁹⁰∑∫∏∞π×÷·→⇒+\-*/()[\]{}\\|٫:%]/;

function mathScore(plain: string): number {
  const s = plain.replace(/\s+/g, "");
  if (!s) return 0;
  let n = 0;
  for (const ch of s) if (MATH_CHARS_RE.test(ch)) n += 1;
  return n / s.length;
}

const HAS_EQUALS_RE = /[=≈≠≤≥]/;
const MATH_SYMBOLS_RE = /[±√∛^²³⁴⁵⁶⁷⁸⁹⁰∑∫∏×÷→⇒]/;
const PURE_MATH_RE = /^[0-9٠-٩\s.,+\-*/×÷=^√±(){}[\]|٫:]+$/;
const MATH_OP_RE = /[+\-*/×÷=^√±→⇒]/;
const TRIG_RE = /(?:جا|جتا|ظا|ظتا)\s*[\(0-9٠-٩]/;

function isEqLine(plain: string, hasMathSpan: boolean): boolean {
  if (hasMathSpan) return true;
  const t = plain.trim();
  if (t.length < 3 || t.length > 500) return false;
  const hasEquals = HAS_EQUALS_RE.test(t);
  const score = mathScore(t);
  if (hasEquals && score >= 0.45) return true;
  if (hasEquals && /[0-9٠-٩]/.test(t) && score >= 0.3) return true;
  if (MATH_SYMBOLS_RE.test(t) && score >= 0.5) return true;
  if (PURE_MATH_RE.test(t) && /[0-9٠-٩]/.test(t) && MATH_OP_RE.test(t)) return true;
  if (TRIG_RE.test(t)) return true;
  return false;
}

/* حدود الكلمة العربية — عشان «البسط» متتفكرش كـ «بسط» و«الحلوان» متتفكرش كـ «الحل» */
const AR_B = (w: string) => `(?<![\\u0600-\\u06FF])${w}(?![\\u0600-\\u06FF])`;

const SOL_START_RE = new RegExp(
  `^(?:${[
    "إذن", "اذن", "إذا", "اذا", "وبالتالي", "بالتالي", "لذلك", "من هنا",
    "وعليه", "نستنتج", "نلاحظ", "نرى", "يعني", "وهكذا",
  ]
    .map(AR_B)
    .join("|")})`
);
const SOL_WORDS_RE = new RegExp(
  `(?:${[
    "الناتج", "الجواب", "الحلول", "الحل", "نحصل", "نوجد", "نقسم", "نضرب",
    "نجمع", "نطرح", "ننقل", "نحسب", "نعوض", "نطبق", "نحل", "نحلل", "نتوصل",
    "نكتب", "يصبح", "مجال التعريف", "مجال التحديد", "المدى", "نطاق", "القيمة",
    "تكون", "يكون",
  ]
    .map(AR_B)
    .join("|")})`
);

function isSolLine(plain: string): boolean {
  const t = plain.trim();
  if (t.length < 2 || t.length > 300) return false;
  if (SOL_START_RE.test(t)) return true;
  if (SOL_WORDS_RE.test(t)) return true;
  return false;
}

const Q_START_RE = new RegExp(
  `^(?:س\\s*\\d|${[
    "سؤال", "السؤال", "مثال", "المثال", "تمرين", "التمرين", "مسألة", "المسألة",
    "مسأله", "تدريب", "التدريب", "واجب", "فرع", "الفرع", "أولًا", "أولا",
    "ثانيًا", "ثانيا", "ثالثًا", "ثالثا", "رابعًا", "رابعا",
  ]
    .map(AR_B)
    .join("|")})`
);
const Q_WORDS_RE = new RegExp(
  `(?:${[
    "أوجد", "اوجد", "جد", "احسب", "أحسب", "بسّط", "بسط", "حل", "حلل",
    "أثبت", "اثبت", "أكمل", "اكمل", "ما هو", "ما هي", "ما قيمة", "عرّف", "عرف",
    "أكتب", "اكتب", "رتّب", "رتب", "قارن", "أين",
  ]
    .map(AR_B)
    .join("|")}|\\b(?:Find|Solve|Simplify|Calculate|Evaluate|Determine|Domain)\\b)`
);
const NUM_START_RE = /^(?:\d{1,3}|[٠-٩]{1,3})\s*[).\-–:：]\s*/;
const Q_PREFIX_RE = /^(?:س|السؤال)\s*\d*\s*[).\-=–:：]?\s*/;

/** بداية مسألة جديدة — بتفصل المجموعات عن بعض (سؤال مرقّم أو كلمة سؤال واضحة) */
function isNewProblemStart(plain: string): boolean {
  const t = plain.trim();
  if (!t || t.length > 220) return false;
  if (Q_START_RE.test(t)) return true;
  if (NUM_START_RE.test(t) && Q_WORDS_RE.test(t)) return true;
  return false;
}

function isQuestionLine(plain: string): boolean {
  const t = plain.trim();
  if (!t || t.length > 220) return false;
  if (Q_START_RE.test(t)) return true;
  if (NUM_START_RE.test(t) && Q_WORDS_RE.test(t)) return true;
  if (Q_WORDS_RE.test(t) && !HAS_EQUALS_RE.test(t) && mathScore(t) < 0.3) return true;
  return false;
}

function cleanGroupTitle(plain: string): string | null {
  let t = plain.trim().replace(/[:：]\s*$/, "");
  const numM = t.match(NUM_START_RE);
  if (numM) t = t.slice(numM[0].length);
  t = t.replace(Q_PREFIX_RE, "").trim();
  if (!t) return null;
  if (t.length > 80) t = `${t.slice(0, 77)}…`;
  return t;
}

/** «حل المعادلة: 2x+1=5» → العنوان «حل المعادلة» بدل رقم بارد */
function titleFromEqLine(plain: string): string | null {
  const t = plain.trim().replace(NUM_START_RE, "").replace(Q_PREFIX_RE, "");
  const m = t.match(/^([^0-9٠-٩A-Za-z=±√^]{2,40}?[\u0600-\u06FF]{2,}[^0-9٠-٩A-Za-z=±√^]{0,10})/);
  if (!m) return null;
  const prefix = m[1].replace(/[:：،.\s]+$/, "").trim();
  return prefix.length >= 4 ? prefix : null;
}

/* ---------- سحب الفقرات من المحتوى ---------- */

const BLOCK_TAGS = new Set([
  "P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "BLOCKQUOTE", "TD", "TH", "PRE", "FIGCAPTION",
]);

function collectBlocks(root: HTMLElement): HTMLElement[] {
  const blocks: HTMLElement[] = [];
  const walk = (el: HTMLElement) => {
    const blockKids = Array.from(el.children).filter((c) =>
      BLOCK_TAGS.has(c.tagName)
    ) as HTMLElement[];
    if (blockKids.length === 0) {
      blocks.push(el);
      return;
    }
    const directText = Array.from(el.childNodes).some(
      (n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== ""
    );
    if (directText) blocks.push(el);
    blockKids.forEach(walk);
  };
  walk(root);
  return blocks;
}

function buildSegs(block: HTMLElement): EqSeg[] {
  const segs: EqSeg[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      const t = node.textContent ?? "";
      if (t) segs.push({ kind: "text", text: t });
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    if (el.tagName === "BR") {
      segs.push({ kind: "text", text: " " });
      return;
    }
    if (el.classList.contains("math-rendered")) {
      const latex = (el.getAttribute("data-latex") ?? "").trim();
      const vis = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      segs.push({ kind: "math", text: vis || latex, latex });
      return;
    }
    if (el.tagName === "IMG" || el.tagName === "SVG") return;
    el.childNodes.forEach(walk);
  };
  block.childNodes.forEach(walk);
  return segs;
}

/* ---------- المجمّع: بيمشى على الفقرات ويرصّ المعادلة وحلها تحت بعض ---------- */

export function extractEquationGroupsFromEl(root: HTMLElement | null): EqGroup[] {
  if (!root) return [];
  const groups: { title: string; lines: EqLine[]; eqCount: number }[] = [];
  let cur: { title: string; lines: EqLine[]; eqCount: number } | null = null;
  let autoNum = 0;
  let gap = 0;
  /* سطور شرح قصيرة بينتهي بعلامة «:» وقعة بين المعادلة وحلها (زي «عوامل البسط فرق مربعين:»)
   * بنحتفظ بيها مؤقتًا ونلزقها بالمجموعة أول ما نلاقي المعادلة أو الحل اللي بعدها —
   * أما الكلام العامي الطويل فبيتفصل خالص زي ما المستخدم طلب */
  let pending: { segs: EqSeg[]; plain: string; hasMathSpan: boolean }[] = [];

  const commit = () => {
    if (cur && cur.lines.length > 0) groups.push(cur);
    cur = null;
  };
  const open = (title: string | null): { title: string; lines: EqLine[]; eqCount: number } => {
    autoNum += 1;
    const g = { title: title?.trim() ? title : `معادلة ${toAr(autoNum)}`, lines: [], eqCount: 0 };
    cur = g;
    return g;
  };
  const flushPending = (g: { lines: EqLine[] } | null) => {
    if (g) {
      for (const p of pending) {
        g.lines.push({ kind: "sol", segs: p.segs, plain: p.plain, hasMathSpan: p.hasMathSpan });
      }
    }
    pending = [];
  };

  for (const block of collectBlocks(root)) {
    const segs = buildSegs(block);
    const plain = segs
      .map((s) => s.text)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (!plain) continue; // فقرة فاضية أو صورة — مبتقطعش السلسلة بين المعادلة وحلها
    const hasMathSpan = segs.some((s) => s.kind === "math");
    const eq = isEqLine(plain, hasMathSpan);
    const sol = !eq && isSolLine(plain);
    const q = !eq && !sol && isQuestionLine(plain);

    if (eq) {
      flushPending(cur); // خطوات شرح وقعت قبل المعادلة دي — بتكمل مجموعتها
      if (!cur || gap >= 3 || isNewProblemStart(plain)) {
        commit();
        cur = open(cleanGroupTitle(plain) ?? titleFromEqLine(plain));
      }
      cur.lines.push({ kind: "eq", segs, plain, hasMathSpan });
      cur.eqCount += 1;
      gap = 0;
    } else if (q) {
      flushPending(cur); // الكلام القصير اللي فات يكمّل المجموعة اللي قبله
      commit();
      cur = open(cleanGroupTitle(plain));
      gap = 0;
    } else if (sol) {
      if (cur) {
        flushPending(cur);
        cur.lines.push({ kind: "sol", segs, plain, hasMathSpan });
        gap = 0;
      } else {
        // حل جه بعد كلام كتير — نرجع نلزقه بآخر مجموعة فيها معادلة
        const last = [...groups].reverse().find((g) => g.eqCount > 0);
        if (last) last.lines.push({ kind: "sol", segs, plain, hasMathSpan });
      }
    } else {
      if (cur) {
        gap += 1;
        if (/[:：]\s*$/.test(plain) && plain.length <= 80) {
          pending.push({ segs, plain, hasMathSpan });
        }
        if (gap >= 3) {
          commit();
          pending = [];
        }
      }
    }
  }
  commit();

  return groups.map((g) => ({ title: g.title, lines: g.lines }));
}

/* ---------- صفحة العرض ---------- */

const SUP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
  "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
};

const prettyText = (t: string): string =>
  t
    .replace(/\^\((\d+)\)/g, (_, d: string) => Array.from(d).map((c) => SUP[c] ?? c).join(""))
    .replace(/\^(\d)/g, (_, d: string) => SUP[d] ?? d)
    .replace(/\bsqrt\s*\(/g, "√(")
    .replace(/\bsqrt\b/g, "√");

function EqSegView({ seg }: { seg: EqSeg }) {
  if (seg.kind === "math" && seg.latex) {
    return (
      <span
        dir="ltr"
        className="inline-block"
        dangerouslySetInnerHTML={{ __html: renderTexToHtml(seg.latex, false) }}
      />
    );
  }
  return <span>{prettyText(seg.text)}</span>;
}

function EqLineView({ line }: { line: EqLine }) {
  const rtl = hasArabic(line.plain);
  if (line.kind === "eq") {
    return (
      <li className="flex items-start gap-2">
        <span className="mt-1.5 shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-black text-violet-700">
          معادلة
        </span>
        <div
          dir={rtl ? "rtl" : "ltr"}
          className={`min-w-0 flex-1 text-[17px] font-bold text-zinc-900 ${rtl ? "leading-8" : "text-center"}`}
          style={rtl ? undefined : { fontFamily: 'Georgia, "Times New Roman", serif' }}
        >
          {line.segs.map((s, i) => (
            <EqSegView key={i} seg={s} />
          ))}
        </div>
      </li>
    );
  }
  return (
    <li className="flex items-start gap-2">
      <span className="mt-1 shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-700">
        حل
      </span>
      <p className="min-w-0 flex-1 text-[14.5px] font-bold leading-7 text-zinc-600">
        {prettyText(line.plain)}
      </p>
    </li>
  );
}

/* طباعة الصفحة: الملخص بس هو اللي يتبان من غير الشريط ولا الزراير */
const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  [data-eq-print], [data-eq-print] * { visibility: visible !important; }
  [data-eq-print] { position: fixed !important; inset: 0 !important; overflow: visible !important; background: #fff !important; }
  [data-eq-noprint] { display: none !important; }
  [data-eq-print] article { break-inside: avoid; box-shadow: none !important; }
}
`;

interface EquationsSummaryProps {
  open: boolean;
  docTitle: string;
  groups: EqGroup[];
  onClose: () => void;
}

export default function EquationsSummaryOverlay({
  open,
  docTitle,
  groups,
  onClose,
}: EquationsSummaryProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const totalEq = groups.reduce(
    (a, g) => a + g.lines.filter((l) => l.kind === "eq").length,
    0
  );

  const copyAll = async () => {
    const txt = groups
      .map((g, i) => {
        const head = `${toAr(i + 1)}) ${g.title}`;
        const body = g.lines
          .map((l) => (l.kind === "eq" ? `المعادلة: ${l.plain}` : `الحل: ${l.plain}`))
          .join("\n");
        return `${head}\n${body}`;
      })
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(txt);
      toast.success("انسخته كله — المعادلات وحلولها جاهزة للصق");
    } catch {
      toast.error("مقدرش أنسخ، جرب تاني");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex flex-col bg-zinc-100"
      role="dialog"
      aria-label="صفحة تلخيص المعادلات"
    >
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />

      {/* راس الصفحة */}
      <header
        data-eq-noprint
        className="shrink-0 border-b border-zinc-200 bg-white px-3 py-2.5 shadow-sm sm:px-4"
      >
        <div className="mx-auto flex max-w-4xl items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-600">
            <Radical className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-extrabold text-zinc-900">تلخيص المعادلات</h3>
            <p className="truncate text-[11px] font-bold text-zinc-400">
              من «{docTitle?.trim() ? docTitle : "بدون عنوان"}» — {eqWord(totalEq)}
            </p>
          </div>
          {groups.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => void copyAll()}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-zinc-200 px-3 text-[12px] font-extrabold text-zinc-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
              >
                <Copy className="h-3.5 w-3.5" />
                نسخ
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-zinc-200 px-3 text-[12px] font-extrabold text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50"
              >
                <Printer className="h-3.5 w-3.5" />
                طباعة
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق صفحة التلخيص"
            title="إغلاق (أو دوس Escape)"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* جسم الصفحة: كل معادلة في كارت وحلها تحتها */}
      <div data-eq-print className="nice-scroll flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6">
        <div className="mx-auto max-w-4xl">
          {groups.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-zinc-200 bg-white px-6 py-14 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-50 text-violet-400">
                <Radical className="h-7 w-7" />
              </span>
              <p className="text-[16px] font-extrabold text-zinc-700">
                ملقيتش معادلات في المستند ده
              </p>
              <p className="max-w-md text-[13px] font-bold leading-7 text-zinc-400">
                اكتب المعادلة وحلها تحتها في سطور — زي «6x^2 - 7 = 0» وبعدها «x = 3» —
                أو درج معادلات جاهزة من زرار المعادلات، وبعدين دوس زرار التلخيص تاني
                وهنجمعلك كل معادلة وحلها تحت بعض
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groups.map((g, i) => {
                const nEq = g.lines.filter((l) => l.kind === "eq").length;
                return (
                  <article
                    key={i}
                    className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-[0_2px_16px_rgba(0,0,0,0.05)] sm:p-5"
                  >
                    <div className="mb-3 flex items-center gap-2.5 border-b border-dashed border-zinc-200 pb-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-600 text-[12px] font-black text-white">
                        {toAr(i + 1)}
                      </span>
                      <h4 className="min-w-0 flex-1 truncate text-[14.5px] font-extrabold text-zinc-800">
                        {g.title}
                      </h4>
                      <span className="shrink-0 rounded-full bg-zinc-100 px-2.5 py-1 text-[10.5px] font-black text-zinc-500">
                        {eqWord(nEq)}
                      </span>
                    </div>
                    <ul className="space-y-2.5">
                      {g.lines.map((l, j) => (
                        <EqLineView key={j} line={l} />
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
