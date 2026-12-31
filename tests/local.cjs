// Gerçek yerel Auth, Edge ve PostgREST. Oturum bilgilerini çıktıya yazma.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const visual = process.argv.includes("--visual");
const site = visual ? "http://127.0.0.1:4173" : "http://127.0.0.1:4174";
const api = "http://127.0.0.1:54321";
const accounts = visual ? null : JSON.parse(fs.readFileSync(process.env.HOME + "/.local/vitalarc/local/accounts.json"));
const engine = site + "/functions/v1/garmin-coach-engine";

async function run() {
  const browser = await chromium.launch({ channel:"chrome" });
  try {
    const shots = visual && fs.mkdtempSync("/private/tmp/vitalarc-ui-");
    const loginUrl = site + "/demo-login/";
    for (const [method,brand,origin,expected] of [
      ["GET","garmin",site,403],["POST","garmin","https://example.invalid",403],
      ["POST","unknown",site,404]
    ]) {
      const result = await fetch(loginUrl + brand,{method,headers:{origin}});
      assert.equal(result.status,expected,"Yerel demo girişi denetimi. local:app güncel olmalı.");
    }
    for (const name of ["garmin-coach-engine","ai-insights-engine","parse-lab-report","parse-scale-screenshot","store-webhook"]) {
      const probe = await fetch(site+"/functions/v1/"+name,{method:"POST",body:JSON.stringify({action:"getIntegrationStatus"})});
      assert.equal(probe.status,name==="store-webhook" ? 503 : 401,name+" HTTP "+probe.status);
    }
    let firstMember;
    for (const brand of ["garmin","samsung","fitbit"]) {
      const page = await browser.newPage({serviceWorkers:"block",timezoneId:"Europe/Istanbul",viewport:{width:390,height:844}});
      const external = [];
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if ([site,api].includes(url.origin)) return route.continue();
        external.push(url.hostname);
        return route.abort();
      });
      const errors = [];
      page.on("pageerror", err=>errors.push(err.message.slice(0,100)));
      page.on("response", r=>{
        if (r.status()>=400) errors.push(r.status()+" "+new URL(r.url()).pathname);
      });
      await page.goto(site);
      const blocked = await page.evaluate(async () => {
        const violation = new Promise(resolve => document.addEventListener("securitypolicyviolation",
          e=>resolve(e.effectiveDirective),{once:true}));
        await fetch("https://example.invalid/").catch(()=>{});
        return Promise.race([violation,new Promise(resolve=>setTimeout(resolve,1000))]);
      });
      assert.equal(blocked,"connect-src");
      if (!visual) {
        // Normal parola akışı da ayrı bir tarayıcı oturumunda sınanır.
        const email = brand + "@vitalarc.test";
        await page.fill("#login-username",email,{timeout:8000});
        await page.fill("#login-password",accounts[email]);
        const login = page.waitForResponse(r=>r.url()===engine && r.request().postDataJSON()?.action==="loginUser");
        await page.click("#auth-login-btn");
        assert.equal((await login).status(),200);
        await page.waitForSelector("#auth-gate-overlay",{state:"hidden",timeout:10000});
        await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
        await page.reload();
      }
      const demo = page.waitForResponse(r=>r.url()===loginUrl+brand,{timeout:10000});
      await page.click('[data-demo="'+brand+'"]',{timeout:8000});
      const res = await demo;
      assert.equal(res.status(),200,brand+" giriş HTTP "+res.status());
      const {session,user} = await res.json();
      const headers = {Authorization:"Bearer "+session.access_token,apikey:res.request().headers().apikey};
      const status = await page.request.post(engine,{headers,data:{action:"getIntegrationStatus"}});
      assert.equal(status.status(),200);
      assert.equal((await status.json()).ok,true);
      if (!visual && brand==="garmin") firstMember = {headers,id:user.id};
      if (!visual && brand==="samsung") {
        const entry = {action:"logFreshWorkout",user_id:firstMember.id,activity_type:"walking",
          start_time_local:"2020-01-01T10:00:00+03:00",duration_min:30};
        const saved = await page.request.post(engine,{headers,data:entry});
        assert.equal(saved.status(),200,"Üye saatsiz kayıt");
        const {activity} = await saved.json();
        const undo = {action:"undoFreshWorkout",activity_id:activity.activity_id,user_id:user.id};
        try {
          assert.ok(activity.user_id===user.id,"Kayıt oturum sahibine ait");
          const foreign = await page.request.post(engine,{headers:firstMember.headers,data:undo});
          assert.equal(foreign.status(),400,"Başka hesap geri alamaz");
        } finally {
          const own = await page.request.post(engine,{headers,data:undo});
          assert.equal((await own.json()).ok,true,"Üye kendi kaydını geri alabilir");
        }
      }
      let steps;
      for (const table of ["athlete_settings","daily_biometrics","device_daily_metrics","activities","body_composition","blood_pressure_logs","ecg_records"]) {
        const data = await page.request.get(api+"/rest/v1/"+table,{headers});
        assert.equal(data.status(),200,table);
        const rows = await data.json();
        assert(rows.length > 0 && rows.every(row=>row.user_id===user.id),table+" RLS");
        if (table==="daily_biometrics") {
          steps = rows.sort((a,b)=>b.log_date.localeCompare(a.log_date))[0].steps;
        }
        if (table==="athlete_settings") {
          assert.equal(rows[0].device_brand,brand);
          assert.equal(rows[0].feature_flags.fresh_beta,true);
        }
      }
      await page.waitForSelector("#auth-gate-overlay",{state:"hidden",timeout:10000});
      await page.waitForFunction(()=>!document.querySelector("#fresh-picker").hidden,null,{timeout:8000});
      assert.ok(await page.evaluate(()=>document.documentElement.hasAttribute("data-ufuk") &&
        !document.getElementById("fresh-design-row") &&
        getComputedStyle(document.getElementById("va-beta-channel-row")).display==="none"),brand+" Ufuk ve beta ayrımı");
      await page.waitForFunction(()=>window.VitalArcFresh.active(),null,{timeout:5000});
      await page.waitForSelector('[data-vital="today_live"]',{timeout:5000});
      await page.waitForFunction(value=>document.querySelector('[data-vital="today_live"]')
        ?.textContent.includes(value),steps.toLocaleString("tr-TR"),{timeout:6000});
      assert.ok(await page.evaluate(async () => {
        const report = await loadAnnualReport(state.auth.userId, getIstanbulTodayIso());
        return report.days.length+report.previous.length>0 &&
          report.days.every(r=>r.log_date>=report.from && r.log_date<=report.end) &&
          report.acts.every(a=>getIstanbulIsoForDate(a.start_time_local)>=report.from);
      }),brand+" yıllık sorgu");
      if (!visual) {
        await page.evaluate(async () => {
          state.integration = {...state.integration,ai_allowed:true};
          await switchCeoMode("weekly");
          document.getElementById("report-toggle").click();
        });
        await page.waitForFunction(()=>document.getElementById("report-result").textContent.includes("Örnek hafta"),null,{timeout:5000});
        assert.ok(await page.evaluate(()=>reportArchive.active().days.every(r=>r.user_id===state.auth.userId) &&
          reportArchive.active().days.length>=7),brand+" haftalık arşiv");
        await page.evaluate(async () => {
          await switchCeoMode("monthly");
          document.getElementById("report-toggle").click();
        });
        await page.waitForFunction(()=>document.getElementById("report-result").textContent.includes("Örnek ay"),null,{timeout:5000});
      }
      if (!visual && brand==="fitbit") {
        // 61 rapor ve 1.220 sonuç. PostgREST tek istekte en çok 1.000 satır döndürür.
        const rest = api+"/rest/v1/", base = Date.UTC(2020,0,1);
        const reports = Array.from({length:61},(_,i)=>({id:crypto.randomUUID(),user_id:user.id,lab_name:"Arşiv "+i,
          report_date:new Date(base+Math.min(i,59)*864e5).toISOString().slice(0,10),
          created_at:new Date(base+i*36e5).toISOString()}));
        const results = reports.flatMap((r,i)=>Array.from({length:20},(_,n)=>({user_id:user.id,report_id:r.id,
          test_name:"Arşiv testi "+n,value:i,unit:"mg/dL"})));
        try {
          for (const [table,data] of [["lab_reports",reports],["lab_results",results]]) {
            const added = await page.request.post(rest+table,{headers,data});
            assert.equal(added.status(),201,table+" ekleme");
          }
          const seen = await page.evaluate(async ids => {
            const can = VitalArcPlan.can;
            VitalArcPlan.can = key => key!=="lab_ocr_ai" && can(key);
            try {
              await GarminLabs.refresh();
              const series = (GarminLabs.getSeries() || []).filter(s=>s.name.startsWith("Arşiv testi"));
              const shown = id => {
                selectLabReport(id);
                return [document.getElementById("lab-hero-total").textContent,
                  document.querySelector("#lab-report-switcher .active").dataset.reportId===id];
              };
              return {reports:GarminLabs.getSummary().reportCount,tests:series.length,
                points:series.reduce((n,s)=>n+s.points.length,0),
                latest:series.every(s=>s.latest.value===60),oldest:shown(ids[0]),newest:shown(ids[60])};
            } finally {
              selectLabReport("all");
              VitalArcPlan.can = can;
            }
          },reports.map(r=>r.id));
          assert.deepEqual(seen,{reports:61,tests:20,points:1220,latest:true,
            oldest:["/ 20 normal",true],newest:["/ 20 normal",true]},"Büyük tahlil arşivi");
        } finally {
          const removed = await page.request.delete(rest+"lab_reports?lab_name=like.Ar%C5%9Fiv*",{headers});
          assert.equal(removed.status(),204,"Tahlil arşivi temizliği");
        }
        console.log("61 rapor ve 1.220 sonuç eksiksiz okundu.");
      }
      if (!visual && brand==="garmin") {
        // Yapay zekâ izni: kapalıyken sunucu koç isteğini reddeder. Boş izin yalnız VitalArc kullanan hesapta açık sayılır.
        const own = api+"/rest/v1/athlete_settings?user_id=eq."+user.id;
        const [{adult_confirmed:declared}] = await (await page.request.get(own+"&select=adult_confirmed",{headers})).json();
        const setConsent = async (ai_consent,adult_confirmed=false) => assert.equal((await page.request.patch(own,{headers,data:{ai_consent,adult_confirmed}})).status(),204);
        const coach = async () => (await page.request.post(engine,{headers,data:{action:"askCoach",question:"Deneme"}})).json();
        try {
          for (const [value,adult] of [[false,false],[false,true],[null,true]]) {
            await setConsent(value,adult);
            assert.equal((await coach()).code,"AI_CONSENT_REQUIRED",`${value} ${adult}`);
          }
          for (const value of [null,true]) {
            await setConsent(value);
            assert.notEqual((await coach()).code,"AI_CONSENT_REQUIRED",String(value));
          }
        } finally {
          await setConsent(null,declared);
        }
        console.log("Yapay zekâ izni sunucuda geçti.");
        // Pulvenia kendini bildirir; aynı hesapta VitalArc açılınca son Pulvenia tarihi korunur. Bilinmeyen ad kaydedilmez.
        const seen = async app => (await (await page.request.post(engine,{headers,data:{action:"reportClientInfo",web:"v1",platform:"browser",device:{},app}})).json()).client_info;
        // Önceki denemenin işareti hesapta kalmış olabilir: bilinmeyen ad onu yenilemez.
        const [other,again] = [await seen("baska"),await seen("baska")];
        assert.deepEqual([other.app,again.app,again.pulvenia_at],[undefined,undefined,other.pulvenia_at]);
        const first = await seen("pulvenia"), later = await seen();
        assert.ok(first.app==="pulvenia" && Date.parse(first.pulvenia_at)>0);
        assert.deepEqual([later.app,later.pulvenia_at],[undefined,first.pulvenia_at]);
        const ask = async question => { const r = await (await page.request.post(engine,{headers,data:{action:"askCoach",question}})).json(); return r.reply?.answer || "yanıt yok: "+(r.code || r.error); };
        try {
          await setConsent(true);
          assert.match(await ask("Tansiyonum nasıl?"),/değerlendirmez.*hekimine danış/);
          assert.match(await ask("Deneme"),/Hazırlık Skorun/);
        } finally {
          await setConsent(null,declared);
        }
        console.log("Pulvenia bildirimi sunucuda geçti.");
      }
      if (visual) {
        const skip = page.locator("[data-ob-skip]:visible").first();
        if (await skip.isVisible()) await skip.click();
        await page.waitForSelector("#va-onboarding",{state:"hidden",timeout:5000});
        await page.screenshot({path:shots+"/"+brand+".png",animations:"disabled"});
      }
      assert.deepEqual(errors,[]);
      assert.deepEqual(external,[]);
      console.log(brand+" · giriş, profil, Edge ve 7 tablo RLS geçti.");
      await page.close();
    }
    if (visual) console.log("Giriş sonrası görüntüler",shots);
  } finally { await browser.close(); }
}
run().catch(err=>{ console.error(err.message); process.exitCode=1; });
