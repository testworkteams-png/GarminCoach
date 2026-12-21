/* v324 — index.html içindeki satır içi betikten taşındı (CSP script-src 'unsafe-inline' olmadan çalışsın). Açılış ekranı öğesinin hemen ardından defer'siz yüklenir. */
// v451 — Yön B (Kinetik VA) + Alternatif 1 (Kinetik Çizim & Atmosfer): IBM Plex Sans yüklenince (en geç 450 ms) wordmark açılır.
(function () {
  var s = document.getElementById("app-boot-splash");
  var done = function () { if (s) s.classList.add("is-font-ready"); };
  try {
    if (document.fonts && document.fonts.load) {
      Promise.race([document.fonts.load('600 28px "IBM Plex Sans"'), new Promise(function (r) { setTimeout(r, 450); })]).then(done, done);
    } else done();
  } catch (_) { done(); }
})();
