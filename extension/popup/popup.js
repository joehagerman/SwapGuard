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
    watchlist: DEFAULT_WATCHLIST,
    lifetimeStats: {
      totalPurgedIframes: 0,
      totalBlockedRefreshes: 0,
      totalSuspendedTabs: 0
    }
  };

  let currentSettings = { ...DEFAULT_SETTINGS };
  let activeTab = null;
  let activeDomain = '';

  // Elements
  const toggleMaster = document.getElementById('toggleMaster');
  const toggleContentBlocker = document.getElementById('toggleContentBlocker');
  const toggleAutoRefresh = document.getElementById('toggleAutoRefresh');
  const togglePurgeIframes = document.getElementById('togglePurgeIframes');
  const toggleAutoSuspend = document.getElementById('toggleAutoSuspend');
  const selectSuspendMins = document.getElementById('selectSuspendMins');

  const currentDomainEl = document.getElementById('currentDomain');
  const watchlistBadgeEl = document.getElementById('watchlistBadge');
  const toggleWatchlistBtn = document.getElementById('toggleWatchlistBtn');

  const statIframes = document.getElementById('statIframes');
  const statRefreshes = document.getElementById('statRefreshes');
  const statTimers = document.getElementById('statTimers');
  const statSuspended = document.getElementById('statSuspended');

  const btnDeepClean = document.getElementById('btnDeepClean');
  const btnSuspendCurrent = document.getElementById('btnSuspendCurrent');
  const btnSuspendAllWatchlist = document.getElementById('btnSuspendAllWatchlist');

  const watchlistCountEl = document.getElementById('watchlistCount');
  const watchlistContainer = document.getElementById('watchlistContainer');
  const inputWatchlistDomain = document.getElementById('inputWatchlistDomain');
  const btnAddDomain = document.getElementById('btnAddDomain');
  const statusFooter = document.getElementById('statusFooter');

  function cleanHostname(urlStr) {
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

  function setStatus(message) {
    statusFooter.textContent = message;
  }

  function renderWatchlist() {
    const list = currentSettings.watchlist || [];
    watchlistCountEl.textContent = String(list.length);
    watchlistContainer.innerHTML = '';

    list.forEach((domain) => {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = domain + ' ';
      const removeBtn = document.createElement('button');
      removeBtn.textContent = '×';
      removeBtn.title = `Remove ${domain}`;
      removeBtn.addEventListener('click', () => {
        currentSettings.watchlist = currentSettings.watchlist.filter((d) => d !== domain);
        saveSettings('Removed ' + domain + ' from watchlist');
      });
      chip.appendChild(removeBtn);
      watchlistContainer.appendChild(chip);
    });

    // Update current domain watchlist status
    if (!activeDomain) {
      currentDomainEl.textContent = 'Safari System / Local Page';
      watchlistBadgeEl.textContent = 'System Page';
      watchlistBadgeEl.className = 'risk-badge';
      toggleWatchlistBtn.disabled = true;
      toggleWatchlistBtn.textContent = 'Not applicable on system pages';
    } else {
      currentDomainEl.textContent = activeDomain;
      toggleWatchlistBtn.disabled = false;
      const onWatchlist = isDomainWatchlisted(activeDomain, list);
      if (onWatchlist) {
        watchlistBadgeEl.textContent = '⚠️ High-Risk Watchlist';
        watchlistBadgeEl.className = 'risk-badge watchlisted';
        toggleWatchlistBtn.textContent = `✓ On Auto-Refresh Watchlist (Click to Remove)`;
      } else {
        watchlistBadgeEl.textContent = '🛡️ Protected Site';
        watchlistBadgeEl.className = 'risk-badge';
        toggleWatchlistBtn.textContent = `+ Add ${activeDomain} to Watchlist`;
      }
    }
  }

  function renderSettingsUI() {
    toggleMaster.checked = Boolean(currentSettings.enabled);
    toggleContentBlocker.checked = Boolean(currentSettings.contentBlockerEnabled);
    toggleAutoRefresh.checked = Boolean(currentSettings.blockAutoRefresh);
    togglePurgeIframes.checked = Boolean(currentSettings.purgeBackgroundIframes);
    toggleAutoSuspend.checked = Boolean(currentSettings.autoSuspendEnabled);
    selectSuspendMins.value = String(currentSettings.autoSuspendMinutes || 5);
    statSuspended.textContent = String(currentSettings.lifetimeStats?.totalSuspendedTabs || 0);
    renderWatchlist();
  }

  function saveSettings(feedbackMessage) {
    ext.storage.local.set(currentSettings, () => {
      renderSettingsUI();
      ext.runtime.sendMessage({ type: 'SYNC_DNR_RULES' }, () => {
        void ext.runtime.lastError;
      });
      if (feedbackMessage) {
        setStatus(feedbackMessage);
      }
    });
  }

  function fetchTabStats() {
    if (!activeTab || !activeTab.id) return;
    ext.tabs.sendMessage(activeTab.id, { type: 'GET_TAB_STATS' }, (res) => {
      if (ext.runtime.lastError || !res || !res.stats) {
        ext.runtime.sendMessage({ type: 'GET_CACHED_TAB_STATS', tabId: activeTab.id }, (cached) => {
          if (cached && cached.stats) {
            updateStatsDisplay(cached.stats);
          }
        });
        return;
      }
      updateStatsDisplay(res.stats);
    });
  }

  function updateStatsDisplay(stats) {
    statIframes.textContent = String(stats.purgedIframes || 0);
    statRefreshes.textContent = String(stats.blockedRefreshes || 0);
    statTimers.textContent = String(stats.throttledTimers || 0);
  }

  // Event Listeners
  toggleMaster.addEventListener('change', () => {
    currentSettings.enabled = toggleMaster.checked;
    saveSettings(currentSettings.enabled ? 'SwapGuard Protection Enabled' : 'SwapGuard Paused');
  });

  toggleContentBlocker.addEventListener('change', () => {
    currentSettings.contentBlockerEnabled = toggleContentBlocker.checked;
    saveSettings('Updated Content Blocker rules');
  });

  toggleAutoRefresh.addEventListener('change', () => {
    currentSettings.blockAutoRefresh = toggleAutoRefresh.checked;
    saveSettings('Updated Auto-Refresh & Prebid blocker');
  });

  togglePurgeIframes.addEventListener('change', () => {
    currentSettings.purgeBackgroundIframes = togglePurgeIframes.checked;
    saveSettings('Updated WebKit Subframe GC Purge');
  });

  toggleAutoSuspend.addEventListener('change', () => {
    currentSettings.autoSuspendEnabled = toggleAutoSuspend.checked;
    saveSettings('Updated Background Tab Auto-Hibernation');
  });

  selectSuspendMins.addEventListener('change', () => {
    currentSettings.autoSuspendMinutes = Number(selectSuspendMins.value) || 5;
    saveSettings(`Auto-hibernate timeout set to ${currentSettings.autoSuspendMinutes} min`);
  });

  toggleWatchlistBtn.addEventListener('click', () => {
    if (!activeDomain) return;
    const list = currentSettings.watchlist || [];
    const onWatchlist = isDomainWatchlisted(activeDomain, list);
    if (onWatchlist) {
      currentSettings.watchlist = list.filter((d) => !activeDomain.endsWith(d));
      saveSettings(`Removed ${activeDomain} from Watchlist`);
    } else {
      currentSettings.watchlist = [activeDomain, ...list];
      saveSettings(`Added ${activeDomain} to High-Risk Watchlist`);
    }
  });

  btnAddDomain.addEventListener('click', () => {
    const raw = (inputWatchlistDomain.value || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    if (!raw || !raw.includes('.')) return;
    if (!currentSettings.watchlist.includes(raw)) {
      currentSettings.watchlist = [raw, ...currentSettings.watchlist];
      inputWatchlistDomain.value = '';
      saveSettings(`Added ${raw} to Watchlist`);
    }
  });

  btnDeepClean.addEventListener('click', () => {
    if (!activeTab || !activeTab.id) return;
    ext.tabs.sendMessage(activeTab.id, { type: 'DEEP_CLEAN_NOW' }, (res) => {
      if (res && res.stats) {
        updateStatsDisplay(res.stats);
      }
      setStatus('🧹 Purged ad iframes & background timers on page');
    });
  });

  btnSuspendCurrent.addEventListener('click', () => {
    if (!activeTab || !activeTab.id) return;
    ext.runtime.sendMessage({ type: 'SUSPEND_TAB_NOW', tabId: activeTab.id }, (res) => {
      if (res && res.ok) {
        window.close();
      } else {
        setStatus(res?.error || 'Cannot suspend this page');
      }
    });
  });

  btnSuspendAllWatchlist.addEventListener('click', () => {
    ext.runtime.sendMessage({ type: 'SUSPEND_ALL_WATCHLIST_TABS' }, (res) => {
      const count = res?.count || 0;
      setStatus(`❄️ Hibernated ${count} background watchlist tab(s)`);
      ext.storage.local.get(['lifetimeStats'], (d) => {
        if (d && d.lifetimeStats) {
          statSuspended.textContent = String(d.lifetimeStats.totalSuspendedTabs || 0);
        }
      });
    });
  });

  // Init
  ext.storage.local.get(DEFAULT_SETTINGS, (stored) => {
    currentSettings = { ...DEFAULT_SETTINGS, ...stored };
    ext.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      activeTab = tabs && tabs[0] ? tabs[0] : null;
      activeDomain = activeTab ? cleanHostname(activeTab.url) : '';
      renderSettingsUI();
      fetchTabStats();
    });
  });
})();
