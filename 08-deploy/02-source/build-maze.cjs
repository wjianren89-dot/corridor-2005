// 建立「長廊 · 2005」恐怖迷宮單檔離線頁面
// 把 vendor/three.module.js 全量內聯（匯出表轉成 window.THREE），
// 再串接 game-maze.js 與 game-maze.css → 零外部資源、零外部請求。
const fs = require('fs'), path = require('path');
const source = __dirname, delivery = path.resolve(source, '../05-delivery');

const threePath = path.join(source, 'vendor/three.module.js');
const three = fs.readFileSync(threePath, 'utf8');

// 1. 拆掉結尾的 export { ... }，改成 THREE 物件（含 a as b 的別名）
const m = three.match(/export\s*\{([\s\S]*?)\}\s*;?\s*$/);
if (!m) throw Error('找不到 three 的匯出表，無法轉成全域 THREE。');
const body = three.slice(0, m.index);
const specs = m[1].split(',').map(s => s.trim()).filter(Boolean).map(s => {
  const as = s.split(/\s+as\s+/);
  return as.length === 2 ? `${as[1]}:${as[0]}` : s;
});
const THREE_INLINE = body + '\nconst THREE={' + specs.join(',') + '};\nwindow.THREE=THREE;\n';

// 1b. FBX 等待大廳（與聯機版共用同一套 GLB / loader / 机位）+ 學生角色
const L3A = require('./build-lobby3d.cjs').lobbyAssets();
const AV = require('./build-lobby3d.cjs').avatarAssets();

// 2. 讀遊戲本體
const game = fs.readFileSync(path.join(source, 'game-maze.js'), 'utf8');
const settingsJs = fs.readFileSync(path.join(source, 'game-settings.js'), 'utf8');
let css = fs.readFileSync(path.join(source, 'game-maze.css'), 'utf8') + '\n' +
          fs.readFileSync(path.join(source, 'game-settings.css'), 'utf8');
const hud = fs.readFileSync(path.join(source, 'maze-hud.html'), 'utf8');

// 2b. 動態封面背景：內聯為 base64 data URI，維持零外部請求
const coverB64 = fs.readFileSync(path.join(source, 'cover-bg.jpg')).toString('base64');
const coverVar = `:root{--mz-cover-img:url("data:image/jpeg;base64,${coverB64}")}\n`;
css = coverVar + css;

const esc = s => s.replace(/<\/script/gi, '<\\/script');

const html = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<meta name="color-scheme" content="dark">
<title>長廊 · 2005 ─ 恐怖迷宮</title>
<style>${css}</style>
</head>
<body>
${hud}
<script type="module">
${esc(THREE_INLINE)}
window.__MZ_LOBBY_GLB__ = "${L3A.lobbyB64}";
window.__MZ_LOBBY_CFG__ = ${L3A.lobbyCfg};
window.__MZ_LOBBY_NAV__ = ${L3A.lobbyNav};
window.__MZ_AVATARS__ = ${AV.avatarsData};
${esc(L3A.loaderInline)}
${esc(AV.avatarsJs)}
${esc(L3A.lobby3d)}
${esc(settingsJs)}
${esc(game)}
</script>
</body>
</html>`;

const filename = process.env.MAZE_NAME || 'maze.html';
fs.writeFileSync(path.join(delivery, filename), html);
console.log(JSON.stringify({
  page: path.join(delivery, filename),
  bytes: Buffer.byteLength(html),
  threeExports: specs.length,
  threeBytes: Buffer.byteLength(THREE_INLINE),
  gameBytes: Buffer.byteLength(game)
}));
