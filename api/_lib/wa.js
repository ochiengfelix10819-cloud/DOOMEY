'use strict';
// Shared helpers for the DOOMEY WhatsApp functions.
// Secrets are read from Vercel environment variables only. Nothing here is ever sent to the browser.
const crypto = require('crypto');

function env(name) { return process.env[name] || ''; }
function graphBase() { return (env('WHATSAPP_API_BASE') || 'https://graph.facebook.com/v21.0').replace(/\/$/, ''); }
function isUuid(v) { return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function safeEqual(a, b) {
  var x = Buffer.from(String(a)), y = Buffer.from(String(b));
  if (x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

// Reads the raw request body (needed for the Meta signature check).
function readRawBody(req, limit) {
  limit = limit || 200000;
  return new Promise(function (resolve, reject) {
    var size = 0, chunks = [];
    req.on('data', function (c) {
      size += c.length;
      if (size > limit) { reject(new Error('Body too large')); return; }
      chunks.push(c);
    });
    req.on('end', function () { resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}

// Supabase REST with the service key (server side only).
async function sb(path, opts) {
  opts = opts || {};
  var key = env('SUPABASE_SERVICE_ROLE_KEY');
  var headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.indexOf('sb_') !== 0) headers.Authorization = 'Bearer ' + key;
  Object.assign(headers, opts.headers || {});
  var res = await fetch(env('SUPABASE_URL').replace(/\/$/, '') + '/rest/v1/' + path, {
    method: opts.method || 'GET', headers: headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body)
  });
  var text = await res.text(), data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  return { ok: res.ok, status: res.status, data: data };
}

// Which kind of WhatsApp message is this in-app notification? Anything else is not sent.
function classify(n) {
  var m = String(n.message || '');
  if (/^New message from /.test(m)) return 'enquiry';
  if (/^New quotation request: /.test(m)) return 'quotation_request';
  if (/^You received a quote for /.test(m)) return 'quotation_ready';
  if (/^New order received: /.test(m)) return 'order_new';
  if (/^Your order ".*" is now /.test(m)) return 'order_status';
  return null;
}

// WhatsApp template variables cannot contain new lines, tabs or long runs of spaces.
function cleanParam(text) {
  return String(text || '').replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim().slice(0, 200);
}

// Returns 2547XXXXXXXX / 2541XXXXXXXX or null.
function normalizeKenyanMobile(raw) {
  var d = String(raw || '').replace(/\D/g, '');
  if (d.indexOf('254') === 0) { /* ok */ }
  else if (d.indexOf('0') === 0) d = '254' + d.slice(1);
  else if (d.length === 9) d = '254' + d;
  return /^254[17][0-9]{8}$/.test(d) ? d : null;
}

function shortError(code, msg) {
  return String((code ? code + ': ' : '') + (msg || 'Unknown error')).replace(/[\r\n]+/g, ' ').slice(0, 280);
}

var RETRYABLE_CODES = [130429, 131016, 131000, 133004, 133016];

// One call to the WhatsApp Cloud API. Never throws.
async function callCloudApi(to, templateName, language, text) {
  try {
    var res = await fetch(graphBase() + '/' + env('WHATSAPP_PHONE_NUMBER_ID') + '/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env('WHATSAPP_ACCESS_TOKEN'), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', to: to, type: 'template',
        template: { name: templateName, language: { code: language }, components: [{ type: 'body', parameters: [{ type: 'text', text: cleanParam(text) }] }] }
      })
    });
    var body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    if (res.ok && body && body.messages && body.messages[0] && body.messages[0].id) {
      return { ok: true, id: body.messages[0].id };
    }
    var err = (body && body.error) || {};
    var retryable = res.status >= 500 || res.status === 429 || RETRYABLE_CODES.indexOf(err.code) !== -1;
    return { ok: false, retryable: retryable, error: shortError(err.code, err.message || ('HTTP ' + res.status)) };
  } catch (e) {
    return { ok: false, retryable: true, error: shortError(null, 'Network error') };
  }
}

async function patchLog(id, fields) {
  fields.updated_at = new Date().toISOString();
  return sb('whatsapp_log?id=eq.' + id, { method: 'PATCH', body: fields });
}

async function finish(log, status, reason) {
  await patchLog(log.id, { status: status, skip_reason: reason || null });
  return { status: status, reason: reason || null };
}

// Decide whether and where to send. Returns { skip: reason } or { tmpl, to }.
async function prepare(log, n) {
  var tr = await sb('whatsapp_templates?kind=eq.' + encodeURIComponent(log.kind) + '&select=template_name,language,status,enabled');
  var tmpl = tr.ok && tr.data && tr.data[0];
  if (!tmpl) return { skip: 'no_template' };
  if (!tmpl.enabled) return { skip: 'kind_disabled' };
  if (tmpl.status !== 'approved') return { skip: 'template_not_approved' };

  var pr = await sb('profiles?id=eq.' + n.user_id + '&select=role,phone,whatsapp_opt_in,is_suspended');
  var prof = pr.ok && pr.data && pr.data[0];
  if (!prof) return { skip: 'no_recipient' };
  if (prof.is_suspended) return { skip: 'suspended' };
  if (!prof.whatsapp_opt_in) return { skip: 'no_consent' };

  var raw = prof.phone;
  if (prof.role === 'fabricator') {
    var cr = await sb('fabricator_contacts?id=eq.' + n.user_id + '&select=whatsapp');
    raw = (cr.ok && cr.data && cr.data[0] && cr.data[0].whatsapp) || prof.phone;
  }
  var to = normalizeKenyanMobile(raw);
  if (!to) return { skip: 'bad_number' };

  var since = new Date(Date.now() - 3600 * 1000).toISOString();
  var rl = await sb('whatsapp_log?user_id=eq.' + n.user_id + '&id=neq.' + log.id + '&created_at=gte.' + encodeURIComponent(since) +
    '&status=in.(queued,sent,delivered,read)&select=id&limit=10');
  if (rl.ok && rl.data && rl.data.length >= 10) return { skip: 'rate_limited' };

  return { tmpl: tmpl, to: to };
}

// Send with up to 3 quick attempts for temporary errors. Failures are logged, never hidden.
async function deliver(log, n, prep) {
  var delay = parseInt(env('WHATSAPP_RETRY_DELAY_MS') || '700', 10);
  var attempts = log.attempts || 0, last = null;
  for (var i = 0; i < 3; i++) {
    attempts++;
    last = await callCloudApi(prep.to, prep.tmpl.template_name, prep.tmpl.language, n.message);
    if (last.ok || !last.retryable) break;
    if (i < 2) await sleep(delay * Math.pow(2, i));
  }
  if (last.ok) {
    await patchLog(log.id, { status: 'sent', wa_message_id: last.id, attempts: attempts, error: null, next_retry_at: null, template_name: prep.tmpl.template_name, skip_reason: null });
    return { status: 'sent' };
  }
  var again = last.retryable && attempts < 5;
  await patchLog(log.id, {
    status: 'failed', attempts: attempts, error: last.error, template_name: prep.tmpl.template_name,
    next_retry_at: again ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null
  });
  return { status: 'failed', retry: again };
}

async function processLog(log, n) {
  if (env('WHATSAPP_ENABLED') !== 'true') return finish(log, 'skipped', 'disabled');
  if (!env('WHATSAPP_ACCESS_TOKEN') || !env('WHATSAPP_PHONE_NUMBER_ID')) return finish(log, 'skipped', 'not_configured');
  var prep = await prepare(log, n);
  if (prep.skip) return finish(log, 'skipped', prep.skip);
  return deliver(log, n, prep);
}

module.exports = {
  env: env, graphBase: graphBase, isUuid: isUuid, safeEqual: safeEqual, json: json, readRawBody: readRawBody,
  sb: sb, classify: classify, cleanParam: cleanParam, normalizeKenyanMobile: normalizeKenyanMobile,
  callCloudApi: callCloudApi, patchLog: patchLog, finish: finish, prepare: prepare, deliver: deliver, processLog: processLog
};
