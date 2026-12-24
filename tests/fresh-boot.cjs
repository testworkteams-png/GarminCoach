// v558 — Güncellemeden sonraki ilk açılışta sayfa yeni, kod önbellekten eski gelebilir. O sürümde kalkan ekran öğeleri
// açılışı durdurmamalı: açılış ekranı kapanır, giriş gelir, yeni sürüme geçişi sağlayan bölüm kurulur.
const assert = require("node:assert/strict");
const fs = require("node:fs");

module.exports = async page => {
  const html = await page.evaluate(source => {
    const doc = new DOMParser().parseFromString(source,"text/html");
    doc.querySelectorAll('#measure-detail, #cardio-detail, [id^="tab-"]').forEach(el=>el.replaceChildren());
    return "<!DOCTYPE html>"+doc.documentElement.outerHTML;
  },fs.readFileSync("index.html","utf8"));
  const boot = await page.context().browser().newPage({serviceWorkers:"block"});
  try {
    const errors = [];
    boot.on("pageerror",e=>errors.push(((e.stack || "").match(/\/app\.js:\d+/) || [])[0]));
    await boot.route("**/*",route=>{
      const url = new URL(route.request().url()), file = url.pathname.slice(1);
      if (url.origin!=="https://local.test" || !fs.existsSync(file)) return route.abort();
      return route.fulfill(file==="index.html" ? {body:html,contentType:"text/html; charset=utf-8"} : {path:file});
    });
    await boot.goto("https://local.test/index.html");
    await boot.waitForFunction(()=>document.getElementById("app-boot-splash").classList.contains("hidden"),null,{timeout:5000}).catch(()=>{});
    assert.deepEqual(await boot.evaluate(()=>({
      splash:document.getElementById("app-boot-splash").classList.contains("hidden"),
      login:!document.getElementById("auth-gate-overlay").classList.contains("hidden"),
      update:typeof window.__vaApplySwReload==="function"
    })),{splash:true,login:true,update:true},"Güncelleme sonrası ilk açılış takıldı "+errors.filter(Boolean));
  } finally {
    await boot.close();
  }
  console.log("Güncelleme sonrası ilk açılış geçti.");
};
