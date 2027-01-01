/* اختبار محرك PDF البايتات في Node — صفحات وصور متعددة + صفحة متعددة الصور */
import { readFileSync, writeFileSync } from "node:fs";
import { PdfBytesBuilder, parseJpegSize } from "../src/lib/pdf-writer.ts";

const p1 = readFileSync("/tmp/pdftest/p1.jpg");
const p2 = readFileSync("/tmp/pdftest/p2.jpg");
const ab1 = p1.buffer.slice(p1.byteOffset, p1.byteOffset + p1.byteLength);
const ab2 = p2.buffer.slice(p2.byteOffset, p2.byteOffset + p2.byteLength);

console.log("dims p1:", parseJpegSize(new Uint8Array(ab1)));
console.log("dims p2:", parseJpegSize(new Uint8Array(ab2)));

const b = new PdfBytesBuilder();

// صفحة A4 عادية — صورة تغطي الصفحة
b.beginPage(595.28, 841.89);
b.addImage(ab1, 0, 0, 595.28, 841.89);

// صفحة متواصل بمقاس مخصص وفيها صورتين متلزقتين (زي نمط الملف المتواصل)
b.beginPage(595.28, 1400);
b.addImage(ab1, 0, 0, 595.28, 700);
b.addImage(ab2, 0, 700, 595.28, 700);

// صفحة عرضية
b.beginPage(841.89, 595.28);
b.addImage(ab2, 0, 0, 841.89, 595.28);

const { parts, total } = b.finish();
console.log("pages:", b.pageCount, "bytes:", total);
const blobParts = parts.map((p) =>
  typeof p === "string" ? Buffer.from(p) : Buffer.from(p)
);
writeFileSync("/tmp/pdftest/out.pdf", Buffer.concat(blobParts));
console.log("written /tmp/pdftest/out.pdf");
