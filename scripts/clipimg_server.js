/* سيرفر اختبار محلي :8899 — بيقلّد سلوك روابط الصور المصغرة:
 * /photo.jpg=w500-h300  →  النسخة المصغرة 500px (زي googleusercontent)
 * /photo.jpg            →  الأصلية الكاملة 1600px (بدون لاحقة = الأصل)
 * وكل الردود فيها CORS مفتوح عشان اللصق من صفحة :3000 ينجح */
const http = require("http");
const fs = require("fs");
const path = require("path");

const DIR = "/tmp/clipimgs";
const MIME = { ".jpg": "image/jpeg", ".png": "image/png", ".html": "text/html" };

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

  let p = decodeURIComponent((req.url || "/").split("?")[0]);
  // قلّد جوجل: اللاحقة =w500-h300 في آخر المسار = نسخة مصغرة
  const suffixM = p.match(/^(.*\/[^/=]+)=(?:[whs]\d+(?:-[whs]\d+)*)(?:-[a-z0-9]+)*$/i);
  let file = null;
  if (suffixM) {
    const base = suffixM[1];
    if (base.endsWith("/photo.jpg")) file = "small500.jpg"; // بلواحقة = مصغرة
  } else if (p.endsWith("/photo.jpg")) {
    file = "orig.jpg"; // من غير لاحقة = الأصلية الكاملة
  } else if (p.endsWith("/thumb300.jpg")) {
    file = "thumb300.jpg";
  } else if (p.endsWith("/photo1200.jpg")) {
    file = "photo1200.jpg";
  } else if (p.endsWith("/orig.jpg")) {
    file = "orig.jpg";
  }

  if (!file) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
    return;
  }
  const fp = path.join(DIR, file);
  if (!fs.existsSync(fp)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("no file");
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(fp)] || "application/octet-stream" });
  fs.createReadStream(fp).pipe(res);
});

server.listen(8899, () => console.log("clipimg server on :8899"));
