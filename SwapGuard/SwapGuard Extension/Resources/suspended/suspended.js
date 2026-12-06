(function () {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const targetUrl = params.get('url') || '';
  const title = params.get('title') || 'Suspended Tab';
  const domain = params.get('domain') || '';
  const reason = params.get('reason') || 'auto';
  const ts = Number(params.get('ts')) || Date.now();

  const titleEl = document.getElementById('pageTitle');
  const urlEl = document.getElementById('pageUrl');
  const reasonEl = document.getElementById('suspendReason');
  const timeEl = document.getElementById('suspendedTime');
  const restoreBtn = document.getElementById('restoreBtn');
  const restoreCard = document.getElementById('restoreCard');

  document.title = `❄️ ${title}`;
  titleEl.textContent = title;
  urlEl.textContent = targetUrl || domain;

  if (reason === 'auto-watchlist') {
    reasonEl.textContent = `Auto-Suspended Watchlist Site (${domain})`;
  } else if (reason === 'bulk-watchlist') {
    reasonEl.textContent = 'Bulk Watchlist Hibernation';
  } else {
    reasonEl.textContent = 'Manually Hibernated Tab';
  }

  try {
    const d = new Date(ts);
    timeEl.textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (_) {}

  function restoreOriginalTab() {
    if (targetUrl && (targetUrl.startsWith('http://') || targetUrl.startsWith('https://'))) {
      window.location.replace(targetUrl);
    }
  }

  restoreBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    restoreOriginalTab();
  });

  restoreCard.addEventListener('click', () => {
    restoreOriginalTab();
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      restoreOriginalTab();
    }
  });
})();
