"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import katex from "katex";
import {
  X,
  Sparkles,
  Send,
  Loader2,
  Paperclip,
  ImageIcon,
  FileText,
  Trash2,
  BookOpen,
  Copy,
  Check,
  UploadCloud,
} from "lucide-react";
import {
  compressImageForAI,
  shrinkDataUrlForAI,
  pdfToPageImages,
  fetchToDataUrl,
  dataUrlToFile,
} from "@/lib/doc-utils";

/* ============ صفحة «AI Pro» — بيفهّم بالتفصيل الممل وبالبلدي وسرعته صاروخ
 * الرد بيظهر كلمة كلمة وهو بينزل (بث مباشر) عشان مش تستنى،
 * ولما ترفع ملف أو صورة بيمشي عليها سؤال سؤال ويفصّل في كل سؤال لوحده،
 * الصفحة بعرض الشاشة كلها، وتقدر تلصق صورة بـ Ctrl+V أو تسحب ملف وتسيبه،
 * وكل رد له زرار نسخ — زي ما المستخدم طلب بالظبط ============ */

interface AiMsg {
  role: "user" | "assistant";
  content: string;
  images?: string[];
  /** رسالة غلط من النظام — بنعلّم عليها عشان متتبعتش للذكاء الاصطناعي في الهيستوري */
  error?: boolean;
}

/** غلط جاي من السيرفر نفسه — السيرفر بيجرب لوحده قبل ما يرجّع غلط،
 * فإحنا مش بنجرب تاني بعد لو مش رايحين نضاعف الانتظار على الفاضي */
class NoRetryError extends Error {}

interface AiDialogProps {
  open: boolean;
  initialPrompt: string;
  onClose: () => void;
  onConsumed: () => void;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function katexSpan(tex: string, display: boolean): string {
  try {
    const html = katex.renderToString(tex, {
      throwOnError: false,
      displayMode: display,
      output: "html",
    });
    return `<span class="ai-math" dir="ltr">${html}</span>`;
  } catch {
    return `<code class="ai-math-raw" dir="ltr">${escapeHtml(tex)}</code>`;
  }
}

/** بتاخد كلام AI Pro وتحوّله لـ HTML مقروء:
 * المعادلات $...$ و $$...$$ بتترندر بصيغتها الصح بـ KaTeX
 * والنقط والعناوين والخط العريض بيتعرضوا بشكل مرتب */
function renderAiText(raw: string): string {
  const mathSpots: string[] = [];
  let text = raw.replace(/\r/g, "");

  // معادلات لوحدها في سطر: $$...$$ أو \[...\]
  text = text.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_m, a, b) => {
    const tex = (a ?? b ?? "").trim();
    const i = mathSpots.push(`<div class="ai-math-block" dir="ltr">${katexSpan(tex, true)}</div>`) - 1;
    return `\u0000M${i}\u0000`;
  });
  // معادلات جوه السطر: $...$ أو \(...\)
  text = text.replace(/\$([^$\n]+?)\$|\\\(([\s\S]+?)\\\)/g, (_m, a, b) => {
    const tex = (a ?? b ?? "").trim();
    const i = mathSpots.push(katexSpan(tex, false)) - 1;
    return `\u0000M${i}\u0000`;
  });

  // تهريب HTML عادي
  text = escapeHtml(text);

  // ماركداون بسيط: عناوين + عريض + نقط
  text = text.replace(/^### (.*)$/gm, '<h4 class="ai-h">$1</h4>');
  text = text.replace(/^## (.*)$/gm, '<h3 class="ai-h">$1</h3>');
  text = text.replace(/^# (.*)$/gm, '<h3 class="ai-h">$1</h3>');
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
  text = text.replace(/^\s*[-•] (.*)$/gm, '<div class="ai-li">• $1</div>');
  text = text.replace(/^\s*(\d+)[.)] (.*)$/gm, '<div class="ai-li">$1. $2</div>');

  // سطر جديد
  text = text.replace(/\n{2,}/g, '<div class="ai-gap"></div>');
  text = text.replace(/\n/g, "<br/>");

  // رجّع المعادلات مكانها
  text = text.replace(/\u0000M(\d+)\u0000/g, (_m, i) => mathSpots[Number(i)] ?? "");
  return text;
}

/** نسخة نضيفة من رد AI Pro للنسخ — من غير رموز الماركداون
 * بس المعادلات تفضل بصيغتها زي ما هي (عشان الحقيقة بتاعتها متضيعش) */
function plainTextForCopy(raw: string): string {
  return raw
    .replace(/\r/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^\s*[-•]\s+/gm, "• ")
    .trim();
}

/** أي ملف نصي بيتحول لكلام نضيف لـ AI Pro */
async function readTextFile(file: File): Promise<string> {
  const raw = await file.text();
  const clean = raw.replace(/\r/g, "").trim();
  return clean.length > 6000 ? `${clean.slice(0, 6000)}\n...(فيه كمان بس ده المهم)` : clean;
}

export default function AiDialog({ open, initialPrompt, onClose, onConsumed }: AiDialogProps) {
  const [msgs, setMsgs] = useState<AiMsg[]>([]);
  const [input, setInput] = useState("");
  const [imgs, setImgs] = useState<string[]>([]);
  const [fileText, setFileText] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [slowWait, setSlowWait] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sentInitialRef = useRef(false);

  // نضيفة الشات لما الصفحة تتفتح من الأول
  useEffect(() => {
    if (!open) return;
    sentInitialRef.current = false;
  }, [open]);

  // لو فتح من تحديد نص في المحرر — نجهز السؤال جاهز
  useEffect(() => {
    if (!open) return;
    if (initialPrompt && !sentInitialRef.current) {
      sentInitialRef.current = true;
      setInput(initialPrompt);
      onConsumed();
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open, initialPrompt, onConsumed]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // السكرول يتبع آخر رسالة
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, busy]);

  const addImages = useCallback(async (files: File[]) => {
    const list = files.filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    try {
      const urls: string[] = [];
      for (const f of list.slice(0, 4)) {
        urls.push(await compressImageForAI(f));
      }
      setImgs((prev) => [...prev, ...urls].slice(0, 4));
      toast.success(`ضفت ${urls.length === 1 ? "صورة" : "صور"} — اسأل AI Pro عنها براحتك`);
    } catch {
      toast.error("الصورة دي مش راضية تتفتح — جرب صورة تانية");
    }
  }, []);

  /** صورة منسوخة من موقع (جوه HTML) — بنجيبها ونحطها مرفق */
  const addImageFromSrc = useCallback(
    async (src: string) => {
      try {
        toast.info("ثواني... بجهز الصورة اللي لصقتها");
        const d = await fetchToDataUrl(src);
        if (!d) throw new Error("nope");
        const f = await dataUrlToFile(d);
        if (!f) throw new Error("nope");
        await addImages([f]);
      } catch {
        toast.error("معرفتش أجيب الصورة دي — احفظها على جهازك وارفعها بزرار الصورة");
      }
    },
    [addImages]
  );

  const addFile = useCallback(async (file: File) => {
    const name = file.name.toLowerCase();
    // PDF → بنحوّل أول 3 صفحات صور عشان AI Pro يقراها
    if (file.type === "application/pdf" || name.endsWith(".pdf")) {
      toast.info("ثواني... بقري الملف عشان أعرضه لـ AI Pro");
      try {
        const pages = await pdfToPageImages(file);
        if (!pages.length) throw new Error("فاضي");
        const urls = pages.slice(0, 3).map((p) => p.dataUrl);
        setImgs((prev) => [...prev, ...urls].slice(0, 4));
        toast.success(
          pages.length > 3
            ? "قريت أول 3 صفحات من الملف — اسأل AI Pro عنها"
            : `قريت ${pages.length} ${pages.length === 1 ? "صفحة" : "صفحات"} من الملف`
        );
      } catch {
        toast.error("معرفتش أقرا الملف ده — جرب PDF تاني");
      }
      return;
    }
    // ملفات نصية
    if (/\.(txt|md|csv|json)$/.test(name) || file.type.startsWith("text/")) {
      try {
        const t = await readTextFile(file);
        setFileText(t);
        setFileName(file.name);
        toast.success(`قريت «${file.name}» — اسأل AI Pro عنه`);
      } catch {
        toast.error("معرفتش أقرا الملف ده");
      }
      return;
    }
    toast.info("النوع ده مش مدعوم — ارفع صورة أو PDF أو ملف نصي");
  }, []);

  /* ---------- لصق أي صورة جوه صفحة AI Pro — Ctrl+V وشهي بنفسه ----------
   * ده حل «بنسخ الصورة عشان أبعتهالو بيقولي غير مدعوم»:
   * سكرين شوت، صورة منسوخة من موقع، أو ملف صورة — كله بيتمسك هنا */
  const onChatPaste = (e: React.ClipboardEvent) => {
    const cd = e.clipboardData;
    if (!cd) return;

    // 1) صور كملفات مباشرة (سكرين شوت / نسخ صورة من الجهاز)
    const files: File[] = Array.from(cd.files ?? []).filter((f) =>
      f.type.startsWith("image/")
    );
    // 2) من items (برامج معينة بتسجل الصورة هنا بس)
    if (!files.length && cd.items && typeof cd.items.length === "number") {
      for (let i = 0; i < cd.items.length; i += 1) {
        const item = cd.items[i];
        if (item && item.kind === "file" && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
    }
    if (files.length) {
      e.preventDefault();
      void addImages(files);
      return;
    }
    // 3) صورة جوه HTML (نسخ صورة من موقع بالزر اليمين «نسخ الصورة»)
    const html = cd.getData("text/html");
    if (html) {
      const m = html.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (m?.[1]) {
        e.preventDefault();
        void addImageFromSrc(m[1]);
      }
    }
    // نص عادي؟ بنسيبه للمتصفح يلصقه عادي في مربع الكتابة
  };

  /* ---------- سحب ملف وإفلاته في أي مكان في الصفحة ---------- */
  const onChatDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };
  const onChatDragLeave = (e: React.DragEvent) => {
    if (e.target === e.currentTarget) setDragOver(false);
    else setDragOver(false);
  };
  const onChatDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (!files.length) return;
    const droppedImgs = files.filter((f) => f.type.startsWith("image/"));
    const rest = files.filter((f) => !f.type.startsWith("image/"));
    if (droppedImgs.length) void addImages(droppedImgs);
    rest.slice(0, 2).forEach((f) => void addFile(f));
  };

  /* ---------- نسخ أي رد بضغطة — نسخ عادي نضيف ---------- */
  const copyReply = async (raw: string, idx: number) => {
    const text = plainTextForCopy(raw);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedIdx(idx);
        setTimeout(() => setCopiedIdx(null), 1800);
        toast.success("اتنسخ الرد ✅ — الصقه في أي مكان");
        return;
      }
    } catch {
      /* نجرب الطريقة القديمة تحت */
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (ok) {
        setCopiedIdx(idx);
        setTimeout(() => setCopiedIdx(null), 1800);
        toast.success("اتنسخ الرد ✅ — الصقه في أي مكان");
        return;
      }
    } catch {
      /* ignore */
    }
    toast.error("معرفش أنسخ دلوقتي — حدد الكلام بإيدك وجرب تاني");
  };

  /* ---------- الإرسال بالبث المباشر: الرد بيظهر كلمة كلمة وأول ما يبدأ ----------
   * ولو حصلت أي مشكلة لحظية (النت همس، السيرفر بيتحدث...) بيجرب لوحده تاني
   * قبل ما يقولك — والمهلة الزمنية 150 ثانية عشان مستنيش للأبد */
  const send = useCallback(async () => {
    const prompt = input.trim();
    if (!prompt && !imgs.length && !fileText) {
      toast.info("اكتب سؤالك الأول — أو ارفع صورة أو ملف");
      return;
    }
    if (busy) return;

    setSlowWait(false);
    const slowTimer = setTimeout(() => setSlowWait(true), 12_000);

    const userImages = [...imgs];
    const userFileText = fileText;
    const fullPrompt = userFileText
      ? `${prompt || "اشرحلي محتوى الملف ده"}\n\nمحتوى الملف «${fileName}»:\n${userFileText}`
      : prompt;

    const userMsg: AiMsg = {
      role: "user",
      content: fullPrompt || "(صورة بس — اشرحها)",
      images: userImages,
    };
    /* رسايل الغلط القديمة متتبعتش للذكاء الاصطناعي — مش كلام مفيد ليه */
    const history = msgs
      .filter((m) => !(m.role === "assistant" && m.error))
      .map((m) => ({ role: m.role, content: m.content }));

    setMsgs((prev) => [...prev, userMsg]);
    setInput("");
    setImgs([]);
    setFileText("");
    setFileName("");
    setBusy(true);

    /** فحص الحجم النهائي قبل الإرسال: لو الصور متجمعة طلعوا تقيلين
     * على النفق بين المتصفح والسيرفر، بنضغطهم أكتر عشان الطلب يعدّي
     * بدل ما يترفض في الطريق ويظهر رسالة غلط */
    let sendImages = userImages;
    const buildBody = (images: string[]) =>
      JSON.stringify({
        prompt: fullPrompt,
        images,
        history: history.filter((h) => !h.content.startsWith("(صورة بس")),
      });
    let bodyStr = buildBody(sendImages);
    if (bodyStr.length > 900_000) {
      toast.info("الصور تقيلة شوية — بضغطها أكتر عشان توصل بسرعة ونضيفة...");
      try {
        sendImages = await Promise.all(
          sendImages.map((u) => shrinkDataUrlForAI(u, 120_000))
        );
        bodyStr = buildBody(sendImages);
      } catch {
        /* لو الضغط الإضافي فشل نكمل باللي عندنا */
      }
    }

    /** بنحدّث آخر رسالة (رد الـ AI) بالكلام اللي نزل لحد دلوقتي */
    const pushAiText = (text: string) => {
      setMsgs((prev) => {
        const copy = [...prev];
        const last = copy[copy.length - 1];
        if (last && last.role === "assistant") {
          copy[copy.length - 1] = { ...last, content: text };
        } else {
          copy.push({ role: "assistant", content: text });
        }
        return copy;
      });
    };

    /** محاولة واحدة كاملة: تبعت وتقرا البث — بترمي غلط لو حاجة وقعت */
    const askOnce = async (signal: AbortSignal): Promise<string> => {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: bodyStr,
        signal,
      });
      if (!res.ok || !res.body) {
        let msg = "";
        try {
          const j = (await res.json()) as { error?: string };
          if (j?.error) msg = j.error;
        } catch {
          /* الرد مش JSON — هنبعت الرسالة الافتراضية تحت */
        }
        if (res.status === 413) {
          msg = "الصور أو الملفات تقيلة أوي على الاتصال — جرب تاني وهنضغطهم أكتر";
        }
        /* السيرفر بيجرب لوحده قبل ما يرجّع غلط — فإحنا منجربش تاني بعد */
        throw new NoRetryError(
          msg || `حصلت مشكلة مؤقتة في السيرفر (رمز ${res.status})`
        );
      }
      /* قراية البث: كل قطعة نص بنضيفها فورًا على الشاشة */
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        pushAiText(acc);
      }
      if (!acc.trim()) throw new Error("الرد جه فاضي");
      return acc;
    };

    try {
      /* محاولتين: لو الأولى وقعت بسبب لحظي التانية بتصلح الوضع من غير ما تحس */
      let succeeded = false;
      for (let attempt = 0; attempt < 2 && !succeeded; attempt += 1) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 150_000);
        try {
          if (attempt > 0) setRetrying(true);
          await askOnce(ctrl.signal);
          succeeded = true;
        } catch (err) {
          if (err instanceof NoRetryError) throw err;
          const aborted = err instanceof DOMException && err.name === "AbortError";
          const lastTry = attempt === 1;
          if (lastTry || aborted) {
            throw aborted
              ? new Error("الرد اتأخر أوي — جرب تاني وهيجيلك أسرع")
              : err;
          }
        } finally {
          clearTimeout(timer);
          setRetrying(false);
        }
      }
    } catch (e) {
      const finalMsg =
        e instanceof Error && e.message
          ? e.message.includes("الرد جه فاضي")
            ? "AI Pro رد عليّا رد فاضي — ابعت سؤالك تاني وهيجيلك كامل"
            : e.message
          : "الاتصال بـ AI Pro وقع — اتأكد من النت وجرب تاني";
      toast.error(finalMsg);
      setMsgs((prev) => {
        const copy = [...prev];
        const last = copy[copy.length - 1];
        if (last && last.role === "assistant") {
          if (!last.content.trim()) {
            copy[copy.length - 1] = {
              ...last,
              content: `${finalMsg} — وأنا آسف يا صاحبي على اللحظة دي 😅`,
              error: true,
            };
          }
        } else {
          copy.push({ role: "assistant", content: finalMsg, error: true });
        }
        return copy;
      });
    } finally {
      clearTimeout(slowTimer);
      setSlowWait(false);
      setRetrying(false);
      setBusy(false);
    }
  }, [input, imgs, fileText, fileName, msgs, busy]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col bg-white"
      onPaste={onChatPaste}
      onDragOver={onChatDragOver}
      onDragLeave={onChatDragLeave}
      onDrop={onChatDrop}
    >
      {/* شريط متدرج رفيع فوق — شكل AI Pro المميز */}
      <div className="h-1.5 w-full shrink-0 bg-gradient-to-l from-violet-600 via-fuchsia-500 to-violet-600" />

      {/* راس الصفحة */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 shadow-md shadow-violet-600/30">
            <Sparkles className="h-5.5 w-5.5 text-white" />
          </span>
          <div>
            <p className="text-[19px] font-black leading-tight text-zinc-900">AI Pro</p>
            <p className="text-[12.5px] font-bold text-zinc-400">
              مساعدك الذكي — بيفهمك بالتفصيل الممل وبالبلدي وبيمشي على الملفات سؤال سؤال
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {msgs.length > 0 && (
            <button
              type="button"
              title="ابدأ كلام جديد"
              aria-label="مسح الكلام"
              onClick={() => setMsgs([])}
              className="rounded-full p-2 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
            >
              <Trash2 className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق صفحة AI Pro"
            className="rounded-full p-2 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
      </header>

      {/* الكلام — بعرض الصفحة كلها مع سطر مريح للقراية */}
      <div ref={scrollRef} className="nice-scroll flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[1000px] flex-col px-4 py-5 sm:px-6">
          {msgs.length === 0 && !busy && (
            <div className="flex flex-1 flex-col items-center justify-center gap-5 py-10 text-center">
              <span className="flex h-20 w-20 items-center justify-center rounded-[28px] bg-violet-100">
                <BookOpen className="h-10 w-10 text-violet-600" />
              </span>
              <div>
                <p className="text-[20px] font-black text-zinc-800">أهلاً يا صاحبي 👋</p>
                <p className="mx-auto mt-2 max-w-xl text-[14px] font-semibold leading-relaxed text-zinc-500">
                  اسألني أي سؤال على أي حاجة — درس، معادلة، واجب، أو أي حاجة في دماغك،
                  وأنا هشرحهولك بالتفصيل الممل وبالبلدي. ولو رفعتلي صورة أو ملف
                  هماشي عليه سؤال سؤال بالترتيب وأحلّك كل حاجة. حدّد كلام من المستند
                  ودوس «AI Pro»، أو لصق صورة هنا بـ Ctrl+V وأنا أفهمهالك فورًا.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {[
                  "اشرحلي المعادلة دي خطوة بخطوة",
                  "لخصلي الدرس ده بالنقط",
                  "اعملي أمثلة سهلة أحفظها",
                  "جاوبني على أي سؤال عن أي حاجة",
                ].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setInput(s);
                      inputRef.current?.focus();
                    }}
                    className="rounded-full border border-violet-200 bg-violet-50 px-4 py-2 text-[13px] font-bold text-violet-700 transition hover:bg-violet-100"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {msgs.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="mb-4 flex justify-start">
                <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-zinc-100 px-4 py-3 text-[14px] font-semibold leading-relaxed text-zinc-800">
                  {m.images && m.images.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-2">
                      {m.images.map((u, k) => (
                        <img
                          key={k}
                          src={u}
                          alt="صورة مرفقة"
                          className="h-20 w-20 rounded-xl border border-zinc-200 object-cover"
                        />
                      ))}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap">{m.content}</div>
                </div>
              </div>
            ) : (
              <div key={i} className="mb-4 flex justify-end">
                <div className="w-[92%] max-w-[92%] rounded-2xl rounded-tl-md border border-violet-100 bg-violet-50/60 px-4 py-3 text-[14px] leading-[2] text-zinc-800">
                  <div
                    className="ai-msg-body"
                    dangerouslySetInnerHTML={{ __html: renderAiText(m.content) }}
                  />
                  {/* زرار النسخ — كل رد يقدر تاخده نسخ بضغطة واحدة */}
                  <div className="mt-2.5 flex justify-start border-t border-violet-100 pt-2">
                    <button
                      type="button"
                      onClick={() => void copyReply(m.content, i)}
                      title="انسخ الرد ده كله"
                      aria-label="نسخ الرد"
                      className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-extrabold text-violet-700 shadow-sm transition hover:bg-violet-100"
                    >
                      {copiedIdx === i ? (
                        <>
                          <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          اتنسخ ✅
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          انسخ الرد
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )
          )}

          {/* مؤشر الكتابة: بيظهر بس لحد ما أول كلمة توصل — ولو بيحاول تاني بيقولك */}
          {busy &&
            (msgs.length === 0 ||
              msgs[msgs.length - 1].role !== "assistant" ||
              !msgs[msgs.length - 1].content.trim()) && (
              <div className="mb-4 flex justify-end">
                <div className="flex items-center gap-2 rounded-2xl rounded-tl-md border border-violet-100 bg-violet-50/60 px-4 py-3 text-[13.5px] font-bold text-violet-700">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {retrying
                    ? "بيجرب تاني... ثواني 😅"
                    : slowWait
                      ? "لسه بيقرا المرفقات وبجهز الشرح الكامل — ثواني 😊"
                      : "AI Pro بيكتب..."}
                </div>
              </div>
            )}
        </div>
      </div>

      {/* المرفقات */}
      {(imgs.length > 0 || fileName) && (
        <div className="shrink-0 border-t border-zinc-100 px-4 py-2 sm:px-8">
          <div className="mx-auto flex w-full max-w-[1000px] flex-wrap items-center gap-2">
            {imgs.map((u, i) => (
              <span
                key={i}
                className="group relative inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white py-1 pl-3 pr-1.5 text-[11.5px] font-bold text-zinc-600"
              >
                <img src={u} alt="مرفق" className="h-6 w-6 rounded-full object-cover" />
                صورة {i + 1}
                <button
                  type="button"
                  aria-label="شيل الصورة دي"
                  onClick={() => setImgs((prev) => prev.filter((_, k) => k !== i))}
                  className="rounded-full p-0.5 text-zinc-400 transition hover:bg-red-50 hover:text-red-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
            {fileName && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1 text-[11.5px] font-bold text-zinc-600">
                <FileText className="h-3.5 w-3.5 text-violet-600" />
                {fileName}
                <button
                  type="button"
                  aria-label="شيل الملف"
                  onClick={() => {
                    setFileText("");
                    setFileName("");
                  }}
                  className="rounded-full p-0.5 text-zinc-400 transition hover:bg-red-50 hover:text-red-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            )}
          </div>
        </div>
      )}

      {/* صندوق الكتابة */}
      <div className="shrink-0 border-t border-zinc-100 bg-white px-4 py-3 sm:px-8">
        <div className="mx-auto w-full max-w-[1000px]">
          <div className="flex items-end gap-2">
            <div className="flex items-center gap-0.5 pb-1">
              <button
                type="button"
                title="ارفع صورة لـ AI Pro"
                aria-label="ارفع صورة"
                onClick={() => imgInputRef.current?.click()}
                className="rounded-xl p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-violet-700"
              >
                <ImageIcon className="h-5 w-5" />
              </button>
              <button
                type="button"
                title="ارفع ملف PDF أو ملف نصي لـ AI Pro"
                aria-label="ارفع ملف"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-violet-700"
              >
                <Paperclip className="h-5 w-5" />
              </button>
            </div>
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={1}
              placeholder="اسأل AI Pro أي حاجة... مثلاً: فهمني المعادلة دي بالبلدي"
              aria-label="سؤالك لـ AI Pro"
              className="nice-scroll max-h-28 min-h-[42px] flex-1 resize-none rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-[14px] font-semibold text-zinc-800 outline-none transition placeholder:text-zinc-400 focus:border-violet-300 focus:bg-white focus:ring-2 focus:ring-violet-100"
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={busy}
              aria-label="ابعت السؤال"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl bg-violet-600 px-4 text-[13.5px] font-extrabold text-white shadow-sm shadow-violet-600/30 transition hover:bg-violet-500 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : <Send className="h-4.5 w-4.5" />}
              ابعت
            </button>
          </div>
          <p className="mt-1.5 hidden text-center text-[11px] font-bold text-zinc-400 sm:block">
            تقدر تلصق صورة هنا مباشرة بـ Ctrl+V، أو تسحب أي ملف وتسيبه في أي مكان في الصفحة
          </p>
        </div>
      </div>

      {/* لما بتسحب ملف على الصفحة — لافتة واضحة */}
      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-[130] flex items-center justify-center bg-violet-600/10 backdrop-blur-[2px]">
          <div className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-violet-400 bg-white px-8 py-6 shadow-2xl">
            <UploadCloud className="h-8 w-8 text-violet-600" />
            <p className="text-[16px] font-black text-violet-700">
              سيب الصورة أو الملف هنا وأنا أستلمه
            </p>
          </div>
        </div>
      )}

      <input
        ref={imgInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void addImages(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md,.csv,.json,application/pdf,text/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void addFile(f);
        }}
      />
    </div>
  );
}
