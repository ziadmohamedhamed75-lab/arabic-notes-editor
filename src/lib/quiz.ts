/* ============ مولّد الاختبار الذكي (Smart Quiz Generator) ============
 * القاعدة الذهبية: الأسئلة بتتولد 100% من نص الملف المفتوح وبس —
 * ممنوع أي معلومة من بره الملف ولا تأليف.
 *
 * التوليد كله عن طريق Google Gemini API (مجاني): بنبعت نص الملف ونبعتله
 * طلب بموجب أسئلة امتحانات حقيقية (اختيار من متعدد) بتختبر الفهم والاستنتاج
 * والتعريفات والمصطلحات الموجودة في الملف بس، وشرح كل إجابة بالعامية المصرية.
 *
 * مفيش أي توليد عشوائي محلي ولا تقطيع كلمات — الأسئلة من الموديل وبس.
 * ملاحظة مهمة: المفتاح بيتخزن عند المستخدم في المتصفح وبيتبعت مع كل طلب. */

import type { TutorSettings } from "@/lib/tutor";

export type QuizDifficulty = "easy" | "medium" | "hard" | "mixed";
export type QuizLevel = "easy" | "medium" | "hard";

export interface QuizQuestion {
  q: string;
  choices: string[];
  answer: number;
  difficulty: QuizLevel;
  explanation: string;
}

const MAX_TEXT = 16000;

/** رسالة المفتاح الناقص — واضحة وبتقول الحل بالظبط */
export const QUIZ_NO_KEY =
  "برجاء إدخال مفتاح Gemini API من أيقونة الإعدادات (الترس فوق) لتشغيل الذكاء الاصطناعي — المفتاح مجاني تمامًا من aistudio.google.com/apikey";

/** النقطة المركزية: بنبعت نص الملف لـ Gemini ونرجّع أسئلة حقيقية منه وبس.
 * أي فشل بيرمي Error برسالة واضحة بتوضح السبب الحقيقي للمستخدم. */
export async function generateQuiz(
  text: string,
  count: number,
  difficulty: QuizDifficulty,
  settings: TutorSettings
): Promise<QuizQuestion[]> {
  if (!settings.geminiKey.trim()) {
    throw new Error(QUIZ_NO_KEY);
  }

  /* كل الطلبات بتعدي من سيرفر البرنامج (/api/gemini) — المتصفح مابيكلمش
   * Google مباشرة، عشان ما يقعش في حظر «User location is not supported» */
  const res = await fetch("/api/gemini", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "quiz",
      text: text.slice(0, MAX_TEXT),
      count,
      difficulty,
      /* الموديل مش بيتبعت خالص — السيرفر بيجيبه ديناميكيًا من موديلات المفتاح */
      settings: { geminiKey: settings.geminiKey },
    }),
    signal: AbortSignal.timeout(120000),
  });
  const data = (await res.json().catch(() => null)) as
    | { questions?: unknown[]; error?: string }
    | null;

  if (!res.ok) {
    throw new Error(data?.error || "فشل توليد الأسئلة — اتأكد من النت والمفتاح وجرّب تاني");
  }
  if (!data?.questions?.length) {
    throw new Error("الموديل معرفش أولد أسئلة من الملف ده — جرب تاني");
  }

  const questions: QuizQuestion[] = (data.questions as QuizQuestion[])
    .filter(
      (q) =>
        q &&
        typeof q.q === "string" &&
        q.q.trim().length > 0 &&
        Array.isArray(q.choices) &&
        q.choices.length === 4 &&
        q.choices.every((c) => typeof c === "string" && c.trim()) &&
        typeof q.answer === "number" &&
        q.answer >= 0 &&
        q.answer <= 3 &&
        typeof q.explanation === "string"
    )
    .slice(0, count)
    .map((q) => ({
      q: q.q.trim(),
      choices: q.choices.map((c) => c.trim()),
      answer: q.answer,
      difficulty: (["easy", "medium", "hard"].includes(q.difficulty)
        ? q.difficulty
        : "medium") as QuizLevel,
      explanation: q.explanation.trim() || "الإجابة دي هي اللي متوافقة مع كلام الملف.",
    }));

  if (!questions.length) {
    throw new Error("الموديل معرفش أولد أسئلة سليمة من الملف ده — جرب تاني");
  }
  return questions;
}
