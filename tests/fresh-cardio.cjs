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
    check(q("#fresh-graphs").querySelectorAll(".lab-carousel-slide").length===13,"Eski kart sayısı");
    q("#fresh-graphs").remove();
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
      check(q("#fm-metric").open,"Haftalık "+key);
      q("#fm-metric [data-all-charts]").click();
      check(detail.open && q("#cardio-"+key).offsetWidth && detail.scrollWidth<=detail.clientWidth+1,"Kayıtlar "+key);
      detail.close();
      VitalArcHealthDetail.open(key);
      q('[data-fh="records:'+key+'"]').click();
      check(detail.open && !q("#fh-detail").open,"Sağlık "+key);
      detail.close();
    }
    focusHomeMetric("bp");
    for (const range of ["30","90","all"]) {
      q('[data-bp-range="'+range+'"]').click();
      const points=Chart.getChart("labBpChart").data.datasets[0].data;
      check(points.length===2 && points.some(p=>p.y[1]===113),"Oturum ortalaması "+range);
    }
    check(q("#lab-bp-doctor [data-bpdoc-act=report]") && q("#lab-bp-history .bp-dev-legend"),"Plan ve cihaz");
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
    window.confirm=()=>false;
    await c.deleteBp("new2");
    check(records.blood_pressure_logs.length===5,"Silme iptali");
    window.confirm=()=>true;
    await c.deleteBp("new2");
    check(records.blood_pressure_logs.length===4,"Ölçüm silme");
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
    events.backButton();
    check(detail.open && q("#cardio-ecg").offsetWidth,"EKG kayıtlarına dönüş");
    events.backButton();
    check(!detail.open,"Android geri");
    focusHomeMetric("ecg");
    await c.deleteEcg("new3");
    check(records.ecg_records.length===2 && !q("#lab-ecg-latest").textContent.includes("Örnek"),"EKG silme");
    c.clearSession();
    check(!detail.open && !q("#inp-bp-note").value,"Oturum kapanışı");
  });
  console.log("Bağımsız tansiyon ve EKG akışları geçti.");
};
