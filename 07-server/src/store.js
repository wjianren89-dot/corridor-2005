'use strict';
// 輕量 JSON 檔案儲存：存檔按 clientId 隔離，排行榜按關卡排序。
// 刻意不引入資料庫依賴，讓服務端在離線環境也能啟動；資料落在 data/ 目錄。
const fs = require('fs'), path = require('path');

const DATA_DIR = path.resolve(__dirname, '../data');
const SAVES_FILE = path.join(DATA_DIR, 'saves.json');
const BOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');
const MAX_SAVE_BYTES = 512 * 1024;

function ensure() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const [file, fallback] of [[SAVES_FILE, {}], [BOARD_FILE, {}]]) {
    if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(fallback, null, 2));
  }
}
function readJSON(file, fallback) {
  ensure();
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return fallback; }
}
function writeJSON(file, obj) {
  ensure();
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, file);
}

// ---------- 存檔 ----------
function getSave(clientId) {
  const saves = readJSON(SAVES_FILE, {});
  return Object.prototype.hasOwnProperty.call(saves, clientId) ? saves[clientId] : null;
}
function putSave(clientId, data) {
  const text = JSON.stringify(data);
  if (Buffer.byteLength(text) > MAX_SAVE_BYTES) throw new Error('存檔過大');
  const saves = readJSON(SAVES_FILE, {});
  saves[clientId] = { updatedAt: new Date().toISOString(), data };
  writeJSON(SAVES_FILE, saves);
  return saves[clientId];
}
function deleteSave(clientId) {
  const saves = readJSON(SAVES_FILE, {});
  const had = Object.prototype.hasOwnProperty.call(saves, clientId);
  if (had) { delete saves[clientId]; writeJSON(SAVES_FILE, saves); }
  return had;
}
function listSaves() {
  const saves = readJSON(SAVES_FILE, {});
  return Object.entries(saves).map(([id, v]) => ({ clientId: id, updatedAt: v.updatedAt }));
}

// ---------- 排行榜 ----------
function submitScore({ clientId, name, mission, stars, score, elapsed, itemCount }) {
  const board = readJSON(BOARD_FILE, {});
  const key = String(mission);
  const list = board[key] || (board[key] = []);
  const entry = {
    clientId, name: String(name || '匿名設計師').slice(0, 24),
    mission: Number(mission), stars: Math.max(0, Math.min(3, Number(stars) || 0)),
    score: Math.max(0, Math.min(100, Number(score) || 0)),
    elapsed: Math.max(0, Number(elapsed) || 0),
    itemCount: Math.max(0, Number(itemCount) || 0),
    at: new Date().toISOString()
  };
  list.push(entry);
  // 同 client + 同關卡只保留最佳成績
  const best = new Map();
  for (const e of list) {
    const k = e.clientId;
    if (!best.has(k) || (e.stars > best.get(k).stars) || (e.stars === best.get(k).stars && e.score > best.get(k).score)) best.set(k, e);
  }
  board[key] = [...best.values()].sort((a, b) => b.stars - a.stars || b.score - a.score || a.elapsed - b.elapsed).slice(0, 50);
  writeJSON(BOARD_FILE, board);
  return { rank: board[key].findIndex(e => e.clientId === clientId) + 1, entry };
}
function getLeaderboard(mission) {
  const board = readJSON(BOARD_FILE, {});
  if (mission !== undefined && mission !== null && mission !== '') return board[String(mission)] || [];
  return board;
}

module.exports = {
  DATA_DIR, getSave, putSave, deleteSave, listSaves,
  submitScore, getLeaderboard, MAX_SAVE_BYTES,
  _reset: () => { ensure(); writeJSON(SAVES_FILE, {}); writeJSON(BOARD_FILE, {}); }
};
