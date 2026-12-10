/* v229 — Mücadele (Faz 1): davet koduyla kurulan grupta haftalık adım yarışı.
 * Veri yalnız Supabase fonksiyonlarından gelir (challenge_my_group / _create / _join / _leave / _leaderboard);
 * başka kullanıcının sağlık tablosuna istemciden erişim yoktur. Sıralamada yalnız ad (profil adının ilk kelimesi),
 * saat markası, haftalık adım toplamı ve son eşitleme saati görünür. Elle girilen adımlar sunucuda sayılmaz.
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
  const fmt = (n) => Number(n || 0).toLocaleString("tr-TR");
  const toast = (m) => window.showToast?.(m);

  let sb = null;
  let uid = null;
  let group = null; // { group_id, name, invite_code, member_count, is_owner }
  let rows = [];
  let loaded = false;
  let busy = false;
  let showGroup = false;
  const JOIN_BASE = "https://vitalarc.alidincerozdemir.com/?join=";
  const CONSENT_TXT = "Adım sayımın grupta görünmesine izin veriyorum (yalnız adım; başka veri paylaşılmaz)";

  // v245 — Davet linki (?join=VA-XXXX): kod oturum boyunca saklanır, giriş sonrası Mücadele açılır ve kod hazır gelir.
  let pendingCode = "";
  try {
    const url = new URL(window.location.href);
    const j = (url.searchParams.get("join") || "").trim().toUpperCase();
    if (/^VA-[A-Z2-9]{4}$/.test(j)) sessionStorage.setItem("va_ch_join", j);
    if (url.searchParams.has("join")) {
      url.searchParams.delete("join");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
    pendingCode = sessionStorage.getItem("va_ch_join") || "";
  } catch (_) {}
  function clearPending() {
    pendingCode = "";
    try {
      sessionStorage.removeItem("va_ch_join");
    } catch (_) {}
  }

  function root() {
    return document.getElementById("ch-root");
  }

  function syncLabel(iso) {
    const ms = Date.parse(String(iso || ""));
    if (!Number.isFinite(ms)) return "henüz eşitlenmedi";
    const d = new Date(ms);
    const hm = d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
    const day = (x) => new Date(x + 3 * 3600000).toISOString().slice(0, 10);
    const today = day(Date.now());
    if (day(ms) === today) return hm;
    if (day(ms) === day(Date.now() - 86400000)) return `dün ${hm}`;
    return d.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Istanbul" });
  }

  function errText(error) {
    const m = String(error?.message || error || "");
    return m.replace(/^.*?ERROR:\s*/i, "") || "Bir hata oluştu";
  }

  async function load() {
    if (!sb || !uid) return;
    const { data, error } = await sb.rpc("challenge_my_group");
    if (error) {
      loaded = true;
      group = null;
      rows = [];
      render(`Mücadele yüklenemedi: ${errText(error)}`);
      return;
    }
    group = Array.isArray(data) && data[0] ? data[0] : null;
    rows = [];
    if (group && pendingCode) {
      if (pendingCode !== group.invite_code) toast("Zaten bir mücadele grubundasın");
      clearPending();
    }
    if (group && group.consented) {
      const res = await sb.rpc("challenge_leaderboard", { p_group: group.group_id });
      if (!res.error) rows = res.data || [];
    }
    loaded = true;
    render();
  }

  function emptyHtml() {
    return `<section class="card ch-card">
        <span class="hh-attn-label mono">HAFTALIK ADIM YARIŞI</span>
        <p class="ch-lead">Ailen ya da arkadaşlarınla haftalık adım yarışı. Herkes kendi saatiyle katılır: Garmin, Samsung, Fitbit fark etmez.</p>
        <p class="ch-note">Yalnız VitalArc üyeleri katılır. Katılmak için saatin bağlı olmalı ve adımını paylaşmayı onaylamalısın. Yalnız saatten gelen adımlar sayılır; nabız, uyku, tansiyon paylaşılmaz.</p>
      </section>
      <section class="card ch-card">
        <label class="ch-consent"><input id="ch-consent" type="checkbox" /><span>${esc(CONSENT_TXT)}</span></label>
        <label class="ch-label" for="ch-join-code">Davet koduyla katıl</label>
        <div class="ch-inline">
          <input id="ch-join-code" class="ch-input mono" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" maxlength="7" placeholder="VA-XXXX" value="${esc(pendingCode)}" />
          <button type="button" class="btn ch-btn" data-ch-act="join">Katıl</button>
        </div>
        <label class="ch-label" for="ch-new-name">ya da yeni grup kur</label>
        <div class="ch-inline">
          <input id="ch-new-name" class="ch-input" type="text" maxlength="40" placeholder="Grup adı (ör. Aile)" />
          <button type="button" class="btn ch-btn" data-ch-act="create">Kur</button>
        </div>
      </section>`;
  }

  function consentHtml() {
    return `<section class="card ch-card">
        <span class="hh-attn-label mono">${esc(String(group.name).toLocaleUpperCase("tr-TR"))}</span>
        <p class="ch-lead">Sıralamaya girmek için adım paylaşımını onayla.</p>
        <p class="ch-note">Onaylamazsan grupta görünmezsin ve sıralamayı göremezsin. Saatinin son 7 günde adım göndermiş olması gerekir.</p>
        <label class="ch-consent"><input id="ch-consent" type="checkbox" /><span>${esc(CONSENT_TXT)}</span></label>
        <button type="button" class="btn ch-btn ch-btn-primary" data-ch-act="consent">Onayla</button>
        <button type="button" class="ch-leave" data-ch-act="leave">Gruptan ayrıl</button>
      </section>`;
  }

  function groupHtml() {
    const meIdx = rows.findIndex((r) => r.is_me);
    const me = rows[meIdx];
    let msg = "";
    if (rows.length < 2) msg = "Yarış için en az bir kişiyi davet et.";
    else if (meIdx === 0) msg = `Öndesin: 2. ile aranda <strong>${fmt(me.steps - rows[1].steps)} adım</strong> var.`;
    else if (me) msg = `1. ile aranda <strong>${fmt(rows[0].steps - me.steps)} adım</strong> var.`;
    const end = rows[0]?.week_end ? Date.parse(`${rows[0].week_end}T23:59:59+03:00`) : NaN;
    const daysLeft = Number.isFinite(end) ? Math.max(0, Math.floor((end - Date.now()) / 86400000)) : null;
    const leftTxt = daysLeft == null ? "" : daysLeft === 0 ? "bugün bitiyor" : `bitişe ${daysLeft} gün`;
    return `<section class="card ch-card">
        <div class="ch-head">
          <span class="hh-attn-label mono">${esc(String(group.name).toLocaleUpperCase("tr-TR"))} · BU HAFTA</span>
          <span class="ch-muted mono">${esc(leftTxt)}</span>
        </div>
        <div class="ch-rank"><strong>${meIdx >= 0 ? meIdx + 1 : "–"}.</strong><span>/ ${rows.length} kişi</span></div>
        <p class="ch-lead">${msg}</p>
      </section>
      <h2 class="ch-h2">SIRALAMA</h2>
      <section class="card ch-list">
        ${rows
          .map(
            (r, i) => `<div class="ch-row${r.is_me ? " is-me" : ""}">
              <span class="ch-pos${i === 0 ? " is-first" : ""}">${i + 1}</span>
              <span class="ch-who"><span class="ch-name">${r.is_me ? "Sen" : esc(r.display_name)}</span><span class="ch-muted mono">${esc(r.device)} · ${esc(syncLabel(r.last_sync))}</span></span>
              <span class="ch-steps">${fmt(r.steps)}</span>
            </div>`
          )
          .join("")}
      </section>
      <p class="ch-note">Yalnız saatten gelen adımlar sayılır. Yalnız adın ve adım sayın paylaşılır. Paylaşımı durdurmak için gruptan ayrıl.</p>
      <div class="ch-actions">
        <button type="button" class="btn ch-btn ch-btn-primary" data-ch-act="invite">Arkadaş davet et</button>
        <button type="button" class="btn ch-btn" data-ch-act="group" aria-expanded="${showGroup}">Grup</button>
      </div>
      ${
        showGroup
          ? `<section class="card ch-card ch-group">
              <div class="ch-head"><span>Davet kodu</span><strong class="mono ch-code">${esc(group.invite_code)}</strong></div>
              <div class="ch-head"><span>Üye</span><span class="mono">${esc(group.member_count)} / 20</span></div>
              <button type="button" class="ch-leave" data-ch-act="leave">Gruptan ayrıl</button>
            </section>`
          : ""
      }`;
  }

  function render(errMsg) {
    const el = root();
    if (!el) return;
    if (!uid) {
      el.innerHTML = "";
      return;
    }
    if (!loaded) {
      el.innerHTML = `<p class="ch-note">Yükleniyor…</p>`;
      return;
    }
    el.innerHTML = errMsg ? `<p class="ch-note">${esc(errMsg)}</p>` : group ? (group.consented ? groupHtml() : consentHtml()) : emptyHtml();
  }

  async function act(kind) {
    if (busy || !sb) return;
    if (kind === "group") {
      showGroup = !showGroup;
      render();
      return;
    }
    if (kind === "invite") {
      const text = `VitalArc'ta haftalık adım yarışımıza katıl! (Yalnız VitalArc üyeleri) Kod: ${group.invite_code}\n${JOIN_BASE}${group.invite_code}`;
      try {
        if (navigator.share) {
          await navigator.share({ title: "VitalArc Mücadele", text });
          return;
        }
        await navigator.clipboard.writeText(text);
        toast("Davet metni kopyalandı");
      } catch (_) {
        /* paylaşım kapatıldı */
      }
      return;
    }
    let rpc;
    const consent = !!document.getElementById("ch-consent")?.checked;
    if ((kind === "join" || kind === "create" || kind === "consent") && !consent) {
      return toast("Önce adım paylaşımını onayla");
    }
    if (kind === "consent") {
      rpc = () => sb.rpc("challenge_consent", { p_group: group.group_id });
    } else if (kind === "join") {
      let code = (document.getElementById("ch-join-code")?.value || "").trim().toUpperCase().replace(/\s+/g, "");
      if (code && !code.startsWith("VA-")) code = `VA-${code.replace(/^VA-?/, "")}`;
      if (!code) return toast("Davet kodunu yaz (ör. VA-7K2Q)");
      rpc = () => sb.rpc("challenge_join", { p_code: code, p_consent: true });
    } else if (kind === "create") {
      const name = (document.getElementById("ch-new-name")?.value || "").trim();
      if (!name) return toast("Grup adını yaz");
      rpc = () => sb.rpc("challenge_create", { p_name: name, p_consent: true });
    } else if (kind === "leave") {
      if (!window.confirm(`"${group.name}" grubundan ayrılmak istiyor musun?`)) return;
      rpc = () => sb.rpc("challenge_leave", { p_group: group.group_id });
    } else return;
    busy = true;
    const { error } = await rpc();
    busy = false;
    if (error) return toast(errText(error));
    showGroup = false;
    if (kind === "join") clearPending();
    toast(kind === "consent" ? "Onaylandı · Sıralamadasın" : kind === "join" ? "Gruba katıldın" : kind === "create" ? "Grup kuruldu · Arkadaşlarını davet et" : "Gruptan ayrıldın");
    await load();
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("#ch-root [data-ch-act]");
    if (b) act(b.getAttribute("data-ch-act"));
  });

  function initForUser(auth, client) {
    sb = client || null;
    uid = auth?.authenticated ? auth.userId : null;
    group = null;
    rows = [];
    loaded = false;
    showGroup = false;
    if (document.getElementById("tab-challenge")?.classList.contains("active")) load();
    else if (uid && pendingCode) {
      // Bir kez açılır; kod bu oturumda giriş alanında kalır.
      try {
        sessionStorage.removeItem("va_ch_join");
      } catch (_) {}
      setTimeout(() => document.querySelector('[data-tab="challenge"]')?.click(), 0);
    }
  }

  // Sekme her açıldığında sıralama yenilenir (ör. eşitlemeden sonra).
  function open() {
    render();
    load();
  }

  window.VitalArcChallenge = { initForUser, open };
})();
