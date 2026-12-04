'use strict';
// Run once a day by Vercel Cron. Retries messages that failed because of a temporary problem.
const w = require('./_lib/wa');

module.exports = async function handler(req, res) {
  var secret = w.env('CRON_SECRET');
  var auth = String(req.headers.authorization || '');
  if (!secret || !w.safeEqual(auth, 'Bearer ' + secret)) return w.json(res, 401, { error: 'Unauthorized' });
  if (!w.env('SUPABASE_URL') || !w.env('SUPABASE_SERVICE_ROLE_KEY')) return w.json(res, 500, { error: 'Not configured' });
  if (w.env('WHATSAPP_ENABLED') !== 'true') return w.json(res, 200, { status: 'disabled' });

  var now = new Date().toISOString();
  var dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  var q = await w.sb('whatsapp_log?status=eq.failed&attempts=lt.5&next_retry_at=lte.' + encodeURIComponent(now) +
    '&created_at=gte.' + encodeURIComponent(dayAgo) + '&select=*&order=created_at.asc&limit=20');
  if (!q.ok) return w.json(res, 500, { error: 'Could not read log' });

  var summary = { tried: 0, sent: 0, failed: 0, skipped: 0 };
  for (var i = 0; i < q.data.length; i++) {
    var log = q.data[i];
    var nr = await w.sb('notifications?id=eq.' + log.notification_id + '&select=id,user_id,message,link');
    var n = nr.ok && nr.data && nr.data[0];
    summary.tried++;
    if (!n) { await w.finish(log, 'skipped', 'notification_gone'); summary.skipped++; continue; }
    var prep = await w.prepare(log, n);
    if (prep.skip) { await w.finish(log, 'skipped', prep.skip); summary.skipped++; continue; }
    var out = await w.deliver(log, n, prep);
    if (out.status === 'sent') summary.sent++; else summary.failed++;
  }
  return w.json(res, 200, summary);
};
