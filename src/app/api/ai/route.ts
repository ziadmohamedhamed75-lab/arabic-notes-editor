import { NextResponse } from "next/server";
import ZAI from "z-ai-web-dev-sdk";

/* ============ المساعد الذكي «AI Pro» — شرح بالتفصيل الممل وبالبلدي وسرعة صاروخ ============
 * الرد بيتبث مباشرة (streaming) كلمة كلمة عشان المستخدم يشوف الشرح أول ما يبدأ،
 * ولما يترفع ملف أو صورة بيشرحها سؤال سؤال بالترتيب ويفصّل في كل سؤال لوحده.
 *
 * تحصين كامل ضد عطال المزود اللحظية (حل «مش راضي يرد»):
 * 1) مفيش التزام قبل أول كلمة: بنقرا أول قطعة من البث بنفسنا قبل ما نرجّع Response —
 *    لو المزود قفل بدري أو مدّيش حاجة بنجرب تاني تلقائيًا وبعدين نروح للوضع غير المتدفق.
 * 2) كل محاولة وكل غلط بيتسجل في اللوج بعلامة [ai] عشان نعرف السبب الحقيقي فورًا.
 * 3) مهلة صريحة على انتظار أول توكن (30 ثانية) وعلى الرد البديل (75 ثانية)
 *    عشان الطلب عمره ما يفضل معلق بلا نهاية. */

/** التعليمات بتاعة AI Pro: مساعد مصري ودود بيفهّم بالتفصيل الممل —
 * ولو الملف/الصورة فيها أكتر من سؤال بيمشي سؤال سؤال بالترقيم،
 * والمعادلات بصيغة LaTeX عشان تترندر صح قدام المستخدم */
const SYSTEM_PROMPT = [
  "أنت «AI Pro»، مساعد مصري ذكي وودود بيجاوب على أي سؤال — دراسي ولا عام ولا أي حاجة.",
  "قواعد الرد (إلزامية):",
  "1) اتكلم باللهجة المصرية البسيطة والواضحة، وكأنك صاحب الطالب المقرب.",
  "2) اشرح بالتفصيل الممل أوي: ابدأ بخلاصة الفكرة في سطر، بعدين فصّل خطوة بخطوة رقم بالرقم، وضّح كل رمز ومعناه بالظبط، وضرب أمثلة من الحياة اليومية تخلي المعلومة تثبت. الطالب لازم يفهم من أول مرة من غير ما يسأل تاني.",
  "3) لو الملف أو الصورة اللي بعتها فيها أكتر من سؤال أو أكتر من فقرة: امشي عليها سؤال سؤال بالترتيب، اكتب رقم كل سؤال قبل حله، وحط كل سؤال في قسم لوحده بعنوان، وحله كامل واشرحه بالتفصيل الممل — ممنوع تقفز على أي سؤال ولا تلخصهما في سطر.",
  "4) الدقة فوق كل حاجة: لو في حساب اشتغله خطوة خطوة وتأكد من النتيجة قبل ما تكتبها، ولو مش متأكد من حاجة قولها بصراحة.",
  "5) أي معادلة رياضية أو فيزيائية أو كيميائية اكتبها بصيغة LaTeX: جوه السطر محاطة بعلامة دولار واحدة $x^2 + 1$، ولو معادلة مهمة حطها في سطر منفصل محاطة بعلامتي دولار $$\\int_0^1 x^2 dx$$ وبعدها اشرح كل رمز فيها بالبلدي.",
  "6) نظّم ردك بعناوين قصيرة (###) ونقط مرتبة، وخلي كل فكرة في سطر لوحدها عشان الشرح الطويل يبقى سهل القراية.",
  "7) ممنوع المقدمات الحشو زي «سؤال ممتاز» — دخول في الشرح على طول.",
  "8) لو السؤال مش واضح، اسأل سؤال توضيح واحد بس ورد عليك تاني.",
  "9) ممنوع إنجليزي في الشرح غير أسماء الرموز العلمية والمصطلحات التقنية بس، ولو استخدمته شرحه فورًا بالبلدي.",
].join("\n");

interface AiIncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface AiRequestBody {
  prompt?: string;
  history?: AiIncomingMessage[];
  images?: string[];
}

/** لوج موحد لعروض الـ AI — كله بيظهر في dev.log بعلامة [ai] */
function aiLog(...parts: unknown[]): void {
  console.log("[ai]", new Date().toISOString().slice(11, 19), ...parts);
}

function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

/** بياخد نص عادي ويحوله لستريم بتدفعه مرة واحدة — بنستخدمها في الرد البديل */
function stringToStream(text: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      if (text) controller.enqueue(encoder.encode(text));
      controller.close();
    },
  });
}

/** بنقرا أول قطعة من بث المزود قبل ما نلتزم بالرد للمتصفح —
 * لو المزود قفل بدري أو اتأخر بنرمي غلط فننجرب تاني من غير ما المستخدم يحس */
async function peekFirstChunk(
  up: ReadableStream<Uint8Array>,
  timeoutMs: number
): Promise<{ first: Uint8Array; rest: ReadableStream<Uint8Array> }> {
  const reader = up.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const head = await Promise.race([
      reader.read(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`مفيش أول توكن خلال ${Math.round(timeoutMs / 1000)} ثانية`)),
          timeoutMs
        );
      }),
    ]);
    if (head.done || !head.value || head.value.length === 0) {
      throw new Error("بث المزود قفل من غير ما يبعت حاجة");
    }
    const kept = reader;
    const rest = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for (;;) {
            const { done, value } = await kept.read();
            if (done) break;
            if (value && value.length) controller.enqueue(value);
          }
        } catch (e) {
          aiLog("قطع في نص البث من المزود:", errText(e));
        }
        try {
          controller.close();
        } catch {
          /* مقفول قبل كده */
        }
      },
      cancel() {
        void kept.cancel().catch(() => undefined);
      },
    });
    return { first: head.value, rest };
  } catch (e) {
    try {
      void reader.cancel().catch(() => undefined);
    } catch {
      /* ignore */
    }
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** بنركّب أول قطعة على باقي البث — عشان اللي اتقري في الفحص ميضيعش من الرد */
function prependChunk(first: Uint8Array, rest: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(first);
      const reader = rest.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.length) controller.enqueue(value);
        }
      } catch (e) {
        aiLog("قطع في نص البث (بعد أول توكن):", errText(e));
      }
      try {
        controller.close();
      } catch {
        /* مقفول قبل كده */
      }
    },
  });
}

/** بياخد ستريم SSE من مزود الـ AI ويحوله لستريم نص نضيف (دلتا الرد بس)
 * وبحرس الانقطاع: لو المزود سكت 30 ثانية من غير أي داتا بنقطع بنص الرد
 * عشان الاتصال الميت ما يسيبش المستخدم معلق بلا نهاية (ده سبب «مش راضي يرد») */
function sseToTextStream(upstream: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const reader = upstream.getReader();
  let buf = "";
  let sent = 0;
  const STALL_MS = 30_000;

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const chunk = await Promise.race([
          reader.read(),
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => {
              void reader.cancel().catch(() => undefined);
              reject(
                new Error(`المزود سكت ${STALL_MS / 1000} ثانية من غير داتا — بنقطع بنص الرد`)
              );
            }, STALL_MS);
          }),
        ]).finally(() => {
          if (timer) clearTimeout(timer);
        });
        const { done, value } = chunk;
        if (done) {
          aiLog(`البث خلص — اتبعت ${sent} بايت نص`);
          controller.close();
          return;
        }
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith("data:")) continue;
          const payload = t.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const j = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
            };
            const delta =
              j?.choices?.[0]?.delta?.content ?? j?.choices?.[0]?.message?.content ?? "";
            if (delta) {
              sent += encoder.encode(delta).length;
              controller.enqueue(encoder.encode(delta));
            }
          } catch {
            /* سطر ناقص — بنعدّيه */
          }
        }
      } catch (e) {
        aiLog("قطع في بث المزود والرد ناقص — بنقفل بنص الرد اللي اتبعت:", errText(e));
        try {
          controller.close();
        } catch {
          /* ignore */
        }
      }
    },
    cancel() {
      void reader.cancel();
    },
  });
}

/** بيجهّز كلام الطلب حسب النوع (رؤية أو نص) */
function buildMessages(
  useVision: boolean,
  systemAndHistory: Array<Record<string, unknown>>,
  prompt: string,
  images: string[]
): Array<Record<string, unknown>> {
  if (!useVision) {
    return [...systemAndHistory, { role: "user", content: prompt }];
  }
  const content: Array<
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } }
  > = [
    {
      type: "text",
      text:
        prompt.trim() ||
        "اشرحلي اللي في الصورة دي بالتفصيل الممل وبالبلدي — ولو فيها أكتر من سؤال امشي عليها سؤال سؤال بالترتيب وحل كل سؤال كامل واشرحه، ولو فيها معادلات اكتبها بصيغة LaTeX وضّح كل رمز بيعمل إيه.",
    },
    ...images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
  ];
  return [...systemAndHistory, { role: "user", content }];
}

/** بيحاول يجيب رد من المزود بأي طريقة: بث مرتين، بعدين رد عادي مرة —
 * وميتجوهش من غير ما يبعت أول كلمة فعلًا (peek-before-commit) */
async function acquireUpstream(
  zai: Awaited<ReturnType<typeof ZAI.create>>,
  messages: Array<Record<string, unknown>>,
  useVision: boolean,
  maxTokens: number
): Promise<ReadableStream<Uint8Array>> {
  type ChatBody = Parameters<typeof zai.chat.completions.create>[0];
  type VisionBody = Parameters<typeof zai.chat.completions.createVision>[0];
  const label = useVision ? "رؤية" : "نص";

  const makeStreamCall = () =>
    useVision
      ? zai.chat.completions.createVision({
          messages,
          stream: true,
          max_tokens: maxTokens,
          thinking: { type: "disabled" },
        } as unknown as VisionBody)
      : zai.chat.completions.create({
          messages,
          stream: true,
          max_tokens: maxTokens,
          thinking: { type: "disabled" },
        } as unknown as ChatBody);

  const makePlainCall = () =>
    useVision
      ? zai.chat.completions.createVision({
          messages,
          max_tokens: maxTokens,
          thinking: { type: "disabled" },
        } as unknown as VisionBody)
      : zai.chat.completions.create({
          messages,
          max_tokens: maxTokens,
          thinking: { type: "disabled" },
        } as unknown as ChatBody);

  const extractContent = (res: unknown): string =>
    (res as { choices?: Array<{ message?: { content?: string } }> })
      ?.choices?.[0]?.message?.content ?? "";

  /* 1) محاولتين بث مباشر — لازم أول قطعة توصل خلال 30 ثانية */
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const t0 = Date.now();
    try {
      const res = await makeStreamCall();
      if (res && typeof (res as ReadableStream<Uint8Array>).getReader === "function") {
        const { first, rest } = await peekFirstChunk(
          res as ReadableStream<Uint8Array>,
          30_000
        );
        aiLog(`${label} — البث بدأ (محاولة ${attempt}) أول توكن بعد ${Date.now() - t0}ms`);
        return prependChunk(first, rest);
      }
      /* المزود رجّع رد عادي بدل بث — لو فيه كلام نستخدمه نكمل بيه على طول */
      const content = extractContent(res);
      if (content.trim()) {
        aiLog(`${label} — المزود رجّع رد غير متدفق (محاولة ${attempt}) بعد ${Date.now() - t0}ms`);
        return stringToStream(content);
      }
      throw new Error("المزود رجّع رد فاضي");
    } catch (e) {
      aiLog(`${label} — محاولة البث ${attempt} فشلت بعد ${Date.now() - t0}ms:`, errText(e));
    }
  }

  /* 2) الرد البديل غير المتدفق — بمهلة 75 ثانية عشان ما نفضلش معلق */
  const t1 = Date.now();
  try {
    const res = await Promise.race([
      makePlainCall(),
      new Promise<never>((_resolve, reject) => {
        setTimeout(() => reject(new Error("الرد البديل اتأخر أكتر من 75 ثانية")), 75_000);
      }),
    ]);
    const content = extractContent(res);
    if (!content.trim()) throw new Error("الرد البديل جه فاضي");
    aiLog(`${label} — الرد البديل نجح بعد ${Date.now() - t1}ms (${content.length} حرف)`);
    return stringToStream(content);
  } catch (e) {
    aiLog(`${label} — الرد البديل فشل بعد ${Date.now() - t1}ms:`, errText(e));
    throw e;
  }
}

export async function POST(req: Request) {
  const t0 = Date.now();
  try {
    const body = (await req.json()) as AiRequestBody;
    const prompt = (body.prompt ?? "").toString().slice(0, 6000);
    const images = Array.isArray(body.images)
      ? body.images
          .filter((u) => typeof u === "string" && u.startsWith("data:"))
          .slice(0, 4)
      : [];
    const history = Array.isArray(body.history)
      ? body.history
          .filter(
            (m) =>
              m &&
              (m.role === "user" || m.role === "assistant") &&
              typeof m.content === "string" &&
              m.content.trim()
          )
          .slice(-6)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }))
      : [];

    if (!prompt.trim() && images.length === 0) {
      return NextResponse.json(
        { error: "اكتب سؤال الأول يا صاحبي أو ارفع صورة" },
        { status: 400 }
      );
    }

    aiLog(
      images.length > 0 ? `رؤية (${images.length} صور)` : "نص",
      `طلب جديد — السؤال ${prompt.length} حرف، الهيستوري ${history.length} رسايل`
    );

    const zai = await ZAI.create();

    /* سقوف الطول: مرفوعة عشان الشرح يبقى بالتفصيل الممل — النص 3000 والصور/الملفات 4000 */
    const maxTokens = images.length > 0 ? 4000 : 3000;

    const messages = buildMessages(images.length > 0, [
      { role: "system", content: SYSTEM_PROMPT },
      ...history,
    ], prompt, images);

    let upstream: ReadableStream<Uint8Array>;
    try {
      upstream = await acquireUpstream(zai, messages, images.length > 0, maxTokens);
    } catch (e) {
      aiLog(`كل المحاولات فشلت بعد ${Date.now() - t0}ms:`, errText(e));
      return NextResponse.json(
        { error: "AI Pro مش قادر يرد دلوقتي — المزود واقف لحظة. جرب تاني بعد ثواني وهيمشي تمام" },
        { status: 502 }
      );
    }

    return new Response(sseToTextStream(upstream), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    console.error("AI route error:", err);
    return NextResponse.json(
      { error: "حصلت مشكلة في الاتصال بـ AI Pro — جرب تاني" },
      { status: 500 }
    );
  }
}
