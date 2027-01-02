/* Inactivity logout for every signed-in page.
   The server is the authority (backend/sessions.js); this reports real user
   activity, shows one "Session Expired" notice and clears the browser. */
(function () {
  'use strict';
  var KEYS = ['ams_token', 'ams_role', 'ams_user', 'ams_name', 'ams_chat_unlock_token', 'ams_agent_sec_unlocked',
    'ms_token', 'ms_role', 'ms_user', 'ms_name', 'gx_chat_unlock_token', 'gx_agent_sec_unlocked'];
  function read(s, k) { try { return s.getItem(k); } catch (e) { return null; } }
  var token = read(sessionStorage, 'ams_token') || read(localStorage, 'ams_token');
  if (!token) return;

  var loginPage = /^\/payment/.test(location.pathname) ? '/payment-login'
    : /^\/panel-sharing/.test(location.pathname) ? '/panel-sharing-login' : '/panel-login';
  var sid = '';
  try { sid = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sid || ''; } catch (e) {}
  var ACT = 'ams_act_' + sid;          // last activity, shared by all tabs of this login
  var ENDED = 'ams_ended_' + sid;      // tells the other tabs the session timed out
  var idleMs = 20 * 60 * 1000;
  var done = false, lastMark = 0, lastSent = 0;

  function clearAuth() {
    /* never remove a newer login made in another tab */
    var stored = read(localStorage, 'ams_token');
    var newer = stored && stored !== token;
    KEYS.forEach(function (k) {
      try { sessionStorage.removeItem(k); } catch (e) {}
      if (!newer) { try { localStorage.removeItem(k); } catch (e) {} }
    });
    try { localStorage.removeItem(ACT); } catch (e) {}
  }
  function api(method, path) {
    return fetch('/api' + path, { method: method, keepalive: true, headers: { Authorization: 'Bearer ' + token } });
  }
  function toLogin() { location.replace(loginPage); }
  function leave() { if (done) return; done = true; clearAuth(); toLogin(); }   // silent

  function showNotice(brand) {
    var d = document.createElement('div');
    d.id = 'amsExpired';
    d.setAttribute('role', 'alertdialog');
    d.setAttribute('aria-modal', 'true');
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(8,14,12,.72);visibility:visible';
    d.innerHTML = '<div style="width:100%;max-width:380px;background:#fff;color:#1c2623;border-radius:22px;padding:28px 26px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.4);font-family:Inter,Segoe UI,Arial,sans-serif">'
      + '<div data-brand style="font-size:12px;font-weight:800;letter-spacing:2px;color:#0f8a66;margin-bottom:10px"></div>'
      + '<h2 style="margin:0 0 10px;font-size:21px;color:#1c2623">Session Expired</h2>'
      + '<p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#55645f">Your session has expired due to inactivity. Please log in again to continue using the panel.</p>'
      + '<button type="button" style="min-width:120px;padding:11px 28px;border:0;border-radius:12px;background:#0f8a66;color:#fff;font-size:14px;font-weight:700;cursor:pointer">OK</button></div>';
    d.querySelector('[data-brand]').textContent = brand;
    var ok = d.querySelector('button');
    ok.addEventListener('click', function () { d.remove(); toLogin(); });
    (document.body || document.documentElement).appendChild(d);
    ok.focus();
  }

  function expire() {
    if (done) return;
    done = true;
    try { localStorage.setItem(ENDED, '1'); } catch (e) {}
    api('POST', '/logout').catch(function () {});   // invalidate on the server first
    clearAuth();                                    // closing the browser now cannot restore it
    window.alert = function () {};
    fetch('/api/branding/public').then(function (r) { return r.json(); })
      .then(function (b) { return b && b.general && b.general.panelName; })
      .catch(function () {})
      .then(function (name) { showNotice(name || 'NEXORA TECHNOLOGY'); });
  }

  function lastActivity() { return parseInt(read(localStorage, ACT) || '0', 10); }
  function idleFor() { var t = lastActivity(); return t ? Date.now() - t : 0; }
  function mark(now) { lastMark = now; try { localStorage.setItem(ACT, String(now)); } catch (e) {} }
  /* The server refused the token: explain only if this page sat idle. */
  function rejected() { if (idleFor() >= idleMs - 60000) expire(); else leave(); }
  window.AMSSession = { rejected: rejected };

  function check() {
    if (done) return;
    if (idleFor() >= idleMs) return expire();
    if (!read(sessionStorage, 'ams_token') && !read(localStorage, 'ams_token')) leave();   // signed out elsewhere
  }
  function activity(e) {
    if (done || (e && e.isTrusted === false)) return;
    if (idleFor() >= idleMs) return expire();       // woke up after too long
    var now = Date.now();
    if (now - lastMark < 1000) return;
    mark(now);
    if (now - lastSent < 30000) return;
    lastSent = now;
    api('POST', '/session/activity').then(function (r) { if (r.status === 401) rejected(); }).catch(function () {});
  }
  function verify() {
    if (done) return;
    api('GET', '/session').then(function (r) {
      if (r.status === 401) return rejected();
      return r.json().then(function (j) { if (j && j.idle_ms) idleMs = j.idle_ms; });
    }).catch(function () {});
  }

  /* Reopened after too long: stay signed out, no popup. */
  if (lastActivity() && idleFor() >= idleMs) { api('POST', '/logout').catch(function () {}); leave(); return; }
  if (!lastActivity()) mark(Date.now());
  try {
    Object.keys(localStorage).forEach(function (k) {
      if ((k.indexOf('ams_act_') === 0 && k !== ACT) && Date.now() - parseInt(localStorage.getItem(k), 10) > 3600000) localStorage.removeItem(k);
      if (k.indexOf('ams_ended_') === 0 && k !== ENDED) localStorage.removeItem(k);
    });
  } catch (e) {}

  ['mousemove', 'mousedown', 'click', 'keydown', 'wheel', 'scroll', 'touchstart', 'pointerdown'].forEach(function (n) {
    document.addEventListener(n, activity, { passive: true, capture: true });
  });
  window.addEventListener('popstate', activity);
  window.addEventListener('storage', function (e) { if (e.key === ENDED && e.newValue) expire(); });
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { check(); verify(); } });
  /* Back/forward cache must not bring back a signed-out page. */
  window.addEventListener('pageshow', function (e) { if (e.persisted) { check(); verify(); } });
  setInterval(check, 5000);
  setInterval(verify, 60000);
  verify();
})();
