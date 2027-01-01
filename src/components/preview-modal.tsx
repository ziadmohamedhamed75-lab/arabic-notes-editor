"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Download,
  Pencil,
  Loader2,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Images,
  PanelTopClose,
  PanelTopOpen,
} from "lucide-react";
import { PAGE_W } from "@/lib/doc-utils";
import { getPaperSize } from "@/lib/paginate";

interface PreviewModalProps {
  open: boolean;
  pages: HTMLElement[];
  loading: boolean;
  downloading: boolean;
  imgCounts?: { pasted: number; fromPdf: number };
  onClose: () => void;
  onEdit: () => void;
  onDownload: () => void;
  onAdjust: () => void;
}

export default function PreviewModal(props: PreviewModalProps) {
  if (!props.open) return null;
  return <PreviewModalInner {...props} />;
}

function PreviewModalInner({
  pages,
  loading,
  downloading,
  imgCounts,
  onClose,
  onEdit,
  onDownload,
  onAdjust,
}: PreviewModalProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [zoom, setZoom] = useState(1);
  const [goto, setGoto] = useState("");
  const [current, setCurrent] = useState(1);
  // سهم خفي/إظهار شريط المعاينة — زي اللي في الصفحة الرئيسية بالظبط
  const [barHidden, setBarHidden] = useState(false);
  // عداد الصور الحقيقي من الصفحات نفسها — بيتحسب مع كل بناء جديد للمعاينة
  // (useMemo بدل effect — مفيش رندر زايد ومفيش تحذير)
  const counts = useMemo(() => {
    let pasted = 0;
    let fromPdf = 0;
    pages.forEach((p) => {
      p.querySelectorAll("img").forEach((im) => {
        if (im.closest(".pdf-img-wrap")) fromPdf += 1;
        else pasted += 1;
      });
    });
    return { pasted, fromPdf };
  }, [pages]);

  const shownCounts = imgCounts ?? counts;

  // close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // mount the REAL pdf pages (same elements used for the download)
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    mount.replaceChildren();
    pageRefs.current = [];
    pages.forEach((p, i) => {
      const wrap = document.createElement("div");
      wrap.className = "pv-page-wrap";
      wrap.appendChild(p);
      mount.appendChild(wrap);
      pageRefs.current[i] = wrap;
    });
  }, [pages]);

  // scale pages to fit the window width
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth - 56;
      // صفحات الـ PDF ليها نفس عرض الورقة في المحرر (متغير) — التقريب بيتحسب عليها
      const pageW = getPaperSize().w || PAGE_W;
      setZoom(Math.min(1, Math.max(0.25, w / pageW)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // track which page is visible while scrolling
  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || pages.length === 0) return;
    const center = el.scrollTop + el.clientHeight / 2;
    let found = 1;
    for (let i = 0; i < pageRefs.current.length; i += 1) {
      const p = pageRefs.current[i];
      if (p && p.offsetTop <= center) found = i + 1;
    }
    setCurrent(found);
  }, [pages.length]);

  const goToPage = () => {
    const n = parseInt(goto, 10);
    if (!Number.isNaN(n) && n >= 1 && n <= pages.length) {
      pageRefs.current[n - 1]?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const scrollByPage = (dir: 1 | -1) => {
    const target = Math.min(pages.length, Math.max(1, current + dir));
    pageRefs.current[target - 1]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-zinc-100/97 backdrop-blur-sm">
      {/* زرار إظهار الشريط — صغير وشيك، بيظهر بس لما شريط المعاينة يكون مخفي */}
      {barHidden && (
        <button
          type="button"
          title="إظهار شريط المعاينة"
          aria-label="إظهار شريط المعاينة"
          onClick={() => setBarHidden(false)}
          className="fixed left-2.5 top-2.5 z-[110] inline-flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 bg-white/95 text-zinc-600 shadow-md shadow-zinc-900/10 backdrop-blur transition hover:scale-[1.08] hover:text-zinc-900"
        >
          <PanelTopOpen className="h-3.5 w-3.5 text-violet-600" />
        </button>
      )}
      {/* top bar */}
      {!barHidden && (
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-white/95 px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-sm font-extrabold text-zinc-900 sm:text-base">
            معاينة PDF النهائي
          </span>
          <span className="hidden rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-bold text-violet-700 sm:inline">
            {pages.length > 0 ? `${pages.length} صفحة` : "..."}
          </span>
          {/* مربع عداد الصور — زي اللي في الشريط بالظبط: الملصوقة منفصلة عن صور الـ PDF */}
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[11.5px] font-extrabold text-zinc-600"
            title="عدد الصور اللي لصقتها بنفسك — وعدد صور صفحات ملف PDF اللي رفعتها (زي المربع اللي في الشريط)"
          >
            <Images className="h-3.5 w-3.5 text-violet-600" aria-hidden />
            <span>ملصوقة</span>
            <span className="min-w-[18px] rounded-full bg-violet-100 px-1.5 text-center leading-4 text-violet-700">
              {shownCounts.pasted}
            </span>
            <span className="h-3 w-px bg-zinc-200" aria-hidden />
            <span>PDF</span>
            <span className="min-w-[18px] rounded-full bg-violet-100 px-1.5 text-center leading-4 text-violet-700">
              {shownCounts.fromPdf}
            </span>
          </span>
        </div>
        <button
          onClick={onAdjust}
          disabled={loading || pages.length === 0}
          title="بيظبط الفراغات الكبيرة والفواصل المغطية على الكلام قبل التنزيل"
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 text-[13px] font-black text-amber-700 transition hover:bg-amber-100 disabled:opacity-50"
        >
          <SlidersHorizontal className="h-4 w-4" />
          التظبيط
        </button>
        <button
          onClick={onEdit}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-3 text-[13px] font-bold text-zinc-700 transition hover:bg-zinc-50"
        >
          <Pencil className="h-4 w-4" />
          رجوع للتعديل
        </button>
        <button
          onClick={onDownload}
          disabled={loading || downloading || pages.length === 0}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-violet-600 px-3.5 text-[13px] font-bold text-white shadow-md shadow-violet-600/25 transition hover:bg-violet-500 disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          {downloading ? "جاري التنزيل..." : "تنزيل PDF الآن"}
        </button>
        {/* سهم خفي الشريط — زي اللي في الصفحة الرئيسية */}
        <button
          type="button"
          title="خفي شريط المعاينة — مساحة أكبر للصفحات"
          aria-label="خفي شريط المعاينة"
          onClick={() => setBarHidden(true)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-500 transition hover:bg-zinc-50 hover:text-zinc-800"
        >
          <PanelTopClose className="h-4.5 w-4.5" />
        </button>
        <button
          onClick={onClose}
          aria-label="إغلاق المعاينة"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-500 transition hover:bg-zinc-50 hover:text-zinc-800"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>
      )}

      {/* pages — نفس صفحات الـ PDF بالظبط */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="nice-scroll flex-1 overflow-y-auto px-3 py-5"
      >
        {loading ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-zinc-500">
            <Loader2 className="h-9 w-9 animate-spin text-violet-600" />
            <p className="text-sm font-bold">جاري تجهيز المعاينة بالصفحات...</p>
          </div>
        ) : (
          <div
            ref={mountRef}
            className="mx-auto flex flex-col items-center gap-6"
            style={{ zoom }}
          />
        )}
      </div>

      {/* bottom nav bar */}
      {!loading && pages.length > 0 && (
        <div className="flex items-center justify-center gap-2 border-t border-zinc-200 bg-white/95 px-3 py-2.5">
          <button
            onClick={() => scrollByPage(-1)}
            disabled={current <= 1}
            aria-label="الصفحة السابقة"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="min-w-[110px] text-center text-sm font-extrabold text-zinc-800">
            صفحة {current} من {pages.length}
          </span>
          <button
            onClick={() => scrollByPage(1)}
            disabled={current >= pages.length}
            aria-label="الصفحة التالية"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="mx-1 hidden h-6 w-px bg-zinc-200 sm:block" />
          <span className="hidden text-xs font-bold text-zinc-500 sm:inline">
            انتقل الى صفحة:
          </span>
          <input
            value={goto}
            onChange={(e) => setGoto(e.target.value.replace(/[^0-9]/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && goToPage()}
            placeholder={`1/${pages.length}`}
            inputMode="numeric"
            aria-label="رقم الصفحة"
            spellCheck={false}
            className="h-9 w-16 rounded-full border border-zinc-300 bg-white px-2 text-center text-sm font-bold text-zinc-800 outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
          />
          <button
            onClick={goToPage}
            className="inline-flex h-9 items-center rounded-full bg-violet-100 px-3 text-[13px] font-bold text-violet-700 transition hover:bg-violet-200"
          >
            ذهاب
          </button>
        </div>
      )}
    </div>
  );
}
