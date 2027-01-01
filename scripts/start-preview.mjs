/* ============================================================
 * start-preview.mjs — بيختار أسرع وضع تشغيل متاح
 * ------------------------------------------------------------
 * ليه؟ وضع التطوير (next dev) على الموبايل بيقعد «ياما»:
 * ملفات ضخمة غير مضغوطة، مفيش Service Worker، وكل مرة بيحسب
 * كل حاجة من الأول. نسخة الإنتاج المستقلة سرعتها على الموبايل
 * فرق ملاحظ (سرعة الصاروخ) — فلو فيه بناء جاهز بنشغّله على طول،
 * ولو مفيش بناء بنرجع لوضع التطوير الاحتياطي زي الأول.
 * ============================================================ */
import { spawn } from "node:child_process";
import fs from "node:fs";

const root = process.cwd();

/* ⚡ استرجاع النسخة الدايمة: مجلد .next بيتمسح مع إعادة تدوير البيئة،
 * لكن prod-build/ بيفضل محفوظ. لو البناء الإنتاجي مش موجود والنسخة
 * الدايمة موجودة، بيرجّعها في ثانية عشان البرنامج يفتح «بسرعة الصاروخ»
 * على طول بدل ما يقع في وضع التطوير البطيء */
const snapshotStandalone = `${root}/prod-build/standalone`;
const snapshotBuildId = `${root}/prod-build/BUILD_ID`;
const prodStandalone = `${root}/.next/standalone`;

const hasSnapshot =
  fs.existsSync(snapshotStandalone) &&
  fs.existsSync(`${snapshotStandalone}/server.js`) &&
  fs.existsSync(`${snapshotStandalone}/.next/static`) &&
  fs.existsSync(snapshotBuildId);

if (
  hasSnapshot &&
  !(fs.existsSync(prodStandalone) && fs.existsSync(`${prodStandalone}/server.js`))
) {
  try {
    fs.mkdirSync(`${root}/.next`, { recursive: true });
    fs.cpSync(snapshotStandalone, prodStandalone, { recursive: true, force: true });
    fs.copyFileSync(snapshotBuildId, `${root}/.next/BUILD_ID`);
    console.log("[Notes] رجّعنا نسخة الإنتاج الدايمة في ثانية ⚡");
  } catch (err) {
    console.error(`[Notes] فشل استرجاع النسخة الدايمة: ${err.message}`);
  }
}

const hasProd =
  fs.existsSync(`${root}/.next/BUILD_ID`) &&
  fs.existsSync(`${root}/.next/standalone/server.js`) &&
  fs.existsSync(`${root}/.next/standalone/.next/static`);

const log = fs.createWriteStream(`${root}/dev.log`, { flags: "a" });

function announce(line) {
  process.stdout.write(`${line}\n`);
  log.write(`${line}\n`);
}

let child;
if (hasProd) {
  announce("[Notes] بتشغّل نسخة الإنتاج السريعة (standalone) على :3000 ...");
  child = spawn(
    process.execPath,
    [`${root}/.next/standalone/server.js`],
    {
      cwd: root,
      env: { ...process.env, PORT: "3000", HOSTNAME: "0.0.0.0", NODE_ENV: "production" },
      stdio: ["inherit", "pipe", "pipe"],
    }
  );
} else {
  announce("[Notes] مفيش بناء إنتاج جاهز — بتشغّل وضع التطوير (dev) ...");
  child = spawn(
    process.execPath,
    [`${root}/node_modules/next/dist/bin/next`, "dev", "-p", "3000"],
    { cwd: root, env: process.env, stdio: ["inherit", "pipe", "pipe"] }
  );
}

child.stdout.on("data", (d) => {
  process.stdout.write(d);
  log.write(d);
});
child.stderr.on("data", (d) => {
  process.stderr.write(d);
  log.write(d);
});
child.on("exit", (code, signal) => {
  log.end();
  process.exit(code ?? (signal ? 1 : 0));
});

for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) {
  process.on(sig, () => {
    child.kill(sig);
  });
}
