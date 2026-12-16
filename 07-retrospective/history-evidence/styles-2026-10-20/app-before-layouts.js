import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { STYLE_INFO, REFERENCES, EXTRA_FURNITURE, PRESETS, createStyledFurniture } from './style-furniture.js';

const $ = id => document.getElementById(id);
const stage = $('viewport');
const palette = [['#e2d9c9','奶油白'],['#82937c','鼠尾草'],['#b77d60','焦糖棕'],['#b1a799','砂岩灰'],['#516766','深青灰'],['#315e89','海岸蓝'],['#aa3731','砖红'],['#262b2e','炭黑'],['#f1e7cf','和纸白'],['#c5a169','藤本色']];
const library = [
 {kind:'sofa',name:'云朵三人沙发',category:'seat',meta:'SOFA · 2.6 m',en:'SOFA COLLECTION',color:'#e2d9c9'},
 {kind:'chair',name:'弧线休闲椅',category:'seat',meta:'LOUNGE · 0.9 m',en:'LOUNGE CHAIR',color:'#82937c'},
 {kind:'coffee',name:'原木圆茶几',category:'table',meta:'TABLE · 0.9 m',en:'WOODEN TABLE',color:'#b99269'},
 {kind:'cabinet',name:'格栅边柜',category:'table',meta:'CABINET · 1.6 m',en:'OAK SIDEBOARD',color:'#b99269'},
 {kind:'plant',name:'橄榄绿植',category:'decor',meta:'PLANT · 1.6 m',en:'GREEN COLLECTION',color:'#4c6c46'},
 {kind:'lamp',name:'暖光落地灯',category:'decor',meta:'LIGHT · 1.7 m',en:'FLOOR LIGHTING',color:'#e2d9c9'},
 {kind:'rug',name:'羊毛编织地毯',category:'decor',meta:'RUG · 2.5 m',en:'TEXTILE COLLECTION',color:'#d4c8b2'},
 {kind:'side',name:'蘑菇边几',category:'table',meta:'SIDE TABLE · 0.5 m',en:'ACCENT TABLE',color:'#b77d60'}
];
library.forEach(d=>{d.style='warm';d.ref='landbond';if(d.kind==='lamp')d.category='lighting';});
library.push(...EXTRA_FURNITURE);
let activeTheme='warm';
let renderer,scene,camera,controls,sun,selectionBox,grid,selected=null,mode='view',view='perspective';
let dirty=false,floorMode='oak',wallColor='#e6e1d8',lightStrength=80,shadowEnabled=true,idCounter=0,lastFit=null;
let items=[],walls=[],floor,thumbs={},drag=null,down=null,toastTimer;
const ray = new THREE.Raycaster(), pointer=new THREE.Vector2(), ground=new THREE.Plane(new THREE.Vector3(0,1,0),0);
const box = new THREE.Box3(), reusable=new THREE.Vector3();
const mats={};
function material(color,roughness=.8){return new THREE.MeshStandardMaterial({color,roughness,metalness:0});}
function seedRandom(seed=73){return()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
function texture(type){
 const c=document.createElement('canvas');c.width=512;c.height=512;const ctx=c.getContext('2d'),rand=seedRandom();
 if(type==='rug'){
  ctx.fillStyle='#e9e4da';ctx.fillRect(0,0,512,512);
  for(let i=0;i<512;i+=3){ctx.strokeStyle=i%2?'#cdc5b95e':'#ffffff6b';ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,512);ctx.stroke();ctx.beginPath();ctx.moveTo(0,i);ctx.lineTo(512,i);ctx.stroke();}
  ctx.strokeStyle='#a4937b60';ctx.lineWidth=2;ctx.strokeRect(22,22,468,468);ctx.strokeRect(30,30,452,452);
 }else if(type==='stone'){
  ctx.fillStyle='#c8c5bb';ctx.fillRect(0,0,512,512);
  for(let i=0;i<16000;i++){const v=120+rand()*90;ctx.fillStyle=`rgba(${v},${v},${v},.06)`;ctx.fillRect(rand()*512,rand()*512,rand()*3+1,rand()*3+1);}
 }else{
  const walnut=type==='walnut';ctx.fillStyle=walnut?'#80634a':'#c2a47e';ctx.fillRect(0,0,512,512);
  for(let p=0;p<8;p++){const y=p*64;ctx.fillStyle=`rgba(${walnut?'220,176,111':'247,221,169'},${rand()*.13})`;ctx.fillRect(0,y,512,64);
   ctx.fillStyle='#5a49302c';ctx.fillRect(0,y,512,2);const joint=rand()*420+40;ctx.fillRect(joint,y,1,64);
   for(let i=0;i<40;i++){const yy=y+rand()*64;ctx.strokeStyle=rand()>.5?'#fff1cd1b':'#6651381e';ctx.lineWidth=rand()*.8+.3;ctx.beginPath();ctx.moveTo(0,yy);ctx.bezierCurveTo(180,yy+rand()*5,290,yy-rand()*5,512,yy+1);ctx.stroke();}
  }
 }
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;
 if(type!=='rug')t.repeat.set(1.8,1.8);t.anisotropy=4;return t;
}
const textures={oak:texture('oak'),walnut:texture('walnut'),stone:texture('stone'),rug:texture('rug')};
function mesh(geometry,mat,position,parent){const m=new THREE.Mesh(geometry,mat);m.position.set(...position);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function cube(w,h,d,mat,x,y,z,parent,r=0){return mesh(r?new RoundedBoxGeometry(w,h,d,3,r):new THREE.BoxGeometry(w,h,d),mat,[x,y,z],parent);}
function cylinder(rt,rb,h,mat,x,y,z,parent,segments=40){return mesh(new THREE.CylinderGeometry(rt,rb,h,segments),mat,[x,y,z],parent);}
function sphere(rx,ry,rz,mat,x,y,z,parent){const m=mesh(new THREE.SphereGeometry(1,20,14),mat,[x,y,z],parent);m.scale.set(rx,ry,rz);return m;}
function stem(a,b,r,mat,parent){const dir=new THREE.Vector3().subVectors(b,a);const m=mesh(new THREE.CylinderGeometry(r*.65,r,dir.length(),8),mat,[0,0,0],parent);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());return m;}
function makeFurniture(kind,color){
 const styled=createStyledFurniture(kind,color);if(styled)return styled;
 const group=new THREE.Group(),def=library.find(v=>v.kind===kind);const main=material(color||def.color),wood=material('#947453'),dark=material('#48473d');
 group.userData={kind,color:color||def.color,name:def.name,editableMaterials:[main]};
 if(kind==='sofa'){
  cube(2.6,.23,.91,main,0,.32,0,group,.09);
  for(const x of [-.91,0,.91])cube(.84,.24,.74,main,x,.54,.12,group,.1);
  cube(2.55,.7,.26,main,0,.78,-.36,group,.1);
  cube(.24,.53,.94,main,-1.25,.63,.02,group,.09);cube(.24,.53,.94,main,1.25,.63,.02,group,.09);
  for(const x of [-1.07,1.07])for(const z of [-.32,.32])cylinder(.035,.027,.23,wood,x,.12,z,group,12);
  const a=cube(.41,.4,.15,material('#7e8b77'),-.79,.87,-.12,group,.075);a.rotation.z=-.14;a.rotation.x=-.15;
  const b=cube(.42,.41,.14,material('#b17e62'),.82,.87,-.12,group,.075);b.rotation.z=.15;b.rotation.x=-.15;
  cube(.34,.32,.14,material('#ede6d5'),.43,.82,-.1,group,.065).rotation.z=-.1;
 }else if(kind==='chair'){
  cube(.78,.23,.77,main,0,.43,0,group,.12);cube(.81,.58,.2,main,0,.77,-.34,group,.1);
  cube(.15,.4,.78,main,-.4,.64,.01,group,.07);cube(.15,.4,.78,main,.4,.64,.01,group,.07);
  for(const x of [-.29,.29])for(const z of [-.28,.28])cylinder(.034,.026,.32,wood,x,.16,z,group,12);
  cube(.38,.33,.12,material('#d3c5aa'),0,.74,-.14,group,.075).rotation.z=.14;
 }else if(kind==='coffee'){
  cylinder(.49,.49,.065,main,0,.44,0,group);cylinder(.28,.35,.4,wood,0,.2,0,group);
  cube(.19,.026,.23,material('#b87958'),-.13,.49,.04,group,.006).rotation.y=.18;
  cube(.16,.023,.21,material('#e3dbcb'),-.12,.52,.04,group,.005).rotation.y=.1;
  cylinder(.052,.042,.065,material('#eae0cc'),.18,.51,.07,group);cylinder(.04,.04,.003,material('#65503b'),.18,.545,.07,group);
  cylinder(.09,.07,.07,material('#8d9477'),.03,.51,-.16,group);
 }else if(kind==='cabinet'){
  cube(1.65,.64,.48,main,0,.46,0,group,.035);
  for(let i=0;i<30;i++)cube(.024,.52,.025,wood,-.77+i*.053,.46,.245,group,.005);
  cube(1.72,.045,.54,main,0,.8,0,group,.014);
  for(const x of [-.63,.63])for(const z of [-.16,.16])cylinder(.025,.02,.17,dark,x,.085,z,group,10);
  const vase=material('#d9d1bf');cylinder(.055,.115,.2,vase,-.53,.92,0,group);sphere(.105,.08,.105,vase,-.53,.88,0,group);
  for(let i=0;i<3;i++)stem(new THREE.Vector3(-.53,1,0),new THREE.Vector3(-.62+i*.08,1.27+i*.035,0),.009,wood,group);
  cube(.27,.035,.23,material('#697560'),.44,.846,.01,group);cube(.22,.045,.19,material('#dbcab0'),.44,.887,.01,group);
 }else if(kind==='plant'){
  const pot=material('#c8bba5');cylinder(.18,.135,.35,pot,0,.175,0,group);cylinder(.158,.158,.018,material('#514637'),0,.351,0,group);
  const tree=material('#78644b');stem(new THREE.Vector3(0,.3,0),new THREE.Vector3(.02,1.54,0),.022,tree,group);
  const rand=seedRandom(37);
  for(let i=0;i<16;i++){const angle=i*2.4,y=.72+i*.048;const end=new THREE.Vector3(Math.sin(angle)*(.18+rand()*.14),y+.15,Math.cos(angle)*(.18+rand()*.14));stem(new THREE.Vector3(0,y-.15,0),end,.006,tree,group);
   for(let j=0;j<3;j++){const leaf=sphere(.055,.15,.023,main,end.x+(rand()-.5)*.12,end.y+(rand()-.5)*.14,end.z+(rand()-.5)*.12,group);leaf.rotation.set(rand(),angle+rand(),(rand()-.5)*1.4);}
  }
 }else if(kind==='lamp'){
  cylinder(.22,.24,.045,dark,0,.025,0,group);cylinder(.015,.02,1.46,dark,0,.76,0,group,16);
  const shade=new THREE.MeshStandardMaterial({color:color||'#e2d9c9',roughness:.9,side:THREE.DoubleSide,emissive:'#bd974f',emissiveIntensity:.15});group.userData.editableMaterials.push(shade);
  cylinder(.2,.31,.32,shade,0,1.56,0,group);sphere(.07,.07,.07,material('#faf0cd'),0,1.41,0,group);
 }else if(kind==='rug'){
  main.map=textures.rug;cube(2.5,.025,1.95,main,0,.025,0,group,.01);
 }else if(kind==='side'){
  cylinder(.26,.26,.055,main,0,.52,0,group);cylinder(.105,.17,.49,main,0,.25,0,group);
  cylinder(.055,.07,.14,material('#ded8c9'),0,.62,0,group);sphere(.08,.1,.08,material('#ded8c9'),0,.6,0,group);
 }
 return group;
}
function artTexture(){const c=document.createElement('canvas');c.width=256;c.height=320;const x=c.getContext('2d');x.fillStyle='#ece5d8';x.fillRect(0,0,256,320);x.fillStyle='#788572';x.beginPath();x.ellipse(137,181,80,124,-.45,0,7);x.fill();x.fillStyle='#c89973';x.beginPath();x.arc(82,97,47,0,7);x.fill();x.fillStyle='#eee7da';x.fillRect(65,180,22,140);x.strokeStyle='#4d5c49';x.lineWidth=3;x.beginPath();x.moveTo(100,310);x.quadraticCurveTo(210,170,170,25);x.stroke();const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
function makeRoom(){
 const room=new THREE.Group();scene.add(room);
 floor=cube(6.12,.16,4.92,new THREE.MeshStandardMaterial({map:textures.oak,roughness:.82}),0,-.095,0,room,.025);
 const wallmat=material(wallColor);walls.push(cube(6.14,2.75,.12,wallmat,0,1.335,-2.46,room));walls.push(cube(.12,2.75,4.95,wallmat,-3.06,1.335,0,room));
 const trim=material('#d3ccc0');cube(6,.09,.045,trim,0,.055,-2.365,room);cube(.045,.09,4.8,trim,-2.965,.055,0,room);
 // Rear wall glazing and curtains.
 const frame=material('#ddd6c9');cube(1.83,1.73,.1,frame,-1.77,1.58,-2.35,room,.015);
 const windowMat=material('#c4d6cf');windowMat.emissive.set('#d3e3d9');windowMat.emissiveIntensity=.24;
 cube(1.64,1.55,.015,windowMat,-1.77,1.58,-2.286,room);
 cube(.055,1.62,.045,frame,-1.77,1.58,-2.25,room);cube(1.7,.055,.045,frame,-1.77,1.58,-2.25,room);
 cube(1.98,.08,.28,frame,-1.77,.72,-2.28,room,.013);
 const curtain=material('#e5dfcf');
 for(const side of [-1,1])for(let i=0;i<5;i++){const m=cylinder(.037,.05,2.03,curtain,-1.77+side*.86+(i-2)*.045,1.55,-2.15,room,14);m.castShadow=false;}
 cube(2.18,.035,.035,material('#978c74'),-1.77,2.59,-2.15,room);
 // Framed art over the sofa.
 cube(.82,1.08,.065,material('#96785b'),.45,1.85,-2.335,room,.01);
 const art=new THREE.Mesh(new THREE.PlaneGeometry(.73,.99),new THREE.MeshStandardMaterial({map:artTexture(),roughness:1}));art.position.set(.45,1.85,-2.292);room.add(art);
 cube(.51,.68,.06,material('#998465'),1.28,1.85,-2.335,room,.01);
 const small=new THREE.Mesh(new THREE.PlaneGeometry(.44,.61),new THREE.MeshStandardMaterial({map:artTexture(),color:'#e8d1b7'}));small.position.set(1.28,1.85,-2.296);room.add(small);
 // Low architectural wall shelf.
 cube(.24,.06,1.1,material('#ad916f'),-2.86,1.43,.12,room,.012);
 cylinder(.075,.1,.2,material('#d4c7af'),-2.84,1.56,.19,room);cube(.15,.17,.13,material('#75816d'),-2.85,1.545,-.23,room);
 grid=new THREE.GridHelper(6,24,0x7a8f77,0xacb6a3);grid.scale.z=.8;grid.position.y=.014;grid.material.transparent=true;grid.material.opacity=.26;grid.visible=false;scene.add(grid);
 const base=cube(200,.02,200,material('#eeeae3'),0,-.21,0,scene);base.castShadow=false;
}
function markDirty(){dirty=true;$('saveState').textContent='有未保存的调整';}
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2600);}
function setCount(){$('objectCount').textContent=`${items.length} 件家具`;}
function add(kind,x,z,angle=0,color,quiet=false){
 const item=makeFurniture(kind,color);item.userData.id=++idCounter;item.position.set(x,0,z);item.rotation.y=angle;scene.add(item);items.push(item);constrain(item);setCount();
 if(!quiet){select(item);markDirty();toast(`已添加${item.userData.name}`);}return item;
}
function constrain(item){
 item.updateMatrixWorld(true);box.setFromObject(item);let dx=0,dz=0;
 if(box.min.x < -2.96)dx=-2.96-box.min.x;if(box.max.x+dx>2.96)dx+=2.96-(box.max.x+dx);
 if(box.min.z < -2.36)dz=-2.36-box.min.z;if(box.max.z+dz>2.36)dz+=2.36-(box.max.z+dz);
 item.position.x+=dx;item.position.z+=dz;item.updateMatrixWorld(true);return Math.abs(dx)+Math.abs(dz)>.001;
}
function syncPanel(){
 const enabled=!!selected;for(const id of ['posX','posZ','rotation','rotateSelected','duplicate','remove'])$(id).disabled=!enabled;
 $('swatches').querySelectorAll('button').forEach(b=>b.disabled=!enabled);
 if(!selected){$('selectedName').textContent='选择一件家具';$('selectedType').textContent='CLICK TO SELECT';$('selectionTag').textContent='未选择';$('selectedPreview').src=thumbs.sofa||'';$('selectedStyle').textContent='点击家具了解风格';$('referenceSelected').disabled=true;selectionBox.visible=false;return;}
 const d=selected.userData,def=library.find(x=>x.kind===d.kind);$('selectedPreview').src=thumbs[d.kind]||'';$('selectedName').textContent=d.name;$('selectedType').textContent=def.en;$('selectionTag').textContent='已选择';$('selectedStyle').textContent=STYLE_INFO[def.style].name+' · '+(def.category==='lighting'?'灯具':def.category==='seat'?'座椅沙发':def.category==='table'?'桌柜':'装饰');$('referenceSelected').disabled=false;
 $('posX').value=selected.position.x.toFixed(2);$('posZ').value=selected.position.z.toFixed(2);const deg=Math.round(THREE.MathUtils.radToDeg(selected.rotation.y)%360+360)%360;$('rotation').value=deg;$('rotationValue').textContent=deg+'°';
 $('colorName').textContent=palette.find(v=>v[0]===d.color)?.[1]||'原始配色';
 $('swatches').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.color===d.color));
 selectionBox.setFromObject(selected);selectionBox.visible=true;
}
function select(item){selected=item;syncPanel();}
function createThumbs(){
 const ts=new THREE.Scene();ts.background=new THREE.Color('#e6e6df');ts.add(new THREE.HemisphereLight('#fff8e9','#a0a995',2.5));const l=new THREE.DirectionalLight('#fff5e1',3);l.position.set(3,6,4);ts.add(l);
 const tc=new THREE.PerspectiveCamera(35,1.4,.01,50);
 renderer.setPixelRatio(1);renderer.setSize(224,160,false);
 for(const def of library){const obj=makeFurniture(def.kind);ts.add(obj);box.setFromObject(obj);const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());const distance=Math.max(size.x/1.4,size.y,size.z)*2.35;tc.position.copy(center).add(new THREE.Vector3(1,.72,1.5).normalize().multiplyScalar(distance));tc.lookAt(center);renderer.render(ts,tc);thumbs[def.kind]=renderer.domElement.toDataURL('image/png');ts.remove(obj);disposeObject(obj);}
}
function disposeObject(obj){const materialSet=new Set();obj.traverse(m=>{if(m.isMesh){m.geometry.dispose();(Array.isArray(m.material)?m.material:[m.material]).forEach(v=>materialSet.add(v));}});materialSet.forEach(m=>m.dispose());}
function renderCatalog(){
 const query=$('search').value.trim().toLowerCase(),filter=document.querySelector('[data-filter].active')?.dataset.filter||'all',style=$('styleFilter').value;
 const list=library.filter(d=>(style==='all'||d.style===style)&&(filter==='all'||d.category===filter)&&(!query||[d.name,d.meta,STYLE_INFO[d.style].name,d.en].join(' ').toLowerCase().includes(query)));
 const info=STYLE_INFO[style];$('styleDescription').textContent=info?info.description:'33 款家具，探索不同材质与空间性格。';$('applyStyle').disabled=style==='all';$('collectionTitle').textContent=info?info.en:'STYLE COLLECTIONS';
 $('catalogCount').textContent=`精选家具 · ${list.length}`;$('furnitureGrid').innerHTML='';
 for(const def of list){const b=document.createElement('button');b.className='furniture-card';b.dataset.kind=def.kind;b.setAttribute('aria-label','添加'+def.name);b.innerHTML=`<div class="thumb-wrap"><img alt="${def.name}" src="${thumbs[def.kind]}"></div><span class="add-mark">+</span><span class="card-name">${def.name}</span><span class="card-meta">${def.meta}</span><span class="style-badge">${STYLE_INFO[def.style].name}</span>`;b.onclick=()=>{if(items.length>=35){toast('当前最多可布置 35 件家具');return;}const offset=(items.length%5)*.2;add(def.kind,offset,.65+offset);};$('furnitureGrid').append(b);}
 if(!list.length)$('furnitureGrid').innerHTML='<p class="no-results">未找到匹配的家具</p>';
}
function applyTheme(theme,ask=true){
 if(!STYLE_INFO[theme])return;
 if(ask&&!window.confirm('应用'+STYLE_INFO[theme].name+'搭配？这将替换当前家具布局，请先保存需要保留的方案。'))return;
 select(null);items.forEach(o=>{scene.remove(o);disposeObject(o);});items=[];
 for(const [kind,x,z,a]of PRESETS[theme])add(kind,x,z,a,undefined,true);
 setFloor(STYLE_INFO[theme].floor,false);setWall(STYLE_INFO[theme].wall,false);setLight(theme==='bauhaus'?95:80,false);
 activeTheme=theme;updateThemeTitle();setView('perspective');select(items.find(o=>o.userData.kind.includes('sofa'))||items[0]);markDirty();toast('已应用'+STYLE_INFO[theme].name+'客厅搭配');
}
function updateThemeTitle(){const titles={warm:'暖木 · 自在客厅',tropical:'藤影 · 热带日常',nanyang:'南洋 · 木色旧时光',bauhaus:'构成 · 几何生活',japanese:'和室 · 静谧木光',mediterranean:'海岸 · 蓝白假日'};$('sceneTitle').textContent=titles[activeTheme]||titles.warm;}
function showReferences(selectedOnly=false){
 const def=selected?library.find(d=>d.kind===selected.userData.kind):null;
 const entries=selectedOnly&&def?[[def.ref,REFERENCES[def.ref]]]:Object.entries(REFERENCES);
 $('referencesTitle').textContent=selectedOnly&&def?def.name+'的设计参考':'家具网站与设计参考';
 $('referenceList').innerHTML=entries.map(([key,r])=>`<article class="reference-entry"><span>${r.brand}</span><h3>${r.title}</h3><p>${r.detail}</p><a href="${r.url}" target="_blank" rel="noopener noreferrer">访问已核对的官网页面 ↗</a></article>`).join('');
 $('referencesDialog').showModal();
}
function setFloor(value,changed=true){floorMode=value;floor.material.map=textures[value];floor.material.needsUpdate=true;document.querySelectorAll('[data-floor]').forEach(b=>b.classList.toggle('active',b.dataset.floor===value));if(changed)markDirty();}
function setWall(color,changed=true){wallColor=color;walls.forEach(w=>w.material.color.set(color));const names=['暖白','鼠尾草','砂岩灰','浅陶土'];document.querySelectorAll('[data-wall]').forEach((b,i)=>{b.classList.toggle('active',b.dataset.wall===color);if(b.dataset.wall===color)$('wallName').textContent=names[i];});if(changed)markDirty();}
function setLight(value,changed=true){lightStrength=value;sun.intensity=value/80*3.2;renderer.toneMappingExposure=.92+value/800;$('light').value=value;$('lightValue').textContent=value+'%';if(changed)markDirty();}
function setShadows(value,changed=true){shadowEnabled=value;sun.castShadow=value;renderer.shadowMap.enabled=value;scene.traverse(o=>{if(o.isMesh)o.material.needsUpdate=true;});$('shadows').checked=value;if(changed)markDirty();}
function setView(value){view=value;document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===value));const ratio=stage.clientWidth/stage.clientHeight;const scale=Math.max(1,1.04/ratio);controls.target.set(0,.45,0);if(value==='top'){camera.position.set(.01,15*scale,.01);controls.target.set(0,0,0);}else camera.position.set(8.8*scale,7.9*scale,10.8*scale);controls.update();}
function setMode(value){mode=value;document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===value));$('interactionHint').textContent=value==='move'?'拖动家具调整位置 · 空白区域仍可旋转视角':'拖动空白区域旋转视角 · 滚轮缩放 · 点击选择家具';renderer.domElement.style.cursor=value==='move'?'grab':'auto';}
function pick(event){const rect=renderer.domElement.getBoundingClientRect();pointer.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(pointer,camera);const hits=ray.intersectObjects(items,true);if(!hits.length)return null;let o=hits[0].object;while(o.parent&&!items.includes(o))o=o.parent;return items.includes(o)?o:null;}
function bindCanvas(){
 const canvas=renderer.domElement;
 canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;const hit=pick(e);down={x:e.clientX,y:e.clientY,hit};if(hit&&mode==='move'){select(hit);ray.ray.intersectPlane(ground,reusable);drag={item:hit,offset:hit.position.clone().sub(reusable),moved:false};controls.enabled=false;canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';}},true);
 canvas.addEventListener('pointermove',e=>{if(!drag)return;pick(e);if(ray.ray.intersectPlane(ground,reusable)){drag.item.position.copy(reusable).add(drag.offset);drag.item.position.y=0;constrain(drag.item);drag.moved=true;syncPanel();}});
 const end=e=>{if(drag){if(drag.moved)markDirty();drag=null;controls.enabled=true;canvas.style.cursor=mode==='move'?'grab':'auto';}else if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<5)select(down.hit);down=null;};
 canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',()=>{drag=null;down=null;controls.enabled=true;});
}
function removeSelected(){if(!selected)return;const item=selected;items=items.filter(v=>v!==item);scene.remove(item);disposeObject(item);select(null);setCount();markDirty();toast('已删除家具');}
function save(){try{const data={version:1,items:items.map(o=>({kind:o.userData.kind,color:o.userData.color,x:o.position.x,z:o.position.z,angle:o.rotation.y})),floor:floorMode,wall:wallColor,light:lightStrength,shadows:shadowEnabled,theme:activeTheme};localStorage.setItem('jingju-studio-v1',JSON.stringify(data));dirty=false;$('saveState').textContent='已保存到本机';toast('方案已保存在当前浏览器');}catch(e){toast('浏览器存储不可用，方案未保存');}}
function validSave(d){return d&&d.version===1&&Array.isArray(d.items)&&d.items.length<=35&&['oak','walnut','stone'].includes(d.floor)&&/^#[0-9a-f]{6}$/i.test(d.wall)&&Number.isFinite(d.light)&&d.light>=20&&d.light<=140&&typeof d.shadows==='boolean'&&d.items.every(o=>library.some(l=>l.kind===o.kind)&&/^#[0-9a-f]{6}$/i.test(o.color)&&[o.x,o.z,o.angle].every(Number.isFinite)&&Math.abs(o.x)<=3&&Math.abs(o.z)<=2.4&&Math.abs(o.angle)<=Math.PI*100);}
function restore(){try{const text=localStorage.getItem('jingju-studio-v1');if(!text){toast('还没有保存的方案，请先保存');return;}const d=JSON.parse(text);if(!validSave(d)){toast('保存的数据不完整，当前场景已保留');return;}if(dirty&&!window.confirm('恢复已保存方案？当前未保存的调整将被替换。'))return;select(null);items.forEach(o=>{scene.remove(o);disposeObject(o);});items=[];d.items.forEach(o=>add(o.kind,o.x,o.z,o.angle,o.color,true));setFloor(d.floor,false);setWall(d.wall,false);setLight(d.light,false);setShadows(d.shadows,false);activeTheme=STYLE_INFO[d.theme]?d.theme:'warm';updateThemeTitle();dirty=false;$('saveState').textContent='已恢复本地方案';select(items.find(o=>o.userData.kind==='sofa')||items[0]||null);toast('已恢复保存的布局');}catch(e){toast('未能读取保存的方案，当前场景已保留');}}
function bindUI(){
 for(const [key,info]of Object.entries(STYLE_INFO)){const o=document.createElement('option');o.value=key;o.textContent=info.name+' · '+library.filter(d=>d.style===key).length+'款';$('styleFilter').append(o);}
 $('styleFilter').onchange=renderCatalog;$('applyStyle').onclick=()=>applyTheme($('styleFilter').value);
 $('references').onclick=()=>showReferences(false);$('referenceSelected').onclick=()=>showReferences(true);$('closeReferences').onclick=()=>$('referencesDialog').close();
 for(const [color,name]of palette){const b=document.createElement('button');b.style.setProperty('--swatch',color);b.dataset.color=color;b.setAttribute('aria-label',name+'家具配色');b.onclick=()=>{if(!selected)return;selected.userData.color=color;selected.userData.editableMaterials.forEach(m=>m.color.set(color));markDirty();syncPanel();};$('swatches').append(b);}
 document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-filter]').forEach(x=>x.classList.remove('active'));b.classList.add('active');renderCatalog();});$('search').oninput=renderCatalog;
 document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
 document.querySelectorAll('[data-floor]').forEach(b=>b.onclick=()=>setFloor(b.dataset.floor));document.querySelectorAll('[data-wall]').forEach(b=>b.onclick=()=>setWall(b.dataset.wall));
 for(const [id,axis]of [['posX','x'],['posZ','z']])$(id).onchange=()=>{if(!selected)return;const value=Number($(id).value);if(!Number.isFinite(value))return syncPanel();selected.position[axis]=THREE.MathUtils.clamp(value,-4,4);const limited=constrain(selected);markDirty();syncPanel();if(limited)toast('已将家具限制在房间范围内');};
 $('rotation').oninput=()=>{if(!selected)return;selected.rotation.y=THREE.MathUtils.degToRad(Number($('rotation').value));constrain(selected);markDirty();syncPanel();};
 $('rotateSelected').onclick=()=>{if(!selected)return;selected.rotation.y+=Math.PI/4;constrain(selected);markDirty();syncPanel();};
 $('duplicate').onclick=()=>{if(!selected)return;if(items.length>=35)return toast('当前最多可布置 35 件家具');add(selected.userData.kind,selected.position.x+.35,selected.position.z+.35,selected.rotation.y,selected.userData.color);};$('remove').onclick=removeSelected;
 $('light').oninput=()=>setLight(Number($('light').value));$('shadows').onchange=()=>setShadows($('shadows').checked);
 $('save').onclick=save;$('restore').onclick=restore;$('resetView').onclick=()=>{setView('perspective');toast('已重置视角');};
 $('toggleGrid').onclick=()=>{grid.visible=!grid.visible;$('toggleGrid').setAttribute('aria-pressed',String(grid.visible));};
 $('screenshot').onclick=()=>{const visible=selectionBox.visible;selectionBox.visible=false;renderer.render(scene,camera);const a=document.createElement('a');a.href=renderer.domElement.toDataURL('image/png');a.download='境居-客厅设计.png';a.click();selectionBox.visible=visible;toast('场景图片已导出');};
 $('help').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=$('gotIt').onclick=()=>$('helpDialog').close();
 function navigate(id,target){document.querySelectorAll('.rail-btn').forEach(b=>b.classList.remove('active'));$(id).classList.add('active');$(target).scrollIntoView({block:'nearest',behavior:'smooth'});}
 $('libraryNav').onclick=()=>navigate('libraryNav','furnitureGrid');$('sceneNav').onclick=()=>navigate('sceneNav','roomSettings');$('lightNav').onclick=()=>navigate('lightNav','lightingSettings');
 window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||$('helpDialog').open||$('referencesDialog').open)return;if(e.key.toLowerCase()==='v')setMode('view');if(e.key.toLowerCase()==='m')setMode('move');if(e.key==='Escape')select(null);if(e.key==='Delete'){e.preventDefault();removeSelected();}});
}
function resize(){const w=stage.clientWidth,h=stage.clientHeight,fit=Math.max(1,1.04/(w/h));if(lastFit!==null&&controls&&Math.abs(fit-lastFit)>.001){camera.position.sub(controls.target).multiplyScalar(fit/lastFit).add(controls.target);controls.update();}lastFit=fit;renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}
function init(){
 renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setClearColor('#eeeae3');renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;renderer.domElement.setAttribute('aria-label','三维客厅画布');stage.append(renderer.domElement);
 scene=new THREE.Scene();scene.background=new THREE.Color('#eeeae3');camera=new THREE.PerspectiveCamera(37,1,.1,120);
 scene.add(new THREE.HemisphereLight('#fffbf1','#b1b5a0',2.25));sun=new THREE.DirectionalLight('#fff3d6',3.2);sun.position.set(-3.5,7.8,4);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-6;sun.shadow.camera.right=6;sun.shadow.camera.top=6;sun.shadow.camera.bottom=-6;sun.shadow.normalBias=.035;sun.shadow.bias=-.00015;sun.shadow.radius=4;scene.add(sun);
 const fill=new THREE.DirectionalLight('#e3edea',.7);fill.position.set(4,3,-2);scene.add(fill);
 makeRoom();controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.08;controls.minDistance=5;controls.maxDistance=37;controls.maxPolarAngle=Math.PI/2-.06;controls.target.set(0,.45,0);
 selectionBox=new THREE.BoxHelper(new THREE.Object3D(),0x729d7a);selectionBox.material.transparent=true;selectionBox.material.opacity=.72;selectionBox.material.depthTest=false;selectionBox.renderOrder=10;scene.add(selectionBox);
 createThumbs();resize();setView('perspective');
 add('rug',.03,.42,0,'#e2d9c9',true);const sofa=add('sofa',.1,-1.7,0,undefined,true);
 add('chair',-1.72,.15,.3,undefined,true);add('coffee',.15,.42,0,undefined,true);
 add('cabinet',2.57,-.47,-Math.PI/2,undefined,true);add('plant',2.32,-1.86,0,undefined,true);add('lamp',-1.8,-1.5,0,undefined,true);add('side',-1.26,1.38,0,undefined,true);
 bindUI();renderCatalog();select(sofa);bindCanvas();setLight(80,false);$('loading').remove();
 new ResizeObserver(()=>{resize();}).observe(stage);
 let last=performance.now(),frames=0;function loop(now){requestAnimationFrame(loop);controls.update();renderer.render(scene,camera);frames++;if(now-last>1200){$('fps').textContent=Math.round(frames*1000/(now-last))+' FPS';last=now;frames=0;}}requestAnimationFrame(loop);
 window.__studio={library,STYLE_INFO,applyTheme,makeFurniture,get items(){return items;},get selected(){return selected;},get state(){return{floor:floorMode,wall:wallColor,light:lightStrength,shadows:shadowEnabled,mode,view,dirty,theme:activeTheme};},renderer,scene,camera,controls,select,save,restore,setView,projectItem(index){const item=items[index];box.setFromObject(item);const point=box.getCenter(new THREE.Vector3());point.project(camera);const r=renderer.domElement.getBoundingClientRect();return{x:r.left+(point.x+1)*r.width/2,y:r.top+(1-point.y)*r.height/2};}};
}
try{init();}catch(error){console.error(error);$('loading')?.remove();$('sceneError').hidden=false;}
