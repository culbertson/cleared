// 航空公司經營：機隊、任務、買賣、員工（電腦飛行員）、貸款、帳本。純邏輯，不碰畫面，node 可以直接測。
// 金額單位：遊戲幣 $。票價與油價是照現實算的，飛機價格是現實的 5%（不然買第一架要飛幾千趟）。
(function (g) {
  const Nav = g.Nav || (typeof require === 'function' ? require('./nav.js').Nav : null);
  const Aircraft = g.Aircraft || (typeof require === 'function' ? require('./aircraft.js') : null);
  const PRICE_SCALE = 0.05;
  const PREMIUM = 2.0;                     // 自己開的包機任務比電腦排班的票價高多少
  const TIME_MULT = 6;                     // 你飛的時候公司的時鐘走快幾倍（電腦機長才賺得到錢）
  const AI_SHARE = 0.3;                    // 電腦機長的營收扣掉管銷、行政後留下幾成
  // 機型：現實新機價（百萬美元）、座位、貨艙（公斤）、巡航速度（節）、本場名稱。年份 = 目前可買到的新舊範圍
  const SPEC = {
    AT76: { new: 26, seats: 72, hold: 1800, kts: 270, age: [0, 22] },
    B738: { new: 55, seats: 189, hold: 20000, kts: 450, age: [3, 22] },
    A20N: { new: 52, seats: 194, hold: 16000, kts: 450, age: [0, 9] },
    B38M: { new: 55, seats: 189, hold: 20000, kts: 450, age: [0, 8] },
    A21N: { new: 63, seats: 244, hold: 18000, kts: 450, age: [0, 9] },
    A333: { new: 100, seats: 440, hold: 45000, kts: 470, age: [3, 20] },
    A339: { new: 135, seats: 440, hold: 45000, kts: 470, age: [0, 6] },
    A359: { new: 150, seats: 440, hold: 53000, kts: 488, age: [0, 9] },
    B789: { new: 145, seats: 420, hold: 50000, kts: 488, age: [0, 12] },
    B78X: { new: 160, seats: 440, hold: 57000, kts: 488, age: [0, 8] },
    B77W: { new: 155, seats: 550, hold: 68000, kts: 482, age: [3, 18] },
    A35K: { new: 190, seats: 480, hold: 60000, kts: 488, age: [0, 6] },
    B748: { new: 160, seats: 467, hold: 60000, kts: 490, age: [6, 14] },
    A388: { new: 240, seats: 525, hold: 66000, kts: 488, age: [6, 16] }
  };
  const TYPE_ORDER = Object.keys(SPEC);
  const START_CASH = 800000, START_REP = 30;
  const CAPTAIN_RATE = 160, MED_FEE = 400, MED_DAYS = 365;   // 你持 CPL 時外聘機長每小時多少、Class 1 體檢費與有效天數（現實：12 個月）
  const TURN_H = 1.0;                     // 落地到下一次起飛的整備時間（小時）
  const DAY_H = 14;                        // 電腦飛行員一天可以排的飛行時數
  const START_MULT = { gate: 1, runway: 0.85, cruise: 0.4, approach: 0.28 };

  // ---------- 小工具 ----------
  const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const round = (v, q = 1) => Math.round(v / q) * q;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const airports = () => Nav.airports;
  const dist = (a, b) => Nav.gcNm(a, b);
  const tOf = id => (g.Flight && g.Flight.TYPES && g.Flight.TYPES[id]) || null;
  const metro = a => airports()[a].group === 'tpe';
  const okPair = (id, dep, arr) => dep !== arr && airports()[dep] && airports()[arr] && !(metro(dep) && metro(arr)) && Aircraft.canUse(id, dep) && Aircraft.canUse(id, arr) && Aircraft.inRange(id, dist(dep, arr), tOf(id));
  // 機場大小：停機位數開根號，大機場旅客多、油價與起降費也高
  const weight = icao => Math.pow(Math.max(3, Nav.stands(icao).length), 0.55);
  const regionOf = icao => airports()[icao].group || icao;

  // ---------- 價格 ----------
  const newPrice = id => Math.round(SPEC[id].new * 1e6 * PRICE_SCALE / 1e4) * 1e4;
  const valueAt = (id, age, cond = 100) => Math.round(newPrice(id) * Math.max(0.22, 1 - 0.045 * age) * (0.82 + 0.18 * cond / 100) / 1e3) * 1e3;
  const value = c => valueAt(c.type, c.age + Math.max(0, (c.hours || 0) - (c.h0 ?? c.hours ?? 0)) / 3500, c.cond);
  const fuelPrice = (icao, day) => { // 每公斤航空燃油價，各地不同、隨時間慢慢波動
    const reg = 0.78 + (hash('fuel' + regionOf(icao)) % 100) / 100 * 0.5;
    return +(reg * (1 + 0.12 * Math.sin(day / 11 + hash(regionOf(icao)) % 7))).toFixed(3);
  };
  const landingFee = (id, icao) => { const T = tOf(id); const mt = (T ? T.mtow : 80000) / 1000; return Math.round((60 + mt * 7.5) * (0.6 + weight(icao) / 9)); };
  const fare = nm => 38 + 0.17 * Math.min(nm, 800) + 0.075 * Math.max(0, nm - 800);
  const cargoRate = nm => 0.25 + 0.00028 * nm;
  const maintPerHour = id => Math.round(SPEC[id].new * 1e6 * 0.000027);
  const blockHours = (id, nm) => nm / SPEC[id].kts + 0.35;
  const burnKg = (id, nm) => { const T = tOf(id); return Math.round(nm * (T && T.burnNm ? T.burnNm : SPEC[id].seats * 0.034) * 1.12 + 250); };
  const repF = s => 0.9 + clamp(s.rep, 0, 100) / 100 * 0.35;

  // ---------- 建立 ----------
  function create(o) {
    const hub = o.hub || 'RCTP';
    const s = {
      v: 1, name: o.name || '藍鵲航空', code: (o.code || 'BL').toUpperCase().slice(0, 3), color: o.color || '#0f766e', hub, bases: [hub],
      cash: START_CASH, loans: [], day: 0, medUntil: MED_DAYS, rep: START_REP, fleet: [], pilots: [], job: null, taken: {}, nextId: 1,
      stats: { flights: 0, hours: 0, revenue: 0, costs: 0, pax: 0, cargo: 0, nm: 0, crashes: 0, aiFlights: 0 }, ledger: [], founded: new Date().toISOString().slice(0, 10)
    };
    log(s, '創立', `${s.name} 成立，基地 ${hub}`, 0);
    return s;
  }
  function log(s, kind, text, amt) { s.ledger.push({ day: +s.day.toFixed(2), kind, text, amt: Math.round(amt) }); if (s.ledger.length > 150) s.ledger.splice(0, s.ledger.length - 150); }
  const reg = s => 'B-' + String(18000 + (s.nextId++ * 37) % 1999).padStart(5, '0');
  const craftOf = (s, id) => s.fleet.find(c => c.id === id);
  const netWorth = s => s.cash + s.fleet.reduce((t, c) => t + value(c), 0) - s.loans.reduce((t, l) => t + l.principal, 0);
  const loanLimit = s => Math.max(0, round(300000 + 0.6 * (s.fleet.reduce((t, c) => t + value(c), 0) + Math.max(0, s.cash)) + s.rep * 8000, 10000) - s.loans.reduce((t, l) => t + l.principal, 0));
  const dateOf = s => { const d = new Date(); d.setDate(d.getDate() + Math.floor(s.day)); return d; };

  // ---------- 二手與新機市場 ----------
  // 每 7 天換一批，位置散在各地：要自己飛回來，或付調機費
  function market(s) {
    const week = Math.floor(s.day / 7), r = rng(hash('mkt' + week + s.hub)), out = [], ids = Object.keys(airports());
    const hubs = ids.filter(a => weight(a) > 5.5);
    for (const id of TYPE_ORDER) {
      const n = id === 'AT76' || id === 'A21N' || id === 'B738' ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const sp = SPEC[id], age = i === 0 && sp.age[0] === 0 ? 0 : Math.round(sp.age[0] + r() * (sp.age[1] - sp.age[0]));
        const cond = age === 0 ? 100 : Math.round(clamp(97 - age * 2.2 - r() * 10, 45, 99));
        const loc = i === 0 ? s.hub : (id === 'AT76' ? ['RCTP', 'RCSS', 'RCKH', 'RJFF', 'ROAH', 'RCMQ'] : hubs)[Math.floor(r() * (id === 'AT76' ? 6 : hubs.length))];
        if (!Aircraft.canUse(id, loc)) continue;
        out.push({ key: `${week}-${id}-${i}`, type: id, age, cond, hours: Math.round(age * 2600 * (0.7 + r() * 0.5)), loc, price: Math.round(valueAt(id, age + 0, cond) * (0.95 + r() * 0.12) / 1e3) * 1e3 });
      }
    }
    return out.filter(m => !(s.taken['m' + m.key]));
  }
  const ferryFee = (id, a, b) => { const nm = dist(a, b); return Math.round((900 + nm * (3 + SPEC[id].seats / 40)) / 10) * 10; };

  function buy(s, m, deliver) { // deliver: 'fly'（自己飛去接）| 'ship'（付調機費直接送到基地）
    const fee = deliver === 'ship' && m.loc !== s.hub ? ferryFee(m.type, m.loc, s.hub) : 0;
    if (s.cash < m.price + fee) return { ok: false, msg: `現金不夠（需要 $${(m.price + fee).toLocaleString()}）` };
    s.cash -= m.price + fee; s.taken['m' + m.key] = 1;
    const c = { id: s.nextId, type: m.type, reg: reg(s), age: m.age, hours: m.hours, h0: m.hours, cond: m.cond, loc: deliver === 'ship' ? s.hub : m.loc, status: 'idle', pilot: null, bought: m.price, since: s.day, checkAt: m.hours + 600 };
    s.fleet.push(c); log(s, '購機', `買下 ${c.reg}（${m.type}，${m.age} 年）`, -m.price); if (fee) log(s, '調機', `${c.reg} 調機到 ${s.hub}`, -fee);
    return { ok: true, craft: c, msg: `${c.reg} 已加入機隊` };
  }
  function sell(s, id) {
    const c = craftOf(s, id); if (!c || c.status === 'job') return { ok: false, msg: '這架現在不能賣' };
    const price = Math.round(value(c) * 0.88 / 1e3) * 1e3;
    s.cash += price; s.fleet.splice(s.fleet.indexOf(c), 1); for (const p of s.pilots) if (p.plane === id) p.plane = null;
    log(s, '賣機', `賣掉 ${c.reg}`, price); return { ok: true, msg: `賣出 $${price.toLocaleString()}` };
  }

  // ---------- 修護 ----------
  const repairCost = c => Math.round((100 - c.cond) * newPrice(c.type) * 0.0011 / 10) * 10;
  function repair(s, id) {
    const c = craftOf(s, id); if (!c) return { ok: false, msg: '' };
    if (!s.bases.includes(c.loc)) return { ok: false, msg: '只有基地機場才能維修' };
    if (c.status === 'job') return { ok: false, msg: '飛行中' };
    const cost = repairCost(c); if (c.cond >= 99.5) return { ok: false, msg: '狀況良好，不用修' };
    if (s.cash < cost) return { ok: false, msg: `現金不夠（需要 $${cost.toLocaleString()}）` };
    const dur = (1 + (100 - c.cond) / 100) * 0.5;
    s.cash -= cost; c.cond = 100; c.checkAt = Math.max(c.checkAt || 0, c.hours + 600); log(s, '維修', `${c.reg} 修到全新狀態`, -cost);
    advance(s, dur); return { ok: true, msg: `維修完成 -$${cost.toLocaleString()}` };
  }

  // ---------- 任務板 ----------
  // 從某架飛機目前的位置能接的任務：每天固定一批，接走就不再出現
  function jobs(s, c) {
    const T = SPEC[c.type], day = Math.floor(s.day), r = rng(hash(`${c.loc}|${c.type}|${day}|${s.hub}`)), out = [];
    const cand = Object.keys(airports()).filter(a => okPair(c.type, c.loc, a));
    if (!cand.length) return out;
    const wts = cand.map(a => weight(a) * (a === s.hub ? 1.6 : 1) * (s.bases.includes(a) ? 1.5 : 1));
    const total = wts.reduce((t, x) => t + x, 0), pick = () => { let x = r() * total; for (let i = 0; i < cand.length; i++) { x -= wts[i]; if (x <= 0) return cand[i]; } return cand[0]; };
    for (let i = 0, guard = 0; out.length < 8 && guard < 60; guard++) {
      const arr = pick(); if (out.some(j => j.arr === arr)) continue;
      const nm = Math.round(dist(c.loc, arr)), k = r(), kind = k < 0.12 && T.seats <= 200 ? 'vip' : k < 0.3 ? 'cargo' : 'pax';
      const demand = clamp(0.5 + weight(arr) / 22 + weight(c.loc) / 26 + (r() - 0.5) * 0.35, 0.3, 1);
      const pax = kind === 'cargo' ? 0 : kind === 'vip' ? Math.max(8, Math.round(T.seats * 0.12)) : Math.max(4, Math.round(T.seats * demand * (0.78 + r() * 0.22)));
      const cargo = kind === 'cargo' ? Math.round(T.hold * (0.55 + r() * 0.4) / 100) * 100 : Math.round(T.hold * (0.1 + r() * 0.35) * (kind === 'vip' ? 0.2 : 1) / 100) * 100;
      const j = { id: `${day}-${c.loc}-${arr}-${i++}`, dep: c.loc, arr, nm, kind, pax, cargo, due: s.day + 1 + Math.floor(r() * 4), rush: r() < 0.16 };
      j.pay = quote(s, c, j); out.push(j);
    }
    return out.filter(j => !s.taken['j' + j.id]).sort((a, b) => b.pay.net - a.pay.net);
  }
  // 報價：收入 − 預估成本
  function quote(s, c, j) {
    const rev = (j.kind === 'vip' ? 5.5 : 1) * j.pax * fare(j.nm) + j.cargo * cargoRate(j.nm);
    const gross = rev * repF(s) * (j.rush ? 1.3 : 1) * PREMIUM;
    const fuel = burnKg(c.type, j.nm) * fuelPrice(j.dep, s.day), fees = landingFee(c.type, j.arr) + j.pax * 4.5;
    const maint = Math.round(maintPerHour(c.type) * blockHours(c.type, j.nm) * (1 + (100 - c.cond) / 120));
    return { gross: Math.round(gross), fuel: Math.round(fuel), fees: Math.round(fees), maint, net: Math.round(gross - fuel - fees - maint), hours: +blockHours(c.type, j.nm).toFixed(1) };
  }
  function accept(s, craftId, j) {
    const c = craftOf(s, craftId);
    if (!c || c.status !== 'idle') return { ok: false, msg: '這架飛機現在沒空' };
    if (c.cond < 45) return { ok: false, msg: '狀況太差，要先維修（低於 45%）' };
    if (s.job) return { ok: false, msg: '已經有一趟任務了' };
    s.taken['j' + j.id] = 1; c.status = 'job'; s.job = { ...j, craft: craftId, ferry: false, taken: s.day }; return { ok: true };
  }
  function ferry(s, craftId, to) {
    const c = craftOf(s, craftId); if (!c || c.status !== 'idle') return { ok: false, msg: '這架飛機現在沒空' };
    if (s.job) return { ok: false, msg: '已經有一趟任務了' };
    if (!okPair(c.type, c.loc, to)) return { ok: false, msg: '這架飛不了這段' };
    c.status = 'job'; s.job = { id: 'F' + s.day + c.id, dep: c.loc, arr: to, nm: Math.round(dist(c.loc, to)), kind: 'ferry', pax: 0, cargo: 0, due: 1e9, craft: craftId, ferry: true, pay: { gross: 0, net: 0 } };
    return { ok: true };
  }
  function cancel(s) { if (!s.job) return; const c = craftOf(s, s.job.craft); if (c) c.status = 'idle'; if (!s.job.ferry) delete s.taken['j' + s.job.id]; s.job = null; }

  // ---------- 飛完結算 ----------
  // r: { minutes, burnedKg, score(0-100 或 null), fpm, violations, crash, startMode, level, pax, cargo }
  function settle(s, r) {
    const j = s.job; if (!j) return null;
    const c = craftOf(s, j.craft), lines = [], out = { lines, net: 0 };
    s.job = null;
    if (!c) return out;
    const hours = Math.max(0.1, r.minutes / 60);
    const fuelCost = Math.round((r.burnedKg || 0) * fuelPrice(j.dep, s.day)), fees = j.ferry ? 0 : landingFee(c.type, j.arr) + Math.round((r.pax ?? j.pax) * 4.5);
    const maint = Math.round(maintPerHour(c.type) * hours * (1 + (100 - c.cond) / 120));
    // 實際載了多少：按重量算跟訂單的比例，運費照比例付（沒上貨就沒有貨的錢）
    const carriedPax = r.pax ?? j.pax, carriedCargo = r.cargo ?? j.cargo, ordered = j.pax * 95 + j.cargo;
    const frac = ordered ? clamp((carriedPax * 95 + carriedCargo) / ordered, 0, 1) : 1;
    if (r.crash) {
      const pay = Math.round(value(c) * 0.6 / 1e3) * 1e3; s.cash += pay; s.rep = clamp(s.rep - 12, 0, 100); s.fleet.splice(s.fleet.indexOf(c), 1);
      for (const p of s.pilots) if (p.plane === c.id) p.plane = null; s.stats.crashes++;
      log(s, '事故', `${c.reg} 全毀，保險理賠`, pay); lines.push(`${c.reg} 全毀。保險理賠 $${pay.toLocaleString()}（機價的 60%）、聲望 −12。`); out.net = pay; out.crash = true;
      advance(s, 1); return out;
    }
    let gross = 0, mult = 1;
    if (!j.ferry) {
      const q = quote(s, c, j); gross = q.gross * frac;
      mult *= START_MULT[r.startMode || 'gate'] ?? 1; mult *= r.level === 'real' ? 1.1 : 0.92;
      if (r.score !== null && r.score !== undefined) mult *= r.score >= 90 ? 1.12 : r.score >= 75 ? 1.04 : r.score >= 55 ? 1 : 0.9;
      mult *= Math.max(0.7, 1 - (r.violations || 0) * 0.025);
      const late = s.day + hours / 24 > j.due; if (late) mult *= 0.75;
      gross = Math.round(gross * mult);
      lines.push(`運費收入 $${gross.toLocaleString()}（${j.pax ? `旅客 ${r.pax ?? j.pax} 人` : ''}${j.cargo ? `${j.pax ? '、' : ''}貨 ${(carriedCargo / 1000).toFixed(1)} 噸` : ''}${frac < 0.995 ? `，只載了訂單的 ${Math.round(frac * 100)}%` : ''}${mult !== 1 ? `，係數 ×${mult.toFixed(2)}` : ''}${late ? '，逾期 −25%' : ''}）`);
    } else lines.push('調機飛行，沒有運費。');
    const capCost = r.captain ? Math.round(CAPTAIN_RATE * hours) : 0;
    const net = gross - fuelCost - fees - maint - capCost;
    lines.push(`燃油 −$${fuelCost.toLocaleString()}（燒了 ${Math.round(r.burnedKg || 0).toLocaleString()} kg）、起降與地勤 −$${fees.toLocaleString()}、維修攤提 −$${maint.toLocaleString()}`);
    if (capCost) lines.push(`你持 CPL 擔任副駕駛，外聘機長 −$${capCost.toLocaleString()}（取得 ATPL 後就不用了）。`);
    s.cash += net; s.stats.revenue += gross; s.stats.costs += fuelCost + fees + maint + capCost; out.net = net;
    log(s, j.ferry ? '調機' : '運費', `${j.dep}→${j.arr} ${c.reg}`, net);
    // 飛機狀態
    const wear = hours * 0.42 + (r.fpm && Math.abs(r.fpm) > 360 ? Math.min(8, (Math.abs(r.fpm) - 360) / 70) : 0) + (r.violations || 0) * 0.3;
    c.cond = clamp(c.cond - wear, 5, 100); c.hours += hours; c.loc = j.arr; c.status = 'idle';
    if (wear > 2.5) lines.push(`機體磨耗 −${wear.toFixed(1)}%（目前 ${Math.round(c.cond)}%）。`); else lines.push(`機體狀況 ${Math.round(c.cond)}%。`);
    if (c.hours > c.checkAt) lines.push(`${c.reg} 已超過定期檢修時數，狀況會加速下降，請回基地維修。`);
    // 聲望
    if (!j.ferry) {
      let d = 0.35 + ((r.score ?? 70) - 70) / 55 - (r.violations || 0) * 0.5; s.rep = clamp(s.rep + d, 0, 100);
      lines.push(`聲望 ${d >= 0 ? '+' : ''}${d.toFixed(1)}（現在 ${s.rep.toFixed(1)}）`);
      s.stats.flights++; s.stats.hours += hours; s.stats.pax += r.pax ?? j.pax; s.stats.cargo += carriedCargo; s.stats.nm += j.nm;
    }
    if (c.cond < 50) lines.push('狀況低於 50%：要先修才能再接單。');
    const adv = advance(s, (hours + TURN_H) / 24 * TIME_MULT);
    if (adv.flights) lines.push(`你飛的這段時間，電腦機長們飛了 ${adv.flights} 趟來回，淨收入 $${Math.round(adv.income).toLocaleString()}；固定支出 −$${Math.round(adv.cost || 0).toLocaleString()}。`);
    else if (adv.cost) lines.push(`固定支出（保險、薪水、利息）−$${Math.round(adv.cost).toLocaleString()}。`);
    return out;
  }

  // ---------- 時間往前：電腦飛行員的班表、每日固定支出 ----------
  function advance(s, days) {
    if (days <= 0) return { income: 0, flights: 0 };
    const t0 = s.day, t1 = s.day + days; let income = 0, flights = 0;
    for (const c of s.fleet) if (c.status === 'ai') { const r = runAi(s, c, t1); income += r.net; flights += r.n; }
    // 每日固定：貸款利息、保險、薪水、分基地租金
    const whole = Math.floor(t1) - Math.floor(t0) || 0, frac = days;
    const perDay = s.loans.reduce((t, l) => t + l.principal * l.rate / 365, 0) + s.fleet.reduce((t, c) => t + value(c) * 0.00004, 0) + s.pilots.reduce((t, p) => t + p.wage, 0)
      + s.bases.filter(b => b !== s.hub).reduce((t, b) => t + 150 * weight(b), 0);
    const cost = Math.round(perDay * frac);
    if (cost) { s.cash -= cost; s.stats.costs += cost; if (whole > 0 || cost > 500) log(s, '固定支出', `利息、保險、薪水（${frac.toFixed(1)} 天）`, -cost); }
    s.day = t1; if (s.day > 40 + 40 * Object.keys(s.taken).length / 40) { for (const k of Object.keys(s.taken)) if (k[0] === 'j' && +k.slice(1).split('-')[0] < Math.floor(s.day) - 3) delete s.taken[k]; }
    return { income, flights, cost };
  }
  // 一架交給電腦飛的飛機：基地出發、跑一趟、回基地，一直到 until
  function runAi(s, c, until) {
    const p = s.pilots.find(x => x.plane === c.id); let net = 0, n = 0;
    c.t = c.t ?? s.day;
    if (!p) { c.status = 'idle'; return { net, n }; }
    const home = p.base || s.hub, T = SPEC[c.type];
    for (let guard = 0; c.t < until && guard < 400; guard++) {
      if (c.cond < 55) { // 基地自動維修，半天
        const cost = repairCost(c); if (s.cash < cost) { c.t = until; break; }
        s.cash -= cost; net -= cost; c.cond = 100; c.checkAt = c.hours + 600; c.t += 0.5; log(s, '維修', `${c.reg}（${p.name} 班）自動維修`, -cost); continue;
      }
      if (c.loc !== home) c.loc = home;
      // 選最賺錢的出去、同一個地方回來（飛兩段）
      const list = jobs(s, { ...c, loc: home }).filter(j => okPair(c.type, home, j.arr));
      if (!list.length) { c.t = until; break; }
      const r = rng(hash(c.id + '|' + Math.floor(c.t * 10)));
      const j = list.slice(0, 4).sort((a, b) => b.pay.net / b.pay.hours - a.pay.net / a.pay.hours)[Math.floor(r() * 2)] || list[0];
      const eff = 0.72 + p.skill * 0.04;               // 電腦飛行員的收益係數
      const h = j.pay.hours, back = quote(s, c, { ...j, dep: j.arr, arr: home, kind: 'pax', rush: false, pax: Math.round(T.seats * (0.55 + r() * 0.3)), cargo: Math.round(T.hold * 0.15) });
      const prem = x => x.gross * (1 - 1 / PREMIUM);                       // 電腦排班沒有包機溢價
      const profit = Math.round(((j.pay.net - prem(j.pay)) + (back.net - prem(back))) * eff * AI_SHARE);
      const days = (h * 2 + TURN_H * 2) * (24 / DAY_H) / 24;
      if (c.t + days > until + 0.0001 && guard > 0) { break; }
      c.t += days; c.hours += h * 2; c.cond = clamp(c.cond - h * 2 * 0.42 - (r() < 0.04 - p.skill * 0.006 ? 4 + r() * 8 : 0), 5, 100);
      s.cash += profit; net += profit; n++; s.stats.aiFlights += 2; s.stats.revenue += Math.round(j.pay.gross / PREMIUM * eff); s.stats.nm += j.nm * 2;
      p.flights = (p.flights || 0) + 2; p.earned = (p.earned || 0) + profit;
    }
    if (c.t < until) c.t = until;
    return { net, n };
  }

  // ---------- 員工 ----------
  const SURN = ['陳', '林', '黃', '張', '李', '王', '吳', '劉', '蔡', '楊', '許', '鄭', '謝', '郭', '洪', '邱', '曾', '廖', '賴', '徐'];
  const GIVEN = ['志明', '怡君', '建宏', '雅婷', '俊傑', '淑芬', '宗翰', '家豪', '佳穎', '承恩', '怡萱', '冠宇', '品妍', '柏翰', '育成', '郁婷', '宥廷', '心怡', '士豪', '詩涵'];
  function candidates(s) {
    const r = rng(hash('crew' + Math.floor(s.day / 5))), out = [];
    for (let i = 0; i < 5; i++) { const skill = 1 + Math.floor(r() * 5); out.push({ key: `c${Math.floor(s.day / 5)}-${i}`, name: SURN[Math.floor(r() * 20)] + GIVEN[Math.floor(r() * 20)], skill, wage: 260 + skill * 120 + Math.round(r() * 40), hire: 6000 + skill * 3000 }); }
    return out.filter(c => !s.taken['p' + c.key]);
  }
  function hire(s, cand) {
    if (s.cash < cand.hire) return { ok: false, msg: `現金不夠（簽約金 $${cand.hire.toLocaleString()}）` };
    s.cash -= cand.hire; s.taken['p' + cand.key] = 1; const p = { id: s.nextId++, name: cand.name, skill: cand.skill, wage: cand.wage, plane: null, base: s.hub, flights: 0, earned: 0 };
    s.pilots.push(p); log(s, '聘僱', `聘請機長 ${p.name}`, -cand.hire); return { ok: true, pilot: p };
  }
  function fire(s, id) { const i = s.pilots.findIndex(p => p.id === id); if (i < 0) return; const p = s.pilots[i], c = craftOf(s, p.plane); if (c && c.status === 'ai') c.status = 'idle'; s.pilots.splice(i, 1); log(s, '離職', `${p.name} 離職`, 0); }
  // 把一架飛機交給電腦飛行員：飛機得在這位飛行員的基地、狀況夠好
  function assign(s, pid, craftId) {
    const p = s.pilots.find(x => x.id === pid); if (!p) return { ok: false, msg: '找不到這位機長' };
    const old = craftOf(s, p.plane); if (old && old.status === 'ai') old.status = 'idle'; p.plane = null;
    if (craftId == null) return { ok: true };
    const c = craftOf(s, craftId); if (!c) return { ok: false, msg: '' };
    if (c.status !== 'idle') return { ok: false, msg: '這架飛機現在沒空' };
    if (!s.bases.includes(c.loc)) return { ok: false, msg: '飛機要停在基地才能交給機長' };
    if (c.cond < 60) return { ok: false, msg: '狀況不到 60%，先修好' };
    const other = s.pilots.find(x => x.plane === c.id); if (other) other.plane = null;
    p.plane = c.id; p.base = c.loc; c.status = 'ai'; c.t = s.day; return { ok: true };
  }
  function addBase(s, icao) {
    if (s.bases.includes(icao)) return { ok: false, msg: '已經是基地' };
    const cost = Math.round(60000 * weight(icao) / 100) * 100; if (s.cash < cost) return { ok: false, msg: `現金不夠（開設費 $${cost.toLocaleString()}）` };
    s.cash -= cost; s.bases.push(icao); log(s, '基地', `開設 ${icao} 基地`, -cost); return { ok: true, cost };
  }
  const baseCost = icao => Math.round(60000 * weight(icao) / 100) * 100;

  // ---------- 貸款 ----------
  function borrow(s, amt) {
    const lim = loanLimit(s); amt = Math.min(round(amt, 10000), lim); if (amt <= 0) return { ok: false, msg: '目前的信用額度用完了' };
    s.cash += amt; s.loans.push({ id: s.nextId++, principal: amt, rate: +(0.065 - s.rep * 0.0004).toFixed(4), day: s.day }); log(s, '貸款', `借款 $${amt.toLocaleString()}`, amt); return { ok: true, amt };
  }
  function repay(s, id, amt) {
    const l = s.loans.find(x => x.id === id); if (!l) return { ok: false };
    amt = Math.min(amt ?? l.principal, l.principal, s.cash); if (amt <= 0) return { ok: false, msg: '現金不夠' };
    s.cash -= amt; l.principal -= amt; if (l.principal <= 0) s.loans.splice(s.loans.indexOf(l), 1); log(s, '還款', `還款 $${amt.toLocaleString()}`, -amt); return { ok: true };
  }

  // Class 1 體檢：12 個月有效，過期不能自己開飛機（電腦機長不受影響）。舊存檔沒有這個欄位就從今天起算一年
  function medOk(s) { if (s.medUntil === undefined) s.medUntil = s.day + MED_DAYS; return s.day < s.medUntil; }
  function renewMedical(s) {
    if (s.cash < MED_FEE) return { ok: false, msg: `體檢費 $${MED_FEE} 不夠` };
    s.cash -= MED_FEE; s.medUntil = Math.max(s.day, medOk(s) ? s.medUntil : 0) + MED_DAYS; log(s, '體檢', 'Class 1 體檢', -MED_FEE);
    return { ok: true, msg: `體檢通過，有效到第 ${Math.floor(s.medUntil) + 1} 天（花 $${MED_FEE}）` };
  }

  g.Airline = {
    CAPTAIN_RATE, MED_FEE, MED_DAYS, medOk, renewMedical,
    SPEC, TYPE_ORDER, PRICE_SCALE, PREMIUM, TIME_MULT, START_CASH, create, market, buy, sell, repair, repairCost, jobs, quote, accept, ferry, cancel, settle, advance, candidates, hire, fire, assign, addBase, baseCost,
    borrow, repay, loanLimit, netWorth, value, newPrice, valueAt, fuelPrice, landingFee, ferryFee, okPair, weight, blockHours, burnKg, dateOf, craftOf, repF, START_MULT, fare
  };
  if (typeof module !== 'undefined') module.exports = g.Airline;
})(typeof window !== 'undefined' ? window : globalThis);
