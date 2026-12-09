/* ==========================================================================
   境居任務所 · 角色即時對話層 (game-chatter.js)
   目的：讓客廳裡的人自己聊起來，而不是只有玩家按 T 才有話。
   - 話題庫驅動：每段對話 3–6 句，短句、留白、有潛台詞（像真人閒聊，不像任務台詞）
   - 頭上氣泡：3D 座標投影到螢幕，先「…」再出字，說完淡出
   - 身體反應：說話者與聽者互相轉身（逐幀 lerp），說話時頭部小幅點頭、手勢微動
   - 玩家介入：走近到 3.2m 內出現「按 R 插話」，三種語氣（關心／打趣／接話）各得一句回應
   - 不干擾既有系統：只讀 explore 的 actors()，不改走位、碰撞、存檔結構
   參考：Yarn Spinner (MIT) 的對話節點概念、ink (MIT) 的條件行，
   仍然離線單檔、零外部依賴。
   ========================================================================== */
(function(){
 'use strict';
 const g=window.__game,S=window.__studio;
 if(!g||!S||!g.explore)return;
 const X=g.explore,D=g.dialogue;
 const STORE='jingju-chatter-v1';
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const rand=(a,b)=>a+Math.random()*(b-a);
 const pick=a=>a[Math.floor(Math.random()*a.length)];

 /* ---------- 話題庫 -------------------------------------------------------
    寫法說明：who 只能是 actors() 回傳的 id（resident / boy / cat / player）。
    replies 是玩家插話後的回應，三種語氣各一句；沒寫的語氣會用通用句。
    when 可依環境（天氣、時間、樓層）過濾，讓對話跟畫面一致。 */
 const TOPICS=[
  {id:'ac',tag:'near',who:['resident','boy'],weight:3,lines:[
    {who:'resident',text:'這台冷氣…是不是有點太努力了。'},
    {who:'boy',text:'房東說很省電。'},
    {who:'resident',text:'他省的是他的電費吧。'},
    {who:'boy',text:'難怪你穿著外套。'},
    {who:'resident',text:'那你倒是別坐風口啊。'}
   ],replies:{
    care:{who:'resident',text:'沒事啦。有人問一句，好像就沒那麼冷了。'},
    joke:{who:'boy',text:'你看，我就說這台冷氣有問題。'},
    join:{who:'resident',text:'你也要坐？我去搬張椅子。'}
   }},
  {id:'plant',tag:'idle',who:['resident','boy'],lines:[
    {who:'resident',text:'這盆我上禮拜買的，給它取了名字。'},
    {who:'boy',text:'植物也要取名？'},
    {who:'resident',text:'叫「禮拜一」。'},
    {who:'boy',text:'為什麼。'},
    {who:'resident',text:'因為它看起來也很有壓力。'}
   ],replies:{
    care:{who:'resident',text:'放心，我每天跟它說話。它應該活得下去。'},
    joke:{who:'boy',text:'那它禮拜五會不會好一點。'},
    join:{who:'resident',text:'你要不要也認養一盆？還有二三四五六。'}
   }},
  {id:'cat',tag:'idle',who:['boy','resident','cat'],lines:[
    {who:'boy',text:'牠又睡在剛拖好的地上了。'},
    {who:'resident',text:'牠在驗收。'},
    {who:'cat',text:'喵。'},
    {who:'boy',text:'牠說這塊地歸牠。'},
    {who:'resident',text:'本來就歸牠。'}
   ],replies:{
    care:{who:'resident',text:'你輕一點，牠睡著了會生氣。'},
    joke:{who:'boy',text:'我建議這間房登記在牠名下。'},
    join:{who:'resident',text:'你要不要摸摸看？牠只咬熟人。'}
   }},
  {id:'tape',tag:'idle',who:['resident','boy'],lines:[
    {who:'resident',text:'設計師手上那個捲尺，好像沒放下過。'},
    {who:'boy',text:'我剛看他量了同一個角落三次。'},
    {who:'resident',text:'強迫症吧。'},
    {who:'boy',text:'我覺得是安心感。'},
    {who:'boy',text:'量過一次，心裡就有一張圖。'}
   ],replies:{
    care:{who:'resident',text:'那你等一下跟他說，量夠了，先坐下來。'},
    joke:{who:'boy',text:'我幫你借一下，量量這面牆有多寬。'},
    join:{who:'resident',text:'你也想量？抽屜裡還有一把。'}
   }},
  {id:'summer',tag:'idle',who:['boy','resident'],lines:[
    {who:'boy',text:'這種天氣，只想喝一瓶冰的，然後什麼都不做。'},
    {who:'resident',text:'你去年也是這樣講。'},
    {who:'boy',text:'去年比較熱。'},
    {who:'resident',text:'去年你也這樣講。'}
   ],replies:{
    care:{who:'resident',text:'冰箱有，自己拿。杯子在第二層。'},
    joke:{who:'boy',text:'那我今年換一句：想去海邊。'},
    join:{who:'resident',text:'你也要一瓶嗎？我順便。'}
   }},
  {id:'homework',tag:'idle',who:['resident','boy'],lines:[
    {who:'resident',text:'你作業寫完了？'},
    {who:'boy',text:'寫完了。'},
    {who:'resident',text:'字怎麼有點抖。'},
    {who:'boy',text:'那叫趕出來的筆跡。'},
    {who:'resident',text:'那叫還沒寫完。'}
   ],replies:{
    care:{who:'boy',text:'好啦，我晚上補。你別跟我媽講。'},
    joke:{who:'resident',text:'我幫你拍照存證。'},
    join:{who:'resident',text:'你要不要也坐下來寫？這裡安靜。'}
   }},
  {id:'dinner',tag:'idle',who:['resident','boy'],lines:[
    {who:'resident',text:'晚上要不要一起吃飯？我煮太多了。'},
    {who:'boy',text:'你這句每次都一樣。'},
    {who:'resident',text:'那意思一樣啊。'},
    {who:'boy',text:'…好啦。'}
   ],replies:{
    care:{who:'resident',text:'那我多下一點麵。你喜歡吃軟的還是硬的？'},
    joke:{who:'boy',text:'你這樣講，我很難拒絕。'},
    join:{who:'resident',text:'你也一起？三個人剛好把鍋吃完。'}
   }},
  {id:'wall',tag:'idle',who:['resident','boy'],lines:[
    {who:'resident',text:'這面牆的顏色，我一開始怕太暖。'},
    {who:'boy',text:'現在呢。'},
    {who:'resident',text:'現在覺得，回家看到暖的牆，人就鬆了。'},
    {who:'boy',text:'那你就別再改了。'},
    {who:'resident',text:'嗯，不改了。'}
   ],replies:{
    care:{who:'resident',text:'你也這樣覺得嗎？那我真的放心了。'},
    joke:{who:'boy',text:'反正改了也是我們搬。'},
    join:{who:'resident',text:'你覺得呢？我想聽不是設計師的說法。'}
   }},
  {id:'rain',tag:'idle',who:['resident','boy'],when:()=>{const w=S.state&&S.state.weatherPreset;return w==='rain'||w==='storm';},lines:[
    {who:'resident',text:'下雨了。'},
    {who:'boy',text:'嗯。'},
    {who:'resident',text:'這種時候，房子有沒有做好就聽得出來。'},
    {who:'boy',text:'怎麼聽？'},
    {who:'resident',text:'雨聲是均勻的，就代表屋頂沒漏水。'}
   ],replies:{
    care:{who:'resident',text:'你聽，很勻。這間房可以的。'},
    joke:{who:'boy',text:'那我今晚睡這裡，幫你聽一整夜。'},
    join:{who:'resident',text:'你站過來一點，這裡聽得最清楚。'}
   }},
  {id:'night',tag:'idle',who:['boy','resident'],when:()=>{const t=S.state&&S.state.timePreset;return t==='night'||t==='blue-hour';},lines:[
    {who:'boy',text:'燈開著，外面就變得很遠。'},
    {who:'resident',text:'我喜歡這樣。'},
    {who:'boy',text:'像這個房間自己會發光。'},
    {who:'resident',text:'那就夠了。'}
   ],replies:{
    care:{who:'resident',text:'你要不要也留一盞小的？不用亮，亮著就好。'},
    joke:{who:'boy',text:'電費你付。'},
    join:{who:'resident',text:'你坐一下，這種光看久了會想睡。'}
   }}
 ];
 const GENERIC={
  care:{who:'resident',text:'謝謝你問。這種小事有人聽，感覺還不錯。'},
  joke:{who:'boy',text:'哈，這句我記下來了。'},
  join:{who:'resident',text:'好啊，一起聊。人多比較熱鬧。'}
 };

 /* ---------- 參數 ---------- */
 const CFG={
  lineBase:1.9,perChar:.075,minLine:2.2,maxLine:5.2,
  gap:.45,typing:.45,
  idleGap:[13,24],nearRadius:3.4,joinRadius:3.4,
  bubbleMaxDist:11,inviteCooldown:18
 };
 let speed=1;

 /* ---------- 狀態 ---------- */
 let running=false,cur=null,heard={},lastId='',nextAt=0,inviteAt=0,chipsOpen=false;
 let raf=0,lastT=0,bubbles={},inviteShown=false;
 const tmpV=S.camera.position.constructor?new (S.camera.position.constructor)():null;

 /* ---------- DOM ---------- */
 const layer=document.createElement('div');layer.id='chatterLayer';layer.className='chatter-layer';layer.setAttribute('aria-hidden','true');
 const sr=document.createElement('p');sr.id='chatterLive';sr.className='chatter-sr';sr.setAttribute('role','status');sr.setAttribute('aria-live','polite');
 const invite=document.createElement('button');invite.type='button';invite.id='chatterInvite';invite.className='chatter-invite';invite.hidden=true;
 invite.innerHTML='<span>他們正在聊</span><b>按 R 插一句</b>';
 const chips=document.createElement('div');chips.id='chatterChips';chips.className='chatter-chips';chips.hidden=true;
 chips.setAttribute('role','group');chips.setAttribute('aria-label','插話選項');
 document.body.append(layer,sr,invite,chips);
 invite.addEventListener('click',()=>{invite.focus();openChips();});

 /* ---------- 存檔（只記聽過幾次，避免同一段一直重播） ---------- */
 function load(){try{const d=JSON.parse(localStorage.getItem(STORE)||'{}');if(d&&d.v===1&&d.heard&&typeof d.heard==='object'){Object.keys(d.heard).slice(0,40).forEach(k=>{const n=Number(d.heard[k]);if(Number.isInteger(n)&&n>=0&&n<99)heard[k]=n;});}}catch(e){}}
 function save(){try{localStorage.setItem(STORE,JSON.stringify({v:1,heard}));}catch(e){}}
 load();

 /* ---------- 演員表 ---------- */
 function actorMap(){
  const out={};if(!X.actors)return out;
  let list=[];try{list=X.actors()||[];}catch(e){return out;}
  for(const a of list)if(a&&a.node&&a.node.parent)out[a.id]=a;
  return out;
 }

 /* ---------- 氣泡 ---------- */
 function bubbleFor(a){
  if(bubbles[a.id]&&bubbles[a.id].el.isConnected)return bubbles[a.id];
  const el=document.createElement('div');
  el.className='chatter-bubble';el.dataset.who=a.id;
  el.innerHTML='<span class="cb-name"></span><span class="cb-text"></span>';
  el.querySelector('.cb-name').textContent=a.name||'';
  layer.append(el);
  const rec={el,name:a.name,txt:el.querySelector('.cb-text'),typing:0};
  bubbles[a.id]=rec;return rec;
 }
 function hideBubble(id){const b=bubbles[id];if(b)b.el.classList.remove('show','typing');}
 function hideAll(){Object.keys(bubbles).forEach(hideBubble);}
 function clearBubbles(){hideAll();for(const id of Object.keys(bubbles)){bubbles[id].el.remove();delete bubbles[id];}}

 /* ---------- 朝向 ---------- */
 const facing={};   // id -> {target, orig, speed}
 function angleDiff(a,b){let d=a-b;while(d>Math.PI)d-=Math.PI*2;while(d<-Math.PI)d+=Math.PI*2;return d;}
 function faceToward(from,to,fast){
  if(!from||!to||from===to)return;
  const dx=to.node.position.x-from.node.position.x,dz=to.node.position.z-from.node.position.z;
  if(!Number.isFinite(dx)||!Number.isFinite(dz))return;
  if(!facing[from.id])facing[from.id]={orig:from.node.rotation.y,target:from.node.rotation.y,rate:fast?5.2:3.4};
  facing[from.id].target=Math.atan2(dx,dz);facing[from.id].rate=fast?5.2:3.4;
 }
 function releaseFacing(ids){
  for(const id of ids){if(facing[id]){facing[id].target=facing[id].orig;facing[id].rate=2.4;facing[id].releasing=true;}}
 }
 function stepFacing(dt){
  for(const id of Object.keys(facing)){
   const f=facing[id],a=cur&&cur.actors?cur.actors[id]:null;
   if(!a||!a.node||!a.node.parent){delete facing[id];continue;}
   const d=angleDiff(f.target,a.node.rotation.y);
   a.node.rotation.y+=d*Math.min(1,dt*f.rate);
   if(f.releasing&&Math.abs(d)<.02){a.node.rotation.y=f.orig;delete facing[id];}
  }
 }

 /* ---------- 姿勢（在 explore.step 之後疊加，靠 rig.update 每幀重置） ---------- */
 let poseT=0;
 function poseActor(a,isSpeaker){
  const r=a.rig,p=r&&r.parts;if(!p||!p.headPivot)return;
  const t=poseT;
  if(isSpeaker){
   p.headPivot.rotation.x+=Math.sin(t*6.2)*.045;
   p.headPivot.rotation.y+=Math.sin(t*4.7)*.05;
   if(p.armR)p.armR.rotation.z+=Math.sin(t*3.4)*.055;
   if(p.armL)p.armL.rotation.z-=Math.sin(t*2.9)*.04;
   if(p.torso)p.torso.rotation.z+=Math.sin(t*3.1)*.012;
  }else{
   p.headPivot.rotation.x+=Math.sin(t*1.7)*.012;
  }
  // 殘餘角度：身體沒完全轉過去時，用頭補
  const f=facing[a.id];
  if(f){
   const rest=angleDiff(f.target,a.node.rotation.y);
   p.headPivot.rotation.y+=clamp(rest,-.62,.62)*.55;
  }
 }

 /* ---------- 對話流程 ---------- */
 function durOf(text){return clamp(CFG.lineBase+String(text).length*CFG.perChar,CFG.minLine,CFG.maxLine)/speed;}

 function ensureActors(ids,map){
  const out={};for(const id of ids){if(map[id])out[id]=map[id];}
  // 主要兩人必須都在；cat 只是插一句
  const main=ids.filter(id=>id!=='cat');
  return main.every(id=>out[id])?out:null;
 }

 function startTopic(topic,force){
  if(!topic||cur)return false;
  const map=actorMap(),actors=ensureActors(topic.who,map);
  if(!actors)return false;
  cur={topic,actors,i:-1,wait:.15,phase:'line',speaking:null,speakUntil:0,pending:null,forced:!!force};
  lastId=topic.id;inviteAt=0;
  heard[topic.id]=(heard[topic.id]||0)+1;save();
  const ids=Object.keys(actors);
  for(const id of ids){
   const other=ids.find(k=>k!==id&&(actors[k]&&k!=='cat'));
   if(other)faceToward(actors[id],actors[other],true);
  }
  if(sr)sr.textContent='';
  return true;
 }

 function sayLine(line){
  const a=cur&&cur.actors[line.who];if(!a)return false;
  const b=bubbleFor(a);
  b.el.classList.add('show','typing');b.txt.textContent='';
  cur.pending={rec:b,text:line.text,at:(performance.now()/1000)+CFG.typing/speed};
  cur.speaking=line.who;cur.speakUntil=(performance.now()/1000)+durOf(line.text);
  // 聽的人轉向說話的人
  for(const id of Object.keys(cur.actors)){
   if(id===line.who||id==='cat')continue;
   faceToward(cur.actors[id],a,true);
  }
  if(sr)sr.textContent=(a.name||'')+'：'+line.text;
  return true;
 }

 function advance(){
  if(!cur)return;
  // 一輪：先說話，等講完，停頓，再下一句
  if(cur.phase==='line'){
   cur.i++;
   const line=cur.topic.lines[cur.i];
   if(!line){finishTopic();return;}
   if(!cur.actors[line.who]){cur.i++;advance();return;}
   sayLine(line);
   cur.phase='hold';cur.wait=durOf(line.text)+CFG.gap;
   return;
  }
  cur.phase='line';
  advance();
 }

 function finishTopic(){
  if(!cur)return;
  const ids=Object.keys(cur.actors);
  const topicId=cur.topic.id;
  releaseFacing(ids);
  if(cur.speaking)hideBubble(cur.speaking);
  cur=null;
  hideAll();
  nextAt=(performance.now()/1000)+rand(CFG.idleGap[0],CFG.idleGap[1])/speed;
  invite.hidden=true;inviteShown=false;closeChips();
  return topicId;
 }

 function playerNearCast(){
  const st=X.state?X.state():null;if(!st)return false;
  const map=actorMap();let best=99;
  for(const id of Object.keys(map)){
   if(id==='player')continue;
   const a=map[id];if(!a.node||!a.node.parent)continue;
   const d=Math.hypot(st.x-a.node.position.x,st.z-a.node.position.z);
   if(d<best)best=d;
  }
  return best<=4.2;
 }
 function pickTopic(near){
  const map=actorMap();
  const ok=[];
  for(const t of TOPICS){
   if(!ensureActors(t.who,map))continue;
   if(t.when){let pass=false;try{pass=!!t.when();}catch(e){pass=false;}if(!pass)continue;}
   if(t.id===lastId)continue;
   const n=heard[t.id]||0;
   if(n>=(near?1:2))continue;
   ok.push({t,n,w:(t.weight||1)*(near&&t.tag==='near'?2.4:1)});
  }
  if(!ok.length){
   for(const k of Object.keys(heard))heard[k]=Math.max(0,heard[k]-1);
   return null;
  }
  let total=0;for(const o of ok)total+=o.w;
  let r=Math.random()*total;
  for(const o of ok){r-=o.w;if(r<=0)return o.t;}
  return ok[0].t;
 }

 function tick(now){
  if(!running)return;
  const dt=Math.min(.05,Math.max(0,(now-lastT)/1000));lastT=now;poseT=now/1000;
  const st=X.state?X.state():null;
  const live=st&&st.enabled&&!st.suspended;
  if(!live){
   if(cur){releaseFacing(Object.keys(cur.actors));cur=null;clearBubbles();}
   invite.hidden=true;inviteShown=false;closeChips();return;
  }
  // 打字→出字
  if(cur&&cur.pending&&now/1000>=cur.pending.at){
   const p=cur.pending;cur.pending=null;
   p.rec.txt.textContent=p.text;p.rec.el.classList.remove('typing');
  }
  // 推進
  if(cur){
   cur.wait-=dt;
   if(cur.wait<=0){
    if(cur.speaking)hideBubble(cur.speaking);
    cur.speaking=null;advance();
   }
  }else if(now/1000>=nextAt){
   const t=pickTopic(playerNearCast());
   if(t)startTopic(t);
   else nextAt=now/1000+rand(CFG.idleGap[0],CFG.idleGap[1])/speed;
  }
  // 姿勢
  if(cur)for(const id of Object.keys(cur.actors)){
   const a=cur.actors[id];
   if(a.node&&a.node.parent)poseActor(a,cur.speaking===id);
  }
  stepFacing(dt);
  // 投影
  positionBubbles();
  // 插話提示
  updateInvite(now/1000);
 }

 function positionBubbles(){
  const cam=S.camera,el=S.renderer&&S.renderer.domElement;
  if(!cam||!el||!tmpV)return;
  const rect=el.getBoundingClientRect();
  const camPos=cam.position;
  for(const id of Object.keys(bubbles)){
   const rec=bubbles[id];if(!rec.el.classList.contains('show'))continue;
   const a=cur&&cur.actors?cur.actors[id]:null;
   if(!a||!a.node||!a.node.parent){rec.el.classList.remove('show');continue;}
   a.node.getWorldPosition(tmpV);
   const hy=a.head||1.62;
   const dist=Math.hypot(tmpV.x-camPos.x,tmpV.z-camPos.z);
   tmpV.y+=hy;
   tmpV.project(cam);
   const behind=tmpV.z>1;
   // 牆體遮擋：看不見的人不該有氣泡（用探索層的牆體 AABB 做線段相交）
   const blocked=typeof X.sightBlocked==='function'&&X.sightBlocked(camPos.x,camPos.z,a.node.position.x,a.node.position.z);
   let x=rect.left+(tmpV.x*.5+.5)*rect.width;
   let y=rect.top+(-tmpV.y*.5+.5)*rect.height;
   // 角色不在取景範圍內就不畫氣泡（避免貼在畫面邊緣的殘影）
   if(behind||blocked||dist>CFG.bubbleMaxDist||x<rect.left+44||x>rect.right-44||y<rect.top-10||y>rect.bottom+10){
    rec.el.classList.remove('show');continue;
   }
   // 垂直方向夾在畫布安全區：上方避開狀態列，下方避開探索按鍵與提示列
   // 水平不夾，寧可不畫，也不要讓氣泡飄在沒有人物的位置
   y=clamp(y,rect.top+72,rect.bottom-112);
   rec.el.classList.add('show');
   rec.el.style.transform='translate(-50%,-112%) translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px)';
   rec.el.style.opacity=String(clamp(1.25-dist/CFG.bubbleMaxDist,.45,1));
  }
 }

 function updateInvite(t){
  const st=X.state?X.state():null;
  const show=!!(cur&&st&&st.enabled&&!st.suspended&&t>=inviteAt);
  if(!show){if(inviteShown){invite.hidden=true;inviteShown=false;closeChips();}return;}
  const p={x:st.x,z:st.z};
  const map=actorMap();
  const parts=Object.keys(cur.actors).filter(id=>id!=='cat').map(id=>map[id]).filter(Boolean);
  if(parts.length<2){invite.hidden=true;inviteShown=false;return;}
  let cx=0,cz=0;for(const a of parts){cx+=a.node.position.x;cz+=a.node.position.z;}
  cx/=parts.length;cz/=parts.length;
  const d=Math.hypot(p.x-cx,p.z-cz);
  const near=d<=CFG.joinRadius;
  if(!near){invite.hidden=true;inviteShown=false;closeChips();return;}
  if(chipsOpen){invite.hidden=true;return;}
  invite.hidden=false;inviteShown=true;
}

 /* ---------- 插話 ---------- */
 const TONE=[{key:'care',label:'關心'},{key:'joke',label:'打趣'},{key:'join',label:'接話'}];
 function openChips(){
  if(!cur||chipsOpen)return;
  chipsOpen=true;invite.hidden=true;
  chips.innerHTML='<span class="cc-head">插一句（1 / 2 / 3）</span>'+TONE.map((t,i)=>'<button type="button" data-tone="'+t.key+'" data-i="'+i+'"><b>'+(i+1)+'</b>'+t.label+'</button>').join('');
  chips.hidden=false;
  chips.querySelectorAll('[data-tone]').forEach(b=>b.onclick=()=>choose(b.dataset.tone));
 }
 function closeChips(){if(!chipsOpen)return;chipsOpen=false;chips.hidden=true;chips.innerHTML='';if(cur){inviteAt=0;}}
 function choose(tone){
  if(!cur||!chipsOpen)return false;
  const map=actorMap(),me=map.player;
  const topic=cur.topic;
  const reply=(topic.replies&&topic.replies[tone])||GENERIC[tone]||GENERIC.join;
  const myLine=tone==='care'?'你們在聊什麼？聽起來很熱鬧。':tone==='joke'?'我可以插一句嗎？':'我可以在旁邊聽嗎？';
  closeChips();
  const host=cur;                       // 認住當前這段對話，換場就不再插入
  if(me){host.actors.player=me;}
  // 玩家的話先出現，再讓對方回應
  const speakPlayer=()=>{
   if(cur!==host)return;
   if(me){const b=bubbleFor(me);b.el.classList.add('show');b.txt.textContent=myLine;cur.pending={rec:b,text:myLine,at:(performance.now()/1000)+0.3/speed};cur.speaking='player';cur.speakUntil=(performance.now()/1000)+durOf(myLine);
    const other=Object.keys(cur.actors).find(k=>k!=='player'&&k!=='cat');
    if(other)faceToward(cur.actors[other],me,true);}
   if(sr)sr.textContent='你：'+myLine;
  };
  speakPlayer();
  const speakReply=()=>{
   if(cur!==host)return;
   if(cur.speaking)hideBubble(cur.speaking);
   const a=cur.actors[reply.who]||cur.actors.resident||cur.actors.boy;
   if(a){const b=bubbleFor(a);b.el.classList.add('show','typing');b.txt.textContent='';
    cur.pending={rec:b,text:reply.text,at:(performance.now()/1000)+CFG.typing/speed};
    cur.speaking=a.id;cur.speakUntil=(performance.now()/1000)+durOf(reply.text);
    if(me)faceToward(a,me,true);
    if(sr)sr.textContent=(a.name||'')+'：'+reply.text;}
   host.phase='hold';host.wait=durOf(reply.text)+CFG.gap;host.i=Math.max(host.i,0);
   inviteAt=(performance.now()/1000)+CFG.inviteCooldown;
   if(me)setTimeout(()=>{if(cur===host)delete host.actors.player;},(durOf(reply.text)+CFG.gap)*1000);
  };
  setTimeout(speakReply,Math.max(600,durOf(myLine)*1000));
  return true;
 }

 /* ---------- 生命週期 ---------- */
 function start(){
  if(running)return false;
  running=true;lastT=performance.now();nextAt=lastT/1000+rand(1.2,2.4);
  const loop=t=>{raf=requestAnimationFrame(loop);if(running)tick(t);};
  raf=requestAnimationFrame(loop);
  return true;
 }
 function stop(){
  if(!running)return false;
  running=false;cancelAnimationFrame(raf);raf=0;
  if(cur)releaseFacing(Object.keys(cur.actors));
  cur=null;clearBubbles();invite.hidden=true;inviteShown=false;closeChips();
  return true;
 }
 function now(id){
  if(!running)start();
  if(cur)return false;
  const t=TOPICS.find(v=>v.id===id);
  return t?startTopic(t,true):false;
}
 function next(){ // 立刻播下一段（不等冷卻）
  if(cur)return false;
  const t=pickTopic(false);
  return t?startTopic(t,true):false;
 }

 window.addEventListener('keydown',e=>{
  if(!running||!cur)return;
  const tag=e.target&&e.target.tagName;
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;
  if(D&&D.state&&D.state().open)return;
  const k=e.key.toLowerCase();
  if(k==='r'){e.preventDefault();e.stopImmediatePropagation();chipsOpen?closeChips():openChips();return;}
  if(chipsOpen&&(k==='1'||k==='2'||k==='3')){
   e.preventDefault();e.stopImmediatePropagation();
   choose(TONE[Number(k)-1].key);
  }
},true);

 // 進出探索模式時自動開關
 let gate=0;
 function watch(){
  clearInterval(gate);
  gate=setInterval(()=>{
   const on=!!(X.enabled);
   if(on&&!running)start();
   if(!on&&running)stop();
  },600);
 }
 watch();

 const api={
  start,stop,now,next,choose,openChips,closeChips,
  topics:()=>TOPICS.map(t=>({id:t.id,who:t.who,tag:t.tag,lines:t.lines.length,tones:Object.keys(t.replies||{})})),
  setSpeed(v){const n=Number(v);if(Number.isFinite(n)&&n>=.25&&n<=8)speed=n;return speed;},
  state(){const st=X.state?X.state():null;return{
   running,topic:cur?cur.topic.id:null,line:cur?cur.i:null,speaking:cur?cur.speaking:null,
   actors:cur?Object.keys(cur.actors):[],bubbles:Object.keys(bubbles).filter(k=>bubbles[k].el.classList.contains('show')),
   texts:Object.keys(bubbles).filter(k=>bubbles[k].el.classList.contains('show')).map(k=>({who:k,name:bubbles[k].name,text:bubbles[k].txt.textContent})),
   prompt:!invite.hidden,chips:chipsOpen,heard:Object.keys(heard).length,speed,exploreEnabled:!!(st&&st.enabled),suspended:!!(st&&st.suspended),
   cooldown:Math.max(0,Math.round(nextAt-performance.now()/1000))};},
  CFG,TOPICS
 };
 if(window.__game)window.__game.chatter=api;
 window.JingjuChatter=api;
})();
