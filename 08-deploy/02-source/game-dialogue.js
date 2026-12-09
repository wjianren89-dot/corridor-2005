(function(){
 'use strict';
 // 住戶對話腳本執行器 v2。
 // 結構參考 GitHub 上的 inkjs (MIT)、YarnSpinner (MIT) 與 hylyh/bondage.js (MIT)：
 // 節點 + 選項 + when 條件 + set 變數 + 跨對話記憶。仍然是離線單檔、無外部依賴。
 // 只讀取 rules / game 提供的狀態，不修改原有評分與家具邏輯。
 const ROOM_NAME={living:'客廳',dining:'餐廳',study:'書房',bedroom:'臥室',kitchen:'廚房',entry:'入戶'};
 const SCRIPT_VERSION=2;
 const RESIDENTS=[
  {id:'first-home',name:'小安',role:'第一次獨居的上班族',avatar:'安',color:'#4f7f6d',
   style:'暖木現代',
   intro:'嗨，你就是設計師吧？我上週剛搬進來，準備在這裡展開一個人的新生活。',
   again:'又見面了！我剛剛還在想你提出的布置呢。',
   want:'我想要一個下班後能坐下、喝茶、讀书的角落。預算不多，但一盆綠植不能少。',
   styleText:'我偏愛暖木現代。木頭的質感會讓人放鬆，不需要太多家具，舒服就好。',
   story:[
    {label:'平常下班都幾點？',text:'差不多九點才回到家。那時候最想做的就是把手機放下，窩進沙發裡。'},
    {label:'週末會做什麼？',text:'煮一壺咖啡，看半天的書。所以茶几和燈對我來說很重要。'}
   ],
   tree:[
    {id:'wants',label:'聊聊你想要的家',text:null},
    {id:'style',label:'有沒有偏好的風格？',text:null},
    {id:'story',label:'說說你的生活',text:'我以前和室友住，這是第一次自己決定一整間房的樣子。有點緊張，也有點期待。'}
   ]},
  {id:'rainy-loft',name:'阿澄',role:'自由插畫工作者',avatar:'澄',color:'#5e6f9a',
   style:'日式',
   intro:'我靠插畫吃飯，最喜歡下雨天窩在樓上畫圖。樓下偶爾有朋友來，得有地方坐。',
   again:'你來啦。我剛把窗邊的座位又想了一遍。',
   want:'樓下要能接待朋友，樓上的書房要有一張舒服的椅子和柔和的燈，讓工作和生活分開。',
   styleText:'我喜歡日式的安靜感。雨天、藍調或夜晚，加一點暖光，靈感就會來。',
   story:[
    {label:'下雨天在做什麼？',text:'聽雨聲畫圖。雨打在窗上的節奏，比任何音樂都好用。'},
    {label:'截稿時呢？',text:'會把燈調暖，坐久一點。所以書房的燈千萬不能太亮太冷。'}
   ],
   tree:[
    {id:'wants',label:'聊聊你想要的家',text:null},
    {id:'style',label:'有沒有偏好的風格？',text:null},
    {id:'story',label:'說說你的生活',text:'白天接案、晚上畫圖，作息有點亂。但我很喜歡這個 Loft 的挑高。'}
   ]},
  {id:'coastal-gathering',name:'海晴',role:'民宿經營者',avatar:'晴',color:'#b07a52',
   style:'地中海',
   intro:'週末朋友要來我的小民宿聚會。我希望客廳有兩處座位、一張茶几，像晴朗午後的海岸。',
   again:'好久不見，朋友們快到了，我們抓緊時間吧。',
   want:'要兩處以上座位、一張茶几、照明和植物，還要有地中海風格的感覺。',
   styleText:'地中海對我來說是陽光、白牆和藍色。馬賽克圓桌、亞麻沙發都很適合。',
   story:[
    {label:'民宿在哪裡？',text:'開車大約兩小時的海邊。早上能聽到浪聲，下午陽光會進到客廳。'},
    {label:'朋友有幾位？',text:'四五個人吧，所以座位真的要夠，不然大家只能站著聊天。'}
   ],
   tree:[
    {id:'wants',label:'聊聊你想要的家',text:null},
    {id:'style',label:'有沒有偏好的風格？',text:null},
    {id:'story',label:'說說你的生活',text:'我本來在城市上班，後來買了間靠海的老屋，改成民宿。現在每天都能看海。'}
   ]}
 ];
 function adviceFor(goal){
  const room=ROOM_NAME[goal.room]||'房間';
  if(goal.env==='rain')return '到右側環境設定把天氣改成「雨天」，我喜歡雨聲。';
  if(goal.env==='warm-night')return '時間選「藍調」或「夜晚」，照明選暖色或混合，並把燈具亮度调到 30% 以上。';
  if(goal.env==='sunny-afternoon')return '把天氣設為「晴天」、時間設為「下午」，海岸的感覺就出來了。';
  if(goal.role==='seat')return `在${room}放一张座椅或沙發，我會很喜歡。`;
  if(goal.role==='table')return `${room}需要一張茶几或邊几，杯子和書才有地方放。`;
  if(goal.role==='light')return `${room}加一盞燈；雙擊它可以開關，記得讓它亮著。`;
  if(goal.role==='plant')return '至少一盆綠植，這點對我來說很重要。';
  return goal.label;
 }
 function create(opts){
  const $=id=>document.getElementById(id);
  const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let seen=[],talks=0,flags={},node='root',opened=false;
  const dialog=document.createElement('dialog');dialog.id='residentTalk';dialog.className='talk-dialog';dialog.setAttribute('aria-label','住戶對話');document.body.append(dialog);
  function resident(){
   const m=opts.mission();if(!m)return null;
   return RESIDENTS.find(r=>r.id===m.id)||null;
  }
  function result(){return opts.result?opts.result():null;}
  function gapsText(p,r){
   const pending=(r&&r.tasks?r.tasks:[]).filter(t=>!t.ok);
   if(!pending.length)return '現在看起來都齊了……我真的好期待看到最後的樣子。';
   const lines=pending.map(t=>'<li>'+esc(t.label)+'<small>'+esc(adviceFor(t))+'</small></li>').join('');
   return '現在還需要這些：<ul class="talk-gaps">'+lines+'</ul>'+(r&&r.pairs&&r.pairs.length?'另外，有幾件家具重疊了，記得先分開。':'');
  }
  function storyText(p,id){
   if(id==='story'){
    const found=p.tree.find(v=>v.id==='story');return found?found.text:'……';
   }
   const i=Number(String(id).replace('story-',''));return p.story[i]?p.story[i].text:'……';
  }
  // Yarn 風格的條件判斷：flag 計數、交談次數、任務通過與 and/or/not 組合。
  function test(cond,ctx,r){
   if(!cond)return true;
   if(cond.flag){const min=Number.isFinite(cond.min)?cond.min:1;if((ctx.flags[cond.flag]||0)<min)return false;}
   if(Number.isFinite(cond.talksMin)&&ctx.talks<cond.talksMin)return false;
   if(cond.pass&&!(r&&r.pass))return false;
   if(cond.all)return cond.all.every(c=>test(c,ctx,r));
   if(cond.any)return cond.any.some(c=>test(c,ctx,r));
   if(cond.not)return !test(cond.not,ctx,r);
   return true;
  }
  function applySet(set){
   if(!set)return;
   Object.keys(set).forEach(k=>{
    const v=set[k];
    flags[k]=typeof v==='number'?Math.min(99,(flags[k]||0)+v):v;
   });
  }
  const back=[{label:'回到話題',to:'root'},{label:'結束對話',to:'__close'}];
  const backWithReturn=[{label:'回到話題',to:'root'},{label:'返回',to:'root'},{label:'結束對話',to:'__close'}];
  const NODES={
   root:{text:(p,r,c)=>c.talks>1?p.again:p.intro,choices:[
    {label:'聊聊你想要的家',to:'wants',set:{askedWants:1}},
    {label:'有沒有偏好的風格？',to:'style',set:{askedStyle:1}},
    {label:'說說你的生活',to:'story'},
    {label:'現還缺什麼？',to:'gaps',set:{askedGaps:1}},
    {label:'上次提到的缺項，現在補上了嗎？',to:'review',when:{flag:'askedGaps',min:1,talksMin:2}},
    {label:'還記得我喜歡的風格嗎？',to:'style-recall',when:{flag:'askedStyle',min:1,talksMin:3}},
    {label:'帶我去房間看看',to:'visit',set:{visited:1}},
    {label:'先離開',to:'bye'}
   ]},
   wants:{text:(p,r)=>p.want+(r&&r.pass?' 你做的布置，好像真的懂我想要的生活。':''),choices:backWithReturn},
   style:{text:p=>p.styleText,choices:backWithReturn},
   'style-recall':{text:p=>`你還記得啊。我說過——${p.styleText}`,choices:back},
   story:{text:p=>storyText(p,'story'),choices:p=>{
    const list=p.story.map((v,i)=>({label:v.label,to:'story-'+i,set:{heardStory:1}}));
    list.push({label:'回到話題',to:'root'},{label:'結束對話',to:'__close'});return list;
   }},
   gaps:{text:(p,r)=>gapsText(p,r),choices:[{label:'謝謝，我知道了',to:'root'},{label:'結束對話',to:'__close'}]},
   review:{text:(p,r)=>r&&r.pass?'都補上了，謝謝你。現在這間房終於像我想要的家了。':gapsText(p,r),choices:[{label:'謝謝，我知道了',to:'root'},{label:'結束對話',to:'__close'}]},
   visit:{text:()=>'我陪你去房間看看吧。',choices:back},
   bye:{text:()=>'好，我先不打擾你。有需要再來找我聊。',choices:[{label:'再聊一會兒',to:'root'},{label:'結束對話',to:'__close'}]}
  };
  function nodeText(p,r,id){
   if(id==='root')return (talks>1?p.again:p.intro);
   if(String(id).startsWith('story-'))return storyText(p,id);
   const n=NODES[id];if(!n)return '……';
   return typeof n.text==='function'?n.text(p,r,{talks,seen,flags}):n.text;
  }
  function choicesFor(p,r,id){
   const ctx={talks,seen,flags};
   if(String(id).startsWith('story-')){
    const list=[{label:'再說一點',to:'story'}];
    return list.concat(back);
   }
   const n=NODES[id]||NODES.root,list=(typeof n.choices==='function'?n.choices(p,r,ctx):n.choices||[])
    .filter(c=>test(c.when,ctx,r)).map(c=>({label:c.label,to:c.to,set:c.set}));
   return list.length?list:backWithReturn;
  }
  function render(){
   if(!opened)return;
   const p=resident();if(!p)return;
   const r=result(),text=nodeText(p,r,node),choices=choicesFor(p,r,node);
   const unlocked=Object.keys(flags).filter(k=>flags[k]>0).length;
   dialog.innerHTML='<div class="talk-head"><span class="game-eyebrow">RESIDENT CONVERSATION · SCRIPT v'+SCRIPT_VERSION+'</span><button id="talkClose" aria-label="結束對話">×</button></div>'+
    '<div class="talk-person"><span class="talk-avatar">'+esc(p.avatar)+'</span><div><b>'+esc(p.name)+'</b><small>'+esc(p.role)+'</small></div></div>'+
    '<div class="talk-text">'+text+'</div><div class="talk-choices">'+choices.map((c,i)=>'<button type="button" data-choice="'+i+'">'+esc(c.label)+'</button>').join('')+'</div>'+
    '<p class="quest-small talk-meta">已交談 '+talks+' 次 · 話題 '+seen.length+' 個 · 條件記憶 '+unlocked+' 項 · 選擇會影響住戶的回應</p>';
   dialog.querySelector('#talkClose').onclick=()=>finish();
   dialog.querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>{
    const choice=choices[Number(b.dataset.choice)];
    if(!choice)return;
    if(choice.to==='__close')return finish();
    if(choice.to==='visit'){
     if(opts.explore&&opts.explore.enabled){opts.explore.teleport('living');opts.notice('已帶你到客廳');}
     else opts.notice('按「探索房間」進入探索模式後，就能走進房間。');
     applySet(choice.set);finish();return;
    }
    applySet(choice.set);
    node=choice.to;
    if(!seen.includes(node))seen.push(node);
    if(opts.beep)opts.beep();
    if(opts.changed)opts.changed();
    render();
   });
  }
  function open(){
   if(!opts.canPlay())return false;
   const p=resident();if(!p)return false;
   talks++;
   if(!seen.includes('root'))seen.push('root');
   node='root';opened=true;
   if(opts.explore&&opts.explore.enabled&&opts.explore.suspend)opts.explore.suspend(true);
   render();
   if(!dialog.open)dialog.showModal();
   if(opts.changed)opts.changed();
   return true;
  }
  function finish(){
   opened=false;
   if(dialog.open)dialog.close();
   if(opts.explore&&opts.explore.suspend)opts.explore.suspend(false);
   if(opts.changed)opts.changed();
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish();});
  function snapshot(){return {seen:[...seen],talks,flags:{...flags},scriptVersion:SCRIPT_VERSION};}
  function restore(d){
   if(!d||!Array.isArray(d.seen)||!d.seen.every(v=>typeof v==='string'))return false;
   seen=d.seen.filter((v,i,a)=>a.indexOf(v)===i).slice(0,40);
   talks=Number.isInteger(d.talks)&&d.talks>=0&&d.talks<10000?d.talks:seen.length?1:0;
   flags={};
   if(d.flags&&typeof d.flags==='object')Object.keys(d.flags).slice(0,20).forEach(k=>{
    const v=d.flags[k];if(typeof v==='number'&&Number.isFinite(v)&&v>=0)flags[k]=Math.min(99,v);
    else if(typeof v==='string'&&v.length<40)flags[k]=v;
   });
   return true;
  }
  function state(){
   const p=resident(),r=result();
   return {open:opened,node,talks,seen:[...seen],flags:{...flags},scriptVersion:SCRIPT_VERSION,
    resident:p?p.name:null,choices:p?choicesFor(p,r,node).map(c=>c.label):[]};
  }
  return {open,close:finish,snapshot,restore,state,RESIDENTS,
   script:()=>({version:SCRIPT_VERSION,nodes:Object.keys(NODES),residents:RESIDENTS.map(p=>({id:p.id,name:p.name,style:p.style,topics:p.tree.map(v=>v.id)}))}),
   residentInfo:()=>{const p=resident();return p?{name:p.name,color:p.color,role:p.role,avatar:p.avatar}:null;}};
 }
 window.JingjuDialogue={create,RESIDENTS,SCRIPT_VERSION};
})();
