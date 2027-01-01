"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  ImagePlus,
  KeyRound,
  Loader2,
  NotebookPen,
  RotateCcw,
  Send,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  compressTutorImage,
  GEMINI_KEY_URL,
  loadTutorSettings,
  mdToEditorHtml,
  saveTutorSettings,
  TUTOR_MODEL_HINT,
  validateGeminiKey,
  type TutorSettings,
} from "@/lib/tutor";

/* ============ المُساعد الذكي لشرح الصور والمناهج (AI Study Tutor) ============
 * صفحة كاملة منفصلة 100% (100vw × 100vh) بخلفية صلبة غير شفافة تغطي الشاشة
 * بالكامل — مفيش أي كلام من الملف المفتوح باين وراها — وزرار «رجوع للملف»
 * واضح فوق يرجعك لصفحة المذاكرة.
 * • الردود والصور بتظهر جوه شاشة الشات دي بس — مفيش أي حاجة بتتكتب في الملف
 *   الأصلي غير لما المستخدم يدوس بنفسه على «انقل الرد للملف».
 * • شات زي ChatGPT: صور متعددة + لصق Ctrl+V + صور مصغرة + محادثة مستمرة
 *   بتفكر كل اللي فات + معادلات KaTeX نضيفة (block/inline).
 * • الذكاء: Google Gemini API (مجاني وبيقرا صور) — المفتاح من الترس فوق
 *   وبيتخزن في المتصفح، ولو ناقص أو غلط رسالة واضحة بتقول السبب الحقيقي. */

interface TutorMsg {
  id: string;
  role: "user" | "assistant";
  text: string;
  images?: string[];
  error?: boolean;
  pending?: boolean;
}

interface TutorChatProps {
  open: boolean;
  onClose: () => void;
  /** بيضيف شرح المساعد في صفحة المذاكرة (المستند المفتوح) — بنقرة المستخدم بس */
  onAddToNotes: (html: string) => void;
}

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const NO_KEY_MSG =
  "برجاء إدخال مفتاح Gemini API من أيقونة الإعدادات (الترس فوق) لتشغيل الذكاء الاصطناعي — المفتاح مجاني تمامًا من aistudio.google.com/apikey";

export default function TutorChat({ open, onClose, onAddToNotes }: TutorChatProps) {
  const [messages, setMessages] = useState<TutorMsg[]>([]);
  const [input, setInput] = useState("");
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState<TutorSettings>({ geminiKey: "" });
  const [showSettings, setShowSettings] = useState(false);
  const [checkingKey, setCheckingKey] = useState(false);
  const [detectedModel, setDetectedModel] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // تحميل الإعدادات أول ما يفتح
  useEffect(() => {
    if (open) {
      setSettings(loadTutorSettings());
      setShowSettings(false);
    }
  }, [open]);

  // سكرول لآخر رسالة
  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  // قفل سكرول الصفحة
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const addImages = useCallback(async (files: File[] | FileList) => {
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    if (pendingImages.length + imgs.length > 8) {
      toast.error("أقصى عدد صور في الرسالة الواحدة 8 صور");
      return;
    }
    try {
      const urls = await Promise.all(imgs.map((f) => compressTutorImage(f)));
      setPendingImages((prev) => [...prev, ...urls]);
    } catch {
      toast.error("فيه صورة مش راضية تتقرا — جرب تانية");
    }
  }, [pendingImages.length]);

  const onPaste = useCallback(
    (e: ClipboardEvent<HTMLDivElement>) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      const imgs = files.filter((f) => f.type.startsWith("image/"));
      if (imgs.length) {
        e.preventDefault();
        void addImages(imgs);
      }
    },
    [addImages]
  );

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) void addImages(e.target.files);
    e.target.value = "";
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text && !pendingImages.length) return;
    if (loading) return;

    // المفتاح الأول بأول — لو ناقص رسالة واضحة بتقول السبب والحل بالظبط
    if (!settings.geminiKey.trim()) {
      setMessages((prev) => [
        ...prev,
        { id: uid(), role: "assistant", text: NO_KEY_MSG, error: true },
      ]);
      setShowSettings(true);
      return;
    }

    const userMsg: TutorMsg = {
      id: uid(),
      role: "user",
      text: text || "اشرحلي الصورة دي",
      images: pendingImages.length ? [...pendingImages] : undefined,
    };
    const history = [...messages, userMsg];
    setMessages([...history, { id: uid(), role: "assistant", text: "", pending: true }]);
    setInput("");
    setPendingImages([]);
    setLoading(true);

    try {
      /* الشات كله بيمر من سيرفر البرنامج (/api/gemini) — المتصفح مابيكلمش
       * Google مباشرة، عشان ما يقعش في حظر «User location is not supported» */
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "chat",
          messages: history.map((m) => ({
            role: m.role,
            text: m.text,
            images: m.images,
          })),
          settings: { geminiKey: settings.geminiKey },
        }),
        signal: AbortSignal.timeout(150000),
      });
      const data = await res.json().catch(() => null);
      const content: string = data?.content ?? "";
      if (!res.ok || !content.trim()) {
        throw new Error(data?.error || "الرد فاضي");
      }
      setMessages((prev) => {
        const cleaned = prev.filter((m) => !m.pending);
        return [...cleaned, { id: uid(), role: "assistant", text: content }];
      });
    } catch (err) {
      const msg = err instanceof Error && err.name !== "AbortError"
        ? err.message
        : "الطلب اتأخر — جرب تاني";
      setMessages((prev) => {
        const cleaned = prev.filter((m) => !m.pending);
        return [...cleaned, { id: uid(), role: "assistant", text: msg, error: true }];
      });
    } finally {
      setLoading(false);
    }
  }, [input, pendingImages, loading, messages, settings]);

  const copyMsg = useCallback(async (m: TutorMsg) => {
    try {
      await navigator.clipboard.writeText(m.text);
      setCopiedId(m.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      toast.error("النسخ مش راضي يشتغل");
    }
  }, []);

  const addToNotes = useCallback(
    (m: TutorMsg) => {
      const html = mdToEditorHtml(m.text);
      if (!html.trim()) {
        toast.error("مفيش شرح هنا يتضاف");
        return;
      }
      onAddToNotes(html);
    },
    [onAddToNotes]
  );

  const clearChat = useCallback(() => {
    setMessages([]);
    setPendingImages([]);
    setInput("");
    toast.success("محادثة جديدة نضيفة — اسأل براحتك");
  }, []);

  /* حفظ المفتاح = تحقق حقيقي الأول: بيجيب موديلات المفتاح من Google
   * ويختار أحسن موديل flash — ولو المفتاح غلط يعرض الخطأ الحقيقي زي ما راجع */
  const saveSettings = useCallback(async () => {
    if (!settings.geminiKey.trim()) {
      toast.error("حط المفتاح الأول — المفتاح مجاني من aistudio.google.com/apikey");
      return;
    }
    setCheckingKey(true);
    try {
      const check = await validateGeminiKey(settings.geminiKey);
      if (check.ok) {
        saveTutorSettings(settings);
        setDetectedModel(check.model);
        toast.success(`المفتاح شغال والموديل المتاح: ${check.model}`);
        setShowSettings(false);
      } else {
        /* النص الحقيقي من Google — زي ما راجع من السيرفر بالظبط */
        toast.error(check.error);
      }
    } finally {
      setCheckingKey(false);
    }
  }, [settings]);

  if (!open) return null;

  return (
    <div className="tutor-page" dir="rtl" role="dialog" aria-label="المساعد الذكي">
      {/* ===== الهيدر — وزرار الرجوع واضح أول حاجة ===== */}
      <div className="tutor-header">
        <button
          type="button"
          className="tutor-back-btn"
          aria-label="رجوع للملف — قفل المساعد"
          title="رجوع للملف"
          onClick={onClose}
        >
          <ArrowLeft className="h-4.5 w-4.5" />
          <span>رجوع للملف</span>
        </button>
        <div className="tutor-header-id">
          <span className="tutor-avatar">
            <Bot className="h-5.5 w-5.5" />
          </span>
          <div className="min-w-0">
            <h2 className="tutor-title">المُساعد الذكي</h2>
            <p className="tutor-sub">شرح الصور والمناهج بالبلدي — خطوة خطوة</p>
          </div>
        </div>
        <div className="tutor-header-actions">
          <button
            type="button"
            className="tutor-head-btn"
            aria-label="إعدادات مفتاح Gemini API"
            title="إعدادات مفتاح Gemini API"
            onClick={() => setShowSettings((v) => !v)}
          >
            <Settings2 className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            className="tutor-head-btn"
            aria-label="محادثة جديدة"
            title="محادثة جديدة"
            onClick={clearChat}
          >
            <RotateCcw className="h-4.5 w-4.5" />
          </button>
        </div>
      </div>

      {/* ===== لوحة الإعدادات — مفتاح Gemini ===== */}
      {showSettings && (
        <div className="tutor-settings">
          <h3 className="tutor-settings-title">
            <KeyRound className="h-4 w-4 inline text-violet-600" />
            {" "}
            مفتاح Gemini API — الذكاء الاصطناعي بتاع المساعد والاختبار
          </h3>
          <label className="tutor-field">
            <span>المفتاح (مجاني من aistudio.google.com/apikey)</span>
            <input
              type="password"
              dir="ltr"
              placeholder="AIza..."
              value={settings.geminiKey}
              onChange={(e) => setSettings((s) => ({ ...s, geminiKey: e.target.value }))}
              className="tutor-input"
            />
          </label>
          <div className="quiz-model-auto">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>
              {detectedModel ? (
                <>
                  الموديل اللي هيتستخدم: <b dir="ltr">{detectedModel}</b> — بيتجاب تلقائيًا
                  من موديلات مفتاحك وبيتأكد قبل كل رسالة
                </>
              ) : (
                TUTOR_MODEL_HINT
              )}
            </span>
          </div>
          <button
            type="button"
            className="tutor-save-btn"
            onClick={() => void saveSettings()}
            disabled={checkingKey}
          >
            {checkingKey ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            <span>{checkingKey ? "بيتأكد من المفتاح..." : "حفظ المفتاح"}</span>
          </button>
          <p className="tutor-settings-note">
            لما تدوس حفظ، البرنامج بيطلب قائمة الموديلات المتاحة لمفتاحك من Google
            وبيختار أحسن موديل flash شغال — ولو حصل أي خطأ هيظهرلك نص الخطأ الحقيقي
            من Google نفسه. المفتاح بيتخزن على جهازك بس (localStorage) وبيشتغل مع
            «اختبر نفسك» كمان — مجاني تمامًا من{" "}
            <a href={GEMINI_KEY_URL} target="_blank" rel="noopener noreferrer" dir="ltr">
              aistudio.google.com/apikey
            </a>
          </p>
        </div>
      )}

      {/* ===== الرسايل ===== */}
      <div className="tutor-messages" ref={scrollRef} onPaste={onPaste}>
        {messages.length === 0 && !loading && (
          <div className="tutor-welcome">
            <span className="tutor-welcome-icon">
              <Bot className="h-8 w-8" />
            </span>
            <h3>أهلاً يا صاحبي!</h3>
            <p>
              ابعتلي صورة مسألة أو صفحة منهج واكتب سؤالك — هشرحلك خطوة خطوة
              بالبلدي، وأول حاجة هنعرّف كل الرموز اللي في الصورة.
            </p>
            <p className="tutor-welcome-hint">
              تقدر تلصق صورة بـ Ctrl+V أو ترفع أكتر من صورة في نفس الرسالة
            </p>
            {!settings.geminiKey.trim() && (
              <p className="tutor-nokey-note">
                <KeyRound className="h-3.5 w-3.5" />
                <span>
                  عشان أرد عليك لازم مفتاح Gemini API — دوس على الترس فوق وحط المفتاح
                  المجاني، هتلاقيه في aistudio.google.com/apikey
                </span>
              </p>
            )}
          </div>
        )}

        {messages.map((m) =>
          m.role === "user" ? (
            <div className="tutor-row user" key={m.id}>
              <div className="tutor-bubble user">
                {m.images && m.images.length > 0 && (
                  <div className="tutor-sent-images">
                    {m.images.map((u, i) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={i} src={u} alt={`صورة ${i + 1}`} className="tutor-sent-img" />
                    ))}
                  </div>
                )}
                {m.text && <p>{m.text}</p>}
              </div>
            </div>
          ) : (
            <div className="tutor-row bot" key={m.id}>
              <div className={`tutor-bubble bot${m.error ? " error" : ""}`}>
                {m.text ? (
                  m.error ? (
                    <p className="tutor-error-text">{m.text}</p>
                  ) : (
                    <>
                      <div className="tutor-md" dir="rtl">
                        <ReactMarkdown
                          remarkPlugins={[remarkMath]}
                          rehypePlugins={[[rehypeKatex, { throwOnError: false }]]}
                          components={{
                            a: (props) => (
                              <a {...props} target="_blank" rel="noopener noreferrer" />
                            ),
                          }}
                        >
                          {m.text}
                        </ReactMarkdown>
                      </div>
                      <div className="tutor-actions">
                        <button
                          type="button"
                          className="tutor-action-btn"
                          onClick={() => void copyMsg(m)}
                          title="نسخ الشرح"
                        >
                          {copiedId === m.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedId === m.id ? "اتنسخ" : "نسخ"}</span>
                        </button>
                        <button
                          type="button"
                          className="tutor-action-btn primary"
                          onClick={() => addToNotes(m)}
                          title="انقل الرد ده لصفحة المذاكرة — بنقرة منك بس، مفيش حاجة بتتكتب في الملف لوحدها"
                        >
                          <NotebookPen className="h-3.5 w-3.5" />
                          <span>انقل الرد للملف</span>
                        </button>
                      </div>
                    </>
                  )
                ) : (
                  <div className="tutor-typing">
                    <span className="tutor-dot" />
                    <span className="tutor-dot" />
                    <span className="tutor-dot" />
                    <span className="tutor-typing-text">بيفكر ويجهز الشرح…</span>
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </div>

      {/* ===== مربع الكتابة ===== */}
      <div className="tutor-inputbar" onPaste={onPaste}>
        {pendingImages.length > 0 && (
          <div className="tutor-thumbs">
            {pendingImages.map((u, i) => (
              <div className="tutor-thumb" key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u} alt={`صورة جاهزة ${i + 1}`} />
                <button
                  type="button"
                  className="tutor-thumb-x"
                  aria-label="شيل الصورة دي"
                  onClick={() =>
                    setPendingImages((prev) => prev.filter((_, j) => j !== i))
                  }
                >
                  <X className="h-3 w-3" strokeWidth={3} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="tutor-input-row">
          <button
            type="button"
            className="tutor-attach-btn"
            aria-label="رفع صور — تقدر ترفع أكتر من صورة"
            title="رفع صور — تقدر ترفع أكتر من صورة في نفس الرسالة"
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus className="h-5 w-5" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={onFileChange}
          />
          <textarea
            ref={textareaRef}
            className="tutor-textarea"
            placeholder="اكتب سؤالك هنا… (تقدر تلصق صورة كمان بـ Ctrl+V)"
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
          />
          <button
            type="button"
            className="tutor-send-btn"
            aria-label="إرسال"
            title="إرسال — أو دوس Enter"
            disabled={loading || (!input.trim() && !pendingImages.length)}
            onClick={() => void send()}
          >
            {loading ? (
              <Loader2 className="h-4.5 w-4.5 animate-spin" />
            ) : (
              <Send className="h-4.5 w-4.5 -scale-x-100" />
            )}
          </button>
        </div>
        <p className="tutor-input-hint">
          Enter يبعت — Shift+Enter سطر جديد — الصور بتفضل محفوظة في المحادثة كلها
        </p>
      </div>
    </div>
  );
}
