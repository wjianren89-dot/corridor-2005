'use strict';
/* ============================================================================
 * maze-pause.cjs — ESC 暫停選單回歸（單機 + 聯機）
 *   單機：Esc → 縱向選單（繼續 / 重新開始 / 選項設置 / 操作說明 / 返回主標題）
 *         + 當前局資訊、鍵盤導航、二次確認、設定往返、返回主標題後再開局、死亡畫面返回主標題
 *   聯機：Esc → 選單（繼續 / 選項設置 / 操作說明 / 離開房間），選單開啟時角色原地停住
 *         （20Hz 零輸入），設定關閉後回到選單，離開房間回大廳、不影響隊友
 * 用法： node 03-tests/maze-pause.cjs
 * ==========================================================================*/
const { chromium } = require('playwright');
const http = require('http');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const root = path.resolve(__dirname, '..');
const app = require(path.join(root, '07-server/server.js'));
const shots = path.join(root, 'output');
fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rows = [];
function ok(name, cond, extra) {
  rows.push({ name, ok: !!cond, extra: extra === undefined ? null : extra });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : ''));
}
const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
const flat = s => String(s || '').replace(/\s+/g, '');

/* ---------------- 單機 ---------------- */
async function testSolo(b, errs) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', e => errs.push('單機:' + e.message));
  await p.goto(pathToFileURL(path.join(root, '05-delivery/maze.html')).href + '?safe=1', { waitUntil: 'load' });
  await p.waitForFunction(() => !!window.__MZ, null, { timeout: 30000 });

  ok('單機·初始為標題畫面', await p.evaluate(() => window.__MZ.state.mode === 'title'));
  await p.evaluate(() => window.__MZ.start());
  await p.waitForFunction(() => window.__MZ.state.mode === 'playing', null, { timeout: 10000 });
  await sleep(250);

  /* 1 · Esc 打開暫停選單 */
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => window.__MZ.state.mode === 'paused', null, { timeout: 3000 });
  const s1 = await p.evaluate(() => {
    const st = window.__MZ.pauseState();
    const box = document.querySelector('#mz-screen .mz-pause');
    return { st, text: box ? box.textContent : '', hudOn: document.getElementById('mz-hud').classList.contains('on') };
  });
  ok('單機·Esc 進入暫停', s1.st.on && s1.st.view === 'menu', s1.st);
  ok('單機·暫停選單五個選項齊備', JSON.stringify(s1.st.items) === JSON.stringify(['mz-resume', 'mz-pm-restart', 'mz-set-open', 'mz-pm-help', 'mz-pm-title']), s1.st.items);
  const s1text = flat(s1.text);
  ok('單機·選項文字：繼續遊戲/重新開始/選項設置/操作說明/返回主標題', ['繼續遊戲', '重新開始', '選項設置', '操作說明', '返回主標題'].every(t => s1text.includes(t)), norm(s1.text).slice(0, 140));
  ok('單機·預設焦點在「繼續遊戲」、底噪已壓低', s1.st.focus === 'mz-resume' && s1.st.audioDucked === true, { focus: s1.st.focus, ducked: s1.st.audioDucked });

  /* 2 · 暫停時世界凍結 */
  const t0 = await p.evaluate(() => window.__MZ.state.time);
  await sleep(500);
  const t1 = await p.evaluate(() => window.__MZ.state.time);
  ok('單機·暫停時存活時間凍結', Math.abs(t1 - t0) < 0.02, { t0: +t0.toFixed(2), t1: +t1.toFixed(2) });
  await p.screenshot({ path: path.join(shots, 'esc-pause-solo.png') });

  /* 3 · Esc 再按一次 = 繼續遊戲 */
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => window.__MZ.state.mode === 'playing', null, { timeout: 3000 });
  ok('單機·暫停選單再按 Esc 回到走廊', await p.evaluate(() => window.__MZ.state.mode === 'playing' && !window.__MZ.pauseState().on && !window.__MZ.pauseState().audioDucked));

  /* 4 · 暫停面板顯示當前局資訊 */
  await p.evaluate(() => { window.__MZ.state.time = 100; window.__MZ.state.tapes = 3; });
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => window.__MZ.state.mode === 'paused', null, { timeout: 3000 });
  const stat = await p.evaluate(() => document.querySelector('#mz-screen .mz-pause').textContent);
  ok('單機·暫停面板顯示存活 / 磁帶 / 理智', flat(stat).includes('1:40') && flat(stat).includes('3/5') && flat(stat).includes('理智'), norm(stat).slice(0, 90));

  /* 5 · 選項設置：開啟 → 關閉後回到暫停選單 */
  await p.click('#mz-set-open');
  await p.waitForFunction(() => document.getElementById('mz-settings').classList.contains('on'), null, { timeout: 3000 });
  ok('單機·選單可開啟選項設置（仍為 paused）', await p.evaluate(() => document.getElementById('mz-settings').classList.contains('on') && window.__MZ.state.mode === 'paused'));
  await p.keyboard.press('Escape');
  await sleep(120);
  const back = await p.evaluate(() => ({ set: document.getElementById('mz-settings').classList.contains('on'), st: window.__MZ.pauseState(), mode: window.__MZ.state.mode }));
  ok('單機·設定關閉後回到暫停選單（未被 Esc 一併關掉）', back.set === false && back.mode === 'paused' && back.st.view === 'menu' && back.st.on && back.st.focus === 'mz-resume', back.st);

  /* 6 · 鍵盤導航：↑ ↓ 移動焦點、說明列跟隨 */
  await p.keyboard.press('ArrowDown');
  const nav1 = await p.evaluate(() => window.__MZ.pauseState());
  ok('單機·↓ 移到「重新開始」且說明列更新', nav1.focus === 'mz-pm-restart' && /重新開始/.test(nav1.desc || ''), { focus: nav1.focus, desc: nav1.desc });
  await p.keyboard.press('ArrowDown');
  ok('單機·↓ 移到「選項設置」', await p.evaluate(() => window.__MZ.pauseState().focus === 'mz-set-open'));
  await p.keyboard.press('ArrowUp');
  await p.keyboard.press('ArrowUp');
  ok('單機·↑ 回到「繼續遊戲」', await p.evaluate(() => window.__MZ.pauseState().focus === 'mz-resume'));

  /* 7 · 操作說明子頁 */
  await p.click('#mz-pm-help');
  const help = await p.evaluate(() => ({ st: window.__MZ.pauseState(), text: document.querySelector('#mz-screen .mz-pause').textContent }));
  ok('單機·操作說明子頁（顯示按鍵與提示）', help.st.view === 'help' && help.st.focus === 'mz-pm-help-back' && ['操作說明', 'WASD', '手電筒', '5支磁帶'].every(t => flat(help.text).includes(t)), { view: help.st.view, focus: help.st.focus });
  await p.keyboard.press('Escape');
  ok('單機·說明頁 Esc 退回主選單', await p.evaluate(() => { const s = window.__MZ.pauseState(); return s.view === 'menu' && s.focus === 'mz-resume'; }));

  /* 8 · 重新開始：二次確認（預設停在取消）→ 確認後重開本局 */
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  const cf1 = await p.evaluate(() => ({ st: window.__MZ.pauseState(), text: document.querySelector('#mz-screen .mz-pause').textContent }));
  ok('單機·重新開始需二次確認（預設焦點在取消）', cf1.st.view === 'confirm' && cf1.st.confirm === 'restart' && cf1.st.focus === 'mz-pm-confirm-no' && flat(cf1.text).includes('重新開始'), { confirm: cf1.st.confirm, focus: cf1.st.focus });
  await p.keyboard.press('Enter');                       // 取消
  ok('單機·確認框選取消 → 回主選單', await p.evaluate(() => { const s = window.__MZ.pauseState(); return s.view === 'menu' && s.focus === 'mz-resume'; }));
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  await p.keyboard.press('ArrowDown');                   // 取消 → 確認重開
  const yesId = await p.evaluate(() => (document.activeElement && document.activeElement.id) || null);
  await p.keyboard.press('Enter');
  await sleep(300);
  const restarted = await p.evaluate(() => ({ mode: window.__MZ.state.mode, on: window.__MZ.pauseState().on, time: window.__MZ.state.time, tapes: window.__MZ.state.tapes, hud: document.getElementById('mz-hud').classList.contains('on') }));
  ok('單機·確認重開 → 回到走廊且本局數值清空', yesId === 'mz-pm-confirm-yes' && restarted.mode === 'playing' && restarted.on === false && restarted.time < 2 && restarted.tapes === 0 && restarted.hud, restarted);

  /* 9 · 返回主標題：二次確認 → 回到標題 → 可再開局 */
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => window.__MZ.state.mode === 'paused', null, { timeout: 3000 });
  await p.click('#mz-pm-title');
  const cf2 = await p.evaluate(() => ({ st: window.__MZ.pauseState(), text: document.querySelector('#mz-screen .mz-pause').textContent }));
  ok('單機·返回主標題需二次確認（提示進度不保存）', cf2.st.view === 'confirm' && cf2.st.confirm === 'title' && cf2.st.focus === 'mz-pm-confirm-no' && flat(cf2.text).includes('本局進度不會保存'), { confirm: cf2.st.confirm, focus: cf2.st.focus });
  await p.screenshot({ path: path.join(shots, 'esc-pause-confirm.png') });
  await p.keyboard.press('Escape');                      // 回選單
  ok('單機·返回確認 Esc → 回主選單', await p.evaluate(() => { const s = window.__MZ.pauseState(); return s.view === 'menu' && s.focus === 'mz-resume'; }));
  await p.click('#mz-pm-title');
  await p.click('#mz-pm-confirm-yes');
  await sleep(350);
  const titled = await p.evaluate(() => ({
    mode: window.__MZ.state.mode,
    st: window.__MZ.pauseState(),
    text: document.getElementById('mz-screen').textContent,
    hud: document.getElementById('mz-hud').classList.contains('on'),
    osd: document.getElementById('mz-osd').classList.contains('on'),
    time: window.__MZ.state.time, tapes: window.__MZ.state.tapes, sanity: window.__MZ.state.sanity, batt: window.__MZ.state.batt
  }));
  ok('單機·返回主標題 → mode=title、HUD 收起、數值復位', titled.mode === 'title' && titled.st.on && titled.st.view === null && titled.hud === false && titled.osd === false && titled.time === 0 && titled.tapes === 0 && titled.sanity === 100 && titled.batt === 1, { mode: titled.mode, view: titled.st.view, hud: titled.hud, osd: titled.osd });
  ok('單機·標題面板恢復（可再推門進去）', flat(titled.text).includes('推門進去') && flat(titled.text).includes('長廊·2005'), norm(titled.text).slice(0, 60));
  await p.screenshot({ path: path.join(shots, 'esc-pause-back-title.png') });
  await p.click('#mz-start');
  await p.waitForFunction(() => window.__MZ.state.mode === 'playing', null, { timeout: 5000 });
  await sleep(250);
  ok('單機·從標題再次開局正常且 Esc 暫停仍可用', await p.evaluate(async () => {
    const a = window.__MZ.state.mode === 'playing' && document.getElementById('mz-hud').classList.contains('on');
    return a;
  }));
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => window.__MZ.state.mode === 'paused', null, { timeout: 3000 });
  ok('單機·再開局後 Esc 暫停正常', await p.evaluate(() => window.__MZ.pauseState().view === 'menu' && window.__MZ.pauseState().items.length === 5));
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => window.__MZ.state.mode === 'playing', null, { timeout: 3000 });

  /* 10 · 死亡畫面也有「返回主標題」 */
  const dead = await p.evaluate(async () => {
    const M = window.__MZ;
    M.freezeMonster(false);
    M.go(11, 11); M.look(0, 0); M.moveMonster(11, 11);
    await new Promise(r => setTimeout(r, 1900));
    return { mode: M.state.mode, hasBtn: !!document.getElementById('mz-to-title'), text: document.getElementById('mz-screen').textContent };
  });
  ok('單機·死亡畫面出現「返回主標題」', dead.mode === 'dead' && dead.hasBtn && flat(dead.text).includes('返回主標題'), { mode: dead.mode, hasBtn: dead.hasBtn });
  await p.click('#mz-to-title');
  await sleep(300);
  const deadBack = await p.evaluate(() => ({ mode: window.__MZ.state.mode, text: document.getElementById('mz-screen').textContent, hud: document.getElementById('mz-hud').classList.contains('on') }));
  ok('單機·死亡後返回主標題', deadBack.mode === 'title' && deadBack.hud === false && flat(deadBack.text).includes('推門進去'), { mode: deadBack.mode });

  await p.close();
}

/* ---------------- 聯機 ---------------- */
async function testOnline(b, errs) {
  const server = http.createServer(app);
  app.attachMazeWs(server);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const url = 'http://127.0.0.1:' + port + '/maze-online';
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p1 = await ctx.newPage(), p2 = await ctx.newPage();
  p1.on('pageerror', e => errs.push('聯機A:' + e.message));
  p2.on('pageerror', e => errs.push('聯機B:' + e.message));
  try {
    await p1.goto(url, { waitUntil: 'load' });
    await p1.waitForFunction(() => !!window.__MZNET, null, { timeout: 30000 });
    await p2.goto(url, { waitUntil: 'load' });
    await p2.waitForFunction(() => !!window.__MZNET, null, { timeout: 30000 });
    await p1.click('#mz-create');
    await p1.waitForFunction(() => !!window.__MZNET.S.code, null, { timeout: 8000 });
    const code = await p1.evaluate(() => window.__MZNET.S.code);
    await p2.fill('#mz-code', code);
    await p2.click('#mz-join');
    await p2.waitForFunction(() => window.__MZNET.S.id > 0 && !!window.__MZNET.S.code, null, { timeout: 8000 });
    await sleep(300);
    await p1.click('#mz-start');
    await p1.waitForFunction(() => window.__MZNET.info().phase === 'playing', null, { timeout: 10000 });
    await p2.waitForFunction(() => window.__MZNET.info().phase === 'playing', null, { timeout: 10000 });
    await sleep(900);

    const posFn = () => p1.evaluate(() => {
      const N = window.__MZNET, s = N.S.vault.latest();
      if (!s) return null;
      const me = s.players.find(x => x.id === N.S.id);
      return me ? { x: me.x, z: me.z } : null;
    });

    /* 1 · 按住方向鍵前進（出生點面向可能是牆，依序試 W/S/A/D 找一個走得動的方向）
     *     → Esc 開選單 → 角色必須停住（聯機不暫停世界，但人不能自己一直走） */
    const startPos = await posFn();
    let held = null;
    for (const key of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) {
      await p1.keyboard.down(key);
      await sleep(520);
      const cur = await posFn();
      const d = (cur && startPos) ? Math.hypot(cur.x - startPos.x, cur.z - startPos.z) : 0;
      if (d > 0.25) { held = key; break; }
      await p1.keyboard.up(key);
    }
    const moving = await posFn();
    await p1.keyboard.press('Escape');
    await p1.waitForFunction(() => window.__MZNET.menu.state().open === true, null, { timeout: 3000 });
    const m1 = await p1.evaluate(() => ({
      st: window.__MZNET.menu.state(), info: window.__MZNET.info(),
      on: document.getElementById('mz-pause').classList.contains('on'),
      text: document.getElementById('mz-pause').textContent
    }));
    ok('聯機·Esc 打開選單（資料仍為 playing，世界不暫停）', m1.on && m1.st.open && m1.st.view === 'menu' && m1.info.phase === 'playing' && m1.info.menu === true, m1.st);
    ok('聯機·選單四個選項齊備', JSON.stringify(m1.st.items) === JSON.stringify(['mz-pm-resume', 'mz-pm-settings', 'mz-pm-help', 'mz-pm-leave']), m1.st.items);
    ok('聯機·選單文字：繼續遊戲/選項設置/操作說明/離開房間', ['繼續遊戲', '選項設置', '操作說明', '離開房間'].every(t => flat(m1.text).includes(t)), norm(m1.text).slice(0, 120));
    ok('聯機·預設焦點在「繼續遊戲」', m1.st.focus === 'mz-pm-resume', m1.st.focus);
    ok('聯機·另一名玩家不受影響（仍在 playing、無選單）', await p2.evaluate(() => window.__MZNET.info().phase === 'playing' && window.__MZNET.info().menu === false));
    await sleep(450);                       // 等面板 mz-rise 進場動畫跑完再截圖
    await p1.screenshot({ path: path.join(shots, 'esc-pause-online.png') });

    await sleep(350);
    const a = await posFn();
    await sleep(850);
    const bpos = await posFn();
    await p1.keyboard.up(held || 'KeyW');
    const drift = Math.hypot(bpos.x - a.x, bpos.z - a.z);
    const movedBefore = Math.hypot(a.x - moving.x, a.z - moving.z) + Math.hypot(moving.x - startPos.x, moving.z - startPos.z);
    ok('聯機·開選單前確實有在移動（按鍵前進）', !!held && movedBefore > 0.25, { key: held, movedBefore: +movedBefore.toFixed(3) });
    ok('聯機·選單打開時角色停在原地（20Hz 送零輸入）', drift < 0.08, { drift: +drift.toFixed(3) });

    /* 2 · 鍵盤導航 */
    await p1.keyboard.press('ArrowDown');
    ok('聯機·↓ 移到「選項設置」', await p1.evaluate(() => window.__MZNET.menu.state().focus === 'mz-pm-settings'));
    await p1.keyboard.press('ArrowUp');
    ok('聯機·↑ 回到「繼續遊戲」', await p1.evaluate(() => window.__MZNET.menu.state().focus === 'mz-pm-resume'));

    /* 3 · 選項設置：開啟 → Esc 關閉後仍停在選單 */
    await p1.click('#mz-pm-settings');
    await p1.waitForFunction(() => document.getElementById('mz-settings').classList.contains('on'), null, { timeout: 3000 });
    ok('聯機·選單可開啟選項設置', await p1.evaluate(() => document.getElementById('mz-settings').classList.contains('on') && window.__MZNET.menu.state().open));
    await p1.keyboard.press('Escape');
    await sleep(150);
    const afterSet = await p1.evaluate(() => ({ set: document.getElementById('mz-settings').classList.contains('on'), menu: window.__MZNET.menu.state() }));
    ok('聯機·設定關閉後回到選單（未被同一個 Esc 關掉）', afterSet.set === false && afterSet.menu.open === true && afterSet.menu.view === 'menu' && afterSet.menu.focus === 'mz-pm-resume', afterSet.menu);

    /* 4 · 操作說明子頁 */
    await p1.click('#mz-pm-help');
    const h = await p1.evaluate(() => ({ st: window.__MZNET.menu.state(), text: document.querySelector('#mz-pause .mz-pause-view.on').textContent }));
    ok('聯機·操作說明子頁（顯示按鍵與提示）', h.st.view === 'help' && h.st.focus === 'mz-pm-help-back' && ['操作說明', 'WASD', '手電筒', '按住6秒'].every(t => flat(h.text).includes(t)), { view: h.st.view, focus: h.st.focus });
    await p1.keyboard.press('Escape');
    ok('聯機·說明頁 Esc 退回主選單', await p1.evaluate(() => { const s = window.__MZNET.menu.state(); return s.open && s.view === 'menu' && s.focus === 'mz-pm-resume'; }));

    /* 5 · Esc 關閉選單回到遊戲 */
    await p1.keyboard.press('Escape');
    await sleep(180);
    ok('聯機·Esc 關閉選單回到遊戲', await p1.evaluate(() => { const s = window.__MZNET.menu.state(); return !s.open && window.__MZNET.info().phase === 'playing' && !document.getElementById('mz-pause').classList.contains('on') && !window.__MZNET.info().menu; }));

    /* 6 · 離開房間：二次確認 → 回大廳，隊友仍在遊戲中 */
    await p1.keyboard.press('Escape');
    await p1.waitForFunction(() => window.__MZNET.menu.state().open === true, null, { timeout: 3000 });
    await p1.click('#mz-pm-leave');
    const cf = await p1.evaluate(() => ({ st: window.__MZNET.menu.state(), text: document.querySelector('#mz-pause .mz-pause-view.on').textContent }));
    ok('聯機·離開房間需二次確認（預設焦點在取消）', cf.st.view === 'confirm' && cf.st.focus === 'mz-pm-leave-no' && flat(cf.text).includes('離開房間') && flat(cf.text).includes('無法中途回到原位'), { view: cf.st.view, focus: cf.st.focus });
    await p1.keyboard.press('Enter');                      // 取消
    ok('聯機·確認框選取消 → 回主選單', await p1.evaluate(() => { const s = window.__MZNET.menu.state(); return s.open && s.view === 'menu' && s.focus === 'mz-pm-resume'; }));
    await p1.click('#mz-pm-leave');
    await p1.click('#mz-pm-leave-yes');
    await sleep(300);
    const left = await p1.evaluate(() => ({
      phase: window.__MZNET.info().phase, menu: window.__MZNET.info().menu,
      on: document.getElementById('mz-pause').classList.contains('on'),
      hidden: document.getElementById('mz-screen').classList.contains('hide'),
      msg: document.getElementById('mz-lobby-msg').textContent, ws: !!window.__MZNET.S.ws
    }));
    ok('聯機·離開房間 → 回到大廳並顯示提示', left.phase === 'lobby' && left.menu === false && left.on === false && left.hidden === false && /已離開房間/.test(left.msg) && left.ws === false, left);
    await sleep(250);
    ok('聯機·另一名玩家仍在遊戲中（房間未被關掉）', await p2.evaluate(() => window.__MZNET.info().phase === 'playing' && window.__MZNET.info().players >= 2));
  } finally {
    await ctx.close();
    await new Promise(r => server.close(r));
  }
}

(async () => {
  const b = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
  });
  const errs = [];
  try {
    await testSolo(b, errs);
    await testOnline(b, errs);
    ok('全程無 JavaScript 例外', errs.length === 0, errs.slice(0, 5));
  } catch (e) {
    ok('測試執行完成（無異常拋出）', false, { error: e.message });
  } finally { await b.close(); }
  const pass = rows.filter(r => r.ok).length;
  fs.writeFileSync(path.join(__dirname, 'maze-pause-results.json'), JSON.stringify({ total: rows.length, pass, fail: rows.filter(r => !r.ok).map(r => r.name), rows }, null, 1));
  console.log('\n==== ' + pass + ' / ' + rows.length + ' PASS ====');
  process.exit(pass === rows.length ? 0 : 1);
})();
