(function(){
 'use strict';
 const s=window.__studio,R=window.JingjuGameRules;if(!s||!R)return;
 const $=id=>document.getElementById(id),key='jingju-design-quests-v1',fmt=n=>n.toLocaleString('zh-TW');
 let D=null,Y=null,styledCount=-1;
 const styleActive=()=>!!(Y&&Y.current);
 function applyStyle(){
  if(!Y)return false;
  if(Y.current)Y.restore();
  Y.apply('aero');styledCount=s.items.length;return true;
 }
 function refreshStyle(){
  if(!styleActive())return;
  if(s.items.length!==styledCount)applyStyle();
 }
 const A=window.JingjuAtmosphere?window.JingjuAtmosphere.create({studio:s}):null;
 const H=window.JingjuShaders?window.JingjuShaders.create({studio:s,atmosphere:A}):null;
 const X=window.JingjuExplore?window.JingjuExplore.create({studio:s,rules:R,canPlay:()=>active>=0&&phase==='playing',notice,beep,changed:()=>{update();persist();},residentInfo:()=>D?D.residentInfo():null,onTalk:()=>{if(D)D.open();}}):null;
 D=window.JingjuDialogue?window.JingjuDialogue.create({studio:s,rules:R,canPlay:()=>active>=0&&phase==='playing',notice,beep,changed:()=>{update();persist();},mission:()=>active>=0?R.missions[active]:null,result,explore:X}):null;
 let active=-1,phase='menu',best=[0,0,0],elapsed=0,last=performance.now(),persisted='',loaded=null,storageOK=true;
 let sound=false,audio=null;const html=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 document.documentElement.lang='zh-Hant';document.body.classList.add('game-mode');document.title='境居任務所 · 家居設計闖關';
 const hud=document.createElement('section');hud.className='game-hud';hud.innerHTML=`<div class="quest-heading"><span class="game-eyebrow">JINGJU DESIGN QUESTS</span><h1 id="questTitle">境居任務所</h1><p id="questClient">把一間房，變成別人期待的家。</p></div><div class="game-metrics"><div><span>剩餘預算</span><strong id="questBudget">—</strong></div><div><span>預估評分</span><strong id="questScore">—</strong></div><div><span>設計用時</span><strong id="questTime">00:00</strong></div></div><div class="game-actions"><button id="questBoard">委託板</button><button id="questHint">任務提示</button><button id="questTalk">住戶對話</button><button id="questExploreBtn">探索房間</button><button id="questStyleToggle">千禧風格</button><button id="questY2kToggle">Y2K氛圍：開</button><button id="questCityToggle">1984：開</button><button id="questThemeToggle">場景：原味</button><button id="questShaderToggle">渲染：原味</button><button id="questShaderParams">渲染參數</button><button id="questSubmit" class="quest-primary">提交設計 →</button></div>`;
 document.querySelector('.header').after(hud);
 const panel=document.createElement('section');panel.id='questPanel';panel.innerHTML='<div class="quest-panel-heading"><span>委託需求</span><b id="questCount">0 / 0</b></div><p id="questBrief"></p><ul id="questTasks"></ul><p id="questStyle"></p><div id="questCollision" role="status"></div><p class="quest-small">先完成所有需求、符合預算，並移開重疊的家具，即可過關。風格搭配可提升星級。</p>';
 document.querySelector('.inspector-head').after(panel);
 const ixPanel=document.createElement('section');ixPanel.id='questInteractions';ixPanel.innerHTML='<div class="quest-panel-heading"><span>物件互動</span><b id="interactionCount">0 / 0</b></div><p class="quest-small">雙擊場景中的燈具或邊櫃即可開關；也可使用下方按鈕。狀態會隨進度一起儲存。</p><div id="interactionList"></div>';panel.after(ixPanel);
 $('interactionList').addEventListener('click',e=>{const b=e.target.closest('[data-interaction]');if(b)toggleInteraction(Number(b.dataset.interaction));});
 s.renderer.domElement.addEventListener('dblclick',()=>{if(active<0||phase!=='playing'||!s.selected)return;toggleInteraction(s.items.indexOf(s.selected));});
 const workspace=document.querySelector('.workspace');workspace.dataset.questPane='catalog';
 const tabs=document.createElement('nav');tabs.id='questTabs';tabs.setAttribute('aria-label','遊戲操作面板');tabs.innerHTML='<button type="button" data-quest-pane="catalog" aria-pressed="true">家具商店</button><button type="button" data-quest-pane="inspector" aria-pressed="false">任務與設定</button>';workspace.append(tabs);
 tabs.addEventListener('click',e=>{const button=e.target.closest('[data-quest-pane]');if(!button)return;workspace.dataset.questPane=button.dataset.questPane;tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));});
 const dialog=document.createElement('dialog');dialog.id='questDialog';dialog.setAttribute('aria-label','家居設計任務');document.body.append(dialog);
 const shaderDialog=document.createElement('dialog');shaderDialog.id='questShaderDialog';shaderDialog.className='shader-params-dialog';shaderDialog.setAttribute('aria-label','風格化渲染參數');
 shaderDialog.innerHTML='<span class="game-eyebrow">RENDER STACK · 3D GAME SHADERS FOR BEGINNERS</span><h2>風格化渲染參數</h2><p class="quest-small">移植 David Lettier 開源 GLSL 的 Cel／描邊／像素／色階／銳化／流向泡沫／LUT 多通道堆疊； slider 即時調整 Color Grading LUT、像素網格與泛光閾值等 uniform。</p><div id="shaderParamList"></div><p class="quest-small">先按「渲染：原味」切到任一風格再調整；參數只影響畫面後製，不改變家具配置。</p><button id="shaderParamsClose" class="quest-primary">完成</button>';
 document.body.append(shaderDialog);
 const shaderFields=[['lut','調色盤 LUT',0,1,.01],['pixelSize','像素網格尺寸',2,16,1],['posterize','色階數量',2,16,1],['outline','描邊強度',0,1,.05],['sharpen','銳化強度',0,1,.05],['aberration','鏡頭色差',0,.03,.001],['flow','水流速度',0,3,.1],['foam','泡沫深度',.02,.5,.01],['bloomThreshold','泛光閾值',0,1,.01]];
 const paramList=$('shaderParamList');
 shaderFields.forEach(([name,label,min,max,step])=>{
  const row=document.createElement('label');row.className='shader-param-row';
  row.innerHTML=`<span>${label}</span><input type="range" data-shader-param="${name}" min="${min}" max="${max}" step="${step}"><output data-shader-out="${name}"></output>`;
  paramList.appendChild(row);
 });
 function syncShaderFields(){if(!H)return;const st=H.state();paramList.querySelectorAll('[data-shader-param]').forEach(input=>{const name=input.dataset.shaderParam;const val=name==='bloomThreshold'?(st.params?st.params.bloomThreshold:st.bloomThreshold):st.params[name];input.value=val;const out=paramList.querySelector('[data-shader-out="'+name+'"]');if(out)out.textContent=Number(val).toFixed(name==='pixelSize'||name==='posterize'?0:2);});}
 paramList.addEventListener('input',e=>{const input=e.target.closest('[data-shader-param]');if(!input||!H)return;const name=input.dataset.shaderParam;H.setParam(name,input.value);if(name==='bloomThreshold'&&A)A.setBloomThreshold(input.value);const out=paramList.querySelector('[data-shader-out="'+name+'"]');if(out)out.textContent=Number(input.value).toFixed(name==='pixelSize'||name==='posterize'?0:2);});
 $('shaderParamsClose').onclick=()=>{if(shaderDialog.open)shaderDialog.close();last=performance.now();};
 const notify=document.createElement('div');notify.id='questNotice';notify.setAttribute('role','status');document.body.append(notify);let noticeTimer;
 function notice(text){notify.textContent=text;notify.classList.add('visible');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>notify.classList.remove('visible'),3500);}
 function beep(win=false){if(!sound)return;try{audio=audio||new(window.AudioContext||window.webkitAudioContext)();audio.resume();[0,...(win?[.16,.32]:[])].forEach((delay,i)=>{const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+delay;o.connect(g);g.connect(audio.destination);o.frequency.value=[523,659,784][i];g.gain.setValueAtTime(.045,t);g.gain.exponentialRampToValueAtTime(.001,t+.18);o.start(t);o.stop(t+.19);});}catch(e){sound=false;}}
 function showDialog(content){dialog.innerHTML=content;if(!dialog.open)dialog.showModal();}
 function closeDialog(){if(dialog.open)dialog.close();last=performance.now();}
 function unlocked(i){return i===0||best[i-1]>0;}
 function objects(){return s.items.map(item=>{
  let bounds=null,local=null;
  item.updateMatrixWorld(true);
  const M=item.matrixWorld.constructor,inv=new M().copy(item.matrixWorld).invert();
  item.traverse(o=>{
   if(!o.isMesh||!o.geometry)return;
   if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
   if(!o.geometry.boundingBox)return;
   const world=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
   if(bounds)bounds.union(world);else bounds=world;
   const own=o.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld));
   if(local)local.union(own);else local=own;
  });
  const def=s.library.find(d=>d.kind===item.userData.kind);
  const footprint=local?{cx:item.position.x,cz:item.position.z,hw:(local.max.x-local.min.x)/2,hd:(local.max.z-local.min.z)/2,yaw:item.rotation.y||0}:null;
  return {kind:item.userData.kind,name:item.userData.name,room:item.userData.room,style:def?.style,bounds,footprint,yaw:item.rotation.y||0};
 });}
 function result(){return active<0?null:R.evaluate(R.missions[active],objects(),s.state);}
 const cabinetKinds=['cabinet','nanyang-cabinet','y2k-chrome-cabinet'];
 function isLight(o){return !!o&&R.role(o.userData.kind)==='light';}
 function isCabinet(o){return !!o&&cabinetKinds.includes(o.userData.kind);}
 function interactiveItems(){return s.items.filter(o=>isLight(o)||isCabinet(o));}
 function frontPanels(item){
  const out=[],k=item.userData.kind;
  item.children.forEach(c=>{if(c.userData&&c.userData.questFront)out.push(c);});
  if(k==='cabinet')item.children.forEach(c=>{if(c.isMesh&&Math.abs(c.position.z-.245)<.012&&c.position.y>.4&&c.position.y<.55)out.push(c);});
  else if(k==='nanyang-cabinet')item.children.forEach(c=>{if((c.isMesh&&(Math.abs(c.position.z-.253)<.012||Math.abs(c.position.z-.298)<.012))||(c.isGroup&&Math.abs(Math.abs(c.position.x)-.39)<.02))out.push(c);});
  return out;
 }
 function setLightVisual(item,on){
  const light=item.userData.fixtureLight;
  if(light)light.visible=!!on&&light.userData.baseIntensity>0;
  item.userData.questLightOff=!on;
  item.traverse(o=>{if(!o.isMesh||!o.material)return;const mats=Array.isArray(o.material)?o.material:[o.material];for(const m of mats){if(!m.emissive||!(m.emissiveIntensity>0))continue;if(m.userData.questEmissive===undefined)m.userData.questEmissive=m.emissiveIntensity;m.emissiveIntensity=on?m.userData.questEmissive:Math.min(m.userData.questEmissive,.03);}});
 }
 function setOpenVisual(item,open){
  for(const c of frontPanels(item)){if(c.userData.questBaseZ===undefined)c.userData.questBaseZ=c.position.z;c.position.z=c.userData.questBaseZ+(open?.14:0);}
  item.userData.questOpen=!!open;
 }
 function applyInteractionStates(){for(const item of s.items){if(isLight(item))setLightVisual(item,!item.userData.questLightOff);if(isCabinet(item))setOpenVisual(item,!!item.userData.questOpen);}}
 function toggleInteraction(index){
  if(active<0||phase!=='playing')return false;
  const item=s.items[index];if(!item)return false;
  if(isLight(item)){const off=!item.userData.questLightOff;setLightVisual(item,!off);notice(`${item.userData.name||'燈具'}已${off?'關閉':'開啟'}`);beep();}
  else if(isCabinet(item)){const open=!item.userData.questOpen;setOpenVisual(item,open);notice(`${item.userData.name||'櫃體'}已${open?'打開':'關上'}`);beep();}
  else return false;
  update();persist();return true;
 }
 function applySnap(index,x,z){
  if(active<0||phase!=='playing'||!Number.isInteger(index)||!Number.isFinite(x)||!Number.isFinite(z))return false;
  const item=s.items[index];if(!item)return false;
  item.position.x=x;item.position.z=z;s.constrain(item);s.select(item);update();persist();return true;
 }
 function sceneData(){const state=s.state;return {version:4,layoutRevision:2,layoutId:state.layoutId,activeRoom:state.activeRoom,levelView:state.levelView,cutaway:state.cutaway,items:s.items.map(o=>({kind:o.userData.kind,color:o.userData.color,room:o.userData.room,x:o.position.x,z:o.position.z,angle:o.rotation.y})),floor:state.floor,wall:state.wall,light:state.light,shadows:state.shadows,theme:state.theme,timePreset:state.timePreset,weatherPreset:state.weatherPreset,artificialPreset:state.artificialPreset,fixtureIntensity:state.fixtureIntensity,interactions:s.items.map((o,i)=>({i,light:!o.userData.questLightOff,open:!!o.userData.questOpen})).filter(v=>v.light===false||v.open===true),explore:X?X.snapshot():null,dialogue:D?D.snapshot():null};}
 function persist(force=false){if(active<0)return;try{const data={version:1,best,active,elapsed:Math.floor(elapsed),scene:sceneData()};const text=JSON.stringify(data);if(force||text!==persisted){localStorage.setItem(key,text);persisted=text;storageOK=true;}$('saveState').textContent='遊戲進度已儲存';}catch(e){storageOK=false;$('saveState').textContent='儲存不可用';if(force)notice('瀏覽器無法儲存。你仍可遊玩，但關閉後進度可能遺失。');}}
 function validProgress(d){return d&&d.version===1&&Array.isArray(d.best)&&d.best.length===3&&d.best.every(n=>Number.isInteger(n)&&n>=0&&n<=3)&&Number.isInteger(d.active)&&d.active>=0&&d.active<3&&Number.isFinite(d.elapsed)&&d.elapsed>=0&&d.elapsed<86400000&&s.validSave(d.scene)&&d.scene.layoutId===R.missions[d.active].layout&&(d.active===0||d.best[d.active-1]>0)&&d.scene.items.reduce((v,o)=>v+R.price(o),0)<=R.missions[d.active].budget;}
 try{const raw=localStorage.getItem(key);if(raw){const d=JSON.parse(raw);if(validProgress(d)){best=d.best;loaded=d;}else notice('舊進度不完整，已保留原資料並準備新的委託。');}}catch(e){notice('無法讀取遊戲進度，可以從第一關開始。');}
 function catalogue(){const remaining=active<0?Infinity:result().remaining;for(const card of document.querySelectorAll('.furniture-card')){const def=s.library.find(d=>d.kind===card.dataset.kind);if(!def)continue;let b=card.querySelector('.quest-price');if(!b){b=document.createElement('span');b.className='quest-price';card.append(b);}b.textContent=fmt(R.price(def))+' 點';card.classList.toggle('over-budget',R.price(def)>remaining);}}
 new MutationObserver(catalogue).observe($('furnitureGrid'),{childList:true});
 function update(){
  if(active<0)return;const m=R.missions[active],r=result();
  $('questTitle').textContent=m.title;$('questClient').textContent=`第 ${active+1} / 3 關 · ${m.client}`;
  $('questBudget').textContent=fmt(r.remaining)+' 點';$('questBudget').classList.toggle('low',r.remaining<0);
  $('questScore').textContent=r.score+' / 100';$('questTime').textContent=String(Math.floor(elapsed/60000)).padStart(2,'0')+':'+String(Math.floor(elapsed/1000)%60).padStart(2,'0');
  $('questBrief').textContent=m.brief;$('questCount').textContent=r.tasks.filter(t=>t.ok).length+' / '+r.tasks.length;
  const tasks=r.tasks.map(t=>`<li class="${t.ok?'done':''}"><span>${t.ok?'✓':'○'}</span><div>${html(t.label)}${t.min?`<small>${Math.min(t.count,t.min)} / ${t.min}</small>`:''}</div></li>`).join('');if($('questTasks').innerHTML!==tasks)$('questTasks').innerHTML=tasks;
  $('questStyle').textContent=`加分搭配：${m.styleName} ${Math.min(r.styleCount,m.styleGoal)} / ${m.styleGoal} 件 · 已用 ${fmt(r.spent)} / ${fmt(m.budget)} 點`;
  $('questCollision').textContent=r.pairs.length?`需要調整 ${r.pairs.length} 組重疊：${r.pairs.slice(0,2).map(p=>p.join(' ＋ ')).join('；')}`:'✓ 可編輯家具沒有明顯重疊';$('questCollision').classList.toggle('warning',r.pairs.length>0);
  $('questSubmit').classList.toggle('ready',r.pass);$('questSubmit').disabled=phase!=='playing';catalogue();
  const ix=interactiveItems(),changed=ix.filter(o=>o.userData.questLightOff||o.userData.questOpen).length;
  $('interactionCount').textContent=changed+' / '+ix.length;
  const rows=ix.map(o=>{const i=s.items.indexOf(o),on=isLight(o)?!o.userData.questLightOff:!!o.userData.questOpen;return `<button type="button" class="interaction-row" data-interaction="${i}" aria-pressed="${on}"><span>${html(o.userData.name||o.userData.kind)}</span><b>${on?'開':'關'}</b></button>`;}).join('')||'<p class="quest-small">目前沒有可互動的燈具或邊櫃。添加燈具／邊櫃後即可切換。</p>';
  if($('interactionList').innerHTML!==rows)$('interactionList').innerHTML=rows;
 }
 function board(){
  if(active>=0)persist(true);
  showDialog(`<div class="quest-dialog-top"><span class="game-eyebrow">YOUR NEXT DESIGN STORY</span>${active>=0?'<button id="questClose" aria-label="返回遊戲">×</button>':''}</div><h2>歡迎來到境居任務所</h2><p>你是一位新手家居設計師。完成住戶委託、掌握預算，讓空間得到好評。</p><div class="quest-steps"><span>01 接取委託</span><span>02 挑選與布置</span><span>03 評分與解鎖</span></div>${loaded&&active<0?'<button class="quest-primary quest-resume" id="questResume">繼續上次設計 →</button>':''}<div class="quest-cards">${R.missions.map((m,i)=>`<article class="quest-card ${unlocked(i)?'':'locked'}"><div class="quest-number">0${i+1}<span>${unlocked(i)?m.tag:'完成前一關解鎖'}</span></div><h3>${m.title}</h3><p>${m.client}</p><p class="quest-card-desc">${m.brief}</p><div class="quest-card-facts"><b>${fmt(m.budget)} 點</b><span>${best[i]?'★'.repeat(best[i])+'☆'.repeat(3-best[i]):'尚未完成'}</span></div><button data-quest-start="${i}" ${unlocked(i)?'':'disabled'}>${unlocked(i)?best[i]?'再次挑戰':'接取委託 →':'尚未解鎖'}</button></article>`).join('')}</div><p class="quest-small">委託人物為虛構角色，價格使用虛擬設計點數。遊戲獨立存檔，不會覆蓋自由編輯器的方案。</p>`);
  $('questClose')?.addEventListener('click',()=>{if(phase==='result')phase='playing';closeDialog();update();});$('questResume')?.addEventListener('click',()=>start(loaded.active,loaded));
  dialog.querySelectorAll('[data-quest-start]').forEach(b=>b.onclick=()=>{if(active>=0&&s.items.length&&phase==='playing'&&!confirm('接取新的委託會替換目前的遊戲布置。是否繼續？'))return;start(Number(b.dataset.questStart));});
 }
 function start(index,resume=null){
  if(!Number.isInteger(index)||!R.missions[index]||!unlocked(index))return false;
  if(X&&X.enabled)X.exit();
  active=index;phase='playing';elapsed=resume?resume.elapsed:0;closeDialog();const m=R.missions[index];s.switchLayout(m.layout,false,false);
  s.setTimePreset(resume?resume.scene.timePreset:'morning',false);s.setWeatherPreset(resume?resume.scene.weatherPreset:'clear',false);s.setArtificialPreset(resume?resume.scene.artificialPreset:'natural',false);s.setFixtureIntensity(resume?resume.scene.fixtureIntensity:85,false);
  if(resume){const d=resume.scene;for(const o of d.items)s.add(o.kind,o.x,o.z,o.angle,o.color,true,o.room);document.querySelector(`[data-floor="${d.floor}"]`)?.click();document.querySelector(`[data-wall="${d.wall}"]`)?.click();$('light').value=d.light;$('light').dispatchEvent(new Event('input'));$('shadows').checked=d.shadows;$('shadows').dispatchEvent(new Event('change'));$('cutaway').checked=d.cutaway;$('cutaway').dispatchEvent(new Event('change'));s.setLevel(d.levelView);s.setRoom(d.activeRoom,true);}
  else{s.setRoom('living',true);s.setView('top');}
  if(resume&&Array.isArray(resume.scene.interactions))for(const v of resume.scene.interactions){const o=s.items[v.i];if(o){if(v.light===false)o.userData.questLightOff=true;if(v.open===true)o.userData.questOpen=true;}}
  applyInteractionStates();
  Y=window.JingjuStyle?window.JingjuStyle.create({studio:s,changed:()=>{}}):null;
  applyStyle();
  if(A){A.install();A.setStyle('aero');}
  if(X){X.rebuild();X.restore(resume&&resume.scene?resume.scene.explore:null);}
  if(D)D.restore(resume&&resume.scene?resume.scene.dialogue:null);
  document.querySelector('[data-mode="move"]').click();$('search').value='';$('styleFilter').value='all';$('styleFilter').dispatchEvent(new Event('change'));document.querySelector('[data-filter="all"]').click();s.select(null);last=performance.now();loaded=null;update();persist(true);notice(resume?'已恢復上次的遊戲布置':'委託開始！先從左側挑選需要的家具。');return true;
 }
 function submit(){
  if(active<0||phase!=='playing')return;update();const r=result(),m=R.missions[active];
  if(r.pass){best[active]=Math.max(best[active],r.stars);phase='result';beep(true);}persist(true);
  const missing=r.tasks.filter(t=>!t.ok).map(t=>t.label);if(r.remaining<0)missing.push('預算超支，請移除部分家具');if(r.pairs.length)missing.push(`分開 ${r.pairs.length} 組重疊家具`);
  showDialog(`<span class="game-eyebrow">${r.pass?'COMMISSION COMPLETE':'DESIGN REVIEW'}</span><h2>${r.pass?'委託完成！':'還差一點，一起調整'}</h2><div class="quest-stars">${r.pass?'★'.repeat(r.stars)+'☆'.repeat(3-r.stars):'✦'}</div><div class="quest-result-score">${r.score}<small> / 100</small></div><p>${r.pass?`「${html(m.title)}」已交付。${active===2?'你已完成全部委託，獲得「生活設計師」稱號！':'新的住戶委託已解鎖。'}`:'住戶需求、預算及家具重疊檢查都要通過，才會計為完成。'}</p>${missing.length?'<ul class="quest-review">'+missing.map(t=>'<li>'+html(t)+'</li>').join(''):'<p>需求 60 分 · 預算 15 分 · 風格 15 分 · 空間 10 分</p>'}<div class="quest-result-actions"><button id="questImprove">${r.pass?'繼續改善星級':'返回修改'}</button>${r.pass?`<button id="questNext" class="quest-primary">${active<2?'下一份委託 →':'返回委託板'}</button>`:''}</div>`);
  $('questImprove').onclick=()=>{phase='playing';closeDialog();update();};$('questNext')?.addEventListener('click',()=>active<2?start(active+1):board());
 }
 function hint(){if(active<0)return board();showDialog(`<span class="game-eyebrow">DESIGN COACH</span><h2>你的設計提示</h2><p>${html(R.missions[active].hint)}</p><ol class="quest-help"><li>點擊左側家具卡片購買；刪除家具會全額退回設計點。</li><li>「移動」模式拖曳家具；「觀察」模式拖曳旋轉視角，滾輪縮放。</li><li>右側可選房間與樓層、輸入位置、調整角度和燈光。</li><li>雙擊場景中的燈具或邊櫃可開關；「物件互動」面板也能切換，狀態會存入進度。</li><li>按「住戶對話」（或探索時按 T）與住戶聊天：可問需求、風格與生活故事；對話記錄會存入進度。探索時要先走到客廳住戶身旁。</li><li>按「探索房間」進入第一人稱：WASD 移動、拖曳畫面轉向、靠近門自動開啟、E 開門、T 交談、F 切換第三人稱、Esc 結束；牆壁與家具會阻擋通行。</li><li>風格館的「千禧復古」收錄 11 款透明壓克力、鏡面鉻色與復古數位單品；按「千禧布置」可一次擺好客廳，再按一次移除。</li><li>檢查任務清單與重疊提示，完成後按「提交設計」。</li><li>新功能：按「↶ 撤銷／↷ 重做」回到上一步（快捷鍵 Ctrl+Z／Ctrl+Y）；「每日靈感盲盒」每天產生一張可重現的創意卡，按「一鍵套用」自動布置；「成就」可查看 5 枚設計師徽章。</li><li>「設計工具 → 2D／3D 聯動平面圖」下方有擺放助手：可依牆面或家具邊緣吸附，並檢查小於 30 cm 的淨距；購物清單可匯出分組 BOM 表與設計 JSON；戶型模板附有五種開源布局參考。</li><li>住戶對話升級為腳本 v2：選項會依對話記憶、交談次數與任務狀態出現，變數隨存檔恢復。</li><li>客廳裡的人會自己聊起來：住戶與少年有 10 段閒聊（含貓、天氣與夜晚的專屬話題），對話以頭頂氣泡即時出現，雙方會轉身互相看著對方。走近到 3 公尺內按 R 可以插一句，三種語氣（關心／打趣／接話）各有不同回應，也可以直接點畫面下方的「按 R 插一句」。</li></ol><p class="quest-small">重疊檢查現採旋轉感知的 OBB／SAT 演算法；地毯可放在家具下方。探索時角色半徑 26 cm，門洞另留 8 cm 通行餘量。</p><button id="questHintClose" class="quest-primary">開始動手布置</button>`);$('questHintClose').onclick=closeDialog;}
 document.addEventListener('click',e=>{
  const card=e.target.closest('.furniture-card'),dup=e.target.closest('#duplicate');
  if(!card&&!dup)return;
  const def=card?s.library.find(d=>d.kind===card.dataset.kind):s.selected&&s.library.find(d=>d.kind===s.selected.userData.kind);
  if(active<0||phase!=='playing'||!def){e.preventDefault();e.stopImmediatePropagation();return;}
  if(R.price(def)>result().remaining){e.preventDefault();e.stopImmediatePropagation();notice('預算不足。可以選擇較便宜的家具，或先刪除物件退回點數。');return;}
  const before=s.items.length;queueMicrotask(()=>{update();persist();if(s.items.length>before)beep();});
 },true);
 window.addEventListener('keydown',e=>{
  if(dialog.open&&e.key!=='Escape'){e.stopImmediatePropagation();return;}
  if(e.key.toLowerCase()==='t'&&active>=0&&phase==='playing'&&!(X&&X.enabled)&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)){e.preventDefault();D&&D.open();}
 },true);
 dialog.addEventListener('cancel',e=>{if(active<0)e.preventDefault();else if(phase==='result')phase='playing';});
 $('questBoard').onclick=board;$('questHint').onclick=hint;$('questSubmit').onclick=submit;
 $('questStyleToggle').onclick=()=>{if(!Y)return;if(Y.current){Y.restore();styledCount=-1;if(H)H.restore();if(A)A.restore();$('questY2kToggle').textContent='Y2K氛圍：開';$('questCityToggle').textContent='1984：開';$('questThemeToggle').textContent='場景：原味';$('questShaderToggle').textContent='渲染：原味';notice('已還原原始風格');}else{applyStyle();if(A){A.install();A.setStyle('aero');$('questY2kToggle').textContent=A.state().y2k?'Y2K氛圍：開':'Y2K氛圍：關';$('questCityToggle').textContent=A.state().city?'1984：開':'1984：關';}notice('已套用千禧晴空風格');}update();};$('questY2kToggle').onclick=()=>{if(!A||!A.active){notice('請先開啟千禧風格，再調整 Y2K 氛圍。');return;}const on=A.toggleY2K();$('questY2kToggle').textContent=on?'Y2K氛圍：開':'Y2K氛圍：關';notice(on?'已開啟 Y2K 鉻色天空與 CRT 質感':'已關閉 Y2K 鉻色天空與 CRT 質感');update();};$('questCityToggle').onclick=()=>{if(!A||!A.active){notice('請先開啟千禧風格，再調整 1984 城市氛圍。');return;}const on=A.toggleCity();$('questCityToggle').textContent=on?'1984：開':'1984：關';notice(on?'已融合 1984 城市剪影、條紋落日與霓虹網格':'已關閉 1984 城市復古氛圍');update();};$('questThemeToggle').onclick=()=>{if(!A||!A.active){notice('請先開啟千禧風格，再切換場景主題。');return;}const t=A.cycleTheme(),labels={none:'原味',west:'西部1984',gotham:'哥譚',retro:'復古未來'},notes={none:'已回到原味天空',west:'已融合 1984 美國西部：8mm 暖調、棕櫚公路與沙漠落日',gotham:'已融合哥譚 Dark Deco：Art Deco 樓群、尖塔與雨夜霓虹',retro:'已融合復古未來主義：星爆、軌道環、飛碟與鉻色星空'};$('questThemeToggle').textContent='場景：'+labels[t];notice(notes[t]);update();};$('questShaderToggle').onclick=()=>{if(!H){notice('目前版本無法使用風格化渲染堆疊。');return;}if(!A||!A.active){notice('請先開啟千禧風格，再切換風格化渲染。');return;}const mode=H.cycleMode(),labels={off:'原味',cel:'卡通',pixel:'像素',hd2d:'HD-2D',water:'水景'},notes={off:'已回到原始渲染',cel:'已套用三階 Cel 漫反射、菲涅爾邊光與深度／法線描邊',pixel:'已套用像素網格採樣、灰階色階分離、形態學膨脹與鏡頭色差',hd2d:'已套用 HD-2D 堆疊：Cel＋描邊＋色階＋銳化＋LUT＋泛光',water:'已套用 UV 流向圖水面、深度交界泡沫與輕微折射'};$('questShaderToggle').textContent='渲染：'+labels[mode];notice(notes[mode]);syncShaderFields();update();};$('questShaderParams').onclick=()=>{if(!H||!H.active){notice('請先按「渲染」切換到任一風格，再調整參數。');return;}syncShaderFields();if(!shaderDialog.open)shaderDialog.showModal();};$('sceneNav').onclick=board;$('help').onclick=hint;
 $('questTalk').onclick=()=>D?D.open():notice('目前版本無法使用住戶對話');
 $('questExploreBtn').onclick=()=>X?X.toggle():notice('目前版本無法使用探索模式');
 $('save').textContent='儲存遊戲';$('save').onclick=()=>{persist(true);if(active>=0&&storageOK)notice('遊戲進度已儲存。');};$('restore').textContent='遊戲說明';$('restore').onclick=hint;
 document.querySelector('.project-title').innerHTML='<span class="project-dot"></span>設計師生涯 <span class="tag">遊戲體驗版</span>';
 document.querySelector('.catalog h1').textContent='挑選你的任務家具';$('search').placeholder='搜尋家具或裝飾';
 const soundButton=document.createElement('button');soundButton.className='subtle quest-sound';soundButton.textContent='音效：關';soundButton.onclick=()=>{sound=!sound;soundButton.textContent=sound?'音效：開':'音效：關';beep();};document.querySelector('.header-actions').prepend(soundButton);
 window.addEventListener('beforeunload',()=>persist());
 setInterval(()=>{const now=performance.now();if(active>=0&&phase==='playing'&&!dialog.open&&!document.hidden)elapsed+=Math.min(1000,now-last);last=now;refreshStyle();applyInteractionStates();update();if(A)A.update();if(H)H.update();if(active>=0)persist();},500);
 window.__game={start,submit,board,evaluate:result,toggle:toggleInteraction,explore:X,dialogue:D,
  atmosphere:A,shaders:H,placementInfo:objects,applySnap,get style(){return Y;},
  interactions:()=>interactiveItems().map(o=>({index:s.items.indexOf(o),name:o.userData.name,kind:o.userData.kind,on:isLight(o)?!o.userData.questLightOff:!!o.userData.questOpen})),get state(){return {active,phase,best:[...best],elapsed,storageOK};},storageKey:key};
 catalogue();board();
})();
