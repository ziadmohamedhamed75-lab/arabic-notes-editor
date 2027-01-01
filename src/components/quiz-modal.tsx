"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Brain,
  CheckCircle2,
  ChevronLeft,
  Eye,
  GraduationCap,
  KeyRound,
  Lightbulb,
  ListChecks,
  Loader2,
  RotateCcw,
  Settings2,
  Sparkles,
  Target,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { generateQuiz, type QuizDifficulty, type QuizLevel, type QuizQuestion } from "@/lib/quiz";
import {
  GEMINI_KEY_URL,
  loadTutorSettings,
  saveTutorSettings,
  TUTOR_MODEL_HINT,
  validateGeminiKey,
  type TutorSettings,
} from "@/lib/tutor";

/* ============ اختبر نفسك — Smart Quiz Generator ============
 * امتحان ذكي متولد بالـ Gemini API من الملف المفتوح قدام المستخدم وبس —
 * أسئلة امتحانات حقيقية بتختبر الفهم والاستنتاج والتعريفات والمصطلحات،
 * كل سؤال 4 اختيارات منطقية وشرح بالعامية المصرية.
 * تلات شاشات في مودال واحد بخلفية بيضاء صلبة ومتوسطة في نص الشاشة:
 * الإعدادات ← الامتحان التفاعلي ← النتيجة ومراجعة الأخطاء.
 * ومفتاح Gemini بيتحط من الترس فوق وبيتخزن في المتصفح، والموديل
 * بيتجاب ديناميكيًا من المفتاح نفسه — مفيش موديل ثابت ولا رسايل
 * «الموديل مش متاح» خالص، وأي خطأ بيرجّع نصه الحقيقي من Google. */

interface QuizModalProps {
  open: boolean;
  onClose: () => void;
  getDocText: () => string;
}

/* التوست فوق في نص الشاشة عشان ما يغطيش زرار «ابدأ الاختبار الآن» اللي تحت */
const TOAST_POS = { position: "top-center" } as const;

type Screen = "setup" | "loading" | "exam" | "result" | "review";

const LEVEL_META: Record<QuizLevel, { label: string; badge: string }> = {
  easy: { label: "سهل", badge: "quiz-badge quiz-easy" },
  medium: { label: "متوسط", badge: "quiz-badge quiz-medium" },
  hard: { label: "صعب", badge: "quiz-badge quiz-hard" },
};

const COUNTS = [10, 20, 30] as const;
const DIFFS: Array<{ id: QuizDifficulty; label: string; desc: string }> = [
  { id: "easy", label: "سهل", desc: "أسئلة مباشرة من الكلام" },
  { id: "medium", label: "متوسط", desc: "فهم واستنتاج" },
  { id: "hard", label: "صعب", desc: "أسئلة امتحانات ذكية" },
  { id: "mixed", label: "متدرج", desc: "كوكتيل مستويات" },
];

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const toAr = (n: number): string => String(n).replace(/\d/g, (d) => AR_DIGITS[+d]);

const encourage = (pct: number): { title: string; sub: string } => {
  if (pct >= 90)
    return {
      title: "أسطورة! بتفهم الملف ده كويس جدًا",
      sub: "استمر كده — مستواك ممتاز وأنت جاهز لأي امتحان",
    };
  if (pct >= 70)
    return {
      title: "شغل حلو أوي!",
      sub: "محتاج مراجعة صغيرة بس للأخطاء وهتبقى تمام تمامًا",
    };
  if (pct >= 50)
    return {
      title: "بداية كويسة بس لسه",
      sub: "راجع أخطاءك بالشرح اللي تحت وذاكر الملف تاني وهتتحسن كتير",
    };
  return {
    title: "متقلقش خالص",
    sub: "راجع الأخطاء واحد واحد، ركز في الشرح، ونعيد الاختبار — هتلاقي نفسك اتحسن كتير",
  };
};

export default function QuizModal({ open, onClose, getDocText }: QuizModalProps) {
  const [screen, setScreen] = useState<Screen>("setup");
  const [count, setCount] = useState<10 | 20 | 30>(10);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>("mixed");
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [cur, setCur] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [reviewOnly, setReviewOnly] = useState(false);
  /* إعدادات مفتاح Gemini — نفس الإعدادات بتاعة المساعد الذكي (نفس التخزين)
   * الموديل مش محفوظ هنا خالص — السيرفر بيختاره تلقائيًا من موديلات المفتاح */
  const [settings, setSettings] = useState<TutorSettings>({ geminiKey: "" });
  const [showSettings, setShowSettings] = useState(false);
  const [checkingKey, setCheckingKey] = useState(false);
  const [detectedModel, setDetectedModel] = useState<string>("");

  // قفل سكرول الصفحة والمودال مفتوح
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // أي قفل بيرجع كل حاجة لنقطتها الأولى — ونعيد تحميل المفتاح من المتصفح
  useEffect(() => {
    if (!open) {
      setScreen("setup");
      setQuestions([]);
      setCur(0);
      setAnswers([]);
      setReviewOnly(false);
      setShowSettings(false);
    } else {
      setSettings(loadTutorSettings());
    }
  }, [open]);

  const total = questions.length;
  const correctCount = useMemo(
    () => questions.reduce((acc, q, i) => acc + (answers[i] === q.answer ? 1 : 0), 0),
    [questions, answers]
  );
  const wrongList = useMemo(
    () =>
      questions
        .map((q, i) => ({ q, i, picked: answers[i] }))
        .filter((x) => x.picked !== x.q.answer),
    [questions, answers]
  );

  const startQuiz = useCallback(async () => {
    // المفتاح الأول بأول — لو ناقص رسالة واضحة بتقول السبب والحل بالظبط
    if (!settings.geminiKey.trim()) {
      toast.error(
        "برجاء إدخال مفتاح Gemini API من أيقونة الإعدادات (الترس فوق) لتشغيل الذكاء الاصطناعي — المفتاح مجاني من aistudio.google.com/apikey",
        TOAST_POS
      );
      setShowSettings(true);
      return;
    }
    const text = (getDocText() ?? "").trim();
    if (text.length < 40) {
      toast.error("اكتب أو افتح ملف الأول عشان أعملك عليه اختبار", TOAST_POS);
      return;
    }
    setScreen("loading");
    try {
      const res = await generateQuiz(text, count, difficulty, settings);
      if (!res.length) {
        toast.error("الملف ده مش فيه كلام كفاية لأي اختبار — اكتب حاجة الأول", TOAST_POS);
        setScreen("setup");
        return;
      }
      if (res.length < count) {
        toast.info(
          `الملف طلّع ${toAr(res.length)} أسئلة مفيدة بس — ده أقصى عدد من غير تكرار`,
          TOAST_POS
        );
      }
      setQuestions(res);
      setAnswers(new Array(res.length).fill(-1));
      setCur(0);
      setReviewOnly(false);
      setScreen("exam");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "حصلت مشكلة في توليد الأسئلة — جرب تاني";
      /* الرسالة هنا هي النص الحقيقي من Google لو حصل خطأ — زي ما راجع من السيرفر */
      toast.error(msg, TOAST_POS);
      setScreen("setup");
    }
  }, [getDocText, count, difficulty, settings]);

  const pickChoice = useCallback(
    (choiceIdx: number) => {
      if (answers[cur] !== -1) return;
      setAnswers((prev) => {
        const nu = [...prev];
        nu[cur] = choiceIdx;
        return nu;
      });
      const q = questions[cur];
      if (!q) return;
      if (choiceIdx !== q.answer) {
        setTimeout(() => toast.error("مش صح — بص على الشرح تحت", TOAST_POS), 350);
      }
    },
    [answers, cur, questions]
  );

  const nextQuestion = useCallback(() => {
    if (cur + 1 < total) {
      setCur(cur + 1);
    } else {
      setReviewOnly(false);
      setScreen("result");
    }
  }, [cur, total]);

  /* حفظ المفتاح = تحقق حقيقي الأول: بيجيب موديلات المفتاح من Google
   * ويختار أحسن موديل flash — ولو المفتاح غلط يعرض الخطأ الحقيقي زي ما راجع */
  const saveSettings = useCallback(async () => {
    if (!settings.geminiKey.trim()) {
      toast.error("حط المفتاح الأول — المفتاح مجاني من aistudio.google.com/apikey", TOAST_POS);
      return;
    }
    setCheckingKey(true);
    try {
      const check = await validateGeminiKey(settings.geminiKey);
      if (check.ok) {
        saveTutorSettings(settings);
        setDetectedModel(check.model);
        toast.success(`المفتاح شغال والموديل المتاح: ${check.model}`, TOAST_POS);
        setShowSettings(false);
      } else {
        /* النص الحقيقي من Google — زي ما راجع من السيرفر بالظبط */
        toast.error(check.error, TOAST_POS);
      }
    } finally {
      setCheckingKey(false);
    }
  }, [settings]);

  if (!open) return null;

  const q = questions[cur];
  const answered = q ? answers[cur] !== -1 : false;
  const pct = total ? Math.round((correctCount / total) * 100) : 0;
  const progress = total ? Math.round(((cur + (answered ? 1 : 0)) / total) * 100) : 0;
  const enc = encourage(pct);

  return (
    <div className="quiz-overlay" dir="rtl" role="dialog" aria-label="اختبر نفسك">
      <div className="quiz-card quiz-scroll">
        {/* زرار الإعدادات (الترس — المفتاح من هنا) + زرار القفل */}
        <div className="quiz-top-btns">
          <button
            type="button"
            className="quiz-gear"
            aria-label="إعدادات مفتاح Gemini API"
            title="إعدادات مفتاح Gemini API"
            onClick={() => setShowSettings((v) => !v)}
          >
            <Settings2 className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            className="quiz-close"
            aria-label="قفل الاختبار"
            onClick={onClose}
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* ===== لوحة إعدادات مفتاح Gemini ===== */}
        {showSettings && (
          <div className="quiz-settings">
            <h3 className="quiz-settings-title">
              <KeyRound className="h-4 w-4 text-violet-600" />
              <span>مفتاح Gemini API — الذكاء الاصطناعي بتاع الاختبار</span>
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
                    من موديلات مفتاحك وبيتأكد قبل كل امتحان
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
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>{checkingKey ? "بيتأكد من المفتاح..." : "حفظ المفتاح"}</span>
            </button>
            <p className="quiz-settings-note">
              لما تدوس حفظ، البرنامج بيطلب قائمة الموديلات المتاحة لمفتاحك من Google
              وبيختار أحسن موديل flash شغال — ولو حصل أي خطأ هيظهرلك نص الخطأ الحقيقي
              من Google نفسه. المفتاح بيتخزن على جهازك بس (localStorage) وبيشتغل مع
              المساعد الذكي كمان — مجاني من{" "}
              <a href={GEMINI_KEY_URL} target="_blank" rel="noopener noreferrer" dir="ltr">
                aistudio.google.com/apikey
              </a>
            </p>
          </div>
        )}

        {/* ===== شاشة الإعدادات ===== */}
        {screen === "setup" && (
          <div className="quiz-setup">
            <div className="quiz-hero">
              <span className="quiz-hero-icon">
                <GraduationCap className="h-7 w-7" />
              </span>
              <h2 className="quiz-title">اختبر نفسك</h2>
              <p className="quiz-sub">
                امتحان ذكي بالذكاء الاصطناعي من الملف المفتوح قدامك وبس — أسئلة امتحانات
                حقيقية بتختبر الفهم والاستنتاج والتعريفات، وكل سؤال بشرح بالبلدي، ومفيش
                حاجة من بره الملف خالص
              </p>
              {!settings.geminiKey.trim() && (
                <p className="quiz-nokey-hint">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>
                    لازم تحط مفتاح Gemini API الأول — دوس على الترس فوق واضفط المفتاح
                    المجاني
                  </span>
                </p>
              )}
            </div>

            <div className="quiz-group">
              <div className="quiz-group-label">
                <ListChecks className="h-4 w-4 text-violet-600" />
                <span>عدد الأسئلة</span>
              </div>
              <div className="quiz-count-row">
                {COUNTS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`quiz-count-btn${count === c ? " active" : ""}`}
                    onClick={() => setCount(c)}
                  >
                    <span className="quiz-count-num">{toAr(c)}</span>
                    <span className="quiz-count-word">{c === 10 ? "أسئلة" : "سؤال"}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="quiz-group">
              <div className="quiz-group-label">
                <Brain className="h-4 w-4 text-violet-600" />
                <span>مستوى الصعوبة</span>
              </div>
              <div className="quiz-diff-grid">
                {DIFFS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`quiz-diff-btn${difficulty === d.id ? " active" : ""}`}
                    onClick={() => setDifficulty(d.id)}
                  >
                    <span className="quiz-diff-label">{d.label}</span>
                    <span className="quiz-diff-desc">{d.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="quiz-start-btn"
              onClick={() => void startQuiz()}
            >
              <Target className="h-5 w-5" />
              <span>ابدأ الاختبار الآن</span>
            </button>
          </div>
        )}

        {/* ===== شاشة التحميل ===== */}
        {screen === "loading" && (
          <div className="quiz-loading">
            <span className="quiz-loader">
              <Loader2 className="h-8 w-8 animate-spin" />
            </span>
            <h3 className="quiz-loading-title">بيجهزلك الأسئلة من ملفك…</h3>
            <p className="quiz-loading-sub">
              الذكاء الاصطناعي بيقرا الكلام كله وبيألف أسئلة امتحانات حقيقية بفهم
              واستنتاج وشرح بالبلدي — ثواني وتيجي
            </p>
          </div>
        )}

        {/* ===== شاشة الامتحان ===== */}
        {screen === "exam" && q && (
          <div className="quiz-exam">
            {/* شريط التقدم */}
            <div className="quiz-progress-wrap">
              <div className="quiz-progress-info">
                <span className="quiz-progress-q">
                  سؤال {toAr(cur + 1)} من {toAr(total)}
                </span>
                <span className="quiz-progress-pct">{toAr(progress)}٪</span>
              </div>
              <div className="quiz-progress-bar">
                <div className="quiz-progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <div className="quiz-progress-score">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  صح لغاية دلوقتي: {toAr(questions.reduce((a, qq, i) => a + (answers[i] === qq.answer ? 1 : 0), 0))}
                </span>
              </div>
            </div>

            {/* كارت السؤال */}
            <div className="quiz-qcard" key={cur}>
              <div className="quiz-qhead">
                <span className={LEVEL_META[q.difficulty].badge}>
                  {LEVEL_META[q.difficulty].label}
                </span>
              </div>
              <h3 className="quiz-qtext">{q.q}</h3>
              <div className="quiz-choices">
                {q.choices.map((c, ci) => {
                  const isPicked = answers[cur] === ci;
                  const isCorrect = ci === q.answer;
                  const revealed = answered;
                  return (
                    <button
                      key={ci}
                      type="button"
                      disabled={answered}
                      className={`quiz-choice${
                        revealed && isCorrect
                          ? " correct"
                          : isPicked && !isCorrect
                            ? " wrong"
                            : ""
                      }`}
                      onClick={() => pickChoice(ci)}
                    >
                      <span className="quiz-choice-letter">
                        {["أ", "ب", "ج", "د"][ci]}
                      </span>
                      <span className="quiz-choice-text">{c}</span>
                      {revealed && isCorrect && (
                        <CheckCircle2 className="quiz-choice-mark text-emerald-600" />
                      )}
                      {isPicked && !isCorrect && (
                        <XCircle className="quiz-choice-mark text-rose-600" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* التصحيح الفوري + الشرح */}
              {answered && (
                <div
                  className={`quiz-explain${
                    answers[cur] === q.answer ? " ok" : " no"
                  }`}
                >
                  <div className="quiz-explain-head">
                    {answers[cur] === q.answer ? (
                      <>
                        <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600" />
                        <b>صح عليك! الإجابة دي مظبوطة حسب الملف</b>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-4.5 w-4.5 text-rose-600" />
                        <b>مش صح — الإجابة الصح اتنورت بالأخضر فوق</b>
                      </>
                    )}
                  </div>
                  <div className="quiz-explain-body">
                    <Lightbulb className="h-4 w-4 shrink-0 text-amber-500" />
                    <p>{q.explanation}</p>
                  </div>
                  <button
                    type="button"
                    className="quiz-next-btn"
                    onClick={nextQuestion}
                  >
                    <span>
                      {cur + 1 < total ? "السؤال التالي" : "شوف النتيجة"}
                    </span>
                    <ChevronLeft className="h-4.5 w-4.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ===== شاشة النتيجة ===== */}
        {screen === "result" && (
          <div className="quiz-result">
            <span className="quiz-trophy">
              <Trophy className="h-8 w-8" />
            </span>
            <h2 className="quiz-result-title">{enc.title}</h2>
            <p className="quiz-result-sub">{enc.sub}</p>

            <div className="quiz-score-row">
              <div className="quiz-score-circle">
                <span className="quiz-score-num">
                  {toAr(correctCount)} / {toAr(total)}
                </span>
                <span className="quiz-score-label">الدرجة النهائية</span>
              </div>
              <div className="quiz-pct-circle">
                <span className="quiz-pct-num">{toAr(pct)}٪</span>
                <span className="quiz-pct-label">النسبة المئوية</span>
              </div>
            </div>

            <div className="quiz-result-actions">
              {wrongList.length > 0 && (
                <button
                  type="button"
                  className="quiz-action-btn review"
                  onClick={() => {
                    setReviewOnly(true);
                    setScreen("review");
                  }}
                >
                  <Eye className="h-4.5 w-4.5" />
                  <span>مراجعة أخطائي فقط ({toAr(wrongList.length)})</span>
                </button>
              )}
              <button
                type="button"
                className="quiz-action-btn again"
                onClick={() => {
                  setScreen("setup");
                  setQuestions([]);
                  setAnswers([]);
                }}
              >
                <RotateCcw className="h-4.5 w-4.5" />
                <span>اختبار جديد بأسئلة مختلفة</span>
              </button>
            </div>
          </div>
        )}

        {/* ===== شاشة مراجعة الأخطاء ===== */}
        {screen === "review" && reviewOnly && (
          <div className="quiz-review">
            <div className="quiz-review-head">
              <h2 className="quiz-review-title">مراجعة أخطاءك ({toAr(wrongList.length)})</h2>
              <p className="quiz-review-sub">
                دي الأسئلة اللي غلطت فيها — ركز في الشرح بتاع كل واحد وذاكرهم تاني
              </p>
            </div>
            <div className="quiz-review-list">
              {wrongList.map(({ q: wq, i, picked }) => (
                <div className="quiz-review-card" key={i}>
                  <div className="quiz-review-qhead">
                    <span className={LEVEL_META[wq.difficulty].badge}>
                      {LEVEL_META[wq.difficulty].label}
                    </span>
                    <span className="quiz-review-num">سؤال {toAr(i + 1)}</span>
                  </div>
                  <p className="quiz-review-q">{wq.q}</p>
                  {picked !== undefined && picked >= 0 && picked !== wq.answer && (
                    <p className="quiz-review-picked">
                      <XCircle className="h-3.5 w-3.5 text-rose-600" />
                      <span>
                        إنت اخترت: <b>{wq.choices[picked]}</b>
                      </span>
                    </p>
                  )}
                  <p className="quiz-review-correct">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>
                      الإجابة الصح: <b>{wq.choices[wq.answer]}</b>
                    </span>
                  </p>
                  <div className="quiz-review-explain">
                    <Lightbulb className="h-4 w-4 shrink-0 text-amber-500" />
                    <p>{wq.explanation}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="quiz-result-actions">
              <button
                type="button"
                className="quiz-action-btn again"
                onClick={() => {
                  setReviewOnly(false);
                  setScreen("result");
                }}
              >
                <ChevronLeft className="h-4.5 w-4.5" />
                <span>ارجع لشاشة النتيجة</span>
              </button>
              <button
                type="button"
                className="quiz-action-btn review"
                onClick={() => {
                  setScreen("setup");
                  setQuestions([]);
                  setAnswers([]);
                }}
              >
                <RotateCcw className="h-4.5 w-4.5" />
                <span>اختبار جديد بأسئلة مختلفة</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
