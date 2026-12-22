// İki takvim yılı, artık gün, sayfa sınırı ve değişen sorgu sonuçları.
module.exports = async (page,owner) => {
  await page.reload();
  if (!await owner()) throw Error("Yıllık rapor örnek oturumu");
  await page.evaluate(async () => {
    const check = (value,msg) => { if (!value) throw Error(msg); };
    const text = id => document.getElementById(id).textContent;
    const uid = state.auth.userId;
    const original = [sb.from, getIstanbulTodayIso, VitalArcPlan.can];
    try {
      getIstanbulTodayIso = () => "2024-12-31";
      VitalArcPlan.can = () => true;
      const bio = Array.from({length:731},(_,i)=>({
        user_id:uid, log_date:shiftIsoDate("2023-01-01",i), steps:i<365?100:200, sleep_seconds:3600
      }));
      const acts = Array.from({length:501},(_,i)=>({
        user_id:uid,activity_id:i+1,activity_type:"walking",duration_seconds:60,
        start_time_local:i===0?"2023-12-31T21:00:00Z":"2024-12-31T20:59:59Z"
      }));
      state.activities = acts.slice(-200);
      state.biometrics = bio.slice(-14).reverse();
      let failure = "", calls = 0;
      sb.from = table => {
        const days = table==="daily_biometrics";
        const records = days ? bio : acts;
        return {
          select(cols,opts){check(opts.count==="exact" && !cols.includes("*"),"Alan seçimi");return this;},
          eq(key,id){check(key==="user_id" && id===uid,"Oturum filtresi");return this;},
          order(key){check(key===(days?"log_date":"activity_id"),"Sabit sıralama");return this;},
          gte(key,val){check(val===(days?"2023-01-01":"2024-01-01T00:00:00+03:00"),"Başlangıç");return this;},
          lt(key,val){check(val===(days?"2025-01-01":"2025-01-01T00:00:00+03:00"),"Bitiş");return this;},
          async range(a,b){
            calls++;
            const data = records.slice(a,b+1);
            if (a && !days && failure==="duplicate") data[0]=records[0];
            return {data,count:records.length+(a && failure==="count"?1:0)};
          }
        };
      };
      await switchCeoMode("yearly");
      check(calls===4 && text("rep-summary").includes("501 seans"),"Tüm sayfalar ve 501 seans");
      check(text("rep-summary").includes("365 ortak gün") && text("rep-summary").includes("01.03.2024 / 01.03.2023"),"Artık yılda takvim karşılaştırması");
      check(text("yearly-exec-summary").includes("501 antrenman") && text("yearly-months-grid").includes("adım · 1 antrenman"),"İstanbul yıl sınırı");
      check(state.activities.length===200 && state.biometrics.length===14,"Ana listeleri koru");
      bio.splice(365,31);
      bio[365].steps = null;
      await switchCeoMode("yearly");
      check(text("rep-summary").includes("335 / 366 gün") && text("rep-summary").includes("333 ortak gün"),"Eksik ay ve eksik ölçüm");
      check(text("yearly-exec-summary").includes("ortalama 200 adım") && text("yearly-months-grid").includes("— adım · 1 antrenman"),"Seans bulunan eksik ay sıfır sayılmadı");
      for (failure of ["duplicate","count"]) {
        await switchCeoMode("yearly");
        check(text("rep-summary").includes("doğrulanamadı") && document.querySelector("#ceo-yearly-view").classList.contains("hidden"),"Kısmi sonucu gösterme");
      }
      failure = "";
      const pending = switchCeoMode("yearly");
      await switchCeoMode("weekly");
      await pending;
      check(!text("rep-summary").includes("501 seans"),"Geciken yıllık yanıt haftayı değiştirmedi");
      const before = calls;
      VitalArcPlan.can = () => false;
      await switchCeoMode("yearly");
      check(calls===before && text("rep-summary").includes("Plus"),"Yetkisiz geçmiş sorgusu yok");
    } finally {
      [sb.from, getIstanbulTodayIso, VitalArcPlan.can] = original;
    }
  });
};
