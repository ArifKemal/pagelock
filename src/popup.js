"use strict";

const api = globalThis.browser ?? globalThis.chrome;
const Policy = globalThis.PageLockPolicy;

const statusIndicator = document.getElementById("status-indicator");
const lockView = document.getElementById("lock-view");
const unlockView = document.getElementById("unlock-view");

const faviconWrap = document.getElementById("favicon-wrap");
const targetTitle = document.getElementById("target-title");
const targetSub = document.getElementById("target-sub");
const pinInput = document.getElementById("pin-input");
const togglePinBtn = document.getElementById("toggle-pin");
const ytOptionRow = document.getElementById("yt-option-row");
const hideYtChrome = document.getElementById("hide-yt-chrome");
const lockError = document.getElementById("lock-error");
const lockBtn = document.getElementById("lock-btn");

const lockedFaviconWrap = document.getElementById("locked-favicon-wrap");
const lockedTitle = document.getElementById("locked-title");
const lockedSub = document.getElementById("locked-sub");
const unlockPinInput = document.getElementById("unlock-pin-input");
const unlockError = document.getElementById("unlock-error");
const unlockBtn = document.getElementById("unlock-btn");

function setError(el, msg) {
  if (!msg) {
    el.textContent = "";
    el.classList.add("hidden");
  } else {
    el.textContent = msg;
    el.classList.remove("hidden");
  }
}

function cleanTabTitle(rawTitle, policy) {
  if (!rawTitle) return policy ? policy.label : "";
  if (policy && policy.kind === "youtube") {
    return rawTitle.replace(/\s*-\s*YouTube\s*$/i, "").trim() || policy.label;
  }
  return rawTitle.trim();
}

function renderFavicon(container, favIconUrl) {
  if (!favIconUrl || (!favIconUrl.startsWith("http://") && !favIconUrl.startsWith("https://"))) {
    return;
  }
  const img = document.createElement("img");
  img.src = favIconUrl;
  img.alt = "";
  img.addEventListener("error", () => img.remove());
  container.textContent = "";
  container.appendChild(img);
}

function showUnlockedUI(activePolicy, tab) {
  statusIndicator.classList.add("hidden");
  unlockView.classList.add("hidden");
  lockView.classList.remove("hidden");

  if (!activePolicy) {
    targetTitle.textContent = "This page cannot be locked";
    targetTitle.className = "tab-title err";
    targetSub.textContent = "Open a web page or YouTube video";
    ytOptionRow.classList.add("hidden");
    lockBtn.disabled = true;
    return;
  }

  targetTitle.className = "tab-title";
  targetTitle.textContent = cleanTabTitle(tab && tab.title, activePolicy);
  if (activePolicy.kind === "youtube") {
    targetSub.textContent = "YouTube · single-video lock";
    ytOptionRow.classList.remove("hidden");
  } else {
    targetSub.textContent = activePolicy.label;
    ytOptionRow.classList.add("hidden");
  }

  if (tab && tab.favIconUrl) {
    renderFavicon(faviconWrap, tab.favIconUrl);
  }

  lockBtn.disabled = false;
  setTimeout(() => pinInput.focus(), 30);
}

function showLockedUI(policy) {
  statusIndicator.classList.remove("hidden");
  lockView.classList.add("hidden");
  unlockView.classList.remove("hidden");

  if (policy) {
    lockedTitle.textContent = cleanTabTitle(policy.title, policy);
    lockedSub.textContent =
      policy.kind === "youtube" ? "YouTube · single-video lock" : policy.label || policy.canonicalUrl;
    if (policy.favIconUrl) {
      renderFavicon(lockedFaviconWrap, policy.favIconUrl);
    }
  }
  setTimeout(() => unlockPinInput.focus(), 30);
}

pinInput.addEventListener("input", () => {
  setError(lockError, "");
  pinInput.value = pinInput.value.replace(/\D/g, "").slice(0, 8);
});

unlockPinInput.addEventListener("input", () => {
  setError(unlockError, "");
  unlockPinInput.value = unlockPinInput.value.replace(/\D/g, "").slice(0, 8);
});

togglePinBtn.addEventListener("click", () => {
  const isPassword = pinInput.type === "password";
  pinInput.type = isPassword ? "text" : "password";
  togglePinBtn.style.color = isPassword ? "#f4f4f5" : "";
});

lockView.addEventListener("submit", async (e) => {
  e.preventDefault();
  setError(lockError, "");
  const pin = pinInput.value.trim();

  if (!Policy.validatePin(pin)) {
    setError(lockError, "Enter a 4–8 digit numeric PIN.");
    pinInput.focus();
    return;
  }

  lockBtn.disabled = true;
  try {
    const res = await api.runtime.sendMessage({
      type: "LOCK_ACTIVE_TAB",
      pin,
      hideYouTubeChrome: hideYtChrome.checked,
    });
    if (!res || !res.ok) {
      setError(lockError, (res && res.error) || "Could not start lock.");
      return;
    }
    pinInput.value = "";
    showLockedUI(res.policy);
    window.close();
  } catch (err) {
    setError(lockError, String(err));
  } finally {
    lockBtn.disabled = false;
  }
});

unlockView.addEventListener("submit", async (e) => {
  e.preventDefault();
  setError(unlockError, "");
  const pin = unlockPinInput.value.trim();

  if (!Policy.validatePin(pin)) {
    setError(unlockError, "Enter at least a 4-digit PIN.");
    unlockPinInput.focus();
    return;
  }

  unlockBtn.disabled = true;
  try {
    const res = await api.runtime.sendMessage({
      type: "UNLOCK_WITH_PIN",
      pin,
    });
    if (!res || !res.ok) {
      setError(unlockError, (res && res.error) || "Incorrect PIN.");
      unlockPinInput.value = "";
      unlockPinInput.focus();
      return;
    }
    unlockPinInput.value = "";
    window.close();
  } catch (err) {
    setError(unlockError, String(err));
  } finally {
    unlockBtn.disabled = false;
  }
});

(async () => {
  try {
    const state = await api.runtime.sendMessage({ type: "GET_STATE" });
    if (state && state.ok && state.locked) {
      showLockedUI(state.policy);
      return;
    }
  } catch {
    const stored = await api.storage.local.get("pagelock_state");
    const state = stored && stored.pagelock_state;
    if (state && state.locked) {
      showLockedUI(state.policy);
      return;
    }
  }
  const tabs = await api.tabs.query({ active: true, currentWindow: true });
  const activeTab = tabs[0];
  const policy = activeTab && activeTab.url ? Policy.parsePolicy(activeTab.url) : null;
  showUnlockedUI(policy, activeTab);
})();
