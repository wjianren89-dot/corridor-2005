(function(root){
 'use strict';
 // 幾何與擺放工具：移植開源專案的純演算法，不依賴 DOM / Three.js。
 // 來源：
 //  - ecy88214/FloorPlan-3D-OpenSource (MIT) src/furniture/core/collisionEngine.js、snapEngine.js
 //  - SHAYAN-ABRAR/RoomCraft (MIT) src/lib/geometry.ts、export.ts
 //  - xinao-seven/ai-layout-studio (MIT) apps/web/src/scene/geometry.ts / placement.ts 的 OBB 觀念
 // 座標單位為公尺；X/Z 平面在 polygon 中以 x/y 表示。
 const EPS=1e-7;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const rad=d=>d*Math.PI/180;
 const round=g=>Math.round(g/0.01)*0.01;

 function footprintCorners(fp){
  if(!fp||!Number.isFinite(fp.hw)||!Number.isFinite(fp.hd))return [];
  const c=Math.cos(fp.yaw||0),s=Math.sin(fp.yaw||0);
  return [[-fp.hw,-fp.hd],[fp.hw,-fp.hd],[fp.hw,fp.hd],[-fp.hw,fp.hd]]
   .map(([x,z])=>({x:fp.cx+x*c-z*s,y:fp.cz+x*s+z*c}));
 }
 function polygonForFurniture(f,expansion=0){
  const w=Math.max(0,Number(f.w)||0)/2+expansion,d=Math.max(0,Number(f.d)||0)/2+expansion;
  const a=rad(Number(f.rot)||0),c=Math.cos(a),s=Math.sin(a);
  return [[-w,-d],[w,-d],[w,d],[-w,d]]
   .map(([x,z])=>({x:(Number(f.cx)||0)+x*c-z*s,y:(Number(f.cz)||0)+x*s+z*c}));
 }
 function polygonForWall(w){
  if(Array.isArray(w))return [{x:w[0],y:w[1]},{x:w[2],y:w[1]},{x:w[2],y:w[3]},{x:w[0],y:w[3]}];
  const a=w.a,b=w.b,t=Math.max(0,Number(w.thickness)||0)/2,L=Math.hypot(b.x-a.x,b.y-a.y);
  if(L<EPS)return [];
  const nx=-(b.y-a.y)/L*t,ny=(b.x-a.x)/L*t;
  return [{x:a.x+nx,y:a.y+ny},{x:b.x+nx,y:b.y+ny},{x:b.x-nx,y:b.y-ny},{x:a.x-nx,y:a.y-ny}];
 }
 function overlapSAT(a,b,tolerance=0){
  if(a.length<3||b.length<3)return false;
  for(const poly of [a,b])for(let i=0;i<poly.length;i++){
   const p=poly[i],q=poly[(i+1)%poly.length],axis={x:-(q.y-p.y),y:q.x-p.x};
   const aa=a.map(v=>v.x*axis.x+v.y*axis.y),bb=b.map(v=>v.x*axis.x+v.y*axis.y);
   const maxA=Math.max(...aa),minA=Math.min(...aa),maxB=Math.max(...bb),minB=Math.min(...bb);
   if(maxA<=minB+tolerance||maxB<=minA+tolerance)return false;
  }
  return true;
 }
 function obbOverlap(a,b,tolerance=0){
  return overlapSAT(footprintCorners(a),footprintCorners(b),tolerance);
 }
 function obbDepth(a,b){
  const pa=footprintCorners(a),pb=footprintCorners(b);let best=Infinity;
  for(const poly of [pa,pb])for(let i=0;i<poly.length;i++){
   const p=poly[i],q=poly[(i+1)%poly.length],ax=-(q.y-p.y),ay=q.x-p.x,L=Math.hypot(ax,ay);
   if(L<EPS)continue;
   const u={x:ax/L,y:ay/L};
   const aa=pa.map(v=>v.x*u.x+v.y*u.y),bb=pb.map(v=>v.x*u.x+v.y*u.y);
   best=Math.min(best,Math.min(Math.max(...aa),Math.max(...bb))-Math.max(Math.min(...aa),Math.min(...bb)));
  }
  return best===Infinity?0:best;
 }
 function pointSegmentDistance(p,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,L=dx*dx+dy*dy;
  const t=L?clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/L,0,1):0;
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
 }
 function polygonDistance(a,b){
  if(overlapSAT(a,b))return 0;
  let best=Infinity;
  for(const [p,q] of [[a,b],[b,a]])for(const pt of p)for(let i=0;i<q.length;i++)
   best=Math.min(best,pointSegmentDistance(pt,q[i],q[(i+1)%q.length]));
  return best===Infinity?0:best;
 }
 function clearanceReport(f,others,walls,options){
  const out=[],gap=Math.max(0,Number(options&&options.clearance)||Number(f.clearance)||0.3);
  const fp=footprintCorners(f);
  (others||[]).forEach(o=>{
   if(o.id===f.id)return;
   const target=footprintCorners(o),overlap=overlapSAT(fp,target);
   const distance=overlap?0:polygonDistance(fp,target);
   if(overlap||distance<gap-EPS)out.push({type:'furniture',severity:overlap?'collision':'clearance',otherId:o.id,distance,required:gap});
  });
  (walls||[]).forEach((w,i)=>{
   const target=polygonForWall(w);if(!target.length)return;
   const overlap=overlapSAT(fp,target),distance=overlap?0:polygonDistance(fp,target);
   if(overlap)out.push({type:'wall',severity:'collision',wallId:(w.id==null?i:w.id),distance:0,required:0});
  });
  return out;
 }
 function halfExtents(fp){
  const c=Math.abs(Math.cos(fp.yaw||0)),s=Math.abs(Math.sin(fp.yaw||0));
  return {x:(fp.hw||0)*c+(fp.hd||0)*s,z:(fp.hw||0)*s+(fp.hd||0)*c};
 }
 function calculateSnap(f,candidate,others,walls,tolerance,options){
  const cfg=options||{},tol=Math.max(0.01,Number(tolerance)||0.1);
  let x=round(candidate.x),z=round(candidate.z);
  const guides=[],half=halfExtents(f),best={x:null,z:null};
  const offer=(axis,target,distance,guide)=>{
   const delta=Math.abs(distance);
   if(delta>tol||best[axis]&&best[axis].delta<=delta)return;
   best[axis]={target,delta,guide};
  };
  if(cfg.furnitureSnap!==false)for(const o of others||[]){
   if(!o||o.id===f.id||!Number.isFinite(o.cx)||!Number.isFinite(o.cz))continue;
   const h=halfExtents(o);
   const ox=[o.cx-h.x,o.cx,o.cx+h.x],oz=[o.cz-h.z,o.cz,o.cz+h.z];
   const nearZ=Math.abs(candidate.z-o.cz)<(half.z+h.z+tol+.5);
   const nearX=Math.abs(candidate.x-o.cx)<(half.x+h.x+tol+.5);
   if(nearZ)for(const anchor of ox)for(const offset of [-half.x,0,half.x])
    offer('x',anchor-offset,(anchor-offset)-candidate.x,{axis:'x',position:anchor,from:Math.min(candidate.z-half.z,o.cz-h.z)-.3,to:Math.max(candidate.z+half.z,o.cz+h.z)+.3,kind:'furniture'});
   if(nearX)for(const anchor of oz)for(const offset of [-half.z,0,half.z])
    offer('z',anchor-offset,(anchor-offset)-candidate.z,{axis:'z',position:anchor,from:Math.min(candidate.x-half.x,o.cx-h.x)-.3,to:Math.max(candidate.x+half.x,o.cx+h.x)+.3,kind:'furniture'});
  }
  let wallBest=null;
  if(cfg.wallSnap!==false)for(const w of walls||[]){
   if(!w||!w.a||!w.b)continue;
   const vx=w.b.x-w.a.x,vz=w.b.z-w.a.z,L=Math.hypot(vx,vz);if(L<.2)continue;
   const u={x:vx/L,z:vz/L},n={x:-u.z,z:u.x};
   const rel={x:candidate.x-w.a.x,z:candidate.z-w.a.z};
   const along=rel.x*u.x+rel.z*u.z;
   const allowance=half.x*Math.abs(u.x)+half.z*Math.abs(u.z);
   if(along< -allowance||along>L+allowance)continue;
   const side=rel.x*n.x+rel.z*n.z;
   const extent=half.x*Math.abs(n.x)+half.z*Math.abs(n.z);
   const desired=Math.sign(side||1)*((Number(w.thickness)||.12)/2+extent);
   const delta=desired-side;
   const angle=Math.round(((Math.atan2(vz,vx)*180/Math.PI)%180+180)%180);
   wallBest={delta:Math.abs(delta),x:candidate.x+n.x*delta,z:candidate.z+n.z*delta,wallAngle:angle,
    guide:{axis:'wall',a:{...w.a},b:{...w.b},position:{x:candidate.x+n.x*delta,z:candidate.z+n.z*delta},distance:round(Math.abs(delta)),kind:'wall',wallAngle:angle}};
  }
  const nearest=Math.min(best.x?best.x.delta:Infinity,best.z?best.z.delta:Infinity);
  if(wallBest&&(!best.x&&!best.z||wallBest.delta<=nearest)){
   x=wallBest.x;z=wallBest.z;guides.push(wallBest.guide);
  }else{
   if(best.x){x=best.x.target;guides.push(best.x.guide);}
   if(best.z){z=best.z.target;guides.push(best.z.guide);}
  }
  return {x:round(x),z:round(z),guides,wallAngle:wallBest&&guides.some(g=>g.axis==='wall')?wallBest.wallAngle:null};
 }
 function footprintFromBounds(bounds,yaw){
  if(!bounds||!Number.isFinite(bounds.min.x)||!Number.isFinite(bounds.max.z))return null;
  return {cx:(bounds.min.x+bounds.max.x)/2,cz:(bounds.min.z+bounds.max.z)/2,
   hw:(bounds.max.x-bounds.min.x)/2,hd:(bounds.max.z-bounds.min.z)/2,yaw:Number(yaw)||0};
 }
 // RoomCraft export.ts 的 BOM 分組：同品項／尺寸／材質合併數量與小計。
 function groupedBOM(rows){
  const groups=new Map();
  for(const r of rows||[]){
   const key=[r.name||r.kind,r.kind,r.room].join('|');
   const g=groups.get(key)||{name:r.name||r.kind,kind:r.kind,room:r.room,qty:0,price:0};
   g.qty++;g.price+=Number(r.price)||0;groups.set(key,g);
  }
  return [...groups.values()];
 }
 function bomCSV(rows){
  const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  const groups=groupedBOM(rows),total=groups.reduce((a,r)=>a+r.price,0);
  return ['"品項","類型","房間","數量","單價","小計"',
   ...groups.map(r=>[q(r.name),q(r.kind),q(r.room),r.qty,r.price/r.qty,r.price].join(',')),
   [q('總計'),'','','','',total].join(',')].join('\n')+'\n';
 }
 const api={EPS,rad,clamp,footprintCorners,polygonForFurniture,polygonForWall,overlapSAT,
  obbOverlap,obbDepth,polygonDistance,clearanceReport,halfExtents,calculateSnap,footprintFromBounds,
  groupedBOM,bomCSV};
 root.JingjuGeometry=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
