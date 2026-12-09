(function(){
 'use strict';
 // 預覽控制器：自動接取第一關、建立懸浮切換器、對外提供 __stylePreview 供自動化截圖。
 const g=window.__game;if(!g)return;
 let E=null;
 function buildBar(){
  const bar=document.createElement('div');bar.className='style-bar';
  bar.innerHTML='<div class="sb-title">復古未來風格預覽<small>RETRO-FUTURE STYLE PREVIEW</small></div>'+
   '<button type="button" data-style="chrome">銀鉻金屬</button>'+
   '<button type="button" data-style="holo">全息漸層</button>'+
   '<button type="button" data-style="glass">玻璃透光</button>'+
   '<button type="button" data-style="pearl">虹彩珍珠</button>'+
   '<button type="button" data-style="aero">千禧晴空</button>'+
   '<button type="button" class="sb-reset" data-style="reset">原始風格</button>'+
   '<span class="sb-note">先在上方切換比較，選定後告訴 WorkBuddy</span>';
  document.body.prepend(bar);
  document.body.classList.add('style-preview');
  bar.querySelectorAll('[data-style]').forEach(b=>b.onclick=()=>{
   const id=b.dataset.style;
   const ok=id==='reset'?E.restore():E.apply(id);
   bar.querySelectorAll('[data-style]').forEach(x=>x.classList.toggle('active',x.dataset.style===id));
   if(ok)window.__stylePreview.notice(id);
  });
  return bar;
 }
 function notice(id){
  const n=document.createElement('div');
  n.style.cssText='position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:10000;padding:8px 18px;border-radius:999px;background:rgba(20,31,44,.92);color:#eaf2f8;font:12px inherit;border:1px solid #5d7790;pointer-events:none';
  n.textContent=id==='reset'?'已還原原始風格':'已套用：'+(E.STYLES[id]?E.STYLES[id].name:id);
  document.body.append(n);setTimeout(()=>n.remove(),1600);
 }
 function boot(){
  E=window.JingjuStyle?window.JingjuStyle.create({studio:window.__studio}):null;
  if(!E){console.error('風格引擎初始化失敗');return;}
  buildBar();
  if(g.state.active<0)g.start(0);
  // 擺一組代表性家具並用透視視角，讓三種風格的材質差異清楚可見。
  const st=window.__studio;
  if(st.items.length===0){
   [['sofa',-1.2,.9,0],['coffee',-1.2,-.2,0],['chair',.2,.8,-.5],['cabinet',2,-1.4,0],['lamp',-2.6,1.2,0],['plant',1.6,1.6,0],['bauhaus-chair',.6,-.9,.6],['med-table',2,1.4,0]].forEach(v=>st.add(v[0],v[1],v[2],v[3]||0,null,false,'living'));
  }
  st.select(null);st.setRoom('living',false);st.setView('perspective');
  window.__stylePreview={apply:id=>E.apply(id),restore:()=>E.restore(),state:()=>E.state(),list:()=>E.list(),notice};
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
