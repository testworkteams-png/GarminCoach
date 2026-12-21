// Fresh ayrıntıları yalnız oturumda yüklenmiş kayıtları okur.
window.VitalArcHealthDetail = (() => {
  const dialog = document.getElementById("fh-detail");
  const menu = document.getElementById("fh-grid");
  const e = value => escapeHtml(value);
  const today = () => getIstanbulTodayIso();
  const dateOf = ms => new Date(ms).toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"});
  const number = (v,u="") => Number.isFinite(v) ? v.toLocaleString("tr-TR",{maximumFractionDigits:2})+u : "—";
  const duration = s => {
    if (!Number.isFinite(s)) return "—";
    const minutes = Math.round(s/60);
    return minutes<60 ? minutes+" dk" : Math.floor(minutes/60)+" sa "+minutes%60+" dk";
  };
  const action = (key,text,on=false) => `<button type="button" data-fh="${e(key)}" aria-pressed="${on}">${e(text)}</button>`;
  const row = (name,value) => `<div class="fh-row"><span>${e(name)}</span><strong>${e(value)}</strong></div>`;
  const card = (title,body) => `<section class="fm-card"><b>${e(title)}</b>${body}</section>`;
  const mean = values => values.length ? values.reduce((n,v)=>n+v,0)/values.length : null;
  const fields = {
    sleep:["Uyku","sleep_seconds",""], hr:["Dinlenik nabız","rhr"," bpm"], hrv:["Gece HRV","hrv_nightly_avg"," ms"],
    resp:["Oksijen ve solunum","spo2_avg"," %"], temp:["Cilt sıcaklığı","skin_temp_deviation"," °C"],
    bb:["Vital Enerji","body_battery_max",""], stress:["Stres","stress_avg",""]
  };
  const titles = {heart:"Kalp sağlığı", body:"Vücut analizi", labs:"Tahliller", meds:"İlaç ve takviye", findings:"Kişisel bulgular"};
  const tabs = {heart:["Nabız","Tansiyon","EKG"], sleep:["Gece","Geçmiş","Bulgular"], body:["Özet","Geçmiş","Karşılaştır"],
    meds:["Bugün","Listem","Geçmiş"], labs:["Sonuçlar","Değişim","Raporlar"]};
  // v396 — Ayrıntıda ve kutucukta gösterilen Health Connect türleri (izin kapalıysa bağlamsal satır).
  const PERM = {heart:"heart_rate,resting_hr", hr:"heart_rate,resting_hr", bp:"blood_pressure", sleep:"sleep", hrv:"hrv",
    resp:"spo2,respiration", temp:"skin_temp", body:"weight,body_fat"};
  const permKeys = () => key==="heart" ? ["heart_rate,resting_hr","blood_pressure",""][tab] : PERM[key] || "";
  let key, date, weekEnd, tab, range, source, first, second, abnormal, test, report;
  function reset() {
    document.getElementById("alerts-drawer-list").onclick = null;
    signature = null;
    reviewed.clear();
    completed = false;
    dialog.close();
    dialog.replaceChildren();
    menu.replaceChildren();
    document.getElementById("fm-water").open = false;
    document.getElementById("fm-ml").value = "";
    for (const id of ["fm-water-total","fm-water-week","fm-water-session","fm-activity"]) document.getElementById(id).replaceChildren();
    document.getElementById("fh-impact").replaceChildren();
  }
  function grid() {
    const bio = state.biometrics || [];
    const hr = bio.find(r=>Number.isFinite(r.rhr));
    const sleep = bio.find(r=>Number.isFinite(r.sleep_seconds));
    const bp = !state.bpLoadError && VitalArcCardio.getBpLogs()[0];
    const body = !GarminBodyScale.loadFailed() && GarminBodyScale.getRecords().find(r=>Number.isFinite(r.weight_kg));
    const tiles = [
      ["heart","Dinlenik nabız",number(hr?.rhr," bpm"),hr?.log_date],
      ["bp","Tansiyon",bp ? bp.systolic+"/"+bp.diastolic : "—",bp && fmtIstanbulDateTime(bp.measured_at)],
      ["sleep","Uyku",duration(sleep?.sleep_seconds),sleep?.log_date],
      ["body","Vücut analizi",number(body?.weight_kg," kg"),body && fmtIstanbulDateTime(body.measured_at)]
    ];
    const ufuk = document.documentElement.hasAttribute("data-ufuk");
    menu.innerHTML = tiles.map(([k,label,value,time]) => {
      const daily = k==="sleep" || k==="heart";
      const date = daily && time ? time : today();
      const trend = ufuk && daily ? VitalArcFresh.trend(k==="heart" ? "hr" : k, bio) : "";
      let note = time;
      if (ufuk && daily && time) note = time===today() ? "Bugün" : fmtDateDmy(time);
      if (ufuk && k==="bp" && bp) note = [VitalArcCardio.bpDevice(bp).short,time].filter(Boolean).join(" · ");
      if (!note) note = (k==="bp" && state.bpLoadError || k==="body" && GarminBodyScale.loadFailed()) ? "Okunamadı" :
        window.VitalArcHcDiag?.missingPerms?.(PERM[k])?.length ? "İzin kapalı" : "Veri bekleniyor";
      return `<button type="button" class="fh-metric" data-fh="${k}" data-date="${e(date)}">${label}${trend}<strong>${e(value)}</strong><small>${e(note)}</small></button>`;
    }).join("") +
      ["meds","findings","bb","temp"].map(k =>
      `<button type="button" data-fh="${k}">${VitalArcFresh.icon(k === "heart" ? "hr" : k)}${titles[k] || fields[k][0]}</button>`).join("");
  }
  function open(k,d=today()) {
    if (!VitalArcFresh.active()) return false;
    tab = k === "bp" ? 1 : k === "ecg" ? 2 : 0;
    key = ["bp","hr","ecg"].includes(k) ? "heart" : k === "resp_spo2" ? "resp" : k;
    if (!Object.hasOwn(titles,key) && !Object.hasOwn(fields,key)) return false;
    date = weekEnd = d;
    range = 7;
    source = "";
    first = test = report = 0;
    second = 1;
    abnormal = false;
    draw();
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    return true;
  }
  function days(n,end=date) {
    const map = new Map((state.biometrics || []).map(r=>[r.log_date,r]));
    return Array.from({length:n},(_,i)=>{
      const log_date = shiftIsoDate(end,-i);
      return map.get(log_date) || {log_date};
    });
  }
  function ranges() {
    return `<div class="fh-tabs">${[7,30,90].map(n=>action("range:"+n,n+" gün",range===n)).join("")}</div>`;
  }
  function select(label,field,items,value) {
    return `<label>${e(label)}<select data-field="${field}">${items.map((s,i)=>`<option value="${i}" ${i===value?"selected":""}>${e(s)}</option>`).join("")}</select></label>`;
  }
  function findings() {
    const pairs = days(31);
    const data = pairs.slice(0,-1).flatMap((r,i)=>Number.isFinite(r.sleep_seconds) && Number.isFinite(pairs[i+1].steps)
      ? [{date:r.log_date,sleep:r.sleep_seconds,steps:pairs[i+1].steps}] : []);
    const groups = [...data].sort((a,b)=>a.steps-b.steps);
    const count = Math.floor(data.length/2);
    let summary = "<p>Karşılaştırma için yeterli farklı gün yok.</p>";
    if (count >= 3 && groups[count-1].steps < groups[groups.length-count].steps) {
      const halves = [groups.slice(0,count),groups.slice(-count)].map(g=>({
        steps:Math.round(mean(g.map(x=>x.steps))),sleep:mean(g.map(x=>x.sleep))
      }));
      const change = Math.round((halves[1].sleep-halves[0].sleep)/60);
      summary = "<p>Adımın yüksek olduğu grupta ortalama uyku "+(change ? Math.abs(change)+" dk daha "+(change>0?"uzun":"kısa") : "aynı")+" · grup başına "+count+" gece.</p>"+
        halves.map(g=>row(number(g.steps)+" adım",duration(g.sleep))+`<progress aria-label="Uyku süresi" max="${Math.max(1,...halves.map(h=>h.sleep))}" value="${Math.max(0,g.sleep)}"></progress>`).join("");
    }
    return card("Adım ve ertesi sabahın uykusu",`<p>Son 30 gece · ${data.length} eşleşme</p>${summary}
      <p>Önceki günün adım sayısına göre iki grubun ortalaması. Bu ilişki neden göstermez.</p>`)+
      "<details><summary>Gün gün karşılaştır</summary>"+data.map(x=>row(x.date,number(x.steps)+" adım · "+duration(x.sleep))).join("")+"</details>";
  }
  function trend(values,unit) {
    const valid = values.filter(Number.isFinite);
    if (valid.length<2) return "";
    const min = Math.min(...valid), max = Math.max(...valid);
    const x = i => 4+i*292/(values.length-1);
    const y = v => max===min ? 30 : 54-(v-min)*48/(max-min);
    const points = values.map((v,i)=>!Number.isFinite(v) ? "" :
      (Number.isFinite(values[i-1]) ? `<line x1="${x(i-1)}" y1="${y(values[i-1])}" x2="${x(i)}" y2="${y(v)}" stroke="currentColor" stroke-width="2"/>` : "")+
      `<circle cx="${x(i)}" cy="${y(v)}" r="2.5" fill="currentColor"/>`).join("");
    return `<svg class="fh-trend" viewBox="0 0 300 60" aria-hidden="true">${points}</svg>`+
      row("En düşük / ortalama / en yüksek", [min,mean(valid),max].map(v=>number(v)).join(" / ")+unit);
  }
  function sleepRhythm() {
    const nights = days(range).filter(r=>Number.isFinite(r.sleep_seconds) && r.sleep_seconds>0);
    if (!nights.length) return ranges()+"<p>Bu dönemde uyku kaydı yok.</p>";
    const weekend = r=>[0,6].includes(new Date(r.log_date+"T12:00:00Z").getUTCDay());
    const average = rows=>duration(mean(rows.map(r=>r.sleep_seconds)));
    const bed = nights.map(sleepBedMinutes).filter(Number.isFinite);
    const wake = nights.map(r=>sleepClockMinutes(r.raw_payload?.telemetry_extra?.sleep_insights?.sleep_end_gmt)).filter(Number.isFinite);
    const clock = times=>{
      if (times.length<2) return "—";
      const m = Math.round(mean(times));
      return String(Math.floor(m/60)%24).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
    };
    const work = nights.filter(r=>!weekend(r)), rest = nights.filter(weekend);
    return ranges()+card("Uyku ritmi · "+nights.length+" gece",
      row("Ortalama uyku",average(nights))+
      row("Ortalama yatış · "+bed.length+" gece",clock(bed))+
      row("Ortalama uyanış · "+wake.length+" gece",clock(wake))+
      (bed.length<2 || wake.length<2 ? "<p>Saat ortalaması için en az iki kayıt gerekir.</p>" : ""))+
      card("Uyanılan güne göre uyku süresi",row("Hafta içi · "+work.length+" gece",average(work))+
        row("Hafta sonu · "+rest.length+" gece",average(rest)));
  }
  function metric(k) {
    const [name,field,unit] = fields[k];
    const [r,...prior] = days(7);
    const extra = r.raw_payload?.telemetry_extra || {};
    const fmt = v => k==="sleep" ? duration(v) : number(v,unit);
    const values = prior.map(p=>p[field]).filter(Number.isFinite);
    const v = r[field], avg = mean(values);
    const diff = k==="sleep" ? Math.round((v-avg)/60)*60 : Math.round((v-avg)*100)/100;
    const src = extra.field_sources?.[field]?.s?.join(" + ") || extra.field_sources?.[({hr:"rhr",resp:"spo2",temp:"skin_temp",bb:"body_battery"}[k] || k)]?.s?.join(" + ") || extra.source_app || r.raw_payload?.source_app;
    let html = `<label>Gün<input type="date" data-field="date" max="${today()}" value="${date}"></label>`;
    if (k==="sleep" && tab===3) return html+sleepRhythm();
    if (k==="sleep" && tab===2) return html+findings();
    if (k==="hr") {
      const si = extra.sleep_insights;
      html += card("Nabız · "+e(date), row((extra.rhr_estimated ? "Tahmini dinlenik · " : "Dinlenik · ")+(src || "Kaynak belirtilmemiş"),fmt(v))+
        row("Uyku ortalaması · "+(Number.isFinite(si?.avg_hr) ? si.source_app || "Uyku kaydı" : "Veri bekleniyor"),fmt(si?.avg_hr)));
    }
    if (k==="hrv" || k==="temp") {
      const week = days(7,weekEnd).reverse();
      html += '<div class="fh-week-strip fh-calendar">'+week.map(({log_date:d})=>{
        const weekday = ["Paz","Pzt","Sal","Çar","Per","Cum","Cmt"][new Date(d).getUTCDay()];
        return `<button type="button" data-fh="date:${e(d)}" aria-label="${e(fmtDateDmy(d))}" aria-pressed="${date===d}">${weekday}<b>${Number(d.slice(8))}</b></button>`;
      }).join("")+"</div>";
    }
    if (k==="hrv") {
      html += `<button class="fh-night" type="button" data-fh="night:${e(date)}">${e(fmtDateDmy(date))} · Uykuya geç<strong>${duration(r.sleep_seconds)} ☾</strong></button>
        <div class="fh-night-stats"><div>Gece HRV<strong>${fmt(v)}</strong></div><div>Dinlenik nabız<strong>${number(r.rhr," bpm")}</strong></div></div>`;
    }
    if (k==="resp") html += '<div class="fh-week-strip">'+days(7).reverse().map(d=>
      action("date:"+d.log_date,d.log_date.slice(8)+" · "+number(d.spo2_avg,"%"),date===d.log_date)).join("")+"</div>";
    if ((k==="sleep" && tab===1) || k==="hr") {
      html += ranges();
      if (k==="hr") html += trend(days(range).reverse().map(p=>p.rhr)," bpm");
      html += days(range).filter(p=>Number.isFinite(p[field])).map(p=>action("night:"+p.log_date,p.log_date+" · "+fmt(p[field])+(k==="hr"&&p.raw_payload?.telemetry_extra?.rhr_estimated?" · Tahmini":""))).join("");
      if (k==="sleep") return html+"<p>Yalnız kayıtlı geceler gösterilir.</p>";
    }
    const last = (state.biometrics||[]).find(p=>p.log_date<date && Number.isFinite(p[field]));
    let reference = "";
    if (k==="bb") {
      const week = days(7,today()).reverse();
      const weekStrip = `<div class="fh-week-strip">${week.map(d=>{
        const val = d.raw_payload?.telemetry_extra?.bb_current ?? d.body_battery_max;
        const on = d.log_date === date;
        return `<button type="button" data-fh="date:${e(d.log_date)}" aria-pressed="${on}"><span>${e(d.log_date.slice(8))}.${e(d.log_date.slice(5,7))}</span><b>${Number.isFinite(val)?Math.round(val):"—"}</b></button>`;
      }).join("")}</div>`;
      const cur = Number.isFinite(extra.bb_current) ? extra.bb_current : r.body_battery_max;
      const low = Number.isFinite(extra.bb_min) ? extra.bb_min : r.body_battery_min;
      const high = r.body_battery_max;
      const filled = Number.isFinite(cur) ? Math.max(0,Math.min(20,Math.round(cur/5))) : 0;
      const segs = Array.from({length:20},(_,i)=>`<i class="${i<filled?"on":""}"></i>`).join("");
      html += weekStrip + card("Vital Enerji · "+e(date),
        `<div class="fh-value">${number(cur)}<small> / 100</small></div>`+
        `<div class="fh-battery" role="img" aria-label="Enerji seviyesi ${filled*5}%">${segs}</div>`+
        `<div class="fh-battery-meta"><span>En düşük <strong>${e(number(low))}</strong></span><span>En yüksek <strong>${e(number(high))}</strong></span></div>`+
        `<p>${Number.isFinite(cur) ? e(src || "Cihaz değeri") : "Veri bekleniyor"+(last?" · Son kayıt "+e(last.log_date):"")}</p>`);
    } else if (k!=="hr") {
      const details = `<p>${Number.isFinite(v) ? e(src || "Kaynak belirtilmemiş") : "Veri bekleniyor"+(last?" · Son kayıt "+e(last.log_date):"")}</p>`+
        (k==="sleep" && extra.sleep_insights?.sleep_start_gmt ? row("Yatış",sleepClock(sleepTsMs(extra.sleep_insights.sleep_start_gmt)) || "—") : "")+
        (k==="sleep" ? row(String(state.settings?.device_brand || "garmin").toLowerCase()!=="garmin" ? "Tahmini puan" : "Puan",number(r.sleep_score)) : "")+
        (avg==null ? "" : row("Önceki "+values.length+" gün ort.",fmt(avg))+
        (Number.isFinite(v)?row("Ortalamadan fark",(diff>0?"+":diff<0?"−":"")+fmt(Math.abs(diff))):""));
      if (k==="hrv" || k==="temp") {
        reference = `<details class="fm-card"><summary>${k==="hrv"?"HRV":"Cilt sıcaklığı"} · Kaynak ve ortalama</summary>${details}</details>`;
        if (!Number.isFinite(v)) html += "<p>Veri bekleniyor</p>";
      } else {
        const chart = k === "sleep" && document.documentElement.hasAttribute("data-ufuk")
          ? VitalArcFresh.trend("sleep", state.biometrics || [], null, date) : "";
        html += card(name, `<div class="fh-value">${fmt(v)}</div>` +
          (chart ? `<div class="ufuk-nights">${chart}Son 7 gece</div>` : "") + details);
      }
    }
    if (k==="sleep") {
      const bed = days(7).map(sleepBedMinutes).filter(Number.isFinite);
      const clock = m => String(Math.floor(m/60)%24).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
      const si = extra.sleep_insights || {};
      const graph = sleepHypnogramHtml(si.stages,si.stages_start,r.deep_sleep_seconds,r.light_sleep_seconds,r.rem_sleep_seconds);
      const names = ["Uyanık","Hafif","Derin","REM"];
      const phases = [r.awake_seconds,r.light_sleep_seconds,r.deep_sleep_seconds,r.rem_sleep_seconds];
      const spans = names.map((name,i)=>{
        const periods = graph ? si.stages.filter(s=>s?.[0]===i && s[2]>s[1]).map(s=>
          row(sleepClock(Date.parse(si.stages_start)+s[1]*1000)+" – "+sleepClock(Date.parse(si.stages_start)+s[2]*1000),duration(s[2]-s[1]))).join("") : "";
        return periods ? `<details><summary>${name} · ${duration(phases[i])}</summary>${periods}</details>` : row(name,duration(phases[i]));
      }).join("");
      const bedTime = (sleepTsMs(si.sleep_end_gmt)-sleepTsMs(si.sleep_start_gmt))/1000;
      html += card("Aynı gün",row("Dinlenik nabız",number(r.rhr," bpm"))+row("Ortalama SpO₂",number(r.spo2_avg," %")))+
        card("Evreler",graph+spans+row("Yatakta",duration(bedTime>0?bedTime:null)))+
        card("Kişisel Uyku Ritmi",row("Yatış",sleepClock(sleepTsMs(extra.sleep_insights?.sleep_start_gmt)) || "—")+
        (bed.length>=2 ? row(bed.length+" gece · ortalama yatış",clock(Math.round(mean(bed)))) : "<p>Yatış saatleri bekleniyor.</p>"));
    }
    const pairs = {
      hrv:["sleep","hrv","hr"], temp:["temp","hrv","hr"], resp:["resp","low","breath"]
    }[k];
    if (pairs) {
      const previous = prior[0];
      const render = (label,left,right) => `<div><span>${e(label)}</span><b>${e(left)}</b><b>${e(right)}</b></div>`;
      const extraFields = {low:["En düşük SpO₂","spo2_min"," %"],breath:["Solunum","sleep_respiration_avg"," /dk"]};
      html += '<section class="fm-card fh-pair">'+render(k==="hrv"?"Önceki gece":"Önceki gün",fmtDateDmy(previous.log_date).slice(0,5),fmtDateDmy(date).slice(0,5))+
        pairs.map(id=>{
          const [title,col,suffix] = fields[id] || extraFields[id];
          const display = p => id==="sleep" ? duration(p[col]) : number(p[col],suffix);
          const change = r[col]-previous[col];
          const delta = Number.isFinite(r[col]) && Number.isFinite(previous[col]) ?
            (change>0?"+":change<0?"−":"")+(id==="sleep"?duration(Math.abs(change)):number(Math.abs(change),suffix)) : "—";
          return render(id==="temp"?"Referanstan fark":title,display(previous),display(r))+`<small>Önceki günden fark · ${e(delta)}</small>`;
        }).join("")+"</section>";
    }
    if (k==="bb") html += card("Stres dengesi",row("Günlük stres",number(r.stress_avg))+row("Uyku stresi",number(r.sleep_stress_avg)))+action("stress","Stresi incele");
    if (k==="stress" && document.documentElement.hasAttribute("data-ufuk")) {
      html += stressBreakdownHtml(r, extra, state.biometrics || []);
    }
    if (k==="temp") html += "<p>Cihazın bildirdiği sıcaklık sapması.</p>";
    return html+reference+(k==="temp"?"":action("graph:"+(k==="resp"?"resp_spo2":k),"Ayrıntılı grafik"));
  }
  function stressBreakdownHtml(rec, extra, allRows) {
    const rs = Number(extra?.rest_stress_sec), ls = Number(extra?.low_stress_sec), ms = Number(extra?.medium_stress_sec), hs = Number(extra?.high_stress_sec);
    let zones = null, meta = "";
    if ([rs, ls, ms, hs].every(x => Number.isFinite(x) && x >= 0) && (rs + ls + ms + hs) > 0) {
      const tot = rs + ls + ms + hs;
      zones = [rs, ls, ms, hs].map(x => Math.round((x / tot) * 100));
      meta = "Gün içi dağılım";
    } else {
      const recent = (Array.isArray(allRows) ? allRows : [])
        .filter(x => Number.isFinite(x?.stress_avg) && x.stress_avg > 0)
        .slice(0, 14);
      if (recent.length >= 2) {
        const counts = [0, 0, 0, 0];
        recent.forEach(x => {
          const s = Number(x.stress_avg);
          if (s <= 25) counts[0]++;
          else if (s <= 40) counts[1]++;
          else if (s <= 60) counts[2]++;
          else counts[3]++;
        });
        zones = counts.map(c => Math.round((c / recent.length) * 100));
        meta = `Son ${recent.length} gün`;
      }
    }
    if (!zones) return "";
    const avg = Number.isFinite(rec?.stress_avg) && rec.stress_avg > 0 ? Math.round(rec.stress_avg) : null;
    const tone = avg == null ? "" : avg <= 25 ? "Dinlenme" : avg <= 40 ? "Düşük" : avg <= 60 ? "Orta" : "Yüksek";
    const defs = [
      ["is-rest", "Dinlenme", zones[0]],
      ["is-low", "Düşük", zones[1]],
      ["is-mid", "Orta", zones[2]],
      ["is-high", "Yüksek", zones[3]],
    ];
    const bar = defs.filter(d => d[2] > 0).map(d => `<i class="${d[0]}" style="width:${d[2]}%"></i>`).join("");
    const legend = defs.map(d => `<span class="${d[0]}"><i></i>${d[1]} %${d[2]}</span>`).join("");
    return `<section class="fm-card ufuk-stress-card" aria-label="Stres dağılımı">
      <div class="ufuk-stress-head"><strong>${avg != null ? `Günlük ortalama · ${avg}${tone ? " (" + tone + ")" : ""}` : "Stres dağılımı"}</strong><span>${e(meta)}</span></div>
      <div class="ufuk-stress-bar" role="img" aria-label="Dinlenme ${zones[0]}%, Düşük ${zones[1]}%, Orta ${zones[2]}%, Yüksek ${zones[3]}%">${bar}</div>
      <div class="ufuk-stress-legend">${legend}</div>
    </section>`;
  }
  function heart() {
    if (!tab) return metric("hr");
    if (tab===2) {
      if (state.ecgLoadError) return "<p>EKG kayıtları alınamadı.</p>";
      const records = VitalArcCardio.getEcgHistory();
      return (records.length ? card("Sonuç · İz ve kıyas için kayıt seç",records.map(r=>action("ecgRecord:"+r.id,fmtIstanbulDateTime(r.date)+" · "+r.label+" · "+number(r.hr," bpm"))).join("")) : "<p>EKG kaydı yok.</p>")+action("graph:ecg","EKG ekranı");
    }
    if (state.bpLoadError) return "<p>Ölçümler alınamadı.</p>";
    const records = VitalArcCardio.getBpLogs();
    const label = r => VitalArcCardio.bpDevice(r).short;
    const plan = VitalArcBpDoctor.loadPlan();
    return (plan && plan.start<=today() && today()<shiftIsoDate(plan.start,7) ? card("Haftalık plan",["M","E"].map(s=>row(s==="M"?"Bugün · Sabah":"Bugün · Akşam",
      records.filter(r=>{const x=VitalArcBpDoctor.slotOf(Date.parse(r.measured_at));return x.day===today() && x.slot===s;}).length+" ölçüm")).join("")) : "")+
      action("section:bp","Tansiyon")+action("graph:bp","Ayrıntılı grafik")+action("plan","Haftalık plan")+action("pdf","Doktor raporu")+
      sources(records,label)+bpList(records.filter(r=>!source || label(r)===source),label);
  }
  // v389 — Tansiyon listesi gün başlıklı; her satır aynı düzen: saat | değer + cihaz · nabız | sınıf.
  function bpList(records,label) {
    if (!records.length) return "<p>Kayıt yok.</p>";
    const dayName = d => {
      const long = new Date(d+"T12:00:00Z").toLocaleDateString("tr-TR",{day:"numeric",month:"long",weekday:"long",timeZone:"UTC"});
      return d===today() ? "Bugün · "+long : d===shiftIsoDate(today(),-1) ? "Dün · "+long : long;
    };
    let last = "";
    return `<p class="fh-bp-count">${records.length} ölçüm</p>`+records.map(r=>{
      const d = dateOf(r.measured_at), cat = VitalArcCardio.classifyBp(r.systolic,r.diastolic);
      const head = d===last ? "" : `<h4 class="fh-bp-day">${e(dayName(d))}</h4>`;
      last = d;
      const sub = [label(r),r.pulse_bpm!=null ? "nabız "+r.pulse_bpm : ""].filter(Boolean).join(" · ");
      return head+`<div class="fh-bp-row"><time>${e(getIstanbulClockStr(r.measured_at))}</time>`+
        `<span><strong>${e(r.systolic+"/"+r.diastolic)}</strong><small>${e(sub)}</small></span>`+
        `<em class="fh-bp-cat is-${e(cat.cls)}">${e(cat.label)}</em></div>`;
    }).join("");
  }
  function sources(records,label) {
    const names = ["",...new Set(records.map(label))];
    return `<div class="fh-tabs">${names.map(n=>action("source:"+n,n||"Tümü",n===source)).join("")}</div>`;
  }
  function body() {
    const records = GarminBodyScale.getRecords(), label = GarminBodyScale.scaleSource;
    const fmtDelta = (cur,prev,u="") => {
      if (!Number.isFinite(cur) || !Number.isFinite(prev)) return "—";
      const d = Math.round((cur - prev)*100)/100;
      if (d === 0) return "Değişim yok";
      return (d>0?"+":"−")+number(Math.abs(d),u);
    };
    let html = action("addScale","+ Ölçüm ekle")+action("section:body","Vücut ölçümleri ve grafikler");
    if (GarminBodyScale.loadFailed()) return html+"<p>Tartı kayıtları alınamadı.</p>";
    if (tab===1) {
      const list = records.filter(r=>dateOf(r.measured_at)>=shiftIsoDate(today(),1-range));
      const filtered = list.filter(r=>!source || label(r)===source);
      return html+ranges()+sources(list,label)+(filtered.map(r=>row(fmtIstanbulDateTime(r.measured_at)+" · "+label(r),number(r.weight_kg," kg"))).join("")||"<p>Bu dönemde kayıt yok.</p>");
    }
    if (!records.length) return html+"<p>İlk ölçüm bekleniyor.</p>";
    const names = records.map(r=>fmtIstanbulDateTime(r.measured_at)+" · "+label(r));
    if (tab===2) {
      if (records.length<2) return html+"<p>İki kayıt gerekiyor.</p>";
      html += select("Ölçüm","first",names,first)+select("Referans","second",names,second);
      if (first===second) return html+"<p>Farklı iki ölçüm seç.</p>";
      const a = records[first], b = records[second];
      return html+card("Ölçüm · Referans · Fark",[["Kilo","weight_kg"," kg"],["Vücut yağı","body_fat_pct"," %"],["İskelet kası","muscle_mass_kg"," kg"],["Vücut suyu","body_water_pct"," %"],["Viseral yağ","visceral_fat",""],["VKİ","bmi",""],["Bazal metabolizma","bmr_kcal"," kcal/gün"]].map(([title,f,u])=>{
        return row(title,number(a?.[f],u)+" · "+number(b?.[f],u)+" · "+fmtDelta(a?.[f],b?.[f],u));
      }).join(""));
    }
    const a = records[0], prev = records[1];
    const fatPct = Number.isFinite(a.weight_kg) && Number.isFinite(a.body_fat_pct) ? Math.max(0,Math.min(100,a.body_fat_pct)) : null;
    const fatKg = fatPct!=null ? Math.round(a.weight_kg*fatPct)/100 : null;
    const leanKg = fatKg!=null ? Math.round((a.weight_kg-fatKg)*100)/100 : null;
    const barHtml = fatPct!=null ? `<div class="fh-mass-wrap"><div class="fh-mass-bar" aria-hidden="true"><span class="fh-mass-fat" style="width:${fatPct}%"></span><span class="fh-mass-lean" style="width:${100-fatPct}%"></span></div><div class="fh-mass-leg"><span>Yağ · ${e(number(fatKg," kg"))}</span><span>Yağsız · ${e(number(leanKg," kg"))}</span></div></div>` : "";
    const matrix = [["Vücut yağı","body_fat_pct"," %","dot-fat"],["İskelet kası","muscle_mass_kg"," kg","dot-muscle"],["Vücut suyu","body_water_pct"," %","dot-water"],["Viseral yağ","visceral_fat","","dot-visc"]].map(([title,f,u,dot])=>{
      return `<div class="fh-body-tile"><span><i class="fh-dot ${dot}" aria-hidden="true"></i>${e(title)}</span><strong>${e(number(a?.[f],u))}</strong><small>${e(fmtDelta(a?.[f],prev?.[f],u))}</small></div>`;
    }).join("");
    const extraRows = [["Protein","protein_pct"," %"],["Kemik kütlesi","bone_mass_kg"," kg"],["Metabolik yaş","metabolic_age"," yaş"],["Deri altı yağ","subcutaneous_fat_pct"," %"],["Vücut skoru","body_score",""]].map(([title,f,u])=>row(title,number(a?.[f],u))).join("");
    html += card("Son tartım · "+names[0],
      `<div class="fh-value">${number(a.weight_kg," kg")}</div>`+
      (prev ? row("Önceki ölçüme göre",fmtDelta(a.weight_kg,prev.weight_kg," kg")) : "")+
      trend(records.slice(0,14).reverse().map(r=>r.weight_kg)," kg"))+
      card("Vücut bileşimi",`<div class="fh-body-grid">${matrix}</div>${barHtml}`)+
      card("Metabolizma ve indeks",row("VKİ",number(a.bmi))+row("Bazal metabolizma",number(a.bmr_kcal," kcal/gün")))+
      `<section class="fm-card"><details class="fh-more"><summary>Diğer ölçümler</summary>${extraRows}</details></section>`;
    return html;
  }
  function labs() {
    const series = GarminLabs.getSeries();
    if (!series) return "<p>Tahlil sonuçları alınamadı.</p>";
    const point = p => row(p.date,number(p.value)+" "+p.unit)+row("Referans",p.ref_low==null && p.ref_high==null ? "Belirtilmemiş" : number(p.ref_low)+" – "+number(p.ref_high));
    if (tab===2 || !series.length) return action("section:labs","Raporları aç ve tahlil ekle");
    if (!tab) {
      const id = p => p.report_id || p.date;
      const reports = [...new Map(series.flatMap(s=>s.points.map(p=>[id(p),p]))).values()].sort((a,b)=>b.date.localeCompare(a.date));
      const selected = reports[report] || reports[0];
      const tests = series.flatMap((s,i)=>s.points.filter(p=>id(p)===id(selected)).map(p=>({s,i,p})));
      const results = tests.filter(({p})=>!abnormal || ["low","high"].includes(p.flag));
      return select("Rapor","report",reports.map((r,i)=>r.date+" · "+(r.lab_name || "Rapor "+(i+1))),report)+
        row("Gösterilen sonuç",results.length+" / "+tests.length)+action("filter","Aralık dışı",abnormal)+
        results.map(({s,i,p})=>card(s.name,point(p)+action("lab:"+i,"Değişim"))).join("");
    }
    const s = series[test] || series[0];
    const points = [...s.points].reverse();
    return select("Test","test",series.map(x=>x.name),test)+points.map((p,i)=>{
      const prev = points[i+1];
      return card(p.lab_name || s.name,point(p)+(prev ? row("Fark",p.unit && p.unit===prev.unit ? number(p.value-prev.value,p.unit) : "Birimler karşılaştırılamıyor") : ""));
    }).join("");
  }
  function meds() {
    if (!GarminMeds.loaded()) return "<p>İlaç kayıtları bekleniyor.</p>"+action("section:meds","İlaçlar");
    if (tab===1) return action("manage","Listemi düzenle");
    return (tab===2 ? "<p>İşaretli alımlar ve güncel plana göre kaydı bulunmayan saatler.</p>" : "") + days(tab===2?7:1,today()).map(d=>{
      const slots = tab===2 ? GarminMeds.historyForDate(d.log_date) :
        GarminMeds.todaySlots().map(x=>({id:x.med.id,slot:x.slot,name:x.med.name,dose:x.med.dose,taken:x.taken}));
      const done = slots.filter(s=>s.taken).length;
      const next = slots.find(s=>!s.taken);
      const progress = !tab && slots.length ? card(done+" / "+slots.length+" alım kaydedildi",
        `<progress aria-label="Günlük alımlar" value="${done}" max="${slots.length}"></progress>`+
        (next ? row("İlk kayıtsız saat",next.slot+" · "+next.name) : "<p>Bugünkü plan tamamlandı.</p>")) : "";
      return progress+card(d.log_date,slots.map(x=>row([x.slot,x.name,x.dose].filter(Boolean).join(" · "),x.taken?"Alındı":"Kayıt yok")+
        (tab ? "" : action("dose:"+JSON.stringify([d.log_date,x.id,x.slot,x.taken,x.dose]),x.taken?"Alımı geri al":"Aldım"))).join("")+
        action("medDay:"+d.log_date,slots.length?"Saatleri incele":"Gerektiğinde kullanılanlar"));
    }).join("");
  }
  function draw() {
    const title = titles[key] || fields[key][0];
    const labels = key==="sleep" && document.documentElement.hasAttribute("data-ufuk") ? [...tabs.sleep,"Ritim"] : tabs[key] || [];
    const content = ({heart,body,labs,meds,findings})[key]?.() ?? metric(key);
    dialog.innerHTML = `<header><h2 id="fh-title">${title}</h2>${action("close","Kapat")}</header>
      <div class="fh-tabs">${labels.map((label,i)=>action("tab:"+i,label,tab===i)).join("")}</div>
      <div data-hc-perm="${e(permKeys())}">${window.VitalArcHcDiag?.permRowHtml?.(permKeys()) || ""}</div>${content}`;
  }
  function refreshPerm() {
    if (!VitalArcFresh.active()) return;
    if (menu.childElementCount) grid();
    if (dialog.open) window.VitalArcHcDiag?.renderPermHosts?.(dialog);
  }
  menu.addEventListener("click",ev=>{
    const btn = ev.target.closest("[data-fh]");
    if (btn) open(btn.dataset.fh,btn.dataset.date);
  });
  dialog.addEventListener("change",ev=>{
    const {value,dataset} = ev.target;
    if (!ev.target.validity.valid || !value) return;
    if (dataset.field==="date") date=weekEnd=value;
    if (dataset.field==="first") first=Number(value);
    if (dataset.field==="second") second=Number(value);
    if (dataset.field==="report") report=Number(value);
    if (dataset.field==="test") test=Number(value);
    draw();
  });
  dialog.addEventListener("click",async ev=>{
    const btn = ev.target.closest("[data-fh]");
    if (!btn || !VitalArcFresh.active()) return;
    const [cmd,...args] = btn.dataset.fh.split(":");
    const arg = args.join(":");
    if (cmd==="dose") {
      const [day,id,slot,taken,dose] = JSON.parse(arg);
      const item = GarminMeds.todaySlots().find(x=>x.med.id===id && x.slot===slot);
      if (!GarminMeds.loaded() || day!==today() || !item || item.taken!==taken || (item.med.dose??null)!==dose) {
        draw();
        return showToast("Plan değişti. Güncel saati kontrol et.");
      }
      btn.disabled=true;
      try {
        selectMedDate(day);
        await toggleMedTaken(id,slot);
      } finally {
        if (dialog.open && key==="meds" && VitalArcFresh.active()) draw();
      }
      return;
    }
    if (cmd==="tab") {tab=Number(arg);source="";}
    else if (cmd==="date") {if (/^\d{4}-\d{2}-\d{2}$/.test(arg)) date=arg;}
    else if (cmd==="range") {range=Number(arg);source="";}
    else if (cmd==="source") source=arg;
    else if (cmd==="filter") abnormal=!abnormal;
    else if (cmd==="lab") {test=Number(arg);tab=1;}
    else if (cmd==="night") return open("sleep",arg);
    else if (cmd==="stress") return open("stress",date);
    else {
      dialog.close();
      if (cmd==="section") openHealthSection(arg);
      if (cmd==="addScale" && typeof openManualScaleModal==="function") openManualScaleModal();
      if (cmd==="ecgRecord") VitalArcCardio.openEcgById(arg);
      if (cmd==="plan") {
        document.querySelector('.nav-btn[data-tab="dashboard"]').click();
        focusHomeMetric("bp");
        VitalArcBpDoctor.render();
        document.getElementById("lab-bp-doctor").scrollIntoView({block:"center"});
      }
      if (cmd==="pdf") VitalArcBpDoctor.openPeriodPicker();
      if (cmd==="graph") {
        if (arg==="sleep" && sleepNightList().some(r=>r.log_date===date)) {
          sleepViewDate=date;
          renderLabSleepSlide(state.biometrics[0]);
        }
        focusHomeMetric(arg);
      }
      if (cmd==="manage" || cmd==="medDay") {
        openHealthSection("meds");
        if (cmd==="manage") document.getElementById("med-manage-acc").open = true;
        else selectMedDate(arg);
      }
      return;
    }
    draw();
  });
  function impact() {
    if (!VitalArcFresh.active()) return;
    const history = days(14,today());
    document.getElementById("fh-impact").innerHTML = "<b>Etki · Son 14 gün</b><p>Taslak eşiklerle eşleşen günler / ölçülen günler. Döngüye bağlı düzeltmeler hariç.</p>"+
      [["rhr","rhr","Nabız"],["hrv","hrv_nightly_avg","HRV"],["resp","sleep_respiration_avg","Solunum"],["spo2","spo2_avg","SpO₂"],["stress","sleep_stress_avg","Uyku stresi"],["temp","skin_temp_deviation","Sıcaklık"]].map(([id,f,name])=>{
        const input = document.getElementById("inp-"+id+"-warn"), v = input.valueAsNumber;
        const a = history.map(r=>r[f]).filter(Number.isFinite);
        const n = a.filter(x=>id==="hrv"||id==="spo2"?x<=v:x>=v).length;
        return row(name,!input.validity.valid||!Number.isFinite(v)?"Eşiği kontrol et":a.length?n+" / "+a.length:"Ölçüm yok");
      }).join("");
  }
  document.addEventListener("input",ev=>{ if (ev.target.id?.endsWith("-warn")) impact(); });
  const reviewed = new Set();
  let signature, completed = false, markedAll = false;
  // v372 — Telefon bildiriminde "Anladım": bu imzadaki tüm gruplar incelendi sayılır (bir kez).
  function markAll(sig) {
    acknowledged(sig);
    if (markedAll) return;
    markedAll = true;
    completed = true;
    save();
  }
  // v390 — Onay imzasıyla yerelde saklanır (çıkışta silinen ortak anahtar); imza gün ve uyarılarla değişince sıfırlanır.
  function save() {
    try { localStorage.setItem(ALERT_ACK_STORAGE_KEY, JSON.stringify({sig:signature,r:[...reviewed],all:completed,m:markedAll})); } catch (_) {}
  }
  function acknowledged(sig) {
    if (signature !== sig) {
      signature = sig;
      reviewed.clear();
      completed = false;
      markedAll = false;
      try {
        const v = JSON.parse(localStorage.getItem(ALERT_ACK_STORAGE_KEY) || "null");
        if (v?.sig === sig) { v.r.forEach(i=>reviewed.add(i)); completed = !!v.all; markedAll = !!v.m; }
      } catch (_) {}
    }
    return completed;
  }
  // v387 — Sorun başına tek kart: başlık + seviye, ölçü satırları, tek öneri; açıklamalar "Neden?" altında.
  const ALERT_TEXT = {
    rec: ["Toparlanma eksik","Bugün yoğun antrenman yerine hafif yürüyüş ve erken uyku.","Bugün antrenmanı ertele; dinlenmeye ve uykuya öncelik ver."],
    temp: ["Vücut ısısı yüksek","Bugün yükü hafiflet ve bol sıvı al.","Bugün dinlen ve bol sıvı al; yükselme sürerse doktora danış."],
    spo2: ["Gece oksijeni düşük","Bugün yoğun efordan kaçın ve odayı havalandır.","Bugün yoğun efordan kaçın; düşüklük sürerse doktora danış."],
  };
  const METRIC = {RHR:["Dinlenik nabız"," atım/dk"],HRV:["HRV",""],RESP:["Gece solunumu"," nefes/dk"],SLEEP_STRESS:["Uyku stresi",""],SKIN_TEMP:["Deri sıcaklığı","°C"],SPO2:["Gece SpO₂",""]};
  const METRIC_SHORT = {RHR:"Nabız",HRV:"HRV",RESP:"Solunum",SLEEP_STRESS:"Stres",SKIN_TEMP:"Deri ısısı",SPO2:"SpO₂"};
  const METRIC_SPARK = {
    RHR: '<path d="M1 8H7L9.5 3.5L12.5 11.5L15.5 2L18 9.5L20 8H27"/>',
    HRV: '<path d="M3 11.5V7.5M8.5 11.5V3M14 11.5V6M19.5 11.5V2M25 11.5V5.5"/>',
    SLEEP_STRESS: '<path d="M7.4 3.2A4 4 0 1 0 9.4 10.4A3.1 3.1 0 0 1 7.4 3.2ZM12.5 9L15.3 5L18.2 10L21.6 3.5L25.5 8.5"/>',
    RESP: '<path d="M1 9C4 9 4.5 3 8 3C11.5 3 12 11 15.5 11C19 11 19.5 3 23 3C25.2 3 26 6 27 8"/>',
    SKIN_TEMP: '<path d="M5.5 2.5V8.2A2.1 2.1 0 1 0 7.5 8.2V2.5A1 1 0 0 0 5.5 2.5ZM12.5 10.5C15.5 10.5 17 7 20 5.5C22.2 4.3 24.5 3.6 26.5 3"/>',
    SPO2: '<path d="M6 2.2C6 2.2 2.9 6.1 2.9 8.5A3.1 3.1 0 0 0 9.1 8.5C9.1 6.1 6 2.2 6 2.2ZM12.5 5H17.5L20 10.5L22.5 6.5H27"/>',
    OTHER: '<path d="M2 8H9L12 4L16 10L19 6H26"/>',
  };
  const pastSparkSvg = (m) => `<svg class="ufuk-pa-spark" viewBox="0 0 28 14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${METRIC_SPARK[m] || METRIC_SPARK.OTHER}</svg>`;
  const TR_MON = ["Oca","Şub","Mar","Nis","May","Haz","Tem","Ağu","Eyl","Eki","Kas","Ara"];
  const TR_DAY = ["Paz","Pzt","Sal","Çar","Per","Cum","Cmt"];
  const SEV_RANK = {edge:1,warn:2,crit:3};
  function pastDateLabel(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!m) return fmtDateDmy(iso);
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (Number.isNaN(dt.getTime())) return fmtDateDmy(iso);
    return `${dt.getDate()} ${TR_MON[dt.getMonth()]} · ${TR_DAY[dt.getDay()]}`;
  }
  function pastFlagSeverity(f) {
    if (String(f?.severity || "").toUpperCase() === "CRITICAL") return "crit";
    if (f?.threshold != null && f?.value != null && Number(f.value) === Number(f.threshold)) return "edge";
    return "warn";
  }
  function pastDeltaText(f, m) {
    const val = Number(f?.value), thr = Number(f?.threshold);
    if (f?.threshold != null && f?.value != null && Number.isFinite(val) && Number.isFinite(thr)) {
      if (val === thr) return "sınırda";
      const diff = Math.round((val - thr) * 10) / 10;
      const unit = m === "SPO2" ? "%" : m === "SKIN_TEMP" ? "°" : "";
      return `${diff > 0 ? "+" : ""}${diff}${unit}`;
    }
    return f?.threshold != null ? `sınır ${f.threshold}` : "";
  }
  function pastPillHtml(f) {
    const m = String(f?.metric || "").toUpperCase();
    const info = METRIC[m];
    if (!info) {
      return `<div class="ufuk-pa-pill is-warn is-wide" data-pa-m="OTHER"><div class="ufuk-pa-pill-top"><i class="ufuk-pa-dot" aria-hidden="true"></i><span class="ufuk-pa-lbl">${e(f?.message || "Eşik uyarısı")}</span>${pastSparkSvg("OTHER")}</div></div>`;
    }
    const name = info[0];
    const sev = pastFlagSeverity(f);
    const edge = sev === "edge" || (f?.threshold != null && Number(f?.value) === Number(f?.threshold));
    const arrow = edge ? "" : (m === "HRV" || m === "SPO2" ? " ↓" : " ↑");
    const rawVal = f?.value;
    const valText = m === "SPO2"
      ? `%${rawVal}`
      : m === "SKIN_TEMP"
        ? `${Number(rawVal) > 0 ? "+" : ""}${rawVal}°C`
        : `${rawVal}`;
    const delta = pastDeltaText(f, m);
    const tip = f?.threshold != null ? `${name} · sınır ${f.threshold}` : name;
    return `<div class="ufuk-pa-pill is-${sev}" data-pa-m="${e(m)}" title="${e(tip)}">`+
      `<div class="ufuk-pa-pill-top"><i class="ufuk-pa-dot" aria-hidden="true"></i><span class="ufuk-pa-lbl">${e(name)}</span>${pastSparkSvg(m)}</div>`+
      `<div class="ufuk-pa-pill-val"><strong>${e(valText + arrow)}</strong><span class="ufuk-pa-delta">${e(delta)}</span></div></div>`;
  }
  function renderPastAlerts(previous) {
    const counts = new Map();
    let totalFlags = 0;
    const days = previous.map((day, idx) => {
      const flags = Array.isArray(day.red_flags) ? day.red_flags : [];
      totalFlags += flags.length;
      let daySev = "edge";
      const metricSet = new Set();
      flags.forEach((f) => {
        const rawM = String(f?.metric || "").toUpperCase();
        const m = METRIC[rawM] ? rawM : "OTHER";
        const sev = pastFlagSeverity(f);
        if (SEV_RANK[sev] > SEV_RANK[daySev]) daySev = sev;
        metricSet.add(m);
        if (METRIC[rawM]) {
          const cur = counts.get(m) || { count: 0, sev: "edge" };
          cur.count += 1;
          if (SEV_RANK[sev] > SEV_RANK[cur.sev]) cur.sev = sev;
          counts.set(m, cur);
        }
      });
      const n = flags.length;
      const badge = daySev === "crit" ? `Kritik · ${n}` : (n === 1 && daySev === "edge" ? "Sınırda" : `${n} ikaz`);
      const extra = idx >= 5 ? ' hidden data-pa-extra="1"' : "";
      return `<article class="ufuk-pa-day is-${daySev}" data-pa-metrics="${e([...metricSet].join(","))}"${extra}>`+
        `<header class="ufuk-pa-day-head"><strong>${e(pastDateLabel(day.log_date))}</strong><span class="ufuk-pa-badge is-${daySev}">${e(badge)}</span></header>`+
        `<div class="ufuk-pa-grid${n === 1 ? " is-single" : ""}">${flags.map(pastPillHtml).join("")}</div>`+
        `</article>`;
    }).join("");
    const freqEntries = [...counts.entries()].sort((a, b) => b[1].count - a[1].count);
    const chips = freqEntries.length
      ? `<div class="ufuk-pa-patterns" role="group" aria-label="Ölçüme göre süz">`+
        (freqEntries.length >= 2 ? `<button type="button" class="ufuk-pa-chip is-on" data-pa-filter="ALL" aria-pressed="true">Tümü · ${previous.length}</button>` : "")+
        freqEntries.map(([m, info]) =>
          `<button type="button" class="ufuk-pa-chip is-${info.sev}" data-pa-filter="${e(m)}" aria-pressed="false"><i class="ufuk-pa-dot" aria-hidden="true"></i>${e(METRIC_SHORT[m] || m)} <b>×${info.count}</b></button>`
        ).join("")+
        `</div>`
      : "";
    const more = previous.length > 5
      ? `<button type="button" class="ufuk-pa-more" data-pa-more="1">Daha eski ${previous.length - 5} günü göster</button>`
      : "";
    return `<details class="ufuk-past-alerts">`+
      `<summary class="ufuk-pa-sum"><span class="ufuk-pa-sum-title"><i class="ufuk-pa-chev" aria-hidden="true"></i>Önceki ikazlar</span><span class="ufuk-pa-sum-meta">${previous.length} gün · ${totalFlags} kayıt</span></summary>`+
      `<div class="ufuk-pa-body">${chips}${days}${more}</div></details>`;
  }
  function metricRow(f) {
    const m = String(f.metric).toUpperCase(), [name,unit] = METRIC[m];
    const fmt = x => m==="SPO2" ? "%"+x : (m==="SKIN_TEMP" && x>0 ? "+" : "")+x+unit;
    const edge = Number(f.value)===Number(f.threshold), arrow = edge ? "" : m==="HRV"||m==="SPO2" ? " ↓" : " ↑";
    return `<div class="fh-row"><span>${e(name)}</span><strong>${e(fmt(f.value)+arrow)} <small>${edge?"sınırda":"sınır "+e(String(f.threshold))}</small></strong></div>`;
  }
  // Açıklama: ilk cümle(ler); sondaki eylem cümlesi karttaki tek öneriyle tekrar etmesin.
  function why(x) {
    const s = String(x.body).trim().split(/(?<=\.)\s+/);
    if (s.length>1) s.pop();
    return `<p><b>${e(METRIC[String(x.flag.metric).toUpperCase()][0])}</b> · ${e(s.join(" "))}</p>`;
  }
  function alertBody(g) {
    const text = ALERT_TEXT[g.key];
    if (!text) return g.items.map(x=>`<p>${x.cardio?"":e(x.head)+" "}${e(x.body)}</p>`).join("");
    return (g.items.length>1?`<p class="fa-sub">${g.items.length} ölçüm kişisel sınırında veya dışında</p>`:"")+
      g.items.map(x=>metricRow(x.flag)).join("")+
      `<p class="fa-act">${e(text[g.crit?2:1])}</p>`+
      `<details><summary>Neden?</summary>${g.items.map(why).join("")}</details>`;
  }
  function alertTitle(g) {
    const first = g.items[0];
    return ALERT_TEXT[g.key]?.[0] || (first.cardio ? first.head.replace(/:\s*$/,"") : g.crit ? "Kritik ikaz" : "Eşik uyarıları");
  }
  function animateMinimizeToAlertIcon() {
    const drawer = document.getElementById("alerts-drawer");
    const target = document.getElementById("btn-alerts-toggle");
    if (!drawer || drawer.classList.contains("hidden")) return;
    drawer._vaMinAnim?.cancel?.();
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const dr = drawer.getBoundingClientRect?.();
    const tr = target?.getBoundingClientRect?.();
    if (reduced || !target || !tr || !dr || tr.width < 4 || dr.width < 4 || typeof drawer.animate !== "function") {
      drawer.classList.add("hidden");
      return;
    }
    const dx = (tr.left + tr.width / 2) - (dr.left + dr.width / 2);
    const dy = (tr.top + tr.height / 2) - (dr.top + dr.height / 2);
    const sx = Math.max(0.08, Math.min(0.22, tr.width / dr.width));
    const sy = Math.max(0.06, Math.min(0.18, tr.height / dr.height));
    drawer.dataset.vaMinimizing = "1";
    const anim = drawer.animate(
      [
        { offset: 0, transform: "translate3d(0px, 0px, 0) scale(1, 1)", borderRadius: "20px", opacity: 1 },
        { offset: 0.22, transform: `translate3d(${(dx * 0.14).toFixed(1)}px, ${(dy * 0.14 - 4).toFixed(1)}px, 0) scale(0.92, 0.90)`, borderRadius: "28px", opacity: 0.98 },
        { offset: 0.78, transform: `translate3d(${(dx * 0.92).toFixed(1)}px, ${(dy * 0.92).toFixed(1)}px, 0) scale(${(sx * 1.45).toFixed(3)}, ${(sy * 1.45).toFixed(3)})`, borderRadius: "48px", opacity: 0.55 },
        { offset: 1, transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`, borderRadius: "999px", opacity: 0 },
      ],
      { duration: 360, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" }
    );
    drawer._vaMinAnim = anim;
    anim.onfinish = () => {
      if (drawer._vaMinAnim !== anim) return;
      drawer._vaMinAnim = null;
      delete drawer.dataset.vaMinimizing;
      anim.cancel();
      drawer.classList.add("hidden");
      target.classList.remove("ufuk-alert-caught");
      void target.offsetWidth;
      target.classList.add("ufuk-alert-caught");
      target.animate?.(
        [
          { transform: "scale(1)" },
          { transform: "scale(1.2)", offset: 0.35 },
          { transform: "scale(0.94)", offset: 0.7 },
          { transform: "scale(1.03)", offset: 0.88 },
          { transform: "scale(1)" },
        ],
        { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      );
      try { navigator.vibrate?.(10); } catch (_) {}
      setTimeout(() => target.classList.remove("ufuk-alert-caught"), 480);
    };
    anim.oncancel = () => {
      if (drawer._vaMinAnim === anim) {
        drawer._vaMinAnim = null;
        delete drawer.dataset.vaMinimizing;
      }
    };
  }
  function alerts(host,items,sig) {
    acknowledged(sig);
    const groups = groupAlertItems(items);
    if (completed && reviewed.size < groups.length) groups.forEach((_,i)=>reviewed.add(i));
    host.innerHTML = groups.map((g,i)=>`<section class="fm-card fa-card${g.crit?" is-crit":""}">`+
      `<header class="fa-head"><b>${e(alertTitle(g))}</b><span>${g.crit?"Kritik":"Dikkat"}</span></header>`+alertBody(g)+
      `<button type="button" class="fr-item" data-ack="${i}">${reviewed.has(i)?"İncelendi · Geri al":"Anladım"}</button></section>`).join("");
    if (document.documentElement.hasAttribute("data-ufuk")) {
      const previous = state.biometrics.slice(1).filter(day=>Array.isArray(day.red_flags) && day.red_flags.length);
      if (previous.length) host.insertAdjacentHTML("beforeend", renderPastAlerts(previous));
    }
    host.onclick = ev => {
      const fBtn = ev.target.closest?.("[data-pa-filter]");
      if (fBtn) {
        const box = fBtn.closest(".ufuk-past-alerts");
        if (!box) return;
        const raw = fBtn.dataset.paFilter;
        const next = raw !== "ALL" && fBtn.classList.contains("is-on") ? "ALL" : raw;
        box.querySelectorAll("[data-pa-filter]").forEach((btn) => {
          const on = btn.dataset.paFilter === next;
          btn.classList.toggle("is-on", on);
          btn.setAttribute("aria-pressed", String(on));
        });
        const moreBtn = box.querySelector("[data-pa-more]");
        if (moreBtn) moreBtn.hidden = next !== "ALL";
        box.querySelectorAll(".ufuk-pa-day").forEach((card) => {
          const ms = (card.dataset.paMetrics || "").split(",").filter(Boolean);
          const isExtra = card.hasAttribute("data-pa-extra");
          const show = next === "ALL" ? (!isExtra || !moreBtn) : ms.includes(next);
          card.hidden = !show;
          card.querySelectorAll(".ufuk-pa-pill").forEach((pill) => {
            if (next === "ALL" || pill.dataset.paM === next) pill.removeAttribute("data-pa-dim");
            else pill.setAttribute("data-pa-dim", "1");
          });
        });
        return;
      }
      const mBtn = ev.target.closest?.("[data-pa-more]");
      if (mBtn) {
        const box = mBtn.closest(".ufuk-past-alerts");
        box?.querySelectorAll("[data-pa-extra]").forEach((card) => { card.hidden = false; });
        mBtn.remove();
        return;
      }
      const id = ev.target.dataset.ack;
      if (id==null || signature!==sig || !VitalArcFresh.active()) return;
      const wasCompleted = completed;
      const i = Number(id);
      if (reviewed.has(i)) reviewed.delete(i); else reviewed.add(i);
      completed = reviewed.size===groups.length;
      save();
      renderDashboard();
      if (document.documentElement.hasAttribute("data-ufuk") && !wasCompleted && completed) {
        animateMinimizeToAlertIcon();
      }
    };
  }
  return {grid,open,impact,reset,alerts,acknowledged,markAll,alertTitle,refreshPerm};
})();
