// 「長廊 · 2005」考場層回歸：試卷牆 / 黑板 / 螢光燈 / 灰塵 / 霧環
// 單機 + 聯機兩版共用同一套視覺規格，逐項斷言景象真的被建出來。
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const root = path.resolve(__dirname, '..');

const rows = [];
function ok(name, cond, extra) {
  rows.push({ name, ok: !!cond });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + JSON.stringify(extra) : ''));
}

(async () => {
  const b = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--enable-unsafe-swiftshader']
  });
  const errs = [];
  try {
    // ---------- 單機版 ----------
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    p.on('pageerror', e => errs.push('solo:' + e.message));
    const soloUrl = pathToFileURL(path.join(root, '05-delivery/maze.html')).href + '?safe=1';
    await p.goto(soloUrl, { waitUntil: 'load' });
    await p.waitForFunction(() => !!window.__MZ && !!window.__MZ.examState, { timeout: 30000 });
    await p.evaluate(() => window.__MZ.start());
    await p.waitForFunction(() => window.__MZ.state.mode === 'playing', { timeout: 8000 });
    const s = await p.evaluate(() => window.__MZ.examState());

    ok('單機·考場層診斷接口存在', !!s && typeof s === 'object', s);
    ok('單機·重複名字與不及格分數', s.name === '李秀蘭' && s.score === 38, { name: s.name, score: s.score });
    ok('單機·黑板重複句', s.line === '你被改寫了', { line: s.line });
    ok('單機·試卷牆貼片已生成', s.wallMesh === true, { wallMesh: s.wallMesh });
    ok('單機·試卷貼圖為 512×512', s.paperSize === '512x512', { size: s.paperSize });
    ok('單機·黑板貼圖為 512×512', s.boardSize === '512x512', { size: s.boardSize });
    ok('單機·至少 1 間教室', s.cells >= 1, { cells: s.cells });
    ok('單機·舊木課桌已生成', s.deskObjs >= 4, { n: s.deskObjs });
    ok('單機·螢光燈管已生成', s.tubeObjs >= 2, { n: s.tubeObjs });
    ok('單機·灰塵粒子 ≥ 600', s.dustCount >= 600, { n: s.dustCount });
    ok('單機·霧環已生成', s.ring === true, { ring: s.ring });

    // 螢光燈劇烈閃爍：短時間內取樣，顏色必須發生變化
    const flick = await p.evaluate(async () => {
      const a = window.__MZ.examState().tubeColor;
      await new Promise(r => setTimeout(r, 260));
      const b2 = window.__MZ.examState().tubeColor;
      return { a, b: b2 };
    });
    ok('單機·螢光燈持續閃爍', flick.a !== flick.b, flick);

    // 零外部請求
    const ext = await p.evaluate(() => performance.getEntriesByType('resource')
      .map(r => r.name).filter(u => !u.startsWith('file:')));
    ok('單機·零外部請求', ext.length === 0, ext.slice(0, 3));
    await p.close();

    // ---------- 聯機版（只驗證補丁已進入產物與接口） ----------
    const online = fs.readFileSync(path.join(root, '05-delivery/maze-online.html'), 'utf8');
    ok('聯機·產物含 examState 接口', online.includes('examState'), null);
    ok('聯機·產物含試卷名字', online.includes('李秀蘭'), null);
    ok('聯機·產物含黑板上限句', online.includes('你被改寫了'), null);
    ok('聯機·產物含考場層構建', online.includes('buildExamLayer'), null);
    // favicon 用 data:, 是內聯，不算外部請求；只攔真正的 http(s)/相對路徑引用
    const externals = (online.match(/<script[^>]+src=["'][^"']+|<link[^>]+href=["'][^"']+/g) || [])
      .filter(tag => !/=["']data:/.test(tag));
    ok('聯機·零外部引用', externals.length === 0, externals.slice(0, 3));

    ok('全程無 JS 例外', errs.length === 0, errs.slice(0, 3));
  } finally {
    await b.close();
  }
  const pass = rows.filter(r => r.ok).length;
  console.log(`\n=== ${pass}/${rows.length} PASS ===`);
  process.exit(pass === rows.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
