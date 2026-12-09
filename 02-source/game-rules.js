(function(root){
 'use strict';
 const missions=[
  {id:'first-home',title:'第一個溫暖的家',client:'小安 · 第一次獨居',layout:'apt90',budget:6500,style:'warm',styleName:'暖木現代',styleGoal:3,tag:'入門委託',
   brief:'下班之後，我想有個可以坐下休息、喝茶和讀書的角落。請把客廳布置得溫暖一些，預算有限，但一盆綠植不能少。',
   hint:'先在左側添加沙發或座椅、茶几、落地燈與綠植。家具先放在房間中央，切換「移動」拖開重疊物件；右側也能輸入 X、Z 位置。',
   goals:[{role:'seat',room:'living',min:1,label:'客廳放置至少 1 件座椅或沙發'},{role:'table',room:'living',min:1,label:'客廳放置至少 1 張茶几或邊几'},{role:'light',room:'living',min:1,label:'客廳放置至少 1 盞燈'},{role:'plant',room:'living',min:1,label:'客廳放置 1 盆綠植'}]},
  {id:'rainy-loft',title:'雨夜裡的閱讀 Loft',client:'阿澄 · 自由插畫工作者',layout:'loft120',budget:8200,style:'japanese',styleName:'日式',styleGoal:3,tag:'進階委託',
   brief:'我喜歡下雨的夜晚。樓下想有接待朋友的地方，樓上的書房需要一張舒服的椅子和柔和燈光，讓工作和生活各有空間。',
   hint:'先完成下層客廳，再於右側「目前布置空間」選擇夾層書房，添加座椅及燈具。光照設定選雨天、藍調或夜晚，以及暖色或混合照明；燈具亮度至少 30%。',
   goals:[{role:'seat',room:'living',min:1,label:'下層客廳放置 1 件座椅或沙發'},{role:'table',room:'living',min:1,label:'下層客廳放置 1 張茶几或邊几'},{role:'seat',room:'study',min:1,label:'上層書房放置 1 件座椅或沙發'},{role:'light',room:'study',min:1,label:'上層書房放置 1 盞燈'},{env:'rain',label:'選擇雨天天氣'},{env:'warm-night',label:'藍調或夜晚，配合暖色或混合燈光，燈具亮度至少 30%'}]},
  {id:'coastal-gathering',title:'海岸午後的小聚會',client:'海晴 · 民宿經營者',layout:'flat140',budget:10000,style:'mediterranean',styleName:'地中海',styleGoal:4,tag:'結業委託',
   brief:'朋友們週末要來聚會。我希望客廳有兩處座位、一張茶几、照明和植物，搭配地中海風格，像晴朗午後的海岸小屋。',
   hint:'可用地中海沙發、休閒椅、馬賽克圓桌與落地燈組成四件風格家具，再加綠植。保持家具分開，最後切換晴天下午。',
   goals:[{role:'seat',room:'living',min:2,label:'客廳放置至少 2 件座椅或沙發'},{role:'table',room:'living',min:1,label:'客廳放置 1 張茶几或邊几'},{role:'light',room:'living',min:1,label:'客廳放置 1 盞燈'},{role:'plant',room:'living',min:1,label:'客廳放置 1 盆綠植'},{env:'sunny-afternoon',label:'選擇晴天下午的環境'}]}
 ];
 function price(def){
  const k=typeof def==='string'?def:def.kind;
  if(k==='plant')return 280;if(k==='rug')return 480;if(k.includes('sofa'))return 2400;
  if(k.includes('chair'))return 980;if(k.includes('lamp'))return k==='table-lamp'?420:680;
  if(k==='spot-light')return 750;if(k.includes('screen'))return 1100;
  if(k.includes('cabinet')||k.includes('shelf'))return 1500;
  if(k.includes('vase'))return 380;return 720;
 }
 function role(kind){if(kind==='plant')return 'plant';if(kind.includes('sofa')||kind.includes('chair'))return 'seat';if(kind.includes('lamp')||kind==='spot-light')return 'light';if(['coffee','side'].includes(kind)||kind.endsWith('-table'))return 'table';return 'other';}
 function footprintOf(o){
  if(o.footprint&&Number.isFinite(o.footprint.hw)&&Number.isFinite(o.footprint.hd))return o.footprint;
  const G=root.JingjuGeometry;
  return G?G.footprintFromBounds(o.bounds,o.yaw):null;
 }
 function overlaps(items){
  // 使用 MIT 專案 ecy88214 / RoomCraft 的 OBB + SAT 觀念：旋轉家具不再用世界軸包圍盒誤判。
  // 若傳入的物件沒有 footprint（例如舊存檔或測試資料），退回原有的 AABB 判定。
  const G=root.JingjuGeometry,pairs=[];
  for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
   const a=items[i],b=items[j];const flat=k=>k==='rug'||k.endsWith('-rug');if(a.room!==b.room||flat(a.kind)||flat(b.kind)||!a.bounds||!b.bounds)continue;
   const ya=Math.min(a.bounds.max.y,b.bounds.max.y)-Math.max(a.bounds.min.y,b.bounds.min.y);
   if(ya<=.055)continue;
   const fa=footprintOf(a),fb=footprintOf(b);
   if(G&&fa&&fb){if(G.obbOverlap(fa,fb,.055))pairs.push([a.name||a.kind,b.name||b.kind]);continue;}
   const intersection=['x','y','z'].map(axis=>Math.min(a.bounds.max[axis],b.bounds.max[axis])-Math.max(a.bounds.min[axis],b.bounds.min[axis]));
   if(intersection.every(v=>v>.055))pairs.push([a.name||a.kind,b.name||b.kind]);
  }
  return pairs;
 }
 function evaluate(mission,items,environment){
  const spent=items.reduce((sum,o)=>sum+price(o),0),pairs=overlaps(items);
  const tasks=mission.goals.map(g=>{
   if(g.env){let ok=false;if(g.env==='rain')ok=environment.weatherPreset==='rain';if(g.env==='warm-night')ok=['blue','night'].includes(environment.timePreset)&&['warm','mixed'].includes(environment.artificialPreset)&&environment.fixtureIntensity>=30;if(g.env==='sunny-afternoon')ok=environment.weatherPreset==='clear'&&environment.timePreset==='afternoon';return {...g,ok};}
   const count=items.filter(o=>o.room===g.room&&role(o.kind)===g.role).length;return {...g,count,ok:count>=g.min};
  });
  const done=tasks.filter(t=>t.ok).length,styleCount=items.filter(o=>o.style===mission.style).length;
  const score=Math.round(60*done/tasks.length)+(spent<=mission.budget?15:0)+Math.round(15*Math.min(1,styleCount/mission.styleGoal))+(pairs.length===0?10:0);
  const pass=done===tasks.length&&spent<=mission.budget&&pairs.length===0;
  return {tasks,spent,remaining:mission.budget-spent,pairs,styleCount,score,pass,stars:pass?(score===100?3:score>=90?2:1):0};
 }
 const api={missions,price,role,overlaps,evaluate};root.JingjuGameRules=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
