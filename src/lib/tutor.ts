/* ============ أدوات المُساعد الذكي (AI Study Tutor) ============
 * الإعدادات: مفتاح Google Gemini API (مجاني) بيتخزن في المتصفح (localStorage)
 * — الشات والكويز الاتنين بيشتغلوا بيه.
 * الموديل مش بيتحدد هنا خالص — السيرفر بيجيب قائمة موديلات المفتاح نفسه
 * (Dynamic Model Fetch) ويختار أحسن موديل flash بيدعم generateContent
 * تلقائيًا في كل طلب — عشان كده مفيش رسالة «الموديل مش متاح للمفتاح».
 * كمان: ضغط الصور قبل الإرسال، وتحويل رد الموديل (Markdown)
 * لـHTML نضيف ينفع يتحط في صفحة المذاكرة جوه المحرر — والمعادلات
 * بتتفضل مكتوبة $...$ / $$...$$ عشان المحرر نفسه يحولها KaTeX. */

export interface TutorSettings {
  /** مفتاح Gemini API — مجاني من aistudio.google.com/apikey */
  geminiKey: string;
}

const LS_KEY = "notes-tutor-settings";

export const GEMINI_KEY_URL = "https://aistudio.google.com/apikey";

export const DEFAULT_SETTINGS: TutorSettings = {
  geminiKey: "",
};

export function loadTutorSettings(): TutorSettings {
  if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const p = JSON.parse(raw) as Record<string, unknown>;
    // ترحيل الإعدادات القديمة (provider + apiKey) للشكل الجديد (geminiKey)
    const legacyKey = typeof p.apiKey === "string" ? p.apiKey : "";
    const key =
      typeof p.geminiKey === "string" && p.geminiKey.trim()
        ? p.geminiKey
        : legacyKey;
    return { geminiKey: key };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveTutorSettings(s: TutorSettings): void {
  try {
    window.localStorage.setItem(
      LS_KEY,
      JSON.stringify({ geminiKey: s.geminiKey.trim() })
    );
  } catch {
    /* التخزين ممتلئ — مش مشكلة قاتلة */
  }
}

/** نتيجة التحقق من المفتاح: إما يرجّع الموديل المتاح أو السبب الحقيقي */
export type GeminiKeyCheck =
  | { ok: true; model: string }
  | { ok: false; error: string };

/** التحقق من المفتاح أول ما المستخدم يدوس «حفظ المفتاح» —
 * بيجيب قائمة موديلات المفتاح من Google ويرجّع أحسن موديل flash متاح،
 * ولو المفتاح غلط بيرجّع نص الخطأ الحقيقي من Google زي ما هو. */
export async function validateGeminiKey(key: string): Promise<GeminiKeyCheck> {
  try {
    /* التحقق بيحصل على السيرفر (/api/gemini) — المتصفح مابيكلمش Google مباشرة */
    const res = await fetch("/api/gemini", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "resolve", key: key.trim() }),
      signal: AbortSignal.timeout(30000),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; model?: string; error?: string }
      | null;
    if (res.ok && data?.ok && data.model) {
      return { ok: true, model: data.model };
    }
    return { ok: false, error: data?.error || "مش قادر أتحقق من المفتاح — جرّب تاني." };
  } catch {
    return { ok: false, error: "مش قادر أوصل لسيرفرات Google — اتأكد إن النت شغال وجرّب تاني." };
  }
}

/** الرسالة الواضحة اللي بتظهر لما المفتاح ناقص — عشان المستخدم يعرف السبب الحقيقي */
export const NO_KEY_MESSAGE =
  "برجاء إدخال مفتاح Gemini API من أيقونة الإعدادات (الترس فوق) لتشغيل الذكاء الاصطناعي — المفتاح مجاني تمامًا من aistudio.google.com/apikey";

export const isGeminiKeySet = (s: TutorSettings): boolean => s.geminiKey.trim().length > 10;

/* واجهة متوافقة مع كود قديم ممكن كان بيقرا settings.model —
 * دلوقتي الموديل بيختار السيرفر تلقائيًا فمش عندنا قيمة ثابتة */
export const TUTOR_MODEL_HINT =
  "البرنامج بيختار تلقائيًا أحسن موديل Gemini flash متاح لمفتاحك في كل طلب — مفيش اختيار موديل ولا رسايل «الموديل مش متاح» خالص";

/* ---------- ضغط الصور — أقصى بعد 1280px وJPEG بجودة 0.78 ----------
 * عشان الرفع يبقى سريع والمحادثة تعيش ذاكرة نضيفة */
export function compressTutorImage(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("decode"));
      img.onload = () => {
        const MAX = 1280;
        let { width, height } = img;
        const ratio = Math.min(1, MAX / Math.max(width, height));
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("canvas"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/* ---------- escape بسيط للنص داخل HTML ---------- */
const esc = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/* ---------- تحويل Markdown خفيف لـHTML ينفع في المحرر ----------
 * بيحافظ على $...$ و $$...$$ زي ما هما — المحرر بيحولهم بنفسه.
 * المربعات المميزة (blockquote) بتبقى div.sharing-law-box بشكل شيك. */
export function mdToEditorHtml(md: string): string {
  const lines = md.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  let listOpen: "ul" | "ol" | null = null;
  let para: string[] = [];

  const flushPara = () => {
    if (!para.length) return;
    const t = para.join(" ").trim();
    if (t) out.push(`<p>${inline(t)}</p>`);
    para = [];
  };
  const closeList = () => {
    if (listOpen) {
      out.push(`</${listOpen}>`);
      listOpen = null;
    }
  };
  const inline = (t: string): string =>
    esc(t)
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const t = line.trim();

    // block math على سطر مستقل
    if (/^\$\$[\s\S]*\$\$$/.test(t)) {
      flushPara();
      closeList();
      out.push(`<p>${t}</p>`);
      continue;
    }
    // blockquote = مربع القانون والناتج
    if (/^>\s?/.test(t)) {
      flushPara();
      closeList();
      out.push(`<div class="sharing-law-box">${inline(t.replace(/^>\s?/, ""))}</div>`);
      continue;
    }
    // عناوين
    const h = /^(#{1,4})\s+(.*)$/.exec(t);
    if (h) {
      flushPara();
      closeList();
      const lvl = Math.min(h[1]!.length + 1, 4);
      out.push(`<h${lvl}><b>${inline(h[2]!)}</b></h${lvl}>`);
      continue;
    }
    // لستات
    const ul = /^[-•*]\s+(.*)$/.exec(t);
    const ol = /^(\d+)[.)]\s+(.*)$/.exec(t);
    if (ul) {
      flushPara();
      if (listOpen !== "ul") {
        closeList();
        out.push("<ul>");
        listOpen = "ul";
      }
      out.push(`<li>${inline(ul[1]!)}</li>`);
      continue;
    }
    if (ol) {
      flushPara();
      if (listOpen !== "ol") {
        closeList();
        out.push("<ol>");
        listOpen = "ol";
      }
      out.push(`<li>${inline(ol[2]!)}</li>`);
      continue;
    }
    if (!t) {
      flushPara();
      closeList();
      continue;
    }
    para.push(t);
  }
  flushPara();
  closeList();
  return out.join("");
}
