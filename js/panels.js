// 飛行中的彈出面板：地勤、飛機系統、檢查表、襟翼／擾流板、配平、自駕、鏡頭
(function (g) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const PAXMAX = { A20N: 194, B38M: 189, A333: 440, A35K: 480, B78X: 440, A388: 525, B748: 467, A21N: 244, B738: 189, A339: 440, A359: 440, B789: 420, B77W: 550, AT76: 72 };
  const HOLD = { A20N: 16000, B38M: 20000, A333: 45000, A35K: 60000, B78X: 57000, A388: 66000, B748: 60000, A21N: 18000, B738: 20000, A339: 45000, A359: 53000, B789: 50000, B77W: 68000, AT76: 1800 }; // 貨艙上限 kg
  const LIGHTS = [['cockpit', '駕駛艙燈'], ['nav', '航行燈'], ['beacon', '防撞紅燈'], ['dome', '頂燈'], ['landing', '落地燈'], ['strobe', '頻閃燈'], ['cabin', '客艙燈'], ['taxi', '滑行燈'], ['logo', '尾翼燈']];
  const VIEWS = [['chase', '外部'], ['cockpit', '駕駛艙'], ['cabin', '客艙'], ['wing', '機翼'], ['tail', '尾翼'], ['gear', '起落架'], ['tower', '塔台'], ['flyby', '跑道旁'], ['walk', '下機走動']];

  // ---- 開局時的旅客與貨物 ----
  function initLoad(G) {
    const s = G.s, id = s.type.id;
    if (!G.jet) return;
    const jb = G.o.job, atGate = G.o.start === 'gate';
    // 機型表裡的重量是含 80% 客、40% 貨的預設酬載；從登機門開始時什麼都沒裝，由玩家自己裝
    const defPax = Math.round(PAXMAX[id] * 0.8), defCargo = Math.round(HOLD[id] * 0.4 / 100) * 100;
    const pax = atGate ? 0 : jb ? jb.pax : defPax, cargo = atGate ? 0 : jb ? jb.cargo : defCargo;
    if (atGate) s.fuel = 0;
    G.load = { pax, cargo, meals: atGate ? 0 : pax + 8, boarded: pax, stowed: cargo, fuelTarget: Math.round(s.fuel), zfw: s.type.zfw, base: defPax * 95 + defCargo, job: jb || null };
    weighLoad(G);
  }
  // 簽派／地勤：沒加夠油、人貨還沒上完就不放行後推（回傳 null 代表可以）
  function dispatchHold(G) {
    const L = G.load, s = G.s;
    if (!G.jet || !L || !G.atc.nav) return null;
    const T = s.type, nm = Nav.planLength(G.atc.nav.plan) / Nav.NM, need = Math.round((nm * T.burnNm + T.reserve * 0.5) / 100) * 100, t = v => (v / 1000).toFixed(1);
    if (s.fuel < need - 50) return { en: `fuel on board ${t(s.fuel)} tonnes is below the minimum for this flight, ${t(need)} required.`, zh: `油量不足：機上 ${t(s.fuel)} t，這趟至少要 ${t(need)} t（到地勤「裝載」加油）。` };
    if (s.fuel < L.fuelTarget - 50) return { en: 'fueling is not complete.', zh: '加油還沒完成。' };
    if (L.boarded < L.pax - 0.5 || L.stowed < L.cargo - 50) return { en: 'boarding and loading are not complete.', zh: '旅客或貨物還沒上完。' };
    return null;
  }
  function weighLoad(G) {
    const L = G.load;
    G.s.type.zfw = L.zfw + L.boarded * 95 + L.stowed - L.base;
  }
  // 登機、裝貨、加油要時間，車和門到位才會動
  function loading(G, ground, dt) {
    if (!G.jet || !G.load) return;
    const L = G.load, s = G.s, parked = s.onGround && Math.hypot(s.v.x, s.v.y) < 0.3;
    if (!parked) return;
    const leaving = G.atc.stage === 'done';
    if (ground.want.pax && ground.ready('pax')) L.boarded = leaving ? Math.max(0, L.boarded - 8 * dt) : Math.min(L.pax, L.boarded + 6 * dt);
    if (ground.want.cargo && ground.ready('cargo')) L.stowed = leaving ? Math.max(0, L.stowed - 600 * dt) : Math.min(L.cargo, L.stowed + 400 * dt);
    if (ground.want.fuel && ground.ready('fuel') && s.fuel < L.fuelTarget) s.fuel = Math.min(L.fuelTarget, s.fuel + 90 * dt);
    weighLoad(G);
  }

  // ---- 燈光：沒有手動動過就照一般操作自動開關 ----
  function lightsNow(G) {
    const s = G.s, e = s.engine, power = !!(e.master && (!G.jet || e.avionics));
    if (!power) return { cockpit: false, nav: false, beacon: false, dome: false, landing: false, strobe: false, cabin: false, taxi: false, logo: false };
    if (G.lights) return { ...G.lights, beacon: e.beacon };
    const gs = Math.hypot(s.v.x, s.v.y), night = G.env.tod === 'night' || G.env.tod === 'dusk';
    return { cockpit: false, dome: false, nav: true, beacon: e.beacon, strobe: !s.onGround, landing: !s.onGround ? s.h < 3000 : s.throttle > 0.5, cabin: night, taxi: s.onGround && gs > 2, logo: night };
  }

  // ＋／− 按一下加減 1；按住不放連續加，按越久越快。畫面重畫會換掉按鈕，所以計時器放外面
  let held = null;
  function release() {
    if (!held) return;
    clearTimeout(held.timer); if (held.n) held.quiet = Date.now() + 350;
    lastHold = held; held = null;
  }
  let lastHold = null;
  if (typeof addEventListener !== 'undefined') { addEventListener('pointerup', release); addEventListener('pointercancel', release); }
  function repeatable(node, step) {
    node.addEventListener('pointerdown', e => {
      release();
      const h = held = { n: 0, x: e.clientX, y: e.clientY, quiet: 0 };
      const tick = () => { h.n++; step(h.n > 30 ? 10 : 1); h.timer = setTimeout(tick, h.n > 8 ? 60 : 130); };
      h.timer = setTimeout(tick, 420);
      node.addEventListener('pointermove', m => { if (held === h && Math.hypot(m.clientX - h.x, m.clientY - h.y) > 8) release(); });
    });
    // 按鈕被重畫換掉之後，放開的事件只會送到舊按鈕上
    for (const name of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) node.addEventListener(name, release);
    return node;
  }

  function create(ctx) {
    const { el, btn, toast, world } = ctx;
    const tab = { ground: 'P', sys: 'S' };
    let listPhase = 0, apEdit = '', fireArm = 0;

    const tile = (label, on, fn, cls) => btn(label, () => { fn(); ctx.redraw(true); }, 'pb' + (on ? ' on' : '') + (cls ? ' ' + cls : ''));
    const grid = (...k) => el('div', { className: 'pgrid' }, ...k);
    const head = t => el('h3', null, t);
    const note = t => el('p', { className: 'muted' }, t);
    const stat = (a, b) => el('div', { className: 'pstat' }, el('span', null, a), el('b', null, String(b)));
    const holdBtn = (label, dir, fn) => repeatable(btn(dir < 0 ? '−' : '＋', () => { if (lastHold && Date.now() < lastHold.quiet) return; fn(dir); ctx.redraw(true); }), mult => { fn(dir * mult); ctx.redraw(true); });
    const stepper = (label, value, fn) => el('div', { className: 'pstep' }, el('span', null, label), holdBtn(label, -1, fn), el('b', null, String(value)), holdBtn(label, 1, fn));
    const tabs = (kind, list) => el('div', { className: 'ptabs' }, ...list.map(([k, label]) => btn(k, () => { tab[kind] = k; ctx.redraw(true); }, tab[kind] === k ? 'on' : '')));

    // ---- 起飛／落地性能：這架飛機、這個重量、這條跑道、今天的天氣 ----
    let perfCache = { key: '' };
    function perf(G, nodes, grid) {
      const s = G.s, atc = G.atc;
      if (!G.jet) return nodes.push(note('教練機：松山跑道 2,600 m，起飛滑行只要三百多公尺。'));
      const id = s.type.id, dep = Nav.runway(G.o.dep, atc.depRwy), arr = Nav.runway(G.o.arr, atc.arrRwy), L = G.load;
      // 起飛前用裝載完的預計重量算（跟真實的艙單一樣），起飛後用現在重量
      const planned = L && s.onGround && Math.hypot(s.v.x, s.v.y) < 20 ? L.zfw + L.pax * 95 + L.cargo - L.base + Math.max(s.fuel, L.fuelTarget) : s.mass;
      const mass = Math.round(planned / 100) * 100;
      const key = [id, mass, atc.depRwy, atc.arrRwy, G.wx.oat, s.wet].join();
      if (perfCache.key !== key) {
        const cd = { ...Takeoff.forRunway(dep, G.wx, s.wet), elev: G.wx.elev }, ca = Takeoff.forRunway(arr, G.wx, s.wet);
        const to = Takeoff.best(id, { ...cd, mass });
        const zfw = planned - Math.max(s.fuel, L ? L.fuelTarget : 0), lw = Math.min(planned, zfw + s.type.reserve + 1000);
        perfCache = { key, cd, to, max: Takeoff.maxWeight(id, dep.len, cd), ld: Takeoff.landing(id, { ...ca, mass: Math.min(lw, s.type.mlw) }), lw };
        s.v1bal = to.v1;
      }
      const { to, cd, max, ld, lw } = perfCache, m = v => Math.round(v).toLocaleString();
      nodes.push(note(`${G.wx.oat}°C・QNH ${G.wx.qnh}・${cd.head >= 0 ? '逆風' : '順風'} ${Math.abs(Math.round(cd.head))} kt・${s.wet ? '濕跑道' : '乾跑道'}`));
      nodes.push(stat(`起飛 ${atc.depRwy}`, `${m(dep.len)} m`), stat('預計起飛重量', `${m(mass)} kg`), stat('建議襟翼', to.flaps), stat('V1／VR／V2', `${to.v1}／${to.vr}／${to.v2}`),
        stat(`需要（${to.limit}）`, `${m(to.required)} m`), stat('這條跑道最大起飛重', `${m(max)} kg`));
      nodes.push(note(to.required > dep.len ? '⚠ 超重：跑道不夠長，請減油或減載' : `餘裕 ${m(dep.len - to.required)} m`));
      nodes.push(stat(`落地 ${atc.arrRwy}`, `${m(arr.len)} m`), stat('預計落地重量', `${m(lw)} kg`), stat('Vapp', ld.vapp), stat('實際滑行距離', `${m(ld.actual)} m`), stat('簽派需要', `${m(ld.required)} m`));
      nodes.push(note(lw > s.type.mlw ? '⚠ 超過最大落地重量' : ld.required > arr.len ? '⚠ 落地跑道太短' : '落地跑道足夠'));
      nodes.push(grid(tile('照建議\n放襟翼', false, () => { if (!s.onGround) return toast('起飛前才需要', 2); ctx.setFlaps(s.type.flaps[to.fi]); })));
    }

    // ---- 地勤 ----
    function ground(G) {
      const s = G.s, atc = G.atc, G_ = world.ground, want = G_.want, T = tab.ground, gs = Math.hypot(s.v.x, s.v.y), still = s.onGround && gs < 0.3;
      const names = { P: '後推 PUSHBACK', S: '地面服務', L: '裝載 LOAD', E: '緊急 EMERGENCY', G: '地面模式', F: '性能 PERF' };
      const nodes = [head(names[T]), tabs('ground', [['P', 1], ['S', 2], ['L', 3], ['E', 4], ['G', 5], ['F', 6]])];
      const call = (key, label, on) => tile(label, want[key], () => {
        if (!want[key] && !still) return toast('停穩、設好停機煞車才能叫車', 2.5);
        const v = G_.toggle(key); toast(`${label.replace('\n', '')}：${v ? '出動' : '撤離'}`, 2);
        if (on) on(v);
      });
      let key = T;
      if (T === 'P') {
        const manualPush = !!(s.push && s.push.manual), push = atc.options().find(o => o.id === 'push' || o.id === 'pushback');
        key += [!!s.push, manualPush, manualPush && s.push.dir, atc.stage, !!push].join();
        nodes.push(grid(
          tile('呼叫\n後推', !!s.push, () => {
            if (s.push) return;
            if (push) { atc.choose(push.id); toast('已向地面管制申請後推', 2.5); }
            else toast(atc.stage === 'cold' ? '要先用 COMMS 拿到放行許可' : atc.stage === 'cleared' ? '請用 COMMS 向地面申請後推' : '現在不能後推', 3);
          }),
          tile('自動\n後推', !!s.push && !manualPush, () => { if (manualPush) { ctx.autoPush(); toast('改回自動後推', 2); } else if (!s.push) toast('先呼叫後推', 2); })
        ));
        nodes.push(grid(
          tile('◀ 後退', manualPush && s.push.dir < 0, () => { if (!s.push) return toast('先呼叫後推', 2); s.push = { manual: true, dir: -1 }; toast('手動後推：用方向舵控制轉向', 3); }),
          tile('前進 ▶', manualPush && s.push.dir > 0, () => { if (!s.push) return toast('先呼叫後推', 2); s.push = { manual: true, dir: 1 }; }),
          tile('■ 停', manualPush && !s.push.dir, () => { if (manualPush) s.push.dir = 0; }),
          tile('完成\n後推', false, () => { if (!manualPush) return; s.push = null; s.brake = true; })
        ));
        nodes.push(note('後推要先取得地面管制許可。手動後推時用右下方向舵轉向。'));
      } else if (T === 'S') {
        key += [want.gpu, want.acu, want.deice, want.follow, still].join();
        nodes.push(grid(call('gpu', '地面電源\nGPU'), call('acu', '空調車\nACU'), call('deice', '除冰車'),
          tile('引導車\nFOLLOW ME', want.follow, () => { if (!want.follow && !atc.route) return toast('還沒有滑行路線：先向地面申請滑行', 3); if (!s.onGround) return toast('落地後才能叫引導車', 2); G_.toggle('follow'); toast(want.follow ? '引導車在前方帶路' : '引導車離開', 2); })));
        nodes.push(note('除冰作業約 25 秒，完成後車輛自動離開。'));
      } else if (T === 'L') {
        const L = G.load;
        if (!G.jet || !L) nodes.push(note('教練機沒有裝載作業。'), stat('燃油', `${Math.round(s.fuel)} L`), grid(tile('加滿油', false, () => { if (!still) return toast('停穩才能加油', 2); s.fuel = 150; })));
        else {
          const T = s.type, nm = ctx.planNm(), spd = T.prop ? 270 : 450, burnH = T.burnNm * spd, max = T.fuelFull, paxMax = PAXMAX[T.id], hold = HOLD[T.id];
          const F = Math.max(s.fuel, L.fuelTarget), usable = Math.max(0, F - T.reserve);   // 要加的油（目標）扣掉備用油，才是真正能拿來飛的
          const needH = nm / spd + 0.25, endH = usable > 0 ? usable / burnH + 0.25 : 0, rangeNm = usable / T.burnNm;
          const hm = h => `${Math.floor(h)}:${String(Math.round(h % 1 * 60)).padStart(2, '0')}`, tt = v => (v / 1000).toFixed(1);
          const tow = Math.round(L.zfw + L.pax * 95 + L.cargo - L.base + F), short = endH < needH - 0.02;
          key += [want.pax, want.cargo, want.cat, want.fuel, Math.round(L.boarded), L.pax, Math.round(L.stowed / 100), L.cargo, L.meals, Math.round(s.fuel / 100), L.fuelTarget].join();
          const warn = n => { n.lastChild.style.color = '#f87171'; return n; };
          nodes.push(stat('航程所需時間', `${hm(needH)}（${Math.round(nm)} nm）`));
          const endNode = stat('這些油能飛（扣備用油）', `${hm(endH)}（${Math.round(rangeNm)} nm）`);
          nodes.push(short ? warn(endNode) : endNode);
          const towNode = stat('起飛總重／最大', `${tow.toLocaleString()}／${T.mtow.toLocaleString()} kg`);
          nodes.push(tow > T.mtow ? warn(towNode) : towNode);
          if (L.job) nodes.push(el('div', { className: 'pload' }, note(`公司任務：旅客 ${L.job.pax}、貨物 ${(L.job.cargo / 1000).toFixed(1)} t；載得少，運費按比例扣。`), tile('照任務\n裝載', false, () => { L.pax = Math.min(paxMax, L.job.pax); L.cargo = Math.min(hold, L.job.cargo); L.meals = L.pax + 8; })));
          nodes.push(el('div', { className: 'pload' }, call('pax', want.pax ? '客艙門\n開' : '客艙門\n關'), stepper(`旅客 ${Math.round(L.boarded)} 登機・最大 ${paxMax}`, L.pax, d => { L.pax = clamp(L.pax + d, 0, paxMax); L.boarded = Math.min(L.boarded, L.pax); })));
          nodes.push(el('div', { className: 'pload' }, call('cargo', want.cargo ? '貨艙門\n開' : '貨艙門\n關'), stepper(`貨物 ${tt(L.stowed)} t 裝上・最大 ${tt(hold)} t`, `${tt(L.cargo)} t`, d => { L.cargo = clamp(L.cargo + d * 100, 0, hold); L.stowed = Math.min(L.stowed, L.cargo); })));
          nodes.push(el('div', { className: 'pload' }, call('cat', want.cat ? '餐車\n服務中' : '餐車'), stepper(`餐點・最大 ${paxMax + 30}`, L.meals, d => { L.meals = clamp(L.meals + d, 0, paxMax + 30); })));
          nodes.push(el('div', { className: 'pload' }, call('fuel', want.fuel ? '油車\n已接上' : '油車'), stepper(`油 ${tt(s.fuel)} t 已加・最大 ${tt(max)} t`, `${tt(L.fuelTarget)} t`, d => { L.fuelTarget = clamp(Math.round(L.fuelTarget / 100) * 100 + d * 100, 0, max); if (L.fuelTarget < s.fuel && still && want.fuel) s.fuel = L.fuelTarget; })));
          nodes.push(grid(tile('油量\n照建議', false, () => { L.fuelTarget = clamp(ctx.blockFuel(), 0, max); })));
          nodes.push(note(`車到位、門打開後才會開始上下客貨與加油。建議油量 ${tt(ctx.blockFuel())} t（航程＋備用油 ${tt(T.reserve)} t）。上完人貨、加完油，地面管制才會放行後推。`));
        }
      } else if (T === 'F') {
        key += [Math.round(s.mass / 500), G.load && G.load.pax, G.load && G.load.cargo, atc.depRwy, s.flaps].join();
        perf(G, nodes, grid);
      } else if (T === 'E') {
        key += [want.evac, want.amb, want.fire].join();
        nodes.push(grid(
          tile('緊急\n逃生', want.evac, () => {
            if (!want.evac && !still) return toast('飛機停住才能逃生', 2);
            if (!want.evac && s.engine.running) return toast('先關掉兩具引擎再撤離旅客', 3);
            G_.toggle('evac'); if (want.evac) { ctx.say('evacuate, evacuate, evacuate', 0.8, 1.1); toast('緊急逃生滑梯展開', 3); }
          }, 'red'),
          call('amb', '救護車'), call('fire', '消防車')));
        nodes.push(note('空中遇到故障，先用 COMMS 宣告緊急狀況。'));
      } else {
        nodes.push(grid(tile('下機\n走動', false, () => { if (!still) return toast('停穩才能下機', 2); ctx.setView('walk'); ctx.close(); })));
        nodes.push(note('走到飛機旁邊看：左邊搖桿走路，拖曳畫面轉頭。'));
      }
      return { cls: 'rfs', key: 'g' + key, nodes };
    }

    // ---- 飛機系統 ----
    function engines(G, nodes) {
      const s = G.s, en = s.engine;
      const eng = k => tile(`ENG ${k.slice(3)}\n${en[k] ? '運轉' : '停'}`, en[k], () => {
        if (!en[k]) {
          if (s.fail && s.fail[k]) return toast('這具引擎故障，無法啟動', 3);
          if (!en.master) return toast('先打開 BATTERY', 2);
          if (!en.apu && !en[k === 'eng1' ? 'eng2' : 'eng1']) return toast('先啟動 APU（或另一具引擎）提供啟動氣源', 3);
          if (s.throttle > 0.15) return toast('油門收到怠速才能啟動', 2);
          en[k] = true; toast(`引擎 ${k.slice(3)} 啟動`, 2);
        } else if (s.onGround) en[k] = false; else toast('空中不要關引擎；故障時拉火警手柄', 2.5);
        en.running = en.eng1 || en.eng2;
      });
      const fire = k => tile(`FIRE\n${k.slice(3)}`, false, () => {
        if (fireArm !== k + 'x') { fireArm = k + 'x'; setTimeout(() => { fireArm = 0; }, 3000); return toast('再按一次拉下火警手柄（關斷引擎）', 3); }
        fireArm = 0; en[k] = false; en.running = en.eng1 || en.eng2; (s.fail = s.fail || {})[k] = true; s.fire = 0; toast(`引擎 ${k.slice(3)} 已關斷並噴滅火劑`, 3);
      }, 'red' + (s.fire === (k === 'eng1' ? 1 : 2) ? ' blink' : ''));
      nodes.push(el('div', { className: 'pgrid two' }, fire('eng1'), fire('eng2')));
      if (s.type.engine.kind !== 'fan' && !s.type.prop) nodes.push(el('div', { className: 'pgrid two' }, eng('eng1'), eng('eng2')));
      else {
        const boe = Engines.boeing(s.type), q = k => Engines.state(s, k), act = (k, what) => () => toast(Engines.press(s, k, what), 3);
        const label = { off: '停', auto: '啟動中', crank: '帶轉中', light: '點火', run: '運轉' };
        const sw = (k, what, name) => tile(`${name} ${k.slice(3)}\n${label[q(k).phase]} N2 ${Math.round(q(k).n2)}%`, what === 'start' ? q(k).phase === 'crank' : ['auto', 'light', 'run'].includes(q(k).phase), act(k, what));
        if (boe) nodes.push(el('div', { className: 'pgrid two' }, sw('eng1', 'start', 'START'), sw('eng2', 'start', 'START'), sw('eng1', 'fuel', 'FUEL'), sw('eng2', 'fuel', 'FUEL')));
        else nodes.push(el('div', { className: 'pgrid' }, sw('eng1', 'master', 'MASTER'), tile(`ENG MODE\n${en.ign ? 'IGN/START' : 'NORM'}`, en.ign, () => { en.ign = !en.ign; }), sw('eng2', 'master', 'MASTER')));
      }
      nodes.push(stat('推力桿', s.reverse ? `REV ${Math.round(s.rev * 100)}%` : `${Math.round(s.throttle * 100)}%`), stat(s.type.prop ? '扭力' : 'N1', `${Math.round(en.eng1 ? s.rpm : 0)} / ${Math.round(en.eng2 ? s.rpm : 0)}`));
    }
    function sys(G) {
      const s = G.s, en = s.engine, jet = G.jet, T = tab.sys, sw = G.sw, ui = G.ui;
      const bad = jet ? Systems.abnormal(s) : [];
      const names = { S: '系統 SYSTEMS', E: '引擎 ENGINES', L: '燈光 LIGHTS', F: '燃油 FUEL', C: '檢查表' };
      const nodes = [head(names[T]), tabs('sys', [['S', 1], ['E', 2], ['L', 3], ['F', 4], ['C', 5]])];
      let key = T + JSON.stringify(en) + G.sq + JSON.stringify(s.fail || {}) + (s.fire || 0);
      const flip = (obj, k, label, msg) => tile(label, obj[k], () => { obj[k] = !obj[k]; if (msg) toast(msg(obj[k]), 2); });
      if (T === 'S') {
        key += JSON.stringify([sw, ui]);
        nodes.push(grid(flip(ui, 'hud', 'HUD'), flip(ui, 'wp', '航點\n標籤'), flip(ui, 'ac', '飛機\n標籤'), flip(ui, 'comms', '通話\n字幕')));
        if (jet) {
          const q = s.sys || Systems.init(), st = Systems.status(s, false);
          key += [st.psi, Math.round(q.cab / 500), Math.round(q.batt * 20), Math.round((q.ice || 0) * 10)].join();
          nodes.push(stat('電力', st.ac ? st.gen.join('、') : `只剩電瓶 ${Math.round(q.batt * 100)}%`));
          nodes.push(stat('液壓', st.names.map((n, i) => `${n} ${st.psi[i]}`).join('　')));
          nodes.push(stat('氣源 / 客艙高度', `${st.bleed.join('+') || '無'}　${Math.round(q.cab / 100) * 100} ft`));
          if (q.ice > 0.02) nodes.push(stat('積冰', `${Math.round(q.ice * 100)}%`));
        }
        if (jet) nodes.push(grid(
          tile('BATTERY', en.master, () => { en.master = en.avionics = !en.master; if (!en.master) en.apu = false; }),
          tile('APU', en.apu, () => { if (!en.master) return toast('先打開 BATTERY', 2); en.apu = !en.apu; }),
          flip(sw, 'ice', '防冰\nICE', v => `引擎與機翼防冰${v ? '開' : '關'}`),
          tile('安全帶\n燈', sw.seat, () => { sw.seat = !sw.seat; ctx.chime(); })),
          grid(flip(sw, 'tcas', 'TCAS', v => `TCAS ${v ? 'TA/RA' : 'STANDBY'}`), tile('禁菸燈', sw.nosmoke, () => { sw.nosmoke = !sw.nosmoke; ctx.chime(); }), flip(sw, 'wipers', '雨刷')));
        else nodes.push(grid(...[['master', 'MASTER'], ['avionics', 'AVIONICS'], ['pump', 'FUEL\nPUMP'], ['mags', 'MAGNETOS']].map(([k, label]) => tile(label, en[k], () => { en[k] = !en[k]; if (k === 'mags' && !en[k]) en.running = false; }))),
          grid(tile(en.running ? '引擎\n運轉' : 'START', en.running, () => {
            if (en.running) return;
            if (en.master && en.mags && en.pump && s.throttle < 0.35) { en.running = true; s.rpm = 300; toast('引擎啟動', 2); }
            else toast('啟動需要 MASTER、FUEL PUMP、MAGNETOS，油門收到 35% 以下', 4);
          }), tile('關車', false, () => { en.running = false; })));
        const code = String(G.sq).split('');
        nodes.push(el('div', { className: 'pstep' }, el('span', null, 'SQUAWK'), ...code.map((d, i) => btn(d, () => { code[i] = String((+code[i] + 1) % 8); G.sq = code.join(''); G.sqTouched = true; ctx.redraw(true); }))));
      } else if (T === 'E') {
        key += [Math.round(s.rpm / 3), Math.round(s.throttle * 20), s.fire].join();
        key += Object.values(s.start || {}).map(q => q.phase + Math.round(q.n2)).join();
        if (jet) engines(G, nodes); else nodes.push(stat('轉速', `${Math.round(s.rpm)} RPM`), stat('油門', `${Math.round(s.throttle * 100)}%`), note('啟動開關在「系統」分頁。'));
      } else if (T === 'L') {
        const on = lightsNow(G);
        key += JSON.stringify(on) + !!G.lights;
        nodes.push(el('div', { className: 'pgrid three' }, ...LIGHTS.map(([k, label]) => tile(label, on[k], () => {
          if (k === 'beacon') { en.beacon = !en.beacon; return; }
          G.lights = G.lights || lightsNow(G); G.lights[k] = !G.lights[k];
        }))));
        if (G.lights) nodes.push(grid(tile('回到\n自動', false, () => { G.lights = null; })));
        else nodes.push(note('目前照一般操作自動開關；按任一顆改成手動。'));
      } else if (T === 'F') {
        const unit = jet ? 'kg' : 'L', wide = jet && Aircraft.HEAVY.includes(s.type.id);
        key += [Math.round(s.fuel / (jet ? 100 : 2)), G.dump].join();
        const imb = (s.sys && s.sys.imb) || 0; key += Math.round(imb / 100) + String(s.sys && s.sys.xfeed);
        if (jet) nodes.push(grid(tile('X-FEED\n交輸', s.sys && s.sys.xfeed, () => { (s.sys || (s.sys = Systems.init())).xfeed = !s.sys.xfeed; })), stat('重心 CG', `${Systems.cg(s, G.load).toFixed(1)} %MAC`));
        nodes.push(stat('左翼油箱', `${Math.round((s.fuel + imb) / 2).toLocaleString()} ${unit}`), stat('右翼油箱', `${Math.round((s.fuel - imb) / 2).toLocaleString()} ${unit}`), stat('總油量', `${Math.round(s.fuel).toLocaleString()} ${unit}`));
        if (jet) nodes.push(stat('目前耗油', `${Math.round((s.ff[0] + s.ff[1]) * 3600).toLocaleString()} kg/h`), grid(tile('放油\nDUMP', G.dump, () => {
          if (!wide) return toast('這個機型沒有空中放油系統', 2.5);
          if (s.onGround) return toast('地面不能放油', 2);
          G.dump = !G.dump; toast(G.dump ? '開始放油（超過最大落地重量時使用）' : '停止放油', 3);
        }, 'red')));
      } else {
        nodes.push(el('div', { className: 'pgrid three' }, ...pages(G).map((c, i) => tile(c.title, c.items.every(it => checked(G, c, it)), () => { listPhase = i; ctx.open('list'); }, c.bad ? 'red' : ''))));
      }
      return { cls: 'rfs', key: 's' + key, nodes };
    }

    // ---- 檢查表 ----
    // 有異常狀況時，對應的處置檢查表排在最前面
    const pages = G => [...(G.jet ? Systems.abnormal(G.s) : []).map(c => ({ title: '異常：' + c.title, bad: true, items: c.items.map(t => [t, '', false]) })), ...lists(G)];
    function lists(G) {
      const s = G.s, en = s.engine, atc = G.atc, sw = G.sw, air = !s.onGround, gs = Math.hypot(s.v.x, s.v.y) * 1.944;
      const L = lightsNow(G), W = world.ground.want, T = s.type, alt = s.h * 3.28084, flapName = T.flapNames[Math.max(0, T.flaps.indexOf(s.flaps))];
      if (!G.jet) return [
        { title: '啟動前', items: [['停機煞車', 'SET', s.brake], ['MASTER', 'ON', en.master], ['AVIONICS', 'ON', en.avionics], ['FUEL PUMP', 'ON', en.pump], ['MAGNETOS', 'BOTH', en.mags]] },
        { title: '起飛前', items: [['引擎', '運轉', en.running], ['飛行操作面', '檢查', false], ['襟翼', '0–10', s.flaps <= 10], ['配平', '起飛位', s.trim >= 3 && s.trim <= 5], ['應答機', atc.squawk || '7000', !atc.squawk || G.sq === atc.squawk]] },
        { title: '落地前', items: [['油泵', 'ON', en.pump], ['襟翼', '20–30', air && s.flaps >= 20], ['煞車', '放開', !s.brake]] }
      ];
      const to = T.flaps[1] === s.flaps || T.flaps[2] === s.flaps;
      return [
        { title: '飛行前', items: [['停機煞車', 'SET', s.brake], ['BATTERY', 'ON', en.master], ['APU', 'ON', en.apu], ['禁菸燈', 'ON', sw.nosmoke], ['安全帶燈', 'ON', sw.seat], ['油量', `${Math.round(G.load.fuelTarget / 100) / 10} t`, s.fuel >= G.load.fuelTarget - 50], ['客艙門', '關閉', !W.pax && G.load.boarded > 0], ['貨艙門', '關閉', !W.cargo && G.load.stowed > 0], ['放行許可', '取得', atc.stage !== 'cold']] },
        { title: '啟動引擎', items: [['防撞紅燈', 'ON', L.beacon], ['引擎 2', 'ON', en.eng2], ['引擎 1', 'ON', en.eng1], ['APU', 'OFF', !en.apu && en.eng1]] },
        { title: '滑行前', items: [['防冰', '視需要', sw.ice || G.env.sky === 'clear'], ['滑行燈', 'ON', L.taxi], ['航行燈', 'ON', L.nav], ['飛行操作面', '檢查', false], ['起飛襟翼', `${T.flapNames[1]} 或 ${T.flapNames[2]}`, to]] },
        { title: '起飛前', items: [['頻閃燈', 'ON', L.strobe], ['落地燈', 'ON', L.landing], ['起飛襟翼', flapName, to], ['擾流板', '預位', s.spoilArm], ['自動煞車', 'RTO', s.abrake === -1], ['TCAS', 'TA/RA', sw.tcas], ['客艙組員', '已告知', false]] },
        { title: '起飛後', items: [['起落架', '收起', air && !s.gear], ['襟翼', '收起', air && s.flaps === 0], ['自動駕駛', '視需要', s.ap.on]] },
        { title: '爬升', items: [['10,000 呎以下', '最大 250 節', false], ['落地燈（過 10,000 呎）', 'OFF', air && alt > 10000 && !L.landing], ['安全帶燈', '視需要', air && alt > 10000 && !sw.seat]] },
        { title: '巡航與下降', items: [['客艙燈', '視需要', false], ['進場簡報', '完成', false], ['安全帶燈', 'ON', air && sw.seat], ['落地燈（10,000 呎以下）', 'ON', air && alt < 10000 && L.landing]] },
        { title: '進場', items: [['高度表', '當地 QNH', false], ['自動煞車', '1／2／3／MAX', (s.abrake || 0) > 0], ['APPR', '預位', s.ap.lat === 'APP'], ['速度', '收油減速', air && s.h < 1500]] },
        { title: '落地', items: [['起落架', '放下確認', air && s.gear], ['落地襟翼', T.flapNames.slice(-2).join(' 或 '), s.flaps >= T.flaps[T.flaps.length - 2]], ['擾流板', '預位', s.spoilArm || !!s.spoiler], ['接地後反推', '拉起', s.reverse], ['60 節', '反推收慢車', s.onGround && gs < 60 && !s.reverse && G.landings.length > 0]] },
        { title: '落地後', items: [['襟翼', '收起', s.flaps === 0], ['擾流板', '收起', !s.spoiler && !s.spoilArm], ['頻閃燈', 'OFF', !L.strobe], ['落地燈', 'OFF', !L.landing], ['APU', 'ON', en.apu]] },
        { title: '關車', items: [['停機煞車', 'SET', s.brake && gs < 1], ['地面電源', '接上', W.gpu], ['引擎', 'OFF', !en.running], ['安全帶燈', 'OFF', !sw.seat], ['防撞紅燈', 'OFF', !L.beacon], ['客艙門', '打開', W.pax]] }
      ];
    }
    const checked = (G, c, it) => !!(it[2] || G.ticks[c.title + it[0]]);
    function list(G) {
      const all = pages(G); listPhase = clamp(listPhase, 0, all.length - 1);
      const c = all[listPhase];
      const nodes = [head(c.title), el('div', { className: 'pnav' },
        btn('PREV', () => { listPhase = (listPhase + all.length - 1) % all.length; ctx.redraw(true); }),
        btn('CLEAR', () => { for (const it of c.items) delete G.ticks[c.title + it[0]]; ctx.redraw(true); }),
        btn('NEXT', () => { listPhase = (listPhase + 1) % all.length; ctx.redraw(true); }),
        btn('CLOSE', () => ctx.close()))];
      let key = 'c' + listPhase;
      for (const it of c.items) {
        const ok = checked(G, c, it); key += +ok;
        const row = el('button', { type: 'button', className: 'pcheck' + (ok ? ' ok' : ''), onclick: () => { G.ticks[c.title + it[0]] = !G.ticks[c.title + it[0]]; ctx.redraw(true); } }, el('i', null, ok ? '✓' : ''), el('span', null, it[0]), el('em', null), el('span', null, it[1]));
        nodes.push(row);
      }
      return { cls: 'list', key, nodes };
    }

    // ---- 襟翼與擾流板：直排選擇 ----
    function selector(title, now, options) {
      const col = el('div', { className: 'selcol' }, ...options.map(([label, on, fn]) => btn(label, () => { fn(); ctx.redraw(true); }, on ? 'on' : '')));
      return el('div', { className: 'selwrap' }, el('div', { className: 'selbig' }, el('small', null, title), el('b', null, now)), col);
    }
    function flaps(G) {
      const s = G.s, T = s.type, i = Math.max(0, T.flaps.indexOf(s.flaps)), names = T.flapNames || T.flaps.map(String);
      return { cls: 'sel', key: 'f' + s.flaps, nodes: [selector('FLAPS', names[i], T.flaps.map((v, k) => [names[k], k === i, () => ctx.setFlaps(v)]))] };
    }
    function spoil(G) {
      const s = G.s, now = s.spoilArm ? 'A' : String(Math.round((s.spoiler || 0) * 3));
      const set = (arm, v) => { s.spoilArm = arm; s.spoiler = v; };
      return { cls: 'sel', key: 'sp' + now, nodes: [selector('SPOILERS', now, [['A', now === 'A', () => { set(true, 0); toast('擾流板預位：落地收油門後自動展開', 2.5); }], ...[0, 1, 2, 3].map(n => [String(n), now === String(n), () => set(false, n / 3)])])] };
    }

    // ---- 配平與自動駕駛 ----
    function trim(G) {
      const s = G.s;
      return { cls: 'mini', key: 't' + [s.trim, s.atrim].join(), nodes: [head('TRIM'),
        stepper('H.TRIM', (s.atrim || 0).toFixed(1), d => { s.atrim = clamp((s.atrim || 0) + d * 0.5, -5, 5); }),
        stepper('V.TRIM', s.trim.toFixed(0), d => ctx.trim(d))] };
    }
    function ap(G) {
      const s = G.s, a = s.ap;
      const air = () => { if (s.onGround) { toast('起飛後才能接自動駕駛', 2); return false; } return true; };
      const value = (id, label, shown, fn) => {
        const main = btn(`${label}\n${shown}`, () => { apEdit = apEdit === id ? '' : id; ctx.redraw(true); }, 'av' + (apEdit === id ? ' on' : ''));
        return apEdit === id ? el('div', { className: 'apedit' }, btn('−', () => { fn(-1); ctx.redraw(true); }), main, btn('＋', () => { fn(1); ctx.redraw(true); })) : main;
      };
      const flag = (label, on, fn) => btn(label, () => { fn(); ctx.redraw(true); }, on ? 'on' : '');
      const nodes = [head('AUTO PILOT'), el('div', { className: 'apgrid' },
        flag('A/P', a.on, () => { if (!air()) return; a.on = !a.on; if (a.on) a.athr = true; }),
        flag('A/THR', a.athr, () => { a.athr = !a.athr; }),
        flag('NAV', a.lat === 'NAV', () => { a.lat = 'NAV'; a.app = null; a.gs = false; }),
        flag('APP', a.lat === 'APP', () => { const r = G.ils || ctx.arrRunway(); a.lat = 'APP'; a.app = r; a.gs = false; a.spd = null; }),
        value('spd', 'SPD', a.spd || '自動', d => { a.spd = clamp(Math.round((a.spd || a.target || 250) / 10) * 10 + d * 10, 130, 340); a.athr = true; }),
        value('hdg', 'HDG', String(Math.round(a.hdg) || 360).padStart(3, '0'), d => { a.hdg = ((Math.round(a.hdg / 5) * 5 + d * 5 + 360) % 360) || 360; a.lat = 'HDG'; a.app = null; a.gs = false; }),
        value('alt', 'ALT', a.alt, d => { a.alt = clamp((Math.round(a.alt / 1000) + d) * 1000, 1000, 41000); }),
        value('vs', 'VS', a.vs || '自動', d => { a.vs = clamp((a.vs || 1500) + d * 100, 0, 4000) || null; }),
        flag('HOLDING\n' + (a.lat === 'HOLD' ? 'ON' : 'OFF'), a.lat === 'HOLD', () => { if (!air()) return; if (a.lat === 'HOLD') a.lat = 'NAV'; else { a.lat = 'HOLD'; a.app = null; a.gs = false; a.on = true; s.hold = null; toast('等待航線：右轉、每邊一分鐘', 3); } }),
        flag('跟塔台\n' + (G.apFollow ? 'ON' : 'OFF'), G.apFollow, () => { G.apFollow = !G.apFollow; }))];
      return { cls: 'mini ap', key: 'a' + apEdit + JSON.stringify([a.on, a.athr, a.lat, a.hdg, a.alt, a.spd, a.vs, G.apFollow]), nodes };
    }

    // ---- 鏡頭 ----
    function cam(G) {
      return { cls: 'rfs', key: 'v' + G.view, nodes: [head('鏡頭 CAMERA'), el('div', { className: 'pgrid four' }, ...VIEWS.filter(([v]) => G.jet || !['wing', 'gear', 'tail', 'cabin'].includes(v)).map(([v, label]) => tile(label, G.view === v, () => {
        if (v === 'walk' && !(G.s.onGround && Math.hypot(G.s.v.x, G.s.v.y) < 0.3)) return toast('停穩才能下機', 2);
        ctx.setView(v); ctx.close();
      })))] };
    }

    const BUILD = { ground, sys, list, flaps, spoil, trim, ap, cam };
    return {
      build: (kind, G) => BUILD[kind] ? BUILD[kind](G) : null,
      openList: i => { listPhase = i; },
      openTab: (kind, t) => { tab[kind] = t; }
    };
  }

  g.Panels = { create, initLoad, dispatchHold, loading, weighLoad, lightsNow, PAXMAX, VIEWS };
})(window);
