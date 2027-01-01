import { NextRequest, NextResponse } from "next/server";
import { handleGeminiResolve } from "@/lib/gemini-handlers";

/* ============ التحقق من مفتاح Gemini — مسار توافق قديم ============
 * المنطق الكامل بقى في lib/gemini-handlers.ts (جلب موديلات المفتاح
 * من Google من السيرفر واختيار أحسن flash) — المسار ده فاضل شغال
 * عشان أي عميل قديم، والسلوك واحد بالظبط مع /api/gemini mode:"resolve". */

export async function POST(req: NextRequest) {
  try {
    return await handleGeminiResolve((await req.json()) as Record<string, unknown>);
  } catch (error) {
    console.error("gemini resolve error:", error);
    return NextResponse.json(
      { error: "حصلت مشكلة مش متوقعة — جرّب تاني." },
      { status: 500 }
    );
  }
}
