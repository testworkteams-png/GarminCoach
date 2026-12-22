// v485 — Ortak onay penceresi: window.confirm / window.prompt yerine alttan açılan, Türkçe ve temalı pencere.
// Capacitor'ın Android sistem penceresi "OK / Cancel" düğmeleriyle temasız çıkıyordu.
// VitalArcConfirm({ title, body, action, danger, cancel, input, requireText }) →
//   input yoksa Promise<boolean>, input varsa Promise<string | null>.
(function () {
  const dialog = document.getElementById("va-confirm");
  const titleEl = document.getElementById("va-confirm-title");
  const bodyEl = document.getElementById("va-confirm-body");
  const field = document.getElementById("va-confirm-input");
  const okBtn = document.getElementById("va-confirm-ok");
  const cancelBtn = document.getElementById("va-confirm-cancel");
  let pending = null;
  let wantsText = false;
  let mustType = "";

  function finish(ok) {
    const resolve = pending;
    pending = null;
    if (dialog.open) dialog.close();
    if (!resolve) return;
    if (wantsText) resolve(ok ? field.value : null);
    else resolve(Boolean(ok));
  }

  function syncOk() {
    okBtn.disabled = Boolean(mustType) && field.value.trim() !== mustType;
  }

  window.VitalArcConfirm = function (opts = {}) {
    const { title = "", body = "", action = "Devam et", danger = false, cancel = "Vazgeç", input = null, requireText = "" } = opts;
    if (pending) finish(false);
    wantsText = Boolean(input);
    mustType = String(requireText || "").trim();
    titleEl.textContent = title;
    bodyEl.textContent = body;
    bodyEl.hidden = !body;
    const showField = wantsText || Boolean(mustType);
    field.hidden = !showField;
    field.value = input?.value ?? "";
    field.placeholder = input?.placeholder ?? mustType;
    field.inputMode = input?.inputmode || "text";
    field.readOnly = Boolean(input?.readonly);
    okBtn.textContent = action;
    okBtn.classList.toggle("is-danger", Boolean(danger));
    cancelBtn.hidden = !cancel;
    cancelBtn.textContent = cancel || "";
    syncOk();
    dialog.showModal();
    if (showField && !field.readOnly) field.focus();
    else (cancel ? cancelBtn : okBtn).focus();
    return new Promise((resolve) => { pending = resolve; });
  };

  dialog.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (!okBtn.disabled) finish(true);
  });
  cancelBtn.addEventListener("click", () => finish(false));
  field.addEventListener("input", syncOk);
  // Geri tuşu, Esc, aşağı kaydırma veya karartmaya dokunma = Vazgeç.
  // Kapanış olayı gecikmeli gelir; arada yeni pencere açıldıysa onu iptal etmez.
  dialog.addEventListener("close", () => { if (!dialog.open) finish(false); });
  dialog.addEventListener("click", (ev) => {
    if (ev.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (ev.clientY < r.top || ev.clientX < r.left || ev.clientX > r.right) finish(false);
  });
})();
