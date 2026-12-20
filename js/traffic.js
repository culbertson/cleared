// 電腦飛機的航線：各機場平常最常飛的目的地，離場照 SID／航路飛出去，到場照 STAR／進場飛進來
(function (g) {
  const Lib = g.Nav ? g : require('./nav.js'), Nav = Lib.Nav;
  const NM = 1852;
  // 依現實的班機量排（重複出現代表班次多）
  const POPULAR = {
    RCTP: ['VHHH', 'VHHH', 'RJAA', 'RJAA', 'RJBB', 'RJBB', 'ROAH', 'RKSI', 'RJTT', 'RJFF', 'RJCC'],
    RCSS: ['RJTT', 'RJTT', 'ROAH', 'RKSI', 'RCKH', 'RCFN', 'RCBS', 'RCQC'],
    RCKH: ['RJBB', 'RJAA', 'VHHH', 'ROAH', 'RCTP'], RCMQ: ['ROAH', 'RCTP'], RCQC: ['RCSS', 'RCKH'], RCBS: ['RCSS'], RCFN: ['RCSS'], RCYU: ['RCSS'],
    ROAH: ['RCTP', 'RJTT', 'RJTT', 'RJBB', 'RJFF', 'ROIG'], ROIG: ['ROAH', 'RCTP'],
    RJTT: ['RJCC', 'RJFF', 'ROAH', 'RJBB', 'RCSS', 'RKSI'], RJAA: ['RCTP', 'RKSI', 'VHHH', 'RCKH'],
    RJBB: ['RCTP', 'RCKH', 'RKSI', 'VHHH', 'RJCC'], RJOO: ['RJTT', 'RJCC', 'RJFF'], RJGG: ['RCTP', 'RJCC', 'ROAH'], RJCC: ['RJTT', 'RJBB', 'RCTP'], RJFF: ['RJTT', 'RCTP', 'ROAH'],
    VHHH: ['RCTP', 'RCKH', 'RJAA', 'RKSI'], RKSI: ['RJAA', 'RJBB', 'RCTP', 'VHHH']
  };
  const AIRLINES = ['Formosa', 'Pacific', 'Ryukyu', 'Orchid'];
  const BIG = ['RCTP', 'RJAA', 'RJTT', 'RJBB', 'VHHH', 'RKSI'], JETS = ['A21N', 'A21N', 'B738', 'B738', 'A20N', 'B38M'], WIDE = ['A339', 'A359', 'B789', 'B77W', 'A333', 'A35K', 'B78X'];
  const DOMESTIC = ['RCBS', 'RCFN', 'RCQC', 'RCYU'];

  const pick = (list, rng) => list[Math.floor(rng() * list.length)];
  // 同方向的另一條平行跑道（沒有就用同一條）
  function parallel(icao, rwyId) {
    const other = Nav.airports[icao].ends.find(e => e.id !== rwyId && e.id.slice(0, 2) === rwyId.slice(0, 2));
    return other ? other.id : rwyId;
  }
  function typeFor(ap, other, rng) {
    if (DOMESTIC.includes(ap) || DOMESTIC.includes(other)) return 'AT76';
    return BIG.includes(ap) && BIG.includes(other) && rng() < 0.5 ? pick(WIDE, rng) : pick(JETS, rng);
  }

  // 折線上距起點 s 公尺的位置
  function at(path, s) {
    let i = 1;
    while (i < path.pts.length - 1 && path.cum[i] < s) i++;
    const a = path.pts[i - 1], b = path.pts[i], k = (s - path.cum[i - 1]) / Math.max(1, path.cum[i] - path.cum[i - 1]);
    return { e: a.e + (b.e - a.e) * k, n: a.n + (b.n - a.n) * k, hdg: Nav.brg(a, b) };
  }
  function makePath(pts) {
    const clean = pts.filter((p, i) => !i || Nav.dist(p, pts[i - 1]) > 50);
    const cum = [0];
    for (let i = 1; i < clean.length; i++) cum.push(cum[i - 1] + Nav.dist(clean[i - 1], clean[i]));
    return { pts: clean, cum, len: cum[cum.length - 1] };
  }

  // 離場：跑道頭 → 跑道尾 → SID 與航路，到 40 公里外為止
  function departure(ap, rwyId, rng) {
    const dest = pick(POPULAR[ap] || ['RCTP'], rng), route = Nav.routes(ap, dest)[0], r = Nav.runway(ap, rwyId);
    const plan = Nav.flightPlan(ap, rwyId, dest, Nav.airports[dest].ends[0].id, route.id, 30000);
    const path = makePath([r.thr, r.end, ...plan.slice(1)]);
    const sid = plan.find(p => p.proc && p.type !== 'arr');
    return { path, len: Math.min(path.len, 45000), other: dest, proc: sid ? sid.proc : null, type: typeFor(ap, dest, rng) };
  }
  // 到場：取整條航路最後 38 公里（STAR 尾段、進場、五邊）
  function arrival(ap, rwyId, rng) {
    const from = pick(POPULAR[ap] || ['RCTP'], rng), route = Nav.routes(from, ap)[0];
    const plan = Nav.flightPlan(from, Nav.airports[from].ends[0].id, ap, rwyId, route.id, 30000);
    const full = makePath(plan), start = Math.max(0, full.len - 38000);
    const first = at(full, start), path = makePath([first, ...full.pts.filter((p, i) => full.cum[i] > start)]);
    const star = plan.find(p => p.proc && /\d[A-Z]$/.test(p.proc) && p.alt === 5000);
    return { path, len: path.len, other: from, proc: star ? star.proc : null, type: typeFor(ap, from, rng) };
  }

  const callsign = rng => `${pick(AIRLINES, rng)} ${200 + Math.floor(rng() * 700)}`;
  const Traffic = { POPULAR, parallel, departure, arrival, at, callsign, path: makePath };
  g.Traffic = Traffic;
  if (typeof module !== 'undefined') module.exports = Traffic;
})(typeof window !== 'undefined' ? window : globalThis);
