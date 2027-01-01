import { NextResponse } from "next/server";

/* ============ تبويبات كروم الحيّة ============
 * إضافة كروم الصغيرة (chrome-extension-tabs) بتبعت قايمة التبويبات المفتوحة هنا،
 * والمحرر بيقراها ويعرضها في مربع «تبويبات المواقع» عشان تفتح في وضع الانقسام.
 * التخزين في ذاكرة السيرفر — أحدث قايمة بس، ومفيش حفظ قديم يلغبط */

type ChromeTabInfo = { id: string; title: string; url: string; active?: boolean };

const g = globalThis as unknown as {
  __chromeTabs?: { tabs: ChromeTabInfo[]; updatedAt: number };
};

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET() {
  const data = g.__chromeTabs ?? { tabs: [], updatedAt: 0 };
  return NextResponse.json(data, { headers: CORS });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { tabs?: unknown };
    const raw = Array.isArray(body?.tabs) ? body.tabs : [];
    const clean: ChromeTabInfo[] = raw
      .filter(
        (t): t is Record<string, unknown> =>
          !!t && typeof t === "object" && typeof (t as { url?: unknown }).url === "string" &&
          /^https?:/i.test(String((t as { url?: unknown }).url))
      )
      .slice(0, 50)
      .map((t) => ({
        id: String(t.id ?? "").slice(0, 40),
        title: String(t.title ?? "").slice(0, 200),
        url: String(t.url).slice(0, 2000),
        active: !!t.active,
      }));
    g.__chromeTabs = { tabs: clean, updatedAt: Date.now() };
    return NextResponse.json({ ok: true, count: clean.length }, { headers: CORS });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400, headers: CORS });
  }
}
