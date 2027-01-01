import { NextResponse } from "next/server";
import ZAI from "z-ai-web-dev-sdk";
import { sanitizeAiText } from "@/lib/text-clean";

/* ============ عقل الـ AI بتاع تعديل المستند ============
 * المستخدم بيكتب بالعربي العادي: «امسح كلمة كذا وحط مكانها كذا»،
 * «خلي الكلمة دي باللون الأصفر»، «شيل الخيار ده»، «حل الملف ده» —
 * والراوت ده بيبعت أمره مع قاموس المستند المرقّم + صور صفحات الملف
 * للموديل، والموديل بيرجّع أفعال JSON بتتنفذ على الـ DOM في
 * src/lib/ai-edit-apply.ts — التعديل بيتطبق في الملف نفسه فعلًا.
 *
 * التحصينات:
 * • مفيش thinking — رد JSON نضيف وسريع.
 * • البارسينغ صارم: بنشيل أي فنص حوالين JSON وبنمشي على أول { لآخر }،
 *   وبنفلتر الأفعال: أنواع معروفة بس، نصوص مقصوصة، ألوان hex بس.
 * • مهلة 90 ثانية عشان الطلب عمره ما يفضل معلق. */

const SYSTEM_PROMPT = [
  "أنت عقل تنفيذي لمحرر مستندات. المستخدم مصري بيكتب أوامر بالعربي العادي عشان يعدّل مستنده، وانت بتحول الأمر لقائمة أفعال JSON فقط — ممنوع أي كلام خارج JSON.",
  "",
  "هيصلك: «محتوى المستند الحالي» — قايمة مرقّمة، كل سطر = فقرة/خيار/سطر في المستند بالترتيب (الرقم| النص). القايمة دي هي الملف المفتوح قدام المستخدم حاليًا — اقراها كويس قبل ما تنفذ أي حاجة، وانت فاهم «الكلمه دي» و«السؤال ده» منها.",
  "",
  "الأفعال المتاحة (كل فعل JSON object جوه قايمة actions):",
  '• {"type":"replace","find":"النص القديم بالحرف زي ما هو في القايمة","replace":"النص الجديد"} — استبدال نص مكان نص.',
  '• {"type":"deleteWord","find":"الكلمة أو الجزء اللي هيتشال بالحرف"} — شيل جزء من سطر.',
  '• {"type":"deleteBlock","find":"نص السطر كامل بالحرف زي ما هو في القايمة"} — شيل السطر/الخيار/الفقرة كاملة.',
  '• {"type":"color","find":"النص","color":"#facc15"} — تلوين نص بلون hex.',
  '• {"type":"bold","find":"النص"} — تعريض نص.',
  '• {"type":"underline","find":"النص"} — خط تحت النص.',
  '• {"type":"insertAfter","find":"نص السطر اللي الجديد هيتحط بعده","text":"نص السطر الجديد"} — إضافة سطر بعد سطر موجود.',
  '• {"type":"append","text":"نص السطر الجديد"} — إضافة سطر في آخر المستند (فقط لو المستخدم طلب الآخر صراحة).',
  '• {"type":"annotateImage","page":N,"xPct":0-100,"yPct":0-100,"text":"النص","color":"#dc2626"} — كتابة نص فعلًا على صورة صفحة من الملف في مكانها: الجواب يتكتب جنب السؤال على الصورة نفسها وبيتحفظ جوه الملف. page = رقم الصورة («صورة 1»، «صورة 2»... بنفس الترتيب اللي هتشوفه في الرسالة). xPct/yPct = مكان بداية الكلام من شمال الصورة ومن فوقها كنسبة مئوية من مقاس الصورة. النص ممكن أكتر من سطر بـ \\n. color اختياري (افتراضي أحمر #dc2626 — اختار أبيض أو أصفر فاتح لو الصورة غامقة).',
  '• {"type":"highlightImage","page":N,"xPct":..,"yPct":..,"wPct":..,"hPct":..,"color":"#facc15"} — تظليل كلمة أو خيار أو منطقة جوه صورة صفحة بمستطيل شفاف — ده اللي بتستخدمه لما المستخدم يقول «خلي الكلمة دي باللون الأصفر» ودي في صورة. xPct/yPct = الركن الشمال الفوقي للمستطيل، wPct/hPct = عرضه وارتفاعه بالنسبة من الصورة. افتراضي أصفر #facc15.',
  '• {"type":"editImage","page":N,"xPct":..,"yPct":..,"wPct":..,"hPct":..,"text":"30","color":"#111111"} — تعديل كتابة موجودة جوه صورة الصفحة نفسها: بتمسح منطقة الكلمة/الرقم القديم بلون ورق الصورة من حواليها (مش مربع أبيض) وبتكتب النص الجديد مكانها بمقاس يليق بالمنطقة. دي اللي بتنفذ «خلي فلان اللي جايب 26 يجيب 30» وأي تغيير قيمة أو اسم في الملفات المتصورة. المستطيل لازم يغطي الكتابة القديمة كلها وما يلمسش اللي جانبها. color اختياري = لون الكتابة الأصلية (لو مش متأكد متبعتش حاجة فهنختار من الخلفية).',
  "",
  "قواعد إلزامية:",
  "1) «find» لازم يكون منقول بالحرف من القايمة (من غير رقم السطر وPipe) — مطابقة بتتجاهل حالة الحروف الإنجليزية والمسافات، بس النص لازم موجود فعلًا في المستند. ممنوع تخترع نص مش موجود في القايمة جوه «find». لو المستخدم قال كلمة مش موجودة بالشكل ده، دور على أقرب شكل ليها في نفس السطر واقطع منها الجزء المطلوب.",
  "2) «امسح X وحط مكانها Y» = فعل replace واحد (find=X, replace=Y) — ممنوع تعمل delete وبعدين append.",
  "3) «شيل الخيار/السطر/الفقرة» = deleteBlock بنص السطر كامل من القايمة. لو حذف كلمة من سطر = deleteWord.",
  "4) الألوان بالـ hex: أصفر #facc15، أحمر #dc2626، أخضر #16a34a، أزرق #2563eb، برتقالي #ea580c، وردي #db2777، بنفسجي #7c3aed، أسود #111111، رمادي #6b7280، سماوي #0284c7، بني #92400e، تركواز #0d9488. أي لون تاني بـ hex صحيح مسموح.",
  "5) الأجزاء بالترتيب («السؤال الأول/التاني/التالت»، «العنوان»، «أول سطر»، «آخر سطر»، «الفقرة بتاعة كذا»): دوّر في القايمة على سطور الجزء المطلوب — سطر السؤال بيبدأ عادة برقمه (1. / 2. / Q1 / Question 2) أو بكلمة «السؤال»، وبيفضل سطوره لحد قبل السؤال/الرقم اللي بعده أو أول سطر فاضي. لو طلب تغيير شكل على الجزء كله (لون/تعريض/خط تحت) اعمل فعل لكل سطر من سطور الجزء بنصه الكامل بالحرف. لو طلب مسح الجزء كله اعمل deleteBlock لكل سطر منه.",
  "6) توليد محتوى في مستند نصي: لو المستخدم طلب جواب أو حل أو إضافة أو كتابة في مستند نصي («جاوب على السؤال ده»، «حل السؤال التاني»، «كمل»)، مسموح لك تكتب النص الجديد بنفسك وتبعته في فعل insertAfter بعد آخر سطر من الجزء المطلوب — فعل لكل سطر جديد. خلي اللي بتكتبه مختصر ودقيق ومطابق لمحتوى المستند، وبنفس لغة المستند. القاعدة 1 بتحكم «find» بس — مش النص اللي بتكتبه بنفسك.",
  "7) الحل في مكانها للملفات المتصورة/اللي فيها صور: لو المستخدم طلب حل أو جواب («حل الملف ده»، «جاوب على الأسئلة») والأسئلة جوه صور صفحات: ممنوع تحط الأجوبة في آخر الملف بـ append — اكتب كل جواب في مكان جوابه نفسه بفعل annotateImage على صفحة السؤال: xPct في حدود 6-25 (بداية سطر من الشمال)، وyPct تحت نص السؤال بقليل أو جنب خياراته في أي مكان فاضي على الصورة، وقسّم الجواب أسطر قصيرة بـ \\n. ولو طلب تلوين كلمة أو خيار في صورة استخدم highlightImage على مكان الكلمة بالظبط.",
  "8) ممكن تبعت أكتر من فعل بالترتيب (لحد 30 فعل) لو الأمر طلب كذا — بس ممنوع فعلين على نفس النص مرتين.",
  "9) لو الأمر مش مفهوم أو النص المطلوب تعديله مش موجود خالص في القايمة ولا في الصور: رجّع actions فاضية وقول السبب في say — وقول للمستخدم يكتب النص بالحرف زي ما هو ظاهر في الملف. ولو في صفحات ما وصلتش لك (هيقولك في الملاحظة)، قول بالصراحة إن الصفحات دي مش قدامك ومتدّعيش إنك دورت في كل حاجة.",
  "10) الأسئلة المعلوماتية («عدّ كام»، «كام اسم»، «مين هو»، «اكتبلي الأسماء»): جاوب في lines من غير أي actions — عدّ من القايمة والصور بالظبط، ولو المطلوب اسم جزئي («زياد محمد حامد») دوّر على كل الأسماء اللي بتبدأ أو بتشبه الجزء ده وعدّهم وجيبهم في lines، ومتقولش «مش موجود» وعندك أسماء شبهه.",
  "11) ممنوع نهائيًا تكتب LaTeX أو Markdown في أي نص جديد بتضيفه أو تستبدله — لا \\frac ولا \\text ولا \\mathrm ولا ^ ولا _ ولا ** ولا # ولا $ — الرياضيات بتتكتب بنص عادي مقروء: x² و Δx = 16/2 و ½ و x = 2t² و t₁ = 1 s.",
  "12) تعديل قيمة أو رقم أو اسم مكتوب جوه صورة (زي «خلي فلان اللي جايب 26 يجيب 30» أو «بدل الكلام ده في الصورة»): لازم ينفّذ بـ editImage على مكان الكتابة القديمة بالظبط — بس لو الكتابة دي جوه صورة فعلًا. لو المستند نصي (فيه قايمة نص والقيمة فيها) فدي استبدال نص عادي بفعل replace بالقاعدة 13 — ممنوع editImage في ملف مفيهوش صور. ولو القيمة واضحة، ممنوع ترجع من غير أفعال أو تقول إنك مش قادر — نفّذ على طول وسيب التنفيذ لنا.",
  "13) لما تغيّر رقم أو قيمة مرتبطة بشخص معين في مستند نصي: find لازم يشمل اسم الشخص أو جزء مميز من سطره مع القيمة القديمة (ممنوع الرقم لوحده عشان ما تبدلش رقم حد تاني بالغلط)، وreplace نفس الجزء بس بالقيمة الجديدة.",
  "",
  "حقل lines (مهم للترتيب): لما النتيجة فيها أكتر من حاجة (أجوبة، تعديلات متعددة، عدّ، أسماء)، ابعث قايمة أسطر مرتبة، كل عنصر سطر واحد مختصر ومكتوب كويس — الأجوبة بأرقامها زي «1) b) Software»، واللغة حسب لغة المستند. دي اللي بتتعرض للمستخدم مرتبة في البانل.",
  "",
  "شكل الرد — JSON واحد بس من غير أي شرح حواليه ولا علامات كود:",
  '{"say":"جملة قصيرة بالعربي المصرية بتوصف اللي عملته (أو ليه معرفتش)","lines":["سطر مرتب 1","سطر مرتب 2"],"actions":[{"type":"...","find":"..."}]}',
].join("\n");

interface AiEditBody {
  prompt?: string;
  inventory?: string;
  /** صور صفحات المستند (dataURL) لو الملف متصور — الـ AI بيقراها بالرؤية */
  images?: string[];
  /** عدد صور الملف الكلي لو أكتر من المتبعت — عشان الموديل ما يدّعيش إنه شاف كل حاجة */
  imagesTotal?: number;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}

/** إرشادات لما في صور من الملف المفتوح مع الرسالة — بسوااء مستند متصور خالص
 * أو نص + صور (كلام مكتوب على صور، صفحات PDF) */
const VISION_NOTE = [
  "ملاحظة مهمة: مع الرسالة دي صور من الملف المفتوح نفسه (صفحات متصورة أو صور أو كلام مكتوب على صور).",
  "الصور متسلسلة بأرقامها: قبل كل صورة نص «صورة N من الملف:» — الرقم N ده هو اللي بتستخدمه في page لأفعال annotateImage وhighlightImage وeditImage، لازم يطابق.",
  "اقرا الصور بالحرف عشان تفهم الملف كله — ولو المستخدم طلب جواب أو معلومة من الصور استخدمها.",
  "لو مفيش قايمة نص خالص (المستند متصور): النص جوه الصور مش نص حقيقي في المحرر — ممنوع تستخدم replace/deleteWord/deleteBlock/color/bold/underline/insertAfter عليه. التعديل الفعلي هنا: editImage (تغيير قيمة أو كلمة مكتوبة جوه الصورة نفسها) وannotateImage (كتابة على صفحة الصورة في مكانها) وhighlightImage (تظليل كلمة/منطقة) وappend (فقط لو المستخدم طلب إضافة في الآخر صراحةً). لما المستخدم يطلب حل الملف اكتب كل جواب في مكانه جنب سؤاله بـ annotateImage — مش في آخر الملف. ولما يطلب تغيير قيمة مكتوبة جوه الصورة (درجة، رقم، اسم) استخدم editImage في مكانها بالظبط — ممنوع تقول «مش قادر» والقيمة واضحة قدامك.",
  "لو القايمة النصية موجودة: القايمة هي النص الحقيقي القابل للتعديل بأفعال النص؛ والصور تتعدل عليها بـ annotateImage وhighlightImage بس.",
].join("\n");

const VALID_TYPES = new Set([
  "replace",
  "deleteWord",
  "deleteBlock",
  "color",
  "bold",
  "underline",
  "insertAfter",
  "append",
  "annotateImage",
  "highlightImage",
  "editImage",
]);
const COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

/** استخراج JSON من رد الموديل — بيتحمل فنص كود وعلامات وشرح حواليه */
function parseLooseJson(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  let s = raw.trim();
  s = s.replace(/```(?:json)?/gi, "");
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  s = s.slice(a, b + 1);
  try {
    return JSON.parse(s) as Record<string, unknown>;
  } catch {
    /* محاولة أخيرة: شيل الفواصل الواقفة قبل أقواس القفل */
    try {
      return JSON.parse(s.replace(/,\s*([}\]])/g, "$1")) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

/** تنضيف الأفعال — أنواع معروفة بس ونصوص مقصوصة وألوان hex بس وأرقام آمنة */
function sanitizeActions(input: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(input)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const it of input.slice(0, 30)) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const type = typeof o.type === "string" ? o.type.trim() : "";
    if (!VALID_TYPES.has(type)) continue;
    const str = (v: unknown, max: number) =>
      typeof v === "string" ? v.slice(0, max) : "";
    const num = (v: unknown, min: number, max: number) => {
      const n = typeof v === "number" ? v : Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
    };
    const act: Record<string, unknown> = { type };
    const find = str(o.find, 400);
    if (find) act.find = find;
    const replace = str(o.replace, 400);
    if (replace) act.replace = sanitizeAiText(replace);
    const text = str(o.text, 600);
    if (text) act.text = sanitizeAiText(text);
    const color = str(o.color, 20);
    if (color && COLOR_RE.test(color)) act.color = color;
    const page = num(o.page, 1, 60);
    if (page !== undefined) act.page = Math.round(page);
    const xPct = num(o.xPct, 0, 100);
    if (xPct !== undefined) act.xPct = xPct;
    const yPct = num(o.yPct, 0, 100);
    if (yPct !== undefined) act.yPct = yPct;
    const wPct = num(o.wPct, 0, 100);
    if (wPct !== undefined) act.wPct = wPct;
    const hPct = num(o.hPct, 0, 100);
    if (hPct !== undefined) act.hPct = hPct;
    const size = num(o.size, 10, 120);
    if (size !== undefined) act.size = Math.round(size);
    out.push(act);
  }
  return out;
}

/** تنضيف أسطر العرض المرتب — نصوص بس، متقصصة، لحد 30 سطر */
function sanitizeLines(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .slice(0, 30)
    .map((v) => v.trim().slice(0, 400));
}

export async function POST(req: Request) {
  const t0 = Date.now();
  try {
    const body = (await req.json()) as AiEditBody;
    const prompt = (body.prompt ?? "").toString().slice(0, 2000);
    const inventory = (body.inventory ?? "").toString().slice(0, 24000);
    const images = Array.isArray(body.images)
      ? body.images
          .filter((u) => typeof u === "string" && u.startsWith("data:image/"))
          .slice(0, 12)
      : [];
    const imagesTotal = Math.max(
      0,
      Math.min(200, Math.round(Number(body.imagesTotal) || 0))
    );
    const history = Array.isArray(body.history)
      ? body.history
          .filter(
            (m) =>
              m &&
              (m.role === "user" || m.role === "assistant") &&
              typeof m.content === "string" &&
              m.content.trim()
          )
          .slice(-4)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 600) }))
      : [];

    if (!prompt.trim()) {
      return NextResponse.json(
        { error: "اكتب الأمر الأول يا صاحبي — مثلاً: خلي كلمة كذا باللون الأصفر" },
        { status: 400 }
      );
    }
    if (!inventory.trim() && images.length === 0) {
      return NextResponse.json(
        { error: "المستند فاضي — اكتب أو الصق حاجة الأول وبعدين كلّم الـ AI" },
        { status: 400 }
      );
    }

    /* الرؤية تشتغل في الحالتين: مستند متصور خالص، أو نص + صور من الملف المفتوح */
    const useVision = images.length > 0;
    console.log(
      "[ai-edit]",
      new Date().toISOString().slice(11, 19),
      `أمر جديد ${prompt.length} حرف — ${useVision ? `${images.length} صورة${imagesTotal > images.length ? ` من ${imagesTotal}` : ""} + ${inventory.length} حرف نص` : `مستند ${inventory.length} حرف`}، تاريخ ${history.length}`
    );

    const zai = await ZAI.create();
    type ChatBody = Parameters<typeof zai.chat.completions.create>[0];

    const userText = inventory.trim()
      ? `محتوى المستند الحالي (كل سطر = فقرة بالترتيب):\n${inventory}\n\nالطلب: ${prompt}`
      : `الطلب: ${prompt}`;

    /* لو الملف فيه صفحات أكتر من اللي اتبعتت — لازم الموديل يعرف كده
     * وما يدّعيش إنه «دور في كل الصفحات» وهو ما شافش الباقي */
    const visionNote =
      useVision && imagesTotal > images.length
        ? `${VISION_NOTE}\n\nتحذير مهم: الملف كله فيه ${imagesTotal} صورة/صفحة، وانت شايف أول ${images.length} واحدة بس (صورة 1 لحد صورة ${images.length}). الصفحات ${images.length + 1}–${imagesTotal} مش واصلك خالص — لو المطلوب ممكن يكون فيها، قول للمستخدم بالصراحة: «الصفحات ${images.length + 1}–${imagesTotal} مش قدامي» واطلب منه ينسخ الصفحة دي لوحدها أو يقول المطلوب في صفحة من الصفحات اللي قدامك. ممنوع تعدّي إنك دورت في الملف كله وملقيتش حاجة.`
        : VISION_NOTE;

    const messages: Array<Record<string, unknown>> = useVision
      ? [
          { role: "system", content: `${SYSTEM_PROMPT}\n\n${visionNote}` },
          ...history,
          {
            role: "user",
            content: [
              { type: "text", text: userText },
              ...images.flatMap((url, i) => [
                {
                  type: "text",
                  text: `صورة ${i + 1} من الملف: (page=${i + 1} في annotateImage وhighlightImage)`,
                },
                { type: "image_url", image_url: { url } },
              ]),
            ],
          },
        ]
      : [
          { role: "system", content: SYSTEM_PROMPT },
          ...history,
          { role: "user", content: userText },
        ];

    const completionBody = {
      messages,
      max_tokens: 2400,
      thinking: { type: "disabled" },
    } as unknown as ChatBody;

    /* استدعاء واحد للموديل بمهلة 90 ثانية — ولو وقع (تأخير/رد فاضي/مش JSON)
     * بنجرب مرة كمان أوتوماتيك قبل ما نرجّع غلط للمستخدم */
    const callModel = () =>
      Promise.race([
        useVision
          ? (
              zai.chat.completions as unknown as {
                createVision: (b: ChatBody) => ReturnType<typeof zai.chat.completions.create>;
              }
            ).createVision(completionBody)
          : zai.chat.completions.create(completionBody),
        new Promise<never>((_resolve, reject) =>
          setTimeout(() => reject(new Error("الرد اتأخر أكتر من 90 ثانية")), 90_000)
        ),
      ]);

    let parsed: Record<string, unknown> | null = null;
    let raw = "";
    let lastFail = "";
    /* غلطات التوكن (401 / missing X-Token) بتحصل لما المنصة بتدوّر التوكن —
     * فشل سريع ورخيص، فبنعيد المحاولة أكتر وبانتظار أطول لحد ما التوكن
     * الجديد يثبت. باقي الأخطاء (مهلة/رد فاضي) محاولتين كفاية */
    for (let attempt = 1; attempt <= 4 && !parsed; attempt += 1) {
      try {
        const res = await callModel();
        raw =
          (res as { choices?: Array<{ message?: { content?: string } }> })?.choices?.[0]
            ?.message?.content ?? "";
        if (!raw.trim()) {
          lastFail = "الـ AI رجّع رد فاضي";
          console.error(`[ai-edit] محاولة ${attempt}: رد فاضي بعد`, Date.now() - t0, "ms");
        } else {
          parsed = parseLooseJson(raw);
          if (!parsed) {
            lastFail = "الـ AI رجّع رد مش مفهوم";
            console.error(`[ai-edit] محاولة ${attempt}: رد مش JSON —`, raw.slice(0, 300));
          }
        }
      } catch (e) {
        lastFail = errText(e);
        console.error(`[ai-edit] محاولة ${attempt} وقعت:`, lastFail);
      }
      if (attempt < 4 && !parsed) {
        const auth = /401|x-token|unauthorized/i.test(lastFail);
        /* مش غلط توكن ومحاولتين خلصوا — مفيش فايدة من تالت */
        if (!auth && attempt >= 2) break;
        await new Promise((r) => setTimeout(r, auth ? 4000 : 1500));
      }
    }

    if (!parsed) {
      const auth = /401|x-token|unauthorized/i.test(lastFail);
      console.error("[ai-edit] فشل نهائي —", lastFail);
      return NextResponse.json(
        {
          error: auth
            ? "خدمة الـ AI رفضت الاتصال (التوكن بتاع المنصة بيتدوّر مؤقتًا) — جرب تاني بعد دقيقة وهيمشي تمام"
            : lastFail === "الـ AI رجّع رد مش مفهوم"
              ? "الـ AI رجّع رد مش مفهوم — جرب صياغة الأمر تاني"
              : `الـ AI مش قادر يرد دلوقتي (${lastFail}) — جرب تاني بعد ثواني`,
        },
        { status: 502 }
      );
    }
    const actions = sanitizeActions(parsed.actions);
    const lines = sanitizeLines(parsed.lines);
    const say = typeof parsed.say === "string" ? parsed.say.slice(0, 600) : "";
    console.log(
      "[ai-edit]",
      `تم بعد ${Date.now() - t0}ms — ${actions.length} فعل، ${lines.length} سطر عرض:`,
      JSON.stringify(actions).slice(0, 400)
    );
    return NextResponse.json({ say, lines, actions });
  } catch (err) {
    console.error("[ai-edit] خطأ:", errText(err));
    return NextResponse.json(
      { error: "الـ AI مش قادر يرد دلوقتي — المزود واقف لحظة. جرب تاني بعد ثواني" },
      { status: 502 }
    );
  }
}
