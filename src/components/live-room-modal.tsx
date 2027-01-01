"use client";

/* ============ نافذة الغرفة المشتركة المباشرة (Live Room) — النسخة الثالثة ============
 * نفس ستايل البرنامج: بنفسجي وأبيض والخط العربي. فيها:
 * • «إنشاء غرفة جديدة» محمية بكلمة سر المشرف (12345) — الطلبة يدخلوا بالانضمام بس
 * • كود الغرفة 5 أرقام (مثال 48291) + رابط مباشر + نسخ — من غير QR (الـQR
 *   بقى زرار مستقل في القائمة الرئيسية لتثبيت التطبيق — طلب المستخدم)
 * • غرفة انتظار: طلبات الدخول توصل للمشرف باسم صاحبها مع «قبول دخول ✅ / رفض ❌»
 * • قائمة المتصلين: سويتشات تفعيل (كتابة بنفسجي — مايك وكاميرا أخضر)
 *   + رسالة خاصة 💬 + طرد 🚫 أحمر لكل عضو
 * • تحكم إضافي: قفل الشات — منع النسخ — منع التحميل + كتم صوت الجميع
 * • شات عام للغرفة + عداد مدة البث — والضيف لما يستنى يعرض له
 *   «في انتظار موافقة المشرف» */

import { useEffect, useRef, useState } from "react";
import {
  Radio,
  Plus,
  LogIn,
  Copy,
  Check,
  Users,
  Eye,
  PencilLine,
  X,
  Loader2,
  AlertTriangle,
  ArrowRight,
  Wifi,
  ShieldCheck,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Keyboard,
  UserCheck,
  UserPlus,
  MonitorUp,
  MessageCircle,
  MessageSquare,
  Ban,
  Lock,
  Send,
  Clock,
  Hand,
  BarChart3,
  Crosshair,
  VolumeX,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import {
  ADMIN_PASSWORD,
  fmtLiveDur,
  isValidRoomCode,
  isReservedName,
  normalizeRoomCode,
  roomLink,
  type LiveCfg,
  type LiveChatMsg,
  type LiveJoinReq,
  type LiveMember,
  type LivePermKind,
  type LivePoll,
  type LivePresence,
  type LiveRoomMode,
  type LiveRole,
  type LiveStatus,
} from "@/lib/live-room";

export interface LiveRoomInfo {
  status: LiveStatus;
  role?: LiveRole;
  code?: string;
  mode?: LiveRoomMode;
  peers?: number;
  error?: string;
  perms?: { write: boolean; mic: boolean; cam: boolean };
  members?: LiveMember[];
  myId?: string;
  myMedia?: { audio: boolean; video: boolean };
  cfg?: LiveCfg;
}

interface Props {
  open: boolean;
  onClose: () => void;
  info: LiveRoomInfo;
  initialCode?: string;
  onCreate: () => void;
  onJoin: (code: string, name?: string) => void;
  onLeave: () => void;
  onSetPerm: (id: string, kind: LivePermKind, allow: boolean) => void;
  onSetAll: (kind: LivePermKind, allow: boolean) => void;
  onRequestPerm: (kind: LivePermKind) => void;
  /* غرفة الانتظار — قبول/رفض (طلب المستخدم) */
  joinReqs: LiveJoinReq[];
  onApproveJoin: (id: string) => void;
  onRejectJoin: (id: string) => void;
  /* طرد عضو (طلب المستخدم) */
  onKick: (id: string) => void;
  /* تحكم إضافي (طلب المستخدم) */
  cfg: LiveCfg;
  onSetCfg: (patch: Partial<LiveCfg>) => void;
  onMuteAll: () => void;
  /* شات الغرفة العام (طلب المستخدم) */
  chat: LiveChatMsg[];
  onSendChat: (text: string) => void;
  /* الرسائل الخاصة — غير المقروء لكل عضو (طلب المستخدم) */
  dmUnread: Record<string, number>;
  onOpenDm: (member: LiveMember) => void;
  onOpenDmHost: () => void;
  /* تحكم المشرف عن بُعد في مايك/كاميرا أي مستخدم (طلب المستخدم) */
  onForceMedia: (id: string, kind: "mic" | "cam", on: boolean) => void;
  /* تصويت سريع Quick Poll — لايف (طلب المستخدم) */
  poll: LivePoll | null;
  onStartPoll: (question: string, options: string[]) => void;
  onClosePoll: () => void;
  onVotePoll: (id: string, idx: number) => void;
  /* زرار ارفع إيد ✋ + تغيير الاسم أثناء البث (طلب المستخدم) */
  handRaised: boolean;
  onRaiseHand: (up: boolean) => void;
  myName: string;
  onRenameSelf: (name: string) => void;
  /* عداد مدة البث + مشاركة الشاشة (طلب المستخدم) */
  elapsedMs: number;
  screenActive: boolean;
  screenSupported: boolean;
  onToggleScreen: () => void;
  /* مؤشر الليزر — للمشرف بس (طلب المستخدم) */
  laserOn: boolean;
  onToggleLaser: () => void;
}

type Panel = "home" | "auth" | "create" | "join";

const KIND_LABEL: Record<LivePermKind, string> = {
  write: "الكتابة",
  mic: "المايك",
  cam: "الكاميرا",
};

export default function LiveRoomModal({
  open,
  onClose,
  info,
  initialCode,
  onCreate,
  onJoin,
  onLeave,
  onSetPerm,
  onSetAll,
  onRequestPerm,
  joinReqs,
  onApproveJoin,
  onRejectJoin,
  onKick,
  cfg,
  onSetCfg,
  onMuteAll,
  chat,
  onSendChat,
  dmUnread,
  onOpenDm,
  onOpenDmHost,
  onForceMedia,
  poll,
  onStartPoll,
  onClosePoll,
  onVotePoll,
  handRaised,
  onRaiseHand,
  myName,
  onRenameSelf,
  elapsedMs,
  screenActive,
  screenSupported,
  onToggleScreen,
  laserOn,
  onToggleLaser,
}: Props) {
  const [panel, setPanel] = useState<Panel>("home");
  const [codeInput, setCodeInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [adminPw, setAdminPw] = useState("");
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [pending, setPending] = useState<Record<LivePermKind, number>>({
    write: 0,
    mic: 0,
    cam: 0,
  });
  const [chatInput, setChatInput] = useState("");
  /* التصويت السريع — سؤال واختيارين جاهزين في ثانيتين (طلب المستخدم) */
  const [pollQ, setPollQ] = useState("");
  const [pollOpt1, setPollOpt1] = useState("نكمل");
  const [pollOpt2, setPollOpt2] = useState("ناخد بريك");
  /* تغيير الاسم أثناء البث (طلب المستخدم) */
  const [renameInput, setRenameInput] = useState(myName);
  /* QR دخول الغرفة — امسحه بكاميرا الموبايل ويدخلك فورًا (طلب المستخدم) */
  const [roomQr, setRoomQr] = useState("");
  const [qrBig, setQrBig] = useState(false);
  const chatListRef = useRef<HTMLDivElement>(null);

  /* فتح المودال من رابط مباشر (؟room=48291) → شاشة الانضمام والكود متعبى */
  useEffect(() => {
    if (open) {
      setCopied(null);
      if (info.role === "host" || info.role === "guest") {
        setPanel("create");
        return;
      }
      if (initialCode && isValidRoomCode(initialCode)) {
        setPanel("join");
        setCodeInput(normalizeRoomCode(initialCode));
        return;
      }
      setPanel("home");
      setCodeInput("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCode]);

  /* لو الاندماج نجح والزائر بقى داخل، الخروج من المودال يقفل الحوار بس */
  useEffect(() => {
    if (info.status === "ready" && panel === "join") {
      // نجح الاتصال — نقفل الحوار والزرار الأحمر فوق هو اللي هيتحكم
      const t = setTimeout(onClose, 700);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info.status]);

  /* طلبات مستنية — تتشال أوتوماتيك لما الإذن ييجي أو بعد 14 ثانية يقدر يعيد */
  useEffect(() => {
    const p = info.perms;
    if (!p) return;
    setPending((prev) => {
      let changed = false;
      const next = { ...prev };
      (["write", "mic", "cam"] as LivePermKind[]).forEach((k) => {
        if (p[k] && next[k]) {
          next[k] = 0;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [info.perms]);

  useEffect(() => {
    const t = setInterval(() => {
      setPending((prev) => {
        const now = Date.now();
        const next = { ...prev };
        let changed = false;
        (["write", "mic", "cam"] as LivePermKind[]).forEach((k) => {
          if (next[k] && now - next[k] > 14000) {
            next[k] = 0;
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }, 2000);
    return () => clearInterval(t);
  }, []);

  /* الشات العام — سكرول لآخر رسالة أوتوماتيك */
  useEffect(() => {
    const el = chatListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length]);

  /* الاسم اتبدل من فوق؟ نزامن حقل تغيير الاسم (طلب المستخدم) */
  useEffect(() => {
    setRenameInput(myName);
  }, [myName]);

  /* توليد QR دخول الغرفة — رابط مباشر ديناميكي على الدومين الحالي
   * (${window.location.origin}/?room=CODE) — أي حد يمسحه يدخلك الغرفة فورًا */
  useEffect(() => {
    if (!open || info.role !== "host" || !info.code) {
      setRoomQr("");
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const QR = await import("qrcode");
        const url = await QR.toDataURL(roomLink(info.code ?? ""), {
          width: 320,
          margin: 1,
          errorCorrectionLevel: "M",
          color: { dark: "#4c1d95", light: "#ffffff" },
        });
        if (alive) setRoomQr(url);
      } catch {
        if (alive) setRoomQr("");
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, info.role, info.code]);

  if (!open) return null;

  const busy = info.status === "connecting";
  const asHost = info.role === "host";
  const asGuest = info.role === "guest";
  const active = asHost || asGuest;
  const members = info.members ?? [];
  const perms = info.perms ?? { write: true, mic: true, cam: true };
  const waiting = asGuest && info.status === "waiting";

  /* إجمالي الرسايل الخاصة غير المقروءة للضيف (كلها من المشرف) */
  const guestDmUnread = Object.values(dmUnread).reduce((a, b) => a + b, 0);

  const copyText = async (txt: string, kind: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(kind);
      toast.success(kind === "code" ? "الكود اتنسخ — ابعته لزمايلك" : "الرابط اتنسخ — ابعته لزمايلك");
      setTimeout(() => setCopied(null), 1600);
    } catch {
      toast.error("معرفش أنسخ — حدد الكود بإيدك واعمل نسخ");
    }
  };

  const sendRequest = (kind: LivePermKind) => {
    if (pending[kind]) return;
    onRequestPerm(kind);
    setPending((prev) => ({ ...prev, [kind]: Date.now() }));
    toast.info(`طلبك بخصوص ${KIND_LABEL[kind]} وصل للمشرف — استنى موافقته`);
  };

  const sendChatMsg = () => {
    const txt = chatInput.trim();
    if (!txt) return;
    onSendChat(txt);
    setChatInput("");
  };

  /* كلمة سر المشرف — غلط؟ مفيش إنشاء غرفة (طلب المستخدم) */
  const submitAdminPw = () => {
    if (adminPw.trim() === ADMIN_PASSWORD) {
      setPanel("create");
      onCreate();
    } else {
      setAdminPw("");
      toast.error("كلمة السر غلط — إنشاء الغرفة للمشرف بس");
    }
  };

  /* أبدأ التصويت — سؤال سريع واختيارين (طلب المستخدم) */
  const submitPoll = () => {
    const opts = [pollOpt1, pollOpt2].map((s) => s.trim()).filter(Boolean);
    if (!pollQ.trim() || opts.length < 2) {
      toast.error("اكتب السؤال واختيارين على الأقل");
      return;
    }
    onStartPoll(pollQ.trim(), opts);
  };

  const allMuted =
    members.some((m) => !m.host) &&
    members.every((m) => m.host || !m.mic);

  const presenceLabel = (p: LivePresence | undefined): string =>
    p === "away"
      ? "فاتح تطبيق آخر — مش شايف الصفحة دلوقتي"
      : p === "gone"
        ? "غادر الغرفة أو اتقطع"
        : "متواجد في الصفحة ومتابع معاك";

  return (
    <div
      className="live-overlay"
      onClick={() => {
        if (!active && !busy) onClose();
      }}
    >
      <div
        dir="rtl"
        className="live-card"
        data-wide={
          (panel === "create" && asHost && !!info.code && info.status === "ready") ||
          (asGuest && info.status === "ready")
            ? "1"
            : undefined
        }
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="الغرفة المشتركة المباشرة"
      >
        {/* الهيدر */}
        <div className="live-head">
          <span className="live-head-ic" aria-hidden="true">
            <Radio className="h-4.5 w-4.5" />
          </span>
          <div className="flex-1 min-w-0">
            <h2 className="live-title">الغرفة المشتركة المباشرة</h2>
            <p className="live-sub">
              بث لايف من جهاز لجهاز — من غير تسجيل ولا قاعدة بيانات، الاتصال بيتعمل على طول
            </p>
          </div>
          {!busy && (
            <button
              type="button"
              className="live-close"
              aria-label="اقفل النافذة"
              onClick={onClose}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* ===== شاشة الاختيار ===== */}
        {panel === "home" && !active && (
          <div className="live-body">
            <button
              type="button"
              className="live-big-btn live-big-host"
              onClick={() => setPanel("auth")}
            >
              <span className="live-big-ic">
                <Lock className="h-5 w-5" />
              </span>
              <span className="live-big-txt">
                <b>إنشاء غرفة جديدة — للمشرف بس</b>
                <span>محمية بكلمة سر المشرف — وأنت اللي بتسمح للناس بالكلام والكتابة</span>
              </span>
            </button>
            <button
              type="button"
              className="live-big-btn live-big-guest"
              onClick={() => setPanel("join")}
            >
              <span className="live-big-ic">
                <LogIn className="h-5 w-5" />
              </span>
              <span className="live-big-txt">
                <b>الانضمام لغرفة بكود</b>
                <span>اكتب كود 5 أرقام اللي صاحبك بعته — وهتستنى موافقة المشرف</span>
              </span>
            </button>
            <p className="live-note">
              الغرفة بتشتغل على المستند الرئيسي المفتوح قدامك — النص التاني ملوش بث
            </p>
          </div>
        )}

        {/* ===== كلمة سر المشرف — من غيرها مفيش إنشاء غرفة (طلب المستخدم) ===== */}
        {panel === "auth" && !active && (
          <div className="live-body">
            <div className="live-pw-flag">
              <ShieldCheck className="h-4 w-4" />
              إنشاء الغرفة محمي — اكتب كلمة سر المشرف (الطلبة يدخلوا بالانضمام بس)
            </div>
            <label className="live-input-label" htmlFor="live-admin-pw">
              كلمة سر المشرف
            </label>
            <input
              id="live-admin-pw"
              className="live-input"
              type="password"
              inputMode="numeric"
              placeholder="••••"
              value={adminPw}
              onChange={(e) => setAdminPw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && adminPw.trim()) submitAdminPw();
              }}
              autoFocus
            />
            <button
              type="button"
              className="live-primary-btn"
              disabled={!adminPw.trim()}
              onClick={submitAdminPw}
            >
              <Lock className="h-4 w-4" />
              دخول المشرف وفتح الغرفة
            </button>
            <button type="button" className="live-back-btn" onClick={() => setPanel("home")}>
              رجوع
            </button>
          </div>
        )}

        {/* ===== إنشاء غرفة / شاشة المشرف — للمشرف بس (طلب المستخدم) ===== */}
        {panel === "create" && asHost && (
          <div className="live-body">
            {busy && !info.code && (
              <div className="live-center">
                <Loader2 className="h-7 w-7 animate-spin text-violet-600" />
                <p className="live-center-txt">جاري فتح الغرفة وتسجيل الكود...</p>
              </div>
            )}

            {info.status === "error" && info.error && !busy && (
              <div className="live-error">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{info.error}</span>
              </div>
            )}

            {info.code && (info.status === "ready" || busy) && (
              <>
                <div className="live-code-box">
                  <span className="live-code-label">كود الغرفة (5 أرقام) — ابعته لزمايلك</span>
                  <span className="live-code" dir="ltr">
                    {info.code}
                  </span>
                  <div className="live-copy-row">
                    <button
                      type="button"
                      className="live-copy-btn"
                      onClick={() => void copyText(info.code ?? "", "code")}
                    >
                      {copied === "code" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      {copied === "code" ? "اتنسخ" : "نسخ الكود"}
                    </button>
                    <button
                      type="button"
                      className="live-copy-btn"
                      onClick={() => void copyText(roomLink(info.code ?? ""), "link")}
                    >
                      {copied === "link" ? <Check className="h-4 w-4" /> : <LinkIcon />}
                      {copied === "link" ? "اتنسخ" : "نسخ الرابط"}
                    </button>
                  </div>
                  <span className="live-link" dir="ltr">
                    {roomLink(info.code ?? "")}
                  </span>

                  {/* ===== QR دخول الغرفة — امسحه ويدخلك فورًا من غير ما تكتب الكود (طلب المستخدم) ===== */}
                  {roomQr && (
                    <div className="live-qr-box" data-big={qrBig || undefined}>
                      <img className="live-qr-img" src={roomQr} alt="QR دخول الغرفة المباشرة" />
                      <span className="live-qr-label">
                        امسح الكود بكاميرا الموبايل — البرنامج هيفتح وهيدخلك الغرفة فورًا من غير ما تكتب الكود
                      </span>
                      <div className="live-qr-actions">
                        <button type="button" className="live-qr-btn" onClick={() => setQrBig((v) => !v)}>
                          {qrBig ? "تصغير" : "تكبير"}
                        </button>
                        <a
                          className="live-qr-btn"
                          href={roomQr}
                          download={`live-room-${info.code}.png`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          تحميل الصورة
                        </a>
                      </div>
                    </div>
                  )}
                </div>

                <div className="live-stats">
                  <div className="live-stat live-stat-ok">
                    <Clock className="h-4 w-4" />
                    <span>
                      مدة البث: <b dir="ltr">{fmtLiveDur(elapsedMs)}</b>
                    </span>
                  </div>
                  <div className="live-stat">
                    <Users className="h-4 w-4" />
                    <span>
                      المتصلين: <b>{members.length || info.peers || 1}</b>
                    </span>
                  </div>
                  <div className="live-stat live-stat-ok">
                    <Wifi className="h-4 w-4" />
                    <span>البث شغال لايف</span>
                  </div>
                </div>

                {/* ===== طلبات الدخول — غرفة الانتظار (طلب المستخدم) ===== */}
                {joinReqs.length > 0 && (
                  <div className="live-join-reqs">
                    <span className="live-people-title-sm">
                      <UserPlus className="h-3.5 w-3.5" />
                      طلبات دخول مستنياك ({joinReqs.length})
                    </span>
                    {joinReqs.map((r) => (
                      <div className="live-join-req" key={r.id}>
                        <span className="live-join-name">
                          <UserPlus className="h-3.5 w-3.5 shrink-0" />
                          <b>{r.name}</b>
                          عايز يدخل الغرفة
                        </span>
                        <span className="live-join-btns">
                          <button
                            type="button"
                            className="live-accept-btn"
                            onClick={() => onApproveJoin(r.id)}
                          >
                            قبول دخول ✅
                          </button>
                          <button
                            type="button"
                            className="live-reject-btn"
                            onClick={() => onRejectJoin(r.id)}
                          >
                            رفض ❌
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* ===== مشاركة الشاشة للمشرف — بتظهر لو الجهاز بيدعم بس (طلب المستخدم) ===== */}
                {screenSupported && (
                  <button
                    type="button"
                    className="live-screen-btn"
                    data-on={screenActive || undefined}
                    onClick={onToggleScreen}
                  >
                    <MonitorUp className="h-4 w-4" />
                    {screenActive ? "إيقاف مشاركة الشاشة" : "مشاركة الشاشة 🖥️"}
                  </button>
                )}

                {/* ===== مؤشر الليزر — المشرف بيشاور على السطور وكل المتصلين شايفين النقطة (طلب المستخدم) ===== */}
                <button
                  type="button"
                  className="live-laser-btn"
                  data-on={laserOn || undefined}
                  onClick={onToggleLaser}
                >
                  <Crosshair className="h-4 w-4" />
                  {laserOn
                    ? "إيقاف مؤشر الليزر 🔴"
                    : "مؤشر الليزر — أشاور على السطور والقوانين وهم يشوفوا"}
                </button>

                {/* ===== صلاحيات المشرف على الكل — سويتشات (طلب المستخدم) ===== */}
                <div className="live-people">
                  <div className="live-people-head">
                    <span className="live-people-title">
                      <ShieldCheck className="h-4 w-4" />
                      صلاحيات المشرف — للكل
                    </span>
                  </div>
                  <div className="live-all-row">
                    <AllSwitch
                      icon={<Keyboard className="h-3.5 w-3.5" />}
                      label="الكتابة"
                      tone="violet"
                      on={info.mode === "edit"}
                      onToggle={(v) => onSetAll("write", v)}
                    />
                    <AllSwitch
                      icon={<Mic className="h-3.5 w-3.5" />}
                      label="المايك"
                      tone="green"
                      on={members.filter((m) => !m.host && m.mic).length > 0}
                      onToggle={(v) => onSetAll("mic", v)}
                    />
                    <AllSwitch
                      icon={<Video className="h-3.5 w-3.5" />}
                      label="الكاميرا"
                      tone="green"
                      on={members.filter((m) => !m.host && m.cam).length > 0}
                      onToggle={(v) => onSetAll("cam", v)}
                    />
                  </div>

                  {/* الوضع السريع: مشاهدة فقط / تعديل مشترك */}
                  <div className="live-mode-row">
                    <button
                      type="button"
                      className={`live-mode-btn ${info.mode === "view" ? "active" : ""}`}
                      onClick={() => onSetAll("write", false)}
                    >
                      <Eye className="h-4 w-4" />
                      <b>مشاهدة فقط</b>
                      <span>الزمايل يشوفوا ويسمعوا — وميقدروش يكتبوا</span>
                    </button>
                    <button
                      type="button"
                      className={`live-mode-btn ${info.mode === "edit" ? "active" : ""}`}
                      onClick={() => onSetAll("write", true)}
                    >
                      <PencilLine className="h-4 w-4" />
                      <b>تعديل مشترك</b>
                      <span>فتح الكتابة للكل مرة واحدة</span>
                    </button>
                  </div>

                  {/* مزامنة التمرير — قسم صلاحيات المشرف (طلب المستخدم) */}
                  <div className="live-extra live-follow">
                    <ExtraSwitch
                      label="مزامنة التمرير — خلّي الكل يتابع شاشتي"
                      tone="green"
                      on={cfg.scrollSync}
                      onToggle={(v) => onSetCfg({ scrollSync: v })}
                    />
                  </div>

                  {/* ===== تحكم إضافي للمشرف (طلب المستخدم) ===== */}
                  <div className="live-extra">
                    <span className="live-people-title-sm">
                      <Lock className="h-3.5 w-3.5" />
                      تحكم إضافي على الضيوف
                    </span>
                    <ExtraSwitch
                      label="قفل الشات والتعليقات"
                      tone="violet"
                      on={cfg.chatLocked}
                      onToggle={(v) => onSetCfg({ chatLocked: v })}
                    />
                    <ExtraSwitch
                      label="منع نسخ النص للضيوف"
                      tone="violet"
                      on={cfg.copyBlocked}
                      onToggle={(v) => onSetCfg({ copyBlocked: v })}
                    />
                    <ExtraSwitch
                      label="منع تحميل الملف للضيوف"
                      tone="violet"
                      on={cfg.downloadBlocked}
                      onToggle={(v) => onSetCfg({ downloadBlocked: v })}
                    />
                    <ExtraSwitch
                      label="منع تغيير الاسم أثناء البث"
                      tone="violet"
                      on={cfg.nameLocked}
                      onToggle={(v) => onSetCfg({ nameLocked: v })}
                    />
                    {/* كتم صوت الجميع — أيقونة تفعيل زي السويتشات بالظبط (طلب المستخدم) */}
                    <div className="live-mute-toggle" data-on={allMuted ? "1" : undefined}>
                      <span className="live-mute-ic" aria-hidden="true">
                        {allMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                      </span>
                      <span className="live-mute-label">
                        كتم صوت الجميع (Mute All)
                        <b>{allMuted ? "— الكل مكتوم دلوقتي" : "— المايكات مفتوحة"}</b>
                      </span>
                      <SwitchKnob
                        tone="green"
                        on={allMuted}
                        label="كتم صوت الجميع"
                        onClick={() => (allMuted ? onSetAll("mic", true) : onMuteAll())}
                      />
                    </div>
                  </div>

                  {/* قائمة المتصلين — سويتش + رسالة خاصة + طرد لكل واحد (طلب المستخدم) */}
                  <div className="live-people-list">
                    <span className="live-people-title-sm">
                      <Users className="h-3.5 w-3.5" />
                      المتصلين ({members.length}) — السويتش بيسمح ويمنع على طول
                    </span>
                    {members.map((m) => {
                      const unread = dmUnread[m.id] ?? 0;
                      const pres = m.presence ?? "active";
                      return (
                        <div className="live-person" key={m.id} data-gone={pres === "gone" ? "1" : undefined}>
                          {/* مؤشر الحضور — أخضر متوهج / أصفر فاتح حاجة تانية / رمادي غادر (طلب المستخدم) */}
                          <span
                            className="live-presence"
                            data-p={pres}
                            title={presenceLabel(pres)}
                            aria-label={presenceLabel(pres)}
                          />
                          <span
                            className="live-person-dot"
                            data-live={m.audio || m.video ? "1" : undefined}
                            aria-hidden="true"
                          />
                          <span className="live-person-name">
                            {m.name}
                            {m.host && <b className="live-person-admin">المشرف</b>}
                            {pres === "gone" && <b className="live-person-gone">(غادر)</b>}
                            {/* علامة الإيد — الضيف عايز يتكلم (طلب المستخدم) */}
                            {m.hand && <Hand className="live-hand-badge" aria-label="إيد مرفوعة" />}
                          </span>
                          {m.host ? (
                            <span className="live-person-full">صلاحيات كاملة</span>
                          ) : (
                            <span className="live-person-actions">
                              {/* إيد مرفوعة؟ زرار فتح المايك له لوحده (طلب المستخدم) */}
                              {m.hand && (
                                <button
                                  type="button"
                                  className="live-hand-open"
                                  title={`افتح المايك لـ${m.name} — عايز يتكلم ✋`}
                                  onClick={() => onForceMedia(m.id, "mic", true)}
                                >
                                  <Hand className="h-3 w-3" />
                                  افتح مايكه
                                </button>
                              )}
                              <PermSwitch
                                tone="violet"
                                label="الكتابة"
                                icon={<Keyboard className="h-2.5 w-2.5" />}
                                on={m.write}
                                onClick={() => onSetPerm(m.id, "write", !m.write)}
                              />
                              <PermSwitch
                                tone="green"
                                label="المايك"
                                icon={<Mic className="h-2.5 w-2.5" />}
                                on={m.mic}
                                onClick={() => onSetPerm(m.id, "mic", !m.mic)}
                              />
                              <PermSwitch
                                tone="green"
                                label="الكاميرا"
                                icon={<Video className="h-2.5 w-2.5" />}
                                on={m.cam}
                                onClick={() => onSetPerm(m.id, "cam", !m.cam)}
                              />
                              {/* تحكم عن بُعد مباشر — المشرف بيفتح/يقفل جهاز المستخدم نفسه (طلب المستخدم) */}
                              <button
                                type="button"
                                className={`live-force-btn${m.audio ? " on" : ""}`}
                                title={
                                  m.audio
                                    ? `كتم المايك عن بُعد 🎤 — ${m.name}`
                                    : `تشغيل المايك عن بُعد 🎤 — ${m.name}`
                                }
                                aria-label={`تشغيل أو كتم مايك ${m.name} عن بُعد`}
                                onClick={() => onForceMedia(m.id, "mic", !m.audio)}
                              >
                                {m.audio ? (
                                  <Mic className="h-3.5 w-3.5" />
                                ) : (
                                  <MicOff className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                className={`live-force-btn${m.video ? " on" : ""}`}
                                title={
                                  m.video
                                    ? `إيقاف الكاميرا عن بُعد 📷 — ${m.name}`
                                    : `تشغيل الكاميرا عن بُعد 📷 — ${m.name}`
                                }
                                aria-label={`تشغيل أو إيقاف كاميرا ${m.name} عن بُعد`}
                                onClick={() => onForceMedia(m.id, "cam", !m.video)}
                              >
                                {m.video ? (
                                  <Video className="h-3.5 w-3.5" />
                                ) : (
                                  <VideoOff className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                className="live-dm-btn"
                                title="رسالة خاصة 💬"
                                aria-label={`رسالة خاصة مع ${m.name}`}
                                onClick={() => onOpenDm(m)}
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                {unread > 0 && (
                                  <span className="live-dm-badge" aria-hidden="true">
                                    {unread > 9 ? "+9" : unread}
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                className="live-kick-btn"
                                title="طرد من البث (Kick) 🚫 — بيخرجه فورًا وممنوع يرجع"
                                aria-label={`طرد ${m.name} من البث`}
                                onClick={() => onKick(m.id)}
                              >
                                <Ban className="h-3.5 w-3.5" />
                                طرد
                              </button>
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* ===== تصويت سريع Quick Poll — سؤال في ثانيتين والنسب لايف (طلب المستخدم) ===== */}
                <div className="live-poll">
                  <span className="live-people-title-sm">
                    <BarChart3 className="h-3.5 w-3.5" />
                    تصويت سريع — سؤال في ثانيتين والنسبة بتظهر لايف
                  </span>
                  {poll && !poll.closed ? (
                    <>
                      <b className="live-poll-q">{poll.question}</b>
                      <div className="live-poll-bars">
                        {poll.options.map((o, i) => {
                          const pct =
                            poll.voters > 0
                              ? Math.round(((poll.counts[i] ?? 0) / poll.voters) * 100)
                              : 0;
                          return (
                            <div className="live-poll-bar" key={i}>
                              <span className="live-poll-bar-label">{o}</span>
                              <span className="live-poll-bar-track" aria-hidden="true">
                                <span style={{ width: `${pct}%` }} />
                              </span>
                              <b className="live-poll-bar-pct" dir="ltr">
                                {pct}%
                              </b>
                            </div>
                          );
                        })}
                      </div>
                      <span className="live-poll-meta">صوّت {poll.voters} — النتايج بتتحديث لحظيًا</span>
                      <button type="button" className="live-poll-close" onClick={onClosePoll}>
                        قفل التصويت وعرض النتيجة النهائية
                      </button>
                    </>
                  ) : (
                    <>
                      <input
                        className="live-input"
                        placeholder="سؤال سريع — مثال: نكمل ولا ناخد بريك؟"
                        value={pollQ}
                        maxLength={160}
                        onChange={(e) => setPollQ(e.target.value)}
                      />
                      <div className="live-poll-opts">
                        <input
                          className="live-input"
                          value={pollOpt1}
                          maxLength={40}
                          aria-label="الاختيار الأول"
                          onChange={(e) => setPollOpt1(e.target.value)}
                        />
                        <input
                          className="live-input"
                          value={pollOpt2}
                          maxLength={40}
                          aria-label="الاختيار التاني"
                          onChange={(e) => setPollOpt2(e.target.value)}
                        />
                      </div>
                      <button type="button" className="live-primary-btn" onClick={submitPoll}>
                        <BarChart3 className="h-4 w-4" />
                        ابدأ التصويت 📊
                      </button>
                    </>
                  )}
                </div>

                {/* ===== شات الغرفة العام (طلب المستخدم) ===== */}
                <div className="live-chatbox">
                  <span className="live-people-title-sm">
                    <MessageSquare className="h-3.5 w-3.5" />
                    شات الغرفة
                    {cfg.chatLocked && <b className="live-chat-lock-note">— مقفول منك على الضيوف</b>}
                  </span>
                  <div className="live-chat-list" ref={chatListRef}>
                    {chat.length === 0 ? (
                      <span className="live-chat-empty">مفيش رسايل لسه — اكتب أول رسالة</span>
                    ) : (
                      chat.map((c) => (
                        <div
                          className={`live-chat-msg ${c.from === info.myId ? "mine" : ""}`}
                          key={c.id}
                        >
                          <b>{c.name}</b>
                          {c.text}
                        </div>
                      ))
                    )}
                  </div>
                  <div className="live-chat-input-row">
                    <input
                      className="live-chat-input"
                      placeholder="اكتب رسالة للغرفة..."
                      value={chatInput}
                      maxLength={400}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") sendChatMsg();
                      }}
                    />
                    <button
                      type="button"
                      className="live-chat-send"
                      aria-label="إرسال"
                      onClick={sendChatMsg}
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <button type="button" className="live-danger-btn" onClick={onLeave}>
                  إنهاء البث
                </button>
              </>
            )}
          </div>
        )}

        {/* ===== الانضمام بكود (5 أرقام) ===== */}
        {panel === "join" && !asGuest && !waiting && (
          <div className="live-body">
            {initialCode && isValidRoomCode(initialCode) && (
              <div className="live-link-flag">
                <ArrowRight className="h-3.5 w-3.5" />
                دخلته لغرفة صاحبك من الرابط — الكود اتعبي لوحده، دوس انضمام بس
              </div>
            )}
            <label className="live-input-label" htmlFor="live-code-input">
              اكتب كود الغرفة (5 أرقام — مثال: 48291)
            </label>
            <input
              id="live-code-input"
              className="live-input live-input-code"
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              placeholder="48291"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, "").slice(0, 5))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && codeInput.trim().length === 5) {
                  onJoin(normalizeRoomCode(codeInput), nameInput.trim());
                }
              }}
              autoFocus
            />
            <label className="live-input-label" htmlFor="live-name-input">
              اسمك (اختياري — عشان يظهر للمشرف في قائمة المتصلين)
            </label>
            <input
              id="live-name-input"
              className="live-input"
              placeholder="مثال: أحمد"
              value={nameInput}
              maxLength={24}
              onChange={(e) => setNameInput(e.target.value)}
            />
            {info.status === "error" && info.error && info.role === "guest" && (
              <div className="live-error">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{info.error}</span>
              </div>
            )}
            {busy && info.role === "guest" && (
              <div className="live-center">
                <Loader2 className="h-6 w-6 animate-spin text-violet-600" />
                <p className="live-center-txt">جاري الاتصال بصاحب الغرفة...</p>
              </div>
            )}
            <button
              type="button"
              className="live-primary-btn"
              disabled={codeInput.trim().length !== 5 || busy}
              onClick={() => onJoin(normalizeRoomCode(codeInput), nameInput.trim())}
            >
              <LogIn className="h-4 w-4" />
              انضمام للغرفة
            </button>
            <button type="button" className="live-back-btn" onClick={() => setPanel("home")}>
              رجوع
            </button>
          </div>
        )}

        {/* ===== غرفة الانتظار — في انتظار موافقة المشرف (طلب المستخدم) ===== */}
        {waiting && (
          <div className="live-body live-waiting">
            <span className="live-wait-ring" aria-hidden="true">
              <Loader2 className="h-7 w-7 animate-spin text-violet-600" />
            </span>
            <b className="live-wait-title">في انتظار موافقة المشرف</b>
            <p className="live-wait-sub">
              طلب دخولك وصل للمشرف باسم «{nameInput.trim() || "الضيف"}» — أول ما يقبل
              «قبول دخول» هتدخل الغرفة فورًا وتشوف المذكرة لايف
            </p>
            <button type="button" className="live-back-btn" onClick={onLeave}>
              إلغاء الدخول
            </button>
          </div>
        )}

        {/* ===== الزائر المتصل (لما يفتح النافذة وهو داخل) ===== */}
        {asGuest && info.status === "ready" && (
          <div className="live-body">
            <div className="live-code-box">
              <span className="live-code-label">أنت متصل بغرفة</span>
              <span className="live-code" dir="ltr">
                {info.code}
              </span>
            </div>
            <div className="live-stats">
              <div className="live-stat live-stat-ok">
                <Clock className="h-4 w-4" />
                <span>
                  مدة البث: <b dir="ltr">{fmtLiveDur(elapsedMs)}</b>
                </span>
              </div>
              <div className="live-stat live-stat-ok">
                <Wifi className="h-4 w-4" />
                <span>
                  {perms.write
                    ? "المشرف فتحلك الكتابة — اكتب عادي والكل يشوفك"
                    : "وضع مشاهدة واستماع — والمشرف هو اللي بيدي الإذن"}
                </span>
              </div>
            </div>

            {/* ===== اللي جوه اللايف — أسماء المتصلين كلهم بنقط حضورهم (طلب المستخدم) ===== */}
            <div className="live-members-chips">
              <span className="live-people-title-sm">
                <Users className="h-3.5 w-3.5" />
                اللي جوه اللايف ({members.length})
              </span>
              <div className="live-chips">
                {members.map((m) => (
                  <span
                    className="live-chip"
                    key={m.id}
                    data-gone={m.presence === "gone" ? "1" : undefined}
                  >
                    <span
                      className="live-presence"
                      data-p={m.presence ?? "active"}
                      title={presenceLabel(m.presence)}
                      aria-label={presenceLabel(m.presence)}
                    />
                    {m.name}
                    {m.host && <b className="live-chip-admin">— المشرف</b>}
                  </span>
                ))}
              </div>
            </div>

            {/* طلب صلاحيات من المشرف (طلب المستخدم) */}
            <div className="live-perm-reqs">
              <span className="live-people-title-sm">
                <UserCheck className="h-3.5 w-3.5" />
                طلب إذن من المشرف:
              </span>
              <div className="live-req-btns">
                <button
                  type="button"
                  className="live-req-btn"
                  data-on={perms.write || undefined}
                  disabled={perms.write || !!pending.write}
                  onClick={() => sendRequest("write")}
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  {perms.write ? "الكتابة مفتوحة" : pending.write ? "طلبك وصل..." : "طلب الكتابة"}
                </button>
                <button
                  type="button"
                  className="live-req-btn"
                  data-on={perms.mic || undefined}
                  disabled={perms.mic || !!pending.mic}
                  onClick={() => sendRequest("mic")}
                >
                  <Mic className="h-3.5 w-3.5" />
                  {perms.mic ? "المايك مسموح" : pending.mic ? "طلبك وصل..." : "طلب المايك"}
                </button>
                <button
                  type="button"
                  className="live-req-btn"
                  data-on={perms.cam || undefined}
                  disabled={perms.cam || !!pending.cam}
                  onClick={() => sendRequest("cam")}
                >
                  <Video className="h-3.5 w-3.5" />
                  {perms.cam ? "الكاميرا مسموحة" : pending.cam ? "طلبك وصل..." : "طلب الكاميرا"}
                </button>
              </div>
            </div>

            {/* زرار ارفع إيد — المايكات مقفولة عشان الدوشة؟ ارفع إيد والمشرف يفتحلك لوحده (طلب المستخدم) */}
            <button
              type="button"
              className="live-hand-btn"
              data-on={handRaised ? "1" : undefined}
              onClick={() => onRaiseHand(!handRaised)}
            >
              <Hand className="h-4 w-4" />
              {handRaised
                ? "إيدك مرفوعة ✋ — استنى المشرف يفتحلك المايك"
                : "ارفع إيدك ✋ — عايز أسأل أو أتكلم"}
            </button>

            {/* تغيير الاسم أثناء البث — بيقفل لو المشرف فعّل المنع (طلب المستخدم) */}
            <div className="live-rename-row">
              <label className="live-input-label" htmlFor="live-rename-input">
                اسمك في الغرفة {cfg.nameLocked ? "— مقفول من المشرف 🔒" : "— تقدر تغيّره في أي وقت"}
              </label>
              <div className="live-rename-fields">
                <input
                  id="live-rename-input"
                  className="live-input"
                  value={renameInput}
                  maxLength={24}
                  disabled={cfg.nameLocked}
                  onChange={(e) => setRenameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      const nn = renameInput.trim();
                      if (!nn || isReservedName(nn)) {
                        toast.error("الاسم ده محجوز للمشرف — اختار اسم تاني");
                        return;
                      }
                      onRenameSelf(nn);
                    }
                  }}
                />
                <button
                  type="button"
                  className="live-rename-btn"
                  disabled={cfg.nameLocked}
                  onClick={() => {
                    const nn = renameInput.trim();
                    if (!nn || isReservedName(nn)) {
                      toast.error("الاسم ده محجوز للمشرف — اختار اسم تاني");
                      return;
                    }
                    onRenameSelf(nn);
                  }}
                >
                  <PencilLine className="h-3.5 w-3.5" />
                  غيّر
                </button>
              </div>
              {cfg.nameLocked && (
                <span className="live-rename-locked">المشرف قفل تغيير الاسم أثناء البث — الاسم ثابت</span>
              )}
            </div>

            {/* رسالة خاصة للمشرف — سؤال سري بينك وبينه بس (طلب المستخدم) */}
            <button
              type="button"
              className="live-dm-host-btn"
              onClick={onOpenDmHost}
            >
              <MessageCircle className="h-4 w-4" />
              رسالة خاصة للمشرف 🔒
              {guestDmUnread > 0 && (
                <span className="live-dm-badge" aria-hidden="true">
                  {guestDmUnread > 9 ? "+9" : guestDmUnread}
                </span>
              )}
            </button>

            {/* شات الغرفة — لو المشرف قفله الضيف مش هيكتب */}
            <div className="live-chatbox">
              <span className="live-people-title-sm">
                <MessageSquare className="h-3.5 w-3.5" />
                شات الغرفة
                {cfg.chatLocked && <b className="live-chat-lock-note">— مقفول من المشرف</b>}
              </span>
              <div className="live-chat-list" ref={chatListRef}>
                {chat.length === 0 ? (
                  <span className="live-chat-empty">مفيش رسايل لسه — اكتب أول رسالة</span>
                ) : (
                  chat.map((c) => (
                    <div
                      className={`live-chat-msg ${c.from === info.myId ? "mine" : ""}`}
                      key={c.id}
                    >
                      <b>{c.name}</b>
                      {c.text}
                    </div>
                  ))
                )}
              </div>
              {cfg.chatLocked ? (
                <div className="live-chat-locked">الشات مقفول من المشرف — مينفعش تكتب هنا</div>
              ) : (
                <div className="live-chat-input-row">
                  <input
                    className="live-chat-input"
                    placeholder="اكتب رسالة للغرفة..."
                    value={chatInput}
                    maxLength={400}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") sendChatMsg();
                    }}
                  />
                  <button
                    type="button"
                    className="live-chat-send"
                    aria-label="إرسال"
                    onClick={sendChatMsg}
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            <button type="button" className="live-danger-btn" onClick={onLeave}>
              خروج من الغرفة
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ===== سويتش تفعيل شيك — بيلف يمين وشمال (طلب المستخدم) ===== */
function SwitchKnob({
  tone,
  on,
  onClick,
  label,
  icon,
  small,
}: {
  tone: "violet" | "green";
  on: boolean;
  onClick: () => void;
  label: string;
  icon?: React.ReactNode;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      className={`live-switch${small ? " small" : ""}`}
      data-on={on ? "1" : undefined}
      data-tone={tone}
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={`${label}: ${on ? "مسموح" : "ممنوع"}`}
      onClick={onClick}
    >
      {icon && !small && <span className="live-switch-ic">{icon}</span>}
      <span className="live-switch-track" aria-hidden="true">
        <span className="live-switch-knob" />
      </span>
    </button>
  );
}

/* سويتش «للكل» — صف فيه الاسم والمفتاح */
function AllSwitch({
  icon,
  label,
  tone,
  on,
  onToggle,
}: {
  icon: React.ReactNode;
  label: string;
  tone: "violet" | "green";
  on: boolean;
  onToggle: (v: boolean) => void;
}) {
  return (
    <div className="live-all-item" data-on={on ? "1" : undefined}>
      <span className="live-all-label">
        {icon}
        {label}
      </span>
      <SwitchKnob tone={tone} on={on} onClick={() => onToggle(!on)} label={`${label} للكل`} />
    </div>
  );
}

/* سويتش فردي صغير جوه صف العضو */
function PermSwitch({
  tone,
  label,
  icon,
  on,
  onClick,
}: {
  tone: "violet" | "green";
  label: string;
  icon: React.ReactNode;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <span className="live-perm-wrap">
      <SwitchKnob tone={tone} on={on} onClick={onClick} label={label} small />
      <span className="live-perm-mini-ic" data-on={on ? "1" : undefined} aria-hidden="true">
        {icon}
      </span>
    </span>
  );
}

/* سويتش التحكم الإضافي — صف كامل باسم واضح */
function ExtraSwitch({
  label,
  tone,
  on,
  onToggle,
}: {
  label: string;
  tone: "violet" | "green";
  on: boolean;
  onToggle: (v: boolean) => void;
}) {
  return (
    <div className="live-extra-row" data-on={on ? "1" : undefined}>
      <span className="live-extra-label">{label}</span>
      <SwitchKnob tone={tone} on={on} onClick={() => onToggle(!on)} label={label} />
    </div>
  );
}

/* أيقونة الرابط — محلية عشان متلخبطش مع أي حاجة تانية */
function LinkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}
