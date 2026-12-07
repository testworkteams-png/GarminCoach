(function () {
  const FLOW_LABELS = {
    light: "Hafif",
    medium: "Orta",
    heavy: "Yoğun",
    spotting: "Lekelenme",
  };
  const SYMPTOM_OPTIONS = [
    { id: "cramps", label: "Kramp" },
    { id: "fatigue", label: "Yorgunluk" },
    { id: "bloating", label: "Şişkinlik" },
    { id: "headache", label: "Baş ağrısı" },
    { id: "mood_swing", label: "Hassasiyet" },
    { id: "back_pain", label: "Bel ağrısı" },
    { id: "high_energy", label: "Enerjik" },
  ];

  const _state = {
    sb: null,
    auth: null,
    settings: null,
    cycles: [],
    loadedForUser: null,
  };

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getTodayIso() {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Istanbul",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    } catch (_) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function shiftIso(iso, days) {
    const dt = new Date(`${iso}T12:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
  }

  function fmtTrShort(iso) {
    if (!iso) return "--";
    try {
      const dt = new Date(`${iso}T12:00:00Z`);
      return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" }).format(dt);
    } catch (_) {
      return iso;
    }
  }

  function isFemaleProfile(s) {
    return String(s?.gender || "").toLowerCase() === "female";
  }

  function computePhase(cycles, settings, refIso) {
    const s = settings || _state.settings;
    if (!isFemaleProfile(s)) return null;
    const list = (Array.isArray(cycles) ? cycles : _state.cycles)
      .filter((c) => c?.start_date)
      .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)));

    const lengths = [];
    for (let i = 0; i < Math.min(list.length - 1, 6); i++) {
      const d1 = Date.parse(`${list[i].start_date}T12:00:00Z`);
      const d2 = Date.parse(`${list[i + 1].start_date}T12:00:00Z`);
      const diff = Math.round((d1 - d2) / 86400000);
      if (diff >= 18 && diff <= 45) lengths.push(diff);
    }
    const avgCycleLen = lengths.length > 0
      ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length)
      : Number(s?.cycle_length_days || 28);
    const periodLen = Math.max(2, Math.min(10, Number(s?.period_length_days || 5)));

    if (list.length === 0) {
      return {
        hasData: false,
        cycleLength: avgCycleLen,
        periodLength: periodLen,
        isLuteal: false,
        phase: "unconfigured",
        phaseLabel: "Başlangıç tarihi bekleniyor",
        phaseColor: "#9a958d",
        phaseTip: "İlk dönem tarihini girdiğinde faz takibi, Bağışıklık Radarı ısı düzeltmesi ve AI Koç uyarlaması otomatik başlar.",
      };
    }

    const todayIso = refIso || getTodayIso();
    const latestStart = String(list[0].start_date).slice(0, 10);
    const diffDays = Math.floor((Date.parse(`${todayIso}T12:00:00Z`) - Date.parse(`${latestStart}T12:00:00Z`)) / 86400000);
    if (!Number.isFinite(diffDays) || diffDays < 0 || diffDays > 65) {
      return {
        hasData: false,
        cycleLength: avgCycleLen,
        periodLength: periodLen,
        isLuteal: false,
        phase: "stale",
        phaseLabel: "Güncel dönem girişi bekleniyor",
        phaseColor: "#9a958d",
        phaseTip: "Son dönemin üzerinden uzun süre geçti. Yeni dönem başlangıcını kaydedebilirsin.",
      };
    }

    const cycleDay = diffDays + 1;
    const ovulDay = Math.max(periodLen + 3, avgCycleLen - 14);
    let phase = "follicular";
    let phaseLabel = "Foliküler Faz";
    let phaseColor = "#5ba87d";
    let phaseTip = "Östrojen yükseliyor; kuvvet, tempo ve öğrenme kapasitesi için en verimli pencere.";

    if (cycleDay <= periodLen) {
      phase = "menstrual";
      phaseLabel = "Regl Dönemi";
      phaseColor = "#d88496";
      phaseTip = "Demir ve sıvı alımına özen göster; yoğun antrenman yerine hafif yürüyüş ve esneme iyi gelir.";
    } else if (cycleDay < ovulDay - 1) {
      phase = "follicular";
      phaseLabel = "Foliküler Faz";
      phaseColor = "#5ba87d";
      phaseTip = "Enerji ve toparlanma hızı yükselir; kuvvet veya tempolu yürüyüş için uygun günler.";
    } else if (cycleDay <= ovulDay + 1) {
      phase = "ovulation";
      phaseLabel = "Yumurtlama Penceresi";
      phaseColor = "#d4943a";
      phaseTip = "Güç ve nabız yanıtı zirvede; ısınma ve eklem esnekliğini ihmal etme.";
    } else {
      phase = "luteal";
      phaseLabel = "Luteal Faz";
      phaseColor = "#b58bd6";
      phaseTip = "Vücut ısısı +0,3/+0,5°C ve RHR +2–4 bpm doğal olarak artabilir; Bağışıklık Radarı bunu dikkate alır.";
    }

    const nextPeriodIso = shiftIso(latestStart, avgCycleLen);
    const daysUntilNext = avgCycleLen - cycleDay + 1;
    const progressPct = Math.min(100, Math.max(4, Math.round((cycleDay / avgCycleLen) * 100)));

    return {
      hasData: true,
      latestStart,
      cycleDay,
      cycleLength: avgCycleLen,
      periodLength: periodLen,
      ovulDay,
      phase,
      phaseLabel,
      phaseColor,
      phaseTip,
      isLuteal: phase === "luteal",
      isMenstrual: phase === "menstrual",
      nextPeriodIso,
      daysUntilNext,
      progressPct,
    };
  }

  function updateVisibility(isFemale) {
    const dashCard = document.getElementById("cycle-dashboard-card");
    const subBtn = document.getElementById("health-sub-btn-cycle");
    if (dashCard) dashCard.classList.toggle("hidden", !isFemale);
    if (subBtn) subBtn.classList.toggle("hidden", !isFemale);
  }

  async function initForUser(settings, auth, sb) {
    _state.settings = settings || null;
    _state.auth = auth || null;
    _state.sb = sb || null;

    const female = isFemaleProfile(settings);
    updateVisibility(female);
    if (!female || !sb || !auth?.userId) {
      _state.cycles = [];
      renderDashboardCard();
      renderHealthPanel();
      return;
    }

    try {
      const { data, error } = await sb
        .from("menstrual_cycles")
        .select("*")
        .eq("user_id", auth.userId)
        .order("start_date", { ascending: false })
        .limit(24);
      if (!error) {
        _state.cycles = Array.isArray(data) ? data : [];
      }
    } catch (_) {}

    renderDashboardCard();
    renderHealthPanel();
  }

  function renderDashboardCard() {
    const card = document.getElementById("cycle-dashboard-card");
    if (!card) return;
    if (!isFemaleProfile(_state.settings)) {
      card.classList.add("hidden");
      return;
    }
    card.classList.remove("hidden");
    window.VitalArcPlan?.applyUiLocks?.();

    const info = computePhase(_state.cycles, _state.settings);
    const badgeEl = document.getElementById("cycle-dash-badge");
    const metaEl = document.getElementById("cycle-dash-meta");
    const fillEl = document.getElementById("cycle-dash-fill");
    const tipEl = document.getElementById("cycle-dash-tip");

    if (!info || !info.hasData) {
      if (badgeEl) {
        badgeEl.textContent = "Kurulum";
        badgeEl.style.color = "var(--text-secondary)";
      }
      if (metaEl) metaEl.textContent = info?.phaseLabel || "Döngü takibini başlat";
      if (fillEl) {
        fillEl.style.width = "10%";
        fillEl.style.background = "var(--text-muted)";
      }
      if (tipEl) tipEl.textContent = info?.phaseTip || "Son regl başlangıç tarihini girerek akıllı faz ve ısı düzeltmesini açabilirsin.";
      return;
    }

    if (badgeEl) {
      badgeEl.textContent = info.phaseLabel;
      badgeEl.style.color = info.phaseColor;
    }
    if (metaEl) {
      const nextTxt = info.daysUntilNext > 0
        ? `Sonraki dönem ~${info.daysUntilNext} gün (${fmtTrShort(info.nextPeriodIso)})`
        : info.daysUntilNext === 0
        ? "Tahmini dönem başlangıcı bugün"
        : `Tahmini tarih ${Math.abs(info.daysUntilNext)} gün geçti`;
      metaEl.textContent = `Gün ${info.cycleDay} / ${info.cycleLength} · ${nextTxt}`;
    }
    if (fillEl) {
      fillEl.style.width = `${info.progressPct}%`;
      fillEl.style.background = info.phaseColor;
    }
    if (tipEl) {
      tipEl.textContent = info.phaseTip;
    }
  }

  function renderHealthPanel() {
    const wrap = document.getElementById("health-panel-cycle-body");
    const badgeEl = document.getElementById("health-seg-cycle-badge");
    if (!isFemaleProfile(_state.settings)) {
      if (badgeEl) badgeEl.textContent = "--";
      return;
    }

    const info = computePhase(_state.cycles, _state.settings);
    if (badgeEl) {
      badgeEl.textContent = info?.hasData ? `G${info.cycleDay}` : "Yeni";
    }
    if (!wrap) return;

    const todayIso = getTodayIso();
    const cycLen = Number(_state.settings?.cycle_length_days || info?.cycleLength || 28);
    const perLen = Number(_state.settings?.period_length_days || info?.periodLength || 5);

    const historyHtml = _state.cycles.length
      ? _state.cycles
          .map((c) => {
            const syms = Array.isArray(c.symptoms) && c.symptoms.length
              ? c.symptoms.map((sid) => SYMPTOM_OPTIONS.find((o) => o.id === sid)?.label || sid).join(", ")
              : "";
            const flowTxt = FLOW_LABELS[c.flow_intensity] || "";
            return `
            <div class="cycle-history-row">
              <div class="cycle-history-main">
                <strong class="mono">${esc(fmtTrShort(c.start_date))}${c.end_date ? ` – ${esc(fmtTrShort(c.end_date))}` : ""}</strong>
                <span class="cycle-history-meta">${[flowTxt, syms, c.source === "garmin" ? "Garmin" : null].filter(Boolean).map(esc).join(" · ") || "Kayıtlı dönem"}</span>
              </div>
              <button type="button" class="btn btn-sm" onclick="window.GarminCycle.deleteCycle('${esc(c.id)}')" aria-label="Kaydı sil">Sil</button>
            </div>`;
          })
          .join("")
      : `<p class="card-sub">Henüz dönem kaydı yok. Yukarıdan son başlangıç tarihini ekleyebilirsin.</p>`;

    wrap.innerHTML = `
      <div class="cycle-hero-card">
        <div class="cycle-hero-top">
          <div>
            <div class="cycle-hero-eyebrow">Kadın Sağlığı &amp; Fizyoloji</div>
            <h3 class="cycle-hero-phase" style="color:${esc(info?.phaseColor || "var(--text)")};">${esc(info?.phaseLabel || "Döngü Takibi")}</h3>
          </div>
          <div class="cycle-hero-day mono">${info?.hasData ? `Gün ${info.cycleDay}<span>/${info.cycleLength}</span>` : "--"}</div>
        </div>
        ${info?.hasData ? `
        <div class="cycle-progress-track">
          <div class="cycle-progress-fill" style="width:${info.progressPct}%; background:${esc(info.phaseColor)};"></div>
        </div>` : ""}
        <p class="cycle-hero-tip">${esc(info?.phaseTip || "")}</p>
        ${info?.hasData ? `<div class="cycle-hero-sub mono">Tahmini sonraki dönem: ${esc(fmtTrShort(info.nextPeriodIso))} (${info.daysUntilNext > 0 ? `${info.daysUntilNext} gün kaldı` : "bugün / yaklaşıyor"})</div>` : ""}
      </div>

      <form class="cycle-log-form" onsubmit="window.GarminCycle.saveCycleEntry(event)">
        <div class="cycle-form-title">Dönem Başlangıcı &amp; Semptom Ekle</div>
        <div class="st-form-2col">
          <div class="field">
            <label for="cycle-inp-start">Başlangıç Tarihi</label>
            <input id="cycle-inp-start" type="date" required value="${esc(todayIso)}" max="${esc(todayIso)}" />
          </div>
          <div class="field">
            <label for="cycle-inp-end">Bitiş Tarihi (opsiyonel)</label>
            <input id="cycle-inp-end" type="date" max="${esc(shiftIso(todayIso, 15))}" />
          </div>
          <div class="field">
            <label for="cycle-inp-flow">Akış Yoğunluğu</label>
            <select id="cycle-inp-flow">
              <option value="medium">Orta</option>
              <option value="light">Hafif</option>
              <option value="heavy">Yoğun</option>
              <option value="spotting">Lekelenme</option>
            </select>
          </div>
          <div class="field">
            <label for="cycle-inp-mood">Enerji / Ruh Hali</label>
            <input id="cycle-inp-mood" type="text" placeholder="Örn. Dengeli, hassas, dinç" maxlength="60" />
          </div>
        </div>
        <div class="cycle-symptom-chips" id="cycle-symptom-chips">
          ${SYMPTOM_OPTIONS.map((s) => `<button type="button" class="cycle-sym-chip" data-sym="${esc(s.id)}" onclick="this.classList.toggle('is-on')">${esc(s.label)}</button>`).join("")}
        </div>
        <div class="cycle-form-actions">
          <button type="submit" class="btn btn-primary" id="btn-save-cycle">Dönem Kaydet</button>
        </div>
      </form>

      <div class="cycle-prefs-card">
        <div class="cycle-form-title">Döngü Varsayılanları</div>
        <div class="st-form-2col">
          <div class="field">
            <label for="cycle-pref-length">Ortalama Döngü (gün)</label>
            <input id="cycle-pref-length" type="number" min="18" max="45" value="${esc(cycLen)}" />
          </div>
          <div class="field">
            <label for="cycle-pref-period">Kanama Süresi (gün)</label>
            <input id="cycle-pref-period" type="number" min="2" max="12" value="${esc(perLen)}" />
          </div>
        </div>
        <div class="cycle-form-actions">
          <button type="button" class="btn btn-sm" onclick="window.GarminCycle.saveCyclePrefs()">Süreleri Güncelle</button>
        </div>
      </div>

      <div class="cycle-history-card">
        <div class="cycle-form-title">Dönem Geçmişi</div>
        ${historyHtml}
      </div>
    `;
  }

  async function saveCycleEntry(ev) {
    ev.preventDefault();
    if (!_state.sb || !_state.auth?.userId) return;
    const startDate = document.getElementById("cycle-inp-start")?.value;
    const endDate = document.getElementById("cycle-inp-end")?.value || null;
    const flow = document.getElementById("cycle-inp-flow")?.value || "medium";
    const mood = document.getElementById("cycle-inp-mood")?.value?.trim() || null;
    const symptoms = Array.from(document.querySelectorAll("#cycle-symptom-chips .cycle-sym-chip.is-on"))
      .map((el) => el.getAttribute("data-sym"))
      .filter(Boolean);

    if (!startDate) return;
    const btn = document.getElementById("btn-save-cycle");
    if (btn) btn.disabled = true;

    try {
      const { error } = await _state.sb.from("menstrual_cycles").upsert(
        {
          user_id: _state.auth.userId,
          start_date: startDate,
          end_date: endDate,
          flow_intensity: flow,
          symptoms,
          mood,
          source: "manual",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,start_date" }
      );
      if (error) throw error;
      await initForUser(_state.settings, _state.auth, _state.sb);
      window.renderDashboard?.();
      window.showToast?.("Döngü kaydı kaydedildi.");
    } catch (err) {
      window.showToast?.(`Kayıt hatası: ${err.message || err}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function saveCyclePrefs() {
    if (!_state.sb || !_state.auth?.userId) return;
    const cLen = Number(document.getElementById("cycle-pref-length")?.value || 28);
    const pLen = Number(document.getElementById("cycle-pref-period")?.value || 5);
    const cycle_length_days = Math.min(45, Math.max(18, Math.round(cLen)));
    const period_length_days = Math.min(12, Math.max(2, Math.round(pLen)));
    try {
      const { error } = await _state.sb
        .from("athlete_settings")
        .update({ cycle_length_days, period_length_days, updated_at: new Date().toISOString() })
        .eq("user_id", _state.auth.userId);
      if (error) throw error;
      if (_state.settings) {
        _state.settings.cycle_length_days = cycle_length_days;
        _state.settings.period_length_days = period_length_days;
      }
      renderDashboardCard();
      renderHealthPanel();
      window.renderDashboard?.();
      window.showToast?.("Döngü süreleri güncellendi.");
    } catch (err) {
      window.showToast?.(`Hata: ${err.message || err}`);
    }
  }

  async function deleteCycle(id) {
    if (!_state.sb || !_state.auth?.userId || !id) return;
    try {
      const { error } = await _state.sb
        .from("menstrual_cycles")
        .delete()
        .eq("id", id)
        .eq("user_id", _state.auth.userId);
      if (error) throw error;
      await initForUser(_state.settings, _state.auth, _state.sb);
      window.renderDashboard?.();
      window.showToast?.("Dönem kaydı silindi.");
    } catch (err) {
      window.showToast?.(`Silinemedi: ${err.message || err}`);
    }
  }

  function openQuickLog() {
    document.querySelector('.nav-btn[data-tab="health"]')?.click();
    window.switchHealthSubTab?.("cycle");
  }

  window.GarminCycle = {
    initForUser,
    computePhase,
    getActivePhase: () => computePhase(_state.cycles, _state.settings),
    renderDashboardCard,
    renderHealthPanel,
    saveCycleEntry,
    saveCyclePrefs,
    deleteCycle,
    openQuickLog,
  };
})();
