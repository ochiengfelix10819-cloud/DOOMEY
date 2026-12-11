'use strict';
// Reads PUBLIC data only, with the same public key the website uses, so database rules (RLS) still apply.
const SITE = 'https://doomey.vercel.app';
const SB_URL = 'https://qgkvfxaubkfbtwlogvzy.supabase.co';
const SB_KEY = 'sb_publishable_dZrRrZw4V3HKUc4uoh3WsQ_yZQXKWLd';
const DEFAULT_IMAGE = SITE + '/images/categories/gates-and-doors.jpg';

function isUuid(v) { return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v); }
function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function oneLine(v, max) { var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); return s.length > max ? s.slice(0, max - 1) + '…' : s; }
function httpsOnly(u) { return typeof u === 'string' && /^https:\/\//i.test(u) ? u : null; }

async function get(path, baseUrl, key, fetchFn) {
  var f = fetchFn || fetch;
  var r = await f((baseUrl || SB_URL) + '/rest/v1/' + path, { headers: { apikey: key || SB_KEY, Authorization: 'Bearer ' + (key || SB_KEY) } });
  if (!r.ok) throw new Error('db ' + r.status);
  return r.json();
}

function sharePage(o) {
  var title = esc(o.title), desc = esc(o.description), img = esc(o.image), shareUrl = esc(o.shareUrl), real = esc(o.realUrl);
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>' + title + '</title><meta name="description" content="' + desc + '">'
    + '<link rel="canonical" href="' + real + '">'
    + '<meta property="og:type" content="website"><meta property="og:site_name" content="DOOMEY">'
    + '<meta property="og:title" content="' + title + '"><meta property="og:description" content="' + desc + '">'
    + '<meta property="og:url" content="' + shareUrl + '"><meta property="og:image" content="' + img + '">'
    + '<meta name="twitter:card" content="summary_large_image">'
    + '<meta http-equiv="refresh" content="0;url=' + real + '"></head>'
    + '<body><p><a href="' + real + '">Open on DOOMEY</a></p><script>location.replace(' + JSON.stringify(o.realUrl).replace(/</g, '\\u003c') + ');</script></body></html>';
}

module.exports = { SITE, SB_URL, SB_KEY, DEFAULT_IMAGE, isUuid, esc, oneLine, httpsOnly, get, sharePage };
