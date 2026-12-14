// fresh-db.cjs --chrome · Tarayıcıdan yerel PostgreSQL işlevlerine geçiş.
const {chromium} = require("playwright");
const fs = require("node:fs");
const assert = require("node:assert/strict");

module.exports = async (query,group,code)=>{
  const browser = await chromium.launch({channel:"chrome"});
  try {
    const context = await browser.newContext({reducedMotion:"reduce",viewport:{width:320,height:844}});
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    const assets = [...fs.readFileSync("sw.js","utf8").split("const SHELL_ASSETS = [")[1].split("];")[0].matchAll(/"\.\/([^"]+)"/g)].map(m=>m[1]);
    let offline=false;
    await context.route("**/*",route=>{
      if (offline) return route.abort();
      const url = new URL(route.request().url()), file = url.pathname.slice(1);
      if (url.origin!=="https://local.test" || !(assets.includes(file)||file==="sw.js")) return route.abort();
      if (file==="fresh.js") return route.fulfill({contentType:"application/javascript",body:fs.readFileSync(file,"utf8").replace("BETA_ENABLED = false","BETA_ENABLED = true")});
      return route.fulfill({path:file});
    });
    await context.exposeFunction("localRpc",async(name,p)=>{
      if (name==="challenge_my_group") return {data:await query("select * from challenge_my_group()")};
      if (name==="challenge_preview") return {data:await query("select *,week_start::text from challenge_preview($1)",[p.p_code])};
      if (name==="challenge_enter") {
        const [result] = await query("select challenge_enter($1,$2,$3) as enabled",[p.p_action,p.p_value,p.p_consent]);
        return {data:result.enabled};
      }
      assert.equal(p.p_group,group);
      if (name==="challenge_member_days") return {data:await query("select day_date::text,day_steps from challenge_member_days($1,$2)",[group,p.p_ref])};
      if (name==="challenge_leaderboard") return {data:await query("select *,week_start::text,week_end::text from challenge_leaderboard($1)",[group])};
      if (name==="challenge_last_champion") return {data:await query("select *,week_start::text from challenge_last_champion($1)",[group])};
      if (name==="challenge_podium") return {data:await query("select *,week_start::text from challenge_podium($1)",[group])};
      throw Error(name);
    });
    await page.goto("https://local.test/index.html");
    await page.waitForFunction(async files=>navigator.serviceWorker.controller &&
      (await Promise.all(files.map(f=>caches.match("./"+f)))).every(Boolean),assets,{timeout:7000});
    await page.evaluate(async()=>{
      state.auth={authenticated:true,userId:SCALE_EXPORT_OWNER_UID};
      sb.auth.getUser=async()=>({data:{user:{id:SCALE_EXPORT_OWNER_UID}}});
      localStorage.setItem("va_owner_family","fresh");
      await VitalArcFresh.authenticate(state.auth);
      if(!VitalArcFresh.active()) throw Error("Yerel sahip erişimi");
      state.settings={display_name:"Örnek"};
      state.biometrics=[{log_date:getIstanbulTodayIso(),steps:123}];
      document.querySelector("#auth-gate-overlay").style.display="none";
      document.querySelector("#app-boot-splash")?.remove();
      window.Capacitor={Plugins:{App:{addListener(k,cb){if(k==="backButton")window.testBack=cb;}}}};
      initCapacitorBackButton();
      VitalArcChallenge.initForUser(state.auth,{rpc:window.localRpc});
      for (const tab of ["dashboard","workouts","weekly","health","challenge"]) window.openProfileTab(tab);
    });
    const click = s=>page.locator(s).first().click({timeout:4000});
    const wait = s=>page.locator(s).first().waitFor({state:"visible",timeout:4000});
    const back = ()=>page.evaluate(()=>window.testBack());
    await wait("#ch-join-code");
    for (let attempt=0;attempt<2;attempt++) {
      await page.locator("#ch-join-code").fill(code);
      await click('[data-ch-act="preview"]');
      await wait("#ch-consent");
      assert.equal(await page.locator("#ch-consent").isChecked(),false);
      assert.equal(await page.locator(".ch-row").count(),0);
      await click("#ch-consent");
      if (attempt===0) {
        await back();
        await wait("#ch-join-code");
      }
    }
    await click('[data-ch-act="enter"]');
    await wait("#ch-root .ch-row");
    assert.equal(await page.evaluate(()=>state.settings.notif_prefs.challenge),false);
    assert.equal(await page.locator("#ch-root .ch-row").count(),2);
    await click(".ch-row.is-me");
    await wait(".ch-day");
    assert.equal(await page.locator(".ch-day").count(),7);
    await back();
    await wait(".ch-track");
    assert.equal(await page.locator(".ch-days").count(),0);
    await click('[data-ch-act="result"]');
    await click('[data-ch-act="poster"]');
    await wait("#ch-root canvas");
    await back();
    await wait(".fc-podium");
    assert.equal(await page.locator("#ch-root canvas").count(),0);
    await back();
    await wait(".ch-track");
    await page.evaluate(()=>{
      document.documentElement.style.fontSize="20px";
      document.querySelector('[data-family="professional"]').click();
    });
    await wait(".ch-track");
    assert.equal(await page.locator('[data-ch-act="result"]').count(),0);
    await page.evaluate(()=>document.querySelector('[data-family="fresh"]').click());
    await wait('[data-ch-act="result"]');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await page.evaluate(()=>VitalArcFresh.reset());
    assert.equal(await page.locator("#ch-root").textContent(),"");
    offline=true;
    await context.setOffline(true);
    const response = await page.reload({waitUntil:"domcontentloaded",timeout:8000});
    assert(response.fromServiceWorker());
    assert(await page.evaluate(()=>!!window.VitalArcChallenge && !VitalArcFresh.active() && document.getElementById("fresh-picker").hidden));
    assert.deepEqual(errors,[]);
    console.log("Chrome · PostgreSQL, tema dönüşü, geri tuşu, çıkış ve çevrimdışı kabuk geçti.");
  } finally { await browser.close(); }
};
