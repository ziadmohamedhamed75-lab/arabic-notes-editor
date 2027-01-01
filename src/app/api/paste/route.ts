import { NextRequest, NextResponse } from "next/server";

/* ============ مخزن سحابي للملخصات — طلب المستخدم للحل النهائي للـQR ============
 * «لما المستخدم يضغط على زرار QR Code ارفع محتوى المحرر بالكامل على خدمة
 *  تخزين نصوص سحابية مجانية سريعة بدون تسجيل، عشان تاخد رابط قصير جداً
 *  (ID صغير) وتحوله لكود QR واحد بس»
 *
 * بنجرب المزوّدين واحد ورا التاني (لو واحد رفض بنقعد للتاني فورًا):
 *  1) paste.rs    — POST نص خام ← بيرجع رابط زي https://paste.rs/TEpa9
 *  2) dpaste.org  — POST API بتصريح سنة كاملة ← https://dpaste.org/PMwHD/raw
 *  3) jsonblob.com — POST JSON ← بيرجع ID في الهيدر Location
 *  4) dpaste.com  — POST API بتصريح 365 يوم
 *
 * الجلب بيبقى من نفس الراوت ده (?p=..&u=..) عشان صفحة القارئ ما تقابش
 * أي مشاكل CORS خالص — السيرفر هو اللي بيجيب المحتوى ويرجعه. */

const TIMEOUT_MS = 14000;
/** حد أقصى معقول للمحتوى (24 ميجا — بيغطي أي ملخص وصور مضغوطة) */
const MAX_UPLOAD = 24 * 1024 * 1024;
/** حجم القطعة الواحدة — أصغر حد عند المزودين (dpaste.org ≈ 250KB)
 * عشان أي مزود يقدر ياخد أي قطعة — والمحتوى الكبير بيتقسم
 * عدة قطع متتالية وبتتجمع بنفس الترتيب عند القراءة (طلب المستخدم:
 * «عاوز QR يشتغل مهما كان حجم وكتر الكلام والصور») */
const CHUNK_SIZE = 180 * 1024;

interface Uploaded {
  /** كود المزوّد — بيتخزن في رابط القارئ */
  p: string;
  /** المعرف القصير عند المزوّد */
  u: string;
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
  } finally {
    clearTimeout(t);
  }
}

/* ---------- المزوّدون ---------- */

async function uploadPasteRs(content: string): Promise<Uploaded> {
  const res = await fetchWithTimeout("https://paste.rs/", {
    method: "POST",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: content,
  });
  if (!res.ok) throw new Error(`paste.rs HTTP ${res.status}`);
  const url = (await res.text()).trim();
  const m = /^https:\/\/paste\.rs\/([A-Za-z0-9]+)$/.exec(url);
  if (!m) throw new Error("paste.rs رد غريب");
  return { p: "pr", u: m[1] };
}

async function uploadDpasteOrg(content: string): Promise<Uploaded> {
  const body = new URLSearchParams({
    content,
    lexer: "_text",
    format: "url",
    expires: "31536000",
  });
  const res = await fetchWithTimeout("https://dpaste.org/api/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) throw new Error(`dpaste.org HTTP ${res.status}`);
  const url = (await res.text()).trim();
  const m = /^https:\/\/dpaste\.org\/([A-Za-z0-9]+)\/?$/.exec(url);
  if (!m) throw new Error("dpaste.org رد غريب");
  return { p: "do", u: m[1] };
}

async function uploadJsonblob(content: string): Promise<Uploaded> {
  const res = await fetchWithTimeout("https://jsonblob.com/api/jsonBlob", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ notes: content }),
  });
  if (!res.ok) throw new Error(`jsonblob HTTP ${res.status}`);
  const id =
    res.headers.get("x-jsonblob") ??
    (res.headers.get("location") ?? "").split("/").pop() ??
    "";
  if (!/^[A-Za-z0-9-]{10,64}$/.test(id)) throw new Error("jsonblob مفيش ID");
  return { p: "jb", u: id };
}

async function uploadDpasteCom(content: string): Promise<Uploaded> {
  const body = new URLSearchParams({
    content,
    syntax: "text",
    expiry_days: "365",
  });
  const res = await fetchWithTimeout("https://dpaste.com/api/v2/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) throw new Error(`dpaste.com HTTP ${res.status}`);
  const url = (await res.text()).trim();
  const m = /^https:\/\/dpaste\.com\/([A-Za-z0-9]+)$/.exec(url);
  if (!m) throw new Error("dpaste.com رد غريب");
  return { p: "dc", u: m[1] };
}

const UPLOADERS: [string, (c: string) => Promise<Uploaded>][] = [
  ["pr", uploadPasteRs],
  ["do", uploadDpasteOrg],
  ["jb", uploadJsonblob],
  ["dc", uploadDpasteCom],
];

/* ---------- جلب المحتوى من المزوّد (بمكتبة روابط صارمة) ---------- */

function rawUrlOf(p: string, u: string): string | null {
  switch (p) {
    case "pr":
      return /^[A-Za-z0-9]{3,24}$/.test(u) ? `https://paste.rs/${u}` : null;
    case "do":
      return /^[A-Za-z0-9]{3,24}$/.test(u) ? `https://dpaste.org/${u}/raw` : null;
    case "jb":
      return /^[A-Za-z0-9-]{10,64}$/.test(u)
        ? `https://jsonblob.com/api/jsonBlob/${u}`
        : null;
    case "dc":
      return /^[A-Za-z0-9]{3,24}$/.test(u) ? `https://dpaste.com/${u}.txt` : null;
    default:
      return null;
  }
}

export async function POST(req: NextRequest) {
  let content = "";
  try {
    const body = (await req.json()) as { content?: unknown };
    content = typeof body?.content === "string" ? body.content : "";
  } catch {
    return NextResponse.json({ ok: false, error: "جسم الطلب مش JSON" }, { status: 400 });
  }
  if (!content.trim()) {
    return NextResponse.json({ ok: false, error: "المحتوى فاضي" }, { status: 400 });
  }
  if (content.length > MAX_UPLOAD) {
    return NextResponse.json(
      { ok: false, error: "المحتوى أكبر من قد المخزن السحابي" },
      { status: 413 }
    );
  }

  const tried: string[] = [];
  for (const [code, fn] of UPLOADERS) {
    try {
      /* المحتوى الكبير بيتقسم لقطع متتالية وبتترفع لنفس المزوّد بالتوازي،
       * والمعرفات بترجع بترتيبها مفصولة بفواصل — عند القراءة بتجتمع تاني
       * بنفس الترتيب (طلب المستخدم: QR يشتغل مهما كتر الكلام والصور) */
      let up: Uploaded;
      if (content.length <= CHUNK_SIZE) {
        up = await fn(content);
      } else {
        const chunks: string[] = [];
        for (let i = 0; i < content.length; i += CHUNK_SIZE)
          chunks.push(content.slice(i, i + CHUNK_SIZE));
        const ids: string[] = [];
        const POOL = 4;
        for (let i = 0; i < chunks.length; i += POOL) {
          const results = await Promise.all(
            chunks.slice(i, i + POOL).map((c) => fn(c))
          );
          for (const r of results) {
            if (r.p !== code) throw new Error("قطعة رجعت من مزوّد غلط");
            ids.push(r.u);
          }
        }
        up = { p: code, u: ids.join(",") };
      }
      return NextResponse.json({ ok: true, ...up });
    } catch (err) {
      tried.push(`${code}: ${err instanceof Error ? err.message : "خطأ"}`);
    }
  }
  return NextResponse.json(
    { ok: false, error: "كل الخدمات السحابية رفضت الطلب", tried },
    { status: 502 }
  );
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams.get("p") ?? "";
  const uRaw = req.nextUrl.searchParams.get("u") ?? "";
  /* المعرفات بتيجي مفصولة بفواصل (محتوى مقسم قطع) — بنجيبهم كلهم بالتوازي
   * ونركبهم بنفس الترتيب عشان المحتوى يطلع سليم زي ما اترفع */
  const uList = uRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!uList.length || uList.length > 400) {
    return NextResponse.json({ ok: false, error: "رابط غير معروف" }, { status: 400 });
  }
  try {
    const parts = await Promise.all(
      uList.map(async (u) => {
        const raw = rawUrlOf(p, u);
        if (!raw) throw new Error("رابط غير معروف");
        const res = await fetchWithTimeout(raw, {
          headers: { Accept: "text/plain, application/json;q=0.9, */*;q=0.8" },
        });
        if (!res.ok) throw new Error(`الخدمة السحابية رجعت ${res.status}`);
        let text = await res.text();
        if (p === "jb") {
          try {
            const obj = JSON.parse(text) as { notes?: string };
            if (typeof obj.notes === "string") text = obj.notes;
          } catch {
            /* مش JSON — بنرجّع النص زي ما هو */
          }
        }
        return text;
      })
    );
    return NextResponse.json({ ok: true, content: parts.join("") });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "فشل الجلب من السحابة",
      },
      { status: 502 }
    );
  }
}
