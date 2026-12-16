// 「長廊 · 2005」滑鼠視角回歸測試
// 覆蓋兩條路徑：① Pointer Lock 可用（無邊界轉向）② 鎖定被拒（免按鍵直接移動滑鼠即轉視角）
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

    // ============ 場景 B：Pointer Lock 被拒 → 免按鍵移動滑鼠即轉視角 ============
    const pb = await openPage(true);
    const cx = 640, cy = 360;
    await pb.mouse.move(cx, cy); // 先建立滑鼠基準位置
    const b0 = await pb.evaluate(() => window.__MZ.lookState());
    ok('B·鎖定如預期失敗（pointerLocked=false）', b0.pointerLocked === false, b0);
    ok('B·免按鍵視角已啟用（freeLook=true）', b0.freeLook === true, b0);
    ok('B·未按下任何滑鼠鍵（dragLook=false）', b0.dragLook === false, b0);
    // 關鍵：全程不呼叫 mouse.down，只移動滑鼠
    await pb.mouse.move(cx + 120, cy + 60, { steps: 8 });
    const b1 = await pb.evaluate(() => window.__MZ.lookState());
    const dyaw = Math.abs(b1.yaw - b0.yaw), dpitch = Math.abs(b1.pitch - b0.pitch);
    ok('B·免按鍵移動滑鼠改變 yaw', dyaw > 0.05, { before: b0.yaw, after: b1.yaw, dyaw });
    ok('B·免按鍵移動滑鼠改變 pitch', dpitch > 0.02, { before: b0.pitch, after: b1.pitch, dpitch });
    ok('B·右移使 yaw 減少', b1.yaw < b0.yaw, { before: b0.yaw, after: b1.yaw });
    ok('B·下移使 pitch 減少', b1.pitch < b0.pitch, { before: b0.pitch, after: b1.pitch });
    const modeB = await pb.evaluate(() => window.__MZ.state.mode);
    ok('B·從未鎖定成功不誤暫停（仍 playing）', modeB === 'playing', { mode: modeB });
    // 舊的按住拖曳仍向後相容（dragLook 狀態正確切換）
    await pb.mouse.down({ button: 'left' });
    const bMid = await pb.evaluate(() => window.__MZ.lookState());
    ok('B·保留舊拖曳狀態 dragLook=true', bMid.dragLook === true, bMid);
    await pb.mouse.up({ button: 'left' });
    const b2 = await pb.evaluate(() => window.__MZ.lookState());
    ok('B·滑鼠放開後 dragLook=false', b2.dragLook === false, b2);
    ok('B·相機 rotation.y 跟隨 yaw', Math.abs((await pb.evaluate(() => window.__MZ.camera().rotation.y)) - b2.yaw) < 0.08);

    // ============ 場景 C：靈敏度可調（5 檔，預設 0.0030）============
    const c0 = await pb.evaluate(() => window.__MZ.lookState());
    ok('C·預設靈敏度為第 3 檔 0.0030', c0.sensIdx === 2 && Math.abs(c0.sens - 0.003) < 1e-9, { sens: c0.sens, sensIdx: c0.sensIdx });
    ok('C·提供 5 檔靈敏度', c0.sensSteps.length === 5, c0.sensSteps);
    // 最低檔：先歸位並重置視角，再免按鍵移動 120px
    await pb.mouse.move(cx, cy);
    await pb.evaluate(() => { window.__MZ.setSens(0); window.__MZ.look(0, 0); });
    await pb.mouse.move(cx + 120, cy, { steps: 8 });
    const cLow = await pb.evaluate(() => window.__MZ.lookState());
    // 最高檔：相同位移，yaw 變化較大
    await pb.mouse.move(cx, cy);
    await pb.evaluate(() => { window.__MZ.setSens(4); window.__MZ.look(0, 0); });
    await pb.mouse.move(cx + 120, cy, { steps: 8 });
    const cHigh = await pb.evaluate(() => window.__MZ.lookState());
    const lowDelta = Math.abs(cLow.yaw), highDelta = Math.abs(cHigh.yaw);
    ok('C·提高靈敏度檔位使轉向幅度變大', highDelta > lowDelta * 2, { low: lowDelta, high: highDelta });
    ok('C·setSens 反映到 lookState', cHigh.sensIdx === 4 && Math.abs(cHigh.sens - 0.0048) < 1e-9, { sens: cHigh.sens, sensIdx: cHigh.sensIdx });
    await pb.close();

    // ============ 聯機版診斷接口 ============
    const pc = await b.newPage({ viewport: { width: 1280, height: 720 } });
    pc.on('pageerror', e => errs.push('online:' + e.message));
    await pc.goto(pathToFileURL(path.join(root, '05-delivery/maze-online.html')).href, { waitUntil: 'load' });
    await pc.waitForFunction(() => !!window.__MZNET && !!window.__MZNET.lookState, { timeout: 30000 });
    ok('聯機：lookState 接口存在', await pc.evaluate(() => typeof window.__MZNET.lookState === 'function'));
    const ls0 = await pc.evaluate(() => window.__MZNET.lookState());
    ok('聯機：初始 dragLook=false', ls0.dragLook === false && ls0.pointerLocked === false, ls0);
    ok('聯機：預設靈敏度 5 檔且為 0.0030', ls0.sensSteps.length === 5 && ls0.sensIdx === 2 && Math.abs(ls0.sens - 0.003) < 1e-9, { sens: ls0.sens, idx: ls0.sensIdx });
    const lsHi = await pc.evaluate(() => window.__MZNET.setSens(4));
    const ls1 = await pc.evaluate(() => window.__MZNET.lookState());
    ok('聯機：setSens 生效', ls1.sensIdx === 4 && Math.abs(ls1.sens - 0.0048) < 1e-9, { sens: ls1.sens, ret: lsHi });
    ok('聯機：freeLook 旗標為 true', ls1.freeLook === true, ls1);
    // 聯機版免按鍵轉向：直接進入 playing 階段（無需伺服器世界即可處理 mousemove）
    await pc.evaluate(() => {
      var S = window.__MZNET.S;
      S.phase = 'playing'; S.yaw = 0; S.pitch = 0;
      window.__MZNET.resetLookBaseline();
    });
    await pc.mouse.move(640, 360);
    await pc.evaluate(() => { var S = window.__MZNET.S; S.yaw = 0; S.pitch = 0; });
    const net0 = await pc.evaluate(() => window.__MZNET.lookState());
    await pc.mouse.move(760, 420, { steps: 8 });
    const net1 = await pc.evaluate(() => window.__MZNET.lookState());
    ok('聯機：免按鍵移動滑鼠改變 yaw', net1.yaw < net0.yaw - 0.05, { before: net0.yaw, after: net1.yaw });
    ok('聯機：免按鍵期間 dragLook=false', net1.dragLook === false, net1);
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
