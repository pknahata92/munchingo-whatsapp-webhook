'use strict';
// Label guide answers the question people search (Prashant, 27 Nov 2026) and product pages tell Google the shipping.
// Search Console: "which biscuits are not made from maida?" showed the guide ~9th with 0 clicks; the guide had
// 198 views and 1 click in 3 months. Merchant listings flagged missing shippingDetails on the product pages.
// Static check only: no scripts run, no network.
//   SITE_DIR=<absolute path to website> node scripts/website-label-guide-test.js
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch (e) { console.log('jsdom is not installed: run  npm install --no-save jsdom@24'); process.exit(1); }
const fs = require('fs'), path = require('path');
const { NCR_PREFIXES } = require('../utils/deliveryArea');
const SITE = process.env.SITE_DIR || path.resolve(__dirname, '../../../munchingo-website');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const doc = (f) => new JSDOM(read(f)).window.document;
const ld = (d) => [...d.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)).flatMap((j) => j['@graph'] || [j]);

// Approved by Prashant, 27 Nov 2026 (exact words)
const TITLE = 'Which Biscuits Are Not Made From Maida? How to Check';
const DESC = 'Read the ingredient list, not the front of the pack: if it says refined wheat flour, wheat flour or maida anywhere, it has maida. A one-minute check.';
const H1 = 'Which biscuits are not made from maida?';
const SHORT = 'Short answer: the ones whose ingredient list never says refined wheat flour, wheat flour or maida. Atta on the front, or even atta as the first ingredient, is not enough: some atta biscuits still add maida further down. Here is how to check any pack in a minute.';
const QA = [
  ['Which biscuit has no maida and no added sugar?',
    'Read the list for both: no refined wheat flour, wheat flour or maida anywhere, and no sugar, jaggery or glucose. Packs that say "no added sugar" usually use a sweetener such as maltitol, and the label names it. Ours that fits both: Atta Sugar-Lite, no added sugar, sweetened with maltitol (too much may have a laxative effect).'],
  ['Which biscuits contain palm oil?',
    'Look at the fat. Palm oil, palmolein, edible vegetable oil (palm), vegetable fat and vanaspati all point to it. Our palm oil guide lists every name it hides under.'],
];

// 1. the label guide: title, snippet, heading, short answer first, no date, two questions
const F = 'maida-free-cookies-guide.html';
const d = doc(F);
const meta = (sel) => (d.querySelector(sel) || { getAttribute: () => null }).getAttribute('content');
ok(norm(d.title) === TITLE, 'title is the approved question (got "' + norm(d.title) + '")');
ok(TITLE.length <= 60, 'title fits in 60 characters');
for (const sel of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) ok(meta(sel) === TITLE, sel + ' matches the title');
for (const sel of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) ok(meta(sel) === DESC, sel + ' is the approved snippet (got "' + meta(sel) + '")');
ok(DESC.length <= 160, 'snippet fits in 160 characters');
ok((d.querySelector('link[rel="canonical"]') || {}).href === 'https://munchingo.com/maida-free-cookies-guide', 'address unchanged (canonical)');
ok(norm((d.querySelector('h1') || {}).textContent) === H1, 'heading is the question (got "' + norm((d.querySelector('h1') || {}).textContent) + '")');
ok(d.querySelectorAll('h1').length === 1, 'one main heading');
const art = d.querySelector('article.pg-article');
const ps = [...art.querySelectorAll(':scope > p')];
ok(norm(ps[0] && ps[0].textContent) === 'By Prashant Nahata, Munchingo', 'byline has no date (got "' + norm(ps[0] && ps[0].textContent) + '")');
ok(norm(ps[1] && ps[1].textContent) === SHORT, 'the short answer comes right after the byline, word for word');
ok(!/last reviewed/i.test(read(F)), 'no "Last reviewed" date anywhere');
ok(!/\b20\d\d\b/.test(norm(art.textContent)), 'no year in the article text (evergreen)');
const h2s = [...art.querySelectorAll('h2')].map((h) => norm(h.textContent));
const qi = h2s.indexOf('Questions people ask');
ok(qi >= 0 && qi < h2s.indexOf("Don't take our word for it"), '"Questions people ask" sits before "Don\'t take our word for it"');
const h3s = [...art.querySelectorAll('h3')];
QA.forEach(([q, a], i) => {
  const h = h3s[i];
  ok(h && norm(h.textContent) === q, 'question ' + (i + 1) + ' reads "' + q + '"');
  const p = h && h.nextElementSibling;
  ok(p && p.tagName === 'P' && norm(p.textContent) === a, 'answer ' + (i + 1) + ' is word for word (got "' + norm(p && p.textContent) + '")');
});
const ans = (i) => h3s[i] && h3s[i].nextElementSibling;
ok(ans(0) && [...ans(0).querySelectorAll('a')].some((a) => a.getAttribute('href') === 'atta-lite-sugar.html' && norm(a.textContent) === 'Atta Sugar-Lite'), 'Sugar-Lite answer links to the Sugar-Lite page');
ok(ans(0) && /laxative effect/.test(ans(0).textContent), 'Sugar-Lite answer carries the polyol warning');
ok(ans(1) && [...ans(1).querySelectorAll('a')].some((a) => a.getAttribute('href') === 'how-to-spot-palm-oil.html' && norm(a.textContent) === 'palm oil guide'), 'palm oil answer links to the palm oil guide');
const artLd = ld(d).find((x) => x['@type'] === 'Article');
ok(artLd && artLd.headline === H1.replace(/\?$/, '?'), 'Article schema headline is the question');
ok(artLd && Date.parse(artLd.dateModified) >= Date.parse(artLd.datePublished) && artLd.dateModified >= '2026-11-27', 'Article dateModified updated and after datePublished');

// 2. product pages: the offer carries shipping for Google (Rs 49 under Rs 777, NCR pincodes from the backend rule)
for (const f of ['atta-original.html', 'atta-kesari.html', 'atta-ajwain.html', 'atta-lite-sugar.html']) {
  const p = ld(doc(f)).find((x) => x['@type'] === 'Product');
  const o = p && (Array.isArray(p.offers) ? p.offers[0] : p.offers);
  const s = o && o.shippingDetails;
  ok(s && s['@type'] === 'OfferShippingDetails', f + ': offer has shippingDetails');
  if (!s) continue;
  ok(s.shippingRate && s.shippingRate['@type'] === 'MonetaryAmount' && Number(s.shippingRate.value) === 49 && s.shippingRate.currency === 'INR', f + ': shipping rate Rs 49 (orders under Rs 777)');
  const dest = s.shippingDestination || {};
  ok(dest['@type'] === 'DefinedRegion' && dest.addressCountry === 'IN', f + ': ships within India');
  ok(JSON.stringify([].concat(dest.postalCodePrefix || []).sort()) === JSON.stringify(NCR_PREFIXES.slice().sort()), f + ': pincode prefixes match the backend delivery area ' + JSON.stringify(NCR_PREFIXES));
  ok(!('hasMerchantReturnPolicy' in o), f + ': no return policy yet (waits for the approved Terms words)');
  ok(o.price && o.availability, f + ': price and availability kept');
}

console.log('website-label-guide: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
