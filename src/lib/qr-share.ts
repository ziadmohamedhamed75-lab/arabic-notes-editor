/* ============ مشاركة الملخص بكود QR واحد بس — طلب المستخدم ============
 * «بلاش تقسم الـ QR Code لأجزاء خالص، أنا عاوزه مربع QR Code واحد فقط
 *  مهما كان الكلام طويل، ويفتح بنفس التنسيق والألوان والخطوط بالظبط»
 *
 * الطريق الأساسي دلوقتي: الرفع السحابي (طلب المستخدم النهائي):
 *  «ارفع محتوى المحرر بالكامل على خدمة تخزين نصوص سحابية مجانية بدون
 *   تسجيل عشان تاخد رابط قصير جداً (ID صغير)، وحط الـID جوه رابط موقعي
 *   (#p=..&u=..) وحول الرابط القصير ده لصورة QR Code واحدة بس»
 *  — الخدمات: paste.rs ← dpaste.org ← jsonblob ← dpaste.com (سلسلة احتياطية
 *    جوه /api/paste) — واللي يمسح الكود بيفتح صفحة /r وبتسحب المحتوى
 *    من السحابة وتعرضه بنفس الخط والألوان والتنسيق مهما كان حجمه.
 *
 * الطريق الاحتياطي (لو النت على الخدمات فشل): الضغط بـ lz-string في الهاش
 * (#data=...) — نفس فكرة الكود الواحد بس المحتوى جوه الرابط نفسه. */

import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from "lz-string";
import { normalizeShareBidi } from "./doc-utils";

export interface QrPayload {
  /** عنوان المستند */
  t: string;
  /** HTML المحتوى بعد التنضيف */
  h: string;
}

/** ضغط المحتوى كله في نص قصير يتحط في رابط الـQR (الطريق الاحتياطي) */
export function buildQrPayload(title: string, html: string): string {
  const payload: QrPayload = {
    t: (title || "").slice(0, 140),
    h: html,
  };
  return compressToEncodedURIComponent(JSON.stringify(payload));
}

/** فك الضغط في صفحة القارئ — بيرجع null لو الكود بايظ أو مش من البرنامج ده */
export function readQrPayload(encoded: string): QrPayload | null {
  try {
    const json = decompressFromEncodedURIComponent(encoded);
    if (!json) return null;
    const obj = JSON.parse(json) as QrPayload;
    if (!obj || typeof obj.h !== "string") return null;
    return obj;
  } catch {
    return null;
  }
}

/** تنظيف المحتوى للمشاركة: بنشيل أدوات المحرر بس، وكل حاجة أخرى
 *  (النص والألوان والخطوط والجداول والاتجاهات) بتفضل زي ما هي.
 *  keepImages=false بنشيل الصور (بيستخدمه الطريق الاحتياطي عشان حجم الكود) */
export function compactHtmlForShare(
  root: HTMLElement,
  keepImages: boolean
): { html: string; hadImages: boolean } {
  const clone = root.cloneNode(true) as HTMLElement;
  let hadImages = false;
  if (!keepImages) {
    clone.querySelectorAll("img").forEach((im) => {
      hadImages = true;
      im.remove();
    });
  }
  clone
    .querySelectorAll(
      "script, style, link, .img-del-btn, .img-tool-btn, .doc-header, hr.slide-break"
    )
    .forEach((n) => n.remove());
  clone
    .querySelectorAll("[contenteditable]")
    .forEach((n) => n.removeAttribute("contenteditable"));
  clone.querySelectorAll("[spellcheck]").forEach((n) => n.removeAttribute("spellcheck"));
  /* تطبيع الاتجاهات والمسافات (طلب المستخدم): نقط نهاية الجمل في مكانها
   * الصح + شيل المسافات الراوية الملوكة اللي كانت بتعمل «مسافة كبيرة
   * بين الجنب وأول الكلام» لما بتسحب الكود */
  normalizeShareBidi(clone);
  return { html: clone.innerHTML, hadImages };
}

/** رابط مشاركة سحابي قصير — بيتحول لكود QR واحد (طلب المستخدم) */
export function buildCloudShareUrl(p: string, u: string): string {
  return `${window.location.origin}/r#p=${encodeURIComponent(p)}&u=${encodeURIComponent(u)}`;
}

/** الرابط الاحتياطي — صفحة القارئ والملخص المضغوط جوه الهاش */
export function buildQrShareUrl(encoded: string): string {
  return `${window.location.origin}/r#data=${encoded}`;
}

/* ---------- قراءة مرجع المشاركة من الهاش (في صفحة القارئ) ----------
 * بيفهم التلات أشكال: #p=..&u=.. سحابي، #data=.. مضغوط، #d=.. مضغوط قديم */
export type ShareRef =
  | { kind: "cloud"; p: string; u: string }
  | { kind: "packed"; data: string }
  | null;

export function readShareRef(hash: string): ShareRef {
  const raw = (hash || "").replace(/^#/, "").trim();
  if (!raw) return null;
  const get = (key: string): string | null => {
    const m = new RegExp(`(?:^|&)${key}=([^&]+)`, "i").exec(raw);
    return m ? decodeURIComponent(m[1].replace(/\s+/g, "")) : null;
  };
  const p = get("p");
  const u = get("u");
  /* المحتوى الكبير بيرجع كعدة معرفات قطع مفصولة بفواصل (طلب المستخدم:
   * QR يشتغل مهما كان حجم وكتر الكلام والصور) — بنقبل حتى 400 قطعة */
  if (
    p &&
    /^[a-z]{2}$/i.test(p) &&
    u &&
    /^[A-Za-z0-9]{3,24}(,[A-Za-z0-9]{3,24})*$/.test(u) &&
    u.length <= 6000
  ) {
    return { kind: "cloud", p: p.toLowerCase(), u };
  }
  const data = get("data") ?? get("d");
  if (data) return { kind: "packed", data };
  return null;
}

/** سحب المحتوى من المخزن السحابي عن طريق الراوت بتاعنا (من غير CORS خالص) */
export async function fetchCloudShare(
  p: string,
  u: string
): Promise<QrPayload | null> {
  try {
    const res = await fetch(
      `/api/paste?p=${encodeURIComponent(p)}&u=${encodeURIComponent(u)}`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    const obj = (await res.json()) as { ok?: boolean; content?: string };
    if (!obj.ok || typeof obj.content !== "string" || !obj.content.trim()) return null;
    const payload = JSON.parse(obj.content) as QrPayload;
    if (!payload || typeof payload.h !== "string") return null;
    return payload;
  } catch {
    return null;
  }
}

/** ضغط الصور الكبيرة جوه نسخة الـHTML قبل الرفع — عشان الملخصات المليانة
 *  صور ترتفع بسرعة وتفضل ظاهرة زي ما هي عند المسح (بيحافظ على الصور الصغيرة زي ما هي)
 *  ملاحظة: المستندات الضخمة جداً بنضغطها أقوى (dpr أقل وجودة أقل) عشان الرفع
 *  ينجح مهما كان العدد — وده بيحصل على مراحل من طرف المستدعي */
export async function shrinkShareImages(
  html: string,
  o?: { maxW?: number; quality?: number }
): Promise<string> {
  const maxW = o?.maxW ?? 820;
  const quality = o?.quality ?? 0.72;
  if (typeof document === "undefined") return html;
  const div = document.createElement("div");
  div.innerHTML = html;
  const imgs = Array.from(div.querySelectorAll("img"));
  let changed = false;
  for (const img of imgs) {
    const src = img.getAttribute("src") ?? "";
    if (!src.startsWith("data:image/")) continue;
    try {
      const el = new Image();
      el.src = src;
      await el.decode();
      const w = el.naturalWidth || el.width;
      const h = el.naturalHeight || el.height;
      if (!w || !h) continue;
      const scale = Math.min(1, maxW / w);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const next = canvas.toDataURL("image/jpeg", quality);
      if (next.length < src.length) {
        img.setAttribute("src", next);
        changed = true;
      }
    } catch {
      /* صورة بايظة — بنسيبها زي ما هي */
    }
  }
  return changed ? div.innerHTML : html;
}
