/* ==========================================================================
   境居任務所 · 簡易模式層 (game-simple.js)
   目標：降低上手成本，而不是減少功能。
   - 預設「簡易模式」：HUD 只留 4 個主要動作，進階工具收進「更多工具」抽屜
   - 首次進入顯示 3 步引導（可關閉，記住選擇）
   - 委託面板上方顯示動態「下一步」提示
   - 一鍵切換回「完整模式」，所有既有按鈕與事件完全保留
   只操作遊戲側 DOM，不改動原編輯器四核心檔案，也不覆蓋任何既有存檔。
   ========================================================================== */
(function(){
 'use strict';
 const g=window.__game;
 const $=id=>document.getElementById(id);
 const KEY_MODE='jingju-simple-mode-v1';
 const KEY_GUIDE='jingju-simple-guide-v1';
 function read(k,d){try{return localStorage.getItem(k)||d;}catch(e){return d;}}
 function write(k,v){try{localStorage.setItem(k,v);}catch(e){}}
 let mode=read(KEY_MODE,'simple')==='full'?'full':'simple';
 let toolsOpen=false;
 const q=s=>document.querySelector(s);

 function init(){
  if(!g||!g.design||!g.creative)return;
  if($('questSimpleMore'))return;
  const hud=q('.game-hud'),primary=hud&&hud.querySelector('.ds-primary'),tools=hud&&hud.querySelector('.ds-tools');
  if(!hud||!primary||!tools)return;

  // 模式切換：放在 HUD 署名旁邊，文字會隨狀態改變
  const eyebrow=hud.querySelector('.game-eyebrow');
  if(eyebrow){
   const toggle=document.createElement('button');
   toggle.type='button';toggle.id='questSimpleMode';toggle.className='simple-mode-link';
   eyebrow.after(toggle);toggle.onclick=()=>setMode(mode==='simple'?'full':'simple');
  }

  // 進階工具抽屜開關
  const more=document.createElement('button');
  more.type='button';more.id='questSimpleMore';more.className='simple-more';
  more.setAttribute('aria-controls','');
  more.setAttribute('aria-expanded','false');
  more.onclick=()=>setToolsOpen(!toolsOpen);
  primary.appendChild(more);

  // 三步引導（非模態，不擋住場景）
  const guide=document.createElement('aside');
  guide.id='simpleGuide';guide.className='simple-guide';
  guide.setAttribute('aria-label','新手引導');
  guide.innerHTML='<div class="simple-guide-head"><b>3 步，開始設計</b><button type="button" id="simpleGuideClose" aria-label="關閉引導">×</button></div>'+
   '<ol><li><b>01</b><span>點左邊家具卡，放進房間</span></li>'+
   '<li><b>02</b><span>看右邊還缺什麼，補齊家具</span></li>'+
   '<li><b>03</b><span>按「提交設計」看星級</span></li></ol>'+
   '<p>想玩更多？按 HUD 的「更多工具」，或點「每日靈感盲盒」一鍵完成。</p>'+
   '<button type="button" id="simpleGuideStart" class="simple-guide-start">知道了，開始設計 →</button>';
  document.body.appendChild(guide);
  const dismiss=()=>{guide.classList.remove('show');write(KEY_GUIDE,'1');};
  $('simpleGuideClose').onclick=dismiss;$('simpleGuideStart').onclick=dismiss;

  // 委託面板上的動態下一步
  const panel=$('questPanel');
  if(panel){
   const hint=document.createElement('p');hint.id='simpleNext';hint.className='simple-next';
   (panel.querySelector('.quest-panel-heading')||panel).after(hint);
  }

  apply();
  setInterval(updateNext,900);
  g.simple={install:()=>true,state,setMode,setToolsOpen,dismissGuide:dismiss};
 }

 function apply(){
  document.body.dataset.simple=mode;
  document.body.dataset.tools=(mode==='simple'&&toolsOpen)?'open':'closed';
  const more=$('questSimpleMore'),toggle=$('questSimpleMode'),idea=$('questIdeaBtn');
  if(more){
   more.hidden=mode!=='simple';
   more.setAttribute('aria-expanded',String(mode==='simple'&&toolsOpen));
   more.innerHTML=(toolsOpen?'收起工具':'更多工具')+' <span aria-hidden="true">'+(toolsOpen?'▴':'▾')+'</span>';
  }
  if(toggle){
   toggle.textContent=mode==='simple'?'完整模式':'簡易模式';
   toggle.setAttribute('aria-pressed',String(mode==='full'));
  }
  if(idea){
   const target=mode==='simple'?q('.game-hud .ds-primary'):q('.game-hud .ds-tools');
   if(target&&idea.parentNode!==target){
    const submit=$('questSubmit');
    if(mode==='simple'&&submit&&submit.parentNode===target)target.insertBefore(idea,submit);
    else target.appendChild(idea);
   }
  }
  const guide=$('simpleGuide');
  if(guide)guide.classList.toggle('show',mode==='simple'&&read(KEY_GUIDE,'')!=='1');
  updateNext();
 }

 function setMode(next){
  mode=next==='full'?'full':'simple';toolsOpen=false;
  write(KEY_MODE,mode);apply();return mode;
 }
 function setToolsOpen(open){
  if(mode!=='simple')return false;
  toolsOpen=!!open;apply();return toolsOpen;
 }
 function updateNext(){
  const hint=$('simpleNext');if(!hint)return;
  if(mode!=='simple'){hint.hidden=true;return;}
  hint.hidden=false;
  const items=window.__studio?window.__studio.items.length:0;
  const left=document.querySelectorAll('#questTasks li:not(.done)').length;
  let over=false;
  try{if(g.state.active>=0&&g.evaluate)g.evaluate().remaining<0&&(over=true);}catch(e){}
  let text;
  if(!items)text='① 先從左邊挑一件家具，點一下就能放進房間。';
  else if(over)text='② 預算超支了，移掉一件家具再提交。';
  else if(left>0)text='② 對照右邊需求，再補 '+left+' 項就完成委託。';
  else text='③ 需求都完成了，按「提交設計」看星級。';
  if(hint.textContent!==text)hint.textContent=text;
 }
 function visibleIds(sel){
  return Array.prototype.map.call(document.querySelectorAll(sel),b=>b.id)
   .filter(id=>{const el=$(id);return el&&(el.offsetParent!==null||el.getClientRects().length>0);});
 }
 function state(){
  const guide=$('simpleGuide');
  return {installed:true,mode,toolsOpen,
   guide:!!(guide&&guide.classList.contains('show')),
   primaryVisible:visibleIds('.game-hud .ds-primary button'),
   toolsVisible:visibleIds('.game-hud .ds-tools button'),
   next:$('simpleNext')?$('simpleNext').textContent:''};
 }

 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
