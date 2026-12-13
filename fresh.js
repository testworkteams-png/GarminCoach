// Yerel geliştirme. Sahip betası ayrı yayın onayı bekliyor.
window.VitalArcFresh = (() => {
  const BETA_ENABLED = false;
  const root = document.documentElement;
  const picker = document.getElementById("fresh-picker");
  const signature = document.getElementById("fresh-show-signature");
  const weekButton = document.getElementById("fresh-week");
  const detail = document.getElementById("fresh-week-detail");
  weekButton.addEventListener("click", () => {
    detail.hidden = !detail.hidden;
    weekButton.setAttribute("aria-expanded", String(!detail.hidden));
  });
  let verified = null;
  let attempt = 0;

  function active() {
    return !!verified && verified === state.auth && root.dataset.family === "fresh";
  }

  function apply(fresh) {
    root.dataset.family = fresh ? "fresh" : "professional";
    picker.querySelectorAll("[data-family]").forEach((btn) => {
      const selected = btn.dataset.family === root.dataset.family;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-pressed", String(selected));
    });
    document.getElementById("fresh-signature").hidden = !signature.checked;
    if (!fresh) document.getElementById("fresh-dismiss").click();
    if (state.settings) renderDashboard();
  }

  function reset() {
    attempt++;
    if (!verified) return;
    verified = null;
    picker.hidden = true;
    delete root.dataset.family;
    weekButton.replaceChildren();
    detail.hidden = true;
    weekButton.setAttribute("aria-expanded", "false");
    document.getElementById("fresh-values").replaceChildren();
    document.getElementById("fresh-dismiss").click();
    document.getElementById("me-settings-search").value = "";
    document.getElementById("me-search-results").replaceChildren();
    document.getElementById("me-search-results").classList.add("hidden");
    document.getElementById("me-settings-list").classList.remove("hidden");
  }

  async function authenticate(auth) {
    reset();
    if (!BETA_ENABLED || !auth.authenticated || auth.userId !== SCALE_EXPORT_OWNER_UID) return;
    const id = attempt;
    try {
      const { data, error } = await sb.auth.getUser(auth.accessToken);
      if (error || data?.user?.id !== SCALE_EXPORT_OWNER_UID || id !== attempt || state.auth !== auth) return;
      verified = auth;
      picker.hidden = false;
      signature.checked = localStorage.getItem("va_owner_signature") !== "off";
      apply(localStorage.getItem("va_owner_family") === "fresh");
    } catch (_) {
      if (id === attempt) reset();
    }
  }

  picker.addEventListener("click", (ev) => {
    const family = ev.target.closest("[data-family]")?.dataset.family;
    if (!family || !verified || verified !== state.auth) return;
    localStorage.setItem("va_owner_family", family);
    apply(family === "fresh");
  });
  signature.addEventListener("change", () => {
    if (!active()) return;
    localStorage.setItem("va_owner_signature", signature.checked ? "on" : "off");
    document.getElementById("fresh-signature").hidden = !signature.checked;
  });

  function days(rows) {
    const today = getIstanbulTodayIso();
    return Array.from({ length: 7 }, (_, i) => {
      const date = shiftIsoDate(today, i - 6);
      return rows.find((row) => row.log_date === date);
    });
  }

  function week(rows) {
    const series = days(rows);
    const scores = series.map((row) => row?.readiness_score);
    const score = scores[6];
    const status = score == null ? "Veri bekleniyor" : document.getElementById("hero-readiness-badge").textContent;
    const bars = scores.map((n) => n == null ? '<i class="gap"></i>' :
      `<i style="height:${Math.max(3, Math.min(100, Number(n)))}%"></i>`).join("");
    weekButton.innerHTML = `<span>Günlük hazırlık<span class="fresh-score"><strong>${score == null ? "—" : Math.round(score)}</strong> ${escapeHtml(status)}</span></span>
      <span><span class="fresh-bars" aria-hidden="true">${bars}</span>Son 7 gün ›</span>`;
    weekButton.setAttribute("aria-label", "Günlük hazırlık, " + status + ". Son 7 gün " +
      scores.map((v) => v ?? "eksik").join(", ") + ". Hazırlık ayrıntıları");
    const today = series[6];
    const inputs = [today?.body_battery_max, today?.sleep_score, today?.hrv_nightly_avg, today?.rhr];
    const parts = today && score != null ? computeClientReadinessComponents(today) : [];
    document.getElementById("fresh-values").innerHTML =
      '<div class="fresh-days">' + scores.map((v, i) => {
        const date = shiftIsoDate(getIstanbulTodayIso(), i - 6);
        return `<span>${date.slice(8)}.${date.slice(5,7)}<b>${v == null ? "—" : Math.round(v)}</b></span>`;
      }).join("") + "</div>" + parts.map((c, i) =>
        `<p>${escapeHtml(c.label)} <b>${inputs[i] == null ? "—" : escapeHtml(c.raw)}</b></p>`
      ).join("");
  }

  const icons = {
    today_live: "M4 15v-5q1-9 6-4v9ZM5 18h4v2H5ZM14 11V6q3-8 6 0v5ZM15 14h4v2h-4Z",
    sleep: "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z",
    hr: "M12 21 3 12C-2 4 8 0 12 7c4-7 14-3 9 5Z",
    resp_spo2: "M12 2Q5 12 5 15a7 7 0 0 0 14 0Q19 12 12 2Z",
    bb: "M2 6h17v12H2ZM22 10v4M6 10v4m4-4v4",
  };
  function icon(key) {
    return `<svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" aria-hidden="true"><path d="${icons[key] || "M2 12h5l3-8 4 16 3-8h5"}"/></svg>`;
  }

  const fields = { sleep: "sleep_seconds", hrv: "hrv_nightly_avg", hr: "rhr", stress: "stress_avg", resp_spo2: "spo2_avg" };
  function trend(key, rows, pct) {
    const series = days(rows);
    if (key === "today_live") {
      if (series[6]?.steps == null) return "";
      return `<span class="fresh-track"><i style="width:${pct}%"></i></span>`;
    }
    const values = series.map((r) => key === "bb" ? r?.raw_payload?.telemetry_extra?.bb_current ?? r?.body_battery_max : r?.[fields[key]]);
    const valid = values.filter(Number.isFinite);
    if (valid.length < 2) return "";
    const min = Math.min(...valid);
    const range = Math.max(...valid) - min;
    const path = values.map((v, i) => {
      if (!Number.isFinite(v)) return "";
      return (Number.isFinite(values[i - 1]) ? "L" : "M") + i * 20 + " " + (range ? 14 - 12 * (v - min) / range : 8);
    }).join("");
    return `<svg class="fresh-line" viewBox="0 0 120 16" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>`;
  }

  return { authenticate, reset, active, week, trend, icon };
})();
