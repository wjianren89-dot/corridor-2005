'use strict';
/* 單機 / 聯機共用的 FBX 等待大廳內聯資產：
 *  - GLTFLoader.source.js 去 ESM import → 讀 window.THREE
 *  - lobby3d.js        → 等待大廳模組
 *  - horror-lobby.glb   → HorrorLevel.fbx 轉出的 GLB（base64 內聯，零外部請求）
 *  - horror-lobby.json  → 机位 / 缩放配置
 */
const fs = require('fs');
const path = require('path');
const source = __dirname;

function inlineGltfLoader() {
  const raw = fs.readFileSync(path.join(source, 'vendor/GLTFLoader.source.js'), 'utf8');
  const im = raw.match(/^import\s*\{([\s\S]*?)\}\s*from\s*'three';\s*/);
  if (!im) throw Error('找不到 GLTFLoader 的 three import');
  const names = im[1].split(',').map(s => s.trim()).filter(Boolean);
  let body = raw.slice(im[0].length);
  const utilLine = "import { toTrianglesDrawMode } from '../utils/BufferGeometryUtils.js';\n";
  if (body.indexOf(utilLine) !== 0) throw Error('GLTFLoader 的 BufferGeometryUtils import 位置变化');
  body = body.slice(utilLine.length);
  const triHelper = `
function toTrianglesDrawMode(geometry, drawMode) {
  const strip = window.THREE.TriangleStripDrawMode;
  const fan = window.THREE.TriangleFanDrawMode;
  const idx = geometry.getIndex(), pos = geometry.getAttribute('position'), out = [];
  if (drawMode === strip) {
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n - 2; i++) {
      const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
      if (i % 2 === 0) out.push(a, b, c); else out.push(b, a, c);
    }
  } else if (drawMode === fan) {
    const n = idx ? idx.count : pos.count;
    const a0 = idx ? idx.getX(0) : 0;
    for (let i = 1; i < n - 1; i++) out.push(a0, idx ? idx.getX(i) : i, idx ? idx.getX(i + 1) : i + 1);
  } else return geometry;
  geometry.setIndex(out);
  return geometry;
}
`;
  const header = '(function(){\nconst {' + names.join(',') + '} = window.THREE;\n' + triHelper;
  const tag = 'export { GLTFLoader };';
  const at = body.lastIndexOf(tag);
  if (at < 0) throw Error('找不到 GLTFLoader 的 export');
  body = body.slice(0, at) + 'window.GLTFLoader = GLTFLoader;\n})();\n' + body.slice(at + tag.length);
  return header + body;
}

function lobbyAssets() {
  const glbPath = path.join(source, 'horror-lobby.glb');
  const cfgPath = path.join(source, 'horror-lobby.json');
  const navPath = path.join(source, 'lobby-nav.json');
  return {
    loaderInline: inlineGltfLoader(),
    lobby3d: fs.readFileSync(path.join(source, 'lobby3d.js'), 'utf8'),
    // 缺失时构建仍可通过，运行时静默回退 2D 封面
    lobbyB64: fs.existsSync(glbPath) ? fs.readFileSync(glbPath).toString('base64') : '',
    lobbyCfg: fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, 'utf8').trim() : 'null',
    // 可走位图（tools/lobby_nav.py 由 GLB 生成）；缺失时角色仍可在大厅走动，只是不受课桌阻挡
    lobbyNav: fs.existsSync(navPath) ? fs.readFileSync(navPath, 'utf8').trim() : 'null',
  };
}

/* 學生角色：avatars/avatars.json + 各 GLB → window.__MZ_AVATARS__（base64 內聯，零外部請求） */
function avatarAssets() {
  const dir = path.join(source, 'avatars');
  const cfgPath = path.join(dir, 'avatars.json');
  const jsPath = path.join(source, 'avatars.js');
  if (!fs.existsSync(cfgPath) || !fs.existsSync(jsPath)) {
    return { avatarsData: 'null', avatarsJs: '', avatarBytes: 0, avatarCount: 0 };
  }
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  let total = 0;
  const list = (cfg.list || []).map(m => {
    const p = path.join(dir, m.file);
    if (!fs.existsSync(p)) throw Error('找不到角色模型: ' + m.file);
    const b64 = fs.readFileSync(p).toString('base64');
    total += b64.length;
    return {
      id: m.id, name: m.name, sub: m.sub || '', height: m.height || 1.66,
      source: m.source || '', b64: b64,
    };
  });
  return {
    avatarsData: JSON.stringify({
      default: cfg.default || (list[0] && list[0].id) || '',
      license: cfg.license || '', lobby: cfg.lobby || null,
      storeKey: cfg.storeKey || 'mz_avatar_v1', list: list,
    }),
    avatarsJs: fs.readFileSync(jsPath, 'utf8'),
    avatarBytes: total, avatarCount: list.length,
  };
}

module.exports = { inlineGltfLoader, lobbyAssets, avatarAssets };
