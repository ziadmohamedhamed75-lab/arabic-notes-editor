// اختبار: هل page.objs بيحل اسم الصورة بعد getOperatorList (من غير render)؟
import { getDocument, OPS, GlobalWorkerOptions } from "pdfjs-dist";
import { createRequire } from "module";
import { readFileSync } from "fs";
const require = createRequire(import.meta.url);
GlobalWorkerOptions.workerSrc = require.resolve("pdfjs-dist/build/pdf.worker.min.mjs");

const data = new Uint8Array(readFileSync("/home/z/my-project/public/test-doc2.pdf"));
const doc = await getDocument({ data }).promise;
const page = await doc.getPage(1);
const ol = await page.getOperatorList();

const idx = ol.fnArray.indexOf(OPS.paintImageXObject);
const name = ol.argsArray[idx][0];
console.log("image name:", name);

// محاولة مباشرة
const p = page;
try {
  const o = p.objs.get(name);
  console.log("direct get OK:", Object.keys(o), "w=", o.width, "h=", o.height, "hasBitmap=", !!o.bitmap, "dataLen=", o.data?.length, "kind=", o.kind);
} catch (e) {
  console.log("direct get threw:", e.message);
  // بالكولباك مع مهلة
  const res = await new Promise((resolve) => {
    let done = false;
    const fin = (o) => { if (!done) { done = true; resolve(o ?? null); } };
    try { p.objs.get(name, (o) => fin(o)); } catch (e2) { console.log("cb get threw:", e2.message); }
    setTimeout(() => fin("TIMEOUT"), 5000);
  });
  console.log("cb result:", res === "TIMEOUT" ? "TIMEOUT" : Object.keys(res));
}
await doc.destroy();
process.exit(0);
