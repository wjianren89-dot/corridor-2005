// 建立《長廊 · 2005》大廳首頁（單檔、零外部請求）
// 內聯動態封面 base64 + 共用設定面板 JS/CSS。
const fs = require('fs'), path = require('path');
const source = __dirname, delivery = path.resolve(source, '../05-delivery');

const tpl = fs.readFileSync(path.join(source, 'lobby.template.html'), 'utf8');
const coverB64 = fs.readFileSync(path.join(source, 'cover-bg.jpg')).toString('base64');
const settingsJs = fs.readFileSync(path.join(source, 'game-settings.js'), 'utf8');
const settingsCss = fs.readFileSync(path.join(source, 'game-settings.css'), 'utf8');

const esc = s => s.replace(/<\/script/gi, '<\\/script');
const html = tpl
  .replace('__LOBBY_COVER_B64__', coverB64)
  .replace('/* __LOBBY_SETTINGS_CSS__ */', settingsCss)
  .replace('/* __LOBBY_SETTINGS_JS__ */', esc(settingsJs));

const out = path.join(delivery, 'lobby.html');
fs.writeFileSync(out, html);
console.log(JSON.stringify({
  page: out, bytes: Buffer.byteLength(html),
  externalRefs: (html.match(/(?:src|href)\s*=\s*["'](?:https?:)?\/\//gi) || []).length
}));
