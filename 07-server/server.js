'use strict';
// 境居任務所 · Node.js / Express 服務端動態版
// 啟動： node server.js  (預設 http://127.0.0.1:8787)
// 環境變數： PORT、JINGJU_NAME（排行榜顯示名）
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const ssr = require('./src/ssr');
const store = require('./src/store');
const { catalog, priceTable } = require('./src/data');
const { WsServer } = require('./maze-net/ws-mini');
const { RoomHub, MAX_PLAYERS } = require('./maze-net/maze-room');

const app = express();
const PORT = Number(process.env.PORT) || 8787;
const NAME = process.env.JINGJU_NAME || '設計師';

// ---------- 聯機房間（10 人以內，服務端權威） ----------
const hub = new RoomHub();
const wsServer = new WsServer();

function playerList(room) {
  return [...room.players.values()].map(p => ({
    id: p.id, name: p.name, role: p.role, host: p.id === room.hostId,
  }));
}
function broadcastPlayers(room) { room.broadcast({ t: 'players', players: playerList(room) }); }

wsServer.on('connection', (conn, req) => {
  let u;
  try { u = new URL(req.url, 'http://localhost'); } catch (e) { conn.close(1008); return; }
  const code = (u.searchParams.get('code') || '').toUpperCase();
  const name = (u.searchParams.get('name') || '勘查員').slice(0, 12);
  const create = u.searchParams.get('create') === '1';
  const reconnectId = Number(u.searchParams.get('rid') || 0);

  let room;
  if (create) room = hub.create(name);
  else if (code) room = hub.get(code);
  else room = hub.findAny() || hub.create(name);
  if (!room) {
    conn.send(JSON.stringify({ t: 'error', msg: '房間不存在或已滿' }));
    conn.close(1000); return;
  }
  const p = room.add(conn, name, reconnectId);
  if (!p) {
    conn.send(JSON.stringify({ t: 'error', msg: '房間已滿（上限 ' + MAX_PLAYERS + ' 人）' }));
    conn.close(1000); return;
  }

  conn.on('message', (data, isBinary) => {
    if (isBinary) { room.onInput(p, data); return; }
    let msg;
    try { msg = JSON.parse(data); } catch (e) { return; }
    if (msg.t === 'begin') {
      if (p.id === room.hostId && room.phase === 'lobby') {
        const started = room.start(msg.seed | 0);
        if (!started) conn.send(JSON.stringify({ t: 'error', msg: '本局已開始' }));
      }
      return;
    }
    room.onEvent(p, msg);
  });
  conn.on('close', () => { room.onDisconnect(conn); broadcastPlayers(room); });

  conn.send(JSON.stringify({
    t: 'hello', id: p.id, code: room.code, host: p.id === room.hostId,
    phase: room.phase, players: playerList(room),
  }));
  broadcastPlayers(room);
  // 中途加入：補發世界種子，讓新進客戶端能複算同一張迷宮
  if (room.phase === 'playing' && room.world) {
    conn.send(JSON.stringify({
      t: 'start', seed: room.seed, count: room.worldCount || room.world.tier.key,
      tier: room.world.tier.key, world: room.worldDigest(),
    }));
  }
});

/** 把 WebSocket 掛到任意 http.Server（供啟動與測試复用） */
function attachMazeWs(server) {
  wsServer.attach(server, '/ws/maze');
  const beat = setInterval(() => {
    for (const c of wsServer.clients) {
      if (!c.alive) { c.close(1001); continue; }
      c.ping();
    }
    hub.sweep();
  }, 30000);
  beat.unref && beat.unref();
  return server;
}
app.attachMazeWs = attachMazeWs;
app._mazeHub = hub;

app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// 簡單存取日誌（可 JINGJU_QUIET=1 關閉）
if (!process.env.JINGJU_QUIET) {
  app.use((req, res, next) => {
    const t = Date.now();
    res.on('finish', () => console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - t}ms`));
    next();
  });
}

function ok(res, obj) { res.json({ ok: true, ...obj }); }
function fail(res, code, msg) { res.status(code).json({ ok: false, error: msg }); }

// ---------- 健康檢查 ----------
app.get('/api/health', (req, res) => {
  ok(res, {
    service: 'jingju-server', version: '1.0.0',
    uptime: Math.round(process.uptime()),
    dataDir: path.relative(path.resolve(__dirname, '..'), store.DATA_DIR),
    missions: catalog().missions.length
  });
});

// ---------- 資料目錄（SSR / 外部客戶端都能取） ----------
app.get('/api/catalog', (req, res) => {
  const c = catalog();
  ok(res, { ...c, prices: priceTable() });
});

// ---------- 存檔 API ----------
app.get('/api/save', (req, res) => {
  const id = req.query.clientId || ssr.clientIdFrom(req);
  const row = store.getSave(String(id));
  ok(res, { clientId: String(id), save: row });
});

app.post('/api/save', (req, res) => {
  const id = (req.body && req.body.clientId) || ssr.clientIdFrom(req);
  const data = req.body && req.body.save;
  if (!data || typeof data !== 'object') return fail(res, 400, '缺少 save 資料');
  if (data.version !== 1 || !Array.isArray(data.best) || !data.scene) return fail(res, 400, '存檔格式不符合 jingju-design-quests-v1');
  try {
    const row = store.putSave(String(id), data);
    ok(res, { clientId: String(id), updatedAt: row.updatedAt });
  } catch (e) { fail(res, 413, e.message); }
});

app.delete('/api/save', (req, res) => {
  const id = req.query.clientId || ssr.clientIdFrom(req);
  ok(res, { deleted: store.deleteSave(String(id)) });
});

// ---------- 排行榜 API ----------
app.get('/api/leaderboard', (req, res) => {
  const m = req.query.mission;
  ok(res, { mission: m === undefined ? 'all' : Number(m), entries: store.getLeaderboard(m) });
});

app.post('/api/submit', (req, res) => {
  const b = req.body || {};
  const id = b.clientId || ssr.clientIdFrom(req);
  if (!Number.isInteger(b.mission) || b.mission < 0 || b.mission > 2) return fail(res, 400, 'mission 必須是 0~2');
  if (!(Number(b.stars) >= 0 && Number(b.stars) <= 3)) return fail(res, 400, 'stars 必須是 0~3');
  try {
    const result = store.submitScore({ ...b, clientId: String(id), name: b.name || NAME });
    ok(res, result);
  } catch (e) { fail(res, 500, e.message); }
});

// 瀏覽器會自動探測 favicon；回 204 避免 404 雜訊（不影響任何既有路由）
app.get('/favicon.ico', (req, res) => res.status(204).end());

// ---------- 恐怖迷宮《長廊 · 2005》 ----------
// 單機版：獨立離線單檔，不經過 SSR 注入（它自帶完整的場景與 HUD）。
const MAZE_HTML = path.resolve(__dirname, '../05-delivery/maze.html');
function sendMazeHtml(res, file, buildHint) {
  fs.readFile(file, (err, buf) => {
    if (err) return fail(res, 404, '找不到 ' + path.basename(file) + '，請先執行 ' + buildHint);
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'no-store');
    res.send(buf);
  });
}
app.get('/maze', (req, res) => sendMazeHtml(res, MAZE_HTML, 'node 02-source/build-maze.cjs'));

// 聯機版：單檔客戶端 + 一個 Node 進程（WebSocket 走 /ws/maze）。
const MAZE_ONLINE_HTML = path.resolve(__dirname, '../05-delivery/maze-online.html');
app.get('/maze-online', (req, res) => sendMazeHtml(res, MAZE_ONLINE_HTML, 'node 02-source/build-maze-online.cjs'));

// 房間摘要（除錯／健康檢查用，不洩漏玩家位置）
app.get('/api/maze/rooms', (req, res) => {
  ok(res, {
    rooms: [...hub.rooms.values()].map(r => ({
      code: r.code, phase: r.phase, players: r.players.size,
      max: MAX_PLAYERS, tier: r.world ? r.world.tier.key : null,
    })),
  });
});

// 舊首頁上的入口橫幅：讓「推翻後的遊戲」一眼可達，又不去動 SSR 面板本身。
const MAZE_LAUNCH = `
<div id="maze-launch" style="position:fixed;right:18px;bottom:18px;z-index:2147483000;display:flex;gap:8px">
<a href="/maze-online" style="padding:13px 22px;border-radius:3px;text-decoration:none;
  font:600 13.5px/1.5 'Noto Sans TC','Microsoft JhengHei',sans-serif;letter-spacing:.16em;
  color:#d8f0dc;background:linear-gradient(180deg,rgba(20,74,38,.95),rgba(8,38,20,.97));
  border:1px solid rgba(127,224,138,.55);box-shadow:0 8px 28px rgba(0,0,0,.55)">
  ▶ 十人聯機 · 長廊 2005</a>
<a href="/maze" style="padding:13px 18px;border-radius:3px;text-decoration:none;
  font:600 13.5px/1.5 'Noto Sans TC','Microsoft JhengHei',sans-serif;letter-spacing:.14em;
  color:#f2e6cc;background:linear-gradient(180deg,rgba(122,26,20,.94),rgba(74,12,10,.96));
  border:1px solid rgba(214,150,120,.5);box-shadow:0 8px 28px rgba(0,0,0,.55)">
  獨自勘查</a></div>`;

// ---------- SSR 首頁 ----------
app.get('/', (req, res) => {
  try {
    let html = ssr.render(req);
    if (html.includes('</body>')) html = html.replace('</body>', MAZE_LAUNCH + '</body>');
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'no-store');
    if (/^[A-Za-z0-9_-]{6,64}$/.test(ssr.clientIdFrom(req))) {
      res.set('Set-Cookie', `jingju_client=${ssr.clientIdFrom(req)}; Path=/; Max-Age=31536000; SameSite=Lax`);
    }
    res.send(html);
  } catch (e) { fail(res, 500, 'SSR 失敗：' + e.message); }
});

// ---------- 靜態資源（單檔遊戲的圖片等） ----------
const delivery = path.resolve(__dirname, '../05-delivery');
app.use('/static', express.static(delivery, { fallthrough: true, maxAge: '1h' }));

// ---------- 測試重置端點（僅本機） ----------
if (process.env.JINGJU_TEST === '1') {
  app.post('/api/_reset', (req, res) => { store._reset(); ok(res, {}); });
}

// ---------- 啟動 ----------
// 用 http.createServer(app) 而非 app.listen，才能升級 WebSocket；
// SSR / API / 靜態路由一行未動。測試可 require(app) 後自行 createServer + app.attachMazeWs。
if (require.main === module) {
  const server = http.createServer(app);
  attachMazeWs(server);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`境居任務所服務端已啟動： http://0.0.0.0:${PORT}`);
    console.log(`單機迷宮 /maze  ·  十人聯機 /maze-online  ·  WS /ws/maze`);
    console.log(`API: /api/health  /api/catalog  /api/save  /api/leaderboard  /api/submit  /api/maze/rooms`);
  });
  server.on('error', e => { console.error('啟動失敗', e); process.exit(1); });
}

module.exports = app;
