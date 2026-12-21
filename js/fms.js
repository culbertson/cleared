// 飛行電腦（MCDU／CDU）：用畫面上的鍵盤輸入，不會叫出手機鍵盤
(function (g) {
  const Fms = {
    create(ctx) {
      const { el, btn, toast } = ctx;
      let page = 'RTE', pad = '';
      const redraw = () => ctx.redraw(true);
      const key = (label, fn, cls) => btn(label, () => { fn(); redraw(); }, cls || '');
      const row = (label, value, fn) => el('div', { className: 'frow' }, el('span', null, label), key(String(value), fn, 'fval'));
      const num = (min, max, what) => {
        const v = Number(pad);
        if (!pad || !Number.isFinite(v) || v < min || v > max) { toast(`先用鍵盤打 ${what}（${min}～${max}），再點這一欄`, 2.5); return null; }
        pad = ''; return v;
      };

      // 改航路：直飛某點、刪掉、在某點前面插入
      function route(G, nodes) {
        const s = G.s, nav = G.atc.nav, plan = nav.plan;
        nodes.push(el('div', { className: 'fnote' }, '打航點名稱後按「插」＝插在那一點前面；「直」＝直飛'));
        const list = el('div', { className: 'flist' });
        for (let i = Math.max(1, nav.wp); i < plan.length; i++) {
          const w = plan[i], last = i === plan.length - 1;
          list.append(el('div', { className: 'frow' },
            el('span', null, `${i === nav.wp ? '▶ ' : ''}${w.name}${w.alt ? '　' + (w.alt > 14000 ? 'FL' + Math.round(w.alt / 100) : w.alt + 'ft') : ''}`),
            key('直', () => { nav.wp = i; nav.from = { e: s.e, n: s.n }; toast(`直飛 ${w.name}（記得先跟管制申請）`, 2.5); }),
            key('插', () => {
              const name = pad.toUpperCase(), fix = Nav.fix(name, s);
              if (!fix) return toast(pad ? `資料庫裡沒有 ${name}` : '先用鍵盤打航點名稱', 2.5);
              plan.splice(i, 0, { name, ...fix, alt: w.alt }); pad = '';
            }),
            key('✕', () => { if (last || w.term) return toast('跑道和進場的點不能刪', 2); plan.splice(i, 1); })));
        }
        nodes.push(list);
      }

      function perf(G, nodes) {
        const s = G.s, atc = G.atc, L = G.load;
        if (!G.jet) return nodes.push(el('p', { className: 'muted' }, '教練機沒有飛行電腦。'));
        const r = Nav.runway(G.o.dep, atc.depRwy), sheet = L ? L.zfw + L.pax * 95 + L.cargo - L.base : s.type.zfw;
        // 跟真機一樣：電腦用你打進去的零油重量算速度，打錯就算錯
        const mass = Math.round(((s.zfwFms ? s.zfwFms * 1000 : sheet) + Math.max(s.fuel, L ? L.fuelTarget : 0)) / 100) * 100;
        const p = Takeoff.best(s.type.id, { ...Takeoff.forRunway(r, G.wx, s.wet), elev: G.wx.elev, mass });
        const oat = G.wx.oat, k = G.flex ? 1 - Math.min(0.25, (G.flex - oat) * 0.006) : 1, need = Math.round(p.required / Math.pow(k, 1.5));
        nodes.push(el('div', { className: 'fnote' }, `${atc.depRwy} 跑道 ${Math.round(r.len)} m・起飛重量 ${(mass / 1000).toFixed(1)} t`));
        nodes.push(row('ZFW 零油重量（t）', s.zfwFms ? s.zfwFms.toFixed(1) : `□□□.□（配載單 ${(sheet / 1000).toFixed(1)}）`, () => {
          const v = pad ? num(Math.round(s.type.zfw * 0.0005), Math.round(s.type.mtow / 1000), 'ZFW（噸）') : +(sheet / 1000).toFixed(1); if (v !== null) s.zfwFms = v;
        }));
        if (s.zfwFms && Math.abs(s.zfwFms * 1000 - sheet) > 1000) nodes.push(el('div', { className: 'fnote bad' }, `跟配載單差 ${Math.abs(s.zfwFms - sheet / 1000).toFixed(1)} t，V 速度會算錯！`));
        const speed = (label, name, calc) => row(label, s[name] ? Math.round(s[name]) : `□□□（算出 ${Math.round(calc)}）`, () => {
          const v = pad ? num(90, 220, label) : Math.round(calc); if (v === null) return;
          s[name] = v; if (name === 'v1') s.v1bal = v;
        });
        nodes.push(speed('V1', 'v1', p.v1), speed('VR', 'vr', p.vr), speed('V2', 'v2', p.v2));
        nodes.push(row('FLEX 溫度', G.flex ? `${G.flex}°C（推力 ${Math.round(k * 100)}%）` : `TOGA 全推力（外溫 ${oat}°C）`, () => {
          if (!pad) { G.flex = 0; s.flexK = 0; return; }
          const v = num(oat + 1, 70, 'FLEX 溫度'); if (v === null) return;
          if (s.wet && v > oat + 25) return toast('濕跑道不能減這麼多', 2.5);
          G.flex = v; s.flexK = 1 - Math.min(0.25, (v - oat) * 0.006);
        }));
        nodes.push(el('div', { className: 'fnote' + (need > r.len ? ' bad' : '') }, `起飛需要約 ${need} m${need > r.len ? '，超過跑道長度！' : ''}`));
        nodes.push(row('自動煞車', ['RTO', 'OFF', '1', '2', '3', 'MAX'][(s.abrake || 0) + 1], () => { s.abrake = (((s.abrake || 0) + 2) % 6) - 1; }));
        nodes.push(row('前輪轉向把手', s.tiller ? '使用中（低速急轉彎）' : '腳舵', () => { s.tiller = !s.tiller; }));
      }

      function vnav(G, nodes) {
        const s = G.s, ap = s.ap;
        if (!G.jet) return nodes.push(el('p', { className: 'muted' }, '教練機沒有 VNAV。'));
        nodes.push(row('VNAV', ap.vnav ? 'ON' : 'OFF', () => { ap.vnav = !ap.vnav; }));
        nodes.push(row('高度窗（下限／上限）', `${ap.alt} ft`, () => { const v = num(1000, 43000, '高度'); if (v !== null) ap.alt = Math.round(v / 100) * 100; }));
        nodes.push(row('巡航高度', 'FL' + Math.round(Math.max(...G.atc.nav.plan.map(w => w.alt || 0)) / 100), () => {
          const v = num(100, 430, '飛行高度層 FL'); if (v === null) return;
          for (const w of G.atc.nav.plan) if (w.alt > 15000) w.alt = v * 100;
          toast('巡航高度已改；爬升、下降仍要管制許可', 2.5);
        }));
        nodes.push(el('div', { className: 'fnote' }, s.tod > 0 ? `下降點 T/D 還有 ${Math.round(s.tod)} 浬` : ap.vnav ? '把高度窗轉低後，到下降點會自己沿 3 度下降' : '開啟後按 3 度剖面管理下降'));
      }

      function keypad() {
        const keys = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890.'.split('');
        return el('div', { className: 'fpad' },
          el('div', { className: 'fscratch' }, el('b', null, pad || '—'), key('⌫', () => { pad = pad.slice(0, -1); }), key('CLR', () => { pad = ''; })),
          el('div', { className: 'fkeys' }, ...keys.map(c => key(c, () => { if (pad.length < 7) pad += c; }))));
      }

      function build(G) {
        const nodes = [el('h3', null, '飛行電腦 FMS'), el('div', { className: 'ftabs' }, ...[['RTE', '航路'], ['PERF', '性能'], ['VNAV', 'VNAV']].map(([k, t]) => key(t, () => { page = k; }, page === k ? 'on' : '')))];
        const body = el('div', { className: 'fbody' });
        const list = [];
        (page === 'RTE' ? route : page === 'PERF' ? perf : vnav)(G, list);
        body.append(...list);
        nodes.push(el('div', { className: 'fms' }, body, keypad()));
        const s = G.s;
        return { nodes, cls: 'wide', key: ['fms', page, pad, G.atc.nav.wp, G.atc.nav.plan.length, s.v1, s.vr, s.v2, s.zfwFms, G.flex, s.abrake, s.tiller, s.ap.vnav, s.ap.alt, Math.round(s.tod || 0), Math.round(s.fuel / 500), G.load && G.load.pax].join() };
      }
      return { build };
    }
  };
  g.Fms = Fms;
})(typeof window !== 'undefined' ? window : globalThis);
