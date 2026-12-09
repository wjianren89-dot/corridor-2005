// 「長廊 · 2005」恐怖迷宮回歸測試
// 驗證：離線單檔、迷宮可玩性、核心機制、狀態機、畫面可讀性。
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const root = path.resolve(__dirname, '..');
const shots = process.env.MAZE_SHOT_DIR || 'D:/42629/jingju-maze';
fs.mkdirSync(shots, { recursive: true });

const rows = [];
function ok(name, cond, extra) {
  rows.push({ name, ok: !!cond, extra: extra || null });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + JSON.stringify(extra) : ''));
}

(async () => {
  const b = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--enable-unsafe-swiftshader']
  });
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [], reqs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console:' + m.text()); });
  page.on('request', r => reqs.push(r.url()));

  const url = pathToFileURL(path.join(root, '05-delivery/maze.html')).href + '?safe=1';
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__MZ, { timeout: 30000 }).catch(() => {});

  // ---------- 1. 載入與離線 ----------
  const boot = await page.evaluate(() => ({
    mz: !!window.__MZ, three: window.THREE && window.THREE.REVISION,
    mode: window.__MZ && window.__MZ.state.mode
  }));
  ok('模組掛載（three r170 + __MZ）', boot.mz && boot.three === '170', boot);
  const external = reqs.filter(u => !u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:'));
  ok('零外部請求（完全離線）', external.length === 0, { total: reqs.length, external: external.slice(0, 3) });
  ok('初始為標題畫面', boot.mode === 'title', { mode: boot.mode });

  // ---------- 2. 迷宮結構 ----------
  const mz = await page.evaluate(() => {
    const M = window.__MZ, g = M.maze, NN = g.length;
    let walls = 0;
    for (let y = 0; y < NN; y++) for (let x = 0; x < NN; x++) {
      if (g[y][x].N) walls++;
      if (g[y][x].W) walls++;
      if (x === NN - 1 && g[y][x].E) walls++;
      if (y === NN - 1 && g[y][x].S) walls++;
    }
    return {
      cells: NN * NN, size: NN, walls,
      conn: M.connected(),
      tapes: M.tapeCells, exit: M.exitCell, start: M.startCell,
      far: M.pathLen(M.startCell, M.exitCell)
    };
  });
  ok('迷宮每一格都可達（無孤島）', mz.conn.all, mz.conn);
  // 完美迷宮的內部牆數 = 2*n*(n-1) - (n*n-1)；打通環路後應明顯少於此值
  // 完美迷宮（生成樹）的「內部」牆數；外圈邊界牆 4n 要扣掉再比
  const perfect = 2 * mz.size * (mz.size - 1) - (mz.size * mz.size - 1);
  const inner = mz.walls - 4 * mz.size;
  ok('存在環路（不是純樹狀迷宮，能逃）', inner < perfect,
    { innerWalls: inner, perfectTreeWalls: perfect, loopBudget: perfect - inner });
  const uniq = new Set(mz.tapes.map(t => t.join(','))).size;
  ok('5 支磁帶位置互不重複', mz.tapes.length === 5 && uniq === 5, { n: mz.tapes.length, uniq });
  ok('出口離起點足夠遠（≥30 格）', mz.far >= 30, { far: mz.far });
  const tapeFar = await page.evaluate(() => {
    const M = window.__MZ;
    return M.tapeCells.map(t => M.pathLen(M.startCell, t));
  });
  ok('磁帶不會全部堆在起點旁', Math.min(...tapeFar) >= 6, { dists: tapeFar });

  // ---------- 3. 進遊戲 ----------
  await page.evaluate(() => window.__MZ.start());
  await page.waitForTimeout(900);
  const playing = await page.evaluate(() => ({ mode: window.__MZ.state.mode, batt: window.__MZ.state.batt }));
  ok('按下開始 → 進入 playing', playing.mode === 'playing', playing);
  ok('電量初始為滿', playing.batt > 0.98, { batt: playing.batt });

  // 找最長直線，站到走廊起點（後續量測都在同一個可讀機位）
  const view = await page.evaluate(() => {
    const M = window.__MZ, g = M.maze, NN = g.length;
    const order = [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]];
    let best = { run: 0 };
    for (let y = 0; y < NN; y++) for (let x = 0; x < NN; x++) for (const dd of order) {
      const [d, dx, dy] = dd;
      if (g[y][x][d]) continue;
      let n = 0, cx = x, cy = y;
      while (n < 14) {
        if (g[cy][cx][d]) break;
        cx += dx; cy += dy;
        if (cx < 0 || cy < 0 || cx >= NN || cy >= NN) break;
        n++;
        if (g[cy][cx][d]) break;
      }
      if (n > best.run) best = { run: n, x, y, d: dd };
    }
    M.go(best.x, best.y);
    M.look(Math.atan2(-best.d[1], -best.d[2]), 0);
    M.freezeMonster(true);
    M.moveMonster(0, 0);
    return best;
  });
  await page.waitForTimeout(700);

  // 這套美術大半畫面是純黑，用「整體均值」量不出可讀性；
  // 改看亮部分位數（p95 / p99）與過曝比例。
  const px = async () => page.evaluate(() => {
    const cv = window.__MZ.renderer().domElement;
    const c = document.createElement('canvas'); c.width = 96; c.height = 54;
    const g = c.getContext('2d'); g.drawImage(cv, 0, 0, 96, 54);
    const d = g.getImageData(0, 0, 96, 54).data;
    const lum = [];
    let over = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
      lum.push(l); if (l > 246) over++;
    }
    lum.sort((a, b) => a - b);
    const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
    return {
      mean, over: over / lum.length,
      p95: lum[Math.floor(lum.length * 0.95)],
      p99: lum[Math.floor(lum.length * 0.99)],
      litPct: lum.filter(v => v > 30).length / lum.length
    };
  });

  await page.screenshot({ path: path.join(shots, '01-corridor.png') });
  const lit = await px();
  // 這套美術的策略是「近處看得清、遠處絕對黑」，所以門檻要對齊這個意圖，
  // 而不是把整體均值拉到一般遊戲的水準。
  ok('畫面可讀（亮部 p95 > 45，走廊兩側看得見）', lit.p95 > 45,
    { p95: +lit.p95.toFixed(0), p99: +lit.p99.toFixed(0), mean: +lit.mean.toFixed(1) });
  ok('黑色佔比合理（暗是刻意的，但不能全黑）', lit.mean > 8 && lit.litPct > 0.15,
    { mean: +lit.mean.toFixed(1), litPct: +(lit.litPct * 100).toFixed(1) });
  ok('沒有大面積過曝（純白 < 6%）', lit.over < 0.06, { overPct: +(lit.over * 100).toFixed(1) });

  // ---------- 4. 手電筒 ----------
  const before = await px();
  await page.evaluate(() => {
    window.__MZ.state.flashOn = false;
  });
  await page.waitForTimeout(500);
  const dark = await px();
  ok('關掉手電筒畫面顯著變暗', dark.p95 < before.p95 * 0.55,
    { p95on: +before.p95.toFixed(0), p95off: +dark.p95.toFixed(0) });
  await page.evaluate(() => { window.__MZ.state.flashOn = true; });
  await page.waitForTimeout(400);

  // ---------- 5. 理智 / 電量 ----------
  await page.evaluate(() => window.__MZ.setSanity(100));
  await page.waitForTimeout(1200);
  const batt = await page.evaluate(() => window.__MZ.state.batt);
  ok('電量隨時間下降', batt < 0.999, { batt: +batt.toFixed(4) });

  // 盯著怪物看 → 理智掉
  const sanityProbe = await page.evaluate(async (v) => {
    const M = window.__MZ;
    M.freezeMonster(true);
    M.setSanity(100);
    M.go(v.x, v.y);
    M.look(Math.atan2(-v.d[1], -v.d[2]), 0);
    // 放在同一條直線走廊的 3 格之外 → 保證 losClear 成立
    const mx = v.x + v.d[1] * 3, my = v.y + v.d[2] * 3;
    M.moveMonster(mx, my);
    await new Promise(r => setTimeout(r, 1600));
    return { sanity: M.state.sanity, mon: [mx, my] };
  }, view);
  ok('盯著怪物 → 理智下降', sanityProbe.sanity < 97, { sanity: +sanityProbe.sanity.toFixed(1), mon: sanityProbe.mon });

  // ---------- 6. 拾取磁帶 ----------
  await page.evaluate(() => { window.__MZ.setSanity(100); });
  const pick = await page.evaluate(async () => {
    const M = window.__MZ;
    const [tx, ty] = M.tapeCells[0];
    M.go(tx, ty);
    await new Promise(r => setTimeout(r, 400));
    return { tapes: M.state.tapes, hud: document.getElementById('mz-tape-n').textContent };
  });
  ok('走過磁帶自動拾取，計數 +1', pick.tapes === 1 && pick.hud === '1', pick);

  // ---------- 7. 出口未解鎖 ----------
  const locked = await page.evaluate(async () => {
    const M = window.__MZ;
    const [ex, ey] = M.exitCell;
    M.moveMonster(0, 0);
    M.go(ex, ey);
    await new Promise(r => setTimeout(r, 900));
    return {
      mode: M.state.mode, tapes: M.state.tapes,
      sub: document.getElementById('mz-sub').textContent
    };
  });
  ok('磁帶未集滿時出口不開（不會誤判勝利）', locked.mode === 'playing', { mode: locked.mode, sub: locked.sub.slice(0, 24) });

  // ---------- 8. 集滿 → 通關 ----------
  const win = await page.evaluate(async () => {
    const M = window.__MZ;
    for (const [tx, ty] of M.tapeCells) {
      M.go(tx, ty);
      await new Promise(r => setTimeout(r, 260));
    }
    const [ex, ey] = M.exitCell;
    M.go(ex, ey);
    await new Promise(r => setTimeout(r, 1600));
    return {
      tapes: M.state.tapes, mode: M.state.mode,
      screen: document.getElementById('mz-screen').className,
      text: document.getElementById('mz-screen').textContent.slice(0, 40)
    };
  });
  await page.screenshot({ path: path.join(shots, '02-win.png') });
  ok('集滿 5 支磁帶並抵達出口 → 勝利', win.tapes === 5 && win.mode === 'won', { tapes: win.tapes, mode: win.mode });
  ok('勝利畫面出現', /勝利|你出來了/.test(win.text) || win.screen.includes('on'), { text: win.text.replace(/\s+/g, ' ').trim() });

  // ---------- 9. 死亡 ----------
  await page.evaluate(() => window.__MZ.start());
  await page.waitForTimeout(800);
  const dead = await page.evaluate(async () => {
    const M = window.__MZ;
    M.freezeMonster(false);
    M.go(11, 11);
    M.look(0, 0);
    M.moveMonster(11, 11);      // 同一格 → 下一幀就判定抓住
    await new Promise(r => setTimeout(r, 1800));
    return {
      mode: M.state.mode,
      text: document.getElementById('mz-screen').textContent.slice(0, 40)
    };
  });
  await page.screenshot({ path: path.join(shots, '03-death.png') });
  ok('怪物貼身 → 死亡', dead.mode === 'dead', { mode: dead.mode });
  ok('死亡畫面出現', /你停在這裡/.test(dead.text), { text: dead.text.replace(/\s+/g, ' ').trim() });

  // ---------- 10. 無錯誤 ----------
  ok('全程無 JS 例外', errs.length === 0, errs.slice(0, 3));

  await b.close();
  const pass = rows.filter(r => r.ok).length;
  fs.writeFileSync(path.join(__dirname, 'maze-results.json'),
    JSON.stringify({ total: rows.length, pass, fail: rows.filter(r => !r.ok).map(r => r.name), rows }, null, 1));
  console.log(`\n${pass}/${rows.length} PASS`);
  process.exit(pass === rows.length ? 0 : 1);
})();
