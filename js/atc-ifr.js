// 航班（IFR）管制：放行、地面、塔台、離場、區管、進場。純邏輯，不碰畫面和聲音。
// 頻率與程序參考一般民航做法，非正式航圖。
(function (g) {
  const Lib = g.Nav ? g : require('./nav.js');
  const Traffic = g.Traffic || require('./traffic.js');
  const Nav = Lib.Nav, NM = Nav.NM;
  // 廣體機的呼號後面要加 Heavy（建立時依機型設定）
  let CS = 'Bravo 801';
  const deg = r => r * 180 / Math.PI, rad = d => d * Math.PI / 180;
  const diff = (a, b) => ((a - b + 540) % 360) - 180;
  const h3 = h => String(Math.round(h / 5) * 5 % 360 || 360).padStart(3, '0');
  const num = a => a.toLocaleString('en-US');
  const altEn = a => a >= 13000 ? `flight level ${Math.round(a / 100)}` : `${num(a)} feet`;
  const altZh = a => a >= 13000 ? `FL${Math.round(a / 100)}` : `${num(a)} 呎`;
  const CARD = [['north', '北'], ['northeast', '東北'], ['east', '東'], ['southeast', '東南'], ['south', '南'], ['southwest', '西南'], ['west', '西'], ['northwest', '西北']];
  const card = h => CARD[Math.round(h / 45) % 8];

  function create(opts) {
    const rng = opts.rng || Math.random;
    CS = opts.superJet ? 'Bravo 801 Super' : opts.heavy ? 'Bravo 801 Heavy' : 'Bravo 801';
    const real = opts.level === 'real';
    const rate = opts.events === undefined ? 1 : opts.events;
    const chance = p => rng() < p * [0.35, 1, 1.8][rate];
    const pick = a => a[Math.floor(rng() * a.length)];
    const wind = opts.wind, qnh = opts.qnh || 1013;
    const arrW = opts.arrWind || wind, arrQnh = opts.arrQnh || qnh;
    const dep = Nav.airports[opts.dep];
    let arr = Nav.airports[opts.arr];
    const routeKey = opts.routeKey || 'direct';
    const routeDef = Nav.route(dep.icao, arr.icao, routeKey);
    const fixes = routeDef.via;

    let depRwy = opts.depRwy || Nav.activeRunways(dep.icao, wind)[0].id;
    let arrRwy = opts.arrRwy || Nav.activeRunways(arr.icao, arrW)[0].id;
    const east = arr.center.e > dep.center.e;
    const gc = Nav.dist(dep.center, arr.center) / NM;
    const cruise = Math.min(opts.ceil || 45000, gc < 40 ? 6000 : gc < 130 ? 15000 : east ? 35000 : 36000);
    const makePlan = () => Nav.flightPlan(dep.icao, depRwy, arr.icao, arrRwy, routeDef.id, cruise);
    const nav = { plan: makePlan(), wp: 1, from: null };

    const station = (id, name, zh, freq) => ({ id, name, zh, freq });
    const ctlOf = a => station('ctl_' + a.acc.id, a.acc.name, a.acc.zh, a.acc.freq);
    const appZh = a => a.appZh;
    const S = {
      del: station('del', `${dep.zone} Delivery`, `${dep.zh}放行`, dep.delivery),
      gnd: station('gnd', `${dep.zone} Ground`, `${dep.zh}地面`, dep.ground),
      twr: station('twr', `${dep.zone} Tower`, `${dep.zh}塔台`, dep.tower),
      dep: station('dep', dep.app, appZh(dep), dep.appF),
      ctl1: ctlOf(dep), ctl2: dep.acc.id !== arr.acc.id ? ctlOf(arr) : null,
      app: station('app', arr.app, appZh(arr), arr.appF),
      atwr: station('atwr', `${arr.zone} Tower`, `${arr.zh}塔台`, arr.tower),
      agnd: station('agnd', `${arr.zone} Ground`, `${arr.zh}地面`, arr.ground)
    };

    const atc = {
      CS, dep, arr, nav, cruise, stations: S, stage: 'cold', freq: S.del, nextFreq: null, pending: null,
      assigned: {}, route: null, hold: false, cleared: false, squawk: null, traffic: [], violations: [], log: [], queue: [], current: null,
      get depRwy() { return depRwy; }, get arrRwy() { return arrRwy; }, qnh, wind, arrWind: arrW, arrQnh,
    };
    // 轉降：可去的最近三座機場（跑道要夠長）
    atc.alternates = function () {
      if (!player || player.onGround || !['departing', 'climb', 'cruise', 'descent', 'approach'].includes(atc.stage)) return [];
      return Object.values(Nav.airports).filter(a => a.icao !== arr.icao && a.ends.some(r => r.len > (opts.minRunway || 1500)))
        .map(a => ({ icao: a.icao, city: a.city, zh: a.zh, nm: Math.round(Nav.dist(player, a.center) / NM) })).filter(a => a.nm >= (player.altFt - 3000) / 318 * 0.8).sort((a, b) => a.nm - b.nm).slice(0, 3);
    };
    atc.divert = function (icao) {
      const to = Nav.airports[icao];
      if (!to || !atc.alternates().some(a => a.icao === icao)) return false;
      const from = atc.freq;
      tx(CS, `${from.name}, ${CS}, request diversion to ${to.city}.`, `${from.zh}，${CS}，請求轉降${to.zh}。`, { mine: true });
      arr = to; atc.arr = to;
      arrRwy = Nav.activeRunways(to.icao, arrW)[0].id;
      atc.arrStand = Nav.stand(to.icao, Nav.stands(to.icao)[Math.floor(rng() * Nav.stands(to.icao).length)].ref);
      Object.assign(S.app, { name: to.app, zh: to.appZh, freq: to.appF });
      Object.assign(S.atwr, { name: `${to.zone} Tower`, zh: `${to.zh}塔台`, freq: to.tower });
      Object.assign(S.agnd, { name: `${to.zone} Ground`, zh: `${to.zh}地面`, freq: to.ground });
      const plan = Nav.divertPlan(player, to.icao, arrRwy, Math.round(player.altFt / 1000) * 1000);
      nav.plan.splice(0, nav.plan.length, ...plan); nav.wp = 1; nav.from = null;
      atc.assigned = {}; atc.stage = 'cruise'; flags.descentGiven = false; flags.checkin = false; atc.nextFreq = null; atc.pending = null;
      info(from, `${CS}, cleared to divert to ${to.city}, proceed direct ${plan[1].name}, expect ILS runway ${arrRwy}.`, `${CS}，同意轉降${to.zh}，直飛 ${plan[1].name}，預計 ${arrRwy} 跑道。`);
      later(3, startDescent);
      return true;
    };
    // 自己轉頻率：轉對了管制員才聽得到你
    atc.tune = function (freq) {
      if (atc.nextFreq && Math.abs(+freq - +atc.nextFreq.freq) < 0.004) { atc.freq = atc.nextFreq; return true; }
      return Math.abs(+freq - +atc.freq.freq) < 0.004;
    };

    atc.depStand = Nav.stand(dep.icao, opts.depStand);
    atc.arrStand = Nav.stand(arr.icao, opts.arrStand);
    atc.runway = depRwy;

    let timers = [], clock = 0, flags = {}, player = null, crossings = [], vec = null, nextSpawn = 2, nextChatter = 25;
    const later = (sec, fn) => timers.push({ t: clock + sec, fn });
    const onGroundStages = ['cold', 'cleared', 'pushing', 'pushed', 'taxi', 'holdshort', 'vacated', 'taxiin'];
    const windTxt = (w = wind) => `wind ${h3(w.from)} degrees ${Math.round(w.kt)} knots`;
    const windZh = (w = wind) => `風向 ${h3(w.from)}、${Math.round(w.kt)} 節`;
    const violate = zh => { atc.violations.push({ t: clock, zh }); if (opts.onViolation) opts.onViolation(zh); };
    const assign = a => {
      if (a.spd && opts.maxSpd) a.spd = Math.min(a.spd, opts.maxSpd);
      Object.assign(atc.assigned, a, { since: clock });
      if (a.hdg !== undefined) delete atc.assigned.direct;
      if (a.direct) delete atc.assigned.hdg;
      if (opts.onAssign) opts.onAssign(a);
    };

    // ---- 無線電 ----
    function tx(who, en, zh, o = {}) {
      const m = { who: who.name || who, en, zh, wait: o.delay || 0.6, after: o.after, mine: o.mine, ai: o.ai, dur: 1.0 + en.split(/\s+/).length * 0.34 };
      if (o.urgent) { atc.queue = atc.queue.filter(x => !x.ai); atc.queue.unshift(m); m.wait = o.delay || 0.1; if (atc.current && atc.current.ai) atc.current = null; }
      else atc.queue.push(m);
      return m;
    }
    const info = (st, en, zh, o) => tx(st, en, zh, o);
    function instruct(st, i) {
      // 前一個指令還沒覆誦完就先排隊，避免互相蓋掉
      if (!i.urgent && (atc.pending || atc.queue.some(m => m.instr) || (atc.current && atc.current.instr))) return later(3, () => instruct(st, i));
      const issue = prefix => {
        tx(st, (prefix || '') + i.en, i.zh, {
          urgent: i.urgent, delay: i.delay,
          after: () => { atc.pending = { ...i, ctl: st, age: 0, tries: 0, again: () => issue('I say again, ') }; }
        }).instr = true;
      };
      atc.pending = null;
      issue();
    }
    const reply = (fn, d = 0.6) => later(d + rng() * 0.8, fn);
    function handoff(st, then, sayEn, sayZh) {
      instruct(atc.freq, {
        en: `${CS}, contact ${st.name} ${st.freq}.`, zh: `${CS}，聯絡${st.zh} ${st.freq}。`,
        rb: `${st.freq}, ${CS}.`, rbZh: `${st.freq}，${CS}。`,
        wrong: `${(parseFloat(st.freq) + (rng() < 0.5 ? 0.4 : -0.2)).toFixed(1)}, ${CS}.`,
        onRead: () => { atc.nextFreq = st; flags.checkin = then; flags.sayEn = sayEn; flags.sayZh = sayZh; if (!real) atc.freq = st; }
      });
    }

    // ---- 滑行 ----
    // 要穿越其他跑道時，在每個穿越點前 80 公尺把路線切成幾段
    function splitCrossings(icao, route, ownPair) {
      const pts = [route.pts[0]];
      for (let i = 1; i < route.pts.length; i++) {
        const a = route.pts[i - 1], b = route.pts[i], steps = Math.ceil(Nav.dist(a, b) / 12) || 1;
        for (let k = 1; k <= steps; k++) pts.push({ e: a.e + (b.e - a.e) * k / steps, n: a.n + (b.n - a.n) * k / steps });
      }
      const parts = []; let start = 0, inside = null;
      // 落地後脫離跑道那一段不用許可；離開後如果路線又穿回同一條跑道，照樣要許可
      const fromRwy = (x => !!x && x.pair === ownPair)(Nav.onAnyRunway(icao, pts[0], 10));
      let left = false;
      for (let i = 0; i < pts.length; i++) {
        const x = Nav.onAnyRunway(icao, pts[i], 10);
        if (fromRwy && !x) left = true;
        if (!x || (x.pair === ownPair && !left)) { inside = null; continue; }
        if (x.pair === inside) continue;
        inside = x.pair;
        let j = i;
        while (j > start && Math.abs(Nav.rwc(x, pts[j]).cross) < 80) j--;
        // 已經停在很靠近跑道的地方，就在原地等許可
        if (j - start < 1) { if (i - start < 2) continue; j = start + 1; }
        parts.push({ pts: pts.slice(start, j + 1), hold: pts[j], pair: x.pair });
        start = j;
      }
      parts.push({ pts: pts.slice(start), pair: null });
      return parts;
    }
    function setTaxi(icao, route, ownPair) {
      crossings = splitCrossings(icao, route, ownPair);
      atc.route = { pts: crossings[0].pts, hold: route.hold, full: route };
    }
    const nextCross = () => crossings.length && crossings[0].pair ? crossings[0] : null;
    function crossZh() { return crossings.filter(c => c.pair).map(c => c.pair); }

    function taxiOut(st, prefix, prefixZh) {
      const r = Nav.departureRoute(dep.icao, player, depRwy);
      const via = Nav.via(r);
      setTaxi(dep.icao, r, null);
      const x = crossZh();
      atc.stage = 'taxi';
      instruct(st, {
        en: `${CS}, ${prefix || ''}runway ${depRwy}, taxi to holding point via ${via.en}${x.length ? `, hold short of runway ${x[0]}` : ''}, QNH ${qnh}.`,
        zh: `${CS}，${prefixZh || ''}使用 ${depRwy} 跑道，經 ${via.zh} 滑到等待點${x.length ? `，在 ${x[0]} 跑道前等待` : ''}，高度撥定 ${qnh}。`,
        rb: `Runway ${depRwy} via ${via.en}${x.length ? `, holding short of runway ${x[0]}` : ''}, QNH ${qnh}, ${CS}.`,
        rbZh: `${depRwy} 跑道，經 ${via.zh}${x.length ? `，${x[0]} 前等待` : ''}，${qnh}，${CS}。`,
        wrong: `Runway ${depRwy} via ${via.en}${x.length ? `, cross runway ${x[0]}` : ''}, QNH ${qnh - 10}, ${CS}.`
      });
      flags.groundEvent = chance(0.3) ? clock + 30 + rng() * 40 : null;
    }
    function clearCross() {
      const c = crossings[0];
      c.asked = true;
      instruct(atc.freq, {
        en: `${CS}, cross runway ${c.pair}.`, zh: `${CS}，穿越 ${c.pair} 跑道。`,
        rb: `Cross runway ${c.pair}, ${CS}.`, rbZh: `穿越 ${c.pair} 跑道，${CS}。`, wrong: `Holding short, ${CS}.`,
        onRead: () => {
          flags.crossingOk = c.pair;
          crossings.shift();
          atc.route = { ...atc.route, pts: crossings[0].pts };
        }
      });
    }

    // ---- 起飛 ----
    function lineUp() {
      atc.stage = 'lineup';
      const r = atc.route && atc.route.full && atc.route.full.entryNode ? atc.route.full : Nav.departureRoute(dep.icao, player, depRwy);
      const rw = Nav.runway(dep.icao, depRwy);
      atc.route = { pts: [{ e: player.e, n: player.n }, r.entryNode, r.entry, Nav.off(r.entry, rw.hdg, 45)] };
      instruct(S.twr, {
        en: `${CS}, runway ${depRwy}, line up and wait.`, zh: `${CS}，進 ${depRwy} 跑道對正等待。`,
        rb: `Line up and wait runway ${depRwy}, ${CS}.`, rbZh: `進 ${depRwy} 跑道對正等待，${CS}。`,
        wrong: `Cleared for take-off runway ${depRwy}, ${CS}.`,
        unable: () => { atc.stage = 'holdshort'; atc.route = null; info(S.twr, `${CS}, roger, hold short.`, `${CS}，收到，在跑道外等待。`); }
      });
      later(16 + rng() * 14, tryTakeoff);
    }
    function tryTakeoff() {
      if (atc.stage !== 'lineup' && !(atc.stage === 'holdshort' && flags.ready)) return;
      if (atc.pending || aiBlocking(dep.icao, depRwy)) return later(6, tryTakeoff);
      clearTakeoff();
    }
    function clearTakeoff() {
      atc.stage = 'takeoff'; flags.ready = false;
      const first = nav.plan[1];
      instruct(S.twr, {
        en: `${CS}, ${windTxt()}, runway ${depRwy}, cleared for take-off.`,
        zh: `${CS}，${windZh()}，${depRwy} 跑道，可以起飛。`,
        rb: `Cleared for take-off runway ${depRwy}, ${CS}.`, rbZh: `可以起飛 ${depRwy} 跑道，${CS}。`,
        wrong: `Line up and wait runway ${depRwy}, ${CS}.`,
        unable: () => { atc.stage = 'holdshort'; info(S.twr, `${CS}, roger, hold position, advise when ready.`, `${CS}，收到，原地等待，準備好再通知。`); }
      });
      if (first && chance(0.1) && !flags.cancelled) later(8, () => { if (atc.stage === 'takeoff' && player.onGround && player.gs < 60) cancelTakeoff(); });
    }
    function cancelTakeoff() {
      flags.cancelled = true;
      // 已經越過等待點就算在跑道上，不再要求退回
      atc.stage = Math.abs(Nav.rwc(Nav.runway(dep.icao, depRwy), player).cross) < 65 ? 'lineup' : 'holdshort';
      instruct(S.twr, {
        urgent: true,
        en: `${CS}, hold position, cancel take-off, I say again, cancel take-off, vehicle on the runway.`,
        zh: `${CS}，原地停住，取消起飛，重複，取消起飛，跑道上有車輛。`,
        rb: `Holding, ${CS}.`, rbZh: `停住等待，${CS}。`, wrong: `Cleared for take-off, ${CS}.`
      });
      later(25, () => { flags.ready = true; tryTakeoff(); });
    }

    // ---- 空中指令 ----
    function heading(hdg, extraEn, extraZh, o = {}) {
      hdg = Math.round(hdg / 5) * 5 % 360 || 360;
      const d = diff(hdg, player.hdg), turn = Math.abs(d) < 8 ? 'fly' : d > 0 ? 'turn right' : 'turn left';
      const turnZh = { fly: '保持', 'turn right': '右轉', 'turn left': '左轉' }[turn];
      const alt = o.alt, spd = o.spd && Math.min(o.spd, opts.maxSpd || o.spd);
      const extraA = alt ? `, ${alt > player.altFt ? 'climb' : 'descend'} and maintain ${altEn(alt)}` : '';
      const extraS = spd ? `, ${spd < player.ias ? 'reduce' : 'increase'} speed ${spd} knots` : '';
      const rbHead = turn === 'fly' ? 'Heading' : turn[0].toUpperCase() + turn.slice(1) + ' heading';
      instruct(atc.freq, {
        urgent: o.urgent,
        en: `${CS}, ${turn} heading ${h3(hdg)}${extraA}${extraS}${extraEn ? ', ' + extraEn : ''}.`,
        zh: `${CS}，${turnZh}航向 ${h3(hdg)}${alt ? `，高度 ${altZh(alt)}` : ''}${spd ? `，速度 ${spd}` : ''}${extraZh ? '，' + extraZh : ''}。`,
        rb: `${rbHead} ${h3(hdg)}${alt ? ', ' + altEn(alt) : ''}${spd ? ', speed ' + spd : ''}, ${CS}.`,
        rbZh: `${turnZh}航向 ${h3(hdg)}${alt ? '，' + altZh(alt) : ''}${spd ? '，速度 ' + spd : ''}，${CS}。`,
        wrong: `Heading ${h3((hdg + 50) % 360)}${alt ? ', ' + altEn(alt) : ''}, ${CS}.`,
        onRead: () => assign({ hdg, ...(alt ? { alt } : {}), ...(spd ? { spd } : {}) })
      });
    }
    function altitude(alt, reasonEn, reasonZh) {
      alt = Math.min(alt, opts.ceil || alt);
      const up = alt > player.altFt;
      instruct(atc.freq, {
        en: `${CS}, ${up ? 'climb' : 'descend'} and maintain ${altEn(alt)}${reasonEn ? ', ' + reasonEn : ''}.`,
        zh: `${CS}，${up ? '爬升' : '下降'}保持 ${altZh(alt)}${reasonZh ? '，' + reasonZh : ''}。`,
        rb: `${up ? 'Climb' : 'Descend'} ${altEn(alt)}, ${CS}.`, rbZh: `${up ? '爬升' : '下降'} ${altZh(alt)}，${CS}。`,
        wrong: `${up ? 'Climb' : 'Descend'} ${altEn(alt > 3000 ? alt - 2000 : alt + 2000)}, ${CS}.`,
        onRead: () => assign({ alt })
      });
    }
    // 航路上沒有可直飛的航點時，讓飛機回到原計畫
    function resumeNav() {
      const w = nav.plan[nav.wp];
      if (!w) return;
      instruct(atc.freq, {
        en: `${CS}, resume own navigation.`, zh: `${CS}，恢復自主導航。`,
        rb: `Resume own navigation, ${CS}.`, rbZh: `恢復自主導航，${CS}。`,
        wrong: `Maintain present heading, ${CS}.`,
        onRead: () => { nav.from = player ? { e: player.e, n: player.n } : null; assign({ direct: w.name }); }
      });
    }
    function direct(name) {
      const i = nav.plan.findIndex(w => w.name === name);
      if (i < 0) return;
      instruct(atc.freq, {
        en: `${CS}, proceed direct ${name}.`, zh: `${CS}，直飛 ${name}。`,
        rb: `Direct ${name}, ${CS}.`, rbZh: `直飛 ${name}，${CS}。`,
        wrong: `Direct ${(nav.plan[i + 1] || nav.plan[i - 1]).name}, ${CS}.`,
        onRead: () => { nav.wp = i; nav.from = { e: player.e, n: player.n }; assign({ direct: name }); }
      });
    }
    function speed(spd, reasonEn, reasonZh) {
      spd = Math.min(spd, opts.maxSpd || spd);
      instruct(atc.freq, {
        en: `${CS}, ${spd < player.ias ? 'reduce' : 'increase'} speed ${spd} knots${reasonEn ? ', ' + reasonEn : ''}.`,
        zh: `${CS}，速度${spd < player.ias ? '減到' : '加到'} ${spd} 節${reasonZh ? '，' + reasonZh : ''}。`,
        rb: `Speed ${spd}, ${CS}.`, rbZh: `速度 ${spd}，${CS}。`, wrong: `Speed ${spd + 40}, ${CS}.`,
        onRead: () => assign({ spd })
      });
    }
    function trafficAdvisory() {
      const pos = pick([1, 2, 10, 11, 12]), mi = 3 + Math.floor(rng() * 6), alt = Math.max(2000, Math.round((player.altFt + (rng() < 0.5 ? -1000 : 1000)) / 100) * 100);
      instruct(atc.freq, {
        en: `${CS}, traffic, ${pos} o'clock, ${mi} miles, opposite direction, ${altEn(alt)}.`,
        zh: `${CS}，注意交通，${pos} 點鐘方向 ${mi} 浬，對向，${altZh(alt)}。`,
        rb: `Looking for traffic, ${CS}.`, rbZh: `正在找，${CS}。`, wrong: null
      });
    }
    const upcoming = () => nav.plan.slice(nav.wp).filter(w => !w.term);
    function toIF() {
      const i = nav.plan.findIndex(w => w.ifix);
      if (i < 0 || nav.wp > i) return 0;
      let d = Nav.dist(player, nav.plan[nav.wp]);
      for (let k = nav.wp; k < i; k++) d += Nav.dist(nav.plan[k], nav.plan[k + 1]);
      return d / NM;
    }

    // ---- 進場引導 ----
    const arwy = () => Nav.runway(arr.icao, arrRwy);
    // 要有足夠距離：30 度切入後，還在下滑道下方
    const room = (c, final = 13) => c.along < -(Math.abs(c.cross) * 1.7 + Math.min(8, final - 3) * NM);
    function startVectors() {
      // 用轉彎後大約會到的位置判斷（剛起飛時還在往反方向飛）
      const r = arwy(), c = Nav.rwc(r, Nav.off(player, player.hdg, 5000)), how = Nav.vectoring(arr.icao, arrRwy);
      const side = how.side || (c.cross >= 0 ? 1 : -1), short = how.final < 13;
      vec = { side, final: how.final, since: -99, phase: c.along > -8 * NM || (short && c.cross * side < 0) ? 'down' : (room(c, how.final) && Math.abs(c.cross) < 4 * NM ? 'intercept' : 'out') };
      issueVector(true);
    }
    function vecTarget() {
      const r = arwy(), back = (r.hdg + 180) % 360, side = (r.hdg + 90 * vec.side + 360) % 360;
      return vec.phase === 'down' ? Nav.off(Nav.off(r.thr, back, 2 * NM), side, 5 * NM) : Nav.off(Nav.off(r.thr, back, vec.final * NM), side, 2.5 * NM);
    }
    // 最低引導高度：轉彎路上和新航向前方的地形，上方留 1,000 呎
    function floorAlt(from, cur, want, reach) {
      let top = 0;
      const look = (hdg, km) => {
        for (let d = 1; d <= km; d++) for (const side of [-2000, 0, 2000]) {
          const p = Nav.off(Nav.off(from, hdg, d * 1000), hdg + 90, side);
          top = Math.max(top, Nav.heightAt(p.e, p.n));
        }
      };
      look(want, Math.min(18, Math.ceil(reach / 1000)));
      for (const k of [1 / 3, 2 / 3]) look(cur + diff(want, cur) * k, 8);
      return top < 150 ? 0 : Math.ceil((top * 3.281 + 1000) / 1000) * 1000;
    }
    function issueVector(first) {
      if (!vec) return;
      const r = arwy();
      vec.since = clock;
      if (vec.phase === 'intercept') {
        const k = Nav.rwc(r, player);
        // 下滑道以上太多（切不到）：先拉出去消高度
        if (player.altFt > Math.max(3000, -k.along * 0.0524 * 3.281) + 1500) { vec.phase = 'out'; vec.high = true; altitude(3000); return; }
        const c = Nav.rwc(r, player);
        const hdg = Math.abs(c.cross) < 500 ? r.hdg : (r.hdg - (c.cross > 0 ? 30 : -30) + 360) % 360;
        const h = Math.round(hdg / 5) * 5 % 360 || 360;
        const d = diff(h, player.hdg), turn = Math.abs(d) < 8 ? 'fly' : d > 0 ? 'turn right' : 'turn left';
        const turnZh = { fly: '保持', 'turn right': '右轉', 'turn left': '左轉' }[turn];
        vec.cleared = true;
        instruct(atc.freq, {
          en: `${CS}, ${turn} heading ${h3(h)}, maintain ${altEn(3000)} until established, cleared ILS approach runway ${arrRwy}.`,
          zh: `${CS}，${turnZh}航向 ${h3(h)}，攔截前保持 ${altZh(3000)}，可以做 ${arrRwy} 跑道 ILS 進場。`,
          rb: `Heading ${h3(h)}, ${altEn(3000)} until established, cleared ILS runway ${arrRwy}, ${CS}.`,
          rbZh: `航向 ${h3(h)}，攔截前 ${altZh(3000)}，可以 ILS ${arrRwy}，${CS}。`,
          wrong: `Heading ${h3(h)}, cleared visual approach runway ${arrRwy}, ${CS}.`,
          onRead: () => { assign({ alt: 3000, hdg: h }); atc.assigned = {}; if (opts.onAssign) opts.onAssign({ ils: r }); }
        });
        return;
      }
      const t = vecTarget();
      let want = Nav.brg(player, t);
      // 幾乎要掉頭時分兩次給：先往地形低的那邊轉 100 度，免得自動駕駛挑另一邊轉進山裡
      if (Math.abs(diff(want, player.hdg)) > 140) {
        const low = d => floorAlt(player, player.hdg, (player.hdg + d + 360) % 360, 9000);
        const r = arwy(), away = d => Nav.dist(Nav.off(player, player.hdg + d, 6000), r.thr);
        const l = low(-100), rt = low(100);
        want = (player.hdg + (l < rt ? -100 : rt < l ? 100 : away(-100) > away(100) ? -100 : 100) + 360) % 360;
      }
      const floor = floorAlt(player, player.hdg, want, Nav.dist(player, t));
      let alt = first ? Math.max(3000, Math.min(4000, Math.round(player.altFt / 1000) * 1000)) : undefined;
      // 路上有山就先叫高一點，過了山再降
      if (floor > (alt || atc.assigned.alt || player.altFt)) { alt = floor; vec.raised = true; }
      else if (vec.raised && floor <= 3000) { alt = 3000; vec.raised = false; }
      heading(want, first ? `vectoring ILS runway ${arrRwy}` : '', first ? `引導到 ${arrRwy} 跑道 ILS` : '', { alt, spd: first ? 210 : undefined });
    }
    function runVectors(p) {
      if (!vec || atc.pending || atc.queue.some(m => !m.ai) || atc.current) return;
      const r = arwy(), c = Nav.rwc(r, p), age = clock - vec.since;
      if (vec.phase !== 'intercept') {
        const t = vecTarget();
        if (Nav.dist(p, t) < 2.6 * NM || (vec.phase === 'out' && room(c, vec.final) && Math.abs(c.cross) < 4 * NM && p.altFt < Math.max(3000, -c.along * 0.0524 * 3.281) + 1200)) {
          vec.phase = vec.phase === 'down' ? 'out' : 'intercept';
          issueVector(false);
        } else if (age > 30 && (atc.assigned.hdg === undefined || Math.abs(diff(atc.assigned.hdg, Nav.brg(p, t))) > 18 || (vec.raised && floorAlt(p, p.hdg, Nav.brg(p, t), Nav.dist(p, t)) <= 3000))) issueVector(false);
      } else if (vec.cleared && Math.abs(c.cross) < 450 && Math.abs(diff(p.hdg, r.hdg)) < 18 && c.along < -2.5 * NM) {
        vec = null; atc.stage = 'final'; delete atc.assigned.alt; delete atc.assigned.spd;
        handoff(S.atwr, () => { info(S.atwr, `${CS}, ${S.atwr.name}, ${windTxt(arrW)}.`, `${CS}，${arr.zh}塔台，${windZh(arrW)}。`); later(2, tryLand); }, `ILS runway ${arrRwy}`, `ILS ${arrRwy}`);
      }
    }

    function tryLand() {
      if (atc.stage !== 'final' || atc.cleared || !player || player.onGround) return;
      if (atc.pending || atc.queue.some(m => !m.ai)) return later(3, tryLand);
      if (aiBlocking(arr.icao, arrRwy, true)) {
        if (!flags.toldContinue) { flags.toldContinue = true; info(atc.freq, `${CS}, continue approach, traffic on the runway, expect late clearance.`, `${CS}，繼續進場，跑道上有飛機，稍後給許可。`); }
        return later(4, tryLand);
      }
      atc.cleared = true;
      instruct(S.atwr, {
        en: `${CS}, ${windTxt(arrW)}, runway ${arrRwy}, cleared to land.`, zh: `${CS}，${windZh(arrW)}，${arrRwy} 跑道，可以落地。`,
        rb: `Cleared to land runway ${arrRwy}, ${CS}.`, rbZh: `可以落地 ${arrRwy} 跑道，${CS}。`,
        wrong: `Continue approach runway ${arrRwy}, ${CS}.`
      });
      if (chance(0.1) && !flags.wentAround) flags.gaAt = 700 + rng() * 600;
    }
    function goAround(en, zh) {
      atc.cleared = false; flags.gaAt = null; flags.wentAround = true; flags.gaClock = clock; flags.toldContinue = false;
      const r = arwy(), m = Nav.missedPlan(arr.icao, arrRwy);
      atc.stage = 'goaround'; vec = null; atc.assigned = {};
      let waited = 0;
      const after = () => later(10, () => {
        if (atc.stage !== 'goaround') return;
        const first = nav.plan.findIndex(w => w.name === 'MA' + arrRwy || w.name === 'GA' + arrRwy);
        if ((waited += 10) < 150 && first >= 0 && nav.wp <= first) return after();
        atc.stage = 'approach';
        nav.plan = makePlan(); nav.wp = Math.max(1, nav.plan.findIndex(w => w.ifix)); nav.from = player ? { e: player.e, n: player.n } : null;
        startVectors();
      });
      const published = m.official;
      instruct(atc.freq, {
        urgent: true,
        en: `${CS}, go around, I say again, go around, ${en}. ${published ? 'Follow the published missed approach' : `Fly runway heading, climb ${altEn(m.alt)}`}.`,
        zh: `${CS}，重飛，重複，重飛，${zh}。${published ? '照公布的誤失進場程序：' + Nav.missedText(arr.icao, arrRwy) : `保持跑道航向，爬升 ${altZh(m.alt)}`}。`,
        rb: published ? `Going around, published missed approach, ${CS}.` : `Going around, runway heading, ${altEn(m.alt)}, ${CS}.`,
        rbZh: published ? `重飛，照誤失進場程序，${CS}。` : `重飛，跑道航向，${altZh(m.alt)}，${CS}。`,
        wrong: `Cleared to land, ${CS}.`,
        onRead: () => {
          if (!published) return assign({ hdg: Math.round(r.hdg), alt: m.alt, spd: 210 });
          const at = nav.plan.findIndex(w => w.type === 'arr');
          nav.plan = [...nav.plan.slice(0, at + 1), ...m.legs];
          nav.wp = at + 1; nav.from = player ? { e: player.e, n: player.n } : null;
          assign({ direct: m.legs[0].name, alt: m.alt, spd: 210 });
        }
      });
      later(25, () => handoff(S.app, after, `going around, climbing ${altEn(m.alt)}`, '重飛爬升中'));
    }

    function changeRunway(arrival) {
      const ap = arrival ? arr : dep, cur = Nav.runway(ap.icao, arrival ? arrRwy : depRwy);
      const nw = ap.ends.find(r => r.pair === cur.pair && r.id !== cur.id);
      if (!nw) return false;
      const changed = arrival ? arrW : wind; changed.from = (nw.hdg + (rng() * 40 - 20) + 360) % 360; changed.kt = 8 + rng() * 6;
      // 同一方向的跑道一起換
      if (arrival) arrRwy = nw.id; else depRwy = nw.id;
      atc.runway = nw.id;
      const wpName = nav.plan[nav.wp] && nav.plan[nav.wp].name;
      nav.plan = makePlan();
      let i = nav.plan.findIndex(w => w.name === wpName);
      if (i < 0) i = arrival ? nav.plan.findIndex(w => w.ifix) : 1;
      nav.wp = i; nav.from = arrival && player ? { e: player.e, n: player.n } : null;
      info(atc.freq, `All stations, ${atc.freq.name}, ${windTxt(arrival ? arrW : wind)}, ${arrival ? 'landing' : 'departure'} runway now ${nw.id}.`,
        `各機注意，${atc.freq.zh}，${windZh(arrival ? arrW : wind)}，${arrival ? '落地' : '起飛'}跑道改為 ${nw.id}。`, { urgent: true });
      return true;
    }

    // ---- 玩家通話選單 ----
    atc.waiting = () => flags.waiting > clock;
    atc.options = function () {
      const o = [], p = player;
      if (!p) return o;
      const add = (id, zh, en, primary) => o.push({ id, zh, en, primary });
      const pd = atc.pending;
      if (pd) {
        const list = [{ id: 'readback', zh: pd.rbZh, en: pd.rb, primary: true }];
        if (real && pd.wrong) list.push({ id: 'badread', zh: '覆誦另一個版本', en: pd.wrong, primary: true });
        if (pd.flip === undefined) pd.flip = rng() < 0.5;
        if (pd.flip) list.reverse();
        o.push(...list);
        add('sayagain', '請再說一次', `Say again, ${CS}.`);
        add('unable', '無法照做', `Unable, ${CS}.`);
        return o;
      }
      if (atc.nextFreq && atc.freq !== atc.nextFreq) { add('tune', `把無線電轉到 ${atc.nextFreq.freq}（${atc.nextFreq.zh}）`, '', true); return o; }
      // 剛發話、塔台還沒回覆時不重複發話
      if (flags.waiting > clock) return o;
      if (flags.checkin) add('checkin', `向${atc.freq.zh}報到`, `${atc.freq.name}, ${CS}${flags.sayEn ? ', ' + flags.sayEn : ''}.`, true);
      const st = atc.stage;
      if (st === 'cold') add('clearance', '請求 IFR 放行許可', `${S.del.name}, ${CS}, gate ${atc.depStand.ref}, request IFR clearance to ${arr.city}.`, true);
      if (st === 'cleared' && !flags.pushAsked) add('push', '請求後推開車', `${S.gnd.name}, ${CS}, gate ${atc.depStand.ref}, request pushback and start.`, true);
      if (st === 'pushed') add('taxi', '請求滑行', `${CS}, request taxi.`, true);
      if (st === 'holdshort' && atc.freq === S.twr && !flags.ready && !flags.checkin) add('ready', '報告準備好起飛', `${CS}, holding short runway ${depRwy}, ready for departure.`, true);
      if (st === 'lineup') add('readyNow', '詢問起飛許可', `${CS}, lined up runway ${depRwy}, ready.`);
      if (st === 'taxi') { add('progressive', '請再給一次滑行路線', `${CS}, request progressive taxi.`); add('otherRwy', '要求改用反向跑道', `${CS}, request opposite runway.`); }
      const flying = ['departing', 'climb', 'cruise', 'descent'].includes(st) && !flags.checkin;
      if (flying) {
        const f = upcoming()[1] || upcoming()[0];
        if (f) add('reqDirect', `要求直飛 ${f.name}`, `${CS}, request direct ${f.name}.`);
        if (st !== 'descent') { add('reqHigher', '要求爬高 2,000 呎', `${CS}, request higher.`); add('reqLower', '要求降低 2,000 呎', `${CS}, request lower.`); }
        if ((st === 'cruise' || st === 'climb') && !flags.descentGiven) add('reqDescent', '請求下降', `${CS}, request descent.`);
        add('wx', `詢問${arr.zh}天氣`, `${CS}, request ${arr.city} weather.`);
      }
      if (st === 'approach' && !flags.checkin) { add('reqVectors', '請求重新引導', `${CS}, request vectors for ILS runway ${arrRwy}.`); add('reqArrRwy', '要求改用反向跑道', `${CS}, request opposite runway.`); }
      if (st === 'final' && atc.freq === S.atwr && !flags.checkin) { if (!atc.cleared) add('final', '回報五邊', `${CS}, final runway ${arrRwy}.`, true); add('goingAround', '我要重飛', `${CS}, going around.`); }
      if (st === 'taxiin' && !flags.checkin) add('progressive', '請再給一次滑行路線', `${CS}, request progressive taxi.`);
      if (!p.onGround && st !== 'final') add('position', '詢問目前位置', `${CS}, request position.`);
      if (!p.onGround) add('mayday', '宣告緊急狀況', `Mayday, mayday, mayday, ${CS}, request immediate landing.`);
      if (!flags.checkin) add('check', '無線電測試', `${CS}, radio check.`);
      return o;
    };

    atc.freqInfo = () => atc.freq;
    atc.nextInfo = () => atc.nextFreq && atc.nextFreq !== atc.freq ? atc.nextFreq : null;

    atc.choose = function (id) {
      const opt = atc.options().find(x => x.id === id);
      if (!opt) return;
      if (id === 'tune') { atc.freq = atc.nextFreq; return; }
      const pd = atc.pending;
      if (['readback', 'badread', 'sayagain', 'unable'].includes(id)) atc.pending = null;
      const say = after => tx('player', opt.en, opt.zh, { mine: true, delay: 0.1, urgent: true, after });
      if (!['readback', 'badread'].includes(id)) flags.waiting = clock + 40;
      const then = fn => () => say(() => reply(fn));
      const A = {
        readback: () => say(() => { flags.waiting = clock + 40; if (pd.onRead) pd.onRead(); if (!atc.queue.some(m => !m.mine && !m.ai)) flags.waiting = 0; if (atc.assigned.since) atc.assigned.since = clock; }),
        badread: () => say(() => reply(() => { info(pd.ctl, `${CS}, negative.`, `${CS}，不對。`); pd.again(); })),
        sayagain: then(() => pd.again()),
        unable: then(() => { if (pd.unable) pd.unable(); else info(pd.ctl, `${CS}, roger, advise when able.`, `${CS}，收到，可以時通知。`); }),
        checkin: () => { const fn = flags.checkin; flags.checkin = null; flags.sayEn = flags.sayZh = null; atc.nextFreq = null; say(() => reply(fn)); },
        clearance: then(() => {
          atc.squawk = String(2201 + Math.floor(rng() * 5)).replace(/[89]/g, '3');
          const sidName = nav.plan[1] && nav.plan[1].proc, first = sidName ? sidName + ' departure' : fixes[0] || 'direct';
          instruct(S.del, {
            en: `${CS}, ${S.del.name}, cleared to ${arr.city} ${first ? 'via ' + first + ' then flight planned route' : 'direct'}, departure runway ${depRwy}, climb and maintain ${altEn(5000)}, squawk ${atc.squawk}.`,
            zh: `${CS}，${S.del.zh}，許可飛往${arr.zh}，${first ? '經 ' + first + ' 按飛行計畫航路' : '直飛'}，${depRwy} 跑道離場，爬升保持 ${altZh(5000)}，應答機 ${atc.squawk}。`,
            rb: `Cleared to ${arr.city} ${first ? 'via ' + first : 'direct'}, runway ${depRwy}, ${altEn(5000)}, squawk ${atc.squawk}, ${CS}.`,
            rbZh: `許可到${arr.zh}${first ? '經 ' + first : ''}，${depRwy}，${altZh(5000)}，應答機 ${atc.squawk}，${CS}。`,
            wrong: `Cleared to ${arr.city}, runway ${depRwy}, ${altEn(15000)}, squawk ${atc.squawk}, ${CS}.`,
            onRead: () => {
              atc.stage = 'cleared'; assign({ alt: 5000 }); delete atc.assigned.alt;
              info(S.del, `${CS}, readback correct. Contact ${S.gnd.name} ${S.gnd.freq} when ready for pushback.`, `${CS}，覆誦正確。準備好後推時聯絡地面 ${S.gnd.freq}。`);
              later(1, () => { atc.nextFreq = S.gnd; if (!real) atc.freq = S.gnd; });
            }
          });
        }),
        push: then(() => {
          const hold = opts.dispatchHold && opts.dispatchHold();
          if (hold) { info(S.gnd, `${CS}, unable pushback, ${hold.en}`, `${CS}，現在不能後推：${hold.zh}`); return; }
          flags.pushAsked = true;
          const approve = () => {
            const r = Nav.departureRoute(dep.icao, atc.depStand.join, depRwy);
            let i = 1; while (i < r.pts.length - 1 && Nav.dist(r.pts[0], r.pts[i]) < 30) i++;
            const face = Nav.brg(r.pts[0], r.pts[i]), c = card(face);
            instruct(S.gnd, {
              en: `${CS}, pushback and start approved, face ${c[0]}.`, zh: `${CS}，同意後推開車，機頭朝${c[1]}。`,
              rb: `Push and start approved, face ${c[0]}, ${CS}.`, rbZh: `同意後推開車，朝${c[1]}，${CS}。`,
              wrong: `Taxi approved, face ${c[0]}, ${CS}.`,
              onRead: () => { atc.stage = 'pushing'; flags.pushT = clock; if (opts.onPush) opts.onPush(face); }
            });
          };
          if (chance(0.3)) { info(S.gnd, `${CS}, standby, traffic behind you. Expect push in one minute.`, `${CS}，稍等，你後方有交通，約一分鐘後後推。`); later(25, approve); }
          else approve();
        }),
        taxi: then(() => {
          if (!opts.enginesRunning || opts.enginesRunning()) taxiOut(S.gnd);
          else info(S.gnd, `${CS}, confirm engines started? Report when ready.`, `${CS}，引擎啟動了嗎？準備好再通知。`);
        }),
        ready: () => {
          flags.ready = true;
          say(() => reply(() => {
            if (aiBlocking(dep.icao, depRwy)) { info(S.twr, `${CS}, hold short, traffic on final.`, `${CS}，跑道外等待，五邊有飛機。`); later(8, tryTakeoff); }
            else if (rng() < 0.5) { flags.ready = false; lineUp(); } else clearTakeoff();
          }));
        },
        readyNow: then(tryTakeoff),
        progressive: then(() => {
          if (!atc.route) return;
          const via = Nav.via(atc.route.full);
          info(atc.freq, `${CS}, follow ${via.en}. Route is marked on your map.`, `${CS}，沿 ${via.zh} 滑行，路線已標在地圖上。`);
        }),
        otherRwy: then(() => {
          if (rng() < 0.5) info(atc.freq, `${CS}, unable due traffic.`, `${CS}，因交通無法同意。`);
          else if (changeRunway(false)) later(3, () => taxiOut(atc.freq, 'amended taxi, ', '更改滑行指令，'));
        }),
        reqArrRwy: then(() => {
          if (rng() < 0.5) info(atc.freq, `${CS}, unable due traffic.`, `${CS}，因交通無法同意。`);
          else if (changeRunway(true)) later(4, startVectors);
        }),
        reqDirect: then(() => {
          const f = upcoming()[1] || upcoming()[0];
          if (!f) return;
          if (rng() < 0.2) info(atc.freq, `${CS}, unable direct due airspace, continue on route.`, `${CS}，空域限制無法直飛，照原航路。`);
          else direct(f.name);
        }),
        reqHigher: then(() => {
          const a = Math.round(((atc.assigned.alt || player.altFt) + 2000) / 1000) * 1000;
          if (rng() < 0.3 || a > 39000) info(atc.freq, `${CS}, unable due traffic above.`, `${CS}，上方有交通，無法同意。`); else altitude(a);
        }),
        reqLower: then(() => altitude(Math.max(3000, Math.round(((atc.assigned.alt || player.altFt) - 2000) / 1000) * 1000))),
        reqDescent: then(() => {
          const need = (player.altFt - 4000) / 1000 * 3.2 + 40;
          if (toIF() > need) info(atc.freq, `${CS}, unable yet, expect descent in ${Math.round(toIF() - need + 20)} miles.`, `${CS}，還不行，大約 ${Math.round(toIF() - need + 20)} 浬後下降。`);
          else startDescent();
        }),
        wx: then(() => {
          const w = `${arr.city} weather: ${windTxt(arrW)}, visibility ten kilometers, QNH ${arrQnh}, landing runway ${arrRwy}.`;
          info(atc.freq, `${CS}, ${w}`, `${CS}，${arr.zh}天氣：${windZh(arrW)}，能見度 10 公里，高度撥定 ${arrQnh}，使用 ${arrRwy} 跑道。`);
        }),
        reqVectors: then(startVectors),
        final: then(() => { const c = Nav.rwc(arwy(), player); if (Math.abs(c.cross) > 600 || c.along > 0) info(atc.freq, `${CS}, negative, you are not on final.`, `${CS}，你還沒到五邊。`); else tryLand(); }),
        goingAround: () => say(() => reply(() => goAround('roger', '收到'))),
        position: then(() => {
          const d = Nav.dist(player, arr.center) / NM, c = card(Nav.brg(arr.center, player));
          info(atc.freq, `${CS}, you are ${Math.round(d)} miles ${c[0]} of ${arr.city}.`, `${CS}，你在${arr.zh}${c[1]}方 ${Math.round(d)} 浬。`);
        }),
        mayday: then(() => {
          flags.emergency = true; atc.traffic = [];
          const near = Nav.nearestAirport(player);
          if (atc.stage === 'final') { atc.cleared = true; instruct(atc.freq, { en: `${CS}, roger mayday, runway ${arrRwy} cleared to land, emergency services standing by.`, zh: `${CS}，收到緊急呼叫，${arrRwy} 跑道可以落地，消防救護已就位。`, rb: `Cleared to land, ${CS}.`, rbZh: `可以落地，${CS}。`, wrong: null }); }
          else {
            info(atc.freq, `${CS}, roger mayday. Nearest airport ${near.city}, ${Math.round(Nav.dist(player, near.center) / NM)} miles. ${near === arr ? 'Vectors for runway ' + arrRwy + '.' : 'Advise intentions.'}`,
              `${CS}，收到緊急呼叫。最近機場${near.zh}，${Math.round(Nav.dist(player, near.center) / NM)} 浬。${near === arr ? '引導你到 ' + arrRwy + ' 跑道。' : '請告知意向。'}`);
            if (near === arr) { atc.freq = S.app; atc.nextFreq = null; flags.checkin = null; atc.stage = 'approach'; later(3, startVectors); }
          }
        }),
        check: then(() => info(atc.freq, `${CS}, reading you five.`, `${CS}，收訊清晰。`))
      };
      A[id]();
    };

    function startDescent() {
      flags.descentGiven = true; atc.stage = 'descent';
      const first = Math.min(cruise, Math.max(10000, Math.round(Math.min(player.altFt, 16000) / 1000) * 1000 - 1000));
      altitude(cruise > 16000 ? 15000 : Math.min(first, 8000), 'when ready', '準備好就開始');
    }

    // ---- 電腦飛機與背景通話 ----
    function aiBlocking(icao, rwyId, onRunwayOnly) {
      const pair = Nav.runway(icao, rwyId).pair;
      return atc.traffic.find(a => a.ap === icao && a.pair === pair && (['rollout', 'roll', 'lineup'].includes(a.phase) || (!onRunwayOnly && a.phase === 'final' && a.d < 5000)));
    }
    // 一次生一架：到場照那座機場常見的 STAR／進場飛進來，離場照 SID／航路飛出去
    function spawn(ap, rwyId) {
      const isDep = ap === dep, mine = isDep ? depRwy : arrRwy, side = Traffic.parallel(ap.icao, mine);
      const arriving = rng() < 0.55;
      // 玩家正要進這座機場時，不要在同一條跑道上再塞到場機
      const playerIn = !isDep && ['approach', 'final'].includes(atc.stage);
      const rw = arriving ? (side !== mine ? side : mine) : (rng() < 0.5 ? side : mine);
      if (arriving && playerIn && rw === mine) return;
      if (!arriving && rw === mine && atc.stage === 'holdshort' && isDep) return;
      const info = arriving ? Traffic.arrival(ap.icao, rw, rng) : Traffic.departure(ap.icao, rw, rng);
      const r = Nav.runway(ap.icao, rw), cs = Traffic.callsign(rng);
      const a = { cs, ap: ap.icao, rwy: rw, pair: r.pair, model: info.type === 'AT76' ? 'ATR' : 'JET', type: info.type, hdg: r.hdg, t: 0, h: 0, path: info.path, s: 0, proc: info.proc, other: info.other };
      if (arriving) {
        if (atc.traffic.some(x => x.path && x.phase === 'arrive' && x.ap === a.ap && x.rwy === a.rwy && x.s < 9000)) return;
        Object.assign(a, { phase: 'arrive', d: info.len, spd: 115 });
        atc.traffic.push(a); moveAI(a, 0);
        const app = isDep ? S.dep : S.app;
        if (atc.freq === app) {
          const via = info.proc ? `, ${info.proc.replace(/ \d[A-Z]$/, '')} arrival` : '';
          tx(cs, `${app.name}, ${cs}, descending${via}.`, `${app.zh}，${cs}，${info.proc ? info.proc + ' 到場' : ''}下降中。`, { ai: true });
          tx(app, `${cs}, ${app.name}, expect I L S runway ${rw}.`, `${cs}，${app.zh}，預計 ${rw} 跑道 ILS 進場。`, { ai: true });
        }
      } else {
        const free = Nav.stands(ap.icao).filter(st => (!player || Nav.dist(st, player) > 200) && !atc.traffic.some(x => x.ap === ap.icao && (x.stand === st.ref || (x.e !== undefined && Nav.dist(st, x) < 90))));
        if (!free.length || atc.traffic.filter(x => x.ap === ap.icao && x.phase === 'taxi').length >= 3) return;
        const st = free[Math.floor(rng() * free.length)], go = Nav.departureRoute(ap.icao, st, rw);
        const ground = Traffic.path([st, ...go.pts.slice(1), go.entry, Nav.off(r.thr, r.hdg, 40)]);
        Object.assign(a, { phase: 'taxi', stand: st.ref, e: st.e, n: st.n, hdg: Nav.brg(ground.pts[0], ground.pts[1]), spd: 8, air: a.path, path: ground, holdAt: Math.max(0, ground.len - Nav.dist(go.hold, go.entry) - Nav.dist(go.entry, Nav.off(r.thr, r.hdg, 40))) });
        atc.traffic.push(a);
      }
    }
    // 沿航線走；機頭慢慢轉到下一段的方向
    function follow(a, dt) {
      a.s += a.spd * dt;
      const p = Traffic.at(a.path, a.s), turn = ((p.hdg - a.hdg + 540) % 360) - 180;
      a.e = p.e; a.n = p.n; a.hdg = (a.hdg + Math.max(-4 * dt, Math.min(4 * dt, turn)) + 360) % 360;
    }
    function blocked(a, dt) {
      const h = rad(a.hdg), ahead = (p, reach) => { const de = p.e - a.e, dn = p.n - a.n, f = de * Math.sin(h) + dn * Math.cos(h), side = Math.abs(de * Math.cos(h) - dn * Math.sin(h)); return f > 0 && f < reach && side < 40; };
      if (player && player.onGround && ahead(player, 110)) return true;
      const other = (a.ghost -= dt) > 0 ? null : atc.traffic.find(x => x !== a && x.ap === a.ap && x.h < 2 && x.e !== undefined && ahead(x, 85));
      a.stuck = other ? (a.stuck || 0) + dt : 0;
      if (a.stuck > 40) { a.stuck = 0; a.ghost = 25; }   // 兩架互相卡住時讓其中一架先過
      return !!other;
    }
    function taxiStep(a, dt, speed) {
      if (a.ghost === undefined) a.ghost = 0;
      a.spd = blocked(a, dt) ? 0 : speed;
      a.s = Math.min(a.path.len, a.s + a.spd * dt);
      const p = Traffic.at(a.path, a.s), turn = ((p.hdg - a.hdg + 540) % 360) - 180;
      a.e = p.e; a.n = p.n; if (a.spd) a.hdg = (a.hdg + Math.max(-30 * dt, Math.min(30 * dt, turn)) + 360) % 360;
    }
    function moveAI(a, dt) {
      const r = Nav.runway(a.ap, a.rwy), station = a.ap === dep.icao ? S.twr : S.atwr;
      a.t += dt;
      if (a.phase === 'arrive') {
        const rem = a.path.len - a.s;
        a.spd = rem > 18000 ? 115 : rem > 9000 ? 90 : 72;
        if (!dt) a.hdg = Traffic.at(a.path, 1).hdg;
        follow(a, dt);
        a.d = rem; a.h = Math.min(2400, (rem + 300) * 0.0524);
        if (rem <= 9000) {
          a.phase = 'final'; a.hdg = r.hdg;
          if (atc.freq === station) {
            tx(a.cs, `${station.name}, ${a.cs}, ${Math.round(rem / NM)} miles final runway ${a.rwy}.`, `${station.zh}，${a.cs}，${a.rwy} 五邊 ${Math.round(rem / NM)} 浬。`, { ai: true });
            tx(station, `${a.cs}, runway ${a.rwy}, cleared to land.`, `${a.cs}，${a.rwy} 可以落地。`, { ai: true });
            tx(a.cs, `Cleared to land ${a.rwy}, ${a.cs}.`, `可以落地 ${a.rwy}，${a.cs}。`, { ai: true });
          }
        }
        return;
      }
      if (a.phase === 'final' || a.phase === 'rollout') {
        a.d -= a.spd * dt;
        const p = Nav.off(r.thr, r.hdg, -a.d);
        a.e = p.e; a.n = p.n; a.hdg = r.hdg;
        a.h = a.phase === 'final' ? Math.max(0, (a.d + 300) * 0.0524) : 0;
        if (a.phase === 'final') {
          const playerOn = player && player.onGround && Nav.onAnyRunway(a.ap, player, 10);
          if (a.d < 1500 && (playerOn || (atc.stage === 'lineup' || atc.stage === 'takeoff') && player.onGround && a.ap === dep.icao && a.rwy === depRwy)) { a.phase = 'climb'; a.spd = 85; }
          else if (a.d < -300) a.phase = 'rollout';
        } else {
          a.spd -= 2.2 * dt;
          if (a.spd < 14) {
            // 脫離跑道，滑回停機位
            const free = Nav.stands(a.ap).filter(st => (!player || Nav.dist(st, player) > 200) && !atc.traffic.some(x => x.ap === a.ap && x.stand === st.ref));
            if (!free.length) { a.done = true; return; }
            const st = free[Math.floor(rng() * free.length)], back = Nav.exitRoute(a.ap, a.rwy, -a.d, st.ref);
            Object.assign(a, { phase: 'taxiin', stand: st.ref, path: Traffic.path([{ e: a.e, n: a.n }, ...back.pts]), s: 0, t: 0 });
          }
        }
        return;
      }
      if (a.phase === 'taxi') { taxiStep(a, dt, 9); if (a.s >= a.holdAt) { a.phase = 'wait'; a.t = 0; a.spd = 0; } if (a.t > 900) a.done = true; return; }
      if (a.phase === 'taxiin') { taxiStep(a, dt, 9); if (a.s >= a.path.len - 1) { a.phase = 'parked'; a.t = 0; a.spd = 0; } if (a.t > 900) a.done = true; return; }
      if (a.phase === 'parked') { if (a.t > 90) a.done = true; return; }
      if (a.phase === 'lineup') { taxiStep(a, dt, 7); if (a.s >= a.path.len - 1 || a.t > 90) { a.phase = 'roll'; a.path = a.air; a.s = 0; a.d = 0; a.spd = 0; a.hdg = r.hdg; } return; }
      if (a.phase === 'wait') {
        a.h = 0;
        const sharing = Nav.runway(a.ap, a.ap === dep.icao ? depRwy : arrRwy).pair === a.pair;
        const busy = sharing && (atc.stage === 'lineup' || atc.stage === 'takeoff' || (atc.stage === 'final' && a.ap === arr.icao) ||
          (atc.stage === 'approach' && a.ap === arr.icao && player && Nav.dist(player, Nav.runway(arr.icao, arrRwy).thr) < 9 * NM)) || (player && player.onGround && Nav.onAnyRunway(a.ap, player, 30));
        if (a.t > 10 && !busy && !aiBlocking(a.ap, a.rwy, true) && !atc.traffic.some(x => x !== a && x.ap === a.ap && x.pair === a.pair && x.phase === 'final' && x.d < 6000)) {
          a.phase = 'lineup'; a.h = 0; a.t = 0;
          if (atc.freq === station) {
            const via = a.proc ? `, ${a.proc.replace(/ \d[A-Z]$/, '')} departure` : '';
            tx(station, `${a.cs}, runway ${a.rwy}, cleared for take-off.`, `${a.cs}，${a.rwy} 可以起飛。`, { ai: true });
            tx(a.cs, `Cleared for take-off ${a.rwy}${via}, ${a.cs}.`, `可以起飛 ${a.rwy}，${a.proc ? a.proc + ' 離場，' : ''}${a.cs}。`, { ai: true });
          }
        }
        if (a.t > 300) a.done = true;
        return;
      }
      if (a.phase === 'climb') {
        // 重飛：直直爬出去
        a.spd = Math.min(110, a.spd + 2.4 * dt);
        a.e += Math.sin(rad(a.hdg)) * a.spd * dt; a.n += Math.cos(rad(a.hdg)) * a.spd * dt; a.h += 12 * dt;
        if (a.h > 1500) a.done = true;
        return;
      }
      // roll：起飛滾行，離地後沿 SID 爬升
      a.spd = Math.min(125, a.spd + 2.4 * dt);
      follow(a, dt);
      if (a.spd > 74) a.h += 12 * dt;
      if (a.h > 2500 || a.s > a.path.len - 100) a.done = true;
    }
    function chatter() {
      const st = atc.freq;
      if (atc.pending || atc.queue.length || atc.current || flags.checkin || !['dep', 'ctlTw', 'ctlJp', 'app', 'gnd', 'agnd'].includes(st.id)) return;
      const cs = `${pick(['Formosa', 'Pacific', 'Ryukyu', 'Orchid'])} ${100 + Math.floor(rng() * 800)}`;
      let line;
      if (st.id === 'gnd' || st.id === 'agnd') { const gate = pick(Nav.stands(st.id === 'gnd' ? dep.icao : arr.icao)).ref; line = pick([[`${cs}, hold position.`, `${cs}，原地停住。`, `Holding, ${cs}.`], [`${cs}, pushback approved, gate ${gate}.`, `${cs}，${gate} 號門同意後推。`, `Push approved, ${cs}.`]]); }
      else {
        const lvl = (5 + Math.floor(rng() * 30)) * 1000, h = h3(rng() * 360);
        line = pick([[`${cs}, climb and maintain ${altEn(lvl)}.`, `${cs}，爬升保持 ${altZh(lvl)}。`, `Climb ${altEn(lvl)}, ${cs}.`], [`${cs}, turn left heading ${h}.`, `${cs}，左轉航向 ${h}。`, `Left heading ${h}, ${cs}.`], [`${cs}, reduce speed 250 knots.`, `${cs}，減速 250。`, `Speed 250, ${cs}.`], [`${cs}, radar contact.`, `${cs}，雷達識別。`, `Roger, ${cs}.`], [`${cs}, proceed direct ${pick(Object.keys(Nav.FIXES))}.`, `${cs}，直飛。`, `Direct, ${cs}.`], [`${cs}, contact ${st.id === 'ctlJp' ? 'Kobe Control 133.6' : 'Taipei Approach 119.7'}.`, `${cs}，換頻率。`, `Good day, ${cs}.`]]);
      }
      tx(st, line[0], line[1], { ai: true, delay: 1.5 });
      tx(cs, line[2], '', { ai: true });
    }

    // ---- 主迴圈 ----
    atc.update = function (dt, p, busy) {
      player = p; clock += dt;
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

      const pd = atc.pending;
      if (pd && !atc.current && !atc.queue.some(m => !m.ai)) {
        pd.age += dt;
        if (pd.age > (real ? 15 : 35)) {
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
        // 大機場班次密，小機場稀疏
        const ap = Nav.dist(p, dep.center) < 45000 ? dep : Nav.dist(p, arr.center) < 45000 ? arr : null;
        const busyness = ap ? Math.min(6, 1 + Math.floor((Traffic.POPULAR[ap.icao] || []).length / 2)) : 0;
        nextSpawn = clock < 40 && busyness > 2 ? 5 : (busyness > 3 ? 30 : 70) + rng() * 40;
        if (ap && atc.traffic.length < busyness && !flags.emergency) spawn(ap, ap === dep ? depRwy : arrRwy);
      }
      nextChatter -= dt;
      if (nextChatter <= 0) { nextChatter = 35 + rng() * 60; chatter(); }

      const idle = !atc.pending && !atc.current && !atc.queue.some(m => !m.ai) && !flags.checkin && !(atc.nextFreq && atc.freq !== atc.nextFreq);
      const st = atc.stage;

      // 地面
      if (st === 'pushing' && !p.pushing && clock - flags.pushT > 3) { atc.stage = 'pushed'; if (opts.onPushed) opts.onPushed(); }
      if (p.onGround) {
        const here = Nav.nearestAirport(p), x = Nav.onAnyRunway(here.icao, p, 3);
        if (x && onGroundStages.includes(st) && x.pair !== flags.crossingOk && !(st === 'taxiin' && x.pair === arwy().pair && Math.abs(Nav.rwc(x, p).cross) > 24) && !(st === 'taxi' && x.pair === Nav.runway(dep.icao, depRwy).pair && Nav.dist(p, atc.route.hold) < 60)) {
          if (!flags.incursion && st !== 'vacated') {
            flags.incursion = true; violate('未經許可進入跑道');
            info(atc.freq, `${CS}, stop immediately, you are entering runway ${x.pair} without clearance.`, `${CS}，立刻停住，你未經許可進入 ${x.pair} 跑道。`, { urgent: true });
          }
        } else flags.incursion = false;
        // 穿越完離開跑道後，許可才失效
        if (x && x.pair === flags.crossingOk) flags.onOk = true;
        if (!x && flags.onOk) { flags.onOk = false; flags.crossingOk = null; }
      }
      if ((st === 'taxi' || st === 'taxiin') && idle && atc.route) {
        const c = nextCross();
        if (c && !c.asked && p.gs < 8 && Nav.dist(p, c.hold) < 70) clearCross();
      }
      if (st === 'taxi' && flags.groundEvent && clock > flags.groundEvent && idle && p.gs > 4) {
        flags.groundEvent = null;
        instruct(atc.freq, {
          en: `${CS}, hold position, give way to company traffic crossing ahead.`, zh: `${CS}，原地停住，讓前方穿越的同公司飛機。`,
          rb: `Holding position, ${CS}.`, rbZh: `原地停住，${CS}。`, wrong: `Continuing taxi, ${CS}.`,
          onRead: () => {
            atc.hold = true; flags.holdT = 0;
            later(18, () => { atc.hold = false; instruct(atc.freq, { en: `${CS}, continue taxi.`, zh: `${CS}，繼續滑行。`, rb: `Continue taxi, ${CS}.`, rbZh: `繼續滑行，${CS}。`, wrong: `Holding, ${CS}.` }); });
          }
        });
      }
      if (atc.hold && p.gs > 6) { flags.holdT = (flags.holdT || 0) + dt; if (flags.holdT > 8) { flags.holdT = -999; violate('要求停住時仍在滑行'); } }
      if (st === 'taxi' && !nextCross() && p.gs < 3 && atc.route && Nav.dist(p, atc.route.hold) < 60 && !atc.pending) {
        atc.stage = 'holdshort';
        handoff(S.twr, () => { info(S.twr, `${CS}, ${S.twr.name}, roger, hold short runway ${depRwy}.`, `${CS}，${dep.zh}塔台，收到，${depRwy} 跑道外等待。`); later(5 + rng() * 6, () => { if (atc.stage === 'holdshort' && !flags.ready) { flags.ready = true; if (rng() < 0.55) { flags.ready = false; lineUp(); } else tryTakeoff(); } }); }, `holding short runway ${depRwy}`, `${depRwy} 跑道外`);
      }
      // 起飛前換跑道
      if (flags.depChange === undefined) flags.depChange = chance(0.22) ? 25 + rng() * 40 : 0;
      if (st === 'taxi' && flags.depChange && idle && !nextCross() && p.gs > 2) {
        flags.depChange -= dt;
        if (flags.depChange <= 0) { flags.depChange = 0; if (Nav.dist(p, atc.route.hold) > 500 && changeRunway(false)) later(3, () => taxiOut(atc.freq, 'amended taxi, ', '更改滑行指令，')); }
      }
      if (!p.onGround && p.aglFt > 50 && ['cold', 'cleared', 'pushing', 'pushed', 'taxi', 'holdshort', 'lineup'].includes(st)) {
        violate('未獲起飛許可就起飛');
        atc.stage = 'takeoff'; atc.freq = S.twr; atc.pending = null; atc.nextFreq = null;
        info(S.twr, `${CS}, you departed without clearance. Call the tower after landing.`, `${CS}，你沒有許可就起飛。落地後打電話給塔台。`, { urgent: true });
      }

      // 起飛後
      if (atc.stage === 'takeoff' && !p.onGround && p.aglFt > 900 && !atc.pending) {
        atc.stage = 'departing'; atc.route = null;
        handoff(S.dep, () => {
          const a = gc < 40 ? 4000 : Math.min(15000, cruise);
          info(S.dep, `${CS}, ${S.dep.name}, radar contact.`, `${CS}，${S.dep.zh}，雷達識別。`);
          later(1, () => altitude(a));
          if (gc >= 40 && chance(0.35)) later(22, () => { if (atc.stage === 'departing') { heading(player.hdg + (rng() < 0.5 ? 30 : -30), 'for spacing', '隔離需要'); later(45, () => { if (atc.stage === 'approach') return; const f = upcoming()[0]; if (f) direct(f.name); else resumeNav(); }); } });
          else if (gc >= 40 && chance(0.25)) later(25, () => { if (atc.stage === 'departing' && player.altFt < 9000) { altitude(9000, 'traffic above', '上方有交通'); later(50, () => altitude(a, 'traffic clear', '交通已離開')); } });
          flags.departedAt = clock;
        }, `passing ${num(Math.round(p.altFt / 100) * 100)} feet`, '爬升中');
      }
      if (atc.stage === 'departing' && idle && flags.departedAt && (p.altFt > 12000 || Nav.dist(p, dep.center) > 35 * NM) && clock - flags.departedAt > 40) {
        atc.stage = 'climb';
        if (gc < 40) { atc.stage = 'descent'; flags.descentGiven = true; handoff(S.app, () => { atc.stage = 'approach'; startVectors(); }, 'inbound', '進場中'); }
        else handoff(S.ctl1, () => altitude(cruise), `climbing ${altEn(atc.assigned.alt || 15000)}`, '爬升中');
      }
      if (gc < 40 && atc.stage === 'departing' && idle && flags.departedAt && clock - flags.departedAt > 25) { atc.stage = 'approach'; handoff(S.app, () => startVectors(), 'inbound', '進場中'); }
      if (atc.stage === 'climb' && p.altFt > (atc.assigned.alt || cruise) - 400) {
        atc.stage = 'cruise';
        flags.cruiseEvent = clock + 40 + rng() * 120;
      }
      // FIR 交接
      // 台北與東側空域以 124°20′E 交接，其他航線在中途交接
      const border = Nav.xy(25.5, 124.3).e, taipei = dep.acc.id === 'tpe' || arr.acc.id === 'tpe';
      const crossed = taipei && Math.max(dep.center.e, arr.center.e) > border ? (east ? p.e > border : p.e < border) : Nav.dist(p, arr.center) < Nav.dist(p, dep.center);
      if (S.ctl2 && !flags.fir && idle && ['climb', 'cruise', 'descent'].includes(atc.stage) && atc.freq === S.ctl1 && crossed) {
        flags.fir = true;
        handoff(S.ctl2, () => info(S.ctl2, `${CS}, ${S.ctl2.name}, identified.`, `${CS}，${S.ctl2.zh}，已識別。`), `${altEn(Math.round(p.altFt / 100) * 100)}`, '');
      }
      if ((atc.stage === 'cruise' || atc.stage === 'climb') && idle) {
        if (flags.cruiseEvent && clock > flags.cruiseEvent) {
          flags.cruiseEvent = clock + 90 + rng() * 120;
          const f = upcoming()[1], k = rng();
          if (chance(0.8)) {
            if (k < 0.4 && f && !flags.shortcut) { flags.shortcut = true; direct(f.name); }
            else if (k < 0.65 && !flags.advised) { flags.advised = true; trafficAdvisory(); }
            else if (k < 0.85 && cruise > 20000) altitude((atc.assigned.alt || cruise) === cruise ? cruise - 2000 : cruise, 'due traffic', '因交通');
            else speed(player.altFt > 28000 ? 240 : 280, 'for spacing', '隔離需要');
          }
        }
      }
      // 下降
      if (['climb', 'cruise', 'departing'].includes(atc.stage) && !flags.descentGiven && idle && gc >= 40 && nav.wp >= 2) {
        if (toIF() < (p.altFt - 4000) / 1000 * 3.2 + 14) startDescent();
      }
      if (atc.stage === 'descent' && idle && flags.descentGiven && atc.freq !== S.app && (p.altFt < 17000 || toIF() < 45)) {
        atc.stage = 'approach';
        handoff(S.app, () => {
          info(S.app, `${CS}, ${S.app.name}, expect ILS runway ${arrRwy}, QNH ${arrQnh}.`, `${CS}，${S.app.zh}，預計 ${arrRwy} 跑道 ILS，高度撥定 ${arrQnh}。`);
          later(1, () => altitude(6000));
          later(14, () => { if (atc.stage === 'approach' && player.ias > 260) speed(250); });
          flags.appT = clock;
          flags.arrChange = chance(0.15) ? clock + 20 + rng() * 30 : null;
        }, `passing ${altEn(Math.round(p.altFt / 1000) * 1000)}`, '下降中');
      }
      if (atc.stage === 'approach' && idle) {
        if (flags.arrChange && clock > flags.arrChange && !vec) { flags.arrChange = null; changeRunway(true); }
        if (!vec && atc.freq === S.app && (toIF() < 16 || Nav.dist(p, arr.center) < 28 * NM) && clock - (flags.appT || 0) > 8) {
          if (chance(0.2) && !flags.orbit && p.altFt > 4000) {
            flags.orbit = true;
            instruct(atc.freq, { en: `${CS}, make one left three sixty for spacing.`, zh: `${CS}，向左盤旋一圈，隔離需要。`, rb: `Left three sixty, ${CS}.`, rbZh: `左盤旋一圈，${CS}。`, wrong: `Right three sixty, ${CS}.`, onRead: () => { flags.appT = clock + 80; atc.assigned = {}; } });
          } else startVectors();
        }
        runVectors(p);
      }

      // 偏離指定值
      if (atc.assigned.direct) { const i = nav.plan.findIndex(w => w.name === atc.assigned.direct); if (i < 0 || nav.wp > i) delete atc.assigned.direct; }
      const as = atc.assigned;
      if (['departing', 'climb', 'cruise', 'descent', 'approach'].includes(atc.stage) && as.since !== undefined && !atc.pending && !p.onGround) {
        const age = clock - as.since;
        const fix = as.direct && nav.plan.find(w => w.name === as.direct);
        // 正在往指定方向轉的時候不算偏離
        const turningTo = want => Math.abs(p.bank) > 8 && Math.sign(diff(want, p.hdg)) === Math.sign(p.bank);
        const offHdg = as.hdg !== undefined && age > 35 && Math.abs(diff(p.hdg, as.hdg)) > 20 && !turningTo(as.hdg) && !(vec && vec.cleared);
        const offDir = fix && age > 45 && Math.abs(diff(p.track, Nav.brg(p, fix))) > 30 && !turningTo(Nav.brg(p, fix));
        const offAlt = as.alt && age > 60 && !(p.vnavWait && as.alt < p.altFt) && Math.abs(p.altFt - as.alt) > 500 && !(Math.sign(as.alt - p.altFt) * p.vs > 400);
        const offSpd = as.spd && age > 100 && Math.abs(p.ias - as.spd) > 25;
        flags.dev = offHdg || offDir || offAlt || offSpd ? (flags.dev || 0) + dt : 0;
        if (flags.dev > 15) {
          flags.dev = 0; as.since = clock - 20;
          if (offHdg) { violate('偏離指定航向'); info(atc.freq, `${CS}, confirm flying heading ${h3(as.hdg)}?`, `${CS}，確認航向 ${h3(as.hdg)}？`); }
          else if (offDir) { violate('偏離直飛航路'); info(atc.freq, `${CS}, confirm proceeding direct ${as.direct}?`, `${CS}，確認直飛 ${as.direct}？`); }
          else if (offAlt) { violate('偏離指定高度'); info(atc.freq, `${CS}, check altitude, assigned ${altEn(as.alt)}.`, `${CS}，檢查高度，指定 ${altZh(as.alt)}。`); }
          else { violate('偏離指定速度'); info(atc.freq, `${CS}, check speed, assigned ${as.spd} knots.`, `${CS}，檢查速度，指定 ${as.spd} 節。`); }
        }
      }

      // 五邊
      if (atc.stage === 'final' && !p.onGround) {
        const c = Nav.rwc(arwy(), p), d = -c.along;
        if (!atc.cleared && d < 7000 && d > 0 && atc.freq === S.atwr && idle) tryLand();
        if (!atc.cleared && d < 500 && d > 0 && p.aglFt < 300 && (!flags.wentAround || clock - flags.gaClock > 100)) goAround('no landing clearance', '沒有落地許可');
        if (atc.cleared && flags.gaAt && d < flags.gaAt && d > 0) goAround(pick(['vehicle on the runway', 'birds on the runway', 'preceding aircraft still on the runway']), '跑道上有狀況');
      }

      // 落地後
      if (atc.stage === 'rollout' && p.onGround && p.gs < 90 && !flags.vacate && !atc.pending) {
        flags.vacate = true;
        const r = arwy(), c = Nav.rwc(r, p);
        const full = Nav.exitRoute(arr.icao, r.id, c.along + Math.max(120, (p.gs / 1.944) ** 2 / 3.2), atc.arrStand.ref);
        let k = 0; while (k < full.pts.length - 1 && Math.abs(Nav.rwc(r, full.pts[k]).cross) < 100) k++;
        flags.arrFull = full; flags.exitPt = full.pts[k];
        atc.route = { pts: [{ e: p.e, n: p.n }, ...full.pts.slice(0, k + 1)], hold: full.pts[k] };
        const ex = Nav.phon(full.exit);
        instruct(atc.freq, {
          en: `${CS}, vacate via ${ex}, contact ${S.agnd.name} ${S.agnd.freq} when clear.`, zh: `${CS}，由 ${full.exit} 脫離跑道，脫離後聯絡地面 ${S.agnd.freq}。`,
          rb: `Vacate via ${ex}, ground ${S.agnd.freq}, ${CS}.`, rbZh: `${full.exit} 脫離，地面 ${S.agnd.freq}，${CS}。`,
          wrong: `Vacate right, ${CS}.`
        });
      }
      if (atc.stage === 'rollout' && flags.exitPt && p.gs < 10 && !atc.pending && !atc.current && (Math.abs(Nav.rwc(arwy(), p).cross) > 80 || Nav.dist(p, flags.exitPt) < 50)) {
        atc.stage = 'vacated'; atc.nextFreq = S.agnd; if (!real) atc.freq = S.agnd;
        flags.sayEn = `runway vacated, request taxi to gate ${atc.arrStand.ref}`; flags.sayZh = '';
        flags.checkin = () => {
          if (chance(0.2)) {
            const near = Nav.stands(arr.icao).filter(s => s !== atc.arrStand).sort((a, b) => Nav.dist(a, atc.arrStand) - Nav.dist(b, atc.arrStand))[0];
            if (near) { info(S.agnd, `${CS}, gate ${atc.arrStand.ref} is occupied, expect gate ${near.ref}.`, `${CS}，${atc.arrStand.ref} 號機位被占用，改到 ${near.ref}。`); atc.arrStand = near; }
          }
          const full = Nav.exitRoute(arr.icao, arrRwy, Nav.rwc(arwy(), flags.exitPt).along - 80, atc.arrStand.ref);
          const pts = full.pts.slice(); let k = 0;
          // 滑行終點：鼻輪到停止線時的機身位置
          if (opts.stopShort) pts[pts.length - 1] = Nav.off(atc.arrStand, atc.arrStand.hdg + 180, opts.stopShort(atc.arrStand));
          while (k < pts.length - 2 && Math.abs(Nav.rwc(arwy(), pts[k]).cross) < 80) k++;
          const route = { pts: [{ e: player.e, n: player.n }, ...pts.slice(k)], refs: ['', ...full.refs.slice(k)] };
          const via = Nav.via(route);
          setTaxi(arr.icao, route, null);
          atc.route.full = route;
          const x = crossZh();
          atc.stage = 'taxiin';
          instruct(S.agnd, {
            en: `${CS}, ${S.agnd.name}, taxi to gate ${atc.arrStand.ref} via ${via.en}${x.length ? `, hold short of runway ${x[0]}` : ''}.`,
            zh: `${CS}，${S.agnd.zh}，經 ${via.zh} 滑到 ${atc.arrStand.ref} 號機位${x.length ? `，在 ${x[0]} 跑道前等待` : ''}。`,
            rb: `Gate ${atc.arrStand.ref} via ${via.en}${x.length ? `, hold short runway ${x[0]}` : ''}, ${CS}.`,
            rbZh: `經 ${via.zh} 到 ${atc.arrStand.ref}，${CS}。`,
            wrong: `Gate ${atc.depStand.ref === atc.arrStand.ref ? '1' : atc.depStand.ref} via ${via.en}, ${CS}.`
          });
        };
      }
      if (atc.stage === 'taxiin' && p.gs < 1 && Nav.dist(p, atc.arrStand) < 40) {
        atc.stage = 'done'; atc.pending = null; flags.checkin = null; atc.route = null;
        if (opts.onDone) opts.onDone();
      }
    };

    atc.touchdown = function (td) {
      // 起飛滾行中彈跳一下不算落地
      if (['cold', 'cleared', 'pushing', 'pushed', 'taxi', 'holdshort', 'lineup', 'takeoff'].includes(atc.stage)) return;
      if (['rollout', 'vacated', 'taxiin', 'done'].includes(atc.stage)) return;
      if (!atc.cleared) violate('沒有落地許可就落地');
      if (td.ap !== arr.icao) violate(`落在${Nav.airports[td.ap].zh}，不是目的地`);
      else if (td.rwy && td.rwy !== arrRwy) violate(`落錯跑道（應為 ${arrRwy}）`);
      atc.pending = null; atc.stage = 'rollout'; atc.cleared = false; atc.assigned = {}; vec = null; flags.vacate = false; flags.gaAt = null;
    };

    atc.startAt = function (where, nearArr) {
      if (where === 'runway') {
        atc.stage = 'lineup'; atc.freq = S.twr; atc.squawk = '2201';
        later(4, () => { flags.ready = true; tryTakeoff(); });
      } else if (where === 'cruise') {
        atc.stage = 'cruise'; atc.freq = S.ctl1; atc.squawk = '2201'; flags.departedAt = 0; flags.cruiseEvent = 30;
        if (nearArr && S.ctl2) { atc.freq = S.ctl2; flags.fir = true; } // 長程跳過巡航後，直接在目的地那邊的區管
        atc.assigned = { alt: cruise, since: 0 };
      } else if (where === 'short') {
        // 短五邊：直接進場，跟塔台回報五邊
        atc.stage = 'final'; atc.freq = S.atwr; atc.squawk = '2201'; flags.descentGiven = true; flags.orbit = true;
        nav.wp = nav.plan.length - 1;
        later(1.5, () => info(S.atwr, `${CS}, ${S.atwr.name}, continue approach runway ${arrRwy}, report final.`, `${CS}，${S.atwr.zh}，${arrRwy} 跑道繼續進場，五邊回報。`));
      } else if (where === 'approach') {
        atc.stage = 'approach'; atc.freq = S.app; atc.squawk = '2201'; flags.descentGiven = true; flags.appT = -5; flags.orbit = true;
        nav.wp = nav.plan.findIndex(w => w.ifix);
        later(1.5, () => info(S.app, `${CS}, ${S.app.name}, radar contact, expect ILS runway ${arrRwy}, QNH ${arrQnh}.`, `${CS}，${S.app.zh}，雷達識別，預計 ${arrRwy} 跑道 ILS，${arrQnh}。`));
      }
    };
    atc.changeRunway = changeRunway;
    return atc;
  }

  const ATCIFR = { create };
  g.ATCIFR = ATCIFR;
  if (typeof module !== 'undefined') module.exports = ATCIFR;
})(typeof window !== 'undefined' ? window : globalThis);
