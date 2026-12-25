// Health Connect antrenmanının hız ve güç serisi: sunucudaki hcSpeedPower, uydurma değerlerle.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const source = readFileSync("supabase/functions/garmin-coach-engine/index.ts","utf8");
const part = (from,to) => { const i = source.indexOf(from), j = source.indexOf(to,i); assert.ok(i>=0 && j>i,from); return source.slice(i,j); };
const read = new Function(stripTypeScriptTypes(part("function hcSpeedPower(","// v90 — Kullanıcının başlatmadığı"))+"return hcSpeedPower;")();

// m/sn km/sa olur. Boşluk ve sınır dışı değer yerinde null kalır, sıfır ölçümdür.
const first = read({speed_series:[2.5,null,0,3,99],avg_speed:2.2,max_speed:4,power_series:[200,0,null,5000,250.44],avg_power:180,max_power:400},null);
assert.deepEqual(first,{speed_kmh:[9,null,0,10.8,null],speed_kmh_avg:7.9,speed_kmh_max:14.4,
  power_w:[200,0,null,null,250.4],power_w_avg:180,power_w_max:400});

// Veri hiç yoksa ya da hep sıfırsa alan açılmaz.
for (const a of [{},{speed_series:[],power_series:"x"},{speed_series:[null,3],power_series:[0,0,0]}]) assert.deepEqual(read(a,null),{});

// Eski APK ya da kapatılan izin kayıtlı değeri silmez, gelen tür yenilenir.
assert.deepEqual(read({},first),first);
assert.deepEqual(read({speed_series:[1,2],avg_speed:1.5,max_speed:2},first),{...first,speed_kmh:[3.6,7.2],speed_kmh_avg:5.4,speed_kmh_max:7.2});
assert.match(part("const mergedHcRoute","syncedActivities++"),/route: mergedHcRoute,\s+\.\.\.hcSpeedPower\(a, prevAct\?\.time_series\),/);
console.log("Hız ve güç serisi geçti.");
