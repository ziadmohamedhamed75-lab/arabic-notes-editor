"use client";

/* ============ شبكة الفيديو العائمة للغرفة المباشرة — طلب المستخدم ============
 * نافذة صغيرة عائمة (Floating Mini-Grid) بتعرض شاشات المايك/الكاميرا لايف:
 * • قابلة للسحب بإصبع أو موس من شريطها العلوي (Pointer Events — شغالة موبايل وكمبيوتر)
 * • قابلة للتصغير لزرار صغير عشان متغطيش على مساحة الكتابة
 * • جودة الفيديو خفيفة (320×240 @ 15fps — محددة في live-room.ts)
 * • will-change: transform عشان السحب يبقى ناعم جدًا حتى على موبايل ضعيف */

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import {
  ChevronDown,
  Mic,
  MicOff,
  Plus,
  Minus,
  Video,
  VideoOff,
} from "lucide-react";
import type { LiveMember } from "@/lib/live-room";

export interface LiveStreamItem {
  id: string;
  stream: MediaStream;
}

interface Props {
  members: LiveMember[];
  myId: string;
  streams: LiveStreamItem[];
  localStream: MediaStream | null;
}

/* موضع افتراضي: تحت شمال — بعيد عن الشريط الفوق ومساحة الكتابة */
const DEFAULT_POS = { left: 12, top: 64 };
/* خطوات الحجم — المستخدم بيتحكم بتصغير ➖ وتكبير ➕ (طلب المستخدم) */
const TILE_W_STEPS = [150, 190, 235, 290];
const GRID_PAD = 12; // padding 6×2
const GRID_GAP = 6;

export default function LiveVideoGrid({ members, myId, streams, localStream }: Props) {
  const [minimized, setMinimized] = useState(false);
  const [sizeIdx, setSizeIdx] = useState(1); // الحجم الافتراضي — بيكبر ويسغر بالزرارين
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  /* البلاطات: أنا (لو ببث) + كل عضو عنده ستريم شغال */
  const me = members.find((m) => m.id === myId);
  const tiles: {
    key: string;
    name: string;
    stream: MediaStream;
    self: boolean;
    audio: boolean;
    video: boolean;
  }[] = [];

  if (localStream && (me?.audio || me?.video)) {
    tiles.push({
      key: "self",
      name: me?.host ? "أنت — المشرف" : "أنت",
      stream: localStream,
      self: true,
      audio: !!me?.audio,
      video: !!me?.video,
    });
  }
  streams.forEach((s) => {
    if (s.id === myId) return;
    /* ستريم شاشة المشرف — ليه إطار كبير خاص بيه فوق المحرر (مش في الشبكة دي) */
    if (s.id.endsWith("::screen")) return;
    const m = members.find((x) => x.id === s.id.split("::")[0]);
    const hasTracks = s.stream.getTracks().some((t) => t.readyState === "live");
    if (!hasTracks) return;
    tiles.push({
      key: s.id,
      name: m?.name || "ضيف",
      stream: s.stream,
      self: false,
      audio: !!m?.audio,
      video: !!m?.video,
    });
  });

  /* عدد الأعمدة على عدد الكاميرات المفتوحة — كاميرا واحدة = عمود واحد بعرض الفيديو بالظبط
   * (مفيش نص مربع فاضي أسود — طلب المستخدم) */
  const cols = tiles.length === 1 ? 1 : tiles.length === 2 ? 2 : 3;
  const tileW = TILE_W_STEPS[sizeIdx];
  const boxW = cols * tileW + GRID_PAD + (cols - 1) * GRID_GAP;

  /* مقفل السحب لو النافذة هتطلع برة الشاشة (الجديد: keys فيها ::kind) */
  const clampPos = (p: { left: number; top: number }) => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    return {
      left: Math.min(Math.max(6, p.left), Math.max(6, w - (minimized ? 150 : boxW + 6))),
      top: Math.min(Math.max(54, p.top), Math.max(54, h - 90)),
    };
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    const box = boxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    dragRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    const cur = pos ?? {
      left: rect.left,
      top: rect.top,
    };
    setPos(clampPos(cur));
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setPos(
      clampPos({
        left: e.clientX - d.dx,
        top: e.clientY - d.dy,
      })
    );
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  /* موضع النافذة: افتراضي تحت شمال أو آخر مكان اتحط فيه بالسحب — والعرض على الحجم المختار */
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const style: CSSProperties = {
    left: (pos ?? DEFAULT_POS).left,
    top: (pos ?? DEFAULT_POS).top,
    width: Math.min(boxW, vw - 12),
    willChange: "transform",
  };

  if (tiles.length === 0) return null;

  if (minimized) {
    return (
      <button
        type="button"
        className="live-video-mini"
        dir="rtl"
        style={style}
        onClick={() => setMinimized(false)}
        aria-label="افتح شاشات الفيديو"
      >
        <Video className="h-4 w-4" />
        <span>{tiles.length}</span>
        <span className="live-video-mini-pulse" aria-hidden="true" />
      </button>
    );
  }

  return (
    <div className="live-video-float" dir="rtl" style={style} ref={boxRef}>
      <div
        className="live-video-drag"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <Video className="h-3.5 w-3.5" />
        <span>اللايف — {tiles.length}</span>
        {/* تصغير ➖ وتكبير ➕ — المستخدم بيتحكم في حجم الفيديو على مزاجه (طلب المستخدم) */}
        <button
          type="button"
          className="live-video-size"
          aria-label="تصغير نافذة الفيديو ➖"
          title="تصغير ➖"
          disabled={sizeIdx === 0}
          onClick={() => setSizeIdx((i) => Math.max(0, i - 1))}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          className="live-video-size"
          aria-label="تكبير نافذة الفيديو ➕"
          title="تكبير ➕"
          disabled={sizeIdx === TILE_W_STEPS.length - 1}
          onClick={() => setSizeIdx((i) => Math.min(TILE_W_STEPS.length - 1, i + 1))}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          className="live-video-min"
          aria-label="صغّر النافذة"
          onClick={() => setMinimized(true)}
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>
      <div className="live-video-grid" data-cols={String(cols)}>
        {tiles.map((t) => (
          <VideoTile key={t.key} tile={t} />
        ))}
      </div>
    </div>
  );
}

function VideoTile({
  tile,
}: {
  tile: {
    key: string;
    name: string;
    stream: MediaStream;
    self: boolean;
    audio: boolean;
    video: boolean;
  };
}) {
  const vRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = vRef.current;
    if (!v) return;
    if (v.srcObject !== tile.stream) {
      v.srcObject = tile.stream;
    }
    v.play().catch(() => {
      /* autoplay وقف — أول لمسة هتشغله */
    });
    return () => {
      try {
        if (v.srcObject === tile.stream) v.srcObject = null;
      } catch {
        /* التنضيف مش حرج */
      }
    };
  }, [tile.stream]);

  const hasVideo = tile.stream.getVideoTracks().some((t) => t.readyState === "live" && !t.muted);

  return (
    <div className="live-video-tile" data-self={tile.self || undefined}>
      <video
        ref={vRef}
        autoPlay
        playsInline
        muted={tile.self} // صوتي أنا — منع الصدى
        className={hasVideo && tile.video ? "" : "live-video-off"}
      />
      {!hasVideo && (
        <span className="live-video-avatar" aria-hidden="true">
          {tile.audio ? <Mic className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
        </span>
      )}
      <span className="live-video-name">
        {tile.audio ? <Mic className="h-3 w-3" /> : <MicOff className="h-3 w-3" />}
        {tile.name}
      </span>
    </div>
  );
}
