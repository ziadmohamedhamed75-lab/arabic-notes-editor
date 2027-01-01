"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { FileText, Plus, X } from "lucide-react";
import {
  beautifyDocumentFonts,
  convertEquationsInRoot,
  ensureKatex,
  upgradePendingMath,
  ensureTrailingParagraph,
  getDocFull,
  hardenImageShells,
  stripLegacyCleanViewClasses,
  insertHtmlReliably,
  organizePlainTextToHtml,
  registerOriginalFonts,
  restoreOriginalDocumentFonts,
  sanitizeClipboardHtml,
  saveDoc,
  startImageDragSession,
  migrateImageNotesToParagraphs,
  attachEmptyParagraphCaretFix,
  applyAutoDir,
  resetDirsForParagraphSplit,
  applyFontSizeInContent,
  applyFontSizeToAllContent,
  type StoredDoc,
} from "@/lib/doc-utils";

/* ============ بانل الانقسام — مستند تاني مستقل جنب المستند الرئيسي ============
 * ده نص كامل بيتحفظ في مستنده لوحده بنفس نظام الحفظ التلقائي.
 * ليه شريطه الخاص الكامل فوق ورقته — بيجي من المحرر الرئيسي جاهز،
 * وكل أداة فيه بتشتغل على الورقة دي بس — مفيش أدوات ناقصة ولا لغبطة */

export interface SplitPaneHandle {
  /** عنصر التحرير بتاع النص التاني — للعداد والنسخ والبناء */
  getContentEl: () => HTMLDivElement | null;
  /** عنوان المستند التاني الحالي */
  getTitle: () => string;
  /** حفظ فوري لأي تعديل معلق */
  flush: () => void;
  /** الخط المنسق على النص التاني */
  prettify: () => void;
  /** الخط الأصلي على النص التاني */
  restoreFonts: () => void;
  /** تحويل المعادلات في النص التاني */
  convertEquations: () => void;
  /** مسح كل محتوى النص التاني (مع رجوع ممكن) */
  clearAll: () => void;
  /** تلوين الكلام المحدد في النص التاني */
  applyColor: (hex: string) => void;
  /** تكبير/تصغير الكلام المحدد في النص التاني — شريط حجم الخط */
  applyFontSize: (px: number, first: boolean) => boolean;
  /** إدراج HTML جاهز (صفحات PDF المرفوعة) في النص التاني — بتاريخ وحفظ مستقلين */
  insertHtml: (html: string) => void;
  /** رجوع/تقدم — تاريخ مستقل للمستند التاني */
  undo: () => void;
  redo: () => void;
}

interface SplitPaneProps {
  docs: StoredDoc[];
  /** المستند الرئيسي (اللي في النص الأول) — ممنوع يتفتح هنا تاني */
  mainId: string;
  /** المستند المختار للنص التاني — null يعني لسه مختارش */
  docId: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
  /** مستند جديد يتفتح هنا في النص التاني */
  onNew: () => void;
  /** بعد كل حفظ — عشان القايمة الجانبية يظهر فيها الاسم ووقت آخر تعديل */
  onSaved: (id: string, title: string, updatedAt: number) => void;
  /** أي فوكوس جوه البانل — عشان الشريط الكبير يعرف إن النص التاني هو النشط */
  onFocusPane?: () => void;
  /** أي تعديل في النص التاني — عشان عداد الصفحات يتحدث */
  onEdited?: () => void;
  /** الشريط الكامل بتاع النص التاني — بيجي من المحرر الرئيسي وبيتحط فوق الورقة على طول */
  bar?: React.ReactNode;
}

type ReadyState = "ready" | "missing";
type ViewState = "idle" | "loading" | ReadyState;

const HISTORY_MAX = 60;

const SplitPane = forwardRef<SplitPaneHandle, SplitPaneProps>(function SplitPane(
  { docs, mainId, docId, onPick, onClose, onNew, onSaved, onFocusPane, onEdited, bar },
  ref
) {
  const contentRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef("");
  const schedRef = useRef<(() => void) | null>(null);
  const saveNowRef = useRef<(() => void) | null>(null);
  const savedLabelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // آخر تحميل مكتمل — حالة العرض بتتشاف منه: مستند تاني مختار ومخلصش تحميله = «loading»
  const [loaded, setLoaded] = useState<{ id: string; state: ReadyState } | null>(null);
  const [paneTitle, setPaneTitle] = useState("");
  const [saveLabel, setSaveLabel] = useState<"none" | "saving" | "saved">("none");

  // ---------- تاريخ الرجوع/التقدم — نفس نظام المحرر الرئيسي بس مستقل هنا ----------
  const sUndoRef = useRef<{ html: string; title: string }[]>([]);
  const sRedoRef = useRef<{ html: string; title: string }[]>([]);
  const sStableRef = useRef<{ html: string; title: string } | null>(null);
  const sHistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sSuppressRef = useRef(false);
  // آخر تحديد نص في النص التاني — عشان التلوين يشتغل بعد ما تدوس على الشريط
  const sRangeRef = useRef<Range | null>(null);

  const snapState = () => ({
    html: contentRef.current?.innerHTML ?? "",
    title: titleRef.current,
  });

  const settleHist = () => {
    sStableRef.current = snapState();
  };

  const pushHist = () => {
    if (sHistTimerRef.current) {
      clearTimeout(sHistTimerRef.current);
      sHistTimerRef.current = null;
    }
    const pre = sStableRef.current ?? snapState();
    sUndoRef.current.push(pre);
    if (sUndoRef.current.length > HISTORY_MAX) sUndoRef.current.shift();
    sRedoRef.current = [];
    sStableRef.current = snapState();
  };

  const resetHist = () => {
    if (sHistTimerRef.current) {
      clearTimeout(sHistTimerRef.current);
      sHistTimerRef.current = null;
    }
    sUndoRef.current = [];
    sRedoRef.current = [];
    sStableRef.current = snapState();
  };

  const applyHistState = (s: { html: string; title: string }) => {
    const el = contentRef.current;
    if (!el) return;
    el.innerHTML = s.html;
    titleRef.current = s.title;
    setPaneTitle(s.title);
    sRangeRef.current = null;
    hardenImageShells(el);
    ensureTrailingParagraph(el);
    sStableRef.current = { html: s.html, title: s.title };
    schedRef.current?.();
    onEdited?.();
  };

  // المستند الفعال: مختار ومختلف عن اللي في النص الأول — غير كده بنرجع للاختيار
  const activeId = docId && docId !== mainId ? docId : null;
  const viewState: ViewState = !activeId
    ? "idle"
    : loaded && loaded.id === activeId
      ? loaded.state
      : "loading";
  // آخر 4 مستندات مقترحة لما البانل يكون فاضي — اختيار بدوسة واحدة
  const recent = docs.filter((d) => d.id !== mainId).slice(0, 4);

  /* تحميل المستند + الحفظ التلقائي المستقل — نفس نظام المحرر الرئيسي بالظبط:
   * حفظ متأخر بسيط بعد الكتابة، وحفظ فوري قبل التبديل/القفل/الريفريش */
  useEffect(() => {
    if (!activeId) {
      schedRef.current = null;
      saveNowRef.current = null;
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let dirty = false;

    // نفضّي الورقة فورًا عشان محتوى المستند القديم ميفضلش ظاهر لحظة التبديل
    const el0 = contentRef.current;
    if (el0) el0.innerHTML = "";

    void (async () => {
      const d = await getDocFull(activeId);
      if (!alive) return;
      const el = contentRef.current;
      if (!d || !el) {
        setLoaded({ id: activeId, state: "missing" });
        if (!d) {
          toast.info("المستند اللي كان مفتوح في النص التاني مش موجود — اختار واحد تاني");
        }
        return;
      }
      el.innerHTML = d.html;
      stripLegacyCleanViewClasses(el);
      // بقايا المربعات القديمة (تحت الصور أو على الصورة) بتتحول لفقرة كتابة عادية تحت الصورة
      const migrated = migrateImageNotesToParagraphs(el);
      // بقايا «فاصل شريحة» من وضع العرض القديم اللي اتشال — بننضفها هنا كمان
      el.querySelectorAll("hr.slide-break").forEach((n) => n.remove());
      titleRef.current = d.title;
      setPaneTitle(d.title);
      hardenImageShells(el);
      ensureTrailingParagraph(el);
      if (migrated > 0) {
        // الحفظ من غير لمسة «آخر مستند كنت فيه» — نفس قواعد البانل بالظبط
        saveDoc(
          { id: activeId, title: d.title, html: el.innerHTML, updatedAt: Date.now() },
          { touchLast: false }
        );
      }
      resetHist();
      setLoaded({ id: activeId, state: "ready" });
      onEdited?.();
    })();

    const flush = () => {
      if (!dirty) return;
      const el = contentRef.current;
      if (!el) return;
      const ts = Date.now();
      // touchLast: false — حفظ النص التاني ما يخلطش في «آخر مستند كنت فيه»
      saveDoc(
        { id: activeId, title: titleRef.current, html: el.innerHTML, updatedAt: ts },
        { touchLast: false }
      );
      dirty = false;
      onSaved(activeId, titleRef.current, ts);
    };
    saveNowRef.current = flush;

    const schedule = () => {
      dirty = true;
      setSaveLabel("saving");
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        flush();
        setSaveLabel("saved");
        if (savedLabelTimerRef.current) clearTimeout(savedLabelTimerRef.current);
        savedLabelTimerRef.current = setTimeout(() => {
          savedLabelTimerRef.current = null;
          setSaveLabel("none");
        }, 1800);
      }, 1100);
    };
    schedRef.current = schedule;

    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      // آخر لحظة قبل التبديل أو القفل — أي تعديل بيتحفظ هنا ومن غير إشعارات
      flush();
      schedRef.current = null;
      saveNowRef.current = null;
    };
  }, [activeId, onSaved]);

  /* حفظ فوري لحظة إخفاء الصفحة (ريفريش/تبديل تاب/قفل) + Ctrl+S على البانل كمان */
  useEffect(() => {
    const flush = () => saveNowRef.current?.();
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") flush();
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  /* تتبع التحديد جوه النص التاني — التلوين من الشريط بيشتغل على آخر حاجة حددتها هنا */
  useEffect(() => {
    const onSel = () => {
      const el = contentRef.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.rangeCount === 0) return;
      if (el.contains(sel.anchorNode) && !sel.isCollapsed) {
        sRangeRef.current = sel.getRangeAt(0).cloneRange();
      }
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, []);

  // ---------- اتجاه الفقرات التلقائي (Bidi) في النص التاني ----------
  // نفس آلية المحرر الرئيسي: أي لصق/كتابة/تراجع بيظبط dir="auto" للفقرات
  // عشان الأقواس والنقط الإنجليزي ما تتقلبش، والعربي يفضل زي ما هو
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const obs = new MutationObserver(() => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        t = null;
        applyAutoDir(el);
      }, 220);
    });
    obs.observe(el, { childList: true, subtree: true, characterData: true });
    applyAutoDir(el);
    return () => {
      obs.disconnect();
      if (t) clearTimeout(t);
    };
  }, []);

  /* لو الاسم اتغير من القايمة الجانبية — حدث بيوصلك هنا وتحدّث في السطر،
   * عشان الحفظ من البانل ما يرجعش الاسم القديم على التغيير الجديد */
  useEffect(() => {
    const onRenamed = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string; title: string }>).detail;
      if (!detail || detail.id !== activeId) return;
      titleRef.current = detail.title;
      setPaneTitle(detail.title);
    };
    window.addEventListener("ar-doc-editor.doc-renamed", onRenamed);
    return () => window.removeEventListener("ar-doc-editor.doc-renamed", onRenamed);
  }, [activeId]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el || viewState !== "ready") return;
    // إصلاح ضغطة السطر الفاضي في النص التاني كمان — نفس قواعد الرئيسي
    const offCaretFix = attachEmptyParagraphCaretFix(el);
    // pointerdown مش mousedown — عشان السحب ياخد pointerId ويقفل المؤشر على الصورة.
    // أي صورة هنا بقت بتتسحب وتتحرك بالخط واللافتة زي النص الرئيسي بالظبط،
    // والكتابة كلها في المسافة اللي تحت كل صورة من غير أي مربعات.
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const t = e.target as HTMLElement | null;
      if (!t || !el.contains(t)) return;
      const im = t.closest("img") as HTMLImageElement | null;
      if (!im || !el.contains(im) || !im.closest(".img-block, .img-cell, .pdf-img-wrap"))
        return;
      e.preventDefault();
      const block = im.closest(
        ".img-block, .img-row, .pdf-block"
      ) as HTMLElement | null;
      startImageDragSession({
        content: el,
        im,
        block,
        scrollArea: el.closest<HTMLElement>("[data-split-scroll]"),
        paper: el.closest<HTMLElement>(".paper"),
        startX: e.clientX,
        startY: e.clientY,
        pointerId: e.pointerId,
        onPlainClick: () => {
          /* مفيش مربعات على الصور — الضغطة العادية مالهاش أي عمل هنا */
        },
        onMoveUndo: () => pushHist(),
        onMoved: () => {
          schedRef.current?.();
          onEdited?.();
        },
      });
    };
    el.addEventListener("pointerdown", onDown);
    return () => {
      offCaretFix();
      el.removeEventListener("pointerdown", onDown);
    };
  }, [viewState]); // eslint-disable-line react-hooks/exhaustive-deps

  const onTitleChange = (v: string) => {
    setPaneTitle(v);
    titleRef.current = v;
    schedRef.current?.();
    onEdited?.();
  };

  const onInput = (e?: React.FormEvent<HTMLDivElement>) => {
    /* نفس المحرر الرئيسي: Enter بيقسّم الفقرة وبيورّث قفل الاتجاه — بنفكه فورًا */
    const el = contentRef.current;
    if (el && (e?.nativeEvent as InputEvent | undefined)?.inputType === "insertParagraph") {
      resetDirsForParagraphSplit(el);
    }
    schedRef.current?.();
    onEdited?.();
    // خطوة تاريخ واحدة لكل نبضة كتابة — نفس منطق المحرر الرئيسي
    if (!sSuppressRef.current) {
      if (sHistTimerRef.current) clearTimeout(sHistTimerRef.current);
      sHistTimerRef.current = setTimeout(() => {
        sHistTimerRef.current = null;
        pushHist();
      }, 900);
    }
  };

  /* اللصق هنا بنفس قواعد المحرر الرئيسي: نفس الخط والدرجة والألوان بعد تنضيف آمن —
   * والصور بتتوجه للمستند الرئيسي عشان البانل يفضل خفيف ونضيف */
  const onPaste = (e: React.ClipboardEvent) => {
    const cd = e.clipboardData;
    if (!cd) return;
    const imgFiles = Array.from(cd.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (imgFiles.length) {
      e.preventDefault();
      toast.info("الصور بتنزل في المستند الرئيسي — النص التاني للكلام بس");
      return;
    }
    const el = contentRef.current;
    if (!el) return;
    const html = cd.getData("text/html");
    if (html) {
      const clean = sanitizeClipboardHtml(html);
      if (clean.trim()) {
        e.preventDefault();
        pushHist();
        sSuppressRef.current = true;
        document.execCommand("insertHTML", false, clean);
        // تسجيل الخطوط الأصلية فورًا — زي المحرر الرئيسي بالظبط
        registerOriginalFonts(el);
        setTimeout(() => {
          sSuppressRef.current = false;
        }, 0);
        settleHist();
        schedRef.current?.();
        onEdited?.();
        // معادلات كاتكس المؤجلة (لو كانت المكتبة لسه بتتحمل) بتاخد شكلها بعد اللصق
        void ensureKatex()
          .then(() => {
            if (contentRef.current && upgradePendingMath(contentRef.current) > 0) {
              schedRef.current?.();
              onEdited?.();
            }
          })
          .catch(() => {});
        return;
      }
    }
    const text = cd.getData("text/plain") ?? "";
    if (text.includes("\n")) {
      // نص منسوخ من PDF بسطور مقطوعة — بنرتبه في فقرات طبيعية زي الرئيسي بالظبط
      e.preventDefault();
      pushHist();
      sSuppressRef.current = true;
      document.execCommand("insertHTML", false, organizePlainTextToHtml(text));
      setTimeout(() => {
        sSuppressRef.current = false;
      }, 0);
      settleHist();
      schedRef.current?.();
      onEdited?.();
    }
  };

  /** إرجاع التحديد لآخر مكان كان محدد في النص التاني — زي الرئيسي بالظبط */
  const restoreSplitSelection = () => {
    const el = contentRef.current;
    if (!el) return false;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && el.contains(sel.anchorNode)) {
      return true;
    }
    el.focus();
    const r = sRangeRef.current;
    if (r && el.contains(r.startContainer) && !r.collapsed) {
      sel?.removeAllRanges();
      sel?.addRange(r.cloneRange());
      return true;
    }
    return false;
  };

  const needReady = (): HTMLDivElement | null => {
    const el = contentRef.current;
    if (!el || viewState !== "ready") {
      toast.info("اختار مستند للنص التاني الأول من القايمة اللي فوق");
      return null;
    }
    return el;
  };

  /* ---------- أوامر الشريط الخاص بالنص التاني ---------- */
  const prettify = () => {
    const el = needReady();
    if (!el) return;
    if (el.innerText.trim() === "") {
      toast.info("الورقة فاضية — اكتب حاجة الأول وبعدين نسّق الخط");
      return;
    }
    pushHist();
    const n = beautifyDocumentFonts(el);
    settleHist();
    schedRef.current?.();
    onEdited?.();
    toast.success(n > 0 ? "الخط اتنسّق في النص التاني ✅" : "الخط منسّق من الأول 👌");
  };

  const restoreFonts = () => {
    const el = needReady();
    if (!el) return;
    if (el.innerText.trim() === "") {
      toast.info("مفيش نص نرجّع خطه — الصق حاجة الأول");
      return;
    }
    pushHist();
    const n = restoreOriginalDocumentFonts(el);
    settleHist();
    schedRef.current?.();
    onEdited?.();
    if (n > 0) {
      toast.success("رجع الخط الأصلي في النص التاني ✅");
    } else {
      toast.info("ده أصلاً الخط الأصلي بتاع الكلام — مفيش حاجة اتغيرت");
    }
  };

  const convertEquations = () => {
    const el = needReady();
    if (!el) return;
    // بنستنى كاتكس يخلص تحميله الأول (أجزاء ثانية عادة) — التحويل يطلع
    // بالشكل الحقيقي من أول مرة من غير معادلات مؤجلة
    void ensureKatex()
      .then(() => {
        const cur = contentRef.current;
        if (!cur) return;
        pushHist();
        const n = convertEquationsInRoot(cur, true);
        settleHist();
        schedRef.current?.();
        onEdited?.();
        if (n > 0) {
          toast.success(`حولت ${n} ${n === 1 ? "معادلة" : "معادلات"} في النص التاني لشكلها الطبيعي`);
        } else {
          toast.info("مفيش معادلات في النص التاني — اكتب زي x^2 وبعدين دوس الزرار");
        }
      })
      .catch(() => {});
  };

  const clearAll = () => {
    const el = needReady();
    if (!el) return;
    pushHist();
    el.innerHTML = "";
    titleRef.current = "";
    setPaneTitle("");
    settleHist();
    schedRef.current?.();
    onEdited?.();
  };

  const applyColor = (hex: string) => {
    const el = needReady();
    if (!el) return;
    const ok = restoreSplitSelection();
    if (!ok) {
      toast.info("حدد الكلام في النص التاني الأول وبعدين اختار اللون");
      return;
    }
    pushHist();
    try {
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand("foreColor", false, hex);
    } catch {
      /* ignore */
    }
    settleHist();
    schedRef.current?.();
    onEdited?.();
    toast.success(
      hex === "#1a1a1a" ? "رجّعت لون الكلام زي ما كان ✅" : "لوّنت الكلام في النص التاني ✅"
    );
  };

  /** شريط حجم الخط على النص التاني — نفس منطق الرئيسي بالظبط:
   * فيه تحديد = الحجم على التحده بس، ومفيش تحديد = كل الكلام في الورقة (طلب المستخدم)،
   * والسحب الواحد كله خطوة رجوع واحدة (pushHist بس مع أول خطوة) */
  const applyFontSize = (px: number, first: boolean): boolean => {
    const el = needReady();
    if (!el) return false;
    let range: Range | null = null;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && el.contains(sel.anchorNode)) {
      range = sel.getRangeAt(0);
    } else {
      const r = sRangeRef.current;
      if (r && !r.collapsed && el.contains(r.startContainer)) range = r.cloneRange();
    }
    /* مفيش تحديد؟ يبقى يكبر ويصغر كل الكلام المكتوب في الورقة دي برضه (طلب المستخدم) */
    if (!range) {
      const hasText = (el.textContent ?? "").trim().length > 0;
      if (!hasText) return false;
      if (first) pushHist();
      const touched = applyFontSizeToAllContent(el, px);
      settleHist();
      schedRef.current?.();
      onEdited?.();
      return touched.length > 0;
    }
    if (first) pushHist();
    const touched = applyFontSizeInContent(el, range, px);
    if (touched.length) {
      try {
        const nr = document.createRange();
        nr.setStartBefore(touched[0]!);
        nr.setEndAfter(touched[touched.length - 1]!);
        sRangeRef.current = nr.cloneRange();
        const s2 = window.getSelection();
        s2?.removeAllRanges();
        s2?.addRange(nr);
      } catch {
        /* ignore */
      }
    }
    settleHist();
    schedRef.current?.();
    onEdited?.();
    return true;
  };

  /** إدراج HTML جاهز (صفحات PDF المرفوعة من الشريط) في النص التاني —
   * بنفس خطوات التاريخ والحفظ المستقل عشان الرجوع يقدر يمسحها كمان */
  const insertHtmlPane = (html: string) => {
    const el = needReady();
    if (!el) return;
    pushHist();
    sSuppressRef.current = true;
    insertHtmlReliably(el, html);
    setTimeout(() => {
      sSuppressRef.current = false;
    }, 0);
    hardenImageShells(el);
    ensureTrailingParagraph(el);
    settleHist();
    schedRef.current?.();
    onEdited?.();
  };

  const undo = () => {
    if (sHistTimerRef.current) {
      clearTimeout(sHistTimerRef.current);
      sHistTimerRef.current = null;
    }
    if (!sUndoRef.current.length || viewState !== "ready") {
      toast.info("مفيش حاجة ترجعها في النص التاني");
      return;
    }
    sRedoRef.current.push(snapState());
    applyHistState(sUndoRef.current.pop()!);
    toast.success("رجعت خطوة في النص التاني");
  };

  const redo = () => {
    if (sHistTimerRef.current) {
      clearTimeout(sHistTimerRef.current);
      sHistTimerRef.current = null;
    }
    if (!sRedoRef.current.length || viewState !== "ready") {
      toast.info("مفيش حاجة تعيدها في النص التاني");
      return;
    }
    sUndoRef.current.push(snapState());
    applyHistState(sRedoRef.current.pop()!);
    toast.success("أعدت الخطوة في النص التاني");
  };

  /* الواجهة بتتحدث مع كل رندر — القيم جواها دايمًا طازة ومفيش closures قديمة */
  useImperativeHandle(ref, () => ({
    getContentEl: () => (viewState === "ready" ? contentRef.current : null),
    getTitle: () => titleRef.current,
    flush: () => saveNowRef.current?.(),
    prettify,
    restoreFonts,
    convertEquations,
    clearAll,
    applyColor,
    applyFontSize,
    insertHtml: insertHtmlPane,
    undo,
    redo,
  }));

  return (
    <section
      className="split-side flex min-h-0 min-w-0 flex-col"
      aria-label="المستند التاني في وضع الانقسام"
      onFocusCapture={() => onFocusPane?.()}
    >
      {/* راس البانل: اختيار المستند + إشارة الحفظ + القفل — التنسيق كله من الشريط الكبير */}
      <div className="flex shrink-0 items-center gap-1.5 border-b border-zinc-200/70 bg-white px-2 py-1.5">
        <FileText className="h-4 w-4 shrink-0 text-violet-600" aria-hidden />
        <select
          value={activeId ?? ""}
          onChange={(e) => onPick(e.target.value)}
          aria-label="اختار المستند اللي يفتح في النص التاني"
          title="اختار المستند اللي يفتح في النص التاني"
          className="h-8 min-w-0 max-w-[55%] shrink cursor-pointer rounded-lg border border-zinc-200 bg-white px-2 text-[12px] font-extrabold text-zinc-700 outline-none transition hover:border-violet-300 focus:border-violet-400"
        >
          <option value="" disabled>
            اختار مستند يفتح هنا...
          </option>
          {docs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title?.trim() ? d.title : "بدون عنوان"}
            </option>
          ))}
        </select>
        {/* إشارة الحفظ — بتظهر لحظة الحفظ بس وتختفي، من غير لغبطة */}
        <span
          aria-live="polite"
          className={`shrink-0 text-[10.5px] font-extrabold transition-opacity duration-300 ${
            saveLabel === "none" ? "opacity-0" : "opacity-100"
          } ${saveLabel === "saving" ? "text-zinc-400" : "text-emerald-600"}`}
        >
          {saveLabel === "saving" ? "بيحفظ..." : "اتحفظ ✓"}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          title="مستند جديد يفتح هنا في النص التاني"
          aria-label="مستند جديد في النص التاني"
          className="split-mini-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onNew}
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="اقفل الانقسام"
          aria-label="اقفل وضع الانقسام"
          className="split-mini-btn hover:!text-red-600"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* الشريط الكامل بتاع النص التاني — نفس أدوات الشريط الرئيسي بالظبط،
       * كلها بتشتغل على الملف اللي هنا، فوق ورقته مباشرة */}
      {bar}

      {/* جسم البانل: ورقة المستند التاني أو حالة الاختيار */}
      <div
        data-split-scroll="1"
        className="nice-scroll min-h-0 flex-1 overflow-y-auto bg-zinc-50/50 px-2 py-3 md:px-3"
      >
        {viewState === "idle" ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-100 bg-violet-50">
              <FileText className="h-6 w-6 text-violet-500" aria-hidden />
            </span>
            <p className="max-w-[320px] text-[12.5px] font-extrabold leading-relaxed text-zinc-500">
              اختار مستند من فوق يفتح هنا جنب اللي قدامك — تكتب في الاتنين مع بعض،
              وكل أداة من الشريط الكبير بتشتغل على الورقة اللي انت واقف عليها
            </p>
            {recent.length > 0 && (
              <div className="flex max-w-[340px] flex-wrap items-center justify-center gap-1.5">
                {recent.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onPick(d.id)}
                    title={d.title ? `افتح «${d.title}» هنا` : "افتح المستند هنا"}
                    className="max-w-[150px] truncate rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-[11.5px] font-extrabold text-zinc-600 shadow-sm transition hover:border-violet-300 hover:text-violet-700"
                  >
                    {d.title?.trim() ? d.title : "بدون عنوان"}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onNew}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-[12px] font-extrabold text-white shadow-sm shadow-violet-600/25 transition hover:bg-violet-500"
            >
              <Plus className="h-3.5 w-3.5" />
              مستند جديد هنا
            </button>
          </div>
        ) : viewState === "missing" ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 text-center">
            <p className="text-[12.5px] font-extrabold text-zinc-500">
              المستند ده مش موجود — يمكن اتمسح
            </p>
            <p className="text-[11.5px] font-bold text-zinc-400">
              اختار مستند تاني من القايمة اللي فوق
            </p>
          </div>
        ) : (
          <div
            className="paper mx-auto"
            style={{
              width: "min(100%, var(--paper-w, 794px))",
            }}
          >
            {/* نفس مربع العنوان الشيك — بس بدل التاريخ مكتوب «مستند تاني» عشان تعرف النصين */}
            <div className="doc-header">
              <div className="dh-box">
                <input
                  value={paneTitle}
                  onChange={(e) => onTitleChange(e.target.value)}
                  placeholder="العنوان (اختياري)"
                  aria-label="عنوان المستند التاني"
                  spellCheck={false}
                  data-split-title="1"
                  className="dh-title"
                />
                <span className="dh-dot" aria-hidden />
                <span className="dh-date">مستند تاني</span>
              </div>
            </div>
            <div
              ref={contentRef}
              className="doc-content"
              contentEditable={viewState === "ready"}
              suppressContentEditableWarning
              spellCheck={false}
              role="textbox"
              aria-multiline="true"
              aria-label="محتوى المستند التاني — اكتب هنا"
              onInput={onInput}
              onPaste={onPaste}
              onDrop={(e) => e.preventDefault()}
              onDragOver={(e) => e.preventDefault()}
            />
          </div>
        )}
      </div>
    </section>
  );
});

export default SplitPane;
