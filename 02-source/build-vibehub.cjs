// 建立 VibeHub 靜態部署目錄 vibehub-dist/：
//   vibehub-dist/index.html = 最新的 05-delivery/maze.html（單機版，單檔零外部請求）
//   vibehub-dist/media/     = 封面與截圖（版本庫內既有檔案，不動）
// 用法：node 02-source/build-vibehub.cjs
const fs = require('fs'), path = require('path'), cp = require('child_process');
const source = __dirname, root = path.resolve(source, '..');
const dist = path.join(root, 'vibehub-dist');
const html = path.join(root, '05-delivery', 'maze.html');

cp.execFileSync(process.execPath, [path.join(source, 'build-maze.cjs')], { cwd: root, stdio: 'inherit' });
if (!fs.existsSync(html)) throw new Error('找不到 05-delivery/maze.html');
fs.mkdirSync(dist, { recursive: true });
const out = path.join(dist, 'index.html');
fs.copyFileSync(html, out);
const bytes = fs.statSync(out).size;
if (bytes < 1000000) throw new Error('vibehub-dist/index.html 大小異常：' + bytes);
if (!fs.existsSync(path.join(dist, 'media', 'cover.png'))) throw new Error('缺少 vibehub-dist/media/cover.png');
console.log('[vibehub] vibehub-dist/index.html <- 05-delivery/maze.html (' + bytes + ' bytes)');
