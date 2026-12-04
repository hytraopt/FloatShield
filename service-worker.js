'use strict';

// Keep the extension badge useful without claiming it is a perfect network total.
// The browser's DNR matched-rule API is queried by the popup for recent matches.
chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeBackgroundColor({ color: '#0f9f75' });
  chrome.action.setBadgeText({ text: 'FS' });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.action.setBadgeBackgroundColor({ color: '#0f9f75' });
  chrome.action.setBadgeText({ text: 'FS' });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'FLOATSHIELD_DOM_BLOCK') {
    const tabId = sender.tab?.id;
    if (Number.isInteger(tabId)) {
      chrome.action.setBadgeBackgroundColor({ color: '#0f9f75' });
      chrome.action.setBadgeText({ text: 'ON' }, () => {});
    }
    sendResponse({ ok: true });
  }
  return false;
});
