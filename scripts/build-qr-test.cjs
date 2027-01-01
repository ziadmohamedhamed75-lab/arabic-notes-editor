/* بناء رابط /r#data=.. بتجربة محتوى واقعية لاختبار صفحة قارئ QR */
const { compressToEncodedURIComponent } = require("/home/z/my-project/node_modules/lz-string/libs/lz-string.js");

const h = [
  /* عربي نضيف بنقطة */
  "<p dir=\"rtl\">دي فقرة عربية بتنتيهي بنقطة.</p>",
  /* عربي فيه انجليزي جوه + نقطة في الآخر */
  "<p dir=\"rtl\">الخرطة (Lathe Machine): بتشيل الحاجة الجديدة.</p>",
  /* انجليزي نضيف مقفول ltr */
  "<p dir=\"ltr\">This is a pure English sentence.</p>",
  /* ⚠ انجليزي بس متقفل rtl بالغلط — الحالة اللي بتقلب النقطة */
  "<p dir=\"rtl\">Mention four examples of PPE.</p>",
  /* ⚠ فقرة من غير dir خالص (محتوى ملصوق) */
  "<p>Meeting at 5 PM. Dont be late</p>",
  /* قايمة مختلطة */
  "<ul><li dir=\"rtl\">نقطة أولى في القايمة.</li><li dir=\"ltr\">English list item.</li></ul>",
  /* فقرة فيها مسافات قدامها */
  "<p dir=\"rtl\">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;فقرة بتبدأ بمسافات كتير عشان نختبر المسافة الكبيرة.</p>",
  /* معادلة جوه سطر */
  "<p dir=\"rtl\">القانون: <span class=\"math-rendered\" dir=\"ltr\" contenteditable=\"false\" data-latex=\"v=u+at\"><span class=\"katex\"><span class=\"katex-mathml\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\"><semantics><mrow><mi>v</mi><mo>=</mo><mi>u</mi><mo>+</mo><mi>a</mi><mi>t</mi></mrow></semantics></math></span><span class=\"katex-html\" aria-hidden=\"true\"><span class=\"base\"><span class=\"mord\">v</span><span class=\"mrel\">=</span><span class=\"mord\">u</span><span class=\"mbin\">+</span><span class=\"mord\">at</span></span></span></span></span> بتاعت السرعة.</p>",
  /* عنوان */
  "<h2 dir=\"rtl\">عنوان تجريبي 1. مجموعة الدوران</h2>",
].join("");

const payload = { t: "تجربة قارئ الـQR", h };
const encoded = compressToEncodedURIComponent(JSON.stringify(payload));
const url = "http://localhost:3000/r#data=" + encoded;
require("fs").writeFileSync("/tmp/render/qr-test-url.txt", url);
console.log(url.slice(0, 120) + "...");
console.log("len:", url.length);
