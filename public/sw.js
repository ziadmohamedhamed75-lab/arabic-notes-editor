/* Notes Service Worker — النسخة الرابعة «سرعة الصاروخ»
 * ❌ ليه كان بيقعد «ياما» على التلفون؟
 *    النسخة اللي فاتت كانت جاية كل ملفات الكود من النت *كل مرة*
 *    (network-first للـchunks برضه) — يعني كل مرة تفتح البرنامج على
 *    موبايل بشبكة ضعيفة بيعدّي ثواني طويلة قبل ما أي حاجة تشتغل.
 * ✅ الاستراتيجية الجديدة المضمونة:
 *    — ملفات الكود المبصمة (/_next/static/…hash…): أسماؤها فيها بصمة
 *      المحتوى ومش بتتغير أبدًا → cache-first فوري (زي الكاش
 *      الثابت للمتصفح نفسه) — مفيش أي احتمال نسخة مخلوطة لأن الرابط
 *      نفسه لو اتغير معناها نسخة جديدة بيتجاب من الشبكة أول مرة.
 *    — الصفحة نفسها: الشبكة الأول مع مهلة 2.5 ثانية — لو الشبكة
 *      بطيئة بنرجّع النسخة المخزنة فورًا والنت بيكمل تحميل ويتخزن في
 *      الخلفية → البرنامج يفتح على طول حتى على شبكة نايمة.
 *    — الأيقونات: cache-first زي الأول.
 *    + أول زيارة ناجحة بتخزن شل البرنامج "/" عشان يشتغل من غير نت
 *      خالص (المستندات في IndexedDB بتتحفظ أصلاً).
 *    + لما نسخة جديدة تتركب بتتشال الكاشات القديمة والصفحة بتتحدّث. */
const CACHE = "notes-v5";
const ICONS = ["/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ICONS).catch(() => {}))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

/* ملفات الكود المبصمة — الثابتة اللي عمرها ما بتتغير: cache-first فوري */
function cacheFirstStatic(req) {
  return (async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.status === 200 && res.type === "basic") {
        cache.put(req, res.clone());
      }
      return res;
    } catch {
      return new Response("", { status: 504, statusText: "offline" });
    }
  })();
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* الأيقونات: ثابتة → cache-first سريع */
  if (ICONS.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          })
      )
    );
    return;
  }

  /* ملفات الكود المبصمة: cache-first — دي اللي كانت بتخلي الفتح
   * «ياما» لأنها كانت بتنزل من النت كل مرة رغم إنها مخزنة */
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirstStatic(req));
    return;
  }

  /* فتح البرنامج نفسه (التنقل): الشبكة الأول بمهلة 2.5 ثانية —
   * لو الشبكة بطيئة بنطلع النسخة المخزنة على طول والنت بيكمل في الخلفية */
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const cached =
          (await cache.match(req, { ignoreSearch: true })) ||
          (await cache.match("/"));
        try {
          const res = await Promise.race([
            fetch(req),
            new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
          ]);
          if (res && res.status === 200 && res.type === "basic") {
            cache.put("/", res.clone());
            return res;
          }
          if (res) return res;
          /* المهلة خلصت والشبكة نايمة — النسخة المخزنة فورًا والنت
           * بيكمل تحميله في الخلفية وبنحدّث الكاش بيه */
          fetch(req)
            .then((late) => {
              if (late && late.status === 200 && late.type === "basic") {
                cache.put("/", late.clone());
              }
            })
            .catch(() => {});
          if (cached) return cached;
          return await fetch(req);
        } catch {
          if (cached) return cached;
          return new Response("", { status: 504, statusText: "offline" });
        }
      })()
    );
    return;
  }

  /* الباقي (طلبات API وغيرها): الشبكة الأول — والكاش احتياطي للميم أوفلاين */
  event.respondWith(
    fetch(req)
      .then((res) => res)
      .catch(async () => {
        const cache = await caches.open(CACHE);
        const hit =
          (await cache.match(req)) ||
          (await cache.match(req, { ignoreSearch: true }));
        if (hit) return hit;
        if (req.mode === "navigate") {
          const shell = await cache.match("/");
          if (shell) return shell;
        }
        return new Response("", { status: 504, statusText: "offline" });
      })
  );
});
