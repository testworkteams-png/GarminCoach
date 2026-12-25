(function () {
  "use strict";

  const SUPABASE_URL = "https://htooqswstuuzslvrgxsx.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_5_1RDXV8unnW9ttkHEA_HQ_n8fJrt4I";
  const PARSE_URL = `${SUPABASE_URL}/functions/v1/parse-lab-report`;
  const NOTIF_BASE_ID = 303000; // 303000..303999 reserved for medication reminders

  const KIND_META = {
    medication: { icon: "💊", label: "İlaç" },
    supplement: { icon: "🧴", label: "Takviye" },
    vitamin: { icon: "🍊", label: "Vitamin" },
  };

  const PRESETS = {
    d3: { name: "D3 Vitamini", kind: "vitamin", dose: "2000 IU", purpose: "Vitamin D Desteği", times: "09:00", notes: "Kahvaltı sonrası tok karnına" },
    folat: { name: "Folat (B9)", kind: "vitamin", dose: "400 mcg", purpose: "Folat Desteği", times: "09:00", notes: "Sabah öğünü ile" },
    b12: { name: "Vitamin B12", kind: "vitamin", dose: "1000 mcg", purpose: "B12 Desteği", times: "09:00", notes: "Dil altı veya sabah" },
    mag: { name: "Magnezyum Glisinat", kind: "supplement", dose: "400 mg", purpose: "Kas & Uyku Desteği", times: "22:00", notes: "Uyumadan 1 saat önce" },
    omega3: { name: "Omega-3 (EPA/DHA)", kind: "supplement", dose: "1000 mg", purpose: "Kalp & Toparlanma", times: "13:00", notes: "Ana öğünle tok karnına" },
    demir: { name: "Demir", kind: "supplement", dose: "1 tablet", purpose: "Demir & Ferritin Desteği", times: "08:00", notes: "Aç karnına, kahveden ayrı" },
  };

  const st = {
    auth: null,
    sb: null,
    meds: [],
    logs: [], // son 30 gün + gelecek gün kontrolü
    selectedDate: null,
    editingId: null,
    scanDrafts: [],
    scanning: false,
    scanCancelled: false,
    scanAbortCtrl: null,
    togglingKeys: new Set(),
    listenerAttached: false,
    progTimer: null,
    progVal: 0,
    catalog: null,
    catalogLoading: false,
    catalogUndoPrev: null,
    catalogUndoPicked: null,
  };

  const TR_WEEKDAY_FMT = new Intl.DateTimeFormat("tr-TR", { weekday: "short" });

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(msg) {
    if (typeof window.showToast === "function") window.showToast(msg);
  }

  function ymd(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function todayStr() {
    return ymd(new Date());
  }

  function addDays(dateStr, days) {
    const [y, m, d] = String(dateStr || todayStr()).split("-").map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    dt.setDate(dt.getDate() + Number(days || 0));
    return ymd(dt);
  }

  function fmtDateTr(dateStr) {
    if (!dateStr) return "";
    const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : esc(String(dateStr));
  }

  function calcEndDate(startDate, durationDays) {
    const dur = Number(durationDays);
    if (!startDate || !Number.isFinite(dur) || dur < 1) return null;
    return addDays(startDate, Math.round(dur) - 1);
  }

  function isTaken(medId, date, slot) {
    return st.logs.some((l) => l.medication_id === medId && l.log_date === date && l.time_slot === slot);
  }

  function activeMeds() {
    return st.meds.filter((m) => m.active !== false);
  }

  function doseAt(m, slot) {
    return !m.as_needed && m.half_tablet_times?.includes(slot) ? "½ tablet" : m.dose;
  }

  function renderHalves(selected) {
    const host = document.getElementById("med-halves");
    const active = selected || [...host.querySelectorAll(":checked")].map(el => el.value);
    const times = parseTimes(document.getElementById("med-times").value) || [];
    const tablet = /tablet/i.test(document.getElementById("med-dose").value);
    host.innerHTML = !tablet || document.getElementById("med-as-needed").checked || !times.length ? "" :
      "Yarım tablet olarak kaydedilen saatler" + times.map(t => `<label class="med-check-row"><input type="checkbox" value="${esc(t)}" ${active.includes(t) ? "checked" : ""}>${esc(t)} · ½ tablet</label>`).join("");
  }
  for (const id of ["med-times","med-dose","med-as-needed"]) {
    document.getElementById(id).addEventListener("change", () => renderHalves());
  }

  function slotsOf(m) {
    return Array.isArray(m.times) && m.times.length ? [...m.times].sort() : ["09:00"];
  }

  function isMedScheduledOn(m, dateStr) {
    if (m.active === false || m.as_needed) return false;
    if (m.start_date && m.start_date > dateStr) return false;
    const effEnd = m.end_date || calcEndDate(m.start_date, m.duration_days);
    if (effEnd && effEnd < dateStr) return false;
    return true;
  }

  function slotsForDate(dateStr) {
    const rows = [];
    activeMeds().forEach((m) => {
      if (!isMedScheduledOn(m, dateStr)) return;
      slotsOf(m).forEach((slot) => rows.push({ med: m, slot, taken: isTaken(m.id, dateStr, slot) }));
    });
    rows.sort((a, b) => a.slot.localeCompare(b.slot) || a.med.name.localeCompare(b.med.name, "tr"));
    return rows;
  }

  function historyForDate(day) {
    const rows = slotsForDate(day).filter(r=>!r.taken).map(r=>({name:r.med.name,slot:r.slot,taken:false}));
    for (const log of st.logs.filter(l=>l.log_date===day)) {
      const med = st.meds.find(m=>m.id===log.medication_id);
      rows.push({name:med?.name || "Ürün",slot:log.time_slot==="PRN"?"Gerektiğinde":log.time_slot,dose:log.dose_snapshot,taken:true});
    }
    return rows.sort((a,b)=>a.slot.localeCompare(b.slot));
  }

  function nowHHMM() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  async function getToken() {
    let token = st.auth?.accessToken || null;
    try {
      const { data } = await st.sb.auth.getSession();
      if (data?.session?.access_token) token = data.session.access_token;
    } catch (_) {}
    return token;
  }

  // ---------- Render: Selected Day & PRN ----------
  function renderToday() {
    try {
      window.VitalArcWidgets?.refresh?.();
      window.VitalArcUfuk?.hydration?.();
      // v589 — Doz nereden işaretlenirse işaretlensin Bugün'ün planı ve ilaç kutusu aynı anda yenilenir.
      window.VitalArcTodaySteps?.render?.();
      window.VitalArcOnboarding?.redrawMeds?.();
    } catch (_) {}
    const listEl = document.getElementById("med-today-list");
    const badgeEl = document.getElementById("med-today-badge");
    const segBadge = document.getElementById("health-seg-med-badge");
    const dayTitleEl = document.getElementById("med-selected-day-title");
    const prnWrap = document.getElementById("med-prn-wrap");
    const prnList = document.getElementById("med-prn-list");
    if (!listEl) return;

    const today = todayStr();
    st.drawnDay = today;
    const selDate = st.selectedDate || today;
    st.selectedDate = selDate;
    const isToday = selDate === today;
    const isFuture = selDate > today;

    if (dayTitleEl) {
      dayTitleEl.textContent = isToday
        ? `Bugünün Planı (${fmtDateTr(selDate)})`
        : `${fmtDateTr(selDate)} Planı${isFuture ? " (Yaklaşan)" : ""}`;
    }

    if (!st.auth?.authenticated) {
      listEl.innerHTML = `<div class="auth-hint-box">Giriş yaptıktan sonra ilaç ve takviye takibini kullanabilirsin.</div>`;
      if (prnWrap) prnWrap.classList.add("hidden");
      if (badgeEl) { badgeEl.className = "badge badge-info mono"; badgeEl.textContent = "--"; }
      if (segBadge) { segBadge.className = "health-seg-badge mono"; segBadge.textContent = "—"; }
      return;
    }

    const rows = slotsForDate(selDate);
    const done = rows.filter((r) => r.taken).length;
    if (badgeEl) {
      badgeEl.textContent = rows.length ? `${done}/${rows.length}` : "Boş";
      badgeEl.className = `badge mono ${!rows.length ? "badge-info" : done === rows.length ? "badge-ok" : "badge-warn"}`;
    }
    if (segBadge) {
      segBadge.textContent = rows.length ? `${done}/${rows.length}` : "—";
      segBadge.className = `health-seg-badge mono ${!rows.length ? "" : done === rows.length ? "is-ok" : "is-warn"}`;
    }

    if (!rows.length) {
      listEl.innerHTML = `<div class="auth-hint-box">${isToday ? "Bugün için düzenli ilaç/takviye yok. Etiket Tara veya Ekle ile ekle." : "Bu tarih için planlı doz yok."}</div>`;
    } else {
      const now = nowHHMM();
      const groups = [
        { title: "Sabah", items: rows.filter((r) => r.slot < "12:00") },
        { title: "Öğle", items: rows.filter((r) => r.slot >= "12:00" && r.slot < "18:00") },
        { title: "Akşam", items: rows.filter((r) => r.slot >= "18:00") },
      ].filter((g) => g.items.length > 0);

      const renderMedRow = (r) => {
        const meta = KIND_META[r.med.kind] || KIND_META.supplement;
        const late = isToday && !r.taken && r.slot < now;
        const timeText = late ? `Gecikti · ${esc(r.slot)}` : esc(r.slot);
        const rLeft = stockLeft(r.med);
        const rDays = stockDaysLeft(r.med, rLeft);
        const lowTxt = rDays !== null && rDays <= 7 ? ` · <em class="med-stock-low">Kutuda ${fmtQty(rLeft)} kaldı</em>` : "";
        return `
        <div class="med-row ${r.taken ? "taken" : ""} ${late ? "late" : ""}">
          <button type="button" class="med-check" ${isFuture ? "disabled title='Gelecek tarih işaretlenemez'" : ""} aria-label="${r.taken ? "Geri al" : "Aldım"}"
            data-med-action="toggle-taken" data-med-id="${esc(r.med.id)}" data-med-slot="${esc(r.slot)}">${r.taken ? "✓" : ""}</button>
          <div class="med-row-body">
            <strong>${esc(r.med.name)}</strong>
            <span>${esc(doseAt(r.med,r.slot) || meta.label)}${lowTxt}</span>
          </div>
          <span class="mono med-time ${late ? "is-late" : ""}">${timeText}</span>
        </div>`;
      };

      listEl.innerHTML = groups
        .map((g) => `<div class="med-period-group"><div class="med-period-head">${g.title}</div><div class="med-period-rows">${g.items.map(renderMedRow).join("")}</div></div>`)
        .join("");
    }

    const prnMeds = activeMeds().filter((m) => m.as_needed && (!m.start_date || m.start_date <= selDate) && (!m.end_date || m.end_date >= selDate));
    if (prnWrap && prnList) {
      prnWrap.classList.toggle("hidden", !prnMeds.length);
      prnList.innerHTML = prnMeds
        .map((m) => {
          const takenPrn = isTaken(m.id, selDate, "PRN");
          return `
          <div class="med-row ${takenPrn ? "taken" : ""}">
            <button type="button" class="med-check" ${isFuture ? "disabled" : ""} aria-label="${takenPrn ? "Geri al" : "Aldım"}"
              data-med-action="toggle-taken" data-med-id="${esc(m.id)}" data-med-slot="PRN">${takenPrn ? "✓" : ""}</button>
            <div class="med-row-body">
              <strong>${esc(m.name)}</strong>
              <span>${esc(m.dose || "Gerektiğinde")}</span>
            </div>
            <span class="badge badge-info" style="font-size:10px;">Gerektiğinde</span>
          </div>`;
        })
        .join("");
    }
  }

  function renderWeek() {
    const el = document.getElementById("med-week-strip");
    const sumEl = document.getElementById("med-adherence");
    if (!el) return;

    const today = todayStr();
    const selDate = st.selectedDate || today;
    const days = [];
    for (let offset = -4; offset <= 2; offset++) {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      days.push(d);
    }

    let plannedPastToday = 0;
    let takenPastToday = 0;
    const cells = days.map((d) => {
      const ds = ymd(d);
      const dayRows = slotsForDate(ds);
      const p = dayRows.length;
      const t = dayRows.filter((r) => r.taken).length;
      if (ds <= today) {
        plannedPastToday += p;
        takenPastToday += t;
      }
      const isFuture = ds > today;
      const pct = p ? Math.round((t / p) * 100) : null;
      const cls = isFuture ? "future" : pct === null ? "none" : pct >= 100 ? "full" : pct > 0 ? "part" : "miss";
      const selCls = ds === selDate ? "selected" : "";
      const wd = TR_WEEKDAY_FMT.format(d);
      const numDay = d.getDate();
      const valTxt = isFuture ? (p ? `${p} doz` : "–") : (pct === null ? "–" : `%${pct}`);
      return `<button type="button" class="med-day ${cls} ${selCls}" data-med-action="select-date" data-med-date="${esc(ds)}" title="${fmtDateTr(ds)}: ${t}/${p}"><span>${esc(wd)}</span> <span>${numDay}</span><b>${valTxt}</b></button>`;
    });

    el.innerHTML = cells.join("");
    if (sumEl) {
      sumEl.textContent = plannedPastToday
        ? `Son 5 gün uyum: %${Math.round((takenPastToday / plannedPastToday) * 100)} (${takenPastToday}/${plannedPastToday})`
        : "Günlere dokunarak ilaç planını görüntüle";
    }
  }

  function renderList() {
    const el = document.getElementById("med-list");
    const countEl = document.getElementById("med-count");
    if (!el) return;
    if (countEl) countEl.textContent = `${st.meds.length} kayıt`;
    if (!st.meds.length) {
      el.innerHTML = `<div class="auth-hint-box">Henüz ilaç veya takviye eklenmedi.</div>`;
      return;
    }
    el.innerHTML = st.meds
      .map((m) => {
        const meta = KIND_META[m.kind] || KIND_META.supplement;
        const remOn = m.reminder_enabled !== false && !m.as_needed;
        const effEnd = m.end_date || calcEndDate(m.start_date, m.duration_days);
        const slotTxt = m.as_needed ? "Gerektiğinde" : slotsOf(m).map(t => esc(t)+(m.half_tablet_times?.includes(t) ? " · ½ tablet" : "")).join(", ");
        const durChip = effEnd ? `<span class="med-meta-chip">${fmtDateTr(m.start_date || todayStr())}–${fmtDateTr(effEnd)}</span>` : "";
        const doseChip = m.dose ? `<span class="med-meta-chip">${esc(m.dose)}</span>` : "";
        const purpChip = m.purpose ? `<span class="med-meta-chip">${esc(m.purpose)}</span>` : "";
        const left = stockLeft(m);
        const daysLeft = stockDaysLeft(m, left);
        const stockChip = left === null ? "" : `<span class="med-meta-chip ${daysLeft !== null && daysLeft <= 7 ? "is-low" : ""}">Kutuda ${fmtQty(left)}${daysLeft !== null ? ` · ${daysLeft} gün` : ""}</span>`;
        const remBtn = !m.as_needed
          ? `<button type="button" class="btn btn-sm med-rem-btn ${remOn ? "on" : ""}" data-med-action="toggle-reminder" data-med-id="${esc(m.id)}" title="${remOn ? "Hatırlatıcıyı kapat" : "Hatırlatıcıyı aç"}">${remOn ? "Bildirim Açık" : "Bildirim Kapalı"}</button>`
          : "";
        return `
        <div class="med-item ${m.active === false ? "inactive" : ""}">
          <div class="med-item-top">
            <strong class="med-item-name">${esc(m.name)}</strong>
            <span class="badge badge-info" style="white-space:nowrap; flex-shrink:0;">${esc(meta.label)}</span>
          </div>
          <div class="med-meta-chips">
            <span class="med-meta-chip">${slotTxt}</span>
            ${doseChip}
            ${purpChip}
            ${stockChip}
            ${durChip}
          </div>
          ${m.notes ? `<div class="med-item-note">${esc(m.notes)}</div>` : ""}
          <div class="med-item-foot">
            <div class="med-foot-left">
              ${remBtn}
              <button type="button" class="btn btn-sm" data-med-action="export-ics" data-med-id="${esc(m.id)}" title="Telefon Takvimine Ekle (.ics)">Takvim</button>
            </div>
            <div class="med-foot-right">
              <button type="button" class="btn btn-sm" data-med-action="toggle-active" data-med-id="${esc(m.id)}" title="${m.active === false ? "Başlat" : "Durdur"}">${m.active === false ? "Başlat" : "Duraklat"}</button>
              <button type="button" class="btn btn-sm" data-med-action="edit-med" data-med-id="${esc(m.id)}" title="Düzenle">Düzenle</button>
              <button type="button" class="btn btn-sm" data-med-action="delete-med" data-med-id="${esc(m.id)}" title="Sil">Sil</button>
            </div>
          </div>
        </div>`;
      })
      .join("");
  }

  function renderAll() {
    renderToday();
    renderWeek();
    renderList();
  }
  // v590 — Uygulama ertesi gün öne gelince dünün işaretleri bugünmüş gibi durmaz: liste, plan ve ilaç kutusu yeni güne geçer.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !st.loaded || st.drawnDay === todayStr()) return;
    st.selectedDate = todayStr();
    renderAll();
  });

  async function refresh() {
    if (!st.sb || !st.auth?.userId) return;
    const uid = st.auth.userId;
    const since = new Date();
    since.setDate(since.getDate() - 30);
    const medRes = await st.sb.from("medications").select("*").eq("user_id", uid).order("created_at", { ascending: true }).limit(200);
    // Kutu takibi olan ilaçlar için kayıtlar adet girildiği günden itibaren gerekir.
    (medRes.data || []).forEach((m) => {
      if (m.stock_set_at && new Date(m.stock_set_at) < since) since.setTime(new Date(m.stock_set_at).getTime());
    });
    const logRes = await st.sb.from("medication_logs").select("*").eq("user_id", uid).gte("log_date", ymd(since)).limit(3000);
    if (st.auth?.userId !== uid) return;
    st.loaded = !medRes.error && !logRes.error;
    if (medRes.error) {
      toast("İlaç listesi alınamadı: " + medRes.error.message);
    } else {
      st.meds = medRes.data || [];
    }
    if (!logRes.error) st.logs = logRes.data || [];
    renderAll();
    syncReminders();
  }

  async function toggleTaken(medId, slot) {
    if (!st.sb || !st.auth?.userId) return;
    const date = st.selectedDate || todayStr();
    if (date > todayStr()) return toast("Gelecek tarih için işaretleme yapılamaz.");
    const lockKey = `${medId}_${date}_${slot}`;
    if (st.togglingKeys.has(lockKey)) return;
    st.togglingKeys.add(lockKey);
    try {
      const existing = st.logs.find((l) => l.medication_id === medId && l.log_date === date && l.time_slot === slot);
      if (existing) {
        const { error } = await st.sb.from("medication_logs").delete().eq("id", existing.id).eq("user_id", st.auth.userId);
        if (error) return toast("Geri alınamadı: " + error.message);
        st.logs = st.logs.filter((l) => l.id !== existing.id);
      } else {
        const med = st.meds.find(m=>m.id===medId);
        if ((!med || (slot==="PRN" ? !med.as_needed : !isMedScheduledOn(med,date) || !slotsOf(med).includes(slot)))) {
          return toast("Plan değişti. Güncel saati kontrol et.");
        }
        const { data, error } = await st.sb
          .from("medication_logs")
          .insert({ user_id: st.auth.userId, medication_id: medId, log_date: date, time_slot: slot,
            dose_snapshot:doseAt(med,slot) || null })
          .select()
          .single();
        if (error) return toast("Kaydedilemedi: " + error.message);
        st.logs.push(data);
        if (date === todayStr() && slot !== "PRN") {
          try { window.GarminNativeNotif?.cancelMedSnooze?.(medId, slot); } catch (_) {}
        }
        toast("✓ Alındı olarak işaretlendi");
      }
      renderToday();
      renderWeek();
      syncReminders();
    } finally {
      st.togglingKeys.delete(lockKey);
    }
  }

  async function toggleActive(id) {
    if (!st.sb || !st.auth?.userId) return;
    const m = st.meds.find((x) => x.id === id);
    if (!m) return;
    const next = m.active === false;
    const { error } = await st.sb.from("medications").update({ active: next }).eq("id", id).eq("user_id", st.auth.userId);
    if (error) return toast("Güncellenemedi: " + error.message);
    m.active = next;
    renderAll();
    syncReminders();
  }

  async function toggleReminder(id) {
    if (!st.sb || !st.auth?.userId) return;
    const m = st.meds.find((x) => x.id === id);
    if (!m) return;
    const next = m.reminder_enabled === false;
    const { error } = await st.sb.from("medications").update({ reminder_enabled: next }).eq("id", id).eq("user_id", st.auth.userId);
    if (error) return toast("Güncellenemedi: " + error.message);
    m.reminder_enabled = next;
    renderList();
    syncReminders();
    toast(next ? `🔔 ${m.name} hatırlatıcısı açıldı` : `🔕 ${m.name} hatırlatıcısı kapatıldı`);
  }

  async function removeMed(id) {
    if (!st.sb || !st.auth?.userId) return;
    const m = st.meds.find((x) => x.id === id);
    if (!m || !(await VitalArcConfirm({ title: "İlaç silinsin mi?", body: `"${m.name}" ve tüm geçmiş kayıtları silinir.`, action: "Sil", danger: true }))) return;
    const { error } = await st.sb.from("medications").delete().eq("id", id).eq("user_id", st.auth.userId);
    if (error) return toast("Silinemedi: " + error.message);
    st.meds = st.meds.filter((x) => x.id !== id);
    st.logs = st.logs.filter((l) => l.medication_id !== id);
    renderAll();
    syncReminders();
  }

  function setVal(id, v) {
    const el = document.getElementById(id);
    if (el) el.value = v;
  }

  function setChecked(id, v) {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(v);
  }

  function trFold(s) {
    return String(s || "")
      .replace(/İ/g, "i")
      .replace(/I/g, "i")
      .replace(/ı/g, "i")
      .replace(/Ş/g, "s")
      .replace(/ş/g, "s")
      .replace(/Ğ/g, "g")
      .replace(/ğ/g, "g")
      .replace(/Ü/g, "u")
      .replace(/ü/g, "u")
      .replace(/Ö/g, "o")
      .replace(/ö/g, "o")
      .replace(/Ç/g, "c")
      .replace(/ç/g, "c")
      .replace(/\u0307/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function formatCatalogDate(iso) {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
  }

  function clearCatalogSuggest() {
    const box = document.getElementById("med-catalog-suggest");
    if (!box) return;
    box.classList.add("hidden");
    box.replaceChildren();
    st.catalogUndoPrev = null;
    st.catalogUndoPicked = null;
  }

  function ensureMedCatalog() {
    if (st.catalog || st.catalogLoading) return;
    st.catalogLoading = true;
    fetch("./vendor/tr-meds-catalog.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.items) && data.items.length) {
          st.catalog = {
            updated: formatCatalogDate(data.updated),
            items: data.items.map((pair) => {
              const name = String(pair?.[0] || "").trim();
              const code = String(pair?.[1] || "").trim();
              return { name, code, key: trFold(name) };
            }),
          };
          const input = document.getElementById("med-name");
          if (input && document.getElementById("med-modal")?.classList.contains("open") && input.value.trim().length >= 2) {
            renderMedCatalogSuggest(input.value);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        st.catalogLoading = false;
      });
  }

  function lookupMedCatalog(rawQuery) {
    if (!st.catalog?.items?.length) return [];
    const trimmed = String(rawQuery || "").trim();
    if (/^\d{6,14}$/.test(trimmed)) {
      const exact = [];
      const prefix = [];
      for (const item of st.catalog.items) {
        if (!item.code) continue;
        if (item.code === trimmed) exact.push(item);
        else if (item.code.startsWith(trimmed)) prefix.push(item);
        if (exact.length >= 6) break;
      }
      return exact.concat(prefix).slice(0, 6);
    }
    const q = trFold(trimmed);
    if (q.length < 2) return [];
    const starts = [];
    const wordStarts = [];
    const contains = [];
    const wq = " " + q;
    for (const item of st.catalog.items) {
      if (item.key.startsWith(q)) starts.push(item);
      else if (item.key.includes(wq)) wordStarts.push(item);
      else if (item.key.includes(q)) contains.push(item);
      if (starts.length >= 8) break;
    }
    return starts.concat(wordStarts, contains).slice(0, 8);
  }

  function renderMedCatalogSuggest(rawQuery) {
    const box = document.getElementById("med-catalog-suggest");
    if (!box) return;
    st.catalogUndoPrev = null;
    st.catalogUndoPicked = null;
    const trimmed = String(rawQuery || "").trim();
    const isBarcode = /^\d{6,14}$/.test(trimmed);
    if (!st.catalog?.items?.length || (!isBarcode && trFold(trimmed).length < 2)) {
      box.classList.add("hidden");
      box.replaceChildren();
      return;
    }
    const matches = lookupMedCatalog(trimmed);
    box.replaceChildren();
    const head = document.createElement("div");
    head.className = "med-cat-head";
    head.textContent = matches.length
      ? `TİTCK Aktif Ürünler${st.catalog.updated ? ` (${st.catalog.updated})` : ""} · Ürünü kutudan doğrula`
      : "TİTCK listesinde eşleşme yok · Elle devam edebilirsin";
    box.appendChild(head);
    for (const item of matches) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "med-cat-item";
      btn.setAttribute("role", "option");
      btn.setAttribute("data-med-cat-pick", item.name);
      const nameSpan = document.createElement("span");
      nameSpan.className = "med-cat-name";
      nameSpan.textContent = item.name;
      btn.appendChild(nameSpan);
      if (item.code) {
        const codeSpan = document.createElement("span");
        codeSpan.className = "med-cat-code";
        codeSpan.textContent = `…${item.code.slice(-4)}`;
        btn.appendChild(codeSpan);
      }
      box.appendChild(btn);
    }
    box.classList.remove("hidden");
  }

  function openModal(id) {
    if (!st.auth?.authenticated) return toast("Önce giriş yapmalısın.");
    window.closeQuickAddSheet?.();
    const m = id ? st.meds.find((x) => x.id === id) : null;
    st.editingId = m ? m.id : null;
    setVal("med-name", m?.name || "");
    setVal("med-dose", m?.dose || "");
    setVal("med-kind", m?.kind || "medication");
    setVal("med-purpose", m?.purpose || "");
    setVal("med-times", m ? slotsOf(m).join(", ") : "09:00");
    setVal("med-start-date", m?.start_date || todayStr());
    setVal("med-duration", m?.duration_days ?? "");
    setVal("med-notes", m?.notes || "");
    const left = m ? stockLeft(m) : null;
    st.stockShown = left === null ? "" : fmtQty(left);
    setVal("med-stock", st.stockShown);
    setChecked("med-as-needed", m?.as_needed);
    renderHalves(m?.half_tablet_times || []);
    setChecked("med-reminder", m ? m.reminder_enabled !== false : true);
    const t = document.getElementById("med-modal-title");
    if (t) t.textContent = m ? "İlaç / Takviye Düzenle" : "İlaç / Takviye Ekle";
    const scanRow = document.getElementById("med-scan-row");
    if (scanRow) scanRow.hidden = !!m; // v375 — düzenlemede etiket okuma satırı yok
    clearCatalogSuggest();
    ensureMedCatalog();
    document.getElementById("med-modal")?.classList.add("open");
  }

  function closeModal() {
    document.getElementById("med-modal")?.classList.remove("open");
    clearCatalogSuggest();
    st.editingId = null;
  }

  function applyPreset(key) {
    const p = PRESETS[key];
    if (!p) return;
    setVal("med-name", p.name);
    clearCatalogSuggest();
    setVal("med-kind", p.kind);
    setVal("med-dose", p.dose);
    setVal("med-purpose", p.purpose);
    setVal("med-times", p.times);
    setVal("med-notes", p.notes);
    setChecked("med-as-needed", false);
    renderHalves([]);
    setChecked("med-reminder", true);
    toast(`✓ ${p.name} şablonu dolduruldu`);
  }

  // Doz sayacı: "1 tablet" → "2 tablet"; güç içeren doz ("2000 IU") → "2 × 2000 IU". Metin olarak saklanır.
  function parseDose(rawIn) {
    const raw = String(rawIn || "").trim();
    let count = 1;
    let rest = raw;
    let times = true;
    const mx = raw.match(/^(\d+(?:[.,]\d+)?)\s*[×x]\s*(.+)$/i);
    const mn = raw.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (!raw) {
      count = 0;
      rest = "tablet";
      times = false;
    } else if (mx) {
      count = Number(mx[1].replace(",", "."));
      rest = mx[2].trim();
    } else if (mn && Number(mn[1].replace(",", ".")) < 10) {
      count = Number(mn[1].replace(",", "."));
      rest = mn[2].trim();
      times = false;
    }
    return { count, rest, times };
  }

  function stepDose(delta, target) {
    const el = target || document.getElementById("med-dose");
    if (!el) return;
    const { count, rest, times } = parseDose(el.value);
    const next = count + delta;
    if (next < 1) return;
    const n = String(next).replace(".", ",");
    el.value = times ? (next === 1 ? rest : `${n} × ${rest}`) : `${n} ${rest}`.trim();
    if (el.id === "med-dose") renderHalves();
  }

  // Kutuda kalan: girilen adet − giriş anından sonraki "Aldım" kayıtları × doz adedi.
  function stockLeft(m) {
    if (m.stock_qty === null || m.stock_qty === undefined || !m.stock_set_at) return null;
    const per = parseDose(m.dose).count || 1;
    const since = new Date(m.stock_set_at).getTime();
    const used = st.logs.filter((l) => l.medication_id === m.id && new Date(l.taken_at).getTime() >= since)
      .reduce((sum,l) => sum + (m.half_tablet_times?.includes(l.time_slot) ? 0.5 : per),0);
    return Math.max(0, Number(m.stock_qty) - used);
  }

  function stockDaysLeft(m, left) {
    if (left === null || m.as_needed) return null;
    const perDay = slotsOf(m).reduce((n,t) => n + (m.half_tablet_times?.includes(t) ? 0.5 : parseDose(m.dose).count || 1),0);
    return perDay > 0 ? Math.floor(left / perDay) : null;
  }

  function fmtQty(n) {
    return String(Math.round(n * 10) / 10).replace(".", ",");
  }

  function parseTimes(raw) {
    const out = String(raw || "")
      .split(/[,\s;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const m = s.match(/^(\d{1,2})(?::(\d{2}))?$/);
        if (!m) return null;
        const h = Number(m[1]);
        const mi = Number(m[2] || 0);
        if (h > 23 || mi > 59) return null;
        return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
      });
    if (out.some((x) => x === null)) return null;
    return [...new Set(out)].sort();
  }

  async function submitModal(ev) {
    ev?.preventDefault();
    if (!st.sb || !st.auth?.userId) return;
    const name = document.getElementById("med-name")?.value.trim();
    if (!name) return toast("İlaç/takviye adı zorunlu.");
    const asNeeded = Boolean(document.getElementById("med-as-needed")?.checked);
    const rawTimes = document.getElementById("med-times")?.value;
    const parsedTimes = parseTimes(rawTimes);
    if (!asNeeded && (!parsedTimes || !parsedTimes.length)) {
      return toast("Saatleri 09:00, 21:00 biçiminde yaz.");
    }
    const times = parsedTimes && parsedTimes.length ? parsedTimes : [];
    const startDate = document.getElementById("med-start-date")?.value || todayStr();
    const durVal = document.getElementById("med-duration")?.value.trim();
    const durNum = durVal ? Number(durVal) : NaN;
    const dur = Number.isFinite(durNum) && durNum >= 1 ? Math.max(1, Math.min(365, Math.round(durNum))) : null;
    const endDate = calcEndDate(startDate, dur);
    const remEnabled = Boolean(document.getElementById("med-reminder")?.checked);

    const row = {
      name,
      dose: document.getElementById("med-dose")?.value.trim() || null,
      kind: document.getElementById("med-kind")?.value || "medication",
      purpose: document.getElementById("med-purpose")?.value.trim() || null,
      times,
      start_date: startDate,
      duration_days: dur,
      end_date: endDate,
      as_needed: asNeeded,
      reminder_enabled: asNeeded ? false : remEnabled,
      notes: document.getElementById("med-notes")?.value.trim() || null,
    };
    renderHalves();
    const halves = [...document.querySelectorAll("#med-halves :checked")].map(el => el.value).filter(t => times.includes(t));
    if (halves.length || st.meds.find(m => m.id === st.editingId)?.half_tablet_times?.length)
      row.half_tablet_times = asNeeded ? [] : halves;
    const stockRaw = (document.getElementById("med-stock")?.value || "").trim();
    if (stockRaw !== st.stockShown) {
      const q = Number(stockRaw.replace(",", "."));
      row.stock_qty = stockRaw && Number.isFinite(q) && q >= 0 ? q : null;
      row.stock_set_at = row.stock_qty === null ? null : new Date().toISOString();
    }

    let error;
    if (st.editingId) {
      ({ error } = await st.sb.from("medications").update(row).eq("id", st.editingId).eq("user_id", st.auth.userId));
    } else {
      ({ error } = await st.sb.from("medications").insert({ ...row, user_id: st.auth.userId }));
    }
    if (error) return toast("Kaydedilemedi: " + error.message);
    closeModal();
    toast("💊 Kaydedildi");
    await refresh();
  }

  // ---------- AI Label Photo Scan + Multi-Item Review Modal ----------
  function resizeMedPhoto(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Görsel okunamadı."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Görsel yüklenemedi."));
        img.onload = () => {
          const max = 1800;
          let w = img.width, h = img.height;
          if (w > max || h > max) {
            const r = Math.min(max / w, max / h);
            w = Math.round(w * r);
            h = Math.round(h * r);
          }
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          const out = c.toDataURL("image/jpeg", 0.88).split(",")[1] || "";
          c.width = 0;
          c.height = 0;
          resolve(out);
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  function readFileBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Dosya okunamadı."));
      reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "");
      reader.readAsDataURL(file);
    });
  }

  function restoreLabOverlayHandlers() {
    const cancelBtn = document.getElementById("btn-lab-parse-cancel");
    const errBtns = document.getElementById("lab-parse-err-btns");
    if (cancelBtn) cancelBtn.onclick = () => window.cancelLabParsing?.();
    if (errBtns && errBtns.children.length >= 3) {
      errBtns.children[0].onclick = () => window.closeLabParseOverlay?.();
      errBtns.children[1].onclick = () => {
        window.closeLabParseOverlay?.();
        window.openLabModal?.();
      };
      errBtns.children[2].onclick = () => {
        window.closeLabParseOverlay?.();
        window.triggerLabUpload?.();
      };
    }
  }

  function cancelMedScan() {
    st.scanCancelled = true;
    if (st.scanAbortCtrl) {
      try { st.scanAbortCtrl.abort(); } catch (_) {}
      st.scanAbortCtrl = null;
    }
    if (st.progTimer) {
      clearInterval(st.progTimer);
      st.progTimer = null;
    }
    st.scanning = false;
    document.getElementById("lab-parse-overlay")?.classList.remove("open");
    restoreLabOverlayHandlers();
    toast("Etiket okuma iptal edildi.");
  }

  function applyMedOverlayHandlers() {
    const cancelBtn = document.getElementById("btn-lab-parse-cancel");
    const errBtns = document.getElementById("lab-parse-err-btns");
    if (cancelBtn) cancelBtn.onclick = cancelMedScan;
    if (errBtns && errBtns.children.length >= 3) {
      errBtns.children[0].onclick = () => {
        document.getElementById("lab-parse-overlay")?.classList.remove("open");
        restoreLabOverlayHandlers();
      };
      errBtns.children[1].onclick = () => {
        document.getElementById("lab-parse-overlay")?.classList.remove("open");
        restoreLabOverlayHandlers();
        openModal();
      };
      errBtns.children[2].onclick = () => {
        document.getElementById("lab-parse-overlay")?.classList.remove("open");
        restoreLabOverlayHandlers();
        triggerPhotoScan();
      };
    }
  }

  function showMedScanProgress(pct, step, subText, doneCount, errMsg) {
    if (st.scanCancelled) return;
    const overlay = document.getElementById("lab-parse-overlay");
    if (!overlay) return;
    applyMedOverlayHandlers();
    const icon = document.getElementById("lab-parse-icon");
    const title = document.getElementById("lab-parse-title");
    const meta = document.getElementById("lab-parse-filemeta");
    const fill = document.getElementById("lab-parse-bar-fill");
    const pctEl = document.getElementById("lab-parse-pct");
    const bar = document.getElementById("lab-parse-progressbar");
    const errBox = document.getElementById("lab-parse-error");
    const cancelBtn = document.getElementById("btn-lab-parse-cancel");
    const errBtns = document.getElementById("lab-parse-err-btns");

    const stepTexts = [
      "Etiket fotoğrafı hazırlandı",
      "Yapay zeka ilaç, doz ve saatleri okuyor",
      "Süre, aç/tok ve hatırlatma kuralları çıkarılıyor",
      "Kontrol ekranı açılıyor",
    ];
    document.querySelectorAll("#lab-parse-steps .lab-step-item").forEach((el) => {
      const s = Number(el.getAttribute("data-step") || 0);
      const span = el.querySelector("span:last-child");
      if (span && stepTexts[s - 1]) span.textContent = stepTexts[s - 1];
      el.classList.toggle("done", step > 4 || s < step);
      el.classList.toggle("active", step <= 4 && s === step);
    });

    if (fill) {
      fill.style.width = `${Math.round(pct)}%`;
      fill.classList.toggle("is-error", Boolean(errMsg));
    }
    if (pctEl) pctEl.textContent = `${Math.round(pct)}%`;
    if (bar) bar.setAttribute("aria-valuenow", String(Math.round(pct)));
    if (meta && subText) meta.textContent = subText;

    if (errMsg) {
      if (icon) { icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`; icon.className = "lab-parse-icon is-error"; }
      if (title) title.textContent = "Etiket Okunamadı";
      if (errBox) { errBox.textContent = errMsg; errBox.classList.remove("hidden"); }
      if (cancelBtn) cancelBtn.classList.add("hidden");
      if (errBtns) errBtns.classList.remove("hidden");
    } else if (doneCount != null) {
      if (icon) { icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`; icon.className = "lab-parse-icon is-done"; }
      if (title) title.textContent = `${doneCount} İlaç Okundu!`;
    } else {
      if (icon) { icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`; icon.className = "lab-parse-icon"; }
      if (title) title.textContent = "İlaç Etiketi Okunuyor";
      if (errBox) { errBox.textContent = ""; errBox.classList.add("hidden"); }
      if (cancelBtn) cancelBtn.classList.remove("hidden");
      if (errBtns) errBtns.classList.add("hidden");
    }
    overlay.classList.add("open");
  }

  function renderScanDrafts() {
    const listEl = document.getElementById("med-scan-list");
    const subEl = document.getElementById("med-scan-sub");
    if (!listEl) return;
    if (subEl) {
      subEl.textContent = st.scanDrafts.length
        ? `${st.scanDrafts.length} etiket okundu (fotoğraf saklanmaz) · Kontrol edip kaydet`
        : "Liste boş";
    }
    const today = todayStr();
    listEl.innerHTML = st.scanDrafts
      .map((item, i) => {
        const safeDurNum = item.duration_days != null && item.duration_days !== "" ? Number(item.duration_days) : NaN;
        const safeDur = Number.isFinite(safeDurNum) && safeDurNum >= 1 ? Math.max(1, Math.min(365, Math.round(safeDurNum))) : "";
        return `
      <div class="med-scan-card" data-i="${i}" data-dup="${esc(item.duplicate_of || "")}">
        <div class="med-scan-card-head">
          <strong>${esc((KIND_META[item.kind] || KIND_META.medication).label)} #${i + 1}</strong>
          <button type="button" class="btn btn-sm" data-med-action="remove-scan-row" data-scan-idx="${i}">Kaldır</button>
        </div>
        ${(() => {
          const dup = scanDuplicateOf(item);
          if (!dup) return "";
          const when = dup.as_needed ? "Gerektiğinde" : slotsOf(dup).join(", ");
          return `<div class="med-scan-dup">Bu ilaç zaten listende: <b>${esc(dup.name)}</b>${dup.dose ? ` · ${esc(dup.dose)}` : ""} · ${esc(when)}. Aynı ilaçsa bu kartı kaldır ya da eski kaydı duraklat.</div>`;
        })()}
        <div class="med-scan-grid">
          <div class="field" style="grid-column:1/-1;"><label>İlaç / Takviye Adı *</label><input class="ms-name" type="text" value="${esc(item.name)}" /></div>
          <div class="field"><label>Kullanım Amacı</label><input class="ms-purpose" type="text" value="${esc(item.purpose || "")}" placeholder="Ağrı kesici vb." /></div>
          <div class="field"><label>Doz</label><div class="med-dose-step"><button type="button" class="med-dose-stepbtn" aria-label="Dozu azalt" data-med-action="scan-dose-step" data-step="-1">−</button><input class="ms-dose" type="text" value="${esc(item.dose || "")}" placeholder="1 tablet" /><button type="button" class="med-dose-stepbtn" aria-label="Dozu artır" data-med-action="scan-dose-step" data-step="1">+</button></div></div>
          <div class="field"><label>Saatler</label><input class="ms-times" type="text" value="${esc((item.times || ["09:00"]).join(", "))}" /></div>
          <div class="field"><label>Tür</label>
            <select class="ms-kind">
              <option value="medication" ${item.kind === "medication" ? "selected" : ""}>İlaç</option>
              <option value="vitamin" ${item.kind === "vitamin" ? "selected" : ""}>Vitamin</option>
              <option value="supplement" ${item.kind === "supplement" ? "selected" : ""}>Takviye</option>
            </select>
          </div>
          <div class="field"><label>Başlangıç</label><input class="ms-start" type="date" value="${esc(item.start_date || today)}" /></div>
          <div class="field"><label>Süre (Gün)</label><input class="ms-dur" type="number" min="1" max="365" value="${safeDur}" placeholder="Sürekli" /></div>
          <div class="field"><label>Kutuda kalan (adet)</label><input class="ms-stock" type="text" inputmode="decimal" maxlength="8" value="${item.stock_qty != null ? esc(fmtQty(Number(item.stock_qty))) : ""}" placeholder="Boş = takip yok" /></div>
          <div class="field" style="grid-column:1/-1;"><label>Talimat / Not</label><input class="ms-notes" type="text" value="${esc(item.notes || "")}" /></div>
          <div style="grid-column:1/-1; display:flex; gap:14px; flex-wrap:wrap;">
            <label class="med-check-row"><input class="ms-prn" type="checkbox" ${item.as_needed ? "checked" : ""} /><span>Gerektiğinde</span></label>
            <label class="med-check-row"><input class="ms-rem" type="checkbox" ${!item.as_needed && item.reminder_enabled !== false ? "checked" : ""} /><span>Hatırlatıcı</span></label>
          </div>
        </div>
      </div>`;
      })
      .join("");
  }

  // Okunan ilaç listede zaten var mı: sunucunun etken madde eşleşmesi, yoksa ilk kelime eşitliği.
  function scanDuplicateOf(item) {
    const norm = (v) => String(v || "").toLocaleLowerCase("tr").trim();
    const first = (v) => norm(v).split(/[\s+\/,]+/)[0];
    const generic = ["vitamin", "vit", "vit.", "omega", "omega-3", "doğal", "natural"];
    const name = first(item.name);
    const useFirst = name.length >= 3 && !generic.includes(name);
    const hit = activeMeds().find((m) => (item.duplicate_of && norm(m.name) === norm(item.duplicate_of)) || norm(m.name) === norm(item.name) || (useFirst && first(m.name) === name));
    return hit || null;
  }

  function collectScanDrafts(keepEmpty = false) {
    const out = [];
    document.querySelectorAll("#med-scan-list .med-scan-card").forEach((card) => {
      const g = (c) => card.querySelector(c)?.value.trim() || "";
      const name = g(".ms-name");
      if (!name && !keepEmpty) return;
      const times = parseTimes(g(".ms-times")) || ["09:00"];
      const startDate = g(".ms-start") || todayStr();
      const durVal = g(".ms-dur");
      const durNum = durVal ? Number(durVal) : NaN;
      const dur = Number.isFinite(durNum) && durNum >= 1 ? Math.max(1, Math.min(365, Math.round(durNum))) : null;
      const prn = Boolean(card.querySelector(".ms-prn")?.checked);
      const rem = Boolean(card.querySelector(".ms-rem")?.checked);
      const stockRaw = g(".ms-stock");
      const stockNum = Number(stockRaw.replace(",", "."));
      const stockQty = stockRaw && Number.isFinite(stockNum) && stockNum >= 0 ? stockNum : null;
      out.push({
        name,
        purpose: g(".ms-purpose") || null,
        dose: g(".ms-dose") || null,
        kind: g(".ms-kind") || "medication",
        times,
        start_date: startDate,
        duration_days: dur,
        end_date: calcEndDate(startDate, dur),
        as_needed: prn,
        reminder_enabled: prn ? false : rem,
        notes: g(".ms-notes") || null,
        stock_qty: stockQty,
        stock_set_at: stockQty === null ? null : new Date().toISOString(),
        ...(keepEmpty
          ? { duplicate_of: card.getAttribute("data-dup") || null }
          : { _i: Number(card.getAttribute("data-i")), _dup: scanDuplicateOf({ name, duplicate_of: card.getAttribute("data-dup") }) }),
      });
    });
    return out;
  }

  function openScanModal(items) {
    st.scanDrafts = Array.isArray(items) ? items : [];
    st.dupChoices = {};
    renderScanDrafts();
    document.getElementById("med-scan-modal")?.classList.add("open");
  }

  function closeScanModal() {
    document.getElementById("med-scan-modal")?.classList.remove("open");
    st.scanDrafts = [];
  }

  // Listede zaten olan ilaç için kaydetmeden önce sorar: güncelle / yine de ekle / atla.
  function askDuplicate(row, exportCal) {
    const card = document.getElementById("med-scan-modal");
    if (!card) return;
    document.getElementById("med-dup-ask")?.remove();
    const d = row._dup;
    const when = (m) => (m.as_needed ? "Gerektiğinde" : (m.times || slotsOf(m)).join(", "));
    const box = document.createElement("div");
    box.id = "med-dup-ask";
    box.className = "med-dup-ask";
    box.innerHTML = `
      <div class="med-dup-ask-card" role="dialog" aria-modal="true" aria-label="Bu ilaç zaten listende">
        <div class="ecg-sheet-title">Bu ilaç zaten listende</div>
        <div class="med-dup-ask-cmp">
          <div><span>Okunan</span><b>${esc(row.name)}</b>${esc([row.dose, when(row)].filter(Boolean).join(" · "))}</div>
          <div><span>Listede</span><b>${esc(d.name)}</b>${esc([d.dose, when(d)].filter(Boolean).join(" · "))}</div>
        </div>
        <div class="ecg-choice-list">
          <button type="button" class="ecg-choice" data-dup-choice="update">
            <span class="ecg-choice-title">Listedeki kaydı güncelle</span>
            <span class="ecg-choice-sub">Doz, saat, süre, talimat ve amaç okunan bilgiyle değişir; ad, kutu adedi ve alım geçmişi korunur</span>
          </button>
          <button type="button" class="ecg-choice" data-dup-choice="add">
            <span class="ecg-choice-title">Yine de ayrı ilaç olarak ekle</span>
            <span class="ecg-choice-sub">Farklı bir ilaçsa; iki kayıt ayrı ayrı hatırlatılır</span>
          </button>
          <button type="button" class="ecg-choice" data-dup-choice="skip">
            <span class="ecg-choice-title">Bunu atla</span>
            <span class="ecg-choice-sub">Bu ilaç kaydedilmez, listedeki kayıt aynen kalır</span>
          </button>
        </div>
        <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-dup-choice="cancel">Vazgeç</button></div>
      </div>`;
    box.addEventListener("click", (ev) => {
      const b = ev.target?.closest?.("[data-dup-choice]");
      if (!b) return;
      const choice = b.getAttribute("data-dup-choice");
      box.remove();
      if (choice === "cancel") return;
      st.dupChoices[row._i] = choice;
      submitMedScan(exportCal);
    });
    card.appendChild(box);
  }

  async function submitMedScan(exportCal) {
    if (!st.sb || !st.auth?.userId) return;
    const all = collectScanDrafts();
    if (!all.length) return toast("Kaydedilecek ilaç bulunamadı.");
    const pending = all.find((r) => r._dup && !st.dupChoices?.[r._i]);
    if (pending) return askDuplicate(pending, exportCal);
    const clean = (r) => {
      const { _i, _dup, ...rest } = r;
      return rest;
    };
    const updates = all.filter((r) => r._dup && st.dupChoices[r._i] === "update");
    const rows = all.filter((r) => !r._dup || st.dupChoices[r._i] === "add").map(clean);
    if (!rows.length && !updates.length) {
      closeScanModal();
      return toast("Hiçbir ilaç eklenmedi.");
    }
    if (updates.some(u => u._dup?.half_tablet_times?.length)) return toast("Saatlere özel doz bulunan kaydı ilaç listesinden düzenle.");
    const btn1 = document.getElementById("btn-med-scan-save");
    const btn2 = document.getElementById("btn-med-scan-cal");
    if (btn1) btn1.disabled = true;
    if (btn2) btn2.disabled = true;

    try {
      const saved = [];
      for (const u of updates) {
        const r = clean(u);
        const patch = {
          dose: r.dose,
          kind: r.kind,
          times: r.times,
          duration_days: r.duration_days,
          end_date: r.end_date,
          as_needed: r.as_needed,
          reminder_enabled: r.reminder_enabled,
          active: true,
          ...(r.purpose ? { purpose: r.purpose } : {}),
          ...(r.notes ? { notes: r.notes } : {}),
          ...(r.stock_qty !== null ? { stock_qty: r.stock_qty, stock_set_at: r.stock_set_at } : {}),
        };
        const { data, error } = await st.sb.from("medications").update(patch).eq("id", u._dup.id).eq("user_id", st.auth.userId).select();
        if (error) throw error;
        saved.push(...(data || []));
      }
      const payload = rows.map((r) => ({ ...r, user_id: st.auth.userId }));
      if (payload.length) {
        const { data, error } = await st.sb.from("medications").insert(payload).select();
        if (error) throw error;
        saved.push(...(data || payload));
      }
      closeScanModal();
      toast([payload.length ? `${payload.length} ilaç eklendi` : "", updates.length ? `${updates.length} ilaç güncellendi` : ""].filter(Boolean).join(" · "));
      if (exportCal) {
        downloadIcsForMeds(saved);
      }
      await refresh();
    } catch (err) {
      toast("Kaydedilemedi: " + (err.message || err));
    } finally {
      if (btn1) btn1.disabled = false;
      if (btn2) btn2.disabled = false;
    }
  }

  async function handleMedPhoto(file) {
    if (!file || st.scanning) return;
    if (!st.auth?.authenticated) return toast("Önce giriş yapmalısın.");
    st.scanning = true;
    st.scanCancelled = false;
    st.scanAbortCtrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    st.progVal = 12;
    showMedScanProgress(14, 1, file.name || "Etiket fotoğrafı");

    st.progTimer = setInterval(() => {
      if (st.scanCancelled) return;
      const rem = 90 - st.progVal;
      if (rem <= 0.4) return;
      st.progVal += Math.max(0.4, rem * 0.08);
      showMedScanProgress(st.progVal, st.progVal >= 60 ? 3 : 2);
    }, 260);

    try {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
      if (isPdf && file.size > 10 * 1024 * 1024) throw new Error("PDF çok büyük (maks 10 MB).");
      const base64 = isPdf ? await readFileBase64(file) : await resizeMedPhoto(file);
      if (st.scanCancelled) return;
      const token = await getToken();
      if (!token) throw new Error("Oturum bulunamadı.");
      showMedScanProgress(26, 2);

      const res = await fetch(PARSE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "parseMedicationLabel", file_base64: base64, mime_type: isPdf ? "application/pdf" : "image/jpeg" }),
        ...(st.scanAbortCtrl ? { signal: st.scanAbortCtrl.signal } : {}),
      });
      const json = await res.json().catch(() => ({}));
      if (st.scanCancelled) return;
      if (json?.code === "UPGRADE_REQUIRED") {
        clearInterval(st.progTimer);
        st.progTimer = null;
        document.getElementById("lab-parse-overlay")?.classList.remove("open");
        restoreLabOverlayHandlers();
        window.VitalArcPlan?.openUpgradeModal?.("med_ocr_ai");
        return;
      }
      if (!res.ok || !json.ok || !Array.isArray(json.items) || !json.items.length) {
        throw new Error(json.error || "Etiket okunamadı.");
      }

      clearInterval(st.progTimer);
      st.progTimer = null;
      showMedScanProgress(100, 5, null, json.items.length);
      await new Promise((r) => setTimeout(r, 380));
      if (st.scanCancelled) return;
      document.getElementById("lab-parse-overlay")?.classList.remove("open");
      restoreLabOverlayHandlers();
      openScanModal(json.items);
    } catch (err) {
      if (st.scanCancelled || err?.name === "AbortError") return;
      clearInterval(st.progTimer);
      st.progTimer = null;
      showMedScanProgress(st.progVal, 2, null, null, err.message || "Etiket okunamadı.");
    } finally {
      if (st.progTimer) { clearInterval(st.progTimer); st.progTimer = null; }
      st.scanAbortCtrl = null;
      st.scanning = false;
    }
  }

  function bindPhotoInput() {
    ["med-photo-input", "med-camera-input"].forEach((id) => {
      const input = document.getElementById(id);
      if (!input || input.dataset.bound === "1") return;
      input.dataset.bound = "1";
      input.addEventListener("change", (ev) => {
        const f = ev.target?.files?.[0];
        input.value = "";
        if (f) handleMedPhoto(f);
      });
    });
  }

  function closeMedScanSourceSheet() {
    document.getElementById("med-scan-source-sheet")?.classList.remove("open");
  }

  function pickMedPhotoSource(mode) {
    closeMedScanSourceSheet();
    bindPhotoInput();
    const id = mode === "camera" ? "med-camera-input" : "med-photo-input";
    document.getElementById(id)?.click();
  }

  function triggerPhotoScan() {
    window.closeQuickAddSheet?.();
    if (!st.auth?.authenticated) return toast("Önce giriş yapmalısın.");
    if (window.VitalArcPlan && !window.VitalArcPlan.can("med_ocr_ai")) {
      window.VitalArcPlan.openUpgradeModal("med_ocr_ai");
      return;
    }
    bindPhotoInput();
    document.getElementById("med-scan-source-sheet")?.classList.add("open");
  }

  // ---------- .ics Takvim Dışa Aktarımı ----------
  function icsEscape(s) {
    return String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  }

  function downloadIcsForMeds(medList) {
    const list = (medList || []).filter(Boolean);
    if (!list.length) return;
    const events = [];
    const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";

    list.forEach((m, mi) => {
      const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(String(m.start_date || "")) ? String(m.start_date).slice(0, 10) : todayStr();
      const start = baseDate.replace(/-/g, "");
      const endDateBase = addDays(baseDate, 1).replace(/-/g, "");
      const count = m.duration_days ? Math.max(1, Number(m.duration_days) || 1) : 30;
      const times = m.as_needed ? ["09:00"] : slotsOf(m);
      times.forEach((slot, si) => {
        const dose = doseAt(m,slot);
        const desc = [m.purpose, dose, m.notes].filter(Boolean).join(" · ");
        const [hhRaw, mmRaw] = String(slot || "09:00").split(":");
        const hhNum = Math.max(0, Math.min(23, Number(hhRaw) || 0));
        const mmNum = Math.max(0, Math.min(59, Number(mmRaw) || 0));
        const hh = String(hhNum).padStart(2, "0");
        const mm = String(mmNum).padStart(2, "0");
        const endTotalMin = hhNum * 60 + mmNum + 15;
        const crossesMidnight = endTotalMin >= 1440;
        const endDateStr = crossesMidnight ? endDateBase : start;
        const endH = String(Math.floor(endTotalMin / 60) % 24).padStart(2, "0");
        const endM = String(endTotalMin % 60).padStart(2, "0");
        events.push([
          "BEGIN:VEVENT",
          `UID:gc-med-${mi}-${si}-${Date.now()}@garmincoach`,
          `DTSTAMP:${stamp}`,
          `DTSTART:${start}T${hh}${mm}00`,
          `DTEND:${endDateStr}T${endH}${endM}00`,
          m.as_needed ? "" : `RRULE:FREQ=DAILY;COUNT=${count}`,
          `SUMMARY:${icsEscape(`💊 ${m.name}${dose ? " (" + dose + ")" : ""}`)}`,
          desc ? `DESCRIPTION:${icsEscape(desc)}` : "",
          "BEGIN:VALARM",
          "TRIGGER:-PT5M",
          "ACTION:DISPLAY",
          `DESCRIPTION:${icsEscape(m.name)}`,
          "END:VALARM",
          "END:VEVENT",
        ].filter(Boolean).join("\r\n"));
      });
    });

    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//VitalArc//MedSchedule//TR",
      "CALSCALE:GREGORIAN",
      ...events,
      "END:VCALENDAR",
    ].join("\r\n");

    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = list.length === 1 ? `${list[0].name.replace(/[^\wÇĞİÖŞÜçğıöşü-]+/g, "_")}.ics` : "ilac_takvimi.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast("📅 Takvim dosyası (.ics) indirildi — açıp takvimine ekleyebilirsin.");
  }

  // --- Hatırlatıcılar (Android APK / Capacitor LocalNotifications) ---
  function attachNotifListener() {
    if (st.listenerAttached) return;
    const ln = window.Capacitor?.Plugins?.LocalNotifications;
    if (!ln || typeof ln.addListener !== "function") return;
    st.listenerAttached = true;
    try {
      ln.addListener("localNotificationActionPerformed", (action) => {
        if (action?.notification?.extra?.tab === "health") {
          document.querySelector('[data-tab="health"]')?.click();
        }
      });
    } catch (_) {}
  }

  // v384 — Bildirim başlığı için kısa ad (≤14): sığan kelimeler, sığmazsa ilk kelime kısaltılır.
  function shortMedName(name) {
    const s = String(name || "").trim();
    if (s.length <= 14) return s;
    let out = "";
    for (const w of s.split(/\s+/)) {
      if ((out ? out.length + 1 : 0) + w.length > 14) break;
      out = out ? out + " " + w : w;
    }
    return out || s.slice(0, 12) + ".";
  }

  async function syncReminders(cancelOnly = false) {
    const hintEl = document.getElementById("med-reminder-hint");
    // v384 — Fresh'te APK varsa ilaçlar uygulamanın düğmeli bildirimiyle (Aldım · 15 dk Ertele · Atla), adlar kısaltılmış.
    const fresh = !cancelOnly && window.VitalArcFresh?.active();
    if (fresh && typeof window.GarminNativeNotif?.scheduleMedReminders !== "function") {
      hintEl?.classList.add("hidden");
      return FreshReminders.sync();
    }
    attachNotifListener();
    const ln = window.Capacitor?.Plugins?.LocalNotifications;
    const nativeNotif = window.GarminNativeNotif;

    if (cancelOnly) {
      try {
        if (nativeNotif) {
          if (typeof nativeNotif.cancelAllMedReminders === "function") {
            nativeNotif.cancelAllMedReminders();
          } else if (typeof nativeNotif.scheduleMedReminders === "function") {
            nativeNotif.scheduleMedReminders("[]");
          }
        }
        if (ln) {
          const pending = await ln.getPending().catch(() => ({ notifications: [] }));
          const old = (pending.notifications || []).filter((n) => n.id >= NOTIF_BASE_ID && n.id < NOTIF_BASE_ID + 1000);
          if (old.length) await ln.cancel({ notifications: old.map((n) => ({ id: n.id })) });
        }
      } catch (_) {}
      if (hintEl) hintEl.classList.add("hidden");
      return;
    }

    const today = todayStr();
    const eligible = activeMeds().filter((m) => {
      if (m.as_needed || m.reminder_enabled === false) return false;
      const effEnd = m.end_date || calcEndDate(m.start_date, m.duration_days);
      return !effEnd || effEnd >= today;
    });

    if (nativeNotif && typeof nativeNotif.scheduleMedReminders === "function") {
      if (hintEl) hintEl.classList.toggle("hidden", fresh);
      try {
        if (!fresh) nativeNotif.requestNotificationPermission?.(); // Fresh kendiliğinden izin sormaz (v1.0.60 kararı)
        if (ln) {
          const pending = await ln.getPending().catch(() => ({ notifications: [] }));
          const old = (pending.notifications || []).filter((n) => n.id >= NOTIF_BASE_ID && n.id < NOTIF_BASE_ID + 1000);
          if (old.length) await ln.cancel({ notifications: old.map((n) => ({ id: n.id })) });
        }

        const nativeItems = [];
        let idx = 0;
        eligible.forEach((m) => {
          const effEnd = m.end_date || calcEndDate(m.start_date, m.duration_days) || "";
          const icon = (KIND_META[m.kind] || KIND_META.supplement).icon;
          slotsOf(m).forEach((slot) => {
            if (idx >= 199) return;
            nativeItems.push({
              id: NOTIF_BASE_ID + idx++,
              med_id: m.id,
              name: fresh ? shortMedName(m.name) : m.name,
              icon,
              slot,
              dose: doseAt(m,slot) || "",
              purpose: m.purpose || "",
              notes: m.notes || "",
              start_date: m.start_date || "",
              end_date: effEnd,
              log_date: today,
              taken_today: isTaken(m.id, today, slot),
            });
          });
        });

        nativeNotif.scheduleMedReminders(JSON.stringify(nativeItems));
        if (hintEl) {
          hintEl.textContent = nativeItems.length
            ? `✅ ${nativeItems.length} doz hatırlatıcısı (Aldım / 15 dk Ertele / Atla butonlu) cihaza kuruldu.`
            : "Aktif doz hatırlatıcısı yok.";
        }
      } catch (err) {
        if (hintEl) hintEl.textContent = "Bildirim zamanlama uyarısı: " + (err.message || err);
      }
      return;
    }

    if (!ln) {
      if (hintEl) hintEl.classList.add("hidden");
      return;
    }

    if (hintEl) hintEl.classList.remove("hidden");
    try {
      let perm = await ln.checkPermissions();
      if (perm.display !== "granted") perm = await ln.requestPermissions();
      if (perm.display !== "granted") {
        if (hintEl) hintEl.textContent = "⚠️ Cihaz bildirim izni verilmedi.";
        return;
      }
      const pending = await ln.getPending().catch(() => ({ notifications: [] }));
      const old = (pending.notifications || []).filter((n) => n.id >= NOTIF_BASE_ID && n.id < NOTIF_BASE_ID + 1000);
      if (old.length) await ln.cancel({ notifications: old.map((n) => ({ id: n.id })) });

      const notifications = [];
      let idx = 0;
      const now = new Date();
      eligible.forEach((m) => {
        slotsOf(m).forEach((slot) => {
          if (idx >= 999) return;
          const [hh, mm] = slot.split(":").map(Number);
          const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
          if (at.getTime() <= now.getTime() || isTaken(m.id, today, slot)) at.setDate(at.getDate() + 1);
          const nextDs = ymd(at);
          if (m.start_date && m.start_date > nextDs) return;
          const effEnd = m.end_date || calcEndDate(m.start_date, m.duration_days);
          if (effEnd && effEnd < nextDs) return;

          const dose = doseAt(m,slot);
          const shortText = `${slot} dozu${dose ? " · " + dose : ""}${m.purpose ? " · " + m.purpose : ""}`;
          const fullText = [
            `⏰ Saat: ${slot}`,
            dose ? `💊 Doz: ${dose}` : "",
            m.purpose ? `🎯 Amaç: ${m.purpose}` : "",
            m.notes ? `📝 Not: ${m.notes}` : "",
          ].filter(Boolean).join("\n");
          notifications.push({
            id: NOTIF_BASE_ID + idx++,
            title: `${(KIND_META[m.kind] || KIND_META.supplement).icon} ${m.name}`,
            body: shortText,
            largeBody: fullText,
            summaryText: "İlaç & Takviye Takibi",
            schedule: { at, allowWhileIdle: true },
            extra: { tab: "health" },
          });
        });
      });
      if (notifications.length) await ln.schedule({ notifications });
      if (hintEl) hintEl.textContent = notifications.length ? `✅ ${notifications.length} doz hatırlatıcısı cihaza kuruldu.` : "Aktif doz hatırlatıcısı yok.";
    } catch (err) {
      if (hintEl) hintEl.textContent = "Bildirim zamanlama uyarısı: " + (err.message || err);
    }
  }

  function bindDelegatedMedListeners() {
    if (st.delegatedBound) return;
    st.delegatedBound = true;
    const medNameInput = document.getElementById("med-name");
    const catBox = document.getElementById("med-catalog-suggest");
    if (medNameInput) {
      medNameInput.addEventListener("input", () => {
        renderMedCatalogSuggest(medNameInput.value);
      });
    }
    if (catBox) {
      catBox.addEventListener("click", (ev) => {
        const pickBtn = ev.target?.closest?.("[data-med-cat-pick]");
        if (pickBtn && medNameInput) {
          const picked = pickBtn.getAttribute("data-med-cat-pick") || "";
          const prev = medNameInput.value;
          medNameInput.value = picked;
          st.catalogUndoPrev = prev;
          st.catalogUndoPicked = picked;
          catBox.replaceChildren();
          const row = document.createElement("div");
          row.className = "med-cat-picked";
          const note = document.createElement("span");
          note.textContent = "Yalnızca ürün adı dolduruldu";
          const undo = document.createElement("button");
          undo.type = "button";
          undo.className = "med-cat-undo";
          undo.setAttribute("data-med-cat-undo", "1");
          undo.textContent = "Geri al";
          row.append(note, undo);
          catBox.appendChild(row);
          catBox.classList.remove("hidden");
          return;
        }
        const undoBtn = ev.target?.closest?.("[data-med-cat-undo]");
        if (undoBtn && medNameInput) {
          if (st.catalogUndoPicked !== null && medNameInput.value === st.catalogUndoPicked) {
            medNameInput.value = st.catalogUndoPrev || "";
          }
          renderMedCatalogSuggest(medNameInput.value);
        }
      });
    }
    const containers = ["med-today-list", "med-prn-list", "med-week-strip", "med-list", "med-scan-list"];
    containers.forEach((cid) => {
      const container = document.getElementById(cid);
      if (!container) return;
      container.addEventListener("click", (ev) => {
        const btn = ev.target?.closest?.("[data-med-action]");
        if (!btn) return;
        const action = btn.getAttribute("data-med-action");
        const medId = btn.getAttribute("data-med-id");
        if (action === "toggle-taken") {
          toggleTaken(medId, btn.getAttribute("data-med-slot") || "09:00");
        } else if (action === "select-date") {
          window.selectMedDate(btn.getAttribute("data-med-date"));
        } else if (action === "toggle-reminder") {
          toggleReminder(medId);
        } else if (action === "export-ics") {
          window.exportMedToCalendar(medId);
        } else if (action === "toggle-active") {
          toggleActive(medId);
        } else if (action === "edit-med") {
          openModal(medId);
        } else if (action === "delete-med") {
          removeMed(medId);
        } else if (action === "scan-dose-step") {
          stepDose(Number(btn.getAttribute("data-step")) || 0, btn.parentElement?.querySelector(".ms-dose"));
        } else if (action === "remove-scan-row") {
          const idx = Number(btn.getAttribute("data-scan-idx"));
          if (Number.isInteger(idx) && idx >= 0) window.removeMedScanRow(idx);
        }
      });
    });
  }

  async function initForUser(auth, sb) {
    st.auth = auth || null;
    st.sb = sb || null;
    st.selectedDate = st.selectedDate || todayStr();
    bindPhotoInput();
    bindDelegatedMedListeners();
    renderAll();
    if (!auth?.authenticated || !auth?.userId || !sb) return;
    await refresh();
  }

  function reset() {
    st.loaded = false;
    st.auth = null;
    st.meds = [];
    st.logs = [];
    st.selectedDate = todayStr();
    st.scanCancelled = true;
    st.scanning = false;
    if (st.scanAbortCtrl) {
      try { st.scanAbortCtrl.abort(); } catch (_) {}
      st.scanAbortCtrl = null;
    }
    if (st.progTimer) {
      clearInterval(st.progTimer);
      st.progTimer = null;
    }
    closeModal();
    closeScanModal();
    renderAll();
    syncReminders(true);
  }

  window.selectMedDate = function (ds) {
    if (!ds) return;
    st.selectedDate = ds;
    renderToday();
    renderWeek();
  };
  window.toggleMedTaken = toggleTaken;
  window.openMedModal = openModal;
  window.closeMedModal = closeModal;
  window.applyMedPreset = applyPreset;
  window.stepMedDose = stepDose;
  window.submitMedModal = submitModal;
  window.triggerMedPhotoScan = triggerPhotoScan;
  // v375 — İlaç ekle formundan etiket okuma: form kapanır, mevcut tarama akışı (kontrol et & kaydet) açılır.
  window.scanMedFromModal = function () {
    closeModal();
    triggerPhotoScan();
  };
  window.closeMedScanSourceSheet = closeMedScanSourceSheet;
  window.pickMedPhotoSource = pickMedPhotoSource;
  window.closeMedScanModal = closeScanModal;
  window.removeMedScanRow = function (i) {
    st.scanDrafts = collectScanDrafts(true);
    st.scanDrafts.splice(i, 1);
    st.dupChoices = {};
    renderScanDrafts();
  };
  window.submitMedScan = submitMedScan;
  window.exportMedToCalendar = function (id) {
    const m = st.meds.find((x) => x.id === id);
    if (m) downloadIcsForMeds([m]);
  };

  // v213 — Ana ekran "Bugünkü ilaçlar" kısayolu: bugünün dozları ve tek dokunuşla "Alındı".
  function todaySlots() {
    return st.auth?.authenticated ? slotsForDate(todayStr()).map(r => ({...r,med:{...r.med,dose:doseAt(r.med,r.slot)}})) : [];
  }
  async function markToday(medId, slot) {
    if (!medId || !slot) return;
    const today = todayStr();
    if (st.logs.find((l) => l.medication_id === medId && l.log_date === today && l.time_slot === slot)) return;
    st.selectedDate = today;
    await toggleTaken(medId, slot);
  }
  // v323 — Tahlil okuma ekranı düğmelerinin varsayılan işleyicileri (satır içi onclick yerine; ilaç taraması bunları geçici değiştirir).
  restoreLabOverlayHandlers();
  window.GarminMeds = { initForUser, reset, refresh, activeMeds, openModal, closeModal, closeScanModal, historyForDate, slotsForDate, loaded: () => st.loaded && st.auth === state.auth, syncReminders, todaySlots, markToday, scanFile: handleMedPhoto };
})();
