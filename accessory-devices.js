// v193 — Ölçüm cihazlarım: ana saatten bağımsız olarak tansiyon aleti ve akıllı tartı Health Connect üzerinden bağlanır.
// Ana saati Garmin olan kullanıcı da OMRON, Withings vb. ölçümlerini alır; saat verisi (uyku, nabız, antrenman) hep ana
// saatten gelir. Tercih `athlete_settings.source_prefs.types.<tür>` (v194 çoklu saat aynı yapıyı kullanacak). Sunucu
// (garmin-coach-engine v83) ana saati Health Connect olmayan kullanıcıda yalnızca burada bağlanan türleri yazar.
(function () {
  "use strict";

  const KINDS = [
    { key: "blood_pressure", title: "Tansiyon aleti", sub: "OMRON, Withings, Beurer… ölçümleri tansiyon kartına gelir", diag: ["blood_pressure"] },
    { key: "body", title: "Akıllı tartı", sub: "Kilo ve vücut kompozisyonu Health Connect'e yazan tartılardan gelir", diag: ["weight", "body_fat"] },
  ];

  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const C = () => window.VitalArcCardio || {};
  const HC = () => window.VitalArcHC || {};
  const bridge = () => window.VitalArcHealthConnect || null;

  function settings() {
    return HC().getSettings?.() || null;
  }
  function prefs() {
    const s = settings();
    const sp = s?.source_prefs && typeof s.source_prefs === "object" ? s.source_prefs : {};
    return { v: 1, ...sp, types: { ...(sp.types || {}) } };
  }
  function connected(kind) {
    return prefs().types?.[kind]?.source === "health_connect";
  }

  async function savePrefs(next) {
    const s = settings();
    const sb = C().getSb?.();
    const uid = HC().getAuth?.()?.userId || C().getAuth?.()?.userId;
    if (!sb || !uid) throw new Error("Oturum bulunamadı.");
    const { error } = await sb.from("athlete_settings").update({ source_prefs: next }).eq("user_id", uid);
    if (error) throw new Error(error.message || "Tercih kaydedilemedi.");
    if (s) s.source_prefs = next;
  }

  function fmtAgo(ms) {
    const m = Math.round((Date.now() - Number(ms)) / 60000);
    if (!Number.isFinite(m) || m < 0) return "";
    if (m < 60) return `${Math.max(1, m)} dk önce`;
    const h = Math.round(m / 60);
    if (h < 48) return `${h} sa önce`;
    return `${Math.round(h / 24)} gün önce`;
  }

  // Bağlı türün durumu: son ölçüm + tanınan cihaz (tansiyon kayıtlarından) ya da son bağlantı kontrolü.
  function kindStatus(kind) {
    const out = { brand: null, last: null, n30: null, diagNote: null };
    if (kind.key === "blood_pressure") {
      const logs = (C().getBpLogs?.() || []).filter((r) => r.source === "health_connect");
      if (logs.length) {
        const latest = logs[0];
        out.brand = C().bpDevice?.(latest)?.brand || null;
        out.last = Date.parse(latest.measured_at);
        const since = Date.now() - 30 * 86400000;
        out.n30 = logs.filter((r) => Date.parse(r.measured_at) >= since).length;
      }
    }
    let diag = null;
    try {
      const uid = HC().getAuth?.()?.userId || "";
      diag = JSON.parse(localStorage.getItem(`vitalarc_hc_diag_${uid}`) || "null");
    } catch (_) {}
    const t = diag?.types?.[kind.diag[0]];
    if (t) {
      if (!t.granted) out.diagNote = { tone: "warn", text: "Health Connect okuma izni kapalı" };
      else if (!t.count) out.diagNote = { tone: "warn", text: "Health Connect'te son 30 günde ölçüm yok — cihazın uygulaması Health Connect'e yazmıyor olabilir" };
      else {
        const top = Object.entries(t.origins || {}).sort((a, b) => b[1] - a[1])[0];
        if (top && !out.brand) out.brand = C().matchDevice?.(top[0])?.brand || HC().sourceLabel?.(top[0]) || top[0];
        if (out.n30 == null) out.n30 = t.count;
      }
    }
    return out;
  }

  function render() {
    const card = document.getElementById("accessory-card");
    const body = document.getElementById("accessory-body");
    if (!card || !body) return;
    const native = Boolean(HC().isNativeAvailable?.());
    const hcPrimary = Boolean(HC().isHealthConnectUser?.());
    card.classList.remove("hidden");
    if (!native) {
      body.innerHTML = `<div class="st-status-note">Tansiyon aleti ve akıllı tartı telefondaki Health Connect üzerinden bağlanır; bunun için VitalArc <strong>Android uygulamasını</strong> kullan.</div>`;
      return;
    }
    if (hcPrimary) {
      body.innerHTML = `<div class="st-status-note">Saatin Health Connect üzerinden bağlı; tansiyon aleti ve tartı ölçümleri de aynı bağlantıyla gelir. Gelmeyen bir ölçüm varsa <button type="button" class="btn btn-sm" data-hcd-act="open">Bağlantı Kontrolü</button>${HC().bpAlertsHintHtml?.() || ""}</div>`;
      return;
    }
    const hasSubset = typeof bridge()?.requestPermissionsFor === "function";
    body.innerHTML = KINDS.map((k) => {
      if (!connected(k.key)) {
        return `<div class="acc-row">
          <div class="acc-main"><strong>${esc(k.title)}</strong><span>${esc(k.sub)}</span></div>
          <button type="button" class="btn btn-sm btn-primary" data-acc-act="connect" data-acc-kind="${esc(k.key)}">Bağla</button>
        </div>`;
      }
      const st = kindStatus(k);
      const line = st.last
        ? `${st.brand ? `${esc(st.brand)} · ` : ""}son ölçüm ${esc(fmtAgo(st.last))}${st.n30 != null ? ` · 30 günde ${esc(st.n30)}` : ""}`
        : st.brand
        ? `${esc(st.brand)} algılandı${st.n30 != null ? ` · 30 günde ${esc(st.n30)} kayıt` : ""}`
        : "Bağlı · ilk ölçüm bekleniyor";
      return `<div class="acc-row is-on">
        <div class="acc-main"><strong>${esc(k.title)} <span class="acc-badge">Health Connect</span></strong><span>${line}</span>
          ${st.diagNote ? `<span class="acc-note is-${esc(st.diagNote.tone)}">${esc(st.diagNote.text)}</span>` : ""}
          ${k.key === "blood_pressure" ? HC().bpAlertsHintHtml?.() || "" : ""}</div>
        <div class="acc-btns">
          <button type="button" class="btn btn-sm" data-acc-act="sync">Eşitle</button>
          <button type="button" class="btn btn-sm" data-hcd-act="open">Kontrol</button>
          <button type="button" class="btn btn-sm" data-acc-act="disconnect" data-acc-kind="${esc(k.key)}">Kaldır</button>
        </div>
      </div>`;
    }).join("") +
      `<div class="acc-foot">Saat verilerin (uyku, nabız, antrenman) ana saatinden gelmeye devam eder; Health Connect'ten yalnızca bağladığın ölçümler alınır.${
        hasSubset ? "" : " İzin ekranında yalnızca ilgili türü açman yeterli."
      }</div>`;
  }

  async function connect(kindKey) {
    const b = bridge();
    if (!b) return;
    const next = prefs();
    next.types[kindKey] = { source: "health_connect", since: new Date().toISOString() };
    try {
      await savePrefs(next);
    } catch (e) {
      C().toast?.(`Bağlanamadı: ${e.message}`);
      return;
    }
    try {
      b.setSyncScope?.("accessory");
    } catch (_) {}
    render();
    C().toast?.("Health Connect izin ekranı açılıyor…");
    try {
      if (typeof b.requestPermissionsFor === "function") b.requestPermissionsFor(kindKey);
      else b.requestPermissions();
    } catch (e) {
      C().toast?.(`İzin ekranı açılamadı: ${e.message}`);
    }
    // İzin sonucu health-connect.js `onNativePermissionResult` → 14 günlük eşitleme (tansiyon 180 gün) + arka plan kurulumu.
  }

  async function disconnect(kindKey) {
    const next = prefs();
    delete next.types[kindKey];
    try {
      await savePrefs(next);
    } catch (e) {
      C().toast?.(`Kaldırılamadı: ${e.message}`);
      return;
    }
    const any = KINDS.some((k) => next.types?.[k.key]?.source === "health_connect");
    if (!any && !HC().isHealthConnectUser?.()) {
      try {
        bridge()?.clearBackgroundSync?.();
      } catch (_) {}
    }
    render();
    C().toast?.("Kaldırıldı. Geçmiş ölçümler silinmez; izni tamamen kapatmak için Health Connect ayarlarını kullanabilirsin.");
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("[data-acc-act]");
    if (!b) return;
    const act = b.getAttribute("data-acc-act");
    const kind = b.getAttribute("data-acc-kind") || "";
    if (act === "connect") connect(kind);
    else if (act === "disconnect") disconnect(kind);
    else if (act === "sync") HC().syncNow?.({ days: 14, silent: false });
    else if (act === "goto") {
      window.VitalArcCardio?.closeSheet?.();
      document.querySelector('[data-tab="settings"]')?.click?.();
      window.switchSettingsSubTab?.("connections");
      render();
      setTimeout(() => document.getElementById("accessory-card")?.scrollIntoView({ behavior: "smooth", block: "start" }), 200);
    }
  });

  window.VitalArcAccessory = { render, connect, disconnect, connected };
})();
