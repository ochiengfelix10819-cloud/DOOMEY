'use strict';
// Called by a Supabase Database Webhook each time a row is added to "notifications".
// It decides whether the event should also go out on WhatsApp, and sends it through the official Cloud API.
const w = require('./_lib/wa');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return w.json(res, 405, { error: 'Method not allowed' });

  var secret = w.env('WHATSAPP_INTERNAL_SECRET');
  if (!secret || !w.safeEqual(req.headers['x-doomey-secret'] || '', secret)) {
    return w.json(res, 401, { error: 'Unauthorized' });
  }
  if (!w.env('SUPABASE_URL') || !w.env('SUPABASE_SERVICE_ROLE_KEY')) return w.json(res, 500, { error: 'Not configured' });

  var body;
  try { body = JSON.parse((await w.readRawBody(req)).toString('utf8')); }
  catch (e) { return w.json(res, 400, { error: 'Bad request' }); }

  var n = body && body.record;
  if (!body || body.type !== 'INSERT' || body.table !== 'notifications' || !n || !w.isUuid(n.id) || !w.isUuid(n.user_id)) {
    return w.json(res, 400, { error: 'Bad payload' });
  }

  var kind = w.classify(n);
  if (!kind) return w.json(res, 200, { status: 'ignored' });

  // One log row per notification. The unique key stops the same event being sent twice.
  var ins = await w.sb('whatsapp_log', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { notification_id: n.id, user_id: n.user_id, kind: kind } });
  if (ins.status === 409) return w.json(res, 200, { status: 'duplicate' });
  if (!ins.ok || !ins.data || !ins.data[0]) return w.json(res, 500, { error: 'Could not log' });

  var out = await w.processLog(ins.data[0], n);
  return w.json(res, 200, out);
};
