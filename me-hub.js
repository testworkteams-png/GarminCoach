/* v225 — Sen ekranı (mockup'taki Sen): Cihazlarım (ana saat + Eşitle, ikinci saat, tansiyon aleti, tartı),
 * Gün/Hafta/Ay/Yıl rapor kutuları, ayarlarda arama ve sürüm satırı. Yeni veri çekmez: ribbon'daki saat adı ve
 * senkron zamanı, VitalArcCardio / GarminBodyScale kayıtları ve window.getMeDevicesData() okunur.
 * Arama dizini Ayarlar sekmesindeki başlıklardan çalışma anında kurulur (ayar eklenince kendiliğinden aranır).
 */
(function () {
  "use strict";

  const esc = (v) =>
    String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const txt = (id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains("hidden") ? (el.textContent || "").trim() : "";
  };
  const norm = (s) => String(s || "").toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[̀-ͯ]/g, "");

  function ago(ms) {
    const m = Math.round((Date.now() - Number(ms)) / 60000);
    if (!Number.isFinite(m) || m < 0) return "";
    if (m < 60) return m <= 1 ? "az önce" : `${m} dk önce`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} sa önce`;
    const d = Math.round(h / 24);
    return d === 1 ? "dün" : `${d} gün önce`;
  }

  const CHEV = '<span class="hh-chev"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></span>';

  function devices() {
    const out = [];
    const main = txt("mobile-watch-pill") || "Saat";
    const sync = txt("pill-sync-time");
    out.push({ name: main, role: `Ana saat${sync ? ` · ${sync}` : ""}`, page: "watch" });

    const D = window.getMeDevicesData?.() || {};
    let primary,secondary;
    try {
      primary = window.VitalArcHealthConnect?.getPreferredSource?.();
      secondary = window.VitalArcHealthConnect?.getSecondarySource?.();
    } catch (_) {}
    out[0].role = "Ana saat"+(sync ? " · Eşitleme "+sync : "");
    const mainN = norm(main);
    const seen = new Set();
    (D.watches || []).forEach((pkg) => {
      const lbl = D.label?.(pkg) || pkg;
      const n = norm(lbl);
      if (!lbl || seen.has(n)) return;
      const date = D.dates?.get(pkg);
      const last = date ? " · Son veri "+fmtDateDmy(date) : "";
      if (mainN.includes(n) || n.includes(mainN)) {
        if (last && !out[0].role.includes("Son veri")) out[0].role += last;
        return;
      }
      seen.add(n);
      out.push({ name: lbl, role: (pkg===primary?"Birincil kaynak":pkg===secondary?"İkinci kaynak":"Veri kaynağı")+last, page: "watch" });
    });

    const C = window.VitalArcCardio || {};
    const bpByBrand = new Map();
    (C.getBpLogs?.() || []).forEach((r) => {
      const dev = C.bpDevice?.(r);
      if (!dev || dev.key === "watch" || dev.key === "manual") return;
      const ms = Date.parse(String(r.measured_at || ""));
      if (!Number.isFinite(ms) || Date.now() - ms > 90 * 86400000) return;
      if (!bpByBrand.has(dev.brand) || bpByBrand.get(dev.brand) < ms) bpByBrand.set(dev.brand, ms);
    });
    bpByBrand.forEach((ms, brand) => out.push({ name: brand, role: `Tansiyon aleti · son ölçüm ${ago(ms)}`, page: "add-device" }));

    const body = (window.GarminBodyScale?.getRecords?.() || [])[0];
    if (body) {
      const ms = Date.parse(String(body.measured_at || ""));
      const how = body.source === "screenshot_ai" ? "görselden" : body.source === "manual" ? "elle" : body.source === "health_connect" ? "Health Connect" : "";
      out.push({ name: "Tartı", role: `Vücut ölçümü${how ? ` (${how})` : ""} · son ${Number.isFinite(ms) ? ago(ms) : "--"}`, page: "add-device" });
    }
    return out;
  }

  function renderDevices() {
    document.getElementById("st-devices").innerHTML = deviceRows(devices());
    if (!syncing) document.getElementById("st-sync-sub").textContent = txt("pill-sync-time");
  }

  function deviceRows(list) {
    return list
      .map(
        (d) => `<button type="button" class="hh-row me-dev-row" data-on-click="openMeSettings('${d.page}')">
          <span class="hh-row-main"><span class="hh-row-name">${esc(d.name)}</span><span class="hh-row-state">${esc(d.role)}</span></span>${CHEV}
        </button>`
      )
      .join("");
  }

  let syncing = false;
  // v227 — Eşitle cihaz türüne göre: Samsung/Fitbit (APK) → Health Connect okuması; Garmin → sessiz güncelleme
  // (veri + hava, gece de çalışır, YZ kotasına sayılmaz, sabah raporu yalnız henüz yazılmadıysa üretilir) ve APK'da
  // Health Connect'e bağlı tansiyon aleti / tartı varsa onların ölçümleri; webdeki Samsung/Fitbit kullanıcısı için
  // saat verisi alınamayacağı söylenir, hava ve özet yine yenilenir.
  async function syncAll() {
    const HC = window.VitalArcHC;
    const native = Boolean(HC?.isNativeAvailable?.());
    if (HC?.isHealthConnectUser?.()) {
      if (native) return HC.syncNow?.({ days: 14, silent: false });
      await window.triggerEngine?.("dokumaniSessizGuncelle", { force: true });
      window.showToast?.("Saat verilerin telefondaki VitalArc uygulamasından eşitlenir · Hava ve özet güncellendi");
      return;
    }
    await window.triggerEngine?.("dokumaniSessizGuncelle", { force: true });
    if (native && HC?.hasAccessory?.()) await HC.syncNow?.({ days: 14, silent: false });
  }

  function renderReportSubs() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const dow = (now.getDay() + 6) % 7;
    const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    const set = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    const sameMonth = mon.getMonth() === sun.getMonth();
    set("me-rep-weekly", sameMonth ? `${mon.getDate()}–${sun.getDate()}.${pad(sun.getMonth() + 1)}` : `${mon.getDate()}.${pad(mon.getMonth() + 1)}–${sun.getDate()}.${pad(sun.getMonth() + 1)}`);
    set("me-rep-monthly", now.toLocaleDateString("tr-TR", { month: "long" }));
    set("me-rep-yearly", String(now.getFullYear()));
  }

  // v538 — Ayar satırlarının sağındaki güncel değerler; ekrandaki alanlardan okunur, yeni kayıt veya istek yok.
  function renderValues() {
    const on = (id) => document.getElementById(id).checked;
    const val = (id) => document.getElementById(id).value;
    const pref = (key) => document.querySelector(`[data-notif-pref="${key}"]`).checked;
    const onOff = (v) => (v ? "Açık" : "Kapalı");
    const reports = [pref("workout"), pref("reports")].filter(Boolean).length;
    const active = [on("toggle-bp-reminder"), on("fr-water-on"), on("fr-move"), on("toggle-weigh-reminder"), on("toggle-daily-notif"),
      ...["health", "new_reading", "challenge", "workout", "reports"].map(pref)].filter(Boolean).length;
    const days = document.querySelector("#inp-weigh-interval option:checked")?.value;
    const plan = window.VitalArcPlan;
    const values = {
      connections: txt("pill-sync-time"),
      notifications: active + " açık",
      look: { auto: "Otomatik", dark: "Koyu", light: "Açık" }[GarminThemeEngine.getAppearance()],
      location: val("inp-city").trim() || "Otomatik",
      account: plan.tierLabel(plan.getTier()),
      plan: plan.tierLabel(plan.getTier()),
      "rem-bp": on("toggle-bp-reminder") ? val("inp-bp-rem-m") + " · " + val("inp-bp-rem-e") : "Kapalı",
      "rem-water": onOff(on("fr-water-on")),
      "rem-move": on("fr-move") ? val("fr-clock") : "Kapalı",
      "rem-scale": !on("toggle-weigh-reminder") ? "Kapalı" : val("fr-scale") === "auto" ? days + " günde bir" : "Açık",
      "health-alerts": onOff(pref("health")),
      morning: on("toggle-daily-notif") ? val("inp-notif-time") : "Kapalı",
      reports: reports === 1 ? "1 açık" : onOff(reports),
      "ai-key": txt("ai-provider-status-badge"),
      "sync-log": txt("st-logs-count"),
      version: document.querySelector("#me-version .me-version-update") ? "Güncelleme var" : window.__VITALARC_SW_VERSION || "",
    };
    document.querySelectorAll("[data-st-val]").forEach((el) => { el.textContent = values[el.dataset.stVal] || ""; });
  }

  // ---- Ayarlarda ara ----
  let index = null;
  const needs = {
    "Manzara seçimi": "ufuk horizon tasarim",
    "Tema": "temayi degistir aydinlik karanlik acik koyu otomatik",
    "Ana sayfamı düzenle": "kartlari duzenle sirala gizle kisayollar hazir duzen",
    "Saatim": "saat bagla degistir marka model",
    "Android Health Connect": "esitleme izinler samsung fitbit",
    "Üst şerit efektleri": "animasyon hareket yagmur sade baslik",
    "Konum ve hava": "gps sehir adres",
    "Daha az kesinti": "sessiz saatler rahatsiz etme",
    "Hatırlatıcılar": "hatirlat bildirim alarm",
    "Ölçüm cihazlarım": "tarti tansiyon omron",
  };
  function buildIndex() {
    const list = [];
    const seen = new Set();
    const pages = window.getSettingsPages();
    const off = "[hidden], .pro-only, .hidden:not(.st-sub-panel):not(.tab-panel)";
    for (const [sub, page] of Object.entries(pages)) {
      if (![...document.querySelectorAll(`#tab-settings [data-st-page~="${sub}"]`)].some((el) => !el.closest(off))) continue;
      seen.add(sub + "|" + page.title);
      list.push({ title: page.title, sub, groupTitle: "", el: document.getElementById("st-page-back"), n: norm(page.title) });
    }
    document.querySelectorAll("#tab-settings .st-sub-panel").forEach((panel) => {
      // v234 — form alanı etiketleri de aranır (ör. "şifre", "boy", "doğum tarihi").
      panel.querySelectorAll(".st-group-title, .st-toggle-title, .st-disclosure-title, h3, .field > label, .quick-action-body > strong").forEach((el) => {
        const title = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (el.closest(off) || el.closest('[data-on-click^="openMeSettings("]')) return;
        const sub = el.closest("[data-st-page]").dataset.stPage.split(" ")[0];
        const key = `${sub}|${title}`;
        if (!title || title.length > 80 || seen.has(key)) return;
        seen.add(key);
        const group = el.closest(".st-group, section, .card")?.querySelector(".st-group-title, h3");
        const groupTitle = group && group !== el ? (group.textContent || "").trim() : "";
        list.push({ title, sub, groupTitle, el, n: norm(`${title} ${groupTitle}`) });
      });
    });
    return list;
  }

  const pagePath = (sub) => {
    const pages = window.getSettingsPages();
    return (pages[sub].parent ? pages[pages[sub].parent].title + " › " : "") + pages[sub].title;
  };

  function renderSearch(q) {
    const box = document.getElementById("me-search-results");
    if (!box) return;
    const query = norm(q).trim();
    if (!query) {
      box.classList.add("hidden");
      return;
    }
    index = buildIndex();
    const words = query.replace(/ı/g, "i").split(/\s+/);
    const hits = index.filter((x) => {
      const terms = x.n.replace(/ı/g, "i") + " " + (needs[x.title] || "");
      return words.every((word) => terms.includes(word));
    });
    box.classList.remove("hidden");
    const limit = Math.min(12, hits.length);
    const count = hits.length > limit ? hits.length + " sonuç · ilk " + limit : hits.length + " sonuç";
    box.innerHTML = `<p class="me-hit-count">${count}</p>` + (hits.length
      ? hits.slice(0, limit)
          .map(
            (x, i) => `<button type="button" class="hh-row" data-me-hit="${index.indexOf(x)}">
              <span class="hh-row-main"><span class="hh-row-name">${esc(x.title)}</span>
              <span class="hh-row-state">${esc(pagePath(x.sub))}${x.groupTitle && x.groupTitle !== x.title ? ` › ${esc(x.groupTitle)}` : ""}</span></span>${CHEV}
            </button>`
          )
          .join("")
      : `<div class="me-search-empty">“${esc(q)}” için ayar bulunamadı. Tema, saat veya bildirim yazmayı dene.</div>`);
    if (document.getElementById("tab-me").classList.contains("active")) {
      document.getElementById("me-settings-search").scrollIntoView({ block: "start" });
    }
  }

  function openHit(i) {
    const hit = index?.[i];
    if (!hit) return;
    window.openMeSettings?.(hit.sub);
    back.hidden = false;
    setTimeout(() => {
      if (!document.getElementById("tab-settings").classList.contains("active")) return;
      const det = hit.el.closest("details");
      if (det) det.open = true;
      hit.el.scrollIntoView({ behavior: "smooth", block: "center" });
      hit.el.classList.add("me-hit-flash");
      setTimeout(() => hit.el.classList.remove("me-hit-flash"), 1600);
    }, 260);
  }

  const back = document.getElementById("fresh-search-back");
  back.addEventListener("click", () => {
    window.openProfileTab("me");
    const input = document.getElementById("me-settings-search");
    renderSearch(input.value);
    input.focus({ preventScroll: true });
  });
  const hub = document.getElementById("tab-me");
  const up = document.getElementById("me-back");
  function showPage(key) {
    hub.classList.toggle("me-inside", !!key);
    hub.querySelectorAll("[data-me-pane]").forEach(el => el.classList.toggle("me-current", el.dataset.mePane === key));
    if (key === "feedback") fbText.focus();
    else if (key) up.focus();
  }
  function goBack() {
    const current = hub.querySelector(".me-current");
    if (!current) return false;
    showPage(null);
    hub.querySelector('[data-me-page="' + current.dataset.mePane + '"]').focus();
    return true;
  }
  up.addEventListener("click", goBack);
  hub.querySelectorAll("[data-me-page]").forEach(btn => btn.addEventListener("click", () => showPage(btn.dataset.mePage)));

  function render() {
    if (document.getElementById("tab-me").classList.contains("active")) back.hidden = true;
    if (window.VitalArcFresh?.active()) {
      const plan = window.VitalArcPlan;
      const z = plan.getZodiacBadgeState();
      const medal = document.getElementById("fresh-medal");
      medal.hidden = !z;
      medal.innerHTML = z ? window.GarminProfile.zodiacMedallionSvg(z.sign, z.metal) : "";
      document.getElementById("fresh-member").textContent = plan.tierLabel(plan.getTier()) + " · Profil ve hedefler ›";
    }
    renderDevices();
    renderReportSubs();
    window.VitalArcUpdater?.renderVersionTags?.(); // v375 — sürüm satırı (güncelleme düğmesi) app-updater.js'te
    renderValues();
  }

  document.addEventListener("click", (ev) => {
    const t = ev.target;
    if (!t?.closest?.("#tab-me, #st-sync-now")) return;
    const rep = t.closest("[data-me-report]");
    if (rep) {
      window.switchCeoMode?.(rep.getAttribute("data-me-report"));
      window.openProfileTab?.("weekly");
      return;
    }
    const syncBtn = t.closest("[data-me-sync]");
    if (syncBtn) {
      if (syncBtn.disabled) return;
      // v227 — Eşitleme sürerken düğme kilitlenir; bitince satır yeni senkron zamanıyla yenilenir.
      syncBtn.disabled = syncing = true;
      document.getElementById("st-sync-sub").textContent = "Eşitleniyor…";
      Promise.resolve(syncAll())
        .catch(() => {})
        .finally(() => {
          syncBtn.disabled = syncing = false;
          render();
        });
      return;
    }
    if (t.closest("#fresh-needs button")) {
      const input = document.getElementById("me-settings-search");
      input.value = t.textContent;
      renderSearch(input.value);
      input.blur();
      return;
    }
    const hit = t.closest("[data-me-hit]");
    if (hit) openHit(Number(hit.getAttribute("data-me-hit")));
  });

  // v381 — Geri bildirim: kısa onay yalnız satırın alt yazısında; sınıflama sunucuda ve kullanıcıya gösterilmez.
  const fbText = document.getElementById("me-fb-text");
  const fbSend = document.getElementById("me-fb-send");
  const fbStatus = document.getElementById("me-fb-status");
  const FB_IDLE = fbStatus.textContent;
  let fbBusy = false;
  function fbSync() {
    const n = fbText.value.trim().length;
    document.getElementById("me-fb-count").textContent = fbText.value.length + "/1000";
    fbSend.disabled = fbBusy || n < 3;
  }
  fbText.addEventListener("input", () => {
    if (!fbBusy) fbStatus.textContent = FB_IDLE;
    fbSync();
  });
  fbSend.addEventListener("click", async () => {
    if (fbSend.disabled) return;
    fbBusy = true;
    fbSync();
    fbStatus.textContent = "Gönderiliyor…";
    let msg;
    try {
      const res = await apiCall({ action: "submitAppFeedback", text: fbText.value, app_version: window.__VITALARC_SW_VERSION || null });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Gönderilemedi.");
      fbText.value = "";
      msg = "Teşekkürler, ekibe iletildi";
    } catch (err) {
      msg = err instanceof TypeError || !err?.message ? "Gönderilemedi. Bağlantını kontrol edip yeniden dene." : err.message;
    }
    fbBusy = false;
    fbSync();
    fbStatus.textContent = msg;
  });

  // Dokunuş arama kutusunun odağını bozmasın; yoksa kısayollar tıklama gelmeden gizlenir.
  document.getElementById("fresh-needs").addEventListener("mousedown", (ev) => ev.preventDefault());

  document.addEventListener("input", (ev) => {
    if (ev.target?.id === "me-settings-search") renderSearch(ev.target.value);
  });

  window.VitalArcMeHub = { render, back: goBack, reset: () => showPage(null) };
})();
