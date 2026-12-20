// 機場建物與設施：航廈、空橋、停機位標線、塔台、棚廠、停著的班機。
// 輪廓與空橋位置來自 OpenStreetMap；屋頂造型與立面是依各機場特徵自己畫的示意。
(function (g) {
  const Nav = g.Nav, Models = g.Models;
  const rad = d => d * Math.PI / 180;
  const P = a => ({ e: a[0], n: a[1] });
  const v3 = (e, h, n) => new THREE.Vector3(e, h, -n);
  const mid = (a, b) => ({ e: (a.e + b.e) / 2, n: (a.n + b.n) / 2 });

  // ---- 併成單一網格的實體（每個頂點自帶顏色），一整批只要畫一次。座標 {e, n, h} 相對於 o ----
  function Solid(o) {
    const pos = [], col = [], c = new THREE.Color();
    const tri = (a, b, d, color) => { c.setHex(color); for (const p of [a, b, d]) { pos.push(p.e - o.e, p.h, -(p.n - o.n)); col.push(c.r, c.g, c.b); } };
    const quad = (a, b, d, e, color) => { tri(a, b, d, color); tri(a, d, e, color); };
    const hex8 = (k, color) => { for (const [i, j, l, m] of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [0, 3, 2, 1]]) quad(k[i], k[j], k[l], k[m], color); };
    // 以 p 為底面中心、朝 hdg 的盒子：w 左右、h 高、d 前後
    const box = (p, hdg, w, h, d, color) => {
      const fe = Math.sin(rad(hdg)), fn = Math.cos(rad(hdg));
      const v = (x, y, z) => ({ e: p.e + fn * x + fe * z, n: p.n - fe * x + fn * z, h: p.h + y });
      const W = w / 2, D = d / 2;
      hex8([v(-W, 0, -D), v(W, 0, -D), v(W, 0, D), v(-W, 0, D), v(-W, h, -D), v(W, h, -D), v(W, h, D), v(-W, h, D)], color);
    };
    // a 到 b 的長條（寬 w、高 t），a.h、b.h 是底面高度，可以是斜的
    const beam = (a, b, w, t, color) => {
      const l = Math.hypot(b.e - a.e, b.n - a.n) || 0.01, re = (b.n - a.n) / l * w / 2, rn = -(b.e - a.e) / l * w / 2;
      const v = (p, k, y) => ({ e: p.e + re * k, n: p.n + rn * k, h: p.h + y });
      hex8([v(a, -1, 0), v(a, 1, 0), v(b, 1, 0), v(b, -1, 0), v(a, -1, t), v(a, 1, t), v(b, 1, t), v(b, -1, t)], color);
    };
    // 直立的柱子／圓錐台
    const cyl = (p, r0, r1, h, color, n = 10) => {
      const at = (i, r, y) => ({ e: p.e + Math.sin(i / n * 2 * Math.PI) * r, n: p.n + Math.cos(i / n * 2 * Math.PI) * r, h: p.h + y });
      for (let i = 0; i < n; i++) {
        quad(at(i, r0, 0), at(i + 1, r0, 0), at(i + 1, r1, h), at(i, r1, h), color);
        tri({ e: p.e, n: p.n, h: p.h + h }, at(i, r1, h), at(i + 1, r1, h), color);
      }
    };
    // 橫放的圓柱（油槽、輪胎），軸線朝 hdg，p.h 是圓心高度
    const drum = (p, hdg, r, len, color, n = 10) => {
      const fe = Math.sin(rad(hdg)), fn = Math.cos(rad(hdg));
      const at = (i, z, k = 1) => { const a = i / n * 2 * Math.PI, x = Math.cos(a) * r * k; return { e: p.e + fn * x + fe * z, n: p.n - fe * x + fn * z, h: p.h + Math.sin(a) * r * k }; };
      for (let i = 0; i < n; i++) {
        quad(at(i, -len / 2), at(i + 1, -len / 2), at(i + 1, len / 2), at(i, len / 2), color);
        for (const z of [-len / 2, len / 2]) tri(at(0, z, 0), at(i, z), at(i + 1, z), color);
      }
    };
    // 地面上的標線
    const ribbon = (pts, w, h, color) => {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], l = Math.hypot(b.e - a.e, b.n - a.n); if (l < 0.1) continue;
        const re = (b.n - a.n) / l * w / 2, rn = -(b.e - a.e) / l * w / 2;
        quad({ e: a.e - re, n: a.n - rn, h }, { e: a.e + re, n: a.n + rn, h }, { e: b.e + re, n: b.n + rn, h }, { e: b.e - re, n: b.n - rn, h }, color);
      }
    };
    const geometry = () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      return geo;
    };
    const mesh = mat => {
      const m = new THREE.Mesh(geometry(), mat || new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      m.position.copy(v3(o.e, 0, o.n));
      return m;
    };
    return { tri, quad, box, beam, cyl, drum, ribbon, geometry, mesh };
  }

  function canvasTex(w, h, fn) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
    return t;
  }
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);

  // ---- 幾何小工具 ----
  function segPoint(p, a, b) {
    const dx = b.e - a.e, dy = b.n - a.n, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.e - a.e) * dx + (p.n - a.n) * dy) / l2));
    return { e: a.e + dx * t, n: a.n + dy * t };
  }
  function inPoly(p, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.n > p.n) !== (b.n > p.n) && p.e < (b.e - a.e) * (p.n - a.n) / (b.n - a.n) + a.e) c = !c;
    }
    return c;
  }
  const signedArea = poly => poly.reduce((s, a, i) => { const b = poly[(i + 1) % poly.length]; return s + a.e * b.n - b.e * a.n; }, 0) / 2;
  function nearestEdge(p, polys) {
    let best = { d: 1e18, q: null };
    for (const poly of polys) for (let i = 0; i < poly.length; i++) {
      const q = segPoint(p, poly[i], poly[(i + 1) % poly.length]), d = Nav.dist(p, q);
      if (d < best.d) best = { d, q };
    }
    return best;
  }
  function open(poly) { return poly.length > 3 && Nav.dist(poly[0], poly[poly.length - 1]) < 0.5 ? poly.slice(0, -1) : poly; }

  // ---- 航廈 ----
  // 各機場主航廈的屋頂特徵（示意）
  const ROOF = { RCTP: 'sweep', RCSS: 'flat', RCKH: 'arch', VHHH: 'vault', RKSI: 'arch', RJBB: 'arch', RJGG: 'wave', RJTT: 'wave', RJCC: 'arch', RCMQ: 'arch' };
  const SIGNS = {
    RCTP: '臺灣桃園國際機場  TAIWAN TAOYUAN INTERNATIONAL AIRPORT', RCSS: '臺北松山機場  TAIPEI SONGSHAN AIRPORT', RCKH: '高雄國際航空站  KAOHSIUNG INTERNATIONAL AIRPORT', RCMQ: '臺中國際機場  TAICHUNG AIRPORT',
    RCQC: '澎湖機場  PENGHU AIRPORT', RCBS: '金門航空站  KINMEN AIRPORT', RCFN: '臺東航空站  TAITUNG AIRPORT', RCYU: '花蓮航空站  HUALIEN AIRPORT',
    ROAH: '那覇空港  NAHA AIRPORT', ROIG: '石垣空港  ISHIGAKI AIRPORT', RJAA: '成田国際空港  NARITA AIRPORT', RJTT: '東京国際空港  HANEDA AIRPORT', RJBB: '関西国際空港  KANSAI AIRPORT', RJOO: '大阪国際空港  ITAMI AIRPORT',
    RJGG: '中部国際空港  CENTRAIR', RJCC: '新千歳空港  NEW CHITOSE AIRPORT', RJFF: '福岡空港  FUKUOKA AIRPORT', VHHH: '香港國際機場  HONG KONG INTERNATIONAL AIRPORT', RKSI: '인천국제공항  INCHEON INTERNATIONAL AIRPORT'
  };
  // 屋頂座標系：u 沿建物長軸、v 垂直於長軸
  function frameOf(poly) {
    const n = poly.length, c = poly.reduce((s, p) => ({ e: s.e + p.e / n, n: s.n + p.n / n }), { e: 0, n: 0 });
    let xx = 0, yy = 0, xy = 0;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n], l = Nav.dist(a, b), m = mid(a, b);
      xx += (m.e - c.e) ** 2 * l; yy += (m.n - c.n) ** 2 * l; xy += (m.e - c.e) * (m.n - c.n) * l;
    }
    const t = 0.5 * Math.atan2(2 * xy, xx - yy), ux = Math.cos(t), uy = Math.sin(t);
    const uv = p => ({ u: (p.e - c.e) * ux + (p.n - c.n) * uy, v: -(p.e - c.e) * uy + (p.n - c.n) * ux });
    const hv = Math.max(1, ...poly.map(p => Math.abs(uv(p).v)));
    return { c, uv, hv };
  }
  function roofFn(style, F, H) {
    const q = p => F.uv(p);
    if (style === 'vault') return p => H + 5.5 * Math.abs(Math.sin(Math.PI * q(p).u / 38));
    if (style === 'arch') return p => { const v = Math.min(1, Math.abs(q(p).v) / F.hv); return H + Math.min(12, F.hv * 0.22) * (1 - v * v); };
    if (style === 'wave') return p => H + 2.6 * (1 + Math.sin(2 * Math.PI * q(p).u / 72));
    if (style === 'sweep') return p => { const v = Math.min(1, Math.abs(q(p).v) / F.hv); return H - 3 + 11 * v * v; };
    if (style === 'gable') return p => { const v = Math.min(1, Math.abs(q(p).v) / F.hv); return H + 3.5 * (1 - v); };
    return () => H;
  }
  // 依邊長對半切，相鄰三角形切法一致，屋頂才不會裂開
  function split(a, b, c, L, out) {
    const long = (p, q) => Math.hypot(p.e - q.e, p.n - q.n) > L;
    const ab = long(a, b), bc = long(b, c), ca = long(c, a), n = ab + bc + ca;
    if (!n) { out.push([a, b, c]); return; }
    if (n === 3) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); split(a, x, z, L, out); split(x, b, y, L, out); split(z, y, c, L, out); split(x, y, z, L, out); }
    else if (n === 1) {
      if (!ab) return split(b, c, a, L, out);
      const x = mid(a, b); split(a, x, c, L, out); split(x, b, c, L, out);
    } else {
      if (!(ab && bc)) return split(b, c, a, L, out);
      const x = mid(a, b), y = mid(b, c); split(x, b, y, L, out); split(a, x, y, L, out); split(a, y, c, L, out);
    }
  }
  const edge = (a, b, L, out) => { if (Math.hypot(b.e - a.e, b.n - a.n) > L) { const m = mid(a, b); edge(a, m, L, out); edge(m, b, L, out); } else out.push([a, b]); };

  let wallTex = null, litTex = null, roofTex = null, doorTex = null, glowTex = null;
  function textures() {
    if (wallTex) return;
    // 一格 = 寬 12 公尺、高 5 公尺的一層玻璃帷幕
    wallTex = canvasTex(256, 128, x => {
      const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#8fb0c4'); gr.addColorStop(1, '#3d5566');
      x.fillStyle = gr; x.fillRect(0, 0, 256, 128);
      x.fillStyle = 'rgba(255,255,255,.16)'; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(20 + i * 52, 0); x.lineTo(44 + i * 52, 0); x.lineTo(14 + i * 52, 128); x.lineTo(-4 + i * 52, 128); x.fill(); }
      x.fillStyle = '#d8dde1'; for (let i = 0; i < 256; i += 32) x.fillRect(i, 0, 3, 128);
      x.fillRect(0, 0, 256, 4); x.fillStyle = '#c3c7c9'; x.fillRect(0, 108, 256, 20);
    });
    litTex = canvasTex(256, 128, x => {
      x.fillStyle = '#000'; x.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 256; i += 32) if (rnd() < 0.75) { x.fillStyle = rnd() < 0.8 ? '#e9c983' : '#bcd4f0'; x.fillRect(i + 4, 8, 26, 96); }
    });
    // 屋頂金屬板接縫與天窗
    roofTex = canvasTex(128, 128, x => {
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128);
      x.fillStyle = '#b9c0c4'; for (let i = 0; i < 128; i += 16) x.fillRect(i, 0, 1.5, 128);
      x.fillStyle = '#8b959c'; x.fillRect(0, 0, 4, 128);
      x.fillStyle = '#5d7586'; x.fillRect(56, 30, 14, 68);
    });
    doorTex = canvasTex(64, 64, x => { x.fillStyle = '#6d7580'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#545b65'; for (let i = 0; i < 64; i += 8) x.fillRect(i, 0, 2, 64); });
    for (const t of [wallTex, litTex, roofTex]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  function uvMesh(o, pos, uv, mat) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.position.copy(v3(o.e, 0, o.n));
    return m;
  }
  // 依輪廓蓋建物：牆面、屋頂、屋簷收邊
  function building(o, poly, H, style, sink) {
    const F = frameOf(poly), roof = roofFn(style, F, H), ccw = signedArea(poly) > 0;
    const L = style === 'flat' ? 60 : 14;
    const tris = THREE.ShapeUtils.triangulateShape(poly.map(p => new THREE.Vector2(p.e - o.e, p.n - o.n)), []);
    for (const t of tris) {
      const out = []; split(poly[t[0]], poly[t[1]], poly[t[2]], L, out);
      for (const tri of out) for (const p of tri) { sink.roofPos.push(p.e - o.e, roof(p), -(p.n - o.n)); const q = F.uv(p); sink.roofUv.push(q.u / 24, q.v / 24); }
    }
    let run = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], len = Nav.dist(a, b); if (len < 0.2) continue;
      // 朝外的法線
      const k = ccw ? 1 : -1, ox = (b.n - a.n) / len * k, oy = -(b.e - a.e) / len * k;
      const seg = []; edge(a, b, L, seg);
      for (const [p, q] of seg) {
        const hp = roof(p), hq = roof(q), u0 = run / 12, u1 = (run += Nav.dist(p, q)) / 12;
        const P0 = [p.e - o.e, 0, -(p.n - o.n)], Q0 = [q.e - o.e, 0, -(q.n - o.n)], P1 = [P0[0], hp, P0[2]], Q1 = [Q0[0], hq, Q0[2]];
        sink.wallPos.push(...P0, ...Q0, ...Q1, ...P0, ...Q1, ...P1);
        sink.wallUv.push(u0, 0, u1, 0, u1, hq / 5, u0, 0, u1, hq / 5, u0, hp / 5);
        const out = z => ({ e: z.e + ox * 0.5, n: z.n + oy * 0.5 });
        const pp = out(p), qq = out(q);
        sink.trim.quad({ ...pp, h: hp - 1.3 }, { ...qq, h: hq - 1.3 }, { ...qq, h: hq + 0.5 }, { ...pp, h: hp + 0.5 }, sink.fascia);
        sink.trim.quad({ ...pp, h: hp + 0.5 }, { ...qq, h: hq + 0.5 }, { ...q, h: hq + 0.5 }, { ...p, h: hp + 0.5 }, sink.fascia);
      }
    }
    return { F, roof };
  }
  const areaOf = poly => Math.abs(signedArea(poly));
  function terminalList(ap) {
    const d = ap.data;
    return d.terminals.map((t, i) => {
      const poly = open(t.map(P)), info = (d.tinfo && d.tinfo[i]) || [0, ''], area = areaOf(poly);
      const H = info[0] ? Math.max(8, Math.min(34, info[0])) : area > 30000 ? 24 : area > 8000 ? 18 : area > 2000 ? 12 : 8;
      return { poly, H, area, name: info[1] };
    }).filter(t => t.poly.length >= 3 && t.area > 80);
  }

  function signMesh(text) {
    const tex = canvasTex(1024, 96, x => {
      x.fillStyle = '#14304d'; x.fillRect(0, 0, 1024, 96);
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
      let size = 56; do { x.font = `bold ${size}px sans-serif`; size -= 2; } while (x.measureText(text).width > 990 && size > 20);
      x.fillText(text, 512, 50);
    });
    return new THREE.Mesh(new THREE.PlaneGeometry(1, 96 / 1024), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
  }

  // ---- 停著的班機：把整架飛機併成少數幾個網格 ----
  const merged = new Map();
  function parkedPlane(type, color) {
    const key = type + color;
    if (!merged.has(key)) {
      const model = Models.make(type, color), groups = new Map(), out = new THREE.Group();
      model.updateMatrixWorld(true);
      model.traverse(o => {
        if (!o.isMesh || o.material.transparent) return;
        for (let a = o; a; a = a.parent) if (!a.visible || (a.userData && a.userData.part === 'disc')) return;
        const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        geo.applyMatrix4(o.matrixWorld);
        const list = groups.get(o.material) || { pos: [], nor: [], uv: [] };
        const n = geo.attributes.position.count, uv = geo.attributes.uv;
        for (let i = 0; i < n * 3; i++) { list.pos.push(geo.attributes.position.array[i]); list.nor.push(geo.attributes.normal.array[i]); }
        for (let i = 0; i < n * 2; i++) list.uv.push(uv ? uv.array[i] : 0);
        groups.set(o.material, list);
      });
      for (const [mat, l] of groups) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(l.pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(l.nor, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(l.uv, 2));
        out.add(new THREE.Mesh(geo, mat));
      }
      merged.set(key, out);
    }
    return merged.get(key).clone();
  }
  const NARROW = [['A21N', 0x1d4e89], ['B738', 0x9b2c2c]], WIDE = [['B77W', 0xb7791f], ['A339', 0x6b3fa0]];

  // 機型的艙門、鼻輪位置（模型座標：往前為正的距離）
  function geom(type) {
    const S = Models.SPECS[type];
    if (!S) return type === 'AT76' || type === 'ATR' ? { noseAhead: 9.4, nose: 11.8, R: 1.37, sill: 1.5, doors: [], len: 27.2, span: 27, spec: null }
      : { noseAhead: 1.35, nose: 2.15, R: 0.68, sill: 0.8, doors: [], len: 7.6, span: 11, spec: null };
    const end = S.wing.rake || S.wing.tip;
    return { noseAhead: -S.nose.z, nose: -S.noseZ, R: S.R, sill: S.y - S.R * 0.25, doors: S.doors.map(d => -(S.noseZ + d)), len: S.len, span: end[0] * 2, spec: S };
  }

  // ---- 空橋 ----
  const WALL = 0xc7ccd4, GLASS = 0x33495c, LEG = 0x7c838d, TRIM = 0x9aa4b0;
  function walkway(S, a, b, w, t) {
    S.beam(a, b, w, t, WALL);
    S.beam({ ...a, h: a.h + t * 0.4 }, { ...b, h: b.h + t * 0.4 }, w + 0.08, t * 0.34, GLASS);
    S.beam({ ...a, h: a.h + t }, { ...b, h: b.h + t }, w + 0.2, 0.18, TRIM);
  }
  // br.fixed: 航廈端到轉盤的點；target: 艙門外側 {e, n, h, face 接機口朝向機身的方向}
  function drawBridge(S, br, target) {
    const F = 3.5, fixed = br.fixed, piv = fixed[fixed.length - 1];
    for (let i = 1; i < fixed.length; i++) walkway(S, { ...fixed[i - 1], h: F }, { ...fixed[i], h: F }, 2.9, 2.7);
    for (const p of fixed.slice(1, -1)) S.cyl({ ...p, h: 0 }, 0.45, 0.45, F, LEG, 8);
    // 轉盤
    S.cyl({ ...piv, h: 0 }, 0.7, 0.55, F - 0.2, LEG, 8);
    S.cyl({ ...piv, h: F - 0.2 }, 2.1, 2.1, 3.1, WALL, 14);
    S.cyl({ ...piv, h: F + 2.9 }, 2.25, 1.6, 0.35, TRIM, 14);
    // 接機口在艙門外側，兩節伸縮通道接到接機口
    const face = target.face === undefined ? Nav.brg(piv, target) : target.face;
    const door = Nav.off(target, face + 180, 1.5);
    const len = Nav.dist(piv, door) || 1, ue = (door.e - piv.e) / len, un = (door.n - piv.n) / len;
    const hdg = (Math.atan2(ue, un) * 180 / Math.PI + 360) % 360;
    const on = d => ({ e: piv.e + ue * d, n: piv.n + un * d, h: F + (target.h - F) * Math.max(0, Math.min(1, d / len)) });
    const end = len - 1.2, half = Math.max(1, end * 0.55);
    walkway(S, on(1.8), on(Math.min(end, half + 1.5)), 3.2, 2.85);
    walkway(S, on(Math.max(1.8, half - 1.5)), on(Math.max(2, end)), 2.8, 2.6);
    // 前端操作室與貼機身的遮篷
    S.box({ ...door, h: target.h - 0.15 }, face, 3.4, 3.1, 2.4, WALL);
    S.box({ ...door, h: target.h + 1.2 }, face, 3.5, 1.1, 1.6, GLASS);
    S.box({ ...Nav.off(target, face + 180, 0.25), h: target.h - 0.1 }, face, 2.4, 2.9, 0.5, 0x1c1f24);
    // 前端的升降立柱與行走輪
    const leg = on(Math.max(2, len * 0.74));
    for (const k of [-1.5, 1.5]) S.box({ e: leg.e + un * k, n: leg.n - ue * k, h: 0.7 }, hdg, 0.35, Math.max(0.2, leg.h - 0.7), 0.35, LEG);
    S.box({ ...leg, h: 0.75 }, hdg, 3.6, 0.35, 0.6, 0xd9a521);
    for (const k of [-1.3, 1.3]) S.drum({ e: leg.e + un * k, n: leg.n - ue * k, h: 0.55 }, hdg + 90, 0.55, 0.45, 0x16181c);
  }
  // 沒接飛機時停在原位：往後縮一截（避開機身）
  const restTarget = br => { const piv = br.fixed[br.fixed.length - 1]; return { e: piv.e + (br.end.e - piv.e) * 0.55, n: piv.n + (br.end.n - piv.n) * 0.55, h: 3.5 }; };
  // 停著的飛機該接哪裡：只接機身前段的門（L1，廣體機再加 L2）
  function doorTargets(origin, hdg, type, count) {
    const G = geom(type);
    return G.doors.filter(ahead => G.nose - ahead < G.len * 0.45).slice(0, count)
      .map(ahead => ({ ...Nav.off(Nav.off(origin, hdg, ahead), hdg - 90, G.R + 0.15), h: G.sill, face: (hdg + 90) % 360 }));
  }
  // 兩座空橋時，靠中線的接前門、外側的接後門
  function inOrder(list, targets) {
    if (!targets || !targets.length) return list;
    const k = p => p.e * Math.sin(rad(targets[0].face)) + p.n * Math.cos(rad(targets[0].face));
    return [...list].sort((a, b) => k(b.fixed[b.fixed.length - 1]) - k(a.fixed[a.fixed.length - 1]));
  }

  function makeBridges(ap, terms) {
    const polys = terms.map(t => t.poly), stands = Nav.stands(ap.icao);
    const line = pts => pts.slice(1).reduce((s, p, i) => s + Nav.dist(pts[i], p), 0);
    let list = (ap.data.bridges || []).map(w => {
      const pts = w.map(P);
      if (polys.length && nearestEdge(pts[0], polys).d > nearestEdge(pts[pts.length - 1], polys).d) pts.reverse();
      return { pts };
    }).filter(b => b.pts.length > 1 && line(b.pts) > 8 && line(b.pts) < 160);
    const ref = st => Nav.off(st, st.hdg - 90, 4);
    // 地圖沒有空橋資料的機場（關西、中部、新千歲）：靠航廈的機位自己接一座
    if (!list.length) for (const st of stands) {
      const near = nearestEdge(ref(st), polys);
      if (near.q && near.d > 8 && near.d < 90 && !list.some(b => Nav.dist(b.pts[b.pts.length - 1], ref(st)) < 35)) list.push({ pts: [near.q, ref(st)] });
    }
    for (const b of list) {
      const pts = b.pts, end = pts[pts.length - 1], prev = pts[pts.length - 2], l = Nav.dist(prev, end);
      // 轉盤：最後一段夠長就用倒數第二點，否則放在最後一段的前三分之一
      b.fixed = pts.length >= 3 && l >= 12 ? pts.slice(0, -1) : [...pts.slice(0, -1), { e: prev.e + (end.e - prev.e) * 0.3, n: prev.n + (end.n - prev.n) * 0.3 }];
      b.end = end; b.stand = null;
    }
    const pairs = [];
    for (const b of list) for (const st of stands) { const d = Nav.dist(b.end, ref(st)); if (d < 55) pairs.push({ d, b, st }); }
    pairs.sort((a, b) => a.d - b.d);
    const count = new Map();
    for (const { b, st } of pairs) if (!b.stand && (count.get(st.ref) || 0) < 2) { b.stand = st.ref; count.set(st.ref, (count.get(st.ref) || 0) + 1); }
    return list;
  }

  // ---- 哪些機位停著別家的飛機 ----
  function parking(ap, terms) {
    const polys = terms.map(t => t.poly), stands = Nav.stands(ap.icao);
    const segs = [];
    for (const t of ap.data.taxiways) for (let i = 1; i < t.pts.length; i++) segs.push([P(t.pts[i - 1]), P(t.pts[i])]);
    const clear = (p, d) => !segs.some(([a, b]) => Math.abs(a.e - p.e) < 400 && Math.abs(a.n - p.n) < 400 && Nav.dist(p, segPoint(p, a, b)) < d);
    const near = st => polys.length ? nearestEdge(st, polys).d : 0;
    const chosen = [];
    for (const st of stands.map(s => ({ s, d: near(s) })).sort((a, b) => a.d - b.d).map(x => x.s)) {
      if (chosen.length >= 22) break;
      if (hash(ap.icao + st.ref) % 100 > 62) continue;
      const room = Math.min(120, ...stands.filter(o => o !== st && Nav.dist(o, st) > 30).map(o => Nav.dist(o, st)));
      const pick = room > 66 ? WIDE : NARROW, [type, color] = pick[hash(st.ref) % pick.length], G = geom(type);
      const origin = Nav.off(st, st.hdg + 180, G.noseAhead);
      if (chosen.some(c => Nav.dist(c.st, st) < Math.max(36, (geom(c.type).span + G.span) / 2 + 3))) continue;
      const nose = Nav.off(origin, st.hdg, G.nose), tail = Nav.off(origin, st.hdg + 180, G.len - G.nose);
      if (polys.some(p => inPoly(nose, p) || inPoly(origin, p) || inPoly(tail, p))) continue;
      const tips = [-90, 90].map(k => Nav.off(Nav.off(origin, st.hdg + 180, 4), st.hdg + k, G.span / 2));
      if (![tail, ...tips, origin].every(p => clear(p, 14))) continue;
      chosen.push({ st, type, color, origin, hdg: st.hdg });
    }
    return chosen;
  }

  // ---- 停機位標線 ----
  const YELLOW = 0xe8c33a, WHITE = 0xe9ecef, RED = 0xc8362c;
  function markings(paint, ap) {
    for (const st of Nav.stands(ap.icao)) {
      const at = (ahead, right) => Nav.off(Nav.off(st, st.hdg, ahead), st.hdg + 90, right);
      paint.ribbon([st.join, st], 0.45, 0.16, YELLOW);
      // 停止線（鼻輪壓線）
      paint.ribbon([at(0, -2.2), at(0, 2.2)], 0.6, 0.17, YELLOW);
      paint.ribbon([at(-3, -1.2), at(-3, 1.2)], 0.3, 0.17, YELLOW);
      // 安全區紅線與機坪設備停放格
      for (const k of [-1, 1]) paint.ribbon([at(7, k * 5), at(2, k * 19), at(-36, k * 19)], 0.35, 0.15, RED);
      paint.ribbon([at(7, -5), at(7, 5)], 0.35, 0.15, RED);
      const box = [at(4, 9), at(4, 17), at(-6, 17), at(-6, 9), at(4, 9)];
      paint.ribbon(box, 0.25, 0.15, WHITE);
      for (let i = 0; i < 4; i++) paint.ribbon([at(4 - i * 2.5, 9), at(1.5 - i * 2.5, 17)], 0.2, 0.15, WHITE);
    }
  }

  function build(scene, ap) {
    textures();
    const o = ap.center, terms = terminalList(ap), polys = terms.map(t => t.poly);
    const trim = Solid(o), deco = Solid(o), paint = Solid(o);
    const sink = { wallPos: [], wallUv: [], roofPos: [], roofUv: [], trim, fascia: 0xe6e8ea };
    const main = ROOF[ap.icao];
    const signs = [];
    for (const t of terms) {
      const style = t.area > 7000 && main ? main : t.area < 4000 && /^(RCBS|RCQC|RCFN|RCYU|ROIG)$/.test(ap.icao) ? 'gable' : t.area > 1500 && !main ? 'gable' : 'flat';
      const b = building(o, t.poly, t.H, style, sink);
      // 平屋頂上的空調機組
      if (style === 'flat' && t.area > 600) for (let i = 0; i < Math.min(14, t.area / 900); i++) {
        const k = Math.floor(rnd() * t.poly.length), p = mid(t.poly[k], b.F.c);
        if (inPoly(p, t.poly)) trim.box({ ...p, h: t.H }, rnd() * 180, 3 + rnd() * 5, 1.2 + rnd() * 1.4, 2.5 + rnd() * 4, 0x9aa1a9);
      }
    }
    // 航廈名稱看板：掛在最大幾棟的最長兩面牆上
    for (const t of [...terms].sort((a, b) => b.area - a.area).slice(0, 2)) {
      const ccw = signedArea(t.poly) > 0;
      const edges = t.poly.map((a, i) => ({ a, b: t.poly[(i + 1) % t.poly.length] })).map(e => ({ ...e, l: Nav.dist(e.a, e.b) })).sort((x, y) => y.l - x.l).slice(0, 2);
      for (const e of edges) {
        if (e.l < 30 || !SIGNS[ap.icao]) continue;
        const k = ccw ? 1 : -1, ox = (e.b.n - e.a.n) / e.l * k, oy = -(e.b.e - e.a.e) / e.l * k, m = mid(e.a, e.b), tallness = Math.min(3.4, t.H * 0.24), w = Math.min(e.l * 0.85, tallness * 1024 / 96);
        const mesh = signMesh(SIGNS[ap.icao]); mesh.scale.set(w, w, 1);
        mesh.position.copy(v3(m.e + ox * 1, t.H - tallness / 2 - 1.5, m.n + oy * 1)); mesh.rotation.y = Math.atan2(ox, -oy);
        signs.push(mesh);
      }
    }
    const wallMat = new THREE.MeshLambertMaterial({ map: wallTex, emissive: 0xffffff, emissiveMap: litTex, emissiveIntensity: 0, side: THREE.DoubleSide });
    const roofColor = { RCTP: 0xd9dcde, VHHH: 0xcfd5d8, RJBB: 0xb9c3ca, RKSI: 0xc7ccd0, RCSS: 0xb8b2a6, RCKH: 0xd5d8da }[ap.icao] || 0xc2c4c4;
    const gableColor = 0xa4573f;
    if (sink.wallPos.length) scene.add(uvMesh(o, sink.wallPos, sink.wallUv, wallMat));
    if (sink.roofPos.length) scene.add(uvMesh(o, sink.roofPos, sink.roofUv, new THREE.MeshLambertMaterial({ map: roofTex, color: main || ap.data.terminals.length > 3 ? roofColor : gableColor, side: THREE.DoubleSide })));
    for (const s of signs) scene.add(s);

    const bridges = makeBridges(ap, terms);

    // 棚廠
    const hsink = { wallPos: [], wallUv: [], roofPos: [], roofUv: [], trim, fascia: 0x8d959f };
    // 壓到跑道或滑行道的棚廠不蓋，免得飛機穿牆
    const lanes = [];
    for (const t of ap.data.taxiways) for (let i = 1; i < t.pts.length; i++) {
      const a = P(t.pts[i - 1]), b = P(t.pts[i]), n = Math.ceil(Nav.dist(a, b) / 6);
      for (let k = 0; k <= n; k++) lanes.push({ e: a.e + (b.e - a.e) * k / n, n: a.n + (b.n - a.n) * k / n });
    }
    const blocks = poly => {
      if (lanes.some(p => inPoly(p, poly))) return true;
      const es = poly.map(p => p.e), ns = poly.map(p => p.n);
      for (let e = Math.min(...es); e <= Math.max(...es); e += 6) for (let n = Math.min(...ns); n <= Math.max(...ns); n += 6) if (inPoly({ e, n }, poly) && Nav.onAnyRunway(ap.icao, { e, n }, 15)) return true;
      return false;
    };
    for (const h of ap.data.hangars || []) {
      const poly = open(h.map(P)); if (poly.length < 3 || areaOf(poly) < 150 || blocks(poly)) continue;
      building(o, poly, Math.min(16, 5 + Math.sqrt(areaOf(poly)) * 0.12), 'arch', hsink);
    }
    if (hsink.wallPos.length) {
      scene.add(uvMesh(o, hsink.wallPos, hsink.wallUv, new THREE.MeshLambertMaterial({ map: doorTex, side: THREE.DoubleSide })));
      doorTex.wrapS = doorTex.wrapT = THREE.RepeatWrapping;
      scene.add(uvMesh(o, hsink.roofPos, hsink.roofUv, new THREE.MeshLambertMaterial({ map: roofTex, color: 0x8796a3, side: THREE.DoubleSide })));
    }

    // 塔台
    const twys = ap.data.taxiways.flatMap(t => t.pts.map(P));
    let tp = (ap.data.towers || []).length ? P(ap.data.towers[0]) : null;
    if (!tp) {
      const base = terms.length ? [...terms].sort((a, b) => b.area - a.area)[0].poly : null;
      const from = base ? base[0] : Nav.off(o, 90, 200);
      outer: for (let r = 60; r < 600; r += 40) for (let h = 0; h < 360; h += 30) {
        const p = Nav.off(from, h, r);
        if (!polys.some(q => inPoly(p, q)) && !Nav.onAnyRunway(ap.icao, p, 120) && !twys.some(q => Nav.dist(p, q) < 70)) { tp = p; break outer; }
      }
    }
    tp = tp || Nav.off(o, 140, 400);
    const tall = /^(RCBS|RCQC|RCFN|ROIG)$/.test(ap.icao) ? 26 : /^(RCTP|VHHH|RKSI|RJTT|RJAA|RJBB)$/.test(ap.icao) ? 62 : 42;
    deco.cyl({ ...tp, h: 0 }, 5.4, 3.6, tall, 0xdfe0dd, 8);
    deco.cyl({ ...tp, h: tall }, 4.5, 7.5, 2.2, 0xc3c7cb, 8);
    deco.cyl({ ...tp, h: tall + 2.2 }, 6.4, 8.2, 4.6, 0x2c4a63, 8);
    deco.cyl({ ...tp, h: tall + 6.8 }, 9, 7.4, 1.1, 0xe4e6e8, 8);
    deco.cyl({ ...tp, h: tall + 7.9 }, 0.22, 0.12, 7, 0x8d939c, 6);
    deco.box({ ...tp, h: tall + 11 }, 0, 3.4, 0.5, 0.3, 0xc8362c);

    // 地圖上缺建物的空橋：根部補一間小登機廳
    const huts = [];
    for (const b of bridges) {
      const root = b.fixed[0];
      if ((polys.length && nearestEdge(root, polys).d < 14) || polys.some(p => inPoly(root, p)) || huts.some(h => Nav.dist(h, root) < 14)) continue;
      huts.push(root);
      const h = Nav.brg(root, b.fixed[1]);
      deco.box({ ...root, h: 0 }, h, 9, 6.6, 7, 0xd5d9dd); deco.box({ ...root, h: 3.9 }, h, 9.1, 1.5, 7.1, 0x44606f); deco.box({ ...root, h: 6.6 }, h, 9.6, 0.4, 7.6, 0x9aa4b0);
    }

    // 停機位
    markings(paint, ap);
    const pools = [], lamps = [];
    const stands = Nav.stands(ap.icao);
    stands.forEach((st, i) => {
      // 停機位牌
      const head = Nav.off(st, st.hdg, 26);
      if (!polys.some(p => inPoly(head, p)) && !twys.some(q => Nav.dist(head, q) < 20)) {
        deco.cyl({ ...head, h: 0 }, 0.18, 0.18, 4.2, 0x7c838d, 6);
        deco.box({ ...head, h: 4.2 }, st.hdg, 2.2, 1.3, 0.35, 0x14181f);
      }
      // 高燈桿
      if (i % 3) return;
      const mast = Nav.off(Nav.off(st, st.hdg, 24), st.hdg + 90, 27);
      if (polys.some(p => inPoly(mast, p)) || twys.some(q => Nav.dist(mast, q) < 26) || Nav.onAnyRunway(ap.icao, mast, 60)) return;
      deco.cyl({ ...mast, h: 0 }, 0.45, 0.22, 24, 0x9aa0a8, 6);
      deco.box({ ...mast, h: 23.6 }, st.hdg, 3.6, 0.7, 0.6, 0x3b4048);
      for (const k of [-1.3, 0, 1.3]) { const q = Nav.off(mast, st.hdg + 90, k); lamps.push(q.e - o.e, 23.5, -(q.n - o.n)); }
      pools.push(Nav.off(st, st.hdg, -8));
    });
    scene.add(trim.mesh()); scene.add(deco.mesh()); scene.add(paint.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
    // 高燈桿打在停機坪上的光圈
    const pp = [], pu = [];
    for (const c of pools) {
      const x = c.e - o.e, z = -(c.n - o.n), R = 46;
      for (const [u, v] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) { pp.push(x + (u * 2 - 1) * R, 0.33, z + (v * 2 - 1) * R); pu.push(u, v); }
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2));
    if (!glowTex) glowTex = canvasTex(64, 64, x => { const gr = x.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(255,222,160,.9)'); gr.addColorStop(0.5, 'rgba(255,214,150,.45)'); gr.addColorStop(1, 'rgba(255,210,140,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); });
    const glow = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    glow.position.copy(v3(o.e, 0, o.n)); glow.visible = false; glow.renderOrder = 2; scene.add(glow);
    const flood = new THREE.Points(lg, new THREE.PointsMaterial({ size: 4.5, sizeAttenuation: false, color: 0xfff1c8, toneMapped: false }));
    flood.position.copy(v3(o.e, 0, o.n)); flood.visible = false; scene.add(flood);

    // 停著的飛機
    const parked = parking(ap, terms);
    for (const p of parked) {
      p.mesh = parkedPlane(p.type, p.color);
      p.mesh.position.copy(v3(p.origin.e, 0, p.origin.n)); p.mesh.rotation.y = -rad(p.hdg); p.mesh.visible = false; scene.add(p.mesh);
    }
    // 不動的空橋併成一個網格；玩家用到的機位另外畫，才能動
    let still = null, stillKey = null;
    const live = new Map();
    function rebuild(dynamic) {
      const key = [...dynamic].sort().join();
      if (key === stillKey) return;
      stillKey = key;
      if (still) { scene.remove(still); still.geometry.dispose(); }
      const S = Solid(o);
      for (const br of bridges) {
        if (br.stand && dynamic.has(br.stand)) continue;
        const p = br.stand && parked.find(x => x.st.ref === br.stand && !x.gone);
        const list = bridges.filter(b => b.stand === br.stand);
        const targets = p && doorTargets(p.origin, p.hdg, p.type, list.length);
        const t = targets && targets[inOrder(list, targets).indexOf(br)];
        drawBridge(S, br, t || restTarget(br));
      }
      // 停著的班機旁邊的地勤
      for (const p of parked) if (!p.gone) g.Ground.parkedService(S, p, bridges.some(b => b.stand === p.st.ref));
      still = S.mesh(); scene.add(still);
    }
    // 玩家機位的空橋：targets 是要接的艙門位置（沒有就收回）
    function dock(ref, targets, instant, dt) {
      const list = inOrder(bridges.filter(b => b.stand === ref), targets);
      list.forEach((br, i) => {
        let L = live.get(br);
        if (!L) live.set(br, L = { ext: 0, to: null, mesh: null, drawn: -1 });
        const t = targets && targets[i];
        if (t) L.to = t;
        const goal = t ? 1 : 0;
        L.ext = instant ? goal : L.ext + Math.max(-dt / 3, Math.min(dt / 8, goal - L.ext));
        if (L.mesh && Math.abs(L.ext - L.drawn) < 0.004 && L.key === L.to) return;
        if (L.mesh) { scene.remove(L.mesh); L.mesh.geometry.dispose(); }
        const a = restTarget(br), b = L.to || a, k = L.ext;
        const S = Solid(o); drawBridge(S, br, { e: a.e + (b.e - a.e) * k, n: a.n + (b.n - a.n) * k, h: a.h + (b.h - a.h) * k, face: k > 0.5 ? b.face : undefined });
        L.mesh = S.mesh(); scene.add(L.mesh); L.drawn = L.ext; L.key = L.to;
      });
      return list.length;
    }

    // 在機位前方的服務道路上來回跑的車
    const movers = [], head = p => Nav.off(p.st, p.st.hdg, 31);
    for (let i = 0; i < parked.length && movers.length < 5; i++) for (let j = i + 1; j < parked.length; j++) {
      const a = head(parked[i]), b = head(parked[j]), d = Nav.dist(a, b);
      if (d < 50 || d > 240 || [0.1, 0.3, 0.5, 0.7, 0.9].some(k => polys.some(p => inPoly({ e: a.e + (b.e - a.e) * k, n: a.n + (b.n - a.n) * k }, p)))) continue;
      const S = Solid({ e: 0, n: 0 }); g.Ground.BUILD[['carts', 'fuel', 'bus', 'gpu', 'belt'][movers.length]](S, { e: 0, n: 0, hdg: 0 });
      const mesh = S.mesh(); mesh.visible = false; scene.add(mesh);
      movers.push({ mesh, a, b, d, k: rnd() * 2 });
      break;
    }

    rebuild(new Set());
    let clock = null;
    return {
      tower: v3(tp.e, tall + 6, tp.n), bridges, parked,
      reset() { for (const L of live.values()) if (L.mesh) { scene.remove(L.mesh); L.mesh.geometry.dispose(); } live.clear(); },
      // reserved：玩家的機位（那裡不能停別人，空橋要能動）
      update(s, env, reserved, t) {
        const taken = stands.filter(st => reserved.includes(st.ref));
        for (const p of parked) p.gone = taken.some(st => Nav.dist(st, p.st) < geom(p.type).span / 2 + 24);
        rebuild(new Set(reserved));
        const dt = clock === null ? 0 : Math.min(0.1, t - clock); clock = t;
        for (const m of movers) {
          m.k = (m.k + dt * 5 / m.d) % 2;
          const back = m.k > 1, k = back ? 2 - m.k : m.k, e = m.a.e + (m.b.e - m.a.e) * k, n = m.a.n + (m.b.n - m.a.n) * k;
          m.mesh.position.copy(v3(e, 0, n)); m.mesh.rotation.y = -rad(Nav.brg(m.a, m.b) + (back ? 180 : 0));
          m.mesh.visible = Math.abs(e - s.e) < 900 && Math.abs(n - s.n) < 900;
        }
        for (const br of bridges) { const L = live.get(br); if (L && L.mesh && !reserved.includes(br.stand)) { scene.remove(L.mesh); L.mesh.geometry.dispose(); live.delete(br); } }
        const seen = [];
        for (const p of parked) {
          const d = Nav.dist(s, p.st);
          if (!p.gone && d < 1900) seen.push({ p, d }); else p.mesh.visible = false;
        }
        seen.sort((a, b) => a.d - b.d).forEach((x, i) => x.p.mesh.visible = i < 12);
        wallMat.emissiveIntensity = env.night ? 2.4 : env.dim ? 0.55 : 0;
        flood.visible = !!env.dim;
        glow.visible = !!env.dim; glow.material.opacity = env.night ? 0.34 : 0.12;
      },
      dock
    };
  }

  g.Airfield = { build, geom, doorTargets, Solid, canvasTex };
})(window);
