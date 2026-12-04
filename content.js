(() => {
  'use strict';

  if (window.top !== window) return;
  if (document.getElementById('floatshield-root')) return;

  const IS_YOUTUBE =
    location.hostname === 'youtube.com' ||
    location.hostname.endsWith('.youtube.com');

  const SELECTORS = [
    // General ads
    '[data-ad-slot]',
    '[data-ad]',
    '[data-advertisement]',
    '[class~="ad-slot"]',
    '[class*="ad-banner"]',
    '[class*="advertisement"]',
    '[id^="google_ads"]',
    'ins.adsbygoogle',
    'iframe[src*="doubleclick.net"]',
    'iframe[src*="googlesyndication.com"]',
    'iframe[src*="googleadservices.com"]',
    '[aria-label*="advertisement" i]',
    '[aria-label*="sponsored" i]',

    // YouTube ads
    '.ytp-ad-overlay-container',
    '.ytp-ad-text-overlay',
    '.ytp-ad-image-overlay',
    '.ytp-ad-player-overlay',
    '.ytp-ad-module',
    '.video-ads',
    '#player-ads',
    'ytd-ad-slot-renderer',
    'ytd-display-ad-renderer',
    'ytd-promoted-sparkles-web-renderer',
    'ytd-promoted-video-renderer',
    'ytd-companion-slot-renderer',
    'ytd-in-feed-ad-layout-renderer',
    'ytd-banner-promo-renderer',
    'ytm-promoted-sparkles-web-renderer',
    'ytm-companion-ad-renderer',
    'ytm-promoted-sparkles-text-search-renderer'
  ];

  const seen = new WeakSet();
  const skippedButtons = new WeakSet();

  let hiddenCount = 0;
  let skipCount = 0;
  let lastSkipTime = 0;

  const root = document.createElement('div');
  root.id = 'floatshield-root';

  root.innerHTML = `
    <button class="fs-bubble" type="button"
      aria-label="Open FloatShield">
      <img src="${chrome.runtime.getURL('icons/icon32.png')}" alt="">
      <span class="fs-bubble-count">0</span>
    </button>

    <section class="fs-window">
      <header class="fs-head">
        <div class="fs-brand">
          <img src="${chrome.runtime.getURL('icons/icon32.png')}" alt="">
          <div>
            <b>FloatShield</b>
            <small>Ad & Privacy Protection</small>
          </div>
        </div>

        <div class="fs-actions">
          <button class="fs-min" type="button">−</button>
          <button class="fs-close" type="button">×</button>
        </div>
      </header>

      <div class="fs-active">
        <i></i>
        PROTECTION ACTIVE
      </div>

      <div class="fs-main-stat">
        <strong class="fs-total">0</strong>
        <span>Page ads hidden</span>
      </div>

      <div class="fs-mini-stats">
        <div>
          <b class="fs-skipped">0</b>
          <span>Ads skipped</span>
        </div>

        <div>
          <b class="fs-youtube-status">ACTIVE</b>
          <span>YouTube protection</span>
        </div>
      </div>

      <div class="fs-foot">
        YouTube ad skipping works when a skip button is available.
      </div>
    </section>
  `;

  document.documentElement.appendChild(root);

  const bubble = root.querySelector('.fs-bubble');
  const windowEl = root.querySelector('.fs-window');

  const totalEl = root.querySelector('.fs-total');
  const bubbleCount = root.querySelector('.fs-bubble-count');
  const skippedEl = root.querySelector('.fs-skipped');
  const youtubeStatus = root.querySelector('.fs-youtube-status');

  if (!IS_YOUTUBE) {
    youtubeStatus.textContent = 'WEB';
  }

  function showWindow() {
    windowEl.hidden = false;
    bubble.style.display = 'none';
  }

  bubble.addEventListener('click', showWindow);

  root.querySelector('.fs-min').addEventListener('click', () => {
    windowEl.hidden = true;
    bubble.style.display = 'flex';
  });

  root.querySelector('.fs-close').addEventListener('click', () => {
    windowEl.hidden = true;
    bubble.style.display = 'flex';
  });

  function updateCounters() {
    totalEl.textContent = hiddenCount.toLocaleString();
    bubbleCount.textContent = hiddenCount.toLocaleString();
    skippedEl.textContent = skipCount.toLocaleString();
  }

  function hideMatchedAds() {
    let newlyHidden = 0;

    for (const selector of SELECTORS) {
      let elements;

      try {
        elements = document.querySelectorAll(selector);
      } catch (_) {
        continue;
      }

      for (const el of elements) {
        if (
          !el ||
          el === root ||
          root.contains(el) ||
          seen.has(el)
        ) {
          continue;
        }

        // Do not hide large page containers.
        if (
          el.tagName === 'BODY' ||
          el.tagName === 'HTML' ||
          el.children.length > 30
        ) {
          continue;
        }

        seen.add(el);

        el.style.setProperty(
          'display',
          'none',
          'important'
        );

        el.setAttribute(
          'data-floatshield-hidden',
          'true'
        );

        newlyHidden++;
      }
    }

    if (newlyHidden > 0) {
      hiddenCount += newlyHidden;
      updateCounters();

      chrome.storage.local.get(
        'floatshieldDomHidden',
        data => {
          const next =
            Number(data.floatshieldDomHidden || 0) +
            newlyHidden;

          chrome.storage.local.set({
            floatshieldDomHidden: next
          });
        }
      );

      chrome.runtime.sendMessage(
        { type: 'FLOATSHIELD_DOM_BLOCK' },
        () => {
          void chrome.runtime.lastError;
        }
      );
    }
  }

  function skipYouTubeAd() {
    if (!IS_YOUTUBE) return;

    const adShowing = document.querySelector(
      '.ad-showing, .ad-interrupting'
    );

    if (!adShowing) return;

    const now = Date.now();

    // Prevent repeated clicks in a short period.
    if (now - lastSkipTime < 1200) return;

    const skipSelectors = [
      '.ytp-ad-skip-button',
      '.ytp-ad-skip-button-modern',
      '.ytp-ad-skip-button-slot button',
      '.ytm-ad-skip-button',
      'button[aria-label*="Skip ad" i]',
      'button[aria-label*="Skip Ads" i]'
    ];

    for (const selector of skipSelectors) {
      const buttons = document.querySelectorAll(selector);

      for (const button of buttons) {
        if (
          !button ||
          skippedButtons.has(button) ||
          button.disabled
        ) {
          continue;
        }

        const rect = button.getBoundingClientRect();

        // Only click a visible skip button.
        if (
          rect.width <= 0 ||
          rect.height <= 0 ||
          rect.bottom < 0 ||
          rect.right < 0
        ) {
          continue;
        }

        skippedButtons.add(button);
        lastSkipTime = now;

        button.click();

        skipCount++;
        updateCounters();

        return;
      }
    }
  }

  function runProtection() {
    hideMatchedAds();
    skipYouTubeAd();
  }

  runProtection();

  const observer = new MutationObserver(() => {
    runProtection();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  // Backup check for dynamically loaded ad elements.
  setInterval(runProtection, 1500);
})();