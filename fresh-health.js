// Fresh ayrıntıları yalnız oturumda yüklenmiş kayıtları okur.
window.VitalArcHealthDetail = (() => {
  const dialog = document.getElementById("fh-detail");
  const menu = document.getElementById("fh-grid");
  const e = value => escapeHtml(value);
  const today = () => getIstanbulTodayIso();
  const dateOf = ms => new Date(ms).toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"});
  const number = (v,u="") => Number.isFinite(v) ? v.toLocaleString("tr-TR",{maximumFractionDigits:2})+u : "—";
  const fmtDelta = (cur,prev,u="") => {
    if (!Number.isFinite(cur) || !Number.isFinite(prev)) return "—";
    const d = Math.round((cur - prev)*100)/100;
    if (d === 0) return "Değişim yok";
    return (d>0?"+":"−")+number(Math.abs(d),u);
  };
  const duration = s => {
    if (!Number.isFinite(s)) return "—";
    const minutes = Math.round(s/60);
    return minutes<60 ? minutes+" dk" : Math.floor(minutes/60)+" sa "+minutes%60+" dk";
  };
  const action = (key,text,on=false) => `<button type="button" data-fh="${e(key)}" aria-pressed="${on}">${e(text)}</button>`;
  const row = (name,value) => `<div class="fh-row"><span>${e(name)}</span><strong>${e(value)}</strong></div>`;
  const card = (title,body) => `<section class="fm-card"><b>${e(title)}</b>${body}</section>`;
  const mean = values => values.length ? values.reduce((n,v)=>n+v,0)/values.length : null;
  // Bu ölçümler kendi ekranında açılır; pencerede vücut, tahlil, ilaç, bulgular, cilt sıcaklığı ve uyku ritmi kalır.
  const screens = {heart:"hr", hr:"hr", hrv:"hrv", sleep:"sleep", resp:"resp_spo2", resp_spo2:"resp_spo2", bb:"bb", stress:"stress", bp:"bp", ecg:"ecg"};
  const titles = {body:"Vücut analizi", labs:"Tahliller", meds:"İlaç ve takviye", findings:"Kişisel bulgular", temp:"Cilt sıcaklığı", rhythm:"Uyku", why_hrv:"HRV’mi ne etkiliyor?", why_hr:"Nabzımı ne etkiliyor?"};
  const tabs = {rhythm:["Bulgular","Ritim"], body:["Özet","Geçmiş","Karşılaştır"],
    meds:["Bugün","Listem","Geçmiş"], labs:["Sonuçlar","Değişim","Raporlar"]};
  // v396 — Ayrıntıda ve kutucukta gösterilen Health Connect türleri (izin kapalıysa bağlamsal satır).
  const PERM = {heart:"heart_rate,resting_hr", bp:"blood_pressure", sleep:"sleep", rhythm:"sleep", temp:"skin_temp", body:"weight,body_fat"};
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
    menu.innerHTML = tiles.map(([k,label,value,time]) => {
      const daily = k==="sleep" || k==="heart";
      const date = daily && time ? time : today();
      const trend = daily ? VitalArcFresh.trend(k==="heart" ? "hr" : k, bio) : "";
      let note = time;
      if (daily && time) note = time===today() ? "Bugün" : fmtDateDmy(time);
      if (k==="bp" && bp) note = [VitalArcCardio.bpDevice(bp).short,time].filter(Boolean).join(" · ");
      if (!note) note = (k==="bp" && state.bpLoadError || k==="body" && GarminBodyScale.loadFailed()) ? "Okunamadı" :
        daily ? VitalArcHcDiag.emptyText(PERM[k]) : VitalArcHcDiag.missingPerms(PERM[k]).length ? "İzin kapalı" :
        (k==="bp" ? state.bpLoadError : GarminBodyScale.loadFailed())===false ? "Ölçüm ekle" : "Veri bekleniyor";
      return `<button type="button" class="fh-metric" data-fh="${k}" data-date="${e(date)}">${label}${trend}<strong>${e(value)}</strong><small>${e(note)}</small></button>`;
    }).join("") +
      ["meds","findings","bb","temp"].map(k =>
      `<button type="button" data-fh="${k}">${VitalArcFresh.icon(k)}${titles[k] || "Vital Enerji"}</button>`).join("");
  }
  function open(k,d="",part=0) {
    if (!VitalArcFresh.active()) return false;
    if (Object.hasOwn(screens,k)) return openMeasureDetail(screens[k],d);
    if (!Object.hasOwn(titles,k)) return false;
    key = k;
    tab = part;
    date = weekEnd = d || today();
    range = 7;
    source = "";
    first = test = report = 0;
    second = 1;
    abnormal = false;
    draw();
    if (!dialog.open) dialog.showModal();
    VitalArcUfuk.refreshSegBars();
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
    const reactions = key === "findings" ? reactionCards(date) : "";
    return (reactions ? card("Vücut tepkileri · 14 gün",reactions) : "") + (key === "rhythm" ? compared("sleep") : "") + card("Adım ve ertesi sabahın uykusu",`<p>Son 30 gece · ${data.length} eşleşme</p>${summary}
      <p>Önceki günün adım sayısına göre iki grubun ortalaması. Bu ilişki neden göstermez.</p>`)+
      "<details><summary>Gün gün karşılaştır</summary>"+data.map(x=>row(fmtDateDmy(x.date),number(x.steps)+" adım · "+duration(x.sleep))).join("")+"</details>";
  }
  // v567 — Ölçümün "ne etkiliyor" bulguları. Ne yapılacağını burası değil, ölçüm ekranındaki Bugün kartı söyler; iki ayrı öneri çıkmaz.
  function compared(k) {
    if (!VitalArcPlan.can("biometrics_lab")) return "";
    const {found,rest} = VitalArcFinding.effects(state,k);
    const plain = text => { const t = text.replace("≤","en çok").replace("≥","en az"); return t[0].toLocaleUpperCase("tr-TR")+t.slice(1); };
    return found.map(f=>`<section class="fm-card fh-effect"><p>${e(f.text)}</p>${
      f.bars.map(b=>row(plain(b.label)+" · "+b.n+" gün",b.txt)).join("")}</section>`).join("")+
      (rest.length ? `<section class="fm-card fh-effect">${rest.map(text=>`<p>${e(text)}</p>`).join("")}</section>` : "")+
      '<p class="mp-note">Son 90 günün karşılaştırması. İkisinin birlikte değiştiğini gösterir, birinin öbürüne yol açtığını kanıtlamaz.</p>';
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
  const dayField = () => `<label>Gün<input type="date" data-field="date" max="${today()}" value="${date}"></label>`;
  function rhythm() {
    return dayField()+(tab ? sleepRhythm() : findings());
  }
  function temp() {
    const fields = [["Referanstan fark","skin_temp_deviation"," °C"],["Gece HRV","hrv_nightly_avg"," ms"],["Dinlenik nabız","rhr"," bpm"]];
    const [,field,unit] = fields[0], fmt = v => number(v,unit);
    const [r,...prior] = days(7), previous = prior[0];
    const extra = r.raw_payload?.telemetry_extra || {};
    const values = prior.map(p=>p[field]).filter(Number.isFinite);
    const v = r[field], avg = mean(values), waiting = VitalArcHcDiag.emptyText(PERM.temp,["skin_temp"]);
    const diff = Math.round((v-avg)*100)/100;
    const src = [extra.field_sources?.[field]?.s || extra.field_sources?.skin_temp?.s || extra.source_app || r.raw_payload?.source_app].flat().map(activitySourceLabel).filter(Boolean).join(" + ");
    const last = (state.biometrics||[]).find(p=>p.log_date<date && Number.isFinite(p[field]));
    const render = (label,left,right) => `<div><span>${e(label)}</span><b>${e(left)}</b><b>${e(right)}</b></div>`;
    return dayField()+'<div class="fh-week-strip fh-calendar">'+days(7,weekEnd).reverse().map(({log_date:d})=>{
      const weekday = ["Paz","Pzt","Sal","Çar","Per","Cum","Cmt"][new Date(d).getUTCDay()];
      return `<button type="button" data-fh="date:${e(d)}" aria-label="${e(fmtDateDmy(d))}" aria-pressed="${date===d}">${weekday}<b>${Number(d.slice(8))}</b></button>`;
    }).join("")+"</div>"+(Number.isFinite(v) ? "" : "<p>"+waiting+"</p>")+
      '<section class="fm-card fh-pair">'+render("Önceki gün",fmtDateDmy(previous.log_date).slice(0,5),fmtDateDmy(date).slice(0,5))+
      fields.map(([title,col,suffix])=>{
        const change = r[col]-previous[col];
        const delta = Number.isFinite(r[col]) && Number.isFinite(previous[col]) ? (change>0?"+":change<0?"−":"")+number(Math.abs(change),suffix) : "—";
        return render(title,number(previous[col],suffix),number(r[col],suffix))+`<small>Önceki günden fark · ${e(delta)}</small>`;
      }).join("")+"</section><p>Cihazın bildirdiği sıcaklık sapması.</p>"+
      `<details class="fm-card"><summary>Cilt sıcaklığı · Kaynak ve ortalama</summary><p>${Number.isFinite(v) ? e(src || "Kaynak belirtilmemiş") : waiting+(last?" · Son kayıt "+e(last.log_date):"")}</p>`+
      (avg==null ? "" : row("Önceki "+values.length+" gün ort.",fmt(avg))+
      (Number.isFinite(v) ? row("Ortalamadan fark",(diff>0?"+":diff<0?"−":"")+fmt(Math.abs(diff))) : ""))+"</details>";
  }
  function sources(records,label) {
    const names = ["",...new Set(records.map(label))];
    return `<div class="fh-tabs">${names.map(n=>action("source:"+n,n||"Tümü",n===source)).join("")}</div>`;
  }
  function body() {
    const records = GarminBodyScale.getRecords(), label = GarminBodyScale.scaleSource;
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
    const point = p => row(fmtDateDmy(p.date),number(p.value)+" "+p.unit)+row("Referans",p.ref_low==null && p.ref_high==null ? "Belirtilmemiş" : number(p.ref_low)+" – "+number(p.ref_high));
    if (tab===2 || !series.length) return action("section:labs","Raporları aç ve tahlil ekle");
    if (!tab) {
      const id = p => p.report_id || p.date;
      const reports = [...new Map(series.flatMap(s=>s.points.map(p=>[id(p),p]))).values()].sort((a,b)=>b.date.localeCompare(a.date));
      const selected = reports[report] || reports[0];
      const tests = series.flatMap((s,i)=>s.points.filter(p=>id(p)===id(selected)).map(p=>({s,i,p})));
      const results = tests.filter(({p})=>!abnormal || ["low","high"].includes(p.flag));
      return select("Rapor","report",reports.map((r,i)=>fmtDateDmy(r.date)+" · "+(r.lab_name || "Rapor "+(i+1))),report)+
        row("Gösterilen sonuç",results.length+" / "+tests.length)+action("filter","Aralık dışı",abnormal)+
        results.map(({s,i,p})=>card(s.name,point(p)+action("lab:"+i,"Değişim"))).join("");
    }
    const s = series[test] || series[0];
    const points = [...s.points].reverse();
    return select("Test","test",series.map(x=>x.name),test)+points.map((p,i)=>{
      const prev = points[i+1];
      return card(p.lab_name || s.name,point(p)+(prev ? row("Fark",p.unit && p.unit===prev.unit ? fmtDelta(p.value,prev.value," "+p.unit) : "Birimler karşılaştırılamıyor") : ""));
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
      return progress+card(fmtDateDmy(d.log_date),slots.map(x=>row([x.slot,x.name,x.dose].filter(Boolean).join(" · "),x.taken?"Alındı":"Kayıt yok")+
        (tab ? "" : action("dose:"+JSON.stringify([d.log_date,x.id,x.slot,x.taken,x.dose]),x.taken?"Alımı geri al":"Aldım"))).join("")+
        action("medDay:"+d.log_date,slots.length?"Saatleri incele":"Gerektiğinde kullanılanlar"));
    }).join("");
  }
  function draw() {
    const labels = tabs[key] || [], perm = PERM[key] || "";
    const content = ({body,labs,meds,findings,temp,rhythm,why_hrv:()=>compared("hrv"),why_hr:()=>compared("hr")})[key]();
    const bars = dialog.open ? [...dialog.querySelectorAll(".fh-tabs")] : [];
    dialog.innerHTML = `<header><h2 id="fh-title">${titles[key]}</h2>${action("close","Kapat")}</header>
      ${labels.length ? `<div class="fh-tabs">${labels.map((label,i)=>action("tab:"+i,label,tab===i)).join("")}</div>` : ""}
      <div data-hc-perm="${e(perm)}">${window.VitalArcHcDiag?.permRowHtml?.(perm) || ""}</div>${content}`;
    // v560 — Düğmeleri aynı kalan çubuk yeniden kurulmaz: vurgusu yerinde durur, seçim değiştiyse eski yerinden kayar.
    dialog.querySelectorAll(".fh-tabs").forEach(bar=>{
      const old = bars.find(b=>b.textContent===bar.textContent);
      if (!old) return;
      old.querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-pressed",bar.children[i].getAttribute("aria-pressed")));
      bar.replaceWith(old);
    });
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
    else {
      dialog.close();
      if (cmd==="section") openHealthSection(arg);
      if (cmd==="addScale" && typeof openManualScaleModal==="function") openManualScaleModal();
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
  const METRIC_ICON = {RHR:"hr",HRV:"hrv",RESP:"resp",SLEEP_STRESS:"stress",SKIN_TEMP:"temp",SPO2:"resp_spo2"};
  const pastIcon = (m) => VitalArcFresh.icon(METRIC_ICON[m] || "findings").replace("<svg ", '<svg class="ufuk-pa-ic" ');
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
      return `<div class="ufuk-pa-pill is-warn is-wide" data-pa-m="OTHER"><div class="ufuk-pa-pill-top"><i class="ufuk-pa-dot" aria-hidden="true"></i><span class="ufuk-pa-lbl">${e(f?.message || "Eşik uyarısı")}</span>${pastIcon("OTHER")}</div></div>`;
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
      `<div class="ufuk-pa-pill-top"><i class="ufuk-pa-dot" aria-hidden="true"></i><span class="ufuk-pa-lbl">${e(name)}</span>${pastIcon(m)}</div>`+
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
  // Garmin dinlenik nabzın ölçüm saatini göndermez. Nabzın en düşük seyrettiği yarım saat günün eğrisinden bulunur.
  // Yalnız 2 dakikalık eğri (hr_2min) kullanılır; eski günlerin seyrek dizisi yarım saati ayırmaya yetmez.
  function calmSpan(day) {
    const list = day?.raw_payload?.telemetry_extra?.hr_2min || [], size = 15;
    let best = null;
    for (let i=0; i+size<=list.length; i++) {
      const known = list.slice(i,i+size).filter(v=>v>0);
      if (known.length<12) continue;
      const avg = mean(known);
      if (!best || avg<best.avg) best = {avg,i};
    }
    if (!best) return "";
    const clock = slot => String(Math.floor(slot/30)).padStart(2,"0")+":"+String(slot%30*2).padStart(2,"0");
    return clock(best.i)+"–"+clock(best.i+size);
  }
  function alertBody(g,span) {
    const text = ALERT_TEXT[g.key], isRhr = x => String(x.flag?.metric).toUpperCase()==="RHR";
    if (!text) return g.items.map(x=>`<p>${x.cardio?"":e(x.head)+" "}${e(x.body)}</p>`).join("");
    return (g.items.length>1?`<p class="fa-sub">${g.items.length} ölçüm kişisel sınırında veya dışında</p>`:"")+
      g.items.map(x=>metricRow(x.flag)+(span && isRhr(x) ? `<div class="fh-row"><span>En sakin aralık</span><strong>${e(span)} <small>hesaplanan</small></strong></div>` : "")).join("")+
      `<p class="fa-act">${e(text[g.crit?2:1])}</p>`+
      `<details><summary>Neden?</summary>${g.items.map(x=>why(x)+(span && isRhr(x) ? "<p>Garmin dinlenik nabzın saatini göndermez. En sakin aralık, o günün şimdiye kadarki nabız kaydında ortalamanın en düşük olduğu yarım saattir.</p>" : "")).join("")}</details>`;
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
      triggerHapticTap(10, "confirm");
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
    const span = isHcAccount() ? "" : calmSpan(state.biometrics[0]);
    host.innerHTML = groups.map((g,i)=>`<section class="fm-card fa-card${g.crit?" is-crit":""}">`+
      `<header class="fa-head"><b>${e(alertTitle(g))}</b><span>${g.crit?"Kritik":"Dikkat"}</span></header>`+alertBody(g,span)+
      `<button type="button" class="fr-item" data-ack="${i}">${reviewed.has(i)?"İncelendi · Geri al":"Anladım"}</button></section>`).join("");
    const previous = state.biometrics.slice(1).filter(day=>Array.isArray(day.red_flags) && day.red_flags.length);
    if (previous.length) host.insertAdjacentHTML("beforeend", renderPastAlerts(previous));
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
      if (!wasCompleted && completed) {
        animateMinimizeToAlertIcon();
      }
    };
  }
  return {grid,open,impact,reset,alerts,acknowledged,markAll,alertTitle,refreshPerm};
})();
