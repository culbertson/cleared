// 飛機外型：依公開的三面圖尺寸建模（A321neo、737-800、A330-900neo、A350-900、787-9、777-300ER、ATR 72、高單翼教練機）。
// 後來加的機型以窄體或廣體外形為底、照各自尺寸縮放，細節不如原本兩台。塗裝是原創的虛構航空公司。
// 模型座標：機首朝 -z、右翼 +x、y 從地面起算（公尺）
(function (g) {
  const rad = d => d * Math.PI / 180;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const phong = (color, o) => new THREE.MeshPhongMaterial({ color, specular: 0x333a44, shininess: 45, ...o });
  const flat = (color, o) => new THREE.MeshLambertMaterial({ color, ...o });
  const OWN = 0x0f766e;
  const hex = c => '#' + c.toString(16).padStart(6, '0');

  const mesh = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  const group = (parent, x = 0, y = 0, z = 0, data) => { const gp = new THREE.Group(); gp.position.set(x, y, z); if (data) gp.userData = data; parent.add(gp); return gp; };

  function geometry(pos, idx, uv) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  }

  // ---- 機身：沿 z 的橫斷面放樣。st = [到機首距離, 半寬, 半高, 中心高] ----
  function loft(st, noseZ, len, seg = 36) {
    const pos = [], uv = [], idx = [];
    st.forEach(([d, rx, ry, y]) => {
      for (let j = 0; j <= seg; j++) {
        const t = j / seg * Math.PI * 2;
        pos.push(Math.sin(t) * rx, y - Math.cos(t) * ry, noseZ + d);
        uv.push(d / len, j / seg);
      }
    });
    for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    return geometry(pos, idx, uv);
  }

  // ---- 翼型曲面 ----
  // 斷面：{s 展向參數, p 前緣點, c 弦長, t 厚度比, n 厚度方向}
  const sec = (s, x, y, z, c, t, n = [0, 1, 0]) => ({ s, p: V(x, y, z), c, t, n: V(...n) });
  const mirror = (secs, k) => secs.map(q => ({ ...q, p: V(q.p.x * k, q.p.y, q.p.z), n: V(q.n.x * k, q.n.y, q.n.z) }));
  function at(secs, s) {
    let i = 1; while (i < secs.length - 1 && secs[i].s < s) i++;
    const a = secs[i - 1], b = secs[i], f = (s - a.s) / (b.s - a.s || 1);
    return { s, p: a.p.clone().lerp(b.p, f), c: a.c + (b.c - a.c) * f, t: a.t + (b.t - a.t) * f, n: a.n.clone().lerp(b.n, f).normalize() };
  }
  const slice = (secs, a, b) => [at(secs, a), ...secs.filter(q => q.s > a && q.s < b), at(secs, b)];
  const half = (x, t) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1015 * x * x * x * x);
  const surfacePoint = (q, x, up) => q.p.clone().add(V(0, 0, x * q.c)).addScaledVector(q.n, up * half(x, q.t) * q.c);
  function foil(secs, lo = 0, hi = 1, origin, uvBox) {
    const pos = [], uv = [], idx = [], N = 10;
    const xs = Array.from({ length: N + 1 }, (_, i) => lo + (hi - lo) * (lo === 0 ? Math.pow(i / N, 1.6) : i / N));
    const push = p => {
      if (uvBox) uv.push((p.z - uvBox[0]) / (uvBox[1] - uvBox[0]), (p.y - uvBox[2]) / (uvBox[3] - uvBox[2]));
      if (origin) p.sub(origin);
      pos.push(p.x, p.y, p.z);
    };
    const strip = (rowA, rowB) => {
      const base = pos.length / 3;
      for (let i = 0; i <= N; i++) { push(rowA(i)); push(rowB(i)); }
      for (let i = 0; i < N; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    };
    for (let k = 0; k < secs.length - 1; k++) for (const up of [1, -0.8])
      strip(i => surfacePoint(secs[k], xs[i], up), i => surfacePoint(secs[k + 1], xs[i], up));
    // 端面與切口
    for (const q of [secs[0], secs[secs.length - 1]]) strip(i => surfacePoint(q, xs[i], 1), i => surfacePoint(q, xs[i], -0.8));
    for (const x of [lo, hi]) if (x > 0 && x < 1) for (let k = 0; k < secs.length - 1; k++) {
      const base = pos.length / 3;
      for (const q of [secs[k], secs[k + 1]]) { push(surfacePoint(q, x, 1)); push(surfacePoint(q, x, -0.8)); }
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    return geometry(pos, idx, uvBox && uv);
  }
  // 可動面：以前緣線為轉軸
  function surface(parent, secs, a, b, lo, hi, mat, data) {
    const cut = slice(secs, a, b), h0 = surfacePoint(cut[0], lo, 0), h1 = surfacePoint(cut[cut.length - 1], lo, 0);
    const axis = h1.clone().sub(h0).normalize();
    if (axis.x < -0.2) axis.negate();
    if (Math.abs(axis.y) > 0.8 && axis.y < 0) axis.negate();
    const gp = group(parent, h0.x, h0.y, h0.z, { ...data, axis: axis.toArray(), base: h0.toArray() });
    mesh(gp, foil(cut, lo, hi, h0), mat);
    return gp;
  }
  function spoiler(parent, secs, a, b, mat) {
    const q0 = at(secs, a), q1 = at(secs, b), lift = V(0, 0.035, 0);
    const p = [surfacePoint(q0, 0.6, 1), surfacePoint(q1, 0.6, 1), surfacePoint(q1, 0.72, 1), surfacePoint(q0, 0.72, 1)].map(v => v.add(lift));
    const h0 = p[0].clone(), axis = p[1].clone().sub(p[0]).normalize();
    if (axis.x < 0) axis.negate();
    const pos = []; for (const v of p) pos.push(v.x - h0.x, v.y - h0.y, v.z - h0.z);
    const gp = group(parent, h0.x, h0.y, h0.z, { part: 'spoiler', axis: axis.toArray(), base: h0.toArray() });
    mesh(gp, geometry(pos, [0, 1, 2, 0, 2, 3]), mat);
  }

  // ---- 貼圖 ----
  function canvasTex(w, h, fn) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
    return t;
  }
  // 機身塗裝。畫布 x = 機首到機尾，y 繞機身一圈；角度 a 從機腹 0° 到機背 180°，左右兩側各畫一次
  const OWNED = new Set([0x0f766e, 0x1f5fbf, 0x123f7a, 0xb03052, 0xd2691e, 0x4b2e83, 0x2b313a]);
  function paint(spec, accent, W, H) {
    return canvasTex(W, H, x => {
      const L = spec.len, R = spec.R, X = d => d / L * W, Y = (a, left) => left ? a / 360 * H : (1 - a / 360) * H;
      const poly = (pts, fill, stroke, lw = 2) => {
        for (const left of [false, true]) {
          x.beginPath(); pts.forEach(([d, a], i) => i ? x.lineTo(X(d), Y(a, left)) : x.moveTo(X(d), Y(a, left))); x.closePath();
          if (fill) { x.fillStyle = fill; x.fill(); }
          if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.stroke(); }
        }
      };
      // 文字：兩側都要能從外面正著讀
      const text = (str, d, a, size, color, font = 'bold') => {
        for (const left of [false, true]) {
          x.save(); x.translate(X(d), Y(a, left)); x.scale(W / L * (left ? 1 : -1), H / (2 * Math.PI * R) * (left ? -1 : 1));
          x.scale(size / 100, size / 100); x.fillStyle = color; x.font = `${font} 100px Arial, "Noto Sans TC", sans-serif`;
          x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(str, 0, 0); x.restore();
        }
      };
      x.fillStyle = '#f4f6f8'; x.fillRect(0, 0, W, H);
      poly([[0, 0], [L, 0], [L, 52], [0, 52]], '#c9d0d8');
      // 機身上的公司名稱只給自己公司的飛機
      spec.paint({ poly, text: OWNED.has(accent) ? text : () => {}, L, R, accent: hex(accent), deg: m => m / R * 180 / Math.PI });
    });
  }
  const finTex = accent => canvasTex(512, 512, x => {
    x.fillStyle = hex(accent); x.fillRect(0, 0, 512, 512);
    // 藍鵲長尾意象
    const swoosh = (color, w, dy) => { x.strokeStyle = color; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(60, 500 + dy); x.bezierCurveTo(150, 250 + dy, 300, 300 + dy, 470, 70 + dy); x.stroke(); };
    swoosh('#ffffff', 46, 0); swoosh('#6fd0ff', 20, 66); swoosh('#ffffff', 9, 112);
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(300, 190, 30, 0, 7); x.fill();
    x.fillStyle = '#e8502a'; x.beginPath(); x.moveTo(322, 170); x.lineTo(368, 158); x.lineTo(328, 196); x.fill();
  });
  const fanTex = blades => canvasTex(256, 256, x => {
    x.translate(128, 128); x.fillStyle = '#15181d'; x.beginPath(); x.arc(0, 0, 127, 0, 7); x.fill();
    for (let i = 0; i < blades; i++) {
      x.save(); x.rotate(i / blades * Math.PI * 2);
      const gr = x.createLinearGradient(0, -20, 0, 26); gr.addColorStop(0, '#9aa3ae'); gr.addColorStop(1, '#2b3038');
      x.fillStyle = gr; x.beginPath(); x.moveTo(30, -4); x.quadraticCurveTo(80, -30, 126, -16); x.lineTo(126, 8); x.quadraticCurveTo(80, 6, 30, 8); x.fill(); x.restore();
    }
  });
  const spinnerTex = () => canvasTex(128, 128, x => {
    x.fillStyle = '#23272e'; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = '#eef1f4'; x.lineWidth = 12; x.beginPath(); x.moveTo(0, 110); x.lineTo(128, 20); x.stroke();
  });
  let glowTex = null;
  function lamp(parent, color, x, y, z, size, part) {
    glowTex = glowTex || canvasTex(64, 64, c => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, toneMapped: false }));
    s.position.set(x, y, z); s.scale.set(size, size, 1); if (part) s.userData = { part };
    parent.add(s);
    return s;
  }

  // ---- 輪子與起落架 ----
  const cyl = (r1, r2, h, seg = 12) => new THREE.CylinderGeometry(r1, r2, h, seg);
  function wheel(parent, r, w, x, y, z) {
    const tyre = cyl(r, r, w, 22); tyre.rotateZ(Math.PI / 2); mesh(parent, tyre, flat(0x17191d), x, y, z);
    const hub = cyl(r * 0.52, r * 0.52, w * 1.06, 14); hub.rotateZ(Math.PI / 2); mesh(parent, hub, phong(0xaab2bc), x, y, z);
  }
  function rod(parent, a, b, r, mat) {
    const d = b.clone().sub(a), m = mesh(parent, cyl(r, r, d.length(), 10), mat);
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    return m;
  }
  // 主起落架往機身內收；鼻輪往前收
  function mainGear(parent, o) {
    const metal = phong(0xc4cbd3), dark = flat(0x4a515b);
    for (const k of [-1, 1]) {
      const gp = group(parent, k * o.x, o.top, o.z, { part: 'mainGear', k });
      const low = o.r - o.top;
      rod(gp, V(0, 0, 0), V(0, low, 0), o.strut, metal);
      rod(gp, V(0, low * 0.45, 0), V(-k * o.x * 0.35, -0.1, 0), o.strut * 0.45, dark);
      rod(gp, V(0, low * 0.8, 0), V(0, low * 0.35, -o.r * 1.4), o.strut * 0.4, dark);
      if (o.axles.length > 1) rod(gp, V(0, low, o.axles[0]), V(0, low, o.axles[o.axles.length - 1]), o.strut * 0.85, metal);
      for (const dz of o.axles) {
        rod(gp, V(-o.gap, low, dz), V(o.gap, low, dz), o.strut * 0.5, metal);
        for (const dx of [-o.gap, o.gap]) wheel(gp, o.r, o.w, dx, low, dz);
      }
      mesh(gp, new THREE.BoxGeometry(0.07, (o.top - o.r) * 0.6, o.r * 2), phong(0xe8ebef), k * (o.gap + o.w * 0.75), low * 0.34, 0);
    }
  }
  function noseGear(parent, o) {
    const metal = phong(0xc4cbd3);
    const gp = group(parent, 0, o.top, o.z, { part: 'noseGear' });
    const low = o.r - o.top;
    rod(gp, V(0, 0, 0), V(0, low * 0.55, 0), o.strut * 1.25, metal);
    rod(gp, V(0, low * 0.3, 0), V(0, 0, o.r * 2.2), o.strut * 0.45, flat(0x4a515b));
    const st = group(gp, 0, low, 0, { part: 'steer' });
    rod(st, V(0, -low * 0.5, 0), V(0, 0, 0), o.strut, metal);
    rod(st, V(-o.gap, 0, 0), V(o.gap, 0, 0), o.strut * 0.5, metal);
    for (const dx of [-o.gap, o.gap]) wheel(st, o.r, o.w, dx, 0, 0);
    for (const k of [-1, 1]) mesh(gp, new THREE.BoxGeometry(0.05, -low * 0.42, o.r * 2.4), phong(0xe8ebef), k * (o.gap + o.w * 0.9), low * 0.21, o.r * 0.4);
    lamp(gp, 0xfff6e0, 0, low * 0.45, -o.strut * 2.5, 0.9, 'taxi');
  }

  // ---- 渦扇引擎 ----
  function turbofan(parent, o) {
    const gp = group(parent, o.x, o.y, o.z), R = o.r, L = o.len;
    const lathe = (pts, mat, p = gp) => { const geo = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r * R, z * L)), 34); geo.rotateX(Math.PI / 2); return mesh(p, geo, mat); };
    const body = phong(o.color, { side: THREE.DoubleSide }), metal = phong(0xd7dde4, { specular: 0xffffff, shininess: 90, side: THREE.DoubleSide }), dark = flat(0x20242b, { side: THREE.DoubleSide }), core = phong(0x70665c, { side: THREE.DoubleSide });
    lathe([[0.8, 0.07], [0.82, 0.015], [0.88, 0], [0.945, 0.025], [0.975, 0.075]], metal);
    lathe([[0.975, 0.075], [1, 0.2], [1, 0.42], [0.975, 0.58]], body);
    const sleeve = group(gp, 0, 0, 0, { part: 'sleeve', travel: L * 0.12 });
    lathe([[0.975, 0.58], [0.91, 0.78], [0.79, 0.95]], body, sleeve);
    lathe([[0.79, 0.95], [0.73, 0.9], [0.7, 0.66]], dark, sleeve);
    lathe([[0.93, 0.58], [0.82, 0.66], [0.66, 0.7]], dark);   // 反推打開時看到的內側
    lathe([[0.8, 0.07], [0.79, 0.2], [0.8, 0.34]], dark);
    lathe([[0.57, 0.66], [0.54, 0.98], [0.4, 1.17]], core);
    lathe([[0.27, 1.02], [0.2, 1.17], [0.03, 1.36]], flat(0x3a3f47));
    const fan = group(gp, 0, 0, L * 0.19, { part: 'fan', k: o.k });
    const disc = new THREE.CircleGeometry(R * 0.8, 40); disc.rotateY(Math.PI);
    mesh(fan, disc, new THREE.MeshLambertMaterial({ map: fanTex(o.blades), side: THREE.DoubleSide }));
    const cone = new THREE.ConeGeometry(R * 0.27, R * 0.5, 24); cone.rotateX(-Math.PI / 2);
    mesh(fan, cone, phong(0xffffff, { map: spinnerTex() }), 0, 0, -R * 0.25);
    return gp;
  }

  function beacons(parent, o) {
    lamp(parent, 0xff2a1a, -o.tipX, o.tipY, o.tipZ, 1.3, 'nav'); lamp(parent, 0x21e05a, o.tipX, o.tipY, o.tipZ, 1.3, 'nav');
    lamp(parent, 0xffffff, -o.tipX, o.tipY, o.tipZ + 0.45, 2.6, 'strobe'); lamp(parent, 0xffffff, o.tipX, o.tipY, o.tipZ + 0.45, 2.6, 'strobe');
    lamp(parent, 0xffffff, 0, o.tailY, o.tailZ, 1.6, 'strobe');
    lamp(parent, 0xff2a1a, 0, o.top, o.mid, 2.2, 'beacon'); lamp(parent, 0xff2a1a, 0, o.belly, o.mid, 2.2, 'beacon');
  }

  // ---- 客機規格（公尺） ----
  // 窗與艙門：沿機身的位置 d（距機首）
  function cabin(p, o) {
    const { poly, deg, text, L } = p;
    const win = deg(o.winH) / 2, a = o.winA;
    for (let d = o.from; d < o.to; d += o.pitch) {
      if (o.doors.some(x => Math.abs(d - x) < 0.95)) continue;
      poly([[d, a - win * 0.7], [d + 0.05, a - win], [d + o.winW - 0.05, a - win], [d + o.winW, a - win * 0.7], [d + o.winW, a + win * 0.7], [d + o.winW - 0.05, a + win], [d + 0.05, a + win], [d, a + win * 0.7]], '#27303d', '#8d98a6', 1.5);
    }
    for (const d of o.doors) {
      poly([[d - 0.48, a - deg(1.0)], [d + 0.48, a - deg(1.0)], [d + 0.48, a + deg(0.85)], [d - 0.48, a + deg(0.85)]], null, '#7b8794', 3);
      poly([[d - 0.1, a - win * 0.8], [d + 0.1, a - win * 0.8], [d + 0.1, a + win * 0.8], [d - 0.1, a + win * 0.8]], '#27303d');
    }
    for (const d of o.exits || []) poly([[d - 0.28, a - deg(0.62)], [d + 0.28, a - deg(0.62)], [d + 0.28, a + deg(0.48)], [d - 0.28, a + deg(0.48)]], null, '#7b8794', 2.5);
    // 機尾色帶
    poly([[L * 0.7, 0], [L * 0.79, 55], [L * 0.87, 128], [L * 0.93, 180], [L, 180], [L, 0]], p.accent);
    poly([[L * 0.665, 0], [L * 0.755, 55], [L * 0.835, 128], [L * 0.895, 180], [L * 0.915, 180], [L * 0.855, 128], [L * 0.775, 55], [L * 0.685, 0]], '#4fb8e8');
    text('BRAVO AIR', o.titleAt, a + deg(o.titleH * 0.95), o.titleH, p.accent, 'italic bold');
    text('放行航空', o.titleAt + o.titleH * 5.4, a + deg(o.titleH * 0.95), o.titleH * 0.62, '#44515f');
    text('B-00801', L * 0.76, a - deg(0.1), o.titleH * 0.5, '#2a333d');
  }
  // 駕駛艙風擋：[距機首, 距機背的角度]
  const cockpit = (p, panes) => {
    for (const pane of panes) p.poly(pane.map(([d, f]) => [d, 180 - f]), '#161d29', '#98a3b0', 4);
  };

  const SPECS = {
    A21N: {
      len: 44.51, noseZ: -20, R: 2.02, y: 3.95, doors: [5.9, 14.6, 30.6, 36.9],
      body: [[0, .02, .02, -.58], [.12, .3, .28, -.57], [.45, .66, .62, -.52], [1, 1.02, .98, -.42], [1.8, 1.36, 1.34, -.3], [2.8, 1.64, 1.66, -.18], [4, 1.84, 1.9, -.08], [5.2, 1.95, 2.03, -.02], [6.4, 1.975, 2.07, 0], [14, 1.975, 2.07, 0], [22, 1.975, 2.07, 0], [31, 1.975, 2.07, 0], [34, 1.86, 1.91, .14], [37, 1.57, 1.57, .43], [40, 1.12, 1.13, .78], [42.5, .66, .68, 1.06], [44, .33, .36, 1.2], [44.51, .2, .22, 1.23]],
      paint: (p, f = d => d) => {
        cabin(p, { from: f(7.1), to: f(36), pitch: 0.533, winW: 0.24, winH: 0.34, winA: 103, doors: [5.9, 14.6, 30.6, 36.9].map(f), exits: [21.3, 22.4].map(f), titleAt: f(10.6), titleH: 1.15 });
        cockpit(p, [
          [[1.62, 2], [2.04, 33], [2.98, 26], [2.62, 2]],
          [[2.1, 37], [2.75, 56], [3.5, 46], [3.02, 29]],
          [[2.85, 58], [3.5, 66], [4.0, 55], [3.57, 49]]]);
      },
      wing: { y: -1.28, dihedral: 5.1, root: [1.5, 16.7, 6.4, .14], kink: [6.4, 19.25, 3.95, .115], tip: [17, 24.55, 1.55, .105], flapLimit: 12.7, ail: [12.9, 16.3], slat: [[2.3, 4.7], [6.8, 16.4]], spoil: [[2.6, 4.6], [6.6, 8], [8.05, 9.5], [9.55, 11], [11.05, 12.5]], sharklet: true },
      stab: { y: .55, dihedral: 6, root: [.6, 37.6, 4.1, .1], tip: [6.22, 41.3, 1.3, .09] },
      fin: { root: [1.5, 33.6, 6.6, .1], tip: [7.85, 39.7, 1.95, .09] },
      eng: { x: 5.75, y: 1.78, d: 15.3, len: 4.2, r: 1.23, blades: 18 },
      main: { x: 3.8, z: 2, top: 2.75, r: .59, w: .42, gap: .46, strut: .17, axles: [0] },
      nose: { z: -14.9, top: 2.25, r: .39, w: .23, gap: .27, strut: .09 }
    },
    B77W: {
      len: 73.86, noseZ: -35.1, R: 3.1, y: 5.95, doors: [8.2, 19.6, 35.2, 49.4, 61.4],
      body: [[0, .03, .03, -.95], [.2, .5, .46, -.93], [.7, 1.02, .95, -.85], [1.6, 1.58, 1.5, -.7], [2.8, 2.1, 2.05, -.52], [4.4, 2.6, 2.6, -.3], [6.4, 2.93, 2.95, -.12], [9, 3.1, 3.1, 0], [20, 3.1, 3.1, 0], [36, 3.1, 3.1, 0], [52, 3.1, 3.1, 0], [57, 2.9, 2.92, .18], [62, 2.35, 2.45, .65], [66.5, 1.6, 1.85, 1.2], [70, .9, 1.35, 1.6], [72.5, .38, .95, 1.85], [73.86, .08, .5, 1.95]],
      paint: p => {
        cabin(p, { from: 10, to: 60.5, pitch: 0.56, winW: 0.28, winH: 0.4, winA: 100, doors: [8.2, 19.6, 35.2, 49.4, 61.4], titleAt: 14.2, titleH: 1.8 });
        cockpit(p, [
          [[2.05, 2], [2.55, 30], [3.75, 23], [3.3, 2]],
          [[2.66, 33], [3.5, 49], [4.45, 40], [3.82, 26]],
          [[3.66, 51], [4.5, 59], [5.1, 48], [4.55, 43]]]);
      },
      wing: { y: -1.95, dihedral: 6, root: [2.6, 26.2, 14.2, .135], kink: [10, 31.3, 9.4, .11], tip: [28.3, 43.6, 3.3, .095], rake: [32.4, 49.4, .9, .08], flapLimit: 21.6, ail: [22, 27.8], slat: [[3.6, 8.4], [11, 28]], spoil: [[4, 6.6], [6.65, 9.3], [12, 14.4], [14.45, 16.9], [16.95, 19.4], [19.45, 21.6]] },
      stab: { y: .9, dihedral: 7, root: [1, 60.4, 7.4, .1], tip: [10.67, 68.4, 2.2, .09] },
      fin: { root: [2.2, 55.6, 11.6, .1], tip: [12.55, 66.7, 3.4, .09] },
      eng: { x: 9.6, y: 2.72, d: 25.4, len: 6.6, r: 1.95, blades: 22 },
      main: { x: 5.5, z: 2, top: 4.3, r: .67, w: .52, gap: .72, strut: .3, axles: [-1.47, 0, 1.47] },
      nose: { z: -29.2, top: 3.4, r: .54, w: .4, gap: .42, strut: .15 }
    }
  };

  // ---- 其他機型：照尺寸把底型縮放。half 是底型的半翼展，o.half 是新機型的 ----
  function derive(baseKey, o) {
    const B = SPECS[baseKey], kl = o.len / B.len, kr = o.R / B.R, halfB = baseKey === 'A21N' ? 17.9 : 32.4, half = o.span / 2;
    const tipX = half - (o.tip === 'rake' ? 4.2 : 0.9), kx = tipX / B.wing.tip[0];
    const wp = ([x, d, c, t], i) => [i ? x * kx : x * kr, d * kl, c * (i ? Math.min(kx, kl) : kl), t];
    const span = list => list.map(([a, b]) => [a * kx, b * kx]);
    const wing = {
      y: B.wing.y * kr, dihedral: o.dihedral || B.wing.dihedral, root: wp(B.wing.root, 0), kink: wp(B.wing.kink, 1), tip: wp(B.wing.tip, 1),
      flapLimit: B.wing.flapLimit * kx, ail: B.wing.ail.map(x => x * kx), slat: span(B.wing.slat), spoil: span(B.wing.spoil), sharklet: o.tip !== 'rake', tipUp: o.tipUp
    };
    if (o.tip === 'rake') wing.rake = [half, wing.tip[1] + 5.4 * kl, 0.9, 0.08];
    const tail = (a, kh, ky) => a.map((v, i) => i === 0 ? v * ky : i === 3 ? v : v * kh);
    const kh = o.height / (baseKey === 'A21N' ? 11.8 : 18.5);
    return {
      len: o.len, noseZ: B.noseZ * kl, R: o.R, y: o.y, winA: o.winA, doors: o.doors.map(f => f * o.len),
      // tall：機身比寬還高（A380 雙層）；hump：前段上層（747）
      body: B.body.map(([d, rx, ry, dy]) => {
        const x = d * kl, tall = o.tall || 1; let h = 0;
        if (o.hump) { const [a, b, c, e, up] = o.hump; h = x < a || x > e ? 0 : x < b ? (x - a) / (b - a) * up : x > c ? (e - x) / (e - c) * up : up; }
        return [x, rx * kr, ry * kr * tall + h / 2, dy * kr + h / 2];
      }),
      paint: (p, f = d => d) => {
        if (o.upper) cabin(p, { from: f(o.upper[0] * o.len), to: f(o.upper[1] * o.len), pitch: 0.55, winW: o.winW, winH: o.winH, winA: 137, doors: [], titleAt: -99, titleH: 0.01 });
        cabin(p, { from: f(o.cabin[0] * o.len), to: f(o.cabin[1] * o.len), pitch: 0.55, winW: o.winW, winH: o.winH, winA: o.winA || 101, doors: o.doors.map(v => f(v * o.len)), exits: o.exits && o.exits.map(v => f(v * o.len)), titleAt: f(o.len * 0.2), titleH: o.R * (o.upper && !o.hump ? 0.42 : 0.57) });
        const q = list => list.map(([d, a]) => [d * kr, a]), base = baseKey === 'A21N'
          ? [[[1.62, 2], [2.04, 33], [2.98, 26], [2.62, 2]], [[2.1, 37], [2.75, 56], [3.5, 46], [3.02, 29]], [[2.85, 58], [3.5, 66], [4.0, 55], [3.57, 49]]]
          : [[[2.05, 2], [2.55, 30], [3.75, 23], [3.3, 2]], [[2.66, 33], [3.5, 49], [4.45, 40], [3.82, 26]], [[3.66, 51], [4.5, 59], [5.1, 48], [4.55, 43]]];
        cockpit(p, base.map(q));
      },
      wing,
      stab: { y: B.stab.y * kr, dihedral: B.stab.dihedral, root: tail(B.stab.root, kl, kr), tip: tail(B.stab.tip, kl, kx) },
      fin: { root: tail(B.fin.root, kl, kr), tip: tail(B.fin.tip, kl, kh) },
      eng: o.eng, eng2: o.eng2, main: { ...B.main, ...o.main }, main2: o.main2 && { ...B.main, ...o.main2 }, nose: { ...B.nose, z: (B.nose.z - B.noseZ) * kl + B.noseZ * kl, ...o.nose }
    };
  }
  SPECS.B738 = derive('A21N', { len: 39.5, R: 1.88, y: 3.25, span: 35.8, height: 12.5, winW: 0.24, winH: 0.34, cabin: [0.16, 0.8], doors: [0.135, 0.82], exits: [0.47, 0.5],
    eng: { x: 4.85, y: 1.28, d: 13.1, len: 3.5, r: 1.02, blades: 24 }, main: { x: 2.86, top: 2.2, r: 0.56, w: 0.4, strut: 0.16 }, nose: { top: 1.8, r: 0.34 } });
  SPECS.A339 = derive('B77W', { len: 63.7, R: 2.82, y: 5.5, span: 64, height: 16.8, winW: 0.26, winH: 0.36, cabin: [0.14, 0.82], doors: [0.11, 0.3, 0.55, 0.84], tipUp: 2.4,
    eng: { x: 9.4, y: 2.35, d: 20.4, len: 5.7, r: 1.72, blades: 20 }, main: { x: 5.34, top: 3.9, r: 0.66, w: 0.5, strut: 0.26, axles: [-0.99, 0.99] }, nose: { top: 3.0, r: 0.5 } });
  SPECS.A359 = derive('B77W', { len: 66.8, R: 2.98, y: 5.75, span: 64.8, height: 17.1, winW: 0.3, winH: 0.4, cabin: [0.14, 0.82], doors: [0.11, 0.31, 0.56, 0.84], tipUp: 3.3,
    eng: { x: 10.5, y: 2.5, d: 22, len: 6, r: 1.82, blades: 22 }, main: { x: 5.3, top: 4.1, r: 0.7, w: 0.52, strut: 0.28, axles: [-1.02, 1.02] }, nose: { top: 3.2, r: 0.52 } });
  SPECS.B789 = derive('B77W', { len: 62.8, R: 2.89, y: 5.6, span: 60.1, height: 17, winW: 0.34, winH: 0.5, cabin: [0.14, 0.82], doors: [0.11, 0.3, 0.56, 0.84], tip: 'rake', dihedral: 7,
    eng: { x: 9.7, y: 2.4, d: 20.6, len: 5.8, r: 1.74, blades: 18 }, main: { x: 4.9, top: 4.0, r: 0.68, w: 0.52, strut: 0.27, axles: [-0.76, 0.76] }, nose: { top: 3.1, r: 0.52 } });
  // 同系列：跟真機一樣在機翼前後各加（或減）一段機身，機翼、引擎、尾翼跟著移
  const stretch = (base, len) => {
    const B = SPECS[base], add = len - B.len, front = add * 0.55, aft = add * 0.45;
    const le = B.wing.root[1], te = le + B.wing.root[2], p0 = B.len * 0.17, q1 = B.len * 0.8, k = v => Math.max(0, Math.min(1, v));
    const f = d => d + front * k((d - p0) / (le - p0)) + aft * k((d - te) / (q1 - te));
    const at = (a, by) => a && a.map((v, i) => i === 1 ? v + by : v);
    const w = B.wing;
    return {
      ...B, len, noseZ: B.noseZ - front, doors: B.doors.map(f), body: B.body.map(([d, ...r]) => [f(d), ...r]),
      paint: p => B.paint(p, f),
      wing: { ...w, root: at(w.root, front), kink: at(w.kink, front), tip: at(w.tip, front), rake: at(w.rake, front) },
      stab: { ...B.stab, root: at(B.stab.root, add), tip: at(B.stab.tip, add) },
      fin: { root: at(B.fin.root, add), tip: at(B.fin.tip, add) },
      eng: { ...B.eng, d: B.eng.d + front }, eng2: B.eng2 && { ...B.eng2, d: B.eng2.d + front },
      nose: { ...B.nose, z: B.nose.z - front }
    };
  };
  SPECS.A20N = stretch('A21N', 37.6);
  SPECS.B38M = stretch('B738', 39.5);
  SPECS.A333 = stretch('A339', 63.7);
  SPECS.A35K = stretch('A359', 73.8);
  SPECS.B78X = stretch('B789', 68.3);

  SPECS.A388 = derive('B77W', { len: 72.7, R: 3.57, tall: 1.18, y: 7.4, span: 79.8, height: 24.1, winW: 0.3, winH: 0.4, winA: 92, cabin: [0.13, 0.83], upper: [0.15, 0.78], doors: [0.12, 0.3, 0.5, 0.67, 0.83], tipUp: 2.3,
    eng: { x: 14.9, y: 3.2, d: 26.4, len: 6, r: 1.85, blades: 24 }, eng2: { x: 25.7, y: 4.3, d: 33.4, len: 6, r: 1.85, blades: 24 }, main: { x: 6.2, top: 5.2, r: 0.7, w: 0.53, strut: 0.3, axles: [-1.35, 0, 1.35] }, main2: { x: 2.7, z: 4.6, top: 4.6, r: 0.7, w: 0.53, strut: 0.3, axles: [-1.35, 0, 1.35] }, nose: { top: 4.2, r: 0.6 } });
  SPECS.B748 = derive('B77W', { len: 76.3, R: 3.25, y: 6.3, span: 68.4, height: 19.4, winW: 0.28, winH: 0.4, cabin: [0.13, 0.82], upper: [0.13, 0.33], hump: [2.5, 9, 25, 40, 3], doors: [0.1, 0.25, 0.46, 0.64, 0.8], tip: 'rake', dihedral: 7,
    eng: { x: 11.8, y: 2.75, d: 26.6, len: 5.6, r: 1.66, blades: 18 }, eng2: { x: 21.2, y: 3.7, d: 34.2, len: 5.6, r: 1.66, blades: 18 }, main: { x: 5.5, top: 4.5, r: 0.66, w: 0.5, strut: 0.28, axles: [-0.75, 0.75] }, main2: { x: 1.9, z: 4.4, top: 4, r: 0.66, w: 0.5, strut: 0.28, axles: [-0.75, 0.75] }, nose: { top: 3.6, r: 0.55 } });

  function buildAirliner(key, accent) {
    const S = SPECS[key], gp = new THREE.Group(), Z = d => S.noseZ + d;
    const white = phong(0xf2f4f7), grey = phong(0xb4bcc6), ctl = phong(0xa3acb8), lip = phong(0xd7dde4, { shininess: 90, specular: 0xffffff });
    for (const m of [grey, ctl, lip]) m.side = THREE.DoubleSide;
    mesh(gp, loft(S.body.map(([d, rx, ry, dy]) => [d, rx, ry, S.y + dy]), S.noseZ, S.len), phong(0xffffff, { map: paint(S, accent, 2048, 1024) }));
    // 翼身整流罩
    const W = S.wing, fair = mesh(gp, new THREE.SphereGeometry(1, 28, 16), phong(0xd3d9e0), 0, S.y - S.R * 0.66, Z(W.root[1] + W.root[2] * 0.52));
    fair.scale.set(S.R * 1.12, S.R * 0.55, W.root[2] * 0.85);
    // 主翼
    const slope = Math.tan(rad(W.dihedral));
    const station = ([x, d, c, t]) => sec(x, x, S.y + W.y + (x - W.root[0]) * slope, Z(d), c, t);
    const right = [W.root, W.kink, W.tip, ...(W.rake ? [W.rake] : [])].map(station), end = right[right.length - 1].s;
    for (const k of [1, -1]) {
      const secs = mirror(right, k), [s0, s1] = W.slat[0], [s2, s3] = W.slat[1];
      const body = (a, b, lo, hi) => mesh(gp, foil(slice(secs, a, b), lo, hi), grey);
      const inB = W.root[0] + 0.7, ailEnd = W.ail[1];
      body(W.root[0], inB, 0, 1);
      body(inB, s0, 0, .72); body(s0, s1, .11, .72); body(s1, s2, 0, .72); body(s2, W.ail[0], .11, .72); body(W.ail[0], s3, .11, .76);
      if (s3 < ailEnd) body(s3, ailEnd, 0, .76);
      body(Math.max(ailEnd, s3), end, 0, 1);
      for (const [a, b] of W.slat) surface(gp, secs, a, b, 0, .11, lip, { part: 'slat' });
      surface(gp, secs, inB, W.kink[0], .72, 1, ctl, { part: 'flap', k });
      surface(gp, secs, W.kink[0] + .05, W.flapLimit, .72, 1, ctl, { part: 'flap', k });
      surface(gp, secs, W.ail[0], W.ail[1], .76, 1, ctl, { part: 'aileron', k });
      if (W.flapLimit < W.ail[0]) mesh(gp, foil(slice(secs, W.flapLimit, W.ail[0]), .72, 1), grey);
      for (const [a, b] of W.spoil) spoiler(gp, secs, a, b, ctl);
      // 襟翼軌道整流罩
      const wide = S.R > 2.5;
      for (const x of [0.25, 0.49, 0.7].map(f => W.tip[0] * f)) {
        const q = at(secs, x), f = mesh(gp, new THREE.SphereGeometry(1, 12, 8), grey, q.p.x, q.p.y - q.c * 0.07, q.p.z + q.c * 0.76);
        f.scale.set(wide ? .34 : .22, wide ? .42 : .28, q.c * 0.27);
      }
      if (W.sharklet) {
        const tip = secs[secs.length - 1], p = tip.p;
        const up = W.tipUp || 2.4, fin = [sec(0, p.x, p.y, p.z, tip.c, .09, [0, 1, 0]), sec(1, p.x + k * .55, p.y + up * .15, p.z + .55, tip.c * .74, .08, [-k * .6, .8, 0]), sec(2, p.x + k * .9, p.y + up, p.z + up * .85, .5, .07, [-k, .1, 0])];
        mesh(gp, foil(fin), phong(accent, { side: THREE.DoubleSide }));
      }
      // 引擎與吊架
      for (const E of [S.eng, S.eng2].filter(Boolean)) {
        const wq = at(secs, E.x);
        turbofan(gp, { x: k * E.x, y: E.y, z: Z(E.d), len: E.len, r: E.r, blades: E.blades, color: 0xf2f4f7, k });
        const top = E.y + E.r * 0.9, pyl = [sec(0, k * E.x, top, Z(E.d + E.len * 0.22), E.len * 0.95, .07, [1, 0, 0]), sec(1, k * E.x, wq.p.y - 0.1, wq.p.z + 0.25, E.len * 0.72, .06, [1, 0, 0])];
        mesh(gp, foil(pyl), grey);
      }
      lamp(gp, 0xfff6e0, k * (S.R + 0.7), S.y + W.y, Z(W.root[1] + 0.7), 1.8, 'land');
    }
    // 水平尾翼與升降舵
    const T = S.stab, tSlope = Math.tan(rad(T.dihedral));
    const tsecs = [T.root, T.tip].map(([x, d, c, t]) => sec(x, x, S.y + T.y + (x - T.root[0]) * tSlope, Z(d), c, t));
    for (const k of [1, -1]) {
      const secs = mirror(tsecs, k), a = T.root[0] + 0.55, b = T.tip[0] - 0.25;
      mesh(gp, foil(slice(secs, T.root[0], a)), grey); mesh(gp, foil(slice(secs, b, T.tip[0])), grey);
      mesh(gp, foil(slice(secs, a, b), 0, .7), grey);
      surface(gp, secs, a, b, .7, 1, ctl, { part: 'elevator' });
    }
    // 垂直尾翼與方向舵
    const F = S.fin, fsecs = [F.root, F.tip].map(([h, d, c, t]) => sec(h, 0, S.y + h, Z(d), c, t, [1, 0, 0]));
    const box = [Z(F.root[1]), Z(F.tip[1] + F.tip[2]), S.y + F.root[0], S.y + F.tip[0]];
    const tail = phong(0xffffff, { map: finTex(accent), side: THREE.DoubleSide });
    const ha = F.root[0] + 0.45, hb = F.tip[0] - 0.35;
    mesh(gp, foil(slice(fsecs, F.root[0], ha), 0, 1, null, box), tail); mesh(gp, foil(slice(fsecs, hb, F.tip[0]), 0, 1, null, box), tail);
    mesh(gp, foil(slice(fsecs, ha, hb), 0, .7, null, box), tail);
    const cut = slice(fsecs, ha, hb), h0 = surfacePoint(cut[0], .7, 0), h1 = surfacePoint(cut[cut.length - 1], .7, 0);
    const rudder = group(gp, h0.x, h0.y, h0.z, { part: 'rudder', axis: h1.clone().sub(h0).normalize().toArray(), base: h0.toArray() });
    mesh(rudder, foil(cut, .7, 1, h0, box), tail);
    mainGear(gp, S.main); if (S.main2) mainGear(gp, S.main2); noseGear(gp, S.nose);
    // APU 排氣口
    const apu = cyl(.16, .2, .3, 14); apu.rotateX(Math.PI / 2); mesh(gp, apu, flat(0x3a3f47), 0, S.y + S.body[S.body.length - 1][3], Z(S.len));
    const tip = right[right.length - 1];
    // 尾翼燈與客艙窗燈（夜間）
    const fy = S.y + (S.fin.root[0] + S.fin.tip[0]) / 2, fz = Z((S.fin.root[1] + S.fin.root[2] * 0.5 + S.fin.tip[1] + S.fin.tip[2] * 0.5) / 2);
    for (const k of [-1, 1]) { lamp(gp, 0xfff2d0, k * 0.7, fy, fz, 2.6, 'logo'); for (let d = S.len * 0.18; d < S.len * 0.78; d += 3.2) lamp(gp, 0xffdf9a, k * (S.R + 0.05), S.y + S.R * 0.18, Z(d), 0.75, 'cabin'); }
    beacons(gp, { tipX: end, tipY: tip.p.y, tipZ: tip.p.z + tip.c * 0.4, tailY: S.y + 1.3, tailZ: Z(S.len) + 0.3, top: S.y + S.R + 0.15, belly: S.y - S.R - 0.1, mid: Z(S.len * 0.44) });
    return gp;
  }

  // ---- ATR 72（其他班機） ----
  function buildAtr(accent) {
    const S = {
      len: 27.17, R: 1.37,
      paint: p => {
        cabin(p, { from: 5.2, to: 20, pitch: 0.55, winW: 0.28, winH: 0.34, winA: 102, doors: [3.9, 21], titleAt: 7.8, titleH: 0.8 });
        cockpit(p, [[[1.3, 2], [1.6, 34], [2.35, 28], [2.1, 2]], [[1.68, 38], [2.3, 58], [2.95, 46], [2.4, 30]]]);
      }
    };
    const gp = new THREE.Group(), noseZ = -11.8, y = 2.6, Z = d => noseZ + d;
    const grey = phong(0xb4bcc6, { side: THREE.DoubleSide }), tail = phong(0xffffff, { map: finTex(accent), side: THREE.DoubleSide });
    const body = [[0, .02, .02, -.35], [.4, .5, .5, -.3], [1.2, .9, .92, -.18], [2.4, 1.22, 1.25, -.06], [4, 1.37, 1.4, 0], [17, 1.37, 1.4, 0], [20.5, 1.15, 1.2, .2], [23.5, .75, .82, .5], [26, .35, .42, .75], [27.17, .12, .15, .85]];
    mesh(gp, loft(body.map(([d, rx, ry, dy]) => [d, rx, ry, y + dy]), noseZ, S.len), phong(0xffffff, { map: paint(S, accent, 1024, 512) }));
    for (const k of [1, -1]) {
      const wing = mirror([sec(0, 0, y + 1.45, Z(10.6), 2.65, .16), sec(4.2, 4.2, y + 1.52, Z(10.6), 2.6, .15), sec(13.5, 13.5, y + 1.95, Z(11.15), 1.55, .13)], k);
      mesh(gp, foil(slice(wing, 0, 1.4)), grey); mesh(gp, foil(slice(wing, 1.4, 13.2), 0, .72), grey); mesh(gp, foil(slice(wing, 13.2, 13.5)), grey);
      surface(gp, wing, 1.45, 8.2, .72, 1, phong(0xa3acb8, { side: THREE.DoubleSide }), { part: 'flap', k });
      surface(gp, wing, 8.25, 13.2, .72, 1, phong(0xa3acb8, { side: THREE.DoubleSide }), { part: 'aileron', k });
      spoiler(gp, wing, 3.4, 6.2, phong(0xa3acb8, { side: THREE.DoubleSide }));
      const nac = [[0, .06, .06, 0], [.4, .48, .48, 0], [1.6, .6, .68, -.08], [3.6, .55, .62, -.05], [5.4, .25, .28, .1]];
      const n = group(gp, k * 4.1, y + 1.0, Z(8.4));
      mesh(n, loft(nac.map(([d, rx, ry, dy]) => [d, rx, ry, dy]), 0, 5.4, 18), phong(0xf2f4f7));
      propeller(n, 1.96, 6, 0, 0, -0.1, k);
      mesh(gp, new THREE.SphereGeometry(1, 14, 10), phong(0xf2f4f7), k * 1.35, y - 0.95, Z(12.2)).scale.set(.55, .55, 2.6);
      const st = mirror([sec(0, 0, y + 5.1, Z(24.6), 1.75, .1), sec(3.65, 3.65, y + 5.1, Z(25.3), 1.0, .09)], k);
      mesh(gp, foil(st, 0, .68), grey);
      surface(gp, st, .15, 3.55, .68, 1, phong(0xa3acb8, { side: THREE.DoubleSide }), { part: 'elevator' });
    }
    const fin = [sec(.9, 0, y + .9, Z(20.6), 4.6, .1, [1, 0, 0]), sec(5.1, 0, y + 5.1, Z(24.4), 2.1, .09, [1, 0, 0])];
    const fbox = [Z(20.6), Z(26.5), y + .9, y + 5.1];
    mesh(gp, foil(fin, 0, .7, null, fbox), tail);
    const h0 = surfacePoint(fin[0], .7, 0), h1 = surfacePoint(fin[1], .7, 0);
    const rudder = group(gp, h0.x, h0.y, h0.z, { part: 'rudder', axis: h1.clone().sub(h0).normalize().toArray(), base: h0.toArray() });
    mesh(rudder, foil(fin, .7, 1, h0, fbox), tail);
    mainGear(gp, { x: 2.05, z: 1.4, top: 1.55, r: .43, w: .25, gap: .25, strut: .12, axles: [0] });
    noseGear(gp, { z: -9.4, top: 1.5, r: .25, w: .16, gap: .18, strut: .07 });
    beacons(gp, { tipX: 13.5, tipY: y + 1.95, tipZ: Z(11.9), tailY: y + 0.9, tailZ: Z(27.3), top: y + 5.3, belly: y - 1.5, mid: Z(14) });
    return gp;
  }

  // 螺旋槳：低速看得到槳葉，高速變成半透明圓盤
  function propeller(parent, r, n, x, y, z, k = 1) {
    const gp = group(parent, x, y, z, { part: 'prop', k });
    for (let i = 0; i < n; i++) {
      const arm = group(gp); arm.rotation.z = i / n * Math.PI * 2;
      const blade = mesh(arm, new THREE.BoxGeometry(r * 0.11, r, r * 0.025), flat(0x22262d), 0, r / 2, 0); blade.rotation.y = 0.35;
      mesh(arm, new THREE.BoxGeometry(r * 0.112, r * 0.09, r * 0.027), flat(0xf2c94c), 0, r * 0.95, 0).rotation.y = 0.35;
    }
    const cone = new THREE.ConeGeometry(r * 0.17, r * 0.34, 20); cone.rotateX(-Math.PI / 2); mesh(gp, cone, phong(0xd7dde4), 0, 0, -r * 0.14);
    const disc = mesh(parent, new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color: 0x9aa3ae, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }), x, y, z - 0.02);
    disc.userData = { part: 'disc', k };
  }

  // ---- 高單翼教練機 ----
  function buildTrainer(accent) {
    const S = {
      len: 7.6, R: 0.68,
      paint: p => {
        const { poly, text } = p;
        poly([[2.0, 112], [2.55, 148], [3.35, 148], [3.35, 108], [2.1, 106]], '#202a38', '#8d98a6', 3);
        poly([[3.5, 108], [3.5, 147], [4.35, 140], [4.5, 110]], '#202a38', '#8d98a6', 3);
        poly([[2.05, 160], [2.6, 180], [2.0, 180]], '#202a38');
        poly([[0, 62], [3.2, 78], [7.6, 100], [7.6, 82], [3.2, 56], [0, 36]], p.accent);
        poly([[0, 30], [3.2, 49], [7.6, 76], [7.6, 68], [3.2, 38], [0, 20]], '#4fb8e8');
        text('B-00901', 5.2, 108, 0.3, '#1d2733');
      }
    };
    const gp = new THREE.Group(), noseZ = -2.15, Z = d => noseZ + d;
    const white = phong(0xf2f4f7, { side: THREE.DoubleSide }), ctl = phong(0xdfe4ea, { side: THREE.DoubleSide }), tip = phong(accent, { side: THREE.DoubleSide });
    const body = [[0, .2, .2, 1.34], [.12, .44, .4, 1.33], [.9, .55, .56, 1.34], [1.65, .58, .66, 1.38], [2.25, .6, .84, 1.52], [3.5, .58, .82, 1.52], [4.5, .4, .55, 1.46], [6, .2, .3, 1.52], [7.6, .05, .12, 1.62]];
    mesh(gp, loft(body, noseZ, S.len, 30), phong(0xffffff, { map: paint(S, accent, 1024, 512) }));
    const right = [sec(0, 0, 2.3, Z(1.95), 1.63, .12), sec(2.6, 2.6, 2.37, Z(1.95), 1.63, .12), sec(5.5, 5.5, 2.45, Z(2.1), 1.12, .11)];
    for (const k of [1, -1]) {
      const secs = mirror(right, k);
      mesh(gp, foil(slice(secs, 0, .65)), white); mesh(gp, foil(slice(secs, .65, 5.15), 0, .72), white); mesh(gp, foil(slice(secs, 5.15, 5.5)), tip);
      surface(gp, secs, .65, 2.75, .72, 1, ctl, { part: 'flap', k });
      surface(gp, secs, 2.8, 5.15, .72, 1, ctl, { part: 'aileron', k });
      rod(gp, V(k * .55, .92, Z(2.55)), V(k * 2.55, 2.3, Z(2.5)), .045, white);
      const tail = mirror([sec(0, 0, 1.62, Z(6.35), 1.15, .09), sec(1.72, 1.72, 1.62, Z(6.6), .8, .08)], k);
      mesh(gp, foil(tail, 0, .6), white);
      surface(gp, tail, .12, 1.72, .6, 1, ctl, { part: 'elevator' });
      // 固定起落架
      rod(gp, V(k * .4, 1.0, 0.2), V(k * 1.22, .3, 0.3), .055, white);
      wheel(gp, .22, .17, k * 1.25, .22, 0.3);
      mesh(gp, new THREE.SphereGeometry(1, 14, 10), phong(accent), k * 1.25, .33, 0.33).scale.set(.13, .19, .42);
      lamp(gp, k > 0 ? 0x21e05a : 0xff2a1a, k * 5.52, 2.45, Z(2.4), 0.45, 'nav');
      lamp(gp, 0xffffff, k * 5.52, 2.45, Z(2.75), 0.9, 'strobe');
    }
    const fin = [sec(1.55, 0, 1.55, Z(5.75), 1.6, .09, [1, 0, 0]), sec(2.95, 0, 2.95, Z(6.9), .7, .08, [1, 0, 0])];
    mesh(gp, foil(fin, 0, .62), tip);
    const h0 = surfacePoint(fin[0], .62, 0), h1 = surfacePoint(fin[1], .62, 0);
    const rudder = group(gp, h0.x, h0.y, h0.z, { part: 'rudder', axis: h1.clone().sub(h0).normalize().toArray(), base: h0.toArray() });
    mesh(rudder, foil(fin, .62, 1, h0), white);
    rod(gp, V(0, 1.05, -1.3), V(0, .24, -1.35), .045, phong(0xc4cbd3));
    const st = group(gp, 0, .19, -1.35, { part: 'steer' });
    wheel(st, .19, .13, 0, 0, 0);
    const pipe = cyl(.045, .045, .35, 8); mesh(gp, pipe, flat(0x3a3f47), .22, .78, Z(.8));
    propeller(gp, .95, 2, 0, 1.34, noseZ - 0.05, 1);
    lamp(gp, 0xff2a1a, 0, 3.05, Z(7.35), 0.6, 'beacon');
    return gp;
  }

  const protos = new Map();
  function make(key, accent, own) {
    const id = key + accent + (own ? '*' : '');
    if (own) OWNED.add(accent);
    if (!protos.has(id)) protos.set(id, key === 'trainer' ? buildTrainer(accent) : key === 'ATR' || key === 'AT76' ? buildAtr(accent) : buildAirliner(key, accent));
    return protos.get(id).clone(true);
  }

  // ---- 動作 ----
  const runtime = new WeakMap(), q = new THREE.Quaternion(), axis = V(1, 0, 0);
  const approach = (v, to, step) => v < to ? Math.min(to, v + step) : Math.max(to, v - step);
  // st: { flap 角度, spoiler 角度, aileron, elevator, rudder, gear, reverse, rpm1, rpm2, ground, t, beacon, strobe, land, fixedGear }
  function animate(model, st, dt) {
    let r = runtime.get(model);
    if (!r) {
      r = { parts: [], gear: st.gear ? 1 : 0, flap: st.flap || 0, spoil: st.spoiler || 0, rev: 0, a: 0, e: 0, d: 0, spin: [0, 0] };
      model.traverse(o => { if (o.userData.part) r.parts.push(o); });
      runtime.set(model, r);
    }
    r.gear = approach(r.gear, st.gear ? 1 : 0, dt / 6);
    r.flap = approach(r.flap, st.flap || 0, dt * 5);
    r.spoil = approach(r.spoil, st.spoiler || 0, dt * 60);
    r.rev = approach(r.rev, st.reverse ? 1 : 0, dt / 1.5);
    r.a = approach(r.a, st.aileron || 0, dt * 4); r.e = approach(r.e, st.elevator || 0, dt * 4); r.d = approach(r.d, st.rudder || 0, dt * 4);
    r.spin[0] += dt * (st.rpm1 || 0); r.spin[1] += dt * (st.rpm2 || 0);
    const turn = (o, deg) => { axis.fromArray(o.userData.axis); o.quaternion.setFromAxisAngle(axis, rad(deg)); };
    for (const o of r.parts) {
      const u = o.userData, spin = r.spin[u.k === -1 ? 0 : 1];
      switch (u.part) {
        case 'flap': { const f = r.flap / 35; turn(o, r.flap); o.position.set(u.base[0], u.base[1] - 0.35 * f, u.base[2] + 0.9 * f); break; }
        case 'slat': { const f = Math.min(1, r.flap / 10); turn(o, -18 * f); break; }
        case 'spoiler': turn(o, -r.spoil); break;
        case 'aileron': turn(o, -u.k * r.a * 20); break;
        case 'elevator': turn(o, -r.e * 20); break;
        case 'rudder': turn(o, r.d * 25); break;
        case 'mainGear': o.rotation.z = -u.k * rad(84) * (1 - r.gear); o.visible = r.gear > 0.04; break;
        case 'noseGear': o.rotation.x = rad(96) * (1 - r.gear); o.visible = r.gear > 0.04; break;
        case 'steer': o.rotation.y = st.ground ? -r.d * rad(45) : 0; break;
        case 'sleeve': o.position.z = u.travel * r.rev; break;
        case 'fan': o.rotation.z = spin; break;
        case 'prop': o.rotation.z = spin; o.visible = (u.k === -1 ? st.rpm1 : st.rpm2) < 25; break;
        case 'disc': o.visible = (u.k === -1 ? st.rpm1 : st.rpm2) >= 25; break;
        case 'beacon': o.visible = !!st.beacon && st.t % 1.1 < 0.15; break;
        case 'strobe': o.visible = !!st.strobe && st.t % 1.3 < 0.08; break;
        case 'land': o.visible = !!st.land && r.gear > 0.9; break;
        case 'taxi': o.visible = !!(st.taxi !== undefined ? st.taxi : st.land) && r.gear > 0.9; break;
        case 'nav': o.visible = st.nav !== false; break;
        case 'logo': o.visible = !!st.logo; break;
        case 'cabin': o.visible = !!st.cabin; break;
      }
    }
  }

  // ---- 地面影子 ----
  const SHADOW = {
    A21N: { len: 44.5, noseZ: -20, span: 36, R: 2, wing: [[0, 16.7], [17.9, 26], [17.9, 26.6], [6.4, 23.2], [0, 23]], tail: [[0, 37], [6.2, 41.3], [6.2, 42.6], [0, 41.5]] },
    B77W: { len: 73.9, noseZ: -35.1, span: 65, R: 3.1, wing: [[0, 24], [32.4, 49.4], [32.4, 50.3], [10, 40.7], [0, 40.4]], tail: [[0, 59], [10.7, 68.4], [10.7, 70.6], [0, 68]] },
    ATR: { len: 27.2, noseZ: -11.8, span: 27, R: 1.4, wing: [[0, 10.6], [13.5, 11.2], [13.5, 12.7], [0, 13.2]], tail: [[0, 24.5], [3.6, 25.3], [3.6, 26.3], [0, 26.3]] },
    trainer: { len: 7.6, noseZ: -2.15, span: 11, R: 0.6, wing: [[0, 1.95], [5.5, 2.1], [5.5, 3.2], [0, 3.6]], tail: [[0, 6.35], [1.7, 6.6], [1.7, 7.4], [0, 7.5]] }
  };
  for (const [key, P] of Object.entries(SPECS)) if (!SHADOW[key]) {
    const w = P.wing, t = P.stab, end = w.rake || w.tip;
    SHADOW[key] = { len: P.len, noseZ: P.noseZ, span: end[0] * 2 + 1, R: P.R,
      wing: [[0, w.root[1]], [end[0], end[1]], [end[0], end[1] + end[2]], [w.kink[0], w.kink[1] + w.kink[2]], [0, w.root[1] + w.root[2]]],
      tail: [[0, t.root[1]], [t.tip[0], t.tip[1]], [t.tip[0], t.tip[1] + t.tip[2]], [0, t.root[1] + t.root[2]]] };
  }
  function shadow(key) {
    const S = SHADOW[key === 'AT76' ? 'ATR' : key], W = S.span * 1.04, H = S.len * 1.04;
    const tex = canvasTex(256, 256, x => {
      x.scale(256 / W, 256 / H); x.translate(W / 2, (H - S.len) / 2); x.fillStyle = '#000';
      for (const k of [1, -1]) for (const poly of [S.wing, S.tail]) { x.beginPath(); poly.forEach(([px, d], i) => i ? x.lineTo(k * px, d) : x.moveTo(k * px, d)); x.closePath(); x.fill(); }
      x.beginPath(); x.ellipse(0, S.len / 2, S.R * 1.1, S.len / 2, 0, 0, 7); x.fill();
    });
    const geo = new THREE.PlaneGeometry(W, H); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, S.noseZ + S.len / 2);
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.32, depthWrite: false }));
  }

  g.Models = { make, animate, shadow, SPECS };
})(window);
