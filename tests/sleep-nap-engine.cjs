// Gündüz uykusunun geceden ayrılması: sunucudaki splitDaytimeNaps, uydurma saatlerle.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const source = readFileSync("supabase/functions/garmin-coach-engine/index.ts","utf8");
const part = (from,to) => { const i = source.indexOf(from), j = source.indexOf(to,i); assert.ok(i>=0 && j>i,from); return source.slice(i,j); };
const split = new Function(stripTypeScriptTypes(part("function sanitizeSleepStages(","function deterministicHcActivityId("))+"return splitDaytimeNaps;")();

// Saatler İstanbul saatidir (UTC+3). Her uyku: [başlangıç, evreler]; evre: [kod, dakika].
const at = (day,time) => Date.parse(`2026-01-${day}T${time}:00+03:00`);
function build(...sleeps) {
  const segs = sleeps.flatMap(([start,stages]) => { let t = start; return stages.map(([code,min]) => [code,t,t+=min*60000]); });
  const t0 = Math.min(...segs.map(s=>s[1])), sum = codes => segs.reduce((n,[c,a,b])=>n+(codes.includes(c) ? (b-a)/1000 : 0),0);
  return {log_date:"2026-01-10",steps:5000,sleep_seconds:sum([1,2,3]),light_sleep_seconds:sum([1]),deep_sleep_seconds:sum([2]),rem_sleep_seconds:sum([3]),awake_seconds:sum([0]),
    sleep_start_gmt:new Date(t0).toISOString(),sleep_end_gmt:new Date(Math.max(...segs.map(s=>s[2]))).toISOString(),sleep_stages:segs.map(([c,a,b])=>[c,(a-t0)/1000,(b-t0)/1000])};
}
const night = [at("09","23:30"),[[1,200],[2,80],[0,15],[3,110],[1,45]]];  // 7 sa 15 dk uyku, 07:00 kalkış
const nap = [at("10","14:00"),[[1,30],[0,5],[2,20]]];
const only = build(night), iso = ms => new Date(ms).toISOString();

// Gece tek başınaysa hiçbir alan değişmez.
assert.deepEqual(split(only),{day:only,naps:[]});

// Kestirme ayrılır: gecenin her alanı, kestirmesiz günle birebir aynı olur.
const mixed = split(build(night,nap));
assert.deepEqual(mixed.day,only);
assert.deepEqual(mixed.naps,[{start:iso(at("10","14:00")),end:iso(at("10","14:55")),seconds:50*60}]);

// Akşamüstü uykusu geceden önce geldiyse gecenin başlangıcı ve evre ofsetleri geceye göre yeniden kurulur.
const evening = split(build([at("09","18:00"),[[1,40],[2,10]]],[at("09","23:30"),night[1]]));
assert.equal(evening.day.sleep_start_gmt,iso(at("09","23:30")));
assert.deepEqual(evening.day.sleep_stages,only.sleep_stages);
assert.equal(evening.naps[0].seconds,50*60);

// Bölünmüş gece kestirme sayılmaz: gece 03:00'te uyanıp 05:00'te yeniden uyuyan kişi.
const broken = build([at("09","23:30"),[[1,120],[2,90]]],[at("10","05:00"),[[1,60],[3,60]]]);
assert.deepEqual(split(broken),{day:broken,naps:[]});

// Bir saatten kısa ara yeni uyku değildir.
const short = build([at("10","04:00"),[[1,300],[2,60]]],[at("10","10:50"),[[1,40]]]);
assert.deepEqual(split(short).naps,[]);
assert.equal(split(build([at("10","04:00"),[[1,300],[2,60]]],[at("10","11:15"),[[1,40]]])).naps.length,1);

// Vardiyalı çalışan: uzun gündüz uykusu ana uyku kalır, akşam kestirmesi ayrılır.
const shift = split(build([at("10","09:30"),[[1,200],[2,100],[3,60]]],[at("10","18:30"),[[1,35]]]));
assert.equal(shift.day.sleep_seconds,360*60);
assert.equal(shift.naps.length,1);
const late = build([at("10","11:00"),[[1,200],[2,100]]]);
assert.deepEqual(split(late),{day:late,naps:[]});
// Gece kısa, gündüz daha uzun ama üç saatten kısa: gündüz uykusu yine geceye karışmaz.
assert.equal(split(build([at("10","04:00"),[[1,60],[2,30]]],[at("10","13:00"),[[1,100],[2,30]]])).day.sleep_seconds,90*60);
// Gece uzun, gündüz üç saatten de uzun: gece ana uyku kalır.
assert.equal(split(build([at("10","01:00"),[[1,300],[2,60]]],[at("10","13:00"),[[1,150],[2,50]]])).day.sleep_seconds,360*60);

// Saat gece takılmadıysa tek kestirme gece uykusu diye yazılmaz, günün öbür ölçümleri kalır.
const lone = split(build(nap));
assert.equal(lone.naps.length,1);
assert.equal(lone.day.steps,5000);
assert.deepEqual(Object.keys(lone.day).filter(k=>/sleep|awake/.test(k)),[]);

// Sınırlar: 10:00 gündüzdür, 09:59 değildir; 20:59 gündüzdür, 21:00 değildir.
for (const [time,count] of [["09:59",0],["10:00",1],["20:59",1],["21:00",0]])
  assert.equal(split(build([at("10","01:00"),[[1,300],[2,60]]],[at("10",time),[[1,30]]])).naps.length,count,time);

// Bilinmeyen durumda gün aynı kalır ve kayıtlı kestirmenin üzerine yazılmaz (naps null).
for (const day of [{sleep_seconds:25200},{...only,sleep_stages:null},{...only,sleep_start_gmt:"bozuk"},{},null,
  {...build(night,nap),by_source:{a:{sleep_seconds:26100},b:{sleep_seconds:25800}}}]) assert.deepEqual(split(day),{day,naps:null});
assert.equal(split({...build(night,nap),by_source:{a:{sleep_seconds:26100},b:{steps:10}}}).naps.length,1);

// Kayıt: ayırma birleştirmeden ve gece puanından önce çalışır, kestirme uyku kaydına yazılır.
const handler = part("for (const dayRaw of rawDays)",'.upsert(mergedRow, { onConflict: "user_id,log_date" })');
assert.ok(handler.indexOf("splitDaytimeNaps(dayRaw)") < handler.indexOf("smartMergeWatchDay(dayIn"));
assert.match(handler,/if \(naps\) nextEx\.sleep_insights = \{ \.\.\.\(nextEx\.sleep_insights \|\| \{\}\), naps \}/);
console.log("Gündüz uykusu ayrımı geçti.");
