// DOOMEY visitor statistics (PostHog, EU cloud). Loaded only on public pages.
// Starts only after the visitor accepts. Never runs on login, orders, messages or dashboards.
(function () {
  var KEY = 'phc_uscS7gcqpBAVLfVuVFouPTUJfjkoTPkrv4kZH8GK5VnE'; // public project key: it can only send events
  var API_HOST = 'https://eu.i.posthog.com';
  var ASSETS = 'https://eu-assets.i.posthog.com';
  var STORE = 'doomey-analytics';

  function get() { try { return localStorage.getItem(STORE); } catch (e) { return null; } }
  function set(v) { try { localStorage.setItem(STORE, v); } catch (e) {} }

  // Respect browser privacy signals: no banner, nothing loads.
  var dnt = navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;

  var GTM_ID = 'GTM-TM8W4DLB';
  var gtmStarted = false;
  function startGoogle() {
    if (gtmStarted || dnt) return;
    gtmStarted = true;
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    var g = document.createElement('script');
    g.async = true;
    g.src = 'https://www.googletagmanager.com/gtm.js?id=' + GTM_ID;
    document.head.appendChild(g);
  }

  var started = false;
  function start() {
    if (started || dnt) return;
    started = true;
    startGoogle();
    var s = document.createElement('script');
    s.async = true;
    s.src = ASSETS + '/static/array.js';
    s.onload = function () {
      if (!window.posthog || !window.posthog.init) return;
      window.posthog.init(KEY, {
        api_host: API_HOST,
        ui_host: 'https://eu.posthog.com',
        person_profiles: 'identified_only',
        persistence: 'localStorage',
        capture_pageview: true,
        autocapture: true,
        disable_session_recording: true,
        disable_surveys: true,
        capture_heatmaps: false,
        respect_dnt: true,
        mask_all_text: false,
        mask_all_element_attributes: false
      });
    };
    document.head.appendChild(s);
  }

  function stop() {
    try { if (window.posthog && window.posthog.opt_out_capturing) window.posthog.opt_out_capturing(); } catch (e) {}
    try { localStorage.removeItem('ph_' + KEY + '_posthog'); } catch (e) {}
  }

  function closeBanner() {
    var b = document.getElementById('dmAnalytics');
    if (b && b.parentNode) b.parentNode.removeChild(b);
  }

  function showBanner() {
    if (document.getElementById('dmAnalytics')) return;
    var b = document.createElement('div');
    b.id = 'dmAnalytics'; b.className = 'an-banner';
    b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', 'Visitor statistics');
    var p = document.createElement('p');
    p.textContent = 'We would like to count visits and see which pages are used, so we can improve DOOMEY. It runs only on public pages, never on login, orders or messages. ';
    var a = document.createElement('a'); a.href = 'privacy.html'; a.textContent = 'Read more';
    p.appendChild(a);
    var row = document.createElement('div'); row.className = 'an-actions';
    var no = document.createElement('button'); no.type = 'button'; no.className = 'an-btn an-no'; no.textContent = 'Decline';
    var yes = document.createElement('button'); yes.type = 'button'; yes.className = 'an-btn an-yes'; yes.textContent = 'Accept';
    no.addEventListener('click', function () { set('no'); stop(); closeBanner(); });
    yes.addEventListener('click', function () { set('yes'); closeBanner(); start(); });
    row.appendChild(no); row.appendChild(yes);
    b.appendChild(p); b.appendChild(row);
    document.body.appendChild(b);
  }

  // Lets the privacy page reopen the choice.
  window.dmAnalyticsChoice = function () {
    try { localStorage.removeItem(STORE); } catch (e) {}
    stop(); showBanner();
  };

  function init() {
    if (dnt) return;
    var c = get();
    if (c === 'yes') start();
    else if (c !== 'no') showBanner();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
