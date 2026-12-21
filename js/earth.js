// 機場周圍的真實地表：衛星影像貼在真實地形上、OSM 建築與道路、高樓地標、依土地覆蓋長的樹
// 資料放在 img/<ICAO>/（tools/imagery.py、landcover.py、osmcity.js 產生）；每座機場 6x6 張 11 公里見方的貼圖，飛近了才載入
// 衛星影像：Contains modified Copernicus Sentinel data（2025–2026）；土地覆蓋：ESA WorldCover 2021 (CC BY 4.0)；建築道路：© OpenStreetMap contributors (ODbL)
(function (g) {
  const imgs = new Map(); // 網址 → Promise<Image>，最近用的留著
  function loadImage(url) {
    if (imgs.has(url)) { const p = imgs.get(url); imgs.delete(url); imgs.set(url, p); return p; }
    const p = new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
    imgs.set(url, p);
    if (imgs.size > 24) imgs.delete(imgs.keys().next().value);
    return p;
  }
  const getJSON = url => fetch(url).then(r => r.ok ? r.json() : null).catch(() => null);
  const getBin = url => fetch(url).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
  // 近距離細節：衛星影像約 17 公尺一格，低空會糊；疊一張小尺度雜訊（越近越明顯）
  let detailTex = null;
  function detail() {
    if (detailTex) return detailTex;
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), im = x.createImageData(S, S);
    let seed = 99; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const layers = [[8, 0.5], [16, 0.3], [32, 0.2]], grids = layers.map(([n]) => Array.from({ length: n * n }, r));
    const smooth = t => t * t * (3 - 2 * t);
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      let v = 0;
      layers.forEach(([n, w], li) => {
        const u = px / S * n, q = py / S * n, i = Math.floor(u), j = Math.floor(q), fu = smooth(u - i), fq = smooth(q - j), G = grids[li];
        const a = G[(j % n) * n + i % n], b = G[(j % n) * n + (i + 1) % n], c2 = G[((j + 1) % n) * n + i % n], d = G[((j + 1) % n) * n + (i + 1) % n];
        v += ((a * (1 - fu) + b * fu) * (1 - fq) + (c2 * (1 - fu) + d * fu) * fq) * w;
      });
      const o = (py * S + px) * 4, g8 = Math.max(0, Math.min(255, 128 + (v - 0.5) * 400));
      im.data[o] = im.data[o + 1] = im.data[o + 2] = g8; im.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    detailTex = new THREE.CanvasTexture(c); detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping; detailTex.anisotropy = 4;
    return detailTex;
  }
  function withDetail(mat) {
    mat.onBeforeCompile = sh => {
      sh.uniforms.detailMap = { value: detail() };
      sh.vertexShader = 'varying vec3 vWP;\nvarying float vDist;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP = (modelMatrix * vec4(position, 1.0)).xyz; vDist = length((modelViewMatrix * vec4(position, 1.0)).xyz);');
      sh.fragmentShader = 'varying vec3 vWP;\nvarying float vDist;\nuniform sampler2D detailMap;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float dd = vDist, kk = 1.0 - smoothstep(250.0, 2200.0, dd);
        float n1 = texture2D(detailMap, vWP.xz * 0.035).r, n2 = texture2D(detailMap, vWP.xz * 0.0045 + 0.37).r, n3 = texture2D(detailMap, vWP.xz * 0.0008 + 0.71).r;
        diffuseColor.rgb *= mix(1.0, (0.5 + 1.0 * n1) * (0.65 + 0.7 * n2) * (0.8 + 0.4 * n3), kk);`);
    };
    return mat;
  }
  // 世界知名地標（OSM 沒標成 building 的塔）：[緯, 經, 高度, 顏色, 形狀]
  const LANDMARKS = [
    [35.7101, 139.8107, 634, 0xdfe4ea, 'tower'], [35.6586, 139.7454, 333, 0xe8552b, 'tower'], [25.1972, 55.2744, 828, 0xc7ced6, 'tower'], [48.8584, 2.2945, 330, 0x6f6252, 'tower'],
    [31.2335, 121.5055, 632, 0x9fb7c8, 'tower'], [31.2397, 121.4998, 468, 0xd0507a, 'tower'], [3.1579, 101.7116, 452, 0xc3c9cf, 'twin'], [3.1528, 101.7038, 421, 0xd8d8d8, 'tower'],
    [47.6205, -122.3493, 184, 0xe5e5e5, 'tower'], [40.7484, -73.9857, 443, 0xb9b5aa, 'box'], [40.7127, -74.0134, 541, 0xaec3d1, 'tower'], [41.8789, -87.6359, 442, 0x2a2e33, 'box'],
    [-33.8705, 151.2089, 309, 0xd2a85a, 'tower'], [-36.8485, 174.7622, 328, 0xc8ccd0, 'tower'], [13.7546, 100.5403, 304, 0xd9c26a, 'box'], [50.1106, 8.6522, 257, 0x9db4c4, 'box'], [50.1103, 8.6732, 259, 0xaebfcb, 'box'],
    [48.2406, 16.4105, 252, 0xd7d7d7, 'tower'], [50.0806, 14.4511, 216, 0xcfcfcf, 'tower'], [48.1756, 11.5522, 291, 0xd7d9db, 'tower'], [-37.8211, 144.9644, 297, 0xb59a54, 'box'],
    [37.5512, 126.9882, 236, 0xd8d8d8, 'tower'], [37.5126, 127.1025, 555, 0xbfd0dc, 'tower'], [34.6458, 135.5139, 300, 0xcfd3d8, 'box'], [34.7053, 135.4903, 173, 0xbfc7ce, 'box'],
    [22.3030, 114.1600, 484, 0x9ab6c9, 'box'], [22.2851, 114.1585, 412, 0xb4c6d2, 'box'], [22.2793, 114.1618, 367, 0xc9d1d7, 'box'], [22.1806, 113.5365, 338, 0xd5d8dc, 'tower'],
    [22.6118, 120.3000, 378, 0xc4ccd3, 'box'], [43.6426, -79.3871, 553, 0xd9d9d9, 'tower'], [49.2844, -123.1089, 146, 0xcfd3d6, 'tower']
  ];
  const TONES = [0xcfc8bb, 0xb9bcc0, 0xd8d2c6, 0xa89b90, 0x9fa9b4, 0xc4a995, 0xe0dcd2, 0xaaa59c];

  function create(parent, ground) {
    const Nav = g.Nav, v3 = (e, h, n) => new THREE.Vector3(e, h, -n);
    const group = new THREE.Group(); parent.add(group);
    const A = new Map(); // icao → 狀態
    const season = { tree: new THREE.MeshLambertMaterial({ color: 0xffffff }) };
    const pending = { n: 0 };
    const treeGeo = new THREE.ConeGeometry(0.5, 1, 6); treeGeo.translate(0, 0.5, 0);
    const boxGeo = new THREE.BoxGeometry(1, 1, 1); boxGeo.translate(0, 0.5, 0);
    const col = new THREE.Color();
    const winMat = new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, toneMapped: false });
    const tileMats = [], bMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    let wasNight = null;

    function state(ap) {
      let a = A.get(ap.icao);
      if (!a) { a = { ap, icao: ap.icao, status: 'new', tiles: new Map(), bcells: new Map(), tcells: new Map() }; A.set(ap.icao, a); }
      return a;
    }
    const base = icao => 'img/' + icao + '/';

    // 機場附近的設施（跑道、滑行道、航廈）不放 OSM 建築和樹
    function busyOf(ap) {
      const set = new Set(), key = (e, n) => Math.round(e / 160) + ',' + Math.round(n / 160);
      const mark = (p, r) => { for (let a = -r; a <= r; a += 160) for (let b = -r; b <= r; b += 160) set.add(key(p.e + a, p.n + b)); };
      const P = a => ({ e: a[0], n: a[1] });
      for (const t of ap.data.taxiways) for (const q of t.pts) mark(P(q), 240);
      for (const r of ap.ends) for (let a = -1200; a <= r.len + 300; a += 120) mark(Nav.off(r.thr, r.hdg, a), a < 0 ? 160 : 320);
      for (const t of [...ap.data.terminals, ...(ap.data.hangars || []), ...(ap.data.aprons || [])]) for (const q of t) mark(P(q), 200);
      return (e, n) => set.has(key(e, n));
    }

    function init(a) {
      a.status = 'loading';
      getJSON(base(a.icao) + 'meta.json').then(meta => {
        if (!meta) { a.status = 'none'; return; }
        a.meta = meta; a.status = 'ready'; a.busy = busyOf(a.ap);
        const k = (lat, lon) => Nav.xy(lat, lon);
        a.cen = k(meta.lat0 + meta.n * meta.dlat / 2, meta.lon0 + meta.n * meta.dlon / 2);
        a.refXY = k(a.ap.ref.lat, a.ap.ref.lon);
        loadImage(base(a.icao) + 'lc.png').then(im => {
          if (!im) return;
          const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
          const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
          const d = x.getImageData(0, 0, c.width, c.height).data, lc = new Uint8Array(c.width * c.height);
          for (let i = 0; i < lc.length; i++) lc[i] = d[i * 4];
          a.lc = { w: c.width, h: c.height, data: lc };
        });
        getBin(base(a.icao) + 'bld.bin').then(buf => { if (buf) a.blds = parseBuildings(a, buf); });
        getJSON(base(a.icao) + 'roads.json').then(r => { if (r) a.roads = r; });
        getJSON(base(a.icao) + 'tall.json').then(r => { if (r) a.tall = r; });
        getJSON(base(a.icao) + 'air.json').then(r => { if (r) a.air = r; });
      });
    }

    // 緯經度 → 土地覆蓋類別
    function landClass(a, lat, lon) {
      const m = a.meta, lc = a.lc; if (!lc) return 0;
      const x = Math.floor((lon - m.lon0) / (m.n * m.dlon) * lc.w), y = Math.floor((1 - (lat - m.lat0) / (m.n * m.dlat)) * lc.h);
      if (x < 0 || y < 0 || x >= lc.w || y >= lc.h) return 0;
      return lc.data[y * lc.w + x];
    }

    // ---- 貼圖地塊 ----
    const SEG = 28;
    function nightMask(a, j, i) { // 夜間城市燈光：依土地覆蓋的「建成區」
      const S = 96, c = document.createElement('canvas'); c.width = c.height = S;
      const x = c.getContext('2d'), im = x.createImageData(S, S), m = a.meta;
      let any = false;
      for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
        const lat = m.lat0 + (j + 1 - (py + 0.5) / S) * m.dlat, lon = m.lon0 + (i + (px + 0.5) / S) * m.dlon, cl = landClass(a, lat, lon), o = (py * S + px) * 4;
        if (cl === 5) {
          const r = Math.abs(Math.sin(px * 12.9898 + py * 78.233 + j * 3.1 + i * 7.7) * 43758.5453) % 1, v = 0.35 + 0.65 * r;
          im.data[o] = 255 * v; im.data[o + 1] = 190 * v; im.data[o + 2] = 90 * v; im.data[o + 3] = 255; any = true;
        } else im.data[o + 3] = 255;
      }
      if (!any) return null;
      x.putImageData(im, 0, 0);
      const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
      return t;
    }
    function buildTile(a, j, i, im) {
      const m = a.meta, pos = new Float32Array((SEG + 1) ** 2 * 3), uv = new Float32Array((SEG + 1) ** 2 * 2), idx = [];
      const c = Nav.xy(m.lat0 + (j + 0.5) * m.dlat, m.lon0 + (i + 0.5) * m.dlon);
      for (let b = 0; b <= SEG; b++) for (let k = 0; k <= SEG; k++) {
        const p = Nav.xy(m.lat0 + (j + b / SEG) * m.dlat, m.lon0 + (i + k / SEG) * m.dlon), h = Math.max(0, Nav.heightAt(p.e, p.n)), o = b * (SEG + 1) + k;
        pos[o * 3] = p.e - c.e; pos[o * 3 + 1] = h - 0.9; pos[o * 3 + 2] = -(p.n - c.n); uv[o * 2] = k / SEG; uv[o * 2 + 1] = b / SEG;
      }
      for (let b = 0; b < SEG; b++) for (let k = 0; k < SEG; k++) { const o = b * (SEG + 1) + k; idx.push(o, o + 1, o + SEG + 1, o + 1, o + SEG + 2, o + SEG + 1); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      const tex = new THREE.Texture(im); tex.needsUpdate = true; tex.anisotropy = 2; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      const mat = withDetail(new THREE.MeshLambertMaterial({ map: tex, color: 0xb0b0b0, emissive: 0xffffff, emissiveIntensity: 0 }));
      mat.emissiveMap = nightMask(a, j, i);
      if (!mat.emissiveMap) mat.emissive.setHex(0);
      const mesh = new THREE.Mesh(geo, mat); mesh.position.copy(v3(c.e, 0, c.n)); mesh.renderOrder = -1; mesh.receiveShadow = true;
      group.add(mesh); tileMats.push(mat);
      return { mesh, e: c.e, n: c.n, mat };
    }
    function dropTile(a, key, t) {
      group.remove(t.mesh); t.mesh.geometry.dispose();
      const k = tileMats.indexOf(t.mat); if (k >= 0) tileMats.splice(k, 1);
      if (t.mat.map) t.mat.map.dispose(); if (t.mat.emissiveMap) t.mat.emissiveMap.dispose(); t.mat.dispose();
      a.tiles.delete(key);
    }

    // ---- 建築 ----
    function parseBuildings(a, buf) {
      const dv = new DataView(buf), n = dv.getUint32(0, true), m = a.meta, ref = a.ap.ref, KX = 111320 * Math.cos(ref.lat * Math.PI / 180), KY = 110574;
      const list = [];
      for (let i = 0; i < n; i++) {
        const o = 4 + i * 8, x = dv.getInt16(o, true), y = dv.getInt16(o + 2, true);
        list.push({ lat: ref.lat + y / KY, lon: ref.lon + x / KX, w: dv.getUint8(o + 4), d: dv.getUint8(o + 5), ang: dv.getUint8(o + 6), h: dv.getUint8(o + 7), i });
      }
      return list;
    }
    function indexBuildings(a) {
      if (a.bidx || !a.blds) return;
      a.bidx = new Map();
      for (const b of a.blds) {
        const p = Nav.xy(b.lat, b.lon); b.e = p.e; b.n = p.n;
        const key = Math.floor(p.e / 1000) + ',' + Math.floor(p.n / 1000);
        (a.bidx.get(key) || a.bidx.set(key, []).get(key)).push(b);
      }
    }
    function buildCell(a, key, list, far) {
      const arr = list.filter(b => !a.busy(b.e, b.n) && !(far && b.w * b.d < 350 && b.h < 16));
      if (!arr.length) return null;
      const mesh = new THREE.InstancedMesh(boxGeo, bMat, arr.length), d = new THREE.Object3D();
      arr.forEach((b, k) => {
        const h = Math.max(0, Nav.heightAt(b.e, b.n));
        d.position.set(b.e, h - 0.9, -b.n); d.rotation.set(0, (b.ang - 90) * Math.PI / 180, 0); d.scale.set(b.w, b.h, b.d); d.updateMatrix();
        mesh.setMatrixAt(k, d.matrix); mesh.setColorAt(k, col.setHex(TONES[(b.i * 2654435761 >>> 0) % TONES.length]));
      });
      mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
      group.add(mesh);
      // 夜間窗戶燈
      const wp = [], wc = []; let seed = key.length * 977 + arr.length;
      const rn = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (const b of arr) {
        const h0 = Math.max(0, Nav.heightAt(b.e, b.n)) - 0.9;
        for (let i = b.h > 25 ? 4 : 1; i > 0; i--) {
          const a = b.ang * Math.PI / 180, u = (rn() - 0.5) * b.w, w2 = (rn() - 0.5) * b.d;
          wp.push(b.e + Math.cos(a) * u - Math.sin(a) * w2, h0 + 2 + rn() * (b.h - 2), -(b.n + Math.sin(a) * u + Math.cos(a) * w2));
          const warm = rn() < 0.7; wc.push(warm ? 1 : 0.75, warm ? 0.78 : 0.88, warm ? 0.45 : 1);
        }
      }
      const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3));
      const win = new THREE.Points(wg, winMat); win.frustumCulled = false; win.visible = wasNight > 0; group.add(win);
      return { mesh, win, far };
    }
    // ---- 樹 ----
    const TREE_P = { 1: 0.9, 2: 0.3, 9: 0.5, 10: 0.7, 5: 0.07, 3: 0.04, 4: 0.025 };
    function buildTrees(a, cx, cy) { // 600 m 一格
      const S = 600, N = 150, arr = [], rnd = (() => { let x = (cx * 73856093) ^ (cy * 19349663) ^ 12345; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; })();
      for (let k = 0; k < N; k++) {
        const e = (cx + rnd()) * S, n = (cy + rnd()) * S, ll = Nav.ll({ e, n }), c = landClass(a, ll.lat, ll.lon);
        if (!(TREE_P[c] > rnd()) || a.busy(e, n)) continue;
        const h = Nav.heightAt(e, n); if (h < 0.5 && c !== 10) continue;
        arr.push([e, h, n, 6 + rnd() * 8, rnd()]);
      }
      if (!arr.length) return null;
      const mesh = new THREE.InstancedMesh(treeGeo, season.tree, arr.length), d = new THREE.Object3D();
      arr.forEach(([e, h, n, s, r], k) => { d.position.set(e, h - 0.9, -n); d.scale.set(s * 0.75, s, s * 0.75); d.rotation.set(0, r * 6, 0); d.updateMatrix(); mesh.setMatrixAt(k, d.matrix); mesh.setColorAt(k, col.setRGB(0.22 + r * 0.14, 0.4 + r * 0.14, 0.2 + r * 0.08)); });
      mesh.frustumCulled = false; group.add(mesh);
      return { mesh };
    }
    // ---- 道路 ----
    const ROAD = { motorway: [15, 0x5a5d63], trunk: [13, 0x5a5d63], primary: [10, 0x5f6269], secondary: [7, 0x666a70], rail: [3.2, 0x3b3a39] };
    function buildRoads(a) {
      const out = new THREE.Group(), ref = a.ap.ref, KX = 111320 * Math.cos(ref.lat * Math.PI / 180), KY = 110574, byKind = {};
      for (const r of a.roads) {
        const [w] = ROAD[r.k] || [6], pts = [];
        for (let i = 0; i < r.p.length; i += 2) { const q = Nav.xy(ref.lat + r.p[i + 1] / KY, ref.lon + r.p[i] / KX); pts.push(q); }
        // 沿線每 80 公尺補點，才貼得住地形
        const dense = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const p = pts[i], q = pts[i + 1], L = Math.hypot(q.e - p.e, q.n - p.n), n = Math.max(1, Math.ceil(L / 80));
          for (let k = 0; k < n; k++) dense.push({ e: p.e + (q.e - p.e) * k / n, n: p.n + (q.n - p.n) * k / n });
        }
        dense.push(pts[pts.length - 1]);
        if (a.busy && dense.every(p => a.busy(p.e, p.n))) continue;
        (byKind[r.k] = byKind[r.k] || []).push([w, dense]);
      }
      for (const [k, list] of Object.entries(byKind)) {
        const v = [], idx = []; let o = 0;
        for (const [w, pts] of list) {
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], r0 = pts[Math.max(0, i - 1)], dx = q.e - r0.e, dy = q.n - r0.n, L = Math.hypot(dx, dy) || 1;
            if (a.busy(p.e, p.n)) { if (i) { /* 機場內斷開 */ } }
            const h = Math.max(0, Nav.heightAt(p.e, p.n)) - 0.9 + 0.25, nx = -dy / L * w / 2, ny = dx / L * w / 2;
            v.push(p.e + nx, h, -(p.n + ny), p.e - nx, h, -(p.n - ny));
            if (i < pts.length - 1 && !a.busy(p.e, p.n) && !a.busy(q.e, q.n)) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
            o += 2;
          }
        }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        const mat = new THREE.MeshLambertMaterial({ color: (ROAD[k] || [0, 0x666666])[1], emissive: 0xffa040, emissiveIntensity: 0, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 0; out.add(mesh); mat.userData.road = true; tileMats.push(mat);
      }
      group.add(out); return out;
    }
    // ---- 機場周邊：勤務道路、停車場、圍籬 ----
    function buildAir(a) {
      const out = new THREE.Group(), ref = a.ap.ref, KX = 111320 * Math.cos(ref.lat * Math.PI / 180), KY = 110574, X = (x, y) => Nav.xy(ref.lat + y / KY, ref.lon + x / KX);
      const gy = (e, n) => Math.max(0, Nav.heightAt(e, n)) - 0.9;
      const strip = (list, w, y0, y1, mat, order) => {
        const v = [], idx = []; let o = 0;
        for (const pts of list) {
          const P = []; for (let i = 0; i < pts.length; i += 2) P.push(X(pts[i], pts[i + 1]));
          const dense = [];
          for (let i = 0; i < P.length - 1; i++) { const p = P[i], q = P[i + 1], L = Math.hypot(q.e - p.e, q.n - p.n), n = Math.max(1, Math.ceil(L / 60)); for (let k = 0; k < n; k++) dense.push({ e: p.e + (q.e - p.e) * k / n, n: p.n + (q.n - p.n) * k / n }); }
          dense.push(P[P.length - 1]);
          let prev = false;
          for (let i = 0; i < dense.length; i++) {
            const p = dense[i], q = dense[Math.min(dense.length - 1, i + 1)], r0 = dense[Math.max(0, i - 1)], dx = q.e - r0.e, dy = q.n - r0.n, L = Math.hypot(dx, dy) || 1, h = gy(p.e, p.n), nx = -dy / L * w / 2, ny = dx / L * w / 2;
            v.push(p.e + nx, h + y0, -(p.n + ny), p.e - nx, h + y1, -(p.n - ny));
            const ok = !a.inside(p.e, p.n) && i < dense.length - 1 && !a.inside(q.e, q.n);
            if (ok) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
            o += 2;
          }
        }
        if (!idx.length) return null;
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = order; out.add(mesh); return mesh;
      };
      // 機場「裡面」（跑道、滑行道、停機坪）不畫勤務道路：用 busy 的細格
      const pip = (e, n, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const A = poly[i], B = poly[j]; if ((A[1] > n) !== (B[1] > n) && e < (B[0] - A[0]) * (n - A[1]) / (B[1] - A[1]) + A[0]) c = !c; } return c; };
      const polys = [...(a.ap.data.aprons || []), ...(a.ap.data.terminals || [])], tw = a.ap.data.taxiways.flatMap(t => t.pts);
      a.inside = (e, n) => Nav.onAnyRunway(a.icao, { e, n }, 70) || polys.some(q => pip(e, n, q)) || (a.busy(e, n) && tw.some(q => Math.abs(q[0] - e) < 30 && Math.abs(q[1] - n) < 30));
      const road = new THREE.MeshLambertMaterial({ color: 0x74777c, side: THREE.DoubleSide });
      strip(a.air.svc || [], 5.2, 0.22, 0.22, road, 0);
      // 停車場：填色多邊形
      const pv = [], pi = []; let po = 0;
      for (const pl of a.air.park || []) {
        const pts = []; for (let i = 0; i < pl.length; i += 2) pts.push(X(pl[i], pl[i + 1]));
        if (pts.length < 4) continue;
        const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p.e, p.n)));
        let tri; try { tri = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p.e, p.n)), []); } catch (e) { continue; }
        for (const p of pts) pv.push(p.e, gy(p.e, p.n) + 0.28, -p.n);
        for (const t of tri) pi.push(po + t[0], po + t[1], po + t[2]);
        po += pts.length;
      }
      if (pi.length) {
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pv, 3)); geo.setIndex(pi); geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x8a8d92, side: THREE.DoubleSide })); m.renderOrder = 0; out.add(m);
      }
      // 圍籬：細長的半透明牆
      strip(a.air.fence || [], 0.25, 0, 2.4, new THREE.MeshLambertMaterial({ color: 0x9aa0a6, transparent: true, opacity: 0.55, side: THREE.DoubleSide }), 1);
      group.add(out); return out;
    }
    // ---- 高樓地標 ----
    function buildTall(a) {
      const out = new THREE.Group(), ref = a.ap.ref, KX = 111320 * Math.cos(ref.lat * Math.PI / 180), KY = 110574;
      for (const t of a.tall) {
        if (/101|Taipei 101|臺北101/.test(t.name || '')) continue; // 松山有手工做的
        const p = Nav.xy(ref.lat + t.y / KY, ref.lon + t.x / KX), h0 = Math.max(0, Nav.heightAt(p.e, p.n));
        const mesh = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: TONES[Math.abs(t.x + t.y) % TONES.length] }));
        mesh.position.set(p.e, h0 - 0.9, -p.n); mesh.scale.set(Math.max(8, t.w), t.h, Math.max(8, t.d)); mesh.rotation.y = (t.ang - 90) * Math.PI / 180;
        out.add(mesh);
      }
      group.add(out); return out;
    }

    // 知名地標：玩家 80 公里內才建
    const markMeshes = new Map();
    function landmarks(s) {
      for (const L of LANDMARKS) {
        const have = markMeshes.get(L);
        if (have) { have.visible = Math.hypot(have.position.x - s.e, -have.position.z - s.n) < 90000; continue; }
        const p = Nav.xy(L[0], L[1]); if (Math.hypot(p.e - s.e, p.n - s.n) > 80000) continue;
        const h0 = Math.max(0, Nav.heightAt(p.e, p.n)) - 0.9, m = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: L[3] }), H = L[2];
        if (L[4] === 'tower') {
          const sh = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.012, H * 0.05, H * 0.85, 8), mat); sh.position.y = H * 0.425; m.add(sh);
          const dk = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.055, H * 0.05, H * 0.06, 10), mat); dk.position.y = H * 0.6; m.add(dk);
          const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.4, H * 0.012, H * 0.2, 6), mat); sp.position.y = H * 0.9; m.add(sp);
        } else if (L[4] === 'twin') {
          for (const k of [-1, 1]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.045, H * 0.075, H, 8), mat); b.position.set(k * H * 0.09, H / 2, 0); m.add(b); }
        } else { const b = new THREE.Mesh(new THREE.BoxGeometry(H * 0.12, H, H * 0.12), mat); b.position.y = H / 2; m.add(b); }
        m.position.set(p.e, h0, -p.n); group.add(m); markMeshes.set(L, m);
      }
    }
    // ---- 道路上的車流：機場附近的主要道路 ----
    const cars = { list: [], mesh: null, ap: null };
    function buildCars(a) {
      const polys = [];
      const ref = a.ap.ref, KX = 111320 * Math.cos(ref.lat * Math.PI / 180), KY = 110574;
      for (const r of a.roads) {
        if (r.k === 'rail') continue;
        const pts = []; for (let i = 0; i < r.p.length; i += 2) pts.push(Nav.xy(ref.lat + r.p[i + 1] / KY, ref.lon + r.p[i] / KX));
        let L = 0; const cum = [0]; for (let i = 1; i < pts.length; i++) { L += Math.hypot(pts[i].e - pts[i - 1].e, pts[i].n - pts[i - 1].n); cum.push(L); }
        if (L > 300 && Math.hypot(pts[0].e - a.refXY.e, pts[0].n - a.refXY.n) < 12000) polys.push({ pts, cum, L, w: r.k });
      }
      if (!polys.length) return;
      const N = 170, mesh = new THREE.InstancedMesh(boxGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), N); let seed = 4242; const rn = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const tones = [0xd8d8d8, 0x2b2f35, 0xa9322c, 0x2f5fa8, 0xe6e6e6, 0x6e7378, 0xc9b25a];
      for (let i = 0; i < N; i++) {
        const p = polys[Math.floor(rn() * polys.length)], big = p.w === 'motorway' || p.w === 'trunk';
        cars.list.push({ p, d: rn() * p.L, v: (big ? 22 : 12) * (0.7 + rn() * 0.6) * (rn() < 0.5 ? 1 : -1), off: (rn() < 0.5 ? 1 : -1) * (big ? 3.5 : 2.2) });
        mesh.setColorAt(i, col.setHex(tones[Math.floor(rn() * tones.length)]));
      }
      mesh.frustumCulled = false; group.add(mesh); cars.mesh = mesh; cars.ap = a;
    }
    const carD = new THREE.Object3D();
    function updateCars(s, dt) {
      if (!cars.mesh) return;
      let k = 0;
      for (const c of cars.list) {
        c.d += c.v * Math.min(dt, 0.1); if (c.d > c.p.L || c.d < 0) { c.v = -c.v; c.d = Math.min(c.p.L, Math.max(0, c.d)); }
        const cum = c.p.cum; let i = 1; while (i < cum.length - 1 && cum[i] < c.d) i++;
        const a = c.p.pts[i - 1], b = c.p.pts[i], t = (c.d - cum[i - 1]) / Math.max(0.01, cum[i] - cum[i - 1]), e = a.e + (b.e - a.e) * t, n = a.n + (b.n - a.n) * t;
        const hd = Math.atan2(b.e - a.e, b.n - a.n) + (c.v < 0 ? Math.PI : 0), lx = Math.cos(hd) * c.off, ln = -Math.sin(hd) * c.off;
        const dd = Math.hypot(e - s.e, n - s.n);
        if (dd > 3500 || s.h > 900) { carD.scale.set(0, 0, 0); } else {
          const h = Math.max(0, Nav.heightAt(e, n)) - 0.9 + 0.3;
          carD.position.set(e + lx, h, -(n + ln)); carD.rotation.set(0, Math.PI / 2 - hd, 0); carD.scale.set(4.4, 1.5, 1.8);
        }
        carD.updateMatrix(); cars.mesh.setMatrixAt(k++, carD.matrix);
      }
      cars.mesh.instanceMatrix.needsUpdate = true;
    }
    function update(s, env, dt) {
      if (!Nav.airports) return;
      const night = env && env.night ? 2 : env && env.dim ? 1 : 0;
      if (night !== wasNight) {
        wasNight = night;
        for (const a of A.values()) for (const c of a.bcells.values()) if (c && c.win) c.win.visible = night > 0;
        for (const m of tileMats) {
          if (m.userData.road) m.emissiveIntensity = night ? (night === 2 ? 0.75 : 0.35) : 0;
          else if (m.emissiveMap) m.emissiveIntensity = night === 2 ? 0.95 : night === 1 ? 0.45 : 0;
        }
      }
      landmarks(s); updateCars(s, dt || 0);
      let work = 0;
      for (const ap of Object.values(Nav.airports)) {
        const dAp = Math.hypot(s.e - ap.center.e, s.n - ap.center.n);
        const a = A.get(ap.icao);
        if (dAp > 95000) { if (a && a.status === 'ready' && a.tiles.size + a.bcells.size + a.tcells.size) clear(a); continue; }
        const st = a || state(ap);
        if (st.status === 'new') { init(st); continue; }
        if (st.status !== 'ready') continue;
        const m = st.meta;
        // 貼圖地塊：最近的先載，最多同時 3 張
        const want = [];
        for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) {
          const key = j + ',' + i, c = Nav.xy(m.lat0 + (j + 0.5) * m.dlat, m.lon0 + (i + 0.5) * m.dlon), d = Math.hypot(c.e - s.e, c.n - s.n), t = st.tiles.get(key);
          if (d < 32000) { if (!t) want.push([d, j, i, key]); } else if (t && t.mesh && d > 40000) dropTile(st, key, t);
        }
        want.sort((x, y) => x[0] - y[0]);
        for (const [, j, i, key] of want) {
          if (pending.n >= 3) break;
          st.tiles.set(key, { loading: true }); pending.n++;
          loadImage(base(st.icao) + `t${j}_${i}.jpg`).then(im => {
            pending.n--;
            if (!im || !st.tiles.has(key)) { if (!im) st.tiles.set(key, { dead: true }); return; }
            st.tiles.set(key, buildTile(st, j, i, im));
          });
        }
        // 建築：5 公里內，3.5 公里外只畫大的
        if (st.blds) {
          indexBuildings(st);
          const cx = Math.floor(s.e / 1000), cy = Math.floor(s.n / 1000);
          for (let a2 = -7; a2 <= 7 && work < 2; a2++) for (let b2 = -7; b2 <= 7 && work < 2; b2++) {
            const k = (cx + a2) + ',' + (cy + b2), d = Math.hypot(a2, b2);
            if (d > 6.5 || st.bcells.has(k)) continue;
            const list = st.bidx.get(k);
            st.bcells.set(k, list ? buildCell(st, k, list, d > 3.5) : null); work++;
          }
          for (const [k, c] of st.bcells) {
            const [x, y] = k.split(',').map(Number);
            if (Math.hypot(x - cx, y - cy) > 9) { if (c) { group.remove(c.mesh); c.mesh.dispose(); if (c.win) { group.remove(c.win); c.win.geometry.dispose(); } } st.bcells.delete(k); }
          }
        }
        // 樹：低空、近處
        if (st.lc && s.h - Math.max(0, Nav.heightAt(s.e, s.n)) < 1200) {
          const S = 600, cx = Math.floor(s.e / S), cy = Math.floor(s.n / S);
          for (let a2 = -4; a2 <= 4 && work < 3; a2++) for (let b2 = -4; b2 <= 4 && work < 3; b2++) {
            const k = (cx + a2) + ',' + (cy + b2);
            if (Math.hypot(a2, b2) > 4 || st.tcells.has(k)) continue;
            st.tcells.set(k, buildTrees(st, cx + a2, cy + b2)); work++;
          }
          for (const [k, c] of st.tcells) {
            const [x, y] = k.split(',').map(Number);
            if (Math.hypot(x - cx, y - cy) > 6) { if (c) { group.remove(c.mesh); c.mesh.dispose(); } st.tcells.delete(k); }
          }
        }
        if (st.roads && !st.roadMesh && dAp < 20000) { st.roadMesh = buildRoads(st); if (!cars.mesh) buildCars(st); }
        if (st.air && !st.airMesh && st.busy && dAp < 7000) st.airMesh = buildAir(st);
        if (st.tall && !st.tallMesh && dAp < 60000) st.tallMesh = buildTall(st);
      }
    }
    function clear(a) {
      for (const [k, t] of [...a.tiles]) if (t.mesh) dropTile(a, k, t); else a.tiles.delete(k);
      for (const c of a.bcells.values()) if (c) { group.remove(c.mesh); c.mesh.dispose(); if (c.win) { group.remove(c.win); c.win.geometry.dispose(); } }
      for (const c of a.tcells.values()) if (c) { group.remove(c.mesh); c.mesh.dispose(); }
      a.bcells.clear(); a.tcells.clear();
      for (const k of ['roadMesh', 'tallMesh', 'airMesh']) if (a[k]) { group.remove(a[k]); a[k].traverse(x => { if (x.geometry) x.geometry.dispose(); }); a[k] = null; }
    }
    // 地形塊整塊都被貼圖蓋住就不用畫（先沉下去）
    function covered(e, n) {
      for (const a of A.values()) {
        if (a.status !== 'ready') continue;
        const m = a.meta, l = Nav.ll({ e, n }), i = Math.floor((l.lon - m.lon0) / m.dlon), j = Math.floor((l.lat - m.lat0) / m.dlat);
        if (i < 0 || j < 0 || i >= m.n || j >= m.n) continue;
        const t = a.tiles.get(j + ',' + i); if (t && t.mesh) return true;
      }
      return false;
    }
    const hasCity = icao => { const a = A.get(icao); return !!(a && a.status === 'ready' && a.blds && a.lc); };
    function setSeason(key) {
      season.tree.color.setHex(key === 'snow' ? 0xcfd8dc : key === 'autumn' ? 0xd9a35a : key === 'winter' ? 0xa79c7e : 0xffffff);
    }
    function dispose() {
      parent.remove(group);
      group.traverse(x => { if (x.geometry && x.geometry !== boxGeo && x.geometry !== treeGeo) x.geometry.dispose(); });
    }
    return { update, covered, hasCity, setSeason, dispose, state: A };
  }
  g.Earth = { create };
  if (typeof module !== 'undefined') module.exports = g.Earth;
})(typeof window !== 'undefined' ? window : globalThis);
