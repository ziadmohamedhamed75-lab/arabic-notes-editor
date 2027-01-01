import { NextRequest, NextResponse } from "next/server";
import { handleGeminiChat } from "@/lib/gemini-handlers";

/* ============ شات المساعد الذكي — مسار توافق قديم ============
 * المنطق الكامل بقى في lib/gemini-handlers.ts وبيتعمل من خلاله
 * نداء لـ Google من السيرفر بس (عبر /api/gemini الموحد) —
 * المسار ده فاضل شغال عشان أي عميل قديم، والسلوك واحد بالظبط. */

export async function POST(req: NextRequest) {
  try {
    return await handleGeminiChat((await req.json()) as Record<string, unknown>);
  } catch (error) {
    console.error("tutor error:", error);
    return NextResponse.json(
      { error: "حصلت مشكلة مش متوقعة — جرّب تاني." },
      { status: 500 }
    );
  }
}
