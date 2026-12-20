// 暫停選單：起降／時間／飛機／天候／故障／控制／音效
(function (g) {
  const TABS = [['pos', '起降'], ['time', '日期／時間'], ['plane', '飛機'], ['wx', '天候'], ['fail', '故障'], ['ctl', '控制'], ['snd', '音效']];
  const FAILS = [['eng1', '引擎 1 失效'], ['eng2', '引擎 2 失效'], ['fire', '引擎 1 起火'], ['gear', '起落架卡住'], ['flaps', '襟翼卡住'], ['decomp', '客艙失壓'], ['hyd', '液壓故障（煞車變差）'], ['bird', '鳥擊']];
  const LIGHT = { day: 1, dawn: 0.75, dusk: 0.6, night: 0.28 }, CLOCK = { dawn: 6, day: 10, dusk: 17.6, night: 21 };

  // 讓故障真的作用在飛機上
  function fail(G, id, on) {
    const s = G.s, en = s.engine;
    s.fail = s.fail || {};
    if (id === 'bird') { if (on) { fail(G, 'eng2', true); s.fail.bird = true; } else { s.fail.bird = false; fail(G, 'eng2', false); } return; }
    if (id === 'fire') { s.fire = on ? 1 : 0; s.fail.fire = on; return; }
    s.fail[id] = on;
    if (id === 'eng1' || id === 'eng2') {
      if (on) en[id] = false; else if (!s.onGround || en.eng1 || en.eng2) en[id] = true;
      en.running = en.eng1 || en.eng2;
    }
  }

  function create(ctx) {
    const { el, btn, toast } = ctx;
    let tab = 'pos';
    const $ = id => document.getElementById(id);

    function row(label, list) {
      return el('div', { className: 'prow' }, el('span', null, label), el('div', null, ...list.map(([text, on, fn]) => btn(text, () => { fn(); show(); }, on ? 'on' : ''))));
    }
    const big = (text, sub, fn) => { const b = btn(text, fn, 'pbig'); b.append(el('small', null, sub)); return b; };
    const info = (a, b) => el('div', { className: 'pstat' }, el('span', null, a), el('b', null, String(b)));

    const PAGE = {
      pos(G) {
        if (!G.jet) return [el('div', { className: 'pbigs' },
          big('停機位起飛', '從停機坪開始', () => ctx.restart({ tstart: 'apron' })),
          big('跑道起飛', '直接在跑道頭', () => ctx.restart({ tstart: 'runway' })),
          big('降落', '五邊練習', () => ctx.restart({ tstart: 'final' })))];
        const list = [
          big('跑道起飛', `${G.o.dep} 跑道頭`, () => ctx.restart({ start: 'runway' })),
          big('登機門起飛', `${G.o.dep} 停機位 ${G.atc.depStand.ref}`, () => ctx.restart({ start: 'gate' })),
          big('降落', `${G.o.arr} 進場（20 浬）`, () => ctx.restart({ start: 'approach' })),
          big('短場降落', `${G.o.arr} 五邊 8 浬`, () => ctx.restart({ start: 'short' })),
          big('巡航中', '航程中段', () => ctx.restart({ start: 'cruise' }))];
        const plan = G.atc.nav.plan, s = G.s;
        const nodes = [el('div', { className: 'pbigs' }, ...list)];
        nodes.push(info('目前位置', `${Math.round(s.h * 3.28084)} ft・下一點 ${plan[G.atc.nav.wp] ? plan[G.atc.nav.wp].name : '—'}`));
        if (!s.onGround) nodes.push(el('div', { className: 'btnrow' }, btn('跳到下一個航點前 3 浬', () => {
          const w = plan[G.atc.nav.wp]; if (!w) return toast('沒有下一個航點了', 2);
          const d = Nav.dist(s, w); if (d < 4 * Nav.NM) return toast('已經很接近下一個航點', 2);
          const p = Nav.off(w, Nav.brg(w, s), 3 * Nav.NM), h = Nav.brg(p, w), v = Math.hypot(s.v.x, s.v.y), r = h * Math.PI / 180;
          G.t += (d - 3 * Nav.NM) / Math.max(v, 60);
          if (G.jet) s.fuel = Math.max(200, s.fuel - (s.ff[0] + s.ff[1]) * (d - 3 * Nav.NM) / Math.max(v, 60));
          Object.assign(s, Flight.basis(h), { e: p.e, n: p.n, v: { x: Math.sin(r) * v, y: Math.cos(r) * v, z: 0 } });
          ctx.resume(); toast(`已跳到 ${w.name} 前 3 浬`, 3);
        })));
        return nodes;
      },
      time(G) {
        return [row('時段', [['dawn', '清晨'], ['day', '白天'], ['dusk', '黃昏'], ['night', '夜晚']].map(([k, zh]) => [zh, G.env.tod === k, () => {
          G.env.tod = k; G.light = LIGHT[k] * (G.env.sky === 'clear' ? 1 : 0.85); G.clock0 = CLOCK[k] * 3600 - G.t;
        }])), info('目前時刻', (() => { const c = ((G.clock0 + G.t) % 86400 + 86400) % 86400; return `${String(Math.floor(c / 3600)).padStart(2, '0')}:${String(Math.floor(c / 60) % 60).padStart(2, '0')}`; })())];
      },
      plane(G) {
        const s = G.s, T = s.type, nodes = [info('機型', G.jet ? T.name || T.id : '藍鵲 FT-1'), info('燃油', `${Math.round(s.fuel).toLocaleString()} ${G.jet ? 'kg' : 'L'}`)];
        if (G.jet) nodes.push(info('目前重量', `${Math.round(s.mass || T.zfw + s.fuel).toLocaleString()} kg`), info('最大起飛重量', `${T.mtow.toLocaleString()} kg`), info('翼展／長度', `${T.span} m ／ ${T.length} m`));
        nodes.push(el('div', { className: 'btnrow' }, btn('換機型／改航線', () => ctx.setup(G.jet ? 'jet' : 'FT1')), btn('看航圖', () => ctx.charts())));
        return nodes;
      },
      wx(G) {
        const w = G.wx.wind, kt = k => [`${k} kt`, Math.round(w.kt) === k, () => { w.kt = k; }];
        return [
          row('天空', [['clear', '晴'], ['cloud', '多雲'], ['rain', '下雨'], ['fog', '濃霧']].map(([k, zh]) => [zh, G.env.sky === k, () => { G.env.sky = k; G.s.wet = k === 'rain'; G.light = LIGHT[G.env.tod] * (k === 'clear' ? 1 : 0.85); }])),
          row('風速', [kt(0), kt(5), kt(10), kt(18), kt(28)]),
          row('風向', [[`${String(Math.round(w.from)).padStart(3, '0')}°`, true, () => { }], ['−30°', false, () => { w.from = (w.from + 330) % 360 || 360; }], ['＋30°', false, () => { w.from = (w.from + 30) % 360 || 360; }]]),
          info('高度撥定 QNH', G.wx.qnh)];
      },
      fail(G) {
        const s = G.s, f = s.fail || {};
        const list = G.jet ? FAILS : FAILS.filter(([k]) => ['eng1', 'flaps'].includes(k));
        const nodes = [el('div', { className: 'pfails' }, ...list.map(([k, zh]) => btn(`${G.jet ? zh : k === 'eng1' ? '引擎失效' : zh}：${f[k] ? '故障' : '正常'}`, () => { fail(G, k, !f[k]); if (!G.jet && k === 'eng1' && !f[k]) G.s.engine.running = false; show(); }, f[k] ? 'on' : '')))];
        nodes.push(el('p', { className: 'muted' }, '打開後按「繼續」就會發生。空中出狀況用 COMMS 宣告緊急狀況（Mayday）。'));
        return nodes;
      },
      ctl(G) {
        const p = ctx.prefs, sens = p.sens || 1;
        return [
          row('搖桿靈敏度', [[0.6, '低'], [1, '中'], [1.4, '高']].map(([v, zh]) => [zh, sens === v, () => { p.sens = v; ctx.savePrefs(); }])),
          row('方向舵滑桿', [['自動', G.rud === null, () => { G.rud = null; }], ['一直顯示', G.rud === true, () => { G.rud = true; }], ['隱藏', G.rud === false, () => { G.rud = false; }]]),
          row('自動滑行', [['開', G.autoTaxi, () => { G.autoTaxi = true; }], ['關', !G.autoTaxi, () => { G.autoTaxi = false; }]]),
          row('跟隨塔台指令', [['開', G.apFollow, () => { G.apFollow = true; }], ['關', !G.apFollow, () => { G.apFollow = false; }]]),
          row('鏡頭晃動', [['開', p.shake !== false, () => { p.shake = true; ctx.savePrefs(); }], ['關', p.shake === false, () => { p.shake = false; ctx.savePrefs(); }]]),
          row('即時陰影', [['開', p.shadow !== false, () => { p.shadow = true; ctx.savePrefs(); }], ['關（省電）', p.shadow === false, () => { p.shadow = false; ctx.savePrefs(); }]]),
          row('手把／手機震動', [['開', p.buzz !== false, () => { p.buzz = true; ctx.savePrefs(); }], ['關', p.buzz === false, () => { p.buzz = false; ctx.savePrefs(); }]]),
          el('p', { className: 'muted' }, '藍牙手把：左桿操縱、右桿左右是方向舵、LT／RT 收推油門、十字鍵上下配平，A 煞車、B 擾流板、X 起落架、Y 視角、LB／RB 收放襟翼、Start 暫停。iPhone 的瀏覽器不支援震動。'),
          el('p', { className: 'muted' }, '不用傾斜手機：左下搖桿控制俯仰與滾轉，右下滑桿是方向舵／鼻輪。')];
      },
      snd() {
        const p = ctx.prefs, onoff = (label, v, set) => row(label, [['開', v, () => { set(true); ctx.savePrefs(); }], ['關', !v, () => { set(false); ctx.savePrefs(); }]]);
        return [onoff('音效', p.sfx !== false, v => { p.sfx = v; }), onoff('塔台語音', p.voice, v => { p.voice = v; }), onoff('中文字幕', p.zh, v => { p.zh = v; ctx.redrawRadio(); })];
      }
    };

    function show() {
      const G = ctx.G(); if (!G) return;
      const box = $('pause').firstElementChild;
      box.innerHTML = '';
      box.append(el('div', { className: 'pmenu' },
        el('div', { className: 'pside' }, ...TABS.map(([k, zh]) => btn(zh, () => { tab = k; show(); }, tab === k ? 'on' : ''))),
        el('div', { className: 'pbody' }, el('h2', null, TABS.find(t => t[0] === tab)[1]), ...PAGE[tab](G))),
        el('div', { className: 'pfoot' }, btn('離開', ctx.leave), btn('結束並講評', () => { $('pause').style.display = 'none'; ctx.finish(); }), btn('看重播', ctx.replay), btn('重新開始', () => ctx.restart({})), btn('繼續 ▶', ctx.resume, 'go')));
      $('pause').style.display = 'block';
    }
    return { show };
  }

  g.Pause = { create, fail };
})(window);
