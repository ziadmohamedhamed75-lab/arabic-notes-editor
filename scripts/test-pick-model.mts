/* اختبار سريع لمنطق اختيار الموديل — بقائمة شبه حقيقية من Google */
import { pickFlashModel } from "../src/lib/gemini-server";

const REAL_LIKE = [
  "models/gemini-2.5-flash-preview-tts",
  "models/gemini-2.0-flash-lite",
  "models/gemini-2.5-flash-image",
  "models/gemini-embedding-exp",
  "models/gemini-2.0-flash",
  "models/gemini-2.5-pro",
  "models/gemini-1.5-flash",
  "models/gemini-2.5-flash-lite",
  "models/gemini-2.5-flash",
  "models/gemini-1.5-flash-8b",
  "models/text-embedding-004",
];

const strip = (arr: string[]) => arr.map((n) => n.replace(/^models\//, ""));

const cases: Array<{ label: string; models: string[]; want: string | null }> = [
  {
    label: "قائمة كاملة زي Google — يختار 2.5-flash الأساسي",
    models: strip(REAL_LIKE),
    want: "gemini-2.5-flash",
  },
  {
    label: "من غير 2.5-flash — يرجع لـ 2.0-flash",
    models: strip(REAL_LIKE).filter((m) => m !== "gemini-2.5-flash"),
    want: "gemini-2.0-flash",
  },
  {
    label: "بس 1.5 متاح — يختاره",
    models: strip(REAL_LIKE).filter((m) => m.startsWith("gemini-1.5")),
    want: "gemini-1.5-flash",
  },
  {
    label: "مفيش غير lite وimage — يستبعد image ويختار lite",
    models: ["gemini-2.5-flash-image", "gemini-2.5-flash-lite", "gemini-tts"],
    want: "gemini-2.5-flash-lite",
  },
  {
    label: "مفيش flash خالص — يرجّع null",
    models: ["gemini-2.5-pro", "text-embedding-004"],
    want: null,
  },
  {
    label: "ليستة فاضية — null",
    models: [],
    want: null,
  },
];

let pass = 0;
let fail = 0;
for (const c of cases) {
  const got = pickFlashModel(c.models);
  const ok = got === c.want;
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"} — ${c.label}: got=${got} want=${c.want}`);
}
console.log(`\nالنتيجة: ${pass} ناجح / ${fail} فاشل`);
process.exit(fail > 0 ? 1 : 0);
