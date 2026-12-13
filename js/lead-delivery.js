// Reliable lead delivery for HOORVIA.store bid form (Phase 2A preparation patch)
// Guarantees: WhatsApp always opens; lead POST gets bounded wait + persistent
// retry queue; duplicates prevented by idempotency key; failures never silent.
(function () {
  'use strict';
  var ENDPOINT = 'https://leads.hoorvia.store/webhook/lead-intake';
  var QUEUE_KEY = 'hoorvia_lead_queue_v1';
  var BOUNDED_WAIT_MS = 1200;      // max delay before WhatsApp opens
  var MAX_ATTEMPTS = 12;           // across page loads, exponential backoff
  var MAX_AGE_MS = 7 * 24 * 3600e3;

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'lead-' + Date.now() + '-' + Math.random().toString(36).slice(2, 12);
  }
  function loadQueue() {
    try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveQueue(q) {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch (e) { /* storage full/blocked: lead still goes via WhatsApp */ }
  }
  function enqueue(payload) {
    var q = loadQueue();
    if (!q.some(function (i) { return i.payload.idempotency_key === payload.idempotency_key; })) {
      q.push({ payload: payload, attempts: 0, next_at: 0, created_at: Date.now() });
      saveQueue(q);
    }
  }
  function postOnce(payload) {
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 4000) : null;
    return fetch(ENDPOINT, {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json().catch(function () { return { ok: true }; });
    }).catch(function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function flushQueue() {
    var q = loadQueue(), now = Date.now(), changed = false;
    q = q.filter(function (i) { return now - i.created_at < MAX_AGE_MS || i.attempts < MAX_ATTEMPTS; });
    var due = q.filter(function (i) { return i.next_at <= now && i.attempts < MAX_ATTEMPTS; });
    due.forEach(function (item) {
      item.attempts += 1; changed = true;
      postOnce(item.payload).then(function () {
        saveQueue(loadQueue().filter(function (i) {
          return i.payload.idempotency_key !== item.payload.idempotency_key;
        }));
      }).catch(function (err) {
        // Failure is logged and retained for retry — never silently discarded.
        if (window.console) console.warn('[hoorvia-lead] delivery failed, will retry', err && err.message);
        var q2 = loadQueue();
        q2.forEach(function (i) {
          if (i.payload.idempotency_key === item.payload.idempotency_key) {
            i.attempts = item.attempts;
            i.next_at = Date.now() + Math.min(3600e3, 30000 * Math.pow(2, item.attempts));
            i.last_error = String(err && err.message || err);
          }
        });
        saveQueue(q2);
      });
    });
    if (changed) saveQueue(q);
  }

  // Main entry: record lead reliably, then ALWAYS open WhatsApp.
  window.hoorviaRecordLead = function (payload, openWhatsApp) {
    payload.idempotency_key = payload.idempotency_key || uuid();
    enqueue(payload); // persist FIRST: even a crash after this keeps the lead
    var opened = false;
    var open = function () { if (!opened) { opened = true; openWhatsApp(); } };
    var bounded = new Promise(function (resolve) { setTimeout(resolve, BOUNDED_WAIT_MS); });
    Promise.race([postOnce(payload).then(function () {
      saveQueue(loadQueue().filter(function (i) {
        return i.payload.idempotency_key !== payload.idempotency_key;
      }));
    }).catch(function (err) {
      if (window.console) console.warn('[hoorvia-lead] first delivery failed, queued for retry', err && err.message);
    }), bounded]).then(open, open);
    setTimeout(open, BOUNDED_WAIT_MS + 300); // hard guarantee
  };

  // Retry queued leads on every page load.
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', flushQueue);
  else flushQueue();
})();
