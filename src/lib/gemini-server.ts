/* ============ مركز Gemini API الموحد على السيرفر ============
 * المشكلة اللي كانت بتحصل: الكود بيبعت موديل ثابت محفوظ في الإعدادات
 * حتى لو الموديل ده مش متاح للمفتاح — فبيرجع 404 ورسالة «الموديل مش متاح».
 *
 * الحل النهائي (Dynamic Model Fetch):
 * 1) أول ما الكويز أو المساعد يشتغل — بنعمل GET لرابط:
 *    https://generativelanguage.googleapis.com/v1beta/models?key=API_KEY
 *    عشان نجيب قائمة الموديلات المتاحة فعلاً على المفتاح ده.
 * 2) بنختار تلقائيًا أي موديل فيه كلمة flash ويدعم generateContent
 *    (gemini-2.5-flash أو gemini-2.0-flash أو gemini-1.5-flash أو غيره)
 *    ونستخدمه مباشرة في الطلب:
 *    POST https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent?key=API_KEY
 * 3) لو حصل أي خطأ من Google — بنرجّع نص error.message الحقيقي اللي راجع
 *    من السيرفر كما هو، من غير أي رسايل ثابتة قديمة، عشان السبب يبان بدقة.
 * 4) لو الموديل المختار فصل فجأة (404) — بنعمل resolve جديد ونحاول مرة كمان.
 * النتيجة محفوظة في كاش 10 دقايق لكل مفتاح عشان ما نبطئش كل طلب. */

const BASE = "https://generativelanguage.googleapis.com/v1beta";

/* ---------- استخراج رسالة الخطأ الحقيقية من رد Google ---------- */
export function extractApiMsg(data: unknown): string {
  const err = (data as { error?: { message?: string } | Array<{ message?: string }> })
    ?.error;
  if (Array.isArray(err)) return (err[0]?.message ?? "").trim();
  return (err?.message ?? "").trim();
}

/** الرسالة اللي بتتعرض للمستخدم: نص الخطأ الحقيقي من Google زي ما هو —
 * مفيش أي رسايل جاهزة قديمة زي «الموديل اللي مختاره مش متاح». */
export function googleRealError(status: number, apiMsg: string): string {
  const m = (apiMsg || "").trim();
  return m
    ? `حصل خطأ من Google (${status}): ${m}`
    : `حصل خطأ من Google (${status}) من غير تفاصيل — اتأكد من النت والمفتاح وجرّب تاني.`;
}

/* ---------- جلب قائمة الموديلات المتاحة فعلاً للمفتاح ---------- */
interface GeminiModelInfo {
  name?: string;
  supportedGenerationMethods?: string[];
}

export async function listGeminiModels(
  apiKey: string
): Promise<{ ok: true; models: string[] } | { ok: false; status: number; message: string }> {
  const models: string[] = [];
  let pageToken = "";
  /* بنجيب كل الصفحات (لو القائمة طويلة وفيها nextPageToken) عشان مفيش
   * موديل flash متاح يضيع من الليستة — pageSize=1000 أكبر مسموح به */
  for (let page = 0; page < 5; page++) {
    const url =
      `${BASE}/models?pageSize=1000&key=${encodeURIComponent(apiKey)}` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");
    const r = await fetch(url, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    const data = (await r.json().catch(() => null)) as unknown;
    if (!r.ok) {
      return { ok: false, status: r.status, message: extractApiMsg(data) };
    }
    const raw = (data as { models?: GeminiModelInfo[] })?.models ?? [];
    for (const m of raw) {
      if (!(m.supportedGenerationMethods ?? []).includes("generateContent")) continue;
      const name = (m.name ?? "").replace(/^models\//, "");
      if (name) models.push(name);
    }
    const next = (data as { nextPageToken?: string })?.nextPageToken ?? "";
    if (!next) break;
    pageToken = next;
  }
  return { ok: true, models };
}

/* ---------- اختيار أحسن موديل flash بيدعم generateContent ---------- */
const PREFERRED = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"];
/* موديلات flash خاصة مش مناسبة للشات/الأسئلة (صوت وصور و embed) */
const BAD_SUB = ["tts", "image", "audio", "live", "computer-use", "robotics", "embedding", "aqa"];

export function pickFlashModel(models: string[]): string | null {
  const flashes = models.filter((n) => {
    const low = n.toLowerCase();
    return low.includes("flash") && !BAD_SUB.some((b) => low.includes(b));
  });
  if (!flashes.length) return null;
  for (const p of PREFERRED) {
    if (flashes.includes(p)) return p;
  }
  /* ترتيب ذكي: الموديلات الرسمية الأحدث الأول، وlit/preview/exp في الآخر */
  const rank = (n: string): number => {
    const low = n.toLowerCase();
    let r = 0;
    if (low.includes("lite")) r += 6;
    if (low.includes("preview")) r += 4;
    if (low.includes("exp")) r += 8;
    const ver = /gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1];
    if (ver) r -= parseFloat(ver);
    return r;
  };
  return [...flashes].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/* ---------- كاش الموديل المحلول لكل مفتاح (10 دقايق) ---------- */
const cache = new Map<string, { model: string; at: number }>();
const TTL = 10 * 60 * 1000;

export function invalidateGeminiModel(apiKey: string): void {
  cache.delete(apiKey);
}

export type GeminiResolve =
  | { ok: true; model: string }
  | { ok: false; status?: number; message: string };

/** النقطة المركزية: بيجيب موديلات المفتاح ويختار flash شغال —
 * في كاش 10 دقايق، ولو فشل بيرجع السبب الحقيقي من Google. */
export async function resolveGeminiModel(
  apiKey: string,
  opts?: { force?: boolean }
): Promise<GeminiResolve> {
  const hit = cache.get(apiKey);
  if (!opts?.force && hit && Date.now() - hit.at < TTL) {
    return { ok: true, model: hit.model };
  }
  let listed: Awaited<ReturnType<typeof listGeminiModels>>;
  try {
    listed = await listGeminiModels(apiKey);
  } catch (err) {
    const aborted = err instanceof Error && /abort|timeout/i.test(err.name + err.message);
    return {
      ok: false,
      message: aborted
        ? "الطلب لسيرفرات Google اتأخر — اتأكد إن النت شغال وجرّب تاني."
        : "مش قادر أوصل لسيرفرات Google — اتأكد إن النت شغال وجرّب تاني.",
    };
  }
  if (!listed.ok) {
    return { ok: false, status: listed.status, message: listed.message };
  }
  const model = pickFlashModel(listed.models);
  if (!model) {
    return {
      ok: false,
      message:
        "المفتاح ده مفيهوش ولا موديل flash متاح لتوليد المحتوى — جرب تعمل مفتاح جديد مجاني من aistudio.google.com/apikey.",
    };
  }
  cache.set(apiKey, { model, at: Date.now() });
  return { ok: true, model };
}

/* ---------- استدعاء generateContent بالموديل المتاح + إعادة محاولة ذكية ---------- */
export type GeminiGenerateResult =
  | { ok: true; data: Record<string, unknown>; model: string }
  | { ok: false; status: number; message: string };

/** بيرسل طلب generateContent للموديل المتاح للمفتاح تلقائيًا —
 * ولو الموديل رجع 404 بيرجّع resolve جديد ويحاول مرة كمان بموديل تاني. */
export async function geminiGenerate(
  apiKey: string,
  body: Record<string, unknown>
): Promise<GeminiGenerateResult> {
  const first = await resolveGeminiModel(apiKey);
  if (!first.ok) {
    return { ok: false, status: first.status ?? 401, message: first.message };
  }

  const attempt = async (model: string) => {
    const r = await fetch(
      `${BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(120000),
      }
    );
    const data = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: r.status, data };
  };

  let res = await attempt(first.model);

  /* لو الموديل فصل فجأة (404) — نعمل resolve جديد بموديل تاني ونحاول كمان مرة */
  if (res.status === 404) {
    invalidateGeminiModel(apiKey);
    const second = await resolveGeminiModel(apiKey, { force: true });
    if (second.ok && second.model !== first.model) {
      res = await attempt(second.model);
      if (res.status === 200 && res.data) {
        return { ok: true, data: res.data, model: second.model };
      }
    }
  }

  if (res.status >= 200 && res.status < 300 && res.data) {
    return { ok: true, data: res.data, model: first.model };
  }
  return {
    ok: false,
    status: res.status || 502,
    message: extractApiMsg(res.data),
  };
}
