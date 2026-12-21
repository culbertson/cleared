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

  // ---------- 地圖頁的底圖：地形陰影、10m 海岸、湖、河、國界、城市 ----------
  // 資料（Natural Earth 10m、AWS Terrain Tiles）第一次開地圖才載入
  let data = null, loading = false;
  const hooks = [];
  function ensureData(cb) {
    if (data) return;
    if (cb) hooks.push(cb);
    if (loading) return;
    loading = true;
    let left = 2;
    const done = () => { if (--left) return; decode(); loading = false; hooks.splice(0).forEach(f => f()); };
    for (const f of ['js/data/mapdata.js', 'js/data/relief-world.js']) { const sc = document.createElement('script'); sc.src = f; sc.onload = done; sc.onerror = done; document.head.appendChild(sc); }
  }
  function unpackLine(a) { const n = a.length / 2, out = new Float32Array(a.length); let x = 0, y = 0; for (let i = 0; i < n; i++) { x = i ? x + a[2 * i] : a[0]; y = i ? y + a[2 * i + 1] : a[1]; out[2 * i] = x / 1000; out[2 * i + 1] = y / 1000; } return out; }
  function decode() {
    const M = g.MAPDATA; if (!M) return;
    const span = l => { let a = 1e9, b = -1e9; for (let i = 0; i < l.length; i += 2) { a = Math.min(a, l[i]); b = Math.max(b, l[i]); } return b - a; };
    data = {
      land: M.land.map(p => p.map(unpackLine)).filter(p => span(p[0]) < 180),
      lakes: M.lakes.map(p => p.map(unpackLine)).filter(p => span(p[0]) < 180),
      rivers: M.rivers.map(unpackLine), borders: M.borders.map(unpackLine), places: M.places
    };
  }
  const RAMP = [[0, [196, 214, 160]], [150, [214, 220, 160]], [500, [208, 200, 146]], [1000, [196, 176, 132]], [2000, [176, 148, 112]], [3200, [168, 150, 134]], [4500, [214, 208, 200]], [6500, [250, 250, 250]]];
  function tint(h) {
    let i = 1; while (i < RAMP.length - 1 && h > RAMP[i][0]) i++;
    const [h0, c0] = RAMP[i - 1], [h1, c1] = RAMP[i], t = Math.min(1, Math.max(0, (h - h0) / (h1 - h0)));
    return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
  }
  const base = { key: '', canvas: null };
  function drawBase(x, w, h, o, C) {
    if (!(w > 0 && h > 0)) return;
    const F = Nav.frame, K = Math.cos(F.clat * R) * 111320, MM = 110574, ppm = o.ppm, rot = (o.rot || 0) * R, c = Math.cos(rot), s = Math.sin(rot);
    const wrap = d => d - 360 * Math.round(d / 360);
    const sc = (x.getTransform && x.getTransform().a) || 1;
    const key = [w, h, sc, Math.round(o.cx), Math.round(o.cn), ppm, o.rot || 0, F.lat, F.lon, !!data].join();
    if (base.key === key && base.canvas) { x.drawImage(base.canvas, 0, 0, w, h); return; }
    const cv = base.canvas || (base.canvas = document.createElement('canvas'));
    cv.width = Math.round(w * sc); cv.height = Math.round(h * sc);
    const b = cv.getContext('2d'); b.setTransform(sc, 0, 0, sc, 0, 0); b.lineJoin = b.lineCap = 'round';
    b.fillStyle = C.bg; b.fillRect(0, 0, w, h);
    // 緯經度 → 畫面
    const sx = (lon, l0) => (wrap(lon - F.lon + 0) + 0), proj = (lon, lat, ref) => {
      const e = (wrap(ref - F.lon) + wrap(lon - ref)) * K, n = (lat - F.lat) * MM, de = e - o.cx, dn = n - o.cn;
      return [w / 2 + (de * c - dn * s) * ppm, h / 2 - (de * s + dn * c) * ppm];
    };
    const path = (arr, close) => { b.beginPath(); for (const l of arr) { const ref = l[0]; for (let i = 0; i < l.length; i += 2) { const q = proj(l[i], l[i + 1], ref); i ? b.lineTo(q[0], q[1]) : b.moveTo(q[0], q[1]); } if (close) b.closePath(); } };
    if (data) {
      b.fillStyle = C.land;
      for (const p of data.land) { path(p, true); b.fill('evenodd'); }
      // 地形陰影
      const step = 2, gw = Math.ceil(w / step), gh = Math.ceil(h / step), im = b.createImageData(gw, gh), d = im.data;
      const at = (sxp, syp) => { const u = (sxp - w / 2) / ppm, v = (h / 2 - syp) / ppm, e = o.cx + u * c + v * s, n = o.cn - u * s + v * c; return g.Relief.mapHeight(F.lat + n / MM, F.lon + e / K); };
      const dm = 2 * step / ppm, ex = Math.min(14, Math.max(1, dm / 1800));
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        const px = i * step + step / 2, py = j * step + step / 2, hh = at(px, py), o4 = (j * gw + i) * 4;
        if (hh < 3) continue;
        const dzx = at(px + step, py) - at(px - step, py), dzy = at(px, py + step) - at(px, py - step);
        const gx = dzx / dm * ex, gy = dzy / dm * ex; // 畫面 x 向右、y 向下
        const L = (gx * 0.6 + gy * 0.6) ; // 光從西北來：往西北升的坡亮
        const sh = Math.min(1.25, Math.max(0.55, 0.92 - L * 1.1));
        const t = tint(hh);
        d[o4] = Math.min(255, t[0] * sh); d[o4 + 1] = Math.min(255, t[1] * sh); d[o4 + 2] = Math.min(255, t[2] * sh); d[o4 + 3] = 255;
      }
      const tmp = document.createElement('canvas'); tmp.width = gw; tmp.height = gh; tmp.getContext('2d').putImageData(im, 0, 0);
      b.imageSmoothingEnabled = true; b.drawImage(tmp, 0, 0, gw * step, gh * step);
      // 湖
      b.fillStyle = C.bg; for (const p of data.lakes) { path(p, true); b.fill('evenodd'); }
      b.strokeStyle = 'rgba(70,120,160,.75)'; b.lineWidth = 0.8; for (const p of data.lakes) { path(p, true); b.stroke(); }
      // 海岸
      b.strokeStyle = 'rgba(60,100,135,.9)'; b.lineWidth = ppm > 0.0005 ? 1.3 : 0.9; for (const p of data.land) { path(p, true); b.stroke(); }
      // 河
      if (ppm > 0.00005) { b.strokeStyle = 'rgba(86,148,196,.85)'; b.lineWidth = ppm > 0.0006 ? 1.3 : 0.8; path(data.rivers, false); b.stroke(); }
      // 國界
      b.strokeStyle = 'rgba(122,70,150,.7)'; b.lineWidth = 1; b.setLineDash([5, 3]); path(data.borders, false); b.stroke(); b.setLineDash([]);
    } else {
      for (const land of Nav.LAND) { b.fillStyle = C.land; b.beginPath(); land.forEach((p, i) => { const q = [w / 2 + ((p.e - o.cx) * c - (p.n - o.cn) * s) * ppm, h / 2 - ((p.e - o.cx) * s + (p.n - o.cn) * c) * ppm]; i ? b.lineTo(q[0], q[1]) : b.moveTo(q[0], q[1]); }); b.fill(); }
    }
    // 城市名
    if (data) {
      const need = ppm < 0.00004 ? 6000000 : ppm < 0.00009 ? 2500000 : ppm < 0.00025 ? 1000000 : ppm < 0.0007 ? 400000 : 0;
      const occ = [];
      const list = data.places.slice().sort((a, p) => p[4] - a[4]);
      for (const [name, zh, lat, lon, pop, , cap] of list) {
        if (pop < need && !(cap && ppm > 0.00012 && pop > 800000)) continue;
        const q = proj(lon, lat, lon); if (q[0] < 0 || q[1] < 0 || q[0] > w || q[1] > h) continue;
        const t = zh || name; b.font = '500 10px Roboto, -apple-system, sans-serif'; const tw = b.measureText(t).width + 4;
        const r = [q[0] + 4, q[1] - 6, tw, 12];
        if (occ.some(o2 => r[0] < o2[0] + o2[2] && r[0] + r[2] > o2[0] && r[1] < o2[1] + o2[3] && r[1] + r[3] > o2[1])) continue;
        occ.push(r);
        b.fillStyle = 'rgba(60,48,30,.9)'; b.beginPath(); b.arc(q[0], q[1], cap ? 2.8 : 2, 0, 7); b.fill();
        b.textAlign = 'left'; b.textBaseline = 'middle'; b.lineWidth = 2.5; b.strokeStyle = 'rgba(255,255,255,.8)'; b.strokeText(t, q[0] + 5, q[1]); b.fillStyle = '#3a2f1e'; b.fillText(t, q[0] + 5, q[1]);
      }
    }
    base.key = key;
    x.drawImage(cv, 0, 0, w, h);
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
    else if (o.light && g.Relief && g.Relief.mapHeight) { ensureData(() => { base.key = ''; if (g.Chart.onData) g.Chart.onData(); }); drawBase(x, w, h, o, C); }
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
  g.Chart = { draw, fit, ensureData };
})(window);
