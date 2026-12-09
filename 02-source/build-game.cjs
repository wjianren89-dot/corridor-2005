const fs=require('fs'),path=require('path');
const source=__dirname,delivery=path.resolve(source,'../05-delivery');
const base=fs.readFileSync(path.join(delivery,'index.html'),'utf8');
if(!base.includes('window.__studio')&&!base.includes('__studio='))throw Error('請先用 npm run build 建立原始離線頁面。');
const script=['game-geometry.js','game-rules.js','game-character.js','game-explore.js','game-dialogue.js','game-style.js','game-furniture-defs.js','game-atmosphere.js','game-shaders.js','game-post.js','game-gltf.js','game.js','game-chatter.js','game-furniture.js','game-tools.js','game-design.js','game-creative.js','game-simple.js','game-summer.js','game-place05.js'].map(n=>fs.readFileSync(path.join(source,n),'utf8')).join('\n').replace(/<\/script/gi,'<\\/script');
const style=['game.css','game-design.css','game-creative.css','game-simple.css','game-character.css','game-summer.css','game-chatter.css','game-place05.css'].map(n=>fs.readFileSync(path.join(source,n),'utf8')).join('\n');
// 渲染分發：膠片後製 > 風格化堆疊 > 氣氛後製 > 原始渲染。
// 後製模組都自己管 RenderTarget 與相機，這裡只負責挑一個。
const renderHook='(window.__game&&window.__game.post&&window.__game.post.active?window.__game.post.render():(window.__game&&window.__game.shaders&&window.__game.shaders.active?window.__game.shaders.render():(window.__game&&window.__game.atmosphere&&window.__game.atmosphere.active?window.__game.atmosphere.render():Qt.render(re,Ge))))';
const rtMatch=base.match(/([A-Za-z_$][\w$]*)=class extends ([A-Za-z_$][\w$]*)\{constructor\(t=1,e=1,n=\{\}\)\{super\(t,e,n\),this\.isWebGLRenderTarget=!0\}\}/);
if(!rtMatch)throw Error('找不到 WebGLRenderTarget 類別，無法接入環境後製。');
const baseHooked=base.replace('Qt.render(re,Ge),t++',renderHook+',t++')
                     .replace('window.__studio={','window.__jingjuRT='+rtMatch[1]+';window.__studio={');
if(baseHooked===base)throw Error('找不到原始渲染循環，無法接入環境後製。');
const html=baseHooked.replace('<html lang="zh-CN">','<html lang="zh-Hant">').replace('</head>',`<style>${style}</style></head>`).replace('</body>',`<script>${script}</script></body>`);
const filename='index-設計闖關版.html';fs.writeFileSync(path.join(delivery,filename),html);
if(process.env.JINGJU_OUTPUT){fs.mkdirSync(process.env.JINGJU_OUTPUT,{recursive:true});fs.writeFileSync(path.join(process.env.JINGJU_OUTPUT,filename),html);}
console.log(JSON.stringify({game:path.join(delivery,filename),bytes:Buffer.byteLength(html),baseUnchanged:fs.readFileSync(path.join(delivery,'index.html'),'utf8')===base}));
