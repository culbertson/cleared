// 全球航點與航路查詢（資料在 data/worldnav.js，第一次用到才解析）。座標一律用經緯度
(function (g) {
  const RAD = Math.PI / 180;
  // 大圓距離（公里）
  function km(a, b) {
    const s = Math.sin((b.lat - a.lat) * RAD / 2), t = Math.sin((b.lon - a.lon) * RAD / 2);
    return 12742 * Math.asin(Math.min(1, Math.sqrt(s * s + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * t * t)));
  }
  // 大圓上的中間點
  function between(a, b, k) {
    const d = km(a, b) / 6371;
    if (d < 1e-6) return { lat: a.lat, lon: a.lon };
    const A = Math.sin((1 - k) * d) / Math.sin(d), B = Math.sin(k * d) / Math.sin(d);
    const x = A * Math.cos(a.lat * RAD) * Math.cos(a.lon * RAD) + B * Math.cos(b.lat * RAD) * Math.cos(b.lon * RAD);
    const y = A * Math.cos(a.lat * RAD) * Math.sin(a.lon * RAD) + B * Math.cos(b.lat * RAD) * Math.sin(b.lon * RAD);
    const z = A * Math.sin(a.lat * RAD) + B * Math.sin(b.lat * RAD);
    return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD };
  }

  let pts = null, names, grid, adj;
  const cell = (lat, lon) => (Math.floor(lat) + 90) * 360 + ((Math.floor(lon) + 540) % 360);
  const push = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  function load() {
    if (pts) return;
    const D = g.WORLDNAV || require('./data/worldnav.js');
    pts = D.pts.split(';').map(s => {
      const [name, a, o, type] = s.split(',');
      return { name, lat: parseInt(a, 36) / 1e4, lon: parseInt(o, 36) / 1e4, type: type || '' };
    });
    names = new Map(); grid = new Map(); adj = new Map();
    pts.forEach((p, i) => { push(names, p.name, i); push(grid, cell(p.lat, p.lon), i); });
    for (const w of D.ways.split(';')) {
      const [n, list] = w.split(':');
      for (const s of list.split(',')) {
        const [a, b] = s.split('.').map(v => parseInt(v, 36));
        push(adj, a, [b, n]); push(adj, b, [a, n]);
      }
    }
  }

  // 同名的點很多，取離 near 最近的那個
  function find(name, near) {
    load();
    const list = names.get(String(name).toUpperCase());
    if (!list) return null;
    let best = null, bd = Infinity;
    for (const i of list) { const d = near ? km(near, pts[i]) : 0; if (d < bd) { bd = d; best = pts[i]; } }
    return best;
  }
  // 某點附近的航點（地圖上畫用），導航台和航路上的點優先
  function near(at, radiusKm, max = 200) {
    load();
    const out = [], dl = Math.ceil(radiusKm / 111), dw = Math.ceil(radiusKm / (111 * Math.max(0.2, Math.cos(at.lat * RAD))));
    for (let a = -dl; a <= dl; a++) for (let b = -dw; b <= dw; b++) {
      for (const i of grid.get(cell(at.lat + a, at.lon + b)) || []) {
        const d = km(at, pts[i]);
        if (d <= radiusKm) out.push({ i, d, rank: pts[i].type ? 0 : adj.has(i) ? 1 : 2 });
      }
    }
    return out.sort((x, y) => x.rank - y.rank || x.d - y.d).slice(0, max).map(o => pts[o.i]);
  }

  // 沿航路找路（A*）
  function airwayPath(from, to) {
    load();
    const heap = [], best = new Map(), prev = new Map();
    const put = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let k = 0; ;) { let c = k * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[k], heap[c]] = [heap[c], heap[k]]; k = c; }
      }
      return top;
    };
    const joins = at => { for (const r of [150, 300, 600]) { const l = near(at, r, 4000).filter(p => adj.has(names.get(p.name).find(i => pts[i] === p))); if (l.length) return l.map(p => names.get(p.name).find(i => pts[i] === p)); } return []; };
    const goals = new Set(joins(to));
    for (const i of joins(from)) { const d = km(from, pts[i]) * 1.2; best.set(i, d); prev.set(i, null); put(d + km(pts[i], to), i); }
    let done = null, bestEnd = Infinity, n = 0;
    while (heap.length && n++ < 200000) {
      const [f, i] = pop();
      if (f >= bestEnd) break;
      const d = best.get(i);
      if (goals.has(i)) { const total = d + km(pts[i], to) * 1.2; if (total < bestEnd) { bestEnd = total; done = i; } }
      for (const [j, way] of adj.get(i) || []) {
        const change = prev.get(i) && prev.get(i)[1] !== way ? 8 : 0; // 少換航路
        const nd = d + km(pts[i], pts[j]) + change;
        if (nd < (best.has(j) ? best.get(j) : Infinity)) { best.set(j, nd); prev.set(j, [i, way]); put(nd + km(pts[j], to), j); }
      }
    }
    if (done === null) return null;
    const path = [];
    for (let i = done; i !== null;) { const p = prev.get(i); path.unshift({ name: pts[i].name, lat: pts[i].lat, lon: pts[i].lon, airway: p ? p[1] : '' }); i = p ? p[0] : null; }
    return path;
  }
  const length = list => list.reduce((s, p, i) => i ? s + km(list[i - 1], p) : 0, 0);
  // 越洋段沒有固定航路：照大圓每隔約 500 公里取附近的航點
  function greatCircle(from, to) {
    const n = Math.max(1, Math.round(km(from, to) / 500)), out = [];
    for (let i = 1; i < n; i++) {
      const c = between(from, to, i / n), p = near(c, 120, 40).sort((a, b) => km(c, a) - km(c, b))[0];
      out.push(p ? { name: p.name, lat: p.lat, lon: p.lon, airway: 'DCT' } : { name: `${Math.round(Math.abs(c.lat))}${c.lat < 0 ? 'S' : 'N'}${Math.round(Math.abs(c.lon))}${c.lon < 0 ? 'W' : 'E'}`, lat: c.lat, lon: c.lon, airway: 'DCT' });
    }
    return out;
  }
  // 航路規劃：航路繞太遠或接不起來就走大圓
  function route(from, to) {
    const direct = km(from, to), path = direct > 100 ? airwayPath(from, to) : null;
    if (path && length([from, ...path, to]) < direct * 1.22 + 60) return path;
    return greatCircle(from, to);
  }

  const WNav = { km, between, find, near, route, length, get size() { load(); return pts.length; } };
  g.WNav = WNav;
  if (typeof module !== 'undefined') module.exports = WNav;
})(typeof window !== 'undefined' ? window : globalThis);
