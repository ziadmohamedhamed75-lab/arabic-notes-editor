"use client";

/*
 * ============================================================
 *  محرك تقسيم الصفحات الحقيقي (A4)
 *  بيقتع المحتوى لصفحات A4 فعلية والفاصل بيحصل عند حدود
 *  أسطر كاملة — عمره ما بيقطع كلمة أو سطر في النص.
 *  نفس المحرك بيستخدم في المعاينة وفي تنزيل الـ PDF
 *  عشان شكل المعاينة = شكل الملف النهائي بالظبط.
 *  بعد التقسيم بيحصل تنظيف نهائي (clampPages):
 *  — أي سطر زايد عن الصفحة بينتقل للصفحة اللي بعدها (مفيش كلام مقطوع/مخفي)
 *  — وأي بلوك بيدخل في الفراغ بيتسحب لفوق (مفيش فراغات كبيرة)
 * ============================================================
 */

import {
  PAGE_W,
  PAGE_H,
  formatClock,
  formatDayName,
  formatFullDate,
  escapeHtml,
  waitImgReady,
  fetchToDataUrl,
  applyAutoDir,
  isExportSignatureEnabled,
} from "./doc-utils";

/** بناء سطر التوقيع الشيك — بيظهر تحت في كل صفحة PDF (وبالتالي كل شريحة
 * PowerPoint اللي بتصوّر الصفحات دي) وفي آخر الملف المتواصل،
 * بشرط المفتاح مفعّل من الصفحة الرئيسية (طلب المستخدم) */
export function buildSignatureEl(variant: "page" | "end"): HTMLElement {
  const el = document.createElement("div");
  el.className =
    variant === "page" ? "pdf-signature" : "pdf-signature pdf-signature-end";
  el.setAttribute("dir", "ltr");
  el.innerHTML =
    '<span>Created by</span> <b class="sig-name">Eng. Ziad Hamed</b>' +
    '<span class="sig-sep">|</span>' +
    '<span class="sig-org">DTU - Autotronics</span>';
  return el;
}

/* ============ هندسة صفحة A4 (بكسل @96dpi) ============ */
export const PAD_X = 58; // نفس البادنج بتاع .doc-content
export const PAD_TOP = 40;
export const PAD_BOTTOM = 56;
const SAFETY = 8; // هامش أمان بسيط — الفاصل ما يلمسش آخر سطر أبدًا
// ✅ مهم جدًا: .pdf-content عليه overflow:hidden — أي زيادة فوق ارتفاعه بتتقص
// خالص من الملف النهائي (البادنج السفلي 56px على العنصر الأب .pdf-page-inner
// مش بيحميها — ده كان سبب إن آخر سطر من الكلام اللي تحت الصور بيضيع من الـPDF).
// فالتسامح هنا بقى رقم صغير جدًا بس عشان فارق التقريب في القياس — مفيش أي
// تحش حقيقي مسموح: الكلام يا يدخل كله يا ينتقل صفحة كاملة — عمره ما بيتقص.
const MEASURE_EPS = 3;
/* ============ حجم الورقة الديناميكي — ورقة الكتابة بعرض الصفحة كلها ============
 * الورقة في المحرر بتتوسع لحد 1200px على الشاشات الواسعة عشان الكتابة تبقى براحتي،
 * والتقسيم والتصدير بيتقاسوا على نفس العرض بالظبط (بنفس نسبة A4 في الطول)
 * فالـ PDF بيطلع مطابق للمحرر حرفيًا — مفيش كلام مقصوص ولا فواصل غلط. */
let curPaperW = PAGE_W;
let curPageH = PAGE_H;

/** بتظبط حجم الورقة قبل أي بناء صفحات — بنفس نسبة A4 في الطول */
export function setPaperSize(w: number): void {
  const ww = Math.round(Math.max(300, Math.min(1600, w)));
  const hh = Math.round((ww * PAGE_H) / PAGE_W);
  if (ww === curPaperW && hh === curPageH) return;
  curPaperW = ww;
  curPageH = hh;
  // المسرح وعلبة القياس بيتظبطوا فورًا لو موجودين
  if (stage && stage.isConnected) {
    stage.style.width = `${curPaperW}px`;
    setStageTop();
  }
  if (measureBox && measureBox.isConnected)
    measureBox.style.width = `${curPaperW - PAD_X * 2}px`;
}

/** حجم الورقة الحالي — المعاينة بتستخدمه لحساب التقريب */
export function getPaperSize(): { w: number; h: number } {
  return { w: curPaperW, h: curPageH };
}

interface Unit {
  node: HTMLElement; // نسخة جاهزة للتحطيط
  live: HTMLElement | null; // العنصر الأصلي في المحرر (لموقع الفاصل)
  baseY: number; // بدايل للنصوص الحرة
  extraY: number; // إزاحة متراكمة من التقسيمات جوه نفس البلوك
  atomic: boolean; // مينفعش يتقسم (صور، جداول)
  breakBefore: boolean; // يبدأ صفحة جديدة (صفحات الملف المرفوع)
  kind: "block" | "list" | "img";
  shrinkFloor: number; // أقل نسبة من حجم الصورة مقبول التصغير — 0 = أي تصغير مسموح
}

export interface BuiltPages {
  pages: HTMLElement[]; // عناصر .pdf-page جاهزة للعرض/التصوير
  breaks: number[]; // مواقع الفواصل بإحداثيات الورقة (للخطوط في المحرر)
  total: number;
}

/* ============ المسرح المخفي اللي بنبني فيه الصفحات ============ */
let stage: HTMLElement | null = null;

function getStage(): HTMLElement {
  if (stage && stage.isConnected) return stage;
  stage = document.createElement("div");
  stage.id = "pdf-stage";
  stage.setAttribute("aria-hidden", "true");
  /* ✅ المسرح absolute في مستند حقيقي تحت المحتوى — مش fixed ولا بعيد تمامًا:
   * html2canvas بيحسب قص الصفحات بإحداثيات المستند، والعناصر الـfixed بتترندر
   * عند أصل الـviewport في النسخة — فكل صفحة بعد الأولى كانت بتتقص من مكان فاضي
   * (صفحات فاضية في ملف الـPDF العادي). الموضع بيتظبط في setPaperSize. */
  stage.style.cssText = `position:absolute;top:0;left:0;width:${curPaperW}px;pointer-events:none;z-index:-1;`;
  document.body.appendChild(stage);
  setStageTop();
  return stage;
}

/** بتحط المسرح تحت كل محتوى الصفحة — مكان حقيقي في المستند + خلف كل حاجة */
function setStageTop(): void {
  if (!stage || !stage.isConnected) return;
  const docH = Math.max(
    document.documentElement.scrollHeight,
    document.body ? document.body.scrollHeight : 0
  );
  stage.style.top = `${docH + 120}px`;
}

let measureBox: HTMLElement | null = null;

function getMeasureBox(): HTMLElement {
  const st = getStage();
  if (!measureBox || !measureBox.isConnected) {
    measureBox = document.createElement("div");
    // نفس كلاس .pdf-content عشان القياس يبقى بنفس الخط والحجم والمقاسات
    // بالظبط زي الصفحة الحقيقية — من غير كده القياس بيطلع أصغر من الواقع
    // والفاصل بياخد نص الكلام. ده كان سبب المشكلة الأساسي.
    measureBox.className = "pdf-measure pdf-content";
    measureBox.style.width = `${curPaperW - PAD_X * 2}px`;
    st.appendChild(measureBox);
  }
  return measureBox;
}

/* ============ قياسات ============ */

function blockHeight(el: HTMLElement): number {
  const mb = parseFloat(getComputedStyle(el).marginBottom) || 0;
  return el.offsetHeight + mb;
}

function measureUnit(node: HTMLElement): number {
  const mb = getMeasureBox();
  mb.replaceChildren(node);
  const h = blockHeight(node);
  mb.replaceChildren();
  return h;
}

/** صغّر صور البلوك عشان تدخل في المساحة المتاحة — يرجع true لو نفع.
 * minFloor: أقل نسبة من الارتفاع الأصلي مسموح ننزل لها (عشان الصورة تفضل مقروءة) */
function tryShrink(node: HTMLElement, targetH: number, minFloor = 0): boolean {
  if (targetH < 220) return false;
  const mb = getMeasureBox();
  mb.replaceChildren(node);
  const imgs = Array.from(node.querySelectorAll("img"));
  if (!imgs.length) {
    mb.replaceChildren();
    return false;
  }
  const naturalH = imgs.reduce(
    (m, im) => Math.max(m, im.getBoundingClientRect().height),
    0
  );
  if (!(naturalH > targetH)) {
    mb.replaceChildren();
    return false;
  }
  // ح floor: الصورة ما تنزلش تحت نسبة معينة من حجمها — عشان تفضل مقروءة
  const capped = minFloor > 0 ? Math.max(targetH, naturalH * minFloor) : targetH;
  imgs.forEach((im) => {
    im.style.maxHeight = `${Math.floor(capped)}px`;
    im.style.width = "auto";
    im.style.objectFit = "contain";
  });
  mb.replaceChildren();
  return true;
}

/* ============ تقسيم بلوك نصي عند ارتفاع معين ============ */

interface SplitPoint {
  container: Node;
  offset: number;
}

/**
 * كل النقاط اللي ينفع القسمة عندها — على حدود الكلمات بس (مش جوه الكلمة أبدًا)،
 * وحدود كاملة للمعادلات والصور. عدد النقاط أقل بكتير = أداء أسرع مع الملفات الكبيرة.
 */
function collectPoints(block: HTMLElement): SplitPoint[] {
  const pts: SplitPoint[] = [];
  const walker = document.createTreeWalker(
    block,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    {
      acceptNode(n) {
        if (n.nodeType === Node.TEXT_NODE) {
          const p = n.parentElement;
          if (!p || p.closest(".math-rendered")) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
        const el = n as HTMLElement;
        if (el === block) return NodeFilter.FILTER_SKIP;
        if (
          el.classList.contains("math-rendered") ||
          el.tagName === "IMG" ||
          el.tagName === "BR"
        ) {
          return NodeFilter.FILTER_ACCEPT;
        }
        return NodeFilter.FILTER_SKIP;
      },
    }
  );

  let cur: Node | null;
  while ((cur = walker.nextNode())) {
    if (cur.nodeType === Node.TEXT_NODE) {
      const t = cur as Text;
      const s = t.nodeValue ?? "";
      // نقاط على بداية كل كلمة (بعد المسافة) — القسمة ما بتقطعش كلمة
      for (let k = 1; k < s.length; k += 1) {
        const prev = s.charCodeAt(k - 1);
        const curr = s.charCodeAt(k);
        if (
          (prev === 32 || prev === 160) &&
          curr !== 32 &&
          curr !== 160
        ) {
          pts.push({ container: t, offset: k });
        }
      }
      // آخر النص دايمًا نقطة مسموحة (نهاية الكلمة)
      if (s.trim().length > 0) {
        pts.push({ container: t, offset: s.length });
      } else if (
        !pts.length ||
        pts[pts.length - 1]!.container !== t
      ) {
        pts.push({ container: t, offset: s.length });
      }
      // كلمة واحدة طويلة جدًا (لينك مثلًا) — نقاط احتياطية كل 10 حروف عشان ما يحصلش فراغ ضخم
      if (s.trim().length > 30 && !/\s/.test(s.trim())) {
        for (let k = 10; k < s.length; k += 10) {
          pts.push({ container: t, offset: k });
        }
      }
    } else {
      const el = cur as Element;
      const parent = el.parentNode;
      if (!parent) continue;
      const idx = Array.prototype.indexOf.call(parent.childNodes, el);
      pts.push({ container: parent, offset: idx + 1 });
    }
  }
  return pts;
}

/**
 * بيقصّ البلوك لجزئين عند أقرب حد سطر/كلمة فوق المساحة المتاحة.
 * بيرجع الجزء اللي هيفضل في الصفحة الحالية (left)، و node بتاع
 * الوحدة نفسها بيفضل فيها الباقي (right).
 */
function splitBlockAtHeight(
  block: HTMLElement,
  avail: number
): { left: HTMLElement } | null {
  const pts = collectPoints(block);
  if (pts.length === 0) return null;

  const blockTop = block.getBoundingClientRect().top;
  const rectCache = new Map<number, DOMRect>();
  const rectAt = (i: number): DOMRect | null => {
    const cached = rectCache.get(i);
    if (cached) return cached;
    const r = document.createRange();
    r.setStart(block, 0);
    const p = pts[i]!;
    try {
      r.setEnd(p.container, p.offset);
    } catch {
      return null;
    }
    const rect = r.getBoundingClientRect();
    if (rect.height === 0 && rect.top === 0 && rect.bottom === 0) return null;
    rectCache.set(i, rect);
    return rect;
  };
  const fits = (i: number): boolean => {
    const rect = rectAt(i);
    if (!rect) return false;
    return rect.bottom - blockTop <= avail + 0.5;
  };

  if (pts.length === 1) {
    return fits(0) ? null : null; // وحدة واحدة atomic — تتنقل كلها
  }
  if (fits(pts.length - 1)) return null; // القياس بالريدنج بيقول كله يدخل

  // بحث ثنائي عن أكبر بادئة تدخل
  let lo = 0;
  let hi = pts.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (fits(mid)) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best < 0) return null;

  // نحاول نرجع لحد كلمة (مسافة) على نفس السطر عشان م نقطع كلمة في النص
  const bestRect = rectAt(best);
  let cut = best;
  if (bestRect) {
    for (let j = best; j > Math.max(0, best - 300); j -= 1) {
      const rect = rectAt(j);
      if (!rect) continue;
      if (Math.abs(rect.bottom - bestRect.bottom) > 2) break; // طلعna لسطر قبله
      const p = pts[j]!;
      if (p.container.nodeType === Node.ELEMENT_NODE) {
        cut = j; // بعد معادلة/صورة = حد مثالي
        break;
      }
      const t = p.container as Text;
      const prevChar = (t.nodeValue ?? "").charCodeAt(p.offset - 1);
      if (prevChar === 32 || prevChar === 160 || Number.isNaN(prevChar)) {
        cut = j;
        break;
      }
    }
  }

  const r = document.createRange();
  r.setStart(block, 0);
  const cutPoint = pts[cut]!;
  try {
    r.setEnd(cutPoint.container, cutPoint.offset);
  } catch {
    return null;
  }
  let frag: DocumentFragment;
  try {
    frag = r.extractContents();
  } catch {
    return null;
  }
  if (!frag.firstChild) return null;

  const shell = block.cloneNode(false) as HTMLElement;
  shell.appendChild(frag);
  return { left: shell };
}

/** تقسيم قائمة عند حدود عناصرها */
function splitListAtHeight(
  list: HTMLElement,
  avail: number
): { right: HTMLElement | null } | null {
  const items = Array.from(list.children).filter(
    (c) => c.tagName === "LI"
  ) as HTMLElement[];
  if (!items.length) return null;
  const base = list.getBoundingClientRect().top;
  let keep = 0;
  for (const li of items) {
    const r = li.getBoundingClientRect();
    if (r.bottom - base <= avail + 0.5) keep += 1;
    else break;
  }
  if (keep <= 0 || keep >= items.length) return null;
  const right = list.cloneNode(false) as HTMLElement;
  for (let i = keep; i < items.length; i += 1) right.appendChild(items[i]!);
  if (list.tagName === "OL") right.setAttribute("start", String(keep + 1));
  return { right };
}

/** نقطة دخول موحدة للتقسيم — بترجع left جاهز والباقي جوه u.node */
function trySplit(
  u: Unit,
  avail: number
): { left: HTMLElement; right: HTMLElement | null } | null {
  const mb = getMeasureBox();
  mb.replaceChildren(u.node); // لازم يكون متحتطيط عشان القياس

  if (u.kind === "list") {
    const res = splitListAtHeight(u.node, avail);
    mb.replaceChildren();
    if (!res || !res.right) return null;
    return { left: u.node, right: res.right };
  }

  const splitRes = splitBlockAtHeight(u.node, avail);
  const right = u.node;
  mb.replaceChildren();
  if (!splitRes) return null;
  const shell = splitRes.left;
  const rightEmpty =
    !right.querySelector("img, .math-rendered") &&
    (right.textContent ?? "").trim() === "";
  if (rightEmpty) return { left: shell, right: null };
  return { left: shell, right };
}

/* ============ شريط العنوان والتاريخ (أول صفحة) — مربع شيك صغير مش واخد مساحة ============ */

function buildBand(title: string, now: Date): HTMLElement {
  const band = document.createElement("div");
  band.className = "doc-header";
  const t = (title || "").trim();
  band.innerHTML = [
    '<div class="dh-box">',
    t
      ? `<span class="dh-title-display" dir="auto">${escapeHtml(t)}</span><span class="dh-dot" aria-hidden="true"></span>`
      : "",
    `<span class="dh-date">${escapeHtml(formatDayName(now))}، ${escapeHtml(formatFullDate(now))}</span>`,
    '<span class="dh-dot" aria-hidden="true"></span>',
    `<span class="dh-time">${escapeHtml(formatClock(now))}</span>`,
    "</div>",
  ].join("");
  return band;
}

/* ============ تجهيز وحدات المحتوى من المحرر ============ */

function buildUnits(contentEl: HTMLElement): Unit[] {
  const units: Unit[] = [];
  const baseY = contentEl.offsetTop + PAD_TOP;

  const mk = (node: HTMLElement, live: HTMLElement | null, opts: Partial<Unit> = {}): Unit => ({
    node,
    live,
    baseY,
    extraY: 0,
    atomic: false,
    breakBefore: false,
    kind: "block",
    shrinkFloor: 0,
    ...opts,
  });

  const cloneOf = (el: HTMLElement): HTMLElement => {
    const c = el.cloneNode(true) as HTMLElement;
    c.removeAttribute("contenteditable");
    c.querySelectorAll("[contenteditable]").forEach((x) => x.removeAttribute("contenteditable"));
    // شيل شارة رقم الصفحة الشفافة اللي على صور الملف المرفوع —
    // المستخدم طلب «شيل الكلام الشفاف اللي في الصورة» — والملف النهائي فيه
    // رقم الصفحة مكتوب في الفوتر تحت أصلاً فالشارة حاجة زايدة على الصورة
    c.querySelectorAll(".pdf-num").forEach((x) => x.remove());
    // فواصل شرايح وضع العرض أداة تحرير بس — ممنوع تظهر في PDF أو أي تنزيل
    // (طلب المستخدم: «تختفي تماماً عند الطباعة أو التحميل كـ PDF»)
    c.querySelectorAll("hr.slide-break").forEach((x) => x.remove());
    return c;
  };

  // نسخة التصدير من أغلفة صور الـ PDF: ملاحظات الكتابة بتتفضل مكانها على الصورة،
  // بس من غير زرار المسح ولا الكلام الإرشادي بتاع الملاحظات الفاضية
  const clonePdfShell = (el: HTMLElement): HTMLElement => {
    const c = cloneOf(el);
    // الملاحظة الفاضية بتتشال مع زرار المسح اللي بعدها، وكل الزرارات المتبقية بتتنشف
    c.querySelectorAll<HTMLElement>(".pdf-annot").forEach((a) => {
      a.classList.remove("is-empty");
      a.removeAttribute("data-ph");
      if (isEmptyish(a)) {
        const nx = a.nextElementSibling;
        if (nx && nx.classList.contains("pdf-annot-x")) nx.remove();
        a.remove();
      }
    });
    c.querySelectorAll(".pdf-annot-x").forEach((x) => x.remove());
    return c;
  };

  const isEmptyish = (el: HTMLElement): boolean =>
    !el.querySelector("img, .math-rendered") && (el.textContent ?? "").trim() === "";

  /* ---------- تجميع التدفق المكتوب على طول — أهم إصلاح لشكل الصفحات ----------
   * الكتابة المباشرة بتحط النصوص والمعادلات المحوّلة كعناصر متجاورة على طول
   * في المحرر (نص، معادلة، نص...) — ودي شكل فقرة واحدة سليمة عند المستخدم.
   * القديم كان بيحط كل قطعة في div لوحدها فالمعادلة كانت بتنزل لوحدها في
   * وسط الصفحة والكلام بيتقطع حواليها — لغبطة مشهورة في الـPDF والـPowerPoint.
   * بنجمع التدفق المتصل في أسطر (نقسم عند الـBR) والمعادلة بتفضل جوه السطر
   * زي ما بتظهر في المحرر بالمللي */
  const isInlineFlowEl = (el: HTMLElement): boolean => {
    if (el.tagName === "BR") return true;
    if (el.tagName === "IMG") return false;
    if (/^(P|DIV|H[1-6]|UL|OL|LI|TABLE|THEAD|TBODY|TFOOT|TR|TD|TH|BLOCKQUOTE|PRE|SECTION|ARTICLE|FIGURE|FIGCAPTION)$/.test(el.tagName)) return false;
    if (
      el.classList.contains("pdf-block") ||
      el.classList.contains("img-row") ||
      el.classList.contains("img-block")
    ) {
      return false;
    }
    return true;
  };
  let flowLine: HTMLElement | null = null;
  const flushFlowLine = () => {
    if (!flowLine) return;
    /* سطر فيه نص حقيقي أو معادلة أو صورة — بنضيفه. السطر الفاضي (BR لوحده)
     * بيتشال زي القديم بالظبط */
    if (!isEmptyish(flowLine)) units.push(mk(flowLine, null));
    flowLine = null;
  };

  for (const child of Array.from(contentEl.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const t = (child as Text).nodeValue ?? "";
      if (!t.trim()) continue;
      if (!flowLine) flowLine = document.createElement("div");
      flowLine.appendChild(document.createTextNode(t));
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as HTMLElement;

    if (isInlineFlowEl(el)) {
      if (el.tagName === "BR") {
        /* نهاية سطر مكتوب — بنقفل السطر ونبدأ واحد جديد عشان التقسيم
         * يبقى بين الأسطر مش يقطع فقرة عملاقة واحدة */
        flushFlowLine();
        continue;
      }
      if (!flowLine) flowLine = document.createElement("div");
      flowLine.appendChild(cloneOf(el));
      continue;
    }
    flushFlowLine();

    // بلوك صفحات الـ PDF المرفوع: صورة (أو صورتين) — وملاحظات الكتابة
    // بتفضل جوه كل صورة في نفس مكانها بالظبط (بدل المربع اللي كان تحت)
    if (el.classList.contains("pdf-block")) {
      const row = el.querySelector<HTMLElement>(".pdf-row");
      const wrap = el.querySelector<HTMLElement>(".pdf-img-wrap");
      // مربع الكتابة القديم المباشر (مستندات زمان قبل التحول للملاحظات على الصورة)
      const note = el.querySelector<HTMLElement>(":scope > .pdf-note");
      if (row)
        units.push(mk(clonePdfShell(row), row, { atomic: true, breakBefore: true, kind: "img" }));
      else if (wrap)
        units.push(mk(clonePdfShell(wrap), wrap, { atomic: true, breakBefore: true, kind: "img" }));
      if (note && !isEmptyish(note)) {
        const n = cloneOf(note);
        n.removeAttribute("data-ph");
        units.push(mk(n, note));
      }
      // ✅ درع أمان: أي فقرة كتابة طایعة **جوه** بلوك الصورة نفسه (لصق قديم
      // أو سحب في إيد المتصفح) — بدون السطر ده كان بترمي خالص من الملف
      // النهائي والمستخدم يلاقي كلامه اللي تحت الصورة مش موجود في الـPDF.
      for (const child of Array.from(el.children) as HTMLElement[]) {
        if (child.tagName === "P" && !isEmptyish(child)) {
          units.push(mk(cloneOf(child), child));
        }
      }
      continue;
    }

    if (isEmptyish(el)) continue;
    if (el.tagName === "UL" || el.tagName === "OL") {
      units.push(mk(cloneOf(el), el, { kind: "list" }));
    } else if (el.tagName === "TABLE") {
      units.push(mk(cloneOf(el), el, { atomic: true }));
    } else if (el.classList.contains("img-row") || el.classList.contains("img-block")) {
      // صفوف/بلوكات الصور — بتتنقل كلها مرة واحدة عشان الشكل ميتلخبطش،
      // وبتتصغر لو مكانش فيه مساحة كفاية (kind: img) عشان الكلام اللي تحت الصورة
      // يفضل جنبها في نفس الصفحة بدل ما ينزل صفحة كاملة — بس من غير تصغير مبالغ فيه
      // (أقل نص حجمها) عشان الصورة تفضل واضحة ومقروءة
      units.push(mk(cloneOf(el), el, { atomic: true, kind: "img", shrinkFloor: 0.55 }));
    } else {
      units.push(mk(cloneOf(el), el));
    }
  }
  flushFlowLine();
  return units;
}

/* ============ التنضيف النهائي: مفيش كلام مقطوع ومفيش فراغات ============ */

/**
 * بتشتغل على الصفحات الجاهزة بعد التقسيم:
 * 1) لو في بلوك بيدخل في فراغ آخر الصفحة الحالية — بيتسحب من أول الصفحة اللي بعدها.
 * 2) لو في كلام زايد عن الصفحة (هيتقص بالـ overflow:hidden) — آخر بلوك بينتقل للصفحة اللي بعدها.
 * 3) الصفحات اللي بتفضى بيتشال.
 * بلوكات صفحات الملف المرفوع (pdf-row / pdf-img-wrap) مقفولة مكانها — فاصلها مقصود.
 */
export function clampPages(pages: HTMLElement[], breaks: number[]): void {
  const isLocked = (el: Element) =>
    el.matches(".pdf-row, .pdf-img-wrap, table, .img-row");

  // 1) منع الفراغات: اسحب أول بلوك من الصفحة الجاية لو بيدخل في الفراغ
  for (let i = 0; i < pages.length - 1; i += 1) {
    const content = pages[i]!.querySelector<HTMLElement>(".pdf-content");
    const nextContent = pages[i + 1]!.querySelector<HTMLElement>(".pdf-content");
    if (!content || !nextContent) continue;
    let g = 0;
    while (g < 60) {
      g += 1;
      const first = nextContent.firstElementChild as HTMLElement | null;
      if (!first || isLocked(first)) break;
      content.appendChild(first);
      if (content.scrollHeight > content.clientHeight + MEASURE_EPS) {
        // مش بيدخل بالكامل — رجّعه وحط الفاصل.
        // مفيش أي تسامح حقيقي هنا: أي زيادة فوق ارتفاع الصندوق بتتقص من
        // الملف (overflow:hidden) فبلوك ناقص = كلام المستخدم بيضيع من الـPDF.
        nextContent.insertBefore(first, nextContent.firstChild);
        break;
      }
    }
  }

  // 2) مفيش كلام مقطوع: أي زيادة حقيقية — آخر بلوك بينتقل للصفحة اللي بعدها
  for (let i = 0; i < pages.length; i += 1) {
    const content = pages[i]!.querySelector<HTMLElement>(".pdf-content");
    if (!content) continue;
    let g = 0;
    while (
      content.scrollHeight > content.clientHeight + MEASURE_EPS &&
      g < 60
    ) {
      g += 1;
      if (content.children.length <= 1) break; // بلوك واحد لوحده — نادر جدًا
      const last = content.lastElementChild as HTMLElement;
      let nextContent =
        pages[i + 1]?.querySelector<HTMLElement>(".pdf-content") ?? null;
      if (!nextContent) {
        const page = document.createElement("div");
        page.className = "pdf-page";
        const inner = document.createElement("div");
        inner.className = "pdf-page-inner";
        nextContent = document.createElement("div");
        nextContent.className = "pdf-content";
        inner.appendChild(nextContent);
        page.appendChild(inner);
        pages[i]!.parentNode?.insertBefore(page, pages[i]!.nextSibling);
        pages.splice(i + 1, 0, page);
        breaks.splice(i, 0, breaks[i] ?? 0);
      }
      nextContent.insertBefore(last, nextContent.firstChild);
    }
  }

  // 3) شيل الصفحات اللي بقت فاضية
  for (let i = pages.length - 1; i >= 1; i -= 1) {
    const c = pages[i]!.querySelector<HTMLElement>(".pdf-content");
    if (c && c.children.length === 0) {
      pages[i]!.remove();
      pages.splice(i, 1);
      if (i - 1 < breaks.length) breaks.splice(i - 1, 1);
    }
  }
}

/* ============ المحرك الرئيسي ============ */

interface Cur {
  content: HTMLElement;
  avail: number;
  used: number;
}

export function buildPdfPages(opts: {
  contentEl: HTMLElement;
  title: string;
  now: Date;
  /** عرض الورقة الحالي في المحرر — التقسيم بيتقاس على نفس العرض بالظبط */
  paperW?: number;
  /** إظهار مربع العنوان والتاريخ في أول صفحة؟ — خيار المستخدم:
   * لما بيبقى false المربع بيختفي من الملف خالص وأول صفحة بتاخد مساحته */
  showHeader?: boolean;
}): BuiltPages {
  const { contentEl, title, now } = opts;
  const withHeader = opts.showHeader !== false;
  // اتجاه الفقرات التلقائي قبل التقسيم — عشان المعاينة وصفحات الـ PDF
  // تطلع بالأقواس والنقط مظبوطة زي المحرر بالظبط (النسخ بياخد dir معاه)
  applyAutoDir(contentEl);
  if (opts.paperW) setPaperSize(opts.paperW);
  const st = getStage();
  st.replaceChildren();
  getMeasureBox().replaceChildren();

  const pages: HTMLElement[] = [];
  const breaks: number[] = [];

  const newPage = (): Cur => {
    const page = document.createElement("div");
    page.className = "pdf-page";
    if (pages.length === 0 && withHeader) page.appendChild(buildBand(title, now));
    const inner = document.createElement("div");
    inner.className = "pdf-page-inner";
    const content = document.createElement("div");
    content.className = "pdf-content";
    inner.appendChild(content);
    page.appendChild(inner);
    /* سطر التوقيع الشيك فوق في كل صفحة (طلب المستخدم: التوقيع فوق مش تحت) —
     * في البادنج العلوي المحجوز، والصفحة اللي فيها الترويسة بيترسم تحتها
     * عشان ما يندهسش معاها — عمرك ما هيغطي على الكلام */
    if (isExportSignatureEnabled()) {
      const sig = buildSignatureEl("page");
      if (pages.length === 0 && withHeader)
        sig.classList.add("pdf-signature-under-band");
      page.appendChild(sig);
    }
    st.appendChild(page);
    pages.push(page);
    const avail = Math.max(140, content.clientHeight - SAFETY);
    return { content, avail, used: 0 };
  };

  const placeInto = (el: HTMLElement, target: Cur): number => {
    target.content.appendChild(el);
    const h = blockHeight(el);
    target.used += h;
    return h;
  };

  const queue = buildUnits(contentEl);
  let cur: Cur | null = null;
  let guard = 0;

  while (queue.length > 0 && guard < 20000) {
    guard += 1;
    const u = queue.shift()!;

    // لو البلوك فاضي بعد التقسيم — استبعده
    if (
      !u.node.querySelector("img, .math-rendered") &&
      (u.node.textContent ?? "").trim() === ""
    ) {
      continue;
    }

    if (!cur) {
      cur = newPage();
      if (pages.length > 1) {
        breaks.push(u.live ? u.live.offsetTop + u.extraY : u.baseY + u.extraY);
      }
    }

    if (u.breakBefore && cur.used > 0) {
      cur = null;
      queue.unshift(u);
      continue;
    }

    let h = measureUnit(u.node);
    let avail = cur.avail - cur.used;

    if (h <= avail) {
      cur.used += placeInto(u.node, cur);
      continue;
    }

    if (cur.used === 0) {
      // الصفحة فاضية
      if (u.kind === "img" && tryShrink(u.node, avail - 8, u.shrinkFloor)) {
        h = measureUnit(u.node);
        avail = cur.avail - cur.used;
        if (h <= avail) {
          cur.used += placeInto(u.node, cur);
          continue;
        }
      }
      if (u.atomic || u.kind === "img") {
        // لوحدها في الصفحة — نحطها زي ما هي
        cur.used += placeInto(u.node, cur);
        continue;
      }
      const res = trySplit(u, avail);
      if (!res) {
        cur.used += placeInto(u.node, cur);
        continue;
      }
      const leftH = placeInto(res.left, cur);
      if (res.right) {
        queue.unshift({ ...u, node: res.right, extraY: u.extraY + leftH });
      }
      continue;
    }

    // الصفحة فيها حاجة — نحاول نصغّر الصورة الأول عشان تملأ الفراغ (ممنوع الفراغات الكبيرة)
    if (u.atomic || u.kind === "img") {
      if (u.kind === "img" && !u.breakBefore && avail >= 260 && tryShrink(u.node, avail - 4, u.shrinkFloor)) {
        h = measureUnit(u.node);
        avail = cur.avail - cur.used;
        if (h <= avail) {
          cur.used += placeInto(u.node, cur);
          continue;
        }
      }
      cur = null;
      queue.unshift(u);
      continue;
    }
    const res = trySplit(u, avail);
    if (!res) {
      cur = null;
      queue.unshift(u);
      continue;
    }
    const leftH = placeInto(res.left, cur);
    if (res.right) {
      queue.unshift({ ...u, node: res.right, extraY: u.extraY + leftH });
    }
  }

  // التنضيف النهائي: مفيش كلام مقطوع على الفواصل ومفيش فراغات كبيرة
  clampPages(pages, breaks);

  // شيل آخر صفحة لو فضيت
  while (pages.length > 1) {
    const last = pages[pages.length - 1]!;
    const c = last.querySelector(".pdf-content");
    if (c && c.childNodes.length === 0) {
      last.remove();
      pages.pop();
      breaks.pop();
    } else break;
  }

  // لو المستند فاضي خالص — صفحة واحدة فاضية (زي ورقة A4 فاضية) مش صفر صفحات
  if (pages.length === 0) {
    const page = document.createElement("div");
    page.className = "pdf-page";
    if (withHeader) page.appendChild(buildBand(title, now));
    const inner = document.createElement("div");
    inner.className = "pdf-page-inner";
    inner.appendChild(Object.assign(document.createElement("div"), { className: "pdf-content" }));
    page.appendChild(inner);
    st.appendChild(page);
    pages.push(page);
  }

  /* ❌ فوتر «صفحة X من Y» اتشال خالص من الملف النهائي — المستخدم طلب
   * صراحةً «شيل الشريط اللي فيه الصفحة والأرقام» — الملف بيطلع نضيف
   * من غير أي أرقام صفحات ولا شرايط تحت */

  /* ✅ صور «الزقّة للحافة» (float + هامش سالب) — جوه صفحات الـPDF مكانهاش:
   * .pdf-content flex column والفليكس بيتجاهل الـfloat أصلًا، والهامش السالب
   * بتاع اللزق في حافة الورقة هيتقص بـ overflow:hidden فالصورة هتبان مقطوعة.
   * فبنرجّع أي عنصر متلفّ أو لازق لهامش سالب لشكله العادي عند حافة المحتوى —
   * نفس شكل المحاذاة المعتاد، الصفحة تطلع سليمة 100% من غير أي قص.
   * (اللفّ والزقّة بيشتغلوا زي ما هم في المحرر وفي الـPDF المتواصل) */
  for (const p of pages) {
    const c = p.querySelector<HTMLElement>(".pdf-content");
    if (!c) continue;
    for (const el of Array.from(
      c.querySelectorAll<HTMLElement>(
        '[style*="float"], [style*="margin-left"], [style*="margin-right"]'
      )
    )) {
      const fl = el.style.float;
      if (fl && fl !== "none") {
        el.style.float = "";
        el.style.marginLeft = "";
        el.style.marginRight = "";
        /* بنحافظ على جهة المحاذاة اللي المستخدم اختارها: صورة الشمال تفضل
         * على الشمال وصورة اليمين تفضل على اليمين — عند حافة المحتوى */
        const im = el.tagName === "IMG" ? el : el.querySelector("img");
        if (im) {
          if (fl === "left") {
            im.style.marginLeft = "0px";
            im.style.marginRight = "auto";
          } else if (fl === "right") {
            im.style.marginRight = "0px";
            im.style.marginLeft = "auto";
          }
        }
      }
      if ((parseFloat(el.style.marginLeft) || 0) < 0) el.style.marginLeft = "0px";
      if ((parseFloat(el.style.marginRight) || 0) < 0) el.style.marginRight = "0px";
    }
  }

  const total = pages.length;

  return { pages, breaks, total };
}

/* ============ تصوير الصفحات وتنزيل الـ PDF ============ */

/**
 * فحص جودة الصفحات: بيرجع عدد الصفحات اللي فيها محتوى مغطّي/مقطوع
 * وعدد الصفحات اللي فيها فراغ كبير تحت — زرار "التظبيط" بيستخدمه.
 */
export function auditPages(pages: HTMLElement[]): {
  covered: number;
  gappy: number;
} {
  let covered = 0;
  let gappy = 0;
  for (let i = 0; i < pages.length; i += 1) {
    const p = pages[i]!;
    const c = p.querySelector<HTMLElement>(".pdf-content");
    if (!c) continue;
    if (c.scrollHeight > c.clientHeight + 3) {
      covered += 1; // في كلام بيتقطل عند الفاصل
      continue;
    }
    // آخر صفحة طبيعي المحتوى ينتهي فيها في أي مكان — الفراغ بتاعها مش عيب
    if (i === pages.length - 1) continue;
    const kids = Array.from(c.children) as HTMLElement[];
    const last = kids[kids.length - 1];
    if (!last) {
      gappy += 1;
      continue;
    }
    // البلوكات المقصود إنها لوحدها (صفحات ملف مرفوع / جداول) — فراغها مقصود ومش عيب
    if (last.querySelector(".pdf-row, .pdf-img-wrap, table")) continue;
    // الصفحة اللي بعدها بتبدأ بورقة ملف مرفوع (فاصل إجباري) — الفراغ ده زي الطباعة الطبيعية ومش عيب
    const nextContent = pages[i + 1]?.querySelector<HTMLElement>(".pdf-content");
    const nextFirst = nextContent?.firstElementChild;
    if (
      nextFirst &&
      (nextFirst.matches(".pdf-row, .pdf-img-wrap") ||
        nextFirst.querySelector(".pdf-row, .pdf-img-wrap"))
    )
      continue;
    const cr = c.getBoundingClientRect();
    const lr = last.getBoundingClientRect();
    if (cr.bottom - lr.bottom > 340) gappy += 1;
  }
  return { covered, gappy };
}

/* ============ تحويل الصور لكانفاس جاهز — الحل الجذري لضياع الصور في الـ PDF ============ */

/** فلتر الشحذ (unsharp) — kernel ناعم بيزود حدة الحروف والخطوط جوه الصور
 * من غير ما يبوظ شكلها. بيتعرّف مرة واحدة ويترجع رابطه (أو null لو مش مدعم) */
let sharpenFilterUrl: string | null | undefined;
function getSharpenFilter(): string | null {
  if (sharpenFilterUrl !== undefined) return sharpenFilterUrl;
  sharpenFilterUrl = null;
  try {
    if (typeof document === "undefined") return null;
    const existing = document.getElementById("pdf-img-sharpen-defs");
    if (existing) {
      sharpenFilterUrl = "url(#pdf-img-sharpen)";
      return sharpenFilterUrl;
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = "pdf-img-sharpen-defs";
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.style.position = "absolute";
    const filter = document.createElementNS("http://www.w3.org/2000/svg", "filter");
    filter.id = "pdf-img-sharpen";
    filter.setAttribute("x", "0");
    filter.setAttribute("y", "0");
    filter.setAttribute("width", "100%");
    filter.setAttribute("height", "100%");
    const conv = document.createElementNS("http://www.w3.org/2000/svg", "feConvolveMatrix");
    conv.setAttribute("order", "3 3");
    conv.setAttribute("preserveAlpha", "true");
    conv.setAttribute("kernelMatrix", "0 -0.4 0 -0.4 2.6 -0.4 0 -0.4 0");
    filter.appendChild(conv);
    svg.appendChild(filter);
    document.body.appendChild(svg);
    sharpenFilterUrl = "url(#pdf-img-sharpen)";
  } catch {
    sharpenFilterUrl = null;
  }
  return sharpenFilterUrl;
}

/**
 * بيرسم كل <img> جوه الصفحة على <canvas> بنفس مقاسها بالظبط ويستبدلها بيه.
 * ليه؟ لأن html2canvas بيحمل الصور بنفسه جوه iframe مستنسخ وبيحط
 * crossOrigin="anonymous" على كل صورة base64 — وده بيفشل في متصفحات
 * (سفاري/ويب كيت) أو مع الصور التقيلة، فالصورة بتطلع فاضية في الـ PDF
 * رغم إنها شغالة في البرنامج والمعاينة.
 * الـ canvas بيتلصق مباشرة من غير أي تحميل صور — فمفيش حاجة تضيع تاني
 * في أي متصفح. وبرضه بنحاكي object-fit: contain بإيدنا.
 * ✅ جودة أعلى + تحسين شكل: بنرسم بدقة أكتر (الصور الصغيرة بتتكبر لحد
 * ~2800px على ضلعها الأطول) بتنعيم عالي الجودة، وفلتر شحذ وتباين وتشبع
 * خفيف — حتى الصور الضعيفة أصلًا بتطلع واضحة وحدة في الملف (طلب المستخدم:
 * «جودة الصور تكون واضحة اوي حتي لو في الأساس مش حلوه»).
 *
 * بيرجع قائمة (صورة أصلية، كانفاس) عشان نرجّع كل حاجة زيما كانت بعد التصوير.
 */
async function rasterizeImagesInPage(
  page: HTMLElement | HTMLImageElement[],
  maxLongSide = 2800
): Promise<[HTMLImageElement, HTMLCanvasElement][]> {
  /* ✅ بيشتغل مع صفحة كاملة أو ليستة صور محددة — ده أساس "الرسم الكسول"
   * في التنزيل المتواصل: كل صورة بتترسم كانفاس لحظة شريحتها بس وبتترجع
   * فورًا، فالذاكرة تفضل خفيفة مهما كان عدد الصور (كانت سبب انهيار
   * المتصفح مع ملفات متواصل الكبيرة) */
  const imgs = Array.isArray(page) ? page : Array.from(page.querySelectorAll("img"));
  const swaps: [HTMLImageElement, HTMLCanvasElement][] = [];

  for (const im of imgs) {
    try {
      // درع أول: أي صورة مش dataURL (رابط خارجي/blob) بتتحول dataURL ملك للبرنامج
      // قبل أي حاجة — فالالتقاط مش بيتعتمد على تحميل خارجي في أي مرحلة
      if (im.src && !im.src.startsWith("data:")) {
        const d = await fetchToDataUrl(im.src);
        if (d) im.src = d;
      }
      await waitImgReady(im, 10000);
      const nw = im.naturalWidth;
      const nh = im.naturalHeight;
      if (!nw || !nh) continue; // صورة بايظة أصلاً — نسيبها زي ما هي

      const rect = im.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w < 2 || h < 2) continue;

      // ✅ دقة أعلى للصور: الصور الصغيرة والمتوسطة بتتكبر لحد maxLongSide
      // على الجناب الأطول (بسقف مساحة كانفاس آمن) — كل بكسل إضافي = حدة أعلى
      // في الملف النهائي حتى للصور الضعيفة أصلًا
      const longSide = Math.max(w, h);
      let scaleF = 2.2;
      if (longSide < 1400) scaleF = Math.min(3.4, maxLongSide / Math.max(1, longSide));
      const MAX_CANVAS_PX = 12_000_000;
      scaleF = Math.max(
        1,
        Math.min(scaleF, Math.sqrt(MAX_CANVAS_PX / Math.max(1, w * h)))
      );
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(w * scaleF));
      cv.height = Math.max(1, Math.round(h * scaleF));
      const ctx = cv.getContext("2d");
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, cv.width, cv.height);

      // ✅ تحسين شكل الصورة: شحذ خفيف (unsharp) + تباين وتشبع بسيط —
      // الحروف والخطوط جوه الصور بتطلع أوضح، والصور الباهتة بتقرب للأصل
      const sharp = getSharpenFilter();
      const enhance = sharp
        ? `${sharp} contrast(104%) saturate(106%)`
        : "contrast(104%) saturate(106%)";
      try {
        ctx.filter = enhance;
      } catch {
        /* متصفح مش مدعم الفلاتر — بنرسم من غير تحسين */
      }

      // محاكاة object-fit: contain بإيدنا (html2canvas مش بيدعمه صح)
      const st = window.getComputedStyle(im);
      if ((st.objectFit || "fill") === "contain") {
        const srcRatio = nw / nh;
        const dstRatio = cv.width / cv.height;
        let dw = cv.width;
        let dh = cv.height;
        if (srcRatio > dstRatio) dh = Math.round(cv.width / srcRatio);
        else dw = Math.round(cv.height * srcRatio);
        ctx.drawImage(im, Math.round((cv.width - dw) / 2), Math.round((cv.height - dh) / 2), dw, dh);
      } else {
        ctx.drawImage(im, 0, 0, cv.width, cv.height);
      }
      try {
        ctx.filter = "none";
      } catch {
        /* ignore */
      }

      // نقل الشكل بتاع الصورة للكانفاس — لأن selectors الـ CSS بيتماشوا مع img بس
      cv.style.display = "block";
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      cv.style.maxWidth = "none";
      cv.style.maxHeight = "none";
      const m = window.getComputedStyle(im);
      cv.style.marginTop = m.marginTop;
      cv.style.marginRight = m.marginRight;
      cv.style.marginBottom = m.marginBottom;
      cv.style.marginLeft = m.marginLeft;
      if (m.borderRadius && m.borderRadius !== "0px") cv.style.borderRadius = m.borderRadius;
      if (m.boxShadow && m.boxShadow !== "none") cv.style.boxShadow = m.boxShadow;
      cv.style.flexShrink = "0";

      im.replaceWith(cv);
      swaps.push([im, cv]);
    } catch {
      /* أي صورة تفشل نسيبها زي ما هي — html2canvas يجرب يحملها بالطريقة القديمة */
    }
  }
  return swaps;
}

/** رجّع الصور الأصلية مكانها بعد التصوير (مهم لو الصفحات معروضة في المعاينة) */
function restoreImages(swaps: [HTMLImageElement, HTMLCanvasElement][]): void {
  for (const [im, cv] of swaps) {
    try {
      if (cv.isConnected) cv.replaceWith(im);
    } catch {
      /* ignore */
    }
  }
}

/** ✅ تحويل كل معادلة KaTeX في الصفحة لصورة PNG قبل التصوير —
 * المعادلات جوه نسخة html2canvas بتطلع فاضية (الفراغ اللي كان بيطلع مكانها
 * في الـPDF والـPowerPoint — «الكلام بيتلغط وفيه حفر»): خطوط KaTeX وحسابات
 * الأسس الداخلية (spans بـ position:absolute) ما بتترندرش صح في النسخة.
 * المعادلة بتتصور لوحدها (نفس طريقة تصدير Word المثبتة) وبتتبدل بـimg
 * بنفس المقاس والمحاذاة — فالمعادلة بتطلع في الملف المنزل زي المحرر بالمللي. */
async function rasterizeMathInPage(
  page: HTMLElement,
  html2canvas: (el: HTMLElement, opts?: object) => Promise<HTMLCanvasElement>
): Promise<void> {
  const els = Array.from(
    page.querySelectorAll<HTMLElement>(".math-rendered")
  );
  for (const el of els) {
    try {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const scale = Math.min(4, Math.max(2, 900 / Math.max(8, r.width)));
      const cv = await html2canvas(el, {
        scale,
        backgroundColor: null as unknown as string,
        logging: false,
        useCORS: true,
      });
      if (!cv.width || !cv.height) continue;
      const st = window.getComputedStyle(el);
      const img = document.createElement("img");
      img.src = cv.toDataURL("image/png");
      img.alt = "معادلة";
      img.style.cssText = `display:inline-block;width:${Math.max(1, Math.round(r.width))}px;height:${Math.max(1, Math.round(r.height))}px;vertical-align:${st.verticalAlign === "baseline" ? "baseline" : st.verticalAlign};margin:0;border:0;padding:0;max-width:none;`;
      el.replaceWith(img);
    } catch (err) {
      /* أي معادلة تفشل نسيبها زي ما هي — بس بنسجل السبب عشان نعرف نصلحه */
      console.error(
        "[math-raster] failed on equation:",
        (el.getAttribute("data-latex") ?? "").slice(0, 30),
        err instanceof Error ? `${err.name}: ${err.message.slice(0, 90)}` : err
      );
    }
  }
}

/* ============ ✅ إصلاح «الكلام دخل في بعضه» في الملفات المنزّلة ============
 * السبب الحقيقي (مثبت بالاختبار): html2canvas بيرسم جوه iframe منسوخة، والخطوط
 * (Cairo/Amiri) بتتحمل فيها من لينك جوجل فونتس من أول ونيو — و document.fonts.ready
 * بتخلّص فورًا قبل ما التحميل يبدأ أصلًا (مفيش خط "بتحمل حاليًا" لحظتها)،
 * فالرسم بيبدأ بخط بديل بايظ: الحروف العربية بتطلع مضغوطة وداخلة في بعضها في
 * ملف الـPDF رغم إنها سليمة في البرنامج والمعاينة — والعارض بيتغير من تشغيل
 * للتاني (سباق): مرة مظبوطة ومرة مخربشة.
 * الحل الجذري: ننقل الخطوط اللي اتحملت خلاص في البرنامج نفسه لنسخة الـiframe
 * بإيدنا (FontFace جاهز = صفر تحميل وصفر شبكة)، ونشيل لينكات جوجل من النسخة
 * عشان ما يبقى فيه غير الخطوط الجاهزة، ونستنى الجاهزية الحقيقية قبل الرسم. */

/** بتتأكد إن خطوط التصدير متلادة فعلًا في البرنامج نفسه قبل أي تصوير.
 * ✅ وكمان بنحمّل أي خطوط خاصة مستخدمة جوه المحتوى (من اللصق أو «الخط المنسق»)
 * عشان الملف يطلع بنفس الخطوط اللي المستخدم شايفها في المحرر بالظبط */
async function ensureExportFonts(
  roots?: (HTMLElement | null | undefined)[] | HTMLElement | null
): Promise<void> {
  try {
    await document.fonts.ready;
    const specs = [
      "400 16px Cairo",
      "500 16px Cairo",
      "600 16px Cairo",
      "700 16px Cairo",
      "800 16px Cairo",
      "900 16px Cairo",
      "400 16px Amiri",
      "700 16px Amiri",
    ];
    // بنجمع الخطوط المستخدمة فعلًا في المحتوى (inline + data-orig-ff)
    const list = Array.isArray(roots) ? roots : [roots];
    const used = new Set<string>();
    for (const root of list) {
      if (!root) continue;
      const scan = (el: HTMLElement | null): void => {
        if (!el) return;
        const ff = el.style?.fontFamily || el.getAttribute?.("data-orig-ff") || "";
        if (ff) used.add(ff);
      };
      scan(root);
      root.querySelectorAll<HTMLElement>("*").forEach(scan);
    }
    const firstFamilyOf = (ff: string): string => {
      const first = (ff || "").split(",")[0]?.trim() ?? "";
      return first ? (/^[a-zA-Z0-9 _-]+$/.test(first) ? `'${first}'` : first) : "";
    };
    for (const ff of used) {
      const fam = firstFamilyOf(ff);
      if (!fam) continue;
      specs.push(`400 16px ${fam}`);
      specs.push(`700 16px ${fam}`);
    }
    await Promise.allSettled(specs.map((s) => document.fonts.load(s, "تجربة ABC 123")));
    await document.fonts.ready;
  } catch {
    /* أي مشكلة — نكمل بالخطوط الموجودة */
  }
}

/** بتنقل الخطوط الجاهزة من البرنامج لنسخة الـiframe.
 * ✅ مش بيمسح لينكات جوجل هنا خالص — المسح بقى بعد التأكد الفعلي إن الخطوط
 * انتقلت وشغالة (كان بيتمسح الأول ولو نقل الخطوط فشل في متصفح معين
 * النسخة تطلع من غير خط نهائي والنص العربي يبوظ في الملف المنزل) */
function transferLoadedFontsTo(doc: Document): void {
  try {
    const faces: FontFace[] = [];
    document.fonts.forEach((f) => faces.push(f));
    for (const f of faces) {
      if (f.status === "loaded") {
        try {
          doc.fonts.add(f);
        } catch {
          /* لو النسخة رفضت — الخط هيتحمل عادي من لينك جوجل الباقي */
        }
      }
    }
  } catch {
    /* ignore */
  }
}

/** انتظار جاهزية خطوط النسخة الحقيقية — بفحص فعلي مش مجرد انتظار:
 * document.fonts.ready كانت بتخلص فورًا قبل تحميل الخطوط يبدأ أصلًا
 * (مفيش خط «بتحمل حاليًا» لحظتها) فالرسم كان بيبدأ بخط بديل بايظ.
 * دلوقتي بنفحص fonts.check لحد ما الخطوط تبقى جاهزة فعلًا (سقف 6 ثواني) */
async function waitCloneFonts(doc: Document): Promise<void> {
  try {
    await Promise.allSettled([
      doc.fonts.load("400 16px Cairo", "تجربة ABC 123"),
      doc.fonts.load("700 16px Cairo", "تجربة ABC 123"),
      doc.fonts.load("800 16px Cairo", "تجربة ABC 123"),
      doc.fonts.load("400 16px Amiri", "تجربة ABC 123"),
      doc.fonts.load("700 16px Amiri", "تجربة ABC 123"),
    ]);
    await doc.fonts.ready;
    // فحص حقيقي متكرر — لو أي خط أساسي لسه مش جاهز نستنى ونجرب تاني
    const fontsReady = (): boolean => {
      try {
        return (
          doc.fonts.check("16px Cairo", "تجربة") &&
          doc.fonts.check("700 16px Cairo", "تجربة") &&
          doc.fonts.check("16px Amiri", "تجربة")
        );
      } catch {
        return true; // المتصفح مش مدعم fonts.check — نعتمد على ready
      }
    };
    for (let i = 0; i < 30 && !fontsReady(); i += 1) {
      await sleepMs(200);
      await doc.fonts.ready;
    }
    /* ✅ إصلاح «التنزيل بيقف خالص»: requestAnimationFrame ما بينفذش أبدًا
     * لو التاب مش قدام المستخدم — فالتنزيل كان بيوقف للأبد أول ما المستخدم
     * يروح يشتغل في حاجة تانية (ده كان سبب القفلة الحقيقي). بنستنى الاستقرار
     * بطريقة آمنة: إطارين رسم لو التاب ظاهر، وإلا نفكتين للـevent loop
     * بطريقة مش بتتهنج ولا بتتأثر بتهنيج التابات الخلفية */
    if (document.visibilityState === "visible") {
      await new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r()))
      );
    } else {
      await yieldToUI();
      await yieldToUI();
    }
  } catch {
    /* ignore */
  }
}

/** onclone موحّد للتنزيلين — بيشتغل مع كل لقطة صفحة:
 * 1) نقل الخطوط الجاهزة للنسخة  2) انتظار الجاهزية الفعلية بفحص حقيقي
 * 3) بعد التأكد بس — مسح لينكات جوجل (لو الخطوط متأكدتش اللينكات تفضل شغالة
 *    كدرع أمان وتحمل من الكاش فورًا) */
const exportOnclone = async (doc: Document): Promise<void> => {
  transferLoadedFontsTo(doc);
  await waitCloneFonts(doc);
  try {
    if (doc.fonts.check("16px Cairo", "تجربة") && doc.fonts.check("16px Amiri", "تجربة")) {
      doc.querySelectorAll('link[rel="stylesheet"]').forEach((l) => {
        const href = l.getAttribute("href") || "";
        if (/fonts\.(googleapis|gstatic)\.com/i.test(href)) l.remove();
      });
    }
  } catch {
    /* ignore */
  }
};

/* ✅ نفكة للواجهة بين الشرائح — سر عشان البرنامج ما يهنجمش طول التنزيل:
 * MessageChannel مش بتتأثر بتهنيج التابات الخلفية (زي setTimeout اللي بيبقى
 * بطيء جدًا في التاب المخفي) وبتسيب الأحداث واللمسات تشتغل، ولو التاب ظاهر
 * بنسيب إطار رسم كامل عشان الإشعارات الحية تتحدث — فالمستخدم يكتب ويعمل
 * أي حاجة عادية والتنزيل ماشي قدامه من غير أي تعليق */
function yieldToUI(): Promise<void> {
  return new Promise((res) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      res();
    };
    ch.port2.postMessage(0);
  });
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** فسحة حقيقية تسمح للواجهة ترسم وتستقبل لمسات المستخدم بين خطوات التصوير */
async function breathe(): Promise<void> {
  await yieldToUI();
  if (document.visibilityState === "visible") {
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
  }
}

export async function exportPagesToPdf(
  pages: HTMLElement[],
  title: string,
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  /* ✅ مفيش jsPDF على المين ثريد خالص: التصوير هنا (html2canvas) والواجهة
   * بتفضل حية، وتجميع ملف الـPDF كله بيحصل جوه Web Worker — فحتى الملفات
   * الضخمة ما بتهنّجش البرنامج ولا بتعطل أي لمسة أو كتابة أثناء التنزيل */
  const [{ default: html2canvas }, { PdfDownloadJob }] = await Promise.all([
    import("html2canvas-pro"),
    import("./pdf-job"),
  ]);
  const job = await PdfDownloadJob.create();
  // مقاس A4 بالنقاط (pt): 210mm × 297mm
  const A4W = 595.276;
  const A4H = 841.89;
  /* ⚡ سرعة + جودة مع بعض:
   * — الصفحات اللي فيها صور بتصوّر بدقة أعلى (2.1) عشان الصور تطلع حادة وواضحة
   * — الصفحات النصية بتصوّر بدقة 1.8/1.5/1.3 حسب الحجم — النص حده الكامل أصلاً
   * — وكل صفحة بتاخد فسحة صغيرة بعد التصوير عشان الواجهة ما تتجمدش أبداً
   * (الإشعار الحي «تم تنزيل X من Y» بيتحدث مع كل صفحة) */
  const pageHasImg = (p: HTMLElement) =>
    !!p.querySelector(".pdf-img-wrap img, .img-row img, .img-block img, canvas");

  await document.fonts.ready;
  // ✅ خلي خطوط Cairo/Amiri + الخطوط الخاصة المستخدمة في المحتوى متلادة فعلًا
  // قبل القياس والتصوير — أساس النص السليم وبنفس خطوط المحرر بالظبط
  await ensureExportFonts(pages);

  // استنى كل الصور الأصلية تخلص تحميل وفك ترميز كامل قبل أي حاجة
  const allImgs = Array.from(
    new Set(pages.flatMap((p) => Array.from(p.querySelectorAll("img"))))
  );
  await Promise.all(allImgs.map((im) => waitImgReady(im, 10000)));

  // كل الرسمات المطبقة على كل الصفحات — بنرجعها كلها في الآخر مهما حصل
  const allSwaps: [HTMLImageElement, HTMLCanvasElement][][] = [];

  try {
    for (let i = 0; i < pages.length; i += 1) {
      // ✅ الحل الجذري: كل صورة بتترسم على كانفاس بنفس مقاسها قبل التصوير —
      // html2canvas بيلصق الكانفاس مباشرة من غير ما يحمل أي صورة،
      // فمفيش أي متصفح يقدر يضيع صورة تاني.
      const swaps = await rasterizeImagesInPage(pages[i]!);
      allSwaps[i] = swaps;
      /* المعادلات تتوّل لصور قبل التصوير — مفيش حفر مكانها في الملف */
      await rasterizeMathInPage(pages[i]!, html2canvas);

      // دقة كل صفحة على حدة: صفحة فيها صور = دقة أعلى للصورة الواضحة
      // ✅ رفعنا الدقة كلها درجة — حدة أعلى للنص العربي والصور في الملف
      const heavy = pageHasImg(pages[i]!);
      const scale =
        pages.length <= 20
          ? heavy
            ? 2.4
            : 2.0
          : pages.length <= 45
            ? heavy
              ? 2.1
              : 1.7
            : heavy
              ? 1.7
              : 1.45;

      const opts = {
        scale,
        backgroundColor: "#ffffff" as const,
        useCORS: true,
        imageTimeout: 4000,
        logging: false,
        /* ✅ أهم سطر في الملف: النسخة بياخدها الخطوط الجاهزة من البرنامج نفسه
         * (من غير أي تحميل من جوجل فونتس) وبيستنى جاهزيتها 100% قبل الرسم —
 * من غير كده النص العربي بيطلع مضغوط وداخل في بعضه في الملف */
        onclone: exportOnclone,
      };
      let canvas: HTMLCanvasElement;
      /* ✅ النمط المضمون (نفس نمط التنزيل المتواصل المثبت بالاختبار):
       * كل صفحة بتترفع لوحدها لنافذة ثابتة عند أصل الـviewport (0,0) وبتتصور
       * منها، وبتترجع لمكانها — القص دايمًا من (0,0) فمفيش أي اعتماد على
       * إحداثيات المستند ولا السكرول ولا مواضع المسرح — دي كانت مصدر
       * الصفحات الفاضية في ملف الـPDF العادي */
      const pageEl = pages[i]!;
      const stageParent = pageEl.parentElement;
      const win = document.createElement("div");
      win.style.cssText = `position:fixed;top:0;left:0;z-index:-1;pointer-events:none;overflow:hidden;width:${Math.ceil(pageEl.offsetWidth)}px;height:${Math.ceil(pageEl.offsetHeight)}px;background:#ffffff;`;
      win.appendChild(pageEl);
      document.body.appendChild(win);
      const geoOpts = {
        x: 0,
        y: 0,
        width: Math.ceil(pageEl.offsetWidth),
        height: Math.ceil(pageEl.offsetHeight),
        windowWidth: window.innerWidth,
        windowHeight: window.innerHeight,
        scrollX: 0,
        scrollY: 0,
      };
      try {
        try {
          canvas = await html2canvas(win, { ...opts, ...geoOpts });
        } catch {
          // محاولة تانية بدقة أقل — مفيش صفحة بتفضل ورا
          await new Promise((r) => setTimeout(r, 80));
          canvas = await html2canvas(win, { ...opts, scale: 1.6, ...geoOpts });
        }
        // ✅ نسخة فورية مستقلة — نفس حماية التنزيل المتواصل بالظبط
        canvas = snapshotCanvas(canvas);
      } finally {
        // رجّع الصفحة للمسرح ونضيف النافذة مهما حصل
        if (stageParent) stageParent.appendChild(pageEl);
        win.remove();
        /* ✅ إصلاح انهيار/تعليق التنزيل العادي على الملفات الكبيرة:
         * كانفاسات رسم صور الصفحة (حتى 22MB للصورة) كانت بتفضل كلها
         * في الذاكرة لحد آخر صفحة في الملف (مئات الميجا مع ملفات متواصل
         * الكبيرة = بطء وتعليق وانهيار متصفح مضمون) — دلوقتي بترجع الصورة
         * الأصلية مكانها فورًا بعد اللقطة والكانفاس بيتفرغ في نفس اللحظة،
         * فالذاكرة بتفضل تحتها صفحة واحدة بس مهما كان حجم المستند */
        restoreImages(swaps);
        for (const [, cv] of swaps) {
          cv.width = 0;
          cv.height = 0;
        }
        allSwaps[i] = [];
      }

      // تحويل للـ JPEG بجودة 0.94 (كانت 0.92) — جودة أعلى للصور والنص العربي
      // بـ toBlob اللي بتشتغل خارج المين ثريد — مفيش تهنيج ولا سلاسل base64 عملاقة
      let added = false;
      try {
        const blob = await new Promise<Blob | null>((res) =>
          canvas.toBlob(res, "image/jpeg", 0.94)
        );
        if (blob) {
          const buf = await blob.arrayBuffer();
          // ✅ الصورة بتروح للـWorker بايتات خام — بيتحطها في صفحة A4
          // من غير إعادة ضغط ولا أي شغل تقيل على المين ثريد
          await job.addPage({
            jpeg: buf,
            xPt: 0,
            yTopPt: 0,
            wPt: A4W,
            hPt: A4H,
          });
          added = true;
        }
      } catch {
        added = false;
      }
      if (!added) {
        // احتياط: الطريق القديم لو toBlob مش متاح
        try {
          const dataUrl = canvas.toDataURL("image/jpeg", 0.95);
          const buf = await (await fetch(dataUrl)).arrayBuffer();
          await job.addPage({
            jpeg: buf,
            xPt: 0,
            yTopPt: 0,
            wPt: A4W,
            hPt: A4H,
          });
        } catch {
          /* صفحة واحدة فشلت — منكسرش الباقي */
        }
      }

      // تفريغ الذاكرة + فسحة تسمح بالـ garbage collection عشان 60+ صفحة من غير قفل
      canvas.width = 0;
      canvas.height = 0;
      onProgress?.(i + 1, pages.length);

      // ✅ فسحة رسم حقيقية بعد كل صفحة — الواجهة تفضل عايشة والمستخدم يقدر
      // يعمل أي حاجة تانية عادي طول التنزيل (كانت 6ms بس — مش كفاية للرسم)
      await breathe();
    }
  } finally {
    // رجّع كل الصور الأصلية مكانها — المعاينة تفضل شغالة زي ما هي
    for (const swaps of allSwaps) restoreImages(swaps);
  }

  const safeName =
    ((title || "").trim() || "مستند").replace(/[\\/:*?"<>|]/g, "-").slice(0, 80) ||
    "مستند";
  // فسحة قبل تجميع الملف النهائي — آخر إشعار تقدم يوصل للشاشة قبل القفلة
  await breathe();
  /* ✅ التجميع والتنزيل كله في الـWorker — الملف الجاهز بيرجع Blob جاهز
   * ويتنزل فورًا، والبرنامج ما بيقفش ولا بيهنج عند آخر خطوة زي زمان */
  await job.finishAndDownload(`${safeName}.pdf`);
}

/* ============ التنزيل المتواصل: ملف PDF واحد بدون أي فواصل ============ */

/** نسخة فورية مستقلة من كانفاس html2canvas — حاسمة للجودة:
 * مكتبة html2canvas-pro بتفضي (بتصفّر) سطح الرسم بتاعها **بعد ما بترجّع النتيجة**
 * بتوقيت سباق غير مضمون — فأي قراءة متأخرة (زي canvas.toBlob بعد الـawait)
 * ممكن تلاقي الكانفاس فاضي أو نصص ناقصة، وده كان السبب الحقيقي إن
 * النص المكتوب تحت الصور بيضيع من الملفات المنزّلة (الصور كانت بتترمز بدري
 * والنص اللي بعدها بيلحقه بعد التفريغ!). النسخة المستقلة دي محصّنة من السباق. */
function snapshotCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement("canvas");
  copy.width = src.width;
  copy.height = src.height;
  const cx = copy.getContext("2d");
  if (cx) {
    cx.fillStyle = "#ffffff";
    cx.fillRect(0, 0, copy.width, copy.height);
    cx.drawImage(src, 0, 0);
  }
  return copy;
}

/** بيتحول من px لمم بنسبة العرض — الورقة كلها 210mm مهما كان عرض المحتوى بالبكسل */
const CONT_W_MM = 210;

/**
 * تنزيل المحتوى كملف PDF متواصل — المحتوى كله ورا بعض:
 * من غير أرقام صفحات، ومن بدون أي فواصل ولا فراغات ولا هوامش زيادة.
 * بيتصور كشرائح متلزقة (عشان حد حجم كانفاس المتصفح) وبتتركب فوق بعض.
 * المحتوى القصير = صفحة واحدة بمقاس مخصص بارتفاع المحتوى بالظبط.
 * ✅ المحتوى الأطول من حد الـ PDF (14400 وحدة) بيتقسم على أكتر من صفحة
 * متلزقة ورا بعض — كل صفحة تحت الحد — عشان مفيش حاجة تضيع من الملف
 * ولا العارض يضطر يضغط صفحة عملاقة فالكلام يبان داخل في بعضه.
 * بترجع عدد صفحات الـ PDF الناتجة (للرسالة اللي بتظهر للمستخدم).
 */
export async function exportContinuousPdf(
  contentEl: HTMLElement,
  title: string,
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  /* ✅ مفيش jsPDF خالص: كل بايتات الملف بتتجمّع جوه Web Worker بره
   * واجهة البرنامج — المستخدم يكتب ويعمل أي حاجة عادي طول التنزيل
   * ومفيش تهنيج ولا تعليق ولا قفلة مهما كان حجم الملف المتواصل */
  const [{ default: html2canvas }, { PdfDownloadJob }] = await Promise.all([
    import("html2canvas-pro"),
    import("./pdf-job"),
  ]);
  const job = await PdfDownloadJob.create();
  await document.fonts.ready;
  // ✅ خلي خطوط Cairo/Amiri + الخطوط الخاصة المستخدمة في المحتوى متلادة فعلًا
  // قبل القياس والتصوير — أساس النص السليم وبنفس خطوط المحرر بالظبط
  await ensureExportFonts(contentEl);

  // ✅ عرض المحتوى **بالتخطيط** مش بالتحجيم: clientWidth مش بيتأثر بـ transform
  // (الورقة بتتحط transform: scale على الشاشات الضيقة) — getBoundingClientRect
  // كان بيرجّع العرض المتحجم فالمحتوى كان بيتعيد ترتيبه بعرض غلط عن اللي
  // المستخدم شايفه في المحرر، والسطور بتطلع في الملف غير مكانها
  const W = Math.max(
    320,
    Math.round(contentEl.clientWidth || contentEl.getBoundingClientRect().width)
  );

  // حاوية عمل: نسخة نظيفة من المحتوى نفسه (مفيش فيها فواصل ولا فوتر أصلاً).
  // ✅ بتتحط ظاهرة هندسيًا ورا البرنامج كلها (z-index:-1) بدل بره الشاشة تمامًا —
  // html2canvas بيرندر أحسن لما العنصر ليص layout حقيقي مفعول، ودي كانت واحدة
  // من أسباب ضياع النص تحت الصور في الملف المتواصل
  const stage = document.createElement("div");
  stage.style.cssText =
    "position:fixed;top:0;left:0;z-index:-1;pointer-events:none;margin:0;padding:0;background:#ffffff;";
  const mover = document.createElement("div");
  mover.style.cssText = `width:${W}px;background:#ffffff;`;
  const clone = contentEl.cloneNode(true) as HTMLElement;
  // اتجاه الفقرات التلقائي على النسخة كمان — أمان إضافي: لو المحرر ما اتحطش عليه
  // dir لسه (كتابة جديدة قبل المزامنة)، ملف المتواصل يطلع سليم برضه
  applyAutoDir(clone);
  // ✅ تنظيف النسخة زي ما بتتم في تقسيم الصفحات بالظبط — من غير خصائص التحرير
  // ولا بليسهولدر الملاحظات الفاضي ولا شارات الأرقام القديمة ولا زرار المسح
  clone.querySelectorAll("[contenteditable]").forEach((n) =>
    n.removeAttribute("contenteditable")
  );
  clone.querySelectorAll("[data-ph]").forEach((n) =>
    n.removeAttribute("data-ph")
  );
  clone.querySelectorAll<HTMLElement>(".pdf-annot").forEach((a) => {
    a.classList.remove("is-empty");
    if (
      !a.querySelector("img, .math-rendered") &&
      (a.textContent ?? "").trim() === ""
    )
      a.remove();
  });
  clone.querySelectorAll(".pdf-annot-x").forEach((x) => x.remove());
  clone.querySelectorAll(".pdf-num").forEach((x) => x.remove());
  clone.querySelectorAll<HTMLElement>(".pdf-note").forEach((n) => {
    if (
      !n.querySelector("img, .math-rendered") &&
      (n.textContent ?? "").trim() === ""
    )
      n.remove();
  });
  /* ✅ هوامش جانبية شيك في الملف المتواصل — الكلام مش لازق في حافة الورقة
   * زي ما المستخدم طلب «سيب مسافه شويه» (المحرر بيفضل 3px زي ما هو عشان
   * الكتابة من أول السطر — الملف بس اللي بياخد هوامش حقيقية) */
  clone.style.paddingLeft = "44px";
  clone.style.paddingRight = "44px";
  /* ✅ سطر التوقيع الشيك فوق أول الملف المتواصل — مش تحت خالص
   * (طلب المستخدم: التوقيع فوق في أي ملف بينزل) */
  if (isExportSignatureEnabled()) {
    const sigEnd = buildSignatureEl("end");
    if (clone.firstChild) clone.insertBefore(sigEnd, clone.firstChild);
    else clone.appendChild(sigEnd);
  }
  mover.appendChild(clone);
  stage.appendChild(mover);
  document.body.appendChild(stage);

  // استنى كل الصور جوه النسخة تفك ترميزها — زي التنزيل العادي بالظبط
  const imgs = Array.from(clone.querySelectorAll("img"));
  await Promise.all(imgs.map((im) => waitImgReady(im, 10000)));

  /* ✅ إصلاح «الصور مش موجودة كلها» في الملف المتواصل — نفس درع التنزيل العادي:
   * كل صورة بتترسم على كانفاس بنفس مقاسها وبمحاكاة object-fit: contain بإيدنا.
   * السبب: html2canvas بيرسم الصور اللي max-height بيقل عن مقاسها الطبيعي غلط —
   * الجزء السفلي من الصفحة الطويلة كان بيطلع مضغوط/مفقود في الملف المتواصل.
   * ✅ وكمان الرسم بقى «كسول» (lazy): بدل ما كل صور المستند تتحول كانفاسات
   * وتفضل كلها في الذاكرة طول التنزيل (عشرات كانفاسات عملاقة = انهيار
   * المتصفح المضمون مع ملفات متواصل الكبيرة — وده اللي كان بيخلي البرنامج
   * «بيقف خالص»)، كل صورة بتترسم لحظة شريحتها بس وبتترجع فورًا بعد اللقطة —
   * الذاكرة بتفضل واطية مهما كان حجم المستند وعدد الصور.
   * هنا بناخد مواقع الصور مرة واحدة بس (والنسخة لسه ما اتحركتش من مكانها) */
  const stageTop = stage.getBoundingClientRect().top;
  const imgPos = imgs.map((im) => {
    const r = im.getBoundingClientRect();
    return { im, top: r.top - stageTop, bottom: r.top - stageTop + r.height };
  });

  try {
    const H = Math.max(100, Math.round(clone.getBoundingClientRect().height));

    /* ✅ الحل الجذري نهائيًا لـ «الصور مش موجودة كلها» + «الكلام دخل في بعضه»
     * في الملف المتواصل (مثبت بالاختبار على ملف المستخدم الحقيقي):
     * مكتبة jsPDF عندها حد صارم في مواصفات الـ PDF نفسها — أي صفحة مش ممكن
     * تتعدي 14400 وحدة (= 5080mm). البرنامج كان بيطلب صفحة واحدة بارتفاع
     * المحتوى كله، ولما المحتوى يطول عن الحد jsPDF بيقبض الصفحة **صامتة**
     * على 14400pt وكل المحتوى اللي بعد كده بيضيع نهائيًا من الملف — آخر
     * الصور والكلام مش موجودين خالص في الملف المنزّل (وده بالظبط اللي
     * ظهر في ملف «اساسيات ورش - متواصل» اللي المستخدم بعتّه: الملف بيقف
     * مقطوع في نص صورة عند 14400pt وكل اللي بعدها ضاع).
     * وكمان صفحة بطول 5 أمتار العارضات (خصوصًا على الموبايل وفي الطباعة)
     * بتضطر تضغطها عشان تعرضها — فالكلام بيبان داخل في بعضه ومش مقروء.
     * الحل: بنقسّم المحتوى على أكتر من صفحة متلزقة ورا بعض — كل صفحة تحت
     * الحد الأقصى، من غير أي هوامش ولا فوتر ولا أرقام صفحات ولا تكرار —
     * المحتوى بيكمّل من أول الصفحة اللي بعدها بالبكسل بالظبط، فمفيش حاجة
     * بتضيع ولا بتتضغط مهما طول المستند. */
    const MAX_PAGE_MM = 5070; // أقصى ارتفاع صفحة PDF (14400pt بهامش أمان صغير)
    const pxToMm = CONT_W_MM / W;

    /* ✅ النسخة بياخدها الخطوط الجاهزة من البرنامج نفسه (صفر تحميل من جوجل
     * فونتس) وبيستنى جاهزيتها 100% قبل الرسم — بدون كده النص العربي
     * (Cairo/Amiri) كان بيطلع مضغوط وداخل في بعضه في الملف المتواصل */
    const opts = {
      backgroundColor: "#ffffff" as const,
      useCORS: true,
      imageTimeout: 4000,
      logging: false,
      onclone: exportOnclone,
    };

    // أقصى ارتفاع شريحة بالبكسل = أقل من (حد كانفاس المتصفح ~32767px بهامش أمان،
    // حد صفحة الـ PDF مترجم بكسل). من غير الشرط التاني: على شاشة ضيقة (W صغير)
    // الشريحة الواحدة كانت بتطلع أطول من حد صفحة الـ PDF نفسه فبتتقبص ومحتوى بيضيع
    /* ✅ دقة أعلى للنص العربي والصور — المستخدم طلب «جودة الصور اللي في وسط
     * الكلام تكون واضحة اوي حتي لو في الأساس مش حلوه»: الدقة الأعلى بترسم
     * الصور والنص ببكسلات أكتر فالحدة بتقرب من الأصل المكتوب في الصورة نفسها.
     * ✅ ودقة ذكية حسب طول المستند: ملفات متواصل الكبيرة (طول المحتوى فوق
     * ~22 ألف بكسل) بتاخد دقة أقل درجة — لسه حادة جدًا (2.0× ≈ 190dpi، النص
     * والصور واضحين تمامًا) لكن زمن التنزيل بيقل بكتير وما بيتعطلش البرنامج */
    const longDoc = H > 22000;
    const scale = W <= 900 ? (longDoc ? 2.35 : 2.6) : longDoc ? 2.0 : 2.2;
    const MAX_CANVAS_H = 15000;
    // سقف مساحة الكانفاس (بكسل²) — بيمنع كانفاس عملاقة تطلع فاضية على
    // المتصفحات اللي ليها حد مساحة أقل من غير ما أي شريحة تضيع
    const MAX_CANVAS_AREA = 100_000_000;
    /* ✅ أهم سطر ضد التهنيج: الشريحة بتبقى قصيرة (سقف 1200px محتوى بدل شرائح
     * بآلاف البكسلات) — كل شريحة بتترندر في أقل من ثانية وبعدها فسحة كاملة
     * للواجهة تتنفس وترسم وتستقبل لمسات المستخدم. عدد البكسلات الكلي زي ما هو
     * (الجودة ما بتتأثرش) بس مقسمة جرجات صغيرة ما بتحبسش البرنامج أبدًا،
     * وكمان الذاكرة بتفضل واطية فمفيش تعليق أو قفل خالص على الأجهزة الضعيفة */
    const MAX_SLICE_CONTENT_PX = 1200;
    const sliceH = Math.max(
      800,
      Math.min(
        MAX_SLICE_CONTENT_PX,
        Math.floor(MAX_CANVAS_H / scale),
        Math.floor(MAX_PAGE_MM / pxToMm),
        Math.floor(Math.sqrt(MAX_CANVAS_AREA) / scale)
      )
    );

    const shoot = async (el: HTMLElement, visH: number): Promise<HTMLCanvasElement> => {
      /* ✅ إحداثيات قص صريحة من أصل الـviewport (0,0) — النافذة نفسها ثابتة
       * عند (0,0) — نفس نمط التنزيل العادي المثبت بالاختبار بالظبط:
       * القص دايمًا من (0,0) فمفيش أي اعتماد على إحداثيات المستند ولا السكرول */
      const geoOpts = {
        x: 0,
        y: 0,
        width: W,
        height: Math.ceil(visH),
        windowWidth: window.innerWidth,
        windowHeight: window.innerHeight,
        scrollX: 0,
        scrollY: 0,
      };
      let out: HTMLCanvasElement;
      try {
        out = await html2canvas(el, { ...opts, scale, ...geoOpts });
      } catch {
        // محاولة تانية بدقة أقل — مفيش شريحة بتفضل ورا
        await new Promise((r) => setTimeout(r, 80));
        out = await html2canvas(el, { ...opts, scale: 1.2, ...geoOpts });
      }
      // ✅ نسخة فورية مستقلة قبل ما المكتبة تفضّي سطح الرسم — القاتل الحقيقي للنص
      return snapshotCanvas(out);
    };

    // ✅ تقسيم الشرائح على صفحات مسبقًا (الحسابات بس — بدون تصوير):
    // كل صفحة مجموعة شرائح متلزقة ارتفاعها الكلي ≤ MAX_PAGE_MM،
    // والصفحة الأخيرة بارتفاعها الفعلي بالظبط من غير فراغ زايد
    const total = Math.ceil(H / sliceH);
    const sliceHMm: number[] = [];
    for (let i = 0; i < total; i += 1) {
      sliceHMm.push(Math.min(sliceH, H - i * sliceH) * pxToMm);
    }
    const pagesMm: number[] = []; // ارتفاع كل صفحة بالمليمتر
    let acc = 0;
    for (let i = 0; i < total; i += 1) {
      if (acc > 0 && acc + sliceHMm[i]! > MAX_PAGE_MM) {
        pagesMm.push(acc);
        acc = 0;
      }
      acc += sliceHMm[i]!;
    }
    if (acc > 0) pagesMm.push(acc);

    /* ✅ محرك PDF في الـWorker — أول صفحة بتتفتح فورًا والصور بتتضف
     * ورا بعض من غير أي شغل تقيل على المين ثريد */
    const ptPerMm = 72 / 25.4;
    const contWPt = CONT_W_MM * ptPerMm;
    await job.beginPage(contWPt, Math.max(CONT_W_MM, pagesMm[0]!) * ptPerMm);

    // نافذة القص — ثابتة عند أصل الـviewport (نفس نمط التنزيل العادي):
    // المحتوى جواها بيتزحزح شريحة ورا شريحة بإزاحة layout نضيفة
    const win = document.createElement("div");
    win.style.cssText = `position:fixed;top:0;left:0;z-index:-1;pointer-events:none;overflow:hidden;width:${W}px;height:${Math.min(sliceH, H)}px;background:#ffffff;`;
    win.appendChild(mover);
    document.body.appendChild(win);

    try {
      let pageIdx = 0;
      let yInPage = 0; // الموضع رأسيًا جوه الصفحة الحالية (مم)
      for (let i = 0; i < total; i += 1) {
        const off = i * sliceH;
        const visH = Math.min(sliceH, H - off);
        /* ✅ الحل الجذري لـ «الخط والكلام وكل حاجة بتبوظ» في الملف المتواصل:
         * بدل transform: translateY (اللي كانت بتلخبط مواضع الحروف العربية
         * جوه نسخة التصوير وبتخلي السطور داخلة في بعضها) بنزيح المحتوى
         * بـ margin-top سالب — إزاحة layout نضيفة بتتستنسخ زي ما هي مع
         * كل الحسابات، فالشريحة بتطلع مطابقة للأصل بالبكسل ومفيش سطر
         * بيتقطع ولا حروف بتتراكب */
        mover.style.marginTop = `${-off}px`;
        win.style.height = `${visH}px`;
        // ✅ الرسم الكسول: صور الشريحة دي بس (والمتدلية على حافتها) بتتحول
        // كانفاس قبل اللقطة وترجع أصلها فورًا بعد اللقطة — درع object-fit
        // شغال في كل حتة ظاهرة في الشريحة، والذاكرة ما بتتراكمش أبدًا
        const lo = off - 60;
        const hi = off + visH + 60;
        const sliceImgList = imgPos
          .filter((p) => p.bottom > lo && p.top < hi)
          .map((p) => p.im);
        const sliceSwaps = await rasterizeImagesInPage(sliceImgList, 2800);
        let canvas: HTMLCanvasElement;
        try {
          canvas = await shoot(win, visH);
        } finally {
          restoreImages(sliceSwaps);
        }
        const blob = await new Promise<Blob | null>((res) =>
          canvas.toBlob(res, "image/jpeg", 0.95)
        );
        const hMm = sliceHMm[i]!;
        /* ✅ بايتات الشريحة بتروح للـWorker مباشرة — مفيش إعادة ضغط ولا
         * شغل تقيل على المين ثريد (كان jsPDF بيعيد ضغط كل صورة هنا
         * وبياخد وقت وبيسخن المعالج — دلوقتي صفر) */
        let jpegBuf: ArrayBuffer;
        if (blob) {
          jpegBuf = await blob.arrayBuffer();
        } else {
          jpegBuf = await (
            await fetch(canvas.toDataURL("image/jpeg", 0.96))
          ).arrayBuffer();
        }
        await job.addImage({
          jpeg: jpegBuf,
          xPt: 0,
          yTopPt: yInPage * ptPerMm,
          wPt: contWPt,
          hPt: hMm * ptPerMm,
        });
        canvas.width = 0;
        canvas.height = 0;
        yInPage += hMm;
        // آخر شريحة في الصفحة الحالية؟ ننقل للصفحة اللي بعدها (متلزقة، من غير أي فاصل)
        const nextPageStart = pagesMm
          .slice(0, pageIdx + 1)
          .reduce((s, h) => s + h, 0);
        if (
          i + 1 < total &&
          Math.abs(yInPage - nextPageStart) < 0.5
        ) {
          pageIdx += 1;
          // ✅ beginPage بتقفل اللي قبلها وتفتح اللي بعدها — متلزقة زي ما هي
          await job.beginPage(
            contWPt,
            Math.max(CONT_W_MM, pagesMm[pageIdx]!) * ptPerMm
          );
          yInPage = 0;
        }
        onProgress?.(i + 1, total);
        // ✅ فسحة رسم حقيقية بعد كل شريحة — البرنامج يفضل شغال والمستخدم يكتب
        // ويعمل اللي عايزه عادي لحد ما الملف يخلص (كانت 6ms بس — مش كفاية)
        await breathe();
      }
    } finally {
      win.remove();
    }

    const safeName =
      ((title || "").trim() || "مستند")
        .replace(/[\\/:*?"<>|]/g, "-")
        .slice(0, 80) || "مستند";
    // آخر إشعار «تم تنزيل الكل» يوصل للشاشة قبل تجميع الملف النهائي
    onProgress?.(total, total);
    await breathe();
    /* ✅ آخر خطوة — التجميع والتنزيل في الـWorker: من غير القفلة الكبيرة
     * اللي كانت بتهنّج البرنامج كله مع الملفات المتواصل الكبيرة */
    await job.finishAndDownload(`${safeName} - متواصل.pdf`);
    return pagesMm.length;
  } finally {
    stage.remove();
  }
}

/* ============ لقطات صفحات JPEG — مدخل ملف الـ PowerPoint ============ */

/** لقطة صفحة واحدة جاهزة للشرائح */
export interface PptxPageShot {
  jpeg: Blob;
  wPx: number;
  hPx: number;
}

/** بتصوّر صفحات جاهزة (من buildPdfPages) لقطات JPEG واحدة واحدة.
 * بنفس النمط المضمون في تنزيل الـPDF بالظبط: الصفحة بتترفع لنافذة ثابتة
 * عند (0,0)، بتتصور، وترجع لمكانها فورًا — والصور جواها بتترسم كانفاس
 * قبل اللقطة عشان مفيش صورة تضيع.
 * ده مدخل ملف الـ PowerPoint: كل صفحة بتبقى صورة كاملة = شريحة سليمة 100% —
 * المعادلات (KaTeX) والخطوط والاتجاهات بتتصدّر زي ما هي بالظبط، ومفيش
 * نص خام مكسر ولا كلام بيعدّي حدود الشريحة زي طريقة النص القديمة.
 * بترجع عدد اللقطات الناجحة. */
export async function snapshotPagesToJpegs(
  pages: HTMLElement[],
  onPage: (shot: PptxPageShot) => void,
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const { default: html2canvas } = await import("html2canvas-pro");
  /* الصفحات اللي فيها صور أو معادلات بتاخد دقة أعلى — زي تنزيل الـPDF */
  const pageHasVisual = (p: HTMLElement) =>
    !!p.querySelector(
      ".pdf-img-wrap img, .img-row img, .img-block img, canvas, .math-rendered"
    );

  await document.fonts.ready;
  await ensureExportFonts(pages);
  const allImgs = Array.from(
    new Set(pages.flatMap((p) => Array.from(p.querySelectorAll("img"))))
  );
  await Promise.all(allImgs.map((im) => waitImgReady(im, 10000)));

  let ok = 0;
  for (let i = 0; i < pages.length; i += 1) {
    const pageEl = pages[i]!;
    const swaps = await rasterizeImagesInPage(pageEl);
    /* المعادلات تتوّل لصور قبل التصوير — مفيش حفر مكانها في الشرايح */
    await rasterizeMathInPage(pageEl, html2canvas);
    try {
      const heavy = pageHasVisual(pageEl);
      const scaleBase =
        pages.length <= 20
          ? heavy
            ? 2.4
            : 2.0
          : pages.length <= 45
            ? heavy
              ? 2.1
              : 1.7
            : heavy
              ? 1.7
              : 1.45;
      /* حد الكانفاس في المتصفح: أقصى بُعد 16384 بكسل ومساحة قصوى آمنة —
       * الصفحات العملاقة (ملفات المتواصل اللي بتطلع آلاف البكسل) كانت
       * بتطلب كانفاس أكبر من اللي المتصفح يقدر يرسمه فكانت التصوير بيفشل
       * والـPowerPoint ميعرفش ينزل. بنصغّر مقياس التصوير عشان يقعد جوه الحد */
      const MAX_DIM = 16384;
      const MAX_AREA = 260_000_000;
      const w0 = Math.max(1, pageEl.offsetWidth);
      const h0 = Math.max(1, pageEl.offsetHeight);
      const clampScale = (s: number) =>
        Math.max(
          0.2,
          Math.min(
            s,
            MAX_DIM / w0,
            MAX_DIM / h0,
            Math.sqrt(MAX_AREA / (w0 * h0))
          )
        );
      const scale = clampScale(scaleBase);
      const opts = {
        scale,
        backgroundColor: "#ffffff" as const,
        useCORS: true,
        imageTimeout: 4000,
        logging: false,
        onclone: exportOnclone,
      };
      /* النمط المضمون: نافذة ثابتة عند أصل الـviewport والقص من (0,0) دايمًا */
      const stageParent = pageEl.parentElement;
      const win = document.createElement("div");
      win.style.cssText = `position:fixed;top:0;left:0;z-index:-1;pointer-events:none;overflow:hidden;width:${Math.ceil(pageEl.offsetWidth)}px;height:${Math.ceil(pageEl.offsetHeight)}px;background:#ffffff;`;
      win.appendChild(pageEl);
      document.body.appendChild(win);
      const geoOpts = {
        x: 0,
        y: 0,
        width: Math.ceil(pageEl.offsetWidth),
        height: Math.ceil(pageEl.offsetHeight),
        windowWidth: window.innerWidth,
        windowHeight: window.innerHeight,
        scrollX: 0,
        scrollY: 0,
      };
      let canvas: HTMLCanvasElement;
      /* سلّم محاولات: مقياس عادي → 1.6 → 1.0 — الصفحة مبتتفقدش أبدًا،
       * ولو الجهاز ضعيف أو الكانفاس فشل بنرجّع بمقياس أقل ونكمل */
      const ladder = [scale, clampScale(1.6), 1];
      try {
        let shotErr: unknown = null;
        canvas = document.createElement("canvas");
        for (const s of ladder) {
          try {
            canvas = await html2canvas(win, {
              ...opts,
              scale: s,
              ...geoOpts,
            });
            shotErr = null;
            break;
          } catch (err) {
            shotErr = err;
            await new Promise((r) => setTimeout(r, 80));
          }
        }
        if (shotErr) throw shotErr;
        canvas = snapshotCanvas(canvas);
      } finally {
        if (stageParent) stageParent.appendChild(pageEl);
        win.remove();
        restoreImages(swaps);
        for (const [, cv] of swaps) {
          cv.width = 0;
          cv.height = 0;
        }
      }
      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, "image/jpeg", 0.94)
      );
      if (blob) {
        onPage({
          jpeg: blob,
          wPx: pageEl.offsetWidth,
          hPx: pageEl.offsetHeight,
        });
        ok += 1;
      }
      canvas.width = 0;
      canvas.height = 0;
    } catch (err) {
      console.error("[pptx] صفحة فشلت في التصوير:", err);
      /* صفحة واحدة فشلت — منكسرش الباقي */
    }
    onProgress?.(i + 1, pages.length);
    await breathe();
  }
  return ok;
}
