// Bot cihaz profilleri. Değerlerin hepsi uydurma. `gives` alanı "saat bunu VitalArc'a ulaştırıyor mu" bilgisidir ve
// yalnız kaynağı olan bilgiye dayanır (PROJECT_STATUS.md saha kayıtları). Uygulamanın kendi yetenek listesinden
// (`profile-device.js` CAPS_*) alınmaz, çünkü sınanan şeylerden biri odur. Tek istisna Lily: saha kaydı yok, `assumed` ile
// işaretlidir ve raporda "sahada doğrulanmadı" yazar.
//   yes     → bot bu veriyi gönderir
//   no      → saat göndermiyor (kayıtlı bilgi), bot göndermez
//   unknown → doğrulanmamış, bot göndermez ve rapor "doğrulanmadı" der
const FIELD = "saha testi";
const DOCS = "proje kaydı";
const y = (src = FIELD) => ["yes", src];
const n = (src = FIELD) => ["no", src];
const u = (src = "") => ["unknown", src];

const METRICS = [
  ["steps", "Adım"], ["sleep", "Uyku"], ["rhr", "Dinlenik nabız"], ["hr_range", "Gün içi nabız"], ["hrv", "HRV"],
  ["spo2", "SpO₂"], ["resp", "Solunum"], ["skin_temp", "Cilt ısısı"], ["stress", "Stres"], ["energy", "Enerji"],
  ["floors", "Kat"], ["vo2", "VO₂ maks"], ["endurance", "Dayanıklılık"], ["fitness_age", "Sağlık yaşı"],
  ["workout", "Antrenman"], ["weight", "Kilo"], ["bp", "Tansiyon"],
];
// Hiçbir saatten otomatik gelmeyen, kullanıcının elle girdiği veriler.
const MANUAL = [["water", "Su"], ["med", "İlaç"], ["bp_manual", "Tansiyon (elle)"], ["ecg_manual", "EKG (elle)"]];

const HC_NEVER = { stress: n(), energy: n(), endurance: n(DOCS), fitness_age: n(DOCS) };
const SAMSUNG = {
  steps: y(), sleep: y(), rhr: y("saha testi · gece nabzından tahmin"), hr_range: y(), hrv: n(), spo2: y(), resp: n(DOCS), skin_temp: n(DOCS),
  floors: n(DOCS), vo2: y(), workout: y(), weight: u("izin verildi ama kilo gelmedi"), bp: n("saha testi · saat tansiyonu Health Connect'e yazmıyor"), ...HC_NEVER,
};
const FITBIT = {
  steps: y(), sleep: y(), rhr: y(), hr_range: y(DOCS), hrv: y(), spo2: n(), resp: y(), skin_temp: y(), floors: u(), vo2: n(),
  workout: y(), weight: u("proje kaydında var, sahada görülmedi"), bp: u(), ...HC_NEVER,
};
const LIST = "uygulamanın cihaz listesi, sahada doğrulanmadı";
const garmin = (src) => ({
  ...Object.fromEntries(["steps", "sleep", "rhr", "hr_range", "hrv", "spo2", "resp", "skin_temp", "stress", "energy", "floors", "vo2", "endurance", "fitness_age", "workout"].map((k) => [k, y(src)])),
  weight: n("motor Garmin'den kilo çekmiyor"), bp: n("motor Garmin'den tansiyon çekmiyor"),
});

const SH = "com.sec.android.app.shealth", FB = "com.fitbit.FitbitMobile", OMRON = "com.omronhealthcare.omronconnect";
const DEVICES = [
  { id: "garmin-fenix", name: "Garmin Fenix 7 Pro", brand: "garmin", model: "Garmin Fenix 7 Pro", path: "garmin", gives: garmin(DOCS) },
  { id: "garmin-lily", name: "Garmin Lily 2", brand: "garmin", model: "Garmin Lily 2", path: "garmin", assumed: true, gives: {
    ...garmin(LIST), hrv: n(LIST), skin_temp: n(LIST), floors: n(LIST), endurance: n(LIST) } },
  { id: "samsung-ultra", name: "Samsung Galaxy Watch Ultra", brand: "samsung", model: "Samsung Galaxy Watch Ultra", path: "hc", app: SH, gives: SAMSUNG },
  { id: "samsung-omron", name: "Galaxy Watch 7 + OMRON tansiyon aleti", brand: "samsung", model: "Samsung Galaxy Watch 7", path: "hc", app: SH, bpApp: OMRON,
    gives: { ...SAMSUNG, bp: y("saha testi · OMRON connect") } },
  { id: "fitbit-charge", name: "Fitbit Charge 6", brand: "fitbit", model: "Fitbit Charge 6", path: "hc", app: FB, gives: FITBIT },
  { id: "iki-saat", name: "Fitbit + Galaxy Watch 7 birlikte", brand: "fitbit", model: "Fitbit Charge 6", path: "hc", app: FB, second: SH,
    gives: { ...FITBIT, spo2: y("saha testi · Samsung saatten"), vo2: y("saha testi · Samsung saatten") } },
  { id: "izin-eksik", name: "Fitbit, yalnız adım izni verilmiş", brand: "fitbit", model: "Fitbit Charge 6", path: "hc", app: FB, denied: true,
    gives: Object.fromEntries(METRICS.map(([k]) => [k, k === "steps" ? y() : FITBIT[k][0] === "yes" ? n("izin kapalı") : FITBIT[k]])) },
];

// Kontrol botları: uygulama bilerek bozulur. Bot bunu yakalamazsa çalıştırma hata verir, yani "sorun yok" sonucuna güvenilebilir.
const base = DEVICES.find((d) => d.id === "garmin-fenix");
const CONTROLS = [
  { ...base, id: "kontrol-kayit", name: "Kontrol: kayıttaki nabız bozuk", control: { db: "update public.daily_biometrics set rhr=rhr+9", cell: "rhr", state: "yanlis" } },
  { ...base, id: "kontrol-ekran", name: "Kontrol: listedeki nabız yanlış", control: { js: ["`${rhrVal} bpm`", "`${rhrVal+9} bpm`"], cell: "rhr", state: "ekranyanlis" } },
  { ...base, id: "kontrol-gizli", name: "Kontrol: HRV ekrandan silinmiş", control: { css: '[data-metric="hrv"],#measure-detail{visibility:hidden;display:none!important}', cell: "hrv", state: "gorunmuyor" } },
];

const DAY = 864e5;
const pad = (v) => String(v).padStart(2, "0");
const istDate = (ms) => new Date(ms + 3 * 36e5).toISOString().slice(0, 10);
// Bir günün ölçümleri. i = 0 bugün. Değerler günden güne değişir ki ekranda yanlış günün değeri gösterilirse belli olsun.
function sample(i, now = Date.now()) {
  const date = istDate(now - i * DAY);
    const cycles = [[1, 0, 3300], [2, 3300, 7200], [3, 7200, 9900], [0, 9900, 10260], [1, 10260, 15300], [2, 15300, 17400], [3, 17400, 21600], [1, 21600, 25260 + (i % 5) * 420]];
  // Gece çalıştırılınca bugünün uykusu ve tansiyonu gelecekte kalmasın.
  const start = Math.min(Date.parse(date + "T00:00:00+03:00") - (40 - (i % 4) * 7) * 60000, now - (cycles.at(-1)[2] + 600) * 1000);
  const bpAt = new Date(Math.min(Date.parse(date + "T07:30:00+03:00"), now - 6e5)).toISOString();
  const sum = (c) => cycles.filter((s) => s[0] === c).reduce((t, s) => t + s[2] - s[1], 0);
  return {
    date, i, bpAt, steps: 6431 + ((i * 1373) % 4100), kcal: 412 + i * 9, totalKcal: 2140 + i * 11,
    stages: cycles, deep: sum(2), light: sum(1), rem: sum(3), awake: sum(0), sleep: sum(1) + sum(2) + sum(3),
    sleepStart: new Date(start).toISOString(), sleepEnd: new Date(start + cycles.at(-1)[2] * 1000).toISOString(),
    rhr: 57 + (i % 4), minHr: 48 + (i % 3), maxHr: 137 + (i % 9), hrv: 43 + ((i * 3) % 7), spo2: 96 - (i % 2), spo2Min: 91 - (i % 2),
    resp: 14.3 + (i % 4) / 10, skin: 0.2 - (i % 5) / 10, stress: 31 + (i % 6), bb: 63 - (i % 5), bbMax: 86 - (i % 7), floors: 9 + (i % 4),
    vo2: 44.6, endurance: 5840 + i * 3, fitAge: 33.5, weight: 71.4 + i / 10, bp: [118 + (i % 5), 76 + (i % 4), 64],
  };
}
module.exports = { METRICS, MANUAL, DEVICES, CONTROLS, DAY, sample, istDate, pad, SH, FB };
