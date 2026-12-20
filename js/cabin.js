// 客艙視角：靠窗座位。和駕駛艙一樣另外畫一層，窗戶是挖空的，看得到外面的世界
(function (g) {
  const PITCH = 0.53; // 窗距
  const roundRect = (path, cx, cy, w, h, r) => {
    const x = cx - w / 2, y = cy - h / 2;
    path.moveTo(x + r, y); path.lineTo(x + w - r, y); path.quadraticCurveTo(x + w, y, x + w, y + r);
    path.lineTo(x + w, y + h - r); path.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    path.lineTo(x + r, y + h); path.quadraticCurveTo(x, y + h, x, y + h - r);
    path.lineTo(x, y + r); path.quadraticCurveTo(x, y, x + r, y);
    return path;
  };

  function create() {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 40);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x6a6e76, 0.95); scene.add(hemi);
    const lamp = new THREE.PointLight(0xfff0d8, 0.3, 9); lamp.position.set(0.7, 0.8, -0.8); scene.add(lamp);
    const mat = (color, o) => new THREE.MeshLambertMaterial({ color, ...o });
    const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); scene.add(o); return o; };
    const box = (w, h, d, m, x, y, z) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z);

    const wallMat = mat(0xd9d6cf, { side: THREE.DoubleSide }), frameMat = mat(0xeeebe4), binMat = mat(0xe6e4df);
    const seatMat = mat(0x24344f), headMat = mat(0x314566), coverMat = mat(0xdfe3ea), armMat = mat(0x8a8f98), floorMat = mat(0x2a2f3a);

    // 左側艙壁，窗戶挖空。Shape 的 x 對應 -z
    const WALL = -0.52, WIN_Y = -0.08;
    const wall = new THREE.Shape();
    wall.moveTo(-3, -1.15); wall.lineTo(8, -1.15); wall.lineTo(8, 0.75); wall.lineTo(-3, 0.75); wall.lineTo(-3, -1.15);
    const centers = [];
    for (let k = -4; k <= 13; k++) centers.push(k * PITCH + 0.12);
    for (const c of centers) wall.holes.push(roundRect(new THREE.Path(), c, WIN_Y, 0.25, 0.35, 0.11));
    add(new THREE.ShapeGeometry(wall, 8), wallMat, WALL, 0, 0).rotation.y = Math.PI / 2;
    // 窗框（有厚度的圈）
    const ring = roundRect(new THREE.Shape(), 0, 0, 0.31, 0.41, 0.14);
    ring.holes.push(roundRect(new THREE.Path(), 0, 0, 0.25, 0.35, 0.11));
    const ringGeo = new THREE.ExtrudeGeometry(ring, { depth: 0.03, bevelEnabled: false, curveSegments: 8 });
    for (const c of centers) add(ringGeo, frameMat, WALL, WIN_Y, -c).rotation.y = Math.PI / 2;
    // 上方置物櫃、天花板、地板、另一側艙壁
    box(0.34, 0.24, 11, binMat, WALL + 0.17, 0.74, -2.5);
    box(0.5, 0.3, 11, binMat, 1.35, 0.72, -2.5);
    box(3.2, 0.04, 11, mat(0xf1efe9), 1.0, 1.04, -2.5);
    box(3.2, 0.04, 11, floorMat, 1.0, -1.17, -2.5);
    box(0.04, 2.3, 11, wallMat, 2.55, -0.1, -2.5);
    // 座椅：前面幾排看得到椅背和螢幕；自己這排看得到隔壁座
    const screenMat = new THREE.MeshBasicMaterial({ color: 0x1f6fa8 }), screens = [];
    const cols = [-0.24, 0.26, 0.76, 1.8, 2.3];
    for (let row = 1; row <= 7; row++) for (const x of cols) {
      const z = -row * 0.82 - 0.05;
      box(0.44, 0.66, 0.1, seatMat, x, -0.5, z);
      box(0.34, 0.2, 0.13, headMat, x, -0.08, z + 0.005);
      box(0.24, 0.09, 0.005, coverMat, x, -0.04, z + 0.074);
      if (row < 4) { screens.push(add(new THREE.PlaneGeometry(0.24, 0.15), screenMat, x, -0.36, z + 0.056)); box(0.3, 0.12, 0.02, armMat, x, -0.66, z + 0.06); }
    }
    for (const x of [0.26, 0.76]) { box(0.44, 0.1, 0.42, seatMat, x, -0.78, -0.02); box(0.05, 0.05, 0.4, armMat, x - 0.25, -0.56, -0.02); }
    box(0.05, 0.05, 0.4, armMat, -0.45, -0.56, -0.02);
    // 安全帶指示燈
    const sign = new THREE.MeshBasicMaterial({ color: 0x444444 });
    add(new THREE.PlaneGeometry(0.16, 0.07), sign, 0.2, 0.6, -1.2).rotation.x = 0.5;
    box(0.2, 0.1, 0.02, mat(0x555a62), 0.2, 0.6, -1.22);

    // dim 傍晚或夜間、belt 安全帶燈亮
    function update(env, belt) {
      const night = env && env.night, dim = env && env.dim;
      hemi.intensity = night ? 0.28 : dim ? 0.6 : 0.95;
      hemi.color.setHex(night ? 0x8fa6d8 : 0xffffff);
      lamp.intensity = night ? 0.5 : 0.3;
      screenMat.color.setHex(night ? 0x17537f : 0x1f6fa8);
      sign.color.setHex(belt ? 0xffb020 : 0x3a3a3a);
    }
    return { scene, camera, update };
  }

  // 靠窗座位在機身上的位置（相對飛機原點：往前、往右、往上，公尺）
  const ATR = { R: 1.35, y: 2.15, noseZ: -11.8, wing: { root: [0, 10.6, 2.6] } };
  function seat(key) {
    const S = g.Models.SPECS[key] || ATR, d = S.wing.root[1] + S.wing.root[2] * 0.95;
    return { fwd: -(S.noseZ + d), right: -(S.R - 0.55), up: S.y + (S.R > 3 ? -0.3 : 0.3) };
  }

  g.Cabin = { create, seat };
})(window);
