(function(){
 'use strict';
 // 千禧年家具扩展：只在游戏版注册，不改动原编辑器入口与其存档。
 // v2：以旋转体、扫掠管、圆角盒、有机变形曲面与合并几何取代单纯立方体堆砌。
 // 页面把 three 打包成闭包，取不到全局 THREE；此处从现有物件反查基础构造子，
 // 其余曲面一律用 BufferGeometry 自行生成，零外部依赖、零网络请求。
 const s=window.__studio,R=window.JingjuGameRules;if(!s||!R)return;
 const $=id=>document.getElementById(id);
 const DEFS=window.JingjuY2KDefs||[];if(!DEFS.length)return;
 const KINDS=new Set(DEFS.map(d=>d.kind)),BY_KIND={};DEFS.forEach(d=>BY_KIND[d.kind]=d);
 const G={},origMake=s.makeFurniture,origAdd=s.add,THUMBS={};
 let counter=Date.now()%100000,toastTimer=null;
 s.items.forEach(o=>{if(Number.isInteger(o.userData.id))counter=Math.max(counter,o.userData.id);});
 function flash(text){const t=$('toast');if(!t)return;t.textContent=text;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2800);}
 function bufferGeoCtor(geo){
  let p=geo&&Object.getPrototypeOf(geo);
  while(p&&p!==Object.prototype){
   if(Object.prototype.hasOwnProperty.call(p,'setAttribute')&&Object.prototype.hasOwnProperty.call(p,'computeVertexNormals'))return p.constructor;
   p=Object.getPrototypeOf(p);
  }
  return null;
 }
 function gather(o){
  if(o.isMesh){
   if(!G.Mesh)G.Mesh=o.constructor;
   if(!G.Mat&&o.material&&!Array.isArray(o.material))G.Mat=o.material.constructor;
   const geo=o.geometry;
   if(geo){
    const t=geo.type;if(t&&!G[t])G[t]=geo.constructor;
    if(!G.BufferGeo)G.BufferGeo=bufferGeoCtor(geo);
    if(!G.Attr&&geo.attributes&&geo.attributes.position)G.Attr=geo.attributes.position.constructor;
   }
  }
  if(o.isPointLight&&!G.PointLight)G.PointLight=o.constructor;
  if(o.isHemisphereLight&&!G.HemiLight)G.HemiLight=o.constructor;
  if(o.isDirectionalLight&&!G.DirLight)G.DirLight=o.constructor;
 }
 s.scene.traverse(gather);
 for(const k of ['tropic-table','nanyang-cabinet','japan-lamp','bauhaus-chair','med-table','med-vases','tropic-lamp']){
  let tmp=null;try{tmp=origMake(k);if(tmp)tmp.traverse(gather);}catch(e){}finally{if(tmp)dispose(tmp);}
 }
 G.Group=s.house&&s.house.root?s.house.root.constructor:null;
 G.Scene=s.scene.constructor;G.Cam=s.camera.constructor;G.Color=s.scene.background?s.scene.background.constructor:null;
 if(!G.Mat||!G.Mesh||!G.BoxGeometry||!G.SphereGeometry||!G.CylinderGeometry||!G.Group||!G.Color||!G.BufferGeo||!G.Attr||!s.camera.position.constructor)return;
 function dispose(obj){const set=new Set();obj.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>set.add(m));});set.forEach(m=>m.dispose());}
 function mat(color,o={}){return new G.Mat(Object.assign({color,roughness:.35,metalness:.1},o));}
 function makeGeo(pos,idx,uv){
  const g=new G.BufferGeo();
  g.setAttribute('position',new G.Attr(new Float32Array(pos),3));
  if(uv&&uv.length)g.setAttribute('uv',new G.Attr(new Float32Array(uv),2));
  if(idx&&idx.length)g.setIndex(idx);
  g.computeVertexNormals();g.computeBoundingSphere();g.userData.jingjuCustom=true;return g;
 }
 function mesh(geo,m,x,y,z,p){
  const o=new G.Mesh(geo,m);
  if(geo.userData&&geo.userData.jingjuCustom&&m.side===0){m.side=2;m.needsUpdate=true;}
  o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;p.add(o);return o;
 }
 const V=s.camera.position.constructor;
 const P=(n,fn)=>{const a=[];for(let i=0;i<=n;i++)a.push(fn(i/n));return a;};
 // 圆角盒：细分盒体顶点投影到倒角球面，并写入解析法线，避免硬边。
 function roundedBoxGeo(w,h,d,r,seg=4){
  const geo=new G.BoxGeometry(w,h,d,seg,seg,seg),pos=geo.attributes.position,arr=pos.array;
  const hx=Math.max(0,w/2-r),hy=Math.max(0,h/2-r),hz=Math.max(0,d/2-r),nrm=new Float32Array(arr.length);
  for(let i=0;i<arr.length;i+=3){
   const x=arr[i],y=arr[i+1],z=arr[i+2];
   const ix=Math.max(-hx,Math.min(hx,x)),iy=Math.max(-hy,Math.min(hy,y)),iz=Math.max(-hz,Math.min(hz,z));
   let nx=x-ix,ny=y-iy,nz=z-iz;const len=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
   nx=nx/len*r;ny=ny/len*r;nz=nz/len*r;
   arr[i]=ix+nx;arr[i+1]=iy+ny;arr[i+2]=iz+nz;
   nrm[i]=nx/r;nrm[i+1]=ny/r;nrm[i+2]=nz/r;
  }
  pos.needsUpdate=true;geo.setAttribute('normal',new G.Attr(nrm,3));geo.userData.jingjuRounded=true;return geo;
 }
 function box(w,h,d,m,x,y,z,p,r){const geo=r?roundedBoxGeo(w,h,d,r):new G.BoxGeometry(w,h,d);return mesh(geo,m,x,y,z,p);}
 function cyl(rt,rb,h,m,x,y,z,p,n=24){return mesh(new G.CylinderGeometry(rt,rb,h,n),m,x,y,z,p);}
 function ball(r,m,x,y,z,p,sx=1,sy=1,sz=1){const o=mesh(new G.SphereGeometry(r,20,14),m,x,y,z,p);o.scale.set(sx,sy,sz);return o;}
 // 有机变形球：球面顶点按正弦扰动，用于云朵、软包、蜡油。
 function blob(r,m,x,y,z,p,sx=1,sy=1,sz=1,wave=0,seed=0){
  const geo=new G.SphereGeometry(r,20,14);
  if(wave){
   const a=geo.attributes.position.array;
   for(let i=0;i<a.length;i+=3){
    const f=1+wave*(Math.sin(a[i]*7.3+seed)*Math.sin(a[i+1]*6.1+seed*1.7)*Math.cos(a[i+2]*5.7+seed*.6));
    a[i]*=f;a[i+1]*=f;a[i+2]*=f;
   }
   geo.computeVertexNormals();
  }
  geo.userData.jingjuBlob=true;
  const o=mesh(geo,m,x,y,z,p);o.scale.set(sx,sy,sz);return o;
 }
 // 旋转体：profile 为 [[半径,高度],...]，可指定起止角做出开口壳体。
 function lathe(profile,m,x,y,z,p,seg=28,a0=0,a1=Math.PI*2){
  const pos=[],uv=[],idx=[],n=profile.length;
  for(let i=0;i<=seg;i++){
   const a=a0+i/seg*(a1-a0),sa=Math.sin(a),ca=Math.cos(a);
   for(let j=0;j<n;j++){
    const r=Math.max(0,profile[j][0]),yy=profile[j][1];
    pos.push(r*sa,yy,r*ca);uv.push(i/seg,j/Math.max(1,n-1));
   }
  }
  for(let i=0;i<seg;i++)for(let j=0;j<n-1;j++){
   const a=i*n+j,b=a+n,c=a+1,d=a+n+1;idx.push(a,b,c,c,b,d);
  }
  return mesh(makeGeo(pos,idx,uv),m,x,y,z,p);
 }
 // 扫掠管：沿折线/曲线生成连续圆管，用平行传输帧避免扭转。
 function tube(points,r,m,p,radial=8){
  const pts=points.map(a=>Array.isArray(a)?new V(a[0],a[1],a[2]):a),pos=[],uv=[],idx=[];
  let prevN=null;
  for(let i=0;i<pts.length;i++){
   const prev=pts[Math.max(0,i-1)],next=pts[Math.min(pts.length-1,i+1)];
   const t=new V().subVectors(next,prev);if(t.lengthSq()<1e-9)t.set(0,1,0);t.normalize();
   let n;
   if(!prevN){const ref=Math.abs(t.y)<.9?new V(0,1,0):new V(1,0,0);n=new V().crossVectors(t,ref).normalize();}
   else{
    n=prevN.clone().addScaledVector(t,-prevN.dot(t));
    if(n.lengthSq()<1e-6){const ref=Math.abs(t.y)<.9?new V(0,1,0):new V(1,0,0);n=new V().crossVectors(t,ref);}
    n.normalize();
   }
   const b=new V().crossVectors(t,n).normalize();prevN=n;
   for(let k=0;k<=radial;k++){
    const a=k/radial*Math.PI*2,sn=Math.sin(a),cs=Math.cos(a);
    const v=pts[i].clone().addScaledVector(n,cs*r).addScaledVector(b,sn*r);
    pos.push(v.x,v.y,v.z);uv.push(i/Math.max(1,pts.length-1),k/radial);
   }
  }
  for(let i=0;i<pts.length-1;i++)for(let k=0;k<radial;k++){
   const a=i*(radial+1)+k,b=a+radial+1,c=a+1,d=a+radial+2;idx.push(a,b,c,c,b,d);
  }
  return mesh(makeGeo(pos,idx,uv),m,0,0,0,p);
 }
 // 环面（标准参数化）；默认旋转成水平环，rx=0 为竖直环。
 function torus(r,t,m,x,y,z,p,rx=Math.PI/2,seg=40,radial=8){
  const pos=[],uv=[],idx=[];
  for(let i=0;i<=seg;i++){
   const a=i/seg*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
   for(let k=0;k<=radial;k++){
    const b=k/radial*Math.PI*2,cb=Math.cos(b),sb=Math.sin(b);
    pos.push((r+t*cb)*ca,(r+t*cb)*sa,t*sb);uv.push(i/seg,k/radial);
   }
  }
  for(let i=0;i<seg;i++)for(let k=0;k<radial;k++){
   const a=i*(radial+1)+k,b=a+radial+1;idx.push(a,b,a+1,a+1,b,b+1);
  }
  const o=mesh(makeGeo(pos,idx,uv),m,x,y,z,p);o.rotation.x=rx;return o;
 }
 // 水平环形平面
 function ring(rIn,rOut,m,x,y,z,p,seg=36){
  const pos=[],uv=[],idx=[];
  for(let i=0;i<=seg;i++){
   const a=i/seg*Math.PI*2,sa=Math.sin(a),ca=Math.cos(a);
   pos.push(rIn*sa,0,rIn*ca,rOut*sa,0,rOut*ca);uv.push(0,i/seg,1,i/seg);
  }
  for(let i=0;i<seg;i++){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
  return mesh(makeGeo(pos,idx,uv),m,x,y,z,p);
 }
 // 水平星形平面
 function star(rOut,rIn,tips,m,x,y,z,p){
  const pos=[0,0,0],uv=[.5,.5],idx=[],n=tips*2;
  for(let i=0;i<=n;i++){
   const a=i/n*Math.PI*2,r=i%2?rIn:rOut;
   pos.push(r*Math.sin(a),0,r*Math.cos(a));uv.push(.5+.5*Math.sin(a),.5+.5*Math.cos(a));
  }
  for(let i=1;i<=n;i++)idx.push(0,i,i+1);
  return mesh(makeGeo(pos,idx,uv),m,x,y,z,p);
 }
 // 把大量小球合并进单一几何（珠帘、键粒、扬声器孔）
 function mergedSpheres(list,m,p,seg=10,rings=7){
  const pos=[],uv=[],idx=[];
  for(const it of list){
   const base=pos.length/3,gx=it.p[0],gy=it.p[1],gz=it.p[2],r=it.r||1,sx=it.sx||1,sy=it.sy||1,sz=it.sz||1;
   for(let j=0;j<=rings;j++){
    const v=j/rings*Math.PI,sv=Math.sin(v),cv=Math.cos(v);
    for(let i=0;i<=seg;i++){
     const u=i/seg*Math.PI*2,su=Math.sin(u),cu=Math.cos(u);
     pos.push(gx+r*sx*sv*su,gy+r*sy*cv,gz+r*sz*sv*cu);uv.push(i/seg,j/rings);
    }
   }
   for(let j=0;j<rings;j++)for(let i=0;i<seg;i++){
    const a=base+j*(seg+1)+i,b=a+seg+1;idx.push(a,b,a+1,a+1,b,b+1);
   }
  }
  return mesh(makeGeo(pos,idx,uv),m,0,0,0,p);
 }
 function rod(a,b,r,m,p){const A=new V(a[0],a[1],a[2]),B=new V(b[0],b[1],b[2]);const dir=new V().subVectors(B,A);const o=mesh(new G.CylinderGeometry(r,r,dir.length(),8),m,0,0,0,p);o.position.copy(A).add(B).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new V(0,1,0),dir.normalize());return o;}
 function light(g,color,intensity,pos,dist){if(!G.PointLight)return;const l=new G.PointLight(color,intensity,dist||5,1.7);l.position.set(pos[0],pos[1],pos[2]);l.userData.fixture=true;l.userData.baseIntensity=intensity;g.add(l);g.userData.fixtureLight=l;}

 const BUILD={
  // 1 · 泡泡云朵沙发：圆角镀铬底座 + 有机软包 + 弯管脚 + 缝线滚边
  'y2k-cloud-sofa':(g,main)=>{
   const chrome=mat('#dfeaf4',{metalness:.82,roughness:.16}),foam=mat('#fff6fb',{roughness:.86}),seam=mat('#ffc2e2',{roughness:.5}),ice=mat('#bfeaff',{metalness:.35,roughness:.2});
   box(2.16,.16,.82,chrome,0,.23,0,g,.07);
   box(2.06,.06,.74,mat('#c9d9e8',{metalness:.7,roughness:.2}),0,.32,0,g,.03);
   tube(P(28,t=>{const a=t*Math.PI*2;return [Math.cos(a)*1.05,.16,Math.sin(a)*.38];}),.014,chrome,g,6);
   [-.7,0,.7].forEach((x,i)=>{
    blob(.36,foam,x,.43,.07,g,1,.44,1,.055,i*1.7);
    tube(P(20,t=>{const a=t*Math.PI*2;return [x+Math.cos(a)*.33,.52,Math.sin(a)*.29];}),.008,seam,g,6);
   });
   box(2.1,.44,.2,main,0,.69,-.34,g,.1);
   [-.7,0,.7].forEach((x,i)=>blob(.29,foam,x,.75,-.2,g,1,.92,.62,.05,i*2.3));
   tube(P(16,t=>[-1+t*2,.92,-.34]),.012,seam,g,6);
   [-1,1].forEach(x=>{
    blob(.2,foam,x,.57,.02,g,.75,1.35,1.75,.06,x);
    tube([[x,.3,-.34],[x,.5,-.36],[x,.82,-.3],[x,.86,.12],[x,.6,.36]],.018,chrome,g,8);
   });
   [[-.88,-.3],[-.88,.3],[.88,-.3],[.88,.3]].forEach(v=>{
    tube([[v[0]*.95,.02,v[1]*.82],[v[0]*.95,.1,v[1]*.82],[v[0],.2,v[1]]],.02,chrome,g,8);
    cyl(.055,.065,.025,chrome,v[0]*.95,.012,v[1]*.82,g,12);
   });
   ball(.17,ice,.6,.85,-.12,g,1,.55,1);
   ball(.13,mat('#ffe6f4',{roughness:.8}),-.58,.83,-.1,g,1,.6,1);
   ring(.09,.14,mat('#ffffff',{transparent:true,opacity:.5,side:2}),.6,.98,-.12,g,20);
  },
  // 2 · 透明泡泡椅：车削 C 形亚克力壳 + 织物内胆 + 三星脚底座
  'y2k-bubble-chair':(g,main)=>{
   const shell=mat(main.color.getHex(),{transparent:true,opacity:.34,metalness:.22,roughness:.05,side:2,depthWrite:false});
   const chrome=mat('#dbeaf2',{metalness:.82,roughness:.13}),cushion=mat('#fff0f8',{roughness:.88}),pink=mat('#ffb8d8',{roughness:.6});
   const prof=[[0,.42],[.30,.43],[.47,.52],[.57,.70],[.60,.90],[.55,1.06],[.40,1.16],[.20,1.20],[0,1.21]];
   lathe(prof,shell,0,0,0,g,40,.26*Math.PI,1.74*Math.PI);
   [.26*Math.PI,1.74*Math.PI].forEach(a=>tube(prof.map(v=>[v[0]*Math.sin(a),v[1],v[0]*Math.cos(a)]),.016,chrome,g,8));
   blob(.44,cushion,0,.5,.05,g,1,.3,1,.05,3);
   blob(.34,cushion,0,.78,-.24,g,1,.75,.6,.06,5);
   ball(.13,pink,.28,.66,.06,g,1,.6,1);
   tube([[0,1.21,0],[0,1.34,0]],.01,chrome,g,6);
   torus(.05,.012,chrome,0,1.37,0,g,0,20);
   lathe([[0,.02],[.24,.02],[.26,.05],[.20,.09],[.10,.12],[0,.12]],chrome,0,0,0,g,28);
   for(let i=0;i<3;i++){
    const a=i*Math.PI*2/3,c=Math.cos(a),si=Math.sin(a);
    tube([[0,.12,0],[c*.14,.16,si*.14],[c*.38,.34,si*.38],[c*.46,.46,si*.46]],.017,chrome,g,8);
    ball(.035,chrome,c*.46,.46,si*.46,g);
   }
   torus(.44,.012,chrome,0,.44,0,g);
   for(let i=0;i<6;i++){const a=(.35+i*.22)*Math.PI;ball(.014,chrome,Math.sin(a)*.58,.72+(i%2)*.24,Math.cos(a)*.58,g);}
  },
  // 3 · 云朵茶几：融合云片桌面 + 收腰车削柱 + 桌面小摆件
  'y2k-cloud-table':(g,main)=>{
   const chrome=mat('#dbeaf2',{metalness:.85,roughness:.13}),top=mat(main.color.getHex(),{roughness:.22,metalness:.08});
   const glass=mat('#eaf9ff',{transparent:true,opacity:.5,metalness:.1,roughness:.05,side:2});
   const puffs=[[0,0,.36],[-.33,.05,.27],[.33,.05,.27],[-.15,-.25,.24],[.18,-.24,.25],[0,.27,.25],[-.3,.24,.2],[.3,.23,.2]];
   puffs.forEach((v,i)=>blob(v[2],top,v[0],.47,v[1],g,1,.34,1,.05,i));
   puffs.slice(0,5).forEach((v,i)=>blob(v[2]*1.03,glass,v[0],.445,v[1],g,1,.2,1,.04,i+2));
   lathe([[0,.02],[.28,.02],[.31,.05],[.22,.14],[.12,.26],[.10,.38],[.16,.44],[0,.45]],chrome,0,0,0,g,32);
   torus(.3,.012,chrome,0,.05,0,g);
   lathe([[0,.52],[.07,.52],[.09,.58],[.05,.66],[.06,.68],[0,.68]],mat('#ffd6ec',{roughness:.25,metalness:.15}),0,0,-.02,g,20);
   ball(.05,mat('#a8e8f4',{metalness:.3,roughness:.1,emissive:new G.Color('#6fd8ec'),emissiveIntensity:.3}),0,.72,-.02,g);
   ring(.2,.32,mat('#ffffff',{transparent:true,opacity:.35,side:2}),0,.014,0,g,28);
  },
  // 4 · 镜面铬色边柜：圆角柜体 + 拉丝门板 + 弧形拉手 + 锥形脚（保留开合互动）
  'y2k-chrome-cabinet':(g,main)=>{
   const chrome=mat(main.color.getHex(),{metalness:.88,roughness:.11}),dark=mat('#3a4a58',{metalness:.5,roughness:.2});
   const doorMat=mat('#eef8ff',{metalness:.7,roughness:.14}),trim=mat('#ffffff',{metalness:.95,roughness:.05});
   box(1.5,.7,.5,chrome,0,.5,0,g,.05);
   box(1.56,.045,.54,dark,0,.875,0,g,.02);
   tube([[-.78,.89,-.27],[-.78,.89,.27],[.78,.89,.27],[.78,.89,-.27],[-.78,.89,-.27]],.012,trim,g,6);
   [-.37,.37].forEach(x=>{
    const door=box(.68,.56,.035,doorMat,x,.5,.262,g,.02);door.userData.questFront=true;
    for(let i=0;i<9;i++){const yy=-.24+i*.06;tube([[-.28,yy,.02],[.28,yy,.02]],.0035,trim,door,4);}
    tube([[-.055,-.02,.03],[-.075,.02,.07],[-.055,.06,.03]],.012,chrome,door,8);
    ball(.02,chrome,-.29,.24,.02,door);ball(.02,chrome,-.29,-.24,.02,door);
   });
   [-.75,.75].forEach(x=>{for(let i=0;i<5;i++)cyl(.02,.02,.006,dark,x,.35+i*.09,.255,g,10).rotation.x=Math.PI/2;});
   [[-.62,-.19],[-.62,.19],[.62,-.19],[.62,.19]].forEach(v=>lathe([[0,0],[.055,0],[.048,.04],[.03,.11],[.022,.14],[0,.14]],chrome,v[0],0,v[1],g,14));
   lathe([[0,.9],[.06,.9],[.08,.97],[.04,1.04],[.05,1.06],[0,1.06]],mat('#c8e8ff',{metalness:.3,roughness:.12}),-.5,0,.04,g,18);
   ball(.09,mat('#a8e8f4',{metalness:.4,roughness:.12,emissive:new G.Color('#6fd8ec'),emissiveIntensity:.24}),.5,.99,.05,g);
   torus(.11,.01,trim,.5,.99,.05,g);
   ring(.06,.13,mat('#ffffff',{transparent:true,opacity:.4,side:2}),.5,.905,.05,g,24);
  },
  // 5 · 熔岩灯：经典玻璃瓶车削轮廓 + 变形蜡油 + 金属顶盖
  'y2k-lava-lamp':(g,main)=>{
   const base=mat('#dbe6ee',{metalness:.72,roughness:.2}),glass=mat('#e6f6ff',{transparent:true,opacity:.34,metalness:.12,roughness:.05,side:2,depthWrite:false});
   const wax=mat(main.color.getHex(),{emissive:new G.Color('#ff4fa8'),emissiveIntensity:.45,roughness:.3});
   lathe([[0,0],[.16,0],[.19,.02],[.19,.06],[.14,.09],[.10,.2],[.09,.3],[0,.3]],base,0,0,0,g,30);
   torus(.19,.012,base,0,.055,0,g);
   lathe([[0,.3],[.09,.3],[.13,.36],[.15,.5],[.13,.72],[.10,.88],[.07,.96],[.08,.98],[0,.98]],glass,0,0,0,g,32);
   cyl(.028,.028,.5,mat('#ffd6ee',{emissive:new G.Color('#ff8ac8'),emissiveIntensity:.5,transparent:true,opacity:.6}),0,.62,0,g,12);
   blob(.12,wax,0,.4,0,g,1,.35,1,.08,1);
   blob(.075,wax,0,.55,0,g,1,1.25,1,.1,2);
   blob(.09,wax,.015,.73,0,g,1,.9,1,.12,3);
   blob(.055,wax,-.01,.88,0,g,1,1.1,1,.1,4);
   lathe([[0,.96],[.08,.96],[.09,1],[.06,1.04],[0,1.04]],base,0,0,0,g,24);
   for(let i=0;i<8;i++){const a=i*Math.PI/4;ball(.012,base,Math.cos(a)*.16,.12,Math.sin(a)*.16,g);}
   ring(.1,.2,mat('#ffffff',{transparent:true,opacity:.28,side:2}),0,.015,0,g,24);
   light(g,'#ff9ed2',1.35,[0,.7,0],4.6);
  },
  // 6 · 霓虹造型灯：车削底座 + 心形霓虹管（含玻璃晕）+ 光环
  'y2k-neon-lamp':(g,main)=>{
   const chrome=mat('#e4eef6',{metalness:.84,roughness:.13});
   const glow=mat(main.color.getHex(),{metalness:.2,roughness:.18,emissive:new G.Color(main.color.getHex()),emissiveIntensity:.8});
   const halo=mat('#ffffff',{transparent:true,opacity:.22,side:2,depthWrite:false,emissive:new G.Color('#ff9ada'),emissiveIntensity:.3});
   lathe([[0,0],[.2,0],[.22,.02],[.22,.05],[.16,.08],[.09,.12],[0,.12]],chrome,0,0,0,g,28);
   torus(.2,.012,chrome,0,.045,0,g);
   tube([[0,.1,0],[.01,.4,0],[.02,.75,0],[0,1.02,0]],.018,chrome,g,8);
   const heart=P(64,t=>{const a=t*Math.PI*2,x=16*Math.pow(Math.sin(a),3),y=13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a);return [x*.018,1.24+y*.018,0];});
   tube(heart,.026,glow,g,8);tube(heart,.05,halo,g,8);
   torus(.34,.012,mat('#ffd0ec',{emissive:new G.Color('#ff9ada'),emissiveIntensity:.5}),0,1.22,0,g,0,40);
   for(let i=0;i<8;i++){const a=i*Math.PI/4;ball(.026,glow,Math.cos(a)*.34,1.22+Math.sin(a)*.34,0,g);}
   ball(.07,glow,0,1.24,0,g,1.3,1.3,1.3);
   ring(.12,.26,mat('#ffffff',{transparent:true,opacity:.3,side:2}),0,.014,0,g,28);
   light(g,'#ff8ada',1.25,[0,1.2,0],4.4);
  },
  // 7 · 复古一体机：蛋形半透明背壳 + 屏幕/桌面 + 碗形底座 + 键盘鼠标
  'y2k-imac':(g,main)=>{
   const shell=mat(main.color.getHex(),{transparent:true,opacity:.78,metalness:.14,roughness:.16,side:2});
   const white=mat('#f3fbfd',{roughness:.5}),dark=mat('#244a63',{roughness:.22});
   const ui=mat('#8fe8d0',{emissive:new G.Color('#4fd0b0'),emissiveIntensity:.35,roughness:.4});
   blob(.38,shell,0,.6,-.03,g,.86,.95,.68,.02,7);
   box(.62,.54,.035,white,0,.6,.22,g,.03);
   box(.5,.4,.012,mat('#1b3f55',{metalness:.1,roughness:.1}),0,.64,.243,g,.02);
   box(.46,.36,.006,mat('#2f6f8a',{roughness:.3,emissive:new G.Color('#1d5a76'),emissiveIntensity:.18}),0,.64,.251,g,.015);
   box(.16,.12,.004,ui,-.12,.7,.256,g,.008);
   box(.1,.06,.004,mat('#ffd6ec',{roughness:.5}),.12,.72,.256,g,.006);
   ball(.03,mat('#ffe27a',{emissive:new G.Color('#ffc94a'),emissiveIntensity:.4}),.1,.58,.258,g,1,1,.3);
   tube([[-.2,.49,.258],[-.05,.8,.258]],.006,mat('#ffffff',{transparent:true,opacity:.35,side:2}),g,4);
   box(.5,.09,.03,white,0,.36,.235,g,.015);
   box(.16,.008,.004,dark,.14,.36,.252,g,.002);
   ball(.018,mat('#7dffb0',{emissive:new G.Color('#38e88a'),emissiveIntensity:.6}),.2,.36,.252,g,1,1,.4);
   tube([[-.24,.84,-.2],[-.26,.96,-.22],[0,1,-.26],[.26,.96,-.22],[.24,.84,-.2]],.022,shell,g,8);
   lathe([[0,.02],[.16,.02],[.17,.05],[.13,.09],[.07,.12],[.06,.2],[0,.2]],white,0,0,0,g,28);
   cyl(.05,.06,.12,white,0,.24,0,g,16);
   box(.46,.02,.16,white,0,.025,.34,g,.012);
   const keys=[];for(let r=0;r<3;r++)for(let c=0;c<11;c++)keys.push({p:[-.19+c*.038,.04,.29+r*.04],r:.014,sy:.35});
   mergedSpheres(keys,mat('#dbe9f0',{roughness:.6}),g,8,5);
   box(.18,.008,.028,mat('#c7dbe6',{roughness:.6}),0,.042,.42,g,.004);
   blob(.035,white,.3,.03,.34,g,1,.55,1.4,.02,2);
   tube([[.3,.04,.34],[.34,.03,.28],[.3,.02,.22]],.004,dark,g,5);
   [-.06,.06].forEach(x=>cyl(.012,.012,.008,dark,x,.34,.255,g,10).rotation.x=Math.PI/2);
  },
  // 8 · 迪斯科球：上百片镜面瓦片合并为单一几何 + 吊链 + 车削底座
  'y2k-disco':(g,main)=>{
   const chrome=mat(main.color.getHex(),{metalness:.92,roughness:.08}),base=mat('#c8d9e6',{metalness:.75,roughness:.15});
   lathe([[0,0],[.2,0],[.21,.03],[.17,.07],[.1,.1],[0,.1]],base,0,0,0,g,28);
   torus(.19,.012,chrome,0,.04,0,g);
   tube([[0,.1,0],[0,.6,0]],.012,chrome,g,8);
   ball(.2,mat('#d3e4f2',{metalness:.25,roughness:.38}),0,.86,0,g);
   const pos=[],idx=[],uv=[],rr=.202,rows=11,cols=22;
   for(let j=0;j<rows;j++){
    const v=(j+.5)/rows*Math.PI,sv=Math.sin(v),cv=Math.cos(v),n=Math.max(6,Math.round(cols*sv));
    for(let i=0;i<n;i++){
     const u=(i+.5)/n*Math.PI*2,su=Math.sin(u),cu=Math.cos(u);
     const N=[sv*su,cv,sv*cu],T=[cu,0,-su],B=[cv*su,-sv,cv*cu];
     const tile=.5*Math.min(rr*2*Math.PI/n,rr*Math.PI/rows)*.86,b=pos.length/3;
     [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(c=>{
      pos.push(rr*N[0]+tile*(c[0]*T[0]+c[1]*B[0]),rr*N[1]+tile*(c[0]*T[1]+c[1]*B[1]),rr*N[2]+tile*(c[0]*T[2]+c[1]*B[2]));
      uv.push((c[0]+1)/2,(c[1]+1)/2);
     });
     idx.push(b,b+1,b+2,b+2,b+1,b+3);
    }
   }
   mesh(makeGeo(pos,idx,uv),mat('#f2fbff',{metalness:.4,roughness:.09,emissive:new G.Color('#8fb8d8'),emissiveIntensity:.32}),0,.86,0,g);
   torus(.07,.012,chrome,0,1.09,0,g);
   tube([[0,1.06,0],[0,1.14,0]],.01,chrome,g,6);
   ball(.03,chrome,0,1.15,0,g);
   // 球体经纬金属箍、吊链环与底座层次
   torus(.204,.007,chrome,0,.86,0,g,Math.PI/2,36);
   torus(.16,.006,chrome,0,.965,0,g,Math.PI/2,32);
   torus(.16,.006,chrome,0,.755,0,g,Math.PI/2,32);
   torus(.205,.006,chrome,0,.86,0,g,0,36);
   torus(.035,.008,chrome,0,1.1,0,g,0,16);
   torus(.028,.007,chrome,0,1.15,0,g,0,16);
   torus(.15,.007,chrome,0,.055,0,g,Math.PI/2,32);
   ring(.06,.1,mat('#ffffff',{transparent:true,opacity:.3,side:2}),0,.105,0,g,24);
   const sparkle=mat('#ffffff',{emissive:new G.Color('#dfeeff'),emissiveIntensity:.6}),sparks=[];
   for(let i=0;i<16;i++){
    const a=i*2.39996,v=(i+.5)/16*Math.PI,sv=Math.sin(v),cv=Math.cos(v);
    sparks.push({p:[rr*sv*Math.cos(a)*1.05,.86+rr*cv*1.05,rr*sv*Math.sin(a)*1.05],r:.014});
   }
   mergedSpheres(sparks,sparkle,g,8,6);
   ring(.1,.24,mat('#ffffff',{transparent:true,opacity:.22,side:2}),0,.012,0,g,26);
  },
  // 9 · 珠帘屏风：微拱顶轨 + 车削立柱 + 三色珠串合并几何
  'y2k-beaded-screen':(g,main)=>{
   const rail=mat('#e8eef4',{metalness:.6,roughness:.22});
   const tints=[mat(main.color.getHex(),{roughness:.2,metalness:.18}),mat('#bfe9ff',{roughness:.2,metalness:.18}),mat('#e6d0ff',{roughness:.2,metalness:.18})];
   tube(P(24,t=>[-.7+t*1.4,1.45+Math.sin(t*Math.PI)*.06,0]),.022,rail,g,8);
   [-.7,.7].forEach(x=>ball(.035,rail,x,1.45,0,g));
   [-.7,.7].forEach(x=>{
    lathe([[0,0],[.05,0],[.05,1.4],[.035,1.44],[0,1.44]],rail,x,0,0,g,16);
    lathe([[0,0],[.1,0],[.11,.03],[.07,.06],[0,.06]],rail,x,0,0,g,16);
   });
   box(1.4,.03,.05,rail,0,.05,0,g,.01);
   const groups=[[],[],[]];
   for(let i=0;i<11;i++){
    const x=-.62+i*.124;
    for(let j=0;j<9;j++){
     const y=1.38-j*.155;
     groups[(i+j)%3].push({p:[x,y,0],r:.033});
     if(j%2===0)groups[(i+j+1)%3].push({p:[x,y-.075,0],r:.018,sx:.8,sy:1.5,sz:.8});
    }
   }
   groups.forEach((list,i)=>mergedSpheres(list,tints[i],g,10,7));
   for(let i=0;i<11;i++)ball(.022,tints[i%3],-.62+i*.124,.06,0,g);
  },
  // 10 · 全息云朵地毯：非矩形云片 + 同心光环 + 星形水钻 + 流苏
  'y2k-rug':(g,main)=>{
   const base=mat(new G.Color(main.color.getHex()).multiplyScalar(.74),{transparent:true,opacity:.9,roughness:.68,metalness:.14});
   const cloud=mat('#ffffff',{roughness:.82}),holo=mat('#c8f0ff',{transparent:true,opacity:.55,metalness:.3,roughness:.1,side:2});
   const rim=mat('#6fc0e0',{metalness:.3,roughness:.28,emissive:new G.Color('#4fa8d0'),emissiveIntensity:.16});
   const puffs=[[-.78,0,.42],[-.42,.18,.5],[0,.05,.56],[.44,.18,.5],[.8,0,.42],[-.55,-.22,.38],[0,-.28,.46],[.55,-.22,.38]];
   puffs.forEach((v,i)=>blob(v[2],base,v[0],.03,v[1],g,1,.04,1,.05,i));
   puffs.slice(0,5).forEach((v,i)=>blob(v[2]*.82,holo,v[0],.036,v[1],g,1,.035,1,.04,i+3));
   // 波浪外缘描边，让云朵轮廓在浅色背景上可辨
   tube(P(56,t=>{const a=t*Math.PI*2,w=1+.1*Math.sin(a*5)+.05*Math.cos(a*9);return [Math.cos(a)*1.06*w,.045,Math.sin(a)*.63*w];}),.013,rim,g,6);
   [.35,.62,.9].forEach((r,i)=>ring(r-.02,r,mat('#ffffff',{transparent:true,opacity:.28-i*.06,side:2}),0,.045+i*.001,0,g,36));
   [[-.5,.15],[.35,-.2],[.7,.25],[-.15,-.3],[.1,.28]].forEach((v,i)=>{
    star(.09,.036,5,mat(i%2?'#bfeaff':'#ffd6ec',{transparent:true,opacity:.85,side:2,metalness:.3,roughness:.15}),v[0],.05,v[1],g);
    ball(.022,mat('#ffffff',{emissive:new G.Color('#cfefff'),emissiveIntensity:.4}),v[0],.055,v[1],g);
   });
   for(let i=0;i<12;i++){const x=-1+i/11*2;tube([[x,.008,-.6],[x,.008,-.7]],.006,cloud,g,4);tube([[x,.008,.6],[x,.008,.7]],.006,cloud,g,4);}
  },
  // 11 · 复古掌机：圆角机身 + 屏幕像素 + 十字键 + 扬声器孔阵列
  'y2k-gameboy':(g,main)=>{
   const shell=mat(main.color.getHex(),{roughness:.42}),dark=mat('#2f4a62',{roughness:.3}),key=mat('#f0f6f8',{roughness:.6}),bezel=mat('#9fb0bc',{roughness:.5});
   const lcd=mat('#9bbc7a',{roughness:.6,emissive:new G.Color('#6f9a52'),emissiveIntensity:.18});
   box(.2,.32,.055,shell,0,.18,0,g,.022);
   box(.19,.06,.056,mat('#e2eaf0',{roughness:.45}),0,.06,0,g,.02);
   box(.155,.115,.008,bezel,0,.235,.031,g,.008);
   box(.125,.085,.004,lcd,0,.235,.037,g,.004);
   box(.03,.012,.003,dark,-.03,.25,.04,g,.002);
   box(.03,.012,.003,dark,.03,.22,.04,g,.002);
   box(.02,.02,.003,mat('#37596b',{roughness:.5}),0,.235,.04,g,.002);
   tube([[-.06,.165,.032],[.06,.165,.032]],.003,dark,g,4);
   box(.06,.018,.012,key,-.05,.11,.033,g,.006);
   box(.018,.06,.012,key,-.05,.11,.034,g,.006);
   ball(.016,mat('#d1407a',{roughness:.4}),.045,.125,.033,g,1,1,.5);
   ball(.016,mat('#d1407a',{roughness:.4}),.065,.1,.033,g,1,1,.5);
   box(.022,.006,.008,key,-.02,.065,.033,g,.003);
   box(.022,.006,.008,key,.02,.065,.033,g,.003);
   const holes=[];for(let i=0;i<6;i++)for(let j=0;j<3;j++)holes.push({p:[.045+i*.011,.03+j*.012,.031],r:.0035,sy:.5});
   mergedSpheres(holes,dark,g,6,4);
   ball(.009,mat('#ff5fa8',{emissive:new G.Color('#ff3f92'),emissiveIntensity:.5}),-.075,.235,.033,g,1,1,.4);
   box(.14,.006,.01,dark,0,.325,0,g,.002);
   cyl(.008,.008,.006,dark,.095,.045,.02,g,8).rotation.z=Math.PI/2;
  }
 };
 function build(kind,color){
  const def=BY_KIND[kind];if(!def||!BUILD[kind])return null;
  const g=new G.Group(),main=mat(color||def.color);
  g.userData={kind,name:def.name,color:color||def.color,style:'y2k',editableMaterials:[main]};
  BUILD[kind](g,main);g.updateMatrixWorld(true);return g;
 }
 function count(){const e=$('objectCount');if(e)e.textContent=s.items.length+' 件家具';}
 s.makeFurniture=function(kind,color){return KINDS.has(kind)?build(kind,color):origMake(kind,color);};
 s.add=function(kind,x,z,angle=0,color,quiet=false,roomId){
  if(!KINDS.has(kind))return origAdd.apply(s,arguments);
  const r=s.layout.rooms.find(v=>v.id===(roomId||s.state.activeRoom))||s.layout.rooms[0];
  if(!r)return null;
  if(r.kind==='stairs'){if(!quiet)flash('請保留樓梯通道');return null;}
  const item=build(kind,color);if(!item)return null;
  item.userData.id=++counter;item.userData.room=r.id;item.position.set(x??r.cx,r.y,z??r.cz);item.rotation.y=angle||0;
  s.scene.add(item);s.items.push(item);
  if(!s.constrain(item)){s.items.pop();s.scene.remove(item);dispose(item);if(!quiet)flash('這件家具放不進當前房間');return null;}
  const lv=s.state.levelView;item.visible=lv==='all'||String(r.level)===lv;
  count();if(!quiet){s.select(item);flash('已添加 '+item.userData.name);$('saveState').textContent='有未調整的變更';}
  return item;
 };
 function y2kItems(){return s.items.filter(o=>KINDS.has(o.userData.kind));}
 function removeAll(){const list=y2kItems();for(const o of list){const i=s.items.indexOf(o);if(i>=0)s.items.splice(i,1);s.scene.remove(o);dispose(o);}if(list.length)s.select(null);count();return list.length;}
 const PRESET=[['y2k-cloud-sofa',0,-1.55,0],['y2k-bubble-chair',-1.6,.2,.35],['y2k-cloud-table',.15,.42,0],['y2k-lava-lamp',1.8,-1.55,0],['y2k-rug',0,.4,0],['y2k-disco',-1.95,-1.35,0]];
 function arrange(replace=false){
  if(!window.__game||window.__game.state.active<0||window.__game.state.phase!=='playing'){flash('先接取委託再布置');return false;}
  if(!replace&&y2kItems().length){flash('已移除千禧布置');removeAll();return true;}
  const cost=PRESET.reduce((n,v)=>n+R.price(v[0]),0),left=window.__game.evaluate().remaining;
  if(cost>left){flash('預算不足，無法一次布置千禧系列');return false;}
  if(replace)removeAll();
  const r=s.layout.rooms.find(v=>v.id===s.state.activeRoom&&v.kind!=='stairs')||s.layout.rooms.find(v=>v.id==='living')||s.layout.rooms[0];
  const sx=Math.min(1,r.w/6),sz=Math.min(1,r.d/4.8);let n=0;
  for(const [k,x,z,a] of PRESET)if(s.add(k,r.cx+x*sx,r.cz+z*sz,a,undefined,true,r.id))n++;
  s.select(null);count();$('saveState').textContent='有未調整的變更';flash('已完成千禧布置 · '+n+' 件');return n>0;
 }
 function stats(){
  const out={};
  for(const k of KINDS){
   const o=build(k);if(!o)continue;
   let meshes=0,tris=0,verts=0,custom=0,rounded=0,blob=0,plainBox=0;const types=new Set();
   o.traverse(v=>{
    if(!v.isMesh)return;const geo=v.geometry;if(!geo)return;
    meshes++;types.add(geo.type||'?');
    const n=geo.attributes.position?geo.attributes.position.count:0;verts+=n;
    if(geo.userData&&geo.userData.jingjuCustom)custom++;
    if(geo.userData&&geo.userData.jingjuRounded)rounded++;
    if(geo.userData&&geo.userData.jingjuBlob)blob++;
    if(geo.type==='BoxGeometry'&&!(geo.userData&&geo.userData.jingjuRounded))plainBox++;
    tris+=(geo.index?geo.index.count:n)/3;
   });
   out[k]={meshes,tris:Math.round(tris),verts,custom,rounded,blob,plainBox,types:[...types]};dispose(o);
  }
  return out;
 }
 // 依实际包围盒自适应取景，避免小件家具在固定机位下缩成一个点。
 function extent(obj){
  obj.updateMatrixWorld(true);
  let mnx=Infinity,mny=Infinity,mnz=Infinity,mxx=-Infinity,mxy=-Infinity,mxz=-Infinity;
  const v=new V();
  obj.traverse(o=>{
   if(!o.isMesh||!o.geometry)return;
   const g=o.geometry;if(!g.boundingBox)g.computeBoundingBox();
   const b=g.boundingBox;if(!b)return;
   for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){
    v.set(x,y,z).applyMatrix4(o.matrixWorld);
    if(v.x<mnx)mnx=v.x;if(v.x>mxx)mxx=v.x;
    if(v.y<mny)mny=v.y;if(v.y>mxy)mxy=v.y;
    if(v.z<mnz)mnz=v.z;if(v.z>mxz)mxz=v.z;
   }
  });
  return {w:mxx-mnx,h:mxy-mny,d:mxz-mnz,cy:(mny+mxy)/2};
 }
 function thumb(kind){
  if(THUMBS[kind])return THUMBS[kind];
  const obj=build(kind),ts=new G.Scene();ts.background=new G.Color('#eaf7f3');
  if(G.HemiLight)ts.add(new G.HemiLight('#ffffff','#b8d8d0',2.6));
  if(G.DirLight){const d=new G.DirLight('#ffffff',3);d.position.set(3,6,4);ts.add(d);}
  ts.add(obj);
  const e=extent(obj),maxDim=Math.max(e.w,e.h,e.d),sc=Math.max(.62,Math.min(1,maxDim/1.6));
  const cam=new G.Cam(35,1.4,.01,50);cam.position.set(1.7*sc,e.cy+.65*sc,1.9*sc);cam.lookAt(0,e.cy,0);
  const r=s.renderer,size={w:0,h:0,set(a,b){this.w=a;this.h=b;}},pr=r.getPixelRatio();r.getSize(size);
  r.setPixelRatio(1);r.setSize(224,160,false);r.render(ts,cam);
  const url=r.domElement.toDataURL('image/png');r.setPixelRatio(pr);r.setSize(size.w,size.h,false);dispose(obj);
  return THUMBS[kind]=url;
 }
 function patchCards(){
  for(const c of document.querySelectorAll('.furniture-card')){
   if(!KINDS.has(c.dataset.kind))continue;
   const img=c.querySelector('img');if(img)try{img.src=thumb(c.dataset.kind);}catch(e){}
  }
 }
 if($('furnitureGrid'))new MutationObserver(patchCards).observe($('furnitureGrid'),{childList:true,subtree:true});
 document.addEventListener('click',e=>{
  const card=e.target.closest('.furniture-card'),dup=e.target.closest('#duplicate');
  const kind=card?card.dataset.kind:(dup&&s.selected?s.selected.userData.kind:null);
  if(!kind||!KINDS.has(kind))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(!window.__game||window.__game.state.active<0||window.__game.state.phase!=='playing')return;
  if(R.price(kind)>window.__game.evaluate().remaining){flash('預算不足，請先移除部分家具');return;}
  const before=s.items.length,r=s.layout.rooms.find(v=>v.id===s.state.activeRoom)||s.layout.rooms[0],offset=(s.items.length%5)*.12;
  s.add(kind,r.cx+offset,r.cz+offset,0,undefined,false,r.id);
  if(s.items.length>before)flash('已添加 '+BY_KIND[kind].name);
 },true);
 document.addEventListener('click',e=>{
  if(!e.target.closest('#applyStyle')||$('styleFilter').value!=='y2k')return;
  e.preventDefault();e.stopImmediatePropagation();arrange(true);
 },true);
 function showRef(){
  let d=$('y2kRefDialog');
  if(!d){d=document.createElement('dialog');d.id='y2kRefDialog';d.className='y2k-ref-dialog';d.innerHTML='<span class="game-eyebrow">Y2K REFERENCE</span><h2>千禧年家具與擺放參考</h2><p>透明壓克力與彩色樹脂、鍍鉻鏡面、珠光全息、毛絨與復古數位擺件；低重心、開放式、曲線主導，大面積中性色搭配小面積螢光点缀。</p><ul><li>卓派《Y2K 甜酷居家風》：泡泡椅、雲朵茶几、熔岩燈、LED 燈帶、iMac G3 與 Game Boy</li><li>齊魯晚報《家裝千禧風》：異形燈具、雷射地毯、圓鏡與幾何磚</li><li>OPEN Design《Y2K 千禧風裝潢完整指南》：客廳重點單椅、臥室金屬床頭燈、工作角壓克力收納</li><li>wikiprompt Y2K 美學：蝴蝶椅、豆袋椅、充氣物品、珠簾與過時數位產品</li></ul><button id="y2kRefClose" class="quest-primary">關閉</button>';document.body.append(d);d.querySelector('#y2kRefClose').onclick=()=>d.close();}
  if(!d.open)d.showModal();
 }
 document.addEventListener('click',e=>{
  if(!e.target.closest('#references'))return;
  const k=s.selected&&s.selected.userData.kind;if(!KINDS.has(k))return;
  e.preventDefault();e.stopImmediatePropagation();showRef();
 },true);
 const sel=$('styleFilter');if(sel&&![...sel.options].some(o=>o.value==='y2k')){const o=document.createElement('option');o.value='y2k';o.textContent='千禧復古 · '+DEFS.length+'款';sel.append(o);}
 const actions=document.querySelector('.game-actions');
 if(actions&&!$('questY2KBtn')){const b=document.createElement('button');b.id='questY2KBtn';b.textContent='千禧布置';b.onclick=()=>arrange(false);actions.append(b);}
 const collection=document.querySelector('.style-collection');
 if(collection&&!$('questY2KBtnMobile')){const b=document.createElement('button');b.id='questY2KBtnMobile';b.className='quest-y2k-mobile';b.textContent='千禧布置 · 一鍵完成';b.onclick=()=>arrange(false);collection.append(b);}
 if(window.__game)window.__game.furniture={defs:DEFS.map(d=>({...d})),kinds:[...KINDS],arrange,removeAll,count:()=>y2kItems().length,thumb,stats};
 sel.dispatchEvent(new Event('change'));
 patchCards();count();
})();
