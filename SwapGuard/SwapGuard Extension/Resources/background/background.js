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
  watchlist: DEFAULT_WATCHLIST,
  lifetimeStats: {
    totalPurgedIframes: 0,
    totalBlockedRefreshes: 0,
    totalSuspendedTabs: 0
  }
};

// Per-tab runtime state
const tabLastActiveAt = new Map();
const tabStatsMap = new Map();

function extractDomain(urlStr) {
  if (!urlStr) return '';
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch (_) {
    return '';
  }
}

function isDomainWatchlisted(domain, watchlist) {
  if (!domain || !Array.isArray(watchlist)) return false;
  return watchlist.some((item) => {
    const clean = String(item || '').replace(/^www\./i, '').toLowerCase().trim();
    return clean && (domain === clean || domain.endsWith('.' + clean));
  });
}

function syncDeclarativeNetRequest(enabled, contentBlockerEnabled) {
  if (!ext.declarativeNetRequest || !ext.declarativeNetRequest.updateEnabledRulesets) return;
  const shouldEnable = Boolean(enabled && contentBlockerEnabled);
  const options = shouldEnable
    ? { enableRulesetIds: ['ad_networks', 'subframe_guards'], disableRulesetIds: [] }
    : { enableRulesetIds: [], disableRulesetIds: ['ad_networks', 'subframe_guards'] };

  try {
    ext.declarativeNetRequest.updateEnabledRulesets(options, () => {
      void ext.runtime.lastError;
    });
  } catch (_) {}
}

function initializeExtension() {
  ext.storage.local.get(null, (stored) => {
    const merged = { ...DEFAULT_SETTINGS, ...stored };
    if (!Array.isArray(merged.watchlist) || merged.watchlist.length === 0) {
      merged.watchlist = DEFAULT_WATCHLIST;
    }
    if (!merged.lifetimeStats) {
      merged.lifetimeStats = { ...DEFAULT_SETTINGS.lifetimeStats };
    }
    ext.storage.local.set(merged, () => {
      syncDeclarativeNetRequest(merged.enabled, merged.contentBlockerEnabled);
    });
  });

  if (ext.alarms) {
    ext.alarms.create('swapguard_tab_check', { periodInMinutes: 0.5 });
  }
}

ext.runtime.onInstalled.addListener(() => {
  initializeExtension();
});

ext.runtime.onStartup.addListener(() => {
  initializeExtension();
});

// Track tab activation changes
ext.tabs.onActivated.addListener((activeInfo) => {
  const now = Date.now();
  tabLastActiveAt.set(activeInfo.tabId, now);
  ext.tabs.query({ windowId: activeInfo.windowId }, (tabs) => {
    if (!tabs) return;
    tabs.forEach((t) => {
      if (t.id !== activeInfo.tabId && !tabLastActiveAt.has(t.id)) {
        tabLastActiveAt.set(t.id, now);
      }
    });
  });
});

ext.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading') {
    tabStatsMap.set(tabId, {
      purgedIframes: 0,
      blockedRefreshes: 0,
      throttledTimers: 0,
      metaRefreshRemoved: 0
    });
    if (!tabLastActiveAt.has(tabId)) {
      tabLastActiveAt.set(tabId, Date.now());
    }
  }
  if (tab && tab.active) {
    tabLastActiveAt.set(tabId, Date.now());
  }
});

ext.tabs.onRemoved.addListener((tabId) => {
  tabLastActiveAt.delete(tabId);
  tabStatsMap.delete(tabId);
});

function updateBadgeForTab(tabId, stats) {
  if (!ext.action || !ext.action.setBadgeText) return;
  const total = (stats?.purgedIframes || 0) + (stats?.blockedRefreshes || 0);
  const text = total > 0 ? (total > 99 ? '99+' : String(total)) : '';
  try {
    ext.action.setBadgeText({ tabId, text });
    if (total > 0 && ext.action.setBadgeBackgroundColor) {
      ext.action.setBadgeBackgroundColor({ tabId, color: '#0ea5e9' });
    }
  } catch (_) {}
}

function buildSuspendUrl(tab, reason = 'auto') {
  const baseUrl = ext.runtime.getURL('suspended/suspended.html');
  const domain = extractDomain(tab.url);
  const params = new URLSearchParams({
    url: tab.url || '',
    title: tab.title || domain || 'Suspended Tab',
    domain: domain || 'website',
    reason,
    ts: String(Date.now())
  });
  return `${baseUrl}?${params.toString()}`;
}

function suspendTabById(tabId, reason = 'manual', callback) {
  ext.tabs.get(tabId, (tab) => {
    if (ext.runtime.lastError || !tab || !tab.url) {
      if (callback) callback({ ok: false, error: 'Unable to access tab' });
      return;
    }
    if (!tab.url.startsWith('http://') && !tab.url.startsWith('https://')) {
      if (callback) callback({ ok: false, error: 'Only http/https pages can be suspended' });
      return;
    }
    const suspendUrl = buildSuspendUrl(tab, reason);
    ext.tabs.update(tabId, { url: suspendUrl }, () => {
      ext.storage.local.get(['lifetimeStats'], (data) => {
        const lt = data.lifetimeStats || { totalPurgedIframes: 0, totalBlockedRefreshes: 0, totalSuspendedTabs: 0 };
        lt.totalSuspendedTabs = (lt.totalSuspendedTabs || 0) + 1;
        ext.storage.local.set({ lifetimeStats: lt });
      });
      if (callback) callback({ ok: true });
    });
  });
}

// Check idle background tabs periodically
function checkIdleWatchlistTabs() {
  ext.storage.local.get(DEFAULT_SETTINGS, (settings) => {
    if (!settings.enabled || !settings.autoSuspendEnabled) return;
    const maxIdleMs = Math.max(1, Number(settings.autoSuspendMinutes) || 5) * 60 * 1000;
    const now = Date.now();

    ext.tabs.query({}, (tabs) => {
      if (!tabs) return;
      tabs.forEach((tab) => {
        if (!tab.id || !tab.url) return;
        if (tab.active) {
          tabLastActiveAt.set(tab.id, now);
          return;
        }
        if (tab.audible || tab.pinned) return;
        const domain = extractDomain(tab.url);
        if (!domain) return;
        if (!isDomainWatchlisted(domain, settings.watchlist)) return;

        const lastActive = tabLastActiveAt.get(tab.id) || now;
        if (!tabLastActiveAt.has(tab.id)) {
          tabLastActiveAt.set(tab.id, now);
          return;
        }

        if (now - lastActive >= maxIdleMs) {
          suspendTabById(tab.id, 'auto-watchlist');
          tabLastActiveAt.delete(tab.id);
        }
      });
    });
  });
}

if (ext.alarms && ext.alarms.onAlarm) {
  ext.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === 'swapguard_tab_check') {
      checkIdleWatchlistTabs();
    }
  });
}

// Message handler for content scripts and popup
ext.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  if (msg.type === 'TAB_STATS_UPDATE') {
    const tabId = sender?.tab?.id;
    if (tabId && msg.stats) {
      const prev = tabStatsMap.get(tabId) || { purgedIframes: 0, blockedRefreshes: 0 };
      const deltaIframes = Math.max(0, (msg.stats.purgedIframes || 0) - (prev.purgedIframes || 0));
      const deltaRefreshes = Math.max(0, (msg.stats.blockedRefreshes || 0) - (prev.blockedRefreshes || 0));

      tabStatsMap.set(tabId, msg.stats);
      updateBadgeForTab(tabId, msg.stats);

      if (deltaIframes > 0 || deltaRefreshes > 0) {
        ext.storage.local.get(['lifetimeStats'], (data) => {
          const lt = data.lifetimeStats || { totalPurgedIframes: 0, totalBlockedRefreshes: 0, totalSuspendedTabs: 0 };
          lt.totalPurgedIframes = (lt.totalPurgedIframes || 0) + deltaIframes;
          lt.totalBlockedRefreshes = (lt.totalBlockedRefreshes || 0) + deltaRefreshes;
          ext.storage.local.set({ lifetimeStats: lt });
        });
      }
    }
    sendResponse({ ok: true });
    return true;
  }

  if (msg.type === 'GET_CACHED_TAB_STATS') {
    const stats = tabStatsMap.get(msg.tabId) || {
      purgedIframes: 0,
      blockedRefreshes: 0,
      throttledTimers: 0,
      metaRefreshRemoved: 0
    };
    sendResponse({ stats });
    return true;
  }

  if (msg.type === 'SUSPEND_TAB_NOW') {
    suspendTabById(msg.tabId, 'manual', (res) => {
      sendResponse(res);
    });
    return true;
  }

  if (msg.type === 'SUSPEND_ALL_WATCHLIST_TABS') {
    ext.storage.local.get(DEFAULT_SETTINGS, (settings) => {
      ext.tabs.query({}, (tabs) => {
        if (!tabs) {
          sendResponse({ ok: true, count: 0 });
          return;
        }
        let count = 0;
        tabs.forEach((tab) => {
          if (!tab.id || !tab.url || tab.active) return;
          const domain = extractDomain(tab.url);
          if (domain && isDomainWatchlisted(domain, settings.watchlist)) {
            count += 1;
            suspendTabById(tab.id, 'bulk-watchlist');
          }
        });
        sendResponse({ ok: true, count });
      });
    });
    return true;
  }

  if (msg.type === 'SYNC_DNR_RULES') {
    ext.storage.local.get(DEFAULT_SETTINGS, (settings) => {
      syncDeclarativeNetRequest(settings.enabled, settings.contentBlockerEnabled);
      // Notify all open tabs of updated settings
      ext.tabs.query({}, (tabs) => {
        if (tabs) {
          tabs.forEach((t) => {
            if (t.id) {
              try {
                ext.tabs.sendMessage(t.id, { type: 'SETTINGS_UPDATED' }, () => {
                  void ext.runtime.lastError;
                });
              } catch (_) {}
            }
          });
        }
      });
      sendResponse({ ok: true });
    });
    return true;
  }

  return false;
});
