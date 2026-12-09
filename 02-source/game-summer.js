/* ==========================================================================
   境居任務所 · 夏日2005 視覺層 (game-summer.js)
   參考抖音《那個未渲染完的午後》《夏日生活模擬器》《05年夏天_未命名(1).rmvb》：
   PS2 早期 3D CG 的暖調夏日、未渲染完的柔焦、RMVB 顆粒與輕微掃描線。
   以可逆的 DOM/CSS 疊層實作，不改動原編輯器四核心檔案、不改任何既有 store 或 API。
   ========================================================================== */
(function(){
 'use strict';
 const KEY='jingju-summer-v1',KEY_V='jingju-summer-variant-v1';
 const LABELS=['午后','黃昏','雨夜'];
 function read(k){try{return localStorage.getItem(k);}catch(e){return null;}}
 function write(k,v){try{localStorage.setItem(k,v);}catch(e){}}
 let on=read(KEY)!=='off';
 let variant=Math.max(0,Math.min(2,Number(read(KEY_V))||0));
 const $=id=>document.getElementById(id);

 function install(){
  if($('questSummerBtn'))return;
  const film=document.createElement('div');
  film.id='summerFilm';film.className='summer-film';film.setAttribute('aria-hidden','true');
  (document.querySelector('.viewport')||document.body).appendChild(film);
  const chip=document.createElement('div');chip.className='summer-chip';
  chip.innerHTML='<button type="button" id="questSummerBtn" title="切換夏日2005 CG 質感">☀ 夏日2005</button>'+
   '<button type="button" id="questSummerVariant" title="切換午後色調">'+LABELS[variant]+'</button>';
  document.body.appendChild(chip);
  $('questSummerBtn').onclick=toggle;
  $('questSummerVariant').onclick=cycleVariant;
  apply();
 }
 function apply(){
  document.body.setAttribute('data-summer',on?'on':'off');
  document.body.setAttribute('data-summer-variant',String(variant));
  const b=$('questSummerBtn'),v=$('questSummerVariant');
  if(b){b.textContent=on?'☀ 夏日2005':'○ 夏日2005';b.setAttribute('aria-pressed',String(on));}
  if(v){v.textContent=LABELS[variant];v.setAttribute('aria-label','夏日色調：'+LABELS[variant]);}
  const A=window.__game&&window.__game.atmosphere;
  if(A&&A.setSummer)A.setSummer(on);
 }
 function set(next){on=!!next;write(KEY,on?'on':'off');apply();return on;}
 function toggle(){return set(!on);}
 function setVariant(next){variant=((Number(next)||0)%3+3)%3;write(KEY_V,String(variant));apply();return variant;}
 function cycleVariant(){return setVariant(variant+1);}
 function state(){return {on,variant,label:LABELS[variant],attr:document.body.getAttribute('data-summer'),stored:read(KEY)};}

 window.__game=window.__game||{};
 window.__game.summer={install,state,set,toggle,setVariant,cycleVariant};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(install,70));
 else setTimeout(install,70);
})();
