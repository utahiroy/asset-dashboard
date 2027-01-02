'use strict';
const $ = (s, r = document) => r.querySelector(s);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const fmt2 = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const jy = (n) => (n < 0 ? '−' : '') + '¥' + fmt(Math.abs(n));
const yen = (n) => (n < 0 ? '−' : n > 0 ? '+' : '') + '¥' + fmt(Math.abs(n));
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayN = (s) => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
const fromN = (n) => new Date(n * 86400000);
const md = (n) => (fromN(n).getUTCMonth() + 1) + '/' + fromN(n).getUTCDate();
const wd = (n) => WD[fromN(n).getUTCDay()];
const mdw = (n) => md(n) + ' ' + wd(n);
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const k in attrs) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); } for (const c of kids) e.append(c); return e; };
const SRC = { '実': ['●', 'Actual'], '推定': ['○', 'Estimate'], '申告': ['◇', 'Self-reported'] };
const mark = (k) => h('span', { class: 'g', title: SRC[k][1], 'aria-label': SRC[k][1] }, SRC[k][0]);
const GROUPS = [['cash', 'Cash', '--s1'], ['savings', 'Savings', '--s2'], ['invest', 'Invest', '--s3'], ['debt', 'Debt', '--warn']];
const LOOKS = ['keynote', 'glass'];
const state = { range: 'near' };
let D = null;

const LS = 'assets.wrapped';
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64enc = (u8) => btoa(String.fromCharCode(...u8));
const te = new TextEncoder();
const aesKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function openData(enc, raw) { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(enc.iv) }, await aesKey(raw), b64(enc.ct)))); }
async function pinKey(pin, salt) {
  const km = await crypto.subtle.importKey('raw', te.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function wrapKey(raw, pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await pinKey(pin, salt), raw);
  return { salt: b64enc(salt), iv: b64enc(iv), ct: b64enc(new Uint8Array(ct)) };
}
async function unwrapKey(w, pin) { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(w.iv) }, await pinKey(pin, b64(w.salt)), b64(w.ct))); }
function lockUI(label, btn, check, opt = {}) {
  const root = document.documentElement, form = $('#lock'), input = $('#pin'), msg = $('#lockmsg'), forget = $('#forget'), go = $('#lockbtn');
  root.classList.add('locked'); form.hidden = false; input.placeholder = label; go.textContent = btn; input.hidden = go.hidden = !!opt.noInput; forget.hidden = !opt.forget; msg.textContent = opt.msg || '';
  if (!opt.noInput) input.focus();
  forget.onclick = () => { try { localStorage.removeItem(LS); } catch (e) {} location.reload(); };
  return new Promise((resolve) => { form.onsubmit = async (ev) => {
    ev.preventDefault(); msg.textContent = '';
    try { const r = await check(input.value); input.value = ''; form.hidden = true; root.classList.remove('locked'); resolve(r); }
    catch (e) { msg.textContent = 'Retry'; input.select(); }
  }; });
}
// 開いたままのタブに鍵つきリンクを貼ると、hashだけが変わって再読み込みされない。鍵が付いたら読み直す
addEventListener('hashchange', () => { if (new URLSearchParams(location.hash.slice(1)).get('k')) location.reload(); });
async function loadData() {
  if (new URLSearchParams(location.search).get('locked') !== '1') { const r = await fetch('data.json', { cache: 'no-store' }); if (r.ok) return r.json(); }
  const er = await fetch('data.enc.json', { cache: 'no-store' }); if (!er.ok) throw new Error('no data');
  const enc = await er.json();
  const k = new URLSearchParams(location.hash.slice(1)).get('k');
  if (k) {
    let raw, data;
    try { raw = b64(k); data = await openData(enc, raw); } catch (e) { await lockUI('', '', null, { noInput: true, msg: 'Bad link' }); return new Promise(() => {}); }
    await lockUI('PIN (4+ digits)', 'Save', async (p) => { if (!/^\d{4,12}$/.test(p)) throw new Error('pin'); localStorage.setItem(LS, JSON.stringify(await wrapKey(raw, p))); return true; });
    history.replaceState(null, '', location.pathname + location.search);
    return data;
  }
  let w = null; try { w = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {}
  if (!w) { await lockUI('', '', null, { noInput: true, msg: 'Open the key link once on this device' }); return new Promise(() => {}); }
  return lockUI('PIN', 'Unlock', async (p) => openData(enc, await unwrapKey(w, p)), { forget: true });
}

function countUp() {
  const node = $('#total'), target = D.net.value;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { node.textContent = fmt(target); return; }
  const t0 = performance.now();
  const tick = (t) => { const k = Math.min(1, (t - t0) / 1100); node.textContent = fmt(k < 1 ? target * (1 - Math.pow(1 - k, 4)) : target); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

function renderHero() {
  $('#asof').textContent = D.as_of.slice(5, 10).replace('-', '/') + ' ' + D.as_of.slice(11, 16);
  $('#hero-label').title = 'Assets − Cards − Planned (to ' + md(dayN(D.net.month_end)) + ')';
  const eq = $('#eq'); eq.textContent = '';
  const add = (op, k, v, src) => { if (op) eq.append(h('li', { class: 'op', 'aria-hidden': 'true' }, op)); eq.append(h('li', { 'data-op': op }, h('span', { class: 'k' }, k), h('b', {}, v), src ? mark(src) : '')); };
  add('', 'Assets', jy(D.net.assets));
  if (D.net.cards) add('−', 'Cards', jy(D.net.cards));
  if (D.net.planned) add(D.net.planned > 0 ? '−' : '+', 'Planned', jy(Math.abs(D.net.planned)), D.net.planned_src);  // 入金予定が支払いより多いと足す側になる
  if (D.net.salary) add('+', 'Salary', jy(D.net.salary), '推定');
}

function renderAlert() {
  const box = $('#alert'); box.textContent = ''; box.className = 'alert';
  const low = D.low, gap = D.safety_line - low.balance, lowN = dayN(low.date);
  if (gap <= 0) box.classList.add('ok');
  box.append(
    h('p', { class: 'a-eyebrow' }, 'Low'),
    h('p', { class: 'a-date' }, MON[fromN(lowN).getUTCMonth()] + ' ' + fromN(lowN).getUTCDate()),
    h('p', { class: 'a-num' }, h('span', { class: 'unit' }, '¥'), fmt(low.balance)),
    h('p', { class: 'a-sub' }, h('b', {}, (gap > 0 ? '−' : '+') + jy(Math.abs(gap))), ' vs ' + jy(D.safety_line)));
}

function series() {
  const tN = dayN(D.today);
  const hist = new Map(D.history.map((p) => [dayN(p.date), p])), fc = new Map(D.forecast.map((p) => [dayN(p.date), p]));
  const first = dayN(D.history[0].date), end = dayN(D.forecast[D.forecast.length - 1].date);
  const out = []; let last = D.history[0].balance;
  for (let d = first; d <= end; d++) {
    if (d <= tN) { const p = hist.get(d); if (p) last = p.balance; out.push({ d, v: last, tx: p ? p.tx : [], kind: 'actual' }); }
    else { const p = fc.get(d); out.push({ d, v: p.balance, ev: p.events, kind: 'forecast' }); }
  }
  return { out, first, end, tN, fc };
}

function stepPath(pts, X, Y) {
  let d = 'M' + X(pts[0].d).toFixed(1) + ' ' + Y(pts[0].v).toFixed(1);
  for (let i = 1; i < pts.length; i++) { if (pts[i].v === pts[i - 1].v) continue; d += ' H' + X(pts[i].d).toFixed(1) + ' V' + Y(pts[i].v).toFixed(1); }
  return d + ' H' + X(pts[pts.length - 1].d).toFixed(1);
}

const axisLabel = (v) => (v === 0 ? '0' : (v / 10000) + '万');

function drawMain() {
  const host = $('#chart'); host.textContent = '';
  const W = Math.max(300, host.clientWidth), narrow = W < 560, H = narrow ? 320 : 440;
  const m = { t: 24, r: narrow ? 12 : 20, b: 28, l: narrow ? 40 : 52 };
  const S = series(), tN = S.tN, end = S.end;
  const start = state.range === 'near' ? Math.max(S.first, tN - 60) : S.first;
  const vis = S.out.filter((s) => s.d >= start);
  const maxV = Math.max(...vis.map((s) => s.v), D.safety_line);
  const step = maxV > 1500000 ? 500000 : maxV > 700000 ? 250000 : 100000;
  const ymax = Math.ceil(maxV * 1.06 / step) * step;
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const X = (d) => m.l + (d - start) / (end - start) * iw, Y = (v) => m.t + ih - v / ymax * ih;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', tabindex: '0', 'aria-label': 'SMBC balance, actual and forecast' });
  const defs = el('defs'); const g = el('linearGradient', { id: 'ga', x1: '0', y1: '0', x2: '0', y2: '1' });
  g.append(el('stop', { offset: '0%', style: 'stop-color:var(--line);stop-opacity:.28' }), el('stop', { offset: '100%', style: 'stop-color:var(--line);stop-opacity:0' }));
  const gl = el('linearGradient', { id: 'gl', gradientUnits: 'userSpaceOnUse', x1: m.l, y1: 0, x2: W - m.r, y2: 0 });
  [['0%', '#5e5ce6'], ['35%', '#0a84ff'], ['70%', '#64d2ff'], ['100%', '#30d5c8']].forEach(([o, c]) => gl.append(el('stop', { offset: o, 'stop-color': c })));
  defs.append(g, gl); svg.append(defs);
  for (let v = 0; v <= ymax; v += step) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--base)' : 'var(--grid)', 'stroke-width': 1 }));
    svg.append(el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axisLabel(v)));
  }
  for (let d = start; d <= end; d++) {
    const dd = fromN(d);
    if (dd.getUTCDate() === 1) svg.append(el('text', { x: X(d), y: H - 8, 'text-anchor': 'middle' }, dd.getUTCMonth() === 0 ? String(dd.getUTCFullYear()) : MON[dd.getUTCMonth()]));
  }
  svg.append(el('rect', { x: X(tN), y: m.t, width: X(end) - X(tN), height: ih, fill: 'var(--tint)' }));
  svg.append(el('line', { x1: X(tN), x2: X(tN), y1: m.t, y2: m.t + ih, stroke: 'var(--base)', 'stroke-dasharray': '2 3' }));
  svg.append(el('text', { x: X(tN) - 8, y: m.t + 12, 'text-anchor': 'end' }, 'Actual'), el('text', { x: X(tN) + 8, y: m.t + 12 }, 'Forecast'));
  svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(D.safety_line), y2: Y(D.safety_line), stroke: 'var(--warn)', 'stroke-dasharray': '4 4', 'stroke-width': 1.25 }));
  svg.append(el('text', { x: m.l + 6, y: Y(D.safety_line) - 6 }, 'Floor ' + jy(D.safety_line)));
  const act = vis.filter((s) => s.kind === 'actual');
  const fcFull = S.out.filter((s) => s.d >= tN);
  const ap = stepPath(act, X, Y);
  svg.append(el('path', { d: ap + ' V' + Y(0) + ' H' + X(act[0].d) + ' Z', fill: 'url(#ga)' }));
  svg.append(el('path', { d: ap, fill: 'none', stroke: 'var(--line)', 'stroke-linejoin': 'round', class: 'ln-actual' }));
  svg.append(el('path', { d: stepPath(fcFull, X, Y), fill: 'none', stroke: 'var(--line)', 'stroke-dasharray': '7 5', 'stroke-linejoin': 'round', class: 'ln-fc' }));
  const rank = { '実': 0, '推定': 1, '申告': 2 }; const byDay = new Map();
  D.events.forEach((e) => { const n = dayN(e.date); const cur = byDay.get(n); if (!cur || rank[e.src] > rank[cur]) byDay.set(n, e.src); });
  byDay.forEach((src, n) => {
    const p = S.fc.get(n); if (!p || n < start) return; const x = X(n), y = Y(p.balance);
    if (src === '実') svg.append(el('circle', { cx: x, cy: y, r: 6, fill: 'var(--ink)', stroke: 'var(--surface)', 'stroke-width': 2 }));
    else if (src === '推定') svg.append(el('circle', { cx: x, cy: y, r: 6, fill: 'var(--surface)', stroke: 'var(--ink)', 'stroke-width': 2.5 }));
    else svg.append(el('polygon', { points: [[x, y - 8], [x + 8, y], [x, y + 8], [x - 8, y]].map((q) => q.join(',')).join(' '), fill: 'var(--surface)', stroke: 'var(--ink)', 'stroke-width': 2.5 }));
  });
  const ln = dayN(D.low.date), lx = X(ln), ly = Y(D.low.balance);
  if (ln >= start) {
    svg.append(el('circle', { cx: lx, cy: ly, r: 9, fill: 'none', stroke: 'var(--warn)', 'stroke-width': 2.5 }));
    if (!narrow) {
    const HALO = 'paint-order:stroke;stroke:var(--halo);stroke-width:4px;stroke-linejoin:round';
    svg.append(el('text', { x: lx - 12, y: ly - 32, 'text-anchor': 'end', class: 'lbl-ink', style: HALO }, jy(D.low.balance)), el('text', { x: lx - 12, y: ly - 17, 'text-anchor': 'end', style: HALO }, mdw(ln)));
    }
  }
  const cross = el('line', { y1: m.t, y2: m.t + ih, stroke: 'var(--ink2)', 'stroke-width': 1, visibility: 'hidden' });
  const dot = el('circle', { r: 5, fill: 'var(--ink)', stroke: 'var(--surface)', 'stroke-width': 2, visibility: 'hidden' });
  svg.append(cross, dot);
  const hit = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent' }); svg.append(hit);
  const tip = h('div', { class: 'tip' }); tip.hidden = true;
  host.append(svg, tip);
  let cur = tN;
  const show = (d) => {
    d = Math.max(start, Math.min(end, d)); const s = S.out[d - S.first]; if (!s) return; cur = d;
    const x = X(d), y = Y(s.v); cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('visibility', 'visible');
    tip.textContent = '';
    tip.append(h('div', { class: 'd' }, h('span', {}, mdw(d)), h('span', {}, s.kind === 'actual' ? 'Actual' : 'Forecast')), h('div', { class: 'v' }, jy(s.v)));
    if (s.kind === 'actual') s.tx.forEach(([k, a]) => tip.append(h('div', { class: 'r' }, h('span', {}, k), h('em', {}, yen(a)))));
    else s.ev.forEach(([k, a, src]) => tip.append(h('div', { class: 'r' }, h('span', {}, k), h('em', {}, yen(a)), mark(src))));
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight; let left = x + 14; if (left + tw > W) left = x - tw - 14; if (left < 0) left = 4;
    tip.style.left = left + 'px'; tip.style.top = Math.max(0, Math.min(y - th / 2, H - th - 30)) + 'px';
  };
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
  const at = (ev) => { const r = svg.getBoundingClientRect(); const x = (ev.clientX - r.left) * (W / r.width); return Math.round(start + (x - m.l) / iw * (end - start)); };
  hit.addEventListener('pointermove', (ev) => show(at(ev))); hit.addEventListener('pointerdown', (ev) => show(at(ev))); hit.addEventListener('pointerleave', hide);
  svg.addEventListener('keydown', (ev) => { if (ev.key === 'ArrowLeft') { show(cur - 1); ev.preventDefault(); } else if (ev.key === 'ArrowRight') { show(cur + 1); ev.preventDefault(); } else if (ev.key === 'Escape') hide(); });
  svg.addEventListener('blur', hide);
}

function renderChartExtras() {
  const lg = $('#chartlegend'); lg.textContent = '';
  lg.append(h('li', {}, h('span', { class: 'ln' }), 'Actual'), h('li', {}, h('span', { class: 'ln dash' }), 'Forecast'), h('li', {}, h('span', { class: 'ln dash', style: 'border-color:var(--warn)' }), 'Floor'));
  const S = series(); const rows = []; const lastOfMonth = new Map();
  S.out.filter((s) => s.kind === 'actual').forEach((s) => lastOfMonth.set(fromN(s.d).toISOString().slice(0, 7), s));
  lastOfMonth.forEach((s) => rows.push([s.d, s.v, '', '実']));
  S.out.filter((s) => s.kind === 'forecast' && s.ev.length).forEach((s) => rows.push([s.d, s.v, s.ev.map((e) => e[0] + ' ' + yen(e[1])).join(', '), s.ev.map((e) => e[2]).sort((a, b) => ({ '実': 0, '推定': 1, '申告': 2 }[b] - { '実': 0, '推定': 1, '申告': 2 }[a]))[0]]));
  const t = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Balance'), h('th', {}, 'Items'), h('th', {}, ''))));
  const tb = h('tbody', {}); rows.forEach(([d, v, c, src]) => tb.append(h('tr', {}, h('td', {}, md(d)), h('td', {}, jy(v)), h('td', {}, c), h('td', {}, SRC[src][0])))); t.append(tb);
  const box = $('#charttable'); box.textContent = ''; box.append(t);
}

function renderEvents() {
  const ol = $('#events'); ol.textContent = '';
  const fc = new Map(D.forecast.map((p) => [dayN(p.date), p]));
  let lastMon = -1;
  D.events.forEach((e) => {
    const n = dayN(e.date), p = fc.get(n), mo = fromN(n).getUTCMonth();
    if (mo !== lastMon) { ol.append(h('li', { class: 'mh' }, MON[mo])); lastMon = mo; }
    ol.append(h('li', { class: e.date === D.low.date ? 'low' : '', title: e.note || '' },
      h('div', { class: 'dt' }, md(n), h('small', {}, wd(n))),
      h('div', { class: 'nm' }, e.label, mark(e.src)),
      h('div', { class: 'am' }, h('span', { class: e.amount > 0 ? 'pos' : '' }, yen(e.amount)), h('small', {}, '→ ' + jy(p.balance)))));
  });
}

function drawMonths() {
  const host = $('#months'); host.textContent = '';
  const W = Math.max(280, host.clientWidth), H = 260, m = { t: 14, r: 6, b: 28, l: 42 };
  const ms = D.months;
  const S = [['In', '--s1', (r) => r.in || 0], ['Cards', '--s2', (r) => -(r.cards || 0)], ['SBI', '--s3', (r) => -(r.sbi || 0)]];
  const maxV = Math.max(...ms.flatMap((r) => S.map((s) => s[2](r))));
  const step = maxV > 600000 ? 200000 : 100000, ymax = Math.ceil(maxV * 1.05 / step) * step;
  const iw = W - m.l - m.r, ih = H - m.t - m.b, gw = iw / ms.length, bw = Math.max(6, Math.min(16, (gw - 14) / 3 - 2));
  const Y = (v) => m.t + ih - v / ymax * ih;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Monthly in, cards, SBI' });
  for (let v = 0; v <= ymax; v += step) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--base)' : 'var(--grid)' }));
    svg.append(el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axisLabel(v)));
  }
  const tip = h('div', { class: 'tip' }); tip.hidden = true;
  ms.forEach((r, i) => {
    const gx = m.l + i * gw + (gw - (3 * bw + 4)) / 2; const mon = MON[Number(r.month.slice(5)) - 1]; const part = r.month === D.today.slice(0, 7);
    svg.append(el('text', { x: m.l + i * gw + gw / 2, y: H - 8, 'text-anchor': 'middle' }, mon + (part ? '*' : '')));
    S.forEach(([name, c, f], j) => {
      const v = f(r); if (v <= 0) return; const x = gx + j * (bw + 2), y = Y(v), hh = Y(0) - y, rr = Math.min(4, bw / 2, hh);
      const bar = el('path', { d: 'M' + x + ',' + (y + hh) + ' V' + (y + rr) + ' Q' + x + ',' + y + ' ' + (x + rr) + ',' + y + ' H' + (x + bw - rr) + ' Q' + (x + bw) + ',' + y + ' ' + (x + bw) + ',' + (y + rr) + ' V' + (y + hh) + ' Z', fill: 'var(' + c + ')', tabindex: '0', role: 'img', 'aria-label': mon + ' ' + name + ' ' + jy(v) });
      const on = () => { tip.textContent = ''; tip.append(h('div', { class: 'd' }, h('span', {}, part ? mon + ' to ' + md(dayN(D.today)) : mon), h('span', {}, name)), h('div', { class: 'v' }, jy(v))); tip.hidden = false; const tw = tip.offsetWidth; let left = x + bw + 10; if (left + tw > W) left = x - tw - 10; tip.style.left = Math.max(0, left) + 'px'; tip.style.top = Math.max(0, y - 30) + 'px'; };
      bar.addEventListener('pointerenter', on); bar.addEventListener('focus', on); bar.addEventListener('pointerleave', () => { tip.hidden = true; }); bar.addEventListener('blur', () => { tip.hidden = true; });
      svg.append(bar);
    });
  });
  host.append(svg, tip);
  const lg = $('#monthlegend'); lg.textContent = '';
  S.forEach(([name, c]) => lg.append(h('li', {}, h('span', { class: 'sw', style: 'background:var(' + c + ')' }), name)));
  lg.append(h('li', {}, '* to date'));
}

function renderAccounts() {
  const box = $('#accounts'); box.textContent = ''; const bar = $('#groupbar'); bar.textContent = '';
  GROUPS.forEach(([k, name, c]) => {
    const items = D.accounts.filter((a) => a.group === k && a.jpy !== 0); if (!items.length) return;
    const sum = items.reduce((s, a) => s + a.jpy, 0);
    if (k !== 'debt') bar.append(h('i', { style: 'flex:' + sum + ' 1 0;background:var(' + c + ')', title: name + ' ' + jy(sum) }));
    const solo = items.length === 1 && items[0].label === name;
    box.append(h('div', { class: 'group-title' }, h('span', {}, h('i', { class: 'sw', style: 'background:var(' + c + ')' }), name), h('b', {}, jy(sum), solo ? mark(items[0].src) : '')));
    if (solo) return;
    const ul = h('ul', { class: 'rows' });
    items.forEach((a) => {
      const sub = a.usd != null ? h('small', {}, '$' + fmt2(a.usd)) : a.pnl != null ? h('small', { class: a.pnl < 0 ? 'neg' : 'pos' }, yen(a.pnl)) : a.at ? h('small', {}, md(dayN(a.at))) : '';
      ul.append(h('li', { title: a.note || '' }, h('div', {}, a.label, sub), mark(a.src), h('div', { class: 'am' }, jy(a.jpy))));
    });
    box.append(ul);
  });
  const r = $('#recv'); r.textContent = '';
  D.receivables.forEach((x) => r.append(h('li', { title: x.note || '' }, h('div', {}, x.label), mark(x.src), h('div', { class: 'am' }, jy(x.value)))));
}

function renderFoot() {
  const f = $('#foot'); f.textContent = '';
  ['実', '推定', '申告'].forEach((k) => f.append(h('span', {}, SRC[k][0] + ' ' + SRC[k][1])));
  f.append(h('span', {}, '$1 = ' + jy(D.fx.value) + ' ○'), h('span', {}, 'Floor ' + jy(D.safety_line) + ' ○'));
}

const OUT = { on: new Map(), rate: 0, range: 13 };
const RANGES = [['1Y', 13], ['5Y', 61], ['30Y', 1e9]];
function outlookRows(full) {
  const O = D.outlook; let { cash, savings, invest } = O.start; let principal = invest; const rows = [{ m: 'now', i: 0, cash, savings, invest, principal, net: cash + savings + invest }];
  O.months.forEach((m, i) => {
    invest *= 1 + OUT.rate / 100 / 12;
    O.items.forEach((it) => { const f = OUT.on.get(it.id) && it.flows[m]; if (f) { cash += f.cash; savings += f.savings; invest += f.invest; principal += f.invest; } });
    rows.push({ m, i: i + 1, cash, savings, invest, principal, net: cash + savings + invest });
  });
  return full ? rows : rows.slice(0, OUT.range + 1);
}
const monLabel = (m) => (m === 'now' ? 'Now' : m.slice(5) === '01' ? m.slice(0, 4) : MON[Number(m.slice(5)) - 1]);
const man = (n) => '¥' + fmt(n / 10000) + '万';
function drawOutlook() {
  const O = D.outlook, host = $('#ochart'); host.textContent = '';
  const rows = outlookRows(), n = rows.length - 1, long = n > 14;
  const W = Math.max(300, host.clientWidth), narrow = W < 560, H = narrow ? 300 : 380, m = { t: 30, r: narrow ? 14 : 24, b: 28, l: narrow ? 40 : 52 };
  const all = rows.flatMap((r) => [r.net, r.cash, r.invest, r.principal]);
  const lo = Math.min(0, ...all), hi = Math.max(...all);
  const span = hi - lo, step = span > 60000000 ? 20000000 : span > 30000000 ? 10000000 : span > 15000000 ? 5000000 : span > 6000000 ? 2000000 : span > 3000000 ? 1000000 : span > 1500000 ? 500000 : 250000;
  const ymin = Math.floor(lo * 1.05 / step) * step, ymax = Math.ceil(hi * 1.05 / step) * step;
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const X = (i) => m.l + i / n * iw, Y = (v) => m.t + ih - (v - ymin) / (ymax - ymin) * ih;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', tabindex: '0', 'aria-label': 'Outlook: net worth, cash, invest by month' });
  for (let v = ymin; v <= ymax; v += step) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--base)' : 'var(--grid)', 'stroke-width': v === 0 ? 1.5 : 1 }));
    svg.append(el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axisLabel(v)));
  }
  const yrEvery = n > 200 ? 5 : n > 100 ? 2 : 1;
  rows.forEach((r, i) => {
    if (long) { const y = Number(r.m.slice(0, 4)); if (r.m === 'now' || (r.m.slice(5) === '01' && y % yrEvery === 0 && (!narrow || y % (yrEvery * 2) === 0))) svg.append(el('text', { x: X(i), y: H - 8, 'text-anchor': i === 0 ? 'start' : 'middle' }, r.m === 'now' ? 'Now' : String(y))); }
    else if (!narrow || i % 2 === 0) svg.append(el('text', { x: X(i), y: H - 8, 'text-anchor': 'middle' }, monLabel(r.m)));
  });
  const path = (k) => rows.map((r, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(r[k]).toFixed(1)).join(' ');
  const defs = el('defs'), g = el('linearGradient', { id: 'oa', x1: '0', y1: '0', x2: '0', y2: '1' });
  g.append(el('stop', { offset: '0%', style: 'stop-color:var(--line);stop-opacity:.26' }), el('stop', { offset: '100%', style: 'stop-color:var(--line);stop-opacity:0' })); defs.append(g); svg.append(defs);
  svg.append(el('path', { d: path('net') + ' V' + Y(Math.max(0, ymin)) + ' H' + X(0) + ' Z', fill: 'url(#oa)' }));
  svg.append(el('path', { d: path('principal'), fill: 'none', stroke: 'var(--s3)', 'stroke-width': 2, 'stroke-dasharray': '2 5', 'stroke-linecap': 'round' }));
  svg.append(el('path', { d: path('invest'), fill: 'none', stroke: 'var(--s3)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
  svg.append(el('path', { d: path('cash'), fill: 'none', stroke: 'var(--s2)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
  svg.append(el('path', { d: path('net'), fill: 'none', stroke: 'var(--line)', 'stroke-width': 3.5, 'stroke-linejoin': 'round', class: 'ln-out' }));
  const HALO = 'paint-order:stroke;stroke:var(--surface);stroke-width:4px;stroke-linejoin:round';
  const byMonth = new Map();
  O.items.filter((it) => !it.monthly && OUT.on.get(it.id)).forEach((it) => Object.keys(it.flows).forEach((mo) => byMonth.set(mo, (byMonth.get(mo) || []).concat(it.label))));
  let prevI = -9, prevLevel = 0;
  [...byMonth.entries()].sort((x, y) => rows.findIndex((r) => r.m === x[0]) - rows.findIndex((r) => r.m === y[0])).forEach(([mo, labels]) => { const r = rows.find((x) => x.m === mo); if (!r) return;
    const level = r.i - prevI <= 2 ? 1 - prevLevel : 0; prevI = r.i; prevLevel = level;
    const text = [...new Set(labels.map((l) => l.replace(/ \+$/, '')))].join(' + ');
    svg.append(el('circle', { cx: X(r.i), cy: Y(r.net), r: long ? 4 : 6, fill: 'var(--surface)', stroke: 'var(--ink)', 'stroke-width': 2.5 }));
    if (!long) svg.append(el('text', { x: X(r.i), y: Y(r.net) - 14 - level * 17, 'text-anchor': r.i > n - 2 ? 'end' : 'middle', class: 'lbl-ink', style: HALO }, text)); });
  const worst = rows.slice(1).reduce((a, r) => (r.cash < a.cash ? r : a), rows[1]);
  if (worst.cash < 0) {
    svg.append(el('circle', { cx: X(worst.i), cy: Y(worst.cash), r: 9, fill: 'none', stroke: 'var(--warn)', 'stroke-width': 2.5 }));
    svg.append(el('text', { x: X(worst.i) - 14, y: Y(worst.cash) - 14, 'text-anchor': 'end', class: 'lbl-ink', style: HALO }, jy(worst.cash)));
  }
  svg.append(el('circle', { cx: X(0), cy: Y(rows[0].net), r: 5, fill: 'var(--ink)', stroke: 'var(--surface)', 'stroke-width': 2 }));
  const cross = el('line', { y1: m.t, y2: m.t + ih, stroke: 'var(--ink2)', visibility: 'hidden' }); svg.append(cross);
  const hit = el('rect', { x: m.l - 10, y: m.t, width: iw + 20, height: ih, fill: 'transparent' }); svg.append(hit);
  const tip = h('div', { class: 'tip' }); tip.hidden = true; host.append(svg, tip);
  const show = (ev) => { const r0 = svg.getBoundingClientRect(); const x = (ev.clientX - r0.left) * (W / r0.width); const i = Math.max(0, Math.min(n, Math.round((x - m.l) / iw * n))); const r = rows[i];
    cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('visibility', 'visible'); tip.textContent = '';
    tip.append(h('div', { class: 'd' }, h('span', {}, r.m === 'now' ? 'Now' : MON[Number(r.m.slice(5)) - 1] + ' ' + r.m.slice(0, 4))), h('div', { class: 'v' }, jy(r.net)));
    [['Cash', r.cash, '--s2'], ['Savings', r.savings, '--s1'], ['Invest', r.invest, '--s3'], ['Gain', r.invest - r.principal, '--s3']].forEach(([k, v, c]) => tip.append(h('div', { class: 'r' }, h('span', { class: 'k', style: 'border-color:var(' + c + ')' }), h('span', {}, k), h('em', { class: v < 0 ? 'neg' : '' }, jy(v)))));
    (byMonth.get(r.m) || []).forEach((l) => tip.append(h('div', { class: 'r' }, h('span', {}, l))));
    tip.hidden = false; const tw = tip.offsetWidth; let left = X(i) + 14; if (left + tw > W) left = X(i) - tw - 14; tip.style.left = Math.max(0, left) + 'px'; tip.style.top = '8px'; };
  hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show); hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
  const lg = $('#olegend'); lg.textContent = '';
  [['Net', '--line'], ['Cash after cards', '--s2'], ['Invest', '--s3']].forEach(([k, c]) => lg.append(h('li', {}, h('span', { class: 'ln', style: 'border-color:var(' + c + ')' }), k)));
  lg.append(h('li', {}, h('span', { class: 'ln dash', style: 'border-color:var(--s3)' }), 'Principal'));
  const yt = $('#oyears'); yt.textContent = ''; const fr = outlookRows(true);
  yt.append(h('thead', {}, h('tr', {}, ...['', 'Principal', 'Value', 'Gain'].map((x) => h('th', {}, x)))));
  const yb = h('tbody', {}); [10, 20, 30].forEach((y) => { const r = fr[Math.min(fr.length - 1, y * 12)]; yb.append(h('tr', {}, h('td', {}, y + 'Y · ' + r.m.slice(0, 4)), h('td', {}, man(r.principal)), h('td', {}, man(r.invest)), h('td', { class: 'pos' }, '+' + man(r.invest - r.principal)))); }); yt.append(yb);
  const last = rows[n], t = $('#otiles'); t.textContent = '';
  [['Net', last.net, rows[0].net], ['Cash', last.cash, rows[0].cash], ['Savings', last.savings, rows[0].savings], ['Invest', last.invest, rows[0].invest], ['Gain', last.invest - last.principal, 0]].forEach(([k, v, v0]) =>
    t.append(h('div', { class: 'tile' }, h('span', { class: 'k' }, k + ' ' + MON[Number(last.m.slice(5)) - 1] + ' ' + last.m.slice(2, 4)), h('b', { class: v < 0 ? 'neg' : '' }, jy(v)), h('small', { class: v - v0 < 0 ? 'neg' : 'pos' }, yen(v - v0)))));
}
function renderOutlookControls() {
  const O = D.outlook; if (!O) { $('#t-outlook').hidden = true; return; }
  O.items.forEach((it) => OUT.on.set(it.id, it.on)); OUT.rate = O.market.default;
  const chips = $('#chips'); chips.textContent = '';
  ['Monthly', 'Events', 'Career'].forEach((g) => {
    const cs = h('div', { class: 'cs' }), row = h('div', { class: 'chiprow' }, h('span', { class: 'gl' }, g), cs);
    O.items.filter((it) => it.group === g).forEach((it) => {
      const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(OUT.on.get(it.id)), title: it.note }, h('span', {}, it.label + (it.tbd ? ' ?' : '')), h('em', {}, yen(it.display) + (it.monthly ? '/mo' : '')));
      b.addEventListener('click', () => { OUT.on.set(it.id, !OUT.on.get(it.id)); b.setAttribute('aria-pressed', String(OUT.on.get(it.id))); drawOutlook(); });
      cs.append(b);
    });
    chips.append(row);
  });
  const rg = $('#orange'); rg.textContent = '';
  RANGES.forEach(([k, months]) => { const b = h('button', { type: 'button', 'aria-pressed': String(months === OUT.range) }, k); b.addEventListener('click', () => { OUT.range = months; rg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); drawOutlook(); }); rg.append(b); });
  const mk = $('#mkt'); mk.textContent = ''; mk.title = 'Return per year, after inflation (today\'s yen). An assumption, not a forecast.';
  O.market.options.forEach((r) => { const b = h('button', { type: 'button', 'aria-pressed': String(r === OUT.rate) }, r + '%'); b.addEventListener('click', () => { OUT.rate = r; mk.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); drawOutlook(); }); mk.append(b); });
}
// Free = 下限を割らずに今使える額。月ごとの口座の最低額（給料日の前）から下限を引き、先の月の最小値を取る（先に落ち込む月があれば、今は使えない）
const monYr = (m) => MON[Number(m.slice(5)) - 1] + ' ' + m.slice(0, 4);
function freeRows() {
  const O = D.outlook, F = D.safety_line, all = outlookRows(true), rows = all.slice(1), B = O.bank || { late: [], float: 0, low: {} };
  const lateIn = (m) => O.items.reduce((s, it) => s + (B.late.includes(it.id) && OUT.on.get(it.id) && it.flows[m] ? it.flows[m].cash : 0), 0);
  // カードで払う予定（paid）は、払う月まで口座が減らない
  const unpaid = (m) => O.items.reduce((s, it) => s + (it.paid && m < it.paid && OUT.on.get(it.id) ? Object.keys(it.flows).reduce((t, mo) => t + (mo <= m ? it.flows[mo].cash : 0), 0) : 0), 0);
  const lowOf = (r) => (B.low[r.m] != null ? B.low[r.m] : r.cash - lateIn(r.m) - unpaid(r.m) + B.float);
  const free = rows.map((r) => lowOf(r) - F);
  const bind = rows.map((r) => r.m);
  for (let i = free.length - 2; i >= 0; i--) { if (free[i + 1] < free[i]) { free[i] = free[i + 1]; bind[i] = bind[i + 1]; } }
  return rows.map((r, i) => {
    const base = O.items.reduce((s, it) => s + (it.monthly && OUT.on.get(it.id) && it.flows[r.m] ? it.flows[r.m].cash : 0), 0);
    return { m: r.m, low: lowOf(r), head: lowOf(r) - F, free: free[i], bind: bind[i], base, flow: r.cash - all[i].cash };
  });
}
const gapText = (n) => jy(Math.abs(n)) + (n < 0 ? ' under' : ' over') + ' Floor';
function drawFree() {
  const box = $('#free'); if (!D.outlook) { box.hidden = true; return; }
  const F = D.safety_line, fr = freeRows(), N = Math.min(12, fr.length), vis = fr.slice(0, N);
  const now = fr[0].free, worst = fr.reduce((a, r) => (r.head < a.head ? r : a), fr[0]);
  const ff = fr.find((r) => r.free > 0), f100 = fr.find((r) => r.free >= 100000), spend = (r) => Math.max(0, r.free);
  box.classList.toggle('short', now <= 0);
  $('#free-v').textContent = fmt(spend(fr[0]));
  const fl = $('#free-floor'); fl.textContent = ''; fl.append('Keeps ' + jy(F) + ' ', mark('推定'));
  const tiles = $('#ftiles'); tiles.textContent = '';
  const tile = (k, b, small, cls) => tiles.append(h('div', { class: 'tile' }, h('span', { class: 'k' }, k), h('b', { class: cls || '' }, b), h('small', {}, small || '')));
  tile('Low', jy(worst.low), monYr(worst.m) + ' · ' + gapText(worst.head), worst.head < 0 ? 'neg' : '');
  tile('Free from', !ff ? '—' : ff === fr[0] ? 'Now' : monYr(ff.m), ff && ff !== fr[0] ? jy(ff.free) + ' to spend' : '', ff ? 'pos' : '');  // 今月の額は、上の1つだけを出す
  tile('¥100k from', !f100 ? '—' : f100 === fr[0] ? 'Now' : monYr(f100.m), f100 ? jy(f100.free) + ' to spend' : '', f100 ? 'pos' : '');

  // 今月末までに使ってよい額。/money-check の回に計算して固定する（朝の自動更新では変えない）。数字はこの1つだけ
  const wk = $('#wtiles'), al = D.allowance, md = (s) => Number(s.slice(5, 7)) + '/' + Number(s.slice(8, 10)); wk.textContent = ''; wk.hidden = false; $('.free-num').hidden = true;
  wk.append(h('div', { class: 'tile' }, h('span', { class: 'k' }, al ? 'Until ' + md(al.until) : 'This month'), h('b', { class: al && al.yen > 0 ? 'pos' : 'neg' }, al ? jy(al.yen) : '—'), h('small', {}, al ? 'Set ' + md(al.set_on) : 'Money check')));

  // 棒は、その月に使っても、先で口座が下限を割らない額（マイナスにならない）。0の月は短い橙の印
  const host = $('#fchart'); host.textContent = '';
  const W = Math.max(300, host.clientWidth), narrow = W < 560, H = narrow ? 200 : 240, m = { t: 14, r: 8, b: 26, l: narrow ? 40 : 52 };
  const hi = Math.max(100000, ...vis.map(spend));
  const step = [25000, 50000, 100000, 200000, 250000, 500000, 1000000, 2000000].find((x) => hi / x <= 4) || 5000000;
  const ymax = Math.ceil(hi / step) * step, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const Y = (v) => m.t + ih - Math.max(0, v) / ymax * ih, bw = iw / N, X = (i) => m.l + i * bw;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', tabindex: '0', 'aria-label': 'Amount you can spend without going under the floor, by month' });
  for (let v = 0; v <= ymax; v += step) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--base)' : 'var(--grid)', 'stroke-width': v === 0 ? 1.5 : 1 }));
    svg.append(el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axisLabel(v)));
  }
  vis.forEach((r, i) => {
    const w = Math.max(3, bw * 0.68), x = X(i) + (bw - w) / 2, v = spend(r), hh = v > 0 ? Math.max(2, Y(0) - Y(v)) : 3;
    svg.append(el('rect', { x, y: Y(0) - hh, width: w, height: hh, rx: Math.min(4, w / 2), fill: v > 0 ? 'var(--good)' : 'var(--s2)' }));
    const mo = Number(r.m.slice(5)); if (mo === 1 || mo === 7 || (!narrow && (mo === 4 || mo === 10))) svg.append(el('text', { x: X(i) + bw / 2, y: H - 8, 'text-anchor': 'middle' }, mo === 1 ? r.m.slice(0, 4) : MON[mo - 1]));
  });
  const cross = el('rect', { y: m.t, height: ih, width: bw, fill: 'var(--ink2)', 'fill-opacity': '0.12', visibility: 'hidden' }); svg.append(cross);
  const hit = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent' }); svg.append(hit);
  const tip = h('div', { class: 'tip' }); tip.hidden = true; host.append(svg, tip);
  const evs = new Map(); D.outlook.items.filter((it) => !it.monthly && OUT.on.get(it.id)).forEach((it) => Object.keys(it.flows).forEach((mo) => evs.set(mo, (evs.get(mo) || []).concat(it.label))));
  const show = (ev) => { const r0 = svg.getBoundingClientRect(), x = (ev.clientX - r0.left) * (W / r0.width), i = Math.max(0, Math.min(N - 1, Math.floor((x - m.l) / bw))), r = vis[i];
    cross.setAttribute('x', X(i)); cross.setAttribute('visibility', 'visible'); tip.textContent = '';
    tip.append(h('div', { class: 'd' }, h('span', {}, monYr(r.m)), h('span', {}, 'Free')), h('div', { class: 'v ' + (spend(r) > 0 ? 'pos' : '') }, jy(spend(r))), h('div', { class: 'r' }, h('span', {}, 'Tightest: ' + monYr(r.bind))));
    [...new Set((evs.get(r.m) || []).map((l) => l.replace(/ \+$/, '')))].forEach((l) => tip.append(h('div', { class: 'r' }, h('span', {}, l))));
    tip.hidden = false; const tw = tip.offsetWidth; let left = X(i) + bw + 8; if (left + tw > W) left = X(i) - tw - 8; tip.style.left = Math.max(0, left) + 'px'; tip.style.top = '8px'; };
  hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show); hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });

  const t = h('table', {}, h('thead', {}, h('tr', {}, ...['Month', 'Free', 'Tightest'].map((x) => h('th', {}, x)))));
  const tb = h('tbody', {}); vis.forEach((r) => tb.append(h('tr', {}, h('td', {}, monYr(r.m)), h('td', { class: spend(r) > 0 ? 'pos' : '' }, jy(spend(r))), h('td', {}, monYr(r.bind))))); t.append(tb);
  const tbox = $('#ftable'); tbox.textContent = ''; tbox.append(t);
}
// 通年の決算。D.annual がある時だけタブを出す
const PIE = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'];
const pct = (v, t) => (v / t >= 0.095 ? Math.round(v / t * 100) : Math.round(v / t * 1000) / 10) + '%';
function drawPie(host, items, caption) {
  host.textContent = '';
  const total = items.reduce((s, x) => s + x.v, 0), S = 240, C = S / 2, R = 116, r = 74;
  const svg = el('svg', { viewBox: '0 0 ' + S + ' ' + S, role: 'img', 'aria-label': caption + ' ' + jy(total) });
  const name = el('text', { x: C, y: C - 12, 'text-anchor': 'middle', class: 'pie-k' }, caption);
  const num = el('text', { x: C, y: C + 16, 'text-anchor': 'middle', class: 'pie-v' }, jy(total));
  const show = (it) => { name.textContent = it ? it.label + ' ' + pct(it.v, total) : caption; num.textContent = jy(it ? it.v : total); };
  const at = (a, d) => (C + d * Math.cos(a)).toFixed(2) + ' ' + (C + d * Math.sin(a)).toFixed(2);
  let a = -Math.PI / 2;
  items.forEach((it, i) => {
    const b = a + Math.min(0.99999, it.v / total) * 2 * Math.PI, big = b - a > Math.PI ? 1 : 0;
    const p = el('path', { d: 'M' + at(a, R) + ' A' + R + ' ' + R + ' 0 ' + big + ' 1 ' + at(b, R) + ' L' + at(b, r) + ' A' + r + ' ' + r + ' 0 ' + big + ' 0 ' + at(a, r) + ' Z', fill: 'var(' + PIE[i] + ')', stroke: 'var(--halo)', 'stroke-width': 2, tabindex: '0', role: 'img', 'aria-label': it.label + ' ' + jy(it.v) + ' ' + pct(it.v, total) });
    ['pointerenter', 'pointerdown', 'focus'].forEach((e) => p.addEventListener(e, () => show(it)));
    ['pointerleave', 'blur'].forEach((e) => p.addEventListener(e, () => show(null)));
    svg.append(p); a = b;
  });
  svg.append(name, num);
  const list = h('ul', { class: 'plist' });
  items.forEach((it, i) => {
    const line = () => [h('span', { class: 'n' }, h('i', { class: 'sw', style: 'background:var(' + PIE[i] + ')' }), it.label), h('span', { class: 'p' }, pct(it.v, total)), h('b', {}, jy(it.v))];
    if (it.subs && it.subs.length > 1) {
      const d = h('details', {}, h('summary', { class: 'row' }, ...line()));
      it.subs.forEach(([k, v]) => d.append(h('div', { class: 'row sub' }, h('span', { class: 'n' }, k), h('span', { class: 'p' }), h('b', {}, jy(v)))));
      list.append(h('li', {}, d));
    } else list.append(h('li', {}, h('div', { class: 'row' }, ...line())));
  });
  host.append(svg, list);
}
function drawYearMonths() {
  const host = $('#yr-months'); host.textContent = '';
  const W = Math.max(280, host.clientWidth), narrow = W < 560, H = 260, m = { t: 14, r: 6, b: 28, l: narrow ? 40 : 52 };
  const ms = D.annual.months, S = [['Income', '--s1', (x) => x.in], ['Spent', '--s2', (x) => x.out]];
  const maxV = Math.max(...ms.flatMap((x) => [x.in, x.out]));
  const step = maxV > 600000 ? 200000 : 100000, ymax = Math.ceil(maxV * 1.05 / step) * step;
  const iw = W - m.l - m.r, ih = H - m.t - m.b, gw = iw / ms.length, bw = Math.max(5, Math.min(18, (gw - 8) / 2));
  const Y = (v) => m.t + ih - v / ymax * ih;
  const svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '2026 in and out by month' });
  for (let v = 0; v <= ymax; v += step) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--base)' : 'var(--grid)' }));
    svg.append(el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axisLabel(v)));
  }
  const tip = h('div', { class: 'tip' }); tip.hidden = true;
  ms.forEach((r, i) => {
    const gx = m.l + i * gw + (gw - (2 * bw + 2)) / 2, mon = MON[r.m - 1];
    svg.append(el('text', { x: m.l + i * gw + gw / 2, y: H - 8, 'text-anchor': 'middle' }, narrow ? String(r.m) : mon));
    S.forEach(([name, c, f], j) => {
      const v = f(r); if (v <= 0) return; const x = gx + j * (bw + 2), y = Y(v), hh = Y(0) - y, rr = Math.min(4, bw / 2, hh);
      const bar = el('path', { d: 'M' + x + ',' + (y + hh) + ' V' + (y + rr) + ' Q' + x + ',' + y + ' ' + (x + rr) + ',' + y + ' H' + (x + bw - rr) + ' Q' + (x + bw) + ',' + y + ' ' + (x + bw) + ',' + (y + rr) + ' V' + (y + hh) + ' Z', fill: 'var(' + c + ')', tabindex: '0', role: 'img', 'aria-label': mon + ' ' + name + ' ' + jy(v) });
      const on = () => { tip.textContent = ''; tip.append(h('div', { class: 'd' }, h('span', {}, mon)), h('div', { class: 'r' }, h('span', {}, 'Income'), h('em', {}, jy(r.in))), h('div', { class: 'r' }, h('span', {}, 'Spent'), h('em', {}, jy(r.out))), h('div', { class: 'r' }, h('span', {}, 'Net'), h('em', {}, yen(r.in - r.out)))); tip.hidden = false; const tw = tip.offsetWidth; let left = x + bw + 10; if (left + tw > W) left = x - tw - 10; tip.style.left = Math.max(0, left) + 'px'; tip.style.top = '8px'; };
      ['pointerenter', 'pointerdown', 'focus'].forEach((e) => bar.addEventListener(e, on)); ['pointerleave', 'blur'].forEach((e) => bar.addEventListener(e, () => { tip.hidden = true; }));
      svg.append(bar);
    });
  });
  host.append(svg, tip);
  const lg = $('#yr-legend'); lg.textContent = '';
  S.forEach(([name, c]) => lg.append(h('li', {}, h('span', { class: 'sw', style: 'background:var(' + c + ')' }), name)));
  const t = h('table', {}, h('thead', {}, h('tr', {}, ...['Month', 'Income', 'Spent', 'Net'].map((x) => h('th', {}, x)))));
  const tb = h('tbody', {}); ms.forEach((r) => tb.append(h('tr', {}, h('td', {}, MON[r.m - 1]), h('td', {}, jy(r.in)), h('td', {}, jy(r.out)), h('td', {}, yen(r.in - r.out))))); t.append(tb);
  const box = $('#yr-table'); box.textContent = ''; box.append(t);
}
// 円グラフと行は読み込み時に1回だけ描く。幅で描き直すと、開いた内訳が閉じる
function renderYear() {
  const A = D.annual; if (!A) return;
  $('#yr-note').textContent = '○ $→¥ monthly';
  const tiles = $('#yr-tiles'); tiles.textContent = '';
  [['In', jy(A.in), ''], ['Spent', jy(A.out), ''], ['Invest', jy(A.invest), ''], ['Left', jy(A.left), A.left < 0 ? 'neg' : 'pos']].forEach(([k, v, c]) => tiles.append(h('div', { class: 'tile' }, h('span', { class: 'k' }, k), h('b', { class: c }, v))));
  drawPie($('#pie-uses'), A.uses.map((s) => ({ label: s.label, v: s.jpy, subs: s.subs })), 'In');
  drawPie($('#pie-spend'), A.spend.map((s) => ({ label: s.label, v: s.jpy, subs: s.subs })), 'Spent');
  drawPie($('#pie-trips'), A.trips.map(([label, v]) => ({ label, v })), 'Travel');
  drawPie($('#pie-income'), A.sources.map(([label, v]) => ({ label, v })), 'In');
  const row = (label, v, signed, src) => h('li', {}, h('div', {}, label), src ? mark(src) : h('span', {}), h('div', { class: 'am' + (signed && v < 0 ? ' neg' : '') }, signed ? yen(v) : jy(v)));
  const ex = $('#yr-excl'); ex.textContent = ''; A.excluded.forEach(([k, v]) => ex.append(row(k, v)));
  A.gains.forEach(([k, v]) => ex.append(row(k, v, true, k.startsWith('Robinhood') ? '推定' : '')));
}
const TABS = ['home', 'flow', 'accounts', 'outlook', 'year'];
let tab = 'home';
function redraw() { if (tab === 'home') { drawMain(); drawFree(); } else if (tab === 'flow') drawMonths(); else if (tab === 'outlook' && D.outlook) drawOutlook(); else if (tab === 'year' && D.annual) drawYearMonths(); }
function showTab(t, user) {
  if (!TABS.includes(t) || (t === 'outlook' && !D.outlook) || (t === 'year' && !D.annual)) t = 'home';
  tab = t;
  TABS.forEach((n) => { const on = n === t; $('#p-' + n).hidden = !on; const b = $('#t-' + n); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  if (user) { try { localStorage.setItem('tab', t); } catch (e) {} history.replaceState(null, '', location.pathname + location.search + '#' + t); window.scrollTo(0, 0); }
  redraw();
}
function setLook(look) {
  if (!LOOKS.includes(look)) look = 'keynote';
  document.documentElement.dataset.look = look;
  document.querySelectorAll('.looks button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.look === look)));
  try { localStorage.setItem('look', look); } catch (e) {}
  if (D) redraw();
}
(async () => {
  let lk = new URLSearchParams(location.search).get('look'); if (!lk) { try { lk = localStorage.getItem('look'); } catch (e) {} }
  setLook(lk);
  document.querySelectorAll('.looks button').forEach((b) => b.addEventListener('click', () => setLook(b.dataset.look)));
  document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => { state.range = b.dataset.range; document.querySelectorAll('[data-range]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); drawMain(); }));
  document.querySelectorAll('#tabs [data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab, true)));
  $('#tabs').addEventListener('keydown', (ev) => { const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0; if (!d) return; const vis = TABS.filter((n) => !$('#t-' + n).hidden); const nx = vis[(vis.indexOf(tab) + d + vis.length) % vis.length]; showTab(nx, true); $('#t-' + nx).focus(); });
  D = await loadData();
  $('#t-year').hidden = !D.annual;
  renderHero(); renderAlert(); renderChartExtras(); renderEvents(); renderAccounts(); renderFoot(); renderOutlookControls(); renderYear(); countUp();
  let t0 = location.hash.slice(1); if (!TABS.includes(t0)) { try { t0 = localStorage.getItem('tab'); } catch (e) { t0 = null; } }
  showTab(t0, false);
  let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(redraw, 120); }).observe(document.body);
})();
