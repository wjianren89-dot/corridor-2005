import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const STYLE_INFO={
 warm:{name:'暖木现代',en:'WARM MINIMALISM',description:'柔软织物、温润橡木与简洁线条。',floor:'oak',wall:'#e6e1d8'},
 tropical:{name:'东南亚',en:'TROPICAL LIVING',description:'浅藤编织、竹材与通透的热带线条。',floor:'oak',wall:'#cbd1c4'},
 nanyang:{name:'南洋',en:'NANYANG HERITAGE',description:'深色木框、藤编面板与复古百叶。',floor:'walnut',wall:'#e6e1d8'},
 bauhaus:{name:'包豪斯',en:'FORM AND FUNCTION',description:'金属管架、皮革悬带与几何体块。',floor:'stone',wall:'#c8c1b7'},
 japanese:{name:'日式',en:'QUIET JAPANDI',description:'低矮木作、格栅与柔和纸灯。',floor:'oak',wall:'#e6e1d8'},
 mediterranean:{name:'地中海',en:'COASTAL MEDITERRANEAN',description:'蓝白配色、陶土、拱形与马赛克。',floor:'stone',wall:'#e6e1d8'}
};
export const REFERENCES={
 greenplan:{brand:'青岛绿城项目 · 房天下公开户型资料',title:'绿城·春风雅园户型图',url:'https://qd.newhouse.fang.com/loupan/2411135669/photo/list_900.htm',detail:'公开楼盘户型页列有125—185㎡等房源户型信息。本项目据此对照三室、四室改善型面积区间与独立房间组合；网站为第三方房产信息平台，页面内容不等同于开发商施工图。'},
 hisenseplan:{brand:'青岛海信项目 · 房天下公开户型资料',title:'海信·君悦户型图',url:'https://qd.newhouse.fang.com/loupan/2411127709/photo/list_900.htm',detail:'公开户型页可查到119㎡三室两厅两卫、143㎡三室两厅两卫等信息。本项目用于校准中大面积三室与多卫浴的空间功能关系，不复刻原图尺寸。'},
 crplan:{brand:'青岛华润青铁中寰悦府 · 房天下公开户型资料',title:'楼盘户型与主力面积',url:'https://www.fang.com/xinfang/qd-2411135847/',detail:'项目页列出130㎡、143㎡及180㎡等主力户型信息。本项目借鉴改善型三室/四室的面积跨度与功能数量，分区数据为独立概念设计。'},
 sunacplan:{brand:'青岛融创中心 · 房天下公开户型资料',title:'融创中心户型图',url:'https://qd.newhouse.fang.com/loupan/2411123377/photo/list_900.htm',detail:'公开户型页列出约42.66㎡、43.63㎡、85.59㎡及91.35㎡等户型信息。本项目据此对照紧凑单身户型与两居室的面积层级；具体尺寸以页面标示为准。'},
 ikea:{brand:'IKEA 宜家',title:'SINNERLIG 竹编灯具',url:'https://www.ikea.com/us/en/p/sinnerlig-pendant-lamp-bamboo-handmade-70315030/',detail:'官网说明其竹格编织灯罩、柔和透光和手工材料特征。用于竹藤灯具的结构与材质参考，不是该商品的复制模型。'},
 landbond:{brand:'佛山联邦家私',title:'原木自然与家居空间',url:'https://www.landbond.com/',detail:'官网提供原木自然、现代简约等空间分类；总部地址为佛山市南海区。用于木作家具和空间搭配参考，未获得或下载品牌三维模型。'},
 knoll:{brand:'Knoll',title:'Wassily Chair 钢管休闲椅',url:'https://www.knoll.com/shop/en_us/living-lounge-chairs/wassily-chair/7852.html',detail:'官网标注设计师 Marcel Breuer。借鉴金属管、皮革悬带和几何框架的构成方法，课程模型采用独立简化造型与尺寸。'},
 noguchi:{brand:'The Noguchi Museum',title:'Akari 1A 纸灯',url:'https://shop.noguchi.org/products/akari-1a',detail:'博物馆商店的 Akari 1A 产品页面，用于纸质光罩、竹圈和轻巧支架的材质与结构参考。页面中的课程灯具并非原款精确复刻。'},
 ferm:{brand:'Ferm Living',title:'Vuelta Floor Lamp 拱形灯',url:'https://fermliving.com/products/vuelta-floor-lamp-white',detail:'官网展示乳白玻璃与雕塑感拱形灯具。用于拱形和纵向纹理的造型参考；蓝白陶器与马赛克为本项目的地中海主题设计。'}
 ,philips:{brand:'Philips Hue',title:'智能射灯与场景照明',url:'https://www.philips-hue.com/en-us/products/smart-spotlights',detail:'官网展示可调色温与重点照明产品。用于轨道射灯的光束方向和场景切换参考，课程模型为独立简化造型。'}
};
const entry=(kind,name,category,style,width,color,ref)=>({kind,name,category,style,meta:`${STYLE_INFO[style].name} · ${width} m`,en:STYLE_INFO[style].en,color,ref});
export const EXTRA_FURNITURE=[
 entry('tropic-chair','藤弧贝壳椅','seat','tropical','0.9','#c5a169','ikea'),
 entry('tropic-sofa','竹藤双人沙发','seat','tropical','1.9','#c5a169','ikea'),
 entry('tropic-table','藤鼓圆茶几','table','tropical','0.9','#b99260','ikea'),
 entry('tropic-lamp','竹笼落地灯','lighting','tropical','1.7','#d0ab71','ikea'),
 entry('tropic-screen','三折藤编屏风','decor','tropical','1.6','#bc945d','ikea'),
 entry('nanyang-chair','南洋百叶躺椅','seat','nanyang','0.8','#60432d','landbond'),
 entry('nanyang-sofa','深木藤背沙发','seat','nanyang','2.2','#614730','landbond'),
 entry('nanyang-cabinet','南洋藤门边柜','table','nanyang','1.6','#60432d','landbond'),
 entry('nanyang-table','黄铜包角箱几','table','nanyang','1.1','#634730','landbond'),
 entry('nanyang-lamp','藤罩三脚落地灯','lighting','nanyang','1.7','#a3855a','ikea'),
 entry('bauhaus-chair','钢管悬带休闲椅','seat','bauhaus','0.8','#262b2e','knoll'),
 entry('bauhaus-sofa','管架皮革双人座','seat','bauhaus','1.9','#9e3b30','knoll'),
 entry('bauhaus-table','几何套叠茶几','table','bauhaus','1.2','#245477','knoll'),
 entry('bauhaus-lamp','乳白球体落地灯','lighting','bauhaus','1.6','#e6e1d5','knoll'),
 entry('bauhaus-shelf','原色几何展示架','table','bauhaus','1.3','#aa3731','knoll'),
 entry('japan-chair','榻边木作座椅','seat','japanese','0.6','#bb9b70','landbond'),
 entry('japan-sofa','日式低木台沙发','seat','japanese','2.2','#c0a47d','landbond'),
 entry('japan-table','低矮长方茶台','table','japanese','1.3','#b69a74','landbond'),
 entry('japan-lamp','和纸竹圈落地灯','lighting','japanese','1.4','#f1e7cf','noguchi'),
 entry('japan-screen','障子木格屏风','decor','japanese','1.5','#b89b75','noguchi'),
 entry('med-chair','海岸蓝白休闲椅','seat','mediterranean','0.9','#315e89','fermliving'),
 entry('med-sofa','白墙拱背双人沙发','seat','mediterranean','2.2','#eee6d6','fermliving'),
 entry('med-table','蓝白马赛克圆桌','table','mediterranean','1.0','#2d638c','fermliving'),
 entry('med-lamp','拱桥纹理落地灯','lighting','mediterranean','0.7','#ede6d7','ferm'),
 entry('med-vases','陶土蓝白花器组','decor','mediterranean','0.8','#b77554','ferm')
].map(d=>({...d,ref:d.ref==='fermliving'?'ferm':d.ref}));

const textureCache={};
function surface(type){
 if(textureCache[type])return textureCache[type];
 const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
 if(type==='cane'){
  x.fillStyle='#cdb583';x.fillRect(0,0,256,256);x.strokeStyle='#8b704c';x.lineWidth=2;
  for(let i=-256;i<512;i+=16){x.beginPath();x.moveTo(i,0);x.lineTo(i+256,256);x.stroke();x.beginPath();x.moveTo(i,256);x.lineTo(i+256,0);x.stroke();}
  x.strokeStyle='#eee0b5';x.lineWidth=2;for(let i=0;i<256;i+=16){x.beginPath();x.moveTo(i+3,0);x.lineTo(i+3,256);x.stroke();}
 }else if(type==='paper'){
  x.fillStyle='#fff8e8';x.fillRect(0,0,256,256);let seed=23;
  for(let i=0;i<3500;i++){seed=(seed*1664525+1013904223)>>>0;const xx=seed%256;seed=(seed*1664525+1013904223)>>>0;const yy=seed%256;x.fillStyle='#afa18420';x.fillRect(xx,yy,1,5);}
 }
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,2);return textureCache[type]=t;
}
function mat(color,options={}){return new THREE.MeshStandardMaterial({color,roughness:.72,...options});}
function put(geo,material,x,y,z,parent){const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function block(p,m,w,h,d,x,y,z,r=0){return put(r?new RoundedBoxGeometry(w,h,d,2,r):new THREE.BoxGeometry(w,h,d),m,x,y,z,p);}
function cyl(p,m,rt,rb,h,x,y,z,n=32){return put(new THREE.CylinderGeometry(rt,rb,h,n),m,x,y,z,p);}
function ball(p,m,r,x,y,z,sx=1,sy=1,sz=1){const o=put(new THREE.SphereGeometry(r,24,16),m,x,y,z,p);o.scale.set(sx,sy,sz);return o;}
function tube(p,m,points,r=.015,curve=false){let path;if(curve)path=new THREE.CatmullRomCurve3(points.map(a=>new THREE.Vector3(...a)));else{path=new THREE.CurvePath();for(let i=0;i<points.length-1;i++)path.add(new THREE.LineCurve3(new THREE.Vector3(...points[i]),new THREE.Vector3(...points[i+1])));}return put(new THREE.TubeGeometry(path,curve?48:Math.max(2,points.length*3),r,8,false),m,0,0,0,p);}
function ring(p,m,r,y,t=.009,rx=Math.PI/2,x=0,z=0){const mesh=put(new THREE.TorusGeometry(r,t,6,40),m,x,y,z,p);mesh.rotation.x=rx;return mesh;}
function legs(p,m,w,d,h,r=.027){for(const x of [-w/2,w/2])for(const z of [-d/2,d/2])cyl(p,m,r,r,h,x,h/2,z,12);}
function frame(p,m,w,h,y,z,depth=.045){block(p,m,w,depth,depth,0,y-h/2,z);block(p,m,w,depth,depth,0,y+h/2,z);for(const x of [-w/2,w/2])block(p,m,depth,h,depth,x,y,z);}
function cushion(p,m,w,d,y,x=0,z=0,h=.17){block(p,m,w,h,d,x,y,z,.055);}
function jar(p,m,r,h,x,y,z){const points=[[0,0],[r*.62,0],[r,.1*h],[r*.97,.55*h],[r*.5,.8*h],[r*.44,h]].map(v=>new THREE.Vector2(...v));return put(new THREE.LatheGeometry(points,32),m,x,y,z,p);}

export function createStyledFurniture(kind,color){
 const def=EXTRA_FURNITURE.find(v=>v.kind===kind);if(!def)return null;
 const g=new THREE.Group(),main=mat(color||def.color),wood=mat('#70513b'),cream=mat('#ebe2ce'),rattan=mat('#e9d4a7',{map:surface('cane')}),chrome=mat('#c6d1d5',{metalness:.55,roughness:.24}),black=mat('#292b2b'),brass=mat('#b39455',{metalness:.45,roughness:.3});
 g.userData={kind,name:def.name,color:color||def.color,style:def.style,editableMaterials:[main]};
 if(kind==='tropic-chair'){
  legs(g,main,.6,.56,.42,.034);cushion(g,cream,.72,.65,.48);
  const curve=[];for(let i=0;i<=24;i++){const a=Math.PI*(i/24);curve.push([.49*Math.cos(a),.56+.64*Math.sin(a),-.3-.14*Math.sin(a)]);}tube(g,main,curve,.025,true);
  for(let i=0;i<17;i++){const a=Math.PI*(i/16);tube(g,main,[[0,.47,-.29],[.49*Math.cos(a),.56+.64*Math.sin(a),-.3-.14*Math.sin(a)]],.009);}
  for(const x of [-.43,.43])tube(g,main,[[x,.39,.25],[x,.66,.28],[x,.77,-.2],[x,.7,-.34]],.023,true);
 }else if(kind==='tropic-sofa'){
  legs(g,main,1.56,.6,.34,.034);block(g,main,1.93,.13,.78,0,.37,0,.025);
  block(g,rattan,1.78,.47,.04,0,.76,-.34);frame(g,main,1.82,.56,.75,-.36);
  cushion(g,cream,.88,.66,.53,-.46,.025);cushion(g,cream,.88,.66,.53,.46,.025);
  for(const x of [-.95,.95]){block(g,rattan,.03,.28,.62,x,.65,.01);tube(g,main,[[x,.38,.33],[x,.83,.33],[x,.83,-.34]],.026);}
  for(const x of [-.55,.55])block(g,mat('#8c9b6d'),.34,.31,.13,x,.82,-.19,.055);
 }else if(kind==='tropic-table'){
  cyl(g,main,.34,.4,.38,0,.21,0);for(let i=0;i<28;i++){const a=i*Math.PI*2/28;tube(g,rattan,[[Math.sin(a)*.39,.05,Math.cos(a)*.39],[Math.sin(a)*.34,.4,Math.cos(a)*.34]],.007);}
  for(const y of [.05,.12,.21,.3,.4])ring(g,main,.38-y*.1,y,.011);
  cyl(g,mat('#96b6ae',{transparent:true,opacity:.42,roughness:.15,metalness:.1}),.46,.46,.028,0,.43,0);ring(g,main,.46,.43,.018);
 }else if(kind==='tropic-lamp'){
  cyl(g,wood,.24,.27,.04,0,.02,0);cyl(g,wood,.018,.023,1.34,0,.69,0,12);
  const glow=mat('#f8e3ad',{emissive:'#dba75c',emissiveIntensity:.28});ball(g,glow,.19,0,1.37,0,1,1.25,1);
  for(let i=0;i<20;i++){const a=i*Math.PI*2/20;const pts=[];for(let j=0;j<=12;j++){const y=1.07+j*.052,r=.14+.19*Math.sin(Math.PI*j/12);pts.push([Math.sin(a)*r,y,Math.cos(a)*r]);}tube(g,main,pts,.008,true);}
  for(const y of [1.08,1.2,1.35,1.5,1.68])ring(g,main,.14+.19*Math.sin(Math.PI*(y-1.07)/.624),y,.008);
 }else if(kind==='tropic-screen'){
  for(let i=-1;i<=1;i++){const panel=new THREE.Group();panel.position.x=i*.51;panel.rotation.y=i*.25;g.add(panel);block(panel,rattan,.48,1.43,.025,0,.86,0);frame(panel,main,.49,1.51,.86,0,.045);for(const x of [-.245,.245])block(panel,main,.045,.22,.045,x,.11,0);}
 }else if(kind==='nanyang-chair'){
  legs(g,main,.64,.66,.38,.038);block(g,main,.79,.09,.85,0,.4,0);cushion(g,cream,.68,.71,.5,0,.05,.14);
  const back=new THREE.Group();back.position.set(0,.5,-.3);back.rotation.x=-.2;g.add(back);frame(back,main,.68,.63,.32,0,.06);for(let i=0;i<9;i++)block(back,main,.055,.57,.034,-.28+i*.07,.32,0);
  for(const x of [-.42,.42]){block(g,main,.1,.06,.86,x,.67,0,.025);block(g,main,.06,.28,.06,x,.54,.29);}
 }else if(kind==='nanyang-sofa'){
  legs(g,main,1.86,.67,.27,.04);block(g,main,2.15,.16,.89,0,.32,0,.025);block(g,rattan,1.98,.51,.035,0,.76,-.39);frame(g,main,2.03,.6,.76,-.4,.065);
  for(const x of [-.53,.53]){cushion(g,cream,.98,.75,.51,x,.025,.22);block(g,mat('#728168'),.4,.35,.13,x,.8,-.21,.055);}
  for(const x of [-1.08,1.08]){block(g,main,.12,.08,.9,x,.73,0,.025);for(const z of [-.34,.34])block(g,main,.07,.46,.07,x,.49,z);}
 }else if(kind==='nanyang-cabinet'){
  legs(g,main,1.34,.38,.2,.04);block(g,main,1.64,.67,.48,0,.52,0,.018);block(g,main,1.73,.06,.55,0,.88,0,.014);
  for(const x of [-.39,.39]){block(g,rattan,.67,.51,.025,x,.53,.253);const f=new THREE.Group();f.position.x=x;g.add(f);frame(f,main,.71,.55,.53,.27,.04);cyl(g,brass,.025,.025,.025,x,.53,.298).rotation.x=Math.PI/2;}
  jar(g,mat('#e7d6bb'),.1,.25,-.48,.91,0);block(g,mat('#304e4b'),.31,.045,.2,.4,.925,0);
 }else if(kind==='nanyang-table'){
  block(g,main,1.08,.4,.61,0,.26,0,.023);block(g,main,1.14,.065,.66,0,.49,0,.012);legs(g,wood,.86,.43,.09,.034);
  for(const x of [-.4,.4]){block(g,brass,.04,.38,.018,x,.28,.315);block(g,brass,.04,.012,.64,x,.53,0);}
  for(const x of [-.47,.47])for(const y of [.12,.45])block(g,brass,.13,.045,.018,x,y,.319);block(g,brass,.15,.03,.02,0,.32,.32);
 }else if(kind==='nanyang-lamp'){
  for(let i=0;i<3;i++){const a=i*Math.PI*2/3;tube(g,wood,[[Math.sin(a)*.32,.02,Math.cos(a)*.32],[0,1.34,0]],.023);}
  cyl(g,rattan,.24,.38,.43,0,1.42,0);ring(g,wood,.38,1.205,.016);ring(g,wood,.24,1.635,.016);ball(g,mat('#fff1ce',{emissive:'#e4ba74',emissiveIntensity:.4}),.09,0,1.28,0);
 }else if(kind==='bauhaus-chair'){
  main.roughness=.4;for(const x of [-.4,.4]){tube(g,chrome,[[x,.08,.4],[x,.08,-.4],[x,.93,-.4],[x,.93,.18],[x,.65,.18],[x,.65,-.3]],.022);tube(g,chrome,[[x,.43,.37],[x,.43,-.4]],.022);}
  block(g,main,.74,.04,.63,0,.45,.03);const b=block(g,main,.74,.39,.035,0,.79,-.35);b.rotation.x=-.12;
  for(const x of [-.39,.39])block(g,main,.13,.026,.59,x,.66,-.02,.005);tube(g,chrome,[[-.4,.08,-.4],[.4,.08,-.4]],.022);
 }else if(kind==='bauhaus-sofa'){
  main.roughness=.43;for(const x of [-.94,.94])tube(g,chrome,[[x,.08,.43],[x,.08,-.43],[x,.82,-.43],[x,.82,.38],[x,.51,.38]],.024);
  for(const z of [-.32,.32])tube(g,chrome,[[-.94,.33,z],[.94,.33,z]],.024);
  for(const x of [-.47,.47]){block(g,main,.9,.2,.75,x,.45,.02,.06);block(g,main,.9,.42,.19,x,.74,-.33,.055);}
  for(const x of [-.94,.94])block(g,main,.14,.045,.73,x,.83,0,.015);
 }else if(kind==='bauhaus-table'){
  for(let i=0;i<3;i++){const gg=new THREE.Group();gg.position.set((i-1)*.35,0,(i-1)*.14);g.add(gg);const h=.47-i*.08,w=.63-i*.08,top=i===0?main:mat(i===1?'#b13c32':'#e4bb45');block(gg,top,w,.035,.5,0,h,0,.008);for(const x of [-w/2+.025,w/2-.025])tube(gg,chrome,[[x,.035,.21],[x,h-.025,.21],[x,h-.025,-.21],[x,.035,-.21]],.014);}
 }else if(kind==='bauhaus-lamp'){
  cyl(g,black,.23,.23,.05,0,.025,0);cyl(g,chrome,.018,.018,1.24,0,.67,0,16);ball(g,main,.24,0,1.49,0);main.emissive.set('#e4d5a7');main.emissiveIntensity=.15;
  cyl(g,chrome,.09,.09,.04,0,1.26,0);
 }else if(kind==='bauhaus-shelf'){
  for(const x of [-.62,.62])for(const z of [-.17,.17])cyl(g,black,.018,.018,1.42,x,.71,z,12);
  for(const y of [.1,.53,.96,1.4])block(g,black,1.3,.035,.4,0,y,0);
  block(g,main,.37,.4,.36,-.4,.315,0);block(g,mat('#2b5b86'),.42,.4,.36,.34,.75,0);block(g,mat('#dfb640'),.35,.39,.36,-.4,1.17,0);
  ball(g,mat('#eee8dc'),.11,.38,1.09,0);
 }else if(kind==='japan-chair'){
  block(g,main,.6,.065,.67,0,.08,0,.015);cushion(g,cream,.53,.55,.17,0,.03,.14);const back=block(g,main,.58,.48,.045,0,.43,-.29,.013);back.rotation.x=-.13;
  block(g,cream,.46,.27,.065,0,.43,-.23,.04);for(const x of [-.24,.24])block(g,main,.045,.08,.56,x,.04,0);
 }else if(kind==='japan-sofa'){
  block(g,main,2.2,.13,.94,0,.17,0,.02);legs(g,wood,1.86,.67,.12,.04);block(g,main,2.14,.36,.055,0,.52,-.43,.015);
  for(const x of [-.52,.52]){cushion(g,cream,.99,.8,.35,x,0,.23);block(g,cream,.97,.35,.18,x,.62,-.31,.06);}
  for(const x of [-1.04,1.04])block(g,main,.08,.05,.9,x,.47,0,.012);block(g,mat('#7e8874'),.37,.31,.12,.62,.66,-.18,.045);
 }else if(kind==='japan-table'){
  block(g,main,1.34,.055,.73,0,.34,0,.012);for(const x of [-.46,.46]){block(g,main,.09,.29,.56,x,.17,0);block(g,main,.4,.04,.06,x,.035,0);}
  cyl(g,mat('#5b6251'),.09,.075,.1,0,.42,0);for(const x of [-.23,.23])cyl(g,cream,.042,.035,.045,x,.39,.12);
 }else if(kind==='japan-lamp'){
  const paper=mat(color||def.color,{map:surface('paper'),emissive:'#d3ad64',emissiveIntensity:.14,side:THREE.DoubleSide});g.userData.editableMaterials=[paper];
  const points=[];for(let i=0;i<=24;i++){const y=.31+i*.042;points.push(new THREE.Vector2(.11+.16*Math.sin(Math.PI*i/24),y));}put(new THREE.LatheGeometry(points,40),paper,0,0,0,g);
  for(let i=0;i<=19;i++){const y=.31+i*1.008/19;ring(g,mat('#b4a17b'),.111+.16*Math.sin(Math.PI*i/19),y,.0035);}
  for(let i=0;i<3;i++){const a=i*Math.PI*2/3;tube(g,black,[[0,.35,0],[Math.sin(a)*.19,.02,Math.cos(a)*.19]],.008);}
 }else if(kind==='japan-screen'){
  for(let i=-1;i<=1;i++){const panel=new THREE.Group();panel.position.x=i*.49;panel.rotation.y=i*.2;g.add(panel);block(panel,cream,.46,1.53,.015,0,.86,0);frame(panel,main,.47,1.59,.86,0,.035);for(const x of [-.12,0,.12])block(panel,main,.014,1.53,.028,x,.86,.02);for(let y=.25;y<1.6;y+=.22)block(panel,main,.44,.015,.028,0,y,.02);for(const x of [-.23,.23])block(panel,main,.035,.1,.035,x,.05,0);}
 }else if(kind==='med-chair'){
  legs(g,main,.61,.62,.4,.035);block(g,main,.8,.11,.77,0,.42,0,.06);block(g,main,.78,.6,.17,0,.77,-.33,.075);cushion(g,cream,.65,.63,.54,0,.02);
  for(const x of [-.4,.4]){block(g,main,.09,.05,.78,x,.73,0,.02);block(g,main,.04,.3,.04,x,.56,.29);}
  for(const x of [-.22,0,.22])block(g,cream,.025,.42,.012,x,.8,-.238);
 }else if(kind==='med-sofa'){
  block(g,main,2.17,.4,.94,0,.23,0,.095);block(g,main,2.11,.53,.24,0,.68,-.36,.115);
  for(const x of [-1.0,1.0])block(g,main,.23,.54,.95,x,.49,0,.1);
  for(const x of [-.47,.47]){cushion(g,cream,.91,.72,.51,x,.04,.17);block(g,mat('#32618a'),.36,.35,.15,x,.81,-.19,.06);}
  block(g,mat('#cfab7a'),.31,.3,.13,.05,.75,-.18,.055);
 }else if(kind==='med-table'){
  cyl(g,cream,.49,.49,.06,0,.43,0);const top=mat('#efe8d6'),blue=main,clay=mat('#bc8661');
  for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){if(Math.hypot(i*.066,j*.066)>.445)continue;const m=(i+j)%3===0?blue:((i-j)%5===0?clay:top);block(g,m,.062,.008,.062,i*.066,.466,j*.066);}
  cyl(g,cream,.22,.3,.39,0,.2,0);ring(g,blue,.488,.464,.012);
 }else if(kind==='med-lamp'){
  const glow=mat(color||def.color,{emissive:'#ccb17b',emissiveIntensity:.1});g.userData.editableMaterials=[glow];
  const pts=[];for(let i=0;i<=32;i++){const a=Math.PI*i/32;pts.push([Math.cos(a)*.25,.51+Math.sin(a)*.25,0]);}tube(g,glow,[[.25,.07,0],[.25,.51,0]],.095);tube(g,glow,[[-.25,.07,0],[-.25,.51,0]],.095);tube(g,glow,pts,.095,true);
  const line=mat('#b9b09c');for(const x of [-.25,.25])for(let i=0;i<9;i++){const a=i*Math.PI*2/9;tube(g,line,[[x+Math.cos(a)*.095,.08,Math.sin(a)*.095],[x+Math.cos(a)*.095,.5,Math.sin(a)*.095]],.0025);}
  cyl(g,brass,.12,.12,.035,-.25,.035,0);cyl(g,brass,.12,.12,.035,.25,.035,0);
 }else if(kind==='med-vases'){
  jar(g,main,.18,.56,-.23,0,0);const blue=mat('#315f86');jar(g,blue,.145,.4,.16,0,.06);jar(g,cream,.095,.28,.31,0,-.17);
  for(let i=0;i<4;i++)ring(g,cream,.143-i*.008,.13+i*.045,.007,Math.PI/2,.16,.06);
  for(let i=0;i<4;i++)tube(g,mat('#8e8159'),[[-.23,.48,0],[-.38+i*.09,.88+(i%2)*.12,-.04]],.007);
 }
 g.updateMatrixWorld(true);return g;
}

export const PRESETS={
 warm:[['rug',.03,.42,0],['sofa',.1,-1.7,0],['chair',-1.72,.15,.3],['coffee',.15,.42,0],['cabinet',2.57,-.47,-Math.PI/2],['plant',2.32,-1.86,0],['lamp',-1.8,-1.5,0],['side',-1.26,1.38,0]],
 tropical:[['rug',0,.45,0],['tropic-sofa',.2,-1.75,0],['tropic-chair',-1.65,.2,.3],['tropic-table',.15,.35,0],['tropic-lamp',1.85,-1.65,0],['tropic-screen',2.55,-.1,-Math.PI/2],['plant',-2.35,-1.6,0]],
 nanyang:[['rug',0,.4,0],['nanyang-sofa',.1,-1.75,0],['nanyang-chair',-1.65,.25,.25],['nanyang-table',.2,.4,0],['nanyang-cabinet',2.58,-.3,-Math.PI/2],['nanyang-lamp',-1.8,-1.65,0],['plant',2.28,-1.85,0]],
 bauhaus:[['rug',0,.42,0],['bauhaus-sofa',.15,-1.7,0],['bauhaus-chair',-1.6,.22,.25],['bauhaus-table',.1,.5,0],['bauhaus-shelf',2.62,-.35,-Math.PI/2],['bauhaus-lamp',-1.9,-1.55,0],['plant',2.2,-1.9,0]],
 japanese:[['rug',0,.4,0],['japan-sofa',.15,-1.75,0],['japan-chair',-1.37,.28,.3],['japan-table',.25,.35,0],['japan-lamp',-1.75,-1.55,0],['japan-screen',2.55,-.2,-Math.PI/2],['plant',2.15,-1.88,0]],
 mediterranean:[['rug',0,.4,0],['med-sofa',.15,-1.68,0],['med-chair',-1.63,.25,.3],['med-table',.2,.5,0],['med-lamp',1.95,-1.8,0],['med-vases',2.25,.25,0],['plant',-2.2,-1.65,0]]
};
