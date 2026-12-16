// 「長廊 · 2005」追擊實體回歸：Backrooms × 中式千禧年夢核
// 驗證：瘦長校服人形 / 學生證笑臉 / 空洞黑眼 / CRT 掃描線 / 相位故障 / 快速追擊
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
    // ---------- 單機版：真實瀏覽器 ----------
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    p.on('pageerror', e => errs.push('solo:' + e.message));
    const soloUrl = pathToFileURL(path.join(root, '05-delivery/maze.html')).href + '?safe=1';
    await p.goto(soloUrl, { waitUntil: 'load' });
    await p.waitForFunction(() => !!window.__MZ && !!window.__MZ.chaseState, { timeout: 30000 });
    await p.evaluate(() => window.__MZ.start());
    await p.waitForFunction(() => window.__MZ.state.mode === 'playing', { timeout: 8000 });
    const s = await p.evaluate(() => window.__MZ.chaseState());

    ok('單機·追擊實體診斷接口存在', !!s && typeof s === 'object', s);
    ok('單機·實體已建成', s.built === true, { built: s.built });
    ok('單機·身高 2.56m（遠超普通人）', s.height === 2.56, { height: s.height });
    ok('單機·學生證笑臉貼圖 128×160', s.faceTex === '128x160', { faceTex: s.faceTex });
    ok('單機·CRT 校服貼圖 64×64', s.skinTex === '64x64', { skinTex: s.skinTex });
    ok('單機·證件照貼在臉前', s.facePlane === true, { facePlane: s.facePlane });
    // 黑洞眼：任何取樣點都不能是發光紅眼；故障幀只剩極暗的病態綠
    const eyeChannels = [0, 2, 4].map(i => parseInt(s.eyeColor.slice(i, i + 2), 16));
    ok('單機·兩個空洞黑眼窩',
      s.eyeCount === 2 && Math.max.apply(null, eyeChannels) < 0x60,
      { eyeCount: s.eyeCount, eyeColor: s.eyeColor });
    ok('單機·四肢過長（手臂 ≥ 1.4m）', s.armLen >= 1.4 && s.legLen >= 1.0, { armLen: s.armLen, legLen: s.legLen });
    ok('單機·褪色校服不是純黑剪影', s.shirtColor && s.shirtColor !== '000000' && s.shirtColor !== '050607', { shirtColor: s.shirtColor });
    ok('單機·追擊速度 ≥ 3m/s', s.huntSpeed >= 3, { huntSpeed: s.huntSpeed });

    // 相位故障：連續取樣，相位必須推進、縮放或笑臉位置必須抖動
    const a = await p.evaluate(() => window.__MZ.chaseState());
    await p.waitForTimeout(260);
    const c = await p.evaluate(() => window.__MZ.chaseState());
    ok('單機·相位持續推進', c.phase > a.phase, { a: a.phase, b: c.phase });
    ok('單機·相位抖動（橫向拉寬／笑臉滑動）',
      c.scaleX !== a.scaleX || c.faceX !== a.faceX || c.glitches > a.glitches,
      { a: [a.scaleX, a.faceX, a.glitches], b: [c.scaleX, c.faceX, c.glitches] });

    // 突臉合約未被破壞：仍是三張 320×180
    const faces = await p.evaluate(() => window.__MZ.faceSizes());
    ok('單機·突臉仍為三張 320×180', faces.length === 3 && faces.every(f => f === '320x180'), faces);

    // 零外部請求（data: 不算）
    const ext = await p.evaluate(() => performance.getEntriesByType('resource')
      .map(r => r.name).filter(u => !u.startsWith('file:')));
    ok('單機·零外部請求', ext.length === 0, ext.slice(0, 3));
    await p.close();

    // ---------- 聯機版：補丁已進入產物 ----------
    const online = fs.readFileSync(path.join(root, '05-delivery/maze-online.html'), 'utf8');
    ok('聯機·產物含 chaseState 接口', online.includes('chaseState'), null);
    ok('聯機·產物含學生證笑臉', online.includes('學生證 STUDENT ID 2005'), null);
    ok('聯機·產物含證件名字與分數', online.includes('李秀蘭') && online.includes('NOT VALID'), null);
    ok('聯機·產物含追擊實體構建', online.includes('chaseFaceTex') && online.includes('chaseUniformTex'), null);
    ok('聯機·產物含相位故障', online.includes('CHASE.glitches'), null);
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
