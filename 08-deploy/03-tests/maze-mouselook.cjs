// 「長廊 · 2005」滑鼠視角回歸測試
// 覆蓋兩條路徑：① Pointer Lock 可用（直接移動滑鼠）② 鎖定被拒（按住左鍵拖曳兜底）
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const root = path.resolve(__dirname, '..');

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
  const errs = [];
  const soloUrl = pathToFileURL(path.join(root, '05-delivery/maze.html')).href + '?safe=1';

  async function openPage(blockLock) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    p.on('pageerror', e => errs.push((blockLock ? 'fallback:' : 'normal:') + e.message));
    if (blockLock) {
      // 強制讓 Pointer Lock 失敗，模擬 file://／iframe／被拒環境
      await p.addInitScript(() => {
        HTMLCanvasElement.prototype.requestPointerLock = function () {
          return Promise.reject(new Error('pointer lock blocked by test'));
        };
      });
    }
    await p.goto(soloUrl, { waitUntil: 'load' });
    await p.waitForFunction(() => !!window.__MZ && !!window.__MZ.lookState, { timeout: 30000 });
    await p.evaluate(() => window.__MZ.start());
    await p.waitForFunction(() => window.__MZ.state.mode === 'playing', { timeout: 8000 });
    return p;
  }

  try {
    // ============ 場景 A：Pointer Lock 可用 → 直接移動滑鼠轉視角 ============
    const pa = await openPage(false);
    ok('診斷接口 lookState 存在', await pa.evaluate(() => typeof window.__MZ.lookState === 'function'));
    const a0 = await pa.evaluate(() => window.__MZ.lookState());
    await pa.mouse.move(640, 360, { steps: 2 });
    await pa.mouse.move(760, 420, { steps: 10 });
    const a1 = await pa.evaluate(() => window.__MZ.lookState());
    ok('A·鎖定成功（pointerLocked=true）', a1.pointerLocked === true, a1);
    ok('A·直接移動滑鼠改變 yaw', Math.abs(a1.yaw - a0.yaw) > 0.05, { before: a0.yaw, after: a1.yaw });
    ok('A·右移使 yaw 減少', a1.yaw < a0.yaw, { before: a0.yaw, after: a1.yaw });
    ok('A·下移使 pitch 減少', a1.pitch < a0.pitch, { before: a0.pitch, after: a1.pitch });
    ok('A·相機 rotation.y 跟隨 yaw', Math.abs((await pa.evaluate(() => window.__MZ.camera().rotation.y)) - a1.yaw) < 0.08);
    await pa.close();

    // ============ 場景 B：Pointer Lock 被拒 → 按住左鍵拖曳兜底 ============
    const pb = await openPage(true);
    const b0 = await pb.evaluate(() => window.__MZ.lookState());
    ok('B·鎖定如預期失敗（pointerLocked=false）', b0.pointerLocked === false, b0);
    const cx = 640, cy = 360;
    await pb.mouse.move(cx, cy);
    await pb.mouse.down({ button: 'left' });
    const bMid = await pb.evaluate(() => window.__MZ.lookState());
    ok('B·拖曳期間 dragLook=true', bMid.dragLook === true, bMid);
    await pb.mouse.move(cx + 120, cy + 60, { steps: 8 });
    await pb.mouse.up({ button: 'left' });
    const b1 = await pb.evaluate(() => window.__MZ.lookState());
    const dyaw = Math.abs(b1.yaw - b0.yaw), dpitch = Math.abs(b1.pitch - b0.pitch);
    ok('B·拖曳改變 yaw', dyaw > 0.05, { before: b0.yaw, after: b1.yaw, dyaw });
    ok('B·拖曳改變 pitch', dpitch > 0.02, { before: b0.pitch, after: b1.pitch, dpitch });
    ok('B·右拖使 yaw 減少', b1.yaw < b0.yaw, { before: b0.yaw, after: b1.yaw });
    ok('B·下拖使 pitch 減少', b1.pitch < b0.pitch, { before: b0.pitch, after: b1.pitch });
    const modeB = await pb.evaluate(() => window.__MZ.state.mode);
    ok('B·從未鎖定成功不誤暫停（仍 playing）', modeB === 'playing', { mode: modeB });
    const b2 = await pb.evaluate(() => window.__MZ.lookState());
    ok('B·滑鼠放開後 dragLook=false', b2.dragLook === false, b2);
    ok('B·相機 rotation.y 跟隨 yaw', Math.abs((await pb.evaluate(() => window.__MZ.camera().rotation.y)) - b2.yaw) < 0.08);
    await pb.close();

    // ============ 聯機版診斷接口 ============
    const pc = await b.newPage({ viewport: { width: 1280, height: 720 } });
    pc.on('pageerror', e => errs.push('online:' + e.message));
    await pc.goto(pathToFileURL(path.join(root, '05-delivery/maze-online.html')).href, { waitUntil: 'load' });
    await pc.waitForFunction(() => !!window.__MZNET && !!window.__MZNET.lookState, { timeout: 30000 });
    ok('聯機：lookState 接口存在', await pc.evaluate(() => typeof window.__MZNET.lookState === 'function'));
    const ls0 = await pc.evaluate(() => window.__MZNET.lookState());
    ok('聯機：初始 dragLook=false', ls0.dragLook === false && ls0.pointerLocked === false, ls0);
    await pc.close();

    ok('全程無 JavaScript 例外', errs.length === 0, errs.slice(0, 4));
  } catch (e) {
    ok('測試執行完成（無異常拋出）', false, { error: e.message });
  } finally {
    await b.close();
  }

  const pass = rows.filter(r => r.ok).length;
  console.log('\n==== ' + pass + ' / ' + rows.length + ' PASS ====');
  process.exit(pass === rows.length ? 0 : 1);
})();
