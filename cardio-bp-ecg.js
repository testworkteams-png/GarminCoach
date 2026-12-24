// v171 — Tansiyon (blood_pressure_logs) ve EKG (ecg_records) modülü
// Health Connect BloodPressureRecord verileri, manuel ölçümler ve Gemini EKG PDF/görsel okumalarını
// Bağımsız Tansiyon ve EKG ayrıntılarında ve Ana Ekran Biyometri/İkazlarında yönetir.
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
  let _bpRange = "90"; // v186 — grafik dönemi: "7" | "30" | "90" | "all"
  let _bpDevice = ""; // ölçüm listesindeki cihaz süzgeci
  let _listAll = false; // ölçüm ya da kayıt listesinin tamamı açık mı
  let _bpPair = false; // dinlenik nabız karşılaştırması açık mı
  let _ecgChart = null;
  let _uploadingEcg = false;

  // v512 — Ekranda sade ad; saatin kullandığı tıbbi ad yalnız kayıt ayrıntısında.
  const ECG_META = {
    sinus_rhythm: { label: "Düzenli ritim", medical: "sinüs ritmi", cls: "optimal", color: "#5ba87d" },
    afib: { label: "Düzensiz ritim", medical: "atriyal fibrilasyon (AFib) belirtisi", cls: "danger", color: "#cc584c" },
    high_hr: { label: "Nabız yüksek", cls: "warn", color: "#d4943a" },
    low_hr: { label: "Nabız düşük", cls: "warn", color: "#d4943a" },
    inconclusive: { label: "Okunamadı", cls: "muted", color: "#94a3b8" },
    poor_recording: { label: "Kayıt zayıf", cls: "muted", color: "#64748b" },
  };

  function esc(v) {
    return deps.escapeHtml(v);
  }

  const detail = document.getElementById("cardio-detail");
  const message = document.getElementById("cardio-message");
  let returnScroll = null;
  let messageTimer;

  function openDetail(key, showPlan = false, from = "") {
    const bp = key === "bp";
    // Başka bir pencerenin altında açık kaldıysa öne gelsin.
    if (detail.open) detail.close();
    else document.getElementById("cardio-from").textContent = originName(from);
    detail.dataset.view = bp ? "bp" : "ecg";
    document.getElementById("cardio-bp").hidden = !bp;
    document.getElementById("cardio-ecg").hidden = bp;
    document.getElementById("cardio-title").textContent = bp ? "Tansiyon" : "EKG";
    message.textContent = "";
    _bpDevice = "";
    _listAll = _bpPair = false;
    detail.showModal();
    detail.scrollTop = 0;
    if (bp) renderBpSlide();
    else renderEcgSlide();
    if (showPlan) document.getElementById("cardio-bp-lab").scrollIntoView();
  }

  function toast(msg) {
    if (detail.open) {
      message.textContent = msg;
      clearTimeout(messageTimer);
      messageTimer = setTimeout(() => { message.textContent = ""; }, 3600);
      return;
    }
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
  function timeAxisOptions(seriesMs, wide = false) {
    const day = 86400 * 1000;
    const minMs = Math.min(...seriesMs), maxMs = Math.max(...seriesMs);
    // Eksen tam günlerden oluşur, tarih günün ortasına yazılır (Türkiye saati UTC+3).
    const from = Math.floor((minMs + day / 8) / day) * day - day / 8;
    const days = Math.floor((maxMs - from) / day) + 1, edge = days * day * 0.025, withYear = days > 300;
    // Dikte sığan etiket sayısı: tarih başına 44, yıllı tarihe 58 piksel. Haftanın yedi günü hep sığar.
    const most = wide ? 12 : days < 8 ? 7 : Math.floor((detail.clientWidth - 98) / (withYear ? 58 : 44));
    const step = [1, 2, 3, 7, 14, 30, 60, 90, 180, 365].find((n) => days / n <= most) || 730;
    const first = wide ? 0 : (days - 1) % step; // dikte son günün etiketi hep yazılır
    return {
      type: "linear",
      min: from - edge,
      max: from + days * day + edge,
      afterBuildTicks: (axis) => { axis.ticks = Array.from({ length: Math.ceil((days - first) / step) }, (_, i) => ({ value: from + (first + i * step + 0.5) * day })); },
      ticks: {
        color: getComputedStyle(detail).getPropertyValue("--text-secondary").trim(),
        maxRotation: 0,
        callback: (v) => {
          const p = istParts(Number(v)), date = new Date(Number(v));
          if (withYear) return `${p.d}.${p.mo}.${String(p.y).slice(2)}`;
          return wide ? `${p.d}.${p.mo}` : (days < 8 ? AR_WD : AR_DM).format(date);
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

  // v191 — Ölçüm kaynağı kataloğu (public.device_source_catalog): paket / ekran görüntüsü uygulaması → marka + cihaz türü.
  // Uygulama mantığı markaya değil türe göre çalışır (cuff kol aleti, wrist bilek aleti, watch saat, manual elle, other).
  // Tablo gelmeden (ilk açılış / çevrimdışı) aşağıdaki gömülü liste kullanılır; yeni marka tabloya eklenince sürüm gerekmez.
  const DEV_FALLBACK = [
    ["omron", "OMRON", "cuff"],
    ["withings", "Withings", "cuff"],
    ["beurer", "Beurer", "cuff"],
    ["ihealth", "iHealth", "cuff"],
    ["qardio", "Qardio", "cuff"],
    ["microlife", "Microlife", "cuff"],
    ["aandd", "A&D Medical", "cuff"],
    ["samsung.health.monitor", "Galaxy Watch", "watch"],
    ["shealth", "Galaxy Watch", "watch"],
    ["samsung", "Galaxy Watch", "watch"],
    ["huawei", "Huawei", "watch"],
    ["google.android.apps.healthdata", "Health Connect (elle)", "manual"],
    ["google.android.apps.fitness", "Google Fit", "other"],
    ["fitbit", "Fitbit", "other"],
  ].map(([match_key, brand, device_type]) => ({ match_key, brand, device_type }));
  const DEV_TYPE_LABEL = { cuff: "kol tansiyon aleti", wrist: "bilek tansiyon aleti", watch: "saat", manual: "elle", other: "cihaz" };
  const DEV_CACHE_KEY = "vitalarc_dev_catalog_v1";
  let _devCatalog = (() => {
    try {
      const c = JSON.parse(localStorage.getItem(DEV_CACHE_KEY) || "null");
      return Array.isArray(c) && c.length ? c : DEV_FALLBACK;
    } catch (_) {
      return DEV_FALLBACK;
    }
  })();
  let _devCatalogLoaded = false;

  async function loadDeviceCatalog() {
    if (_devCatalogLoaded || !deps.sb) return;
    _devCatalogLoaded = true;
    try {
      const { data, error } = await deps.sb
        .from("device_source_catalog")
        .select("match_key, brand, device_type, writes_hc, hc_hint")
        .eq("is_active", true);
      if (error || !Array.isArray(data) || !data.length) return;
      const changed = JSON.stringify(data) !== JSON.stringify(_devCatalog);
      _devCatalog = data;
      try {
        localStorage.setItem(DEV_CACHE_KEY, JSON.stringify(data));
      } catch (_) {}
      if (changed) renderSlides();
    } catch (_) {
      _devCatalogLoaded = false;
    }
  }

  function matchDevice(origin) {
    const o = String(origin || "").toLowerCase();
    if (!o) return null;
    let best = null;
    for (const c of _devCatalog) {
      const k = String(c.match_key || "");
      if (k && o.includes(k) && (!best || k.length > best.match_key.length)) best = c;
    }
    return best;
  }

  // Katalogda olmayan paket: com.ornek.saglik → "Ornek"
  function prettyOrigin(origin) {
    const segs = String(origin || "")
      .split(/[.:_]/)
      .filter((x) => x && !/^(com|net|org|io|app|android|co|screenshot|health|connect)$/i.test(x));
    const w = segs[0] || "";
    return w ? w.charAt(0).toLocaleUpperCase("tr") + w.slice(1) : "";
  }

  // v181 — Health Connect kaydının gerçek kaynağı (APK v1.0.37+ `origin_app` gönderir).
  function originLabel(pkg) {
    if (!pkg) return null;
    const m = matchDevice(pkg);
    return m ? m.brand : prettyOrigin(pkg) || "Diğer uygulama";
  }

  // v182/v191 — Tansiyon ölçümünün hangi cihazla yapıldığı: tür (key) + marka. Katalogda yoksa ölçüm yeri
  // (HC measurement_location: bilek / üst kol) türü belirler.
  function bpDevice(r) {
    const origin = r?.origin_app;
    if (origin) {
      const m = matchDevice(origin);
      const loc = String(r?.measurement_location || "");
      const key = m ? m.device_type : /wrist/.test(loc) ? "wrist" : /arm/.test(loc) ? "cuff" : "other";
      const brand = m ? m.brand : prettyOrigin(origin) || "Diğer cihaz";
      if (key === "manual") return { key, brand, short: brand, long: brand, hint: m?.hc_hint || null };
      return { key, brand, short: brand, long: `${brand} (${DEV_TYPE_LABEL[key] || "cihaz"})`, hint: m?.hc_hint || null };
    }
    if (r?.source === "manual") return { key: "manual", brand: "Elle", short: "Elle", long: "Elle girildi" };
    if (r?.source === "screenshot_ai") return { key: "other", brand: "Görüntü", short: "Görüntü", long: "Ekran görüntüsünden" };
    if (r?.source === "health_connect") return { key: "other", brand: "HC", short: "HC", long: "Health Connect (kaynak bekleniyor)" };
    return { key: "other", brand: "Diğer", short: "Diğer", long: "Diğer" };
  }

  // v186/v191 — Aralık grafiğinde cihaz türü görünümü: saat dolu kehribar, kol aleti içi boş mavi, bilek aleti içi boş yeşil,
  // elle gri, diğer açık gri çerçeve.
  const BP_BAR_STYLE = {
    watch: { fill: "#d4943a", border: "#d4943a", width: 0 },
    cuff: { fill: "rgba(56,138,221,0.16)", border: "#4f9be6", width: 1.6 },
    wrist: { fill: "rgba(63,181,160,0.16)", border: "#3fb5a0", width: 1.6 },
    manual: { fill: "rgba(148,163,184,0.55)", border: "rgba(148,163,184,0.9)", width: 0 },
    other: { fill: "rgba(148,163,184,0.12)", border: "rgba(148,163,184,0.8)", width: 1.4 },
  };

  const canLab = () => !window.VitalArcPlan || window.VitalArcPlan.can("biometrics_lab");

  // "Son n gün" bugünle birlikte n takvim günüdür. Bu ekran, bulgular ve Tansiyon sayfası aynı başlangıcı kullanır (Türkiye saati UTC+3).
  const bpSince = (days, end = Date.now()) => (Math.floor(end / 86400000 + 1 / 8) - days + 1 - 1 / 8) * 86400000;

  // Son ölçüm dönemden eskiyse dönem onda biter. 7 günün hepsi çizilir, uzun dönemde eksen ilk ölçümden başlar.
  function bpPeriod() {
    const days = canLab() ? Number(_bpRange) : 7, at = (r) => Date.parse(r.measured_at), newest = at(_bpLogs[0]);
    const old = days && newest < bpSince(days), end = old ? newest : Date.now(), rows = days ? _bpLogs.filter((r) => at(r) >= bpSince(days, end)) : [..._bpLogs];
    return { days, rows, from: days === 7 ? bpSince(7, end) : at(rows.at(-1)), to: days === 7 ? end : newest, title: days ? (old ? "" : "Son ") + days + " gün" : "Tüm ölçümler" };
  }

  function setBpRange(range) {
    _bpRange = ["7", "30", "90", "all"].includes(String(range)) ? String(range) : "90";
    renderBpSlide();
  }

  const BP_REF_LINES = {
    id: "bpRefLines",
    afterDatasetsDraw(chart) {
      const y = chart.scales?.y;
      const a = chart.chartArea;
      if (!y || !a) return;
      const ctx = chart.ctx;
      ctx.save();
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      [
        [140, "rgba(204,88,76,0.75)"],
        [90, "rgba(204,88,76,0.75)"],
        [120, "rgba(91,168,125,0.4)"],
        [80, "rgba(91,168,125,0.4)"],
      ].forEach(([v, c]) => {
        const yy = y.getPixelForValue(v);
        if (yy < a.top || yy > a.bottom) return;
        ctx.strokeStyle = c;
        ctx.beginPath();
        ctx.moveTo(a.left, yy);
        ctx.lineTo(a.right, yy);
        ctx.stroke();
      });
      ctx.restore();
    },
  };

  // v186 — Tansiyon bulguları: yalnızca bu kullanıcının ölçümlerinden, iki cihazın verisi birleştirilerek hesaplanır.
  // Tanı koymaz; eşikler ESC/ESH ev ölçümü sınırlarıdır (135/85 ev, 140/90 muayenehane).
  function bpAvg(list) {
    if (!list.length) return null;
    const sum = list.reduce((a, r) => ({ s: a.s + Number(r.systolic), d: a.d + Number(r.diastolic) }), { s: 0, d: 0 });
    return { s: Math.round(sum.s / list.length), d: Math.round(sum.d / list.length), n: list.length };
  }

  function bpInsights(logs, nowMs = Date.now()) {
    const out = [];
    const valid = logs.filter((r) => Number.isFinite(Date.parse(r.measured_at)) && Number(r.systolic) > 0 && Number(r.diastolic) > 0);
    if (valid.length < 5) return out;
    const at = (r) => Date.parse(r.measured_at);

    // 1) Son 30 gün ve önceki 30 gün
    const since30 = bpSince(30, nowMs);
    const last30 = valid.filter((r) => at(r) >= since30);
    const prev30 = valid.filter((r) => at(r) < since30 && at(r) >= bpSince(60, nowMs));
    const a30 = bpAvg(last30);
    if (a30 && a30.n >= 3) {
      const cat = classifyBp(a30.s, a30.d);
      const p30 = bpAvg(prev30);
      const sgn = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : "±0");
      out.push({
        icon: "avg",
        kicker: "Son 30 gün",
        title: `Ortalama ${a30.s}/${a30.d} mmHg`,
        body:
          `${a30.n} ölçüm · ${cat.label}.` +
          (p30 && p30.n >= 3 ? ` Önceki 30 güne göre büyük ${sgn(a30.s - p30.s)}, küçük ${sgn(a30.d - p30.d)} mmHg.` : ""),
        tone: cat.cls === "danger" || cat.cls === "warn" ? "warn" : "ok",
      });
    }

    // 2) Hangi değer öne çıkıyor (son 90 gün)
    const recent = valid.filter((r) => at(r) >= bpSince(90, nowMs));
    const base = recent.length >= 5 ? recent : valid;
    const isoDia = base.filter((r) => Number(r.diastolic) >= 90 && Number(r.systolic) < 140).length;
    const isoSys = base.filter((r) => Number(r.systolic) >= 140 && Number(r.diastolic) < 90).length;
    const high = base.filter((r) => Number(r.systolic) >= 140 || Number(r.diastolic) >= 90).length;
    const pct = (n) => Math.round((n / base.length) * 100);
    const ab = bpAvg(base);
    if (isoDia >= 3 && isoDia / base.length >= 0.25 && isoDia > isoSys) {
      out.push({
        icon: "dia",
        kicker: "Örüntü",
        title: "Küçük tansiyon öne çıkıyor",
        body: `Küçük tansiyon ortalaması ${ab.d} mmHg. ${isoDia}/${base.length} ölçümde büyük tansiyon 140'ın altındayken küçük tansiyon 90 ve üzerinde.`,
        tone: "warn",
      });
    } else if (isoSys >= 3 && isoSys / base.length >= 0.25) {
      out.push({
        icon: "sys",
        kicker: "Örüntü",
        title: "Büyük tansiyon öne çıkıyor",
        body: `Büyük tansiyon ortalaması ${ab.s} mmHg. ${isoSys}/${base.length} ölçümde yalnızca büyük tansiyon 140 ve üzerinde.`,
        tone: "warn",
      });
    } else if (high === 0) {
      out.push({ icon: "ok", kicker: "Örüntü", title: "Ölçümlerin hepsi 140/90'ın altında", body: `${base.length} ölçümün hiçbiri yüksek sınırı geçmedi.`, tone: "ok" });
    } else {
      out.push({
        icon: "sys",
        kicker: "Örüntü",
        title: `${high}/${base.length} ölçüm 140/90 ve üzerinde`,
        body: `${base.length} ölçümün ${high} tanesi yüksek sınırda ya da üzerinde.`,
        tone: pct(high) >= 30 ? "warn" : "ok",
      });
    }

    // 3) Ölçüm saati alışkanlığı
    const hourOf = (r) => Number(istParts(at(r)).h);
    const night = base.filter((r) => hourOf(r) < 6);
    const morning = base.filter((r) => hourOf(r) >= 6 && hourOf(r) < 11);
    const evening = base.filter((r) => hourOf(r) >= 18);
    if (night.length / base.length >= 0.4) {
      out.push({
        icon: "night",
        kicker: "Ölçüm alışkanlığı",
        title: `${night.length}/${base.length} ölçüm gece 00–06 arasında`,
        body: "Ev ölçümünde önerilen, sabah (ilaçtan ve kahvaltıdan önce) ve akşam ölçümüdür. Aynı saatlerde ölçmek değerleri karşılaştırılabilir kılar.",
        tone: "info",
      });
    } else {
      const m = bpAvg(morning);
      const e = bpAvg(evening);
      if (m && e && m.n >= 3 && e.n >= 3 && Math.abs(m.s - e.s) >= 5) {
        out.push({
          icon: "clock",
          kicker: "Günün saati",
          title: m.s > e.s ? "Sabah ölçümlerin daha yüksek" : "Akşam ölçümlerin daha yüksek",
          body: `Sabah ortalaması ${m.s}/${m.d}, akşam ${e.s}/${e.d} mmHg.`,
          tone: "info",
        });
      } else {
        out.push({
          icon: "clock",
          kicker: "Ölçüm alışkanlığı",
          title: `Sabah ${morning.length} · akşam ${evening.length} ölçüm`,
          body: "Sabah ve akşam düzenli ölçüm, gün içi farkları görmeyi sağlar.",
          tone: "info",
        });
      }
    }

    // 4) Saat ↔ kol tansiyon aleti uyumu (saatler manşetli aletle kalibre edilir). v191: marka bağımsız, cihaz türüne göre.
    const watch = valid.filter((r) => bpDevice(r).key === "watch");
    const cuff = valid.filter((r) => bpDevice(r).key === "cuff");
    const topBrand = (list, fb) => {
      const c = {};
      list.forEach((r) => {
        const b = bpDevice(r).brand;
        c[b] = (c[b] || 0) + 1;
      });
      const keys = Object.keys(c);
      return keys.length === 1 ? keys[0] : fb;
    };
    const wName = topBrand(watch, "Saat");
    const cName = topBrand(cuff, "kol aleti");
    const fmtD = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : "±0");
    // Önce aynı oturum eşleşmeleri: saat ölçümünün ±30 dk içindeki kol aleti ölçümlerinin ortalamasıyla karşılaştırılır.
    const pairs = [];
    watch.forEach((w) => {
      const near = cuff.filter((c) => Math.abs(at(c) - at(w)) <= 30 * 60000);
      if (!near.length) return;
      const c = bpAvg(near);
      pairs.push({ ds: Number(w.systolic) - c.s, dd: Number(w.diastolic) - c.d });
    });
    let cmp = null;
    if (pairs.length >= 2) {
      const ds = Math.round(pairs.reduce((x, p) => x + p.ds, 0) / pairs.length);
      const dd = Math.round(pairs.reduce((x, p) => x + p.dd, 0) / pairs.length);
      cmp = { ds, dd, how: `${pairs.length} oturumda ${wName} ve ${cName} birkaç dakika arayla ölçülmüş; bu eşleşmelerin ortalama farkı.` };
    } else if (watch.length >= 3 && cuff.length >= 3) {
      const aw = bpAvg(watch);
      const ac = bpAvg(cuff);
      cmp = { ds: aw.s - ac.s, dd: aw.d - ac.d, how: `${wName} ortalaması ${aw.s}/${aw.d}, ${cName} ${ac.s}/${ac.d} mmHg (farklı günler; aynı oturumda ölçüm yapılırsa karşılaştırma netleşir).` };
    }
    if (cmp) {
      const ok = Math.abs(cmp.ds) <= 5 && Math.abs(cmp.dd) <= 5;
      out.push({
        icon: "watch",
        kicker: "Cihaz uyumu",
        title: ok ? `${wName} ile ${cName} uyumlu (${fmtD(cmp.ds)}/${fmtD(cmp.dd)} mmHg)` : `${wName} ile ${cName} arasında fark var (${fmtD(cmp.ds)}/${fmtD(cmp.dd)} mmHg)`,
        body: ok
          ? `${cmp.how} Saatin kalibrasyonu tutarlı görünüyor.`
          : `${cmp.how} Saati kol tansiyon aletiyle yeniden kalibre etmeyi düşün${/galaxy/i.test(wName) ? " (Samsung 4 haftada bir önerir)" : ""}.`,
        tone: ok ? "ok" : "warn",
      });
    }
    return out;
  }

  // ===== v187 — Çapraz ilişkiler: tansiyon ↔ uyku / antrenman / dinlenik nabız / HRV / stres / ilaç =====
  // Her ölçüm oturumu (aynı cihaz, 30 dk) bir "etkin güne" bağlanır: 00–06 arası ölçümler önceki güne sayılır (gece ölçümü,
  // o günün sonundaki ölçümdür). Uyku/nabız/HRV/stres değerleri o günün sabahı biten geceye aittir (daily_biometrics.log_date).
  // Her etken için iki grup karşılaştırılır; her grupta en az BP_X_MIN oturum yoksa ilerleme gösterilir. Nedensellik iddiası yok.
  const BP_X_MIN = 4;
  let _bpCross = null; // { key, bio, acts, meds, medLogs }
  let _bpCrossLoading = false;

  function bpSessionsOf(list) {
    const rows = [...list].sort((a, b) => Date.parse(a.measured_at) - Date.parse(b.measured_at));
    const out = [];
    rows.forEach((r) => {
      const ms = Date.parse(r.measured_at);
      if (!Number.isFinite(ms)) return;
      const bd = bpDevice(r);
      const dev = `${bd.key}|${bd.brand}`;
      const last = [...out].reverse().find((x) => x.dev === dev);
      if (last && ms - last.lastMs <= 30 * 60000) {
        last.rows.push(r);
        last.lastMs = ms;
      } else out.push({ dev, rows: [r], firstMs: ms, lastMs: ms });
    });
    out.forEach((x) => {
      const a = bpAvg(x.rows);
      x.s = a.s;
      x.d = a.d;
      const p = istParts(x.firstMs - 6 * 3600000);
      x.day = `${p.y}-${p.mo}-${p.d}`;
    });
    return out;
  }

  function shiftDay(day, n) {
    const t = Date.parse(`${day}T12:00:00Z`) + n * 86400000;
    return new Date(t).toISOString().slice(0, 10);
  }

  function median(nums) {
    const a = [...nums].sort((x, y) => x - y);
    if (!a.length) return null;
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  // Bir etken için iki grubun karşılaştırması. groupOf(session) → "hi" | "lo" | null (veri yok).
  function bpCompare(sessions, groupOf) {
    const hi = [];
    const lo = [];
    sessions.forEach((x) => {
      const g = groupOf(x);
      if (g === "hi") hi.push(x);
      else if (g === "lo") lo.push(x);
    });
    const ready = hi.length >= BP_X_MIN && lo.length >= BP_X_MIN;
    const avg = (arr) => (arr.length ? { s: Math.round(arr.reduce((u, x) => u + x.s, 0) / arr.length), d: Math.round(arr.reduce((u, x) => u + x.d, 0) / arr.length) } : null);
    return { ready, hi: avg(hi), lo: avg(lo), nHi: hi.length, nLo: lo.length, paired: hi.length + lo.length };
  }

  function bpCrossFindings(logs, cross) {
    const sessions = bpSessionsOf(logs);
    const bioByDay = new Map((cross?.bio || []).map((b) => [String(b.log_date).slice(0, 10), b]));
    const actDays = new Map();
    (cross?.acts || []).forEach((a) => {
      const d = String(a.start_time_local || "").slice(0, 10);
      if (d) actDays.set(d, (actDays.get(d) || 0) + (Number(a.duration_seconds) || 0));
    });
    const firstBio = cross?.bio?.length ? cross.bio.map((b) => String(b.log_date).slice(0, 10)).sort()[0] : null;
    const firstAct = cross?.acts?.length ? cross.acts.map((a) => String(a.start_time_local).slice(0, 10)).sort()[0] : null;
    const items = [];
    const fmtD = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : "±0");
    const push = (key, label, cmp, hiTxt, loTxt, needWhat) => {
      if (!cmp.ready) {
        items.push({ key, label, ready: false, progress: `${Math.min(cmp.nHi, BP_X_MIN)}/${BP_X_MIN} · ${Math.min(cmp.nLo, BP_X_MIN)}/${BP_X_MIN}`, need: needWhat, nHi: cmp.nHi, nLo: cmp.nLo });
        return;
      }
      const ds = cmp.hi.s - cmp.lo.s;
      const dd = cmp.hi.d - cmp.lo.d;
      const notable = Math.abs(ds) >= 4 || Math.abs(dd) >= 3;
      items.push({
        key,
        label,
        ready: true,
        notable,
        ds,
        dd,
        text: notable
          ? `${hiTxt} ölçümlerin ortalaması ${cmp.hi.s}/${cmp.hi.d}, ${loTxt} ${cmp.lo.s}/${cmp.lo.d} mmHg (${fmtD(ds)}/${fmtD(dd)}).`
          : `İki grup arasında belirgin fark yok: ${cmp.hi.s}/${cmp.hi.d} ve ${cmp.lo.s}/${cmp.lo.d} mmHg (${fmtD(ds)}/${fmtD(dd)}).`,
        n: `${cmp.nHi} + ${cmp.nLo} ölçüm`,
      });
    };

    // Uyku: 6 saatten kısa gece vs 7 saat ve üzeri
    push(
      "sleep",
      "Uyku süresi",
      bpCompare(sessions, (x) => {
        const b = bioByDay.get(x.day);
        const h = Number(b?.sleep_seconds) / 3600;
        if (!(h > 0)) return null;
        return h < 6 ? "hi" : h >= 7 ? "lo" : null;
      }),
      "6 saatten az uyuduğun gecelerden sonraki",
      "7 saat ve üzeri uyuduğun gecelerden sonrakiler",
      "6 saatten kısa ve 7 saatten uzun uyunan gecelerin ertesinde ölçüm"
    );
    // Antrenman: aynı gün antrenman vs dinlenme günü
    push(
      "train",
      "Antrenman günü",
      bpCompare(sessions, (x) => {
        if (!firstAct || x.day < firstAct) return null;
        return actDays.has(x.day) ? "hi" : "lo";
      }),
      "Antrenman yaptığın günlerdeki",
      "dinlenme günlerindekiler",
      "antrenman ve dinlenme günlerinde ölçüm"
    );
    // Dinlenik nabız, HRV, stres: kişinin kendi medyanına göre yüksek/düşük günler
    // Kullanıcının saatinden hiç gelmeyen veri türü (ör. Samsung'dan HRV/stres) gösterilmez.
    const medSplit = (field, key, label, hiTxt, loTxt, invert, needTxt) => {
      if (!(cross?.bio || []).some((b) => Number(b?.[field]) > 0)) return;
      const vals = sessions.map((x) => Number(bioByDay.get(x.day)?.[field])).filter((v) => Number.isFinite(v) && v > 0);
      const m = median(vals);
      push(
        key,
        label,
        bpCompare(sessions, (x) => {
          const v = Number(bioByDay.get(x.day)?.[field]);
          if (!Number.isFinite(v) || v <= 0 || m == null || v === m) return null;
          return (v > m) !== Boolean(invert) ? "hi" : "lo";
        }),
        hiTxt,
        loTxt,
        needTxt
      );
    };
    medSplit("rhr", "rhr", "Dinlenik nabız", "Dinlenik nabzının yüksek olduğu günlerdeki", "düşük olduğu günlerdekiler", false, "dinlenik nabzın yüksek ve düşük olduğu günlerde ölçüm");
    medSplit("hrv_nightly_avg", "hrv", "Gece HRV", "HRV'nin düşük olduğu gecelerden sonraki", "yüksek olduğu gecelerden sonrakiler", true, "HRV'nin yüksek ve düşük olduğu gecelerin ertesinde ölçüm");
    medSplit("stress_avg", "stress", "Stres", "Stresin yüksek olduğu günlerdeki", "düşük olduğu günlerdekiler", false, "stresin yüksek ve düşük olduğu günlerde ölçüm");

    // İlaç: düzenli (gerektiğinde olmayan) bir ilacın aktif olduğu günlerde, alındı kaydı olan vs olmayan günler
    const regular = (cross?.meds || []).filter((m) => !m.as_needed);
    if (regular.length) {
      const takenDays = new Set((cross?.medLogs || []).map((l) => String(l.log_date).slice(0, 10)));
      const activeOn = (day) =>
        regular.some((m) => (!m.start_date || String(m.start_date).slice(0, 10) <= day) && (!m.end_date || String(m.end_date).slice(0, 10) >= day));
      push(
        "med",
        "İlaç",
        bpCompare(sessions, (x) => (activeOn(x.day) ? (takenDays.has(x.day) ? "lo" : "hi") : null)),
        "İlacın kaydedilmediği günlerdeki",
        "alındığı günlerdekiler",
        "ilacın alındığı ve alınmadığı günlerde ölçüm"
      );
    }
    return { items, firstBio, sessions: sessions.length };
  }

  async function loadBpCross() {
    const auth = deps.getAuth?.();
    if (!deps.sb || !auth?.userId || !_bpLogs.length || _bpCrossLoading) return;
    const key = `${auth.userId}|${_bpLogs.length}|${_bpLogs[0]?.measured_at || ""}`;
    if (_bpCross?.key === key) return;
    _bpCrossLoading = true;
    try {
      const oldest = _bpLogs[_bpLogs.length - 1]?.measured_at;
      const from = shiftDay(String(oldest || "").slice(0, 10) || "2020-01-01", -2);
      const [bio, acts, meds, medLogs] = await Promise.all([
        deps.sb.from("daily_biometrics").select("log_date,sleep_seconds,rhr,hrv_nightly_avg,stress_avg").eq("user_id", auth.userId).gte("log_date", from).limit(1000),
        deps.sb.from("activities").select("start_time_local,duration_seconds").eq("user_id", auth.userId).gte("start_time_local", from).limit(1000),
        deps.sb.from("medications").select("id,as_needed,start_date,end_date,active").eq("user_id", auth.userId).limit(100),
        deps.sb.from("medication_logs").select("log_date").eq("user_id", auth.userId).gte("log_date", from).limit(3000),
      ]);
      _bpCross = { key, bio: bio.data || [], acts: acts.data || [], meds: meds.data || [], medLogs: medLogs.data || [] };
    } catch (_) {
      _bpCross = { key, bio: [], acts: [], meds: [], medLogs: [] };
    } finally {
      _bpCrossLoading = false;
    }
    renderBpCross();
    window.VitalArcBpScreen?.render?.();
  }

  const BP_X_ICON = { sleep: "sleep", rhr: "hr", hrv: "hrv", stress: "stress", med: "meds" };
  const bpXIcon = (key) => (BP_X_ICON[key] ? VitalArcFresh.icon(BP_X_ICON[key]) : key === "train" ? "▲" : "•");

  function renderBpCross() {
    const el = document.getElementById("lab-bp-cross");
    if (!el) return;
    if (!_bpCross) {
      el.innerHTML = `<p class="mp-card bp-insight-empty">Uyku, antrenman ve nabız verilerinle karşılaştırılıyor…</p>`;
      return;
    }
    const res = bpCrossFindings(_bpLogs, _bpCross);
    const ready = res.items.filter((x) => x.ready);
    const pending = res.items.filter((x) => !x.ready);
    const rowsReady = ready
      .sort((a, b) => Number(b.notable) - Number(a.notable) || Math.abs(b.ds) - Math.abs(a.ds))
      .map(
        (x) => `<div class="bp-x-row ${x.notable ? "is-notable" : ""}">
          <span class="bp-x-ico" aria-hidden="true">${bpXIcon(x.key)}</span>
          <div class="bp-x-main"><div class="bp-x-label">${esc(x.label)} <span class="mono bp-x-n">${esc(x.n)}</span></div>
          <div class="bp-x-text">${esc(x.text)}</div></div>
        </div>`
      )
      .join("");
    const rowsPending = pending
      .map((x) => {
        const pct = Math.round(((Math.min(x.nHi, BP_X_MIN) + Math.min(x.nLo, BP_X_MIN)) / (BP_X_MIN * 2)) * 100);
        return `<div class="bp-x-row is-pending">
          <span class="bp-x-ico" aria-hidden="true">${bpXIcon(x.key)}</span>
          <div class="bp-x-main"><div class="bp-x-label">${esc(x.label)} <span class="mono bp-x-n">${esc(pct)}%</span></div>
          <div class="bp-x-bar"><span style="width:${pct}%"></span></div>
          <div class="bp-x-text">Veri birikiyor: ${esc(x.need)} gerekiyor (her grupta en az ${BP_X_MIN}; şu an ${esc(x.nHi)} ve ${esc(x.nLo)}).</div></div>
        </div>`;
      })
      .join("");
    const since = res.firstBio ? ` Günlük uyku ve nabız verisi ${esc(fmtDateShort(res.firstBio + "T12:00:00Z"))} tarihinden beri var; bu tarihten sonraki ölçümler eşleşir.` : "";
    el.innerHTML = `<section class="mp-card">
        <div class="mp-head"><h3>Çapraz ilişkiler</h3></div>
        <div class="bp-x-sub">Tansiyonunu saatinden gelen diğer verilerle karşılaştırır. Aynı oturumdaki ölçümler tek ölçüm sayılır; gece 00–06 ölçümleri önceki güne aittir.</div>
        ${rowsReady}${rowsPending}
        <div class="bp-insight-note">Birlikte görülme, neden-sonuç anlamına gelmez.${since}</div>
      </section>`;
  }

  function renderBpInsights() {
    const el = document.getElementById("lab-bp-insights");
    if (!el) return;
    const list = bpInsights(_bpLogs);
    if (!list.length) {
      el.innerHTML = _bpLogs.length
        ? `<p class="mp-card bp-insight-empty">En az 5 ölçüm birikince ortalama, örüntü ve cihaz uyumu bulguları burada görünür.</p>`
        : "";
      return;
    }
    el.innerHTML = `<section class="mp-card"><div class="mp-head"><h3>Bulgular</h3></div>${list
      .map(
        (x) => `<div class="bp-insight bp-insight-${esc(x.tone)}">
          <div class="bp-insight-kicker">${esc(x.kicker)}</div>
          <div class="bp-insight-title">${esc(x.title)}</div>
          <div class="bp-insight-body">${esc(x.body)}</div>
        </div>`
      )
      .join("")}
      <div class="bp-insight-note">Bilgilendirme amaçlıdır, tanı yerine geçmez. Değerlerin sürekli 135/85 üzerindeyse hekimine danış.</div></section>
      <div id="lab-bp-cross"></div>`;
    renderBpCross();
    loadBpCross();
  }

  function sourceLabel(src, origin) {
    if (src === "health_connect") {
      const o = originLabel(origin);
      return o ? `${o} / HC` : "Health Connect";
    }
    if (src === "screenshot_ai") return "Ekran görüntüsü / AI";
    if (src === "pdf_ai") return "PDF / AI Okuma";
    return "Manuel";
  }

  const whenText = (iso) => `${VitalArcFresh.dayName(getIstanbulIsoForDate(iso))} · ${getIstanbulClockStr(iso)}`;
  const shortDay = (when) => AR_DM.format(new Date(getIstanbulIsoForDate(when) + "T12:00:00Z"));
  function readHtml(when, value, side, status, note) {
    return `<div class="mp-read"><p>${esc(when)}</p><strong class="mp-value">${value}</strong>${side ? `<p class="mp-side">${esc(side[0])}<b>${esc(side[1])}</b></p>` : ""}
      <p class="mp-status">${status}</p>${note ? `<p class="mp-status">${esc(note)}</p>` : ""}</div>`;
  }
  // Başlığın altında o değerden çizilen arka plan (fresh.js scene).
  const sceneHtml = (kind, value) => `<div class="mp-scene">${VitalArcFresh.scene(kind, value)}</div>`;
  const deleteHtml = (fn, id, label) => canLab() ? `<button type="button" class="cardio-del-btn" data-on-click="window.VitalArcCardio?.${fn}?.('${esc(id)}')" aria-label="${label}">×</button>` : "";

  function renderBpSlide() {
    const part = (id) => document.getElementById("lab-bp-" + id);
    const canvas = document.getElementById("labBpChart"), latest = _bpLogs[0] || null;
    for (const id of ["card", "facts", "history"]) part(id).hidden = !latest;
    part("range").hidden = !latest || !canLab();
    const wideButton = part("card").querySelector(".va-wide-btn");
    if (wideButton) wideButton.hidden = !canLab();
    part("range").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.bpRange === _bpRange)));
    document.getElementById("btn-bp-advice").hidden = !latest || document.getElementById("tab-bp").classList.contains("active");
    const period = latest && bpPeriod(), pair = (r) => `${r.systolic}/${r.diastolic}`;
    if (latest) {
      const cat = classifyBp(latest.systolic, latest.diastolic), avg = bpAvg(period.rows);
      // v176 — Nabız (bpm) önce gösterilir; "nabız basıncı" (mmHg) nabızla karışmasın diye "Fark (büyük − küçük)" olarak etiketlenir.
      const pulse = latest.pulse_bpm != null ? `nabız ${latest.pulse_bpm} bpm` : latest.source === "health_connect" ? "nabız gelmedi" : "nabız girilmedi";
      part("latest").innerHTML = readHtml(`${whenText(latest.measured_at)} · ${bpDevice(latest).short}`, `${esc(pair(latest))}<small> mmHg</small>`,
        [`${period.days ? period.days + " gün" : "Genel"} ort.`, `${avg.s}/${avg.d}`], `<b class="fh-bp-cat is-${esc(cat.cls)}">${esc(cat.label)}</b> · ${esc(pulse)}`, latest.note && `Not: ${latest.note}`) +
        (_bpPair ? "" : sceneHtml("pressure", { sys: Number(latest.systolic), dia: Number(latest.diastolic) }));
      const top = period.rows.reduce((a, r) => (Number(r.systolic) > Number(a.systolic) ? r : a)), low = period.rows.reduce((a, r) => (Number(r.systolic) < Number(a.systolic) ? r : a));
      part("facts").innerHTML = VitalArcFresh.statsHtml([
        ...(period.rows.length > 1 ? [["En düşük", pair(low), shortDay(low.measured_at)], ["En yüksek", pair(top), shortDay(top.measured_at)]] : []),
        ["Fark", `${Number(latest.systolic) - Number(latest.diastolic)} mmHg`, "büyük − küçük"],
      ]);
      const [title, range] = part("card").querySelector(".mp-head").children, first = shortDay(period.from), last = shortDay(period.to);
      title.textContent = period.title;
      range.textContent = [first === last ? first : first + " – " + last, period.rows.length + " ölçüm"].map((x) => x.replace(/ /g, "\u00a0")).join(" · ");
    } else {
      part("latest").innerHTML = `<div class="mp-card cardio-empty">${state.bpLoadError ? "Ölçümler alınamadı. Bağlantını kontrol edip yeniden dene." :
        `Henüz tansiyon ölçümü yok. Health Connect'e yazan tansiyon aletlerinin (OMRON, Withings, Beurer…) ölçümleri otomatik gelir. Health Connect'e yazmayan saat ya da aletlerin (Galaxy Watch, Huawei…) uygulamasındaki ölçüm listesinin <strong>ekran görüntüsünü</strong> paylaşabilir ya da <strong>Ölçüm ekle</strong> ile girebilirsin.`}
        ${
          window.VitalArcHC?.isNativeAvailable?.()
            ? !window.VitalArcHC?.isHealthConnectUser?.() && !window.VitalArcAccessory?.connected?.("blood_pressure")
              ? `<div class="mt-8"><button type="button" class="btn btn-sm btn-primary" data-acc-act="goto">Tansiyon aletini bağla (OMRON, Withings…)</button></div>`
              : `<div class="mt-8"><button type="button" class="btn btn-sm" data-hcd-act="open">Tansiyonum neden gelmiyor? Bağlantı kontrolü</button></div>`
            : ""
        }</div>`;
    }
    // v186 — Aralık grafiği: her ölçüm küçükten büyüğe uzanan bir çubuk; renk/çerçeve ölçüm cihazını gösterir.
    if (canvas && typeof Chart !== "undefined") {
      const wide = Boolean(canvas.closest(".va-wide"));
      if (_bpChart) {
        _bpChart.destroy();
        _bpChart = null;
      }
      const series = latest ? period.rows.reverse() : [];
      if (series.length > 0) {
        // Aynı cihazla 30 dk içinde art arda alınan ölçümler tek oturum: çubuk ortalamayı gösterir (ev ölçümü önerisiyle aynı).
        const sessions = [];
        series.forEach((r) => {
          const ms = Date.parse(r.measured_at);
          const dev = bpDevice(r);
          const last = [...sessions].reverse().find((x) => x.dev.key === dev.key && x.dev.brand === dev.brand);
          if (last && ms - last.lastMs <= 30 * 60000) {
            last.rows.push(r);
            last.lastMs = ms;
          } else sessions.push({ dev, rows: [r], firstMs: ms, lastMs: ms });
        });
        sessions.forEach((x) => {
          const a = bpAvg(x.rows);
          x.s = a.s;
          x.d = a.d;
          x.ms = Math.round((x.firstMs + x.lastMs) / 2);
          const pulses = x.rows.map((r) => r.pulse_bpm).filter((v) => v != null).map(Number);
          x.pulse = pulses.length ? Math.round(pulses.reduce((u, v) => u + v, 0) / pulses.length) : null;
        });
        sessions.sort((a, b) => a.ms - b.ms);
        const xs0 = sessions.map((x) => x.ms);
        const spanAll = Math.max(...xs0) - Math.min(...xs0) || 86400000;
        // İki farklı cihaz (ör. saat ve kol aleti) aynı oturumdaysa çubuklar üst üste binmesin diye yana kaydırılır.
        const nudge = spanAll * 0.014;
        sessions.forEach((x, i) => {
          const twin = sessions.find((y, j) => j !== i && (y.dev.key !== x.dev.key || y.dev.brand !== x.dev.brand) && Math.abs(y.ms - x.ms) <= 45 * 60000);
          x.x = twin ? x.ms + (x.dev.key === "watch" || (x.dev.key === twin.dev.key && x.ms < twin.ms) ? -nudge : nudge) : x.ms;
        });
        const xs = sessions.map((x) => x.x);
        const xAxis = timeAxisOptions([period.from, period.to], wide);
        const devs = sessions.map((x) => x.dev);
        const sty = devs.map((d) => BP_BAR_STYLE[d.key] || BP_BAR_STYLE.other);
        part("legend").innerHTML = [...new Map(devs.map((d, i) => [d.short, `<span title="${esc(d.long)}"><i class="cardio-bar" style="background:${sty[i].fill};box-shadow:inset 0 0 0 ${sty[i].width}px ${sty[i].border}"></i>${esc(d.short)}</span>`])).values()].join("") +
          `<span class="mp-dash cardio-limit">140/90 sınırı</span><small>Her çubuk küçükten büyük tansiyona uzanır. 30 dakika içinde art arda alınan ölçümlerin ortalaması çizilir.</small>`;
        const ys = sessions.flatMap((x) => [x.s, x.d]);
        const thick = (sessions.length > 60 ? 4 : sessions.length > 30 ? 6 : 9) * (wide ? 1.5 : 1);
        _bpChart = new Chart(canvas, {
          type: "bar",
          data: {
            datasets: [
              {
                label: "Tansiyon aralığı",
                data: sessions.map((x) => ({ x: x.x, y: [x.d, x.s] })),
                backgroundColor: sty.map((x) => x.fill),
                borderColor: sty.map((x) => x.border),
                borderWidth: sty.map((x) => x.width),
                borderRadius: 4,
                borderSkipped: false,
                barThickness: thick,
                minBarLength: 3,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  title: (items) => fmtDateTimeTr(new Date(sessions[items?.[0]?.dataIndex]?.firstMs || 0).toISOString()),
                  label: (c) => {
                    const x = sessions[c.dataIndex], range = classifyBp(x.s, x.d).label;
                    return wide ? [`${x.s}/${x.d} mmHg`, range + (x.pulse != null ? ` · Nabız ${x.pulse} bpm` : "")] : `${x.s}/${x.d} mmHg · ${range}`;
                  },
                  afterLabel: (c) => {
                    const x = sessions[c.dataIndex];
                    const lines = [];
                    if (wide) return (x.dev.key === "manual" ? x.dev.long : x.dev.short) + (x.rows.length > 1 ? ` · ${x.rows.length} ölçümün ortalaması` : "");
                    if (x.rows.length > 1) {
                      const ss = x.rows.map((r) => Number(r.systolic));
                      const dd = x.rows.map((r) => Number(r.diastolic));
                      lines.push(`${x.rows.length} ölçümün ortalaması (${Math.min(...ss)}–${Math.max(...ss)} / ${Math.min(...dd)}–${Math.max(...dd)})`);
                    }
                    if (x.pulse != null) lines.push(`Nabız: ${x.pulse} bpm`);
                    lines.push(`Ölçüm: ${x.dev.long}`);
                    return lines;
                  },
                },
              },
            },
            scales: {
              x: { ...xAxis, offset: false, border: { display: false }, grid: { display: false } },
              y: {
                position: wide ? "left" : "right",
                border: { display: false },
                min: Math.max(40, Math.floor((Math.min(...ys, 80) - 10) / 10) * 10),
                max: Math.min(240, Math.ceil((Math.max(...ys, 140) + 10) / 10) * 10),
                ticks: { color: xAxis.ticks.color, stepSize: 20 },
                grid: { color: "rgba(148,163,184,0.08)" },
              },
            },
          },
          plugins: [BP_REF_LINES],
        });
      }
    }
    drawBpPair(period);
    renderBpInsights();
    window.VitalArcBpDoctor?.render?.();
    renderBpHistory();
  }

  // Grafiğin kapsadığı günlerin dinlenik nabzı, grafiğin altında ayrı kartta.
  function drawBpPair(period) {
    const card = document.getElementById("lab-bp-pair"), row = document.getElementById("btn-bp-pair");
    row.hidden = !period || !(state.biometrics || []).some((r) => Number.isFinite(r.rhr));
    row.firstElementChild.textContent = _bpPair ? "Karşılaştırmayı kapat" : "Dinlenik nabızla karşılaştır";
    card.hidden = row.hidden || !_bpPair;
    if (card.hidden) return;
    const end = getIstanbulIsoForDate(period.to), first = getIstanbulIsoForDate(period.from);
    const n = Math.min(365, Math.round((Date.parse(end) - Date.parse(first)) / 86400000) + 1), dates = Array.from({ length: n }, (_, i) => shiftIsoDate(end, i + 1 - n));
    const update = VitalArcFresh.plotPair(card, "hr", dates), input = card.querySelector("input"), value = card.querySelector(".mp-head span");
    const pick = (i) => {
      update(i);
      value.textContent = `${shortDay(dates[i] + "T12:00:00Z")} · ${value.textContent}`;
    };
    input.oninput = () => pick(input.valueAsNumber);
    pick(n - 1);
  }

  function toggleBpPair() {
    _bpPair = !_bpPair;
    renderBpSlide();
    if (_bpPair) document.getElementById("lab-bp-pair").scrollIntoView({ block: "center" });
  }

  function openBpAdvice() {
    detail.close();
    window.openHealthSection("bp");
  }

  const moreHtml = (text, n) => `<div class="mp-rows"><button type="button" data-cardio-all><span>${text}</span><i>${n}</i></button></div>`;

  // v389 — Liste gün başlıklıdır; her satır aynı düzendedir: saat | değer ve sınıf, altında cihaz ve nabız.
  function renderBpHistory() {
    const host = document.getElementById("lab-bp-history"), name = (r) => bpDevice(r).short, names = [...new Set(_bpLogs.map(name))];
    if (!names.includes(_bpDevice)) _bpDevice = "";
    const list = _bpLogs.filter((r) => !_bpDevice || name(r) === _bpDevice);
    let last = "";
    host.innerHTML = `<div class="mp-head"><h3>Ölçümler</h3><span>${list.length} ölçüm</span></div>
      ${names.length > 1 ? `<div class="mp-period" role="group" aria-label="Cihaz">${["", ...names].map((n) => `<button type="button" data-bp-device="${esc(n)}" aria-pressed="${n === _bpDevice}">${esc(n || "Tümü")}</button>`).join("")}</div>` : ""}
      ${(_listAll ? list : list.slice(0, 15)).map((r) => {
        const day = getIstanbulIsoForDate(r.measured_at), cat = classifyBp(r.systolic, r.diastolic);
        const head = day === last ? "" : `<h4 class="fh-bp-day">${esc(VitalArcFresh.dayName(day))}</h4>`;
        last = day;
        return `${head}<div class="fh-bp-row"><time>${esc(getIstanbulClockStr(r.measured_at))}</time>
          <span><strong>${esc(r.systolic)}/${esc(r.diastolic)} <em class="fh-bp-cat is-${esc(cat.cls)}">${esc(cat.label)}</em></strong><small>${esc([name(r), r.pulse_bpm != null && "nabız " + r.pulse_bpm, r.note].filter(Boolean).join(" · "))}</small></span>${deleteHtml("deleteBp", r.id, "Kaydı sil")}</div>`;
      }).join("")}
      ${_listAll || list.length <= 15 ? "" : moreHtml("Tüm ölçümleri göster", list.length)}`;
  }

  function renderEcgSlide() {
    const part = (id) => document.getElementById("lab-ecg-" + id);
    const canvas = document.getElementById("labEcgChart"), latest = _ecgRecs[0] || null;
    for (const id of ["history", "trend", "dist"]) part(id).hidden = !latest;
    if (latest) {
      const info = ecgInfo(latest.classification), alert = info.cls === "warn" || info.cls === "danger";
      const intervals = [["PR", latest.pr_ms], ["QRS", latest.qrs_ms], ["QTc", latest.qtc_ms]].filter(([, ms]) => ms != null).map(([name, ms]) => `${name} ${ms} ms`);
      const comment = latest.ai_summary || latest.note;
      part("latest").innerHTML = readHtml(`${whenText(latest.recorded_at)} · ${sourceLabel(latest.source)}`, `<span${alert ? ` class="fh-bp-cat is-${esc(info.cls)}"` : ""}>${esc(info.label)}</span>`,
        latest.avg_hr != null && ["Ortalama nabız", `${latest.avg_hr} bpm`], esc(intervals.join(" · ")), latest.symptoms && `Semptom: ${latest.symptoms}`) +
        (latest.avg_hr != null ? sceneHtml("ecg", { bpm: Number(latest.avg_hr), uneven: info === ECG_META.afib }) : "") +
        (comment ? `<div class="mp-card mp-say"><p>${esc(comment)}</p></div>` : "");
    } else {
      part("latest").innerHTML = `<div class="mp-card cardio-empty">${state.ecgLoadError ? "EKG kayıtları alınamadı. Bağlantını kontrol edip yeniden dene." :
        "Samsung Health Monitor EKG verisini Health Connect'e yazmaz. EKG sonucunda <strong>PDF paylaş → VitalArc</strong> seç ya da PDF'i buradan yükle; yapay zekâ okuyup sonucu açıklar. Elle de ekleyebilirsin."}</div>`;
    }

    const counts = {};
    _ecgRecs.forEach((r) => {
      const { label, color } = ecgInfo(r.classification);
      (counts[label] ||= { n: 0, color }).n++;
    });
    part("dist").innerHTML = Object.entries(counts).sort((a, b) => b[1].n - a[1].n).map(([label, { n, color }]) =>
      `<div><span><i class="cardio-dot" style="background:${esc(color)}"></i>${esc(label)}</span><b>${n} kayıt · %${Math.round((n / _ecgRecs.length) * 100)}</b></div>`).join("");
    renderEcgHistory();

    if (canvas && typeof Chart !== "undefined") {
      if (_ecgChart) {
        _ecgChart.destroy();
        _ecgChart = null;
      }
      const series = [..._ecgRecs].slice(0, 20).reverse();
      // v179 — Tek günde toplanmış kayıtlar anlamsız kısa bir çizgi üretir: en az 2 farklı gün yoksa not göster.
      const showTrend = new Set(series.map((r) => fmtDateShort(r.recorded_at))).size >= 2;
      canvas.parentElement.hidden = !showTrend;
      part("trend").querySelector(".ecg-trend-note").hidden = showTrend;
      if (showTrend) {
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
                borderColor: "#9eb3bc",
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
              legend: { display: false },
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
              x: { ...xAxis, border: { display: false }, grid: { display: false } },
              y: { position: "right", border: { display: false }, suggestedMin: 45, suggestedMax: 120, ticks: { color: xAxis.ticks.color }, grid: { color: "rgba(148,163,184,0.08)" } },
            },
          },
        });
      }
    }

  }

  function renderEcgHistory() {
    const rows = _listAll ? _ecgRecs : _ecgRecs.slice(0, 5);
    document.getElementById("lab-ecg-history").innerHTML = `<div class="mp-head"><h3>Kayıtlar</h3><span>Sonuç ve iz için dokun</span></div>
      ${rows.map((r) => {
        const info = ecgInfo(r.classification), more = r !== _ecgRecs[0] && [r.symptoms && `Semptom: ${r.symptoms}`, r.ai_summary || r.note].filter(Boolean).join(" · "); // son kaydınki üstte yazar
        return `<div class="cardio-history-row is-clickable" data-ecg-open="${esc(r.id)}" role="button" tabindex="0" aria-label="EKG sonucunu aç">
          <span><strong>${esc(info.label)}</strong><small>${esc(whenText(r.recorded_at))} · ${esc(sourceLabel(r.source))}</small>${more ? `<small class="cardio-hist-more">${esc(more)}</small>` : ""}</span>
          <b>${r.avg_hr != null ? `${esc(r.avg_hr)} bpm` : "—"}</b>${deleteHtml("deleteEcg", r.id, "EKG kaydını sil")}</div>`;
      }).join("")}
      ${rows.length < _ecgRecs.length ? moreHtml("Tüm kayıtları göster", _ecgRecs.length) : ""}`;
  }

  detail.addEventListener("click", (ev) => {
    const button = ev.target.closest("[data-bp-device],[data-cardio-all]");
    if (!button) return;
    if (button.hasAttribute("data-cardio-all")) _listAll = true;
    else _bpDevice = button.dataset.bpDevice;
    if (detail.dataset.view === "bp") renderBpHistory();
    else renderEcgHistory();
  });

  function renderSlides() {
    renderBpSlide();
    renderEcgSlide();
    window.VitalArcBpScreen?.render?.(); // v224 — Tansiyon ekranı açıksa yenilenir
    window.VitalArcTodaySteps?.render?.(); // v226 — "Bugün için 3 adım" tansiyon adımı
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
            // v220 — Sağlık merkezi: son 30 günde tansiyon ölçen cihazlar (çoklu cihaz rozeti)
            devices: [...new Set(
              _bpLogs
                .filter((r) => Date.parse(String(r.measured_at || "")) >= Date.now() - 30 * 86400000)
                .map((r) => bpDevice(r).short)
                .filter(Boolean)
            )].slice(0, 3),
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
            device: originLabel(ecgRow.origin_app) || (ecgRow.source === "manual" ? "Elle" : ecgRow.source === "health_connect" ? "HC" : "Belge"),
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
      form.scrollIntoView({ block: "center" });
    }
    if (typeof deps.onChanged === "function") deps.onChanged(false);
  }

  function toggleEcgForm(forceOpen) {
    const form = document.getElementById("ecg-add-form");
    if (!form) return;
    const open = typeof forceOpen === "boolean" ? forceOpen : form.classList.contains("hidden");
    if (open && !canLab()) return window.VitalArcPlan.openUpgradeModal("biometrics_lab");
    form.classList.toggle("hidden", !open);
    if (open) {
      const dt = document.getElementById("inp-ecg-dt");
      if (dt && !dt.value) dt.value = toLocalInputValue();
      form.scrollIntoView({ block: "center" });
    }
    if (typeof deps.onChanged === "function") deps.onChanged(false);
  }

  async function saveBpForm(ev, quick = false) {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    const auth = deps.getAuth?.();
    if (!deps.sb || !auth?.userId) return;

    const field = name => document.getElementById((quick ? "qa-bp-" : "inp-bp-") + name)?.value;
    const dtVal = field("dt");
    const sys = Math.round(Number(field("sys")));
    const dia = Math.round(Number(field("dia")));
    const pulseRaw = field("pulse");
    const pulse = pulseRaw !== "" && pulseRaw != null ? Math.round(Number(pulseRaw)) : null;
    const note = quick ? null : (field("note") || "").trim().slice(0, 200) || null;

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
    if (!quick) {
      document.getElementById("bp-add-form").reset();
      toggleBpForm(false);
    }
    toast("✓ Tansiyon ölçümü kaydedildi.");
    await reload();
    return true;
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

  function openEcgPicker(mode) {
    if (window.VitalArcPlan && !window.VitalArcPlan.can("ecg_ocr_ai")) {
      window.VitalArcPlan.openUpgradeModal("ecg_ocr_ai");
      return;
    }
    const input = document.getElementById("ecg-file-input");
    if (!input) return;
    input.accept =
      mode === "pdf"
        ? "application/pdf"
        : mode === "image"
        ? "image/png,image/jpeg,image/webp"
        : "application/pdf,image/png,image/jpeg,image/webp";
    input.click();
  }

  // v177 — EKG sonuç ekranı: ritim açıklaması, nabız bağlamı, önceki kayıtlarla kıyas ve ne yapmalı önerisi.
  // Tıbbi tanı koymaz; metinler sade ve temkinli tutulur.
  const ECG_GUIDE = {
    sinus_rhythm: {
      tone: "ok",
      headline: "Kalp ritmin bu kayıtta düzenli.",
      explain:
        "Sinüs ritmi, kalbin doğal uyarı merkezinden başlayan normal ritimdir. Atışlar düzenli aralıklarla ve doğru sırayla gerçekleşmiş.",
      todo: "Kendini iyi hissediyorsan yapman gereken bir şey yok. Seni endişelendiren bir belirti varsa bir sağlık uzmanına danış.",
    },
    afib: {
      tone: "danger",
      headline: "Bu kayıtta düzensiz bir ritim görüldü.",
      explain:
        "Atriyal fibrilasyon (AFib) belirtisi: kalbin üst odacıkları düzensiz çalışıyor olabilir. Tek bir saat kaydı tanı koymaz.",
      todo:
        "Bu sonucu bir hekimle paylaş ve bugün yoğun antrenman yapma. Göğüs ağrısı, nefes darlığı, bayılma hissi ya da konuşma güçlüğü varsa hemen 112'yi ara.",
    },
    high_hr: {
      tone: "warn",
      headline: "Kalp hızın yüksek olduğu için ritim değerlendirilemedi.",
      explain: "Saat EKG'si kalp hızı çok yüksekken ritmi güvenilir biçimde sınıflandıramaz.",
      todo: "5 dakika oturup dinlendikten sonra tekrar ölç. Dinlenirken de yüksek kalıyorsa ya da belirti varsa hekime danış.",
    },
    low_hr: {
      tone: "warn",
      headline: "Kalp hızın düşük olduğu için ritim değerlendirilemedi.",
      explain: "Kalp hızı 50 bpm'in altındayken saat ritmi sınıflandıramaz. Düzenli antrenman yapanlarda düşük nabız sık görülür.",
      todo: "Baş dönmesi, halsizlik veya bayılma hissi yoksa endişe gerekmez; bu belirtiler varsa hekime danış.",
    },
    inconclusive: {
      tone: "muted",
      headline: "Kayıt sınıflandırılamadı.",
      explain: "Saat bu kayıttan kesin bir ritim sonucu çıkaramadı.",
      todo: "Kolunu masaya dayayıp hareketsiz kal, parmağını saatin tuşunda sabit tut ve tekrar ölç.",
    },
    poor_recording: {
      tone: "muted",
      headline: "Sinyal kalitesi yetersiz.",
      explain: "Hareket ya da zayıf temas nedeniyle kayıt okunamadı.",
      todo: "Saati bileğe oturt, kolunu masaya dayayıp gevşe ve 30 saniye boyunca konuşmadan tekrar ölç.",
    },
  };
  const ECG_TONE_COLOR = { ok: "#5ba87d", warn: "#d4943a", danger: "#e06c60", muted: "#94a3b8" };
  const ECG_INTERVAL_REF = {
    pr_ms: { label: "PR", lo: 120, hi: 200, ref: "tipik 120–200 ms" },
    qrs_ms: { label: "QRS", lo: 60, hi: 120, ref: "tipik 120 ms altı" },
    qtc_ms: { label: "QTc", lo: 350, hi: 460, ref: "tipik 460 ms altı" },
  };

  let _sheetEl = null;
  let _pendingSharedFile = null;
  let _currentEcgRec = null;
  let _pendingLabHandler = null;
  let _pendingImgHandler = null;
  let _uploadingBpShot = false;

  function ensureSheet() {
    if (_sheetEl && document.body.contains(_sheetEl)) return _sheetEl;
    _sheetEl = document.createElement("div");
    _sheetEl.className = "modal-backdrop ecg-sheet";
    _sheetEl.id = "ecg-sheet";
    _sheetEl.setAttribute("role", "dialog");
    _sheetEl.setAttribute("aria-modal", "true");
    _sheetEl.innerHTML = `<div class="modal-card ecg-sheet-card" id="ecg-sheet-card"></div>`;
    _sheetEl.addEventListener("click", (ev) => {
      if (ev.target === _sheetEl) return closeSheet();
      const btn = ev.target.closest("[data-ecg-act]");
      if (!btn) return;
      const act = btn.getAttribute("data-ecg-act");
      if (act === "close") closeSheet();
      else if (act === "share-ecg") {
        const f = _pendingSharedFile;
        _pendingSharedFile = null;
        _pendingLabHandler = null;
        if (f) uploadEcgBlob(f);
      } else if (act === "share-lab") {
        const f = _pendingSharedFile;
        const h = _pendingLabHandler;
        _pendingSharedFile = null;
        _pendingLabHandler = null;
        closeSheet();
        if (f && typeof h === "function") h(f);
      } else if (act === "share-med") {
        const f = _pendingSharedFile;
        _pendingSharedFile = null;
        _pendingLabHandler = null;
        closeSheet();
        if (f) {
          document.querySelector('[data-tab="health"]')?.click();
          window.GarminMeds?.scanFile?.(f);
        }
      } else if (act === "retry") {
        closeSheet();
        openEcgPicker();
      } else if (act === "manual") {
        closeSheet();
        openDetail("ecg");
        toggleEcgForm(true);
      } else if (act === "chart") {
        closeSheet();
        openDetail("ecg");
      } else if (act === "upgrade") {
        closeSheet();
        window.VitalArcPlan?.openUpgradeModal?.("ecg_ocr_ai");
      } else if (act === "share-img-scale" || act === "share-img-bp" || act === "share-img-ecg") {
        const f = _pendingSharedFile;
        const h = _pendingImgHandler;
        _pendingSharedFile = null;
        _pendingImgHandler = null;
        if (!f) return closeSheet();
        if (act === "share-img-scale") {
          closeSheet();
          if (typeof h === "function") h(f);
        } else if (act === "share-img-bp") {
          uploadBpScreenshot(f);
        } else {
          uploadEcgBlob(f);
        }
      } else if (act === "bp-show") {
        closeSheet();
        openDetail("bp");
      } else if (act === "bp-retry") {
        closeSheet();
        openBpScreenshotPicker();
      } else if (act === "trace-full") {
        openTraceFull(btn.getAttribute("data-ecg-trace"));
      } else if (act === "ai-retry") {
        const rec = _ecgRecs.find((r) => String(r.id) === String(btn.getAttribute("data-ecg-id")));
        if (rec) requestAiComment(rec);
      } else if (act === "edit-time") {
        const form = _sheetEl?.querySelector("#ecg-time-form");
        if (form) {
          form.hidden = !form.hidden;
          if (!form.hidden) form.querySelector("input")?.focus?.();
        }
      }
    });
    _sheetEl.addEventListener("submit", async (ev) => {
      if (ev.target?.id !== "ecg-time-form") return;
      ev.preventDefault();
      const rec = _currentEcgRec;
      const auth = deps.getAuth?.();
      const input = ev.target.querySelector("#ecg-edit-time");
      const val = input?.value?.trim();
      if (!rec?.id || !deps.sb || !auth?.userId || !val) return;
      const ms = Date.parse(`${val.length === 16 ? `${val}:00` : val}+03:00`);
      if (!Number.isFinite(ms)) return toast("Geçerli bir tarih ve saat gir.");
      const nextIso = new Date(ms).toISOString();
      const saveBtn = ev.target.querySelector('button[type="submit"]');
      if (saveBtn) saveBtn.disabled = true;
      try {
        const { error } = await deps.sb.from("ecg_records").update({ recorded_at: nextIso }).eq("id", rec.id).eq("user_id", auth.userId);
        if (error) throw error;
        await reload();
        const updated = _ecgRecs.find((r) => String(r.id) === String(rec.id)) || { ...rec, recorded_at: nextIso };
        openEcgResult(updated);
        toast("✓ EKG tarihi güncellendi.");
      } catch (err) {
        toast(`Güncellenemedi: ${err?.message || err}`);
        if (saveBtn) saveBtn.disabled = false;
      }
    });
    document.body.appendChild(_sheetEl);
    return _sheetEl;
  }

  function openSheet(html) {
    // Sonuç, tarama ve rapor katmanları kapanınca kayıt listesindeki konumu koru.
    if (detail.open) {
      returnScroll = detail.scrollTop;
      detail.close();
    }
    const el = ensureSheet();
    el.querySelector("#ecg-sheet-card").innerHTML = html;
    el.classList.add("open");
  }

  function closeSheet() {
    _sheetEl?.querySelector("#bp-review")?.remove();
    _sheetEl?.classList.remove("open");
    if (returnScroll !== null) {
      detail.showModal();
      detail.scrollTop = returnScroll;
      returnScroll = null;
      resizeCharts();
    }
  }

  // v181 — Paylaş menüsünden gelen görselin türünü sorar (önceden hepsi tartı okuyucuya gidiyordu).
  function chooseSharedImage(file, scaleHandler) {
    _pendingSharedFile = file;
    _pendingImgHandler = scaleHandler;
    const sizeKb = file?.size ? `${Math.round(file.size / 1024)} KB` : "";
    openSheet(`
      <div class="ecg-sheet-head">
        <div>
          <div class="ecg-sheet-kicker mono">Paylaşılan görsel${sizeKb ? ` · ${esc(sizeKb)}` : ""}</div>
          <div class="ecg-sheet-title">Bu görsel ne?</div>
        </div>
      </div>
      <div class="ecg-choice-list">
        <button type="button" class="ecg-choice" data-ecg-act="share-img-bp">
          <span class="ecg-choice-title">Tansiyon listesi</span>
          <span class="ecg-choice-sub">Saatinin ya da tansiyon aletinin uygulamasındaki ölçüm listesi (Samsung Health Monitor, OMRON, Withings…); tüm ölçümler tek seferde alınır</span>
        </button>
        <button type="button" class="ecg-choice" data-ecg-act="share-img-scale">
          <span class="ecg-choice-title">Tartı ekranı</span>
          <span class="ecg-choice-sub">Akıllı tartı uygulamasındaki vücut ölçümü</span>
        </button>
        <button type="button" class="ecg-choice" data-ecg-act="share-img-ecg">
          <span class="ecg-choice-title">EKG sonucu</span>
          <span class="ecg-choice-sub">EKG sonuç ekranının görüntüsü</span>
        </button>
      </div>
      <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-ecg-act="close">Vazgeç</button></div>`);
  }

  function openBpScreenshotPicker() {
    if (window.VitalArcPlan && !window.VitalArcPlan.can("bp_ocr_ai")) {
      window.VitalArcPlan.openUpgradeModal("bp_ocr_ai");
      return;
    }
    document.getElementById("bp-shot-input")?.click();
  }

  async function uploadBpScreenshotFile(input) {
    const file = input?.files?.[0];
    if (input) input.value = "";
    if (file) await uploadBpScreenshot(file);
  }

  function bpSheetHead(kicker, title) {
    return `<div class="ecg-sheet-head"><div>
      <div class="ecg-sheet-kicker mono">${esc(kicker)}</div>
      <div class="ecg-sheet-title">${esc(title)}</div>
    </div></div>`;
  }

  // v185 — Kalıcı çözüm: uzun liste ekran görüntüsü tek seferde okutulunca model süre aşımına düşüyordu (546 / "Signal timed out").
  // Görüntü genişliği ≤1080 piksele indirilir ve ~1.7 en/boy oranlı, 140 px üst üste binen dilimlere bölünür; her dilim ayrı
  // JPEG olarak sırayla okunur. Örtüşen satırlar onay ekranında karşılaştırılır.
  const BP_SLICE_OVERLAP = 140;

  function sliceBpImage(file, objUrl) {
    return new Promise((resolve) => {
      const fallback = async () => {
        try {
          const dataUrl = await readFileAsBase64(file);
          const mime = (file.type || "image/jpeg").toLowerCase();
          resolve([{ b64: dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl, mime: mime === "image/jpg" ? "image/jpeg" : mime }]);
        } catch (_) {
          resolve([]);
        }
      };
      const img = new Image();
      img.onerror = () => fallback();
      img.onload = () => {
        try {
          const srcW = img.naturalWidth || 1080;
          const srcH = img.naturalHeight || 1920;
          const scale = Math.min(1, 1080 / srcW);
          const w = Math.max(1, Math.round(srcW * scale));
          const h = Math.max(1, Math.round(srcH * scale));
          let segH = Math.round(w * 1.7);
          // En fazla 12 parça; daha uzun listelerde dilim boyu büyür.
          const step = () => segH - BP_SLICE_OVERLAP;
          while (h > segH && Math.ceil((h - BP_SLICE_OVERLAP) / step()) > 12) segH = Math.round(segH * 1.25);
          const tops = [];
          if (h <= segH * 1.15) tops.push(0);
          else for (let y = 0; y < h - BP_SLICE_OVERLAP; y += step()) tops.push(Math.min(y, Math.max(0, h - segH)));
          const uniqueTops = [...new Set(tops)];
          const parts = [];
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          for (const top of uniqueTops) {
            const ph = Math.min(uniqueTops.length === 1 ? h : segH, h - top);
            canvas.width = w;
            canvas.height = ph;
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, w, ph);
            ctx.drawImage(img, 0, top / scale, srcW, ph / scale, 0, 0, w, ph);
            const b64 = canvas.toDataURL("image/jpeg", 0.86).split(",")[1] || "";
            if (b64) parts.push({ b64, mime: "image/jpeg" });
          }
          canvas.width = 0;
          canvas.height = 0;
          if (!parts.length) return fallback();
          resolve(parts);
        } catch (_) {
          fallback();
        }
      };
      img.src = objUrl;
    });
  }

  async function readBpPart(part, index, total, appHint) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await deps.apiCall({
          action: "previewBpScreenshot",
          file_base64: part.b64,
          mime_type: part.mime,
          part_index: index,
          part_total: total,
          app_hint: appHint || "",
        });
        const json = await res.json().catch(() => null);
        if (json?.code === "UPGRADE_REQUIRED") return { upgrade: true };
        if (res.ok && json?.ok) return { json };
        last = new Error(json?.error || `Sunucu yanıtı: HTTP ${res.status}`);
        if (res.status === 429 || res.status === 422 || res.status === 400) break;
      } catch (err) {
        last = err;
      }
    }
    return { error: last };
  }

  // v184 — Bekleme ekranı: paylaşılan görüntü küçük bir çerçevede yukarıdan aşağı kayar, üzerinden kehribar tarama
  // çizgisi geçer; altında adım adım ilerleme ve geçen süre gösterilir.
  const BP_SCAN_STEPS = ["Görüntü hazırlanıyor", "Ölçüm satırları okunuyor", "Kayıtlı ölçümlerle karşılaştırılıyor"];

  function bpScanHtml(objUrl) {
    return `<div class="bp-scan" id="bp-scan">
        <div class="bp-scan-frame">
          ${objUrl ? `<img class="bp-scan-img" id="bp-scan-img" src="${esc(objUrl)}" alt="" />` : ""}
          <span class="bp-scan-beam" aria-hidden="true"></span>
        </div>
        <div class="bp-scan-progress" aria-hidden="true"><span></span></div>
        <ol class="bp-scan-steps" id="bp-scan-steps">
          ${BP_SCAN_STEPS.map((t, i) => `<li class="${i === 0 ? "is-active" : ""}" data-step="${i}"><span class="bp-scan-dot"></span>${esc(t)}</li>`).join("")}
        </ol>
        <div class="bp-scan-time mono" id="bp-scan-time" aria-live="polite">0 sn</div>
      </div>`;
  }

  function setBpScanStep(idx) {
    document.querySelectorAll("#bp-scan-steps li").forEach((li) => {
      const i = Number(li.getAttribute("data-step"));
      li.classList.toggle("is-done", i < idx);
      li.classList.toggle("is-active", i === idx);
    });
  }

  function setBpScanPart(i, total) {
    const li = document.querySelector('#bp-scan-steps li[data-step="1"]');
    if (!li) return;
    li.lastChild.textContent = total > 1 ? `${BP_SCAN_STEPS[1]} · parça ${i}/${total}` : BP_SCAN_STEPS[1];
    const beam = document.querySelector("#bp-scan .bp-scan-progress > span");
    if (beam) beam.style.width = `${Math.round(((i - 1) / total) * 100)}%`;
  }

  function startBpScanMotion() {
    const img = document.getElementById("bp-scan-img");
    const fit = () => {
      const frame = img?.parentElement;
      if (!img || !frame) return;
      const overflow = img.getBoundingClientRect().height - frame.getBoundingClientRect().height;
      if (overflow > 4) {
        img.style.setProperty("--bp-pan", `-${Math.round(overflow)}px`);
        img.style.setProperty("--bp-pan-dur", `${Math.min(14, Math.max(4, overflow / 140)).toFixed(1)}s`);
        img.classList.add("is-panning");
      }
    };
    if (img) img.complete ? fit() : img.addEventListener("load", fit, { once: true });
    const started = Date.now();
    const timeEl = () => document.getElementById("bp-scan-time");
    const timer = setInterval(() => {
      const el = timeEl();
      if (!el) return clearInterval(timer);
      const sec = Math.round((Date.now() - started) / 1000);
      el.textContent = sec >= 25 ? `${sec} sn · uzun listelerde biraz sürebilir` : `${sec} sn`;
    }, 1000);
    return () => clearInterval(timer);
  }

  function reviewBp(rows, uid, warning, existing) {
    const fields = [
      ["date", "Tarih", "date"], ["time", "Saat (TSİ)", "time"],
      ["systolic", "Büyük", "number", 60, 260], ["diastolic", "Küçük", "number", 30, 180],
      ["pulse_bpm", "Nabız", "number", 25, 240],
    ];
    const stamp = r => r.date && r.time ? Date.parse(r.date + "T" + r.time + ":00+03:00") : NaN;
    const describe = r => [r.date, r.time || "Saat bilinmiyor", r.systolic, r.diastolic, r.pulse_bpm ?? "—", r.origin_app || r.source || "Görsel"];
    rows.sort((a,b) => Number(isFinite(stamp(a))) - Number(isFinite(stamp(b))));
    openSheet(`${bpSheetHead("Tansiyon listesi", "Önce kontrol et")}
      <p class="ecg-sheet-note">${esc(warning)} Henüz kaydedilmedi. Eksik tarih ve saati tamamla. Yalnız seçtiklerin eklenir.</p>
      <form id="bp-review">
        <strong class="fm-card" data-counts></strong>
        <button type="button" class="btn" data-ecg-act="close">Vazgeç</button>
        <label>Göster <select><option>Tümü</option><option>Eksikler</option><option>Olası tekrarlar</option></select></label>
        ${rows.map((r,i) => `<fieldset><legend>${i+1} · ${esc(r.origin_app || "Görsel")}</legend>
        <small>Okunan · ${esc(describe(r).join(" · "))}</small>
        ${r._photoTime ? `<p class="ecg-sheet-note">${esc(window.VitalArcPhotoTime?.label?.(r._photoTime) || "Fotoğraf zamanından alındı")} · değiştirebilirsin</p>` : ""}
        <div class="bp-review-fields">${fields.map(([k,label,type,min,max]) =>
          `<label>${label}<input type="${type}" name="${k}" value="${esc(r[k] ?? "")}" ${min ? `min="${min}" max="${max}"` : ""} ${k === "pulse_bpm" ? "" : "required"}></label>`).join("")}</div>
        <div class="bp-compare"></div><label><input type="checkbox"><span>Bu ölçümü ekle</span></label>
        <div class="bp-decisions" hidden><button type="button" class="btn" data-choice="skip">Satırı atla</button><button type="button" class="btn" data-choice="time">Saati kontrol et</button><button type="button" class="btn" data-choice="wait">Beklet</button></div></fieldset>`).join("")}
        <p role="status"></p><button class="btn btn-primary" type="submit">Seçilenleri kaydet</button>
      </form>`);
    const form = document.getElementById("bp-review");
    form.noValidate = true;
    const boxes = [...form.querySelectorAll("fieldset")];
    const status = form.querySelector('[role="status"]');
    const submit = form.querySelector('[type="submit"]');
    const filter = form.querySelector("select");
    let selected;
    for (const box of boxes) {
      const button = document.createElement("button");
      button.className = "scan-summary";
      button.type = "button";
      button.onclick = () => { selected = box; refresh(); };
      box.querySelector("legend").append(button);
    }
    function refresh() {
      const drafts = boxes.map((box,i) => {
        const r = { ...rows[i] };
        for (const [key] of fields) {
          const el = box.elements.namedItem(key);
          r[key] = el.type === "number" ? (el.value ? el.valueAsNumber : null) : el.value;
        }
        return r;
      });
      const chosen = [];
      let missing = 0, uncertain = 0, skipped = 0;
      boxes.forEach((box,i) => {
        const r = drafts[i], ms = stamp(r);
        const bad = !Number.isFinite(ms) || ms > Date.now() || r.systolic <= r.diastolic ||
          [...box.querySelectorAll("input")].some(el => !el.validity.valid);
        const near = bad ? [] : existing.concat(drafts).filter(x => x !== r &&
          Math.abs((x.measured_at ? Date.parse(x.measured_at) : stamp(x)) - ms) < 120000);
        const cb = box.querySelector('[type="checkbox"]');
        const compare = box.querySelector(".bp-compare");
        compare.innerHTML = bad ? "Tarih, saat ve değerleri kontrol et." : near.map(x => {
          const local = x.measured_at && new Date(Date.parse(x.measured_at)+10800000).toISOString();
          const other = local ? {...x,date:local.slice(0,10),time:local.slice(11,16),origin_app:bpDevice(x)?.short||x.origin_app} : x;
          const values = describe(other);
          const current = describe(r);
          const panel = (title,parts) => {
            const value = (i,text=parts[i]) => `<span class="${current[i]!==values[i]?"different":""}">${esc(text)}</span>`;
            return `<section><b>${title}</b><small>${value(5,parts[5]==="manual"?"Elle":parts[5])}</small><strong>${value(2)}/${value(3)}</strong>mmHg
              <small>${value(0,fmtDateDmy(parts[0]))}</small><b>${value(1)}</b><small>Nabız · ${value(4)}${parts[4]==="—"?"":" /dk"}</small></section>`;
          };
          const head = `<div class="ufuk-dup-banner"><strong>Aynı zamana yakın iki kayıt</strong><p>İki ölçümü karşılaştırıp kaydetmek istediğini seç.</p></div>`;
          return `${head}<div class="bp-pair">${panel(local ? "Mevcut kayıt" : "Listede", values)}${panel("Taranan kayıt", current)}</div>`;
        }).join("");
        const same = near.some(x => x.measured_at ? Math.floor(Date.parse(x.measured_at)/60000) === ms/60000 : stamp(x) === ms && boxes[drafts.indexOf(x)].dataset.choice !== "skip");
        cb.disabled = bad || same || box.dataset.choice === "skip";
        if (cb.disabled) cb.checked = false;
        const skip = box.dataset.choice === "skip";
        const actions = box.querySelector(".bp-decisions");
        actions.hidden = !near.length && !skip && !bad;
        actions.firstElementChild.textContent = skip ? "Atlamayı geri al" : near.some(x=>x.measured_at) ? "Kayıtlı olanı koru" : "Satırı atla";
        cb.nextElementSibling.textContent = skip ? "Atlandı" : same ? "Aynı dakika · Saati doğrula" : near.length ? "İki ayrı ölçüm olduğunu doğruluyorum" : "Bu ölçümü ekle";
        if (skip) skipped++;
        else if (bad) missing++;
        else if (near.length && !cb.checked) uncertain++;
        const signature = JSON.stringify([r,near]);
        if (box.dataset.signature !== signature) cb.checked = false;
        box.dataset.signature = signature;
        box.dataset.missing = String(bad);
        const tag = box.dataset.choice === "skip" ? "Atlandı" : bad ? "Eksik" : cb.checked ? "Seçildi" : near.length ? "Kontrol et" : "Hazır";
        box.querySelector(".scan-summary").textContent = tag+" · "+describe(r).join(" · ");
        if (!box.contains(document.activeElement))
          box.hidden = filter.selectedIndex === 1 ? !bad : filter.selectedIndex === 2 && !near.length;
        if (!cb.disabled && cb.checked) chosen.push({user_id:uid, measured_at:new Date(ms).toISOString(), source:"screenshot_ai",
          systolic:r.systolic, diastolic:r.diastolic, pulse_bpm:r.pulse_bpm, origin_app:r.origin_app, measurement_location:r.measurement_location});
      });
      if (!selected || selected.hidden) selected = boxes.find(b => !b.hidden && b.dataset.missing === "true") || boxes.find(b => !b.hidden);
      boxes.forEach(b => b.querySelector(".scan-summary").setAttribute("aria-expanded",String(selected === b)));
      form.querySelector("[data-counts]").textContent = (rows.length-missing-uncertain-skipped)+" hazır · "+missing+" eksik · "+uncertain+" bekliyor · "+skipped+" atlandı";
      submit.disabled = !chosen.length;
      status.textContent = chosen.length + " / " + rows.length + " seçildi";
      return chosen;
    }
    refresh();
    form.addEventListener("change", refresh);
    form.addEventListener("click", ev => {
      const choice = ev.target.closest("[data-choice]")?.dataset.choice;
      if (!choice) return;
      const box = ev.target.closest("fieldset");
      box.dataset.choice = choice === "skip" && box.dataset.choice !== "skip" ? "skip" : "";
      box.querySelector('[type="checkbox"]').checked = false;
      if (choice === "time") box.elements.namedItem("time").focus();
      refresh();
    });
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      if (submit.disabled || deps.getAuth()?.userId !== uid) return;
      const chosen = refresh();
      if (!chosen.length) return;
      submit.disabled = true;
      form.inert = true;
      try {
        const {error} = await deps.sb.from("blood_pressure_logs").insert(chosen);
        if (error) throw error;
      } catch (e) {
        form.inert = false;
        submit.disabled = false;
        status.textContent = e.code === "23505" ? "Aynı kayıt var. Tekrarları kontrol et." : "Kayıt doğrulanamadı. Geçmişi kontrol et.";
        return;
      }
      if (deps.getAuth()?.userId !== uid) return;
      if (form.closest(".open")) openSheet(`${bpSheetHead("Tansiyon listesi", chosen.length + " ölçüm kaydedildi")}<button class="btn" data-ecg-act="bp-show">Tansiyonu gör</button>`);
      await reload();
    });
  }

  async function uploadBpScreenshot(file) {
    if (!file || _uploadingBpShot) return;
    if (window.VitalArcPlan && !window.VitalArcPlan.can("bp_ocr_ai")) {
      closeSheet();
      window.VitalArcPlan.openUpgradeModal("bp_ocr_ai");
      return;
    }
    const bpError = (msg) =>
      openSheet(`${bpSheetHead("Tansiyon listesi", "Okunamadı")}
        <div class="ecg-error">${esc(msg)}</div>
        <div class="ecg-sheet-note">Ölçüm satırlarının (tarih, büyük/küçük, nabız) net göründüğü ekranı paylaş. Örnek: Samsung Health Monitor → Tansiyon → Tüm değerleri görüntüle.</div>
        <div class="ecg-sheet-actions">
          <button type="button" class="btn btn-sm" data-ecg-act="close">Kapat</button>
          <button type="button" class="btn btn-sm btn-primary" data-ecg-act="bp-retry">Başka görüntü seç</button>
        </div>`);
    if (!/^image\//i.test(file.type || "image/jpeg")) return bpError("Yalnızca ekran görüntüsü (PNG/JPG) okunabilir.");
    if (file.size > 8 * 1024 * 1024) return bpError("Görsel en fazla 8 MB olabilir.");
    if (typeof deps.apiCall !== "function") return bpError("Bağlantı hazır değil. Uygulamayı yeniden açıp tekrar dene.");

    const uid = deps.getAuth()?.userId;
    if (!uid) return;
    _uploadingBpShot = true;
    let objUrl = "";
    try {
      objUrl = URL.createObjectURL(file);
    } catch (_) {}
    openSheet(`${bpSheetHead("Tansiyon listesi", "Ölçümler okunuyor")}
      ${bpScanHtml(objUrl)}
      <div class="ecg-sheet-note">Yapay zekâ listedeki her ölçümün tarihini, büyük/küçük tansiyonunu ve nabzını çıkarıyor. Kayıttan önce olası tekrarları karşılaştırabilirsin.</div>`);
    const stopScan = startBpScanMotion();
    try {
      const photoTime = await window.VitalArcPhotoTime?.extract?.(file).catch(() => null);
      const parts = await sliceBpImage(file, objUrl);
      if (!parts.length) throw new Error("Görsel hazırlanamadı. Başka bir ekran görüntüsü dene.");
      setBpScanStep(1);
      const merged = [];
      let appHint = "";
      let failedParts = 0;
      let firstErr = null;
      let truncated = false;
      for (let i = 0; i < parts.length; i++) {
        setBpScanPart(i + 1, parts.length);
        const r = await readBpPart(parts[i], i, parts.length, appHint);
        if (r.upgrade) {
          closeSheet();
          window.VitalArcPlan?.openUpgradeModal?.("bp_ocr_ai");
          return;
        }
        if (r.error) {
          failedParts++;
          firstErr = firstErr || r.error;
          if (/limit/i.test(String(r.error?.message || ""))) break;
          continue;
        }
        if (!appHint && /^[a-z0-9]{2,24}$/.test(String(r.json.app || "")) && r.json.app !== "other") appHint = r.json.app;
        truncated ||= r.json.truncated;
        merged.push(...(r.json.readings || []));
      }
      setBpScanStep(2);
      if (!merged.length) throw firstErr || new Error("Görüntüde ölçüm bulunamadı.");
      if (photoTime && merged.length === 1 && (!merged[0].date || !merged[0].time)) {
        merged[0] = {
          ...merged[0],
          date: merged[0].date || photoTime.date,
          time: merged[0].time || photoTime.time,
          _photoTime: photoTime,
        };
      }
      if (deps.getAuth()?.userId !== uid || !document.getElementById("bp-scan")?.closest(".open")) return;
      const existing = await readHealthRows("blood_pressure_logs", uid, "measured_at");
      if (deps.getAuth()?.userId !== uid || !document.getElementById("bp-scan")?.closest(".open")) return;
      reviewBp(merged, uid, failedParts || truncated ? "Liste eksik. Okunamayan bölümleri ayrıca kontrol et." : "", existing);
    } catch (err) {
      const raw = String(err?.message || err || "");
      bpError(
        /failed to fetch|network|load failed/i.test(raw)
          ? "Bağlantı koptu ya da yanıt çok uzun sürdü. Biraz sonra tekrar dene."
          : /HTTP 5(46|04)/.test(raw)
          ? "Sunucu bu görüntüyü zamanında okuyamadı. Listeyi iki parça halinde (daha kısa ekran görüntüleriyle) dene."
          : raw
      );
    } finally {
      stopScan();
      if (objUrl) setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
      _uploadingBpShot = false;
    }
  }

  // Paylaş menüsünden gelen PDF'in türünü sorar (önceden hepsi tahlil okuyucuya gidiyordu).
  function chooseSharedPdf(file, labHandler) {
    _pendingSharedFile = file;
    _pendingLabHandler = labHandler;
    const sizeKb = file?.size ? `${Math.round(file.size / 1024)} KB` : "";
    openSheet(`
      <div class="ecg-sheet-head">
        <div>
          <div class="ecg-sheet-kicker mono">Paylaşılan PDF${sizeKb ? ` · ${esc(sizeKb)}` : ""}</div>
          <div class="ecg-sheet-title">Bu belge ne?</div>
        </div>
      </div>
      <div class="ecg-choice-list">
        <button type="button" class="ecg-choice" data-ecg-act="share-ecg">
          <span class="ecg-choice-title">EKG kaydı</span>
          <span class="ecg-choice-sub">Samsung Health Monitor, Apple Watch veya 1 kanallı EKG çıktısı</span>
        </button>
        <button type="button" class="ecg-choice" data-ecg-act="share-lab">
          <span class="ecg-choice-title">Kan tahlili</span>
          <span class="ecg-choice-sub">E-Nabız veya laboratuvar sonuç raporu</span>
        </button>
        <button type="button" class="ecg-choice" data-ecg-act="share-med">
          <span class="ecg-choice-title">İlaç raporu veya reçete</span>
          <span class="ecg-choice-sub">SGK ilaç kullanım raporu, e-Reçete; ilaçlar takibe eklenir</span>
        </button>
      </div>
      <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-ecg-act="close">Vazgeç</button></div>`);
  }

  function renderEcgLoading(file) {
    const sizeKb = file?.size ? ` · ${Math.round(file.size / 1024)} KB` : "";
    openSheet(`
      <div class="ecg-sheet-head">
        <div>
          <div class="ecg-sheet-kicker mono">EKG belgesi${esc(sizeKb)}</div>
          <div class="ecg-sheet-title">EKG okunuyor</div>
        </div>
      </div>
      <div class="ecg-loading"><span class="ecg-pulse-line" aria-hidden="true"></span></div>
      <div class="ecg-sheet-note">Yapay zekâ ritim sonucunu, ortalama nabzı ve kayıt saatini çıkarıyor. Bu genellikle 10–40 saniye sürer.</div>`);
  }

  function renderEcgError(msg) {
    openSheet(`
      <div class="ecg-sheet-head">
        <div>
          <div class="ecg-sheet-kicker mono">EKG belgesi</div>
          <div class="ecg-sheet-title">EKG okunamadı</div>
        </div>
      </div>
      <div class="ecg-error">${esc(msg)}</div>
      <div class="ecg-sheet-note">Yapay zekâ servisi yoğun olabilir; birkaç dakika sonra tekrar deneyebilir ya da sonucu elle girebilirsin.</div>
      <div class="ecg-sheet-actions">
        <button type="button" class="btn btn-sm" data-ecg-act="close">Kapat</button>
        <button type="button" class="btn btn-sm" data-ecg-act="manual">Elle ekle</button>
        <button type="button" class="btn btn-sm btn-primary" data-ecg-act="retry">Tekrar dene</button>
      </div>`);
  }

  function hrContextHtml(hr) {
    if (hr == null || !Number.isFinite(Number(hr))) return "";
    const v = Number(hr);
    const lo = 40;
    const hi = 140;
    const pos = Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
    const bandL = ((60 - lo) / (hi - lo)) * 100;
    const bandW = ((100 - 60) / (hi - lo)) * 100;
    const where = v < 60 ? "dinlenik aralığın altında" : v > 100 ? "dinlenik aralığın üstünde" : "dinlenik aralıkta (60–100)";
    return `
      <div class="ecg-hr-scale" aria-hidden="true">
        <span class="ecg-hr-band" style="left:${bandL.toFixed(1)}%;width:${bandW.toFixed(1)}%"></span>
        <span class="ecg-hr-mark" style="left:${pos.toFixed(1)}%"></span>
      </div>
      <div class="ecg-hr-scale-lbls mono"><span>40</span><span>60</span><span>100</span><span>140</span></div>
      <div class="ecg-stat-sub">${esc(where)}</div>`;
  }

  function comparisonHtml(rec) {
    const recMs = Date.parse(rec.recorded_at);
    const prev = _ecgRecs.find((r) => r.id !== rec.id && Date.parse(r.recorded_at) < recMs) || null;
    const parts = [];
    if (prev) {
      const pInfo = ecgInfo(prev.classification);
      let delta = "";
      if (prev.avg_hr != null && rec.avg_hr != null) {
        const d = Number(rec.avg_hr) - Number(prev.avg_hr);
        delta = ` · nabız ${d > 0 ? "+" : ""}${d} bpm`;
      }
      parts.push(`<div class="ecg-cmp-item"><span>Önceki kayıt (${esc(fmtDateShort(prev.recorded_at))})</span><strong>${esc(pInfo.label)}${esc(delta)}</strong></div>`);
    }
    const recent = _ecgRecs.slice(0, 10);
    if (recent.length >= 2) {
      const sinus = recent.filter((r) => String(r.classification) === "sinus_rhythm").length;
      parts.push(`<div class="ecg-cmp-item"><span>Son ${recent.length} kayıt</span><strong>${sinus} tanesi düzenli ritim</strong></div>`);
    }
    if (!parts.length) {
      return `<div class="ecg-sheet-note">Bu ilk EKG kaydın. Sonraki ölçümler burada bununla karşılaştırılacak.</div>`;
    }
    return `<div class="ecg-cmp">${parts.join("")}</div>`;
  }

  function intervalsHtml(rec) {
    const rows = Object.entries(ECG_INTERVAL_REF)
      .filter(([k]) => rec[k] != null)
      .map(([k, ref]) => {
        const v = Number(rec[k]);
        const out = v < ref.lo || v > ref.hi;
        return `<div class="ecg-int-row${out ? " is-out" : ""}"><span>${esc(ref.label)}</span><strong class="mono">${esc(v)} ms</strong><em>${esc(out ? "tipik aralık dışında · hekimle paylaş" : ref.ref)}</em></div>`;
      });
    if (!rows.length) return "";
    return `<div class="ecg-section"><div class="ecg-section-title">Aralıklar</div>${rows.join("")}</div>`;
  }

  // v178 — Kişisel YZ yorumu: kayıt başına bir kez sunucuda üretilir (ecgComment) ve ai_comment'te saklanır.
  const _aiInFlight = new Set();

  function canAiComment() {
    return !window.VitalArcPlan || window.VitalArcPlan.can("ecg_ocr_ai");
  }

  function aiCommentInner(rec, state) {
    if (rec.ai_comment) return `<p>${esc(rec.ai_comment)}</p>`;
    if (!rec.id) return "";
    if (!canAiComment()) {
      return `<p class="ecg-ai-muted">Bu EKG'yi uyku, nabız ve antrenman verilerinle birlikte yorumlayan kişisel YZ yorumu Pro planda.</p>
        <button type="button" class="btn btn-sm" data-ecg-act="upgrade">Pro'yu incele</button>`;
    }
    if (state === "error") {
      return `<p class="ecg-ai-muted">Yorum şu an hazırlanamadı.</p>
        <button type="button" class="btn btn-sm" data-ecg-act="ai-retry" data-ecg-id="${esc(rec.id)}">Tekrar dene</button>`;
    }
    return `<p class="ecg-ai-muted ecg-ai-loading">Nabız, uyku ve antrenman verilerinle karşılaştırılıyor…</p>`;
  }

  function aiCommentBoxHtml(rec) {
    if (!rec.ai_comment && !rec.id) return "";
    return `<div class="ecg-ai-box" data-ecg-ai="${esc(rec.id || "")}">
      <div class="ecg-section-title">YZ yorumu</div>
      <div class="ecg-ai-body">${aiCommentInner(rec)}</div>
    </div>`;
  }

  function paintAiBox(rec, state) {
    const box = _sheetEl?.querySelector(`[data-ecg-ai="${CSS.escape(String(rec.id))}"] .ecg-ai-body`);
    if (box) box.innerHTML = aiCommentInner(rec, state);
  }

  async function requestAiComment(rec) {
    if (!rec?.id || _aiInFlight.has(rec.id) || typeof deps.apiCall !== "function") return;
    _aiInFlight.add(rec.id);
    paintAiBox(rec);
    try {
      const res = await deps.apiCall({ action: "ecgComment", ecg_id: rec.id });
      const json = await res.json().catch(() => null);
      if (json?.code === "UPGRADE_REQUIRED") {
        paintAiBox({ ...rec, id: rec.id }, "error");
        return;
      }
      if (!res.ok || !json?.ok || !json.comment) throw new Error(json?.error || `HTTP ${res.status}`);
      rec.ai_comment = json.comment;
      const stored = _ecgRecs.find((r) => String(r.id) === String(rec.id));
      if (stored) stored.ai_comment = json.comment;
      paintAiBox(rec);
    } catch (_) {
      paintAiBox(rec, "error");
    } finally {
      _aiInFlight.delete(rec.id);
    }
  }

  // v179 — EKG izi: kaynak PDF/görsel özel `ecg-files` kovasından indirilir; PDF sayfaları pdf.js
  // (vendor/pdfjs, yalnız gerektiğinde yüklenir) ile tuvale çizilir. Dokununca tam ekran, kaydırılabilir görünüm.
  const _traceCache = new Map();
  let _pdfjsPromise = null;

  function loadPdfJs() {
    if (!_pdfjsPromise) {
      const base = document.baseURI;
      _pdfjsPromise = import(new URL("vendor/pdfjs/pdf.min.mjs", base).href).then((mod) => {
        mod.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.mjs", base).href;
        return mod;
      });
      _pdfjsPromise.catch(() => {
        _pdfjsPromise = null;
      });
    }
    return _pdfjsPromise;
  }

  function traceHtml(rec) {
    if (rec.source_path) {
      return `<div class="ecg-section">
        <div class="ecg-section-title">EKG izi</div>
        <div class="ecg-trace" data-ecg-trace="${esc(rec.id)}" data-ecg-act="trace-full" role="button" tabindex="0" aria-label="EKG izini büyüt">
          <p class="ecg-ai-muted ecg-ai-loading">EKG izi yükleniyor…</p>
        </div>
        <div class="ecg-trace-hint">Büyütmek için dokun</div>
      </div>`;
    }
    if (rec.source === "pdf_ai") {
      return `<div class="ecg-section">
        <div class="ecg-section-title">EKG izi</div>
        <p class="ecg-ai-muted">Bu kaydın dosyası saklanmamış. Samsung'da aynı EKG için <strong>PDF paylaş → VitalArc → EKG kaydı</strong> yaparsan iz bu kayda eklenir (yeni kayıt açılmaz).</p>
      </div>`;
    }
    return "";
  }

  async function getTraceSource(rec) {
    if (_traceCache.has(rec.id)) return _traceCache.get(rec.id);
    const session = deps.getAuth();
    const { data, error } = await deps.sb.storage.from("ecg-files").download(rec.source_path);
    if (session !== deps.getAuth()) throw Error("Oturum değişti.");
    if (error || !data) throw new Error(error?.message || "indirilemedi");
    const src = { blob: data, mime: rec.source_mime || data.type || "" };
    _traceCache.set(rec.id, src);
    return src;
  }

  // PDF sayfasının üst/alt boş (beyaz) bantlarını kırpar; EKG şeritleri ekranda daha büyük kalır.
  function cropBlankRows(canvas, dpr) {
    try {
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const { width: w, height: h } = canvas;
      const data = ctx.getImageData(0, 0, w, h).data;
      const step = Math.max(1, Math.floor(w / 300));
      const rowHasInk = (y) => {
        for (let x = 0; x < w; x += step) {
          const i = (y * w + x) * 4;
          if (data[i + 3] > 0 && (data[i] < 235 || data[i + 1] < 235 || data[i + 2] < 235)) return true;
        }
        return false;
      };
      let top = 0;
      while (top < h && !rowHasInk(top)) top++;
      let bottom = h - 1;
      while (bottom > top && !rowHasInk(bottom)) bottom--;
      if (top >= bottom) return;
      const pad = Math.round(10 * dpr);
      top = Math.max(0, top - pad);
      bottom = Math.min(h - 1, bottom + pad);
      const newH = bottom - top + 1;
      if (newH > h * 0.92) return;
      const img = ctx.getImageData(0, top, w, newH);
      canvas.height = newH;
      ctx.putImageData(img, 0, 0);
      canvas.style.height = `${Math.round(newH / dpr)}px`;
    } catch (_) {
      /* kırpma isteğe bağlı */
    }
  }

  async function renderTraceInto(host, src, cssWidth) {
    host.innerHTML = "";
    if (!/pdf/i.test(src.mime)) {
      const img = document.createElement("img");
      img.alt = "EKG izi";
      img.className = "ecg-trace-img";
      img.onload = img.onerror = () => URL.revokeObjectURL(img.src);
      img.src = URL.createObjectURL(src.blob);
      img.style.width = `${cssWidth}px`;
      host.appendChild(img);
      return;
    }
    const pdfjs = await loadPdfJs();
    const buf = new Uint8Array(await src.blob.arrayBuffer());
    const doc = await pdfjs.getDocument({ data: buf }).promise;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pages = Math.min(doc.numPages, 3);
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const scale = (cssWidth / base.width) * dpr;
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.className = "ecg-trace-page";
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${Math.round(vp.height / dpr)}px`;
      host.appendChild(canvas);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
      cropBlankRows(canvas, dpr);
    }
    doc.destroy?.();
  }

  async function loadTrace(rec) {
    const host = _sheetEl?.querySelector(`[data-ecg-trace="${CSS.escape(String(rec.id))}"]`);
    if (!host) return;
    try {
      const src = await getTraceSource(rec);
      await renderTraceInto(host, src, Math.max(240, host.clientWidth || 320));
    } catch (_) {
      host.innerHTML = `<p class="ecg-ai-muted">EKG izi şu an gösterilemedi.</p>`;
    }
  }

  async function openTraceFull(id) {
    const rec = _ecgRecs.find((r) => String(r.id) === String(id));
    if (!rec?.source_path) return;
    let viewer = document.getElementById("ecg-trace-viewer");
    if (!viewer) {
      viewer = document.createElement("div");
      viewer.id = "ecg-trace-viewer";
      viewer.className = "ecg-trace-viewer";
      viewer.setAttribute("role", "dialog");
      viewer.setAttribute("aria-label", "EKG izi");
      viewer.innerHTML = `<button type="button" class="btn btn-sm ecg-trace-close" data-ecg-trace-close>Kapat</button><div class="ecg-trace-scroll"></div>`;
      viewer.addEventListener("click", (ev) => {
        if (ev.target.closest("[data-ecg-trace-close]")) viewer.classList.remove("open");
      });
      document.body.appendChild(viewer);
    }
    const scroller = viewer.querySelector(".ecg-trace-scroll");
    scroller.innerHTML = `<p class="ecg-ai-muted ecg-ai-loading" style="padding:16px">Büyütülüyor…</p>`;
    viewer.classList.add("open");
    try {
      const src = await getTraceSource(rec);
      await renderTraceInto(scroller, src, Math.round(Math.max(window.innerWidth, 360) * 2.2));
    } catch (_) {
      scroller.innerHTML = `<p class="ecg-ai-muted" style="padding:16px">EKG izi şu an gösterilemedi.</p>`;
    }
  }

  function openEcgResult(rec, opts) {
    if (!rec) return;
    _currentEcgRec = rec;
    const cls = String(rec.classification || "inconclusive").toLowerCase();
    const info = ecgInfo(cls);
    const guide = ECG_GUIDE[cls] || ECG_GUIDE.inconclusive;
    const color = ECG_TONE_COLOR[guide.tone] || ECG_TONE_COLOR.muted;
    const dur = rec.duration_s != null ? `${rec.duration_s} sn kayıt` : null;
    const device = rec.device || (rec.source === "health_connect" ? "Galaxy Watch" : null);
    const metaBits = [fmtDateTimeTr(rec.recorded_at), dur, device, sourceLabel(rec.source)].filter(Boolean);
    const recMs = Date.parse(rec.recorded_at);
    const editTimeVal = Number.isFinite(recMs) ? new Date(recMs + 3 * 3600000).toISOString().slice(0, 16) : "";
    const photoHint = opts?.photoTime
      ? `<span class="ecg-sheet-note">${esc(window.VitalArcPhotoTime?.label?.(opts.photoTime) || "Fotoğraf zamanından alındı")} · değiştirebilirsin</span>`
      : "";
    const timeEditor = rec.id
      ? `<div class="ecg-time-edit" style="display:grid;gap:6px;margin-top:6px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            ${photoHint || "<span></span>"}
            <button type="button" class="btn btn-sm" data-ecg-act="edit-time">Tarihi düzelt</button>
          </div>
          <form id="ecg-time-form" hidden style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <input type="datetime-local" id="ecg-edit-time" value="${esc(editTimeVal)}" required style="flex:1 1 180px;min-height:40px;" />
            <button type="submit" class="btn btn-sm btn-primary">Kaydet</button>
          </form>
        </div>`
      : "";
    const kicker = opts?.fresh ? (opts?.duplicate ? "Bu EKG daha önce yüklenmiş" : "EKG okundu ve kaydedildi") : "EKG kaydı";
    openSheet(`
      <div class="ecg-result" style="--ecg-tone:${color}">
        <div class="ecg-sheet-kicker mono">${esc(kicker)}</div>
        <div class="ecg-result-hero">
          <span class="ecg-result-dot" aria-hidden="true"></span>
          <div>
            <div class="ecg-result-title">${esc(info.label)}</div>
            ${info.medical ? `<div class="ecg-result-medical">Tıbbi adı: ${esc(info.medical)}</div>` : ""}
            <div class="ecg-result-headline">${esc(guide.headline)}</div>
          </div>
        </div>
        <div class="ecg-stats">
          <div class="ecg-stat">
            <div class="ecg-stat-lbl">Ortalama nabız</div>
            <div class="ecg-stat-val mono">${rec.avg_hr != null ? `${esc(rec.avg_hr)} <span>bpm</span>` : "--"}</div>
            ${hrContextHtml(rec.avg_hr)}
          </div>
          <div class="ecg-stat">
            <div class="ecg-stat-lbl">Belirtiler</div>
            <div class="ecg-stat-txt">${esc(rec.symptoms || "Belirti girilmemiş")}</div>
          </div>
        </div>
        <div class="ecg-meta mono">${metaBits.map((b) => `<span>${esc(b)}</span>`).join("")}</div>
        ${timeEditor}
        ${traceHtml(rec)}
        <div class="ecg-section">
          <div class="ecg-section-title">Bu sonuç ne anlama geliyor?</div>
          <p>${esc(guide.explain)}</p>
          ${rec.ai_summary ? `<p class="ecg-ai">${esc(rec.ai_summary)}</p>` : ""}
        </div>
        ${intervalsHtml(rec)}
        <div class="ecg-section">
          <div class="ecg-section-title">Kişisel geçmişin</div>
          ${comparisonHtml(rec)}
        </div>
        ${aiCommentBoxHtml(rec)}
        <div class="ecg-todo">
          <div class="ecg-section-title">Ne yapmalısın?</div>
          <p>${esc(guide.todo)}</p>
        </div>
        <div class="ecg-disclaimer">Bu ekran tıbbi tanı koymaz; saat EKG'si tek kanallıdır ve kalp krizini algılayamaz. İlaç veya dozunu bu sonuca göre değiştirme.</div>
        <div class="ecg-sheet-actions">
          <button type="button" class="btn btn-sm" data-ecg-act="close">Kapat</button>
          <button type="button" class="btn btn-sm btn-primary" data-ecg-act="chart">Geçmişi gör</button>
        </div>
      </div>`);
    if (rec.id && !rec.ai_comment && canAiComment()) requestAiComment(rec);
    if (rec.source_path) loadTrace(rec);
  }

  function openEcgById(id) {
    const rec = _ecgRecs.find((r) => String(r.id) === String(id));
    if (rec) openEcgResult(rec);
  }

  async function uploadEcgBlob(file) {
    if (!file || _uploadingEcg) return;
    if (window.VitalArcPlan && !window.VitalArcPlan.can("ecg_ocr_ai")) {
      closeSheet();
      window.VitalArcPlan.openUpgradeModal("ecg_ocr_ai");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      renderEcgError("EKG dosyası en fazla 8 MB olabilir.");
      return;
    }
    if (typeof deps.apiCall !== "function") {
      renderEcgError("Bağlantı hazır değil. Uygulamayı yeniden açıp tekrar dene.");
      return;
    }

    const btn = document.getElementById("btn-ecg-upload");
    _uploadingEcg = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "AI Okuyor...";
    }
    renderEcgLoading(file);

    try {
      const isImg = /^image\//i.test(file.type || "") || /\.(jpe?g|png|webp|heic)$/i.test(file.name || "");
      const photoTime = isImg ? await window.VitalArcPhotoTime?.extract?.(file).catch(() => null) : null;
      const dataUrl = await readFileAsBase64(file);
      const b64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      const mime = file.type || "application/pdf";
      const res = await deps.apiCall({
        action: "parseEcgDocument",
        file_base64: b64,
        mime_type: mime === "image/jpg" ? "image/jpeg" : mime,
        auto_save: true,
      });
      const json = await res.json().catch(() => null);
      if (json?.code === "UPGRADE_REQUIRED") {
        closeSheet();
        window.VitalArcPlan?.openUpgradeModal?.("ecg_ocr_ai");
        return;
      }
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `Sunucu yanıtı: HTTP ${res.status}`);
      }
      let usedPhotoTime = null;
      const rawRec = json?.record || json?.parsed;
      const auth = deps.getAuth?.();
      if (!json?.duplicate && rawRec?.id && photoTime?.iso && deps.sb && auth?.userId) {
        const recMs = Date.parse(rawRec.recorded_at);
        const ptMs = Date.parse(photoTime.iso);
        if (Number.isFinite(recMs) && Math.abs(Date.now() - recMs) < 90000 && Math.abs(recMs - ptMs) > 120000) {
          const { error: uErr } = await deps.sb.from("ecg_records").update({ recorded_at: photoTime.iso }).eq("id", rawRec.id).eq("user_id", auth.userId);
          if (!uErr) usedPhotoTime = photoTime;
        }
      }
      await reload();
      const rec = rawRec;
      const fresh = _ecgRecs.find((r) => rec?.id && String(r.id) === String(rec.id)) || rec;
      openEcgResult(fresh, { fresh: true, duplicate: Boolean(json?.duplicate), photoTime: usedPhotoTime });
    } catch (err) {
      const raw = String(err?.message || err || "");
      const msg = /failed to fetch|network|load failed/i.test(raw)
        ? "Bağlantı koptu ya da yanıt çok uzun sürdü."
        : raw;
      renderEcgError(msg);
    } finally {
      _uploadingEcg = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "PDF / Görsel Yükle";
      }
    }
  }

  async function uploadEcgFile(input) {
    const file = input?.files?.[0];
    if (input) input.value = "";
    if (file) await uploadEcgBlob(file);
  }

  async function deleteBp(id) {
    const auth = deps.getAuth?.();
    if (!deps.sb || !auth?.userId || !id) return;
    if (!(await VitalArcConfirm({ title: "Ölçüm silinsin mi?", body: "Bu tansiyon ölçümü VitalArc’tan silinir. Bu işlem geri alınamaz.", action: "Sil", danger: true }))) return;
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
    if (!(await VitalArcConfirm({ title: "EKG kaydı silinsin mi?", body: "Bu EKG kaydı VitalArc’tan silinir. Bu işlem geri alınamaz.", action: "Sil", danger: true }))) return;
    const rec = _ecgRecs.find((r) => String(r.id) === String(id));
    const { error } = await deps.sb.from("ecg_records").delete().eq("id", id).eq("user_id", auth.userId);
    if (error) {
      toast(`Silinemedi: ${error.message}`);
      return;
    }
    if (rec?.source_path) {
      deps.sb.storage.from("ecg-files").remove([rec.source_path]).catch(() => {});
      _traceCache.delete(rec.id);
    }
    toast("✓ EKG kaydı silindi.");
    await reload();
  }

  async function reload() {
    const auth = deps.getAuth?.();
    if (!deps.sb || !auth?.userId) return;
    loadDeviceCatalog();
    const [bpRes, ecgRes] = await Promise.all([
      deps.sb.from("blood_pressure_logs").select("*").eq("user_id", auth.userId).order("measured_at", { ascending: false }).limit(300),
      deps.sb.from("ecg_records").select("*").eq("user_id", auth.userId).order("recorded_at", { ascending: false }).limit(40),
    ]);
    if (auth !== deps.getAuth?.()) return;
    state.bpLoadError = !!bpRes.error || !Array.isArray(bpRes.data);
    state.ecgLoadError = !!ecgRes.error || !Array.isArray(ecgRes.data);
    _bpLogs = bpRes.data || [];
    _ecgRecs = ecgRes.data || [];
    renderSlides();
    try {
      window.VitalArcWidgets?.refresh?.();
    } catch (_) {}
    if (typeof deps.onChanged === "function") deps.onChanged(true);
  }

  function setData(bpLogs, ecgRecs) {
    _bpLogs = Array.isArray(bpLogs) ? bpLogs : [];
    _ecgRecs = Array.isArray(ecgRecs) ? ecgRecs : [];
    renderSlides();
    try {
      window.VitalArcWidgets?.refresh?.();
    } catch (_) {}
  }

  function init(nextDeps) {
    if (nextDeps && typeof nextDeps === "object") {
      deps = { ...deps, ...nextDeps };
    }
    if (deps.sb) loadDeviceCatalog();
  }

  function clearSession() {
    returnScroll = null;
    detail.close();
    for (const form of detail.querySelectorAll(".cardio-form")) {
      form.reset();
      form.classList.add("hidden");
    }
    closeSheet();
    _sheetEl?.querySelector("#ecg-sheet-card")?.replaceChildren();
    document.getElementById("ecg-trace-viewer")?.remove();
    _traceCache.clear();
    _bpLogs = [];
    _ecgRecs = [];
  }

  window.VitalArcCardio = {
    init, clearSession, openDetail,
    setData,
    reload,
    renderSlides, renderBpSlide,
    resizeCharts,
    setBpRange,
    bpInsights,
    bpSince,
    bpCrossFindings,
    getLatestSummary,
    getActiveAlerts,
    toggleBpForm,
    toggleBpPair,
    openBpAdvice,
    toggleEcgForm,
    saveBpForm,
    saveEcgForm,
    uploadEcgFile,
    uploadEcgBlob,
    openEcgPicker,
    openEcgResult,
    openEcgById,
    chooseSharedPdf,
    chooseSharedImage,
    openBpScreenshotPicker,
    uploadBpScreenshotFile,
    uploadBpScreenshot,
    deleteBp,
    deleteEcg,
    // v188 — Doktor raporu modülü (bp-doctor-report.js) için
    getBpLogs: () => _bpLogs,
    getEcgHistory: () => _ecgRecs.map(r => ({id:r.id, date:r.recorded_at, label:ecgInfo(r.classification).label, cls:ecgInfo(r.classification).cls, hr:r.avg_hr})),
    // v224 — Tansiyon ekranı (bp-screen.js) için çapraz ilişki verisi
    getBpCross: () => _bpCross,
    loadBpCross,
    getAuth: () => deps.getAuth?.(),
    getSb: () => deps.sb,
    toast,
    openSheet,
    closeSheet,
    istParts,
    bpDevice,
    classifyBp,
    matchDevice,
    getDeviceCatalog: () => _devCatalog,
  };

  // v177 — EKG kaydına dokununca sonuç ekranı açılır (silme düğmesi hariç).
  document.addEventListener("click", (ev) => {
    const host = ev.target.closest("[data-ecg-open]");
    if (!host || ev.target.closest(".cardio-del-btn")) return;
    const id = host.getAttribute("data-ecg-open");
    if (id) openEcgById(id);
  });
  document.addEventListener("keydown", (ev) => {
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches?.("[data-ecg-open]")) {
      ev.preventDefault();
      ev.target.click();
      return;
    }
    const viewer = document.getElementById("ecg-trace-viewer");
    if (ev.key === "Escape" && viewer?.classList.contains("open")) viewer.classList.remove("open");
    else if (ev.key === "Escape" && _sheetEl?.classList.contains("open")) {
      ev.preventDefault();
      closeSheet();
    }
  });
})();
