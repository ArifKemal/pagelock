"use strict";

const api = globalThis.browser ?? globalThis.chrome;
const Policy = globalThis.PageLockPolicy;

const STORAGE_KEY = "pagelock_state";
let recoveryPromise = null;

function isRecovering() {
  return recoveryPromise !== null;
}

async function getLockState() {
  const res = await api.storage.local.get(STORAGE_KEY);
  return res[STORAGE_KEY] || null;
}

async function setLockState(state) {
  if (state) {
    await api.storage.local.set({ [STORAGE_KEY]: state });
    await api.action.setBadgeText({ text: "ON" });
    await api.action.setBadgeBackgroundColor({ color: "#18181b" });
  } else {
    await api.storage.local.remove(STORAGE_KEY);
    await api.action.setBadgeText({ text: "" });
  }
}

async function notifyTab(tabId, message) {
  try {
    await api.tabs.sendMessage(tabId, message);
  } catch {
    // Tab may still be loading or not yet injectable
  }
}

function ensureLockedTabAlive(state) {
  if (!state || !state.locked) return Promise.resolve(state);
  if (recoveryPromise) return recoveryPromise;

  recoveryPromise = (async () => {
    try {
      const existingTab = await api.tabs.get(state.tabId);
      if (existingTab && existingTab.id != null) {
        if (existingTab.url && !Policy.isUrlAllowed(state.policy, existingTab.url)) {
          await api.tabs.update(existingTab.id, { url: state.policy.canonicalUrl });
        }
        return state;
      }
    } catch {
      // Locked tab no longer exists (window or browser was closed and reopened)
    }

    // 1. If session restore already reopened the locked URL, adopt that tab
    const allTabs = await api.tabs.query({});
    const restoredMatch = allTabs.find(
      (t) => t.id != null && t.url && Policy.isUrlAllowed(state.policy, t.url)
    );
    if (restoredMatch) {
      state.tabId = restoredMatch.id;
      state.windowId = restoredMatch.windowId;
      await setLockState(state);
      await api.tabs.update(state.tabId, { active: true });
      await api.windows.update(state.windowId, { focused: true });
      await notifyTab(state.tabId, {
        type: "LOCK_STATUS_CHANGED",
        locked: true,
        policy: state.policy,
        hideYouTubeChrome: state.hideYouTubeChrome,
      });
      return state;
    }

    // 2. Otherwise open the locked URL in an existing window (or a new window)
    const normalWindows = await api.windows.getAll({ windowTypes: ["normal"] });
    if (normalWindows && normalWindows.length > 0) {
      const targetWin = normalWindows[0];
      const reopened = await api.tabs.create({
        windowId: targetWin.id,
        url: state.policy.canonicalUrl,
        active: true,
      });
      state.tabId = reopened.id;
      state.windowId = reopened.windowId;
      await setLockState(state);
      await api.windows.update(state.windowId, { focused: true });
      return state;
    }

    const createdWin = await api.windows.create({
      url: state.policy.canonicalUrl,
      focused: true,
    });
    const newTab = createdWin.tabs && createdWin.tabs[0];
    if (newTab) {
      state.tabId = newTab.id;
      state.windowId = createdWin.id;
      await setLockState(state);
    }
    return state;
  })().finally(() => {
    recoveryPromise = null;
  });

  return recoveryPromise;
}

async function focusLockedTab(state) {
  try {
    await api.tabs.update(state.tabId, { active: true });
    if (state.windowId != null) {
      await api.windows.update(state.windowId, { focused: true });
    }
  } catch {
    await ensureLockedTabAlive(state);
  }
}

async function restoreLockOnStartup() {
  const state = await getLockState();
  if (state && state.locked) {
    await api.action.setBadgeText({ text: "ON" });
    await api.action.setBadgeBackgroundColor({ color: "#18181b" });
    await ensureLockedTabAlive(state);
  } else {
    await api.action.setBadgeText({ text: "" });
  }
}

api.runtime.onStartup.addListener(() => {
  restoreLockOnStartup();
});

api.runtime.onInstalled.addListener(() => {
  restoreLockOnStartup();
});

// Also check immediately when background script wakes up
restoreLockOnStartup();

// 1. Prevent switching to any other tab
api.tabs.onActivated.addListener(async (activeInfo) => {
  const state = await getLockState();
  if (!state || !state.locked || isRecovering()) return;
  if (activeInfo.tabId !== state.tabId) {
    await focusLockedTab(state);
  }
});

// 2. Prevent opening new tabs (Ctrl+T, +, middle-click, popup tabs)
api.tabs.onCreated.addListener(async (tab) => {
  const state = await getLockState();
  if (!state || !state.locked || isRecovering()) return;
  if (tab.id != null && tab.id !== state.tabId) {
    // If the old locked tab is gone (browser restarted), recover instead of closing the new tab
    try {
      await api.tabs.get(state.tabId);
    } catch {
      await ensureLockedTabAlive(state);
      return;
    }
    try {
      await api.tabs.remove(tab.id);
    } catch {
      // Already closed
    }
    await focusLockedTab(state);
  }
});

// 3. Prevent opening new browser windows (Ctrl+N, popup windows)
api.windows.onCreated.addListener(async (win) => {
  const state = await getLockState();
  if (!state || !state.locked || isRecovering()) return;
  if (win.id != null && win.id !== state.windowId) {
    // If the old locked window is gone (browser restarted), recover into this window
    try {
      await api.windows.get(state.windowId);
    } catch {
      await ensureLockedTabAlive(state);
      return;
    }
    try {
      await api.windows.remove(win.id);
    } catch {
      // Already closed
    }
    await focusLockedTab(state);
  }
});

// 4. If locked tab is closed (Ctrl+W or X), immediately reopen it
api.tabs.onRemoved.addListener(async (tabId) => {
  const state = await getLockState();
  if (!state || !state.locked || isRecovering()) return;
  if (tabId !== state.tabId) return;

  await ensureLockedTabAlive(state);
});

// 5. Enforce URL lock on tab updates and webNavigation
async function enforceUrlOnTab(tabId, url) {
  if (!url) return;
  const state = await getLockState();
  if (!state || !state.locked || tabId !== state.tabId) return;

  if (!Policy.isUrlAllowed(state.policy, url)) {
    try {
      await api.tabs.update(tabId, { url: state.policy.canonicalUrl });
    } catch {
      // Ignore transient navigation errors
    }
  }
}

api.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.url) {
    await enforceUrlOnTab(tabId, changeInfo.url);
  }
});

api.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.frameId !== 0) return;
  await enforceUrlOnTab(details.tabId, details.url);
});

api.webNavigation.onHistoryStateUpdated.addListener(async (details) => {
  if (details.frameId !== 0) return;
  await enforceUrlOnTab(details.tabId, details.url);
});

// 6. Message API for popup.js and content.js (Firefox Promise + Chrome callback compatible)
async function handleMessage(message, sender) {
  try {
    if (message.type === "GET_STATE") {
      const state = await getLockState();
      const isSenderLockedTab = Boolean(
        state && state.locked && sender.tab && sender.tab.id === state.tabId
      );
      return {
        ok: true,
        locked: Boolean(state && state.locked),
        policy: state ? state.policy : null,
        tabId: state ? state.tabId : null,
        hideYouTubeChrome: state ? Boolean(state.hideYouTubeChrome) : true,
        isThisTabLocked: isSenderLockedTab,
      };
    }

    if (message.type === "LOCK_ACTIVE_TAB") {
      const { pin, hideYouTubeChrome = true } = message;
      if (!Policy.validatePin(pin)) {
        return {
          ok: false,
          error: "PIN 4 ile 8 hane arasında yalnızca rakamlardan oluşmalıdır.",
        };
      }

      const tabs = await api.tabs.query({ active: true, currentWindow: true });
      const tab = tabs[0];
      if (!tab || tab.id == null || !tab.url) {
        return { ok: false, error: "Aktif sekme okunamadı." };
      }

      const policy = Policy.parsePolicy(tab.url);
      if (!policy) {
        return {
          ok: false,
          error: "Bu sayfa kilitlenemez. Lütfen bir web sayfası veya YouTube videosu açın.",
        };
      }
      policy.title = tab.title || "";
      policy.favIconUrl = tab.favIconUrl || "";

      const pinHash = await Policy.hashPin(pin);
      const newState = {
        locked: true,
        tabId: tab.id,
        windowId: tab.windowId,
        policy,
        pinHash,
        hideYouTubeChrome: Boolean(hideYouTubeChrome),
        lockedAt: Date.now(),
      };

      await setLockState(newState);
      await notifyTab(tab.id, {
        type: "LOCK_STATUS_CHANGED",
        locked: true,
        policy,
        hideYouTubeChrome: newState.hideYouTubeChrome,
      });

      return { ok: true, policy };
    }

    if (message.type === "UNLOCK_WITH_PIN") {
      const { pin } = message;
      const state = await getLockState();
      if (!state || !state.locked) {
        return { ok: true };
      }
      if (!Policy.validatePin(pin)) {
        return { ok: false, error: "Geçersiz PIN biçimi." };
      }

      const candidateHash = await Policy.hashPin(pin);
      if (candidateHash !== state.pinHash) {
        return { ok: false, error: "Yanlış PIN. Tekrar deneyin." };
      }

      const previousTabId = state.tabId;
      await setLockState(null);
      await notifyTab(previousTabId, {
        type: "LOCK_STATUS_CHANGED",
        locked: false,
      });

      return { ok: true };
    }

    return { ok: false, error: "Bilinmeyen istek." };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
}

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (typeof globalThis.browser !== "undefined") {
    return handleMessage(message, sender);
  }
  handleMessage(message, sender).then(sendResponse);
  return true;
});
