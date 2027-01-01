/* ============ تنضيف النصوص المشتركة (سيرفر + عميل) ============
 * الـ AI ساعات بيكتب المعادلات بكود LaTeX خام (\frac و \text و ^) —
 * والكود ده بيطلع في الملف وفي الوورد شكله مش مفهوم خالص.
 * الملف ده بيحوّل الكود ده لنص عادي مقروء (x² و 16/2 و Δx) وبيشيل
 * أي Markdown (** و # و `) — بنستخدمه في تنفيذ أفعال الـ AI وفي
 * تصدير الوورد احتياط. دوال نقية من غير DOM — تشتغل في النود كمان. */

const SUP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
  "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾",
  n: "ⁿ", i: "ⁱ",
};

const SUB: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄",
  "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "−": "₋", "=": "₌", "(": "₍", ")": "₎",
  a: "ₐ", e: "ₑ", h: "ₕ", i: "ᵢ", j: "ⱼ", k: "ₖ", l: "ₗ",
  m: "ₘ", n: "ₙ", o: "ₒ", p: "ₚ", r: "ᵣ", s: "ₛ", t: "ₜ",
  u: "ᵤ", v: "ᵥ", x: "ₓ",
};

function toSup(g: string): string {
  const chars = Array.from(g);
  return chars.every((c) => SUP[c] !== undefined)
    ? chars.map((c) => SUP[c]!).join("")
    : `^(${g})`;
}

function toSub(g: string): string {
  const chars = Array.from(g);
  return chars.every((c) => SUB[c] !== undefined)
    ? chars.map((c) => SUB[c]!).join("")
    : g;
}

/** علامة توضع فوق آخر حرف — vec و bar و hat و dot بتتحول لعلامة فوق الحرف
 * عشان تطلع مقروءة في الوورد بدل الكود الخام (vec{y}avg كانت بتنزل كده) */
function combineMark(g: string, mark: string): string {
  const chars = Array.from(g);
  if (!chars.length) return g;
  const last = chars[chars.length - 1]!;
  return chars.slice(0, -1).join("") + last + mark;
}

/** رموز LaTeX الشائعة — اللي مش موجود بيتشال الباك سلاش بتاعه وخلاص */
const LATEX_SYMS: Record<string, string> = {
  Delta: "Δ", delta: "δ", alpha: "α", beta: "β", gamma: "γ",
  Gamma: "Γ", theta: "θ", lambda: "λ", mu: "μ", nu: "ν",
  pi: "π", rho: "ρ", sigma: "σ", Sigma: "Σ", phi: "φ",
  omega: "ω", Omega: "Ω", tau: "τ", epsilon: "ε",
  times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓",
  leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠",
  approx: "≈", equiv: "≡", propto: "∝",
  to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒",
  infty: "∞", sum: "Σ", int: "∫", partial: "∂", nabla: "∇",
  deg: "°", circ: "°", prime: "′", angle: "∠", perp: "⊥",
  ldots: "…", dots: "…", cdots: "⋯",
  left: "", right: "", quad: " ", qquad: "  ",
  ",": " ", ";": " ", ":": " ", "!": "", " ": " ",
};

/** هل النص فيه كود LaTeX أصلًا؟ — فحص خفيف عشان ما نلمسش نص سليم */
export function looksLikeLatex(s: string): boolean {
  return /\\(?:d|t)?frac|\\sqrt|\\(?:text|mathrm|mathbf|mathit|operatorname|mbox)\s*\{|\\[a-zA-Z]{3,}|\^\{|_\{|\$\$?[^$\n]+\$|\b(?:vec|bar|hat|dot|tilde|overline|overrightarrow)\s*\{/u.test(
    s || ""
  );
}

/** أس الحرف السادة في نص عادي: ^2 و ^10 و t^2 — بيتحول لأس حقيقي (² و ¹⁰)
 * حتى لو النص نفسه من غير أي أوامر LaTeX. المعادلات اللي بتتكتب نصيًا
 * (زي x = 2t^2) كانت بتنزل في الوورد بعلامة ^ زي ما هي — شكلها لغبطة */
function bareCaretToSup(s: string): string {
  return s.replace(/\^\s*(-?[0-9a-zA-Z]+)/g, (m: string, g: string) => {
    const chars = Array.from(g);
    return chars.every((c) => SUP[c] !== undefined)
      ? chars.map((c) => SUP[c]!).join("")
      : m;
  });
}

/** تحويل LaTeX لنص عادي مقروء — بيحافظ على أسطر السطر الجديدة الحقيقية.
 * النص السليم من غير LaTeX بيرجع زي ما هو بالظبط (بعد تحويل أس الحرف السادة). */
export function latexToPlain(input: string): string {
  const src = input ?? "";
  if (!src) return "";
  if (!looksLikeLatex(src)) return bareCaretToSup(src);
  let s = src
    .replace(/\\\(|\\\)|\\\[|\\\]/g, "")
    .replace(/\$\$/g, "$");
  /* \frac{أ}{ب} → (أ)/(ب) — أكتر من لف عشان الكسور المتداخلة */
  for (let pass = 0; pass < 4; pass += 1) {
    s = s.replace(
      /\\(?:d|t)?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g,
      (_m: string, a: string, b: string) => `(${a})/(${b})`
    );
  }
  s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_m: string, a: string) => `√(${a})`);
  s = s.replace(
    /\\(?:text|mathrm|mathbf|mathit|operatorname|mbox)\s*\{([^{}]*)\}/g,
    (_m: string, a: string) => a
  );
  /* vec و bar و hat و dot — بالباك سلاش ومن غيره: علامة فوق آخر حرف */
  s = s.replace(/\\?(?:vec|overrightarrow)\s*\{([^{}]*)\}/g, (_m: string, g: string) =>
    combineMark(g, "\u20d7")
  );
  s = s.replace(/\\?(?:bar|overline)\s*\{([^{}]*)\}/g, (_m: string, g: string) =>
    combineMark(g, "\u0304")
  );
  s = s.replace(/\\?(?:hat|widehat)\s*\{([^{}]*)\}/g, (_m: string, g: string) =>
    combineMark(g, "\u0302")
  );
  s = s.replace(/\\?dot\s*\{([^{}]*)\}/g, (_m: string, g: string) =>
    combineMark(g, "\u0307")
  );
  s = s.replace(/\\?(?:tilde|widetilde)\s*\{([^{}]*)\}/g, (_m: string, g: string) =>
    combineMark(g, "\u0303")
  );
  s = s.replace(/\^\{([^{}]*)\}/g, (_m: string, g: string) => toSup(g));
  s = s.replace(/_\{([^{}]*)\}/g, (_m: string, g: string) => toSub(g));
  /* الرموز المعروفة بتحتوي المسافة اللي بعدها (\Delta x بتبقى Δx)،
   * والقائد المجهول بيفقد الباك سلاش بس */
  s = s.replace(/\\([a-zA-Z]+)[ \t]*/g, (_m: string, g: string) =>
    LATEX_SYMS[g] !== undefined ? LATEX_SYMS[g]! : g
  );
  s = s.replace(/\\([,;:!{}\[\]\(\)\$%& ])/g, (_m: string, g: string) =>
    LATEX_SYMS[g] !== undefined ? LATEX_SYMS[g]! : g
  );
  /* أس ونص وحرف سفلية سادة: ^2 و _i و t_f */
  s = s.replace(/\^\s*(-?[0-9a-zA-Z]+)/g, (_m: string, g: string) => toSup(g));
  s = s.replace(/_\s*([0-9a-zA-Z]+)/g, (_m: string, g: string) => toSub(g));
  s = s.replace(/\$/g, "");
  /* ضغط المسافات الأفقية بس — أسطر السطر الجديدة ما بتتشالش */
  s = s.replace(/[ \t]{2,}/g, " ");
  return s.trim();
}

/** تنضيف نص التصدير للوورد: Markdown متشال + LaTeX متحوّل — من غير
 * تحويل أسطر السطر الجديدة (النص جوه Run واحد في فقرة واحدة).
 * علامات الدولار والباك تيك المفردة (بواقي معادلات ما اتحولتش) بتتشال
 * هي كمان — عشان مفيش $ ولا ` يظهر في ملف الوورد خالص */
export function cleanExportText(t: string): string {
  if (!t) return "";
  let out = t
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "");
  /* دولارات مفردة/زوجية وباك تيك شاذ — كلها بواقي LaTeX أو Markdown
   * مش سايبة في نص عادي، وباينة في الوورد شكلها لغبطة */
  out = out.replace(/`/g, "").replace(/\$/g, "");
  return latexToPlain(out);
}

/** تنضيف نص الـ AI قبل ما يدخل الملف: أسطر منفصلة، Markdown متشال،
 * LaTeX متحوّل لنص مقروء — عشان أي حاجة بتكتبها الـ AI تطلع نضيفة فورًا */
export function sanitizeAiText(s: string): string {
  if (!s) return "";
  let out = s.replace(/\\r\\n|\\n/g, "\n");
  if (/\*\*|__|`|^#{1,6}\s/m.test(out)) {
    out = out
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/`([^`]*)`/g, "$1");
  }
  out = latexToPlain(out);
  return out;
}
