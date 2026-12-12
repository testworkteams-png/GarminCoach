/* v324 — index.html içindeki satır içi betikten taşındı (CSP script-src 'unsafe-inline' olmadan çalışsın). Açılış ekranı öğesinin hemen ardından defer'siz yüklenir. */
// v154 — İsim animasyonu Barlow Condensed yüklenince (en geç 600 ms) başlar; yedek yazı tipi görünüp değişmez.
(function () {
  var s = document.getElementById("app-boot-splash");
  var done = function () { if (s) s.classList.add("is-font-ready"); };
  try {
    if (document.fonts && document.fonts.load) {
      Promise.race([document.fonts.load('500 22px "Barlow Condensed"'), new Promise(function (r) { setTimeout(r, 600); })]).then(done, done);
    } else done();
  } catch (_) { done(); }
})();
