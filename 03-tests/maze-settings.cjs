// 「長廊 · 2005」設定面板回歸：單機 + 聯機
const { chromium } = require('playwright');
const path = require('path'), { pathToFileURL } = require('url');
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
  try {
    const cases = [
      { name: '單機', file: '05-delivery/maze.html', api: '__MZ', btn: '#mz-set-open', cam: 'camera().fov' },
      { name: '聯機', file: '05-delivery/maze-online.html', api: '__MZNET', btn: '#mz-set-open', cam: 'R.camera.fov' }
    ];
    for (const c of cases) {
      const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
      p.on('pageerror', e => errs.push(c.name + ':' + e.message));
      await p.goto(pathToFileURL(path.join(root, c.file)).href + (c.name === '單機' ? '?safe=1' : ''), { waitUntil: 'load' });
      await p.waitForFunction(a => !!window[a], c.api, { timeout: 30000 });

      ok(c.name + '·共用設定模組已內聯', await p.evaluate(() => !!window.MZSettings));
      ok(c.name + '·設定面板初始隱藏', await p.evaluate(() => !document.getElementById('mz-settings').classList.contains('on')));
      ok(c.name + '·設定入口按鈕存在', await p.locator(c.btn).count() > 0);
      await p.click(c.btn);
      ok(c.name + '·點擊後面板開啟', await p.evaluate(() => document.getElementById('mz-settings').classList.contains('on')));
      ok(c.name + '·五個分頁齊備', await p.locator('.mzs-tab').count() === 5);
      ok(c.name + '·控制項完整', await p.locator('.mzs [data-p]').count() >= 37, await p.locator('.mzs [data-p]').count());

      // 切換每一頁，確認沒有內容溢出
      for (const tab of ['gfx', 'audio', 'ctrl', 'game', 'a11y']) {
        await p.click('[data-tab=' + tab + ']');
        const state = await p.evaluate(t => ({
          on: document.querySelector('[data-panel=' + t + ']').classList.contains('on'),
          overflow: document.querySelector('.mzs-body').scrollHeight > document.querySelector('.mzs-body').clientHeight + 2
        }), tab);
        ok(c.name + '·分頁 ' + tab + ' 可显示且不溢出', state.on && !state.overflow, state);
      }

      // FOV 滑桿 → 實際相機
      await p.click('[data-tab=gfx]');
      const tr = await p.locator('[data-p="graphics.fov"] .mzs-track').boundingBox();
      await p.mouse.click(tr.x + tr.width * 0.9, tr.y + tr.height / 2);
      const fov = await p.evaluate(o => ({
        s: window[o.api].settings().graphics.fov,
        c: o.solo ? window[o.api].camera().fov : window[o.api].R.camera.fov
      }), { api: c.api, solo: c.name === '單機' });
      ok(c.name + '·FOV 滑桿寫入設定', fov.s >= 92 && fov.s <= 100, fov);
      ok(c.name + '·FOV 即時套用到相機', Math.abs(fov.c - fov.s) < 0.01, fov);

      // 開關 → 設定狀態
      await p.click('[data-p="graphics.dust_particles"] button:nth-child(2)');
      ok(c.name + '·開關可切換', await p.evaluate(a => window[a].settings().graphics.dust_particles === false, c.api));

      // 按鍵重新綁定
      await p.click('[data-tab=ctrl]');
      await p.click('[data-p="controls.key_bindings.forward"]');
      await p.keyboard.press('KeyI');
      ok(c.name + '·按鍵可重新綁定', await p.evaluate(a => window[a].settings().controls.key_bindings.forward === 'I', c.api));

      // 持久化
      await p.click('[data-act=ok]');
      const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('corridor2005.settings.v1') || 'null'));
      ok(c.name + '·確定後寫入 localStorage', !!saved && saved.graphics.fov === fov.s && saved.controls.key_bindings.forward === 'I', saved && { fov: saved.graphics.fov, fwd: saved.controls.key_bindings.forward });

      // Esc 關閉
      await p.keyboard.press('Escape');
      ok(c.name + '·Esc 關閉面板', await p.evaluate(() => !document.getElementById('mz-settings').classList.contains('on')));
      await p.close();
    }
    ok('全程無 JavaScript 例外', errs.length === 0, errs.slice(0, 5));
  } catch (e) {
    ok('測試執行完成（無異常拋出）', false, { error: e.message });
  } finally { await b.close(); }
  const pass = rows.filter(r => r.ok).length;
  console.log('\n==== ' + pass + ' / ' + rows.length + ' PASS ====');
  process.exit(pass === rows.length ? 0 : 1);
})();
