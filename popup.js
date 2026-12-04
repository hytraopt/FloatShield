'use strict';

async function updateStats() {
  const blocked = document.getElementById('blocked');
  const dom = document.getElementById('dom-count');
  try {
    // Chrome returns recent matched rules; the API's own result is capped.
    const result = await chrome.declarativeNetRequest.getMatchedRules({});
    blocked.textContent = (result.rulesMatchedInfo || []).length.toLocaleString();
  } catch (e) {
    blocked.textContent = '—';
    document.getElementById('note').textContent =
      'Recent match count is unavailable in this browser. Network blocking rules remain enabled.';
  }
  try {
    const data = await chrome.storage.local.get('floatshieldDomHidden');
    dom.textContent = Number(data.floatshieldDomHidden || 0).toLocaleString();
  } catch (e) {
    dom.textContent = '—';
  }
}
updateStats();
