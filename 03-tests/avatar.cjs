'use strict';
/* ============================================================================
 * avatar.cjs — 學生角色（Polyfork GLB）接入回歸
 *   1. 單機標題：8 個角色 chip、預設水手服、點選後 3D 教室即時換人、存 localStorage
 *   2. 待機大廳走動：WASD／方向鍵在 3D 教室裡走（Walk）、Shift 奔跑（Run）、
 *      課桌阻擋不穿模、換角色留在原地、開局後鍵盤交還給遊戲、輸入框打字不誤走
 *   3. 聯機等待：選擇與單機共用；換人時 WS 廣播 players.avatar 給房內所有人；
 *      等待大廳裡房主／加入者都能走動且不影響房間廣播
 *   4. 開局後：遠端玩家 ghost 使用對方選擇的學生模型（SkinnedMesh + Idle 動畫），
 *      並檢查身高比例與無 JS 例外 / 零外部請求
 * 用法： node 03-tests/avatar.cjs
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

/* 讀目前大廳角色狀態（單機 window.__MZ.lobby3d() / 聯機 window.__MZNET.info().lobby3d） */
const readLobby = (pg, online) => pg.evaluate((online) => {
  const s = online ? window.__MZNET.info().lobby3d : window.__MZ.lobby3d();
  return s && s.avatar ? s.avatar : null;
}, online);

/* 逐幀取樣：headless 軟體渲染只有幾 fps，用每幀記錄的歷史做斷言，不靠固定毫秒數
 * （歷史幀在按鍵前就開始記，結束後才一次取回） */
const sampleStart = (pg, online) => pg.evaluate((online) => {
  window.__samp = []; window.__sampOn = true;
  (function loop() {
    if (!window.__sampOn) return;
    var s = null;
    try { s = online ? window.__MZNET.info().lobby3d : window.__MZ.lobby3d(); } catch (e) { }
    if (s && s.avatar && s.avatar.ready) {
      var a = s.avatar;
      window.__samp.push({ x: a.x, z: a.z, yaw: a.yaw, anim: a.anim, speed: a.speed, wk: a.walkable, act: s.active });
    }
    requestAnimationFrame(loop);
  })();
}, online);
const sampleStop = (pg) => pg.evaluate(() => { window.__sampOn = false; return window.__samp; });

/* 放開按鍵後等角色回到 Idle（速度歸零） */
const waitIdle = (pg) => pg.waitForFunction(() => {
  const n = window.__samp.length, s = window.__samp[n - 1];
  return !!s && s.anim === 'idle' && s.speed === 0;
}, null, { timeout: 30000, polling: 100 });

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
    const hook = (pg, tag) => {
      pg.on('pageerror', e => errs.push(tag + ':' + e.message));
      pg.on('console', m => { if (m.type() === 'error') errs.push(tag + ':console:' + m.text()); });
      pg.on('request', r => reqs.push(r.url()));
    };

    // ---------------- 1. 單機標題：角色選擇 ----------------
    const solo = await ctx.newPage(); hook(solo, 'solo');
    await solo.goto(base + '/maze', { waitUntil: 'load', timeout: 60000 });
    await solo.waitForFunction(() => !!window.__MZ, { timeout: 40000 });
    await solo.waitForFunction(() => {
      const s = window.__MZ.lobby3d && window.__MZ.lobby3d();
      return s && (s.ready || s.error);
    }, { timeout: 40000 });
    await solo.waitForFunction(() => {
      const s = window.__MZ.lobby3d();
      return s && s.avatar && (s.avatar.ready || s.avatar.error);
    }, { timeout: 40000 });

    const chips = await solo.$$eval('#mz-avatars .mz-av', els => els.map(e => e.textContent));
    ok('單機：標題面板有 8 個角色 chip', chips.length === 8, chips);
    const s0 = await solo.evaluate(() => window.__MZ.lobby3d());
    ok('單機：預設載入水手服（sailor）', s0.avatar && s0.avatar.id === 'sailor' && s0.avatar.ready, s0.avatar);
    ok('單機：角色為真實骨骼網格', s0.avatar && s0.avatar.tris > 1000, { tris: s0.avatar && s0.avatar.tris });
    ok('單機：預設 chip 標記 .on', await solo.$eval('#mz-avatars .mz-av[data-avatar="sailor"]', e => e.classList.contains('on')));

    // ---------------- 2. 待機大廳走動 ----------------
    ok('單機：角色列有走動提示（WASD／方向鍵、Shift 奔跑）',
      await solo.$eval('.mz-title-panel .mz-movehint', e => /WASD/.test(e.textContent) && /方向鍵/.test(e.textContent) && /Shift/.test(e.textContent)).catch(() => false));
    const a0 = await readLobby(solo, false);
    ok('大廳走動：出生點在導航可走格內（不站在課桌裡）',
      a0.nav === true && a0.walkable === true && Math.abs(a0.x - 0.88) < 0.12 && Math.abs(a0.z - 0.6) < 0.12 && a0.anim === 'idle', a0);

    // D：往畫面右側（+X）走，轉向 +X；走到課桌邊被擋住就停
    await sampleStart(solo, false);
    await solo.keyboard.down('KeyD');
    await solo.waitForFunction(() => window.__samp.some(s => s.anim === 'idle' && s.speed > 1.0 && s.x > 1.0), null, { timeout: 30000, polling: 100 });
    await solo.keyboard.up('KeyD');
    await waitIdle(solo);
    const dS = await sampleStop(solo);
    const dWalk = dS.filter(s => s.anim === 'walk');
    const dBlock = dS.filter(s => s.anim === 'idle' && s.speed > 1.0);
    ok('大廳走動：按 D 向右走（Walk 動畫、面向 +X、位置前進）',
      dWalk.length > 0 && dWalk[dWalk.length - 1].x > a0.x + 0.25 && Math.abs(dWalk[dWalk.length - 1].yaw - 1.571) < 0.2,
      { frames: dWalk.length, last: dWalk[dWalk.length - 1] });
    ok('大廳走動：撞到課桌停住、不穿過去（按鍵仍按住但位置不變、仍在可走格）',
      dBlock.length >= 1 && dWalk.length > 0 &&
      Math.abs(dBlock[dBlock.length - 1].x - dWalk[dWalk.length - 1].x) < 0.02 && dBlock[dBlock.length - 1].wk === true,
      { blockedFrames: dBlock.length, last: dBlock[dBlock.length - 1] });
    await solo.screenshot({ path: path.join(shots, 'avatar-walk-right.png') });

    // Shift+W：往教室前方（-Z）奔跑
    const beforeRun = await readLobby(solo, false);
    await sampleStart(solo, false);
    await solo.keyboard.down('ShiftLeft');
    await solo.keyboard.down('KeyW');
    await solo.waitForFunction(() => window.__samp.some(s => s.anim === 'run'), null, { timeout: 30000, polling: 100 });
    await solo.keyboard.up('KeyW');
    await solo.keyboard.up('ShiftLeft');
    await waitIdle(solo);
    const rS = await sampleStop(solo);
    const rRun = rS.filter(s => s.anim === 'run');
    ok('大廳走動：按住 Shift+W 奔跑（Run 動畫、速度 > 2、往 -Z 前進、面向教室前方）',
      rRun.length > 0 && rRun[rRun.length - 1].z < beforeRun.z - 0.2 && rRun[rRun.length - 1].speed > 2.0 &&
      Math.abs(Math.abs(rRun[rRun.length - 1].yaw) - Math.PI) < 0.55,
      { frames: rRun.length, last: rRun[rRun.length - 1] });

    // 方向鍵 ←：往 -X 走（與 A 相同，轉向 -X）
    await sampleStart(solo, false);
    await solo.keyboard.down('ArrowLeft');
    await solo.waitForFunction(() => window.__samp.some(s => s.anim === 'walk' && s.x < 0.9), null, { timeout: 30000, polling: 100 });
    await solo.keyboard.up('ArrowLeft');
    await waitIdle(solo);
    const lS = await sampleStop(solo);
    const lWalk = lS.filter(s => s.anim === 'walk' && s.speed < 2.0);
    ok('大廳走動：方向鍵 ← 向左走（Walk、-X 方向、面向 -X）',
      lWalk.length > 0 && lWalk[lWalk.length - 1].x < 0.9 && Math.abs(lWalk[lWalk.length - 1].yaw + 1.571) < 0.2,
      { frames: lWalk.length, last: lWalk[lWalk.length - 1] });

    const allS = dS.concat(rS, lS);
    ok('大廳走動：整段走位從未離開可走格',
      allS.length > 0 && allS.every(s => s.wk === true), { frames: allS.length, bad: allS.filter(s => !s.wk).slice(0, 2) });

    // 換角色：3D 教室即時換人、寫入 localStorage，且留在原地不重置回出生點
    const posBefore = await readLobby(solo, false);
    await solo.click('#mz-avatars .mz-av[data-avatar="labcoat"]');
    await solo.waitForFunction(() => {
      const s = window.__MZ.lobby3d();
      return s && s.avatar && s.avatar.id === 'labcoat' && s.avatar.ready;
    }, { timeout: 20000 });
    const saved = await solo.evaluate(() => localStorage.getItem('mz_avatar_v1'));
    ok('單機：點選後即時換成實驗袍並寫入 localStorage', saved === 'labcoat', saved);
    const posAfter = await readLobby(solo, false);
    ok('大廳走動：換角色後留在原地（位置／朝向不變、仍在可走格）',
      Math.abs(posAfter.x - posBefore.x) < 0.02 && Math.abs(posAfter.z - posBefore.z) < 0.02 &&
      Math.abs(posAfter.yaw - posBefore.yaw) < 0.05 && posAfter.walkable === true,
      { before: { x: posBefore.x, z: posBefore.z, yaw: posBefore.yaw }, after: { x: posAfter.x, z: posAfter.z, yaw: posAfter.yaw } });
    await solo.screenshot({ path: path.join(shots, 'avatar-solo-labcoat.png') });

    // 開局後大廳退場，角色選擇不影響遊戲本體；鍵盤不再被大廳接管
    await solo.evaluate(() => window.__MZ.start());
    await solo.waitForFunction(() => window.__MZ.state.mode === 'playing', { timeout: 10000 });
    const play = await solo.evaluate(() => ({ mode: window.__MZ.state.mode, lobby: window.__MZ.lobby3d() }));
    ok('單機：開局後大廳退場、角色仍在記憶體', play.lobby.active === false && play.lobby.avatar.id === 'labcoat', { active: play.lobby.active });
    const beforeStart = await readLobby(solo, false);
    await solo.keyboard.down('KeyD');
    await solo.waitForTimeout(900);
    await solo.keyboard.up('KeyD');
    await solo.waitForTimeout(400);
    const afterStart = await readLobby(solo, false);
    ok('單機：開局後大廳不再接管 WASD（角色保持原位）',
      Math.abs(afterStart.x - beforeStart.x) < 0.01 && Math.abs(afterStart.z - beforeStart.z) < 0.01 && afterStart.anim === 'idle',
      { x: afterStart.x, z: afterStart.z });

    // ---------------- 3. 聯機等待：共用選擇 + 換人廣播 + 走動 ----------------
    const host = await ctx.newPage(); hook(host, 'host');
    await host.goto(base + '/maze-online', { waitUntil: 'load', timeout: 60000 });
    await host.waitForFunction(() => !!window.__MZNET, { timeout: 40000 });
    await host.waitForFunction(() => {
      const s = window.__MZNET.info().lobby3d;
      return s && (s.ready || s.error);
    }, { timeout: 40000 });
    await host.waitForFunction(() => {
      const s = window.__MZNET.info().lobby3d;
      return s && s.avatar && (s.avatar.ready || s.avatar.error);
    }, { timeout: 40000 });
    const h0 = await host.evaluate(() => window.__MZNET.info());
    ok('聯機：沿用單機選的實驗袍', h0.lobby3d.avatar && h0.lobby3d.avatar.id === 'labcoat' && h0.lobby3d.avatar.ready, h0.lobby3d.avatar);
    ok('聯機：等待面板有角色 chip', (await host.$$('#mz-avatars .mz-av')).length === 8);
    ok('聯機：等待面板有走動提示（WASD／方向鍵）',
      await host.$eval('#mz-lobby .mz-movehint', e => /WASD/.test(e.textContent) && /方向鍵/.test(e.textContent)).catch(() => false));

    // 在代號輸入框打字不應讓教室裡的角色走動
    await sampleStart(host, true);
    await host.click('#mz-name');
    await host.keyboard.type('dddd', { delay: 60 });
    await host.waitForTimeout(1200);
    const typeS = await sampleStop(host);
    ok('聯機：在輸入框打字（dddd）不會誤觸走動（角色原地 Idle）',
      typeS.length >= 1 && typeS.every(s => Math.abs(s.x - 0.88) < 0.01 && Math.abs(s.z - 0.6) < 0.01 && s.anim === 'idle'),
      { frames: typeS.length, last: typeS[typeS.length - 1] });

    await host.fill('#mz-name', '阿明');
    await host.click('#mz-create');
    await host.waitForFunction(() => window.__MZNET.S.code && window.__MZNET.S.id > 0, { timeout: 15000 });
    const roomCode = await host.evaluate(() => window.__MZNET.S.code);

    // 房主在等待大廳走動（W 往教室前方 -Z）
    await sampleStart(host, true);
    await host.keyboard.down('KeyW');
    await host.waitForFunction(() => window.__samp.some(s => s.anim === 'walk'), null, { timeout: 30000, polling: 100 });
    await host.keyboard.up('KeyW');
    await waitIdle(host);
    const hS = await sampleStop(host);
    const hWalk = hS.filter(s => s.anim === 'walk');
    ok('聯機：房主在等待大廳可按 W 走動（Walk 動畫、往 -Z 前進、不離可走格）',
      hWalk.length > 0 && hWalk[hWalk.length - 1].z < 0.6 - 0.15 && hWalk.every(s => s.wk === true),
      { frames: hWalk.length, last: hWalk[hWalk.length - 1] });
    await host.screenshot({ path: path.join(shots, 'avatar-online-walk.png') });

    const guest = await ctx.newPage(); hook(guest, 'guest');
    await guest.goto(base + '/maze-online', { waitUntil: 'load', timeout: 60000 });
    await guest.waitForFunction(() => !!window.__MZNET, { timeout: 40000 });
    await guest.waitForFunction(() => {
      const s = window.__MZNET.info().lobby3d;
      return s && s.avatar && (s.avatar.ready || s.avatar.error);
    }, { timeout: 40000 });
    await guest.click('#mz-avatars .mz-av[data-avatar="hoodie"]');
    await guest.fill('#mz-name', '小美');
    await guest.fill('#mz-code', roomCode);
    await guest.click('#mz-join');
    await guest.waitForFunction(() => window.__MZNET.S.id > 0 && window.__MZNET.S.code === window.__MZNET.S.code, { timeout: 15000 });
    await host.waitForFunction(() => window.__MZNET.S.profiles.size === 2, { timeout: 15000 });

    // 加入者在等待大廳也能走動（D 往 +X）
    await sampleStart(guest, true);
    await guest.keyboard.down('KeyD');
    await guest.waitForFunction(() => window.__samp.some(s => s.anim === 'walk'), null, { timeout: 30000, polling: 100 });
    await guest.keyboard.up('KeyD');
    await waitIdle(guest);
    const gS = await sampleStop(guest);
    const gWalk = gS.filter(s => s.anim === 'walk' && s.speed < 2.0);
    const gProfiles = await guest.evaluate(() => window.__MZNET.S.profiles.size);
    ok('聯機：加入者在等待大廳可按 D 走動（Walk、+X 方向、仍在可走格）',
      gWalk.length > 0 && gWalk[gWalk.length - 1].x > 0.88 + 0.15 && gWalk.every(s => s.wk === true) && gProfiles === 2,
      { frames: gWalk.length, last: gWalk[gWalk.length - 1], profiles: gProfiles });

    const gHandle = await host.evaluate(() => {
      const list = [...window.__MZNET.S.profiles.values()];
      const me = list.find(p => p.name === '阿明');
      const other = list.find(p => p.name === '小美');
      return { me, other };
    });
    ok('聯機：players 廣播帶 avatar（房主=labcoat / 加入者=hoodie）',
      gHandle.me && gHandle.me.avatar === 'labcoat' && gHandle.other && gHandle.other.avatar === 'hoodie',
      gHandle);

    // 房主在等待大廳改選 → 廣播給加入者
    await host.click('#mz-avatars .mz-av[data-avatar="tracksuit"]');
    await guest.waitForFunction(() => {
      const p = [...window.__MZNET.S.profiles.values()].find(x => x.name === '阿明');
      return p && p.avatar === 'tracksuit';
    }, { timeout: 10000 });
    ok('聯機：等待中改選角色即時廣播給其他玩家', true);
    await host.click('#mz-avatars .mz-av[data-avatar="gown"]');
    await guest.waitForFunction(() => {
      const p = [...window.__MZNET.S.profiles.values()].find(x => x.name === '阿明');
      return p && p.avatar === 'gown';
    }, { timeout: 10000 });
    await host.waitForFunction(() => {
      const s = window.__MZNET.info().lobby3d;
      return s && s.avatar && s.avatar.id === 'gown' && s.avatar.ready;
    }, { timeout: 15000 });
    await host.screenshot({ path: path.join(shots, 'avatar-online-gown.png') });

    // ---------------- 4. 開局：遠端玩家換成對方選的學生模型 ----------------
    await host.click('#mz-start');
    await host.waitForFunction(() => window.__MZNET.info().phase === 'playing', { timeout: 15000 });
    await guest.waitForFunction(() => window.__MZNET.info().phase === 'playing', { timeout: 15000 });

    const ghostInfo = (pg) => pg.evaluate(() => {
      const R = window.__MZNET.R, THREE = window.__MZNET.THREE;
      const g = R.ghostGroup.values().next().value;
      if (!g) return null;
      const U = g.userData;
      let skinned = 0, meshes = 0;
      if (U.model) U.model.group.traverse(o => { if (o.isSkinnedMesh) skinned++; if (o.isMesh) meshes++; });
      const box = U.model ? new THREE.Box3().setFromObject(U.model.group) : null;
      return {
        avatarId: U.avatarId, fallback: !!U.fallback, act: U.act,
        skinned, meshes,
        anims: U.model ? U.model.anims : [],
        height: box ? +(box.max.y - box.min.y).toFixed(2) : 0,
        mixerTime: U.anim ? +U.anim.time.toFixed(3) : 0,
        visible: g.visible
      };
    });
    await host.waitForFunction(() => {
      const R = window.__MZNET.R;
      const g = R.ghostGroup.values().next().value;
      return g && g.visible && g.userData && g.userData.model &&
        g.userData.avatarId === 'hoodie' && g.userData.anim && g.userData.anim.time > 0.1;
    }, { timeout: 25000 });
    await guest.waitForFunction(() => {
      const R = window.__MZNET.R;
      const g = R.ghostGroup.values().next().value;
      return g && g.visible && g.userData && g.userData.model &&
        g.userData.avatarId === 'gown' && g.userData.anim && g.userData.anim.time > 0.1;
    }, { timeout: 25000 });
    const hg = await ghostInfo(host), gg = await ghostInfo(guest);
    ok('聯機：房主看到加入者=米色衛衣（SkinnedMesh、非剪影回退）',
      hg && hg.avatarId === 'hoodie' && hg.skinned > 0 && !hg.fallback, hg);
    ok('聯機：加入者看到房主=學士袍（SkinnedMesh、非剪影回退）',
      gg && gg.avatarId === 'gown' && gg.skinned > 0 && !gg.fallback, gg);
    ok('聯機：ghost 帶 Idle/Walk/Run 動畫且身高合理',
      hg && hg.anims.indexOf('Idle') >= 0 && hg.anims.indexOf('Walk') >= 0 &&
      hg.height > 1.4 && hg.height < 2.0, { anims: hg.anims, height: hg.height });
    ok('聯機：ghost 動畫持續推進（Idle）',
      hg && gg && hg.visible && gg.visible && hg.act === 'idle' && hg.mixerTime > 0.1 && gg.mixerTime > 0.1,
      { hVisible: hg.visible, gVisible: gg.visible, act: hg.act, hMixer: hg.mixerTime, gMixer: gg.mixerTime });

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
