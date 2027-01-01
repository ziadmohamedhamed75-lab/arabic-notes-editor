"use client";

import { parseJpegSize } from "./pdf-writer";

/* ============ KaTeX lazy loading — سرعة تشغيل الصاروخ ============
 * katex.min.js حوالي 280KB وكان بيتحمل مع أول تشغيل للبرنامج مع إنه
 * مش محتاج غير أول ما المستخدم يلمس معادلة فعلًا — وده كان وزن ميت
 * على الموبايل الضعيف (تحميل + فك ضغط + تنفيذ قبل ما البرنامج يشتغل).
 * دلوقتي:
 * — المكتبة بتبدأ تتحمل في الخلفية أول ما البرنامج يفتح (preloadKatex)
 *   بالتوازي مع كل حاجة تانية، من غير ما تحجب التشغيل أبدًا.
 * — أي معادلة تتكتب/تتلصق قبل ما التحميل يخلص بتظهر كنص LaTeX مؤقت
 *   شيك (.math-pending) وبيلتقط شكلها الحقيقي أوتوماتيك أول ما
 *   المكتبة تخلص (upgradePendingMath).
 * — الأماكن اللي بتعرض معادلة للمستخدم مباشرة (دايلوج المعادلة
 *   وملخص المعادلات وبانل الانقسام) بتستنى المكتبة تخلص الأول
 *   بـensureKatex — التحميل عادة بيقف في أجزاء ثانية. */
type KatexLib = (typeof import("katex"))["default"];
let katexLib: KatexLib | null = null;
let katexPromise: Promise<KatexLib> | null = null;

/** بيبدأ تحميل كاتكس مرة واحدة بس — وبيه يرجّع نفس الوعد لكل الحانات */
export function ensureKatex(): Promise<KatexLib> {
  if (katexLib) return Promise.resolve(katexLib);
  if (!katexPromise) {
    katexPromise = import("katex").then((m) => {
      katexLib = m.default;
      return m.default;
    });
  }
  return katexPromise;
}

/** نداء خفيف في الخلفية أول ما البرنامج يفتح — مفيش حد بيلمسه ولا بيستنى عليه */
export function preloadKatex(): void {
  void ensureKatex().catch(() => {});
}

/** هل المكتبة جاهزة فعلًا دلوقتي؟ (للعرض المتزامن في الواجهات) */
export function isKatexReady(): boolean {
  return katexLib !== null;
}

/* ============ A4 page geometry (96dpi) ============ */
export const PAGE_W = 794;
export const PAGE_H = 1123;

/* ============ Arabic date & time helpers ============ */

export function formatClock(d: Date): string {
  // من غير ثواني — زي ما المستخدم طلب
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

export function formatDayName(d: Date): string {
  return new Intl.DateTimeFormat("ar-EG", { weekday: "long" }).format(d);
}

export function formatMonthName(d: Date): string {
  return new Intl.DateTimeFormat("ar-EG", { month: "long" }).format(d);
}

export function formatFullDate(d: Date): string {
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}

export function formatYear(d: Date): string {
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    year: "numeric",
  }).format(d);
}

export function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return "الآن";
  if (diff < 3_600_000)
    return `منذ ${new Intl.NumberFormat("ar-EG-u-nu-latn").format(Math.floor(diff / 60_000))} دقيقة`;
  if (diff < 86_400_000)
    return `منذ ${new Intl.NumberFormat("ar-EG-u-nu-latn").format(Math.floor(diff / 3_600_000))} ساعة`;
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

/* ============ Documents storage (localStorage) ============ */

export interface StoredDoc {
  id: string;
  title: string;
  html: string;
  updatedAt: number;
  /** تاريخ إضافة المستند — الترتيب في القايمة ثابت بيه ومبيتغيرش مع التعديل */
  createdAt?: number;
}

/** ترتيب القايمة: حسب تاريخ الإضافة (الأحدث المُضاف الأول)
 * والتعديل أو تغيير الاسم مش بيقلب الترتيب — زي ما المستخدم طبالظبط */
function sortDocsByAdded(list: StoredDoc[]): StoredDoc[] {
  return list.sort(
    (a, b) => (b.createdAt ?? b.updatedAt) - (a.createdAt ?? a.updatedAt)
  );
}

const DOCS_KEY = "ar-doc-editor.docs.v1";
const LAST_KEY = "ar-doc-editor.lastDoc.v1";
/* المحذوفات: المستند الممسوح بيتنقل هنا بدل ما يتشال علطول — بيرجع في أي وقت
 * ومحتواه بيفضل محفوظ في مكانه (IndexedDB + المفتاح المباشر) من غير ما يتحرك */
const TRASH_KEY = "ar-doc-editor.trash.v1";
const TRASH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // بعد شهر بيمسح نفسه نهائي
/* مكان الوقوف: آخر مكان سكرول لكل مستند — عشان فتح المستند يرجّعك مطرح ما كنت */
const POS_KEY = "ar-doc-editor.pos.v1";

/* ============ IndexedDB — تخزين بلا حدود عشان المستندات الكبيرة (50+ صفحة بالصور) ============ */

const IDB_NAME = "ar-doc-editor";
const IDB_STORE = "docs";
const LS_MIRROR_LIMIT = 2_000_000; // المستندات الأصغر من كده بتنسخ في localStorage كمان للسرعة

/** اتصال IndexedDB دائم بيفتح مرة واحدة — الحفظ بياخد أجزاء من الألف من الثانية
 * فحتى لو المستخدم عمل رفرش في نفس اللحظة، عملية الحفظ بتلحق تخلص (ده كان سبب
 * ضياع التعديلات عند إعادة تحميل الصفحة: كل حفظ كان بيفتح اتصال جديد بطيء). */
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !window.indexedDB) return Promise.resolve(null);
  if (!idbPromise) {
    idbPromise = new Promise((resolve) => {
      try {
        const req = window.indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE, { keyPath: "id" });
        };
        req.onsuccess = () => {
          // لو المتصفح قفل الاتصال من بره (نادر) — نسمح بإعادة الفتح المرة الجاية
          req.result.onclose = () => {
            idbPromise = null;
          };
          resolve(req.result);
        };
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return idbPromise;
}

function idbPut(doc: StoredDoc): void {
  void (async () => {
    const db = await openIdb();
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(doc);
      // مبنقفلش الـ db — الاتصال دائم ومعاده يستخدم في كل الحفظات
    } catch {
      idbPromise = null; // الاتصال بايظ — المرة الجاية يفتح جديد
      /* تجاهل — محاولة الحفظ الجاية هتعيد المحاولة */
    }
  })();
}

async function idbGet(id: string): Promise<StoredDoc | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve((req.result as StoredDoc) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbDelete(id: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(id);
  } catch {
    /* ignore */
  }
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function listDocs(): StoredDoc[] {
  if (typeof window === "undefined") return [];
  const map = safeParse<Record<string, StoredDoc>>(
    localStorage.getItem(DOCS_KEY),
    {}
  );
  const trash = readTrash();
  return sortDocsByAdded(Object.values(map).filter((d) => !trash[d.id]));
}

/** قايمة المستندات الكاملة — بتجمع من كل المصادر:
 * IndexedDB (اللي بيشيل المستندات الكبيرة اللي المرآة مش شايلها)
 * + مرآة localStorage + المفاتيح المباشرة — وبنختار أحدث نسخة لكل مستند.
 * دي اللي بتبني قايمة المستندات الجانبية — مفيش مستند بيبقى مختفي. */
export async function listDocsFull(): Promise<StoredDoc[]> {
  if (typeof window === "undefined") return [];
  const byId = new Map<string, StoredDoc>();
  const add = (d: StoredDoc | null | undefined) => {
    if (!d || !d.id) return;
    const prev = byId.get(d.id);
    if (!prev) {
      byId.set(d.id, d);
      return;
    }
    if (d.updatedAt >= prev.updatedAt) {
      // نحافظ على تاريخ الإضافة الأصلي لو النسخة الجديدة مش شايلاه
      byId.set(d.id, { ...d, createdAt: d.createdAt ?? prev.createdAt });
    }
  };
  // 1) مرآة localStorage
  for (const d of listDocs()) add(d);
  // 2) المفاتيح المباشرة (المستندات الكبيرة بتنكتب هنا sync حتى لو المرآة فشلت)
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith("ar-doc-editor.doc.")) {
        add(safeParse<StoredDoc | null>(localStorage.getItem(k), null));
      }
    }
  } catch {
    /* ignore */
  }
  // 3) IndexedDB — كل المستندات المخزنة
  try {
    const db = await openIdb();
    if (db) {
      const all = await new Promise<StoredDoc[]>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, "readonly");
          const req = tx.objectStore(IDB_STORE).getAll();
          req.onsuccess = () => resolve((req.result as StoredDoc[]) ?? []);
          req.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      });
      for (const d of all) add(d);
    }
  } catch {
    /* ignore */
  }
  // اللي في المحذوفات مبيظهرش في القايمة — واللي عدى عليه شهر بيتنضف نهائي
  purgeExpiredTrash();
  const trash = readTrash();
  return sortDocsByAdded(Array.from(byId.values()).filter((d) => !trash[d.id]));
}

export function saveDoc(doc: StoredDoc, opts?: { touchLast?: boolean }): void {
  if (typeof window === "undefined") return;
  // touchLast: مستند النص التاني في وضع الانقسام بيتحفظ من غير ما يبقى
  // «آخر مستند كنت فيه» — عشان الريفريش يفتح المستند الرئيسي مش بتاع الانقسام
  const touchLast = opts?.touchLast !== false;
  // تاريخ الإضافة: ثابت من أول مرة اتحفظ فيها المستند — مش بيتغير مع أي تعديل
  let createdAt = doc.createdAt;
  if (!createdAt) {
    try {
      const prev = safeParse<StoredDoc | null>(
        localStorage.getItem(docKey(doc.id)),
        null
      );
      createdAt = prev?.createdAt ?? Date.now();
    } catch {
      createdAt = Date.now();
    }
  }
  const full: StoredDoc = { ...doc, createdAt };
  let json = "";
  try {
    json = JSON.stringify(full);
  } catch {
    return;
  }
  // 0) مفتاح مباشر للمستند نفسه — كتابة متزامنة (بتخلص فورًا قبل أي رفرش)
  //    لأي حجم مستند، وده الضمانة الأخيرة إن مفيش حاجة بتتمسح عند إعادة التحميل
  try {
    localStorage.setItem(docKey(full.id), json);
  } catch {
    /* اتملى المساحة — عادي، IndexedDB هو الأساس والمفتاح المباشر إضافي */
  }
  // 1) IndexedDB دايمًا — بلا حدود، بيشيل مستندات 50+ صفحة بالصور بسهولة
  idbPut(full);
  // 2) مرآة localStorage للمستندات الصغيرة بس (المرآة بيفشل مع الحجم الكبير)
  try {
    const map = safeParse<Record<string, StoredDoc>>(localStorage.getItem(DOCS_KEY), {});
    if (json.length <= LS_MIRROR_LIMIT) {
      map[full.id] = full;
    } else {
      delete map[full.id]; // كبير على المرآة — شيل نسخته القديمة من المرآة
    }
    localStorage.setItem(DOCS_KEY, JSON.stringify(map));
    if (touchLast) localStorage.setItem(LAST_KEY, full.id);
  } catch {
    /* المرآة فشلت — عادي، IndexedDB والمفتاح المباشر شغالين ومفيش حاجة بتضيع */
  }
}

function docKey(id: string): string {
  return `ar-doc-editor.doc.${id}`;
}

/** قراءة المستند من مفتاحه المباشر في localStorage — المصدر الثالث بعد IndexedDB والمرآة */
function getDocDirect(id: string): StoredDoc | null {
  if (typeof window === "undefined") return null;
  return safeParse<StoredDoc | null>(localStorage.getItem(docKey(id)), null);
}

export function getDoc(id: string): StoredDoc | null {
  if (typeof window === "undefined") return null;
  const map = safeParse<Record<string, StoredDoc>>(
    localStorage.getItem(DOCS_KEY),
    {}
  );
  return map[id] ?? null;
}

/** بيجيب المستند من كل المصادر — وبيختار أحدث نسخة بالتاريخ:
 * IndexedDB (بيشيل الكبير) + المرآة القديمة + المفتاح المباشر اللي بيتكتب sync
 * قبل أي رفرش — فمفيش سيناريو يرجّع نسخة قديمة ويمسح شغل المستخدم */
export async function getDocFull(id: string): Promise<StoredDoc | null> {
  const [fromIdb, fromLs, fromDirect] = await Promise.all([
    idbGet(id),
    Promise.resolve(getDoc(id)),
    Promise.resolve(getDocDirect(id)),
  ]);
  const cands = [fromIdb, fromLs, fromDirect].filter(
    (d): d is StoredDoc => !!d
  );
  if (!cands.length) return null;
  return cands.reduce((a, b) => (b.updatedAt >= a.updatedAt ? b : a));
}

export function deleteDoc(id: string): void {
  if (typeof window === "undefined") return;
  idbDelete(id);
  const map = safeParse<Record<string, StoredDoc>>(
    localStorage.getItem(DOCS_KEY),
    {}
  );
  delete map[id];
  try {
    localStorage.setItem(DOCS_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
  if (localStorage.getItem(LAST_KEY) === id) localStorage.removeItem(LAST_KEY);
  try {
    localStorage.removeItem(docKey(id));
  } catch {
    /* ignore */
  }
  // لو كان رايح في المحذوفات — علامته بتتشال، ومكان وقوفه كمان مالوش لازمة
  const t = readTrash();
  if (t[id]) {
    delete t[id];
    writeTrash(t);
  }
  removeDocPosition(id);
}

/* ============ المحذوفات — المسح مش نهائي علطول ============
 * المستخدم طلب: «لما بحذف مستند مش بيتمسح علطول» — فالمسح بقى على مرحلتين:
 * أول دوسة = مستند بيتنقل لقايمة «المحذوفات» تحت في الشريط الجانبي،
 * ومحتواه كله فاضل محفوظ في مكانه (مش بيتحرك ولا بيتمسح)،
 * وترجيعه بزرار واحد، والمسح النهائي بدوسة تانية بتأكيد. وبعد شهر بيتنضف لوحده. */

interface TrashEntry {
  deletedAt: number;
}

export interface TrashedDoc {
  id: string;
  title: string;
  deletedAt: number;
}

function readTrash(): Record<string, TrashEntry> {
  if (typeof window === "undefined") return {};
  return safeParse<Record<string, TrashEntry>>(localStorage.getItem(TRASH_KEY), {});
}

function writeTrash(t: Record<string, TrashEntry>): void {
  try {
    localStorage.setItem(TRASH_KEY, JSON.stringify(t));
  } catch {
    /* ignore */
  }
}

/** اللي عدى عليه شهر في المحذوفات بيتمسح نهائي لوحده — نضافة دورية */
function purgeExpiredTrash(): void {
  const t = readTrash();
  const now = Date.now();
  const expired = Object.keys(t).filter(
    (id) => now - (t[id]?.deletedAt ?? 0) > TRASH_TTL_MS
  );
  for (const id of expired) deleteDoc(id);
}

/** نقل المستند للمحذوفات: بيتشال من القايمة بس محتواه بيفضل محفوظ — بيرجع في أي وقت */
export function trashDoc(id: string): void {
  if (typeof window === "undefined") return;
  const t = readTrash();
  t[id] = { deletedAt: Date.now() };
  writeTrash(t);
  // نشيله من فهرس القايمة ومن «آخر مستند» — المحتوى نفسه فاضل في مكانه بالظبط
  const map = safeParse<Record<string, StoredDoc>>(
    localStorage.getItem(DOCS_KEY),
    {}
  );
  delete map[id];
  try {
    localStorage.setItem(DOCS_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
  if (localStorage.getItem(LAST_KEY) === id) localStorage.removeItem(LAST_KEY);
}

/** ترجيع مستند من المحذوفات — بيرجع في القايمة بمحتواه كله ومكان وقوفه كمان */
export function restoreDoc(id: string): void {
  if (typeof window === "undefined") return;
  const t = readTrash();
  if (!t[id]) return;
  delete t[id];
  writeTrash(t);
  // نرجعه لمرآة القايمة لو موجود في المفتاح المباشر — عشان يظهر فورًا في كل القوايم
  try {
    const direct = getDocDirect(id);
    if (direct) {
      const map = safeParse<Record<string, StoredDoc>>(
        localStorage.getItem(DOCS_KEY),
        {}
      );
      if (JSON.stringify(direct).length <= LS_MIRROR_LIMIT) {
        map[id] = direct;
        try {
          localStorage.setItem(DOCS_KEY, JSON.stringify(map));
        } catch {
          /* ignore */
        }
      }
    }
  } catch {
    /* ignore */
  }
}

/** قايمة المحذوفات — الأحدث في المسح الأول */
export function listTrash(): TrashedDoc[] {
  if (typeof window === "undefined") return [];
  const t = readTrash();
  const out: TrashedDoc[] = [];
  for (const id of Object.keys(t)) {
    const d = getDocDirect(id) ?? getDoc(id);
    out.push({
      id,
      title: d?.title ?? "",
      deletedAt: t[id]?.deletedAt ?? 0,
    });
  }
  return out.sort((a, b) => b.deletedAt - a.deletedAt);
}

/* ============ مكان الوقوف — فتح المستند يرجّعك مطرح ما كنت واقف ============
 * بنحفظ آخر مكان سكرول لكل مستند (بتأخير بسيط عشان ميبقاش لخبطة)،
 * ولما تفتح أي مستند تاني بنرجّعك لنفس المكان بالظبط. */

function readPositions(): Record<string, number> {
  if (typeof window === "undefined") return {};
  return safeParse<Record<string, number>>(localStorage.getItem(POS_KEY), {});
}

/** حفظ مكان الوقوف الحالي للمستند */
export function saveDocPosition(id: string, top: number): void {
  if (typeof window === "undefined" || !id || !Number.isFinite(top)) return;
  try {
    const map = readPositions();
    const rounded = Math.max(0, Math.round(top));
    if (map[id] === rounded) return;
    map[id] = rounded;
    localStorage.setItem(POS_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

/** قراءة آخر مكان وقوف — null لو مفيش مكان محفوظ */
export function getDocPosition(id: string): number | null {
  if (typeof window === "undefined") return null;
  const map = readPositions();
  const v = map[id];
  return typeof v === "number" && v > 0 ? v : null;
}

/** مسح مكان الوقوف — لما المستند يتمسح نهائي */
function removeDocPosition(id: string): void {
  if (typeof window === "undefined" || !id) return;
  try {
    const map = readPositions();
    if (map[id] === undefined) return;
    delete map[id];
    localStorage.setItem(POS_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

export function getLastDocId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(LAST_KEY);
}

/** تحديد «آخر مستند كنت فيه» — عند فتح أي مستند، عشان الريفريش يفتح لك نفسه
 * مش آخر مستند اتحفظ فيه حاجة. الحفظ العادي بيحدده كمان لما تكتب. */
export function setLastDocId(id: string): void {
  if (typeof window === "undefined" || !id) return;
  try {
    localStorage.setItem(LAST_KEY, id);
  } catch {
    /* ignore */
  }
}

export function newId(): string {
  return `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/* ============ Image compression ============ */

export async function compressImageFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("فشل قراءة الصورة"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("صورة غير صالحة"));
    im.src = dataUrl;
  });

  /* جودة أقصى للصور في المحرر والملف النهائي — المستخدم طلب «الصور تكون واضحة
   * اوي وجودتها حلوه حتي لو في الأساس مش حلوه»: رفعنا أقصى مقاس لـ 3000
   * والجودة 0.97، والـ PNG (لقطات الشاشة — الأكثر شيوعًا في النسخ من البرامج
   * والمواقع) بيفضل PNG عمره ما بيتحول JPEG — إعادة الترميز JPEG هي اللي
   * كانت بتخلي حروف النص باهتة ومكسرة «والصورة مش بطبيعتها». لو مقاسه أكبر
   * من الحد بنصغّر الأبعاد بس، وبنرمزه PNG تاني — خسارة صفر. */
  const MAX_DIM = 3000;
  let { width, height } = img;
  if (width > MAX_DIM || height > MAX_DIM) {
    const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const isPng = file.type === "image/png";
  if (isPng) {
    // مقاسه زي ما هو وحجمه معقول → بيعدّي زي ما هو من غير أي لمسة
    if (width === img.width && height === img.height && file.size < 8_000_000) {
      return dataUrl;
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return dataUrl;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/png");
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.97);
}

/* ============ Image loading guarantees — حل مشكلة الصور اللي بتضيع ============ */

/** استنى صورة واحدة تخلص تحميل وفك ترميز بالكامل */
export function waitImgReady(im: HTMLImageElement, timeoutMs = 8000): Promise<void> {
  if (im.complete && im.naturalWidth > 0) {
    return im.decode().then(
      () => undefined,
      () => undefined
    );
  }
  return new Promise<void>((resolve) => {
    let done = false;
    const fin = () => {
      if (done) return;
      done = true;
      // فك الترميز النهائي — عشان القياسات تطلع مظبوطة 100%
      im.decode().then(
        () => resolve(),
        () => resolve()
      );
    };
    im.addEventListener("load", fin, { once: true });
    im.addEventListener("error", fin, { once: true });
    setTimeout(fin, timeoutMs);
  });
}

/** استنى كل الصور جوه عنصر تخلص — لازم قبل قياس الصفحات أو المعاينة أو التنزيل */
export async function waitForImages(el: HTMLElement | null): Promise<void> {
  if (!el) return;
  const imgs = Array.from(el.querySelectorAll("img"));
  if (!imgs.length) return;
  await Promise.all(imgs.map((im) => waitImgReady(im)));
}

/** تحويل أي مصدر صورة (http/https/blob) لـ dataURL ملك للبرنامج — الصورة تبقى مستقلة عمرها ما بتضيع */
const dataUrlCache = new Map<string, Promise<string | null>>();

export function fetchToDataUrl(src: string): Promise<string | null> {
  if (src.startsWith("data:")) return Promise.resolve(src);
  const cached = dataUrlCache.get(src);
  if (cached) return cached;
  const p = (async () => {
    try {
      const res = await fetch(src, { mode: "cors", cache: "force-cache" });
      if (!res.ok) return null;
      const blob = await res.blob();
      const okType =
        blob.type.startsWith("image/") ||
        /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(src);
      if (!okType) return null;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.onerror = () => reject(new Error("read fail"));
        r.readAsDataURL(blob);
      });
      return dataUrl;
    } catch {
      return null;
    }
  })();
  dataUrlCache.set(src, p);
  return p;
}

/** dataURL → File عشان تمر على نفس مسار ضغط الصور */
export async function dataUrlToFile(
  dataUrl: string,
  name = "image.png"
): Promise<File | null> {
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], name, { type: blob.type || "image/png" });
  } catch {
    return null;
  }
}

/* ============ أعلى جودة موجودة للصورة الملصوقة ============
 * لما تنسخ كلام فيه صور من موقع، الـ src اللي بيوصلك في الحافظة غالبًا
 * بيكون النسخة المصغّرة اللي كانت ظاهرة على الشاشة (thumbnail) — وبعدين
 * الصورة في المحرر بتطلع صغيرة وضعيفة «مش بطبيعتها». الأصلية الكاملة
 * بتكون مكانين:
 *  1) srcset — المتصفح بينسخه مع التحديد وفيه كل المقاسات، بنختار الأكبر
 *  2) لاحقة المقاس في آخر رابط جوجل وشركاه (=w530-h300 / =s320) —
 *     لما نشيلها الرابط بيرجّع الأصلية بالريزوليوشن الكامل
 * ببنى سلسلة مرشحين من الأقوى للأضعف: الأصلية بدون لاحقة ← أكبر srcset
 * ← نسخ srcset بدون لاحقة ← data-src ← الـ src الظاهر آخر احتياطي. */

/** شيل لاحقة المقاس من آخر رابط صورة (شكل روابط googleusercontent وغيرها):
 * .../ACg8ocK=w530-h300-p-k  →  .../ACg8ocK — بيرجّع الأصلية الكاملة.
 * بيرجّع null لو الرابط مش من النوع ده. */
export function stripImageUrlSizeSuffix(url: string): string | null {
  try {
    const u = new URL(url, "https://x.invalid");
    if (!/^https?:$/i.test(u.protocol)) return null;
    const m = u.pathname.match(
      /^(.*\/[^/=]+)=(?:[whs]\d+(?:-[whs]\d+)*)(?:-[a-z0-9]+)*$/i
    );
    if (m && m[1]) return u.origin + m[1];
    return null;
  } catch {
    return null;
  }
}

/** سلسلة مرشحي المصدر لصورة من HTML الحافظة — الأقوى الأول والـ src الظاهر آخر واحد */
export function imageSrcCandidates(el: Element, src: string): string[] {
  const out: string[] = [];
  const push = (u: string | null | undefined) => {
    if (!u) return;
    const t = u.trim();
    if (!t || !/^(data:|blob:|https?:)/i.test(t)) return;
    if (!out.includes(t)) out.push(t);
  };

  // مرشحين srcset — الأكبر مقاسًا الأول
  const srcsetEntries: { url: string; score: number }[] = [];
  for (const attr of ["srcset", "data-srcset"]) {
    const raw = el.getAttribute(attr) ?? "";
    if (!raw) continue;
    for (const part of raw.split(",")) {
      const seg = part.trim();
      if (!seg) continue;
      const m = seg.match(/^(\S+)(?:\s+([\d.]+)w|\s+([\d.]+)x)?$/i);
      if (!m) continue;
      const url = m[1]!;
      const w = m[2] ? parseFloat(m[2]) : NaN;
      const x = m[3] ? parseFloat(m[3]) : NaN;
      const score = Number.isFinite(w)
        ? w
        : Number.isFinite(x)
          ? x * 100_000 // كثافة عرض بدون مقاس معروف — نرتّبها بالكثافة
          : 0;
      srcsetEntries.push({ url, score });
    }
  }
  srcsetEntries.sort((a, b) => b.score - a.score);

  // 1) الأصلية بدون لاحقة المقاس (أقوى مرشح) — للـ src ولأكبر مرشحين srcset
  push(stripImageUrlSizeSuffix(src));
  for (const e of srcsetEntries.slice(0, 3)) push(stripImageUrlSizeSuffix(e.url));
  // 2) مرشحين srcset زي ما هم (المقاسات الكبيرة)
  for (const e of srcsetEntries) push(e.url);
  // 3) صور الـ lazy-loading الحقيقية لو الموقع سابها
  push(el.getAttribute("data-src"));
  push(el.getAttribute("data-original"));
  push(el.getAttribute("data-lazy-src"));
  // 4) الـ src الظاهر — آخر احتياطي، لو مفيش حاجة أعلى منه موجودة
  push(src);
  return out;
}

/* ============ فلتر الصور الوهمية من الحافظة ============
 * لما تنسخ نص من موقع أو برنامج، الـ HTML بيجي معاه بكسلات تتبع مخفية (1×1)
 * وأيقونات صغيرة — زمان كانت بتتزرع كصور ظاهرة في المستند «وانت أصلاً ملصقتهاش».
 * الفلتر ده بيميّز الصورة الحقيقية من القمامة دي. */
function isPhantomClipboardImage(im: Element): boolean {
  const style = (im.getAttribute("style") ?? "").replace(/\s+/g, "").toLowerCase();
  // مخفية بالستايل أو السمة — دي مش صورة للمستند أصلًا
  if (/display:\s*none/.test(style) || /visibility:\s*hidden/.test(style)) return true;
  if (im.hasAttribute("hidden")) return true;
  // أيقونة زخرفية من غير وصف = مش صورة حقيقية
  if (im.getAttribute("aria-hidden") === "true" && !(im.getAttribute("alt") ?? "").trim()) {
    return true;
  }
  // أبعاد صغيرة جدًا = بكسل تتبع أو أيقونة
  const px = (v: string | null): number => {
    if (!v) return NaN;
    const m = parseFloat(v);
    return Number.isFinite(m) ? m : NaN;
  };
  const attrW = px(im.getAttribute("width"));
  const attrH = px(im.getAttribute("height"));
  const cssW = px((style.match(/width:([\d.]+)px/) ?? [])[1] ?? null);
  const cssH = px((style.match(/height:([\d.]+)px/) ?? [])[1] ?? null);
  const ws = [attrW, cssW].filter((x) => Number.isFinite(x));
  const hs = [attrH, cssH].filter((x) => Number.isFinite(x));
  if (ws.length && hs.length && Math.max(...ws) <= 3 && Math.max(...hs) <= 3) return true;
  if (ws.length && Math.max(...ws) <= 2) return true;
  if (hs.length && Math.max(...hs) <= 2) return true;
  // dataURI صغيرة جدًا = جيف التتبع 1×1 وغيره
  const src = im.getAttribute("src") ?? "";
  if (src.startsWith("data:")) {
    if (/^data:image\/gif;base64,R0lGOD/i.test(src)) return true;
    if (src.length < 400) return true;
  }

  /* ---- أيقونات وشعارات جاية مع النسخ (زي أيقونة جوجل جنب النص) ----
   * المستخدم طلب صراحة: «وشيل ايقونة» — الأيقونات دي مش جزء من المستند.
   * بنميزها بـ: كلمات زي icon/logo في الكلاس أو المعرّف أو الوصف،
   * أو صور SVG (أغلبها شعارات وأيقونات)، أو مربع صغير من غير وصف. */
  const hint = `${im.getAttribute("class") ?? ""} ${im.getAttribute("id") ?? ""} ${im.getAttribute("alt") ?? ""} ${im.getAttribute("title") ?? ""} ${src}`
    .toLowerCase();
  if (
    /(^|[\s\-_.])(icon|icons|logo|favicon|sprite|emoji|avatar|badge|glogo|brand)([\s\-_.?]|$)/.test(
      hint
    )
  ) {
    return true;
  }
  const knownW = ws.length ? Math.max(...ws) : NaN;
  const knownH = hs.length ? Math.max(...hs) : NaN;
  // صور SVG = شعارات وأيقونات في أغلب الحالات — إلا لو كبيرة (رسمة حقيقية ≥ 200px)
  if (/\.svg(\?|#|$)/i.test(src) || /data:image\/svg\+xml/i.test(src)) {
    if (!(Number.isFinite(knownW) && knownW >= 200)) return true;
  }
  // مربع صغير (حتى 96px) = أيقونة/شعار/صورة رمزية — مش صورة حقيقية للمستند
  // (دي بتشيل أيقونة جوجل وغيرها لوهلة، حتى لو ليها وصف قصير)
  if (
    Number.isFinite(knownW) &&
    Number.isFinite(knownH) &&
    knownW <= 96 &&
    knownH <= 96 &&
    knownW / knownH > 0.6 &&
    knownW / knownH < 1.7
  ) {
    return true;
  }
  return false;
}

/* ============ اللصق المختلط بالترتيب — حل «كل الصور بتتجمع في الآخر» ============
 * زمان: بنلصق الكلام الأول وبعدين بنحط كل الصور ورا بعض في الآخر —
 * فالمستخدم كان يلاقي الصور كلها متجمععة تحت خالص مش في مكانها.
 * دلوقتي: بنمشي على HTML الحافظة بالترتيب بتاعه — كل صورة بتفضل في مكانها
 * وسط الكلام بالظبط زي ما كانت في الموقع اللي نسخ منها. */

export type ClipSegment =
  | { type: "text"; text: string; html?: string }
  | { type: "img"; src: string; best?: string; alts?: string[] }
  | { type: "math"; tex: string; display: boolean };

const CLIP_SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "HEAD",
  "TITLE",
  "META",
  "LINK",
  "SVG",
]);

/** تنضيف نص مقطوع من الحافظة: مسافات ومحارف خفية وسطور فاضية متراكمة */
function clipCleanText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t\u00A0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** وسوم البلوكات — حدود الفقرات اللي حواليها بنقسم عندها أجزاء اللصق */
const CLIP_BLOCK_RE =
  /^(P|DIV|UL|OL|LI|TABLE|THEAD|TBODY|TFOOT|TR|BLOCKQUOTE|PRE|H[1-6]|DL|DT|DD|SECTION|ARTICLE|HEADER|FOOTER|FIGURE|FIGCAPTION)$/;

/** بيتحول HTML الحافظة لسلسلة أجزاء بالترتيب: نص وصور نص وصور —
 * كل صورة حقيقية بتفضل في مكانها بالظبط، والصور الوهمية (بكسلات تتبع/أيقونات)
 * بتتحسب وتتشال.
 * ✅ النص بيتحفظ HTML كامل بعد تنضيف آمن (مش نص عادي زي زمان) —
 * فالخط الأصلي والألوان والمربعات الملونة اللي المستخدم نسخها بتفضل
 * زي ما هي بعد اللصق بالظبط (طلب المستخدم: «اللصق ما يغيرش الخط
 * والمربعات تتتحط في مربع»). وكل جزء معاه نص عادي احتياطي لو التنضيف رجع فاضي. */
export function clipboardHtmlToSegments(html: string): {
  segments: ClipSegment[];
  phantom: number;
} {
  const empty = { segments: [] as ClipSegment[], phantom: 0 };
  if (!html) return empty;
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const segments: ClipSegment[] = [];
    let phantom = 0;
    let bufH: string[] = []; // HTML الخام للجزء الحالي
    let bufT: string[] = []; // النص العادي الاحتياطي للجزء الحالي

    const flushText = () => {
      const rawHtml = bufH.join("").trim();
      const rawText = clipCleanText(bufT.join(""));
      bufH = [];
      bufT = [];
      if (!rawHtml && !rawText) return;
      if (rawHtml) {
        const clean = sanitizeClipboardHtml(rawHtml);
        if (clean.trim()) {
          // لو التنضيف طلّع أغلفة فاضية من غير أي كلام حقيقي جواها
          // (بقايا لف الصور اللي اتحطت segment لوحدها) — بنعتبرها فاضي
          const probe = document.createElement("div");
          probe.innerHTML = clean;
          const hasContent =
            (probe.textContent ?? "").trim().length > 0 ||
            probe.querySelector("img, .math-rendered") !== null;
          if (hasContent) {
            segments.push({ type: "text", html: clean, text: rawText });
            return;
          }
        }
      }
      if (rawText) segments.push({ type: "text", text: rawText });
    };

    /** وسم فتح العنصر بالأtributes بتاعته كله (الستايل جواه = المربعات والألوان) */
    const openTagOf = (el: Element): string => {
      const clone = el.cloneNode(false) as Element;
      const s = clone.outerHTML;
      const i = s.indexOf(">");
      return i > 0 ? s.slice(0, i + 1) : s;
    };

    const walkNode = (node: Node): void => {
      if (node.nodeType === Node.TEXT_NODE) {
        const v = node.nodeValue ?? "";
        bufT.push(v);
        bufH.push(escapeHtml(v));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as Element;
      if (CLIP_SKIP_TAGS.has(el.tagName)) return;
      if (el.tagName === "BR") {
        bufH.push("<br>");
        bufT.push("\n");
        return;
      }
      if (el.tagName === "HR") {
        // فاصل أفقبي — بنقطعه عندها عشان ما يلزقش جوه فقرة
        flushText();
        return;
      }
      if (el.tagName === "IMG") {
        const s = el.getAttribute("src") ?? "";
        if (!s || !/^(data:|blob:|https?:)/i.test(s)) return;
        // الصورة مخفية بالستايل = مش من شكل الصفحة اللي المستخدم شايفها
        if (isPhantomClipboardImage(el)) {
          phantom += 1;
          return;
        }
        // بنجيب أعلى جودة موجودة للصورة — الأصلية الكاملة بدل النسخة
        // المصغّرة اللي كانت ظاهرة على الشاشة (srcset/لاحقة مقاس جوجل)،
        // والـ src الظاهر بيفضل احتياطي لو الأعلى مانعش
        const cands = imageSrcCandidates(el, s);
        const best = cands.length > 0 && cands[0] !== s ? cands[0] : undefined;
        const alts = cands.filter((c) => c !== s && c !== best);
        flushText();
        segments.push({ type: "img", src: s, best, alts });
        return;
      }
      // معادلات المحرر: بناخد LaTeX بتاعها وسط الكلام بدل ما تتفكك نص مبعوج —
      // كده لصق كلام فيه معادلات وصور بيرجّع كل معادلة في مكانها بالظبط
      if (el.classList.contains("math-rendered")) {
        const tex = el.getAttribute("data-latex");
        if (tex) {
          flushText();
          segments.push({
            type: "math",
            tex,
            display: el.classList.contains("math-block"),
          });
          return;
        }
      }
      if (CLIP_BLOCK_RE.test(el.tagName)) {
        // بلوك — بنحفظ وسمه بالأtributes (الستايل = المربعات) ونكمل جواه
        bufT.push("\n");
        bufH.push(openTagOf(el));
        for (const child of Array.from(el.childNodes)) walkNode(child);
        bufH.push(`</${el.tagName.toLowerCase()}>`);
        bufT.push("\n");
        return;
      }
      // عنصر inline — لو مفيش جواه صور/معادلات بناخده كله بأكله (بالستايل بتاعه)
      if (!el.querySelector("img, .math-rendered")) {
        bufH.push(el.outerHTML);
        bufT.push(el.textContent ?? "");
        return;
      }
      // inline فيه صور جواه — نفكه ونكمل جواه عشان كل صورة تاخد مكانها
      bufH.push(openTagOf(el));
      for (const child of Array.from(el.childNodes)) walkNode(child);
      bufH.push(`</${el.tagName.toLowerCase()}>`);
    };

    for (const child of Array.from(doc.body.childNodes)) walkNode(child);
    flushText();
    return { segments, phantom };
  } catch {
    return empty;
  }
}

/* ============ Equation conversion (KaTeX) ============ */

const skipTags = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE"]);

interface MathPattern {
  re: RegExp;
  toTex: (m: RegExpExecArray) => string | null;
  display?: boolean;
}

const PATTERNS: MathPattern[] = [
  // $$...$$ display
  {
    re: /\$\$([\s\S]+?)\$\$/,
    toTex: (m) => m[1].trim() || null,
    display: true,
  },
  // \[...\] display
  {
    re: /\\\[([\s\S]+?)\\\]/,
    toTex: (m) => m[1].trim() || null,
    display: true,
  },
  // $...$ inline
  {
    re: /\$([^$\n]+?)\$/,
    toTex: (m) => m[1].trim() || null,
  },
  // \(...\) inline
  {
    re: /\\\((.+?)\\\)/,
    toTex: (m) => m[1].trim() || null,
  },
];

const SIMPLE_PATTERNS: MathPattern[] = [
  // \frac{a}{b}
  {
    re: /\\frac\{([^{}]+)\}\{([^{}]+)\}/,
    toTex: (m) => `\\frac{${m[1]}}{${m[2]}}`,
  },
  // \sqrt{x} or sqrt(x)
  {
    re: /\\?sqrt\{([^{}]+)\}|\\?sqrt\(([^()]+)\)/,
    toTex: (m) => `\\sqrt{${m[1] ?? m[2]}}`,
  },
  // x^2, H_2O, a_{n+1}, x^(n+1), x_12 ...
  {
    re: /\b([A-Za-z][A-Za-z0-9]*)((?:[_^]\{?[A-Za-z0-9+\-]+\}?)+)([A-Za-z0-9]*)\b/,
    toTex: (m) => {
      const parts: string[] = [];
      const re = /([_^])\{([^}]+)\}|([_^])([A-Za-z0-9+\-]+)/g;
      let mm: RegExpExecArray | null;
      while ((mm = re.exec(m[2]))) {
        const sign = mm[1] ?? mm[3];
        const val = mm[2] ?? mm[4];
        parts.push(`${sign}{${val}}`);
      }
      if (!parts.length) return null;
      return `${m[1]}${parts.join("")}${m[3] ?? ""}`;
    },
  },
  // رموز لاتكس شائعة: أسهم وعلامات مقارنة ودوال — \Rightarrow بقت سهم حقيقي بدل نص خام
  {
    re: /\\(Rightarrow|rightarrow|leftarrow|Leftarrow|leftrightarrow|Leftrightarrow|longrightarrow|Longrightarrow|therefore|because|mapsto|to|neq|ne|leq|le|geq|ge|approx|equiv|sim|simeq|cong|propto|infty|pm|mp|times|div|cdot|circ|bullet|degree|ldots|cdots|dots|in|notin|ni|subset|subseteq|supset|supseteq|cup|cap|emptyset|varnothing|forall|exists|nexists|neg|land|lor|oplus|otimes|perp|parallel|nparallel|mid|nmid|angle|measuredangle|triangle|square|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|varpi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|sum|prod|coprod|int|iint|iiint|oint|bigcup|bigcap|bigoplus|bigotimes|lim|limsup|liminf|sup|inf|max|min|log|ln|lg|exp|sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|det|dim|deg|gcd|arg|ker|hom|coker)(?![a-zA-Z])/,
    toTex: (m) => m[1],
  },
];

/**
 * بنرنذر كل المعادلات بـ displaystyle عشان الكسور تطلع حقيقية وكبيرة
 * (بسط فوق ومقام تحت) زي اللي في الصور بالظبط — مش مكرمشة في سطر واحد.
 * لو كاتكس لسه بيتحمل في الخلفية: شكل مؤقت شيك بالـLaTeX الخام
 * (.math-pending) وبيه data-latex — وupgradePendingMath بتقلبه
 * للشكل الحقيقي أول ما المكتبة تخلص.
 */
export function renderTexToHtml(tex: string, display = false): string {
  if (katexLib) {
    try {
      return katexLib.renderToString(`\\displaystyle ${tex}`, {
        throwOnError: false,
        displayMode: false,
        output: "html",
      });
    } catch {
      return `<span style="color:#b91c1c">${escapeHtml(tex)}</span>`;
    }
  }
  return `<span class="math-pending" dir="ltr" contenteditable="false" data-latex="${escapeHtml(tex)}" data-pending-display="${display ? "1" : "0"}">${escapeHtml(tex)}</span>`;
}

/**
 * بيستبدل معادلات الانتظار (اللي اتعملت قبل ما كاتكس يخلص تحميل)
 * بشكلها الحقيقي — بيرجّع عدد اللي اتغير فعلاً.
 */
export function upgradePendingMath(root: HTMLElement): number {
  if (!katexLib) return 0;
  const pend = root.querySelectorAll<HTMLElement>(".math-pending[data-latex]");
  if (pend.length === 0) return 0;
  let n = 0;
  pend.forEach((el) => {
    const tex = el.getAttribute("data-latex") ?? "";
    if (!tex) return;
    const display = el.getAttribute("data-pending-display") === "1";
    const holder = document.createElement("div");
    holder.innerHTML = buildMathSpan(tex, display);
    const nu = holder.firstElementChild;
    if (nu) {
      el.replaceWith(nu);
      n += 1;
    }
  });
  return n;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildMathSpan(tex: string, display = false): string {
  const html = renderTexToHtml(tex, display);
  // dir="ltr" عشان العربية متلخبطش ترتيب المعادلة
  return `<span class="math-rendered${display ? " math-block" : ""}" dir="ltr" contenteditable="false" data-latex="${escapeHtml(tex)}">${html}</span>`;
}

/** Convert raw equation text inside the editor to rendered KaTeX math. */
export function convertEquationsInRoot(
  root: HTMLElement,
  simple = true
): number {
  // دمج العقد النصية المتقطعة — علامة $ الواحدة لازم تلاقي شريكتها في نفس العقدة
  root.normalize();
  let count = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = (node as Text).parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest(".math-rendered")) return NodeFilter.FILTER_REJECT;
      if (skipTags.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    textNodes.push(current as Text);
    current = walker.nextNode();
  }

  const allPatterns = simple ? [...PATTERNS, ...SIMPLE_PATTERNS] : PATTERNS;

  for (const node of textNodes) {
    let text = node.nodeValue ?? "";
    if (!text.trim()) continue;

    let guard = 0;
    let matched = true;
    while (matched && guard < 50) {
      guard += 1;
      matched = false;

      let best: { index: number; len: number; tex: string; display: boolean } | null =
        null;

      for (const p of allPatterns) {
        const re = new RegExp(p.re.source, p.re.flags.includes("g") ? p.re.flags : p.re.flags + "g");
        let m: RegExpExecArray | null;
        while ((m = re.exec(text))) {
          if (m[0].length === 0) break;
          const tex = p.toTex(m);
          if (tex) {
            if (!best || m.index < best.index) {
              best = { index: m.index, len: m[0].length, tex, display: !!p.display };
            }
            break; // first match of this pattern only (earliest scanning)
          }
        }
      }

      if (!best) break;
      matched = true;
      count += 1;

      const before = text.slice(0, best.index);
      const after = text.slice(best.index + best.len);
      const span = document.createElement("span");
      span.innerHTML = buildMathSpan(best.tex, best.display);
      const mathEl = span.firstElementChild as HTMLElement;

      if (before) node.parentNode?.insertBefore(document.createTextNode(before), node);
      node.parentNode?.insertBefore(mathEl, node);
      text = after;

      if (!after) {
        node.parentNode?.removeChild(node);
        break;
      }
      node.nodeValue = after;
    }
  }

  // شيل علامات $ اليتيمة اللي جنب معادلات محوّلة (بواقي قديمة بتخلي المعادلة متشقلة)
  const orphanWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const orphans: Text[] = [];
  let on: Node | null;
  while ((on = orphanWalker.nextNode())) {
    const t = on as Text;
    const v = (t.nodeValue ?? "").trim();
    if (v !== "$" && v !== "$$") continue;
    const pe = t.previousElementSibling ?? t.parentElement?.previousElementSibling ?? null;
    const ne = t.nextElementSibling ?? t.parentElement?.nextElementSibling ?? null;
    if (
      (pe && pe.classList.contains("math-rendered")) ||
      (ne && ne.classList.contains("math-rendered"))
    ) {
      orphans.push(t);
    }
  }
  orphans.forEach((t) => t.remove());

  // المعادلات بتفضل في جمب الكلام (inline) زي الصورة المرجعية بالظبط — من غير توسيط
  // ولا سطر منفصل لوحدها.

  return count;
}

/* ============ PDF file → page images (pdf.js) ============ */

export interface PdfPageImage {
  page: number;
  count: number;
  dataUrl: string;
}

let pdfjsLibPromise: Promise<typeof import("pdfjs-dist")> | null = null;

/** محرك pdfjs — متاح لأي وحدة محتاجاه (الرفع + محوّل الملفات) */
export async function getPdfjs() {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = import("pdfjs-dist").then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      return lib;
    });
  }
  return pdfjsLibPromise;
}

/** الملف متأمن بباسورد — `wrong` معناها إن الباسورد اللي المستخدم كتبه غلط،
 * وغير كده معناها إن الملف محتاج باسورد أصلاً ومحدش كتب واحد */
export class PdfPasswordError extends Error {
  wrong: boolean;
  constructor(wrong: boolean) {
    super(wrong ? "incorrect pdf password" : "pdf password required");
    this.name = "PdfPasswordError";
    this.wrong = wrong;
  }
}

/** صفحة بديلة بيضا عليها رقم الصفحة — بتتحط لو صفحة معينة فشلت في العرض
 * عشان صفحة واحدة تقيلة (سكان بدقة عالية) ما تكسرش رفع الملف كله */
function blankPageDataUrl(n: number, total: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = 1300;
  canvas.height = 1840; // نسبة A4 تقريبًا
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#9333ea";
    ctx.font = "bold 52px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`صفحة ${n} من ${total}`, canvas.width / 2, canvas.height / 2 - 10);
    ctx.fillStyle = "#71717a";
    ctx.font = "30px sans-serif";
    ctx.fillText(
      "المتصفح معرفش يعرض الصفحة دي — باقي الصفحات طالعة عادي",
      canvas.width / 2,
      canvas.height / 2 + 60
    );
  }
  const url = canvas.toDataURL("image/jpeg", 0.85);
  canvas.width = 0;
  canvas.height = 0;
  return url;
}

/** Render every page of a PDF file into JPEG data URLs (client-side).
 * `password` اختياري — للملفات المتأمنة بباسورد (بنحاول تاني بيه بعد ما المستخدم يكتبه)
 * محصّنة للملفات الضخمة (30MB+ وسكان الدقة العالية):
 * - جودة متكيفة: الملفات الكبيرة بتترندر بدقة أقل شوية عشان الذاكرة تتحمل
 * - كل صفحة بتحمي نفسها: صفحة بايظة بتتحط مكانها صفحة بديلة والملف يكمل
 * - نفكة للحدث بين الصفحات: الذاكرة تتنفس والسبينر يفضل شغال على الأجهزة الضعيفة */
export async function pdfToPageImages(
  file: File,
  onProgress?: (done: number, total: number) => void,
  password?: string
): Promise<PdfPageImage[]> {
  const pdfjs = await getPdfjs();
  const buf = await file.arrayBuffer();
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buf),
      ...(password ? { password } : {}),
    }).promise;
  } catch (err) {
    // نميّز الملفات المتأمنة بباسورد — عشان الحوار يطلب الباسورد بدل رسالة فشل عامة
    // (كود 2 = باسورد اتكتب وغلط، كود 1 = مفيش باسورد خالص)
    if (err && typeof err === "object" && (err as { name?: string }).name === "PasswordException") {
      throw new PdfPasswordError((err as { code?: number }).code === 2);
    }
    throw err;
  }
  const total = doc.numPages;
  const out: PdfPageImage[] = [];

  // جودة متكيفة: ملف ضخم أو صفحات كتير = دقة أقل شوية (الفرق مش محسوس والذاكرة بترتاح)
  const bigFile = file.size > 12 * 1024 * 1024 || total > 50;
  const TARGET_W = bigFile ? 1050 : 1300; // px width for each rendered page
  const JPEG_Q = bigFile ? 0.82 : 0.9;

  for (let n = 1; n <= total; n += 1) {
    let dataUrl = "";
    try {
      const page = await doc.getPage(n);
      const vp0 = page.getViewport({ scale: 1 });
      const scale = TARGET_W / vp0.width;
      const vp = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
      }
      dataUrl = canvas.toDataURL("image/jpeg", JPEG_Q);
      // فضي ذاكرة الكانفس فورًا — أهم حاجة مع ملفات السكان الكبيرة
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    } catch (pageErr) {
      // الصفحة دي مش راضية تترندر — منكسرش: صفحة بديلة وناكمل الباقي عادي
      console.error(`pdf page ${n} render failed:`, pageErr);
      dataUrl = blankPageDataUrl(n, total);
      try {
        const bad = await doc.getPage(n);
        bad.cleanup();
      } catch {
        /* ignore */
      }
    }
    out.push({
      page: n,
      count: total,
      dataUrl,
    });
    onProgress?.(n, total);
    // نفكة صغير للحدث بين كل صفحة — عشان الـUI ميتجمدش والذاكرة تتفرغ
    await new Promise((r) => setTimeout(r, 0));
  }

  await doc.destroy();
  return out;
}

/* ============ تنزيل صفحات الـ PDF على الجهاز من حوار الرفع ============ */

/** تنظيف اسم الملف الأصلي عشان يبقى اسم أمر تنزيل سليم على أي نظام */
function safeFileBase(name: string): string {
  const base = (name || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.\s]+$/, "");
  return (base || "ملف").slice(0, 60);
}

/* ✅ نفكة للواجهة مش بتتأثر بتهنيج التابات الخلفية — بتسيب الأحداث واللمسات تشتغل */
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

/** فسحة حقيقية تسمح للواجهة ترسم وتستقبل لمسات المستخدم بين خطوات التنزيل */
async function breathe(ms = 24): Promise<void> {
  await yieldToUI();
  if (document.visibilityState === "visible") {
    await new Promise((r) => setTimeout(r, ms));
  }
}

/** تفعيل تنزيل ملف واحد على الجهاز — لينك مؤقت بيتعمل ويتمسح بعد الكليك */
function triggerFileDownload(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** تنزيل صفحات الملف صور لوحدها على جهاز المستخدم — كل صفحة ملف مستقل.
 * كل ملف باسم «اسم الملف-صفحة-رقم الصفحة الأصلي» من غير أصفار زيادة
 * (صفحة 9 بتنزل «صفحة-9» مش «صفحة-09» — طلب المستخدم)، والتنزيل
 * صفحة ورا التانية بالترتيب عشان الملفات توصل في فولدر التنزيلات مرتبة.
 * التنزيل واحد ورا التاني بفسحة صغيرة — المتصفحات بتطلب إذن التنزيل المتعدد
 * ومش بتنزّل عشرات الملفات في نفس اللحظة. */
export async function downloadPageImagesAsFiles(
  imgs: PdfPageImage[],
  fileName: string,
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const base = safeFileBase(fileName);
  let done = 0;
  /* ✅ تنزيل أسرع بكتير: تحميل بيانات كل صورة بيبدأ بدري بالتوازي (4 ورا بعض)
   * طول ما التنزيل ماشي — بدل ما ننزل صورة ونستنى بياناتها تجهز وننزل اللي
   * بعدها، فالانتظار بين كل ملف بيقل والترتيب زي ما هو بالظبط */
  let nextFetch = 0;
  const AHEAD = 4;
  const pending: Promise<Blob | null>[] = [];
  const startFetch = (): void => {
    const im = imgs[nextFetch]!;
    nextFetch += 1;
    pending.push(
      fetch(im.dataUrl)
        .then((r) => r.blob())
        .catch(() => null)
    );
  };
  while (nextFetch < Math.min(imgs.length, AHEAD)) startFetch();
  for (let i = 0; i < imgs.length; i += 1) {
    const im = imgs[i]!;
    const blob = await pending.shift()!;
    if (blob) {
      // اسم من غير أصفار زيادة — صفحة 9 تنزل «صفحة-9» مش «صفحة-09»
      triggerFileDownload(blob, `${base}-صفحة-${im.page}.jpg`);
    } else {
      // صفحة واحدة فشلت — منكسرش: نكمل الباقي عادي
      console.error(`download page image ${im.page} failed`);
    }
    done += 1;
    onProgress?.(done, imgs.length);
    if (nextFetch < imgs.length) startFetch();
    // فسحة قصيرة بين التنزيلات — كفاية عشان المتصفح ما يحجبش التنزيل المتعدد
    // (كانت 240ms — بتطوّل التنزيل بلا داعي؛ الملفات نفسها جاهزة مسبقًا)
    if (i + 1 < imgs.length) await breathe(110);
  }
  return done;
}

/** تنزيل مجموعة صفحات كملف PDF واحد مجمّع — كل صفحة داخل الملف بمقاسها
 * الأصلي بالظبط (بنقرا مقاس الصورة الحقيقي) — مفيش تمدید ولا قص ولا تشويه.
 * ✅ التجميع كله بيحصل جوه Web Worker — مفيش تهنيج ولا تعليق للبرنامج
 * مهما كان عدد الصفحات، والمقاس بيتقرا من هيدر الـJPEG في ميكروثواني
 * (من غير فك ترميز ولا كانفاس — أسرع بكتير من الطريقة القديمة). */
export async function downloadPagesAsMergedPdf(
  imgs: PdfPageImage[],
  fileName: string,
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  const { PdfDownloadJob } = await import("./pdf-job");
  const base = safeFileBase(fileName);
  const job = await PdfDownloadJob.create();
  for (let i = 0; i < imgs.length; i += 1) {
    const im = imgs[i]!;
    const buf = await (await fetch(im.dataUrl)).arrayBuffer();
    // مقاس الصفحة = مقاس الصورة الحقيقي × 0.75 (96dpi بكسل → 72pt)
    const dim =
      parseJpegSize(new Uint8Array(buf)) ?? { w: 1300, h: 1840, comp: 3 };
    const wPt = Math.max(1, Math.round(dim.w * 0.75));
    const hPt = Math.max(1, Math.round(dim.h * 0.75));
    // الصورة بتغطي الصفحة كلها بمقاسها بالظبط — عرضي أو طولي زي ما هي
    await job.addPage({
      jpeg: buf,
      xPt: 0,
      yTopPt: 0,
      wPt,
      hPt,
      dim,
    });
    onProgress?.(i + 1, imgs.length);
    // فسحة صغيرة عشان إشعار التقدم يوصل للشاشة — الشغل التقيل كله في الـWorker
    await breathe(8);
  }
  const first = imgs[0]?.page ?? 1;
  const last = imgs[imgs.length - 1]?.page ?? first;
  // الاسم زي ما المستخدم طلبه بالظبط: «اسم الملف- من صفحة 3 الي 5»
  // ومن غير أصفار زيادة في الأرقام
  const name =
    first === last
      ? `${base}- صفحة ${first}.pdf`
      : `${base}- من صفحة ${first} الي ${last}.pdf`;
  await job.finishAndDownload(name);
}

/* ============ misc ============ */

/** إدراج HTML موثوق بأي حجم — DOM API مباشر بدل execCommand اللي بيفشل صامت
 * مع الـ HTML الضخم (60+ صورة).
 * ✅ بيتدرج عند الكيرت بتاع المستخدم نفسه — مش في آخر المستند زي زمان
 * (ده كان سبب «الكلام متلغبط»: نص وصور ملصوقين كانوا بيروحوا في آخر المستند).
 * ✅ لو الكيرت جوه فقرة بيقسمها: الكلام اللي بعد الكيرت يروح فقرة جديدة
 * بعد المحتوى المدرج — فالصور والفقرات مش بتتحبس جوه فقرة واحدة.
 * ✅ لو الكيرت جوه بلوك PDF مرفوع بيدرّج بعد البلوك مش جواه.
 * ✅ بيرجع العناصر اللي اتدرجت، وبيحط الكيرت في المكان الطبيعي بعدها:
 * جوه الفقرة الفاضية تحت الصورة (تكتب تحت الصورة على طول) أو آخر النص المدرج. */
export function insertHtmlReliably(content: HTMLElement, html: string): Node[] {
  content.focus();
  const doc = content.ownerDocument;
  const sel = window.getSelection();
  const frag = doc.createRange().createContextualFragment(html);
  const inserted: Node[] = Array.from(frag.childNodes);

  // 1) نقطة الإدراج: اختيار المستخدم الحالي لو موجود جوه المحرر — وإلا آخر المستند
  let range: Range;
  if (sel && sel.rangeCount > 0 && content.contains(sel.anchorNode)) {
    range = sel.getRangeAt(0);
  } else {
    range = doc.createRange();
    range.selectNodeContents(content);
    range.collapse(false);
  }
  if (!range.collapsed) range.deleteContents();

  // 2) لو الكيرت جوه بلوك صور PDF/صفوف صور — الإدراج يروح بعد البلوك نفسه مش جواه
  {
    let n: Node | null = range.startContainer;
    if (n && n.nodeType === Node.TEXT_NODE) n = n.parentNode;
    while (n && n !== content) {
      const el = n as HTMLElement;
      if (el.classList?.contains("pdf-block") || el.classList?.contains("img-row")) {
        const afterShell = doc.createRange();
        afterShell.setStartAfter(el);
        afterShell.collapse(true);
        range = afterShell;
        break;
      }
      n = n.parentNode;
    }
  }

  // 3) لو الكيرت جوه فقرة (p/h/li) بنقسمها عند الكيرت عشان المحتوى الجديد
  //    ميتحبسش جواها — ده كان بيلخبط ترتيب الكلام وشكل الصور
  let block: HTMLElement | null = null;
  {
    let n: Node | null = range.startContainer;
    if (n && n.nodeType === Node.TEXT_NODE) n = n.parentNode;
    while (n && n !== content) {
      const el = n as HTMLElement;
      if (el.classList?.contains("pdf-block") || el.classList?.contains("img-row")) break;
      if (
        el.parentElement === content &&
        /^(P|H1|H2|H3|H4|H5|LI|BLOCKQUOTE)$/.test(el.tagName)
      ) {
        block = el;
        break;
      }
      n = n.parentNode;
    }
  }

  if (!block) {
    range.insertNode(frag);
  } else {
    const tail = doc.createRange();
    tail.setStart(range.startContainer, range.startOffset);
    tail.setEndAfter(block);
    let tailFrag: DocumentFragment | null = null;
    try {
      tailFrag = tail.extractContents();
    } catch {
      tailFrag = null;
    }
    const marker = doc.createTextNode("");
    content.insertBefore(marker, block.nextSibling);
    content.insertBefore(frag, marker);
    const hasTail =
      !!tailFrag &&
      ((tailFrag.textContent ?? "").trim() !== "" ||
        tailFrag.querySelector("img, .math-rendered") !== null);
    if (hasTail && tailFrag) {
      // الكلام اللي كان بعد الكيرت يرجع فقرة جديدة بعد المحتوى المدرج
      const holder = doc.createElement(block.tagName === "LI" ? "li" : "p");
      holder.appendChild(tailFrag);
      content.insertBefore(holder, marker);
    } else if (
      !(block.textContent ?? "").trim() &&
      !block.querySelector("img, .math-rendered")
    ) {
      block.remove(); // الفقرة فضلت فاضية عند التقسيم — ننضفها
    }
    marker.remove();
  }

  // 4) الكيرت في المكان الطبيعي بعد الإدراج:
  //    - آخر حاجة اتدرجت فقرة فاضية (زي اللي تحت الصورة) → الكيرت جواها تكتب على طول
  //    - آخر حاجة فقرة فيها كلام → الكيرت في آخرها يكمل كتابة
  //    - غير كده → بعد آخر عنصر اتدرج
  if (inserted.length) {
    try {
      const last = inserted[inserted.length - 1]!;
      const after = doc.createRange();
      const lastEl =
        last.nodeType === Node.ELEMENT_NODE ? (last as HTMLElement) : null;
      if (
        lastEl &&
        lastEl.tagName === "P" &&
        (lastEl.textContent ?? "").trim() === "" &&
        !lastEl.querySelector("img")
      ) {
        after.setStart(lastEl, 0);
      } else if (lastEl && lastEl.tagName === "P") {
        after.setStart(lastEl, lastEl.childNodes.length);
      } else {
        after.setStartAfter(last);
      }
      after.collapse(true);
      sel?.removeAllRanges();
      sel?.addRange(after);
    } catch {
      /* ignore */
    }
  }
  return inserted;
}

export function htmlToPlainText(html: string): string {
  const div = document.createElement("div");
  div.innerHTML = html;
  const mathEls = div.querySelectorAll(".math-rendered");
  mathEls.forEach((el) => {
    const tex = el.getAttribute("data-latex") ?? "";
    el.replaceWith(` ${tex} `);
  });
  return (div.textContent ?? "").replace(/\s+/g, " ").trim();
}

/* ============ ترتيب النص — حل «الكلام مش مترتب ومتلغبط» ============
 * لما تنسخ من PDF (زي كتب الرياضيات) السطور بتتجي مقطوعة في نص الجملة
 * وترتيبها بوظ. المحرك ده بيجمع السطور المقطوعة تاني في فقرات طبيعية. */

const ORGANIZE_TERMINAL = /[.؟!…؛:][)\]}'"»”’]*$/;
const ORGANIZE_LIST = /^(?:[-–—•*▪◦○●]|\(?[0-9٠-٩]{1,3}[.)]|[أ-ي]\))/;

/** السطر ده بداية نقطة/قائمة؟ */
function orgIsListStart(s: string): boolean {
  return ORGANIZE_LIST.test(s.trim());
}

/** الجملة خلصت؟ (ينتهي بعلامة ترقيم نهائية بعد قوس/إقفال) */
function orgEndsTerminal(s: string): boolean {
  return ORGANIZE_TERMINAL.test(s.trim());
}

/** تنضيف سطر من محارف PDF الضارة والمسافات الزيادة */
function orgCleanLine(l: string): string {
  return l
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, "")
    .replace(/[ \t\u00A0]+/g, " ")
    .trim();
}

/** ترتيب نص خام: بيرجع فقرات نظيفة — السطر المقطوع بيتلحق بسطر اللي قبله
 * والجملة المكتملة بتبدأ فقرة جديدة، والنقط بتفضل سطور مستقلة. */
export function organizePlainText(text: string): string[] {
  const lines = text.split("\n").map(orgCleanLine);
  const paras: string[] = [];
  let buf = "";
  const flush = () => {
    if (buf) {
      paras.push(buf);
      buf = "";
    }
  };
  for (const line of lines) {
    if (!line) {
      flush();
      continue;
    }
    if (orgIsListStart(line)) {
      flush();
      paras.push(line);
      continue;
    }
    if (!buf) {
      buf = line;
      continue;
    }
    if (orgEndsTerminal(buf)) {
      flush();
      buf = line;
    } else {
      buf += " " + line;
    }
  }
  flush();
  return paras;
}

/** نفس الترتيب بس بيرجع HTML جاهز للإدراج في المحرر */
export function organizePlainTextToHtml(text: string): string {
  const paras = organizePlainText(text);
  if (!paras.length) return `<p>${escapeHtml(text.trim())}</p>`;
  return paras.map((p) => `<p>${escapeHtml(p)}</p>`).join("");
}

/** بلوك فيه صور/معادلات/جداول؟ — دول منقدرش نلمسه عشان ما نخربش حاجة */
function orgBlockIsRich(el: HTMLElement): boolean {
  return !!el.querySelector(
    "img, table, .math-rendered, .pdf-block, .img-block, .img-row, .pdf-img-wrap, .pdf-note, .pdf-annot"
  );
}

/** بلوك محمي من أي ترتيب (داخل ملاحظات PDF أو صور)؟ */
function orgIsProtected(el: Element): boolean {
  return !!el.closest(
    ".pdf-block, .doc-header, .img-block, .img-row, .pdf-img-wrap, .pdf-annot, .math-rendered"
  );
}

/** قفل أغلفة الصور — contenteditable=false عشان الكلام ما يقدرش يتحبس جواها.
 * ده كان سبب «الكلام مش مترتب ومتلغبط»: اللصق جوه غلاف صورة كان بيخلي
 * الفقرات تتسحق جوه الديف بتاع الصورة بدل ما يفضلوا فقرات مستقلة. */
export function hardenImageShells(root: HTMLElement): void {
  root
    .querySelectorAll<HTMLElement>(".img-block, .img-row, .img-cell, .pdf-img-wrap")
    .forEach((n) => {
      if (n.getAttribute("contenteditable") !== "false") {
        n.setAttribute("contenteditable", "false");
      }
    });
}

/** تنظيف كلاسات قديمة من وضع عرض PDF اتشال من البرنامج — كانت بتتحفظ
 * في مستندات زمان، وبدونها الصور والصفحات ترجع تتصرّف زي أي عنصر عادي
 * في المحرر (تحديد ومقاس ومسح) بدل ما تفضل شايل كلاس ميت مالوش أي تأثير. */
export function stripLegacyCleanViewClasses(root: HTMLElement): number {
  let n = 0;
  root.querySelectorAll<HTMLElement>(".img-plain, .pdf-tight").forEach((el) => {
    el.classList.remove("img-plain", "pdf-tight");
    n += 1;
  });
  return n;
}

/** هامش لزقة الصور القديم (-50px) كان بيعوّض حشو الورقة القديم 58px عشان
 * الصورة تفضل لازقة في الحافة — الحشو بقى صغير من أصله (3px)، فالهامش
 * القديم لو فضل موجود هيخلي الصورة تطلع بره الورقة خالص. بنصلحه لـ 0px
 * عند فتح أي مستند قديم (نفس شكل «لازقة في الجنب بمسافة صغيرة أوي»). */
export function normalizeLegacyFloatMargins(root: HTMLElement): number {
  let n = 0;
  root
    .querySelectorAll<HTMLElement>('[style*="-50px"]')
    .forEach((el) => {
      let touched = false;
      if ((el.style.marginLeft || "").trim() === "-50px") {
        el.style.marginLeft = "0px";
        touched = true;
      }
      if ((el.style.marginRight || "").trim() === "-50px") {
        el.style.marginRight = "0px";
        touched = true;
      }
      if (touched) n += 1;
    });
  return n;
}

/** مفتاح الحالة بتاع وضع عرض PDF اتشال من البرنامج — بينضف من التخزين
 * المحلي عند فتح البرنامج عشان مفيش أي أثر قديم يفضل راكد عند المستخدم. */
export function purgeLegacyCleanViewStorage(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem("ar-doc-editor.clean-view");
  } catch {
    /* ignore */
  }
}

/** فقرة فاضية قابلة للكتابة في آخر المحرر لو آخر عنصر صورة/بلوك غير قابل للكتابة.
 * من غيرها الكيرت مش بينزل تحت آخر صورة خالص («مش عارف أكتب تحت الصورة»)
 * لأن آخر عنصر في المحرر يبقى contenteditable=false والمتصفح مش لاقي مكان للكيرت. */
export function ensureTrailingParagraph(root: HTMLElement): void {
  const last = root.lastElementChild as HTMLElement | null;
  if (!last) return; // المستند فاضي — الكتابة شغالة عادي
  if (last.tagName === "P" || last.tagName === "DIV") return; // فقرة عادية — تمام
  if (last.getAttribute("contenteditable") !== "false") return;
  const p = root.ownerDocument.createElement("p");
  p.appendChild(root.ownerDocument.createElement("br"));
  root.appendChild(p);
}

/* ============================================================
 * المساحة اللي تحت كل صورة للكتابة — من غير أي مربع داير بالظبط
 * (المستخدم طلب: «سيب مسافة تحت كل صورة أقدر أكتب فيها ومش عاوز مربع فاضي»)
 * كل صورة PDF بيتحط بعدها فقرة فاضية عادية بيتكتب فيها زي أي كلام،
 * ومستندات زمان (المربعات المتقطعة والملاحظات اللي كانت على الصورة)
 * بتتحول لفقرات تحت الصورة كمان — الكلام بيفضل محفوظ بس مكانه بقى تحت.
 * ============================================================ */

/** فيه كتابة حقيقية جوه العنصر ده؟ (نص ولا صورة ولا معادلة) */
function hasRealContent(el: HTMLElement): boolean {
  return (
    (el.textContent ?? "").trim() !== "" || !!el.querySelector("img, .math-rendered")
  );
}

/** فقرة كتابة جديدة فاضية (المسافة اللي تحت الصورة) */
export function makeGapParagraph(docRef: Document): HTMLParagraphElement {
  const p = docRef.createElement("p");
  p.appendChild(docRef.createElement("br"));
  return p;
}

/** بيجيب فقرة الكتابة اللي تحت البلوك — الفقرة اللي على طول بعده لو هي P.
 * الفقرة دي جزء من البلوك: بتتحرك معاه لما تسحبه (شوف محرك السحب تحت). */
export function gapParagraphOf(block: HTMLElement): HTMLParagraphElement | null {
  const nx = block.nextElementSibling;
  return nx && nx.tagName === "P" ? (nx as HTMLParagraphElement) : null;
}

/** نقل محتوى ملاحظة قديمة لفقرة تحت البلوك — بيدمج مع الفقرة الموجودة لو فيه */
function moveNoteContentToParagraph(block: HTMLElement, note: HTMLElement): void {
  const doc = block.ownerDocument;
  if (!hasRealContent(note)) return;
  // الفقرة اللي بعد البلوك أصلا؟ — ندمج الكلام فيها من غير ما نضاعف السطور
  let p = gapParagraphOf(block);
  if (!p) {
    p = makeGapParagraph(doc);
    block.insertAdjacentElement("afterend", p);
  }
  const kids = Array.from(note.childNodes);
  if ((p.textContent ?? "").trim() !== "" && kids.length) {
    p.appendChild(doc.createElement("br"));
  }
  for (const k of kids) p.appendChild(k);
}

/** تحويل بقايا المستندات القديمة لشكل المسافة الجديدة تحت الصور:
 * - المربعات المتقطعة القديمة (.pdf-note) اللي كانت تحت الصورة → فقرة تحت الصورة
 * - ملاحظات الكتابة اللي كانت فوق الصورة (.pdf-annot) → فقرة تحت الصورة كمان
 * الفاضي بيتشال خالص — مفيش أي مربع فاضي يفضل عالق في المستند.
 * بترجع عدد العناصر اللي اتعامل معاها. */
export function migrateImageNotesToParagraphs(root: HTMLElement): number {
  let n = 0;
  // ملاحظات على الصورة (من نسخة قديمة) — بتتنقل لفقرة تحت بلوك الصورة
  root.querySelectorAll<HTMLElement>(".pdf-annot").forEach((a) => {
    const wrap = a.closest(".pdf-img-wrap");
    const block = (wrap?.closest(".pdf-block") as HTMLElement | null) ?? wrap?.parentElement ?? null;
    const x = a.nextElementSibling;
    a.remove();
    if (x && x.classList.contains("pdf-annot-x")) x.remove();
    n += 1;
    if (block) moveNoteContentToParagraph(block, a);
  });
  root.querySelectorAll<HTMLElement>(".pdf-annot-x").forEach((x) => {
    x.remove();
    n += 1;
  });
  // المربعات المتقطعة اللي كانت تحت الصور — بقت فقرة كتابة عادية تحت الصورة
  root.querySelectorAll<HTMLElement>(".pdf-block > .pdf-note").forEach((note) => {
    const block = note.parentElement as HTMLElement;
    note.remove();
    n += 1;
    moveNoteContentToParagraph(block, note);
  });
  return n;
}

/** إصلاح لغبطة المتصفح مع الفقرات الفاضية: الضغط على سطر فاضي (فيه <br> بس)
 * بين بلوكات صور مش قابلة للتحرير بيحط الكيرت في أول المستند بدل الفقرة نفسها —
 * وده كان سبب إن الكتابة في المسافة اللي تحت الصورة كانت بتلغبط.
 * بنصلحه بعد ما المتصفح يخلص تحطيط الكيرت الغلط — بنرجّعه للفقرة الصح.
 * بترجع دالة تنظيف لفصل الأحداث. */
export function attachEmptyParagraphCaretFix(root: HTMLElement): () => void {
  const onDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    const t = e.target as HTMLElement | null;
    if (!t || !root.contains(t)) return;
    if (t.tagName !== "P" || !t.isContentEditable) return;
    if (
      (t.textContent ?? "").trim() !== "" ||
      t.querySelector("img, table, .math-rendered")
    )
      return;
    // setTimeout عشان نشتغل بعد ما المتصفح يخلص حط الكيرت في المكان الغلط
    setTimeout(() => {
      if (!t.isConnected) return;
      const sel = window.getSelection();
      if (!sel) return;
      // لو حصل تحديد جديد في اللحظة دي — سيبناه، مفيش لغبطة
      if (sel.rangeCount > 0 && !sel.isCollapsed) return;
      const range = t.ownerDocument.createRange();
      range.setStart(t, 0);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }, 0);
  };
  root.addEventListener("mousedown", onDown, true);
  return () => root.removeEventListener("mousedown", onDown, true);
}

/* ============================================================
 * محرك سحب وتحريك الصور — مشترك بين النص الرئيسي والنص التاني
 * ============================================================
 * بصلّح تلات حاجات المستخدم طلبها:
 * 1) الصورة بتتحرك صح فوق وتحت — بلوك المصدر نفسه بيتحسب في مكان النزول،
 *    فالخط بيطلع في مكانه الصح مهما كانت الصورة طويلة (زي صفحات الـ PDF).
 * 2) لافتة «هتتحط هنا» + خط بنفسجي على المكان اللي الصورة هتنزل فيه بالظبط.
 * 3) سكرول تلقائي لما تقرّب الماوس من أول أو آخر الشاشة — توصل لأي مكان
 *    في المستند والخط يفضل قدام عينك. */

/** شكل مكان النزول: قبل عنصر معين، أو آخر المستند */
export interface ImageDropPos {
  el: HTMLElement | null;
  pos: "before" | "end";
}

/** وحدة سحب واحدة = صورة (لوحدها أو جنب بعض) + فقرات الكتابة اللي تحتها.
 * الفقرات دي بتتحرك كوحدة واحدة — عشان ملاحظاتك تفضل ملتصقة بصورتها. */
interface ImageUnit {
  block: HTMLElement;
  first: HTMLElement;
  /** كل عناصر الوحدة بالترتيب: البلوك + فقرات الكتابة اللي بعده على طول */
  nodes: HTMLElement[];
  last: HTMLElement;
}

const IMG_BLOCK_SEL = ".pdf-block, .img-block, .img-row";

/** تقسيم أبناء المحتوى لوحدات: كل بلوك صورة + الفقرات اللي على طوله = وحدة واحدة،
 * وأي عنصر تاني (كلام، عنوان…) = وحدة لوحده. */
function computeImageUnits(content: HTMLElement): ImageUnit[] {
  const units: ImageUnit[] = [];
  const kids = Array.from(content.children) as HTMLElement[];
  for (let i = 0; i < kids.length; i += 1) {
    const k = kids[i]!;
    if (!k.matches(IMG_BLOCK_SEL)) {
      units.push({ block: k, first: k, nodes: [k], last: k });
      continue;
    }
    const nodes: HTMLElement[] = [k];
    let j = i + 1;
    while (j < kids.length && kids[j]!.tagName === "P") {
      nodes.push(kids[j]!);
      j += 1;
    }
    i = j - 1;
    units.push({ block: k, first: k, nodes, last: nodes[nodes.length - 1]! });
  }
  return units;
}

/** بيدوّر على المكان الصح اللي الصورة تنزل فيه حسب مكان الماوس —
 * المهم هنا: بلوك المصدر نفسه بيتحسب — لو الماوس في نصه العلوي يبقى
 * الصورة هتفضل مكانه (قبل المصدر)، ولو في النص السفلي هتتحط بعده.
 * كده السحب لفوق ولتحت بيشتغل صح في أي مكان مهما كان البلوك طويل. */
export function findImageDropTarget(
  cursorY: number,
  src: HTMLElement,
  content: HTMLElement
): ImageDropPos {
  const units = computeImageUnits(content);
  const srcIdx = units.findIndex((u) => u.block === src);
  for (let i = 0; i < units.length; i += 1) {
    const u = units[i]!;
    const top = u.first.getBoundingClientRect().top;
    const bot = u.last.getBoundingClientRect().bottom;
    const mid = top + (bot - top) / 2;
    if (i === srcIdx) {
      if (cursorY < mid) return { el: u.first, pos: "before" }; // مكانه الحالي
      continue; // بعد المصدر — نكمل للوحدة اللي بعده
    }
    if (cursorY < mid) return { el: u.first, pos: "before" };
  }
  return { el: null, pos: "end" };
}

export interface ImageDragSession {
  content: HTMLElement;
  im: HTMLImageElement;
  /** بلوك السحب (صورة لوحدها أو صف جنب بعض أو بلوك صفحة PDF) — null = مش قابلة للسحب */
  block: HTMLElement | null;
  scrollArea: HTMLElement | null;
  paper: HTMLElement | null;
  startX: number;
  startY: number;
  /** معرّف البوينتر من حدث pointerdown — عشان نقفل الأحداث على الصورة أثناء السحب */
  pointerId?: number;
  /** ضغطة عادية من غير سحب: تحديد صورة أو فتح ملاحظة على صفحة PDF */
  onPlainClick: (x: number, y: number) => void;
  onDragStart?: () => void;
  onMoveUndo?: () => void;
  onMoved: () => void;
}

/** جلسة سحب واحدة لصورة — من الضغطة لحد الرفع:
 * - أول 6px حركة = السحب بدأ: شبح الصورة بيتبع الماوس + خط ولافتة «هتتحط هنا».
 * - ضغطة من غير سحب → onPlainClick (تحديد أو ملاحظة على الصورة).
 * - الرفع على نفس مكان المصدر = مفيش نقل ولا خطوة رجوع — من غير لغبطة. */
export function startImageDragSession(s: ImageDragSession): void {
  const { content, im, block, scrollArea, paper, startX, startY } = s;
  if (!block || !paper) return;

  let dragging = false;
  let ghost: HTMLDivElement | null = null;
  let line: HTMLDivElement | null = null;
  let ghostOffX = -60;
  let cursor = { x: startX, y: startY };
  let raf = 0;
  const AUTO_ZONE = 64; // المسافة من حرف الشاشة اللي السكرول التلقائي بيبدأ عندها

  const findTarget = (y: number) => findImageDropTarget(y, block, content);

  /** تحديث خط مكان النزول — بيتنادى من حركة الماوس ومن السكرول التلقائي وعجلة الماوس */
  const updateIndicator = (y: number): ImageDropPos => {
    const target = findTarget(y);
    if (!line) return target;
    const pr = paper.getBoundingClientRect();
    let yPos: number;
    if (target.pos === "before" && target.el) {
      yPos = target.el.getBoundingClientRect().top - 2;
    } else {
      const last = content.lastElementChild as HTMLElement | null;
      const lr = last?.getBoundingClientRect();
      yPos = lr ? lr.bottom + 2 : pr.bottom - 4;
    }
    line.style.display = "block";
    line.style.top = `${yPos}px`;
    line.style.left = `${pr.left + 8}px`;
    line.style.width = `${pr.width - 16}px`;
    return target;
  };

  /** السكرول التلقائي: الماوس قرّب من أول/آخر الشاشة → المحتوى بيتسكرول لوحده
   * بالراحة دي توصل لأي مكان في المستند حتى لو الصور طويلة (صفحات PDF) */
  const autoScrollTick = () => {
    if (!dragging) {
      raf = 0;
      return;
    }
    if (scrollArea) {
      const ar = scrollArea.getBoundingClientRect();
      let v = 0;
      if (cursor.y < ar.top + AUTO_ZONE) {
        v = -Math.ceil((ar.top + AUTO_ZONE - cursor.y) / 3);
      } else if (cursor.y > ar.bottom - AUTO_ZONE) {
        v = Math.ceil((cursor.y - (ar.bottom - AUTO_ZONE)) / 3);
      }
      if (v !== 0) {
        const before = scrollArea.scrollTop;
        scrollArea.scrollTop = before + v;
        // السكرول حصل فعلًا؟ خط مكان النزول لازم يتحدث على طول من غير ما الماوس يتحرك
        if (scrollArea.scrollTop !== before) updateIndicator(cursor.y);
      }
    }
    raf = requestAnimationFrame(autoScrollTick);
  };

  const cleanup = () => {
    dragging = false;
    document.body.classList.remove("img-dragging");
    block.classList.remove("img-drag-src");
    ghost?.remove();
    ghost = null;
    line?.remove();
    line = null;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  const beginDrag = () => {
    dragging = true;
    block.classList.add("img-drag-src");
    document.body.classList.add("img-dragging");
    s.onDragStart?.();
    // قفل مؤشر البوينتر على الصورة نفسها — السحب بيفضل شغال حتى لو
    // الماوس عدى على iframe أو أي عنصر تاني، ومش بيتلغى في النص
    if (s.pointerId !== undefined) {
      try {
        im.setPointerCapture(s.pointerId);
      } catch {
        /* مش مشكلة — السحب بيشتغل عادي من غيره */
      }
    }
    const ir = im.getBoundingClientRect();
    const isPdfPage = !!im.closest(".pdf-img-wrap");
    // صف جنب بعض (صفحتين PDF أو صور جنب بعض)؟ — الشبح يورّي الصف كله
    // عشان اللي بيسحب يعرف إن القطعة اللي بتتحرك هي الاتنين مش صورة واحدة
    const isRowBlock = !!block.querySelector(":scope > .pdf-row, :scope > .img-row");
    ghost = document.createElement("div");
    ghost.className = "img-drag-ghost";
    if (isRowBlock) {
      const clone = block.cloneNode(true) as HTMLElement;
      clone.removeAttribute("contenteditable");
      clone.querySelectorAll("[contenteditable]").forEach((x) => x.removeAttribute("contenteditable"));
      clone.querySelectorAll(".img-drag-src").forEach((x) => x.classList.remove("img-drag-src"));
      ghost.appendChild(clone);
      ghost.style.width = "360px";
    } else {
      const gimg = document.createElement("img");
      gimg.src = im.src;
      gimg.alt = "";
      const gw = Math.min(isPdfPage ? 250 : 210, Math.max(64, ir.width));
      gimg.style.width = `${gw}px`;
      gimg.style.height = "auto";
      ghost.appendChild(gimg);
    }
    document.body.appendChild(ghost);
    ghostOffX = isRowBlock || isPdfPage ? -Math.round(ghost.offsetWidth / 2) : -60;
    ghost.style.left = `${cursor.x + ghostOffX}px`;
    ghost.style.top = `${cursor.y - 24}px`;
    // خط مكان النزول + لافتة «هتتحط هنا» — عشان تعرف الصورة هتنزل فين بالظبط
    line = document.createElement("div");
    line.className = "img-drop-line";
    const tag = document.createElement("span");
    tag.className = "img-drop-tag";
    tag.textContent = "هتتحط هنا";
    line.appendChild(tag);
    document.body.appendChild(line);
    updateIndicator(cursor.y);
    raf = requestAnimationFrame(autoScrollTick);
  };

  const onMove = (ev: PointerEvent) => {
    if (!dragging) {
      // لسه ما اتحركش كفاية — بنستنى السحب الحقيقي (6px) عشان الضغطة العادية ماتبقاش سحب
      if (Math.abs(ev.clientX - startX) < 6 && Math.abs(ev.clientY - startY) < 6) return;
      beginDrag();
    }
    cursor = { x: ev.clientX, y: ev.clientY };
    if (ghost) {
      ghost.style.left = `${cursor.x + ghostOffX}px`;
      ghost.style.top = `${cursor.y - 24}px`;
    }
    updateIndicator(cursor.y);
  };

  const onWheel = () => {
    // عجلة الماوس أثناء السحب — المكان بيتغير فاللافتة لازم تتحرك معاه
    if (dragging) updateIndicator(cursor.y);
  };

  const finish = (ev: PointerEvent, cancelled: boolean) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("wheel", onWheel);
    const wasDragging = dragging;
    cleanup();
    if (cancelled || !wasDragging) {
      // ضغطة عادية من غير سحب — ولا سحب اتلغى: مفيش أي نقل
      if (!cancelled) s.onPlainClick(ev.clientX, ev.clientY);
      return;
    }
    const target = findTarget(ev.clientY);
    // الوحدات: كل صورة وفقرات الكتابة اللي تحتها بتحرك كقطعة واحدة
    const units = computeImageUnits(content);
    const srcIdx = units.findIndex((u) => u.block === block);
    if (srcIdx < 0) return;
    let targetIdx = units.length; // آخر المستند
    if (target.pos === "before" && target.el) {
      const ti = units.findIndex((u) => u.first === target.el);
      if (ti >= 0) targetIdx = ti;
    }
    // نفس المكان أو قبله مباشرة؟ مفيش نقل — من غير لغبطة ولا حاجة تتزحزح غلط
    if (targetIdx === srcIdx || targetIdx === srcIdx + 1) return;
    s.onMoveUndo?.();
    const moving = units[srcIdx]!.nodes;
    if (targetIdx < units.length) {
      units[targetIdx]!.first.before(...moving);
    } else {
      // آخر عنصر فقرة فاضية (بتاعة آخر المستند)؟ — الصورة تنزل قبلها
      // عشان الفقرة الفاضية تفضل آخر حاجة والورقة تفضل نضيفة من فراغات
      const last = content.lastElementChild as HTMLElement | null;
      if (
        last &&
        last.tagName === "P" &&
        (last.textContent ?? "").trim() === "" &&
        !last.querySelector("img") &&
        !moving.includes(last)
      ) {
        last.before(...moving);
      } else {
        content.append(...moving);
      }
    }
    s.onMoved();
  };
  const onUp = (ev: PointerEvent) => finish(ev, false);
  const onCancel = (ev: PointerEvent) => finish(ev, true);

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  window.addEventListener("wheel", onWheel, { passive: true });
}

/** تنظيف بقايا لصق قديم: نفس الصورة متكررة ورا بعض (من bug تكرار قديم في مستند
 * محفوظ من قبل) — بتتشال أوتوماتيك عند فتح المستند مرة واحدة بس، والصورة المتكررة
 * لازم تكون جنب بعض بنفس المحتوى بالظبط عشان ما نمسحش صورة مقصودة. */
export function removeLegacyDuplicateImages(root: HTMLElement): number {
  let removed = 0;
  const blocks = Array.from(
    root.querySelectorAll<HTMLElement>(":scope > .img-block")
  );
  const lastBySrc = new Map<string, HTMLElement>();
  for (const block of blocks) {
    const im = block.querySelector("img");
    const src = im?.getAttribute("src") ?? "";
    if (!im || !src.startsWith("data:")) {
      lastBySrc.clear(); // حاجة تانية بينهم — التتابع اتقطع
      continue;
    }
    const prev = lastBySrc.get(src);
    if (prev && prev.nextElementSibling === block) {
      block.remove();
      removed += 1;
      // prev يفضل هو المرجع — لو فيه تلاتة متكررة ورا بعض كمان بتتشال
    } else {
      lastBySrc.set(src, block);
    }
  }
  return removed;
}

/** الدرع الأخير ضد «الصورة بتتضاف كل شوية» — بس من غير ما ياكل لصق مقصود:
 * كل صورة بتتحط ليها ختم زمني (data-ts) وقت الإدراج.
 * لو نفس الصورة ظهرت مرتين ورا بعض والفرق بين ختمهم ≤ 200ms — ده تكرار غلط
 * من نفس النبضة (حدث لصق متكرر أو برامج خارجية بتكتب مرتين) → التانية بتتشال.
 * لو الفرق أكبر من كده — دي لصقتين منفصلتين من المستخدم نفسه (مقصودتين) → بيفضلوا.
 * بنمسش جوه صفوف «جنب بعض» عشان وضع «كل اتنين جنب بعض» يفضل زي ما هو. */
export function removeAdjacentDuplicateImages(root: HTMLElement): number {
  let removed = 0;
  const blocks = Array.from(
    root.querySelectorAll<HTMLElement>(":scope > .img-block")
  );
  let prevSrc = "";
  let prevTs = 0;
  let prevBlock: HTMLElement | null = null;
  for (const block of blocks) {
    const im = block.querySelector("img");
    const src = im?.getAttribute("src") ?? "";
    if (!im || !/^(data:|https?:)/i.test(src)) {
      prevSrc = "";
      prevTs = 0;
      prevBlock = null;
      continue;
    }
    const ts = parseInt(block.getAttribute("data-ts") ?? "0", 10) || 0;
    // تكرار غلط = جنب بعض بالظبط + نفس الصورة + نفس النبضة الزمنية (≤ 200ms)
    // أو نسخة مستنسخة من نفس البلوك (بنفس الختم)
    const isBurstArtifact =
      !!prevBlock &&
      prevSrc === src &&
      block.previousElementSibling === prevBlock &&
      ts > 0 &&
      prevTs > 0 &&
      Math.abs(ts - prevTs) <= 200;
    if (isBurstArtifact) {
      block.remove();
      removed += 1;
      // prev يفضل هو المرجع — تلاتة أو أكتر متكررين في نفس النبضة بيتنضفوا كلهم
    } else {
      prevSrc = src;
      prevTs = ts;
      prevBlock = block;
    }
  }
  return removed;
}

/* ============ زرارَي «الخط المنسق» و«الخط الأصلي» ============
 * اللصق محافظ على التنسيق: نفس الخط والدرجة والألوان اللي اتنسخ بيهم،
 * وبيتخزن الخط الأصلي بتاع الكلام الملصوق في data-orig-ff وقت اللصق.
 * «الخط المنسق» = بيحسّن شكل كل خط ل نظيره الشيك **المختلف عنه** — كل خط أصلي
 * بياخد خط منسق لوحده من معراب خطوط متدرج، فالتنويع بيفضل زي ما هو ومفيش
 * حاجة بتتسوّى واحدة (طلب المستخدم: «يحسّن الخط ولكن مش يكون كله سوّي واحد
 * ومش كله نفس الخط»).
 * «الخط الأصلي» = بيرجّع كل كلام لخطه الأصلي اللي اتلصق بيه بالظبط من غير أي
 * تغيير (من data-orig-ff)، وبيشيل التنسيق المنسق عن اللي مالوش خط أصلي محفوظ.
 * ⚠️ الدرس المهم: النسخ من المواقع بيجي بـ font-family جوه span وdiv مش على الفقرة بس —
 * فأي إصلاح بس على p/li كان بيبان «مش شغال». النظام بيمر على كل العناصر. */

const PRETTY_HEAD_FONT = "'Cairo', Tahoma, sans-serif";
const PRETTY_BODY_FONT = "'Amiri', 'Cairo', Georgia, serif";

/* معراب الخطوط المنسقة — كل واحد شكل واضح ومختلف عن التاني وبيصيّر العربية شيك:
 * خطوط حديثة (sans) للكلام الحديث، وخطوط تراثية (naskh/serif) للكلام المُذيّل */
const PRETTY_SANS_POOL: string[] = [
  "'Tajawal', 'Cairo', Tahoma, sans-serif",
  "'Almarai', 'Cairo', Tahoma, sans-serif",
  "'El Messiri', 'Cairo', Tahoma, sans-serif",
  "'Changa', 'Cairo', Tahoma, sans-serif",
  "'Reem Kufi', 'Cairo', Tahoma, sans-serif",
  "'Lalezar', 'Cairo', Tahoma, sans-serif",
];
const PRETTY_SERIF_POOL: string[] = [
  "'Noto Naskh Arabic', 'Amiri', Georgia, serif",
  "'Scheherazade New', 'Amiri', Georgia, serif",
  "'Markazi Text', 'Amiri', Georgia, serif",
  "'Aref Ruqaa', 'Amiri', Georgia, serif",
];

/** هل القيمة دي خط منسق حطه زرار «الخط المنسق»؟ (زرار «الخط الأصلي» بيشيله) */
function isPrettyFont(v: string): boolean {
  if (!v) return false;
  return (
    v === PRETTY_HEAD_FONT ||
    v === PRETTY_BODY_FONT ||
    PRETTY_SANS_POOL.includes(v) ||
    PRETTY_SERIF_POOL.includes(v)
  );
}

/** العنصر ده مستثنى من أي تنسيق خط؟ (معادلات، ملاحظات PDF، الرأس، أغلفة الصور) */
function fontSkip(el: Element): boolean {
  return !!el.closest(
    ".math-rendered, .pdf-note, .pdf-annot, .doc-header, .img-block, .img-row, .img-cell, .pdf-img-wrap, .pdf-block"
  );
}

/** بناء خريطة خط أصلي → خط منسّق — كل خط أصلي **مختلف** بياخد خط منسق مختلف،
 * بالترتيب اللي الخطوط ظهرت بيه في المستند. الترتيب ثابت لنفس المحتوى فالتبديل
 * بين الزرارين بيرجّع نفس المواضيع دايمًا. الكود (mono) بيفضل زي ما هو. */
function buildPrettyRegistry(root: HTMLElement): Map<string, string> {
  const reg = new Map<string, string>();
  const seen = new Set<string>();
  let si = 0;
  let fi = 0;
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-orig-ff]"))) {
    if (fontSkip(el)) continue;
    const orig = el.getAttribute("data-orig-ff") ?? "";
    if (!orig || seen.has(orig)) continue;
    seen.add(orig);
    const f = orig.toLowerCase();
    let pretty: string;
    if (/mono|courier|consol|menlo/.test(f)) {
      pretty = orig; // الكود زي ما هو عشان المعادلات والأكواد ما تبوظش
    } else if (
      /(^|[,'"\s])(serif|times|georgia|amiri|garamond|book|roman|minion|naskh|scheherazade|markazi|ruqaa)([,'"\s]|$)/.test(
        f
      ) &&
      !/sans/.test(f)
    ) {
      // خط مُذيّل (serif حقيقي من غير sans) → نظيره التراثي الشيك من المعراب
      pretty = PRETTY_SERIF_POOL[fi % PRETTY_SERIF_POOL.length]!;
      fi += 1;
    } else {
      // الباقي (sans وحديث) → نظيره الحديث الشيك من المعراب
      pretty = PRETTY_SANS_POOL[si % PRETTY_SANS_POOL.length]!;
      si += 1;
    }
    reg.set(orig, pretty);
  }
  return reg;
}

export function beautifyDocumentFonts(root: HTMLElement): number {
  let touched = 0;
  // 1) الخطوط المضمنة من اللصق = أصلية — نتأكد بس إنها متسجلة في data-orig-ff
  //    (عشان زرار «الخط الأصلي» يقدر يرجّعها بالظبط)
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
    if (fontSkip(el)) continue;
    const ff = el.style.fontFamily || "";
    if (ff && !el.hasAttribute("data-orig-ff")) {
      el.setAttribute("data-orig-ff", ff);
    }
  }
  // 2) الكلام اللي ليه خط أصلي من اللصق → نظيره الشيك **المختلف عنه** من المعراب:
  //    كل خط بياخد خط منسق لوحده فالتنويع بيفضل زي ما هو ومفيش تسطيح
  const reg = buildPrettyRegistry(root);
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-orig-ff]"))) {
    if (fontSkip(el)) continue;
    const orig = el.getAttribute("data-orig-ff") ?? "";
    const pretty = reg.get(orig) ?? "";
    if (pretty && el.style.fontFamily !== pretty) {
      el.style.fontFamily = pretty;
      touched += 1;
    }
  }
  // 3) الكلام اللي ملوش خط خاص نهائيًا (لا هو ولا سلفه) — ده بنحسّن شكله
  const apply = (el: HTMLElement, font: string): void => {
    if (fontSkip(el)) return;
    if (el.style.fontFamily) return; // ليه خطه الخاص — اتظبط فوق
    if (el.closest("[data-orig-ff]")) return; // بيرث خط أصلي اتظبط — منكررهوش
    if (el.style.fontFamily !== font) {
      el.style.fontFamily = font;
      touched += 1;
    }
  };
  root
    .querySelectorAll<HTMLElement>("h1, h2, h3")
    .forEach((h) => apply(h, PRETTY_HEAD_FONT));
  root
    .querySelectorAll<HTMLElement>("p, li, blockquote")
    .forEach((p) => apply(p, PRETTY_BODY_FONT));
  root.querySelectorAll<HTMLElement>("div").forEach((d) => {
    if (fontSkip(d)) return;
    // ديف فيه صور/معادلات/جداول = غلاف هيكلي — منلمسوش عشان ما نبوظش حاجة
    if (d.querySelector("img, .math-rendered, table, .pdf-block, .img-block, .img-row"))
      return;
    if ((d.textContent ?? "").trim() === "") return;
    apply(d, PRETTY_BODY_FONT);
  });
  return touched;
}

/** رجّع الخط الأصلي (زرار «الخط الأصلي»): كل كلام بيرجع للخط اللي اتلصق بيه
 * بالظبط من غير أي تغيير (متخزن في data-orig-ff)، واللي مالوش خط أصلي محفوظ
 * بيرجع للخط الافتراضي بتاع المحرر (بنشيل بس الخطوط المنسقة اللي الزرار التاني حطها).
 * بترجع عدد العناصر اللي اترجّعت. */
export function restoreOriginalDocumentFonts(root: HTMLElement): number {
  let touched = 0;
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
    if (fontSkip(el)) continue;
    const orig = el.getAttribute("data-orig-ff");
    const cur = el.style.fontFamily;
    if (orig) {
      // الخط الأصلي محفوظ — بنرجّعه بالظبط زي ما الكلام اتلصق بيه
      if (cur !== orig) {
        el.style.fontFamily = orig;
        touched += 1;
      }
    } else if (isPrettyFont(cur)) {
      // ده كان خط منسق من الزرار التاني ومالوش أصلي محفوظ — بيرجع للخط الافتراضي
      el.style.removeProperty("font-family");
      touched += 1;
    }
  }
  return touched;
}

/** تنظيف أيقونات صغيرة متلصقة من نسخ قديم (زي أيقونة جوجل جنب النص):
 * صور مربعة صغيرة (حتى 96px) جوه بلوكات الصور المستقلة — بتتشال عند فتح المستند. */
export function removeIconImages(root: HTMLElement): number {
  let removed = 0;
  const blocks = Array.from(
    root.querySelectorAll<HTMLElement>(":scope > .img-block")
  );
  for (const block of blocks) {
    const im = block.querySelector("img");
    if (!im) continue;
    const nw = im.naturalWidth || 0;
    const nh = im.naturalHeight || 0;
    if (!nw || !nh) continue; // لسه متحملتش — مش هنحكم عليها
    const ratio = nw / nh;
    if (nw <= 96 && nh <= 96 && ratio > 0.6 && ratio < 1.7) {
      block.remove();
      removed += 1;
    }
  }
  return removed;
}

/** إنقاذ نص محبوس جوه أغلفة الصور من لصق قديم — بيتنقل لخارج الغلاف */
function orgRescueTextFromImageShells(root: HTMLElement): number {
  let moved = 0;
  const shells = Array.from(
    root.querySelectorAll<HTMLElement>(".img-block, .img-cell")
  );
  for (const shell of shells) {
    if (!shell.isConnected) continue;
    const img = shell.querySelector("img");
    let ref: Node = shell;
    // بلوكات نص كاملة محبوسة جوه الغلاف → تتحط بعده في نفس المكان
    const textBlocks = Array.from(
      shell.querySelectorAll("p, div, h1, h2, h3, li")
    );
    for (const tb of textBlocks) {
      if (!(tb.textContent ?? "").trim()) continue;
      ref.parentNode?.insertBefore(tb, ref.nextSibling);
      ref = tb;
      moved += 1;
    }
    // نص/بريكات مبعترة مباشرة جوه الغلاف (غير الصورة) → فقرة جديدة بعده
    const loose: Node[] = [];
    shell.childNodes.forEach((n) => {
      if (n === img) return;
      if (n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim()) {
        loose.push(n);
      } else if ((n as Element).tagName === "BR") {
        loose.push(n);
      }
    });
    if (loose.length) {
      const p = root.ownerDocument.createElement("p");
      loose.forEach((n) => p.appendChild(n));
      ref.parentNode?.insertBefore(p, ref.nextSibling);
      moved += 1;
    }
  }
  return moved;
}

/** دمج الـ <br> جوه البلوك الواحد: بريك في نص الجملة بيبقى مسافة،
 * وبريك بعد جملة مكتملة بيفضل زي ما هو. بيحافظ على التنسيق (عريض/ملون). */
function orgMergeBrsInBlock(el: HTMLElement): number {
  let fixes = 0;
  const brs = Array.from(el.querySelectorAll("br"));
  for (const br of brs) {
    if (!br.isConnected) continue;
    let before = "";
    let n: Node | null = br.previousSibling;
    while (n) {
      before = (n.textContent ?? "") + before;
      n = n.previousSibling;
    }
    let after = "";
    n = br.nextSibling;
    while (n) {
      after += n.textContent ?? "";
      n = n.nextSibling;
    }
    const prevChar = before.replace(/[\s\u00A0]+$/, "").slice(-1);
    // جملة مكتملة قبل البريك أو نقطة/قائمة بعده → البريك له معنى نسيبه
    if (prevChar && ORGANIZE_TERMINAL.test(prevChar)) continue;
    if (orgIsListStart(after)) continue;
    br.replaceWith(document.createTextNode(" "));
    fixes += 1;
  }
  return fixes;
}

/** دمج فقرات متتالية مقطوعة: لو الفقرة مكتملة العلامة نسيب اللي بعدها،
 * غير كده بنلحقها فيها — ده اللي بيرجّع شكل النص الأصلي بعد النسخ من PDF. */
function orgMergeSiblingBlocks(root: HTMLElement): number {
  let merges = 0;
  const blocks = Array.from(root.querySelectorAll("p, div")).filter((el) => {
    if (orgIsProtected(el)) return false;
    return !orgBlockIsRich(el as HTMLElement);
  });
  const alive = new Set<Element>(blocks);
  for (const el of blocks) {
    if (!alive.has(el) || !el.isConnected) continue;
    let next = el.nextElementSibling;
    while (next && alive.has(next)) {
      const t = (el.textContent ?? "").trim();
      if (!t || orgEndsTerminal(t)) break;
      const nt = (next.textContent ?? "").trim();
      if (!nt || orgIsListStart(nt)) break;
      el.appendChild(document.createTextNode(" "));
      while (next.firstChild) el.appendChild(next.firstChild);
      const toRemove = next;
      next = next.nextElementSibling;
      toRemove.remove();
      alive.delete(toRemove);
      merges += 1;
    }
  }
  return merges;
}

/** فراغات متكررة: اتنين فاضيين ورا بعض بيتبقوا واحد بس */
function orgCollapseEmptyBlocks(root: HTMLElement): number {
  let removed = 0;
  const blocks = Array.from(root.querySelectorAll("p, div")).filter((el) => {
    if (orgIsProtected(el)) return false;
    return !orgBlockIsRich(el as HTMLElement);
  });
  let prevEmpty = false;
  for (const el of blocks) {
    if (!el.isConnected) continue;
    const empty = !(el.textContent ?? "").trim();
    if (empty) {
      if (prevEmpty) {
        el.remove();
        removed += 1;
      }
      prevEmpty = true;
    } else {
      prevEmpty = false;
    }
  }
  return removed;
}

/** مسافات متضاعفة ومحارف خفية من PDF — بيتنضفوا من كل النصوص
 * (من غير ما نلمس جوه المعادلات المرسومة) */
function orgNormalizeSpaces(root: HTMLElement): number {
  let fixes = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let n = walker.nextNode();
  while (n) {
    nodes.push(n as Text);
    n = walker.nextNode();
  }
  for (const t of nodes) {
    const parent = t.parentElement;
    if (!parent || parent.closest(".math-rendered")) continue;
    const v = t.nodeValue ?? "";
    const nv = v
      .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, "")
      .replace(/[ \t\u00A0]{2,}/g, " ");
    if (nv !== v) {
      t.nodeValue = nv;
      fixes += 1;
    }
  }
  return fixes;
}

/** ترتيب المستند كله بضغطة زرار — بيرجع عدد الحاجات اللي اتصلحت */
export function organizeDocumentContent(root: HTMLElement): number {
  let total = 0;
  // الأول: إنقاذ أي نص محبوس جوه أغلفة الصور من لصق قديم
  total += orgRescueTextFromImageShells(root);
  const textBlocks = Array.from(
    root.querySelectorAll("p, div, h1, h2, h3, li, blockquote")
  ).filter((el) => {
    if (orgIsProtected(el)) return false;
    return !orgBlockIsRich(el as HTMLElement);
  });
  for (const el of textBlocks) {
    if (el.isConnected) total += orgMergeBrsInBlock(el as HTMLElement);
  }
  total += orgMergeSiblingBlocks(root);
  total += orgCollapseEmptyBlocks(root);
  total += orgNormalizeSpaces(root);
  root.normalize();
  return total;
}

/* ============ نسخ محافظ على الشكل — خط الأصل + هياكل الجداول والمربعات ============
 * حل «بلاقي الخط اتغير» و«المربعات ما بتتحطش في مربع» و«الكلام خل بي بعضه»:
 * 1) لما تنسخ جزء من فقرة لها خط خاص — Range.cloneContents بيجيب النص سادة
 *    من غير خط الأب → بنطبّق خط الأصل المحسوب على جزء النسخ بإيدنا.
 * 2) التحديد اللي بيعدي بين خلايا جدول — cloneContents بيكسّر الجدول خالص
 *    (بيطلع نص متلزق من غير مربعات) → بنبني الجدول بإيدنا بنفس الخلايا والستايل. */

const COPY_BLOCK_TAGS = new Set([
  "P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI",
  "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TD", "TH", "BLOCKQUOTE", "PRE", "HR",
]);

/** حجم خط المحرر الافتراضي — القيم المساوية له من غير فايدة نسيبها متورث */
const EDITOR_BASE_FS = "17px";

export interface CopyFontProps {
  ff: string;
  fs: string;
  fw: string;
  fst: string;
  color: string;
}

/** خصائص الخط الظاهرة فعليًا لعنصر (المحسوبة) — دي اللي بنسجلها مع جزء النسخ */
export function computedFontProps(el: Element | null): CopyFontProps | null {
  if (!el) return null;
  try {
    const cs = window.getComputedStyle(el);
    return {
      ff: cs.fontFamily || "",
      fs: cs.fontSize || "",
      fw: cs.fontWeight || "400",
      fst: cs.fontStyle || "normal",
      color: cs.color || "",
    };
  } catch {
    return null;
  }
}

/** تسجيل الخطوط الأصلية للكلام الملصوق في data-orig-ff — بتتنادى بعد اللصق مباشرة.
 * ليه؟ كروم بيحط الـHTML الملصوق وأحيانًا بيشيل خصائص data-* لما يدمج المحتوى
 * جوه فقرة عليها كلام — فبنسجل الخط الأصلي من الستايل المضمن بإيدنا، عشان
 * زرار «الخط الأصلي» يقدر يرجّعه بالظبط في كل الحالات */
export function registerOriginalFonts(root: HTMLElement): number {
  let added = 0;
  try {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
      if (fontSkip(el)) continue;
      const ff = el.style.fontFamily || "";
      if (ff && !el.hasAttribute("data-orig-ff")) {
        el.setAttribute("data-orig-ff", ff);
        added += 1;
      }
    }
  } catch {
    /* أي مشكلة — نكمل عادي */
  }
  return added;
}

/** بيطبّق خط الأصل على جزء النسخ: نصوص وinline من غير خط خاص → span بخط الأصل
 * وبلوكات من غير خط خاص → الخط عليها مباشرة — فاللصق بيطلع بنفس الخط بالظبط */
export function embedAncestorFontInFragment(
  holder: HTMLElement,
  font: CopyFontProps | null
): void {
  if (!font || !font.ff) return;
  const styleOf = (): string => {
    const parts: string[] = [`font-family: ${font.ff}`];
    if (font.fs && font.fs !== EDITOR_BASE_FS) parts.push(`font-size: ${font.fs}`);
    if (font.fw && font.fw !== "400") parts.push(`font-weight: ${font.fw}`);
    if (font.fst && font.fst !== "normal") parts.push(`font-style: ${font.fst}`);
    if (font.color) parts.push(`color: ${font.color}`);
    return parts.join("; ");
  };
  // 1) مجموعات النصوص والعناصر الـinline المتتالية اللي ملهاش خط خاص → span واحد
  //    (span واحد للنص كله = الحروف العربية ما بتتقسمش وبتفضل متلحقة صح)
  let run: Node[] = [];
  const flushRun = (): void => {
    if (!run.length) return;
    const first = run[0]!;
    const span = holder.ownerDocument.createElement("span");
    span.setAttribute("style", styleOf());
    first.parentNode?.insertBefore(span, first);
    for (const n of run) span.appendChild(n);
    run = [];
  };
  for (const n of Array.from(holder.childNodes)) {
    if (n.nodeType === Node.TEXT_NODE) {
      run.push(n);
      continue;
    }
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as HTMLElement;
      const inline = !COPY_BLOCK_TAGS.has(el.tagName);
      // inline من غير خط خاص بيكمل مع النص في نفس الـspan — اللي ليه خط بتاعه بيفضل زي ما هو
      if (inline && !el.style.fontFamily) {
        run.push(n);
        continue;
      }
    }
    flushRun();
  }
  flushRun();
  // 2) البلوكات الأولية اللي ملهاش خط خاص — بنحط خط الأصل عليها (الجواها اللي لهم خط بيفضل)
  for (const n of Array.from(holder.children)) {
    const el = n as HTMLElement;
    if (!COPY_BLOCK_TAGS.has(el.tagName)) continue;
    if (el.style.fontFamily) continue;
    el.style.fontFamily = font.ff;
    if (font.fs && font.fs !== EDITOR_BASE_FS) el.style.fontSize = font.fs;
  }
}

/** بناء جزء نسخ سليم للتحديد اللي بيعدي بين خلايا جدول —
 * Range.cloneContents بيكسّر هيكل الجدول (بيطلع نص سادة متلزق) فبنستنسخ الجدول
 * كامل بنفس خلاياه وستايله ونشيل اللي خارج التحديد، والخلايا الجزئية بنقصها
 * للمحتوى المحدد بس — فالمربعات بترجع مربعات بعد اللصق بالظبط. */
export function buildTableCopyFragment(range: Range): DocumentFragment | null {
  try {
    const nodeEl = (n: Node | null): Element | null =>
      !n
        ? null
        : n.nodeType === Node.ELEMENT_NODE
          ? (n as Element)
          : n.parentElement;
    const startCell = nodeEl(range.startContainer)?.closest("td,th") ?? null;
    const endCell = nodeEl(range.endContainer)?.closest("td,th") ?? null;
    // نسخ جوه خلية واحدة = نص عادي — ده الصح زي المتصفح بالظبط
    if (!startCell || !endCell || startCell === endCell) return null;
    const tbl = startCell.closest("table");
    if (!tbl || tbl !== endCell.closest("table")) return null;
    if (!tbl.contains(range.startContainer) || !tbl.contains(range.endContainer)) {
      return null;
    }
    const clone = tbl.cloneNode(true) as HTMLTableElement;
    const origCells = Array.from(tbl.querySelectorAll("td,th"));
    const cloneCells = Array.from(clone.querySelectorAll("td,th"));
    if (origCells.length !== cloneCells.length) return null; // أمان — نسيب النسخ الأصلي
    origCells.forEach((cell, i) => {
      const cc = cloneCells[i]!;
      if (!range.intersectsNode(cell)) {
        cc.remove(); // خلية بره التحديد خالص
        return;
      }
      const startIn = cell.contains(range.startContainer);
      const endIn = cell.contains(range.endContainer);
      if (!startIn && !endIn) return; // الخلية كلها جوه التحديد — محتواها كله يفضل
      // خلية جزئية: نقص محتواها للجزء المحدد بس (بالستايل بتاعه)
      const sub = document.createRange();
      sub.selectNodeContents(cell);
      if (startIn) sub.setStart(range.startContainer, range.startOffset);
      if (endIn) sub.setEnd(range.endContainer, range.endOffset);
      const frag = sub.cloneContents();
      cc.textContent = "";
      cc.appendChild(frag);
    });
    // صفوف واقسام فضوا خالص بينشالوا — الجدول يطلع متراص زي ما التحديد شايفه
    Array.from(clone.querySelectorAll("tr")).forEach((tr) => {
      if (!tr.querySelector("td,th")) tr.remove();
    });
    Array.from(clone.querySelectorAll("tbody,thead,tfoot")).forEach((sec) => {
      if (!sec.querySelector("tr")) sec.remove();
    });
    const frag = document.createDocumentFragment();
    frag.appendChild(clone);
    return frag;
  } catch {
    return null;
  }
}

/** إصلاح أجزاء الجداول اليتيمة جوه جزء النسخ — بتيجي من تحديد عدي بحدود الجدول
 * (نص + جدول مع بعض): td/tr بيطلعوا من غير جدول حواليهم، ولو اتبعتوا كده في
 * الحافظة هيتبوظوا عند اللصق — بنلفّهم في جدول سليم بنفس الترتيب */
export function repairOrphanTablePartsInHolder(holder: HTMLElement): void {
  try {
    const orphans = Array.from(
      holder.querySelectorAll("tr, td, th")
    ).filter((el) => {
      const p = el.parentElement;
      return !p || !/^(TABLE|TBODY|THEAD|TFOOT|TR)$/.test(p.tagName);
    });
    if (!orphans.length) return;
    const doc = holder.ownerDocument;
    const byParent = new Map<Element, Element[]>();
    for (const el of orphans) {
      const p = el.parentElement;
      if (!p) continue;
      const arr = byParent.get(p) ?? [];
      arr.push(el);
      byParent.set(p, arr);
    }
    for (const [parent, els] of byParent) {
      const table = doc.createElement("table");
      const tbody = doc.createElement("tbody");
      table.appendChild(tbody);
      let row: HTMLElement | null = null;
      for (const el of els) {
        if (el.tagName === "TR") {
          tbody.appendChild(el);
          row = null;
          continue;
        }
        if (!row) {
          row = doc.createElement("tr");
          tbody.appendChild(row);
        }
        row.appendChild(el);
      }
      const first = els[0]!;
      parent.insertBefore(table, first);
      for (const el of els) {
        if (el.parentNode === parent) el.remove();
      }
    }
  } catch {
    /* أي مشكلة — نسيب جزء النسخ زي ما هو */
  }
}

/* ============ لصق محافظ على التنسيق — نفس الخط والدرجة والألوان ============
 * مشترك بين المحرر الرئيسي وبانل الانقسام عشان اللصق يطلع بنفس الشكل في الاتنين:
 * بننضف HTML الحافظة نضيف آمن بس من غير ما نكسر شكلها:
 * بنسيب خصائص الشكل المهمة (الخط، الدرجة، الألوان، العناوين والقوايم)،
 * وبنشيل أي حاجة خطيرة أو ملخبطة (سكريبتات، صور وهمية، ستايلات مكان وحجم) */
const PASTE_ALLOWED_TAGS = new Set([
  "P", "DIV", "BR", "HR", "SPAN", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL",
  "SUB", "SUP", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI",
  "BLOCKQUOTE", "PRE", "CODE", "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TD", "TH",
]);
const PASTE_DROP_TAGS = new Set([
  "SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "TEMPLATE", "IFRAME", "OBJECT", "EMBED",
  "IMG", "SVG", "CANVAS", "VIDEO", "AUDIO", "SOURCE", "PICTURE", "FIGURE", "FIGCAPTION",
  "FORM", "INPUT", "BUTTON", "SELECT", "TEXTAREA",
]);
const PASTE_STYLE_PROPS = [
  "font-family", "font-size", "color", "background-color", "font-weight",
  "font-style", "text-decoration", "text-align", "direction", "line-height",
  "border", "border-width", "border-style", "border-color", "border-radius",
];
const PASTE_FONT_SIZES: Record<string, string> = {
  "1": "0.63em", "2": "0.82em", "3": "1em", "4": "1.13em", "5": "1.5em", "6": "2em", "7": "3em",
};

export function sanitizeClipboardHtml(html: string): string {
  let body: HTMLElement;
  try {
    // درع أمان لأجزاء الجداول اليتيمة (tr/td/th من غير جدول حواليهم — بتيجي من
    // نسخ من برامج ومحررات تانية): محرك الـHTML بيرميها خالص ويفضل نص سادة
    // ملزق — بنلفّها في جدول قبل التحليل عشان المربعات تفضل مربعات.
    // ونفس الدرع للقوايم: li من غير ul/ol بيتلف في قائمة عادية.
    let pre = html;
    const hasTablePart = /<(tr|td|th)\b/i.test(pre);
    if (hasTablePart && !/<table\b/i.test(pre)) {
      pre = `<table><tbody>${pre}</tbody></table>`;
    }
    if (/<li\b/i.test(pre) && !/<(ul|ol)\b/i.test(pre)) {
      pre = `<ul>${pre}</ul>`;
    }
    body = new DOMParser().parseFromString(pre, "text/html").body;
  } catch {
    return "";
  }
  const out = document.createElement("div");

  /** بنفلتر الستايل: الخصائص الشكلية المسموحة بس — من غير أي حاجة خطيرة */
  const cleanStyleOf = (el: Element): string => {
    const keep: string[] = [];
    const style = el.getAttribute("style");
    if (style) {
      for (const decl of style.split(";")) {
        const i = decl.indexOf(":");
        if (i < 0) continue;
        const prop = decl.slice(0, i).trim().toLowerCase();
        const val = decl.slice(i + 1).trim();
        if (!prop || !val) continue;
        // شورت كت «background» (لون بس) بيتحول background-color — المربعات
        // الملونة اللي المستخدم ينسخها بتفضل شكلها مربع زي ما هي
        if (
          prop === "background" &&
          !/url\(|expression|javascript|gradient/i.test(val)
        ) {
          keep.push(`background-color: ${val}`);
          continue;
        }
        // شورت كت «border» بيتحول لأجزائه — عشان محرك التحرير في المتصفح
        // ما يكسرش الحد حول المربع لما نلصق
        const bm = prop === "border" ? val.match(/^([\d.]+)\s*px\s+(\w+)\s+(.+)$/) : null;
        if (bm) {
          keep.push(`border-width: ${bm[1]}px`);
          keep.push(`border-style: ${bm[2]}`);
          keep.push(`border-color: ${bm[3]}`);
          continue;
        }
        if (PASTE_STYLE_PROPS.includes(prop) && !/url\(|expression|javascript/i.test(val)) {
          keep.push(`${prop}: ${val}`);
        }
      }
    }
    if (el.tagName === "FONT") {
      const color = el.getAttribute("color");
      const face = el.getAttribute("face");
      const size = el.getAttribute("size");
      if (color && /^[#a-zA-Z0-9 ,.()'-]+$/.test(color)) keep.push(`color: ${color}`);
      if (face && /^[#a-zA-Z0-9 ,.'-]+$/.test(face)) keep.push(`font-family: ${face}`);
      if (size && PASTE_FONT_SIZES[size]) keep.push(`font-size: ${PASTE_FONT_SIZES[size]}`);
    }
    return keep.join("; ");
  };

  /** اتجاه فعلي لعنصر من شجرة المصدر (شجرة الـ DOMParser): أقرب dir
   * أو inline direction على العنصر نفسه أو على أي أب له — ده نفس
   * التوريث اللي المتصفح بيحسبه وقت العرض، فبنلقطه هنا ونثبته. */
  const effectiveDirOf = (start: Element): "rtl" | "ltr" | null => {
    let cur: Element | null = start;
    while (cur) {
      const d = (cur.getAttribute("dir") || "").trim().toLowerCase();
      if (d === "rtl" || d === "ltr") return d;
      const m = (cur.getAttribute("style") || "").match(
        /(?:^|;)\s*direction\s*:\s*(rtl|ltr)/i
      );
      if (m) return m[1]!.toLowerCase() as "rtl" | "ltr";
      cur = cur.parentElement;
    }
    return null;
  };

  const EMPTY_OK = new Set(["BR", "HR"]);
  // العناصر الـ inline الفاضية بقت قمامة من الحافظة (كروم بيحط بعد كل صورة
  // span فاضي بالستايل المحسوب) — بتتشال عشان ما تفضلش راكدة في المستند
  const EMPTY_INLINE = new Set([
    "SPAN", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL", "SUB", "SUP", "CODE",
  ]);
  /** ديف نص عادي؟ بيتحول فقرة p — عشان الكلام الملصوق ياخد نفس مسافات
   * الفقرات المريحة بتاعة المحرر بدل ما السطور تفضل متلزقة في بعض (طلب المستخدم) */
  const isPlainDivElement = (el: Element): boolean => {
    if (el.tagName !== "DIV") return false;
    for (const ch of Array.from(el.children)) {
      if (CLIP_BLOCK_RE.test(ch.tagName)) return false; // جواه بلوكات = غلاف هيكلي
    }
    return true;
  };
  const walk = (from: Node, to: Node): void => {
    for (const child of Array.from(from.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        to.appendChild(document.createTextNode(child.textContent ?? ""));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as Element;
      const tag = el.tagName;
      // معادلات المحرر (KaTeX): بنبنيها من جديد من LaTeX الأصلي بدل ما نسيب
      // هيكلها الداخلي يتنضف وتتفكك — ده كان سبب «المعادلات بتتبوظ عند اللصق».
      // وبنفس الوقت بيحل مشكلة التحديد الناقص: أي جزء بتتحدم منه المعادلة بينلصق كاملة سليمة
      if (el.classList.contains("math-rendered")) {
        const tex = el.getAttribute("data-latex");
        if (tex) {
          const tmp = document.createElement("div");
          tmp.innerHTML = buildMathSpan(tex, el.classList.contains("math-block"));
          const nu = tmp.firstElementChild;
          if (nu) to.appendChild(nu);
          continue;
        }
      }
      if (PASTE_DROP_TAGS.has(tag)) continue;
      if (!PASTE_ALLOWED_TAGS.has(tag)) {
        walk(el, to); /* تاج مش معروف — بنفكه ونحتفظ بمحتواه */
        continue;
      }
      // ديف نص عادي بيتحول فقرة p — فاللصق ياخد نفس مسافات الفقرات المريحة
      const effTag = isPlainDivElement(el) ? "P" : tag;
      const nu = document.createElement(effTag.toLowerCase());
      let style = cleanStyleOf(el);
      /* اتجاه الجدول من المصدر (طلب المستخدم: «بيعكس الجدول»):
       * جوجل والمواقع بتسلّم الجداول باتجاه صريح على الجدول أو أبوه
       * (dir="ltr" مثلاً) — والتنضيف كان بينشيل سمات dir كلها فالجدول
       * بيرث اتجاه المحرر RTL وترتيب الأعمدة بيتعكس قصاد المصدر بالظبط.
       * بنحسم اتجاه الجدول من أقرب dir أو inline direction في شجرة المصدر
       * ونثبته inline على الجدول الملصوق عشان الأعمدة تفضل زي ما شفتها. */
      if (tag === "TABLE" && !/(^|;)\s*direction\s*:/i.test(style)) {
        const d = effectiveDirOf(el);
        if (d) style = style ? `direction: ${d}; ${style}` : `direction: ${d}`;
      }
      if (style) nu.setAttribute("style", style);
      // نتذكر الخط الأصلي اللي الكلام اتلصق بيه — زرار «الخط الأصلي» بيرجّعه بالظبط
      const ffMatch = style.match(/font-family:\s*([^;]+)/i);
      if (ffMatch) nu.setAttribute("data-orig-ff", ffMatch[1]!.trim());
      if (tag === "TD" || tag === "TH") {
        for (const a of ["colspan", "rowspan"]) {
          const v = el.getAttribute(a);
          if (v && /^\d+$/.test(v)) nu.setAttribute(a, v);
        }
      }
      if (tag === "OL") {
        const st = el.getAttribute("start");
        if (st && /^\d+$/.test(st)) nu.setAttribute("start", st);
      }
      walk(el, nu);
      // inline فاضي (حتى لو ليه ستايل) = بقايا حافظة — بينشال
      if (nu.hasChildNodes() || EMPTY_OK.has(tag)) {
        to.appendChild(nu);
      } else if (style && !EMPTY_INLINE.has(tag)) {
        to.appendChild(nu); // بلوك فاضي له ستايل (مربع/فقرة) — بنسيبه
      }
    }
  };

  walk(body, out);
  return out.innerHTML;
}

/* ============ وضع الانقسام — تذكّر الحالة بعد الريفريش ============
 * لو قافل البرنامج والانقسام مفتوح بمستند معين — بيرجع يفتح بنفس الشكل بالظبط:
 * مفتوح ولا لأ + أي مستند كان مفتوح في النص التاني + عرض كل نص (نسبة الفاصل) */
const SPLIT_KEY = "ar-doc-editor.split.v1";

export interface SplitState {
  open: boolean;
  docId: string | null;
  ratio: number;
}

export function loadSplitState(): SplitState {
  if (typeof window === "undefined") return { open: false, docId: null, ratio: 0.5 };
  const raw = safeParse<SplitState | null>(localStorage.getItem(SPLIT_KEY), null);
  if (!raw) return { open: false, docId: null, ratio: 0.5 };
  const ratio =
    typeof raw.ratio === "number" && raw.ratio >= 0.2 && raw.ratio <= 0.8 ? raw.ratio : 0.5;
  return {
    open: raw.open === true,
    docId: typeof raw.docId === "string" && raw.docId ? raw.docId : null,
    ratio,
  };
}

export function saveSplitState(s: SplitState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      SPLIT_KEY,
      JSON.stringify({
        open: s.open,
        docId: s.docId,
        ratio: typeof s.ratio === "number" ? s.ratio : 0.5,
      })
    );
  } catch {
    /* ignore */
  }
}

/* ============ اتجاه الفقرات التلقائي (Bidi) ============
 * البرنامج كله RTL، ولما المستخدم يلصق فقرات إنجليزي بيتلخبطوا:
 * القوس بيتقلب «)كده(» والنقطة بتقفز لأول السطر شمال، وعنوان
 * «2. Gradient Coils» بيبقى «Gradient Coils .2» — لأن اتجاه
 * الفقرة نفسه RTL والعلامات المحايدة بتتبدل حسب الاتجاه.
 * الحل: كل بلوك فيه نص حقيقي نحط عليه dir="auto" — المتصفح بيحسّس
 * اتجاه الفقرة من أول حرف قوي لوحده: الفقرة الإنجليزية بتبقى LTR
 * (والأقواس والنقط والأرقام في أماكنها الصح) والفقرة العربية تفضل
 * RTL زي ما هي. المحاذاة يمين بتفضل ثابتة بقاعدة CSS مخصوصة،
 * وده كمان بيصلّح رسم الـ PDF لأن html2canvas بيرسم النص بحسب
 * اتجاه البلوك المحسوب (ctx.direction).
 *
 * 🔒 قفل الاتجاه (طلب المستخدم: «لما بكتب كلمة بالإنجليزي وأقول عربي
 * أو العكس الاقي الاتجه اتغير وأنا مش عاوز كده خالص»):
 * dir="auto" بيفضل بيقيم الاتجاه من أول حرف قوي على مدار اليوم —
 * فالمستخدم لو كتب كلمة إنجليزي في أول سطر عربي، أول حرف قوي بقى
 * إنجليزي والسطر كله بيتقلب LTR فجأة. فبعد ما المتصفح يحسم اتجاه
 * الفقرة من أول حرف قوي، بنقفل الحسم ده dir="rtl" أو dir="ltr"
 * صريحة — والقفل مش بيتفتح غير لو الفقرة بقت فاضية خالص (عشان
 * أول حرف جديد يبدأ حسم جديد). الكتابة المختلطة جوه نفس السطر
 * مبتقلبش الاتجاه خالص بعد كده، وترتيب الكلام بيفضل ثابت. */
const AUTO_DIR_SELECTOR =
  "p, div, h1, h2, h3, h4, h5, h6, li, td, th, blockquote, pre, figcaption";

/* حروف قوية بالاتجاهين — عشان نحكم لو القفل بقى قديم على محتوى اتغير كله */
const STRONG_RTL_RE =
  /[\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u08A0-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const STRONG_LTR_RE = /[A-Za-z\u00C0-\u02AF\u0370-\u03FF\u0400-\u04FF\u1E00-\u1EFF]/;

export function applyAutoDir(root: HTMLElement | null): void {
  if (!root || root.nodeType !== 1) return;
  const blocks = Array.from(
    root.querySelectorAll<HTMLElement>(AUTO_DIR_SELECTOR)
  );
  /* المرحلة 1: الفقرات اللي محتاجة حسم اتجاه بنحط عليها auto مؤقتًا،
   * واللي اتقفل قبل كده بنسيبها — بس لو بقت فاضية بنفك القفل */
  const toResolve: HTMLElement[] = [];
  for (const el of blocks) {
    // صور ومعادلات وأغلفة مش قابلة للتحرير — مالهاش دعوة بالاتجاه
    if (el.closest('[contenteditable="false"]')) continue;
    const hasText = !!(el.textContent && el.textContent.trim());
    const cur = el.getAttribute("dir");
    if (cur === "rtl" || cur === "ltr") {
      // اتجاهها متقفل صريحًا — الكتابة المختلطة مبتقلبهاش.
      // فاضية خالص؟ نفك القفل عشان أول حرف جديد يحدد اتجاهها من جديد
      if (!hasText) {
        el.setAttribute("dir", "auto");
        continue;
      }
      /* إصلاح «نقط نهاية الجمل في مكان غلط» (طلب المستخدم): لو القفل بقى
       * قديم — المستخدم مسح كل العربي وكتب إنجليزي في نفس السطر (أو العكس) —
       * فالنقطة بتقفز لأول الجملة شمال. بنقلب القفل بس لو السطر بقى
       * uniform بالكامل (ولا حرف قوي من الاتجاه التاني) — السطر الموحد
       * مفيهوش غير run واحد فمفيش حاجة هتتقلب ولا كلمة هتتبدل مكانها،
       * بس النقط والأقواس بترجع للجهة الصح. المختلط مسّه زي ما هو. */
      const txt = el.textContent ?? "";
      const hasRtlStrong = STRONG_RTL_RE.test(txt);
      const hasLtrStrong = STRONG_LTR_RE.test(txt);
      if (hasRtlStrong && !hasLtrStrong && cur === "ltr") {
        el.setAttribute("dir", "rtl");
      } else if (hasLtrStrong && !hasRtlStrong && cur === "rtl") {
        el.setAttribute("dir", "ltr");
      }
      continue;
    }
    if (!hasText) {
      // غلاف أو فقرة فاضية — الاتجاه ملوش معنى لحد أول حرف
      if (cur !== "auto") el.setAttribute("dir", "auto");
      continue;
    }
    if (cur !== "auto") el.setAttribute("dir", "auto");
    toResolve.push(el);
  }
  if (!toResolve.length) return;
  /* المرحلة 2: قراءة الاتجاه المحسوب لكل الفقرات مرة واحدة (flush واحد)،
   * وبعدها قفل الحسم صريحًا — القراءة كلها قبل الكتابة عشان مفيش
   * إعادة حساب ستايل بين كل فقرة واللي بعدها */
  const resolved = toResolve.map((el) =>
    getComputedStyle(el).direction === "ltr" ? "ltr" : "rtl"
  );
  toResolve.forEach((el, i) => el.setAttribute("dir", resolved[i]));
}

/* Enter بيقسّم الفقرة والنص الجديد بياخد نسخة من سمات القديم — بما فيها
 * قفل الاتجاه (dir="rtl"/"ltr"). النتيجة: سطر جديد بيبدأ اتجاهه مقفول
 * على اتجاه السطر اللي قبله مش على أول حرف قوي فيه. المراقب بيفك القفل
 * للفقرات الفاضية بس بعد مهلة 220ms — فلو المستخدم كتب بسرعة بعد Enter
 * السطر يفضل على اتجاه موروث غلط (سطر عربي بعد سطر إنجليزي يفضل LTR).
 * فبنرجّع اتجاه نصّي التقسيم (اللي فيه الكارِت واللي قبله) dir="auto"
 * فورًا بشكل متزامن عند الحدث نفسه، عشان كل سطر يحسم اتجاهه من أول
 * حرف قوي فيه بنفسه — والسطور التانية مسّهاش. */
export function resetDirsForParagraphSplit(root: HTMLElement | null): void {
  if (!root || root.nodeType !== 1) return;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const node = sel.anchorNode;
  if (!node || !root.contains(node)) return;
  let el: HTMLElement | null =
    node.nodeType === 1 ? (node as HTMLElement) : node.parentElement;
  let anchor: HTMLElement | null = null;
  while (el && el !== root) {
    if (el.matches(AUTO_DIR_SELECTOR)) {
      anchor = el;
      break;
    }
    el = el.parentElement;
  }
  if (!anchor) return;
  const blocks: HTMLElement[] = [anchor];
  if (anchor.previousElementSibling instanceof HTMLElement)
    blocks.push(anchor.previousElementSibling);
  for (const b of blocks) {
    if (b.getAttribute("dir") !== "auto") b.setAttribute("dir", "auto");
  }
}

/* ============ تطبيع الاتجاه والمسافات للنسخة المنشورة (طلب المستخدم) ============
 * دي بتتطبق على نسخة من المحتوى قبل التنزيل (HTML) أو المشاركة (QR) —
 * بتصلح تلات حاجات كانت بتظهر غلط برّه المحرر:
 *
 * 1) «نقط نهاية الجمل مش في مكانها»: قفل الاتجاه في المحرر ممكن يبقى قديم —
 *    المستخدم مسح العربي وكتب سطر إنجليزي كامل في نفس الفقرة والقفل فضل rtl،
 *    فالنقطة بتقفز لأول الجملة بصريًا (.Mention four...) — هنا بنقلب القفل
 *    لو الفقرة بقى uniform بالكامل (ولا حرف قوي من الاتجاه التاني) —
 *    السطر الموحد فيه run واحد فمفيش كلمة هتتقلب مكانها خالص،
 *    والنقط والأرقام والأقواس بترجع للجهة الصح.
 * 2) «مسافة كبيرة بين الجنب وأول الكلام»: مسافات وnbsp ملزوقة في أول
 *    الفقرة (من اللصق من PDF غالبًا) — بنشيلها من أول text node.
 * 3) المختلط (عربي + إنجليزي في نفس السطر) بيفضل على قفله زي ما هو
 *    — عشان ترتيب الكلام ما يتقلبش بين المحرر والنسخة المنشورة. */
export function normalizeShareBidi(root: HTMLElement | null): void {
  if (!root || root.nodeType !== 1) return;
  const blocks = root.querySelectorAll<HTMLElement>(AUTO_DIR_SELECTOR);
  blocks.forEach((el) => {
    if (el.closest('[contenteditable="false"]')) return;
    const cur = el.getAttribute("dir");
    if (cur === "rtl" || cur === "ltr") {
      const txt = el.textContent ?? "";
      if (txt.trim()) {
        const hasRtl = STRONG_RTL_RE.test(txt);
        const hasLtr = STRONG_LTR_RE.test(txt);
        if (hasRtl && !hasLtr && cur === "ltr") el.setAttribute("dir", "rtl");
        else if (hasLtr && !hasRtl && cur === "rtl") el.setAttribute("dir", "ltr");
      }
    }
    /* المسافات الراوية: أول text node في الفقرة — لو بيبدأ بمسافات
     * أو nbsp (من اللصق) بنشيلهم عشان الكلام يبدأ قصاد الجنب */
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const first = walker.nextNode();
    if (first && first.nodeValue) {
      const stripped = first.nodeValue.replace(/^[ \t\u00a0\u200e\u200f]+/, "");
      if (stripped !== first.nodeValue) first.nodeValue = stripped;
    }
  });
}

/* ============ توقيع الملفات المنزلة (طلب المستخدم) ============
 * جملة توقيع شيك بتظهر تحت في أي ملف بينزل من البرنامج
 * (PDF صفحات / PDF متواصل / Word / PowerPoint)، ومفتاح تشغيل
 * وإيقاف في الصفحة الرئيسية بيحفظ اختيار المستخدم محليًا —
 * لو مقفول أي تصدير بينزل من غير التوقيع خالص. */
export const EXPORT_SIGNATURE_TEXT =
  "Created by Eng. Ziad Hamed | DTU - Autotronics";

const SIGNATURE_KEY = "ar-doc-editor.signature.v1";

export function isExportSignatureEnabled(): boolean {
  try {
    return localStorage.getItem(SIGNATURE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setExportSignatureEnabled(on: boolean): void {
  try {
    localStorage.setItem(SIGNATURE_KEY, on ? "on" : "off");
  } catch {
    /* ignore */
  }
}

/* ============ شريط حجم الخط — تكبير/تصغير الكلام المحدد بالماوس ============
 * المستخدم بيحدد الكلام عادي بالماوس، وبيجرّ الشريط في الصفحة الرئيسية:
 * كل خطوة سحب بتطبّق الحجم الجديد على نفس الكلام من غير مربعات ولا حوارات.
 * • كل نص جوه نطاق التحديد بيتلف في span بحجم البكسل المطلوب
 * • ولو الأب span بيتكفل بالحجم أصلًا (من سحب قبل كده) بيتحدّث هو —
 *   عشان السحب المتكرر ميبقاش بيداخيل spans فوق بعض ويسمن الدوم
 * • المعادلات (KaTeX) بتتكبر مع الغلاف لأنها بتمتط font-size */
/** مقارنة نقطة (عقدة + إزاحة) مع حد من حدود التحديد —
 * بترجع: <0 النقطة قبل الحد، 0 مساوية له، >0 بعده */
function bpCompare(
  range: Range,
  c: Node,
  o: number,
  which: "start" | "end"
): number {
  const doc = range.startContainer.ownerDocument;
  if (!doc) return 0;
  const tmp = doc.createRange();
  try {
    tmp.setStart(c, o);
    tmp.setEnd(c, o);
  } catch {
    return 0;
  }
  return which === "start"
    ? tmp.compareBoundaryPoints(Range.START_TO_START, range)
    : tmp.compareBoundaryPoints(Range.END_TO_END, range);
}

/** هل النص (من العقدة c بطول len) بينسين جوه التحديد بجزء حقيقي؟
 * intersectsNode العادية بتعدّ «لمس الحد» تداخل — فكانت بتكبّر الكلام
 * اللي بعد التحديد كمان لما السحب يتعمل على تحديد اتبنى من حدود عناصر.
 * هنا العد صارم: لازم جزء من النص يكون جوه التحديد فعلاً */
function strictlyInRange(range: Range, c: Node, len: number): boolean {
  // نهايته على بداية التحديد أو قبله — مفيش أي حرف محدد منه
  if (bpCompare(range, c, len, "start") <= 0) return false;
  // بدايته على نهاية التحديد أو بعدها — مفيش أي حرف محدد منه
  if (bpCompare(range, c, 0, "end") >= 0) return false;
  return true;
}

export function applyFontSizeInContent(
  root: HTMLElement,
  range: Range,
  px: number
): HTMLElement[] {
  const touched: HTMLElement[] = [];
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n: Node | null = null;
  while ((n = walker.nextNode())) {
    const t = n as Text;
    if (t.length > 0 && strictlyInRange(range, t, t.length)) nodes.push(t);
  }
  for (const t0 of nodes) {
    // نصوص المعادلات بيتتلمس من الغلاف بتاعها تحت — ممنوع نلفها هنا
    if (t0.parentElement?.closest(".math-rendered")) continue;
    /* ⚠️ بنقبض على هوية الطرفين وإزاحاتهم قبل أي splitText —
     * splitText بيعدّل الـRange نفسه لوحده (بيحول طرف العقدة المقسومة
     * للعقدة الجديدة) ففحص t0 === range.endContainer بعد التقسيم
     * بيفشل وبيخلي باقي السطر يدخل في التكبير غلط */
    const startIsT0 = t0 === range.startContainer;
    const endIsT0 = t0 === range.endContainer;
    const startOff = startIsT0 ? range.startOffset : 0;
    const endOff = endIsT0 ? range.endOffset : t0.length;
    let t: Text = t0;
    if (startOff > 0) t = t.splitText(startOff) as Text;
    const relEnd = endIsT0 ? endOff - startOff : t.length;
    if (relEnd < t.length) t.splitText(relEnd);
    const p = t.parentElement as HTMLElement | null;
    /* ⚠️ بنعيد استخدام الـ span الأب بس لو الجزء المتحدد هو محتواه كله —
     * لو التحديد جزء من الـ span، تكبير الـ span نفسه كان يكبر كلام
     * مش متحدد كمان (طلب المستخدم: التكبير يشتغل على الجزء المتحدد بس) */
    if (
      p &&
      p.tagName === "SPAN" &&
      !p.getAttribute("class") &&
      p.style.fontSize &&
      p.childNodes.length === 1 &&
      p.firstChild === t
    ) {
      p.style.fontSize = `${px}px`;
      touched.push(p);
      continue;
    }
    const span = document.createElement("span");
    span.style.fontSize = `${px}px`;
    t.parentNode?.insertBefore(span, t);
    span.appendChild(t);
    touched.push(span);
  }
  root.querySelectorAll<HTMLElement>(".math-rendered").forEach((el) => {
    if (strictlyInRange(range, el, el.childNodes.length)) {
      el.style.fontSize = `${px}px`;
      touched.push(el);
    }
  });
  return touched;
}

/** تكبير/تصغير كل الكلام المكتوب في منطقة الكتابة — لما مفيش تحديد (طلب المستخدم):
 * لو المستخدم ما حددش كلام وشغّل الشريط أو A-/A+ يبقى الحجم يتطبق على كل الكلام،
 * ولو حدد جزء معين يبقى على الجزء المتحدد بس — نفس آلية التحديد بالظبط
 * (لف كل نص بـ span بحجم خط) عشان التصدير والمعادلات يفضلوا سليمين */
export function applyFontSizeToAllContent(
  root: HTMLElement,
  px: number
): HTMLElement[] {
  const touched: HTMLElement[] = [];
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n: Node | null = null;
  while ((n = walker.nextNode())) {
    const t = n as Text;
    // نصوص المعادلات بتتظبط من الغلاف بتاعها تحت — ممنوع نلفها هنا
    if (t.length > 0 && !t.parentElement?.closest(".math-rendered")) nodes.push(t);
  }
  for (const t0 of nodes) {
    const p = t0.parentElement as HTMLElement | null;
    /* بنعيد استخدام الـ span الأب بس لو محتواه كله النص ده لوحده —
     * غير كده بنلف النص بـ span جديد عشان الكلام التاني في الـ span يفضل بحجمه */
    if (
      p &&
      p.tagName === "SPAN" &&
      !p.getAttribute("class") &&
      p.style.fontSize &&
      p.childNodes.length === 1 &&
      p.firstChild === t0
    ) {
      p.style.fontSize = `${px}px`;
      touched.push(p);
      continue;
    }
    const span = document.createElement("span");
    span.style.fontSize = `${px}px`;
    t0.parentNode?.insertBefore(span, t0);
    span.appendChild(t0);
    touched.push(span);
  }
  root.querySelectorAll<HTMLElement>(".math-rendered").forEach((el) => {
    el.style.fontSize = `${px}px`;
    touched.push(el);
  });
  return touched;
}
