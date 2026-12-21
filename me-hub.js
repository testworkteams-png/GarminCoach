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
    out.push({ name: main, role: `Ana saat${sync ? ` · ${sync}` : ""}`, sync: true });

    const D = window.getMeDevicesData?.() || {};
    const fresh = window.VitalArcFresh?.active();
    let primary,secondary;
    if (fresh) {
      try {
        primary = window.VitalArcHealthConnect?.getPreferredSource?.();
        secondary = window.VitalArcHealthConnect?.getSecondarySource?.();
      } catch (_) {}
      out[0].role = "Ana saat"+(sync ? " · Eşitleme "+sync : "");
    }
    const mainN = norm(main);
    const seen = new Set();
    (D.watches || []).forEach((pkg) => {
      const lbl = D.label?.(pkg) || pkg;
      const n = norm(lbl);
      if (!lbl || seen.has(n)) return;
      const date = D.dates?.get(pkg);
      const last = date ? " · Son veri "+fmtDateDmy(date) : "";
      if (mainN.includes(n) || n.includes(mainN)) {
        if (fresh && last && !out[0].role.includes("Son veri")) out[0].role += last;
        return;
      }
      seen.add(n);
      out.push({ name: lbl, role: fresh ? (pkg===primary?"Birincil kaynak":pkg===secondary?"İkinci kaynak":"Veri kaynağı")+last : "Bugünkü veriye katkı verdi" });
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
    bpByBrand.forEach((ms, brand) => out.push({ name: brand, role: `Tansiyon aleti · son ölçüm ${ago(ms)}` }));

    const body = (window.GarminBodyScale?.getRecords?.() || [])[0];
    if (body) {
      const ms = Date.parse(String(body.measured_at || ""));
      const how = body.source === "screenshot_ai" ? "görselden" : body.source === "manual" ? "elle" : body.source === "health_connect" ? "Health Connect" : "";
      out.push({ name: "Tartı", role: `Vücut ölçümü${how ? ` (${how})` : ""} · son ${Number.isFinite(ms) ? ago(ms) : "--"}` });
    }
    return out;
  }

  // v234 — Aynı liste Ayarlar › Cihazlar ve bağlantılar ekranında da (#st-devices) gösterilir.
  function renderDevices() {
    const list = devices();
    ["me-devices", "st-devices"].forEach((id) => {
      const host = document.getElementById(id);
      if (host) host.innerHTML = deviceRows(list);
    });
  }

  function deviceRows(list) {
    return list
      .map(
        (d) => `<div class="hh-row me-dev-row">
          <span class="hh-row-main"><span class="hh-row-name">${esc(d.name)}</span><span class="hh-row-state">${esc(d.role)}</span></span>
          ${d.sync ? `<button type="button" class="btn btn-sm me-sync-btn" data-me-sync="1">Eşitle</button>` : ""}
        </div>`
      )
      .join("");
  }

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

  // ---- Ayarlarda ara ----
  let index = null;
  const needs = {
    "Tasarım": "temayi degistir fresh ufuk",
    "Manzara seçimi": "ufuk horizon tasarim",
    "Tema": "temayi degistir aydinlik karanlik acik koyu otomatik",
    "Ana sayfamı düzenle": "kartlari duzenle sirala gizle kisayollar hazir duzen",
    "Saatim": "saat bagla degistir marka model",
    "Android Health Connect": "esitleme izinler samsung fitbit",
    "Üst şerit efektleri": "animasyon hareket yagmur sade baslik",
    "Konum ve hava": "gps sehir adres",
    "Hatırlatıcılar": "hatirlat bildirim alarm",
    "Ölçüm cihazlarım": "tarti tansiyon omron",
  };
  function buildIndex() {
    const list = [];
    const seen = new Set();
    document.querySelectorAll('#tab-settings [id^="st-panel-"]').forEach((panel) => {
      const sub = panel.id.replace("st-panel-", "");
      // v234 — form alanı etiketleri de aranır (ör. "şifre", "boy", "doğum tarihi").
      panel.querySelectorAll(".st-group-title, .st-toggle-title, .st-disclosure-title, h3, .field > label, .quick-action-body > strong").forEach((el) => {
        const title = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (el.closest("#fresh-picker[hidden]")) return;
        if (window.VitalArcFresh?.active() && el.closest("[hidden], .hidden:not(.st-sub-panel):not(.tab-panel)")) return;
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

  const SUB_TR = { general: "Profil", connections: "Cihazlar", notifications: "Bildirimler", account: "Hesap" };

  function renderSearch(q) {
    const box = document.getElementById("me-search-results");
    const listEl = document.getElementById("me-settings-list");
    if (!box || !listEl) return;
    const query = norm(q).trim();
    if (!query) {
      box.classList.add("hidden");
      listEl.classList.remove("hidden");
      return;
    }
    index = buildIndex();
    const fresh = window.VitalArcFresh?.active();
    const words = query.replace(/ı/g, "i").split(/\s+/);
    const hits = index.filter((x) => {
      if (!fresh) return x.n.includes(query);
      const terms = x.n.replace(/ı/g, "i") + " " + (needs[x.title] || "");
      return words.every((word) => terms.includes(word));
    });
    listEl.classList.add("hidden");
    box.classList.remove("hidden");
    const limit = Math.min(12, hits.length);
    const count = hits.length > limit ? hits.length + " sonuç · ilk " + limit : hits.length + " sonuç";
    box.innerHTML = (fresh ? `<p class="me-hit-count">${count}</p>` : "") + (hits.length
      ? hits.slice(0, limit)
          .map(
            (x, i) => `<button type="button" class="hh-row" data-me-hit="${index.indexOf(x)}">
              <span class="hh-row-main"><span class="hh-row-name">${esc(x.title)}</span>
              <span class="hh-row-state">Ayarlar › ${esc(SUB_TR[x.sub] || x.sub)}${x.groupTitle && x.groupTitle !== x.title ? ` › ${esc(x.groupTitle)}` : ""}</span></span>${CHEV}
            </button>`
          )
          .join("")
      : `<div class="me-search-empty">“${esc(q)}” için ayar bulunamadı.${fresh ? " Tema, saat veya bildirim yazmayı dene." : ""}</div>`);
    if (fresh && document.getElementById("tab-me").classList.contains("active")) {
      document.getElementById("me-settings-search").scrollIntoView({ block: "start" });
    }
  }

  function openHit(i) {
    const hit = index?.[i];
    if (!hit) return;
    window.openMeSettings?.(hit.sub);
    back.hidden = !window.VitalArcFresh?.active();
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
  document.getElementById("fresh-look").addEventListener("click", () => {
    window.openMeSettings("general");
    document.getElementById("fresh-picker").scrollIntoView({ block: "center" });
  });
  const hub = document.getElementById("tab-me");
  const up = document.getElementById("me-back");
  function showPage(key) {
    hub.classList.toggle("me-inside", !!key);
    hub.querySelectorAll("[data-me-pane]").forEach(el => el.classList.toggle("me-current", el.dataset.mePane === key));
    if (key === "personal" && document.documentElement.hasAttribute("data-ufuk")) {
      const labels = { auto:"Otomatik", dark:"Koyu", light:"Açık" };
      document.getElementById("ufuk-appearance-label").textContent = "Ufuk · " + labels[GarminThemeEngine.getAppearance()];
    }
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
  document.getElementById("me-ai").addEventListener("click", () => {
    window.openMeSettings("connections");
    const advanced = document.getElementById("st-conn-advanced");
    advanced.open = true;
    advanced.scrollIntoView({ block: "start" });
  });

  function render() {
    if (document.getElementById("tab-me").classList.contains("active")) back.hidden = true;
    if (window.VitalArcFresh?.active()) {
      const plan = window.VitalArcPlan;
      const z = plan.getZodiacBadgeState();
      const medal = document.getElementById("fresh-medal");
      medal.hidden = !z;
      medal.innerHTML = z ? window.GarminProfile.zodiacMedallionSvg(z.sign, z.metal) : "";
      document.getElementById("fresh-member").textContent = plan.tierLabel(plan.getTier()) + " · Profili düzenle ›";
    }
    renderDevices();
    renderReportSubs();
    window.VitalArcUpdater?.renderVersionTags?.(); // v375 — sürüm satırı (güncelleme düğmesi) app-updater.js'te
  }

  document.addEventListener("click", (ev) => {
    const t = ev.target;
    if (!t?.closest?.("#tab-me, #st-devices")) return;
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
      syncBtn.disabled = true;
      syncBtn.textContent = "Eşitleniyor…";
      Promise.resolve(syncAll())
        .catch(() => {})
        .finally(() => render());
      return;
    }
    if (t.closest("#fresh-needs button")) {
      const input = document.getElementById("me-settings-search");
      input.value = t.textContent;
      renderSearch(input.value);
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

  document.addEventListener("input", (ev) => {
    if (ev.target?.id === "me-settings-search") renderSearch(ev.target.value);
  });

  window.VitalArcMeHub = { render, back: goBack, reset: () => showPage(null) };
})();
