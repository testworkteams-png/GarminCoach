// Bot sonucunu (.local-reports/bots/sonuc.json) sade bir sayfaya çevirir. Bulgular sonuca bakılarak seçilir:
// düzeltilen bir sorun sonraki çalıştırmada listeden kendiliğinden düşer.
const fs = require("node:fs");
const { METRICS, MANUAL } = require("./devices.cjs");
const dir = process.env.BOT_OUT || ".local-reports/bots";
const data = JSON.parse(fs.readFileSync(dir + "/sonuc.json", "utf8")), bots = data.bots;
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
for (const b of bots) if (b.assumed) b.name += " (sahada doğrulanmadı)";
const label = Object.fromEntries([...METRICS, ...MANUAL]);
const PLAN = { free: "Temel", plus: "Plus", pro: "Pro", trial: "Pro deneme", expired: "Süresi dolmuş Pro" };
const STATE = {
  tamam: ["ok", "Geliyor"], yarim: ["warn", "Kısmen görünüyor"], kilit: ["lock", "Kilitli"], tahmin: ["info", "Tahmin"], anlatiyor: ["mute", "Yok, anlatıyor"], gizli: ["mute", "Yok, gizli"],
  bos: ["warn", "Yok, boş satır"], bekletiyor: ["warn", "Yok, “bekleniyor”"], guvence: ["bad", "Yok, “Normal”"], yanlisneden: ["bad", "Yanlış neden"], uydurma: ["bad", "Uydurma değer"],
  gorunmuyor: ["bad", "Görünmüyor"], kayip: ["bad", "Kaydedilmedi"], yanlis: ["bad", "Yanlış kayıt"], ekranyanlis: ["bad", "Yanlış değer"], bozuk: ["bad", "Bozuk"], hata: ["bad", "Hata"],
};
// state içindeki sonuçları cihaz → ölçüm olarak toplar.
const find = (...states) => bots.map((b) => [b.name, [...new Set(Object.values(b.plans).flatMap((p) => Object.entries(p.cells).filter(([, c]) => states.includes(c.state)).map(([k]) => label[k])))]]).filter(([, l]) => l.length);
const where = (list) => list.map(([n, l]) => `<li><b>${esc(n)}</b>${l.length ? ": " + esc(l.join(", ")) : ""}</li>`).join("");
const manualState = (key, plan, state) => bots.filter((b) => b.manual[plan]?.[key]?.[0] === state).map((b) => [b.name, []]);
const minus = (list, skip) => list.map(([n, l]) => [n, l.filter((x) => !skip.includes(x))]).filter(([, l]) => l.length);

const FINDINGS = [
  ["Hata", "İzin kapalıyken “Saatin bu veriyi sağlamıyor” yazıyor", find("yanlisneden"),
    "Kullanıcı saatinin yetersiz olduğunu sanıyor ve izni hiç açmıyor. Oysa saat bu veriyi veriyor.", "Bağlantı kontrolü önce izne baksın: izin kapalıysa “okuma izni yok” yazıp izin düğmesini göstersin (hc-diagnostics.js, analyze)."],
  ["Hata", "Ölçüm yokken “Normal” yazıyor", find("guvence"),
    "Hiç ölçülmemiş kan oksijeni için “-- Normal” yazmak yanlış güven veriyor.", "Değer yoksa “Normal” yazılmasın. Kutucuğun adı da ölçülen şey olsun, yani Solunum (app.js, spo2Status)."],
  ["Hata", "Ekranda teknik paket adı görünüyor", bots.filter((b) => Object.values(b.plans).some((p) => p.leaks.length)).map((b) => [b.name, []]),
    "Sağlık ekranında kaynak olarak “Health Connect (com.fitbit.FitbitMobile)” yazıyor.", "Paket adı yerine “Fitbit” yazılsın (health-hub.js)."],
  ["Hata", "Saatin verisi kayboluyor, yanlış ya da görünmüyor", find("gorunmuyor", "kayip", "yanlis", "ekranyanlis", "bozuk", "uydurma"), "Saatten gelen değer ile ekrandaki değer aynı değil.", "Aşağıdaki tabloda ilgili hücrenin notuna bak."],
  ["Hata", "Elle girişte sorun", bots.flatMap((b) => Object.values(b.manual).flatMap((m) => Object.entries(m).filter(([, r]) => !["tamam", "kilit"].includes(r[0])).map(([k, r]) => [b.name, [label[k] + " (" + r[1] + ")"]]))), "Uygulamanın kendi formundan girilen veri kaydedilmedi ya da ekrana gelmedi.", "Form ve kayıt adımı incelenmeli."],
  ["Geliştirme", "Hiç gelmeyecek veri için “Veri bekleniyor” yazıyor", minus(find("bekletiyor"), ["Kilo", "Tansiyon"]),
    "Kullanıcı saatinin hiç göndermediği veriyi bekliyor ya da eşitlemenin bozuk olduğunu sanıyor.", "“Bu saat göndermiyor” yazılsın ya da satır gizlensin."],
  ["Geliştirme", "Tansiyon ve kiloda “Veri bekleniyor” yerine ne yapılacağı yazmalı", find("bekletiyor").map(([n, l]) => [n, l.filter((x) => ["Kilo", "Tansiyon"].includes(x))]).filter(([, l]) => l.length),
    "Bu iki veri çoğu üyede saatten değil, tansiyon aletinden, tartıdan ya da elle girişten geliyor.", "“Ölçüm ekle” ya da “Cihaz bağla” yazılsın."],
  ["Geliştirme", "Gizlenen ölçümün nedeni ekranda yazmıyor", find("gizli", "bos"),
    "Satır sessizce kayboluyor. HRV, solunum gibi birkaç ölçümün nedeni yalnız Bağlantı kontrolü penceresinde var, stres ve kat için o da yok.", "Cihazlarım'a “Saatin neler veriyor?” satırı: gelenler, gelmeyenler, tahmin edilenler, elle eklenebilenler."],
  ["Geliştirme", "Tahmini uyku puanı kesin puan gibi yazıyor", bots.filter((b) => b.path === "hc" && /Puan: \d/.test(b.plans.pro.cells.sleep.row || "") && !/tahmin/i.test(b.plans.pro.cells.sleep.row)).map((b) => [b.name, []]),
    "Samsung ve Fitbit uyku puanını göndermiyor, VitalArc hesaplıyor. Uyku ayrıntısında “Tahmini” yazıyor, Bugün listesinde yazmıyor.", "Enerjideki gibi “≈” ya da “tahmini” eklensin."],
  ["Karar", "Temel üye EKG'yi elle ekleyemiyor", manualState("ecg_manual", "free", "kilit"),
    "Su, ilaç ve tansiyonu elle eklemek Temel'de açık, EKG kapalı.", "Bilerek böyleyse kalsın. Değilse elle EKG girişi Temel'e açılabilir, okuma ve yorum ücretli kalır."],
].filter(([, , list]) => list.length);

const cell = (b, k) => {
  const per = Object.entries(b.plans).map(([p, v]) => [p, v.cells[k]]), order = Object.keys(STATE);
  const worst = per.map(([, c]) => c).sort((x, y) => ["bad", "warn", "lock", "info", "mute", "ok"].indexOf(STATE[x.state][0]) - ["bad", "warn", "lock", "info", "mute", "ok"].indexOf(STATE[y.state][0]))[0];
  const [tone, text] = STATE[worst.state], [gives, src] = b.gives[k];
  const shown = gives === "unknown" ? ["ask", "Doğrulanmadı"] : [tone, text];
  const note = [gives === "yes" ? "Saat gönderiyor" : gives === "no" ? "Saatten gelmiyor" : "Gelip gelmediği bilinmiyor", src && "(" + src + ")", worst.note && "· " + worst.note].filter(Boolean).join(" ");
  return `<td class="${shown[0]}" title="${esc(note)}">${shown[1]}</td>`;
};
const total = bots.reduce((n, b) => n + Object.keys(b.plans).length * METRICS.length + Object.values(b.manual).reduce((m, x) => m + Object.keys(x).length, 0), 0);
const count = (path) => { const c = bots.filter((b) => b.path === path).flatMap((b) => Object.values(b.plans).flatMap((p) => METRICS.filter(([k]) => b.gives[k][0] === "yes").map(([k]) => p.cells[k].state)));
  return [c.length, c.filter((x) => x === "tamam").length]; };
const [hcSent, hcOk] = count("hc"), [gSent, gOk] = count("garmin");
const errs = bots.filter((b) => b.errors.length);
const lockedIn = (full) => METRICS.filter(([k]) => bots.some((b) => { const c = b.plans.free.cells[k]; return b.gives[k][0] === "yes" && c.locked && /kilitli/.test(c.note) === full; })).map(([, l]) => l);
const lockedBy = lockedIn(false), lockedAll = lockedIn(true);
const hiddenFree = [...new Set(bots.flatMap((b) => METRICS.filter(([k]) => b.gives[k][0] === "yes" && b.plans.free.cells[k].state === "kilit").map(([, l]) => l)))];
const wrongTier = bots.flatMap((b) => Object.entries(b.plans).filter(([p, v]) => v.tier !== { free: "free", plus: "plus", pro: "pro", trial: "pro", expired: "free" }[p]).map(([p]) => b.name + " · " + PLAN[p]));
const shot = bots.find((b) => b.id === "fitbit-charge") ? "fitbit-charge" : bots[0].id;

const html = `<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VitalArc bot raporu</title>
<style>
:root{--bg:#f1f2ee;--card:#fff;--text:#20211d;--soft:#5d5f57;--line:#d9dad3;--ok:#1f6b45;--okb:#dff0e6;--warn:#7d4d00;--warnb:#fbeacb;--bad:#97261c;--badb:#f9dcd8;--info:#1c5573;--infob:#dcecf5;--muteb:#ebece7}
@media(prefers-color-scheme:dark){:root{--bg:#131412;--card:#1d1e1b;--text:#eceae2;--soft:#a9a89f;--line:#34352f;--ok:#8fd3ac;--okb:#1c3326;--warn:#f0bd72;--warnb:#3a2c14;--bad:#f3a59b;--badb:#40201c;--info:#96cbe6;--infob:#19303c;--muteb:#262722}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 "IBM Plex Sans",system-ui,sans-serif}main{max-width:1120px;margin:auto;padding:28px 18px 60px}
h1{font-size:30px;line-height:1.15;margin:0 0 6px}h2{font-size:21px;margin:38px 0 10px}h3{font-size:17px;margin:0 0 4px}p{margin:0 0 10px;max-width:72ch}.soft{color:var(--soft)}
.find{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:15px 17px;margin:0 0 10px}.find p{margin:4px 0}.find ul{margin:6px 0 0;padding-left:19px;font-size:14px;color:var(--soft)}
.tag{display:inline-block;font-size:13px;font-weight:600;padding:1px 9px;border-radius:20px;margin-bottom:6px}.Hata{background:var(--badb);color:var(--bad)}.Geliştirme{background:var(--warnb);color:var(--warn)}.Karar{background:var(--infob);color:var(--info)}
.scroll{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:12px}table{border-collapse:collapse;width:100%;font-size:13.5px}th,td{padding:8px 9px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}thead th{font-size:13px;min-width:112px}tbody th{white-space:nowrap;position:sticky;left:0;background:var(--card)}tr:last-child>*{border-bottom:0}
.ok{color:var(--ok);background:var(--okb)}.warn{color:var(--warn);background:var(--warnb)}.bad{color:var(--bad);background:var(--badb);font-weight:600}.info,.lock{color:var(--info);background:var(--infob)}.mute{color:var(--soft);background:var(--muteb)}.ask{color:var(--soft);border:1px dashed var(--soft)}
.shots{display:flex;gap:14px;overflow-x:auto;padding-bottom:6px}.shots figure{margin:0;flex:0 0 230px}.shots img{width:230px;border-radius:14px;border:1px solid var(--line)}figcaption{font-size:14px;color:var(--soft);margin-top:4px}li{margin:3px 0}
</style><main>
<h1>Saatler ne gönderiyor, uygulama ne gösteriyor?</h1>
<p class="soft">${new Date(data.at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })} · ${bots.length} bot, ${total} kontrol · yalnız bu Mac'te, uydurma verilerle</p>
<ul><li><b>Samsung ve Fitbit:</b> Android uygulamasının biçimiyle gönderilen ${hcSent} değerin ${hcOk} tanesi doğru kaydedildi ve ekranda doğru göründü.</li>
<li><b>Garmin:</b> yerel kayda doğrudan konan ${gSent} değerin ${gOk} tanesi ekranda doğru göründü. Garmin hesabından çekme adımı sınanmadı.</li></ul>
<p>Aynı değer her üyelikte yeniden sayılır.${hcOk + gOk === hcSent + gSent ? " Bulunan sorunların hepsi verinin <b>gelmediği</b> durumlarda." : ""}</p>
<h2>Arayüzde neyi geliştirmeli?</h2>
${FINDINGS.map(([kind, title, list, why, fix]) => `<section class="find"><span class="tag ${kind}">${kind}</span><h3>${esc(title)}</h3><p>${esc(why)}</p><p><b>Öneri:</b> ${esc(fix)}</p><ul>${where(list)}</ul></section>`).join("") || "<p>Bulgu yok.</p>"}
<h2>Hangi cihazdan ne geliyor?</h2>
<p class="soft">Bir üyelikte bile sorun varsa hücrede o yazar. Bilgisayarda hücrenin üzerinde bekleyince nedeni çıkar.</p>
<div class="scroll"><table><thead><tr><th>Ölçüm</th>${bots.map((b) => `<th>${esc(b.name)}</th>`).join("")}</tr></thead><tbody>
${METRICS.map(([k, l]) => `<tr><th>${esc(l)}</th>${bots.map((b) => cell(b, k)).join("")}</tr>`).join("")}</tbody></table></div>
<p class="soft" style="margin-top:10px">Kaynak: Samsung, Fitbit ve OMRON için önceki saha testleri ve proje kayıtları, Garmin Fenix için proje kaydı, Garmin Lily için yalnız uygulamanın cihaz listesi. “Tahmin” saatin vermediği, VitalArc'ın hesapladığı değerdir. Samsung'da dinlenik nabız da gece nabzından hesaplanır.</p>
<h2>Saatten gelmeyen, elle girilenler</h2>
<p>Su, ilaç, tansiyon ve EKG uygulamanın kendi formlarından girildi.</p>
<div class="scroll"><table><thead><tr><th>Veri</th><th>Temel üye</th><th>Plus üye</th></tr></thead><tbody>${MANUAL.map(([k, l]) => `<tr><th>${esc(l)}</th>${["free", "plus"].map((p) => {
  const states = [...new Set(bots.map((b) => b.manual[p][k][0]))], s = states.find((x) => x !== "tamam") || "tamam";
  return `<td class="${STATE[s][0]}">${s === "tamam" ? "Çalışıyor" : STATE[s][1]}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>
<h2>Üyelikler</h2>
<ul><li>${wrongTier.length ? "Yanlış açılan üyelik: " + esc(wrongTier.join(", ")) : "Temel, Plus, Pro, Pro deneme ve süresi dolmuş Pro doğru haklarla açıldı."}</li>
<li>${hiddenFree.length ? "Temel üyenin hiç göremediği değerler: " + esc(hiddenFree.join(", ")) + "." : "Saatten gelen hiçbir değer Temel üyeden gizlenmiyor."}</li>
${lockedAll.length ? "<li>Temel'de ayrıntı ekranı tamamen kilitli: " + esc(lockedAll.join(", ")) + ".</li>" : ""}
${lockedBy.length ? "<li>Temel'de ayrıntıda değer görünüyor, analiz bölümü Plus istiyor: " + esc(lockedBy.join(", ")) + ".</li>" : ""}
<li>${errs.length ? "Sayfa hatası: " + esc(errs.map((b) => b.name + " (" + b.errors.join("; ") + ")").join(", ")) : "Hiçbir botta sayfa hatası çıkmadı."}</li></ul>
<h2>Ekran görüntüleri (Temel üye)</h2>
<div class="shots">${bots.map((b) => `<figure><img loading="lazy" src="${b.id}-free.png" alt="${esc(b.name)} Bugün ekranı"><figcaption>${esc(b.name)}</figcaption></figure>`).join("")}</div>
<h2>Yeni veri kaynakları için öneriler</h2>
<p class="soft">Bunlar bot sonucu değil, kod incelemesinden çıktı.</p>
<ul><li><b>Su:</b> VitalArc, Health Connect'teki su kayıtlarını okumuyor. Başka uygulamada su kaydeden Android kullanıcısı aynı suyu burada yeniden giriyor. Yeni Android sürümü gerekir.</li>
<li><b>Garmin'de kilo ve tansiyon:</b> VitalArc bunları Garmin hesabından çekmiyor. Üye, Health Connect'e yazan bir tansiyon aletini ya da tartıyı bağlayabiliyor, ama Garmin'in kendi tartısı ve aleti için doğrudan yol yok.</li>
<li><b>EKG:</b> Health Connect'te EKG türü yok, hiçbir saatten otomatik gelemez. PDF ya da görselden okuma tek yol.</li></ul>
<h2>Bu botlar neyi kanıtlamaz?</h2>
<ul><li>Bir saatin gerçekte ne gönderdiğini bot bulamaz. Tablodaki “geliyor / gelmiyor” bilgisi önceki saha testlerinden ve proje kayıtlarından alındı. “Doğrulanmadı” yazanları yalnız gerçek cihaz cevaplar.</li>
<li>Garmin botlarında yalnız gösterim sınandı, Garmin hesabına bağlanma sınanmadı.</li>
<li>Android uygulamasının Health Connect'i okuması sınanmadı. Botlar, uygulamanın sunucuya gönderdiği paketi taklit eder.</li>
<li>Fotoğraf ve PDF okuma, YZ yorumları, bildirimler ve telefonun kendi izin pencereleri sınanmadı.</li>
<li>Her çalıştırmada üç durum bilerek bozulur. Botlar bunları yakalayamazsa rapor üretilmez.</li></ul>
</main></html>`;
fs.writeFileSync(dir + "/rapor.html", html);
console.log("Rapor: " + dir + "/rapor.html · " + FINDINGS.length + " bulgu");
