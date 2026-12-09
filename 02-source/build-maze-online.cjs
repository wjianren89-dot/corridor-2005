'use strict';
/* ============================================================================
 * build-maze-online.cjs — 建立《長廊 · 2005》10 人聯機單檔客戶端
 *
 * 與單機版 build-maze.cjs 並存、互不干擾：
 *   maze.html         離線單機（原有，位元組不變）
 *   maze-online.html  聯機客戶端（本腳本產出）
 *
 * 內聯順序（有依賴）：
 *   1. vendor/three.module.js  → const THREE={...}; window.THREE=THREE
 *   2. maze-shared.js          → UMD，瀏覽器端掛 window.MZ
 *   3. game-maze-online.js     → 讀 window.THREE / window.MZ
 * ==========================================================================*/
const fs = require('fs');
const path = require('path');
const source = __dirname;
const delivery = path.resolve(source, '../05-delivery');

const three = fs.readFileSync(path.join(source, 'vendor/three.module.js'), 'utf8');
const m = three.match(/export\s*\{([\s\S]*?)\}\s*;?\s*$/);
if (!m) throw Error('找不到 three 的匯出表');
const body = three.slice(0, m.index);
const specs = m[1].split(',').map(s => s.trim()).filter(Boolean).map(s => {
  const as = s.split(/\s+as\s+/);
  return as.length === 2 ? `${as[1]}:${as[0]}` : s;
});
const THREE_INLINE = body + '\nconst THREE={' + specs.join(',') + '};\nwindow.THREE=THREE;\n';

const shared = fs.readFileSync(path.join(source, 'maze-shared.js'), 'utf8');
const game = fs.readFileSync(path.join(source, 'game-maze-online.js'), 'utf8');
const css = fs.readFileSync(path.join(source, 'game-maze-online.css'), 'utf8');
const hud = fs.readFileSync(path.join(source, 'maze-online-hud.html'), 'utf8');

const esc = s => s.replace(/<\/script/gi, '<\\/script');

const html = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<meta name="color-scheme" content="dark">
<link rel="icon" href="data:,">
<title>長廊 · 2005 ─ 十人聯機恐怖闖關</title>
<style>${css}</style>
</head>
<body>
${hud}
<script type="module">
${esc(THREE_INLINE)}
${esc(shared)}
${esc(game)}
</script>
</body>
</html>`;

const filename = process.env.MAZE_NAME || 'maze-online.html';
const out = path.join(delivery, filename);
fs.writeFileSync(out, html);

// 產物自檢：不能有任何外部請求
const ext = html.match(/(src|href)\s*=\s*["'](https?:|\/\/)/gi) || [];
console.log(JSON.stringify({
  page: out,
  bytes: Buffer.byteLength(html),
  threeExports: specs.length,
  threeBytes: Buffer.byteLength(THREE_INLINE),
  sharedBytes: Buffer.byteLength(shared),
  gameBytes: Buffer.byteLength(game),
  externalRefs: ext.length,
}, null, 2));
if (ext.length) { console.error('外部引用未清零'); process.exit(1); }
