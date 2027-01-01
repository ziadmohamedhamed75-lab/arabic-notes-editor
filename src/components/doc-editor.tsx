"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Eraser,
  Sigma,
  Undo2,
  Redo2,
  Copy,
  Radio as RadioIcon,
  Eye,
  EyeOff,
  Download,
  FileUp,
  FileText,
  Images,
  Loader2,
  Presentation,
  RefreshCw,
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
  Sparkles,
  QrCode,
  Mic,
  Signature,
  ChevronLeft,
  ChevronRight,
  AudioLines,
  PenLine,
  FileCode2,
  Lock,
  Highlighter,
  Share2,
  ChevronsLeft,
  Video as VideoIcon,
  Users as UsersIcon,
  MessageCircle,
  MonitorUp,
  Hand,
  BarChart3,
  Crosshair,
  Wand2,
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
  ensureKatex,
  preloadKatex,
  upgradePendingMath,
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
  normalizeLegacyFloatMargins,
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
  applyAutoDir,
  resetDirsForParagraphSplit,
  applyFontSizeInContent,
  applyFontSizeToAllContent,
  isExportSignatureEnabled,
  setExportSignatureEnabled,
} from "@/lib/doc-utils";
import {
  buildPdfPages,
  exportPagesToPdf,
  exportContinuousPdf,
  auditPages,
  type BuiltPages,
} from "@/lib/paginate";
import { detectConvKind } from "@/lib/convert-core";
import {
  LiveRoomEngine,
  isValidRoomCode,
  isReservedName,
  normalizeRoomCode,
  fmtLiveDur,
  DEFAULT_LIVE_CFG,
  type LiveMember,
  type LivePermKind,
  type LivePerms,
  type LiveRequest,
  type LiveRoomMode,
  type LiveCfg,
  type LiveChatMsg,
  type LiveDmMsg,
  type LiveJoinReq,
  type LivePoll,
} from "@/lib/live-room";
import LiveRoomModal, { type LiveRoomInfo } from "./live-room-modal";
import LiveVideoGrid, { type LiveStreamItem } from "./live-video-grid";
import LiveDmPopup from "./live-dm-popup";
import PwaInstallBanner from "./pwa-install-banner";

/* أسماء الصلاحيات للرسايل — عربية واضحة (طلب المستخدم) */
const LIVE_KIND_LABEL: Record<LivePermKind, string> = {
  write: "الكتابة",
  mic: "المايك",
  cam: "الكاميرا",
};
import PreviewModal from "./preview-modal";
import PdfUploadDialog from "./pdf-upload-dialog";
import ConvertFileDialog from "./convert-dialog";
import ConfirmDialog from "./confirm-dialog";
import ImageLayoutDialog from "./image-layout-dialog";
import DocsSidebar from "./docs-sidebar";

/* ---------- أنواع Web Speech API الخفيفة (الكتابة بالصوت — طلب المستخدم) ----------
 * مش موجودة في lib.dom القياسية فبنعرّفها محليًا من غير أي مكتبة:
 * كروم وإيدج وسفاري الحديث بيدعموا الميزة، والمتصفحات التانية بياخدوا
 * رسالة ودودة إن الميزة مش متاحة (من غير أي كسر في البرنامج) */
interface SpeechResultItem {
  isFinal: boolean;
  length: number;
  0: { transcript: string };
}
interface SpeechEventLike {
  resultIndex: number;
  results: { length: number; [i: number]: SpeechResultItem };
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const getSpeechRecognitionCtor = (): SpeechRecognitionCtor | null => {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
import SplitPane, { type SplitPaneHandle } from "./split-pane";

/* ألوان جاهزة شيك للنص — قايمة كبيرة مترتبة (صفي، دافي، أخضر، أزرق، وردي) + لون من عندك */
const TEXT_COLORS: { hex: string; name: string }[] = [
  { hex: "#1a1a1a", name: "أسود (اللون العادي)" },
  { hex: "#374151", name: "رمادي غامق" },
  { hex: "#6b7280", name: "رمادي" },
  { hex: "#d1d5db", name: "فضي فاتح" },
  { hex: "#ffffff", name: "أبيض" },
  { hex: "#78350f", name: "بني غامق" },
  { hex: "#b45309", name: "جوزي" },
  { hex: "#dc2626", name: "أحمر" },
  { hex: "#991b1b", name: "عنابي غامق" },
  { hex: "#ea580c", name: "برتقاني" },
  { hex: "#fb923c", name: "برتقالي فاتح" },
  { hex: "#f59e0b", name: "كهرماني" },
  { hex: "#fbbf24", name: "أصفر ذهبي" },
  { hex: "#fef08a", name: "أصفر فاتح" },
  { hex: "#166534", name: "أخضر غامق" },
  { hex: "#16a34a", name: "أخضر" },
  { hex: "#65a30d", name: "زيتوني" },
  { hex: "#a3e635", name: "ليموني" },
  { hex: "#4ade80", name: "أخضر فاتح" },
  { hex: "#0c4a6e", name: "أزرق بحري غامق" },
  { hex: "#1d4ed8", name: "أزرق" },
  { hex: "#0284c7", name: "سماوي" },
  { hex: "#38bdf8", name: "أزرق فاتح" },
  { hex: "#7c3aed", name: "بنفسجي" },
  { hex: "#a78bfa", name: "ليلكي" },
  { hex: "#c026d3", name: "فوشيا" },
  { hex: "#db2777", name: "بينك" },
  { hex: "#f472b6", name: "بينك فاتح" },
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
/* خيار «إظهار/إخفاء مربع العنوان والتاريخ» — محفوظ في localStorage (طلب المستخدم):
 * المربع مخفي تلقائيًا من أول مرة، و«1» = المستخدم طلبه ظاهر بنفسه،
 * و«0» أو مفيش قيمة = مخفي من المحرر ومن الملف مع بعض */
const HEADER_PREF_KEY = "ar-doc-header-hidden";
const UNDO_TOAST_ID = "hist-undo";
const REDO_TOAST_ID = "hist-redo";

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  action: () => void;
}

/* ساعة وتاريخ مربع العنوان — كومبوننت صغير معزول بيتحدث لوحده كل 5 ثواني:
 * التحديث كان بيعيد رسم المحرر كله كل شوية وده كان سبب «البرنامج بيرعش» على التلفون
 * وأول رسمة بتكون بنص محايد («...») عشان الـ hydration ما يتعارضش مع توقيت السيرفر */
const HeaderClock = memo(function HeaderClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <span className="dh-dot" aria-hidden />
      <span className="dh-date">
        {now ? `${formatDayName(now)}، ${formatFullDate(now)}` : "..."}
      </span>
      <span className="dh-dot" aria-hidden />
      <span className="dh-time">{now ? formatClock(now) : "--:--"}</span>
    </>
  );
});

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
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPages, setPreviewPages] = useState<HTMLElement[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  /* التنزيل المتواصل — ملف واحد من غير فواصل (زرار لوحده) */
  const [downloadingCont, setDownloadingCont] = useState(false);
  /* تنزيل ملف Word (.docx) — نص وصور قابلين للتعديل في برنامج الوورد */
  const [downloadingWord, setDownloadingWord] = useState(false);
  /* تنزيل ملف PowerPoint (.pptx) — شرائح نص وصور قابلين للتعديل */
  const [downloadingPptx, setDownloadingPptx] = useState(false);
  /* تنزيل صفحة الويب التفاعلية (.html) — طلب المستخدم */
  const [downloadingHtml, setDownloadingHtml] = useState(false);
  /* حوار تحويل الملفات — ارفع أي ملف وحوّله لأي صيغة */
  const [convOpen, setConvOpen] = useState(false);
  /* ---------- الغرفة المشتركة المباشرة (Live Room) — طلب المستخدم ----------
   * بث لايف من جهاز لجهاز بـ PeerJS (CDN مجاني) — بيشتغل على المستند الرئيسي */
  const [liveOpen, setLiveOpen] = useState(false);
  const [liveInfo, setLiveInfo] = useState<LiveRoomInfo>({ status: "idle" });
  const [liveRequests, setLiveRequests] = useState<LiveRequest[]>([]);
  const [liveStreams, setLiveStreams] = useState<LiveStreamItem[]>([]);
  const [liveLocalStream, setLiveLocalStream] = useState<MediaStream | null>(null);
  const liveEngineRef = useRef<LiveRoomEngine | null>(null);
  /* قفل ضغط زرار المايك/الكاميرا — عشان مفيش تعليق ولا طلبات مزدوجة (طلب المستخدم) */
  const liveMediaBusyRef = useRef(false);
  const liveSendTimerRef = useRef(0);
  const liveLastEditAtRef = useRef(0);
  const liveLastSentRef = useRef("");
  const liveAutoJoinCodeRef = useRef("");
  /* غرفة الانتظار — طلبات دخول مستنية موافقة المشرف (طلب المستخدم) */
  const [liveJoinReqs, setLiveJoinReqs] = useState<LiveJoinReq[]>([]);
  /* شات الغرفة العام (طلب المستخدم) */
  const [liveChat, setLiveChat] = useState<LiveChatMsg[]>([]);
  /* الرسائل الخاصة DM — رسايل + غير مقروء + مع مين مفتوح (طلب المستخدم) */
  const [liveDmMsgs, setLiveDmMsgs] = useState<Record<string, LiveDmMsg[]>>({});
  const [liveDmUnread, setLiveDmUnread] = useState<Record<string, number>>({});
  const [liveDmWith, setLiveDmWith] = useState<{ id: string; name: string } | null>(null);
  const liveDmWithRef = useRef<{ id: string; name: string } | null>(null);
  /* التصويت السريع Quick Poll — بطاقة لايف للضيف ونتايج للمشرف (طلب المستخدم) */
  const [livePoll, setLivePoll] = useState<LivePoll | null>(null);
  /* رفع إيد ✋ — حالة زرار الضيف (طلب المستخدم) */
  const [liveHandUp, setLiveHandUp] = useState(false);
  /* مزامنة التمرير — مؤخر إرسال نسبة السكرول للمشرف (طلب المستخدم) */
  const liveScrollTimerRef = useRef(0);
  /* مشاركة الشاشة — ستريم الضيوف + حالة المشرف (طلب المستخدم) */
  const [liveScreenStream, setLiveScreenStream] = useState<MediaStream | null>(null);
  const [liveScreenActive, setLiveScreenActive] = useState(false);
  const [liveScreenMin, setLiveScreenMin] = useState(false);
  const screenVideoRef = useRef<HTMLVideoElement>(null);
  const [screenSupported, setScreenSupported] = useState(false);
  /* عداد مدة البث — يتزامن مع المشرف (طلب المستخدم) */
  const [liveElapsed, setLiveElapsed] = useState(0);
  /* مؤشر الليزر — المشرف بيشاور والكل شايف النقطة حمراء متوهجة (طلب المستخدم) */
  const [liveLaserOn, setLiveLaserOn] = useState(false);
  const [liveLaser, setLiveLaser] = useState<{ x: number; y: number; on: boolean } | null>(null);
  /* انتهى البث — نافذة سؤال الضيف يحفظ نسخة من المستند؟ (طلب المستخدم) */
  const [liveEndedAsk, setLiveEndedAsk] = useState<{ title: string; html: string; elapsed: number } | null>(null);
  /* QR تثبيت التطبيق — زرار في القائمة الرئيسية (طلب المستخدم) */
  const [installQrOpen, setInstallQrOpen] = useState(false);
  const [installQrUrl, setInstallQrUrl] = useState("");
  /* ---------- زرار QR Code — رفع سحابي ورابط قصير وكود واحد بس ---------- */
  const [qrOpen, setQrOpen] = useState(false);
  const [qrBusy, setQrBusy] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrHadImages, setQrHadImages] = useState(false);
  const [qrPacked, setQrPacked] = useState(false);
  const [qrTooBig, setQrTooBig] = useState(false);
  /* ---------- حماية صفحة الويب بكلمة سر (اختيارية قبل التحميل) ---------- */
  const [htmlPwOpen, setHtmlPwOpen] = useState(false);
  const [htmlPw, setHtmlPw] = useState("");
  /* ---------- تثبيت التطبيق (PWA) ---------- */
  const [installEvt, setInstallEvt] = useState<{ prompt: () => void } | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  /* ---------- الكتابة بالصوت + التسجيل الصوتي (طلب المستخدم) ---------- */
  const [micActive, setMicActive] = useState(false);
  const micRef = useRef<SpeechRecognitionLike | null>(null);
  const micActiveRef = useRef(false);
  /* قايمة المايك بخيارين: كتابة الكلام / تسجيل صوتي ينزل ملف */
  const [micMenuOpen, setMicMenuOpen] = useState(false);
  const [micMenuPos, setMicMenuPos] = useState({ top: 0, right: 0 });
  const micMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  /* قايمة «كل الأدوات» المنسدلة — كل الأدوات اللي مش في الشريط المختصر (طلب المستخدم) */
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreTarget, setMoreTarget] = useState<"main" | "split">("main");
  /* كشف الموبايل والكيبورد المفتوح — بنبطّئ الشغل التقيل وقت الكتابة عشان
   * الكتابة على التلفون تبقى ناعمة والبرنامج مهنجش (طلب المستخدم) */
  const mobileRef = useRef(false);
  const kbOpenRef = useRef(false);
  const saveDeferRef = useRef(0);
  /* تسجيل صوتي حقيقي بيتنزل ملف على الجهاز */
  const [audioActive, setAudioActive] = useState(false);
  const audioRecRef = useRef<MediaRecorder | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  /* ---------- مفتاح توقيع الملفات المنزلة (طلب المستخدم) ---------- */
  const [sigEnabled, setSigEnabled] = useState(true);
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
  // زوم الكتابة بالصوابع — تكبير وتصغير منطقة الكتابة بإصصين (طلب المستخدم)
  // والزوم أثناء القرص بيتطبق على الـ DOM مباشرة من غير أي ريندر —
  // الريندر وقت القرص كان بيعيد رسم المحرر كله وده سبب «بيرعش وبيهنج» على التلفون
  const [editorZoom, setEditorZoom] = useState(1);
  const editorZoomRef = useRef(1);
  const pinchRef = useRef<{ d0: number; m0: { x: number; y: number }; z0: number; mode: "zoom" | "pan" | null; mid: { x: number; y: number } | null } | null>(null);
  // مراجع الزوم الحية: الغلاف اللي بيتحكم في مقاس السكرول + شارة النسبة + قيم القياس الحالية
  const zoomWrapRef = useRef<HTMLDivElement>(null);
  const zoomTipRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(1);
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
  // شريط حجم الخط — القيمة بتلحق الكلام المحدد بالماوس، والسحب يكبر أو يصغر على طول
  const [fontSizeVal, setFontSizeVal] = useState(17);
  // السحب الجاري للشريط — السحب الواحد كله خطوة رجوع واحدة
  const fontSizeDragRef = useRef(false);
  // ملء الشاشة — الصفحة كلها بتحتل الشاشة، والزرار بيتحول لزرار خروج
  const [isFullscreen, setIsFullscreen] = useState(false);

  /* ---------- refs ---------- */
  // شريط تقدم القراءة في أعلى الصفحة — بيتملّى مع السكرول (طلب المستخدم)
  const edProgRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  // غلاف منطقة التحرير في وضع الانقسام — الفاصل بيغير عرض النصين جواه
  const splitWrapRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  /* مربع العنوان والتاريخ والوقت: مخفي تلقائيًا من الأول (طلب المستخدم — «مخفي تلقاءي
   * انت ظاهره ليه») — وبيظهر بس لما المستخدم يطلبه من قايمة «الكل»، والاختيار بيفضل
   * محفوظ، والإخفاء بيشتغل في المحرر وفي الملف اللي بينزل مع بعض */
  const [headerVisible, setHeaderVisible] = useState(false);
  // مرجع فوري للقراءة جوه مسارات البناء والتصدير من غير closures قديمة
  const headerVisibleRef = useRef(false);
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

  /* ---------- empty state helper (placeholder ghost fix) ----------
   * ⚡ الأداء: كان بنستخدم innerText على كل نبضة كتابة — innerText بيفرض
   * حساب تخطيط (layout) كامل للمستند في كل حرف ومع الصور الكبيرة ده كان
   * سبب تهنيج حقيقي على الأجهزة الضعيفة. دلوقتي textContent (مش بيحسب
   * تخطيط خالص) + بنغيّر الكلاس بس لما الحالة تتغير فعلًا */
  const syncEmptyState = useCallback(() => {
    const content = contentRef.current;
    if (!content) return;
    const empty =
      (content.textContent ?? "").trim() === "" &&
      content.querySelectorAll("img").length === 0;
    if (empty !== content.classList.contains("is-empty")) {
      content.classList.toggle("is-empty", empty);
    }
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
          showHeader: headerVisibleRef.current,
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
    /* ⚡ debounce ذكي مرفوع: بناء صفحات الـPDF بيقيس كل بلوك في مسرح مخفي
     * (عمليات تخطيط متتالية) — مع المستندات الكبيرة ده كان بيجمد الكتابة
     * نص ثانية بعد كل وقفة. وعلى الموبايل المهلة أطول خالص (طلب المستخدم:
     * «البرنامج بيهنج لما اشغله على التلفون») — ولو الكيبورد مفتوحة
     * بنأجل البناء خالص لحد ما تقفل عشان الكتابة ما تتقطعش أبدًا */
    const isMobile = mobileRef.current;
    const delay = lastBuildMsRef.current > 250
      ? (isMobile ? 2600 : 1600)
      : (isMobile ? 1400 : 850);
    refreshTimerRef.current = setTimeout(function tick() {
      if (kbOpenRef.current) {
        refreshTimerRef.current = setTimeout(tick, 1200);
        return;
      }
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

  /* ---------- Ctrl+Z / Ctrl+Y = نفس التاريخ بتاع المحرر بالظبط ----------
   * من غير التوجيه ده، التراجع الأصلي بتاع المتصفح كان بيلخبط:
   * تعديلات الـ AI والعمليات البرمجية (تلوين، مسح سطر، استبدال) بتتعمل
   * على الـ DOM مباشرة فما بتتسجلش في ستاك التراجع الأصلي، والمتصفح
   * كان بيرجع للعملية الأصلية القديمة (زي لصق المحتوى كله) فالكلام بيختفي.
   * دلوقتي: Ctrl+Z بيرجع خطوة التاريخ بتاعة المحرر (زي زرار الرجوع
   * بالظبط — خطوة واحدة تغطي أمر AI كامل)، وCtrl+Y أو Ctrl+Shift+Z
   * بيعيدوا. والحقوق المحفوظة:
   * • لو الفوكس في مربع كتابة عادي (عنوان/بانل AI) — التراجع الأصلي بتاعه
   * • النص التاني ليه تاريخ مستقل بنفس الاختصارات */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      const isUndo = key === "z" && !e.shiftKey;
      const isRedo = key === "y" || (key === "z" && e.shiftKey);
      if (!isUndo && !isRedo) return;
      const t = e.target as HTMLElement | null;
      /* مربعات الكتابة العادية (مش contenteditable) — التراجع الأصلي أحسن ليها */
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      e.preventDefault();
      e.stopPropagation();
      const splitEl = splitApiRef.current?.getContentEl() ?? null;
      const ae = document.activeElement;
      if (splitEl && ae && splitEl.contains(ae)) {
        if (isUndo) splitApiRef.current?.undo();
        else splitApiRef.current?.redo();
        return;
      }
      if (isUndo) historyUndo();
      else historyRedo();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [historyUndo, historyRedo]);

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
    // كاتكس (280KB) بيتحمل في الخلفية أول ما البرنامج يفتح — من غير ما
    // يحجب التشغيل أبدًا، وجاهز قبل ما المستخدم يلمس زرار المعادلة
    preloadKatex();
    // لو حصل crash قبل كده وجرب تاني اشتغل — نمسح علامة التحميل عشان
    // أول ضغطة «جرّب تاني» جاية تاخد المحاولة الكاملة
    try {
      sessionStorage.removeItem("notes.err.reload");
    } catch {
      /* ignore */
    }
    // لما كاتكس يخلص تحميل: أي معادلة مؤجلة اتلصقت/اتحولت قبل ما يخلص
    // بتاخد شكلها الحقيقي فورًا (قفل ثغرة التوقيت)
    void ensureKatex()
      .then(() => {
        if (!alive) return;
        const c = contentRef.current;
        if (c && upgradePendingMath(c) > 0) {
          syncEmptyState();
          settleHistory();
          markDirty();
        }
      })
      .catch(() => {});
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
          // هامش لزقة الصور القديم (-50px) بقى 0px — الحشو نفسه بقى 8px من أصله
          const floatFixed = normalizeLegacyFloatMargins(contentRef.current);
          const dupes =
            removeLegacyDuplicateImages(contentRef.current) +
            removeAdjacentDuplicateImages(contentRef.current);
          // بقايا «فاصل شريحة» من وضع العرض القديم اللي اتشال من البرنامج —
          // بننضفها من المستند نفسه مرة واحدة عشان ما تفضلش ظاهرة خط منقط
          let slideBreaks = 0;
          contentRef.current
            .querySelectorAll("hr.slide-break")
            .forEach((n) => {
              n.remove();
              slideBreaks += 1;
            });
          if (dupes > 0 || stripped > 0 || floatFixed > 0 || slideBreaks > 0) {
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
      // ⚡ بنستخدم scheduleRefresh (بنفس تأجيلاته الذكية على الموبايل) بدل قياس
      // مباشر يعمل layout كامل للمستند في نفس لحظة الفتح — عشان البرنامج يفتح
      // على طول وعدّاد الصفحات يظبط بعد ثانية براحه
      document.fonts.ready.then(() => {
        if (alive) scheduleRefresh();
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

  /* ---------- شريط تقدم القراءة — أعلى الشاشة بيملى مع السكرول زي صفحة الويب بالظبط ---------- */
  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    let raf = 0;
    let ticking = false;
    const upd = () => {
      ticking = false;
      const max = el.scrollHeight - el.clientHeight;
      const p = max > 4 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0;
      if (edProgRef.current) edProgRef.current.style.width = `${(p * 100).toFixed(1)}%`;
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        raf = requestAnimationFrame(upd);
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    upd();
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  /* ---------- زوم الكتابة بالصوابع: إصصين على منطقة الكتابة يكبروا الورقة أو يصغروها ----------
   * (طلب المستخدم) — إصلاح «بيعلق وبيرعش وبيهنج» و«السحب يمين وشمال مش بيتحرك»:
   * 1) أثناء القرص بنطبّق الزوم فورًا على transform الورقة مباشرة (GPU) — صفر ريندر
   *    وصفر rAF (الـ rAF اللي كان بيعلق كان بيخلي الزوم ميت جمود لو الإطار اتأخر)،
   *    ومقاس السكرول بيثبت مرة واحدة لما الصوابع ترف (ريندر واحد بس — مفيش نطّة).
   * 2) بنقرا نية اللمسة: لو الصوابع بتبعد/بتقرب = زوم (نمنع سكرول المتصفح)،
   *    ولو بتمشي مع بعض يمين أو شمال = سكرول طبيعي بنسيبه للمتصفح يتحكم فيه —
   *    وtouch-action: pan-x pan-y على المنطقة بتمنع زوم الصفحة بتاع المتصفح وبتسمح
   *    بالسحب الأفقي والرأسي العادي في كل الاتجاهات. */
  useEffect(() => {
    const el = scrollAreaRef.current;
    const tf = transformRef.current;
    const tip = zoomTipRef.current;
    if (!el || !tf || !tip) return;
    const dist = (t: TouchList) =>
      Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mid = (t: TouchList) => ({
      x: (t[0].clientX + t[1].clientX) / 2,
      y: (t[0].clientY + t[1].clientY) / 2,
    });
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        /* لو في نص متحدد دلوقتي — الصوابع دي غالباً بتجّر مقابض التحديد،
         * ممنوع ناخدها زوم (طلب المستخدم: «لو اتكيت تكة مطولة وحدد
         * علي أي كلام يتحدد معايا مش يكبر الكلام») */
        const sel = window.getSelection?.();
        if (sel && !sel.isCollapsed) {
          pinchRef.current = null;
          return;
        }
        const m = mid(e.touches);
        pinchRef.current = {
          d0: dist(e.touches),
          m0: m,
          z0: editorZoomRef.current,
          mode: null,
          mid: m,
        };
      } else {
        pinchRef.current = null;
      }
    };
    const onMove = (e: TouchEvent) => {
      const p = pinchRef.current;
      if (!p || e.touches.length !== 2) return;
      const d = dist(e.touches);
      const m = mid(e.touches);
      if (p.mode === "pan") return; // سحب عادي — المتصفح بيتحكم في السكرول بالكامل
      if (!p.mode) {
        /* قفل النية أول ما الحركة توضح: تبعد/تقرب = زوم، تتحرك مع بعض = سحب */
        const dz = Math.abs(d - p.d0);
        const dm = Math.hypot(m.x - p.m0.x, m.y - p.m0.y);
        if (dz > 9) p.mode = "zoom";
        else if (dm > 13) p.mode = "pan";
        else return;
        if (p.mode === "pan") return;
        e.preventDefault();
        tip.textContent = `${Math.round(editorZoomRef.current * 100)}%`;
        tip.style.opacity = "1";
      } else {
        e.preventDefault();
      }
      const ratio = d / Math.max(1, p.d0);
      const z = Math.min(2.5, Math.max(0.5, Math.round(p.z0 * ratio * 100) / 100));
      if (z === editorZoomRef.current) return;
      /* تثبيت النقطة اللي بين القرص — الزوم بيبقى حوالين مكان إصصيك مش
       * حوالين راس الورقة، وده كان سبب «بيكبر وبيحدد المكان غلط» على التلفون:
       * بنحسب نقطة المحتوى اللي تحت منتصف الصوابع قبل التغيير وبنظبط
       * السكرول بعد التغيير عشان النقطة دي تفضل مكانها */
      const rectB = tf.getBoundingClientRect();
      const f0 = scaleRef.current * editorZoomRef.current;
      const px = (m.x - rectB.left) / Math.max(0.0001, f0);
      const py = (m.y - rectB.top) / Math.max(0.0001, f0);
      /* الزوم فورًا على الـ transform بس — GPU صافي من غير layout ولا ريندر،
       * ومفيش rAF في السكة عشان الزوم عمره ما يقف جمود لو إطار اتأخر */
      editorZoomRef.current = z;
      tf.style.transform = `scale(${scaleRef.current * z})`;
      const f1 = scaleRef.current * z;
      el.scrollLeft += px * (f1 - f0);
      el.scrollTop += py * (f1 - f0);
      p.mid = m;
      tip.textContent = `${Math.round(z * 100)}%`;
    };
    const onEnd = () => {
      const p = pinchRef.current;
      pinchRef.current = null;
      if (p?.mode !== "zoom") return;
      tip.style.opacity = "0";
      /* الصوابع رفعت — بنثبت الزوم النهائي في الState مرة واحدة (ريندر واحد بس)
       * فمقاس السكرول (عرض/طول الغلاف) يترتب على نفس القيمة اللي شايفها المستخدم.
       * تثبيت نقطة القرص حصل سكة سكة أثناء الحركة فوق — المقاسات هنا بتترتب عليها */
      setEditorZoom(editorZoomRef.current);
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: true });
    el.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  /* مزامنة قيم القياس الحية للزوم (النسبة) — قراءة فورية في أي لمسة */
  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);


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
          /* شريط حجم الخط بيلحق التحديد: قيمة الشريط بتقول حجم الكلام المحدد
           * عشان المستخدم يجرّ من الحجم الحالي مش من رقم غريب.
           * وقت السحب المباشر بنتجنب المزامنة عشان الشريط ميتضربش مع إيد المستخدم،
           * وبنقرا الحجم من أول عنصر جوه التحديد مش من غلاف الورقة */
          if (!fontSizeDragRef.current) {
            const r = sel.getRangeAt(0);
            const sc = r.startContainer;
            let probe: HTMLElement | null = null;
            if (sc.nodeType === Node.TEXT_NODE) {
              probe = sc.parentElement;
            } else {
              const c = sc.childNodes[r.startOffset] ?? null;
              probe = c
                ? c.nodeType === Node.TEXT_NODE
                  ? c.parentElement
                  : (c as HTMLElement)
                : (sc.parentElement ?? null);
            }
            if (probe && contentRef.current?.contains(probe)) {
              const fs = parseFloat(getComputedStyle(probe).fontSize);
              if (fs > 4 && fs < 90) setFontSizeVal(Math.round(fs));
            }
          }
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
        showHeader: headerVisibleRef.current,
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

  /* ---------- خيار إظهار/إخفاء مربع العنوان والتاريخ (طلب المستخدم) ----------
   * دوسة واحدة تخفي المربع كله (العنوان + التاريخ + الساعة) من ورقة المحرر
   * ومن أول صفحة في الملف النازل (المعاينة و PDF) — ونفس الدوسة ترجّعه.
   * العنوان نفسه بيفضل محفوظ دايمًا، وبتقدر تعدّله من قايمة المستندات أو لما المربع يرجع */
  const toggleHeaderVisible = () => {
    const next = !headerVisibleRef.current;
    headerVisibleRef.current = next;
    setHeaderVisible(next);
    try {
      localStorage.setItem(HEADER_PREF_KEY, next ? "1" : "0");
    } catch {
      /* التخزين مش متاح — الاختيار يشتغل للجلسة دي بس */
    }
    toast.success(
      next
        ? "مربع العنوان والتاريخ رجع ظاهر — في المحرر وفي الملف"
        : "مربع العنوان والتاريخ اتخفى تاني — مخفي تلقائي، وترجعه من قايمة «الكل» في أي وقت"
    );
    // شكل الورقة اتغير (المربع دخل أو خرج) — أعد بناء فواصل الصفحات فورًا عشان العدّ يفضل مظبوط
    window.setTimeout(() => {
      refreshBreaks();
      computeSplitStats();
    }, 90);
  };

  /* قراءة الاختيار المحفوظ أول ما البرنامج يفتح — المربع مخفي تلقائيًا من الأول
   * (طلب المستخدم)، وبيفتح بس لو المستخدم نفسه اختار إظهاره قبل كده */
  useEffect(() => {
    const vis = localStorage.getItem(HEADER_PREF_KEY) === "1";
    if (vis === headerVisibleRef.current) return;
    headerVisibleRef.current = vis;
    setHeaderVisible(vis);
    window.setTimeout(() => {
      refreshBreaks();
      computeSplitStats();
    }, 60);
  }, [refreshBreaks, computeSplitStats]);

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
    /* ⚡ الحفظ بيقرا innerHTML وبيكتبها في القاعدة — مع المستندات الكبيرة
     * (صور PDF مدمجة) ده تجميد حقيقي وقت الكتابة، وعلى الموبايل أكتر.
     * بنأجّل الحفظ ولو الكيبورد مفتوحة بنأجل أكتر (بحد أقصى) عشان
     * الكتابة تفضل ناعمة من غير أي تقطيع */
    const saveDelay = mobileRef.current ? 3200 : 2500;
    saveTimerRef.current = setTimeout(function tick() {
      if (kbOpenRef.current && saveDeferRef.current < 6) {
        saveDeferRef.current += 1;
        saveTimerRef.current = setTimeout(tick, 1600);
        return;
      }
      saveDeferRef.current = 0;
      saveTimerRef.current = null;
      save();
    }, saveDelay);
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

  // ---------- اتجاه الفقرات التلقائي (Bidi) ----------
  // أي تغيير في المحتوى (لصق/كتابة/تراجع/إعادة) بيتظبط بعد سكون بسيط:
  // كل فقرة فيها نص بتاخد dir="auto" — الفقرة الإنجليزية بتقرأ LTR
  // فالأقواس والنقط والأرقام ما بتتقلبش، والفقرة العربية تفضل RTL.
  // (المراقب مش بيتتبع السمات فتعديل dir نفسه مش بيلف على نفسه)
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const obs = new MutationObserver(() => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        t = null;
        applyAutoDir(content);
      }, 220);
    });
    obs.observe(content, { childList: true, subtree: true, characterData: true });
    // أول تطبيق فوري للمحتوى الموجود (مستند فتح من الآيدبي)
    applyAutoDir(content);
    return () => {
      obs.disconnect();
      if (t) clearTimeout(t);
    };
  }, []);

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
    const maxVw = (paperW - 6) * s;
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
  const imgMaxW = Math.max(IMG_MIN_W, paperW - 6);

  /** المحاذاة: يمين / وسط / شمال — الصورة على الجنب بتلف (float) وتلزق في حافة
   * الورقة (الحشو 3px هو المسافة كلها) والكلام بيتكتب قصادها عادي بمسافة 10px بس —
   * زي ما المستخدم طالب بالظبط: «لازقه في الجنب أو في مسافة صغيرة أوي».
   * صورة ملصوقة جوه غلاف .img-block بتفلوت بالغلاف نفسه (عشان ميسيبش سطر فاضي)،
   * والصورة السايبة بتفلوت هي، وصفحات الملفات المرفوعة (PDF) تفضل بلوك كامل
   * من غير لفّ عشان ما تكسرش تقسيم صفحات الـPDF — بس بتلزق في الحافة هي كمان.
   * كل حاجة بتتحفظ في خطوة رجوع وبتطلع نفس الشكل في ملف الـ PDF النهائي */
  const alignSelectedImage = (mode: "right" | "center" | "left") => {
    const im = imgSelElRef.current;
    const content = contentRef.current;
    if (!im) return;
    pushHistory();
    im.dataset.align = mode;
    im.style.display = "block";
    im.style.maxWidth = "100%";
    /* صفحات الملفات المرفوعة — بلوك كامل، لفّ الكلام حواليها بيكسر تقسيم الصفحات */
    const isFilePage = !!im.closest(".pdf-img-wrap, .pdf-block");
    const wrap = isFilePage ? null : ((im.closest(".img-block") as HTMLElement | null) ?? null);
    const flow: HTMLElement = wrap ?? im;
    /* رجّع أي لفّ وهامش قديم على الغلاف والصورة الأول — عشان تبديل المحاذاة ميسيبش بقايا */
    if (wrap) {
      wrap.style.float = "";
      wrap.style.marginLeft = "";
      wrap.style.marginRight = "";
    }
    im.style.float = "";
    if (mode === "center") {
      im.style.marginLeft = "auto";
      im.style.marginRight = "auto";
    } else if (isFilePage) {
      /* صفحة ملف: من غير لفّ — بس بتلزق في حافة الورقة (حشو الصفحة 3px هو المسافة نفسها) */
      if (mode === "right") {
        im.style.marginRight = "0px";
        im.style.marginLeft = "auto";
      } else {
        im.style.marginLeft = "0px";
        im.style.marginRight = "auto";
      }
    } else {
      /* صورة عادية: تلف على الجنب وتلزق في الحافة، والكلام قصادها بمسافة 10px */
      flow.style.float = mode;
      if (mode === "right") {
        flow.style.marginRight = "0px";
        flow.style.marginLeft = "10px";
      } else {
        flow.style.marginLeft = "0px";
        flow.style.marginRight = "10px";
      }
      im.style.marginLeft = "";
      im.style.marginRight = "";
    }
    setImgAlign(mode);
    settleHistory();
    markDirty();
    updateImgSelRect();
    /* اللفّ بيغيّر طول المحتوى (الصورة مبقتش واخدة سطر كامل) — الكسور بتتجدد */
    if (content) void waitForImages(content).then(() => refreshBreaks());
    toast.success(
      mode === "center"
        ? "الصورة بقت في الوسط ✅"
        : mode === "right"
          ? "الصورة لزقت في الحافة اليمين والكلام بيتكتب قصادها ✅"
          : "الصورة لزقت في الحافة الشمال والكلام بيتكتب قصادها ✅"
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
          // معادلات كاتكس لو كانت المكتبة لسه بتتحمل — بتاخد شكلها فورًا بعد اللصق
          void ensureKatex()
            .then(() => {
              if (contentRef.current && upgradePendingMath(contentRef.current) > 0) {
                syncEmptyState();
                settleHistory();
                markDirty();
              }
            })
            .catch(() => {});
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
    // واللي المتصفح مانعناش نوصلها بتحسب ومتتوصلش.
    // ✅ بنجرب مرشحين الجودة الأعلى الأول (الأصلية بدون لاحقة المقاس /
    // أكبر srcset) — كده الصورة بتلصق بأصلها الكامل مش النسخة المصغّرة
    // اللي كانت ظاهرة على الشاشة، ولو الأصلية مانعة بنرجع للظاهرة عادي.
    const finals = new Map<string, string>();
    let upgraded = 0;
    for (const s of imgSegs) {
      if (finals.has(s.src)) continue; // نفس الصورة بتجيب مرة بس
      const cands = [s.best, ...(s.alts ?? []), s.src].filter(
        (c): c is string => !!c
      );
      let done: string | null = null;
      let usedUpgraded = false;
      for (const c of cands) {
        const d = await fetchToDataUrl(c);
        const f = d ? await dataUrlToFile(d) : null;
        if (!f) continue;
        try {
          done = await compressImageFile(f);
          usedUpgraded = c !== s.src;
          break;
        } catch {
          /* المرشح ده فشل — بنجرب اللي بعده */
        }
      }
      if (done) {
        finals.set(s.src, done);
        if (usedUpgraded) upgraded += 1;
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
    // معادلات اللصق المُؤجلة (لو كاتكس كان لسه بيتحمل) بتاخد شكلها الحقيقي هنا
    void ensureKatex()
      .then(() => {
        if (contentRef.current && upgradePendingMath(contentRef.current) > 0) {
          syncEmptyState();
          settleHistory();
          markDirty();
        }
      })
      .catch(() => {});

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
    if (upgraded > 0) {
      toast.info(
        `جبنا ${upgraded} ${upgraded === 1 ? "صورة بدقتها" : "صور بدقتهم"} الأصلية الكاملة — مش النسخة المصغّرة اللي كانت ظاهرة في الصفحة`
      );
    }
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
    // بنستنى كاتكس يخلص تحميله الأول (أجزاء ثانية عادة) عشان التحويل
    // يطلع بالشكل الحقيقي من أول مرة — من غير معادلات مؤجلة
    void ensureKatex()
      .then(() => {
        const c = contentRef.current;
        if (!c) return;
        restoreSelection();
        pushHistory();
        const n = convertEquationsInRoot(c, true);
        settleHistory();
        syncEmptyState();
        markDirty();
        if (n > 0) {
          toast.success(`حولت ${n} ${n === 1 ? "معادلة" : "معادلات"} لشكلها الطبيعي`);
        } else {
          toast.info("مفيش معادلات — اكتب زي x^2 أو \\frac{a}{b} وبعدين دوس الزرار");
        }
      })
      .catch(() => {});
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

  /* ---------- زرار «تحسين الصور» — بيحسّن كل صور الملف تلقائيًا لجودة عالية جدًا (طلب المستخدم) ----------
   * كل صورة بتعدي 3 مراحل على canvas من غير ما تنزل من البرنامج:
   * 1) تكبير ×2 بجودة عالية (imageSmoothingQuality high)
   * 2) تحسين الألوان: تشبّع + تباين + سطوع متوازن
   * 3) حدة (Unsharp): طبقة حادة فوق الأصل — الصورة تبقى واضحة جدًا
   * الصور الخارجية اللي سيرفرها مانع الدمج بتتفوت بأمان — والباقي كله بيتحسن */
  const enhanceImagesAction = async (target: "main" | "split") => {
    const content =
      target === "main"
        ? contentRef.current
        : (splitApiRef.current?.getContentEl() ?? null);
    if (!content) return;
    const imgs = Array.from(content.querySelectorAll("img")).filter(
      (img) => img.width > 8 && img.height > 8
    );
    if (imgs.length === 0) {
      toast.info("مفيش صور في الملف ده — الصق أو ارفع صور الأول");
      return;
    }
    restoreSelection();
    pushHistory();
    toast.info(`جاري تحسين ${imgs.length} صورة بجودة عالية جدًا... استنى لحظات`, {
      duration: 4000,
    });
    let ok = 0;
    for (const img of imgs) {
      try {
        const out = await enhanceSingleImage(img);
        if (out) {
          img.src = out;
          ok += 1;
        }
      } catch {
        /* صورة مش قادرين نمسها (سيرفر خارجي مانع) — بنفوتها ونكمل */
      }
      // نفس صغير بين الصور — الواجهة متتهنجش
      await new Promise((r) => setTimeout(r, 30));
    }
    settleHistory();
    markDirty();
    if (liveActive) broadcastLiveEdit();
    if (ok > 0) {
      toast.success(`تم تحسين ${ok} من ${imgs.length} صورة ✅ الجودة بقت عالية جدًا — صور أوضح وألوان أحلى وحدة`);
    } else {
      toast.error("مقدرتش أحسّن الصور — الصور الخارجية من مواقع تانية مانعة التعديل، الصق الصور جوه البرنامج وجرب تاني");
    }
  };

  /* تحسين صورة واحدة بالكامل — بيرجع DataURL جديد أو null لو مش قادر */
  const enhanceSingleImage = (img: HTMLImageElement): Promise<string | null> =>
    new Promise((resolve) => {
      const doEnhance = (source: HTMLImageElement, w: number, h: number) => {
        try {
          // حدود آمنة — صور ضخمة مايقعش منها البرنامج
          const scale = Math.min(2, 2400 / Math.max(w, h, 1));
          const W = Math.max(1, Math.round(w * scale));
          const H = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement("canvas");
          canvas.width = W;
          canvas.height = H;
          const ctx = canvas.getContext("2d");
          if (!ctx) return resolve(null);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          // المرحلة 1+2: تكبير عالي الجودة + ألوان أحلى
          ctx.filter = "saturate(1.14) contrast(1.08) brightness(1.03)";
          ctx.drawImage(source, 0, 0, W, H);
          // المرحلة 3: حدة خفيفة (طبقة overlay بمقارنة محلية أعلى)
          ctx.globalCompositeOperation = "overlay";
          ctx.globalAlpha = 0.22;
          ctx.filter = "contrast(1.35)";
          ctx.drawImage(source, 0, 0, W, H);
          const isPng = /^(data:image\/png)|(\.png(\?|$))/i.test(img.getAttribute("src") || "");
          resolve(canvas.toDataURL(isPng ? "image/png" : "image/jpeg", 0.94));
        } catch {
          resolve(null);
        }
      };
      const src = img.getAttribute("src") || "";
      if (!src) return resolve(null);
      // صور داخلية (data: أو من نفس الموقع) — نحسّنها على طول
      if (src.startsWith("data:") || src.startsWith("/")) {
        const clone = new Image();
        clone.onload = () => doEnhance(clone, img.naturalWidth || img.width, img.naturalHeight || img.height);
        clone.onerror = () => resolve(null);
        clone.src = src;
        return;
      }
      // صور خارجية — نجرب نجيبها CORS لو ممكن، لو فشلت نتحول للعنصر نفسه
      const external = new Image();
      external.crossOrigin = "anonymous";
      external.onload = () => doEnhance(external, external.naturalWidth, external.naturalHeight);
      external.onerror = () => resolve(null);
      external.src = src;
    });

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

  /* ---------- رفع أي ملف مهما كان (طلب المستخدم: «عاوز اقدر ارفع اي ملف
   * مهما كان يعني مش لازم pdf بس») ----------
   * • PDF → نفس خط الرفع بتاع الصفحات زي الأول
   * • صورة → تتلصق في الورقة على طول (نفس مسار صور المحرر)
   * • Word (.docx) / PowerPoint (.pptx) / TXT / MD / HTML → محتواها
   *   بيتحول لفقرات وصور حقيقية في الورقة بنفس محرك التحويل بتاع البرنامج
   * • أي صيغة تانية → رسالة توضح السبب (مفيش هراء صامت) */
  const onAnyFile = async (file: File | undefined) => {
    if (!file) return;
    const name = file.name.toLowerCase();
    const isPdf =
      file.type === "application/pdf" || name.endsWith(".pdf");
    if (isPdf) {
      await onPdfFile(file);
      return;
    }
    if (file.type.startsWith("image/")) {
      await handleImageFiles([file]);
      return;
    }
    const kind = detectConvKind(file.name, file.type);
    if (kind === "unknown") {
      toast.error(
        `مقدرش أقرا "${file.name}" — الصيغة دي مش مدعومة. جرّب PDF أو Word أو PowerPoint أو TXT أو HTML أو صورة`
      );
      return;
    }
    const isSplit = uploadTargetRef.current === "split";
    const content = isSplit
      ? splitApiRef.current?.getContentEl() ?? null
      : contentRef.current;
    if (!content) return;
    toast.loading(`جاري قراءة "${file.name}" وحوّله لمحتوى ورقة...`, {
      id: "anyfile-convert",
      duration: 60000,
    });
    try {
      const { importToConv, buildConvContentEl } = await import(
        "@/lib/convert-core"
      );
      const doc = await importToConv(file);
      const tmp = await buildConvContentEl(doc);
      const html = tmp.innerHTML;
      tmp.parentElement?.remove();
      if (isSplit) {
        splitApiRef.current?.insertHtml(html);
      } else {
        pushHistory();
        suppressHistRef.current = true;
        insertHtmlReliably(content, html);
        setTimeout(() => {
          suppressHistRef.current = false;
        }, 0);
        syncEmptyState();
        settleHistory();
        markDirty();
      }
      toast.success(
        `محتوى "${file.name}" اتضاف${isSplit ? " في النص التاني" : ""} — فقرات وصور جاهزة للتعديل`,
        { id: "anyfile-convert", duration: 5000 }
      );
      setTimeout(() => {
        content.lastElementChild?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
      void waitForImages(content).then(() => {
        if (isSplit) scheduleSplitStats();
        else scheduleRefresh();
      });
    } catch (err) {
      const reason =
        err instanceof Error && err.message ? err.message : String(err ?? "");
      toast.error(
        reason
          ? `معرفش أقرا الملف — ${reason.slice(0, 140)}`
          : `معرفش أقرا "${file.name}" — جرب ملف تاني`,
        { id: "anyfile-convert", duration: 6000 }
      );
    }
  };

  const imgWrapHtml = (im: PdfPageImage): string =>
    `<div class="pdf-img-wrap"><img src="${im.dataUrl}" alt="صفحة ${im.page} من ${im.count}" draggable="false" /></div>`;

  /* ---------- الغرفة المشتركة المباشرة: البث والتزامن اللحظي (طلب المستخدم) ----------
   * • جمع الحالة المحلية (عنوان + HTML المستند الرئيسي)
   * • تطبيق الحالة الجاية من الطرف التاني (مع حماية الكارِت: لو أنا بكتب
   *   دلوقتي أو الرسالة صدى لتعديلي أنا — من غير تطبيق)
   * • إنشاء/انضمام/خروج + تغيير وضع التحكم (مشاهدة فقط / تعديل مشترك) */
  const collectLiveState = () => ({
    title: titleRef.current,
    html: contentRef.current?.innerHTML ?? "",
  });

  const applyLiveState = (st: { title: string; html: string }) => {
    const content = contentRef.current;
    if (!content) return;
    if ((st.html || "") === content.innerHTML && (st.title || "") === titleRef.current) return;
    suppressHistRef.current = true;
    content.innerHTML = st.html || "";
    setTimeout(() => {
      suppressHistRef.current = false;
    }, 0);
    if ((st.title || "") !== titleRef.current) {
      titleRef.current = st.title || "";
      setTitle(st.title || "");
    }
    void convertEquationsInRoot(content, false);
    syncEmptyState();
    markDirty();
    void waitForImages(content).then(() => scheduleRefresh());
  };

  const handleLiveIncoming = (st: { title: string; html: string }) => {
    /* لو أنا نفسه بكتب دلوقتي — أستنى التحديث اللي بعد ما آكد، عشان الكارِت ميجمش */
    if (Date.now() - liveLastEditAtRef.current < 450) return;
    /* صدى لتعديل أنا بعته — راجع ليا نفسه، مفيش معنى أعيده (بيخسر حروف جديدة) */
    if (st.html && st.html === liveLastSentRef.current) return;
    applyLiveState(st);
  };

  /* صوت التنبيه الهادي — رسالة خاصة أو طلب دخول (طلب المستخدم) */
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playPing = () => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(880, ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.12);
      g.gain.setValueAtTime(0.06, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.2);
    } catch {
      /* الصوت مش حرج */
    }
  };

  /* تنضيف كل حالات الغرفة — عند الخروج أو إنهاء البث من المشرف */
  const resetLiveUi = () => {
    setLiveRequests([]);
    setLiveJoinReqs([]);
    setLiveStreams([]);
    setLiveLocalStream(null);
    setLiveChat([]);
    setLiveDmMsgs({});
    setLiveDmUnread({});
    setLiveDmWith(null);
    setLiveScreenStream(null);
    setLiveScreenActive(false);
    setLiveScreenMin(false);
    setLiveElapsed(0);
    setLivePoll(null);
    setLiveHandUp(false);
    setLiveLaserOn(false);
    setLiveLaser(null);
    setLiveInfo({ status: "idle" });
  };

  const liveEvents = () => ({
    onStatus: (s: {
      status: "idle" | "connecting" | "waiting" | "ready" | "error";
      role?: "host" | "guest";
      code?: string;
      mode?: LiveRoomMode;
      peers?: number;
      error?: string;
    }) => setLiveInfo((prev) => ({ ...prev, ...s })),
    onIncomingState: handleLiveIncoming,
    onModeChange: (mode: LiveRoomMode) =>
      setLiveInfo((prev) => ({ ...prev, mode })),
    /* قائمة المتصلين + صلاحياتي أنا — من المشرف مع أي تغيير (طلب المستخدم) */
    onRoster: (list: LiveMember[], myId: string) => {
      const me = list.find((m) => m.id === myId);
      setLiveInfo((prev) => ({
        ...prev,
        members: list,
        myId,
        peers: list.length || prev.peers,
        perms:
          prev.role === "host"
            ? { write: true, mic: true, cam: true }
            : {
                write: !!me?.write,
                mic: !!me?.mic,
                cam: !!me?.cam,
              },
      }));
      /* إيدي اتفتح معاها (المشرف فتح المايك) — زرار رفع الإيد يرجع عادي (طلب المستخدم) */
      if (me) setLiveHandUp(!!me.hand);
      /* طلبات قديمة لشخص خرج أو خد الإذن — تتشال لوحدها */
      setLiveRequests((prev) =>
        prev.filter((r) => {
          const m = list.find((x) => x.id === r.id);
          return !!m && !m[r.kind];
        })
      );
    },
    /* ضيف طالب صلاحية — توست بأزرار سماح/رفض للمشرف (طلب المستخدم) */
    onRequest: (req: LiveRequest) => {
      setLiveRequests((prev) =>
        prev.some((r) => r.id === req.id && r.kind === req.kind) ? prev : [...prev, req]
      );
      toast.info(`${req.name} طالب ${LIVE_KIND_LABEL[req.kind]}`, {
        duration: 9000,
        action: {
          label: "سماح",
          onClick: () => liveGrantPerm(req.id, req.kind),
        },
        cancel: {
          label: "رفض",
          onClick: () => liveDenyPerm(req.id, req.kind),
        },
      });
    },
    /* غرفة الانتظار: ضيف عايز يدخل — إشعار فوري باسمه مع قبول/رفض (طلب المستخدم) */
    onRequestJoin: (req: LiveJoinReq) => {
      setLiveJoinReqs((prev) =>
        prev.some((r) => r.id === req.id) ? prev : [...prev, req]
      );
      playPing();
      toast.info(`${req.name} عايز يدخل الغرفة`, {
        duration: 10000,
        action: {
          label: "قبول دخول ✅",
          onClick: () => liveApproveJoin(req.id),
        },
        cancel: {
          label: "رفض ❌",
          onClick: () => liveRejectJoin(req.id),
        },
      });
    },
    /* طلب الدخول اتلغى — الضيف قفل قبل الموافقة */
    onJoinCancelled: (id: string) =>
      setLiveJoinReqs((prev) => prev.filter((r) => r.id !== id)),
    /* شات الغرفة العام (طلب المستخدم) */
    onChat: (msg: LiveChatMsg) => {
      setLiveChat((prev) => (prev.some((c) => c.id === msg.id) ? prev : [...prev, msg]));
    },
    onChatHistory: (list: LiveChatMsg[]) => setLiveChat(list),
    /* تحكم المشرف الإضافي — للضيف (طلب المستخدم) */
    onCfg: (cfg: LiveCfg) => setLiveInfo((prev) => ({ ...prev, cfg })),
    /* رسالة خاصة جاية — نقطة حمراء + صوت هادي + إشعار خفيف (طلب المستخدم) */
    onDm: (m: { id: string; from: string; name: string; text: string; ts: number }) => {
      const isOpen = liveDmWithRef.current?.id === m.from;
      setLiveDmMsgs((prev) => ({
        ...prev,
        [m.from]: [
          ...(prev[m.from] ?? []),
          {
            id: m.id,
            from: m.from,
            mine: false,
            text: m.text,
            ts: m.ts,
            status: isOpen ? "read" : "delivered",
          },
        ],
      }));
      if (isOpen) {
        // الصندوق مفتوح — إشارة القراءة فورية (✓✓ أزرق عند الراسل)
        liveEngineRef.current?.markDmRead(m.from, [m.id]);
      } else {
        setLiveDmUnread((prev) => ({ ...prev, [m.from]: (prev[m.from] ?? 0) + 1 }));
        playPing();
        toast.info(`رسالة خاصة جديدة من ${m.name} 💬`, { duration: 6000 });
      }
    },
    /* رسالتك وصلت لجهاز الطرف التاني — ✓✓ رمادي (طلب المستخدم) */
    onDmAck: (id: string) => {
      setLiveDmMsgs((prev) => {
        let changed = false;
        const next: Record<string, LiveDmMsg[]> = {};
        for (const [k, arr] of Object.entries(prev)) {
          if (!arr.some((m) => m.id === id && m.status === "sent")) {
            next[k] = arr;
            continue;
          }
          changed = true;
          next[k] = arr.map((m) =>
            m.id === id && m.status === "sent" ? { ...m, status: "delivered" } : m
          );
        }
        return changed ? next : prev;
      });
    },
    /* الطرف التاني فتح الصندوق وشافها — ✓✓ أزرق فورًا (طلب المستخدم) */
    onDmRead: (ids: string[]) => {
      const set = new Set(ids);
      setLiveDmMsgs((prev) => {
        let changed = false;
        const next: Record<string, LiveDmMsg[]> = {};
        for (const [k, arr] of Object.entries(prev)) {
          if (!arr.some((m) => set.has(m.id) && m.status !== "read")) {
            next[k] = arr;
            continue;
          }
          changed = true;
          next[k] = arr.map((m) => (set.has(m.id) ? { ...m, status: "read" } : m));
        }
        return changed ? next : prev;
      });
    },
    /* ستريم جاي — كاميرا/مايك في الشبكة العائمة، وشاشة المشرف في الإطار الكبير */
    onStream: (uid: string, stream: MediaStream, kind: "cam" | "screen") => {
      if (kind === "screen") {
        setLiveScreenStream(stream);
        setLiveScreenMin(false);
        return;
      }
      setLiveStreams((prev) => [...prev.filter((p) => p.id !== uid), { id: uid, stream }]);
    },
    onStreamEnded: (uid: string) => {
      if (uid.includes("::screen")) {
        setLiveScreenStream(null);
        return;
      }
      setLiveStreams((prev) => prev.filter((p) => p.id !== uid));
    },
    onLocalStream: (s: MediaStream | null) => setLiveLocalStream(s),
    onMyMedia: (audio: boolean, video: boolean) =>
      setLiveInfo((prev) => ({ ...prev, myMedia: { audio, video } })),
    /* مشاركة الشاشة — حالة المشرف + ملاحظات الإيقاف التلقائي (طلب المستخدم) */
    onScreenChanged: (active: boolean, note?: string) => {
      setLiveScreenActive(active);
      if (note) toast.info(note, { duration: 5000 });
    },
    /* مزامنة التمرير — ورقة الضيف بتتحرك لمكان المشرف لحظيًا (طلب المستخدم) */
    onScrollSync: (ratio: number) => {
      const area = scrollAreaRef.current;
      if (!area) return;
      const max = area.scrollHeight - area.clientHeight;
      area.scrollTop = max * Math.max(0, Math.min(1, ratio));
    },
    /* نقطة الليزر جاية من المشرف — نسبة من مقاس المستند (طلب المستخدم) */
    onLaser: (x: number, y: number, on: boolean) => {
      setLiveLaser(on ? { x, y, on: true } : null);
    },
    /* تصويت سريع — بطاقة لايف (طلب المستخدم) */
    onPoll: (poll: LivePoll) => {
      setLivePoll({ ...poll });
      toast.info(`📊 تصويت سريع: ${poll.question}`, { duration: 5000 });
      playPing();
    },
    onPollState: (id: string, counts: number[], voters: number) => {
      setLivePoll((prev) =>
        prev && prev.id === id ? { ...prev, counts, voters } : prev
      );
    },
    onPollEnd: (id: string, counts: number[]) => {
      setLivePoll((prev) =>
        prev && prev.id === id ? { ...prev, counts, closed: true } : prev
      );
    },
    onRenameRejected: (reason: string) => {
      toast.error(reason, { duration: 5000 });
    },
    /* المشرف أنهى البث — إشعار بالمدة الإجمالية + نافذة حفظ نسخة للضيف (طلب المستخدم) */
    onEnded: (ms: number) => {
      const wasGuest = liveEngineRef.current?.info.role === "guest";
      // نسخة من آخر محتوى وصل الضيف — بنسمح له يحفظها في «مستنداتي»
      const html = contentRef.current?.innerHTML ?? "";
      const t = titleRef.current || "ملخص من البث المباشر";
      resetLiveUi();
      toast.info(`تم إنهاء البث المباشر — المدة الإجمالية: ${fmtLiveDur(ms)}`, {
        duration: 8000,
      });
      if (wasGuest && html.trim()) {
        setLiveEndedAsk({ title: t, html, elapsed: ms });
      }
    },
    onClosed: (reason: string) =>
      toast.info(reason, { duration: 5000 }),
  });

  const liveOnCreate = () => {
    const old = liveEngineRef.current;
    liveEngineRef.current = null;
    if (old) old.leave();
    const engine = new LiveRoomEngine(liveEvents());
    liveEngineRef.current = engine;
    setLiveInfo({ status: "connecting", role: "host" });
    void engine.createRoom(collectLiveState());
  };

  const liveOnJoin = (rawCode: string, name?: string) => {
    /* حماية الأسماء المحجوزة — ممنوع تدخل باسم المشرف/Admin/Host (طلب المستخدم) */
    if (name && isReservedName(name)) {
      toast.error("الاسم ده محجوز للمشرف بس — اختار اسم تاني");
      return;
    }
    const old = liveEngineRef.current;
    liveEngineRef.current = null;
    if (old) old.leave();
    const engine = new LiveRoomEngine(liveEvents());
    liveEngineRef.current = engine;
    const code = normalizeRoomCode(rawCode);
    setLiveInfo({ status: "connecting", role: "guest", code, mode: "view" });
    void engine.joinRoom(code, name);
  };

  const liveOnLeave = () => {
    const engine = liveEngineRef.current;
    const wasHost = engine?.info.role === "host";
    const duration = engine?.elapsedNow() ?? 0;
    liveLastSentRef.current = "";
    resetLiveUi();
    if (engine) {
      engine.leave(
        wasHost ? "قفلت الغرفة — البث انتهى" : "خرجت من الغرفة"
      );
      /* إشعار إنهاء البث بالمدة الإجمالية (طلب المستخدم) */
      if (wasHost) {
        toast.info(`تم إنهاء البث المباشر — المدة الإجمالية: ${fmtLiveDur(duration)}`, {
          duration: 8000,
        });
      }
    }
    setLiveOpen(false);
  };

  /* ============ مؤشر الليزر للمشرف (طلب المستخدم) ============ */
  /** تشغيل/إيقاف الليزر — والمشرف لما يقفل بنبلغ كل المتصلين نقطة خالص */
  const liveToggleLaser = () => {
    const next = !liveLaserOn;
    setLiveLaserOn(next);
    const engine = liveEngineRef.current;
    if (!next) {
      setLiveLaser(null);
      engine?.sendLaser(0, 0, false);
      toast.info("مؤشر الليزر اتقفل");
    } else {
      toast.info("مؤشر الليزر شغال 🔴 — حرك الموس/الصباع فوق المستند وكل المتصلين ه يشوفوا");
    }
  };

  /* إرسال مكان الصباع للمشرف — throttled ~18fps عشان الشبكة تفضل خفيفة */
  useEffect(() => {
    if (!liveLaserOn) return;
    const content = contentRef.current;
    if (!content) return;
    let last = 0;
    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - last < 55) return;
      last = now;
      const rect = content.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      setLiveLaser({ x, y, on: true });
      liveEngineRef.current?.sendLaser(x, y, true);
    };
    const onLeave = () => {
      setLiveLaser(null);
      liveEngineRef.current?.sendLaser(0, 0, false);
    };
    content.addEventListener("pointermove", onMove, { passive: true });
    content.addEventListener("pointerleave", onLeave);
    return () => {
      content.removeEventListener("pointermove", onMove);
      content.removeEventListener("pointerleave", onLeave);
      liveEngineRef.current?.sendLaser(0, 0, false);
    };
  }, [liveLaserOn]);

  /* رسم نقطة الليزر فوق المستند — المشرف (محلي) والضيف (من البث) بنفس النسب.
   * النقطة بتتحط جوه الورقة نفسها فبتتحرك مع السكرول وتقعد على نفس السطر عند الكل */
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const paper = content.closest(".paper") as HTMLElement | null;
    if (!paper) return;
    const show =
      liveInfo.status === "ready" &&
      !!liveLaser &&
      liveLaser.on &&
      (liveInfo.role === "guest" || liveLaserOn);
    let dot = paper.querySelector<HTMLElement>(".live-laser-dot");
    if (!show) {
      if (dot) dot.remove();
      return;
    }
    if (!dot) {
      dot = document.createElement("div");
      dot.className = "live-laser-dot";
      paper.appendChild(dot);
    }
    const cRect = content.getBoundingClientRect();
    const pRect = paper.getBoundingClientRect();
    dot.style.left = `${cRect.left - pRect.left + liveLaser.x * cRect.width}px`;
    dot.style.top = `${cRect.top - pRect.top + liveLaser.y * cRect.height}px`;
  }, [liveLaser, liveLaserOn, liveInfo.status, liveInfo.role]);

  /* ============ صلاحيات المشرف الفردي والجماعي (طلب المستخدم) ============ */
  const liveGrantPerm = (id: string, kind: LivePermKind) => {
    const engine = liveEngineRef.current;
    if (!engine) return;
    engine.setPerms(id, { [kind]: true } as Partial<LivePerms>);
    setLiveRequests((prev) => prev.filter((r) => !(r.id === id && r.kind === kind)));
    const m = liveInfo.members?.find((x) => x.id === id);
    toast.success(`سماحت لـ${m?.name ?? "العضو"} بـ${LIVE_KIND_LABEL[kind]}`);
  };

  const liveDenyPerm = (id: string, kind: LivePermKind) => {
    setLiveRequests((prev) => prev.filter((r) => !(r.id === id && r.kind === kind)));
  };

  const liveSetPerm = (id: string, kind: LivePermKind, allow: boolean) => {
    const engine = liveEngineRef.current;
    if (!engine) return;
    engine.setPerms(id, { [kind]: allow } as Partial<LivePerms>);
    const m = liveInfo.members?.find((x) => x.id === id);
    if (allow) setLiveRequests((prev) => prev.filter((r) => !(r.id === id && r.kind === kind)));
    toast.success(
      allow
        ? `سماحت لـ${m?.name ?? "العضو"} بـ${LIVE_KIND_LABEL[kind]}`
        : `منعت ${LIVE_KIND_LABEL[kind]} عن ${m?.name ?? "العضو"}`
    );
  };

  const liveSetAll = (kind: LivePermKind, allow: boolean) => {
    const engine = liveEngineRef.current;
    if (!engine) return;
    engine.setAllPerms(kind, allow);
    if (allow) setLiveRequests([]);
    toast.success(
      allow
        ? `سمحت بـ${LIVE_KIND_LABEL[kind]} للكل مرة واحدة`
        : `منعت ${LIVE_KIND_LABEL[kind]} عن الكل مرة واحدة`
    );
  };

  const liveRequestPerm = (kind: LivePermKind) => {
    const engine = liveEngineRef.current;
    if (!engine) return;
    engine.requestPerm(kind);
  };

  /* ============ غرفة الانتظار: قبول / رفض / طرد (طلب المستخدم) ============ */
  const liveApproveJoin = (id: string) => {
    const name = liveJoinReqs.find((r) => r.id === id)?.name ?? "العضو";
    setLiveJoinReqs((prev) => prev.filter((r) => r.id !== id));
    liveEngineRef.current?.approveJoin(id);
    toast.success(`اتقبل دخول ${name} — دخل الغرفة ومشاف المذكرة لايف`);
  };

  const liveRejectJoin = (id: string) => {
    const name = liveJoinReqs.find((r) => r.id === id)?.name ?? "العضو";
    setLiveJoinReqs((prev) => prev.filter((r) => r.id !== id));
    liveEngineRef.current?.rejectJoin(id);
    toast.info(`اترفض دخول ${name} — هيقفل لوحده`);
  };

  const liveKick = (id: string) => {
    const engine = liveEngineRef.current;
    if (!engine) return;
    const m = liveInfo.members?.find((x) => x.id === id);
    engine.kick(id);
    toast.success(`${m?.name ?? "العضو"} اتمطرد من البث — وممنوع يرجع بنفس الاسم`);
  };

  /* ============ تحكم المشرف الإضافي (طلب المستخدم) ============ */
  const liveSetCfg = (patch: Partial<LiveCfg>) => {
    liveEngineRef.current?.setCfg(patch);
    const labels: Record<keyof LiveCfg, string> = {
      chatLocked: "قفل الشات",
      copyBlocked: "منع نسخ النص",
      downloadBlocked: "منع تحميل الملف",
      scrollSync: "مزامنة التمرير",
      nameLocked: "منع تغيير الاسم",
    };
    const k = Object.keys(patch)[0] as keyof LiveCfg;
    toast.success(
      patch[k]
        ? k === "scrollSync"
          ? "مزامنة التمرير اتشغلت — الكل بيتابع ورقتك دلوقتي"
          : `${labels[k]} اتقفل على الضيوف`
        : `${labels[k]} اتفتح للضيوف`
    );
  };

  /* ============ التصويت السريع Quick Poll (طلب المستخدم) ============ */
  const liveStartPoll = (question: string, options: string[]) => {
    const eng = liveEngineRef.current;
    if (!eng) return;
    const out = eng.startPoll(question, options);
    if (out) {
      setLivePoll(out);
      toast.success("التصويت بدأ — الطلبة شايفين السؤال دلوقتي");
    } else {
      toast.error("اكتب السؤال واختيارين على الأقل");
    }
  };

  const liveClosePoll = () => {
    liveEngineRef.current?.closePoll();
  };

  const liveVotePoll = (id: string, idx: number) => {
    const eng = liveEngineRef.current;
    if (!eng) return;
    eng.votePoll(id, idx);
    setLivePoll((prev) => (prev && prev.id === id ? { ...prev, myVote: idx } : prev));
  };

  /* ============ زرار ارفع إيد ✋ (طلب المستخدم) ============ */
  const liveRaiseHand = (up: boolean) => {
    const eng = liveEngineRef.current;
    if (!eng) return;
    eng.setHand(up);
    setLiveHandUp(up);
    toast.success(
      up
        ? "إيدك مرفوعة ✋ — المشرف شايف علامة الإيد جنب اسمك وهيفتحلك المايك"
        : "نزّلت إيدك"
    );
  };

  /* تغيير الاسم أثناء البث — بيمشي للمشرف وممكن يترفض لو مقفول أو محجوز */
  const liveRenameSelf = (name: string) => {
    const eng = liveEngineRef.current;
    if (!eng) return;
    if (isReservedName(name)) {
      toast.error("الاسم ده محجوز للمشرف — اختار اسم تاني");
      return;
    }
    if (eng.renameSelf(name)) {
      toast.success(`اسمك بقى «${name}» — اتحدث عند كل الغرفة`);
    }
  };

  const liveMuteAll = () => {
    liveEngineRef.current?.muteAll();
    toast.success("تم كتم صوت الجميع — كل المايكات اتقفلت عند الضيوف");
  };

  const liveSendChat = (text: string) => {
    liveEngineRef.current?.sendChat(text);
  };

  /* ============ المحادثة الخاصة DM (طلب المستخدم) ============ */
  const liveOpenDm = (member: LiveMember) => {
    setLiveDmWith({ id: member.id, name: member.name });
    setLiveDmUnread((prev) => ({ ...prev, [member.id]: 0 }));
    // فتح الصندوق = قراءة — نبعت إشارة القراءة للراسل فورًا (✓✓ أزرق عنده)
    const ids = (liveDmMsgs[member.id] ?? [])
      .filter((m) => !m.mine && m.status === "delivered")
      .map((m) => m.id);
    if (ids.length) {
      liveEngineRef.current?.markDmRead(member.id, ids);
      setLiveDmMsgs((prev) => ({
        ...prev,
        [member.id]: (prev[member.id] ?? []).map((m) =>
          !m.mine && m.status === "delivered" ? { ...m, status: "read" as const } : m
        ),
      }));
    }
  };

  const liveOpenDmHost = () => {
    const hostId = liveInfo.members?.find((m) => m.host)?.id;
    if (!hostId) return;
    liveOpenDm({
      id: hostId,
      name: "المشرف",
      host: true,
      write: true,
      mic: true,
      cam: true,
      audio: false,
      video: false,
    });
  };

  const liveSendDm = (text: string) => {
    const peer = liveDmWithRef.current;
    if (!peer) return;
    const msg = liveEngineRef.current?.sendDm(peer.id, text);
    if (msg) {
      setLiveDmMsgs((prev) => ({ ...prev, [peer.id]: [...(prev[peer.id] ?? []), msg] }));
    }
  };

  const liveCloseDm = () => setLiveDmWith(null);

  useEffect(() => {
    liveDmWithRef.current = liveDmWith;
  }, [liveDmWith]);

  /* ============ مشاركة الشاشة للمشرف (طلب المستخدم) ============ */
  const liveToggleScreen = async () => {
    const engine = liveEngineRef.current;
    if (!engine || liveInfo.role !== "host") return;
    if (liveScreenActive) {
      engine.stopScreenShare(false);
      toast.success("مشاركة الشاشة اتوقفت");
    } else {
      const ok = await engine.startScreenShare();
      if (ok) {
        toast.success("مشاركة الشاشة بدأت — الطلبة شايفين شاشتك لايف فوق المحرر");
      }
    }
  };

  const liveScreenFullscreen = () => {
    const v = screenVideoRef.current;
    if (v && typeof v.requestFullscreen === "function") {
      void v.requestFullscreen().catch(() => {});
    }
  };

  /* دعم مشاركة الشاشة — بيتكشف مرة واحدة، والموبايلات مبتظهرلهوش الزرار */
  useEffect(() => {
    setScreenSupported(LiveRoomEngine.screenSupported);
  }, []);

  /* ربط ستريم الشاشة بعنصر الفيديو */
  useEffect(() => {
    const v = screenVideoRef.current;
    if (!v) return;
    if (liveScreenStream) {
      if (v.srcObject !== liveScreenStream) v.srcObject = liveScreenStream;
      void v.play().catch(() => {});
    } else {
      v.srcObject = null;
    }
  }, [liveScreenStream]);

  /* ============ زرار المايك والكاميرا في الشريط العلوي (طلب المستخدم) ============
   * الضيف لو المشرف مقدمهوش الإذن — الضغطة بتبعت طلب للمشرف أوتوماتيك */
  const liveToggleMedia = async (kind: "mic" | "cam") => {
    /* حماية من الضغط المتكرر — getUserMedia ممكن ياخد ثانية، ومفيش تعليق ولا ازدواج (طلب المستخدم) */
    if (liveMediaBusyRef.current) return;
    const engine = liveEngineRef.current;
    if (!engine || liveInfo.status !== "ready") return;
    liveMediaBusyRef.current = true;
    try {
    const media = liveInfo.myMedia ?? { audio: false, video: false };
    const perms = liveInfo.perms ?? { write: true, mic: true, cam: true };
    const wantOn = kind === "mic" ? !media.audio : !media.video;
    if (liveInfo.role === "guest" && wantOn && !perms[kind]) {
      engine.requestPerm(kind);
      toast.info(
        kind === "mic"
          ? "بعت طلب المايك للمشرف — أول ما يوافق هينور الزرار"
          : "بعت طلب الكاميرا للمشرف — أول ما يوافق هينور الزرار"
      );
      return;
    }
    const ok = await engine.toggleMedia(kind, wantOn);
    if (ok) {
      toast.success(
        wantOn
          ? `${kind === "mic" ? "المايك" : "الكاميرا"} فتحت — كل الغرفة بتشوفك وتسمعك`
          : `${kind === "mic" ? "المايك" : "الكاميرا"} اتقفلت`
      );
    } else if (wantOn) {
      toast.error(
        `مقدرتش أفتح ${kind === "mic" ? "المايك" : "الكاميرا"} — اسمح للمتصفح بالوصول من إعدادات الموقع`
      );
    }
    } finally {
      liveMediaBusyRef.current = false;
    }
  };

  /* ============ عداد مدة البث — يتزامن مع المشرف (طلب المستخدم) ============
   * بيبدأ مع أول دقيقة للغرفة، والضيف بياخد الوقت الصحيح من إشارة المشرف —
   * اللي يدخل بعد ربع ساعة يشوف 15:00 زي المشرف بالظبط، مش من الصفر */
  useEffect(() => {
    if (liveInfo.status !== "ready" && liveInfo.status !== "waiting") {
      setLiveElapsed(0);
      return;
    }
    const eng0 = liveEngineRef.current;
    if (eng0) setLiveElapsed(eng0.elapsedNow());
    const iv = window.setInterval(() => {
      const eng = liveEngineRef.current;
      if (eng) setLiveElapsed(eng.elapsedNow());
    }, 1000);
    return () => window.clearInterval(iv);
  }, [liveInfo.status]);

  /* ============ منع نسخ النص للضيوف — لما المشرف يفعّله (طلب المستخدم) ============ */
  useEffect(() => {
    const active =
      liveInfo.status === "ready" &&
      liveInfo.role === "guest" &&
      !!liveInfo.cfg?.copyBlocked;
    document.body.classList.toggle("live-nocopy", active);
    if (!active) return;
    let lastTip = 0;
    const block = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - lastTip > 2500) {
        lastTip = now;
        toast.info("نسخ النص متقفل من المشرف", { duration: 2200 });
      }
    };
    document.addEventListener("copy", block, true);
    document.addEventListener("cut", block, true);
    document.addEventListener("contextmenu", block, true);
    return () => {
      document.removeEventListener("copy", block, true);
      document.removeEventListener("cut", block, true);
      document.removeEventListener("contextmenu", block, true);
      document.body.classList.remove("live-nocopy");
    };
  }, [liveInfo.status, liveInfo.role, liveInfo.cfg?.copyBlocked]);

  /* ============ مؤشر الحضور — Page Visibility API (طلب المستخدم) ============
   * فاتح الصفحة = نقطة خضرا — قلب لتاب تاني = صفرا — غادر/قطع = رمادي (من النبض) */
  useEffect(() => {
    if (liveInfo.status !== "ready") return;
    const onVis = () => {
      const eng = liveEngineRef.current;
      if (!eng) return;
      eng.setPresence(document.visibilityState === "visible" ? "active" : "away");
    };
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [liveInfo.status]);

  /* ============ مزامنة التمرير Follow Me (طلب المستخدم) ============
   * المشرف شغّلها؟ سكروله بيتبعت للكل كل 120ms — والضيف التمرير اليدوي بيتقفل عنده */
  useEffect(() => {
    const area = scrollAreaRef.current;
    if (!area || liveInfo.status !== "ready") return;
    const isHost = liveInfo.role === "host";
    const isGuest = liveInfo.role === "guest";
    const syncOn = !!liveInfo.cfg?.scrollSync;
    if (!syncOn) return;
    if (isHost) {
      const onScroll = () => {
        const eng = liveEngineRef.current;
        if (!eng) return;
        const max = area.scrollHeight - area.clientHeight;
        const ratio = max > 0 ? area.scrollTop / max : 0;
        window.clearTimeout(liveScrollTimerRef.current);
        liveScrollTimerRef.current = window.setTimeout(() => {
          eng.sendScroll(ratio);
        }, 120);
      };
      onScroll();
      area.addEventListener("scroll", onScroll, { passive: true });
      return () => {
        area.removeEventListener("scroll", onScroll);
        window.clearTimeout(liveScrollTimerRef.current);
      };
    }
    if (isGuest) {
      // قفل التمرير اليدوي طالما المزامنة شغالة — الورقة بيتحرك بيها المشرف بس
      const block = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
      };
      area.addEventListener("wheel", block, { passive: false });
      area.addEventListener("touchmove", block, { passive: false });
      area.addEventListener("scroll", block, { passive: false });
      return () => {
        area.removeEventListener("wheel", block);
        area.removeEventListener("touchmove", block);
        area.removeEventListener("scroll", block);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveInfo.status, liveInfo.role, liveInfo.cfg?.scrollSync]);

  /* البث اللحظي: أي تعديل محلي بيتجمع debounce 150ms وبيتبعت لكل الغرفة
   * (مطلوب المستخدم: 150ms بالظبط عشان الموبايل ميتهنجش من كل لمسة كيبورد) */
  const broadcastLiveEdit = () => {
    const engine = liveEngineRef.current;
    if (!engine || liveInfo.status !== "ready") return;
    const st = collectLiveState();
    liveLastSentRef.current = st.html;
    engine.broadcastLocal(st);
  };

  /* مستمع الكتابة: بيشتغل بس لما الغرفة شغالة */
  const liveActive = liveInfo.status === "ready";
  useEffect(() => {
    const content = contentRef.current;
    if (!content || !liveActive) return;
    const onInput = () => {
      liveLastEditAtRef.current = Date.now();
      window.clearTimeout(liveSendTimerRef.current);
      liveSendTimerRef.current = window.setTimeout(() => {
        broadcastLiveEdit();
      }, 150);
    };
    content.addEventListener("input", onInput);
    return () => {
      content.removeEventListener("input", onInput);
      window.clearTimeout(liveSendTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveActive, liveInfo.role, liveInfo.mode]);

  /* الزائر اللي المشرف مفتحلهوش الكتابة — الورقة تتقفل عنده (طلب المستخدم)
   * الصلاحيات فردي دلوقتي: بتعتمد على إذن المشرف لكل شخص لوحده */
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const lock =
      liveInfo.status === "ready" &&
      liveInfo.role === "guest" &&
      !liveInfo.perms?.write;
    if (lock) {
      content.contentEditable = "false";
      document.body.classList.add("live-viewing");
    } else {
      if (content.contentEditable === "false") content.contentEditable = "true";
      document.body.classList.remove("live-viewing");
    }
    return () => {
      document.body.classList.remove("live-viewing");
    };
  }, [liveInfo.status, liveInfo.role, liveInfo.perms]);

  /* رابط مباشر للغرفة (؟room=DTU-XXXX) — يفتح الانضمام تلقائي (طلب المستخدم) */
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const room = sp.get("room");
      if (room && isValidRoomCode(room)) {
        const code = normalizeRoomCode(room);
        liveAutoJoinCodeRef.current = code;
        setLiveOpen(true);
        /* نظف الرابط — الريفريش ميجربش الاندماج تاني */
        sp.delete("room");
        const qs = sp.toString();
        window.history.replaceState(
          {},
          "",
          window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash
        );
        /* اندماج تلقائي بعد أول رسم */
        const t = setTimeout(() => {
          liveOnJoin(code);
        }, 400);
        return () => clearTimeout(t);
      }
    } catch {
      /* تجاهل — الرابط مش هيمنع البرنامج من الشغل */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  /* ---------- شريط حجم الخط: حدد الكلام وجرّ الشريط يكبر أو يصغر ----------
   * لو فيه كلام متحدد — الحجم يتطبق على التحده بس، ولو مفيش تحديد —
   * يبقى يكبر ويصغر كل الكلام المكتوب في منطقة الكتابة (طلب المستخدم)،
   * والسحب بيطبّق الحجم على نفس الكلام كل خطوة، والتحديد بيفضل واقف
   * على الكلام نفسه عشان السحب يكمل على طول، والسحب الواحد كله خطوة رجوع واحدة */
  const fontSizeToastRef = useRef(0);
  const toastNoSelectionForSize = () => {
    const now = Date.now();
    if (now - fontSizeToastRef.current < 1600) return;
    fontSizeToastRef.current = now;
    toast.info("الورقة لسه فاضية — اكتب كلام الأول وبعدين كبّر وصغّر براحتك");
  };
  const toastAllForSize = () => {
    const now = Date.now();
    if (now - fontSizeToastRef.current < 2000) return;
    fontSizeToastRef.current = now;
    toast.info("مفيش كلام متحدد — طبّقت الحجم على كل الكلام المكتوب في الورقة");
  };
  const applyFontSizeMain = (px: number, first: boolean): boolean => {
    const content = contentRef.current;
    if (!content) return false;
    /* نطاق التحديد: من النافذة لو لسه موجود، وإلا آخر نطاق محفوظ —
     * من غير ما نسرق الفوكس من الشريط عشان السحب ميبطلش في نص السحب */
    let range: Range | null = null;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && content.contains(sel.anchorNode)) {
      range = sel.getRangeAt(0);
    } else {
      const r = lastRangeRef.current;
      if (r && !r.collapsed && content.contains(r.startContainer)) range = r;
    }
    /* مفيش تحديد؟ يبقى الشريط يكبر ويصغر كل الكلام المكتوب في الورقة (طلب المستخدم) */
    if (!range) {
      const hasText = (content.textContent ?? "").trim().length > 0;
      if (!hasText) return false;
      if (first) pushHistory();
      const touched = applyFontSizeToAllContent(content, px);
      markDirty();
      scheduleRefresh();
      toastAllForSize();
      return touched.length > 0;
    }
    if (first) pushHistory();
    const touched = applyFontSizeInContent(content, range, px);
    /* التحديد يفضل واقف على نفس الكلام بعد التكبير عشان السحب يكمل */
    if (touched.length) {
      try {
        const nr = document.createRange();
        nr.setStartBefore(touched[0]!);
        nr.setEndAfter(touched[touched.length - 1]!);
        lastRangeRef.current = nr;
        const s2 = window.getSelection();
        s2?.removeAllRanges();
        s2?.addRange(nr);
      } catch {
        /* ignore */
      }
    }
    markDirty();
    scheduleRefresh();
    return true;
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
        showHeader: headerVisibleRef.current,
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
        showHeader: headerVisibleRef.current,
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

  /* ---------- تنزيل ملف Word (.docx) — نص وصور قابلين للتعديل في الوورد ---------- */
  const handleDownloadWord = async () => {
    if (downloadingWord) return;
    const isSplit = activePaneRef.current === "split";
    const splitEl = isSplit ? splitApiRef.current?.getContentEl() ?? null : null;
    if (isSplit && !splitEl) {
      toast.info("اختار مستند للنص التاني الأول من القايمة اللي فوق");
      return;
    }
    const contentEl = splitEl ?? contentRef.current;
    const hasImages = !!contentEl?.querySelector("img");
    if (!contentEl || (contentEl.innerText.trim() === "" && !hasImages)) {
      toast.info("المستند فاضي — اكتب حاجة الأول وبعدين نزّل");
      return;
    }
    const docTitle = isSplit ? splitApiRef.current?.getTitle() ?? "" : titleRef.current;
    setDownloadingWord(true);
    try {
      await document.fonts.ready;
      const { exportDocx } = await import("@/lib/docx-export");
      const { blob, fileName } = await exportDocx(contentEl, {
        title: docTitle,
        showHeader: headerVisibleRef.current,
        now: new Date(),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast.success(
        `نزل ملف الـ Word على جهازك ✅ (${fileName}) — افتحه في الوورد وعدّل النص والصور زي ما تحب`,
        { duration: 5000 }
      );
    } catch (err) {
      console.error(err);
      toast.error("معرفتش أعمل ملف الـ Word دلوقتي — جرب تاني");
    } finally {
      setDownloadingWord(false);
    }
  };

  /* ---------- تنزيل ملف PowerPoint (.pptx) — شرائح نص وصور ---------- */
  const handleDownloadPptx = async () => {
    if (downloadingPptx) return;
    const isSplit = activePaneRef.current === "split";
    const splitEl = isSplit ? splitApiRef.current?.getContentEl() ?? null : null;
    if (isSplit && !splitEl) {
      toast.info("اختار مستند للنص التاني الأول من القايمة اللي فوق");
      return;
    }
    const contentEl = splitEl ?? contentRef.current;
    const hasImages = !!contentEl?.querySelector("img");
    if (!contentEl || (contentEl.innerText.trim() === "" && !hasImages)) {
      toast.info("المستند فاضي — اكتب حاجة الأول وبعدين نزّل");
      return;
    }
    const docTitle = isSplit ? splitApiRef.current?.getTitle() ?? "" : titleRef.current;
    setDownloadingPptx(true);
    const PROG_ID = "pptx-progress";
    try {
      await document.fonts.ready;
      const paper = (contentEl?.closest(".paper") as HTMLElement | null) ?? null;
      const { exportPptx } = await import("@/lib/pptx-export");
      const { blob, fileName } = await exportPptx(contentEl, {
        title: docTitle,
        showHeader: headerVisibleRef.current,
        now: new Date(),
        paperW: paper?.clientWidth || paperWRef.current || undefined,
        onProgress: (done, total) => {
          toast.loading(`بجهّز شرائح الـ PowerPoint... ${done} من ${total}`, {
            id: PROG_ID,
            duration: Infinity,
          });
        },
      });
      toast.dismiss(PROG_ID);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast.success(
        `نزل ملف الـ PowerPoint على جهازك ✅ (${fileName}) — كل صفحة شريحة كاملة بتبان زي الملف بالمللي: المعادلات والكلام والصور مفيش فيهم أي حاجة مكسورة`,
        { duration: 5000 }
      );
    } catch (err) {
      toast.dismiss(PROG_ID);
      console.error(err);
      toast.error("معرفتش أعمل ملف الـ PowerPoint دلوقتي — جرب تاني");
    } finally {
      setDownloadingPptx(false);
    }
  };

  /* ---------- تحميل كصفحة ويب (.html) — الملخص كله صفحة تفاعلية في ملف واحد ----------
   * بس أول بيفتح خانة باسورد اختيارية: لو كتبت باسورد الملف يتشفر
   * وما يتفتحش غير بالباسورد (طلب المستخدم) */
  const handleDownloadHtml = async (password?: string) => {
    if (downloadingHtml) return;
    const isSplit = activePaneRef.current === "split";
    const splitEl = isSplit ? splitApiRef.current?.getContentEl() ?? null : null;
    if (isSplit && !splitEl) {
      toast.info("اختار مستند للنص التاني الأول من القايمة اللي فوق");
      return;
    }
    const contentEl = splitEl ?? contentRef.current;
    const hasImages = !!contentEl?.querySelector("img");
    if (!contentEl || (contentEl.innerText.trim() === "" && !hasImages)) {
      toast.info("المستند فاضي — اكتب حاجة الأول وبعدين نزّل");
      return;
    }
    const docTitle = isSplit ? splitApiRef.current?.getTitle() ?? "" : titleRef.current;
    setDownloadingHtml(true);
    try {
      const { buildStandaloneHtml } = await import("@/lib/html-export");
      const { blob, fileName } = await buildStandaloneHtml(contentEl, {
        title: docTitle,
        showHeader: headerVisibleRef.current,
        password: (password ?? "").trim() || undefined,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast.success(
        password
          ? `صفحة الويب نزلت محمية بكلمة سر (${fileName}) — أي حد يفتحها هيتطلب الباسورد الأول`
          : `صفحة الويب نزلت على جهازك (${fileName}) — بتفتح من غير نت خالص وعلى الموبايل والكمبيوتر`,
        { duration: 6000 }
      );
    } catch (err) {
      console.error(err);
      toast.error("معرفتش أعمل صفحة الويب دلوقتي — جرب تاني");
    } finally {
      setDownloadingHtml(false);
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
        showHeader: headerVisibleRef.current,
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
          // نفس تصليح هامش لزقة الصور القديم في فتح النص التاني كمان
          const floatFixed = normalizeLegacyFloatMargins(content);
          const dupes =
            removeLegacyDuplicateImages(content) + removeAdjacentDuplicateImages(content);
          const badges = content.querySelectorAll(".pdf-num");
          badges.forEach((n) => n.remove());
          // ومربعات الكتابة القديمة تحت الصور → فقرة كتابة عادية تحت الصورة
          const migratedNotes = migrateImageNotesToParagraphs(content);
          if (dupes > 0 || badges.length > 0 || stripped > 0 || migratedNotes > 0 || floatFixed > 0) {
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

  /* رابط مستند محفوظ (?doc=doc-xxx) — جاي من زرار «حفظ في التطبيق» في صفحة
   * قراءة الـQR: القارئ حفظ نسخة في «مستنداتي» والمحرر بيتفتح عليها مباشرة
   * عشان يعدل فيها (طلب المستخدم) */
  const openDocParamRef = useRef(false);
  useEffect(() => {
    if (openDocParamRef.current) return;
    try {
      const sp = new URLSearchParams(window.location.search);
      const docId = sp.get("doc");
      if (!docId) return;
      openDocParamRef.current = true;
      // نظّف الرابط — الريفريش ميفتحش المستند تاني من غير طلب
      sp.delete("doc");
      const qs = sp.toString();
      window.history.replaceState(
        {},
        "",
        window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash
      );
      // نستنى لحد ما المحرر يخلص تحميله الأولي وبعدين نفتح المستند المحفوظ
      const t = setTimeout(() => {
        openDocById(docId);
        toast.success("الملخص اتحفظ في «مستنداتي» واتفتح هنا — عدّل براحتك ✅");
      }, 700);
      return () => clearTimeout(t);
    } catch {
      /* تجاهل — الرابط مش هيمنع البرنامج من الشغل */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openDocById]);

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

  /* ---------- مفتاح توقيع الملفات المنزلة ---------- */
  useEffect(() => {
    // بعد التركيب — القيمة الحقيقية من التخزين المحلي (عشان ما نكسرش الـhydration)
    setSigEnabled(isExportSignatureEnabled());
  }, []);

  const toggleSignature = () => {
    const next = !sigEnabled;
    setSigEnabled(next);
    setExportSignatureEnabled(next);
    toast.success(
      next
        ? "التوقيع رجع — هيظهر تحت في أي ملف بينزل (PDF/متواصل/Word/PowerPoint/صفحة الويب)"
        : "التوقيع اتشال — الملفات اللي بتنزل من غير التوقيع خالص"
    );
  };

  /* ---------- تثبيت التطبيق (PWA) — بيظهر لما الجهاز يدعم التثبيت ---------- */
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as unknown as { prompt: () => void });
    };
    const onInstalled = () => {
      setInstallEvt(null);
      setIsStandalone(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    try {
      setIsStandalone(
        window.matchMedia("(display-mode: standalone)").matches ||
          (window.navigator as Navigator & { standalone?: boolean }).standalone === true
      );
    } catch {
      /* ignore */
    }
    // تسخين مكتبات التصدير عشان أول تحميل ما يعلقش
    const warm = setTimeout(() => {
      void import("@/lib/html-export").catch(() => {});
      void import("@/lib/qr-share").catch(() => {});
    }, 1800);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      clearTimeout(warm);
    };
  }, []);

  const onInstallClick = async () => {
    if (!installEvt) {
      toast.info(
        "التثبيت بيتفتح من المتصفح نفسه — على الموبايل: قايمة كروم ← «تثبيت التطبيق»، وعلى الكمبيوتر: أيقونة التثبيت جنب عنوان التبويبة",
        { duration: 7000 }
      );
      return;
    }
    try {
      installEvt.prompt();
    } catch {
      /* ignore */
    }
    setInstallEvt(null);
  };

  /* ---------- QR تثبيت التطبيق — زرار في القائمة الرئيسية (طلب المستخدم) ----------
   * كود كبير لرابط التطبيق مع (?install=1) — اللي يمسحه بكاميرا الموبايل
   * أو اللابتوب هيفتح البرنامج على طول بنافذة التثبيت الفورية (beforeinstallprompt)
   * وينزل التطبيق بضغطة واحدة — مكتبة qrcode المدمجة (أخف وأسرع من CDN) */
  const openInstallQr = async () => {
    setInstallQrOpen(true);
    if (installQrUrl) return;
    try {
      const QR = await import("qrcode");
      const url = `${window.location.origin}/?install=1`;
      const data = await QR.toDataURL(url, {
        width: 320,
        margin: 1,
        color: { dark: "#2e1065", light: "#ffffff" },
      });
      setInstallQrUrl(data);
    } catch {
      /* QR فشل — الرابط شغال والمستخدم يقدر ينسخه */
    }
  };

  const copyInstallLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?install=1`);
      toast.success("رابط التثبيت اتنسخ — ابعته لزمايلك");
    } catch {
      toast.error("معرفش أنسخ — انسخ الرابط بإيدك");
    }
  };

  /* ---------- مشاركة التطبيق — ابعت الرابط لزمايلك (طلب المستخدم) ----------
   * دوسة واحدة بتفتح قايمة المشاركة على الموبايل واللابتوب (Web Share API)،
   * ولو الجهاز مش بيدعم المشاركة بننسخ الرابط ونطلع رسالة «تم نسخ رابط التطبيق» */
  const shareAppAction = async () => {
    const url = `${window.location.origin}${window.location.pathname}`;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({
          title: "Notes — محرر الملخصات",
          text: "جرّب برنامج Notes — محرر ملخصات شيك يشتغل على الموبايل والكمبيوتر:",
          url,
        });
        return; // قايمة المشاركة اتفتحت والمستخدم بعت الرابط
      }
      throw new Error("share-unsupported");
    } catch (err) {
      /* المستخدم قفل قايمة المشاركة من غير ما يبعت — مفيش رسالة ولا نسخ */
      if ((err as DOMException | undefined)?.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(url);
        toast.success("تم نسخ رابط التطبيق — ابعته لزمايلك");
      } catch {
        /* النسخ ممكن يفشل على المتصفحات القديمة — بنورّي الرابط للمستخدم ينسخه بإيده */
        window.prompt("انسخ الرابط ده وابعته لزمايلك:", url);
      }
    }
  };

  /* ---------- QR Code واحد بس — الطريق النهائي بطلب المستخدم ----------
   * «ارفع محتوى المحرر بالكامل (نصوص وألوان وصور وجداول) على خدمة تخزين
   *  سحابية مجانية بدون تسجيل، وخد رابط قصير (ID صغير)، وحطه جوه رابط
   *  موقعي (#p=..&u=..) وحوله لصورة QR واحدة بس» — واللي يمسح الكود
   * بيفتح صفحة /r وبتسحب المحتوى من السحابة وتعرضه بنفس الخط والألوان
   * والتنسيق مهما كان حجم الملخص. لو السحابة فشلت بنرجع للضغط المحلي. */
  const openQrDialog = () => {
    const c = contentRef.current;
    const text = (c?.innerText ?? "").replace(/\u200b/g, "").trim();
    if (!text) {
      toast.info("المحرر فاضي — اكتب حاجة الأول وبعدين دوس QR Code");
      return;
    }
    setQrOpen(true);
    setQrBusy(true);
    setQrDataUrl("");
    setQrTooBig(false);
    setQrHadImages(false);
    setQrPacked(false);
    void (async () => {
      try {
        const [
          { default: QR },
          {
            compactHtmlForShare,
            shrinkShareImages,
            buildCloudShareUrl,
            buildQrPayload,
            buildQrShareUrl,
          },
        ] = await Promise.all([import("qrcode"), import("@/lib/qr-share")]);

        /* المحتوى كامل بالصور — لو حجمه كبير بنضغط الصور على مراحل
         * عشان الرفع يبقى سريع وينجح مهما كان حجم الملخص وعدد الصور
         * (طلب المستخدم: «عاوز QR يشتغل مهما كان حجم وكتر الكلام والصور») */
        const { html, hadImages } = compactHtmlForShare(c as HTMLElement, true);
        setQrHadImages(hadImages);
        const mkPayload = (h: string) =>
          JSON.stringify({ t: (titleRef.current || "").slice(0, 140), h });
        let payloadJson = mkPayload(html);
        if (payloadJson.length > 1_500_000) {
          payloadJson = mkPayload(await shrinkShareImages(html, { maxW: 820, quality: 0.72 }));
        }
        if (payloadJson.length > 4_000_000) {
          payloadJson = mkPayload(await shrinkShareImages(html, { maxW: 640, quality: 0.55 }));
        }
        if (payloadJson.length > 8_000_000) {
          payloadJson = mkPayload(await shrinkShareImages(html, { maxW: 480, quality: 0.42 }));
        }

        /* الطريق الأساسي: رفع سحابي ← رابط قصير جداً ← كود واحد */
        let url = "";
        try {
          const res = await fetch("/api/paste", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: payloadJson }),
          });
          const obj = (await res.json()) as {
            ok?: boolean;
            p?: string;
            u?: string;
          };
          if (obj?.ok && obj.p && obj.u) url = buildCloudShareUrl(obj.p, obj.u);
        } catch {
          /* السحابة مش متاحة — بنقع تحت للطريق الاحتياطي */
        }

        /* الطريق الاحتياطي: الضغط جوه الرابط نفسه (lz-string) — كود واحد برضه */
        if (!url) {
          const { html: packedHtml } = compactHtmlForShare(c as HTMLElement, false);
          const encoded = buildQrPayload(titleRef.current, packedHtml);
          url = buildQrShareUrl(encoded);
          setQrPacked(true);
          /* حدود الـQR الفيزيائية — لو الرابط المضغوط نفسه أطول من كده نعرض تنبيه */
          if (url.length > 2200) {
            setQrTooBig(true);
            return;
          }
        }

        const dataUrl = await QR.toDataURL(url, {
          width: 780,
          margin: 2,
          errorCorrectionLevel: "L",
          color: { dark: "#0f0f14", light: "#ffffff" },
        });
        setQrDataUrl(dataUrl);
      } catch (err) {
        console.error(err);
        setQrTooBig(true);
      } finally {
        setQrBusy(false);
      }
    })();
  };

  /* ---------- الكتابة بالصوت — الكلام بيتكتب لوحده مكان مؤشر الكتابة ----------
   * الكلام السريع كان بيتأخر وبيقف (مشكلة المستخدم) — الحل:
   * 1) النتايج الوسيطة (interim) بتتكتب في مكان المؤشر فورًا وبتتحدّث لحظة بلحظة
   *    فالمستخدم بيشوف الكلام بيتكتب معاه لايف، ولما النتيجة تثبت بتتبدل بالنص النهائي
   * 2) كروم بيقفل التسجيل لو صمت شويه أو الشبكة خطت — بنرجّعه شغال تلقائي
   *    بعد مهلة صغيرة (والمحاولة بتعيد نفسها لو حصل سباق في التشغيل) */
  const interimNodeRef = useRef<Text | null>(null);

  const caretAfterNode = (node: Node) => {
    const sel = window.getSelection();
    if (!sel) return;
    const r = document.createRange();
    r.setStartAfter(node);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  };

  /* النص الوسيط المعلّق بيثبت مكانه — المؤشر بيجي بعده عشان الكلام الجاي يكمل مكانه */
  const commitInterimNode = () => {
    const node = interimNodeRef.current;
    interimNodeRef.current = null;
    if (node && node.isConnected) caretAfterNode(node);
  };

  const insertDictated = (text: string) => {
    const c = contentRef.current;
    if (!c) return;
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !c.contains(sel.anchorNode)) {
      // مفيش مؤشر جوه المحرر — بنحطه في آخر المحتوى عشان الكلام يجي في مكانه الطبيعي
      const r = document.createRange();
      r.selectNodeContents(c);
      r.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(r);
    }
    const t = text.replace(/\s+/g, " ").trim();
    if (!t) return;
    const ok = document.execCommand("insertText", false, ` ${t} `);
    if (!ok) {
      const r2 = window.getSelection()?.getRangeAt(0);
      if (r2) {
        r2.deleteContents();
        r2.insertNode(document.createTextNode(` ${t} `));
        r2.collapse(false);
      }
    }
    markDirty();
  };

  /* الكتابة اللايفة للنتيجة الوسيطة — عقدة نص بتتحدّث في نفس المكان كل ثانية */
  const updateInterim = (interim: string) => {
    const c = contentRef.current;
    if (!c) return;
    let node = interimNodeRef.current;
    const sel = window.getSelection();
    if (!sel) return;
    if (!node || !node.isConnected) {
      restoreSelection();
      if (sel.rangeCount === 0 || !c.contains(sel.anchorNode)) {
        const r = document.createRange();
        r.selectNodeContents(c);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      const range = sel.getRangeAt(0);
      range.deleteContents();
      node = document.createTextNode(" ");
      range.insertNode(node);
      interimNodeRef.current = node;
    }
    node.textContent = ` ${interim.trim()} `;
    caretAfterNode(node);
  };

  const stopDictation = (quiet = false) => {
    commitInterimNode();
    micActiveRef.current = false;
    const rec = micRef.current;
    micRef.current = null;
    try {
      rec?.stop();
    } catch {
      /* ignore */
    }
    setMicActive(false);
    markDirty();
    if (!quiet) toast.info("قفّلنا الكتابة بالصوت");
  };

  const toggleDictation = () => {
    if (micActiveRef.current) {
      stopDictation();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast.error(
        "المتصفح ده مش بيدعم الكتابة بالصوت — افتح البرنامج في Chrome أو Edge (وعلى الموبايل: كروم)"
      );
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = "ar-EG";
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        let finalText = "";
        let interimText = "";
        for (let i = e.resultIndex; i < e.results.length; i += 1) {
          const item = e.results[i];
          if (!item) continue;
          if (item.isFinal) finalText += item[0]?.transcript ?? "";
          else interimText += item[0]?.transcript ?? "";
        }
        if (finalText.trim()) {
          // النص الوسيط اللي كان مكتوب لايف بيتبدل بالنص النهائي نفسه — من غير تكرار
          const node = interimNodeRef.current;
          if (node && node.isConnected) {
            interimNodeRef.current = null;
            node.textContent = ` ${finalText.replace(/\s+/g, " ").trim()} `;
            caretAfterNode(node);
            markDirty();
          } else {
            insertDictated(finalText);
          }
        } else if (interimText.trim()) {
          updateInterim(interimText);
        }
      };
      rec.onerror = (e) => {
        const err = e.error;
        if (err === "not-allowed" || err === "service-not-allowed") {
          toast.error("المايك مش مسموح — اسمح للبرنامج يستخدم المايك من إعدادات المتصفح");
          stopDictation(true);
        } else if (err === "audio-capture") {
          toast.error("مفيش مايك متوصل — اتأكد إن الجهاز فيه مايك شغال");
          stopDictation(true);
        }
        // no-speech / network / aborted: onend بيرجّع التسجيل لوحده — الكلام ما بيقفش
      };
      rec.onend = () => {
        // كروم بيقفل التسجيل لو صمت شويه أو الشبكة خطت — بنرجّعه بعد مهلة صغيرة
        // عشان المحرك يخلق، ولو حصل سباق في التشغيل بنحاول تاني تلقائي
        if (!micActiveRef.current || micRef.current !== rec) return;
        const retry = (delay: number) => {
          setTimeout(() => {
            if (!micActiveRef.current || micRef.current !== rec) return;
            try {
              rec.start();
            } catch {
              if (delay < 700) retry(delay + 250);
            }
          }, delay);
        };
        retry(250);
      };
      micRef.current = rec;
      micActiveRef.current = true;
      setMicActive(true);
      rec.start();
      toast.success("الكتابة بالصوت شغالة — اتكلم عادي، ودوس المايك تاني تقفلها");
    } catch {
      toast.error("معرفتش أفتح المايك — اتأكد إن المايك شغال وجرب تاني");
    }
  };

  /* ---------- التسجيل الصوتي بيتنزل ملف على الجهاز (طلب المستخدم) ---------- */
  const stopAudioRecording = () => {
    const rec = audioRecRef.current;
    audioRecRef.current = null;
    setAudioActive(false);
    try {
      rec?.stop(); // الملف بيتنزل في onstop
    } catch {
      /* ignore */
    }
  };

  const startAudioRecording = async () => {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      toast.error("المتصفح ده مش بيدعم التسجيل الصوتي — افتح البرنامج في Chrome أو Edge");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      audioChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        audioStreamRef.current = null;
        const blob = new Blob(audioChunksRef.current, { type: mime });
        if (blob.size === 0) {
          toast.error("التسجيل طلع فاضي — جرب تاني");
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const d = new Date();
        const two = (n: number) => String(n).padStart(2, "0");
        const ext = mime === "audio/mp4" ? "m4a" : "webm";
        a.href = url;
        a.download = `تسجيل صوتي ${two(d.getDate())}-${two(d.getMonth() + 1)}-${d.getFullYear()} ${two(d.getHours())}-${two(d.getMinutes())}.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast.success("التسجيل خلص ونزل في التنزيلات على جهازك");
      };
      rec.start();
      audioRecRef.current = rec;
      audioStreamRef.current = stream;
      setAudioActive(true);
      toast.success("التسجيل شغال — اتكلم عادي، ودوس المايك تاني يقف وينزل الملف");
    } catch {
      toast.error("معرفتش أفتح المايك — اسمح للبرنامج يستخدم المايك وجرب تاني");
    }
  };

  /* دوسة المايك: لو الكتابة بالصوت شغالة تقفلها، ولو التسجيل شغال يقفه وينزّل الملف،
   * ولو مفيش حاجة شغالة تفتح القايمة بالخيارين (طلب المستخدم) */
  const onMicButton = () => {
    if (micActiveRef.current) {
      stopDictation();
      return;
    }
    if (audioActive) {
      stopAudioRecording();
      return;
    }
    const r = micMenuBtnRef.current?.getBoundingClientRect();
    if (r)
      setMicMenuPos({
        top: r.bottom + 8,
        /* القايمة عرضها 256px — بنقيّد المكان عشان ماتخرجش بره الشاشة على الموبايل */
        right: Math.max(
          8,
          Math.min(window.innerWidth - r.right, window.innerWidth - 264)
        ),
      });
    setMicMenuOpen(true);
  };

  // قايمة المايك بتقفل لو دوست بره عليها
  useEffect(() => {
    if (!micMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && micMenuBtnRef.current?.contains(t)) return;
      const panel = document.getElementById("mic-menu-panel");
      if (panel && t && panel.contains(t)) return;
      setMicMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [micMenuOpen]);

  /* ---------- كشف الموبايل + الكيبورد المفتوحة (الأداء على التلفون) ----------
   * الموبايل = لمس أو شاشة صغيرة. الكيبورد المفتوحة بنتابعها بـvisualViewport:
   * لما ارتفاع الشاشة المرئي يقل جامد يبقى المستخدم بيكتب — وقتها بنأجّل
   * الشغل التقيل (بناء صفحات الـPDF والحفظ) لحد ما يقفل الكيبورد */
  useEffect(() => {
    const upd = () => {
      mobileRef.current =
        window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 640;
    };
    upd();
    window.addEventListener("resize", upd);
    return () => window.removeEventListener("resize", upd);
  }, []);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const upd = () => {
      kbOpenRef.current = vv.height < window.innerHeight * 0.78;
    };
    upd();
    vv.addEventListener("resize", upd);
    return () => vv.removeEventListener("resize", upd);
  }, []);

  /* درج «كل الأدوات» بيقفل بـEscape — والضغط على الخلفية بيقيقه من JSX */
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  // لو الصفحة اتقفلت والمايك لسه شغال — بنقفل كل حاجة نضيف
  useEffect(() => {
    return () => {
      try {
        audioRecRef.current?.stop();
      } catch {
        /* ignore */
      }
      audioStreamRef.current?.getTracks().forEach((t) => t.stop());
      try {
        micRef.current?.abort();
      } catch {
        /* ignore */
      }
      micActiveRef.current = false;
    };
  }, []);

  /* ---------- misc UI handlers ---------- */
  const onInput = (e?: React.FormEvent<HTMLDivElement>) => {
    const content = contentRef.current;
    /* Enter بيقسّم الفقرة وبيورّث قفل الاتجاه للنص الجديد — بنفك القفل
     * فورًا بشكل متزامن عشان الكتابة السريعة بعد Enter ما ترثش اتجاه غلط */
    if (content && (e?.nativeEvent as InputEvent | undefined)?.inputType === "insertParagraph") {
      resetDirsForParagraphSplit(content);
    }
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
  /* قايمة «كل الأدوات» — درج جانبي بيفتح من الشمال زي قايمة مستنداتي بالظبط
   * (طلب المستخدم) — وكل أيقونة جواه بلاطة بلون مختلف وشكل شيك جدًا */
  const openMoreMenu = (target: "main" | "split") => {
    setMoreTarget(target);
    setMoreOpen(true);
  };

  const mlbl = (t: "main" | "split", s: string) => (t === "main" ? s : `${s} — النص التاني`);

  const moreSec = (title: string, items: React.ReactNode) => (
    <div key={title} className="more-sec">
      <span className="more-sec-title">{title}</span>
      {items}
    </div>
  );

  /* بند في الدرج — أيقونة جوه بلاطة ملونة (كل أداة بلون مختلف — طلب المستخدم) */
  const moreItem = (
    key: string,
    Icon: React.ComponentType<{ className?: string }>,
    label: string,
    onClick: () => void,
    o?: { danger?: boolean; active?: boolean; disabled?: boolean; color?: string }
  ) => (
    <button
      key={key}
      type="button"
      role="menuitem"
      disabled={o?.disabled}
      onClick={() => {
        setMoreOpen(false);
        onClick();
      }}
      className={`more-item${o?.danger ? " danger" : ""}${o?.active ? " active" : ""}`}
    >
      <span className={`mi-ic mi-${o?.color ?? "violet"}`} aria-hidden>
        <Icon className="h-4 w-4" />
      </span>
      <span className="flex-1 text-start">{label}</span>
      {o?.active && <span className="more-dot" aria-hidden />}
    </button>
  );

  const moreMenuBody = (t: "main" | "split") => {
    const isM = t === "main";
    /* الضيف والمشرف قفل عليه التحميل والنسخ — التحكم الإضافي (طلب المستخدم) */
    const guestNoDownload =
      liveInfo.status === "ready" &&
      liveInfo.role === "guest" &&
      !!liveInfo.cfg?.downloadBlocked;
    const guestNoCopy =
      liveInfo.status === "ready" &&
      liveInfo.role === "guest" &&
      !!liveInfo.cfg?.copyBlocked;
    return (
      <>
        {isM && (
          <div className="more-info">
            <Images className="h-3.5 w-3.5 text-violet-600" aria-hidden />
            <span>ملصوقة</span>
            <span className="more-pill">{imgCounts.pasted}</span>
            <span className="h-3 w-px bg-zinc-200" aria-hidden />
            <span>PDF</span>
            <span className="more-pill">{imgCounts.fromPdf}</span>
          </div>
        )}
        {moreSec("التصدير", guestNoDownload ? (
          <div className="more-locked-note">التحميل والمعاينة متقفلين من المشرف — الاستماع والكتابة بس</div>
        ) : (
          <>
            {moreItem("pdf", Download, mlbl(t, "تنزيل PDF"), () => {
              setActivePaneSafe(t);
              void handleDownload();
            }, { color: "rose", disabled: downloading })}
            {moreItem("cont", ArrowDownToLine, mlbl(t, "نزّل متواصل بدون فواصل"), () => {
              setActivePaneSafe(t);
              void handleDownloadContinuous();
            }, { color: "sky", disabled: downloadingCont || downloading })}
            {moreItem("word", FileText, mlbl(t, "نزّل Word"), () => {
              setActivePaneSafe(t);
              void handleDownloadWord();
            }, { color: "indigo", disabled: downloadingWord || downloadingPptx || downloadingCont || downloading })}
            {moreItem("pptx", Presentation, mlbl(t, "نزّل PowerPoint"), () => {
              setActivePaneSafe(t);
              void handleDownloadPptx();
            }, { color: "amber", disabled: downloadingPptx || downloadingWord || downloadingCont || downloading })}
            {moreItem("sig", Signature, sigEnabled ? "شيل توقيع الملفات المنزلة" : "رجّع توقيع الملفات المنزلة", toggleSignature, { color: "fuchsia", active: sigEnabled })}
            {moreItem("prev", Eye, mlbl(t, "معاينة شكل PDF النهائي"), () => {
              setActivePaneSafe(t);
              void openPreview();
            }, { color: "cyan" })}
          </>
        ))}
        {moreSec("أدوات الكتابة", (
          <>
            {!guestNoCopy && moreItem("copy", Copy, mlbl(t, "نسخ كل حاجة — الكلام والمعادلات والصور"), () =>
              void copyAll(isM ? contentRef.current : splitApiRef.current?.getContentEl() ?? null), { color: "violet" })}
            {moreItem("font1", Sparkles, mlbl(t, "الخط المنسق — عناوين واضحة ونص مرتب شيك"), () => improveFontAction(t), { color: "emerald" })}
            {moreItem("font2", Undo2, mlbl(t, "الخط الأصلي — رجّع خط الكلام الملصوق"), () => restoreOriginalFontAction(t), { color: "teal" })}
            {moreItem("enhance", Wand2, mlbl(t, "تحسين الصور — كل صور الملف تلقائيًا بجودة عالية جدًا"), () => { void enhanceImagesAction(t); }, { color: "fuchsia" })}
            {isM && moreItem("split", Columns2, splitOpen ? "اقفل وضع الانقسام" : "وضع الانقسام — ملفين جنب بعض", toggleSplit, { color: "orange", active: splitOpen })}
            {isM && moreItem("hdr", headerVisible ? EyeOff : Eye, headerVisible ? "اخفي مربع العنوان والتاريخ" : "اظهر مربع العنوان والتاريخ", toggleHeaderVisible, { color: "blue", active: headerVisible })}
            {moreItem("erase", Eraser, mlbl(t, "مسح كل المحتوى"), () => clearAll(t), { color: "red", danger: true })}
          </>
        ))}
        {moreSec("مشاركة وأدوات", (
          <>
            {moreItem("mic", audioActive ? AudioLines : Mic, micActive ? "قفل الكتابة بالصوت" : audioActive ? "قف التسجيل وانزّل الملف" : "المايك — اكتب بصوتك أو سجّل", onMicButton, { color: "pink", active: micActive || audioActive })}
            {moreItem("conv", RefreshCw, "حوّل الملفات — أي ملف لأي صيغة", () => setConvOpen(true), { color: "lime" })}
            {moreItem("liveroom", RadioIcon, "غرفة مشتركة — بث مباشر لزملائك", () => setLiveOpen(true), { color: "rose" })}
          </>
        ))}
        {moreSec("البرنامج", (
          <>
            {!isStandalone && moreItem("install", Download, "تثبيت التطبيق — يشتغل من غير نت", onInstallClick, { color: "green" })}
            {moreItem("qrinstall", QrCode, "QR تثبيت التطبيق — امسحه من موبايل تاني ونزّله بضغطة", () => void openInstallQr(), { color: "violet" })}
            {moreItem("shareapp", Share2, "مشاركة التطبيق — ابعت الرابط لزمايلك", () => void shareAppAction(), { color: "sky" })}
            {moreItem("full", isFullscreen ? Minimize2 : Maximize2, isFullscreen ? "الخروج من ملء الشاشة" : "ملء الشاشة", toggleFullscreen, { color: "slate" })}
          </>
        ))}
      </>
    );
  };
  /* ---------- الشريط الكامل بكل الأدوات — بيرندر مرة لكل ملف ----------
   * في وضع الانقسام بيظهر مرتين: مرة فوق الورقة الرئيسية ومرة فوق ورقة النص التاني،
   * وكل شريط بيشتغل على الملف اللي واقف فوقه على طول — مفيش «نص نشط» ولا لغبطة:
   * الشريط اللي تحت الورقة ده ده شريطها هي، بكل أداة من أدواته كاملة */
  /* زراير A- / A+ — تكبير وتصغير الخط خطوة خطوة على الكلام المحدد (طلب المستخدم) */
  const bumpFontSize = (d: number, t: "main" | "split") => {
    const px = Math.min(48, Math.max(8, fontSizeVal + d));
    setFontSizeVal(px);
    const ok = t === "main"
      ? applyFontSizeMain(px, true)
      : (splitApiRef.current?.applyFontSize(px, true) ?? false);
    if (!ok) toastNoSelectionForSize();
    if (t === "main") settleHistory();
  };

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

        {/* المعادلات — من الأدوات الثابتة في الشريط (طلب المستخدم) */}
        <div className={chip}>
          {fmtBtn(Sigma, lbl("تحويل المعادلات للشكل الطبيعي"), () => convertAllEquations(target), undefined, "amber")}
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
          {/* شريط حجم الخط — حدد الكلام بالماوس وجرّ الشريط يكبر أو يصغر على طول،
           * وكل شريط بيشتغل على الملف اللي واقف فوقه زي باقي الأدوات */}
          <span
            dir="ltr"
            title={lbl("حجم الخط — حدد الكلام وجرّ الشريط أو استخدم A- / A+")}
            className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-1.5 ring-1 ring-zinc-200 shadow-sm"
          >
            <button
              type="button"
              title={lbl("صغّر الخط")}
              aria-label={lbl("صغّر الخط")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => bumpFontSize(-1, target)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-[11px] font-black text-zinc-600 transition hover:bg-violet-100 hover:text-violet-700"
            >
              A-
            </button>
            <input
              type="range"
              min={8}
              max={48}
              step={1}
              value={fontSizeVal}
              aria-label={lbl("حجم الخط")}
              className="w-14 cursor-pointer accent-violet-600 sm:w-20"
              onPointerDown={(e) => {
                e.stopPropagation();
                setActivePaneSafe(target);
                fontSizeDragRef.current = false;
              }}
              onChange={(e) => {
                const px = Number(e.currentTarget.value);
                setFontSizeVal(px);
                const first = !fontSizeDragRef.current;
                fontSizeDragRef.current = true;
                const ok =
                  target === "main"
                    ? applyFontSizeMain(px, first)
                    : (splitApiRef.current?.applyFontSize(px, first) ?? false);
                if (!ok) toastNoSelectionForSize();
              }}
              onPointerUp={() => {
                fontSizeDragRef.current = false;
                if (target === "main") settleHistory();
              }}
              onKeyUp={() => {
                fontSizeDragRef.current = false;
                if (target === "main") settleHistory();
              }}
            />
            <button
              type="button"
              title={lbl("كبّر الخط")}
              aria-label={lbl("كبّر الخط")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => bumpFontSize(1, target)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-[11px] font-black text-zinc-600 transition hover:bg-violet-100 hover:text-violet-700"
            >
              A+
            </button>
            <span className="min-w-[22px] rounded-full bg-gradient-to-l from-violet-600 to-fuchsia-600 px-1.5 py-0.5 text-center text-[10.5px] font-black leading-4 text-white shadow-sm">
              {fontSizeVal}
            </span>
          </span>
        </div>

        {/* رفع الملف — من الأدوات الثابتة في الشريط — أي ملف مهما كان (طلب المستخدم) */}
        <div className={chip}>
          <button
            type="button"
            title={lbl("رفع ملف — PDF أو Word أو PowerPoint أو TXT أو HTML أو صورة، وكلها بتتحول لمحتوى ورقة")}
            aria-label={lbl("رفع ملف — أي ملف مهما كان")}
            onClick={() => {
              uploadTargetRef.current = target;
              pdfInputRef.current?.click();
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white shadow-sm shadow-violet-600/25 transition hover:bg-violet-500"
          >
            <FileUp className="h-4 w-4" />
          </button>
        </div>

        {/* تحميل كصفحة ويب — من الأدوات الثابتة في الشريط (طلب المستخدم) */}
        <div className={chip}>
          {/* تحميل كصفحة ويب (.html) — الملخص كله في ملف واحد يفتح من غير نت على الموبايل والكمبيوتر */}
          <button
            type="button"
            title="تحميل كصفحة ويب (.html) — الملخص كله بيتحول لصفحة ويب شيك في ملف واحد: بتفتح من غير نت وعلى الموبايل والكمبيوتر، وبيها وضع ليلي ونهاري وتكبير خط وفهرس للعناوين"
            aria-label={lbl("تحميل كصفحة ويب (.html)")}
            disabled={downloadingHtml || downloadingPptx || downloadingWord || downloadingCont || downloading}
            onClick={() => {
              setActivePaneSafe(target);
              setHtmlPwOpen(true);
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-700 shadow-sm transition hover:bg-teal-200 disabled:opacity-50"
          >
            {downloadingHtml ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileCode2 className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* QR Code — أيقونة في الشريط الرئيسي جمب الأيقونات (طلب المستخدم) */}
        <div className={chip}>
          <button
            type="button"
            title="QR Code — كود واحد للملخص كله: امسحه بكاميرا الموبايل يفتح الملخص كامل بنفس التنسيق والألوان"
            aria-label={lbl("QR Code")}
            onClick={() => {
              setActivePaneSafe(target);
              openQrDialog();
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-cyan-500 to-sky-600 text-white shadow-sm shadow-cyan-600/25 transition hover:brightness-110"
          >
            <QrCode className="h-4 w-4" />
          </button>
          {/* إخفاء شريط الأدوات — أيقونة متدرجة شيك عشان مساحة كتابة أكبر (طلب المستخدم) */}
          <button
            type="button"
            title={lbl("خفي شريط الأدوات — مساحة كتابة أكبر")}
            aria-label={lbl("خفي شريط الأدوات")}
            disabled={downloading}
            onClick={() => setBarHidden(true)}
            className="group relative inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-tr from-amber-400 via-orange-500 to-rose-500 text-white shadow-md shadow-orange-500/30 ring-1 ring-white/40 transition hover:brightness-110 hover:shadow-lg hover:shadow-orange-500/45 disabled:opacity-50"
          >
            <span
              aria-hidden
              className="absolute inset-0 -translate-x-full bg-gradient-to-l from-transparent via-white/35 to-transparent transition-transform duration-500 group-hover:translate-x-full"
            />
            <PanelTopClose className="relative h-4 w-4" />
          </button>
        </div>

        {/* ✅ باقي الأدوات كلها (تنزيلات/معاينة/توقيع/نسخ/خطوط/انقسام/مايك/عرض/تحويل/
         * تثبيت/ملء شاشة/مسح) في درج «كل الأدوات» الجانبي على الشمال — طلب المستخدم */}

        {/* توقيع المطور — نص رسمي ثابت محمي بالكامل: مش بيتحدد ولا بيتعدل ولا بيتسحب */}
        <span
          dir="ltr"
          contentEditable={false}
          suppressContentEditableWarning
          draggable={false}
          title="Created by Eng. Ziad Hamed — DTU Autotronics"
          className="inline-flex shrink-0 select-none items-center gap-1.5 rounded-full bg-gradient-to-l from-violet-600 via-fuchsia-600 to-amber-500 px-2.5 py-1.5 text-[10.5px] shadow-[0_3px_18px_rgba(168,85,247,0.45)] ring-1 ring-white/40 transition hover:shadow-[0_4px_24px_rgba(217,70,239,0.55)] hover:brightness-105 sm:gap-2 sm:px-4 sm:text-[12.5px]"
          style={{ userSelect: "none", WebkitUserSelect: "none" }}
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-200" aria-hidden />
          <span className="font-semibold text-white/85">Created by</span>
          <span className="font-black tracking-wide text-white">Eng. Ziad Hamed</span>
          <span className="h-3 w-px bg-white/45" aria-hidden />
          <span className="font-extrabold tracking-wider text-amber-200">DTU - Autotronics</span>
        </span>

        {/* قايمة «الكل» — سهم جانبي مده في الجنب، شيك ومن غير أي لمعة أو تنوير
         * (طلب المستخدم: «بدل كلمة الكل خليها سهم جانبي مده في الجنب وشكه شيك جداً
         *  ومش عاوز الأيقونة تنور وتطفي») — بفتح درج كل الأدوات من الشمال */}
        <button
          type="button"
          data-more-btn
          title="كل الأدوات — القايمة الكاملة مرتبة مجموعات"
          aria-label="كل الأدوات"
          aria-expanded={moreOpen && moreTarget === target}
          onClick={() => openMoreMenu(target)}
          className="ml-auto inline-flex h-8 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-l from-violet-600 to-fuchsia-600 text-white shadow-sm shadow-violet-600/20 transition-colors hover:from-violet-500 hover:to-fuchsia-500"
        >
          <ChevronsLeft className="h-4.5 w-4.5" />
        </button>
      </div>
    );
  };

  return (
    <div
      className={`flex h-[100dvh] flex-col overflow-hidden bg-white text-zinc-900 ${headerVisible ? "" : "header-hidden"}`}
      style={{
        // لما قايمة المستندات تكون مفتوحة — الصفحة كلها بتراجع شوية
        // عشان الورقة والشريط ما يفضلوش مغطيين بالقايمة (مفيش كلام وراها أبدًا)
        paddingInlineStart: sidebarOpen ? 264 : 0,
        transition: "padding 0.28s ease",
      }}
    >
      {/* شريط تقدم القراءة — زي صفحة الويب بالظبط: بيملى مع السكرول */}
      <div ref={edProgRef} className="ed-progress" aria-hidden />
      {/* شارة نسبة الزوم أثناء القرص بالصوابع — عناصر ثابتة بتتحدث بالـ DOM مباشر
       * من غير أي ريندر (الريندر وقت القرص كان سبب الرعشة والتهنيج) */}
      <div
        ref={zoomTipRef}
        dir="ltr"
        aria-hidden
        className="pointer-events-none fixed left-1/2 top-14 z-[90] -translate-x-1/2 rounded-full bg-zinc-900/85 px-3.5 py-1.5 text-[12px] font-black text-white opacity-0 shadow-xl backdrop-blur transition-opacity duration-200"
      >
        100%
      </div>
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
      {/* زرار إظهار الشريط — ثابت من غير أي نبضة ولا وميض (طلب المستخدم: السهم متنورش ويطفي) */}
      {barHidden && (
        <button
          type="button"
          title="إظهار شريط الأدوات"
          aria-label="إظهار شريط الأدوات"
          onClick={() => setBarHidden(false)}
          style={{ top: splitOpen ? 52 : undefined }}
          className="fixed left-2.5 top-2.5 z-50 inline-flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-fuchsia-600/45 ring-2 ring-white/70 transition hover:scale-[1.12] hover:brightness-110"
        >
          <PanelTopOpen className="relative h-4.5 w-4.5" />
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
            {/* على الموبايل بنسيب الشريط تحت زرار قايمة المستندات الثابت في الزاوية
             * عشان ميتغطيش عليه (كان بيقف فوق بادج Notes وبيخفيه) */}
            <div className="mt-12 sm:mt-3">{barFor("main")}</div>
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
          <div className="mt-12 flex shrink-0 items-center gap-1.5 border-b border-zinc-200/70 bg-white px-2 py-1.5 sm:mt-0">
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

        {/* ===== إطار مشاركة الشاشة — إطار كبير وواضح فوق المحرر عند كل المتصلين (طلب المستخدم) ===== */}
        {liveScreenStream && (
          liveScreenMin ? (
            <div className="screen-frame-min" dir="rtl">
              <MonitorUp className="h-3.5 w-3.5" />
              <span>شاشة المشرف بتتبث لايف</span>
              <button
                type="button"
                className="screen-frame-btn dark"
                onClick={() => setLiveScreenMin(false)}
              >
                عرض ⛶
              </button>
            </div>
          ) : (
            <div className="screen-frame" dir="rtl">
              <div className="screen-frame-head">
                <MonitorUp className="h-4 w-4 shrink-0" />
                <b className="shrink-0">شاشة المشرف — بث لايف</b>
                <span className="screen-frame-live" aria-hidden="true">
                  مباشر
                </span>
                <span style={{ flex: 1 }} aria-hidden="true" />
                <button
                  type="button"
                  className="screen-frame-btn"
                  onClick={liveScreenFullscreen}
                  title="تكبير بملء الشاشة — تشوف التفاصيل والخط الصغير بوضوح"
                >
                  Fullscreen ⛶
                </button>
                <button
                  type="button"
                  className="screen-frame-btn"
                  onClick={() => setLiveScreenMin(true)}
                  title="صغّر الإطار عشان مساحة الكتابة"
                >
                  تصغير
                </button>
              </div>
              <video ref={screenVideoRef} autoPlay playsInline />
            </div>
          )
        )}

      <main
        ref={scrollAreaRef}
        className={`nice-scroll zoom-scroll relative flex-1 overflow-y-auto ${editorZoom > 1.02 ? "overflow-x-auto" : "overflow-x-hidden"}`}
      >
        <div
          ref={zoomWrapRef}
          style={{
            height: (paperH + 64) * scale * editorZoom,
            width: paperW * scale * editorZoom,
          }}
          className="relative mx-auto"
        >
          <div
            ref={transformRef}
            style={{
              transform: `scale(${scale * editorZoom})`,
              transformOrigin: "top left",
              position: "absolute",
              top: 0,
              left: 0,
              willChange: "transform",
              backfaceVisibility: "hidden",
              width: paperW,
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
                  <HeaderClock />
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
              /* شريط النص التاني الكامل — نفس أدوات الشريط الرئيسي بالظبط,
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
              aria-label="زقّ الصورة في الحافة اليمين والكلام بيتكتب قصادها"
              title="زقّ الصورة في الحافة اليمين — لازقة في الجنب والكلام بيتكتب قصادها عادي"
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
              aria-label="زقّ الصورة في الحافة الشمال والكلام بيتكتب قصادها"
              title="زقّ الصورة في الحافة الشمال — لازقة في الجنب والكلام بيتكتب قصادها عادي"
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

      {/* ===== الغرفة المشتركة المباشرة — شريط علوي بالعداد والمايك والكاميرا (طلب المستخدم) ===== */}
      {liveInfo.status === "ready" && (liveInfo.role === "host" || liveInfo.role === "guest") && (
        <div className="live-fab" dir="rtl">
          <span className="live-fab-dot" aria-hidden="true" />
          <span className="live-fab-live">مباشر 🔴</span>
          {/* عداد مدة البث — يتزامن مع المشرف (طلب المستخدم) */}
          <span className="live-fab-timer" dir="ltr" aria-label="مدة البث">
            {fmtLiveDur(liveElapsed)}
          </span>
          <span className="live-fab-code" dir="ltr">
            {liveInfo.code}
          </span>
          <span className="live-fab-meta">
            {liveInfo.role === "host"
              ? `${liveInfo.mode === "edit" ? "تعديل مشترك" : "مشاهدة فقط"} — ${liveInfo.peers ?? 1} متصلين`
              : liveInfo.perms?.write
                ? "أنت بتكتب معاهم"
                : "أنت بتشوف وتسمع بس"}
          </span>
          {/* مايك وكاميرا — الضيف اللي مالوش إذن: الضغطة بتبعت طلب للمشرف */}
          <button
            type="button"
            className="live-fab-ic"
            data-on={(liveInfo.myMedia?.audio ?? false) ? "1" : undefined}
            data-locked={liveInfo.role === "guest" && !liveInfo.perms?.mic ? "1" : undefined}
            title={liveInfo.myMedia?.audio ? "اقفل المايك" : "افتح المايك"}
            aria-label="المايك"
            onClick={() => void liveToggleMedia("mic")}
          >
            <Mic className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="live-fab-ic"
            data-on={(liveInfo.myMedia?.video ?? false) ? "1" : undefined}
            data-locked={liveInfo.role === "guest" && !liveInfo.perms?.cam ? "1" : undefined}
            title={liveInfo.myMedia?.video ? "اقفل الكاميرا" : "افتح الكاميرا"}
            aria-label="الكاميرا"
            onClick={() => void liveToggleMedia("cam")}
          >
            <VideoIcon className="h-4 w-4" />
          </button>
          {/* مشاركة الشاشة — للمشرف بس ولو الجهاز بيدعم، والموبايل مش هيشوفها (طلب المستخدم) */}
          {liveInfo.role === "host" && screenSupported && (
            <button
              type="button"
              className="live-fab-ic"
              data-on={liveScreenActive ? "1" : undefined}
              title={liveScreenActive ? "إيقاف مشاركة الشاشة" : "مشاركة الشاشة 🖥️"}
              aria-label="مشاركة الشاشة"
              onClick={() => void liveToggleScreen()}
            >
              <MonitorUp className="h-4 w-4" />
            </button>
          )}
          {/* مؤشر الليزر — للمشرف بس (طلب المستخدم) */}
          {liveInfo.role === "host" && (
            <button
              type="button"
              className="live-fab-ic live-fab-laser"
              data-on={liveLaserOn ? "1" : undefined}
              title={liveLaserOn ? "إيقاف مؤشر الليزر" : "مؤشر الليزر 🔴 — حرك الصباع على المستند وهم يشوفوا"}
              aria-label="مؤشر الليزر"
              onClick={liveToggleLaser}
            >
              <Crosshair className="h-4 w-4" />
            </button>
          )}
          {/* رسالة خاصة — للضيف (طلب المستخدم) */}
          {liveInfo.role === "guest" && (
            <>
              <button
                type="button"
                className="live-fab-ic"
                data-on={liveHandUp ? "1" : undefined}
                title={liveHandUp ? "إيدك مرفوعة — استنى المشرف" : "ارفع إيدك ✋"}
                aria-label="ارفع إيدك"
                onClick={() => liveRaiseHand(!liveHandUp)}
              >
                <Hand className="h-4 w-4" />
              </button>
              <button
                type="button"
                className="live-fab-ic"
                title="رسالة خاصة للمشرف 🔒"
                aria-label="رسالة خاصة للمشرف"
                onClick={liveOpenDmHost}
              >
                <MessageCircle className="h-4 w-4" />
                {Object.values(liveDmUnread).reduce((a, b) => a + b, 0) > 0 && (
                  <span className="live-fab-badge" aria-hidden="true">
                    {Math.min(9, Object.values(liveDmUnread).reduce((a, b) => a + b, 0))}
                  </span>
                )}
              </button>
            </>
          )}
          <button
            type="button"
            className="live-fab-ic"
            title="الغرفة والصلاحيات"
            aria-label="الغرفة والصلاحيات"
            onClick={() => setLiveOpen(true)}
          >
            <UsersIcon className="h-4 w-4" />
            {(liveRequests.length + liveJoinReqs.length) > 0 && (
              <span className="live-fab-badge" aria-hidden="true">
                {liveRequests.length + liveJoinReqs.length}
              </span>
            )}
          </button>
          <button type="button" className="live-fab-stop" onClick={liveOnLeave}>
            <X className="live-fab-stop-x h-4 w-4" aria-hidden="true" />
            <span className="live-fab-stop-txt">
              {liveInfo.role === "host" ? "إنهاء البث" : "خروج من الغرفة"}
            </span>
          </button>
        </div>
      )}

      {/* نافذة انتهى البث — الضيف يختار يحفظ نسخة من المستند في «مستنداتي» (طلب المستخدم) */}
      {liveEndedAsk && (
        <div className="live-ended-overlay" onClick={() => setLiveEndedAsk(null)}>
          <div
            className="live-ended-card"
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-label="انتهى البث المباشر"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="live-ended-ic" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="6" width="15" height="12" rx="2.5" /><path d="M22 8.5v7l-4.5-3.5 4.5-3.5z" /></svg>
            </span>
            <b className="live-ended-title">انتهى البث المباشر</b>
            <p className="live-ended-sub">
              المدة الإجمالية: <b dir="ltr">{fmtLiveDur(liveEndedAsk.elapsed)}</b> — هل تريد حفظ
              نسخة من هذا المستند في قائمة مستنداتك؟
            </p>
            <div className="live-ended-btns">
              <button
                type="button"
                className="live-ended-save"
                onClick={() => {
                  const id = newId();
                  saveDoc({
                    id,
                    title: liveEndedAsk.title || "ملخص من البث المباشر",
                    html: liveEndedAsk.html,
                    updatedAt: Date.now(),
                    createdAt: Date.now(),
                  });
                  toast.success("اتحفظت النسخة في «مستنداتي» ✅ — تقدر تفتحها وتعدل فيها في أي وقت");
                  setLiveEndedAsk(null);
                }}
              >
                حفظ نسخة
              </button>
              <button
                type="button"
                className="live-ended-skip"
                onClick={() => setLiveEndedAsk(null)}
              >
                لا، شكرًا
              </button>
            </div>
          </div>
        </div>
      )}

      {/* شبكة الفيديو العائمة — نافذة صغيرة قابلة للسحب والتصغير (طلب المستخدم) */}
      {liveInfo.status === "ready" && (
        <LiveVideoGrid
          members={liveInfo.members ?? []}
          myId={liveInfo.myId ?? ""}
          streams={liveStreams}
          localStream={liveLocalStream}
        />
      )}

      {/* المحادثة الخاصة DM — نافذة عائمة مستقلة بتشتغل لو نافذة الغرفة مقفولة (طلب المستخدم) */}
      <LiveDmPopup
        open={!!liveDmWith}
        peerName={liveDmWith?.name ?? ""}
        msgs={liveDmWith ? (liveDmMsgs[liveDmWith.id] ?? []) : []}
        onSend={liveSendDm}
        onClose={liveCloseDm}
      />

      {/* بطاقة التصويت السريع العائمة — للضيف بس فوق المحرر حتى لو نافذة الغرفة مقفولة
        * (المشرف شايف النتايج جوه النافذة نفسها — طلب المستخدم) */}
      {livePoll && liveInfo.role === "guest" && (
        <div className="live-poll-float" dir="rtl" role="dialog" aria-label="تصويت سريع">
          <span className="live-poll-float-head">
            <BarChart3 className="h-3.5 w-3.5" />
            تصويت سريع {livePoll.closed ? "— النتيجة النهائية" : "— صوّت دلوقتي"}
          </span>
          <b className="live-poll-float-q">{livePoll.question}</b>
          <div className="live-poll-float-opts">
            {livePoll.options.map((o, i) => {
              const pct =
                livePoll.voters > 0
                  ? Math.round(((livePoll.counts[i] ?? 0) / livePoll.voters) * 100)
                  : 0;
              const mine = livePoll.myVote === i;
              return livePoll.closed ? (
                <div className="live-poll-bar" key={i}>
                  <span className="live-poll-bar-label">{o}</span>
                  <span className="live-poll-bar-track" aria-hidden="true">
                    <span style={{ width: `${pct}%` }} />
                  </span>
                  <b className="live-poll-bar-pct" dir="ltr">{pct}%</b>
                </div>
              ) : (
                <button
                  type="button"
                  key={i}
                  className="live-poll-opt"
                  data-mine={mine ? "1" : undefined}
                  onClick={() => liveVotePoll(livePoll.id, i)}
                >
                  <span>{o}</span>
                  <b dir="ltr">{pct}%</b>
                </button>
              );
            })}
          </div>
          <span className="live-poll-float-meta">
            {livePoll.closed
              ? `صوّت ${livePoll.voters} — التصويت اتقفل`
              : livePoll.myVote !== undefined
                ? `صوتك اتسجل — صوّت ${livePoll.voters} — تقدر تغيّر اختيارك`
                : `صوّت ${livePoll.voters} — النسبة بتتحديث لايف`}
          </span>
        </div>
      )}

      {/* التثبيت التلقائي — ?install=1 جاي من مسح QR التثبيت (طلب المستخدم) */}
      <PwaInstallBanner />

      {/* نافذة الغرفة المشتركة — كلمة سر المشرف/غرفة الانتظار/السويتشات/الشات */}
      <LiveRoomModal
        open={liveOpen}
        onClose={() => setLiveOpen(false)}
        info={liveInfo}
        initialCode={liveAutoJoinCodeRef.current}
        onCreate={liveOnCreate}
        onJoin={liveOnJoin}
        onLeave={liveOnLeave}
        onSetPerm={liveSetPerm}
        onSetAll={liveSetAll}
        onRequestPerm={liveRequestPerm}
        joinReqs={liveJoinReqs}
        onApproveJoin={liveApproveJoin}
        onRejectJoin={liveRejectJoin}
        onKick={liveKick}
        cfg={liveInfo.cfg ?? DEFAULT_LIVE_CFG}
        onSetCfg={liveSetCfg}
        onMuteAll={liveMuteAll}
        chat={liveChat}
        onSendChat={liveSendChat}
        dmUnread={liveDmUnread}
        onOpenDm={liveOpenDm}
        onOpenDmHost={liveOpenDmHost}
        onForceMedia={(id, kind, on) => {
          const eng = liveEngineRef.current;
          if (!eng) return;
          const ok = eng.forceMedia(id, kind, on);
          if (ok) {
            toast.success(
              on
                ? `فتحت ${kind === "mic" ? "المايك 🎤" : "الكاميرا 📷"} عن بُعد — الجهاز التاني بيبث دلوقتي`
                : `كتمت ${kind === "mic" ? "المايك 🎤" : "الكاميرا 📷"} عن بُعد`
            );
          } else {
            toast.error("الجهاز التاني مش متاح دلوقتي — جرّب تاني بعد لحظات");
          }
        }}
        poll={livePoll}
        onStartPoll={liveStartPoll}
        onClosePoll={liveClosePoll}
        onVotePoll={liveVotePoll}
        handRaised={liveHandUp}
        onRaiseHand={liveRaiseHand}
        myName={liveInfo.members?.find((m) => m.id === liveInfo.myId)?.name ?? ""}
        onRenameSelf={liveRenameSelf}
        elapsedMs={liveElapsed}
        screenActive={liveScreenActive}
        screenSupported={screenSupported}
        onToggleScreen={() => void liveToggleScreen()}
        laserOn={liveLaserOn}
        onToggleLaser={liveToggleLaser}
      />

      {/* hidden inputs — رفع أي ملف مهما كان (طلب المستخدم): PDF وصور وWord
       * وPowerPoint وTXT وHTML كلهم من نفس الزرار، والنوع بيتفرج لوحده */}
      <input
        ref={pdfInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void onAnyFile(f);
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
      {/* حوار تحويل الملفات — ارفع أي ملف من الجهاز وحوّله وانزله أي صيغة */}
      <ConvertFileDialog open={convOpen} onClose={() => setConvOpen(false)} />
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

      {/* نافذة QR Code — كود واحد بس للمحتوى كله (مضغوط في رابط الموقع):
          اللي يمسح الكود يفتح الملخص كامل بنفس التنسيق والألوان والخطوط */}
      {qrOpen && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-zinc-950/70 p-4 backdrop-blur-sm"
          onClick={() => setQrOpen(false)}
        >
          <div
            dir="ltr"
            className="w-full max-w-[420px] rounded-3xl border border-zinc-100 bg-white p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-center gap-2 text-[15px] font-black text-zinc-800">
              <QrCode className="h-5 w-5 text-violet-600" />
              QR Code
            </div>
            <p className="mb-4 text-[12px] font-bold text-zinc-500" dir="rtl">
              كود واحد بس للملخص كله — امسحه بكاميرا الموبايل هيفتح الملخص
              كامل بنفس الكلام والألوان والخطوط بالظبط
            </p>
            {qrBusy ? (
              <div className="mx-auto flex aspect-square w-full max-w-[300px] flex-col items-center justify-center gap-2 rounded-2xl bg-zinc-50 ring-1 ring-zinc-100">
                <Loader2 className="h-7 w-7 animate-spin text-violet-500" />
                <p className="text-[11.5px] font-bold text-zinc-400">
                  جاري رفع الملخص على السحابة...
                </p>
              </div>
            ) : qrTooBig ? (
              <div className="mx-auto max-w-[300px] rounded-2xl bg-amber-50 p-5 ring-1 ring-amber-100" dir="rtl">
                <p className="text-[13px] font-black leading-7 text-amber-800">
                  تعذر الرفع على السحابة والمحتوى أطول من قد الكود الفيزيائي.
                  جرب تاني — أو استخدم «تحميل كصفحة ويب» هيوصل نفس التنسيق
                  كامل
                </p>
              </div>
            ) : (
              <div dir="rtl">
                <div className="mx-auto flex aspect-square w-full max-w-[300px] items-center justify-center rounded-2xl bg-white p-2 ring-1 ring-zinc-100">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="QR Code"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <Loader2 className="h-7 w-7 animate-spin text-violet-500" />
                  )}
                </div>
                {qrPacked ? (
                  <p className="mt-2 text-[11.5px] font-bold text-zinc-400">
                    السحابة مش متاحة — المحتوى اتضغط جوه الرابط نفسه (الصور
                    مش بتتحط عشان الكود يفضل واحد بس)
                  </p>
                ) : qrHadImages ? (
                  <p className="mt-2 text-[11.5px] font-bold text-zinc-400">
                    الملخص كله اترفع على السحابة بالنص والصور والألوان — اللي
                    يمسح الكود هيشوفه كامل بنفس الشكل
                  </p>
                ) : null}
                <a
                  href={qrDataUrl}
                  download="qr-code.png"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-[13px] font-black text-white shadow-sm shadow-violet-600/30 transition hover:bg-violet-500"
                >
                  <Download className="h-4 w-4" />
                  نزّل الصورة
                </a>
              </div>
            )}
            <div className="mt-5 flex items-center justify-center">
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="rounded-xl border border-zinc-200 px-4 py-2 text-[13px] font-black text-zinc-500 transition hover:bg-zinc-50"
              >
                اقفل
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== QR تثبيت التطبيق — نافذة الكود الكبير لرابط التثبيت (طلب المستخدم) ===== */}
      {installQrOpen && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-zinc-950/70 p-4 backdrop-blur-sm"
          onClick={() => setInstallQrOpen(false)}
        >
          <div
            dir="rtl"
            className="w-full max-w-[420px] rounded-3xl border border-zinc-100 bg-white p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-center gap-2 text-[15px] font-black text-zinc-800">
              <QrCode className="h-5 w-5 text-violet-600" />
              QR تثبيت التطبيق
            </div>
            <p className="mb-4 text-[12px] font-bold leading-6 text-zinc-500">
              امسح الكود ده بكاميرا الموبايل أو اللابتوب — البرنامج هيفتح على طول
              بنافذة التثبيت الرسمية وينزل بضغطة واحدة كبرنامج مستقل من غير شريط المتصفح
            </p>
            <div className="mx-auto flex aspect-square w-full max-w-[300px] items-center justify-center rounded-2xl bg-white p-2 ring-1 ring-zinc-100">
              {installQrUrl ? (
                <img
                  src={installQrUrl}
                  alt="QR تثبيت التطبيق"
                  className="h-full w-full object-contain"
                />
              ) : (
                <Loader2 className="h-7 w-7 animate-spin text-violet-500" />
              )}
            </div>
            <p className="mt-2 text-[11.5px] font-bold text-zinc-400" dir="ltr">
              {installQrUrl ? `${window.location.origin}/?install=1` : "جاري توليد الكود..."}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void copyInstallLink()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-[13px] font-black text-white shadow-sm shadow-violet-600/30 transition hover:bg-violet-500"
              >
                <Copy className="h-4 w-4" />
                نسخ رابط التثبيت
              </button>
              <button
                type="button"
                onClick={() => setInstallQrOpen(false)}
                className="rounded-xl border border-zinc-200 px-4 py-2 text-[13px] font-black text-zinc-500 transition hover:bg-zinc-50"
              >
                اقفل
              </button>
            </div>
          </div>
        </div>
      )}

      {/* خانة الباسورد الاختيارية قبل تحميل صفحة الويب — لو اتساب فاضية الملف ينزل مفتوح عادي */}
      {htmlPwOpen && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-zinc-950/70 p-4 backdrop-blur-sm"
          onClick={() => setHtmlPwOpen(false)}
        >
          <div
            dir="rtl"
            className="w-full max-w-[400px] rounded-3xl border border-zinc-100 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-center gap-2 text-[15px] font-black text-zinc-800">
              <Lock className="h-5 w-5 text-teal-600" />
              حماية صفحة الويب
            </div>
            <p className="mb-4 text-center text-[12px] font-bold leading-6 text-zinc-500">
              لو حبيت تحمي الملخص اكتب كلمة سر — أي حد يفتح الملف هيطلعله
              طلب الباسورد الأول قبل ما يشوف أي حاجة. لو سبتها فاضية ينزل
              الملف مفتوح عادي
            </p>
            <input
              type="password"
              value={htmlPw}
              onChange={(e) => setHtmlPw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setHtmlPwOpen(false);
                  void handleDownloadHtml(htmlPw);
                  setHtmlPw("");
                }
              }}
              placeholder="كلمة سر (اختياري)"
              className="mb-4 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-[14px] font-bold text-zinc-800 outline-none transition focus:border-teal-400 focus:bg-white focus:ring-2 focus:ring-teal-100"
              autoFocus
            />
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setHtmlPwOpen(false);
                  void handleDownloadHtml(htmlPw);
                  setHtmlPw("");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2.5 text-[13.5px] font-black text-white shadow-sm shadow-teal-600/30 transition hover:bg-teal-500"
              >
                <Download className="h-4 w-4" />
                نزّل الصفحة
              </button>
              <button
                type="button"
                onClick={() => setHtmlPwOpen(false)}
                className="rounded-xl border border-zinc-200 px-4 py-2.5 text-[13px] font-black text-zinc-500 transition hover:bg-zinc-50"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* قايمة المايك — خيارين زي ما طلب المستخدم: كتابة الكلام بالصوت أو تسجيل صوتي بيتنزل ملف */}
      {micMenuOpen && (
        <div
          id="mic-menu-panel"
          className="fixed z-[125] w-64 rounded-2xl border border-zinc-200 bg-white p-2 shadow-2xl shadow-zinc-900/15"
          style={{ top: micMenuPos.top, right: micMenuPos.right }}
          role="menu"
          aria-label="أدوات المايك"
        >
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-3 rounded-xl p-2.5 text-right transition hover:bg-violet-50"
            onClick={() => {
              setMicMenuOpen(false);
              toggleDictation();
            }}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
              <PenLine className="h-4.5 w-4.5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-black text-zinc-800">
                اكتب اللي هقوله
              </span>
              <span className="block text-[11px] font-bold text-zinc-500">
                الكلام بيتكتب مكان المؤشر
              </span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-3 rounded-xl p-2.5 text-right transition hover:bg-rose-50"
            onClick={() => {
              setMicMenuOpen(false);
              void startAudioRecording();
            }}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
              <AudioLines className="h-4.5 w-4.5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-black text-zinc-800">
                سجّل صوتي ونزّله
              </span>
              <span className="block text-[11px] font-bold text-zinc-500">
                ملف صوت بينزل على جهازك
              </span>
            </span>
          </button>
        </div>
      )}

      {/* درج «كل الأدوات» — بيفتح من الشمال على الجنب زي قايمة مستنداتي بالظبط
          (طلب المستخدم)، بخلفية معتمة بتقفل بالضغط عليها وبـEscape */}
      {moreOpen && (
        <div className="fixed inset-0 z-[130]" role="presentation">
          <div
            className="tools-overlay absolute inset-0 bg-zinc-950/45 backdrop-blur-[2px]"
            onClick={() => setMoreOpen(false)}
            aria-hidden
          />
          <aside
            id="more-menu-panel"
            className="tools-panel fixed bottom-0 left-0 top-0 z-[131] flex w-[312px] max-w-[88vw] flex-col"
            role="menu"
            aria-label="كل الأدوات"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="more-head tools-head">
              <span className="tools-head-title">كل الأدوات</span>
              <button
                type="button"
                title="اقفل القايمة"
                aria-label="اقفل قايمة الأدوات"
                onClick={() => setMoreOpen(false)}
                className="rounded-full p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="nice-scroll flex-1 overflow-y-auto overscroll-contain px-2 pb-5">
              {moreMenuBody(moreTarget)}
            </div>
          </aside>
        </div>
      )}

      {/* قايمة ألوان النص — بتفتح تحت زرار اللون في الشريط */}
      {colorOpen && (
        <div
          id="text-color-panel"
          className="fixed z-[125] w-64 rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xl shadow-zinc-900/15"
          style={{ top: colorPos.top, right: colorPos.right }}
          role="menu"
          aria-label="ألوان النص"
        >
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
