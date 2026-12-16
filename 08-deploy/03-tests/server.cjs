// 《長廊 · 2005》服務端驗證：大廳首頁 + 存檔 API + 排行榜 + 迷宮路由
// 需先啟動 07-server（測試會自動 spawn 一個臨時實例，埠 8791）
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const http = require('http');
const assert = require('assert');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SERVER = path.join(ROOT, '07-server');
const PORT = 8791;
const BASE = 'http://127.0.0.1:' + PORT;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const SHOTS = path.join(ROOT, '06-temp/game-qa');

function get(url, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers }, res => {
      let d = ''; res.on('data', c => d += c); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: d }));
    }).on('error', reject);
  });
}
function req(method, url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : '';
    const r = http.request(url, {
      method, headers: { 'Content-Type': 'application/json', ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}), ...headers }
    }, res => {
      let d = ''; res.on('data', c => d += c); res.on('end', () => resolve({ status: res.statusCode, body: d, json: () => { try { return JSON.parse(d); } catch (e) { return null; } } }));
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const checks = [], errors = [];
  async function check(name, fn) {
    try { await fn(); checks.push(name); console.log('  ✓ ' + name); }
    catch (e) { errors.push(name + ': ' + e.message); console.log('  ✗ ' + name + ' — ' + e.message); }
  }

  const proc = spawn(process.execPath, ['server.js'], {
    cwd: SERVER, env: { ...process.env, PORT: String(PORT), JINGJU_TEST: '1', JINGJU_QUIET: '1' }, stdio: 'ignore'
  });
  let up = false;
  for (let i = 0; i < 30; i++) {
    try { const r = await get(BASE + '/api/health'); if (r.status === 200) { up = true; break; } } catch (e) {}
    await sleep(200);
  }
  if (!up) { console.error('服務端啟動失敗'); proc.kill(); process.exit(1); }
  await req('POST', BASE + '/api/_reset');

  try {
    console.log('\n[1] API 與大廳首頁');
    const health = JSON.parse((await get(BASE + '/api/health')).body);
    await check('健康檢查回報服務版本與任務數', () => {
      assert.equal(health.ok, true); assert.equal(health.service, 'corridor-2005-server');
      assert.equal(health.missions, 3);
    });

    const catalog = JSON.parse((await get(BASE + '/api/catalog')).body);
    await check('/api/catalog 仍提供相容資料', () => {
      assert.equal(catalog.missions.length, 3);
      assert.deepEqual(catalog.residents.map(r => r.name), ['小安', '阿澄', '海晴']);
      assert.equal(catalog.furniture.length, 11);
    });

    const home = await get(BASE + '/');
    await check('大廳首頁是 text/html 且不快取', () => {
      assert.equal(home.status, 200);
      assert.ok(/text\/html/.test(home.headers['content-type']));
      assert.equal(home.headers['cache-control'], 'no-store');
    });
    await check('首屏為《長廊 · 2005》大廳且含雙入口', () => {
      assert.ok(home.body.includes('長廊'), '應含長廊品牌');
      assert.ok(home.body.includes('CORRIDOR 2005'), '應含英文標識');
      assert.ok(home.body.includes('href="/maze"'), '應含單機入口');
      assert.ok(home.body.includes('href="/maze-online"'), '應含聯機入口');
    });
    await check('大廳已全面覆蓋舊品牌', () => {
      assert.ok(!home.body.includes('境居'), '不應出現境居');
      assert.ok(!home.body.includes('JINGJU MISSION'), '不應出現舊英文標識');
      assert.ok(!home.body.includes('三維家居'), '不應出現舊家居主題');
    });
    await check('大廳寫入 clientId Cookie', () => {
      const c = home.headers['set-cookie'] ? home.headers['set-cookie'].join(';') : '';
      assert.ok(/corridor2005_client=/.test(c));
    });

    console.log('\n[2] 存檔 API CRUD 與隔離');
    const save1 = { version: 1, best: [3, 0, 0], active: 0, elapsed: 120, scene: { version: 4, layoutId: 'apt90', items: [] } };
    const put1 = await req('POST', BASE + '/api/save', { clientId: 'client-A', save: save1 }, { 'X-Client-Id': 'client-A' });
    await check('POST /api/save 寫入成功', () => { assert.equal(put1.status, 200); assert.equal(put1.json().ok, true); });

    const getA = JSON.parse((await get(BASE + '/api/save?clientId=client-A')).body);
    await check('GET /api/save 讀回完整存檔', () => {
      assert.equal(getA.save.data.best[0], 3);
      assert.equal(getA.save.data.elapsed, 120);
      assert.ok(getA.save.updatedAt);
    });

    await req('POST', BASE + '/api/save', { clientId: 'client-B', save: { version: 1, best: [1, 0, 0], active: 0, elapsed: 60, scene: { version: 4, layoutId: 'apt90', items: [] } } }, { 'X-Client-Id': 'client-B' });
    const getB = JSON.parse((await get(BASE + '/api/save?clientId=client-B')).body);
    await check('不同 clientId 存檔互相隔離', () => {
      assert.equal(getB.save.data.best[0], 1);
      assert.equal(getA.save.data.best[0], 3);
    });

    const bad = await req('POST', BASE + '/api/save', { clientId: 'bad', save: { foo: 1 } }, { 'X-Client-Id': 'bad' });
    await check('拒絕格式錯誤的存檔', () => { assert.equal(bad.status, 400); assert.equal(bad.json().ok, false); });

    console.log('\n[3] 排行榜 API');
    await req('POST', BASE + '/api/submit', { clientId: 'client-A', name: '阿哲', mission: 0, stars: 3, score: 98, elapsed: 100, itemCount: 5 });
    await req('POST', BASE + '/api/submit', { clientId: 'client-B', name: '小美', mission: 0, stars: 2, score: 90, elapsed: 90, itemCount: 4 });
    await req('POST', BASE + '/api/submit', { clientId: 'client-A', name: '阿哲', mission: 0, stars: 1, score: 60, elapsed: 200, itemCount: 2 });
    const board = JSON.parse((await get(BASE + '/api/leaderboard?mission=0')).body);
    await check('排行榜按星級/分數排序', () => {
      assert.equal(board.entries.length, 2);
      assert.equal(board.entries[0].name, '阿哲');
      assert.equal(board.entries[0].stars, 3);
      assert.equal(board.entries[1].stars, 2);
    });
    await check('同 client 同關卡只保留最佳成績', () => {
      assert.equal(board.entries.filter(e => e.clientId === 'client-A').length, 1);
      assert.equal(board.entries[0].score, 98);
    });
    const allBoard = JSON.parse((await get(BASE + '/api/leaderboard')).body);
    await check('不帶 mission 回傳全部關卡榜', () => { assert.ok(allBoard.entries['0']); });
    const badSubmit = await req('POST', BASE + '/api/submit', { mission: 9, stars: 3 });
    await check('拒絕越界的提交', () => { assert.equal(badSubmit.status, 400); });

    console.log('\n[4] 瀏覽器大廳與設定面板');
    const browser = await chromium.launch({ headless: true, executablePath: EDGE, args: ['--enable-unsafe-swiftshader'] });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);
    await check('大廳標題與三個入口可見', async () => {
      const title = await page.locator('h1.title').innerText();
      assert.ok(title.includes('2005'), title);
      assert.equal(await page.locator('.acts .btn').count(), 3);
    });
    await page.screenshot({ path: path.join(SHOTS, '53-server-lobby.png') });
    await check('設定面板可開啟', async () => {
      await page.locator('#lobbySettings').click();
      await page.waitForTimeout(200);
      assert.equal(await page.locator('#mz-settings.on').count(), 1);
    });
    await check('設定面板含五分頁', async () => {
      assert.equal(await page.locator('#mz-settings .mzs-tab').count(), 5);
      const tabs = await page.locator('#mz-settings .mzs-tab').allInnerTexts();
      assert.ok(tabs.some(t => t.includes('畫面')));
      assert.ok(tabs.some(t => t.includes('無障礙')));
    });
    await check('設定面板可關閉', async () => {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      assert.equal(await page.locator('#mz-settings.on').count(), 0);
    });
    await check('設定持久化到 localStorage', async () => {
      const saved = await page.evaluate(() => !!localStorage.getItem('corridor2005.settings.v1'));
      assert.equal(saved, true);
    });
    await check('瀏覽器無 JavaScript 例外', () => { assert.deepEqual(pageErrors, []); });

    await browser.close();
  } catch (e) {
    errors.push('執行異常: ' + e.stack);
  } finally {
    proc.kill();
  }

  const result = { date: '2026-12-15', suite: 'server', checks, errors, port: PORT };
  fs.writeFileSync(path.join(__dirname, 'server-results.json'), JSON.stringify(result, null, 2));
  console.log('\n結果: ' + checks.length + ' 檢查通過, ' + errors.length + ' 失敗');
  if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
})();
