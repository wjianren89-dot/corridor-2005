(function(){
 'use strict';
 function create(opts){
  const s=opts.studio, $=id=>document.getElementById(id);
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const countNodes=o=>{let n=0;o.traverse(()=>n++);return n;};
  const V=s.camera.position.constructor;
  let sample=null,cylGeo=null,sphereGeo=null,boxGeo=null,Mat=null,Mesh=null,Group=null,Box3=null;
  s.scene.traverse(o=>{
   if(!o.isMesh||!o.geometry||!o.material)return;
   if(!sample&&!Array.isArray(o.material))sample=o;
   const t=o.geometry.type;
   if(t==='BoxGeometry'&&!boxGeo)boxGeo=o.geometry.constructor;
   if(t==='CylinderGeometry'&&!cylGeo)cylGeo=o.geometry.constructor;
   if(t==='SphereGeometry'&&!sphereGeo)sphereGeo=o.geometry.constructor;
  });
  if(!sample||!cylGeo||!sphereGeo||!boxGeo)return null;
  Mat=sample.material.constructor;Mesh=sample.constructor;Group=s.house.root.constructor;
  if(!sample.geometry.boundingBox)sample.geometry.computeBoundingBox();
  Box3=sample.geometry.boundingBox.constructor;
  // 角色模型：沿用 SpaceChakra/humanoid-rig (MIT) 的資料驅動階層關節概念
  const CH=window.JingjuCharacter?window.JingjuCharacter.create(s):null;

  // _removeGap：參考 xinao-seven/ai-layout-studio (MIT) apps/web/src/scene/walk.ts 的 DOOR_GAP_MARGIN。
  // 門洞兩側多讓出 8cm，避免 26cm 半徑的角色卡在門框。
  const radius=.26,eye=1.58,DOOR_GAP_MARGIN=.08;
  let walls=[],doors=[],obstacles=new Map([[0,[]],[1,[]]]),builtFor='';
  let st={enabled:false,level:0,x:0,z:0,yaw:0,pitch:-.05,person:'first'},pending=null;
  let keys=new Set(),look=null,avatar=null,doorNodes=[],camBackup=null,last=performance.now();
  let resident=null,residentSpot=null,suspended=false,avatarRig=null,residentRig=null,castNodes=[],castRigs=[],castKinds=[];
  const ui=document.createElement('div');ui.id='questExplore';ui.className='explore-ui';ui.hidden=true;

  function mat(color,extra){return new Mat(Object.assign({color,roughness:.78},extra||{}));}
  function buildUI(){
   ui.innerHTML='<div class="explore-top"><span class="explore-badge">探索模式</span><b id="exploreRoom">—</b><span id="exploreLevel">下层</span></div>'+
    '<div class="explore-hint">WASD 移動 · 拖曳轉向 · F 切換角色視角／第三人稱 · E 開門 · T 交談 · R 插話 · Esc 結束</div>'+
    '<div class="explore-pad"><div class="explore-dpad"><button data-key="w" aria-label="前進">▲</button><button data-key="a" aria-label="左移">◀</button><button data-key="s" aria-label="後退">▼</button><button data-key="d" aria-label="右移">▶</button></div>'+
    '<div class="explore-tools"><button data-act="talk">交談 T</button><button data-act="door">開門 E</button><button data-act="person">角色視角 F</button><button data-act="exit">結束</button></div></div>';
   document.body.append(ui);
   ui.querySelectorAll('[data-key]').forEach(b=>{
    const k=b.dataset.key;
    b.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();keys.add(k);},{passive:false});
    for(const ev of ['pointerup','pointercancel','pointerleave'])b.addEventListener(ev,()=>keys.delete(k));
   });
   ui.querySelector('[data-act="talk"]').onclick=talk;
   ui.querySelector('[data-act="door"]').onclick=toggleDoor;
   ui.querySelector('[data-act="person"]').onclick=togglePerson;
   ui.querySelector('[data-act="exit"]').onclick=exit;
  }
  function makeAvatar(){
   if(CH){const g=CH.build({kind:'designer'});g.userData.rig=g.userData.rig||null;return g;}
   const g=new Group();
   const body=new Mesh(new cylGeo(.21,.24,.78,14),mat('#3f6f62'));
   body.position.y=.39;g.add(body);
   const head=new Mesh(new sphereGeo(1,16,12),mat('#e8c7a4'));
   head.scale.set(.17,.19,.17);head.position.y=.91;g.add(head);
   const nose=new Mesh(new boxGeo(.13,.06,.2),mat('#f0d3a8'));
   nose.position.set(0,.88,.19);g.add(nose);
   return g;
  }
  function makeResident(info){
   if(!info)return null;
   if(CH)return CH.build({kind:info.kind||info.look||'neighbor',color:info.color||undefined});
   const g=new Group(),color=info.color||'#4f7f6d';
   const body=new Mesh(new cylGeo(.22,.26,.8,14),mat(color));
   body.position.y=.4;g.add(body);
   const head=new Mesh(new sphereGeo(1,16,12),mat('#e8c7a4'));
   head.scale.set(.17,.19,.17);head.position.y=.96;g.add(head);
   const hair=new Mesh(new sphereGeo(1,14,10),mat('#43352c'));
   hair.scale.set(.175,.13,.175);hair.position.y=1.06;g.add(hair);
   const ring=new Mesh(new cylGeo(.34,.34,.012,24),mat('#d9c27a',{emissive:'#7a6a2f',emissiveIntensity:.35}));
   ring.position.y=.012;g.add(ring);
   g.userData.isResident=true;
   return g;
  }
  // 房間裡的「在場角色」：少年與貓。牠們不阻擋走位（不進 obstacles），
  // 只讓客廳像有人住過——這正是參考影片的敘事方式。
  function disposeNode(n){
   if(!n)return;
   s.scene.remove(n);
   n.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material&&o.material.dispose)o.material.dispose();});
  }
  function placeCast(){
   for(const n of castNodes)disposeNode(n);
   castNodes=[];castRigs=[];castKinds=[];
   if(!CH)return;
   const p=s.layout;if(!p)return;
   const room=p.rooms.find(r=>r.id==='living'&&r.level===0)||p.rooms.find(r=>r.level===0);if(!room)return;
   const busy=residentSpot?[residentSpot]:[];
   const plan=[
    {kind:'boy',spots:[[room.cx-room.w*.30,room.cz-room.d*.26],[room.cx-room.w*.26,room.cz],[room.cx-room.w*.34,room.cz+room.d*.10]]},
    {kind:'cat',spots:[[room.cx+room.w*.16,room.cz+room.d*.20],[room.cx+room.w*.24,room.cz-room.d*.06],[room.cx+room.w*.10,room.cz+room.d*.28]]}
   ];
   for(const item of plan){
    let spot=null;
    for(const[x,z]of item.spots){
     if(busy.some(b=>Math.hypot(b.x-x,b.z-z)<.72))continue;
     if(canStand(x,z,0)){spot={x,z};break;}
    }
    if(!spot)continue;
    const node=CH.build({kind:item.kind});if(!node)continue;
    node.position.set(spot.x,0,spot.z);
    node.rotation.y=Math.atan2(room.cx-spot.x,room.cz-spot.z);   // 面向客廳中心（模型正面為 +z）
    s.scene.add(node);castNodes.push(node);castKinds.push(item.kind);
    if(node.userData.rig)castRigs.push({kind:item.kind,rig:node.userData.rig});
    busy.push(spot);
   }
  }
  function placeResident(){
   if(resident){s.scene.remove(resident);resident.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});resident=null;}
   residentSpot=null;
   const p=s.layout;if(!p||!opts.residentInfo)return;
   const room=p.rooms.find(r=>r.id==='living'&&r.level===0)||p.rooms.find(r=>r.level===0);if(!room)return;
   const spots=[[room.cx,room.cz+room.d*.28],[room.cx+room.w*.22,room.cz],[room.cx-room.w*.22,room.cz],[room.cx,room.cz-room.d*.28],[room.cx,room.cz]];
   for(const[x,z]of spots)if(canStand(x,z,0)){residentSpot={x,z,level:0};break;}
   if(!residentSpot)residentSpot={x:room.cx,z:room.cz,level:0};
  resident=makeResident(opts.residentInfo());residentRig=resident&&resident.userData.rig||null;
  if(resident){
   resident.position.set(residentSpot.x,0,residentSpot.z);
   resident.rotation.y=Math.atan2(room.cx-residentSpot.x,room.cz-residentSpot.z);   // 住戶面向客廳中心
   s.scene.add(resident);
  }
  }
  function makeDoor(d){
   const g=new Group();
   const leaf=new Mesh(new boxGeo(d.axis==='x'?d.width:.055,2.02,d.axis==='x'?.055:d.width),mat('#9c7a56'));
   leaf.position.set(d.axis==='x'?d.width/2:0,1.01,d.axis==='x'?0:d.width/2);
   const knob=new Mesh(new sphereGeo(1,10,8),mat('#d8c49a',{metalness:.3,roughness:.4}));
   knob.scale.setScalar(.045);
   knob.position.set(d.axis==='x'?d.width-.12:.075,1.02,d.axis==='x'?.075:d.width-.12);
   g.add(leaf,knob);
   g.position.set(d.axis==='x'?d.lo:d.fixed,d.level*3,d.axis==='x'?d.fixed:d.lo);
   return g;
  }
  function wallBox(level,axis,fixed,lo,hi){
   walls.push({level,minX:axis==='x'?lo:fixed-.06,maxX:axis==='x'?hi:fixed+.06,minZ:axis==='x'?fixed-.06:lo,maxZ:axis==='x'?fixed+.06:hi});
  }
  function addLine(level,axis,fixed,lo,hi,gaps){
   let cursor=lo;
   const usable=gaps.filter(g=>g.hi>g.lo+.01).sort((a,b)=>a.lo-b.lo);
   for(const g of usable){
    if(g.lo>cursor+.01)wallBox(level,axis,fixed,cursor,Math.min(g.lo,hi));
    cursor=Math.max(cursor,g.hi);
   }
   if(hi>cursor+.01)wallBox(level,axis,fixed,cursor,hi);
  }
  function addDoor(level,axis,fixed,lo,hi,center,width){
   const d={level,axis,fixed,lo,hi,center,width,open:false,manual:false,node:null,
    block:{minX:axis==='x'?lo:fixed-.06,maxX:axis==='x'?hi:fixed+.06,minZ:axis==='x'?fixed-.06:lo,maxZ:axis==='x'?fixed+.06:hi}};
   doors.push(d);
  }
  function rebuild(){
   const p=s.layout;if(!p)return;
   const key=p.id+'|'+s.items.length+'|'+s.items.map(o=>o.userData.id).join(',');
   if(key===builtFor)return;builtFor=key;
   walls=[];doors=[];obstacles=new Map([[0,[]],[1,[]]]);
   const hw=p.w/2,hd=p.d/2;
   for(const c of p.connections){
    const a=p.rooms.find(r=>r.id===c.a),b=p.rooms.find(r=>r.id===c.b);if(!a||!b)continue;
    let axis,fixed,lo,hi;
    if(Math.abs(a.x+a.w-b.x)<.001||Math.abs(b.x+b.w-a.x)<.001){axis='z';fixed=Math.max(a.x,b.x)-hw;lo=Math.max(a.z,b.z)-hd;hi=Math.min(a.z+a.d,b.z+b.d)-hd;}
    else if(Math.abs(a.z+a.d-b.z)<.001||Math.abs(b.z+b.d-a.z)<.001){axis='x';fixed=Math.max(a.z,b.z)-hd;lo=Math.max(a.x,b.x)-hw;hi=Math.min(a.x+a.w,b.x+b.w)-hw;}
    else continue;
    if(hi-lo<=.01)continue;
    const gaps=[];
    if(c.type==='open')gaps.push({lo,hi});
    else if(c.type==='door'){
     const width=Math.min(.9,(hi-lo)*.6),mid=(lo+hi)/2;
     // 牆段挖除時加上行走餘量；門片阻擋仍使用原始門洞寬度。
     gaps.push({lo:mid-width/2-DOOR_GAP_MARGIN,hi:mid+width/2+DOOR_GAP_MARGIN});
     addDoor(c.level,axis,fixed,mid-width/2,mid+width/2,mid,width);
    }
    addLine(c.level,axis,fixed,lo,hi,gaps);
   }
   for(const r of p.rooms){
    const edges=[['west','z',r.x-hw,r.z-hd,r.z+r.d-hd,r.x<.001],['east','z',r.x+r.w-hw,r.z-hd,r.z+r.d-hd,Math.abs(r.x+r.w-p.w)<.001],
     ['north','x',r.z-hd,r.x-hw,r.x+r.w-hw,r.z<.001],['south','x',r.z+r.d-hd,r.x-hw,r.x+r.w-hw,Math.abs(r.z+r.d-p.d)<.001]];
    for(const[,axis,fixed,lo,hi,outer]of edges)if(outer)addLine(r.level,axis,fixed,lo,hi,[]);
   }
   const h=s.house;
   for(let l=0;l<2;l++){
    const g=h.levels[l];if(!g)continue;g.updateMatrixWorld(true);
    g.traverse(o=>{
     if(!o.isMesh||!o.geometry||Array.isArray(o.material)||!o.material)return;
     if(h.walls.includes(o)||o.userData.room||o.geometry.type==='PlaneGeometry')return;
     if(o.material.transparent&&o.material.opacity<.7)return;
     let a=o;while(a&&a!==g){if(a.name==='staircase')return;a=a.parent;}
     if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
     const b=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
     if(b.max.y<=l*3+.12||b.min.y>=l*3+1.72)return;
     if(b.max.x-b.min.x<.12||b.max.z-b.min.z<.12)return;
     obstacles.get(l).push({minX:b.min.x,maxX:b.max.x,minZ:b.min.z,maxZ:b.max.z});
    });
   }
   for(const it of s.items){
    if(it.userData.kind==='rug'||it.userData.kind.endsWith?.('-rug'))continue;
    const room=p.rooms.find(r=>r.id===it.userData.room);const l=room?room.level:0;
    const b=new Box3().setFromObject(it);
    if(b.min.y>l*3+1.25||b.max.y<=l*3+.12)continue;
    // 家具改用 OBB：先取相對於家具自身的包圍盒，再套用 rotation.y，
    // 避免旋轉 45° 的椅子用世界軸包圍盒擋住整片通道。
    it.updateMatrixWorld(true);
    const M=it.matrixWorld.constructor,inv=new M().copy(it.matrixWorld).invert();
    let local=null;
    it.traverse(o=>{
     if(!o.isMesh||!o.geometry||Array.isArray(o.material))return;
     if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
     if(!o.geometry.boundingBox)return;
     const q=o.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld));
     if(local)local.union(q);else local=q;
    });
    if(local){
     obstacles.get(l).push({minX:b.min.x,maxX:b.max.x,minZ:b.min.z,maxZ:b.max.z,
      cx:it.position.x,cz:it.position.z,hw:(local.max.x-local.min.x)/2,hd:(local.max.z-local.min.z)/2,yaw:it.rotation.y||0,obb:true});
    }else obstacles.get(l).push({minX:b.min.x,maxX:b.max.x,minZ:b.min.z,maxZ:b.max.z});
   }
   createDoorNodes();
  }
  function createDoorNodes(){
   for(const d of doorNodes)s.scene.remove(d);doorNodes=[];
   for(const d of doors){d.node=makeDoor(d);s.scene.add(d.node);doorNodes.push(d.node);}
   if(avatar){s.scene.remove(avatar);avatar=null;}
  avatar=makeAvatar();avatarRig=avatar&&avatar.userData.rig||null;s.scene.add(avatar);avatar.visible=false;
  placeResident();placeCast();
   applyDoorVisual();
  }
  function clearNodes(){
   for(const n of doorNodes){s.scene.remove(n);n.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});}
   doorNodes=[];
  if(avatar){s.scene.remove(avatar);avatar.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});avatar=null;}
  avatarRig=null;
  if(resident){s.scene.remove(resident);resident.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});resident=null;residentSpot=null;}
  residentRig=null;
  for(const n of castNodes)disposeNode(n);
  castNodes=[];castRigs=[];castKinds=[];
  }
  function hits(x,z,b){
   if(b.obb&&Math.abs(b.yaw)>1e-4){
    const dx=x-b.cx,dz=z-b.cz,c=Math.cos(-b.yaw),s=Math.sin(-b.yaw);
    const lx=dx*c-dz*s,lz=dx*s+dz*c;
    const qx=clamp(lx,-b.hw,b.hw),qz=clamp(lz,-b.hd,b.hd);
    return(lx-qx)**2+(lz-qz)**2<radius*radius;
   }
   const cx=clamp(x,b.minX,b.maxX),cz=clamp(z,b.minZ,b.maxZ);return(x-cx)**2+(z-cz)**2<radius*radius;
  }
  // 2D 線段 vs 軸對齊矩形：給即時對話層判斷「氣泡會不會穿牆」
  function segRect(x1,z1,x2,z2,minX,minZ,maxX,maxZ){
   let t0=0,t1=1;const dx=x2-x1,dz=z2-z1;
   const clip=(p,q)=>{
    if(Math.abs(p)<1e-9)return q>=0;
    const t=q/p;
    if(p<0){if(t>t1)return false;if(t>t0)t0=t;}
    else{if(t<t0)return false;if(t<t1)t1=t;}
    return true;
   };
   return clip(-dx,x1-minX)&&clip(dx,maxX-x1)&&clip(-dz,z1-minZ)&&clip(dz,maxZ-z1);
  }
  function sightBlocked(ax,az,bx,bz,level){
   const lv=Number.isInteger(level)?level:st.level;
   for(const w of walls){
    if(w.level!==lv)continue;
    if(segRect(ax,az,bx,bz,w.minX,w.minZ,w.maxX,w.maxZ))return true;
   }
   return false;
  }
  function inRoom(x,z,level){return s.layout.rooms.some(r=>r.level===level&&x>=r.cx-r.w/2&&x<=r.cx+r.w/2&&z>=r.cz-r.d/2&&z<=r.cz+r.d/2);}
  function canStand(x,z,level){
   const p=s.layout;if(!p)return false;
   if(Math.abs(x)>p.w/2-radius||Math.abs(z)>p.d/2-radius)return false;
   if(!inRoom(x,z,level))return false;
   for(const w of walls)if(w.level===level&&hits(x,z,w))return false;
   for(const d of doors)if(d.level===level&&!d.open&&hits(x,z,d.block))return false;
   for(const b of obstacles.get(level)||[])if(hits(x,z,b))return false;
   return true;
  }
  function nearestDoor(){
   let best=null,dist=1.4;
   for(const d of doors){if(d.level!==st.level)continue;
    const dd=Math.hypot(st.x-d.center,st.z-d.fixed);
    const along=d.axis==='x'?Math.abs(st.x-d.center):Math.abs(st.z-d.center);
    const across=d.axis==='x'?Math.abs(st.z-d.fixed):Math.abs(st.x-d.fixed);
    const score=Math.max(along-d.width/2,0)+across;
    if(score<dist){dist=score;best=d;}
   }
   return best;
  }
  function updateDoors(){
   for(const d of doors){
    const along=d.axis==='x'?Math.abs(st.x-d.center):Math.abs(st.z-d.center);
    const across=d.axis==='x'?Math.abs(st.z-d.fixed):Math.abs(st.x-d.fixed);
    const near=Math.max(along-d.width/2,0)+across<1.05;
    const inside=along<d.width/2+radius&&across<.34;
    const next=near||inside||d.manual;
    if(next!==d.open){d.open=next;applyDoorVisual();}
   }
  }
  function applyDoorVisual(){
   for(const d of doors){if(!d.node)continue;
    d.node.rotation.y=(d.open?1:0)*(d.axis==='x'?-1.38:1.38);
   }
  }
  function toggleDoor(){
   if(!st.enabled)return false;
   const d=nearestDoor();if(!d)return false;
   d.manual=!d.manual;updateDoors();opts.changed();
   opts.notice(d.open?'門已開啟':'門已關上');return true;
  }
  function togglePerson(){
   if(!st.enabled)return false;st.person=st.person==='first'?'third':'first';updateCamera();updateUI();opts.changed();return true;
  }
  function nearResident(){
   if(!residentSpot||st.level!==residentSpot.level)return false;
   return Math.hypot(st.x-residentSpot.x,st.z-residentSpot.z)<2.1;
  }
  function talk(){
   if(!st.enabled||suspended)return false;
   if(!nearResident()){opts.notice('住戶在客廳，先走到他身旁再交談。');return false;}
   if(opts.onTalk)opts.onTalk();
   return true;
  }
  function suspend(value){
   suspended=!!value;keys.clear();look=null;
   if(suspended){ui.querySelectorAll('[data-key]').forEach(b=>b.classList.remove('held'));}
   return suspended;
  }
  function eyeOffset(){
   const p=s.layout;
   if(p.upperArea&&st.level===0){
    const start=p.back-p.d/2,end=p.d/2;
    if(Math.abs(st.x-(p.stairX-p.w/2))<.62&&st.z>start&&st.z<end)return clamp((st.z-start)/(end-start),0,1)*3;
   }
   return 0;
  }
  function segEnter(x,z,dx,dz,b){
   let tmin=0,tmax=1;
   for(const[p,q,lo,hi]of[[x,dx,b.minX,b.maxX],[z,dz,b.minZ,b.maxZ]]){
    if(Math.abs(q)<1e-6){if(p<lo||p>hi)return null;}
    else{let t1=(lo-p)/q,t2=(hi-p)/q;if(t1>t2){const v=t1;t1=t2;t2=v;}tmin=Math.max(tmin,t1);tmax=Math.min(tmax,t2);if(tmin>tmax)return null;}
   }
   return tmin;
  }
  function safeBack(fx,fz){
   let limit=1;const full=2.0,dx=-fx*full,dz=-fz*full;
   for(const w of walls){if(w.level!==st.level)continue;const t=segEnter(st.x,st.z,dx,dz,w);if(t!==null&&t<limit)limit=t;}
   for(let t=.1;t<=1.001;t+=.1){if(!inRoom(st.x+dx*t,st.z+dz*t,st.level)){limit=Math.min(limit,t);break;}}
   return Math.max(.45,full*limit-.12);
  }
  function updateCamera(){
   const ey=st.level*3+eye+eyeOffset();
   const fx=Math.sin(st.yaw)*Math.cos(st.pitch),fy=Math.sin(st.pitch),fz=Math.cos(st.yaw)*Math.cos(st.pitch);
   if(st.person==='first'){
    s.camera.position.set(st.x,ey,st.z);
    s.camera.lookAt(st.x+fx,ey+fy,st.z+fz);
    if(avatar)avatar.visible=false;
   }else{
    const back=safeBack(fx,fz);
    s.camera.position.set(st.x-fx*back,ey+.65-fy*back*.35,st.z-fz*back);
    s.camera.lookAt(st.x,st.level*3+1.1+eyeOffset()*.5,st.z);
    if(avatar){avatar.visible=true;avatar.position.set(st.x,st.level*3+eyeOffset(),st.z);avatar.rotation.y=st.yaw;}
   }
   s.controls.target.copy(s.camera.position).add(new V(fx,fy,fz));
  }
  function roomName(){
   const r=s.layout.rooms.find(r=>r.level===st.level&&st.x>=r.cx-r.w/2&&st.x<=r.cx+r.w/2&&st.z>=r.cz-r.d/2&&st.z<=r.cz+r.d/2);
   return r?r.name:'—';
  }
  function updateUI(){
   if(ui.hidden)return;
   $('exploreRoom').textContent=roomName();
   $('exploreLevel').textContent=st.level?'上層':'下層';
  }
  function step(dt){
   if(!st.enabled||suspended)return;
   dt=clamp(Number(dt)||.016,0,.05);
   const f={x:Math.sin(st.yaw),z:Math.cos(st.yaw)},r={x:Math.cos(st.yaw),z:-Math.sin(st.yaw)};
   let mx=0,mz=0;
   if(keys.has('w')){mx+=f.x;mz+=f.z;}
   if(keys.has('s')){mx-=f.x;mz-=f.z;}
   if(keys.has('d')){mx+=r.x;mz+=r.z;}
   if(keys.has('a')){mx-=r.x;mz-=r.z;}
   const len=Math.hypot(mx,mz);
   if(len>0){
    const speed=(keys.has('shift')?3:1.7)*dt;mx=mx/len*speed;mz=mz/len*speed;
    if(canStand(st.x+mx,st.z,st.level))st.x+=mx;
    if(canStand(st.x,st.z+mz,st.level))st.z+=mz;
   }
   if(CH){const t=performance.now()/1000;
    if(avatarRig&&avatar&&avatar.visible)avatarRig.update(t,len>0,keys.has('shift')?1:.45);
    if(residentRig)residentRig.update(t+1.3,false,0);
    for(let i=0;i<castRigs.length;i++)castRigs[i].rig.update(t+i*1.9+2.4,false,0);
   }
   updateDoors();updateCamera();updateUI();
  }
  function spawn(){
   const p=s.layout,ground=p.rooms.filter(r=>r.level===0);
   const ids=[p.entry.room,'living',...ground.map(r=>r.id)];
   const tried=new Set();
   for(const id of ids){
    const r=ground.find(v=>v.id===id);if(!r||tried.has(r.id))continue;tried.add(r.id);
    const spots=[[r.cx,r.cz],[r.cx,r.cz+r.d*.22],[r.cx,r.cz-r.d*.22],[r.cx+r.w*.2,r.cz],[r.cx-r.w*.2,r.cz]];
    for(const[x,z]of spots)if(canStand(x,z,0))return{room:r,level:0,x,z};
   }
   const r=ground[0];return{room:r,level:0,x:r.cx,z:r.cz};
  }
  function enter(){
   if(st.enabled||!opts.canPlay())return false;
   rebuild();createDoorNodes();
   const sp=spawn();
   st.level=sp.level;st.x=sp.x;st.z=sp.z;
   // 角色視角預設面向客廳，而不是門外；讓玩家第一眼就看到自己的設計。
   const living=s.layout.rooms.find(r=>r.id==='living')||s.layout.rooms.find(r=>r.level===0);
   const faceYaw=living?Math.atan2(living.cx-sp.x,living.cz-sp.z):0;
   st.yaw=pending&&Number.isFinite(pending.yaw)?pending.yaw:faceYaw;
   st.pitch=-.05;st.person=pending&&pending.person==='third'?'third':'first';
   if(pending&&Number.isFinite(pending.x)&&Number.isFinite(pending.z)&&Number.isInteger(pending.level)&&canStand(pending.x,pending.z,pending.level)){
    st.x=pending.x;st.z=pending.z;st.level=pending.level;
   }
   camBackup={pos:s.camera.position.clone(),target:s.controls.target.clone(),view:s.state.view};
   // app.js 每格無條件呼叫 controls.update()，設計視角的 minDistance=5／maxPolarAngle
   // 會把第一人稱相機沿視線硬拉回 5 米外並限制仰角。進場時放開，退場還原。
   if(s.controls){
    camBackup.ctrl={min:s.controls.minDistance,max:s.controls.maxDistance,damp:s.controls.enableDamping,pol:s.controls.maxPolarAngle};
    if('minDistance' in s.controls)s.controls.minDistance=0;
    if('maxDistance' in s.controls)s.controls.maxDistance=Infinity;
    if('maxPolarAngle' in s.controls)s.controls.maxPolarAngle=Math.PI;
    if('enableDamping' in s.controls)s.controls.enableDamping=false;
   }
   st.enabled=true;suspended=false;keys.clear();s.select(null);s.controls.enabled=false;
   ui.hidden=false;document.body.classList.add('explore-active');
   updateDoors();updateCamera();updateUI();last=performance.now();opts.changed();
   opts.notice('探索模式：WASD 移動，拖曳畫面轉向，靠近門會自動開啟');return true;
  }
  function exit(){
   if(!st.enabled)return false;
   st.enabled=false;keys.clear();look=null;clearNodes();
   ui.hidden=true;document.body.classList.remove('explore-active');
   s.controls.enabled=true;
   if(camBackup&&camBackup.ctrl){
    if('minDistance' in s.controls)s.controls.minDistance=camBackup.ctrl.min;
    if('maxDistance' in s.controls)s.controls.maxDistance=camBackup.ctrl.max;
    if('maxPolarAngle' in s.controls)s.controls.maxPolarAngle=camBackup.ctrl.pol;
    if('enableDamping' in s.controls)s.controls.enableDamping=camBackup.ctrl.damp;
   }
   if(camBackup){s.camera.position.copy(camBackup.pos);s.controls.target.copy(camBackup.target);if(s.setView)s.setView(camBackup.view||'perspective');else s.controls.update();camBackup=null;}
   opts.changed();return true;
  }
  function toggle(){return st.enabled?exit():enter();}
  function snapshot(){return{level:st.level,x:st.x,z:st.z,yaw:st.yaw,person:st.person};}
  function restore(d){
   if(!d||!Number.isFinite(d.x)||!Number.isFinite(d.z)||!Number.isInteger(d.level)||d.level<0||d.level>1)return false;
   pending={level:d.level,x:d.x,z:d.z,yaw:Number.isFinite(d.yaw)?d.yaw:0,person:d.person==='third'?'third':'first'};return true;
  }
  function teleport(roomId){
   const r=s.layout.rooms.find(v=>v.id===roomId);if(!r)return false;
   st.level=r.level;st.x=r.cx;st.z=r.cz;updateDoors();updateCamera();updateUI();opts.changed();return true;
  }
  function setPose(d){
   if(!d)return false;
   if(Number.isInteger(d.level))st.level=d.level;
   if(Number.isFinite(d.x))st.x=d.x;if(Number.isFinite(d.z))st.z=d.z;
   if(Number.isFinite(d.yaw))st.yaw=d.yaw;if(d.person==='first'||d.person==='third')st.person=d.person;
   updateDoors();updateCamera();updateUI();return true;
  }
  function state(){return{enabled:st.enabled,level:st.level,x:st.x,z:st.z,yaw:st.yaw,pitch:st.pitch,person:st.person,room:roomName(),avatarVisible:avatar?avatar.visible:null,
   model:avatarRig?'humanoid':CH?'fallback':'unavailable',avatarParts:avatar?countNodes(avatar):0,residentParts:resident?countNodes(resident):0,
   cast:castRigs.map(c=>c.kind),castParts:castNodes.map(n=>countNodes(n)),
   avatarPose:avatarRig?{armL:+avatarRig.parts.armL.rotation.x.toFixed(3),legL:+avatarRig.parts.legL.rotation.x.toFixed(3)}:null,
   walls:walls.length,obstacles:(obstacles.get(st.level)||[]).length,
   walk:{radius,doorGapMargin:DOOR_GAP_MARGIN,obb:(obstacles.get(st.level)||[]).filter(b=>b.obb).length},
   pending:pending?{...pending}:null,resident:residentSpot?{...residentSpot,visible:!!resident}:null,nearResident:nearResident(),suspended};}

  buildUI();
  const canvas=s.renderer.domElement;
  canvas.addEventListener('pointerdown',e=>{
   if(!st.enabled||!opts.canPlay())return;
   e.stopImmediatePropagation();e.preventDefault();
   look={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);
  },true);
  canvas.addEventListener('pointermove',e=>{
   if(!st.enabled||!look||look.id!==e.pointerId)return;
   e.stopImmediatePropagation();
   st.yaw+=(e.clientX-look.x)*.006;st.pitch=clamp(st.pitch-(e.clientY-look.y)*.004,-.75,.75);
   look.x=e.clientX;look.y=e.clientY;
  },true);
  const stopLook=e=>{if(look&&look.id===e.pointerId){e.stopImmediatePropagation();look=null;}};
  canvas.addEventListener('pointerup',stopLook,true);canvas.addEventListener('pointercancel',stopLook,true);
  const norm=k=>k==='arrowup'?'w':k==='arrowdown'?'s':k==='arrowleft'?'a':k==='arrowright'?'d':k;
  window.addEventListener('keydown',e=>{
   if(!st.enabled||!opts.canPlay())return;
   if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
   const k=norm(e.key.toLowerCase());
   if(suspended){if(k==='escape')return;if(['t','w','a','s','d','shift','e','f','g'].includes(k)){e.stopImmediatePropagation();e.preventDefault();}return;}
   if(['w','a','s','d','shift','e','f','g','t','escape'].includes(k)){e.stopImmediatePropagation();e.preventDefault();}
   if(k==='escape'||k==='g'){exit();return;}
   if(k==='e'){toggleDoor();return;}
   if(k==='f'){togglePerson();return;}
   if(k==='t'){talk();return;}
   keys.add(k);
  },true);
  window.addEventListener('keyup',e=>{if(!st.enabled)return;keys.delete(norm(e.key.toLowerCase()));},true);
  window.addEventListener('blur',()=>keys.clear());
  function frame(now){requestAnimationFrame(frame);const dt=(now-last)/1000;last=now;if(st.enabled&&!document.hidden&&opts.canPlay())step(dt);}
  requestAnimationFrame(frame);
  return{enter,exit,toggle,step,rebuild,snapshot,restore,teleport,setPose,toggleDoor,togglePerson,talk,suspend,nearResident,state,
   doors:()=>doors.map(d=>({level:d.level,axis:d.axis,fixed:d.fixed,center:d.center,width:d.width,open:d.open,manual:d.manual,angle:d.node?d.node.rotation.y:0})),
   canStand,roomName,sightBlocked,characters:CH?{list:()=>CH.list(),build:k=>CH.build({kind:k}),cast:()=>castRigs.map(c=>c.kind)}:null,
   // 演員表：給即時對話層（game-chatter.js）用，回傳真實節點與骨架，不複製任何東西
   actors:()=>{
    const out=[];
    if(avatar)out.push({id:'player',kind:'designer',name:'你',node:avatar,rig:avatarRig,head:1.70,self:true});
    if(resident){
     const info=opts.residentInfo&&opts.residentInfo();
     out.push({id:'resident',kind:'neighbor',name:(info&&info.name)||'住戶',node:resident,rig:residentRig,head:1.62});
    }
    for(let i=0;i<castNodes.length;i++){
     const kind=castKinds[i]||'cast';
     out.push({id:kind,name:kind==='cat'?'貓':'阿哲',kind,node:castNodes[i],rig:castRigs[i]?castRigs[i].rig:null,head:kind==='cat'?.46:1.62});
    }
    return out;
   },
   get enabled(){return st.enabled;}};
 }
 window.JingjuExplore={create};
})();
