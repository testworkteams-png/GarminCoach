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
  let champ = null; // v250 — geçen haftanın şampiyonu { display_name, steps, week_start, is_me }
  let loaded = false;
  let busy = false;
  let showGroup = false;
  let shownSig = ""; // v294 — son çizilen grup görünümünün imzası; aynı veri geldiğinde yeniden çizilmez
  const JOIN_BASE = "https://vitalarc.alidincerozdemir.com/davet.html?join="; // v252 — önizlemeli davet sayfası
  const CONSENT_TXT = "Adım sayımın grupta görünmesine izin veriyorum (yalnız adım; başka veri paylaşılmaz)";

  // v245 — Davet linki (?join=VA-XXXX): kod oturum boyunca saklanır, giriş sonrası Mücadele açılır ve kod hazır gelir.
  // v261 — Kod katılana kadar (en çok 10 dk) saklanır: açılıştaki site güncellemesi sayfayı yenilese de düşmez.
  const JOIN_TTL_MS = 10 * 60 * 1000;
  const savePending = (c) => sessionStorage.setItem("va_ch_join", `${c}|${Date.now()}`);
  let pendingCode = "";
  try {
    const url = new URL(window.location.href);
    const j = (url.searchParams.get("join") || "").trim().toUpperCase();
    if (/^VA-(?:[A-Z2-9]{4}|[A-Z2-9]{6})$/.test(j)) savePending(j);
    if (url.searchParams.has("join")) {
      url.searchParams.delete("join");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
    // v254 — APK davet linkiyle (App Links) soğuk açıldıysa kod yerel köprüden gelir.
    const nativeCode = String(window.VitalArcApp?.takePendingJoinCode?.() || "").toUpperCase();
    if (/^VA-(?:[A-Z2-9]{4}|[A-Z2-9]{6})$/.test(nativeCode)) savePending(nativeCode);
    const [c, t] = String(sessionStorage.getItem("va_ch_join") || "").split("|");
    if (c && Date.now() - Number(t || 0) < JOIN_TTL_MS) pendingCode = c;
    else sessionStorage.removeItem("va_ch_join");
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

  // v295 — Son eşitleme: 3 saatten yeniyse saat (19:42); eskiyse "6 sa önce" / "dün" / tarih ve kehribar (stale).
  function syncLabel(iso) {
    const ms = Date.parse(String(iso || ""));
    if (!Number.isFinite(ms)) return { txt: "eşitlenmedi", stale: true };
    const d = new Date(ms);
    const age = Date.now() - ms;
    if (age < 3 * 3600000) return { txt: d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }), stale: false };
    const day = (x) => new Date(x + 3 * 3600000).toISOString().slice(0, 10);
    if (day(ms) === day(Date.now())) return { txt: `${Math.floor(age / 3600000)} sa önce`, stale: true };
    if (day(ms) === day(Date.now() - 86400000)) return { txt: "dün", stale: true };
    return { txt: d.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Istanbul" }), stale: true };
  }

  function errText(error) {
    const m = String(error?.message || error || "");
    return m.replace(/^.*?ERROR:\s*/i, "") || "Bir hata oluştu";
  }

  const fresh = () => window.VitalArcFresh?.active();
  const ufuk = () => fresh() && document.documentElement.hasAttribute("data-ufuk");
  const button = (action, label) => `<button type="button" class="btn ch-btn" data-ch-act="${action}">${esc(label)}</button>`;
  const weekLabel = start => fmtDateDmy(start) + " – " + fmtDateDmy(shiftIsoDate(start,6));
  const isEnded = () => Boolean(group?.is_ended || group?.round_status === "ended" || (group?.round_end && getIstanbulTodayIso() > String(group.round_end).slice(0, 10)));
  const roundMode = () => (group?.round_mode === "first_to_goal" ? "first_to_goal" : "most_steps");
  const roundRangeLabel = () => {
    const rs = group?.round_start || rows[0]?.week_start;
    const re = group?.round_end || rows[0]?.week_end;
    return rs && re ? `${fmtDateDmy(String(rs).slice(0, 10))} – ${fmtDateDmy(String(re).slice(0, 10))}` : "";
  };
  let draft = null, podium = [], podiumPick = 1, resultOpen = false, shareOpen = false, rematchOpen = false, generation = 0;
  let entryNotifTouched = false, entryNotifVal = false;
  function resetView() {
    generation++;
    draft = null;
    podium = [];
    podiumPick = 1;
    resultOpen = shareOpen = rematchOpen = showGroup = busy = false;
    entryNotifTouched = entryNotifVal = false;
    daysOpen = null;
    Object.keys(daysCache).forEach(k=>delete daysCache[k]);
    shownSig = "";
    root()?.replaceChildren();
  }

  async function preview(action, value) {
    if (busy) return;
    entryNotifTouched = entryNotifVal = false;
    const request = ++generation;
    busy = true;
    const {data,error} = await sb.rpc("challenge_preview",{p_code:action==="create"?null:value});
    if (generation!==request) return;
    busy = false;
    if (error || !data?.length) {
      const msg = error ? "Önizleme alınamadı. Tekrar dene." : "Davet kodu geçersiz veya yenilenmiş.";
      if (group) return render(msg);
      draft = null;
      render();
      root().querySelector("[role=alert]").textContent = msg;
      return;
    }
    draft = {...data[0],action,value};
    render();
  }

  function ufukEntryHtml() {
    if (!draft) return `<section class="fm-card ufuk-ch-card">
      <h2>Haftalık adım yarışı</h2><p>Onay verene kadar bilgilerin paylaşılmaz.</p>
      <label for="ch-join-code">Davet kodu</label>
      <input id="ch-join-code" class="ch-input" maxlength="9" autocomplete="off" placeholder="VA-XXXXXX" value="${esc(pendingCode)}">
      <button type="button" class="ufuk-ch-prim" data-ch-act="preview">Daveti incele</button><p role="alert"></p></section>
      <section class="fm-card ufuk-ch-card"><label for="ch-new-name">Yeni grup</label>
      <input class="ch-input" id="ch-new-name" maxlength="40" placeholder="Sabah yürüyüşleri">
      <button type="button" class="ufuk-ch-sec" data-ch-act="setup">Grup oluştur</button></section>`;
    const d = draft, create = d.action === "create";
    const full = d.action === "join" && d.member_count >= 20;
    const first = String(state.settings?.display_name || "").trim().split(/\s+/)[0] || "Üye";
    const notify = state.settings?.notif_prefs?.challenge === true;
    const notifChecked = entryNotifTouched ? entryNotifVal : notify;
    const day = getIstanbulTodayIso();
    const record = state.biometrics?.find((r) => r.log_date === day);
    const steps = record && !record.steps_manual && Number.isFinite(record.steps) ? fmt(record.steps) : "—";
    const altBtn = `<button type="button" class="ufuk-ch-sec" data-ch-act="${group ? "leave" : "cancel"}">${group ? "Gruptan ayrıl" : "Vazgeç"}</button>`;
    const consentBox = `<label class="ch-consent ufuk-ch-consent"><input id="ch-consent" type="checkbox" autocomplete="off"><span>Bu bilgileri grup üyeleriyle paylaşmayı kabul ediyorum.</span></label>`;
    if (create) {
      const toggleLabel = "Haftalık bildirim";
      const gateHtml = !d.eligible
        ? `<p class="ufuk-ch-warn">Son 7 günde uygun saat adımı yok. Saatini eşitle ve yeniden dene.</p>${altBtn}`
        : `${consentBox}<button type="button" class="ufuk-ch-prim" disabled data-ch-act="enter">Grubu oluştur</button>${altBtn}`;
      return `<section class="fm-card ufuk-ch-flow" data-ufuk-ch="create">
        <label class="ufuk-ch-field" for="ch-create-name"><span>Grup adı</span><input id="ch-create-name" type="text" maxlength="40" placeholder="Sabah yürüyüşleri" value="${esc(d.value || "")}"></label>
        <div class="ufuk-ch-field"><span>Haftalık hedef</span><strong>${fmt(d.weekly_goal || 70000)} adım</strong></div>
        <div class="ufuk-ch-field"><span>Tur başlangıcı</span><strong>Pazartesi</strong></div>
        <div class="ufuk-ch-field"><span>Görünen ad</span><strong>${esc(first)}</strong></div>
        <div class="ufuk-ch-toggle"><span>${toggleLabel}</span><label class="toggle-switch" aria-label="${toggleLabel}"><input id="ch-entry-notif" type="checkbox"${notifChecked ? " checked" : ""}><span class="toggle-slider"></span></label></div>
        <div class="ufuk-ch-banner"><strong>Davet</strong><p>Grubu oluşturduktan sonra katılım bağlantısını paylaşabilirsin.</p></div>
        ${gateHtml}</section>`;
    }
    const gateHtml = full
      ? `<p class="ufuk-ch-warn">Grup dolu (20/20 üye).</p>${altBtn}`
      : !d.eligible
        ? `<p class="ufuk-ch-warn">Son 7 günde uygun saat adımı yok. Saatini eşitle ve yeniden dene.</p>${altBtn}`
        : `${consentBox}${altBtn}<button type="button" class="ufuk-ch-prim" disabled data-ch-act="enter">${group ? "Onayla" : "Gruba katıl"}</button>`;
    return `<section class="fm-card ufuk-ch-flow" data-ufuk-ch="invite">
      <div class="ufuk-ch-hero"><small>Haftalık adım yarışı${d.group_name ? " · " + esc(d.group_name) : ""}</small>
        <strong>${fmt(d.weekly_goal)} adım</strong>
        <span>7 gün · Pazartesi başlangıç${d.member_count != null ? " · " + fmt(d.member_count) + "/20 üye" : ""}</span></div>
      <div class="ufuk-ch-banner"><strong>Katılım öncesi</strong><p>Katılana kadar diğer üyelerin isimlerini ve adımlarını görmezsin.</p></div>
      <details class="ufuk-ch-acc"><summary><span class="ufuk-ch-ic" aria-hidden="true">${ICON_SHIELD}</span><span class="ufuk-ch-copy"><strong>Paylaşılan veriler</strong><small>Günlük adımlar ve görünen ad</small></span><span class="ufuk-ch-chev" aria-hidden="true">›</span></summary>
        <div class="ufuk-ch-acc-body"><div class="fc-person"><strong>${esc(first)}</strong><span>${esc(state.settings?.device_brand || "Saat")}</span>
          <div><small>Bugün · adım</small><b>${steps}</b></div>
          <div><small>Hafta · adım</small><b>${d.my_steps == null ? "—" : fmt(d.my_steps)}</b></div></div>
          <p>Adın benzerse soyadının ilk harfi eklenebilir. Nabız, uyku ve konum paylaşılmaz.</p></div></details>
      <details class="ufuk-ch-acc"><summary><span class="ufuk-ch-ic" aria-hidden="true">${ICON_WATCH}</span><span class="ufuk-ch-copy"><strong>Geçerli kaynaklar</strong><small>Saat verisi</small></span><span class="ufuk-ch-chev" aria-hidden="true">›</span></summary>
        <div class="ufuk-ch-acc-body"><p>${weekLabel(d.week_start)} · Pazartesiden pazara, katılmadan önceki günler dahil. Saatin eşitleme anı ile günlük kaydın güncellenme zamanı farklı olabilir. Elle işaretli adımlar sayılmaz.</p></div></details>
      <div class="ufuk-ch-toggle"><span>Bildirimleri aç</span><label class="toggle-switch" aria-label="Bildirimleri aç"><input id="ch-entry-notif" type="checkbox"${notifChecked ? " checked" : ""}><span class="toggle-slider"></span></label></div>
      ${gateHtml}</section>`;
  }

  function entryHtml() {
    if (ufuk()) return ufukEntryHtml();
    if (!draft) return `<section class="fm-card">
      <h2>Haftalık adım yarışı</h2><p>Onay verene kadar bilgilerin paylaşılmaz.</p>
      <label for="ch-join-code">Davet kodu</label>
      <input id="ch-join-code" class="ch-input" maxlength="9" autocomplete="off" placeholder="VA-XXXXXX" value="${esc(pendingCode)}">
      ${button("preview","Daveti incele")}<p role="alert"></p></section>
      <section class="fm-card"><label for="ch-new-name">Yeni grup adı</label>
      <input class="ch-input" id="ch-new-name" maxlength="40" placeholder="Grup adı">
      ${button("setup","Grup kurulumuna geç")}</section>`;
    const d = draft, create = d.action==="create";
    const full = d.action==="join" && d.member_count>=20;
    const first = String(state.settings?.display_name||"").trim().split(/\s+/)[0] || "Üye";
    const notify = state.settings?.notif_prefs?.challenge===true;
    const day = getIstanbulTodayIso();
    const record = state.biometrics?.find(r=>r.log_date===day);
    const steps = record && !record.steps_manual && Number.isFinite(record.steps) ? fmt(record.steps) : "—";
    return `<section class="fm-card"><small>${create?"Yeni grup":"Haftalık adım yarışı"}</small>
      <h2>${esc(create?d.value:d.group_name)}</h2>
      <p>${create?"En fazla 20 üye":fmt(d.member_count)+" / 20 üye"} · Haftalık hedef ${fmt(d.weekly_goal)}</p>
      <div class="fc-person"><strong>${esc(first)}</strong><span>${esc(state.settings?.device_brand||"Saat")}</span>
        <div><small>Bugün · adım</small><b>${steps}</b></div>
        <div><small>Hafta · adım</small><b>${d.my_steps==null?"—":fmt(d.my_steps)}</b></div></div>
      <p>Bugün cihazda yüklü kayıt, hafta ise grup önizlemesindeki toplamdır.</p>
      <p>Adın benzerse soyadının ilk harfi eklenebilir. Grup üyeleri saat markanı, haftalık ve günlük adımlarını, sıranı, kupalarını ve son kayıt güncellemesini görür.</p>
      <details><summary>${weekLabel(d.week_start)} · Zaman</summary>
        Pazartesiden pazara, katılmadan önceki günler dahil. Saatin eşitleme anı ile günlük kaydın güncellenme zamanı farklı olabilir. Elle işaretli adımlar sayılmaz.</details>
      <p>Nabız, uyku ve konum paylaşılmaz. Telefon bildirimleri ${notify?"mevcut tercihinle açık":"kapalı"}.</p>
      ${full?"Grup dolu.":!d.eligible?"Son 7 günde uygun adım yok. Saatini eşitle ve yeniden dene.":`
        <label class="ch-consent"><input id="ch-consent" type="checkbox" autocomplete="off">Bu bilgileri grup üyeleriyle paylaşmayı kabul ediyorum.</label>
        <button type="button" class="btn ch-btn" disabled data-ch-act="enter">${create?"Grubu kur":group?"Onayla":"Gruba katıl"}</button>`}
      ${group?button("leave","Gruptan ayrıl"):button("cancel","Geri dön")}</section>`;
  }

  const winner = () => podium?.find(r=>r.rank===1);
  function personalSteps(start) {
    const days = Array.from({length:7},(_,i)=>{
      const date = shiftIsoDate(start,i);
      return {date,steps:state.biometrics?.find(r=>r.log_date===date)?.steps};
    });
    const max = Math.max(1,...days.map(d=>Number.isFinite(d.steps)?d.steps:0));
    return `<section class="ufuk-steps"><b>Günlük adımların</b><p>Kişisel kayıtların yarış sonucundan farklı olabilir.</p>`+
      days.map(({date,steps})=>{
        const known = Number.isFinite(steps);
        return `<div><span>${fmtDateDmy(date).slice(0,5)}</span><i aria-hidden="true" style="width:${known?steps/max*100:0}%"></i><strong>${known?fmt(steps):"—"}</strong></div>`;
      }).join("")+"</section>";
  }
  function resultHtml() {
    if (!podium) return `<section class="fm-card">Sonuçlar alınamadı.${button("retry","Yenile")}${button("race","Piste dön")}</section>`;
    const start = podium[0]?.week_start;
    const latest = shiftIsoDate(getMondayOfWeekIso(getIstanbulTodayIso()),-7);
    const places = [2,1,3].map(n=>{
      const r = podium.find(x=>x.rank===n);
      const pickAttrs = ufuk() && r
        ? ` class="ufuk-pod-step is-r${n}${podiumPick===n?" is-picked":""}${r.is_me?" is-me":""}" data-ch-act="podium_pick" data-rank="${n}" role="button" tabindex="0"`
        : "";
      return `<div${pickAttrs}><span>${r?.is_me?"Sen":esc(r?.display_name||"—")}</span><b>${r?fmt(r.steps):"—"}</b><strong>${n}</strong></div>`;
    }).join("");
    const podDetail = (() => {
      if (!ufuk() || !start || !podium.length) return "";
      const picked = podium.find(x=>x.rank===podiumPick) || podium.find(x=>x.rank===1) || podium[0];
      if (!picked) return "";
      const first = podium.find(x=>x.rank===1);
      const second = podium.find(x=>x.rank===2);
      const gap = picked.rank === 1
        ? (second ? `${fmt(Math.max(0, (Number(picked.steps)||0) - (Number(second.steps)||0)))} adım farkla kazandı` : "Haftanın kazananı")
        : `Liderle fark ${fmt(Math.max(0, (Number(first?.steps)||0) - (Number(picked.steps)||0)))} adım`;
      return `<div class="ufuk-pod-detail"><span class="ufuk-pod-medal is-r${picked.rank}">${picked.rank}</span><div><strong>${picked.is_me?"Sen":esc(picked.display_name||"—")}</strong><span>${esc(gap)}</span></div><b>${fmt(picked.steps)}</b></div>`;
    })();
    return `<section class="fm-card"><h2>${start && start!==latest?"Son kayıtlı sonuç":"Haftalık sonuç"}</h2>
      ${weekLabel(start||latest)}
      ${start?`<div class="fc-result"><small>HAFTALIK ADIM YARIŞI</small>
        ${winner() ? `<p class="fc-win">${winner().is_me?"Şampiyon sensin":esc(winner().display_name || "Birinci")}</p>${fmt(winner().steps)} adım` : ""}
        <div class="fc-podium">${places}</div>${podDetail}</div>`:"<p>Kesinleşmiş sonuç bulunamadı.</p>"}
      ${start && start!==latest?"<p>Bu sonuç daha eski bir haftaya ait.</p>":""}
      <p>Sonuçlar pazartesi 09.00 TSİ’de hazırlanır. Kupa için en az iki katılımcı ve pozitif lider toplamı gerekir. Eşitlikte önce katılan öndedir.</p>
      ${start && document.documentElement.hasAttribute("data-ufuk") ? personalSteps(start) : ""}
      ${winner()?.is_me ? button("poster","Kartımı önizle") : ""}
      ${shareOpen && winner()?.is_me ? (document.documentElement.hasAttribute("data-ufuk")
        ? `<div class="ufuk-share-card" data-ufuk-prop="114">
            <div class="ufuk-share-head">
              <div><small>Haftanın hedefi</small><strong>Başarı paylaşımı</strong></div>
            </div>
            <canvas width="900" height="900" aria-label="VitalArc haftalık şampiyonluk kartı"></canvas>
            <div class="ufuk-share-opts">
              <div class="ufuk-share-opts-title">Kartta göster</div>
              <label class="ch-consent"><input type="checkbox" id="fc-steps" autocomplete="off"><span>Adım toplamı</span></label>
              <label class="ch-consent"><input type="checkbox" id="fc-goal" checked autocomplete="off"><span>Haftanın hedefi</span></label>
              <label class="ch-consent"><input type="checkbox" id="fc-week" checked autocomplete="off"><span>Hafta tarihleri</span></label>
            </div>
            <p class="ufuk-share-note">İsim ve grup adı karta eklenmez.</p>
            ${button("send","Kartı paylaş veya indir")}
          </div>`
        : `<canvas width="900" height="900" aria-label="VitalArc haftalık şampiyonluk kartı"></canvas>
          <label class="ch-consent"><input type="checkbox" id="fc-steps" autocomplete="off">Adımımı karta ekle</label>
          <p>İsim ve grup adı karta eklenmez.</p>${button("send","Kartı paylaş veya indir")}`) : ""}
      ${button("race","Piste dön")}</section>`;
  }

  function drawPoster() {
    const c = root().querySelector("canvas");
    const win = winner();
    if (!c || !win?.is_me) return;
    const ctx = c.getContext("2d");
    ctx.fillStyle="#08393e";
    ctx.fillRect(0,0,900,900);
    ctx.textAlign="center";
    ctx.fillStyle="#a1f1d4";
    ctx.font="bold 44px sans-serif";
    ctx.fillText("VitalArc",450,125);
    ctx.beginPath();
    ctx.arc(450,365,155,0,Math.PI*2);
    ctx.fill();
    ctx.fillStyle="#08393e";
    ctx.font="bold 184px sans-serif";
    ctx.fillText("1",450,430);
    ctx.fillStyle="#ffffff";
    ctx.font="bold 60px sans-serif";
    ctx.fillText("Haftanın şampiyonu",450,630);
    const weekEl = document.getElementById("fc-week");
    const goalEl = document.getElementById("fc-goal");
    const stepsEl = document.getElementById("fc-steps");
    ctx.font="36px sans-serif";
    if (!weekEl || weekEl.checked) ctx.fillText(weekLabel(win.week_start),450,695);
    if (goalEl?.checked) ctx.fillText("Haftanın hedefi · "+fmt(group?.weekly_goal || 70000)+" adım",450,755);
    if (stepsEl?.checked) {
      ctx.font="bold 40px sans-serif";
      ctx.fillText(fmt(win.steps)+" adım",450,815);
    }
  }

  async function sendPoster() {
    const canvas = root().querySelector("canvas");
    if (!winner()?.is_me || !canvas) return;
    const blob = await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    if (!blob || !canvas.isConnected) return;
    const file = new File([blob],"VitalArc.png",{type:"image/png"});
    try {
      if (navigator.canShare?.({files:[file]})) return await navigator.share({files:[file]});
      const a = document.createElement("a");
      a.download = file.name;
      a.href = URL.createObjectURL(file);
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    } catch (e) {
      if (e.name!=="AbortError") toast("Kart paylaşılamadı.");
    }
  }


  async function load() {
    if (!sb || !uid || busy) return;
    const request = ++generation;
    const { data, error } = await sb.rpc("challenge_my_group");
    if (request!==generation) return;
    if (error) {
      loaded = true;
      group = null;
      rows = [];
      render(`Mücadele yüklenemedi: ${errText(error)}`);
      return;
    }
    const next = Array.isArray(data) && data[0] ? data[0] : null;
    if (group?.group_id!==next?.group_id || group?.consented!==next?.consented) {
      draft = daysOpen = null;
      Object.keys(daysCache).forEach(k=>delete daysCache[k]);
      showGroup = shareOpen = resultOpen = rematchOpen = false;
      podiumPick = 1;
    }
    group = next;
    podium = [];
    rows = [];
    champ = null;
    if (group && pendingCode) {
      if (pendingCode !== group.invite_code) toast("Zaten bir mücadele grubundasın");
      clearPending();
    }
    if (fresh() && !group?.consented) {
      loaded = true;
      if (group) return preview("consent",group.invite_code);
      if (pendingCode) return preview("join",pendingCode);
    }
    if (group && group.consented) {
      const [res, ch] = await Promise.all([
        sb.rpc("challenge_leaderboard", { p_group: group.group_id }),
        sb.rpc(fresh()?"challenge_podium":"challenge_last_champion", { p_group: group.group_id }),
      ]);
      if (request!==generation) return;
      if (fresh() && res.error) {
        loaded = true;
        return render("Mücadele verileri alınamadı.");
      }
      if (fresh()) podium = ch.error ? null : ch.data || [];
      if (!res.error) rows = res.data || [];
      if (!ch.error && Array.isArray(ch.data) && ch.data[0]) champ = ch.data[0];
      if (daysOpen) await fetchDays(daysOpen);
    }
    if (request!==generation) return;
    loaded = true;
    if (shownSig && shownSig === viewSig()) return;
    render();
  }

  // v302 — Satıra dokununca bu haftanın günlük adımları (açık satır + önbellek).
  let daysOpen = null;
  const daysCache = {};
  const DAY_NAMES = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

  async function fetchDays(ref) {
    if (!group || !ref) return;
    const request = generation;
    const { data, error } = await sb.rpc("challenge_member_days", { p_group: group.group_id, p_ref: ref });
    if (request!==generation) return;
    daysCache[ref] = error ? null : data || [];
  }

  function daysHtml(ref) {
    if (!(ref in daysCache)) return `<div class="ch-days"><span class="ch-muted">Yükleniyor…</span></div>`;
    const list = daysCache[ref];
    if (!list) return `<div class="ch-days"><span class="ch-muted">Günlük adımlar yüklenemedi.</span></div>`;
    const todayIso = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
    const wdNames = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
    return `<div class="ch-days">${list
      .map((d) => {
        const iso = String(d.day_date).slice(0, 10);
        const future = iso > todayIso;
        const wd = wdNames[new Date(`${iso}T12:00:00+03:00`).getDay()] || "";
        const lbl = list.length > 7 ? `${iso.slice(8)} ${wd}` : wd;
        return `<span class="ch-day${iso === todayIso ? " is-today" : ""}"><span class="ch-muted">${lbl}</span><span class="mono">${future ? "–" : fmt(d.day_steps)}</span></span>`;
      })
      .join("")}</div>`;
  }

  async function toggleDays(btn) {
    const ref = btn?.getAttribute("data-ch-ref");
    if (!ref) return;
    if (daysOpen === ref) {
      daysOpen = null;
      render();
      return;
    }
    daysOpen = ref;
    render();
    await fetchDays(ref);
    if (daysOpen === ref) {
      render();
      if (fresh()) root().querySelector(".ch-days")?.scrollIntoView({block:"nearest"});
    }
  }

  const viewSig = () => JSON.stringify([fresh(),ufuk(),draft,podium,podiumPick,resultOpen,shareOpen,rematchOpen,group, rows, champ, showGroup, daysOpen, daysOpen ? daysCache[daysOpen] : null]);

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
          <input id="ch-join-code" class="ch-input mono" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" maxlength="9" placeholder="VA-XXXXXX" value="${esc(pendingCode)}" />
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
        ${group.is_owner ? '<button type="button" class="ch-leave" data-ch-act="delete">Grubu sil</button>' : ''}
      </section>`;
  }

  // v253 — Davet/grup menüsü: Sen ekranındaki satır bileşeni (simge + başlık + açıklama + ›).
  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICON_SHARE = svg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>');
  const ICON_GROUP = svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3.2 2.5 3.6 5.2"/>');
  const ICON_SHIELD = svg('<path d="M12 3l7 3v5c0 4.6-3 8.5-7 10-4-1.5-7-5.4-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>');
  const ICON_WATCH = svg('<rect x="7" y="6" width="10" height="12" rx="2.5"/><path d="M9 6V3h6v3M9 18v3h6v-3"/>');
  const menuItem = (act, icon, title, sub, open) => `<button type="button" class="quick-action-item" data-ch-act="${act}"${open === undefined ? "" : ` aria-expanded="${open}"`}>
      <span class="quick-action-icon" aria-hidden="true">${icon}</span>
      <span class="quick-action-body"><strong>${esc(title)}</strong><span>${esc(sub)}</span></span>
      <span class="quick-action-chevron${open ? " is-open" : ""}" aria-hidden="true">›</span>
    </button>`;

  // v258 — Pist: bir tur = haftalık hedef (70.000 = günde 10.000); hedefi geçen olursa tur onu kapsayacak kadar uzar.
  // ◦ işareti hedef temposu: haftanın geçen kısmına göre bu saatte olunması gereken yer.
  // v294 — Noktalar doğrudan yerlerine çizilir; yalnız son bakıştan beri ilerleyen nokta eski yerinden yenisine kayar.
  const LANE_R = [60, 49, 71]; // şerit yarıçapları (orta, iç, dış)
  const LANE0 = "M170,15 H260 A60,60 0 0 1 260,135 H80 A60,60 0 0 1 80,15 Z";
  // v259 — Haftalık hedef grup başına (kurucu belirler; varsayılan 70.000).
  const goal = () => Number(group?.weekly_goal) || 70000;
  // v260 — haftada en fazla 2 değişiklik (Pazartesi 00:00 TR yenilenir); sunucu doğrular.
  const goalLeft = () => Math.max(0, Number(group?.goal_changes_left ?? 2));
  const DAY = 86400000;

  function roundSpanMs() {
    const rs = group?.round_start || rows[0]?.week_start;
    const re = group?.round_end || rows[0]?.week_end;
    const start = rs ? Date.parse(`${String(rs).slice(0, 10)}T00:00:00+03:00`) : NaN;
    if (!Number.isFinite(start)) return { start: NaN, span: 7 * DAY };
    const end = re ? Date.parse(`${String(re).slice(0, 10)}T23:59:59+03:00`) : NaN;
    const span = Number.isFinite(end) && end >= start ? end - start + 1000 : 7 * DAY;
    return { start, span };
  }

  // Turun geçen kısmı (0–1).
  function weekProgress() {
    const { start, span } = roundSpanMs();
    if (!Number.isFinite(start)) return null;
    return Math.max(0, Math.min(1, (Date.now() - start) / span));
  }

  // Şerit (yarıçap r, merkez y=75) üzerinde oran → nokta; tur başlangıç çizgisinden (x=170) saat yönünde.
  function lanePoint(f, r = 60) {
    const arc = Math.PI * r;
    let d = (((f % 1) + 1) % 1) * (360 + 2 * arc);
    if (d <= 90) return [170 + d, 75 - r];
    d -= 90;
    if (d <= arc) { const a = d / r - Math.PI / 2; return [260 + r * Math.cos(a), 75 + r * Math.sin(a)]; }
    d -= arc;
    if (d <= 180) return [260 - d, 75 + r];
    d -= 180;
    if (d <= arc) { const a = d / r + Math.PI / 2; return [80 + r * Math.cos(a), 75 + r * Math.sin(a)]; }
    return [80 + (d - arc), 75 - r];
  }
  const at = (f, r) => {
    const [x, y] = lanePoint(f, r);
    return `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
  };

  // v294 — Son görülen konumlar (bu cihazda, hafta + kişi başına oran): { w: week_start, f: { member_ref: oran } }.
  const seenKey = () => `va_ch_seen_${uid}`;
  function readSeen(week) {
    try {
      const o = JSON.parse(localStorage.getItem(seenKey()) || "null");
      return o && o.w === week && o.f ? o.f : {}; // yeni hafta: herkes başlangıç çizgisinden
    } catch (_) {
      return {};
    }
  }

  function trackHtml(meIdx) {
    const GOAL = goal();
    const lap = Math.max(GOAL, Math.max(0, ...rows.map((r) => Number(r.steps) || 0)) / 0.95);
    let shown = rows.slice(0, 5);
    if (meIdx >= 5) shown = rows.slice(0, 5).concat(rows[meIdx]);
    else if (rows.length > 5) shown = rows.slice(0, 6);
    const last = [-1, -1, -1]; // her şeritteki son noktanın konumu (oran)
    const placed = [];
    const firstCounts = new Map();
    if (fresh()) {
      for (const x of shown) {
        if (x.is_me) continue;
        const ch = String(x.display_name || "?").trim().charAt(0).toLocaleUpperCase("tr-TR") || "?";
        firstCounts.set(ch, (firstCounts.get(ch) || 0) + 1);
      }
    }
    const leadRef = rows.length > 1 && Number(rows[0]?.steps) > 0 ? rows[0].member_ref : null;
    const dots = shown
      .map((r) => {
        const f = Math.max(0, Math.min(0.95, (Number(r.steps) || 0) / lap));
        let lane = 0;
        while (lane < 2 && last[lane] >= 0 && last[lane] - f < 0.04) lane += 1;
        last[lane] = f;
        let offset = "";
        if (fresh()) {
          lane = 0;
          const [x,y] = lanePoint(f);
          // Gerçek konum sabit kalır. Yalnız yakın etiketleri pist boyunca ayır.
          for (const shift of [0,-1,1,-2,2,-3,3,-4,4,-5,5]) {
            const [u,v] = lanePoint(f+shift*0.036);
            if (placed.some(([a,b])=>Math.hypot(u-a,v-b)<25)) continue;
            placed.push([u,v]);
            if (shift) offset = `<line x2="${u-x}" y2="${v-y}" stroke="currentColor" stroke-opacity=".45" stroke-width="1.5"/><g transform="translate(${u-x} ${v-y})">`;
            break;
          }
        }
        const rawName = String(r.display_name || "?").trim();
        const ch1 = rawName.charAt(0).toLocaleUpperCase("tr-TR") || "?";
        const ch2 = rawName.charAt(1) ? rawName.charAt(1).toLocaleLowerCase("tr-TR") : "";
        const letter = r.is_me ? "S" : (fresh() && (firstCounts.get(ch1) || 0) > 1 && ch2 ? ch1 + ch2 : ch1);
        const isLead = r.member_ref === leadRef;
        const jump = fresh() ? `data-ch-act="days" data-ch-ref="${esc(r.member_ref)}" role="button" tabindex="0" aria-label="${esc(r.is_me?"Sen":r.display_name)} · Günlük adımlar"` : "";
        return `<g ${jump} class="ch-dot${r.is_me ? " is-me" : ""}${isLead ? " is-lead" : ""}" data-ref="${esc(r.member_ref)}" data-f="${f.toFixed(4)}" data-r="${LANE_R[lane]}" transform="${at(f, LANE_R[lane])}">
            ${offset}<circle r="11" /><text y="4" text-anchor="middle">${esc(letter)}</text>${offset?"</g>":""}
          </g>`;
      })
      .reverse() // önde olanlar üstte çizilsin
      .join("");
    const me = rows[meIdx];
    const meF = me ? Math.max(0, Math.min(0.95, (Number(me.steps) || 0) / lap)) : 0;
    const trail = meF > 0 ? `<path class="ch-track-trail" d="${LANE0}" pathLength="100" stroke-dasharray="${Math.max(1.2, meF * 100).toFixed(1)} 100" />` : "";
    let big = "", sub = "";
    if (me && roundMode() === "first_to_goal") {
      const rem = Math.max(0, GOAL - (Number(me.steps) || 0));
      big = fmt(rem);
      sub = rem === 0 ? "HEDEFE ULAŞTIN" : "ADIM KALDI";
    } else if (me && rows.length > 1 && meIdx === 0) {
      big = fmt(me.steps - rows[1].steps);
      sub = "ADIM ÖNDESİN";
    } else if (me && rows.length > 1) {
      big = fmt(rows[0].steps - me.steps);
      sub = "ADIM GERİDESİN";
    } else if (me) {
      big = fmt(me.steps);
      sub = "ADIM BU TUR";
    }
    if (fresh() && roundMode() !== "first_to_goal" && rows.length>1 && big==="0") sub = "ADIMLAR EŞİT";
    const wp = weekProgress();
    const pace = wp == null ? "" : (() => {
      const pf = Math.min(1, (GOAL * wp) / lap);
      if (fresh()) {
        const [x1, y1] = lanePoint(pf, 47);
        const [x2, y2] = lanePoint(pf, 73);
        return `<g class="ch-track-pace-mark"><line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" /><circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3.5" /></g>`;
      }
      const [x, y] = lanePoint(pf);
      return `<circle class="ch-track-pace" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" />`;
    })();
    const legend = fresh() ? "" : shown
      .map((r) => `<span class="${r.is_me ? "is-me" : ""}"><i aria-hidden="true"></i>${r.is_me ? "Sen" : esc(r.display_name)} ${fmt(r.steps)}</span>`)
      .join("") + (pace ? `<span class="is-pace"><i aria-hidden="true"></i>hedef temposu</span>` : "");
    return `<svg class="ch-track" viewBox="${fresh()?"-12 -14 364 180":"0 -8 340 166"}" role="${fresh()?"group":"img"}" aria-label="Pist: ${esc(sub.toLocaleLowerCase("tr-TR"))} ${esc(big)}">
        <path class="ch-track-lane" d="${LANE0}" />
        <path class="ch-track-mid" d="${LANE0}" />
        ${trail}
        <line class="ch-track-start" x1="170" y1="-4" x2="170" y2="34" />
        <rect class="ch-track-flag" x="170" y="-4" width="11" height="7" rx="1.5" />
        ${lap === GOAL ? `<text class="ch-track-sub" x="176" y="44">HEDEF ${fmt(GOAL)}</text>` : ""}
        ${fresh() ? "" : pace}
        <text class="ch-track-big" x="170" y="80" text-anchor="middle">${big}</text>
        <text class="ch-track-sub" x="170" y="98" text-anchor="middle">${sub}</text>
        ${dots}
        ${fresh() ? pace : ""}
      </svg>${fresh() ? "" : `\n      <div class="ch-legend mono">${legend}</div>`}`;
  }

  function freshStatsHtml(meIdx) {
    const wp = weekProgress();
    const { span } = roundSpanMs();
    const spanDays = Math.max(1, Math.round(span / DAY));
    const me = rows[meIdx];
    const GOAL = goal();
    if (!me || wp == null) return "";
    const items = [];
    const target = Math.round(GOAL * wp);
    const diff = (Number(me.steps) || 0) - target;
    const paceSub = diff >= 0 ? (diff === 0 ? "Tempoya ulaştın" : `+${fmt(diff)} öndesin`) : `${fmt(-diff)} kaldı`;
    items.push(`<div class="fc-stat"><span class="fc-stat-k"><i class="fc-pace-dot" aria-hidden="true"></i>Hedef temposu</span><strong>${fmt(target)}</strong><small>${paceSub}</small></div>`);
    if (wp * spanDays >= 1) {
      const proj = (r) => Math.round(((Number(r.steps) || 0) / wp) / 100) * 100;
      const mine = proj(me);
      let projSub = mine >= GOAL ? "Hedefi geçersin" : `Hedefe +${fmt(Math.ceil((GOAL - me.steps) / Math.max(1, Math.ceil((1 - wp) * spanDays))))}/gün`;
      if (meIdx > 0) {
        const lead = proj(rows[0]);
        projSub = mine > lead ? "1.'yi geçersin" : `1. ~${fmt(lead)}`;
      }
      items.push(`<div class="fc-stat"><span class="fc-stat-k">Bitiş tahmini</span><strong>~${fmt(mine)}</strong><small>${projSub}</small></div>`);
    }
    return items.length ? `<div class="fc-stats">${items.join("")}</div>` : "";
  }

  // v258 — Bu tempoyla bitiş tahmini: kendi ve liderin toplam tahmini (yalnız en az bir gün geçtiyse).
  function projHtml(meIdx) {
    const wp = weekProgress();
    const { span } = roundSpanMs();
    const spanDays = Math.max(1, Math.round(span / DAY));
    const me = rows[meIdx];
    if (!me || wp == null || wp * spanDays < 1) return "";
    const proj = (r) => Math.round(((Number(r.steps) || 0) / wp) / 100) * 100;
    const mine = proj(me);
    const GOAL = goal();
    let tail = mine >= GOAL ? " · hedefi geçersin" : ` · hedefe günde +${fmt(Math.ceil((GOAL - me.steps) / Math.max(1, Math.ceil((1 - wp) * spanDays))))} gerek`;
    if (meIdx > 0) {
      const lead = proj(rows[0]);
      tail = mine > lead ? " · bu tempoyla 1.'yi geçersin" : ` · 1. ~${fmt(lead)}`;
    }
    return `<p class="ch-note">Bu tempoyla bitişte ~<strong>${fmt(mine)}</strong> adım${tail}</p>`;
  }

  function endedCardHtml() {
    const top = rows.length
      ? rows.slice(0, 3).map((r, i) => ({ rank: i + 1, display_name: r.display_name, steps: r.steps, is_me: r.is_me }))
      : (podium || []);
    const win = top.find((r) => r.rank === 1);
    const places = [2, 1, 3].map((n) => {
      const r = top.find((x) => x.rank === n);
      return `<div><span>${r?.is_me ? "Sen" : esc(r?.display_name || "—")}</span><b>${r ? fmt(r.steps) : "—"}</b><strong>${n}</strong></div>`;
    }).join("");
    const range = roundRangeLabel();
    const modeTxt = roundMode() === "first_to_goal" ? `Hedefe ilk ulaşan · ${fmt(goal())}` : `En çok adım · ${fmt(goal())}`;
    const rematchHtml = group.is_owner
      ? (rematchOpen
        ? `<div class="fc-rematch-form">
            <label for="ch-rematch-days">Süre</label>
            <select id="ch-rematch-days" class="ch-input">
              <option value="3">3 gün (Sprint)</option>
              <option value="7" selected>1 hafta (7 gün)</option>
              <option value="14">2 hafta (14 gün)</option>
            </select>
            <label for="ch-rematch-mode">Kural</label>
            <select id="ch-rematch-mode" class="ch-input">
              <option value="most_steps"${roundMode() === "most_steps" ? " selected" : ""}>En çok adım</option>
              <option value="first_to_goal"${roundMode() === "first_to_goal" ? " selected" : ""}>Hedefe ilk ulaşan</option>
            </select>
            <label for="ch-rematch-goal">Adım hedefi</label>
            <input id="ch-rematch-goal" class="ch-input mono" type="number" min="10000" max="500000" step="5000" value="${esc(goal())}" />
            <div class="ch-inline">
              <button type="button" class="btn ch-btn fc-rematch-btn" data-ch-act="start_round">Rövanşı başlat</button>
              <button type="button" class="btn ch-btn" data-ch-act="cancel_rematch">Vazgeç</button>
            </div>
          </div>`
        : `<button type="button" class="btn ch-btn fc-rematch-btn" data-ch-act="rematch">Yeni mücadele başlat (Rövanş)</button>${group.auto_renew ? `<p class="ch-note">Pazartesi otomatik yeni tur açık.</p>` : ""}`)
      : (() => {
          const reqBtn = group.rematch_requested_today
            ? `<button type="button" class="btn ch-btn fc-rematch-req-btn" disabled>Yeni tur isteği gönderildi ✓</button>`
            : `<button type="button" class="btn ch-btn fc-rematch-req-btn" data-ch-act="request_rematch">Yeni tur iste</button>`;
          const memberNote = group.auto_renew
            ? "Bu tur tamamlandı. Pazartesi 09:00'da yeni tur otomatik başlar."
            : "Bu tur tamamlandı. Kurucudan yeni tur başlatmasını isteyebilirsin.";
          return `<p class="ch-note">${memberNote}</p>${group.auto_renew ? "" : reqBtn}`;
        })();
    const inGrace = group?.round_status !== "ended";
    const graceNote = inGrace ? `<p class="ch-note fc-grace-note">Sonuçlar saat 09:00'da kesinleşir (geç saat eşitlemeleri bekleniyor).</p>` : "";
    const winPct = win && Number(win.steps) > 0 ? Math.round((Number(win.steps) / Math.max(1, goal())) * 100) : 0;
    return `<section class="card ch-card fc-ended-card">
      <div class="ch-head">
        <span class="hh-attn-label mono">${esc(String(group.name).toLocaleUpperCase("tr-TR"))}</span>
        <span class="ch-status-pill is-ended"><i aria-hidden="true"></i>BİTTİ</span>
      </div>
      <p class="ch-note">${esc(modeTxt)}${range ? ` · ${esc(range)}` : ""}</p>
      <div class="fc-result"><small>FİNAL KÜRSÜSÜ</small>
        ${win && Number(win.steps) > 0 && top.length >= 2
          ? `<span class="fc-crown" aria-hidden="true">👑</span><p class="fc-win">${win.is_me ? "Şampiyon sensin" : esc(win.display_name)}</p>${fmt(win.steps)} adım · Hedefin %${winPct}'i`
          : `<p class="fc-win">Tur tamamlandı</p>En az 2 katılımcı ile kupa verilir`}
        <div class="fc-podium">${places}</div>
      </div>
      ${graceNote}
      ${fresh() && win?.is_me && top.length >= 2 && Number(win.steps) > 0 ? `<button type="button" class="btn ch-btn" data-ch-act="share_win">🏆 Şampiyonluk kartını paylaş</button>` : ""}
      ${rematchHtml}
    </section>`;
  }

  // v294 — Son bakıştan beri ilerleyen noktalar eski yerinden pist boyunca yenisine kayar (rAF; değişiklik yoksa kıpırdamaz).
  function startTrack(el) {
    const dots = [...el.querySelectorAll(".ch-track .ch-dot")];
    const week = rows[0]?.week_start;
    if (!dots.length || !week) return;
    const seen = readSeen(week);
    const now = {};
    const moves = [];
    dots.forEach((g) => {
      const ref = g.getAttribute("data-ref");
      const f1 = Number(g.getAttribute("data-f"));
      now[ref] = f1;
      const f0 = Number.isFinite(seen[ref]) ? seen[ref] : 0;
      if (f1 - f0 > 0.002) moves.push({ g, f0, f1, r: Number(g.getAttribute("data-r")) });
    });
    try {
      localStorage.setItem(seenKey(), JSON.stringify({ w: week, f: now }));
    } catch (_) {}
    if (!moves.length || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    moves.forEach((m) => m.g.setAttribute("transform", at(m.f0, m.r))); // boyamadan önce eski yere
    const t0 = performance.now();
    const DUR = 1100;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / DUR);
      const e = 1 - Math.pow(1 - k, 3); // ease-out
      moves.forEach((m) => m.g.setAttribute("transform", at(m.f0 + (m.f1 - m.f0) * e, m.r)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function groupHtml() {
    const ended = isEnded();
    const meIdx = rows.findIndex((r) => r.is_me);
    const msg = "Yarış için en az bir kişiyi davet et.";
    const endIso = group?.round_end || rows[0]?.week_end;
    const end = endIso ? Date.parse(`${String(endIso).slice(0, 10)}T23:59:59+03:00`) : NaN;
    const daysLeft = Number.isFinite(end) ? Math.max(0, Math.floor((end - Date.now()) / 86400000)) : null;
    const daysRem = daysLeft == null ? null : daysLeft + 1; // bugün dahil kalan gün
    const leftTxt = daysLeft == null ? "" : daysLeft === 0 ? "bugün bitiyor" : `bitişe ${daysLeft} gün`;
    // v250 — Bugünün yıldızı: bugün en çok yürüyen (eşitlikte yıldız yok).
    const todayMax = Math.max(0, ...rows.map((r) => Number(r.today_steps) || 0));
    const starRef = !ended && todayMax > 0 && rows.filter((r) => Number(r.today_steps) === todayMax).length === 1
      ? rows.find((r) => Number(r.today_steps) === todayMax).member_ref
      : null;
    // v256 — Detay: kendi satırımda öndekine yetişmek için gereken günlük fazla adım.
    // v295 — Diğer satırlarda: saat markası · son eşitleme (eskiyse kehribar). Bugünkü adım sağda, haftalık sayının altında.
    const spanDays = Math.max(1, Math.round(roundSpanMs().span / DAY));
    const isRoundChamp = (r, i) => ended && i === 0 && rows.length >= 2 && Number(r.steps) > 0;
    const effectiveTrophies = (r, i) => {
      const baseT = Math.max(0, Number(r.trophies) || 0);
      if (isRoundChamp(r, i)) return group?.round_status !== "ended" ? baseT + 1 : Math.max(1, baseT);
      return baseT;
    };
    const detailLine = (r, i) => {
      if (ended) {
        const avgDay = Math.round((Number(r.steps) || 0) / spanDays);
        const pctGoal = Math.round(((Number(r.steps) || 0) / Math.max(1, goal())) * 100);
        return `${esc(r.device)} · ${fmt(avgDay)}/gün · %${pctGoal}`;
      }
      if (r.is_me && i > 0 && daysRem) {
        const gap = (Number(rows[i - 1].steps) || 0) - (Number(r.steps) || 0) + 1;
        return esc(`${i}.'ye yetişmek için günde\u00a0+${fmt(Math.ceil(gap / daysRem))}`);
      }
      const s = syncLabel(r.last_sync);
      return `${esc(r.device)} · <span class="${s.stale ? "ch-stale" : ""}">${esc(s.txt)}</span>`;
    };
    const champHtml = fresh() || ended ? "" : champ
      ? `<section class="card ch-card ch-champ">
          <span class="ch-champ-cup" aria-hidden="true">🏆</span>
          <span class="ch-champ-txt"><span class="ch-muted mono">ÖNCEKİ TURUN ŞAMPİYONU</span>
          <strong>${champ.is_me ? "Sensin!" : esc(champ.display_name)}</strong><span class="ch-muted">${fmt(champ.steps)} adım</span></span>
        </section>`
      : "";
    const cheerBtn = (r, i) => {
      if (ended || meIdx < 0) return "";
      if (r.is_me) return `<span class="ch-cheer-gap" aria-hidden="true"></span>`; // v296 — sayı diğer satırlarla aynı sütunda
      const poke = i > meIdx; // arkamdakini dürt, öndekini alkışla
      if (r.cheered_today) return `<span class="ch-cheer is-done" title="Bugün gönderdin">✓</span>`;
      return `<button type="button" class="ch-cheer" data-ch-act="cheer" data-ch-ref="${esc(r.member_ref)}" data-ch-kind="${poke ? "poke" : "clap"}"
        aria-label="${poke ? "Dürt: yetiş bakalım" : "Alkışla"}" title="${poke ? "Dürt: yetiş bakalım" : "Alkışla"}">${poke ? "🔥" : "👏"}</button>`;
    };
    const ownerHtml = group.is_owner
      ? `<div class="ch-owner-tools">
          <span class="ch-muted mono">KURUCU ARAÇLARI</span>
          <div class="toggle-row ch-toggle ch-owner-toggle">
            <div class="st-toggle-copy">
              <div class="st-toggle-title">Pazartesi otomatik yeni tur</div>
              <div class="st-toggle-sub">Biten turdan sonra Pazartesi 09:00'da aynı kuralla başlar</div>
            </div>
            <label class="toggle-switch" aria-label="Pazartesi otomatik yeni tur">
              <input id="ch-auto-renew" type="checkbox"${group.auto_renew ? " checked" : ""} data-ch-toggle="auto_renew" />
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="ch-inline">
            <button type="button" class="btn btn-sm ch-btn" data-ch-act="rename">Adı değiştir</button>
            <button type="button" class="btn btn-sm ch-btn" data-ch-act="newcode">Kodu yenile</button>
            ${ended ? "" : `<button type="button" class="btn btn-sm ch-btn" data-ch-act="goal">Hedefi değiştir · ${goalLeft() > 0 ? `${goalLeft()} hak` : "Pazartesi"}</button>`}
            ${ended ? "" : `<button type="button" class="btn btn-sm ch-btn" data-ch-act="end_round">Mücadeleyi bitir</button>`}
          </div>
          ${rows.filter((r) => !r.is_me).map((r) => `<div class="ch-head ch-member"><span>${esc(r.display_name)} <span class="ch-muted">· ${esc(r.device)}</span></span>
            <button type="button" class="ch-kick" data-ch-act="kick" data-ch-ref="${esc(r.member_ref)}" data-ch-name="${esc(r.display_name)}">Çıkar</button></div>`).join("")}
          <button type="button" class="ch-leave" data-ch-act="delete">Grubu sil</button>
        </div>`
      : "";
    const skipBanner = !ended && group.is_skipped
      ? `<section class="card ch-card fc-skip-banner">
          <strong>Bu turu pas geçtin</strong>
          <p class="ch-note">Sıralamada görünmüyorsun. İstediğin an tura geri katılabilirsin.</p>
          <button type="button" class="btn ch-btn" data-ch-act="unskip">Bu tura katıl</button>
        </section>`
      : "";
    const meRow = meIdx >= 0 ? rows[meIdx] : null;
    const progPct = meRow ? Math.min(100, Math.max(0, Math.round((Number(meRow.steps) || 0) / Math.max(1, goal()) * 100))) : 0;
    const horizonProg = ufuk() && meRow
      ? `<div class="ufuk-ch-prog"><div class="ufuk-ch-prog-row"><span><strong>${fmt(meRow.steps)}</strong> / ${fmt(goal())} adım</span><b>%${progPct}</b></div><div class="ufuk-ch-prog-track" aria-hidden="true"><i style="width:${progPct}%"></i></div></div>`
      : "";
    const topCard = ended
      ? endedCardHtml()
      : `<section class="card ch-card${ufuk() ? " ufuk-ch-hero-track" : ""}">
        <div class="ch-head">
          <span class="hh-attn-label mono">${esc(String(group.name).toLocaleUpperCase("tr-TR"))} · ${roundMode() === "first_to_goal" ? "HEDEFE İLK" : "HAFTALIK"}</span>
          <span class="ch-head-right"><span class="ch-status-pill is-live"><i aria-hidden="true"></i>AKTİF</span>${leftTxt ? ` <span class="ch-muted mono">${esc(leftTxt)}</span>` : ""}</span>
        </div>
        ${trackHtml(meIdx)}
        ${horizonProg}
        ${fresh()
          ? `<div class="fc-bar">
              <p class="ch-lead">${rows.length < 2 ? msg : meIdx >= 0 ? `<strong>${meIdx + 1}.</strong> sıradasın · ${rows.length} kişi` : `${rows.length} kişi yarışıyor`}</p>
              <button type="button" class="fc-pill" data-ch-act="result">🏆 Kürsü ›</button>
            </div>
            ${freshStatsHtml(meIdx)}`
          : `<p class="ch-lead">${rows.length < 2 ? msg : meIdx >= 0 ? `<strong>${meIdx + 1}.</strong> sıradasın · ${rows.length} kişi yarışıyor` : `${rows.length} kişi yarışıyor`}</p>
            ${projHtml(meIdx)}`}
      </section>`;
    const skipBtn = ended ? "" : `<button type="button" class="btn btn-sm ch-btn" data-ch-act="${group.is_skipped ? "unskip" : "skip"}">${group.is_skipped ? "Bu tura katıl" : "Bu turu pas geç"}</button>`;
    return `${champHtml}${skipBanner}${topCard}
      <h2 class="ch-h2">${ended ? "FİNAL SIRALAMASI" : "SIRALAMA"}</h2>
      <section class="card ch-list">
        ${rows.length ? rows
          .map(
            (r, i) => {
              const rc = isRoundChamp(r, i);
              const tCount = effectiveTrophies(r, i);
              return `<div class="ch-row${r.is_me ? " is-me" : ""}" data-ch-act="days" data-ch-ref="${esc(r.member_ref)}" role="button" tabindex="0" aria-expanded="${daysOpen === r.member_ref}">
              <span class="ch-pos${i === 0 ? " is-first" : ""}">${i + 1}</span>
              <span class="ch-who"><span class="ch-name">${r.is_me ? "Sen" : esc(r.display_name)}${rc ? ` <span class="ch-badge is-gold" title="Bu turun şampiyonu">🥇</span>` : ""}${r.member_ref === starRef ? ` <span class="ch-star" title="Bugünün yıldızı">⚡</span>` : ""}${tCount > 0 ? ` <span class="ch-badge" title="Kazandığı tur">🏆 ${esc(tCount)}</span>` : ""}${r.is_owner ? ` <span class="ch-badge mono">KURUCU</span>` : ""}</span><span class="ch-muted mono">${detailLine(r, i)}</span></span>
              <span class="ch-num"><span class="ch-steps">${fmt(r.steps)}</span>${rc ? `<span class="ch-today ch-champ-tag">Şampiyon</span>` : (!ended && Number(r.today_steps) > 0 ? `<span class="ch-today mono">bugün +${fmt(r.today_steps)}</span>` : "")}</span>
              ${cheerBtn(r, i)}
            </div>${daysOpen === r.member_ref ? daysHtml(r.member_ref) : ""}`;
            }
          )
          .join("") : `<p class="ch-note" style="padding:12px 14px;margin:0;">Bu turda henüz aktif katılımcı yok.</p>`}
      </section>
      <p class="ch-note">${ended ? "Sonuçlar sabitlendi · 🥇 bu turun şampiyonu, 🏆 toplam kazanılan tur. " : "Öndekini alkışla, arkandakini dürt (kişi başına günde bir). ⚡ bugünün yıldızı, 🏆 kazanılan tur. "}${fresh()?"Günlük döküm için sıraya veya piste dokun.":"Yalnız adın ve saatinden gelen adım sayın paylaşılır."}</p>
      <h2 class="ch-h2">DAVET VE GRUP</h2>
      <div class="me-group-card quick-actions-list ch-menu">
        ${menuItem("invite", ICON_SHARE, "Arkadaş davet et", "WhatsApp, Telegram, SMS… · kod ve link hazır gider")}
        ${menuItem("group", ICON_GROUP, "Grup ayarları", `Kod ${group.invite_code} · ${group.member_count}/20 üye`, showGroup)}
      </div>
      ${
        showGroup
          ? `<section class="card ch-card ch-group">
              <div class="ch-head"><span>Davet kodu</span><strong class="mono ch-code">${esc(group.invite_code)}</strong></div>
              <div class="ch-head"><span>Üye</span><span class="mono">${esc(group.member_count)} / 20</span></div>
              <div class="ch-head"><span>Tur hedefi</span><span class="mono">${fmt(goal())} adım</span></div>
              <div class="toggle-row ch-toggle">
                <div class="st-toggle-copy">
                  <div class="st-toggle-title">Mücadele bildirimleri</div>
                  <div class="st-toggle-sub">Kapalıyken bildirim gelmez, uygulama içinde görürsün</div>
                </div>
                <label class="toggle-switch" aria-label="Mücadele bildirimleri">
                  <input type="checkbox"${(fresh() ? state.settings?.notif_prefs?.challenge : window.VitalArcReminders?.notifPref?.("challenge")) === false ? "" : " checked"} data-notif-pref="challenge" />
                  <span class="toggle-slider"></span>
                </label>
              </div>
              ${skipBtn}
              ${ownerHtml}
              <div class="ch-leave-wrap"><button type="button" class="ch-leave" data-ch-act="leave">Gruptan ayrıl</button></div>
            </section>`
          : ""
      }`;
  }

  function render(errMsg) {
    const el = root();
    if (!el) return;
    shownSig = "";
    if (!uid) {
      el.innerHTML = "";
      return;
    }
    if (!loaded) {
      el.innerHTML = `<p class="ch-note">Yükleniyor…</p>`;
      return;
    }
    if (fresh()) {
      el.innerHTML = errMsg ? `<p class="ch-note">${esc(errMsg)}</p>${button("retry","Tekrar dene")}`
        : !group?.consented ? entryHtml() : resultOpen ? resultHtml() : groupHtml();
      drawPoster();
    } else el.innerHTML = errMsg ? `<p class="ch-note">${esc(errMsg)}</p>` : group ? (group.consented ? groupHtml() : consentHtml()) : emptyHtml();
    if (!errMsg) shownSig = viewSig();
    startTrack(el);
  }

  async function act(kind, btn) {
    if (busy || !sb) return;
    if (fresh()) {
      if (kind==="retry") return load();
      if (kind==="podium_pick") {
        podiumPick = Number(btn?.getAttribute("data-rank")) || 1;
        return render();
      }
      if (kind==="cancel") {
        clearPending();
        draft = null;
        entryNotifTouched = entryNotifVal = false;
        return render();
      }
      if (kind==="preview" || kind==="setup") {
        const create = kind==="setup";
        const input = document.getElementById(create?"ch-new-name":"ch-join-code").value.trim();
        if (create) return input || ufuk() ? preview("create",input) : toast("Grup adını yaz");
        const code = input.toUpperCase().replace(/^VA-/,"");
        if (!/^(?:[A-Z2-9]{4}|[A-Z2-9]{6})$/.test(code)) return toast("Davet kodunu kontrol et");
        return preview("join","VA-"+code);
      }
      if (kind==="enter") {
        if (!draft?.eligible || !document.getElementById("ch-consent")?.checked) return;
        let val = draft.action === "consent" ? group.group_id : draft.value;
        if (draft.action === "create") {
          const nameEl = document.getElementById("ch-create-name");
          if (nameEl) val = nameEl.value.trim();
          if (!val) return toast("Grup adını yaz");
        }
        const request = generation;
        busy = btn.disabled = true;
        const {data,error} = await sb.rpc("challenge_enter",{p_action:draft.action,
          p_value:val,p_consent:true});
        if (request!==generation) return;
        busy = false;
        if (error) {
          render();
          return toast(errText(error));
        }
        const nextNotif = entryNotifTouched && entryNotifVal !== (data === true) ? entryNotifVal : data === true;
        state.settings.notif_prefs = {...state.settings.notif_prefs,challenge:nextNotif};
        document.querySelectorAll('[data-notif-pref="challenge"]').forEach(input=>input.checked=nextNotif);
        if (entryNotifTouched && entryNotifVal !== (data === true)) {
          window.VitalArcReminders?.setNotifPref?.("challenge", entryNotifVal);
        }
        clearPending();
        draft = null;
        entryNotifTouched = entryNotifVal = false;
        return load();
      }
      if (kind==="send") return sendPoster();
      if (["result","race","poster","share_win"].includes(kind)) {
        resultOpen = kind!=="race";
        shareOpen = (kind==="poster" || kind==="share_win") && (kind==="share_win" || !shareOpen) && !!winner()?.is_me;
        return render();
      }
    }
    if (kind === "rematch" || kind === "cancel_rematch") {
      rematchOpen = kind === "rematch";
      return render();
    }
    if (kind === "cheer") return cheer(btn);
    if (kind === "days") return toggleDays(btn);
    if (kind === "group") {
      showGroup = !showGroup;
      render();
      return;
    }
    if (kind === "invite") {
      const text = `VitalArc'ta haftalık adım yarışımıza katıl! 🏃 Grup: ${group.name} · Kod: ${group.invite_code} (yalnız VitalArc üyeleri)\n${JOIN_BASE}${group.invite_code}`;
      // v255 — Tek davet: yerel paylaşım menüsü (APK v1.0.52+, WhatsApp dahil) → Web Share → WhatsApp (eski APK / masaüstü).
      try {
        if (window.VitalArcApp?.shareText && window.VitalArcApp.shareText(text, "VitalArc Mücadele")) return;
        if (navigator.share) {
          await navigator.share({ title: "VitalArc Mücadele", text });
          return;
        }
      } catch (e) {
        if (e?.name === "AbortError") return; // paylaşım kapatıldı
      }
      const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
      if (window.VitalArcApp?.openExternalUrl) {
        if (window.VitalArcApp.openExternalUrl(url)) return;
      } else {
        window.open(url, "_blank", "noopener"); // noopener ile dönüş değeri her zaman null
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        toast("Davet metni kopyalandı");
      } catch (_) {
        toast("Paylaşım açılamadı");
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
      if (!code) return toast("Davet kodunu yaz (ör. VA-7K2Q9M)");
      rpc = () => sb.rpc("challenge_join", { p_code: code, p_consent: true });
    } else if (kind === "create") {
      const name = (document.getElementById("ch-new-name")?.value || "").trim();
      if (!name) return toast("Grup adını yaz");
      rpc = () => sb.rpc("challenge_create", { p_name: name, p_consent: true });
    } else if (kind === "leave") {
      const note = group.is_owner && group.member_count > 1 ? " Kuruculuk gruptaki en eski üyeye geçer." : "";
      if (!window.confirm(`"${group.name}" grubundan ayrılmak istiyor musun?${note}`)) return;
      rpc = () => sb.rpc("challenge_leave", { p_group: group.group_id });
    } else if (kind === "rename") {
      const name = (window.prompt("Yeni grup adı", group.name) || "").trim();
      if (!name || name === group.name) return;
      rpc = () => sb.rpc("challenge_rename", { p_group: group.group_id, p_name: name });
    } else if (kind === "goal") {
      if (goalLeft() < 1) return toast("Bu hafta hedefi 2 kez değiştirdin; Pazartesi yenilenir");
      const raw = window.prompt(`Grubun adım hedefi (10.000–500.000). Bu hafta ${goalLeft()} değişiklik hakkın var; gruptakilere bildirim gider.`, String(goal()));
      if (raw == null) return;
      const val = Math.round(Number(String(raw).replace(/[^\d]/g, "")) / 1000) * 1000;
      if (!(val >= 10000 && val <= 500000)) return toast("Hedef 10.000 ile 500.000 adım arasında olmalı");
      if (val === goal()) return;
      // Değiştirme + üyelere bildirim tek sunucu işlemi (motor v108 challengeSetGoal).
      rpc = async () => {
        try {
          const { data, error } = await sb.functions.invoke("garmin-coach-engine", {
            body: { action: "challengeSetGoal", group_id: group.group_id, goal: val },
          });
          if (error) {
            const j = await error.context?.json?.().catch(() => null);
            return { error: j?.error || error.message || "Hedef değiştirilemedi" };
          }
          return data?.ok ? {} : { error: data?.error || "Hedef değiştirilemedi" };
        } catch (e) {
          return { error: e?.message || "Hedef değiştirilemedi" };
        }
      };
    } else if (kind === "start_round") {
      const durationDays = Number(document.getElementById("ch-rematch-days")?.value || 7);
      const mode = document.getElementById("ch-rematch-mode")?.value === "first_to_goal" ? "first_to_goal" : "most_steps";
      const val = Math.round(Number(document.getElementById("ch-rematch-goal")?.value || 0) / 1000) * 1000;
      if (![3, 7, 14].includes(durationDays)) return toast("Süre 3, 7 veya 14 gün olmalı");
      if (!(val >= 10000 && val <= 500000)) return toast("Hedef 10.000 ile 500.000 adım arasında olmalı");
      rpc = async () => {
        try {
          const { data, error } = await sb.functions.invoke("garmin-coach-engine", {
            body: { action: "challengeStartRound", group_id: group.group_id, duration_days: durationDays, mode, goal: val },
          });
          if (error) {
            const j = await error.context?.json?.().catch(() => null);
            return { error: j?.error || error.message || "Yeni mücadele başlatılamadı" };
          }
          return data?.ok ? {} : { error: data?.error || "Yeni mücadele başlatılamadı" };
        } catch (e) {
          return { error: e?.message || "Yeni mücadele başlatılamadı" };
        }
      };
    } else if (kind === "request_rematch") {
      busy = true;
      if (btn) btn.disabled = true;
      const request = generation;
      let errMsg = "";
      try {
        const { data, error } = await sb.functions.invoke("garmin-coach-engine", {
          body: { action: "challengeRequestRematch", group_id: group.group_id },
        });
        if (error) {
          const j = await error.context?.json?.().catch(() => null);
          errMsg = j?.error || error.message || "İstek gönderilemedi";
        } else if (!data?.ok) errMsg = data?.error || "İstek gönderilemedi";
      } catch (e) {
        errMsg = e?.message || "İstek gönderilemedi";
      }
      if (request !== generation) return;
      busy = false;
      if (errMsg) {
        if (btn) btn.disabled = false;
        return toast(errMsg);
      }
      group.rematch_requested_today = true;
      toast("Kurucuya yeni tur isteği gönderildi");
      render();
      return;
    } else if (kind === "end_round") {
      if (!window.confirm("Mevcut mücadeleyi şimdi bitirmek istiyor musun? Mevcut sıralamaya göre sonuç kesinleşir.")) return;
      rpc = async () => {
        try {
          const { data, error } = await sb.functions.invoke("garmin-coach-engine", {
            body: { action: "challengeEndRound", group_id: group.group_id },
          });
          if (error) {
            const j = await error.context?.json?.().catch(() => null);
            return { error: j?.error || error.message || "Mücadele bitirilemedi" };
          }
          return data?.ok ? {} : { error: data?.error || "Mücadele bitirilemedi" };
        } catch (e) {
          return { error: e?.message || "Mücadele bitirilemedi" };
        }
      };
    } else if (kind === "skip" || kind === "unskip") {
      rpc = () => sb.rpc("challenge_set_round_skip", { p_group: group.group_id, p_skip: kind === "skip" });
    } else if (kind === "newcode") {
      if (!window.confirm("Yeni davet kodu oluşturulsun mu? Eski kod ve eski davet linkleri çalışmaz; gruptakiler etkilenmez.")) return;
      rpc = () => sb.rpc("challenge_new_code", { p_group: group.group_id });
    } else if (kind === "kick") {
      const who = btn?.getAttribute("data-ch-name") || "Bu üye";
      if (!window.confirm(`${who} gruptan çıkarılsın mı? Kod ile yeniden katılabilir; istemiyorsan sonra kodu yenile.`)) return;
      rpc = () => sb.rpc("challenge_kick", { p_group: group.group_id, p_ref: btn?.getAttribute("data-ch-ref") });
    } else if (kind === "delete") {
      const typed = window.prompt(`Grup tüm üyeler için silinecek, kupalar dahil. Onaylamak için grup adını yaz:\n${group.name}`);
      if (typed == null) return;
      if (typed.trim() !== String(group.name).trim()) return toast("Grup adı eşleşmedi; silinmedi");
      rpc = () => sb.rpc("challenge_delete", { p_group: group.group_id });
    } else return;
    busy = true;
    const request = generation;
    const { error } = await rpc();
    if (request!==generation) return;
    busy = false;
    if (error) return toast(errText(error));
    const stayOpen = kind === "rename" || kind === "newcode" || kind === "kick" || kind === "goal";
    showGroup = stayOpen;
    if (kind === "start_round") rematchOpen = false;
    if (kind === "join") clearPending();
    const msgs = {
      consent: "Onaylandı · Sıralamadasın",
      join: "Gruba katıldın",
      create: "Grup kuruldu · Arkadaşlarını davet et",
      leave: "Gruptan ayrıldın",
      rename: "Grup adı değişti",
      newcode: "Yeni davet kodu hazır",
      goal: "Hedef güncellendi · gruba bildirim gitti",
      start_round: "Yeni mücadele başladı!",
      end_round: "Mücadele bitirildi",
      skip: "Bu turu pas geçtin",
      unskip: "Tura katıldın",
      kick: "Üye gruptan çıkarıldı",
      delete: "Grup silindi",
    };
    toast(msgs[kind] || "Tamam");
    await load();
  }

  // v250 — Tezahürat: sunucu (motor) doğrular, günde kişi başına bir; karşı tarafa bildirim gider.
  async function cheer(btn) {
    const ref = btn?.getAttribute("data-ch-ref");
    const kind = btn?.getAttribute("data-ch-kind") === "poke" ? "poke" : "clap";
    if (!ref || !group) return;
    busy = true;
    btn.disabled = true;
    const request = generation;
    // v378 — İyimser: düğme ve mesaj hemen güncellenir; sunucu reddederse geri alınır.
    const row = rows.find((x) => x.member_ref === ref);
    if (row) row.cheered_today = true;
    toast(kind === "poke" ? "🔥 Dürttün · bildirimi gidiyor" : "👏 Alkışın gidiyor");
    render();
    let errMsg = "";
    try {
      const { data, error } = await sb.functions.invoke("garmin-coach-engine", {
        body: { action: "challengeCheer", group_id: group.group_id, member_ref: ref, kind },
      });
      if (error) {
        const j = await error.context?.json?.().catch(() => null);
        errMsg = j?.error || error.message || "Gönderilemedi";
      } else if (!data?.ok) errMsg = data?.error || "Gönderilemedi";
    } catch (e) {
      errMsg = e?.message || "Gönderilemedi";
    }
    if (generation!==request) return;
    busy = false;
    if (errMsg) {
      if (row) row.cheered_today = false;
      render();
      return toast(errMsg);
    }
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("#ch-root [data-ch-act]");
    if (b) act(b.getAttribute("data-ch-act"), b);
  });

  document.addEventListener("change", async ev=>{
    if (ev.target.getAttribute?.("data-ch-toggle") === "auto_renew") {
      if (busy || !sb || !group?.is_owner) return;
      const input = ev.target;
      const nextVal = !!input.checked;
      busy = true;
      const request = generation;
      const { error } = await sb.rpc("challenge_set_auto_renew", { p_group: group.group_id, p_enabled: nextVal });
      if (request !== generation) return;
      busy = false;
      if (error) {
        input.checked = !nextVal;
        return toast(errText(error));
      }
      group.auto_renew = nextVal;
      toast(nextVal ? "Pazartesi otomatik yeni tur açıldı" : "Otomatik yeni tur kapatıldı");
      render();
      return;
    }
    if (ev.target.id === "ch-rematch-days") {
      const g = document.getElementById("ch-rematch-goal");
      const d = Number(ev.target.value);
      if (g && (d === 3 || d === 7 || d === 14)) g.value = String(d * 10000);
    }
    if (!fresh()) return;
    if (["fc-steps","fc-goal","fc-week"].includes(ev.target.id)) drawPoster();
    if (ev.target.id==="ch-entry-notif") {
      entryNotifTouched = true;
      entryNotifVal = !!ev.target.checked;
    }
    if (ev.target.id==="ch-consent") {
      const enter = root().querySelector('[data-ch-act="enter"]');
      if (enter) enter.disabled = busy || !ev.target.checked;
    }
  });
  document.addEventListener("keydown", ev=>{
    if (!fresh() || !ev.target.matches?.('#ch-root [data-ch-act="days"]') || !["Enter"," "].includes(ev.key)) return;
    ev.preventDefault();
    act("days",ev.target);
  });

  function initForUser(auth, client) {
    resetView();
    sb = client || null;
    uid = auth?.authenticated ? auth.userId : null;
    group = null;
    rows = [];
    champ = null;
    loaded = false;
    if (document.getElementById("tab-challenge")?.classList.contains("active")) load();
    else if (uid && pendingCode) {
      // Sayfa yüklemesi başına bir kez açılır; kod katılınca (clearPending) ya da süresi dolunca silinir.
      setTimeout(() => document.querySelector('[data-tab="challenge"]')?.click(), 0);
    }
  }

  // Sekme her açıldığında sıralama yenilenir (ör. eşitlemeden sonra).
  function open() {
    if (fresh()) {
      if (busy) return;
      loaded = false;
      draft = null;
      resultOpen = shareOpen = rematchOpen = false;
    }
    render();
    load();
  }

  // v254 — Uygulama açıkken davet linkine dokunulursa (APK onNewIntent): Mücadele açılır, kod hazır gelir.
  function joinFromLink(code) {
    const c = String(code || "").trim().toUpperCase();
    if (!/^VA-(?:[A-Z2-9]{4}|[A-Z2-9]{6})$/.test(c)) return;
    try {
      window.VitalArcApp?.takePendingJoinCode?.();
      savePending(c);
    } catch (_) {}
    pendingCode = c;
    if (!uid) return;
    if (document.getElementById("tab-challenge")?.classList.contains("active")) open();
    else document.querySelector('[data-tab="challenge"]')?.click();
  }

  function back() {
    if (!fresh()) return false;
    if (busy) return true;
    if (shareOpen) shareOpen = false;
    else if (resultOpen) resultOpen = false;
    else if (rematchOpen) rematchOpen = false;
    else if (showGroup) showGroup = false;
    else if (daysOpen) daysOpen = null;
    else if (draft && !group) {
      draft = null;
      clearPending();
    } else return false;
    render();
    return true;
  }

  function changeFamily() {
    resetView();
    loaded = false;
    if (document.getElementById("tab-challenge")?.classList.contains("active")) open();
  }
  // v372 — Telefon bildirimindeki "Geri dürt" / "Alkışla": uygulama açılınca tezahürat gönderilir (sunucu doğrular, günde bir).
  async function cheerFromNotif(groupId, ref, kind) {
    if (!sb || !groupId || !ref) return;
    const k = kind === "poke" ? "poke" : "clap";
    let errMsg = "";
    try {
      const { data, error } = await sb.functions.invoke("garmin-coach-engine", {
        body: { action: "challengeCheer", group_id: groupId, member_ref: ref, kind: k },
      });
      if (error) {
        const j = await error.context?.json?.().catch(() => null);
        errMsg = j?.error || error.message || "Gönderilemedi";
      } else if (!data?.ok) errMsg = data?.error || "Gönderilemedi";
    } catch (e) {
      errMsg = e?.message || "Gönderilemedi";
    }
    toast(errMsg || (k === "poke" ? "🔥 Geri dürttün · bildirimi gitti" : "👏 Alkışın gitti"));
  }

  window.VitalArcChallenge = { initForUser, open, joinFromLink, changeFamily, back, cheerFromNotif };
})();
