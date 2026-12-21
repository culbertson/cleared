// 航空資料（遊戲用，不可作為實際飛航依據）
// 台灣部分整理自交通部民用航空局臺北飛航情報區電子式飛航指南 eAIP（AIRAC AIP AMDT 05-26，2026-10-29 生效）
(function (g) {
  // 座標格式：緯度 ddmmss.ss，經度 dddmmss.ss（北緯、東經）
  const P = {
    // 重要點（ENR 4.4）
    ANNNA: '253419 1220120', AIPOM: '263923 1232528', AISAR: '255635 1222951', OSTAR: '261954 1230000', DRAKE: '253656.02 1220440.61',
    ROBIN: '252509 1221228', LEKOS: '253027 1222850', PABSO: '253820.8 1225157.7', ANGUS: '254103 1230000', KIKIT: '255255.83 1233531.91', BORDO: '260100 1240000',
    KUDOS: '250753 1215928', FANPY: '250732 1220331', GRACE: '250621.55 1221722.88', LOTTO: '250603 1222040', PARTO: '250212 1230000', BRENT: '250106 1231058', SEDKU: '245600 1240000',
    MORSU: '255420 1230000', MOLKA: '263931 1240000', SANAS: '245349 1214132', PILOX: '242454 1210129',
    TONGA: '231038.65 1193527.96', TOROX: '232149 1195530', RENOT: '223406 1183044', EXTRA: '222401 1181255', ENVAR: '215930 1173000', ELATO: '222000 1173000', KADLO: '225718 1183230', SWORD: '240009 1200539', MOLIT: '240918 1200403', HOMEI: '241404 1202124', WUCHI: '241204 1201907',
    PIDGY: '244959 1210440', GUBAO: '240944 1203450', FATAN: '240407 1203246', TENLI: '235534 1202938', ANLOT: '235426 1202913', DALIN: '233543 1202224', ARLEN: '225008 1202157',
    HOTEL: '234101 1193008', ORTIZ: '235721 1190455', INDIA: '240604 1185127', SANDY: '241700 1183425',
    YILAN: '244423 1214730', WADER: '243022 1215605', TINHO: '242109 1220143', MEICH: '234216 1201627', PEIPU: '240036 1215500', TITUS: '234935 1215126', JICHI: '232437 1214321', TACLE: '225935 1213518', DULAN: '224413 1213024',
    BAKER: '253836 1215248', COPRA: '254332 1215636', BESTO: '260818 1221531', BERBA: '270441 1230000', FITCH: '264103 1224115', DUBAN: '275618 1234139', SALMI: '281854 1240000',
    // 離場／進場程序點
    TP050: '250742 1211712', TP060: '250654 1211736', TP064: '250648 1211730', TP230: '250218 1211018', TP240: '250136 1211048',
    NEPAS: '251642 1212854', DECOY: '251218 1210106', OCTAN: '252318 1211654', NOVAS: '251730 1210742', SUMER: '250800 1205630', CHALI: '244348 1203030',
    SEPIA: '252913.05 1213431.73', AUGUR: '252358.15 1212747.96', APRIL: '250657.86 1210608.29', MARCH: '250142.9 1205928.42', FETUS: '245825.89 1205518.78', JAMMY: '245508.77 1205109.37',
    BOCCA: '232846.24 1194652.9', ELBER: '240641.81 1201305.84', BRAVO: '244027.24 1203641.87', MAYOR: '251211.75 1211247.06', JUNTA: '251726.34 1211927.85', JUROR: '252041.88 1212337.15',
    KARAN: '245442.13 1210041.87', ANKLE: '245719.79 1210401.43', HUKOU: '245436.33 1210156.7', TULIP: '245646.4 1210441.52', FLASH: '251506.52 1212800.2', DINKY: '251300.82 1212519.77', FRANK: '251542.95 1212724.44', EMILY: '251345.17 1212454.3',
    DICTA: '250428.35 1212440.4', LOBAR: '251259.76 1213029.03', SENNA: '252157.26 1214000.16', VIVID: '253315.39 1214840.73', PIANO: '254822.91 1214902.84',
    // 松山進場與誤失進場點（TAZAN 為圖上座標；其餘由官方圖上的方位、距離換算）
    TAZAN: '250436.02 1212049.05', ZONLI: '245709.38 1211207', BESOM: '250837 1215211', SEDUM: '250911 1210136', VOSSA: '250316 1212402', LU: '250822.1 1214803.3',
    // 琉球海域（飛行模擬社群飛行計畫中的航點，非官方航圖）
    KAORU: '260838.4 1261228.8', HIRAR: '250356.9 1254525.6'
  };
  const AIRWAYS = [
    { id: 'R583', fixes: ['ROBIN', 'LEKOS', 'PABSO', 'ANGUS', 'KIKIT', 'BORDO'] },
    { id: 'R595', fixes: ['KUDOS', 'FANPY', 'GRACE', 'LOTTO', 'PARTO', 'BRENT', 'SEDKU'] },
    { id: 'A1', fixes: ['ELATO', 'KADLO', 'SWORD', 'HOMEI', 'WUCHI', 'PIDGY', 'ANNNA', 'DRAKE', 'AISAR', 'OSTAR', 'AIPOM'] },
    { id: 'M750', fixes: ['ENVAR', 'EXTRA', 'RENOT', 'TONGA', 'TOROX', 'PILOX', 'SANAS', 'KUDOS', 'LEKOS', 'MORSU', 'MOLKA'] },
    { id: 'W4', fixes: ['PIDGY', 'GUBAO', 'FATAN', 'TENLI', 'DALIN', 'ARLEN'] },
    { id: 'W6', fixes: ['TOROX', 'HOTEL', 'ORTIZ', 'INDIA', 'SANDY'] },
    { id: 'B591', fixes: ['BAKER', 'SANAS', 'YILAN', 'WADER', 'TINHO', 'PEIPU', 'TITUS', 'JICHI', 'TACLE', 'DULAN'] },
    { id: 'B576', fixes: ['BAKER', 'COPRA', 'BESTO', 'BERBA', 'FITCH', 'DUBAN', 'SALMI'] },
    { id: 'Y74', fixes: ['BORDO', 'KAORU'] }
  ];

  // ---- 標準離場（SID）與到場（STAR） ----
  const SID = { RCTP: {}, RCSS: {} }, STAR = { RCTP: {} };
  const west = { '05L': ['C', ['TP050', 'NEPAS']], '05R': ['A', ['TP064', 'NEPAS']], '23L': ['B', ['TP240', 'DECOY', 'OCTAN']], '23R': ['D', ['TP230', 'DECOY', 'OCTAN']] };
  const chali = { '05L': ['C', ['TP050', 'NOVAS', 'DECOY', 'SUMER', 'CHALI']], '05R': ['A', ['TP060', 'NOVAS', 'DECOY', 'SUMER', 'CHALI']], '23L': ['B', ['TP240', 'SUMER', 'CHALI']], '23R': ['D', ['TP230', 'SUMER', 'CHALI']] };
  // 官方資料：eAIP AD 2 RCTP 的 PIANO 1A/1B/1C/1D 與 TINHO 1A/1B/1C/1D（RNAV 1）。SPRAY 是雷達引導離場，沒有固定航點
  const octan = { '05L': ['TP050', 'OCTAN'], '05R': ['TP064', 'OCTAN'], '23L': ['TP240', 'DECOY', 'OCTAN'], '23R': ['TP230', 'DECOY', 'OCTAN'] };
  for (const [rw, [letter, head]] of Object.entries(west)) {
    SID.RCTP[rw] = {
      MOLKA: { name: 'MOLKA 1' + letter, fixes: [...head, 'ROBIN', 'PABSO', 'KIKIT', 'MOLKA'] },
      ROBIN: { name: 'ROBIN 1' + letter, fixes: [...head, 'ROBIN'] },
      KUDOS: { name: 'KUDOS 1' + letter, fixes: [...head, 'KUDOS'] },
      CHALI: { name: 'CHALI 1' + chali[rw][0], fixes: chali[rw][1] },
      PIANO: { name: 'PIANO 1' + letter, fixes: [...octan[rw], 'PIANO'] },
      TINHO: { name: 'TINHO 1' + letter, fixes: [...(rw.startsWith('05') ? head : octan[rw]), 'TINHO'] }
    };
  }
  SID.RCSS['10'] = { PIANO: { name: 'PIANO 1J', fixes: ['VIVID', 'PIANO'] } };
  SID.RCSS['28'] = { PIANO: { name: 'PIANO 1K', fixes: ['DICTA', 'LOBAR', 'SENNA', 'VIVID', 'PIANO'] } };
  const north = ['SEPIA', 'AUGUR'], to05 = ['APRIL', 'MARCH', 'FETUS', 'JAMMY'], south = ['BOCCA', 'ELBER', 'BRAVO', 'JAMMY'], over = ['MAYOR', 'JUNTA', 'JUROR', 'AUGUR'];
  for (const rw of ['05L', '05R', '23L', '23R']) {
    const n = rw.startsWith('05'), s = n ? 'A' : 'B';
    STAR.RCTP[rw] = {
      BAKER: { name: 'BAKER 1' + s, fixes: ['BAKER', ...north, ...(n ? to05 : [])] },
      DRAKE: { name: 'DRAKE 1' + s, fixes: ['DRAKE', ...north, ...(n ? to05 : [])] },
      GRACE: { name: 'GRACE 1' + s, fixes: ['GRACE', ...north, ...(n ? to05 : [])] },
      TONGA: { name: 'TONGA 1' + s, fixes: ['TONGA', ...south, ...(n ? [] : over)] },
      SIGANG: { name: 'SIGANG 1' + s, fixes: ['TNN', 'MEICH', 'BRAVO', 'JAMMY', ...(n ? [] : ['MAYOR', 'JUNTA', 'JUROR', 'AUGUR'])] }
    };
  }

  // ---- 儀器進場（距離為跑道頭前的浬數由座標換算；高度呎） ----
  const APPROACH = {
    RCTP: {
      '05L': { name: 'ILS RWY05L', ils: ['ITIA', '111.10'], crs: '054', gp: 3, da: 289, pts: [['KARAN', 4000, 200], ['ANKLE', 2500, 180]], fap: 1400, missed: '爬升航向 054 至 800 呎，左轉直飛 SEDUM，爬升 3000 呎盤旋' },
      '05R': { name: 'ILS RWY05R', ils: ['ICKS', '110.70'], crs: '054', gp: 3, da: 323, pts: [['HUKOU', 4000, 200], ['TULIP', 2500, 180]], fap: 1600, missed: '爬升航向 054 至 ICKS 9.6D，左轉直飛 SEDUM，爬升 3000 呎盤旋' },
      '23L': { name: 'ILS RWY23L', ils: ['ICJN', '111.90'], crs: '234', gp: 3, da: 317, pts: [['FLASH', 4000, 200], ['DINKY', 2500, 180]], fap: 2000, missed: '爬升航向 234 至 ICJN 9.6D，右轉直飛 SEDUM，爬升 3000 呎盤旋' },
      '23R': { name: 'ILS RWY23R', ils: ['ITYA', '109.30'], crs: '234', gp: 3, da: 279, pts: [['FRANK', 4000, 200], ['EMILY', 2500, 180]], fap: 2000, missed: '爬升航向 234 至 800 呎，右轉直飛 SEDUM，爬升 3000 呎盤旋' }
    },
    RCSS: {
      '10': { name: 'ILS Z RWY10', ils: ['ITSG', '108.90'], crs: '097', gp: 3, da: 244, pts: [['ZONLI', 5000, 210], ['TAZAN', 3200, 180]], fap: 2070, missed: '爬升航向 097 至 ITSG 3.2D，左轉直飛 LU，爬升 5000 呎盤旋' },
      '28': { name: 'LDA RWY28', ils: ['ITLU', '108.10'], crs: '277', gp: 3.4, da: 770, pts: [['BESOM', 4000, 200]], fap: 3000, missed: '直飛 TSI，沿 R-270 至 VOSSA（3000 呎以上），左轉回 APU，爬升 6000 呎' }
    }
  };

  // ---- 官方通訊頻率（AD 2.18） ----
  const COMM = {
    RCTP: { atis: '127.60', delivery: '121.8', ground: '121.7', tower: '118.7', app: '125.1' },
    RCSS: { atis: '127.40', delivery: '121.2', ground: '121.9', tower: '118.1', app: '119.7' }
  };

  const AERO = { P, AIRWAYS, SID, STAR, APPROACH, COMM };
  g.AERO = AERO;
  if (typeof module !== 'undefined') module.exports = AERO;
})(typeof window !== 'undefined' ? window : globalThis);
