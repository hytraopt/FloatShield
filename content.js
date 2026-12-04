(() => {
  if (window.__FLOATSHIELD_V310_LOADED__) return;
  window.__FLOATSHIELD_V310_LOADED__ = true;

  const HOST_ID = "floatshield-floating-host-v310";
  const STYLE_ID = "floatshield-cosmetic-style-v310";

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
    ".ytp-ad-skip-button-container button"
  ];

  const hiddenElements = new WeakSet();
  const countedAdVideos = new WeakSet();
  let pendingCosmeticHidden = 0;
  let flushCosmeticTimer = null;
  let scanScheduled = false;
  let lastSkipTimestamp = 0;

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
        safeSendMessage(
          {
            type: "FLOATSHIELD_COSMETIC_HIDDEN",
            hostname: normalizeHost(window.location.hostname),
            count: batch
          },
          applyPayloadUpdate
        );
      }
    }, 250);
  }

  function hideElementSafely(el) {
    if (!isSafeToHideElement(el)) return false;
    hiddenElements.add(el);
    el.style.setProperty("display", "none", "important");
    el.style.setProperty("visibility", "hidden", "important");
    el.setAttribute("data-floatshield-hidden", "1");
    return true;
  }

  function handleYoutubePlayerAds() {
    if (!isYoutubePage()) return;

    const player = document.querySelector("#movie_player, .html5-video-player");
    const video = document.querySelector("video.html5-main-video, video");
    const isAdShowing =
      Boolean(player && player.classList && player.classList.contains("ad-showing")) ||
      Boolean(document.querySelector(".ytp-ad-player-overlay, .ytp-ad-skip-button-container"));

    const now = Date.now();

    if (isAdShowing) {
      for (const btnSelector of YOUTUBE_SKIP_BUTTON_SELECTORS) {
        const btn = document.querySelector(btnSelector);
        if (btn instanceof HTMLElement && btn.offsetParent !== null && now - lastSkipTimestamp > 900) {
          lastSkipTimestamp = now;
          btn.click();
          safeSendMessage(
            {
              type: "FLOATSHIELD_YOUTUBE_AD_SKIPPED",
              hostname: normalizeHost(window.location.hostname),
              count: 1
            },
            applyPayloadUpdate
          );
          return;
        }
      }

      if (video instanceof HTMLVideoElement) {
        video.muted = true;
        if (!countedAdVideos.has(video) && now - lastSkipTimestamp > 1500) {
          countedAdVideos.add(video);
          lastSkipTimestamp = now;
          safeSendMessage(
            {
              type: "FLOATSHIELD_YOUTUBE_AD_SKIPPED",
              hostname: normalizeHost(window.location.hostname),
              count: 1
            },
            applyPayloadUpdate
          );
        }
        if (Number.isFinite(video.duration) && video.duration > 0) {
          try {
            video.playbackRate = 16;
            video.currentTime = Math.max(video.currentTime, video.duration - 0.1);
          } catch (_err) {
            // Ignore seek restrictions on protected streams
          }
        }
      }
    } else if (video instanceof HTMLVideoElement && video.playbackRate > 2) {
      video.playbackRate = 1;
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
      handleYoutubePlayerAds();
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

  function applyPayloadUpdate(resp) {
    if (!resp || !resp.ok || !resp.payload) return;
    currentStats = {
      ...currentStats,
      ...resp.payload,
      windowState: {
        ...currentStats.windowState,
        ...(resp.payload.windowState || {})
      }
    };
    renderFloatingWindow();
  }

  function renderFloatingWindow() {
    if (!uiRefs.host) return;
    const activeHost = normalizeHost(window.location.hostname) || currentStats.hostname || "unknown";
    const ytActive = isYoutubePage();

    const displayedSiteAds =
      (Number(currentStats.currentSiteAdsBlocked) || 0) +
      (Number(currentStats.currentSiteCosmeticHidden) || 0) +
      (Number(currentStats.currentSiteYoutubeSkipped) || 0);

    const displayedTotalAds =
      (Number(currentStats.totalAdsBlocked) || 0) +
      (Number(currentStats.totalCosmeticHidden) || 0) +
      (Number(currentStats.totalYoutubeSkipped) || 0);

    if (uiRefs.hostnameEl) uiRefs.hostnameEl.textContent = activeHost;
    if (uiRefs.siteAdsEl) uiRefs.siteAdsEl.textContent = formatCount(displayedSiteAds);
    if (uiRefs.siteTrackersEl) {
      uiRefs.siteTrackersEl.textContent = formatCount(currentStats.currentSiteTrackersBlocked);
    }
    if (uiRefs.totalAdsEl) uiRefs.totalAdsEl.textContent = formatCount(displayedTotalAds);
    if (uiRefs.totalTrackersEl) {
      uiRefs.totalTrackersEl.textContent = formatCount(currentStats.totalTrackersBlocked);
    }
    if (uiRefs.ytStatusEl) {
      uiRefs.ytStatusEl.textContent = ytActive ? "ACTIVE (YT)" : "ACTIVE";
    }

    const isMin = Boolean(currentStats.windowState && currentStats.windowState.minimized);
    if (uiRefs.bodyEl) {
      uiRefs.bodyEl.style.display = isMin ? "none" : "flex";
    }
    if (uiRefs.minimizeBtn) {
      uiRefs.minimizeBtn.textContent = isMin ? "+" : "−";
      uiRefs.minimizeBtn.setAttribute("aria-label", isMin ? "Expand FloatShield window" : "Minimize FloatShield window");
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
      // Ignore if context is invalidated
    }
  }

  function refreshStatsFromBackground() {
    safeSendMessage(
      {
        type: "FLOATSHIELD_GET_STATS",
        hostname: normalizeHost(window.location.hostname)
      },
      applyPayloadUpdate
    );
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || typeof msg.type !== "string") return;
    if (msg.type === "FLOATSHIELD_STATS_UPDATE" && msg.payload) {
      applyPayloadUpdate({ ok: true, payload: msg.payload });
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
