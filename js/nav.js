// 地理、機場、滑行路線、航點。座標：e=東、n=北（公尺），原點在桃園機場
(function (g) {
  // 座標中心。預設是桃園；遠方的航班把中心移過去，經度差才不會失真
  const HOME = { lat: 25.0777, lon: 121.2328, clat: 25.5 };
  function build(F) {
  const DATA = g.AIRPORT_DATA || require('./data/airports.js');
  const AERO = g.AERO || require('./data/aero.js');
  const GEO = g.GEO || require('./data/geo.js');
  const K = Math.cos(F.clat * Math.PI / 180) * 111320, M = 110574, NM = 1852;
  const wrap = d => d - 360 * Math.round(d / 360);
  const xy = (lat, lon) => ({ e: wrap(lon - F.lon) * K, n: (lat - F.lat) * M });
  const deg = r => r * 180 / Math.PI, rad = d => d * Math.PI / 180;
  const dist = (a, b) => Math.hypot(a.e - b.e, a.n - b.n);
  const brg = (a, b) => (deg(Math.atan2(b.e - a.e, b.n - a.n)) + 360) % 360;
  const off = (p, hdg, d) => ({ e: p.e + Math.sin(rad(hdg)) * d, n: p.n + Math.cos(rad(hdg)) * d });
  const P = a => ({ e: a[0], n: a[1] });
  const ll = p => ({ lat: F.lat + p.n / M, lon: wrap(F.lon + p.e / K) });
  // 依名稱找航點：官方航點優先，其次全球資料裡離 near 最近的那個
  let builtin = null;
  function fix(name, near) {
    builtin = builtin || new Set(Object.keys(FIXES));
    if (builtin.has(name) || !g.WNav) return FIXES[name];
    const w = g.WNav.find(name, ll(near || { e: 0, n: 0 }));
    return w ? (FIXES[name] = xy(w.lat, w.lon)) : FIXES[name];
  }

  // 區域管制（頻率為遊戲用值）
  const ACC = {
    tpe: { id: 'tpe', name: 'Taipei Control', zh: '台北區管', freq: '129.1' }, naha: { id: 'naha', name: 'Naha Control', zh: '那霸區管', freq: '132.45' },
    tyo: { id: 'tyo', name: 'Tokyo Control', zh: '東京區管', freq: '133.7' }, kobe: { id: 'kobe', name: 'Kobe Control', zh: '神戶區管', freq: '132.3' },
    fuk: { id: 'fuk', name: 'Fukuoka Control', zh: '福岡區管', freq: '134.35' }, sap: { id: 'sap', name: 'Sapporo Control', zh: '札幌區管', freq: '128.2' },
    hk: { id: 'hk', name: 'Hong Kong Radar', zh: '香港雷達', freq: '123.7' }, icn: { id: 'icn', name: 'Incheon Control', zh: '仁川區管', freq: '132.8' }
  };
  // 名稱與頻率：桃園、松山用 eAIP；其他用 OurAirports（石垣沒有公開頻率，為遊戲用值）
  const I = (zh, city, iata, group, acc, delivery, ground, tower, app, appF, zone, appZh) => ({ zh, city, iata, group, acc: ACC[acc], delivery, ground, tower, app, appF, zone: zone || city, appZh: appZh || zh + '進場' });
  const INFO = {
    RCTP: I('桃園', 'Taipei Taoyuan', 'TPE', 'tpe', 'tpe', '121.8', '121.7', '118.7', 'Taipei Approach', '125.1', 'Taoyuan', '台北近場'),
    RCSS: I('松山', 'Taipei Songshan', 'TSA', 'tpe', 'tpe', '121.2', '121.9', '118.1', 'Taipei Approach', '119.7', 'Songshan', '台北近場'),
    RCKH: I('高雄', 'Kaohsiung', 'KHH', 'west', 'tpe', '121.8', '121.9', '118.7', 'Kaohsiung Approach', '121.1'),
    RCMQ: I('台中', 'Taichung', 'RMQ', 'west', 'tpe', '121.9', '121.9', '118.75', 'Taichung Approach', '120.4'),
    RCQC: I('澎湖', 'Magong', 'MZG', 'west', 'tpe', '121.9', '121.9', '118.3', 'Magong Approach', '128.1'),
    RCBS: I('金門', 'Kinmen', 'KNH', 'west', 'tpe', '118.0', '118.0', '118.0', 'Kinmen Approach', '124.6'),
    RCFN: I('台東', 'Taitung', 'TTT', 'east', 'tpe', '118.1', '118.1', '118.1', 'Taitung Approach', '119.4'),
    RCYU: I('花蓮', 'Hualien', 'HUN', 'east', 'tpe', '121.9', '121.9', '118.1', 'Hualien Approach', '119.1'),
    ROAH: I('那霸', 'Naha', 'OKA', 'oka', 'naha', '122.075', '121.8', '118.1', 'Naha Approach', '119.1'),
    ROIG: I('石垣', 'Ishigaki', 'ISG', 'oka', 'naha', '118.0', '118.0', '118.0', 'Naha Approach', '119.1', 'Ishigaki'),
    RJAA: I('成田', 'Tokyo Narita', 'NRT', 'jp', 'tyo', '121.9', '121.85', '118.2', 'Narita Approach', '124.4', 'Narita'),
    RJTT: I('羽田', 'Tokyo Haneda', 'HND', 'jp', 'tyo', '121.825', '121.7', '118.1', 'Tokyo Approach', '119.1', 'Tokyo'),
    RJBB: I('關西', 'Osaka Kansai', 'KIX', 'jp', 'kobe', '121.9', '121.6', '118.2', 'Kansai Approach', '120.25', 'Kansai'),
    RJOO: I('伊丹', 'Osaka Itami', 'ITM', 'jp', 'kobe', '118.8', '121.7', '118.1', 'Kansai Approach', '120.45', 'Osaka'),
    RJGG: I('中部', 'Nagoya Centrair', 'NGO', 'jp', 'tyo', '121.85', '121.8', '118.85', 'Centrair Approach', '121.05', 'Chubu'),
    RJCC: I('新千歲', 'Sapporo New Chitose', 'CTS', 'jp', 'sap', '121.9', '121.6', '118.8', 'Chitose Approach', '120.1', 'Chitose'),
    RJFF: I('福岡', 'Fukuoka', 'FUK', 'jp', 'fuk', '121.925', '121.7', '118.4', 'Fukuoka Approach', '119.1'),
    VHHH: I('香港', 'Hong Kong', 'HKG', 'hk', 'hk', '129.9', '121.6', '118.2', 'Hong Kong Approach', '119.1'),
    RKSI: I('仁川', 'Seoul Incheon', 'ICN', 'kr', 'icn', '121.0', '121.4', '118.2', 'Incheon Approach', '120.8', 'Incheon')
  };

  // 世界機場：[中文名, 英文城市, 管制區]
  const WZH = { RKPK: ['釜山金海', 'Busan', 'kr'], VMMC: ['澳門', 'Macau', 'hk'], ZSPD: ['上海浦東', 'Shanghai Pudong', 'sha'], ZBAA: ['北京首都', 'Beijing Capital', 'pek'], RPLL: ['馬尼拉', 'Manila', 'mnl'],
    VTBS: ['曼谷', 'Bangkok', 'bkk'], WSSS: ['新加坡樟宜', 'Singapore Changi', 'sin'], WMKK: ['吉隆坡', 'Kuala Lumpur', 'kul'], VVTS: ['胡志明市', 'Ho Chi Minh', 'vn'], VVNB: ['河內', 'Hanoi', 'vn'],
    WIII: ['雅加達', 'Jakarta', 'jkt'], WADD: ['峇里島', 'Bali', 'jkt'], PGUM: ['關島', 'Guam', 'gum'], PTRO: ['帛琉', 'Palau', 'gum'], KLAX: ['洛杉磯', 'Los Angeles', 'usw'], KSFO: ['舊金山', 'San Francisco', 'usw'],
    KSEA: ['西雅圖', 'Seattle', 'usw'], CYVR: ['溫哥華', 'Vancouver', 'can'], KJFK: ['紐約甘迺迪', 'New York Kennedy', 'use'], KORD: ['芝加哥', 'Chicago OHare', 'use'], PANC: ['安克拉治', 'Anchorage', 'anc'],
    EDDF: ['法蘭克福', 'Frankfurt', 'eur'], EHAM: ['阿姆斯特丹', 'Amsterdam', 'eur'], LOWW: ['維也納', 'Vienna', 'eur'], LFPG: ['巴黎戴高樂', 'Paris', 'eur'], EGLL: ['倫敦希斯洛', 'London Heathrow', 'lon'], EDDM: ['慕尼黑', 'Munich', 'eur'],
    LIMC: ['米蘭', 'Milan', 'eur'], LKPR: ['布拉格', 'Prague', 'eur'], YSSY: ['雪梨', 'Sydney', 'aus'], YBBN: ['布里斯本', 'Brisbane', 'aus'], YMML: ['墨爾本', 'Melbourne', 'aus'], NZAA: ['奧克蘭', 'Auckland', 'nz'], OMDB: ['杜拜', 'Dubai', 'uae'] };
  const WACC = { kr: ['Incheon Control', '仁川區管'], hk: ['Hong Kong Radar', '香港雷達'], sha: ['Shanghai Control', '上海區管'], pek: ['Beijing Control', '北京區管'], mnl: ['Manila Control', '馬尼拉區管'], bkk: ['Bangkok Control', '曼谷區管'],
    sin: ['Singapore Control', '新加坡區管'], kul: ['Lumpur Control', '吉隆坡區管'], vn: ['Vietnam Control', '越南區管'], jkt: ['Jakarta Control', '雅加達區管'], gum: ['Guam Center', '關島區管'], usw: ['Oakland Center', '奧克蘭中心'],
    use: ['New York Center', '紐約中心'], can: ['Vancouver Center', '溫哥華中心'], anc: ['Anchorage Center', '安克拉治中心'], eur: ['Maastricht Radar', '歐洲區管'], lon: ['London Control', '倫敦區管'], aus: ['Melbourne Center', '墨爾本中心'],
    nz: ['Auckland Control', '奧克蘭區管'], uae: ['Emirates Control', '阿聯區管'] };
  function worldInfo(icao, w) {
    const [zh, city, area] = WZH[icao] || [w.city || icao, w.city || icao, 'eur'], f = w.freq || {};
    // 沒有公開頻率的席位用遊戲值
    const tower = f.tower || '118.1', ground = f.ground || '121.9', acc = { id: area, name: WACC[area][0], zh: WACC[area][1], freq: '133.0' };
    const appName = `${city.split(' ')[0]} Approach`;
    return { zh, city, iata: w.iata, group: area === 'kr' ? 'kr' : area === 'hk' ? 'mc' : area, acc, delivery: f.delivery || ground, ground, tower, app: appName, appF: f.app || '119.1', zone: city, appZh: zh + '近場' };
  }

  // ---- 機場與跑道 ----
  // 既有機場的資料是以桃園為原點投影的（形狀用當地緯度），換中心時整座平移
  const REF = { RCTP: [25.0777, 121.2328], RCSS: [25.0694, 121.552], ROAH: [26.196, 127.646], RCKH: [22.5771, 120.35], RCMQ: [24.2647, 120.6206], RCQC: [23.5687, 119.6283], RCBS: [24.4279, 118.3592], RCFN: [22.755, 121.1017], RCYU: [24.0231, 121.6178],
    RJAA: [35.7647, 140.3864], RJTT: [35.5523, 139.7798], RJBB: [34.432, 135.23], RJOO: [34.7855, 135.4382], RJGG: [34.8584, 136.8054], RJCC: [42.7752, 141.6923], RJFF: [33.5859, 130.4507], ROIG: [24.3964, 124.245], VHHH: [22.308, 113.9185], RKSI: [37.4602, 126.4407] };
  const move = (v, de, dn) => {
    if (Array.isArray(v)) return v.length === 2 && typeof v[0] === 'number' ? [v[0] + de, v[1] + dn] : v.map(x => move(x, de, dn));
    return v && v.pts ? { ...v, pts: move(v.pts, de, dn) } : v;
  };
  const moved = (d, de, dn) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, k === 'tinfo' ? v : move(v, de, dn)]));
  const WORLD = g.AIRPORT_WORLD || (typeof require === 'function' ? require('./data/airports-world.js') : {});
  const SOURCES = {};
  for (const [icao, d] of Object.entries(DATA)) {
    if (!REF[icao]) continue;
    const [lat, lon] = REF[icao], p = xy(lat, lon), home = { e: (lon - 121.2328) * Math.cos(25.5 * Math.PI / 180) * 111320, n: (lat - 25.0777) * M };
    const de = p.e - home.e, dn = p.n - home.n;
    SOURCES[icao] = { ref: { lat, lon }, data: Math.abs(de) + Math.abs(dn) < 1 ? d : moved(d, de, dn) };
  }
  for (const [icao, w] of Object.entries(WORLD)) {
    const [lat, lon] = w.ref, p = xy(lat, lon);
    SOURCES[icao] = { ref: { lat, lon }, data: moved(w.data, p.e, p.n) };
    INFO[icao] = INFO[icao] || worldInfo(icao, w);
  }
  const airports = {};
  for (const [icao, src] of Object.entries(SOURCES)) {
    const d = src.data;
    if (!INFO[icao] || !d.runways.length) continue;
    const ends = [];
    for (const r of d.runways) {
      const a = P(r.pts[0]), b = P(r.pts[1]), len = dist(a, b);
      for (const id of r.ref.split('/')) {
        const want = parseInt(id, 10) * 10;
        const fwd = Math.abs(((brg(a, b) - want + 540) % 360) - 180) < 90;
        const thr = fwd ? a : b, end = fwd ? b : a;
        ends.push({ id, ap: icao, thr, end, hdg: brg(thr, end), len, width: r.width, pair: r.ref });
      }
    }
    // 同一跑道代號只留最長的一段
    for (let i = ends.length - 1; i >= 0; i--) if (ends.some((o, j) => j !== i && o.id === ends[i].id && (o.len > ends[i].len || (o.len === ends[i].len && j < i)))) ends.splice(i, 1);
    ends.sort((x, y) => x.id.localeCompare(y.id));
    const c = ends.reduce((s, r) => ({ e: s.e + r.thr.e / ends.length, n: s.n + r.thr.n / ends.length }), { e: 0, n: 0 });
    airports[icao] = { icao, ...INFO[icao], data: d, ends, center: c, ref: src.ref, world: !!WORLD[icao] };
  }
  const runway = (icao, id) => airports[icao].ends.find(r => r.id === id);
  // 跑道座標：along=從跑道頭沿起飛方向，cross=右側為正
  function rwc(r, p) {
    const u = { e: Math.sin(rad(r.hdg)), n: Math.cos(rad(r.hdg)) };
    const de = p.e - r.thr.e, dn = p.n - r.thr.n;
    return { along: de * u.e + dn * u.n, cross: de * u.n - dn * u.e };
  }
  function onAnyRunway(icao, p, margin = 0) {
    for (const r of airports[icao].ends) {
      const c = rwc(r, p);
      if (Math.abs(c.cross) < r.width / 2 + margin && c.along > -60 && c.along < r.len + 60) return r;
    }
    return null;
  }
  const nearestAirport = p => Object.values(airports).reduce((best, a) => dist(p, a.center) < dist(p, best.center) ? a : best);
  // 依風向挑使用中的跑道
  function activeRunways(icao, wind) {
    const ok = airports[icao].ends.filter(r => Math.cos(rad(wind.from - r.hdg)) >= 0);
    return ok.length ? ok : airports[icao].ends;
  }

  // ---- 滑行道路網 ----
  const graphs = {};
  function segDist(p, a, b) {
    const dx = b.e - a.e, dy = b.n - a.n, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.e - a.e) * dx + (p.n - a.n) * dy) / l2));
    const q = { e: a.e + dx * t, n: a.n + dy * t };
    return { d: dist(p, q), q, t };
  }
  function graph(icao) {
    if (graphs[icao]) return graphs[icao];
    const nodes = [], keys = new Map(), adj = [];
    const node = p => {
      const k = Math.round(p.e) + ',' + Math.round(p.n);
      if (!keys.has(k)) { keys.set(k, nodes.length); nodes.push({ e: p.e, n: p.n }); adj.push([]); }
      return keys.get(k);
    };
    const link = (a, b, ref) => {
      if (a === b) return;
      const l = dist(nodes[a], nodes[b]);
      adj[a].push({ to: b, l, ref }); adj[b].push({ to: a, l, ref });
    };
    for (const t of airports[icao].data.taxiways) for (let i = 1; i < t.pts.length; i++) link(node(P(t.pts[i - 1])), node(P(t.pts[i])), t.ref);
    // 把資料中沒接上的片段接回主網
    for (let pass = 0; pass < 40; pass++) {
      const comp = new Array(nodes.length).fill(-1), sizes = [];
      for (let i = 0; i < nodes.length; i++) if (comp[i] < 0) {
        const c = sizes.length, stack = [i]; comp[i] = c; let n = 0;
        while (stack.length) { const u = stack.pop(); n++; for (const e of adj[u]) if (comp[e.to] < 0) { comp[e.to] = c; stack.push(e.to); } }
        sizes.push(n);
      }
      if (sizes.length < 2) break;
      const main = sizes.indexOf(Math.max(...sizes));
      const mains = nodes.map((_, i) => i).filter(i => comp[i] === main);
      let joined = false; const done = new Set();
      for (let c = 0; c < sizes.length; c++) {
        if (c === main) continue;
        let best = null;
        for (let i = 0; i < nodes.length; i++) if (comp[i] === c) for (const j of mains) {
          const d = dist(nodes[i], nodes[j]);
          if (d < 220 && (!best || d < best.d)) best = { d, i, j };
        }
        if (best && !done.has(c)) { link(best.i, best.j, ''); done.add(c); joined = true; }
      }
      if (!joined) { graphs[icao] = { nodes, adj, comp, main }; return graphs[icao]; }
    }
    graphs[icao] = { nodes, adj, comp: new Array(nodes.length).fill(0), main: 0 };
    return graphs[icao];
  }
  function nearestNode(icao, p) {
    const G = graph(icao); let best = 0, bd = 1e18;
    G.nodes.forEach((q, i) => { if (G.comp[i] !== G.main) return; const d = dist(p, q); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function dijkstra(icao, from, to) {
    const G = graph(icao), N = G.nodes.length, D = new Array(N).fill(Infinity), prev = new Array(N).fill(null), seen = new Array(N).fill(false);
    const heap = [[0, from]];
    const push = item => { let k = heap.push(item) - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= item[0]) break; heap[k] = heap[p]; k = p; } heap[k] = item; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[k] = heap[c]; k = c; } heap[k] = last; } return top; };
    D[from] = 0;
    while (heap.length) {
      const [, u] = pop();
      if (seen[u]) continue;
      if (u === to) break;
      seen[u] = true;
      for (const e of G.adj[u]) {
        // 盡量不沿著跑道滑行
        const mid = { e: (G.nodes[u].e + G.nodes[e.to].e) / 2, n: (G.nodes[u].n + G.nodes[e.to].n) / 2 };
        const w = D[u] + e.l * (onAnyRunway(icao, mid) ? 6 : 1);
        if (w < D[e.to]) { D[e.to] = w; prev[e.to] = { u, ref: e.ref }; push([w, e.to]); }
      }
    }
    const idx = [to], refs = [];
    while (prev[idx[0]]) { refs.unshift(prev[idx[0]].ref); idx.unshift(prev[idx[0]].u); }
    return { pts: idx.map(i => G.nodes[i]), refs, ok: idx[0] === from };
  }
  // 滑行道代號依序列出（忽略很短的轉接段）
  function names(r) {
    const runs = [];
    r.refs.forEach((ref, i) => {
      const l = dist(r.pts[i], r.pts[i + 1]);
      if (!ref) return;
      if (runs.length && runs[runs.length - 1].ref === ref) runs[runs.length - 1].l += l;
      else runs.push({ ref, l });
    });
    const out = [];
    for (const x of runs) if (x.l > 45 && out[out.length - 1] !== x.ref) out.push(x.ref);
    return out;
  }
  const NATO = { A: 'Alpha', B: 'Bravo', C: 'Charlie', D: 'Delta', E: 'Echo', F: 'Foxtrot', G: 'Golf', H: 'Hotel', I: 'India', J: 'Juliett', K: 'Kilo', L: 'Lima', M: 'Mike', N: 'November', O: 'Oscar', P: 'Papa', Q: 'Quebec', R: 'Romeo', S: 'Sierra', T: 'Tango', U: 'Uniform', V: 'Victor', W: 'Whiskey', X: 'X-ray', Y: 'Yankee', Z: 'Zulu' };
  const NUM = ['zero', 'one', 'two', 'tree', 'four', 'fife', 'six', 'seven', 'eight', 'niner'];
  const phon = s => [...String(s).toUpperCase()].map(c => NATO[c] || NUM[+c] || '').filter(Boolean).join(' ');
  function via(r) {
    const n = names(r);
    return n.length ? { en: n.map(phon).join(', '), zh: n.join(' → ') } : { en: 'the apron taxilane', zh: '停機坪滑行道' };
  }

  // ---- 停機位與登機門 ----
  // 圖資裡引導線穿過建築或超出鋪面的停機位（tools/badstands.js 掃出來的），不給選
  const BAD_STANDS = {"KSEA":"B4","LIMC":"A24,A25,A26,A27,A28,A29,A30","YMML":"Qantas First,Check-in C,Check-in D,Check-in E,Check-in F,Check-in G,Check-in H,Check-in J,Check-in K,Check-in L,Check-in M,Check-in N,Check-in O,Jetstar Dome,REX Check-in,T2 Baggage C,T3 Baggage C,Virgin Domes","OMDB":"F26L","LFPG":"A05,C05,CF9","KORD":"1,6,9,11,13,15,21,23,25,27,27A,29A,31,33,33A,35,35A,37,37A,103,103A,103C,104,104A,104B,C9,C11,C19,C21,C23,E16,NE9,SR4","EHAM":"BAY2,D71,L1","ZBAA":"224","PANC":"C-1,C-2,C-7,C-8,C-9,C1,C9","KLAX":"60,71A,71B,73,504,505,506","EDDM":"102,103,104,105,A24/A25,A26/27,A28","EDDF":"ASW","KJFK":"8X,12,12X,35,37,39,41,43,D","LOWW":"C74,C75"};
  const standCache = {};
  function stands(icao) {
    if (standCache[icao]) return standCache[icao];
    const d = airports[icao].data, G = graph(icao), out = new Map();
    const nearTwy = p => {
      let best = { d: 1e18 };
      G.nodes.forEach((a, i) => { if (G.comp[i] === G.main) for (const e of G.adj[i]) { const s = segDist(p, a, G.nodes[e.to]); if (s.d < best.d) best = s; } });
      return best;
    };
    const add = (ref, spot, join) => {
      ref = ref.split(';')[0].trim();
      if (/[()]|check-?in|baggage|dome|triebwerk|^TBA/i.test(ref)) return; // 不是停機位的圖資
      if (BAD_STANDS[icao] && BAD_STANDS[icao].split(',').includes(ref)) return;
      if (!ref || out.has(ref) || dist(spot, join) < 8) return;
      out.set(ref, { ref, e: spot.e, n: spot.n, hdg: brg(join, spot), join });
    };
    for (const s of d.stands) {
      if (!s.ref) continue;
      if (s.pts.length > 1) {
        const a = P(s.pts[0]), b = P(s.pts[s.pts.length - 1]), na = nearTwy(a), nb = nearTwy(b);
        const spot = na.d > nb.d ? a : b, other = na.d > nb.d ? b : a, j = nearTwy(other);
        if (j.d < 300) add(s.ref, spot, j.q);
      } else { const p = P(s.pts[0]), j = nearTwy(p); if (j.d < 250) add(s.ref, p, j.q); }
    }
    for (const gt of d.gates) {
      const p = P(gt.pts[0]), j = nearTwy(p);
      if (gt.ref && j.d < 300 && j.d > 40) add(gt.ref, off(p, brg(p, j.q), 25), j.q);
    }
    if (out.size < 4) {
      const hubs = [...d.terminals, ...d.aprons].map(t => t.reduce((c, p) => ({ e: c.e + p[0] / t.length, n: c.n + p[1] / t.length }), { e: 0, n: 0 }));
      const main = G.nodes.filter((q, i) => G.comp[i] === G.main && !onAnyRunway(icao, q, 60));
      const placed = [];
      for (const q of main.map(q => ({ q, d: hubs.length ? Math.min(...hubs.map(h => dist(h, q))) : dist(q, airports[icao].center) })).sort((a, b) => a.d - b.d).map(x => x.q)) {
        if (placed.some(p => dist(p, q) < 90)) continue;
        placed.push(q);
        const hub = hubs.length ? hubs.reduce((a, b) => dist(b, q) < dist(a, q) ? b : a) : airports[icao].center;
        const ref = 'P' + placed.length;
        add(ref, off(q, brg(q, hub), 35), q);
        if (placed.length >= 6) break;
      }
    }
    const list = [...out.values()].sort((a, b) => a.ref.localeCompare(b.ref, 'en', { numeric: true }));
    standCache[icao] = list;
    return list;
  }
  const stand = (icao, ref) => stands(icao).find(s => s.ref === ref) || stands(icao)[0];

  // 跑道進入點與等待線
  function runwayEntry(icao, r) {
    const G = graph(icao); let best = null;
    G.nodes.forEach((p, i) => {
      if (G.comp[i] !== G.main) return;
      const c = rwc(r, p);
      if (Math.abs(c.cross) < r.width / 2 + 12 && c.along > -80 && c.along < r.len * 0.45 && (!best || c.along < best.along)) best = { i, along: c.along };
    });
    if (best) return best;
    const i = nearestNode(icao, r.thr);
    return { i, along: rwc(r, G.nodes[i]).along };
  }
  // 從某位置滑到跑道等待點
  function departureRoute(icao, from, rwyId) {
    const r = runway(icao, rwyId), ent = runwayEntry(icao, r);
    const full = dijkstra(icao, nearestNode(icao, from), ent.i);
    // 等待點：路線上最後一個距跑道中心線 75 公尺以上的位置
    let k = full.pts.length - 1;
    while (k > 0 && Math.abs(rwc(r, full.pts[k]).cross) < 75) k--;
    let hold = full.pts[k];
    if (k < full.pts.length - 1) {
      const a = Math.abs(rwc(r, full.pts[k]).cross), b = Math.abs(rwc(r, full.pts[k + 1]).cross), t = Math.max(0, Math.min(1, (a - 75) / (a - b || 1)));
      hold = { e: hold.e + (full.pts[k + 1].e - hold.e) * t, n: hold.n + (full.pts[k + 1].n - hold.n) * t };
    }
    const route = { pts: [...full.pts.slice(0, k + 1), hold], refs: full.refs.slice(0, k + 1) };
    const crossings = [];
    for (const p of route.pts) { const x = onAnyRunway(icao, p, 8); if (x && x.pair !== r.pair && !crossings.includes(x.pair)) crossings.push(x.pair); }
    const entry = off(r.thr, r.hdg, Math.max(40, ent.along + 40));
    return { ...route, hold, entry, entryNode: graph(icao).nodes[ent.i], crossings, names: names(route), via: via(route) };
  }
  // 落地後的脫離道：前方第一個可用的滑行道交會點
  function exitRoute(icao, rwyId, along, standRef) {
    const r = runway(icao, rwyId), G = graph(icao), st = stand(icao, standRef), cands = [];
    G.nodes.forEach((p, i) => {
      if (G.comp[i] !== G.main) return;
      const c = rwc(r, p);
      if (Math.abs(c.cross) < r.width / 2 + 5 && c.along > along && c.along < r.len + 80) {
        const off2 = G.adj[i].find(e => Math.abs(rwc(r, G.nodes[e.to]).cross) > Math.abs(c.cross) + 4);
        if (off2) cands.push({ i, along: c.along, ref: off2.ref });
      }
    });
    cands.sort((a, b) => a.along - b.along);
    const ex = cands[0] || { i: nearestNode(icao, r.end), ref: '', along: r.len };
    const full = dijkstra(icao, ex.i, nearestNode(icao, st.join));
    const route = { pts: [...full.pts, st.join, { e: st.e, n: st.n }], refs: [...full.refs, '', ''] };
    const crossings = [];
    for (const p of route.pts.slice(6)) { const x = onAnyRunway(icao, p, 0); if (x && x.pair !== r.pair && !crossings.includes(x.pair)) crossings.push(x.pair); }
    return { ...route, exit: ex.ref || names(route)[0] || '', exitAlong: ex.along, stand: st, crossings, via: via(route), names: names(route) };
  }
  // 到路線的距離
  function offRoute(route, p) {
    let d = 1e18;
    for (let i = 1; i < route.pts.length; i++) d = Math.min(d, segDist(p, route.pts[i - 1], route.pts[i]).d);
    return d;
  }

  // ---- 地形 ----
  const tsa = airports.RCSS.center;
  const MOUNTAINS = [
    [0, 11500, 6000, 1120], [-5200, 13000, 5000, 1090], [-12300, 7300, 2800, 616], [-1400, 3000, 1300, 140],
    [1900, 3100, 1500, 170], [6500, 6500, 4000, 700], [4000, -4600, 2300, 375], [10000, -6500, 5000, 600], [1000, -15000, 7000, 820]
  ].map(([e, n, r, h]) => [tsa.e + e, tsa.n + n, r, h]).concat([
    [24.80, 121.45, 16000, 1800], [24.55, 121.35, 26000, 3000], [24.38, 121.23, 22000, 3700], [24.12, 121.27, 30000, 3400],
    [23.75, 121.15, 34000, 3300], [23.47, 120.96, 30000, 3900], [23.00, 120.90, 28000, 3000], [24.80, 121.62, 11000, 1100],
    [35.36, 138.73, 17000, 3776], [36.29, 137.65, 45000, 2900], [35.45, 139.15, 14000, 1500], [34.05, 135.85, 40000, 1700], [33.55, 133.20, 45000, 1800], [32.90, 131.10, 30000, 1600], [43.00, 143.00, 60000, 1900], [42.69, 141.38, 8000, 900], [22.40, 114.12, 5000, 900], [22.25, 113.93, 4500, 870], [37.65, 127.00, 8000, 700],
    [26.70, 128.20, 9000, 420], [26.55, 128.00, 8000, 320], [24.45, 124.19, 6000, 450], [24.33, 123.82, 8000, 400]
  ].map(([lat, lon, r, h]) => { const p = xy(lat, lon); return [p.e, p.n, r, h]; }));
  // 機場周圍壓平，跑道延長線上的地形壓在下滑道以下
  let flat = null;
  function relief(e, n) {
    const p = ll({ e, n });
    let h = g.Relief.height(p.lat, p.lon);
    if (h <= 1) return 0;
    flat = flat || Object.values(airports).map(a => ({ e: a.center.e, n: a.center.n, ends: a.ends }));
    for (const a of flat) {
      const d = Math.hypot(e - a.e, n - a.n);
      if (d > 30000) continue;
      if (d < 4000) return 0;
      if (d < 8000) h *= (d - 4000) / 4000;
      for (const r of a.ends) {
        const u = Math.sin(rad(r.hdg)), v = Math.cos(rad(r.hdg)), de = e - r.thr.e, dn = n - r.thr.n;
        const before = -(de * u + dn * v), cross = Math.abs(de * v - dn * u);
        if (before > -2000 && before < 22000 && cross < 1500 + Math.max(0, before) * 0.08) h = Math.min(h, Math.max(0, before * 0.025 - 60));
      }
    }
    return h;
  }
  function heightAt(e, n) {
    if (g.Relief) return relief(e, n);
    let h = 0;
    for (const [me, mn, r, p] of MOUNTAINS) {
      const d2 = ((e - me) ** 2 + (n - mn) ** 2) / (r * r);
      if (d2 < 1) h = Math.max(h, p * (1 - d2) ** 2);
    }
    return h;
  }
  const poly = a => { const l0 = a[0][1], base = wrap(l0 - F.lon); return a.map(([lat, lon]) => ({ e: (base + wrap(lon - l0)) * K, n: (lat - F.lat) * M })); };
  const lonlat = p => poly(p.map(([lon, lat]) => [lat, lon]));
  const eastAsia = F.lat > 10 && F.lat < 50 && F.lon > 100 && F.lon < 155;
  const LAND = [
    ...GEO.region.map(lonlat),
    ...Object.values(WORLD).flatMap(w => (w.land || []).map(lonlat)),
    // 東亞以外再加粗略的世界海岸線，巡航時腳下才不會全是海
    ...(eastAsia ? [] : GEO.world.map(lonlat)),
    poly([[26.87, 128.26], [26.70, 128.31], [26.50, 128.10], [26.30, 127.92], [26.17, 127.84], [26.09, 127.70], [26.13, 127.645], [26.175, 127.625], [26.23, 127.625], [26.235, 127.69], [26.28, 127.74], [26.40, 127.72], [26.45, 127.80], [26.60, 127.87], [26.70, 127.87]]),
    poly([[24.47, 124.12], [24.55, 124.32], [24.40, 124.28], [24.33, 124.14]]), poly([[24.93, 125.27], [24.75, 125.47], [24.72, 125.26]]), poly([[24.47, 122.94], [24.46, 123.04], [24.43, 122.96]]), poly([[24.41, 123.68], [24.40, 123.93], [24.26, 123.90], [24.29, 123.70]]),
    poly([[23.66, 119.50], [23.66, 119.68], [23.52, 119.66], [23.55, 119.52]]), poly([[24.52, 118.30], [24.50, 118.46], [24.41, 118.45], [24.40, 118.29]])
  ];

  // ---- 航點、航路、飛行計畫 ----
  const dms = t => { const [a, b] = t.split(' '); const v = (x, n) => +x.slice(0, n) + +x.slice(n, n + 2) / 60 + +x.slice(n + 2) / 3600; return xy(v(a, 2), v(b, 3)); };
  const FIXES = {};
  for (const [name, t] of Object.entries(AERO.P)) FIXES[name] = dms(t);
  const AIRWAYS = AERO.AIRWAYS;
  // 日本、韓國的 VOR 導航台（座標取自 OurAirports navaids.csv）。用來讓長程航路沿導航台轉折，不是官方簽派航路
  for (const [name, lat, lon] of [['ALC', 28.444, 129.584], ['HKC', 31.697, 130.583], ['KUE', 32.835, 130.842], ['SUC', 32.756, 132.997], ['KEC', 33.448, 135.794], ['XAC', 34.712, 139.414], ['CJU', 33.385, 126.624]])
    FIXES[name] = dms([lat, lon].map((d, i) => { const D = Math.floor(d), M = Math.floor((d - D) * 60), S = Math.round(((d - D) * 60 - M) * 60); return String(D).padStart(i ? 3 : 2, '0') + String(M).padStart(2, '0') + String(S % 60).padStart(2, '0'); }).join(' '));
  // 台灣往返日本各機場會經過的導航台（由台灣端往日本端排）
  const JP = { RJFF: ['ALC', 'HKC', 'KUE'], RJBB: ['ALC', 'SUC'], RJOO: ['ALC', 'SUC'], RJGG: ['ALC', 'SUC', 'KEC'], RJAA: ['ALC', 'SUC', 'KEC', 'XAC'], RJTT: ['ALC', 'SUC', 'KEC', 'XAC'], RJCC: ['ALC', 'SUC', 'KEC', 'XAC'] };
  // 日本國內線的主幹（由西往東）
  const TRUNK = { RJFF: 0, RJBB: 2, RJOO: 2, RJGG: 2, RJAA: 4, RJTT: 4, RJCC: 4 }, SPINE = ['SUC', 'KEC', 'XAC'];
  const domestic = (dep, arr) => { const i = TRUNK[dep], j = TRUNK[arr]; if (i === undefined || j === undefined || i === j) return []; const part = SPINE.slice(Math.max(0, Math.min(i, j) - 1), Math.max(i, j) - 1); return i < j ? part : part.reverse(); };

  // 其他台灣機場的官方程序（data/procs.js）併進來
  const PROCS = g.PROCS || require('./data/procs.js');
  for (const [name, [lat, lon]] of Object.entries(PROCS.points)) if (!FIXES[name]) FIXES[name] = xy(lat, lon);
  const known = (ap, rw) => airports[ap] && airports[ap].ends.some(e => e.id === rw); // 資料裡可能有遊戲還沒有的機場或跑道
  for (const key of ['SID', 'STAR']) for (const [ap, rws] of Object.entries(PROCS[key])) for (const [rw, list] of Object.entries(rws)) for (const p of list) {
    if (!known(ap, rw)) continue;
    // '+2.5'＝沿跑道方向飛到離場端 2.5 浬才轉彎
    const fixes = p.fixes.map(n => {
      if (n[0] !== '+') return n;
      const r = runway(ap, rw), id = `D${n.slice(1)}-${ap.slice(2)}${rw}`;
      FIXES[id] = off(r.end, r.hdg, +n * NM);
      return id;
    });
    const table = (AERO[key][ap] = AERO[key][ap] || {});
    (table[rw] = table[rw] || {})[p.name] = { name: p.name, fixes, ...(p.trans ? { trans: p.trans } : {}) };
  }
  for (const [ap, rws] of Object.entries(PROCS.APPROACH)) { AERO.APPROACH[ap] = AERO.APPROACH[ap] || {}; for (const [rw, a] of Object.entries(rws)) AERO.APPROACH[ap][rw] = AERO.APPROACH[ap][rw] || a; }

  // 沒有官方資料的機場：依跑道方向產生四個方位的離場與到場程序（畫面與航圖標示「模擬」）
  const DIRS = [['NORTH', 'N', 0], ['EAST', 'E', 90], ['SOUTH', 'S', 180], ['WEST', 'W', 270]];
  for (const ap of Object.values(airports)) {
    AERO.SIM = AERO.SIM || {};
    if (!AERO.SIM[ap.icao] && (AERO.SID[ap.icao] || AERO.STAR[ap.icao])) continue;
    AERO.SIM[ap.icao] = true;
    ap.sim = true;
    const code = ap.iata || ap.icao.slice(1);
    const point = (id, p) => { FIXES[id] = p; return id; };
    const sid = AERO.SID[ap.icao] = {}, star = AERO.STAR[ap.icao] = {};
    for (const r of ap.ends) {
      const first = point(`D4-${code}${r.id}`, off(r.end, r.hdg, 4 * NM));
      sid[r.id] = {}; star[r.id] = {};
      for (const [word, letter, h] of DIRS) {
        const s = `${word} 1`;
        sid[r.id][s] = { name: s, sim: true, fixes: [first, point(`${code}${letter}15`, off(ap.center, h, 18 * NM))] };
        const t = `${word} 2A`;
        star[r.id][t] = { name: t, sim: true, fixes: [point(`${code}${letter}70`, off(ap.center, h, 70 * NM)), point(`${code}${letter}45`, off(ap.center, h, 45 * NM))] };
      }
    }
  }

  // 靠山機場的引導方式：side 1＝在五邊右側、-1＝左側（走海側）；final＝切入五邊的距離（浬）
  // 桃園：東邊是大屯山，三邊一律排在西北側（海上）
  const VEC = { RCTP: { '23L': { side: 1, final: 13 }, '23R': { side: 1, final: 13 }, '05L': { side: -1, final: 13 }, '05R': { side: -1, final: 13 } }, RCYU: { '03': { side: 1, final: 9 }, '21': { side: -1, final: 9 } }, RCFN: { '04': { side: 1, final: 9 }, '22': { side: -1, final: 9 } } };
  const vectoring = (icao, rw) => (VEC[icao] && VEC[icao][rw]) || { side: 0, final: 13 };

  // 復飛（照公布的誤失進場；沒有官方資料的機場：跑道航向爬到 3,000 呎）
  const missedInfo = (icao, rw) => PROCS.GA[icao] && PROCS.GA[icao][rw];
  function missedPlan(icao, rw) {
    const r = runway(icao, rw), p = missedInfo(icao, rw);
    if (!p) return { official: false, alt: 3000, legs: [{ name: 'GA' + rw, ...off(r.end, r.hdg, 4 * NM), alt: 3000, spd: 210, term: true }] };
    const d = Math.max(r.len + 0.8 * NM, (p.climb || 0) / 350 * NM, (p.dme || 0) * NM);
    const legs = [{ name: 'MA' + rw, ...off(r.thr, r.hdg, d), alt: p.alt, spd: 210, term: true, proc: '復飛' }];
    for (const n of p.fixes) legs.push({ name: n, ...FIXES[n], alt: p.alt, spd: 210, term: true, proc: '復飛' });
    return { official: true, alt: p.alt, turn: p.turn, legs };
  }
  function missedText(icao, rw) {
    const p = missedInfo(icao, rw);
    if (!p) return '沿跑道方向爬升至 3000 呎，聽塔台指示';
    const first = p.climb ? `爬升至 ${p.climb} 呎後` : p.dme ? `飛到 ${p.dme} 浬後` : '爬升，';
    return `${first}${p.turn ? (p.turn === 'left' ? '左轉' : '右轉') : ''}直飛 ${p.fixes.join('、')}，保持 ${p.alt} 呎盤旋`;
  }

  // 挑程序：指定的名稱優先，否則挑繞路最少的（繞太多就不用）
  function pickProc(set, key, from, to, end, auto, slack = 25) {
    if (!set) return null;
    // 有航路轉接段（美國程序）的，每個轉接各算一條
    const variants = p => !p.trans ? [p] : [p, ...p.trans.map(t => ({ name: `${p.name}.${t.id}`, fixes: (end ? [...p.fixes, ...t.fixes] : [...t.fixes, ...p.fixes]).filter((n, i, a) => n !== a[i - 1]) }))];
    const score = p => { const f = FIXES[p.fixes[end ? p.fixes.length - 1 : 0]]; return dist(from, f) + dist(f, to); };
    const pick = list => list.reduce((a, b) => (score(b) < score(a) ? b : a));
    if (key && set[key]) return pick(variants(set[key]));
    if (!auto) return null;
    let best = null, cost = dist(from, to) * 1.2 + slack * NM;
    for (const p of Object.values(set).flatMap(variants)) {
      const f = FIXES[p.fixes[end ? p.fixes.length - 1 : 0]], c = dist(from, f) + dist(f, to);
      if (c < cost) { cost = c; best = p; }
    }
    return best;
  }

  // 兩機場之間可選的航路
  const R = (id, zh, sid, via, star) => ({ id, zh, sid, via, star });
  const DIRECT = R('direct', '直飛', null, [], null);
  const WEST = { RCKH: ['PIDGY', 'GUBAO', 'FATAN', 'TENLI', 'DALIN', 'ARLEN'], RCMQ: ['PIDGY'], RCQC: ['PIDGY', 'GUBAO', 'HOTEL'], RCBS: ['PIDGY', 'GUBAO', 'HOTEL', 'ORTIZ', 'INDIA'] };
  const EAST = { RCYU: ['SANAS', 'YILAN', 'WADER', 'TINHO'], RCFN: ['SANAS', 'YILAN', 'WADER', 'TINHO', 'PEIPU', 'TITUS', 'JICHI', 'TACLE', 'DULAN'] };
  // 台灣飛航情報區的官方填報航路（民航局 eAIP ENR 1.10.4、1.10.5）：[離場程序, 航點…]
  const TWOUT = {
    RCTP: [['PIANO', 'PIANO', 'SALMI'], ['ROBIN', 'ROBIN', 'BULAN'], ['MOLKA', 'MOLKA'], ['ROBIN', 'ROBIN', 'BORDO'], ['KUDOS', 'KUDOS', 'SEDKU'], [null, 'TINHO', 'GID', 'POTIB'], [null, 'TINHO', 'TACLE', 'KABAM'],
      ['CHALI', 'CHALI', 'MKG', 'KADLO', 'KAPLI'], ['CHALI', 'CHALI', 'MKG', 'ELATO'], ['PIANO', 'PIANO', 'VIOLA', 'SULEM'], ['PIANO', 'PIANO', 'EMRET', 'KASKA']],
    RCKH: [[null, 'TNN', 'ANLOT', 'APU', 'VIOLA', 'SULEM'], [null, 'TNN', 'ANLOT', 'APU', 'EMRET', 'KASKA'], [null, 'TNN', 'ANLOT', 'APU', 'SALMI'], [null, 'TNN', 'ANLOT', 'APU', 'BULAN'], [null, 'TNN', 'ANLOT', 'MOLKA'],
      [null, 'TNN', 'ANLOT', 'LEKOS', 'BORDO'], [null, 'TNN', 'ANLOT', 'KUDOS', 'SEDKU'], [null, 'HCN', 'PICHU', 'IGURU'], [null, 'HCN', 'POTIB'], [null, 'ANDRE', 'KABAM'], [null, 'ANDRE', 'KAPLI'], [null, 'PARAS', 'ELATO'], [null, 'PARAS', 'CYRUS', 'OLDID']]
  };
  // [..航點, 到場程序]
  const TWIN = {
    RCTP: [['SALMI', 'BAKER'], ['BULAN', 'DRAKE'], ['SEDKU', 'GRACE'], ['ENVAR', 'TONGA'], ['OLDID', 'EXTRA', 'TONGA'], ['SULEM', 'BERBA', 'BAKER'], ['KASKA', 'BERBA', 'BAKER'], ['POTIB', 'SIGANG'], ['KAPLI', 'ANDRE', 'SIGANG']],
    RCKH: [['SULEM', 'BERBA', 'APU', 'PIDGY', 'LUGIA'], ['KASKA', 'BERBA', 'APU', 'PIDGY', 'LUGIA'], ['SALMI', 'APU', 'PIDGY', 'LUGIA'], ['BULAN', 'PIDGY', 'LUGIA'], ['SEDKU', 'APU', 'PIDGY', 'LUGIA'], ['IGURU', 'PICHU', 'HCN'], ['POTIB'], ['ENVAR', 'DADON', 'PORCH'], ['OLDID', 'CYRUS', 'PORCH']]
  };
  const airwayCache = {};
  // 把世界航點登記進 FIXES；同名但位置差很遠的內建點不蓋掉
  function register(p) {
    const q = xy(p.lat, p.lon), old = FIXES[p.name];
    if (!old) FIXES[p.name] = q;
    return dist(FIXES[p.name], q) < 60000 ? p.name : null;
  }
  // 世界航班：台灣段照官方填報航路，出了情報區接公布的航路（全球航點資料 A* 找路）
  function airwayRoute(dep, arr) {
    const key = dep + arr;
    if (airwayCache[key]) return airwayCache[key];
    const a = airports[dep], b = airports[arr], W = g.WNav;
    const at = name => { const p = fix(name, a.center); return p && { ...ll(p), name }; };
    // 挑總距離最短的出境（或進境）點
    const best = (table, fixOf) => {
      let pick = null, cost = Infinity;
      for (const row of table) {
        const p = at(fixOf(row)); if (!p) continue;
        const c = W.km(a.ref, p) + W.km(p, b.ref);
        if (c < cost) { cost = c; pick = row; }
      }
      return pick;
    };
    const out = TWOUT[dep] && best(TWOUT[dep], r => r[r.length - 1]);
    const inn = TWIN[arr] && best(TWIN[arr], r => r[0]);
    const head = out ? out.slice(1) : [];
    const from = out ? at(head[head.length - 1]) : a.ref, to = inn ? at(inn[0]) : b.ref;
    const mid = W.route(from, to).filter(p => W.km(p, a.ref) > 90 && W.km(p, b.ref) > 90 && W.km(p, from) > 15 && W.km(p, to) > 15);
    // 台灣段的點先解析；航路點用 register 給的位置，不能再用 fix 查（同名點會被換成離出發地最近的那個）
    [...head, ...(inn || [])].forEach(at);
    const via = [...head, ...mid.map(register), ...(inn || [])].filter(n => n && FIXES[n]);
    const res = { sid: out ? out[0] : null, via: via.filter((n, i) => via.indexOf(n) === i), star: inn ? inn[inn.length - 1] : null };
    res.zh = out ? `經 ${head[head.length - 1]}` : inn ? `經 ${inn[0]} 進場` : '公布航路';
    return (airwayCache[key] = res);
  }

  function routes(dep, arr) {
    const a = airports[dep], b = airports[arr];
    if (!a || !b) return [DIRECT];
    if ((a.world || b.world) && g.WNav) { const r = airwayRoute(dep, arr); return [R('air', r.zh, r.sid, r.via, r.star), DIRECT]; }
    const out = [], north = a.group === 'tpe', toNorth = b.group === 'tpe';
    const sidFor = n => dep === 'RCSS' ? 'PIANO' : n;
    if (north && arr === 'ROAH') out.push(R('north', '北線 R583', 'ROBIN', ['LEKOS', 'PABSO', 'ANGUS', 'KIKIT', 'BORDO', 'KAORU'], null), R('south', '南線 R595', 'KUDOS', ['GRACE', 'PARTO', 'SEDKU', 'HIRAR'], null));
    else if (dep === 'ROAH' && toNorth) out.push(R('north', '北線 R583', null, ['KAORU', 'BORDO', 'KIKIT', 'ANGUS', 'PABSO', 'LEKOS'], 'DRAKE'), R('south', '南線 R595', null, ['HIRAR', 'SEDKU', 'PARTO'], 'GRACE'));
    else if (north && arr === 'ROIG') out.push(R('south', 'R595', 'KUDOS', ['GRACE', 'PARTO', 'BRENT', 'SEDKU'], null));
    else if (dep === 'ROIG' && toNorth) out.push(R('south', 'R595', null, ['SEDKU', 'BRENT', 'PARTO'], 'GRACE'));
    else if (north && b.group === 'jp') out.push(R('molka', 'MOLKA 出境', 'MOLKA', ['MOLKA', ...(JP[arr] || [])], null),
      R('r583', '北線 R583（ROBIN）', 'ROBIN', ['LEKOS', 'PABSO', 'ANGUS', 'KIKIT', 'BORDO', ...(JP[arr] || [])], null),
      R('r595', '南線 R595（KUDOS）', 'KUDOS', ['GRACE', 'PARTO', 'SEDKU', ...(JP[arr] || [])], null));
    else if (a.group === 'jp' && toNorth) { const rev = (JP[dep] || []).slice().reverse();
      out.push(R('a1', 'A1 進台北', null, [...rev, 'AIPOM', 'OSTAR', 'AISAR'], 'DRAKE'),
        R('r583', '北線 R583（DRAKE）', null, [...rev, 'BORDO', 'KIKIT', 'ANGUS', 'PABSO', 'LEKOS'], 'DRAKE'),
        R('r595', '南線 R595（GRACE）', null, [...rev, 'SEDKU', 'PARTO'], 'GRACE')); }
    else if (north && b.group === 'hk') out.push(R('hk', 'CHALI · A1', 'CHALI', ['MOLIT', 'SWORD', 'KADLO', 'ELATO'], null));
    else if (a.group === 'hk' && toNorth) out.push(R('hk', 'M750 · TONGA', null, ['ENVAR', 'EXTRA', 'RENOT'], 'TONGA'));
    else if (north && b.group === 'kr') out.push(R('kr', '北向 SALMI', sidFor(null), ['PIANO', 'SALMI', 'CJU'], null));
    else if (a.group === 'kr' && toNorth) out.push(R('kr', 'B576 · BAKER', null, ['CJU', 'SALMI', 'DUBAN', 'FITCH', 'BERBA', 'BESTO'], 'BAKER'));
    else if (north && WEST[arr]) out.push(R('w4', '西岸航路', 'CHALI', WEST[arr], null));
    else if (WEST[dep] && toNorth) out.push(R('w4', '西岸航路', null, [...WEST[dep]].reverse(), null));
    else if (north && EAST[arr]) out.push(R('b591', 'B591 東岸', null, EAST[arr], null));
    else if (EAST[dep] && toNorth) out.push(R('b591', 'B591 東岸', null, [...EAST[dep]].reverse(), null));
    else if (a.group === 'jp' && b.group === 'jp' && domestic(dep, arr).length) out.push(R('trunk', '沿導航台', null, domestic(dep, arr), null));
    out.push(DIRECT);
    return out;
  }

  // 完整飛行計畫：起飛跑道 → SID → 航路 → STAR → 進場 → 落地跑道
  // 代號後面可以接 |sid=程序|star=程序，表示玩家自己挑了離場或到場程序，蓋過航路預設的
  function route(dep, arr, key) {
    key = String(key);
    const bar = key.indexOf('|');
    if (bar < 0) return route0(dep, arr, key);
    const pick = {};
    for (const part of key.slice(bar + 1).split('|')) { const [k, v] = part.split('='); if (v) pick[k] = v; }
    const r = route0(dep, arr, key.slice(0, bar));
    return { ...r, id: key, sid: pick.sid || r.sid, star: pick.star || r.star };
  }
  // 某機場在某跑道（不指定就是所有跑道）可選的離場或到場程序：[[代號, 名稱]]
  function procOptions(icao, kind, rwy) {
    const set = (kind === 'SID' ? AERO.SID : AERO.STAR)[icao];
    if (!set) return [];
    const out = new Map();
    for (const [rw, list] of Object.entries(set)) if (!rwy || rw === rwy) for (const [k, p] of Object.entries(list)) if (!out.has(k)) out.set(k, rwy ? p.name : k);
    return [...out].sort((x, y) => x[0] < y[0] ? -1 : 1);
  }
  // 依代號取航路。'custom:底稿:航點,航點' 是玩家自己改的航路（離場、到場程序沿用底稿）
  function route0(dep, arr, key) {
    const list = routes(dep, arr);
    if (!String(key).startsWith('custom:')) return list.find(r => r.id === key) || list[0];
    const [, base, names = ''] = key.split(':'), b = list.find(r => r.id === base) || list[0];
    return { id: key, zh: '自訂航路', sid: b.sid, via: names.split(',').filter(n => FIXES[n] || fix(n, airports[dep].center)), star: b.star };
  }

  // 回傳 [名稱, 位置, 高度呎, 速度節]。距離用浬，a 沿五邊往外為正、c 偏左右
  function arrivalShape(from, b) {
    if (dist(from, b.thr) < 40 * NM) return [];
    const out = rad(b.hdg + 180), u = { e: Math.sin(out), n: Math.cos(out) }, v = { e: u.n, n: -u.e };
    const d = { e: from.e - b.thr.e, n: from.n - b.thr.n };
    const along = d.e * u.e + d.n * u.n, cross = d.e * v.e + d.n * v.n;
    const ang = Math.abs(Math.atan2(cross, along)) * 180 / Math.PI;
    const at = (a, c) => ({ e: b.thr.e + (u.e * a + v.e * c) * NM, n: b.thr.n + (u.n * a + v.n * c) * NM });
    // 周圍 4 公里內最高的地形
    const high = p => Math.max(...[[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => heightAt(p.e + x * 4000, p.n + y * 4000)));
    let side = Math.sign(cross) || 1;
    // 幾乎正前方或正後方來的，三邊排在地形比較低的那一側
    if ((ang < 25 || ang > 155) && high(at(6, -7 * side)) < high(at(6, 7 * side))) side = -side;
    if (ang <= 50) return [['ARR', at(26, 7 * side), 6000, 250], ['BASE', at(16, 3 * side), 4500, 220]];
    if (ang <= 120) return [['ARR', at(20, 16 * side), 7000, 250], ['BASE', at(13, 7 * side), 4500, 220]];
    return [['ARR', at(-9, 15 * side), 8000, 250], ['DWND', at(1, 7 * side), 5500, 230], ['BASE', at(13, 7 * side), 4500, 210]];
  }

  function flightPlan(dep, depRwy, arr, arrRwy, routeId, cruise) {
    const a = runway(dep, depRwy), b = runway(arr, arrRwy);
    const r2 = route(dep, arr, routeId);
    const pt = (name, extra) => ({ name, ...FIXES[name], ...extra });
    const long = dist(a.thr, b.thr) > 100000;
    const sidSet = AERO.SID[dep] && AERO.SID[dep][depRwy], starSet = AERO.STAR[arr] && AERO.STAR[arr][arrRwy];
    const sid = long ? pickProc(sidSet, r2.sid, a.end, FIXES[r2.via[0]] || b.thr, true, (!!PROCS.SID[dep] && dep !== 'RCSS') || !!airports[dep].sim, airports[dep].sim ? 60 : 25) : r2.sid && sidSet && sidSet[r2.sid];
    const lastVia = FIXES[r2.via[r2.via.length - 1]] || (sid && FIXES[sid.fixes[sid.fixes.length - 1]]) || a.end;
    const star = long ? pickProc(starSet, r2.star, lastVia, b.thr, false, (!!PROCS.STAR[arr] && arr !== 'RCSS') || !!airports[arr].sim, airports[arr].sim ? 90 : 25) : r2.star && starSet && starSet[r2.star];
    // 桃園與松山這種超短程，直接用簡單的五邊，不繞官方起始點
    const app = dist(a.thr, b.thr) > 60000 && AERO.APPROACH[arr] && AERO.APPROACH[arr][arrRwy];
    const plan = [{ name: 'RW' + depRwy, e: a.thr.e, n: a.thr.n, type: 'dep' }];
    const has = n => plan.some(p => p.name === n);
    if (sid) sid.fixes.forEach((n, i) => plan.push(pt(n, { alt: i ? cruise : 5000, spd: i ? undefined : 250, proc: sid.name, term: i < sid.fixes.length - 1 })));
    else plan.push({ name: 'DEP' + depRwy, ...off(a.end, a.hdg, 6 * NM), alt: 5000, spd: 250, term: true });
    for (const n of r2.via) if (!has(n)) plan.push(pt(n, { alt: cruise }));
    if (star) star.fixes.forEach(n => { if (!has(n)) plan.push(pt(n, { alt: 5000, spd: 230, proc: star.name })); });
    if (app) {
      // 沒有 STAR 時，先到進場的起始點
      const lead = !star && arr === 'RCTP' ? (arrRwy.startsWith('05') ? ['JAMMY'] : ['AUGUR']) : [];
      for (const n of lead) if (!has(n)) plan.push(pt(n, { alt: 5000, spd: 230, term: true }));
      app.pts.forEach(([n, alt, spd], i) => { if (plan[plan.length - 1].name === n) plan.pop(); plan.push(pt(n, { alt, spd, term: true, proc: app.name, ifix: i === app.pts.length - 1 })); });
      const d = Math.max(5, Math.min(9, app.fap / 318)) * NM;
      plan.push({ name: 'FF' + arrRwy, ...off(b.thr, b.hdg + 180, d), alt: app.fap, spd: 160, term: true, proc: app.name });
    } else {
      // 沒有官方程序的機場：依來向排出「到場點→三邊→四邊→攔截」，不是一直線撞進跑道
      const shape = arrivalShape(plan[plan.length - 1], b);
      for (const [n, p, alt, spd] of shape) plan.push({ name: n + arrRwy, ...p, alt, spd, term: true });
      plan.push({ name: 'IF' + arrRwy, ...off(b.thr, b.hdg + 180, (shape.length ? 11 : 13) * NM), alt: shape.length ? 3500 : 4000, spd: 200, term: true, ifix: true });
      plan.push({ name: 'FF' + arrRwy, ...off(b.thr, b.hdg + 180, 6 * NM), alt: 2000, spd: 160, term: true });
    }
    plan.push({ name: 'RW' + arrRwy, e: b.thr.e, n: b.thr.n, type: 'arr', alt: 0, term: true });
    // 短程航班降低巡航高度
    if (planLength(plan) < 120 * NM) plan.forEach(p => { if (p.alt > 15000) p.alt = 15000; });
    return plan;
  }
  // 轉降：從目前位置直接接到新機場的進場
  function divertPlan(pos, arr, arrRwy, alt) {
    const b = runway(arr, arrRwy), app = AERO.APPROACH[arr] && AERO.APPROACH[arr][arrRwy];
    const plan = [{ name: 'PPOS', e: pos.e, n: pos.n, alt }];
    if (app) {
      app.pts.forEach(([n, a, spd], i) => plan.push({ name: n, ...FIXES[n], alt: a, spd, term: true, proc: app.name, ifix: i === app.pts.length - 1 }));
      plan.push({ name: 'FF' + arrRwy, ...off(b.thr, b.hdg + 180, Math.max(5, Math.min(9, app.fap / 318)) * NM), alt: app.fap, spd: 160, term: true, proc: app.name });
    } else {
      const shape = arrivalShape(pos, b);
      for (const [n, p, a, spd] of shape) plan.push({ name: n + arrRwy, ...p, alt: a, spd, term: true });
      plan.push({ name: 'IF' + arrRwy, ...off(b.thr, b.hdg + 180, (shape.length ? 11 : 13) * NM), alt: 3500, spd: 200, term: true, ifix: true });
      plan.push({ name: 'FF' + arrRwy, ...off(b.thr, b.hdg + 180, 6 * NM), alt: 2000, spd: 160, term: true });
    }
    plan.push({ name: 'RW' + arrRwy, e: b.thr.e, n: b.thr.n, type: 'arr', alt: 0, term: true });
    return plan;
  }
  // 用球面距離（公尺）：長程航線用平面座標算會多出三成
  const sphere = (a, b) => 2 * 6371008 * Math.asin(Math.sqrt(Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2));
  function planLength(plan) { let d = 0; for (let i = 1; i < plan.length; i++) d += sphere(ll(plan[i - 1]), ll(plan[i])); return d; }

  // ---- 教練機情境沿用的松山介面 ----
  const s10 = runway('RCSS', '10'), s28 = runway('RCSS', '28');
  const HALF = s10.len / 2, mid = off(s10.thr, s10.hdg, HALF);
  const A = { e: Math.sin(rad(s10.hdg)), n: Math.cos(rad(s10.hdg)) }, C = { e: A.n, n: -A.e };
  const pos = (along, cross) => ({ e: mid.e + A.e * along + C.e * cross, n: mid.n + A.n * along + C.n * cross });
  const rc = (e, n) => ({ along: (e - mid.e) * A.e + (n - mid.n) * A.n, cross: (e - mid.e) * C.e + (n - mid.n) * C.n });
  const at = (e, n, zh) => ({ e: mid.e + e, n: mid.n + n, zh });
  const POINTS = { Guandu: at(-8700, 5400, '關渡'), Yuanshan: at(-2800, 1100, '圓山'), Neihu: at(3800, 1400, '內湖'), Xizhi: at(9500, -300, '汐止'), Banqiao: at(-9200, -5500, '板橋'), Tamsui: at(-10800, 10200, '淡水') };
  const RESTRICTED = { ...at(-4000, -3200), r: 2200 };
  const RIVER = [[-12500, 8600], [-8500, 4800], [-4200, 1900], [-2000, 950], [0, 720], [1500, 950], [3000, 640], [5200, 420], [8000, 700], [11500, 100]].map(([e, n]) => [mid.e + e, mid.n + n]);
  const holds = {};
  const rwy = id => {
    const r = id === '10' ? s10 : s28;
    if (!holds[id]) holds[id] = departureRoute('RCSS', stand('RCSS', trainerStand()), id);
    return { id, sign: id === '10' ? 1 : -1, hdg: r.hdg, thr: r.thr, hold: holds[id].hold, entry: holds[id].entry, turn: id === '10' ? 'left' : 'right' };
  };
  const trainerStand = () => { const l = stands('RCSS'); return (l.find(s => s.ref === '86') || l.find(s => s.ref === '32') || l[0]).ref; };
  const st = stand('RCSS', trainerStand());
  const Airport = { RWY_HDG: s10.hdg, HALF, WIDTH: s10.width, pos, rc, heightAt, MOUNTAINS, POINTS, RESTRICTED, RIVER, rwy, APRON: { e: st.e, n: st.n }, apronHdg: (st.hdg + 180) % 360, mid };

  const Nav = { procOptions, xy, ll, fix, missedPlan, missedText, vectoring, NM, local: P, dist, brg, off, airports, runway, rwc, onAnyRunway, nearestAirport, activeRunways, stands, stand, departureRoute, exitRoute, offRoute, phon, via, trainerStand, heightAt, MOUNTAINS, LAND, FIXES, AIRWAYS, AERO, ACC, routes, route, flightPlan, planLength, divertPlan };
  Nav.frame = F;
  return { Nav, Airport };
  }

  const first = build(HOME), Nav = first.Nav, Airport = first.Airport;
  // 某趟航班用哪個中心：台灣內部維持桃園；其他用兩地的中點。太遠（超過約 4,500 公里）回 long，分離場、到場兩段
  Nav.frameFor = (dep, arr) => {
    const a = Nav.airports[dep], b = Nav.airports[arr];
    if (!a || !b || (a.icao.startsWith('RC') && b.icao.startsWith('RC'))) return HOME;
    const p = a.ref, q = b.ref, mid = (p.lat + q.lat) / 2;
    const km = g.WNav ? g.WNav.km(p, q) : Math.hypot(p.lat - q.lat, p.lon - q.lon) * 100;
    const at = r => ({ lat: r.lat, lon: r.lon, clat: r.lat });
    if (km > 4500) return { ...at(p), long: true, depFrame: at(p), arrFrame: at(q), km };
    const d = q.lon - p.lon - 360 * Math.round((q.lon - p.lon) / 360);
    return { lat: mid, lon: p.lon + d / 2, clat: mid };
  };
  // 兩機場的大圓距離（浬），不受目前座標中心影響
  Nav.gcNm = (a, b) => { const p = Nav.airports[a].ref, q = Nav.airports[b].ref, r = Math.PI / 180;
    const s = Math.sin((q.lat - p.lat) * r / 2), t = Math.sin((q.lon - p.lon) * r / 2);
    return 2 * Math.asin(Math.min(1, Math.sqrt(s * s + Math.cos(p.lat * r) * Math.cos(q.lat * r) * t * t))) * 6371 / 1.852; };
  // 換中心：Nav、Airport 物件本身不變，裡面的內容整批換新
  const listeners = [];
  Nav.onFrame = fn => listeners.push(fn);
  Nav.setFrame = f => {
    f = f || HOME;
    const now = Nav.frame;
    if (Math.abs(f.lat - now.lat) < 0.01 && Math.abs(f.lon - now.lon) < 0.01 && Math.abs(f.clat - now.clat) < 0.01) return false;
    const next = build({ lat: f.lat, lon: f.lon, clat: f.clat });
    Object.assign(Nav, next.Nav); Object.assign(Airport, next.Airport);
    listeners.forEach(fn => fn());
    return true;
  };
  // 地形：Node 也載入真地形；每座機場的格網用到才載
  if (!g.Relief && typeof require === 'function') { try { g.Relief = require('./relief.js'); } catch (e) { /* 沒有地形檔就用山丘 */ } }
  if (g.Relief && g.Relief.register) g.Relief.register(Object.fromEntries(Object.values(Nav.airports).map(a => [a.icao, [a.ref.lat, a.ref.lon]])));
  g.Nav = Nav; g.Airport = Airport;
  if (typeof module !== 'undefined') module.exports = { Nav, Airport };
})(typeof window !== 'undefined' ? window : globalThis);
