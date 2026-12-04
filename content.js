(() => {
  if (window.__FLOATSHIELD_V310_LOADED__) return;
  window.__FLOATSHIELD_V310_LOADED__ = true;

  const HOST_ID = "floatshield-floating-host-v310";
  const STYLE_ID = "floatshield-cosmetic-style-v310";

  const KNOWN_TRACKER_PATTERNS = [
    "doubleclick.net",
    "google-analytics.com",
    "googletagmanager.com",
    "googletagservices.com",
    "scorecardresearch.com",
    "quantserve.com",
    "criteo.com",
    "criteo.net",
    "pubmatic.com",
    "rubiconproject.com",
    "openx.net",
    "casalemedia.com",
    "moatads.com",
    "adnxs.com",
    "demdex.net",
    "krxd.net",
    "bluekai.com",
    "hotjar.com",
    "mixpanel.com",
    "segment.io",
    "segment.com",
    "branch.io",
    "appsflyer.com",
    "adjust.com",
    "bugsnag.com",
    "sentry.io"
  ];

  const KNOWN_AD_PATTERNS = [
    "googlesyndication.com",
    "googleadservices.com",
    "adservice.google.com",
    "pagead2.googlesyndication.com",
    "taboola.com",
    "outbrain.com",
    "advertising.com"
  ];

  const AD_SELECTORS = [
    "[data-ad-slot]",
    "[data-ad-client]",
    "[data-google-query-id]",
    "ins.adsbygoogle",
    "iframe[src*='doubleclick.net']",
    "iframe[src*='googlesyndication.com']",
    "iframe[src*='adservice.google']",
    "iframe[src*='taboola.com']",
    "iframe[src*='outbrain.com']",
    "[class*='sponsored-label']",
    "[class*='sponsored_post']",
    "[data-testid='placementTracking']"
  ];

  const YOUTUBE_AD_SELECTORS = [
    "ytd-ad-slot-renderer",
    "ytd-banner-promo-renderer",
    "ytd-statement-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-display-ad-renderer",
    "ytd-promoted-sparkles-web-renderer",
    "ytd-action-companion-ad-renderer",
    ".ytp-ad-module .ytp-ad-overlay-slot",
    ".ytp-ad-text-overlay"
  ];

  const YOUTUBE_SKIP_BUTTON_SELECTORS = [
    "button.ytp-skip-ad-button",
    "button.ytp-ad-skip-button-modern",
    ".ytp-ad-skip-button",
    ".ytp-ad-skip-button-modern",
    ".ytp-ad-skip-button-container button",
    "[id^='skip-button'] button"
  ];

  const hiddenElements = new WeakSet();
  const reportedUrls = new Set();
  let pendingCosmeticHidden = 0;
  let flushCosmeticTimer = null;
  let scanScheduled = false;
  let lastSkipTimestamp = 0;
  let ytFastLoopId = null;

  let currentStats = {
    hostname: normalizeHost(window.location.hostname),
    websiteStatus: "PROTECTION ACTIVE",
    youtubeProtectionStatus: "ACTIVE",
    isYoutube: false,
    currentSiteAdsBlocked: 0,
    currentSiteTrackersBlocked: 0,
    currentSiteCosmeticHidden: 0,
    currentSiteYoutubeSkipped: 0,
    totalAdsBlocked: 0,
    totalTrackersBlocked: 0,
    totalCosmeticHidden: 0,
    totalYoutubeSkipped: 0,
    windowState: {
      minimized: false,
      position: null
    }
  };

  let uiRefs = {
    host: null,
    root: null,
    hostnameEl: null,
    siteAdsEl: null,
    siteTrackersEl: null,
    totalAdsEl: null,
    totalTrackersEl: null,
    ytStatusEl: null,
    minimizeBtn: null,
    bodyEl: null,
    headerEl: null
  };

  function normalizeHost(rawHost) {
    return (rawHost || "").toLowerCase().replace(/^www\./, "");
  }

  function isYoutubePage() {
    const h = normalizeHost(window.location.hostname);
    return h === "youtube.com" || h.endsWith(".youtube.com") || h === "youtu.be";
  }

  function formatCount(num) {
    const safe = Math.max(0, Number(num) || 0);
    return safe.toLocaleString("en-US");
  }

  function classifyResourceUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return null;
    const lower = rawUrl.toLowerCase();
    for (const tracker of KNOWN_TRACKER_PATTERNS) {
      if (lower.includes(tracker)) return "tracker";
    }
    for (const ad of KNOWN_AD_PATTERNS) {
      if (lower.includes(ad)) return "ad";
    }
    return null;
  }

  function reportBlockedResourceIfMatched(rawUrl) {
    if (!rawUrl || reportedUrls.has(rawUrl)) return;
    const category = classifyResourceUrl(rawUrl);
    if (!category) return;
    reportedUrls.add(rawUrl);
    if (reportedUrls.size > 3000) {
      reportedUrls.clear();
      reportedUrls.add(rawUrl);
    }
    safeSendMessage({
      type: "FLOATSHIELD_BLOCKED_RESOURCE",
      hostname: normalizeHost(window.location.hostname),
      url: rawUrl,
      category
    });
  }

  function isSafeToHideElement(el) {
    if (!el || !(el instanceof HTMLElement)) return false;
    if (el.closest(`#${HOST_ID}`)) return false;
    if (hiddenElements.has(el)) return false;

    const tag = el.tagName;
    if (
      tag === "HTML" ||
      tag === "BODY" ||
      tag === "MAIN" ||
      tag === "HEADER" ||
      tag === "FOOTER" ||
      tag === "NAV" ||
      tag === "VIDEO" ||
      tag === "AUDIO"
    ) {
      return false;
    }

    if (
      el.id === "movie_player" ||
      el.id === "player" ||
      el.id === "primary" ||
      el.id === "page-manager" ||
      el.querySelector("video")
    ) {
      return false;
    }

    return true;
  }

  function injectCosmeticStylesheet() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    const rules = [
      "ins.adsbygoogle { display: none !important; visibility: hidden !important; }",
      "[data-ad-slot] { display: none !important; }",
      "[data-google-query-id] { display: none !important; }",
      "iframe[src*='doubleclick.net'], iframe[src*='googlesyndication.com'], iframe[src*='taboola.com'], iframe[src*='outbrain.com'] { display: none !important; }"
    ];
    if (isYoutubePage()) {
      rules.push(
        "ytd-ad-slot-renderer, ytd-banner-promo-renderer, ytd-in-feed-ad-layout-renderer, ytd-display-ad-renderer, ytd-promoted-sparkles-web-renderer, .ytp-ad-overlay-slot { display: none !important; }"
      );
    }
    style.textContent = rules.join("\n");
    (document.head || document.documentElement).appendChild(style);
  }

  function queueCosmeticCount(count) {
    if (count <= 0) return;
    pendingCosmeticHidden += count;
    if (flushCosmeticTimer !== null) return;
    flushCosmeticTimer = setTimeout(() => {
      flushCosmeticTimer = null;
      const batch = pendingCosmeticHidden;
      pendingCosmeticHidden = 0;
      if (batch > 0) {
        safeSendMessage({
          type: "FLOATSHIELD_COSMETIC_HIDDEN",
          hostname: normalizeHost(window.location.hostname),
          count: batch
        });
      }
    }, 350);
  }

  function hideElementSafely(el) {
    if (!isSafeToHideElement(el)) return false;
    const src = el.getAttribute("src") || el.getAttribute("data-src") || "";
    if (src) {
      reportBlockedResourceIfMatched(src);
    }
    hiddenElements.add(el);
    el.style.setProperty("display", "none", "important");
    el.style.setProperty("visibility", "hidden", "important");
    el.setAttribute("data-floatshield-hidden", "1");
    return true;
  }

  function triggerYoutubeFastSkipAndSeek() {
    if (!isYoutubePage()) return;

    const player = document.getElementById("movie_player");
    const isAdShowing =
      Boolean(player && player.classList && player.classList.contains("ad-showing")) ||
      Boolean(document.querySelector(".ytp-ad-player-overlay, .ytp-ad-player-overlay-instream-info, .ytp-ad-skip-button-slot"));

    if (isAdShowing) {
      const video = document.querySelector("#movie_player video, video");
      if (video && Number.isFinite(video.duration) && video.duration > video.currentTime + 0.25) {
        try {
          video.muted = true;
          video.playbackRate = 16;
          video.currentTime = Math.max(video.currentTime, video.duration - 0.15);
        } catch (_err) {
          // Ignore seek errors on protected streams
        }
      }
    }

    for (const btnSelector of YOUTUBE_SKIP_BUTTON_SELECTORS) {
      let buttons = [];
      try {
        buttons = document.querySelectorAll(btnSelector);
      } catch (_err) {
        continue;
      }

      for (const btn of buttons) {
        if (!(btn instanceof HTMLElement)) continue;
        const style = window.getComputedStyle(btn);
        const isVisible =
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          !btn.hasAttribute("disabled") &&
          btn.getAttribute("aria-disabled") !== "true";

        if (isVisible) {
          const now = Date.now();
          try {
            btn.focus();
            btn.click();
          } catch (_err) {
            // Ignore click error
          }
          if (now - lastSkipTimestamp > 700) {
            lastSkipTimestamp = now;
            safeSendMessage({
              type: "FLOATSHIELD_YOUTUBE_AD_SKIPPED",
              hostname: normalizeHost(window.location.hostname),
              count: 1
            });
          }
          return;
        }
      }
    }
  }

  function scanAndBlockAds() {
    let newlyHidden = 0;

    for (const selector of AD_SELECTORS) {
      let matches = [];
      try {
        matches = document.querySelectorAll(selector);
      } catch (_err) {
        continue;
      }
      for (const el of matches) {
        if (hideElementSafely(el)) {
          newlyHidden += 1;
        }
      }
    }

    if (isYoutubePage()) {
      for (const ytSelector of YOUTUBE_AD_SELECTORS) {
        let ytMatches = [];
        try {
          ytMatches = document.querySelectorAll(ytSelector);
        } catch (_err) {
          continue;
        }
        for (const el of ytMatches) {
          if (hideElementSafely(el)) {
            newlyHidden += 1;
          }
        }
      }
      triggerYoutubeFastSkipAndSeek();
    }

    if (newlyHidden > 0) {
      queueCosmeticCount(newlyHidden);
    }
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;
      scanAndBlockAds();
    });
  }

  function startYoutubeHighSpeedWatcher() {
    if (!isYoutubePage() || ytFastLoopId !== null) return;
    ytFastLoopId = window.setInterval(() => {
      if (document.hidden) return;
      triggerYoutubeFastSkipAndSeek();
    }, 150);
  }

  function renderFloatingWindow() {
    if (!uiRefs.host) return;
    const activeHost = normalizeHost(window.location.hostname) || currentStats.hostname || "unknown";
    const ytActive = isYoutubePage();

    if (uiRefs.hostnameEl) uiRefs.hostnameEl.textContent = activeHost;
    if (uiRefs.siteAdsEl) uiRefs.siteAdsEl.textContent = formatCount(currentStats.currentSiteAdsBlocked);
    if (uiRefs.siteTrackersEl) {
      uiRefs.siteTrackersEl.textContent = formatCount(currentStats.currentSiteTrackersBlocked);
    }
    if (uiRefs.totalAdsEl) uiRefs.totalAdsEl.textContent = formatCount(currentStats.totalAdsBlocked);
    if (uiRefs.totalTrackersEl) {
      uiRefs.totalTrackersEl.textContent = formatCount(currentStats.totalTrackersBlocked);
    }
    if (uiRefs.ytStatusEl) {
      uiRefs.ytStatusEl.textContent = ytActive ? "ACTIVE (FAST SKIP)" : "ACTIVE";
    }

    const isMin = Boolean(currentStats.windowState && currentStats.windowState.minimized);
    if (uiRefs.bodyEl) {
      uiRefs.bodyEl.style.display = isMin ? "none" : "flex";
    }
    if (uiRefs.minimizeBtn) {
      uiRefs.minimizeBtn.textContent = isMin ? "+" : "−";
      uiRefs.minimizeBtn.setAttribute(
        "aria-label",
        isMin ? "Expand FloatShield window" : "Minimize FloatShield window"
      );
    }
  }

  function clampPosition(left, top, boxWidth, boxHeight) {
    const margin = 12;
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    const maxLeft = Math.max(margin, vw - boxWidth - margin);
    const maxTop = Math.max(margin, vh - boxHeight - margin);
    return {
      left: Math.min(Math.max(margin, left), maxLeft),
      top: Math.min(Math.max(margin, top), maxTop)
    };
  }

  function applySavedPosition() {
    if (!uiRefs.host) return;
    const pos = currentStats.windowState && currentStats.windowState.position;
    if (pos && typeof pos.left === "number" && typeof pos.top === "number") {
      const rect = uiRefs.host.getBoundingClientRect();
      const clamped = clampPosition(pos.left, pos.top, rect.width || 272, rect.height || 240);
      uiRefs.host.style.left = `${clamped.left}px`;
      uiRefs.host.style.top = `${clamped.top}px`;
      uiRefs.host.style.right = "auto";
      uiRefs.host.style.bottom = "auto";
    }
  }

  function attachDragging() {
    if (!uiRefs.headerEl || !uiRefs.host) return;
    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    uiRefs.headerEl.addEventListener("pointerdown", (e) => {
      if (e.target === uiRefs.minimizeBtn) return;
      dragging = true;
      const rect = uiRefs.host.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      uiRefs.headerEl.setPointerCapture(e.pointerId);
      e.preventDefault();
    });

    uiRefs.headerEl.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const rect = uiRefs.host.getBoundingClientRect();
      const clamped = clampPosition(e.clientX - offsetX, e.clientY - offsetY, rect.width, rect.height);
      uiRefs.host.style.left = `${clamped.left}px`;
      uiRefs.host.style.top = `${clamped.top}px`;
      uiRefs.host.style.right = "auto";
      uiRefs.host.style.bottom = "auto";
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      if (uiRefs.headerEl.hasPointerCapture(e.pointerId)) {
        uiRefs.headerEl.releasePointerCapture(e.pointerId);
      }
      const rect = uiRefs.host.getBoundingClientRect();
      currentStats.windowState = {
        ...currentStats.windowState,
        position: { left: Math.round(rect.left), top: Math.round(rect.top) }
      };
      safeSendMessage({
        type: "FLOATSHIELD_WINDOW_STATE",
        minimized: Boolean(currentStats.windowState.minimized),
        position: currentStats.windowState.position
      });
    };

    uiRefs.headerEl.addEventListener("pointerup", endDrag);
    uiRefs.headerEl.addEventListener("pointercancel", endDrag);
  }

  function createFloatingWindow() {
    if (document.getElementById(HOST_ID)) return;

    const host = document.createElement("aside");
    host.id = HOST_ID;
    host.className = "fs-floating-host";
    host.setAttribute("aria-label", "FloatShield V3.1.0 Counter");

    const shadow = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      :host {
        all: initial;
        position: fixed;
        top: 16px;
        right: 16px;
        z-index: 2147483646;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: #f1f5f9;
      }
      .fs-card {
        width: 272px;
        max-width: calc(100vw - 24px);
        background: rgba(15, 23, 42, 0.95);
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 10px;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
        backdrop-filter: blur(8px);
        overflow: hidden;
        user-select: none;
      }
      .fs-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 9px 12px;
        background: rgba(30, 41, 59, 0.95);
        border-bottom: 1px solid rgba(148, 163, 184, 0.18);
        cursor: grab;
        touch-action: none;
      }
      .fs-header:active {
        cursor: grabbing;
      }
      .fs-title {
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.4px;
        color: #38bdf8;
      }
      .fs-min-btn {
        background: rgba(51, 65, 85, 0.9);
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.3);
        border-radius: 5px;
        width: 22px;
        height: 22px;
        font-size: 14px;
        line-height: 1;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .fs-min-btn:hover {
        background: rgba(71, 85, 105, 1);
      }
      .fs-body {
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 7px;
        font-size: 11.5px;
      }
      .fs-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
      }
      .fs-label {
        color: #94a3b8;
        font-weight: 500;
      }
      .fs-value {
        color: #f8fafc;
        font-weight: 600;
        text-align: right;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 145px;
      }
      .fs-badge-active {
        color: #4ade80;
        font-weight: 700;
        font-size: 10.5px;
      }
      .fs-divider {
        height: 1px;
        background: rgba(148, 163, 184, 0.16);
        margin: 2px 0;
      }
    `;

    const card = document.createElement("div");
    card.className = "fs-card";

    const header = document.createElement("div");
    header.className = "fs-header";

    const title = document.createElement("span");
    title.className = "fs-title";
    title.textContent = "FLOATSHIELD V3.1.0";

    const minBtn = document.createElement("button");
    minBtn.type = "button";
    minBtn.className = "fs-min-btn";
    minBtn.textContent = "−";

    header.appendChild(title);
    header.appendChild(minBtn);

    const body = document.createElement("div");
    body.className = "fs-body";

    function addRow(labelText, valueText, extraClass = "") {
      const row = document.createElement("div");
      row.className = "fs-row";
      const label = document.createElement("span");
      label.className = "fs-label";
      label.textContent = labelText;
      const val = document.createElement("span");
      val.className = `fs-value ${extraClass}`.trim();
      val.textContent = valueText;
      row.appendChild(label);
      row.appendChild(val);
      body.appendChild(row);
      return val;
    }

    const hostnameEl = addRow("Current Website:", normalizeHost(window.location.hostname) || "unknown");
    addRow("Website Status:", "PROTECTION ACTIVE", "fs-badge-active");

    const div1 = document.createElement("div");
    div1.className = "fs-divider";
    body.appendChild(div1);

    const siteAdsEl = addRow("Current Website Ads Blocked:", "0");
    const siteTrackersEl = addRow("Current Website Trackers Blocked:", "0");

    const div2 = document.createElement("div");
    div2.className = "fs-divider";
    body.appendChild(div2);

    const totalAdsEl = addRow("Total Ads Blocked:", "0");
    const totalTrackersEl = addRow("Total Trackers Blocked:", "0");

    const div3 = document.createElement("div");
    div3.className = "fs-divider";
    body.appendChild(div3);

    const ytStatusEl = addRow("YouTube Protection Status:", "ACTIVE", "fs-badge-active");

    card.appendChild(header);
    card.appendChild(body);
    shadow.appendChild(style);
    shadow.appendChild(card);

    (document.body || document.documentElement).appendChild(host);

    uiRefs = {
      host,
      root: shadow,
      hostnameEl,
      siteAdsEl,
      siteTrackersEl,
      totalAdsEl,
      totalTrackersEl,
      ytStatusEl,
      minimizeBtn: minBtn,
      bodyEl: body,
      headerEl: header
    };

    minBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const nextMinimized = !(currentStats.windowState && currentStats.windowState.minimized);
      currentStats.windowState = {
        ...currentStats.windowState,
        minimized: nextMinimized
      };
      renderFloatingWindow();
      safeSendMessage({
        type: "FLOATSHIELD_WINDOW_STATE",
        minimized: nextMinimized,
        position: currentStats.windowState.position
      });
    });

    attachDragging();
    applySavedPosition();
    renderFloatingWindow();
  }

  function safeSendMessage(message, callback) {
    try {
      if (!chrome || !chrome.runtime || !chrome.runtime.id) return;
      chrome.runtime.sendMessage(message, (response) => {
        void chrome.runtime.lastError;
        if (typeof callback === "function") {
          callback(response);
        }
      });
    } catch (_err) {
      // Extension context may be invalidated during reload/update
    }
  }

  function refreshStatsFromBackground() {
    safeSendMessage(
      {
        type: "FLOATSHIELD_GET_STATS",
        hostname: normalizeHost(window.location.hostname)
      },
      (resp) => {
        if (resp && resp.ok && resp.payload) {
          currentStats = {
            ...currentStats,
            ...resp.payload,
            windowState: {
              ...currentStats.windowState,
              ...(resp.payload.windowState || {})
            }
          };
          applySavedPosition();
          renderFloatingWindow();
        }
      }
    );
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || typeof msg.type !== "string") return;
    if (msg.type === "FLOATSHIELD_STATS_UPDATE" && msg.payload) {
      currentStats = {
        ...currentStats,
        ...msg.payload,
        windowState: {
          ...currentStats.windowState,
          ...(msg.payload.windowState || {})
        }
      };
      renderFloatingWindow();
    }
  });

  window.addEventListener("resize", () => {
    if (!uiRefs.host) return;
    const rect = uiRefs.host.getBoundingClientRect();
    const clamped = clampPosition(rect.left, rect.top, rect.width, rect.height);
    uiRefs.host.style.left = `${clamped.left}px`;
    uiRefs.host.style.top = `${clamped.top}px`;
    uiRefs.host.style.right = "auto";
    uiRefs.host.style.bottom = "auto";
  });

  function init() {
    injectCosmeticStylesheet();
    createFloatingWindow();
    scanAndBlockAds();
    refreshStatsFromBackground();
    startYoutubeHighSpeedWatcher();

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.addedNodes && mutation.addedNodes.length > 0) {
          for (const node of mutation.addedNodes) {
            if (node instanceof HTMLElement && node.id !== HOST_ID) {
              scheduleScan();
              break;
            }
          }
        }
      }
    });

    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
