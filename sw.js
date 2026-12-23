const CACHE_NAME = "vitalarc-shell-v543";
const IS_BETA_SCOPE = String(self.registration?.scope || "").includes("/beta/");
const ACTIVE_CACHE = IS_BETA_SCOPE ? CACHE_NAME.replace("vitalarc-shell-", "vitalarc-beta-") : CACHE_NAME;
const CDN_CACHE_NAME = "garmincoach-cdn-v1";
const SHARE_CACHE_NAME = "garmincoach-share-temp-v1";
const SHARE_IMAGE_KEY = "./__shared-scale-image";
const SHARE_PDF_KEY = "./__shared-lab-pdf";
const SHARE_MAX_BYTES = 10 * 1024 * 1024;
const SHARE_TTL_MS = 10 * 60 * 1000;
const ALLOWED_SHARE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/pdf",
]);
const CDN_HOSTS = new Set([
  "fonts.googleapis.com",
  "fonts.gstatic.com",
]);
const SHELL_ASSETS = [
  "./index.html",
  "./styles.css",
  "./fresh.css",
  "./ufuk.css",
  "./glass-scene.js",
  "./ufuk.js",
  "./fresh.js",
  "./fresh-health.js",
  "./fresh-reminders.js",
  "./confirm-sheet.js",
  "./skeleton.js",
  "./fresh-sport.js",
  "./vendor/supabase.min.js",
  "./vendor/chart.umd.min.js",
  "./vendor/leaflet.min.js",
  "./vendor/leaflet.min.css",
  "./vendor/ufuk-day.webp",
  "./vendor/ufuk-cloudy.webp",
  "./vendor/ufuk-rain.webp",
  "./vendor/ufuk-snow.webp",
  "./vendor/ufuk-dawn.webp",
  "./vendor/ufuk-evening.webp",
  "./vendor/ufuk-night.webp",
  "./inline-handlers.js",
  "./boot-splash.js",
  "./theme-engine.js",
  "./profile-device.js",
  "./health-connect.js",
  "./menstrual-cycle.js",
  "./admin-panel.js",
  "./entitlements.js",
  "./zodiac-card.js",
  "./bg-location.js",
  "./password-reset.js",
  "./app-updater.js",
  "./onboarding.js",
  "./ai-insights.js",
  "./body-scale.js",
  "./health-meds.js",
  "./lab-reports.js",
  "./cardio-bp-ecg.js",
  "./bp-doctor-report.js",
  "./reminders.js",
  "./account-delete.js",
  "./hc-diagnostics.js",
  "./accessory-devices.js",
  "./home-layout.js",
  "./daily-finding.js",
  "./home-widgets.js",
  "./health-hub.js",
  "./bp-screen.js",
  "./me-hub.js",
  "./profile-pickers.js",
  "./today-steps.js",
  "./challenge.js",
  "./watch-compare.js",
  "./ai-provider-settings.js",
  "./app.js",
  "./manifest.json",
  "./icon.svg",
];

async function purgeExpiredShareEntries() {
  try {
    const cache = await caches.open(SHARE_CACHE_NAME);
    const keys = await cache.keys();
    const now = Date.now();
    await Promise.all(
      keys.map(async (req) => {
        const resp = await cache.match(req);
        const ts = Number(resp?.headers?.get("X-Cached-At") || 0);
        if (!ts || now - ts > SHARE_TTL_MS) {
          await cache.delete(req);
        }
      })
    );
  } catch (_) {}
}

// v160 — Yeni sürüm hemen devreye girer: kurulumda 25 dosyayı indirmeyi beklemeden skipWaiting.
// Kabuk dosyaları etkinleşmeden sonra arka planda önbelleğe alınır (waitUntil yok: fetch olayları
// "activating" durumunda bekletildiği için yeniden yüklenen sayfayı yavaşlatmasın). Sayfanın kendisi
// de ağdan gelen her kabuk dosyasını fetch işleyicisinde zaten önbelleğe yazar.
function precacheShell() {
  return caches.open(ACTIVE_CACHE).then((cache) =>
    Promise.all(
      SHELL_ASSETS.map(async (asset) => {
        try {
          if (await cache.match(asset)) return;
          const res = await fetch(new Request(asset, { cache: "no-cache" }));
          if (res.ok) await cache.put(asset, res.clone());
        } catch (_) {}
      })
    )
  );
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(ACTIVE_CACHE));
});

self.addEventListener("activate", (event) => {
  const keep = new Set([ACTIVE_CACHE, SHARE_CACHE_NAME, CDN_CACHE_NAME]);
  const otherPrefix = IS_BETA_SCOPE ? "vitalarc-shell-" : "vitalarc-beta-";
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !keep.has(k) && !k.startsWith(otherPrefix))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => purgeExpiredShareEntries())
      .then(() => self.clients.claim())
      .then(() => {
        precacheShell().catch(() => {});
      })
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (!IS_BETA_SCOPE && url.origin === self.location.origin && (url.pathname === "/beta" || url.pathname.startsWith("/beta/"))) {
    return;
  }
  if (
    event.request.method === "POST" &&
    url.origin === self.location.origin &&
    url.pathname.endsWith("/share-scale")
  ) {
    event.respondWith(
      (async () => {
        let isPdf = false;
        try {
          await purgeExpiredShareEntries();
          const formData = await event.request.formData();
          const file = formData.get("scale_image");
          if (file && typeof file.arrayBuffer === "function") {
            const mime = String(file.type || "").toLowerCase();
            isPdf = mime === "application/pdf" || /\.pdf$/i.test(file.name || "");
            const mimeAllowed = ALLOWED_SHARE_MIMES.has(mime) || isPdf;
            if (mimeAllowed && Number(file.size || 0) > 0 && Number(file.size || 0) <= SHARE_MAX_BYTES) {
              const cache = await caches.open(SHARE_CACHE_NAME);
              await cache.put(
                isPdf ? SHARE_PDF_KEY : SHARE_IMAGE_KEY,
                new Response(file, {
                  headers: {
                    "Content-Type": mime || (isPdf ? "application/pdf" : "image/jpeg"),
                    "X-Cached-At": String(Date.now()),
                  },
                })
              );
            }
          }
        } catch (_) {}
        return Response.redirect(isPdf ? "./index.html?shared_lab=1" : "./index.html?shared_scale=1", 303);
      })()
    );
    return;
  }

  if (event.request.method !== "GET") return;

  if (CDN_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.open(CDN_CACHE_NAME).then((cache) =>
        cache.match(event.request).then((cached) => {
          if (cached) return cached;
          return fetch(event.request).then((res) => {
            if (res && res.ok) {
              cache.put(event.request, res.clone()).catch(() => {});
            }
            return res;
          });
        })
      )
    );
    return;
  }

  if (url.origin === self.location.origin) {
    if (event.request.mode === "navigate") {
      event.respondWith(
        (async () => {
          const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
          const timer = ac ? setTimeout(() => ac.abort(), 2000) : null;
          try {
            // Sayfa her açılışta sunucuya sorulur; yoksa tarayıcı yayından sonra 10 dakikaya kadar eski sayfayı verir.
            // Chrome, gezinme isteğinin kendisine verilen cache ayarını uygulamadığı için adresle istenir.
            const res = await fetch(url.href, { cache: "no-cache", redirect: "manual", ...(ac && { signal: ac.signal }) });
            if (timer) clearTimeout(timer);
            if (res && res.ok && url.search === "") {
              const copy = res.clone();
              event.waitUntil(caches.open(ACTIVE_CACHE).then((c) => c.put(event.request, copy)).catch(() => {}));
            }
            return res;
          } catch (_) {
            if (timer) clearTimeout(timer);
            const cache = await caches.open(ACTIVE_CACHE);
            const cached = (await cache.match(event.request)) || (await cache.match("./index.html"));
            return cached || new Response("Çevrimdışı", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
          }
        })()
      );
      return;
    }

    event.respondWith(
      caches.open(ACTIVE_CACHE).then((cache) =>
        cache.match(event.request).then((cached) => {
          const netFetch = fetch(event.request, { cache: "no-cache" })
            .then((res) => {
              if (res && res.ok && url.search === "") {
                cache.put(event.request, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() => cached || new Response("Çevrimdışı", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }));
          if (cached) {
            event.waitUntil(netFetch.catch(() => {}));
            return cached;
          }
          return netFetch;
        })
      )
    );
  }
});
