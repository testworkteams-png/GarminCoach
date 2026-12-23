const assert = require("node:assert/strict");

module.exports = async (page, owner) => {
  await page.reload();
  assert.ok(await owner());
  for (const [width,theme] of [[320,"classic"],[390,"classic"],[390,"weather_sunny"]]) {
    await page.setViewportSize({width,height:1020});
    await page.evaluate(theme => {
      document.documentElement.dataset.theme = theme;
      state.settings = {...state.settings, device_brand:"garmin"};
      VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
      state.biometrics = [442,401,532,361,472,430,481].map((minutes,i)=>{
        const log_date = shiftIsoDate(getIstanbulTodayIso(),-i);
        const start = shiftIsoDate(log_date,-1)+"T23:"+[30,42,12,59,16,24,55][i]+":00+03:00";
        return {log_date,sleep_seconds:minutes*60,sleep_score:87,deep_sleep_seconds:4560,rem_sleep_seconds:5640,
          light_sleep_seconds:minutes*60-10200,awake_seconds:720,raw_payload:{telemetry_extra:{sleep_insights:{
            sleep_start_gmt:start,sleep_end_gmt:log_date+"T07:04:00+03:00",feedback:"POSITIVE_GOOD_SLEEP",
            stages_start:start,stages:[[1,0,6200],[2,6200,10760],[0,10760,11480],[1,11480,21600],[3,21600,27240]]
          }}}};
      });
      openMeasureDetail("sleep");
    },theme);
    assert.equal(await page.locator("#measure-value").innerText(),"7 sa 22 dk");
    assert.ok(await page.locator("#measure-day .fp-night svg").isVisible());
    assert.ok(await page.locator("#measure-detail").evaluate(d=>d.scrollWidth<=d.clientWidth));
    if (process.env.FRESH_SHOTS) await page.screenshot({animations:"disabled",path:"/private/tmp/va464-"+width+"-"+theme+".png"});
    await page.locator('#measure-period [data-period="7"]').click();
    assert.equal(await page.locator("#measure-chart .mp-grid > b").count(),7);
    assert.ok(await page.locator("#measure-detail").evaluate(d=>d.scrollWidth<=d.clientWidth));
    if (process.env.FRESH_SHOTS && width===320) await page.screenshot({animations:"disabled",path:"/private/tmp/va464-detail.png"});
    await page.evaluate(()=>document.querySelector("#measure-detail").close());
  }
  await page.evaluate(()=>{
    state.settings.device_brand="samsung";
    state.biometrics=[{log_date:getIstanbulTodayIso(),sleep_score:72,sleep_seconds:25200}];
    openMeasureDetail("sleep");
  });
  assert.match(await page.locator("#measure-side").innerText(),/^Tahmini puan\s+72$/);
  assert.match(await page.locator("#measure-day").innerText(),/doğrulanmış evre saatleri yok/);
  assert.equal(await page.locator("#measure-day .fp-night svg").count(),0);
  await page.locator('#measure-period [data-period="7"]').click();
  assert.equal(await page.locator("#measure-chart .mp-grid > b").count(),1);
  await page.evaluate(()=>{
    state.biometrics=[];
    openMeasureDetail("sleep");
  });
  assert.ok(await page.locator("#measure-date").isVisible());
  await page.setViewportSize({width:390,height:844});
};
