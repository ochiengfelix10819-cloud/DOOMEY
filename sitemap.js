'use strict';
// Lists approved products and listed fabricators for search engines. Served at /sitemap-items.xml
const p = require('./_lib/pub');

module.exports = async function handler(req, res) {
  try {
    var prods = await p.get('products?status=eq.approved&select=id&order=id&limit=1000');
    var fabs = await p.get('fabricator_details?business_name=not.is.null&select=id&order=id&limit=1000');
    var urls = [];
    (fabs || []).forEach(function (f) { if (p.isUuid(f.id)) urls.push(p.SITE + '/fabricator.html?id=' + f.id); });
    (prods || []).forEach(function (r) { if (p.isUuid(r.id)) urls.push(p.SITE + '/product.html?id=' + r.id); });
    var xml = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
      + urls.map(function (u) { return '<url><loc>' + p.esc(u) + '</loc></url>'; }).join('') + '</urlset>';
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.end(xml);
  } catch (e) {
    res.statusCode = 502; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Try again shortly.');
  }
};
