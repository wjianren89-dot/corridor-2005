'use strict';
/* ============================================================================
 * maze-online-view.cjs — 聯機版真實瀏覽器驗證（WebGL 渲染 + 兩人連線）
 * 用法： node 03-tests/maze-online-view.cjs
 * ==========================================================================*/
const { chromium } = require('playwright');
const http = require('http');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const app = require(path.join(root, '07-server/server.js'));
const shots = process.env.MAZE_SHOT_DIR || 'D:/42629/jingju-maze';
fs.mkdirSync(shots, { recursive: true });

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; failures.push(name); console.log('FAIL ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const server = http.createServer(app);
  app.attachMazeWs(server);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const url = 'http://127.0.0.1:' + port + '/maze-online';
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const p1 = await ctx.newPage(), p2 = await ctx.newPage();
    const errs = [], reqs = [];
    for (const p of [p1, p2]) {
      p.on('pageerror', e => errs.push(e.message));
      p.on('console', m => { if (m.type() === 'error') errs.push('console:' + m.text()); });
      p.on('request', r => reqs.push(r.url()));
    }
    await p1.goto(url, { waitUntil: 'load' });
    await p1.waitForFunction(() => !!window.__MZNET, { timeout: 30000 });
    await p2.goto(url, { waitUntil: 'load' });
    await p2.waitForFunction(() => !!window.__MZNET, { timeout: 30000 });

    const boot = await p1.evaluate(() => ({
      three: window.THREE && window.THREE.REVISION,
      mz: !!window.MZ, net: !!window.__MZNET,
      loops: window.MZ.LOOP_PRESETS.length,
    }));
    ok('模組掛載 three r170 + 共享層 + 聯機診斷', boot.three === '170' && boot.mz && boot.net, boot);
    ok('標題頁為大廳狀態', await p1.evaluate(() => window.__MZNET.info().phase === 'lobby'));
    const external = reqs.filter(u => !u.startsWith('http://127.0.0.1:') && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('ws://'));
    ok('零外部請求（僅本機 + WS）', external.length === 0, external.slice(0, 3));
    await p1.screenshot({ path: path.join(shots, 'online-0-lobby.png') });

    // ---- 建立 / 加入房間 ----
    await p1.click('#mz-create');
    await p1.waitForFunction(() => !!window.__MZNET.S.code, { timeout: 8000 });
    const code = await p1.evaluate(() => window.__MZNET.S.code);
    ok('建立房間取得 6 位房間碼', /^[A-Z0-9]{6}$/.test(code), code);
    await p2.fill('#mz-code', code);
    await p2.click('#mz-join');
    await p2.waitForFunction(() => window.__MZNET.S.id > 0 && !!window.__MZNET.S.code, { timeout: 8000 });
    const info2 = await p2.evaluate(() => window.__MZNET.info());
    ok('第二人進入同房間且非房主', info2.code === code && info2.host === false,
      { code: info2.code, host: info2.host, name: '勘查員（與房主同名）' });
    await sleep(300);

    // ---- 開局 ----
    await p1.click('#mz-start');
    await p1.waitForFunction(() => window.__MZNET.info().phase === 'playing', { timeout: 10000 });
    await p2.waitForFunction(() => window.__MZNET.info().phase === 'playing', { timeout: 10000 });
    await sleep(1400);
    const i1 = await p1.evaluate(() => window.__MZNET.info());
    const i2 = await p2.evaluate(() => window.__MZNET.info());
    ok('兩端同種子同尺寸', i1.seed === i2.seed && i1.n === i2.n, { seed: i1.seed, n: i1.n });
    ok('兩端都收到 ≥3 幀快照', i1.snapCount >= 3 && i2.snapCount >= 3, { a: i1.snapCount, b: i2.snapCount });
    ok('兩端看到 2 名玩家', i1.players === 2 && i2.players === 2, { a: i1.players, b: i2.players });
    ok('兩端怪物數一致（服務端權威）', i1.monsters === i2.monsters && i1.monsters >= 1, i1.monsters);

    // 防回歸：同名玩家不可雙房主（舊版用 name 判定）
    const hostStars = await p1.evaluate(() =>
      (document.getElementById('mz-players').textContent.match(/★/g) || []).length);
    ok('房間內僅 1 名房主（hostId 判定）', hostStars === 1, hostStars);

    // 防回歸：怪物出生點須遠離玩家，開局不得被貼臉擊倒
    const spawnSafe = await p1.evaluate(() => {
      const N = window.__MZNET, s = N.S.vault.latest();
      if (!s) return { ok: false, reason: 'no snapshot' };
      const downed = s.players.filter(p => p.flags & N.MZ.F.DOWNED).length;
      let minD = Infinity;
      s.players.forEach(p => s.monsters.forEach(m => {
        minD = Math.min(minD, Math.hypot(p.x - m.x, p.z - m.z));
      }));
      return { ok: downed === 0 && minD > 3, downed: downed, minD: minD };
    });
    ok('開局無人倒地且怪物遠離出生點', spawnSafe.ok, spawnSafe);

    ok('WebGL 真的在畫（draw calls > 0）', i1.drawCalls > 0, { calls: i1.drawCalls, tris: i1.triangles });
    ok('體積光錐存在且 opacity > 0', i1.hasCone && i1.coneOpacity > 0, i1.coneOpacity);
    ok('PointLight 固定 3 盞（著色器鐵律）', i1.pointLights === 3, i1.pointLights);
    ok('遊戲中 HUD／OSD 可見', await p1.evaluate(() =>
      getComputedStyle(document.getElementById('mz-hud')).display !== 'none' &&
      document.getElementById('mz-osd').textContent.includes('LOOP')));
    await p1.screenshot({ path: path.join(shots, 'online-1-corridor.png') });

    // ---- 手電開關 → 服務端 flags + 光錐 opacity（兩層都要驗證） ----
    const lit0 = await p1.evaluate(() => window.__MZNET.R.coneMat.uniforms.uOpacity.value);
    await p1.evaluate(() => { window.__MZNET.S.flashWanted = false; window.__MZNET.send({ t: 'flash', on: false }); });
    await sleep(300);
    const lit1 = await p1.evaluate(() => {
      const N = window.__MZNET, s = N.S.vault.latest();
      const me = s && s.players.find(p => p.id === N.S.id);
      return {
        cone: N.R.coneMat.uniforms.uOpacity.value,
        srvLightOn: me ? !!(me.flags & N.MZ.F.LIGHT_ON) : null,
        srvDowned: me ? !!(me.flags & N.MZ.F.DOWNED) : null,
      };
    });
    ok('關手電 → 服務端清 LIGHT_ON 且體積光錐熄滅',
      lit1.cone < lit0 && lit1.srvLightOn === false,
      { before: lit0, after: lit1.cone, srvLightOn: lit1.srvLightOn, srvDowned: lit1.srvDowned });
    await p1.evaluate(() => { window.__MZNET.S.flashWanted = true; window.__MZNET.send({ t: 'flash', on: true }); });
    await sleep(200);

    // ---- 5 組 35mm 分級切換（凍結快照回拉，單純驗證分級本身） ----
    const cssBefore = await p1.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--red').trim());
    await p1.evaluate(() => { window.__MZNET.freezeLoop(true); window.__MZNET.applyLoop(2); });
    // OSD 時間碼由 requestAnimationFrame 更新；背景分頁可能節流，改為等到它真的刷新
    await p1.waitForFunction(() => document.getElementById('mz-clock').textContent.includes('23:59'), { timeout: 5000 }).catch(() => {});
    const cssAfter = await p1.evaluate(() => ({
      red: getComputedStyle(document.documentElement).getPropertyValue('--red').trim(),
      osd: document.getElementById('mz-loop').textContent,
      clock: document.getElementById('mz-clock').textContent,
      loopId: window.__MZNET.S.loopId,
    }));
    ok('LOOP 03 切換紅廊分級、OSD 與時間碼',
      parseFloat(cssAfter.red) > parseFloat(cssBefore) &&
      cssAfter.osd.includes('RED HELL') && cssAfter.clock.includes('23:59') &&
      cssAfter.loopId === 2, cssAfter);
    await p1.screenshot({ path: path.join(shots, 'online-2-redhell.png') });
    await p1.evaluate(() => { window.__MZNET.applyLoop(0); window.__MZNET.freezeLoop(false); });

    // ---- 8 條預設喊話：真實轉發 / 8m 距離衰減 / 近距隊友氣泡 ----
    await p1.evaluate(() => window.__MZNET.send({ t: 'shout', i: 0 }));
    await sleep(300);
    const bubbleSelf = await p1.locator('.mz-bubble').count();
    ok('預設喊話真實轉發（發送端收到廣播氣泡）', bubbleSelf > 0, bubbleSelf);
    // 距離閾值用確定的 40m 注入幀驗證，避免隨機出生點恰好小於 8m 造成抖動；
    // 真實轉發已由上面 bubbleSelf 驗證。
    const bubbleFar = await p2.evaluate(() => {
      const N = window.__MZNET;
      document.querySelectorAll('.mz-bubble').forEach(e => e.remove());
      N.onText(JSON.stringify({ t: 'shout', id: 998, i: 0, x: N.S.predX + 40, z: N.S.predZ + 40, name: '遠方' }));
      return document.querySelectorAll('.mz-bubble').length;
    });
    ok('8m 外隊友看不到氣泡（距離衰減設計）', bubbleFar === 0, bubbleFar);
    // 注入一幀「隊友就在身邊」的 shout，驗證隊友端氣泡渲染鏈路
    const bubbleNear = await p2.evaluate(() => {
      const N = window.__MZNET;
      N.onText(JSON.stringify({
        t: 'shout', id: 999, i: 0, x: N.S.predX + 1, z: N.S.predZ, name: '隊員',
      }));
      return document.querySelectorAll('.mz-bubble').length;
    });
    ok('隊友近距喊話在隊友端產生氣泡', bubbleNear > 0, bubbleNear);

    // ---- 撕碎照片 UI ----
    ok('照片網格 6 片齊全', await p1.locator('#mz-ph-grid .mz-ph').count() === 6);
    await p1.evaluate(() => window.__MZNET.scare(1));
    await sleep(80);
    ok('突臉層可觸發', await p1.locator('#mz-face.on').count() === 1);
    await p1.screenshot({ path: path.join(shots, 'online-3-face.png') });
    await sleep(500);

    // ---- 全程無 JS 例外 ----
    ok('全程無 JavaScript 例外', errs.length === 0, errs.slice(0, 4));
    console.log('\n截圖輸出：' + shots + '/online-*.png');
  } catch (e) {
    fail++; failures.push('例外：' + e.message);
    console.error('[EXCEPTION]', e.stack);
  } finally {
    if (browser) await browser.close();
    for (const r of app._mazeHub.rooms.values()) r.destroy();
    server.close();
  }
  console.log('\n' + pass + ' / ' + (pass + fail) + ' PASS');
  if (failures.length) { console.log('失敗：'); failures.forEach(f => console.log('  - ' + f)); }
  process.exit(fail ? 1 : 0);
})();
