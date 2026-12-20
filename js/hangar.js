// 選飛機畫面：3D 縮圖卡片、規格表、塗裝、起飛前故障設定
(function (g) {
  // 玩家可選的塗裝（航空公司都是虛構的）
  const LIVERIES = [
    { id: 'magpie', name: '藍鵲航空', color: 0x0f766e },
    { id: 'ocean', name: '深海藍', color: 0x123f7a },
    { id: 'sakura', name: '山櫻紅', color: 0xb03052 },
    { id: 'sunset', name: '夕照橙', color: 0xd2691e },
    { id: 'night', name: '夜幕紫', color: 0x4b2e83 },
    { id: 'carbon', name: '石墨黑', color: 0x2b313a },
    { id: 'alishan', name: '阿里山綠', color: 0x2f6b3a },
    { id: 'sunmoon', name: '日月潭青', color: 0x1797a6 },
    { id: 'lantern', name: '天燈紅', color: 0xc8321f },
    { id: 'pineapple', name: '鳳梨黃', color: 0xd9a400 },
    { id: 'taroko', name: '太魯閣灰', color: 0x66737f },
    { id: 'rose', name: '玫瑰金', color: 0xb97a74 }
  ];
  // id 也可以直接是 '#rrggbb'（自訂色）
  const colorOf = id => /^#[0-9a-f]{6}$/i.test(id || '') ? parseInt(id.slice(1), 16) : (LIVERIES.find(l => l.id === id) || LIVERIES[0]).color;

  // 公開規格的約略值：航程（海里）、巡航（節）、貨艙（噸）
  const SPEC = {
    A21N: { range: 4000, kts: 447, cargo: 18, cls: 'short' }, B738: { range: 2935, kts: 453, cargo: 20, cls: 'short' },
    A339: { range: 7200, kts: 470, cargo: 45, cls: 'long' }, A359: { range: 8100, kts: 488, cargo: 53, cls: 'long' },
    B789: { range: 7635, kts: 488, cargo: 50, cls: 'long' }, B77W: { range: 7370, kts: 482, cargo: 68, cls: 'long' },
    A388: { range: 8000, kts: 488, cargo: 66, cls: 'long' }, B748: { range: 7730, kts: 490, cargo: 60, cls: 'long' },
    A20N: { range: 3500, kts: 447, cargo: 16, cls: 'short' }, B38M: { range: 3550, kts: 453, cargo: 20, cls: 'short' },
    A333: { range: 6350, kts: 470, cargo: 45, cls: 'long' }, A35K: { range: 8700, kts: 488, cargo: 60, cls: 'long' }, B78X: { range: 6430, kts: 488, cargo: 57, cls: 'long' },
    AT76: { range: 825, kts: 276, cargo: 2, cls: 'prop' }, FT1: { range: 500, kts: 110, cargo: 0.1, cls: 'prop' }
  };
  const FILTERS = [['all', '全部'], ['short', '中短程'], ['long', '長程廣體'], ['prop', '螺旋槳'], ['fav', '★ 最愛']];
  const FAILS = [['eng', '單發動機失效'], ['fire', '發動機起火'], ['gear', '起落架卡住'], ['flaps', '襟翼卡住'], ['hyd', '液壓故障'], ['bird', '鳥擊']];

  const thumbs = new Map();
  let renderer = null;
  function render(id, color, w, h, angle) {
    const key = [id, color, w, angle || 0].join();
    if (thumbs.has(key)) return thumbs.get(key);
    let url = '';
    try {
      if (!renderer) renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setSize(w, h, false); renderer.outputEncoding = THREE.sRGBEncoding;
      const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, w / h, 1, 2000);
      scene.add(new THREE.HemisphereLight(0xdfeeff, 0x55606c, 0.85));
      const sun = new THREE.DirectionalLight(0xffffff, 0.85); sun.position.set(-3, 4, -2); scene.add(sun);
      const m = Models.make(id === 'FT1' ? 'trainer' : id, id === 'FT1' ? 0x1f5fbf : color, true);
      Models.animate(m, { flap: 0, spoiler: 0, aileron: 0, elevator: 0, rudder: 0, gear: true, reverse: false, ground: true, rpm1: 0, rpm2: 0, t: 0, beacon: false, strobe: false, land: false, taxi: false, nav: false }, 0.1);
      scene.add(m);
      const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
      const span = Math.max(size.x, size.z), dist = span * (angle ? 1.5 : 1.38), a = angle || -0.9;
      cam.position.set(mid.x + Math.sin(a) * dist, mid.y + dist * 0.24, mid.z - Math.cos(a) * dist);
      cam.lookAt(mid);
      renderer.render(scene, cam);
      url = renderer.domElement.toDataURL('image/png');
    } catch (e) { url = ''; }
    thumbs.set(key, url);
    return url;
  }

  function create(ctx) {
    const { el, btn, store } = ctx;
    const root = () => document.getElementById('hangar');
    const fav = new Set(store.get('cleared.fav', []));
    let tab = 'plane', filter = 'all', sel = '';
    const all = () => [...Object.values(Aircraft.AIRLINERS).map(t => ({ id: t.id, name: t.name })), { id: 'FT1', name: '藍鵲 FT-1' }];

    function open() { const o = ctx.opt(); sel = o.type === 'FT1' ? 'FT1' : o.plane; tab = 'plane'; root().style.display = 'flex'; draw(); }
    const close = () => { root().style.display = 'none'; };

    function specs(id) {
      const s = SPEC[id], T = id === 'FT1' ? null : Flight.TYPES[id], hrs = s.range / s.kts;
      return [['翼展', T ? `${T.span} m` : '11 m'], ['長度', T ? `${T.length} m` : '8.3 m'], ['高度', T ? `${T.height} m` : '2.7 m'], ['巡航速度', `${s.kts} kts`],
        ['最高載客量', T ? `${Panels.PAXMAX[id]}` : '4'], ['貨運量', `${s.cargo} t`], ['航程', `${s.range.toLocaleString()} nm`], ['滯空時間', `${Math.floor(hrs)}:${String(Math.round(hrs % 1 * 60)).padStart(2, '0')}`],
        ['引擎', T ? `${T.quad ? 4 : 2} × ${T.engine.name}` : '1 × 活塞 180 hp'], ['最大起飛重量', T ? `${Math.round(T.mtow / 100) / 10} t` : '1.1 t']];
    }

    function draw() {
      const o = ctx.opt(), color = colorOf(o.livery);
      const list = all().filter(a => filter === 'all' || (filter === 'fav' ? fav.has(a.id) : SPEC[a.id].cls === filter));
      const tabs = el('div', { className: 'gtabs' }, ...[['plane', '飛機'], ['livery', '塗裝'], ['fail', '故障']].map(([k, t]) => btn(t, () => { tab = k; draw(); }, tab === k ? 'on' : '')));
      let left;
      if (tab === 'plane') {
        left = el('div', { className: 'gleft' },
          el('div', { className: 'gfilters' }, ...FILTERS.map(([k, t]) => btn(t, () => { filter = k; draw(); }, filter === k ? 'on' : ''))),
          el('div', { className: 'gcards' }, ...list.map(a => {
            const card = el('button', { type: 'button', className: 'gcard' + (sel === a.id ? ' on' : ''), onclick: () => { sel = a.id; draw(); } },
              el('img', { src: render(a.id, color, 300, 150), alt: '' }), el('b', null, a.name));
            card.append(el('span', { className: 'star' + (fav.has(a.id) ? ' on' : ''), onclick: ev => { ev.stopPropagation(); fav.has(a.id) ? fav.delete(a.id) : fav.add(a.id); store.set('cleared.fav', [...fav]); draw(); } }, '★'));
            return card;
          }), list.length ? null : el('p', { className: 'muted' }, '這個分類還沒有飛機（點卡片右上角的 ★ 加入最愛）')));
      } else if (tab === 'livery') {
        left = el('div', { className: 'gleft' }, el('div', { className: 'gcards' }, ...(sel === 'FT1' ? [el('p', { className: 'muted' }, '教練機使用飛行學校塗裝。')] : LIVERIES.map(l => el('button', { type: 'button', className: 'gcard' + (color === l.color ? ' on' : ''), onclick: () => { ctx.set('livery', l.id); draw(); } },
          el('img', { src: render(sel, l.color, 300, 150), alt: '' }), el('b', null, l.name)))),
          ...(sel === 'FT1' ? [] : [el('label', { className: 'gcustom' }, el('span', null, '自訂顏色'), el('input', { type: 'color', value: '#' + color.toString(16).padStart(6, '0'), onchange: e => { ctx.set('livery', e.target.value); draw(); } }))])));
      } else {
        const chosen = new Set(o.fails || []);
        left = el('div', { className: 'gleft' }, el('p', { className: 'muted' }, '勾選的故障會在起飛後的某個時間發生（不知道什麼時候）。'),
          el('div', { className: 'pfails' }, ...FAILS.map(([k, t]) => btn(t, () => { chosen.has(k) ? chosen.delete(k) : chosen.add(k); ctx.set('fails', [...chosen]); draw(); }, chosen.has(k) ? 'on' : ''))));
      }
      const name = all().find(a => a.id === sel).name;
      const right = el('div', { className: 'gright' },
        el('div', { className: 'gbig' }, el('img', { src: render(sel, color, 720, 360, -1.15), alt: name }), el('b', null, name)),
        el('div', { className: 'spec' }, ...specs(sel).map(([k, v]) => el('div', null, el('span', null, k), el('b', null, v)))));
      root().replaceChildren(
        el('div', { className: 'gcols' }, el('div', { className: 'gwrap' }, tabs, left), right),
        el('div', { className: 'botbar' }, btn('◀ 返回', () => { close(); ctx.back(); }, 'nav'), el('div', { id: 'gsum' }, name), btn('確定 ▶', () => { close(); ctx.done(sel); }, 'nav')));
    }
    return { open, close };
  }

  g.Hangar = { create, LIVERIES, colorOf, render, FAILS };
})(window);
