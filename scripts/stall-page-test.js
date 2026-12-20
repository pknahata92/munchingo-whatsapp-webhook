'use strict';
// The stall tally page (munchingo-website/stall.html, served at munchingo.com/stall). One entry per CUSTOMER: tap the packs
// into a basket, then Paid UPI / Paid Cash, so each entry matches one UPI payment. Tiles in the flavor colors; both
// hampers ask for their flavor mix. Saved on the device per IST day (basket too), CSV export, older single-tap data kept.
// 1 Nov 2026: a tiered discount box on loose boxes only (hampers never count), no margin or fee shown. 9 Nov 2026: single boxes at the
// website's live prices (offline fallback 259/259/299/329), hampers 899/1,149, tiers kept.
// 20 Dec 2026: a Custom discount (₹ or %, loose boxes only, capped at 50%), a Past days card to check stock and sales per day, and a Stall expenses log.
// 6 Nov 2026: customers can see the iPad, so every dashboard card starts hidden; the gear ticks each one on for this iPad. Contribution
// uses box costs typed on the iPad, so no cost is ever in the public script.
//   npm install --no-save jsdom@24   then   node scripts/stall-page-test.js
let JSDOM, ResourceLoader, VirtualConsole;
try { ({ JSDOM, ResourceLoader, VirtualConsole } = require('jsdom')); } catch (e) { console.log('jsdom is not installed: run  npm install --no-save jsdom@24'); process.exit(1); }
const fs = require('fs'), path = require('path');
const SITE = process.env.SITE_DIR || path.resolve(__dirname, '../../../munchingo-website');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

class Local extends ResourceLoader {
  fetch(url) {
    const u = new URL(url);
    if (u.hostname !== 'localhost' && !/(^|\.)munchingo\.com$/.test(u.hostname)) return Promise.resolve(Buffer.from(''));
    const f = path.join(SITE, decodeURIComponent(u.pathname));
    return Promise.resolve(fs.existsSync(f) ? fs.readFileSync(f) : Buffer.from(''));
  }
}
function memStorage(seed) { const m = new Map(Object.entries(seed || {})); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; }

async function open(store, nowIso) {
  const file = path.join(SITE, 'stall.html');
  if (!fs.existsSync(file)) { ok(false, 'stall.html exists in ' + SITE); return null; }
  const dom = new JSDOM(fs.readFileSync(file, 'utf8'), {
    url: 'http://localhost/stall.html', runScripts: 'dangerously', resources: new Local(), pretendToBeVisual: true,
    beforeParse(w) {
      Object.defineProperty(w, 'localStorage', { value: store, configurable: true });
      const RealDate = w.Date; const fixed = RealDate.parse(nowIso);
      w.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };
      w.confirm = () => true;
      w.navigator.serviceWorker = undefined;
    },
  });
  await wait(500);
  return { w: dom.window, d: dom.window.document, close: () => dom.window.close() };
}
const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
const click = (w, el) => { if (!el) throw new Error('missing element'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const q = (d, s) => d.querySelector(s);
const d_count = (d, sel) => d.querySelectorAll(sel).length;
const num = (d, id) => Number((text(q(d, '#' + id)) || '').replace(/[^\d-]/g, ''));

(async () => {
  const store = memStorage();
  let p = await open(store, '2026-10-25T06:00:00Z');   // 11:30 IST
  if (!p) { console.log(`stall-page-test: ${pass} passed, ${fail} failed`); process.exit(1); }
  let { w, d } = p;
  const tap = (item) => click(w, q(d, `button[data-item="${item}"]`));
  const plus = (f) => click(w, q(d, `#st-mix button[data-plus="${f}"]`));

  ok(/noindex/.test((q(d, 'meta[name="robots"]') || {}).content || ''), 'the page is noindex');
  { const src = (q(d, 'script[src*="stall.js"]') || {}).getAttribute ? q(d, 'script[src*="stall.js"]').getAttribute('src') : '';
    const v = (src.match(/stall\.js\?v=(\d+)$/) || [])[1];
    ok(!!v, 'the script is loaded with a version (?v=N) so the 4-hour browser cache cannot serve an old copy: ' + src);
    ok(v && String(w.StallTally.version) === v, `page and script versions match (page v=${v}, script ${w.StallTally.version})`);
    const sw = fs.readFileSync(path.join(SITE, 'stall-sw.js'), 'utf8');
    ok(sw.includes('/js/stall.js?v=' + v) && new RegExp("CACHE = 'munchingo-stall-v" + v + "'").test(sw), 'the offline copy caches this version under its own name');
    ok(v === '7' && /CACHE = 'munchingo-stall-v7'/.test(sw) && sw.includes("'/js/prices.js?v=9'") && /u\.pathname !== '\/js\/prices\.js'/.test(sw), 'stall-sw.js caches /js/prices.js?v=9 under munchingo-stall-v7 and serves it');
    const html = fs.readFileSync(path.join(SITE, 'stall.html'), 'utf8');
    const pi = html.indexOf('<script src="js/prices.js?v=9" data-no-reload></script>');
    ok(pi >= 0 && pi < html.indexOf('js/stall.js?v=7'), 'prices.js?v=9 (with data-no-reload) loads before stall.js?v=7'); }
  ok(/25 Oct/.test(text(q(d, '#st-day'))), 'shows today (IST)');
  for (const [id, label, price] of [['original', 'Original', '259'], ['ajwain', 'Ajwain', '259'], ['kesari', 'Kesari', '299'], ['lite', 'Sugar-Lite', '329'], ['h3', 'Hamper of 3', '899'], ['h4', 'Hamper of 4', '1,149']]) {
    const b = q(d, `button[data-item="${id}"]`);
    ok(b && new RegExp(label).test(text(b)) && new RegExp('₹' + price).test(text(b)), `button ${label} ₹${price}`);
  }
  // flavor colors (the website's pack colors)
  const bg = (id) => w.getComputedStyle(q(d, `button[data-item="${id}"]`)).backgroundColor;
  ok(bg('original') === 'rgb(124, 34, 48)' && bg('kesari') === 'rgb(169, 88, 47)' && bg('ajwain') === 'rgb(79, 101, 121)' && bg('lite') === 'rgb(107, 79, 99)',
    `tiles use the flavor colors (got ${bg('original')} / ${bg('kesari')} / ${bg('ajwain')} / ${bg('lite')})`);
  ok(!q(d, '#st-pay-upi') || q(d, '#st-pay-upi').closest('header') === null, 'no UPI/Cash switch in the header any more');

  // ── a customer: basket first, nothing recorded until paid ──
  ok(q(d, '#st-paid-upi').disabled && q(d, '#st-paid-cash').disabled, 'Paid buttons are off while the basket is empty');
  tap('kesari'); tap('original');
  ok(d.querySelectorAll('#st-basket li').length === 2 && num(d, 'st-basket-total') === 558, 'basket shows 2 packs, ₹558');
  ok(/558/.test(text(q(d, '#st-paid-upi'))) && !q(d, '#st-paid-upi').disabled, 'Paid UPI shows the basket total');
  ok(num(d, 'st-total') === 0 && num(d, 'st-sales') === 0, 'nothing counted before payment');
  click(w, q(d, '#st-paid-upi'));
  ok(num(d, 'st-total') === 558 && num(d, 'st-upi') === 558 && num(d, 'st-sales') === 1 && d.querySelectorAll('#st-basket li').length === 0, 'Paid UPI records ONE customer for ₹558 (no discount unless tapped) and empties the basket');

  // basket edits: remove a line, clear
  tap('ajwain'); tap('lite');
  click(w, q(d, '#st-basket li button[data-remove]'));   // remove the Ajwain
  ok(d.querySelectorAll('#st-basket li').length === 1 && num(d, 'st-basket-total') === 329, 'a pack can be taken out of the basket');
  click(w, q(d, '#st-paid-cash'));
  ok(num(d, 'st-cash') === 329 && num(d, 'st-sales') === 2, 'Paid Cash: second customer ₹329');
  tap('original'); click(w, q(d, '#st-clear'));
  ok(d.querySelectorAll('#st-basket li').length === 0 && num(d, 'st-total') === 887, 'Clear empties the basket without recording');

  // ── hamper of 3: choose 3 ──
  tap('h3');
  ok(!q(d, '#st-mix').hidden && /3/.test(text(q(d, '#st-mix-title'))), 'hamper of 3 asks for 3 flavors');
  plus('kesari'); plus('kesari');
  ok(q(d, '#st-mix-ok').disabled, 'cannot add with 2 of 3');
  plus('ajwain'); plus('original');
  ok(text(q(d, '#st-mix-count')) === '3 / 3' && !q(d, '#st-mix-ok').disabled, 'a 4th pack is ignored for a hamper of 3');
  click(w, q(d, '#st-mix-ok'));
  tap('kesari');
  ok(num(d, 'st-basket-total') === 1198, 'basket: hamper of 3 + a Kesari = ₹1,198');
  click(w, q(d, '#st-paid-cash'));

  // ── hamper of 4: also asks; "One of each" shortcut; any mix of 4 ──
  tap('h4');
  ok(!q(d, '#st-mix').hidden && /4/.test(text(q(d, '#st-mix-title'))), 'hamper of 4 asks for its flavors too');
  click(w, q(d, '#st-mix-each'));
  ok(text(q(d, '#st-mix-count')) === '4 / 4', 'One of each fills all four flavors');
  click(w, q(d, '#st-mix-ok'));
  click(w, q(d, '#st-paid-upi'));
  tap('h4'); plus('original'); plus('original'); plus('kesari'); plus('kesari');
  click(w, q(d, '#st-mix-ok'));
  ok(/2× Original, 2× Kesari/.test(text(q(d, '#st-basket'))), 'a 2+2 hamper of 4 is listed by its mix: ' + text(q(d, '#st-basket')));
  click(w, q(d, '#st-paid-upi'));

  ok(num(d, 'st-total') === 4383 && num(d, 'st-upi') === 2856 && num(d, 'st-cash') === 1527, `money: 4383 / UPI 2856 / cash 1527 (got ${num(d, 'st-total')}/${num(d, 'st-upi')}/${num(d, 'st-cash')})`);
  ok(num(d, 'st-sales') === 5, '5 customers');
  ok(num(d, 'st-n-original') === 4 && num(d, 'st-n-ajwain') === 2 && num(d, 'st-n-kesari') === 7 && num(d, 'st-n-lite') === 2, `packs by flavor 4/2/7/2 (got ${num(d, 'st-n-original')}/${num(d, 'st-n-ajwain')}/${num(d, 'st-n-kesari')}/${num(d, 'st-n-lite')})`);
  { const shownBody = d.body.cloneNode(true); shownBody.querySelectorAll('[hidden]').forEach((n) => n.remove());   // owner-only cards (expenses, past days) are hidden until ticked
    ok(!q(d, '#st-fee') && !/stall fee|margin/i.test(text(shownBody)), 'no margin or stall fee anywhere on the visible page (customers can see the iPad)'); }
  ok(num(d, 'st-avg') === 877, 'average per customer ₹877 (got ' + num(d, 'st-avg') + ')');

  // undo + delete whole customers
  click(w, q(d, '#st-undo'));
  ok(num(d, 'st-total') === 3234 && num(d, 'st-n-kesari') === 5 && num(d, 'st-sales') === 4, 'Undo removes the last customer');
  const rows = d.querySelectorAll('#st-log li');
  ok(rows.length === 4 && /#4/.test(text(rows[0])) && /#1/.test(text(rows[3])), 'recent customers, newest first, numbered');
  click(w, rows[3].querySelector('button[data-del]'));
  ok(num(d, 'st-total') === 2676 && num(d, 'st-n-original') === 1 && num(d, 'st-sales') === 3, 'a customer can be deleted');

  // opening stock -> left
  const inp = q(d, '#st-open-kesari'); inp.value = '20'; inp.dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(num(d, 'st-left-kesari') === 16, 'left = opening - sold (got ' + num(d, 'st-left-kesari') + ')');

  // CSV: one row per pack line, with the customer number so a basket matches one UPI payment
  const lines = w.StallTally.csv().trim().split('\n');
  ok(lines[0] === 'date,time,customer,item,original,ajwain,kesari,sugar_lite,price,payment,customer_total,buyer_name,buyer_phone,marketing_ok,list_price,offer_off,offer_type', 'CSV header: ' + lines[0]);
  ok(lines.length === 5 && lines.some((l) => /^2026-10-25,\d\d:\d\d,3,Hamper of 3,0,1,2,0,899,cash,1198,,,,899,0,$/.test(l)) && lines.some((l) => /^2026-10-25,\d\d:\d\d,3,Kesari,0,0,1,0,299,cash,1198,,,,299,0,$/.test(l)), 'CSV rows: ' + lines.slice(1).join(' / '));

  // a basket in progress survives a reload
  tap('ajwain');
  p.close();
  p = await open(store, '2026-10-25T09:00:00Z'); ({ w, d } = p);
  ok(num(d, 'st-total') === 2676 && q(d, '#st-open-kesari').value === '20', 'reload keeps the day and opening stock');
  ok(d.querySelectorAll('#st-basket li').length === 1 && num(d, 'st-basket-total') === 259, 'reload keeps the basket in progress');
  p.close();

  // ── discount box: tiers on loose boxes only, tapped by the seller ──
  {
    const st = memStorage();
    p = await open(st, '2026-11-01T06:00:00Z'); ({ w, d } = p);
    const tap2 = (item) => click(w, q(d, `button[data-item="${item}"]`));
    const tier = (off) => q(d, `#st-disc-opts button[data-off="${off}"]`);
    ok(d.querySelectorAll('#st-disc-opts button').length === 4 && /Custom/.test(text(d.querySelectorAll('#st-disc-opts button')[3])) && /₹50 off/.test(text(tier(50))) && /₹500\+/.test(text(tier(50))) && /₹100 off/.test(text(tier(100))) && /₹1,000\+/.test(text(tier(100))) && /₹250 off/.test(text(tier(250))) && /₹2,000\+/.test(text(tier(250))),
      'three tiers plus Custom: ₹50 off at ₹500+, ₹100 off at ₹1,000+, ₹250 off at ₹2,000+');
    tap2('original');
    ok(tier(50).disabled && tier(100).disabled && tier(250).disabled && /₹241 more unlocks ₹50 off/.test(text(q(d, '#st-disc-note'))), 'below ₹500 nothing unlocks; the note says how much more: ' + text(q(d, '#st-disc-note')));
    tap2('kesari');
    ok(!tier(50).disabled && tier(100).disabled, '₹558 of loose boxes unlocks ₹50 only');
    ok(num(d, 'st-basket-total') === 558, 'no discount until the seller taps one');
    click(w, tier(50));
    ok(tier(50).classList.contains('on') && num(d, 'st-basket-total') === 508 && /508/.test(text(q(d, '#st-paid-upi'))), 'tapping ₹50 off: basket and Paid show ₹508');
    tap2('h4'); click(w, q(d, '#st-mix-each')); click(w, q(d, '#st-mix-ok'));
    ok(tier(100).disabled && num(d, 'st-basket-total') === 1657, 'a hamper does not count toward a tier and is not discounted (558 + 1,149 − 50 = 1,657)');
    click(w, q(d, '#st-basket li button[data-remove="1"]'));   // take out the Kesari: loose falls to ₹259
    ok(num(d, 'st-basket-total') === 1408 && !d.querySelector('#st-disc-opts button.on'), 'dropping below the tier removes the discount (259 + 1,149)');
    click(w, q(d, '#st-clear'));
    tap2('original'); tap2('ajwain'); tap2('kesari'); tap2('lite');
    click(w, tier(100));
    ok(num(d, 'st-basket-total') === 1046, 'one of each loose (₹1,146) with ₹100 off = ₹1,046');
    click(w, tier(100));
    ok(num(d, 'st-basket-total') === 1146, 'tapping the chosen tier again takes it off');
    click(w, tier(100));
    click(w, q(d, '#st-paid-upi'));
    ok(num(d, 'st-total') === 1046 && num(d, 'st-upi') === 1046, 'the day records ₹1,046 received');
    ok(!d.querySelector('#st-disc-opts button.on') && num(d, 'st-basket-total') === 0, 'the discount resets for the next customer');
    ok(/₹100 off/.test(text(q(d, '#st-log li'))), 'recent customers show the discount: ' + text(q(d, '#st-log li')));
    const day = JSON.parse(st.getItem('munchingo-stall-v1')).days['2026-11-01'], o = day.orders[0];
    ok(o.offer === 100 && o.lines.reduce((a, l) => a + l.price, 0) === 1046 && o.lines.every((l) => l.list && l.price < l.list), 'saved lines carry what was charged (sum ₹1,046, the server total) and their list prices: ' + JSON.stringify(o.lines.map((l) => [l.list, l.price])));
    const rows2 = w.StallTally.csv().trim().split('\n').slice(1);
    ok(rows2.length === 4 && rows2.every((r) => /,upi,1046,,,,\d+,100,tier$/.test(r)) && rows2.some((r) => /,Kesari,0,0,1,0,\d+,upi,1046,,,,299,100,tier$/.test(r)), 'CSV: charged price, list price and ₹100 off on each line: ' + rows2.join(' / '));
    p.close();
  }

  // older single-tap data (before this change) still counts
  const old = memStorage({ 'munchingo-stall-v1': JSON.stringify({ days: { '2026-10-24': { sales: [{ id: 'a', t: Date.parse('2026-10-24T07:00:00Z'), item: 'kesari', name: 'Kesari', price: 250, hamper: false, mix: { kesari: 1 }, pay: 'upi' }], opening: {} } } }) });
  p = await open(old, '2026-10-25T06:00:00Z'); ({ w, d } = p);
  ok(/24 Oct/.test(text(q(d, '#st-days'))) && /₹250/.test(text(q(d, '#st-days'))), 'earlier single-tap data is kept and listed: ' + text(q(d, '#st-days')));
  ok(/Kesari,0,0,1,0,250,upi,250/.test(w.StallTally.csv()), 'earlier data exports too');
  p.close();

  // storage unavailable: warn
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => {} };
  p = await open(broken, '2026-10-25T06:00:00Z'); ({ w, d } = p);
  ok(!q(d, '#st-warn').hidden && /not being saved/i.test(text(q(d, '#st-warn'))), 'warns when the device cannot save');
  p.close();


  // ── private dashboard: nothing about the day's money shows until the owner ticks it (6 Nov 2026) ──
  {
    const src = fs.readFileSync(path.join(SITE, 'js/stall.js'), 'utf8');
    ok(!/cost:\s*\d/.test(src) && !/\b(119|133|156|137|154|183)\b/.test(src), 'no box cost is written in the public script');
    const st = memStorage();
    let v = await open(st, '2026-11-06T12:00:00Z');
    let { w: w3, d: d3 } = v;
    const shown = (name) => { const el = q(d3, `[data-card="${name}"]`); return !!el && !el.hidden && !el.closest('[hidden]'); };
    const cards = ['today', 'contrib', 'packs', 'log', 'days'];
    const setView = (name, on) => { const c = q(d3, `input[data-view="${name}"]`); c.checked = on; c.dispatchEvent(new w3.Event('change', { bubbles: true })); };
    const setCost = (id, val) => { const c = q(d3, '#st-cost-' + id); c.value = val; c.dispatchEvent(new w3.Event('change', { bubbles: true })); };
    ok(cards.every((c) => !shown(c)), 'a fresh iPad shows no sales, packs, customers or earlier days');
    ok(q(d3, 'main').classList.contains('solo'), 'with nothing ticked the selling area takes the whole width');
    ok(q(d3, '#st-view').hidden, 'the customise panel starts closed');
    click(w3, q(d3, 'button[data-item="kesari"]'));
    ok(/₹299/.test(text(q(d3, '#st-basket-total'))), 'the customer still sees their own basket total');
    click(w3, q(d3, '#st-paid-upi'));
    ok(cards.every((c) => !shown(c)), 'a sale does not bring anything back');
    click(w3, q(d3, '#st-view-open'));
    ok(!q(d3, '#st-view').hidden, 'the gear opens the panel');
    ok(cards.every((c) => q(d3, `input[data-view="${c}"]`)), 'every card has its own tick box');
    setView('today', true);
    ok(shown('today') && !shown('packs') && !q(d3, 'main').classList.contains('solo'), 'ticking Total sales shows only that card');
    ok(num(d3, 'st-total') === 299, 'and it is correct');
    click(w3, q(d3, '#st-view-close'));
    ok(q(d3, '#st-view').hidden, 'Done closes the panel');
    setView('contrib', true);
    ok(shown('contrib') && /box costs/i.test(text(q(d3, '[data-card="contrib"]'))) && !/₹/.test(text(q(d3, '#st-contrib'))), 'contribution without costs asks for them, never guesses');
    [['original', 137], ['ajwain', 137], ['kesari', 154], ['lite', 183], ['h3', 45], ['h4', 55]].forEach(([k, c]) => setCost(k, c));
    ok(text(q(d3, '#st-contrib')) === '₹131', 'contribution: ₹299 less 5% GST less ₹154 box = ₹131 (got ' + text(q(d3, '#st-contrib')) + ')');
    click(w3, q(d3, 'button[data-item="h3"]'));
    ['original', 'ajwain', 'kesari'].forEach((f) => click(w3, q(d3, `button[data-plus="${f}"]`)));
    click(w3, q(d3, '#st-mix-ok')); click(w3, q(d3, '#st-paid-cash'));
    ok(text(q(d3, '#st-contrib')) === '₹514', 'a hamper counts its boxes and outer box: 130.76 + 856.19 - 428 - 45 = ₹514 (got ' + text(q(d3, '#st-contrib')) + ')');
    ok(!st.getItem('munchingo-stall-v1').includes('"h3":45'), 'costs are not in the day data that goes to the server');
    v.close();
    v = await open(st, '2026-11-06T13:00:00Z'); ({ w: w3, d: d3 } = v);
    ok(shown('today') && shown('contrib') && !shown('packs'), 'the choice survives a reload');
    ok(text(q(d3, '#st-contrib')) === '₹514', 'and so do the costs');
    click(w3, q(d3, '#st-view-open')); click(w3, q(d3, '#st-view-hide'));
    ok(cards.every((c) => !shown(c)) && q(d3, '#st-view').hidden && !q(d3, `input[data-view="today"]`).checked, 'Hide all puts everything away in one tap');
    v.close();
    const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
    v = await open(blocked, '2026-11-06T13:00:00Z'); ({ w: w3, d: d3 } = v);
    ok(cards.every((c) => !shown(c)), 'storage blocked: everything stays hidden');
    v.close();
  }

  // ── buyer details (only with the marketing tick) and saving to the server ──
  {
    const calls = [];
    const st = memStorage({ 'munchingo-stall-key': 'k1' });
    const file = path.join(SITE, 'stall.html');
    const dom = new JSDOM(fs.readFileSync(file, 'utf8'), {
      url: 'http://localhost/stall.html', runScripts: 'dangerously', resources: new Local(), pretendToBeVisual: true,
      beforeParse(w2) {
        Object.defineProperty(w2, 'localStorage', { value: st, configurable: true });
        const RealDate = w2.Date; const fixed = RealDate.parse('2026-10-27T06:00:00Z');
        w2.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };
        w2.confirm = () => true; w2.navigator.serviceWorker = undefined;
        w2.fetch = (url, opt) => { calls.push({ url, opt }); return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) }); };
      },
    });
    await wait(600);
    const w2 = dom.window, d2 = w2.document;
    const tap2 = (item) => click(w2, q(d2, `button[data-item="${item}"]`));
    const set = (id, v) => { const el = q(d2, '#' + id); el.value = v; el.dispatchEvent(new w2.Event('input', { bubbles: true })); };
    const tick = (on) => { const c = q(d2, '#st-b-ok'); c.checked = on; };
    const lastBody = () => JSON.parse(calls[calls.length - 1].opt.body);
    ok(/Server backup|Saved to server|Saving/.test(text(q(d2, '#st-sync'))), 'a sync status line is shown');

    // no buyer: the sale still saves, no buyer stored
    tap2('original'); click(w2, q(d2, '#st-paid-upi')); await wait(1700);
    ok(calls.length >= 1 && calls[0].url.endsWith('/api/stall/sync') && calls[0].opt.headers['X-Stall-Key'] === 'k1', 'the day is sent to the server with the stall key');
    ok(lastBody().orders.length === 1 && !lastBody().orders[0].buyer, 'a sale without buyer details sends no buyer');
    // phone typed, box NOT ticked: not stored
    tap2('kesari'); set('st-b-name', 'Asha'); set('st-b-phone', '98765 43210'); tick(false); click(w2, q(d2, '#st-paid-cash')); await wait(1700);
    ok(lastBody().orders.length === 2 && !lastBody().orders[1].buyer, 'number typed but box not ticked: nothing about the buyer is kept');
    ok(!JSON.stringify(JSON.parse(st.getItem('munchingo-stall-v1'))).includes('9876543210'), 'and the number is not in the device copy either');
    ok(q(d2, '#st-b-phone').value === '' && q(d2, '#st-b-name').value === '', 'the fields are cleared for the next customer');
    // ticked with a good number: stored with the exact wording
    tap2('ajwain'); set('st-b-name', 'Ravi Kumar'); set('st-b-phone', '9811122233'); tick(true); click(w2, q(d2, '#st-paid-upi')); await wait(1700);
    const b = lastBody().orders[2].buyer;
    ok(b && b.phone === '9811122233' && b.name === 'Ravi Kumar' && b.consent === true && /OK to send me new Flavors and offers on WhatsApp/.test(b.consentText), 'ticked + valid number: buyer kept with the consent wording');
    ok(q(d2, '#st-b-text').textContent.trim() === b.consentText, 'the wording sent is exactly the wording shown on the page');
    // ticked but a bad number: refused
    tap2('lite'); set('st-b-phone', '12345'); tick(true); click(w2, q(d2, '#st-paid-upi')); await wait(1700);
    ok(!lastBody().orders[3].buyer, 'ticked but a bad number: not kept');
    // CSV carries the buyer only when kept
    const csv2 = w2.StallTally.csv().trim().split('\n');
    ok(csv2.some((l) => /"Ravi Kumar",9811122233,yes,\d+,0,$/.test(l)) && csv2.filter((l) => /,yes,\d+,\d+,$/.test(l)).length === 1, 'CSV: only the ticked buyer, with the marketing_ok flag');
    ok(/Saved to server/.test(text(q(d2, '#st-sync'))), 'status shows saved once the server accepts');
    dom.window.close();

    // offline: the sale is kept on the device and sent when the server is back; a wrong key is reported
    let mode = 'down'; const calls2 = [];
    const st2 = memStorage({ 'munchingo-stall-key': 'k1' });
    const dom2 = new JSDOM(fs.readFileSync(file, 'utf8'), {
      url: 'http://localhost/stall.html', runScripts: 'dangerously', resources: new Local(), pretendToBeVisual: true,
      beforeParse(w3) {
        Object.defineProperty(w3, 'localStorage', { value: st2, configurable: true });
        const RealDate = w3.Date; const fixed = RealDate.parse('2026-10-27T06:00:00Z');
        w3.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };
        w3.confirm = () => true; w3.navigator.serviceWorker = undefined;
        w3.fetch = (url, opt) => { calls2.push(mode); if (mode === 'down') return Promise.reject(new Error('offline')); if (mode === 'wrong') return Promise.resolve({ ok: false, status: 403 }); return Promise.resolve({ ok: true, status: 200 }); };
      },
    });
    await wait(600);
    const w3 = dom2.window, d3 = w3.document;
    click(w3, q(d3, 'button[data-item="original"]')); click(w3, q(d3, '#st-paid-upi')); await wait(1700);
    ok(/Not yet saved/.test(text(q(d3, '#st-sync'))) && JSON.parse(st2.getItem('munchingo-stall-v1')).days['2026-10-27'].orders.length === 1, 'offline: the sale is kept on the device and the page says it is not yet saved');
    mode = 'wrong'; w3.dispatchEvent(new w3.Event('online')); await wait(300);
    ok(/Wrong stall key/.test(text(q(d3, '#st-sync'))), 'a wrong key is reported');
    mode = 'up'; w3.localStorage.setItem('munchingo-stall-key', 'k1'); w3.dispatchEvent(new w3.Event('online')); await wait(300);
    ok(/Saved to server/.test(text(q(d3, '#st-sync'))), 'back online: it catches up and says saved');
    dom2.window.close();

    // no key yet: says so
    const dom3 = new JSDOM(fs.readFileSync(file, 'utf8'), { url: 'http://localhost/stall.html', runScripts: 'dangerously', resources: new Local(), pretendToBeVisual: true,
      beforeParse(w4) { Object.defineProperty(w4, 'localStorage', { value: memStorage(), configurable: true }); w4.navigator.serviceWorker = undefined; w4.fetch = () => Promise.reject(new Error('no')); } });
    await wait(500);
    ok(/OFF/.test(text(dom3.window.document.querySelector('#st-sync'))), 'no key entered yet: the page says server backup is off');
    dom3.window.close();
  }

  // ── live prices (9 Nov 2026): single boxes follow the website's price book; a price change never reloads the stall ──
  {
    const file = path.join(SITE, 'stall.html');
    const API = '/api/prices';
    const book = (o) => { const b = {}; Object.keys(o).forEach((k) => { b[k] = { price: o[k], mrp: null }; }); return b; };
    const SLUGS = { original: 'atta-original', ajwain: 'atta-ajwain', kesari: 'atta-kesari', lite: 'atta-lite-sugar' };
    // Opens the stall on a munchingo.com address (so prices.js asks the API) with fetch stubbed: the live API is never called.
    async function openLive(st, apiAnswer, html) {
      const jsdomErrors = [], events = [], gate = {};
      const vc = new VirtualConsole(); vc.on('jsdomError', (e) => jsdomErrors.push(String(e && e.message))); vc.on('error', () => {});
      const dom = new JSDOM(html || fs.readFileSync(file, 'utf8'), {
        url: 'https://www.munchingo.com/stall.html', runScripts: 'dangerously', resources: new Local(), pretendToBeVisual: true, virtualConsole: vc,
        beforeParse(w) {
          Object.defineProperty(w, 'localStorage', { value: st, configurable: true });
          const RealDate = w.Date; const fixed = RealDate.parse('2026-11-09T06:00:00Z');
          w.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };
          w.confirm = () => true; w.navigator.serviceWorker = undefined;
          w.addEventListener('munchingo:prices', () => events.push(1));
          w.fetch = (url) => {
            if (String(url).indexOf(API) < 0) return Promise.reject(new Error('offline'));
            if (apiAnswer === 'down') return Promise.reject(new Error('offline'));
            if (apiAnswer === 'gated') return new Promise((res) => { gate.send = (prices) => res({ ok: true, status: 200, json: async () => ({ prices }) }); });
            return Promise.resolve({ ok: true, status: 200, json: async () => ({ prices: apiAnswer }) });
          };
        },
      });
      await wait(500);
      return { w: dom.window, d: dom.window.document, close: () => dom.window.close(), jsdomErrors, events, gate };
    }
    const labels = (d) => ['original', 'ajwain', 'kesari', 'lite', 'h3', 'h4'].map((i) => text(q(d, `button[data-item="${i}"] span`))).join(' ');

    // offline with nothing stored: the built-in fallback prices
    let L = await openLive(memStorage(), 'down');
    ok(labels(L.d) === '₹259 ₹259 ₹299 ₹329 ₹899 ₹1,149', 'offline and nothing stored: labels fall back to 259 / 259 / 299 / 329 and the hampers 899 / 1,149 (got ' + labels(L.d) + ')');
    click(L.w, q(L.d, 'button[data-item="lite"]'));
    ok(num(L.d, 'st-basket-total') === 329, 'offline fallback: a Sugar-Lite tap is ₹329');
    L.close();

    // a stored price book is used at load
    L = await openLive(memStorage({ munchingo_prices: JSON.stringify(book({ 'atta-original': 249, 'atta-ajwain': 259, 'atta-kesari': 299, 'atta-lite-sugar': 329 })) }), 'down');
    ok(/^₹249 /.test(labels(L.d)), 'a stored book with Original 249 shows ₹249 on the button (got ' + labels(L.d) + ')');
    L.close();

    // the API answers with a new price while a sale is open: no reload, labels refresh, the open line keeps its price
    const st = memStorage();
    L = await openLive(st, 'gated');
    const { w: lw, d: ld } = L;
    click(lw, q(ld, 'button[data-item="original"]'));
    click(lw, q(ld, 'button[data-item="h3"]'));   // the mix modal is open too
    ok(num(ld, 'st-basket-total') === 259 && !q(ld, '#st-mix').hidden, 'a line at ₹259 is in the basket and the hamper modal is open');
    L.gate.send(book({ 'atta-original': 249, 'atta-ajwain': 259, 'atta-kesari': 299, 'atta-lite-sugar': 329 }));
    await wait(300);
    ok(lw.sessionStorage.getItem('munchingo_prices_reload') === null && !L.jsdomErrors.some((m) => /navigation|reload/i.test(m)), 'the stall does NOT reload when the API returns different prices (data-no-reload)');
    ok(L.events.length === 1, 'prices.js tells the page with a munchingo:prices event (got ' + L.events.length + ')');
    ok(JSON.parse(st.getItem('munchingo_prices'))['atta-original'].price === 249, 'the fresh book is stored as usual');
    ok(!q(ld, '#st-mix').hidden && num(ld, 'st-basket-total') === 259 && /259/.test(text(q(ld, '#st-basket'))), 'the open modal and the basket survive the update; the line already in the basket keeps ₹259');
    ok(/^₹249 /.test(labels(ld)) && /₹899/.test(labels(ld)), 'after the event the button labels show the new price (got ' + labels(ld) + ')');
    click(lw, q(ld, '#st-mix-cancel'));
    click(lw, q(ld, 'button[data-item="original"]'));
    ok(num(ld, 'st-basket-total') === 508, 'a new tap after the event uses ₹249 (259 + 249 = 508, got ' + num(ld, 'st-basket-total') + ')');
    click(lw, q(ld, '#st-paid-upi'));
    const o = JSON.parse(st.getItem('munchingo-stall-v1')).days['2026-11-09'].orders[0];
    ok(o.lines.map((l) => l.price).join() === '259,249', 'the saved lines keep each tap\'s own price: ' + o.lines.map((l) => l.price).join());
    L.close();

    // every other page keeps the reload: prices.js without data-no-reload still reloads once when prices change
    const plain = '<!doctype html><html><head><script src="/js/prices.js?v=9"></script></head><body></body></html>';
    L = await openLive(memStorage(), book({ 'atta-original': 249, 'atta-ajwain': 259, 'atta-kesari': 299, 'atta-lite-sugar': 329 }), plain);
    ok(L.w.sessionStorage.getItem('munchingo_prices_reload') !== null && L.jsdomErrors.some((m) => /navigation|reload/i.test(m)), 'a normal page (no data-no-reload) still reloads when the API returns different prices: ' + L.jsdomErrors.join(' | '));
    ok(L.events.length === 0, 'and does not fire the stall event');
    L.close();
  }

  // ── custom discount, past days, stall expenses (20 Dec 2026) ──
  {
    const mk = (orders, opening, extra) => Object.assign({ orders, opening: opening || {}, basket: [], seq: orders.length }, extra || {});
    const ord = (id, n, iso, pay, lines, extra) => Object.assign({ id, n, t: Date.parse(iso), pay, lines }, extra || {});
    const ln = (item, name, price, mix, extra) => Object.assign({ item, name, price, hamper: false, mix }, extra || {});
    const fire = (w9, el, types) => types.forEach((t) => el.dispatchEvent(new w9.Event(t, { bubbles: true })));

    // ── custom discount on loose boxes ──
    {
      const st = memStorage();
      let v = await open(st, '2026-12-20T06:00:00Z'); let { w: cw, d: cd } = v;
      const ctap = (item) => click(cw, q(cd, `button[data-item="${item}"]`));
      const custom = () => q(cd, '#st-disc-opts button[data-custom]');
      const tierBtn = (off) => q(cd, `#st-disc-opts button[data-off="${off}"]`);
      const setVal = (val) => { const el = q(cd, '#st-dc-val'); el.value = String(val); fire(cw, el, ['input', 'change']); };
      const kind = (k) => click(cw, q(cd, `#st-dc-kind button[data-ckind="${k}"]`));
      const total = () => num(cd, 'st-basket-total');
      const saved = () => JSON.parse(st.getItem('munchingo-stall-v1')).days['2026-12-20'].orders;
      ok(custom() && /Custom/.test(text(custom())), 'the discount box has a Custom button next to the three tiers');
      ok(custom().disabled, 'Custom is off while the basket has no loose boxes');
      ctap('original');
      ok(!custom().disabled, 'Custom is on as soon as there is a loose box, even under ₹500');
      ok(q(cd, '#st-dc-panel').hidden, 'the custom amount box starts closed');
      click(cw, custom());
      ok(!q(cd, '#st-dc-panel').hidden, 'tapping Custom opens the amount box');
      setVal(30);
      ok(total() === 229 && /229/.test(text(q(cd, '#st-paid-upi'))) && custom().classList.contains('on'), '₹30 custom off a ₹259 box = ₹229 on the basket and on Paid (got ' + total() + ')');
      kind('pct'); setVal(10);
      ok(total() === 233, '10% of ₹259 = ₹25.90, rounded to ₹26 off = ₹233 (got ' + total() + ')');
      ctap('kesari');
      ok(total() === 502, '10% of ₹558 = ₹55.80, rounded to ₹56 off = ₹502 (got ' + total() + ')');
      ctap('h4'); click(cw, q(cd, '#st-mix-each')); click(cw, q(cd, '#st-mix-ok'));
      ok(total() === 1651, 'a hamper is never discounted by a custom discount (558 − 56 + 1,149 = 1,651, got ' + total() + ')');
      click(cw, q(cd, '#st-basket li button[data-remove="2"]'));
      kind('rs'); setVal(400);
      ok(total() === 279 && /50%/.test(text(q(cd, '#st-disc-note'))), 'a custom discount is capped at 50% of the loose boxes: ₹400 off ₹558 gives ₹279 and the note says so (got ' + total() + ' / ' + text(q(cd, '#st-disc-note')) + ')');
      click(cw, tierBtn(50));
      ok(total() === 508 && tierBtn(50).classList.contains('on') && !custom().classList.contains('on') && q(cd, '#st-dc-panel').hidden, 'choosing a tier takes the custom discount off (₹558 − 50 = ₹508)');
      click(cw, custom()); setVal(120);
      ok(total() === 438 && !tierBtn(50).classList.contains('on'), 'choosing Custom takes the tier off (₹558 − 120 = ₹438, got ' + total() + ')');
      click(cw, q(cd, '#st-paid-upi'));
      let o = saved()[0];
      ok(o.offer === 120 && o.offerKind === 'custom' && o.lines.reduce((a, l) => a + l.price, 0) === 438 && o.lines.every((l) => l.list && l.price < l.list), 'the saved customer carries offer ₹120 flagged custom, lines summing to ₹438 (the money received): ' + JSON.stringify([o.offer, o.offerKind, o.lines.map((l) => [l.list, l.price])]));
      ok(/₹120 off/.test(text(q(cd, '#st-log li'))) && /custom/i.test(text(q(cd, '#st-log li'))), 'recent customers show the custom discount: ' + text(q(cd, '#st-log li')));
      ok(q(cd, '#st-dc-panel').hidden && q(cd, '#st-dc-val').value === '' && !custom().classList.contains('on') && total() === 0, 'the custom discount resets for the next customer');
      ok(cw.StallTally.csv().trim().split('\n').slice(1).every((r) => /,120,custom$/.test(r)), 'CSV marks each line of that customer: offer_off 120, offer_type custom');
      // a deep discount asks first
      ctap('original'); ctap('kesari'); click(cw, custom()); kind('pct'); setVal(30);
      let asked = 0; cw.confirm = () => { asked++; return false; };
      click(cw, q(cd, '#st-paid-upi'));
      ok(asked === 1 && saved().length === 1 && d_count(cd, '#st-basket li') === 2, 'over 25% off asks first; saying no records nothing and keeps the basket (asked ' + asked + ', saved ' + saved().length + ')');
      cw.confirm = () => true; click(cw, q(cd, '#st-paid-upi'));
      ok(saved().length === 2 && saved()[1].offer === 167, 'saying yes records it (30% of ₹558 = ₹167)');
      // every rupee is shared out, no line goes below zero
      ctap('original'); ctap('ajwain'); ctap('kesari'); ctap('lite'); click(cw, custom()); kind('pct'); setVal(100);
      ok(total() === 573, '100% typed is held at the 50% cap: ₹1,146 − 573 = ₹573 (got ' + total() + ')');
      click(cw, q(cd, '#st-paid-cash'));
      o = saved()[2];
      ok(o.offer === 573 && o.lines.reduce((a, l) => a + l.price, 0) === 573 && o.lines.every((l) => l.price >= 0 && l.price < l.list), 'the ₹573 is shared across the four lines, none below zero: ' + JSON.stringify(o.lines.map((l) => [l.list, l.price])));
      v.close();
    }

    // ── stall expenses ──
    {
      const sx = memStorage();
      let v = await open(sx, '2026-12-20T06:00:00Z'); let { w: cw, d: cd } = v;
      const card = (n) => q(cd, `[data-card="${n}"]`);
      const tick = (n) => { const c = q(cd, `input[data-view="${n}"]`); c.checked = true; fire(cw, c, ['change']); };
      const xset = (id, val) => { const el = q(cd, '#' + id); el.value = val; fire(cw, el, ['input', 'change']); };
      const items = () => cd.querySelectorAll('#st-x-list li');
      const stored = () => JSON.parse(sx.getItem('munchingo-stall-v1')).days;
      ok(card('expenses') && card('expenses').hidden && card('history') && card('history').hidden, 'Stall expenses and Past days start hidden (customers can see the iPad)');
      ok(q(cd, 'input[data-view="expenses"]') && q(cd, 'input[data-view="history"]'), 'the gear has a tick for each');
      tick('expenses');
      ok(!card('expenses').hidden && !card('expenses').closest('[hidden]'), 'ticking Stall expenses shows it');
      ok(q(cd, '#st-x-date').value === '2026-12-20', 'the expense date starts as today');
      ok(q(cd, '#st-h-day').hidden && /No days saved/.test(text(q(cd, '#st-h-body'))), 'with nothing saved yet, Past days shows a plain note and no empty picker');
      xset('st-x-cat', 'Stall fee'); xset('st-x-amt', '10000'); xset('st-x-note', 'Hall 4, Pragati Maidan');
      click(cw, q(cd, '#st-x-add'));
      ok(items().length === 1 && /Stall fee/.test(text(items()[0])) && /₹10,000/.test(text(items()[0])) && /Pragati Maidan/.test(text(items()[0])), 'a logged expense shows category, amount and note: ' + text(items()[0]));
      ok(/Today ₹10,000/.test(text(q(cd, '#st-x-total'))) && /All days ₹10,000/.test(text(q(cd, '#st-x-total'))), 'totals: ' + text(q(cd, '#st-x-total')));
      ok(q(cd, '#st-x-amt').value === '' && q(cd, '#st-x-note').value === '', 'the form clears for the next expense');
      for (const bad of ['', '0', '-5', 'abc']) { xset('st-x-amt', bad); click(cw, q(cd, '#st-x-add')); }
      ok(items().length === 1 && text(q(cd, '#st-x-msg')) !== '', 'an empty, zero, negative or non-number amount is refused with a message: ' + text(q(cd, '#st-x-msg')));
      xset('st-x-amt', '1850'); xset('st-x-cat', 'Travel'); xset('st-x-note', 'Cab, both ways'); xset('st-x-date', '2026-12-18');
      click(cw, q(cd, '#st-x-add'));
      ok(items().length === 2 && /Stall fee/.test(text(items()[0])) && /Travel/.test(text(items()[1])), 'an expense for an earlier day is listed under the newer one');
      ok(/Today ₹10,000/.test(text(q(cd, '#st-x-total'))) && /All days ₹11,850/.test(text(q(cd, '#st-x-total'))), 'today excludes it, all days include it: ' + text(q(cd, '#st-x-total')));
      ok(stored()['2026-12-18'].expenses.length === 1 && stored()['2026-12-18'].expenses[0].amt === 1850 && stored()['2026-12-20'].expenses[0].cat === 'Stall fee', 'saved on the device under its own day');
      const ec = cw.StallTally.expensesCsv().trim().split('\n');
      ok(ec[0] === 'date,category,amount,note' && ec.length === 3 && ec.includes('2026-12-20,Stall fee,10000,"Hall 4, Pragati Maidan"') && ec.includes('2026-12-18,Travel,1850,"Cab, both ways"'), 'expense CSV: ' + ec.join(' / '));
      click(cw, items()[1].querySelector('button[data-xdel]'));
      ok(items().length === 1 && /All days ₹10,000/.test(text(q(cd, '#st-x-total'))), 'an expense can be deleted');
      v.close();
      v = await open(sx, '2026-12-20T07:00:00Z'); ({ w: cw, d: cd } = v);
      ok(!q(cd, '[data-card="expenses"]').hidden && cd.querySelectorAll('#st-x-list li').length === 1, 'the tick and the expense survive a reload');
      ok(!/10000|Pragati/.test(JSON.stringify(JSON.parse(sx.getItem('munchingo-stall-v1')).days['2026-12-20'].orders)), 'expenses are not mixed into the sales');
      v.close();
    }

    // ── past days: check stock and sales ──
    {
      const many = []; for (let i = 1; i <= 35; i++) many.push(ord('m' + i, i, '2026-12-17T0' + (i % 9) + ':00:00Z', i % 2 ? 'upi' : 'cash', [ln('original', 'Original', 259, { original: 1 })]));
      const seed = { days: {
        '2026-12-17': mk(many, { original: 100 }),
        '2026-12-18': mk([
          ord('a1', 1, '2026-12-18T06:00:00Z', 'upi', [ln('kesari', 'Kesari', 299, { kesari: 1 }), ln('original', 'Original', 259, { original: 1 })]),
          ord('a2', 2, '2026-12-18T07:00:00Z', 'cash', [ln('kesari', 'Kesari', 250, { kesari: 1 }, { list: 299 })], { offer: 49, offerKind: 'custom' }),
          ord('a3', 3, '2026-12-18T08:00:00Z', 'upi', [ln('h4', 'Hamper of 4', 1149, { original: 1, ajwain: 1, kesari: 1, lite: 1 }, { hamper: true })]),
        ], { kesari: 20, original: 10, ajwain: 10, lite: 10 }, { expenses: [{ id: 'x1', t: 1, cat: 'Stall fee', amt: 10000, note: '' }] }),
        '2026-12-19': mk([ord('b1', 1, '2026-12-19T06:00:00Z', 'cash', [ln('original', 'Original', 259, { original: 1 })])], {}),
        '2026-12-20': mk([ord('c1', 1, '2026-12-20T05:30:00Z', 'upi', [ln('lite', 'Sugar-Lite', 329, { lite: 1 })])], { lite: 5 }),
      } };
      const sh = memStorage({ 'munchingo-stall-v1': JSON.stringify(seed) });
      const v = await open(sh, '2026-12-20T07:00:00Z'); const { w: cw, d: cd } = v;
      const card = q(cd, '[data-card="history"]');
      const tick = (n) => { const c = q(cd, `input[data-view="${n}"]`); c.checked = true; fire(cw, c, ['change']); };
      const body = () => text(q(cd, '#st-h-body'));
      const cell = (k, f) => text(q(cd, `#st-h-${k}-${f}`));
      const pick = (day) => { const s = q(cd, '#st-h-day'); s.value = day; fire(cw, s, ['change']); };
      const setIn = (id, val) => { const el = q(cd, '#' + id); el.value = val; fire(cw, el, ['input', 'change']); };
      ok(card.hidden, 'Past days starts hidden');
      tick('history');
      ok(!card.hidden && !card.closest('[hidden]'), 'ticking Past days shows it');
      const opts = Array.from(cd.querySelectorAll('#st-h-day option')).map((o) => o.value);
      ok(opts.join() === '2026-12-20,2026-12-19,2026-12-18,2026-12-17', 'the day picker lists every day with data, newest first: ' + opts.join());
      ok(q(cd, '#st-h-day').value === '2026-12-19', 'it opens on the latest day before today');
      ok(/1 customer/.test(body()) && /₹259/.test(body()) && /Opening stock was not entered/i.test(body()), 'a day with no opening count is flagged, so its stock cannot be checked: ' + body().slice(0, 160));
      pick('2026-12-18');
      ok(/3 customers/.test(body()) && /₹1,957/.test(body()) && /UPI ₹1,707/.test(body()) && /cash ₹250/.test(body()), 'day totals: 3 customers, ₹1,957, UPI ₹1,707, cash ₹250: ' + body().slice(0, 200));
      ok(/Discounts given ₹49/.test(body()) && /1 custom/.test(body()), 'discounts given are shown with how many were custom: ' + body().slice(0, 260));
      ok(cell('sold', 'kesari') === '3' && cell('sold', 'original') === '2' && cell('sold', 'ajwain') === '1' && cell('sold', 'lite') === '1', 'packs sold per Flavor include the ones inside hampers (3 / 2 / 1 / 1)');
      ok(cell('left', 'kesari') === '17' && cell('left', 'original') === '8' && cell('left', 'ajwain') === '9' && cell('left', 'lite') === '9', 'expected left = opening − sold (17 / 8 / 9 / 9)');
      setIn('st-h-count-kesari', '16');
      ok(cell('diff', 'kesari') === '-1', 'a counted figure shows the difference from expected (16 counted vs 17 expected = -1, got ' + cell('diff', 'kesari') + ')');
      setIn('st-h-count-original', '8');
      ok(cell('diff', 'original') === '0', 'a matching count shows 0');
      setIn('st-h-open-original', '12');
      ok(cell('left', 'original') === '10' && JSON.parse(sh.getItem('munchingo-stall-v1')).days['2026-12-18'].opening.original === 12, 'opening stock for an earlier day can be corrected, and left follows');
      ok(JSON.parse(sh.getItem('munchingo-stall-v1')).days['2026-12-18'].counted.kesari === 16, 'the counted figure is saved with the day');
      ok(/Stall fee/.test(body()) && /₹10,000/.test(body()), 'that day\'s expenses are shown with it');
      ok(!/after expenses/i.test(body()) || /box costs/i.test(body()), 'without box costs typed it does not guess a contribution');
      [['original', 137], ['ajwain', 137], ['kesari', 154], ['lite', 183], ['h3', 45], ['h4', 55]].forEach(([k, c]) => { const el = q(cd, '#st-cost-' + k); el.value = String(c); fire(cw, el, ['change']); });
      ok(/after expenses/i.test(body()) && /-₹9,247/.test(body()), 'with costs typed: contribution ₹753 less ₹10,000 expenses = -₹9,247: ' + body().slice(-160));
      pick('2026-12-17');
      ok(cd.querySelectorAll('#st-h-orders li').length === 35, 'every customer of the day is listed, not just the last 30 (got ' + cd.querySelectorAll('#st-h-orders li').length + ')');
      ok(num(cd, 'st-sales') === 1, 'looking at an earlier day does not change today\'s sale screen');
      v.close();
    }
  }

  ok(!/stall/.test(fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8')), 'stall page is not in the sitemap');
  console.log(`stall-page-test: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); console.log(`stall-page-test: ${pass} passed, ${fail} failed`); process.exit(1); });
