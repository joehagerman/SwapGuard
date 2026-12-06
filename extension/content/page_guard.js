(function () {
  'use strict';

  if (window.__SWAPGUARD_ACTIVE__) return;
  window.__SWAPGUARD_ACTIVE__ = true;

  const stats = {
    purgedIframes: 0,
    blockedRefreshes: 0,
    throttledTimers: 0,
    metaRefreshRemoved: 0
  };

  let config = {
    enabled: true,
    blockAutoRefresh: true,
    purgeBackgroundIframes: true,
    throttleBackgroundTimers: true,
    isWatchlisted: false
  };

  const AD_DOMAIN_PATTERNS = [
    /doubleclick\.net/i,
    /googlesyndication\.com/i,
    /googleadservices\.com/i,
    /googletagservices\.com/i,
    /adnxs\.com/i,
    /rubiconproject\.com/i,
    /pubmatic\.com/i,
    /openx\.net/i,
    /criteo\.(com|net)/i,
    /taboola\.com/i,
    /outbrain\.com/i,
    /amazon-adsystem\.com/i,
    /casalemedia\.com/i,
    /indexww\.com/i,
    /3lift\.com/i,
    /triplelift\.com/i,
    /gumgum\.com/i,
    /sovrn\.com/i,
    /lijit\.com/i,
    /bidswitch\.net/i,
    /smartadserver\.com/i,
    /teads\.tv/i,
    /sharethrough\.com/i,
    /media\.net/i,
    /medianet\.com/i,
    /zemanta\.com/i,
    /revcontent\.com/i,
    /mgid\.com/i,
    /adform\.net/i,
    /spotxchange\.com/i,
    /connatix\.com/i,
    /primis\.tech/i,
    /aniview\.com/i,
    /33across\.com/i,
    /yieldmo\.com/i,
    /kargo\.com/i,
    /undertone\.com/i,
    /adthrive\.com/i,
    /mediavine\.com/i,
    /freestar\.com/i,
    /pub\.network/i,
    /playwire\.com/i,
    /proper\.io/i,
    /deployads\.com/i,
    /snigelweb\.com/i,
    /btloader\.com/i,
    /confiant-integrations\.net/i,
    /adsbynimbus\.com/i,
    /id5-sync\.com/i,
    /moatads\.com/i,
    /doubleverify\.com/i,
    /adsafeprotected\.com/i,
    /eproof\.drudgereport\.com/i,
    /safeframe/i,
    /google_ads_iframe/i
  ];

  function emitStats() {
    try {
      window.postMessage(
        {
          source: 'SWAPGUARD_PAGE_GUARD',
          type: 'STATS_UPDATE',
          stats: { ...stats }
        },
        '*'
      );
    } catch (_) {}
  }

  // Listen for configuration updates and manual commands from content_script.js
  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.source !== 'SWAPGUARD_CONTENT_SCRIPT') {
      return;
    }
    const { type, payload } = event.data;
    if (type === 'CONFIG_UPDATE' && payload) {
      config = { ...config, ...payload };
      if (config.enabled) {
        scanAndPurgeDOM();
      }
    } else if (type === 'DEEP_CLEAN_NOW') {
      deepCleanPage(true);
    } else if (type === 'REQUEST_STATS') {
      emitStats();
    }
  });

  // 1. Safe WebKit Iframe Teardown (prevents detached SubframeLoader memory leak in WebKit)
  function isAdOrThirdPartyIframe(iframe) {
    if (!iframe || iframe.tagName !== 'IFRAME') return false;
    const id = String(iframe.id || '');
    const name = String(iframe.name || '');
    const cls = String(iframe.className || '');
    const src = String(iframe.getAttribute('src') || iframe.src || '');

    if (
      /google_ads_iframe|div-gpt-ad|safeframe|ad_iframe|ad-iframe|adframe/i.test(id) ||
      /google_ads_iframe|safeframe|adframe/i.test(name) ||
      /ad-iframe|adsbygoogle/i.test(cls)
    ) {
      return true;
    }

    if (AD_DOMAIN_PATTERNS.some((re) => re.test(src))) {
      return true;
    }

    // On watchlisted sites (like drudgereport.com) or when hidden in background, treat any cross-origin or empty-src dynamic iframe as suspect
    if (config.isWatchlisted) {
      if (!src || src === 'about:blank' || src.startsWith('javascript:')) {
        return true;
      }
      try {
        const url = new URL(src, window.location.href);
        if (url.hostname && url.hostname !== window.location.hostname) {
          return true;
        }
      } catch (_) {
        return true;
      }
    }

    return false;
  }

  function purgeIframeSafely(iframe) {
    if (!iframe || iframe.dataset?.swapguardPurged === 'true') return false;
    try {
      iframe.dataset.swapguardPurged = 'true';
      // Stop any ongoing network/script activity inside subframe before detaching
      try {
        if (iframe.contentWindow && iframe.contentWindow.stop) {
          iframe.contentWindow.stop();
        }
      } catch (_) {}
      iframe.removeAttribute('srcdoc');
      iframe.setAttribute('src', 'about:blank');
      const parent = iframe.parentElement;
      iframe.remove();
      if (parent && parent.children.length === 0 && /gpt-ad|google_ads|ad-slot|ad-container|drudge-ad/i.test(parent.id + ' ' + parent.className)) {
        parent.setAttribute('data-swapguard-purged', 'true');
      }
      stats.purgedIframes += 1;
      return true;
    } catch (_) {
      return false;
    }
  }

  function removeMetaRefreshes() {
    if (!config.enabled || !config.blockAutoRefresh) return;
    const metas = document.querySelectorAll('meta[http-equiv]');
    let changed = false;
    metas.forEach((meta) => {
      const equiv = (meta.getAttribute('http-equiv') || '').toLowerCase().trim();
      if (equiv === 'refresh') {
        meta.removeAttribute('content');
        meta.removeAttribute('http-equiv');
        meta.remove();
        stats.metaRefreshRemoved += 1;
        stats.blockedRefreshes += 1;
        changed = true;
      }
    });
    if (changed) emitStats();
  }

  function scanAndPurgeDOM(forceAllThirdPartyIframes = false) {
    if (!config.enabled) return;
    removeMetaRefreshes();
    const iframes = document.querySelectorAll('iframe');
    let purgedNow = 0;
    iframes.forEach((iframe) => {
      if (forceAllThirdPartyIframes || isAdOrThirdPartyIframe(iframe)) {
        if (purgeIframeSafely(iframe)) {
          purgedNow += 1;
        }
      }
    });
    if (purgedNow > 0) {
      emitStats();
    }
  }

  // 2. Intercept Drudge Report's autoRefresh() and background location.reload()
  let lastUserInteraction = Date.now();
  const markInteraction = () => {
    lastUserInteraction = Date.now();
  };
  window.addEventListener('pointerdown', markInteraction, { passive: true, capture: true });
  window.addEventListener('keydown', markInteraction, { passive: true, capture: true });

  // Neutralize global autoRefresh function used by Drudge Report
  try {
    let customAutoRefresh = function () {
      if (config.enabled && config.blockAutoRefresh) {
        stats.blockedRefreshes += 1;
        emitStats();
        return false;
      }
    };
    Object.defineProperty(window, 'autoRefresh', {
      configurable: true,
      enumerable: true,
      get() {
        return customAutoRefresh;
      },
      set(fn) {
        customAutoRefresh = function (...args) {
          if (config.enabled && config.blockAutoRefresh) {
            stats.blockedRefreshes += 1;
            emitStats();
            return false;
          }
          return typeof fn === 'function' ? fn.apply(this, args) : undefined;
        };
      }
    });
  } catch (_) {}

  // 3. Wrap setInterval and setTimeout to stop background ad-refresh & memory-loop churn
  const nativeSetInterval = window.setInterval.bind(window);
  const nativeClearInterval = window.clearInterval.bind(window);
  const nativeSetTimeout = window.setTimeout.bind(window);
  const nativeClearTimeout = window.clearTimeout.bind(window);

  const trackedIntervals = new Set();

  function isRefreshOrAdCallback(cb) {
    const code = typeof cb === 'string' ? cb : (cb && cb.toString ? cb.toString() : '');
    if (!code) return false;
    return (
      /autoRefresh|location\.reload|window\.location\.href\s*=|pubads\(\)\.refresh|pbjs\.requestBids|refreshAds|reloadAds|gpt\.js|doubleclick|googlesyndication/i.test(
        code
      )
    );
  }

  window.setInterval = function (handler, timeout, ...args) {
    if (config.enabled && config.blockAutoRefresh && isRefreshOrAdCallback(handler)) {
      stats.blockedRefreshes += 1;
      stats.throttledTimers += 1;
      emitStats();
      // Return a dummy interval ID without scheduling the runaway refresh timer
      return -1;
    }

    let effectiveTimeout = typeof timeout === 'number' ? timeout : 0;
    if (
      config.enabled &&
      config.throttleBackgroundTimers &&
      (document.hidden || config.isWatchlisted) &&
      effectiveTimeout > 0 &&
      effectiveTimeout < 15000 &&
      typeof handler === 'function'
    ) {
      // Wrap handler so when tab is hidden in background, rapid polling is skipped
      const wrappedHandler = function (...cbArgs) {
        if (config.enabled && config.throttleBackgroundTimers && document.hidden) {
          stats.throttledTimers += 1;
          if (stats.throttledTimers % 10 === 1) emitStats();
          return;
        }
        if (config.enabled && config.blockAutoRefresh && isRefreshOrAdCallback(handler)) {
          stats.blockedRefreshes += 1;
          emitStats();
          return;
        }
        return handler.apply(this, cbArgs);
      };
      const id = nativeSetInterval(wrappedHandler, effectiveTimeout, ...args);
      trackedIntervals.add(id);
      return id;
    }

    const id = nativeSetInterval(handler, effectiveTimeout, ...args);
    trackedIntervals.add(id);
    return id;
  };

  window.clearInterval = function (id) {
    trackedIntervals.delete(id);
    return nativeClearInterval(id);
  };

  window.setTimeout = function (handler, timeout, ...args) {
    if (config.enabled && config.blockAutoRefresh && isRefreshOrAdCallback(handler)) {
      stats.blockedRefreshes += 1;
      stats.throttledTimers += 1;
      emitStats();
      return -1;
    }
    return nativeSetTimeout(handler, timeout, ...args);
  };

  // 4. Stub Google Publisher Tags (googletag.pubads().refresh) & Prebid (pbjs) refresh loops
  function neutralizeAdRefreshAPIs() {
    if (!config.enabled || !config.blockAutoRefresh) return;
    try {
      if (window.googletag && typeof window.googletag.pubads === 'function') {
        const pubads = window.googletag.pubads();
        if (pubads && typeof pubads.refresh === 'function' && !pubads.refresh.__swapguardWrapped) {
          const blockRefresh = function () {
            stats.blockedRefreshes += 1;
            emitStats();
          };
          blockRefresh.__swapguardWrapped = true;
          pubads.refresh = blockRefresh;
        }
      }
      if (window.pbjs && typeof window.pbjs.requestBids === 'function' && !window.pbjs.requestBids.__swapguardWrapped) {
        const blockBids = function () {
          stats.blockedRefreshes += 1;
          emitStats();
        };
        blockBids.__swapguardWrapped = true;
        window.pbjs.requestBids = blockBids;
      }
    } catch (_) {}
  }

  function deepCleanPage(includeAllThirdParty = false) {
    scanAndPurgeDOM(includeAllThirdParty);
    neutralizeAdRefreshAPIs();
    if (includeAllThirdParty || (config.isWatchlisted && document.hidden)) {
      trackedIntervals.forEach((id) => {
        nativeClearInterval(id);
        stats.throttledTimers += 1;
      });
      trackedIntervals.clear();
    }
    emitStats();
  }

  // 5. MutationObserver to catch dynamically injected ad iframes & meta refresh tags immediately
  const observer = new MutationObserver((mutations) => {
    if (!config.enabled) return;
    let needsEmit = false;
    for (const mutation of mutations) {
      if (mutation.type === 'attributes' && mutation.target && mutation.target.tagName === 'IFRAME') {
        if (isAdOrThirdPartyIframe(mutation.target)) {
          if (purgeIframeSafely(mutation.target)) needsEmit = true;
        }
      } else if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
        for (const node of mutation.addedNodes) {
          if (!node || node.nodeType !== 1) continue;
          if (node.tagName === 'IFRAME') {
            if (isAdOrThirdPartyIframe(node)) {
              if (purgeIframeSafely(node)) needsEmit = true;
            }
          } else if (node.tagName === 'META') {
            const equiv = (node.getAttribute('http-equiv') || '').toLowerCase().trim();
            if (equiv === 'refresh' && config.blockAutoRefresh) {
              node.remove();
              stats.metaRefreshRemoved += 1;
              stats.blockedRefreshes += 1;
              needsEmit = true;
            }
          } else if (node.querySelectorAll) {
            const nestedIframes = node.querySelectorAll('iframe');
            nestedIframes.forEach((iframe) => {
              if (isAdOrThirdPartyIframe(iframe)) {
                if (purgeIframeSafely(iframe)) needsEmit = true;
              }
            });
          }
        }
      }
    }
    if (needsEmit) emitStats();
  });

  observer.observe(document.documentElement || document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'srcdoc']
  });

  // When tab goes to background, purge iframes & neutralize refresh APIs immediately
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && config.enabled && config.purgeBackgroundIframes) {
      deepCleanPage(config.isWatchlisted);
    }
  });

  window.addEventListener('DOMContentLoaded', () => {
    scanAndPurgeDOM();
    neutralizeAdRefreshAPIs();
  });

  window.addEventListener('load', () => {
    scanAndPurgeDOM();
    neutralizeAdRefreshAPIs();
  });

  // Periodic lightweight check for late-loaded GPT/Prebid objects
  nativeSetInterval(() => {
    if (config.enabled) {
      neutralizeAdRefreshAPIs();
      if (document.hidden && config.purgeBackgroundIframes) {
        scanAndPurgeDOM(config.isWatchlisted);
      }
    }
  }, 5000);
})();
