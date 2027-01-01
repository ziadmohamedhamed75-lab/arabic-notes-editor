"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Eraser,
  Sigma,
  Undo2,
  Redo2,
  Copy,
  Eye,
  Download,
  FileUp,
  FileText,
  Images,
  Loader2,
  X,
  PanelTopClose,
  PanelTopOpen,
  Columns2,
  Maximize2,
  Minimize2,
  ArrowDownToLine,
  AlignRight,
  AlignCenter,
  AlignLeft,
  ArrowRight,
  ArrowLeft,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  PAGE_H,
  PAGE_W,
  formatClock,
  formatDayName,
  formatFullDate,
  saveDoc,
  getDocFull,
  getLastDocId,
  newId,
  deleteDoc,
  compressImageFile,
  convertEquationsInRoot,
  pdfToPageImages,
  downloadPageImagesAsFiles,
  downloadPagesAsMergedPdf,
  PdfPasswordError,
  htmlToPlainText,
  insertHtmlReliably,
  waitForImages,
  fetchToDataUrl,
  dataUrlToFile,
  clipboardHtmlToSegments,
  buildMathSpan,
  listDocsFull,
  hardenImageShells,
  ensureTrailingParagraph,
  removeLegacyDuplicateImages,
  stripLegacyCleanViewClasses,
  purgeLegacyCleanViewStorage,
  removeAdjacentDuplicateImages,
  removeIconImages,
  beautifyDocumentFonts,
  restoreOriginalDocumentFonts,
  organizePlainTextToHtml,
  trashDoc,
  restoreDoc,
  listTrash,
  saveDocPosition,
  getDocPosition,
  setLastDocId,
  sanitizeClipboardHtml,
  loadSplitState,
  saveSplitState,
  startImageDragSession,
  migrateImageNotesToParagraphs,
  attachEmptyParagraphCaretFix,
  buildTableCopyFragment,
  repairOrphanTablePartsInHolder,
  embedAncestorFontInFragment,
  computedFontProps,
  registerOriginalFonts,
  type StoredDoc,
  type TrashedDoc,
  type PdfPageImage,
  type ClipSegment,
} from "@/lib/doc-utils";
import {
  buildPdfPages,
  exportPagesToPdf,
  exportContinuousPdf,
  auditPages,
  type BuiltPages,
} from "@/lib/paginate";
import PreviewModal from "./preview-modal";
import PdfUploadDialog from "./pdf-upload-dialog";
import ConfirmDialog from "./confirm-dialog";
import ImageLayoutDialog from "./image-layout-dialog";
import DocsSidebar from "./docs-sidebar";
import SplitPane, { type SplitPaneHandle } from "./split-pane";

/* ألوان جاهزة شيك للنص — قايمة سريعة + لون من عندك */
const TEXT_COLORS: { hex: string; name: string }[] = [
  { hex: "#1a1a1a", name: "أسود (اللون العادي)" },
  { hex: "#dc2626", name: "أحمر" },
  { hex: "#ea580c", name: "برتقاني" },
  { hex: "#d97706", name: "عنابي/كهرماني" },
  { hex: "#65a30d", name: "زيتوني" },
  { hex: "#16a34a", name: "أخضر" },
  { hex: "#0d9488", name: "تركواز" },
  { hex: "#0284c7", name: "سماوي" },
  { hex: "#7c3aed", name: "بنفسجي" },
  { hex: "#c026d3", name: "فوشيا" },
  { hex: "#db2777", name: "بينك" },
  { hex: "#78350f", name: "بني" },
  { hex: "#6b7280", name: "رمادي" },
];

/* أصغر عرض مسموح للصورة بالبيكسل (عرض CSS جوه الورقة) — نفس الحد في المقابض والزووم */
const IMG_MIN_W = 60;

interface UploadState {
  open: boolean;
  loading: boolean;
  fileName: string;
  pageCount: number;
  /** الملف متأمن بباسورد — الحوار يطلب الباسورد بدل رسالة الفشل */
  needPassword: boolean;
  /** الباسورد اللي اتكتب غلط — نعرض رسالة تنبيه فوق الحقل */
  wrongPassword: boolean;
  /** تقدم قراءة الملف: عدد الصفحات اللي خلصت من الإجمالي — عشان الملفات الضخمة
   * المستخدم يشوف إن البرنامج شغال ومش واقف */
  progressDone: number;
  progressTotal: number;
}

const UPLOAD_IDLE: UploadState = {
  open: false,
  loading: false,
  fileName: "",
  pageCount: 0,
  needPassword: false,
  wrongPassword: false,
  progressDone: 0,
  progressTotal: 0,
};

/* مين اللي طلب رفع الـ PDF — الرئيسي ولا النص التاني؟ بنسجله وقت الضغط على زرار الرفع
 * عشان صفحات الملف تنزل في الورقة اللي زرارها اتداس بالظبط */
type UploadTarget = "main" | "split";

/* معرّفات ثابتة للإشعارات اللي بتتحدث بدل ما تتراكم — عشان الإشعارات تطلع نضيفة من غير لغبطة */
const DL_TOAST_ID = "pdf-dl-progress";
const DL_CONT_TOAST_ID = "pdf-dl-continuous";
/* تنزيل صفحات الـ PDF من حوار الرفع (صور لوحدها / ملف PDF مجمّع) */
const PDF_PAGES_DL_ID = "pdf-pages-dl";
const UNDO_TOAST_ID = "hist-undo";
const REDO_TOAST_ID = "hist-redo";

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  action: () => void;
}

export default function DocEditor() {
  /* ---------- state ---------- */
  const [title, setTitle] = useState("");
  const [currentId, setCurrentId] = useState("");
  const [areaW, setAreaW] = useState(1200);
  const [paperH, setPaperH] = useState(PAGE_H);
  /* العدّ الداخلي لرقم الصفحة لسه شغال (بيتغذي منطق الفواصل في وضع الانقسام)،
   * بس العدّاد الظاهر «صفحة X من Y» اتشال من الشريط نهائيًا — المستخدم طلب شيل
   * الشريط اللي فيه أرقام الصفحات من الواجهة */
  const [, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  // مواقع الفواصل للعدّ بتاع «صفحة X من Y» في التولبار — ref مش state
  // لأن مفيش حاجة بتترسم منها على الورقة بعد شيل شريط الفواصل
  const breaksRef = useRef<number[]>([]);
  const [now, setNow] = useState<Date | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPages, setPreviewPages] = useState<HTMLElement[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  /* التنزيل المتواصل — ملف واحد من غير فواصل (زرار لوحده) */
  const [downloadingCont, setDownloadingCont] = useState(false);
  const [upload, setUpload] = useState<UploadState>(UPLOAD_IDLE);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [imgLayout, setImgLayout] = useState<{ open: boolean; urls: string[] }>({
    open: false,
    urls: [],
  });
  // مربع عداد الصور: الملصوقة بنفسك منفصلة عن صور صفحات الـ PDF المرفوع
  const [imgCounts, setImgCounts] = useState({ pasted: 0, fromPdf: 0 });
  // زرار مسح الصورة — بيظهر على الصورة اللي الماوس واقف عليها
  const [imgDel, setImgDel] = useState<{ x: number; y: number } | null>(null);
  // زرار خفي/إظهار شريط الأدوات — لما يختفي بيبقى فيه مساحة كتابة أكبر
  const [barHidden, setBarHidden] = useState(false);
  // تحديد الصورة عشان تغيير مقاسها بالماوس — الإطار والمقابض بإحداثيات الشاشة
  const [imgSel, setImgSel] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // شريط أدوات الصورة العائم: المحاذاة الحالية + نسبة الزووم + شارة المقاس أثناء السحب
  const [imgAlign, setImgAlign] = useState<"right" | "center" | "left" | "">("");
  const [imgZoomPct, setImgZoomPct] = useState(100);
  const [imgSizeTip, setImgSizeTip] = useState<string | null>(null);
  // قايمة المستندات الجانبية — تضيف وتسمي وتعدل الاسم وتمسح من غير لغبطة
  const [docsList, setDocsList] = useState<StoredDoc[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // المحذوفات: المستندات الممسوحة — بتترجع بزرار واحد ومش بتتمسح علطول
  const [trashList, setTrashList] = useState<TrashedDoc[]>([]);
  // وضع الانقسام: نص تاني جنب المستند الحالي فيه مستند مستقل بيتحفظ لوحده
  // (open مفتوح ولا لأ + docId المستند اللي في النص التاني + ratio عرض النصين)
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitDocId, setSplitDocId] = useState<string | null>(null);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [splitDragging, setSplitDragging] = useState(false);
  // النص النشط في وضع الانقسام — الشريط الكبير بيشتغل على الورقة اللي انت واقف عليها:
  // دوس على أي ورقة من الاتنين وهي بتبقى هي النشطة وكل الأدوات بتوجه لها
  const [activePane, setActivePane] = useState<"main" | "split">("main");
  const activePaneRef = useRef<"main" | "split">("main");
  const splitApiRef = useRef<SplitPaneHandle | null>(null);
  // عداد صفحات النص التاني — بنفس دقة عداد الرئيسي عشان مفيش أرقام ملغبطة
  const [, setSplitStats] = useState({ page: 1, total: 1 });
  // قايمة ألوان النص — ومصدرها (شريط الملف الرئيسي ولا شريط النص التاني)
  // عشان الزرارين (واحد في كل شريط) يتعلموا مين فاتح القايمة ومكانها فين
  const [colorOpen, setColorOpen] = useState(false);
  const [colorSource, setColorSource] = useState<"main" | "split" | null>(null);
  const [colorPos, setColorPos] = useState({ top: 0, right: 0 });
  // ملء الشاشة — الصفحة كلها بتحتل الشاشة، والزرار بيتحول لزرار خروج
  const [isFullscreen, setIsFullscreen] = useState(false);

  /* ---------- refs ---------- */
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  // غلاف منطقة التحرير في وضع الانقسام — الفاصل بيغير عرض النصين جواه
  const splitWrapRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  // عرض الورقة الحالي — المرجع اللي كل عمليات البناء بتقراه (مفيش closures قديمة)
  const paperWRef = useRef(PAGE_W);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastBuildMsRef = useRef(0);
  const dirtyRef = useRef(false);
  const busyRef = useRef(false);
  const titleRef = useRef("");
  const lastRangeRef = useRef<Range | null>(null);
  const pdfPagesRef = useRef<PdfPageImage[]>([]);
  /* الملف اللي اتقري فشل عشان الباسورد — بنخزنه هنا عشان لما المستخدم يكتب الباسورد
   * نعيد المحاولة بنفس الملف من غير ما يختاره تاني */
  const pendingPdfRef = useRef<File | null>(null);
  // مين اللي داس زرار رفع الـ PDF — عشان الصفحات تنزل في ورقته بالظبط
  const uploadTargetRef = useRef<UploadTarget>("main");
  const undoStackRef = useRef<{ html: string; title: string }[]>([]);
  const redoStackRef = useRef<{ html: string; title: string }[]>([]);
  // آخر حالة مستقرة للمستند (قبل التغيير الجاري) — أساس نظام الرجوع الصح
  const lastStableRef = useRef<{ html: string; title: string } | null>(null);
  const histTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressHistRef = useRef(false);
  // مكان الوقوف: مؤقت حفظ المكان + حرس أثناء الرجوع للمكان المحفوظ
  // + حرس التنقل البرمجي: لما البرنامج نفسه يرجّع السكرول لفوق مش بنحفظ صفر على مكانك القديم
  const posSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoringPosRef = useRef(false);
  const suppressPosSaveRef = useRef(false);
  const imgCountsRef = useRef({ pasted: 0, fromPdf: 0 });
  const lastDedupeToastRef = useRef(0);
  const imgDelTargetRef = useRef<HTMLElement | null>(null);
  const imgDelHideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // الصورة المحددة حاليًا (لتغيير المقاس بالماوس)
  const imgSelElRef = useRef<HTMLImageElement | null>(null);
  const resizingRef = useRef(false);
  const resizeHintRef = useRef(false);
  // عداد صفحات النص التاني: أماكن الفواصل + مؤقت القياس المؤجل
  const splitBreaksRef = useRef<number[]>([]);
  const splitStatsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const HISTORY_MAX = 60;

  /* ---------- عرض الورقة: بعرض المنطقة المتاحة كلها (لحد 1200px) — الكتابة براحتي ----------
   * والتقسيم والتصدير بيتقاسوا على نفس العرض بالظبط وبنفس نسبة A4 في الطول،
   * فالـ PDF بيطلع مطابق للمحرر حرفيًا في أي عرض شاشة. */
  const paperW = Math.round(Math.min(1200, Math.max(PAGE_W, areaW - 32)));
  const pageH = Math.round((paperW * PAGE_H) / PAGE_W);
  const scale = Math.min(1, Math.max(0.25, (areaW - 28) / paperW));

  /* ---------- عداد الصور (للمربع في الشريط) — الملصوقة منفصلة عن صور الـ PDF ----------
 * ده كان سبب «عدد الصور بيتحسب غلط»: كان بيجمع صور الـ PDF مع الملصوقة في رقم واحد.
 * دلوقتي كل صورة بتتحسب حسب مكانها: جوه غلاف صفحة PDF ولا صورة عادية. */
  const updateImageCounts = useCallback(() => {
    const content = contentRef.current;
    if (!content) return;
    let pasted = 0;
    let fromPdf = 0;
    content.querySelectorAll("img").forEach((im) => {
      if (im.closest(".pdf-img-wrap")) fromPdf += 1;
      else pasted += 1;
    });
    const prev = imgCountsRef.current;
    if (prev.pasted !== pasted || prev.fromPdf !== fromPdf) {
      imgCountsRef.current = { pasted, fromPdf };
      setImgCounts({ pasted, fromPdf });
    }
  }, []);

  /* مراقب تغييرات DOM — العداد بيتحدث فورًا مع أي إضافة/مسح مهما كان مصدرها
   * (لصق، زرار، رجوع، مسح صورة) — ده القفل اللي بيثبت إن العدد مضبوط دايمًا
   * ومعاه درع التكرار الشامل: أي صورتين متطابقتين ورا بعض بيتنضفوا فورًا
   * مهما كان مصدرهم (لصق متكرر، برامج خارجية، إضافات متصفح) —
   * ده اللي يقفل باب «الصورة بتتضاف كل شوية» لحد ما */
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    let raf = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const c = contentRef.current;
        if (c) {
          const dupes = removeAdjacentDuplicateImages(c);
          if (dupes > 0) {
            const now = Date.now();
            if (now - lastDedupeToastRef.current > 4000) {
              lastDedupeToastRef.current = now;
              toast.info(
                `شيلت ${dupes} ${dupes === 1 ? "صورة متكررة" : "صور متكررة"} — نفس الصورة مش بتتلصق مرتين`
              );
            }
            settleHistory();
            markDirty();
          }
        }
        // لو الصورة المحددة اتمسحت من الكيبورد — الإطار بيتشال لوحده
        const sel = imgSelElRef.current;
        if (sel && !sel.isConnected) {
          imgSelElRef.current = null;
          setImgSel(null);
        }
        updateImageCounts();
      });
    });
    mo.observe(content, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [updateImageCounts]);

  /* ---------- empty state helper (placeholder ghost fix) ---------- */
  const syncEmptyState = useCallback(() => {
    const content = contentRef.current;
    if (!content) return;
    const empty =
      content.innerText.trim() === "" && content.querySelectorAll("img").length === 0;
    content.classList.toggle("is-empty", empty);
    // قفل أغلفة الصور — الكلام ما يقدرش يتحبس جواها (سبب «الكلام متلغبط»)
    hardenImageShells(content);
    // فقرة للكتابة بعد آخر صورة دايمًا — الكيرت بينزل تحت الصورة من غير معركة
    ensureTrailingParagraph(content);
    updateImageCounts();
  }, [updateImageCounts]);

  /* ---------- pagination refresh ----------
   * الفواصل هنا بقت للعدّ بتاع الصفحات بس — خطوط وشرايط الفواصل بتاعة
   * «صفحة 2، صفحة 3...» اتشالت من الورقة نفسها (المستخدم طلب شيل
   * الشريط اللي فيه أرقام الصفحات) والملف النهائي برضه من غير أي أرقام */
  const applyBuild = useCallback((b: BuiltPages) => {
    breaksRef.current = b.breaks;
    setTotalPages(b.total);
  }, []);

  const refreshBreaks = useCallback(() => {
    if (busyRef.current) return;
    const content = contentRef.current;
    if (!content) return;
    const t0 = performance.now();
    try {
      applyBuild(
        buildPdfPages({
          contentEl: content,
          title: titleRef.current,
          now: new Date(),
          paperW: paperWRef.current,
        })
      );
    } catch (err) {
      console.error(err);
    } finally {
      lastBuildMsRef.current = performance.now() - t0;
      updateImageCounts();
    }
  }, [applyBuild, updateImageCounts]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    // debounce ذكي: المستندات الكبيرة (50+ صفحة) تاخد فسحة أكتر عشان مفيش تهنيج
    const delay = lastBuildMsRef.current > 250 ? 1100 : 550;
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      refreshBreaks();
    }, delay);
  }, [refreshBreaks]);

  /* ---------- رجوع/تقدم حقيقي بنظام سنابشوت — بيغطي الكتابة ومسح الكل وإدراج الصور وصفحات الملفات ----------
   * ⚠️ الدرس المهم: الستاك لازم يكون فيه حالات "قبل التغيير" مش بعده.
   * النظام القديم كان بيحفظ الحالة بعد الكتابة (بـ900ms) فقمة الستاك كانت = الحالة الحالية
   * → أول ضغطة رجوع كانت بتبطل حاجة، والحالة الأصلية بتتفقد. دلوقتي:
   * lastStable = آخر حالة مستقرة (قبل التغيير الجاري) — وهي اللي بتتحفظ في الستاك. */
  const snapshotState = useCallback(() => ({
    html: contentRef.current?.innerHTML ?? "",
    title: titleRef.current,
  }), []);

  // تحديث الحالة المستقرة — بتتنادى بعد كل تطبيق/حفظ/إدراج
  const settleHistory = useCallback(() => {
    lastStableRef.current = snapshotState();
  }, [snapshotState]);

  /** حفظ الحالة قبل التغيير في ستاك الرجوع — بتتنادى قبل أي تعديل برمجي
   * أو بعد نهاية نبضة كتابة (بالـ debounce) */
  const pushHistory = useCallback(() => {
    if (histTimerRef.current) {
      clearTimeout(histTimerRef.current);
      histTimerRef.current = null;
    }
    // الحالة المستقرة قبل التغيير هي اللي بتتحفظ — لو مفيش مستقرة ناخد الحالية
    const pre = lastStableRef.current ?? snapshotState();
    undoStackRef.current.push(pre);
    if (undoStackRef.current.length > HISTORY_MAX) undoStackRef.current.shift();
    redoStackRef.current = [];
    // والحالة الحالية بتبقى هي المستقرة الجديدة
    lastStableRef.current = snapshotState();
  }, [snapshotState]);

  const resetHistory = useCallback(() => {
    if (histTimerRef.current) {
      clearTimeout(histTimerRef.current);
      histTimerRef.current = null;
    }
    undoStackRef.current = [];
    redoStackRef.current = [];
    lastStableRef.current = snapshotState();
  }, [snapshotState]);

  const applyHistoryState = useCallback(
    (s: { html: string; title: string }) => {
      const content = contentRef.current;
      if (!content) return;
      content.innerHTML = s.html;
      titleRef.current = s.title;
      setTitle(s.title);
      lastRangeRef.current = null;
      // الصورة المحددة ممكن تكون اتشالت بالرجوع — التحديد بيتشال
      imgSelElRef.current = null;
      setImgSel(null);
      lastStableRef.current = { html: s.html, title: s.title };
      syncEmptyState();
      saveDoc({ id: currentId, title: s.title, html: s.html, updatedAt: Date.now() });
      dirtyRef.current = false;
      refreshBreaks();
      // الصور جوه الحالة المرجعة ممكن تحتاج فك ترميز — نعيد القياس بعد ما تخلص
      void waitForImages(content).then(() => refreshBreaks());
    },
    [currentId, refreshBreaks, syncEmptyState]
  );

  const historyUndo = useCallback(() => {
    // ده رجوع الملف الرئيسي بس — النص التاني ليه زرار الرجوع بتاعه في شريطه
    if (histTimerRef.current) {
      clearTimeout(histTimerRef.current);
      histTimerRef.current = null;
    }
    if (!undoStackRef.current.length) {
      toast.info("مفيش حاجة ترجعها — وصلت لبداية الشغل");
      return;
    }
    redoStackRef.current.push(snapshotState());
    const prev = undoStackRef.current.pop()!;
    applyHistoryState(prev);
    // إشعار الرجوع — نفس الإشعار بيتحدث مش بيتراكم (من غير لغبطة)
    toast.success("رجعت خطوة — الكلام رجع زي ما كان", {
      id: UNDO_TOAST_ID,
      duration: 2500,
    });
  }, [applyHistoryState, snapshotState]);

  const historyRedo = useCallback(() => {
    // ده تقدم الملف الرئيسي بس — النص التاني ليه زرار التقدم بتاعه في شريطه
    if (histTimerRef.current) {
      clearTimeout(histTimerRef.current);
      histTimerRef.current = null;
    }
    if (!redoStackRef.current.length) {
      toast.info("مفيش حاجة تعيدها — وصلت لآخر حاجة عملتها");
      return;
    }
    undoStackRef.current.push(snapshotState());
    const next = redoStackRef.current.pop()!;
    applyHistoryState(next);
    toast.success("أعدت الخطوة — اللي شلته رجع تاني", {
      id: REDO_TOAST_ID,
      duration: 2500,
    });
  }, [applyHistoryState, snapshotState]);

  /* ---------- قايمة المستندات — بتجيب كل المستندات المحفوظة من كل المصادر ---------- */
  const refreshDocsList = useCallback(() => {
    void listDocsFull().then((list) => setDocsList(list));
    setTrashList(listTrash());
  }, []);

  /* ---------- النص النشط: الشريط الكبير بيخدم الورقة اللي انت واقف عليها ----------
   * دوس على أي ورقة من الاتنين — كل الأدوات (رجوع، تقدم، عريض، لون، خط، مسح،
   * معاينة، تنزيل) بتشتغل عليها فورًا من غير أي لغبطة ولا أزرار زيادة */
  const setActivePaneSafe = useCallback((p: "main" | "split") => {
    activePaneRef.current = p;
    setActivePane(p);
  }, []);

  /* ---------- وضع الانقسام: مستند تاني مستقل جنب المستند الحالي ----------
   * نصين شغالين في نفس الوقت، كل واحد بيتحفظ في مستنده لوحده، والفاصل بينهم
   * قابل للسحب، والحالة كلها بتتفكر بعد الريفريش — من غير أي لغبطة */
  // أول ما البرنامج يفتح: لو الانقسام كان مفتوح من آخر مرة — بيرجع بنفس شكله بالظبط
  const splitRestoredRef = useRef(false);
  useEffect(() => {
    const s = loadSplitState();
    if (s.open) {
      setSplitOpen(true);
      setSplitDocId(s.docId);
      setSplitRatio(s.ratio);
    }
    splitRestoredRef.current = true;
  }, []);
  // أي تغيير في حالة الانقسام بيتسجل فورًا — الريفريش مش بيبوظ حاجة
  useEffect(() => {
    if (!splitRestoredRef.current) return;
    saveSplitState({ open: splitOpen, docId: splitDocId, ratio: splitRatio });
  }, [splitOpen, splitDocId, splitRatio]);

  /** فتح/قفل الانقسام بزرار واحد */
  const toggleSplit = useCallback(() => {
    const nv = !splitOpen;
    setSplitOpen(nv);
    // لما الانقسام يقفل — النشط بيرجع للمستند الرئيسي فورًا
    if (!nv) {
      setActivePaneSafe("main");
    }
    toast.success(
      nv
        ? "وضع الانقسام اتحرك ✅ كل ملف معاه شريطه الكامل — اختار مستند من فوق للنص التاني"
        : "قفلت الانقسام — كل حاجة محفوظة زي ما هي"
    );
  }, [splitOpen, setActivePaneSafe]);


  /* ---------- ملء الشاشة: زرار في الشريط بيوسّع الصفحة كلها ويرجّعها ---------- */
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {
        /* المتصفح رفض الخروج — نسيبها زي ما هي من غير لغبطة */
      });
      return;
    }
    const root = document.documentElement;
    if (!root.requestFullscreen) {
      toast.info("المتصفح ده مش بيدعم ملء الشاشة");
      return;
    }
    root.requestFullscreen().catch(() =>
      toast.info("المتصفح مانع ملء الشاشة — اسمح بيه من إعدادات الموقع")
    );
  }, []);

  /** سحب الفاصل بين النصين — العرض بيتغير لايف أثناء السحب (من غير إعادة رسم)
   * وعند الإفلات النسبة بتثبت في الحالة عشان تتفكر بعد كده */
  const startSplitDrag = useCallback(
    (e: React.PointerEvent) => {
      const wrap = splitWrapRef.current;
      if (!wrap) return;
      e.preventDefault();
      setSplitDragging(true);
      document.body.classList.add("split-dragging");
      let last = splitRatio;
      const move = (ev: PointerEvent) => {
        const r = wrap.getBoundingClientRect();
        if (r.width < 80 || r.height < 80) return;
        // الشاشات الصغيرة: الانقسام فوق بعض — والباقي: النص الرئيسي يمين (RTL)
        const vertical = window.matchMedia("(max-width: 767px)").matches;
        const p = vertical
          ? (ev.clientY - r.top) / r.height
          : (r.right - ev.clientX) / r.width;
        last = Math.min(0.8, Math.max(0.2, p));
        if (vertical) {
          wrap.style.setProperty("--split-main-h", `${(last * 100).toFixed(2)}%`);
        } else {
          wrap.style.setProperty("--split-main-w", `${(last * 100).toFixed(2)}%`);
        }
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        document.body.classList.remove("split-dragging");
        setSplitDragging(false);
        setSplitRatio(last);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    },
    [splitRatio]
  );

  /** تحديث بيانات مستند النص التاني في القايمة الجانبية (الاسم ووقت آخر تعديل) */
  const syncSplitDocMeta = useCallback((id: string, t: string, ts: number) => {
    setDocsList((prev) => {
      const idx = prev.findIndex((d) => d.id === id);
      if (idx === -1) {
        return [{ id, title: t, html: "", updatedAt: ts, createdAt: ts }, ...prev];
      }
      const next = [...prev];
      next[idx] = { ...next[idx]!, title: t, updatedAt: ts };
      return next;
    });
  }, []);

  /** مستند جديد بيتفتح في النص التاني على طول — للكتابة جنب اللي قدامك */
  const newDocInSplit = useCallback(() => {
    const id = newId();
    // touchLast: false — مستند الانقسام الجديد ما يبقاش «آخر مستند» عشان الريفريش
    saveDoc(
      { id, title: "", html: "", updatedAt: Date.now(), createdAt: Date.now() },
      { touchLast: false }
    );
    setSplitDocId(id);
    syncSplitDocMeta(id, "", Date.now());
    toast.success("مستند جديد فتح في النص التاني — اكتب براحتك وبيتحفظ لوحده");
  }, [syncSplitDocMeta]);

  /* ---------- مكان الوقوف: بنحفظ مكانك وبتحفظ مكانك ونرجّعك مطرح ما كنت ---------- */
  /** رجوع لمكان الوقوف المحفوظ — بنجرب كام مرة لأن الصفحات بتتبني على مراحل
   * (الصور بتتحمل والفواصل بتتعاد القياس) فالارتفاع بيتغير شوية في الأول */
  const restoreSavedPosition = useCallback((savedTop: number | null) => {
    if (savedTop === null || savedTop <= 0 || restoringPosRef.current) return;
    const area = scrollAreaRef.current;
    if (!area) return;
    restoringPosRef.current = true;
    let tries = 0;
    let lastMax = -1;
    const attempt = () => {
      const a = scrollAreaRef.current;
      if (!a) {
        restoringPosRef.current = false;
        return;
      }
      const maxTop = Math.max(0, a.scrollHeight - a.clientHeight);
      a.scrollTo({ top: Math.min(savedTop, maxTop), behavior: "auto" });
      tries += 1;
      // لو الارتفاع استقر والمكان وصل — خلاص بنقفل الحرس
      if ((maxTop === lastMax && tries >= 3) || tries >= 14) {
        restoringPosRef.current = false;
        return;
      }
      lastMax = maxTop;
      requestAnimationFrame(() => setTimeout(attempt, 110));
    };
    attempt();
    // ضمانة إن الحرس بيتقفل في كل الأحوال — بعدها أي سكرول من المستخدم بيتحفظ عادي
    setTimeout(() => {
      restoringPosRef.current = false;
    }, 2200);
  }, []);

  /** حفظ مكان الوقوف مع أول ما تتبرول (بتأخير بسيط) وقبل ما تقفل أو تغيّر المستند */
  useEffect(() => {
    const area = scrollAreaRef.current;
    if (!area || !currentId) return;
    const onPosScroll = () => {
      if (restoringPosRef.current || suppressPosSaveRef.current) return;
      const top = area.scrollTop;
      if (posSaveTimerRef.current) clearTimeout(posSaveTimerRef.current);
      posSaveTimerRef.current = setTimeout(() => {
        saveDocPosition(currentId, top);
      }, 350);
    };
    const saveNow = () => {
      if (posSaveTimerRef.current) {
        clearTimeout(posSaveTimerRef.current);
        posSaveTimerRef.current = null;
      }
      // لو البرنامج نفسه بيرجّع السكرول لفوق (تنقل/فتح جديد) — منحفظش صفر على مكانك القديم
      if (suppressPosSaveRef.current) return;
      saveDocPosition(currentId, area.scrollTop);
    };
    const onHide = () => saveNow();
    area.addEventListener("scroll", onPosScroll, { passive: true });
    window.addEventListener("pagehide", onHide);
    return () => {
      area.removeEventListener("scroll", onPosScroll);
      window.removeEventListener("pagehide", onHide);
      // بنحفظ مكانك قبل ما تخرج أو تغيّر المستند — عشان ترجع لنفس المكان بالظبط
      saveNow();
    };
  }, [currentId]);

  /* ---------- تثبيت حجم الورقة: متغيرات CSS + إعادة قياس الفواصل على العرض الجديد ----------
   * بيشتغل أول ما بيفتح وكل ما العرض يتغير (فتح/قفل القايمة أو تكبير النافذة) */
  useEffect(() => {
    paperWRef.current = paperW;
    const root = document.documentElement;
    root.style.setProperty("--paper-w", `${paperW}px`);
    root.style.setProperty("--paper-h", `${pageH}px`);
    // أثناء سحب فاصل الانقسام العرض بيتغير بسرعة — بنأجل إعادة القياس عشان السحب يفضل ناعم
    if (splitDragging) scheduleRefresh();
    else refreshBreaks();
  }, [paperW, pageH, refreshBreaks, scheduleRefresh, splitDragging]);

  /* ---------- mount: load last document — من IndexedDB (بيشيل الكبير) أو localStorage ---------- */
  useEffect(() => {
    let alive = true;
    setNow(new Date());
    // بقايا مفتاح وضع عرض PDF اتشال من البرنامج — بينضف من التخزين أول ما البرنامج يفتح
    purgeLegacyCleanViewStorage();
    void (async () => {
      const last = getLastDocId();
      const doc = last ? await getDocFull(last) : null;
      if (!alive) return;
      // آخر مكان كان واقف فيه في آخر مستند — بنرجّعه له بعد ما الصفحة تترتب
      const savedTop = doc ? getDocPosition(doc.id) : null;
      if (doc) {
        setCurrentId(doc.id);
        setTitle(doc.title);
        if (contentRef.current) {
          contentRef.current.innerHTML = doc.html;
          // تنظيف بقايا لصق قديم: صور متكررة ورا بعض من bug قديم أو من برامج خارجية —
          // دي كانت بتظهر «صور وانت ملصقتهاش» وعند الريفريش بتتراكم كل شوية
          // + كلاسات وضع عرض PDF قديم اتشال من البرنامج — بتنضف مرة واحدة وبتتحفظ
          const stripped = stripLegacyCleanViewClasses(contentRef.current);
          const dupes =
            removeLegacyDuplicateImages(contentRef.current) +
            removeAdjacentDuplicateImages(contentRef.current);
          if (dupes > 0 || stripped > 0) {
            saveDoc({
              id: doc.id,
              title: doc.title,
              html: contentRef.current.innerHTML,
              updatedAt: Date.now(),
            });
            if (dupes > 0) {
              toast.info(
                `لقيت ${dupes} ${dupes === 1 ? "صورة متكررة" : "صور متكررة"} من لصق قديم — نضفتها`
              );
            }
          }
          // تنظيف الأيقونات الصغيرة المتلصقة من نسخ قديم (زي أيقونة جوجل جنب النص) —
          // المستخدم طلب «شيل ايقونة» — بنستنى الصور تخلص تحميل عشان نعرف مقاسها الحقيقي
          void waitForImages(contentRef.current).then(() => {
            if (!alive || !contentRef.current) return;
            const icons = removeIconImages(contentRef.current);
            if (icons > 0) {
              saveDoc({
                id: doc.id,
                title: doc.title,
                html: contentRef.current.innerHTML,
                updatedAt: Date.now(),
              });
              syncEmptyState();
              scheduleRefresh();
              toast.info(
                `شيلت ${icons} ${icons === 1 ? "أيقونة صغيرة" : "أيقونات صغيرة"} جاية مع النسخ`
              );
            }
          });
          // بقايا مستندات قديمة: شارة رقم الصفحة الشفافة اللي كانت بتتحط على صور
          // الملف المرفوع — بتتشال عند الفتح (المستخدم طلب شيل الكلام الشفاف من الصور)
          const legacyBadges = contentRef.current.querySelectorAll(".pdf-num");
          if (legacyBadges.length > 0) {
            legacyBadges.forEach((n) => n.remove());
            saveDoc({
              id: doc.id,
              title: doc.title,
              html: contentRef.current.innerHTML,
              updatedAt: Date.now(),
            });
          }
          // بقايا المربعات القديمة (تحت الصور أو على الصورة) بتتحول لفقرة كتابة
          // عادية تحت الصورة — الكلام بيفضل موجود بس من غير أي مربع (المستخدم طلبه)
          const migratedNotes = migrateImageNotesToParagraphs(contentRef.current);
          if (migratedNotes > 0) {
            saveDoc({
              id: doc.id,
              title: doc.title,
              html: contentRef.current.innerHTML,
              updatedAt: Date.now(),
            });
          }
        }
      } else {
        setCurrentId(newId());
        if (contentRef.current) contentRef.current.innerHTML = "";
      }
      syncEmptyState();
      try {
        document.execCommand("styleWithCSS", false, "true");
      } catch {
        /* ignore */
      }
      resetHistory();
      // قايمة المستندات — بتتفتح لوحدها على الشاشات الكبيرة، وعلى الصغيرة السهم بيفتحها
      refreshDocsList();
      if (typeof window !== "undefined" && window.innerWidth >= 1180) setSidebarOpen(true);
      // أول قياس بعد تحميل الخطوط والصور — الصور بتتحمل متأخر فبنقيس تاني بعد ما تخلص
      document.fonts.ready.then(() => {
        if (alive) refreshBreaks();
      });
      // فتح البرنامج بيرجّعك مطرح ما كنت واقف في آخر مستند — بنستنى الصفحات تترتب الأول
      if (savedTop !== null) {
        setTimeout(() => {
          if (alive) restoreSavedPosition(savedTop);
        }, 350);
      }
    })();
    // الصور بتحمّل متأخر — أي صورة تخلص تحميل = إعادة قياس
    const onLoad = () => scheduleRefresh();
    contentRef.current?.addEventListener("load", onLoad, true);
    return () => {
      alive = false;
      contentRef.current?.removeEventListener("load", onLoad, true);
    };

  }, [resetHistory, refreshBreaks, scheduleRefresh, syncEmptyState, refreshDocsList, restoreSavedPosition]);

  /* ---------- live clock (من غير ثواني) ---------- */
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(t);
  }, []);

  /* ---------- resize observers: scale + paper height ---------- */
  useEffect(() => {
    const area = scrollAreaRef.current;
    const paper = paperRef.current;
    if (!area || !paper) return;

    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.target === area) setAreaW(e.contentRect.width);
        if (e.target === paper) setPaperH(e.contentRect.height);
      }
    });
    ro.observe(area);
    ro.observe(paper);
    setAreaW(area.clientWidth);
    setPaperH(paper.offsetHeight);
    return () => ro.disconnect();
  }, []);

  /* ---------- current page tracking (from real breaks) ---------- */
  const updateCurrentPage = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    if (breaksRef.current.length === 0) {
      setCurrentPage(1);
      return;
    }

    let yUnscaled: number | null = null;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && sel.anchorNode && contentRef.current?.contains(sel.anchorNode)) {
      try {
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        const paperRect = paper.getBoundingClientRect();
        if (rect.top !== 0 || rect.bottom !== 0) {
          yUnscaled = (rect.top - paperRect.top) / scale;
        }
      } catch {
        /* ignore */
      }
    }
    if (yUnscaled === null) {
      const area = scrollAreaRef.current;
      if (!area) return;
      const areaRect = area.getBoundingClientRect();
      const paperRect = paper.getBoundingClientRect();
      yUnscaled = (areaRect.top + areaRect.height / 2 - paperRect.top) / scale;
    }

    let page = 1;
    for (const b of breaksRef.current) {
      if (b <= yUnscaled + 2) page += 1;
    }
    setCurrentPage(Math.min(Math.max(1, page), totalPages));
  }, [scale, totalPages]);

  useEffect(() => {
    let raf = 0;
    const onSel = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && sel.anchorNode && contentRef.current?.contains(sel.anchorNode)) {
          lastRangeRef.current = sel.getRangeAt(0).cloneRange();
        }
        updateCurrentPage();
      });
    };
    const area = scrollAreaRef.current;
    document.addEventListener("selectionchange", onSel);
    area?.addEventListener("scroll", onSel, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("selectionchange", onSel);
      area?.removeEventListener("scroll", onSel);
    };
  }, [updateCurrentPage]);

  /* ---------- عداد صفحات النص التاني — نفس دقة عداد الرئيسي بالظبط ----------
   * عشان لما تكون واقف على النص التاني تشوف أرقام صفحاته هو مش أرقام الرئيسي —
   * ده اللي يمنع أي لغبطة في الأرقام والورقتين جنب بعض */
  const updateSplitCurrentPage = useCallback(() => {
    const el = splitApiRef.current?.getContentEl();
    const paper = el?.closest(".paper") as HTMLElement | null;
    if (!el || !paper) return;
    let yTop: number | null = null;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && sel.anchorNode && el.contains(sel.anchorNode)) {
      try {
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        const paperRect = paper.getBoundingClientRect();
        if (rect.top !== 0 || rect.bottom !== 0) {
          yTop = rect.top - paperRect.top;
        }
      } catch {
        /* ignore */
      }
    }
    if (yTop === null) {
      const area = el.closest(".nice-scroll") as HTMLElement | null;
      if (!area) return;
      const areaRect = area.getBoundingClientRect();
      const paperRect = paper.getBoundingClientRect();
      yTop = areaRect.top + areaRect.height / 2 - paperRect.top;
    }
    let page = 1;
    for (const b of splitBreaksRef.current) {
      if (b <= yTop + 2) page += 1;
    }
    setSplitStats((s) => ({ page: Math.min(Math.max(1, page), s.total), total: s.total }));
  }, []);

  const computeSplitStats = useCallback(() => {
    const el = splitApiRef.current?.getContentEl();
    if (!el) return;
    const paper = el.closest(".paper") as HTMLElement | null;
    const w = paper?.clientWidth || paperWRef.current;
    try {
      const b = buildPdfPages({
        contentEl: el,
        title: splitApiRef.current?.getTitle() ?? "",
        now: new Date(),
        paperW: w,
      });
      splitBreaksRef.current = b.breaks;
      setSplitStats((s) => ({ page: Math.min(s.page, Math.max(1, b.total)), total: b.total }));
    } catch {
      /* ignore */
    }
  }, []);

  /** قياس مؤجل — بيتنادى مع كل تعديل في النص التاني من غير ما يثقل الكتابة */
  const scheduleSplitStats = useCallback(() => {
    if (splitStatsTimerRef.current) clearTimeout(splitStatsTimerRef.current);
    splitStatsTimerRef.current = setTimeout(() => {
      splitStatsTimerRef.current = null;
      computeSplitStats();
      updateSplitCurrentPage();
    }, 700);
  }, [computeSplitStats, updateSplitCurrentPage]);

  // رقم الصفحة في النص التاني بيتحدث مع التحديد والسكرول زي الرئيسي بالظبط
  useEffect(() => {
    if (!splitOpen) return;
    let raf = 0;
    const onSel = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = splitApiRef.current?.getContentEl();
        const sel = window.getSelection();
        if (el && sel && sel.rangeCount > 0 && sel.anchorNode && el.contains(sel.anchorNode)) {
          updateSplitCurrentPage();
        }
      });
    };
    document.addEventListener("selectionchange", onSel);
    const area = document.querySelector<HTMLElement>("[data-split-scroll]");
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => updateSplitCurrentPage());
    };
    area?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("selectionchange", onSel);
      area?.removeEventListener("scroll", onScroll);
    };
  }, [splitOpen, updateSplitCurrentPage]);

  /* ---------- saving: تلقائي وبدون أي إشعارات ---------- */
  const save = useCallback(() => {
    if (!currentId) return;
    const doc: StoredDoc = {
      id: currentId,
      title,
      html: contentRef.current?.innerHTML ?? "",
      updatedAt: Date.now(),
    };
    saveDoc(doc);
    // القايمة بتفضل مرتبة حسب تاريخ الإضافة — التعديل مش بيقفز بالمستند لفوق
    // (المستند الجديد بس بيتحط الأول لأنه أحدث مستند اتضاف)
    setDocsList((prev) => {
      const idx = prev.findIndex((d) => d.id === doc.id);
      if (idx === -1) {
        return [
          { id: doc.id, title: doc.title, html: "", updatedAt: doc.updatedAt, createdAt: doc.updatedAt },
          ...prev,
        ];
      }
      const next = [...prev];
      next[idx] = { ...next[idx]!, title: doc.title, updatedAt: doc.updatedAt };
      return next;
    });
    dirtyRef.current = false;
  }, [currentId, title]);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => save(), 1200);
    updateImageCounts();
    scheduleRefresh();
  }, [save, scheduleRefresh, updateImageCounts]);

  // save on unload
  useEffect(() => {
    const onUnload = () => {
      if (dirtyRef.current) save();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [save]);

  // حفظ فوري لحظة الصفحة تختفي/تتقفل (رفرش أو تبديل تاب أو إغلاق) —
  // الحفظ هنا sync على المفتاح المباشر فبيرخلص قبل ما الصفحة تتقفل
  // ← الريفريش عمره ما بيمسح أي حاجة
  useEffect(() => {
    const flush = () => {
      if (dirtyRef.current) save();
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", flush);
    };
  }, [save]);

  // Ctrl+S — حفظ صامت من غير إشعارات
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  // keep titleRef fresh for the paginator
  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  /* ---------- selection helpers ---------- */
  const restoreSelection = () => {
    const content = contentRef.current;
    if (!content) return;
    const active = document.activeElement;
    if (active && content.contains(active)) return;
    content.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const r = lastRangeRef.current;
    if (r && content.contains(r.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(r);
    } else if (sel.rangeCount === 0 || !content.contains(sel.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(content);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };

  /* ---------- images ---------- */
  /** إدراج موثوق لصورة واحدة — execCommand insertHTML بيفشل صامت مع dataURL الكبيرة
   * وده كان سبب "لصقت صورة مش لاقيها".
   * ✅ الصورة بتتدرج عند الكيرت نفسه (مش في آخر المستند).
   * ✅ معاها فقرة فاضية تحت الصورة والكيرت بيروح جواها — تكتب تحت الصورة فورًا. */
  const insertOneImageHtml = (dataUrl: string): Promise<void> => {
    const content = contentRef.current;
    if (!content) return Promise.resolve();
    restoreSelection();
    pushHistory();
    suppressHistRef.current = true;
    insertHtmlReliably(
      content,
      `<div class="img-block" data-ts="${Date.now()}" contenteditable="false"><img src="${dataUrl}" alt="صورة مضافة" draggable="false" /></div><p><br/></p>`
    );
    setTimeout(() => {
      suppressHistRef.current = false;
    }, 0);
    // درع التكرار: لو نفس الصورة اتحطت مرتين ورا بعض لأي سبب (حدث لصق متكرر
    // من برامج خارجية مثلًا) — اللي كان بيعمل «الصورة بتتضاف كل شوية» — بننضفها فورًا
    const dupes = removeAdjacentDuplicateImages(content);
    if (dupes > 0) {
      toast.info(
        `شيلت ${dupes} ${dupes === 1 ? "صورة متكررة" : "صور متكررة"} — نفس الصورة مش بتتلصق مرتين`
      );
    }
    syncEmptyState();
    settleHistory();
    markDirty();
    return waitForImages(content).then(() => refreshBreaks());
  };

  const insertImageFile = async (file: File) => {
    try {
      const dataUrl = await compressImageFile(file);
      await insertOneImageHtml(dataUrl);
      // من غير إشعار «تم إضافة الصورة» — الصورة ظاهرة قدامك هي نفسها الإشعار
      // (المستخدم طلب شيل الإشعار ده صراحة)
    } catch {
      toast.error("الصورة دي مش راضية تتضاف — جرب صورة تانية");
    }
  };

  /* صور متعددة: لما تبعت أكتر من صورة مرة واحدة بتختار الشكل */
  const handleImageFiles = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    if (imgs.length === 1) {
      await insertImageFile(imgs[0]!);
      return;
    }
    try {
      const urls = await Promise.all(imgs.map((f) => compressImageFile(f)));
      setImgLayout({ open: true, urls });
    } catch {
      toast.error("معرفتش أجهز الصور دي — جرب تاني");
    }
  };

  const insertImagesWithLayout = (urls: string[], mode: "single" | "pair") => {
    setImgLayout({ open: false, urls: [] });
    const content = contentRef.current;
    if (!content || !urls.length) return;

    const imgTag = (u: string) =>
      `<img src="${u}" alt="صورة مضافة" draggable="false" />`;
    const ts = Date.now();
    let html = "";
    if (mode === "single") {
      html = urls
        .map(
          (u) =>
            `<div class="img-block" data-ts="${ts + Math.random()}" contenteditable="false">${imgTag(u)}</div>`
        )
        .join("");
    } else {
      for (let i = 0; i < urls.length; i += 2) {
        if (i + 1 < urls.length) {
          html += `<div class="img-row" contenteditable="false"><span class="img-cell">${imgTag(urls[i]!)}</span><span class="img-cell">${imgTag(urls[i + 1]!)}</span></div>`;
        } else {
          html += `<div class="img-block" data-ts="${ts}" contenteditable="false">${imgTag(urls[i]!)}</div>`;
        }
      }
    }
    html += "<p><br/></p>";

    pushHistory();
    suppressHistRef.current = true;
    insertHtmlReliably(content, html);
    setTimeout(() => {
      suppressHistRef.current = false;
    }, 0);
    const dupes = removeAdjacentDuplicateImages(content);
    if (dupes > 0) {
      toast.info(
        `شيلت ${dupes} ${dupes === 1 ? "صورة متكررة" : "صور متكررة"} من اللصق`
      );
    }
    syncEmptyState();
    settleHistory();
    markDirty();
    toast.success(
      mode === "single"
        ? `حطيت ${urls.length} ${urls.length === 1 ? "صورة" : "صور"} — كل صورة لوحدها`
        : `حطيت ${urls.length} ${urls.length === 1 ? "صورة" : "صور"} — كل اتنين جنب بعض`
    );
    // بنستنى كل الصور تخلص فك ترميز وبعدين نعيد القياس — القياس قبل كده كان بطلع ارتفاع غلط
    // والصور بتتقص في المعاينة والـ PDF (ده كان سبب "الصور مش ظاهرة في الملف")
    void waitForImages(content).then(() => refreshBreaks());
  };

  /* ---------- مسح أي صورة براحتك: زرار ✖ بيظهر على الصورة لما تجيب الماوس عليها ---------- */
  /** تنضيف أغلفة الصور الفاضية بعد المسح — عشان ميفضلش هياكل فاضية بتلخبط التقسيم */
  const cleanupImageShells = useCallback((c: HTMLElement) => {
    c.querySelectorAll<HTMLElement>(".img-cell").forEach((n) => {
      if (!n.querySelector("img")) n.remove();
    });
    c.querySelectorAll<HTMLElement>(".img-row").forEach((n) => {
      const cells = Array.from(n.querySelectorAll<HTMLElement>(":scope > .img-cell"));
      if (!cells.length) {
        n.remove();
        return;
      }
      if (cells.length === 1) {
        // خلية واحدة جنب بعض اتفضلت → بتتحول لصورة مستقلة
        const cell = cells[0]!;
        const nb = c.ownerDocument.createElement("div");
        nb.className = "img-block";
        while (cell.firstChild) nb.appendChild(cell.firstChild);
        n.replaceWith(nb);
      }
    });
    c.querySelectorAll<HTMLElement>(".img-block").forEach((n) => {
      if (!n.querySelector("img")) n.remove();
    });
    c.querySelectorAll<HTMLElement>(".pdf-row").forEach((n) => {
      if (!n.querySelector(".pdf-img-wrap")) n.remove();
    });
    c.querySelectorAll<HTMLElement>(".pdf-img-wrap").forEach((n) => {
      if (!n.querySelector("img")) n.remove();
    });
    c.querySelectorAll<HTMLElement>(".pdf-block").forEach((n) => {
      if (
        !n.querySelector(".pdf-img-wrap") &&
        !n.querySelector(".pdf-note") &&
        !n.querySelector(".pdf-annot")
      )
        n.remove();
    });
  }, []);

  const hideImgDel = useCallback(() => {
    if (imgDelHideRef.current) {
      clearTimeout(imgDelHideRef.current);
      imgDelHideRef.current = null;
    }
    setImgDel(null);
  }, []);

  const scheduleHideImgDel = useCallback(() => {
    if (imgDelHideRef.current) clearTimeout(imgDelHideRef.current);
    imgDelHideRef.current = setTimeout(() => {
      imgDelHideRef.current = null;
      setImgDel(null);
    }, 220);
  }, []);

  /* ---------- تحديد الصورة وتغيير مقاسها بالماوس — زي Word بالظبط ----------
   * دوس على الصورة → إطار بنقط في الأركان، اسحب أي نقطة فتكبّر أو تصغّر
   * والطول بيمشي مع العرض بنفس النسبة فالصورة عمرها ما بتتشوه.
   * المقابض بإحداثيات الشاشة الحقيقية — فبتفضل ملتصقة بأركان الصورة
   * مهما كان تقريب الورقة أو تحريكها بالسكرول. */
  const updateImgSelRect = useCallback(() => {
    const img = imgSelElRef.current;
    if (!img || !img.isConnected) {
      if (imgSelElRef.current) {
        imgSelElRef.current = null;
        setImgSel(null);
      }
      return;
    }
    const r = img.getBoundingClientRect();
    setImgSel({ x: r.left, y: r.top, w: r.width, h: r.height });
  }, []);

  const deselectImage = useCallback(() => {
    imgSelElRef.current = null;
    setImgSel(null);
    setImgSizeTip(null);
    setImgAlign("");
  }, []);

  const selectImageForResize = useCallback(
    (im: HTMLImageElement) => {
      imgSelElRef.current = im;
      hideImgDel();
      const r = im.getBoundingClientRect();
      setImgSel({ x: r.left, y: r.top, w: r.width, h: r.height });
      // أساس حساب نسبة الزووم: أول مقاس نشوف الصورة بيه هو 100%
      if (!im.dataset.zoomBase) {
        im.dataset.zoomBase = String(Math.max(IMG_MIN_W, Math.round(r.width / scale)));
      }
      const base = Number(im.dataset.zoomBase) || 1;
      setImgZoomPct(Math.max(1, Math.round((r.width / scale / base) * 100)));
      setImgAlign((im.dataset.align as "right" | "center" | "left" | "") ?? "");
      // تلميحة صغيرة أول مرة بس — عشان تعرف إزاي تكبّر وتصغّر
      if (!resizeHintRef.current) {
        resizeHintRef.current = true;
        toast.info("اسحب النقط اللي في أركان الصورة تكبّرها أو تصغّرها — وفوق خالص شريط فيه محاذاة وزووم وتمرير يمين وشمال");
      }
    },
    [hideImgDel, scale]
  );

  const startImageResize = (
    e: React.PointerEvent,
    corner: "tl" | "tr" | "bl" | "br"
  ) => {
    const img = imgSelElRef.current;
    if (!img || resizingRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    pushHistory();
    resizingRef.current = true;
    document.body.classList.add("img-resizing");
    const startX = e.clientX;
    const startVw = img.getBoundingClientRect().width;
    const s = scale;
    const rightSide = corner === "tr" || corner === "br";
    const minVw = IMG_MIN_W * s;
    const maxVw = (paperW - 116) * s;
    let raf = 0;
    const move = (ev: PointerEvent) => {
      // السحب بالعرض بس والطول بيمشي معاه تلقائي — الصورة مش بتتشوه أبدًا،
      // ولو ماسك Shift مع المقبض الحركة بتهدى للنص عشان تحكم دقيق
      const dx = ev.clientX - startX;
      const fine = ev.shiftKey ? 0.45 : 1;
      const d = (rightSide ? dx : -dx) * fine;
      const nw = Math.min(maxVw, Math.max(minVw, startVw + d));
      img.style.width = `${nw / s}px`;
      img.style.height = "auto";
      img.style.maxWidth = "100%";
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = img.getBoundingClientRect();
        setImgSel({ x: r.left, y: r.top, w: r.width, h: r.height });
        // شارة الأبعاد على طول — عشان تعرف المقاس بالظبط وإنت بتسحب
        setImgSizeTip(`${Math.round(r.width / s)} × ${Math.round(r.height / s)}`);
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.classList.remove("img-resizing");
      resizingRef.current = false;
      setImgSizeTip(null);
      const r = img.getBoundingClientRect();
      const base = Number(img.dataset.zoomBase ?? "0") || Math.round(r.width / s);
      if (!img.dataset.zoomBase) img.dataset.zoomBase = String(base);
      setImgZoomPct(Math.max(1, Math.round((r.width / s / Number(img.dataset.zoomBase)) * 100)));
      settleHistory();
      markDirty();
      updateImgSelRect();
      if (contentRef.current) {
        void waitForImages(contentRef.current).then(() => refreshBreaks());
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const deleteImageNow = () => {
    const target = imgDelTargetRef.current;
    const content = contentRef.current;
    if (!target || !content) return;
    pushHistory();
    // الفقرة الفاضية اللي تحت الصورة دي مخصوصة ليها — تمسح معاها
    const next = target.nextElementSibling;
    target.remove();
    if (
      next &&
      next.tagName === "P" &&
      !(next.textContent ?? "").trim() &&
      !next.querySelector("img")
    ) {
      next.remove();
    }
    cleanupImageShells(content);
    imgDelTargetRef.current = null;
    hideImgDel();
    deselectImage();
    settleHistory();
    syncEmptyState();
    markDirty();
    toast.success("مسحت الصورة — لو غلطت ارجعها بزرار الرجوع");
  };

  /** رسالة تأكيد قبل المسح — الصورة مبتتمسش من غير ما توافق الأول */
  const requestDeleteImageAtBtn = () => {
    const target = imgDelTargetRef.current;
    if (!target) return;
    hideImgDel();
    setConfirmState({
      title: "تمسح الصورة دي؟",
      message: "الصورة هتتمسح من المستند. لو مسحتها بالغلط، ارجعها بزرار الرجوع.",
      confirmLabel: "امسح الصورة",
      danger: true,
      action: deleteImageNow,
    });
  };

  /** زرار المسح اللي فوق إطار التحديد — بيأكد قبل المسح برضه */
  const requestDeleteSelectedImage = () => {
    const im = imgSelElRef.current;
    if (!im) return;
    const wrap = im.closest(".img-block, .img-cell, .pdf-img-wrap") as HTMLElement | null;
    imgDelTargetRef.current = wrap ?? im;
    requestDeleteImageAtBtn();
  };

  /* ---------- شريط أدوات الصورة العائم — كل اللي طلبته على الصورة في مكان واحد ----------
   * محاذاة يمين/وسط/شمال + زقّة دقيقة يمين وشمال + زووم بنسبة، وكل حاجة بتتحفظ
   * في خطوة رجوع وببتحدّث الإطار وخطوط صفحات الـ PDF لو المقاس اتغير. */

  /** عرض الكتابة جوه الورقة بالبيكسل (CSS) — أقصى عرض واصلة الصورة */
  const imgMaxW = Math.max(IMG_MIN_W, paperW - 116);

  /** المحاذاة: يمين / وسط / شمال — بالهوامش التلقائية فبتشتغل في أي حاوية
   * (صورة ملصوقة أو صفحة PDF) وبتطلع نفس الشكل في ملف الـ PDF النهائي */
  const alignSelectedImage = (mode: "right" | "center" | "left") => {
    const im = imgSelElRef.current;
    if (!im) return;
    pushHistory();
    im.dataset.align = mode;
    im.style.display = "block";
    im.style.maxWidth = "100%";
    if (mode === "center") {
      im.style.marginLeft = "auto";
      im.style.marginRight = "auto";
    } else if (mode === "right") {
      im.style.marginRight = "0";
      im.style.marginLeft = "auto";
    } else {
      im.style.marginLeft = "0";
      im.style.marginRight = "auto";
    }
    setImgAlign(mode);
    settleHistory();
    markDirty();
    updateImgSelRect();
    toast.success(
      mode === "center"
        ? "الصورة بقت في الوسط ✅"
        : mode === "right"
          ? "الصورة بقت على اليمين ✅"
          : "الصورة بقت على الشمال ✅"
    );
  };

  /** «يمين شويه» و«شمال شويه» — زقّة دقيقة 12px كل ضغطة بإزاحة نسبية
   * (position:relative) فمش بتزحزح الكلام اللي حوالين الصورة */
  const nudgeSelectedImage = (dir: 1 | -1) => {
    const im = imgSelElRef.current;
    if (!im) return;
    pushHistory();
    const cur = Number(im.dataset.nudgeX ?? "0") || 0;
    const next = Math.max(-300, Math.min(300, cur + dir * 12));
    im.dataset.nudgeX = String(next);
    im.style.position = "relative";
    im.style.left = `${next}px`;
    settleHistory();
    markDirty();
    updateImgSelRect();
  };

  /** الزووم: تكبير/تصغير بنسبة 15% كل ضغطة على مقاس الصورة الحقيقي،
   * وزرار النسبة % بيرجّعها لحجمها الأصلي (100%) — الطول ماشي مع العرض تلقائي */
  const zoomSelectedImage = (dir: 1 | -1 | 0) => {
    const im = imgSelElRef.current;
    const content = contentRef.current;
    if (!im || !content) return;
    const base = Number(im.dataset.zoomBase ?? "0") || 0;
    const curW = im.getBoundingClientRect().width / scale;
    let nw = dir === 0 ? base || curW : curW * (dir === 1 ? 1.15 : 1 / 1.15);
    nw = Math.min(imgMaxW, Math.max(IMG_MIN_W, nw));
    if (Math.abs(nw - curW) < 0.5) return;
    pushHistory();
    im.style.width = `${Math.round(nw)}px`;
    im.style.height = "auto";
    im.style.maxWidth = "100%";
    const refW = base || Math.round(curW);
    setImgZoomPct(Math.max(1, Math.round((nw / refW) * 100)));
    settleHistory();
    markDirty();
    updateImgSelRect();
    void waitForImages(content).then(() => refreshBreaks());
  };

  // الإطار بيلحق الصورة لو الورقة اتحركت بالسكرول أو النافذة اتغيرت
  useEffect(() => {
    const area = scrollAreaRef.current;
    const onScroll = () => {
      if (imgSelElRef.current && !resizingRef.current) updateImgSelRect();
    };
    area?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      area?.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [updateImgSelRect]);

  // مراقبة الماوس على الصور — عرض/إخفاء زرار المسح فوق الصورة المستهدفة
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const showFor = (el: Element) => {
      // لو فيه صورة محددة (للتغيير بالماوس) — زرار المسح الإضافي مخفي عشان ميتلخبطش مع المقابض
      if (imgSelElRef.current) return;
      const paper = paperRef.current;
      if (!paper) return;
      const wrap = el.closest(".img-block, .img-cell, .pdf-img-wrap");
      imgDelTargetRef.current = (wrap as HTMLElement) ?? (el as HTMLElement);
      if (imgDelHideRef.current) {
        clearTimeout(imgDelHideRef.current);
        imgDelHideRef.current = null;
      }
      const ir = el.getBoundingClientRect();
      const pr = paper.getBoundingClientRect();
      const w = ir.width / scale;
      const x = (ir.left - pr.left) / scale;
      const y = (ir.top - pr.top) / scale;
      // الزرار واقف على راس الصورة يمين — نصه بره الصورة، شكل شيك وواضح
      setImgDel({ x: Math.max(6, x + w - 14), y: Math.max(6, y - 14) });
    };
    const onOver = (e: Event) => {
      const t = e.target as Element | null;
      if (!t) return;
      if (t === content) {
        scheduleHideImgDel();
        return;
      }
      const im = t.closest?.("img");
      if (im && content.contains(im)) {
        showFor(im);
        return;
      }
      if (t.closest?.(".img-block, .img-cell, .pdf-img-wrap")) return;
      scheduleHideImgDel();
    };
    const onOut = (e: Event) => {
      const me = e as MouseEvent;
      const to = me.relatedTarget as Node | null;
      if (!to || !content.contains(to)) scheduleHideImgDel();
    };
    content.addEventListener("mouseover", onOver);
    content.addEventListener("mouseout", onOut);
    const area = scrollAreaRef.current;
    const onScrollHide = () => hideImgDel();
    area?.addEventListener("scroll", onScrollHide, { passive: true });
    return () => {
      content.removeEventListener("mouseover", onOver);
      content.removeEventListener("mouseout", onOut);
      area?.removeEventListener("scroll", onScrollHide);
    };
  }, [scale, scheduleHideImgDel, hideImgDel]);

  /* ---------- سلوك ملاحظات الكتابة على صور الـ PDF (النص الرئيسي) ----------
   * اتشالت خالص — الكتابة بقت في المسافة اللي تحت كل صورة (فقرة عادية)
   * من غير أي مربع، زي ما المستخدم طلب بالظبط */

  /* إصلاح ضغطة السطر الفاضي: الكيرت بينزل في فقرة المساحة نفسها مش أول المستند */
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    return attachEmptyParagraphCaretFix(content);
  }, []);

  /* ---------- اللصق: بيشوف كل الصور من كل المصادر — الملفات والحافظة وHTML المواقع ----------
   * ⚠️ عيب التكرار الاتصلح: نفس الصورة كانت بتتحسب مرتين — مرة من files ومرة من items
   * (لأن lastModified بيطلع مختلف بين الاتنين) فالصورة الواحدة كانت تتزرع مرتين.
   * الحل: بنعتمد على files لو فيها صور، ولو فاضية نمشي على items — ومفيش مرورين،
   * ومع dedup بالاسم+الحجم+النوع مفيش صورة بتتكرر في أي حالة. */
  const onPaste = (e: React.ClipboardEvent) => {
    const cd = e.clipboardData;
    if (!cd) return;

    // 1) ملفات صور مباشرة — من files الأول وبس (من غير ما نلف items تاني وراها)
    let imgFiles = Array.from(cd.files ?? []).filter((f) =>
      f.type.startsWith("image/")
    );
    // dedup أمان: نفس الاسم+الحجم+النوع = نفس الصورة المسجلة مرتين (مش صورتين)
    if (imgFiles.length > 1) {
      const seen = new Set<string>();
      imgFiles = imgFiles.filter((f) => {
        const k = `${f.name}|${f.size}|${f.type}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }
    // 2) لو مفيش ملفات في files نهائيًا — ساعتها بس نلف items (نسخ من برامج معينة)
    if (!imgFiles.length && cd.items && typeof cd.items.length === "number") {
      const seen = new Set<string>();
      for (let i = 0; i < cd.items.length; i += 1) {
        const item = cd.items[i];
        if (item && item.kind === "file" && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) {
            const k = `${f.name}|${f.size}|${f.type}`;
            if (!seen.has(k)) {
              seen.add(k);
              imgFiles.push(f);
            }
          }
        }
      }
    }
    if (imgFiles.length) {
      e.preventDefault();
      void handleImageFiles(imgFiles);
      return;
    }

    // 2) HTML فيه صور (نسخ من موقع أو برنامج) — اللصق بالترتيب:
    // كل صورة بتفضل في مكانها الصح وسط الكلام بالظبط زي ما نسختها —
    // مش كل الصور تتجمع في الآخر زي زمان. وبنفس مقاس اللصق الفردي بالظبط.
    const html = cd.getData("text/html");
    if (html) {
      const parsed = clipboardHtmlToSegments(html);
      const hasRealImgs = parsed.segments.some((s) => s.type === "img");
      if (hasRealImgs) {
        e.preventDefault();
        const text = cd.getData("text/plain") ?? "";
        if (parsed.phantom > 0) {
          toast.info(
            `شيلت ${parsed.phantom} ${parsed.phantom === 1 ? "صورة وهمية" : "صور وهمية"} جاية مع النسخ — الحقيقي بس اللي هيتلصق`
          );
        }
        void insertClipboardOrdered(parsed.segments, text);
        return;
      }

      // HTML من غير صور حقيقية → بنلصقه بالتنسيق بتاعه زي ما هو:
      // نفس الخط والدرجة والألوان اللي نسخت الكلام بيها بالظبط — بعد تنضيف آمن بس
      const clean = sanitizeClipboardHtml(html);
      if (clean.trim()) {
        e.preventDefault();
        const c = contentRef.current;
        const text = cd.getData("text/plain") ?? "";
        if (parsed.phantom > 0) {
          toast.info(
            `شيلت ${parsed.phantom} ${parsed.phantom === 1 ? "صورة وهمية" : "صور وهمية"} جاية مع النسخ — الكلام اتلصق بتنسيقه`
          );
        }
        if (c) {
          pushHistory();
          suppressHistRef.current = true;
          const ok = document.execCommand("insertHTML", false, clean);
          if (!ok) insertHtmlReliably(c, clean);
          // تسجيل الخطوط الأصلية فورًا — كروم بيحيّد data-* أحيانًا عند الدمج
          // في فقرة عليها كلام، وبنرجّعها من الستايل عشان «الخط الأصلي» يشتغل دايمًا
          registerOriginalFonts(c);
          setTimeout(() => {
            suppressHistRef.current = false;
          }, 0);
          settleHistory();
        } else {
          document.execCommand("insertText", false, text);
        }
        markDirty();
        return;
      }
      // التنضيف طلع فاضي (مثلاً كل اللي في الحافظة صور وهمية) — لو مفيش نص برضه
      // نمنع اللصق الافتراضي ونقول للمستخدم، ولو فيه نص نكمل للنص العادي تحت
      const text = cd.getData("text/plain") ?? "";
      if (!text.trim() && parsed.phantom > 0) {
        e.preventDefault();
        toast.info(
          `اللي منسخ كان ${parsed.phantom === 1 ? "أيقونة بس" : "أيقونات وبكسلات تتبع بس"} — مفيش حاجة اتلصقت`
        );
        return;
      }
      if (!text.trim()) e.preventDefault();
    }

    // 3) نص عادي — لو فيه سطور (زي النسخ من PDF) بنرتبه الأول:
    // السطور المقطوعة بتتلحق في فقرات طبيعية بدل ما الكلام يطلع متلغبط
    const text = cd.getData("text/plain");
    if (text) {
      e.preventDefault();
      const c = contentRef.current;
      if (text.includes("\n") && c) {
        pushHistory();
        suppressHistRef.current = true;
        const html = organizePlainTextToHtml(text);
        const ok = document.execCommand("insertHTML", false, html);
        if (!ok) insertHtmlReliably(c, html);
        setTimeout(() => {
          suppressHistRef.current = false;
        }, 0);
        settleHistory();
      } else {
        document.execCommand("insertText", false, text);
      }
    }
    markDirty();
  };

  /** اللصق المختلط بالترتيب — كل صورة في مكانها الصح وسط الكلام:
   * ده حل «كل الصور بتتجمع في الآخر»: بنجيب كل صورة من الحافظة ونحولها
   * لصورة ملك للبرنامج، وبعدين نبني HTML واحد فيه الكلام والصور بالترتيب
   * اللي المستخدم نسخهم بيه — والصور بنفس غلاف اللصق الفردي بالظبط
   * فمقاسها بيبقى كبير زي ما يكون لصق كل صورة لوحدها بإيده. */
  const insertClipboardOrdered = async (
    segs: ClipSegment[],
    plainFallback: string
  ) => {
    const content = contentRef.current;
    if (!content) return;

    const imgSegs = segs.filter(
      (s): s is Extract<ClipSegment, { type: "img" }> => s.type === "img"
    );
    let textAll = "";
    for (const seg of segs) {
      if (seg.type === "text" && seg.text.trim()) {
        textAll += (textAll ? "\n" : "") + seg.text.trim();
      }
    }
    // أمان: لو HTML جاب الصور من غير نص والحافظة فيها نص عادي — نلصق النص كمان
    if (!textAll && plainFallback.trim()) textAll = plainFallback.trim();

    if (imgSegs.length > 2) {
      toast.info(`ثواني... بجهز ${imgSegs.length} صور من الحافظة`);
    }

    // نجيب كل صورة ونحولها dataURL ملك للبرنامج — المكررة بنجيبها مرة بس،
    // واللي المتصفح مانعناش نوصلها بتحسب ومتتوصلش
    const finals = new Map<string, string>();
    for (const s of imgSegs) {
      if (finals.has(s.src)) continue; // نفس الصورة بتجيب مرة بس
      const d = await fetchToDataUrl(s.src);
      const f = d ? await dataUrlToFile(d) : null;
      if (!f) continue;
      try {
        finals.set(s.src, await compressImageFile(f));
      } catch {
        /* الصورة دي فشلت — بتحسب في الإشعار تحت */
      }
    }

    if (!finals.size && !textAll) {
      toast.error(
        "الموقع مانع الصور من الحافظة — احفظ الصورة على جهازك ولصقها هنا تاني أو اسحبها وجوه المحرر"
      );
      return;
    }

    // بناء HTML واحد بالترتيب: فقرات الكلام وأغلفة الصور كل واحدة في مكانها بالظبط
    const ts = Date.now();
    const parts: string[] = [];
    let idx = 0;
    for (const seg of segs) {
      if (seg.type === "text") {
        // ✅ بنستخدم الـHTML المنسّق اللي جاي من الحافظة (الخط والألوان والمربعات
        // زي ما نسختها بالظبط) — والنص العادي احتياطي لو التنضيف رجع فاضي
        const html = seg.html?.trim();
        if (html) parts.push(html);
        else {
          const t = seg.text.trim();
          if (t) parts.push(organizePlainTextToHtml(t));
        }
      } else if (seg.type === "math") {
        // المعادلة بترجع معادلة حقيقية في مكانها وسط الكلام — مش نص مبعوج
        parts.push(buildMathSpan(seg.tex, seg.display));
      } else {
        const du = finals.get(seg.src);
        if (du) {
          // غلاف اللصق الفردي نفسه = نفس الحجم الكبير بالظبط
          // والختم متباعد 1000ms بين كل صورة عشان درع التكرار ما يمسحش صور حقيقية
          parts.push(
            `<div class="img-block" data-ts="${ts + idx * 1000}" contenteditable="false"><img src="${du}" alt="صورة مضافة" draggable="false" /></div>`
          );
          idx += 1;
        }
      }
    }
    if (!parts.length) {
      toast.error(
        "الموقع مانع الصور من الحافظة — احفظ الصورة على جهازك ولصقها هنا تاني أو اسحبها وجوه المحرر"
      );
      return;
    }
    // لو آخر حاجة اتلصقت صورة أو معادلة — فقرة فاضية بعدها الكيرت بينزل فيها تكتب على طول
    const lastPart = parts[parts.length - 1] ?? "";
    if (
      lastPart.startsWith('<div class="img-block"') ||
      lastPart.startsWith('<span class="math-rendered')
    ) {
      parts.push("<p><br/></p>");
    }

    pushHistory();
    suppressHistRef.current = true;
    insertHtmlReliably(content, parts.join(""));
    // تسجيل الخطوط الأصلية للكلام الملصوق — زي مسار اللصق العادي بالظبط
    registerOriginalFonts(content);
    setTimeout(() => {
      suppressHistRef.current = false;
    }, 0);
    const dupes = removeAdjacentDuplicateImages(content);
    if (dupes > 0) {
      toast.info(
        `شيلت ${dupes} ${dupes === 1 ? "صورة متكررة" : "صور متكررة"} — نفس الصورة مش بتتلصق مرتين`
      );
    }
    syncEmptyState();
    settleHistory();
    markDirty();
    void waitForImages(content).then(() => refreshBreaks());

    // إشعار واحد مظبوط بيقول اللي حصل بالظبط — من غير لغبطة ولا تكرار
    const placed = imgSegs.filter((s) => finals.has(s.src)).length;
    const missed = imgSegs.length - placed;
    if (missed > 0) {
      toast.info(
        `${missed} ${missed === 1 ? "صورة الموقع مانع ينسخها" : "صور الموقع مانع ينسخها"} — الباقي اتحط في مكانه`
      );
    }
    toast.success(
      textAll
        ? `تم اللصق ✅ ${placed} ${placed === 1 ? "صورة" : "صور"} كل واحدة في مكانها وسط الكلام زي ما نسختها`
        : `تم اللصق ✅ ${placed} ${placed === 1 ? "صورة" : "صور"} بالترتيب زي ما نسختها بالظبط`
    );
  };

  const onDrop = (e: React.DragEvent) => {
    const files = e.dataTransfer?.files;
    if (files && files.length) {
      e.preventDefault();
      // ملف PDF متسحب على الورقة → يفتح نفس خط الرفع بتاع زرار ال«رفع ملف PDF»
      // بالظبط (بالحوار والباسورد لو الملف متأمن) — ممنوع يتتجاهل في صمت
      const arr = Array.from(files);
      const pdf = arr.find(
        (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name)
      );
      if (pdf) {
        void onPdfFile(pdf);
        return;
      }
      void handleImageFiles(arr);
    }
  };

  /* ---------- تلوين أي نص: حدد الكلام ودوس اللون اللي يعجبك ---------- */
  /** فتح/قفل قايمة الألوان من أي شريط — القايمة بتفتح تحت زرار اللون اللي اتداس عليه،
   * والتلوين بيتوجه للملف اللي الشريط بتاعه (بما إننا بنظبط النشط قبل الفتح) */
  const openColorFor = (target: "main" | "split", el?: HTMLElement | null) => {
    // دوس على نفس زرار اللون اللي القايمة مفتوحة منه — تقفلها
    if (colorOpen && colorSource === target) {
      setColorOpen(false);
      return;
    }
    if (el) {
      const r = el.getBoundingClientRect();
      setColorPos({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
    }
    setColorSource(target);
    setColorOpen(true);
  };

  // قفل قايمة الألوان لو دوست بره — من غير لغبطة
  useEffect(() => {
    if (!colorOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("#text-color-panel")) return;
      if (t?.closest?.(".text-color-btn")) return;
      setColorOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setColorOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [colorOpen]);

  const applyTextColor = (color: string) => {
    setColorOpen(false);
    // في وضع الانقسام: اللون بيروح للكلام المحدد في النص اللي انت واقف عليه
    if (activePaneRef.current === "split") {
      splitApiRef.current?.applyColor(color);
      return;
    }
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      toast.info("حدد الكلام الأول بالماوس وبعدين اختار اللون");
      return;
    }
    // بنلقط نطاق التحديد قبل أي حاجة — لأن execCommand ممكن يغير التحديد
    const range = sel.getRangeAt(0).cloneRange();
    pushHistory();
    try {
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand("foreColor", false, color);
    } catch {
      /* ignore */
    }
    // ✅ المعادلات كمان تتلون: execCommand مش بيلمسها لأنها contenteditable=false،
    // فبنلفّ على كل معادلة جوه نطاق التحديد ونلونها هي كمان —
    // (KaTeX بياخد لونه من currentColor فلون الغلاف بيمشي جوه كل حروف المعادلة)
    const content = contentRef.current;
    if (content) {
      content.querySelectorAll<HTMLElement>(".math-rendered").forEach((el) => {
        if (range.intersectsNode(el)) {
          if (color === "#1a1a1a") el.style.removeProperty("color");
          else el.style.color = color;
        }
      });
    }
    settleHistory();
    markDirty();
    toast.success(
      color === "#1a1a1a"
        ? "رجّعت لون الكلام والمعادلات زي ما كانوا ✅"
        : "تلوين الكلام والمعادلات ✅ — بقوا بلون يفرق معاك"
    );
  };

  /* ---------- تحريك الصور بالسحب + الكتابة تحت كل صورة ----------
   * أي صورة (ملصوقة أو صفحة PDF): امسكها واسحب على طول من أول ضغطة —
   * من غير ما تضغط مرتين — وخط بنفسجي ولافتة «هتتحط هنا» بيقولوك الصورة
   * هتتحط فين بالظبط، وسكرول تلقائي لما تقرّب الماوس من أول أو آخر الشاشة
   * عشان توصل لأي مكان حتى لو الصور طويلة (صفحات PDF).
   * ومفيش أي مربع بيتفتح على الصورة من الضغطة العادية — الكتابة كلها
   * في المسافة اللي تحت كل صورة (فقرة عادية) زي ما المستخدم طلب.
   * المحرك نفسه مشترك مع النص التاني — شوف startImageDragSession في doc-utils. */

  const startImageInteraction = (
    e: React.PointerEvent<HTMLDivElement>,
    im: HTMLImageElement
  ) => {
    if (e.button !== 0) return;
    const content = contentRef.current;
    if (!content) return;
    const block = im.closest(
      ".img-block, .img-row, .pdf-block"
    ) as HTMLElement | null;
    startImageDragSession({
      content,
      im,
      block,
      scrollArea: scrollAreaRef.current,
      paper: paperRef.current,
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
      // ضغطة عادية من غير سحب: أي صورة (ملصوقة أو صفحة PDF) بتتحدد بإطار
      // ومقابض + شريط أدوات المحاذاة والزووم — عشان تتحكم في أبعادها كلها
      onPlainClick: () => {
        selectImageForResize(im);
      },
      onDragStart: () => {
        // الإطار بتاع التحديد بيتشال أثناء السحب عشان ميتلغبطش مع الشبح
        deselectImage();
        hideImgDel();
      },
      onMoveUndo: () => pushHistory(),
      onMoved: () => {
        if (imgSelElRef.current === im) updateImgSelRect();
        settleHistory();
        markDirty();
        void waitForImages(content).then(() => refreshBreaks());
        toast.success(
          "نقلت الصورة لمكانها الجديد ✅ — زي ما اللافتة كانت واريك بالظبط"
        );
      },
    });
  };

  /* ---------- الكتابة تحت الصورة بدون لغبطة ----------
   * لما تضغط في الفراغ اللي تحت صورة (في الهامش أو تحت آخر صورة) —
   * الكيرت بينزل في الفقرة اللي تحت الصورة دي بالظبط على طول،
   * فالكلام بيطلع تحت الصورة مش بعيد ولا في آخر المستند
   * (ده كان سبب «اكتب في المسافة اللي تحت الصورة والكلام ينزل تحت خالص»).
   * ⚠️ ده pointerdown مش mousedown — عشان السحب ياخد pointerId
   * ويقفل مؤشر البوينتر على الصورة، والضغطة العادية بتفضل زي ما هي. */
  const onContentMouseDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const content = contentRef.current;
    if (!content || e.button !== 0) return;
    const t = e.target as HTMLElement;
    // دوس على صورة (ملصوقة أو صفحة PDF) → سحب يقلع على طول، ولو ضغطة عادية
    // بيتحول لتحديد بإطار (صور عادية) — وصفحات الـ PDF من غير أي مربعات
    const im = (t.closest?.("img") as HTMLImageElement | null) ?? null;
    if (im && content.contains(im) && im.closest(".img-block, .img-cell, .pdf-img-wrap")) {
      e.preventDefault();
      startImageInteraction(e, im);
      return;
    }
    // دوس في أي مكان تاني → التحديد بيتشال
    deselectImage();
    // الضغطة لازم تكون على فراغ المحرر نفسه (مش على نص أو صورة)
    if (t !== content) return;
    const kids = Array.from(content.children) as HTMLElement[];
    // دور من تحت: آخر بلوك فوق الضغطة
    for (let i = kids.length - 1; i >= 0; i -= 1) {
      const k = kids[i]!;
      const r = k.getBoundingClientRect();
      if (r.top <= e.clientY) {
        if (
          k.classList.contains("img-block") ||
          k.classList.contains("img-row") ||
          k.classList.contains("pdf-block")
        ) {
          // ضغط تحت صورة (ملصوقة أو صفحة PDF) — الكيرت في فقرة الكتابة اللي بعدها
          // (بننشئها لو مش موجودة) — فالكلام ينزل تحت الصورة دي بالظبط
          e.preventDefault();
          let p = k.nextElementSibling as HTMLElement | null;
          if (!p || p.tagName !== "P") {
            p = content.ownerDocument.createElement("p");
            p.appendChild(content.ownerDocument.createElement("br"));
            k.insertAdjacentElement("afterend", p);
          }
          const range = content.ownerDocument.createRange();
          range.setStart(p, 0);
          range.collapse(true);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
        return;
      }
    }
  };

  /* ---------- equations: one click = auto convert, no dialogs ---------- */
  const convertAllEquations = (target: "main" | "split") => {
    // زرار المعادلات في شريط النص التاني بيحول معادلات النص التاني بس — والعكس صحيح
    if (target === "split") {
      splitApiRef.current?.convertEquations();
      return;
    }
    const content = contentRef.current;
    if (!content) return;
    restoreSelection();
    pushHistory();
    const n = convertEquationsInRoot(content, true);
    settleHistory();
    syncEmptyState();
    markDirty();
    if (n > 0) {
      toast.success(`حولت ${n} ${n === 1 ? "معادلة" : "معادلات"} لشكلها الطبيعي`);
    } else {
      toast.info("مفيش معادلات — اكتب زي x^2 أو \\frac{a}{b} وبعدين دوس الزرار");
    }
  };

  /* ---------- زرار «الخط المنسق» — بيخلي شكل الخط أحسن دوسة واحدة ---------- */
  /** بيحسّن الشكل: بيحط العناوين Cairo عريض والنص Amiri الجميل — شكل شيك متدرج
   * بدل الخطوط المضمنة اللي بتيجي مع اللصق */
  const improveFontAction = (target: "main" | "split") => {
    // شريط النص التاني بينسّق خط النص التاني بس — وشريط الرئيسي للرئيسي
    if (target === "split") {
      splitApiRef.current?.prettify();
      return;
    }
    const content = contentRef.current;
    if (!content) return;
    if (content.innerText.trim() === "") {
      toast.info("مفيش نص ننسّق خطه — اكتب أو الصق حاجة الأول");
      return;
    }
    restoreSelection();
    pushHistory();
    const n = beautifyDocumentFonts(content);
    settleHistory();
    markDirty();
    if (n > 0) {
      toast.success("الخط اتنسّق ✅ كل خط بقى نظيره الشيك والمتنوع — كل خط أخد خط مختلف عن التاني من غير ما يتسوّى واحد، ودوس «الخط الأصلي» يرجّع كل حاجة زي ما كانت بالظبط");
    } else {
      toast.info("الخط منسّق من الأول — شكله كده شيك 👌");
    }
  };

  /* ---------- زرار «الخط الأصلي» — بيرجّع خط الكلام اللي لصقته زي ما كان ---------- */
  /** كل كلام بيرجع للخط الأصلي اللي اتلصق بيه (بيتخزن وقت اللصق في data-orig-ff)،
   * وبيشيل التنسيق المنسق اللي زرار «الخط المنسق» حطه */
  const restoreOriginalFontAction = (target: "main" | "split") => {
    // شريط النص التاني بيرجّع خط النص التاني بس — والعكس صحيح
    if (target === "split") {
      splitApiRef.current?.restoreFonts();
      return;
    }
    const content = contentRef.current;
    if (!content) return;
    if (content.innerText.trim() === "") {
      toast.info("مفيش نص نرجّع خطه — الصق حاجة الأول");
      return;
    }
    restoreSelection();
    pushHistory();
    const n = restoreOriginalDocumentFonts(content);
    settleHistory();
    markDirty();
    if (n > 0) {
      toast.success("رجع الخط الأصلي ✅ الكلام بقا بنفس الخط اللي لصقته بيه");
    } else {
      toast.info("ده أصلاً الخط الأصلي بتاع الكلام — مفيش حاجة اتغيرت");
    }
  };

  /* ---------- upload PDF → page images + writing areas ---------- */
  const onPdfFile = async (file: File | undefined, password?: string) => {
    if (!file) return;
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      toast.error("ده مش ملف PDF — اختار ملف بيخلص بـ .pdf");
      return;
    }
    setUpload({
      open: true,
      loading: true,
      fileName: file.name,
      pageCount: 0,
      needPassword: false,
      wrongPassword: false,
      progressDone: 0,
      progressTotal: 0,
    });
    try {
      const imgs = await pdfToPageImages(file, (done, total) => {
        // تقدم حقيقي بالصفحات — الملفات الضخمة (30MB+) المستخدم يشوفها بتترندر مش واقفة
        setUpload((u) =>
          u.loading ? { ...u, progressDone: done, progressTotal: total } : u
        );
      }, password);
      pendingPdfRef.current = null;
      pdfPagesRef.current = imgs;
      setUpload({
        open: true,
        loading: false,
        fileName: file.name,
        pageCount: imgs.length,
        needPassword: false,
        wrongPassword: false,
        progressDone: 0,
        progressTotal: 0,
      });
    } catch (err) {
      /* الملف متأمن بباسورد — نطلب الباسورد في نفس الحوار بدل ما نقفل ونفضّي كل حاجة */
      if (err instanceof PdfPasswordError) {
        pendingPdfRef.current = file;
        setUpload({
          open: true,
          loading: false,
          fileName: file.name,
          pageCount: 0,
          needPassword: true,
          wrongPassword: err.wrong,
          progressDone: 0,
          progressTotal: 0,
        });
        return;
      }
      /* ملف تالف أو صورة بلعب اسم .pdf — رسالة توضح السبب بدل الرسالة العامة */
      if (
        err &&
        typeof err === "object" &&
        (err as { name?: string }).name === "InvalidPDFException"
      ) {
        pendingPdfRef.current = null;
        setUpload(UPLOAD_IDLE);
        toast.error(
          "الملف ده بايظ أو مش PDF حقيقي (يمكن صورة مسمّية .pdf) — جيب ملف PDF سليم وارفعه تاني"
        );
        return;
      }
      console.error(err);
      pendingPdfRef.current = null;
      setUpload(UPLOAD_IDLE);
      pdfPagesRef.current = [];
      /* نعرض السبب الحقيقي في الرسالة — عشان لو فشل ملف كبير على جهاز معين
       * نعرف السبب فورًا من غير تخمين (ذاكرة/ضغط غير مدعوم/ملف تالف) */
      const reason =
        err instanceof Error && err.message ? err.message : String(err ?? "");
      toast.error(
        reason
          ? `معرفتش أقرا الملف — السبب: ${reason.slice(0, 120)} — جرب ملف PDF تاني`
          : "معرفتش أقرا الملف ده — جرب ملف PDF تاني"
      );
    }
  };

  /* المستخدم كتب باسورد الملف المتأمن — نجرب تاني بنفس الملف */
  const unlockPdfWithPassword = (password: string) => {
    const file = pendingPdfRef.current;
    if (!file) {
      setUpload(UPLOAD_IDLE);
      return;
    }
    void onPdfFile(file, password);
  };

  const imgWrapHtml = (im: PdfPageImage): string =>
    `<div class="pdf-img-wrap"><img src="${im.dataUrl}" alt="صفحة ${im.page} من ${im.count}" draggable="false" /></div>`;

  const insertPdfPages = async () => {
    const imgs = pdfPagesRef.current;
    // الرفع بيتوجه للورقة اللي زرار رفعها اتداس — الرئيسي ولا النص التاني
    const isSplit = uploadTargetRef.current === "split";
    const content = isSplit
      ? splitApiRef.current?.getContentEl() ?? null
      : contentRef.current;
    if (!imgs.length || !content) {
      if (isSplit && imgs.length) {
        toast.info("اختار مستند للنص التاني الأول من القايمة اللي فوق وبعدين ارفع الملف");
      }
      setUpload(UPLOAD_IDLE);
      return;
    }
    // المساحة اللي تحت كل صورة للكتابة — من غير أي مربع (المستخدم طلبه بالظبط):
    // كل صفحة بيتحط بعدها فقرة فاضية عادية تقدر تدوس فيها وتكتب —
    // وخيار «كل صورتين جنب بعض» اتشال نهائيًا: كل صفحة لوحدها تلقائي بالترتيب
    const html =
      imgs
        .map(
          (im) =>
            `<div class="pdf-block" contenteditable="false">${imgWrapHtml(im)}</div><p><br/></p>`
        )
        .join("") + "<p><br/></p>";

    if (isSplit) {
      // الرفع في النص التاني — بنفس خطوات التاريخ والحفظ المستقل بتاعته بالظبط
      splitApiRef.current?.insertHtml(html);
      void waitForImages(content).then(() => {
        scheduleSplitStats();
      });
    } else {
      pushHistory();
      // إدراج موثوق — execCommand بيفشل صامت مع الـ HTML الضخم (60+ صورة)
      suppressHistRef.current = true;
      insertHtmlReliably(content, html);
      setTimeout(() => {
        suppressHistRef.current = false;
      }, 0);
      syncEmptyState();
      settleHistory();
      markDirty();
      // أول ما كل صور الـ PDF تخلص تحميل نعيد القياس عشان الفواصل تبقى دقيقة 100%
      void waitForImages(content).then(() => {
        scheduleRefresh();
      });
    }

    setTimeout(() => {
      content.lastElementChild?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 100);

    setUpload(UPLOAD_IDLE);
    pdfPagesRef.current = [];
    toast.success(
      `حطيت ${imgs.length} ${imgs.length === 1 ? "صفحة" : "صفحات"} من الملف${isSplit ? " في النص التاني" : ""} — كل صفحة لوحدها بالترتيب، ودوس على أي مكان في الصورة واكتب عليها`
    );
  };

  /* ---------- تنزيل صفحات الـ PDF من حوار الرفع: صور لوحدها أو ملف PDF واحد ----------
   * بناخد نسخة من الصفحات اللي اتقرت قبل عرض الحوار، والحوار يقفل على طول
   * والإشعار الحي «تم تنزيل X من Y» بيكمل شغله لحد آخر صورة —
   * نفس أسلوب التنزيل بتاع المستند بالظبط. */
  const handleDownloadPageImages = (from: number, to: number) => {
    const source = pdfPagesRef.current;
    if (!source.length) return;
    const lo = Math.max(1, Math.min(from, to));
    const hi = Math.min(source.length, Math.max(from, to));
    const slice = source.slice(lo - 1, hi);
    if (!slice.length) return;
    const fname = upload.fileName;
    setUpload(UPLOAD_IDLE);
    void (async () => {
      try {
        toast.loading(`بننزل الصور... تم تنزيل 0 من ${slice.length}`, {
          id: PDF_PAGES_DL_ID,
          duration: Infinity,
        });
        await downloadPageImagesAsFiles(slice, fname, (done, total) => {
          toast.loading(`بننزل الصور... تم تنزيل ${done} من ${total}`, {
            id: PDF_PAGES_DL_ID,
            duration: Infinity,
          });
        });
        toast.success(
          `نزلت ${slice.length} ${slice.length === 1 ? "صورة" : "صور"} على جهازك ✅ — كل صورة باسمها بالترتيب (صفحة 1، صفحة 2...) تلاقيها في التنزيلات`,
          { id: PDF_PAGES_DL_ID, duration: 5000 }
        );
      } catch (err) {
        console.error(err);
        toast.error("حصلت مشكلة في تنزيل الصور — جرب تاني", {
          id: PDF_PAGES_DL_ID,
          duration: 5000,
        });
      } finally {
        // نمسح الصفحات بس لو ملف تاني ما اتخزنش في مكانها دلوقتي
        if (pdfPagesRef.current === source) pdfPagesRef.current = [];
      }
    })();
  };

  const handleDownloadPagesPdf = (from: number, to: number) => {
    const source = pdfPagesRef.current;
    if (!source.length) return;
    const lo = Math.max(1, Math.min(from, to));
    const hi = Math.min(source.length, Math.max(from, to));
    const slice = source.slice(lo - 1, hi);
    if (!slice.length) return;
    const fname = upload.fileName;
    setUpload(UPLOAD_IDLE);
    void (async () => {
      try {
        toast.loading(`بنجهز ملف الـ PDF المجمّع... صفحة 1 من ${slice.length}`, {
          id: PDF_PAGES_DL_ID,
          duration: Infinity,
        });
        await downloadPagesAsMergedPdf(slice, fname, (done, total) => {
          toast.loading(
            `بنجهز ملف الـ PDF المجمّع... صفحة ${done} من ${total}`,
            {
              id: PDF_PAGES_DL_ID,
              duration: Infinity,
            }
          );
        });
        toast.success(
          `نزل ملف الـ PDF على جهازك ✅ (${slice.length} ${slice.length === 1 ? "صفحة" : "صفحات"} في ملف واحد) — تلاقيه في التنزيلات`,
          { id: PDF_PAGES_DL_ID, duration: 5000 }
        );
      } catch (err) {
        console.error(err);
        toast.error("حصلت مشكلة في تجهيز ملف الـ PDF — جرب تاني", {
          id: PDF_PAGES_DL_ID,
          duration: 5000,
        });
      } finally {
        // نمسح الصفحات بس لو ملف تاني ما اتخزنش في مكانها دلوقتي
        if (pdfPagesRef.current === source) pdfPagesRef.current = [];
      }
    })();
  };

  /* ---------- preview & PDF: always built fresh from current content ---------- */
  const openPreview = async () => {
    if (busyRef.current || downloading) return;
    // المعاينة بتشتغل على المستند النشط — الرئيسي أو النص التاني في وضع الانقسام
    const isSplit = activePaneRef.current === "split";
    const splitEl = isSplit ? splitApiRef.current?.getContentEl() ?? null : null;
    if (isSplit && !splitEl) {
      toast.info("اختار مستند للنص التاني الأول من القايمة اللي فوق");
      return;
    }
    const contentEl = splitEl ?? contentRef.current;
    const docTitle = isSplit ? splitApiRef.current?.getTitle() ?? "" : titleRef.current;
    const paper = splitEl ? (splitEl.closest(".paper") as HTMLElement | null) : null;
    const buildW = paper?.clientWidth || paperWRef.current;
    if (isSplit) splitApiRef.current?.flush();
    save();
    deselectImage();
    busyRef.current = true;
    setPreviewOpen(true);
    setPreviewLoading(true);
    try {
      // فسحة صغيرة عشان اللودر يظهر قبل البناء الثقيل — مفيش تهنيج محسوس
      await new Promise((r) => setTimeout(r, 60));
      await document.fonts.ready;
      // ✅ أهم سطر: بنستنى كل الصور (الملصوقة والمضافة) تخلص فك ترميز قبل القياس —
      // من غير كده القياس بيطلع غلط والصور بتتقص ومش بتظهر في المعاينة والملف
      await waitForImages(contentEl);
      const b = buildPdfPages({
        contentEl: contentEl!,
        title: docTitle,
        now: new Date(),
        paperW: buildW,
      });
      // فواصل الرئيسي بس هي اللي بتترسم على ورقة الرئيسي — بناء النص التاني مش بيلمسها
      if (!isSplit) applyBuild(b);
      setPreviewPages(b.pages);
      dirtyRef.current = false;
    } catch (err) {
      console.error(err);
      toast.error("حصلت مشكلة في تجهيز المعاينة — جرب تاني");
      setPreviewOpen(false);
    } finally {
      setPreviewLoading(false);
      busyRef.current = false;
    }
  };

  const handleDownload = async () => {
    if (busyRef.current || downloading) return;
    // التنزيل بيشتغل على المستند النشط — الرئيسي أو النص التاني في وضع الانقسام
    const isSplit = activePaneRef.current === "split";
    const splitEl = isSplit ? splitApiRef.current?.getContentEl() ?? null : null;
    if (isSplit && !splitEl) {
      toast.info("اختار مستند للنص التاني الأول من القايمة اللي فوق");
      return;
    }
    const contentEl = splitEl ?? contentRef.current;
    const docTitle = isSplit ? splitApiRef.current?.getTitle() ?? "" : titleRef.current;
    const paper = splitEl ? (splitEl.closest(".paper") as HTMLElement | null) : null;
    const buildW = paper?.clientWidth || paperWRef.current;
    setDownloading(true);
    busyRef.current = true;
    try {
      // بنبني الصفحات من المحتوى الحالي في اللحظة دي بالظبط — مفيش كلام قديم
      await new Promise((r) => setTimeout(r, 60));
      await document.fonts.ready;
      // ✅ استنى كل الصور تخلص فك ترميز الأول — بدون كده الصور الملصوقة بتطلع مقصوصة أو مش موجودة
      await waitForImages(contentEl);
      // ✅ دايمًا بناء جديد من المسرح الثابت — مش صفحات المعاينة المعزومة:
      // صفحات المعاينة جوه container فيه zoom بتاع حجم الشاشة، وده بيقلل دقة
      // الملف (161dpi بدل 288dpi) وبيخرب قياسات الصور في بعض المتصفحات.
      // البناء من المسرح بيجيب هندسة A4 ثابتة 794×1123 في كل الأحوال.
      const b = buildPdfPages({
        contentEl: contentEl!,
        title: docTitle,
        now: new Date(),
        paperW: buildW,
      });
      // فواصل الرئيسي بس هي اللي بتترسم على ورقة الرئيسي — بناء النص التاني مش بيلمسها
      if (!isSplit) applyBuild(b);
      const pages = b.pages;
      const total = b.total;
      // إشعار التقدم الحي: «تم تنزيل 5 من 10» — نفس الإشعار بيتحدث مع كل صفحة
      // مش بيتراكم وبيقفل بنجاح في الآخر — وده اللي المستخدم طلب بالظبط
      await exportPagesToPdf(pages, docTitle, (done, t) => {
        if (t > 1) {
          toast.loading(`جاري التنزيل... تم تنزيل ${done} من ${t}`, {
            id: DL_TOAST_ID,
            duration: Infinity,
          });
        }
      });
      toast.success(
        `نزل الـ PDF على جهازك ✅ (${total} ${total === 1 ? "صفحة" : "صفحات"}) — تلاقيه في التنزيلات`,
        { id: DL_TOAST_ID, duration: 4500 }
      );
    } catch (err) {
      console.error(err);
      toast.error("معرفتش أعمل الـ PDF دلوقتي — جرب تاني", { id: DL_TOAST_ID });
    } finally {
      setDownloading(false);
      busyRef.current = false;
    }
  };

  /* ---------- التنزيل المتواصل: ملف واحد بدون أي فواصل ---------- */
  const handleDownloadContinuous = async () => {
    if (busyRef.current || downloadingCont) return;
    // بيشتغل على المستند النشط — الرئيسي أو النص التاني في وضع الانقسام زي التنزيل العادي
    const isSplit = activePaneRef.current === "split";
    const splitEl = isSplit ? splitApiRef.current?.getContentEl() ?? null : null;
    if (isSplit && !splitEl) {
      toast.info("اختار مستند للنص التاني الأول من القايمة اللي فوق");
      return;
    }
    const contentEl = splitEl ?? contentRef.current;
    // المحتوى مش الكلام بس — صور المستند (ومنها صفحات الـ PDF كلها صور)
    // بتتعد محتوى برضه، وإلا ملف PDF كامل من غير نص كان بيتقال عليه «فاضي»
    const hasImages = !!contentEl?.querySelector("img");
    if (!contentEl || (contentEl.innerText.trim() === "" && !hasImages)) {
      toast.info("المستند فاضي — اكتب حاجة الأول وبعدين نزّل");
      return;
    }
    const docTitle = isSplit ? splitApiRef.current?.getTitle() ?? "" : titleRef.current;
    setDownloadingCont(true);
    /* ✅ من غير busyRef عمدًا: التنزيل المتواصل بيشتغل على نسخة مستقلة من
     * المحتوى (clone) مش على المستند الأصلي — فالمستخدم يقدر يعمل أي حاجة
     * تانية عادية وهو مستني (معاينة، تنزيل تاني، تظبيط، تنقيل بين المستندات،
     * كتابة) من غير أي قفل ولا انتظار — وهو اللي طلبده بالظبط */
    try {
      await new Promise((r) => setTimeout(r, 60));
      await document.fonts.ready;
      await waitForImages(contentEl);
      // إشعار التقدم الحي — نفس أسلوب التنزيل العادي بالظبط
      // الدالة بترجع عدد صفحات الـ PDF الناتجة: المستندات القصيرة = صفحة واحدة،
      // الطويلة = صفحات متلزقة ورا بعض (لأن الـ PDF نفسه مش بيسمح بصفحة أطول من 14400 وحدة)
      const pdfPages = await exportContinuousPdf(contentEl, docTitle, (done, t) => {
        toast.loading(`جاري تجهيز الملف المتواصل... ${done} من ${t}`, {
          id: DL_CONT_TOAST_ID,
          duration: Infinity,
        });
      });
      toast.success(
        pdfPages > 1
          ? `نزّل الملف المتواصل ✅ — ${pdfPages} صفحات متلزقة ورا بعض من غير أي فواصل ولا أرقام صفحات`
          : "نزّل الملف المتواصل ✅ — ورقة واحدة طويلة من غير أي فواصل ولا أرقام صفحات",
        { id: DL_CONT_TOAST_ID, duration: 4500 }
      );
    } catch (err) {
      console.error(err);
      toast.error("معرفتش أعمل الملف المتواصل دلوقتي — جرب تاني", {
        id: DL_CONT_TOAST_ID,
      });
    } finally {
      setDownloadingCont(false);
    }
  };

  /* ---------- التظبيط: إعادة بناء من الصفر + تنضيف الفراغات والفواصل (زرار صفحة المعاينة) ---------- */
  const handleAdjust = () => {
    // التظبيط بيشتغل على المستند النشط زي المعاينة والتنزيل بالظبط
    const isSplit = activePaneRef.current === "split";
    const splitEl = isSplit ? splitApiRef.current?.getContentEl() ?? null : null;
    const content = splitEl ?? contentRef.current;
    if (!content || busyRef.current) return;
    const docTitle = isSplit ? splitApiRef.current?.getTitle() ?? "" : titleRef.current;
    const paper = splitEl ? (splitEl.closest(".paper") as HTMLElement | null) : null;
    const buildW = paper?.clientWidth || paperWRef.current;
    busyRef.current = true;
    try {
      const before = previewPages.length ? auditPages(previewPages) : null;
      const b = buildPdfPages({
        contentEl: content,
        title: docTitle,
        now: new Date(),
        paperW: buildW,
      });
      if (!isSplit) applyBuild(b);
      setPreviewPages(b.pages);
      const after = auditPages(b.pages);
      const fixed = before
        ? before.covered - after.covered + (before.gappy - after.gappy)
        : 0;
      const remaining = after.covered + after.gappy;
      if (fixed > 0) {
        toast.success(
          `اتظبط ✅ ${fixed} ${fixed === 1 ? "مشكلة اتصححت" : "مشاكل اتصححت"} في الفراغات والفواصل${remaining > 0 ? ` (باقي ${remaining} ملاحظة بسيطة)` : ""}`
        );
      } else if (remaining === 0) {
        toast.success("اتظبط ✅ الصفحات مظبوطة — مفيش فواصل على الكلام ولا فراغات");
      } else {
        toast.info(
          `الصفحات مظبوطة — ${remaining} ${remaining === 1 ? "ملاحظة بسيطة" : "ملاحظات بسيطة"} مش هتبان في الملف`
        );
      }
    } catch (err) {
      console.error(err);
      toast.error("حصلت مشكلة في التظبيط — جرب تاني");
    } finally {
      busyRef.current = false;
    }
  };

  /* ---------- documents ---------- */
  /** حرس التنقل البرمجي: بنوقف حفظ مكان الوقوف لحظة إن البرنامج بيرجّع السكرول لفوق —
   * من غيره الرجوع لفوق كان بيتسجل صفر على مكان المستند القديم */
  const suppressPosSaveTemporarily = useCallback(() => {
    suppressPosSaveRef.current = true;
    setTimeout(() => {
      suppressPosSaveRef.current = false;
    }, 600);
  }, []);

  const clearEditor = useCallback(
    (id: string) => {
      setCurrentId(id);
      setTitle("");
      titleRef.current = "";
      dirtyRef.current = false;
      lastRangeRef.current = null;
      deselectImage();
      hideImgDel();
      if (contentRef.current) contentRef.current.innerHTML = "";
      syncEmptyState();
      suppressPosSaveTemporarily();
      if (scrollAreaRef.current) scrollAreaRef.current.scrollTo({ top: 0 });
    },
    [syncEmptyState, deselectImage, hideImgDel, suppressPosSaveTemporarily]
  );

  /* ---------- قايمة المستندات: فتح/جديد/تعديل اسم/مسح — كل حاجة من غير لغبطة ---------- */

  /** فتح مستند تاني من القايمة — الحالي بيتحفظ الأول والجديد بيتلاد بمحتوياته بالظبط */
  const openDocById = useCallback(
    (id: string) => {
      if (id === currentId || busyRef.current) return;
      const prevId = currentId;
      // بنحفظ مكان الوقوف في المستند الحالي قبل ما نغيّر — عشان ترجعله مطرح ما كنت
      if (currentId && scrollAreaRef.current) {
        saveDocPosition(currentId, scrollAreaRef.current.scrollTop);
      }
      // الرجوع لفوق الجاي بعد التحميل مش بيتسجل على مكان المستند القديم
      suppressPosSaveTemporarily();
      save();
      deselectImage();
      hideImgDel();
      busyRef.current = true;
      void (async () => {
        try {
          const doc = await getDocFull(id);
          const content = contentRef.current;
          if (!doc || !content) {
            // المستند مش موجود — ننضفه من القايمة ونقف على الأول
            refreshDocsList();
            toast.info("المستند ده مش موجود — يمكن اتمسح من تاب تاني");
            return;
          }
          // آخر مكان كان واقف فيه في المستند ده — بنرجّعه له بعد ما المحتوى يترتب
          const savedTop = getDocPosition(doc.id);
          setCurrentId(doc.id);
          setTitle(doc.title);
          titleRef.current = doc.title;
          content.innerHTML = doc.html;
          // فتح المستند بيحدده «آخر مستند كنت فيه» — عشان الريفريش يفتحلك نفسه
          setLastDocId(doc.id);
          // لو اللي بيتفتح في النص الأول هو نفسه اللي في النص التاني — بنبدّل:
          // اللي كان في النص الأول ينزل للنص التاني — من غير ما أي حاجة تتقفل
          setSplitDocId((sd) => (sd !== null && sd === doc.id ? prevId || null : sd));
          // نفس تنظيف الفتح الأول: صور متكررة وأيقونات متلصقة وشارات قديمة وكلاسات وضع قديم
          const stripped = stripLegacyCleanViewClasses(content);
          const dupes =
            removeLegacyDuplicateImages(content) + removeAdjacentDuplicateImages(content);
          const badges = content.querySelectorAll(".pdf-num");
          badges.forEach((n) => n.remove());
          // ومربعات الكتابة القديمة تحت الصور → فقرة كتابة عادية تحت الصورة
          const migratedNotes = migrateImageNotesToParagraphs(content);
          if (dupes > 0 || badges.length > 0 || stripped > 0 || migratedNotes > 0) {
            saveDoc({ id: doc.id, title: doc.title, html: content.innerHTML, updatedAt: Date.now() });
          }
          lastRangeRef.current = null;
          resetHistory();
          syncEmptyState();
          if (scrollAreaRef.current) scrollAreaRef.current.scrollTo({ top: 0 });
          refreshBreaks();
          void waitForImages(content).then(() => {
            refreshBreaks();
            // فتح المستند بيرجّعك مطرح ما كنت واقف في آخر مرة
            restoreSavedPosition(savedTop);
          });
        } catch {
          toast.error("معرفتش أفتح المستند ده — جرب تاني");
        } finally {
          busyRef.current = false;
        }
      })();
    },
    [currentId, save, refreshBreaks, resetHistory, syncEmptyState, refreshDocsList, hideImgDel, deselectImage, restoreSavedPosition, suppressPosSaveTemporarily]
  );

  /** مستند جديد من القايمة — بيتحفظ الحالي وبيفتح فاضي جاهز */
  const newDocAction = useCallback(() => {
    if (busyRef.current) return;
    save();
    const id = newId();
    clearEditor(id);
    saveDoc({ id, title: "", html: "", updatedAt: Date.now(), createdAt: Date.now() });
    resetHistory();
    refreshBreaks();
    refreshDocsList();
    toast.success("مستند جديد جاهز — اكتب براحتك وسميه من القايمة");
  }, [save, resetHistory, refreshBreaks, refreshDocsList]);

  /** تعديل اسم مستند من القايمة — لو الحالي بيتغير معاه العنوان اللي فوق كمان */
  const renameDocAction = useCallback(
    (id: string, newTitle: string) => {
      // بانل الانقسام بيلقط الحدث ده ويحدّث اسمه في السطر — عشان الحفظ من هناك
      // ما يرجعش الاسم القديم على التغيير الجديد (مفيش تعارض بين النصين)
      window.dispatchEvent(
        new CustomEvent("ar-doc-editor.doc-renamed", { detail: { id, title: newTitle } })
      );
      if (id === currentId) {
        setTitle(newTitle);
        titleRef.current = newTitle;
        saveDoc({ id, title: newTitle, html: contentRef.current?.innerHTML ?? "", updatedAt: Date.now() });
        dirtyRef.current = false;
        // تغيير الاسم مش بيقلب ترتيب القايمة — الترتيب ثابت حسب تاريخ الإضافة
        setDocsList((prev) =>
          prev.map((d) => (d.id === id ? { ...d, title: newTitle, updatedAt: Date.now() } : d))
        );
      } else {
        void (async () => {
          const doc = await getDocFull(id);
          if (!doc) {
            refreshDocsList();
            return;
          }
          saveDoc({ ...doc, title: newTitle, updatedAt: Date.now() });
          setDocsList((prev) =>
            prev.map((d) => (d.id === id ? { ...d, title: newTitle, updatedAt: Date.now() } : d))
          );
        })();
      }
      toast.success(
        newTitle
          ? `اتغير اسم المستند لـ «${newTitle}» ✅`
          : "اتشال اسم المستند — بقى «بدون عنوان»"
      );
    },
    [currentId, refreshDocsList]
  );

  /** ترجيع مستند من المحذوفات — بيرجع في القايمة بمحتواه كله في نفس اللحظة */
  const restoreDocAction = useCallback(
    (id: string) => {
      restoreDoc(id);
      refreshDocsList();
      toast.success("رجعنا المستند — بقى في القايمة تاني بمحتواه كله ✅");
    },
    [refreshDocsList]
  );

  /** مسح مستند من القايمة — مش بيمسح علطول: الأول تأكيد، وبعدين بيروح «المحذوفات»
   * ويفضل ممكن ترجعه في أي وقت من تحت القايمة — المسح النهائي بدوسة تانية لوحدا */
  const deleteDocAction = useCallback(
    (id: string) => {
      const d = docsList.find((x) => x.id === id);
      const name = d?.title?.trim() ? `«${d.title.trim()}»` : "المستند ده";
      setConfirmState({
        title: `تمسح ${name}؟`,
        message: "المستند هيتنقل لـ «المحذوفات» تحت في القايمة — تقدر ترجعه في أي وقت. والمسح النهائي بيبقى من هناك لوحده.",
        confirmLabel: "حوّله للمحذوفات",
        danger: true,
        action: () => {
          trashDoc(id);
          // لو الممسوح هو اللي مفتوح في النص التاني — البانل يرجع لحالة الاختيار
          if (id === splitDocId) setSplitDocId(null);
          const rest = docsList.filter((x) => x.id !== id);
          setDocsList(rest);
          if (id === currentId) {
            if (rest.length > 0) {
              // نفتح أحدث مستند لسه محفوظ
              openDocById(rest[0]!.id);
            } else {
              const nid = newId();
              clearEditor(nid);
              saveDoc({ id: nid, title: "", html: "", updatedAt: Date.now(), createdAt: Date.now() });
              resetHistory();
              refreshBreaks();
            }
          }
          refreshDocsList();
          // غلطة؟ زرار «تراجع» بيرجّعه في نفس اللحظة من غير ما تفتح حاجة
          toast.success(`${name} اتحوّل للمحذوفات — مش اتمسح، وتلاقيه تحت في القايمة`, {
            action: {
              label: "تراجع",
              onClick: () => restoreDocAction(id),
            },
            duration: 8000,
          });
        },
      });
    },
    [docsList, currentId, splitDocId, openDocById, clearEditor, resetHistory, refreshBreaks, refreshDocsList, restoreDocAction]
  );

  /** مسح نهائي من المحذوفات — بتأكيد تاني طبعًا، وده اللي ميرجعش بعده */
  const deleteDocForeverAction = useCallback(
    (id: string) => {
      const t = trashList.find((x) => x.id === id);
      const name = t?.title?.trim() ? `«${t.title.trim()}»` : "المستند ده";
      setConfirmState({
        title: `مسح نهائي لـ ${name}؟`,
        message: "ده المسح الأخير — المستند هيتشال خالص ومش هيترجع بعد كده. متأكد؟",
        confirmLabel: "امسح نهائي",
        danger: true,
        action: () => {
          deleteDoc(id);
          refreshDocsList();
          toast.success(`اتمسح ${name} للمرة الأخيرة`);
        },
      });
    },
    [trashList, refreshDocsList]
  );


  /* ---------- نسخ كل حاجة: الكلام والمعادلات والصور من غير لغبطة ---------- */

  /** نسخة نضيفة من أي HTML: من غير خصائص التحرير ولا البليسهولدر ولا الهياكل الفاضية —
   * اللصق في أي برنامج تاني بيطلع مرتب من غير لغبطة */
  const cleanCopiedHtml = (html: string): string => {
    try {
      const d = new DOMParser().parseFromString(
        `<div id="cch">${html}</div>`,
        "text/html"
      );
      const root = d.getElementById("cch");
      if (!root) return html;
      root
        .querySelectorAll(
          "[contenteditable], [data-ph], [data-orig-ff], .is-empty"
        )
        .forEach((n) => {
          (n as HTMLElement).removeAttribute("contenteditable");
          (n as HTMLElement).removeAttribute("data-ph");
          (n as HTMLElement).removeAttribute("data-orig-ff");
          (n as HTMLElement).classList.remove("is-empty");
        });
      // ملاحظات الكتابة على الصور: زرار المسح × مايتنسخش أبدًا، والفاضي بيتشال مع زراره
      root.querySelectorAll(".pdf-annot").forEach((n) => {
        if ((n.textContent ?? "").trim() === "" && !n.querySelector("img")) {
          const nx = n.nextElementSibling;
          if (nx && nx.classList.contains("pdf-annot-x")) nx.remove();
          n.remove();
        }
      });
      root.querySelectorAll(".pdf-annot-x").forEach((x) => x.remove());
      root.querySelectorAll(".pdf-note").forEach((n) => {
        if ((n.textContent ?? "").trim() === "") n.remove();
      });
      return root.innerHTML;
    } catch {
      return html;
    }
  };

  /** Ctrl+C جوه المحرر: نفس النسخ الأصلي بس بـ HTML نضيف — مفيش خصائص تحرير
   * بتتلخبط البرامج التانية، ومفيش ملاحظات PDF فاضية بتتحط حطب.
   * لو حصلت أي مشكلة — بنسيب النسخ الأصلي للمتصفح يكمل عادي (مفيش خطأ بيتظهر أبدًا) */
  const onCopy = (e: React.ClipboardEvent) => {
    try {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
      const range = sel.getRangeAt(0);
      const holder = document.createElement("div");
      // المربعات (الجداول والخلايا الملونة): التحديد اللي بيعدي بين خلايا
      // بيكسّر هيكل الجدول مع cloneContents وبيطلع نص متلزق — بنبني الجدول
      // بإيدنا بنفس الخلايا والستايل عشان المربعات ترجع مربعات بعد اللصق
      const tableFrag = buildTableCopyFragment(range);
      if (tableFrag) holder.appendChild(tableFrag);
      else holder.appendChild(range.cloneContents());
      if (!holder.innerHTML.trim()) return;
      // المعادلات جوه التحديد: بنرصّها سليمة من LaTeX بتاعها — حتى لو التحديد
      // ماخدهاش كاملة، وأكتر من معادلة وسط كلام كلها بتتنسخ وحد بعضها من غير تكسير
      let mathCount = 0;
      holder.querySelectorAll(".math-rendered").forEach((el) => {
        const tex = el.getAttribute("data-latex");
        if (!tex) return;
        const tmp = document.createElement("div");
        tmp.innerHTML = buildMathSpan(tex, el.classList.contains("math-block"));
        const nu = tmp.firstElementChild;
        if (nu) {
          el.replaceWith(nu);
          mathCount += 1;
        }
      });
      // أجزاء جداول يتيمة (تحديد عدي بحد الجدول: كلام وجدول مع بعض) —
      // بنلفّها في جدول سليم عشان ما تبوظش عند اللصق
      repairOrphanTablePartsInHolder(holder);
      // ✅ خط الأصل: لما تنسخ جزء من كلام له خط خاص، جزء النسخ بيطلع سادة
      // من غير الخط (ده كان سبب «الخط بيتغير بعد اللصق») — بنطبّق خط أول
      // العنصر المحدد المحسوب على جزء النسخ فبيفضل بنفس الخط بالظبط
      const startEl =
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as Element)
          : range.startContainer.parentElement;
      embedAncestorFontInFragment(holder, computedFontProps(startEl));
      const html = cleanCopiedHtml(holder.innerHTML);
      const plain =
        mathCount > 0 ? htmlToPlainText(holder.innerHTML) : sel.toString();
      e.clipboardData?.setData("text/html", html);
      e.clipboardData?.setData("text/plain", plain);
      e.preventDefault();
    } catch {
      /* أي مشكلة — النسخ الأصلي للمتصفح شغال عادي */
    }
  };

  const copyAll = async (contentEl?: HTMLElement | null) => {
    const content = contentEl ?? contentRef.current;
    if (!content) {
      toast.info("اختار مستند للنص التاني الأول من القايمة اللي فوق");
      return;
    }
    const hasContent =
      content.innerText.trim() !== "" || content.querySelectorAll("img").length > 0;
    if (!hasContent) {
      toast.info("المستند فاضي — مفيش حاجة تتنسخ");
      return;
    }
    // النص التاني بيتحفظ عنده لوحده — بنلمّع أي تعديل معلق قبل النسخ، والرئيسي بيتحفظ زي ما هو
    if (contentEl && contentEl !== contentRef.current) splitApiRef.current?.flush();
    else save();
    // نسخة نضيفة من المحتوى: من غير خصائص التحرير ولا البليسهولدر
    const clone = content.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll("[contenteditable], [data-ph], [data-orig-ff]")
      .forEach((n) => {
        (n as HTMLElement).removeAttribute("contenteditable");
        (n as HTMLElement).removeAttribute("data-ph");
        (n as HTMLElement).removeAttribute("data-orig-ff");
        (n as HTMLElement).classList.remove("is-empty");
      });
    clone.querySelectorAll(".pdf-annot").forEach((n) => {
      if ((n.textContent ?? "").trim() === "" && !n.querySelector("img")) {
        const nx = n.nextElementSibling;
        if (nx && nx.classList.contains("pdf-annot-x")) nx.remove();
        n.remove();
      }
    });
    clone.querySelectorAll(".pdf-annot-x").forEach((x) => x.remove());
    clone.querySelectorAll(".pdf-note").forEach((n) => {
      if ((n.textContent ?? "").trim() === "") n.remove();
    });
    const html = cleanCopiedHtml(clone.innerHTML);
    const plain = htmlToPlainText(html);
    // 3 طرق ورا بعض — أول طريقة تنجح تكفي، ومفيش حالة بتطلع فيها رسالة غلط
    const attempts: { name: string; run: () => Promise<boolean> }[] = [
      {
        // 1) الحافظة الحديثة — بتكتب HTML و Text مع بعض
        name: "clipboard",
        run: async () => {
          const w = window as unknown as {
            ClipboardItem?: new (i: Record<string, Blob>) => unknown;
          };
          if (
            typeof navigator === "undefined" ||
            !navigator.clipboard?.write ||
            typeof w.ClipboardItem !== "function"
          )
            return false;
          const CI = w.ClipboardItem!;
          await navigator.clipboard.write([
            new CI({
              "text/html": new Blob([html], { type: "text/html" }),
              "text/plain": new Blob([plain], { type: "text/plain" }),
            }) as ClipboardItem,
          ]);
          return true;
        },
      },
      {
        // 2) الطريق القديم — تحديد الكل ونسخ عادي، بيشتغل في كل المتصفحات
        name: "execCommand",
        run: async () => {
          const range = document.createRange();
          range.selectNodeContents(content);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
          const ok = document.execCommand("copy");
          sel?.removeAllRanges();
          content.focus();
          return ok;
        },
      },
      {
        // 3) آخر أمان — نص plain بس، لكنه بيوصل دايمًا
        name: "writeText",
        run: async () => {
          if (!navigator.clipboard?.writeText) return false;
          await navigator.clipboard.writeText(plain);
          return true;
        },
      },
    ];
    for (const at of attempts) {
      try {
        if (await at.run()) {
          toast.success(
            at.name === "writeText"
              ? "اتنسخ الكلام بس ✅ — المتصفح مانع نسخ الصور هنا"
              : "اتنسخ كل حاجة ✅ الكلام والصور والمعادلات — الصق في أي مكان"
          );
          return;
        }
      } catch {
        // الطريقة دي فشلت — نكمل لللي بعدها صامتين خالص.
        // ⚠️ ممنوع console.warn/error هنا: أي تنبيه في الكونسول بيولّع علامة
        // «مشكلة» الحمرا في واجهة التطوير قدام المستخدم وده اللي كان بيخوفه
        // رغم إن النسخ نفسه بيكمل بالطريقة الاحتياطية عادي.
      }
    }
    toast.error("معرفش أنسخ دلوقتي — حدد الكلام ودوس Ctrl+C");
  };

  /* ---------- مسح الكل: تأكيد داخل البرنامج مش نافزة المتصفح ---------- */
  const clearAll = (target: "main" | "split") => {
    // كل شريط بيمسح الملف اللي تحته بس — والتأكيد بيتفتكر بتاع أنهي ملف
    const isSplit = target === "split";
    const content = isSplit ? splitApiRef.current?.getContentEl() ?? null : contentRef.current;
    const activeTitle = isSplit ? splitApiRef.current?.getTitle() ?? "" : title;
    const hasContent =
      !!content &&
      (content.innerText.trim() !== "" || content.querySelectorAll("img").length > 0);
    if (!hasContent && !activeTitle.trim()) {
      toast.info("المستند فاضي — مفيش حاجة تتمسح");
      return;
    }
    setConfirmState({
      title: "مسح كل المحتوى؟",
      message:
        "هتمسح كل الكلام والصور والمعادلات. لو غلطت ترجع كل حاجة بزرار الرجوع.",
      confirmLabel: "مسح الكل",
      danger: true,
      action: () => {
        if (isSplit) {
          splitApiRef.current?.clearAll();
          toast.success("مسحت كل حاجة في النص التاني — لو غلطت ارجعها بزرار الرجوع");
          return;
        }
        const c = contentRef.current;
        if (!c) return;
        pushHistory();
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        c.innerHTML = "";
        setTitle("");
        titleRef.current = "";
        lastRangeRef.current = null;
        syncEmptyState();
        settleHistory();
        if (currentId) {
          saveDoc({ id: currentId, title: "", html: "", updatedAt: Date.now() });
        }
        dirtyRef.current = false;
        refreshBreaks();
        toast.success("مسحت كل حاجة — لو غلطت ارجعها بزرار الرجوع");
      },
    });
  };

  /* ---------- misc UI handlers ---------- */
  const onInput = () => {
    const content = contentRef.current;
    if (content) {
      content.querySelectorAll<HTMLElement>(".pdf-note").forEach((n) => {
        if ((n.innerText || "").trim() === "" && n.innerHTML !== "") n.innerHTML = "";
      });
      // بقايا أغلفة صور فاضية (لو صورة اتمسحت بالكيبورد) — بتنضف لوحدها
      cleanupImageShells(content);
    }
    // خطوة تاريخ واحدة لكل نبضة كتابة (بعد سكون قصير) — عشان الرجوع يشتغل مع الكتابة كمان
    // (بنستثني التغييرات البرمجية زي insertHTML عشان متعملش خطوة زايدة بعد الإدراج)
    if (!suppressHistRef.current) {
      if (histTimerRef.current) clearTimeout(histTimerRef.current);
      histTimerRef.current = setTimeout(() => {
        histTimerRef.current = null;
        pushHistory();
      }, 900);
    }
    syncEmptyState();
    markDirty();
  };

  /* ---------- button helpers ---------- */
  /* color = لون الأداة (كل أيقونة بلون مختلف — طلب المستخدم) — بيتسجل
   * في data-c وستايل الشريط في globals.css بيلوّن الأيقونة وتأثير الماوس */
  const fmtBtn = (
    icon: React.ComponentType<{ className?: string }> | null,
    label: string,
    onClick: () => void,
    text?: string,
    color?: string
  ) => {
    const Icon = icon;
    return (
      <button
        key={label}
        type="button"
        title={label}
        aria-label={label}
        className="tb-btn shrink-0"
        data-c={color || undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
      >
        {text ? (
          <span className="text-[13px] font-bold">{text}</span>
        ) : Icon ? (
          <Icon className="h-4 w-4" />
        ) : null}
      </button>
    );
  };

  /* ---------- الشريط الكامل بكل الأدوات — بيرندر مرة لكل ملف ----------
   * في وضع الانقسام بيظهر مرتين: مرة فوق الورقة الرئيسية ومرة فوق ورقة النص التاني،
   * وكل شريط بيشتغل على الملف اللي واقف فوقه على طول — مفيش «نص نشط» ولا لغبطة:
   * الشريط اللي تحت الورقة ده ده شريطها هي، بكل أداة من أدواته كاملة */
  const barFor = (target: "main" | "split") => {
    const isMain = target === "main";
    // في شريط النص التاني بنضيف وصف صغير لعناوين الزراير — عشان تعرف الأداة دي بتاع أنهي ملف
    const lbl = (s: string) => (isMain ? s : `${s} — النص التاني`);
    /* ✅ الشريط من غير أي سكرول خالص (طلب المستخدم): الأدوات متقسمة مجموعات
     * ناعمة (chips)، ولو الشاشة ضيقة المجموعة بتلف لسطر تاني كلها —
     * فكل الزراير باينة قدام المستخدم على طول مهما كان عرض الشاشة */
    const chip =
      "flex items-center gap-0.5 rounded-xl bg-zinc-50 px-1 py-0.5 ring-1 ring-zinc-200/60";
    return (
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-zinc-200/70 bg-white px-2 py-1.5 shadow-[0_6px_24px_rgba(91,33,182,0.09)] ring-1 ring-zinc-100">
        {/* التراجع والإعادة */}
        <div className={chip}>
          {fmtBtn(Undo2, lbl("رجوع خطوة (تراجع)"), isMain ? historyUndo : () => splitApiRef.current?.undo(), undefined, "sky")}
          {fmtBtn(Redo2, lbl("تقدم خطوة (إعادة)"), isMain ? historyRedo : () => splitApiRef.current?.redo(), undefined, "indigo")}
        </div>

        {/* أدوات سريعة: المعادلات والنسخ */}
        <div className={chip}>
          {fmtBtn(Sigma, lbl("تحويل المعادلات للشكل الطبيعي"), () => convertAllEquations(target), undefined, "amber")}
          {fmtBtn(Copy, lbl("نسخ كل حاجة — الكلام والمعادلات والصور"), () =>
            void copyAll(isMain ? contentRef.current : splitApiRef.current?.getContentEl() ?? null), undefined, "teal")}
        </div>

        {/* زرارَي الخط: المنسق بيحسّن الشكل، والأصلي بيرجّع خط الكلام الملصوق — لكل ملف في شريطه */}
        <div className={chip}>
          {fmtBtn(null, lbl("الخط المنسق — بيخلي شكل الخط أحسن: عناوين واضحة ونص مرتب شيك"), () => improveFontAction(target), "الخط المنسق", "fuchsia")}
          {fmtBtn(null, lbl("الخط الأصلي — بيرجّع الخط الأصلي بتاع الكلام اللي لصقته"), () => restoreOriginalFontAction(target), "الخط الأصلي", "rose")}
        </div>

        {/* الشكل والعرض: لون النص أيقونة بس من غير كلام عشان توفير مساحة (طلب المستخدم)،
            والقايمة بتفتح تحت الزرار والتلوين بيتوجه للملف اللي تحته — ومعاها وضع الانقسام */}
        <div className={chip}>
          <button
            type="button"
            title={lbl("لون النص — حدد كلام واختار أي لون")}
            aria-label={lbl("لون النص")}
            className={`text-color-btn tb-btn shrink-0 ${colorOpen && colorSource === target ? "active" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              setActivePaneSafe(target);
              openColorFor(target, e.currentTarget);
            }}
          >
            <span className="flex h-4.5 w-4.5 items-center justify-center rounded-md bg-gradient-to-tr from-red-500 via-amber-400 to-emerald-500 shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-white/90" />
            </span>
          </button>
          {isMain && (
            <button
              type="button"
              title="وضع الانقسام — كل ملف معاه شريطه الكامل"
              aria-label="وضع الانقسام"
              aria-pressed={splitOpen}
              data-c="cyan"
              className={`tb-btn shrink-0 ${splitOpen ? "active" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleSplit}
            >
              <Columns2 className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* الملف: رفع PDF + مسح المحتوى — بيشغلوا الملف اللي الشريط ده واقف فوقه */}
        <div className={chip}>
          <button
            type="button"
            title={lbl("رفع ملف PDF — كل صفحة صورة وتحتها فراغ للكتابة")}
            aria-label={lbl("رفع ملف PDF")}
            onClick={() => {
              uploadTargetRef.current = target;
              pdfInputRef.current?.click();
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white shadow-sm shadow-violet-600/25 transition hover:bg-violet-500"
          >
            <FileUp className="h-4 w-4" />
          </button>
          {fmtBtn(Eraser, lbl("مسح كل المحتوى"), () => clearAll(target), undefined, "red")}
        </div>

        {/* الإخراج: معاينة + تنزيل PDF + التنزيل المتواصل */}
        <div className={chip}>
          {fmtBtn(Eye, lbl("معاينة شكل PDF النهائي"), () => {
            setActivePaneSafe(target);
            void openPreview();
          }, undefined, "emerald")}
          <button
            type="button"
            title="تنزيل PDF على جهازك — للملف اللي الشريط ده واقف فوقه"
            aria-label={lbl("تنزيل PDF")}
            disabled={downloading}
            onClick={() => {
              setActivePaneSafe(target);
              void handleDownload();
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white shadow-sm transition hover:bg-zinc-700 disabled:opacity-50"
          >
            {downloading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
          </button>
          {/* التنزيل المتواصل — ملف واحد طويل من غير أي فواصل ولا أرقام صفحات */}
          <button
            type="button"
            title="نزّل متواصل — ملف PDF واحد طويل من غير أي فواصل ولا أرقام صفحات، كل المحتوى ورا بعض"
            aria-label={lbl("نزّل متواصل بدون فواصل")}
            disabled={downloadingCont || downloading}
            onClick={() => {
              setActivePaneSafe(target);
              void handleDownloadContinuous();
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700 shadow-sm transition hover:bg-violet-200 disabled:opacity-50"
          >
            {downloadingCont ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowDownToLine className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* مربع عداد الصور: الملصوقة بنفسك — بتاع المستند الرئيسي بس */}
        {isMain && (
          <>
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1.5 text-[11.5px] font-extrabold text-zinc-600"
              title="عدد الصور اللي لصقتها بنفسك في المستند — وعدد صور صفحات ملف PDF اللي رفعتها"
            >
              <Images className="h-3.5 w-3.5 text-violet-600" aria-hidden />
              <span>ملصوقة</span>
              <span className="min-w-[18px] rounded-full bg-violet-100 px-1.5 text-center leading-4 text-violet-700">
                {imgCounts.pasted}
              </span>
              <span className="h-3 w-px bg-zinc-200" aria-hidden />
              <span>PDF</span>
              <span className="min-w-[18px] rounded-full bg-violet-100 px-1.5 text-center leading-4 text-violet-700">
                {imgCounts.fromPdf}
              </span>
            </span>
            <span className="mx-1.5 h-6 w-px shrink-0 bg-zinc-200" />
          </>
        )}

        {/* ✅ عدّاد «صفحة X من Y» اتشال نهائيًا من الشريط — المستخدم طلب شيل
         * الشريط اللي فيه أرقام الصفحات. العدّ الداخلي (setCurrentPage /
         * setSplitStats) شغال زي ما هو تحت الكوتش عشان منطق الفواصل في وضع
         * الانقسام يفضل سليم، بس مفيش أي رقم صفحة ظاهر للمستخدم */}

        {/* ملء الشاشة — بيوسّع الصفحة كلها على الشاشة، وزرار يرجّعها */}
        <button
          type="button"
          title={isFullscreen ? "الخروج من ملء الشاشة" : "ملء الشاشة — الصفحة كلها من غير حواف"}
          aria-label={isFullscreen ? "الخروج من ملء الشاشة" : "ملء الشاشة"}
          onClick={toggleFullscreen}
          className="tb-btn shrink-0"
        >
          {isFullscreen ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>

        {/* زرار خفي الشريط — بيخفي شريطَي الملفين مع بعض، ويرجعهم بزرار إظهار الشريط */}
        <button
          type="button"
          title="خفي الشريط — مساحة كتابة أكبر، وترجعه بزرار إظهار الشريط"
          aria-label="خفي شريط الأدوات"
          disabled={downloading}
          onClick={() => setBarHidden(true)}
          className="tb-btn shrink-0"
        >
          <PanelTopClose className="h-4 w-4" />
        </button>
      </div>
    );
  };

  return (
    <div
      className="flex h-[100dvh] flex-col overflow-hidden bg-white text-zinc-900"
      style={{
        // لما قايمة المستندات تكون مفتوحة — الصفحة كلها بتراجع شوية
        // عشان الورقة والشريط ما يفضلوش مغطيين بالقايمة (مفيش كلام وراها أبدًا)
        paddingInlineStart: sidebarOpen ? 264 : 0,
        transition: "padding 0.28s ease",
      }}
    >
      {/* قايمة المستندات — سهم صغير بيظهرها ويخفيها في أي وقت */}
      <DocsSidebar
        docs={docsList}
        currentId={currentId}
        open={sidebarOpen}
        onToggle={() => setSidebarOpen((v) => !v)}
        onSelect={(id) => {
          openDocById(id);
          // على الشاشات الصغيرة القايمة بتقفل لوحدها بعد الاختيار عشان المحتوى يبان
          if (typeof window !== "undefined" && window.innerWidth < 900) {
            setSidebarOpen(false);
          }
        }}
        onNew={() => {
          newDocAction();
          if (typeof window !== "undefined" && window.innerWidth < 900) {
            setSidebarOpen(false);
          }
        }}
        onRename={renameDocAction}
        onDelete={deleteDocAction}
        trash={trashList}
        onRestoreDoc={restoreDocAction}
        onDeleteForever={deleteDocForeverAction}
      />
      {/* زرار إظهار الشريط — صغير وشيك، بيظهر بس لما الشريط يكون مخفي */}
      {barHidden && (
        <button
          type="button"
          title="إظهار شريط الأدوات"
          aria-label="إظهار شريط الأدوات"
          onClick={() => setBarHidden(false)}
          style={{ top: splitOpen ? 52 : undefined }}
          className="fixed left-2.5 top-2.5 z-50 inline-flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 bg-white/95 text-zinc-600 shadow-md shadow-zinc-900/10 backdrop-blur transition hover:scale-[1.08] hover:text-zinc-900"
        >
          <PanelTopOpen className="h-3.5 w-3.5 text-violet-600" />
        </button>
      )}
      {/* ============ الشريط الكبير — فوق الورقة الرئيسية، وبيختفي لما الانقسام يفتح
           عشان كل ملف ياخد شريطه الكامل الخاص بيه فوق ورقته ============ */}
      {!splitOpen && (
        <header className="z-30 shrink-0 px-2 sm:px-4">
          <div
            className="mx-auto max-w-[1500px] overflow-hidden transition-all duration-300 ease-out"
            style={{ maxHeight: barHidden ? 0 : 260, opacity: barHidden ? 0 : 1 }}
          >
            <div className="mt-2 sm:mt-3">{barFor("main")}</div>
          </div>
        </header>
      )}

      {/* ============ منطقة التحرير — وفي وضع الانقسام جنبها مستند تاني مستقل ============ */}
      <div
        ref={splitWrapRef}
        className="split-wrap min-h-0 flex-1"
        style={
          {
            "--split-main-w": `${(splitRatio * 100).toFixed(2)}%`,
            "--split-main-h": "50%",
          } as React.CSSProperties
        }
      >
        <div
          className={
            splitOpen
              ? "split-main flex min-h-0 min-w-0 flex-col"
              : "flex min-h-0 min-w-0 flex-1 flex-col"
          }
        >
        {/* رأس الملف الرئيسي في وضع الانقسام — مربع اختيار المستند لوحده في سطر خاص
            زي رأس الملف التاني بالظبط، مش جوه الشريط — وأي مستند ينفع يتنقل هنا */}
        {splitOpen && (
          <div className="flex shrink-0 items-center gap-1.5 border-b border-zinc-200/70 bg-white px-2 py-1.5">
            <FileText className="h-4 w-4 shrink-0 text-violet-600" aria-hidden />
            <select
              value={currentId}
              onChange={(e) => openDocById(e.target.value)}
              aria-label="اختار المستند اللي يفتح في الورقة الرئيسية"
              title="اختار المستند اللي يفتح في الورقة الرئيسية — لو اخترت اللي في النص التاني هيتبدل مكانهم"
              className="h-8 min-w-0 max-w-[55%] shrink cursor-pointer rounded-lg border border-zinc-200 bg-white px-2 text-[12px] font-extrabold text-zinc-700 outline-none transition hover:border-violet-300 focus:border-violet-400"
            >
              <option value="" disabled>
                اختار مستند...
              </option>
              {docsList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title?.trim() ? d.title : "بدون عنوان"}
                </option>
              ))}
            </select>
          </div>
        )}
        {/* شريط الملف الرئيسي في وضع الانقسام — الشريط الكامل فوق ورقته بالظبط */}
        {splitOpen && (
          <div
            className="shrink-0 overflow-hidden transition-all duration-300 ease-out"
            style={{ maxHeight: barHidden ? 0 : 130, opacity: barHidden ? 0 : 1 }}
          >
            <div className="px-2 pt-2 sm:px-3">{barFor("main")}</div>
          </div>
        )}
      <main
        ref={scrollAreaRef}
        className="nice-scroll relative flex-1 overflow-y-auto overflow-x-hidden"
      >
        <div
          style={{ height: (paperH + 64) * scale }}
          className="flex w-full justify-center"
        >
          <div
            ref={transformRef}
            style={{
              transform: `scale(${scale})`,
              transformOrigin: "top center",
              width: paperW,
              flexShrink: 0,
            }}
            className="pt-6 pb-10"
          >
            <div
              ref={paperRef}
              className="paper"
              style={{
                width: paperW,
                minHeight: pageH,
              }}
            >
              {/* مربع العنوان + التاريخ + الوقت — صغير وشيك وجزء من أول صفحة في الـ PDF */}
              <div className="doc-header">
                <div className="dh-box">
                  <input
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      markDirty();
                    }}
                    onFocus={() => setActivePaneSafe("main")}
                    placeholder="العنوان (اختياري)"
                    aria-label="عنوان المستند"
                    spellCheck={false}
                    className="dh-title"
                  />
                  <span className="dh-dot" aria-hidden />
                  <span className="dh-date">
                    {now ? `${formatDayName(now)}، ${formatFullDate(now)}` : "..."}
                  </span>
                  <span className="dh-dot" aria-hidden />
                  <span className="dh-time">{now ? formatClock(now) : "--:--"}</span>
                </div>
              </div>

              {/* محتوى المستند — من غير نص شفاف وهمي: المستخدم طلب شيل الكلام الرمادي الشفاف
                  اللي كان بيظهر لما يكون المحرر فاضي — دلوقتي الورقة بتفضل نضيفة تمامًا */}
              <div
                ref={contentRef}
                className="doc-content"
                contentEditable
                suppressContentEditableWarning
                spellCheck={false}
                role="textbox"
                aria-multiline="true"
                aria-label="محتوى المستند — اكتب هنا"
                onInput={onInput}
                onPaste={onPaste}
                onCopy={onCopy}
                onDrop={onDrop}
                onPointerDown={onContentMouseDown}
                onDragOver={(e) => e.preventDefault()}
                onFocus={() => {
                  // الورقة دي بقت هي النشطة — كل أدوات الشريط بتوجه لها
                  setActivePaneSafe("main");
                  const sel = window.getSelection();
                  if (sel && sel.rangeCount > 0 && sel.anchorNode && contentRef.current?.contains(sel.anchorNode)) {
                    lastRangeRef.current = sel.getRangeAt(0).cloneRange();
                  }
                }}
              />

              {/* الشريط اللي فيه أرقام الصفحات (صفحة 2، صفحة 3...) والخطوط المنقطة
                  اتشالت خالص من الورقة — المستخدم طلب شيلها نهائيًا. تقسيم الصفحات
                  لسه شغال زي ما هو في الملف النهائي بس من غير أي شريط ظاهر */}

              {/* زرار مسح الصورة — بيظهر على الصورة اللي الماوس واقف عليها */}
              {imgDel && (
                <button
                  type="button"
                  title="مسح الصورة دي"
                  aria-label="مسح الصورة"
                  className="img-del-btn"
                  style={{ top: imgDel.y, left: imgDel.x }}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => {
                    if (imgDelHideRef.current) {
                      clearTimeout(imgDelHideRef.current);
                      imgDelHideRef.current = null;
                    }
                  }}
                  onMouseLeave={scheduleHideImgDel}
                  onClick={requestDeleteImageAtBtn}
                >
                  <X className="h-3.5 w-3.5" strokeWidth={3} />
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
        </div>

        {splitOpen && (
          <div
            className={`split-divider ${splitDragging ? "dragging" : ""}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="فاصل الانقسام — اسحبه لتغيير عرض النصين"
            title="اسحب الفاصل ده تغيّر عرض النصين زي ما تحب"
            onPointerDown={startSplitDrag}
          />
        )}
        {splitOpen && (
          <SplitPane
            ref={splitApiRef}
            docs={docsList}
            mainId={currentId}
            docId={splitDocId}
            onPick={(id) => {
              // أي تبويب ينفع يتنقل للانقسام من غير لغبطة: لو اختار الملف اللي واقف
              // في النص الأول — الاتنين بيتبادلوا أماكنهم فورًا في نفس اللحظة
              if (id === currentId) {
                if (splitDocId) {
                  openDocById(splitDocId);
                } else {
                  toast.info(
                    "ده الملف اللي مفتوح في الورقة الرئيسية — افتح أي ملف تاني هنا وهو هييجي جنبك"
                  );
                }
                return;
              }
              setSplitDocId(id || null);
            }}
            onClose={toggleSplit}
            onNew={newDocInSplit}
            onSaved={syncSplitDocMeta}
            onFocusPane={() => setActivePaneSafe("split")}
            onEdited={scheduleSplitStats}
            bar={
              /* شريط النص التاني الكامل — نفس أدوات الشريط الرئيسي بالظبط،
               * بس بيشتغل على الملف اللي في النص التاني بس */
              <div
                className="shrink-0 overflow-hidden transition-all duration-300 ease-out"
                style={{ maxHeight: barHidden ? 0 : 130, opacity: barHidden ? 0 : 1 }}
              >
                <div className="px-2 pt-2 sm:px-3">{barFor("split")}</div>
              </div>
            }
          />
        )}
      </div>

      {/* إطار تحديد الصورة + مقابض تغيير المقاس بالماوس + زرار مسحها —
       * بإحداثيات الشاشة الحقيقية فبتفضل ملتصقة بأركان الصورة في أي تقريب */}
      {imgSel && (
        <>
          <div
            className="img-sel-frame"
            style={{ top: imgSel.y, left: imgSel.x, width: imgSel.w, height: imgSel.h }}
            aria-hidden
          />
          {(["tl", "tr", "bl", "br"] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-label="تغيير مقاس الصورة"
              title="اسحب لتكبير أو تصغير الصورة"
              className={`img-handle img-handle-${c}`}
              style={{
                top: c.startsWith("t") ? imgSel.y - 8 : imgSel.y + imgSel.h - 8,
                left: c.includes("l") ? imgSel.x - 8 : imgSel.x + imgSel.w - 8,
              }}
              onPointerDown={(e) => startImageResize(e, c)}
            />
          ))}
          <button
            type="button"
            aria-label="مسح الصورة"
            title="مسح الصورة"
            className="img-sel-del"
            style={{
              top: Math.max(6, imgSel.y - 14),
              left: Math.max(6, imgSel.x + imgSel.w - 15),
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={requestDeleteSelectedImage}
          >
            <X className="h-3.5 w-3.5" strokeWidth={3} />
          </button>
          {/* شريط أدوات الصورة العائم — فوق الصورة، ولو مفيش مساحة فوق أو الصورة
              أطول من الشاشة بينزل تحت الصورة، ولو ده بره الشاشة برضه بيتثبت
              جوه الشاشة عند أول الصورة اللي باينة — عشان يفضل ظاهر دايمًا */}
          <div
            className="img-sel-tools"
            dir="rtl"
            style={{
              top: (() => {
                const vh = typeof window !== "undefined" ? window.innerHeight : 800;
                const APP_BAR = 68;
                const above = imgSel.y - 56;
                const below = imgSel.y + imgSel.h + 10;
                // فوق لو فيه مساحة جوه الشاشة، بعدها تحت لو مكانه جوه الشاشة،
                // وإلا نتثبيت عند أول الشاشة — الشريط ممنوع يطلع بره الشاشة أبدًا
                if (above >= APP_BAR + 4 && above <= vh - 56) return above;
                if (below >= APP_BAR && below <= vh - 56) return below;
                return APP_BAR + 4;
              })(),
              left: Math.min(
                (typeof window !== "undefined" ? window.innerWidth : 1200) - 190,
                Math.max(190, imgSel.x + imgSel.w / 2)
              ),
              transform: "translateX(-50%)",
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="حط الصورة على اليمين"
              title="حط الصورة على اليمين"
              className={`img-tool-btn${imgAlign === "right" ? " active" : ""}`}
              onClick={() => alignSelectedImage("right")}
            >
              <AlignRight className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              aria-label="حط الصورة في الوسط"
              title="حط الصورة في الوسط"
              className={`img-tool-btn${imgAlign === "center" ? " active" : ""}`}
              onClick={() => alignSelectedImage("center")}
            >
              <AlignCenter className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              aria-label="حط الصورة على الشمال"
              title="حط الصورة على الشمال"
              className={`img-tool-btn${imgAlign === "left" ? " active" : ""}`}
              onClick={() => alignSelectedImage("left")}
            >
              <AlignLeft className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <span className="img-tool-sep" />
            <button
              type="button"
              aria-label="حرّك الصورة يمين شويه"
              title="حرّكها يمين شويه"
              className="img-tool-btn"
              onClick={() => nudgeSelectedImage(1)}
            >
              <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              aria-label="حرّك الصورة شمال شويه"
              title="حرّكها شمال شويه"
              className="img-tool-btn"
              onClick={() => nudgeSelectedImage(-1)}
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <span className="img-tool-sep" />
            <button
              type="button"
              aria-label="كبّر الصورة"
              title="كبّر الصورة (15%)"
              className="img-tool-btn"
              onClick={() => zoomSelectedImage(1)}
            >
              <ZoomIn className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              aria-label="رجّع الصورة لحجمها الأصلي"
              title="دوس عليها ترجّع الصورة لحجمها الأصلي (100%)"
              className="img-tool-pct"
              onClick={() => zoomSelectedImage(0)}
            >
              {imgZoomPct}%
            </button>
            <button
              type="button"
              aria-label="صغّر الصورة"
              title="صغّر الصورة (15%)"
              className="img-tool-btn"
              onClick={() => zoomSelectedImage(-1)}
            >
              <ZoomOut className="h-4 w-4" strokeWidth={2.5} />
            </button>
          </div>
          {/* شارة الأبعاد اللي بتظهر وأنت بتسحب مقبض تغيير الحجم —
              تحت الصورة ولو الصورة أطول من الشاشة بتتثبت جوه الشاشة */}
          {imgSizeTip && (
            <div
              className="img-size-tip"
              style={{
                top: (() => {
                  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
                  return Math.min(imgSel.y + imgSel.h + 10, vh - 44);
                })(),
                left: Math.min(
                  (typeof window !== "undefined" ? window.innerWidth : 1200) - 70,
                  Math.max(70, imgSel.x + imgSel.w / 2)
                ),
                transform: "translateX(-50%)",
              }}
            >
              {imgSizeTip}
            </div>
          )}
        </>
      )}

      {/* hidden inputs */}
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void onPdfFile(f);
        }}
      />

      {/* modals */}
      <PreviewModal
        open={previewOpen}
        loading={previewLoading}
        pages={previewPages}
        downloading={downloading}
        imgCounts={imgCounts}
        onClose={() => setPreviewOpen(false)}
        onEdit={() => {
          setPreviewOpen(false);
          setTimeout(() => contentRef.current?.focus(), 120);
        }}
        onDownload={() => void handleDownload()}
        onAdjust={handleAdjust}
      />
      <PdfUploadDialog
        key={`${upload.fileName}-${upload.pageCount}`}
        open={upload.open}
        loading={upload.loading}
        fileName={upload.fileName}
        pageCount={upload.pageCount}
        needPassword={upload.needPassword}
        wrongPassword={upload.wrongPassword}
        progress={{ done: upload.progressDone, total: upload.progressTotal }}
        onUnlock={unlockPdfWithPassword}
        onInsert={() => void insertPdfPages()}
        onDownloadImages={handleDownloadPageImages}
        onDownloadPdf={handleDownloadPagesPdf}
        onClose={() => {
          pendingPdfRef.current = null;
          setUpload(UPLOAD_IDLE);
        }}
      />
      <ImageLayoutDialog
        open={imgLayout.open}
        count={imgLayout.urls.length}
        onChoose={(mode) => insertImagesWithLayout(imgLayout.urls, mode)}
        onClose={() => setImgLayout({ open: false, urls: [] })}
      />
      <ConfirmDialog
        open={!!confirmState}
        title={confirmState?.title ?? ""}
        message={confirmState?.message ?? ""}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        onConfirm={() => {
          const action = confirmState?.action;
          setConfirmState(null);
          action?.();
        }}
        onClose={() => setConfirmState(null)}
      />

      {/* قايمة ألوان النص — بتفتح تحت زرار اللون في الشريط */}
      {colorOpen && (
        <div
          id="text-color-panel"
          className="fixed z-[125] w-64 rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xl shadow-zinc-900/15"
          style={{ top: colorPos.top, right: colorPos.right }}
          role="menu"
          aria-label="ألوان النص"
        >
          <p className="mb-2 px-1 text-[11.5px] font-black text-zinc-400">
            اختار لون للكلام المحدد
          </p>
          <div className="grid grid-cols-7 gap-1.5">
            {TEXT_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                aria-label={c.name}
                onClick={() => applyTextColor(c.hex)}
                className="h-7 w-7 rounded-full border border-zinc-200 shadow-sm transition hover:scale-110 hover:shadow-md"
                style={{ background: c.hex }}
              />
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-zinc-100 pt-2.5">
            <label className="flex cursor-pointer items-center gap-2 text-[12px] font-extrabold text-zinc-600">
              <input
                type="color"
                aria-label="لون من عندك"
                className="h-7 w-9 cursor-pointer rounded-md border border-zinc-200 bg-white p-0.5"
                onChange={(e) => applyTextColor(e.target.value)}
              />
              لون من عندك
            </label>
            <button
              type="button"
              onClick={() => applyTextColor("#1a1a1a")}
              className="rounded-full border border-zinc-200 px-2.5 py-1 text-[11.5px] font-extrabold text-zinc-500 transition hover:bg-zinc-50"
            >
              شيل اللون
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
