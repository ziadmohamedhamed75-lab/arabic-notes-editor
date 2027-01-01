/* اختبار رسالة الحظر الجغرافي الواضحة + تخمين نوع الطلب */
import { geminiUserError } from "../src/lib/gemini-handlers";

const GEO_MSG = "User location is not supported for the API use.";

console.log("=== 1) خطأ الحظر الجغرافي — الرسالة الحقيقية + التوضيح ===");
console.log(geminiUserError(400, GEO_MSG));
console.log();

console.log("=== 2) خطأ عادي — الرسالة الحقيقية بس ===");
console.log(geminiUserError(429, "You exceeded your current quota."));
console.log();

console.log("=== 3) مفيش رسالة ===");
console.log(geminiUserError(500, ""));
console.log();

console.log("=== 4) التأكد إن الرسالة الحقيقية ظاهرة نص صافي جوه رسالة الحظر ===");
const out = geminiUserError(400, GEO_MSG);
const ok = out.includes(GEO_MSG) && out.includes("حظر جغرافي") && out.includes("سيرفر البرنامج");
console.log(ok ? "PASS — الرسالة الحقيقية + التوضيح موجودين" : "FAIL — حاجة ناقصة");
process.exit(ok ? 0 : 1);
