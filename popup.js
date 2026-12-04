function formatNum(value) {
  return Math.max(0, Number(value) || 0).toLocaleString("en-US");
}

function renderPopupStats(payload) {
  if (!payload) return;
  document.getElementById("fs-hostname").textContent = payload.hostname || "unknown";
  document.getElementById("fs-site-ads").textContent = formatNum(payload.currentSiteAdsBlocked);
  document.getElementById("fs-site-trackers").textContent = formatNum(payload.currentSiteTrackersBlocked);
  document.getElementById("fs-total-ads").textContent = formatNum(payload.totalAdsBlocked);
  document.getElementById("fs-total-trackers").textContent = formatNum(payload.totalTrackersBlocked);
  document.getElementById("fs-yt-status").textContent = payload.youtubeProtectionStatus || "ACTIVE";
}

async function loadPopupData() {
  let hostname = "";
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tabs && tabs[0] && tabs[0].url) {
      const parsed = new URL(tabs[0].url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
      }
    }
  } catch (_err) {
    hostname = "";
  }

  chrome.runtime.sendMessage({ type: "FLOATSHIELD_GET_STATS", hostname }, (resp) => {
    void chrome.runtime.lastError;
    if (resp && resp.ok && resp.payload) {
      renderPopupStats(resp.payload);
    }
  });
}

document.getElementById("fs-reset-btn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "FLOATSHIELD_RESET_STATS" }, (resp) => {
    void chrome.runtime.lastError;
    if (resp && resp.ok && resp.payload) {
      renderPopupStats(resp.payload);
    }
  });
});

document.addEventListener("DOMContentLoaded", () => {
  void loadPopupData();
});
