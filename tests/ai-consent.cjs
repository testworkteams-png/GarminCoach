// v594 — Yapay zekâ izni: izin kapalıyken hiçbir sağlayıcıya istek gitmez, her çağrı noktası izni okur.
const assert = require("node:assert/strict");
const {readFileSync, writeFileSync, mkdtempSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const {join} = require("node:path");
const {pathToFileURL} = require("node:url");
const read = f => readFileSync(`supabase/functions/${f}/index.ts`,"utf8");

(async () => {
  const file = join(mkdtempSync(join(require("node:os").tmpdir(),"va-izin-")),"ai-client.mjs");
  writeFileSync(file,stripTypeScriptTypes(readFileSync("supabase/functions/_shared/ai-client.ts","utf8")));
  globalThis.Deno = {env:{get:name=>name==="GEMINI_API_KEY" ? "uydurma-anahtar" : ""}};
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("{}",{status:500}); };
  const ai = await import(pathToFileURL(file));
  const run = (config,consent) => ai.callAiJson(ai.withPlanTier(config,"pro",consent),{prompt:"deneme",timeoutMs:3000,totalDeadlineMs:3000});
  const pool = ai.resolveUserAiConfig(null), own = ai.resolveUserAiConfig({ai_provider:"openai",ai_api_key:"uydurma"});

  for (const config of [pool,own]) {
    const res = await run(config,false);
    assert.equal(res.errorCode,"AI_CONSENT_REQUIRED");
    assert.equal(res.isPersonalKey,false); // kişisel anahtar hatası diye kaydedilmez
    assert.ok(ai.isAiOff(res.errorCode));
  }
  assert.equal(calls,0,"İzinsiz istek gitmez");
  await run(pool,true);
  assert.ok(calls>0,"İzin verilince sağlayıcıya gidilir");
  const allowed = calls;
  await run(pool,null);
  assert.ok(calls>allowed,"İzin sorulmadan önce açılmış hesap bugünkü gibi çalışır");

  // Planı okuyan her sorgu izni de okur, sağlayıcıya giden her yol withPlanTier'dan geçer.
  for (const name of ["garmin-coach-engine","ai-insights-engine","parse-lab-report","parse-scale-screenshot"]) {
    const src = read(name);
    const uses = src.match(/withPlanTier\([\s\S]*?\bconsent\b|withPlanTier\([^;]*?ai_consent/g) || [];
    assert.equal(uses.length,src.match(/withPlanTier\(/g).length,name);
  }
  const engine = read("garmin-coach-engine");
  assert.equal(engine.match(/await callAiJson\(/g).length,3,"Yeni doğrudan çağrı izni atlamasın");
  assert.match(engine,/store_expires_at, ai_consent"\)/);
  for (const name of ["parse-lab-report","parse-scale-screenshot"]) assert.match(read(name),/store_tier, store_expires_at, ai_consent"\)/);
  assert.equal(read("ai-insights-engine").match(/store_expires_at, ai_consent, cycle/g).length,2);
  console.log("Yapay zekâ izni geçti.");
})();
