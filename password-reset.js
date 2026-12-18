/* VitalArc — Şifremi unuttum (v141)
 * Kullanıcı talep eder → yöneticilere bildirim gider → yönetici panelden 6 haneli tek kullanımlık kod üretir
 * (30 dk, 5 hatalı denemede kilit; sunucuda yalnızca hash) → kullanıcı kod + yeni şifre ile günceller.
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  function setMsg(text, kind) {
    const el = $("pw-reset-msg");
    if (!el) return;
    el.textContent = text || "";
    el.className = `pw-reset-msg${kind ? ` is-${kind}` : ""}`;
  }

  function showStep(n) {
    $("pw-reset-step-1")?.classList.toggle("hidden", n !== 1);
    $("pw-reset-step-2")?.classList.toggle("hidden", n !== 2);
    if (document.documentElement.hasAttribute("data-ufuk")) {
      const hint = $("auth-default-hint");
      if (hint) hint.textContent = n === 2 ? "Güvenliğini koru" : "Hesabına yeniden eriş";
    }
    if (n === 2) {
      const e1 = $("pw-reset-email")?.value?.trim();
      const e2 = $("pw-reset-email-2");
      if (e2 && e1 && !e2.value) e2.value = e1;
      setTimeout(() => (e2?.value ? $("pw-reset-code") : e2)?.focus(), 50);
    }
  }

  function open() {
    const loginEmail = $("login-username")?.value?.trim() || "";
    $("auth-login-form")?.classList.add("hidden");
    $("auth-tabs")?.classList.add("hidden");
    $("auth-reset-form")?.classList.remove("hidden");
    const hint = $("auth-default-hint");
    if (hint) hint.textContent = "Şifre sıfırlama";
    if (loginEmail.includes("@") && $("pw-reset-email")) $("pw-reset-email").value = loginEmail;
    window.setAuthError?.("");
    setMsg("");
    showStep(1);
  }

  function back() {
    $("auth-reset-form")?.classList.add("hidden");
    setMsg("");
    window.switchAuthMode?.("login");
  }

  async function post(payload) {
    const res = await fetch(ENGINE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false) throw new Error(json.error || `İstek başarısız (HTTP ${res.status}).`);
    return json;
  }

  async function withBusy(btn, fn) {
    if (btn) {
      btn.disabled = true;
      btn.classList.add("is-loading");
    }
    try {
      await fn();
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.classList.remove("is-loading");
      }
    }
  }

  async function request(btn) {
    const email = $("pw-reset-email")?.value?.trim().toLowerCase() || "";
    if (!email.includes("@")) {
      setMsg("Geçerli bir e-posta adresi gir.", "err");
      return;
    }
    await withBusy(btn, async () => {
      try {
        const json = await post({ action: "requestPasswordReset", identifier: email });
        setMsg(json.message || "Talebin alındı.", "ok");
        showStep(2);
      } catch (err) {
        setMsg(err.message, "err");
      }
    });
  }

  async function redeem(btn) {
    const email = $("pw-reset-email-2")?.value?.trim().toLowerCase() || "";
    const code = ($("pw-reset-code")?.value || "").replace(/\D/g, "");
    const p1 = $("pw-reset-new")?.value || "";
    const p2 = $("pw-reset-new-2")?.value || "";
    if (!email.includes("@")) return setMsg("Geçerli bir e-posta adresi gir.", "err");
    if (code.length !== 6) return setMsg("Kod 6 haneli olmalı.", "err");
    if (p1.length < 8) return setMsg("Yeni şifre en az 8 karakter olmalı.", "err");
    if (p1 !== p2) return setMsg("Şifreler eşleşmiyor.", "err");
    await withBusy(btn, async () => {
      try {
        const json = await post({ action: "redeemPasswordReset", identifier: email, code, new_password: p1 });
        ["pw-reset-code", "pw-reset-new", "pw-reset-new-2"].forEach((id) => {
          const el = $(id);
          if (el) el.value = "";
        });
        back();
        if ($("login-username")) $("login-username").value = email;
        $("login-password")?.focus();
        window.showToast?.(json.message || "Şifren güncellendi.");
      } catch (err) {
        setMsg(err.message, "err");
      }
    });
  }

  document.addEventListener("click", (ev) => {
    const btn = ev.target.closest?.("[data-pwreset]");
    if (!btn) return;
    ev.preventDefault();
    const act = btn.getAttribute("data-pwreset");
    if (act === "open") open();
    else if (act === "back") back();
    else if (act === "have-code") {
      setMsg("");
      showStep(2);
    } else if (act === "request") request(btn);
    else if (act === "redeem") redeem(btn);
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    const t = ev.target;
    if (!t?.closest?.("#auth-reset-form")) return;
    ev.preventDefault();
    if (t.closest("#pw-reset-step-1")) request(document.querySelector('[data-pwreset="request"]'));
    else if (t.closest("#pw-reset-step-2")) redeem(document.querySelector('[data-pwreset="redeem"]'));
  });

  window.VitalArcPasswordReset = { open, back };
})();
