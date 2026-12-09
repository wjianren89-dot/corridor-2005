/* ==========================================================================
   境居任務所 · 創意層 (game-creative.js)
   目標：創意更好玩、操作更簡單。只讀取/呼叫既有 window.__studio / window.__game，
   不修改原編輯器四核心檔案，也不覆蓋既有存檔。

   開源借鑑（均為 MIT / 公有領域，僅移植演算法概念，沒有引入執行期依賴）：
   1. ArthurClemens/JavaScript-Undo-Manager (MIT, © 2010-2015 Arthur Clemens)
      https://github.com/ArthurClemens/JavaScript-Undo-Manager
      → 有界 undo/redo 堆疊與「命令／快照」概念；這裡改用輕量場景快照。
   2. cprosche/mulberry32 (public domain, Tommy Ettinger)
      https://github.com/cprosche/mulberry32
   3. johnmorrisdotca/tane (MIT, © John Morris；mulberry32 by Tommy Ettinger)
      https://github.com/johnmorrisdotca/tane
      → dailySeed / hashSeed / seeded pick 的可重現概念，用於「每日靈感盲盒」。
   ========================================================================== */
(function(){
 'use strict';
 const s=window.__studio,g=window.__game,R=window.JingjuGameRules;
 if(!s||!g||!R)return;
 const $=id=>document.getElementById(id);
 const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const MAX_STACK=25;
 const BADGE_KEY='jingju-creative-badges-v1';

 // ---------- 可重現隨機：mulberry32 + tane 的 seed 概念 ----------
 function mulberry32(a){a=a>>>0;return function(){a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
 function hashSeed(text){let h=2166136261>>>0;const str=String(text);for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;}
 function dailySeed(){const d=new Date(),p=n=>String(n).padStart(2,'0');return Number(''+d.getUTCFullYear()+p(d.getUTCMonth()+1)+p(d.getUTCDate()));}
 function shuffled(list,rnd){const a=list.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
 function pick(list,rnd){return list[Math.floor(rnd()*list.length)];}

 // ---------- 靈感卡：每張卡都是「一套可直接套用的創意操作」 ----------
 const CARDS=[
  {id:'sunset',name:'夕陽玻璃屋',mood:'暖橙 × 透明壓克力',story:'午後四點的光穿過玻璃，影子落在地毯上。今天讓房間像一杯氣泡飲料。',
   items:['y2k-cloud-sofa','y2k-bubble-chair','y2k-cloud-table','y2k-lava-lamp'],time:'afternoon',weather:'clear',artificial:'warm'},
  {id:'rain',name:'雨夜霓虹書房',mood:'深藍 × 鉻色反光',story:'雨打在窗上，螢幕與霓虹互相照亮。適合窩著畫圖、聽片的夜。',
   items:['y2k-bubble-chair','y2k-imac','y2k-neon-lamp','y2k-chrome-cabinet'],time:'night',weather:'rain',artificial:'mixed'},
  {id:'coast',name:'海岸週末',mood:'海鹽白 × 薄荷綠',story:'朋友臨時說要來，把客廳變成迎風的露台就對了。',
   items:['sofa','chair','coffee','plant'],time:'afternoon',weather:'clear',artificial:'natural'},
  {id:'retro',name:'千禧日光房',mood:'銀鉻 × 全息漸層',story:'2000 年的未來想像：圓角、透明、會發光的小東西。',
   items:['y2k-cloud-sofa','y2k-cloud-table','y2k-disco','y2k-beaded-screen'],time:'morning',weather:'clear',artificial:'warm'},
  {id:'gotham',name:'哥譚夜色',mood:'炭黑 × 暗金',story:'城市安靜下來之後，房間只剩幾盞燈與一本攤開的書。',
   items:['chair','side','lamp','cabinet'],time:'night',weather:'rain',artificial:'warm'},
  {id:'west',name:'西部 1984',mood:'沙棕 × 8mm 暖調',story:'公路、棕櫚與老收音機。把旅行帶回來的東西放在最順手的位置。',
   items:['sofa','coffee','plant','table-lamp'],time:'afternoon',weather:'clear',artificial:'mixed'}
 ];

 // ---------- 場景快照：undo / redo ----------
 function snapshot(){
  try{
   const st=s.state;
   return {version:4,layoutId:st.layoutId,activeRoom:st.activeRoom,levelView:st.levelView,cutaway:st.cutaway,
    floor:st.floor,wall:st.wall,light:st.light,shadows:st.shadows,theme:st.theme,
    timePreset:st.timePreset,weatherPreset:st.weatherPreset,artificialPreset:st.artificialPreset,fixtureIntensity:st.fixtureIntensity,
    items:s.items.map(o=>({kind:o.userData.kind,color:o.userData.color,room:o.userData.room,x:o.position.x,z:o.position.z,angle:o.rotation.y}))};
  }catch(e){return null;}
 }
 function sig(d){return d?JSON.stringify(d):'';}
 function applySnapshot(d){
  if(!d)return false;
  try{
   if(d.theme&&s.state.theme!==d.theme)s.applyTheme(d.theme,false);
   if(!s.switchLayout(d.layoutId,false,false))return false;
   for(const o of d.items)s.add(o.kind,o.x,o.z,o.angle,o.color,true,o.room);
   document.querySelector('[data-floor="'+d.floor+'"]')?.click();
   document.querySelector('[data-wall="'+d.wall+'"]')?.click();
   const light=$('light');if(light){light.value=d.light;light.dispatchEvent(new Event('input'));}
   const shadows=$('shadows');if(shadows){shadows.checked=!!d.shadows;shadows.dispatchEvent(new Event('change'));}
   const cut=$('cutaway');if(cut){cut.checked=!!d.cutaway;cut.dispatchEvent(new Event('change'));}
   if(s.setTimePreset)s.setTimePreset(d.timePreset,false);
   if(s.setWeatherPreset)s.setWeatherPreset(d.weatherPreset,false);
   if(s.setArtificialPreset)s.setArtificialPreset(d.artificialPreset,false);
   if(s.setFixtureIntensity)s.setFixtureIntensity(d.fixtureIntensity,false);
   s.setLevel(d.levelView);s.setRoom(d.activeRoom,true);s.select(null);
   $('saveState')&&($('saveState').textContent='已回到上一步');
   return true;
  }catch(e){console.warn('creative undo failed',e);return false;}
 }
 let current=null,undoStack=[],redoStack=[],muted=0,stats={undos:0,redos:0,ideas:0,applied:0};
 function capture(){
  const d=snapshot();if(!d||muted)return false;
  const k=sig(d),old=sig(current);
  if(current&&k===old)return false;
  if(current)undoStack.push(current);
  if(undoStack.length>MAX_STACK)undoStack.shift();
  redoStack.length=0;current=d;syncButtons();return true;
 }
 function undo(){
  if(!undoStack.length)return false;
  muted++;const next=undoStack.pop();redoStack.push(current);
  const ok=applySnapshot(next);if(ok){current=next;stats.undos++;}
  muted--;syncButtons();checkBadges();return ok;
 }
 function redo(){
  if(!redoStack.length)return false;
  muted++;const next=redoStack.pop();undoStack.push(current);
  const ok=applySnapshot(next);if(ok){current=next;stats.redos++;}
  muted--;syncButtons();checkBadges();return ok;
 }

 // ---------- 成就徽章 ----------
 function loadBadges(){try{return Object.assign({},JSON.parse(localStorage.getItem(BADGE_KEY)||'{}'));}catch(e){return {};}}
 function saveBadges(v){try{localStorage.setItem(BADGE_KEY,JSON.stringify(v));}catch(e){}}
 const BADGES=[
  {id:'idea',name:'第一張靈感卡',desc:'打開一次每日靈感盲盒',test:()=>stats.ideas>=1},
  {id:'apply',name:'一鍵設計師',desc:'套用一次靈感布置',test:()=>stats.applied>=1},
  {id:'time',name:'時光倒流',desc:'累計撤銷 5 次',test:()=>stats.undos>=5},
  {id:'collector',name:'家具收藏家',desc:'同時擺放 10 件家具',test:()=>s.items.length>=10},
  {id:'pro',name:'生活設計師',desc:'完成任意一份委託',test:()=>g.state.best.some(v=>v>=1)}
 ];
 function checkBadges(){
  const v=loadBadges();let added=0;
  for(const b of BADGES)if(!v[b.id]&&b.test()){v[b.id]=Date.now();added++;toast('解鎖成就：'+b.name);}
  if(added)saveBadges(v);syncButtons();return added;
 }
 function toast(text){const t=$('toast');if(!t)return;t.textContent=text;t.classList.add('show');clearTimeout(toast._timer);toast._timer=setTimeout(()=>t.classList.remove('show'),2800);}

 // ---------- 盲盒互動 ----------
 let seedOffset=0,card=null;
 function makeCard(){
  const rnd=mulberry32((dailySeed()+seedOffset)>>>0);
  card=Object.assign({},pick(CARDS,rnd));
  card.items=shuffled(card.items,rnd);
  card.seed=(dailySeed()+seedOffset)>>>0;
  return card;
 }
 function renderCard(){
  const host=$('creativeCard');if(!host||!card)return;
  const prices=card.items.map(k=>R.price(k)),total=prices.reduce((a,b)=>a+b,0);
  const left=g.state.active>=0?g.evaluate().remaining:null;
  host.innerHTML='<div class="creative-card-top"><span class="game-eyebrow">TODAY\'S INSPIRATION · '+card.seed+'</span><button type="button" id="creativeClose" aria-label="關閉">×</button></div>'+
   '<h2>'+esc(card.name)+'</h2><p class="creative-mood">'+esc(card.mood)+'</p><p>'+esc(card.story)+'</p>'+
   '<div class="creative-items">'+card.items.map((k,i)=>'<span class="creative-chip">'+esc(k)+' <b>'+prices[i]+'</b></span>').join('')+'</div>'+
   '<p class="creative-meta">合計 '+total+' 點'+(left==null?'':' · 目前剩餘 '+left+' 點，超過預算的品項會自動略過')+'</p>'+
   '<div class="creative-actions"><button type="button" id="creativeApply" class="quest-primary">一鍵套用靈感 →</button><button type="button" id="creativeNext">換一張</button></div>';
  $('creativeClose').onclick=()=>$('creativeDialog').close();
  $('creativeNext').onclick=()=>{seedOffset++;makeCard();renderCard();};
  $('creativeApply').onclick=applyIdea;
 }
 function openIdea(){
  const dlg=$('creativeDialog');if(!dlg)return false;
  stats.ideas++;makeCard();renderCard();dlg.showModal();checkBadges();return true;
 }
 function applyIdea(){
  if(!card)return false;
  const st=s.state,room=s.layout.rooms.find(r=>r.id===st.activeRoom&&r.kind!=='stairs')||s.layout.rooms.find(r=>r.id==='living')||s.layout.rooms[0];
  if(!room)return false;
  const left=g.state.active>=0?g.evaluate().remaining:Infinity;
  const sx=Math.min(1,room.w/6),sz=Math.min(1,room.d/4.8);
  const spots=[[0,-1.4],[-1.5,.2],[1.5,.2],[0,1.3]];
  let budget=left,added=0;
  card.items.forEach((kind,i)=>{
   const cost=R.price(kind);if(cost>budget)return;
   const [dx,dz]=spots[i%spots.length];
   if(s.add(kind,room.cx+dx*sx,room.cz+dz*sz,0,undefined,true,room.id)){budget-=cost;added++;}
  });
  if(s.setTimePreset)s.setTimePreset(card.time,false);
  if(s.setWeatherPreset)s.setWeatherPreset(card.weather,false);
  if(s.setArtificialPreset)s.setArtificialPreset(card.artificial,false);
  s.select(null);stats.applied++;capture();checkBadges();
  toast(added?('靈感已套用 · 新增 '+added+' 件家具'):'預算不足或空間太小，尚未新增家具');
  $('creativeDialog')?.close();return added>0;
 }
 function openBadges(){
  const dlg=$('badgeDialog');if(!dlg)return false;
  const v=loadBadges();
  $('badgeList').innerHTML=BADGES.map(b=>'<li class="'+(v[b.id]?'is-unlocked':'')+'"><b>'+(v[b.id]?'★':'☆')+' '+esc(b.name)+'</b><span>'+esc(b.desc)+'</span></li>').join('');
  dlg.showModal();return true;
 }
 function syncButtons(){
  ['questUndoBtn','questRedoBtn'].forEach(id=>{const b=$(id);if(!b)return;const on=id==='questUndoBtn'?undoStack.length:redoStack.length;b.disabled=!on;b.setAttribute('aria-disabled',String(!on));});
  const b=$('questBadgeBtn');if(b){const n=Object.keys(loadBadges()).length;b.textContent='成就 '+n+'/'+BADGES.length;}
 }

 // ---------- 安裝 ----------
 function init(){
  if($('creativeDialog'))return;
  const creative=document.createElement('dialog');creative.id='creativeDialog';creative.className='quest-dialog creative-dialog';creative.innerHTML='<div id="creativeCard"></div>';document.body.append(creative);
  const badge=document.createElement('dialog');badge.id='badgeDialog';badge.className='quest-dialog creative-dialog';badge.innerHTML='<div class="creative-card-top"><span class="game-eyebrow">DESIGNER BADGES</span><button type="button" id="badgeClose" aria-label="關閉">×</button></div><h2>設計師成就</h2><ul id="badgeList" class="badge-list"></ul>';
  document.body.append(badge);$('badgeClose').onclick=()=>badge.close();
  [creative,badge].forEach(d=>d.addEventListener('click',e=>{if(e.target===d)d.close();}));

  const primary=document.querySelector('.game-hud .ds-primary')||document.querySelector('.game-actions');
  if(primary){
   [['questUndoBtn','↶ 撤銷',undo],['questRedoBtn','↷ 重做',redo]].forEach(([id,label,fn])=>{
    if($(id))return;const b=document.createElement('button');b.id=id;b.type='button';b.textContent=label;b.title='Ctrl+Z / Ctrl+Y';b.onclick=fn;primary.append(b);
   });
  }
  const tools=document.querySelector('.game-hud .ds-tools')||primary;
  if(tools){
   [['questIdeaBtn','每日靈感盲盒',openIdea],['questBadgeBtn','成就',openBadges]].forEach(([id,label,fn])=>{
    if($(id))return;const b=document.createElement('button');b.id=id;b.type='button';b.textContent=label;b.onclick=fn;tools.append(b);
   });
  }
  window.addEventListener('keydown',e=>{
   if(!(e.ctrlKey||e.metaKey))return;
   const k=e.key.toLowerCase();
   if(k==='z'&&!e.shiftKey){e.preventDefault();undo();}
   else if(k==='y'||(k==='z'&&e.shiftKey)){e.preventDefault();redo();}
  });
  current=snapshot();syncButtons();checkBadges();
  setInterval(()=>{capture();checkBadges();},650);
  window.__game.creative={
   state:()=>({installed:true,undo:undoStack.length,redo:redoStack.length,stackMax:MAX_STACK,card:card?{id:card.id,name:card.name,items:card.items.slice(),seed:card.seed}:null,stats:Object.assign({},stats),badges:loadBadges()}),
   capture,undo,redo,openIdea,applyIdea,openBadges,makeCard,
   sources:['ArthurClemens/JavaScript-Undo-Manager (MIT)','cprosche/mulberry32 (public domain)','johnmorrisdotca/tane (MIT)']
  };
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
