/* اختبار ملف الوورد — بنفس محتوى صورة المستخدم (سؤال الفيزياء) عشان نشوف
 * ترتيب الحجم والاتجاهات بالمللي. بيستخدم الكود الحقيقي من docx-export.ts */
import * as fs from "node:fs";
import { Document, Packer } from "docx";
import {
  parasToDocxChildren,
  type ParaSpec,
  type RunSpec,
} from "../src/lib/docx-export";

const OUT = "/home/z/my-project/scripts/tmp_docx_test";

const AR = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

let fakeSeq = 0;
const fakeImg = () => ({ __fake: (fakeSeq += 1) }) as unknown as HTMLImageElement;

const bytesOf = new Map<
  HTMLImageElement,
  { bytes: Uint8Array; type: "jpg" | "png" } | null
>();

function eq(file: string, w: number, h: number): RunSpec {
  const el = fakeImg();
  bytesOf.set(el, {
    bytes: new Uint8Array(fs.readFileSync(`${OUT}/${file}.png`)),
    type: "png",
  });
  return { kind: "img", el, w, h };
}

function t(text: string, bold = false): RunSpec {
  return {
    kind: "text",
    text,
    st: { sizeHp: 26, bold: bold || undefined, font: "Cairo" },
    rtl: AR.test(text),
  };
}

const paras: ParaSpec[] = [
  { runs: [t("السؤال (Example 2.2):", true)] },
  {
    runs: [
      t("A particle moves along the x-axis according to the expression "),
      eq("eq_x", 80, 26),
      t(". Find: (a) the displacement and average velocity of the particle during the time interval between "),
      eq("eq_ti", 62, 26),
      t(" and "),
      eq("eq_tf", 62, 26),
      t("."),
    ],
  },
  {
    runs: [
      t("(b) the instantaneous velocity of the particle as a function of time and at "),
      eq("eq_ti", 62, 26),
      t(" and "),
      eq("eq_tf", 62, 26),
      t("."),
    ],
  },
  { runs: [t("المعطيات (Given)", true)] },
  { runs: [t("معادلة المسار: "), eq("eq_x", 80, 26)] },
  { runs: [t("وقت البداية: "), eq("eq_ti", 62, 26)] },
  { runs: [t("وقت النهاية: "), eq("eq_tf", 62, 26)] },
  { runs: [t("الحل (Solution)", true)] },
  { runs: [t("أولاً: المطلوب (a) — الإزاحة والسرعة المتوسطة", true)] },
  { runs: [t("لحساب مكان البداية (xi) عند "), eq("eq_ti", 62, 26), t(" :")] },
  { runs: [eq("eq_xi", 210, 28)] },
  { runs: [t("لحساب مكان النهاية (xf) عند "), eq("eq_tf", 62, 26), t(" :")] },
  { runs: [eq("eq_xf", 300, 28)] },
  { runs: [t("الإزاحة: "), eq("eq_dx", 240, 28), t(" وهي موجبة لأن الجسم تتحرك لليمين.")] },
];

const children = parasToDocxChildren(paras, [], bytesOf);

const doc = new Document({
  styles: { default: { document: { run: { font: "Amiri", size: 24 } } } },
  sections: [
    {
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
        },
      },
      children,
    },
  ],
});

async function main() {
  const buf = await Packer.toBuffer(doc);
  fs.writeFileSync(`${OUT}/test_bidi.docx`, buf);
  console.log("OK — wrote", `${OUT}/test_bidi.docx`, buf.length, "bytes");
}
void main();
