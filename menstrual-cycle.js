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
    { id: "breast", label: "Göğüs hassasiyeti" },
    { id: "acne", label: "Sivilce" },
  ];
  const PICK_SYMPTOMS = SYMPTOM_OPTIONS.filter((o) => o.id !== "high_energy");
  const DAY_FIELDS = {
    flow: { label: "Akış", opts: [["none", "Yok"], ["spotting", "Lekelenme"], ["light", "Hafif"], ["medium", "Orta"], ["heavy", "Yoğun"]] },
    mood: { label: "Ruh hali", opts: [["low", "Düşük"], ["calm", "Dengeli"], ["sensitive", "Hassas"], ["good", "İyi"]] },
    energy: { label: "Enerji", opts: [["low", "Düşük"], ["mid", "Orta"], ["high", "Yüksek"]] },
    sex: { label: "Cinsel aktivite", opts: [["none", "Yok"], ["protected", "Korunmalı"], ["unprotected", "Korunmasız"]] },
  };
  const MONTHS_TR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

  const _state = {
    sb: null,
    auth: null,
    settings: null,
    cycles: [],
    logs: {},
    bio: [],
    viewMonth: null,
    selDate: null,
    openPicker: null,
    loadedForUser: null,
    ufukTab: "today",
  };

  function isUfuk() {
    return Boolean(window.VitalArcFresh?.active() && document.documentElement.hasAttribute("data-ufuk"));
  }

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
    const n = lengths.length;
    const mean = n ? lengths.reduce((a, b) => a + b, 0) / n : avgCycleLen;
    const sd = n > 1 ? Math.sqrt(lengths.reduce((a, l) => a + (l - mean) ** 2, 0) / (n - 1)) : 0;
    const halfWidth = n < 2 ? 3 : Math.min(7, Math.max(1, Math.round(sd * 1.5)));
    const confidence = n < 3 || sd > 4 ? "low" : n >= 4 && sd <= 2 ? "high" : "mid";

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
      cycleLengths: lengths.slice().reverse(),
      nextPeriodEarliest: shiftIso(nextPeriodIso, -halfWidth),
      nextPeriodLatest: shiftIso(nextPeriodIso, halfWidth),
      confidence,
    };
  }

  function updateVisibility(isFemale) {
    const dashCard = document.getElementById("cycle-dashboard-card");
    const subBtn = document.getElementById("health-sub-btn-cycle");
    if (dashCard) dashCard.classList.toggle("hidden", !isFemale);
    if (subBtn) subBtn.classList.toggle("hidden", !isFemale);
  }

  async function initForUser(settings, auth, sb) {
    const nextUid = auth?.userId || null;
    if (_state.loadedForUser !== nextUid) {
      _state.ufukTab = "today";
      _state.loadedForUser = nextUid;
    }
    _state.settings = settings || null;
    _state.auth = auth || null;
    _state.sb = sb || null;

    const female = isFemaleProfile(settings);
    updateVisibility(female);
    if (!female || !sb || !auth?.userId) {
      _state.cycles = [];
      _state.logs = {};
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

    try {
      const { data, error } = await sb
        .from("cycle_day_logs")
        .select("*")
        .eq("user_id", auth.userId)
        .gte("log_date", shiftIso(getTodayIso(), -400));
      if (!error) {
        _state.logs = {};
        (data || []).forEach((r) => { _state.logs[String(r.log_date).slice(0, 10)] = r; });
      }
    } catch (_) {}

    try {
      const { data, error } = await sb
        .from("daily_biometrics")
        .select("log_date,rhr,hrv_nightly_avg,skin_temp_deviation")
        .eq("user_id", auth.userId)
        .order("log_date", { ascending: false })
        .limit(200);
      if (!error) _state.bio = Array.isArray(data) ? data : [];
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

  const CONF_LABEL = { low: "düşük", mid: "orta", high: "yüksek" };
  const IC = {
    flow: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    mood: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
    energy: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
    symptoms: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    sex: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    done: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>',
  };

  function fmtTrLong(iso) {
    try {
      return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
    } catch (_) {
      return iso;
    }
  }

  function daysBetween(a, b) {
    return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  }

  function rangeIsoSet(startIso, len, into) {
    for (let i = 0; i < len; i++) into.add(shiftIso(startIso, i));
  }

  function buildDayMarks(info) {
    const period = new Set();
    const predicted = new Set();
    const ovul = new Set();
    const perLen = Number(info?.periodLength || 5);
    _state.cycles.forEach((c) => {
      if (!c?.start_date) return;
      const st = String(c.start_date).slice(0, 10);
      const span = c.end_date ? daysBetween(st, String(c.end_date).slice(0, 10)) + 1 : perLen;
      rangeIsoSet(st, Math.min(14, Math.max(1, span)), period);
    });
    if (info?.hasData) {
      const today = getTodayIso();
      const starts = [info.latestStart, shiftIso(info.latestStart, info.cycleLength), shiftIso(info.latestStart, info.cycleLength * 2)];
      starts.forEach((st, i) => {
        rangeIsoSet(shiftIso(st, info.ovulDay - 2), 3, ovul);
        if (i > 0) {
          const tmp = new Set();
          rangeIsoSet(st, perLen, tmp);
          tmp.forEach((d) => { if (d > today && !period.has(d)) predicted.add(d); });
        }
      });
    }
    return { period, predicted, ovul };
  }

  function renderRing(info) {
    const R = 84;
    const C = 2 * Math.PI * R;
    const segs = [
      [info.periodLength, "#d88496"],
      [Math.max(0, info.ovulDay - 2 - info.periodLength), "#5ba87d"],
      [3, "#d4943a"],
      [Math.max(0, info.cycleLength - info.ovulDay - 1), "#b58bd6"],
    ];
    let off = 0;
    const arcs = segs
      .map(([n, col]) => {
        const len = (n / info.cycleLength) * C;
        const el = len > 0
          ? `<circle cx="100" cy="100" r="${R}" fill="none" stroke="${col}" stroke-width="10" stroke-dasharray="${Math.max(len - 3, 1).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 100 100)" opacity="${col === "#d4943a" ? 1 : 0.5}"/>`
          : "";
        off += len;
        return el;
      })
      .join("");
    const ang = Math.min(1, (info.cycleDay - 0.5) / info.cycleLength) * 2 * Math.PI - Math.PI / 2;
    const mx = (100 + R * Math.cos(ang)).toFixed(1);
    const my = (100 + R * Math.sin(ang)).toFixed(1);
    return `<svg class="cy-ring-svg" viewBox="0 0 200 200" role="img" aria-label="${esc(`${info.cycleLength} günlük döngüde ${info.cycleDay}. gün, ${info.phaseLabel}`)}">${arcs}<circle cx="${mx}" cy="${my}" r="8" fill="currentColor" stroke="var(--cy-ring-ground, #131412)" stroke-width="3"/></svg>`;
  }

  function renderHero(info) {
    if (!info?.hasData) {
      return `
      <div class="cycle-hero-card">
        <div class="cycle-hero-eyebrow">Döngü</div>
        <h3 class="cycle-hero-phase" style="color:${esc(info?.phaseColor || "var(--text)")};">${esc(info?.phaseLabel || "Döngü takibi")}</h3>
        <p class="cycle-hero-tip">${esc(info?.phaseTip || "")}</p>
        <p class="cycle-hero-tip">Aşağıdaki takvimden dönemin başladığı günü seç ve “Dönem başladı” satırına dokun.</p>
      </div>`;
    }
    const late = info.daysUntilNext < 0;
    const nextTxt = late
      ? `Tahmini tarih ${Math.abs(info.daysUntilNext)} gün geçti`
      : info.daysUntilNext === 0
      ? "Dönemin bugün başlayabilir"
      : `${info.daysUntilNext} gün sonra`;
    const nLen = info.cycleLengths.length;
    const lo = nLen ? Math.min(...info.cycleLengths) : null;
    const hi = nLen ? Math.max(...info.cycleLengths) : null;
    const basis = nLen >= 2 ? (lo === hi ? `Son ${nLen} döngünün hepsi ${lo} gün.` : `Son ${nLen} döngün ${lo}–${hi} gün arasında.`) : "Henüz yeterli döngü kaydı yok; kayıt arttıkça aralık daralır.";
    return `
      <div class="cycle-hero-card">
        <div class="cy-ring">
          ${renderRing(info)}
          <div class="cy-ring-center">
            <span class="cycle-hero-eyebrow">Gün</span>
            <span class="cy-ring-day mono">${esc(info.cycleDay)}<small>/${esc(Math.max(info.cycleLength, info.cycleDay))}</small></span>
            <span class="cy-ring-phase" style="color:${esc(info.phaseColor)};">${esc(info.phaseLabel)}</span>
          </div>
        </div>
        <p class="cycle-hero-tip">${esc(info.phaseTip)}</p>
      </div>
      <div class="cycle-hero-card">
        <div class="cycle-hero-eyebrow">Sonraki dönem</div>
        <div class="cy-next mono">${esc(fmtTrShort(info.nextPeriodEarliest))} – ${esc(fmtTrShort(info.nextPeriodLatest))}</div>
        <div class="cycle-hero-sub">En olası ${esc(fmtTrShort(info.nextPeriodIso))} · ${esc(nextTxt)} · güven: ${esc(CONF_LABEL[info.confidence])}</div>
        <div class="cycle-hero-sub">${esc(basis)}</div>
      </div>`;
  }

  function renderCalendar(info) {
    const todayIso = getTodayIso();
    if (!_state.viewMonth) _state.viewMonth = todayIso.slice(0, 7);
    if (!_state.selDate) _state.selDate = todayIso;
    const [y, m] = _state.viewMonth.split("-").map(Number);
    const first = `${_state.viewMonth}-01`;
    const dow = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const marks = buildDayMarks(info);
    let cells = ["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"].map((d) => `<div class="cy-dow">${d}</div>`).join("");
    cells += '<div></div>'.repeat(dow);
    for (let d = 1; d <= dim; d++) {
      const iso = `${_state.viewMonth}-${String(d).padStart(2, "0")}`;
      const cls = ["cy-day"];
      if (marks.period.has(iso)) cls.push("is-period");
      else if (marks.predicted.has(iso)) cls.push("is-predicted");
      else if (marks.ovul.has(iso)) cls.push("is-ovul");
      if (_state.logs[iso]) cls.push("has-log");
      if (iso === todayIso) cls.push("is-today");
      if (iso === _state.selDate) cls.push("is-sel");
      cells += `<button type="button" class="${cls.join(" ")}" data-cy-day="${iso}" aria-label="${esc(fmtTrLong(iso))}" aria-pressed="${iso === _state.selDate}">${d}</button>`;
    }
    return `
      <div class="cycle-hero-card">
        <div class="cy-cal-head">
          <button type="button" class="cy-nav" data-cy-nav="-1" aria-label="Önceki ay">‹</button>
          <strong>${esc(MONTHS_TR[m - 1])} ${esc(y)}</strong>
          <button type="button" class="cy-nav" data-cy-nav="1" aria-label="Sonraki ay">›</button>
        </div>
        <div class="cy-cal">${cells}</div>
        <div class="cy-legend">
          <span><i class="cy-sw is-period"></i>Dönem</span>
          <span><i class="cy-sw is-predicted"></i>Tahmin</span>
          <span><i class="cy-sw is-ovul"></i>Yumurtlama penceresi</span>
          <span><i class="cy-sw has-log"></i>Kayıt var</span>
        </div>
      </div>`;
  }

  function dayRow(field, icon, title, valueTxt) {
    const open = _state.openPicker === field;
    const def = DAY_FIELDS[field];
    const log = _state.logs[_state.selDate] || {};
    let opts = "";
    if (open) {
      const items = field === "symptoms"
        ? PICK_SYMPTOMS.map((o) => [o.id, o.label, (log.symptoms || []).includes(o.id)])
        : def.opts.map(([v, l]) => [v, l, log[field] === v]);
      opts = `<div class="cy-opts">${items
        .map(([v, l, on]) => `<button type="button" class="cy-opt${on ? " is-on" : ""}" data-cy-opt="${esc(field)}:${esc(v)}" aria-pressed="${on}"><span>${esc(l)}</span><b aria-hidden="true">${on ? "✓" : ""}</b></button>`)
        .join("")}</div>`;
    }
    return `
      <button type="button" class="quick-action-item" data-cy-row="${esc(field)}" aria-expanded="${open}">
        <span class="quick-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icon}</svg></span>
        <div class="quick-action-body"><strong>${esc(title)}</strong></div>
        <span class="cy-val">${esc(valueTxt || "Seç")}</span>
        <span class="quick-action-chevron" aria-hidden="true">${open ? "⌄" : "›"}</span>
      </button>${opts}`;
  }

  function renderDaySheet(info) {
    const todayIso = getTodayIso();
    const sel = _state.selDate || todayIso;
    const isFuture = sel > todayIso;
    const log = _state.logs[sel] || {};
    const label = (field) => DAY_FIELDS[field].opts.find(([v]) => v === log[field])?.[1] || "";
    const symTxt = (log.symptoms || []).map((id) => SYMPTOM_OPTIONS.find((o) => o.id === id)?.label || id).join(", ");

    const startOnSel = _state.cycles.find((c) => String(c.start_date).slice(0, 10) === sel);
    const latestBefore = _state.cycles
      .filter((c) => String(c.start_date).slice(0, 10) <= sel)
      .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)))[0];
    const sinceStart = latestBefore ? daysBetween(String(latestBefore.start_date).slice(0, 10), sel) : null;
    const ongoing = sinceStart !== null && sinceStart < 10;
    let periodRow = "";
    if (!isFuture) {
      if (startOnSel) {
        periodRow = `<button type="button" class="quick-action-item" data-cy-del="${esc(startOnSel.id)}"><span class="quick-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC.done}</svg></span><div class="quick-action-body"><strong>Dönem bu gün başladı</strong><span>Yanlışsa kaldırmak için dokun</span></div><span class="quick-action-chevron" aria-hidden="true">›</span></button>`;
      } else if (ongoing) {
        const endIso = latestBefore.end_date ? String(latestBefore.end_date).slice(0, 10) : null;
        periodRow = `<button type="button" class="quick-action-item" data-cy-act="end"><span class="quick-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC.done}</svg></span><div class="quick-action-body"><strong>Dönem bitti</strong><span>${endIso === sel ? "Bitiş bu güne kayıtlı" : "Bitişi bu güne al"}</span></div><span class="quick-action-chevron" aria-hidden="true">›</span></button>`;
      } else {
        periodRow = `<button type="button" class="quick-action-item" data-cy-act="start"><span class="quick-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC.flow}</svg></span><div class="quick-action-body"><strong>Dönem başladı</strong><span>Bu günü yeni döngünün ilk günü yap</span></div><span class="quick-action-chevron" aria-hidden="true">›</span></button>`;
      }
    }

    const dayNo = info?.hasData && sel >= info.latestStart ? daysBetween(info.latestStart, sel) + 1 : null;
    const head = `${sel === todayIso ? "Bugün" : esc(fmtTrLong(sel))}${sel === todayIso ? ` · ${esc(fmtTrLong(sel))}` : ""}`;
    return `
      <div class="cycle-hero-card">
        <div class="cycle-hero-top">
          <h3 class="cycle-hero-phase">${head}</h3>
          ${dayNo && dayNo <= (info.cycleLength + 10) ? `<span class="cycle-hero-eyebrow mono">Gün ${esc(dayNo)}</span>` : ""}
        </div>
        ${isFuture
          ? `<p class="cycle-hero-tip">Gelecek günler için kayıt yapılamaz.</p>`
          : `<div class="me-group-card quick-actions-list cy-rows">
              ${periodRow}
              ${dayRow("flow", IC.flow, "Akış", label("flow"))}
              ${dayRow("mood", IC.mood, "Ruh hali", label("mood"))}
              ${dayRow("energy", IC.energy, "Enerji", label("energy"))}
              ${dayRow("symptoms", IC.symptoms, "Belirtiler", symTxt)}
              ${dayRow("sex", IC.sex, "Cinsel aktivite", label("sex"))}
            </div>`}
      </div>`;
  }

  function renderLengthChart(info) {
    const ls = info?.cycleLengths || [];
    if (!ls.length) return "";
    const max = Math.max(...ls, info.cycleLength);
    const avg = Math.round(ls.reduce((a, b) => a + b, 0) / ls.length);
    return `
      <div class="cycle-hero-card">
        <div class="cycle-form-title">Döngü uzunluğun</div>
        <div class="cy-bars" role="img" aria-label="${esc(`Son ${ls.length} döngü: ${ls.join(", ")} gün`)}">
          ${ls.map((l) => `<div class="cy-bar"><span class="mono">${esc(l)}</span><i style="height:${Math.round((l / max) * 100)}%"></i></div>`).join("")}
        </div>
        <div class="cycle-hero-sub">Ortalama ${esc(avg)} gün${Math.min(...ls) === Math.max(...ls) ? "" : ` · ${esc(Math.min(...ls))}–${esc(Math.max(...ls))} arası`}</div>
      </div>`;
  }

  // Aşama 2: döngü fazına göre kişisel bulgular + cilt ısısıyla yumurtlama doğrulaması (salt okunur)
  function phaseOfCycleDay(day, periodLen, ovulDay) {
    if (day <= periodLen) return "menstrual";
    if (day < ovulDay - 1) return "follicular";
    if (day <= ovulDay + 1) return "ovulation";
    return "luteal";
  }

  function cycleDayFor(iso, starts) {
    const st = starts.find((x) => x <= iso);
    if (!st) return null;
    const d = daysBetween(st, iso) + 1;
    return d >= 1 && d <= 45 ? { day: d, start: st } : null;
  }

  function computeInsights(info) {
    if (!info?.hasData) return null;
    const starts = _state.cycles.map((c) => String(c.start_date).slice(0, 10)).sort().reverse();
    const bio = (_state.bio || []).filter((b) => b?.log_date).slice().sort((a, b) => String(a.log_date).localeCompare(String(b.log_date)));
    const groups = { menstrual: [], follicular: [], ovulation: [], luteal: [] };
    bio.forEach((b) => {
      const iso = String(b.log_date).slice(0, 10);
      const cd = cycleDayFor(iso, starts);
      if (cd) groups[phaseOfCycleDay(cd.day, info.periodLength, info.ovulDay)].push(b);
    });
    const avg = (arr, key) => {
      const v = arr.filter((x) => x[key] != null).map((x) => Number(x[key])).filter((n) => Number.isFinite(n));
      return { n: v.length, m: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null };
    };
    const metrics = [
      { key: "rhr", label: "Dinlenik nabız", unit: "bpm", dec: 0 },
      { key: "hrv_nightly_avg", label: "HRV", unit: "ms", dec: 0 },
      { key: "skin_temp_deviation", label: "Cilt ısısı", unit: "°C", dec: 2 },
    ].map((m) => ({
      ...m,
      fol: avg(groups.follicular, m.key),
      lut: avg(groups.luteal, m.key),
    })).filter((m) => m.fol.n >= 3 && m.lut.n >= 3);

    // Cilt ısısı kayması: ardışık 3 gün, önceki 6 günün ortalamasından ≥0,2 yüksek
    let shift = null;
    const cur = bio.filter((b) => b.skin_temp_deviation != null && String(b.log_date).slice(0, 10) >= info.latestStart);
    for (let i = 6; i + 2 < cur.length && !shift; i++) {
      const base = cur.slice(i - 6, i).map((b) => Number(b.skin_temp_deviation));
      if (base.length < 6) continue;
      const bm = base.reduce((a, b) => a + b, 0) / base.length;
      const next = cur.slice(i, i + 3).map((b) => Number(b.skin_temp_deviation));
      if (next.every((t) => t >= bm + 0.2)) {
        const iso = String(cur[i].log_date).slice(0, 10);
        shift = { iso, day: daysBetween(info.latestStart, iso) + 1 };
      }
    }
    return { metrics, shift };
  }

  function renderInsights(info) {
    const ins = computeInsights(info);
    if (!ins) return "";
    const rows = ins.metrics.map((m) => {
      const diff = m.lut.m - m.fol.m;
      const sign = diff >= 0 ? "+" : "−";
      const abs = Math.abs(diff).toFixed(m.dec);
      return `
        <div class="cycle-history-row">
          <div class="cycle-history-main">
            <strong>${esc(m.label)}</strong>
            <span class="cycle-history-meta">Foliküler ${esc(m.fol.m.toFixed(m.dec))} → Luteal ${esc(m.lut.m.toFixed(m.dec))} ${esc(m.unit)} · ${esc(m.fol.n)} / ${esc(m.lut.n)} gün</span>
          </div>
          <span class="mono">${esc(sign + abs)}</span>
        </div>`;
    }).join("");
    let shiftHtml = "";
    if (ins.shift) {
      const est = ins.shift.day - 1;
      const gap = est - info.ovulDay;
      const cmp = gap === 0 ? "takvim tahminiyle aynı gün" : `takvim tahmininden ${Math.abs(gap)} gün ${gap > 0 ? "geç" : "erken"}`;
      shiftHtml = `
        <div class="cycle-history-row">
          <div class="cycle-history-main">
            <strong>Yumurtlama doğrulandı</strong>
            <span class="cycle-history-meta">Cilt ısısı ${esc(fmtTrShort(ins.shift.iso))} (G${esc(ins.shift.day)}) tarihinde kalıcı yükseldi; yumurtlama büyük olasılıkla G${esc(est)} civarı (${esc(cmp)}).</span>
          </div>
        </div>`;
    }
    const body = rows || shiftHtml
      ? `${shiftHtml}${rows}<div class="cycle-hero-sub">Kendi verinden hesaplanır; tıbbi tanı değildir.</div>`
      : `<p class="card-sub">Bulgular, saatin verisiyle en az bir tam döngü birikince burada belirir.</p>`;
    return `
      <div class="cycle-hero-card">
        <div class="cycle-form-title">Döngünün vücuduna etkisi</div>
        ${body}
      </div>`;
  }

  // Aşama 3: belirti–faz ilişkisi + doktor özeti (salt okunur; kayıt cycle_day_logs'tan)
  const PHASE_AT = { menstrual: "Regl döneminde", follicular: "Foliküler fazda", ovulation: "Yumurtlama penceresinde", luteal: "Luteal fazda" };

  function symptomStats(info, sinceIso) {
    const starts = _state.cycles.map((c) => String(c.start_date).slice(0, 10)).sort().reverse();
    const stats = {};
    Object.values(_state.logs).forEach((l) => {
      const iso = String(l.log_date).slice(0, 10);
      if (sinceIso && iso < sinceIso) return;
      const items = (l.symptoms || []).map((id) => SYMPTOM_OPTIONS.find((o) => o.id === id)?.label || id);
      if (l.energy === "low") items.push("Düşük enerji");
      if (l.mood === "low") items.push("Düşük ruh hali");
      if (!items.length) return;
      const cd = cycleDayFor(iso, starts);
      const ph = cd ? phaseOfCycleDay(cd.day, info.periodLength, info.ovulDay) : null;
      items.forEach((name) => {
        const st = stats[name] || (stats[name] = { total: 0, byPhase: {} });
        st.total += 1;
        if (ph) st.byPhase[ph] = (st.byPhase[ph] || 0) + 1;
      });
    });
    return stats;
  }

  function renderSymptomPattern(info) {
    if (!info?.hasData) return "";
    const rows = Object.entries(symptomStats(info))
      .filter(([, st]) => st.total >= 3)
      .map(([name, st]) => {
        const [ph, n] = Object.entries(st.byPhase).sort((a, b) => b[1] - a[1])[0] || [];
        return ph && n / st.total >= 0.5 ? { name, total: st.total, ph, n } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.total - a.total)
      .slice(0, 4);
    if (!rows.length) return "";
    return `
      <div class="cycle-hero-card">
        <div class="cycle-form-title">Belirtilerin döngüyle ilişkisi</div>
        ${rows.map((r) => `
          <div class="cycle-history-row">
            <div class="cycle-history-main">
              <strong>${esc(r.name)}</strong>
              <span class="cycle-history-meta">${esc(r.total)} kaydın ${esc(r.n)}'i ${esc(PHASE_AT[r.ph])}</span>
            </div>
          </div>`).join("")}
        <div class="cycle-hero-sub">Günlük kayıtlarından hesaplanır; tıbbi tanı değildir.</div>
      </div>`;
  }

  function buildDoctorSummary(info) {
    const list = _state.cycles.slice().sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)));
    const ls = info?.cycleLengths || [];
    const periods = list
      .filter((c) => c.end_date)
      .map((c) => daysBetween(String(c.start_date).slice(0, 10), String(c.end_date).slice(0, 10)) + 1)
      .filter((n) => n >= 1 && n <= 14);
    const lines = ["VitalArc · Adet döngüsü özeti", `Hazırlanma: ${fmtTrLong(getTodayIso())}`, ""];
    lines.push(`Kayıtlı dönem sayısı: ${list.length}`);
    if (ls.length) {
      const mn = Math.min(...ls);
      const mx = Math.max(...ls);
      lines.push(`Döngü uzunluğu: ortalama ${Math.round(ls.reduce((a, b) => a + b, 0) / ls.length)} gün (${mn}–${mx}) · son ${ls.length} döngü: ${ls.join(", ")}`);
      if (mx - mn > 7) lines.push("Not: döngü uzunlukları arasında 7 günden fazla fark var (düzensizlik olabilir).");
    }
    if (periods.length) lines.push(`Kanama süresi: ortalama ${Math.round(periods.reduce((a, b) => a + b, 0) / periods.length)} gün (${periods.length} kayıt)`);
    lines.push("", "Son dönem başlangıçları:");
    list.slice(0, 6).forEach((c) => lines.push(`- ${fmtTrLong(String(c.start_date).slice(0, 10))}`));
    const stats = Object.entries(symptomStats(info, shiftIso(getTodayIso(), -90))).sort((a, b) => b[1].total - a[1].total).slice(0, 5);
    if (stats.length) {
      lines.push("", "Son 90 günde sık kaydedilen belirtiler:");
      stats.forEach(([name, st]) => lines.push(`- ${name}: ${st.total} gün`));
    }
    lines.push("", "Kullanıcının kendi kayıtlarından derlenmiştir; tanı değildir.");
    return lines.join("\n");
  }

  function renderDoctorSummary(info) {
    if (!info?.hasData || _state.cycles.length < 2) return "";
    return `
      <div class="cycle-hero-card">
        <div class="cycle-form-title">Doktor için özet</div>
        <p class="cycle-hero-tip">Döngü uzunluğun, kanama süren ve son dönemlerin tek bir metinde.</p>
        <div class="cycle-form-actions"><button type="button" class="btn btn-sm" data-cy-act="share">Özeti paylaş</button></div>
      </div>`;
  }

  async function shareDoctorSummary() {
    const text = buildDoctorSummary(computePhase(_state.cycles, _state.settings));
    try {
      if (window.VitalArcApp?.shareText && window.VitalArcApp.shareText(text, "VitalArc Döngü Özeti")) return;
      if (navigator.share) {
        await navigator.share({ title: "VitalArc Döngü Özeti", text });
        return;
      }
      await navigator.clipboard.writeText(text);
      window.showToast?.("Özet panoya kopyalandı.");
    } catch (e) {
      if (e?.name === "AbortError") return;
      window.showToast?.("Paylaşılamadı.");
    }
  }

  function renderMore(info, cycLen, perLen) {
    const historyHtml = _state.cycles.length
      ? _state.cycles
          .map((c) => {
            const syms = Array.isArray(c.symptoms) && c.symptoms.length
              ? c.symptoms.map((sid) => SYMPTOM_OPTIONS.find((o) => o.id === sid)?.label || sid).join(", ")
              : "";
            const flowTxt = FLOW_LABELS[c.flow_intensity] || "";
            const srcTxt = c.source === "garmin" ? "Garmin" : c.source === "health_connect" ? "Health Connect" : null;
            return `
            <div class="cycle-history-row">
              <div class="cycle-history-main">
                <strong class="mono">${esc(fmtTrShort(c.start_date))}${c.end_date ? ` – ${esc(fmtTrShort(c.end_date))}` : ""}</strong>
                <span class="cycle-history-meta">${[flowTxt, syms, srcTxt].filter(Boolean).map(esc).join(" · ") || "Kayıtlı dönem"}</span>
              </div>
              <button type="button" class="btn btn-sm" data-cy-del="${esc(c.id)}" aria-label="Kaydı sil">Sil</button>
            </div>`;
          })
          .join("")
      : `<p class="card-sub">Henüz dönem kaydı yok.</p>`;
    return `
      <details class="cycle-hero-card cy-more"${isUfuk() ? " open" : ""}>
        <summary class="cycle-form-title">Geçmiş ve varsayılanlar</summary>
        <div class="st-form-2col">
          <div class="field">
            <label for="cycle-pref-length">Ortalama döngü (gün)</label>
            <input id="cycle-pref-length" type="number" min="18" max="45" value="${esc(cycLen)}" />
          </div>
          <div class="field">
            <label for="cycle-pref-period">Kanama süresi (gün)</label>
            <input id="cycle-pref-period" type="number" min="2" max="12" value="${esc(perLen)}" />
          </div>
        </div>
        <div class="cycle-form-actions"><button type="button" class="btn btn-sm" data-cy-act="prefs">Süreleri güncelle</button></div>
        <div class="cycle-form-title" style="margin-top:14px">Dönem geçmişi</div>
        ${historyHtml}
      </details>`;
  }

  function renderUfukToday(info, cycLen) {
    const lastSub = info?.hasData
      ? `${fmtTrLong(info.latestStart)} · ${info.phaseLabel}`
      : (info?.phaseLabel || "Başlangıç tarihi bekleniyor");
    const lastVal = info?.hasData ? `${info.cycleDay}. gün` : "Kurulum";
    const avgSub = info?.hasData
      ? (info.cycleLengths?.length >= 2
        ? `Son kayıtlar · sonraki ${fmtTrShort(info.nextPeriodEarliest)} – ${fmtTrShort(info.nextPeriodLatest)}`
        : `Varsayılan · sonraki ${fmtTrShort(info.nextPeriodIso)}`)
      : "Varsayılan süre";
    const histSub = _state.cycles.length ? `${_state.cycles.length} dönem kaydı` : "Önceki döngüler";
    return `
      ${renderCalendar(info)}
      <div class="ufuk-cy-rows">
        <div class="ufuk-cy-row">
          <div class="ufuk-cy-row-main">
            <strong>Son başlangıç</strong>
            <small>${esc(lastSub)}</small>
          </div>
          <span class="ufuk-cy-row-val mono">${esc(lastVal)}</span>
        </div>
        <div class="ufuk-cy-row">
          <div class="ufuk-cy-row-main">
            <strong>Ortalama döngü</strong>
            <small>${esc(avgSub)}</small>
          </div>
          <span class="ufuk-cy-row-val mono">${esc(cycLen)} gün</span>
        </div>
        <button type="button" class="ufuk-cy-row" data-cy-tab="history">
          <div class="ufuk-cy-row-main">
            <strong>Kayıt geçmişi</strong>
            <small>${esc(histSub)}</small>
          </div>
          <span class="ufuk-cy-row-val">İncele ›</span>
        </button>
      </div>
      <div class="ufuk-cy-privacy">
        <strong>Gizlilik</strong>
        <p>Döngü kayıtların yalnızca senin hesabına bağlıdır. Döngü bildirimleri telefona gönderilmez; tahminler bilgilendirme amaçlıdır ve doğum kontrolü yerine geçmez.</p>
      </div>
      <button type="button" class="ufuk-cy-primary" data-cy-tab="calendar">Kayıt ekle</button>`;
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
    bindPanel(wrap);

    const cycLen = Number(_state.settings?.cycle_length_days || info?.cycleLength || 28);
    const perLen = Number(_state.settings?.period_length_days || info?.periodLength || 5);
    if (isUfuk()) {
      const tab = ["today", "calendar", "history"].includes(_state.ufukTab) ? _state.ufukTab : "today";
      _state.ufukTab = tab;
      const tabBtn = (id, label) => `<button type="button" role="tab" aria-selected="${tab === id}" class="${tab === id ? "is-active" : ""}" data-cy-tab="${id}">${label}</button>`;
      const content = tab === "today"
        ? renderUfukToday(info, cycLen)
        : tab === "calendar"
        ? `${renderCalendar(info)}${renderDaySheet(info)}`
        : `${renderHero(info)}${renderLengthChart(info)}${renderInsights(info)}${renderSymptomPattern(info)}${renderDoctorSummary(info)}${renderMore(info, cycLen, perLen)}<p class="cycle-hero-sub">Döngü kayıtların yalnızca senin hesabına bağlıdır. Tahminler bilgilendirme amaçlıdır; doğum kontrolü yerine geçmez.</p>`;
      wrap.innerHTML = `
        <div class="ufuk-cy-tabs" role="tablist" aria-label="Döngü görünümleri">
          ${tabBtn("today", "Bugün")}
          ${tabBtn("calendar", "Takvim")}
          ${tabBtn("history", "Geçmiş")}
        </div>
        <div data-hc-perm="menstruation">${window.VitalArcHcDiag?.permRowHtml?.("menstruation") || ""}</div>
        ${content}
      `;
      return;
    }
    wrap.innerHTML = `
      <div data-hc-perm="menstruation">${window.VitalArcHcDiag?.permRowHtml?.("menstruation") || ""}</div>
      ${renderHero(info)}
      ${window.VitalArcFresh?.active() ? `<details class="fm-card" ${wrap.querySelector("[data-calendar][open]") ? "open" : ""} data-calendar><summary>Takvim ve günlük kayıt</summary>${renderCalendar(info)}${renderDaySheet(info)}</details>
      <details class="fm-card"><summary>Geçmiş</summary>${renderLengthChart(info)}${_state.cycles.map(c => `<p>${esc(c.start_date)} · ${esc(c.end_date || "Bitiş girilmedi")}</p>`).join("")}</details>` :
        renderCalendar(info) + renderDaySheet(info) + renderLengthChart(info)}
      ${renderInsights(info)}
      ${renderSymptomPattern(info)}
      ${renderDoctorSummary(info)}
      ${renderMore(info, cycLen, perLen)}
      <p class="cycle-hero-sub">Döngü kayıtların yalnızca senin hesabına bağlıdır. Tahminler bilgilendirme amaçlıdır; doğum kontrolü yerine geçmez.</p>
    `;
  }

  function bindPanel(wrap) {
    if (wrap.dataset.cyBound) return;
    wrap.dataset.cyBound = "1";
    wrap.addEventListener("click", (ev) => {
      const t = ev.target.closest("[data-cy-tab],[data-cy-day],[data-cy-nav],[data-cy-row],[data-cy-opt],[data-cy-act],[data-cy-del]");
      if (!t || !wrap.contains(t)) return;
      if (t.dataset.cyTab) {
        _state.ufukTab = t.dataset.cyTab;
        _state.openPicker = null;
        renderHealthPanel();
      } else if (t.dataset.cyDay) {
        _state.selDate = t.dataset.cyDay;
        _state.openPicker = null;
        if (isUfuk() && _state.ufukTab === "today") _state.ufukTab = "calendar";
        renderHealthPanel();
      } else if (t.dataset.cyNav) {
        const [y, m] = _state.viewMonth.split("-").map(Number);
        const dt = new Date(Date.UTC(y, m - 1 + Number(t.dataset.cyNav), 1));
        _state.viewMonth = dt.toISOString().slice(0, 7);
        renderHealthPanel();
      } else if (t.dataset.cyRow) {
        _state.openPicker = _state.openPicker === t.dataset.cyRow ? null : t.dataset.cyRow;
        renderHealthPanel();
      } else if (t.dataset.cyOpt) {
        const [field, value] = t.dataset.cyOpt.split(":");
        saveDayField(field, value);
      } else if (t.dataset.cyAct === "start") {
        markPeriodStart();
      } else if (t.dataset.cyAct === "end") {
        markPeriodEnd();
      } else if (t.dataset.cyAct === "share") {
        shareDoctorSummary();
      } else if (t.dataset.cyAct === "prefs") {
        saveCyclePrefs();
      } else if (t.dataset.cyDel) {
        deleteCycle(t.dataset.cyDel);
      }
    });
  }

  async function saveDayField(field, value) {
    if (!_state.sb || !_state.auth?.userId) return;
    const date = _state.selDate || getTodayIso();
    if (date > getTodayIso()) return;
    const cur = _state.logs[date] || {};
    const patch = { user_id: _state.auth.userId, log_date: date, updated_at: new Date().toISOString() };
    if (field === "symptoms") {
      const set = new Set(cur.symptoms || []);
      if (set.has(value)) set.delete(value); else set.add(value);
      patch.symptoms = Array.from(set);
    } else {
      patch[field] = cur[field] === value ? null : value;
    }
    try {
      const { error } = await _state.sb.from("cycle_day_logs").upsert(patch, { onConflict: "user_id,log_date" });
      if (error) throw error;
      _state.logs[date] = { ...cur, ...patch };
      if (field !== "symptoms") _state.openPicker = null;
      renderHealthPanel();
    } catch (err) {
      window.showToast?.(`Kayıt hatası: ${err.message || err}`);
    }
  }

  async function markPeriodStart() {
    if (!_state.sb || !_state.auth?.userId) return;
    const date = _state.selDate || getTodayIso();
    if (date > getTodayIso()) return;
    try {
      const { error } = await _state.sb.from("menstrual_cycles").upsert(
        { user_id: _state.auth.userId, start_date: date, source: "manual", updated_at: new Date().toISOString() },
        { onConflict: "user_id,start_date" }
      );
      if (error) throw error;
      await initForUser(_state.settings, _state.auth, _state.sb);
      window.renderDashboard?.();
      window.showToast?.("Dönem başlangıcı kaydedildi.");
    } catch (err) {
      window.showToast?.(`Kayıt hatası: ${err.message || err}`);
    }
  }

  async function markPeriodEnd() {
    if (!_state.sb || !_state.auth?.userId) return;
    const date = _state.selDate || getTodayIso();
    const row = _state.cycles
      .filter((c) => String(c.start_date).slice(0, 10) < date)
      .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)))[0];
    if (!row) return;
    try {
      const { error } = await _state.sb
        .from("menstrual_cycles")
        .update({ end_date: date, updated_at: new Date().toISOString() })
        .eq("id", row.id)
        .eq("user_id", _state.auth.userId);
      if (error) throw error;
      await initForUser(_state.settings, _state.auth, _state.sb);
      window.showToast?.("Dönem bitişi kaydedildi.");
    } catch (err) {
      window.showToast?.(`Kayıt hatası: ${err.message || err}`);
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
    saveCyclePrefs,
    deleteCycle,
    openQuickLog,
  };
})();
