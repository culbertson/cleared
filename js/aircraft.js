// 客機資料與引擎。推力、重量、翼面積、油量取公開資料；操作速度與襟翼限速是近似值，不能當真機手冊用
(function (g) {
  const G0 = 9.81, KT = 1.94384;
  // 引擎：thrust 為單具海平面靜推力（牛頓）；sfc 為耗油率 lb/lbf/h（靜止 → 巡航）
  const fan = (name, kN, sfc0, sfcCr, idleFF, idle, spool, egt) => ({ name, kind: 'fan', thrust: kN * 1000, sfc0, sfcCr, idleFF, idle, spool, egt });
  const ENGINES = {
    LEAP: fan('CFM LEAP-1A32', 143, 0.26, 0.53, 0.10, 20, 1.0, 950),
    GE90: fan('GE90-115B', 513, 0.29, 0.55, 0.32, 22, 0.8, 930),
    XWB: fan('Rolls-Royce Trent XWB-84', 374.5, 0.26, 0.49, 0.24, 20, 0.85, 900),
    GENX: fan('GE GEnx-1B74', 330, 0.27, 0.50, 0.22, 21, 0.9, 900),
    T7000: fan('Rolls-Royce Trent 7000', 324, 0.28, 0.51, 0.22, 20, 0.9, 900),
    CFM56: fan('CFM56-7B26', 117, 0.37, 0.62, 0.11, 21, 1.0, 920),
    LEAP1B: fan('CFM LEAP-1B27', 130, 0.26, 0.54, 0.10, 20, 1.0, 950),
    XWB97: fan('Rolls-Royce Trent XWB-97', 432, 0.26, 0.49, 0.25, 20, 0.8, 910),
    T700: fan('Rolls-Royce Trent 772', 316, 0.34, 0.56, 0.24, 21, 0.9, 920),
    T900: fan('Rolls-Royce Trent 972', 341, 0.28, 0.52, 0.25, 19, 0.85, 900),
    GENX2B: fan('GE GEnx-2B67', 296, 0.28, 0.52, 0.21, 21, 0.9, 900),
    // 渦槳：power 為單具起飛馬力（瓦）、static 為螺旋槳靜推力上限、bsfc 為 kg/J
    PW127: { name: 'PW127M', kind: 'prop', power: 1846e3, static: 29000, eff: 0.82, bsfc: 7.8e-8, idleFF: 0.02, idle: 8, spool: 2.5, egt: 750 }
  };

  // dCL 由「最大落地重量、進場速度、進場攻角約 5.5 度」反推，讓進場姿態合理
  function define(t) {
    const e = ENGINES[t.eng], v = t.vappRef / KT;
    const full = t.mlw * G0 / (0.6125 * v * v * t.S) - 0.2 - 5.5 * 5.5 * Math.PI / 180;
    const share = t.flaps.length === 3 ? [0, 0.55, 1] : [0, 0.4, 0.61, 0.78, 1];
    return {
      jet: true, CL0: 0.2, CLa: 5.5, stall: 15, ...t, engine: e, prop: e.kind === 'prop',
      thrust: e.kind === 'fan' ? e.thrust * (t.quad ? 4 : 2) : e.static * 2,
      dCL: share.map(k => +(full * k).toFixed(3))
    };
  }
  const F5 = { flaps: [0, 1, 2, 3, 4], dCD: [0, 0.008, 0.018, 0.034, 0.065] };
  const AIRBUS = { ...F5, maker: 'airbus', flapNames: ['0', '1', '2', '3', 'FULL'] };
  const BOEING = { ...F5, maker: 'boeing', flapNames: ['UP', '5', '15', '20', '30'] };

  const LIST = [
    define({ ...AIRBUS, id: 'A21N', name: 'A321neo', eng: 'LEAP', zfw: 68000, mlw: 79200, mtow: 97000, S: 122.6, span: 35.8, length: 44.5, height: 11.8,
      CD0: 0.022, K: 0.038, mdd: 0.80, mach: 0.78, ceil: 39000, spdLow: 250, spdHigh: 300, vrRef: 150, vrMass: 89000, vappRef: 141,
      flapMin: [210, 180, 165, 150, 126], flapMax: [350, 243, 215, 195, 186], vle: 280, tail: 11, fuelLoad: 6000, fuelFull: 18600, burnNm: 6.5, reserve: 3500,
      flapDeg: [0, 10, 14, 21, 34], eye: [17.6, 5.1] }),
    define({ ...BOEING, id: 'B738', name: '737-800', eng: 'CFM56', zfw: 58000, mlw: 66360, mtow: 79015, S: 124.6, span: 35.8, length: 39.5, height: 12.5,
      flapNames: ['UP', '5', '15', '30', '40'],
      CD0: 0.023, K: 0.040, mdd: 0.80, mach: 0.785, ceil: 41000, spdLow: 250, spdHigh: 290, vrRef: 149, vrMass: 75000, vappRef: 144,
      flapMin: [210, 180, 160, 145, 128], flapMax: [340, 250, 200, 175, 162], vle: 270, tail: 11, fuelLoad: 5000, fuelFull: 20900, burnNm: 6.2, reserve: 2800,
      flapDeg: [0, 5, 15, 30, 40], eye: [15.6, 4.9] }),
    define({ ...AIRBUS, id: 'A339', name: 'A330-900neo', eng: 'T7000', zfw: 172000, mlw: 191000, mtow: 251000, S: 372, span: 64, length: 63.7, height: 16.8,
      CD0: 0.019, K: 0.036, mdd: 0.83, mach: 0.82, ceil: 41450, spdLow: 250, spdHigh: 300, vrRef: 156, vrMass: 240000, vappRef: 138,
      flapMin: [225, 195, 175, 160, 124], flapMax: [330, 240, 205, 190, 180], vle: 250, tail: 11, fuelLoad: 18000, fuelFull: 111000, burnNm: 13.5, reserve: 8000,
      flapDeg: [0, 8, 14, 22, 32], eye: [27, 7] }),
    define({ ...AIRBUS, id: 'A359', name: 'A350-900', eng: 'XWB', zfw: 178000, mlw: 207000, mtow: 283000, S: 442, span: 64.8, length: 66.8, height: 17.1,
      CD0: 0.018, K: 0.036, mdd: 0.855, mach: 0.85, ceil: 43100, spdLow: 250, spdHigh: 310, vrRef: 157, vrMass: 270000, vappRef: 140,
      flapMin: [225, 195, 180, 165, 126], flapMax: [340, 255, 212, 195, 186], vle: 270, tail: 11, fuelLoad: 18000, fuelFull: 111000, burnNm: 13, reserve: 8000,
      flapDeg: [0, 8, 14, 22, 32], eye: [28.5, 7.3] }),
    define({ ...BOEING, id: 'B789', name: '787-9', eng: 'GENX', zfw: 165000, mlw: 192776, mtow: 254011, S: 360, span: 60.1, length: 62.8, height: 17,
      CD0: 0.018, K: 0.037, mdd: 0.855, mach: 0.85, ceil: 43100, spdLow: 250, spdHigh: 310, vrRef: 160, vrMass: 245000, vappRef: 148,
      flapMin: [230, 200, 180, 165, 135], flapMax: [350, 250, 225, 220, 180], vle: 270, tail: 10.5, fuelLoad: 16000, fuelFull: 101000, burnNm: 12, reserve: 7500,
      flapDeg: [0, 5, 15, 20, 30], eye: [26.8, 7.3] }),
    define({ ...BOEING, id: 'B77W', name: '777-300ER', eng: 'GE90', zfw: 210000, mlw: 251290, mtow: 351535, S: 436.8, span: 64.8, length: 73.9, height: 18.5,
      CD0: 0.019, K: 0.040, mdd: 0.845, mach: 0.84, ceil: 43100, spdLow: 250, spdHigh: 310, vrRef: 170, vrMass: 330000, vappRef: 150,
      flapMin: [235, 205, 185, 170, 138], flapMax: [350, 245, 230, 225, 180], vle: 270, tail: 10.5, fuelLoad: 25000, fuelFull: 145000, burnNm: 18, reserve: 10000,
      flapDeg: [0, 5, 15, 20, 30], eye: [31.8, 7.8] }),
    define({ ...AIRBUS, id: 'A388', name: 'A380-800', eng: 'T900', quad: true, zfw: 330000, mlw: 394000, mtow: 575000, S: 845, span: 79.8, length: 72.7, height: 24.1,
      CD0: 0.0185, K: 0.038, mdd: 0.865, mach: 0.85, ceil: 43100, spdLow: 250, spdHigh: 310, vrRef: 160, vrMass: 500000, vappRef: 138,
      flapMin: [240, 210, 190, 170, 130], flapMax: [340, 263, 220, 196, 182], vle: 250, tail: 11, fuelLoad: 40000, fuelFull: 254000, burnNm: 30, reserve: 16000,
      flapDeg: [0, 8, 17, 26, 33], eye: [28, 10.6] }),
    define({ ...BOEING, id: 'B748', name: '747-8', eng: 'GENX2B', quad: true, zfw: 260000, mlw: 312072, mtow: 447696, S: 554, span: 68.4, length: 76.3, height: 19.4,
      CD0: 0.019, K: 0.040, mdd: 0.86, mach: 0.855, ceil: 43100, spdLow: 250, spdHigh: 310, vrRef: 168, vrMass: 420000, vappRef: 152,
      flapNames: ['UP', '5', '10', '20', '30'],
      flapMin: [240, 210, 190, 175, 140], flapMax: [365, 255, 238, 210, 185], vle: 270, tail: 11, fuelLoad: 32000, fuelFull: 193000, burnNm: 24, reserve: 13000,
      flapDeg: [0, 5, 10, 20, 30], eye: [31, 10.9] }),
    define({ id: 'AT76', name: 'ATR 72-600', maker: 'atr', eng: 'PW127', flaps: [0, 1, 2], flapNames: ['0', '15', '30'], dCD: [0, 0.015, 0.055],
      zfw: 19500, mlw: 22350, mtow: 23000, S: 61, span: 27.1, length: 27.2, height: 7.7,
      CD0: 0.025, K: 0.033, mdd: 0.62, mach: 0.46, ceil: 25000, spdLow: 220, spdHigh: 220, vrRef: 112, vrMass: 22800, vappRef: 114,
      flapMin: [160, 125, 100], flapMax: [250, 185, 150], vle: 185, tail: 9, fuelLoad: 1800, fuelFull: 5000, burnNm: 2.6, reserve: 900,
      flapDeg: [0, 15, 30], eye: [9.9, 3.7] })
  ];
  // 同系列的其他型號：沿用底型的速度襟翼設定，改重量、尺寸、引擎
  const variant = (base, o) => LIST.push(define({ ...LIST.find(t => t.id === base), ...o }));
  variant('A21N', { id: 'A20N', name: 'A320neo', zfw: 62800, mlw: 67400, mtow: 79000, length: 37.6, vrRef: 145, vrMass: 75000, vappRef: 135, fuelFull: 18700, fuelLoad: 5500, burnNm: 5.6, reserve: 3000, eye: [14.3, 5.1] });
  variant('B738', { id: 'B38M', name: '737 MAX 8', eng: 'LEAP1B', zfw: 62000, mlw: 69308, mtow: 82190, span: 35.9, CD0: 0.0215, fuelFull: 20700, burnNm: 5.4 });
  variant('A339', { id: 'A333', name: 'A330-300', eng: 'T700', zfw: 168000, mlw: 187000, mtow: 242000, S: 361.6, span: 60.3, CD0: 0.0195, K: 0.038, fuelFull: 109000, burnNm: 15 });
  variant('A359', { id: 'A35K', name: 'A350-1000', eng: 'XWB97', zfw: 210000, mlw: 236000, mtow: 319000, S: 464, length: 73.8, vrRef: 165, vrMass: 300000, vappRef: 147, fuelFull: 124000, burnNm: 14.5, reserve: 9000, eye: [32, 7.4] });
  variant('B789', { id: 'B78X', name: '787-10', zfw: 180000, mlw: 201849, length: 68.3, vrRef: 163, vappRef: 150, burnNm: 13, eye: [29.5, 7.3] });
  const AIRLINERS = Object.fromEntries(LIST.map(t => [t.id, t]));

  // 機場限制：依現實的班機型態
  const SMALL = ['ROIG', 'RCBS', 'RCFN', 'RCQC', 'RCYU'];
  const AVOID = { B77W: ['RCSS', ...SMALL], A359: SMALL, B789: SMALL, A339: SMALL, A333: SMALL, A35K: ['RCSS', ...SMALL], B78X: SMALL, B748: ['RCSS', 'RCMQ', ...SMALL] };
  // A380 只能用有對應停機位與跑道的大機場
  const ONLY = { A388: ['RCTP', 'RCKH', 'RJAA', 'RJTT', 'RJBB', 'VHHH', 'RKSI', 'ZSPD', 'ZBAA', 'VTBS', 'WSSS', 'KLAX', 'KSFO', 'KJFK', 'EDDF', 'EHAM', 'LFPG', 'EGLL', 'EDDM', 'YSSY', 'YMML', 'OMDB'] };
  const canUse = (id, icao) => !(AVOID[id] || []).includes(icao) && (!ONLY[id] || ONLY[id].includes(icao));
  const RANGE = { AT76: 450 }; // 海里
  // 航程：滿油扣掉備用油能飛多遠（飛機資料裡的油耗）
  const inRange = (id, nm, T) => (!RANGE[id] || nm <= RANGE[id]) && (!T || !T.fuelFull || nm <= (T.fuelFull - T.reserve) / T.burnNm);
  const HEAVY = ['A333', 'A35K', 'B78X', 'A339', 'A359', 'B789', 'B77W', 'B748', 'A388'];

  const Aircraft = { AIRLINERS, ENGINES, canUse, inRange, HEAVY, RANGE };
  g.Aircraft = Aircraft;
  if (typeof module !== 'undefined') module.exports = Aircraft;
})(typeof window !== 'undefined' ? window : globalThis);
