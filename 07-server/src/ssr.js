'use strict';
// 服務端渲染外殼（舊版首頁的相容模組）。
// 大廳首頁已改由 05-delivery/lobby.html 提供；此模組僅保留給
// 舊版 /api 存檔橋接與 clientId 解析相容使用，不再掛載於根路由。
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { catalog, priceTable } = require('./data');
const store = require('./store');

const GAME_HTML = path.resolve(__dirname, '../../05-delivery/index-設計闖關版.html');
let cachedShell = null;
function shell() {
  if (cachedShell) return cachedShell;
  cachedShell = fs.readFileSync(GAME_HTML, 'utf8');
  return cachedShell;
}

function clientIdFrom(req) {
  const header = req.headers['x-client-id'];
  if (header && /^[A-Za-z0-9_-]{6,64}$/.test(header)) return header;
  const m = /(?:^|;\s*)(?:corridor2005_client|jingju_client)=([A-Za-z0-9_-]{6,64})/.exec(req.headers.cookie || '');
  if (m) return m[1];
  return 'dev-' + crypto.createHash('sha256').update((req.headers['user-agent'] || '') + req.ip).digest('hex').slice(0, 16);
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderBootPanel(clientId) {
  const c = catalog();
  const board = store.getLeaderboard(0).slice(0, 3);
  const missionCards = c.missions.map(m => `
    <article class="sv-mission">
      <div class="sv-mission-top"><span class="sv-num">0${m.index + 1}</span><span class="sv-tag">${escapeHtml(m.tag)}</span></div>
      <h3>${escapeHtml(m.title)}</h3>
      <p class="sv-client">${escapeHtml(m.client)}</p>
      <p class="sv-brief">${escapeHtml(m.brief)}</p>
      <div class="sv-meta"><span>預算 ${m.budget.toLocaleString('zh-TW')} 點</span><span>${escapeHtml(m.styleName)}</span><span>${m.goals.length} 項需求</span></div>
    </article>`).join('');
  const residentChips = c.residents.map(r => `<span class="sv-resident" style="--svc:${escapeHtml(r.color)}"><b>${escapeHtml(r.avatar)}</b>${escapeHtml(r.name)} · ${escapeHtml(r.role)}</span>`).join('');
  const boardRows = board.length
    ? board.map((e, i) => `<li><span class="sv-rank">${i + 1}</span><b>${escapeHtml(e.name)}</b><span>${'★'.repeat(e.stars)}${'☆'.repeat(3 - e.stars)}</span><span>${e.score}</span></li>`).join('')
    : '<li class="sv-empty">尚無紀錄，搶先留下第一筆勘查</li>';
  return `
<dialog id="svBootDialog" class="sv-boot-dialog" aria-label="長廊 2005 服務端資訊">
<div id="svBoot" class="sv-boot" role="region" aria-label="長廊 2005 服務端資訊">
  <header class="sv-boot-head">
    <div><span class="sv-eyebrow">CORRIDOR 2005 · SSR</span><h2>長廊 · 2005</h2><p>由服務端渲染的勘查情報 · 存檔已雲端同步</p></div>
    <span class="sv-sync" id="svSyncState" title="存檔同步狀態"><i></i><span>連線中</span></span>
  </header>
  <div class="sv-boot-grid">
    <section class="sv-panel"><h3>本日委託</h3><div class="sv-missions">${missionCards}</div></section>
    <aside class="sv-side">
      <section class="sv-panel"><h3>住戶檔案</h3><div class="sv-residents">${residentChips}</div></section>
      <section class="sv-panel"><h3>勘查排行榜 · 第一關</h3><ol class="sv-board" id="svBoard">${boardRows}</ol></section>
      <section class="sv-panel sv-device"><h3>雲端存檔</h3><p>裝置識別碼 <code>${escapeHtml(clientId.slice(0, 12))}…</code></p><p class="sv-hint">存檔自動同步至伺服器，更換裝置時輸入相同識別碼即可接續設計。</p></section>
    </aside>
  </div>
  <button id="svEnter" class="sv-enter">進入長廊 →</button>
</div>
</dialog>`;
}

function bootStyles() {
  return `
<style id="svStyles">
:root{--sv-ink:#eef2e6;--sv-mut:#9fb0a2;--sv-line:rgba(190,210,185,.22);--sv-gold:#ecd59a;--sv-panel:rgba(28,46,38,.86)}
.sv-boot-dialog{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;overflow:hidden}
.sv-boot-dialog::backdrop{background:rgba(8,16,13,.7);backdrop-filter:blur(6px)}
.sv-boot{display:flex;flex-direction:column;gap:18px;height:100%;padding:clamp(20px,4vw,52px);overflow:auto;color:var(--sv-ink);font-family:system-ui,"Noto Sans TC",sans-serif;background:radial-gradient(120% 90% at 15% 0%,#2c4a3b 0%,#16251f 55%,#101b17 100%)}
.sv-boot-dialog[hidden],.sv-boot-dialog:not([open]){display:none}
.sv-boot-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;max-width:1280px;width:100%;margin:0 auto}
.sv-eyebrow{font-size:10px;letter-spacing:.12em;color:var(--sv-gold)}
.sv-boot-head h2{font-size:clamp(28px,4vw,44px);font-weight:600;letter-spacing:.02em;margin:8px 0 4px}
.sv-boot-head p{margin:0;color:var(--sv-mut);font-size:13px}
.sv-sync{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border:1px solid var(--sv-line);border-radius:999px;font-size:12px;color:var(--sv-mut)}
.sv-sync i{width:7px;height:7px;border-radius:50%;background:var(--sv-gold);box-shadow:0 0 10px var(--sv-gold)}
.sv-sync.err i{background:#e08a7a;box-shadow:none}
.sv-boot-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(280px,1fr);gap:18px;max-width:1280px;width:100%;margin:0 auto;flex:1}
.sv-panel{background:var(--sv-panel);border:1px solid var(--sv-line);border-radius:16px;padding:20px 22px;backdrop-filter:blur(8px)}
.sv-panel h3{font-size:13px;font-weight:600;letter-spacing:.06em;margin:0 0 14px;color:var(--sv-gold)}
.sv-missions{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}
.sv-mission{border:1px solid var(--sv-line);border-radius:12px;padding:16px;background:rgba(255,255,255,.02);transition:transform .2s,border-color .2s}
.sv-mission:hover{transform:translateY(-3px);border-color:var(--sv-gold)}
.sv-mission-top{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.sv-num{font-size:20px;font-weight:700;color:var(--sv-gold)}
.sv-tag{font-size:10px;padding:3px 8px;border:1px solid var(--sv-line);border-radius:999px;color:var(--sv-mut)}
.sv-mission h3{font-size:15px;color:var(--sv-ink);margin:0 0 4px;letter-spacing:0}
.sv-client{font-size:11px;color:var(--sv-mut);margin:0 0 10px}
.sv-brief{font-size:12px;line-height:1.7;color:#d3ddcf;margin:0 0 12px;min-height:60px}
.sv-meta{display:flex;flex-wrap:wrap;gap:6px}
.sv-meta span{font-size:10px;padding:4px 8px;background:rgba(236,213,154,.08);border-radius:6px;color:var(--sv-gold)}
.sv-side{display:flex;flex-direction:column;gap:18px}
.sv-residents{display:flex;flex-direction:column;gap:8px}
.sv-resident{font-size:11px;color:#d3ddcf}
.sv-resident b{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--svc);color:#fff;margin-right:8px;font-size:11px}
.sv-board{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:7px}
.sv-board li{display:flex;align-items:center;gap:10px;font-size:12px}
.sv-board .sv-rank{width:20px;height:20px;display:grid;place-items:center;border-radius:6px;background:rgba(236,213,154,.14);color:var(--sv-gold);font-weight:700}
.sv-board li span:nth-child(3){color:var(--sv-gold);margin-left:auto}
.sv-board .sv-empty{color:var(--sv-mut);font-size:11px}
.sv-device p{font-size:11px;color:var(--sv-mut);margin:0 0 8px;line-height:1.6}
.sv-device code{color:var(--sv-gold)}
.sv-device .sv-hint{font-size:10px}
.sv-enter{align-self:flex-start;justify-self:center;padding:13px 30px;border:0;border-radius:10px;background:var(--sv-gold);color:#1a2b24;font-size:14px;font-weight:700;cursor:pointer;transition:transform .2s,box-shadow .2s}
.sv-enter:hover{transform:translateY(-2px);box-shadow:0 10px 30px rgba(236,213,154,.25)}
@media(max-width:860px){.sv-boot-grid{grid-template-columns:1fr}.sv-brief{min-height:0}}
@media(prefers-reduced-motion:reduce){.sv-boot *{transition:none!important}}
</style>`;
}

function bootScript(boot) {
  const payload = JSON.stringify(boot).replace(/</g, '\\u003c');
  return `
<script id="svBridge">
(function(){
 'use strict';
 var BOOT=${payload},KEY='corridor2005.quest.v1',API='/api';
 var sync=document.getElementById('svSyncState');
 function setSync(text,err){if(!sync)return;sync.querySelector('span').textContent=text;sync.classList.toggle('err',!!err);}
 // 1) 把服務端存檔寫入 localStorage（覆蓋本地），再讓原遊戲邏輯讀取
 var cloud=BOOT.save;
 if(cloud&&cloud.data){try{localStorage.setItem(KEY,JSON.stringify(cloud.data));}catch(e){}}
 // 2) 攔截 localStorage.setItem，對遊戲存檔鍵做 API 雙寫（debounce）
 var nativeSet=Storage.prototype.setItem, timer=null, pending=null;
 Storage.prototype.setItem=function(k,v){
   var r=nativeSet.call(this,k,v);
   if(k===KEY){pending=v;setSync('同步中…');clearTimeout(timer);timer=setTimeout(function(){pushSave(pending);},400);}
   return r;
 };
 function pushSave(text){
   if(!text)return;
   var payload;
   try{payload=JSON.parse(text);}catch(e){return;}
   fetch(API+'/save',{method:'POST',headers:{'Content-Type':'application/json','X-Client-Id':BOOT.clientId},body:JSON.stringify({save:payload,clientId:BOOT.clientId})})
     .then(function(r){return r.ok?r.json():Promise.reject(new Error('save failed'));})
     .then(function(){setSync('已同步');})
     .catch(function(){setSync('離線 · 僅本機',true);});
 }
 // 3) 提交成績到排行榜：監聽 DOM 中提交按鈕，讀取 __game 狀態
 function submitScore(){
   if(!window.__game)return;
   var st=window.__game.state||{},r;
   try{r=window.__game.evaluate();}catch(e){return;}
   if(!r||!r.pass||st.active<0)return;
   var data;
   try{data=JSON.parse(localStorage.getItem(KEY)||'{}');}catch(e){return;}
   var stars=(data.best&&data.best[st.active])||r.stars||0;
   fetch(API+'/submit',{method:'POST',headers:{'Content-Type':'application/json','X-Client-Id':BOOT.clientId},body:JSON.stringify({
     clientId:BOOT.clientId,name:BOOT.name||'勘查員',mission:st.active,stars:stars,score:r.score,
     elapsed:st.elapsed||0,itemCount:(data.scene&&data.scene.items&&data.scene.items.length)||0
   })}).then(function(resp){return resp.json();}).then(function(res){refreshBoard();})
     .catch(function(){});
 }
 function refreshBoard(){
   fetch(API+'/leaderboard?mission=0').then(function(r){return r.json();}).then(function(list){
     var el=document.getElementById('svBoard');if(!el||!Array.isArray(list))return;
     el.innerHTML=list.length?list.slice(0,3).map(function(e,i){
       return '<li><span class="sv-rank">'+(i+1)+'</span><b>'+e.name+'</b><span>'+'★'.repeat(e.stars)+'☆'.repeat(3-e.stars)+'</span><span>'+e.score+'</span></li>';
     }).join(''):'<li class="sv-empty">尚無紀錄，搶先留下第一筆勘查</li>';
   }).catch(function(){});
 }
 // Playwright / 自動化與手動都能呼叫的公開 API
 window.__serverGame={clientId:BOOT.clientId,submitScore:submitScore,refreshBoard:refreshBoard,
   saveNow:function(){pushSave(localStorage.getItem(KEY));},
   load:function(){return fetch(API+'/save?clientId='+encodeURIComponent(BOOT.clientId)).then(function(r){return r.json();});}};
 document.addEventListener('click',function(e){
   var b=e.target.closest&&e.target.closest('#questSubmit');
   if(b)setTimeout(submitScore,300);
 },true);
 // 啟動面板進場：用 modal dialog 置於 top layer，避免又被遊戲的 dialog 遮住
 var bootDialog=document.getElementById('svBootDialog'),enter=document.getElementById('svEnter');
 function closeBoot(){
   if(bootDialog&&bootDialog.open)bootDialog.close();
   // 遊戲的委託板 dialog 保持原狀，進入後自然露出讓玩家接任務
 }
 if(enter)enter.addEventListener('click',closeBoot);
 // SSR 面板用 modal dialog 置頂；遊戲的委託板 dialog 仍在 top layer 下方
 function showBoot(){
   if(bootDialog&&!bootDialog.open)bootDialog.showModal();
 }
 if(BOOT.autoEnter){closeBoot();}else{setTimeout(showBoot,50);}
 setSync('已同步');
})();
</script>`;
}

function render(req) {
  const clientId = clientIdFrom(req);
  const c = catalog();
  const save = store.getSave(clientId);
  const boot = {
    clientId,
    name: '勘查員',
    autoEnter: false,
    save,
    missions: c.missions,
    residents: c.residents,
    furniture: c.furniture,
    prices: priceTable(),
    leaderboard: store.getLeaderboard(0).slice(0, 10)
  };
  const analytics = '<script async src="https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-analytics@latest/lib/analytics.global.js"></script>';
  const html = shell()
    .replace('</head>', analytics + bootStyles() + '</head>')
    .replace('</body>', renderBootPanel(clientId) + bootScript(boot) + '</body>');
  return html;
}

module.exports = { render, clientIdFrom, escapeHtml, GAME_HTML };
