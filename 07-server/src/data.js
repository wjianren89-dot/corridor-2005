'use strict';
// 直接從 02-source 的真實模組提取資料，避免維護重複資料副本。
// game-rules.js 采用 UMD，可直接 require；game-dialogue.js 是 IIFE 依賴 window，
// 用 vm 沙箱注入 window mock 後取 RESIDENTS；Y2K 家具定義同理。
const fs = require('fs'), path = require('path'), vm = require('vm');

const SOURCE = path.resolve(__dirname, '../../02-source');
const read = n => fs.readFileSync(path.join(SOURCE, n), 'utf8');

function loadRules() {
  const R = require(path.join(SOURCE, 'game-rules.js'));
  return R;
}

function loadResidents() {
  const code = read('game-dialogue.js');
  const sandbox = { window: {}, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'game-dialogue.js' });
  const api = sandbox.window.JingjuDialogue;
  if (!api || !api.RESIDENTS) throw new Error('無法從 game-dialogue.js 提取住戶資料');
  return api.RESIDENTS.map(p => ({
    id: p.id, name: p.name, role: p.role, avatar: p.avatar, color: p.color,
    style: p.style, intro: p.intro,
    topics: (p.tree || []).map(t => ({ id: t.id, label: t.label }))
  }));
}

function loadY2KFurniture() {
  const code = read('game-furniture-defs.js');
  // 此模組需要 window.__studio；提供最小 mock 讓 DEFS 註冊成功
  const stubStudio = { STYLE_INFO: {}, library: [] };
  const sandbox = { window: { __studio: stubStudio }, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'game-furniture-defs.js' });
  const defs = sandbox.window.JingjuY2KDefs || [];
  return defs.map(d => ({ kind: d.kind, name: d.name, category: d.category, style: d.style, meta: d.meta, color: d.color, en: d.en }));
}

let cache = null;
function catalog() {
  if (cache) return cache;
  const R = loadRules();
  cache = {
    version: 1,
    generatedAt: new Date().toISOString(),
    missions: R.missions.map((m, i) => ({
      index: i, id: m.id, title: m.title, client: m.client, tag: m.tag,
      layout: m.layout, budget: m.budget, style: m.style, styleName: m.styleName,
      brief: m.brief, hint: m.hint,
      goals: m.goals.map(g => ({ label: g.label, role: g.role || null, room: g.room || null, min: g.min || null, env: g.env || null }))
    })),
    residents: loadResidents(),
    furniture: loadY2KFurniture()
  };
  return cache;
}

function priceTable() {
  // 讓前端也能取得價格規則：用幾個代表 kind 展示，實際定價仍由前端 rules 模組計算
  const R = loadRules();
  const kinds = ['plant', 'rug', 'sofa', 'chair', 'lamp', 'table-lamp', 'spot-light', 'screen', 'cabinet', 'shelf', 'vase', 'coffee-table', 'side-table'];
  return kinds.map(k => ({ kind: k, price: R.price(k), role: R.role(k) }));
}

module.exports = { catalog, loadRules, loadResidents, loadY2KFurniture, priceTable, SOURCE };
