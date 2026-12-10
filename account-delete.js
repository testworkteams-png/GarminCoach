/* VitalArc — v240 "Hesabımı sil" (Ayarlar › Hesap › Veri ve gizlilik).
 * Şifre + "SİL" ile talep → motor requestAccountDeletion; hesap kapanır, 7 gün sonra günlük cron kalıcı siler.
 * Bu sürede giriş yapan kullanıcı tam ekran bekleme penceresinde silmeyi iptal edebilir (cancelAccountDeletion).
 * Bağımlılıklar app.js'ten init ile gelir: apiCall, getSettings, logout, reload, toast. */
(function () {
  "use strict";

  const GRACE_DAYS = 7;
  let deps = null;
  const $ = (id) => document.getElementById(id);

  function purgeDateText(requestedIso) {
    const t = new Date(requestedIso).getTime() + GRACE_DAYS * 86400000;
    return new Date(t).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Istanbul" });
  }

  function confirmOk() {
    return String($("acct-del-confirm")?.value || "").trim().toLocaleUpperCase("tr-TR") === "SİL";
  }

  function validate() {
    const btn = $("acct-del-submit");
    const needPw = window.__vaHasPassword !== false; // v246 — yalnız Google ile açılmış hesapta şifre yok
    if (btn) btn.disabled = !((!needPw || $("acct-del-password")?.value) && confirmOk());
  }

  function setError(msg) {
    const el = $("acct-del-error");
    if (!el) return;
    el.textContent = msg || "";
    el.classList.toggle("hidden", !msg);
  }

  function openDelete() {
    ["acct-del-password", "acct-del-confirm"].forEach((id) => {
      const el = $(id);
      if (el) el.value = "";
    });
    setError("");
    const noPw = window.__vaHasPassword === false;
    document.querySelectorAll(".acct-del-pw").forEach((el) => el.classList.toggle("hidden", noPw));
    document.querySelector(".acct-del-pw-google")?.classList.toggle("hidden", !noPw);
    validate();
    $("account-delete-modal")?.classList.add("open");
  }

  function closeDelete() {
    $("account-delete-modal")?.classList.remove("open");
  }

  async function submitDelete() {
    if (!deps || !confirmOk()) return;
    const btn = $("acct-del-submit");
    const prev = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Siliniyor…";
    setError("");
    try {
      const res = await deps.apiCall({
        action: "requestAccountDeletion",
        password: $("acct-del-password").value,
        confirm: $("acct-del-confirm").value,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || "Silme talebi alınamadı.");
      closeDelete();
      deps.toast(`Hesabın ${purgeDateText(json.deletion_requested_at)} tarihinde kalıcı silinecek. O güne kadar giriş yapıp iptal edebilirsin.`);
      await deps.logout();
    } catch (err) {
      setError(err.message);
      btn.textContent = prev;
      validate();
    }
  }

  // Oturum açıkken ayarlar her yüklendiğinde çağrılır: bekleyen silme varsa tam ekran pencere.
  function checkPending() {
    const at = deps?.getSettings?.()?.deletion_requested_at || null;
    const modal = $("account-pending-modal");
    if (!modal) return;
    if (at) {
      const d = $("acct-pending-date");
      if (d) d.textContent = purgeDateText(at);
    }
    modal.classList.toggle("open", Boolean(at));
  }

  async function cancelDelete() {
    const btn = $("acct-pending-cancel");
    if (btn) btn.disabled = true;
    try {
      const res = await deps.apiCall({ action: "cancelAccountDeletion" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || "İptal edilemedi.");
      $("account-pending-modal")?.classList.remove("open");
      deps.toast("Silme iptal edildi. Hesabın ve verilerin yerinde.");
      await deps.reload();
    } catch (err) {
      deps.toast(err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  document.addEventListener("input", (ev) => {
    if (ev.target?.id === "acct-del-password" || ev.target?.id === "acct-del-confirm") validate();
  });
  document.addEventListener("click", (ev) => {
    const el = ev.target?.closest?.("[data-acct-del]");
    if (!el) return;
    const act = el.getAttribute("data-acct-del");
    if (act === "open") openDelete();
    else if (act === "close") closeDelete();
    else if (act === "submit") submitDelete();
    else if (act === "cancel") cancelDelete();
    else if (act === "logout") {
      $("account-pending-modal")?.classList.remove("open");
      deps?.logout?.();
    }
  });

  window.VitalArcAccountDelete = {
    init(d) {
      deps = d;
    },
    checkPending,
    open: openDelete,
  };
})();
