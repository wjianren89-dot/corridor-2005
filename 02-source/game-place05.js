/* ==========================================================================
   境居任務所 · 2005 街區實景層 (game-place05.js)
   依參考影片（螢幕錄製 2026-12-08 211239.mp4）逐鏡還原的可行走場景：
     ① 便利店門口台階（frame_9）  ② 二樓露台：老風扇＋碎花桌布＋玻璃杯＋掌機＋漫畫（frame_6）
     ③ 樓梯間：水磨石台階＋塗鴉牆（青春／夢／2000／ROCK／HOPE）＋啤酒瓶（frame_27）
     ④ 窗外的下坡街道：塗裝路面、電線、遠山（frame_21）
   全部為程序化幾何＋Canvas 貼圖，離線單檔、零外部資源；不改動原編輯器四核心檔案。
   ========================================================================== */
(function(){
 'use strict';
 const KEY='jingju-place05-v1';
 const ENTER_HINT='WASD 移動 · 拖曳轉向 · 走上台階到二樓露台 · Esc 回工作室';

 function create(opts){
  const s=opts&&opts.studio;
  if(!s||!s.scene||!s.camera)return null;

  // ---------- 從既有場景取用建構子（單檔閉包內沒有全域 THREE） ----------
  let sample=null,Box=null,Cyl=null,Sph=null,Plane=null,Mat=null,Mesh=null,Group=null,V=null,Tex=null,DL=null;
  s.scene.traverse(o=>{
   if(o.isMesh&&o.geometry&&o.material&&!Array.isArray(o.material)){
    if(!sample)sample=o;
    const t=o.geometry.type;
    if(t==='BoxGeometry'&&!Box)Box=o.geometry.constructor;
    if(t==='CylinderGeometry'&&!Cyl)Cyl=o.geometry.constructor;
    if(t==='SphereGeometry'&&!Sph)Sph=o.geometry.constructor;
    if(t==='PlaneGeometry'&&!Plane)Plane=o.geometry.constructor;
    if(!Tex&&o.material.map)Tex=o.material.map.constructor;
   }
   if(o.isDirectionalLight&&o.castShadow&&!DL)DL=o.constructor;
  });
  if(!Box||!Cyl||!Sph||!sample)return null;
  Mat=sample.material.constructor;Mesh=sample.constructor;Group=s.house.root.constructor;
  V=s.camera.position.constructor;

  // ---------- 調色盤（自參考影格取樣） ----------
  const P={
   concrete:'#b7b1a3', concreteDark:'#8f897c', step:'#bdb7a8', joint:'#7d7769',
   plaster:'#a79e8d', tile:'#9d9a8d', tileGrout:'#94907f',
   storeWall:'#a9a191', storeIn:'#17120f', storeIn2:'#241b16',
   awning:'#dd5f95', awningDeep:'#b93f74', signText:'#ffd83c', signInk:'#7d2436', cream:'#f7efdd',
   vending:'#26313c', vendPanel:'#e6f0f6', vendRed:'#d0483a', vendBlue:'#3b6ea8',
   cartonA:'#e598a1', cartonB:'#8caecc', kraft:'#c8a97b',
   fern:'#4f6b3f', fernLit:'#65854c', terracotta:'#8f5a45', palm:'#3d5735', potDark:'#5a5142',
   cloth:'#f3aac6', clothMint:'#a9d8c8', clothWhite:'#fdf8f4',
   fanBody:'#ded4c0', fanGrille:'#f4f1e8', fanBase:'#cfc5ad', wood:'#8a6a4a', metal:'#8d8b80',
   tealDoor:'#4e9b96', graffiti:'#2a2622', chalk:'#e8e3d6',
   bottle:'#2f5f3a', sky:'#bcd6e4', mountain:'#7e977a', farBuilding:'#b0aca4',
   wire:'#2b2724', lamp:'#eaf6ff', railing:'#7d7a6e', catSpot:'#c68f5f'
  };

  // ---------- 場景常數 ----------
  const GX=2.2, Z_FRONT=-2.7, Z_BACK=6.7;
  const ST_Z0=2.5, ST_RISE=.19, ST_TREAD=.34, ST_N=8, LAND_Y=ST_N*ST_RISE, LAND_Z0=ST_Z0+ST_N*ST_TREAD;
  const STORE_FY=.54;

  // ---------- 狀態 ----------
  let root=null,active=false,extraLights=[],colliders=[],hidden=[],cat=null,catRig=null,fanBlade=null;
  let keys=new Set(),look=null,backup=null,camBackup=null,last=performance.now(),built=false;
  let envTex=null,envBackup=undefined;   // IBL 環境貼圖（進場建立、退場還原）
  const st={x:0,z:1.2,y:0,yaw:Math.PI,pitch:-.05};
  const eyeE=.62*2.6;      // 1.612 眼高
  const ui=document.createElement('div');ui.id='place05';ui.className='place05-ui';ui.hidden=true;

  // ---------- 幾何小工具 ----------
  const grp=(p)=>{const g=new Group();(p||root).add(g);return g;};
  function box(w,h,d,mtl,x,y,z,parent){
   const m=new Mesh(new Box(w,h,d),mtl);
   m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;(parent||root).add(m);return m;
  }
  function cyl(rt,rb,h,seg,mtl,x,y,z,parent){
   const m=new Mesh(new Cyl(rt,rb,h,seg),mtl);
   m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;(parent||root).add(m);return m;
  }
  function ball(rx,ry,rz,mtl,x,y,z,parent){
   const m=new Mesh(new Sph(1,14,12),mtl);
   m.scale.set(rx,ry,rz);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;(parent||root).add(m);return m;
  }
  function plane(w,h,mtl,parent){
   if(!Plane)return box(w,h,.012,mtl,0,0,0,parent);
   const m=new Mesh(new Plane(w,h),mtl);
   m.castShadow=false;m.receiveShadow=true;(parent||root).add(m);return m;
  }
  function strut(a,b,r,mtl){
   const d=new V().subVectors(b,a),len=d.length()||.01;
   const m=new Mesh(new Cyl(r,r,len,6),mtl);
   m.position.copy(a).addScaledVector(d,.5);
   m.quaternion.setFromUnitVectors(new V(0,1,0),d.clone().normalize());
   m.castShadow=true;(root).add(m);return m;
  }
  // IBL 只全域給弱漫射（0.38），金屬／光滑面另外提 envMapIntensity，
  // 這樣「鉻、玻璃、瓷器」有反射層次，牆與地面不被環境光洗平。
  function boostEnv(on){
   if(!root)return;
   root.traverse(o=>{
    if(!o.isMesh||!o.material)return;
    const ms=Array.isArray(o.material)?o.material:[o.material];
    for(const m of ms){
     if(!m||!m.isMeshStandardMaterial)continue;
     if(m.userData.envBase==null)m.userData.envBase=Number.isFinite(m.envMapIntensity)?m.envMapIntensity:1;
     const metal=Number.isFinite(m.metalness)?m.metalness:0;
     const rough=Number.isFinite(m.roughness)?m.roughness:1;
     m.envMapIntensity=on?((metal>.25||rough<.34)?1.55:m.userData.envBase):m.userData.envBase;
     m.needsUpdate=true;
    }
   });
  }
  // 材質角色標註：game-style 的角色表靠這個精確分派色板（不靠名稱猜）。
  function RG(mat,role){
   if(mat){if(!mat.userData)mat.userData={};mat.userData.role=role;}
   return mat;
  }
  function M(color,o){
   return new Mat(Object.assign({color,roughness:.86,metalness:0},o||{}));
  }
  function MT(t,o){
   return new Mat(Object.assign({color:'#ffffff',map:t,roughness:.9},o||{}));
  }

  // ---------- Canvas 貼圖 ----------
  let seed=20050812;
  function rnd(){seed=(seed*1664525+1013904223)&0x7fffffff;return seed/0x7fffffff;}
  let AMAX=8;
  try{AMAX=Math.min(16,(s.renderer&&s.renderer.capabilities&&s.renderer.capabilities.getMaxAnisotropy())||16);}catch(e){}
  function tex(w,h,draw,rep){
   if(!Tex)return null;
   const c=document.createElement('canvas');c.width=w;c.height=h;
   const g=c.getContext('2d');
   draw(g,w,h);
   const t=new Tex(c);
   try{t.colorSpace='srgb';}catch(e){}
   t.wrapS=t.wrapT=1000;
   if(rep)t.repeat.set(rep[0],rep[1]);
   t.anisotropy=AMAX;
   // 留下源畫布：法線貼圖與粗糙貼圖都由同一張圖反推，保證凹凸與顏色對得上
   try{t.userData.surfCanvas=c;}catch(e){}
   return t;
  }
  // ---------- 由顏色貼圖反推法線／粗糙貼圖（零外部資源） ----------
  // 平面貼圖在 PBR 光照下永遠是「平的」，這是低多邊形還原最大的破功點。
  // 用 Sobel 對亮度取梯度，把裂縫、磚縫、骨料、剝落轉成法線，光一斜就有真實起伏。
  const NC=new Map(),RC=new Map();
  function grayCanvas(src,cap){
   const n=Math.min(cap||512,Math.max(src.width,src.height));
   const w=Math.round(src.width*n/Math.max(src.width,src.height)),h=Math.round(src.height*n/Math.max(src.width,src.height));
   const c=document.createElement('canvas');c.width=w;c.height=h;
   const g=c.getContext('2d');g.drawImage(src,0,0,w,h);
   const d=g.getImageData(0,0,w,h),px=d.data,lum=new Float32Array(w*h);
   for(let i=0,p=0;i<lum.length;i++,p+=4)lum[i]=(px[p]*.299+px[p+1]*.587+px[p+2]*.114)/255;
   return{w,h,lum};
  }
  function nrm(t,strength){
   if(!Tex||!t||!t.userData||!t.userData.surfCanvas)return null;
   const k=strength||1.4,key=t.uuid+'|'+k;
   if(NC.has(key))return NC.get(key);
   const{w,h,lum}=grayCanvas(t.userData.surfCanvas,512);
   const out=document.createElement('canvas');out.width=w;out.height=h;
   const og=out.getContext('2d'),img=og.createImageData(w,h),od=img.data;
   const at=(x,y)=>lum[((y+h)%h)*w+((x+w)%w)];
   for(let y=0;y<h;y++){
    for(let x=0;x<w;x++){
     const dx=at(x+1,y-1)+2*at(x+1,y)+at(x+1,y+1)-(at(x-1,y-1)+2*at(x-1,y)+at(x-1,y+1));
     const dy=at(x-1,y+1)+2*at(x,y+1)+at(x+1,y+1)-(at(x-1,y-1)+2*at(x,y-1)+at(x+1,y-1));
     const nx=-dx*k,ny=dy*k,il=1/Math.sqrt(nx*nx+ny*ny+1),p=(y*w+x)*4;
     od[p]=(nx*il*.5+.5)*255;od[p+1]=(ny*il*.5+.5)*255;od[p+2]=(il*.5+.5)*255;od[p+3]=255;
    }
   }
   og.putImageData(img,0,0);
   const n=new Tex(out);
   n.wrapS=n.wrapT=1000;
   try{n.colorSpace='';}catch(e){}   // 法線貼圖必須是線性資料，不能當 sRGB 解
   if(t.repeat)n.repeat.copy(t.repeat);
   n.anisotropy=AMAX;
   NC.set(key,n);return n;
  }
  // 粗糙度貼圖：亮＝乾＝粗，暗＝濕／油＝滑。讓同一面牆有水漬與油污的反射差。
  function rmap(t,lo,hi){
   if(!Tex||!t||!t.userData||!t.userData.surfCanvas)return null;
   const a=lo===undefined?.60:lo,b=hi===undefined?.97:hi,key=t.uuid+'|r'+a+'-'+b;
   if(RC.has(key))return RC.get(key);
   const{w,h,lum}=grayCanvas(t.userData.surfCanvas,256);
   const out=document.createElement('canvas');out.width=w;out.height=h;
   const og=out.getContext('2d'),img=og.createImageData(w,h),od=img.data;
   for(let i=0,p=0;i<lum.length;i++,p+=4){
    const v=Math.round((a+lum[i]*(b-a))*255);
    od[p]=od[p+1]=od[p+2]=v;od[p+3]=255;
   }
   og.putImageData(img,0,0);
   const r=new Tex(out);
   r.wrapS=r.wrapT=1000;
   try{r.colorSpace='';}catch(e){}
   if(t.repeat)r.repeat.copy(t.repeat);
   r.anisotropy=AMAX;
   RC.set(key,r);return r;
  }
  // 帶真實起伏的貼圖材質
  function MTN(t,o){
   const opt=Object.assign({color:'#ffffff',map:t,roughness:.9,metalness:0},o||{});
   const ns=opt.normalStrength;delete opt.normalStrength;
   const rf=opt.roughRange;delete opt.roughRange;
   if(ns){const n=nrm(t,ns);if(n){opt.normalMap=n;opt.normalScale=new V(1,1,0);}}
   if(rf){const r=rmap(t,rf[0],rf[1]);if(r){opt.roughnessMap=r;opt.roughness=1;}}
   return new Mat(opt);
  }
  // ---------- 接觸陰影與牆腳遮蔽（AO 近似） ----------
  // 少了這一層，所有箱子盆栽都像「飄」在地面上，這是 CG 還原最容易露餡的地方。
  let T_BLOB=null,T_AO=null;
  function blobTex(){
   if(T_BLOB)return T_BLOB;
   T_BLOB=tex(128,128,(g,w,h)=>{
    g.clearRect(0,0,w,h);
    const gr=g.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
    gr.addColorStop(0,'rgba(0,0,0,.82)');
    gr.addColorStop(.45,'rgba(0,0,0,.46)');
    gr.addColorStop(.75,'rgba(0,0,0,.14)');
    gr.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=gr;g.fillRect(0,0,w,h);
   });
   return T_BLOB;
  }
  function blob(x,z,r,op,y){
   const t=blobTex();if(!t||!Plane)return null;
   const m=new Mat({map:t,color:'#ffffff',transparent:true,opacity:op===undefined?.5:op,depthWrite:false,roughness:1,metalness:0});
   const p=new Mesh(new Plane(r*2,r*2),m);
   p.rotation.x=-Math.PI/2;
   p.position.set(x,(y===undefined?groundAt(x,z):y)+.012,z);
   p.renderOrder=3;p.castShadow=false;p.receiveShadow=false;
   (root).add(p);
   return p;
  }
  function aoTex(){
   if(T_AO)return T_AO;
   T_AO=tex(8,128,(g,w,h)=>{
    g.clearRect(0,0,w,h);
    const gr=g.createLinearGradient(0,h,0,0);
    gr.addColorStop(0,'rgba(0,0,0,.58)');
    gr.addColorStop(.35,'rgba(0,0,0,.26)');
    gr.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=gr;g.fillRect(0,0,w,h);
   });
   return T_AO;
  }
  // 牆腳的水平遮蔽帶：把牆與地面的夾角壓暗
  function aoStrip(len,hgt,x,y,z,ry){
   const t=aoTex();if(!t||!Plane)return null;
   const m=new Mat({map:t,color:'#ffffff',transparent:true,opacity:1,depthWrite:false,roughness:1,metalness:0});
   const p=new Mesh(new Plane(len,hgt),m);
   p.position.set(x,y+hgt/2,z);p.rotation.y=ry||0;
   p.renderOrder=2;p.castShadow=false;p.receiveShadow=false;
   (root).add(p);
   return p;
  }
  const CJ='"Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';

  // 水泥地：方形分縫＋污漬＋細裂（1024 版本，加骨料、油漬、拖擦痕）
  function txConcrete(){
   return tex(1024,1024,(g,w,h)=>{
    g.fillStyle=P.concrete;g.fillRect(0,0,w,h);
    for(let i=0;i<10400;i++){
     const x=rnd()*w,y=rnd()*h,r=1.2+rnd()*3.4;
     g.fillStyle=rnd()>.5?'rgba(150,144,130,.30)':'rgba(206,200,186,.26)';
     g.beginPath();g.arc(x,y,r,0,7);g.fill();
    }
    // 細骨料：小黑點，靠法線貼圖變成砂礫感
    for(let i=0;i<9000;i++){
     g.fillStyle=rnd()>.5?'rgba(112,106,94,.34)':'rgba(224,218,204,.30)';
     g.fillRect(rnd()*w,rnd()*h,1.6,1.6);
    }
    for(let i=0;i<14;i++){  // 大片水漬
     const x=rnd()*w,y=rnd()*h,r=60+rnd()*140;
     const gr=g.createRadialGradient(x,y,0,x,y,r);
     gr.addColorStop(0,'rgba(120,114,100,.22)');gr.addColorStop(.6,'rgba(120,114,100,.10)');gr.addColorStop(1,'rgba(120,114,100,0)');
     g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill();
    }
    for(let i=0;i<9;i++){  // 油漬：邊緣深、中心亮
     const x=rnd()*w,y=rnd()*h,r=40+rnd()*80;
     const gr=g.createRadialGradient(x,y,0,x,y,r);
     gr.addColorStop(0,'rgba(86,80,68,.10)');gr.addColorStop(.82,'rgba(70,64,54,.20)');gr.addColorStop(1,'rgba(70,64,54,0)');
     g.fillStyle=gr;g.beginPath();g.ellipse(x,y,r,r*(.6+rnd()*.5),rnd()*3,0,7);g.fill();
    }
    // 拖把擦痕：長弧線
    for(let i=0;i<90;i++){
     const x=rnd()*w,y=rnd()*h,r=50+rnd()*220,a0=rnd()*6.28;
     g.strokeStyle='rgba(198,192,178,'+(.06+rnd()*.10)+')';g.lineWidth=2+rnd()*7;
     g.beginPath();g.arc(x,y,r,a0,a0+.5+rnd()*1.2);g.stroke();
    }
    g.strokeStyle=P.joint;g.lineWidth=10;
    for(let i=0;i<=4;i++){
     g.beginPath();g.moveTo(i*w/4,0);g.lineTo(i*w/4,h);g.stroke();
     g.beginPath();g.moveTo(0,i*h/4);g.lineTo(w,i*h/4);g.stroke();
    }
    // 縫裡積灰：沿縫一側壓暗
    g.strokeStyle='rgba(96,90,78,.34)';g.lineWidth=18;
    for(let i=0;i<=4;i++){
     g.beginPath();g.moveTo(i*w/4+7,0);g.lineTo(i*w/4+7,h);g.stroke();
     g.beginPath();g.moveTo(0,i*h/4+7);g.lineTo(w,i*h/4+7);g.stroke();
    }
    g.strokeStyle='rgba(110,104,92,.55)';g.lineWidth=3;
    for(let i=0;i<40;i++){  // 細裂
     let x=rnd()*w,y=rnd()*h;g.beginPath();g.moveTo(x,y);
     for(let k=0;k<7;k++){x+=(rnd()-.5)*76;y+=(rnd()-.5)*76;g.lineTo(x,y);}
     g.stroke();
    }
   },[4,4.6]);
  }
  // 水磨石台階
  function txTerrazzo(){
   return tex(1024,1024,(g,w,h)=>{
    g.fillStyle=P.step;g.fillRect(0,0,w,h);
    for(let i=0;i<16800;i++){
     const x=rnd()*w,y=rnd()*h,r=1.4+rnd()*5.2;
     const pick=rnd();
     g.fillStyle=pick>.72?'rgba(120,108,92,.55)':pick>.42?'rgba(226,220,206,.62)':'rgba(160,148,130,.42)';
     g.beginPath();g.ellipse(x,y,r,r*(.6+rnd()*.6),rnd()*3,0,7);g.fill();
    }
    for(let i=0;i<10;i++){  // 崩角
     const x=rnd()*w,y=rnd()*h,r=32+rnd()*60;
     g.fillStyle='rgba(96,90,80,.28)';g.beginPath();g.arc(x,y,r,0,7);g.fill();
    }
    // 磨損：踏面中央被磨亮
    for(let i=0;i<26;i++){
     const x=rnd()*w,y=rnd()*h,r=40+rnd()*140;
     const gr=g.createRadialGradient(x,y,0,x,y,r);
     gr.addColorStop(0,'rgba(240,236,224,.24)');gr.addColorStop(1,'rgba(240,236,224,0)');
     g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill();
    }
    g.strokeStyle='rgba(110,102,90,.55)';g.lineWidth=8;
    g.strokeRect(4,4,w-8,h-8);
   },[1.6,1.2]);
  }
  // 外牆抹灰＋舊塗層
  function txPlaster(){
   return tex(1024,1024,(g,w,h)=>{
    g.fillStyle=P.plaster;g.fillRect(0,0,w,h);
    for(let i=0;i<3400;i++){
     const x=rnd()*w,y=rnd()*h,r=3+rnd()*9;
     g.fillStyle=rnd()>.55?'rgba(196,188,172,.20)':'rgba(146,138,124,.16)';
     g.beginPath();g.arc(x,y,r,0,7);g.fill();
    }
    // 批刀痕：寬而淺的斜向條帶
    for(let i=0;i<30;i++){
     const y0=rnd()*h,a=(rnd()-.5)*.9;
     g.save();g.translate(rnd()*w,y0);g.rotate(a);
     g.fillStyle='rgba(190,182,166,'+(.025+rnd()*.035)+')';g.fillRect(-240,-10-rnd()*16,480,20+rnd()*30);
     g.restore();
    }
    for(let i=0;i<4;i++){  // 雨水流痕：只留幾道，多了會像木紋
     const x=rnd()*w;g.fillStyle='rgba(122,114,100,.055)';g.fillRect(x,0,8+rnd()*20,h);
    }
    // 剝落：外圈深、內圈露底，邊緣不規則
    for(let i=0;i<10;i++){
     const x=rnd()*w,y=rnd()*h,rr=14+rnd()*40;
     g.fillStyle='rgba(168,158,140,.42)';
     g.beginPath();
     for(let a=0;a<6.3;a+=.45)g.lineTo(x+Math.cos(a)*rr*(.62+rnd()*.7),y+Math.sin(a)*rr*(.62+rnd()*.7));
     g.closePath();g.fill();
     g.fillStyle='rgba(206,198,182,.34)';g.beginPath();g.arc(x,y,rr*.42,0,7);g.fill();
    }
    // 細裂網
    g.strokeStyle='rgba(120,112,98,.30)';g.lineWidth=1.4;
    for(let i=0;i<26;i++){
     let x=rnd()*w,y=rnd()*h;g.beginPath();g.moveTo(x,y);
     for(let k=0;k<5;k++){x+=(rnd()-.5)*90;y+=(rnd()-.5)*90;g.lineTo(x,y);}
     g.stroke();
    }
    // 牆腳苔痕：不定期的小塊綠灰
    for(let i=0;i<24;i++){
     const x=rnd()*w,y=rnd()*h,r=8+rnd()*26;
     const gr=g.createRadialGradient(x,y,0,x,y,r);
     gr.addColorStop(0,'rgba(104,110,86,.18)');gr.addColorStop(1,'rgba(104,110,86,0)');
     g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill();
    }
   },[5,3.2]);
  }
  // 小店招牌：粉底黃字「便利店」
  function txSign(){
   return tex(768,192,(g,w,h)=>{
    const gr=g.createLinearGradient(0,0,0,h);
    gr.addColorStop(0,'#ea77a6');gr.addColorStop(.55,P.awning);gr.addColorStop(1,'#c8457c');
    g.fillStyle=gr;g.fillRect(0,0,w,h);
    g.strokeStyle='rgba(255,246,232,.85)';g.lineWidth=8;g.strokeRect(10,10,w-20,h-20);
    g.font='700 108px '+CJ;g.textAlign='center';g.textBaseline='middle';
    g.lineWidth=14;g.strokeStyle=P.signInk;g.strokeText('便利店',w/2,h/2+4);
    g.fillStyle=P.signText;g.fillText('便利店',w/2,h/2+4);
    g.globalAlpha=.16;g.fillStyle='#ffffff';g.fillRect(0,0,w,h*.22);
   });
  }
  // 遮陽棚布（粉白條＋波點）
  function txAwning(){
   return tex(256,256,(g,w,h)=>{
    g.fillStyle=P.awning;g.fillRect(0,0,w,h);
    for(let i=0;i<8;i++){g.fillStyle=i%2?'rgba(248,236,222,.30)':'rgba(255,255,255,.10)';g.fillRect(i*w/8,0,w/16,h);}
    for(let i=0;i<40;i++){
     g.fillStyle='rgba(255,252,246,.42)';g.beginPath();g.arc(rnd()*w,rnd()*h,2.4,0,7);g.fill();
    }
   },[3,1]);
  }
  // 棚簷荷葉邊
  function txValance(){
   return tex(512,128,(g,w,h)=>{
    g.clearRect(0,0,w,h);
    g.fillStyle=P.awning;g.fillRect(0,0,w,h*.62);
    for(let i=0;i<8;i++){
     const cx=(i+.5)*w/8;
     g.beginPath();g.arc(cx,h*.62,w/16,0,Math.PI);g.fill();
    }
    g.fillStyle='rgba(255,248,240,.72)';
    for(let i=0;i<8;i++){g.beginPath();g.arc((i+.5)*w/8,h*.58,4,0,7);g.fill();}
   });
  }
  // 吊旗：歡迎光臨／特價
  function txPennant(txt,bg,fg){
   return tex(128,176,(g,w,h)=>{
    g.clearRect(0,0,w,h);
    g.fillStyle=bg;g.fillRect(0,0,w,h);
    g.strokeStyle='#c0392b';g.lineWidth=6;g.strokeRect(4,4,w-8,h-8);
    g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';
    if(txt.length<=2){g.font='700 58px '+CJ;g.fillText(txt[0],w/2,h*.30);g.fillText(txt[1]||'',w/2,h*.62);}
    else{g.font='700 34px '+CJ;for(let i=0;i<txt.length;i++)g.fillText(txt[i],w/2,h*(.20+i*.21));}
   });
  }
  // 自動售貨機面板
  function txVending(){
   return tex(512,512,(g,w,h)=>{
    g.fillStyle=P.vending;g.fillRect(0,0,w,h);
    g.fillStyle='#1b242e';g.fillRect(14,14,w-28,h*.52);
    const rows=4,cols=5,cw=(w-56)/cols;
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
     const x=28+c*cw+6,y=26+r*(h*.52-20)/rows;
     g.fillStyle='rgba(228,240,246,.10)';g.fillRect(x,y,cw-12,(h*.52-20)/rows-10);
     const pick=rnd();
     g.fillStyle=pick>.66?P.vendRed:pick>.33?P.vendBlue:'#d8b23c';
     g.fillRect(x+8,y+8,cw-28,(h*.52-20)/rows-32);
     g.fillStyle='rgba(255,255,255,.55)';g.fillRect(x+10,y+10,4,(h*.52-20)/rows-36);
     g.fillStyle='#f4d94a';g.fillRect(x+8,y+(h*.52-20)/rows-22,cw-28,8);
    }
    g.fillStyle='#0f151b';g.fillRect(30,h*.60,w-60,h*.14);
    g.fillStyle='#3d4b58';g.fillRect(30,h*.60,w-60,10);
    g.fillStyle='#cfd9e2';g.fillRect(w*.62,h*.78,w*.28,h*.13);
    g.fillStyle='#2b3540';g.fillRect(w*.62+8,h*.78+8,w*.28-16,26);
    g.fillStyle='#8e9aa6';g.fillRect(w*.10,h*.78,w*.16,h*.10);
    g.fillStyle='rgba(120,190,220,.35)';g.fillRect(14,14,w-28,16);
   });
  }
  // 海報牆：漫畫週刊／冷飲／遊戲／電話卡
  function txPosters(){
   return tex(512,768,(g,w,h)=>{
    g.fillStyle='#8e8b7f';g.fillRect(0,0,w,h);
    const cols=['#d8873f','#c94a4a','#3f6fa8','#c9b04a','#4e9b6f','#b2588c','#e0d6c0','#2f6f8f'];
    for(let i=0;i<64;i++){
     const ww=44+rnd()*46,hh=58+rnd()*66,x=rnd()*(w-ww),y=rnd()*(h-hh);
     g.save();g.translate(x+ww/2,y+hh/2);g.rotate((rnd()-.5)*.10);
     g.fillStyle='#f4eee0';g.fillRect(-ww/2,-hh/2,ww,hh);
     g.fillStyle=cols[(i*3)%cols.length];g.fillRect(-ww/2+4,-hh/2+4,ww-8,hh*.52);
     g.fillStyle='rgba(255,255,255,.82)';g.fillRect(-ww/2+4,-hh/2+hh*.54,ww-8,hh*.30);
     g.fillStyle='#a83232';g.font='700 11px '+CJ;g.textAlign='center';
     g.fillText(['冷飲','遊戲','特價','漫畫','電話卡'][i%5],0,-hh/2+hh*.74);
     g.fillStyle='rgba(40,36,30,.55)';g.fillRect(-ww/2+4,-hh/2+hh*.88,ww-8,6);
     g.restore();
    }
    g.fillStyle='rgba(24,20,16,.18)';g.fillRect(0,h*.62,w,h*.38);
   });
  }
  // 碎花塑膠桌布
  function txCloth(){
   return tex(256,256,(g,w,h)=>{
    g.fillStyle=P.cloth;g.fillRect(0,0,w,h);
    g.strokeStyle='rgba(255,250,246,.85)';g.lineWidth=3;
    for(let i=0;i<=4;i++){g.beginPath();g.moveTo(i*w/4,0);g.lineTo(i*w/4,h);g.stroke();g.beginPath();g.moveTo(0,i*h/4);g.lineTo(w,i*h/4);g.stroke();}
    for(let i=0;i<4;i++)for(let j=0;j<4;j++){
     const cx=(i+.5)*w/4,cy=(j+.5)*h/4;
     g.fillStyle=P.clothMint;
     for(let k=0;k<4;k++){
      const a=k*Math.PI/2+.6;
      g.beginPath();g.ellipse(cx+Math.cos(a)*13,cy+Math.sin(a)*13,9,5,a,0,7);g.fill();
     }
     g.fillStyle='#ffffff';g.beginPath();g.arc(cx,cy,5.4,0,7);g.fill();
     g.fillStyle='#e2749f';
     for(let k=0;k<4;k++){
      const a=k*Math.PI/2;
      g.beginPath();g.ellipse(cx+Math.cos(a)*20,cy+Math.sin(a)*20,5,3.4,a,0,7);g.fill();
     }
    }
   },[3.2,2.4]);
  }
  // 桌布蕾絲邊
  function txLace(){
   return tex(256,64,(g,w,h)=>{
    g.clearRect(0,0,w,h);
    g.fillStyle='#fdf6ef';g.fillRect(0,0,w,h*.4);
    for(let i=0;i<16;i++){g.beginPath();g.arc((i+.5)*w/16,h*.4,w/32,0,Math.PI);g.fill();}
    g.fillStyle='rgba(190,160,170,.5)';
    for(let i=0;i<32;i++){g.beginPath();g.arc((i+.5)*w/32,h*.30,2,0,7);g.fill();}
   });
  }
  // 塗鴉牆：青綠鐵門＋青春／夢／ROCK／HOPE＋辦證貼紙
  function txGraffiti(){
   return tex(768,512,(g,w,h)=>{
    g.fillStyle=P.tile;g.fillRect(0,0,w,h);
    g.strokeStyle=P.tileGrout;g.lineWidth=3;
    for(let x=0;x<w;x+=48){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke();}
    for(let y=0;y<h;y+=48){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();}
    // 左側青綠鐵門
    g.fillStyle=P.tealDoor;g.fillRect(20,40,300,h-70);
    g.fillStyle='rgba(255,255,255,.12)';g.fillRect(20,40,300,14);
    g.strokeStyle='rgba(24,60,58,.55)';g.lineWidth=4;g.strokeRect(20,40,300,h-70);
    // 粉筆塗鴉
    g.strokeStyle='rgba(20,18,16,.82)';g.lineWidth=6;g.lineCap='round';
    const scrawl=(x,y,s)=>{g.beginPath();g.moveTo(x,y);
     for(let i=0;i<9;i++){g.lineTo(x+Math.sin(i*1.7)*s*(.4+rnd()),y+i*s*.22);}g.stroke();};
    for(let i=0;i<9;i++)scrawl(60+rnd()*620,60+rnd()*380,26+rnd()*30);
    // 大字
    g.save();g.translate(150,170);g.rotate(-.05);
    g.font='700 74px '+CJ;g.fillStyle='rgba(240,238,228,.92)';g.fillText('青春',-60,0);
    g.restore();
    g.save();g.translate(214,300);g.rotate(-.04);
    g.font='700 86px '+CJ;g.fillStyle='rgba(238,235,224,.9)';g.fillText('夢',0,0);
    g.restore();
    g.font='700 44px '+CJ;g.fillStyle='rgba(244,240,228,.82)';
    g.fillText('2000',520,150);g.fillText('ROCK',360,220);
    g.fillText('HOPE',360,278);g.font='700 30px '+CJ;
    g.fillText('ロック',360,330);g.fillText('あおい',430,330);
    // 辦證小貼紙
    for(const[px,py]of[[560,80],[600,380],[300,420],[100,430]]){
     g.save();g.translate(px,py);g.rotate((rnd()-.5)*.2);
     g.fillStyle='#f6f2e6';g.fillRect(0,0,104,58);
     g.fillStyle='#b3342c';g.font='700 20px '+CJ;g.fillText('辦證上網',4,24);
     g.fillStyle='#33302a';g.font='600 15px '+CJ;g.fillText('138****55',4,46);
     g.restore();
    }
    g.globalAlpha=.10;g.fillStyle='#00ffcc';g.fillRect(0,0,w,h);
   });
  }
  // 日曆（2005 年，藍頭）
  function txCalendar(){
   return tex(256,352,(g,w,h)=>{
    g.fillStyle='#f7f4ea';g.fillRect(0,0,w,h);
    g.fillStyle='#4a7ea8';g.fillRect(0,0,w,66);
    g.fillStyle='#ffffff';g.font='700 34px '+CJ;g.textAlign='center';
    g.fillText('2005 年',w/2,44);
    g.fillStyle='#c8443c';g.font='700 22px '+CJ;g.fillText('八月',w/2,92);
    g.fillStyle='#6c6a62';g.font='600 11px '+CJ;
    const wd=['日','一','二','三','四','五','六'];
    for(let i=0;i<7;i++)g.fillText(wd[i],22+i*33,116);
    g.font='600 12px '+CJ;g.fillStyle='#3f3d38';
    for(let i=0;i<31;i++){
     const c=i%7,r=Math.floor(i/7);
     g.fillText(String(i+1),22+c*33,140+r*25);
    }
    g.strokeStyle='#c8443c';g.lineWidth=2.4;
    g.beginPath();g.arc(22+4*33,140+2*25,10,0,7);g.stroke();
    g.fillStyle='rgba(0,0,0,.06)';g.fillRect(0,h-16,w,16);
   });
  }
  // 漫畫週刊封面
  function txMagazine(){
   return tex(256,352,(g,w,h)=>{
    g.fillStyle='#fdf8ef';g.fillRect(0,0,w,h);
    const gr=g.createLinearGradient(0,0,w,h);
    gr.addColorStop(0,'#7fc3d8');gr.addColorStop(1,'#f2a7c0');
    g.fillStyle=gr;g.fillRect(8,8,w-16,h-60);
    g.fillStyle='#ffffff';g.fillRect(8,8,w-16,34);
    g.fillStyle='#c8443c';g.font='700 24px '+CJ;g.fillText('漫畫週刊',18,34);
    g.fillStyle='#2e2a26';
    // 封面人物：兩個色塊頭身
    for(const[cx,cy,cc]of[[110,150,'#f2d3bd'],[150,170,'#efc9ae']]){
     g.fillStyle=cc;g.beginPath();g.arc(cx,cy,26,0,7);g.fill();
     g.fillStyle='#3b3230';g.beginPath();g.arc(cx,cy-14,26,Math.PI,0);g.fill();
     g.fillStyle=['#4f6f9c','#c8547a'][cx>130?1:0];
     g.beginPath();g.moveTo(cx-30,cy+120);g.lineTo(cx-20,cy+30);g.lineTo(cx+20,cy+30);g.lineTo(cx+30,cy+120);g.closePath();g.fill();
     g.fillStyle='#2b2620';g.fillRect(cx-12,cy-4,7,7);g.fillRect(cx+4,cy-4,7,7);
    }
    g.fillStyle='rgba(255,255,255,.86)';g.fillRect(8,h-52,w-16,44);
    g.fillStyle='#3a3630';g.font='600 13px '+CJ;g.fillText('夏日特集 · 便利店的下午',16,h-24);
   });
  }
  // 紙箱（汽水／冰品）
  function txCarton(label,base){
   return tex(256,256,(g,w,h)=>{
    g.fillStyle=base;g.fillRect(0,0,w,h);
    g.fillStyle='rgba(255,255,255,.78)';g.fillRect(18,40,w-36,86);
    g.fillStyle='#b3342c';g.font='700 40px '+CJ;g.textAlign='center';
    g.fillText(label,w/2,96);
    g.fillStyle='rgba(40,36,30,.65)';g.font='600 16px '+CJ;g.fillText('冷藏 · 請勿重壓',w/2,152);
    g.strokeStyle='rgba(70,62,54,.35)';g.lineWidth=3;g.strokeRect(8,8,w-16,h-16);
   });
  }
  // 扇葉面罩（透明底白圈＋輻條）
  function txGrille(){
   return tex(256,256,(g,w,h)=>{
    g.clearRect(0,0,w,h);
    const cx=w/2,cy=h/2;
    g.strokeStyle='rgba(246,243,234,.95)';g.lineWidth=5;
    for(let r=18;r<120;r+=13){g.beginPath();g.arc(cx,cy,r,0,7);g.stroke();}
    g.lineWidth=4;
    for(let i=0;i<16;i++){
     const a=i*Math.PI/8;
     g.beginPath();g.moveTo(cx,cy);g.lineTo(cx+Math.cos(a)*120,cy+Math.sin(a)*120);g.stroke();
    }
    g.fillStyle='rgba(240,236,226,.95)';g.beginPath();g.arc(cx,cy,13,0,7);g.fill();
   });
  }
  // 窗外：下坡街道＋遠山＋電線
  function txStreetView(){
   return tex(768,576,(g,w,h)=>{
    const sky=g.createLinearGradient(0,0,0,h*.55);
    sky.addColorStop(0,'#9fc6de');sky.addColorStop(1,'#e6eef0');
    g.fillStyle=sky;g.fillRect(0,0,w,h);
    // 雲
    for(let i=0;i<9;i++){
     const x=rnd()*w,y=40+rnd()*160,r=40+rnd()*60;
     const gr=g.createRadialGradient(x,y,0,x,y,r);
     gr.addColorStop(0,'rgba(255,255,255,.92)');gr.addColorStop(1,'rgba(255,255,255,0)');
     g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill();
    }
    // 遠山兩層
    for(const[base,amp,col]of[[h*.46,70,'#8fa891'],[h*.52,52,'#6f8a6a']]){
     g.fillStyle=col;g.beginPath();g.moveTo(0,base);
     for(let x=0;x<=w;x+=32)g.lineTo(x,base-Math.sin(x/90)*amp-rnd()*14);
     g.lineTo(w,h);g.lineTo(0,h);g.closePath();g.fill();
    }
    g.fillStyle='rgba(226,236,238,.55)';g.fillRect(0,h*.44,w,h*.10);
    // 兩側樓房
    const building=(x,y,ww,hh,tone)=>{
     g.fillStyle=tone;g.fillRect(x,y,ww,hh);
     g.fillStyle='rgba(40,44,46,.30)';
     for(let r=0;r<Math.floor(hh/26);r++)for(let c=0;c<Math.floor(ww/24);c++)
      g.fillRect(x+8+c*24,y+12+r*26,14,14);
     g.fillStyle='rgba(255,255,255,.14)';g.fillRect(x,y,ww,6);
    };
    building(-20,h*.30,190,h*.70,'#b6b2aa');
    building(150,h*.40,120,h*.60,'#a9a49b');
    building(w-210,h*.26,220,h*.74,'#b0aca4');
    building(w-90,h*.36,120,h*.64,'#a19c93');
    // 招牌
    const sign=(x,y,ww,hh,bg,fg,txt)=>{
     g.fillStyle=bg;g.fillRect(x,y,ww,hh);
     g.fillStyle=fg;g.font='700 '+Math.round(hh*.52)+'px '+CJ;g.textAlign='center';g.textBaseline='middle';
     g.fillText(txt,x+ww/2,y+hh/2+1);
    };
    sign(w-206,h*.30,96,34,'#b3362e','#f7d94e','新世紀');
    sign(w-206,h*.30+38,96,26,'#1f4f7a','#ffffff','網吧');
    sign(-14,h*.34,86,30,'#e8e2d2','#b3362e','辦證');
    // 路面：彩色塗裝下坡
    const road=g.createLinearGradient(0,h*.60,0,h);
    road.addColorStop(0,'#9c9890');road.addColorStop(1,'#7d7a72');
    g.fillStyle=road;g.beginPath();
    g.moveTo(w*.18,h*.60);g.lineTo(w*.82,h*.60);g.lineTo(w*1.06,h);g.lineTo(-w*.06,h);g.closePath();g.fill();
    for(let i=0;i<34;i++){
     const yy=h*.60+rnd()*h*.40,t=(yy-h*.60)/(h*.40);
     const half=(w*.32)*(1+t*.9);
     g.globalAlpha=.16+rnd()*.16;
     g.fillStyle=['#e8556d','#f2a63c','#4fa88a','#4a7fc0','#f0e04a'][i%5];
     g.beginPath();g.ellipse(w/2+(rnd()-.5)*half*1.2,yy,half*(.16+rnd()*.5),12+rnd()*22,0,0,7);g.fill();
    }
    g.globalAlpha=1;
    // 電線
    g.strokeStyle='rgba(38,36,32,.72)';g.lineWidth=3;
    for(let i=0;i<4;i++){
     const y0=90+i*26;
     g.beginPath();g.moveTo(0,y0);g.bezierCurveTo(w*.3,y0+40,w*.66,y0-26,w,y0+16);g.stroke();
    }
    g.fillStyle='rgba(16,14,12,.55)';
    for(let i=0;i<6;i++){const x=rnd()*w;g.fillRect(x,h*.56-8,5,h*.10);}
    // 底部壓暗，模擬窗框內側
    const vg=g.createLinearGradient(0,h*.72,0,h);
    vg.addColorStop(0,'rgba(24,22,18,0)');vg.addColorStop(1,'rgba(24,22,18,.32)');
    g.fillStyle=vg;g.fillRect(0,h*.72,w,h*.28);
   });
  }
  // 樹蔭光斑（投影用剪影貼圖）
  function txLeafGobo(){
   return tex(512,512,(g,w,h)=>{
    g.clearRect(0,0,w,h);
    g.fillStyle='#000000';
    for(let i=0;i<170;i++){
     const x=rnd()*w,y=rnd()*h;
     if(Math.hypot(x-w/2,y-h/2)>w*.52)continue;
     const a=rnd()*Math.PI,rz=1.6+rnd()*3.4;
     g.save();g.translate(x,y);g.rotate(a);
     g.beginPath();g.ellipse(0,0,7+rnd()*15,rz,0,0,7);g.fill();
     g.restore();
    }
   });
  }
  // 瓷磚牆裙
  function txTiles(){
   return tex(512,512,(g,w,h)=>{
    g.fillStyle=P.tile;g.fillRect(0,0,w,h);
    for(let i=0;i<900;i++){  // 釉面不勻
     const x=rnd()*w,y=rnd()*h,r=6+rnd()*26;
     const gr=g.createRadialGradient(x,y,0,x,y,r);
     gr.addColorStop(0,rnd()>.5?'rgba(214,210,198,.20)':'rgba(140,136,124,.16)');
     gr.addColorStop(1,'rgba(0,0,0,0)');
     g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill();
    }
    g.strokeStyle=P.tileGrout;g.lineWidth=3;
    for(let x=0;x<=w;x+=64){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke();}
    for(let y=0;y<=h;y+=64){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();}
    // 磚縫積灰：沿縫壓暗再疊斑點
    g.strokeStyle='rgba(112,106,94,.10)';g.lineWidth=4;
    for(let x=0;x<=w;x+=64){g.beginPath();g.moveTo(x+4,0);g.lineTo(x+4,h);g.stroke();}
    for(let y=0;y<=h;y+=64){g.beginPath();g.moveTo(0,y+4);g.lineTo(w,y+4);g.stroke();}
    for(let i=0;i<700;i++){g.fillStyle='rgba(150,146,134,.16)';g.fillRect(rnd()*w,rnd()*h,5,5);}
    // 缺角與細裂
    for(let i=0;i<12;i++){
     const x=rnd()*w,y=rnd()*h;
     g.fillStyle='rgba(122,116,104,.45)';
     g.beginPath();g.moveTo(x,y);g.lineTo(x+7+rnd()*13,y+2);g.lineTo(x+2,y+8+rnd()*13);g.closePath();g.fill();
    }
    g.strokeStyle='rgba(104,98,88,.32)';g.lineWidth=1.5;
    for(let i=0;i<14;i++){
     let x=rnd()*w,y=rnd()*h;g.beginPath();g.moveTo(x,y);
     for(let k=0;k<4;k++){x+=(rnd()-.5)*60;y+=(rnd()-.5)*60;g.lineTo(x,y);}
     g.stroke();
    }
   },[3,1.6]);
  }

  // ---------- 建造 ----------
  function buildGround(){
   const g=grp();
   const t=txConcrete();
   const floor=box(GX*2,0.24,5.2,RG(MTN(t,{normalStrength:1.05,roughRange:[.82,.99]}),'floor'),0,-.12,-.1,g);
   floor.receiveShadow=true;
   // 台階（三級，店面抬高 0.54）
   const ts=txTerrazzo();
   // 踏面是 4.4×0.34m 的長條面，BoxGeometry 的 UV 恆為 0..1，直接貼會被壓成木紋。
   // 因此踏面另用一張「按長寬比預先調好重複率」的貼圖鋪在頂面，色塊才不會被拉長。
   const tsT=txTerrazzo();tsT.repeat.set(4.2,.42);
   const treadMat=RG(MTN(tsT,{normalStrength:.45,roughRange:[.84,.96]}),'floor');
   const steps=[[-1.68,-2.02,.18],[-2.02,-2.36,.36],[-2.36,-2.70,.54]];
   for(const[z0,z1,hgt]of steps){
    const d=Math.abs(z0-z1);
    box(GX*2-.30,hgt,d,M('#b0aa9d',{roughness:.93}),0,hgt/2,(z0+z1)/2,g);
    if(Plane){
     const tr=new Mesh(new Plane(GX*2-.30,d),treadMat);
     tr.rotation.x=-Math.PI/2;tr.position.set(0,hgt+.006,(z0+z1)/2);
     tr.receiveShadow=true;tr.castShadow=false;g.add(tr);
    }
   }
   // 店內地板
   box(2.04,.12,2.6,RG(MTN(ts,{normalStrength:.7,roughRange:[.82,.96]}),'floor'),0,STORE_FY-.06,-4.0,g);
   // 樓梯：實心級
   for(let i=0;i<ST_N;i++){
    const hgt=(i+1)*ST_RISE;
    box(GX*2-.06,hgt,ST_TREAD,M('#b0aa9d',{roughness:.93}),0,hgt/2,ST_Z0+(i+.5)*ST_TREAD,g);
    if(Plane){
     const tr=new Mesh(new Plane(GX*2-.06,ST_TREAD),treadMat);
     tr.rotation.x=-Math.PI/2;tr.position.set(0,hgt+.006,ST_Z0+(i+.5)*ST_TREAD);
     tr.receiveShadow=true;tr.castShadow=false;g.add(tr);
    }
   }
   // 露台地板
   box(GX*2-.06,.22,Z_BACK-LAND_Z0,RG(MTN(ts,{normalStrength:.7,roughRange:[.82,.96]}),'floor'),0,LAND_Y-.11,(LAND_Z0+Z_BACK)/2,g);
   return g;
  }
  function buildWalls(){
   const g=grp();
   const tp=txPlaster(),tt=txTiles();
   // 牆裙長 9.4m、高 1.15m：把 UV 重複率換算成約 15×15cm 的方磚，否則會變成橫條壁板
   tt.repeat.set(7.8,1.0);
   for(const sx of [-1,1]){
    const wl=box(.26,5.6,Z_BACK-Z_FRONT,RG(MTN(tp,{normalStrength:1.05,roughRange:[.74,.98]}),'wall'),sx*(GX+.13),2.8,(Z_FRONT+Z_BACK)/2,g);
    wl.name=sx<0?'wallL':'wallR';
    // 牆裙
    const sk=box(.05,1.15,Z_BACK-Z_FRONT,RG(MTN(tt,{normalStrength:.55,roughRange:[.70,.96]}),'tile'),sx*(GX-.02),.58,(Z_FRONT+Z_BACK)/2,g);
    sk.receiveShadow=true;
    // 牆腳遮蔽帶：讓牆與地面交接處收暗，平面才有「貼著」的重量感
    aoStrip(Z_BACK-Z_FRONT,.62,sx*(GX-.012),0,(Z_FRONT+Z_BACK)/2,sx<0?Math.PI/2:-Math.PI/2);
   }
   // 露台後牆：開窗看街道
   const winL=-1.25,winR=1.25,winB=LAND_Y+.55,winT=LAND_Y+2.15;
   // 後牆：左、右、上、下四塊，中間開窗
   const wallTop=5.72;
   box(GX+winL,wallTop,.26,MTN(tp,{normalStrength:1.05,roughRange:[.74,.98]}),(-GX+winL)/2,wallTop/2,Z_BACK+.13,g);          // 窗左
   box(GX-winR,wallTop,.26,MTN(tp,{normalStrength:1.05,roughRange:[.74,.98]}),(GX+winR)/2,wallTop/2,Z_BACK+.13,g);          // 窗右
   box(winR-winL,wallTop-winT,.26,MTN(tp,{normalStrength:1.05,roughRange:[.74,.98]}),0,(winT+wallTop)/2,Z_BACK+.13,g);      // 窗上
   box(winR-winL,winB,.26,MTN(tp,{normalStrength:1.05,roughRange:[.74,.98]}),0,winB/2,Z_BACK+.13,g);                        // 窗下
   // 後牆牆腳遮蔽
   aoStrip(GX*2,.55,0,LAND_Y,Z_BACK-.012,Math.PI);
   // 窗框
   const mf=M('#8f8b7e',{roughness:.7});
   box(winR-winL+.08,.06,.30,mf,0,winT+.02,Z_BACK+.10,g);
   box(winR-winL+.08,.06,.30,mf,0,winB-.02,Z_BACK+.10,g);
   box(.06,winT-winB,.30,mf,winL-.02,(winT+winB)/2,Z_BACK+.10,g);
   box(.06,winT-winB,.30,mf,winR+.02,(winT+winB)/2,Z_BACK+.10,g);
   box(.04,winT-winB,.20,mf,0,(winT+winB)/2,Z_BACK+.10,g);
   // 窗外街景
   const sv=txStreetView();
   const bd=plane(3.6,2.7,new Mat({color:'#000000',emissive:'#ffffff',emissiveMap:sv,emissiveIntensity:1,roughness:1,side:2}),g);
   bd.position.set(0,winB+.55,Z_BACK+.9);bd.rotation.y=Math.PI;bd.name='backdrop';
   bd.receiveShadow=false;
   return g;
  }
  function buildStore(){
   const g=grp();
   const tw=txPosters(),ts=txSign(),ta=txAwning(),tv=txValance();
   // 立面：門洞 x[-1,1]，高 2.25
   const facade=RG(M(P.storeWall,{roughness:.95}),'wall');
   box(1.20,5.6,.24,facade,-1.60,2.80,Z_FRONT,g);
   box(1.20,5.6,.24,facade,1.60,2.80,Z_FRONT,g);
   box(2.00,3.35,.24,facade,0,3.925,Z_FRONT,g);
   // 二樓窗（灰玻璃＋窗框）
   for(const wx of [-1.55,1.55]){
    box(.86,1.02,.06,M('#5c6157',{roughness:.35,metalness:.2}),wx,4.55,Z_FRONT+.13,g);
    box(.90,.05,.09,M('#8d8779',{roughness:.7}),wx,5.08,Z_FRONT+.14,g);
    box(.90,.05,.09,M('#8d8779',{roughness:.7}),wx,4.02,Z_FRONT+.14,g);
    box(.05,1.06,.09,M('#8d8779',{roughness:.7}),wx-.44,4.55,Z_FRONT+.14,g);
    box(.05,1.06,.09,M('#8d8779',{roughness:.7}),wx+.44,4.55,Z_FRONT+.14,g);
   }
   // 門框
   const frame=M('#5f5a4e',{roughness:.7});
   box(2.10,.08,.30,frame,0,2.28,Z_FRONT,g);
   box(.08,2.30,.30,frame,-1.02,1.15,Z_FRONT,g);
   box(.08,2.30,.30,frame,1.02,1.15,Z_FRONT,g);
   // 店內（貨架照明不足時靠微弱自發光撐亮，模擬日光燈漫射）
   const inn=M(P.storeIn,{roughness:1,emissive:'#3b342a',emissiveIntensity:.55});
   box(2.10,3.2,.16,inn,0,1.6,Z_FRONT-2.55,g);
   box(.16,3.2,2.6,inn,-1.05,1.6,Z_FRONT-1.28,g);
   box(.16,3.2,2.6,inn,1.05,1.6,Z_FRONT-1.28,g);
   box(2.10,.14,2.6,inn,0,2.55,Z_FRONT-1.28,g);
   // 店內貨架＋彩色包裝
   for(const sy of [1.02,1.52,1.98]){
    box(1.86,.05,.34,M('#3a3129',{roughness:.9}),0,sy,Z_FRONT-2.28,g);
    for(let i=0;i<13;i++){
     const c=['#d0483a','#e8b33c','#3f7fb8','#d97fa0','#6fa86a','#f0e2c8'][i%6];
     box(.105,.20,.16,M(c,{roughness:.7}),-.86+i*.145,sy+.125,Z_FRONT-2.28,g);
    }
   }
   // 日光燈管
   box(1.20,.05,.09,new Mat({color:'#ffffff',emissive:P.lamp,emissiveIntensity:1.6,roughness:.5}),0,2.44,Z_FRONT-1.15,g);
   // 招牌
   const sign=plane(3.16,.78,new Mat({color:'#ffffff',map:ts,emissive:'#ffffff',emissiveMap:ts,emissiveIntensity:.38,roughness:.8,side:2}),g);
   sign.position.set(0,3.06,Z_FRONT+.16);sign.castShadow=false;sign.name='sign';
   // 遮陽棚（斜面＋荷葉邊）
   const aw=box(3.02,.06,.92,RG(MT(ta,{transparent:true,opacity:.94}),'fabric'),0,2.44,Z_FRONT+.45,g);
   aw.rotation.x=.12;aw.name='awning';
   const val=plane(3.02,.40,new Mat({color:'#ffffff',map:tv,transparent:true,alphaTest:.35,side:2,roughness:.9}),g);
   val.position.set(0,2.34,Z_FRONT+.90);val.castShadow=true;
   // 棚杆
   for(const sx of [-1,1])cyl(.020,.020,2.30,8,M('#9b9689',{metalness:.3,roughness:.5}),sx*1.40,1.15,Z_FRONT+.86,g);
   // 海報牆（門兩側）
   const pw=txPosters();
   const pl=plane(1.16,2.16,MT(pw),g);pl.position.set(-1.58,1.62,Z_FRONT+.14);
   const pr=plane(1.16,2.16,MT(pw),g);pr.position.set(1.58,1.62,Z_FRONT+.14);pr.scale.x=-1;
   // 「冷飲 遊戲」小燈箱
   const lampTex=tex(256,128,(gg,w,h)=>{
    gg.fillStyle='#b3362e';gg.fillRect(0,0,w,h);
    gg.fillStyle='#ffd83c';gg.font='700 46px '+CJ;gg.textAlign='center';
    gg.fillText('冷飲',w/2,52);gg.fillText('遊戲',w/2,104);
   });
   const lb=box(.52,.30,.06,new Mat({color:'#ffffff',map:lampTex,emissive:'#ffffff',emissiveMap:lampTex,emissiveIntensity:.5,roughness:.8}),1.62,1.02,Z_FRONT+.18,g);
   lb.castShadow=false;
   return g;
  }
  function buildPennants(){
   const g=grp();
   const sets=[['欢迎','特价','光临'],['特价','欢迎','特价']];
   const txts={
    '欢迎':txPennant('欢迎','#f7efdd','#b8352e'),
    '特价':txPennant('特价','#f7efdd','#b8352e'),
    '光临':txPennant('光临','#f7efdd','#b8352e')
   };
   for(let row=0;row<2;row++){
    const z=Z_FRONT+.34+row*.30,y=2.10-row*.04;
    strut(new V(-1.02,y,z),new V(1.02,y,z),.008,M('#4a453d'));
    const list=sets[row];
    for(let i=0;i<3;i++){
     const t=txts[list[i]];
     const m=plane(.17,.24,new Mat({color:'#ffffff',map:t,transparent:true,alphaTest:.35,side:2,roughness:.9}),g);
     m.position.set(-.62+i*.62,y-.14,z);
     m.rotation.z=(rnd()-.5)*.10;
     m.castShadow=true;
    }
   }
   return g;
  }
  function buildVending(){
   const g=grp();
   const t=txVending();
   const body=box(.96,1.86,.74,M(P.vending,{roughness:.55,metalness:.15}),-.46,STORE_FY+.93,Z_FRONT-1.05,g);
   body.receiveShadow=true;
   const face=plane(.90,1.78,new Mat({color:'#ffffff',map:t,emissive:'#ffffff',emissiveMap:t,emissiveIntensity:.30,roughness:.5}),g);
   face.position.set(-.46,STORE_FY+.93,Z_FRONT-1.05+.376);
   // 出貨口
   box(.62,.20,.04,M('#0d1116',{roughness:1}),-.46,STORE_FY+.20,Z_FRONT-1.05+.38,g);
   return g;
  }
  function buildCartons(){
   const g=grp();
   const a=RG(MT(txCarton('汽水',P.cartonA)),'paper'),b=RG(MT(txCarton('冰品',P.cartonB)),'paper'),c=RG(MT(txCarton('冰品',P.kraft)),'paper');
   const pile=[[1.46,.36,-2.28,0,a],[1.44,.70,-2.26,.08,b],[1.50,1.02,-2.30,-.06,c]];
   for(const[x,y,z,ry,m]of pile){
    const m2=box(.50,.34,.42,m,x,y,z,g);m2.rotation.y=ry;
   }
   blob(1.47,-2.28,.48,.55,0);
   return g;
  }
  function fern(x,y,z,scale,parent){
   const g=grp(parent);
   cyl(.24*scale,.17*scale,.30*scale,14,M(P.terracotta,{roughness:.95}),x,y+.15*scale,z,g);
   cyl(.27*scale,.27*scale,.045,14,M('#a86b52',{roughness:.95}),x,y+.02*scale,z,g);
   cyl(.235*scale,.235*scale,.10,14,M('#4c3d31',{roughness:1}),x,y+.27*scale,z,g);
   blob(x,z,.34*scale,.52,y);
   const n=13;
   for(let i=0;i<n;i++){
    const a=(i/n)*Math.PI*2+rnd()*.3;
    const tilt=.55+rnd()*.45,rad=.30*scale;
    const leafG=grp(g);
    leafG.position.set(x,y+.30*scale,z);
    leafG.rotation.y=a;
    const stem=box(.028*scale,rad*1.15*scale,.028*scale,M(P.fern,{roughness:.9}),0,rad*.55*scale,0,leafG);
    stem.rotation.x=tilt*.0;
    for(let k=0;k<5;k++){
     const t2=(k+.5)/5;
     const pin=box(.10*scale,.014*scale,.052*scale,M(k%2?P.fern:P.fernLit,{roughness:.92}),0,rad*1.05*t2*scale,0,leafG);
     pin.rotation.z=0;pin.rotation.x=.18;
     pin.position.x=Math.cos(tilt*1.4)*0;
     pin.scale.x=1.1-t2*.5;
    }
    leafG.rotation.z=-tilt*.55;
   }
   return g;
  }
  function palm(x,y,z,scale,parent){
   const g=grp(parent);
   cyl(.20*scale,.15*scale,.52*scale,12,M(P.potDark,{roughness:.95}),x,y+.26*scale,z,g);
   cyl(.23*scale,.23*scale,.05,12,M('#6d6152',{roughness:.95}),x,y+.02*scale,z,g);
   blob(x,z,.30*scale,.46,y);
   for(let i=0;i<9;i++){
    const a=(i/9)*Math.PI*2;
    const leaf=grp(g);
    leaf.position.set(x,y+.50*scale,z);
    leaf.rotation.y=a;leaf.rotation.z=-.35-rnd()*.35;
    const len=.72*scale;
    for(let k=0;k<3;k++){
     const seg=box(.085*scale,.02*scale,len/3.1,M(k===2?P.fernLit:P.palm,{roughness:.9}),0,0,0,leaf);
     seg.position.set(0,0,.20*scale+k*len/3.2);
     seg.rotation.x=.10+k*.12;
    }
   }
   return g;
  }
  function buildPlants(){
   const g=grp();
   fern(1.62,0,-1.35,1.15,g);
   fern(-1.74,0,-2.30,.85,g);
   palm(-1.80,0,2.15,1.05,g);
   palm(1.86,0,1.10,.75,g);
   return g;
  }
  function buildGraffiti(){
   const g=grp();
   const t=txGraffiti();
   const w=plane(3.4,2.3,RG(MTN(t,{normalStrength:.9}),'sign'),g);
   w.position.set(-GX+.13,2.05,4.15);w.rotation.y=Math.PI/2;w.name='graffiti';
   // 右牆：白瓷磚＋小貼紙
   const t2=txTiles();
   const r=plane(3.4,2.2,RG(MTN(t2,{normalStrength:.55}),'tile'),g);
   r.position.set(GX-.13,1.75,3.9);r.rotation.y=-Math.PI/2;
   return g;
  }
  function buildLattice(){
   const g=grp();g.name='lattice';
   const m=M('#726c5f',{roughness:.82});
   // 樓梯上方的遮雨格柵：抬到 4.55m，桿徑縮到 4cm，只鋪在樓梯段
   for(let i=0;i<6;i++)box(.04,.04,ST_N*ST_TREAD,m,-GX+.62+i*.62,4.55,ST_Z0+ST_N*ST_TREAD/2,g);
   for(let i=0;i<5;i++)box(GX*2-.5,.04,.04,m,0,4.55,ST_Z0+.38+i*.62,g);
   // 露台雨棚：薄的挑檐，抬高到 4.9m，只蓋住露台前半
   const awn=box(GX*2-.1,.07,1.55,M('#9c9282',{roughness:.9}),0,LAND_Y+3.36,6.05,g);
   awn.name='landingAwning';
   return g;
  }
  function buildLanding(){
   const g=grp();
   const y=LAND_Y;
   // 桌子
   const tc=txCloth();
   const top=box(1.10,.05,.82,RG(MT(tc),'fabric'),1.05,y+.74,6.05,g);
   top.receiveShadow=true;top.name='table';
   for(const[sx,sz]of[[-.46,-.34],[.46,-.34],[-.46,.34],[.46,.34]])
    box(.05,.72,.05,M(P.wood,{roughness:.85}),1.05+sx,y+.36,6.05+sz,g);
   // 桌布垂邊＋蕾絲
   const tl=txLace();
   const drape=[[1.05,y+.50,6.05-.43,1.14,.36,.03,0],[1.05,y+.50,6.05+.43,1.14,.36,.03,0],
     [1.05-.57,y+.50,6.05,.03,.36,.86,0],[1.05+.57,y+.50,6.05,.03,.36,.86,0]];
   for(const[x2,y2,z2,w2,h2,d2]of drape)box(w2,h2,d2,RG(MT(tc),'fabric'),x2,y2,z2,g);
   for(const[x2,z2,w2,ry]of [[1.05,6.05-.43,1.14,0],[1.05,6.05+.43,1.14,0],[1.05-.57,6.05,.86,Math.PI/2],[1.05+.57,6.05,.86,Math.PI/2]]){
    const m=plane(w2,.14,new Mat({color:'#ffffff',map:tl,transparent:true,alphaTest:.3,side:2,roughness:.9}),g);
    m.position.set(x2,y+.27,z2);m.rotation.y=ry;
   }
   // 玻璃杯（半杯水）
   const glass=cyl(.052,.046,.155,18,new Mat({color:'#cfe8e6',transparent:true,opacity:.42,roughness:.08,metalness:0}),1.44,y+.845,6.00,g);
   cyl(.048,.044,.085,18,new Mat({color:'#bfe0de',transparent:true,opacity:.55,roughness:.05}),1.44,y+.805,6.00,g);
   // 掌機
   const gb=box(.145,.028,.088,M('#cfccc0',{roughness:.6}),.78,y+.775,5.98,g);
   gb.rotation.y=-.18;
   box(.070,.006,.050,M('#3d4a3a',{roughness:.4,emissive:'#20301c',emissiveIntensity:.25}),.78,y+.790,5.97,g).rotation.y=-.18;
   box(.016,.010,.016,M('#8a2f38',{roughness:.5}),.845,y+.789,6.00,g);
   // 兩本漫畫
   const mag=txMagazine();
   for(let i=0;i<2;i++){
    const pages=box(.235,.014,.315,M('#f0e8d6',{roughness:.9}),.98+i*.008,y+.775+i*.016,5.90-i*.004,g);
    pages.rotation.y=.22+i*.04;
    const cover=plane(.225,.305,MT(mag),g);
    cover.position.set(.98+i*.008,y+.783+i*.016,5.90-i*.004);
    cover.rotation.x=-Math.PI/2;cover.rotation.z=-(.22+i*.04);
   }
   // 老式落地扇
   const fan=grp(g);
   fan.position.set(.10,y,6.12);fan.rotation.y=Math.PI-.14;
   cyl(.20,.24,.05,20,M(P.fanBase,{roughness:.7}),0,.025,0,fan);
   cyl(.035,.045,.60,12,M('#e6ded0',{roughness:.55}),0,.32,0,fan);
   cyl(.085,.085,.13,16,M('#e2d9c8',{roughness:.5,metalness:.15}),0,.66,0,fan);
   const blades=grp(fan);blades.position.set(0,.70,0);
   for(let i=0;i<3;i++){
    const b=box(.15,.012,.075,M('#f2eee2',{roughness:.55}),0,0,0,blades);
    b.position.set(Math.cos(i*2.09)*.085,0,Math.sin(i*2.09)*.085);
    b.rotation.y=-i*2.09;
   }
   fanBlade=blades;
   const gmat=new Mat({color:'#ffffff',map:txGrille(),transparent:true,alphaTest:.28,side:2,roughness:.6,metalness:.2});
   const grill=plane(.52,.52,gmat,fan);grill.position.set(0,.70,.045);
   const grill2=plane(.52,.52,gmat,fan);grill2.position.set(0,.70,-.045);grill2.rotation.y=Math.PI;
   // 扇罩外圈（實體環，讓側面也讀得出來）
   const ringM=M('#efe9dc',{roughness:.55,metalness:.2});
   cyl(.26,.26,.012,20,ringM,0,.70,.04,fan);
   cyl(.26,.26,.012,20,ringM,0,.70,-.04,fan);
   // 凳子＋小盆栽
   const stool=grp(g);stool.position.set(-1.36,y,6.20);
   box(.34,.03,.34,M(P.metal,{roughness:.6,metalness:.3}),0,.40,0,stool);
   for(const[sx,sz]of[[-.14,-.14],[.14,-.14],[-.14,.14],[.14,.14]])
    cyl(.014,.014,.40,8,M(P.metal,{roughness:.6,metalness:.3}),sx,.20,sz,stool);
   cyl(.13,.10,.20,14,M('#8a5a44',{roughness:.95}),0,.51,0,stool);
   cyl(.135,.135,.03,14,M('#a86b52',{roughness:.95}),0,.42,0,stool);
   for(let i=0;i<7;i++){
    const a=(i/7)*Math.PI*2;
    const lf=box(.05,.014,.20,M(P.fernLit,{roughness:.9}),0,.62,0,stool);
    lf.position.set(Math.cos(a)*.06,.62,Math.sin(a)*.06);
    lf.rotation.set(.5,a,0);
   }
   // 欄杆：露台對外敞開，只留一道矮欄杆（參考 frame_6 的陽台）
   const railM=M(P.railing,{metalness:.25,roughness:.55});
   box(GX*2-.2,.05,.06,railM,0,y+1.02,Z_BACK-.06,g);
   box(GX*2-.2,.04,.05,railM,0,y+.62,Z_BACK-.06,g);
   for(let i=0;i<9;i++)box(.04,1.05,.04,railM,-GX+.25+i*.5,y+.52,Z_BACK-.06,g);
   // 晾衣繩與衣物（左側露台）
   const lineM=M('#d8d2c2',{roughness:.9});
   strut(new V(-GX+.2,y+2.10,LAND_Z0+.35),new V(-GX+.2,y+2.14,Z_BACK-.15),.008,lineM);
   const clothColors=['#e5a6b8','#a8c6d8','#f0dfae','#c8d8b0'];
   for(let i=0;i<4;i++){
    const cw=.34+rnd()*.16,ch=.42+rnd()*.24;
    const cl=plane(cw,ch,M(clothColors[i],{roughness:.95,side:2}),g);
    cl.position.set(-GX+.22,y+2.08-ch/2,LAND_Z0+.5+i*.36);
    cl.rotation.y=Math.PI/2;
   }
   // 牆上的日曆（移到窗左側的實牆上）
   const cal=plane(.40,.55,MT(txCalendar()),g);
   cal.position.set(-1.62,y+1.70,Z_BACK-.06);cal.rotation.y=Math.PI;
   // 啤酒瓶（樓梯上，呼應 frame_27）
   for(const[x,z,yy]of[[-.9,3.35,.19+.0],[-.55,3.9,.38],[.7,4.5,.57]]){
    const b=grp(g);
    b.position.set(x,yy+ .0,z);
    const by=groundAt(x,z);
    b.position.y=by;
    cyl(.034,.034,.19,12,M(P.bottle,{roughness:.28,metalness:.05}),0,.095,0,b);
    cyl(.014,.034,.10,10,M(P.bottle,{roughness:.28}),0,.235,0,b);
    cyl(.016,.016,.02,8,M('#c9a13c',{metalness:.5,roughness:.35}),0,.29,0,b);
    cyl(.036,.036,.06,12,M('#f2ece0',{roughness:.8}),0,.11,0,b);
   }
   return g;
  }
  function buildCanopy(){
   const g=grp();
   const t=txLeafGobo();
   const m=plane(5.4,4.8,new Mat({color:'#ffffff',map:t,transparent:false,alphaTest:.5,side:0,roughness:1}),g);
   m.position.set(-.4,4.62,.9);m.rotation.x=-Math.PI/2;
   m.castShadow=true;m.receiveShadow=false;m.name='canopy';
   return g;
  }
  function buildFoliage(){
   const g=grp();g.name='foliage';
   const leafM=[M('#4a6b3a',{roughness:.92}),M('#5d8046',{roughness:.92}),M('#3c5730',{roughness:.95}),M('#6f8f4e',{roughness:.9})];
   const branch=M('#4a4034',{roughness:.95});
   // 右牆頂探出的樹枝（參考 frame_9 的強烈日影來源）
   for(let b=0;b<3;b++){
    const z0=-1.4+b*1.5;
    const st=strut(new V(GX-.15,4.15+b*.18,z0),new V(GX-1.5,3.55+b*.20,z0+.45),.035,branch);
    for(let i=0;i<16;i++){
     const t2=.25+rnd()*.75;
     const x=GX-.15-(1.35*t2)+ (rnd()-.5)*.5;
     const y=4.15+b*.18-.6*t2+(rnd()-.5)*.35;
     const z=z0+.45*t2+(rnd()-.5)*.7;
     const lf=box(.10+rnd()*.13,.016,.20+rnd()*.16,leafM[(i+b)%4],x,y,z,g);
     lf.rotation.set((rnd()-.5)*1.1,rnd()*3.14,(rnd()-.5)*1.1);
    }
   }
   // 左牆一小叢爬藤
   for(let i=0;i<14;i++){
    const lf=box(.09,.014,.17,leafM[i%4],-GX+.08+rnd()*.16,2.9+rnd()*1.2,-.6+rnd()*2.6,g);
    lf.rotation.set((rnd()-.5)*1.2,rnd()*3.14,(rnd()-.5)*1.2);
   }
   return g;
  }
  function buildWires(){
   const g=grp();
   const m=M(P.wire,{roughness:.9});
   strut(new V(-GX,3.9,Z_FRONT+.4),new V(GX,3.55,2.2),.012,m);
   strut(new V(-GX,4.15,Z_FRONT+.6),new V(GX,3.85,2.5),.012,m);
   strut(new V(-GX,3.55,2.4),new V(GX,3.95,4.6),.010,m);
   return g;
  }

  // ---------- 碰撞與地面 ----------
  function groundAt(x,z){
   if(z>ST_Z0){
    if(z>=LAND_Z0)return LAND_Y;
    const i=Math.min(ST_N-1,Math.floor((z-ST_Z0)/ST_TREAD));
    return (i+1)*ST_RISE;
   }
   if(z<=-2.36)return STORE_FY;
   if(z<=-2.02)return .36;
   if(z<=-1.68)return .18;
   return 0;
  }
  function blocked(x,z){
   const r=.24;
   if(x<-GX+r||x>GX-r)return true;
   if(z<Z_FRONT-2.5+r||z>Z_BACK-r)return true;
   if(z<Z_FRONT-.1&&Math.abs(x)>1.0-r)return true;   // 店內側牆
   for(const c of colliders){
    if(x>c.x0-r&&x<c.x1+r&&z>c.z0-r&&z<c.z1+r)return true;
   }
   return false;
  }
  function addCollider(x,z,w,d){
   colliders.push({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2});
  }

  // ---------- 相機／控制 ----------
  function updateCamera(){
   const ey=st.y+eyeE;
   const fx=Math.sin(st.yaw)*Math.cos(st.pitch),fy=Math.sin(st.pitch),fz=Math.cos(st.yaw)*Math.cos(st.pitch);
   s.camera.position.set(st.x,ey,st.z);
   s.camera.lookAt(st.x+fx,ey+fy,st.z+fz);
   if(s.controls&&s.controls.target)s.controls.target.copy(s.camera.position).add(new V(fx,fy,fz));
  }
  function step(dt){
   if(!active)return;
   dt=Math.max(.001,Math.min(.05,dt||.016));
   const f={x:Math.sin(st.yaw),z:Math.cos(st.yaw)},r2={x:Math.cos(st.yaw),z:-Math.sin(st.yaw)};
   let mx=0,mz=0;
   if(keys.has('w')){mx+=f.x;mz+=f.z;}
   if(keys.has('s')){mx-=f.x;mz-=f.z;}
   if(keys.has('d')){mx+=r2.x;mz+=r2.z;}
   if(keys.has('a')){mx-=r2.x;mz-=r2.z;}
   const len=Math.hypot(mx,mz);
   if(len>0){
    const sp=(keys.has('shift')?2.9:1.55)*dt;
    mx=mx/len*sp;mz=mz/len*sp;
    if(!blocked(st.x+mx,st.z))st.x+=mx;
    if(!blocked(st.x,st.z+mz))st.z+=mz;
   }
   const target=groundAt(st.x,st.z);
   st.y+=(target-st.y)*Math.min(1,dt*11);
   const t=performance.now()/1000;
   if(fanBlade)fanBlade.rotation.z=t*6.5;
   if(catRig&&catRig.update)catRig.update(t,false,0);
   updateCamera();
  }

  // ---------- 進出 ----------
  function build(){
   if(built&&root)return;
   root=new Group();root.name='place05';s.scene.add(root);
   buildGround();buildWalls();buildStore();buildPennants();buildVending();buildCartons();
   buildPlants();buildGraffiti();buildLattice();buildLanding();buildCanopy();buildFoliage();buildWires();
   // 貓：沿用角色模組的四足骨架，坐在第二級台階
   let c=null;
   try{
    const X=window.__game&&window.__game.explore;
    if(X&&X.characters&&X.characters.build)c=X.characters.build('cat');
    else if(window.JingjuCharacter&&window.JingjuCharacter.create)c=window.JingjuCharacter.create(s).build({kind:'cat'});
   }catch(e){c=null;}
   if(c){c.position.set(.44,.36,-2.02);c.rotation.y=.18;s.scene.add(c);cat=c;catRig=c.userData.rig||null;
    // 貓蹲在第二級台階上：接觸陰影要落在台階面（.36），不是地面
    try{blob(.44,-2.02,.32,.55,.36);}catch(e){}}
   // 碰撞：售貨機、紙箱、盆栽、桌子、風扇、凳子、店內貨架
   addCollider(-.46,Z_FRONT-1.05,.98,.78);
   addCollider(1.48,-2.28,.62,.54);
   addCollider(1.62,-1.35,.66,.66);
   addCollider(-1.74,-2.30,.60,.60);
   addCollider(-1.80,2.15,.62,.62);
   addCollider(1.86,1.10,.50,.50);
   addCollider(1.05,6.05,1.16,.90);
   addCollider(.16,6.16,.52,.52);
   addCollider(-1.36,6.20,.42,.42);
   addCollider(0,Z_FRONT-2.30,1.9,.36);
   built=true;
  }
  function tuneLights(){
   let sun=null,hemi=null,fill=null;
   s.scene.traverse(o=>{
    if(o.isDirectionalLight&&o.castShadow&&!sun)sun=o;
    else if(o.isDirectionalLight&&!o.castShadow&&!fill)fill=o;
    if(o.isHemisphereLight&&!hemi)hemi=o;
   });
   backup={sun:null,hemi:null,fill:null,exp:null};
   if(sun){
    backup.sun={p:sun.position.clone(),i:sun.intensity,c:sun.color.getHex(),r:sun.shadow.radius,
     l:sun.shadow.camera.left,rr:sun.shadow.camera.right,t:sun.shadow.camera.top,b:sun.shadow.camera.bottom,
     bias:sun.shadow.bias,nb:sun.shadow.normalBias};
    sun.position.set(6.2,9.0,4.6);
    // 夏末 2005 的日光：更強的單一主光、邊緣收硬，陰影統一偏青（提案第 1.3 節）
    sun.intensity=4.9;
    sun.color.setHex(0xffe9c2);
    sun.shadow.radius=.30;
    if('bias' in sun.shadow)sun.shadow.bias=-.00035;
    if('normalBias' in sun.shadow)sun.shadow.normalBias=.022;
    sun.shadow.camera.left=-7;sun.shadow.camera.right=7;sun.shadow.camera.top=9;sun.shadow.camera.bottom=-7;
    sun.shadow.camera.updateProjectionMatrix();
   }
   if(hemi){backup.hemi={s:hemi.color.getHex(),g:hemi.groundColor.getHex(),i:hemi.intensity};
    // 天光偏冷青、地面反彈偏暖橙，約為主光 1/4，光比拉開後立體感才出來
    hemi.color.setHex(0xc9d8db);hemi.groundColor.setHex(0xc9a882);hemi.intensity=1.02;}
   if(fill){backup.fill={p:fill.position.clone(),i:fill.intensity,c:fill.color.getHex()};
    fill.position.set(-4,2.4,-2);fill.intensity=.50;fill.color.setHex(0xc9d8db);}
   backup.exp=s.renderer.toneMappingExposure;
   s.renderer.toneMappingExposure=1.16;
  }
  function restoreLights(){
   if(!backup)return;
   let sun=null,hemi=null,fill=null;
   s.scene.traverse(o=>{
    if(o.isDirectionalLight&&o.castShadow&&!sun)sun=o;
    else if(o.isDirectionalLight&&!o.castShadow&&!fill)fill=o;
    if(o.isHemisphereLight&&!hemi)hemi=o;
   });
   if(sun&&backup.sun){
    const b=backup.sun;
    sun.position.copy(b.p);sun.intensity=b.i;sun.color.setHex(b.c);sun.shadow.radius=b.r;
    if(b.bias!==undefined&&'bias' in sun.shadow)sun.shadow.bias=b.bias;
    if(b.nb!==undefined&&'normalBias' in sun.shadow)sun.shadow.normalBias=b.nb;
    sun.shadow.camera.left=b.l;sun.shadow.camera.right=b.rr;sun.shadow.camera.top=b.t;sun.shadow.camera.bottom=b.b;
    sun.shadow.camera.updateProjectionMatrix();
   }
   if(hemi&&backup.hemi){hemi.color.setHex(backup.hemi.s);hemi.groundColor.setHex(backup.hemi.g);hemi.intensity=backup.hemi.i;}
   if(fill&&backup.fill){fill.position.copy(backup.fill.p);fill.intensity=backup.fill.i;fill.color.setHex(backup.fill.c);}
   if(backup.exp!=null)s.renderer.toneMappingExposure=backup.exp;
   backup=null;
  }
  function buildUI(){
   ui.innerHTML='<div class="p05-top"><b>2005 街區 · 便利店門口</b><span id="p05Room">巷口</span></div>'+
    '<div class="p05-hint">'+ENTER_HINT+'</div>'+
    '<div class="p05-pad"><button data-p="w">▲</button><button data-p="a">◀</button><button data-p="s">▼</button><button data-p="d">▶</button></div>'+
    '<button type="button" id="p05Exit">回工作室</button>';
   document.body.append(ui);
   ui.querySelectorAll('[data-p]').forEach(b=>{
    const k=b.dataset.p;
    b.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();keys.add(k);},{passive:false});
    for(const ev of ['pointerup','pointercancel','pointerleave'])b.addEventListener(ev,()=>keys.delete(k));
   });
   ui.querySelector('#p05Exit').onclick=()=>exit();
  }
  function enter(){
   if(active)return false;
   const X=window.__game&&window.__game.explore;
   if(X&&X.enabled&&X.exit)X.exit();
   build();
   root.visible=true;
   hidden=[];
   const hide=o=>{if(o&&o.visible){hidden.push(o);o.visible=false;}};
   hide(s.house&&s.house.root);
   for(const it of s.items||[])hide(it);
   for(const n of s.scene.children){
    if(n===root||n===cat)continue;
    if(n.isMesh&&n.visible&&n.geometry&&n.geometry.type==='PlaneGeometry')hide(n);
    // 設計工具的線框（選取框／地面網格）在實景裡不該出現
    if(n.isBoxHelper||n.isLine||n.isLineSegments||n.type==='BoxHelper'||n.type==='GridHelper')hide(n);
   }
   tuneLights();
   // IBL：把程序化等距柱狀全景接成 scene.environment。
   // 少了這層，金屬與玻璃只吃方向光，反射永遠像塑膠——這是往「掃描級寫實」最關鍵的一步。
   try{
    const GL=window.__game&&window.__game.gltf;
    if(GL&&GL.makeEnvironment){
     if(!envTex)envTex=GL.makeEnvironment({zenith:'#9fb9c6',horizon:'#F1E3C7',ground:'#B7B1A4',floor:'#23383A'});
     if(envTex){
      envBackup=s.scene.environment||null;
      s.scene.environment=envTex;
      // 強度要壓：一整片奶油色天空當漫射光會把牆面全部抬亮、sd 從 53 掉到 43，
      // 所以全域只給 0.38，金屬與玻璃另外用 envMapIntensity 提亮（見 boostEnv）。
      if('environmentIntensity' in s.scene)s.scene.environmentIntensity=.22;
      boostEnv(true);
     }
    }
   }catch(e){}
   camBackup={p:s.camera.position.clone(),t:s.controls?s.controls.target.clone():null,en:s.controls?s.controls.enabled:true,fov:s.camera.fov};
   s.camera.fov=58;s.camera.updateProjectionMatrix();
   if(s.controls){
    // app.js 的渲染迴圈每格都會呼叫 controls.update()（不受 enabled 影響），
    // 而設計視角的 minDistance=5 會把第一人稱相機沿視線硬拉回 5 米外，
    // 導致「店內／貼牆」視角全部變成後退後的畫面。進場時把夾取範圍放開。
    camBackup.ctrl={min:s.controls.minDistance,max:s.controls.maxDistance,damp:s.controls.enableDamping};
    if('minDistance' in s.controls)s.controls.minDistance=0;
    if('maxDistance' in s.controls)s.controls.maxDistance=Infinity;
    if('enableDamping' in s.controls)s.controls.enableDamping=false;
    s.controls.enabled=false;
   }
   st.x=0;st.z=2.30;st.yaw=Math.PI;st.pitch=-.02;st.y=groundAt(st.x,st.z);
   active=true;ui.hidden=false;document.body.classList.add('place05-active');
   updateCamera();
   return true;
  }
  function exit(){
   if(!active)return false;
   active=false;keys.clear();look=null;
   ui.hidden=true;document.body.classList.remove('place05-active');
   if(root)root.visible=false;
   if(cat)cat.visible=false;
   for(const o of hidden)o.visible=true;
   hidden=[];
   restoreLights();
   if(envBackup!==undefined){try{s.scene.environment=envBackup;boostEnv(false);}catch(e){}envBackup=undefined;}
   if(camBackup&&camBackup.fov!=null){s.camera.fov=camBackup.fov;s.camera.updateProjectionMatrix();}
   if(s.controls&&camBackup){
    if(camBackup.ctrl){
     if('minDistance' in s.controls)s.controls.minDistance=camBackup.ctrl.min;
     if('maxDistance' in s.controls)s.controls.maxDistance=camBackup.ctrl.max;
     if('enableDamping' in s.controls)s.controls.enableDamping=camBackup.ctrl.damp;
    }
    s.camera.position.copy(camBackup.p);
    if(camBackup.t)s.controls.target.copy(camBackup.t);
    s.controls.enabled=camBackup.en;
    s.controls.update&&s.controls.update();
   }
   camBackup=null;
   return true;
  }
  function toggle(){return active?exit():enter();}
  function state(){
   return{active,room:st.z>=LAND_Z0?'二樓露台':st.z<Z_FRONT?'店內':st.z>ST_Z0?'樓梯':'巷口',
    x:+st.x.toFixed(2),y:+st.y.toFixed(2),z:+st.z.toFixed(2),yaw:+st.yaw.toFixed(2),
    ground:+groundAt(st.x,st.z).toFixed(2),
    meshes:root?(()=>{let n=0;root.traverse(o=>{if(o.isMesh)n++;});return n;})():0,
    colliders:colliders.length,cat:!!cat,fan:!!fanBlade};
  }
  function teleport(where){
   const spots={alley:[0,1.60],steps:[0,-.55],store:[0,-3.15],stairs:[0,3.05],landing:[0.2,5.55],door:[0,-1.25]};
   const p=spots[where];if(!p)return false;
   st.x=p[0];st.z=p[1];st.y=groundAt(st.x,st.z);updateCamera();return true;
  }
  function setPos(x,z){
   if(!Number.isFinite(x)||!Number.isFinite(z))return false;
   st.x=x;st.z=z;st.y=groundAt(x,z);updateCamera();return true;
  }
  function lookAtPoint(x,y,z){
   st.yaw=Math.atan2(x-st.x,z-st.z);
   st.pitch=Math.atan2(y-(st.y+eyeE),Math.hypot(x-st.x,z-st.z));
   updateCamera();return true;
  }

  // ---------- 輸入 ----------
  buildUI();
  const canvas=s.renderer.domElement;
  canvas.addEventListener('pointerdown',e=>{
   if(!active)return;
   e.stopImmediatePropagation();e.preventDefault();
   look={id:e.pointerId,x:e.clientX,y:e.clientY};
   canvas.setPointerCapture(e.pointerId);
  },true);
  canvas.addEventListener('pointermove',e=>{
   if(!active||!look||look.id!==e.pointerId)return;
   e.stopImmediatePropagation();
   st.yaw+=(e.clientX-look.x)*.0055;
   st.pitch=Math.max(-.7,Math.min(.7,st.pitch-(e.clientY-look.y)*.0035));
   look.x=e.clientX;look.y=e.clientY;
  },true);
  const stopLook=e=>{if(look&&look.id===e.pointerId){e.stopImmediatePropagation();look=null;}};
  canvas.addEventListener('pointerup',stopLook,true);
  canvas.addEventListener('pointercancel',stopLook,true);
  window.addEventListener('keydown',e=>{
   if(!active)return;
   if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
   const k=e.key.toLowerCase();
   if(['w','a','s','d','shift','escape'].includes(k)){e.stopImmediatePropagation();e.preventDefault();}
   if(k==='escape'){exit();return;}
   keys.add(k);
  },true);
  window.addEventListener('keyup',e=>{if(!active)return;keys.delete(e.key.toLowerCase());},true);
  window.addEventListener('blur',()=>keys.clear());
  let lastT=performance.now();
  function frame(now){
   requestAnimationFrame(frame);
   const dt=(now-lastT)/1000;lastT=now;
   if(active&&!document.hidden)step(dt);
  }
  requestAnimationFrame(frame);

  function debug(){
   const cam=s.camera;
   const out={camera:[+cam.position.x.toFixed(2),+cam.position.y.toFixed(2),+cam.position.z.toFixed(2)],
    aspect:+cam.aspect.toFixed(2),fov:cam.fov,near:cam.near,far:cam.far,
    state:{x:st.x,y:st.y,z:st.z,yaw:+st.yaw.toFixed(2),pitch:+st.pitch.toFixed(2)}};
   const names=['sign','awning','backdrop','table','graffiti','wallL','wallR'];
   out.objects={};
   if(root){
    const v=new V();
    root.traverse(o=>{
     if(!o.isMesh||!o.name)return;
     o.getWorldPosition(v);
     out.objects[o.name]=[+v.x.toFixed(2),+v.y.toFixed(2),+v.z.toFixed(2)];
    });
   }
   if(cat){const v=new V();cat.getWorldPosition(v);out.cat=[+v.x.toFixed(2),+v.y.toFixed(2),+v.z.toFixed(2)];}
   return out;
  }
  return{enter,exit,toggle,state,teleport,setPos,lookAtPoint,groundAt,debug,get active(){return active;}};
 }
 // 掛載：等場景就緒後建立實例，並在右下角加一顆入口按鈕
 function install(tries){
  tries=tries||0;
  if(window.__game&&window.__game.place05)return;
  const s=window.__studio;
  if(!s||!s.house||!s.house.root){
   if(tries<24)setTimeout(()=>install(tries+1),250);
   return;
  }
  const inst=create({studio:s});
  if(!inst){
   if(tries<24)setTimeout(()=>install(tries+1),250);
   return;
  }
  window.__game=window.__game||{};
  window.__game.place05=inst;
  if(!document.getElementById('p05Open')){
   const btn=document.createElement('button');
   btn.id='p05Open';btn.type='button';btn.className='p05-open';
   btn.textContent='🏪 05 街區';
   btn.title='走進參考影片的便利店巷口：門頭、台階、貓、二樓露台與塗鴉樓梯';
   btn.onclick=()=>inst.enter();
   document.body.appendChild(btn);
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>install(0),140));
 else setTimeout(()=>install(0),140);

 window.JingjuPlace05={create,install};
})();
