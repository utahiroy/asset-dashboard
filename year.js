// 2026タブ。D.annualがある時だけ使う。$, h, el, jy, yen, mark, MON, WD, axisLabel は app.js にある
const PIE = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'];
const pct = (v, t) => (v / t >= 0.095 ? Math.round(v / t * 100) : Math.round(v / t * 1000) / 10) + '%';
const man1 = (v) => (v < 0 ? '−' : '') + (Math.abs(v) >= 100000 ? Math.round(Math.abs(v) / 10000) : Math.round(Math.abs(v) / 1000) / 10) + '万';
const widthOf = (host) => Math.max(280, host.clientWidth);
const catColor = (c) => 'var(' + PIE[c] + ')';
const catName = (c) => D.annual.spend[c].label;

// ---- 支払い1件ごとのデータ ----
const doy = (md) => (Date.UTC(2026, +md.slice(0, 2) - 1, +md.slice(3)) - Date.UTC(2026, 0, 1)) / 864e5;
const dayDate = (i) => new Date(Date.UTC(2026, 0, 1 + i));
const dayShort = (i) => (dayDate(i).getUTCMonth() + 1) + '/' + dayDate(i).getUTCDate();
const dayLabel = (i) => dayShort(i) + ' ' + WD[dayDate(i).getUTCDay()];
let yFocus = -1, yView = 'flow', yWidth = 0, yPays = null, animTimer = 0;
function pays() {
  if (!yPays) yPays = D.annual.pay.map(([md, c, sub, v]) => ({ i: doy(md), wd: dayDate(doy(md)).getUTCDay(), c, sub: sub === 'ATM' ? 'Cash' : sub, v }));
  return yPays;
}
const inFocus = (p) => yFocus < 0 || p.c === yFocus;
// 日ごとに支払った額 (戻りは引かない)
function dayTotals() {
  const days = Array.from({ length: 365 }, () => ({ v: 0, cats: [] }));
  pays().forEach((p) => { if (p.v > 0 && inFocus(p)) { const d = days[p.i]; d.v += p.v; d.cats[p.c] = (d.cats[p.c] || 0) + p.v; } });
  return days;
}
const topCat = (d) => d.cats.reduce((m, v, c) => (v > (d.cats[m] || 0) ? c : m), d.cats.findIndex((v) => v));

// ---- 吹き出し ----
function tipBox(host) { const t = h('div', { class: 'tip' }); t.hidden = true; host.append(t); return t; }
function placeTip(tip, host, x, y) {
  const b = host.getBoundingClientRect(), lx = x - b.x, ly = y - b.y;
  let left = lx + 14; if (left + tip.offsetWidth > b.width) left = lx - tip.offsetWidth - 14;
  tip.style.left = Math.max(0, left) + 'px'; tip.style.top = Math.max(0, ly - tip.offsetHeight - 14) + 'px';
}
function openTip(tip, fill) { tip.textContent = ''; fill(tip); tip.hidden = false; }
function bindTip(node, host, tip, fill) {
  const on = (ev) => { openTip(tip, fill); const r = node.getBoundingClientRect(); placeTip(tip, host, ev.clientX || r.x + r.width / 2, ev.clientY || r.y); };
  ['pointerenter', 'pointerdown', 'focus'].forEach((e) => node.addEventListener(e, on));
  node.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') tip.hidden = true; });
  ['blur', 'pointercancel'].forEach((e) => node.addEventListener(e, () => { tip.hidden = true; }));
}
// 細かい点は、指の位置から一番近いものを拾う。pick は図の座標を受け、吹き出しの中身を返す
function scanTip(svg, host, pick, clear) {
  const tip = tipBox(host);
  const off = () => { tip.hidden = true; if (clear) clear(); };
  const on = (ev) => {
    const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    const hit = pick((ev.clientX - r.x) * vb.width / r.width, (ev.clientY - r.y) * vb.height / r.height);
    if (!hit) { off(); return; }
    if (hit === true) { tip.hidden = true; return; }
    openTip(tip, hit); placeTip(tip, host, ev.clientX, ev.clientY);
  };
  svg.addEventListener('pointermove', on); svg.addEventListener('pointerdown', on);
  svg.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') off(); });
  svg.addEventListener('pointercancel', off);
}
// 指で出した吹き出しは、ほかの場所を触るまで残す
document.addEventListener('pointerdown', () => document.querySelectorAll('#p-year .tip').forEach((t) => { t.hidden = true; }), true);
const tipHead = (k, v) => [h('div', { class: 'd' }, h('span', {}, k)), h('div', { class: 'v' }, v)];
const tipRow = (k, v) => h('div', { class: 'r' }, h('span', {}, k), h('em', {}, v));
const swatch = (color) => h('span', { class: 'sw', style: 'background:' + color });
function legend(ul, items) { ul.textContent = ''; items.forEach(([k, c]) => ul.append(h('li', {}, swatch(c), k))); }
function textWidth(svg, s, cls) { const t = el('text', { class: cls }, s); svg.append(t); const w = t.getComputedTextLength(); t.remove(); return w; }
function newSvg(host, w, ht, label) {
  const svg = el('svg', { viewBox: '0 0 ' + w + ' ' + ht, role: 'img', 'aria-label': label });
  host.prepend(svg);
  return svg;
}
const delay = (ms) => 'animation-delay:' + Math.round(ms) + 'ms';

// ---- Flow ----
// 入ったお金 → 使い道。左が出どころ、右が行き先。帯の太さが金額
function drawSankey() {
  const A = D.annual, host = $('#yr-sankey'); host.textContent = '';
  const W = widthOf(host), narrow = W < 560, H = narrow ? 600 : 620, NW = 10, GAP = narrow ? 9 : 10;
  const svg = newSvg(host, W, H, 'Where the money came from and went');
  const src = A.sources.filter(([, v]) => v >= A.in * 0.02).map(([k, v]) => ({ k, v }));
  const small = A.sources.filter(([, v]) => v < A.in * 0.02).reduce((s, [, v]) => s + v, 0);
  if (small) src.push({ k: 'Other', v: small });
  const dst = A.spend.map((s, i) => ({ k: s.label, v: s.jpy, c: catColor(i), g: 'Spending' }))
    .concat(A.uses[1].subs.map(([k, v]) => ({ k, v, c: 'var(--ink)', g: 'Invest' })), [{ k: 'Saved & lent', v: A.uses[2].jpy, c: 'var(--ink2)' }]);
  if (A.left >= A.in * 0.005) dst.push({ k: 'Left', v: A.left, c: 'var(--good)' });
  const label = (it) => (narrow && it.k === 'Saved & lent' ? 'Saved' : it.k) + ' ' + man1(it.v);
  const ML = Math.ceil(Math.max(...src.map((s) => textWidth(svg, label(s), 'sk')))) + 8 + NW;
  const MR = Math.ceil(Math.max(...dst.map((s) => textWidth(svg, label(s), 'sk')))) + 8 + NW;
  const scale = (H - GAP * (Math.max(src.length, dst.length) - 1)) / A.in;
  const midH = A.in * scale, midY = (H - midH) / 2, midX = ML + (W - ML - MR - NW) / 2;
  const tip = tipBox(host);
  const band = (x0, y0, x1, y1, th, color, it, n) => {
    const m = (x0 + x1) / 2;
    const p = el('path', { d: 'M' + x0 + ' ' + y0 + ' C' + m + ' ' + y0 + ' ' + m + ' ' + y1 + ' ' + x1 + ' ' + y1 + ' V' + (y1 + th) + ' C' + m + ' ' + (y1 + th) + ' ' + m + ' ' + (y0 + th) + ' ' + x0 + ' ' + (y0 + th) + ' Z', fill: color, class: 'band fade', style: delay(n * 60), tabindex: '0', 'aria-label': it.k + ' ' + jy(it.v) });
    bindTip(p, host, tip, (t) => t.append(...tipHead(it.g ? it.g + ' · ' + it.k : it.k, jy(it.v)), tipRow('Share', pct(it.v, A.in))));
    svg.append(p);
  };
  const column = (list, x, color, side) => {
    const total = list.reduce((s, q) => s + q.v * scale, 0) + GAP * (list.length - 1);
    let y = (H - total) / 2, inner = midY;
    list.forEach((it, n) => {
      const th = Math.max(1, it.v * scale), c = it.c || color;
      if (side < 0) band(x + NW, y, midX, inner, th, c, it, n); else band(midX + NW, inner, x, y, th, c, it, n + 3);
      svg.append(el('rect', { x, y, width: NW, height: th, rx: 2, fill: c }));
      const tx = side < 0 ? x - 6 : x + NW + 6, anchor = side < 0 ? 'end' : 'start';
      svg.append(el('text', { x: tx, y: y + th / 2 + 4, 'text-anchor': anchor, class: 'sk' }, label(it)));
      y += th + GAP; inner += it.v * scale;
    });
  };
  column(src, ML - NW, 'var(--ink2)', -1);
  column(dst, W - MR, 'var(--s1)', 1);
  svg.append(el('rect', { x: midX, y: midY, width: NW, height: midH, rx: 2, fill: 'var(--ink)' }));
  svg.append(el('text', { x: midX + NW / 2, y: Math.max(12, midY - 6), 'text-anchor': 'middle', class: 'sk strong' }, man1(A.in)));
}

// 入ったお金100円あたりの使い道
function drawWaffle() {
  const A = D.annual, host = $('#yr-waffle'); host.textContent = '';
  const items = A.spend.map((s, i) => ({ k: s.label, v: s.jpy, c: catColor(i) }))
    .concat([{ k: 'Invest', v: A.invest, c: 'var(--ink)' }, { k: 'Saved & lent', v: A.uses[2].jpy, c: 'var(--ink2)' }]);
  if (A.left >= A.in * 0.005) items.push({ k: 'Left', v: A.left, c: 'var(--good)' });
  const total = items.reduce((s, x) => s + x.v, 0);
  items.forEach((x) => { x.q = x.v / total * 100; x.n = Math.floor(x.q); });
  items.slice().sort((a, b) => (b.q - b.n) - (a.q - a.n)).slice(0, 100 - items.reduce((s, x) => s + x.n, 0)).forEach((x) => x.n++);
  const grid = h('div', { class: 'waffle-g' }), list = h('ul', { class: 'waffle-l' });
  host.append(grid, list);
  const svg = newSvg(grid, 400, 400, 'Out of every 100 yen'), tip = tipBox(grid);
  let k = 0;
  items.forEach((it) => {
    for (let j = 0; j < it.n; j++, k++) {
      const r = el('rect', { x: (k % 10) * 40 + 2, y: Math.floor(k / 10) * 40 + 2, width: 36, height: 36, rx: 8, fill: it.c, class: 'pop', style: delay(k * 7) });
      bindTip(r, grid, tip, (t) => t.append(...tipHead(it.k, jy(it.v)), tipRow('Of ¥100', '¥' + Math.round(it.q * 10) / 10)));
      svg.append(r);
    }
    list.append(h('li', {}, swatch(it.c), h('span', {}, it.k), h('b', {}, '¥' + it.n)));
  });
}

// 入ったお金から順に引いて、残りに着くまで
function drawFall() {
  const A = D.annual, host = $('#yr-fall'); host.textContent = '';
  const W = widthOf(host);
  const steps = [{ k: 'In', v: A.in, c: 'var(--ink)', total: true }]
    .concat(A.spend.map((s, i) => ({ k: s.label, v: s.jpy, c: catColor(i) })),
      A.uses[1].subs.map(([k, v]) => ({ k, v, c: 'var(--ink)' })),
      [{ k: 'Saved & lent', v: A.uses[2].jpy, c: 'var(--ink2)' }, { k: 'Left', v: A.left, c: 'var(--good)', total: true }]);
  const RH = 34, H = RH * steps.length;
  const svg = newSvg(host, W, H, 'Money in, minus each use, down to what was left');
  const valueText = (s) => (s.total ? '' : '−') + man1(s.v);
  const ML = Math.ceil(Math.max(...steps.map((s) => textWidth(svg, s.k, 'sk')))) + 10;
  const MR = Math.ceil(Math.max(...steps.map((s) => textWidth(svg, valueText(s), 'sk strong')))) + 10;
  const X = (v) => ML + v / A.in * (W - ML - MR);
  const tip = tipBox(host);
  let rest = A.in;
  steps.forEach((s, i) => {
    const y = i * RH, from = s.total ? 0 : rest - s.v, to = s.total ? s.v : rest;
    if (!s.total) rest -= s.v;
    const after = s.total ? s.v : rest;
    svg.append(el('rect', { x: X(from), y: y + 6, width: Math.max(2, X(to) - X(from)), height: RH - 12, rx: 4, fill: s.c, class: 'growx', style: delay(i * 70) }));
    if (i < steps.length - 1) svg.append(el('line', { x1: X(s.total ? s.v : rest), x2: X(s.total ? s.v : rest), y1: y + RH - 6, y2: y + RH + 6, stroke: 'var(--base)', 'stroke-dasharray': '2 2' }));
    svg.append(el('text', { x: ML - 10, y: y + RH / 2 + 4, 'text-anchor': 'end', class: 'sk' }, s.k));
    svg.append(el('text', { x: W, y: y + RH / 2 + 4, 'text-anchor': 'end', class: 'sk strong' }, valueText(s)));
    const hit = el('rect', { x: 0, y, width: W, height: RH, fill: 'transparent', tabindex: '0', 'aria-label': s.k + ' ' + jy(s.v) });
    bindTip(hit, host, tip, (t) => { t.append(...tipHead(s.k, jy(s.v)), tipRow('Of In', pct(s.v, A.in))); if (!s.total) t.append(tipRow('Still left', jy(after))); });
    svg.append(hit);
  });
}

// ---- 円と二重の円 ----
function drawPie(host, items, caption, sun) {
  host.textContent = '';
  const total = items.reduce((s, x) => s + x.v, 0), S = 240, C = S / 2, R = sun ? 93 : 116, r = sun ? 68 : 74;
  const svg = el('svg', { viewBox: '0 0 ' + S + ' ' + S, role: 'img', 'aria-label': caption + ' ' + jy(total) });
  const color = (i) => items[i].c || catColor(i);
  const name = el('text', { x: C, y: C - 12, 'text-anchor': 'middle', class: 'pie-k' }, caption);
  const num = el('text', { x: C, y: C + 16, 'text-anchor': 'middle', class: 'pie-v' }, jy(total));
  const show = (label, v) => { name.textContent = label ? label + ' ' + pct(v, total) : caption; num.textContent = jy(label ? v : total); };
  const at = (a, d) => (C + d * Math.cos(a)).toFixed(2) + ' ' + (C + d * Math.sin(a)).toFixed(2);
  const sector = (a, b, o, i) => { const big = b - a > Math.PI ? 1 : 0; return 'M' + at(a, o) + ' A' + o + ' ' + o + ' 0 ' + big + ' 1 ' + at(b, o) + ' L' + at(b, i) + ' A' + i + ' ' + i + ' 0 ' + big + ' 0 ' + at(a, i) + ' Z'; };
  const add = (attrs, label, v) => {
    const p = el('path', Object.assign({ stroke: 'var(--halo)', tabindex: '0', role: 'img', 'aria-label': label + ' ' + jy(v) + ' ' + pct(v, total) }, attrs));
    ['pointerenter', 'pointerdown', 'focus'].forEach((e) => p.addEventListener(e, () => show(label, v)));
    ['pointerleave', 'blur'].forEach((e) => p.addEventListener(e, (ev) => { if (ev.pointerType !== 'touch') show(null); }));
    svg.append(p);
  };
  let a = -Math.PI / 2;
  items.forEach((it, i) => {
    const b = a + Math.min(0.99999, it.v / total) * 2 * Math.PI;
    add({ d: sector(a, b, R, r), fill: color(i), 'stroke-width': 2 }, it.label, it.v);
    if (sun) {
      let s = a;
      (it.subs && it.subs.length ? it.subs : [[it.label, it.v]]).forEach(([k, v], j) => {
        const e = s + Math.min(0.99999, v / total) * 2 * Math.PI;
        if (v > 0) add({ d: sector(s, e, 119, 96), fill: catColor(i), 'fill-opacity': j % 2 ? 0.42 : 0.72, 'stroke-width': 1 }, k === 'ATM' ? 'Cash' : k, v);
        s = e;
      });
    }
    a = b;
  });
  svg.append(name, num);
  const list = h('ul', { class: 'plist' });
  items.forEach((it, i) => {
    const line = () => [h('span', { class: 'n' }, h('i', { class: 'sw', style: 'background:' + color(i) }), it.label), h('span', { class: 'p' }, pct(it.v, total)), h('b', {}, jy(it.v))];
    if (it.subs && it.subs.length > 1) {
      const d = h('details', {}, h('summary', { class: 'row' }, ...line()));
      it.subs.forEach(([k, v]) => d.append(h('div', { class: 'row sub' }, h('span', { class: 'n' }, k), h('span', { class: 'p' }), h('b', {}, jy(v)))));
      list.append(h('li', {}, d));
    } else list.append(h('li', {}, h('div', { class: 'row' }, ...line())));
  });
  host.append(svg, list);
}

// ---- Map ----
// 支出の面積図。区分の中を内訳で分ける
function squarify(items, x, y, w, ht) {
  const total = items.reduce((s, q) => s + q.v, 0), out = [];
  let rest = items.map((q) => ({ q, a: q.v / total * w * ht }));
  while (rest.length) {
    const side = Math.min(w, ht);
    const worst = (r) => { const s = r.reduce((t, z) => t + z.a, 0); return Math.max(side * side * Math.max(...r.map((z) => z.a)) / (s * s), s * s / (side * side * Math.min(...r.map((z) => z.a)))); };
    let row = [rest[0]], k = 1;
    while (k < rest.length && worst(row.concat(rest[k])) <= worst(row)) row.push(rest[k++]);
    const s = row.reduce((t, z) => t + z.a, 0);
    if (w >= ht) { const rw = s / ht; let cy = y; row.forEach((z) => { out.push({ q: z.q, x, y: cy, w: rw, h: z.a / rw }); cy += z.a / rw; }); x += rw; w -= rw; }
    else { const rh = s / w; let cx = x; row.forEach((z) => { out.push({ q: z.q, x: cx, y, w: z.a / rh, h: rh }); cx += z.a / rh; }); y += rh; ht -= rh; }
    rest = rest.slice(k);
  }
  return out;
}
const DARK_INK = new Set([1, 2, 3, 4]);
function drawTree() {
  const A = D.annual, host = $('#yr-tree'); host.textContent = '';
  const W = widthOf(host), H = W < 560 ? 520 : 480;
  const svg = newSvg(host, W, H, 'Spending by category and item');
  const tip = tipBox(host);
  let n = 0;
  squarify(A.spend.map((s, i) => ({ v: s.jpy, s, i })), 0, 0, W, H).forEach((cat) => {
    const subs = (cat.q.s.subs.length ? cat.q.s.subs : [[cat.q.s.label, cat.q.s.jpy]]).filter(([, v]) => v > 0).map(([k, v]) => ({ k, v }));
    squarify(subs, cat.x, cat.y, cat.w, cat.h).forEach((z, j) => {
      const name = z.q.k === 'ATM' ? 'Cash' : z.q.k;
      const g = el('g', { class: 'pop', style: delay(n++ * 30) });
      const rect = el('rect', { x: z.x + 1, y: z.y + 1, width: Math.max(0, z.w - 2), height: Math.max(0, z.h - 2), rx: 4, fill: catColor(cat.q.i), 'fill-opacity': j % 2 ? 0.82 : 1, tabindex: '0', 'aria-label': name + ' ' + jy(z.q.v) });
      bindTip(rect, host, tip, (t) => t.append(...tipHead(cat.q.s.label + ' · ' + name, jy(z.q.v)), tipRow('Share', pct(z.q.v, A.out))));
      g.append(rect); svg.append(g);
      tileLabel(g, z, name, man1(z.q.v), DARK_INK.has(cat.q.i) ? '#0b0b0b' : '#ffffff');
    });
  });
  legend($('#yr-tree-legend'), A.spend.map((s, i) => [s.label, catColor(i)]));
}
// 名前は1行か2行で入るときだけ書く。金額は下に余りがあれば添える
function tileLabel(parent, z, name, value, ink) {
  const words = name.split(' ');
  const splits = [[name]].concat(words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]));
  for (const size of ['tm', 'tm small']) {
    const lh = size === 'tm' ? 15 : 13;
    for (const lines of splits) {
      if (lines.length * lh + 6 > z.h) continue;
      const nodes = lines.concat(value).map((t, i) => el('text', { x: z.x + 6, y: z.y + 4 + lh * (i + 1), class: size + (i === lines.length ? ' num' : ''), style: 'fill:' + ink }, t));
      nodes.forEach((n) => parent.append(n));
      if (nodes.slice(0, -1).some((n) => n.getComputedTextLength() > z.w - 10)) { nodes.forEach((n) => n.remove()); continue; }
      const v = nodes[nodes.length - 1];
      if ((lines.length + 1) * lh + 6 > z.h || v.getComputedTextLength() > z.w - 10) v.remove();
      return;
    }
  }
}

// 横が1年、行が区分。点の面積が金額。戻りは白抜き
function drawLanes(host, lanes, rows, label) {
  host.textContent = '';
  const W = widthOf(host), narrow = W < 560, RH = narrow ? 34 : 40, TOP = 18, H = TOP + RH * lanes.length;
  const svg = newSvg(host, W, H, label);
  const ML = Math.ceil(Math.max(...lanes.map((k) => textWidth(svg, k, 'sk')))) + 12, iw = W - ML - 10;
  const X = (i) => ML + (i + 0.5) / 365 * iw, Y = (l) => TOP + l * RH + RH / 2;
  MON.forEach((m, i) => {
    const x0 = ML + doy(String(i + 1).padStart(2, '0') + '-01') / 365 * iw;
    svg.append(el('line', { x1: x0, x2: x0, y1: TOP, y2: H, stroke: 'var(--grid)' }));
    svg.append(el('text', { x: x0 + iw / 24, y: 11, 'text-anchor': 'middle' }, narrow ? String(i + 1) : m));
  });
  lanes.forEach((k, l) => {
    svg.append(el('line', { x1: ML, x2: W, y1: Y(l), y2: Y(l), stroke: 'var(--grid)' }));
    svg.append(el('text', { x: ML - 12, y: Y(l) + 4, 'text-anchor': 'end', class: 'sk' }, k));
  });
  const maxV = Math.max(1, ...rows.map((p) => Math.abs(p.v))), RMAX = narrow ? 13 : 18;
  const pts = rows.map((p) => ({ p, x: X(p.i), y: Y(p.lane), r: Math.max(2, Math.sqrt(Math.abs(p.v) / maxV) * RMAX) })).sort((a, b) => b.r - a.r);
  pts.forEach((q) => {
    const back = q.p.v < 0;
    svg.append(el('circle', { cx: q.x, cy: q.y, r: q.r, fill: back ? 'none' : q.p.color, stroke: q.p.color, 'stroke-width': back ? 1.5 : 0.5, 'fill-opacity': 0.55, class: 'pop', style: delay(q.p.i * 3) }));
  });
  const ring = el('circle', { r: 0, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2, visibility: 'hidden' });
  svg.append(ring);
  scanTip(svg, host, (x, y) => {
    let best = null, bd = 24 * 24;
    pts.forEach((q) => { const d = (q.x - x) ** 2 + (q.y - y) ** 2; if (d <= bd) { bd = d; best = q; } });
    if (!best) { ring.setAttribute('visibility', 'hidden'); return null; }
    ring.setAttribute('cx', best.x); ring.setAttribute('cy', best.y); ring.setAttribute('r', best.r + 3); ring.setAttribute('visibility', 'visible');
    const p = best.p;
    return (t) => t.append(...tipHead(dayLabel(p.i) + ' · ' + p.sub, jy(p.v)), tipRow(catName(p.c), p.v < 0 ? 'Paid back' : ''));
  }, () => ring.setAttribute('visibility', 'hidden'));
}
function drawTrips() {
  const A = D.annual, ci = A.spend.findIndex((s) => s.key === 'travel'); if (ci < 0) return;
  const names = A.trips.map(([k]) => k).filter((k) => k !== 'Other'), lanes = names.concat('Other');
  const rows = pays().filter((p) => p.c === ci).map((p) => Object.assign({ lane: names.includes(p.sub) ? names.indexOf(p.sub) : names.length, color: catColor(ci) }, p));
  drawLanes($('#yr-trips-time'), lanes, rows, 'Travel payments through the year, by trip');
}

// ---- Days ----
function drawDots() {
  const A = D.annual;
  let lanes, rows;
  if (yFocus < 0) {
    lanes = A.spend.map((s) => s.label);
    rows = pays().map((p) => Object.assign({ lane: p.c, color: catColor(p.c) }, p));
  } else {
    lanes = [...new Set(A.spend[yFocus].subs.map(([k]) => (k === 'ATM' ? 'Cash' : k)).concat(pays().filter(inFocus).map((p) => p.sub)))];
    rows = pays().filter(inFocus).map((p) => Object.assign({ lane: lanes.indexOf(p.sub), color: catColor(yFocus) }, p));
  }
  drawLanes($('#yr-dots'), lanes, rows, 'Every payment through the year');
}

function drawHigh() {
  const A = D.annual, host = $('#yr-high'); host.textContent = '';
  const days = dayTotals(), net = yFocus < 0 ? A.out : A.spend[yFocus].jpy;
  const big = days.reduce((m, d, i) => (d.v > days[m].v ? i : m), 0);
  const month = yFocus < 0 ? A.months.map((x) => x.out) : A.month_cats[yFocus];
  const top = month.indexOf(Math.max(...month));
  [['Per day', jy(Math.round(net / 365)), 'after paybacks'], ['Biggest day', jy(days[big].v), dayLabel(big) + ' · paid'],
    ['No-pay days', String(days.filter((d) => !d.v).length), 'of 365'], ['Top month', MON[top], jy(month[top]) + ' net']]
    .forEach(([k, v, s]) => host.append(h('div', { class: 'hi' }, h('span', {}, k), h('b', {}, v), h('small', {}, s))));
}

// 1年を1周にした日ごとの支払い。棒の長さは金額の平方根 (少ない日も見えるようにする。目盛りの円に金額を書く)
function drawRing() {
  const A = D.annual, host = $('#yr-ring'); host.textContent = '';
  const S = Math.min(widthOf(host), 640), C = S / 2, days = dayTotals();
  const R0 = S * 0.18, R1 = S * 0.425;
  const max = Math.max(1, ...days.map((d) => d.v));
  const Rv = (v) => R0 + Math.sqrt(v / max) * (R1 - R0);
  const ang = (i) => -Math.PI / 2 + i / 365 * 2 * Math.PI;
  const at = (a, r) => (C + r * Math.cos(a)).toFixed(2) + ' ' + (C + r * Math.sin(a)).toFixed(2);
  const sector = (a, b, o, i) => 'M' + at(a, o) + ' A' + o + ' ' + o + ' 0 0 1 ' + at(b, o) + ' L' + at(b, i) + ' A' + i + ' ' + i + ' 0 0 0 ' + at(a, i) + ' Z';
  const wrap = h('div', { class: 'ring', style: 'max-width:' + S + 'px' }); host.append(wrap);
  const svg = newSvg(wrap, S, S, 'Payments for every day of 2026 around a circle');
  const guides = (max > 100000 ? [50000, 200000] : [10000, 50000]).filter((v) => v < max);
  svg.append(el('circle', { cx: C, cy: C, r: R0, fill: 'none', stroke: 'var(--base)' }));
  guides.forEach((v) => svg.append(el('circle', { cx: C, cy: C, r: Rv(v), fill: 'none', stroke: 'var(--grid)', 'stroke-dasharray': '3 3' })));
  MON.forEach((m, i) => {
    const first = doy(String(i + 1).padStart(2, '0') + '-01'), a = ang(first);
    svg.append(el('line', { x1: C + R0 * Math.cos(a), y1: C + R0 * Math.sin(a), x2: C + (R1 + 8) * Math.cos(a), y2: C + (R1 + 8) * Math.sin(a), stroke: 'var(--grid)' }));
    const mid = ang(first + 15), lr = R1 + Math.max(14, S * 0.04);
    svg.append(el('text', { x: C + lr * Math.cos(mid), y: C + lr * Math.sin(mid) + 4, 'text-anchor': 'middle' }, m));
  });
  const step = 2 * Math.PI / 365;
  days.forEach((d, i) => {
    if (!d.v) return;
    const g = el('g', { class: 'fade', style: delay(i * 4) }), a = ang(i) + step * 0.06, b = ang(i + 1) - step * 0.06;
    const len = Math.max(2, Rv(d.v) - R0);
    let r = R0;
    d.cats.forEach((v, c) => {
      if (!v) return;
      const to = r + len * v / d.v;
      g.append(el('path', { d: sector(a, b, to, r), fill: catColor(c) })); r = to;
    });
    svg.append(g);
  });
  guides.forEach((v) => svg.append(el('text', { x: C - 3, y: C - Rv(v) + 4, 'text-anchor': 'end', class: 'halo' }, man1(v))));
  const title = yFocus < 0 ? 'Paid' : catName(yFocus), total = days.reduce((s, d) => s + d.v, 0), net = 'net ' + man1(yFocus < 0 ? A.out : A.spend[yFocus].jpy);
  const c1 = el('text', { x: C, y: C - 17, 'text-anchor': 'middle', class: 'ring-k' }, title);
  const c2 = el('text', { x: C, y: C + 10, 'text-anchor': 'middle', class: 'ring-v' }, man1(total));
  const c3 = el('text', { x: C, y: C + 28, 'text-anchor': 'middle', class: 'ring-k' }, net);
  const needle = el('path', { d: '', fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5 });
  svg.append(needle, c1, c2, c3);
  const reset = () => { c1.textContent = title; c2.textContent = man1(total); c3.textContent = net; needle.setAttribute('d', ''); };
  scanTip(svg, wrap, (x, y) => {
    const r = Math.hypot(x - C, y - C); if (r < R0 * 0.8 || r > R1 + 16) { reset(); return null; }
    const i = Math.min(364, Math.floor(((Math.atan2(y - C, x - C) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI)) / step)), d = days[i];
    c1.textContent = dayLabel(i); c2.textContent = d.v ? man1(d.v) : '—'; c3.textContent = d.v ? catName(topCat(d)) : '';
    needle.setAttribute('d', sector(ang(i), ang(i + 1), R1 + 8, R0));
    return true;
  }, reset);
  legend($('#yr-ring-legend'), A.spend.map((s, i) => [s.label, catColor(i)]).filter((_, i) => yFocus < 0 || i === yFocus));
}

// 日ごとの支払い。行が月、列が日
const BINS = [[3000, '<0.3万'], [10000, '<1万'], [30000, '<3万'], [100000, '<10万'], [Infinity, '10万+']];
function drawCalendar() {
  const host = $('#yr-cal'); host.textContent = '';
  const W = widthOf(host), narrow = W < 560, ML = 30, MT = 16, cw = (W - ML) / 31, ch = narrow ? 20 : 26;
  const days = dayTotals();
  const svg = newSvg(host, W, MT + ch * 12, 'Payments by day');
  const tip = tipBox(host);
  [1, 5, 10, 15, 20, 25, 31].forEach((d) => svg.append(el('text', { x: ML + (d - 0.5) * cw, y: 11, 'text-anchor': 'middle' }, String(d))));
  MON.forEach((mon, i) => {
    svg.append(el('text', { x: ML - 6, y: MT + ch * i + ch / 2 + 4, 'text-anchor': 'end' }, narrow ? String(i + 1) : mon));
    const len = new Date(Date.UTC(2026, i + 1, 0)).getUTCDate(), first = doy(String(i + 1).padStart(2, '0') + '-01');
    for (let d = 1; d <= len; d++) {
      const idx = first + d - 1, hit = days[idx];
      const lv = hit.v ? BINS.findIndex(([top]) => hit.v < top) + 1 : 0;
      const r = el('rect', { x: ML + (d - 1) * cw + 1, y: MT + ch * i + 1, width: Math.max(2, cw - 2), height: ch - 2, rx: 2.5, fill: lv ? 'var(--h' + lv + ')' : 'var(--grid)', class: 'fade', style: delay(idx * 3) });
      if (hit.v) bindTip(r, host, tip, (t) => t.append(...tipHead(dayLabel(idx), jy(hit.v)), tipRow('Mostly', catName(topCat(hit)))));
      svg.append(r);
    }
  });
  legend($('#yr-cal-legend'), BINS.map(([, label], i) => [label, 'var(--h' + (i + 1) + ')']));
}

// 曜日ごとの1日あたりの支払い
function drawWeek() {
  const host = $('#yr-week'); host.textContent = '';
  const W = widthOf(host), H = 250, m = { t: 22, b: 26 };
  const sum = Array.from({ length: 7 }, () => []), count = Array(7).fill(0);
  for (let i = 0; i < 365; i++) count[dayDate(i).getUTCDay()]++;
  pays().forEach((p) => { if (p.v > 0 && inFocus(p)) sum[p.wd][p.c] = (sum[p.wd][p.c] || 0) + p.v; });
  const order = [1, 2, 3, 4, 5, 6, 0], avg = order.map((d) => sum[d].reduce((s, v) => s + (v || 0), 0) / count[d]);
  const max = Math.max(1, ...avg), gw = W / 7, bw = Math.min(46, gw - 10), ih = H - m.t - m.b;
  const svg = newSvg(host, W, H, 'Average paid per day of the week');
  const tip = tipBox(host);
  svg.append(el('line', { x1: 0, x2: W, y1: H - m.b, y2: H - m.b, stroke: 'var(--base)' }));
  order.forEach((d, k) => {
    const x = k * gw + (gw - bw) / 2; let y = H - m.b;
    const g = el('g', { class: 'rise', style: delay(k * 80) });
    sum[d].forEach((v, c) => { if (!v) return; const hh = v / count[d] / max * ih; y -= hh; g.append(el('rect', { x, y, width: bw, height: Math.max(0.5, hh - (hh > 4 ? 1.5 : 0)), rx: 2, fill: catColor(c) })); });
    svg.append(g);
    svg.append(el('text', { x: x + bw / 2, y: y - 7, 'text-anchor': 'middle', class: 'sk' }, man1(Math.round(avg[k]))));
    svg.append(el('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle' }, WD[d]));
    const hit = el('rect', { x: k * gw, y: 0, width: gw, height: H - m.b, fill: 'transparent', tabindex: '0', 'aria-label': WD[d] + ' ' + jy(Math.round(avg[k])) });
    bindTip(hit, host, tip, (t) => { t.append(...tipHead(WD[d] + ' · per day', jy(Math.round(avg[k])))); sum[d].map((v, c) => [c, v / count[d]]).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([c, v]) => t.append(tipRow(catName(c), jy(Math.round(v))))); });
    svg.append(hit);
  });
}

// 金額の大きい支払い
function drawTop() {
  const host = $('#yr-top'); host.textContent = '';
  const rows = pays().filter((p) => p.v > 0 && inFocus(p)).sort((a, b) => b.v - a.v).slice(0, 10);
  const max = rows.length ? rows[0].v : 1;
  rows.forEach((p, i) => host.append(h('li', {}, h('span', { class: 'd' }, dayShort(p.i)),
    h('span', { class: 'n' }, h('span', {}, p.sub), h('i', { class: 'fill', style: 'width:' + (p.v / max * 100).toFixed(1) + '%;background:' + catColor(p.c) + ';' + delay(i * 60) })),
    h('b', {}, jy(p.v)))));
}

// ---- Months ----
// 月ごとの積み上げ。戻りが支払いより多い分は、0の下に出る
function stacked(host, series, label, total) {
  host.textContent = '';
  const W = widthOf(host), narrow = W < 560, H = narrow ? 300 : 360, m = { t: 12, r: 6, b: 26, l: narrow ? 40 : 52 };
  const pos = MON.map((_, i) => series.reduce((s, r) => s + Math.max(0, r.vals[i]), 0));
  const neg = MON.map((_, i) => series.reduce((s, r) => s + Math.min(0, r.vals[i]), 0));
  const step = 200000, ymax = Math.ceil(Math.max(...pos) / step) * step, ymin = Math.floor(Math.min(...neg) / step) * step;
  const iw = W - m.l - m.r, ih = H - m.t - m.b, gw = iw / 12, bw = Math.max(8, Math.min(34, gw - 8));
  const Y = (v) => m.t + ih - (v - ymin) / (ymax - ymin) * ih;
  const svg = newSvg(host, W, H, label);
  for (let v = ymin; v <= ymax; v += step) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--base)' : 'var(--grid)' }));
    svg.append(el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, v < 0 ? '−' + axisLabel(-v) : axisLabel(v)));
  }
  const tip = tipBox(host);
  MON.forEach((mon, i) => {
    const x = m.l + i * gw + (gw - bw) / 2; let up = 0, down = 0;
    svg.append(el('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle' }, narrow ? String(i + 1) : mon));
    const gUp = el('g', { class: 'rise', style: delay(i * 60) }), gDown = el('g', { class: 'fade', style: delay(i * 60 + 300) });
    series.forEach((row) => {
      const v = row.vals[i]; if (!v) return;
      const top = v > 0 ? up + v : down, bottom = v > 0 ? up : down + v;
      if (v > 0) up += v; else down += v;
      const hh = Y(bottom) - Y(top);
      (v > 0 ? gUp : gDown).append(el('rect', { x, y: Y(top), width: bw, height: Math.max(0.5, hh - (hh > 4 ? 2 : 0)), rx: 2, fill: row.c }));
    });
    svg.append(gUp, gDown);
    const hit = el('rect', { x: m.l + i * gw, y: m.t, width: gw, height: ih, fill: 'transparent', tabindex: '0', 'aria-label': mon });
    bindTip(hit, host, tip, (t) => { t.append(...tipHead(mon, jy(total[i]))); series.map((r) => [r.k, r.vals[i]]).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => t.append(tipRow(k, jy(v)))); });
    svg.append(hit);
  });
}
function monthTable(box, series) {
  box.textContent = '';
  box.append(h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), ...series.map((s) => h('th', {}, s.k)))),
    h('tbody', {}, ...MON.map((mon, i) => h('tr', {}, h('td', {}, mon), ...series.map((s) => h('td', {}, jy(s.vals[i]))))))));
}
function drawStack() {
  const A = D.annual, series = A.spend.map((s, i) => ({ k: s.label, c: catColor(i), vals: A.month_cats[i] }));
  stacked($('#yr-stack'), series, 'Spending by month and category', A.months.map((x) => x.out));
  legend($('#yr-stack-legend'), series.map((s) => [s.k, s.c]));
  monthTable($('#yr-stack-table'), series);
}
function drawIncome() {
  const A = D.annual, names = A.sources.map(([k]) => k);
  const series = A.inc_months.map(([k, vals]) => ({ k, c: catColor(names.indexOf(k)), vals }));
  stacked($('#yr-inc'), series, 'Income by month and source', A.months.map((x) => x.in));
  legend($('#yr-inc-legend'), series.map((s) => [s.k, s.c]));
  monthTable($('#yr-inc-table'), series);
}

// 区分ごとの小さいグラフ。縦の目盛りは区分ごと
function drawMinis() {
  const A = D.annual, host = $('#yr-minis'); host.textContent = '';
  A.spend.forEach((s, c) => {
    const vals = A.month_cats[c], top = Math.max(0, ...vals), bot = Math.min(0, ...vals), span = top - bot || 1;
    const chart = h('div', { class: 'chart' });
    host.append(h('div', { class: 'mini' }, h('div', { class: 'mini-h' }, h('span', {}, swatch(catColor(c)), s.label), h('b', {}, man1(s.jpy))), chart, h('small', {}, 'max ' + man1(top))));
    const W = Math.max(120, chart.clientWidth), H = 72, Y = (v) => 2 + (top - v) / span * (H - 4), bw = W / 12 - 3;
    const svg = newSvg(chart, W, H, s.label + ' by month');
    const tip = tipBox(chart);
    vals.forEach((v, i) => {
      const x = i * W / 12 + 1.5;
      if (v) svg.append(el('rect', { x, y: v > 0 ? Y(v) : Y(0), width: bw, height: Math.max(1, Math.abs(Y(v) - Y(0))), rx: 2, fill: catColor(c), 'fill-opacity': v > 0 ? 1 : 0.4, class: v > 0 ? 'rise' : 'fade', style: delay(i * 40) }));
      const hit = el('rect', { x: i * W / 12, y: 0, width: W / 12, height: H, fill: 'transparent' });
      bindTip(hit, chart, tip, (t) => t.append(...tipHead(s.label + ' · ' + MON[i], jy(v))));
      svg.append(hit);
    });
    svg.append(el('line', { x1: 0, x2: W, y1: Y(0), y2: Y(0), stroke: 'var(--base)' }));
  });
}

// 累計の収入と支出。間の幅が、手元に残った分
function drawRun() {
  const A = D.annual, host = $('#yr-run'); host.textContent = '';
  const W = widthOf(host), narrow = W < 560, H = narrow ? 260 : 320, m = { t: 18, r: narrow ? 46 : 60, b: 26, l: narrow ? 40 : 52 };
  let a = 0, b = 0; const inc = A.months.map((x) => (a += x.in)), out = A.months.map((x) => (b += x.out));
  const step = 1000000, ymax = Math.ceil(Math.max(...inc, ...out) / step) * step;
  const iw = W - m.l - m.r, ih = H - m.t - m.b, X = (i) => m.l + i / 11 * iw, Y = (v) => m.t + ih - v / ymax * ih;
  const svg = newSvg(host, W, H, 'Cumulative income and spending');
  for (let v = 0; v <= ymax; v += step) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--base)' : 'var(--grid)' }));
    svg.append(el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axisLabel(v)));
  }
  const line = (arr) => arr.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' ');
  svg.append(el('path', { d: line(inc) + ' ' + out.map((v, i) => 'L' + X(11 - i).toFixed(1) + ' ' + Y(out[11 - i]).toFixed(1)).join(' ') + ' Z', fill: 'var(--tint)', class: 'fade', style: delay(700) }));
  [[inc, '--s1'], [out, '--s2']].forEach(([arr, c]) => {
    svg.append(el('path', { d: line(arr), fill: 'none', stroke: 'var(' + c + ')', 'stroke-width': 2.5, 'stroke-linejoin': 'round', pathLength: 1, class: 'draw' }));
    svg.append(el('circle', { cx: X(11), cy: Y(arr[11]), r: 4.5, fill: 'var(' + c + ')' }));
    svg.append(el('text', { x: X(11) + 8, y: Y(arr[11]) + 4, class: 'lbl-ink' }, man1(arr[11])));
  });
  MON.forEach((mon, i) => { if (!narrow || i % 2 === 0) svg.append(el('text', { x: X(i), y: H - 8, 'text-anchor': 'middle' }, narrow ? String(i + 1) : mon)); });
  const tip = tipBox(host);
  MON.forEach((mon, i) => { const hit = el('rect', { x: X(i) - iw / 22, y: m.t, width: iw / 11, height: ih, fill: 'transparent' }); bindTip(hit, host, tip, (t) => t.append(h('div', { class: 'd' }, h('span', {}, mon)), tipRow('Income', jy(inc[i])), tipRow('Spent', jy(out[i])), tipRow('Gap', yen(inc[i] - out[i])))); svg.append(hit); });
  legend($('#yr-run-legend'), [['Income', 'var(--s1)'], ['Spent', 'var(--s2)']]);
}

function drawYearMonths() {
  const host = $('#yr-months'); host.textContent = '';
  const W = widthOf(host), narrow = W < 560, H = 260, m = { t: 14, r: 6, b: 28, l: narrow ? 40 : 52 };
  const ms = D.annual.months, S = [['Income', '--s1', (x) => x.in], ['Spent', '--s2', (x) => x.out]];
  const maxV = Math.max(...ms.flatMap((x) => [x.in, x.out]));
  const step = maxV > 600000 ? 200000 : 100000, ymax = Math.ceil(maxV * 1.05 / step) * step;
  const iw = W - m.l - m.r, ih = H - m.t - m.b, gw = iw / ms.length, bw = Math.max(5, Math.min(18, (gw - 8) / 2));
  const Y = (v) => m.t + ih - v / ymax * ih;
  const svg = newSvg(host, W, H, '2026 in and out by month');
  for (let v = 0; v <= ymax; v += step) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--base)' : 'var(--grid)' }));
    svg.append(el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axisLabel(v)));
  }
  const tip = tipBox(host);
  ms.forEach((r, i) => {
    const gx = m.l + i * gw + (gw - (2 * bw + 2)) / 2, mon = MON[r.m - 1];
    svg.append(el('text', { x: m.l + i * gw + gw / 2, y: H - 8, 'text-anchor': 'middle' }, narrow ? String(r.m) : mon));
    S.forEach(([name, c, f], j) => {
      const v = f(r); if (v <= 0) return; const x = gx + j * (bw + 2), y = Y(v), hh = Y(0) - y, rr = Math.min(4, bw / 2, hh);
      const bar = el('path', { d: 'M' + x + ',' + (y + hh) + ' V' + (y + rr) + ' Q' + x + ',' + y + ' ' + (x + rr) + ',' + y + ' H' + (x + bw - rr) + ' Q' + (x + bw) + ',' + y + ' ' + (x + bw) + ',' + (y + rr) + ' V' + (y + hh) + ' Z', fill: 'var(' + c + ')', class: 'rise', style: delay(i * 60), tabindex: '0', role: 'img', 'aria-label': mon + ' ' + name + ' ' + jy(v) });
      bindTip(bar, host, tip, (t) => t.append(h('div', { class: 'd' }, h('span', {}, mon)), tipRow('Income', jy(r.in)), tipRow('Spent', jy(r.out)), tipRow('Net', yen(r.in - r.out))));
      svg.append(bar);
    });
  });
  legend($('#yr-legend'), S.map(([name, c]) => [name, 'var(' + c + ')']));
  const t = h('table', {}, h('thead', {}, h('tr', {}, ...['Month', 'Income', 'Spent', 'Net'].map((x) => h('th', {}, x)))));
  const tb = h('tbody', {}); ms.forEach((r) => tb.append(h('tr', {}, h('td', {}, MON[r.m - 1]), h('td', {}, jy(r.in)), h('td', {}, jy(r.out)), h('td', {}, yen(r.in - r.out))))); t.append(tb);
  const box = $('#yr-table'); box.textContent = ''; box.append(t);
}

// 投資へ入れた額の累計。下がSBI、上がRobinhood
function drawInvest() {
  const A = D.annual, host = $('#yr-inv'); host.textContent = '';
  const W = widthOf(host), narrow = W < 560, H = narrow ? 240 : 300, m = { t: 14, r: narrow ? 46 : 60, b: 26, l: narrow ? 40 : 52 };
  const names = A.invest_months.map(([k]) => k), cum = A.invest_months.map(([, vals]) => { let s = 0; return vals.map((v) => (s += v)); });
  const stack = MON.map((_, i) => cum.reduce((acc, c) => acc.concat(acc[acc.length - 1] + c[i]), [0]));
  const step = 200000, ymax = Math.ceil(Math.max(...stack.flat()) / step) * step;
  const iw = W - m.l - m.r, ih = H - m.t - m.b, X = (i) => m.l + i / 11 * iw, Y = (v) => m.t + ih - v / ymax * ih;
  const svg = newSvg(host, W, H, 'Money added to investments, cumulative');
  for (let v = 0; v <= ymax; v += step) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--base)' : 'var(--grid)' }));
    svg.append(el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axisLabel(v)));
  }
  const colors = ['var(--s1)', 'var(--s2)'];
  names.forEach((_, k) => {
    const top = stack.map((s, i) => (i ? 'L' : 'M') + X(i) + ' ' + Y(s[k + 1])).join(' ');
    const back = stack.map((_, i) => 'L' + X(11 - i) + ' ' + Y(stack[11 - i][k])).join(' ');
    svg.append(el('path', { d: top + ' ' + back + ' Z', fill: colors[k], 'fill-opacity': 0.28, class: 'fade', style: delay(k * 250) }));
    svg.append(el('path', { d: top, fill: 'none', stroke: colors[k], 'stroke-width': 2.5, 'stroke-linejoin': 'round', pathLength: 1, class: 'draw' }));
  });
  svg.append(el('text', { x: X(11) + 8, y: Y(stack[11][names.length]) + 4, class: 'lbl-ink' }, man1(stack[11][names.length])));
  MON.forEach((mon, i) => { if (!narrow || i % 2 === 0) svg.append(el('text', { x: X(i), y: H - 8, 'text-anchor': 'middle' }, narrow ? String(i + 1) : mon)); });
  const tip = tipBox(host);
  MON.forEach((mon, i) => { const hit = el('rect', { x: X(i) - iw / 22, y: m.t, width: iw / 11, height: ih, fill: 'transparent' }); bindTip(hit, host, tip, (t) => { t.append(...tipHead('Added by ' + mon, jy(stack[i][names.length]))); names.forEach((k, j) => t.append(tipRow(k, jy(cum[j][i])))); }); svg.append(hit); });
  legend($('#yr-inv-legend'), names.map((k, i) => [k, colors[i]]));
  const rows = $('#yr-inv-rows'); rows.textContent = '';
  A.gains.forEach(([k, gain], i) => {
    const est = k.startsWith('Robinhood');
    rows.append(h('li', {}, h('div', {}, names[i] + ' ' + jy(cum[i][11])), est ? mark('推定') : h('span', {}), h('div', { class: 'am' + (gain < 0 ? ' neg' : '') }, 'P/L ' + yen(gain))));
  });
}

// ---- 切り替え ----
const VIEW_CHARTS = {
  flow: () => [drawSankey, drawWaffle, drawFall],
  map: () => [drawTree, drawTrips],
  days: () => [drawHigh, drawRing, drawCalendar, drawDots, drawWeek, drawTop],
  months: () => [drawStack, drawMinis, drawIncome, drawRun, drawYearMonths, drawInvest],
};
function animateYear() {
  const p = $('#p-year');
  p.classList.remove('anim'); void p.offsetWidth; p.classList.add('anim');
  clearTimeout(animTimer); animTimer = setTimeout(() => p.classList.remove('anim'), 3000);
}
// 幅が変わったときと、切り替えたときだけ描き直す。開いた表や内訳は、そのまま残る
function drawYearView(force) {
  if (!D.annual) return;
  const w = $('#p-year').clientWidth;
  if (!w || (!force && w === yWidth)) return;
  if (!yWidth) animateYear();
  yWidth = w;
  const top = document.querySelector('.top');
  if (top) $('#p-year').style.setProperty('--top-h', top.offsetHeight + 'px');
  VIEW_CHARTS[yView]().forEach((f) => f());
}
function setYearView(v) {
  yView = v;
  document.querySelectorAll('#yr-views button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  document.querySelectorAll('#p-year [data-in]').forEach((s) => { s.hidden = s.dataset.in !== v; });
  animateYear();
  drawYearView(true);
}
function setFocus(c) {
  yFocus = c;
  document.querySelectorAll('#yr-chips button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.c === c)));
  animateYear();
  drawYearView(true);
}

// 円グラフと行は読み込み時に1回だけ描く。描き直すと、開いた内訳が閉じる
function renderYear() {
  const A = D.annual; if (!A) return;
  $('#yr-note').textContent = '○ $→¥ monthly';
  const tiles = $('#yr-tiles'); tiles.textContent = '';
  [['In', jy(A.in), ''], ['Spent', jy(A.out), ''], ['Invest', jy(A.invest), ''], ['Left', jy(A.left), A.left < 0 ? 'neg' : 'pos']].forEach(([k, v, c]) => tiles.append(h('div', { class: 'tile' }, h('span', { class: 'k' }, k), h('b', { class: c }, v))));
  // 使い道の色は、流れ図、100マス、滝と同じにする (支出は青、投資は地の文字色、貯金と貸しは灰色、残りは緑)
  const useColor = ['var(--s1)', 'var(--ink)', 'var(--ink2)', 'var(--good)'];
  drawPie($('#pie-uses'), A.uses.map((s, i) => ({ label: s.label, v: s.jpy, subs: s.subs, c: useColor[i] })), 'In');
  drawPie($('#pie-spend'), A.spend.map((s) => ({ label: s.label, v: s.jpy, subs: s.subs })), 'Spent', true);
  drawPie($('#pie-trips'), A.trips.map(([label, v]) => ({ label, v })), 'Travel');
  drawPie($('#pie-income'), A.sources.map(([label, v]) => ({ label, v })), 'In');
  const chips = $('#yr-chips'); chips.textContent = '';
  [[-1, 'All']].concat(A.spend.map((s, i) => [i, s.label])).forEach(([c, label]) => {
    const b = h('button', { type: 'button', 'data-c': String(c), 'aria-pressed': String(c === yFocus) }, ...(c < 0 ? [label] : [swatch(catColor(c)), label]));
    b.addEventListener('click', () => setFocus(c));
    chips.append(b);
  });
  const row = (label, v, signed, src) => h('li', {}, h('div', {}, label), src ? mark(src) : h('span', {}), h('div', { class: 'am' + (signed && v < 0 ? ' neg' : '') }, signed ? yen(v) : jy(v)));
  const ex = $('#yr-excl'); ex.textContent = ''; A.excluded.forEach(([k, v]) => ex.append(row(k, v)));
  A.gains.forEach(([k, v]) => ex.append(row(k, v, true, k.startsWith('Robinhood') ? '推定' : '')));
}
