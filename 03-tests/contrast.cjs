/* 對比度驗證：色彩可讀性與畫面明暗層次
   背景：千禧風格把面板底色改成近白、文字仍是深色主題的淺色（實測 1.25:1），
   且所有材質被 lerp 到同一個粉彩明度（畫面亮度中位數 0.79），兩者都要鎖住不回歸。 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const ENTRY = path.join(ROOT, '05-delivery', 'index-設計闖關版.html');
const SHOTS = path.join(ROOT, '06-temp', 'game-qa');

const srgb = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const relLum = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
const ratio = (a, b) => {
  const l1 = relLum(a), l2 = relLum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

(async () => {
  const checks = [], errors = [];
  async function check(name, fn) {
    try { await fn(); checks.push(name); console.log('  ✓ ' + name); }
    catch (e) { errors.push(name + ': ' + e.message); console.log('  ✗ ' + name + ' — ' + e.message); }
  }

  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    args: ['--enable-unsafe-swiftshader']
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    // 原版家具縮圖在載入時對 undefined 發一次請求，屬既有行為
    if (/undefined|ERR_FILE_NOT_FOUND/i.test(m.text() + ' ' + (m.location() && m.location().url))) return;
    errors.push('console: ' + m.text());
  });

  await page.goto(pathToFileURL(ENTRY).href);
  await page.waitForFunction(() => !!window.__game);
  await page.evaluate(() => window.__game.start(0));
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    window.__game.furniture.arrange(true);
    window.__studio.setView('perspective');
    window.__studio.setRoom('living', true);
  });
  await page.waitForTimeout(1000);

  // ---------- 1. 面板底色必須是深色 ----------
  const panelBg = await page.evaluate(() => {
    const el = document.getElementById('questPanel');
    const cs = getComputedStyle(el);
    const imgs = cs.backgroundImage + ' ' + cs.backgroundColor;
    const m = imgs.match(/rgba?\([\d.,\s]+\)/g) || [];
    const parse = s => { const n = s.match(/[\d.]+/g).map(Number); return { rgb: n.slice(0, 3), a: n.length > 3 ? n[3] : 1 }; };
    return m.map(parse);
  });
  await check('任務面板底色為深色（千禧風格不再把底板改成近白）', () => {
    assert.ok(panelBg.length > 0, '取不到面板背景色');
    const base = [16, 27, 23];
    const mixed = panelBg.reduce((acc, c) => acc.map((v, i) => v * (1 - c.a) + c.rgb[i] * c.a), base);
    assert.ok(relLum(mixed) < 0.10, '面板底色過亮，亮度 ' + relLum(mixed).toFixed(3));
  });

  // ---------- 2. 面板文字對比 ----------
  const textItems = await page.evaluate(() => {
    const items = [];
    const grab = (sel, label) => {
      const el = document.querySelector(sel);
      if (!el) return;
      const cs = getComputedStyle(el);
      const n = cs.color.match(/[\d.]+/g).map(Number).slice(0, 3);
      items.push({ label, color: n, size: parseFloat(cs.fontSize) });
    };
    grab('#questPanel .quest-panel-heading', '委託需求標題');
    grab('#questPanel .quest-panel-heading b', '需求計數');
    grab('#questBrief', '住戶需求簡述');
    grab('#questTasks li', '需求列表項');
    grab('#questTasks small', '需求進度小字');
    grab('#questStyle', '加分搭配');
    grab('#questPanel .quest-small', '過關條件說明');
    grab('#questInteractions .quest-small', '物件互動說明');
    return items;
  });
  await check('任務面板六類文字一律達 WCAG AA（≥4.5:1）', () => {
    assert.ok(textItems.length >= 8, '取到的文字元素不足：' + textItems.length);
    const bg = [20, 36, 30];
    const bad = textItems.filter(i => ratio(i.color, bg) < 4.5)
      .map(i => i.label + ' ' + ratio(i.color, bg).toFixed(2));
    assert.equal(bad.length, 0, '未達 AA：' + bad.join('、'));
  });

  // ---------- 3. HUD 文字對比 ----------
  const hudItems = await page.evaluate(() => {
    const out = [];
    const grab = (sel, label) => {
      const el = document.querySelector(sel);
      if (!el) return;
      const cs = getComputedStyle(el);
      const n = cs.color.match(/[\d.]+/g).map(Number).slice(0, 3);
      out.push({ label, color: n });
    };
    grab('.game-hud .game-eyebrow', 'HUD 署名');
    grab('.game-hud .game-metrics span', '指標標籤');
    grab('.game-hud .game-metrics strong', '指標數值');
    grab('.game-hud .ds-tools button', '工具按鈕');
    grab('.game-hud .ds-tools::before', '工具組標題');
    return out;
  });
  await check('HUD 署名／指標／工具按鈕達 WCAG AA', () => {
    const bg = [19, 36, 29];
    const bad = hudItems.filter(i => ratio(i.color, bg) < 4.5)
      .map(i => i.label + ' ' + ratio(i.color, bg).toFixed(2));
    assert.equal(bad.length, 0, '未達 AA：' + bad.join('、'));
  });

  // ---------- 4. 畫布浮層小字對比（取真實畫布像素作背景） ----------
  await check('畫布上的麵屑／尺寸／提示小字達 AA', async () => {
    const rows = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      const t = document.createElement('canvas');
      t.width = canvas.clientWidth; t.height = canvas.clientHeight;
      t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height);
      const ctx = t.getContext('2d');
      const cr = canvas.getBoundingClientRect();
      const targets = ['.scene-crumb', '.room-size', '.bottom-hint'];
      const out = [];
      for (const sel of targets) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const x = Math.max(0, Math.min(t.width - 1, Math.round(r.left + r.width / 2 - cr.left)));
        const y = Math.max(0, Math.min(t.height - 1, Math.round(r.top + r.height / 2 - cr.top)));
        const d = ctx.getImageData(x, y, 1, 1).data;
        // 元素自身若有半透明底襯，先合成再比較（底襯就是為了不依賴背後畫面）
        const bm = cs.backgroundColor.match(/[\d.]+/g);
        let bg = [d[0], d[1], d[2]];
        if (bm) {
          const c = bm.map(Number);
          const a = c.length > 3 ? c[3] : 1;
          if (a > 0.05) bg = bg.map((v, i) => Math.round(v * (1 - a) + c[i] * a));
        }
        const fg = cs.color.match(/[\d.]+/g).map(Number).slice(0, 3);
        out.push({ sel, fg, bg });
      }
      return out;
    });
    assert.ok(rows.length >= 2, '取到的畫布浮層文字不足');
    const bad = rows.filter(r => ratio(r.fg, r.bg) < 4.5)
      .map(r => r.sel + ' ' + ratio(r.fg, r.bg).toFixed(2) + ' @rgb(' + r.bg.join(',') + ')');
    assert.equal(bad.length, 0, '未達 AA：' + bad.join('、'));
  });

  // ---------- 5. 3D 畫面明暗層次 ----------
  const stats = await page.evaluate(() => new Promise(res => {
    const canvas = document.querySelector('canvas');
    const t = document.createElement('canvas');
    t.width = 200; t.height = 140;
    t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height);
    const d = t.getContext('2d').getImageData(0, 0, t.width, t.height).data;
    const ls = [];
    for (let i = 0; i < d.length; i += 4) ls.push((0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255);
    ls.sort((a, b) => a - b);
    const pct = q => ls[Math.floor(ls.length * q)];
    const mean = ls.reduce((a, b) => a + b, 0) / ls.length;
    res({
      p50: +pct(0.5).toFixed(3),
      p95: +pct(0.95).toFixed(3),
      sd: +Math.sqrt(ls.reduce((a, b) => a + (b - mean) ** 2, 0) / ls.length).toFixed(3)
    });
  }));
  await check('3D 畫面不再整片偏亮（亮度中位數 ≤ 0.60）', () => {
    assert.ok(stats.p50 <= 0.60, '中位數 ' + stats.p50 + ' 仍偏亮，畫面被粉彩洗白');
  });
  await check('3D 畫面明暗分佈有層次（標準差 ≥ 0.14）', () => {
    assert.ok(stats.sd >= 0.14, '標準差 ' + stats.sd + ' 過低，牆／地／家具糊在一起');
  });
  await check('3D 畫面高光未被壓死（p95 ≥ 0.42）', () => {
    assert.ok(stats.p95 >= 0.42, 'p95 僅 ' + stats.p95 + '，畫面過暗失去千禧晴空的通透感');
  });

  // ---------- 6. 對比度可調且可回報 ----------
  await check('對比曲線可調並回報（1.0 為原樣）', async () => {
    const before = await page.evaluate(() => window.__game.atmosphere.state().contrast);
    assert.ok(before > 1, '預設對比應大於 1，實際 ' + before);
    const low = await page.evaluate(() => window.__game.atmosphere.setContrast(1.0));
    assert.equal(low, 1.0);
    const mid = await page.evaluate(() => window.__game.atmosphere.state().contrast);
    assert.ok(Math.abs(mid - 1.0) < 0.02, '設定後 state 回報 ' + mid);
    await page.evaluate(() => window.__game.atmosphere.setContrast(1.14));
  });

  await page.screenshot({ path: path.join(SHOTS, '72-contrast-desktop.png') });
  await page.locator('canvas').first().screenshot({ path: path.join(SHOTS, '73-contrast-scene.png') });

  await browser.close();

  const result = { at: new Date().toISOString(), checks, errors, stats };
  fs.writeFileSync(path.join(__dirname, 'contrast-results.json'), JSON.stringify(result, null, 2));
  console.log('\n' + (errors.length ? '對比度驗證失敗 ' + errors.length + ' 項' : '對比度驗證全部通過：' + checks.length + ' 組'));
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
})();
