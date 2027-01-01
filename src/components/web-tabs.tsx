"use client";

import {
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import { Globe, Plus, X, ExternalLink, FileText, RefreshCw } from "lucide-react";

/* ============ تبويبات المواقع — تختار موقع (يوتيوب وأي موقع) ينحط في الناحية ============
 * المتصفح نفسه بيسيب أي موقع يقرا تبويبات كروم التانية (ده حماية ثابتة في كل المتصفحات)،
 * فالشغلانة اتعملت بشكل أحسن: بتحط التبويبات اللي فاتحها مرة واحدة (لصق الرابط)،
 * وبتفضل محفوظة حتى لو قفلت الصفحة — وبعدين بتفتح أي واحد منهم في أي ناحية بضغطة.
 * يوتيوب بيتحول لصيغة العرض الجاهزة لوحده عشان الفيديو يشتغل جوه الناحية فعلاً */

export interface WebTab {
  id: string;
  /** رابط العرض الجاهز جوه الصفحة (يوتيوب بييجي بصيغة embed) */
  url: string;
  /** الرابط الأصلي زي ما اتنسخ من كروم — لزرار «افتح في كروم» */
  orig: string;
  title: string;
  addedAt: number;
}

/** تبويب كروم حيّ — بيجي من إضافة كروم الصغيرة اللي بتبعت المفتوح عندك */
export interface ChromeTabInfo {
  id: string;
  title: string;
  url: string;
  active?: boolean;
}

/** التبويبات اللي إضافة كروم بعتها — اللي فاتحها في كروم دلوقتي */
export async function fetchChromeTabs(): Promise<ChromeTabInfo[]> {
  try {
    const r = await fetch("/api/browser-tabs", { cache: "no-store" });
    if (!r.ok) return [];
    const d = (await r.json()) as { tabs?: ChromeTabInfo[] };
    return Array.isArray(d?.tabs) ? d.tabs.slice(0, 50) : [];
  } catch {
    return [];
  }
}

const WEB_TABS_KEY = "ar-doc-editor.web-tabs";

/* أسماء شيك للمواقع المعروفة بدل اسم الدومين الخام */
const KNOWN_SITES: Record<string, string> = {
  "youtube.com": "يوتيوب",
  "m.youtube.com": "يوتيوب",
  "youtu.be": "يوتيوب",
  "google.com": "جوجل",
  "wikipedia.org": "ويكيبيديا",
  "ar.wikipedia.org": "ويكيبيديا",
  "en.wikipedia.org": "ويكيبيديا",
  "facebook.com": "فيسبوك",
  "x.com": "إكس (تويتر)",
  "twitter.com": "إكس (تويتر)",
  "instagram.com": "إنستجرام",
  "tiktok.com": "تيك توك",
  "github.com": "جيت هاب",
  "web.telegram.org": "تيليجرام",
  "vimeo.com": "فيميو",
  "reddit.com": "ريديت",
  "stackoverflow.com": "ستاك أوفرفلو",
  "medium.com": "مديوم",
  "quora.com": "كورا",
  "twitch.tv": "تويتش",
  "soundcloud.com": "ساوند كلاود",
  "bilibili.com": "بيلي بيلي",
  "facebook.com.eg": "فيسبوك",
};

/** اسم الموقع من الرابط — بالعربي للمواقع المعروفة، وغير كده اسم الدومين */
export function guessTitleFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (KNOWN_SITES[host]) return KNOWN_SITES[host];
    // آخر جزئين (site.com) هندور عليهم في القايمة
    const parts = host.split(".");
    if (parts.length >= 2) {
      const two = parts.slice(-2).join(".");
      if (KNOWN_SITES[two]) return KNOWN_SITES[two];
    }
    const core = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
    return core ? core.charAt(0).toUpperCase() + core.slice(1) : host;
  } catch {
    return "موقع";
  }
}

/** تنظيف الرابط وتجهيزه للعرض:
 * - بيضيف https:// لو ناقص
 * - بيرفض غير http/https (أمان)
 * - يوتيوب بيتحول لصيغة العرض الجاهزة عشان يشتغل فعلاً جوه الناحية */
export function normalizeWebUrl(raw: string): { embed: string; orig: string } | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) {
    if (/^[\w-]+(\.[\w-]+)+/.test(s)) s = "https://" + s;
    else return null;
  }
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    let embed = u.toString();
    const host = u.hostname.replace(/^www\./, "");
    const ytId = /^[\w-]{11}$/;
    if (host === "youtube.com" || host === "m.youtube.com") {
      const v = u.searchParams.get("v");
      const list = u.searchParams.get("list");
      const sh = u.pathname.match(/^\/shorts\/([\w-]{11})/);
      if (sh && ytId.test(sh[1])) embed = `https://www.youtube.com/embed/${sh[1]}`;
      else if (v && ytId.test(v)) embed = `https://www.youtube.com/embed/${v}`;
      else if (list) embed = `https://www.youtube.com/embed/videoseries?list=${list}`;
    } else if (host === "youtu.be") {
      const m = u.pathname.slice(1).match(/^[\w-]{11}/);
      if (m) embed = `https://www.youtube.com/embed/${m[0]}`;
    }
    return { embed, orig: u.toString() };
  } catch {
    return null;
  }
}

/** التبويبات المحفوظة — بتفضل موجودة حتى لو قفلت الصفحة */
export function loadWebTabs(): WebTab[] {
  try {
    const raw = localStorage.getItem(WEB_TABS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as WebTab[];
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((t) => t && typeof t.id === "string" && typeof t.url === "string")
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function saveWebTabs(tabs: WebTab[]) {
  try {
    localStorage.setItem(WEB_TABS_KEY, JSON.stringify(tabs.slice(0, 30)));
  } catch {
    /* التخزين ممتلئ أو مقفول — بنكمّل عادي من غير حفظ */
  }
}

/* ---------- عارض الموقع جوه الناحية — iframe بملاحظة صغيرة وفتح في كروم ---------- */
export function WebFrame({
  tab,
  className,
}: {
  tab: WebTab;
  className?: string;
}) {
  let host = "";
  try {
    host = new URL(tab.orig).hostname.replace(/^www\./, "");
  } catch {
    host = "";
  }
  return (
    <div
      className={`flex min-h-0 min-w-0 flex-col bg-white ${className ?? ""}`}
      aria-label={`الموقع ${tab.title} مفتوح في الناحية دي`}
    >
      <div className="flex shrink-0 items-center gap-1.5 border-b border-zinc-200/70 bg-white px-2 py-1.5">
        <Globe className="h-4 w-4 shrink-0 text-sky-600" aria-hidden />
        <span className="min-w-0 truncate text-[12px] font-extrabold text-zinc-700">
          {tab.title}
        </span>
        {host && (
          <span dir="ltr" className="hidden shrink-0 text-[10.5px] font-bold text-zinc-400 md:inline">
            {host}
          </span>
        )}
        <span className="flex-1" />
        <a
          href={tab.orig}
          target="_blank"
          rel="noreferrer"
          title="افتح الموقع ده في تبويب كروم كامل"
          className="split-mini-btn"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span className="ms-1 hidden sm:inline">افتح في كروم</span>
        </a>
      </div>
      <div className="relative min-h-0 flex-1 bg-white">
        <iframe
          key={tab.id}
          src={tab.url}
          title={tab.title}
          className="absolute inset-0 h-full w-full border-0 bg-white"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write"
        />
      </div>
      <p className="shrink-0 px-2 py-1 text-center text-[10px] font-bold leading-4 text-zinc-400">
        لو الصفحة ظهرت فاضية — الموقع ده بيمانع يفتح جوه صفحات تانية، دوس «افتح في كروم» وهيتفتح لك كامل
      </p>
    </div>
  );
}

/* ---------- سطر التبويبات: مربع الاختيار + زرار ضيف تبويب + قايمة الإدارة ---------- */
export function WebTabBar({
  side,
  tabs,
  value,
  onPick,
  onAdd,
  onRemove,
  onBack,
}: {
  /** أنهي ناحية — عشان النصوص تبقى واضحة من غير لغبطة */
  side: "main" | "split";
  tabs: WebTab[];
  /** التبويب المفتوح دلوقتي في الناحية دي — "" يعني مفيش */
  value: string;
  onPick: (id: string) => void;
  onAdd: (rawUrl: string, title: string) => void;
  onRemove: (id: string) => void;
  onBack: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [urlIn, setUrlIn] = useState("");
  const [nameIn, setNameIn] = useState("");
  // تبويبات كروم الحيّة — اللي فاتحها في كروم دلوقتي (بتيجي من إضافة كروم)
  const [chromeTabs, setChromeTabs] = useState<ChromeTabInfo[]>([]);
  const [chromeLoading, setChromeLoading] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const open = value !== "";
  const sideName = side === "main" ? "الناحية اليمين" : "الناحية التانية";

  const refreshChromeTabs = useCallback(async () => {
    // خطوة انتظار صغيرة — عشان تحديث الحالة ما يحصلش مباشرة جوه مسار الـ effect
    await Promise.resolve();
    setChromeLoading(true);
    const t = await fetchChromeTabs();
    setChromeTabs(t);
    setChromeLoading(false);
  }, []);

  // دوسة بره القايمة بتقفلها — من غير لزوق
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [menuOpen]);

  // القايمة مفتوحة: بتجيب تبويبات كروم فورًا وبتحدّها كل شوية
  // عشان أي تبويب بتفتحه في كروم يظهر هنا لوحده — من غير لغبطة
  useEffect(() => {
    if (!menuOpen) return;
    // الجلب الأولي متأخر نبضة واحدة — من غير رندر متتالي جوه الـ effect
    const t0 = setTimeout(() => void refreshChromeTabs(), 0);
    const iv = setInterval(() => void refreshChromeTabs(), 4000);
    return () => {
      clearTimeout(t0);
      clearInterval(iv);
    };
  }, [menuOpen, refreshChromeTabs]);

  // القايمة بتفتح على مؤشر الكتابة فورًا — بتلصق وتدوس
  useEffect(() => {
    if (menuOpen) urlRef.current?.focus();
  }, [menuOpen]);

  const submit = () => {
    if (!urlIn.trim()) {
      return;
    }
    onAdd(urlIn, nameIn);
    setUrlIn("");
    setNameIn("");
    setMenuOpen(false);
  };

  return (
    <div
      className="relative flex shrink-0 items-center gap-1.5 border-b border-zinc-200/70 bg-white px-2 py-1.5"
      data-web-bar={side}
    >
      <Globe className="h-4 w-4 shrink-0 text-sky-600" aria-hidden />
      <select
        value={value}
        onChange={(e) => onPick(e.target.value)}
        aria-label={`اختار تبويب موقع يفتح في ${sideName}`}
        title={`اختار تبويب موقع يفتح في ${sideName} — التبويبات بتفضل محفوظة`}
        className="h-8 min-w-0 max-w-[55%] shrink cursor-pointer rounded-lg border border-zinc-200 bg-white px-2 text-[12px] font-extrabold text-zinc-700 outline-none transition hover:border-sky-300 focus:border-sky-400"
      >
        <option value="">بدون موقع — المستند قدامك</option>
        {tabs.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title}
          </option>
        ))}
      </select>
      {open && (
        <button
          type="button"
          title="رجوع للمستند — تقفل الموقع من الناحية دي"
          aria-label="رجوع للمستند"
          className="split-mini-btn"
          onClick={onBack}
        >
          <FileText className="h-4 w-4" />
        </button>
      )}
      <span className="flex-1" />
      <button
        type="button"
        title="ضيف تبويب موقع — الصق رابط من كروم (يوتيوب وأي موقع)"
        aria-label="ضيف تبويب موقع"
        className="split-mini-btn"
        onClick={() => setMenuOpen((v) => !v)}
      >
        <Plus className="h-4 w-4" />
      </button>

      {menuOpen && (
        <div
          ref={menuRef}
          role="dialog"
          aria-label="إضافة تبويب موقع"
          className="absolute end-0 top-full z-[120] mt-1.5 w-[300px] rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xl shadow-zinc-900/15"
        >
          {/* تبويبات كروم المفتوحة عندك دلوقتي — بتيجي من إضافة كروم الصغيرة */}
          <div className="mb-2 rounded-xl border border-sky-100 bg-sky-50/60 p-2">
            <div className="mb-1.5 flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden />
              <p className="min-w-0 flex-1 text-[11px] font-black leading-4 text-sky-700">
                تبويبات كروم المفتوحة عندك دلوقتي — دوسة واحدة تفتحه هنا
              </p>
              <button
                type="button"
                title="حدّث القايمة من كروم"
                aria-label="حدّث تبويبات كروم"
                onClick={() => void refreshChromeTabs()}
                className="shrink-0 rounded-md p-1 text-sky-600 transition hover:bg-sky-100"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${chromeLoading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
            {chromeTabs.length > 0 ? (
              <div className="nice-scroll max-h-[150px] space-y-1 overflow-y-auto">
                {chromeTabs.map((ct) => {
                  let host = "";
                  try {
                    host = new URL(ct.url).hostname.replace(/^www\./, "");
                  } catch {
                    host = "";
                  }
                  return (
                    <button
                      key={ct.id}
                      type="button"
                      title={`افتح «${ct.title || host}» في ${sideName}`}
                      onClick={() => {
                        onAdd(ct.url, ct.title);
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-1.5 rounded-lg border border-sky-100 bg-white px-2 py-1.5 text-start transition hover:border-sky-300 hover:shadow-sm"
                    >
                      {ct.active && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                          title="التبويب النشط دلوقتي في كروم"
                          aria-hidden
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate text-[11.5px] font-extrabold text-zinc-700">
                        {ct.title?.trim() || host || "بدون اسم"}
                      </span>
                      <span dir="ltr" className="shrink-0 text-[9.5px] font-bold text-zinc-400">
                        {host}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[10.5px] font-bold leading-4 text-sky-700/70">
                {chromeLoading
                  ? "بجيب التبويبات من كروم..."
                  : "مفيش تبويبات واصلة — سطّب إضافة كروم الصغيرة اللي في فولدر البرنامج (chrome-extension-tabs) وهتلاقي التبويبات هنا لوحدها"}
              </p>
            )}
          </div>

          <p className="mb-2 text-[11.5px] font-black leading-5 text-zinc-400">
            أو الصق رابط الموقع أو فيديو يوتيوب — التبويب بيتحفظ ويظهر في المربعين
          </p>
          <input
            ref={urlRef}
            value={urlIn}
            onChange={(e) => setUrlIn(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
            placeholder="https://www.youtube.com/watch?v=..."
            dir="ltr"
            aria-label="رابط الموقع"
            className="mb-2 h-9 w-full rounded-lg border border-zinc-200 px-2.5 text-[12.5px] font-bold text-zinc-700 outline-none transition focus:border-sky-400"
          />
          <input
            value={nameIn}
            onChange={(e) => setNameIn(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
            placeholder="اسم التبويب (اختياري)"
            aria-label="اسم التبويب"
            className="mb-2 h-9 w-full rounded-lg border border-zinc-200 px-2.5 text-[12.5px] font-extrabold text-zinc-700 outline-none transition focus:border-sky-400"
          />
          <button
            type="button"
            onClick={submit}
            className="h-8 w-full rounded-lg bg-sky-600 text-[12px] font-extrabold text-white shadow-sm shadow-sky-600/25 transition hover:bg-sky-500"
          >
            افتح في {sideName}
          </button>
          {tabs.length > 0 && (
            <div className="mt-3 border-t border-zinc-100 pt-2">
              <p className="mb-1.5 text-[11px] font-black text-zinc-400">
                التبويبات المحفوظة ({tabs.length})
              </p>
              <div className="nice-scroll max-h-[180px] space-y-1 overflow-y-auto">
                {tabs.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center gap-1.5 rounded-lg border border-zinc-100 bg-zinc-50/60 px-2 py-1.5"
                  >
                    <Globe className="h-3.5 w-3.5 shrink-0 text-sky-500" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-[11.5px] font-extrabold text-zinc-600">
                      {t.title}
                    </span>
                    <button
                      type="button"
                      title="مسح التبويب من القايمة"
                      aria-label={`مسح تبويب ${t.title}`}
                      onClick={() => onRemove(t.id)}
                      className="shrink-0 rounded-md p-1 text-zinc-400 transition hover:bg-red-50 hover:text-red-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
