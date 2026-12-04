'use strict';
// Used by the admin WhatsApp page. Shows whether things are set up, never the secrets themselves.
const w = require('./_lib/wa');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return w.json(res, 405, { error: 'Method not allowed' });
  if (!w.env('SUPABASE_URL') || !w.env('SUPABASE_SERVICE_ROLE_KEY')) return w.json(res, 500, { error: 'Not configured' });

  var token = String(req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) return w.json(res, 401, { error: 'Unauthorized' });
  var key = w.env('SUPABASE_SERVICE_ROLE_KEY');
  var headers = { apikey: key, Authorization: 'Bearer ' + token };
  var u;
  try { u = await fetch(w.env('SUPABASE_URL').replace(/\/$/, '') + '/auth/v1/user', { headers: headers }); }
  catch (e) { return w.json(res, 502, { error: 'Login service unreachable' }); }
  if (!u.ok) return w.json(res, 401, { error: 'Unauthorized' });
  var user = await u.json();
  if (!user || !w.isUuid(user.id)) return w.json(res, 401, { error: 'Unauthorized' });
  var pr = await w.sb('profiles?id=eq.' + user.id + '&select=role,is_suspended');
  var prof = pr.ok && pr.data && pr.data[0];
  if (!prof || prof.role !== 'admin' || prof.is_suspended) return w.json(res, 403, { error: 'Forbidden' });

  var has = function (n) { return !!w.env(n); };
  var out = {
    enabled: w.env('WHATSAPP_ENABLED') === 'true',
    configured: {
      access_token: has('WHATSAPP_ACCESS_TOKEN'), phone_number_id: has('WHATSAPP_PHONE_NUMBER_ID'),
      business_account_id: has('WHATSAPP_BUSINESS_ACCOUNT_ID'), verify_token: has('WHATSAPP_VERIFY_TOKEN'),
      app_secret: has('WHATSAPP_APP_SECRET'), internal_secret: has('WHATSAPP_INTERNAL_SECRET'), cron_secret: has('CRON_SECRET')
    },
    last7days: {}
  };
  var since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  var lg = await w.sb('whatsapp_log?created_at=gte.' + encodeURIComponent(since) + '&select=status&limit=1000');
  if (lg.ok && lg.data) lg.data.forEach(function (r) { out.last7days[r.status] = (out.last7days[r.status] || 0) + 1; });

  // Optional live check of the WhatsApp credentials: /api/whatsapp-health?check=meta
  var url = new URL(req.url, 'http://localhost');
  if (url.searchParams.get('check') === 'meta') {
    if (!out.configured.access_token || !out.configured.phone_number_id) out.meta = { ok: false, error: 'Credentials are not set' };
    else {
      try {
        var m = await fetch(w.graphBase() + '/' + w.env('WHATSAPP_PHONE_NUMBER_ID') + '?fields=display_phone_number,verified_name,quality_rating',
          { headers: { Authorization: 'Bearer ' + w.env('WHATSAPP_ACCESS_TOKEN') } });
        var mb = await m.json().catch(function () { return {}; });
        out.meta = m.ok ? { ok: true, display_phone_number: mb.display_phone_number, verified_name: mb.verified_name, quality_rating: mb.quality_rating }
                        : { ok: false, error: mb.error ? String(mb.error.code + ': ' + mb.error.message).slice(0, 200) : 'HTTP ' + m.status };
      } catch (e) { out.meta = { ok: false, error: 'Could not reach WhatsApp' }; }
    }
  }
  return w.json(res, 200, out);
};
