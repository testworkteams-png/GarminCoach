// v488 — Yükleme iskeleti: "yükleniyor…", "%--", "--°" yer tutucuları yerine gelecek içeriğin şeklinde soluk çubuk.
// watch(el): öğe ilk kez yazılınca iskelet kalkar. 10 sn içinde yazılmazsa yer tutucu geri gelir;
// retry verilmişse tek satır "Veriler alınamadı · Tekrar dene" çıkar (hata mesajı açılmaz).
(function () {
  const FAIL_TEXT = "Veriler alınamadı · bağlantını kontrol et";

  function watch(el, opts = {}) {
    if (!el || el.dataset.vaSkel) return;
    el.dataset.vaSkel = "1";
    el.classList.add("va-skel");
    el.setAttribute("aria-busy", "true");
    if (opts.width) el.style.setProperty("--skel-w", opts.width);
    let timer = 0;
    const obs = new MutationObserver(() => done());
    function done() {
      obs.disconnect();
      clearTimeout(timer);
      el.classList.remove("va-skel", "va-skel-fail");
      el.removeAttribute("aria-busy");
      delete el.dataset.vaSkel;
    }
    obs.observe(el, { childList: true, characterData: true, subtree: true });
    timer = setTimeout(() => {
      done();
      if (typeof opts.retry === "function") fail(el, opts);
    }, opts.timeout || 10000);
  }

  function fail(el, opts) {
    const text = document.createElement("span");
    text.textContent = FAIL_TEXT;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "va-skel-retry";
    btn.textContent = "Tekrar dene";
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      watch(el, opts);
      opts.retry();
    });
    el.replaceChildren(text, btn);
    el.classList.add("va-skel-fail");
  }

  // Liste iskeleti (mücadele sıralaması gibi innerHTML ile dolan alanlar için).
  function rows(n = 5) {
    const row = '<div class="va-skel-row"><span class="va-skel va-skel-dot"></span><span class="va-skel-col"><span class="va-skel"></span><span class="va-skel va-skel-sub"></span></span><span class="va-skel va-skel-val"></span></div>';
    return `<div class="va-skel-list" role="status" aria-label="Yükleniyor">${row.repeat(n)}</div>`;
  }

  window.VitalArcSkeleton = { watch, rows };

  const retryHome = () => window.loadAllData?.();
  const targets = [
    ["home-live-meta", { width: "14em", retry: retryHome }],
    ["immunity-compact-score", { width: "3em" }],
    ["immunity-inner-badge", { width: "4.5em" }],
    ["immunity-action-note", { width: "15em" }],
    ["weather-sum-inline", { width: "3.5em" }],
    ["weather-sum-aqi", { width: "4.5em" }],
    ["me-sub", { width: "10em" }],
  ];
  for (const [id, opts] of targets) watch(document.getElementById(id), opts);
})();
