<p align="center">
  <img src="extension/icons/icon-256.png" width="120" alt="SwapGuard Logo" />
</p>

<h1 align="center">SwapGuard</h1>

<p align="center">
  <strong>Native macOS Safari Content Blocker &amp; WebKit Memory Loop Guard</strong>
</p>

<p align="center">
  <a href="https://github.com/joehagerman/SwapGuard/releases/latest/download/SwapGuard-v1.0.0-macOS.dmg">
    <img src="https://img.shields.io/badge/Download-SwapGuard_v1.0.0_(DMG)-blue?style=for-the-badge&logo=apple" alt="Download DMG">
  </a>
  &nbsp;&nbsp;
  <a href="https://github.com/joehagerman/SwapGuard/releases/latest/download/SwapGuard-v1.0.0-macOS.zip">
    <img src="https://img.shields.io/badge/Download-ZIP_Archive-lightgrey?style=for-the-badge&logo=apple" alt="Download ZIP">
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-1.0.0-blue?style=flat-square" alt="Version 1.0.0">
  <img src="https://img.shields.io/badge/Platform-macOS_12.0+-lightgrey?style=flat-square" alt="Platform: macOS 12.0+">
  <img src="https://img.shields.io/badge/Architecture-Native_Apple_Silicon_(arm64)-lightgrey?style=flat-square" alt="Architecture: Apple Silicon">
  <img src="https://img.shields.io/badge/Notarized-Apple_Developer_ID-green?style=flat-square" alt="Notarized">
</p>

---

## Overview

**SwapGuard** is a native macOS Safari Web Extension and Content Blocker engineered to prevent **20–90 GB WebKit swap memory leaks** on macOS beta builds (including macOS 27.3 Build 26C5035r) caused by ad-heavy, continuously auto-refreshing news aggregators like `drudgereport.com`.

---

## Direct Download

| Format | Target Platform | Release Package |
|:---|:---|:---|
| **Apple Disk Image (.dmg)** *(Recommended)* | macOS 12.0 or later (Apple Silicon arm64) | [**Download SwapGuard-v1.0.0-macOS.dmg**](https://github.com/joehagerman/SwapGuard/releases/latest/download/SwapGuard-v1.0.0-macOS.dmg) |
| **ZIP Archive (.zip)** | macOS 12.0 or later (Apple Silicon arm64) | [**Download SwapGuard-v1.0.0-macOS.zip**](https://github.com/joehagerman/SwapGuard/releases/latest/download/SwapGuard-v1.0.0-macOS.zip) |

---

## 4-Layer Architecture

1. **Native WebKit `declarativeNetRequest` Content Blocker** (`extension/rules/`): Blocks 100+ programmatic ad exchanges, RTB header-bidding networks, and third-party `sub_frame` (`<iframe>`) loads at the C++ WebKit network layer before any script or subframe is instantiated.
2. **Main-World Auto-Refresh & Bid-Loop Circuit Breaker** (`extension/content/page_guard.js`): Strips `<meta http-equiv="refresh">` tags, neutralizes `window.autoRefresh()` and `setInterval` reload timers, and stubs `googletag.pubads().refresh()` / `pbjs.requestBids()`.
3. **WebKit Detached-Subframe Garbage Collection Fix** (`extension/content/page_guard.js`): Stops `contentWindow`, strips `srcdoc`, sets `src="about:blank"`, and detaches ad iframes so WebKit immediately releases `SubframeLoader` and `JSGlobalObject` memory.
4. **Automatic Background Tab Hibernation** (`extension/background/background.js` & `extension/suspended/`): Automatically hibernates idle background tabs on your High-Risk Watchlist (default 5 minutes) to a `0 MB` local suspension card, restorable with one click or `Space` / `Enter`.

---

## Installation

1. Download **SwapGuard-v1.0.0-macOS.dmg** above and drag **SwapGuard.app** to **Applications**.
2. Launch **SwapGuard.app** once, then open **Safari → Settings (`⌘,`) → Extensions**.
3. Enable **SwapGuard: Ad & Memory Loop Blocker** and grant website access.

---

## Building & Notarizing Locally

```bash
./scripts/release.sh
```

Environment overrides:
- `SIGNING_IDENTITY` — Developer ID Application certificate name
- `NOTARY_PROFILE` — Keychain `notarytool` profile name
- `VERSION` — Release version (default `1.0.0`)
