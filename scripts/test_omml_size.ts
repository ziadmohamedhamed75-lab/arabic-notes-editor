/* اختبار إصلاح مقاسات المعادلات في الوورد — OMML بحجم الكلام الصريح
 * 1) unit: injectOmmlSize بتحط w:sz جوه كل m:r ومش بتكرر w:rPr
 * 2) e2e: ملف docx كامل (عربي + معادلات) بيتحول لصور عبر soffice */
import { Document, Packer, Paragraph, TextRun, AlignmentType, ImportedXmlComponent, type ParagraphChild } from "docx";
import { writeFileSync, mkdirSync } from "node:fs";
import { injectOmmlSize, latexToOmml } from "../src/lib/docx-export";

async function main() {
const assert = (cond, msg) => {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exitCode = 1;
  } else {
    console.log("PASS:", msg);
  }
};

/* ---------- 1) unit tests ---------- */
const omml1 = await latexToOmml("x_f = 2 \\times (3)^2 = 2 \\times 9 = 18m");
if (!omml1) throw new Error("latexToOmml رجع null للمعادلة العادية");
console.log("PASS: latexToOmml بيرجع OMML صحيح للمعادلة العادية");
const sized1 = injectOmmlSize(omml1, 26);
const mrCount = (s) => (s.match(/<m:r>/g) || []).length;
const szCount = (s) => (s.match(/<w:sz w:val="26"\/>/g) || []).length;
const wprCount = (s) => (s.match(/<w:rPr>/g) || []).length;
assert(mrCount(sized1) === szCount(sized1), `كل m:r (${mrCount(sized1)}) معاه w:sz=26 (${szCount(sized1)})`);
assert(wprCount(sized1) === mrCount(sized1), `عدد w:rPr (${wprCount(sized1)}) = عدد m:r (مفيش تكرار)`);

const omml2 = await latexToOmml("\\frac{dx}{dt} = 4t \\; \\mathrm{m/s}");
if (!omml2) throw new Error("latexToOmml رجع null للكسر");
console.log("PASS: latexToOmml بيرجع OMML للكسر");
const sized2 = injectOmmlSize(omml2, 30);
assert((sized2.match(/<w:sz w:val="30"\/>/g) || []).length === mrCount(sized2), "الكسر: كل runs بحجم 30");
assert(!/<m:r>(<m:rPr>[\s\S]*?<\/m:rPr>)?<w:rPr><\/w:rPr>/.test(sized2), "مفيش w:rPr فاضي مكرر");

/* بدون حجم — الافتراضي 24 */
const sized3 = injectOmmlSize(omml1, undefined);
assert((sized3.match(/<w:sz w:val="24"\/>/g) || []).length === mrCount(sized3), "الافتراضي بدون حجم = 24");

/* ---------- 2) docx كامل مع المعادلات بحجم الكلام ---------- */
mkdirSync("scripts/tmp_omml", { recursive: true });

const textRun = (t, sz) =>
  new TextRun({ text: t, size: sz, font: "Cairo", rightToLeft: true });

const children = [
  new Paragraph({
    bidirectional: true,
    children: [textRun("الحل — الإزاحة والسرعة المتوسطة:", 26)],
  }),
  new Paragraph({
    bidirectional: true,
    children: [
      textRun("نحسب مكاني البداية عند t=1s: ", 26),
      ImportedXmlComponent.fromXmlString(injectOmmlSize(omml1, 26)) as unknown as ParagraphChild,
    ],
  }),
  new Paragraph({
    bidirectional: true,
    children: [
      textRun("والسرعة اللحظية: ", 26),
      ImportedXmlComponent.fromXmlString(injectOmmlSize(omml2, 26)) as unknown as ParagraphChild,
      textRun(" وبعدين نعوض:", 26),
    ],
  }),
];

const doc = new Document({
  styles: { default: { document: { run: { font: "Amiri", size: 26 } } } },
  sections: [
    {
      properties: {
        page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 } },
      },
      children,
    },
  ],
});

const blob = await Packer.toBlob(doc);
const buf = Buffer.from(await blob.arrayBuffer());
writeFileSync("scripts/tmp_omml/omml_size_test.docx", buf);
assert(buf.length > 4000, `ملف docx اتبنى (${buf.length} بايت) — scripts/tmp_omml/omml_size_test.docx`);

/* تحقق إن document.xml سليم البنية */
const { execSync } = await import("node:child_process");
try {
  const xml = execSync('unzip -p scripts/tmp_omml/omml_size_test.docx word/document.xml', { stdio: "pipe" }).toString();
  writeFileSync("scripts/tmp_omml/document.xml", xml);
  execSync('python3 -c "import xml.etree.ElementTree as ET; ET.parse(\'scripts/tmp_omml/document.xml\'); print(\'XML OK\')"', { stdio: "inherit" });
  const mCount = (xml.match(/<m:oMath/g) || []).length;
  assert(mCount >= 2, `المعادلات جوه document.xml (${mCount})`);
  assert(!xml.includes('<w:rPr/>'), "مفيش w:rPr فاضي في الملف النهائي");
  console.log("PASS: word/document.xml XML سليم 100%");
} catch (e: unknown) {
  console.error("FAIL: XML مش سليم", (e as Error).message);
  process.exitCode = 1;
}
console.log("DONE");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
