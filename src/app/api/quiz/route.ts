import { NextRequest, NextResponse } from "next/server";
import { handleGeminiQuiz } from "@/lib/gemini-handlers";

/* ============ توليد أسئلة الكويز — مسار توافق قديم ============
 * المنطق الكامل بقى في lib/gemini-handlers.ts وبيتعمل من خلاله
 * نداء لـ Google من السيرفر بس (عبر /api/gemini الموحد) —
 * المسار ده فاضل شغال عشان أي عميل قديم، والسلوك واحد بالظبط. */

export async function POST(req: NextRequest) {
  try {
    return await handleGeminiQuiz((await req.json()) as Record<string, unknown>);
  } catch (error) {
    console.error("quiz error:", error);
    return NextResponse.json(
      { error: "حصلت مشكلة مش متوقعة — جرّب تاني." },
      { status: 500 }
    );
  }
}
