// 美國機場官方程序：FAA CIFP（ARINC 424，美國政府資料、不受著作權保護）→ dl/faa/us.json
// 下載 https://aeronav.faa.gov/Upload_313-d/cifp/CIFP_261126.zip，解出 FAACIFP18 到 dl/faa/ 後跑 node tools/faa.js
// 遊戲用，不可作為實際飛航依據。node tools/procedures.js 會把 us.json 併進 js/data/procs.js
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, 'dl/faa/');
const APS = ['KLAX', 'KSFO', 'KSEA', 'KJFK', 'KORD', 'PANC', 'PGUM'];
const lines = fs.readFileSync(dir + 'FAACIFP18', 'latin1').split(/\r?\n/);

const ll = (a, b) => {
  if (!/^[NS]\d{8}$/.test(a) || !/^[EW]\d{9}$/.test(b)) return null;
  const v = (s, n) => (+s.slice(1, 1 + n) + +s.slice(1 + n, 3 + n) / 60 + +s.slice(3 + n) / 100 / 3600) * (/[SW]/.test(s[0]) ? -1 : 1);
  return [+v(a, 2).toFixed(5), +v(b, 3).toFixed(5)];
};
// 座標表：航路點 EA、終端航點 PC、VOR 'D '、NDB DB/PN、跑道頭 PG
const fixes = new Map(), runways = {}, loc = {};
for (const l of lines) {
  if (l[0] !== 'S') continue;
  const sec = l[4];
  if (sec === 'E' && l[5] === 'A') { const p = ll(l.slice(32, 41), l.slice(41, 51)); if (p) fixes.set('EA ' + l.slice(13, 18).trim() + ' ' + l.slice(19, 21), p); }
  else if (sec === 'D') {
    const p = ll(l.slice(32, 41), l.slice(41, 51)) || ll(l.slice(55, 64), l.slice(64, 74));
    if (p) fixes.set('D' + l[5] + ' ' + l.slice(13, 17).trim() + ' ' + l.slice(19, 21), p);
  } else if (sec === 'P') {
    const ap = l.slice(6, 10), sub = l[12], id = l.slice(13, 18).trim(), p = ll(l.slice(32, 41), l.slice(41, 51));
    if (sub === 'C' && p) fixes.set('PC ' + ap + ' ' + id, p);
    else if (sub === 'N' && p) fixes.set('PN ' + ap + ' ' + l.slice(13, 17).trim(), p);
    else if (sub === 'G' && p) { fixes.set('PG ' + ap + ' ' + id, p); (runways[ap] = runways[ap] || {})[id.slice(2)] = p; }
    else if (sub === 'I') loc[ap + ' ' + l.slice(13, 17).trim()] = +l.slice(22, 27) / 100;
  }
}

const nm = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos(a[0] * Math.PI / 180)) * 60;
const points = {};
// 同名但不同地點的點加上機場代碼，避免互相蓋掉
function point(name, p, ap) {
  let n = name;
  if (points[n] && nm(points[n], p) > 1) n = name + '.' + ap.slice(1);
  points[n] = p;
  return n;
}
const recs = {};
for (const l of lines) {
  if (l[0] !== 'S' || l[4] !== 'P' || !APS.includes(l.slice(6, 10)) || !'DEF'.includes(l[12])) continue;
  if (l[38] > '1') continue; // 續行紀錄
  const r = {
    ap: l.slice(6, 10), sub: l[12], proc: l.slice(13, 19).trim(), type: l[19], trans: l.slice(20, 25).trim(), seq: +l.slice(26, 29),
    fix: l.slice(29, 34).trim(), reg: l.slice(34, 36), sec: l.slice(36, 38), desc: l.slice(39, 43), turn: l[43], leg: l.slice(47, 49),
    nav: l.slice(50, 54).trim(), crs: +l.slice(70, 74) / 10, alt: l.slice(84, 89).trim(), angle: l.slice(102, 106).trim(),
  };
  (((recs[r.ap] = recs[r.ap] || {})[r.sub + r.proc] = recs[r.ap][r.sub + r.proc] || [])).push(r);
}
const coord = r => r.fix && (r.sec === 'PC' ? fixes.get(`PC ${r.ap} ${r.fix}`) : r.sec === 'PG' ? fixes.get(`PG ${r.ap} ${r.fix}`)
  : r.sec === 'PN' ? fixes.get(`PN ${r.ap} ${r.fix}`) : r.sec === 'EA' ? fixes.get(`EA ${r.fix} ${r.reg}`)
    : r.sec[0] === 'D' ? fixes.get(`D${r.sec[1] || ' '} ${r.fix} ${r.reg}`) : null);
const alt = s => !s ? 0 : /^FL/.test(s) ? +s.slice(2) * 100 : +s || 0;
const FIXLEG = /^(IF|TF|DF|CF|FC|FD|RF|AF|FA|FM)$/;
const names = rs => {
  const out = [];
  for (const r of [...rs].sort((a, b) => a.seq - b.seq)) {
    if (!FIXLEG.test(r.leg) || r.sec === 'PG') continue;
    const p = coord(r);
    if (!p) continue;
    const n = point(r.fix, p, r.ap);
    if (out[out.length - 1] !== n) out.push(n);
  }
  return out;
};
const join = (...parts) => parts.flat().filter((n, i, a) => n !== a[i - 1]);
const forRunway = (t, rw) => t === '' || t === 'ALL' || t === 'RW' + rw || (t === 'RW' + rw.slice(0, 2) + 'B' && /[LR]$/.test(rw));
const group = rs => Object.entries(rs.reduce((m, r) => ((m[r.type + '|' + r.trans] = m[r.type + '|' + r.trans] || []).push(r), m), {})).map(([k, list]) => ({ type: k[0], trans: k.split('|')[1], list }));

const SID = {}, STAR = {}, APPROACH = {}, GA = {};
for (const ap of APS) {
  const rws = Object.keys(runways[ap] || {}).sort();
  for (const [key, rs] of Object.entries(recs[ap] || {})) {
    const sid = key[0] === 'D', star = key[0] === 'E';
    if (!sid && !star) continue;
    const proc = key.slice(1), name = proc.replace(/(\D)(\d)$/, '$1 $2'), segs = group(rs);
    const rwT = segs.filter(s => (sid ? '14T' : '369').includes(s.type)), common = segs.filter(s => (sid ? '25M' : '258').includes(s.type)), en = segs.filter(s => (sid ? '36SV' : '147').includes(s.type));
    for (const rw of rws) {
      const t = rwT.find(s => forRunway(s.trans, rw)), c = common.find(s => forRunway(s.trans, rw));
      // 離場：有跑道分段的只用在那些跑道
      if (sid && rwT.length && !t) continue;
      if (sid && !rwT.length && common.length && !c) continue;
      let list = sid ? join(t ? names(t.list) : [], c ? names(c.list) : []) : join(c ? names(c.list) : [], t ? names(t.list) : []);
      const trans = en.map(s => ({ id: s.trans, fixes: names(s.list) })).filter(x => x.fixes.length);
      if (!list.length && trans.length) list = sid ? [] : trans[0].fixes.slice(-1);
      if (!list.length) continue;
      // 一開始是航向段（沒有定位點）的離場：先沿跑道方向飛出去再轉
      const first = sid && [...((t || c || {}).list || [])].sort((a, b) => a.seq - b.seq)[0];
      if (first && /^(VA|CA|VM|VI|VD|CD|CI|VR|CR)$/.test(first.leg)) list = ['+3', ...list];
      const table = sid ? SID : STAR;
      (((table[ap] = table[ap] || {})[rw] = table[ap][rw] || [])).push({ name, fixes: list, ...(trans.length ? { trans } : {}) });
    }
  }
  // 進場：ILS 優先，其次 RNAV
  for (const rw of rws) {
    const cand = Object.entries(recs[ap] || {}).filter(([k]) => k[0] === 'F' && /^[IHRL]/.test(k.slice(1)) && (k.slice(2, 4) === rw.slice(0, 2)) && ((k[4] && /[LRC]/.test(k[4]) ? k[4] : '') === rw.slice(2)))
      .sort(([a], [b]) => 'IHRL'.indexOf(a[1]) - 'IHRL'.indexOf(b[1]) || (b.endsWith('Z') ? 1 : 0) - (a.endsWith('Z') ? 1 : 0));
    for (const [key, rs] of cand) {
      const final = rs.filter(r => r.type !== 'A').sort((a, b) => a.seq - b.seq);
      const thr = runways[ap][rw];
      const map = final.findIndex(r => r.desc[2] === 'M'); // 第一個誤失進場航段
      const before = map < 0 ? final : final.slice(0, map);
      const faf = before.find(r => r.desc[3] === 'F');
      if (!faf) continue;
      const fap = alt(faf.alt), ffNm = Math.max(5, Math.min(9, fap / 318));
      let far = before.filter(r => coord(r) && r.sec !== 'PG' && nm(coord(r), thr) > ffNm + 0.8);
      if (!far.length) { // 最後進場段沒有更遠的點：從轉接段找
        far = rs.filter(r => r.type === 'A' && coord(r) && nm(coord(r), thr) > ffNm + 0.8).slice(-1);
      }
      if (!far.length) continue;
      const pts = far.slice(-2).map((r, i, a) => [point(r.fix, coord(r), ap), alt(r.alt) || fap, i === a.length - 1 ? 180 : 200]);
      const last = before[before.length - 1], ils = key[1] === 'I' && faf.nav && loc[ap + ' ' + faf.nav];
      const title = `${{ I: 'ILS', H: 'RNP', R: 'RNAV', L: 'LOC' }[key[1]]} RWY${rw}`;
      (APPROACH[ap] = APPROACH[ap] || {})[rw] = {
        name: title, ils: ils ? [faf.nav, ils.toFixed(2)] : null, crs: String(Math.round(last.crs || faf.crs) % 360 || 360).padStart(3, '0'),
        gp: Math.abs(+(before.find(r => r.angle) || {}).angle || 300) / 100, da: 200, pts, fap,
      };
      // 誤失進場
      const miss = map < 0 ? [] : final.slice(map), climb = miss.find(r => /^(CA|VA)$/.test(r.leg));
      const turn = miss.find(r => r.turn === 'L' || r.turn === 'R');
      const gaFix = names(miss).slice(-2);
      if (gaFix.length) (GA[ap] = GA[ap] || {})[rw] = {
        ...(climb ? { climb: alt(climb.alt) } : {}), ...(turn ? { turn: turn.turn === 'L' ? 'left' : 'right' } : {}),
        fixes: gaFix, alt: Math.max(...miss.map(r => alt(r.alt)), 2000),
      };
      break;
    }
  }
}

fs.writeFileSync(dir + 'us.json', JSON.stringify({ points, SID, STAR, APPROACH, GA }));
for (const ap of APS) {
  const n = t => Object.values(t[ap] || {}).reduce((s, l) => s + l.length, 0);
  console.log(ap, '跑道', Object.keys(runways[ap] || {}).length, 'SID', n(SID), 'STAR', n(STAR), '進場', Object.keys(APPROACH[ap] || {}).length, '重飛', Object.keys(GA[ap] || {}).length);
}
console.log('點', Object.keys(points).length, '大小', Math.round(fs.statSync(dir + 'us.json').size / 1024), 'KB');
