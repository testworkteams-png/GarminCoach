/* Denetim G-04/G-09 (v323) — Satır içi on*="" işleyicileri yerine data-on-<olay>="…" + belge düzeyinde tek dinleyici.
   Amaç: CSP script-src'den 'unsafe-inline' kaldırılabilsin. İşleyici metni eval edilmez; küçük bir çözümleyiciyle okunur.
   Desteklenen yazım (index.html ve JS şablonlarındaki tüm işleyiciler bu kalıplarda):
     fn(arg, …) · a.b.fn(arg) · window.X?.fn?.(arg) · çağrı; çağrı · return çağrı() / return false · if (event.target === this) çağrı()
   Argümanlar: 'dizge', sayı, true/false/null/undefined, this, event, this.value gibi yollar, { anahtar: değer }.
   Yeni işleyici yazarken bu kalıplara uy; daha karmaşık mantığı adlandırılmış bir fonksiyona taşı (bkz. VaInline)
   ve çağrılan kökü ALLOW listesine ekle. Bu dosya <head> içinde defer'siz yüklenir: belge düzeyindeki ilk dinleyici olmalıdır. */
(function () {
  "use strict";
  var TYPES = ["click", "change", "input", "submit", "keydown", "blur"];
  function toSet() { var o = Object.create(null); for (var i = 0; i < arguments.length; i++) o[arguments[i]] = 1; return o; }
  // Savunma katmanı (izin listesi): enjekte edilmiş bir data-on-* özniteliği yalnız uygulamanın kendi işleyicilerine ulaşabilsin.
  var ALLOW = toSet(
    // Yalnız bu küresel adlar (window.<ad> ve alt yolları) çağrılabilir. Yeni işleyici eklerken kökünü buraya ekle.
    "GarminAdmin", "GarminCycle", "VaInline", "VitalArcCardio", "VitalArcHC", "VitalArcPlan", "VitalArcUpdater",
    "acknowledgeBodyAiModal", "acknowledgeRedFlags", "addHydrationFromUi", "addLabDraftRow", "applyAiSuggestedRotation",
    "applyCustomPreset", "applyMedPreset", "askCoachPreset", "cancelOAuthSignup", "clearAllNotifications", "closeBodyMetricModal",
    "closeLabDetailSheet", "closeLabModal", "closeMedModal", "closeMedScanModal", "closeMedScanSourceSheet", "closeModals",
    "closeProfileMenu", "closeQuickAddSheet", "closeScaleReviewModal", "closeWorkoutDetail", "deleteSelectedLabReport",
    "detectLiveBrowserGps", "dismissBodyAiModal", "dismissHolidayBanner", "exportArchivePdf", "exportCsv", "exportUserHealthData",
    "filterActivities", "filterLabTable", "focusHomeMetric", "goToLabSlide", "linkGoogleAccount", "logoutApp", "markAllNotifsRead",
    "moveLabCarousel", "openBiometricModal", "openBodyMetricModal", "openDailyReportView", "openDeviceBrandSetting",
    "openGarminSetupTab", "openHealthSection", "openHomeLayoutEditor", "openLabDirectSlide", "openLabModal", "openManualScaleModal",
    "openMeSettings", "openMedModal", "openProfileTab", "openQuickAddSheet", "openThemeSettings", "openWatchSettings",
    "openWorkoutModal", "openWorkoutModalPreset", "pickMedPhotoSource", "quickAdd", "quickAddBack", "quickAddSaveBp",
    "rateAiInsight", "reanalyzeSelectedActivity", "refreshAiInsight", "refreshLabAiSummary", "renderCustomCompareChart",
    "requestBodyAiCommentary", "resetBiometricThresholds", "retryPendingScaleSync", "saveAiInsightPreferences",
    "saveAppCredentials", "saveBadgePrefs", "saveDisplayName", "saveGarminIntegration", "saveScaleSettings", "saveSettings",
    "saveWatchBrand", "saveWatchModel", "scrollToWeatherCard", "selectActivity", "selectMuscle", "sendTestAiNotification",
    "setAppThemeOverride", "setBodyDetailRange", "setLabTableFilter", "startGoogleSignIn", "stepMedDose", "submitAppLogin",
    "submitBiometricModal", "submitCoachChat", "submitLabModal", "submitMedModal", "submitMedScan", "submitScaleReviewModal",
    "submitUserRegister", "submitWorkoutModal", "switchAuthMode", "switchBbChartMode", "switchCeoMode", "switchHealthSubTab",
    "switchHrChartMode", "switchHrvChartMode", "switchMoveChartMode", "switchMoveDay", "switchSettingsSubTab",
    "switchStressChartMode", "switchTrendMode", "switchWorkoutSubTab", "toggleActivityFilter", "toggleAiInsightAccordion",
    "toggleAlertsDrawer", "toggleAuthPassword", "toggleCalmThemeMode", "toggleHomeBarsAccordion", "toggleImmunityAccordion",
    "toggleLabAiExpand", "toggleLabCarouselAccordion", "toggleMapLayer", "toggleNotifDrawer", "toggleWeatherAccordion",
    "toggleWorkoutAiExpand", "toggleWorkoutFields", "runEngineAction", "triggerLabUpload", "triggerMedPhotoScan", "scanMedFromModal", "testNotifSound",
    "triggerScaleScreenshotUpload", "updateSettingsDirtyState", "validateInviteCodeInput"
  );
  var EVENT_CALLS = toSet("preventDefault", "stopPropagation");
  var DENY_SEG = toSet("constructor", "__proto__", "prototype", "ownerDocument", "defaultView", "contentWindow", "contentDocument");
  var cache = new Map();

  function tokenize(src) {
    var toks = [], i = 0, n = src.length, m;
    while (i < n) {
      var c = src[i];
      if (c === " " || c === "\t" || c === "\n" || c === "\r") { i++; continue; }
      if (c === "'" || c === '"') {
        var s = "", j = i + 1;
        while (j < n && src[j] !== c) {
          if (src[j] === "\\" && j + 1 < n) { var e = src[j + 1]; s += e === "n" ? "\n" : e === "t" ? "\t" : e; j += 2; }
          else s += src[j++];
        }
        if (j >= n) throw new Error("kapanmamış dizge");
        toks.push({ t: "str", v: s }); i = j + 1; continue;
      }
      if ((m = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/i.exec(src.slice(i))) && (c === "-" || (c >= "0" && c <= "9"))) { toks.push({ t: "num", v: Number(m[0]) }); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_$][\w$]*/.exec(src.slice(i)))) { toks.push({ t: "id", v: m[0] }); i += m[0].length; continue; }
      if (src.substr(i, 3) === "===") { toks.push({ t: "===" }); i += 3; continue; }
      if (src.substr(i, 2) === "?.") { toks.push({ t: "?." }); i += 2; continue; }
      if ("().,;{}:".indexOf(c) >= 0) { toks.push({ t: c }); i++; continue; }
      throw new Error("beklenmeyen karakter: " + c);
    }
    return toks;
  }

  function parse(src) {
    var toks = tokenize(src), p = 0;
    function peek(t, k) { var x = toks[p + (k || 0)]; return !!x && x.t === t; }
    function eat(t) { if (!peek(t)) throw new Error("beklenen: " + t); return toks[p++]; }
    function isWord(v) { return peek("id") && toks[p].v === v; }
    function path() {
      var segs = [eat("id").v], opt = [false];
      for (;;) {
        if (peek(".")) { p++; segs.push(eat("id").v); opt.push(false); }
        else if (peek("?.") && !peek("(", 1)) { p++; segs.push(eat("id").v); opt.push(true); }
        else break;
      }
      return { segs: segs, opt: opt };
    }
    function value() {
      var k = toks[p];
      if (!k) throw new Error("eksik değer");
      if (k.t === "str" || k.t === "num") { p++; return { k: "lit", v: k.v }; }
      if (k.t === "{") return object();
      if (k.t !== "id") throw new Error("beklenmeyen: " + k.t);
      if (k.v === "true" || k.v === "false") { p++; return { k: "lit", v: k.v === "true" }; }
      if (k.v === "null") { p++; return { k: "lit", v: null }; }
      if (k.v === "undefined") { p++; return { k: "lit", v: undefined }; }
      var pth = path();
      if (peek("(") || peek("?.")) throw new Error("argümanda çağrı desteklenmez");
      return { k: "path", p: pth };
    }
    function object() {
      eat("{");
      var o = { k: "obj", props: [] };
      while (!peek("}")) {
        var key = toks[p++];
        if (!key || (key.t !== "id" && key.t !== "str")) throw new Error("nesne anahtarı");
        eat(":");
        o.props.push([key.v, value()]);
        if (peek(",")) p++; else break;
      }
      eat("}");
      return o;
    }
    function call() {
      var pth = path(), optCall = false;
      if (peek("?.")) { p++; optCall = true; }
      eat("(");
      var args = [];
      if (!peek(")")) { args.push(value()); while (peek(",")) { p++; args.push(value()); } }
      eat(")");
      return { k: "call", p: pth, optCall: optCall, args: args };
    }
    function expr() {
      if (peek("id") && !/^(true|false|null|undefined)$/.test(toks[p].v)) return call();
      return value();
    }
    function stmt() {
      if (isWord("return")) { p++; return { k: "ret", e: (p >= toks.length || peek(";")) ? null : expr() }; }
      if (isWord("if")) { p++; eat("("); var a = value(); eat("==="); var b = value(); eat(")"); return { k: "if", a: a, b: b, s: stmt() }; }
      return expr();
    }
    var body = [];
    while (p < toks.length) {
      if (peek(";")) { p++; continue; }
      body.push(stmt());
      if (p < toks.length) eat(";");
    }
    return body;
  }

  function resolve(pth, ctx, isCall) {
    var segs = pth.segs, r = segs[0], cur, owner, i;
    if (r === "this" || r === "event") {
      if (isCall && !(r === "event" && segs.length === 2 && EVENT_CALLS[segs[1]])) throw new Error("izin verilmeyen çağrı: " + segs.join("."));
      cur = r === "this" ? ctx.el : ctx.ev;
      i = 1;
    } else {
      i = r === "window" ? 1 : 0;
      if (i >= segs.length || !ALLOW[segs[i]]) throw new Error("izin listesinde değil: " + segs.join("."));
      cur = window;
    }
    for (; i < segs.length; i++) {
      var s = segs[i];
      if (DENY_SEG[s]) throw new Error("izin verilmeyen ad: " + s);
      if (cur == null) return { val: undefined, owner: undefined };
      owner = cur;
      cur = cur[s];
    }
    return { val: cur, owner: owner };
  }

  function val(node, ctx) {
    if (node.k === "lit") return node.v;
    if (node.k === "path") return resolve(node.p, ctx).val;
    if (node.k === "obj") {
      var o = {};
      for (var i = 0; i < node.props.length; i++) o[node.props[i][0]] = val(node.props[i][1], ctx);
      return o;
    }
    var r = resolve(node.p, ctx, true);
    if (typeof r.val !== "function") {
      if (!node.optCall && node.p.opt.indexOf(true) < 0) console.warn("[inline-handlers] tanımsız fonksiyon: " + node.p.segs.join("."));
      return undefined;
    }
    var args = [];
    for (var j = 0; j < node.args.length; j++) args.push(val(node.args[j], ctx));
    return r.val.apply(r.owner, args);
  }

  function exec(body, ctx) {
    for (var i = 0; i < body.length; i++) {
      var st = body[i];
      if (st.k === "ret") return st.e ? val(st.e, ctx) : undefined;
      if (st.k === "if") {
        if (val(st.a, ctx) === val(st.b, ctx)) {
          var res = exec([st.s], ctx);
          if (st.s.k === "ret") return res;
        }
        continue;
      }
      val(st, ctx);
    }
    return undefined;
  }

  var report = typeof window.reportError === "function"
    ? function (e) { window.reportError(e); }
    : function (e) { setTimeout(function () { throw e; }); };

  function run(src, el, ev) {
    var body = cache.get(src);
    if (body === undefined) {
      try { body = parse(src); } catch (e) { body = null; console.error("[inline-handlers] çözümlenemedi: " + src + " — " + e.message); }
      cache.set(src, body);
    }
    if (!body) return;
    try {
      if (exec(body, { el: el, ev: ev }) === false) ev.preventDefault();
    } catch (e) {
      report(e);
    }
  }

  TYPES.forEach(function (type) {
    var attr = "data-on-" + type;
    // Kabarcıklanan olaylar: hedeften yukarı, satır içi işleyicilerdeki sırayla; stopPropagation() zinciri keser.
    document.addEventListener(type, function (ev) {
      for (var el = ev.target; el && el !== document; el = el.parentNode) {
        if (el.nodeType !== 1) continue;
        if (type === "click" && el.disabled === true) continue; // devre dışı düğmenin işleyicisi çalışmaz
        var src = el.getAttribute(attr);
        if (src !== null) {
          run(src, el, ev);
          if (ev.cancelBubble) break;
        }
      }
      // Satır içi işleyicide stopPropagation() belge dinleyicilerine (dışarı tıklayınca kapat vb.) ulaşmayı engellerdi; aynısı korunur.
      if (ev.cancelBubble) ev.stopImmediatePropagation();
    });
    // Kabarcıklanmayan olaylar (blur, bubbles:false ile gönderilen olaylar): yalnız hedefin kendi işleyicisi.
    document.addEventListener(type, function (ev) {
      if (ev.bubbles) return;
      var el = ev.target;
      if (el && el.nodeType === 1 && el.getAttribute) {
        var src = el.getAttribute(attr);
        if (src !== null) run(src, el, ev);
      }
    }, true);
  });

  // Satır içi ifadeden fonksiyona taşınan küçük yardımcılar.
  window.VaInline = {
    upper: function (el) { el.value = el.value.toUpperCase(); },
    activateKey: function (ev, fn) {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        if (typeof fn === "function") fn();
      }
    },
    _parse: parse,
  };
})();
