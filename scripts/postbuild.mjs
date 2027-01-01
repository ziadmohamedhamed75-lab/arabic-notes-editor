/* ============================================================
 * خطوة ما بعد البناء (postbuild) — بديل أوامر cp اللي كانت في
 * سكربت build — عشان البناء يشتغل على ويندوز وماك ولينكس بنفس
 * الشكل من غير ما يفشل على ويندوز (مفيش cp هناك).
 * شغلها: نسخ static و public جوه .next/standalone عشان سيرفر
 * الإنتاج المستقل (node .next/standalone/server.js) يلاقي
 * ملفات الواجهة والصور كلها.
 * ============================================================ */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const standaloneDir = path.join(root, ".next", "standalone");
const standaloneNext = path.join(standaloneDir, ".next");

if (!fs.existsSync(standaloneDir)) {
  console.error("postbuild: .next/standalone مش موجود — شغّل next build الأول");
  process.exit(1);
}

function copyInto(srcDir, dstDir, label) {
  if (!fs.existsSync(srcDir)) {
    console.warn(`postbuild: ${label} مش موجود، بنعدّي`);
    return;
  }
  fs.mkdirSync(dstDir, { recursive: true });
  fs.cpSync(srcDir, dstDir, { recursive: true, force: true });
  console.log(`postbuild: ${label} اتنسخت ✓`);
}

copyInto(
  path.join(root, ".next", "static"),
  path.join(standaloneNext, "static"),
  ".next/static"
);
copyInto(path.join(root, "public"), path.join(standaloneDir, "public"), "public");

console.log("postbuild: خلصنا — البرنامج جاهز للتشغيل بـ npm start ✓");
