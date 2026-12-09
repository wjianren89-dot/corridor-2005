(function(){
 'use strict';
 // 美術風格提案 §3 色彩板，逐字照抄（sRGB 十六進位，不憑感覺調）
 const PALETTE_SUMMER2005={tealTile:'#4E8C82',fadedPink:'#DFA6AC',concrete:'#B7B1A4',skin:'#E6C0A2',sunCream:'#F1E3C7',deepTeal:'#23383A',tomato:'#C0503C',oldWood:'#86664B',paleSky:'#C9D8DB'};
 // 視覺風格引擎：在遊戲側覆寫 3D 場景（背景、霧、光照、家具與建築材質）並加入 Y2K 元素。
 // 不變動原編輯器；所有原始值先快取，切換或還原時可精確回復。
 function create(opts){
  const s=opts.studio;if(!s||!s.scene||!s.renderer)return null;
  const ColorCtor=s.scene.background?s.scene.background.constructor:null;if(!ColorCtor)return null;
  const body=document.body;
  const GEO={box:null,plane:null,grid:null,Mat:null,Mesh:null,Group:null,Line:null,sphere:null};
  s.scene.traverse(o=>{
   if(!GEO.Mat&&o.isMesh&&o.material&&!Array.isArray(o.material))GEO.Mat=o.material.constructor;
   if(!GEO.Mesh&&o.isMesh)GEO.Mesh=o.constructor;
   if(!GEO.Line&&o.isLine)GEO.Line=o.constructor;
   const t=o.geometry&&o.geometry.type;
   if(t==='BoxGeometry'&&!GEO.box)GEO.box=o.geometry.constructor;
   if(t==='PlaneGeometry'&&!GEO.plane)GEO.plane=o.geometry.constructor;
   if(t==='SphereGeometry'&&!GEO.sphere)GEO.sphere=o.geometry.constructor;
  });
  GEO.Group=s.house&&s.house.root?s.house.root.constructor:null;
  if(!GEO.box||!GEO.Mat||!GEO.Mesh||!GEO.Group)return null;
  const STYLES={
   chrome:{id:'chrome',name:'銀鉻金屬',tag:'SILVER CHROME',bg:'#8fa4b8',fog:'#8fa4b8',near:14,far:44,sky:'#eaf4ff',ground:'#4b5b6b',sun:'#ffffff',sunI:3.4,fill:'#9fc4e8',fillI:1.5,
    palette:['#eef4fa','#b9cbdb','#8698a8','#5e7184','#d7e3ee'],metal:.9,rough:.12,valueCeil:.95,metalCap:.95,roughFloor:.05,emissiveCap:.14,lightPull:.72,emissive:'#8ab4d8',emissiveI:.12,exposure:1.06,
    grid:'#cfe4f7',glow:'#bfe2ff',floor:'#afc1d0',wall:'#dbe7f0',scan:'#7fb6e8'},
   holo:{id:'holo',name:'全息漸層',tag:'HOLOGRAPHIC',bg:'#9b7fd6',fog:'#9b7fd6',near:13,far:42,sky:'#ffd0f2',ground:'#7ac8ea',sun:'#fff0fc',sunI:3.1,fill:'#8ff0ff',fillI:1.7,
    palette:['#ff9ad5','#c39aff','#7ee0ff','#ffd98a','#f47fc4'],metal:.55,rough:.2,valueCeil:.88,metalCap:.80,roughFloor:.10,emissiveCap:.26,lightPull:.52,emissive:'#d56cff',emissiveI:.3,exposure:1.06,
    grid:'#e6a6ff',glow:'#8ff6ff',floor:'#c6a8ea',wall:'#e8d6fa',scan:'#d98fff'},
   glass:{id:'glass',name:'玻璃透光',tag:'GLASS GLOW',bg:'#8fdad2',fog:'#8fdad2',near:15,far:48,sky:'#eafffb',ground:'#5fb8ad',sun:'#ffffff',sunI:3.2,fill:'#8fffe8',fillI:1.6,
    palette:['#d8fff7','#9fe8dc','#6fd0c6','#c4f5ee','#88ded4'],metal:.18,rough:.06,valueCeil:.84,metalCap:.42,roughFloor:.16,emissiveCap:.10,lightPull:.46,emissive:'#5fe0d0',emissiveI:.2,exposure:1.04,
    grid:'#b6fff0',glow:'#7cffe8',floor:'#b8e6de',wall:'#e2faf6',scan:'#5fd8c8',opacity:.78},
   pearl:{id:'pearl',name:'虹彩珍珠',tag:'IRIDESCENT PEARL',bg:'#c8bce6',fog:'#cbbfe8',near:16,far:56,sky:'#ffdcf0',ground:'#9fbfe8',sun:'#fff0f8',sunI:2.4,fill:'#bcdcff',fillI:1.15,hemiI:1.3,
    palette:['#e87ec4','#7fb0f0','#a97ce6','#63d2dc','#f0a866','#9b7fe0'],metal:.72,rough:.16,valueCeil:.86,metalCap:.86,roughFloor:.12,emissiveCap:.14,lightPull:.46,emissive:'#c98ae8',emissiveI:.16,exposure:.96,
    grid:'#e0c2f4',glow:'#ffc6e8',floor:'#cbbde8',wall:'#e9dbf5',scan:'#cba6ec',bubbles:true},
   aero:{id:'aero',name:'千禧晴空',tag:'FRUTIGER AERO',bg:'#79c8e8',fog:'#8ed4ea',near:22,far:70,sky:'#8fd8f2',ground:'#356b55',sun:'#fff3df',sunI:1.62,fill:'#7fd8e0',fillI:.30,hemiI:.48,
    palette:['#4db89a','#3b93c8','#74c65f','#d8e88f','#6fc4d8','#8fc48f'],metal:.14,rough:.42,valueCeil:.74,metalCap:.45,roughFloor:.30,emissiveCap:.06,lightPull:.26,emissive:'#79d8b8',emissiveI:.03,exposure:.96,
    grid:'#9fe0d0',glow:'#8fd8d0',floor:'#8fcaa8',wall:'#d8f0e8',scan:'#6fc4b8',bubbles:true,clouds:true},
   // 夏末 2005：美術風格提案 §9「遊戲落地映射」第一行，參數逐字照抄，不憑感覺調。
   // 與前五個預設的關鍵差異：保留貼圖（keepMaps），因為寫實基底靠貼圖細節撐；
   // 前五個是「去材質化」的風格化，這個是「材質保真 + 調色靠攏色板」。
   summer2005:{id:'summer2005',name:'夏末2005',tag:"SUMMER'S END 2005",
    bg:'#C9D8DB',fog:'#C9D8DB',near:16,far:64,
    sky:'#F1E3C7',ground:'#23383A',sun:'#FFE9C2',sunI:2.85,fill:'#C9A882',fillI:.62,hemiI:1.15,
    palette:['#4E8C82','#DFA6AC','#B7B1A4','#E6C0A2','#F1E3C7','#23383A','#C0503C','#86664B','#C9D8DB'],
    metal:.16,rough:.78,valueCeil:.86,metalCap:.18,roughFloor:.55,emissiveCap:.06,lightPull:.90,emissive:'#23383A',emissiveI:.015,exposure:1.02,
    grid:'#B7B1A4',glow:'#F1E3C7',floor:'#B7B1A4',wall:'#4E8C82',scan:'#23383A',
    // colorPull：§9 的 lightPull .90 是給「去材質化」管線用的；保留貼圖時 .90 會把材質洗成一片奶白，
    // 因此保留貼圖的預設另給色彩拉力與染色比例，僅讓色相靠攏色板、明度沿用原材質。
    keepMaps:true,colorPull:.30,tint:.32,
    film:{saturate:.88,contrast:1.04,vignette:.10,grain:.06,aberration:.0012}}
  };
  let current='',backup=null,count=0,decor=[];
  // ---------- 膠片質感層（提案 §1.3 光與後期） ----------
  // 在畫布上疊兩層 DOM：一層暗角（multiply）、一層顆粒（overlay，內嵌 SVG 雜訊）。
  // 這樣不必碰渲染管線、也不必引入後製 shader，零外部請求。
  let filmWrap=null;
  const GRAIN_URL="url(\"data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23g)' opacity='.5'/%3E%3C/svg%3E\")";
  function ensureFilm(){
   if(filmWrap)return filmWrap;
   const wrap=document.createElement('div');wrap.id='jingjuFilm';
   wrap.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:70;opacity:0;transition:opacity .55s ease';
   const vig=document.createElement('div');
   vig.style.cssText='position:absolute;inset:0;mix-blend-mode:multiply';
   const grain=document.createElement('div');
   grain.style.cssText='position:absolute;inset:-12%;mix-blend-mode:overlay;background-repeat:repeat;background-size:180px 180px;background-image:'+GRAIN_URL;
   wrap.append(vig,grain);
   document.body.append(wrap);
   filmWrap={wrap,vig,grain};
   return filmWrap;
  }
  function setFilm(f){
   const cv=s.renderer&&s.renderer.domElement;
   if(!f){
    if(filmWrap)filmWrap.wrap.style.opacity=0;
    if(cv)cv.style.filter='';
    body.classList.remove('style-film');
    return;
   }
   const w=ensureFilm();
   const v=Math.max(0,Math.min(.6,f.vignette||0));
   w.vig.style.background='radial-gradient(124% 94% at 50% 46%,rgba(0,0,0,0) 52%,rgba(30,32,32,'+(v*1.7).toFixed(3)+') 84%,rgba(16,18,18,'+(v*3.3).toFixed(3)+') 100%)';
   w.grain.style.opacity=String(Math.max(0,Math.min(.18,f.grain||0)));
   w.wrap.style.opacity='1';
   if(cv)cv.style.filter='saturate('+(f.saturate||1)+') contrast('+(f.contrast||1)+')';
   body.classList.add('style-film');
  }
  function lights(){const o={hemi:[],dir:[],point:[]};s.scene.traverse(x=>{if(x.isHemisphereLight)o.hemi.push(x);else if(x.isDirectionalLight)o.dir.push(x);else if(x.isPointLight)o.point.push(x);});return o;}
  function materials(){
   const seen=new Set(),out=[];
   function collect(o){
    if(o.isMesh&&o.material&&!o.userData.styleDecor){
     const ms=Array.isArray(o.material)?o.material:[o.material];
     for(const m of ms)if(m&&!seen.has(m.uuid)){seen.add(m.uuid);out.push(m);}
    }
    for(const c of o.children)collect(c);
   }
   collect(s.scene);
   return out;
  }
  function snapshot(){
   const L=lights();
   return{bg:s.scene.background?s.scene.background.clone():null,fog:s.scene.fog?s.scene.fog.clone():null,exposure:s.renderer.toneMappingExposure,
    hemi:L.hemi.map(l=>({l,sky:l.color.clone(),ground:l.groundColor.clone(),intensity:l.intensity})),
    dir:L.dir.map(l=>({l,color:l.color.clone(),intensity:l.intensity})),
    point:L.point.map(l=>({l,color:l.color.clone(),intensity:l.intensity,visible:l.visible})),
    mats:materials().map(m=>({m,color:m.color&&m.color.clone(),metalness:m.metalness,roughness:m.roughness,transparent:m.transparent,opacity:m.opacity,depthWrite:m.depthWrite,emissive:m.emissive&&m.emissive.clone(),emissiveI:m.emissiveIntensity,map:m.map}))};
  }
  function restore(){
   if(!backup)return false;
   for(const e of backup.hemi){e.l.color.copy(e.sky);e.l.groundColor.copy(e.ground);e.l.intensity=e.intensity;}
   for(const e of backup.dir){e.l.color.copy(e.color);e.l.intensity=e.intensity;}
   for(const e of backup.point){e.l.color.copy(e.color);e.l.intensity=e.intensity;e.l.visible=e.visible;}
   for(const e of backup.mats){const m=e.m;
    if(e.color&&m.color)m.color.copy(e.color);
    if(Number.isFinite(e.metalness))m.metalness=e.metalness;
    if(Number.isFinite(e.roughness))m.roughness=e.roughness;
    m.transparent=e.transparent;m.opacity=e.opacity;m.depthWrite=e.depthWrite;m.map=e.map;
    if(e.emissive&&m.emissive)m.emissive.copy(e.emissive);
    if(Number.isFinite(e.emissiveI))m.emissiveIntensity=e.emissiveI;
    m.needsUpdate=true;
   }
   if(backup.bg)s.scene.background=backup.bg;
   s.scene.fog=backup.fog;s.renderer.setClearColor(backup.bg||'#eeeae3');s.renderer.toneMappingExposure=backup.exposure;
   for(const d of decor){s.scene.remove(d);d.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});}
   setFilm(null);decor=[];body.removeAttribute('data-style');body.classList.remove('style-chrome','style-holo','style-glass','style-pearl','style-aero','style-summer2005');count=0;current='';return true;
  }
  function hashColor(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
  function buildDecor(cfg){
   if(!GEO.sphere)s.scene.traverse(o=>{if(o.geometry&&o.geometry.type==='SphereGeometry')GEO.sphere=o.geometry.constructor;});
   const p=s.layout,w=p?p.w:10,d=p?p.d:8;
   const g=new GEO.Group();g.userData.styleDecor=true;const soft=cfg.id==='aero';
   const gm=new GEO.Mat({color:cfg.grid,transparent:true,opacity:soft?.045:.12,depthWrite:false,side:2});
   const geo=new GEO.plane(w*.98,d*.98);const plane=new GEO.Mesh(geo,gm);plane.rotation.x=-Math.PI/2;plane.position.y=.02;g.add(plane);
   const step=1;
   for(let x=-w/2;x<=w/2;x+=step){const lg=new GEO.Mat({color:cfg.glow,transparent:true,opacity:soft?.12:.26,depthWrite:false});const bar=new GEO.Mesh(new GEO.box(.012,.006,d*.96),lg);bar.position.set(x,.028,0);g.add(bar);}
   for(let z=-d/2;z<=d/2;z+=step){const lg=new GEO.Mat({color:cfg.glow,transparent:true,opacity:soft?.12:.26,depthWrite:false});const bar=new GEO.Mesh(new GEO.box(w*.96,.006,.012),lg);bar.position.set(0,.028,z);g.add(bar);}
   if(cfg.clouds&&GEO.sphere){
    const puffs=[[-w*.72,5.2,-d*.95,.55],[w*.68,5.8,-d*1.02,.48],[w*.05,5.0,d*1.05,.6],[-w*.8,6.1,d*.85,.42],[w*.86,5.4,d*.72,.5]];
    const cm=new GEO.Mat({color:'#ffffff',transparent:true,opacity:soft?.14:.7,depthWrite:false,metalness:0,roughness:1,emissive:new ColorCtor('#ffffff'),emissiveIntensity:.1});
    puffs.forEach(v=>{
     for(let j=0;j<4;j++){
      const r=v[3]*(.55+((j*7)%5)*.12);
      const cloud=new GEO.Mesh(new GEO.sphere(r,14,10),cm);
      cloud.position.set(v[0]+(j-1.5)*v[3]*.55,v[1]+((j%2)?v[3]*.22:-v[3]*.1),v[2]+(j%3-1)*v[3]*.28);
      cloud.userData.styleDecor=true;g.add(cloud);
     }
    });
   }
   if(cfg.bubbles&&GEO.sphere){
    const spots=[[-w*.36,1.1,-d*.28,.46],[w*.33,1.8,-d*.3,.34],[-w*.28,2.1,d*.24,.38],[w*.38,1.0,d*.28,.56],[w*.12,2.5,-d*.12,.28],[-w*.08,1.5,d*.34,.24],[w*.26,2.8,d*.05,.2]];
    const tints=['#ffb8e4','#b8dcff','#d6b8ff','#b8f5e8','#ffdbb0'];
    spots.forEach((v,i)=>{
     const bm=new GEO.Mat({color:tints[i%tints.length],transparent:true,opacity:soft?.20:.32,depthWrite:false,metalness:.45,roughness:.04,emissive:new ColorCtor(tints[i%tints.length]),emissiveIntensity:.08});
     const bubble=new GEO.Mesh(new GEO.sphere(v[3],18,14),bm);bubble.position.set(v[0],v[1],v[2]);bubble.userData.styleDecor=true;g.add(bubble);
     const hm=new GEO.Mat({color:'#ffffff',transparent:true,opacity:.28,depthWrite:false,emissive:new ColorCtor('#ffffff'),emissiveIntensity:.12});
     const hi=new GEO.Mesh(new GEO.sphere(v[3]*.18,10,8),hm);hi.position.set(v[0]-v[3]*.4,v[1]+v[3]*.42,v[2]+v[3]*.2);g.add(hi);
    });
   }
   s.scene.add(g);decor.push(g);
  }
  function apply(id){
   const cfg=STYLES[id];if(!cfg)return false;
   if(!backup||!current)backup=snapshot();else restore();
   const L=lights();
   s.scene.background=new ColorCtor(cfg.bg);s.renderer.setClearColor(cfg.bg);
   if(s.scene.fog){s.scene.fog.color=new ColorCtor(cfg.fog);s.scene.fog.near=cfg.near;s.scene.fog.far=cfg.far;}
   for(const l of L.hemi){l.color.set(cfg.sky);l.groundColor.set(cfg.ground);l.intensity=cfg.hemiI?cfg.hemiI:Math.max(l.intensity,2.4);}
   for(const l of L.dir){l.color.set(l.castShadow?cfg.sun:cfg.fill);l.intensity=l.castShadow?cfg.sunI:cfg.fillI;}
   for(const l of L.point){if(l.userData&&l.userData.fixture)continue;l.color.set(cfg.emissive);}
   s.renderer.toneMappingExposure=cfg.exposure;
   count=0;
   // 各風格的明度上限／金屬度上限／自發光上限可分開設定：
   // aero 需要壓住淺色牆地把層次讓給家具；chrome 必須保留高金屬度與低粗糙度才像鉻。
   const valueCeil=Number.isFinite(cfg.valueCeil)?cfg.valueCeil:.94;
   const metalCap=Number.isFinite(cfg.metalCap)?cfg.metalCap:.92;
   const roughFloor=Number.isFinite(cfg.roughFloor)?cfg.roughFloor:0;
   const emissiveCap=Number.isFinite(cfg.emissiveCap)?cfg.emissiveCap:.30;
   for(const m of materials()){
    if(!m.color)continue;
    const key=(m.name||m.uuid)+m.color.getHexString();
    const target=new ColorCtor(cfg.palette[hashColor(key)%cfg.palette.length]);
    // 去材質化只適用於風格化預設；寫實預設（keepMaps）必須留住貼圖細節
    if(m.map&&!cfg.keepMaps){m.map=null;m.needsUpdate=true;}
    // 只換色相／部分飽和度，明度沿用原材質：
    // 舊版把整間房 lerp 到同一個粉彩值，深色木作與淺色牆面因此糊成一片（實測畫面亮度中位數 0.79、對比極窄）。
    // 保留原明度後，牆／地／家具重新拉開層次，千禧粉彩調仍然成立。
    const src={},dst={};
    m.color.getHSL(src);target.getHSL(dst);
    // lightPull：往調色盤明度靠攏的比例。aero 要保留原明度才有層次；
    // chrome 則必須靠調色盤的高明度才像鉻銀，否則會變成暗槍金屬。
    const lightPull=cfg.keepMaps?(Number.isFinite(cfg.colorPull)?cfg.colorPull:.30):(Number.isFinite(cfg.lightPull)?cfg.lightPull:.26);
    const keep=(src.l*(1-lightPull)+dst.l*lightPull)*.96;
    const value=Math.min(valueCeil,Math.max(.05,keep));
    const sat=Math.min(.62,src.s*.60+dst.s*.40);
    m.color.setHSL(dst.h,sat,value);
    // 有貼圖時顏色是乘算，直接上色板會把貼圖染死；往白靠攏 tint 比例，只保留色偏
    if(m.map&&cfg.keepMaps){const tw=Number.isFinite(cfg.tint)?cfg.tint:.55;m.color.lerp(new ColorCtor('#ffffff'),tw);}
    if(Number.isFinite(m.metalness))m.metalness=Math.min(Math.max(m.metalness||0,cfg.metal),metalCap);
    if(Number.isFinite(m.roughness))m.roughness=Math.max(Math.min(m.roughness===undefined?.7:m.roughness,cfg.rough),roughFloor);
    // 自發光會整片抬亮暗部，只留極弱的一層色彩傾向。
    if(m.emissive&&Number.isFinite(m.emissiveIntensity)){
     m.emissive.set(cfg.emissive);
     m.emissiveIntensity=Math.min(Math.max(m.emissiveIntensity||0,cfg.emissiveI),emissiveCap);
    }
    if(cfg.opacity){m.transparent=true;m.opacity=Math.min(m.opacity===undefined?1:m.opacity,cfg.opacity);m.depthWrite=cfg.opacity>=.95;}
    m.needsUpdate=true;count++;
   }
   buildDecor(cfg);
   body.setAttribute('data-style',id);body.classList.remove('style-chrome','style-holo','style-glass','style-pearl','style-aero','style-summer2005');body.classList.add('style-'+id);
   setFilm(cfg.film||null);
   current=id;if(opts.changed)opts.changed();return true;
  }
  function list(){return Object.values(STYLES).map(v=>({id:v.id,name:v.name,tag:v.tag}));}
  function state(){return {current,available:list().map(v=>v.id),materials:count,decor:decor.length,stored:!!backup,film:!!(current&&STYLES[current]&&STYLES[current].film)};}
  function setFilmEnabled(on){const cfg=STYLES[current];if(!cfg)return false;setFilm(on?(cfg.film||null):null);return !!on;}
  return {apply,restore,list,state,STYLES,setFilmEnabled,PALETTE:PALETTE_SUMMER2005,get current(){return current;}};
 }
 window.JingjuStyle={create,PALETTE:PALETTE_SUMMER2005};
})();
