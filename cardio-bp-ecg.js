// v171 — Tansiyon (blood_pressure_logs) ve EKG (ecg_records) modülü
// Health Connect BloodPressureRecord verileri, manuel ölçümler ve Gemini EKG PDF/görsel okumalarını
// Detaylı Grafikler altındaki Tansiyon & EKG slaytlarında ve Ana Ekran Biyometri/İkazlarında yönetir.
(function () {
  let deps = {
    sb: null,
    getAuth: () => null,
    apiCall: null,
    toast: null,
    escapeHtml: (s) =>
      String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    onChanged: null,
  };

  let _bpLogs = [];
  let _ecgRecs = [];
  let _bpChart = null;
  let _ecgChart = null;
  let _uploadingEcg = false;

  const ECG_META = {
    sinus_rhythm: { label: "Sinüs Ritmi", cls: "optimal", color: "#5ba87d" },
    afib: { label: "AFib", cls: "danger", color: "#cc584c" },
    high_hr: { label: "Yüksek Nabız", cls: "warn", color: "#d4943a" },
    low_hr: { label: "Düşük Nabız", cls: "warn", color: "#d4943a" },
    inconclusive: { label: "Sonuçsuz", cls: "muted", color: "#94a3b8" },
    poor_recording: { label: "Zayıf Kayıt", cls: "muted", color: "#64748b" },
  };

  function esc(v) {
    return deps.escapeHtml(v);
  }

  function toast(msg) {
    if (typeof deps.toast === "function") deps.toast(msg);
  }

  function classifyBp(sys, dia) {
    const s = Number(sys);
    const d = Number(dia);
    if (!Number.isFinite(s) || !Number.isFinite(d)) {
      return { label: "Veri yok", cls: "muted", color: "#7a7870" };
    }
    if (s >= 160 || d >= 100) return { label: "Evre 2 Yüksek", cls: "danger", color: "#cc584c" };
    if (s >= 140 || d >= 90) return { label: "Yüksek", cls: "warn", color: "#f59e0b" };
    if (s >= 130 || d >= 85) return { label: "Yüksek-Normal", cls: "warn", color: "#d4943a" };
    if (s >= 120 || d >= 80) return { label: "Normal", cls: "normal", color: "#38bdf8" };
    return { label: "Optimal", cls: "optimal", color: "#5ba87d" };
  }

  function ecgInfo(cls) {
    const key = String(cls || "inconclusive").toLowerCase();
    return ECG_META[key] || ECG_META.inconclusive;
  }

  // v175 — Tarihler platformdan bağımsız, uygulamanın geri kalanıyla aynı noktalı biçimde (23.11 00:00).
  let _istFmt = null;
  function istParts(ms) {
    try {
      if (!_istFmt) {
        _istFmt = new Intl.DateTimeFormat("en-GB", {
          timeZone: "Europe/Istanbul",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        });
      }
      const o = {};
      _istFmt.formatToParts(new Date(ms)).forEach((p) => {
        o[p.type] = p.value;
      });
      return { y: o.year, mo: o.month, d: o.day, h: o.hour, mi: o.minute };
    } catch (_) {
      const t = new Date(ms + 3 * 3600 * 1000).toISOString();
      return { y: t.slice(0, 4), mo: t.slice(5, 7), d: t.slice(8, 10), h: t.slice(11, 13), mi: t.slice(14, 16) };
    }
  }

  function fmtDateTimeTr(iso) {
    const ms = Date.parse(String(iso || ""));
    if (!Number.isFinite(ms)) return "--";
    const p = istParts(ms);
    return `${p.d}.${p.mo} ${p.h}:${p.mi}`;
  }

  function fmtDateShort(iso) {
    const ms = Date.parse(String(iso || ""));
    if (!Number.isFinite(ms)) return "--";
    const p = istParts(ms);
    return `${p.d}.${p.mo}`;
  }

  // v175 — Grafiklerde yatay eksen gerçek zaman (ms): aralıklar ölçüm tarihleri arasındaki süreyle orantılı.
  function timeAxisOptions(seriesMs) {
    const minMs = Math.min(...seriesMs);
    const maxMs = Math.max(...seriesMs);
    const spanMs = Math.max(maxMs - minMs, 3600 * 1000);
    const pad = spanMs * 0.04;
    const withYear = spanMs > 300 * 86400 * 1000;
    return {
      type: "linear",
      min: minMs - pad,
      max: maxMs + pad,
      ticks: {
        color: "#94a3b8",
        maxTicksLimit: 6,
        maxRotation: 0,
        callback: (v) => {
          const p = istParts(Number(v));
          if (spanMs < 2 * 86400 * 1000) return `${p.d}.${p.mo} ${p.h}:${p.mi}`;
          return withYear ? `${p.d}.${p.mo}.${String(p.y).slice(2)}` : `${p.d}.${p.mo}`;
        },
      },
      grid: { color: "rgba(148,163,184,0.08)" },
    };
  }

  function fmtTooltipTitle(items) {
    const ms = Number(items?.[0]?.parsed?.x);
    if (!Number.isFinite(ms)) return "";
    const p = istParts(ms);
    return `${p.d}.${p.mo}.${p.y} ${p.h}:${p.mi}`;
  }

  function toLocalInputValue(d = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function sourceLabel(src) {
    if (src === "health_connect") return "Galaxy Watch / HC";
    if (src === "pdf_ai") return "PDF / AI Okuma";
    return "Manuel";
  }

  function renderBpSlide() {
    const badge = document.getElementById("lab-bp-badge");
    const latestEl = document.getElementById("lab-bp-latest");
    const histEl = document.getElementById("lab-bp-history");
    const canvas = document.getElementById("labBpChart");

    const latest = _bpLogs[0] || null;
    if (badge) {
      if (latest) {
        const cat = classifyBp(latest.systolic, latest.diastolic);
        badge.textContent = `${latest.systolic}/${latest.diastolic} · ${cat.label}`;
        badge.className = `badge mono ${cat.cls === "danger" ? "badge-crit" : cat.cls === "warn" ? "badge-warn" : "badge-ok"}`;
      } else {
        badge.textContent = "Ölçüm bekleniyor";
        badge.className = "badge badge-info mono";
      }
    }

    if (latestEl) {
      if (latest) {
        const cat = classifyBp(latest.systolic, latest.diastolic);
        const pp = Number(latest.systolic) - Number(latest.diastolic);
        // v176 — Nabız (bpm) önce gösterilir; "nabız basıncı" (mmHg) nabızla karışmasın diye "Fark (büyük − küçük)" olarak etiketlenir.
        const pulseHtml =
          latest.pulse_bpm != null
            ? `<span>Nabız: <strong class="mono">${esc(latest.pulse_bpm)} bpm</strong></span>`
            : `<span>Nabız: ${latest.source === "health_connect" ? "saatten gelmedi" : "girilmedi"}</span>`;
        const noteTxt = latest.note ? `Not: ${latest.note}` : null;
        latestEl.innerHTML = `
          <div class="cardio-latest-main">
            <div>
              <div class="cardio-latest-lbl">En Son Ölçüm · ${esc(fmtDateTimeTr(latest.measured_at))}</div>
              <div class="cardio-latest-val mono">${esc(latest.systolic)} / ${esc(latest.diastolic)} <span class="cardio-unit">mmHg</span></div>
            </div>
            <span class="cardio-pill cardio-pill-${esc(cat.cls)}">${esc(cat.label)}</span>
          </div>
          <div class="cardio-meta-row">
            ${pulseHtml}
            <span title="Nabız basıncı: büyük ve küçük tansiyon arasındaki fark">Fark (büyük − küçük): <strong class="mono">${esc(pp)} mmHg</strong></span>
            <span>Kaynak: ${esc(sourceLabel(latest.source))}</span>
          </div>
          ${noteTxt ? `<div class="cardio-note">${esc(noteTxt)}</div>` : ""}`;
      } else {
        latestEl.innerHTML = `
          <div class="cardio-empty">
            Henüz tansiyon ölçümü yok. Galaxy Watch üzerinden tansiyon ölçüp Health Connect'i eşitleyebilir veya <strong>+ Ölçüm Ekle</strong> ile girebilirsiniz.
          </div>`;
      }
    }

    if (canvas && typeof Chart !== "undefined") {
      if (_bpChart) {
        _bpChart.destroy();
        _bpChart = null;
      }
      const series = [..._bpLogs].slice(0, 30).reverse();
      if (series.length > 0) {
        const xs = series.map((r) => Date.parse(r.measured_at));
        const xAxis = timeAxisOptions(xs);
        const refLine = (y) => [{ x: xAxis.min, y }, { x: xAxis.max, y }];
        const ref120 = refLine(120);
        const ref80 = refLine(80);
        const ref140 = refLine(140);
        _bpChart = new Chart(canvas, {
          type: "line",
          data: {
            datasets: [
              {
                label: "Sistolik (Büyük)",
                data: series.map((r, i) => ({ x: xs[i], y: Number(r.systolic) })),
                borderColor: "#d4943a",
                backgroundColor: "rgba(212,148,58,0.14)",
                tension: 0.3,
                pointRadius: 3.5,
                fill: false,
              },
              {
                label: "Diyastolik (Küçük)",
                data: series.map((r, i) => ({ x: xs[i], y: Number(r.diastolic) })),
                borderColor: "#38bdf8",
                backgroundColor: "rgba(56,189,248,0.14)",
                tension: 0.3,
                pointRadius: 3.5,
                fill: false,
              },
              {
                label: "Yüksek Sınır (140)",
                data: ref140,
                borderColor: "rgba(204,88,76,0.5)",
                borderDash: [4, 4],
                pointRadius: 0,
                borderWidth: 1,
                fill: false,
              },
              {
                label: "Optimal (120 / 80)",
                data: ref120,
                borderColor: "rgba(91,168,125,0.45)",
                borderDash: [4, 4],
                pointRadius: 0,
                borderWidth: 1,
                fill: false,
              },
              {
                label: "Optimal Alt (80)",
                data: ref80,
                borderColor: "rgba(91,168,125,0.35)",
                borderDash: [4, 4],
                pointRadius: 0,
                borderWidth: 1,
                fill: false,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: {
                labels: {
                  color: "#cbd5e1",
                  boxWidth: 10,
                  filter: (item) => !String(item.text || "").includes("Optimal Alt"),
                },
              },
              tooltip: {
                filter: (item) => item.datasetIndex < 2,
                callbacks: { title: fmtTooltipTitle },
              },
            },
            scales: {
              x: xAxis,
              y: { min: 50, suggestedMax: 165, ticks: { color: "#cbd5e1" }, grid: { color: "rgba(148,163,184,0.08)" } },
            },
          },
        });
      }
    }

    if (histEl) {
      if (_bpLogs.length === 0) {
        histEl.innerHTML = "";
      } else {
        histEl.innerHTML = _bpLogs
          .slice(0, 15)
          .map((r) => {
            const cat = classifyBp(r.systolic, r.diastolic);
            return `
            <div class="cardio-history-row">
              <div class="cardio-hist-left">
                <div class="cardio-hist-main">
                  <strong class="mono">${esc(r.systolic)}/${esc(r.diastolic)} mmHg</strong>
                  <span class="cardio-pill cardio-pill-${esc(cat.cls)}">${esc(cat.label)}</span>
                </div>
                <div class="cardio-hist-sub">
                  ${esc(fmtDateTimeTr(r.measured_at))}${r.pulse_bpm != null ? ` · ${esc(r.pulse_bpm)} bpm` : ""} · ${esc(sourceLabel(r.source))}${r.note ? ` · ${esc(r.note)}` : ""}
                </div>
              </div>
              <button type="button" class="cardio-del-btn" onclick="window.VitalArcCardio?.deleteBp?.('${esc(r.id)}')" aria-label="Kaydı sil">×</button>
            </div>`;
          })
          .join("");
      }
    }
  }

  function renderEcgSlide() {
    const badge = document.getElementById("lab-ecg-badge");
    const latestEl = document.getElementById("lab-ecg-latest");
    const distEl = document.getElementById("lab-ecg-dist");
    const histEl = document.getElementById("lab-ecg-history");
    const canvas = document.getElementById("labEcgChart");

    const latest = _ecgRecs[0] || null;
    if (badge) {
      if (latest) {
        const info = ecgInfo(latest.classification);
        badge.textContent = `${info.label}${latest.avg_hr != null ? ` · ${latest.avg_hr} bpm` : ""}`;
        badge.className = `badge mono ${info.cls === "danger" ? "badge-crit" : info.cls === "warn" ? "badge-warn" : "badge-ok"}`;
      } else {
        badge.textContent = "Kayıt bekleniyor";
        badge.className = "badge badge-info mono";
      }
    }

    if (latestEl) {
      if (latest) {
        const info = ecgInfo(latest.classification);
        const intervalParts = [
          latest.pr_ms != null ? `PR ${latest.pr_ms} ms` : null,
          latest.qrs_ms != null ? `QRS ${latest.qrs_ms} ms` : null,
          latest.qtc_ms != null ? `QTc ${latest.qtc_ms} ms` : null,
        ].filter(Boolean);
        latestEl.innerHTML = `
          <div class="cardio-latest-main">
            <div>
              <div class="cardio-latest-lbl">En Son EKG · ${esc(fmtDateTimeTr(latest.recorded_at))}</div>
              <div class="cardio-latest-val">${esc(info.label)}${latest.avg_hr != null ? ` <span class="cardio-unit mono">${esc(latest.avg_hr)} bpm</span>` : ""}</div>
            </div>
            <span class="cardio-pill cardio-pill-${esc(info.cls)}">${esc(sourceLabel(latest.source))}</span>
          </div>
          ${
            latest.symptoms || intervalParts.length
              ? `<div class="cardio-meta-row">${latest.symptoms ? `<span>Semptom: ${esc(latest.symptoms)}</span>` : ""}${intervalParts.map((x) => `<span class="mono">${esc(x)}</span>`).join("")}</div>`
              : ""
          }
          ${latest.ai_summary ? `<div class="cardio-note">${esc(latest.ai_summary)}</div>` : latest.note ? `<div class="cardio-note">${esc(latest.note)}</div>` : ""}`;
      } else {
        latestEl.innerHTML = `
          <div class="cardio-empty">
            Samsung Health Monitor EKG verisini Health Connect'e yazmaz; dışa aktardığınız <strong>EKG PDF / ekran görüntüsünü</strong> yükleyerek AI ile okuyabilir veya manuel ekleyebilirsiniz.
          </div>`;
      }
    }

    if (distEl) {
      if (_ecgRecs.length > 0) {
        const total = _ecgRecs.length;
        const counts = {};
        _ecgRecs.forEach((r) => {
          const k = String(r.classification || "inconclusive");
          counts[k] = (counts[k] || 0) + 1;
        });
        const summaryChips = Object.entries(counts)
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => {
            const info = ecgInfo(k);
            const pct = Math.round((n / total) * 100);
            return `<span class="cardio-pill cardio-pill-${esc(info.cls)}">${esc(info.label)} %${pct} (${n})</span>`;
          })
          .join("");
        distEl.innerHTML = `<span class="cardio-dist-lbl">${total} kayıt dağılımı:</span> ${summaryChips}`;
        distEl.classList.remove("hidden");
      } else {
        distEl.innerHTML = "";
        distEl.classList.add("hidden");
      }
    }

    if (canvas && typeof Chart !== "undefined") {
      if (_ecgChart) {
        _ecgChart.destroy();
        _ecgChart = null;
      }
      const series = [..._ecgRecs].slice(0, 20).reverse();
      if (series.length > 0) {
        const xs = series.map((r) => Date.parse(r.recorded_at));
        const xAxis = timeAxisOptions(xs);
        const hrPoints = series.map((r, i) => ({ x: xs[i], y: r.avg_hr != null ? Number(r.avg_hr) : null }));
        const ptColors = series.map((r) => ecgInfo(r.classification).color);
        _ecgChart = new Chart(canvas, {
          type: "line",
          data: {
            datasets: [
              {
                label: "Ortalama Nabız (bpm)",
                data: hrPoints,
                borderColor: "rgba(236,234,226,0.45)",
                pointBackgroundColor: ptColors,
                pointBorderColor: ptColors,
                pointRadius: 5,
                pointHoverRadius: 7,
                tension: 0.25,
                spanGaps: true,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { labels: { color: "#cbd5e1", boxWidth: 10 } },
              tooltip: {
                callbacks: {
                  title: fmtTooltipTitle,
                  afterLabel: (ctx) => {
                    const rec = series[ctx.dataIndex];
                    return rec ? `Ritim: ${ecgInfo(rec.classification).label}` : "";
                  },
                },
              },
            },
            scales: {
              x: xAxis,
              y: { suggestedMin: 45, suggestedMax: 120, ticks: { color: "#cbd5e1" }, grid: { color: "rgba(148,163,184,0.08)" } },
            },
          },
        });
      }
    }

    if (histEl) {
      if (_ecgRecs.length === 0) {
        histEl.innerHTML = "";
      } else {
        histEl.innerHTML = _ecgRecs
          .slice(0, 15)
          .map((r) => {
            const info = ecgInfo(r.classification);
            const hrTxt = r.avg_hr != null ? `${r.avg_hr} bpm` : "-- bpm";
            const summary = r.ai_summary || r.note || r.symptoms || "";
            return `
            <div class="cardio-history-row">
              <div class="cardio-hist-left">
                <div class="cardio-hist-main">
                  <strong>${esc(info.label)}</strong>
                  <span class="mono" style="color:var(--text-secondary);">${esc(hrTxt)}</span>
                  <span class="cardio-pill cardio-pill-${esc(info.cls)}">${esc(sourceLabel(r.source))}</span>
                </div>
                <div class="cardio-hist-sub">
                  ${esc(fmtDateTimeTr(r.recorded_at))}${r.symptoms ? ` · Semptom: ${esc(r.symptoms)}` : ""}
                </div>
                ${summary ? `<div class="cardio-hist-summary">${esc(summary)}</div>` : ""}
              </div>
              <button type="button" class="cardio-del-btn" onclick="window.VitalArcCardio?.deleteEcg?.('${esc(r.id)}')" aria-label="EKG kaydını sil">×</button>
            </div>`;
          })
          .join("");
      }
    }
  }

  function renderSlides() {
    renderBpSlide();
    renderEcgSlide();
  }

  function resizeCharts() {
    try {
      _bpChart?.resize?.();
      _ecgChart?.resize?.();
    } catch (_) {}
  }

  function getLatestSummary() {
    const bpRow = _bpLogs[0] || null;
    const ecgRow = _ecgRecs[0] || null;
    const bpCat = bpRow ? classifyBp(bpRow.systolic, bpRow.diastolic) : null;
    const ecgCat = ecgRow ? ecgInfo(ecgRow.classification) : null;
    return {
      bp: bpRow
        ? {
            hasData: true,
            systolic: Number(bpRow.systolic),
            diastolic: Number(bpRow.diastolic),
            pulse_bpm: bpRow.pulse_bpm != null ? Number(bpRow.pulse_bpm) : null,
            measured_at: bpRow.measured_at,
            dateShort: fmtDateShort(bpRow.measured_at),
            statusLabel: bpCat.label,
            color: bpCat.color,
            source: bpRow.source,
          }
        : { hasData: false },
      ecg: ecgRow
        ? {
            hasData: true,
            classification: ecgRow.classification,
            statusLabel: ecgCat.label,
            avg_hr: ecgRow.avg_hr != null ? Number(ecgRow.avg_hr) : null,
            recorded_at: ecgRow.recorded_at,
            dateShort: fmtDateShort(ecgRow.recorded_at),
            color: ecgCat.color,
            source: ecgRow.source,
          }
        : { hasData: false },
    };
  }

  function getActiveAlerts() {
    const nowMs = Date.now();
    const cutoffMs = nowMs - 24 * 3600 * 1000;
    const alerts = [];

    const bp = _bpLogs[0] || null;
    if (bp) {
      const ms = Date.parse(String(bp.measured_at || ""));
      if (Number.isFinite(ms) && ms >= cutoffMs && (Number(bp.systolic) >= 140 || Number(bp.diastolic) >= 90)) {
        const isCrit = Number(bp.systolic) >= 160 || Number(bp.diastolic) >= 100;
        alerts.push({
          level: isCrit ? "critical" : "warn",
          title: `Yüksek Tansiyon (${bp.systolic}/${bp.diastolic} mmHg)`,
          msg: `${fmtDateTimeTr(bp.measured_at)} ölçümü yüksek aralıkta. Dinlenme ve ölçüm tekrarı önerilir.`,
        });
      }
    }

    const ecg = _ecgRecs[0] || null;
    if (ecg) {
      const ms = Date.parse(String(ecg.recorded_at || ""));
      if (Number.isFinite(ms) && ms >= cutoffMs && String(ecg.classification || "").toLowerCase() === "afib") {
        alerts.push({
          level: "critical",
          title: "EKG'de AFib Kaydı",
          msg: `${fmtDateTimeTr(ecg.recorded_at)} EKG kaydında AFib tespit edildi. Yüksek yoğunluklu antrenmandan kaçınıp hekim değerlendirmesi alın.`,
        });
      }
    }

    return alerts;
  }

  function toggleBpForm(forceOpen) {
    const form = document.getElementById("bp-add-form");
    if (!form) return;
    const open = typeof forceOpen === "boolean" ? forceOpen : form.classList.contains("hidden");
    form.classList.toggle("hidden", !open);
    if (open) {
      const dt = document.getElementById("inp-bp-dt");
      if (dt && !dt.value) dt.value = toLocalInputValue();
    }
    if (typeof deps.onChanged === "function") deps.onChanged(false);
  }

  function toggleEcgForm(forceOpen) {
    const form = document.getElementById("ecg-add-form");
    if (!form) return;
    const open = typeof forceOpen === "boolean" ? forceOpen : form.classList.contains("hidden");
    form.classList.toggle("hidden", !open);
    if (open) {
      const dt = document.getElementById("inp-ecg-dt");
      if (dt && !dt.value) dt.value = toLocalInputValue();
    }
    if (typeof deps.onChanged === "function") deps.onChanged(false);
  }

  async function saveBpForm(ev) {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    const auth = deps.getAuth?.();
    if (!deps.sb || !auth?.userId) return;

    const dtVal = document.getElementById("inp-bp-dt")?.value;
    const sys = Math.round(Number(document.getElementById("inp-bp-sys")?.value));
    const dia = Math.round(Number(document.getElementById("inp-bp-dia")?.value));
    const pulseRaw = document.getElementById("inp-bp-pulse")?.value;
    const pulse = pulseRaw !== "" && pulseRaw != null ? Math.round(Number(pulseRaw)) : null;
    const note = (document.getElementById("inp-bp-note")?.value || "").trim().slice(0, 200) || null;

    if (!Number.isFinite(sys) || sys < 60 || sys > 260 || !Number.isFinite(dia) || dia < 30 || dia > 180) {
      toast("Lütfen geçerli sistolik (60–260) ve diyastolik (30–180) değerleri girin.");
      return;
    }
    if (pulse != null && (!Number.isFinite(pulse) || pulse < 25 || pulse > 240)) {
      toast("Nabız değeri 25–240 arasında olmalıdır.");
      return;
    }
    const measuredAt = dtVal ? new Date(dtVal).toISOString() : new Date().toISOString();

    const { error } = await deps.sb.from("blood_pressure_logs").insert({
      user_id: auth.userId,
      measured_at: measuredAt,
      systolic: sys,
      diastolic: dia,
      pulse_bpm: pulse,
      source: "manual",
      note,
    });
    if (error) {
      toast(
        error.code === "23505"
          ? "Bu tarih ve saatte zaten bir tansiyon ölçümü var."
          : `Tansiyon kaydedilemedi: ${error.message}`
      );
      return;
    }
    const form = document.getElementById("bp-add-form");
    form?.reset();
    toggleBpForm(false);
    toast("✓ Tansiyon ölçümü kaydedildi.");
    await reload();
  }

  async function saveEcgForm(ev) {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    const auth = deps.getAuth?.();
    if (!deps.sb || !auth?.userId) return;

    const dtVal = document.getElementById("inp-ecg-dt")?.value;
    const cls = String(document.getElementById("inp-ecg-cls")?.value || "sinus_rhythm");
    const hrRaw = document.getElementById("inp-ecg-hr")?.value;
    const avgHr = hrRaw !== "" && hrRaw != null ? Math.round(Number(hrRaw)) : null;
    const symptoms = (document.getElementById("inp-ecg-sym")?.value || "").trim().slice(0, 200) || null;
    const note = (document.getElementById("inp-ecg-note")?.value || "").trim().slice(0, 300) || null;

    if (avgHr != null && (!Number.isFinite(avgHr) || avgHr < 25 || avgHr > 240)) {
      toast("Ortalama nabız 25–240 arasında olmalıdır.");
      return;
    }
    const recordedAt = dtVal ? new Date(dtVal).toISOString() : new Date().toISOString();

    const { error } = await deps.sb.from("ecg_records").insert({
      user_id: auth.userId,
      recorded_at: recordedAt,
      classification: cls,
      avg_hr: avgHr,
      symptoms,
      note,
      source: "manual",
    });
    if (error) {
      toast(`EKG kaydedilemedi: ${error.message}`);
      return;
    }
    const form = document.getElementById("ecg-add-form");
    form?.reset();
    toggleEcgForm(false);
    toast("✓ EKG kaydı eklendi.");
    await reload();
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Dosya okunamadı."));
      reader.readAsDataURL(file);
    });
  }

  function openEcgPicker() {
    if (window.VitalArcPlan && !window.VitalArcPlan.can("ecg_ocr_ai")) {
      window.VitalArcPlan.openUpgradeModal("ecg_ocr_ai");
      return;
    }
    document.getElementById("ecg-file-input")?.click();
  }

  async function uploadEcgFile(input) {
    const file = input?.files?.[0];
    if (!file || _uploadingEcg) return;
    if (window.VitalArcPlan && !window.VitalArcPlan.can("ecg_ocr_ai")) {
      input.value = "";
      window.VitalArcPlan.openUpgradeModal("ecg_ocr_ai");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast("EKG dosyası en fazla 8 MB olabilir.");
      input.value = "";
      return;
    }
    if (typeof deps.apiCall !== "function") {
      toast("API bağlantısı hazır değil.");
      return;
    }

    const btn = document.getElementById("btn-ecg-upload");
    _uploadingEcg = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "AI Okuyor...";
    }

    try {
      const dataUrl = await readFileAsBase64(file);
      const b64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      const res = await deps.apiCall({
        action: "parseEcgDocument",
        file_base64: b64,
        mime_type: file.type || "application/pdf",
        auto_save: true,
      });
      const json = await res.json().catch(() => null);
      if (json?.code === "UPGRADE_REQUIRED") {
        window.VitalArcPlan?.openUpgradeModal?.("ecg_ocr_ai");
        return;
      }
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      const clsLbl = ecgInfo(json?.parsed?.classification).label;
      const hrTxt = json?.parsed?.avg_hr != null ? ` · ${json.parsed.avg_hr} bpm` : "";
      toast(
        json?.duplicate
          ? `Bu EKG dosyası zaten yüklenmiş: ${clsLbl}${hrTxt}`
          : `✓ EKG okundu ve eklendi: ${clsLbl}${hrTxt}`
      );
      await reload();
    } catch (err) {
      toast(`EKG okunamadı: ${err.message}`);
    } finally {
      _uploadingEcg = false;
      if (input) input.value = "";
      if (btn) {
        btn.disabled = false;
        btn.textContent = "PDF / Görsel Yükle";
      }
    }
  }

  async function deleteBp(id) {
    const auth = deps.getAuth?.();
    if (!deps.sb || !auth?.userId || !id) return;
    if (!window.confirm("Bu tansiyon ölçümü silinsin mi? Bu işlem geri alınamaz.")) return;
    const { error } = await deps.sb.from("blood_pressure_logs").delete().eq("id", id).eq("user_id", auth.userId);
    if (error) {
      toast(`Silinemedi: ${error.message}`);
      return;
    }
    toast("✓ Tansiyon kaydı silindi.");
    await reload();
  }

  async function deleteEcg(id) {
    const auth = deps.getAuth?.();
    if (!deps.sb || !auth?.userId || !id) return;
    if (!window.confirm("Bu EKG kaydı silinsin mi? Bu işlem geri alınamaz.")) return;
    const { error } = await deps.sb.from("ecg_records").delete().eq("id", id).eq("user_id", auth.userId);
    if (error) {
      toast(`Silinemedi: ${error.message}`);
      return;
    }
    toast("✓ EKG kaydı silindi.");
    await reload();
  }

  async function reload() {
    const auth = deps.getAuth?.();
    if (!deps.sb || !auth?.userId) return;
    const [bpRes, ecgRes] = await Promise.all([
      deps.sb.from("blood_pressure_logs").select("*").eq("user_id", auth.userId).order("measured_at", { ascending: false }).limit(60),
      deps.sb.from("ecg_records").select("*").eq("user_id", auth.userId).order("recorded_at", { ascending: false }).limit(40),
    ]);
    _bpLogs = bpRes.data || [];
    _ecgRecs = ecgRes.data || [];
    renderSlides();
    if (typeof deps.onChanged === "function") deps.onChanged(true);
  }

  function setData(bpLogs, ecgRecs) {
    _bpLogs = Array.isArray(bpLogs) ? bpLogs : [];
    _ecgRecs = Array.isArray(ecgRecs) ? ecgRecs : [];
    renderSlides();
  }

  function init(nextDeps) {
    if (nextDeps && typeof nextDeps === "object") {
      deps = { ...deps, ...nextDeps };
    }
  }

  window.VitalArcCardio = {
    init,
    setData,
    reload,
    renderSlides,
    resizeCharts,
    getLatestSummary,
    getActiveAlerts,
    toggleBpForm,
    toggleEcgForm,
    saveBpForm,
    saveEcgForm,
    uploadEcgFile,
    openEcgPicker,
    deleteBp,
    deleteEcg,
  };
})();
