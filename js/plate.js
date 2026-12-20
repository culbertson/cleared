// 自製航圖：依航點與程序資料現畫（版面自行設計，非官方圖面）
(function (g) {
  const Nav = g.Nav, NM = Nav.NM;
  const INK = '#14202e', SOFT = '#5a6b7d', LINE = '#c8d2dc', MAG = '#a4187a';

  // 這座機場可看的圖
  function list(icao, rwyIds) {
    const A = Nav.AERO, out = [];
    for (const rw of rwyIds) {
      const app = A.APPROACH[icao] && A.APPROACH[icao][rw];
      out.push({ kind: 'app', rw, title: app ? app.name : `ILS RWY${rw}` });
      for (const [kind, table] of [['star', A.STAR], ['sid', A.SID]]) {
        const set = table[icao] && table[icao][rw];
        if (set) for (const p of Object.values(set)) out.push({ kind, rw, title: `${kind === 'sid' ? '離場' : '到場'} ${p.name}（${rw}）${p.sim ? '模擬' : ''}`, proc: p });
      }
    }
    return out;
  }

  // 進場的定位點（含高度），沒有官方資料的機場用 13 / 6 浬的五邊
  function approach(icao, rw) {
    const r = Nav.runway(icao, rw), a = Nav.AERO.APPROACH[icao] && Nav.AERO.APPROACH[icao][rw];
    const at = d => Nav.off(r.thr, r.hdg + 180, d * NM);
    const dist = p => Math.max(0, -Nav.rwc(r, p).along) / NM;
    if (a) {
      const pts = a.pts.map(([name, alt, spd]) => ({ name, alt, spd, ...Nav.FIXES[name] }));
      const d = Math.max(5, Math.min(9, a.fap / 318));
      pts.push({ name: 'FAP', alt: a.fap, spd: 160, ...at(d) });
      pts.forEach(p => { p.d = dist(p); });
      return { official: true, r, pts, ils: a.ils, crs: a.crs, gp: a.gp, da: a.da, missed: a.missed || Nav.missedText(icao, rw) };
    }
    const pts = [{ name: 'IF' + rw, alt: 4000, spd: 210, d: 13, ...at(13) }, { name: 'FF' + rw, alt: 2000, spd: 160, d: 6, ...at(6) }];
    const mag = Math.round(r.hdg / 1) % 360 || 360;
    return { official: false, r, pts, ils: null, crs: String(mag).padStart(3, '0'), gp: 3, da: 200, missed: Nav.missedText(icao, rw) };
  }

  function draw(x, w, h, o) {
    const ap = Nav.airports[o.icao], info = approach(o.icao, o.rw), r = info.r;
    x.save();
    x.fillStyle = '#fbfcfd'; x.fillRect(0, 0, w, h);
    const s = Math.max(0.8, Math.min(1.25, w / 640));
    const text = (t, px, py, size = 11, color = INK, align = 'left', bold) => { x.fillStyle = color; x.font = `${bold ? 'bold ' : ''}${size * s}px sans-serif`; x.textAlign = align; x.textBaseline = 'alphabetic'; x.fillText(t, px, py); };
    const rule = (x0, y0, x1, y1, c = LINE, lw = 1, dash) => { x.strokeStyle = c; x.lineWidth = lw; x.setLineDash(dash || []); x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); x.setLineDash([]); };

    // ---- 標題列 ----
    const head = 46 * s;
    const c = Nav.AERO.COMM[o.icao] || { app: ap.appF, tower: ap.tower, ground: ap.ground, atis: '' };
    text(`${ap.zh}機場 ${ap.icao}/${ap.iata}`, 8, 17 * s, 14, INK, 'left', true);
    text(o.title, w - 8, 17 * s, 14, INK, 'right', true);
    const freq = [c.atis && `ATIS ${c.atis}`, `APP ${c.app}`, `TWR ${c.tower}`, `GND ${c.ground}`].filter(Boolean);
    if (o.kind === 'app') freq.unshift(info.ils ? `${info.ils[0]} ${info.ils[1]}` : 'ILS', `航道 ${info.crs}°`);
    text(freq.join('　'), 8, 34 * s, 10.5, SOFT);
    rule(0, head, w, head, INK, 1.5);

    const profH = o.kind === 'app' ? Math.max(84, h * 0.27) : 0, foot = 26 * s;
    const top = head + 2, bottom = h - profH - foot;

    // ---- 平面圖 ----
    let pts;
    if (o.kind === 'app') pts = info.pts;
    else pts = o.proc.fixes.map(n => ({ name: n, ...Nav.FIXES[n] }));
    const all = [...pts, r.thr, r.end];
    const xs = all.map(p => p.e), ys = all.map(p => p.n);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const ppm = Math.min((w - 110) / Math.max(x1 - x0, 6000), (bottom - top - 44) / Math.max(y1 - y0, 6000));
    const P = p => [w / 2 + (p.e - (x0 + x1) / 2) * ppm, (top + bottom) / 2 - (p.n - (y0 + y1) / 2) * ppm];
    x.save();
    x.beginPath(); x.rect(0, top, w, bottom - top); x.clip();
    x.fillStyle = '#d6edf7'; x.fillRect(0, top, w, bottom - top);
    x.fillStyle = '#f3efe4';
    for (const land of Nav.LAND) {
      x.beginPath(); land.forEach((p, i) => { const q = P(p); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.closePath(); x.fill();
    }
    for (const end of ap.ends) { const a = P(end.thr), b = P(end.end); rule(a[0], a[1], b[0], b[1], '#6b7683', 3); }
    const th = P(r.thr), en = P(r.end); rule(th[0], th[1], en[0], en[1], INK, 4);
    if (o.kind === 'app') {
      // 左右定位台的扇形
      const far = Math.max(...pts.map(p => p.d)) * NM;
      x.fillStyle = 'rgba(164,24,122,.13)'; x.beginPath(); x.moveTo(...th);
      for (const side of [-2.5, 2.5]) x.lineTo(...P(Nav.off(r.thr, r.hdg + 180 + side, far)));
      x.closePath(); x.fill();
    }
    const path = o.kind === 'app' ? [...pts, r.thr] : o.kind === 'sid' ? [r.end, ...pts] : pts;
    for (let i = 1; i < path.length; i++) {
      const a = P(path[i - 1]), b = P(path[i]);
      rule(a[0], a[1], b[0], b[1], o.kind === 'app' ? MAG : INK, 2);
      const d = Nav.dist(path[i - 1], path[i]) / NM, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 52) text(`${String(Math.round(Nav.brg(path[i - 1], path[i])) || 360).padStart(3, '0')}° ${d.toFixed(1)}`, mx, my - 3, 9, SOFT, 'center');
    }
    const used = [];
    pts.forEach(p => {
      const q = P(p);
      x.fillStyle = '#fff'; x.strokeStyle = INK; x.lineWidth = 1.3; x.beginPath(); x.moveTo(q[0], q[1] - 6); x.lineTo(q[0] + 5.5, q[1] + 4); x.lineTo(q[0] - 5.5, q[1] + 4); x.closePath(); x.fill(); x.stroke();
      // 標籤放在點的左邊（靠左緣時放右邊），重疊就往下挪
      const left = q[0] > 110, lx = q[0] + (left ? -9 : 9);
      let ly = q[1] - 3;
      for (const u of used) if (Math.abs(u[0] - lx) < 62 && Math.abs(u[1] - ly) < 24 * s) ly = u[1] + 24 * s;
      used.push([lx, ly]);
      text(p.name, lx, ly, 10.5, INK, left ? 'right' : 'left', true);
      if (p.alt) text(`${p.alt}′${p.d ? ` ${p.d.toFixed(1)}D` : ''}`, lx, ly + 11 * s, 9, MAG, left ? 'right' : 'left');
    });
    // 北方與比例尺
    text('N↑', w - 14, top + 16, 12, INK, 'right', true);
    const nm = [2, 5, 10, 20, 50, 100].find(v => v * NM * ppm > 46) || 100, len = nm * NM * ppm;
    rule(10, bottom - 10, 10 + len, bottom - 10, INK, 2); text(`${nm} NM`, 10 + len + 5, bottom - 6, 9);
    x.restore();
    rule(0, bottom, w, bottom, INK, 1);

    // ---- 剖面圖 ----
    if (profH) {
      const base = bottom + profH - 14, far = Math.max(...pts.map(p => p.d)) + 2, hi = Math.max(...pts.map(p => p.alt)) * 1.25;
      const px = d => w - 46 - d / far * (w - 62), py = a => base - a / hi * (profH - 26);
      rule(10, base, w - 10, base, INK, 1);
      rule(px(0), base, px(0), base - 8, INK, 3); text(`RWY${o.rw}`, px(0), base + 12, 9, INK, 'center');
      const fap = pts[pts.length - 1];
      rule(px(0), py(50), px(fap.d), py(fap.alt), MAG, 2);
      let prev = fap;
      for (let i = pts.length - 2; i >= 0; i--) { const p = pts[i]; rule(px(prev.d), py(prev.alt), px(p.d), py(prev.alt), MAG, 2); rule(px(p.d), py(prev.alt), px(p.d), py(p.alt), MAG, 2); prev = p; }
      for (const p of pts) {
        rule(px(p.d), base, px(p.d), py(p.alt), SOFT, 1, [3, 3]);
        text(p.name, px(p.d), py(p.alt) - 13 * s, 9.5, INK, 'center', true);
        text(`${p.alt}′`, px(p.d), py(p.alt) - 3, 9, MAG, 'center');
        text(p.d.toFixed(1), px(p.d), base + 12, 9, SOFT, 'center');
      }
      text(`GP ${info.gp}°　DA ${info.da}′`, w - 10, bottom + 14 * s, 10.5, INK, 'right', true);
    }

    // ---- 底部說明 ----
    rule(0, h - foot, w, h - foot, INK, 1);
    const note = o.kind === 'app' ? `誤失進場：${info.missed}` : o.kind === 'sid' ? `${o.proc.name}　跑道 ${o.rw} 起飛後依序：${o.proc.fixes.join(' → ')}` : `${o.proc.name}　${o.proc.fixes.join(' → ')}`;
    text(note, 8, h - foot + 12 * s, 10, INK);
    const source = o.proc && o.proc.sim ? '遊戲產生的模擬程序（此機場無公開官方資料）' : o.kind === 'app' && !info.official ? '示意圖（此機場無官方程序資料）' : `資料：${/^(K|PA|PG)/.test(o.icao) ? 'FAA CIFP 2612 ' : o.icao.startsWith('RC') ? '民航局 eAIP AIRAC 05/26 ' : '公開航點'}資料，遊戲自繪`;
    text(`${source}　不可用於實際飛航`, 8, h - 3, 8.5, SOFT);
    x.restore();
  }

  g.Plate = { list, draw, approach };
  if (typeof module !== 'undefined') module.exports = g.Plate;
})(typeof window !== 'undefined' ? window : globalThis);
