'use strict';
// Meta calls this address: once to verify it (GET), then for delivery receipts and replies (POST).
const crypto = require('crypto');
const w = require('./_lib/wa');

var ORDER = { queued: 0, sent: 1, delivered: 2, read: 3 };
var STOP_WORDS = ['STOP', 'STOP ALL', 'UNSUBSCRIBE', 'CANCEL', 'OPT OUT', 'OPTOUT'];

module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    var url = new URL(req.url, 'http://localhost');
    var token = w.env('WHATSAPP_VERIFY_TOKEN');
    if (token && url.searchParams.get('hub.mode') === 'subscribe' && w.safeEqual(url.searchParams.get('hub.verify_token') || '', token)) {
      res.statusCode = 200; res.setHeader('Content-Type', 'text/plain');
      return res.end(String(url.searchParams.get('hub.challenge') || ''));
    }
    return w.json(res, 403, { error: 'Forbidden' });
  }
  if (req.method !== 'POST') return w.json(res, 405, { error: 'Method not allowed' });

  var appSecret = w.env('WHATSAPP_APP_SECRET');
  if (!appSecret) return w.json(res, 500, { error: 'Not configured' });

  var raw;
  try { raw = await w.readRawBody(req); } catch (e) { return w.json(res, 413, { error: 'Too large' }); }

  // Reject anything that Meta did not sign.
  var sig = String(req.headers['x-hub-signature-256'] || '');
  var expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(raw).digest('hex');
  if (!w.safeEqual(sig, expected)) return w.json(res, 401, { error: 'Bad signature' });

  var body;
  try { body = JSON.parse(raw.toString('utf8')); } catch (e) { return w.json(res, 400, { error: 'Bad request' }); }
  if (!w.env('SUPABASE_URL') || !w.env('SUPABASE_SERVICE_ROLE_KEY')) return w.json(res, 500, { error: 'Not configured' });

  var updated = 0, optedOut = 0;
  var entries = (body && body.entry) || [];
  for (var i = 0; i < entries.length; i++) {
    var changes = entries[i].changes || [];
    for (var j = 0; j < changes.length; j++) {
      var v = changes[j].value || {};

      var statuses = v.statuses || [];
      for (var s = 0; s < statuses.length; s++) {
        var st = statuses[s];
        if (!st || typeof st.id !== 'string') continue;
        var status = st.status;
        if (['sent', 'delivered', 'read', 'failed'].indexOf(status) === -1) continue;
        var from;
        if (status === 'failed') from = 'queued,sent';
        else from = Object.keys(ORDER).filter(function (k) { return ORDER[k] < ORDER[status]; }).join(',');
        var fields = { status: status, updated_at: new Date().toISOString() };
        if (status === 'failed') {
          var e0 = st.errors && st.errors[0];
          fields.error = e0 ? String((e0.code ? e0.code + ': ' : '') + (e0.title || e0.message || 'Failed')).slice(0, 280) : 'Failed';
        }
        var r = await w.sb('whatsapp_log?wa_message_id=eq.' + encodeURIComponent(st.id) + '&status=in.(' + from + ')',
          { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: fields });
        if (r.ok && r.data && r.data.length) updated += r.data.length;
      }

      var msgs = v.messages || [];
      for (var m = 0; m < msgs.length; m++) {
        var msg = msgs[m];
        var text = msg && msg.type === 'text' && msg.text && typeof msg.text.body === 'string' ? msg.text.body.trim().toUpperCase() : '';
        if (text && STOP_WORDS.indexOf(text) !== -1 && typeof msg.from === 'string') {
          var o = await w.sb('rpc/whatsapp_opt_out', { method: 'POST', body: { phone_in: msg.from } });
          if (o.ok && typeof o.data === 'number') optedOut += o.data;
        }
      }
    }
  }
  // Always answer 200 quickly so Meta does not keep re-sending.
  return w.json(res, 200, { ok: true, updated: updated, opted_out: optedOut });
};
