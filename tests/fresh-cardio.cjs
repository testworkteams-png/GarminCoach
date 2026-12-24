// Eski grafik penceresi ve içeriği DOM'da yokken yalnız bellek içi kayıtlar kullanılır.
module.exports = async (page,owner) => {
  await page.reload();
  if (!await owner()) throw Error("Kardiyo test oturumu");
  await page.setViewportSize({width:320,height:740});
  await page.evaluate(async()=>{
    const q = s=>document.querySelector(s);
    const check = (ok,msg)=>{if (!ok) throw Error(msg);};
    const detail=q("#cardio-detail"), c=VitalArcCardio;
    const today=getIstanbulTodayIso();
    state.settings={home_layout:{}};
    state.biometrics=[{log_date:today,rhr:60}];
    VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
    renderDashboard();
    const records={
      blood_pressure_logs:[60,10,0].map((m,i)=>({id:"b"+i,measured_at:today+"T"+(m===60?"09:00":m?"08:10":"08:00")+":00+03:00",systolic:110+i*2,diastolic:70,pulse_bpm:65,source:"manual"})),
      ecg_records:[0,1].map(i=>({id:"e"+i,recorded_at:shiftIsoDate(today,-i)+"T09:00:00+03:00",classification:"sinus_rhythm",avg_hr:60+i,source:"manual"}))
    };
    let seq=0;
    const fake={from(table){
      const rows=records[table] || [];
      return {
        insert(r){rows.unshift({...r,id:"new"+(++seq)});return {error:null};},
        select(){return this;},eq(){return this;},order(){return this;},limit(){return {data:rows.slice()};},
        delete(){return {eq:(key,id)=>({eq:(user,uid)=>{
          check(key==="id" && user==="user_id" && uid===state.auth.userId,"Silme kapsamı");
          rows.splice(rows.findIndex(r=>r.id===id),1);
          return {error:null};
        }})};}
      };
    }};
    c.init({sb:fake,getAuth:()=>state.auth,escapeHtml,onChanged:reload=>{if(reload) renderDashboard();}});
    c.setData(records.blood_pressure_logs.slice(),records.ecg_records.slice());
    for (const key of ["bp","ecg"]) {
      const row=[...document.querySelectorAll(".home-bar-row")].find(el=>el.dataset.onClick.includes("'"+key+"'"));
      row.click();
      check(detail.open && q("#cardio-"+key).offsetWidth && detail.scrollWidth<=detail.clientWidth+1,"Kayıtlar "+key);
      detail.close();
      VitalArcHealthDetail.open(key);
      check(detail.open && !q("#fh-detail").open,"Sağlık "+key);
      detail.close();
    }
    // v556 — Arka plan çizimi son kayıttan gelir: kesikli çizgiler büyük ve küçük tansiyonun yeri, iz kaydın hızında.
    const drawn = (key,record)=>{
      c.setData(key==="bp" ? [{...records.blood_pressure_logs[0],...record}] : [],key==="ecg" ? [{...records.ecg_records[0],...record}] : []);
      c.openDetail(key);
      const html = q("#lab-"+key+"-latest .mp-scene")?.innerHTML || "";
      detail.close();
      return html;
    };
    const lines = record=>[...drawn("bp",record).matchAll(/d="M0 ([\d.]+)H384"/g)].map(m=>Number(m[1]));
    const [calm,tense] = [lines({systolic:118,diastolic:76}),lines({systolic:131,diastolic:84})];
    check(calm.length===2 && calm[0]<calm[1] && tense[0]<calm[0] && tense[1]<calm[1],"Tansiyon çizimi "+[calm,tense]);
    const traces = [{avg_hr:62},{avg_hr:70},{avg_hr:70,classification:"afib"}].map(record=>drawn("ecg",record));
    check(new Set(traces).size===3 && traces.every(html=>html.includes("<path") && !html.includes("NaN")),"EKG çizimi hız ve ritimle değişir");
    check(!drawn("ecg",{avg_hr:null}),"Nabzı olmayan EKG kaydında çizim yok");
    c.setData(records.blood_pressure_logs.slice(),records.ecg_records.slice());
    focusHomeMetric("bp");
    for (const range of ["30","90","all"]) {
      q('[data-bp-range="'+range+'"]').click();
      const points=Chart.getChart("labBpChart").data.datasets[0].data;
      check(points.length===2 && points.some(p=>p.y[1]===113),"Oturum ortalaması "+range);
    }
    check(q("#lab-bp-doctor [data-bpdoc-act=report]") && q("#lab-bp-legend").textContent.startsWith("Elle"),"Plan ve cihaz");
    c.toggleBpForm(true);
    q("#inp-bp-note").value="Taslak";
    detail.close();
    openQuickAddSheet();
    quickAdd("bp");
    q("#qa-bp-sys").value=115;
    q("#qa-bp-dia").value=73;
    await quickAddSaveBp();
    check(records.blood_pressure_logs[0].note===null && q("#inp-bp-note").value==="Taslak","Hızlı ekleme taslağı değiştirdi");
    focusHomeMetric("bp");
    q("#inp-bp-sys").value=114;
    q("#inp-bp-dia").value=72;
    await c.saveBpForm();
    check(q("#lab-bp-latest").textContent.includes("Taslak") && q("#bp-add-form").classList.contains("hidden"),"Notlu ölçüm");
    const sheet=q("#va-confirm");
    let pending=c.deleteBp("new2");
    await new Promise(r=>setTimeout(r,30));
    check(sheet.open && q("#va-confirm-ok").textContent==="Sil" && q("#va-confirm-ok").classList.contains("is-danger") && document.activeElement===q("#va-confirm-cancel"),"Silme onay penceresi");
    q("#va-confirm-cancel").click();
    await pending;
    check(records.blood_pressure_logs.length===5 && !sheet.open,"Silme iptali");
    pending=c.deleteBp("new2");
    await new Promise(r=>setTimeout(r,30));
    q("#va-confirm-ok").click();
    await pending;
    check(records.blood_pressure_logs.length===4,"Ölçüm silme");
    const toastEl=q("#toast");
    showToast("✓ Tansiyon kaydı silindi.");
    check(toastEl.dataset.type==="success" && toastEl.getAttribute("role")==="status" && !toastEl.textContent.includes("✓") && toastEl.querySelector(".toast-ico"),"Başarı mesajı türü");
    showToast("Silinemedi: örnek");
    check(toastEl.dataset.type==="error" && toastEl.getAttribute("role")==="alert","Hata mesajı türü");
    showToast("Konum alınamadı. Önceki konum korundu.");
    check(toastEl.dataset.type==="warning","Uyarı mesajı türü");
    showToast("Antrenman kaydediliyor...");
    check(toastEl.dataset.type==="progress","İlerleme mesajı türü");
    check(!q("#home-live-meta").classList.contains("va-skel") && !q("#home-live-meta").hasAttribute("aria-busy"),"Veri gelince iskelet kalkar");
    const skelEl=document.createElement("div");
    document.body.appendChild(skelEl);
    let skelRetry=0;
    VitalArcSkeleton.watch(skelEl,{timeout:20,retry:()=>skelRetry++});
    check(skelEl.classList.contains("va-skel") && skelEl.getAttribute("aria-busy")==="true","İskelet başlar");
    await new Promise(r=>setTimeout(r,60));
    check(skelEl.classList.contains("va-skel-fail") && skelEl.querySelector(".va-skel-retry"),"Gecikmede tekrar dene satırı");
    skelEl.querySelector(".va-skel-retry").click();
    skelEl.textContent="Veri";
    await new Promise(r=>setTimeout(r,0));
    check(skelRetry===1 && !skelEl.classList.contains("va-skel") && !skelEl.classList.contains("va-skel-fail"),"Tekrar dene ve veri");
    skelEl.remove();
    let retried=0;
    showToast("Kaydedilemedi",{type:"error",action:{label:"Tekrar dene",onClick:()=>retried++}});
    toastEl.querySelector(".toast-action").click();
    check(retried===1 && !toastEl.classList.contains("show"),"Mesaj eylemi");
    detail.close();
    openQuickAddSheet();
    quickAdd("ecg_manual");
    check(detail.open && q("#ecg-add-form").offsetWidth && q("#lab-ecg-dist").textContent.includes("%"),"Manuel EKG ve dağılım");
    q("#inp-ecg-hr").value=65;
    q("#inp-ecg-sym").value="Örnek";
    await c.saveEcgForm();
    check(q("#lab-ecg-latest").textContent.includes("Örnek") && Chart.getChart("labEcgChart"),"EKG sonucu ve trend");
    q("#lab-ecg-history [data-ecg-open]").click();
    check(q("#ecg-sheet.open .ecg-result") && !detail.open,"EKG sonuç katmanı");
    const events={};
    window.Capacitor={Plugins:{App:{addListener:(k,f)=>events[k]=f}}};
    initCapacitorBackButton();
    const backConfirm=VitalArcConfirm({title:"Geri tuşu",action:"Sil",danger:true});
    events.backButton();
    check(await backConfirm===false && !q("#va-confirm").open && q("#ecg-sheet.open"),"Geri tuşu önce onay penceresini kapatır");
    events.backButton();
    check(detail.open && q("#cardio-ecg").offsetWidth,"EKG kayıtlarına dönüş");
    events.backButton();
    check(!detail.open,"Android geri");
    focusHomeMetric("ecg");
    const ecgDelete=c.deleteEcg("new3");
    await new Promise(r=>setTimeout(r,30));
    check(q("#va-confirm").open && q("#va-confirm-title").textContent==="EKG kaydı silinsin mi?","EKG silme onay penceresi");
    q("#va-confirm-ok").click();
    await ecgDelete;
    check(records.ecg_records.length===2 && !q("#lab-ecg-latest").textContent.includes("Örnek"),"EKG silme");
    c.clearSession();
    check(!detail.open && !q("#inp-bp-note").value,"Oturum kapanışı");
  });
  // Dönem, liste, karşılaştırma, okuma hatası ve Temel üyelikte açık kalan bölümler.
  await page.evaluate(async()=>{
    const q = s=>document.querySelector(s), all = s=>[...document.querySelectorAll(s)], seen = s=>Boolean(q(s)?.offsetWidth);
    const check = (ok,msg)=>{if (!ok) throw Error(msg);};
    const detail=q("#cardio-detail"), c=VitalArcCardio, today=getIstanbulTodayIso();
    const labels = ()=>Chart.getChart("labBpChart").scales.x.ticks.map(t=>t.label).join(), short = n=>AR_WD.format(new Date(shiftIsoDate(today,-n)+"T12:00:00Z"));
    // 40 gün, günde bir ölçüm. 3 ve 5 gün önce ölçüm yok.
    const logs=Array.from({length:40},(_,i)=>({id:"p"+i,measured_at:shiftIsoDate(today,-i)+"T00:05:00+03:00",systolic:120+i,diastolic:80,pulse_bpm:60,
      source:"health_connect",origin_app:i%2?"com.samsung.android.shealthmonitor":"com.omronhealthcare.omronconnect"})).filter((r,i)=>i!==3 && i!==5);
    const ecgs=Array.from({length:7},(_,i)=>({id:"q"+i,recorded_at:shiftIsoDate(today,-i)+"T00:06:00+03:00",classification:i?"sinus_rhythm":"afib",avg_hr:60+i,source:"manual"}));
    state.biometrics=Array.from({length:40},(_,i)=>({log_date:shiftIsoDate(today,-i),rhr:50+i}));
    state.bpLoadError=state.ecgLoadError=false;
    c.setData(logs,ecgs);
    c.openDetail("bp");
    q('[data-bp-range="7"]').click();
    check(q("#lab-bp-latest").innerText.replace(/\s+/g," ")==="Bugün · 00:05 · OMRON 120/80 mmHg 7 gün ort. 123/80 Normal · nabız 60 bpm","Son ölçüm ve dönem ortalaması");
    check(labels()===[6,5,4,3,2,1,0].map(short).join() && q("#lab-bp-card .mp-head span").textContent.endsWith("5\u00a0ölçüm"),"7 günün hepsi eksende");
    check(q("#lab-bp-facts").innerText.replace(/\s+/g," ").startsWith("En düşük 120/80") && q("#lab-bp-facts").innerText.includes("126/80"),"Dönemin uçları");
    q("#btn-bp-pair").click();
    check(seen("#lab-bp-pair") && all("#lab-bp-pair .mp-ticks span").map(e=>e.textContent).join()===labels() && q("#lab-bp-pair .mp-head").textContent.includes("50 bpm"),"Aynı günlerin dinlenik nabzı");
    q("#lab-bp-pair input").value=0;
    q("#lab-bp-pair input").dispatchEvent(new Event("input"));
    check(q("#lab-bp-pair .mp-head").textContent.includes("56 bpm"),"Karşılaştırmada gün seçimi");
    q('[data-bp-range="30"]').click();
    check(q("#lab-bp-insights").textContent.includes("Ortalama "+q("#lab-bp-latest .mp-side b").textContent) && c.getBpLogs().filter(r=>Date.parse(r.measured_at)>=c.bpSince(30)).length===28,"30 gün iki yerde aynı");
    check(!q("#lab-bp-latest .mp-scene"),"Karşılaştırmada çizim kapanır");
    q("#btn-bp-pair").click();
    check(!seen("#lab-bp-pair") && seen("#lab-bp-latest .mp-scene"),"Karşılaştırma kapanır");
    check(all("#lab-bp-history .fh-bp-row").length===15,"Kısa liste");
    q("#lab-bp-history [data-cardio-all]").click();
    check(all("#lab-bp-history .fh-bp-row").length===38 && !q("#lab-bp-history [data-cardio-all]"),"Bütün ölçümler");
    q('[data-bp-device="Galaxy Watch"]').click();
    check(all("#lab-bp-history .fh-bp-row").length===18 && all("#lab-bp-history .cardio-del-btn").length===18,"Cihaz süzgeci");
    // Eski ölçümde dönem son ölçümde biter.
    c.setData(logs.slice(20),[]);
    q('[data-bp-range="7"]').click();
    check(q("#lab-bp-card h3").textContent==="7 gün" && q("#lab-bp-card .mp-head span").textContent.endsWith("7\u00a0ölçüm"),"Eski ölçümde dönem");
    q("#btn-bp-advice").click();
    check(!detail.open && q("#tab-bp").classList.contains("active"),"Tansiyon sayfası");
    c.openDetail("bp",false,"Tansiyon");
    check(q("#cardio-from").textContent==="Tansiyon" && !seen("#btn-bp-advice"),"Geldiği sayfaya dönüş adı");
    detail.close();
    openProfileTab("dashboard");

    VitalArcPlan.initForUser({plan_tier:"free"},{userId:"free"});
    c.setData(logs,ecgs);
    c.openDetail("bp");
    check(q("#cardio-from").textContent==="Bugün" && seen("#lab-bp-latest .mp-value") && seen("#labBpChart") && labels()===[6,5,4,3,2,1,0].map(short).join(),"Temel değer ve 7 gün");
    check(!seen("#lab-bp-range") && !seen("#cardio-detail .va-wide-btn") && !q("#lab-bp-history .cardio-del-btn") && seen("#cardio-bp-lab .plan-lock-card") && !seen("#lab-bp-doctor") && !seen("#lab-bp-insights"),"Temel sınırları");
    q("#lab-bp-history [data-cardio-all]").click();
    check(all("#lab-bp-history .fh-bp-row").length===38 && seen("#btn-bp-advice"),"Temel ölçüm listesi ve rapor yolu");
    check(detail.scrollWidth<=detail.clientWidth,"Tansiyon taşması");
    detail.close();
    c.openDetail("ecg");
    check(q("#lab-ecg-latest .mp-value").textContent==="Düzensiz ritim" && q("#lab-ecg-latest .is-danger") && all("#lab-ecg-history [data-ecg-open]").length===5 && seen("#cardio-ecg-lab .plan-lock-card") && !seen("#lab-ecg-dist"),"Temel EKG");
    q("#lab-ecg-history [data-cardio-all]").click();
    check(all("#lab-ecg-history [data-ecg-open]").length===7,"Bütün EKG kayıtları");
    c.toggleEcgForm();
    check(!detail.open && !seen("#ecg-add-form") && !q("#plan-upgrade-modal").classList.contains("hidden"),"Temel elle EKG");
    VitalArcPlan.closeUpgradeModal();

    VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
    state.bpLoadError=state.ecgLoadError=true;
    c.setData([],[]);
    for (const [key,text] of [["bp","Ölçümler alınamadı."],["ecg","EKG kayıtları alınamadı."]]) {
      c.openDetail(key);
      check(q("#lab-"+key+"-latest").textContent.startsWith(text) && !seen("#lab-"+key+"-history") && !seen("#cardio-"+key+" canvas"),"Okuma hatası "+key);
      detail.close();
    }
    state.bpLoadError=state.ecgLoadError=false;
  });
  console.log("Bağımsız tansiyon ve EKG akışları geçti.");
};
