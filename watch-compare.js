// v217 — Saat karşılaştırma (çoklu saat Faz B). İki saat birlikte takılınca her saatin kendi günlük değerleri
// (`device_daily_metrics`, APK v1.0.44+ `by_source`) yan yana karşılaştırılır: ölçümler arasındaki tutarlı fark
// ("Fitbit 15 günün 15'inde daha fazla adım sayıyor, ort. +%35") ve bir saatin hiç göndermediği türler için teşhis.
// Hangi saatin "doğru" olduğu söylenmez (gerçek değer bilinmez); yalnız farkın yönü ve tutarlılığı gösterilir.
// Giriş: ana ekran Biyometri kartındaki kaynak satırında "Karşılaştır ›" (`data-wc-open`). Tamamen istemcide.
(function () {
  "use strict";

  const WINDOW_DAYS = 30;
  const MIN_PAIRS = 3;
  const IST_MS = 3 * 3600000;
  const istDay = (ms) => new Date(ms + IST_MS).toISOString().slice(0, 10);
  const shiftDay = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const num = (v) => {
    const n = Number(v);
    return v == null || v === "" || !Number.isFinite(n) ? null : n;
  };
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  const fmtInt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  function fmtDur(sec) {
    const m = Math.round(Math.abs(sec) / 60);
    const h = Math.floor(m / 60);
    return h ? `${h} sa${m % 60 ? ` ${m % 60} dk` : ""}` : `${m} dk`;
  }

  // Yalnız saat kaynakları; telefonun adım toplayıcıları (Google Fit, Health Connect telefon kaydı) karşılaştırılmaz.
  const WATCHES = {
    "com.fitbit.FitbitMobile": { name: "Fitbit", app: "Fitbit uygulaması" },
    "com.sec.android.app.shealth": { name: "Samsung Health", app: "Samsung Health", phoneSteps: true },
    "com.samsung.android.shealth": { name: "Samsung Health", app: "Samsung Health", phoneSteps: true },
    "com.google.android.apps.healthdata": { name: "Pixel Watch", app: "Fitbit / Pixel Watch uygulaması" },
    "com.garmin.android.apps.connectmobile": { name: "Garmin", app: "Garmin Connect" },
    "com.huawei.health": { name: "Huawei", app: "Huawei Health" },
    "com.xiaomi.wearable": { name: "Xiaomi", app: "Mi Fitness" },
    "com.mi.health": { name: "Xiaomi", app: "Mi Fitness" },
  };

  // kind: "pct" → oransal fark (adım, uyku); "abs" → mutlak fark (nabız, HRV, solunum, SpO₂). near: "yakın ölçüyor" eşiği.
  const METRICS = [
    { key: "steps", label: "Adım", kind: "pct", near: 5, fmt: (v) => fmtInt(v), more: "daha fazla adım sayıyor", less: "daha az adım sayıyor", min: 200 },
    { key: "sleep_seconds", label: "Uyku", kind: "pct", near: 5, fmt: (v) => fmtDur(v), more: "daha uzun uyku ölçüyor", less: "daha kısa uyku ölçüyor", min: 3 * 3600 },
    { key: "rhr", label: "Dinlenik nabız", kind: "abs", near: 2, unit: "bpm", fmt: (v) => `${Math.round(v)} bpm`, more: "daha yüksek nabız ölçüyor", less: "daha düşük nabız ölçüyor", min: 30 },
    { key: "hrv_nightly_avg", label: "HRV", kind: "abs", near: 3, unit: "ms", fmt: (v) => `${Math.round(v)} ms`, more: "daha yüksek HRV ölçüyor", less: "daha düşük HRV ölçüyor", min: 5 },
    { key: "sleep_respiration_avg", label: "Solunum", kind: "abs", near: 0.7, unit: "/dk", fmt: (v) => `${v.toFixed(1).replace(".", ",")} /dk`, more: "daha yüksek solunum ölçüyor", less: "daha düşük solunum ölçüyor", min: 5 },
    { key: "spo2_avg", label: "SpO₂", kind: "abs", near: 1, unit: "%", fmt: (v) => `%${Math.round(v)}`, more: "daha yüksek SpO₂ ölçüyor", less: "daha düşük SpO₂ ölçüyor", min: 70 },
  ];

  const C = () => window.VitalArcCardio || {};
  let _cache = null; // { uid, at, rows }

  async function load(force) {
    const sb = C().getSb?.();
    const uid = C().getAuth?.()?.userId;
    if (!sb || !uid) throw new Error("Oturum bulunamadı.");
    if (!force && _cache?.uid === uid && Date.now() - _cache.at < 10 * 60000) return _cache.rows;
    const from = shiftDay(istDay(Date.now()), -(WINDOW_DAYS - 1));
    const { data, error } = await sb
      .from("device_daily_metrics")
      .select("log_date,source,metrics")
      .eq("user_id", uid)
      .gte("log_date", from)
      .order("log_date", { ascending: false })
      .limit(400);
    if (error) throw new Error(error.message || "Saat verileri okunamadı.");
    _cache = { uid, at: Date.now(), rows: data || [] };
    return _cache.rows;
  }

  // rows → { a, b (kaynaklar), compared[], missing[], steps14[] } ya da null (karşılaştırılacak iki saat yok).
  function analyze(rows) {
    const bySrc = new Map();
    for (const r of rows || []) {
      if (!WATCHES[r?.source]) continue;
      const day = String(r.log_date || "").slice(0, 10);
      if (!bySrc.has(r.source)) bySrc.set(r.source, new Map());
      bySrc.get(r.source).set(day, r.metrics || {});
    }
    const ranked = [...bySrc.entries()].sort((x, y) => y[1].size - x[1].size);
    if (ranked.length < 2) return null;
    const [[a, A], [b, B]] = ranked;
    const val = (M, day, m) => {
      const v = num(M.get(day)?.[m.key]);
      return v != null && v >= m.min ? v : null;
    };
    // Bugün dahil edilmez: gün sürüyor ve iki saat farklı saatlerde eşitlenir (yarım gün yanıltıcı fark verir).
    const today = istDay(Date.now());
    const days = [...new Set([...A.keys(), ...B.keys()])].filter((d) => d < today).sort().reverse();
    const compared = [];
    const missing = [];
    for (const m of METRICS) {
      const pairs = [];
      let onlyA = 0;
      let onlyB = 0;
      for (const d of days) {
        const va = val(A, d, m);
        const vb = val(B, d, m);
        if (va != null && vb != null) pairs.push({ d, a: va, b: vb });
        else if (va != null) onlyA++;
        else if (vb != null) onlyB++;
      }
      if (pairs.length >= MIN_PAIRS) {
        const ma = mean(pairs.map((p) => p.a));
        const mb = mean(pairs.map((p) => p.b));
        const diff = m.kind === "pct" ? ((ma - mb) / mb) * 100 : ma - mb;
        const aHigher = pairs.filter((p) => p.a > p.b).length;
        const bHigher = pairs.filter((p) => p.b > p.a).length;
        compared.push({ m, pairs, ma, mb, diff, aHigher, bHigher, near: Math.abs(diff) < m.near });
      } else if (onlyA >= MIN_PAIRS && pairs.length + onlyB === 0) {
        missing.push({ m, has: a, lacks: b, days: onlyA });
      } else if (onlyB >= MIN_PAIRS && pairs.length + onlyA === 0) {
        missing.push({ m, has: b, lacks: a, days: onlyB });
      }
    }
    const steps = compared.find((c) => c.m.key === "steps");
    return { a, b, daysA: A.size, daysB: B.size, compared, missing, steps14: steps ? steps.pairs.slice(0, 14) : [] };
  }

  const nm = (pkg) => WATCHES[pkg]?.name || String(pkg || "").split(".").pop();

  function verdict(r, c) {
    const { m } = c;
    const n = c.pairs.length;
    if (c.near) return `İki saat yakın ölçüyor (${n} günde fark ${m.kind === "pct" ? `%${Math.abs(c.diff).toFixed(0)}` : `${Math.abs(c.diff).toFixed(m.key === "sleep_respiration_avg" ? 1 : 0).replace(".", ",")} ${m.unit}`}).`;
    const aMore = c.diff > 0;
    const who = aMore ? r.a : r.b;
    const count = aMore ? c.aHigher : c.bHigher;
    // Oransal fark, az ölçen saate göre: "ort. %35 daha fazla".
    const mag =
      m.kind === "pct"
        ? `ortalama %${(aMore ? c.diff : ((c.mb - c.ma) / c.ma) * 100).toFixed(0)}`
        : `ortalama ${Math.abs(c.diff).toFixed(m.key === "sleep_respiration_avg" ? 1 : 0).replace(".", ",")} ${m.unit}`;
    const steady = count >= Math.ceil(n * 0.8) ? "" : " (her gün değil)";
    return `${nm(who)} ${n} günün ${count}'${suffix(count)} ${m.more}, ${mag}${steady}.`;
  }

  // Türkçe sayı eki: "15'inde", "3'ünde", "6'sında" …
  function suffix(n) {
    const last = n % 10;
    const tens = Math.floor(n / 10) % 10;
    const key = last || (tens ? tens * 10 : 0);
    const map = { 1: "inde", 2: "sinde", 3: "ünde", 4: "ünde", 5: "inde", 6: "sında", 7: "sinde", 8: "inde", 9: "unda", 10: "unda", 20: "sinde", 30: "unda", 40: "ında", 50: "sinde", 60: "ında", 70: "inde", 80: "inde", 90: "ında", 0: "ında" };
    return map[key] || "inde";
  }

  function barsHtml(r) {
    const list = r.steps14;
    if (list.length < MIN_PAIRS) return "";
    const max = Math.max(...list.map((p) => Math.max(p.a, p.b)));
    const rows = list
      .slice()
      .reverse()
      .map((p) => {
        const wa = Math.max(2, Math.round((p.a / max) * 100));
        const wb = Math.max(2, Math.round((p.b / max) * 100));
        return `<div class="wc-bar-row" title="${esc(p.d)}: ${esc(nm(r.a))} ${esc(fmtInt(p.a))} · ${esc(nm(r.b))} ${esc(fmtInt(p.b))}">
          <span class="wc-bar-day mono">${esc(p.d.slice(8, 10))}.${esc(p.d.slice(5, 7))}</span>
          <span class="wc-bar-pair"><i class="wc-bar is-a" style="width:${wa}%"></i><i class="wc-bar is-b" style="width:${wb}%"></i></span>
        </div>`;
      })
      .join("");
    return `<div class="wc-sec-title">Günlük adım · son ${esc(list.length)} gün</div>
      <div class="wc-legend"><span><i class="wc-dot is-a"></i>${esc(nm(r.a))}</span><span><i class="wc-dot is-b"></i>${esc(nm(r.b))}</span></div>
      <div class="wc-bars">${rows}</div>`;
  }

  function weeklySleep(r) {
    const sleep = r.compared.find(c=>c.m.key==="sleep_seconds");
    if (!sleep) return "";
    const monday = getMondayOfWeekIso(istDay(Date.now()));
    const byDay = new Map(sleep.pairs.map(p=>[p.d,p]));
    const current = sleep.pairs.filter(p=>p.d>=monday && byDay.has(shiftDay(p.d,-7)));
    const previous = current.map(p=>byDay.get(shiftDay(p.d,-7)));
    const period = (label,days)=>`<div><span>${label}</span><b>${fmtDur(mean(days.map(p=>p.a)))}</b><b>${fmtDur(mean(days.map(p=>p.b)))}</b></div>`;
    return `<section class="fm-card fh-pair ufuk-watch-week"><strong>Uyku süresi · Dönemler</strong>`+
      (current.length>=MIN_PAIRS ?
        `<div><span>Ortalama</span><b>${esc(nm(r.a))}</b><b>${esc(nm(r.b))}</b></div>`+
        period("Bu hafta",current)+period("Geçen hafta",previous)+
        `<p>İki haftada da her iki saatin kaydettiği ${current.length} eşleşen gün. Bugün hariç.</p>` :
        "<p>İki haftayı karşılaştırmak için en az üç eşleşen gün gerekiyor. Her iki saatte de kayıt olmalı.</p>")+
      "</section>";
  }

  function resultHtml(r) {
    const fresh = window.VitalArcFresh?.active();
    const weekly = fresh && document.documentElement.hasAttribute("data-ufuk") ? weeklySleep(r) : "";
    const columns = fresh && r.compared.length ? `<section class="fm-card fh-pair">
      <div><span>Ortak günler</span><b>${esc(nm(r.a))}</b><b>${esc(nm(r.b))}</b></div>
      ${r.compared.map(c=>`<div><span>${esc(c.m.label)} · ${c.pairs.length} gün</span><b>${esc(c.m.fmt(c.ma))}</b><b>${esc(c.m.fmt(c.mb))}</b></div>
        <details><summary>Gün gün · ${esc(c.m.label)}</summary>${c.pairs.map(p=>`<p>${esc(p.d)} · ${esc(c.m.fmt(p.a))} / ${esc(c.m.fmt(p.b))}</p>`).join("")}</details>`).join("")}
      </section>` : "";
    const cmp = r.compared
      .map(
        (c) => `<div class="wc-row${c.near ? " is-near" : ""}">
          <div class="wc-row-head"><span class="wc-row-lbl">${esc(c.m.label)}</span>
            <span class="wc-row-vals mono">${esc(nm(r.a))} ${esc(c.m.fmt(c.ma))} · ${esc(nm(r.b))} ${esc(c.m.fmt(c.mb))}</span></div>
          <div class="wc-row-txt">${esc(verdict(r, c))}</div>
        </div>`
      )
      .join("");
    // Eksik türler kaynağa göre gruplanır: "Samsung Health uyku, dinlenik nabız, HRV göndermiyor".
    const byLacks = {};
    r.missing.forEach((x) => (byLacks[x.lacks] = byLacks[x.lacks] || []).push(x));
    const miss = Object.entries(byLacks)
      .map(([pkg, list]) => {
        const names = list.map((x) => (/^[A-ZÇĞİÖŞÜ]{2}/.test(x.m.label) ? x.m.label : x.m.label.toLocaleLowerCase("tr-TR"))).join(", ");
        const app = WATCHES[pkg]?.app || nm(pkg);
        return `<div class="wc-miss">
          <div class="wc-miss-title">${esc(nm(pkg))} ${esc(names)} göndermiyor</div>
          <div class="wc-miss-txt">Son ${esc(WINDOW_DAYS)} günde ${esc(nm(list[0].has))} bu türleri gönderdi, ${esc(nm(pkg))} hiç göndermedi; bu yüzden karşılaştırılamıyor. Telefonda <strong>${esc(app)} → Ayarlar → Health Connect</strong> bölümünde bu türlerin paylaşımını aç${list.some((x) => x.m.key === "sleep_seconds") ? "; uyku için saati gece de tak" : ""}. Veri gelmeye başlayınca bu ekran kendiliğinden karşılaştırır.</div>
        </div>`;
      })
      .join("");
    const phone = [r.a, r.b].filter((p) => WATCHES[p]?.phoneSteps && r.compared.some((c) => c.m.key === "steps"));
    const notes = [
      "Hangi saatin doğru olduğu bilinemez; burada yalnız iki saatin farkı ve bu farkın ne kadar tutarlı olduğu gösterilir.",
      "Ana ekranda iki saat yakın ölçtüğünde ortalaması, belirgin farklı ölçtüğünde daha güvenilir olanı kullanılır.",
      phone.length ? `${nm(phone[0])} adımı telefonun saydığı adımları da içerebilir.` : null,
    ].filter(Boolean);
    return `${weekly}${columns}${cmp || '<div class="ecg-sheet-note">Henüz iki saatin aynı gün ölçtüğü yeterli veri yok (en az 3 gün gerekir).</div>'}
      ${miss}
      ${barsHtml(r)}
      <div class="ecg-sheet-note">${notes.map(esc).join(" ")}</div>
      <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-ecg-act="close">Kapat</button></div>`;
  }

  function head(r) {
    const sub = r ? `${nm(r.a)} (${r.daysA} gün) + ${nm(r.b)} (${r.daysB} gün) · son ${WINDOW_DAYS} gün` : `son ${WINDOW_DAYS} gün`;
    return `<div class="ecg-sheet-head"><div>
        <div class="ecg-sheet-kicker mono">Saat karşılaştırma</div>
        <div class="ecg-sheet-title">İki saatin ölçümleri</div>
        <div class="wc-head-sub">${esc(sub)}</div>
      </div></div>`;
  }

  async function open() {
    const openSheet = C().openSheet;
    if (!openSheet) return;
    openSheet(`${head(null)}<div class="hcd-loading">Saatlerin günlük değerleri okunuyor…</div>`);
    try {
      const r = analyze(await load(false));
      if (!r) {
        openSheet(`${head(null)}<div class="ecg-sheet-note">Son ${WINDOW_DAYS} günde iki ayrı saatten veri gelmedi. İki saati Health Connect üzerinden birlikte kullandığında burada karşılaştırılır.</div>
          <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-ecg-act="close">Kapat</button></div>`);
        return;
      }
      openSheet(`${head(r)}${resultHtml(r)}`);
    } catch (e) {
      openSheet(`${head(null)}<div class="ecg-error">${esc(String(e?.message || e))}</div>
        <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-ecg-act="close">Kapat</button></div>`);
    }
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("[data-wc-open]");
    if (!b) return;
    if (document.documentElement.classList.contains("hle-lock")) return;
    ev.preventDefault();
    ev.stopPropagation();
    try {
      window.triggerHapticTap?.(8);
    } catch (_) {}
    open();
  });

  window.VitalArcWatchCompare = { open, analyze, load };
})();
