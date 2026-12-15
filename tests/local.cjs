// Gerçek yerel Auth, Edge ve PostgREST. Oturum bilgilerini çıktıya yazma.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const site = "http://127.0.0.1:4174";
const api = "http://127.0.0.1:54321";
const accounts = JSON.parse(fs.readFileSync(process.env.HOME + "/.local/vitalarc/local/accounts.json"));
const engine = site + "/functions/v1/garmin-coach-engine";

async function run() {
  const browser = await chromium.launch({ channel:"chrome" });
  try {
    assert.equal(Object.keys(accounts).length,3);
    for (const name of ["garmin-coach-engine","ai-insights-engine","parse-lab-report","parse-scale-screenshot","store-webhook"]) {
      const probe = await fetch(site+"/functions/v1/"+name,{method:"POST",body:JSON.stringify({action:"getIntegrationStatus"})});
      assert.equal(probe.status,name==="store-webhook" ? 503 : 401,name+" HTTP "+probe.status);
    }
    for (const [email,password] of Object.entries(accounts)) {
      const brand = email.split("@")[0];
      const page = await browser.newPage({serviceWorkers:"block"});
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
      await page.fill("#login-username",email,{timeout:8000});
      await page.fill("#login-password",password);
      const login = page.waitForResponse(r=>r.url()===engine && r.request().postDataJSON()?.action==="loginUser");
      await page.click("#auth-login-btn");
      const res = await login;
      assert.equal(res.status(),200,brand+" giriş HTTP "+res.status());
      const {session,user} = await res.json();
      const headers = {Authorization:"Bearer "+session.access_token,apikey:res.request().headers().apikey};
      const status = await page.request.post(engine,{headers,data:{action:"getIntegrationStatus"}});
      assert.equal(status.status(),200);
      assert.equal((await status.json()).ok,true);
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
      await page.evaluate(()=>document.querySelector('#fresh-picker [data-family="fresh"]').click());
      await page.waitForFunction(()=>window.VitalArcFresh.active(),null,{timeout:5000});
      await page.waitForSelector('[data-vital="today_live"]',{timeout:5000});
      await page.waitForFunction(value=>document.querySelector('[data-vital="today_live"]')
        ?.textContent.includes(value),steps.toLocaleString("tr-TR"),{timeout:6000});
      assert.deepEqual(errors,[]);
      assert.deepEqual(external,[]);
      console.log(brand+" · giriş, profil, Edge ve 7 tablo RLS geçti.");
      await page.close();
    }
  } finally { await browser.close(); }
}
run().catch(err=>{ console.error(err.message); process.exitCode=1; });
