(function () {
  'use strict';

  const ext = typeof browser !== 'undefined' ? browser : chrome;

  const DEFAULT_WATCHLIST = [
    'drudgereport.com',
    'breitbart.com',
    'dailymail.co.uk',
    'zerohedge.com',
    'nypost.com',
    'foxnews.com',
    'cnn.com',
    'msn.com',
    'yahoo.com',
    'tmz.com',
    'forbes.com',
    'huffpost.com',
    'businessinsider.com',
    'rawstory.com',
    'thedailybeast.com',
    'newsweek.com',
    'thehill.com',
    'washingtonexaminer.com',
    'townhall.com',
    'mediaite.com'
  ];

  const DEFAULT_SETTINGS = {
    enabled: true,
    contentBlockerEnabled: true,
    blockAutoRefresh: true,
    purgeBackgroundIframes: true,
    throttleBackgroundTimers: true,
    autoSuspendEnabled: true,
    autoSuspendMinutes: 5,
    watchlist: DEFAULT_WATCHLIST
  };

  let latestStats = {
    purgedIframes: 0,
    blockedRefreshes: 0,
    throttledTimers: 0,
    metaRefreshRemoved: 0
  };

  const hostname = (window.location.hostname || '').replace(/^www\./i, '').toLowerCase();

  function isDomainWatchlisted(domain, watchlist) {
    if (!domain || !Array.isArray(watchlist)) return false;
    return watchlist.some((item) => {
      const clean = String(item || '').replace(/^www\./i, '').toLowerCase().trim();
      return clean && (domain === clean || domain.endsWith('.' + clean));
    });
  }

  // Inject page_guard.js into the page's MAIN world at document_start
  function injectPageGuard() {
    try {
      const script = document.createElement('script');
      script.src = ext.runtime.getURL('content/page_guard.js');
      script.dataset.swapguardInjected = 'true';
      script.onload = function () {
        this.remove();
        syncConfigToPageGuard();
      };
      (document.head || document.documentElement).appendChild(script);
    } catch (_) {}
  }

  function sendToPageGuard(type, payload) {
    window.postMessage(
      {
        source: 'SWAPGUARD_CONTENT_SCRIPT',
        type,
        payload
      },
      '*'
    );
  }

  function syncConfigToPageGuard() {
    try {
      ext.storage.local.get(DEFAULT_SETTINGS, (settings) => {
        const isWatchlisted = isDomainWatchlisted(hostname, settings.watchlist || DEFAULT_WATCHLIST);
        sendToPageGuard('CONFIG_UPDATE', {
          enabled: settings.enabled,
          blockAutoRefresh: settings.blockAutoRefresh,
          purgeBackgroundIframes: settings.purgeBackgroundIframes,
          throttleBackgroundTimers: settings.throttleBackgroundTimers,
          isWatchlisted
        });
      });
    } catch (_) {}
  }

  injectPageGuard();

  // Receive stats from page_guard.js
  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.source !== 'SWAPGUARD_PAGE_GUARD') {
      return;
    }
    if (event.data.type === 'STATS_UPDATE' && event.data.stats) {
      latestStats = { ...latestStats, ...event.data.stats };
      try {
        ext.runtime.sendMessage({
          type: 'TAB_STATS_UPDATE',
          hostname,
          stats: latestStats
        });
      } catch (_) {}
    }
  });

  // Listen for popup / background commands
  ext.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return false;

    if (msg.type === 'GET_TAB_STATS') {
      sendToPageGuard('REQUEST_STATS');
      sendResponse({
        hostname,
        url: window.location.href,
        title: document.title || hostname,
        stats: latestStats
      });
      return true;
    }

    if (msg.type === 'DEEP_CLEAN_NOW') {
      sendToPageGuard('DEEP_CLEAN_NOW');
      setTimeout(() => {
        sendResponse({
          ok: true,
          stats: latestStats
        });
      }, 150);
      return true;
    }

    if (msg.type === 'SETTINGS_UPDATED') {
      syncConfigToPageGuard();
      sendResponse({ ok: true });
      return true;
    }

    return false;
  });
})();
