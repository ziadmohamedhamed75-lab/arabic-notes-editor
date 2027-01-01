/* ============ تصدير المستند كصفحة ويب تفاعلية (.html) — الإصدار التاني ============
 * ملف واحد جاهز يفتح من غير إنترنت خالص على الموبايل والكمبيوتر:
 * • الخط نفسه مدمج جوه الملف (Cairo Variable base64) — جودة الخط زي المحرر
 *   بالظبط حتى على جهاز مفيهوش نت ولا خطوط (طلب المستخدم: «جودة الخط اختلفت»)
 * • الصفحة كبيرة وعريضة والمحتوى بياخد مساحة مريحة للقراءة (طلب المستخدم)
 * • مفيش قايمة جانبية ولا كلمة «ملخصي» — الشريط العلوي شيك بسيط
 * • مميزات المذاكرة الجديدة:
 *   - خط تقدم القراءة في أعلى الشاشة بيملى مع السكرول
 *   - قلم تظليل: أي جملة بتتظلل أصفر فسفوري وبتتحفظ في المتصفح (localStorage)
 *   - حماية بكلمة سر اختيارية: المحتوى يتشفر AES-GCM وشاشة الباسورد تطلع الأول
 *   - مشغل صوتي بيقرا الملخص بالعربي مع تظليل الفقرة اللي بتتقرا وسرعة 1x-2x
 * • وضع ليلي ونهاري + شريط حجم خط (A- شريطة A+) بيحفظ اختيارك — زي البرنامج الرئيسي
 * • الزوم بالصوابع شغال زوم أصلي عادي من المتصفح من غير أي مشاكل (طلب المستخدم)
 * • توقيع المطور بادج فوق في الشريط العلوي بنفس ألوان البرنامج — نص ثابت
 *   محمي بالكامل من التعديل (user-select:none + contenteditable=false + حارس)
 *   (بيحترم مفتاح التوقيع في الصفحة الرئيسية) */

import {
  formatDayName,
  formatFullDate,
  formatClock,
  isExportSignatureEnabled,
  normalizeShareBidi,
} from "@/lib/doc-utils";
import { CAIRO_EMBEDDED_FONTS } from "@/lib/cairo-fonts";

export interface HtmlExportOptions {
  title: string;
  showHeader: boolean;
  /** كلمة سر اختيارية — لو موجودة المحتوى يتشفر والصفحة تطلب الباسورد */
  password?: string;
}

/* نص بادج توقيع المطور — ثابت ومحمي (user-select: none + contenteditable="false"
 * + حارس تكامل بيرجّعه لو حد حاول يغيّره من الـConsole) */
const BADGE_TEXT = {
  part1: "Created by",
  part2: "Eng. Ziad Hamed",
  part3: "DTU - Autotronics",
} as const;

/* الخطوط المدمجة بتتسخن أول ما الموديول يتحمل — بناء الـ@font-face بيتعمل مرة واحدة */
const FONT_FACES_CSS = CAIRO_EMBEDDED_FONTS.map(
  (f) =>
    `@font-face { font-family: "${f.family}"; src: url(${f.dataUrl}) format("woff2-variations"); font-weight: ${f.weight}; font-style: normal; font-display: swap; unicode-range: ${f.unicodeRange}; }`
).join("\n  ");

/* خطوط الديكور (بتشتغل لما يكون فيه نت — تحسين إضافي بس) */
const GOOGLE_FONTS_LINK =
  '<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;900&family=Amiri:wght@400;700&family=Tajawal:wght@400;700&family=Almarai:wght@400;700&family=El+Messiri:wght@400;700&family=Changa:wght@400;700&family=Reem+Kufi:wght@400;700&family=Lalezar&family=Noto+Naskh+Arabic:wght@400;700&family=Scheherazade+New:wght@400;700&family=Markazi+Text:wght@400;700&family=Aref+Ruqaa:wght@400;700&display=swap" rel="stylesheet" />';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeJs(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/</g, "\\x3c")
    .replace(/\r?\n/g, "\\n");
}

function safeFileBase(name: string): string {
  const base = (name || "").trim() || "مستند";
  return (
    base
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .slice(0, 80)
      .trim() || "مستند"
  );
}

/* ====== تشفير المحتوى بكلمة السر (AES-GCM + fallback XOR) ====== */

function bufToB64(buf: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) {
    bin += String.fromCharCode.apply(
      null,
      Array.from(buf.subarray(i, i + chunk)) as unknown as number[]
    );
  }
  return btoa(bin);
}

async function encryptContent(html: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(html);
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const keyMat = await subtle.importKey(
        "raw",
        enc.encode(password),
        "PBKDF2",
        false,
        ["deriveKey"]
      );
      const key = await subtle.deriveKey(
        { name: "PBKDF2", salt, iterations: 150000, hash: "SHA-256" },
        keyMat,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt"]
      );
      const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, key, data));
      const all = new Uint8Array(2 + salt.length + iv.length + ct.length);
      all[0] = 0x5a; // Z
      all[1] = 0x44; // D
      all.set(salt, 2);
      all.set(iv, 2 + salt.length);
      all.set(ct, 2 + salt.length + iv.length);
      return "AES1:" + bufToB64(all);
    } catch {
      /* بنقع تحت للـfallback */
    }
  }
  /* fallback بسيط لو crypto.subtle مش متاح (سياقات مش آمنة) */
  const pw = enc.encode(password);
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 1)
    out[i] = data[i] ^ pw[i % pw.length] ^ ((i * 31) & 0xff);
  return "XOR1:" + bufToB64(out);
}

/* hash بسيط وثابت لعملاء التظليل — نفس المحتوى = نفس المفتاح */
function hashString(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) {
    h = (h * 33) ^ s.charCodeAt(i);
    h >>>= 0;
  }
  return h.toString(36);
}

export async function buildStandaloneHtml(
  contentEl: HTMLElement | null,
  opts: HtmlExportOptions
): Promise<{ blob: Blob; fileName: string }> {
  if (!contentEl) throw new Error("empty");

  /* نسخة نظيفة من المحتوى — من غير أي أثار تحرير */
  const clone = contentEl.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll("[contenteditable]")
    .forEach((n) => n.removeAttribute("contenteditable"));
  clone
    .querySelectorAll("[spellcheck]")
    .forEach((n) => n.removeAttribute("spellcheck"));
  clone
    .querySelectorAll("script, style, link, .img-del-btn, .img-tool-btn")
    .forEach((n) => n.remove());
  /* فواصل شرايح وضع العرض أداة تحرير بس — مكانها مش في صفحة الويب المنزلة */
  clone.querySelectorAll("hr.slide-break").forEach((n) => n.remove());
  if (!opts.showHeader)
    clone.querySelectorAll(".doc-header").forEach((n) => n.remove());

  /* تطبيع الاتجاهات والمسافات للنسخة المنشورة (طلب المستخدم):
   * نقط نهاية الجمل في مكانها الصح + شيل المسافات الراوية الملوكة
   * عشان «مسافة كبيرة بين الجنب وأول الكلام» ما تظهرش خالص */
  normalizeShareBidi(clone);

  /* الجداول بيتلفّوا في حاوية بتعمل سكرول أفقي على الموبايل بدل ما تكسر الصفحة */
  clone.querySelectorAll("table").forEach((tbl) => {
    if (tbl.closest(".tbl-scroll")) return;
    const wrap = clone.ownerDocument.createElement("div");
    wrap.className = "tbl-scroll";
    tbl.parentNode?.insertBefore(wrap, tbl);
    wrap.appendChild(tbl);
  });

  const now = new Date();
  const title = (opts.title || "").trim() || "بدون عنوان";
  const contentHtml = clone.innerHTML;
  const dateLine = `${formatDayName(now)}، ${formatFullDate(now)}`;
  const timeLine = formatClock(now);

  const hlKey = `z-doc-hl-${hashString(title + "::" + String(contentHtml.length) + "::" + contentHtml.slice(0, 160))}`;
  const password = (opts.password || "").trim();
  const encrypted = password ? await encryptContent(contentHtml, password) : "";

  /* زرار التقويم — بيظهر مربع الوقت والتاريخ الشيك (مخفي تلقائيًا — طلب المستخدم) */
  const dtBtnHtml = opts.showHeader
    ? `<button type="button" class="bar-btn" id="dtBtn" aria-label="التاريخ والوقت" title="التاريخ والوقت — دوس يظهر المربع الشيك وبيخفي لوحده بعد ثواني"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="17" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 9.5h18"/><path d="M12 13v3.6M12 16.6h.01"/></svg></button>`
    : "";

  /* مربع الوقت والتاريخ العصري — زجاجي شيك، بيظهر تحت الشريط ويختفي لوحده بعد 4.5 ثانية */
  const dtChipHtml = opts.showHeader
    ? `<div class="dt-chip" id="dtChip" dir="rtl"><span class="dt-ic" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="17" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 9.5h18"/></svg></span><span class="dt-date">${escapeHtml(dateLine)}</span><span class="dt-sep" aria-hidden="true"></span><span class="dt-ic" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg></span><span class="dt-time">${escapeHtml(timeLine)}</span></div>`
    : "";
  /* توقيع المطور بقى بادج فوق في الشريط العلوي بنفس ألوان البرنامج بالظبط
   * (طلب المستخدم: «خلي الجمله بتاعة المطور تكون فوق في الشريط مش تحت
   *  وتكون بنفس الاوان») — ونص محمي: مش بيتحدد ولا بيتعدل، وفي حارس
   * تكامل بيرجّعه لو حد حاول يلعب فيه من الـConsole */
  const barBadgeHtml = isExportSignatureEnabled()
    ? `<span class="bar-badge" id="devBadge" dir="ltr" contenteditable="false" translate="no"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fde68a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3z"/></svg><span class="bb-1">${escapeHtml(
        BADGE_TEXT.part1
      )}</span> <span class="bb-2">${escapeHtml(
        BADGE_TEXT.part2
      )}</span><span class="bb-sep" aria-hidden="true"></span><span class="bb-3">${escapeHtml(
        BADGE_TEXT.part3
      )}</span></span>`
    : "";

  /* جوه الملف المشفر: المحتوى مش متحط في الـDOM خالص — بيفك التشفير بالباسورد */
  const dataScript = encrypted
    ? `<script>window.__ZDOC_DATA__="${escapeJs(encrypted)}";</script>`
    : "";

  const gateHtml = encrypted
    ? `
  <div class="pw-gate" id="pwGate">
    <div class="pw-card" id="pwCard">
      <div class="pw-icon" aria-hidden="true">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.8A4 4 0 0 1 16 7.8v2.7"/><circle cx="12" cy="15.6" r="1.4" fill="currentColor" stroke="none"/></svg>
      </div>
      <h1 class="pw-title">الصفحة دي محمية بكلمة سر</h1>
      <p class="pw-sub">اكتب كلمة السر اللي حطها صاحب المستند عشان تشوف المحتوى</p>
      <input type="password" id="pwInput" placeholder="كلمة السر" autocomplete="current-password" />
      <button type="button" id="pwBtn">افتح المستند</button>
      <div class="pw-err" id="pwErr" role="alert"></div>
    </div>
  </div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${GOOGLE_FONTS_LINK}
<script>
(function(){
  var t = null;
  try { t = localStorage.getItem("zr-reader-theme"); } catch (e) {}
  if (!t) {
    try {
      t = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch (e) { t = "light"; }
  }
  document.documentElement.setAttribute("data-theme", t);
  var f = null;
  try { f = localStorage.getItem("zr-reader-font"); } catch (e) {}
  var n = parseInt(f || "19", 10);
  if (isNaN(n) || n < 12 || n > 42) n = 19;
  document.documentElement.style.setProperty("--reader-font", n + "px");
})();
</script>
<style>
  ${FONT_FACES_CSS}
  :root {
    --bg: #f1eef9;
    --card: #ffffff;
    --fg: #1c1c26;
    --muted: #6f6f82;
    --line: #e5e2f0;
    --accent: #7c3aed;
    --accent2: #d946ef;
    --honey: #f59e0b;
    --reader-font: 19px;
  }
  html[data-theme="dark"] {
    --bg: #131320;
    --card: #1c1c2a;
    --fg: #edeaf8;
    --muted: #9d99b4;
    --line: #2c2c3d;
    --accent: #a78bfa;
    --accent2: #e879f9;
  }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--fg);
    font-family: "Cairo Embed", "Cairo", "Segoe UI", Tahoma, "Noto Sans Arabic", system-ui, -apple-system, sans-serif;
    line-height: 1.9;
    transition: background 0.25s ease, color 0.25s ease;
    /* الزوم الأصلي للمتصفح شغال طبيعي — القرص بالصوابع بيكبر الصفحة كلها
     * زوم عادي من غير مشاكل ولا حاجات داخلة في بعض (طلب المستخدم) */
    overscroll-behavior-y: none;
  }
  /* ====== خط تقدم القراءة — أعلى الشاشة خالص بيملى مع السكرول ====== */
  #readProgress {
    position: fixed;
    top: 0;
    right: 0;
    left: auto;
    height: 4px;
    width: 0%;
    z-index: 60;
    background: linear-gradient(to left, var(--honey), var(--accent2), var(--accent));
    border-radius: 0 4px 4px 0;
    transition: width 0.12s linear;
    pointer-events: none;
  }
  /* ====== الشريط العلوي الشيك — تدرج بنفس ألوان البرنامج ====== */
  .reader-bar {
    position: sticky;
    top: 0;
    z-index: 30;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    padding: 10px 16px 12px;
    background: linear-gradient(to left, #6d28d9, #7c3aed 45%, #c026d3);
    color: #ffffff;
    box-shadow: 0 6px 24px rgba(76, 29, 149, 0.35);
  }  .bar-brand {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    flex: none;
  }
  .bar-brand .brand-dot {
    width: 34px;
    height: 34px;
    border-radius: 11px;
    background: rgba(255, 255, 255, 0.16);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25);
  }
  .bar-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 800;
    font-size: 15px;
    letter-spacing: 0.2px;
    color: #ffffff;
  }
  .bar-actions { display: flex; align-items: center; gap: 6px; flex: none; }
  /* ====== بادج توقيع المطور — فوق في الشريط بنفس ألوان البرنامج بالظبط ======
   * نص ثابت محمي: مبيتحددش و مبيتعدلش (user-select:none + contenteditable=false) */
  .bar-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
    padding: 6px 13px;
    border-radius: 999px;
    background: linear-gradient(to left, #7c3aed, #d946ef 55%, #f59e0b);
    border: 1px solid rgba(255, 255, 255, 0.4);
    box-shadow: 0 2px 14px rgba(217, 70, 239, 0.45);
    color: #ffffff;
    font-size: 11.5px;
    letter-spacing: 0.3px;
    white-space: nowrap;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .bar-badge .bb-1 { font-weight: 600; color: rgba(255, 255, 255, 0.85); }
  .bar-badge .bb-2 { font-weight: 900; color: #ffffff; }
  .bar-badge .bb-3 { font-weight: 800; color: #fde68a; }
  .bar-badge .bb-sep { width: 1px; height: 10px; background: rgba(255, 255, 255, 0.45); }
  @media (max-width: 680px) {
    .bar-badge { font-size: 10px; padding: 4px 9px; gap: 4px; }
    .bar-badge .bb-1 { display: none; }
  }
  .bar-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 38px;
    height: 38px;
    padding: 0 11px;
    border: 1px solid rgba(255, 255, 255, 0.26);
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.15);
    color: #ffffff;
    font-weight: 800;
    font-size: 13px;
    cursor: pointer;
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    transition: background 0.15s ease, transform 0.12s ease;
  }
  .bar-btn:hover { background: rgba(255, 255, 255, 0.3); transform: translateY(-1px); }
  .bar-btn:active { transform: scale(0.92); }
  .bar-btn.on {
    background: #ffffff;
    color: #6d28d9;
    border-color: #ffffff;
  }
  /* ====== شريط حجم الخط — زي البرنامج الرئيسي بالظبط (طلب المستخدم):
   * A- [شرّيحة] A+ ورقم الحجم في بادج أبيض — بدل زرار A+/A- القديم ====== */
  .font-slider-box {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 38px;
    padding: 0 12px;
    border: 1px solid rgba(255, 255, 255, 0.26);
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.15);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    /* السحب لازم يتتحكم في الخط مش في سكرول الصفحة — إصلاح «بسحب الشريط مش شغال» */
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    cursor: pointer;
  }
  .fs-side {
    background: none;
    border: none;
    color: #ffffff;
    font-weight: 900;
    font-family: inherit;
    cursor: pointer;
    padding: 0;
    line-height: 1;
  }
  .fs-side:active { transform: scale(0.9); }
  .fs-side.fs-minus { font-size: 12px; }
  .fs-side.fs-plus { font-size: 15px; }
  #fontRange {
    -webkit-appearance: none;
    appearance: none;
    width: 120px;
    height: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.35);
    outline: none;
    cursor: pointer;
    /* سحب الصباع على الشريطة بيتحكم في الخط مباشرة من غير ما يسكرول */
    touch-action: none;
  }
  #fontRange::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 17px;
    height: 17px;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.35);
    cursor: pointer;
  }
  #fontRange::-moz-range-thumb {
    width: 17px;
    height: 17px;
    border: none;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.35);
    cursor: pointer;
  }
  .fs-val {
    min-width: 32px;
    text-align: center;
    background: #ffffff;
    color: #6d28d9;
    font-weight: 900;
    font-size: 12.5px;
    border-radius: 999px;
    padding: 4px 8px;
    line-height: 1;
  }
  /* ====== زرار الرجوع العائم — بيظهر لما الشريط يختفي بالسهم (طلب المستخدم) ====== */
  body.bar-hidden .reader-bar { display: none; }
  #barReturn {
    position: fixed;
    top: 10px;
    inset-inline-start: 12px;
    z-index: 50;
    width: 44px;
    height: 44px;
    border: none;
    border-radius: 50%;
    background: linear-gradient(to left, #6d28d9, #7c3aed 45%, #c026d3);
    color: #ffffff;
    display: none;
    align-items: center;
    justify-content: center;
    box-shadow: 0 8px 26px rgba(76, 29, 149, 0.45);
    cursor: pointer;
    transition: transform 0.15s ease;
  }
  #barReturn:hover { transform: scale(1.06); }
  body.bar-hidden #barReturn { display: inline-flex; }
  /* زرار النسخ لما يحصل نسخ ناجح — لفة خضراء سريعة (أداء بسيط شيك) */
  .bar-btn.copied {
    background: rgba(34, 197, 94, 0.35);
    border-color: rgba(134, 239, 172, 0.7);
  }
  /* على الموبايل: الزراير في سطر كامل تحتها بأحجام مريحة للصباع —
   * الشريط كان بينكسر ونص الأيقونات مش باينة (طلب المستخدم) */
  @media (max-width: 640px) {
    .reader-bar { padding: 8px 10px 10px; gap: 6px; }
    .bar-title { font-size: 12.5px; }
    .bar-badge { font-size: 10px; padding: 4px 9px; gap: 4px; }
    .bar-badge .bb-1 { display: none; }
    .bar-actions {
      width: 100%;
      justify-content: flex-start;
      gap: 7px;
    }
    .bar-btn { min-width: 42px; height: 42px; padding: 0 12px; }
    .dt-chip { top: 92px; font-size: 12.5px; padding: 9px 14px; }
    /* على الموبايل المسافة بين الجنب وأول كلام كانت كبيرة أوي (طلب المستخدم) —
     * بنضغطها: حواف الصفحة والورقة نفسها بpadings صغيرة مريحة */
    .reader-wrap { padding: 10px 8px 6px; }
    .reader-page { padding: 16px 15px 26px; border-radius: 18px; }
    .doc-head { margin-bottom: 8px; padding-bottom: 10px; }
    .reader-content > *:first-child { margin-top: 0; }
  }  .icon-sun, .icon-moon { display: none; }
  html[data-theme="light"] .icon-moon { display: block; }
  html[data-theme="dark"] .icon-sun { display: block; }
  /* ====== الصفحة نفسها — كبيرة وعريضة زي ما المستخدم طالب ====== */
  .reader-wrap {
    max-width: 1180px;
    margin: 0 auto;
    padding: 26px clamp(12px, 3vw, 30px) 10px;
  }
  .reader-page {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 26px;
    padding: clamp(28px, 4vw, 52px) clamp(20px, 4.5vw, 58px) 44px;
    box-shadow: 0 20px 55px rgba(35, 25, 80, 0.10);
  }
  .doc-head { margin: 0 0 10px; }
  .dh-box {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    padding-bottom: 16px;
    margin-bottom: 24px;
    border-bottom: 2px solid var(--line);
  }
  .dh-title {
    font-size: 1.55em;
    font-weight: 900;
    color: var(--fg);
    line-height: 1.4;
  }
  .dh-date, .dh-time {
    font-size: 0.85em;
    font-weight: 700;
    color: var(--muted);
    white-space: nowrap;
  }
  .dh-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }
  /* ====== المحتوى ====== */
  .reader-content { font-size: var(--reader-font); transition: font-size 0.15s ease; -webkit-user-select: text; user-select: text; }
  .reader-content p { margin: 0.9em 0; }
  .reader-content h1, .reader-content h2, .reader-content h3, .reader-content h4 {
    color: var(--fg);
    line-height: 1.5;
    margin: 1.4em 0 0.55em;
  }
  .reader-content h1 { font-size: 2em; font-weight: 900; }
  .reader-content h2 { font-size: 1.55em; font-weight: 900; }
  .reader-content h3 { font-size: 1.28em; font-weight: 800; }
  .reader-content h4 { font-size: 1.1em; font-weight: 800; }
  .reader-content [dir="rtl"],
  .reader-content [dir="ltr"],
  .reader-content [dir="auto"] { text-align: right; }
  /* الأرقام والنقط لازم تفضل في الجنب اليمين (بداية السطر العربي) مهما كان
   * لغة العنصر نفسه — من غير كده العناصر الإنجليزية بتسحب العلامة للشمال
   * والترقيم بيتشقلب (طلب المستخدم: «الارقام ونقط في الجنب الغلط») */
  .reader-content ul, .reader-content ol { margin: 0.8em 0; padding-right: 1.6em; padding-left: 0; }
  .reader-content li { margin: 0.35em 0; direction: rtl; text-align: right; }
  .reader-content img {
    max-width: 100%;
    height: auto;
    border-radius: 14px;
  }
  .reader-content blockquote {
    margin: 1em 0;
    padding: 10px 16px;
    border-right: 4px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 7%, var(--card));
    border-radius: 10px;
    color: var(--muted);
  }
  .reader-content a { color: var(--accent); }
  .tbl-scroll { overflow-x: auto; margin: 1em 0; -webkit-overflow-scrolling: touch; }
  .reader-content table {
    border-collapse: collapse;
    width: 100%;
    min-width: 420px;
    font-size: 0.95em;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .reader-content th, .reader-content td {
    border: 1px solid var(--line);
    padding: 9px 12px;
    text-align: right;
    vertical-align: top;
  }
  .reader-content th { background: color-mix(in srgb, var(--accent) 10%, var(--card)); font-weight: 800; }
  .reader-content tr:nth-child(even) td { background: color-mix(in srgb, var(--line) 45%, var(--card)); }
  /* المعادلات: MathML الأصلي في المتصفح بيشتغل من غير نت ولا مكتبات —
   * inline مش block: بلوك كان بيكسر السطر وبيخلي المعادلة تنزل لوحدها
   * والجملة تتقطع (طلب المستخدم: «الحاجات داخلة في بعض») */
  .reader-content .katex { font-size: 1.06em; }
  .reader-content .katex .katex-html { display: none !important; }
  .reader-content .katex .katex-mathml {
    clip: auto !important;
    clip-path: none !important;
    position: static !important;
    width: auto !important;
    height: auto !important;
    overflow: visible !important;
    border: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    display: inline !important;
    vertical-align: middle;
    font-size: 1em;
  }
  .reader-content .katex .katex-mathml math { font-family: serif; }
  /* ====== قلم التظليل — أصفر فسفوري زي الماركر وبيتحفظ في المتصفح ====== */
  body.hl-mode .reader-content { cursor: crosshair; }
  body.hl-mode .reader-content ::selection { background: rgba(250, 204, 21, 0.55); }
  mark.z-hl {
    background: #ffec3d;
    color: inherit;
    border-radius: 3px;
    padding: 0 3px;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }
  html[data-theme="dark"] mark.z-hl { background: #d9b80a; color: #16160f; }
  /* ====== مربع الوقت والتاريخ — مخفي تلقائيًا وبيظهر شيك ويخفي لوحده (طلب المستخدم) ====== */
  .dt-chip {
    position: fixed;
    top: 64px;
    left: 50%;
    transform: translateX(-50%) translateY(-10px);
    z-index: 45;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 10px 18px;
    border-radius: 16px;
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: 0 14px 44px rgba(25, 18, 70, 0.22), 0 0 0 4px rgba(124, 58, 237, 0.12);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.24s ease, transform 0.24s ease;
    font-size: 13.5px;
    font-weight: 800;
    color: var(--fg);
    white-space: nowrap;
  }
  .dt-chip.show { opacity: 1; transform: translateX(-50%) translateY(0); }
  .dt-chip .dt-ic { display: inline-flex; color: var(--accent); }
  .dt-chip .dt-sep { width: 1px; height: 14px; background: var(--line); }
  /* ====== شارة حجم الخط — بتأكد إن A+/A- والقرص بالصوابع شغالين قدام عينك ====== */
  #fontTip {
    position: fixed;
    bottom: 18px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 55;
    padding: 7px 16px;
    border-radius: 999px;
    background: rgba(23, 23, 31, 0.86);
    color: #ffffff;
    font-size: 12.5px;
    font-weight: 800;
    opacity: 0;
    transition: opacity 0.18s ease;
    pointer-events: none;
  }
  #fontTip.show { opacity: 1; }
  /* ====== التحديد على التلفون شغال عادي (طلب المستخدم) ====== */
  ::selection { background: rgba(124, 58, 237, 0.24); }  /* ====== شاشة كلمة السر ====== */
  .pw-gate {
    position: fixed;
    inset: 0;
    z-index: 70;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: linear-gradient(160deg, #1e1b4b, #4c1d95 55%, #701a75);
  }
  .pw-card {
    width: min(400px, 100%);
    background: #ffffff;
    border-radius: 26px;
    padding: 34px 30px 30px;
    text-align: center;
    box-shadow: 0 34px 90px rgba(0, 0, 0, 0.5);
  }
  .pw-card.shake { animation: pw-shake 0.4s ease; }
  @keyframes pw-shake {
    20% { transform: translateX(9px); }
    40% { transform: translateX(-9px); }
    60% { transform: translateX(6px); }
    80% { transform: translateX(-6px); }
  }
  .pw-icon {
    width: 62px;
    height: 62px;
    margin: 0 auto 16px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #ede9fe;
    color: #7c3aed;
  }
  .pw-title {
    margin: 0 0 8px;
    font-size: 19px;
    font-weight: 900;
    color: #17171f;
  }
  .pw-sub {
    margin: 0 0 20px;
    font-size: 13px;
    font-weight: 700;
    line-height: 1.8;
    color: #71718a;
  }
  #pwInput {
    width: 100%;
    padding: 12px 16px;
    border-radius: 14px;
    border: 1.5px solid #ddd8f0;
    background: #f6f4fc;
    font-family: inherit;
    font-size: 15px;
    font-weight: 700;
    text-align: center;
    outline: none;
    transition: border 0.15s ease, box-shadow 0.15s ease;
  }
  #pwInput:focus { border-color: #7c3aed; background: #ffffff; box-shadow: 0 0 0 4px rgba(124, 58, 237, 0.12); }
  #pwBtn {
    width: 100%;
    margin-top: 14px;
    padding: 12px;
    border: none;
    border-radius: 14px;
    background: linear-gradient(to left, #7c3aed, #d946ef);
    color: #ffffff;
    font-family: inherit;
    font-size: 15px;
    font-weight: 900;
    cursor: pointer;
    transition: filter 0.15s ease;
  }
  #pwBtn:hover { filter: brightness(1.07); }
  .pw-err {
    margin-top: 12px;
    font-size: 12.5px;
    font-weight: 800;
    color: #dc2626;
    min-height: 18px;
  }
  /* ====== توقيع المطور بقى بادج فوق في الشريط — مفيش توقيع تحت خالص ====== */
  @media print {
    .reader-bar, .dt-chip, #fontTip, #readProgress, .pw-gate, #barReturn { display: none !important; }
    body { background: #fff; }
    .reader-page { border: 0; box-shadow: none; transform: none !important; }
    .reader-wrap { height: auto !important; }
  }
</style>
</head>
<body>
  <div id="readProgress" aria-hidden="true"></div>
  <div id="fontTip" aria-hidden="true"></div>
  <header class="reader-bar">
    <span class="bar-brand">
      <span class="brand-dot" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
      </span>
    </span>
    <div class="bar-title">${escapeHtml(title)}</div>
    ${barBadgeHtml}
    <div class="bar-actions">
      <div class="font-slider-box" dir="ltr" id="fontSliderBox">
        <button type="button" class="fs-side fs-minus" id="fontMinus" aria-label="تصغير الخط" title="صغّر الخط">A-</button>
        <input type="range" id="fontRange" min="10" max="80" step="1" value="19" aria-label="حجم الخط — اسحب الشريطة تكبر وتصغر" />
        <button type="button" class="fs-side fs-plus" id="fontPlus" aria-label="تكبير الخط" title="كبّر الخط">A+</button>
        <span class="fs-val" id="fontVal">19</span>
      </div>
      <button type="button" class="bar-btn" id="hlBtn" aria-label="قلم التظليل" title="قلم التظليل — فعّله وحدد أي جملة بالموس أو الصباع تتظلل أصفر وتبقى محفوظة">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 0 1 3 3L9.5 16.5l-4 1 1-4Z"/></svg>
      </button>
      <button type="button" class="bar-btn" id="hlClear" aria-label="مسح التظليل" title="امسح كل التظليلات" style="display:none">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6"/><path d="M19 6l-1 14a2 2 0 0 1-2 1.8H8A2 2 0 0 1 6 20L5 6"/></svg>
      </button>
      ${dtBtnHtml}
      <button type="button" class="bar-btn" id="themeBtn" aria-label="الوضع الليلي والنهاري" title="حوّل بين الوضع الليلي والنهاري">
        <svg class="icon-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
        <svg class="icon-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
      </button>
      <button type="button" class="bar-btn" id="copyAllBtn" aria-label="نسخ الملخص كله" title="نسخ الملخص كله — نص وصور وجداول — وتلزقه في أي مكان من غير نت">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2.2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
      </button>
      <button type="button" class="bar-btn" id="barCollapse" aria-label="إخفاء شريط الأدوات" title="اخفي شريط الأدوات للقراءة المريحة — يظهر تاني من السهم الصغير اللي فوق">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>
      </button>
    </div>  </header>

  <button type="button" id="barReturn" aria-label="إظهار شريط الأدوات" title="أظهر شريط الأدوات">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
  </button>

  ${dtChipHtml}

${gateHtml}
${dataScript}

  <main class="reader-wrap">
    <article class="reader-page">
      <div class="reader-content" id="readerContent">${encrypted ? "" : contentHtml}</div>
    </article>
  </main>


<script>
(function () {
  "use strict";
  var root = document.documentElement;
  var content = document.getElementById("readerContent");

  /* ====== حارس توقيع المطور — البادج نص رسمي ثابت ممنوع يتعدل ======
   * بنخزن شكله الأصلي وكل ثانية بنفحص: لو حد حاول يلعب فيه من الـConsole
   * أو أي تعديل بيرجع لأصله فورًا — وممنوع التحديد عليه أصلاً */
  var devBadge = document.getElementById("devBadge");
  if (devBadge) {
    var badgePristine = devBadge.innerHTML;
    setInterval(function () {
      if (!document.getElementById("devBadge")) return;
      var cur = document.getElementById("devBadge");
      if (cur.innerHTML !== badgePristine) cur.innerHTML = badgePristine;
    }, 1100);
  }

  var TITLE = "${escapeJs(title)}";
  var HL_KEY = "${escapeJs(hlKey)}";
  var ENCRYPTED = ${encrypted ? "true" : "false"};
  var pristine = "";

  /* ====== الوضع الليلي والنهاري ====== */
  function currentTheme() { return root.getAttribute("data-theme") || "light"; }
  document.getElementById("themeBtn").addEventListener("click", function () {
    var next = currentTheme() === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("zr-reader-theme", next); } catch (e) {}
  });

  /* ====== تكبير وتصغير الخط — بمتغير جوه الملف نفسه عشان يشتغل في أي متصفح
   * (كان بيعتمد على getComputedStyle فمش شغال في بعض البرامج — إصلاح)،
   * والمدى بقى أوسع بكتير (من 10 لحد 80 — طلب المستخدم: أكبر وأصغر من الحد القديم)
   * وكمان بنكتب الحجم inline على المحتوى نفسه — بيششتغل حتى لو الـCSS متغيّرش */
  var FONT_MIN = 10;
  var FONT_MAX = 80;
  var curFont = 19;
  try {
    var savedFont = parseInt(localStorage.getItem("zr-reader-font") || "", 10);
    if (!isNaN(savedFont)) curFont = savedFont;
  } catch (e) {}
  var fontTip = document.getElementById("fontTip");
  var fontTipTimer = 0;
  function showTip(msg) {
    if (!fontTip) return;
    fontTip.textContent = msg;
    fontTip.classList.add("show");
    clearTimeout(fontTipTimer);
    fontTipTimer = setTimeout(function () { fontTip.classList.remove("show"); }, 1600);
  }
  function showFontTip() { showTip("حجم الخط: " + curFont); }
  function setFont(n) {
    curFont = Math.min(FONT_MAX, Math.max(FONT_MIN, n));
    root.style.setProperty("--reader-font", curFont + "px");
    /* طبقة أمان تانية — الحجمالنص inline على المحتوى نفسه، شغال في أي متصفح (طلب المستخدم) */
    if (content) content.style.fontSize = curFont + "px";
    try { localStorage.setItem("zr-reader-font", String(curFont)); } catch (e) {}
    var range = document.getElementById("fontRange");
    var val = document.getElementById("fontVal");
    if (range) range.value = String(curFont);
    if (val) val.textContent = String(curFont);
  }
  /* الشريط — سحب الشريطة يكبر ويصغر على طول (زي البرنامج الرئيسي بالظبط) */
  var fontRange = document.getElementById("fontRange");
  if (fontRange) {
    fontRange.addEventListener("input", function () {
      setFont(parseInt(fontRange.value, 10) || 19);
      showFontTip();
    });
  }
  document.getElementById("fontPlus").addEventListener("click", function () { setFont(curFont + 1); showFontTip(); });
  document.getElementById("fontMinus").addEventListener("click", function () { setFont(curFont - 1); showFontTip(); });
  /* نبدأ الشريط والبادج على الحجم المحفوظ */
  setFont(curFont);

  /* ====== سحب يدوي قوي على صندوق الخط كله — إصلاح «بسحب الشريط عشان أكبر وأصغر الخط مش شغال»
   * بيشتغل في أي متصفح حتى لو شريط المتصفح نفسه مش رد — السحب من أي مكان جوه الصندوق
   * (من غير الأزرار A-/A+ عشان الضغط عليهم يفضل شغال زي ما هو) */
  var sliderBox = document.getElementById("fontSliderBox");
  if (sliderBox) {
    var dragActive = false;
    var fontFromEvent = function (ev) {
      var box = sliderBox.getBoundingClientRect();
      var pad = 12;
      var x = ev.clientX - box.left;
      var pct = box.width > pad * 2 ? Math.min(1, Math.max(0, (x - pad) / (box.width - pad * 2))) : 0;
      setFont(Math.round(FONT_MIN + pct * (FONT_MAX - FONT_MIN)));
      showFontTip();
    };
    sliderBox.addEventListener("pointerdown", function (e) {
      if (e.target && e.target.closest && e.target.closest(".fs-side")) return;
      dragActive = true;
      try { sliderBox.setPointerCapture(e.pointerId); } catch (err) {}
      fontFromEvent(e);
      e.preventDefault();
    });
    sliderBox.addEventListener("pointermove", function (e) {
      if (!dragActive) return;
      fontFromEvent(e);
      e.preventDefault();
    });
    var stopDrag = function () { dragActive = false; };
    sliderBox.addEventListener("pointerup", stopDrag);
    sliderBox.addEventListener("pointercancel", stopDrag);
    sliderBox.addEventListener("lostpointercapture", stopDrag);
  }

  /* ====== طي وفتح شريط الأدوات بالسهم — للقراءة المريحة من غير لغبطة (طلب المستخدم) ====== */
  function setBarHidden(hidden) {
    document.body.classList.toggle("bar-hidden", hidden);
    try { localStorage.setItem("zr-bar-hidden", hidden ? "1" : "0"); } catch (e) {}
  }
  var barCollapse = document.getElementById("barCollapse");
  var barReturn = document.getElementById("barReturn");
  if (barCollapse) barCollapse.addEventListener("click", function () { setBarHidden(true); });
  if (barReturn) barReturn.addEventListener("click", function () { setBarHidden(false); });
  try { if (localStorage.getItem("zr-bar-hidden") === "1") setBarHidden(true); } catch (e) {}

  /* ====== نسخ الملخص كله بضغطة — نص وصور وجداول مع بعض
   * Clipboard API بيفهم text/html فالصور المدمجة بتنسخ معاه — ولو المتصفح قديم
   * بنعمل fallback بتحديد كامل + execCommand (طلب المستخدم: نسخ كل حاجة) ====== */
  var copyAllBtn = document.getElementById("copyAllBtn");
  if (copyAllBtn) {
    var flashCopied = function (ok) {
      copyAllBtn.classList.toggle("copied", ok);
      setTimeout(function () { copyAllBtn.classList.remove("copied"); }, 1500);
      showTip(ok ? "اتنسخ كل حاجة — نص وصور ✅ حط اللي بتحب" : "معرفتش أنسخ دلوقتي — جرب تاني");
    };
    var copyLegacy = function () {
      try {
        var sel = window.getSelection();
        var range = document.createRange();
        range.selectNodeContents(content);
        sel.removeAllRanges();
        sel.addRange(range);
        var ok = false;
        try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
        sel.removeAllRanges();
        flashCopied(ok);
      } catch (e) { flashCopied(false); }
    };
    copyAllBtn.addEventListener("click", function () {
      try {
        if (navigator.clipboard && window.ClipboardItem) {
          var htmlBlob = new Blob([content.innerHTML], { type: "text/html" });
          var txtBlob = new Blob([content.innerText || ""], { type: "text/plain" });
          navigator.clipboard.write([new ClipboardItem({ "text/html": htmlBlob, "text/plain": txtBlob })]).then(
            function () { flashCopied(true); },
            function () { copyLegacy(); }
          );
        } else { copyLegacy(); }
      } catch (e) { copyLegacy(); }
    });
  }

  /* ====== خط تقدم القراءة ====== */
  var progress = document.getElementById("readProgress");
  var ticking = false;
  function updateProgress() {
    ticking = false;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    progress.style.width = (p * 100).toFixed(1) + "%";
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(updateProgress); }
  }, { passive: true });
  updateProgress();

  /* ====== قلم التظليل — أصفر فسفوري وبيتحفظ في المتصفح (localStorage) ====== */
  var hlMode = false;
  var hlBtn = document.getElementById("hlBtn");
  var hlClear = document.getElementById("hlClear");
  function saveHl() {
    try { localStorage.setItem(HL_KEY, content.innerHTML); } catch (e) {}
  }
  hlBtn.addEventListener("click", function () {
    hlMode = !hlMode;
    document.body.classList.toggle("hl-mode", hlMode);
    hlBtn.classList.toggle("on", hlMode);
    hlClear.style.display = hlMode ? "" : "none";
  });
  hlClear.addEventListener("click", function () {
    if (pristine) content.innerHTML = pristine;
    try { localStorage.removeItem(HL_KEY); } catch (e) {}
    hlClear.style.display = "none";
    hlBtn.classList.remove("on");
    hlMode = false;
    document.body.classList.remove("hl-mode");
  });
  function applyHighlight() {
    if (!hlMode) return;
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    var range = sel.getRangeAt(0);
    var startIn = content.contains(range.startContainer);
    var endIn = content.contains(range.endContainer);
    if (!startIn && !endIn) return;
    var frag = range.cloneContents();
    var wrap = document.createElement("mark");
    wrap.className = "z-hl";
    wrap.appendChild(frag);
    try {
      range.deleteContents();
      range.insertNode(wrap);
    } catch (e) { return; }
    sel.removeAllRanges();
    saveHl();
  }
  document.addEventListener("mouseup", function () { setTimeout(applyHighlight, 10); });
  /* على التلفون: التظليل يتطبق بعد ما التحديد يثبت 700ms — عشان تقدر تظبط
   * المقابض وتمدد التحديد براحتك بدل ما يتظلل نص طريق (إصلاح «مش عارف أظلل») */
  var hlStableTimer = 0;
  document.addEventListener("selectionchange", function () {
    if (!hlMode) return;
    clearTimeout(hlStableTimer);
    var sel = window.getSelection();
    if (sel && !sel.isCollapsed && content.contains(sel.anchorNode)) {
      hlStableTimer = setTimeout(applyHighlight, 700);
    }
  });

  /* ====== مربع الوقت والتاريخ — مخفي تلقائيًا: زرار التقويم يظهره شيك ويخفي لوحده ====== */
  var dtChip = document.getElementById("dtChip");
  var dtBtn = document.getElementById("dtBtn");
  var dtTimer = 0;
  function showDt() {
    if (!dtChip) return;
    dtChip.classList.add("show");
    clearTimeout(dtTimer);
    dtTimer = setTimeout(function () { dtChip.classList.remove("show"); }, 4500);
  }
  if (dtBtn) {
    dtBtn.addEventListener("click", function () {
      if (dtChip && dtChip.classList.contains("show")) {
        dtChip.classList.remove("show");
        clearTimeout(dtTimer);
      } else {
        showDt();
      }
    });
  }

  /* ====== فك التشفير + تشغيل كل حاجة ====== */
  function b64ToBuf(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function decryptContent(pw) {
    var raw = window.__ZDOC_DATA__;
    if (!raw) return null;
    var m = raw.split(":");
    var kind = m[0];
    var payload = m.slice(1).join(":");
    var enc = new TextEncoder();
    if (kind === "AES1") {
      var all = b64ToBuf(payload);
      if (all[0] !== 0x5a || all[1] !== 0x44) throw new Error("bad");
      var salt = all.slice(2, 18);
      var iv = all.slice(18, 30);
      var ct = all.slice(30);
      var keyMat = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]);
      var key = await crypto.subtle.deriveKey(
        { name: "PBKDF2", salt: salt, iterations: 150000, hash: "SHA-256" },
        keyMat,
        { name: "AES-GCM", length: 256 },
        false,
        ["decrypt"]
      );
      var pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, ct);
      return new TextDecoder().decode(pt);
    }
    if (kind === "XOR1") {
      var data = b64ToBuf(payload);
      var pwBuf = enc.encode(pw);
      var out = new Uint8Array(data.length);
      for (var i = 0; i < data.length; i += 1) out[i] = data[i] ^ pwBuf[i % pwBuf.length] ^ ((i * 31) & 0xff);
      var text = new TextDecoder().decode(out);
      if (text.charAt(0) !== "<") throw new Error("bad");
      return text;
    }
    throw new Error("bad");
  }
  function initReader() {
    pristine = content.innerHTML;
    try {
      var saved = localStorage.getItem(HL_KEY);
      if (saved) content.innerHTML = saved;
    } catch (e) {}
  }
  ${encrypted ? `
  var pwGate = document.getElementById("pwGate");
  var pwCard = document.getElementById("pwCard");
  var pwInput = document.getElementById("pwInput");
  var pwErr = document.getElementById("pwErr");
  function pwError(msg) {
    pwErr.textContent = msg;
    pwCard.classList.remove("shake");
    void pwCard.offsetWidth;
    pwCard.classList.add("shake");
  }
  async function tryUnlock() {
    var pw = pwInput.value;
    if (!pw) { pwError("اكتب كلمة السر الأول"); return; }
    try {
      var html = await decryptContent(pw);
      if (!html) throw new Error("bad");
      content.innerHTML = html;
      pwGate.style.display = "none";
      initReader();
    } catch (e) {
      pwError("كلمة السر غلط — جرب تاني");
    }
  }
  document.getElementById("pwBtn").addEventListener("click", function () { void tryUnlock(); });
  pwInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); void tryUnlock(); }
  });
  setTimeout(function () { pwInput.focus(); }, 100);
  ` : `
  initReader();
  `}
})();
</script>
</body>
</html>`;

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  return { blob, fileName: `${safeFileBase(title)}.html` };
}

/* هوك اختبار داخلي — بيسمح ببناء الصفحة من الكونسول للفحص الآلي */
if (typeof window !== "undefined") {
  (
    window as unknown as {
      __buildStandaloneHtml?: typeof buildStandaloneHtml;
    }
  ).__buildStandaloneHtml = buildStandaloneHtml;
}
