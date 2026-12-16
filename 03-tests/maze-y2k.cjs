// 「長廊 · 2005」千禧年層 + 突臉回歸測試
// 驗證：突臉資產與規範（占屏、冷卻、死亡必觸發）、假磁帶、假出口、
//       CRT 雪花與綠光、白影、VHS 時間碼、掃描線。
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

  await page.goto(pathToFileURL(path.join(root, '05-delivery/maze.html')).href + '?safe=1', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__MZ, { timeout: 30000 });

  /* ---------- 1. 突臉資產 ---------- */
  const faces = await page.evaluate(() => {
    const c = document.getElementById('mz-face');
    return { w: c.width, h: c.height, ratio: +(c.width / c.height).toFixed(2), sizes: window.__MZ.faceSizes() };
  });
  ok('突臉畫布為 16:9（320×180，整數倍放大才不會糊）',
    faces.w === 320 && faces.h === 180 && faces.ratio > 1.7, faces);
  ok('三張臉都已生成且尺寸一致', faces.sizes.length === 3 && faces.sizes.every(s => s === '320x180'), faces.sizes);

  // 直接驗證生成出來的臉：中央必須亮（有五官）、四角必須純黑（徑向挖邊）
  const faceStats = await page.evaluate(() => {
    const out = [];
    for (const v of [0, 1, 2]) {
      // 用 API 觸發一次，再把畫布內容讀出來
      window.__MZ.scare(v, { force: true, cooldown: 0 });
      const c = document.getElementById('mz-face');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const lum = (x, y) => {
        const i = (y * c.width + x) * 4;
        return .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
      };
      // 中央 120×90 的平均亮度
      let s = 0, n = 0;
      for (let y = 45; y < 135; y += 3) for (let x = 100; x < 220; x += 3) { s += lum(x, y); n++; }
      // 四角
      const corners = [lum(3, 3), lum(c.width - 4, 3), lum(3, c.height - 4), lum(c.width - 4, c.height - 4)];
      out.push({
        v, center: +(s / n).toFixed(1),
        maxCorner: +Math.max(...corners).toFixed(1),
        hash: Array.from({ length: 8 }, (_, k) => Math.round(lum(120 + k * 22, 70))).join(',')
      });
    }
    return out;
  });
  ok('每張臉中央都有內容（亮度 > 25）', faceStats.every(f => f.center > 25),
    faceStats.map(f => f.center));
  ok('四角被徑向遮罩吃掉（純黑 < 12）——臉是從黑裡浮出來，不是貼紙',
    faceStats.every(f => f.maxCorner < 12), faceStats.map(f => f.maxCorner));
  ok('三張臉互不相同（不是同一張換色）',
    new Set(faceStats.map(f => f.hash)).size === 3, faceStats.map(f => f.hash));

  /* ---------- 2. 突臉真的蓋住畫面 ---------- */
  await page.evaluate(() => { window.__MZ.start(); window.__MZ.freezeMonster(true); window.__MZ.moveMonster(0, 0); });
  await page.waitForTimeout(900);
  // 等冷卻過去
  await page.waitForTimeout(2000);

  const cover = await (async () => {
    const before = await page.screenshot();
    await page.evaluate(() => window.__MZ.scare(1, { force: true, cooldown: 0 }));
    await page.waitForTimeout(70);
    const during = await page.screenshot();
    return { before, during };
  })();
  // 用 PNG 檔案大小粗判 + 直方圖：改讀 DOM 覆蓋率更穩
  const coverStats = await page.evaluate(() => {
    const el = document.getElementById('mz-face');
    const st = getComputedStyle(el);
    return {
      cls: el.classList.contains('on'),
      pos: st.position, z: st.zIndex,
      w: st.width, h: st.height,
      anim: st.animationName
    };
  });
  ok('突臉以全螢幕絕對定位、壓在 HUD 之上',
    coverStats.cls && coverStats.pos === 'absolute' && +coverStats.z >= 15 &&
    coverStats.w === '1280px' && coverStats.h === '720px', coverStats);
  ok('突臉有專門的 slam 動畫（不是淡入）', coverStats.anim === 'mz-slam', { anim: coverStats.anim });
  fs.writeFileSync(path.join(shots, 'q1-face-before.png'), cover.before);
  fs.writeFileSync(path.join(shots, 'q2-face-during.png'), cover.during);
  ok('突臉確實改變了畫面（截圖位元組差異 > 8%）',
    Math.abs(cover.during.length - cover.before.length) / cover.before.length > 0.08,
    { before: cover.before.length, during: cover.during.length });

  await page.waitForTimeout(900);

  /* ---------- 3. 冷卻 ---------- */
  const cool = await page.evaluate(async () => {
    const M = window.__MZ;
    M.scareTry(0, { force: true, cooldown: 4 });   // 觸發並留下 4 秒冷卻
    await new Promise(r => setTimeout(r, 420));    // 等 busy 結束
    const a = M.scareState().count;
    const second = M.scareTry(0, {});              // 無 force → 應被冷卻擋掉
    return { a, second, cool: M.scareState().cool, count: M.scareState().count };
  });
  ok('突臉有冷卻（連續觸發第二次被擋）', cool.second === false && cool.cool > 0, cool);
  await page.waitForTimeout(1800);

  /* ---------- 4. 假磁帶 ---------- */
  const ft = await page.evaluate(() => {
    const M = window.__MZ;
    return {
      cell: M.fakeTapeCell(),
      real: M.tapeCells,
      same: M.fakeTapeCell() ? M.tapeCells.some(t => t[0] === M.fakeTapeCell()[0] && t[1] === M.fakeTapeCell()[1]) : true
    };
  });
  ok('假磁帶存在，且不佔用 5 支真磁帶的位置', !!ft.cell && !ft.same,
    { cell: ft.cell, realCount: ft.real.length });

  const fakePick = await page.evaluate(async () => {
    const M = window.__MZ;
    const [x, y] = M.fakeTapeCell();
    const before = { tapes: M.state.tapes, sanity: M.state.sanity };
    M.go(x, y);
    await new Promise(r => setTimeout(r, 700));
    return { before, after: { tapes: M.state.tapes, sanity: M.state.sanity }, taken: M.fakeTapeTaken() };
  });
  ok('假磁帶被撿起：不計數', fakePick.after.tapes === fakePick.before.tapes && fakePick.taken,
    { before: fakePick.before.tapes, after: fakePick.after.tapes });
  ok('假磁帶被撿起：理智大幅下降（≥ 20）',
    fakePick.before.sanity - fakePick.after.sanity >= 20,
    { from: +fakePick.before.sanity.toFixed(1), to: +fakePick.after.sanity.toFixed(1) });

  /* ---------- 5. 假出口 ---------- */
  const fe = await page.evaluate(() => {
    const M = window.__MZ;
    const f = M.fakeExit();
    if (!f) return null;
    return { ...f, distToReal: Math.round(Math.hypot(f.cx - M.exitCell[0], f.cy - M.exitCell[1])) };
  });
  ok('假出口存在，且離真出口 ≥ 8 格（不會誤導到同一個角落）', !!fe && fe.distToReal >= 8, fe);

  const feTrip = await page.evaluate(async () => {
    const M = window.__MZ;
    const f = M.fakeExit();
    M.go(f.cx, f.cy);
    await new Promise(r => setTimeout(r, 900));
    return {
      tripped: M.fakeExit().tripped,
      popup: document.getElementById('mz-popup').classList.contains('on'),
      popText: document.getElementById('mz-popup-txt').textContent,
      sanity: +M.state.sanity.toFixed(1),
      mode: M.state.mode
    };
  });
  ok('走到假出口 → 觸發（tripped）', feTrip.tripped, { tripped: feTrip.tripped });
  ok('假出口彈出 Windows 98 視窗（千禧年梗）', feTrip.popup && /非法操作/.test(feTrip.popText),
    { popup: feTrip.popup, text: feTrip.popText });
  ok('假出口會扣理智', feTrip.sanity < 92, { sanity: feTrip.sanity });
  await page.waitForTimeout(2600);

  /* ---------- 6. CRT ---------- */
  const crt = await page.evaluate(async () => {
    const M = window.__MZ;
    const info = M.y2kInfo();
    // 輪播只在 16m 內發生（遠處不值得每幀換貼圖），所以先站到電視旁
    const cells = M.crtCells();
    if (cells.length) { M.go(cells[0][0], cells[0][1]); }
    await new Promise(r => setTimeout(r, 600));
    let greenLight = null, screens = 0;
    M.scene().traverse(o => {
      if (o.isPointLight && o.color) {
        const c = o.color;
        if (c.g > c.r + 0.15 && c.g > c.b + 0.05 && !greenLight) greenLight = { r: +c.r.toFixed(2), g: +c.g.toFixed(2), b: +c.b.toFixed(2) };
      }
      if (o.name === 'crtScreen') screens++;
    });
    // 雪花是否在輪播：記下 map 參照，等一段時間再比
    const grab = () => {
      const arr = [];
      M.scene().traverse(o => { if (o.name === 'crtScreen') arr.push(o.material.map); });
      return arr;
    };
    const seen = new Set();
    for (let k = 0; k < 8; k++) {
      grab().forEach(m => seen.add(m.uuid));
      await new Promise(r => setTimeout(r, 180));
    }
    return { info, greenLight, screens, distinct: seen.size };
  });
  ok('走廊裡有 2 台 CRT', crt.info.crt === 2, crt.info);
  ok('CRT 使用螢光綠點光（G 通道最強）', !!crt.greenLight, crt.greenLight);
  ok('CRT 螢幕是雪花貼圖，且持續輪播（1.5 秒內至少換過 2 種）', crt.screens >= 2 && crt.distinct >= 2,
    { screens: crt.screens, distinct: crt.distinct });
  ok('雪花共準備 5 幀', crt.info.frames === 5, { frames: crt.info.frames });

  /* ---------- 7. 白影 ---------- */
  const ghost = await page.evaluate(async () => {
    const M = window.__MZ;
    const showed = M.flashFigure();
    const vis = M.ghostVisible();
    await new Promise(r => setTimeout(r, 800));
    const still = M.ghostVisible();
    return { showed, vis, still };
  });
  ok('白影可以出現在視線內', ghost.showed && ghost.vis, ghost);
  ok('白影 < 0.7s 內消失（一閃就沒，不是站在那裡）', !ghost.still, { still: ghost.still });

  /* ---------- 8. VHS 時間碼與掃描線 ---------- */
  const osd = await page.evaluate(async () => {
    const M = window.__MZ;
    const el = document.getElementById('mz-tc');
    const a = el.textContent;
    await new Promise(r => setTimeout(r, 1400));
    const b2 = el.textContent;
    const crtEl = document.getElementById('mz-crt');
    const st = getComputedStyle(crtEl);
    return { a, b: b2, on: document.getElementById('mz-osd').classList.contains('on'), opacity: +st.opacity, z: +st.zIndex };
  });
  ok('VHS 時間碼在跑（且格式為 00:mm:ss）', /^00:\d{2}:\d{2}$/.test(osd.a) && osd.a !== osd.b, osd);
  ok('CRT 掃描線壓在突臉之上（同一段錄影帶），選單之下', osd.opacity > 0.3 && osd.z === 17 && osd.z < 20,
    { opacity: osd.opacity, z: osd.z });

  /* ---------- 9. 死亡必觸發大突臉 ---------- */
  const death = await page.evaluate(async () => {
    const M = window.__MZ;
    M.freezeMonster(false);
    const before = M.scareState().count;
    M.go(11, 11);
    M.moveMonster(11, 11);
    await new Promise(r => setTimeout(r, 1600));
    const st = M.scareState();
    return { before, count: st.count, last: st.last, mode: M.state.mode };
  });
  ok('被抓住 → 觸發突臉', death.count > death.before, { before: death.before, after: death.count });
  ok('死亡突臉是「大」級（滿屏 + 長尾音）', death.last && death.last.big === true, death.last);
  ok('死亡狀態機正確', death.mode === 'dead', { mode: death.mode });

  /* ---------- 10. 離線與例外 ---------- */
  const external = reqs.filter(u => !u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:'));
  ok('加入千禧年層後仍然零外部請求', external.length === 0, { total: reqs.length, external: external.slice(0, 3) });
  ok('全程無 JS 例外', errs.length === 0, { errs: errs.slice(0, 3) });

  const pass = rows.filter(r => r.ok).length;
  console.log(`\n${pass}/${rows.length} PASS`);
  fs.writeFileSync(path.join(__dirname, "maze-y2k-results.json"), JSON.stringify({ at: new Date().toISOString(), rows }, null, 2));
  await b.close();
  process.exit(pass === rows.length ? 0 : 1);
})();
