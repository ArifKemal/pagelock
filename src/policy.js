(function (root) {
  "use strict";

  const YT_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
  const PIN_RE = /^\d{4,8}$/;

  function normalizeHost(host) {
    return (host || "").toLowerCase().replace(/^www\./, "");
  }

  function normalizePath(pathname) {
    if (!pathname || pathname === "/") return "/";
    return pathname.replace(/\/+$/, "") || "/";
  }

  function normalizedOrigin(urlObj) {
    const portPart = urlObj.port ? ":" + urlObj.port : "";
    return urlObj.protocol + "//" + normalizeHost(urlObj.hostname) + portPart;
  }

  function extractYouTubeVideoId(urlObj) {
    const host = normalizeHost(urlObj.hostname);
    let candidate = null;

    if (host === "youtu.be") {
      candidate = urlObj.pathname.split("/").filter(Boolean)[0] || null;
    } else if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      if (urlObj.pathname === "/watch") {
        candidate = urlObj.searchParams.get("v");
      } else {
        const parts = urlObj.pathname.split("/").filter(Boolean);
        if (
          parts.length >= 2 &&
          (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live")
        ) {
          candidate = parts[1];
        }
      }
    }

    return candidate && YT_ID_RE.test(candidate) ? candidate : null;
  }

  function parsePolicy(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return null;
    let urlObj;
    try {
      urlObj = new URL(rawUrl.trim());
    } catch {
      return null;
    }

    if (urlObj.protocol !== "http:" && urlObj.protocol !== "https:") {
      return null;
    }

    const videoId = extractYouTubeVideoId(urlObj);
    if (videoId) {
      const isShorts = urlObj.pathname.startsWith("/shorts/");
      const canonicalUrl = isShorts
        ? "https://www.youtube.com/shorts/" + videoId
        : "https://www.youtube.com/watch?v=" + videoId;
      return {
        kind: "youtube",
        videoId,
        canonicalUrl,
        label: "YouTube Video (" + videoId + ")",
      };
    }

    const origin = normalizedOrigin(urlObj);
    const path = normalizePath(urlObj.pathname);
    return {
      kind: "single_page",
      origin,
      path,
      canonicalUrl: urlObj.href,
      label: normalizeHost(urlObj.hostname) + (path === "/" ? "" : path),
    };
  }

  function isUrlAllowed(policy, targetUrl) {
    if (!policy || !targetUrl) return false;
    if (targetUrl === "about:blank") return true;

    let urlObj;
    try {
      urlObj = new URL(targetUrl);
    } catch {
      return false;
    }

    if (urlObj.protocol !== "http:" && urlObj.protocol !== "https:") {
      return false;
    }

    if (policy.kind === "youtube") {
      return extractYouTubeVideoId(urlObj) === policy.videoId;
    }

    return (
      normalizedOrigin(urlObj) === policy.origin &&
      normalizePath(urlObj.pathname) === policy.path
    );
  }

  function validatePin(pin) {
    return typeof pin === "string" && PIN_RE.test(pin);
  }

  async function hashPin(pin) {
    const data = new TextEncoder().encode("pagelock-v1:" + pin);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  const PageLockPolicy = {
    parsePolicy,
    isUrlAllowed,
    extractYouTubeVideoId,
    validatePin,
    hashPin,
  };

  root.PageLockPolicy = PageLockPolicy;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = PageLockPolicy;
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
