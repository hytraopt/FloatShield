const STORAGE_KEYS = {
  GLOBAL_STATS: "floatshield_global_stats_v310",
  SITE_STATS: "floatshield_site_stats_v310",
  WINDOW_STATE: "floatshield_window_state_v310"
};

const DEFAULT_GLOBAL_STATS = {
  totalAdsBlocked: 0,
  totalTrackersBlocked: 0,
  totalCosmeticHidden: 0,
  totalYoutubeSkipped: 0
};

const TRACKER_DOMAINS = new Set([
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
]);

const PROTECTED_PLAYBACK_DOMAINS = [
  "youtube.com",
  "googlevideo.com",
  "youtubei.googleapis.com"
];

let stateCache = {
  loaded: false,
  globalStats: { ...DEFAULT_GLOBAL_STATS },
  siteStats: {},
  windowState: {
    minimized: false,
    position: null
  }
};

const seenNetworkRequestIds = new Map();
const seenResourceEvents = new Map();
const MAX_SEEN_REQUESTS = 4000;
const MAX_SEEN_RESOURCES = 4000;
let persistTimer = null;

function pruneSeenRequests() {
  if (seenNetworkRequestIds.size <= MAX_SEEN_REQUESTS) return;
  const excess = seenNetworkRequestIds.size - MAX_SEEN_REQUESTS;
  let removed = 0;
  for (const key of seenNetworkRequestIds.keys()) {
    seenNetworkRequestIds.delete(key);
    removed += 1;
    if (removed >= excess) break;
  }
}

function isDuplicateResourceEvent(key) {
  if (!key) return false;
  if (seenResourceEvents.has(key)) return true;
  seenResourceEvents.set(key, Date.now());
  if (seenResourceEvents.size > MAX_SEEN_RESOURCES) {
    const excess = seenResourceEvents.size - MAX_SEEN_RESOURCES;
    let removed = 0;
    for (const k of seenResourceEvents.keys()) {
      seenResourceEvents.delete(k);
      removed += 1;
      if (removed >= excess) break;
    }
  }
  return false;
}

function isProtectedPlaybackHost(hostname) {
  if (!hostname) return false;
  const clean = hostname.toLowerCase().replace(/^www\./, "");
  return PROTECTED_PLAYBACK_DOMAINS.some(
    (domain) => clean === domain || clean.endsWith(`.${domain}`)
  );
}

function normalizeHostname(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch (_err) {
    return "";
  }
}

function classifyUrl(urlStr) {
  const host = normalizeHostname(urlStr);
  if (!host) return "ad";
  if (TRACKER_DOMAINS.has(host)) return "tracker";
  for (const tracker of TRACKER_DOMAINS) {
    if (host.endsWith(`.${tracker}`)) return "tracker";
  }
  return "ad";
}

function getOrCreateSiteEntry(hostname) {
  if (!hostname) {
    return {
      adsBlocked: 0,
      trackersBlocked: 0,
      cosmeticHidden: 0,
      youtubeSkipped: 0
    };
  }
  if (!stateCache.siteStats[hostname]) {
    stateCache.siteStats[hostname] = {
      adsBlocked: 0,
      trackersBlocked: 0,
      cosmeticHidden: 0,
      youtubeSkipped: 0
    };
  }
  return stateCache.siteStats[hostname];
}

async function ensureStateLoaded() {
  if (stateCache.loaded) return;
  const stored = await chrome.storage.local.get([
    STORAGE_KEYS.GLOBAL_STATS,
    STORAGE_KEYS.SITE_STATS,
    STORAGE_KEYS.WINDOW_STATE
  ]);

  stateCache.globalStats = {
    ...DEFAULT_GLOBAL_STATS,
    ...(stored[STORAGE_KEYS.GLOBAL_STATS] || {})
  };
  stateCache.siteStats =
    stored[STORAGE_KEYS.SITE_STATS] && typeof stored[STORAGE_KEYS.SITE_STATS] === "object"
      ? stored[STORAGE_KEYS.SITE_STATS]
      : {};
  stateCache.windowState = {
    minimized: false,
    position: null,
    ...(stored[STORAGE_KEYS.WINDOW_STATE] || {})
  };
  stateCache.loaded = true;
}

function schedulePersist() {
  if (persistTimer !== null) return;
  persistTimer = setTimeout(async () => {
    persistTimer = null;
    try {
      await chrome.storage.local.set({
        [STORAGE_KEYS.GLOBAL_STATS]: stateCache.globalStats,
        [STORAGE_KEYS.SITE_STATS]: stateCache.siteStats,
        [STORAGE_KEYS.WINDOW_STATE]: stateCache.windowState
      });
    } catch (_err) {
      // Ignore transient storage write errors
    }
  }, 250);
}

function buildPayloadForHostname(hostname) {
  const cleanHost = (hostname || "").toLowerCase().replace(/^www\./, "");
  const entry = getOrCreateSiteEntry(cleanHost);
  const isYoutube =
    cleanHost === "youtube.com" ||
    cleanHost.endsWith(".youtube.com") ||
    cleanHost === "youtu.be";

  return {
    hostname: cleanHost || "unknown",
    websiteStatus: "PROTECTION ACTIVE",
    youtubeProtectionStatus: "ACTIVE",
    isYoutube,
    currentSiteAdsBlocked: entry.adsBlocked,
    currentSiteTrackersBlocked: entry.trackersBlocked,
    currentSiteCosmeticHidden: entry.cosmeticHidden,
    currentSiteYoutubeSkipped: entry.youtubeSkipped,
    totalAdsBlocked: stateCache.globalStats.totalAdsBlocked,
    totalTrackersBlocked: stateCache.globalStats.totalTrackersBlocked,
    totalCosmeticHidden: stateCache.globalStats.totalCosmeticHidden,
    totalYoutubeSkipped: stateCache.globalStats.totalYoutubeSkipped,
    windowState: stateCache.windowState
  };
}

async function broadcastStatsToTab(tabId, hostname) {
  if (typeof tabId !== "number" || tabId < 0) return;
  await ensureStateLoaded();
  const payload = buildPayloadForHostname(hostname);
  chrome.tabs.sendMessage(tabId, { type: "FLOATSHIELD_STATS_UPDATE", payload }, () => {
    void chrome.runtime.lastError;
  });
}

async function handleMatchedRule(info) {
  await ensureStateLoaded();

  const request = info && info.request ? info.request : {};
  const requestId = request.requestId;
  const ruleId = info && info.rule ? info.rule.ruleId : 0;

  if (requestId !== undefined && requestId !== null) {
    const dedupeKey = `${requestId}:${ruleId}`;
    if (seenNetworkRequestIds.has(dedupeKey)) {
      return;
    }
    seenNetworkRequestIds.set(dedupeKey, Date.now());
    pruneSeenRequests();
  }

  let pageHostname = normalizeHostname(request.initiator || request.documentUrl || "");
  if (!pageHostname && typeof request.tabId === "number" && request.tabId >= 0) {
    try {
      const tab = await chrome.tabs.get(request.tabId);
      pageHostname = normalizeHostname(tab && tab.url ? tab.url : "");
    } catch (_err) {
      pageHostname = "";
    }
  }

  if (!pageHostname) return;

  const reqUrl = request.url || "";
  if (isProtectedPlaybackHost(pageHostname) && isProtectedPlaybackHost(normalizeHostname(reqUrl))) {
    return;
  }

  const category = classifyUrl(reqUrl);
  const siteEntry = getOrCreateSiteEntry(pageHostname);

  if (category === "tracker") {
    siteEntry.trackersBlocked += 1;
    stateCache.globalStats.totalTrackersBlocked += 1;
  } else {
    siteEntry.adsBlocked += 1;
    stateCache.globalStats.totalAdsBlocked += 1;
  }

  schedulePersist();

  if (typeof request.tabId === "number" && request.tabId >= 0) {
    await broadcastStatsToTab(request.tabId, pageHostname);
  }
}

async function handleContentEvent(msg, sender) {
  await ensureStateLoaded();
  const senderTabUrl = sender && sender.tab && sender.tab.url ? sender.tab.url : "";
  const tabId = sender && sender.tab && typeof sender.tab.id === "number" ? sender.tab.id : -1;
  const hostname = normalizeHostname(msg.hostname || senderTabUrl);
  if (!hostname) return buildPayloadForHostname(hostname);

  const siteEntry = getOrCreateSiteEntry(hostname);

  if (msg.type === "FLOATSHIELD_BLOCKED_RESOURCE") {
    const targetUrl = String(msg.url || "");
    const dedupeKey = targetUrl ? `res:${hostname}:${targetUrl}` : "";
    if (!dedupeKey || !isDuplicateResourceEvent(dedupeKey)) {
      const category = msg.category === "tracker" ? "tracker" : classifyUrl(targetUrl);
      if (category === "tracker") {
        siteEntry.trackersBlocked += 1;
        stateCache.globalStats.totalTrackersBlocked += 1;
      } else {
        siteEntry.adsBlocked += 1;
        stateCache.globalStats.totalAdsBlocked += 1;
      }
      schedulePersist();
    }
  } else if (msg.type === "FLOATSHIELD_COSMETIC_HIDDEN") {
    const count = Math.max(0, Number(msg.count) || 0);
    if (count > 0) {
      siteEntry.cosmeticHidden += count;
      stateCache.globalStats.totalCosmeticHidden += count;
      schedulePersist();
    }
  } else if (msg.type === "FLOATSHIELD_YOUTUBE_AD_SKIPPED") {
    const count = Math.max(1, Number(msg.count) || 1);
    siteEntry.youtubeSkipped += count;
    stateCache.globalStats.totalYoutubeSkipped += count;
    schedulePersist();
  } else if (msg.type === "FLOATSHIELD_WINDOW_STATE") {
    stateCache.windowState = {
      minimized: Boolean(msg.minimized),
      position:
        msg.position && typeof msg.position === "object"
          ? msg.position
          : stateCache.windowState.position
    };
    schedulePersist();
  }

  const payload = buildPayloadForHostname(hostname);
  if (tabId >= 0) {
    await broadcastStatsToTab(tabId, hostname);
  }
  return payload;
}

if (chrome.declarativeNetRequest && chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener((info) => {
    void handleMatchedRule(info);
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== "string") return false;

  if (msg.type === "FLOATSHIELD_GET_STATS") {
    (async () => {
      await ensureStateLoaded();
      let targetHostname = normalizeHostname(msg.hostname || "");
      let activeTabId = null;

      if (!targetHostname && sender && sender.tab && sender.tab.url) {
        targetHostname = normalizeHostname(sender.tab.url);
      }

      if (!targetHostname) {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs && tabs[0]) {
          activeTabId = tabs[0].id;
          targetHostname = normalizeHostname(tabs[0].url || "");
        }
      }

      sendResponse({
        ok: true,
        tabId: activeTabId,
        payload: buildPayloadForHostname(targetHostname)
      });
    })();
    return true;
  }

  if (
    msg.type === "FLOATSHIELD_BLOCKED_RESOURCE" ||
    msg.type === "FLOATSHIELD_COSMETIC_HIDDEN" ||
    msg.type === "FLOATSHIELD_YOUTUBE_AD_SKIPPED" ||
    msg.type === "FLOATSHIELD_WINDOW_STATE"
  ) {
    (async () => {
      const payload = await handleContentEvent(msg, sender);
      sendResponse({ ok: true, payload });
    })();
    return true;
  }

  if (msg.type === "FLOATSHIELD_RESET_STATS") {
    (async () => {
      await ensureStateLoaded();
      seenNetworkRequestIds.clear();
      seenResourceEvents.clear();
      stateCache.globalStats = { ...DEFAULT_GLOBAL_STATS };
      stateCache.siteStats = {};
      await chrome.storage.local.set({
        [STORAGE_KEYS.GLOBAL_STATS]: stateCache.globalStats,
        [STORAGE_KEYS.SITE_STATS]: stateCache.siteStats
      });
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const currentHost = tabs && tabs[0] ? normalizeHostname(tabs[0].url || "") : "";
      if (tabs && tabs[0] && typeof tabs[0].id === "number") {
        await broadcastStatsToTab(tabs[0].id, currentHost);
      }
      sendResponse({ ok: true, payload: buildPayloadForHostname(currentHost) });
    })();
    return true;
  }

  return false;
});

chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
  if (details.frameId !== 0) return;
  const hostname = normalizeHostname(details.url || "");
  if (hostname) {
    void broadcastStatsToTab(details.tabId, hostname);
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" || changeInfo.url) {
    const hostname = normalizeHostname(changeInfo.url || (tab && tab.url) || "");
    if (hostname) {
      void broadcastStatsToTab(tabId, hostname);
    }
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  await ensureStateLoaded();
  await chrome.storage.local.set({
    [STORAGE_KEYS.GLOBAL_STATS]: stateCache.globalStats,
    [STORAGE_KEYS.SITE_STATS]: stateCache.siteStats,
    [STORAGE_KEYS.WINDOW_STATE]: stateCache.windowState
  });
});
