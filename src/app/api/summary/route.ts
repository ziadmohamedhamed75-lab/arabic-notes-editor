import { NextRequest, NextResponse } from "next/server";
import ZAI from "z-ai-web-dev-sdk";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const text: string = (body?.text ?? "").toString().trim();

    if (!text) {
      return NextResponse.json(
        { error: "لا يوجد نص للتلخيص" },
        { status: 400 }
      );
    }

    const zai = await ZAI.create();

    const completion = await zai.chat.completions.create({
      messages: [
        {
          role: "assistant",
          content:
            "أنت مساعد متخصص في تلخيص المستندات العربية. لخص النص التالي في نقاط واضحة ومختصة باللغة العربية، مع الحفاظ على أهم المعلومات والأفكار الأساسية. ابدأ بسطر عنوان قصير ثم النقاط.",
        },
        {
          role: "user",
          content: text.slice(0, 12000),
        },
      ],
      thinking: { type: "disabled" },
    });

    const summary = completion.choices[0]?.message?.content ?? "";

    return NextResponse.json({ summary });
  } catch (error) {
    console.error("summary error:", error);
    return NextResponse.json(
      { error: "فشل تلخيص المستند" },
      { status: 500 }
    );
  }
}
