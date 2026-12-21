// 主迴圈、選單、操控、聲音與介面
(function () {
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const el = (tag, props, ...kids) => { const e = document.createElement(tag); Object.assign(e, props || {}); for (const k of kids) if (k !== null && k !== undefined) e.append(k); return e; };
  const btn = (text, fn, cls) => el('button', { type: 'button', onclick: fn, className: cls || '' }, text);
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 不能存就算了 */ } } };

  const world = World.create($('view'));
  const hud = $('hud').getContext('2d'), mini = $('mini').getContext('2d'), smap = $('smap').getContext('2d'), fmap = $('fmap').getContext('2d');
  let G = null, W = 0, H = 0, rot = false, dpr = 1;
  const input = { x: 0, y: 0, rud: 0, keys: new Set() };

  // ---- 版面 ----
  const toApp = (x, y) => rot ? { x: y, y: innerWidth - x } : { x, y };
  function rel(e, node) {
    const r = node.getBoundingClientRect();
    const p = toApp(e.clientX, e.clientY), c = toApp(r.left + r.width / 2, r.top + r.height / 2);
    return { x: p.x - c.x, y: p.y - c.y };
  }
  function sizeCanvas(c, ctx, w, h) {
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = w + 'px'; c.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function layout() {
    rot = innerHeight > innerWidth;
    W = rot ? innerHeight : innerWidth; H = rot ? innerWidth : innerHeight;
    const app = $('app');
    app.classList.toggle('rot', rot);
    app.style.width = W + 'px'; app.style.height = H + 'px';
    app.style.setProperty('--apph', H + 'px');
    app.style.transform = rot ? `translateX(${innerWidth}px) rotate(90deg)` : '';
    dpr = Math.min(devicePixelRatio || 1, 2);
    sizeCanvas($('hud'), hud, W, H);
    sizeCanvas($('mini'), mini, 108, 108);
    world.resize(W, H);
    if ($('setup').style.display === 'block') { sizeSetupMap(); drawSetupMap(); }
    drawPlate();
    if ($('full').style.display === 'block') openMap();
  }

  // ---- 聲音 ----
  const initSound = () => { Sound.init(); try { if (window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch (e) { /* 沒有語音 */ } };
  let voices = [];
  function loadVoices() { if (window.speechSynthesis) voices = speechSynthesis.getVoices().filter(v => /^en[-_](US|GB|AU|IN|IE|ZA)/i.test(v.lang) && !/bells|bad|good|whisper|wobble|zarvox|jester|organ|trinoids|cellos|bubbles|boing|albert|superstar/i.test(v.name)); }
  loadVoices(); if (window.speechSynthesis) speechSynthesis.onvoiceschanged = loadVoices;
  function say(text, pitch = 1, rate = 1.1, voice = 0) {
    if (!window.speechSynthesis || !prefs.voice) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; if (voices.length) u.voice = voices[voice % voices.length];
      u.pitch = pitch; u.rate = rate; speechSynthesis.speak(u);
    } catch (e) { /* 沒有語音時只看字幕 */ }
  }
  function speak(m) {
    let h = 0; for (const c of m.who) h = (h * 31 + c.charCodeAt(0)) % 997;
    if (m.who === 'player') say(ATC.spoken(m.en), 1, 1.08, 3);
    else say(ATC.spoken(m.en), 0.8 + (h % 6) * 0.07, 1.12 + (h % 3) * 0.08, h);
  }
  const squelch = () => Sound.squelch();

  // ---- 偏好與紀錄 ----
  const prefs = store.get('cleared.prefs', { zh: true, voice: true });
  const opt = Object.assign({
    type: 'jet', plane: 'A21N', dep: 'RCTP', arr: 'ROAH', route: '', sidSel: '', starSel: '', depStand: 'A5', arrStand: '33', depRwy: '', arrRwy: '',
    start: 'gate', mode: 'pattern', tstart: 'apron', tstand: '', level: 'easy', events: 1, wx: typeof location !== 'undefined' && /github\.io$/.test(location.hostname) ? 'live' : 'random', tod: 'day', sky: 'clear', season: 'auto'
  }, store.get('cleared.opts2', {}));
  const logbook = store.get('cleared.log', []);
  const career = store.get('cleared.career', { lv: 0 });
  const rank = () => Career.TITLES[career.lv];
  const flightsDone = () => logbook.filter(x => !x.crash).length;
  // 舊存檔沒有時數：用飛行紀錄補（越野只算噴射機的點到點航班）
  if (!career.hrs) {
    career.hrs = Career.emptyHrs();
    for (const x of logbook) if (!x.crash && x.mins) Career.addFlight(career, { mins: x.mins, xc: /→/.test(x.title) && x.title.split('→')[0] !== x.title.split('→')[1] });
  }
  career.types = Career.migrateTypes(career.types);
  store.set('cleared.career', career);

  // ---- 首頁 ----
  function show(id) {
    $('hangar').style.display = 'none'; $('apop').style.display = 'none';
    for (const s of ['home', 'setup', 'air']) $(s).style.display = s === id ? (s === 'home' ? 'block' : 'flex') : 'none';
    $('game').style.display = id === 'game' ? 'block' : 'none';
    $('pause').style.display = $('end').style.display = 'none';
  }
  function home() {
    if (window.speechSynthesis) speechSynthesis.cancel();
    G = null; jobMode = false; show('home');
    Sound.reset();
    const h = $('home'); h.innerHTML = '';
    const st = Career.status(career, Object.keys(lessonLog).length), lv = career.lv + 1;
    const fp = logbook.reduce((s, x) => s + (x.crash ? 0 : x.mins * 10 + (x.score || 0) * 5), 0);
    const icon = (body, box = '0 0 64 64') => { const t = el('template'); t.innerHTML = `<svg viewBox="${box}" fill="currentColor" aria-hidden="true">${body}</svg>`; return t.content.firstChild; };
    // 圖示都是自己畫的
    const ICON = {
      quick: '<path d="M62 32c0-2.4-3.2-3.6-7-3.6H42L31 9h-5l5.500 19.400H21L16 22h-4l3 10-3 10h4l5-6.400h10.500L26 55h5l11-19.400h13c3.800 0 7-1.200 7-3.600z"/><path d="M1 15h16v2.500H1zM1 30.700h8v2.500H1zM1 46.500h16V49H1z" opacity=".55"/>',
      train: '<path d="M32 3l22 8-22 8-22-8zM50 13.500h2V23h-2z"/><path d="M22 17v7a10 10 0 0 0 20 0v-7l-10 3.600z" opacity=".65"/><path d="M11 61V48c0-7 7-11 15-11l6 9 6-9c8 0 15 4 15 11v13h-5V49.500h-2.500V61h-27V49.500H16V61z"/>',
      log: '<path d="M14 6h38v52H14a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4zm2 5v42h31V11z"/><path d="M31.500 17c1.400 0 2 1.700 2 4v5l10 6v3l-10-3v7l3 2.500v2.500l-5-1.500-5 1.500v-2.500l3-2.500v-7l-10 3v-3l10-6v-5c0-2.300.6-4 2-4z"/><path d="M6 15h7v3H6zm0 15h7v3H6zm0 15h7v3H6z"/>',
      flight: '<path d="M12 40a8 8 0 0 1 8 8c0 5-8 13-8 13s-8-8-8-13a8 8 0 0 1 8-8zm0 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM52 4a8 8 0 0 1 8 8c0 5-8 13-8 13s-8-8-8-13a8 8 0 0 1 8-8zm0 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/><path d="M20 55c22 0 2-26 24-32" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="6 5"/>',
      chart: '<path d="M5 12l17-6 20 6 17-6v46l-17 6-20-6-17 6zm5 3.500v34l10-3.500V12zm15-3V46l14 4.200V16.500zm19 4V50l10-3.500V13z"/><path d="M28 24h8v3h-8zm0 9h8v3h-8z"/>',
      airline: '<path d="M6 56V24l14-6v8l14-6v8l14-6v34zm8-26v6h6v-6zm0 12v6h6v-6zm14-12v6h6v-6zm0 12v6h6v-6zm14-12v6h6v-6zm0 12v6h6v-6z"/><path d="M40 3l5 2-6 11h9l6-7 3 1-4 11-18 2z" opacity=".8"/>',
      help: '<path d="M32 3a29 29 0 1 1 0 58 29 29 0 0 1 0-58zm0 5a24 24 0 1 0 0 48 24 24 0 0 0 0-48zm0 9c6 0 10.500 3.800 10.500 9.200 0 6.800-7.800 7.600-7.800 12.800h-5.400c0-7.600 7.600-8.200 7.600-12.600 0-2.600-2-4.400-5-4.400s-5.200 2-5.500 5.200l-5.400-.6C21.700 20.800 26 17 32 17zm-2.800 26h6v6h-6z"/>',
      sound: '<path d="M8 23h11l15-12v42L19 41H8z"/><path d="M41 22c6 6 6 14 0 20M48 15c10 10 10 24 0 34" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
      voice: '<path d="M32 4a10 10 0 0 1 10 10v16a10 10 0 0 1-20 0V14A10 10 0 0 1 32 4z"/><path d="M14 28c0 11 8 18 18 18s18-7 18-18M32 46v12M21 59h22" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
      cc: '<path d="M6 10h52v36H30L18 57V46H6zm5 5v26h12v5l5.500-5H53V15z"/><path d="M17 23h30v4H17zm0 9h21v4H17z"/>',
      badge: '<path d="M32 3a21 21 0 1 1 0 42 21 21 0 0 1 0-42zm0 8l-3.800 9.200-9.900.800 7.500 6.500-2.300 9.700 8.500-5.200 8.500 5.200-2.300-9.700 7.500-6.500-9.900-.8z"/><path d="M19 43l-6 18 10-3 6 7 4-17zm26 0l6 18-10-3-6 7-4-17z"/>'
    };
    const tile = (ic, title, sub, fn) => el('button', { className: 'tile', onclick: fn }, icon(ICON[ic]), el('b', null, title), el('span', null, sub));
    const last = logbook[logbook.length - 1];
    const chartAp = Nav.airports[opt.arr] ? opt.arr : 'RCTP';
    const side = (ic, label, fn, off) => el('button', { className: off ? 'off' : '', onclick: fn }, icon(ICON[ic]), label);
    const toggle = k => { prefs[k] = k === 'sfx' ? prefs.sfx === false : !prefs[k]; store.set('cleared.prefs', prefs); home(); };
    const logo = el('div', { className: 'logo' }, icon('<path d="M2 30L62 4 44 50 30 37z"/><path d="M30 37L62 4 22 33l1 19z" opacity=".55"/>'), el('div', null, el('b', null, 'CLEARED'), el('span', null, '放行・FLIGHT SIM')));
    const stripes = el('div', { className: 'stripes' }, ...Array.from({ length: Math.min(lv, 4) }, () => el('i')));
    const bar = el('i'); bar.style.width = Math.round(st.frac * 100) + '%';
    const rankBox = el('button', { className: 'rank' + (st.ready ? ' ready' : ''), onclick: showCareer }, stripes, el('div', { className: 'rinfo' },
      el('div', { className: 'cs' }, 'Bravo 801'),
      el('div', { className: 'rn' }, el('em', null, `${rank()}・${st.text}`), el('span', null, 'FP ', el('b', null, String(fp)))),
      el('div', { className: 'prog' }, bar)));
    h.append(el('div', { className: 'home' },
      el('div', { className: 'hmain' },
        el('div', { className: 'hhead' }, logo, rankBox),
        el('div', { className: 'tiles' },
          tile('quick', '立即飛行', '選真實航線起飛', pickRoute),
          tile('train', '訓練', `教學課 ${Object.keys(lessonLog).length}/${Lessons.LIST.length}・教練機練習`, showLessons),
          tile('log', 'LOGBOOK', last ? `${last.title}・${last.crash ? '事故' : last.score === null ? last.mins + ' 分鐘' : last.score + ' 分'}` : '還沒有飛行紀錄', showLog),
          // 沒有基本駕照（至少 PPL）航空公司不開放，點了會帶去「生涯」看怎麼考
          (t => { if (career.lv < 1) { t.classList.add('lock'); t.append(el('em', { className: 'lockmark' }, '🔒')); } return t; })(tile('airline', '航空公司', career.lv < 1 ? '需要 PPL 私人駕駛執照・到「生涯」考照' : (c => c ? `${c.name}・${AirlineUI.short(c.cash)}・${c.fleet.length} 架` : '創立公司、買飛機、接任務')(airUI.state()), () => { if (career.lv < 1) return showCareer(); show('air'); airUI.open(); })),
          tile('flight', '航班飛行', '選飛機、塗裝與航線', () => hangar.open()),
          tile('chart', '航圖', `${Object.keys(Nav.airports).length} 座機場`, () => openPlates(chartAp, Nav.airports[chartAp].ends[0].id)),
          saved ? tile('quick', '恢復飛行', `${saved.jet ? saved.o.dep + ' → ' + saved.o.arr : '教練機'}・已飛 ${Math.floor(saved.t / 60)} 分`, resumeFlight) : tile('help', '怎麼玩', '新手操作說明', showHelp)),
        el('p', { className: 'credit' }, '請橫向遊玩並打開聲音。機場資料 © OpenStreetMap contributors；海岸線 Natural Earth；頻率 OurAirports；台灣航點與程序整理自民航局 eAIP（AIRAC 05/26）、美國程序來自 FAA CIFP（不保證正確，不可用於實際飛航）；全球航點航路 FlightGear navdata（GPL，2013 年版）；地形 AWS Terrain Tiles（SRTM 等）；衛星影像 Contains modified Copernicus Sentinel data (2025–2026)；土地覆蓋 © ESA WorldCover project 2021 (CC BY 4.0)；建築與道路 © OpenStreetMap contributors (ODbL)；地圖底圖 Natural Earth；即時天氣 Open-Meteo.com（CC BY 4.0）。僅供遊戲，不可用於真實飛航。')),
      el('div', { className: 'side' },
        side('sound', prefs.sfx !== false ? '音效開' : '音效關', () => toggle('sfx'), prefs.sfx === false),
        side('voice', prefs.voice ? '語音開' : '語音關', () => toggle('voice'), !prefs.voice),
        side('cc', prefs.zh ? '字幕開' : '字幕關', () => toggle('zh'), !prefs.zh),
        side('badge', '生涯', showCareer),
        saved ? side('log', '說明', showHelp) : null)));
  }
  // 立即飛行：挑一條現實中的航線，或自己選出發地和目的地
  const PREFER = ['A21N', 'A359', 'B77W', 'A35K', 'AT76', 'A20N', 'B38M'];
  // 目前的飛機飛不了就換一架飛得了的：國內短程用渦槳，長程用廣體
  function planeFor(dep, arr) {
    const can = id => Flight.TYPES[id] && okPair(id, dep, arr);
    if (opt.type !== 'FT1' && can(opt.plane) && !(nmBetween(dep, arr) < 250 && opt.plane !== 'AT76')) return opt.plane;
    const short = nmBetween(dep, arr) < 250;
    return (short && can('AT76') ? 'AT76' : null) || PREFER.find(can) || Object.keys(Flight.TYPES).find(can);
  }
  let pickFrom = '', pickTo = '';
  function pickRoute() {
    Nav.setFrame(null);
    const all = [];
    for (const [area, list] of ROUTES) for (const [a, b] of list) if (Nav.airports[a] && Nav.airports[b]) all.push([area, a, b], [area, b, a]);
    const seen = new Set(), match = all.filter(([, a, b]) => (!pickFrom || a === pickFrom) && (!pickTo || b === pickTo) && !seen.has(a + b) && seen.add(a + b));
    const name = i => `${Nav.airports[i].zh} ${Nav.airports[i].iata || i}`;
    const choose = (label, value, set) => {
      const ids = [...new Set(all.map(r => r[label === '出發' ? 1 : 2]))].sort();
      const s = el('select', { onchange: () => { set(s.value); pickRoute(); } }, el('option', { value: '' }, label + '：全部'), ...ids.map(i => el('option', { value: i }, `${label}：${i} ${Nav.airports[i].zh}`)));
      s.value = value; return s;
    };
    const go = (a, b) => {
      const plane = planeFor(a, b);
      if (!plane) return toast('沒有飛得了這條航線的機型', 3);
      Object.assign(opt, { type: 'jet', plane, dep: a, arr: b, depRwy: '', arrRwy: '' });
      for (const k in views) delete views[k];
      $('end').style.display = 'none'; setup('jet');
    };
    const rows = [];
    let area = '';
    for (const [g2, a, b] of match) {
      if (g2 !== area) rows.push(el('h3', null, area = g2));
      const plane = planeFor(a, b), nm = Math.round(nmBetween(a, b));
      const row = btn(`${name(a)} → ${name(b)}　${nm} 浬${plane ? '・' + Flight.TYPES[plane].name : ''}`, () => go(a, b), 'routepick');
      row.disabled = !plane; rows.push(row);
    }
    // 清單沒有的組合也可以飛
    if (pickFrom && pickTo && pickFrom !== pickTo && !match.length) rows.push(el('p', null, '清單裡沒有這一對，仍然可以飛：'), btn(`${name(pickFrom)} → ${name(pickTo)}`, () => go(pickFrom, pickTo), 'routepick'));
    modal('end', el('h1', null, '立即飛行'), el('div', { className: 'two' }, choose('出發', pickFrom, v => { pickFrom = v; }), choose('目的地', pickTo, v => { pickTo = v; })),
      el('div', { className: 'routelist' }, ...rows),
      el('div', { className: 'btnrow' }, btn('關閉', () => { $('end').style.display = 'none'; }), btn(opt.type !== 'FT1' ? `照上次起飛 ${opt.dep} → ${opt.arr}` : '松山教練機起飛', () => { $('end').style.display = 'none'; start(); }, 'go')));
  }

  function modal(id, ...kids) { const box = $(id).firstElementChild; box.innerHTML = ''; box.append(...kids); $(id).style.display = 'block'; }
  function showLog() {
    const rows = logbook.slice(-30).reverse().map(x => el('tr', null, el('td', null, x.date), el('td', null, x.title), el('td', null, x.mins + ' 分'), el('td', null, x.crash ? '事故' : x.score === null ? '-' : x.score + ' 分'), el('td', null, x.viol ? x.viol + ' 項違規' : '')));
    modal('end', el('h1', null, '飛行紀錄'), el('p', null, `目前階級：${rank()}`), el('table', null, ...(rows.length ? rows : [el('tr', null, el('td', null, '還沒有紀錄'))])), el('div', { className: 'btnrow' }, btn('關閉', () => { $('end').style.display = 'none'; }, 'go')));
  }
  function showHelp() {
    const li = t => el('p', null, t);
    modal('end', el('h1', null, '怎麼玩'),
      li('1. 右上 COMMS 跟塔台通話。塔台給指令後，畫面下方黃色按鈕點一下就是覆誦。'),
      li('2. 地面滑行：按「自動滑行」沿紫色路線走；想自己開就用左邊油門和下方方向舵。'),
      li('3. 噴射機起飛：放第一段起飛襟翼、油門推滿，聽到 rotate（速度依機型和重量而定，A321 大約 145 節、777 約 170 節）往下拉搖桿。ATR 沒有自動落地。離地後收起落架，按 A/P 交給自動駕駛。'),
      li('4. 降落：塔台給 ILS 許可後，A/P 會攔截下滑道。依提示放襟翼和起落架，可以讓自動駕駛落地，也可以最後自己接手。'),
      li('5. 教練機：搖桿往下拉是抬頭，起飛速度 60 節，落地約 65 節。'),
      li('6. 電腦鍵盤：方向鍵操縱、W/S 油門、A/D 方向舵、B 煞車、F/V 襟翼、G 起落架、T 通話、C 視角。'),
      el('div', { className: 'btnrow' }, btn('知道了', () => { $('end').style.display = 'none'; }, 'go')));
  }

  // ---- 教學課 ----
  const lessonLog = store.get('cleared.lessons', {});
  function showLessons() {
    const rows = Lessons.LIST.map(L => {
      const got = lessonLog[L.id];
      return el('button', { className: 'lcard' + (got !== undefined ? ' ok' : ''), onclick: () => { $('end').style.display = 'none'; start(L); } },
        el('i', null, got !== undefined ? '✓' : String(L.id)), el('div', null, el('b', null, L.title), el('span', null, L.sub)), el('em', null, typeof got === 'number' && got > 0 ? got + ' 分' : ''));
    });
    modal('end', el('h1', null, '飛行訓練'), el('p', { className: 'muted' }, '陳教官會用中文一步一步帶你。'), ...rows,
      el('div', { className: 'btnrow' }, btn('教練機自由練習', () => { $('end').style.display = 'none'; setup('FT1'); }), btn('關閉', () => { $('end').style.display = 'none'; }, 'go')));
  }
  function showCareer() {
    const st = Career.status(career, Object.keys(lessonLog).length), H = career.hrs, hh = k => Career.hText(H[k]);
    const rows = Career.EXAMS.map((ex, i) => {
      const passed = i < career.lv, open = i === career.lv && st.ready;
      const need = Object.entries(ex.need).map(([k, n]) => `${Career.HLAB[k]} ${n}${k === 'lessons' ? ' 堂' : ' 小時'}`).join('、');
      return el('button', { className: 'lcard' + (passed ? ' ok' : ''), disabled: !(passed || open), onclick: () => { $('end').style.display = 'none'; start(ex); } },
        el('i', null, passed ? '✓' : String(i + 1)), el('div', null, el('b', null, `${ex.title} → ${Career.TITLES[i + 1]}`), el('span', null, `${ex.sub}・及格 ${ex.pass.score} 分`), el('span', null, `條件：${need}`)),
        el('em', null, passed ? '通過' : open ? '可應考' : i === career.lv ? `${Math.round(st.frac * 100)}%` : '🔒'));
    });
    const trows = Career.TYPE_EXAMS.map(ex => {
      const has = career.types.includes(ex.typeGroup), open = career.lv >= 2;
      return el('button', { className: 'lcard' + (has ? ' ok' : ''), disabled: has || !open, onclick: () => { $('end').style.display = 'none'; start(ex); } },
        el('i', null, has ? '✓' : '✈'), el('div', null, el('b', null, ex.title), el('span', null, open ? ex.sub + `・及格 ${ex.pass.score} 分` : '要先有 CPL/IR 才能考機型檢定')), el('em', null, has ? '持有' : open ? '可應考' : '🔒'));
    });
    modal('end', el('h1', null, '生涯・執照'), el('p', { className: 'muted' }, `Bravo 801・${rank()}。${st.text}`),
      el('p', { className: 'muted' }, `飛行時數 ${hh('total')} 小時（越野 ${hh('xc')}、夜航 ${hh('night')}、儀器天氣 ${hh('inst')}）。落地才計時，教學課、自由飛行、公司任務都算。`), ...rows,
      el('h3', { style: 'margin:10px 0 4px;font-weight:500' }, '機型檢定（Type Rating）'),
      el('p', { className: 'muted' }, '照現實規則：開哪一型飛機就要有那一型的檢定，每種機型各考各的。'), ...trows,
      el('p', { className: 'muted' }, '航空公司模式：要有 CPL/IR、那一型的機型檢定、有效的體檢才能自己開公司的飛機；持 CPL 時每趟外聘一位機長，取得 ATPL 才能自己當機長。自由飛行與訓練不需要執照。'),
      el('p', { className: 'muted' }, '陳教官帶教學課；王考官主考。每個塔台和區管也都有固定的管制員，聽久了會認得聲音。'),
      el('div', { className: 'btnrow' }, btn('飛行紀錄', showLog), btn('關閉', () => { $('end').style.display = 'none'; }, 'go')));
  }
  function sayZh(text) {
    if (!window.speechSynthesis || !prefs.voice) return;
    try {
      const u = new SpeechSynthesisUtterance(text), v = speechSynthesis.getVoices().find(v => /^zh[-_]TW/i.test(v.lang));
      u.lang = 'zh-TW'; if (v) u.voice = v; u.rate = 1.05; speechSynthesis.speak(u);
    } catch (e) { /* 只看字幕 */ }
  }
  function coachSay(text, warn) {
    $('coachText').textContent = text; $('coach').classList.toggle('warn', !!warn);
    if (G && G.lesson) $('coachStep').textContent = `${Math.min(G.lesson.step + 1, G.lesson.total)}/${G.lesson.total}`;
    sayZh(text);
  }
  function lessonTick(r, dt) {
    const L = G.lesson, ev = L.tick({ s: G.s, r, atc: G.atc }, dt);
    $('coachBar').style.width = L.progress() * 100 + '%';
    if (!ev) return;
    if (ev.warn) { coachSay(ev.warn, true); G.coachBack = 4; return; }
    G.coachBack = 0; coachSay(ev.say);
    if (ev.done) {
      const td = G.landings[G.landings.length - 1], score = L.def.graded && td ? Math.max(1, grade(td) - L.warnings * 3) : 0;
      lessonLog[L.def.id] = Math.max(score, lessonLog[L.def.id] || 0); store.set('cleared.lessons', lessonLog);
      setTimeout(() => { if (G && G.lesson === L) finish(); }, 5000);
    }
  }

  // ---- 起飛前設定 ----
  let tab = 'route'; const views = {};
  const stands = icao => Nav.stands(icao);
  const apLabel = i => `${i} ${Nav.airports[i].zh}`;
  const validStand = (icao, ref) => stands(icao).some(s => s.ref === ref) ? ref : stands(icao)[Math.min(4, stands(icao).length - 1)].ref;
  const nmBetween = (a, b) => Nav.gcNm(a, b);
  const metro = a => Nav.airports[a].group === 'tpe';
  // 這架飛機能不能飛這一段（跑道、航程、桃園松山之間沒有航班）
  const okPair = (plane, dep, arr) => dep !== arr && !(metro(dep) && metro(arr)) && Aircraft.canUse(plane, dep) && Aircraft.canUse(plane, arr) && Aircraft.inRange(plane, nmBetween(dep, arr), Flight.TYPES[plane]);
  function fixOpts() {
    if (opt.type !== 'FT1') opt.type = 'jet';
    if (!Flight.TYPES[opt.plane]) opt.plane = 'A21N';
    if (opt.type === 'FT1') { opt.tstand = opt.tstand && stands('RCSS').some(s => s.ref === opt.tstand) ? opt.tstand : Nav.trainerStand(); return; }
    if (!Nav.airports[opt.dep]) opt.dep = 'RCTP';
    if (!Aircraft.canUse(opt.plane, opt.dep)) opt.dep = 'RCTP';
    if (!Nav.airports[opt.arr] || !okPair(opt.plane, opt.dep, opt.arr)) opt.arr = ['ROAH', 'RCKH', ...Object.keys(Nav.airports)].find(a => okPair(opt.plane, opt.dep, a));
    if (!opt.arr) { opt.dep = 'RCSS'; opt.arr = 'RCKH'; }
    // 換了起訖點就回到推薦航路（清單第一條）
    { const rts = Nav.routes(opt.dep, opt.arr), pair = opt.dep + '-' + opt.arr;
      if (opt.routePair !== pair || (!String(opt.route).startsWith('custom:') && !rts.some(r => r.id === opt.route))) opt.route = rts[0].id;
      if (opt.routePair !== pair) { opt.sidSel = ''; opt.starSel = ''; }
      opt.routePair = pair; }
    // 選的離場、到場程序要是這個機場有的，否則回到自動
    if (!Nav.procOptions(opt.dep, 'SID').some(p => p[0] === opt.sidSel)) opt.sidSel = '';
    if (!Nav.procOptions(opt.arr, 'STAR').some(p => p[0] === opt.starSel)) opt.starSel = '';
    opt.depStand = validStand(opt.dep, opt.depStand); opt.arrStand = validStand(opt.arr, opt.arrStand);
    for (const k of ['dep', 'arr']) if (!Nav.airports[opt[k]].ends.some(r => r.id === opt[k + 'Rwy'])) opt[k + 'Rwy'] = '';
  }
  const planFor = () => {
    const rw = k => opt[k + 'Rwy'] || Nav.airports[opt[k]].ends[0].id;
    return Nav.flightPlan(opt.dep, rw('dep'), opt.arr, rw('arr'), routeKeyOf(opt), 35000);
  };
  // 航路代號 + 玩家另外挑的離場、到場程序
  const routeKeyOf = o => o.route + (o.sidSel ? '|sid=' + o.sidSel : '') + (o.starSel ? '|star=' + o.starSel : '');
  const hangar = Hangar.create({
    el, btn, store, opt: () => opt,
    set: (k, v) => { opt[k] = v; store.set('cleared.opts2', opt); },
    back: () => { if ($('setup').style.display === 'flex') buildSetup(); else home(); },
    done: id => { if (id === 'FT1') setup('FT1'); else { opt.plane = id; for (const k in views) delete views[k]; setup('jet'); } }
  });
  // ---- 航空公司：任務航班 ----
  let jobMode = false;                      // 目前的設定畫面是不是在準備公司任務（起訖與機型鎖定）
  // 執照：自己開公司的飛機要 CPL/IR＋那一型的機型檢定＋有效體檢（電腦機長不受影響）
  const licence = type => { const S = airUI.state(); return Career.airlineAccess(career, type, S ? Airline.medOk(S) : true); };
  const licInfo = () => {
    const S = airUI.state(), H = career.hrs, medOk = S ? Airline.medOk(S) : true;
    return {
      title: Career.TITLES[career.lv], types: career.types.map(t => Career.GROUPS[t][0]), hours: Career.hText(H.total),
      medOk, medDay: S ? Math.floor(S.medUntil) + 1 : 0, medDays: S ? Math.max(0, Math.floor(S.medUntil - S.day)) : 0, today: S ? Math.floor(S.day) + 1 : 0, medFee: Airline.MED_FEE,
      renew: () => { const r = Airline.renewMedical(S); airUI.save(); return r; }, openCareer: () => { home(); showCareer(); }
    };
  };
  const airUI = AirlineUI.create({ el, btn, store, Flight, Hangar, home, flyJob: () => flyJob(), licence, licInfo });
  function flyJob() {
    const S = airUI.state(), j = S && S.job; if (!j) return;
    const c = Airline.craftOf(S, j.craft); if (!c) return;
    const L = licence(c.type); if (!L.ok) { airUI.say(L.why); return; }
    jobMode = true; Object.assign(opt, { type: 'jet', plane: c.type, dep: j.dep, arr: j.arr, livery: S.color, route: '', sidSel: '', starSel: '', routePair: '' });
    setup('jet');
  }
  // 地圖上點機場：設成出發或目的地
  function airportCard(ap) {
    const box = $('apop'), usable = Aircraft.canUse(opt.plane, ap.icao);
    const pick = k => { opt[k] = ap.icao; if (opt.dep === opt.arr) opt[k === 'dep' ? 'arr' : 'dep'] = ap.icao === 'RCTP' ? 'ROAH' : 'RCTP'; for (const v in views) delete views[v]; box.style.display = 'none'; buildSetup(); };
    const a = btn('出發', () => pick('dep'), 'dep'), b = btn('目的地', () => pick('arr'), 'arr');
    a.disabled = b.disabled = !usable;
    box.replaceChildren(el('div', { className: 'ahead' }, el('b', null, `${ap.icao} ${ap.iata || ''}`), btn('✕', () => { box.style.display = 'none'; })),
      el('div', null, ap.zh), el('small', null, `跑道 ${ap.ends.map(r => r.id).join(' ')}・停機位 ${stands(ap.icao).length} 個`),
      el('small', { className: 'no', hidden: usable }, `${Flight.TYPES[opt.plane].name} 不能用這座機場`),
      el('div', { className: 'abtns' }, a, b, btn('航圖', () => openPlates(ap.icao, ap.ends[0].id))));
    box.style.display = 'block';
  }
  $('apsearch').onchange = () => {
    const q = $('apsearch').value.trim().toUpperCase(); if (!q) return;
    const ap = Object.values(Nav.airports).find(a => [a.icao, a.iata, a.zh, a.city].some(v => v && String(v).toUpperCase().includes(q)));
    if (!ap) return toast('找不到這座機場', 2);
    const v = setupView(); v.cx = ap.center.e; v.cn = ap.center.n; v.ppm = Math.max(v.ppm, 0.0004); drawSetupMap(); airportCard(ap); $('apsearch').blur();
  };
  $('sWide').onclick = () => { $('setup').classList.toggle('wide'); for (const k in views) delete views[k]; sizeSetupMap(); drawSetupMap(); };
  function setup(type) { Nav.setFrame(null); editing = false; opt.type = type; tab = type === 'FT1' ? 'depStand' : 'route'; for (const k in views) delete views[k]; show('setup'); buildSetup(); }
  function buildSetup() {
    fixOpts(); store.set('cleared.opts2', opt);
    const jet = opt.type !== 'FT1';
    $('sTitle').textContent = jet ? Flight.TYPES[opt.plane].name + (jobMode ? ' 任務航班' : ' 航班') : '藍鵲 FT-1 教練機';
    const form = $('form'); form.innerHTML = '';
    const field = (label, node) => form.append(el('div', { className: 'f' }, el('label', null, label), node));
    const set = (k, v) => { opt[k] = v; if (k === 'dep' || k === 'arr') for (const key in views) delete views[key]; if (k === 'route' || k.endsWith('Rwy')) delete views.route; buildSetup(); };
    const seg = (key, list) => el('div', { className: 'seg' }, ...list.map(([v, t]) => btn(t, () => set(key, v), opt[key] === v ? 'on' : '')));
    const select = (key, list) => { const s = el('select', { onchange: () => set(key, s.value) }, ...list.map(([v, t]) => el('option', { value: v }, t))); s.value = opt[key]; return s; };
    if (jet) {
      const T = Flight.TYPES[opt.plane];
      const JB = jobMode && airUI.state() && airUI.state().job;
      if (JB) {
        const c = Airline.craftOf(airUI.state(), JB.craft);
        form.append(el('div', { className: 'spec' }, el('div', { className: 'wide' }, el('span', null, JB.ferry ? '調機（沒有載客）' : '公司任務'), el('b', null, `${airUI.state().name}・${c ? c.reg : ''}`)),
          el('div', null, el('span', null, '旅客'), el('b', null, `${JB.pax} 人`)), el('div', null, el('span', null, '貨物'), el('b', null, `${(JB.cargo / 1000).toFixed(1)} 噸`)),
          el('div', null, el('span', null, '預估淨利'), el('b', null, AirlineUI.short(JB.pay.net))), el('div', null, el('span', null, '機體狀況'), el('b', null, `${Math.round(c ? c.cond : 100)}%`))));
        field('機型', el('div', { className: 'two' }, el('div', { className: 'muted' }, T.name + '（公司的飛機，起訖點已定）')));
        if (!JB.ferry && opt.start === 'gate') field('裝載', el('div', { className: 'muted' }, '從登機門開始：旅客、貨物、油量要自己在地勤「裝載」頁調整，載少了運費按比例扣。'));
      } else
      field('機型與塗裝', el('div', { className: 'two' }, btn(T.name + '　▸ 更換', () => hangar.open())));
      const E = T.engine, power = E.kind === 'fan' ? `${Math.round(E.thrust / 1000)} kN（${Math.round(E.thrust / 4.4482 / 100) / 10}k 磅）` : `${Math.round(E.power / 745.7 / 5) * 5} 匹馬力`;
      const sp = [['引擎', `${T.quad ? 4 : 2} × ${E.name}`], [E.kind === 'fan' ? '單具推力' : '單具功率', power], ['最大起飛重量', `${(T.mtow / 1000).toFixed(T.mtow < 30000 ? 1 : 0)} 噸`], ['巡航', T.prop ? '約 275 節' : 'M ' + T.mach.toFixed(2)], ['翼展／長度', `${T.span} ／ ${T.length} m`]];
      if (T.prop) sp.push(['航程限制', `${Aircraft.RANGE[T.id]} 海里內`]);
      form.append(el('div', { className: 'spec' }, ...sp.map(([k, v]) => el('div', { className: k === '引擎' || k === '翼展／長度' ? 'wide' : '' }, el('span', null, k), el('b', null, v)))));
      const list = dep => Object.values(Nav.airports).filter(a => Aircraft.canUse(opt.plane, a.icao) && (!dep || okPair(opt.plane, dep, a.icao))).map(a => [a.icao, `${a.icao} ${a.zh}`]);
      field('出發 → 目的地', jobMode ? el('div', { className: 'two' }, el('div', { className: 'muted' }, apLabel(opt.dep)), el('div', { className: 'muted' }, apLabel(opt.arr))) : el('div', { className: 'two' }, select('dep', list()), select('arr', list(opt.dep))));
      const rts = Nav.routes(opt.dep, opt.arr);
      const cur = Nav.route(opt.dep, opt.arr, opt.route), custom = cur.id.startsWith('custom:');
      field('航路（地圖上可看航路與航點）', el('div', { className: 'routebox' },
        seg('route', [...rts.map((r, i) => [r.id, (i ? '' : '★推薦 ') + r.zh]), ...(custom ? [[cur.id, '自訂']] : [])]),
        el('small', null, cur.via.length ? cur.via.join(' → ') : '起降程序之間直飛'),
        btn(editing ? '✓ 改好了' : '✎ 自己改航點', () => { editing = !editing; tab = 'route'; delete views.route; buildSetup(); })));
      // 離場與到場程序：預設依航路自動選，也可以自己挑（依選的跑道列出）
      { const proc = (icao, kind, rwy, key) => { const list = Nav.procOptions(icao, kind, rwy || undefined); const s = el('select', { onchange: () => set(key, s.value) }, ...[['', '自動（依航路）'], ...list].map(([v, t]) => el('option', { value: v }, t))); s.value = list.some(p => p[0] === opt[key]) ? opt[key] : ''; return s; };
        field('離場程序 SID　／　到場程序 STAR', el('div', { className: 'routebox' }, el('div', { className: 'two' }, proc(opt.dep, 'SID', opt.depRwy, 'sidSel'), proc(opt.arr, 'STAR', opt.arrRwy, 'starSel')),
          el('small', null, (() => { if (!opt.sidSel && !opt.starSel) return ''; const len = p => p.reduce((t, q, i) => i ? t + Nav.dist(p[i - 1], q) : 0, 0) / Nav.NM; const keep = [opt.sidSel, opt.starSel]; const mine = len(planFor()); opt.sidSel = opt.starSel = ''; const auto = len(planFor()); [opt.sidSel, opt.starSel] = keep; const d = Math.round(mine - auto); return d > 15 ? `你挑的程序比自動多飛約 ${d} 浬。` : d < -15 ? `你挑的程序比自動少飛約 ${-d} 浬。` : ''; })() + `${Nav.procOptions(opt.dep, 'SID').length} 個離場、${Nav.procOptions(opt.arr, 'STAR').length} 個到場程序可選${Nav.airports[opt.dep].sim || Nav.airports[opt.arr].sim ? '（模擬程序的機場不是官方資料）' : ''}`))); }
      for (const [k, name] of [['dep', '出發'], ['arr', '到達']]) field(`${name}停機位與跑道`, el('div', { className: 'two' },
        select(k + 'Stand', stands(opt[k]).map(s => [s.ref, '停機位 ' + s.ref])),
        select(k + 'Rwy', [['', '跑道：依風向'], ...Nav.airports[opt[k]].ends.map(r => [r.id, '跑道 ' + r.id])])));
      field('從哪裡開始', seg('start', [['gate', '登機門'], ['runway', '跑道頭'], ['cruise', '巡航中'], ['approach', '進場']]));
    } else {
      field('情境', seg('mode', [['pattern', '起落航線'], ['departure', 'VFR 離場返場'], ['vectors', '雷達導引']]));
      field('停機位（地圖上也可以點）', select('tstand', stands('RCSS').map(s => [s.ref, '停機位 ' + s.ref])));
      field('從哪裡開始', seg('tstart', [['apron', '停機位'], ['runway', '跑道頭'], ['final', '五邊練降落']]));
    }
    field('擬真程度', seg('level', [['easy', '新手（提示、自動跟隨指令）'], ['real', '擬真（冷艙、自己設定）']]));
    field('突發狀況', seg('events', [[0, '少'], [1, '中'], [2, '多']]));
    field('時間', seg('tod', [['dawn', '清晨'], ['day', '白天'], ['dusk', '黃昏'], ['night', '夜晚'], ['now', '現在']]));
    field('季節', seg('season', [['auto', '依今天'], ['spring', '春'], ['summer', '夏'], ['autumn', '秋'], ['winter', '冬']]));
    field('天空', seg('sky', [['clear', '晴'], ['cloud', '多雲'], ['rain', '下雨'], ['fog', '濃霧'], ['random', '隨機']]));
    field('風', seg('wx', [['calm', '穩定'], ['random', '隨機'], ['windy', '強風'], ['live', '即時天氣']]));
    const tabs = $('tabs'); tabs.innerHTML = '';
    const list = jet ? [['route', '航路圖'], ['world', '世界地圖'], ['depStand', `${opt.dep} 停機位`], ['arrStand', `${opt.arr} 停機位`]] : [['depStand', '松山機場圖']];
    for (const [id, t] of list) tabs.append(btn(t, () => { tab = id; buildSetup(); }, tab === id ? 'on' : ''));
    tabs.append(btn('航圖', () => openPlates(jet ? opt.arr : 'RCSS', jet ? opt.arrRwy || Nav.airports[opt.arr].ends[0].id : '10')));
    if (jet) {
      const p = planFor(), nm = Nav.planLength(p) / Nav.NM;
      // 高空風：順風比較快、逆風比較慢
      const tail = Flight.TYPES[opt.plane].prop ? 0 : Atmos.tail(Nav.ll(Nav.airports[opt.dep].center), Nav.ll(Nav.airports[opt.arr].center), { month: monthOf(), mul: 1, shift: 0, wave: 20 });
      const mins = Math.round(nm / (Flight.TYPES[opt.plane].prop ? 4.4 : (372 + tail * 0.8) / 60) + 8), eft = `EFT ${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')} 小時 - 距離 ${Math.round(nm)} (nm)${Math.abs(tail) > 15 ? `・高空${tail > 0 ? '順' : '逆'}風 ${Math.round(Math.abs(tail))} 節` : ''}`;
      $('sumtext').textContent = eft;
      const card = (k, cls) => el('div', { className: cls }, el('b', null, opt[k]), el('span', null, Nav.airports[opt[k]].iata), el('span', null, Nav.airports[opt[k]].zh), el('small', null, `停機位 ${opt[k + 'Stand']}`));
      const F = Flight.TYPES[opt.plane], rw = Nav.runway(opt.dep, opt.depRwy || Nav.airports[opt.dep].ends[0].id);
      const need = Takeoff.best(opt.plane, { mass: F.zfw + Flight.planFuel(F, nm) }).required, long = Math.max(...Nav.airports[opt.dep].ends.map(e => e.len));
      $('fcard').replaceChildren(el('div', { className: 'fname' }, F.name), el('div', { className: 'fpair' }, card('dep', 'dep'), el('i'), card('arr', 'arr')),
        el('small', { className: need > long ? 'no' : '' }, `起飛約需 ${need} m・本場最長跑道 ${Math.round(long)} m${need > long ? '（要減載）' : ''}`));
    } else $('sumtext').textContent = `松山 停機位 ${opt.tstand} · VFR`;
    $('fcard').style.display = jet && (tab === 'route' || tab === 'world') ? '' : 'none';
    $('apsearch').style.display = jet && (tab === 'route' || tab === 'world') ? '' : 'none';
    if (tab !== 'route' && tab !== 'world') $('apop').style.display = 'none';
    routeEditor(jet && editing && tab === 'route');
    if (editing && tab === 'route') { $('fcard').style.display = 'none'; $('apsearch').style.display = 'none'; $('apop').style.display = 'none'; }
    sizeSetupMap(); drawSetupMap();
  }

  // ---- 自己改航路：清單可刪可排序，地圖上點航點加入或拿掉 ----
  let editing = false;
  const curRoute = () => Nav.route(opt.dep, opt.arr, opt.route);
  function setVia(via) {
    const cur = curRoute(), base = cur.id.startsWith('custom:') ? cur.id.split(':')[1] : cur.id;
    opt.route = `custom:${base}:${via.join(',')}`; buildSetup();
  }
  // 插在多繞路最少的位置
  function addFix(name) {
    const via = [...curRoute().via];
    if (via.includes(name)) return setVia(via.filter(n => n !== name));
    const from = Nav.airports[opt.dep].center, ends = [from, ...via.map(n => Nav.fix(n, from)), Nav.airports[opt.arr].center], f = Nav.fix(name, from);
    let best = 0, cost = Infinity;
    for (let i = 1; i < ends.length; i++) { const c = Nav.dist(ends[i - 1], f) + Nav.dist(f, ends[i]) - Nav.dist(ends[i - 1], ends[i]); if (c < cost) { cost = c; best = i - 1; } }
    via.splice(best, 0, name); setVia(via);
  }
  function routeEditor(on) {
    const box = $('redit');
    box.style.display = on ? 'flex' : 'none';
    if (!on) return;
    const via = curRoute().via, move = (i, d) => { const v = [...via]; [v[i], v[i + d]] = [v[i + d], v[i]]; setVia(v); };
    const input = el('input', { type: 'search', placeholder: '輸入航點名稱加入', autocomplete: 'off', onchange: () => { const n = input.value.trim().toUpperCase(); if (n && Nav.fix(n, Nav.airports[opt.dep].center)) addFix(n); else if (n) { input.value = ''; input.placeholder = '沒有航點 ' + n; } } });
    input.setAttribute('list', 'fixnames');
    box.replaceChildren(el('b', null, '航點（點地圖上的航點也可以）'), input,
      el('datalist', { id: 'fixnames' }, ...Object.keys(Nav.FIXES).sort().map(n => el('option', { value: n }))),
      el('div', { className: 'rlist' }, ...via.map((n, i) => el('div', null, el('span', null, `${i + 1}. ${n}`),
        btn('↑', () => i && move(i, -1)), btn('↓', () => i < via.length - 1 && move(i, 1)), btn('✕', () => setVia(via.filter(x => x !== n)))))),
      el('div', { className: 'rfoot' }, btn('恢復推薦', () => { opt.route = Nav.routes(opt.dep, opt.arr)[0].id; delete views.route; buildSetup(); }), btn('清成直飛', () => setVia([]))));
  }
  function sizeSetupMap() { const w = $('mapwrap'); sizeCanvas($('smap'), smap, w.clientWidth, w.clientHeight); }
  const tabAirport = () => opt.type === 'FT1' ? 'RCSS' : tab === 'arrStand' ? opt.arr : opt.dep;
  function setupView() {
    if (views[tab]) return views[tab];
    const w = $('mapwrap').clientWidth, h = $('mapwrap').clientHeight;
    if (tab === 'route') {
      // 改航點時清單占掉左邊，地圖往右讓
      const side = editing ? 210 : 0, v = Chart.fit(planFor(), w - side, h, 34);
      v.cx -= side / 2 / v.ppm;
      return (views[tab] = v);
    }
    if (tab === 'world') return (views[tab] = Chart.fit([Nav.xy(70, -20), Nav.xy(-55, 320)], w, h, 4));
    const d = Nav.airports[tabAirport()].data;
    const pts = [...d.taxiways.flatMap(t => t.pts), ...d.runways.flatMap(r => r.pts)].map(p => ({ e: p[0], n: p[1] }));
    return (views[tab] = Chart.fit(pts, w, h, 34));
  }
  let setupProj = null;
  function drawSetupMap() {
    const w = $('mapwrap').clientWidth, h = $('mapwrap').clientHeight;
    if (!w || !h) return;
    const v = setupView(), ref = opt.type === 'FT1' ? opt.tstand : tab === 'arrStand' ? opt.arrStand : opt.depStand;
    const key = tab === 'arrStand' ? 'arr' : 'dep';
    setupProj = Chart.draw(smap, w, h, {
      ...v, light: true, dep: opt.type === 'FT1' ? null : opt.dep, arr: opt.type === 'FT1' ? null : opt.arr, plan: tab === 'route' || tab === 'world' ? planFor() : null, label: opt.arr,
      selStand: tab === 'route' || tab === 'world' ? null : { ap: tabAirport(), ref },
      selRwy: opt.type !== 'FT1' && opt[key + 'Rwy'] ? tabAirport() + opt[key + 'Rwy'] : null
    });
  }
  const pointers = new Map(); let moved = 0;
  function mapGestures(canvas, get, redraw, tap) {
    canvas.addEventListener('pointerdown', e => { pointers.set(e.pointerId, toApp(e.clientX, e.clientY)); moved = 0; try { canvas.setPointerCapture(e.pointerId); } catch (x) { } });
    canvas.addEventListener('pointermove', e => {
      const prev = pointers.get(e.pointerId); if (!prev) return;
      const p = toApp(e.clientX, e.clientY), v = get();
      if (pointers.size === 2) {
        const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)[1];
        const a = Math.hypot(prev.x - other.x, prev.y - other.y), b = Math.hypot(p.x - other.x, p.y - other.y);
        if (a > 10) v.ppm = clamp(v.ppm * b / a, 0.000008, 3);
      } else { v.cx -= (p.x - prev.x) / v.ppm; v.cn += (p.y - prev.y) / v.ppm; }
      moved += Math.hypot(p.x - prev.x, p.y - prev.y);
      pointers.set(e.pointerId, p); redraw();
    });
    const end = e => { if (pointers.has(e.pointerId) && moved < 8 && tap) { const r = rel(e, canvas); tap(r.x + canvas.clientWidth / 2, r.y + canvas.clientHeight / 2); } pointers.delete(e.pointerId); };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', e => pointers.delete(e.pointerId));
    canvas.addEventListener('wheel', e => { e.preventDefault(); const v = get(); v.ppm = clamp(v.ppm * (e.deltaY < 0 ? 1.2 : 0.83), 0.000008, 3); redraw(); }, { passive: false });
  }
  mapGestures($('smap'), setupView, drawSetupMap, (x, y) => {
    if ((tab === 'route' || tab === 'world') && setupProj) {
      if (editing && tab === 'route') {
        let hit = null;
        for (const [name, p] of Object.entries(Nav.FIXES)) { const q = setupProj.P(p), d = Math.hypot(q[0] - x, q[1] - y); if (d < 20 && (!hit || d < hit.d)) hit = { d, name }; }
        if (hit) { addFix(hit.name); }
        return;
      }
      let near = null;
      for (const ap of Object.values(Nav.airports)) { const q = setupProj.P(ap.center), d = Math.hypot(q[0] - x, q[1] - y); if (d < 26 && (!near || d < near.d)) near = { d, ap }; }
      if (near) airportCard(near.ap); else $('apop').style.display = 'none';
      return;
    }
    if (!setupProj) return;
    const icao = tabAirport(), key = opt.type === 'FT1' ? 'tstand' : tab === 'arrStand' ? 'arrStand' : 'depStand';
    let best = null;
    for (const s of stands(icao)) { const q = setupProj.P(s), d = Math.hypot(q[0] - x, q[1] - y); if (d < 24 && (!best || d < best.d)) best = { d, ref: s.ref }; }
    if (best) { opt[key] = best.ref; buildSetup(); return; }
    if (opt.type !== 'FT1') for (const r of Nav.airports[icao].ends) { const q = setupProj.P(Nav.off(r.thr, r.hdg + 180, 15.6 / views[tab].ppm)); if (Math.hypot(q[0] - x, q[1] - y) < 22) { opt[(tab === 'arrStand' ? 'arr' : 'dep') + 'Rwy'] = r.id; delete views.route; buildSetup(); return; } }
  });
  $('sIn').onclick = () => { setupView().ppm *= 1.5; drawSetupMap(); };
  $('sOut').onclick = () => { setupView().ppm /= 1.5; drawSetupMap(); };
  $('sFit').onclick = () => { delete views[tab]; drawSetupMap(); };
  $('sBack').onclick = home;
  $('bGo').onclick = () => start();

  // ---- 開始飛行 ----
  const monthOf = () => ({ spring: 4, summer: 7, autumn: 10, winter: 1 })[opt.season] || new Date().getMonth() + 1;
  const seasonOf = () => ({ 1: 'winter', 2: 'winter', 3: 'spring', 4: 'spring', 5: 'spring', 6: 'summer', 7: 'summer', 8: 'summer', 9: 'autumn', 10: 'autumn', 11: 'autumn', 12: 'winter' })[monthOf()];
  // 即時天氣抓到的資料（起飛前先抓好）
  let liveWx = null;
  function weather(kind, prefer) {
    if (kind === 'live' && liveWx) {
      const { dep, arr, upper } = liveWx, mid = upper[upper.length >> 1] || dep.wind;
      return { wind: { ...dep.wind }, qnh: dep.qnh, arr: { ...arr.wind }, arrQnh: arr.qnh, upper: { from: mid.from, kt: mid.kt, live: upper }, live: liveWx };
    }
    const base = prefer !== undefined ? prefer : Math.random() < 0.65 ? 70 : 250;
    const wind = { from: (Math.round((base + Math.random() * 40 - 20) / 5) * 5 + 360) % 360, kt: 4 + Math.random() * 7 };
    if (kind === 'calm') wind.kt = 3;
    if (kind === 'windy') { wind.from = Math.round((base + (Math.random() < 0.5 ? -40 : 40) + 360) % 360); wind.kt = 14 + Math.random() * 6; }
    const qnh = 1008 + Math.floor(Math.random() * 14);
    return { wind, qnh, ...Atmos.make(kind, wind, qnh, monthOf()) };
  }
  // 氣溫：依緯度大概分熱帶、溫帶，再依時間和天氣加減
  function temperature(ap, env) {
    const base = ap && Math.abs(ap.ref.lat) > 30 ? 16 : 27;
    return Math.round(base + ({ dawn: -4, day: 2, dusk: 0, night: -4 }[env.tod] || 0) - (env.sky === 'rain' ? 3 : 0) + (Math.random() * 6 - 3));
  }

  // 依時間與天空選項決定這趟的環境
  function environment(o) {
    const hr = new Date().getHours();
    const tod = o.tod !== 'now' ? o.tod : hr >= 5 && hr < 7 ? 'dawn' : hr >= 7 && hr < 17 ? 'day' : hr >= 17 && hr < 19 ? 'dusk' : 'night';
    const r = Math.random(), sky = o.sky !== 'random' ? o.sky : r < 0.55 ? 'clear' : r < 0.8 ? 'cloud' : r < 0.93 ? 'rain' : 'fog';
    return { tod, sky };
  }
  const SKY_ZH = { clear: '晴，能見度 10 公里以上', cloud: '多雲，雲底 2,500 呎', rain: '下雨，能見度 7 公里，雲底 1,600 呎，跑道濕滑', fog: '濃霧，能見度 1,600 公尺' };

  // 機身中心要停在停機位點後面多遠（不能退過滑行道）
  const stopShort = (st, plane) => Math.min(Airfield.geom(plane).noseAhead, Math.max(0, Nav.dist(st, st.join) - 12));
  let games = 0, saved = null;
  function start(mission, over) {
    const lesson = mission && mission.steps ? mission : null, exam = mission && mission.pass ? mission : null;
    fixOpts(); store.set('cleared.opts2', opt);
    initSound();
    const o = { ...opt, ...(mission ? mission.opt : {}), ...over };
    if (jobMode && !mission && airUI.state() && airUI.state().job) o.job = { ...airUI.state().job };
    else delete o.job;
    // 先把這趟用到的機場地形載進來（每座機場一個檔）
    if (!o.terrOK && typeof Relief !== 'undefined' && Relief.ensure) {
      toast('載入地形中…', 3);
      Relief.ensure(o.type === 'FT1' ? ['RCSS'] : [o.dep, o.arr]).then(() => start(mission, { ...over, terrOK: true }));
      return;
    }
    if (o.wx === 'live') {
      const a = o.type === 'FT1' ? 'RCSS' : o.dep, b = o.type === 'FT1' ? 'RCSS' : o.arr;
      if (!o.wxTried) {
        toast('抓取即時天氣中…', 3);
        Weather.load(a + b, Nav.airports[a].ref, Nav.airports[b].ref).then(data => {
          liveWx = data;
          if (!data) toast('連不上即時天氣，這趟改用模擬天氣', 6);
          start(mission, { ...over, wxTried: true });
        });
        return;
      }
      if (liveWx) o.sky = liveWx.dep.sky; else o.wx = 'random';
    }
    saved = null;
    if (mission) {
      if (o.type === 'FT1') o.tstand = Nav.trainerStand();
      else { o.route = Nav.routes(o.dep, o.arr)[0].id; o.sidSel = o.starSel = ''; o.depStand = validStand(o.dep, o.depStand); o.arrStand = validStand(o.arr, o.arrStand); }
    }
    const jet = o.type !== 'FT1', real = o.level === 'real';
    // 座標中心移到這趟航班附近；很遠的航班分成離場段和到場段
    const frame = jet ? Nav.frameFor(o.dep, o.arr) : null;
    let long = null;
    if (frame && frame.long) {
      if (o.start === 'cruise') o.start = 'enroute';
      const early = o.start === 'gate' || o.start === 'runway';
      Nav.setFrame(early ? frame.depFrame : frame.arrFrame);
      long = { seg: early ? 1 : 2 };
    } else { if (o.start === 'enroute') o.start = 'cruise'; Nav.setFrame(frame); }
    const prefer = jet && o.depRwy ? Nav.runway(o.dep, o.depRwy).hdg : undefined;
    const wx = weather(o.wx, jet ? prefer : Math.random() < 0.65 ? 92 : 272);
    const common = {
      level: o.level, events: o.events, wind: wx.wind, qnh: wx.qnh, arrWind: wx.arr, arrQnh: wx.arrQnh,
      onTx: m => { if (!G || !G.s.engine.avionics) return; squelch(); speak(m); drawRadio(); if (!m.ai && G.accel > 1) setAccel(1); },
      onViolation: zh => toast('⚠ ' + zh, 4),
      onDone: () => finish()
    };
    let atc, s;
    G = null;
    if (jet) {
      const T = Flight.TYPES[o.plane];
      atc = ATCIFR.create({
        ...common, ceil: T.prop ? 17000 : T.ceil, maxSpd: T.prop ? 200 : undefined, heavy: Aircraft.HEAVY.includes(o.plane), superJet: o.plane === 'A388', dep: o.dep, arr: o.arr, depStand: o.depStand, arrStand: o.arrStand, routeKey: routeKeyOf(o), depRwy: o.depRwy, arrRwy: o.arrRwy,
        enginesRunning: () => !real || (G.s.engine.eng1 && G.s.engine.eng2),
        dispatchHold: () => (G && G.atc && G.s.onGround && G.atc.stage === 'cleared' ? Panels.dispatchHold(G) : null),
        stopShort: st => stopShort(st, o.plane),
        onPush: face => { G.pushFace = face; Flight.pushback(G.s, atc.depStand, face); G.s.engine.beacon = true; if (!real) G.startAt = G.t + 6; toast(real ? '後推中：到「系統」啟動 APU、ENG 2、ENG 1' : '後推中，引擎自動啟動', 5); },
        onPushed: () => { toast('後推完成。停機煞車已設定', 4); drawRadio(); },
        onAssign: a => onAssign(a)
      });
      const st = atc.depStand;
      // 鼻輪壓在停止線上
      const park = Nav.off(st, st.hdg + 180, stopShort(st, o.plane));
      s = Flight.create({ type: o.plane, e: park.e, n: park.n, hdg: st.hdg });
      s.brake = true; s.nav = atc.nav; s.ap.alt = 5000; s.ap.lat = 'NAV';
      s.fuel = Flight.planFuel(s.type, Nav.planLength(atc.nav.plan) / Nav.NM);
      const running = on => { Object.assign(s.engine, { eng1: on, eng2: on, running: on, apu: false }); s.rpm = on ? s.type.engine.idle : 0; };
      running(false); s.engine.beacon = false;
      if (real && o.start === 'gate') Object.assign(s.engine, { master: false, avionics: false });
      if (o.start === 'runway') {
        const r = Nav.runway(o.dep, atc.depRwy), p = Nav.off(r.thr, r.hdg, 80);
        Object.assign(s, Flight.basis(r.hdg), { e: p.e, n: p.n, flaps: 1 }); running(true); s.engine.beacon = true;
      } else if (o.start === 'cruise') {
        const plan = atc.nav.plan, i = Math.max(2, Math.floor((plan.length - 2) / 2));
        const a = plan[i - 1], b = plan[i], p = { e: a.e + (b.e - a.e) * 0.2, n: a.n + (b.n - a.n) * 0.2 };
        const alt = atc.cruise;
        s = Flight.create({ type: o.plane, e: p.e, n: p.n, h: alt / 3.28084, hdg: Nav.brg(a, b), speed: alt > 20000 ? 250 : 270 });
        s.nav = atc.nav; atc.nav.wp = i; running(true); s.rpm = 75; s.gear = false; s.throttle = 0.6;
        Object.assign(s.ap, { on: true, athr: true, lat: 'NAV', alt }); s.fuel = Flight.planFuel(s.type, Nav.planLength(plan) / Nav.NM) * 0.7;
      } else if (o.start === 'enroute') {
        // 長程航班的到場段：放在目的地前 550 公里的航路上
        const plan = atc.nav.plan, to = Nav.airports[o.arr].ref, rem = p => WNav.km(Nav.ll(p), to);
        let i = 1;
        while (i < plan.length - 1 && rem(plan[i]) > 550) i++;
        const a = plan[i - 1], b = plan[i], k = clamp((rem(a) - 550) / Math.max(1, rem(a) - rem(b)), 0, 0.95);
        const p = rem(a) - rem(b) > 700 ? Nav.off(b, Nav.brg(b, a), Math.max(0, 550 - rem(b)) * 1000) : { e: a.e + (b.e - a.e) * k, n: a.n + (b.n - a.n) * k };
        const alt = atc.cruise;
        s = Flight.create({ type: o.plane, e: p.e, n: p.n, h: alt / 3.28084, hdg: Nav.brg(p, b), speed: alt > 20000 ? 250 : 270 });
        s.nav = atc.nav; atc.nav.wp = i; running(true); s.rpm = 75; s.gear = false; s.throttle = 0.6;
        Object.assign(s.ap, { on: true, athr: true, lat: 'NAV', alt });
        s.fuel = o.carry ? o.carry.fuel : Flight.planFuel(s.type, 550 / 1.852);
      } else if (o.start === 'approach') {
        const r = Nav.runway(o.arr, atc.arrRwy), p = Nav.off(Nav.off(r.thr, r.hdg + 180, 20 * Nav.NM), r.hdg + 90, 3 * Nav.NM);
        s = Flight.create({ type: o.plane, e: p.e, n: p.n, h: 4500 / 3.28084, hdg: r.hdg, speed: 230 });
        s.nav = atc.nav; running(true); s.rpm = 60; s.gear = false; s.throttle = 0.4; s.fuel = s.type.fuelLoad * 0.4;
        Object.assign(s.ap, { on: true, athr: true, lat: 'HDG', hdg: Math.round(r.hdg - 20), alt: 3000, spd: 210 });
      } else if (o.start === 'short') {
        // 短場降落：8 浬直線五邊，起落架襟翼都放好
        const r = Nav.runway(o.arr, atc.arrRwy), p = Nav.off(r.thr, r.hdg + 180, 8 * Nav.NM);
        const field = Math.max(0, Nav.heightAt(r.thr.e, r.thr.n));
        s = Flight.create({ type: o.plane, e: p.e, n: p.n, h: field + 8 * Nav.NM * Math.tan(3 * Math.PI / 180) + 15, hdg: r.hdg, speed: Math.round(Flight.TYPES[o.plane].prop ? 120 : 150), pitch: -1 });
        s.nav = atc.nav; running(true); s.rpm = 55; s.gear = true; s.throttle = 0.35; s.flaps = s.type.flaps[s.type.flaps.length - 1]; s.fuel = s.type.fuelLoad * 0.35;
        Object.assign(s.ap, { on: true, athr: true, lat: 'APP', app: r, gs: false, spd: null, alt: 3000 });
      }
    } else {
      atc = ATC.create({ ...common, mode: o.mode, stand: o.tstand });
      const rw = Airport.rwy(atc.runway), st = atc.stand;
      if (o.tstart === 'runway') s = Flight.create({ e: rw.entry.e, n: rw.entry.n, hdg: rw.hdg });
      else if (o.tstart === 'final') {
        const p = Airport.pos(-rw.sign * (Airport.HALF + 3000), 0);
        s = Flight.create({ e: p.e, n: p.n, hdg: rw.hdg, h: 3300 * 0.0524, speed: 70, pitch: -2 });
        s.flaps = 20; s.trim = 2; s.throttle = 0.2;
      } else s = Flight.create({ e: st.e, n: st.n, hdg: (st.hdg + 180) % 360 });
      s.assist = !real;
      if (o.tstart === 'apron') {
        s.brake = true;
        if (real) { Object.assign(s.engine, { master: false, avionics: false, pump: false, mags: false, running: false, beacon: false }); s.rpm = 0; }
      }
    }
    if (lesson && lesson.setup) s = lesson.setup();
    const env = environment(o);
    s.wet = env.sky === 'rain';
    // 今天的氣溫和氣壓影響空氣密度：熱天、低氣壓要滑更長
    wx.oat = wx.live ? wx.live.dep.temp : temperature(Nav.airports[jet ? o.dep : 'RCSS'], env);
    wx.arrOat = wx.live ? wx.live.arr.temp : temperature(Nav.airports[jet ? o.arr : 'RCSS'], env);
    wx.elev = Atmos.elevation(jet ? o.dep : 'RCSS') * 0.3048;
    const dens = Takeoff.density({ oat: wx.oat, qnh: wx.qnh, elev: wx.elev });
    s.rhoK = dens.air / 1.225; s.thrK = dens.thr / 1.225;
    if (jet && s.onGround) {
      const r = Nav.runway(o.dep, atc.depRwy), p = Takeoff.best(o.plane, { ...Takeoff.forRunway(r, wx, s.wet), elev: wx.elev, mass: s.type.zfw + s.fuel });
      s.v1bal = p.v1;
      if (p.required > r.len) setTimeout(() => toast(`⚠ ${atc.depRwy} 跑道 ${Math.round(r.len)} m 不夠，起飛需要 ${p.required} m。到地勤「性能」看最大起飛重量，減載或減油`, 6), 1500);
    }
    G = { id: ++games, season: seasonOf(), rec: Replay.create(), env, light: { day: 1, dawn: 0.75, dusk: 0.6, night: 0.28 }[env.tod] * (env.sky === 'clear' ? 1 : 0.85), clock0: { dawn: 6, day: 10, dusk: 17.6, night: 21 }[env.tod] * 3600, o, jet, real, atc, s, wx, t: 0, accel: 1, autoTaxi: false, apFollow: !real, landings: [], lastTd: 0, over: false, paused: false, view: 'chase', sq: '7000', mini: 1, rud: null, startAt: null, lists: 0, agl: 0, calls: {},
      ack: {}, ui: { hud: true, wp: true, ac: true, comms: true }, sw: { ice: false, seat: true, tcas: true, nosmoke: true, wipers: false }, ticks: {}, lights: null, walk: null, dump: false };
    Panels.initLoad(G);
    s.abrake = jet ? (s.onGround ? -1 : 2) : 0;   // 噴射機：地面起飛前先掛 RTO，空中開局（進場）預設 2；落地前記得自己選 1／2／3／MAX
    // 空中開局：給的是空速，地速要加上風，不然順風一大空速會掉很多
    if (!s.onGround && (o.start === 'cruise' || o.start === 'enroute')) {
      localWeather();
      const to = (G.windNow.from + 180) * Math.PI / 180, ms = G.windNow.kt / 1.943844;
      s.v.x += Math.sin(to) * ms; s.v.y += Math.cos(to) * ms;
    }
    G.failQueue = lesson || exam ? [] : (o.fails || []).map(id => ({ id: id === 'eng' ? (Math.random() < 0.5 ? 'eng1' : 'eng2') : id, at: null }));
    $('game').classList.remove('walk', 'clean');
    if (lesson) { G.lesson = Lessons.run(lesson); G.quiet = !lesson.atc; G.coachBack = 0; }
    if (jet && o.start !== 'gate') atc.startAt(o.start === 'enroute' ? 'cruise' : o.start, o.start === 'enroute');
    G.long = long; G.frame = Nav.frame;
    if (o.carry) { G.clock0 += o.carry.hours * 3600; G.carryMin = o.carry.min; }
    $('bSkip').style.display = 'none';
    if (jet && o.start === 'short') G.ils = Nav.runway(o.arr, atc.arrRwy);
    if (!jet && o.tstart !== 'apron' && !G.quiet) atc.startAt(o.tstart);
    G.exam = exam;
    $('coach').style.display = mission ? '' : 'none'; $('coachText').textContent = ''; $('game').classList.toggle('lesson', !!mission);
    $('coachName').textContent = exam ? '王考官' : '陳教官'; $('coachStep').textContent = ''; $('coachBar').style.width = '0';
    if (exam) { const run = G; coachSay(exam.brief); setTimeout(() => { if (G === run && !G.over) { $('coach').style.display = 'none'; $('game').classList.remove('lesson'); } }, 14000); }
    input.x = input.y = input.rud = 0;
    show('game'); $('radio').innerHTML = ''; closePop(); $('full').style.display = 'none'; world.orbit.yaw = 0; world.orbit.pitch = 0.16; world.orbit.dist = 1;
    setAccel(1); layout();
    if (env.sky !== 'clear') setTimeout(() => toast('天氣：' + SKY_ZH[env.sky], 4), 2600);
    $('bAP').style.visibility = $('bSpoil').style.visibility = $('bGear').style.visibility = jet ? '' : 'hidden';
    $('bTrim').style.visibility = '';
    if (!mission) toast('右上 COMMS 跟塔台通話；拖曳畫面可以轉視角', 5);
  }

  // 塔台指令自動帶入自動駕駛（新手）
  function onAssign(a) {
    if (!G) return;
    const ap = G.s.ap;
    if (!G.apFollow) { if (a.hdg !== undefined || a.alt || a.spd || a.direct || a.ils) toast(a.ils ? '到 A/P 面板按 APPR 準備攔截 ILS' : '到 A/P 面板設定新的指令', 4); G.ils = a.ils || G.ils; return; }
    if (a.hdg !== undefined) { ap.hdg = a.hdg; ap.lat = 'HDG'; ap.app = null; ap.gs = false; }
    if (a.direct) { ap.lat = 'NAV'; ap.app = null; ap.gs = false; }
    if (a.alt) ap.alt = a.alt;
    if (a.spd) ap.spd = a.spd;
    if (a.ils) { ap.lat = 'APP'; ap.app = a.ils; ap.gs = false; ap.spd = null; G.ils = a.ils; }
  }

  // ---- 觸控 ----
  function drag(node, move, up) {
    let id = null;
    node.addEventListener('pointerdown', e => { id = e.pointerId; try { node.setPointerCapture(id); } catch (x) { } move(e); e.preventDefault(); });
    node.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    const end = e => { if (e.pointerId === id) { id = null; if (up) up(); } };
    node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
  }
  const manual = () => { if (G && G.autoTaxi) { G.autoTaxi = false; toast('自動滑行解除，換你控制', 2); } };
  drag($('stick'), e => {
    const p = rel(e, $('stick'));
    let x = p.x / 48, y = p.y / 48;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    input.x = x; input.y = y;
  }, () => { input.x = input.y = 0; });
  // 油門行程：上面是前進推力；噴射機與 ATR 在慢車卡槽以下是反推區（只有在地面拉得下去）
  const REV_ZONE = 0.24;
  const leverOf = s => s.reverse ? -(0.08 + 0.92 * s.rev) : s.throttle;
  let airRevWarned = 0;
  function setLever(v) {
    const s = G.s;
    if (v < -0.08 && G.jet) {
      if (!s.onGround) { if (G.t - airRevWarned > 4) { toast('空中不能開反推', 2); airRevWarned = G.t; } s.throttle = 0; s.reverse = false; return; }
      s.throttle = 0; s.reverse = true; s.rev = clamp((-v - 0.08) / 0.92, 0, 1);
    } else { s.reverse = false; s.throttle = clamp(v, 0, 1); }
  }
  drag($('thr'), e => {
    if (!G) return;
    manual();
    if (G.s.ap.athr) { G.s.ap.athr = false; toast('自動油門解除', 2); }
    const f = clamp(0.5 - rel(e, $('thr')).y / ($('thr').clientHeight - 32), 0, 1), zone = G.jet ? REV_ZONE : 0;
    setLever(f >= zone ? (f - zone) / (1 - zone) : -(zone - f) / zone);
  });
  drag($('rudder'), e => { manual(); input.rud = clamp(rel(e, $('rudder')).x / ($('rudder').clientWidth / 2 - 23), -1, 1); }, () => { input.rud = 0; });
  // 拖曳畫面轉視角、兩指縮放
  const orbitPts = new Map();
  $('view').addEventListener('pointerdown', e => { orbitPts.set(e.pointerId, toApp(e.clientX, e.clientY)); closePop(); });
  addEventListener('pointerup', e => orbitPts.delete(e.pointerId)); addEventListener('pointercancel', e => orbitPts.delete(e.pointerId));
  // 駕駛艙裡點儀表：FCU 開自動駕駛、ND 換範圍
  let downAt = null;
  $('view').addEventListener('pointerdown', e => { downAt = toApp(e.clientX, e.clientY); });
  $('view').addEventListener('pointerup', e => {
    if (!G || G.view !== 'cockpit' || !downAt) return;
    // 視線轉開時只剩操作台的電腦能點
    const off = Math.abs(world.orbit.yaw) > 0.05 || Math.abs(world.orbit.pitch - 0.16) > 0.05;
    const p = toApp(e.clientX, e.clientY);
    if (Math.hypot(p.x - downAt.x, p.y - downAt.y) > 8) return;
    const hit = world.cockpit.hit(p.x, p.y, H, off);
    if (hit === 'fcu' && G.jet) openPop('ap'); else if (hit === 'nd') { const n = world.cockpit.cycleRange(); toast(n ? `ND 範圍 ${n > 0 ? '放大' : '縮小'}` : 'ND 範圍自動', 1); }
    else if (hit === 'fms') openPop('fms'); else if (hit === 'sys') openPop('flaps'); else if (hit === 'eng') openPop('sys');
  });
  $('view').addEventListener('pointermove', e => {
    const prev = orbitPts.get(e.pointerId); if (!prev) return;
    const p = toApp(e.clientX, e.clientY);
    if (orbitPts.size === 2) {
      const other = [...orbitPts.entries()].find(([id]) => id !== e.pointerId)[1];
      const a = Math.hypot(prev.x - other.x, prev.y - other.y), b = Math.hypot(p.x - other.x, p.y - other.y);
      if (b > 10) world.orbit.dist = clamp(world.orbit.dist * a / b, 0.2, 5);
    } else {
      world.orbit.yaw -= (p.x - prev.x) * 0.006;
      world.orbit.pitch = clamp(world.orbit.pitch + (p.y - prev.y) * 0.004, G && (G.view === 'cockpit' || G.view === 'walk') ? -0.9 : -0.04, 1.35);
    }
    orbitPts.set(e.pointerId, p);
  });
  $('view').addEventListener('wheel', e => { e.preventDefault(); world.orbit.dist = clamp(world.orbit.dist * (e.deltaY > 0 ? 1.12 : 0.89), 0.2, 5); }, { passive: false });
  $('view').addEventListener('dblclick', () => { world.orbit.yaw = 0; world.orbit.pitch = 0.16; world.orbit.dist = 1; });

  // ---- 右側與下方按鈕 ----
  function setFlaps(v) {
    if (!G) return;
    const s = G.s, i = s.type.flaps.indexOf(v), ias = Flight.read(s, G.windNow || G.wx.wind).ias;
    if (s.fail && s.fail.flaps) return toast('襟翼卡住了', 2.5);
    if (s.type.jet && !s.onGround && ias > s.type.flapMax[i] + 5) { toast(`速度 ${Math.round(ias)} 太快，襟翼 ${s.type.flapNames[i]} 上限 ${s.type.flapMax[i]} 節`, 3); return; }
    s.flaps = v; toast(`襟翼 ${s.type.flapNames[i]}`, 1);
  }
  const stepFlaps = d => { if (G) { const f = G.s.type.flaps; setFlaps(f[clamp(f.indexOf(G.s.flaps) + d, 0, f.length - 1)]); } };
  const trim = d => { if (G) { G.s.trim = clamp(G.s.trim + d, -2, 13); toast(`配平 ${G.s.trim > 0 ? '+' : ''}${G.s.trim.toFixed(0)}`, 1); } };
  function gear() {
    if (!G || !G.jet) return;
    if (G.s.fail && G.s.fail.gear) return toast('起落架卡住了', 2.5);
    if (G.s.gear && G.s.onGround) return toast('在地面上不能收起落架', 2);
    G.s.gear = !G.s.gear; toast(G.s.gear ? '起落架放下' : '起落架收起', 2);
  }
  function brake() { if (G) { manual(); G.s.brake = !G.s.brake; } }
  $('bGear').onclick = gear;
  $('bSpoil').onclick = () => openPop('spoil');
  $('bBrake').onclick = brake;
  $('abrk').onclick = e => { const b = e.target.closest('button'); if (!b || !G) return; manual(); G.s.abrake = +b.dataset.ab; toast(`自動煞車 ${b.textContent}`, 1.5); };
  $('bRud').onclick = () => { if (G) G.rud = !($('rudder').style.display !== 'none'); };
  $('bFlaps').onclick = () => openPop('flaps');
  $('bTrim').onclick = () => openPop('trim');
  $('bFms').onclick = () => openPop('fms');
  $('bAP').onclick = () => openPop('ap');
  $('bGround').onclick = () => openPop('ground');
  $('bSys').onclick = () => openPop('sys');
  $('bList').onclick = () => {
    if (!G) return;
    const phase = G.jet ? { cold: 0, cleared: 0, pushing: 1, pushed: 2, taxi: 2, holdshort: 3, lineup: 3, takeoff: 3, climb: 5, cruise: 6, descent: 6, approach: 7, final: 8, vacated: 9, taxiin: 9, done: 10 }[G.atc.stage] : G.s.onGround ? 0 : 2;
    panels.openList(phase || 0); openPop('list');
  };
  $('bCam').onclick = () => openPop('cam');
  $('bHide').onclick = () => { if (!G) return; closePop(); $('game').classList.toggle('clean'); };
  $('bBack').onclick = () => setView('chase');

  // 測試用：讓 tools/test 能直接擺放飛機位置
  if (location.hostname === "127.0.0.1") { window.__cleared = () => G; window.__world = world; window.__finish = c => finish(c); window.__airUI = airUI; }

  // ---- 鏡頭 ----
  const VIEW_NAME = Object.fromEntries(Panels.VIEWS);
  function setView(v) {
    if (!G) return;
    G.view = v; world.orbit.yaw = 0; world.orbit.pitch = 0.16; world.orbit.dist = 1;
    G.walk = null;
    if (v === 'walk') {
      // 站在機鼻左前方，面向飛機
      const s = G.s, hdg = Flight.attitude(s).hdg, nose = Airfield.geom(G.jet ? G.o.plane : 'trainer').noseAhead;
      const p = Nav.off(Nav.off(s, hdg, nose + 16), hdg - 90, 18), h = Nav.brg(p, s);
      G.walk = { e: p.e, n: p.n, h, p: 0.05, h0: h };
    }
    $('game').classList.toggle('walk', v === 'walk');
    toast(v === 'cockpit' ? '駕駛艙（往下拖看油門台，點 FCU／ND 可操作）' : v === 'walk' ? '左邊搖桿走路，拖曳畫面轉頭' : VIEW_NAME[v], 2);
  }
  $('comms').onclick = () => openPop('comms');
  const VIEWS = ['chase', 'cockpit', 'cabin', 'wing', 'tower'], VIEW_ZH = { chase: '外部視角', cockpit: '駕駛艙', cabin: '客艙靠窗', wing: '機翼視角', tower: '塔台視角' };
  $('bView').onclick = () => { if (!G) return; let i = VIEWS.indexOf(G.view); do { i = (i + 1) % VIEWS.length; } while ((VIEWS[i] === 'wing' || VIEWS[i] === 'cabin') && !G.jet); setView(VIEWS[i]); };
  // 長程航班：跳過巡航，換到目的地那一段（油量、時間照扣）
  function skipCruise() {
    const s = G.s, T = s.type, rem = WNav.km(Nav.ll(s), Nav.airports[G.o.arr].ref);
    const nm = Math.max(0, rem - 550) / 1.852, hours = nm / (T.prop ? 270 : 470);
    const carry = { fuel: Math.max(T.reserve, s.fuel - nm * T.burnNm), hours, min: (G.carryMin || 0) + G.t / 60 + hours * 60 };
    start(null, { ...G.o, start: 'enroute', carry });
    toast(`已跳過巡航 ${hours.toFixed(1)} 小時`, 5);
  }
  function longHaul(s) {
    if (!G.long || G.long.seg !== 1 || s.onGround) return;
    const ll = Nav.ll(s), rem = WNav.km(ll, Nav.airports[G.o.arr].ref), gone = WNav.km(ll, Nav.airports[G.o.dep].ref);
    const cruising = s.h * 3.28084 > G.atc.cruise * 0.75;
    $('bSkip').style.display = cruising && gone > 150 && rem > 700 ? '' : 'none';
    // 沒按跳過的話，接近目的地前自動換段
    if (rem < 600 && gone > 600) skipCruise();
  }
  $('bSkip').onclick = () => { if (G && G.long) skipCruise(); };
  function setAccel(n) { if (G) G.accel = n; $('bAccel').textContent = '×' + n; $('bAccel').className = n > 1 ? 'ic on' : 'ic'; }
  $('bAccel').onclick = () => {
    if (!G) return;
    const air = !G.s.onGround && (G.s.ap.on || !G.jet);
    if (!air) return toast('起飛後接上自動駕駛才能加速', 2.5);
    setAccel(G.accel >= (G.atc.stage === 'cruise' ? 32 : 8) ? 1 : G.accel * 2);
  };
  $('bTaxi').onclick = () => { if (!G) return; G.autoTaxi = !G.autoTaxi; if (G.autoTaxi) { G.s.ap.athr = false; G.s.reverse = false; toast('自動滑行：沿紫色路線走', 2); } else { G.s.throttle = 0; G.s.brake = true; } };
  $('bToga').onclick = () => {
    if (!G) return;
    const s = G.s, atc = G.atc;
    s.throttle = 1; s.reverse = false;
    if (G.jet) {
      const r = s.ap.app || G.ils;
      Object.assign(s.ap, { on: true, athr: true, app: null, gs: false, lat: 'HDG', hdg: Math.round(r ? r.hdg : Flight.attitude(s).hdg), alt: 3000, spd: 200 });
      if (s.flaps > 3) s.flaps = 3;
    }
    if (atc.options().some(x => x.id === 'goingAround')) atc.choose('goingAround');
    toast(G.jet ? '重飛：收起落架、逐步收襟翼' : '重飛：抬頭、收襟翼', 3);
  };
  $('bQuick').onclick = () => { if (!G) return; const id = $('bQuick').dataset.id; if (id === 'tune' && G.real && G.atc.tune) openPop('comms'); else if (id) G.atc.choose(id); popKey = ''; };

  // ---- 彈出面板 ----
  let popKind = '', popKey = '';
  function closePop() { popKind = ''; popKey = ''; $('pop').style.display = 'none'; }
  function openPop(kind) { if (!G) return; if (kind === 'comms' && G.quiet) return toast('這堂課由陳教官負責通話，你專心飛。', 2.5); if (popKind === kind) return closePop(); popKind = kind; popKey = ''; $('pop').style.display = 'block'; drawPop(); }
  const fms = Fms.create({ el, btn, toast: (t, sec) => toast(t, sec), redraw: () => { popKey = ''; drawPop(); } });
  const panels = Panels.create({
    el, btn, toast: (t, sec) => toast(t, sec), say: (...a) => say(...a), world,
    redraw: force => { if (force) popKey = ''; drawPop(); },
    close: () => closePop(), open: k => { popKind = ''; openPop(k); },
    setFlaps: v => setFlaps(v), trim: d => trim(d), setView: v => setView(v), chime: () => Sound.play('cabin'),
    autoPush: () => { G.s.push = null; Flight.pushback(G.s, G.atc.depStand, G.pushFace || 0); },
    planNm: () => Nav.planLength(G.atc.nav.plan) / Nav.NM,
    blockFuel: () => Flight.planFuel(G.s.type, Nav.planLength(G.atc.nav.plan) / Nav.NM),
    arrRunway: () => Nav.runway(G.o.arr, G.atc.arrRwy)
  });
  // 天氣通播：起飛地或目的地（看離哪邊近）
  function atis() {
    const atc = G.atc, near = G.near === G.o.arr && G.o.arr !== G.o.dep, ap = near ? atc.arr : atc.dep;
    const w = near ? G.wx.arr || G.wx.wind : G.wx.wind, q = near ? G.wx.arrQnh || G.wx.qnh : G.wx.qnh, t = near ? G.wx.arrOat : G.wx.oat, rwy = near ? atc.arrRwy : atc.depRwy;
    const letter = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel'][Math.floor(G.t / 1800) % 8];
    const d = String(Math.round(w.from / 10) * 10 || 360).padStart(3, '0');
    const sky = { clear: ['visibility one zero kilometers, sky clear', '能見度 10 公里以上，晴'], cloud: ['visibility eight kilometers, broken two thousand five hundred', '能見度 8 公里，裂雲 2,500 呎'], rain: ['visibility five kilometers, rain, overcast one thousand five hundred', '能見度 5 公里，雨，密雲 1,500 呎'] }[G.env.sky] || ['', ''];
    const en = `${ap.zone} information ${letter}. Runway ${rwy} in use. Wind ${d} degrees ${Math.round(w.kt)} knots, ${sky[0]}, temperature ${t}, QNH ${q}. Advise you have information ${letter}.`;
    const zh = `${ap.zh}通播 ${letter}：使用 ${rwy} 跑道，風 ${d}/${Math.round(w.kt)} 節，${sky[1]}，氣溫 ${t}°C，高度撥定 ${q}。`;
    say(en, 1, 1.05); toast(zh, 7);
  }
  function commsPanel() {
    const s = G.s, atc = G.atc, en = s.engine, items = [];
    const radioOk = en.master && en.avionics, opts = radioOk ? atc.options() : [], pd = radioOk && atc.pending, f = atc.freqInfo();
    const key = 'comms' + radioOk + JSON.stringify(opts.map(o => [o.id, o.zh, o.en])) + f.freq + (pd ? pd.en : '') + (atc.waiting && atc.waiting());
    items.push(el('h3', null, radioOk ? `${f.zh} ${f.freq}` : '無線電沒電：到「系統」打開 BATTERY / MASTER'));
    if (pd) items.push(el('p', { style: 'margin:0 0 6px;color:#ffd23f;font-size:12px' }, pd.en + (prefs.zh ? '　' + pd.zh : '')));
    for (const o of opts) {
      if (o.id === 'tune' && G.real && atc.tune) { items.push(el('p', { className: 'muted' }, o.zh + '：在下面撥備用頻率，再按切換')); continue; }
      const b = btn(o.zh, () => { atc.choose(o.id); popKey = ''; if (o.id !== 'tune') closePop(); }, 'opt' + (o.primary ? ' primary' : ''));
      if (o.en) b.append(el('small', null, o.en));
      items.push(b);
    }
    if (radioOk && !opts.length) items.push(el('p', { className: 'muted' }, '等待塔台回覆…'));
    let extra = '';
    if (radioOk) {
      if (Voice.supported() && opts.length > (opts.some(o => o.id === 'tune') ? 1 : 0)) items.push(btn('🎤 用講的（英文）', () => Voice.listen(said => {
        const list = G.atc.options(), hit = said.map(t => Voice.match(t, list)).find(Boolean);
        if (!hit) return toast(`聽到「${said[0]}」，對不上任何一句，再說一次或用按鈕`, 4);
        G.atc.choose(hit.id); popKey = ''; closePop();
      }, why => toast(why, 3)), 'opt'));
      if (!G.atc.tune) { /* 教練機沿用舊版通話 */ } else {
        const cur = +(G.stby || f.freq), step = d => { G.stby = (Math.round((Math.min(136.975, Math.max(118, cur + d))) * 1000) / 1000).toFixed(3); popKey = ''; drawPop(); };
        items.push(el('div', { className: 'frow' }, el('span', null, `備用 ${cur.toFixed(3)}`), btn('−1', () => step(-1)), btn('+1', () => step(1)), btn('−.025', () => step(-0.025)), btn('+.025', () => step(0.025)),
          btn('⇄ 切換', () => { const ok = atc.tune(cur); popKey = ''; if (!ok) toast(`${cur.toFixed(3)} 沒有人回應，確認頻率`, 2.5); else G.stby = null; drawPop(); })));
        items.push(btn('收聽 ATIS（天氣通播）', () => { atis(); closePop(); }, 'opt'));
        const alt = atc.alternates();
        if (alt.length) items.push(btn(G.divertMenu ? '取消轉降' : '請求轉降…', () => { G.divertMenu = !G.divertMenu; popKey = ''; drawPop(); }, 'opt'));
        if (G.divertMenu) for (const a of alt) items.push(btn(`轉降 ${a.icao} ${a.zh}（${a.nm} 浬）`, () => { if (G.atc.divert(a.icao)) { G.o.arr = a.icao; G.divertMenu = false; G.diverted = true; } popKey = ''; closePop(); }, 'opt'));
        extra = [cur, !!G.divertMenu, alt.map(a => a.icao)].join();
      }
    }
    return { cls: '', key: key + extra, nodes: items };
  }
  let popHead = '';
  function drawPop() {
    if (!G || !popKind) return;
    const out = popKind === 'comms' ? commsPanel() : popKind === 'fms' ? fms.build(G) : panels.build(popKind, G);
    if (!out) return;
    const key = popKind + '|' + out.key;
    if (key === popKey) return;
    popKey = key;
    const box = $('pop'), old = box.querySelector('.pscroll'), top = old ? old.scrollTop : box.scrollTop, same = popHead === popKind + '|' + String(out.key).slice(0, 3);
    popHead = popKind + '|' + String(out.key).slice(0, 3);
    box.className = 'h ' + out.cls; box.innerHTML = '';
    if (/rfs/.test(out.cls)) {
      // 標題和分頁鈕固定，其餘放進自己會捲動的區塊
      const fixed = out.nodes.filter((n, i) => (i === 0 && n.tagName === 'H3') || (n.classList && n.classList.contains('ptabs'))), sc = el('div', { className: 'pscroll' }, ...out.nodes.filter(n => !fixed.includes(n)));
      box.onscroll = null; box.append(...fixed, sc); sc.scrollTop = same ? top : 0;
      // 下面還有內容時，底部亮一條「▼」提示，滑動才知道還有
      const hint = () => box.classList.toggle('more', sc.scrollHeight - sc.clientHeight - sc.scrollTop > 3);
      sc.addEventListener('scroll', hint, { passive: true }); hint(); setTimeout(hint, 60);
    } else {
      // 通話、檢查表、飛行電腦、配平、自駕：整個面板自己捲動（標題 sticky），一樣加「還有」提示
      box.append(...out.nodes); box.scrollTop = same ? top : 0;
      if (!/\bsel\b/.test(out.cls)) {
        box.append(el('div', { className: 'morehint' }, '▼ 往下滑還有'));
        const hint = () => box.classList.toggle('more', box.scrollHeight - box.clientHeight - box.scrollTop > 3);
        box.onscroll = hint; hint(); setTimeout(hint, 60);
      } else box.onscroll = null;
    }
  }

  // ---- 航圖 ----
  let charts = [];
  function openPlates(icao, rw) {
    const ap = $('pAp');
    ap.innerHTML = '';
    for (const a of Object.values(Nav.airports)) ap.append(el('option', { value: a.icao }, `${a.icao} ${a.zh}`));
    ap.value = icao; $('plates').style.display = 'flex';
    listCharts(rw);
  }
  function listCharts(rw) {
    const a = Nav.airports[$('pAp').value], sel = $('pChart');
    charts = Plate.list(a.icao, a.ends.map(r => r.id));
    sel.innerHTML = '';
    charts.forEach((c, i) => sel.append(el('option', { value: i }, c.title)));
    sel.value = Math.max(0, charts.findIndex(c => c.kind === 'app' && c.rw === rw));
    drawPlate();
  }
  function drawPlate() {
    if ($('plates').style.display !== 'flex') return;
    const c = $('pcanvas'), wrap = $('pwrap'), w = wrap.clientWidth, h = wrap.clientHeight;
    sizeCanvas(c, c.getContext('2d'), w, h);
    Plate.draw(c.getContext('2d'), w, h, { icao: $('pAp').value, ...charts[$('pChart').value] });
  }
  $('pAp').onchange = () => listCharts();
  $('pChart').onchange = drawPlate;
  $('pClose').onclick = () => { $('plates').style.display = 'none'; };
  $('fChart').onclick = () => { if (G) openPlates(G.jet ? G.o.arr : 'RCSS', G.jet ? G.atc.arrRwy : '10'); };

  // ---- 全螢幕地圖與飛行計畫 ----
  let fview = null, fproj = null;
  function openMap() {
    if (!G) return;
    $('full').style.display = 'block'; closePop();
    const wrap = $('fwrap'); sizeCanvas($('fmap'), fmap, wrap.clientWidth, wrap.clientHeight);
    if (!fview) fitMap();
    drawFull(); drawPlanList();
  }
  function fitMap() {
    const wrap = $('fwrap');
    if (G.s.onGround) fview = { cx: G.s.e, cn: G.s.n, ppm: 0.22 };
    else fview = Chart.fit(G.jet ? [...G.atc.nav.plan, G.s] : [G.s, Airport.mid, ...Object.values(Airport.POINTS)], wrap.clientWidth, wrap.clientHeight, 62);
  }
  function mapData() {
    const s = G.s, atc = G.atc;
    return { player: { e: s.e, n: s.n, hdg: Flight.attitude(s).hdg }, plan: G.jet ? atc.nav.plan : null, wp: G.jet ? atc.nav.wp : 0, route: atc.route && atc.route.pts, traffic: atc.traffic, vfr: !G.jet, direct: atc.assigned.direct };
  }
  let showWp = true;
  Chart.onData = () => { try { drawSetupMap(); drawFull(); } catch (e) { /* 地圖沒開 */ } };
  function drawFull() {
    if (!G || $('full').style.display !== 'block') return;
    const data = mapData();
    if (!showWp) data.plan = null;
    fproj = Chart.draw(fmap, $('fwrap').clientWidth, $('fwrap').clientHeight, { ...fview, ...data, light: true });
  }
  function drawPlanList() {
    const list = $('fplist'), atc = G.atc; list.innerHTML = '';
    if (!G.jet) { list.append(el('h2', null, '松山目視圖'), el('p', { className: 'muted' }, '藍色方塊是目視報告點，紅圈是禁航區。紫色線是塔台核准的滑行路線。')); return; }
    list.append(el('h2', null, 'ACTIVE FLT PLAN'), el('p', { className: 'muted' }, `${G.o.dep} ${atc.depRwy} → ${G.o.arr} ${atc.arrRwy} · 巡航 FL${Math.round(atc.cruise / 100)} · 點航點可在 FMS 直飛`));
    // 每段：航向、距離、時間（地面上用典型巡航速度估）、高度
    const gs = G.s.onGround ? 0 : Math.hypot(G.s.v.x, G.s.v.y) * 1.944, kt = gs > 80 ? gs : G.s.type.prop ? 270 : 440;
    let total = 0;
    for (let i = Math.max(1, atc.nav.wp); i < atc.nav.plan.length; i++) total += Nav.dist(i === atc.nav.wp && !G.s.onGround ? G.s : atc.nav.plan[i - 1], atc.nav.plan[i]) / Nav.NM;
    const hm = h => `${Math.floor(h)}:${String(Math.round(h % 1 * 60)).padStart(2, '0')}`;
    list.append(el('p', { className: 'muted' }, `剩 ${Math.round(total)} nm・約 ${hm(total / kt)}・${Math.round(kt)} kts`));
    atc.nav.plan.forEach((w, i) => {
      const prev = atc.nav.plan[i - 1];
      const nm = prev ? Nav.dist(prev, w) / Nav.NM : 0;
      const info = prev ? `${String(Math.round(Nav.brg(prev, w)) || 360).padStart(3, '0')}° ${Math.round(nm)}nm ${Math.max(1, Math.round(nm / kt * 60))}分` : '';
      const alt = w.alt ? (w.alt >= 18000 ? 'FL' + Math.round(w.alt / 100) : w.alt + 'ft') : '';
      const b = el('button', { className: i === atc.nav.wp ? 'on' : '' }, el('span', null, w.name, el('small', null, alt)), el('span', null, info));
      b.onclick = () => {
        if (i === 0 || G.s.onGround) return toast('起飛後才能直飛', 2);
        atc.nav.wp = i; atc.nav.from = { e: G.s.e, n: G.s.n }; G.s.ap.lat = 'NAV'; G.s.ap.app = null; G.s.ap.gs = false; toast(`FMS 直飛 ${w.name}（沒有塔台許可可能被詢問）`, 3); drawPlanList(); drawFull();
      };
      list.append(b);
    });
  }
  mapGestures($('fmap'), () => fview, drawFull);
  $('bMap').onclick = () => { fview = null; openMap(); };
  $('mini').addEventListener('pointerdown', () => { if (G) G.mini = (G.mini + 1) % 3; });
  $('fClose').onclick = () => { $('full').style.display = 'none'; };
  $('fIn').onclick = () => { fview.ppm *= 1.6; drawFull(); };
  $('fOut').onclick = () => { fview.ppm /= 1.6; drawFull(); };
  $('fFit').onclick = () => { fitMap(); drawFull(); };
  $('fCenter').onclick = () => { if (!G) return; fview.cx = G.s.e; fview.cn = G.s.n; drawFull(); };
  $('fWp').onclick = () => { showWp = !showWp; $('fWp').classList.toggle('off', !showWp); drawFull(); };

  // ---- 重播 ----
  const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const RVIEWS = [['chase', '外部'], ['cabin', '客艙'], ['wing', '機翼'], ['tail', '尾翼'], ['gear', '起落架'], ['flyby', '跑道旁'], ['tower', '塔台']];
  function startReplay() {
    if (!G || G.rec.length < 8) return toast('還沒有可以重播的內容', 2);
    $('pause').style.display = $('end').style.display = 'none'; closePop();
    Sound.reset(); if (window.speechSynthesis) speechSynthesis.cancel();
    G.replay = Replay.player(G.rec); G.paused = false; G.replayBack = G.view; setView('chase'); $('msg').style.display = 'none';
    $('game').classList.add('replaying'); $('replayBar').style.display = 'flex'; drawReplay();
  }
  function stopReplay() {
    if (!G || !G.replay) return;
    G.replay = null; setView(G.replayBack || 'chase'); $('msg').style.display = 'none';
    $('game').classList.remove('replaying'); $('replayBar').style.display = 'none';
    if (G.over) $('end').style.display = 'block'; else pause();
  }
  function drawReplay() {
    const p = G.replay;
    $('rPlay').textContent = p.playing ? '⏸' : '▶';
    $('rSpeed').textContent = '×' + p.speed;
    $('rView').textContent = (RVIEWS.find(v => v[0] === G.view) || RVIEWS[0])[1];
    $('rSeek').firstElementChild.style.width = p.progress() * 100 + '%';
    $('rTime').textContent = `${clock(p.time - G.rec.from)} / ${clock(G.rec.to - G.rec.from)}`;
  }
  function replayFrame(dt) {
    const p = G.replay; p.tick(dt);
    const v = G.rec.at(p.time, G.s);
    world.render(v.s, { ops: null, season: G.season, shadows: prefs.shadow !== false, view: G.view, livery: Hangar.colorOf(G.o.livery), lights: v.lights, env: G.env, traffic: v.traffic, route: null }, p.playing ? dt * p.speed : 0);
    drawReplay();
  }
  $('rPlay').onclick = () => G && G.replay && G.replay.toggle();
  $('rSpeed').onclick = () => { if (G && G.replay) G.replay.speed = G.replay.speed >= 16 ? 0.5 : G.replay.speed * 2; };
  $('rView').onclick = () => {
    if (!G || !G.replay) return;
    let i = RVIEWS.findIndex(v => v[0] === G.view);
    do { i = (i + 1) % RVIEWS.length; } while (!G.jet && ['cabin', 'wing', 'tail', 'gear'].includes(RVIEWS[i][0]));
    setView(RVIEWS[i][0]); $('msg').style.display = 'none';
  };
  $('rExit').onclick = stopReplay;
  // 自己做拖拉條：畫面轉 90 度時原生滑桿方向會錯
  drag($('rSeek'), e => { if (G && G.replay) G.replay.seek(rel(e, $('rSeek')).x / $('rSeek').clientWidth + 0.5); });

  // ---- 暫停 ----
  let pauseMenu = null;
  function resume() { $('pause').style.display = 'none'; if (G) G.paused = false; }
  function pause() {
    if (!G) return;
    G.paused = true; Sound.reset(); if (window.speechSynthesis) speechSynthesis.cancel();
    pauseMenu = pauseMenu || Pause.create({
      G: () => G, el, btn, toast: (t, sec) => toast(t, sec), prefs, savePrefs: () => store.set('cleared.prefs', prefs),
      resume, finish: () => finish(), redrawRadio: () => drawRadio(), replay: startReplay,
      restart: over => { const m = G.exam || (G.lesson && G.lesson.def); $('pause').style.display = 'none'; start(m, over); },
      leave: () => { const keep = G.lesson || G.exam || G.over ? null : G; home(); saved = keep; if (keep) home(); },
      setup: type => { home(); setup(type); },
      charts: () => openPlates(G.o.arr || 'RCSS', Nav.airports[G.o.arr || 'RCSS'].ends[0].id)
    });
    pauseMenu.show();
  }
  function resumeFlight() {
    if (!saved) return;
    G = saved; saved = null;
    Nav.setFrame(G.frame);
    show('game'); layout(); G.paused = false; drawRadio();
  }
  $('bPause').onclick = pause;

  // ---- 主警告 ----
  const WARN = { eng1: 'ENG 1 失效', eng2: 'ENG 2 失效', gear: '起落架故障', flaps: '襟翼故障', hyd: '液壓故障', decomp: '客艙失壓' };
  function warnText(s) {
    if (s.fire) return `ENG ${s.fire} 起火`;
    const f = s.fail || {}, k = Object.keys(WARN).find(k => f[k] && !G.ack[k]);
    return k ? WARN[k] : '';
  }
  $('bWarn').onclick = () => {
    if (!G) return;
    const s = G.s, engine = s.fire || (s.fail && (s.fail.eng1 || s.fail.eng2));
    for (const k in s.fail || {}) if (!s.fire) G.ack[k] = true;
    if (engine) { panels.openTab('sys', 'E'); openPop('sys'); } else toast('已確認。需要的話用 COMMS 宣告緊急狀況', 4);
  };

  // ---- 鍵盤 ----
  addEventListener('keydown', e => {
    if (!G || $('game').style.display !== 'block') return;
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow')) e.preventDefault();
    input.keys.add(k);
    if (['w', 's', 'a', 'd'].includes(k)) manual();
    if (k === 'w' || k === 's') G.s.ap.athr = false;
    if (e.repeat) return;
    if (k === 'b') brake();
    if (k === 'f') stepFlaps(1);
    if (k === 'v') stepFlaps(-1);
    if (k === 'g') gear();
    if (k === 't') openPop('comms');
    if (k === 'c') $('bView').onclick();
    if (/^[1-9]$/.test(k) && popKind === 'comms') { const b = $('pop').querySelectorAll('button.opt')[+k - 1]; if (b) b.onclick(); }
  });
  addEventListener('keyup', e => input.keys.delete(e.key.toLowerCase()));

  // ---- 顯示 ----
  let toastT = 0;
  function toast(text, sec = 3) { $('msg').textContent = text; $('msg').style.display = 'block'; toastT = sec; }
  // 塔台、區管後面加上固定管制員的名字；自己和其他飛機不加
  function stationName(who) {
    if (who === 'player') return '你';
    const n = ATC.NAME[who] || who;
    return /Tower|Approach|Control|Ground|Radar|Departure|Delivery|Apron|Ramp|塔台|地面|近場/.test(n) ? `${n}（${Career.controller(n)}）` : n;
  }
  $('radio').addEventListener('click', () => { if (G) G.radioAt = -1e9; });
  function drawRadio() {
    if (!G) return;
    const box = $('radio'); box.innerHTML = ''; G.radioAt = G.t;
    for (const m of G.atc.log.slice(G.lesson ? -1 : -2)) {
      const d = el('div', { className: m.mine ? 'me' : m.ai ? 'ai' : '' }, el('b', null, stationName(m.who) + '：'), m.en);
      if (prefs.zh && m.zh) d.append(el('i', null, m.zh));
      box.append(d);
    }
  }

  // 依目前狀態給新手的下一步
  function coach(r) {
    const s = G.s, atc = G.atc, st = atc.stage, jet = G.jet;
    if (atc.pending) return '塔台在等你覆誦：點黃色按鈕';
    if (atc.nextInfo && atc.nextInfo() && atc.freq !== atc.nextFreq) return '照指示換頻率：點黃色按鈕';
    if (st === 'cold') return !s.engine.avionics ? '系統 → 打開 BATTERY / MASTER 讓無線電有電' : 'COMMS → ' + (jet ? '請求 IFR 放行許可' : '請求滑行');
    if (st === 'cleared') return 'COMMS → 請求後推開車';
    if (st === 'pushed') return jet && !(s.engine.eng1 && s.engine.eng2) ? '系統 → APU，再啟動 ENG 2、ENG 1' : 'COMMS → 請求滑行';
    if (['taxi', 'taxiin', 'vacated'].includes(st) && atc.route) return G.autoTaxi ? null : (jet && st === 'taxi' && !s.flaps ? '滑行時記得放襟翼 ' + s.type.flapNames[1] : '沿紫色路線滑行，或按「自動滑行」');
    if (!jet) return st === 'takeoff' && s.onGround ? '油門全開，60 節把搖桿往下拉' : null;
    if (['holdshort', 'lineup'].includes(st) && !s.flaps) return '起飛前放襟翼 ' + s.type.flapNames[1];
    if (st === 'takeoff' && s.onGround) return !s.flaps ? '放襟翼 ' + s.type.flapNames[1] : '油門推到 100%，' + (s.vr || s.type.vr) + ' 節把搖桿往下拉';
    if (!r.onGround) {
      const app = ['approach', 'final'].includes(st), rw = app ? Nav.runway(G.o.arr, atc.arrRwy) : null, d = rw ? Nav.dist(s, rw.thr) / Nav.NM : 99;
      if (!app && s.gear && r.aglFt > 100 && r.vs > 300) return '已經爬升，收起落架';
      if (!app && s.flaps > 0 && r.ias > s.type.flapMin[0] - 15) return '速度夠了，收襟翼';
      if (!app && r.aglFt > 800 && !s.ap.on) return '按 A/P 讓自動駕駛接手（或自己飛）';
      if (app) {
        if (d < (s.type.prop ? 5 : 7) && !s.gear) return '放下起落架';
        const fm = s.type.flapMax, fn = s.type.flapNames, L = fn.length - 1;
        if (s.type.prop) { if (d < 8 && s.flaps < L && r.ias < fm[L] - 3) return '放襟翼 ' + fn[L]; if (d < 14 && s.flaps < 1 && r.ias < fm[1] - 3) return '放襟翼 ' + fn[1]; } else
        if (d < 7 && s.flaps < 3 && r.ias < fm[3] + 5) return `放襟翼 ${fn[3]}，再到 ${fn[4]}`;
        if (!s.type.prop && d < 7 && s.flaps === 3 && r.ias < fm[4] - 2) return '放襟翼 ' + fn[4];
        if (!s.type.prop && d < 12 && s.flaps < 2 && r.ias < fm[2] - 1) return '放襟翼 ' + fn[2];
        if (!s.type.prop && d < 18 && s.flaps < 1 && r.ias < fm[1] - 3) return '放襟翼 ' + fn[1];
        if (d < 10 && !s.spoilArm && !s.spoiler) return '按 SPOILERS 選 A 預位（落地自動展開）';
      }
    }
    if (st === 'taxiin' || st === 'done') return null;
    return null;
  }

  function grade(td) {
    const jet = G.jet;
    const score = 100 - Math.max(0, Math.abs(td.fpm) - (jet ? 220 : 120)) * (jet ? 0.12 : 0.15) - td.offCentre * (jet ? 1.5 : 2) - td.drift * 2
      - Math.max(0, td.ias - (jet ? 150 : 70)) * (jet ? 1 : 1.5) - (td.onRwy ? 0 : 50) - (td.tail ? 25 : 0);
    return Math.round(clamp(score, 0, 100));
  }
  function finish(crash) {
    if (!G || G.over) return;
    G.over = true; closePop(); $('full').style.display = 'none';
    const lastTd = G.landings[G.landings.length - 1], v = G.atc.violations;
    const total = !crash && lastTd ? Math.max(0, grade(lastTd) - v.length * 6) : null;
    const mins = Math.round(G.t / 60 + (G.carryMin || 0));
    logbook.push({ date: new Date().toLocaleDateString('zh-TW'), title: G.exam ? G.exam.title : G.lesson ? `第 ${G.lesson.def.id} 課` : G.jet ? `${G.o.dep}→${G.o.arr}` : '松山教練', mins, score: total, viol: v.length, crash: !!crash });
    store.set('cleared.log', logbook.slice(-200));
    const lines = [];
    if (crash) lines.push(crash);
    lines.push(`飛行時間 ${mins} 分鐘`);
    // 飛行時數：要落地、沒墜毀才記進執照用的時數
    if (!crash && lastTd && mins > 0) {
      const xc = !!G.jet && !G.lesson && G.o.dep !== G.o.arr && !['approach', 'short'].includes(G.o.start);
      Career.addFlight(career, { mins, xc, night: G.env.tod === 'night', inst: G.env.sky !== 'clear' });
      store.set('cleared.career', career);
      lines.push(`記入飛行時數：總計 ${Career.hText(career.hrs.total)} 小時`);
    }
    if (G.lesson) lines.push(G.lesson.over ? `第 ${G.lesson.def.id} 課「${G.lesson.def.title}」完成。教官提醒了 ${G.lesson.warnings} 次。` : `第 ${G.lesson.def.id} 課還沒完成（${G.lesson.step + 1}/${G.lesson.total}）。`);
    G.landings.forEach((td, i) => lines.push(`第 ${i + 1} 次落地：${grade(td)} 分（下沉率 ${Math.abs(td.fpm)} fpm、空速 ${td.ias} 節、偏中線 ${td.offCentre} 公尺${td.tail ? '、機尾擦地' : ''}）`));
    if (G.exam) {
      const i = Career.EXAMS.indexOf(G.exam), ok = total !== null && total >= G.exam.pass.score && v.length <= G.exam.pass.viol;
      if (G.exam.typeGroup) {
        if (ok && !career.types.includes(G.exam.typeGroup)) { career.types.push(G.exam.typeGroup); store.set('cleared.career', career); }
        lines.push(ok ? `王考官：「通過。你現在持有 ${Career.GROUPS[G.exam.typeGroup][0]} 的機型檢定。」` : `王考官：「這次不算通過（及格要 ${G.exam.pass.score} 分、違規不超過 ${G.exam.pass.viol} 項）。」`);
      } else {
      // 這張執照的時數條件沒到，考過也不發證（從「生涯」進來本來就擋住了，這裡是保險）
      const ready = i === career.lv && Career.status(career, Object.keys(lessonLog).length).ready;
      if (ok && career.lv === i && ready) { career.lv = i + 1; store.set('cleared.career', career); }
      lines.push(ok ? `王考官：「通過。恭喜，從今天起你是${Career.TITLES[i + 1]}。」` : `王考官：「這次不算通過（及格要 ${G.exam.pass.score} 分、違規不超過 ${G.exam.pass.viol} 項）。回去練一練，隨時可以再考。」`);
      }
    }
    let jobDone = false;
    if (G.o.job && airUI.state() && airUI.state().job) {
      // 公司任務：結算運費、油錢、機體磨耗；沒落地就離場算取消
      const S = airUI.state(), landed = !!lastTd || !!crash;
      if (landed) {
        const lift = G.lifted || (G.load ? { pax: Math.round(G.load.boarded), cargo: Math.round(G.load.stowed) } : null), r = Airline.settle(S, { minutes: mins, burnedKg: G.burned || 0, score: total, fpm: lastTd ? lastTd.fpm : 0, violations: v.length, crash: !!crash, startMode: G.o.start, level: G.o.level, captain: !!licence(G.o.plane).captain, pax: Math.min(G.o.job.pax, lift ? lift.pax : G.o.job.pax), cargo: Math.min(G.o.job.cargo, lift ? lift.cargo : G.o.job.cargo) });
        lines.push('——— 公司結算 ———', ...r.lines, `這趟淨利 ${AirlineUI.money(r.net)}，公司現金 ${AirlineUI.money(S.cash)}`); jobDone = true;
      } else { Airline.cancel(S); lines.push('沒有落地，任務取消（沒有收入，飛機留在原機場）。'); }
      airUI.save(); jobMode = false;
    }
    lines.push(v.length ? '違規與偏差：' : '沒有違規紀錄。');
    v.forEach(x => lines.push('・' + x.zh));
    if (total !== null) lines.push(`總評：${total} 分，${total >= 75 && !v.length ? '合格' : total >= 70 ? '尚可' : '需要再練習'}`);
    modal('end', el('h1', null, crash ? '飛行事故' : '飛行講評'), ...lines.map(t => el('p', null, t)),
      el('div', { className: 'btnrow' }, btn('回主選單', home, 'go'), G.o.job ? btn('回公司', () => { home(); show('air'); airUI.open(); }, 'go') : null, btn('看重播', startReplay), btn('再飛一次', () => { $('end').style.display = 'none'; start(G.exam || (G.lesson && G.lesson.def)); }), G.lesson ? btn('課程清單', () => { home(); showLessons(); }) : G.exam ? btn('生涯', () => { home(); showCareer(); }) : null, crash ? null : btn('繼續看看', () => { $('end').style.display = 'none'; })));
  }

  // ---- 模擬一步 ----
  function simulate(dt, ctl) {
    const s = G.s, atc = G.atc, st = atc.stage;
    s.aileron = ctl.ax; s.elevator = ctl.ay; s.rudder = ctl.rud;
    if (G.autoTaxi && atc.route && s.onGround && !s.push) {
      if (atc.hold) { s.throttle = 0; s.brake = true; }
      else if (Math.hypot(s.v.x, s.v.y) < 20 && !(s.ap.on && st === 'rollout' && Math.hypot(s.v.x, s.v.y) > 12)) Flight.autoTaxi(s, atc.route, dt);
    }
    if (G.startAt !== null && G.t > G.startAt) {
      const en = s.engine;
      if (!en.eng2) { en.eng2 = true; G.startAt = G.t + 9; } else { en.eng1 = true; G.startAt = null; toast('兩具引擎啟動完成', 2); }
      en.running = true;
    }
    localWeather();
    for (const e of Systems.update(s, dt, { sky: G.env.sky, oat: G.wx.oat, antiIce: G.sw.ice, gpu: false, load: G.load, traffic: G.atc.traffic, tcas: G.jet && G.sw.tcas, windshear: G.o.events !== 0 && (G.env.sky === 'rain' || G.o.wx === 'windy'), ias: G.lastIas })) toast(e.text, 3.5);
    if (G.jet) { const up = Engines.update(s, dt); if (up) toast(`引擎 ${up.slice(3)} 啟動完成（N2 ${Engines.IDLE}%）`, 2); }
    const wind = gusty();
    Flight.step(s, dt / 2, wind); Flight.step(s, dt / 2, wind);
    const r = Flight.read(s, wind);
    G.lastIas = r.ias;
    if (!s.crashed) {
      const spanOf = a => (Flight.TYPES[a.type] || {}).span || 30;
      const hit = Collide.check({ e: s.e, n: s.n, h: s.h, hdg: Flight.attitude(s).hdg, gs: Math.hypot(s.v.x, s.v.y), onGround: s.onGround, span: s.type.span || 11, length: s.type.length || 8 }, atc.traffic, spanOf, !!s.push);
      if (hit && hit.crash) s.crashed = hit.crash;
      else if (hit && hit.off) {
        const gs = Math.hypot(s.v.x, s.v.y), slow = Math.max(0, 1 - 0.3 * dt);
        s.v.x *= slow; s.v.y *= slow;
        if (gs > 40) s.crashed = '高速衝出鋪面，起落架折斷';
        else if (!(G.t < G.grassWarn)) { G.grassWarn = G.t + 8; toast('偏出鋪面了！回到滑行道', 3); }
      }
    }
    if (!G.quiet) atc.update(dt, r, !!(window.speechSynthesis && speechSynthesis.speaking) && G.accel === 1);
    G.t += dt;
    if (G.o.job) {
      if (G.lastFuel !== undefined && s.fuel < G.lastFuel) G.burned = (G.burned || 0) + G.lastFuel - s.fuel; G.lastFuel = s.fuel;
      if (!s.onGround && !G.lifted && G.load) G.lifted = { pax: Math.round(G.load.boarded), cargo: Math.round(G.load.stowed) };   // 離地那一刻機上真正載了多少
    }
    if (s.touchdown && s.touchdown.t > G.lastTd) {
      G.lastTd = s.touchdown.t;
      if (atc.stage === 'lineup' || (atc.stage === 'takeoff' && !atc.cleared)) return r;
      G.landings.push(s.touchdown);
      atc.touchdown(s.touchdown);
      if (prefs.buzz !== false) pad.buzz(120, Math.min(1, 0.3 + Math.abs((s.touchdown && s.touchdown.fpm) || 0) / 600));
      const heavy = Systems.touchdown(s, s.touchdown); if (heavy && heavy.crash) s.crashed = heavy.crash; else if (heavy) setTimeout(() => toast(heavy.text, 5), 4500);
      toast(`落地 ${grade(s.touchdown)} 分 · 下沉率 ${Math.abs(s.touchdown.fpm)} fpm`, 4);
      if (G.jet) { s.throttle = 0; s.ap.athr = false; if (!G.real) { s.spoiler = 1; s.brake = true; s.reverse = true; s.rev = 1; } else toast('油門往下拉進 REV 區開反推', 3); G.rollout = true; }
    }
    // 滑跑減速後收掉反推、自動駕駛與煞車
    if (G.rollout && s.onGround) {
      const kt = Math.hypot(s.v.x, s.v.y) * 1.944;
      // 簡易模式自動收反推；擬真模式到 60 節提醒收到反推慢車
      if (kt < 60 && s.reverse) { if (!G.real) s.reverse = false; else if (s.rev > 0.1 && !G.calls.s60) { G.calls.s60 = true; say('sixty knots', 0.75, 1.15); toast('60 節：反推收到 IDLE', 2.5); } }
      if (kt < 45) s.ap.on = false;
      if (kt < 30) { G.rollout = false; if (!G.real) { s.brake = false; G.autoTaxi = true; } }
    }
    if (atc.stage === 'vacated' || atc.stage === 'taxiin') { if (!G.real && G.jet) { s.spoiler = 0; s.spoilArm = false; s.flaps = 0; } G.ils = null; s.ap.app = null; s.ap.gs = false; s.ap.on = false; }
    return r;
  }

  // ---- 震動：滑行的路面、觸地那一下、亂流、失速抖動 ----
  function motion(dt) {
    const s = G.s, gs = Math.hypot(s.v.x, s.v.y), sky = G.env.sky;
    const m = G.motion || (G.motion = { ground: s.onGround, vz: 0, jolt: 0, t: 0, run: 0, bump: 0 });
    m.t += dt;
    if (s.onGround && !m.ground) m.jolt = Math.min(0.03, 0.005 + Math.max(0, -m.vz) * 0.006);
    m.ground = s.onGround; m.vz = s.v.z; m.jolt *= Math.exp(-4 * dt);
    let a = 0;
    if (s.onGround) {
      a = Math.min(1, gs / 75) * 0.0022 + (s.reverse && gs > 25 ? 0.003 : 0);
      // 跑道和滑行道的接縫
      m.run += gs * dt; if (gs > 3 && m.run > 40) { m.run = 0; m.bump = 0.0012 + Math.min(1, gs / 75) * 0.002; }
    } else {
      if ((sky === 'cloud' && s.h > 750 && s.h < 1150) || (sky === 'rain' && s.h > 500 && s.h < 1600)) a += 0.004;
      else if (sky === 'rain' && s.h < 500) a += 0.0022;
      if (G.wx.wind.kt >= 12 && s.h < 600) a += 0.0028;
      a += (s.stall ? 0.009 : 0) + (+s.spoiler || 0) * 0.0018;
    }
    m.bump *= Math.exp(-10 * dt);
    const t = m.t, n = (f, p) => Math.sin(t * f + p) * 0.6 + Math.sin(t * f * 2.17 + p * 3) * 0.4;
    const k = prefs.shake === false ? 0 : 1, j = m.jolt * Math.cos(t * 22);
    return { pitch: k * (a * n(23, 0) + m.bump + j), yaw: k * a * 0.5 * n(17, 2), roll: k * a * 0.8 * n(13, 4), y: k * (a * n(29, 1) + m.bump * 1.5 + j) * 0.5 };
  }

  // 下雨和強風時有陣風
  // 依目前位置決定風、氣溫、氣壓（出發地 → 目的地，越高越接近高空西風）
  function localWeather() {
    const s = G.s, w = G.wx, o = G.o;
    const a = Nav.airports[G.jet ? o.dep : 'RCSS'], b = Nav.airports[G.jet ? o.arr : 'RCSS'];
    const d1 = Nav.dist(s, a.center), d2 = Nav.dist(s, b.center), k = a === b ? 0 : d1 / (d1 + d2 || 1);
    G.near = (k < 0.5 ? a : b).icao;
    G.windNow = Atmos.wind(w.wind, w.arr || w.wind, w.upper || w.wind, k, s.h, Nav.ll(s));
    const lerp = (x, y) => x + ((y === undefined ? x : y) - x) * k;
    const d = Takeoff.density({ oat: lerp(w.oat, w.arrOat), qnh: lerp(w.qnh, w.arrQnh), elev: Atmos.elevation(G.near) * 0.3048 * Math.max(0, 1 - s.h / 900) });
    s.rhoK = d.air / 1.225; s.thrK = d.thr / 1.225;
  }
  function gusty() {
    const w = (G.windNow || G.wx.wind), amp = G.env.sky === 'rain' ? 5 : G.o.wx === 'windy' ? 4 : 0;
    if (!amp) return w;
    const t = G.t, a = Math.sin(t * 0.9) * 0.5 + Math.sin(t * 2.3 + 1) * 0.3 + Math.sin(t * 0.31 + 2) * 0.6;
    return { from: (w.from + a * 9 + 360) % 360, kt: Math.max(0, w.kt + a * amp) };
  }

  // ---- 駕駛艙儀表要的資料 ----
  function cockpitData(r, dt, turnRate) {
    const s = G.s, atc = G.atc, ap = s.ap, e = s.engine, jet = G.jet, as = atc.assigned, airbus = s.type.maker === 'airbus';
    const bug = as.hdg !== undefined ? as.hdg : ap.on && ap.lat === 'HDG' ? ap.hdg : null;
    const d = {
      type: jet ? s.type.id : 'trainer', prop: !!s.type.prop, eng: [e.eng1, e.eng2], aspect: W / H, power: !!(e.master && (!jet || e.avionics)), light: Math.min(1, (G.light === undefined ? 1 : G.light) + (G.lights && G.lights.cockpit ? 0.35 : 0) + (G.lights && G.lights.dome ? 0.3 : 0)),
      ias: r.ias, alt: Atmos.indicated(r.altFt, G.near), vs: r.vs, hdg: r.hdg, track: r.track, pitch: r.pitch, bank: r.bank, beta: r.beta, gs: r.gs, tas: r.tas, mach: r.mach, agl: r.aglFt, onGround: r.onGround,
      e: s.e, n: s.n, h: s.h, qnh: atc.qnh, wind: G.windNow || G.wx.wind, bug, turnRate, rpm: s.rpm, throttle: s.throttle, aileron: s.aileron, elevator: s.elevator,
      clock: (G.clock0 || 8 * 3600) + G.t, stall: r.stall, overspeed: r.overspeed, freq: atc.freqInfo().freq, squawk: G.sq
    };
    if (!jet) return d;
    const T = s.type, fi = Math.max(0, T.flaps.indexOf(s.flaps)), tgtAlt = ap.on ? ap.alt : as.alt || null, tgtSpd = ap.athr ? Math.round(ap.target || as.spd || 0) || null : as.spd || null;
    G.gearPos = G.gearPos === undefined ? +s.gear : G.gearPos + clamp(+s.gear - G.gearPos, -dt / 6, dt / 6);
    let ils = null;
    if (ap.app && !r.onGround) { const c = Nav.rwc(ap.app, s), dist = -c.along; if (dist > 0) ils = { loc: -Math.atan2(c.cross, dist + 2000) * 180 / Math.PI / 1.2, gs: -(Math.atan2(s.h, dist + 300) * 180 / Math.PI - 3) / 0.35, rwy: ap.app.id }; }
    // 飛行模式顯示
    const climbing = tgtAlt && r.altFt < tgtAlt - 250, descending = tgtAlt && r.altFt > tgtAlt + 250, roll = atc.stage === 'takeoff' && r.onGround;
    const modes = {
      thr: roll ? (airbus ? 'MAN TOGA' : 'TO/GA') : !ap.athr ? '' : climbing ? (airbus ? 'THR CLB' : 'THR REF') : descending ? (airbus ? 'THR IDLE' : 'HOLD') : (airbus ? 'SPEED' : 'SPD'),
      vert: roll ? (airbus ? 'SRS' : 'TO/GA') : !ap.on ? '' : ap.lat === 'APP' && ap.gs ? 'G/S' : climbing ? (airbus ? 'OP CLB' : 'FLCH') : descending ? (airbus ? 'OP DES' : 'FLCH') : 'ALT',
      vert2: ap.on && ap.lat === 'APP' && !ap.gs ? 'G/S' : '',
      lat: roll ? (airbus ? 'RWY' : 'TO/GA') : !ap.on ? '' : ap.lat === 'APP' ? 'LOC' : ap.lat === 'NAV' ? (airbus ? 'NAV' : 'LNAV') : (airbus ? 'HDG' : 'HDG SEL'),
      ap: ap.on, athr: ap.athr
    };
    // 手飛時的飛行指引
    let fd = null;
    if (!r.onGround) {
      const wantVs = tgtAlt ? clamp((tgtAlt - r.altFt) * 4, -1500, 2200) : r.vs, hdgT = bug !== null ? bug : r.hdg;
      fd = ap.on ? { pitch: r.pitch, bank: r.bank } : { pitch: r.pitch + clamp((wantVs - r.vs) / 250, -7, 7), bank: clamp(((hdgT - r.hdg + 540) % 360) - 180, -25, 25) };
    }
    const run = on => on ? s.rpm : 0, quad = !!T.quad, four = a => quad ? [a[0], a[0], a[1], a[1]] : a, n1 = four([run(e.eng1), run(e.eng2)]), hot = T.engine ? T.engine.egt : 900;
    return Object.assign(d, {
      std: r.altFt > 11000, tgtSpd, tgtAlt, altSel: ap.alt, hdgSel: ap.hdg, ap: { on: ap.on, athr: ap.athr, lat: ap.lat }, modes, fd, ils,
      vr: s.vr || T.vr, vmax: s.gear && !r.onGround ? Math.min(T.vle, T.flapMax[fi]) : T.flapMax[fi], vmin: r.onGround ? null : T.flapMin[fi] - 8,
      plan: atc.nav.plan, wp: atc.nav.wp, runway: Nav.runway(G.o.arr, atc.arrRwy), traffic: atc.traffic,
      n1, egt: n1.map(v => v ? 430 + (hot - 430) * Math.pow(s.power || 0, 0.8) : 25), ff: four((s.ff || [0, 0]).map(f => Math.round(f * 3600 / (quad ? 2 : 1) / 10) * 10)), eng: [e.eng1, e.eng2], apu: e.apu, beacon: e.beacon,
      fuel: s.fuel, mass: s.mass, trim: s.trim, apMode: ap.lat, flapIdx: fi, flapN: T.flaps.length, flapDeg: T.flapDeg[fi], flapName: T.flapNames[fi], gear: s.gear, gearPos: G.gearPos, spoiler: !!s.spoiler, spoilArm: s.spoilArm, brake: s.brake, reverse: s.reverse && r.onGround, rev: s.rev, revPos: s.revPos,
      gearWarn: !s.gear && r.aglFt < 800 && r.vs < -300 && fi >= 2
    });
  }

  // ---- 主迴圈 ----
  const pad = Pad.create();
  const PAD_DO = {
    brake: () => $('bBrake').click(), gear: () => $('bGear').click(), spoiler: () => $('bSpoil').click(), view: () => $('bView').click(),
    flapsUp: () => stepFlaps(-1), flapsDown: () => stepFlaps(1), pause: () => (G.paused ? resume() : pause()),
    center: () => { world.orbit.yaw = 0; world.orbit.pitch = 0.16; world.orbit.dist = 1; }, trimUp: () => trim(1), trimDown: () => trim(-1)
  };
  let last = performance.now(), slow = 0, prevHdg = 0, turnRate = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('msg').style.display = 'none'; }
    if (!G || $('game').style.display !== 'block') return;
    const gp = pad.poll();
    if (gp && !G.over && !G.replay) for (const a of gp.pressed) if (a === 'pause' || !G.paused) PAD_DO[a]();
    if (G.replay) return replayFrame(dt);
    if (G.paused) return;
    const s = G.s, atc = G.atc, k = input.keys;
    let r;
    if (!G.over) {
      let ax = input.x, ay = input.y, rud = input.rud;
      if (k.has('arrowleft')) ax = -0.7; if (k.has('arrowright')) ax = 0.7;
      if (k.has('arrowdown')) ay = 0.8; if (k.has('arrowup')) ay = -0.8;
      if (k.has('a')) rud = -0.8; if (k.has('d')) rud = 0.8;
      if (gp) {
        if (gp.x || gp.y) { ax = gp.x; ay = gp.y; }
        if (gp.rud) rud = gp.rud;
        if (Math.abs(gp.throttle) > 0.08) { manual(); setLever(clamp(leverOf(s) + gp.throttle * 0.6 * dt, -1, 1)); }
      }
      const sens = prefs.sens || 1; ax = clamp(ax * sens, -1, 1); ay = clamp(ay * sens, -1, 1);
      if (G.walk) {
        // 下機走動：搖桿走路，拖曳轉頭
        const w = G.walk;
        w.h = w.h0 - world.orbit.yaw * 57.3; w.p = clamp(0.16 - world.orbit.pitch + 0.05, -0.9, 1.1);
        const fwd = -ay * 5 * dt, side = ax * 5 * dt;
        if (fwd || side) {
          let q = Nav.off(Nav.off(w, w.h, fwd), w.h + 90, side);
          if (Nav.dist(q, s) < 220) { w.e = q.e; w.n = q.n; }
        }
        ax = ay = rud = 0;
      }
      if (k.has('w') || k.has('s')) { const d = (k.has('w') ? 0.6 : -0.6) * dt; setLever(clamp(leverOf(s) + d + (s.reverse && d > 0 && leverOf(s) > -0.1 ? 0.1 : !s.reverse && d < 0 && s.throttle <= 0 && s.onGround ? -0.09 : 0), -1, 1)); }
      // 自動駕駛：要「用力推住搖桿」一小段時間才解除（照現實，要有明確動作；手指碰到、輕點都不會）。也可以直接按 A/P 鈕關掉
      const push = s.ap.on && !s.onGround ? Math.hypot(ax, ay) : 0;
      G.apPush = push > 0.7 ? (G.apPush || 0) + dt : Math.max(0, (G.apPush || 0) - dt * 2);
      if (push > 0.3 && G.apPush < 0.2 && !G.apHinted) { G.apHinted = true; toast('自動駕駛開著：推住搖桿約半秒可解除，或按 A/P 鈕', 3); }
      if (G.apPush >= 0.6) { G.apPush = 0; s.ap.on = false; s.gammaRef = Math.atan2(s.v.z, Math.hypot(s.v.x, s.v.y)); toast('自動駕駛解除，你來飛', 2); setAccel(1); }
      // 有重要事情時回到原速
      if (G.accel > 1 && (s.onGround || atc.pending || (atc.nextInfo && atc.nextInfo()) || ['final', 'takeoff'].includes(atc.stage) || s.stall || (G.jet && !s.ap.on))) setAccel(1);
      for (let i = 0; i < G.accel && !G.over; i++) {
        r = simulate(dt, { ax, ay, rud });
        G.rec.record(dt, s, atc.traffic, Panels.lightsNow(G));
        if (s.crashed) finish(s.crashed);
        if (G.accel > 1 && atc.pending) break;
      }
      $('stickKnob').style.transform = `translate(${input.x * 40}px, ${input.y * 40}px)`;
      longHaul(G.s);
      $('rudKnob').style.left = 50 + (G.autoTaxi ? s.rudder : rud) * 33 + '%';
      if (atc.squawk && !G.sqTouched && !G.real) G.sq = atc.squawk;
      // 進場高度報讀
      if (G.jet && !r.onGround && r.vs < -100) for (const h of [1000, 500, 100, 50, 40, 30, 20, 10]) if (G.agl > h && r.aglFt <= h) say(h === 1000 ? 'one thousand' : h === 500 ? 'five hundred' : h === 100 ? 'one hundred' : h === 20 && s.type.maker === 'airbus' && s.throttle > 0.02 ? 'retard, retard' : String(h), 0.7, 1.2);
      G.agl = r.aglFt;
      if (G.jet) {
        const call = (key, text) => { if (!G.calls[key]) { G.calls[key] = true; say(text, 0.75, 1.15); toast(text, 1.2); } };
        if (atc.stage === 'takeoff' && r.onGround) {
          if (r.ias > 80) call('s80', 'eighty knots');
          if (r.ias >= s.type.v1) call('v1', 'V one');
          if (r.ias >= (s.vr || s.type.vr)) call('vr', 'rotate');
        }
        // 落地後：擾流板、反推、減速
        if (!r.onGround && r.vs < -100 && r.aglFt < 200) G.calls.flare = true;
        if (r.onGround && G.calls.flare && r.ias > 70) {
          G.calls.landed = true;
          if (+s.spoiler > 0.5) call('spl', 'spoilers'); if (s.revPos > 0.9) call('rev', 'reverse green');
        }
        if (r.onGround && G.calls.landed && r.ias < 72) call('s70', 'seventy knots');
        if (!r.onGround && atc.stage !== 'final' && r.vs > 300 && r.aglFt > 30 && r.aglFt < 400 && G.calls.vr) call('pos', 'positive climb');
        if (atc.stage === 'final' && r.vs < -100 && r.aglFt < 300) call('min', 'minimums');
        if (atc.stage === 'goaround') G.calls.min = false;
        // 近地警告
        G.gpwsT = (G.gpwsT || 0) - dt;
        if (!r.onGround && G.gpwsT <= 0) {
          const sink = -r.vs, limit = 1000 + r.aglFt * 1.2, landing = atc.stage !== 'takeoff' && r.vs < -100;
          const warn = r.aglFt < 2500 && sink > limit * 1.6 ? 'pull up, pull up' : r.aglFt < 2500 && r.aglFt > 30 && sink > limit ? 'sink rate'
            : landing && !s.gear && r.aglFt < 500 ? 'too low, gear' : landing && s.gear && r.aglFt < 250 && r.aglFt > 60 && s.flaps < s.type.flaps[s.type.flaps.length - 2] ? 'too low, flaps'
            : Math.abs(r.bank) > 35 ? 'bank angle, bank angle' : null;
          if (warn) { G.gpwsT = 3.5; say(warn, 0.7, 1.15); toast(warn.toUpperCase(), 1.5); }
        }
      }
    }
    r = r || Flight.read(s, G.windNow || G.wx.wind);
    // 上下客貨、加油、放油、地勤回報
    Panels.loading(G, world.ground, dt * G.accel);
    if (G.dump) { if (s.onGround || s.mass <= s.type.mlw) { G.dump = false; toast('放油結束', 2.5); } else s.fuel = Math.max(0, s.fuel - 40 * dt * G.accel); }
    const msg = world.ground.message(); if (msg) toast(msg, 4);
    for (const f of G.failQueue || []) {
      if (s.onGround || f.done) continue;
      if (f.at === null) f.at = G.t + 40 + Math.random() * 240;
      if (G.t >= f.at) { f.done = true; Pause.fail(G, f.id, true); Sound.play('apOff'); }
    }
    const warn = warnText(s); $('bWarn').style.display = warn ? '' : 'none'; if (warn) $('bWarn').textContent = '⚠ ' + warn;
    if (G.view === 'walk' && (!s.onGround || Math.hypot(s.v.x, s.v.y) > 0.5)) setView('chase');
    if (G.real && s.type.prop && s.ap.on && s.ap.app && !r.onGround && r.aglFt < 200) { s.ap.on = false; s.ap.athr = false; toast('ATR 沒有自動落地：自動駕駛脫開，手動落地', 4); }
    if (G.lesson && !G.over) {
      lessonTick(r, dt);
      if (G.coachBack > 0 && (G.coachBack -= dt) <= 0) { $('coachText').textContent = G.lesson.text(); $('coach').classList.remove('warn'); }
    }

    const d = ((r.hdg - prevHdg + 540) % 360) - 180; prevHdg = r.hdg;
    if (dt > 0) turnRate += (clamp(d / dt / G.accel, -20, 20) - turnRate) * Math.min(1, dt * 3);
    // 地勤、空橋要知道現在在哪個階段、用哪個機位
    const ops = G.jet
      ? { id: G.id, jet: true, type: G.o.plane, stage: atc.stage, dep: G.o.dep, arr: G.o.arr, depStand: atc.depStand, arrStand: atc.arrStand, gateStart: G.o.start === 'gate', route: atc.route }
      : { id: G.id, jet: false, type: 'trainer', stage: atc.stage, dep: 'RCSS', arr: 'RCSS', depStand: atc.stand, arrStand: atc.stand, gateStart: G.o.tstart === 'apron', route: atc.route };
    world.render(s, { ops, wind: G.windNow, season: G.season, shadows: prefs.shadow !== false, belt: !!G.sw.seat || s.h < 3000, view: G.view, livery: Hangar.colorOf(G.o.livery), walk: G.walk, lights: Panels.lightsNow(G), shake: motion(Math.min(dt, 0.05)), env: G.env, traffic: atc.traffic, route: atc.route, cockpit: G.view === 'cockpit' ? cockpitData(r, dt, turnRate) : null }, dt);

    const as = atc.assigned, ap = s.ap;
    const target = G.jet && atc.nav.plan[atc.nav.wp];
    const fix = as.direct && (G.jet ? atc.nav.plan.find(w => w.name === as.direct) : Airport.POINTS[as.direct]);
    const bug = fix ? Nav.brg(r, fix) : as.hdg !== undefined ? as.hdg : ap.on && ap.lat === 'HDG' ? ap.hdg : target && !r.onGround ? Nav.brg(r, target) : null;
    let ils = null;
    if (G.jet && ap.app && !r.onGround) {
      const c = Nav.rwc(ap.app, s), dist = -c.along;
      if (dist > 0) ils = { loc: -Math.atan2(c.cross, dist + 2000) * 180 / Math.PI / 1.2, gs: -(Math.atan2(s.h, dist + 300) * 180 / Math.PI - 3) / 0.35, rwy: ap.app.id };
    }
    if (G.view === 'cockpit' || G.view === 'cabin' || G.view === 'walk' || !G.ui.hud || $('game').classList.contains('clean')) hud.clearRect(0, 0, W, H); else Hud.draw(hud, W, H, {
      view: G.view, jet: G.jet, ias: r.ias, gs: r.gs, mach: r.mach, alt: Atmos.indicated(r.altFt, G.near), agl: r.aglFt, vs: r.vs, hdg: r.hdg, pitch: r.pitch, bank: r.bank, track: r.track, onGround: r.onGround,
      wind: G.windNow || G.wx.wind, bug, wp: target ? { name: target.name, nm: Nav.dist(r, target) / Nav.NM } : null, ils,
      tgtSpd: G.jet ? (ap.athr ? ap.target : as.spd) || null : null, tgtAlt: G.jet ? (ap.on ? ap.alt : as.alt) || null : as.alt || null,
      vr: G.jet ? s.vr || s.type.vr : null, stall: r.stall, overspeed: r.overspeed,
      modes: G.jet && (ap.on || ap.athr) ? `${ap.athr ? 'A/THR  ' : ''}${ap.on ? 'AP  ' + (ap.lat === 'APP' ? (ap.gs ? 'LOC G/S' : 'APPR') : ap.lat) : ''}` : null
    }, { l: 100, r: W - 100, t: 70, b: 46 });
    $('game').classList.toggle('cockpit', G.view === 'cockpit');

    if (!$('game').classList.contains('clean')) Overlay.draw(hud, W, H, { G, r, world, target, dt });
    // 通話字幕：停留 14 秒自動收起，也可以點一下字幕收掉；有新通話又會跳出來
    $('radio').style.visibility = G.ui.comms && !(G.radioAt !== undefined && G.t - G.radioAt > 14) ? '' : 'hidden';

    // 小地圖
    const ground = r.onGround;
    const ppm = ground ? [0.5, 0.2, 0.07][G.mini] : [0.004, 0.0014, 0.0004][G.mini];
    Chart.draw(mini, 108, 108, { cx: s.e, cn: s.n, ppm, rot: r.hdg, labels: ground, ...mapData() });

    const zone = G.jet ? REV_ZONE : 0, lever = leverOf(s);
    $('thr').classList.toggle('jet', G.jet);
    $('thr').classList.toggle('air', !s.onGround);
    $('thrKnob').style.top = (1 - (lever >= 0 ? zone + lever * (1 - zone) : zone * (1 + lever))) * ($('thr').clientHeight - 32) + 'px';
    $('thrKnob').classList.toggle('rev', s.reverse);
    $('thrKnob').innerHTML = s.reverse ? `REV<br>${s.rev < 0.05 ? 'IDLE' : Math.round(s.rev * 100) + '%'}` : `THR<br>${Math.round(s.throttle * 100)}%`;
    $('rudder').style.display = (G.rud === null ? r.onGround : G.rud) ? 'block' : 'none';
    const lit = (id, on) => { $(id).className = on ? 'on' : ''; };
    lit('bBrake', s.brake); lit('bGear', G.jet && s.gear); lit('bSpoil', !!s.spoiler || s.spoilArm); lit('bAP', ap.on); lit('bFlaps', s.flaps > 0);

    slow -= dt;
    if (slow <= 0) {
      slow = 0.25;
      $('bFlaps').innerHTML = `FLAPS<br>${s.flaps ? s.type.flapNames[s.type.flaps.indexOf(s.flaps)] : 'UP'}`;
      $('bBrake').innerHTML = `BRAKE<br>${!s.brake ? 'OFF' : r.gs < 1 ? 'PARKING' : 'ON'}`;
      $('abrk').style.display = G.jet && !G.over ? 'flex' : 'none';
      for (const b of $('abrk').querySelectorAll('button')) b.classList.toggle('on', +b.dataset.ab === (s.abrake || 0));
      $('bSpoil').innerHTML = `SPOILERS<br>${s.spoilArm ? 'ARM' : s.spoiler >= 0.99 ? 'FULL' : Math.round((s.spoiler || 0) * 3)}`;
      const f = atc.freqInfo(); $('comms').innerHTML = `COMMS.<small>${atc.pending ? '覆誦' : 'ATC'}<br>${f.freq}</small>`;
      $('comms').className = 'h' + (atc.pending || (atc.nextInfo && atc.nextInfo()) ? ' alert' : '');
      $('vWind').textContent = `${String(Math.round((G.windNow || G.wx.wind).from)).padStart(3, '0')}/${Math.round((G.windNow || G.wx.wind).kt)}kts${!r.onGround && r.altFt > 8000 ? `　GS ${Math.round(r.gs)}` : ''}`;
      $('windArrow').style.transform = `rotate(${Math.round((G.windNow || G.wx.wind).from + 180 - r.hdg)}deg)`;
      $('vIas').textContent = Math.round(r.ias) + ' kts';
      $('vAlt').textContent = (r.altFt >= 18000 ? 'FL' + Math.round(r.altFt / 100) : Math.round(Atmos.indicated(r.altFt, G.near)) + ' ft');
      $('vAgl').textContent = Math.max(0, Math.round(r.aglFt)) + ' ft';
      $('vFob').innerHTML = G.jet ? `${Math.round(s.fuel / s.type.fuelFull * 100)}%<br>${Math.round(s.fuel)} kg` : Math.round(s.fuel) + ' L';
      const tt = G.t + (G.carryMin || 0) * 60; // 含跳過的巡航時間
      $('vTime').textContent = `${Math.floor(tt / 3600)}:${String(Math.floor(tt / 60) % 60).padStart(2, '0')}`;
      // 一鍵回應按鈕
      const radioOk = s.engine.master && s.engine.avionics, opts = radioOk ? atc.options() : [];
      const quick = opts.find(o => (atc.pending && o.id === 'readback') || ['tune', 'checkin'].includes(o.id));
      $('bQuick').style.display = quick && !(G.real && quick.id === 'readback') ? '' : 'none';
      if (quick) { $('bQuick').dataset.id = quick.id; $('bQuick').textContent = quick.id === 'readback' ? '覆誦：' + quick.zh : quick.zh; }
      $('bTaxi').style.display = atc.route && r.onGround && !s.push && r.gs < 45 ? '' : 'none';
      $('bTaxi').className = G.autoTaxi ? 'on' : '';
      $('bTaxi').textContent = G.autoTaxi ? '自動滑行中' : '自動滑行';
      $('bToga').style.display = !r.onGround && (atc.stage === 'final' || (atc.stage === 'pattern' && r.aglFt < 700)) ? '' : 'none';
      const hint = !G.real && !G.over && !G.lesson && !G.exam ? coach(r) : null;
      $('hint').style.display = hint ? '' : 'none'; if (hint) $('hint').textContent = hint;
      if (popKind) drawPop();
      if ($('full').style.display === 'block') drawFull();
      if (s.stall && !s.onGround && toastT < 0.2) { toast('失速警告！推桿、加油門', 0.6); if (prefs.buzz !== false) pad.buzz(200, 0.9); }
      if (G.real && atc.squawk && atc.stage === 'holdshort' && G.sq !== atc.squawk && !G.sqWarned) { G.sqWarned = true; toast(`別忘了把應答機設成 ${atc.squawk}（系統裡）`, 5); }
    }
    Sound.update({
      enabled: prefs.sfx !== false, paused: G.paused || G.over, jet: G.jet, boeing: s.type.maker !== 'airbus', prop: !!s.type.prop, rpm2: s.rpm, inside: G.view === 'cockpit' || G.view === 'cabin',
      running: s.engine.running, rpm: s.rpm, throttle: s.throttle, reverse: s.reverse && s.onGround, ias: r.ias, gs: r.gs, vs: r.vs, alt: r.altFt, onGround: r.onGround,
      gear: s.gear, flaps: s.flaps, spoiler: s.spoiler, stall: r.stall, overspeed: r.overspeed, ap: s.ap.on, tgtAlt: (s.ap.on ? s.ap.alt : atc.assigned.alt) || null,
      radio: !!(atc.current && s.engine.avionics), rain: G.env.sky === 'rain' && s.h < 1600
    }, dt);
  }

  $('game').addEventListener('pointerdown', e => { if (e.target.closest('button')) Sound.play('click'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) Sound.reset(); });
  addEventListener('resize', layout);
  layout();
  home();
  requestAnimationFrame(frame);
})();
