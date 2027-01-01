"use client";

/* ============ صندوق المحادثة الخاصة (DM) — زي الواتساب بالظبط (طلب المستخدم) ============
 * • نافذة عائمة خفيفة بتشتغل لوحدها — حتى لو نافذة الغرفة مقفولة
 * • عنوانها «محادثة خاصة مع: [الاسم]» — الرسايل بين الطرفين بس
 * • علامات الاستلام والقراءة: اتسّلت = ✓✓ رمادي — اتقريت = ✓✓ أزرق
 * • بنفسجي وأبيض بنفس ألوان البرنامج — وخفيف جدًا على الموبايل
 * • سكرول أوتوماتيك لآخر رسالة + إرسال بEnter */

import { useEffect, useRef, useState } from "react";
import { X, Send, Loader2 } from "lucide-react";
import type { LiveDmMsg } from "@/lib/live-room";

interface Props {
  open: boolean;
  peerName: string;
  msgs: LiveDmMsg[];
  onSend: (text: string) => void;
  onClose: () => void;
}

export default function LiveDmPopup({ open, peerName, msgs, onSend, onClose }: Props) {
  const [input, setInput] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);

  /* سكرول لآخر رسالة أول ما تفتح أو توصل رسالة جديدة */
  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs.length, open]);

  if (!open) return null;

  const send = () => {
    const txt = input.trim();
    if (!txt) return;
    onSend(txt);
    setInput("");
  };

  return (
    <div className="dm-popup" dir="rtl" role="dialog" aria-label={`محادثة خاصة مع ${peerName}`}>
      <div className="dm-head">
        <span className="dm-head-ic" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
        </span>
        <div className="dm-head-txt">
          <b>محادثة خاصة مع: {peerName}</b>
          <span>الرسايل بينكم بس — محدش تاني بيشوفها</span>
        </div>
        <button type="button" className="dm-close" aria-label="اقفل المحادثة الخاصة" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="dm-body" ref={bodyRef}>
        {msgs.length === 0 ? (
          <div className="dm-empty">
            ابدأ المحادثة — اكتب سؤالك أو رسالتك وهيروح له لوحده من غير ما باقي الغرفة تشوف
          </div>
        ) : (
          msgs.map((m) => (
            <div key={m.id} className={`dm-row ${m.mine ? "mine" : "them"}`}>
              <div className={`dm-bubble ${m.mine ? "mine" : "them"}`}>
                {m.text}
                {m.mine && <DmChecks status={m.status} />}
              </div>
              <span className="dm-time" dir="ltr">
                {fmtTime(m.ts)}
              </span>
            </div>
          ))
        )}
      </div>

      <div className="dm-input-row">
        <input
          className="dm-input"
          placeholder="اكتب رسالتك الخاصة..."
          value={input}
          maxLength={600}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") send();
          }}
          autoFocus
        />
        <button
          type="button"
          className="dm-send"
          aria-label="إرسال الرسالة"
          disabled={!input.trim()}
          onClick={send}
        >
          {input.trim() ? <Send className="h-4 w-4" /> : <Loader2 className="h-4 w-4 opacity-40" />}
        </button>
      </div>
    </div>
  );
}

/* علامتين الصح — رمادي (اتسّلت) وأزرق (اتقريت) زي الواتساب */
function DmChecks({ status }: { status: LiveDmMsg["status"] }) {
  const cls =
    status === "read" ? "read" : status === "delivered" ? "delivered" : "sent";
  return (
    <span className={`dm-checks ${cls}`} title={status === "read" ? "اتقريت" : "اتسّلت"}>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 6 9 17l-5-5" />
      </svg>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 6 9 17l-5-5" />
      </svg>
    </span>
  );
}

const fmtTime = (ts: number) => {
  try {
    return new Date(ts).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
};
