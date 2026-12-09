import * as THREE from 'three';
import { FLOORPLANS, getPlan, buildHouse, planSVG } from './floorplans.js';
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
 {kind:'table-lamp',name:'暖光台灯',category:'lighting',meta:'LIGHT · 0.7 m',en:'TABLE LAMP',color:'#d8b578',style:'warm',ref:'ikea'},
 {kind:'pendant-lamp',name:'云朵吊灯',category:'lighting',meta:'LIGHT · 1.9 m',en:'PENDANT LIGHT',color:'#eee4d2',style:'japanese',ref:'ikea'},
 {kind:'spot-light',name:'轨道射灯',category:'lighting',meta:'LIGHT · 1.6 m',en:'TRACK SPOTLIGHT',color:'#d7d9d2',style:'bauhaus',ref:'philips'},
 {kind:'rug',name:'羊毛编织地毯',category:'decor',meta:'RUG · 2.5 m',en:'TEXTILE COLLECTION',color:'#d4c8b2'},
 {kind:'side',name:'蘑菇边几',category:'table',meta:'SIDE TABLE · 0.5 m',en:'ACCENT TABLE',color:'#b77d60'}
];
library.forEach(d=>{d.style=d.style||'warm';d.ref=d.ref||'landbond';if(d.kind==='lamp')d.category='lighting';});
library.push(...EXTRA_FURNITURE);
let activeTheme='warm';
let layout=getPlan('loft120'),house=null,activeRoom='living',levelView='all',cutaway=true;
const roomById=id=>layout.rooms.find(r=>r.id===id)||layout.rooms.find(r=>r.id==='living');
const currentRoom=()=>roomById(activeRoom);
const livingRoom=()=>roomById('living');
let renderer,scene,camera,controls,sun,skyLight,fill,selectionBox,grid,selected=null,mode='view',view='perspective';
let dirty=false,floorMode='oak',wallColor='#e6e1d8',lightStrength=80,shadowEnabled=true,idCounter=0,lastFit=null;
let timePreset='morning',weatherPreset='clear',artificialPreset='natural',fixtureIntensity=85;
let items=[],walls=[],floor,thumbs={},drag=null,down=null,toastTimer,fixtureLights=[],weatherGroup=null,weatherData=null;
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
const TIME_PRESETS={
 dawn:{name:'清晨／日出',desc:'柔和暖光 · 长阴影 · 宁静温馨',sky:'#d9c9bd',sunColor:'#ffd2a3',sunPos:[-10,5,12],sunIntensity:1.75,ambient:'#fff0df',ambientIntensity:1.65,fill:'#cbdcf0',fillIntensity:.34,exposure:.88},
 morning:{name:'上午',desc:'自然明亮 · 观察采光与通风',sky:'#cfe0e7',sunColor:'#fff4dc',sunPos:[-6,9,8],sunIntensity:2.65,ambient:'#fff9ef',ambientIntensity:2.05,fill:'#d8ebf4',fillIntensity:.52,exposure:1.02},
 noon:{name:'正午',desc:'光线最强 · 短而清晰的阴影',sky:'#b9d2e1',sunColor:'#fffdf2',sunPos:[-3,14,4],sunIntensity:4.3,ambient:'#fffdf5',ambientIntensity:2.2,fill:'#e2f1f7',fillIntensity:.62,exposure:1.12},
 afternoon:{name:'下午',desc:'暖色渐起 · 客厅与阳台氛围',sky:'#d4d8d1',sunColor:'#ffe2b7',sunPos:[7,9,7],sunIntensity:2.85,ambient:'#fff6e7',ambientIntensity:1.9,fill:'#c9dce3',fillIntensity:.45,exposure:1.0},
 golden:{name:'黄金时刻',desc:'低角度金色光线 · 立面层次丰富',sky:'#e7b78e',sunColor:'#ffb36d',sunPos:[11,4,10],sunIntensity:2.35,ambient:'#ffe7ca',ambientIntensity:1.55,fill:'#9db8cf',fillIntensity:.3,exposure:.96},
 sunset:{name:'日落／暮色',desc:'橙红天空 · 室内灯光开始亮起',sky:'#a96f76',sunColor:'#f08b58',sunPos:[12,3,5],sunIntensity:1.15,ambient:'#d8b2b7',ambientIntensity:1.18,fill:'#6f86ad',fillIntensity:.38,exposure:.82},
 blue:{name:'蓝调时刻',desc:'深蓝环境 · 暖色灯光更加突出',sky:'#304c70',sunColor:'#8098bd',sunPos:[-9,3,-6],sunIntensity:.46,ambient:'#8ea7c8',ambientIntensity:.72,fill:'#5478a8',fillIntensity:.35,exposure:.7},
 night:{name:'夜晚',desc:'室内、庭院与道路照明为主',sky:'#111a2b',sunColor:'#536889',sunPos:[-5,4,-8],sunIntensity:.18,ambient:'#6f86a9',ambientIntensity:.4,fill:'#263b60',fillIntensity:.25,exposure:.58}
};
const WEATHER_PRESETS={
 clear:{name:'晴天',desc:'天空明亮 · 阴影清晰',color:'#cfe2ed',fog:null,particle:null},
 cloudy:{name:'多云天',desc:'光线柔和 · 明暗适中',color:'#aebbc1',fog:{near:16,far:55},particle:null},
 overcast:{name:'阴天',desc:'光线均匀 · 阴影很弱',color:'#8f9a9d',fog:{near:11,far:45},particle:null},
 mist:{name:'薄雾天',desc:'远景低对比 · 安静朦胧',color:'#c4c9c4',fog:{near:6,far:28},particle:'mist'},
 rain:{name:'雨天',desc:'淅淅沥沥 · 湿润反光 · 室内暖光',color:'#667986',fog:{near:8,far:34},particle:'rain'},
 storm:{name:'暴雨／雷雨',desc:'昏暗强对比 · 雨幕与闪电',color:'#303b4b',fog:{near:6,far:28},particle:'storm'},
 snow:{name:'雪天',desc:'冷色环境 · 雪面反光',color:'#bfcbd6',fog:{near:12,far:42},particle:'snow'},
 dust:{name:'沙尘／污染',desc:'黄灰天空 · 远景模糊',color:'#b59b7c',fog:{near:5,far:26},particle:'dust'}
};
const ARTIFICIAL_PRESETS={
 natural:{name:'自然采光',desc:'只保留太阳光、天空光与窗户光',color:'#ffe9c7',intensity:0,ambient:0},
 warm:{name:'暖色灯光',desc:'卧室、客厅、餐厅的放松氛围',color:'#ffbd70',intensity:1,ambient:.12},
 cool:{name:'冷色灯光',desc:'厨房、卫生间、书房的功能光',color:'#b9d7ff',intensity:.88,ambient:.08},
 neutral:{name:'中性白光',desc:'日常居住空间的自然显色',color:'#fff0d4',intensity:.84,ambient:.1},
 mixed:{name:'室内外混合光',desc:'蓝色天光叠加室内暖光',color:'#ffc279',intensity:1.08,ambient:.15},
 accent:{name:'重点照明',desc:'射灯、壁灯、灯带突出细节',color:'#ffd18a',intensity:1.28,ambient:.04},
 night:{name:'夜景照明',desc:'窗户、庭院灯与道路照明',color:'#ffad5c',intensity:1.45,ambient:.02}
};
function mesh(geometry,mat,position,parent){const m=new THREE.Mesh(geometry,mat);m.position.set(...position);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function cube(w,h,d,mat,x,y,z,parent,r=0){return mesh(r?new RoundedBoxGeometry(w,h,d,3,r):new THREE.BoxGeometry(w,h,d),mat,[x,y,z],parent);}
function cylinder(rt,rb,h,mat,x,y,z,parent,segments=40){return mesh(new THREE.CylinderGeometry(rt,rb,h,segments),mat,[x,y,z],parent);}
function sphere(rx,ry,rz,mat,x,y,z,parent){const m=mesh(new THREE.SphereGeometry(1,20,14),mat,[x,y,z],parent);m.scale.set(rx,ry,rz);return m;}
function stem(a,b,r,mat,parent){const dir=new THREE.Vector3().subVectors(b,a);const m=mesh(new THREE.CylinderGeometry(r*.65,r,dir.length(),8),mat,[0,0,0],parent);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());return m;}
function makeFurniture(kind,color){
 const styled=createStyledFurniture(kind,color);if(styled){attachFixtureLight(styled,kind);return styled;}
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
 }else if(kind==='table-lamp'){
  cylinder(.23,.25,.055,wood,0,.03,0,group);cylinder(.026,.032,.28,dark,0,.19,0,group);
  const shade=new THREE.MeshStandardMaterial({color:color||'#d8b578',roughness:.82,emissive:'#d3943e',emissiveIntensity:.24,side:THREE.DoubleSide});group.userData.editableMaterials.push(shade);
  cylinder(.19,.27,.25,shade,0,.38,0,group);cylinder(.065,.045,.015,material('#f7e6ba'),0,.25,0,group);
 }else if(kind==='pendant-lamp'){
  const cable=material('#4a514d');cylinder(.018,.018,1.1,cable,0,1.1,0,group,12);
  const shade=new THREE.MeshStandardMaterial({color:color||'#eee4d2',roughness:.8,emissive:'#ddb269',emissiveIntensity:.22,side:THREE.DoubleSide});group.userData.editableMaterials.push(shade);
  cylinder(.1,.32,.28,shade,0,.55,0,group);cylinder(.07,.07,.03,material('#fff3ca'),0,.41,0,group);
  cylinder(.14,.14,.04,dark,0,1.68,0,group);
 }else if(kind==='spot-light'){
  const rail=material('#59615f',{metalness:.45,roughness:.3});cube(1.1,.045,.07,rail,0,1.6,0,group,.015);
  for(const x of [-.38,0,.38]){cylinder(.045,.055,.18,rail,x,1.49,0,group,16);const head=cylinder(.09,.12,.18,material(color||'#d7d9d2',{metalness:.2,roughness:.4}),x,1.38,0,group,20);head.rotation.x=-.35;}
 }else if(kind==='rug'){
  main.map=textures.rug;cube(2.5,.025,1.95,main,0,.025,0,group,.01);
 }else if(kind==='side'){
  cylinder(.26,.26,.055,main,0,.52,0,group);cylinder(.105,.17,.49,main,0,.25,0,group);
  cylinder(.055,.07,.14,material('#ded8c9'),0,.62,0,group);sphere(.08,.1,.08,material('#ded8c9'),0,.6,0,group);
 }
 attachFixtureLight(group,kind);return group;
}
function attachFixtureLight(group,kind){
 const cfg={
  lamp:{type:'point',color:'#ffc779',intensity:1.35,distance:5,decay:1.65,pos:[0,1.42,0]},
  'tropic-lamp':{type:'point',color:'#ffd58b',intensity:1.55,distance:5.2,decay:1.6,pos:[0,1.35,0]},
  'nanyang-lamp':{type:'point',color:'#ffca76',intensity:1.6,distance:5.2,decay:1.6,pos:[0,1.3,0]},
  'bauhaus-lamp':{type:'point',color:'#ffe0a5',intensity:1.45,distance:5,decay:1.6,pos:[0,1.48,0]},
  'japan-lamp':{type:'point',color:'#ffe2a8',intensity:1.35,distance:4.6,decay:1.7,pos:[0,.85,0]},
  'med-lamp':{type:'point',color:'#ffd48c',intensity:1.45,distance:5,decay:1.6,pos:[0,.55,0]},
  'table-lamp':{type:'point',color:'#ffc779',intensity:1.15,distance:3.3,decay:1.8,pos:[0,.52,0]},
  'pendant-lamp':{type:'point',color:'#ffd58d',intensity:1.8,distance:5.2,decay:1.6,pos:[0,.42,0]},
  'spot-light':{type:'spot',color:'#fff0c9',intensity:1.2,distance:6,decay:1.5,pos:[0,1.55,0]}
 }[kind];
 if(!cfg)return;
 let light;
 if(cfg.type==='spot'){
  light=new THREE.SpotLight(cfg.color,cfg.intensity,cfg.distance,THREE.MathUtils.degToRad(30),.48,cfg.decay);light.position.set(...cfg.pos);light.castShadow=false;light.target.position.set(0,0,0);group.add(light.target);
 }else light=new THREE.PointLight(cfg.color,cfg.intensity,cfg.distance,cfg.decay);
 light.position.set(...cfg.pos);light.userData.fixture=true;light.userData.baseIntensity=cfg.intensity;light.visible=true;group.add(light);group.userData.fixtureLight=light;
}
function registerFixtureLights(item){item.traverse(o=>{if(o.isLight&&o.userData.fixture&&!fixtureLights.includes(o))fixtureLights.push(o);});applyArtificialLighting();}
function artTexture(){const c=document.createElement('canvas');c.width=256;c.height=320;const x=c.getContext('2d');x.fillStyle='#ece5d8';x.fillRect(0,0,256,320);x.fillStyle='#788572';x.beginPath();x.ellipse(137,181,80,124,-.45,0,7);x.fill();x.fillStyle='#c89973';x.beginPath();x.arc(82,97,47,0,7);x.fill();x.fillStyle='#eee7da';x.fillRect(65,180,22,140);x.strokeStyle='#4d5c49';x.lineWidth=3;x.beginPath();x.moveTo(100,310);x.quadraticCurveTo(210,170,170,25);x.stroke();const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
function makeRoom(){
 if(house){scene.remove(house.root);disposeObject(house.root);house.ownTextures.forEach(t=>t.dispose());}
 house=buildHouse(layout,{texture:textures[floorMode],wallColor,cutaway});scene.add(house.root);walls=house.walls;floor=house.floors[0];
 if(grid){scene.remove(grid);grid.geometry.dispose();grid.material.dispose();}
 grid=new THREE.GridHelper(Math.max(layout.w,layout.d),Math.max(layout.w,layout.d)*2,0x7a8f77,0xacb6a3);grid.position.y=.015;grid.visible=false;scene.add(grid);
 sun.position.set(-layout.w*.3,layout.height+8,layout.d*.6);const edge=Math.max(layout.w,layout.d)*.8;Object.assign(sun.shadow.camera,{left:-edge,right:edge,top:edge,bottom:-edge,far:60});sun.shadow.camera.updateProjectionMatrix();
 if(weatherPreset!=='clear'&&scene)buildWeatherParticles();
}
function clearItems(){select(null);items.forEach(o=>{scene.remove(o);disposeObject(o);});items=[];fixtureLights=[];setCount();}
function setLevel(value){
 levelView=layout.upperArea?value:'all';house.showLevel(levelView);items.forEach(o=>o.visible=levelView==='all'||String(roomById(o.userData.room).level)===String(levelView));
 if(selected&&!selected.visible)select(null);
 $('levelSelect').value=levelView;const r=currentRoom();if(levelView!=='all'&&r.level!==Number(levelView))activeRoom=layout.rooms.find(v=>v.level===Number(levelView)).id;
 refreshLayoutUI();if(view==='top')setView('top');
}
function setRoom(id,focus=false){
 if(!layout.rooms.some(r=>r.id===id))return;activeRoom=id;const r=currentRoom();
 if(levelView!=='all'&&String(r.level)!==levelView){levelView=String(r.level);house.showLevel(levelView);items.forEach(o=>o.visible=String(roomById(o.userData.room).level)===levelView);}
 refreshLayoutUI();if(focus)focusRoom();
}
function focusRoom(){
 const r=currentRoom(),target=new THREE.Vector3(r.cx,r.y+.2,r.cz),distance=Math.max(r.w,r.d)*1.7*Math.max(1,.8/camera.aspect);
 controls.target.copy(target);camera.position.copy(target).add(new THREE.Vector3(.9,1.2,1.2).normalize().multiplyScalar(distance));controls.update();
}
function refreshLayoutUI(){
 $('layoutName').textContent=layout.name;$('layoutFacts').textContent=layout.upperArea?`下层 ${layout.groundArea}㎡ ＋ 上层 ${layout.upperArea}㎡`:`${layout.w} × ${layout.d} m · 单层 ${layout.area}㎡`;
 $('layoutPeople').textContent='适合：'+layout.people;$('layoutTrade').textContent=layout.trade;
 $('roomCrumb').textContent=currentRoom().name;document.querySelector('.room-size').textContent=`${layout.area} ㎡ · ${layout.category}`;
 $('roomSelect').innerHTML=layout.rooms.map(r=>`<option value="${r.id}">${r.level?'上层 · ':''}${r.name} · ${r.area.toFixed(1)}㎡</option>`).join('');$('roomSelect').value=activeRoom;
 $('transferRoom').innerHTML=$('roomSelect').innerHTML;$('transferRoom').value=selected?.userData.room||activeRoom;$('transferRoom').disabled=!selected;
 $('levelSelect').disabled=!layout.upperArea;$('levelSelect').value=levelView;
 $('miniPlan').innerHTML=planSVG(layout,currentRoom().level,activeRoom);$('planLevelTitle').textContent=currentRoom().level?'上层平面 · 点击选房':'下层平面 · 点击选房';
 $('levelNote').textContent=layout.upperArea?'示意总面积 = 下层＋上层水平投影；挑空不重复计入。':'示意面积按平面分区计算，非建筑测绘面积。';
 $('activeRoomNote').textContent=`添加位置：${currentRoom().level?'上层 · ':''}${currentRoom().name}`;
 updateThemeTitle();
}
function populateLayoutGallery(filter='all'){
 $('layoutGallery').innerHTML=FLOORPLANS.filter(p=>filter==='all'||p.category===filter).map(p=>`<button class="layout-card ${p.id===layout.id?'chosen':''}" data-layout="${p.id}"><div class="plan-card-image ${p.upperArea?'dual-plans':''}">${p.upperArea?'<div><b>下层 '+p.groundArea+'㎡</b>'+planSVG(p,0)+'</div><div><b>上层 '+p.upperArea+'㎡</b>'+planSVG(p,1)+'</div>':planSVG(p,0)}</div><div class="plan-card-body"><span class="eyebrow">${p.category==='Loft'?'LOFT COLLECTION':p.category==='大平层'?'SPACIOUS LIVING':'APARTMENT COLLECTION'}</span><h3>${p.name}</h3><p>${p.upperArea?`${p.groundArea}＋${p.upperArea}㎡ · `:''}${p.people}</p><small>${p.trade}</small></div></button>`).join('');
 $('layoutGallery').querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>{if(switchLayout(b.dataset.layout,true))$('layoutsDialog').close();});
}
function switchLayout(id,ask=true,preset=true){
 if(!FLOORPLANS.some(p=>p.id===id))return false;
 if(ask&&dirty&&!window.confirm('切换户型将重新布置家具。需要保留当前方案时，请先取消并保存。是否切换？'))return false;
 clearItems();layout=getPlan(id);activeRoom='living';levelView='all';makeRoom();
 if(preset)placePreset();refreshLayoutUI();setView('perspective');if(preset)select(items.find(o=>o.userData.kind.includes('sofa'))||items[0]);markDirty();return true;
}
function placePreset(){const r=livingRoom();for(const [kind,x,z,a]of PRESETS[activeTheme])add(kind,r.cx+x*Math.min(1,r.w/6),r.cz+z*Math.min(1,r.d/4.8),a,undefined,true,r.id);}
function markDirty(){dirty=true;$('saveState').textContent='有未保存的调整';}
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2600);}
function setCount(){$('objectCount').textContent=`${items.length} 件家具`;}
function add(kind,x,z,angle=0,color,quiet=false,roomId=activeRoom){
 if(roomById(roomId).kind==='stairs'){if(!quiet)toast('请保留楼梯通道，选择其他空间添加家具');return null;}
 const r=roomById(roomId),item=makeFurniture(kind,color);item.userData.id=++idCounter;item.userData.room=r.id;item.position.set(x??r.cx,r.y,z??r.cz);item.rotation.y=angle;scene.add(item);items.push(item);registerFixtureLights(item);
 if(!constrain(item)){items.pop();scene.remove(item);disposeObject(item);if(!quiet)toast('这件家具放不进当前房间，请选择更大的空间或调整方向');return null;}
 item.visible=levelView==='all'||String(r.level)===levelView;setCount();
 if(!quiet){select(item);markDirty();toast(`已添加到${r.name}：${item.userData.name}`);}return item;
}
function constrain(item){
 const r=roomById(item.userData.room),xmin=r.cx-r.w/2+.08,xmax=r.cx+r.w/2-.08,zmin=r.cz-r.d/2+.08,zmax=r.cz+r.d/2-.08;
 item.position.y=r.y;item.updateMatrixWorld(true);box.setFromObject(item);const size=box.getSize(new THREE.Vector3());
 if(size.x>xmax-xmin+.001||size.z>zmax-zmin+.001)return false;
 let dx=0,dz=0;if(box.min.x<xmin)dx=xmin-box.min.x;if(box.max.x+dx>xmax)dx+=xmax-(box.max.x+dx);if(box.min.z<zmin)dz=zmin-box.min.z;if(box.max.z+dz>zmax)dz+=zmax-(box.max.z+dz);
 item.position.x+=dx;item.position.z+=dz;item.updateMatrixWorld(true);return true;
}
function rotateItem(angle){if(!selected)return;const old=selected.rotation.y;selected.rotation.y=angle;if(!constrain(selected)){selected.rotation.y=old;toast('旋转后的家具超出房间尺寸');}markDirty();syncPanel();}
function transferSelected(id){if(!selected)return;if(roomById(id).kind==='stairs'){toast('请保留楼梯通道，选择其他空间');syncPanel();return;}const old=selected.userData.room,pos=selected.position.clone(),r=roomById(id);selected.userData.room=id;selected.position.set(r.cx,r.y,r.cz);if(!constrain(selected)){selected.userData.room=old;selected.position.copy(pos);toast('当前家具尺寸大于目标房间');syncPanel();return;}setRoom(id);selected.visible=true;markDirty();syncPanel();focusRoom();}
function syncPanel(){
 $('transferRoom').disabled=!selected;if(selected)$('transferRoom').value=selected.userData.room;
 const enabled=!!selected;for(const id of ['posX','posZ','rotation','rotateSelected','duplicate','remove'])$(id).disabled=!enabled;
 $('swatches').querySelectorAll('button').forEach(b=>b.disabled=!enabled);
 if(!selected){$('selectedName').textContent='选择一件家具';$('selectedType').textContent='CLICK TO SELECT';$('selectionTag').textContent='未选择';$('selectedPreview').src=thumbs.sofa||'';$('selectedStyle').textContent='点击家具了解风格';$('referenceSelected').disabled=true;selectionBox.visible=false;return;}
 const d=selected.userData,def=library.find(x=>x.kind===d.kind);$('selectedPreview').src=thumbs[d.kind]||'';$('selectedName').textContent=d.name;$('selectedType').textContent=def.en;$('selectionTag').textContent='已选择';$('selectedStyle').textContent=STYLE_INFO[def.style].name+' · '+(def.category==='lighting'?'灯具':def.category==='seat'?'座椅沙发':def.category==='table'?'桌柜':'装饰');$('referenceSelected').disabled=false;
 $('posX').value=selected.position.x.toFixed(2);$('posZ').value=selected.position.z.toFixed(2);const deg=Math.round(THREE.MathUtils.radToDeg(selected.rotation.y)%360+360)%360;$('rotation').value=deg;$('rotationValue').textContent=deg+'°';
 $('colorName').textContent=palette.find(v=>v[0]===d.color)?.[1]||'原始配色';
 $('swatches').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.color===d.color));
 selectionBox.setFromObject(selected);selectionBox.visible=true;
}
function select(item){selected=item;if(item)setRoom(item.userData.room);syncPanel();}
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
 const info=STYLE_INFO[style];$('styleDescription').textContent=info?info.description:'36 款家具，探索不同材质与空间性格。';$('applyStyle').disabled=style==='all';$('collectionTitle').textContent=info?info.en:'STYLE COLLECTIONS';
 $('catalogCount').textContent=`精选家具 · ${list.length}`;$('furnitureGrid').innerHTML='';
 for(const def of list){const b=document.createElement('button');b.className='furniture-card';b.dataset.kind=def.kind;b.setAttribute('aria-label','添加'+def.name);b.innerHTML=`<div class="thumb-wrap"><img alt="${def.name}" src="${thumbs[def.kind]}"></div><span class="add-mark">+</span><span class="card-name">${def.name}</span><span class="card-meta">${def.meta}</span><span class="style-badge">${STYLE_INFO[def.style].name}</span>`;b.onclick=()=>{if(items.length>=40){toast('当前最多可布置 40 件家具');return;}const offset=(items.length%5)*.12,r=currentRoom();add(def.kind,r.cx+offset,r.cz+offset);};$('furnitureGrid').append(b);}
 if(!list.length)$('furnitureGrid').innerHTML='<p class="no-results">未找到匹配的家具</p>';
}
function applyTheme(theme,ask=true){
 if(!STYLE_INFO[theme])return;
 if(ask&&!window.confirm('应用'+STYLE_INFO[theme].name+'搭配？这将替换当前家具布局，请先保存需要保留的方案。'))return;
 select(null);items.forEach(o=>{scene.remove(o);disposeObject(o);});items=[];
 activeTheme=theme;activeRoom='living';setLevel('all');placePreset();
 setFloor(STYLE_INFO[theme].floor,false);setWall(STYLE_INFO[theme].wall,false);setLight(theme==='bauhaus'?95:80,false);
 activeTheme=theme;updateThemeTitle();setView('perspective');select(items.find(o=>o.userData.kind.includes('sofa'))||items[0]);markDirty();toast('已应用'+STYLE_INFO[theme].name+'客厅搭配');
}
function updateThemeTitle(){const titles={warm:'暖木 · 自在客厅',tropical:'藤影 · 热带日常',nanyang:'南洋 · 木色旧时光',bauhaus:'构成 · 几何生活',japanese:'和室 · 静谧木光',mediterranean:'海岸 · 蓝白假日'};$('sceneTitle').textContent=layout.name;$('sceneSubtitle').textContent=(titles[activeTheme]||titles.warm)+' · '+(layout.upperArea?'挑空与上下层生活':'每个房间，都有生活的可能');}
function showReferences(selectedOnly=false){
 const def=selected?library.find(d=>d.kind===selected.userData.kind):null;
 const entries=selectedOnly&&def?[[def.ref,REFERENCES[def.ref]]]:Object.entries(REFERENCES);
 $('referencesTitle').textContent=selectedOnly&&def?def.name+'的设计参考':'家具与户型公开资料参考';
 $('referenceList').innerHTML=entries.map(([key,r])=>`<article class="reference-entry"><span>${r.brand}</span><h3>${r.title}</h3><p>${r.detail}</p><a href="${r.url}" target="_blank" rel="noopener noreferrer">访问已核对的公开页面 ↗</a></article>`).join('');
 $('referencesDialog').showModal();
}
function setFloor(value,changed=true){floorMode=value;house.floors.forEach(f=>{f.material.map=textures[value];f.material.needsUpdate=true;});document.querySelectorAll('[data-floor]').forEach(b=>b.classList.toggle('active',b.dataset.floor===value));if(changed)markDirty();}
function setWall(color,changed=true){wallColor=color;walls.forEach(w=>w.material.color.set(color));const names=['暖白','鼠尾草','砂岩灰','浅陶土'];document.querySelectorAll('[data-wall]').forEach((b,i)=>{b.classList.toggle('active',b.dataset.wall===color);if(b.dataset.wall===color)$('wallName').textContent=names[i];});if(changed)markDirty();}
function activeFixtureLights(){fixtureLights=fixtureLights.filter(l=>items.some(o=>o.getObjectById(l.id)));return fixtureLights;}
function refreshAtmosphereBackground(){if(!scene||!renderer)return;const weather=WEATHER_PRESETS[weatherPreset],time=TIME_PRESETS[timePreset];const color=weatherPreset==='clear'?time.sky:weather.color;scene.background=new THREE.Color(color);renderer.setClearColor(color);scene.fog=weather.fog?new THREE.Fog(weather.color,weather.fog.near,weather.fog.far):null;}
function applyTimeLighting(){const t=TIME_PRESETS[timePreset]||TIME_PRESETS.morning;if(!sun)return;sun.color.set(t.sunColor);sun.position.set(...t.sunPos);sun.intensity=t.sunIntensity*(lightStrength/80);if(skyLight){skyLight.color.set(t.ambient);skyLight.groundColor.set(timePreset==='night'?'#111827':'#b6b8a8');skyLight.intensity=t.ambientIntensity;}if(fill){fill.color.set(t.fill);fill.intensity=t.fillIntensity;}if(renderer)renderer.toneMappingExposure=Math.max(.45,t.exposure+(lightStrength-80)/800);refreshAtmosphereBackground();applyArtificialLighting(false);}
function setTimePreset(value,changed=true){if(!TIME_PRESETS[value])return;timePreset=value;const t=TIME_PRESETS[value];$('timePreset').value=value;$('timeDescription').textContent=t.desc;applyTimeLighting();if(changed)markDirty();}
function setArtificialPreset(value,changed=true){if(!ARTIFICIAL_PRESETS[value])return;artificialPreset=value;const a=ARTIFICIAL_PRESETS[value];$('artificialPreset').value=value;$('artificialDescription').textContent=a.desc;applyArtificialLighting(false);if(changed)markDirty();}
function applyArtificialLighting(changed=true){if(!scene)return;const a=ARTIFICIAL_PRESETS[artificialPreset]||ARTIFICIAL_PRESETS.natural;for(const light of activeFixtureLights()){light.color.set(a.color);light.intensity=light.userData.baseIntensity*(fixtureIntensity/85)*a.intensity;light.visible=a.intensity>0;}if(skyLight&&TIME_PRESETS[timePreset])skyLight.intensity=TIME_PRESETS[timePreset].ambientIntensity+a.ambient;if(fill&&TIME_PRESETS[timePreset])fill.intensity=TIME_PRESETS[timePreset].fillIntensity+(artificialPreset==='mixed'?.23:0);$('fixtureValue').textContent=fixtureIntensity+'%';$('fixtureIntensity').value=fixtureIntensity;}
function setFixtureIntensity(value,changed=true){fixtureIntensity=Number(value);applyArtificialLighting(false);if(changed)markDirty();}
function clearWeather(){if(weatherGroup){scene.remove(weatherGroup);weatherGroup.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});weatherGroup=null;}weatherData=null;}
function buildWeatherParticles(){clearWeather();const w=WEATHER_PRESETS[weatherPreset];refreshAtmosphereBackground();if(!w.particle||!scene)return;const count=w.particle==='storm'?520:w.particle==='rain'?280:w.particle==='snow'?240:170;const group=new THREE.Group();const positions=new Float32Array(count*3),velocities=new Float32Array(count);const rand=seedRandom(weatherPreset.length*31+19);for(let i=0;i<count;i++){positions[i*3]=(rand()-.5)*Math.max(layout.w,layout.d)*1.35;positions[i*3+1]=rand()*(layout.height+6);positions[i*3+2]=(rand()-.5)*Math.max(layout.w,layout.d)*1.35;velocities[i]=w.particle==='snow'?.012+rand()*.018:w.particle==='dust'?.003+rand()*.006:.12+rand()*.16;}
 if(['rain','storm'].includes(w.particle)){const linePos=new Float32Array(count*6);for(let i=0;i<count;i++){linePos[i*6]=positions[i*3];linePos[i*6+1]=positions[i*3+1];linePos[i*6+2]=positions[i*3+2];linePos[i*6+3]=positions[i*3]-.04;linePos[i*6+4]=positions[i*3+1]-.32;linePos[i*6+5]=positions[i*3+2]-.04;}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(linePos,3));const m=new THREE.LineBasicMaterial({color:w.particle==='storm'?'#b7c8d4':'#b6cad5',transparent:true,opacity:w.particle==='storm'?.62:.42});group.add(new THREE.LineSegments(g,m));weatherData={kind:w.particle,positions:linePos,velocities,count,geometry:g};}
 else {const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(positions,3));const m=new THREE.PointsMaterial({color:w.particle==='snow'?'#f5f8ff':w.particle==='dust'?'#c8a77c':'#d9ded6',size:w.particle==='snow'?.09:.07,transparent:true,opacity:w.particle==='mist'?.13:w.particle==='dust'?.22:.78,depthWrite:false});group.add(new THREE.Points(g,m));weatherData={kind:w.particle,positions,velocities,count,geometry:g};}
 scene.add(group);weatherGroup=group;}
function setWeatherPreset(value,changed=true){if(!WEATHER_PRESETS[value])return;weatherPreset=value;const w=WEATHER_PRESETS[value];$('weatherPreset').value=value;$('weatherDescription').textContent=w.desc;buildWeatherParticles();if(changed)markDirty();}
function updateWeather(now){if(!weatherData)return;const p=weatherData.positions,count=weatherData.count;if(weatherData.kind==='rain'||weatherData.kind==='storm'){for(let i=0;i<count;i++){const j=i*6;p[j+1]-=weatherData.velocities[i];p[j+4]-=weatherData.velocities[i];if(p[j+1]<0){const y=layout.height+4;p[j+1]=y;p[j+4]=y-.32;}}weatherData.geometry.attributes.position.needsUpdate=true;if(weatherData.kind==='storm'&&now%9000<38){sun.intensity=TIME_PRESETS[timePreset].sunIntensity*(lightStrength/80)*3;setTimeout(()=>applyTimeLighting(),90);}}
 else {for(let i=0;i<count;i++){const j=i*3;p[j+1]-=weatherData.velocities[i];p[j]+=Math.sin(now*.0005+i)*.002;if(p[j+1]<0){p[j+1]=layout.height+5;p[j]=(Math.random()-.5)*Math.max(layout.w,layout.d)*1.35;}}weatherData.geometry.attributes.position.needsUpdate=true;}}
function setLight(value,changed=true){lightStrength=value;applyTimeLighting();$('light').value=value;$('lightValue').textContent=value+'%';if(changed)markDirty();}
function setShadows(value,changed=true){shadowEnabled=value;sun.castShadow=value;renderer.shadowMap.enabled=value;scene.traverse(o=>{if(o.isMesh)o.material.needsUpdate=true;});$('shadows').checked=value;if(changed)markDirty();}
function setView(value){
 view=value;document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===value));
 const target=new THREE.Vector3(0,levelView==='1'?3:0,0),dir=value==='top'?new THREE.Vector3(.0001,1,.0001):new THREE.Vector3(.65,.95,1).normalize();
 const tan=Math.tan(THREE.MathUtils.degToRad(camera.fov/2)),aspect=stage.clientWidth/stage.clientHeight;
 const distance=value==='top'?Math.max(layout.d/2,layout.w/(2*aspect))/tan*1.22:Math.sqrt(layout.w**2+layout.d**2+layout.height**2)/2/tan/Math.min(1,aspect)*1.12;
 controls.target.copy(target);camera.position.copy(target).addScaledVector(dir,distance);controls.maxDistance=Math.max(60,distance*2);camera.far=Math.max(180,distance*5);camera.updateProjectionMatrix();controls.update();
}
function setMode(value){mode=value;document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===value));$('interactionHint').textContent=value==='move'?'拖动家具调整位置 · 空白区域仍可旋转视角':'拖动空白区域旋转视角 · 滚轮缩放 · 点击选择家具';renderer.domElement.style.cursor=value==='move'?'grab':'auto';}
function pick(event){const rect=renderer.domElement.getBoundingClientRect();pointer.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(pointer,camera);const hits=ray.intersectObjects(items.filter(o=>o.visible),true);if(!hits.length)return null;let o=hits[0].object;while(o.parent&&!items.includes(o))o=o.parent;return items.includes(o)?o:null;}
function bindCanvas(){
 const canvas=renderer.domElement;
 canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;const hit=pick(e);down={x:e.clientX,y:e.clientY,hit};if(hit&&mode==='move'){select(hit);ground.constant=-roomById(hit.userData.room).y;ray.ray.intersectPlane(ground,reusable);drag={item:hit,offset:hit.position.clone().sub(reusable),moved:false};controls.enabled=false;canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';}},true);
 canvas.addEventListener('pointermove',e=>{if(!drag)return;pick(e);if(ray.ray.intersectPlane(ground,reusable)){drag.item.position.copy(reusable).add(drag.offset);drag.item.position.y=roomById(drag.item.userData.room).y;constrain(drag.item);drag.moved=true;syncPanel();}});
 const end=e=>{if(drag){if(drag.moved)markDirty();drag=null;controls.enabled=true;canvas.style.cursor=mode==='move'?'grab':'auto';}else if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<5)select(down.hit);down=null;};
 canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',()=>{drag=null;down=null;controls.enabled=true;});
}
function removeSelected(){if(!selected)return;const item=selected;items=items.filter(v=>v!==item);scene.remove(item);disposeObject(item);select(null);setCount();markDirty();toast('已删除家具');}
function save(){try{const data={version:4,layoutRevision:2,layoutId:layout.id,activeRoom,levelView,cutaway,items:items.map(o=>({kind:o.userData.kind,color:o.userData.color,room:o.userData.room,x:o.position.x,z:o.position.z,angle:o.rotation.y})),floor:floorMode,wall:wallColor,light:lightStrength,shadows:shadowEnabled,theme:activeTheme,timePreset,weatherPreset,artificialPreset,fixtureIntensity};localStorage.setItem('jingju-studio-v1',JSON.stringify(data));dirty=false;$('saveState').textContent='已保存到本机';toast('户型、家具与光影方案已保存在当前浏览器');}catch(e){toast('浏览器存储不可用，方案未保存');}}
function validSave(d){
 if(!(d&&[1,2,3,4].includes(d.version)&&Array.isArray(d.items)&&d.items.length<=40&&['oak','walnut','stone'].includes(d.floor)&&/^#[0-9a-f]{6}$/i.test(d.wall)&&Number.isFinite(d.light)&&d.light>=20&&d.light<=140&&typeof d.shadows==='boolean'))return false;
 const p=d.version>=2?FLOORPLANS.find(p=>p.id===d.layoutId):getPlan('apt90');if(!p)return false;
 if(d.version===4&&d.layoutRevision!==2||d.version===3&&['apt60','flex65','flat140','flat160','flat200','loft80','loft90','loft100','loft120','loft150','loft180'].includes(d.layoutId))return false;
 if(d.version>=2&&(!p.rooms.some(r=>r.id===d.activeRoom)||!['all','0','1'].includes(d.levelView)||typeof d.cutaway!=='boolean'))return false;
 if(d.version>=3&&(!TIME_PRESETS[d.timePreset]||!WEATHER_PRESETS[d.weatherPreset]||!ARTIFICIAL_PRESETS[d.artificialPreset]||!Number.isFinite(d.fixtureIntensity)||d.fixtureIntensity<0||d.fixtureIntensity>160))return false;
 return d.items.every(o=>library.some(l=>l.kind===o.kind)&&/^#[0-9a-f]{6}$/i.test(o.color)&&[o.x,o.z,o.angle].every(Number.isFinite)&&Math.abs(o.angle)<=Math.PI*100&&(d.version===1?Math.abs(o.x)<=3&&Math.abs(o.z)<=2.4:p.rooms.some(r=>r.id===o.room&&Math.abs(o.x-r.cx)<=r.w/2&&Math.abs(o.z-r.cz)<=r.d/2)));
}
function restore(){try{
 const text=localStorage.getItem('jingju-studio-v1');if(!text)return toast('还没有保存的方案，请先保存');const d=JSON.parse(text);if(!validSave(d))return toast('保存的数据不完整，当前场景已保留');
 if(dirty&&!window.confirm('恢复已保存方案？当前未保存的调整将被替换。'))return;
 cutaway=d.version>=2?d.cutaway:true;switchLayout(d.version>=2?d.layoutId:'apt90',false,false);activeTheme=STYLE_INFO[d.theme]?d.theme:'warm';
 const r=livingRoom();d.items.forEach(o=>add(o.kind,o.x+(d.version===1?r.cx:0),o.z+(d.version===1?r.cz:0),o.angle,o.color,true,d.version===1?'living':o.room));
 setFloor(d.floor,false);setWall(d.wall,false);setTimePreset(d.version>=3?d.timePreset:'morning',false);setWeatherPreset(d.version>=3?d.weatherPreset:'clear',false);setArtificialPreset(d.version>=3?d.artificialPreset:'natural',false);setFixtureIntensity(d.version>=3?d.fixtureIntensity:85,false);setLight(d.light,false);setShadows(d.shadows,false);$('cutaway').checked=cutaway;
 activeRoom=d.version>=2?d.activeRoom:'living';setLevel(d.version>=2?d.levelView:'all');select(items.find(o=>o.visible)||null);setRoom(d.version>=2?d.activeRoom:'living');refreshLayoutUI();setView('perspective');dirty=false;$('saveState').textContent='已恢复本地方案';toast(d.version===1?'旧版客厅方案已迁移至90㎡公寓':'已恢复保存的户型、家具与光影');
 }catch(e){console.error(e);toast('未能读取保存的方案，当前场景已保留');}}
function bindUI(){
 const openLayouts=()=>{populateLayoutGallery(document.querySelector('[data-plan-filter].active')?.dataset.planFilter||'all');$('layoutsDialog').showModal();};
 $('chooseLayout').onclick=$('chooseLayoutStage').onclick=openLayouts;$('closeLayouts').onclick=()=>$('layoutsDialog').close();
 document.querySelectorAll('[data-plan-filter]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-plan-filter]').forEach(v=>v.classList.toggle('active',v===b));populateLayoutGallery(b.dataset.planFilter);});
 $('roomSelect').onchange=()=>{select(null);setRoom($('roomSelect').value,true);};$('focusRoom').onclick=focusRoom;
 $('transferRoom').onchange=()=>transferSelected($('transferRoom').value);$('levelSelect').onchange=()=>{setLevel($('levelSelect').value);setView(view);markDirty();};
 $('cutaway').onchange=()=>{cutaway=$('cutaway').checked;house.cutaway(cutaway);markDirty();};
 $('miniPlan').addEventListener('click',e=>{const g=e.target.closest('[data-room]');if(g){select(null);setRoom(g.dataset.room,true);}});
 $('miniPlan').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){const g=e.target.closest('[data-room]');if(g){e.preventDefault();select(null);setRoom(g.dataset.room,true);}}});
 
 for(const [key,info]of Object.entries(STYLE_INFO)){const o=document.createElement('option');o.value=key;o.textContent=info.name+' · '+library.filter(d=>d.style===key).length+'款';$('styleFilter').append(o);}
 $('styleFilter').onchange=renderCatalog;$('applyStyle').onclick=()=>applyTheme($('styleFilter').value);
 $('references').onclick=()=>showReferences(false);$('referenceSelected').onclick=()=>showReferences(true);$('closeReferences').onclick=()=>$('referencesDialog').close();
 for(const [color,name]of palette){const b=document.createElement('button');b.style.setProperty('--swatch',color);b.dataset.color=color;b.setAttribute('aria-label',name+'家具配色');b.onclick=()=>{if(!selected)return;selected.userData.color=color;selected.userData.editableMaterials.forEach(m=>m.color.set(color));markDirty();syncPanel();};$('swatches').append(b);}
 document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-filter]').forEach(x=>x.classList.remove('active'));b.classList.add('active');renderCatalog();});$('search').oninput=renderCatalog;
 document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
 document.querySelectorAll('[data-floor]').forEach(b=>b.onclick=()=>setFloor(b.dataset.floor));document.querySelectorAll('[data-wall]').forEach(b=>b.onclick=()=>setWall(b.dataset.wall));
 for(const [id,axis]of [['posX','x'],['posZ','z']])$(id).onchange=()=>{if(!selected)return;const value=Number($(id).value);if(!Number.isFinite(value))return syncPanel();selected.position[axis]=THREE.MathUtils.clamp(value,-25,25);const limited=constrain(selected);markDirty();syncPanel();if(limited)toast('位置已按所属房间边界调整');};
 $('rotation').oninput=()=>rotateItem(THREE.MathUtils.degToRad(Number($('rotation').value)));
 $('rotateSelected').onclick=()=>{if(selected)rotateItem(selected.rotation.y+Math.PI/4);};
 $('duplicate').onclick=()=>{if(!selected)return;if(items.length>=40)return toast('当前最多可布置 40 件家具');add(selected.userData.kind,selected.position.x+.35,selected.position.z+.35,selected.rotation.y,selected.userData.color,false,selected.userData.room);};$('remove').onclick=removeSelected;
 $('light').oninput=()=>setLight(Number($('light').value));$('fixtureIntensity').oninput=()=>setFixtureIntensity(Number($('fixtureIntensity').value));$('timePreset').onchange=()=>setTimePreset($('timePreset').value);$('weatherPreset').onchange=()=>setWeatherPreset($('weatherPreset').value);$('artificialPreset').onchange=()=>setArtificialPreset($('artificialPreset').value);$('shadows').onchange=()=>setShadows($('shadows').checked);
 $('save').onclick=save;$('restore').onclick=restore;$('resetView').onclick=()=>{setView('perspective');toast('已重置视角');};
 $('toggleGrid').onclick=()=>{grid.visible=!grid.visible;$('toggleGrid').setAttribute('aria-pressed',String(grid.visible));};
 $('screenshot').onclick=()=>{const visible=selectionBox.visible;selectionBox.visible=false;renderer.render(scene,camera);const a=document.createElement('a');a.href=renderer.domElement.toDataURL('image/png');a.download='境居-'+layout.name+'设计.png';a.click();selectionBox.visible=visible;toast('场景图片已导出');};
 $('help').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=$('gotIt').onclick=()=>$('helpDialog').close();
 function navigate(id,target){document.querySelectorAll('.rail-btn').forEach(b=>b.classList.remove('active'));$(id).classList.add('active');$(target).scrollIntoView({block:'nearest',behavior:'smooth'});}
 $('libraryNav').onclick=()=>navigate('libraryNav','furnitureGrid');$('sceneNav').onclick=openLayouts;$('lightNav').onclick=()=>navigate('lightNav','lightingSettings');
 window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||$('helpDialog').open||$('referencesDialog').open||$('layoutsDialog').open)return;if(e.key.toLowerCase()==='v')setMode('view');if(e.key.toLowerCase()==='m')setMode('move');if(e.key==='Escape')select(null);if(e.key==='Delete'){e.preventDefault();removeSelected();}});
}
function resize(){const w=stage.clientWidth,h=stage.clientHeight,fit=Math.max(1,1.04/(w/h));if(lastFit!==null&&controls&&Math.abs(fit-lastFit)>.001){camera.position.sub(controls.target).multiplyScalar(fit/lastFit).add(controls.target);controls.update();}lastFit=fit;renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}
function init(){
 renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setClearColor('#eeeae3');renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;renderer.domElement.setAttribute('aria-label','三维客厅画布');stage.append(renderer.domElement);
 scene=new THREE.Scene();scene.background=new THREE.Color('#eeeae3');camera=new THREE.PerspectiveCamera(37,1,.1,120);
 skyLight=new THREE.HemisphereLight('#fffbf1','#b1b5a0',2.25);scene.add(skyLight);sun=new THREE.DirectionalLight('#fff3d6',3.2);sun.position.set(-3.5,7.8,4);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-6;sun.shadow.camera.right=6;sun.shadow.camera.top=6;sun.shadow.camera.bottom=-6;sun.shadow.normalBias=.035;sun.shadow.bias=-.00015;sun.shadow.radius=4;scene.add(sun);
 fill=new THREE.DirectionalLight('#e3edea',.7);fill.position.set(4,3,-2);scene.add(fill);
 makeRoom();controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.08;controls.minDistance=5;controls.maxDistance=37;controls.maxPolarAngle=Math.PI/2-.06;controls.target.set(0,.45,0);
 selectionBox=new THREE.BoxHelper(new THREE.Object3D(),0x729d7a);selectionBox.material.transparent=true;selectionBox.material.opacity=.72;selectionBox.material.depthTest=false;selectionBox.renderOrder=10;scene.add(selectionBox);
 createThumbs();resize();setView('perspective');
 placePreset();bindUI();renderCatalog();refreshLayoutUI();select(items.find(o=>o.userData.kind==='sofa'));bindCanvas();setTimePreset('morning',false);setWeatherPreset('clear',false);setArtificialPreset('natural',false);setFixtureIntensity(85,false);setLight(80,false);$('loading').remove();
 new ResizeObserver(()=>{resize();}).observe(stage);
 let last=performance.now(),frames=0;function loop(now){requestAnimationFrame(loop);controls.update();updateWeather(now);renderer.render(scene,camera);frames++;if(now-last>1200){$('fps').textContent=Math.round(frames*1000/(now-last))+' FPS';last=now;frames=0;}}requestAnimationFrame(loop);
 window.__studio={library,STYLE_INFO,TIME_PRESETS,WEATHER_PRESETS,ARTIFICIAL_PRESETS,applyTheme,makeFurniture,get items(){return items;},get selected(){return selected;},FLOORPLANS,get layout(){return layout;},get house(){return house;},switchLayout,setRoom,setLevel,focusRoom,add,transferSelected,validSave,constrain,setTimePreset,setWeatherPreset,setArtificialPreset,setFixtureIntensity,get state(){return{layoutId:layout.id,activeRoom,levelView,cutaway,floor:floorMode,wall:wallColor,light:lightStrength,shadows:shadowEnabled,timePreset,weatherPreset,artificialPreset,fixtureIntensity,mode,view,dirty,theme:activeTheme};},renderer,scene,camera,controls,select,save,restore,setView,projectItem(index){const item=items[index];box.setFromObject(item);const point=box.getCenter(new THREE.Vector3());point.project(camera);const r=renderer.domElement.getBoundingClientRect();return{x:r.left+(point.x+1)*r.width/2,y:r.top+(1-point.y)*r.height/2};}};
}
try{init();}catch(error){console.error(error);$('loading')?.remove();$('sceneError').hidden=false;}

