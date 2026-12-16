'use strict';
/* ============================================================================
 * maze-lobby3d.cjs — FBX 等待大廳雙軌驗證（單機待機 + 聯機等待）
 * 用法： node 03-tests/maze-lobby3d.cjs
 * ==========================================================================*/
const { chromium } = require('playwright');
const http = require('http');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const app = require(path.join(root, '07-server/server.js'));
const shots = process.env.MAZE_SHOT_DIR || path.join(root, '.tmp-playwright');
fs.mkdirSync(shots, { recursive: true });

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; failures.push(name); console.log('FAIL ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

(async () => {
  const server = http.createServer(app);
  app.attachMazeWs(server);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const errs = [], reqs = [];

    // ---------------- 單機待機 ----------------
    const solo = await ctx.newPage();
    solo.on('pageerror', e => errs.push('solo:' + e.message));
    solo.on('console', m => { if (m.type() === 'error') errs.push('solo:console:' + m.text()); });
    solo.on('request', r => reqs.push(r.url()));
    await solo.goto(base + '/maze', { waitUntil: 'load' });
    await solo.waitForFunction(() => !!window.__MZ, { timeout: 40000 });
    await solo.waitForFunction(() => {
      const s = window.__MZ.lobby3d && window.__MZ.lobby3d();
      return s && (s.ready || s.error);
    }, { timeout: 40000 });
    const soloState = await solo.evaluate(() => window.__MZ.lobby3d());
    ok('單機：FBX 大廳 GLB 載入成功', soloState.ready && !soloState.error, soloState);
    ok('單機：場景含真實幾何', soloState.meshes > 0 && soloState.tris > 1000, { meshes: soloState.meshes, tris: soloState.tris });
    ok('單機：待機時大廳啟動', soloState.active, { active: soloState.active });
    await solo.screenshot({ path: path.join(shots, 'lobby3d-solo.png') });
    await solo.evaluate(() => window.__MZ.start());
    await solo.waitForFunction(() => window.__MZ.state.mode === 'playing', { timeout: 10000 });
    const soloPlaying = await solo.evaluate(() => window.__MZ.lobby3d());
    ok('單機：開局後大廳退場', soloPlaying.active === false, soloPlaying);

    // ---------------- 聯機等待 ----------------
    const net = await ctx.newPage();
    net.on('pageerror', e => errs.push('net:' + e.message));
    net.on('console', m => { if (m.type() === 'error') errs.push('net:console:' + m.text()); });
    net.on('request', r => reqs.push(r.url()));
    await net.goto(base + '/maze-online', { waitUntil: 'load' });
    await net.waitForFunction(() => !!window.__MZNET, { timeout: 40000 });
    await net.waitForFunction(() => {
      const s = window.__MZNET.info().lobby3d;
      return s && (s.ready || s.error);
    }, { timeout: 40000 });
    const netState = await net.evaluate(() => window.__MZNET.info().lobby3d);
    ok('聯機：FBX 大廳 GLB 載入成功', netState.ready && !netState.error, netState);
    ok('聯機：等待介面套用 3D 樣式', await net.evaluate(() =>
      document.getElementById('mz-screen').classList.contains('mz-lobby3d-on')));
    await net.screenshot({ path: path.join(shots, 'lobby3d-online.png') });
    const netBoot = await net.evaluate(() => window.__MZNET.info());
    ok('聯機：仍處於 lobby 階段', netBoot.phase === 'lobby', { phase: netBoot.phase });

    const external = reqs.filter(u => !u.startsWith(base) &&
      !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('ws://'));
    ok('零外部請求', external.length === 0, external.slice(0, 3));
    ok('無 JS 例外', errs.length === 0, errs.slice(0, 5));
  } catch (e) {
    ok('測試流程完成', false, String(e && e.stack || e));
  } finally {
    if (browser) await browser.close();
    await new Promise(r => server.close(r));
  }
  console.log('\n' + pass + '/' + (pass + fail) + ' passed');
  if (fail) { console.log('FAILED: ' + failures.join(' | ')); process.exit(1); }
})();
