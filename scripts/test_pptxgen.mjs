/* اختبار سريع: هل pptxgenjs 4.0.1 بيطلع ملف pptx سليم؟ */
import pptxgen from "pptxgenjs";
import { writeFileSync } from "node:fs";

// صورة JPEG صغيرة حقيقية (1×1 بيكسل أبيض ممدد؟ لأ — بنستخدم JPEG صغير من Buffer)
// هنعمل كانفاس وهمي: بنبني JPEG بسيط بيدوي مش عملي — الأفضل نجيب صورة جاهزة من scripts
import { readFileSync } from "node:fs";
const jpegPath = new URL("./tmp_docx_test/page-1.jpg", import.meta.url);
const jpegBytes = readFileSync(jpegPath);
const b64 = jpegBytes.toString("base64");

const pptx = new pptxgen();
pptx.rtlMode = true;
pptx.author = "محرر المستندات";
const W = 13.333;
const H = Math.max(2, Math.min(56, W * 1.414));
pptx.defineLayout({ name: "PAGE", width: W, height: H });
pptx.layout = "PAGE";
for (let i = 0; i < 3; i += 1) {
  const slide = pptx.addSlide();
  slide.background = { color: "FFFFFF" };
  slide.addImage({ data: `image/jpeg;base64,${b64}`, x: 0, y: 0, w: W, h: H });
}
const out = await pptx.write({ outputType: "nodebuffer" });
writeFileSync(new URL("./tmp_pptx_test.pptx", import.meta.url), out);
console.log("written bytes:", out.length);
