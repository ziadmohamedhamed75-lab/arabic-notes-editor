/* ============ API: استخراج طبقة النص من PDF + خلفية منزوعة النص ============
 * POST: جسم الطلب = بايتات ملف الـPDF (raw binary) + هيدر اختياري x-pdf-password
 * الرد: JSON فيه لكل صفحة: مقاس الصفحة + خلفية JPEG من غير نص + سطور النص
 *       بحجمها ولونها وخطها ومكانها بالمللي — عشان وضع «الكتابة في الملف
 *       نفسه» يعرض نص الملف كنص حقيقي قابل للتحرير (مؤشر + Backspace + تحديد).
 * لو فشل الاستخراج بنرجّع { pages: [] } والمحرر يكمّل بالوضع العادي. */

import { spawn } from "child_process";
import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import path from "path";

export const runtime = "nodejs";
export const maxDuration = 120;

function runPython(
  script: string,
  args: string[]
): Promise<{ ok: boolean; err: string }> {
  return new Promise((resolve) => {
    const proc = spawn("python3", [script, ...args], {
      cwd: process.cwd(),
      stdio: ["ignore", "ignore", "pipe"],
    });
    let err = "";
    proc.stderr?.on("data", (d) => {
      err += String(d);
    });
    const kill = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
        /* مش مهم */
      }
    }, 110_000);
    proc.on("close", (code) => {
      clearTimeout(kill);
      resolve({ ok: code === 0, err: err.slice(-800) });
    });
    proc.on("error", (e) => {
      clearTimeout(kill);
      resolve({ ok: false, err: String(e) });
    });
  });
}

export async function POST(req: Request) {
  try {
    const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length) {
      return Response.json({ pages: [] });
    }
    const password = req.headers.get("x-pdf-password") ?? "";
    const dir = await mkdtemp(path.join(tmpdir(), "pdftl-"));
    const pdfPath = path.join(dir, "in.pdf");
    const outPath = path.join(dir, "out.json");
    await writeFile(pdfPath, buf);
    const script = path.join(process.cwd(), "scripts", "pdf_text_layer.py");
    const args = password ? [pdfPath, outPath, password] : [pdfPath, outPath];
    const res = await runPython(script, args);
    if (!res.ok) {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      console.error("[pdf-text-layer] failed:", res.err);
      return Response.json({ pages: [] });
    }
    const raw = await readFile(outPath, "utf-8");
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    let data: { pages?: unknown[] };
    try {
      data = JSON.parse(raw);
    } catch {
      return Response.json({ pages: [] });
    }
    return Response.json(data, {
      headers: { "cache-control": "no-store" },
    });
  } catch (err) {
    console.error("[pdf-text-layer] error:", err);
    return Response.json({ pages: [] });
  }
}
