# FloatShield V3.0.0

FloatShield is a Manifest V3 browser extension that blocks requests to a bundled list of known advertising and tracking domains and hides common ad placements from pages.

## Features
- Browser-level blocking with `declarativeNetRequest` (130+ listed ad / tracker domains).
- DOM ad-element hiding for common banners, sponsored labels and selected YouTube ad placements.
- Compact floating Counting Window with minimize/hide controls.
- Popup dashboard showing recent matched blocking rules and cumulative DOM elements hidden.
- Shield launcher/action icon and matching brand UI.

## Install (Chrome / Chromium desktop)
1. Download or build the ZIP and extract it.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked** and choose the extracted folder containing `manifest.json`.

## Notes / limitations
- V3.0 is a browser extension, not an Android APK.
- Domain blocking only blocks domains in the bundled list; it does not guarantee every ad is blocked. First-party ads, server-side inserted ads, and ads served from the same domain as page content may not be blockable by these rules.
- The floating counter counts ad-like DOM elements hidden by the page script. It is not a count of network requests. The popup's network count uses the browser's recent matched-rule records and may be capped or unavailable in some browsers.
- FloatShield does not automatically seek through or manipulate video playback. Network filtering and supported page-element hiding are used instead.
- The current filter list is bundled locally; a future release can add an opt-in filter-list update mechanism.
- The extension requests access to websites so its blocking rules and page element filter can operate across sites. Users can disable it or restrict site access in their browser's extension settings.

## Build
The GitHub Actions workflow `.github/workflows/package.yml` can be run manually to create a ZIP artifact.
