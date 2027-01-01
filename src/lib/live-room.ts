/* ============ الغرفة المشتركة المباشرة (Live Room) — النسخة الثالثة ============
 * اتصال مباشر من جهاز لجهاز (Peer-to-Peer) بمكتبة PeerJS المجانية (via CDN)
 * — من غير قاعدة بيانات ولا تسجيل دخول ولا سيرفر خاص.
 *
 * الجديد في النسخة دي (طلب المستخدم):
 * • كود الغرفة 5 أرقام عشوائية بس (مثال: 48291) — من غير حروف ولا شرطات.
 * • غرفة انتظار (Waiting Room): أي ضيف بيدخل «في انتظار موافقة المشرف»،
 *   والمشرف بياخد إشعار باسمه مع زرارين: قبول دخول أو رفض.
 * • الطرد (Kick): المشرف يطرد أي عضو فورًا — وبيمنعه من الرجوع بنفس الاسم.
 * • صلاحيات المشرف: كتابة/مايك/كاميرا لكل واحد أو للكل + تحكم إضافي:
 *   قفل الشات — منع نسخ النص — منع تحميل الملف للضيوف + كتم صوت الجميع.
 * • شات عام للغرفة (بيتقفل من المشرف) + محادثة خاصة (DM) بين كل ضيف
 *   والمشرف بس — بعلامات استلام وقراءة زي الواتساب بالظبط:
 *   اتسّلت = ✓✓ رمادي — اتقريت = ✓✓ أزرق.
 * • مشاركة الشاشة للمشرف (getDisplayMedia) — بتجري على كل الضيوف
 *   بإطار كبير فوق المحرر + fullscreen — وبتقفل لوحدها لو اتقفلت من المتصفح.
 * • عداد مدة البث: بيبدأ مع إنشاء الغرفة، بيتزامن مع كل الضيوف
 *   (اللي يدخل متأخر بيشوف العداد بالثانية الصحيحة)، بصيغة 00:00
 *   ولو عدت ساعة بتتحول لـ 01:00:00.
 * • البث الصوتي/المرئي: WebRTC Mesh بجودة خفيفة (320×240 @ 15fps)
 *   عشان الموبايلات الضعيفة متتهنيجش.
 *
 * ملاحظة: البث بيشتغل على المستند الرئيسي بس (النص التاني ملوش بث). */

/* ---------- أنواع خفيفة لمكتبة PeerJS اللي بتتحمل من الـCDN ---------- */
export interface PeerCtor {
  new (id?: string, opts?: Record<string, unknown>): PeerInstance;
}
export interface PeerInstance {
  id: string;
  on(event: string, cb: (arg?: unknown) => void): void;
  connect(id: string, opts?: Record<string, unknown>): DataConn;
  call(id: string, stream: MediaStream, opts?: Record<string, unknown>): MediaConn;
  destroy(): void;
  reconnect(): void;
}
export interface DataConn {
  peer: string;
  open: boolean;
  metadata?: unknown;
  send(data: unknown): void;
  close(): void;
  on(event: string, cb: (arg?: unknown) => void): void;
}
export interface MediaConn {
  peer: string;
  metadata?: unknown;
  close(): void;
  on(event: string, cb: (arg?: unknown) => void): void;
  answer(stream?: MediaStream): void;
}

declare global {
  interface Window {
    Peer?: PeerCtor;
  }
}

/* ---------- الأنواع المشتركة ---------- */
export type LiveRoomMode = "view" | "edit";
export type LiveRole = "host" | "guest";
export type LiveStatus = "idle" | "connecting" | "waiting" | "ready" | "error";
export type LivePermKind = "write" | "mic" | "cam";
export type LiveStreamKind = "cam" | "screen";

export interface LivePerms {
  write: boolean;
  mic: boolean;
  cam: boolean;
}

/** عضو في الغرفة — المشرف هو مصدر الحقيقة والكل بيستلم نسخة كاملة */
export interface LiveMember {
  id: string;
  name: string;
  host: boolean;
  write: boolean;
  mic: boolean;
  cam: boolean;
  audio: boolean; // بي بث صوت دلوقتي
  video: boolean; // بي بث كاميرا دلوقتي
  hand?: boolean; // رفع إيد — عايز يتكلم (طلب المستخدم)
  presence?: LivePresence; // مؤشر الحضور: فاتح الصفحة / فاتح حاجة تانية / غادر
}

/** حالة التواجد — بيتكتشف من Page Visibility API + Heartbeat (طلب المستخدم) */
export type LivePresence = "active" | "away" | "gone";

/** طلب صلاحية (كتابة/مايك/كاميرا) من ضيف معتمد */
export interface LiveRequest {
  id: string;
  name: string;
  kind: LivePermKind;
  at: number;
}

/** طلب دخول من ضيف لسه واقف في غرفة الانتظار — محتاج موافقة المشرف */
export interface LiveJoinReq {
  id: string;
  name: string;
  at: number;
}

export interface LiveDocState {
  title: string;
  html: string;
}

/** رسالة في شات الغرفة العام */
export interface LiveChatMsg {
  id: string;
  from: string;
  name: string;
  text: string;
  ts: number;
  admin: boolean;
}

/** رسالة في المحادثة الخاصة (DM) — status لعلامات الاستلام والقراءة */
export interface LiveDmMsg {
  id: string;
  from: string;
  mine: boolean;
  text: string;
  ts: number;
  status: "sent" | "delivered" | "read";
}

/** تصويت سريع — المشرف بيعمل سؤال في ثانيتين والناس بتختار والنسبة بتظهر لايف (طلب المستخدم) */
export interface LivePoll {
  id: string;
  question: string;
  options: string[];
  counts: number[];
  voters: number;
  myVote?: number; // اختيار الضيف الحالي (لو صوّت)
  closed: boolean;
}

/** تحكم إضافي للمشرف على الضيوف (طلب المستخدم) */
export interface LiveCfg {
  chatLocked: boolean;
  copyBlocked: boolean;
  downloadBlocked: boolean;
  /** مزامنة التمرير — خلّي الكل يتابع شاشتي (طلب المستخدم) */
  scrollSync: boolean;
  /** منع تغيير الاسم أثناء البث — حقل الاسم بيتقفل عند الضيوف (طلب المستخدم) */
  nameLocked: boolean;
}

export const DEFAULT_LIVE_CFG: LiveCfg = {
  chatLocked: false,
  copyBlocked: false,
  downloadBlocked: false,
  scrollSync: false,
  nameLocked: false,
};

/** كلمة سر المشرف لفتح زرار إنشاء الغرفة — الطلبة يدخلوا بالانضمام بس (طلب المستخدم) */
export const ADMIN_PASSWORD = "12345";

/* ---------- رسايل القناة ---------- */
type WireMsg =
  | { t: "scroll"; ratio: number }
  | { t: "laser"; x: number; y: number; on: boolean }
  | { t: "hand"; up: boolean }
  | { t: "rename"; name: string }
  | { t: "rename_rejected"; reason: string }
  | { t: "poll"; id: string; question: string; options: string[] }
  | { t: "poll_vote"; id: string; idx: number }
  | {
      t: "poll_state";
      id: string;
      counts: number[];
      voters: number;
    }
  | { t: "poll_end"; id: string; counts: number[] }
  | { t: "ping"; ts: number }
  | { t: "pong"; ts: number }
  | { t: "presence"; state: "active" | "away" }
  | { t: "hello"; name: string }
  | {
      t: "welcome";
      mode: LiveRoomMode;
      peers: number;
      myId: string;
      roster: LiveMember[];
      elapsed: number;
      cfg: LiveCfg;
      chat: LiveChatMsg[];
    }
  | { t: "state"; title: string; html: string }
  | { t: "edit"; title: string; html: string }
  | { t: "mode"; mode: LiveRoomMode }
  | { t: "peers"; n: number }
  | { t: "roster"; list: LiveMember[] }
  | { t: "want"; kind: LivePermKind }
  | { t: "media"; audio: boolean; video: boolean }
  | { t: "force_media"; kind: "mic" | "cam"; on: boolean }
  | { t: "join_rejected"; reason: string }
  | { t: "kick" }
  | { t: "cfg"; cfg: LiveCfg }
  | { t: "chat"; msg: LiveChatMsg }
  | { t: "chat_send"; text: string; ts: number }
  | { t: "dm"; id: string; from: string; name: string; text: string; ts: number }
  | { t: "dm_ack"; id: string }
  | { t: "dm_read"; ids: string[] }
  | { t: "tick"; elapsed: number }
  | { t: "ended"; elapsed: number }
  | { t: "bye" };

/* ---------- الكود: 5 أرقام بس (طلب المستخدم) — مثال 48291 ---------- */
const PEER_ID_PREFIX = "notes-live-";
const CDN_URLS = [
  "https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js",
  "https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js",
  "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js",
];

/** جودة فيديو خفيفة عمدًا — موبايلات ضعيفة متتهنيجش (طلب المستخدم) */
export const LIVE_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 320 },
  height: { ideal: 240 },
  frameRate: { ideal: 15, max: 15 },
};

/** كود غرفة: 5 أرقام عشوائية — من غير حروف ولا شرطات (طلب المستخدم) */
export function genRoomCode(): string {
  let core = "";
  for (let i = 0; i < 5; i += 1) {
    core += String(Math.floor(Math.random() * 10));
  }
  return core;
}

/** اسم ضيف افتراضي لو محدش كتب اسمه — أرقام واضحة */
export function genGuestName(): string {
  const n = 1000 + Math.floor(Math.random() * 9000);
  return `ضيف ${n}`;
}

/* حماية أسماء المشرف — الضيف ممنوع يمثل نفسه مشرف (طلب المستخدم)
 * تشمل: المشرف، مشرف، Admin، Host، Supervisor وكل الشُبّه القريبة */
const RESERVED_NAME_RE =
  /^(المشرف|المشرفة|مشرف|مشرفة|الادمن|أدمن|ادمن|admin|administrator|host|supervisor|owner|moderator)$/i;

export function isReservedName(raw: string): boolean {
  const n = (raw || "").trim().replace(/\s+/g, " ");
  return RESERVED_NAME_RE.test(n);
}

/** تنظيف الاسم للدخول أو التغيير: لو اسم محجوز للمشرف → اسم ضيف تلقائي */
export function sanitizeGuestName(raw: string): string {
  const n = (raw || "").trim().replace(/\s+/g, " ").slice(0, 24);
  if (!n || isReservedName(n)) return genGuestName();
  return n;
}

/** الرابط المباشر للغرفة — اللي بيفتحه بيدخل في غرفة الانتظار فورًا */
export function roomLink(code: string): string {
  return `${window.location.origin}/?room=${encodeURIComponent(code)}`;
}

/** تنظيف أي كود/رابط لشكل 5 أرقام — من غير حروف ولا شرطات */
export function normalizeRoomCode(raw: string): string {
  const digits = (raw || "").replace(/\D/g, "");
  return digits.slice(0, 5);
}

export function isValidRoomCode(raw: string): boolean {
  return /^\d{5}$/.test(normalizeRoomCode(raw));
}

const peerIdForCode = (code: string) =>
  `${PEER_ID_PREFIX}${normalizeRoomCode(code)}`;

/** معرف فريد للرسايل (شات/DM) */
const uid = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** صيغة مدة البث: 00:00 — ولو عدت ساعة بتتحول تلقائيًا لـ 01:00:00 (طلب المستخدم) */
export function fmtLiveDur(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${p(h)}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

/* ---------- تحميل مكتبة PeerJS من الـCDN (مرة واحدة) ---------- */
let peerLibPromise: Promise<PeerCtor> | null = null;

export function loadPeerLib(): Promise<PeerCtor> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("no window"));
  }
  if (window.Peer) return Promise.resolve(window.Peer);
  if (!peerLibPromise) {
    peerLibPromise = new Promise<PeerCtor>((resolve, reject) => {
      let idx = 0;
      const tryNext = () => {
        if (idx >= CDN_URLS.length) {
          peerLibPromise = null;
          reject(new Error("مقدرتش أجيب مكتبة الاتصال من النت — اتأكد إن النت شغال وجرّب تاني"));
          return;
        }
        const s = document.createElement("script");
        s.src = CDN_URLS[idx];
        idx += 1;
        s.async = true;
        s.onload = () => {
          if (window.Peer) resolve(window.Peer);
          else tryNext();
        };
        s.onerror = () => {
          s.remove();
          tryNext();
        };
        document.head.appendChild(s);
      };
      tryNext();
    });
  }
  return peerLibPromise;
}

/* ---------- أحداث المحرك اللي الواجهة والمحرر بيسمعوها ---------- */
export interface LiveEngineEvents {
  onStatus: (info: {
    status: LiveStatus;
    role?: LiveRole;
    code?: string;
    mode?: LiveRoomMode;
    peers?: number;
    error?: string;
  }) => void;
  /** حالة جاية من الطرف التاني — المحرر هو اللي بيطبّقها على الورقة */
  onIncomingState: (st: LiveDocState) => void;
  onModeChange: (mode: LiveRoomMode) => void;
  /** القائمة الكاملة للمتصلين + معرّفي أنا (بتتحدث مع أي تغيير) */
  onRoster?: (list: LiveMember[], myId: string) => void;
  /** ضيف معتمد طالب صلاحية — المشرف يوافق أو يرفض */
  onRequest?: (req: LiveRequest) => void;
  /** ضيف واقف في غرفة الانتظار — المشرف يقبل دخوله أو يرفضه */
  onRequestJoin?: (req: LiveJoinReq) => void;
  /** طلب الدخول اتلغى (الضيف قفل الاتصال قبل الموافقة) */
  onJoinCancelled?: (id: string) => void;
  /** رسالة شات عامة جاية (أو echo لرسالتي) */
  onChat?: (msg: LiveChatMsg) => void;
  /** تاريخ شات الغرفة — بيوصلك وأنت بتدخل */
  onChatHistory?: (list: LiveChatMsg[]) => void;
  /** تحكم المشرف الإضافي اتغير (قفل شات/منع نسخ/منع تحميل) */
  onCfg?: (cfg: LiveCfg) => void;
  /** رسالة خاصة جاية من الطرف التاني */
  onDm?: (msg: { id: string; from: string; name: string; text: string; ts: number }) => void;
  /** رسالتك الخاصة وصلت لجهاز الطرف التاني — ✓✓ رمادي */
  onDmAck?: (id: string) => void;
  /** الطرف التاني فتح الشات وشاف رسايلك — ✓✓ أزرق */
  onDmRead?: (ids: string[]) => void;
  /** ستريم جاي من عضو (كاميرا/مايك) أو شاشة المشرف */
  onStream?: (uid: string, stream: MediaStream, kind: LiveStreamKind) => void;
  /** ستريم عضو خلص (قفل المايك/خرج/قفل المشاركة) */
  onStreamEnded?: (uid: string) => void;
  /** مزامنة التمرير جاية من المشرف — المحرر بيتحرك لنفس المكان (طلب المستخدم) */
  onScrollSync?: (ratio: number) => void;
  /** نقطة الليزر جاية من المشرف — نسبة من مقاس المستند (0-1) (طلب المستخدم) */
  onLaser?: (x: number, y: number, on: boolean) => void;
  /** تصويت سريع جديد من المشرف (طلب المستخدم) */
  onPoll?: (poll: LivePoll) => void;
  /** تحديث نتايج التصويت لايف (طلب المستخدم) */
  onPollState?: (id: string, counts: number[], voters: number) => void;
  /** التصويت اتقفل — النتايج النهائية (طلب المستخدم) */
  onPollEnd?: (id: string, counts: number[]) => void;
  /** طلب تغيير الاسم اترفض (مقفول أو اسم محجوز) */
  onRenameRejected?: (reason: string) => void;
  /** الستريم المحلي المجمّع اتغير (لعرض «أنت» في الشبكة) */
  onLocalStream?: (stream: MediaStream | null) => void;
  /** حالة بثي أنا اتغيرت */
  onMyMedia?: (audio: boolean, video: boolean) => void;
  /** مشاركة الشاشة اتغيرت حالتها */
  onScreenChanged?: (active: boolean, note?: string) => void;
  /** المشرف أنهى البث — المدة الإجمالية جاية معاه */
  onEnded?: (elapsedMs: number) => void;
  onClosed?: (reason: string) => void;
}

export class LiveRoomEngine {
  private peer: PeerInstance | null = null;
  private conns = new Map<string, DataConn>();
  private hostConn: DataConn | null = null;
  private role: LiveRole = "host";
  private code = "";
  private mode: LiveRoomMode = "view";
  private events: LiveEngineEvents;
  private destroyed = false;

  /* قائمة المتصلين — المشرف بيحتفظ بالأصل، والضيف بنسخة مرآة */
  private roster = new Map<string, LiveMember>();
  private myId = "";
  private myName = "";

  /* الوسائط */
  private micStream: MediaStream | null = null;
  private camStream: MediaStream | null = null;
  private mediaConns = new Map<string, MediaConn>();
  private remoteStreams = new Map<string, MediaStream>();
  private micOn = false;
  private camOn = false;

  /* غرفة الانتظار والطرد (طلب المستخدم) */
  private pending = new Map<string, { name: string; conn: DataConn; at: number }>();
  private banned = new Set<string>();

  /* تحكم المشرف الإضافي (طلب المستخدم) */
  private cfg: LiveCfg = { ...DEFAULT_LIVE_CFG };

  /* شات الغرفة العام — المشرف بيحتفظ بالتاريخ للجداد */
  private chatLog: LiveChatMsg[] = [];

  /* عداد البث (طلب المستخدم) */
  private startedAt = 0;
  private elapsedBase = 0;
  private tickTimer = 0;

  /* آخر حالة مستند عندها المشرف — للجديد اللي بيتوافق عليه في نص البث */
  private lastDoc: LiveDocState = { title: "", html: "" };

  /* مشاركة الشاشة (طلب المستخدم) */
  private screenStream: MediaStream | null = null;
  private screenConns = new Map<string, MediaConn>();

  /* مؤشر الحضور — Heartbeat كل 5 ثواني + انقطاع بعد 10 ثواني صمت (طلب المستخدم) */
  private hbTimer = 0;
  private lastPong = new Map<string, number>();
  private goneTimers = new Map<string, number>();

  /* التصويت السريع — المشرف بيحتفظ بالعداد ويوزع النتايج لايف (طلب المستخدم) */
  private poll: {
    id: string;
    question: string;
    options: string[];
    counts: number[];
    votes: Map<string, number>;
    closed: boolean;
    timer: number;
  } | null = null;

  constructor(events: LiveEngineEvents) {
    this.events = events;
  }

  get info() {
    return {
      role: this.role,
      code: this.code,
      mode: this.mode,
      peers: this.role === "host" ? this.roster.size : 0,
      connected: !!this.peer,
      myId: this.myId,
      members: Array.from(this.roster.values()),
      media: { audio: this.micOn, video: this.camOn },
      cfg: { ...this.cfg },
      elapsed: this.elapsedNow(),
      screenActive: !!this.screenStream,
    };
  }

  /** الجهاز بيدعم مشاركة الشاشة؟ (لابتوب/كمبيوتر — الموبايل لأ) */
  static get screenSupported(): boolean {
    return (
      typeof navigator !== "undefined" &&
      !!navigator.mediaDevices &&
      typeof navigator.mediaDevices.getDisplayMedia === "function"
    );
  }

  /* ============ عداد مدة البث (طلب المستخدم) ============ */
  /** ميلي ثانية من بداية البث — للضيف محسوبة من إشارة المشرف عشان تتزامن */
  elapsedNow(): number {
    if (this.role === "host") {
      return this.startedAt ? Date.now() - this.startedAt : 0;
    }
    return this.elapsedBase ? Math.max(0, Date.now() - this.elapsedBase) : 0;
  }

  /* ============ إنشاء غرفة (Host = المشرف) ============ */
  async createRoom(docState: LiveDocState): Promise<void> {
    const code = genRoomCode();
    this.role = "host";
    this.code = code;
    this.mode = "view";
    this.roster.clear();
    this.pending.clear();
    this.banned.clear();
    this.chatLog = [];
    this.cfg = { ...DEFAULT_LIVE_CFG };
    this.lastDoc = { ...docState };
    this.startedAt = 0;
    this.myId = "";
    this.events.onStatus({ status: "connecting", role: "host", code, mode: this.mode });
    try {
      const Peer = await loadPeerLib();
      this.guardAlive();
      const peer = new Peer(peerIdForCode(code));
      this.peer = peer;
      peer.on("open", () => {
        this.guardAlive();
        this.myId = peer.id;
        /* العداد بيبدأ أول ما الغرفة تفتح (طلب المستخدم) */
        this.startedAt = Date.now();
        this.roster.set(peer.id, {
          id: peer.id,
          name: "المشرف",
          host: true,
          write: true,
          mic: true,
          cam: true,
          audio: this.micOn,
          video: this.camOn,
          hand: false,
          presence: "active",
        });
        this.events.onRoster?.(this.rosterList(), this.myId);
        this.events.onStatus({
          status: "ready",
          role: "host",
          code: this.code,
          mode: this.mode,
          peers: this.roster.size,
        });
        /* تزامن دوري كل 20 ثانية — الضيف اللي ساعة جهازه بتضل يظبط عداده */
        this.tickTimer = window.setInterval(() => {
          if (this.destroyed || this.role !== "host") return;
          const elapsed = this.elapsedNow();
          this.forEachConn((c) => this.safeSend(c, { t: "tick", elapsed }));
        }, 20000);
        /* نبض الاتصال: كل 5 ثواني ping — مفيش رد 10 ثواني؟ العضو بيتعتبر مقطوع (طلب المستخدم) */
        this.hbTimer = window.setInterval(() => this.heartbeatTick(), 5000);
      });
      peer.on("connection", (arg?: unknown) => {
        const conn = arg as DataConn;
        if (!conn) return;
        this.wireHostConn(conn);
      });
      peer.on("call", (arg?: unknown) => {
        const mc = arg as MediaConn;
        if (!mc) return;
        this.wireIncomingMedia(mc);
      });
      peer.on("error", (arg?: unknown) => {
        const err = arg as { type?: string; message?: string } | undefined;
        // المعرّف اتاخد (تعارض كود نادر) — نولّد كود جديد من غير ما نكسر حاجة
        if (err?.type === "unavailable-id" && !this.destroyed) {
          void this.createRoom(this.lastDoc);
          return;
        }
        this.events.onStatus({
          status: "error",
          role: "host",
          code: this.code,
          error: livePeerErrorText(err?.type, err?.message),
        });
      });
      peer.on("disconnected", () => {
        if (!this.destroyed) {
          try { peer.reconnect(); } catch { /* بنسبه للحدث اللي بعده */ }
        }
      });
    } catch (err) {
      this.events.onStatus({
        status: "error",
        role: "host",
        code: this.code,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private wireHostConn(conn: DataConn) {
    this.conns.set(conn.peer, conn);
    conn.on("data", (arg?: unknown) => {
      const msg = arg as WireMsg | string | undefined;
      if (!msg || typeof msg === "string") return;
      if (msg.t === "hello") {
        const name = (msg.name || genGuestName()).slice(0, 24);
        /* مطرود قبل كده؟ رفض فوري وممنوع يدخل تاني (طلب المستخدم) */
        if (this.banned.has(name)) {
          this.safeSend(conn, {
            t: "join_rejected",
            reason: "أنت مطرود من الغرفة — المشرف منعك من الدخول تاني",
          });
          setTimeout(() => { try { conn.close(); } catch { /* مقفول */ } }, 150);
          return;
        }
        /* غرفة الانتظار: مفيش دخول مباشر — المشرف بيوافق أول (طلب المستخدم) */
        this.pending.set(conn.peer, { name, conn, at: Date.now() });
        this.events.onRequestJoin?.({ id: conn.peer, name, at: Date.now() });
        return;
      }
      if (msg.t === "pong") {
        // رد على النبض — الاتصال حي (طلب المستخدم)
        this.lastPong.set(conn.peer, Date.now());
        return;
      }
      if (msg.t === "presence") {
        // الضيف فاتح تاب تاني أو رجع للصفحة — يتحدث للكل (طلب المستخدم)
        const m = this.roster.get(conn.peer);
        if (m) {
          m.presence = msg.state;
          this.broadcastRoster();
        }
        return;
      }
      if (msg.t === "hand") {
        // رفع إيد — عايز يتكلم (طلب المستخدم)
        const m = this.roster.get(conn.peer);
        if (m) {
          m.hand = !!msg.up;
          this.broadcastRoster();
        }
        return;
      }
      if (msg.t === "rename") {
        // تغيير الاسم أثناء البث — ممنوع لو المقفول أو الاسم محجوز (طلب المستخدم)
        const m = this.roster.get(conn.peer);
        if (!m) return;
        if (this.cfg.nameLocked) {
          this.safeSend(conn, { t: "rename_rejected", reason: "المشرف قفل تغيير الاسم أثناء البث" });
          return;
        }
        const nn = sanitizeGuestName(String(msg.name || ""));
        if (isReservedName(String(msg.name || ""))) {
          this.safeSend(conn, { t: "rename_rejected", reason: "الاسم ده محجوز للمشرف — اختار اسم تاني" });
          return;
        }
        if (nn && nn !== m.name) {
          m.name = nn;
          this.broadcastRoster();
        }
        return;
      }
      if (msg.t === "poll_vote") {
        // صوت الضيف — إعادة حساب وتهزيع النتايج لايف (طلب المستخدم)
        if (!this.poll || this.poll.closed || this.poll.id !== msg.id) return;
        const idx = Math.max(0, Math.min(this.poll.options.length - 1, msg.idx | 0));
        this.poll.votes.set(conn.peer, idx);
        this.poll.counts = this.tallyPoll();
        const state: WireMsg = {
          t: "poll_state",
          id: this.poll.id,
          counts: this.poll.counts,
          voters: this.poll.votes.size,
        };
        this.forEachConn((c) => this.safeSend(c, state));
        this.events.onPollState?.(this.poll.id, this.poll.counts, this.poll.votes.size);
        return;
      }
      if (msg.t === "edit") {
        // تعديل من ضيف: بس اللي المشرف سامحله بالكتابة — والمحرر بيطبق ويعيد البث
        if (this.roster.get(conn.peer)?.write) {
          this.events.onIncomingState({ title: msg.title, html: msg.html });
        }
        return;
      }
      if (msg.t === "want") {
        const m = this.roster.get(conn.peer);
        if (m) this.events.onRequest?.({ id: conn.peer, name: m.name, kind: msg.kind, at: Date.now() });
        return;
      }
      if (msg.t === "media") {
        const m = this.roster.get(conn.peer);
        if (m) {
          m.audio = msg.audio;
          m.video = msg.video;
          this.broadcastRoster();
        }
        return;
      }
      if (msg.t === "chat_send") {
        const m = this.roster.get(conn.peer);
        if (!m) return;
        // الشات مقفول من المشرف؟ رسالته مش هتعدي (طلب المستخدم)
        if (this.cfg.chatLocked) {
          this.safeSend(conn, { t: "cfg", cfg: this.cfg });
          return;
        }
        const chat: LiveChatMsg = {
          id: uid(),
          from: conn.peer,
          name: m.name,
          text: String(msg.text || "").slice(0, 400),
          ts: msg.ts || Date.now(),
          admin: false,
        };
        this.pushChat(chat);
        this.forEachConn((c) => this.safeSend(c, { t: "chat", msg: chat }));
        this.events.onChat?.(chat);
        return;
      }
      if (msg.t === "dm") {
        // رسالة خاصة من ضيف — إقرار استلام فوري (✓✓ رمادي عند الراسل)
        const m = this.roster.get(conn.peer);
        this.safeSend(conn, { t: "dm_ack", id: msg.id });
        this.events.onDm?.({
          id: msg.id,
          from: conn.peer,
          name: m?.name || "ضيف",
          text: String(msg.text || "").slice(0, 600),
          ts: msg.ts,
        });
        return;
      }
      if (msg.t === "dm_ack") {
        this.events.onDmAck?.(msg.id);
        return;
      }
      if (msg.t === "dm_read") {
        this.events.onDmRead?.(msg.ids || []);
        return;
      }
    });
    const drop = () => {
      // لو كان واقف في غرفة الانتظار — بلغ إن الطلب اتلغى
      if (this.pending.delete(conn.peer)) {
        this.events.onJoinCancelled?.(conn.peer);
      }
      this.dropMember(conn.peer);
    };
    conn.on("close", drop);
    conn.on("error", drop);
  }

  /* ============ نبض الاتصال + مؤشر الحضور (طلب المستخدم) ============ */
  private heartbeatTick() {
    if (this.destroyed || this.role !== "host") return;
    const now = Date.now();
    this.forEachConn((c) => this.safeSend(c, { t: "ping", ts: now }));
    this.roster.forEach((m) => {
      if (m.host) return;
      const last = this.lastPong.get(m.id) ?? 0;
      if (!last) return; // لسه أول 5 ثواني — مفيش قياس
      if (now - last > 22000) {
        // قطع فعلًا رغم إن المتصفح مقفول فجأة — شيله نهائيًا
        this.dropMember(m.id, true);
        return;
      }
      if (now - last > 10000 && m.presence !== "gone") {
        // مفيش رد 10 ثواني — يتعتم رمادي «غادر» لحد ما الرجوع أو الحذف (طلب المستخدم)
        m.presence = "gone";
        this.broadcastRoster();
      }
    });
  }

  /** حالة تواجدي أنا — فاتح الصفحة ولا فاتح حاجة تانية (Page Visibility) */
  setPresence(state: "active" | "away") {
    const me = this.roster.get(this.myId);
    if (me) {
      me.presence = state;
      if (this.role === "host") this.broadcastRoster();
    }
    if (this.role === "guest" && this.hostConn) {
      this.safeSend(this.hostConn, { t: "presence", state });
    }
  }

  /** خروج عضو: تنظيف قوائمه ووسائطه وإبلاغ الغرفة
   *  instant=false: بيتعلم «غادر» رمادي 10 ثواني وبعدين يتشال من القايمة (طلب المستخدم)
   *  instant=true (طرد/انقطاع طويل): يتشال على طول */
  private dropMember(id: string, instant = false) {
    const gone = this.goneTimers.get(id);
    if (gone) {
      window.clearTimeout(gone);
      this.goneTimers.delete(id);
    }
    const m = this.roster.get(id);
    if (!instant && m && !m.host && !this.destroyed) {
      m.presence = "gone";
      m.hand = false;
      m.audio = false;
      m.video = false;
      this.closeMediaFor(id);
      this.conns.delete(id);
      this.broadcastRoster();
      const t = window.setTimeout(() => {
        this.goneTimers.delete(id);
        if (this.roster.delete(id)) this.broadcastRoster();
      }, 10000);
      this.goneTimers.set(id, t);
      return;
    }
    const existed = this.roster.delete(id);
    this.conns.delete(id);
    this.closeMediaFor(id);
    if (existed && !this.destroyed) {
      this.broadcastRoster();
      this.events.onStatus({
        status: "ready",
        role: this.role,
        code: this.code,
        mode: this.mode,
        peers: Math.max(this.roster.size, 1),
      });
    }
  }

  /* ============ غرفة الانتظار: قبول / رفض / طرد (طلب المستخدم) ============ */

  /** قبول دخول ضيف من غرفة الانتظار — بيدخل فورًا بحالة المستند والعداد والشات */
  approveJoin(id: string) {
    if (this.role !== "host") return;
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    const member: LiveMember = {
      id,
      name: p.name,
      host: false,
      write: this.mode === "edit",
      mic: false,
      cam: false,
      audio: false,
      video: false,
      hand: false,
      presence: "active",
    };
    this.roster.set(id, member);
    /* أول نبض مسجل — من هنا بنقيس الانقطاع (طلب المستخدم) */
    this.lastPong.set(id, Date.now());
    this.safeSend(p.conn, {
      t: "welcome",
      mode: this.mode,
      peers: this.roster.size,
      myId: id,
      roster: this.rosterList(),
      elapsed: this.elapsedNow(),
      cfg: this.cfg,
      chat: this.chatLog.slice(-60),
    });
    this.safeSend(p.conn, { t: "state", title: this.lastDoc.title, html: this.lastDoc.html });
    this.broadcastRoster();
    // المشاركة شغالة؟ ابعت شاشة المشرف للمعتمد الجديد على طول
    if (this.screenStream) this.callMember(id, this.screenStream, "screen");
  }

  /** رفض ضيف من غرفة الانتظار — الخطب يوصله بسرّية ويتقفل اتصاله */
  rejectJoin(id: string, reason?: string) {
    if (this.role !== "host") return;
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    this.safeSend(p.conn, {
      t: "join_rejected",
      reason: reason || "المشرف رفض دخولك للغرفة",
    });
    setTimeout(() => { try { p.conn.close(); } catch { /* مقفول */ } }, 150);
  }

  /** طرد عضو من البث فورًا + منعه من الرجوع بنفس الاسم (طلب المستخدم) */
  kick(id: string) {
    if (this.role !== "host") return;
    const m = this.roster.get(id);
    if (!m || m.host) return;
    this.banned.add(m.name);
    const c = this.conns.get(id);
    if (c) this.safeSend(c, { t: "kick" });
    this.dropMember(id, true);
  }

  /* ============ الانضمام لغرفة (Guest) — بيمر بغرفة الانتظار ============ */
  async joinRoom(rawCode: string, name?: string): Promise<void> {
    const code = normalizeRoomCode(rawCode);
    this.role = "guest";
    this.code = code;
    this.mode = "view";
    this.roster.clear();
    this.chatLog = [];
    this.cfg = { ...DEFAULT_LIVE_CFG };
    /* حماية الأسماء المحجوزة — ممنوع تدخل باسم المشرف/Admin/Host (طلب المستخدم) */
    this.myName = sanitizeGuestName(name || "");
    this.elapsedBase = 0;
    this.events.onStatus({ status: "connecting", role: "guest", code, mode: this.mode });
    try {
      const Peer = await loadPeerLib();
      this.guardAlive();
      const peer = new Peer();
      this.peer = peer;
      peer.on("open", () => {
        this.guardAlive();
        this.myId = peer.id;
        const conn = peer.connect(peerIdForCode(code), { reliable: true });
        this.hostConn = conn;
        conn.on("open", () => {
          this.safeSend(conn, { t: "hello", name: this.myName || genGuestName() });
          /* بيان يعتذر: بيقف في غرفة الانتظار لحد ما المشرف يوافق (طلب المستخدم) */
          this.events.onStatus({
            status: "waiting",
            role: "guest",
            code,
            mode: this.mode,
          });
        });
        conn.on("data", (arg?: unknown) => {
          const msg = arg as WireMsg | string | undefined;
          if (!msg || typeof msg === "string") return;
          if (msg.t === "welcome") {
            this.mode = msg.mode;
            this.cfg = { ...DEFAULT_LIVE_CFG, ...(msg.cfg || {}) };
            this.elapsedBase = Date.now() - (msg.elapsed || 0);
            this.events.onCfg?.(this.cfg);
            this.applyRoster(msg.roster || []);
            this.events.onModeChange(msg.mode);
            this.events.onChatHistory?.(msg.chat || []);
            this.events.onStatus({
              status: "ready",
              role: "guest",
              code,
              mode: this.mode,
              peers: msg.peers,
            });
            return;
          }
          if (msg.t === "state") {
            this.events.onIncomingState({ title: msg.title, html: msg.html });
            return;
          }
          if (msg.t === "mode") {
            this.mode = msg.mode;
            this.events.onModeChange(msg.mode);
            return;
          }
          if (msg.t === "roster") {
            this.applyRoster(msg.list);
            return;
          }
          if (msg.t === "peers") {
            this.events.onStatus({
              status: "ready",
              role: "guest",
              code,
              mode: this.mode,
              peers: msg.n,
            });
            return;
          }
          if (msg.t === "cfg") {
            this.cfg = { ...DEFAULT_LIVE_CFG, ...(msg.cfg || {}) };
            this.events.onCfg?.(this.cfg);
            return;
          }
          if (msg.t === "chat") {
            this.events.onChat?.(msg.msg);
            return;
          }
          if (msg.t === "dm") {
            // وصلت رسالة خاصة — إقرار استلام فوري (✓✓ رمادي عند الراسل)
            this.safeSend(conn, { t: "dm_ack", id: msg.id });
            this.events.onDm?.({
              id: msg.id,
              from: msg.from,
              name: msg.name,
              text: String(msg.text || "").slice(0, 600),
              ts: msg.ts,
            });
            return;
          }
          if (msg.t === "dm_ack") {
            this.events.onDmAck?.(msg.id);
            return;
          }
          if (msg.t === "dm_read") {
            this.events.onDmRead?.(msg.ids || []);
            return;
          }
          if (msg.t === "tick") {
            // تزامن العداد مع ساعة المشرف (طلب المستخدم: العداد مش بيبدأ من الصفر)
            this.elapsedBase = Date.now() - (msg.elapsed || 0);
            return;
          }
          if (msg.t === "join_rejected") {
            this.cleanup();
            this.events.onStatus({
              status: "error",
              role: "guest",
              code,
              error: msg.reason || "المشرف رفض دخولك للغرفة",
            });
            return;
          }
          if (msg.t === "kick") {
            // المطرد بيخرج فورًا وممنوع يرجع (طلب المستخدم)
            this.cleanup();
            this.events.onStatus({ status: "idle" });
            this.events.onClosed?.("تم طردك من البث من المشرف — وممنوع تدخل الغرفة تاني");
            return;
          }
          if (msg.t === "force_media") {
            // المشرف فتح أو قفل مايك/كاميرا عن بُعد — ننفذ فورًا (طلب المستخدم)
            void this.toggleMedia(msg.kind, msg.on, true);
            if (msg.on) {
              this.events.onClosed?.(
                msg.kind === "mic"
                  ? "المشرف فتح لك المايك — بسمعك الغرفة دلوقتي"
                  : "المشرف فتح لك الكاميرا — بيشوفك الغرفة دلوقتي"
              );
            }
            return;
          }
          if (msg.t === "ping") {
            // رد فوري على نبض المشرف — الاتصال حي (طلب المستخدم)
            this.safeSend(conn, { t: "pong", ts: Date.now() });
            return;
          }
          if (msg.t === "scroll") {
            // مزامنة التمرير — ورقتي بتتحرك لمكان المشرف (طلب المستخدم)
            this.events.onScrollSync?.(msg.ratio);
            return;
          }
          if (msg.t === "laser") {
            // نقطة الليزر — بتظهر فوق المستند عند كل المتصلين (طلب المستخدم)
            this.events.onLaser?.(msg.x, msg.y, msg.on);
            return;
          }
          if (msg.t === "rename_rejected") {
            this.events.onRenameRejected?.(msg.reason || "تغيير الاسم مرفوض");
            return;
          }
          if (msg.t === "poll") {
            // تصويت سريع جديد — بطاقة التصويت بتظهر فورًا (طلب المستخدم)
            this.events.onPoll?.({
              id: msg.id,
              question: msg.question,
              options: msg.options,
              counts: msg.options.map(() => 0),
              voters: 0,
              closed: false,
            });
            return;
          }
          if (msg.t === "poll_state") {
            this.events.onPollState?.(msg.id, msg.counts, msg.voters);
            return;
          }
          if (msg.t === "poll_end") {
            this.events.onPollEnd?.(msg.id, msg.counts);
            return;
          }
          if (msg.t === "ended") {
            // المشرف أنهى البث — بلغ بالمدة الإجمالية (طلب المستخدم)
            this.cleanup();
            this.events.onStatus({ status: "idle" });
            this.events.onEnded?.(msg.elapsed || 0);
            return;
          }
        });
        conn.on("close", () => {
          if (this.destroyed) return;
          this.events.onClosed?.("اتقطع الاتصال بصاحب الغرفة — قفل الصفحة أو النت وقع");
          this.cleanup();
          this.events.onStatus({ status: "error", role: "guest", code, error: "الغرفة اتقفلت" });
        });
      });
      peer.on("call", (arg?: unknown) => {
        const mc = arg as MediaConn;
        if (!mc) return;
        this.wireIncomingMedia(mc);
      });
      peer.on("error", (arg?: unknown) => {
        const err = arg as { type?: string; message?: string } | undefined;
        if (err?.type === "peer-unavailable") {
          this.events.onStatus({
            status: "error",
            role: "guest",
            code,
            error: `مفيش غرفة شغالة بالكود ${code} — اتأكد إن صاحبك فاتح الغرفة من جهازه والكود صح`,
          });
          return;
        }
        this.events.onStatus({
          status: "error",
          role: "guest",
          code,
          error: livePeerErrorText(err?.type, err?.message),
        });
      });
    } catch (err) {
      this.events.onStatus({
        status: "error",
        role: "guest",
        code,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /** الضيف بيستلم نسخة القائمة — وبنهاية بيرتّب اتصالات الوسائط الجديدة */
  private applyRoster(list: LiveMember[]) {
    const next = new Map<string, LiveMember>();
    list.forEach((m) => next.set(m.id, { ...m }));
    this.roster = next;
    /* اسمي اتغير من المشرف أو أنا غيّرته — نزامن النسخة المحلية (طلب المستخدم) */
    const me = next.get(this.myId);
    if (me && me.name && me.name !== this.myName) this.myName = me.name;
    this.events.onRoster?.(this.rosterList(), this.myId);

    // ستريمات أعضاء خرجوا — تنظيف
    Array.from(this.remoteStreams.keys()).forEach((k) => {
      const owner = k.split("::")[0];
      if (!next.has(owner)) {
        this.closeMediaFor(owner);
      }
    });

    // صلاحيتي اتسحبت وأنا ببث؟ أقفل فورًا (المشرف أمنعني — وكتم الجميع بيعدي من هنا)
    const meNow = next.get(this.myId);
    if (meNow) {
      if (this.micOn && !meNow.mic) void this.toggleMedia("mic", false);
      if (this.camOn && !meNow.cam) void this.toggleMedia("cam", false);
    }

    // عضو جديد ودخلت وأنا ببث؟ أبدأ اتصال وسائط معاه على طول
    if ((this.micOn || this.camOn) && this.peer) {
      next.forEach((m) => {
        if (m.id !== this.myId && !this.hasMediaConn(m.id, "cam")) {
          this.callMember(m.id);
        }
      });
    }
  }

  private rosterList(): LiveMember[] {
    return Array.from(this.roster.values());
  }

  /* ============ إرسال الحالة المحلية (التزامن اللحظي) ============ */
  /** المحرر بيندّي عليها بعد كل تعديل محلي (مع debounce 150ms برّه هنا) */
  broadcastLocal(st: LiveDocState) {
    if (this.role === "host") {
      this.lastDoc = { ...st };
      this.forEachConn((c) =>
        this.safeSend(c, { t: "state", title: st.title, html: st.html })
      );
    } else if (this.hostConn && this.roster.get(this.myId)?.write) {
      this.safeSend(this.hostConn, { t: "edit", title: st.title, html: st.html });
    }
  }

  /** زرار الوضع السريع: بيمسك الكتابة للكل أو يفتحها للكل (طلب المستخدم) */
  setMode(mode: LiveRoomMode) {
    if (this.role !== "host") return;
    this.mode = mode;
    const write = mode === "edit";
    this.roster.forEach((m) => {
      if (!m.host) m.write = write;
    });
    this.forEachConn((c) => {
      this.safeSend(c, { t: "mode", mode });
      this.safeSend(c, { t: "roster", list: this.rosterList() });
    });
    this.events.onModeChange(mode);
    this.events.onRoster?.(this.rosterList(), this.myId);
    this.events.onStatus({
      status: "ready",
      role: "host",
      code: this.code,
      mode,
      peers: this.roster.size,
    });
  }

  /* ============ صلاحيات المشرف (طلب المستخدم) ============ */
  /** السماح أو المنع لشخص واحد — كتابة/مايك/كاميرا */
  setPerms(id: string, perms: Partial<LivePerms>) {
    if (this.role !== "host") return;
    const m = this.roster.get(id);
    if (!m || m.host) return;
    if (perms.write !== undefined) m.write = perms.write;
    if (perms.mic !== undefined) m.mic = perms.mic;
    if (perms.cam !== undefined) m.cam = perms.cam;
    this.broadcastRoster();
  }

  /** السماح أو المنع للكل مرة واحدة (ضغطة زرار) */
  setAllPerms(kind: LivePermKind, allow: boolean) {
    if (this.role !== "host") return;
    this.roster.forEach((m) => {
      if (!m.host) m[kind] = allow;
    });
    if (kind === "write") this.mode = allow ? "edit" : "view";
    this.forEachConn((c) => {
      if (kind === "write") this.safeSend(c, { t: "mode", mode: this.mode });
      this.safeSend(c, { t: "roster", list: this.rosterList() });
    });
    this.events.onModeChange(this.mode);
    this.events.onRoster?.(this.rosterList(), this.myId);
    this.events.onStatus({
      status: "ready",
      role: "host",
      code: this.code,
      mode: this.mode,
      peers: this.roster.size,
    });
  }

  private broadcastRoster() {
    const list = this.rosterList();
    this.forEachConn((c) => this.safeSend(c, { t: "roster", list }));
    this.events.onRoster?.(list, this.myId);
  }

  /** الضيف يبعت طلب صلاحية للمشرف */
  requestPerm(kind: LivePermKind): boolean {
    if (this.role !== "guest" || !this.hostConn) return false;
    const me = this.roster.get(this.myId);
    if (me && me[kind]) return true; // عندي الإذن أصلاً
    this.safeSend(this.hostConn, { t: "want", kind });
    return true;
  }

  /* ============ تحكم المشرف الإضافي (طلب المستخدم) ============ */

  /** قفل/فتح الشات + منع النسخ + منع التحميل — بتتطبق على الضيوف فورًا */
  setCfg(patch: Partial<LiveCfg>) {
    if (this.role !== "host") return;
    this.cfg = { ...this.cfg, ...patch };
    this.forEachConn((c) => this.safeSend(c, { t: "cfg", cfg: this.cfg }));
    this.events.onCfg?.(this.cfg);
  }

  /** كتم صوت الجميع بضغطة واحدة (Mute All — طلب المستخدم) */
  muteAll() {
    if (this.role !== "host") return;
    this.setAllPerms("mic", false);
  }

  /* ============ تحكم المشرف عن بُعد في مايك/كاميرا أي مستخدم (طلب المستخدم) ============
   * زرارين جنب كل اسم: تشغيل/كتم المايك 🎤 وتشغيل/إيقاف الكاميرا 📷 —
   * الضغطة بتوصل للجهاز التاني فورًا وبتشغّل أو تقفل الجهاز فعليًا،
   * والفتح عن بُعد بيمنح الصلاحية كمان عشان المستخدم يقدر يفتح لوحده بعدها */
  forceMedia(id: string, kind: "mic" | "cam", on: boolean): boolean {
    if (this.role !== "host") return false;
    const m = this.roster.get(id);
    if (!m || m.host) return false;
    if (on && !m[kind]) {
      m[kind] = true;
      /* فتح المايك له = إيده اتفتح معاه — علامة الإيد بتتشال لوحدها (طلب المستخدم) */
      if (kind === "mic") m.hand = false;
      this.broadcastRoster();
    }
    const c = this.conns.get(id);
    if (!c || !c.open) return false;
    this.safeSend(c, { t: "force_media", kind, on });
    return true;
  }

  /* ============ التصويت السريع Quick Poll (طلب المستخدم) ============ */

  private tallyPoll(): number[] {
    if (!this.poll) return [];
    const counts = this.poll.options.map(() => 0);
    this.poll.votes.forEach((idx) => {
      if (idx >= 0 && idx < counts.length) counts[idx] += 1;
    });
    return counts;
  }

  /** المشرف بيعمل سؤال سريع في ثانيتين — النتايج بتظهر لايف عند الكل */
  startPoll(question: string, options: string[]): LivePoll | null {
    if (this.role !== "host" || this.destroyed) return null;
    const q = (question || "").trim().slice(0, 160);
    const opts = options.map((o) => (o || "").trim().slice(0, 40)).filter(Boolean);
    if (!q || opts.length < 2) return null;
    if (this.poll?.timer) window.clearTimeout(this.poll.timer);
    const poll = {
      id: uid(),
      question: q,
      options: opts,
      counts: opts.map(() => 0),
      votes: new Map<string, number>(),
      closed: false,
      timer: 0,
    };
    this.poll = poll;
    this.forEachConn((c) =>
      this.safeSend(c, { t: "poll", id: poll.id, question: poll.question, options: poll.options })
    );
    /* التصويت بيقفل لوحده بعد دقيقتين لو المشرف نساه (طلب المستخدم) */
    poll.timer = window.setTimeout(() => this.closePoll(), 120000);
    const out: LivePoll = {
      id: poll.id,
      question: poll.question,
      options: poll.options,
      counts: poll.counts,
      voters: 0,
      closed: false,
    };
    return out;
  }

  /** المشرف قفل التصويت — النتايج النهائية بتوصل للكل */
  closePoll() {
    if (this.role !== "host" || !this.poll || this.poll.closed) return;
    const p = this.poll;
    p.closed = true;
    if (p.timer) window.clearTimeout(p.timer);
    this.forEachConn((c) =>
      this.safeSend(c, { t: "poll_end", id: p.id, counts: this.tallyPoll() })
    );
    this.events.onPollEnd?.(p.id, this.tallyPoll());
  }

  /** الضيف بيتصوت — بيمشي للمشرف والنتيجة بترجع للكل لايف */
  votePoll(id: string, idx: number): boolean {
    if (this.role !== "guest" || !this.hostConn) return false;
    this.safeSend(this.hostConn, { t: "poll_vote", id, idx });
    return true;
  }

  /* ============ مزامنة التمرير Follow Me (طلب المستخدم) ============ */

  /** المشرف بيبعت نسبة تمريره (0..1) — الضيوف بيتحركوا لنفس المكان لحظيًا */
  sendScroll(ratio: number) {
    if (this.role !== "host" || this.destroyed) return;
    const r = Math.max(0, Math.min(1, ratio));
    this.forEachConn((c) => this.safeSend(c, { t: "scroll", ratio: r }));
  }

  /* ============ مؤشر الليزر للمشرف (طلب المستخدم) ============ */

  /** المشرف بيبعت مكان صباعه/الموس فوق المستند بنسب (0..1) —
   * نقطة حمراء متوهجة بتظهر عند كل المتصلين في نفس المكان بالظبط */
  sendLaser(x: number, y: number, on: boolean) {
    if (this.role !== "host" || this.destroyed) return;
    this.forEachConn((c) =>
      this.safeSend(c, {
        t: "laser",
        x: Math.max(0, Math.min(1, x)),
        y: Math.max(0, Math.min(1, y)),
        on,
      })
    );
  }

  /* ============ شات الغرفة العام (طلب المستخدم) ============ */

  private pushChat(chat: LiveChatMsg) {
    this.chatLog.push(chat);
    if (this.chatLog.length > 100) this.chatLog.splice(0, this.chatLog.length - 100);
  }

  /** إرسال رسالة في شات الغرفة — الضيف بيتبعت للمشرف واللي بيريمها للكل */
  sendChat(text: string): boolean {
    const clean = (text || "").trim().slice(0, 400);
    if (!clean || this.destroyed) return false;
    if (this.role === "host") {
      const chat: LiveChatMsg = {
        id: uid(),
        from: this.myId,
        name: "المشرف",
        text: clean,
        ts: Date.now(),
        admin: true,
      };
      this.pushChat(chat);
      this.forEachConn((c) => this.safeSend(c, { t: "chat", msg: chat }));
      this.events.onChat?.(chat);
      return true;
    }
    if (!this.hostConn || this.cfg.chatLocked) return false;
    this.safeSend(this.hostConn, { t: "chat_send", text: clean, ts: Date.now() });
    return true;
  }

  /* ============ المحادثة الخاصة DM — بين الضيف والمشرف بس (طلب المستخدم) ============ */

  /** إرسال رسالة خاصة — للضيف: للمشرف بس. للمشرف: لأي ضيف. الطلبة بين بعض ممنوع */
  sendDm(to: string, text: string): LiveDmMsg | null {
    const clean = (text || "").trim().slice(0, 600);
    if (!clean || this.destroyed) return null;
    const name = this.role === "host" ? "المشرف" : this.myName || "ضيف";
    const out: LiveDmMsg = {
      id: uid(),
      from: this.myId,
      mine: true,
      text: clean,
      ts: Date.now(),
      status: "sent",
    };
    const payload: WireMsg = { t: "dm", id: out.id, from: this.myId, name, text: clean, ts: out.ts };
    if (this.role === "host") {
      const c = this.conns.get(to);
      if (!c) return null;
      this.safeSend(c, payload);
    } else {
      if (!this.hostConn) return null;
      this.safeSend(this.hostConn, payload);
    }
    return out;
  }

  /** فتحت صندوق الشات؟ ابعت إشارة القراءة — علامات الراسل تبقى ✓✓ زرقاء */
  markDmRead(peerId: string, ids: string[]) {
    if (!ids.length) return;
    const msg: WireMsg = { t: "dm_read", ids };
    if (this.role === "host") {
      const c = this.conns.get(peerId);
      if (c) this.safeSend(c, msg);
    } else if (this.hostConn) {
      this.safeSend(this.hostConn, msg);
    }
  }

  /* ============ زرار ارفع إيد ✋ + تغيير الاسم أثناء البث (طلب المستخدم) ============ */

  /** الضيف يرفع/ينزّل إيده — المشرف يشوف علامة الإيد جنب اسمه ويفتحله المايك لوحده */
  setHand(up: boolean): boolean {
    if (this.role !== "guest" || !this.hostConn) return false;
    const me = this.roster.get(this.myId);
    if (me) me.hand = up;
    this.events.onRoster?.(this.rosterList(), this.myId);
    this.safeSend(this.hostConn, { t: "hand", up });
    return true;
  }

  /** تغيير اسم الضيف أثناء البث — بيمر على المشرف وبيرجع بالقبول أو الرفض */
  renameSelf(name: string): boolean {
    const clean = (name || "").trim().replace(/\s+/g, " ").slice(0, 24);
    if (!clean || this.role !== "guest" || !this.hostConn) return false;
    if (isReservedName(clean)) return false;
    this.safeSend(this.hostConn, { t: "rename", name: clean });
    return true;
  }

  get myNameValue(): string {
    return this.myName;
  }

  /* ============ المايك والكاميرا لايف (طلب المستخدم) ============ */

  private mergedLocal(): MediaStream | null {
    const tracks = [
      ...(this.micStream?.getAudioTracks() ?? []),
      ...(this.camStream?.getVideoTracks() ?? []),
    ];
    if (tracks.length === 0) return null;
    return new MediaStream(tracks);
  }

  /** فتح أو قفل المايك/الكاميرا — الضيف بس لو المشرف سامح له،
   *  أو force = أمر مباشر من المشرف عن بُعد (طلب المستخدم) */
  async toggleMedia(kind: "mic" | "cam", on: boolean, force = false): Promise<boolean> {
    if (this.destroyed || !this.peer) return false;
    const me = this.roster.get(this.myId);
    if (!force && this.role === "guest" && me && !me[kind]) return false; // مفيش إذن

    try {
      if (on) {
        if (kind === "mic" && !this.micStream) {
          this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
        if (kind === "cam" && !this.camStream) {
          this.camStream = await navigator.mediaDevices.getUserMedia({
            video: LIVE_VIDEO_CONSTRAINTS,
          });
          /* الأولوية للحركة — الكاميرا فيديو حي مش شاشة ثابتة (طلب المستخدم) */
          this.camStream.getVideoTracks().forEach((tr) => {
            try {
              tr.contentHint = "motion";
            } catch {
              /* contentHint مش مدعوم هنا — عادي */
            }
          });
        }
      } else {
        const s = kind === "mic" ? this.micStream : this.camStream;
        s?.getTracks().forEach((tr) => tr.stop());
        if (kind === "mic") this.micStream = null;
        else this.camStream = null;
      }
    } catch {
      this.events.onClosed?.(
        kind === "mic"
          ? "مقدرتش أفتح المايك — اسمح للمتصفح بالوصول للمايك من الإعدادات"
          : "مقدرتش أفتح الكاميرا — اسمح للمتصفح بالوصول للكاميرا من الإعدادات"
      );
      return false;
    }

    this.micOn = !!this.micStream;
    this.camOn = !!this.camStream;
    // لسه فيه ستريم؟ أعيد بناء اتصالات الوسائط بالمسارات الباقية — مفيش؟ اقفل كلها
    const still = this.mergedLocal();
    if (still) {
      this.establishMedia();
    } else {
      this.mediaConns.forEach((mc) => {
        try { mc.close(); } catch { /* مقفول قبل كده */ }
      });
      this.mediaConns.clear();
    }
    this.publishMyMedia();
    this.events.onLocalStream?.(still);
    this.events.onMyMedia?.(this.micOn, this.camOn);
    return true;
  }

  private hasMediaConn(id: string, kind: LiveStreamKind = "cam"): boolean {
    return this.mediaConns.has(`${id}::${kind}`) || this.screenConns.has(`${id}::${kind}`);
  }

  /** حصر سرعة فيديو البث — أقصى 1.2Mbps (طلب المستخدم):
   *  بيخلي الصورة مستقرة وسلسة حتى على نت ضعيف، لأن الرفع الزايد
   *  بيتجاهل فالبث ميتقطعش، والموبايل ضعيف ميتسحبش */
  private capVideoBitrate(mc: MediaConn, bps = 1_200_000) {
    const apply = (): boolean => {
      try {
        const pc = (mc as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
        if (!pc || pc.connectionState === "closed") return false;
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (!sender) return false;
        const p = sender.getParameters();
        if (!p.encodings || p.encodings.length === 0) p.encodings = [{}];
        if (p.encodings[0].maxBitrate === bps) return true;
        p.encodings[0].maxBitrate = bps;
        sender.setParameters(p).catch(() => {
          /* المتصفح رفض — بنجرب تاني في المحاولة الجاية */
        });
        return true;
      } catch {
        return false;
      }
    };
    if (apply()) return;
    /* التفاوض ممكن يكون لسه ماشي — نجرب تاني بعد شوية */
    window.setTimeout(() => {
      if (!this.destroyed) apply();
    }, 1500);
    window.setTimeout(() => {
      if (!this.destroyed) apply();
    }, 4000);
  }

  /** اتصال وسائط بكل أعضاء الغرفة — واحد لكل عضو (بيحمل الاتجاهين) */
  private establishMedia() {
    const stream = this.mergedLocal();
    if (!stream || !this.peer) return;
    // اقفل القديمة الأول عشان renegotiation ميتلخبطش
    this.mediaConns.forEach((mc) => {
      try { mc.close(); } catch { /* مقفول قبل كده */ }
    });
    this.mediaConns.clear();
    this.roster.forEach((m) => {
      if (m.id !== this.myId) this.callMember(m.id, stream, "cam");
    });
  }

  private callMember(id: string, streamArg?: MediaStream, kind: LiveStreamKind = "cam") {
    if (!this.peer) return;
    const stream = streamArg ?? this.mergedLocal();
    if (!stream) return;
    try {
      const mc = this.peer.call(id, stream, { metadata: { kind } });
      this.wireMediaConn(mc, kind);
    } catch {
      /* العضو ده مش متاح — roster قادمة هتعيد المحاولة */
    }
  }

  /** استقبال اتصال وسائط جاي — الرد بستريمي لو أنا ببث، واستلام ستريم الطرف التاني */
  private wireIncomingMedia(mc: MediaConn) {
    if (this.destroyed) return;
    const kind: LiveStreamKind =
      (mc.metadata as { kind?: string } | undefined)?.kind === "screen" ? "screen" : "cam";
    try {
      mc.answer(this.mergedLocal() ?? undefined);
    } catch {
      /* الرد فشل — بنكمل على استلام الستريم */
    }
    this.wireMediaConn(mc, kind);
  }

  private wireMediaConn(mc: MediaConn, kind: LiveStreamKind) {
    const streamId = `${mc.peer}::${kind}`;
    if (kind === "screen") this.screenConns.set(streamId, mc);
    else this.mediaConns.set(streamId, mc);
    this.capVideoBitrate(mc); // حد السرعة 1.2Mbps — بث مستقر على أي نت (طلب المستخدم)
    mc.on("stream", (arg?: unknown) => {
      const s = arg as MediaStream;
      if (!s || this.destroyed) return;
      this.remoteStreams.set(streamId, s);
      this.events.onStream?.(streamId, s, kind);
    });
    mc.on("close", () => {
      if (kind === "screen") {
        if (this.screenConns.get(streamId) === mc) this.screenConns.delete(streamId);
      } else if (this.mediaConns.get(streamId) === mc) {
        this.mediaConns.delete(streamId);
      }
      if (this.remoteStreams.has(streamId)) {
        this.remoteStreams.delete(streamId);
        this.events.onStreamEnded?.(streamId);
      }
    });
    mc.on("error", () => {
      try { mc.close(); } catch { /* متقفل قبل كده */ }
    });
  }

  private closeMediaFor(id: string) {
    const killMap = (map: Map<string, MediaConn>) => {
      Array.from(map.keys()).forEach((k) => {
        if (k === id || k.startsWith(`${id}::`)) {
          const mc = map.get(k);
          if (mc) {
            try { mc.close(); } catch { /* مقفول قبل كده */ }
          }
          map.delete(k);
        }
      });
    };
    killMap(this.mediaConns);
    killMap(this.screenConns);
    Array.from(this.remoteStreams.keys()).forEach((k) => {
      if (k === id || k.startsWith(`${id}::`)) {
        this.remoteStreams.delete(k);
        this.events.onStreamEnded?.(k);
      }
    });
  }

  /** الحالة بتاعة بثي للمشرف (الضيف) أو للقائمة مباشرة (المشرف) */
  private publishMyMedia() {
    if (this.role === "host") {
      const me = this.roster.get(this.myId);
      if (me) {
        me.audio = this.micOn;
        me.video = this.camOn;
        this.broadcastRoster();
      }
    } else if (this.hostConn) {
      this.safeSend(this.hostConn, { t: "media", audio: this.micOn, video: this.camOn });
    }
  }

  /* ============ مشاركة الشاشة للمشرف (طلب المستخدم) ============ */

  /** بدء مشاركة الشاشة — شاشة كاملة أو نافذة برنامج أو تبويب + صوت الجهاز */
  async startScreenShare(): Promise<boolean> {
    if (this.role !== "host" || this.destroyed || !this.peer) return false;
    if (this.screenStream) return true;
    if (!LiveRoomEngine.screenSupported) {
      this.events.onScreenChanged?.(
        false,
        "جهازك مش بيدعم مشاركة الشاشة — المشاركة بتشتغل من الكمبيوتر واللابتوب بس"
      );
      return false;
    }
    try {
      // دقة محدودة متوازنة (1280×720 @ 20-24fps) — حركة ناعمة من غير ما تخنق
      // سرعة الرفع أو تهنيج موبايلات الطلبة (طلب المستخدم)
      const s = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1280, max: 1280 },
          height: { ideal: 720, max: 720 },
          frameRate: { ideal: 20, max: 24 },
        },
        audio: true,
      });
      this.screenStream = s;
      /* وضع الأولوية للحركة — شاشة بتتحرك لازم تتبعت كحركة مش كصورة ثابتة */
      s.getVideoTracks().forEach((tr) => {
        try {
          tr.contentHint = "motion";
        } catch {
          /* contentHint مش مدعوم — بنكمل عادي */
        }
      });
      // المشرف قفل المشاركة من شريط المتصفح؟ نقفل كل حاجة لوحنا (طلب المستخدم)
      s.getTracks().forEach((tr) =>
        tr.addEventListener("ended", () => this.stopScreenShare(true))
      );
      this.roster.forEach((m) => {
        if (!m.host) this.callMember(m.id, s, "screen");
      });
      this.events.onScreenChanged?.(true);
      return true;
    } catch {
      this.events.onScreenChanged?.(
        false,
        "اتلغت مشاركة الشاشة — اختار الشاشة أو النافذة أو التبويب ودوس مشاركة"
      );
      return false;
    }
  }

  /** إيقاف مشاركة الشاشة — من الزرار أو تلقائي لو اتقفلت من المتصفح */
  stopScreenShare(fromBrowser = false) {
    if (!this.screenStream) return;
    try {
      this.screenStream.getTracks().forEach((tr) => tr.stop());
    } catch { /* متقفلة قبل كده */ }
    this.screenStream = null;
    this.screenConns.forEach((mc) => {
      try { mc.close(); } catch { /* مقفول قبل كده */ }
    });
    this.screenConns.clear();
    this.events.onScreenChanged?.(
      false,
      fromBrowser ? "مشاركة الشاشة وقفت — اتقفلت من شريط المتصفح" : undefined
    );
  }

  /* ============ الخروج / إنهاء البث ============ */

  leave(reason?: string) {
    const role = this.role;
    /* المشرف أنهى البث؟ ابعت المدة الإجمالية للكل قبل القفل (طلب المستخدم) */
    if (role === "host") {
      const elapsed = this.elapsedNow();
      this.forEachConn((c) => {
        this.safeSend(c, { t: "ended", elapsed });
        this.safeSend(c, { t: "bye" });
      });
    } else {
      this.forEachConn((c) => this.safeSend(c, { t: "bye" }));
    }
    this.stopScreenShare(false);
    this.cleanup();
    this.events.onStatus({ status: "idle" });
    this.events.onClosed?.(reason || (role === "host" ? "قفلت الغرفة — البث انتهى" : "خرجت من الغرفة"));
  }

  /* ---------- أدوات داخلية ---------- */
  private guardAlive() {
    if (this.destroyed) throw new Error("المحرك اتقفل");
  }

  private forEachConn(fn: (c: DataConn) => void) {
    this.conns.forEach((c) => {
      if (c.open) fn(c);
    });
  }

  private safeSend(conn: DataConn, msg: WireMsg) {
    try {
      if (conn.open) conn.send(msg);
    } catch {
      /* القناة وقعت — حدث close هيتكفل بالتنضيف */
    }
  }

  private cleanup() {
    this.destroyed = true;
    if (this.tickTimer) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = 0;
    }
    if (this.hbTimer) {
      window.clearInterval(this.hbTimer);
      this.hbTimer = 0;
    }
    this.goneTimers.forEach((t) => window.clearTimeout(t));
    this.goneTimers.clear();
    this.lastPong.clear();
    if (this.poll?.timer) window.clearTimeout(this.poll.timer);
    this.poll = null;
    this.conns.forEach((c) => {
      try { c.close(); } catch { /* مقفول قبل كده */ }
    });
    this.conns.clear();
    try { this.hostConn?.close(); } catch { /* مقفول قبل كده */ }
    this.hostConn = null;
    this.pending.clear();
    // قفل كل الوسائط + المشاركة
    this.mediaConns.forEach((mc) => {
      try { mc.close(); } catch { /* متقفل قبل كده */ }
    });
    this.mediaConns.clear();
    this.screenConns.forEach((mc) => {
      try { mc.close(); } catch { /* متقفل قبل كده */ }
    });
    this.screenConns.clear();
    this.remoteStreams.clear();
    try { this.screenStream?.getTracks().forEach((tr) => tr.stop()); } catch { /* متقفل */ }
    this.screenStream = null;
    try { this.micStream?.getTracks().forEach((tr) => tr.stop()); } catch { /* متقفل */ }
    try { this.camStream?.getTracks().forEach((tr) => tr.stop()); } catch { /* متقفل */ }
    this.micStream = null;
    this.camStream = null;
    this.micOn = false;
    this.camOn = false;
    try { this.peer?.destroy(); } catch { /* متدمر قبل كده */ }
    this.peer = null;
  }
}

/* ترجمة أخطاء PeerJS لرسايل واضحة بالبلدي */
export function livePeerErrorText(type?: string, message?: string): string {
  switch (type) {
    case "browser-incompatible":
      return "المتصفح ده مش بيدعم الاتصال المباشر — افتح البرنامج من كروم أو إيدج حديث";
    case "network":
    case "socket-error":
    case "socket-closed":
      return "النت ضعيف أو قطع — اتأكد من الاتصال وجرّب تاني";
    case "server-error":
      return "سيرفر الاتصالات المجاني مش متاح دلوقتي — جرّب تاني بعد شوية";
    case "unavailable-id":
      return "الكود ده متاخد — جرب كود تاني";
    default:
      return message || "حصلت مشكلة في الاتصال المباشر — جرّب تاني";
  }
}
