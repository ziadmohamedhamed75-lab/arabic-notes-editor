// تشخيص: هل opList فيها paintImageXObject أصلاً؟ وإيه أسماء الصور؟
import { getDocument, OPS, GlobalWorkerOptions } from "pdfjs-dist";
import { createRequire } from "module";
import { readFileSync } from "fs";
const require = createRequire(import.meta.url);
GlobalWorkerOptions.workerSrc = require.resolve("pdfjs-dist/build/pdf.worker.min.mjs");

const data = new Uint8Array(readFileSync("/home/z/my-project/public/test-doc2.pdf"));
const doc = await getDocument({ data }).promise;
console.log("pages:", doc.numPages);
for (let n = 1; n <= doc.numPages; n++) {
  const page = await doc.getPage(n);
  const ol = await page.getOperatorList();
  const counts = {};
  for (const fn of ol.fnArray) {
    const name = Object.keys(OPS).find((k) => OPS[k] === fn) ?? String(fn);
    counts[name] = (counts[name] || 0) + 1;
  }
  const interesting = Object.fromEntries(
    Object.entries(counts).filter(([k]) => /image|jpeg|form|inline/i.test(k))
  );
  console.log(`page ${n}: ops=`, interesting);
  // أسماء الصور
  for (let i = 0; i < ol.fnArray.length; i++) {
    if (ol.fnArray[i] === OPS.paintImageXObject) {
      const name = ol.argsArray[i][0];
      console.log(`  paintImageXObject name=`, name);
    }
  }
  try {
    const tc = await page.getTextContent();
    console.log(`  textItems:`, tc.items.filter((it) => it.str?.trim()).length);
  } catch (e) {
    console.log("  text err", e.message);
  }
  page.cleanup();
}
await doc.destroy();
console.log("DONE");
process.exit(0);
