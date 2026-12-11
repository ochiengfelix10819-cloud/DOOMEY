// Language switch: English (default) and Swahili. The choice is remembered on this device only.
(function () {
  var KEY = 'doomey-lang';
  var D = window.DM_SW || {};
  var P = (window.DM_SW_PATTERNS || []).map(function (r) { return [new RegExp(r[0]), r[1]]; });
  var ATTRS = ['placeholder', 'aria-label', 'title'];
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1, CODE: 1 };
  var textRecs = [], attrRecs = [], seen = new WeakMap(), titleOrig = null;
  var lang = 'en';
  try { if (localStorage.getItem(KEY) === 'sw') lang = 'sw'; } catch (e) {}

  function norm(s) { return s.replace(/\s+/g, ' ').trim(); }
  function tr(s) {
    var n = norm(s);
    if (!n) return null;
    if (Object.prototype.hasOwnProperty.call(D, n)) return D[n];
    for (var i = 0; i < P.length; i++) if (P[i][0].test(n)) return n.replace(P[i][0], P[i][1]);
    return null;
  }
  function skipEl(el) { return !el || SKIP[el.nodeName] || (el.closest && el.closest('[data-no-translate]')); }

  function doText(node) {
    if (skipEl(node.parentNode)) return;
    var cur = node.nodeValue, rec = seen.get(node);
    if (rec && rec.t === cur) return;
    var t = tr(cur);
    if (t === null || t === norm(cur)) return;
    var lead = cur.match(/^\s*/)[0], trail = cur.match(/\s*$/)[0], out = lead + t + trail;
    rec = { n: node, o: cur, t: out }; seen.set(node, rec); textRecs.push(rec);
    node.nodeValue = out;
  }
  function doAttrs(el) {
    if (skipEl(el)) return;
    ATTRS.forEach(function (a) {
      var v = el.getAttribute && el.getAttribute(a);
      if (!v) return;
      var t = tr(v);
      if (t === null || t === v) return;
      attrRecs.push({ el: el, a: a, o: v, t: t });
      el.setAttribute(a, t);
    });
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 || skipEl(root)) return;
    doAttrs(root);
    for (var c = root.firstChild; c; c = c.nextSibling) walk(c);
  }
  function doTitle() {
    var t = tr(document.title);
    if (t !== null) { if (titleOrig === null) titleOrig = document.title; document.title = t; }
  }
  function restore() {
    textRecs.forEach(function (r) { if (r.n.nodeValue === r.t) r.n.nodeValue = r.o; seen.delete(r.n); });
    attrRecs.forEach(function (r) { if (r.el.getAttribute(r.a) === r.t) r.el.setAttribute(r.a, r.o); });
    textRecs = []; attrRecs = [];
    if (titleOrig !== null) { document.title = titleOrig; titleOrig = null; }
  }

  var observer = null;
  function startObserver() {
    if (observer || !window.MutationObserver) return;
    observer = new MutationObserver(function (list) {
      if (lang !== 'sw') return;
      list.forEach(function (m) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function apply() {
    document.documentElement.setAttribute('lang', lang === 'sw' ? 'sw' : 'en');
    if (lang === 'sw') { walk(document.body); doTitle(); startObserver(); } else { restore(); }
    var b = document.getElementById('langToggle');
    if (b) {
      b.textContent = lang === 'sw' ? 'EN' : 'SW';
      b.setAttribute('aria-label', lang === 'sw' ? 'Switch to English' : 'Badilisha hadi Kiswahili');
      b.setAttribute('title', lang === 'sw' ? 'Switch to English' : 'Badilisha hadi Kiswahili');
      b.setAttribute('data-no-translate', '');
    }
  }
  function build() {
    var host = document.querySelector('.nav-inner');
    if (host && !document.getElementById('langToggle')) {
      var b = document.createElement('button');
      b.type = 'button'; b.id = 'langToggle'; b.className = 'lang-toggle';
      b.addEventListener('click', function () {
        lang = lang === 'sw' ? 'en' : 'sw';
        try { localStorage.setItem(KEY, lang); } catch (e) {}
        apply();
      });
      var theme = document.getElementById('themeToggle');
      if (theme) host.insertBefore(b, theme); else host.appendChild(b);
    }
    apply();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
