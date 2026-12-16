'use strict';
/* ============================================================================
 * maze-net.cjs — 十人聯機版回歸（真實 WebSocket 連線，不是只測檔案存在）
 * 用法： node 03-tests/maze-net.cjs
 * ==========================================================================*/
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const net = require('net');

const ROOT = path.resolve(__dirname, '..');
const MZ = require(path.join(ROOT, '02-source/maze-shared.js'));
const app = require(path.join(ROOT, '07-server/server.js'));

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; failures.push(name + (extra ? '  → ' + extra : '')); console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}
function section(t) { console.log('\n── ' + t + ' ──'); }

/* ---------------- 極簡 WebSocket 客戶端（RFC6455，客戶端幀必須 mask） ---------------- */
class MiniWS {
  constructor(port, urlPath) {
    this.port = port; this.urlPath = urlPath;
    this.buf = Buffer.alloc(0); this.msgs = []; this.onmsg = null;
    this.opened = false; this.closed = false; this.frags = null;
  }
  connect() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      this.sock = net.connect(this.port, '127.0.0.1', () => {
        this.sock.write(
          'GET ' + this.urlPath + ' HTTP/1.1\r\n' +
          'Host: 127.0.0.1:' + this.port + '\r\n' +
          'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
          'Sec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Version: 13\r\n\r\n');
      });
      let handshake = false;
      this.sock.on('data', d => {
        if (!handshake) {
          const s = d.toString('latin1'), idx = s.indexOf('\r\n\r\n');
          if (idx < 0) return;
          handshake = true; this.opened = true;
          const rest = d.subarray(Buffer.byteLength(s.slice(0, idx + 4), 'latin1'));
          if (s.indexOf('101 Switching Protocols') < 0) return reject(new Error('握手失敗: ' + s.slice(0, 80)));
          resolve(this);
          if (rest.length) this._feed(rest);
          return;
        }
        this._feed(d);
      });
      this.sock.on('error', reject);
      this.sock.on('close', () => { this.closed = true; });
    });
  }
  _feed(d) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : Buffer.from(d);
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = !!(b[0] & 0x80), op = b[0] & 0x0F;
      let len = b[1] & 0x7F, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = b.readUInt32BE(6); off = 10; }
      if (b.length < off + len) return;
      const payload = Buffer.from(b.subarray(off, off + len));
      this.buf = b.subarray(off + len);
      if (op === 0x8) { this.close(); return; }
      if (op === 0x9) { this._raw(0xA, payload); continue; }
      if (op === 0x0) { if (this.frags) { this.frags.push(payload); if (fin) { const all = Buffer.concat(this.frags); this.frags = null; this._emit(this.fragOp, all); } } continue; }
      if (!fin) { this.frags = [payload]; this.fragOp = op; continue; }
      this._emit(op, payload);
    }
  }
  _emit(op, payload) {
    const msg = op === 0x1 ? { text: payload.toString('utf8'), bin: null } : { text: null, bin: payload };
    this.msgs.push(msg);
    if (this.onmsg) this.onmsg(msg);
  }
  _raw(op, payload) {
    const len = payload.length;
    const head = len < 126 ? Buffer.alloc(2) : Buffer.alloc(4);
    head[0] = 0x80 | op;
    if (len < 126) head[1] = 0x80 | len;
    else { head[1] = 0x80 | 126; head.writeUInt16BE(len, 2); }
    const key = crypto.randomBytes(4), masked = Buffer.from(payload);
    for (let i = 0; i < masked.length; i++) masked[i] ^= key[i & 3];
    try { this.sock.write(Buffer.concat([head, key, masked])); } catch (e) { }
  }
  sendText(s) { this._raw(0x1, Buffer.from(s, 'utf8')); }
  sendBin(b) { this._raw(0x2, Buffer.from(b)); }
  waitText(t, timeoutMs) {
    return new Promise((resolve, reject) => {
      const found = this.msgs.find(m => m.text && (!t || JSON.parse(m.text).t === t));
      if (found) return resolve(JSON.parse(found.text));
      const to = setTimeout(() => reject(new Error('timeout waiting ' + t)), timeoutMs || 4000);
      this.onmsg = m => {
        if (!m.text) return;
        let j; try { j = JSON.parse(m.text); } catch (e) { return; }
        if (!t || j.t === t) { clearTimeout(to); this.onmsg = null; resolve(j); }
      };
    });
  }
  close() { try { this.sock.end(); } catch (e) { } }
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function sha(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

/* ---------------- 測試主體 ---------------- */
(async () => {
  const server = http.createServer(app);
  app.attachMazeWs(server);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  try {
    section('1 · 產物與雙軌共存');
    const solo = fs.readFileSync(path.join(ROOT, '05-delivery/maze.html'));
    const online = fs.readFileSync(path.join(ROOT, '05-delivery/maze-online.html'));
    // 2026-12-16：待機大廳可走動（導航位圖 lobby-nav.json 內聯、lobby3d 鍵盤走位）後重建雙版，更新基線哈希
    ok('單機 maze.html 與當前交付基線一致', sha(solo) === '90648b4f2d56bd736cbdec74f40391fa9125eac12ed76cdc2b868134ad242531', sha(solo));
    ok('聯機 maze-online.html 存在且 >1MB', online.length > 1000000, online.length + 'B');
    const html = online.toString('utf8');
    ok('聯機單檔零外部引用', !/(src|href)\s*=\s*["'](https?:|\/\/)/i.test(html));
    ok('聯機單檔內聯 three（415 匯出）', html.includes('window.THREE=THREE'));
    ok('聯機單檔內聯共享層', html.includes('maze-shared.js') && html.includes('window.MZ'));
    ok('體積光錐 shader 已內聯', html.includes('Flashlight_VolumetricCone') === false && html.includes('axialFade') && html.includes('AdditiveBlending'));
    ok('35mm 分級 5 組齊全', MZ.LOOP_PRESETS.length === 5);
    ok('撕碎照片 6 片 / 喊話 8 條', MZ.PHOTO_CAPTIONS.length === 6 && MZ.SHOUTS.length === 8);

    section('2 · 確定性世界（48 組種子）');
    let genOk = 0, genFail = 0, maxResample = 0;
    for (const p of [3, 5, 8, 10]) {
      for (let s = 0; s < 12; s++) {
        try {
          const w = MZ.buildWorld(1000 + s * 7919, p);
          genOk++; maxResample = Math.max(maxResample, w.attempt);
        } catch (e) { genFail++; }
      }
    }
    ok('4 檔 × 12 種子 = 48 組全部生成成功', genOk === 48 && genFail === 0, genOk + '/' + genFail);
    ok('重採樣在 40 次預算內', maxResample < 40, 'max=' + maxResample);
    const w1 = MZ.buildWorld(424242, 10), w2 = MZ.buildWorld(424242, 10), w3 = MZ.buildWorld(424243, 10);
    const gridHash = w => sha(Buffer.from(JSON.stringify(w.grid)));
    ok('同種子同人數 → 完全相同迷宮', gridHash(w1) === gridHash(w2));
    ok('不同種子 → 不同迷宮', gridHash(w1) !== gridHash(w3));
    ok('兩端複算的出口格一致', JSON.stringify(w1.exitCell) === JSON.stringify(w2.exitCell));
    const sizes = new Array(w1.zones).fill(0);
    w1.zone.forEach(z => { if (z >= 0) sizes[z]++; });
    ok('區大小 max/min ≤ 2.0', Math.max(...sizes) / Math.min(...sizes) <= 2.0, sizes.join('/'));
    ok('每區都有閘箱且互不相同', w1.hatches.length === w1.zones &&
      new Set(w1.hatches.map(h => h.join(','))).size === w1.hatches.length);
    ok('磁帶數 = 真磁帶 + 假磁帶', w1.tapes.length === 10 + 2, w1.tapes.length);
    ok('牆 AABB 已生成（客戶端與服務端共用）', w1.boxes.length > 500, w1.boxes.length);

    section('2b · 1F 循環殘留層：單機 / 聯機同步守門');
    /* 2026-12-14 起的要求：兩版必須一起更新。這裡直接驗交付物與共享層，
     * 任何一版漏掉固定關卡骨架都會紅燈。 */
    ok('共享層導出 carveLoopLayout', typeof MZ.carveLoopLayout === 'function');
    var gT = [];
    for (var ty = 0; ty < 23; ty++) {
      var trow = [];
      for (var tx = 0; tx < 23; tx++) trow.push({ n: true, s: true, e: true, w: true, v: false });
      gT.push(trow);
    }
    MZ.carveLoopLayout(gT, 23);
    ok('固定雙排主走廊導通', gT[10][2].e === false && gT[11][5].e === false && gT[10][19].e === false);
    ok('固定教室A / 樓梯間骨架導通', gT[2][9].e === false && gT[21][10].n === false);
    var gT2 = MZ.genMaze(23, MZ.mulberry32(7));
    MZ.carveLoopLayout(gT2, 23);
    var dd = MZ.bfsDist(gT2, 23, 0, 0), unreached = 0;
    for (var di2 = 0; di2 < 23 * 23; di2++) if (dd[di2] < 0) unreached++;
    ok('carve 只拆牆：529 格仍全連通', unreached === 0, unreached);
    ok('單機交付物含固定關卡生成器', solo.toString().includes('genLoopMaze'));
    ok('聯機交付物含固定關卡生成器', html.includes('carveLoopLayout'));

    section('2c · 場景參考層：單機 / 聯機同步守門');
    /* 2026-12-14 場景參考圖落地：發光紅字 / 成排課桌 / 吊頂格柵 / 樓梯扶手 / CRT。
     * 兩版都要有，避免只改一版。 */
    ok('單機交付物含發光紅字紋理', solo.toString().includes('txExamGlyph'));
    ok('聯機交付物含發光紅字紋理', html.includes('examGlyphTex'));
    ok('單機交付物含成排課桌與吊頂格柵',
      solo.toString().includes('2×2 成排課桌') && solo.toString().includes('礦棉板吊頂格柵'));
    ok('聯機交付物含成排課桌與吊頂格柵',
      html.includes('2×2 成排課桌') && html.includes('礦棉板吊頂格柵'));
    ok('單機交付物含樓梯扶手', solo.toString().includes('樓梯間扶手'));
    ok('聯機交付物含樓梯扶手', html.includes('樓梯間扶手'));

    section('3 · 二進位協議與插值');
    const inp = MZ.Proto.packInput(0.5, -0.25, 1.2, 17, 42);
    const pi = MZ.Proto.parseInput(inp);
    ok('packInput/parseInput 往返', Math.abs(pi.dx - 0.5) < 1e-6 && Math.abs(pi.dz + 0.25) < 1e-6 && pi.flags === 17 && pi.seq === 42);
    const snap = {
      tick: 999, loopId: 2, poweredZones: 3, everPowered: 7,
      players: Array.from({ length: 10 }, (_, i) => ({ id: i + 1, x: i * 1.23 - 6, z: -i * 0.77, yaw: i * 0.6, flags: 21, hp: 88, battery: 45, zone: i % 4 })),
      monsters: [{ id: 0, x: 3.4, z: 5.6, state: 1, targetId: 3 }],
    };
    const sb = MZ.Proto.packSnapshot(snap);
    const ps = MZ.Proto.parseSnapshot(sb);
    ok('10 人快照 ≤ 150B', sb.length <= 150, sb.length + 'B');
    ok('快照玩家數 / 怪物數還原', ps.players.length === 10 && ps.monsters.length === 1);
    ok('座標精度到 0.01m', Math.abs(ps.players[7].x - snap.players[7].x) < 0.011);
    ok('flags / everPowered / loopId 還原', ps.players[0].flags === 21 && ps.everPowered === 7 && ps.loopId === 2);
    const v = new MZ.Vault(3);
    v.add({ time: 0, players: [{ id: 1, x: 0, z: 0, yaw: 0.1 }], monsters: [] });
    v.add({ time: 50, players: [{ id: 1, x: 2, z: 2, yaw: 6.0 }], monsters: [] });
    v.add({ time: 100, players: [{ id: 1, x: 4, z: 4, yaw: 6.2 }], monsters: [] });
    const iv = v.interpPlayer(1, 75);
    ok('Vault 3 幀插值（含 time=0 邊界）', iv && Math.abs(iv.x - 3) < 0.01, iv && iv.x);
    ok('Vault 角度最短路不跳 2π', iv && iv.yaw > 5.9 && iv.yaw < 6.3, iv && iv.yaw);

    section('4 · HTTP 路由');
    const get = p => new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path: p }, res => {
        const c = []; res.on('data', d => c.push(d));
        res.on('end', () => resolve({ code: res.statusCode, buf: Buffer.concat(c) }));
      }).on('error', reject);
    });
    const r1 = await get('/maze'), r2 = await get('/maze-online'), r3 = await get('/api/maze/rooms');
    ok('GET /maze 回 200 且位元組一致', r1.code === 200 && sha(r1.buf) === sha(solo));
    ok('GET /maze-online 回 200 且位元組一致', r2.code === 200 && sha(r2.buf) === sha(online));
    ok('GET /api/maze/rooms 回 rooms 陣列', r3.code === 200 && Array.isArray(JSON.parse(r3.buf.toString()).rooms));
    const home = await get('/');
    ok('首頁仍含單機入口（SSR 未破壞）', home.code === 200 && home.buf.toString().includes('/maze'));
    ok('首頁新增十人聯機入口', home.buf.toString().includes('/maze-online'));

    section('5 · 真實 WebSocket：2 人房');
    const c1 = await new MiniWS(port, '/ws/maze?create=1&name=' + encodeURIComponent('房主')).connect();
    const hello1 = await c1.waitText('hello', 4000);
    ok('建立房間回 hello', hello1.host === true && /^[A-Z0-9]{6}$/.test(hello1.code), hello1.code);
    const code = hello1.code;
    const c2 = await new MiniWS(port, '/ws/maze?code=' + code + '&name=' + encodeURIComponent('隊員')).connect();
    const hello2 = await c2.waitText('hello', 4000);
    ok('第二人加入同房間', hello2.code === code && hello2.host === false && hello2.id !== hello1.id);
    const pl = await c1.waitText('players', 4000).catch(() => null);
    ok('房主收到玩家清單', !!pl || c1.msgs.some(m => m.text && JSON.parse(m.text).t === 'players'));
    c1.sendText(JSON.stringify({ t: 'begin', seed: 123456 }));
    const st1 = await c1.waitText('start', 4000);
    const st2 = await c2.waitText('start', 4000);
    ok('兩端收到同一個種子', st1.seed === 123456 && st2.seed === st1.seed, st1.seed + '/' + st2.seed);
    ok('兩端人數一致（3 人檔）', st1.count === 2 && st1.tier === 3, st1.count + '/' + st1.tier);
    ok('世界摘要含出口與閘箱', Array.isArray(st1.world.hatches) && Array.isArray(st1.world.exitCell));
    await sleep(320);
    const bins1 = c1.msgs.filter(m => m.bin), bins2 = c2.msgs.filter(m => m.bin);
    ok('兩端都收到二進位快照', bins1.length >= 3 && bins2.length >= 3, bins1.length + '/' + bins2.length);
    const s1 = MZ.Proto.parseSnapshot(bins1[bins1.length - 1].bin);
    const s2 = MZ.Proto.parseSnapshot(bins2[bins2.length - 1].bin);
    ok('快照可解析且玩家數 = 2', s1 && s2 && s1.players.length === 2 && s2.players.length === 2);
    ok('兩端看到同一怪物座標（服務端權威）', s1 && s2 &&
      s1.monsters.length === s2.monsters.length &&
      Math.abs(s1.monsters[0].x - s2.monsters[0].x) < 0.02,
      s1 && s1.monsters[0] && s1.monsters[0].x);
    ok('兩端 tick 一致', s1 && s2 && Math.abs(s1.tick - s2.tick) <= 1, s1 && s2 && s1.tick + '/' + s2.tick);
    // 發 input 並驗證位置真的動了
    const before = s1.players.find(p => p.id === hello1.id);
    for (let i = 0; i < 12; i++) { c1.sendBin(MZ.Proto.packInput(0, -1, 0, MZ.F.LIGHT_ON, i)); await sleep(50); }
    const binsAfter = c1.msgs.filter(m => m.bin);
    const sAfter = MZ.Proto.parseSnapshot(binsAfter[binsAfter.length - 1].bin);
    const after = sAfter.players.find(p => p.id === hello1.id);
    ok('客戶端 input 真的推動伺服器位置', before && after && Math.hypot(after.x - before.x, after.z - before.z) > 0.15,
      before && after && Math.hypot(after.x - before.x, after.z - before.z).toFixed(3));
    c1.sendText(JSON.stringify({ t: 'shout', i: 0 }));
    const shout = await c2.waitText('shout', 3000).catch(() => null);
    ok('預設喊話轉發給同房間', !!shout && shout.i === 0);

    section('5b · 本輪修復：同名房主 / 開局保護 / flash 權威 / 房主轉移');
    const h1 = await new MiniWS(port, '/ws/maze?create=1&name=' + encodeURIComponent('勘查員')).connect();
    const hh1 = await h1.waitText('hello', 4000);
    const h2 = await new MiniWS(port, '/ws/maze?code=' + hh1.code + '&name=' + encodeURIComponent('勘查員')).connect();
    const hh2 = await h2.waitText('hello', 4000);
    ok('同名玩家僅首位是房主（hostId 判定）',
      hh1.host === true && hh2.host === false && hh1.id !== hh2.id,
      { h1: hh1.host, h2: hh2.host });
    h1.sendText(JSON.stringify({ t: 'begin', seed: 555001 }));
    await h1.waitText('start', 4000);
    await sleep(280);
    const hs = MZ.Proto.parseSnapshot(h1.msgs.filter(m => m.bin).slice(-1)[0].bin);
    const anyDowned = hs.players.some(p => p.flags & MZ.F.DOWNED);
    let minD = Infinity;
    hs.players.forEach(p => hs.monsters.forEach(m => { minD = Math.min(minD, Math.hypot(p.x - m.x, p.z - m.z)); }));
    ok('開局無人倒地、怪物遠離出生點', !anyDowned && minD > 3,
      { downed: anyDowned, minD: +minD.toFixed(2) });
    h1.sendText(JSON.stringify({ t: 'flash', on: false }));
    await sleep(240);
    const hf = MZ.Proto.parseSnapshot(h1.msgs.filter(m => m.bin).slice(-1)[0].bin);
    const hme = hf.players.find(p => p.id === hh1.id);
    ok('flash off → 服務端權威清 LIGHT_ON 位', hme && !(hme.flags & MZ.F.LIGHT_ON), hme && hme.flags);
    h1.close();
    await sleep(220);
    const plAfter = h2.msgs.filter(m => m.text && JSON.parse(m.text).t === 'players').slice(-1)[0];
    const listAfter = plAfter && JSON.parse(plAfter.text).players;
    const hostsAfter = listAfter ? listAfter.filter(p => p.host).length : -1;
    ok('房主離線後轉交且仍僅 1 名房主',
      hostsAfter === 1 && !!(listAfter.find(p => p.id === hh2.id) || {}).host,
      JSON.stringify({ hosts: hostsAfter, list: listAfter, hh1: hh1.id, hh2: hh2.id }));
    h2.close();

    section('6 · 10 人上限與房間隔離');
    const big = await new MiniWS(port, '/ws/maze?create=1&name=' + encodeURIComponent('大房')).connect();
    const bh = await big.waitText('hello', 4000);
    const clients = [big];
    for (let i = 1; i < 10; i++) {
      const c = await new MiniWS(port, '/ws/maze?code=' + bh.code + '&name=P' + i).connect();
      await c.waitText('hello', 4000); clients.push(c);
    }
    ok('10 人全部進房', app._mazeHub.get(bh.code).players.size === 10, app._mazeHub.get(bh.code).players.size);
    const c11 = await new MiniWS(port, '/ws/maze?code=' + bh.code + '&name=' + encodeURIComponent('第11人')).connect();
    const err11 = await c11.waitText('error', 3000).catch(() => null);
    ok('第 11 人被拒（上限 10）', !!err11 && /已滿/.test(err11.msg), err11 && err11.msg);
    big.sendText(JSON.stringify({ t: 'begin', seed: 987654 }));
    await sleep(300);
    const allStart = clients.every(c => c.msgs.some(m => m.text && JSON.parse(m.text).t === 'start'));
    ok('10 人全部收到同一 start', allStart);
    const seeds = clients.map(c => JSON.parse(c.msgs.find(m => m.text && JSON.parse(m.text).t === 'start').text).seed);
    ok('10 人種子完全一致', new Set(seeds).size === 1 && seeds[0] === 987654);
    const bigSnap = MZ.Proto.parseSnapshot(big.msgs.filter(m => m.bin).slice(-1)[0].bin);
    ok('10 人快照玩家數 = 10', bigSnap && bigSnap.players.length === 10, bigSnap && bigSnap.players.length);
    ok('10 人快照 < 150B（頻寬預算）', big.msgs.filter(m => m.bin).slice(-1)[0].bin.length < 150,
      big.msgs.filter(m => m.bin).slice(-1)[0].bin.length + 'B');
    const otherSnap = MZ.Proto.parseSnapshot(clients[5].msgs.filter(m => m.bin).slice(-1)[0].bin);
    ok('不同客戶端看到的怪物座標一致', bigSnap && otherSnap &&
      Math.abs(bigSnap.monsters[0].x - otherSnap.monsters[0].x) < 0.05);
    c11.close();

    section('7 · 共享層在瀏覽器上下文（無 Buffer / 無 module）');
    const vm = require('vm');
    const sandbox = { globalThis: null, Math: Math, Date: Date, console: console, Uint8Array: Uint8Array,
      Int8Array: Int8Array, Int32Array: Int32Array, Uint32Array: Uint32Array, DataView: DataView,
      Array: Array, Object: Object, JSON: JSON, Set: Set, Map: Map, Number: Number, String: String,
      Error: Error, isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(ROOT, '02-source/maze-shared.js'), 'utf8'), sandbox);
    ok('無 Buffer 環境仍能載入共享層', !!sandbox.MZ && typeof sandbox.MZ.buildWorld === 'function');
    const bIn = sandbox.MZ.Proto.packInput(0.3, 0.4, 1, 5, 9);
    ok('無 Buffer 環境 packInput 走 Uint8Array', bIn instanceof Uint8Array && sandbox.MZ.Proto.parseInput(bIn).flags === 5);
    const bw = sandbox.MZ.buildWorld(424242, 10);
    ok('瀏覽器端複算與 Node 端一致', sha(Buffer.from(JSON.stringify(bw.grid))) === gridHash(w1));

    section('8 · 清理');
    for (const r of app._mazeHub.rooms.values()) r.destroy();
    ok('所有房間計時器已停止', [...app._mazeHub.rooms.values()].every(r => r.timer === null));

  } catch (e) {
    fail++; failures.push('未預期例外: ' + e.stack);
    console.error('\n[EXCEPTION]', e.stack);
  } finally {
    for (const r of app._mazeHub.rooms.values()) r.destroy();
    server.close();
  }

  console.log('\n════════════════════════════════════════');
  console.log('maze-net.cjs  ' + pass + ' / ' + (pass + fail) + ' 通過');
  if (failures.length) { console.log('失敗項：'); failures.forEach(f => console.log('  - ' + f)); }
  console.log('════════════════════════════════════════');
  process.exit(fail ? 1 : 0);
})();
