(() => {
  'use strict';
  if (window.top !== window) return;
  if (document.getElementById('floatshield-root')) return;

  const SELECTORS = [
    '[data-ad-slot]', '[data-ad]', '[data-advertisement]',
    '[class~="ad-slot"]', '[class*="ad-banner"]', '[class*="advertisement"]',
    '[id^="google_ads"]', 'ins.adsbygoogle',
    'iframe[src*="doubleclick.net"]', 'iframe[src*="googlesyndication.com"]',
    'iframe[src*="googleadservices.com"]',
    '.ytp-ad-overlay-container', '.ytp-ad-text-overlay',
    'ytd-display-ad-renderer', 'ytd-promoted-sparkles-web-renderer',
    'ytd-promoted-video-renderer', 'ytd-companion-slot-renderer',
    'ytm-promoted-sparkles-web-renderer', 'ytm-companion-ad-renderer',
    'ytm-promoted-sparkles-text-search-renderer',
    '[aria-label*="advertisement" i]', '[aria-label*="sponsored" i]'
  ];
  const seen = new WeakSet();
  let hiddenCount = 0;
  let collapsed = false;
  let closed = false;

  const root = document.createElement('div');
  root.id = 'floatshield-root';
  root.innerHTML = `
    <button class="fs-bubble" type="button" aria-label="Open FloatShield" title="FloatShield">
      <img src="${chrome.runtime.getURL('icons/icon32.png')}" alt="">
      <span class="fs-bubble-count">0</span>
    </button>
    <section class="fs-window" aria-label="FloatShield counting window">
      <header class="fs-head">
        <div class="fs-brand"><img src="${chrome.runtime.getURL('icons/icon32.png')}" alt=""><div><b>FloatShield</b><small>Privacy protection</small></div></div>
        <div class="fs-actions"><button class="fs-min" type="button" title="Minimize">−</button><button class="fs-close" type="button" title="Hide window">×</button></div>
      </header>
      <div class="fs-active"><i></i> PROTECTION ACTIVE</div>
      <div class="fs-main-stat"><strong class="fs-total">0</strong><span>Page ads hidden</span></div>
      <div class="fs-mini-stats"><div><b class="fs-domain-count">130+</b><span>Block domains</span></div><div><b>ON</b><span>Network filter</span></div></div>
      <div class="fs-foot">Network blocking is handled by browser rules.</div>
    </section>`;
  document.documentElement.appendChild(root);

  const bubble = root.querySelector('.fs-bubble');
  const windowEl = root.querySelector('.fs-window');
  const totalEl = root.querySelector('.fs-total');
  const bubbleCount = root.querySelector('.fs-bubble-count');

  function showWindow() {
    closed = false; collapsed = false;
    windowEl.hidden = false; bubble.style.display = 'none';
  }
  bubble.addEventListener('click', showWindow);
  root.querySelector('.fs-min').addEventListener('click', () => {
    collapsed = true; windowEl.hidden = true; bubble.style.display = 'flex';
  });
  root.querySelector('.fs-close').addEventListener('click', () => {
    closed = true; windowEl.hidden = true; bubble.style.display = 'flex';
  });

  function hideMatchedAds() {
    let newlyHidden = 0;
    for (const selector of SELECTORS) {
      let elements;
      try { elements = document.querySelectorAll(selector); } catch (_) { continue; }
      for (const el of elements) {
        if (!el || el === root || root.contains(el) || seen.has(el)) continue;
        // Avoid hiding a large page container based only on a broad class match.
        if (el.tagName === 'BODY' || el.tagName === 'HTML' || el.children.length > 30) continue;
        seen.add(el);
        el.style.setProperty('display', 'none', 'important');
        el.setAttribute('data-floatshield-hidden', 'true');
        newlyHidden++;
      }
    }
    if (newlyHidden) {
      hiddenCount += newlyHidden;
      totalEl.textContent = hiddenCount.toLocaleString();
      bubbleCount.textContent = hiddenCount.toLocaleString();
      chrome.storage.local.get('floatshieldDomHidden', data => {
        const next = Number(data.floatshieldDomHidden || 0) + newlyHidden;
        chrome.storage.local.set({ floatshieldDomHidden: next });
      });
      chrome.runtime.sendMessage({ type: 'FLOATSHIELD_DOM_BLOCK' }, () => {
        // Ignore messaging errors on pages where the extension context changed.
        void chrome.runtime.lastError;
      });
    }
  }

  hideMatchedAds();
  const observer = new MutationObserver(() => hideMatchedAds());
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setInterval(hideMatchedAds, 2500);
})();
