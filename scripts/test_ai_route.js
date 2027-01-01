/* اختبار ثبات /api/ai مع 3 صفحات ممسوحة كثيفة — 5 تشغيلات ورا بعض
 * بيقيس: حالة الطلب، زمن أول توكن، الزمن الكلي، طول الرد */
const fs = require("fs");
const path = require("path");

const DIR = "/home/z/my-project/scripts/testpages";
const RUNS = Number(process.argv[2] || 5);
const WITH_HISTORY = process.argv.includes("--history");

function dataUrl(p) {
  return "data:image/png;base64," + fs.readFileSync(p).toString("base64");
}

async function once(n) {
  const images = [1, 2, 3].map((i) => dataUrl(path.join(DIR, `scan_p${i}.png`)));
  const body = JSON.stringify({
    prompt: WITH_HISTORY
      ? "اشرحلي الصفحات دي كلها سؤال سؤال بالتفصيل الممل وبالبلدي"
      : "",
    images,
    history: WITH_HISTORY
      ? [
          { role: "user", content: "إيه هو المتوسط الحسابي؟" },
          {
            role: "assistant",
            content:
              "المتوسط الحسابي هو مجموع الأقسام على عددهم — يعني لو درجاتك 78 و 85، تتجمع و تتقسم على 2.",
          },
        ]
      : [],
  });
  const t0 = Date.now();
  let ttfb = -1;
  let total = 0;
  let status = 0;
  const ctrl = new AbortController();
  const kill = setTimeout(() => ctrl.abort(), 180_000);
  try {
    const res = await fetch("http://localhost:3000/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: ctrl.signal,
    });
    status = res.status;
    if (!res.ok) {
      const txt = await res.text();
      console.log(
        `#${n} ❌ HTTP ${status} بعد ${((Date.now() - t0) / 1000).toFixed(1)}s — ${txt.slice(0, 120)}`
      );
      return { ok: false };
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let acc = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (ttfb < 0 && value && value.length) ttfb = Date.now() - t0;
      acc += dec.decode(value, { stream: true });
    }
    total = Date.now() - t0;
    const okFlag = acc.trim().length > 400;
    console.log(
      `#${n} ${okFlag ? "✅" : "⚠️"} TTFB ${(ttfb / 1000).toFixed(2)}s | كلي ${(total / 1000).toFixed(1)}s | طول الرد ${acc.length} حرف | أول 60: ${acc.trim().slice(0, 60).replace(/\n/g, " ")}`
    );
    return { ok: okFlag };
  } catch (e) {
    console.log(
      `#${n} ❌ استثناء بعد ${((Date.now() - t0) / 1000).toFixed(1)}s — ${e.name}: ${e.message}`
    );
    return { ok: false };
  } finally {
    clearTimeout(kill);
  }
}

(async () => {
  let good = 0;
  for (let i = 1; i <= RUNS; i++) {
    const r = await once(i);
    if (r.ok) good++;
  }
  console.log(`\nالنتيجة: ${good}/${RUNS} ناجحة`);
})();
