import { NextRequest, NextResponse } from "next/server";
import { handleGeminiUnified } from "@/lib/gemini-handlers";

/* ============ المسار الموحد للذكاء الاصطناعي — /api/gemini ============
 * كل نداءات Gemini بتعدي من هنا على السيرفر — المتصفح مابيكلم
 * generativelanguage.googleapis.com خالص، عشان ما يقعش في حظر
 * «User location is not supported for the API use» الجغرافي.
 *
 * بيدرس تلات أنواع طلبات (بـ mode أو بيخمّن من شكل الطلب):
 * • mode: "chat"    — رسايل المساعد الذكي (نصوص + صور Base64 + المفتاح)
 * • mode: "quiz"    — توليد أسئلة اختيار من متعدد من نص الملف
 * • mode: "resolve" — التحقق من المفتاح وجلب أحسن موديل flash متاح
 *
 * الاكتشاف التلقائي للموديلات (flash + generateContent) شغال جوه
 * السيرفر بالكامل، وأي خطأ بيرجّع رسالة واضحة بنص Google الحقيقي. */

export async function POST(req: NextRequest) {
  try {
    return await handleGeminiUnified(req);
  } catch (error) {
    console.error("gemini unified error:", error);
    return NextResponse.json(
      { error: "حصلت مشكلة مش متوقعة على السيرفر — جرّب تاني." },
      { status: 500 }
    );
  }
}
