'use strict';
// Share link pages: /s/product/<id> and /s/fab/<id>. Shows a title, description and photo to WhatsApp, Facebook and
// search engines, then sends visitors to the real page. Only approved products and listed fabricators are shown.
const p = require('./_lib/pub');

module.exports = async function handler(req, res) {
  var url = new URL(req.url, 'http://localhost');
  var type = url.searchParams.get('t'), id = url.searchParams.get('id');
  function missing() {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=60');
    res.end(p.sharePage({ title: 'DOOMEY | Welders & Fabricators Marketplace in Kenya', description: 'Find skilled welders and metal fabricators in Kenya.', image: p.DEFAULT_IMAGE, shareUrl: p.SITE + '/', realUrl: p.SITE + '/explore.html' }));
  }
  if ((type !== 'product' && type !== 'fab') || !p.isUuid(id)) return missing();
  try {
    var page;
    if (type === 'product') {
      var rows = await p.get('products?id=eq.' + id + '&status=eq.approved&select=id,title,description,price_kes,fabricator_id,product_images(image_url,sort_order)');
      var prod = rows && rows[0];
      if (!prod) return missing();
      var fr = await p.get('fabricator_details?id=eq.' + prod.fabricator_id + '&select=business_name,town,county');
      var fab = fr && fr[0];
      var imgs = (prod.product_images || []).slice().sort(function (a, b) { return a.sort_order - b.sort_order; });
      var price = Number(prod.price_kes);
      var desc = 'KES ' + (isFinite(price) ? price.toLocaleString('en-US') : '') + (fab ? ' • ' + fab.business_name + ', ' + fab.town : '') + '. ' + (prod.description || '');
      page = { title: p.oneLine(prod.title, 90) + ' | DOOMEY', description: p.oneLine(desc, 200), image: p.httpsOnly(imgs[0] && imgs[0].image_url) || p.DEFAULT_IMAGE,
        shareUrl: p.SITE + '/s/product/' + id, realUrl: p.SITE + '/product.html?id=' + id };
    } else {
      var fr2 = await p.get('fabricator_details?id=eq.' + id + '&select=id,business_name,skills,county,town');
      var f = fr2 && fr2[0];
      if (!f || !f.business_name) return missing();
      var pr = await p.get('products?fabricator_id=eq.' + id + '&status=eq.approved&select=product_images(image_url,sort_order)&limit=1');
      var pim = pr && pr[0] && (pr[0].product_images || []).slice().sort(function (a, b) { return a.sort_order - b.sort_order; })[0];
      page = { title: p.oneLine(f.business_name, 90) + ' | DOOMEY', description: p.oneLine('Welding and fabrication in ' + f.town + ', ' + f.county + '. ' + (f.skills || ''), 200),
        image: p.httpsOnly(pim && pim.image_url) || p.DEFAULT_IMAGE, shareUrl: p.SITE + '/s/fab/' + id, realUrl: p.SITE + '/fabricator.html?id=' + id };
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400');
    res.end(p.sharePage(page));
  } catch (e) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Try again shortly.');
  }
};
