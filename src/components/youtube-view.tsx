"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Camera,
  FolderOpen,
  Loader2,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from "lucide-react";

/* ============ صفحة يوتيوب — سينما داكنة عصرية ============
 * المستخدم بيحط أي لينك فيديو من يوتيوب (watch/youtu.be/shorts/embed)
 * وأول ما يدوس «شغّل» الفيديو بيشتغل علطول — من غير زرار التشغيل الكبير
 * ولا شريط التقدم بتاع يوتيوب (طلب المستخدم بالحرف)، وأدوات التحكم
 * (تشغيل/وقف + تنقل + صوت) بتاعتنا تحت المشغّل خالص — بره منطقة السكرين.
 *
 * السكرين شوت: بنطلب إذن التقاط التاب مرة واحدة أول ما الصفحة تفتح،
 * والبث بيفضل شغال — فأي ضغطة على «خد سكرين» بتاخد اللقطة علطول
 * من غير أي نافذة إذن تانية، وبتتحفظ تلقائي في الملف اللي المستخدم
 * اختاره من «اختيار مكان الصور» (الزرار اللي فوق في الصفحة).
 * لو الفيديو واقف وقت اللقطة بنشغّله لحظة ونرجّع لنفس الثانية بالظبط
 * عشان الصورة تطلع نضيفة من غير أي أزرار يوتيوب جواها. */

const LAST_URL_KEY = "ar-editor.yt.last-url.v1";
const RECENT_KEY = "ar-editor.yt.recent.v1";
const MAX_RECENT = 6;

/** بيستخرج رقم الفيديو (11 حرف) من أي شكل لينك يوتيوب — أو حتى الرقم لوحده */
export function parseYouTubeId(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let id: string | null = null;
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
    if (host === "youtu.be") {
      id = u.pathname.split("/")[1] ?? null;
    } else if (host === "youtube.com" || host.endsWith("youtube.com")) {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else {
        const m = u.pathname.match(/^\/(embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/);
        if (m) id = m[2] ?? null;
      }
    }
  } catch {
    /* مش لينك كامل — بنكمل بالفحص العادي تحت */
  }
  if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return id;
  // آخر حلقة: أول 11 حرف لينك صالح جوه أي نص ملصوق
  const loose = s.match(/[A-Za-z0-9_-]{11}/);
  return loose ? loose[0] : null;
}

/* ===== أنواع مشغّل يوتيوب (IFrame Player API) — الحد الأدنى اللي بنستخدمه ===== */
interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getIframe(): HTMLIFrameElement;
  destroy(): void;
}
interface YTPlayerEvent {
  data: number;
}
interface YTPlayerConfig {
  videoId: string;
  width?: string | number;
  height?: string | number;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (e: { target: YTPlayer }) => void;
    onStateChange?: (e: YTPlayerEvent) => void;
  };
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: YTPlayerConfig) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/* تحميل سكربت مشغّل يوتيوب مرة واحدة لكل الصفحة */
let ytApiPromise: Promise<YTNamespace> | null = null;
function loadYtApi(): Promise<YTNamespace> {
  const ready = typeof window !== "undefined" ? window.YT : undefined;
  if (ready?.Player) return Promise.resolve(ready);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise<YTNamespace>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev();
      if (window.YT) resolve(window.YT);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(s);
  });
  return ytApiPromise;
}

const wait = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));

/** بيحوّل الثواني لشكل 1:23:45 — للعرض في أدوات التحكم */
function fmtTime(s: number): string {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const total = Math.floor(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const ss = String(sec).padStart(2, "0");
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${ss}`;
  return `${m}:${ss}`;
}

interface YouTubeViewProps {
  open: boolean;
  onClose: () => void;
  /** الملف المختار اللي السكرين هيتحط فيه — لو مفيش، زرار السكرين بيفتح القايمة */
  destDoc: { id: string; title: string } | null;
  onOpenDestPicker: () => void;
  /** السكرين جاهزة (dataURL) — الأب بيحفظها في الملف المختار */
  onScreenshot: (dataUrl: string) => void;
}

export default function YouTubeView({
  open,
  onClose,
  destDoc,
  onOpenDestPicker,
  onScreenshot,
}: YouTubeViewProps) {
  const [urlInput, setUrlInput] = useState("");
  const [videoId, setVideoId] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [shooting, setShooting] = useState(false);
  /* بث التقاط التاب: جاهز = كل سكرين بتيجي علطول من غير أي إذن تاني */
  const [armed, setArmed] = useState(false);
  const [arming, setArming] = useState(false);
  /* حالة المشغّل لأدوات التحكم بتاعتنا */
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [curTime, setCurTime] = useState(0);
  const [duration, setDuration] = useState(0);
  /* طبقة أمان: لو سكربت مشغّل يوتيوب ما اتحمشش (شبكة مقطوعة أو حاجب إعلانات)
   * بنرجع للمشغّل الأصلي تلقائي بعد 10 ثواني — الصفحة عمرها ما تفضل مكسّرة */
  const [apiFailed, setApiFailed] = useState(false);
  const apiFailedRef = useRef(false);

  const playerRef = useRef<YTPlayer | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const capVideoRef = useRef<HTMLVideoElement | null>(null);
  const capStreamRef = useRef<MediaStream | null>(null);
  const videoIdRef = useRef<string | null>(null);

  /* آخر لينك وقايمة «شغلته قبل كده» — بيرجعوا مع فتح الصفحة تاني */
  useEffect(() => {
    if (!open) return;
    try {
      const rec = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
      setRecent(Array.isArray(rec) ? rec.slice(0, MAX_RECENT) : []);
      const last = localStorage.getItem(LAST_URL_KEY) ?? "";
      if (last) setUrlInput((cur) => cur || last);
    } catch {
      /* ignore */
    }
  }, [open]);

  const rememberUrl = useCallback((url: string) => {
    try {
      localStorage.setItem(LAST_URL_KEY, url);
      const cur = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
      const next = [url, ...cur.filter((u) => u !== url)].slice(0, MAX_RECENT);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      setRecent(next);
    } catch {
      /* ignore */
    }
  }, []);

  const loadLink = useCallback(
    (raw: string, fromChip = false) => {
      const id = parseYouTubeId(raw);
      if (!id) {
        toast.error("اللينك ده مش لينك فيديو يوتيوب — انسخ اللينك كله وحطه تاني");
        return;
      }
      if (videoIdRef.current === id && playerRef.current) {
        toast.info("الفيديو ده شغال قدامك بالفعل");
        return;
      }
      const canonical = `https://www.youtube.com/watch?v=${id}`;
      videoIdRef.current = id;
      setVideoId(id);
      setCurTime(0);
      setDuration(0);
      setPlaying(false);
      if (!fromChip) setUrlInput(canonical);
      rememberUrl(canonical);
    },
    [rememberUrl]
  );

  /* ============ تجهيز بث التقاط التاب — مرة واحدة بس ============
   * أول ما الصفحة تفتح بنطلب الإذن لوحنا (نافذة واحدة من المتصفح)،
   * والبث بيفضل شغال طول ما الصفحة مفتوحة — فكل سكرين بعدها فورية. */
  const ensureCapture = useCallback(async (): Promise<boolean> => {
    const cur = capStreamRef.current;
    if (cur && cur.getVideoTracks()[0]?.readyState === "live") return true;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getDisplayMedia
    ) {
      toast.error("متصفحك مش بيدعم التقاط الشاشة — استخدم كروم أو إيدج حديث");
      return false;
    }
    setArming(true);
    toast.info(
      "مرة واحدة بس: اختار «This Tab» واضغط «Share» — وبعد كده كل سكرين هتيجي علطول"
    );
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        preferCurrentTab: true,
        selfBrowserSurface: "include",
      } as DisplayMediaStreamOptions);
      capStreamRef.current = stream;
      const v = capVideoRef.current;
      if (v) {
        v.srcObject = stream;
        v.muted = true;
        await v.play().catch(() => undefined);
      }
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        capStreamRef.current = null;
        setArmed(false);
      });
      setArmed(true);
      return true;
    } catch {
      toast.error(
        "لازم توافق على مشاركة التاب مرة واحدة عشان السكرين تشتغل — دوس تاني واختار «This Tab» واضغط «Share»"
      );
      return false;
    } finally {
      setArming(false);
    }
  }, []);

  /* أول ما الصفحة تفتح — نجيب الإذن لوحنا عشان أول ضغطة سكرين تبقى فورية */
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void ensureCapture(), 450);
    return () => clearTimeout(t);
  }, [open, ensureCapture]);

  /* قفلت الصفحة؟ بنوقف بث التقاط الشاشة فورًا (خصوصية) ونمسح الفيديو —
   * الصفحة بترجع فاضية في المرة الجاية زي ما المستخدم طلب بالحرف */
  useEffect(() => {
    if (open) return;
    capStreamRef.current?.getTracks().forEach((t) => t.stop());
    capStreamRef.current = null;
    setArmed(false);
    videoIdRef.current = null;
    setVideoId(null);
    setPlaying(false);
    setCurTime(0);
    setDuration(0);
  }, [open]);

  /* ============ المشغّل — IFrame API من غير أزرار يوتيوب ============
   * controls=0 بيشيل شريط التقدم نهائيًا، وautoplay بيخلّي الفيديو
   * يبدأ علطول — فمفيش زرار التشغيل الكبير ولا أي حاجة من يوتيوب.
   * أدوات التحكم بتاعتنا تحت المشغّل — بره منطقة السكرين خالص. */
  useEffect(() => {
    if (!open || !videoId) return;
    let dead = false;
    let settled = false;
    apiFailedRef.current = false;
    setApiFailed(false);
    const failTimer = setTimeout(() => {
      if (!dead && !settled) {
        settled = true;
        apiFailedRef.current = true;
        setApiFailed(true);
      }
    }, 10000);
    void loadYtApi().then((YT) => {
      if (dead || settled) return;
      settled = true;
      clearTimeout(failTimer);
      const mount = document.createElement("div");
      hostRef.current?.replaceChildren(mount);
      const player = new YT.Player(mount, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 1,
          controls: 0,
          rel: 0,
          playsinline: 1,
          modestbranding: 1,
          iv_load_policy: 3,
        },
        events: {
          onReady: () => {
            if (dead) return;
            try {
              const ifr = player.getIframe();
              ifr.setAttribute(
                "allow",
                "autoplay; encrypted-media; picture-in-picture; web-share"
              );
              iframeRef.current = ifr;
              const d = player.getDuration();
              if (d) setDuration(d);
              player.playVideo();
            } catch {
              /* ignore */
            }
          },
          onStateChange: (e) => {
            if (dead) return;
            setPlaying(e.data === 1);
            try {
              const d = player.getDuration();
              if (d) setDuration(d);
            } catch {
              /* ignore */
            }
          },
        },
      });
      playerRef.current = player;
    });
    return () => {
      dead = true;
      clearTimeout(failTimer);
      try {
        playerRef.current?.destroy();
      } catch {
        /* ignore */
      }
      playerRef.current = null;
      iframeRef.current = null;
      if (hostRef.current) hostRef.current.replaceChildren();
    };
  }, [open, videoId]);

  /* نبض كل ربع ثانية — بنحدّث الوقت والمدة وحالة الصوت لأدوات التحكم */
  useEffect(() => {
    if (!open || !videoId) return;
    const iv = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        setCurTime(p.getCurrentTime() || 0);
        const d = p.getDuration();
        if (d) setDuration(d);
        setMuted(p.isMuted());
      } catch {
        /* ignore */
      }
    }, 250);
    return () => clearInterval(iv);
  }, [open, videoId]);

  /* تنظيف نهائي لو المكوّن اتشال خالص */
  useEffect(() => {
    return () => {
      capStreamRef.current?.getTracks().forEach((t) => t.stop());
      try {
        playerRef.current?.destroy();
      } catch {
        /* ignore */
      }
    };
  }, []);

  /* ============ سكرين شوت فورية من البث الحي ============
   * بنقص منطقة المشغّل بس من لقطة التاب — فالسكرين بتطلع للفيديو لوحده
   * من غير أي حاجة تانية من الصفحة، ولو الفيديو واقف بنشغّله لحظة
   * ونرجّع لنفس الثانية عشان مفيش أزرار يوتيوب جوه الصورة. */
  const takeShot = useCallback(async () => {
    if (!destDoc) {
      toast.info("اختار الأول الملف اللي السكرين هيتحط فيه — دوس زرار الملفات فوق");
      onOpenDestPicker();
      return;
    }
    if (!videoIdRef.current || !iframeRef.current) {
      toast.error("حط لينك الفيديو وشغّله الأول — وبعدين دوس السكرين");
      return;
    }
    const ok = await ensureCapture();
    if (!ok) return;
    setShooting(true);
    try {
      const player = playerRef.current;
      const canControl = !!player && !apiFailedRef.current;
      const st = canControl ? player.getPlayerState() : 1;
      const wasPlaying = st === 1;
      if (canControl && !wasPlaying) {
        // الفيديو واقف — نشغّله لحظة (الأزرار بتختفي لما يشتغل)
        // وبعدين نرجّع لنفس الثانية بالظبط قبل التقاط اللقطة
        const t = player.getCurrentTime() || 0;
        player.playVideo();
        await wait(800);
        player.seekTo(t, true);
        await new Promise<void>((res) => {
          const t0 = Date.now();
          const iv = setInterval(() => {
            try {
              if (
                Math.abs(player.getCurrentTime() - t) < 0.4 ||
                Date.now() - t0 > 1300
              ) {
                clearInterval(iv);
                res();
              }
            } catch {
              clearInterval(iv);
              res();
            }
          }, 120);
        });
      }
      const v = capVideoRef.current;
      if (!v) throw new Error("no-capture");
      // استنى فرامتين نضيفين من البث عشان اللقطة تطلع كاملة مش نص رندر
      await new Promise<void>((res) => {
        let done = false;
        const fin = () => {
          if (done) return;
          done = true;
          res();
        };
        requestAnimationFrame(() => requestAnimationFrame(fin));
        setTimeout(fin, 1500);
      });
      const fw = v.videoWidth;
      const fh = v.videoHeight;
      if (!fw || !fh) throw new Error("empty-frame");

      // مقياس اللقطة على بيكسلات الصفحة — وبنقص منها مستطيل المشغّل بس
      const r = iframeRef.current.getBoundingClientRect();
      const scale = fw / Math.max(1, window.innerWidth);
      const sx = Math.max(0, Math.round(r.x * scale));
      const sy = Math.max(0, Math.round(r.y * scale));
      const sw = Math.min(fw - sx, Math.max(1, Math.round(r.width * scale)));
      const sh = Math.min(fh - sy, Math.max(1, Math.round(r.height * scale)));

      const out = document.createElement("canvas");
      out.width = sw;
      out.height = sh;
      const octx = out.getContext("2d");
      if (!octx) throw new Error("no-ctx");
      octx.drawImage(v, sx, sy, sw, sh, 0, 0, sw, sh);
      const dataUrl = out.toDataURL("image/png");
      if (canControl && !wasPlaying) player.pauseVideo();
      onScreenshot(dataUrl);
    } catch {
      toast.error("معرفتش آخد اللقطة — جرّب تاني وهتوافق على مشاركة التاب");
    } finally {
      setShooting(false);
    }
  }, [destDoc, ensureCapture, onOpenDestPicker, onScreenshot]);

  /* Escape يقفل الصفحة */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const destName = destDoc ? destDoc.title.trim() || "بدون عنوان" : null;

  return (
    <div
      className="fixed inset-0 z-[110] flex flex-col overflow-hidden bg-[#09090f] text-zinc-100"
      dir="rtl"
    >
      {/* إضاءات عصرية في الخلفية — أحمر يوتيوب وبنفسجي وفوشيا */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 right-[12%] h-80 w-80 rounded-full bg-red-600/15 blur-[110px]" />
        <div className="absolute -bottom-24 left-[10%] h-96 w-96 rounded-full bg-violet-600/15 blur-[120px]" />
        <div className="absolute left-1/2 top-1/3 h-64 w-64 -translate-x-1/2 rounded-full bg-fuchsia-500/10 blur-[110px]" />
      </div>

      {/* زرار القفل — عايم فوق شمال من غير أي شريط فوق خالص */}
      <button
        type="button"
        onClick={onClose}
        aria-label="قفل صفحة يوتيوب وارجع للمحرر"
        className="fixed left-4 top-4 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/10 text-zinc-300 shadow-lg shadow-black/30 backdrop-blur-md transition hover:scale-105 hover:bg-white/20 hover:text-white"
      >
        <X className="h-4.5 w-4.5" />
      </button>

      {/* زرار الملفات (اختيار مكان الصور) — عايم فوق يمين */}
      <button
        type="button"
        onClick={onOpenDestPicker}
        title="اختيار مكان الصور — حدد الملف اللي السكرين هيتحط فيه تلقائي"
        className={`fixed right-4 top-4 z-30 inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[12.5px] font-extrabold shadow-lg shadow-black/30 backdrop-blur-md transition hover:scale-[1.03] ${
          destDoc
            ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
            : "border-amber-400/30 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
        }`}
      >
        <FolderOpen className="h-4 w-4 shrink-0" />
        <span className="max-w-[150px] truncate sm:max-w-[260px]">
          {destDoc ? destName : "اختار مكان الصور"}
        </span>
      </button>

      {/* body */}
      <div className="nice-scroll relative z-10 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-4 pb-36 pt-16 sm:px-6">
          {/* كارت اللينك */}
          <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-4 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-5">
            <label
              htmlFor="yt-link-input"
              className="mb-2.5 flex items-center gap-2 text-[13px] font-black text-zinc-200"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-600 shadow-lg shadow-red-600/40">
                <Youtube className="h-4 w-4 text-white" />
              </span>
              حط لينك الفيديو من يوتيوب — وأول ما تدوس «شغّل» الفيديو هيشتغل علطول
              من غير أزرار يوتيوب
            </label>
            <div className="flex items-center gap-2">
              <input
                id="yt-link-input"
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") loadLink(urlInput);
                }}
                placeholder="https://www.youtube.com/watch?v=..."
                className="nice-scroll h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.07] px-3.5 text-[14px] font-semibold text-zinc-100 outline-none transition placeholder:text-zinc-500 focus:border-red-400/60 focus:bg-white/10 focus:ring-2 focus:ring-red-500/25"
                dir="ltr"
              />
              <button
                type="button"
                onClick={() => loadLink(urlInput)}
                className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-gradient-to-l from-red-600 to-red-500 px-5 text-[14px] font-black text-white shadow-lg shadow-red-600/35 transition hover:brightness-110"
              >
                <Play className="h-4 w-4" />
                شغّل
              </button>
            </div>
            {/* شغّلتهم قبل كده — دوسة واحدة ترجّع الفيديو */}
            {recent.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[11.5px] font-bold text-zinc-500">
                  شغّلتهم قبل كده:
                </span>
                {recent.map((u) => {
                  const rid = parseYouTubeId(u);
                  return (
                    <button
                      key={u}
                      type="button"
                      onClick={() => loadLink(u, true)}
                      title={u}
                      className="max-w-[190px] truncate rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11.5px] font-bold text-zinc-400 transition hover:border-red-400/40 hover:bg-red-500/15 hover:text-red-300"
                    >
                      فيديو {rid ? rid.slice(0, 6) : u.slice(0, 8)}…
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* المشغّل — من غير زرار تشغيل ولا شريط تقدم، والسكرين بتتاخد منه بس */}
          <div className="mt-6">
            {videoId && apiFailed ? (
              <div className="overflow-hidden rounded-3xl border border-white/10 bg-black shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
                <iframe
                  ref={iframeRef}
                  key={videoId}
                  src={`https://www.youtube.com/embed/${videoId}?rel=0&playsinline=1&iv_load_policy=3`}
                  title="مشغّل يوتيوب"
                  className="aspect-video w-full"
                  allow="autoplay; encrypted-media; picture-in-picture; web-share"
                  allowFullScreen
                />
                <div className="bg-zinc-950/85 px-4 py-2.5 text-[11.5px] font-semibold text-zinc-400">
                  مشغّل يوتيوب الأصلي شغال هنا — أزرار التحكم من جوه المشغّل نفسه
                </div>
              </div>
            ) : videoId ? (
              <div className="overflow-hidden rounded-3xl border border-white/10 bg-black shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
                <div
                  ref={hostRef}
                  className="aspect-video w-full [&_iframe]:h-full [&_iframe]:w-full"
                />
                {/* أدوات التحكم بتاعتنا — تحت المشغّل خالص، بره منطقة السكرين */}
                <div className="flex items-center gap-3 bg-zinc-950/85 px-4 py-3 backdrop-blur">
                  <button
                    type="button"
                    onClick={() => {
                      const p = playerRef.current;
                      if (!p) return;
                      try {
                        if (playing) p.pauseVideo();
                        else p.playVideo();
                      } catch {
                        /* ignore */
                      }
                    }}
                    aria-label={playing ? "وقف الفيديو مؤقت" : "شغّل الفيديو"}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-600 text-white shadow-md shadow-red-600/30 transition hover:bg-red-500"
                  >
                    {playing ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                  </button>
                  <span
                    className="w-[92px] shrink-0 text-center text-[11.5px] font-bold text-zinc-400"
                    dir="ltr"
                  >
                    {fmtTime(curTime)} / {fmtTime(duration)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(duration, 0.1)}
                    step={0.5}
                    value={Math.min(curTime, duration || 0)}
                    onChange={(e) => {
                      const t = Number(e.target.value);
                      setCurTime(t);
                      try {
                        playerRef.current?.seekTo(t, true);
                      } catch {
                        /* ignore */
                      }
                    }}
                    aria-label="شريط التنقل في الفيديو"
                    className="h-1.5 min-w-0 flex-1 cursor-pointer accent-red-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const p = playerRef.current;
                      if (!p) return;
                      try {
                        if (p.isMuted()) p.unMute();
                        else p.mute();
                      } catch {
                        /* ignore */
                      }
                    }}
                    aria-label={muted ? "شغّل الصوت" : "اكتم الصوت"}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white"
                  >
                    {muted ? (
                      <VolumeX className="h-4.5 w-4.5" />
                    ) : (
                      <Volume2 className="h-4.5 w-4.5" />
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-3xl border border-dashed border-white/15 bg-white/[0.04] text-center backdrop-blur">
                <span className="flex h-20 w-20 items-center justify-center rounded-3xl bg-red-600/20 shadow-[0_0_60px_rgba(239,68,68,0.35)]">
                  <Youtube className="h-10 w-10 text-red-500" />
                </span>
                <p className="max-w-sm px-6 text-[14.5px] font-bold leading-relaxed text-zinc-400">
                  الصفحة فاضية — حط لينك الفيديو فوق واضغط «شغّل» وهييجلك نضيف
                  من غير زرار تشغيل ولا شريط تقدم
                </p>
              </div>
            )}
          </div>

          <p className="mt-4 text-center text-[12px] font-semibold leading-relaxed text-zinc-500">
            السكرين بتتاخد للفيديو لوحده بالظبط — من غير أزرار ولا شريط تقدم —
            وبتتحفظ تلقائي في المكان اللي اخترته
          </p>
        </div>
      </div>

      {/* فيديو التقاط مخفي — بنقص منه منطقة المشغّل بس بالظبط */}
      <video
        ref={capVideoRef}
        muted
        playsInline
        disablePictureInPicture
        aria-hidden
        className="pointer-events-none fixed bottom-0 left-0 h-0.5 w-0.5 opacity-0"
      />

      {/* الرصيف السفلي — زرار الكاميرا: سكرين فورية تتحفظ علطول */}
      <div className="fixed bottom-5 left-1/2 z-30 -translate-x-1/2">
        <div className="flex items-center gap-3 rounded-full border border-white/10 bg-zinc-950/85 py-2 pe-2 ps-4 shadow-2xl shadow-black/60 backdrop-blur-xl">
          <button
            type="button"
            disabled={shooting}
            onClick={() => void takeShot()}
            title="خد سكرين للفيديو — هتتحفظ علطول في المكان اللي اخترته"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-gradient-to-l from-violet-600 to-fuchsia-500 px-5 text-[14.5px] font-black text-white shadow-lg shadow-violet-600/40 transition hover:brightness-110 disabled:opacity-60"
          >
            {shooting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Camera className="h-5 w-5" />
            )}
            خد سكرين
          </button>
          <span className="h-6 w-px bg-white/10" />
          <span className="flex items-center gap-2 text-[12px] font-extrabold">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                armed
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                  : arming
                    ? "animate-pulse bg-amber-400"
                    : "bg-zinc-500"
              }`}
            />
            <span className="text-zinc-300">
              {armed
                ? "السكرين جاهزة — بتتحفظ علطول"
                : arming
                  ? "بنجهّز التقاط الشاشة…"
                  : "محتاج إذن التقاط الشاشة"}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
