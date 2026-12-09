(function(){
 'use strict';
 // 設計工具與圖鑑：把《12 款高效在線室內設計軟件》的內容與能力帶進遊戲。
 // 只讀取 window.__studio / window.__game，不修改原編輯器任何檔案。
 const s=window.__studio,g=window.__game,R=window.JingjuGameRules,G=window.JingjuGeometry;
 if(!s||!g||!R)return;
 const $=id=>document.getElementById(id);
 const esc=t=>String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=n=>Number(n).toLocaleString('zh-TW');
 const GUIDE=[
  {id:'homestyler',name:'Homestyler',cat:'ai',en:'AI-DRIVEN 3D HOME DESIGN',
   summary:'AI 驅動的一站式 3D 家居設計平台，2D 平面圖與 3D 場景即時連動。',
   points:['上傳平面圖或手繪草圖，AI 一鍵轉為可編輯的 3D 房屋模型','內建超過 1,000 萬件真實品牌家具模型，拖拉式完成空間布置','雲端渲染一鍵生成高清效果圖，無需安裝專業軟體'],
   fit:'適合需要快速迭代方案、向客戶展示多種風格的設計師與 DIY 裝修用戶。',
   caution:'進階渲染功能需訂閱付費計畫，免費版輸出清晰度有限。',
   lesson:'遊戲對應：2D 平面與 3D 場景聯動視圖。',url:'https://www.homestyler.com'},
  {id:'kujiale',name:'酷家樂',cat:'cloud',en:'CLOUD DESIGN · CHINA',
   summary:'國內領先的線上雲設計平台，3 步上手、10 秒輸出超清 3D 效果圖。',
   points:['註冊用戶超過 6,500 萬，服務家居企業 4 萬多家，累計生成 3.6 億套方案','涵蓋戶型改造、軟裝搭配、全屋定制與工程報價全場景工具','支援 VR 漫遊與全景圖輸出，方便與客戶遠端溝通'],
   fit:'適合國內家裝公司、獨立設計師，以及需要精準報價的業主。',
   caution:'部分高級模型與渲染服務需開通會員，企業版功能更完整。',
   lesson:'遊戲對應：漫遊探索與購物清單。',url:'https://www.kujiale.com'},
  {id:'planner5d',name:'Planner 5D',cat:'ai',en:'AI FLOOR PLAN · 4K RENDER',
   summary:'AI 賦能的跨平台家居設計工具，幾分鐘內完成平面圖與 4K 渲染。',
   points:['支援從頭繪製平面圖或上傳圖紙，AI 自動識別牆體與空間結構','資源庫收錄 8,000 多種家具與裝飾物品，覆蓋多種設計風格','4K 渲染可調節光線、陰影與材質，輸出照片級可視化效果'],
   fit:'Web、iOS、Android、Windows 與 macOS 全平台可用，適合個人快速驗證想法。',
   caution:'免費版專案匯出格式受限，高級渲染與商業用途需訂閱專業版。',
   lesson:'遊戲對應：光影 preset 與一鍵效果圖。',url:'https://planner5d.com'},
  {id:'sweethome3d',name:'Sweet Home 3D',cat:'open',en:'FREE & OPEN SOURCE',
   summary:'開源免費的室內設計軟體，支援 Windows、macOS、Linux 與線上版。',
   points:['完全免費且開源，提供線上版與桌面版雙重選擇','透過 2D 平面圖設計家具布局，3D 視角即時預覽全貌','支援多語言介面（含簡體中文），可匯出 PNG、PDF、MOV、OBJ'],
   fit:'適合預算有限的學生、業餘愛好者與中小型設計工作室。',
   caution:'介面較傳統，渲染不如商業軟體逼真，複雜專案處理偏慢。',
   lesson:'遊戲對應：離線可用、完全本地保存。',url:'https://www.sweethome3d.com'},
  {id:'3vjia',name:'三維家',cat:'cloud',en:'CUSTOM FURNITURE · CAD TO PRODUCTION',
   summary:'專注全屋定制與家裝供應鏈的 3D 雲設計平台。',
   points:['整合 CAD 設計、3D 效果圖、VR 體驗與生產拆單全流程','深度對接國內定制家具工廠，方案可直接轉為生產圖紙','提供海量真實戶型庫與成品方案模板，快速套用並調整'],
   fit:'特別適合全屋定制企業、櫥櫃衣櫃廠商與需要打通設計到生產的商家。',
   caution:'面向 B 端企業的功能較多，個人用戶學習成本相對較高。',
   lesson:'遊戲對應：戶型模板快速切換。',url:'https://www.3vjia.com'},
  {id:'roomsketcher',name:'RoomSketcher',cat:'open',en:'FLOOR PLAN FIRST',
   summary:'專為平面圖設計優化的線上工具，快速精準且易於上手。',
   points:['2D 繪製與 3D 預覽即時同步，點擊即可添加門窗、家具與材質','支援上傳藍圖描圖或委託專業團隊重繪','可保存品牌風格模板供專案重複使用'],
   fit:'適合房地產經紀人、室內設計師及需要頻繁輸出戶型圖的使用者。',
   caution:'高清渲染與專業輸出需付費訂閱，免費版功能受限。',
   lesson:'遊戲對應：點擊平面圖房間切換 3D 空間。',url:'https://www.roomsketcher.com'},
  {id:'floorplanner',name:'Floorplanner',cat:'open',en:'ACCURATE FLOOR PLANS',
   summary:'快速建立精確平面圖的線上編輯器，適用於多種空間類型。',
   points:['免安裝、免專業培訓，幾分鐘內繪製準確的空間平面圖','編輯器提供智慧牆體繪製與自動測量，避免設計錯誤','支援匯出高清圖片與 PDF，方便列印或傳送給施工方'],
   fit:'適合需要快速輸出標準平面圖的小型工作室與個人用戶。',
   caution:'免費版專案數量與匯出格式受限，3D 渲染相對簡單。',
   lesson:'遊戲對應：平面圖上標註房間與面積。',url:'https://floorplanner.com'},
  {id:'sketchup',name:'SketchUp',cat:'pro',en:'3D MODELING STANDARD',
   summary:'業界標準的 3D 建模軟體，靈活強大且擴充性極強。',
   points:['豐富建模工具，可從簡單房間到複雜建築完成全場景設計','3D Warehouse 有大量免費模型資源，可自由下載與分享','支援外掛擴充，可與渲染器、VR 工具無縫對接'],
   fit:'適合需要精細建模、複雜空間設計與跨軟體協作的專業使用者。',
   caution:'學習曲線較陡，原生渲染普通，照片級效果通常需搭配 V-Ray 等外掛。',
   lesson:'遊戲對應：家具精細曲面模型。',url:'https://www.sketchup.com'},
  {id:'roomstyler',name:'Roomstyler',cat:'ai',en:'12 萬+ 真實家具模型',
   summary:'使用者友善的 3D 房間設計工具，快速建立逼真室內場景。',
   points:['提供超過 12 萬件真實家具與裝飾品模型，拖拉式布置','2D 平面圖與 3D 場景同步編輯，即時預覽擺放效果','可產生照片級渲染圖，方便分享至社群或客戶群'],
   fit:'完全免費、註冊即用，適合非專業用戶快速嘗試多種家具搭配。',
   caution:'高級功能與部分品牌模型需付費解鎖，複雜建築結構建模能力有限。',
   lesson:'遊戲對應：家具商店的風格館分類。',url:'https://roomstyler.com'},
  {id:'livehome3d',name:'Live Home 3D',cat:'pro',en:'CROSS-PLATFORM · AR / VR',
   summary:'多平台支援的專業級家居設計應用，細節可自訂程度高。',
   points:['支援 macOS、iOS、Windows、Android 與 visionOS 全平台','平面圖工具詳盡，家具、材質與燈光均可深度自訂','支援 AR／VR 沉浸式體驗，可在真實空間預覽設計效果'],
   fit:'提供一次性買斷選項，適合需要高自由度與跨裝置同步的專業設計師。',
   caution:'免費版僅限一個專案，高級功能需時間熟悉，無網頁版。',
   lesson:'遊戲對應：第一人稱探索與素材深度調整。',url:'https://www.livehome3d.com'},
  {id:'ikea',name:'IKEA Home Planner',cat:'brand',en:'BRAND-SPECIFIC PLANNER',
   summary:'宜家官方免費房間規劃工具，專為宜家產品定制。',
   points:['提供廚房、浴室、辦公室、衣櫃等專項規劃工具','可精確標註窗戶、插座、管道等細節，確保方案可實施','設計完成後直接產生購物清單，並可線上訂購宜家產品'],
   fit:'適合計劃購買宜家家具的使用者提前規劃空間，避免尺寸不符。',
   caution:'僅支援宜家品牌產品，設計自由度受限，不支援行動裝置。',
   lesson:'遊戲對應：依家具品項產生購物清單。',url:'https://www.ikea.com/planners/'},
  {id:'cedreo',name:'Cedreo',cat:'pro',en:'ARCHITECT · ALL-IN-ONE',
   summary:'面向專業建築師與設計師的瀏覽器端 3D 設計軟體。',
   points:['2 小時內完成整棟房屋設計，含平面圖、立面圖與 3D 模型','內建照片級渲染引擎，支援日光模擬與材質細節調整','整合報價與文件輸出，方便與客戶及施工方溝通'],
   fit:'專為家裝行業定制，適合承接住宅項目的設計公司與獨立設計師。',
   caution:'定位專業用戶，訂閱費用較高，個人業餘使用性價比不足。',
   lesson:'遊戲對應：住宅委託與設計文件輸出。',url:'https://cedreo.com'}
 ];
 const CATS=[{id:'all',name:'全部工具'},{id:'ai',name:'AI 與 3D'},{id:'cloud',name:'國產雲設計'},{id:'open',name:'開源與平面'},{id:'pro',name:'專業建模'},{id:'brand',name:'品牌專項'}];
 const catName=id=>CATS.find(c=>c.id===id)?.name||id;
 // 開源布局參考：資料組織方式取自 ecy88214/FloorPlan-3D-OpenSource (MIT) src/layouts/。
 // 這裡只做平面圖參考，不會切換遊戲戶型，也不會覆蓋委託布置。
 const REF_LAYOUTS=[
  {id:'ref-empty',name:'空屋基底',en:'EMPTY LAYOUT',w:6,d:5,rooms:[{id:'r',name:'主要空間',kind:'living',cx:0,cz:0,w:6,d:5}]},
  {id:'ref-one',name:'一房一廳',en:'ONE BEDROOM',w:8,d:6,rooms:[{id:'l',name:'客廳',kind:'living',cx:-2,cz:0,w:4,d:6},{id:'b',name:'臥室',kind:'bedroom',cx:2,cz:0,w:4,d:6}]},
  {id:'ref-two',name:'兩房一廳',en:'TWO BEDROOM',w:9,d:7,rooms:[{id:'l',name:'客廳',kind:'living',cx:-2.5,cz:0,w:4,d:7},{id:'b1',name:'臥室 A',kind:'bedroom',cx:1,cz:-1.75,w:3,d:3.5},{id:'b2',name:'臥室 B',kind:'bedroom',cx:1,cz:1.75,w:3,d:3.5},{id:'k',name:'廚房',kind:'kitchen',cx:3.5,cz:0,w:2,d:7}]},
  {id:'ref-three',name:'三房兩廳',en:'THREE BEDROOM',w:12,d:9,rooms:[{id:'l',name:'客餐廳',kind:'living',cx:-3.5,cz:0,w:5,d:9},{id:'b1',name:'主臥',kind:'bedroom',cx:.25,cz:-3,w:3.5,d:3},{id:'b2',name:'次臥',kind:'bedroom',cx:.25,cz:0,w:3.5,d:3},{id:'b3',name:'書房',kind:'study',cx:.25,cz:3,w:3.5,d:3},{id:'k',name:'廚房',kind:'kitchen',cx:3.75,cz:0,w:3.5,d:9}]},
  {id:'ref-four',name:'四房配置',en:'FOUR BEDROOM',w:14,d:9,rooms:[{id:'l',name:'客餐廳',kind:'living',cx:-4.5,cz:0,w:5,d:9},{id:'b1',name:'主臥',kind:'bedroom',cx:.75,cz:-3.375,w:4.5,d:2.25},{id:'b2',name:'臥室 B',kind:'bedroom',cx:.75,cz:-1.125,w:4.5,d:2.25},{id:'b3',name:'臥室 C',kind:'bedroom',cx:.75,cz:1.125,w:4.5,d:2.25},{id:'b4',name:'臥室 D',kind:'bedroom',cx:.75,cz:3.375,w:4.5,d:2.25},{id:'k',name:'廚房',kind:'kitchen',cx:4.75,cz:0,w:4.5,d:9}]}
 ];
 const TOOLS=[
  {id:'plan',icon:'▦',name:'2D／3D 聯動平面圖',desc:'點選平面圖房間，3D 場景同步切換；家具圓點即時反映布置。'},
  {id:'list',icon:'▤',name:'設計購物清單',desc:'依目前 furniture 自動彙整品項、房間與點數，可匯出 CSV。'},
  {id:'shot',icon:'◈',name:'一鍵效果圖',desc:'將目前 3D 畫面渲染成 PNG，可預覽與下載。'},
  {id:'template',icon:'▣',name:'戶型模板',desc:'快速預報三份委託戶型與精選戶型，一鍵開啟對應委託。'}
 ];
 let tab='tools',tool='plan',cat='all',keyword='',planTimer=null,detailId=null;
 let snapMessage='選取一件家具後，可依牆面或其他家具邊緣自動吸附。',clearanceMessage='尚未執行淨距檢查。';

 function missionFor(id){return R.missions.findIndex(m=>m.layout===id);}
 function shoppingList(){
  const rows=s.items.map((o,i)=>({index:i,name:o.userData.name||o.userData.kind,kind:o.userData.kind,room:o.userData.room,price:R.price(o.userData.kind)}));
  const total=rows.reduce((a,r)=>a+r.price,0),m=g.state.active>=0?R.missions[g.state.active]:null;
  return {rows,total,budget:m?m.budget:null,remaining:m?m.budget-total:null};
 }
 function shoppingCSV(){
  const d=shoppingList(),q=v=>'"'+String(v).replace(/"/g,'""')+'"';
  return ['"品項","類型","房間","設計點數"',...d.rows.map(r=>[q(r.name),q(r.kind),q(r.room),r.price].join(','))].join('\n')+`\n${q('總計')},,,${d.total}\n`;
 }
 function snapshotPNG(){s.renderer.render(s.scene,s.camera);return s.renderer.domElement.toDataURL('image/png');}
 function templates(){
  return ['apt90','loft120','flat140','studio60','apt110','loft90'].map(id=>{
   const p=s.FLOORPLANS.find(v=>v.id===id);if(!p)return null;
   return {id,name:p.name,category:p.category,area:p.area,people:p.people,trade:p.trade,rooms:p.rooms.map(r=>r.name),missionIndex:missionFor(id)};
  }).filter(Boolean);
 }
 function planData(){
  return {layoutId:s.layout.id,name:s.layout.name,w:s.layout.w,d:s.layout.d,
   rooms:s.layout.rooms.map(r=>({id:r.id,name:r.name,kind:r.kind,level:r.level,cx:r.cx,cz:r.cz,w:r.w,d:r.d,area:r.area,active:r.id===s.state.activeRoom})),
   items:s.items.map(o=>({kind:o.userData.kind,name:o.userData.name,room:o.userData.room,x:o.position.x,z:o.position.z}))};
 }
 function wallSegments(){
  const out=[];
  for(const r of s.layout.rooms){
   const x0=r.cx-r.w/2,x1=r.cx+r.w/2,z0=r.cz-r.d/2,z1=r.cz+r.d/2;
   out.push({id:r.id+'-n',a:{x:x0,z:z0},b:{x:x1,z:z0},thickness:.12});
   out.push({id:r.id+'-s',a:{x:x0,z:z1},b:{x:x1,z:z1},thickness:.12});
   out.push({id:r.id+'-w',a:{x:x0,z:z0},b:{x:x0,z:z1},thickness:.12});
   out.push({id:r.id+'-e',a:{x:x1,z:z0},b:{x:x1,z:z1},thickness:.12});
  }
  return out;
 }
 function snapInfo(apply){
  if(!G||!g.placementInfo)return {error:'目前版本無法使用擺放助手。'};
  const items=g.placementInfo(),index=s.items.indexOf(s.selected);
  if(index<0)return {error:'請先在場景中點選一件家具。'};
  const fp=items[index].footprint||G.footprintFromBounds(items[index].bounds,items[index].yaw);
  if(!fp)return {error:'選取的家具沒有可用的平面尺寸。'};
  const others=items.map((o,i)=>o.footprint?{...o.footprint,id:i}:null).filter((o,i)=>o&&i!==index);
  const r=G.calculateSnap(fp,{x:fp.cx,z:fp.cz},others,wallSegments(),.12);
  if(!Number.isFinite(r.x)||!Number.isFinite(r.z))return {error:'無法計算吸附位置。'};
  const applied=apply?g.applySnap(index,r.x,r.z):false;
  return {index,name:items[index].name||items[index].kind,x:r.x,z:r.z,guides:r.guides.map(v=>({...v})),wallAngle:r.wallAngle,applied};
 }
 function clearanceInfo(){
  if(!G||!g.placementInfo)return {count:0,items:[]};
  const items=g.placementInfo(),walls=wallSegments(),out=[];
  for(let i=0;i<items.length;i++){
   const a=items[i].footprint;if(!a)continue;
   const others=items.map((o,j)=>o.footprint?{...o.footprint,id:j}:null).filter(o=>o);
   for(const issue of G.clearanceReport({...a,id:i},others,walls,{clearance:.3})){
    if(issue.severity!=='clearance')continue;
    const j=issue.otherId;
    out.push({a:items[i].name||items[i].kind,b:Number.isInteger(j)?items[j]?items[j].name||items[j].kind:'家具':'牆面',distance:issue.distance});
   }
  }
  return {count:out.length,items:out};
 }
 function download(name,text,type){
  const blob=new Blob(['\uFEFF'+text],{type:type+';charset=utf-8'}),a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),1200);
 }
 function bomCSV(){return G?G.bomCSV(shoppingList().rows):shoppingCSV();}
 function projectJSON(){
  const st=s.state,d=shoppingList();
  return JSON.stringify({version:1,source:'境居任務所',layoutId:st.layoutId,active:g.state.active,
   rooms:planData().rooms,
   items:s.items.map(o=>({kind:o.userData.kind,name:o.userData.name,room:o.userData.room,x:o.position.x,z:o.position.z,angle:o.rotation.y,color:o.userData.color})),
   environment:{floor:st.floor,wall:st.wall,light:st.light,shadows:st.shadows,theme:st.theme,timePreset:st.timePreset,weatherPreset:st.weatherPreset,artificialPreset:st.artificialPreset,fixtureIntensity:st.fixtureIntensity},
   budget:d.budget,spent:d.total,dialogue:g.dialogue?g.dialogue.snapshot():null,explore:g.explore?g.explore.snapshot():null},null,2);
 }
 function miniPlan(p,active,interactive){
  const sc=24,pad=14,W=pad*2+p.w*sc,H=pad*2+p.d*sc;
  const X=x=>pad+(x+p.w/2)*sc,Z=z=>pad+(z+p.d/2)*sc;
  const fills={living:'#d8f0e2',dining:'#e8efd8',bedroom:'#e2e7f7',study:'#dceef2',kitchen:'#f3e6d8',bath:'#dfeaf6',foyer:'#eee7de',balcony:'#e5f2d8',stairs:'#e9e2d8',closet:'#f0e1e6'};
  const rooms=p.rooms.filter(r=>!r.level).map(r=>`<g class="jt-plan-room ${r.id===active?'is-active':''}" ${interactive===false?'':`data-jt-room="${esc(r.id)}"`}><rect x="${X(r.cx-r.w/2).toFixed(1)}" y="${Z(r.cz-r.d/2).toFixed(1)}" width="${(r.w*sc).toFixed(1)}" height="${(r.d*sc).toFixed(1)}" rx="3" fill="${fills[r.kind]||'#e8eee8'}" stroke="${r.id===active?'#18796f':'#9db6a6'}" stroke-width="${r.id===active?2.4:1}"/><text x="${X(r.cx).toFixed(1)}" y="${Z(r.cz).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="9" fill="#37514a">${esc(r.name)}</text></g>`).join('');
  return `<svg class="jt-svg" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" role="img" aria-label="戶型平面圖">${rooms}</svg>`;
 }
 function paintPlan(){
  const host=$('jtPlanSvg');if(!host)return;
  const d=planData(),p=s.layout,sc=24,pad=14,W=pad*2+p.w*sc,H=pad*2+p.d*sc;
  const X=x=>pad+(x+p.w/2)*sc,Z=z=>pad+(z+p.d/2)*sc;
  const fills={living:'#d8f0e2',dining:'#e8efd8',bedroom:'#e2e7f7',study:'#dceef2',kitchen:'#f3e6d8',bath:'#dfeaf6',foyer:'#eee7de',balcony:'#e5f2d8',stairs:'#e9e2d8',closet:'#f0e1e6'};
  const base=d.rooms.map(r=>{
   const rect=`<rect x="${X(r.cx-r.w/2).toFixed(1)}" y="${Z(r.cz-r.d/2).toFixed(1)}" width="${(r.w*sc).toFixed(1)}" height="${(r.d*sc).toFixed(1)}" rx="3" fill="${fills[r.kind]||'#e8eee8'}" stroke="${r.active?'#18796f':'#9db6a6'}" stroke-width="${r.active?2.4:1}" ${r.level?'stroke-dasharray="4 3"':''}/>`;
   const label=r.level?'':`<text x="${X(r.cx).toFixed(1)}" y="${Z(r.cz).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="9" fill="#37514a">${esc(r.name)}</text>`;
   return `<g class="jt-plan-room ${r.active?'is-active':''}" data-jt-room="${esc(r.id)}"><title>${esc(r.name)} · ${r.area.toFixed(1)}㎡${r.level?' · 上層':''}</title>${rect}${label}</g>`;
  }).join('');
  const dots=d.items.map(o=>`<circle class="jt-dot" cx="${X(o.x).toFixed(1)}" cy="${Z(o.z).toFixed(1)}" r="4.2"><title>${esc(o.name||o.kind)} · ${esc(o.room)}</title></circle>`).join('');
  host.innerHTML=`<svg class="jt-svg" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" role="img" aria-label="目前平面圖與家具位置">${base}${dots}</svg>`;
  const chips=$('jtPlanRooms');if(chips)chips.innerHTML=d.rooms.map(r=>`<button type="button" data-jt-room="${esc(r.id)}" class="${r.active?'is-active':''}">${r.level?'↑ ':''}${esc(r.name)} <small>${r.area.toFixed(1)}㎡</small></button>`).join('');
  const stat=$('jtPlanStat');if(stat)stat.textContent=`${d.layoutId} · ${d.rooms.length} 個空間 · ${d.items.length} 件家具`;
 }
 function paintAssist(){const host=$('jtSnapResult');if(host)host.innerHTML=esc(snapMessage)+(clearanceMessage?'<br>'+esc(clearanceMessage):'');}
 function renderTools(){
  const body=$('jtToolBody');if(!body)return;
  clearInterval(planTimer);planTimer=null;
  const head=`<div class="jt-tool-grid">${TOOLS.map(t=>`<button type="button" class="jt-tool ${t.id===tool?'is-active':''}" data-jt-tool="${t.id}"><span class="jt-tool-icon">${t.icon}</span><b>${t.name}</b><small>${t.desc}</small></button>`).join('')}</div>`;
  let detail='';
  if(tool==='plan'){
   detail=`<div class="jt-panel"><h3>2D／3D 聯動平面圖</h3><p class="jt-hint">點選房間或下方標籤，3D 場景會切換到該空間；家具圓點隨布置即時更新。虛線為上層空間，滑過可看名稱與面積。</p><div id="jtPlanSvg" class="jt-plan"></div><p id="jtPlanStat" class="jt-meta"></p><div id="jtPlanRooms" class="jt-room-chips"></div><div class="jt-row"><button type="button" class="jt-primary" data-jt-view="top">回到 3D 俯視</button></div></div>`+
    `<div class="jt-panel jt-assist"><h3>擺放助手 <small>OBB · SAT · 吸附</small></h3><p class="jt-hint">移植自開源平面規劃器的碰撞與吸附演算法：旋轉家具用 OBB 判斷，吸附時支援牆面與其他家具邊緣。</p><div id="jtSnapResult" class="jt-meta"></div><div class="jt-row"><button type="button" data-jt-action="snap">吸附選取家具</button><button type="button" data-jt-action="clearance">檢查家具淨距</button></div><p class="jt-hint">淨距低於 30 cm 會提示；地毯可放置在家具下方，不計入碰撞。</p></div>`;
  }else if(tool==='list'){
   const d=shoppingList();
   detail=`<div class="jt-panel"><h3>設計購物清單</h3><p class="jt-hint">依目前布置即時計算。價格為遊戲內虛擬設計點數，與真實商品售價無關。</p><div class="jt-table-wrap"><table class="jt-table"><thead><tr><th>品項</th><th>類型</th><th>房間</th><th>點數</th></tr></thead><tbody>${d.rows.length?d.rows.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(r.kind)}</td><td>${esc(r.room)}</td><td>${fmt(r.price)}</td></tr>`).join(''):'<tr><td colspan="4" class="jt-empty">尚未擺放家具</td></tr>'}</tbody><tfoot><tr><th colspan="3">總計</th><th>${fmt(d.total)}</th></tr></tfoot></table></div><p class="jt-meta">${d.budget==null?'目前未在委託中':`本關預算 ${fmt(d.budget)} 點 · ${d.remaining>=0?'剩餘':'超支'} ${fmt(Math.abs(d.remaining))} 點`}</p><div class="jt-row"><button type="button" class="jt-primary" data-jt-export="csv">匯出 CSV</button><button type="button" data-jt-copy="csv">查看 CSV 內容</button><button type="button" data-jt-export="bom">匯出 BOM 表</button><button type="button" data-jt-export="json">匯出設計 JSON</button></div><pre id="jtCsv" class="jt-csv" hidden></pre><p class="jt-hint">BOM 表依品項分組並計算小計；設計 JSON 包含家具、環境、探索位置與對話記憶，結構參考 RoomCraft 的匯出模組。</p></div>`;
  }else if(tool==='shot'){
   detail=`<div class="jt-panel"><h3>一鍵效果圖</h3><p class="jt-hint">直接從 WebGL 畫布渲染目前視角；先切換到透視視角可得到更完整的效果。</p><div class="jt-shot-wrap"><span class="jt-shot-loading">點擊下方按鈕產生效果圖</span></div><div class="jt-row"><button type="button" class="jt-primary" data-jt-shot="render">產生效果圖</button><button type="button" data-jt-view="perspective">切換透視視角</button></div></div>`;
  }else{
   detail=`<div class="jt-panel"><h3>戶型模板</h3><p class="jt-hint">前三個模板對應三份委託；點「開啟委託」會替換目前布置，其他模板僅供參考。</p><div class="jt-template-grid">${templates().map(t=>`<article class="jt-template"><div class="jt-template-plan">${miniPlan(s.FLOORPLANS.find(p=>p.id===t.id),null)}</div><div class="jt-template-body"><span class="jt-chip">${esc(t.category)}</span><b>${esc(t.name)}</b><small>${esc(t.people)}</small><small>${t.rooms.length} 個空間 · 約 ${t.area}㎡</small><p>${esc(t.trade)}</p>${t.missionIndex>=0?`<button type="button" data-jt-mission="${t.missionIndex}">開啟委託 ${t.missionIndex+1}</button>`:'<span class="jt-meta">參考模板</span>'}</div></article>`).join('')}</div></div>`+
    `<div class="jt-panel jt-ref"><h3>開源布局參考 · 5 種</h3><p class="jt-hint">資料組織方式參考 ecy88214/FloorPlan-3D-OpenSource (MIT) 的 <code>src/layouts/</code>：空屋、一房、兩房、三房、四房。以下為平面示意，點選不會切換目前委託。</p><div class="jt-ref-grid">${REF_LAYOUTS.map(p=>`<article class="jt-ref-card"><div class="jt-template-plan">${miniPlan(p,null,false)}</div><b>${esc(p.name)}</b><small>${esc(p.en)} · ${p.rooms.length} 空間 · ${p.w}×${p.d} m</small></article>`).join('')}</div></div>`;
  }
  body.innerHTML=head+detail;
  if(tool==='plan'){paintPlan();paintAssist();planTimer=setInterval(paintPlan,700);}
 }
 function matches(v){
  if(cat!=='all'&&v.cat!==cat)return false;
  if(!keyword)return true;
  const k=keyword.toLowerCase();
  return [v.name,v.en,v.summary,v.fit,v.caution,v.url,...v.points,...v.lesson.split('：')].join(' ').toLowerCase().includes(k);
 }
 function renderGuide(){
  const host=$('jtGuideList');if(!host)return;
  const list=GUIDE.filter(matches);
  $('jtCats').innerHTML=CATS.map(c=>`<button type="button" data-jt-cat="${c.id}" class="${c.id===cat?'is-active':''}">${c.name}</button>`).join('');
  host.innerHTML=list.length?list.map((v,i)=>`<article class="jt-guide-card" data-jt-guide="${v.id}"><div class="jt-guide-top"><span class="jt-index">${String(i+1).padStart(2,'0')}</span><div><b>${esc(v.name)}</b><small>${esc(v.en)}</small></div><span class="jt-chip">${esc(catName(v.cat))}</span></div><p>${esc(v.summary)}</p><div class="jt-guide-foot"><button type="button" data-jt-detail="${v.id}">${detailId===v.id?'收起詳情':'查看詳情'}</button><a href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">官網 ↗</a></div>${detailId===v.id?`<div class="jt-guide-detail"><ul>${v.points.map(p=>`<li>${esc(p)}</li>`).join('')}</ul><p><b>適合：</b>${esc(v.fit)}</p><p><b>注意：</b>${esc(v.caution)}</p><p class="jt-lesson">${esc(v.lesson)}</p></div>`:''}</article>`).join(''):'<p class="jt-empty">找不到符合條件的軟體，試試其他關鍵字。</p>';
  $('jtGuideStat').textContent=`共 ${list.length} / ${GUIDE.length} 款工具 · 資料來源：online-interior-design-main/README.md`;
 }
 function render(){
  const d=$('questToolsDialog');if(!d)return;
  d.querySelectorAll('[data-jt-tab]').forEach(b=>{b.classList.toggle('is-active',b.dataset.jtTab===tab);b.setAttribute('aria-selected',String(b.dataset.jtTab===tab));});
  $('jtToolsPane').hidden=tab!=='tools';$('jtGuidePane').hidden=tab!=='guide';
  if(tab==='tools')renderTools();else renderGuide();
 }
 function close(){clearInterval(planTimer);planTimer=null;const d=$('questToolsDialog');if(d&&d.open)d.close();}
 function open(which){
  build();const d=$('questToolsDialog');if(!d)return;
  tab=which==='guide'?'guide':'tools';detailId=null;render();
  if(!d.open)d.showModal();
 }
 function build(){
  if($('questToolsDialog'))return;
  const d=document.createElement('dialog');d.id='questToolsDialog';d.className='jt-dialog';d.setAttribute('aria-label','設計工具與圖鑑');document.body.append(d);
  d.innerHTML=`<div class="jt-head"><div><span class="jt-eyebrow">DESIGN TOOLKIT · 2026</span><h2>設計工具與圖鑑</h2><p>把線上室內設計軟體的能力，收進這間設計事務所。</p></div><button type="button" class="jt-close" aria-label="關閉">×</button></div><div class="jt-tabs" role="tablist"><button type="button" data-jt-tab="tools">設計工具箱</button><button type="button" data-jt-tab="guide">軟件圖鑑 · 12 款</button></div><div id="jtToolsPane" class="jt-pane"><div id="jtToolBody"></div></div><div id="jtGuidePane" class="jt-pane" hidden><div class="jt-guide-bar"><input id="jtSearch" type="search" placeholder="搜尋軟體、功能或官網，例如：渲染、平面圖、宜家"><div id="jtCats" class="jt-cats"></div></div><div id="jtGuideList" class="jt-guide-list"></div><p id="jtGuideStat" class="jt-meta"></p></div>`;
  d.querySelector('.jt-close').onclick=close;
  d.addEventListener('close',()=>{clearInterval(planTimer);planTimer=null;});
  d.addEventListener('click',e=>{
   const tabBtn=e.target.closest('[data-jt-tab]');if(tabBtn){tab=tabBtn.dataset.jtTab;clearInterval(planTimer);planTimer=null;render();return;}
   const t=e.target.closest('[data-jt-tool]');if(t){tool=t.dataset.jtTool;renderTools();return;}
   const room=e.target.closest('[data-jt-room]');if(room){s.setRoom(room.dataset.jtRoom,true);paintPlan();return;}
   if(e.target.closest('[data-jt-view]')){s.setView(e.target.closest('[data-jt-view]').dataset.jtView);return;}
   const act=e.target.closest('[data-jt-action]');
   if(act){
    if(act.dataset.jtAction==='snap'){
     const r=snapInfo(true);
     snapMessage=r.error?r.error:(r.applied?`已吸附「${r.name}」至 X ${r.x.toFixed(2)} / Z ${r.z.toFixed(2)}（${r.guides.length} 條參考線）`:`建議「${r.name}」移動至 X ${r.x.toFixed(2)} / Z ${r.z.toFixed(2)}`);
    }else{
     const r=clearanceInfo();
     clearanceMessage=r.count?`淨距檢查：${r.count} 組家具間距小於 30 cm。${r.items.slice(0,2).map(v=>`${v.a} ↔ ${v.b} 約 ${(v.distance*100).toFixed(0)} cm`).join('；')}`:'淨距檢查：目前家具之間皆保有良好的通行與使用空間。';
    }
    paintAssist();paintPlan();return;
   }
   if(e.target.closest('[data-jt-export="csv"]')){
    const blob=new Blob(['\uFEFF'+shoppingCSV()],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download='境居設計購物清單.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1200);return;
   }
   if(e.target.closest('[data-jt-export="bom"]')){download('境居設計_BOM表.csv',bomCSV(),'text/csv');return;}
   if(e.target.closest('[data-jt-export="json"]')){download('境居設計_方案.json',projectJSON(),'application/json');return;}
   if(e.target.closest('[data-jt-copy="csv"]')){const pre=$('jtCsv');if(pre){pre.hidden=!pre.hidden;pre.textContent=shoppingCSV();}return;}
   if(e.target.closest('[data-jt-shot="render"]')){
    const wrap=d.querySelector('.jt-shot-wrap'),url=snapshotPNG();
    wrap.innerHTML=`<img class="jt-shot" src="${url}" alt="目前設計的渲染效果圖"><a class="jt-download" href="${url}" download="境居設計效果圖.png">下載 PNG ↓</a>`;return;
   }
   const mission=e.target.closest('[data-jt-mission]');if(mission){const i=Number(mission.dataset.jtMission);if(g.state.active>=0&&s.items.length&&!confirm('開啟新委託會替換目前的布置。是否繼續？'))return;close();g.start(i);return;}
   const det=e.target.closest('[data-jt-detail]');if(det){const id=det.dataset.jtDetail;detailId=detailId===id?null:id;renderGuide();return;}
   if(e.target.closest('[data-jt-cat]')){cat=e.target.closest('[data-jt-cat]').dataset.jtCat;renderGuide();return;}
  });
  $('jtSearch').addEventListener('input',e=>{keyword=e.target.value.trim();renderGuide();});
  const actions=document.querySelector('.game-actions');
  if(actions&&!$('questToolsBtn')){const b=document.createElement('button');b.type='button';b.id='questToolsBtn';b.textContent='設計工具';b.onclick=()=>open('tools');actions.insertBefore(b,$('questSubmit'));}
  const tabs=document.querySelector('#questTabs');
  if(tabs&&!$('questToolsMobile')){const b=document.createElement('button');b.type='button';b.id='questToolsMobile';b.textContent='設計工具';b.onclick=()=>open('tools');tabs.append(b);}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build);else build();
 g.tools={open,close,guide:{list:()=>GUIDE.map(v=>({...v,points:[...v.points]})),categories:()=>CATS.map(v=>({...v})),filter:(c,k)=>{cat=c||'all';keyword=k||'';return GUIDE.filter(matches).map(v=>v.id);}},
  shoppingList,shoppingCSV,snapshotPNG,templates,plan:planData,selectTemplate:i=>{close();return g.start(i);},
  snap:snapInfo,clearance:clearanceInfo,bomCSV,projectJSON,referenceLayouts:()=>REF_LAYOUTS.map(p=>({...p,rooms:p.rooms.map(r=>({...r}))}))};
})();
