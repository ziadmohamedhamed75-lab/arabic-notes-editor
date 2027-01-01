/* ============ اختيار الصوت العربي للمشغل الصوتي — إصلاح «الصوت بيتكلم إنجليزي» ============
 * المشكلة: كروم بيحمّل قايمة الأصوات متأخر (lazy) — أول مرة بننادي getVoices()
 * بترجع فاضية، فمفيش صوت عربي بيتحدد والمتصفح بينطق العربي بالصوت الإنجليزي
 * الافتراضي (كلام مش مفهوم خالص).
 *
 * الحل:
 *  1) تسخين القايمة أول ما البرنامج يفتح: getVoices() + voiceschanged listener
 *  2) اختيار أحسن صوت عربي بنظام تقييم: مصري الأول ← سعودي ← أي عربي،
 *     وبنفضّل أصوات Google وMicrosoft لأن نطقها أنضف
 *  3) لو القايمة لسه فاضية وقت التشغيل بنستنى قليلًا ونعيد المحاولة
 *  4) لو الجهاز مفيهوش صوت عربي أصلاً بننبّه المستخدم برسالة ودودة مرة واحدة */

let voicesReady = false;
let warnedNoArabic = false;

/** تسخين قايمة الأصوات — نندها أول ما البرنامج يفتح */
export function warmVoices(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  const mark = () => {
    voicesReady = synth.getVoices().length > 0;
  };
  mark();
  try {
    synth.addEventListener?.("voiceschanged", mark, { once: true });
    // حماية للمتصفحات القديمة
    synth.onvoiceschanged = mark;
  } catch {
    /* ignore */
  }
}

/** نقيم كل صوت وأحسنهم — بيرجع null لو مفيش عربي خالص في الجهاز */
export function pickArabicVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = 0;
  for (const v of voices) {
    let s = 0;
    if (/^ar([-_\s]|$)/i.test(v.lang) || /^ar$/i.test(v.lang)) {
      s = 2;
      if (/^ar[-_]?EG/i.test(v.lang)) s += 6; // مصري — الأولوية القصوى
      else if (/^ar[-_]?SA/i.test(v.lang)) s += 5;
      else if (/^ar[-_]?(EG|SA|LB|JO|SY|AE|KW|QA|BH|YE|EG)/i.test(v.lang)) s += 4;
      if (/arabic|عربي/i.test(v.name)) s += 3;
      if (/google/i.test(v.name)) s += 3; // أصوات Google نطقها أنضف للعربي
      if (/microsoft|natural/i.test(v.name)) s += 2;
      if (!v.localService) s += 1; // أصوات النت غالبًا أجود
    }
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best;
}

/** لو قايمة الأصوات محمّلة ومفيش صوت عربي — بننبّه مرة واحدة بس */
export function maybeWarnNoArabicVoice(warn: (msg: string) => void): void {
  if (warnedNoArabic || typeof window === "undefined" || !("speechSynthesis" in window))
    return;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return; // لسه محملتش — نستنى المرة الجاية
  warnedNoArabic = true;
  if (!pickArabicVoice()) {
    warn(
      "جهازك مفيهوش صوت عربي مثبت — النطق مش هيطلع مظبوط. نزّل صوت عربي من إعدادات الجهاز (Text-to-Speech) وبعدين جرب تاني"
    );
  }
}

/** انتظار قايمة الأصوات — بيرجع true لو جهزت خلال المهلة */
export function waitForVoices(ms = 900): Promise<boolean> {
  if (typeof window === "undefined" || !("speechSynthesis" in window))
    return Promise.resolve(false);
  const synth = window.speechSynthesis;
  if (synth.getVoices().length) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      try {
        synth.removeEventListener?.("voiceschanged", onCh);
      } catch {
        /* ignore */
      }
      resolve(ok && synth.getVoices().length > 0);
    };
    const onCh = () => finish(true);
    try {
      synth.addEventListener?.("voiceschanged", onCh, { once: true });
    } catch {
      /* ignore */
    }
    window.setTimeout(() => finish(false), ms);
  });
}

export function voicesWarmed(): boolean {
  return voicesReady;
}
