// 塔台、地面、進場管制與電腦飛機。純邏輯，不碰畫面和聲音。
// 頻率、呼號、報告點與程序為遊戲自訂。
(function (g) {
  const Lib = g.Nav ? g : require('./nav.js');
  const Airport = Lib.Airport, Nav = Lib.Nav;
  const CS = 'Bravo 801';
  const FREQ = { ground: '121.9', tower: '118.1', approach: '119.7' };
  const NAME = { ground: '松山地面', tower: '松山塔台', approach: '台北近場' };
  const NM = 1852;
  const deg = r => r * 180 / Math.PI;
  const diff = (a, b) => ((a - b + 540) % 360) - 180;
  const bearing = (from, to) => (deg(Math.atan2(to.e - from.e, to.n - from.n)) + 360) % 360;
  const dist = (a, b) => Math.hypot(a.e - b.e, a.n - b.n);
  const h3 = h => String(Math.round(h / 5) * 5 % 360 || 360).padStart(3, '0');
  const ft = a => a.toLocaleString('en-US');
  const DIRS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  const DIRS_ZH = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];

  function create(opts) {
    const rng = opts.rng || Math.random;
    const real = opts.level === 'real';
    const rate = opts.events === undefined ? 1 : opts.events; // 0 低 1 中 2 高
    const wind = opts.wind;
    const pick = a => a[Math.floor(rng() * a.length)];
    const chance = p => rng() < p * [0.4, 1, 1.8][rate];

    const atc = {
      CS, FREQ, mode: opts.mode || 'pattern', stage: 'cold', runway: bestRunway(wind), qnh: opts.qnh || 1013,
      freq: 'ground', nextFreq: null, assigned: {}, pending: null, cleared: false, intent: 'stop',
      squawk: null, traffic: [], violations: [], log: [], queue: [], current: null, wind
    };
    let timers = [], clock = 0, flags = {}, player = null, nextSpawn = 12, spawnCount = 0, route = null;
    let runwayChangeAt = rng() < [0.2, 0.5, 0.85][rate] ? 100 + rng() * 200 : Infinity;
    atc.stand = Nav.stand('RCSS', opts.stand || Nav.trainerStand());
    atc.route = null;
    const taxiRoute = () => (atc.route = Nav.departureRoute('RCSS', player && player.onGround ? player : atc.stand, atc.runway));

    const later = (sec, fn) => timers.push({ t: clock + sec, fn });
    const rw = () => Airport.rwy(atc.runway);
    const windTxt = () => `wind ${h3(wind.from)} degrees ${Math.round(wind.kt)} knots`;
    const windZh = () => `風向 ${h3(wind.from)}、${Math.round(wind.kt)} 節`;
    const side = () => rw().turn;
    const sideZh = () => side() === 'left' ? '左' : '右';
    const violate = (zh) => { atc.violations.push({ t: clock, zh }); if (opts.onViolation) opts.onViolation(zh); };

    // ---- 無線電 ----
    function tx(who, en, zh, o = {}) {
      const m = { who, en, zh, wait: o.delay || 0.6, after: o.after, mine: o.mine, ai: o.ai,
        dur: 1.0 + en.split(/\s+/).length * 0.36 };
      if (o.urgent) { atc.queue = atc.queue.filter(x => !x.ai); atc.queue.unshift(m); m.wait = o.delay || 0.1; }
      else atc.queue.push(m);
      return m;
    }
    // 需要覆誦的指令
    function instruct(ctl, i) {
      if (!i.urgent && (atc.pending || atc.queue.some(m => m.instr) || (atc.current && atc.current.instr))) return later(3, () => instruct(ctl, i));
      const issue = prefix => {
        tx(ctl, (prefix || '') + i.en, i.zh, {
          urgent: i.urgent, delay: i.delay,
          after: () => { atc.pending = { ...i, ctl, age: 0, tries: 0, again: () => issue('I say again, ') }; }
        }).instr = true;
      };
      atc.pending = null;
      if (i.apply) i.apply();
      issue();
    }
    const info = (ctl, en, zh, o) => tx(ctl, en, zh, o);
    const reply = (fn, d = 0.8) => later(d + rng() * 0.8, fn);

    function freqChange(ctl, then) {
      instruct(atc.freq, {
        en: `${CS}, contact ${ctl === 'ground' ? 'Songshan Ground' : ctl === 'tower' ? 'Songshan Tower' : 'Taipei Approach'} ${FREQ[ctl]}.`,
        zh: `${CS}，聯絡${NAME[ctl]} ${FREQ[ctl]}。`,
        rb: `${FREQ[ctl]}, ${CS}.`, rbZh: `${FREQ[ctl]}，${CS}。`,
        wrong: `${ctl === 'approach' ? '119.1' : '118.7'}, ${CS}.`,
        onRead: () => { atc.nextFreq = ctl; flags.checkin = then; if (!real) atc.freq = ctl; }
      });
    }

    // ---- 狀態判斷 ----
    function onRunway(p) {
      const c = Airport.rc(p.e, p.n);
      return p.onGround && Math.abs(c.cross) < 45 && Math.abs(c.along) < Airport.HALF + 20;
    }
    const aiOnRunway = () => atc.traffic.find(a => ['rollout', 'lineup', 'roll'].includes(a.phase));
    const aiFinal = (within = 4200) => atc.traffic.find(a => a.phase === 'final' && a.d < within);
    const playerOwnsRunway = () => ['takeoff', 'lineup'].includes(atc.stage) || atc.cleared || (player && onRunway(player));
    function finalInfo(p) {
      const r = rw(), c = Airport.rc(p.e, p.n);
      const d = -(c.along * r.sign) - Airport.HALF; // 到跑道頭的距離
      const aligned = Math.abs(diff(p.hdg, r.hdg)) < 35;
      return { d, onFinal: !p.onGround && d > -200 && d < 5200 && Math.abs(c.cross) < 250 + Math.max(d, 0) * 0.08 && aligned && p.altFt < 1900 };
    }
    function positionText(p) {
      const d = dist(p, Airport.mid) / NM, i = Math.round(bearing(Airport.mid, p) / 45) % 8;
      if (d < 1) return { en: 'over the field', zh: '機場上空' };
      return { en: `${d.toFixed(0)} miles ${DIRS[i]} of the field`, zh: `機場${DIRS_ZH[i]}方 ${d.toFixed(0)} 浬` };
    }

    // ---- 各種許可 ----
    function clearTakeoff() {
      atc.stage = 'takeoff'; flags.wantDeparture = false;
      atc.route = null;
      const after = {
        pattern: [`make ${side()} closed traffic`, `起飛後${sideZh()}起落航線`],
        departure: ['climb runway heading to 1,000 feet', '保持跑道航向爬升到 1,000 呎'],
        vectors: ['fly runway heading, climb 1,500 feet', '保持跑道航向，爬升 1,500 呎']
      }[atc.mode];
      instruct('tower', {
        en: `${CS}, ${windTxt()}, runway ${atc.runway}, cleared for take-off, ${after[0]}.`,
        zh: `${CS}，${windZh()}，${atc.runway} 跑道，可以起飛，${after[1]}。`,
        rb: `Cleared for take-off runway ${atc.runway}, ${after[0]}, ${CS}.`,
        rbZh: `可以起飛 ${atc.runway} 跑道，${after[1]}，${CS}。`,
        wrong: `Cleared for take-off runway ${atc.runway === '10' ? '28' : '10'}, ${CS}.`,
        unable: () => { atc.stage = 'holdshort'; info('tower', `${CS}, roger, hold position, advise when ready.`, `${CS}，收到，原地等待，準備好再通知。`); }
      });
      if (chance(0.12) && !flags.cancelled) later(7, () => {
        if (atc.stage === 'takeoff' && player.onGround && player.gs < 35) cancelTakeoff();
      });
    }
    function cancelTakeoff() {
      flags.cancelled = true;
      const lined = onRunway(player);
      atc.stage = lined ? 'lineup' : 'holdshort';
      instruct('tower', {
        urgent: true,
        en: `${CS}, hold position, cancel take-off, I say again, cancel take-off, vehicle on the runway.`,
        zh: `${CS}，原地停住，取消起飛，重複，取消起飛，跑道上有車輛。`,
        rb: `Holding, ${CS}.`, rbZh: `停住等待，${CS}。`, wrong: `Cleared for take-off, ${CS}.`
      });
      later(22, () => { if (['holdshort', 'lineup'].includes(atc.stage)) clearTakeoff(); });
    }
    function lineUp() {
      atc.stage = 'lineup';
      const r = atc.route && atc.route.entryNode ? atc.route : Nav.departureRoute('RCSS', player, atc.runway);
      atc.route = { pts: [{ e: player.e, n: player.n }, r.entryNode, r.entry, Nav.off(r.entry, rw().hdg, 25)] };
      instruct('tower', {
        en: `${CS}, runway ${atc.runway}, line up and wait.`, zh: `${CS}，進 ${atc.runway} 跑道對正等待。`,
        rb: `Line up and wait runway ${atc.runway}, ${CS}.`, rbZh: `進 ${atc.runway} 跑道對正等待，${CS}。`,
        wrong: `Cleared for take-off runway ${atc.runway}, ${CS}.`,
        unable: () => { atc.stage = 'holdshort'; info('tower', `${CS}, roger, hold short.`, `${CS}，收到，在跑道外等待。`); }
      });
      later(14 + rng() * 14, tryTakeoff);
    }
    function tryTakeoff() {
      if (atc.stage !== 'lineup' && !(atc.stage === 'holdshort' && flags.wantDeparture)) return;
      if (aiOnRunway() || aiFinal(3500)) return later(6, tryTakeoff);
      clearTakeoff();
    }

    function clearLanding() {
      atc.cleared = true;
      const tg = atc.intent === 'touchgo';
      const what = tg ? 'cleared touch and go' : 'cleared to land';
      instruct('tower', {
        en: `${CS}, ${windTxt()}, runway ${atc.runway}, ${what}.`,
        zh: `${CS}，${windZh()}，${atc.runway} 跑道，可以${tg ? '連續起飛（觸地重飛）' : '落地'}。`,
        rb: `${what[0].toUpperCase() + what.slice(1)} runway ${atc.runway}, ${CS}.`,
        rbZh: `可以${tg ? '連續起飛' : '落地'} ${atc.runway} 跑道，${CS}。`,
        wrong: `Cleared to land runway ${atc.runway === '10' ? '28' : '10'}, ${CS}.`
      });
      if (chance(0.14) && !flags.randomGA) flags.gaAt = 350 + rng() * 500;
    }
    function goAround(reason, zhReason) {
      atc.cleared = false; atc.stage = 'pattern'; flags.gaAt = null; flags.goneAround = true;
      instruct('tower', {
        urgent: true,
        en: `${CS}, go around, I say again, go around, ${reason}. Make ${side()} closed traffic.`,
        zh: `${CS}，重飛，重複，重飛，${zhReason}。${sideZh()}起落航線。`,
        rb: `Going around, ${side()} traffic, ${CS}.`, rbZh: `重飛中，${sideZh()}航線，${CS}。`,
        wrong: `Cleared to land, ${CS}.`,
        unable: () => info('tower', `${CS}, confirm unable? Go around immediately.`, `${CS}，確認無法？立刻重飛。`, { urgent: true })
      });
    }

    // ---- 導引指令 ----
    function vector(hdg, alt, extra) {
      hdg = Math.round(hdg / 5) * 5 % 360 || 360;
      const cur = player.hdg, turn = Math.abs(diff(hdg, cur)) < 10 ? 'fly' : diff(hdg, cur) > 0 ? 'turn right' : 'turn left';
      const turnZh = { fly: '保持', 'turn right': '右轉', 'turn left': '左轉' }[turn];
      const altEn = alt ? `, ${alt > player.altFt ? 'climb' : 'descend'} and maintain ${ft(alt)}` : '';
      const altZh = alt ? `，${alt > player.altFt ? '爬升' : '下降'}保持 ${ft(alt)} 呎` : '';
      instruct(atc.freq, {
        en: `${CS}, ${turn} heading ${h3(hdg)}${altEn}${extra ? ', ' + extra[0] : ''}.`,
        zh: `${CS}，${turnZh}航向 ${h3(hdg)}${altZh}${extra ? '，' + extra[1] : ''}。`,
        rb: `${turn === 'fly' ? 'Heading' : turn[0].toUpperCase() + turn.slice(1) + ' heading'} ${h3(hdg)}${alt ? ', ' + ft(alt) + ' feet' : ''}, ${CS}.`,
        rbZh: `${turnZh}航向 ${h3(hdg)}${alt ? '，' + ft(alt) + ' 呎' : ''}，${CS}。`,
        wrong: `Heading ${h3((hdg + 50) % 360)}${alt ? ', ' + ft(alt) + ' feet' : ''}, ${CS}.`,
        apply: () => { atc.assigned = { hdg, alt: alt || atc.assigned.alt, since: clock }; }
      });
    }
    function direct(name, alt) {
      const pt = Airport.POINTS[name];
      const altEn = alt ? `, ${alt > player.altFt ? 'climb' : 'descend'} and maintain ${ft(alt)}` : '';
      instruct(atc.freq, {
        en: `${CS}, proceed direct ${name}${altEn}.`,
        zh: `${CS}，直飛${pt.zh}${alt ? `，高度 ${ft(alt)} 呎` : ''}。`,
        rb: `Direct ${name}${alt ? ', ' + ft(alt) + ' feet' : ''}, ${CS}.`,
        rbZh: `直飛${pt.zh}${alt ? '，' + ft(alt) + ' 呎' : ''}，${CS}。`,
        wrong: `Direct ${pick(Object.keys(Airport.POINTS).filter(k => k !== name))}, ${CS}.`,
        apply: () => { atc.assigned = { direct: name, alt: alt || atc.assigned.alt, since: clock }; }
      });
    }
    function trafficAdvisory() {
      const clockPos = 1 + Math.floor(rng() * 12), mi = 2 + Math.floor(rng() * 4);
      const alt = Math.round((player.altFt + (rng() - 0.5) * 1200) / 100) * 100;
      instruct(atc.freq, {
        en: `${CS}, traffic, ${clockPos} o'clock, ${mi} miles, opposite direction, ${ft(Math.max(alt, 800))} feet.`,
        zh: `${CS}，注意交通，${clockPos} 點鐘方向 ${mi} 浬，對向，${ft(Math.max(alt, 800))} 呎。`,
        rb: `Looking for traffic, ${CS}.`, rbZh: `正在找，${CS}。`, wrong: null
      });
    }
    function startRoute() {
      atc.stage = 'enroute';
      const steps = atc.mode === 'departure'
        ? [{ direct: 'Guandu', alt: 2500 }, { direct: 'Tamsui', alt: 3000 }, { traffic: true }, { askReturn: true }]
        : [{ hdg: 10, alt: 2000 }, { hdg: 300, alt: 2500 }, { traffic: true }, { direct: 'Guandu' }, { hdg: 220, alt: 3000 }, { direct: 'Banqiao', alt: 2500 }, { toFinal: true }];
      route = { steps, i: -1, since: clock };
      nextStep();
    }
    function nextStep() {
      if (!route) return;
      route.i++; route.since = clock;
      const s = route.steps[route.i];
      if (!s) { route = null; return; }
      if (s.direct) direct(s.direct, s.alt);
      else if (s.hdg !== undefined) vector(s.hdg, s.alt);
      else if (s.traffic) { trafficAdvisory(); }
      else if (s.askReturn) info('approach', `${CS}, report when ready to return.`, `${CS}，準備返場時通知。`);
      else if (s.toFinal) { route.final = true; vectorFinal(true); }
    }
    const intercept = () => Airport.pos(-rw().sign * 6000, 0);
    // 到五邊起點的直線若穿過禁航區，先往北繞
    function vectorTarget(from) {
      const ip = intercept(), R = Airport.RESTRICTED;
      const dx = ip.e - from.e, dy = ip.n - from.n;
      const t = Math.max(0, Math.min(1, ((R.e - from.e) * dx + (R.n - from.n) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(from.e + dx * t - R.e, from.n + dy * t - R.n) < R.r + 500 ? { e: Airport.mid.e - 4000, n: Airport.mid.n + 1500 } : ip;
    }
    function vectorFinal(first) {
      vector(bearing(player, vectorTarget(player)), first ? 1500 : null, first ? [`vectoring for runway ${atc.runway}`, `引導到 ${atc.runway} 跑道`] : null);
    }
    function joinPattern(prefix, prefixZh) {
      atc.stage = 'pattern'; atc.cleared = false; route = null; atc.assigned = {};
      instruct(atc.freq, {
        en: `${CS}, ${prefix || ''}join ${side()} downwind runway ${atc.runway}, QNH ${atc.qnh}, report downwind.`,
        zh: `${CS}，${prefixZh || ''}加入 ${atc.runway} 跑道${sideZh()}三邊，高度撥定 ${atc.qnh}，到三邊回報。`,
        rb: `Join ${side()} downwind runway ${atc.runway}, QNH ${atc.qnh}, ${CS}.`,
        rbZh: `加入${sideZh()}三邊 ${atc.runway} 跑道，${atc.qnh}，${CS}。`,
        wrong: `Join ${side() === 'left' ? 'right' : 'left'} downwind runway ${atc.runway}, ${CS}.`
      });
    }
    function returnToField() {
      route = null;
      const near = atc.runway === '10' ? 'Guandu' : 'Xizhi';
      direct(near, 1500);
      flags.returning = near;
    }

    // ---- 跑道更換 ----
    function changeRunway() {
      const next = atc.runway === '10' ? '28' : '10';
      atc.runway = next;
      wind.from = (Airport.rwy(next).hdg + (rng() * 40 - 20) + 360) % 360;
      wind.kt = 8 + rng() * 6;
      atc.traffic = atc.traffic.filter(a => ['rollout', 'vacate', 'climb'].includes(a.phase));
      tx('tower', `All stations, Songshan Tower, ${windTxt()}, runway in use now ${next}.`,
        `各機注意，松山塔台，${windZh()}，現在使用 ${next} 跑道。`, { urgent: true });
      if (['taxi', 'holdshort', 'lineup'].includes(atc.stage)) {
        atc.stage = 'taxi'; flags.wantDeparture = false;
        const via = taxiRoute().via;
        instruct(atc.freq, {
          en: `${CS}, taxi to holding point runway ${next} via ${via.en}, hold short.`,
          zh: `${CS}，經 ${via.zh} 滑到 ${next} 跑道等待點，跑道外等待。`,
          rb: `Holding point runway ${next} via ${via.en}, hold short, ${CS}.`,
          rbZh: `經 ${via.zh} 到 ${next} 跑道等待點，${CS}。`, wrong: `Line up runway ${next}, ${CS}.`
        });
      } else if (atc.stage === 'pattern') later(3, () => joinPattern('runway change, ', '更換跑道，'));
      else if (atc.stage === 'enroute') {
        if (route && route.final) later(3, () => vectorFinal(true));
        else if (flags.returning) later(3, returnToField);
        else info(atc.freq, `${CS}, expect runway ${next} on return.`, `${CS}，返場預計使用 ${next} 跑道。`);
      }
    }

    // ---- 玩家可說的話 ----
    atc.options = function () {
      const o = [], p = player;
      if (!p) return o;
      const add = (id, zh, en, primary) => o.push({ id, zh, en, primary });
      const pd = atc.pending;
      if (pd) {
        const list = [{ id: 'readback', zh: pd.rbZh, en: pd.rb, primary: true }];
        if (real && pd.wrong) list.push({ id: 'badread', zh: '覆誦另一個版本', en: pd.wrong, primary: true });
        if (rng && pd.flip === undefined) pd.flip = rng() < 0.5;
        if (pd.flip) list.reverse();
        o.push(...list);
        add('sayagain', '請再說一次', `Say again, ${CS}.`);
        add('unable', '無法照做', `Unable, ${CS}.`);
        return o;
      }
      if (atc.nextFreq && atc.freq !== atc.nextFreq) { add('tune', `把無線電轉到 ${FREQ[atc.nextFreq]}`, '', true); return o; }
      // 剛送出請求、管制員還沒回話時，只留緊急選項
      if (flags.waiting > clock) {
        if (atc.stage === 'pattern') add('goingAround', '我要重飛', `${CS}, going around.`);
        if (!p.onGround) add('mayday', '宣告緊急狀況', `Mayday, mayday, mayday, ${CS}, request immediate landing.`);
        return o;
      }
      if (flags.checkin) add('checkin', `向${NAME[atc.freq]}報到`, `${NAME[atc.freq] === '台北近場' ? 'Taipei Approach' : atc.freq === 'tower' ? 'Songshan Tower' : 'Songshan Ground'}, ${CS}.`, true);
      if (atc.stage === 'cold') add('taxi', '請求滑行', `Songshan Ground, ${CS}, at the apron, VFR, request taxi.`, true);
      if (atc.stage === 'holdshort' && atc.freq === 'tower' && !flags.checkin && !flags.wantDeparture) add('ready', '報告準備好起飛', `${CS}, holding short runway ${atc.runway}, ready for departure.`, true);
      if (['holdshort', 'taxi'].includes(atc.stage)) add('otherRwy', `要求改用 ${atc.runway === '10' ? '28' : '10'} 跑道`, `${CS}, request runway ${atc.runway === '10' ? '28' : '10'}.`);
      if (atc.stage === 'lineup') add('readyNow', '詢問起飛許可', `${CS}, ready, lined up runway ${atc.runway}.`);
      if (atc.stage === 'pattern' && !atc.cleared && !flags.checkin) {
        add('dwStop', '三邊回報：全停落地', `${CS}, ${side()} downwind runway ${atc.runway}, full stop.`, true);
        add('dwTouch', '三邊回報：觸地重飛', `${CS}, ${side()} downwind runway ${atc.runway}, touch and go.`);
        add('base', '回報四邊', `${CS}, ${side()} base runway ${atc.runway}.`);
        add('final', '回報五邊', `${CS}, final runway ${atc.runway}.`, true);
      }
      if (atc.stage === 'pattern') add('goingAround', '我要重飛', `${CS}, going around.`);
      if (atc.stage === 'enroute') {
        add('return', '請求返場落地', `${CS}, request return for landing.`, atc.mode === 'departure' && !route);
        add('position', '詢問目前位置', `${CS}, request position.`);
        add('higher', '要求爬到 3,500 呎', `${CS}, request climb 3,500.`);
        add('dGuandu', '要求直飛關渡', `${CS}, request direct Guandu.`);
      }
      if (!p.onGround) add('mayday', '宣告緊急狀況', `Mayday, mayday, mayday, ${CS}, request immediate landing.`);
      if (!flags.checkin) add('check', '無線電測試', `${CS}, radio check.`);
      return o;
    };

    atc.freqInfo = () => ({ name: atc.freq === 'ground' ? 'Songshan Ground' : atc.freq === 'tower' ? 'Songshan Tower' : 'Taipei Approach', zh: NAME[atc.freq], freq: FREQ[atc.freq] });
    atc.nextInfo = () => atc.nextFreq && atc.nextFreq !== atc.freq ? { zh: NAME[atc.nextFreq], freq: FREQ[atc.nextFreq] } : null;

    atc.choose = function (id) {
      const opt = atc.options().find(x => x.id === id);
      if (!opt) return;
      if (id === 'tune') { atc.freq = atc.nextFreq; return; }
      const pd = atc.pending;
      if (['readback', 'badread', 'sayagain', 'unable'].includes(id)) atc.pending = null;
      const say = after => tx('player', opt.en, opt.zh, { mine: true, delay: 0.1, urgent: true, after });
      const ctl = atc.freq;
      if (!['readback', 'badread'].includes(id)) flags.waiting = clock + 40;
      const actions = {
        readback: () => say(() => { flags.waiting = clock + 40; if (pd.onRead) pd.onRead(); if (!atc.queue.some(m => !m.mine && !m.ai)) flags.waiting = 0; if (atc.assigned.since) atc.assigned.since = clock; }),
        badread: () => say(() => reply(() => { info(pd.ctl, `${CS}, negative.`, `${CS}，不對。`); pd.again(); })),
        sayagain: () => say(() => reply(() => pd.again())),
        unable: () => say(() => reply(() => {
          if (pd.unable) pd.unable();
          else { if (atc.assigned.since) atc.assigned = {}; info(pd.ctl, `${CS}, roger, maintain present heading, advise able.`, `${CS}，收到，保持現在航向，可以時通知。`); }
        })),
        checkin: () => { const then = flags.checkin; flags.checkin = null; atc.nextFreq = null; say(() => reply(then)); },
        taxi: () => {
          atc.stage = 'taxi';
          atc.squawk = atc.mode === 'pattern' ? '7000' : String(4301 + Math.floor(rng() * 6));
          say(() => reply(() => {
            const via = taxiRoute().via;
            instruct('ground', {
              en: `${CS}, Songshan Ground, runway ${atc.runway}, QNH ${atc.qnh}, squawk ${atc.squawk}, taxi to holding point runway ${atc.runway} via ${via.en}, hold short.`,
              zh: `${CS}，松山地面，使用 ${atc.runway} 跑道，高度撥定 ${atc.qnh}，應答機 ${atc.squawk}，經 ${via.zh} 到 ${atc.runway} 等待點，跑道外等待。`,
              rb: `Holding point runway ${atc.runway} via ${via.en}, hold short, QNH ${atc.qnh}, squawk ${atc.squawk}, ${CS}.`,
              rbZh: `經 ${via.zh} 到 ${atc.runway} 等待點，${atc.qnh}，應答機 ${atc.squawk}，${CS}。`,
              wrong: `Holding point runway ${atc.runway} via ${via.en}, QNH ${atc.qnh - 10}, squawk ${atc.squawk}, ${CS}.`
            });
          }));
        },
        ready: () => {
          flags.wantDeparture = true;
          say(() => reply(() => {
            if (aiOnRunway() || aiFinal()) {
              info('tower', `${CS}, hold short, traffic ${aiFinal() ? 'on final' : 'on the runway'}.`, `${CS}，跑道外等待，${aiFinal() ? '五邊有飛機' : '跑道上有飛機'}。`);
              later(8, tryTakeoff);
            } else if (rng() < 0.4) lineUp(); else clearTakeoff();
          }));
        },
        readyNow: () => say(() => reply(tryTakeoff)),
        otherRwy: () => say(() => reply(() => {
          const want = atc.runway === '10' ? '28' : '10';
          const tail = wind.kt * Math.cos((wind.from - Airport.rwy(want).hdg - 180) * Math.PI / 180);
          if (tail > 5) info(ctl, `${CS}, unable, tailwind ${Math.round(tail)} knots on runway ${want}.`, `${CS}，無法同意，${want} 跑道順風 ${Math.round(tail)} 節。`);
          else if (atc.traffic.length) info(ctl, `${CS}, unable due traffic, expect runway ${atc.runway}.`, `${CS}，因交通無法同意，預計使用 ${atc.runway}。`);
          else changeRunway();
        })),
        dwStop: () => { atc.intent = 'stop'; say(() => reply(sequence)); },
        dwTouch: () => { atc.intent = 'touchgo'; say(() => reply(sequence)); },
        base: () => say(() => reply(() => info('tower', `${CS}, roger, report final.`, `${CS}，收到，五邊回報。`))),
        final: () => say(() => reply(() => {
          if (!player || atc.cleared) return;
          const f = finalInfo(player);
          if (!f.onFinal) info('tower', `${CS}, negative, you are not on final, report final.`, `${CS}，你還沒到五邊，到了再回報。`);
          else if (aiOnRunway()) info('tower', `${CS}, continue approach, traffic on the runway.`, `${CS}，繼續進場，跑道上有飛機。`);
          else clearLanding();
        })),
        goingAround: () => { atc.cleared = false; say(() => reply(() => info('tower', `${CS}, roger, report ${side()} downwind.`, `${CS}，收到，${sideZh()}三邊回報。`))); },
        return: () => say(() => reply(returnToField)),
        position: () => say(() => reply(() => { const t = positionText(player); info(ctl, `${CS}, you are ${t.en}.`, `${CS}，你在${t.zh}。`); })),
        higher: () => say(() => reply(() => {
          if (rng() < 0.35) info(ctl, `${CS}, unable due traffic above, maintain present altitude.`, `${CS}，上方有交通，無法同意，保持現在高度。`);
          else instruct(ctl, {
            en: `${CS}, approved, climb and maintain 3,500.`, zh: `${CS}，同意，爬升保持 3,500 呎。`,
            rb: `Climb 3,500, ${CS}.`, rbZh: `爬升 3,500，${CS}。`, wrong: `Climb 5,500, ${CS}.`,
            apply: () => { atc.assigned.alt = 3500; atc.assigned.since = clock; }
          });
        })),
        dGuandu: () => say(() => reply(() => { route = null; direct('Guandu'); })),
        mayday: () => {
          atc.cleared = true; atc.intent = 'stop'; atc.stage = 'pattern'; route = null; atc.assigned = {}; flags.emergency = true; flags.gaAt = null;
          atc.traffic = atc.traffic.filter(a => a.phase !== 'final' && a.phase !== 'hold');
          say(() => reply(() => instruct(atc.freq, {
            en: `${CS}, roger mayday. Runway ${atc.runway} cleared to land, ${windTxt()}, emergency services standing by.`,
            zh: `${CS}，收到緊急呼叫。${atc.runway} 跑道可以落地，${windZh()}，消防救護已就位。`,
            rb: `Cleared to land runway ${atc.runway}, ${CS}.`, rbZh: `可以落地 ${atc.runway}，${CS}。`, wrong: null
          })));
        },
        check: () => say(() => reply(() => info(ctl, `${CS}, reading you five.`, `${CS}，收訊清晰。`)))
      };
      actions[id]();
    };

    function sequence() {
      if (atc.cleared || atc.stage !== 'pattern') return;
      const t = aiFinal(9000);
      if (t) {
        const mi = Math.max(1, Math.round(t.d / NM));
        instruct('tower', {
          en: `${CS}, number two, traffic ${mi} mile final. Extend downwind, I will call your base.`,
          zh: `${CS}，你是第二順位，五邊 ${mi} 浬有飛機。延長三邊，我通知你轉四邊。`,
          rb: `Extending downwind, number two, ${CS}.`, rbZh: `延長三邊，第二順位，${CS}。`, wrong: `Turning base, number one, ${CS}.`
        });
        flags.extending = true;
        later(15, callBase);
      } else if (chance(0.15)) {
        instruct('tower', {
          en: `${CS}, make one ${side()} three sixty for spacing, then report downwind.`,
          zh: `${CS}，為了隔離，向${sideZh()}盤旋一圈，之後三邊回報。`,
          rb: `${side()[0].toUpperCase() + side().slice(1)} three sixty, ${CS}.`, rbZh: `向${sideZh()}盤旋一圈，${CS}。`,
          wrong: `${side() === 'left' ? 'Right' : 'Left'} three sixty, ${CS}.`
        });
      } else if (chance(0.18)) {
        flags.extending = true;
        instruct('tower', {
          en: `${CS}, extend downwind, I will call your base.`, zh: `${CS}，延長三邊，我通知你轉四邊。`,
          rb: `Extending downwind, ${CS}.`, rbZh: `延長三邊，${CS}。`, wrong: `Turning base, ${CS}.`
        });
        later(20 + rng() * 15, callBase);
      } else info('tower', `${CS}, number one, report final.`, `${CS}，你是第一順位，五邊回報。`);
    }
    function callBase() {
      if (!flags.extending || atc.stage !== 'pattern') return;
      if (aiFinal(3000)) return later(5, callBase);
      flags.extending = false;
      instruct('tower', {
        en: `${CS}, turn base now.`, zh: `${CS}，現在轉四邊。`,
        rb: `Turning base, ${CS}.`, rbZh: `轉四邊，${CS}。`, wrong: `Extending downwind, ${CS}.`
      });
    }

    // ---- 電腦飛機 ----
    function spawn() {
      spawnCount++;
      const type = spawnCount % 2 ? 'arr' : 'dep', num = 200 + Math.floor(rng() * 700), cs = `Formosa ${num}`;
      const rwy = atc.runway, r = Airport.rwy(rwy), zhCs = `Formosa ${num}`;
      const a = { cs, type, rwy, model: 'ATR', hdg: r.hdg, t: 0 };
      if (type === 'arr') {
        a.phase = 'final'; a.d = 8500; a.spd = 62;
        atc.traffic.push(a); moveAI(a, 0);
        tx(cs, `Songshan Tower, ${cs}, ${Math.round(a.d / NM)} miles final runway ${rwy}.`, `松山塔台，${zhCs}，${rwy} 跑道五邊 ${Math.round(a.d / NM)} 浬。`, { ai: true });
        tx('tower', `${cs}, ${windTxt()}, runway ${rwy}, cleared to land.`, `${zhCs}，${rwy} 跑道可以落地。`, { ai: true });
        tx(cs, `Cleared to land runway ${rwy}, ${cs}.`, `可以落地 ${rwy}，${zhCs}。`, { ai: true });
      } else {
        const p = Airport.pos(-r.sign * 1140, 100);
        Object.assign(a, { phase: 'hold', e: p.e, n: p.n, h: 0, spd: 0, hdg: (r.hdg + 270 * r.sign + 360) % 360 });
        atc.traffic.push(a);
        tx(cs, `Songshan Tower, ${cs}, holding short runway ${rwy}, ready for departure.`, `松山塔台，${zhCs}，${rwy} 跑道外，準備起飛。`, { ai: true });
      }
    }
    function moveAI(a, dt) {
      const r = Airport.rwy(a.rwy);
      a.t += dt;
      if (a.phase === 'final' || a.phase === 'rollout' || a.phase === 'vacate') {
        if (a.phase === 'vacate') {
          a.cross += 9 * dt;
          const p = Airport.pos(a.along, a.cross);
          a.e = p.e; a.n = p.n; a.h = 0; a.hdg = Airport.RWY_HDG + 90;
          if (a.cross > 260) a.done = true;
          return;
        }
        a.d -= a.spd * dt;
        const along = -r.sign * (Airport.HALF + a.d);
        const p = Airport.pos(along, 0);
        a.e = p.e; a.n = p.n;
        a.h = a.phase === 'final' ? Math.max(0, (a.d + 250) * 0.0524) : 0;
        a.hdg = r.hdg;
        if (a.phase === 'final') {
          if (a.d < 1100 && player && (onRunway(player) || atc.stage === 'lineup' || atc.stage === 'takeoff' && player.onGround)) {
            a.phase = 'climb'; a.spd = 70;
            tx('tower', `${a.cs}, go around.`, `${a.cs}，重飛。`, { ai: true });
            tx(a.cs, `Going around, ${a.cs}.`, `重飛中，${a.cs}。`, { ai: true });
          } else if (a.d < -250) a.phase = 'rollout';
        } else {
          a.spd = Math.max(9, a.spd - 3.2 * dt);
          if (a.spd <= 9 && a.d < -Airport.HALF + 500) { a.phase = 'vacate'; a.along = along; a.cross = 0; }
        }
        return;
      }
      if (a.phase === 'hold') {
        if (a.t > 14 && !aiOnRunway() && !aiFinal(4500) && !playerOwnsRunway() && !flags.wantDeparture && !(player && atc.stage === 'pattern' && finalInfo(player).onFinal)) {
          a.phase = 'lineup'; a.t = 0;
          tx('tower', `${a.cs}, runway ${a.rwy}, cleared for take-off.`, `${a.cs}，${a.rwy} 跑道可以起飛。`, { ai: true });
          tx(a.cs, `Cleared for take-off runway ${a.rwy}, ${a.cs}.`, `可以起飛 ${a.rwy}，${a.cs}。`, { ai: true });
        }
        return;
      }
      if (a.phase === 'lineup') {
        const to = Airport.pos(-r.sign * 1140, 0), k = Math.min(1, a.t / 14), from = Airport.pos(-r.sign * 1140, 100);
        a.e = from.e + (to.e - from.e) * k; a.n = from.n + (to.n - from.n) * k;
        if (k >= 1) { a.phase = 'roll'; a.hdg = r.hdg; a.d = 0; a.t = 0; }
        return;
      }
      // roll / climb
      a.spd = Math.min(90, a.spd + 2.6 * dt);
      const rad = a.hdg * Math.PI / 180;
      a.e += Math.sin(rad) * a.spd * dt; a.n += Math.cos(rad) * a.spd * dt;
      if (a.spd > 58) a.h += 9 * dt;
      if (a.phase === 'roll' && a.h > 40) a.phase = 'climb';
      if (a.h > 1200 || dist(a, Airport.mid) > 14000) a.done = true;
    }

    // ---- 主迴圈 ----
    atc.update = function (dt, p, busy) {
      player = p; clock += dt;
      // 無線電
      if (atc.current) {
        atc.current.dur -= dt;
        if (atc.current.dur <= 0 && (!busy || atc.current.dur < -6)) { const m = atc.current; atc.current = null; if (!m.mine && !m.ai) flags.waiting = 0; if (m.after) m.after(); }
      } else if (atc.queue.length && !(atc.pending && atc.queue[0].ai)) {
        atc.queue[0].wait -= dt;
        if (atc.queue[0].wait <= 0) {
          atc.current = atc.queue.shift();
          atc.log.push(atc.current); if (atc.log.length > 60) atc.log.shift();
          if (opts.onTx) opts.onTx(atc.current);
        }
      }
      const due = timers.filter(t => t.t <= clock); timers = timers.filter(t => t.t > clock); due.forEach(t => t.fn());

      // 覆誦逾時
      const pd = atc.pending;
      if (pd && !atc.current && !atc.queue.some(m => !m.ai)) {
        pd.age += dt;
        if (pd.age > (real ? 14 : 30)) {
          pd.age = 0; pd.tries++;
          if (pd.tries === 1) info(pd.ctl, `${CS}, acknowledge.`, `${CS}，請覆誦。`);
          else if (pd.tries === 2) info(pd.ctl, `${CS}, how do you read?`, `${CS}，聽得到嗎？`);
          else { violate('指令沒有覆誦'); if (pd.onRead) pd.onRead(); atc.pending = null; }
        }
      }

      for (const a of atc.traffic) moveAI(a, dt);
      atc.traffic = atc.traffic.filter(a => !a.done);
      nextSpawn -= dt;
      if (nextSpawn <= 0) {
        nextSpawn = 75 + rng() * 70;
        if (atc.traffic.length < 2 && !flags.emergency) spawn();
      }

      const c = Airport.rc(p.e, p.n);
      // 闖跑道 / 未獲許可起飛
      if (onRunway(p) && ['cold', 'taxi', 'holdshort', 'taxiin'].includes(atc.stage) && !flags.incursion) {
        flags.incursion = true; violate('未經許可進入跑道');
        info('tower', `${CS}, stop immediately, you are entering an active runway without clearance.`, `${CS}，立刻停住，你未經許可進入使用中的跑道。`, { urgent: true });
      }
      if (!onRunway(p)) flags.incursion = false;
      if (!p.onGround && p.aglFt > 30 && ['cold', 'taxi', 'holdshort', 'lineup', 'taxiin'].includes(atc.stage)) {
        violate('未獲起飛許可就起飛');
        info('tower', `${CS}, you departed without clearance. Make ${side()} closed traffic and call me after landing.`, `${CS}，你沒有許可就起飛。加入${sideZh()}起落航線，落地後打電話給我。`, { urgent: true });
        atc.stage = 'pattern'; atc.freq = 'tower'; atc.pending = null;
      }
      // 禁航區
      const R = Airport.RESTRICTED;
      if (!p.onGround && dist(p, R) < R.r) {
        if (!flags.restricted) {
          flags.restricted = true; violate('飛入禁航區');
          info(atc.freq, `${CS}, you are entering the restricted area, turn north immediately.`, `${CS}，你正進入禁航區，立刻向北轉。`, { urgent: true });
        }
      } else flags.restricted = false;

      if (atc.stage === 'taxi' && p.onGround && p.gs < 4 && atc.route && atc.route.hold && dist(p, atc.route.hold) < 55 && !pd) {
        atc.stage = 'holdshort';
        if (atc.freq !== 'tower') freqChange('tower', () => info('tower', `${CS}, Songshan Tower, roger, hold short runway ${atc.runway}.`, `${CS}，松山塔台，收到，${atc.runway} 跑道外等待。`));
      }

      // 起飛後
      if (atc.stage === 'takeoff' && !p.onGround && p.aglFt > 500) {
        if (atc.mode === 'pattern' || atc.intent === 'touchgo' || flags.again) { atc.stage = 'pattern'; atc.intent = 'stop'; }
        else {
          atc.stage = 'departing';
          freqChange('approach', () => {
            info('approach', `${CS}, Taipei Approach, radar contact, ${positionText(player).en}.`, `${CS}，台北近場，雷達識別，${positionText(player).zh}。`);
            startRoute();
          });
        }
      }

      // 航路 / 導引
      if (atc.stage === 'enroute' && !atc.pending && !atc.current && !atc.queue.length) {
        if (flags.returning && dist(p, Airport.POINTS[flags.returning]) < 1500) {
          flags.returning = null; atc.stage = 'inbound';
          freqChange('tower', () => joinPattern());
        } else if (route) {
          const s = route.steps[route.i], age = clock - route.since;
          if (s.direct && (dist(p, Airport.POINTS[s.direct]) < 1300 || age > 240)) nextStep();
          else if (s.hdg !== undefined && age > 55) nextStep();
          else if (s.traffic && age > 25) nextStep();
          else if (s.toFinal) {
            const ip = intercept();
            if (dist(p, ip) < 1500) {
              route = null; atc.stage = 'inbound'; atc.assigned = {};
              vector(rw().hdg - rw().sign * 0, null, [`intercept final runway ${atc.runway}, cleared visual approach`, `攔截 ${atc.runway} 五邊，可以目視進場`]);
              later(9, () => freqChange('tower', () => { atc.stage = 'pattern'; info('tower', `${CS}, Songshan Tower, report final runway ${atc.runway}.`, `${CS}，松山塔台，${atc.runway} 五邊回報。`); }));
            } else if (age > 22 && (atc.assigned.hdg === undefined || Math.abs(diff(atc.assigned.hdg, bearing(p, vectorTarget(p)))) > 15)) { route.since = clock; vectorFinal(false); }
          }
        }
      }

      // 偏離指定值
      if (atc.assigned.direct && dist(p, Airport.POINTS[atc.assigned.direct]) < 1300) delete atc.assigned.direct;
      const as = atc.assigned;
      if (atc.stage === 'enroute' && as.since && !atc.pending && !p.onGround) {
        const age = clock - as.since;
        const want = as.direct ? bearing(p, Airport.POINTS[as.direct]) : as.hdg;
        const offHdg = want !== undefined && age > 30 && Math.abs(diff(p.hdg, want)) > (as.direct ? 30 : 18);
        const offAlt = as.alt && age > 100 && Math.abs(p.altFt - as.alt) > 250;
        flags.dev = offHdg || offAlt ? (flags.dev || 0) + dt : 0;
        if (flags.dev > 12) {
          flags.dev = 0; as.since = clock - 15;
          if (offHdg) { violate(as.direct ? '偏離直飛航路' : '偏離指定航向'); info(atc.freq, `${CS}, ${as.direct ? 'confirm proceeding direct ' + as.direct : 'confirm flying heading ' + h3(as.hdg)}?`, `${CS}，確認${as.direct ? '直飛' + Airport.POINTS[as.direct].zh : '航向 ' + h3(as.hdg)}？`); }
          else { violate('偏離指定高度'); info(atc.freq, `${CS}, check altitude, assigned ${ft(as.alt)} feet.`, `${CS}，檢查高度，指定 ${ft(as.alt)} 呎。`); }
        }
      }

      // 五邊
      if (atc.stage === 'pattern' && !p.onGround) {
        const f = finalInfo(p);
        if (f.onFinal && !flags.goneAround) {
          if (!atc.cleared && f.d < 2600 && !flags.asked) {
            flags.asked = true;
            if (aiOnRunway()) info('tower', `${CS}, continue approach, traffic on the runway, expect late clearance.`, `${CS}，繼續進場，跑道上有飛機，稍後給許可。`);
            else clearLanding();
          }
          if (!atc.cleared && flags.asked && !aiOnRunway() && f.d > 500 && f.d < 1800 && !atc.queue.length && !atc.current) clearLanding();
          if (!atc.cleared && f.d < 450 && aiOnRunway()) goAround('traffic on the runway', '跑道上有飛機');
          if (atc.cleared && flags.gaAt && f.d < flags.gaAt) { flags.randomGA = true; goAround(pick(['vehicle on the runway', 'birds on the runway']), '跑道上有狀況'); }
        } else if (!f.onFinal && (f.d > 3000 || Math.abs(diff(p.hdg, rw().hdg)) > 100)) { flags.asked = false; flags.goneAround = false; }
      }

      // 落地後
      if (atc.stage === 'rollout' && p.onGround && p.gs < 30 && !flags.vacate) {
        flags.vacate = true;
        const r = Nav.runway('RCSS', atc.runway), along = Nav.rwc(r, p).along;
        const full = Nav.exitRoute('RCSS', atc.runway, along + 60, atc.stand.ref);
        let k = 0; while (k < full.pts.length - 1 && Math.abs(Nav.rwc(r, full.pts[k]).cross) < 85) k++;
        flags.arr = { full, k };
        atc.route = { pts: [{ e: p.e, n: p.n }, ...full.pts.slice(0, k + 1)] };
        const ex = Nav.phon(full.exit);
        instruct('tower', {
          en: `${CS}, vacate via ${ex}, contact Ground ${FREQ.ground} when clear.`,
          zh: `${CS}，由 ${full.exit} 脫離跑道，脫離後聯絡地面 ${FREQ.ground}。`,
          rb: `Vacate via ${ex}, ground ${FREQ.ground}, ${CS}.`,
          rbZh: `${full.exit} 脫離，地面 ${FREQ.ground}，${CS}。`,
          wrong: `Vacate right, ${CS}.`
        });
      }
      if (atc.stage === 'rollout' && Math.abs(c.cross) > 75 && p.gs < 15 && !atc.pending && !atc.current) {
        atc.stage = 'taxiin'; atc.nextFreq = 'ground'; if (!real) atc.freq = 'ground';
        flags.checkin = () => {
          const a = flags.arr, pts = a.full.pts.slice(a.k), via = Nav.via({ pts, refs: a.full.refs.slice(a.k) });
          atc.route = { pts: [{ e: player.e, n: player.n }, ...pts] };
          instruct('ground', {
            en: `${CS}, taxi to stand ${atc.stand.ref} via ${via.en}.`, zh: `${CS}，經 ${via.zh} 回 ${atc.stand.ref} 號停機位。`,
            rb: `Stand ${atc.stand.ref} via ${via.en}, ${CS}.`, rbZh: `經 ${via.zh} 回 ${atc.stand.ref}，${CS}。`, wrong: `Holding point via ${via.en}, ${CS}.`
          });
        };
      }
      if (atc.stage === 'taxiin' && p.gs < 1 && dist(p, atc.stand) < 35) {
        atc.stage = 'done'; atc.pending = null; flags.checkin = null; atc.route = null;
        if (opts.onDone) opts.onDone();
      }

      if (clock > runwayChangeAt) {
        const f = finalInfo(p);
        const busy = atc.stage === 'takeoff' || atc.stage === 'lineup' || atc.cleared || atc.pending || ['rollout', 'taxiin', 'done', 'cold', 'departing', 'inbound'].includes(atc.stage) || (atc.stage === 'pattern' && f.onFinal) || (route && route.final && dist(p, intercept()) < 3000);
        if (!busy) { runwayChangeAt = Infinity; changeRunway(); }
      }
    };

    atc.touchdown = function (td) {
      if (!['pattern', 'takeoff', 'inbound'].includes(atc.stage)) return;
      if (atc.stage === 'takeoff' && !atc.cleared) return;
      if (!atc.cleared) violate('沒有落地許可就落地');
      atc.pending = null;
      if (atc.cleared && atc.intent === 'touchgo') { atc.stage = 'takeoff'; flags.again = true; }
      else { atc.stage = 'rollout'; flags.vacate = false; }
      atc.cleared = false; flags.asked = false; flags.gaAt = null;
    };

    // 測試與特殊起始位置用
    atc.startAt = function (where) {
      if (where === 'runway') { atc.stage = 'lineup'; atc.freq = 'tower'; later(5, tryTakeoff); }
      if (where === 'final') { atc.stage = 'pattern'; atc.freq = 'tower'; later(2, () => info('tower', `${CS}, Songshan Tower, runway ${atc.runway}, report final.`, `${CS}，松山塔台，${atc.runway} 跑道，五邊回報。`)); }
    };
    atc.changeRunway = changeRunway;
    return atc;
  }

  function bestRunway(wind) {
    return Math.cos((wind.from - 100) * Math.PI / 180) >= 0 ? '10' : '28';
  }

  // 把畫面文字轉成無線電念法
  const WORDS = ['zero', 'one', 'two', 'tree', 'four', 'fife', 'six', 'seven', 'eight', 'niner'];
  function spoken(text) {
    const digits = s => s.split('').map(d => WORDS[+d]).join(' ');
    return text
      .replace(/(\d{1,2}),(\d)(\d)\d/g, (_, t, h) => `${digits(t)} thousand${+h ? ' ' + WORDS[+h] + ' hundred' : ''}`)
      .replace(/(\d+)\.(\d+)/g, (_, a, b) => `${digits(a)} decimal ${digits(b)}`)
      .replace(/\d+/g, digits)
      .replace(/QNH/g, 'Q N H');
  }

  const ATC = { create, spoken, bestRunway, FREQ, NAME };
  g.ATC = ATC;
  if (typeof module !== 'undefined') module.exports = ATC;
})(typeof window !== 'undefined' ? window : globalThis);
