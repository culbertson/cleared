// 航空公司畫面：創立、總覽、任務板、機隊、市場、員工、財務。邏輯在 airline.js，這裡只管畫面和按鈕。
(function (g) {
  const A = g.Airline, Nav = g.Nav;
  const CSS = `
  #air { display: none; flex-direction: column; overflow: hidden; background: #1a222b; }
  .al-top { display: flex; align-items: center; gap: 12px; padding: calc(6px + var(--sat)) calc(12px + var(--sar)) 6px calc(12px + var(--sal)); background: linear-gradient(#27323d, #202932); border-bottom: 1px solid var(--line); flex: 0 0 auto; }
  .al-top .nm { font-size: 17px; font-style: italic; font-weight: 500; white-space: nowrap; } .al-top .nm small { color: #8fb6cc; font-style: normal; font-size: 11px; margin-left: 6px; }
  .al-top .kv { display: flex; gap: 14px; margin-left: auto; font-size: 12px; } .al-top .kv div { text-align: right; } .al-top .kv span { display: block; color: #8fb6cc; font-size: 10px; } .al-top .kv b { font-size: 15px; font-weight: 500; }
  .al-top .neg { color: #ff7b6b; }
  .al-body { flex: 1; min-height: 0; display: flex; }
  .al-tabs { display: flex; flex-direction: column; gap: 3px; width: 86px; padding: 6px 4px 6px calc(8px + var(--sal)); flex: 0 0 auto; overflow: auto; }
  .al-tabs button { padding: 9px 4px; font-size: 13px; border-radius: 4px; background: rgba(62, 76, 90, .56); border: 1px solid transparent; }
  .al-tabs button.on { background: var(--cyan); border-color: var(--cyan2); }
  .al-main { flex: 1; min-width: 0; overflow: auto; touch-action: pan-y; padding: 8px calc(12px + var(--sar)) 10px 8px; -webkit-overflow-scrolling: touch; }
  .al-bot { flex: 0 0 auto; padding: 5px calc(12px + var(--sar)) calc(5px + var(--sab)) calc(12px + var(--sal)); border-top: 1px solid var(--line); display: flex; gap: 8px; align-items: center; background: #202932; }
  .al-bot button { padding: 8px 16px; } .al-bot .msg { flex: 1; font-size: 12px; color: #ffd57a; min-height: 16px; }
  .al-h { margin: 10px 0 6px; font-size: 14px; font-weight: 500; color: #9fd4ee; } .al-h:first-child { margin-top: 0; }
  .al-card { background: rgba(62, 76, 90, .5); border: 1px solid rgba(255,255,255,.08); border-radius: 5px; padding: 8px 10px; margin-bottom: 6px; display: flex; gap: 10px; align-items: center; }
  .al-card .gr { flex: 1; min-width: 0; } .al-card .gr b { font-weight: 500; font-size: 14px; } .al-card .gr small { display: block; color: #a9c3d3; font-size: 11px; margin-top: 2px; }
  .al-card .acts { display: flex; gap: 5px; flex: 0 0 auto; flex-wrap: wrap; justify-content: flex-end; max-width: 55%; }
  .al-card button, .al-chip, .al-form button { padding: 6px 10px; font-size: 12px; }
  .al-card button.go, .al-form button.go { background: #1b8a3a; border-color: #35e84a; } .al-card button.buy { background: var(--cyan); }
  .al-card button:disabled { opacity: .4; }
  .al-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
  .al-stat { background: rgba(62, 76, 90, .5); border-radius: 5px; padding: 7px 10px; } .al-stat span { display: block; color: #8fb6cc; font-size: 10px; } .al-stat b { font-size: 16px; font-weight: 500; }
  .al-bar { height: 6px; background: rgba(255,255,255,.14); border-radius: 3px; overflow: hidden; margin-top: 4px; } .al-bar i { display: block; height: 100%; background: #35e84a; } .al-bar i.mid { background: #ffc83d; } .al-bar i.low { background: #ff6b5a; }
  .al-chips { display: flex; gap: 5px; flex-wrap: wrap; margin-bottom: 8px; } .al-chip { background: rgba(62, 76, 90, .7); border-radius: 14px; } .al-chip.on { background: var(--cyan); border-color: var(--cyan2); }
  .al-tag { display: inline-block; padding: 0 6px; margin-right: 5px; border-radius: 8px; font-size: 10px; background: #36566d; } .al-tag.rush { background: #a8402f; } .al-tag.cargo { background: #6b5a2a; } .al-tag.vip { background: #6b3a86; }
  .al-form { max-width: 460px; } .al-form.al-two { display: flex; gap: 20px; max-width: 720px; } .al-form label { display: block; margin: 9px 0 3px; color: #9fd4ee; font-size: 12px; }
  .al-form input[type=text], .al-form select { width: 100%; padding: 8px; background: #11171d; border: 1px solid var(--line); border-radius: 4px; color: #fff; user-select: text; }
  .al-sw { display: flex; gap: 6px; flex-wrap: wrap; } .al-sw i { width: 28px; height: 28px; border-radius: 50%; border: 2px solid transparent; } .al-sw i.on { border-color: #fff; }
  .al-pos { color: #6ff08a; } .al-neg { color: #ff8b7b; }
  .al-tbl { width: 100%; border-collapse: collapse; font-size: 12px; } .al-tbl td { padding: 4px 6px; border-bottom: 1px solid rgba(255,255,255,.07); } .al-tbl td:last-child { text-align: right; }
  `;
  const money = n => (n < 0 ? '−' : '') + '$' + Math.abs(Math.round(n)).toLocaleString();
  const short = n => { const a = Math.abs(n), sg = n < 0 ? '−' : ''; return a >= 1e6 ? `${sg}$${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M` : a >= 1e4 ? `${sg}$${Math.round(a / 1e3)}k` : `${sg}$${Math.round(a).toLocaleString()}`; };

  function create(H) {
    const { el, btn, store } = H;
    if (!document.getElementById('al-css')) { const st = document.createElement('style'); st.id = 'al-css'; st.textContent = CSS; document.head.appendChild(st); }
    const root = document.getElementById('air');
    let S = store.get('cleared.airline', null), tab = 'home', msg = '', pickCraft = null, boardFor = null;
    const save = () => { if (S) store.set('cleared.airline', S); };
    const apName = i => { const a = Nav.airports[i]; return a ? `${i} ${a.zh}` : i; };
    const say = t => { msg = t || ''; const m = root.querySelector('.msg'); if (m) m.textContent = msg; };
    const act = (r, ok) => { if (r && r.msg) say(r.msg); save(); if (r && r.ok === false) { const m = root.querySelector('.msg'); if (m) m.textContent = msg; return false; } if (ok) ok(r); draw(); return true; };

    // ---------- 創立 ----------
    function founding() {
      const f = { name: '藍鵲航空', code: 'BL', hub: 'RCTP', color: '#0f766e' };
      const hubs = Object.values(Nav.airports).filter(a => A.weight(a.icao) > 3.2).map(a => [a.icao, `${a.icao} ${a.zh}`]);
      const name = el('input', { type: 'text', value: f.name, maxLength: 16, oninput: () => f.name = name.value }), code = el('input', { type: 'text', value: f.code, maxLength: 3, oninput: () => f.code = code.value });
      const hub = el('select', { onchange: () => f.hub = hub.value }, ...hubs.map(([v, t]) => el('option', { value: v }, t))); hub.value = f.hub;
      const sw = el('div', { className: 'al-sw' }), colors = [...H.Hangar.LIVERIES.map(l => '#' + l.color.toString(16).padStart(6, '0'))];
      const paint = () => { sw.replaceChildren(...colors.map(c => { const i = el('i', { className: c === f.color ? 'on' : '', onclick: () => { f.color = c; paint(); } }); i.style.background = c; return i; })); }; paint();
      root.replaceChildren(el('div', { className: 'al-main', style: 'padding:14px 20px' },
        el('h2', { style: 'margin:0 0 4px;font-weight:500' }, '創立你的航空公司'),
        el('p', { className: 'muted' }, `一開始有 ${money(A.START_CASH)}。去「市場」買一架二手飛機，接任務、自己開；賺到錢再買更多飛機、聘機長替你飛。`),
        el('div', { className: 'al-form al-two' }, el('div', { style: 'flex:1' }, el('label', null, '公司名稱'), name, el('label', null, '代碼（2–3 個英文字母）'), code),
          el('div', { style: 'flex:1' }, el('label', null, '主要基地（第一個基地，沒有租金）'), hub, el('label', null, '塗裝顏色'), sw,
          el('div', { className: 'btnrow', style: 'margin-top:14px' }, btn('創立公司', () => {
            S = A.create({ name: f.name.trim() || '藍鵲航空', code: (f.code || 'BL').replace(/[^a-z]/gi, '') || 'BL', hub: f.hub, color: f.color }); save(); tab = 'market'; say('先去買一架飛機。'); draw();
          }, 'go'), btn('返回', H.home))))));
    }

    // ---------- 共用元件 ----------
    const condBar = c => { const b = el('div', { className: 'al-bar' }, el('i', { className: c >= 75 ? '' : c >= 50 ? 'mid' : 'low' })); b.firstChild.style.width = Math.round(c) + '%'; return b; };
    const stat = (k, v, cls) => el('div', { className: 'al-stat' }, el('span', null, k), el('b', { className: cls || '' }, v));
    const statusOf = c => c.status === 'ai' ? `由 ${(S.pilots.find(p => p.plane === c.id) || {}).name || '機長'} 機長飛` : c.status === 'job' ? '任務中' : '待命';
    const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);
    const craftTitle = c => `${c.reg}　${H.Flight.TYPES[c.type].name}`;

    // ---------- 總覽 ----------
    function viewHome() {
      const out = [], nw = A.netWorth(S), st = S.stats;
      if (S.job) {
        const j = S.job, c = A.craftOf(S, j.craft);
        out.push(el('div', { className: 'al-h' }, '進行中的任務'),
          el('div', { className: 'al-card' }, el('div', { className: 'gr' }, el('b', null, `${apName(j.dep)} → ${apName(j.arr)}`), el('small', null, `${c ? craftTitle(c) : ''}・${j.ferry ? '調機（沒有載客）' : `旅客 ${j.pax} 人、貨 ${(j.cargo / 1000).toFixed(1)} 噸・預估淨利 ${money(j.pay.net)}`}`)),
            el('div', { className: 'acts' }, btn('出發', () => H.flyJob(), 'go'), btn('取消', () => { A.cancel(S); save(); draw(); }))));
      }
      // 你的執照：沒有執照就不能自己開，只能聘電腦機長
      if (H.licInfo) {
        const L = H.licInfo();
        out.push(el('div', { className: 'al-h' }, '你的執照'), el('div', { className: 'al-card' }, el('div', { className: 'gr' },
          el('b', null, L.title), el('small', null, `飛行時數 ${L.hours} 小時・機型檢定：${L.types.length ? L.types.join('、') : '無'}`),
          el('small', { className: L.medOk ? '' : 'al-neg' }, L.medOk ? `Class 1 體檢有效，還有 ${L.medDays} 天（到第 ${L.medDay} 天）` : 'Class 1 體檢已過期，不能自己開飛機'),
          el('small', null, '現實規則：收費載客要 CPL/IR，開哪一型要有那一型的機型檢定，體檢每 12 個月一次；持 CPL 時每趟外聘機長，有 ATPL 才能自己當機長。沒有執照也能聘電腦機長替你飛。')),
          el('div', { className: 'acts' }, btn('考照／機型檢定', () => L.openCareer()), btn(`續檢 $${L.medFee}`, () => act(L.renew())))));
      }
      out.push(el('div', { className: 'al-h' }, '公司狀況'), el('div', { className: 'al-grid' },
        stat('現金', money(S.cash), S.cash < 0 ? 'al-neg' : ''), stat('淨值（現金＋飛機−貸款）', money(nw)), stat('機隊', `${S.fleet.length} 架`), stat('機長', `${S.pilots.length} 位`), stat('聲望', S.rep.toFixed(0) + ' / 100'),
        stat('你飛過', `${st.flights} 趟・${st.hours.toFixed(0)} 小時`), stat('電腦機長飛過', `${st.aiFlights} 趟`), stat('載運旅客', st.pax.toLocaleString() + ' 人'), stat('貨運', (st.cargo / 1000).toFixed(0) + ' 噸'), stat('累計營收', short(st.revenue)), stat('累計支出', short(st.costs)), stat('事故', st.crashes + ' 次')));
      out.push(el('div', { className: 'al-h' }, '時間'),
        el('p', { className: 'muted' }, `公司日期 ${A.dateOf(S).toLocaleDateString('zh-TW')}（第 ${Math.floor(S.day) + 1} 天）。你開飛機的時候，公司的時間走得比較快（×${A.TIME_MULT}），電腦機長會替你賺錢。`),
        el('div', { className: 'btnrow' }, btn('快轉 1 天', () => act({ ok: true, msg: (r => `${r.flights} 趟班機、收入 ${money(r.income)}、固定支出 ${money(r.cost)}`)(A.advance(S, 1)) })), btn('快轉 7 天', () => act({ ok: true, msg: (r => `${r.flights} 趟班機、收入 ${money(r.income)}、固定支出 ${money(r.cost)}`)(A.advance(S, 7)) }))));
      if (!S.fleet.length) out.push(el('p', { className: 'muted' }, '你還沒有飛機。到「市場」買一架。'));
      return out;
    }

    // ---------- 任務板 ----------
    function viewJobs() {
      const idle = S.fleet.filter(c => c.status === 'idle');
      if (!idle.length) return [el('p', { className: 'muted' }, S.fleet.length ? '現在沒有待命的飛機（任務中或交給機長了）。可到「機隊」把飛機收回來。' : '你還沒有飛機，先到「市場」買一架。')];
      const cur = idle.find(c => c.id === pickCraft) || idle[0]; pickCraft = cur.id;
      const out = [el('div', { className: 'al-chips' }, ...idle.map(c => btn(`${c.reg} ${c.type}・${c.loc}`, () => { pickCraft = c.id; draw(); }, 'al-chip' + (c === cur ? ' on' : ''))))];
      out.push(el('div', { className: 'al-card' }, el('div', { className: 'gr' }, el('b', null, craftTitle(cur)), el('small', null, `停在 ${apName(cur.loc)}・狀況 ${Math.round(cur.cond)}%${cur.cond < 50 ? '（要先維修）' : ''}`), condBar(cur.cond))));
      const lic = H.licence ? H.licence(cur.type) : { ok: true };
      if (!lic.ok) out.push(el('div', { className: 'al-card' }, el('div', { className: 'gr' }, el('b', { className: 'al-neg' }, '你不能親自開這架飛機'), el('small', null, lic.why)),
        el('div', { className: 'acts' }, btn('考照／機型檢定', () => H.licInfo().openCareer()))));
      else if (lic.why) out.push(el('p', { className: 'muted' }, lic.why));
      const guard = fn => () => { if (!lic.ok) return say(lic.why); fn(); };
      out.push(el('div', { className: 'al-h' }, `從 ${apName(cur.loc)} 出發的任務`));
      const list = A.jobs(S, cur);
      if (!list.length) out.push(el('p', { className: 'muted' }, '這架飛機從這裡沒有可飛的任務（航程或機場限制），試試調機。'));
      for (const j of list) {
        const tag = j.rush ? el('span', { className: 'al-tag rush' }, '急件') : null, kind = el('span', { className: 'al-tag ' + j.kind }, j.kind === 'cargo' ? '貨運' : j.kind === 'vip' ? '商務包機' : '客運');
        out.push(el('div', { className: 'al-card' }, el('div', { className: 'gr' }, el('b', null, kind, tag, `${apName(j.arr)}`), el('small', null, `${j.nm} nm・約 ${j.pay.hours} 小時・${j.pax ? `旅客 ${j.pax} 人` : ''}${j.pax && j.cargo ? '、' : ''}${j.cargo ? `貨 ${(j.cargo / 1000).toFixed(1)} 噸` : ''}・期限 ${Math.max(0, Math.ceil(j.due - S.day))} 天內`),
          el('small', null, `運費 ${money(j.pay.gross)}・預估成本 ${money(j.pay.fuel + j.pay.fees + j.pay.maint)}`)),
          el('div', { className: 'acts' }, el('b', { className: j.pay.net >= 0 ? 'al-pos' : 'al-neg' }, '淨利 ' + short(j.pay.net)), btn('接單', guard(() => act(A.accept(S, cur.id, j), () => H.flyJob())), lic.ok ? 'go' : ''))));
      }
      // 調機：沒有運費，只花油錢和起降費
      const dests = Object.keys(Nav.airports).filter(a => A.okPair(cur.type, cur.loc, a)).sort((a, b) => Nav.gcNm(cur.loc, a) - Nav.gcNm(cur.loc, b));
      const sel = el('select', null, ...dests.map(a => el('option', { value: a }, `${apName(a)}（${Math.round(Nav.gcNm(cur.loc, a))} nm）`)));
      out.push(el('div', { className: 'al-h' }, '調機（空機飛過去，不收運費）'), el('div', { className: 'al-form', style: 'display:flex;gap:6px;max-width:none' }, sel, btn('調機出發', guard(() => act(A.ferry(S, cur.id, sel.value), () => H.flyJob())), lic.ok ? 'go' : '')));
      return out;
    }

    // ---------- 機隊 ----------
    function viewFleet() {
      if (!S.fleet.length) return [el('p', { className: 'muted' }, '機隊是空的。到「市場」買第一架。')];
      return S.fleet.map(c => {
        const base = S.bases.includes(c.loc), acts = [];
        if (c.status === 'idle') {
          if (c.cond < 99.5) { const b = btn(base ? `維修 ${short(A.repairCost(c))}` : '維修（要在基地）', () => act(A.repair(S, c.id))); b.disabled = !base; acts.push(b); }
          const free = S.pilots.filter(p => !p.plane);
          if (base && free.length && c.cond >= 60) acts.push(btn('交給機長飛', () => act(A.assign(S, free[0].id, c.id), () => say(`${free[0].name} 機長開始替你飛 ${c.reg}`))));
          acts.push(btn('賣掉', () => { if (confirm(`賣掉 ${c.reg}？可得 ${money(Math.round(A.value(c) * 0.88 / 1e3) * 1e3)}`)) act(A.sell(S, c.id)); }));
        } else if (c.status === 'ai') acts.push(btn('收回自己飛', () => { const p = S.pilots.find(x => x.plane === c.id); if (p) act(A.assign(S, p.id, null)); }));
        return el('div', { className: 'al-card' }, el('div', { className: 'gr' }, el('b', null, craftTitle(c)), el('small', null, `${c.age + Math.floor(Math.max(0, c.hours - (c.h0 ?? c.hours)) / 3500)} 年・${Math.round(c.hours).toLocaleString()} 飛行小時・${apName(c.loc)}${base ? '（基地）' : ''}・${statusOf(c)}`), el('small', null, `估值 ${short(A.value(c))}・狀況 ${Math.round(c.cond)}%`), condBar(c.cond)), el('div', { className: 'acts' }, ...acts));
      });
    }

    // ---------- 市場 ----------
    function viewMarket() {
      const list = A.market(S).sort((a, b) => a.price - b.price);
      const out = [el('p', { className: 'muted' }, `每週換一批。飛機停在各地：可以「付調機費」直接送到基地，或「自己去接」（飛過去後再飛回來）。現金 ${money(S.cash)}`)];
      for (const m of list) {
        const T = H.Flight.TYPES[m.type], fee = m.loc === S.hub ? 0 : A.ferryFee(m.type, m.loc, S.hub);
        out.push(el('div', { className: 'al-card' }, el('div', { className: 'gr' }, el('b', null, `${T.name}`, m.age === 0 ? '（全新）' : `　${m.age} 年`), el('small', null, `${apName(m.loc)}・${m.hours.toLocaleString()} 飛行小時・${A.SPEC[m.type].seats} 座・狀況 ${m.cond}%`)),
          el('div', { className: 'acts' }, el('b', null, money(m.price)),
            btn(fee ? `買入並調機 +${short(fee)}` : '買下', () => act(A.buy(S, m, 'ship'), r => { tab = 'fleet'; say(r.msg); }), 'buy'),
            ...(fee ? [btn('買下自己去接', () => act(A.buy(S, m, 'fly'), r => { tab = 'jobs'; pickCraft = r.craft.id; say(`${r.craft.reg} 停在 ${m.loc}，用「調機」飛回基地。`); }))] : []))));
      }
      return out;
    }

    // ---------- 員工 ----------
    function viewCrew() {
      const out = [el('div', { className: 'al-h' }, '我的機長（電腦機長替你飛指派的飛機，基地出發、當天回基地）')];
      if (!S.pilots.length) out.push(el('p', { className: 'muted' }, '還沒有聘人。聘一位機長，再把停在基地的飛機交給他。'));
      for (const p of S.pilots) {
        const c = A.craftOf(S, p.plane), spare = S.fleet.filter(x => x.status === 'idle' && S.bases.includes(x.loc) && x.cond >= 60);
        const sel = el('select', { onchange: () => act(A.assign(S, p.id, sel.value ? +sel.value : null)) }, el('option', { value: '' }, c ? '— 收回 —' : '選擇飛機'), ...(c ? [el('option', { value: c.id, selected: true }, `${c.reg} ${c.type}`)] : []), ...spare.map(x => el('option', { value: x.id }, `${x.reg} ${x.type}（${x.loc}）`)));
        if (c) sel.value = c.id;
        out.push(el('div', { className: 'al-card' }, el('div', { className: 'gr' }, el('b', null, `${p.name} 機長　${stars(p.skill)}`), el('small', null, `日薪 ${money(p.wage)}・累計 ${p.flights || 0} 趟、替公司賺 ${short(p.earned || 0)}・${c ? `飛 ${c.reg}（${c.type}）` : '待命中'}`)), el('div', { className: 'acts' }, sel, btn('解僱', () => { if (confirm(`解僱 ${p.name}？`)) { A.fire(S, p.id); save(); draw(); } }))));
      }
      out.push(el('div', { className: 'al-h' }, '應徵者（每 5 天換一批；技術越好賺得越多，事故越少）'));
      for (const cd of A.candidates(S)) out.push(el('div', { className: 'al-card' }, el('div', { className: 'gr' }, el('b', null, `${cd.name}　${stars(cd.skill)}`), el('small', null, `日薪 ${money(cd.wage)}・簽約金 ${money(cd.hire)}`)), el('div', { className: 'acts' }, btn('聘請', () => act(A.hire(S, cd), r => say(`${r.pilot.name} 加入公司`)), 'buy'))));
      return out;
    }

    // ---------- 財務 ----------
    function viewMoney() {
      const out = [], lim = A.loanLimit(S);
      out.push(el('div', { className: 'al-h' }, `貸款（可再借 ${money(lim)}，年利約 ${(6.5 - S.rep * 0.04).toFixed(1)}%）`));
      for (const l of S.loans) out.push(el('div', { className: 'al-card' }, el('div', { className: 'gr' }, el('b', null, money(l.principal)), el('small', null, `年利 ${(l.rate * 100).toFixed(1)}%`)), el('div', { className: 'acts' }, btn('還 10 萬', () => act(A.repay(S, l.id, 1e5))), btn('全還', () => act(A.repay(S, l.id))))));
      out.push(el('div', { className: 'btnrow' }, btn('借 50 萬', () => act(A.borrow(S, 5e5))), btn('借 200 萬', () => act(A.borrow(S, 2e6))), btn('借 1000 萬', () => act(A.borrow(S, 1e7)))));
      out.push(el('div', { className: 'al-h' }, '基地（可以停機、維修、讓機長進駐）'));
      for (const b of S.bases) out.push(el('div', { className: 'al-card' }, el('div', { className: 'gr' }, el('b', null, apName(b), b === S.hub ? '　主基地' : ''), el('small', null, b === S.hub ? '沒有租金' : `租金每天 ${money(Math.round(150 * A.weight(b)))}`))));
      const cand = Object.keys(Nav.airports).filter(a => !S.bases.includes(a) && A.weight(a) > 3.2).sort((a, b) => A.baseCost(a) - A.baseCost(b));
      const sel = el('select', null, ...cand.map(a => el('option', { value: a }, `${apName(a)}・開設費 ${short(A.baseCost(a))}`)));
      out.push(el('div', { className: 'al-form', style: 'display:flex;gap:6px;max-width:none' }, sel, btn('開設基地', () => act(A.addBase(S, sel.value)))));
      out.push(el('div', { className: 'al-h' }, '帳本（最近 40 筆）'), el('table', { className: 'al-tbl' }, ...S.ledger.slice(-40).reverse().map(x => el('tr', null, el('td', null, `第 ${Math.floor(x.day) + 1} 天`), el('td', null, x.kind), el('td', null, x.text), el('td', { className: x.amt >= 0 ? 'al-pos' : 'al-neg' }, x.amt ? money(x.amt) : '')))));
      return out;
    }

    // ---------- 設定 ----------
    function viewSet() {
      const f = { name: S.name, code: S.code, color: S.color };
      const name = el('input', { type: 'text', value: S.name, maxLength: 16, oninput: () => { S.name = name.value || S.name; save(); } }), code = el('input', { type: 'text', value: S.code, maxLength: 3, oninput: () => { S.code = code.value.replace(/[^a-z]/gi, '').toUpperCase() || S.code; save(); } });
      const sw = el('div', { className: 'al-sw' }), colors = H.Hangar.LIVERIES.map(l => '#' + l.color.toString(16).padStart(6, '0'));
      const paint = () => sw.replaceChildren(...colors.map(c => { const i = el('i', { className: c === S.color ? 'on' : '', onclick: () => { S.color = c; save(); paint(); } }); i.style.background = c; return i; })); paint();
      return [el('div', { className: 'al-form' }, el('label', null, '公司名稱'), name, el('label', null, '代碼'), code, el('label', null, '塗裝顏色（開任務時飛機會用這個顏色）'), sw,
        el('label', null, '重新開始'), btn('解散公司、重來', () => { if (confirm('解散公司，所有飛機、現金與紀錄都會清掉。確定嗎？')) { S = null; store.set('cleared.airline', null); draw(); } }))];
    }

    const TABS = [['home', '總覽', viewHome], ['jobs', '任務', viewJobs], ['fleet', '機隊', viewFleet], ['market', '市場', viewMarket], ['crew', '員工', viewCrew], ['money', '財務', viewMoney], ['set', '設定', viewSet]];
    function draw() {
      if (!S) return founding();
      const nw = A.netWorth(S), top = el('div', { className: 'al-top' }, el('div', { className: 'nm' }, S.name, el('small', null, `${S.code}・${A.dateOf(S).toLocaleDateString('zh-TW')}`)),
        el('div', { className: 'kv' }, el('div', null, el('span', null, '現金'), el('b', { className: S.cash < 0 ? 'neg' : '' }, short(S.cash))), el('div', null, el('span', null, '淨值'), el('b', null, short(nw))), el('div', null, el('span', null, '聲望'), el('b', null, S.rep.toFixed(0))), el('div', null, el('span', null, '機隊'), el('b', null, String(S.fleet.length)))));
      const cur = TABS.find(t => t[0] === tab) || TABS[0], keep = root.querySelector('.al-main'), st = keep && keep.dataset.tab === tab ? keep.scrollTop : 0;
      const main = el('div', { className: 'al-main' }, ...cur[2]()); main.dataset.tab = tab;
      root.replaceChildren(top, el('div', { className: 'al-body' }, el('div', { className: 'al-tabs' }, ...TABS.map(([id, t]) => btn(t, () => { tab = id; say(''); draw(); }, id === tab ? 'on' : ''))), main),
        el('div', { className: 'al-bot' }, btn('← 主選單', H.home), el('div', { className: 'msg' }, msg)));
      main.scrollTop = st;
    }
    return {
      open() { S = store.get('cleared.airline', S); root.style.display = 'flex'; draw(); },
      state: () => S, save, draw, say,
      set: s => { S = s; save(); }
    };
  }
  g.AirlineUI = { create, money, short };
})(window);
