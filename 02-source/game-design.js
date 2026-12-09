/* ==========================================================================
   境居任務所 · 設計層引擎 (game-design.js)
   職責：把既有 .game-actions 的按鈕「移動」到新的兩組容器（主操作 / 工作室工具），
   全程保留原本的 id 與 onclick 事件，不重建節點、不改任何功能。
   另提供 window.__game.design API 供測試與開発檢查。
   ========================================================================== */
(function(){
 'use strict';
 if(!window.__game||!window.JingjuGameRules)return;
 // 其它模組（game-furniture / game-tools）在 DOMContentLoaded 時才把
 // 「千禧布置 / 設計工具」插入 .game-actions。本檔最後注入，故同樣等
 // DOMContentLoaded 再重組，確保捕獲全部按鈕、不遺漏事件綁定。
 function init(){
  const hud=document.querySelector('.game-hud');
  const actions=hud&&hud.querySelector('.game-actions');
  if(!hud||!actions)return;

  // 分組：主操作（高頻）與工作室工具（氛圍/渲染/設定）
  const primary=document.createElement('div');primary.className='ds-primary';
  const tools=document.createElement('div');tools.className='ds-tools';
  const primaryIds=['questBoard','questToolsBtn','questSubmit'];
  // 用切片固定原始順序，避免遍歷即時變動的 children
  Array.prototype.slice.call(actions.children).forEach(btn=>{
    (primaryIds.indexOf(btn.id)>=0?primary:tools).appendChild(btn);
  });
  actions.replaceWith(primary,tools);

  // 反 AI 味：把全大寫拉字距的 eyebrow 換成真實署名（僅 HUD 內，不碰渲染Dialog）
  const eyebrow=hud.querySelector('.game-eyebrow');
  if(eyebrow)eyebrow.textContent='家居設計闖關 · 境居工作室';

  // 讓氛圍類按鈕反映開/關狀態（aria-pressed / is-on），不改動原有 onclick
  const stateful={
    questY2kToggle:v=>/開$/.test(v),questCityToggle:v=>/開$/.test(v),
    questStyleToggle:v=>v.indexOf('千禧風格')===0,
    questThemeToggle:v=>v!=='場景：原味',questShaderToggle:v=>v!=='渲染：原味'
  };
  function syncStates(){
    tools.querySelectorAll('button[id]').forEach(btn=>{
      const test=stateful[btn.id];if(!test)return;
      const on=test(btn.textContent.trim());
      btn.setAttribute('aria-pressed',String(on));
      btn.classList.toggle('is-on',on);
    });
  }
  const observer=new MutationObserver(syncStates);
  tools.querySelectorAll('button[id]').forEach(b=>observer.observe(b,{childList:true,characterData:true,subtree:true}));
  syncStates();

  const reduced=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state=()=>({
    installed:true,reduced,
    primary:Array.prototype.map.call(primary.children,b=>b.id),
    tools:Array.prototype.map.call(tools.children,b=>b.id),
    eyebrow:eyebrow?eyebrow.textContent:'',
    toggleCount:tools.querySelectorAll('button[id]').length
  });
  // 重放入場動畫（測試/展示用），不影響功能
  function replay(){
    [hud,document.getElementById('questPanel'),document.getElementById('questInteractions')].forEach(el=>{
      if(!el)return;const a=el.style.animation;el.style.animation='none';void el.offsetWidth;el.style.animation=a;
    });
    return true;
  }
  window.__game.design={install:()=>true,state,replay,syncStates};
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
