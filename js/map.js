// 地圖：航路圖、機場圖（停機位與滑行道）、機上小地圖共用
(function (g) {
  const Nav = g.Nav, Airport = g.Airport;
  const R = Math.PI / 180;

  // 深色給機上小地圖，淺色給地圖頁
  const DARK = { bg: 'rgba(14,30,48,.94)', land: '#26382c', grid: null, airway: '#40607e', airTxt: '#8fb4d8', airBg: '#16263a', fix: '#8fb4d8', fixTxt: '#9fb8d0', apron: '#3a414c', taxi: '#59616e', term: '#8b96a8', rwy: '#e8ecf1', rwyIn: '#444b57', stand: '#4fd08f', standTxt: '#cfe8da', ap: '#ffd23f', place: '#8fa8c0', plan: '#b04fa0', wpt: '#fff', wptTxt: '#e8ecf1', active: '#ff4fd8', traffic: '#ffd23f' };
  const LIGHT = { bg: '#93c1dc', land: '#e9e0cb', grid: 'rgba(28,74,127,.13)', airway: 'rgba(28,74,127,.34)', airTxt: '#1c4a7f', airBg: 'rgba(255,255,255,.85)', fix: 'rgba(55,85,122,.8)', fixTxt: '#2e5278', apron: '#c6c9cf', taxi: '#8d949f', term: '#6f7f9c', rwy: '#333a45', rwyIn: '#59616d', stand: '#0a8a57', standTxt: '#123a61', ap: '#1c4a7f', place: '#6b604c', plan: '#ff00e0', wpt: '#1c4a7f', wptTxt: '#162c46', active: '#e600c8', traffic: '#d97700' };

  // 淺色地圖上的機場牌與起降圖釘
  function tag(x, q, t, color, size) {
    x.font = `700 ${size}px Roboto, -apple-system, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    const tw = x.measureText(t).width + 10, th = size + 7;
    x.fillStyle = color; x.beginPath(); x.rect(q[0] - tw / 2, q[1] - th / 2, tw, th); x.fill();
    x.fillStyle = '#fff'; x.fillText(t, q[0], q[1] + .5);
  }
  function pin(x, q, color, up) {
    x.fillStyle = color; x.beginPath(); x.moveTo(q[0], q[1]); x.lineTo(q[0] - 7, q[1] - 11); x.arc(q[0], q[1] - 15, 8.5, Math.PI * .84, Math.PI * .16); x.closePath(); x.fill();
    x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(q[0] - 4, q[1] - 15 + (up ? 3 : -3)); x.lineTo(q[0] + 4, q[1] - 15 + (up ? -3 : 3)); x.stroke();
    x.beginPath(); x.moveTo(q[0], q[1] - 15 + (up ? -3 : 3)); x.lineTo(q[0] + 4, q[1] - 15 + (up ? -3 : 3)); x.lineTo(q[0] + 4, q[1] - 15 + (up ? 1 : -1)); x.stroke();
  }

  function draw(x, w, h, o) {
    const C = o.light ? LIGHT : DARK;
    const rot = (o.rot || 0) * R, c = Math.cos(rot), s = Math.sin(rot), ppm = o.ppm;
    const P = p => { const de = p.e - o.cx, dn = p.n - o.cn; return [w / 2 + (de * c - dn * s) * ppm, h / 2 - (de * s + dn * c) * ppm]; };
    const line = (pts, color, width, dash) => {
      x.strokeStyle = color; x.lineWidth = width; x.setLineDash(dash || []); x.beginPath();
      pts.forEach((p, i) => { const q = P(p); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); });
      x.stroke(); x.setLineDash([]);
    };
    const poly = (pts, color) => { x.fillStyle = color; x.beginPath(); pts.forEach((p, i) => { const q = P(p); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.fill(); };
    const seen = q => q[0] > -60 && q[0] < w + 60 && q[1] > -60 && q[1] < h + 60;
    const text = (t, p, color, size = 10, dy = 0, bg) => {
      const q = P(p); if (!seen(q) || o.labels === false) return;
      x.font = `500 ${size}px Roboto, -apple-system, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      if (bg) { const tw = x.measureText(t).width + 6; x.fillStyle = bg; x.fillRect(q[0] - tw / 2, q[1] + dy - size / 2 - 2, tw, size + 4); }
      x.fillStyle = color; x.fillText(t, q[0], q[1] + dy);
    };
    x.save();
    x.clearRect(0, 0, w, h);
    x.lineJoin = x.lineCap = 'round';
    const airportView = ppm > 0.02;
    x.fillStyle = o.light && airportView ? '#e6ddc7' : C.bg; x.fillRect(0, 0, w, h);
    if (o.light && airportView) { /* 機場圖整片當陸地 */ }
    else if (ppm < 0.00012) for (const c of g.GEO.world) poly(c.map(([lon, lat]) => Nav.xy(lat, lon)), C.land);
    else for (const land of Nav.LAND) poly(land, C.land);
    if (C.grid && !airportView && !rot) {
      const step = 111000 * (ppm < 0.00006 ? 15 : ppm < 0.0004 ? 2 : 0.5) * ppm;
      x.strokeStyle = C.grid; x.lineWidth = 1; x.beginPath();
      for (let gx = ((w / 2 - o.cx * ppm) % step + step) % step; gx < w; gx += step) { x.moveTo(gx, 0); x.lineTo(gx, h); }
      for (let gy = ((h / 2 + o.cn * ppm) % step + step) % step; gy < h; gy += step) { x.moveTo(0, gy); x.lineTo(w, gy); }
      x.stroke();
    }
    if (!airportView) {
      // 航路與航點
      for (const a of Nav.AIRWAYS) {
        const pts = a.fixes.map(f => Nav.FIXES[f]);
        if (ppm < 0.0001) continue;
        line(pts, C.airway, 1.5);
        const m = Math.floor((pts.length - 1) / 2);
        if (ppm > 0.0003) text(a.id, { e: (pts[m].e + pts[m + 1].e) / 2, n: (pts[m].n + pts[m + 1].n) / 2 }, C.airTxt, 10, 0, C.airBg);
      }
      const planned = new Set((o.plan || []).map(w => w.name));
      // 放大後畫出畫面裡的全球航點
      if (g.WNav && ppm >= 0.0016) {
        for (const w2 of g.WNav.near(Nav.ll({ e: o.cx, n: o.cn }), Math.hypot(w, h) / 2 / ppm / 1000, 220)) {
          if (Nav.FIXES[w2.name]) continue;
          const q = P(Nav.xy(w2.lat, w2.lon));
          x.strokeStyle = C.fix; x.lineWidth = 1; x.globalAlpha = 0.7;
          x.beginPath(); x.moveTo(q[0], q[1] - 3); x.lineTo(q[0] + 3, q[1] + 2); x.lineTo(q[0] - 3, q[1] + 2); x.closePath(); x.stroke();
          if (ppm > 0.003) text(w2.name, { e: Nav.xy(w2.lat, w2.lon).e, n: Nav.xy(w2.lat, w2.lon).n }, C.fixTxt, 8, 11);
          x.globalAlpha = 1;
        }
      }
      for (const [name, p] of ppm < 0.00012 ? [] : Object.entries(Nav.FIXES)) {
        if (ppm < 0.0012 && !planned.has(name)) continue;
        const q = P(p);
        x.strokeStyle = C.fix; x.lineWidth = 1.2; x.beginPath(); x.moveTo(q[0], q[1] - 4); x.lineTo(q[0] + 4, q[1] + 3); x.lineTo(q[0] - 4, q[1] + 3); x.closePath(); x.stroke();
        if (ppm > 0.00045) text(name, p, C.fixTxt, 9, 13);
      }
    }
    for (const ap of Object.values(Nav.airports)) {
      if (!seen(P(ap.center)) && Math.hypot(ap.center.e - o.cx, ap.center.n - o.cn) * ppm > Math.max(w, h) + 6000 * ppm) continue;
      const d = ap.data, T = p => ({ e: p[0], n: p[1] });
      if (airportView) {
        for (const a of d.aprons) poly(a.map(T), C.apron);
        for (const t of d.taxiways) line(t.pts.map(T), C.taxi, Math.max(1, 22 * ppm));
        for (const t of d.terminals) poly(t.map(T), C.term);
      }
      const drawn = new Set();
      for (const r of ap.ends) {
        if (drawn.has(r.pair)) continue; drawn.add(r.pair);
        line([r.thr, r.end], C.rwy, Math.max(2, r.width * ppm));
        if (airportView) line([r.thr, r.end], C.rwyIn, Math.max(1, (r.width - 8) * ppm), [30 * ppm, 30 * ppm]);
      }
      if (airportView) {
        if (ppm > 0.09) {
          const placed = [];
          for (const t of d.taxiways) {
            if (!t.ref) continue;
            const m = t.pts[t.pts.length >> 1], p = T(m), q = P(p);
            if (placed.some(v => Math.hypot(v[0] - q[0], v[1] - q[1]) < 34)) continue;
            placed.push(q); text(t.ref, p, '#ffd23f', 9, 0, 'rgba(0,0,0,.75)');
          }
        }
        const sel = o.selStand && o.selStand.ap === ap.icao ? o.selStand.ref : null;
        if (ppm > 0.06 && o.stands !== false) for (const st of Nav.stands(ap.icao)) {
          const q = P(st), on = st.ref === sel;
          x.fillStyle = on ? C.active : C.stand; x.beginPath(); x.arc(q[0], q[1], on ? 7 : ppm > 0.3 ? 4 : 2.5, 0, 7); x.fill();
          if (on || ppm > 0.32) text(st.ref, st, on ? '#fff' : C.standTxt, on ? 12 : 9, -11, on ? '#8a1f73' : null);
        }
        for (const r of ap.ends) text(r.id, Nav.off(r.thr, r.hdg + 180, 26 / ppm * 0.6), o.selRwy === ap.icao + r.id ? '#ff8fe4' : '#fff', 11, 0, 'rgba(0,0,0,.7)');
      } else {
        const q = P(ap.center);
        x.fillStyle = C.ap; x.beginPath(); x.arc(q[0], q[1], 4, 0, 7); x.fill();
        if (o.light) {
          if (ppm > 0.00012 && ap.icao !== o.dep && ap.icao !== o.arr && seen(q)) tag(x, [q[0], q[1] - 13], `${ap.icao} ${ap.zh}`, 'rgba(28,74,127,.72)', 10);
        } else if (ppm > 0.00012) text(`${ap.icao} ${ap.zh}`, ap.center, C.ap, 11, -12);
        else if (o.label === ap.icao) text(ap.iata, ap.center, C.ap, 11, -10, 'rgba(0,0,0,.65)');
      }
    }
    // 松山目視飛行用的報告點與禁航區
    // 世界地圖的地名
    if (ppm < 0.00006) for (const [name, lat, lon] of [['台灣', 22.5, 121], ['日本', 37, 138], ['中國', 33, 105], ['東南亞', 12, 103], ['印度', 22, 78], ['歐洲', 50, 15], ['非洲', 5, 20], ['澳洲', -25, 134], ['太平洋', 8, 175], ['北美洲', 45, 260], ['南美洲', -15, 300]]) text(name, Nav.xy(lat, lon), C.place, 11);
    if (o.vfr) {
      x.strokeStyle = '#d9483b'; x.lineWidth = 1.5; const rc = P(Airport.RESTRICTED); x.beginPath(); x.arc(rc[0], rc[1], Airport.RESTRICTED.r * ppm, 0, 7); x.stroke();
      for (const [name, p] of Object.entries(Airport.POINTS)) { const q = P(p); x.fillStyle = o.direct === name ? C.active : C.fix; x.fillRect(q[0] - 3, q[1] - 3, 6, 6); text(name, p, x.fillStyle, 10, 12); }
    }
    if (o.plan) {
      line(o.plan, C.plan, o.light ? 3 : 2);
      if (o.wp && o.plan[o.wp]) line([o.player || o.plan[o.wp - 1], o.plan[o.wp]], '#ff4fd8', 2.5);
      o.plan.forEach((p, i) => {
        if (i === 0 || i === o.plan.length - 1) return;
        const q = P(p); x.fillStyle = i === o.wp ? C.active : C.wpt; x.beginPath(); x.arc(q[0], q[1], 3, 0, 7); x.fill();
        if (ppm > 0.0006 && !airportView) text(p.name, p, i === o.wp ? C.active : C.wptTxt, 9, -10);
      });
    }
    if (o.route) {
      line(o.route, '#ff4fd8', Math.max(3, 8 * ppm));
      const e = P(o.route[o.route.length - 1]); x.fillStyle = '#fff'; x.beginPath(); x.arc(e[0], e[1], 4, 0, 7); x.fill();
    }
    for (const t of o.traffic || []) if (t.e !== undefined) { const q = P(t); x.fillStyle = C.traffic; x.beginPath(); x.arc(q[0], q[1], 3, 0, 7); x.fill(); }
    // 起飛（綠）與降落（紅）圖釘
    if (o.light && !airportView) for (const [icao, color, up] of [[o.dep, '#009c62', true], [o.arr, '#b0282c', false]]) {
      const ap = icao && Nav.airports[icao]; if (!ap) continue;
      const q = P(ap.center); pin(x, q, color, up); tag(x, [q[0], q[1] + 12], `${icao} ${ap.zh}`, color, 11);
    }
    if (o.player) {
      const q = P(o.player);
      x.translate(q[0], q[1]); x.rotate(o.player.hdg * R - rot);
      x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 1;
      x.beginPath(); x.moveTo(0, -10); x.lineTo(2.2, -3); x.lineTo(10, 2); x.lineTo(10, 4.5); x.lineTo(2, 2.5); x.lineTo(1.6, 7); x.lineTo(4.5, 9.5); x.lineTo(-4.5, 9.5); x.lineTo(-1.6, 7); x.lineTo(-2, 2.5); x.lineTo(-10, 4.5); x.lineTo(-10, 2); x.lineTo(-2.2, -3); x.closePath(); x.fill(); x.stroke();
    }
    x.restore();
    return {
      P,
      W: (sx, sy) => { const u = (sx - w / 2) / ppm, v = (h / 2 - sy) / ppm; return { e: o.cx + u * c + v * s, n: o.cn - u * s + v * c }; }
    };
  }

  // 讓一組點剛好放進畫面
  function fit(pts, w, h, pad = 24) {
    const es = pts.map(p => p.e), ns = pts.map(p => p.n);
    const a = Math.min(...es), b = Math.max(...es), c = Math.min(...ns), d = Math.max(...ns);
    return { cx: (a + b) / 2, cn: (c + d) / 2, ppm: Math.min((w - pad * 2) / Math.max(b - a, 1), (h - pad * 2) / Math.max(d - c, 1)) };
  }
  g.Chart = { draw, fit };
})(window);
