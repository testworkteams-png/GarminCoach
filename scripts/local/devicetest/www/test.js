// Yerel köprü (GarminNativeNotif) üzerinden gerçek kanallarla test hatırlatmaları kurar; uygulamanın verdiği biçimin aynısı.
const out = () => document.getElementById("out");
const say = (t) => { out().textContent = t; };
const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MED_BASE = 9000;

// Uygulama tüm listeyi tek seferde gönderir; test sayfası da kurulanları biriktirip listenin tamamını gönderir.
let queued = [];
function fresh(items) {
  queued = queued.filter((x) => x.at > Date.now()).concat(items);
  window.GarminNativeNotif.scheduleFreshReminders(JSON.stringify(queued.map((x) => ({
    at: x.at, type: x.type, title: x.title, body: x.body,
    route: JSON.stringify({ type: x.type, fr_keys: JSON.stringify([x.type.toLowerCase()]) }),
  }))));
}
const BP = (at) => ({ at, type: "FRESH_BP", title: "🩺 Sabah tansiyon ölçümü", body: "Ölçmek için dokun." });
const WATER = (at) => ({ at, type: "FRESH_WATER", title: "💧 Su zamanı", body: "Bugün hedefin 2 L · şu an 0,8 L." });
const MOVE = (at) => ({ at, type: "FRESH_MOVE", title: "🚶 Kısa hareket", body: "1 saattir hareketsizsin; 5 dk yürü." });

function meds() {
  // İlaç alarmı "HH:MM" diliminde çalar: bir sonraki tam dakikanın ardından gelir (en geç ~2 dk).
  const t = new Date(Date.now() + 120000);
  const slot = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  const day = isoDay(new Date());
  const item = (i, name, dose) => ({ id: MED_BASE + i, med_id: "test-" + i, name, icon: "💊", slot, dose, purpose: "", notes: "",
    start_date: day, end_date: "", log_date: day, taken_today: false });
  window.GarminNativeNotif.scheduleMedReminders(JSON.stringify([item(0, "Tansiyon ilacı", "1 tablet"), item(1, "D vitamini", "1 kapsül")]));
  return `İki ilaç ${slot} için kuruldu.`;
}

const ACT = {
  perm: () => { window.GarminNativeNotif.requestNotificationPermission(); return "İzin penceresi açıldı (Android 13+)."; },
  meds,
  bp: () => { fresh([BP(Date.now() + 60000)]); return "Tansiyon hatırlatması 1 dk sonra."; },
  water: () => { fresh([WATER(Date.now() + 60000)]); return "Su hatırlatması 1 dk sonra."; },
  move: () => { fresh([MOVE(Date.now() + 60000)]); return "Hareket hatırlatması 1 dk sonra."; },
  scale: () => {
    window.GarminNativeNotif.scheduleWeighInReminder(Date.now() + 60000, "⚖️ Tartılma zamanı",
      "Tartıl'a dokun, ölçümü ekle.", "Son ölçüm 7 gün önce. Tartıl'a dokun, ölçümü ekle.");
    return "Tartı hatırlatması 1 dk sonra.";
  },
  reboot: () => { const at = Date.now() + 300000; fresh([BP(at), WATER(at + 1000)]); return "5 dk sonrasına kuruldu. Şimdi cihazı yeniden başlat."; },
  bpDone: () => { window.GarminNativeNotif.cancelReminderSnoozes(JSON.stringify({ FRESH_BP: Date.now() })); return "Tansiyon ölçüldü bilgisi gönderildi."; },
  logout: () => { window.GarminNativeNotif.cancelReminderSnoozes("*"); return "Çıkış bilgisi gönderildi."; },
  clear: () => {
    const n = window.GarminNativeNotif;
    queued = [];
    n.scheduleFreshReminders("[]");
    n.cancelAllMedReminders?.();
    n.cancelWeighInReminder?.();
    return "Test hatırlatmaları silindi.";
  },
};

document.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-k]");
  if (!b) return;
  if (!window.GarminNativeNotif) { say("Yerel köprü yok: bu sayfa yalnız test APK'sında çalışır."); return; }
  const k = b.dataset.k;
  try {
    if (k.startsWith("snd:")) {
      say(window.GarminNativeNotif.testNotifSound(k.slice(4)) ? "Gönderildi · " + b.querySelector("span").firstChild.textContent : "Gönderilemedi");
      return;
    }
    say(ACT[k]());
  } catch (err) {
    say("Hata: " + (err?.message || err));
  }
});
