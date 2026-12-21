// 3D 場景（Three.js r128）。three: x=東, y=高, z=-北
(function (g) {
  const Nav = g.Nav, A = g.Airport, Models = g.Models;
  // 各機型的襟翼實際角度
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const v3 = (e, h, n) => new THREE.Vector3(e, h, -n);
  const lambert = (color, o) => new THREE.MeshLambertMaterial({ color, ...o });
  const basic = (color, o) => new THREE.MeshBasicMaterial({ color, ...o });
  const P = a => ({ e: a[0], n: a[1] });

  // 把很多四邊形併成一個網格（座標相對於 o）
  function Batch(o, color, y, mat) {
    const v = [];
    const quad = (a, b, c, d) => { for (const p of [a, b, c, a, c, d]) v.push(p.e - o.e, y, -(p.n - o.n)); };
    const ribbon = (pts, w, ext = w * 0.35) => {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], l = Math.hypot(b.e - a.e, b.n - a.n); if (l < 0.1) continue;
        const ue = (b.e - a.e) / l, un = (b.n - a.n) / l, re = un * w / 2, rn = -ue * w / 2;
        const a1 = { e: a.e - ue * ext, n: a.n - un * ext }, b1 = { e: b.e + ue * ext, n: b.n + un * ext };
        quad({ e: a1.e - re, n: a1.n - rn }, { e: a1.e + re, n: a1.n + rn }, { e: b1.e + re, n: b1.n + rn }, { e: b1.e - re, n: b1.n - rn });
      }
    };
    const mesh = () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat || lambert(color, { side: THREE.DoubleSide }));
      m.position.copy(v3(o.e, 0, o.n));
      return m;
    };
    return { quad, ribbon, mesh };
  }
  function shapeGeo(pts, o) {
    const s = new THREE.Shape();
    pts.forEach((p, i) => i ? s.lineTo(p.e - o.e, p.n - o.n) : s.moveTo(p.e - o.e, p.n - o.n));
    return s;
  }
  function canvasTex(w, h, fn) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
    return t;
  }
  const texCache = new Map();
  function flatLabel(text, p, hdg, size, color, y, bg) {
    const key = text + color + bg;
    const t = texCache.get(key) || canvasTex(128, 128, x => {
      if (bg) { x.fillStyle = bg; x.fillRect(4, 24, 120, 80); }
      x.fillStyle = color; x.font = `bold ${text.length > 2 ? 52 : 84}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 64, 68);
    });
    texCache.set(key, t);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), basic(0xffffff, { map: t, transparent: true, depthWrite: false }));
    m.position.copy(v3(p.e, y, p.n));
    m.rotation.order = 'YXZ'; m.rotation.y = -hdg * Math.PI / 180; m.rotation.x = -Math.PI / 2;
    return m;
  }
  function inPoly(p, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.n > p.n) !== (b.n > p.n) && p.e < (b.e - a.e) * (p.n - a.n) / (b.n - a.n) + a.e) c = !c;
    }
    return c;
  }
  const boxesOf = () => Nav.LAND.map(l => l.reduce((b, p) => [Math.min(b[0], p.e), Math.min(b[1], p.n), Math.max(b[2], p.e), Math.max(b[3], p.n)], [1e12, 1e12, -1e12, -1e12]));
  let boxes = boxesOf();

  // 地表顏色：[平地, 山]；北邊的冬天積雪
  const SEASONS = { spring: [0xaac090, 0xffffff], summer: [0x9fb08a, 0xffffff], autumn: [0xbfa978, 0xe8c79a], winter: [0xa9a58c, 0xd4ccbb], snow: [0xf2f5f8, 0xffffff] };
  const latOf = n => Nav.ll({ e: 0, n }).lat;
  const ground = { land: [], hills: [], trees: [] };
  function setSeason(season, n) {
    const key = season === 'winter' && latOf(n) > 37 ? 'snow' : SEASONS[season] ? season : 'summer';
    if (key === ground.key) return;
    ground.key = key;
    const [flat, hill] = SEASONS[key];
    for (const m of ground.land) m.color.setHex(flat);
    for (const m of ground.hills) { m.color.setHex(hill); m.emissive.setHex(key === 'snow' ? 0x70777f : 0); }
    for (const t of ground.trees) t();
  }
  function land(scene) {
    const tex = canvasTex(256, 256, x => {
      x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) { const v = 110 + rnd() * 70 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(rnd() * 256, rnd() * 256, 4 + rnd() * 22, 4 + rnd() * 22); }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1 / 1600, 1 / 1600);
    for (const poly of Nav.LAND) {
      const o = poly.reduce((s, p) => ({ e: s.e + p.e / poly.length, n: s.n + p.n / poly.length }), { e: 0, n: 0 });
      const geo = new THREE.ShapeGeometry(shapeGeo(poly, o)); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, lambert(0x9fb08a, { map: tex, side: THREE.DoubleSide, depthWrite: false }));
      ground.land.push(m.material); m.receiveShadow = true;
      m.renderOrder = -2; m.position.copy(v3(o.e, -1.2, o.n)); scene.add(m);
    }
  }

  // 地形：飛機周圍 12 公里一塊，一幀最多建兩塊
  const CHUNK = 12000, SEG = 32, REACH = 5;
  function terrain(scene) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), made = new Map(), c = new THREE.Color();
    ground.hills.push(mat);
    // 地形檔晚到時，已經建好的地塊重做
    if (g.Relief && g.Relief.onLoad) g.Relief.onLoad(() => { for (const m of made.values()) if (m) { scene.remove(m); m.geometry.dispose(); } made.clear(); });
    const coveredAll = (me, mn) => { const E = g.__earth; return !!E && [[0, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]].every(([a, b]) => E.covered(me + a * CHUNK * 0.45, mn + b * CHUNK * 0.45)); };
    let chk = 0;
    function build(cx, cn) {
      const geo = new THREE.PlaneGeometry(CHUNK, CHUNK, SEG, SEG); geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position, col = [], me = (cx + 0.5) * CHUNK, mn = (cn + 0.5) * CHUNK;
      let any = false;
      // 衛星貼圖已經蓋住這一塊：把彩色地形沉到下面，免得穿出來
      const sink = coveredAll(me, mn) ? 70 : 0;
      for (let i = 0; i < pos.count; i++) {
        const h = Nav.heightAt(me + pos.getX(i), mn - pos.getZ(i));
        pos.setY(i, (h > 2 ? h - 0.6 : -1.6) - sink); if (h > 2) any = true;
        c.setHex(h > 3000 ? 0x8d8c84 : h > 2000 ? 0x4a5a44 : h > 500 ? 0x2f5236 : h > 60 ? 0x3e6b3c : 0x6d7f5c);
        c.offsetHSL(0, 0, ((i * 37 % 17) / 17 - 0.5) * 0.06); col.push(c.r, c.g, c.b);
      }
      if (!any) { geo.dispose(); return null; }
      const idx = geo.index.array, keep = [];
      for (let i = 0; i < idx.length; i += 3) if (pos.getY(idx[i]) > 0 || pos.getY(idx[i + 1]) > 0 || pos.getY(idx[i + 2]) > 0) keep.push(idx[i], idx[i + 1], idx[i + 2]);
      geo.setIndex(keep);
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.position.copy(v3(me, 0, mn)); m.userData.sunk = sink > 0; scene.add(m);
      return m;
    }
    return function update(s) {
      const x0 = Math.floor(s.e / CHUNK), n0 = Math.floor(s.n / CHUNK), want = [];
      for (let a = -REACH; a <= REACH; a++) for (let b = -REACH; b <= REACH; b++) if (!made.has((x0 + a) + ',' + (n0 + b))) want.push([Math.abs(a) + Math.abs(b), x0 + a, n0 + b]);
      want.sort((p, q) => p[0] - q[0]);
      for (const [, x, n] of want.slice(0, 2)) made.set(x + ',' + n, build(x, n));
      // 貼圖晚到：已建好但還沒沉下去的地形塊，蓋滿了就重做
      chk = (chk + 1) % 5; let ci = 0;
      for (const [k, m] of made) if (m && !m.userData.sunk && (ci++ % 5) === chk) {
        const [x, n] = k.split(',').map(Number);
        if (coveredAll((x + 0.5) * CHUNK, (n + 0.5) * CHUNK)) { scene.remove(m); m.geometry.dispose(); made.delete(k); }
      }
      for (const [k, m] of made) {
        const [x, n] = k.split(',').map(Number);
        if (Math.abs(x - x0) > REACH + 1 || Math.abs(n - n0) > REACH + 1) { if (m) { scene.remove(m); m.geometry.dispose(); } made.delete(k); }
      }
    };
  }

  // 跑道、滑行道與燈光；建物和地面設施在 airfield.js
  function airport(scene, ap, papi) {
    const o = ap.center, d = ap.data, tw = ap.icao === 'RCSS' ? 18 : 23;
    const grass = Batch(o, 0x5f7a4c, -0.5), apron = Batch(o, 0x6c7077, -0.12), twy = Batch(o, 0x4b4e55, -0.04);
    const rwyB = Batch(o, 0x303236, 0.06), white = Batch(o, 0, 0.16, basic(0xe9ecef, { side: THREE.DoubleSide })), yellow = Batch(o, 0, 0.1, basic(0xe8c33a, { side: THREE.DoubleSide }));
    // 填海的機場（關西、香港等）海岸線資料裡沒有，草地要鋪寬一點
    const offshore = ap.ends.some(r => !Nav.LAND.some((l, i) => r.thr.e >= boxes[i][0] && r.thr.e <= boxes[i][2] && r.thr.n >= boxes[i][1] && r.thr.n <= boxes[i][3] && inPoly(r.thr, l)));
    // 停機位底下鋪水泥
    for (const st of Nav.stands(ap.icao)) apron.ribbon([st.join, Nav.off(st, st.hdg, 45)], 90, 20);
    for (const t of d.taxiways) { const pts = t.pts.map(P); grass.ribbon(pts, offshore ? 420 : 110, offshore ? 200 : 40); twy.ribbon(pts, tw, 6); yellow.ribbon(pts, 0.6, 0.2); }
    for (const a of d.aprons) {
      const geo = new THREE.ShapeGeometry(shapeGeo(a.map(P), o)); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, lambert(0x74787f, { side: THREE.DoubleSide })); m.position.copy(v3(o.e, -0.2, o.n)); scene.add(m);
    }
    const lights = [], colors = [], detail = [];
    const near = (obj, e, n, r) => { obj.visible = false; detail.push({ obj, e, n, r }); scene.add(obj); };
    const light = (p, c) => { lights.push(p.e - o.e, 0.7, -(p.n - o.n)); colors.push(...c); };
    const done = new Set();
    for (const r of ap.ends) {
      const at = (along, cross) => { const q = Nav.off(r.thr, r.hdg, along); return Nav.off(q, r.hdg + 90, cross); };
      // 兩端各自的標線
      for (let c = -r.width / 2 + 3; c < r.width / 2 - 2; c += 4.5) if (Math.abs(c) > 2) white.ribbon([at(8, c), at(40, c)], 2, 0);
      for (const c of [-10, 10]) white.ribbon([at(300, c), at(350, c)], 6, 0);
      scene.add(flatLabel(r.id.replace(/[LRC]/, ''), at(70, 0), r.hdg, 30, '#eee', 0.2));
      const side = r.id.replace(/\d+/, ''); if (side) scene.add(flatLabel(side, at(52, 0), r.hdg, 20, '#eee', 0.2));
      for (let c = -r.width / 2; c <= r.width / 2; c += 4) light(at(-2, c), [1, 0.15, 0.1]);
      for (let c = -r.width / 2; c <= r.width / 2; c += 4) light(at(1, c), [0.2, 1, 0.3]);
      const set = [];
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 8), basic(0xffffff, { toneMapped: false }));
        const p = at(320, -(r.width / 2 + 12 + i * 8)); m.position.copy(v3(p.e, 1.2, p.n)); scene.add(m); set.push(m);
      }
      papi.push({ set, p: at(320, 0) });
      if (done.has(r.pair)) continue; done.add(r.pair);
      grass.ribbon([r.thr, r.end], offshore ? 520 : 300, offshore ? 250 : 120);
      rwyB.ribbon([r.thr, r.end], r.width, 12);
      for (let a = 100; a < r.len - 100; a += 60) white.ribbon([at(a, 0), at(a + 30, 0)], 1, 0);
      for (const c of [-r.width / 2 + 1, r.width / 2 - 1]) { white.ribbon([at(0, c), at(r.len, c)], 0.9, 0); for (let a = 0; a <= r.len; a += 60) light(at(a, c < 0 ? c - 2 : c + 2), [1, 0.95, 0.8]); }
    }
    const grassMesh = grass.mesh(); scene.add(grassMesh);
    for (const b of [apron, twy, rwyB, white, yellow]) scene.add(b.mesh());
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const pts = new THREE.Points(lg, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true, toneMapped: false })); pts.position.copy(v3(o.e, 0, o.n)); scene.add(pts);
    // 滑行道邊燈（藍），天黑才亮
    const blue = [];
    for (const t of d.taxiways) for (let i = 1; i < t.pts.length; i++) {
      const a = P(t.pts[i - 1]), b = P(t.pts[i]), len = Nav.dist(a, b); if (len < 8) continue;
      const hd = Nav.brg(a, b);
      for (let k = 20; k < len; k += 45) for (const side of [-1, 1]) { const q = Nav.off(Nav.off(a, hd, k), hd + 90, side * (tw / 2 + 1)); if (!Nav.onAnyRunway(ap.icao, q, 3)) blue.push(q.e - o.e, 0.5, -(q.n - o.n)); }
    }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(blue, 3));
    const taxiLights = new THREE.Points(bg, new THREE.PointsMaterial({ size: 1.8, sizeAttenuation: false, color: 0x3f74ff, toneMapped: false })); taxiLights.position.copy(v3(o.e, 0, o.n)); scene.add(taxiLights);
    // 滑行道指示牌
    const placed = [];
    for (const t of d.taxiways) {
      if (!t.ref || t.pts.length < 2) continue;
      const i = t.pts.length >> 1, a = P(t.pts[i - 1]), b = P(t.pts[i]), mid = { e: (a.e + b.e) / 2, n: (a.n + b.n) / 2 };
      const p = Nav.off(mid, Nav.brg(a, b) + 90, tw / 2 + 5);
      if (placed.some(q => q.ref === t.ref && Nav.dist(q, p) < 350) || placed.some(q => Nav.dist(q, p) < 60) || Nav.onAnyRunway(ap.icao, p, 20)) continue;
      placed.push({ ...p, ref: t.ref });
      const tex = canvasTex(128, 64, x => { x.fillStyle = '#111'; x.fillRect(0, 0, 128, 64); x.strokeStyle = '#f2c94c'; x.lineWidth = 6; x.strokeRect(4, 4, 120, 56); x.fillStyle = '#f2c94c'; x.font = 'bold 40px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t.ref, 64, 34); });
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, toneMapped: false })); sp.scale.set(6, 3, 1); sp.position.copy(v3(p.e, 2.4, p.n)); near(sp, p.e, p.n, 900);
    }
    const field = g.Airfield.build(scene, ap);
    const side = g.Airside ? g.Airside.build(scene, ap, field.tower) : null;
    return { ap, field, tower: field.tower, detail, lamps: pts.material, taxiLights, grassMesh, side };
  }

  function city(scene, ap) {
    const cg = new THREE.Group(); scene.add(cg);
    const o = ap.center, busy = new Set(), key = (e, n) => Math.round(e / 160) + ',' + Math.round(n / 160);
    const mark = (p, r) => { for (let a = -r; a <= r; a += 160) for (let b = -r; b <= r; b += 160) busy.add(key(p.e + a, p.n + b)); };
    for (const t of ap.data.taxiways) for (const q of t.pts) mark(P(q), 320);
    for (const r of ap.ends) for (let a = -2200; a <= r.len + 400; a += 120) mark(Nav.off(r.thr, r.hdg, a), a < 0 ? 160 : 320);
    for (const t of [...ap.data.terminals, ...(ap.data.hangars || [])]) for (const q of t) mark(P(q), 160);
    const near = Nav.LAND.filter((l, i) => boxes[i][0] < o.e + 12000 && boxes[i][2] > o.e - 12000 && boxes[i][1] < o.n + 12000 && boxes[i][3] > o.n - 12000);
    const onLand = p => near.some(l => inPoly(p, l));
    const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    const N = ap.icao === 'RCTP' ? 1800 : 3600, mesh = new THREE.InstancedMesh(geo, lambert(0xffffff), N);
    const d = new THREE.Object3D(), col = new THREE.Color(), tones = [0xcfc8bb, 0xb9bcc0, 0xd8d2c6, 0xa89b90, 0x9fa9b4, 0xc4a995];
    const wp = [], wc = [];
    let k = 0;
    for (let tries = 0; k < N && tries < N * 5; tries++) {
      const near = rnd() < 0.7, e = o.e + (rnd() - 0.5) * (near ? 9000 : 22000), n = o.n + (rnd() - 0.5) * (near ? 9000 : 22000);
      if (busy.has(key(e, n)) || Nav.heightAt(e, n) > 12 || !onLand({ e, n })) continue;
      d.position.set(e - o.e, 0, -(n - o.n));
      const tall = rnd() < (ap.icao === 'RCSS' ? 0.06 : 0.02);
      d.scale.set(22 + rnd() * 45, tall ? 55 + rnd() * 70 : 7 + rnd() * 20, 22 + rnd() * 45);
      d.rotation.y = 0.15 + (rnd() < 0.5 ? 0 : Math.PI / 2);
      d.updateMatrix(); mesh.setMatrixAt(k, d.matrix);
      mesh.setColorAt(k, col.setHex(tones[Math.floor(rnd() * tones.length)]));
      for (let i = d.scale.y > 40 ? 6 : 2; i > 0; i--) { wp.push(d.position.x + (rnd() - 0.5) * d.scale.x * 1.1, 1.5 + rnd() * d.scale.y, d.position.z + (rnd() - 0.5) * d.scale.z * 1.1); const warm = rnd() < 0.7; wc.push(warm ? 1 : 0.75, warm ? 0.78 : 0.88, warm ? 0.45 : 1); }
      k++;
    }
    mesh.count = k; mesh.position.copy(v3(o.e, -0.9, o.n)); mesh.frustumCulled = false; cg.add(mesh);
    // 樹：成片種在建物之間的空地
    const crown = new THREE.ConeGeometry(0.5, 1, 6); crown.translate(0, 0.5, 0);
    const T = 2600, trees = new THREE.InstancedMesh(crown, lambert(0xffffff), T), tint = [];
    let n2 = 0;
    for (let tries = 0; n2 < T && tries < 500; tries++) {
      const ce = o.e + (rnd() - 0.5) * 9000, cn = o.n + (rnd() - 0.5) * 9000;
      for (let i = 0; i < 14 && n2 < T; i++) {
        const e = ce + (rnd() - 0.5) * 150, n = cn + (rnd() - 0.5) * 150;
        if (busy.has(key(e, n)) || Nav.heightAt(e, n) > 12 || !onLand({ e, n })) continue;
        const h = 6 + rnd() * 7;
        d.position.set(e - o.e, 0, -(n - o.n)); d.scale.set(h * 0.75, h, h * 0.75); d.rotation.y = rnd() * 6;
        d.updateMatrix(); trees.setMatrixAt(n2, d.matrix); tint.push(rnd()); n2++;
      }
    }
    trees.count = n2; trees.position.copy(mesh.position); trees.frustumCulled = false; cg.add(trees);
    const jp = ap.icao.startsWith('RJ') || ap.icao.startsWith('RO');
    const leaves = () => {
      const k2 = ground.key || 'summer';
      tint.forEach((v, i) => {
        const c = k2 === 'snow' ? 0xc9d4d6 : k2 === 'autumn' ? (v < 0.35 ? 0xb5561f : v < 0.6 ? 0xc99a2a : 0x4d6a3a) : k2 === 'spring' && jp && v < 0.3 ? 0xf2b6cb : k2 === 'winter' ? (v < 0.5 ? 0x6b6248 : 0x3f5a3c) : v < 0.5 ? 0x3f6b39 : 0x4f7d42;
        trees.setColorAt(i, col.setHex(c));
      });
      if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
    };
    ground.trees.push(leaves); leaves();
    const road = Batch(o, 0x55575c, -0.7);
    for (let i = 0; i < 7; i++) {
      let p = { e: o.e + (rnd() - 0.5) * 7000, n: o.n + (rnd() - 0.5) * 7000 }, h = rnd() * 360;
      const pts = [];
      for (let j = 0; j < 40; j++) {
        if (busy.has(key(p.e, p.n)) || Nav.heightAt(p.e, p.n) > 12 || !onLand(p)) break;
        pts.push(p); h += (rnd() - 0.5) * 18; p = Nav.off(p, h, 220);
      }
      if (pts.length > 2) road.ribbon(pts, i < 2 ? 22 : 10, 2);
    }
    cg.add(road.mesh());
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3));
    const windows = new THREE.Points(wg, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, toneMapped: false })); windows.position.copy(mesh.position); windows.visible = false; cg.add(windows);
    windows.userData.cg = cg;
    return windows;
  }

  function songshanSights(scene) {
    const m = A.mid, at = (e, n) => ({ e: m.e + e, n: m.n + n });
    const t = new THREE.Group();
    const add = (w, h, y, color) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), lambert(color)); b.position.y = y + h / 2; t.add(b); };
    add(80, 100, 0, 0x5f8f8a);
    for (let i = 0; i < 8; i++) add(58 + (i % 2) * 4, 38, 100 + i * 40, i % 2 ? 0x6fa39c : 0x578580);
    add(30, 50, 420, 0x6fa39c); add(5, 40, 470, 0xcccccc);
    const p101 = at(1300, -3900); t.position.copy(v3(p101.e, 0, p101.n)); scene.add(t);
    const gh = new THREE.Group(), pg = at(-2800, 1250);
    const body = new THREE.Mesh(new THREE.BoxGeometry(180, 55, 60), lambert(0xb53a2c)); body.position.y = 27;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(200, 16, 80), lambert(0xd9a32b)); roof.position.y = 63;
    gh.add(body, roof); gh.position.copy(v3(pg.e, Nav.heightAt(pg.e, pg.n), pg.n)); scene.add(gh);
    const river = Batch(m, 0x4f7f99, -0.3);
    river.ribbon(A.RIVER.map(P), 220, 60); scene.add(river.mesh());
    const ring = new THREE.Mesh(new THREE.RingGeometry(A.RESTRICTED.r - 25, A.RESTRICTED.r, 96), basic(0xd9483b, { side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(v3(A.RESTRICTED.e, 65, A.RESTRICTED.n)); scene.add(ring);
    return ring;
  }

  const NO_SHAKE = { pitch: 0, yaw: 0, roll: 0, y: 0 };
  function create(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    renderer.setPixelRatio(Math.min(g.devicePixelRatio || 1, 1.75));
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x9cc4e8, 7000, 36000);
    const hemi = new THREE.HemisphereLight(0xdfeeff, 0x55604a, 0.85); scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff2dd, 0.55); sun.position.set(0.4, 1, 0.3); scene.add(sun); scene.add(sun.target);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
    // 高出地面的東西會投影子，平面只接影子
    const size = new THREE.Box3();
    function shadows(root, all) {
      root.traverse(x => {
        if (!x.isMesh || x.isInstancedMesh) return;
        const m = x.material; if (!m || m.isMeshBasicMaterial || m.transparent) return;
        if (!x.geometry.boundingBox) x.geometry.computeBoundingBox();
        size.copy(x.geometry.boundingBox);
        x.receiveShadow = true; x.castShadow = all || size.max.y - size.min.y > 0.8;
      });
    }
    const camera = new THREE.PerspectiveCamera(58, 1, 0.6, 900000);
    const sky = g.Sky.create(renderer, scene, hemi, sun, camera);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600000, 1600000), lambert(0x3d6a8a, { depthWrite: false })); sea.rotation.x = -Math.PI / 2; sea.renderOrder = -3; scene.add(sea);
    // 跟座標有關的東西（陸地、地形、機場）放在一個群組裡，換座標中心時整組重建
    let framed, relief, ring, earth = null;
    const papi = [], fields = [];
    // 機場很多，飛近了才建模（一次一座）
    const built = new Set();
    function loadFields(pos, all) {
      for (const ap of Object.values(Nav.airports)) {
        if (built.has(ap.icao) || Math.hypot(pos.e - ap.center.e, pos.n - ap.center.n) > 90000) continue;
        built.add(ap.icao);
        const grp = new THREE.Group(); framed.add(grp);
        fields.push({ ...airport(grp, ap, papi), city: city(grp, ap), grp });
        shadows(grp);
        if (!all) return;
      }
    }
    function build() {
      framed = new THREE.Group(); scene.add(framed);
      land(framed);
      relief = terrain(framed);
      if (earth) earth.dispose();
      earth = g.Earth ? g.Earth.create(framed, ground) : null; g.__earth = earth;
      if (earth) ground.trees.push(() => earth.setSeason(ground.key));
      ring = songshanSights(framed);
    }
    build();
    // 雲
    const puff = canvasTex(128, 64, x => { for (let i = 0; i < 26; i++) { const px = 20 + rnd() * 88, py = 24 + rnd() * 20, r = 10 + rnd() * 18, gr = x.createRadialGradient(px, py, 0, px, py, r); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); } });
    const clouds = [];
    for (let i = 0; i < 140; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, opacity: 0.85, depthWrite: false }));
      const w = 700 + rnd() * 1500; s.scale.set(w, w * 0.4, 1);
      s.userData = { e: rnd() * 60000, n: rnd() * 60000, h: 1600 + rnd() * 900 };
      clouds.push(s); scene.add(s);
    }

    // 巡航時腳下的雲海
    const deckTex = canvasTex(512, 512, x => {
      for (let i = 0; i < 900; i++) {
        const px = rnd() * 512, py = rnd() * 512, r = 8 + rnd() * 30;
        for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
          if (px + dx < -40 || px + dx > 552 || py + dy < -40 || py + dy > 552) continue;
          const gr = x.createRadialGradient(px + dx, py + dy, 0, px + dx, py + dy, r); gr.addColorStop(0, 'rgba(255,255,255,.42)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          x.fillStyle = gr; x.beginPath(); x.arc(px + dx, py + dy, r, 0, 7); x.fill();
        }
      }
    });
    deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping; deckTex.repeat.set(14, 14);
    const DECK = 260000, deck = new THREE.Mesh(new THREE.PlaneGeometry(DECK, DECK), new THREE.MeshBasicMaterial({ map: deckTex, transparent: true, depthWrite: false, fog: false, opacity: 0.9 }));
    deck.rotation.x = -Math.PI / 2; deck.visible = false; scene.add(deck);
    let flyby = null, lastView = '';

    let me = null, kind = '', shade = null, W = 1, H = 1, t = 0;
    const ai = new Map();
    const crew = g.Ground.create(scene);
    let gameId = null;
    const orbit = { yaw: 0, pitch: 0.16, dist: 1 };
    let routeMesh = null, routeKey = null;

    const cabin = g.Cabin.create();
    const cockpit = g.Cockpit.create(), look = new THREE.Quaternion(), lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    // 駕駛艙眼睛位置（往前、往上，公尺）
    const TRAINER_EYE = [0.1, 1.95];
    // 換座標中心後重建
    Nav.onFrame(() => {
      scene.remove(framed);
      framed.traverse(x => { if (x.geometry) x.geometry.dispose(); });
      ground.land = []; ground.hills = []; ground.trees = []; ground.key = null;
      built.clear(); fields.length = 0; papi.length = 0; flyby = null;
      boxes = boxesOf();
      build();
      routeMesh = null; routeKey = null;
      for (const m of ai.values()) scene.remove(m);
      ai.clear();
    });
    function resize(w, h) { W = w; H = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    function orient(obj, s) {
      const f = new THREE.Vector3(s.f.x, s.f.z, -s.f.y), r = new THREE.Vector3(s.r.x, s.r.z, -s.r.y), u = new THREE.Vector3(s.u.x, s.u.z, -s.u.y);
      obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, f.negate()));
    }
    // 地上的滑行引導線
    function setRoute(route) {
      const key = route ? route.pts : null;
      if (key === routeKey) return;
      routeKey = key;
      if (routeMesh) { scene.remove(routeMesh); routeMesh.geometry.dispose(); routeMesh = null; }
      if (!route || route.pts.length < 2) return;
      const o = route.pts[0], b = Batch(o, 0, 0.24, basic(0xff4fd8, { side: THREE.DoubleSide, transparent: true, opacity: 0.75, toneMapped: false }));
      b.ribbon(route.pts, 2.2, 0.4);
      const a = route.pts[route.pts.length - 2], z = route.pts[route.pts.length - 1];
      b.ribbon([Nav.off(z, Nav.brg(a, z) + 90, 9), Nav.off(z, Nav.brg(a, z) - 90, 9)], 2, 0);
      routeMesh = b.mesh(); scene.add(routeMesh);
    }

    function render(s, o, dt) {
      t += dt;
      loadFields(s, !fields.length);
      const paintKey = s.type.id + ':' + (o.livery || 0x0f766e);
      if (kind !== paintKey) {
        if (me) { scene.remove(me); scene.remove(shade); }
        kind = paintKey;
        const key = s.type.jet ? s.type.id : 'trainer';
        me = Models.make(key, s.type.jet ? o.livery || 0x0f766e : 0x1f5fbf, true); shade = Models.shadow(key); scene.add(me, shade);
        shadows(me, true);
      }
      const jet = s.type.jet, big = jet ? Math.max(1, s.type.length / 46) : 1, L = o.lights;
      const pos = v3(s.e, s.h, s.n);
      me.position.copy(pos); orient(me, s);
      me.visible = o.view !== 'cockpit';
      setSeason(o.season, s.n);
      relief(s);
      const e = s.engine, turn = on => on ? (s.type.prop ? 8 + s.rpm * 0.4 : jet ? 4 + s.rpm * 0.3 : s.rpm * 0.55) : 0;
      Models.animate(me, {
        flap: jet ? s.type.flapDeg[Math.max(0, s.type.flaps.indexOf(s.flaps))] : s.flaps,
        spoiler: jet && s.spoiler ? (!s.onGround ? 28 : s.throttle < 0.1 ? 50 : 0) * Math.min(1, +s.spoiler) : 0,
        aileron: s.aileron, elevator: s.elevator, rudder: s.rudder, gear: !jet || s.gear, reverse: s.reverse && s.onGround, ground: s.onGround,
        rpm1: turn(jet ? e.eng1 : e.running), rpm2: turn(jet ? e.eng2 : e.running),
        t, beacon: L ? L.beacon : e.beacon, strobe: L ? L.strobe : !s.onGround, land: L ? L.landing : !s.onGround ? s.h < 3000 : s.throttle > 0.5,
        taxi: L ? L.taxi : undefined, nav: L ? L.nav : true, logo: !!(L && L.logo), cabin: !!(L && L.cabin)
      }, dt);
      // 地面影子
      const ground = Math.max(0, Nav.heightAt(s.e, s.n));
      shade.position.set(s.e, ground + 0.3, -s.n); shade.rotation.y = -Math.atan2(s.f.x, s.f.y);
      shade.visible = s.h - ground < 150 && o.view !== 'cockpit';
      shade.material.opacity = 0.32 * Math.max(0, 1 - (s.h - ground) / 150);
      const f = new THREE.Vector3(s.f.x, s.f.z, -s.f.y), u = new THREE.Vector3(s.u.x, s.u.z, -s.u.y);
      const flatH = Math.atan2(f.x, -f.z);
      camera.clearViewOffset(); camera.fov = 58;
      if (o.view === 'cockpit') {
        const [fwd, up] = (s.type.eye || TRAINER_EYE);
        camera.position.copy(pos).addScaledVector(u, up).addScaledVector(f, fwd);
        lookEuler.set(Math.max(-0.75, Math.min(0.9, orbit.pitch - 0.16)), Math.max(-2.3, Math.min(2.3, -orbit.yaw)), 0); look.setFromEuler(lookEuler);
        // 頭部跟著機身震動
        const sh = o.shake || NO_SHAKE;
        lookEuler.x += sh.pitch; lookEuler.y += sh.yaw; lookEuler.z = sh.roll; look.setFromEuler(lookEuler); lookEuler.z = 0;
        camera.quaternion.copy(me.quaternion).multiply(look);
        camera.fov = g.Cockpit.FOV; camera.setViewOffset(W, H, 0, H * g.Cockpit.OFFSET, W, H);
      } else if (o.view === 'tower') {
        const near = fields.length ? fields.reduce((a, b) => b.tower.distanceTo(pos) < a.tower.distanceTo(pos) ? b : a) : { tower: v3(s.e, 60, s.n + 500) };
        camera.position.copy(near.tower); camera.up.set(0, 1, 0); camera.lookAt(pos);
        camera.fov = Math.max(6, Math.min(50, 5200 / Math.max(camera.position.distanceTo(pos), 100) * (jet ? 8 : 3)));
      } else if (o.view === 'walk' && o.walk) {
        const w = o.walk, h = w.h * Math.PI / 180;
        camera.position.set(w.e, Math.max(0, Nav.heightAt(w.e, w.n)) + 1.7, -w.n); camera.up.set(0, 1, 0);
        camera.lookAt(w.e + Math.sin(h) * Math.cos(w.p) * 10, camera.position.y + Math.sin(w.p) * 10, -(w.n + Math.cos(h) * Math.cos(w.p) * 10));
        camera.fov = 66;
      } else if (o.view === 'tail' && jet) {
        camera.position.copy(pos).addScaledVector(u, 17 * big + 4).addScaledVector(f, -25 * big);
        camera.up.copy(u); camera.lookAt(pos.clone().addScaledVector(f, 30 * big).addScaledVector(u, 3));
      } else if (o.view === 'gear' && jet) {
        camera.position.copy(pos).addScaledVector(u, 1.1).addScaledVector(f, 7 * big);
        camera.up.copy(u); camera.lookAt(pos.clone().addScaledVector(f, -20 * big).addScaledVector(u, 1.5));
        camera.fov = 70;
      } else if (o.view === 'flyby') {
        // 固定在地上看飛機通過，離太遠就換位置
        if (!flyby || lastView !== 'flyby' || flyby.distanceTo(pos) > (s.onGround ? 260 : 900)) {
          const gsp = Math.hypot(s.v.x, s.v.y), ahead = 80 + gsp * 4, side = (rnd() < 0.5 ? -1 : 1) * (60 + rnd() * 50);
          const e2 = s.e + Math.sin(flatH) * ahead + Math.cos(flatH) * side, n2 = s.n + Math.cos(flatH) * ahead - Math.sin(flatH) * side;
          flyby = v3(e2, Math.max(Math.max(0, Nav.heightAt(e2, n2)) + 6, s.h - 25), n2);
        }
        camera.position.copy(flyby); camera.up.set(0, 1, 0); camera.lookAt(pos);
        camera.fov = Math.max(12, Math.min(55, 6500 * big / Math.max(camera.position.distanceTo(pos), 120)));
      } else if (o.view === 'cabin' && jet) {
        const seat = g.Cabin.seat(s.type.id), r = new THREE.Vector3(s.r.x, s.r.z, -s.r.y);
        camera.position.copy(pos).addScaledVector(r, seat.right).addScaledVector(u, seat.up).addScaledVector(f, seat.fwd);
        // 預設看左邊窗外偏前方
        lookEuler.set(Math.max(-0.8, Math.min(0.8, orbit.pitch - 0.28)), Math.max(-0.3, Math.min(2.6, 1.15 - orbit.yaw)), 0); look.setFromEuler(lookEuler);
        camera.quaternion.copy(me.quaternion).multiply(look); camera.fov = 62;
      } else if (o.view === 'wing' && jet) {
        const r = new THREE.Vector3(s.r.x, s.r.z, -s.r.y);
        camera.position.copy(pos).addScaledVector(r, -2.3 * big * 1.7).addScaledVector(u, 5.6 * big).addScaledVector(f, 3 * big);
        camera.up.copy(u); camera.lookAt(pos.clone().addScaledVector(r, -15).addScaledVector(f, -12).addScaledVector(u, 2));
      } else {
        const d = (jet ? 72 * big : 21) * orbit.dist, yaw = flatH + Math.PI + orbit.yaw;
        camera.position.set(pos.x + Math.sin(yaw) * d * Math.cos(orbit.pitch), pos.y + (jet ? 5 : 2) + Math.sin(orbit.pitch) * d, pos.z - Math.cos(yaw) * d * Math.cos(orbit.pitch));
        camera.position.y = Math.max(camera.position.y, Nav.heightAt(camera.position.x, -camera.position.z) + 1.5);
        camera.up.set(0, 1, 0); camera.lookAt(pos.x, pos.y + (jet ? 3 + 4 * Math.min(1, orbit.dist) : 2), pos.z);
      }
      lastView = o.view;
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      me.visible = o.view !== 'cockpit';
      for (const a of o.traffic) {
        let m = ai.get(a);
        if (!m) { const c = [0x1d4e89, 0x9b2c2c, 0x6b3fa0, 0xb7791f][Math.floor(rnd() * 4)]; m = Models.make(a.model === 'JET' ? (a.type || 'A21N') : a.model === 'ATR' ? 'ATR' : 'trainer', c); ai.set(a, m); shadows(m, true); scene.add(m); }
        m.visible = true;
        m.position.copy(v3(a.e, a.h, a.n)); m.rotation.y = -a.hdg * Math.PI / 180;
        Models.animate(m, { flap: a.h < 600 ? 20 : 0, gear: a.model !== 'JET' && a.model !== 'ATR' || a.h < 600, ground: a.h < 1, rpm1: 30, rpm2: 30, t, beacon: true, strobe: true, land: a.h > 1 && a.h < 900 }, dt);
      }
      for (const [a, m] of ai) if (!o.traffic.includes(a)) { scene.remove(m); ai.delete(a); }
      for (const p of papi) {
        const d = Math.max(1, Math.hypot(s.e - p.p.e, s.n - p.p.n));
        if (d > 20000) continue;
        const angle = Math.atan2(s.h, d) * 180 / Math.PI;
        [3.5, 3.17, 2.83, 2.5].forEach((th, i) => p.set[i].material.color.setHex(angle > th ? 0xffffff : 0xff2a1a));
      }
      ring.visible = !jet;
      setRoute(o.route);
      sea.position.set(s.e, -2.2, -s.n);
      for (const c of clouds) {
        const d = c.userData, wrap = (v, ref) => ref + ((((v - ref) % 60000) + 90000) % 60000) - 30000;
        c.position.copy(v3(wrap(d.e, s.e), d.h, wrap(d.n, s.n)));
      }
      const env = sky.update(o.env || { tod: 'day', sky: 'clear' }, s, { ground, on: L ? L.landing || L.taxi : !s.onGround ? s.h < 3000 : s.throttle > 0.3 || Math.hypot(s.v.x, s.v.y) > 2 }, dt);
      if (earth) earth.update(s, env, dt);
      deck.visible = s.h > 3600;
      if (deck.visible) {
        deck.position.set(s.e, 2100, -s.n);
        deckTex.offset.set(s.e / DECK * 14, s.n / DECK * 14);
        deck.material.color.setHex(env.cloudColor);
        deck.material.opacity = Math.min(0.92, (s.h - 3600) / 1500) * (env.clouds ? 1 : 0.55);
      }
      // 地勤、空橋、停著的班機
      if (o.ops) {
        if (o.ops.id !== gameId) { gameId = o.ops.id; crew.reset(); for (const fl of fields) fl.field.reset(); }
        for (const fl of fields) if (fl.grp.visible) {
          const reserved = [];
          if (fl.ap.icao === o.ops.dep && o.ops.gateStart) reserved.push(o.ops.depStand.ref);
          if (fl.ap.icao === o.ops.arr && (o.ops.stage === 'taxiin' || o.ops.stage === 'done' || o.ops.dep !== o.ops.arr)) reserved.push(o.ops.arrStand.ref);
          fl.field.update(s, env, reserved, t);
        }
        if (dt > 0) crew.update(s, ((flatH * 180 / Math.PI) + 360) % 360, o.ops, icao => (fields.find(fl => fl.ap.icao === icao) || {}).field, dt);
      }
      for (const c of clouds) { c.visible = env.clouds; c.material.color.setHex(env.cloudColor); }
      const cast = o.shadows !== false && !env.night && s.h - ground < 300 && !(o.env && (o.env.sky === 'rain' || o.env.sky === 'fog'));
      if (sun.castShadow !== cast) sun.castShadow = cast;
      if (cast) {
        const half = 90 * big, c = sun.shadow.camera;
        if (c.right !== half) { c.left = c.bottom = -half; c.right = c.top = half; c.near = 10; c.far = 900; c.updateProjectionMatrix(); }
        const dir = sun.position.clone().normalize(); if (dir.y < 0.25) dir.setY(0.25).normalize();
        sun.target.position.copy(pos); sun.position.copy(pos).addScaledVector(dir, 420); sun.target.updateMatrixWorld();
        shade.visible = false;
        sun.intensity *= 1.5; hemi.intensity *= 0.8; // 直射光加強，影子才看得出來
      } else sun.target.position.set(0, 0, 0);
      for (const fl of fields) { const own = earth && earth.hasCity(fl.ap.icao); fl.city.userData.cg.visible = !own; fl.city.visible = env.dim && !own; fl.taxiLights.visible = env.dim; fl.lamps.size = env.night ? 3.4 : 2.4; }
      for (const fl of fields) for (const d of fl.detail) d.obj.visible = Math.abs(d.e - s.e) < d.r && Math.abs(d.n - s.n) < d.r;
      for (const fl of fields) if (fl.side && fl.grp.visible) fl.side.update(s, env, t, o.wind);
      for (const fl of fields) fl.grassMesh.visible = !(earth && earth.covered(fl.ap.center.e, fl.ap.center.n));
      for (const fl of fields) fl.grp.visible = Math.hypot(s.e - fl.ap.center.e, s.n - fl.ap.center.n) < scene.fog.far + 12000;
      renderer.render(scene, camera);
      if (o.view === 'cabin' && jet) {
        cabin.update(env, !!o.belt);
        const c = cabin.camera, sh = o.shake || NO_SHAKE; c.position.set(0, sh.y * 0.6, 0); c.aspect = W / H; c.quaternion.copy(look); c.updateProjectionMatrix();
        renderer.toneMappingExposure = 1; renderer.autoClear = false; renderer.clearDepth(); renderer.render(cabin.scene, c); renderer.autoClear = true;
      }
      // 駕駛艙另外畫在最上層
      if (o.view === 'cockpit' && o.cockpit) {
        cockpit.update(o.cockpit, dt);
        const sh = o.shake || NO_SHAKE, c = cockpit.camera; c.position.set(0, sh.y, 0); c.aspect = W / H; c.quaternion.copy(look); c.setViewOffset(W, H, 0, H * g.Cockpit.OFFSET, W, H); c.updateProjectionMatrix();
        renderer.toneMappingExposure = 1; renderer.autoClear = false; renderer.clearDepth(); renderer.render(cockpit.scene, c); renderer.autoClear = true;
      }
    }
    // 世界座標投影到螢幕（畫標籤用），鏡頭後方回傳 null
    const proj = new THREE.Vector3();
    function project(e, h, n) {
      proj.set(e, h, -n).applyMatrix4(camera.matrixWorldInverse);
      if (proj.z > -1) return null;
      proj.applyMatrix4(camera.projectionMatrix);
      return { x: (proj.x + 1) / 2 * W, y: (1 - proj.y) / 2 * H };
    }
    return { render, resize, orbit, cockpit, ground: crew, project, info: renderer.info, scene, sun };
  }
  g.World = { create };
})(window);
