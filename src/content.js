"use strict";

(function () {
  if (window.__PAGELOCK_CONTENT_LOADED__) return;
  window.__PAGELOCK_CONTENT_LOADED__ = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const Policy = globalThis.PageLockPolicy;

  let activeState = {
    locked: false,
    policy: null,
    hideYouTubeChrome: true,
  };

  let guardInterval = null;
  let overlayHost = null;
  let modalOpen = false;
  let modalPinInput = null;
  let modalCloseFn = null;
  let modalSubmitFn = null;

  const YT_STYLE_ID = "pagelock-yt-hide-style";

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === "text") node.textContent = v;
        else if (k === "class") node.className = v;
        else node.setAttribute(k, v);
      }
    }
    if (children) {
      for (const child of children) {
        if (child) node.appendChild(child);
      }
    }
    return node;
  }

  function createLockSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.2");

    const rect = document.createElementNS(ns, "rect");
    rect.setAttribute("x", "5");
    rect.setAttribute("y", "11");
    rect.setAttribute("width", "14");
    rect.setAttribute("height", "10");
    rect.setAttribute("rx", "2.5");

    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M8 11V7a4 4 0 0 1 8 0v4");

    svg.appendChild(rect);
    svg.appendChild(path);
    return svg;
  }

  function enforceCurrentUrl() {
    if (!activeState.locked || !activeState.policy) return;
    if (!Policy.isUrlAllowed(activeState.policy, window.location.href)) {
      window.location.replace(activeState.policy.canonicalUrl);
    }
  }

  function applyYouTubeCss() {
    if (!activeState.locked || !activeState.policy || activeState.policy.kind !== "youtube") {
      removeYouTubeCss();
      return;
    }
    if (!activeState.hideYouTubeChrome) {
      removeYouTubeCss();
      return;
    }
    if (document.getElementById(YT_STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = YT_STYLE_ID;
    style.textContent = `
      #masthead-container,
      ytd-masthead,
      #guide,
      ytd-mini-guide-renderer,
      #secondary,
      #related,
      ytd-watch-next-secondary-results-renderer,
      .ytp-endscreen-content,
      .ytp-ce-element,
      .ytp-next-button,
      .ytp-autonav-toggle-button-container,
      .ytp-miniplayer-button,
      #comments,
      ytd-comments {
        display: none !important;
        pointer-events: none !important;
      }
      ytd-app {
        --ytd-masthead-height: 0px !important;
      }
      #page-manager.ytd-app {
        margin-top: 0 !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function removeYouTubeCss() {
    const existing = document.getElementById(YT_STYLE_ID);
    if (existing) existing.remove();
  }

  function ensureOverlay() {
    if (!activeState.locked) {
      removeOverlay();
      return;
    }
    if (overlayHost && document.documentElement.contains(overlayHost)) return;
    if (!document.documentElement) return;

    overlayHost = document.createElement("div");
    overlayHost.id = "pagelock-overlay-host";
    overlayHost.style.position = "fixed";
    overlayHost.style.top = "0";
    overlayHost.style.right = "0";
    overlayHost.style.zIndex = "2147483647";

    const shadow = overlayHost.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; }
      .fab {
        position: fixed;
        top: 12px;
        right: 12px;
        width: 34px;
        height: 34px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(20, 20, 21, 0.82);
        color: #f4f4f5;
        display: grid;
        place-items: center;
        cursor: pointer;
        opacity: 0.35;
        transition: opacity 0.16s ease, background 0.16s ease;
        z-index: 2147483647;
      }
      .fab:hover {
        opacity: 1;
        background: #141415;
      }
      .backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.72);
        display: none;
        place-items: center;
        z-index: 2147483647;
      }
      .backdrop.open { display: grid; }
      .card {
        width: 296px;
        padding: 18px;
        border-radius: 12px;
        background: #141415;
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: #f4f4f5;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .card h3 { margin: 0; font-size: 14px; font-weight: 600; text-align: center; letter-spacing: -0.01em; }
      .card p { margin: 0; font-size: 12px; color: #71717a; text-align: center; }
      .pin-input {
        width: 100%;
        height: 40px;
        padding: 0 12px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: #1c1c1f;
        color: #f4f4f5;
        font-size: 16px;
        letter-spacing: 0.24em;
        text-align: center;
        outline: none;
      }
      .pin-input:focus {
        border-color: rgba(255, 255, 255, 0.36);
      }
      .numpad {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
      }
      .num-btn {
        height: 38px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.08);
        background: #1c1c1f;
        color: #f4f4f5;
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
      }
      .num-btn:hover { background: #26262a; }
      .num-btn.alt { font-size: 11.5px; color: #a1a1aa; }
      .err {
        min-height: 15px;
        font-size: 12px;
        color: #f87171;
        text-align: center;
      }
      .row { display: flex; gap: 8px; }
      .btn {
        flex: 1;
        height: 36px;
        border-radius: 8px;
        border: none;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .btn-cancel { background: #1c1c1f; color: #a1a1aa; border: 1px solid rgba(255, 255, 255, 0.08); }
      .btn-cancel:hover { background: #26262a; color: #f4f4f5; }
      .btn-unlock { background: #f4f4f5; color: #09090b; }
      .btn-unlock:hover { background: #ffffff; }
    `;

    const fab = el("button", { type: "button", class: "fab", title: "PageLock — Kilidi Aç" }, [
      createLockSvg(),
    ]);

    const pinInput = el("input", {
      type: "password",
      class: "pin-input",
      inputmode: "numeric",
      maxlength: "8",
      placeholder: "PIN girin",
      autocomplete: "off",
    });

    const errEl = el("div", { class: "err" });
    const cancelBtn = el("button", { type: "button", class: "btn btn-cancel", text: "Vazgeç" });
    const unlockBtn = el("button", { type: "submit", class: "btn btn-unlock", text: "Kilidi Aç" });

    const numpad = el("div", { class: "numpad" });
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Temizle", "0", "Sil"];
    for (const k of keys) {
      const isAlt = k === "Temizle" || k === "Sil";
      const btn = el("button", {
        type: "button",
        class: isAlt ? "num-btn alt" : "num-btn",
        text: k,
      });
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        errEl.textContent = "";
        if (k === "Temizle") {
          pinInput.value = "";
        } else if (k === "Sil") {
          pinInput.value = pinInput.value.slice(0, -1);
        } else if (pinInput.value.length < 8) {
          pinInput.value += k;
        }
        pinInput.focus();
      });
      numpad.appendChild(btn);
    }

    const form = el("form", { class: "card" }, [
      el("h3", { text: "PageLock Kilidini Aç" }),
      el("p", { text: "Kilidi açmak için PIN kodunuzu girin." }),
      pinInput,
      errEl,
      numpad,
      el("div", { class: "row" }, [cancelBtn, unlockBtn]),
    ]);

    const backdrop = el("div", { class: "backdrop" }, [form]);

    function openModal() {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      modalOpen = true;
      errEl.textContent = "";
      pinInput.value = "";
      backdrop.classList.add("open");
      setTimeout(() => pinInput.focus(), 30);
    }

    function closeModal() {
      modalOpen = false;
      backdrop.classList.remove("open");
      pinInput.value = "";
      errEl.textContent = "";
    }

    async function submitUnlock() {
      const pin = pinInput.value.trim();
      if (!Policy.validatePin(pin)) {
        errEl.textContent = "4–8 haneli rakamsal PIN girin.";
        pinInput.focus();
        return;
      }
      const res = await api.runtime.sendMessage({ type: "UNLOCK_WITH_PIN", pin });
      if (res && res.ok) {
        closeModal();
        deactivateLock();
      } else {
        errEl.textContent = (res && res.error) || "Yanlış PIN.";
        pinInput.value = "";
        pinInput.focus();
      }
    }

    modalPinInput = pinInput;
    modalCloseFn = closeModal;
    modalSubmitFn = submitUnlock;

    fab.addEventListener("click", (e) => {
      e.stopPropagation();
      openModal();
    });

    cancelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeModal();
    });

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });

    pinInput.addEventListener("input", () => {
      errEl.textContent = "";
      pinInput.value = pinInput.value.replace(/\D/g, "").slice(0, 8);
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await submitUnlock();
    });

    shadow.appendChild(style);
    shadow.appendChild(fab);
    shadow.appendChild(backdrop);

    document.documentElement.appendChild(overlayHost);
  }

  function removeOverlay() {
    modalOpen = false;
    modalPinInput = null;
    modalCloseFn = null;
    modalSubmitFn = null;
    if (overlayHost) {
      overlayHost.remove();
      overlayHost = null;
    }
  }

  function activateLock(policy, hideYouTubeChrome) {
    activeState = {
      locked: true,
      policy,
      hideYouTubeChrome: Boolean(hideYouTubeChrome),
    };

    enforceCurrentUrl();
    applyYouTubeCss();
    ensureOverlay();

    if (!guardInterval) {
      guardInterval = setInterval(() => {
        if (!activeState.locked) return;
        enforceCurrentUrl();
        applyYouTubeCss();
        ensureOverlay();
        if (activeState.policy && activeState.policy.kind === "youtube") {
          const autoNav = document.querySelector(
            '.ytp-autonav-toggle-button[aria-checked="true"]'
          );
          if (autoNav) autoNav.click();
        }
      }, 700);
    }
  }

  function deactivateLock() {
    activeState = { locked: false, policy: null, hideYouTubeChrome: true };
    if (guardInterval) {
      clearInterval(guardInterval);
      guardInterval = null;
    }
    removeYouTubeCss();
    removeOverlay();
  }

  // Intercept keyboard BEFORE YouTube's global shortcuts when unlock modal is open
  for (const evtName of ["keydown", "keypress", "keyup"]) {
    window.addEventListener(
      evtName,
      (e) => {
        if (!modalOpen) return;
        e.stopImmediatePropagation();
        if (evtName === "keydown") {
          if (e.key === "Escape") {
            e.preventDefault();
            if (modalCloseFn) modalCloseFn();
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (modalSubmitFn) modalSubmitFn();
          } else if (modalPinInput && document.activeElement !== overlayHost) {
            if (e.key >= "0" && e.key <= "9") {
              e.preventDefault();
              if (modalPinInput.value.length < 8) modalPinInput.value += e.key;
              modalPinInput.focus();
            } else if (e.key === "Backspace") {
              e.preventDefault();
              modalPinInput.value = modalPinInput.value.slice(0, -1);
              modalPinInput.focus();
            }
          }
        }
      },
      true
    );
  }

  window.addEventListener(
    "contextmenu",
    (e) => {
      if (!activeState.locked) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true
  );

  document.addEventListener(
    "click",
    (e) => {
      if (!activeState.locked || !activeState.policy) return;
      if (overlayHost && (e.target === overlayHost || overlayHost.contains(e.target))) {
        return;
      }
      const target = e.target;
      if (!target || typeof target.closest !== "function") return;
      const anchor = target.closest("a[href]");
      if (anchor) {
        const href = anchor.getAttribute("href");
        if (href && !href.startsWith("#") && !Policy.isUrlAllowed(activeState.policy, anchor.href)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }
    },
    true
  );

  document.addEventListener(
    "auxclick",
    (e) => {
      if (!activeState.locked) return;
      if (e.button === 1) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );

  window.addEventListener(
    "yt-navigate-start",
    (e) => {
      if (!activeState.locked || !activeState.policy) return;
      const nextUrl =
        e && e.detail && e.detail.url ? new URL(e.detail.url, location.href).href : location.href;
      if (!Policy.isUrlAllowed(activeState.policy, nextUrl)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setTimeout(enforceCurrentUrl, 0);
      }
    },
    true
  );

  window.addEventListener("yt-navigate-finish", enforceCurrentUrl, true);
  window.addEventListener("popstate", enforceCurrentUrl, true);

  api.runtime.onMessage.addListener((message) => {
    if (message && message.type === "LOCK_STATUS_CHANGED") {
      if (message.locked && message.policy) {
        activateLock(message.policy, message.hideYouTubeChrome);
      } else {
        deactivateLock();
      }
    }
  });

  (async () => {
    try {
      const res = await api.runtime.sendMessage({ type: "GET_STATE" });
      if (res && res.ok && res.locked && res.isThisTabLocked && res.policy) {
        activateLock(res.policy, res.hideYouTubeChrome);
      }
    } catch {
      // Background not ready yet
    }
  })();
})();
