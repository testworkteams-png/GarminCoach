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
    return new Date(t).toLocaleString("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }) + " TSİ";
  }

  function calendar(id, start) {
    const day = 86400000;
    const elapsed = Math.floor((Date.now() - start) / day);
    const host = $(id);
    host.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = elapsed >= GRACE_DAYS ? "İptal süresi doldu" : "7 günlük iptal süresi";
    host.append(title);
    for (let i = 0; i < GRACE_DAYS; i++) {
      const cell = document.createElement("span");
      const date = new Date(start + i * day);
      cell.textContent = date.toLocaleDateString("tr-TR", { timeZone:"Europe/Istanbul", day:"numeric", month:"short" });
      if (i === elapsed) cell.setAttribute("aria-current", "step");
      if (i < elapsed) cell.className = "past";
      host.append(cell);
    }
    const note = document.createElement("p");
    note.textContent = id === "fa-grace" ? "Talep gönderilince oturum kapanır. Süre dolmadan yeniden giriş yapıp silmeyi iptal edebilirsin." :
      elapsed >= GRACE_DAYS ? "Hesap kalıcı silme işlemini bekliyor." : "Hesabını ve kayıtlarını korumak için silmeyi iptal et.";
    host.append(note);
  }

  function protectedAccount() {
    const settings = deps?.getSettings?.();
    return !settings || settings.role === "admin" || deps?.isOwner?.() || window.__vaHasPassword == null;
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
    if (protectedAccount()) return;
    calendar("fa-grace", Date.now());
    $("fa-delete-date").textContent = "Şimdi talep edersen yaklaşık " + purgeDateText(Date.now()) + " tarihine kadar iptal edebilirsin.";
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
    $("account-delete-modal").querySelector(".acct-del-card").scrollTop = 0;
  }

  function closeDelete() {
    $("account-delete-modal")?.classList.remove("open");
    $("acct-del-password").value = "";
    $("acct-del-confirm").value = "";
  }

  async function submitDelete() {
    if (protectedAccount() || !confirmOk() || $("acct-del-submit").disabled) return;
    const btn = $("acct-del-submit");
    const prev = btn.textContent;
    const session = deps;
    btn.disabled = true;
    btn.textContent = "Talep gönderiliyor…";
    setError("");
    try {
      const res = await deps.apiCall({
        action: "requestAccountDeletion",
        password: $("acct-del-password").value,
        confirm: $("acct-del-confirm").value,
      });
      const json = await res.json().catch(() => ({}));
      if (deps !== session) return;
      if (!res.ok || !json.ok || !json.deletion_requested_at) throw new Error(json.error || "Silme talebi alınamadı.");
      closeDelete();
      deps.toast(`İptal süresi ${purgeDateText(json.deletion_requested_at)} tarihinde sona eriyor.`);
      await deps.logout();
    } catch (err) {
      if (deps === session) setError(err.message);
    } finally {
      btn.textContent = prev;
      validate();
    }
  }

  // Oturum açıkken ayarlar her yüklendiğinde çağrılır: bekleyen silme varsa tam ekran pencere.
  function checkPending() {
    const at = deps?.getSettings?.()?.deletion_requested_at || null;
    const locked = Boolean(protectedAccount());
    $("fa-delete-row").classList.toggle("hidden", locked);
    $("ufuk-delete-options").classList.toggle("hidden", locked);
    if (locked) closeDelete();
    $("fa-cancel-error").textContent = "";
    const modal = $("account-pending-modal");
    if (!modal) return;
    if (at) {
      calendar("fa-pending-grace", Date.parse(at));
      const d = $("acct-pending-date");
      const planned = purgeDateText(at);
      if (d) d.textContent = planned;
      const reqEl = $("acct-pending-requested");
      if (reqEl) reqEl.textContent = new Date(at).toLocaleString("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }) + " TSİ";
      const planEl = $("acct-pending-planned");
      if (planEl) planEl.textContent = planned;
      const expired = Date.parse(at) + GRACE_DAYS * 86400000 <= Date.now();
      $("acct-pending-cancel").disabled = expired;
      if (expired) $("fa-cancel-error").textContent = "İptal süresi doldu.";
    }
    modal.classList.toggle("open", Boolean(at));
  }

  async function cancelDelete() {
    const btn = $("acct-pending-cancel");
    const settings = deps?.getSettings?.();
    if (!settings?.deletion_requested_at || btn.disabled) return;
    btn.disabled = true;
    $("fa-cancel-error").textContent = "";
    try {
      const res = await deps.apiCall({ action: "cancelAccountDeletion" });
      const json = await res.json().catch(() => ({}));
      if (settings !== deps.getSettings()) return;
      if (!res.ok || json.ok !== true) throw new Error(json.error || "İptal edilemedi.");
      settings.deletion_requested_at = null;
      $("account-pending-modal")?.classList.remove("open");
      deps.toast("Silme iptal edildi. Hesabın ve verilerin yerinde.");
      await deps.reload();
    } catch (err) {
      if (settings === deps.getSettings()) $("fa-cancel-error").textContent = err.message;
    } finally {
      if (settings === deps.getSettings()) btn.disabled = false;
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
    else if (act === "records" || act === "connections") {
      closeDelete();
      if (act === "records") window.openProfileTab("archive");
      else window.openMeSettings("connections");
    }
    else if (act === "archive") {
      closeDelete();
      const selection = $("fm-export");
      selection.open = true;
      selection.scrollIntoView({block:"center"});
    }
    else if (act === "pending-export") {
      $("account-pending-modal")?.classList.remove("open");
      window.openMeSettings?.("account");
      const selection = $("fm-export");
      if (selection) {
        selection.open = true;
        selection.scrollIntoView({ block: "center" });
      }
    }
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
