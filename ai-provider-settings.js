(function () {
  const PROVIDERS = {
    system: {
      id: "system",
      label: "VitalArc Ortak",
      short: "Ortak Havuz",
      sub: "Ek anahtar gerekmez · Günlük sistem kotası",
      keyPlaceholder: "",
      models: [],
    },
    gemini: {
      id: "gemini",
      label: "Google Gemini",
      short: "Gemini",
      sub: "AI Studio API anahtarı (AIza...)",
      keyPlaceholder: "AIza... (mevcut anahtarı korumak için boş bırak)",
      models: [
        { value: "", label: "Otomatik (Gemini 3.6 Flash · önerilen)" },
        { value: "gemini-3.6-flash", label: "gemini-3.6-flash" },
        { value: "gemini-3.5-flash", label: "gemini-3.5-flash" },
        { value: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite" },
        { value: "gemini-2.5-flash", label: "gemini-2.5-flash" },
        { value: "gemini-2.5-pro", label: "gemini-2.5-pro" },
        { value: "__custom__", label: "Özel model adı gir..." },
      ],
    },
    openai: {
      id: "openai",
      label: "OpenAI",
      short: "OpenAI",
      sub: "ChatGPT API anahtarı (sk-...)",
      keyPlaceholder: "sk-... (mevcut anahtarı korumak için boş bırak)",
      models: [
        { value: "", label: "Otomatik (gpt-4o-mini · hızlı ve ekonomik)" },
        { value: "gpt-4o-mini", label: "gpt-4o-mini" },
        { value: "gpt-4o", label: "gpt-4o" },
        { value: "gpt-4.1-mini", label: "gpt-4.1-mini" },
        { value: "gpt-4.1", label: "gpt-4.1" },
        { value: "gpt-5-mini", label: "gpt-5-mini" },
        { value: "__custom__", label: "Özel model adı gir..." },
      ],
    },
    anthropic: {
      id: "anthropic",
      label: "Anthropic Claude",
      short: "Claude",
      sub: "Claude API anahtarı (sk-ant-...)",
      keyPlaceholder: "sk-ant-... (mevcut anahtarı korumak için boş bırak)",
      models: [
        { value: "", label: "Otomatik (Claude Sonnet 4.5)" },
        { value: "claude-sonnet-4-5", label: "claude-sonnet-4-5" },
        { value: "claude-haiku-4-5", label: "claude-haiku-4-5" },
        { value: "claude-sonnet-4-6", label: "claude-sonnet-4-6" },
        { value: "claude-sonnet-5-5", label: "claude-sonnet-5-5" },
        { value: "claude-haiku-5-5", label: "claude-haiku-5-5" },
        { value: "__custom__", label: "Özel model adı gir..." },
      ],
    },
  };

  let deps = {
    apiCall: null,
    getIntegration: null,
    loadAllData: null,
    toast: null,
  };

  let _bound = false;
  let _busy = false;
  let _dirty = false;
  let _selectedProvider = "system";
  let _selectedModel = "";
  let _customModel = "";
  let _showKey = false;

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(msg) {
    if (typeof deps.toast === "function") deps.toast(msg);
  }

  function normalizeProv(raw) {
    const p = String(raw || "system").toLowerCase().trim();
    return PROVIDERS[p] ? p : "system";
  }

  function formatRelativeTr(iso) {
    if (!iso) return "";
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "";
    const diffMin = Math.round((Date.now() - ms) / 60000);
    if (diffMin < 1) return "az önce";
    if (diffMin < 60) return `${diffMin} dk önce`;
    const diffH = Math.round(diffMin / 60);
    if (diffH < 24) return `${diffH} sa önce`;
    return new Date(ms).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
  }

  function setTestBanner(state, text) {
    const el = document.getElementById("ai-test-result");
    if (!el) return;
    if (!text) {
      el.className = "ai-test-result hidden";
      el.removeAttribute("data-state");
      el.textContent = "";
      return;
    }
    el.className = "ai-test-result";
    el.dataset.state = state || "ok";
    el.textContent = text;
  }

  function resolveServerProvider(integ) {
    if (!integ) return "system";
    if (integ.ai_provider && PROVIDERS[integ.ai_provider]) {
      if (integ.ai_provider !== "system" && integ.has_personal_ai_key) return integ.ai_provider;
      if (integ.ai_provider === "system" && integ.has_personal_gemini_key) return "gemini";
      return integ.ai_provider;
    }
    return integ.has_personal_gemini_key ? "gemini" : "system";
  }

  function syncDraftFromIntegration(integ) {
    const srvProv = resolveServerProvider(integ);
    _selectedProvider = srvProv;
    const savedModel = String(integ?.ai_model || "").trim();
    const spec = PROVIDERS[srvProv];
    if (!savedModel || !spec || srvProv === "system") {
      _selectedModel = "";
      _customModel = "";
    } else if (spec.models.some((m) => m.value === savedModel)) {
      _selectedModel = savedModel;
      _customModel = "";
    } else {
      _selectedModel = "__custom__";
      _customModel = savedModel;
    }
  }

  function renderFormFields() {
    const spec = PROVIDERS[_selectedProvider] || PROVIDERS.system;
    const isPersonal = _selectedProvider !== "system";
    const integ = deps.getIntegration?.() || null;
    const srvProv = resolveServerProvider(integ);
    const hasPersonalNow = Boolean(integ?.has_personal_ai_key || integ?.has_personal_gemini_key);

    document.querySelectorAll("#ai-provider-picker [data-ai-provider]").forEach((btn) => {
      const p = btn.getAttribute("data-ai-provider");
      const active = p === _selectedProvider;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const fieldsWrap = document.getElementById("ai-personal-fields");
    if (fieldsWrap) fieldsWrap.classList.toggle("hidden", !isPersonal);

    const keyInp = document.getElementById("inp-ai-api-key");
    if (keyInp) {
      const hasSavedForProv = hasPersonalNow && srvProv === _selectedProvider;
      keyInp.placeholder = hasSavedForProv
        ? spec.keyPlaceholder
        : _selectedProvider === "openai"
        ? "sk-..."
        : _selectedProvider === "anthropic"
        ? "sk-ant-..."
        : "AIza...";
      keyInp.type = _showKey ? "text" : "password";
    }

    const visBtn = document.getElementById("btn-toggle-ai-key-vis");
    if (visBtn) {
      visBtn.textContent = _showKey ? "Gizle" : "Göster";
      visBtn.setAttribute("aria-pressed", _showKey ? "true" : "false");
    }

    const sel = document.getElementById("sel-ai-model");
    if (sel && isPersonal) {
      const opts = spec.models || [];
      sel.innerHTML = opts
        .map((m) => `<option value="${esc(m.value)}">${esc(m.label)}</option>`)
        .join("");
      const hasVal = opts.some((m) => m.value === _selectedModel);
      sel.value = hasVal ? _selectedModel : "";
      _selectedModel = sel.value;
    }

    const customWrap = document.getElementById("ai-custom-model-wrap");
    const customInp = document.getElementById("inp-ai-custom-model");
    const showCustom = isPersonal && _selectedModel === "__custom__";
    if (customWrap) customWrap.classList.toggle("hidden", !showCustom);
    if (customInp && document.activeElement !== customInp) {
      customInp.value = _customModel;
    }

    const saveBtn = document.getElementById("btn-save-ai-config");
    const testBtn = document.getElementById("btn-test-ai-config");
    const clearBtn = document.getElementById("btn-clear-ai-config");
    if (saveBtn) {
      saveBtn.disabled = _busy;
      saveBtn.textContent = isPersonal ? "Test et ve kaydet" : "Ortak havuza geç";
    }
    if (testBtn) {
      testBtn.classList.toggle("hidden", !isPersonal);
      testBtn.disabled = _busy;
    }
    if (clearBtn) {
      clearBtn.classList.toggle("hidden", !hasPersonalNow);
      clearBtn.disabled = _busy;
    }
  }

  // v194 — Temel pakette YZ yok: ne ortak havuz ne kişisel anahtar. Kart kilitli görünür; kayıtlı anahtar varsa
  // yalnızca silinebilir (paket yükselince kendiliğinden yeniden çalışır). Sunucu da aynı kuralı uygular.
  function aiLocked(integ) {
    if (window.VitalArcFresh?.active()) return !window.VitalArcPlan.can("daily_ai") || integ?.ai_allowed === false;
    const tier = integ?.effective_tier || window.VitalArcPlan?.getTier?.() || "free";
    if (integ && integ.ai_allowed === true) return false;
    if (integ && integ.ai_allowed === false) return true;
    return tier !== "plus" && tier !== "pro";
  }

  function renderLocked(card, integ) {
    card.classList.add("is-ai-locked");
    const badgeEl = document.getElementById("ai-provider-status-badge");
    const hintEl = document.getElementById("ai-provider-hint");
    const hasKey = Boolean(integ?.has_personal_ai_key || integ?.has_personal_gemini_key);
    const keyHint = integ?.ai_key_hint || integ?.gemini_key_hint || "";
    if (badgeEl) {
      badgeEl.textContent = "Plus / Pro";
      badgeEl.className = "badge badge-warn mono";
    }
    if (hintEl) {
      hintEl.dataset.state = "warn";
      hintEl.innerHTML =
        `Günlük YZ özeti <strong>Plus</strong> ile açılır. Koç sohbeti, raporlar ve belge tarama <strong>Pro</strong> gerektirir.` +
        (hasKey
          ? `<div class="ai-lock-key">Kayıtlı anahtarın${keyHint ? ` (${esc(keyHint)})` : ""} saklanıyor ama Temel pakette kullanılmıyor; Plus/Pro'ya geçince kendiliğinden yeniden çalışır.</div>`
          : "") +
        `<div class="ai-lock-actions"><button type="button" class="btn btn-primary btn-sm" data-plan-action="compare" data-feature="daily_ai">Paketleri gör</button>` +
        (hasKey ? `<button type="button" class="btn btn-sm" data-ai-action="clear">Anahtarı sil</button>` : "") +
        `</div>`;
    }
  }

  function render() {
    const card = document.getElementById("ai-provider-card");
    if (!card) return;

    const integ = deps.getIntegration?.() || null;
    if (aiLocked(integ)) {
      renderLocked(card, integ);
      return;
    }
    card.classList.remove("is-ai-locked");
    if (!_dirty) {
      syncDraftFromIntegration(integ);
    }

    const badgeEl = document.getElementById("ai-provider-status-badge");
    const hintEl = document.getElementById("ai-provider-hint");
    const srvProv = resolveServerProvider(integ);
    const spec = PROVIDERS[srvProv] || PROVIDERS.system;
    const hasPersonal = Boolean(
      srvProv !== "system" && (integ?.has_personal_ai_key || integ?.has_personal_gemini_key)
    );
    const keyHint = integ?.ai_key_hint || integ?.gemini_key_hint || "";
    const modelTxt = integ?.ai_model ? String(integ.ai_model) : "Otomatik";
    const lastErr = integ?.ai_last_error ? String(integ.ai_last_error) : "";
    const lastTested = formatRelativeTr(integ?.ai_last_tested_at);
    const allowSys = integ?.allow_system_gemini !== false;

    if (badgeEl) {
      if (hasPersonal && lastErr) {
        badgeEl.textContent = `${spec.short} · Hata`;
        badgeEl.className = "badge badge-crit mono";
      } else if (hasPersonal) {
        badgeEl.textContent = `Kişisel · ${spec.short}`;
        badgeEl.className = "badge badge-ok mono";
      } else if (!allowSys) {
        badgeEl.textContent = "Anahtar Gerekli";
        badgeEl.className = "badge badge-warn mono";
      } else {
        badgeEl.textContent = "Ortak Havuz";
        badgeEl.className = "badge badge-info mono";
      }
    }

    if (hintEl) {
      if (hasPersonal) {
        hintEl.dataset.state = lastErr ? "error" : "ok";
        const parts = [
          `Aktif kaynak: <strong>${esc(spec.label)}</strong>`,
          keyHint ? `(${esc(keyHint)})` : "",
          `· Model: <strong>${esc(modelTxt)}</strong>`,
          lastTested ? `· Son test: ${esc(lastTested)}` : "",
        ].filter(Boolean);
        const errPart = lastErr
          ? `<div style="margin-top:6px; color:var(--red,#e06c60);"><strong>Son çağrı uyarısı:</strong> ${esc(lastErr)}</div>`
          : "";
        hintEl.innerHTML = `${parts.join(" ")}${errPart}`;
      } else if (!allowSys) {
        hintEl.dataset.state = "warn";
        hintEl.innerHTML =
          "Bu hesapta ortak VitalArc YZ havuzu kapalı. YZ özellikleri için aşağıdan kendi <strong>Gemini</strong>, <strong>OpenAI</strong> veya <strong>Claude</strong> API anahtarınızı girebilirsiniz.";
      } else {
        hintEl.dataset.state = "idle";
        hintEl.innerHTML =
          "Şu an <strong>VitalArc Ortak Gemini</strong> havuzu aktif. İsterseniz kendi Gemini, OpenAI veya Anthropic Claude anahtarınızı bağlayıp kendi hesabınız üzerinden kullanabilirsiniz.";
      }
    }

    renderFormFields();
  }

  function getSelectedModelValue() {
    if (_selectedProvider === "system") return null;
    if (_selectedModel === "__custom__") {
      const inp = document.getElementById("inp-ai-custom-model");
      const val = String(inp ? inp.value : _customModel).trim();
      return val || null;
    }
    return _selectedModel ? String(_selectedModel).trim() : null;
  }

  function selectProvider(provider) {
    const next = normalizeProv(provider);
    if (next === _selectedProvider) return;
    _selectedProvider = next;
    _dirty = true;
    const integ = deps.getIntegration?.() || null;
    const srvProv = resolveServerProvider(integ);
    if (next === srvProv && integ?.ai_model) {
      const spec = PROVIDERS[next];
      if (spec?.models.some((m) => m.value === integ.ai_model)) {
        _selectedModel = integ.ai_model;
        _customModel = "";
      } else {
        _selectedModel = "__custom__";
        _customModel = integ.ai_model;
      }
    } else {
      _selectedModel = "";
      _customModel = "";
    }
    const keyInp = document.getElementById("inp-ai-api-key");
    if (keyInp) keyInp.value = "";
    setTestBanner("", "");
    renderFormFields();
  }

  function toggleKeyVisibility() {
    _showKey = !_showKey;
    renderFormFields();
  }

  async function testConnection() {
    if (_busy || typeof deps.apiCall !== "function") return;
    if (_selectedProvider === "system") {
      toast("Test etmek için Google Gemini, OpenAI veya Anthropic seçin.");
      return;
    }
    const keyInp = document.getElementById("inp-ai-api-key");
    const rawKey = keyInp ? keyInp.value.trim() : "";
    const modelVal = getSelectedModelValue();
    if (_selectedModel === "__custom__" && !modelVal) {
      toast("Özel model seçiliyse bir model adı girin.");
      document.getElementById("inp-ai-custom-model")?.focus?.();
      return;
    }

    _busy = true;
    renderFormFields();
    setTestBanner("idle", `${PROVIDERS[_selectedProvider].label} bağlantısı test ediliyor...`);
    try {
      const payload = {
        action: "testAiConfig",
        ai_provider: _selectedProvider,
        ai_model: modelVal,
      };
      if (rawKey) payload.ai_api_key = rawKey;
      const res = await deps.apiCall(payload);
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      const mLabel = String(json?.model_used || modelVal || "Varsayılan").replace(/^models\//, "");
      const msTxt = json?.latency_ms != null ? ` · ${json.latency_ms} ms` : "";
      const okMsg = `✓ Bağlantı başarılı · ${PROVIDERS[_selectedProvider].short} (${mLabel})${msTxt}`;
      setTestBanner("ok", okMsg);
      toast(okMsg);
    } catch (err) {
      const msg = err?.message || "Bağlantı testi başarısız.";
      setTestBanner("error", `✕ ${msg}`);
      toast(msg);
    } finally {
      _busy = false;
      renderFormFields();
    }
  }

  async function saveConfig(ev) {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    if (_busy || typeof deps.apiCall !== "function") return;

    const keyInp = document.getElementById("inp-ai-api-key");
    const rawKey = keyInp ? keyInp.value.trim() : "";
    const modelVal = getSelectedModelValue();
    if (_selectedProvider !== "system" && _selectedModel === "__custom__" && !modelVal) {
      toast("Özel model seçiliyse bir model adı girin.");
      document.getElementById("inp-ai-custom-model")?.focus?.();
      return;
    }

    _busy = true;
    renderFormFields();
    if (_selectedProvider !== "system") {
      setTestBanner("idle", `${PROVIDERS[_selectedProvider].label} anahtarı doğrulanıyor ve kaydediliyor...`);
    } else {
      setTestBanner("", "");
    }

    try {
      const payload = {
        action: "saveAiConfig",
        ai_provider: _selectedProvider,
        ai_model: modelVal,
        test_first: _selectedProvider !== "system",
      };
      if (rawKey) payload.ai_api_key = rawKey;

      const res = await deps.apiCall(payload);
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }

      if (keyInp) keyInp.value = "";
      _dirty = false;
      _showKey = false;
      if (typeof deps.loadAllData === "function") {
        await deps.loadAllData();
      } else {
        render();
      }
      if (_selectedProvider === "system") {
        setTestBanner("", "");
        toast("✓ VitalArc ortak YZ havuzuna geçildi.");
      } else {
        const mLabel = String(json?.model_used || modelVal || "Otomatik").replace(/^models\//, "");
        const okMsg = `✓ ${PROVIDERS[_selectedProvider].label} (${mLabel}) kaydedildi.`;
        setTestBanner("ok", okMsg);
        toast(okMsg);
      }
    } catch (err) {
      const msg = err?.message || "YZ ayarları kaydedilemedi.";
      setTestBanner("error", `✕ ${msg}`);
      toast(msg);
    } finally {
      _busy = false;
      renderFormFields();
    }
  }

  async function clearPersonalKey() {
    if (_busy || typeof deps.apiCall !== "function") return;
    _busy = true;
    renderFormFields();
    try {
      const res = await deps.apiCall({ action: "saveAiConfig", ai_provider: "system" });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      const keyInp = document.getElementById("inp-ai-api-key");
      if (keyInp) keyInp.value = "";
      _dirty = false;
      _showKey = false;
      setTestBanner("", "");
      if (typeof deps.loadAllData === "function") {
        await deps.loadAllData();
      } else {
        render();
      }
      toast(aiLocked(deps.getIntegration?.() || null) ? "✓ Kayıtlı YZ anahtarın silindi." : "✓ Kişisel YZ anahtarı kaldırıldı, ortak havuza dönüldü.");
    } catch (err) {
      toast(err?.message || "Anahtar kaldırılamadı.");
    } finally {
      _busy = false;
      renderFormFields();
    }
  }

  function resetInputs() {
    _dirty = false;
    _showKey = false;
    _selectedProvider = "system";
    _selectedModel = "";
    _customModel = "";
    const keyInp = document.getElementById("inp-ai-api-key");
    if (keyInp) keyInp.value = "";
    const customInp = document.getElementById("inp-ai-custom-model");
    if (customInp) customInp.value = "";
    setTestBanner("", "");
  }

  function formatModelLabel(source) {
    if (!source || source === "LOCAL_DETERMINISTIC") {
      return "Yerel Deterministik Performans Koçu";
    }
    const clean = String(source).replace(/^models\//, "").trim();
    if (!clean) return "Yapay Zeka Koçu";
    if (/^(gpt-|o[134]-|o[134]$|chatgpt)/i.test(clean)) return `OpenAI (${clean})`;
    if (/^claude-/i.test(clean)) return `Claude (${clean})`;
    if (/^gemini-/i.test(clean)) return `Gemini AI (${clean})`;
    return `YZ (${clean})`;
  }

  function bindEvents() {
    if (_bound) return;
    const card = document.getElementById("ai-provider-card");
    if (!card) return;
    _bound = true;

    card.addEventListener("click", (ev) => {
      const target = ev.target && typeof ev.target.closest === "function" ? ev.target : null;
      if (!target) return;
      const provBtn = target.closest("[data-ai-provider]");
      if (provBtn) {
        selectProvider(provBtn.getAttribute("data-ai-provider"));
        return;
      }
      const actionBtn = target.closest("[data-ai-action]");
      if (!actionBtn) return;
      const act = actionBtn.getAttribute("data-ai-action");
      if (act === "toggle-key") toggleKeyVisibility();
      else if (act === "test") testConnection();
      else if (act === "clear") clearPersonalKey();
    });

    card.addEventListener("change", (ev) => {
      const t = ev.target;
      if (!t || !t.id) return;
      if (t.id === "sel-ai-model") {
        _selectedModel = t.value;
        _dirty = true;
        setTestBanner("", "");
        renderFormFields();
      }
    });

    card.addEventListener("input", (ev) => {
      const t = ev.target;
      if (!t || !t.id) return;
      if (t.id === "inp-ai-custom-model") {
        _customModel = t.value;
        _dirty = true;
      } else if (t.id === "inp-ai-api-key") {
        _dirty = true;
      }
    });

    card.addEventListener("submit", (ev) => {
      if (ev.target && ev.target.id === "ai-provider-form") {
        saveConfig(ev);
      }
    });
  }

  function init(nextDeps) {
    if (nextDeps && typeof nextDeps === "object") {
      deps = { ...deps, ...nextDeps };
    }
    bindEvents();
    render();
  }

  window.VitalArcAiSettings = {
    init,
    render,
    selectProvider,
    toggleKeyVisibility,
    testConnection,
    saveConfig,
    clearPersonalKey,
    resetInputs,
    formatModelLabel,
  };
})();
