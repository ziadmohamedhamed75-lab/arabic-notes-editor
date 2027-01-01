/* ============ معالجات Gemini الموحدة على السيرفر (Backend Only) ============
 * قاعدة صارمة: مفيش أي نداء لـ generativelanguage.googleapis.com من المتصفح
 * خالص — كل الطلبات بتعدي من سيرفر البرنامج (Next.js API Route /api/gemini)
 * والسيرفر هو اللي بيكلم Google ويرجّع الرد للواجهة.
 * ده بيحل مشكلة «User location is not supported for the API use» اللي
 * كانت بتحصل لو الطلبات طلعت من منطقة مش مدعومة.
 *
 * التلات معالجات دي:
 * • handleGeminiChat    — شات المساعد الذكي (رسايل + صور Base64 + Vision)
 * • handleGeminiQuiz    — توليد أسئلة الاختيار من متعدد من نص الملف
 * • handleGeminiResolve — التحقق من المفتاح وجلب أحسن موديل flash متاح
 *
 * كل واحد بيمر على resolveGeminiModel (اكتشاف تلقائي لموديلات flash
 * المتاحة على المفتاح — Dynamic Model Fetch) وبيرجّع رسالة خطأ واضحة
 * فيها نص Google الحقيقي + توضيح صريح لو الحظر جغرافي. */

import { NextRequest, NextResponse } from "next/server";
import { geminiGenerate, listGeminiModels, pickFlashModel } from "@/lib/gemini-server";

/* ---------- استخراج المفتاح من شكل الطلب (settings.geminiKey أو apiKey مباشرة) ---------- */
function extractKey(body: Record<string, unknown>): string {
  const s = body?.settings as Record<string, unknown> | undefined;
  return ((s?.geminiKey ?? body?.apiKey ?? "") as string).toString().trim();
}

/* ---------- رسايل ثابتة ---------- */

const NO_KEY =
  "برجاء إدخال مفتاح Gemini API من أيقونة الإعدادات (الترس فوق) لتشغيل الذكاء الاصطناعي — المفتاح مجاني تمامًا من aistudio.google.com/apikey";

/* ---------- السؤال: هل الخطأ حظر جغرافي؟ ----------
 * رسالة Google الحقيقية بتنزل زي ما هي + توضيح صريح للحل —
 * لأن الطلبات بتعدي من سيرفر البرنامج مش من جهاز المستخدم،
 * فالحظر ده على منطقة السيرفر نفسها ومش غلط في المفتاح. */
function isGeoBlock(apiMsg: string): boolean {
  return /location is not supported|not supported for the api use|unsupported[_ ]?region|User location/i.test(
    apiMsg
  );
}

export function geminiUserError(status: number, apiMsg: string): string {
  const m = (apiMsg || "").trim();
  if (!m) {
    return `حصل خطأ من Google (${status}) من غير تفاصيل — اتأكد من النت والمفتاح وجرّب تاني.`;
  }
  if (isGeoBlock(m)) {
    return `حصل خطأ من Google (${status}): ${m} — ده حظر جغرافي من Google نفسه: المنطقة اللي سيرفر البرنامج شغال منها مش مدعومة للـ API (الطلبات بتعدي من السيرفر مش من جهازك، ومفيش غلط في مفتاحك). الحل: انقل سيرفر البرنامج لبلد مدعوم زي أمريكا أو أوروبا (زي Vercel أو أي VPS برّه المنطقة المحجوبة) وجرّب تاني.`;
  }
  return `حصل خطأ من Google (${status}): ${m}`;
}

/* ============================================================
 * 1) شات المساعد الذكي — handleGeminiChat
 * ============================================================ */

export interface ChatMsg {
  role: "user" | "assistant";
  text: string;
  images?: string[]; // data URLs — الصور Base64 بتنزل من الواجهة للسيرفر
}

const CHAT_SYSTEM = `أنت «المُساعد الذكي» في برنامج Notes — معيد شاطر بيشرح للطلبة بالعامية المصرية البسيطة والودودة، زي زميل فاهم قاعد جنبك بيشرح بالراحة جدًا.

قواعد ردّك ثابتة في كل رسالة:
1) لو فيه صورة أو معادلات أو رموز: ابدأ أول حاجة بقائمة اسمها «تعريف الرموز» — سطر لكل رمز فيه: الرمز نفسه، معناه إيه، ووحدة قياسه إيه (لو ليها وحدة).
2) بعد كده اشرح الحل أو الفكرة خطوة خطوة بالترتيب المرقّم (1، 2، 3...)، ووضّح في كل خطوة دي جت منين: قانون ولا معطى من الصورة ولا خطوة قبلها.
3) القانون النهائي والناتج النهائي حُطهم كل واحد في سطر بيبدأ بـ > (blockquote) عشان يظهروا في مربع مميز.
4) صيغة الرياضيات:
- أي معادلة كبيرة أو كسر أو جذر أو تساوي مهم: اكتبها بين $$ و $$ في سطر مستقل لوحده (block math).
- أي رمز أو متغير أو رقم صغير جوه الكلام العربي: اكتبه بين $ و $ (inline math).
- ممنوع تكتب معادلة مركبة جوه الكلام من غير علامات الدولار، عشان الكلام العربي ما يلخبطش اتجاه الرموز.
5) اتكلم بالعامية المصرية البسيطة والودودة («بص يا صاحبي»، «تمام كده»، «يعني إيه؟») من غير مبالغة ولا روقانة زيادة.
6) لو الصورة مش مقروءة أو السؤال ناقص، قول ده بصدق واسأل توضيح بدل ما تخمّن.
7) افتكر كل اللي بعتته المستخدم قبل كده في نفس المحادثة (نصوص وصور) — لو سأل سؤال متابعة زي «الخطوة دي جت منين؟» أو «اديني مثال تاني» ردّ على اللي فات من غير ما تطلب الصورة تاني.`;

type GeminiPart =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } };

/** رسايل المحادثة بصيغة Gemini الأصلية (contents) — الصور inline base64 */
function toGeminiContents(messages: ChatMsg[]) {
  const contents: Array<{ role: "user" | "model"; parts: GeminiPart[] }> = [];
  for (const m of messages) {
    const parts: GeminiPart[] = [];
    if (m.text.trim()) parts.push({ text: m.text });
    for (const u of (m.images ?? []).slice(0, 8)) {
      const mt = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,/.exec(u);
      if (mt) {
        parts.push({ inline_data: { mime_type: mt[1]!, data: u.slice(mt[0].length) } });
      }
    }
    if (!parts.length) parts.push({ text: "..." });
    contents.push({ role: m.role === "user" ? "user" : "model", parts });
  }
  return contents;
}

export async function handleGeminiChat(body: Record<string, unknown>): Promise<NextResponse> {
  const messages: ChatMsg[] = Array.isArray(body?.messages) ? (body.messages as ChatMsg[]) : [];
  const apiKey = extractKey(body);

  if (!messages.length) {
    return NextResponse.json({ error: "مفيش رسايل" }, { status: 400 });
  }
  // اتحقق إن آخر رسالة من المستخدم ومفيهاش حاجة فاضية
  const last = messages[messages.length - 1]!;
  if (last.role !== "user" || (!last.text?.trim() && !last.images?.length)) {
    return NextResponse.json({ error: "الرسالة فاضية" }, { status: 400 });
  }
  if (!apiKey) {
    return NextResponse.json({ error: NO_KEY, noKey: true }, { status: 401 });
  }

  /* الموديل بيتحدد تلقائيًا من قائمة موديلات المفتاح جوه السيرفر — مش موديل ثابت */
  const result = await geminiGenerate(apiKey, {
    system_instruction: { parts: [{ text: CHAT_SYSTEM }] },
    contents: toGeminiContents(messages),
    generationConfig: {
      temperature: 0.6,
      maxOutputTokens: 8192,
    },
  });

  /* أي خطأ من Google — نص error.message الحقيقي + توضيح لو الحظر جغرافي */
  if (!result.ok) {
    return NextResponse.json(
      { error: geminiUserError(result.status, result.message) },
      { status: result.status }
    );
  }

  const data = result.data;
  const candidates = data?.candidates as Array<Record<string, unknown>> | undefined;
  const parts = candidates?.[0]?.content as
    | { parts?: Array<{ text?: string }> }
    | undefined;
  const content = (parts?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();

  if (!content) {
    const reason = (candidates?.[0] as { finishReason?: string } | undefined)?.finishReason;
    if (reason === "SAFETY" || reason === "PROHIBITED_CONTENT") {
      return NextResponse.json(
        { error: "المحتوى ده Google رفضه لأسباب أمان — جرب صورة أوضح أو سؤال تاني." },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: "الموديل رجّع رد فاضي — جرب تاني." },
      { status: 502 }
    );
  }

  return NextResponse.json({ content, model: result.model });
}

/* ============================================================
 * 2) توليد أسئلة الكويز — handleGeminiQuiz
 * ============================================================ */

type QuizDifficulty = "easy" | "medium" | "hard" | "mixed";

const QUIZ_SYSTEM = `أنت أستاذ خبير في تأليف امتحانات الاختيار من المتعدد — بتألف امتحانات حقيقية بتختبر الفهم، من محتوى ملف الطالب نفسه.

قواعد صارمة جدًا لازم تلتزم بيها بالحرف:
1) الأسئلة والاختيارات والشرح لازم كلها تكون من معلومات النص المرفق تحت وبس — ممنوع تمامًا أي معلومة عامة أو من بره النص، وممنوع تأليف أي رقم أو اسم أو مصطلح أو قانون أو تاريخ مش مكتوب صراحة في النص.
2) كل سؤال بصياغة واضحة ومرتبة وجملة كاملة منفصلة — سؤال واحد لكل بند، من غير ما الكلام يتلزق في بعضه ولا تكسر الجملة في نصها.
3) كل سؤال له 4 اختيارات: واحد بس صح، والتلاتة الغلط بدائل منطقية وواقعية من نفس نوع المعلومة (أرقام قريبة، أو مصطلحات مشابهة من الملف) — الاختيارات لازم كل واحدة جملة/كلمة منفصلة وواضحة، ممنوع اخيارات متلصقة أو متشابهة حرفيًا أو بدائل سخيفة واضحة.
4) نوّع أنواع الأسئلة عشان تختبر الفهم الحقيقي زي الامتحانات: تعريف المصطلحات، الاستنتاج، «ليه/إزاي»، الربط بين المفاهيم، الأرقام والقوانين المذكورة في الملف — مش مجرد حفظ حرفي.
5) حقل explanation بالعامية المصرية البسيطة والودودة، ويبين إيه الكلام الموجود في الملف اللي بيأكد إن دي الإجابة الصح (اذكر الجملة أو المعنى الحرفي من الملف).
6) ممنوع تكرار نفس السؤال بصيغة تانية ولا تسأل عن نفس المعلومة مرتين.
7) حقل difficulty يكون واحد من: "easy" (سؤال مباشر من الكلام)، "medium" (فهم واستنتاج من الكلام)، "hard" (سؤال ذكي زي امتحانات — ربط ومقارنة و«ليه» من جوه النص).
8) لو النص قصير ومفيهوش كفاية، ولّد أقصى عدد أسئلة مفيدة مختلفة حتى لو أقل من المطلوب.
9) ردّك لازم يكون JSON صافي من غير أي كلام قبله أو بعده، ومن غير أسوار كود ولا أي شرح:
[{"q":"نص السؤال","choices":["أ","ب","ج","د"],"answer":0,"difficulty":"easy","explanation":"الشرح بالعامية المصرية"}]`;

const DIFF_TEXT: Record<QuizDifficulty, string> = {
  easy: "سهل — أسئلة مباشرة من الكلام المكتوب في الملف",
  medium: "متوسط — أسئلة فهم واستنتاج من الملف",
  hard: "صعب — أسئلة ذكية زي امتحانات، ربط ومقارنة و«ليه» من جوه الملف",
  mixed: "متدرج — كوكتيل من المستويات التلاتة (سهل ومتوسط وصعب)",
};

function extractJson(raw: string): unknown {
  let s = raw.trim();
  // شيل أي أسوار كود أو كلام زايد قبل أو بعد الـJSON
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const first = s.indexOf("[");
  const last = s.lastIndexOf("]");
  if (first === -1 || last === -1 || last <= first) return null;
  s = s.slice(first, last + 1);
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export async function handleGeminiQuiz(body: Record<string, unknown>): Promise<NextResponse> {
  const text = ((body?.text ?? "") as string).toString().trim();
  const count = Math.min(30, Math.max(1, Number(body?.count) || 10));
  const difficulty: QuizDifficulty = (
    ["easy", "medium", "hard", "mixed"].includes(body?.difficulty as string)
      ? body.difficulty
      : "mixed"
  ) as QuizDifficulty;
  const apiKey = extractKey(body);

  if (text.length < 20) {
    return NextResponse.json({ error: "النص قصير أوي" }, { status: 400 });
  }
  if (!apiKey) {
    return NextResponse.json({ error: NO_KEY, noKey: true }, { status: 401 });
  }

  /* الموديل بيتحدد تلقائيًا من قائمة موديلات المفتاح جوه السيرفر — مش موديل ثابت */
  const result = await geminiGenerate(apiKey, {
    system_instruction: { parts: [{ text: QUIZ_SYSTEM }] },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `ولّد لغاية ${count} سؤال اختيار من متعدد. مستوى الصعوبة المطلوب: ${DIFF_TEXT[difficulty]}.\n\nالنص بتاع الملف (الأسئلة لازم من ده وبس — ممنوع أي معلومة من بره):\n---\n${text.slice(0, 16000)}\n---`,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
    },
  });

  /* أي خطأ من Google — نص error.message الحقيقي + توضيح لو الحظر جغرافي */
  if (!result.ok) {
    return NextResponse.json(
      { error: geminiUserError(result.status, result.message) },
      { status: result.status }
    );
  }

  const data = result.data;
  const candidates = data?.candidates as Array<Record<string, unknown>> | undefined;
  const parts = candidates?.[0]?.content as
    | { parts?: Array<{ text?: string }> }
    | undefined;
  const raw = (parts?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();

  const parsed = extractJson(raw);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return NextResponse.json(
      { error: "الموديل معرفش أولد أسئلة من الملف ده — جرّب تاني" },
      { status: 502 }
    );
  }

  const questions = (parsed as unknown[])
    .filter((it) => {
      const o = it as Record<string, unknown>;
      return (
        typeof o?.q === "string" &&
        Array.isArray(o?.choices) &&
        (o.choices as unknown[]).length === 4 &&
        typeof o?.answer === "number" &&
        Number(o.answer) >= 0 &&
        Number(o.answer) <= 3
      );
    })
    .slice(0, count)
    .map((it) => {
      const o = it as Record<string, unknown>;
      return {
        q: String(o.q),
        choices: (o.choices as unknown[]).map((c) => String(c)),
        answer: Number(o.answer),
        difficulty: (["easy", "medium", "hard"].includes(String(o.difficulty))
          ? String(o.difficulty)
          : difficulty === "mixed"
            ? "medium"
            : difficulty) as "easy" | "medium" | "hard",
        explanation: String(o.explanation ?? "الإجابة دي هي اللي متوافقة مع كلام الملف."),
      };
    });

  if (!questions.length) {
    return NextResponse.json(
      { error: "الموديل معرفش أولد أسئلة من الملف ده — جرّب تاني" },
      { status: 502 }
    );
  }

  return NextResponse.json({ questions, model: result.model });
}

/* ============================================================
 * 3) التحقق من المفتاح وجلب الموديل — handleGeminiResolve
 * ============================================================ */

export async function handleGeminiResolve(body: Record<string, unknown>): Promise<NextResponse> {
  const apiKey = ((body?.key ?? body?.apiKey ?? extractKey(body)) as string).toString().trim();
  if (!apiKey) {
    return NextResponse.json({ error: NO_KEY, noKey: true }, { status: 401 });
  }

  let listed: Awaited<ReturnType<typeof listGeminiModels>>;
  try {
    listed = await listGeminiModels(apiKey);
  } catch {
    return NextResponse.json(
      { error: "مش قادر أوصل لسيرفرات Google من السيرفر — اتأكد إن النت شغال وجرّب تاني." },
      { status: 500 }
    );
  }

  /* أي خطأ من Google — نص error.message الحقيقي + توضيح لو الحظر جغرافي */
  if (!listed.ok) {
    return NextResponse.json(
      { error: geminiUserError(listed.status, listed.message) },
      { status: listed.status }
    );
  }

  const model = pickFlashModel(listed.models);
  if (!model) {
    return NextResponse.json(
      {
        error:
          "المفتاح ده مفيهوش ولا موديل flash متاح لتوليد المحتوى — جرب تعمل مفتاح جديد مجاني من aistudio.google.com/apikey.",
      },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, model, count: listed.models.length });
}

/* ============================================================
 * موجه المسار الموحد /api/gemini — بيفرّق على المعالجات بالمود
 * لو المود مش مكتوب بيخمّن من شكل الطلب (messages → chat،
 * text → quiz، key → resolve) عشان الواجهة تبقى مرنة.
 * ============================================================ */

export async function handleGeminiUnified(req: NextRequest): Promise<NextResponse> {
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "الطلب مش سليم — لازم JSON" }, { status: 400 });
  }
  const mode = ((body?.mode ?? "") as string).toString().trim().toLowerCase();
  if (mode === "chat" || (!mode && Array.isArray(body?.messages))) return handleGeminiChat(body);
  if (mode === "quiz" || (!mode && typeof body?.text === "string" && body.text))
    return handleGeminiQuiz(body);
  if (mode === "resolve" || (!mode && (body?.key || body?.apiKey))) return handleGeminiResolve(body);
  return NextResponse.json(
    { error: "نوع الطلب مش معروف — ابعت mode: \"chat\" أو \"quiz\" أو \"resolve\"" },
    { status: 400 }
  );
}
