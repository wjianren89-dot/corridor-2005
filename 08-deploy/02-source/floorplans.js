import * as THREE from 'three';

const R=(id,name,kind,x,z,w,d,level=0)=>({id,name,kind,x,z,w,d,level});
const colors={living:'#d2bc99',dining:'#e1ccab',bedroom:'#c1cdb8',study:'#b7cacb',kitchen:'#c4d2ce',bath:'#b4c7d3',foyer:'#dfd5c2',balcony:'#cad5ae',stairs:'#c9b499',closet:'#d9c6c0'};
function apartment(id,name,w,d,rooms,people,trade){return{id,name,w,d,rooms,people,trade,category:id.startsWith('flat')?'大平层':'公寓',height:2.9};}
export const FLOORPLANS=[
 apartment('studio60','60㎡ 开放式 Studio',10,6,[R('living','起居 / 睡眠','living',0,0,7,6),R('kitchen','开放厨房','kitchen',7,0,3,3.4),R('bath','卫生间','bath',7,3.4,3,2.6)],'独居、开放空间爱好者','60㎡为扩大版开间；睡眠、办公和起居共处，需考虑油烟与隐私。'),
 apartment('apt60','60㎡ 一室一厅',10,6,[R('bed1','独立卧室','bedroom',0,0,4.1,3),R('kitchen','封闭厨房','kitchen',4.1,0,4.1,3),R('bath','卫生间','bath',8.2,0,1.8,3),R('living','客厅','living',0,3,5.8,3),R('dining','餐厅','dining',5.8,3,2.4,3),R('foyer','入户玄关','foyer',8.2,3,1.8,3)],'独居、情侣','卧室独立，厨房与卫浴靠近入户侧；玄关、餐厅和客厅构成连续公共动线。'),
 apartment('flex65','65㎡ 一室＋多功能房',10,6.5,[R('bed1','主卧','bedroom',0,0,4,3),R('study','多功能房','study',4,0,3,3),R('kitchen','厨房','kitchen',7,0,3,3),R('living','客厅','living',0,3,6.2,3.5),R('dining','餐厅','dining',6.2,3,1.8,2.4),R('bath','卫生间','bath',8,3,2,2.4),R('foyer','入户玄关','foyer',6.2,5.4,3.8,1.1)],'居家办公、有兴趣爱好的人','多功能房可作书房或临时客房；入户玄关连接餐厅与卫浴，房间需核对采光、通风和家具尺寸。'),
 apartment('apt75','75㎡ 紧凑两室一厅',10,7.5,[R('bed1','主卧','bedroom',0,0,4,3.3),R('bed2','次卧','bedroom',4,0,3.3,3.3),R('kitchen','厨房','kitchen',7.3,0,2.7,3.3),R('living','客厅','living',0,3.3,6,4.2),R('dining','餐厅','dining',6,3.3,2,4.2),R('bath','卫生间','bath',8,3.3,2,2.2),R('foyer','入户','foyer',8,5.5,2,2)],'情侣、新婚夫妻、两人合租','次卧用途灵活；需要平衡客餐厅与收纳空间。'),
 apartment('apt90','90㎡ 两室两厅',12,7.5,[R('bed1','主卧','bedroom',0,0,4.4,3.3),R('bed2','次卧','bedroom',4.4,0,3.8,3.3),R('kitchen','厨房','kitchen',8.2,0,3.8,3.3),R('living','客厅','living',0,3.3,6.4,4.2),R('dining','餐厅','dining',6.4,3.3,3.2,4.2),R('bath','卫生间','bath',9.6,3.3,2.4,2.2),R('foyer','入户','foyer',9.6,5.5,2.4,2)],'重视舒适度的情侣、小家庭','客餐厅分区明确，适合聚会；维护和布置成本随面积增加。'),
 apartment('apt110','110㎡ 紧凑三室',12.5,8.8,[R('bed1','主卧','bedroom',0,0,4.4,3.8),R('bed2','儿童房','bedroom',4.4,0,4.1,3.8),R('study','书房 / 客房','study',8.5,0,4,3.8),R('living','客厅','living',0,3.8,6.2,5),R('dining','餐厅','dining',6.2,3.8,3.3,3.2),R('foyer','入户','foyer',6.2,7,3.3,1.8),R('kitchen','厨房','kitchen',9.5,3.8,3,2.8),R('bath','卫生间','bath',9.5,6.6,3,2.2)],'计划育儿、需要独立书房的家庭','三间独立房间用途灵活；布置后仍需保留活动空间。'),
 apartment('flat140','140㎡ 三室大平层',14,10,[R('bed1','主卧','bedroom',0,0,4,3.2),R('bath2','主卫','bath',4,0,2.4,1.8),R('closet','衣帽间','closet',4,1.8,2.4,1.4),R('bed2','次卧','bedroom',6.4,0,3.8,3.2),R('bed3','儿童房','bedroom',10.2,0,3.8,3.2),R('foyer2','卧室走廊','foyer',0,3.2,14,1.2),R('living','客厅','living',0,4.4,6.5,4.2),R('balcony','景观阳台','balcony',0,8.6,6.5,1.4),R('dining','餐厅','dining',6.5,4.4,3.7,2.8),R('foyer','入户玄关','foyer',6.5,7.2,3.7,2.8),R('kitchen','厨房','kitchen',10.2,4.4,3.8,2.8),R('bath','公卫','bath',10.2,7.2,3.8,2.8)],'三口之家、改善型家庭','主卧套间、卧室走廊、分区客餐厅、玄关与景观阳台；公共卫浴靠近卧室与餐厨区。'),
 apartment('flat160','160㎡ 四室大平层',16,10,[R('bed1','主卧','bedroom',0,0,4,3),R('bath2','主卫','bath',0,3,2,1.2),R('closet','衣帽间','closet',2,3,2,1.2),R('bed2','次卧','bedroom',4,0,4,4.2),R('bed3','儿童房','bedroom',8,0,4,4.2),R('study','独立书房','study',12,0,4,4.2),R('foyer2','卧室走廊','foyer',0,4.2,16,1.2),R('living','客厅','living',0,5.4,7.4,3.2),R('balcony','景观阳台','balcony',0,8.6,7.4,1.4),R('dining','餐厅','dining',7.4,5.4,4,4.6),R('kitchen','厨房','kitchen',11.4,5.4,4.6,2.2),R('bath','公卫','bath',11.4,7.6,2.3,2.4),R('foyer','入户玄关','foyer',13.7,7.6,2.3,2.4)],'多孩家庭、需要独立办公空间的人','卧室侧设置连续走廊，主卧含独立卫浴与衣帽间；客餐厨分区明确。'),
 apartment('flat200','200㎡ 五室大平层',20,10,[R('bed1','主卧','bedroom',0,0,4.5,3),R('bath2','主卫','bath',0,3,2.1,1.2),R('closet','衣帽间','closet',2.1,3,2.4,1.2),R('bed2','长辈房','bedroom',4.5,0,4,4.2),R('bed3','儿童房','bedroom',8.5,0,4,4.2),R('study','书房','study',12.5,0,3.7,4.2),R('bed4','客卧','bedroom',16.2,0,3.8,4.2),R('foyer2','卧室走廊','foyer',0,4.2,20,1.2),R('living','客厅','living',0,5.4,9.2,3.2),R('balcony','全景阳台','balcony',0,8.6,9.2,1.4),R('dining','餐厅','dining',9.2,5.4,6,2),R('foyer','入户玄关','foyer',9.2,7.4,5.2,2.6),R('kitchen','厨房','kitchen',15.2,5.4,4.8,2),R('foyer3','卫浴过道','foyer',14.4,7.4,5.6,.9),R('bath','公卫','bath',14.4,8.3,2.8,1.7),R('bath3','客卫','bath',17.2,8.3,2.8,1.7)],'多代同住、重视独立空间的家庭','五室三卫、卧室走廊与独立主卧套间；两间客用卫浴由过道进入。')
];
function loft(id,name,w,d,back,upper,people,trade,stairWidth=1.4){
 const livingW=w*.6,stairLeft=w-stairWidth,stairX=stairLeft+stairWidth/2;
 const rooms=[R('kitchen','开放厨房','kitchen',0,0,w*.43,back),R('bath','卫生间','bath',w*.43,0,w*.22,back),R('foyer','入户 / 储藏','foyer',w*.65,0,w*.35,back),R('living','挑空客厅','living',0,back,livingW,d-back),R('dining','餐厅','dining',livingW,back,stairLeft-livingW,d-back),R('stairs','楼梯区','stairs',stairLeft,back,stairWidth,d-back),...upper];
 return{id,name,w,d,rooms,category:'Loft',height:5.8,people,trade,stairX,back};
}
FLOORPLANS.push(
 loft('loft80','80㎡ Loft · 单卧书房夹层',10,6,2,[R('bed1','夹层卧室','bedroom',0,0,6.5,2,1),R('study','夹层书房','study',6.5,0,2.1,2,1),R('foyer2','上层楼梯厅','foyer',8.6,0,1.4,2,1)],'独居、情侣','下层60㎡＋夹层20㎡；上层设独立楼梯厅连接书房与卧室，夹层进深较紧凑。'),
 loft('loft90','90㎡ Loft · 双卧夹层',10,6,3,[R('bed1','夹层主卧','bedroom',0,0,4.3,2.2,1),R('bed2','夹层次卧','bedroom',4.3,0,4.3,2.2,1),R('foyer2','上层走廊','foyer',0,2.2,8.6,0.8,1),R('foyer3','楼梯平台','foyer',8.6,0,1.4,3,1)],'情侣、需要客房的人','下层60㎡＋夹层30㎡；楼梯先到侧向平台与上层走廊，两间卧室各自开门，避免楼梯直落床边。'),
 loft('loft100','100㎡ Loft · L形工作夹层',10,7,2,[R('bed1','夹层卧室','bedroom',0,0,5.5,2,1),R('foyer2','上层过厅','foyer',5.5,0,4.5,2,1),R('study','侧翼工作廊','study',5.5,2,2,5,1)],'居家办公、创作人群','下层70㎡＋L形夹层30㎡；卧室、楼梯厅与侧翼书房相连，保留主要挑空面。'),
 loft('loft120','120㎡ Loft · 走廊式夹层',12,7.5,3,[R('bed1','夹层主卧','bedroom',2,0,4.5,2.1,1),R('foyer2','上层过厅','foyer',6.5,0,1.2,2.1,1),R('study','夹层书房','study',7.7,0,2.9,2.1,1),R('foyer3','楼梯平台','foyer',10.6,0,1.4,2.1,1),R('foyer4','上层走廊','foyer',2,2.1,10,0.9,1)],'情侣、需要大客厅的人','下层90㎡＋夹层30㎡；卧室、书房分置楼梯平台两侧，后侧走廊连通各空间。'),
 loft('loft150','150㎡ Loft · U形回廊',12.5,8,3,[R('bed1','夹层主卧','bedroom',0,0,5.3,2.2,1),R('bed2','夹层次卧','bedroom',5.3,0,5.3,2.2,1),R('foyer3','上层走廊','foyer',0,2.2,10.6,0.8,1),R('study','左翼阅读廊','study',0,3,1.36,5,1),R('foyer2','右翼楼梯廊','foyer',10.6,0,1.9,6,1)],'喜爱空间层次、阅读与聚会的人','下层100㎡＋夹层50㎡；U形夹层的卧室、走廊与楼梯廊围绕挑空，栏杆侧不宜放置高柜。',1.6),
 loft('loft180','180㎡ Loft · 家庭复式',15,8,4,[R('bed1','上层主卧','bedroom',0,0,5.2,3,1),R('bed2','上层儿童房','bedroom',5.2,0,4.3,3,1),R('study','上层书房','study',9.5,0,3.5,3,1),R('bath2','上层卫浴','bath',13,0,2,3,1),R('foyer2','上层走廊 / 楼梯厅','foyer',0,3,15,1,1)],'需要多房间与上下分区的家庭','下层120㎡＋上层60㎡；楼梯抵达连续走廊，各房间独立开门，卫浴位置需结合给排水条件复核。')
);
FLOORPLANS.forEach(p=>{p.groundArea=Math.round(p.w*p.d*100)/100;p.upperArea=Math.round(p.rooms.filter(r=>r.level===1).reduce((s,r)=>s+r.w*r.d,0)*100)/100;p.area=Math.round((p.groundArea+p.upperArea)*100)/100;p.rooms.forEach(r=>{r.cx=r.x+r.w/2-p.w/2;r.cz=r.z+r.d/2-p.d/2;r.y=r.level*3;r.area=Math.round(r.w*r.d*100)/100;});});
const entryRooms={studio60:'living',apt60:'foyer',flex65:'foyer',apt75:'foyer',apt90:'foyer',apt110:'foyer',flat140:'foyer',flat160:'foyer',flat200:'foyer',loft80:'dining',loft90:'dining',loft100:'dining',loft120:'dining',loft150:'dining',loft180:'dining'};
FLOORPLANS.forEach(p=>{p.entry={room:entryRooms[p.id],edge:'south',width:.92};p.windows=[];
 for(const r of p.rooms){if(!['bedroom','living','study','kitchen'].includes(r.kind))continue;
  const options=[];if(r.z<.001)options.push({edge:'north',axis:'x',fixed:0,start:r.x,end:r.x+r.w,length:r.w,rank:0});if(Math.abs(r.z+r.d-p.d)<.001)options.push({edge:'south',axis:'x',fixed:p.d,start:r.x,end:r.x+r.w,length:r.w,rank:1});if(r.x<.001)options.push({edge:'west',axis:'z',fixed:0,start:r.z,end:r.z+r.d,length:r.d,rank:2});if(Math.abs(r.x+r.w-p.w)<.001)options.push({edge:'east',axis:'z',fixed:p.w,start:r.z,end:r.z+r.d,length:r.d,rank:3});
  const available=options.filter(e=>!(p.entry.room===r.id&&p.entry.edge===e.edge)).sort((a,b)=>b.length-a.length||a.rank-b.rank)[0];if(!available)continue;
  const width=Math.min(r.kind==='bath'?.65:2.25,available.length-.35);if(width<.45)continue;const center=(available.start+available.end)/2;p.windows.push({...available,room:r.id,level:r.level,width,center,sill:r.kind==='bath'?1.1:.82,head:r.kind==='bath'?1.65:2.02});
 }
});
export const getPlan=id=>FLOORPLANS.find(p=>p.id===id)||FLOORPLANS.find(p=>p.id==='apt90');
function pair(a,b){return[a.id,b.id].sort().join('|');}
function accessType(p,a,b){
 const x=a.kind,y=b.kind,types=[x,y],has=(...k)=>types.includes(k[0])&&types.includes(k[1]),privateKinds=['bedroom','study','bath','closet'];
 if(x==='foyer'&&y==='foyer')return'open';
 if(has('living','dining')||has('living','balcony')||has('living','stairs')||has('dining','stairs')||has('dining','foyer')||has('living','foyer'))return'open';
 if(has('living','kitchen')&&(['Loft','studio60'].includes(p.category)||p.id==='apt60'))return'open';
 if(has('kitchen','dining')||has('kitchen','living')||has('bedroom','bath')||has('bedroom','closet'))return'door';
 if(types.includes('foyer')){const other=types.find(k=>k!=='foyer');if(privateKinds.includes(other))return'door';if(['dining','living','kitchen','stairs'].includes(other))return other==='stairs'?'open':other==='kitchen'?'door':'open';}
 if(types.includes('bedroom')&&['living','dining'].includes(types.find(k=>k!=='bedroom')))return'door';
 if(p.category==='Loft'&&types.includes('bedroom')&&types.includes('study'))return'door';
 if(types.includes('study')&&['living','dining','foyer'].includes(types.find(k=>k!=='study')))return'door';
 if(types.includes('bath')&&['foyer','living','dining'].includes(types.find(k=>k!=='bath')))return'door';
 if(types.includes('closet')&&types.includes('bedroom'))return'door';
 if(x==='stairs'||y==='stairs')return'open';
 if(types.includes('foyer')&&privateKinds.includes(types.find(k=>k!=='foyer')))return'door';
 if(types.includes('foyer')&&['living','dining','kitchen'].includes(types.find(k=>k!=='foyer')))return'open';
 return'';
}
for(const p of FLOORPLANS){p.connections=[];for(let i=0;i<p.rooms.length;i++)for(let j=i+1;j<p.rooms.length;j++){const a=p.rooms[i],b=p.rooms[j];if(a.level!==b.level)continue;const touches=Math.abs(a.x+a.w-b.x)<.001||Math.abs(b.x+b.w-a.x)<.001?Math.min(a.z+a.d,b.z+b.d)-Math.max(a.z,b.z)>.01:Math.abs(a.z+a.d-b.z)<.001||Math.abs(b.z+b.d-a.z)<.001?Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.01:false;const type=touches?accessType(p,a,b):'';if(type)p.connections.push({a:a.id,b:b.id,type,level:a.level});}if(p.upperArea){p.stairLanding=p.rooms.find(r=>r.level===1&&p.stairX>=r.x-.001&&p.stairX<=r.x+r.w+.001&&p.back>=r.z-.001&&p.back<=r.z+r.d+.001)?.id||null;}}
function edgeOpening(p,r,edge){const entry=p.entry.room===r.id&&p.entry.edge===edge?{type:'door',center:edge==='north'||edge==='south'?r.x+r.w/2:r.z+r.d/2,width:p.entry.width}:null;const windows=p.windows.filter(w=>w.room===r.id&&w.edge===edge).map(w=>({...w,type:'window'}));return[...(entry?[entry]:[]),...windows];}
function planOpenings(p,level,s,pad){
 const rr=p.rooms.filter(r=>r.level===level),bits=[];
 function opening(axis,fixed,a,b,type){const mid=(a+b)/2,gap=type==='open'?b-a:Math.min(.9,(b-a)*.6),lo=mid-gap/2,hi=mid+gap/2,x=pad+(axis==='x'?lo:fixed)*s,y=pad+(axis==='x'?fixed:lo)*s;
  bits.push(`<path d="M ${x} ${y} ${axis==='x'?'h':'v'} ${gap*s}" stroke="#f1eee5" stroke-width="3.5" fill="none" pointer-events="none"/>`);
  if(type==='door')bits.push(`<path d="M ${x} ${y} ${axis==='x'?'v':'h'} ${gap*s} M ${x+(axis==='x'?gap*s:0)} ${y+(axis==='x'?0:gap*s)} A ${gap*s} ${gap*s} 0 0 1 ${x+(axis==='x'?0:gap*s)} ${y+(axis==='x'?gap*s:0)}" stroke="#63715f" stroke-width=".7" fill="none" pointer-events="none"/>`);
 }
 for(let i=0;i<rr.length;i++)for(let j=i+1;j<rr.length;j++){const a=rr[i],b=rr[j],type=accessType(p,a,b);if(!type)continue;
  if(Math.abs(a.x+a.w-b.x)<.001||Math.abs(b.x+b.w-a.x)<.001){const lo=Math.max(a.z,b.z),hi=Math.min(a.z+a.d,b.z+b.d);if(hi>lo+.01)opening('z',Math.max(a.x,b.x),lo,hi,type);}
  if(Math.abs(a.z+a.d-b.z)<.001||Math.abs(b.z+b.d-a.z)<.001){const lo=Math.max(a.x,b.x),hi=Math.min(a.x+a.w,b.x+b.w);if(hi>lo+.01)opening('x',Math.max(a.z,b.z),lo,hi,type);}
 }
 for(const r of rr){const edges=[['north',r.z,r.x,r.x+r.w,'x'],['south',r.z+r.d,r.x,r.x+r.w,'x'],['west',r.x,r.z,r.z+r.d,'z'],['east',r.x+r.w,r.z,r.z+r.d,'z']];for(const[edge,fixed,a,b,axis]of edges){const outer=edge==='north'?r.z<.001:edge==='south'?Math.abs(r.z+r.d-p.d)<.001:edge==='west'?r.x<.001:Math.abs(r.x+r.w-p.w)<.001;if(!outer)continue;for(const o of edgeOpening(p,r,edge)){if(o.type==='window'){const x=pad+(axis==='x'?o.center-o.width/2:fixed)*s,y=pad+(axis==='x'?fixed:o.center-o.width/2)*s,len=o.width*s;bits.push(`<path d="M ${x} ${y} ${axis==='x'?'h':'v'} ${len}" stroke="#f8f5ea" stroke-width="4"/><path d="M ${x} ${y} ${axis==='x'?'v':'h'} ${axis==='x'?-4:4} M ${x+ (axis==='x'?len:0)} ${y+(axis==='x'?0:len)} ${axis==='x'?'v':'h'} ${axis==='x'?-4:4}" stroke="#6c9ca1" stroke-width="1.8" fill="none"/>`);}else opening(axis,fixed,o.center-o.width/2,o.center+o.width/2,'door');}}
 }
 return bits.join('');
}
export function planSVG(p,level=0,active=''){
 const s=27,pad=12,W=p.w*s+pad*2,H=p.d*s+pad*2;
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${p.name}${level?'上层':'下层'}平面示意图"><rect width="${W}" height="${H}" rx="6" fill="#f1eee5"/>${level?`<rect x="${pad}" y="${pad}" width="${p.w*s}" height="${p.d*s}" fill="#e5e1d7" stroke="#acb1a5" stroke-dasharray="4 4"/><text x="${W/2}" y="${H-22}" text-anchor="middle" fill="#8d9487" font-size="10">挑空 · 此处无上层楼板</text>`:''}${p.rooms.filter(r=>r.level===level).map(r=>{const x=pad+r.x*s,y=pad+r.z*s,w=r.w*s,d=r.d*s;return `<g data-room="${r.id}" tabindex="0" role="button" aria-label="${r.name} ${r.area.toFixed(1)}平方米"><rect x="${x}" y="${y}" width="${w}" height="${d}" fill="${colors[r.kind]}" stroke="${active===r.id?'#307656':'#727d70'}" stroke-width="${active===r.id?4:1.6}"/><text x="${x+w/2}" y="${y+d/2-2}" text-anchor="middle" fill="#354536" font-size="${w<58?8:10}">${r.name.replace('夹层','').replace('上层','')}</text><text x="${x+w/2}" y="${y+d/2+12}" text-anchor="middle" fill="#5b6b59" font-size="8">${r.area.toFixed(1)}㎡</text></g>`;}).join('')}${planOpenings(p,level,s,pad)}</svg>`;
}
export function buildHouse(p,{texture,wallColor,cutaway=true}={}){
 const root=new THREE.Group(),floors=[],walls=[],levels=[new THREE.Group(),new THREE.Group()],labels=[];root.add(...levels);const ownTextures=[];
 const mat=c=>new THREE.MeshStandardMaterial({color:c,roughness:.86});
 const wood=mat('#a88762'),white=mat('#eee9dc'),metal=mat('#52685c'),fabric=mat('#a5b4a1'),glass=new THREE.MeshStandardMaterial({color:'#b7d2cf',roughness:.25,metalness:.08,transparent:true,opacity:.5});
 const wallMat=mat(wallColor),baseMat=mat('#c0b9aa');
 function cube(g,w,h,d,x,y,z,m){const a=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);a.position.set(x,y,z);a.castShadow=true;a.receiveShadow=true;g.add(a);return a;}
 function wall(level,x,z,w,d,full=2.8,base=0){const m=cube(levels[level],w,full,d,x,level*3+base+full/2,z,wallMat);m.userData.fullHeight=full;m.userData.baseHeight=base;const visibleHeight=cutaway?Math.max(0,Math.min(full,.62-base)):full;m.scale.y=visibleHeight/full;m.visible=visibleHeight>.001;m.position.y=level*3+base+visibleHeight/2;walls.push(m);}
 const levelRects=l=>p.rooms.filter(r=>r.level===l);
 function windowPane(l,axis,fixed,a,b,sill,head){const span=b-a,h=head-sill,mid=(a+b)/2,y=l*3+(head+sill)/2;if(axis==='x'){cube(levels[l],span,h,.04,mid,y,fixed,glass);for(const x of [a,mid,b])cube(levels[l],.045,h+.08,.075,x,y,fixed,metal);for(const yy of [l*3+sill,l*3+head])cube(levels[l],span,.045,.075,mid,yy,fixed,metal);}else{cube(levels[l],.04,h,span,fixed,y,mid,glass);for(const z of [a,mid,b])cube(levels[l],.075,h+.08,.045,fixed,y,z,metal);for(const yy of [l*3+sill,l*3+head])cube(levels[l],.075,.045,span,fixed,yy,mid,metal);}}
 function segment(l,axis,fixed,start,end,openings=[],open=false){if(open||end-start<.08)return;const usable=openings.map(o=>({...o,left:Math.max(start,o.center-o.width/2),right:Math.min(end,o.center+o.width/2)})).filter(o=>o.right-o.left>.06).sort((a,b)=>a.left-b.left);let cursor=start;for(const o of usable){if(o.left>cursor+.01){const v=(cursor+o.left)/2;wall(l,axis==='x'?v:fixed,axis==='x'?fixed:v,axis==='x'?o.left-cursor:.1,axis==='x'?.1:o.left-cursor);}if(o.type==='window'){const mid=(o.left+o.right)/2,wide=o.right-o.left,sill=o.sill??.82,head=o.head??2.02;wall(l,axis==='x'?mid:fixed,axis==='x'?fixed:mid,axis==='x'?wide:.1,axis==='x'?.1:wide,sill);wall(l,axis==='x'?mid:fixed,axis==='x'?fixed:mid,axis==='x'?wide:.1,axis==='x'?.1:wide,2.8-head,head);windowPane(l,axis,fixed,o.left,o.right,sill,head);}else{const mid=(o.left+o.right)/2,cut=o.right-o.left,doorMat=mat('#88785e');wall(l,axis==='x'?mid:fixed,axis==='x'?fixed:mid,axis==='x'?cut:.1,axis==='x'?.1:cut,.68,2.12);cube(levels[l],axis==='x'?cut:.055,.025,axis==='x'?.055:cut,axis==='x'?mid:fixed,l*3+.025,axis==='x'?fixed:mid,doorMat);}cursor=Math.max(cursor,o.right);}if(end>cursor+.01){const v=(cursor+end)/2;wall(l,axis==='x'?v:fixed,axis==='x'?fixed:v,axis==='x'?end-cursor:.1,axis==='x'?.1:end-cursor);}}
 for(const r of p.rooms){
  const g=levels[r.level],floorMat=new THREE.MeshStandardMaterial({color:r.kind==='bath'?'#cfdbd9':r.kind==='balcony'?'#bcc4a4':'#ffffff',map:['bath','balcony'].includes(r.kind)?null:texture,roughness:.85});
  const f=cube(g,r.w,.12,r.d,r.cx,r.y-.07,r.cz,floorMat);f.userData.room=r.id;if(!['bath','balcony'].includes(r.kind))floors.push(f);
  const x=r.cx,z=r.cz,y=r.y;
  if(r.kind==='bedroom'||(p.id==='studio60'&&r.kind==='living')){
   const bw=Math.min(1.65,r.w-.32),bd=Math.min(2,r.d-.16),bz=z-Math.max(0,(r.d-bd)/2-.14),bx=p.id==='studio60'?x-r.w/2+1.2:x;
   cube(g,bw,.25,bd,bx,y+.2,bz,wood);cube(g,bw-.05,.19,bd-.06,bx,y+.41,bz,white);cube(g,bw-.08,.07,bd*.54,bx,y+.54,bz+bd*.15,fabric);cube(g,bw,.8,.1,bx,y+.48,bz-bd/2,wood);
   for(const off of [-bw*.24,bw*.24])cube(g,bw*.38,.11,.36,bx+off,y+.57,bz-bd*.3,white);
   if(r.w>3&&r.d>2.7)cube(g,Math.min(r.w-1,2.4),1.6,.5,x,y+.8,z+r.d/2-.35,white);
  }else if(r.kind==='kitchen'){
   const len=Math.max(.7,r.w-.3);cube(g,len,.85,.62,x,y+.425,z-r.d/2+.42,white);cube(g,len+.04,.055,.65,x,y+.88,z-r.d/2+.42,wood);
   cube(g,.55,.025,.38,x-.25,y+.92,z-r.d/2+.42,metal);cube(g,.45,.02,.4,x+len*.3,y+.92,z-r.d/2+.42,metal);
   for(let i=0;i<Math.floor(len/.7);i++)cube(g,.012,.65,.02,x-len/2+.7*i,y+.45,z-r.d/2+.74,wood);
   if(r.d>2.2)cube(g,.65,1.8,.65,x+r.w/2-.45,y+.9,z+r.d/2-.45,white);
  }else if(r.kind==='bath'){
   cube(g,.6,.75,.44,x-r.w/2+.43,y+.375,z-r.d/2+.4,white);cube(g,.52,.04,.35,x-r.w/2+.43,y+.78,z-r.d/2+.4,metal);
   cube(g,.45,.38,.65,x+r.w/2-.4,y+.19,z+r.d/2-.5,white);cube(g,.45,.55,.16,x+r.w/2-.4,y+.45,z+r.d/2-.75,white);
   cube(g,.85,.025,.85,x+r.w/2-.5,y+.04,z-r.d/2+.5,glass);
  }else if(r.kind==='dining'){
   const tw=Math.min(1.45,r.w-.35);cube(g,tw,.09,.85,x,y+.76,z,wood);for(const a of [-tw*.38,tw*.38])for(const b of [-.3,.3])cube(g,.06,.73,.06,x+a,y+.36,z+b,metal);
   for(const off of [-.68,.68]){cube(g,Math.min(.5,tw*.65),.08,.45,x,y+.43,z+off,fabric);cube(g,.08,.4,.08,x,y+.2,z+off,wood);cube(g,.5,.45,.06,x,y+.65,z+off+Math.sign(off)*.2,wood);}
  }else if(r.kind==='study'){
   const along=r.w<2.5;
   cube(g,along?.5:Math.min(1.6,r.w-.3),.06,along?Math.min(1.6,r.d-.3):.6,x,y+.75,z,wood);cube(g,.13,.72,.13,x,y+.36,z,metal);cube(g,.35,.27,.06,x,y+.92,z,metal);
  }else if(r.kind==='balcony'){for(const off of [-.32,.32])cube(g,.35,.35,.35,x+r.w/2-.5,y+.18,z+off,wood);}
  const c=document.createElement('canvas');c.width=256;c.height=72;const ctx=c.getContext('2d');ctx.fillStyle='#465747';ctx.font='500 28px Microsoft YaHei';ctx.textAlign='center';ctx.fillText(r.name,128,32);ctx.font='20px Segoe UI';ctx.fillText(`${r.area.toFixed(1)} m²`,128,60);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;ownTextures.push(t);
  const label=new THREE.Mesh(new THREE.PlaneGeometry(Math.min(2.1,r.w-.1),.58),new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false}));label.rotation.x=-Math.PI/2;label.position.set(x,y+.02,z+r.d/2-.36);g.add(label);labels.push(label);
 }
 // Shared boundaries are solid unless the room relationship calls for a real passage.
 for(let l=0;l<2;l++){
  const rr=levelRects(l);
  for(let i=0;i<rr.length;i++)for(let j=i+1;j<rr.length;j++){
   const a=rr[i],b=rr[j],type=accessType(p,a,b),opening=type==='door';
   if(Math.abs(a.x+a.w-b.x)<.001||Math.abs(b.x+b.w-a.x)<.001){const lo=Math.max(a.z,b.z),hi=Math.min(a.z+a.d,b.z+b.d);if(hi>lo+.01)segment(l,'z',(Math.max(a.x,b.x))-p.w/2,lo-p.d/2,hi-p.d/2,opening?[{type:'door',center:(lo+hi)/2-p.d/2,width:Math.min(.9,(hi-lo)*.6)}]:[],type==='open');}
   if(Math.abs(a.z+a.d-b.z)<.001||Math.abs(b.z+b.d-a.z)<.001){const lo=Math.max(a.x,b.x),hi=Math.min(a.x+a.w,b.x+b.w);if(hi>lo+.01)segment(l,'x',(Math.max(a.z,b.z))-p.d/2,lo-p.w/2,hi-p.w/2,opening?[{type:'door',center:(lo+hi)/2-p.w/2,width:Math.min(.9,(hi-lo)*.6)}]:[],type==='open');}
  }
  if(!rr.length)continue;
  // Outer perimeter; exposed upper edges receive balustrades below.
  for(const r of rr){for(const[edge,axis,fixed,start,end,outer]of [['west','z',-p.w/2,r.z-p.d/2,r.z+r.d-p.d/2,r.x<.001],['east','z',p.w/2,r.z-p.d/2,r.z+r.d-p.d/2,Math.abs(r.x+r.w-p.w)<.001],['north','x',-p.d/2,r.x-p.w/2,r.x+r.w-p.w/2,r.z<.001],['south','x',p.d/2,r.x-p.w/2,r.x+r.w-p.w/2,Math.abs(r.z+r.d-p.d)<.001]]){if(!outer)continue;
    if(r.kind==='balcony'&&edge==='south'){const span=end-start,mid=(start+end)/2;cube(levels[l],axis==='x'?span:.04,.08,axis==='x'?.07:span,axis==='x'?mid:fixed,l*3+.95,axis==='x'?fixed:mid,metal);for(let v=start;v<=end+.01;v+=.45)cube(levels[l],.045,.95,.045,axis==='x'?v:fixed,l*3+.5,axis==='x'?fixed:v,metal);continue;}
    const os=edgeOpening(p,r,edge).map(o=>({...o,center:o.center-(axis==='x'?p.w/2:p.d/2)}));segment(l,axis,fixed,start,end,os);
   }}
 }
 const rails=[];
 function rail(axis,fixed,a,b){if(b-a<.08)return;const length=b-a,mid=(a+b)/2,g=levels[1];const m=cube(g,axis==='x'?length:.035,.035,axis==='x'?.035:length,axis==='x'?mid:fixed,3.97,axis==='x'?fixed:mid,metal);rails.push(m);for(let v=a;v<=b+.001;v+=.4)cube(g,.025,.9,.025,axis==='x'?v:fixed,3.5,axis==='x'?fixed:v,metal);}
 if(p.upperArea){
  const up=levelRects(1);
  for(const r of up){for(const [axis,fixed,a,b] of [['x',r.z+r.d,r.x,r.x+r.w],['x',r.z,r.x,r.x+r.w],['z',r.x+r.w,r.z,r.z+r.d],['z',r.x,r.z,r.z+r.d]]){
   if((axis==='x'&&(fixed<.001||Math.abs(fixed-p.d)<.001))||(axis==='z'&&(fixed<.001||Math.abs(fixed-p.w)<.001)))continue;
   const blocks=up.filter(q=>q!==r&&(axis==='x'?(Math.abs(q.z-fixed)<.001||Math.abs(q.z+q.d-fixed)<.001):(Math.abs(q.x-fixed)<.001||Math.abs(q.x+q.w-fixed)<.001))).map(q=>axis==='x'?[q.x,q.x+q.w]:[q.z,q.z+q.d]);
   const cuts=[a,b,...blocks.flat().filter(v=>v>a&&v<b)].sort((v,w)=>v-w);
   for(let i=0;i<cuts.length-1;i++){const c=cuts[i],d=cuts[i+1],m=(c+d)/2;if(blocks.some(([s,e])=>m>s-.001&&m<e+.001))continue;
    // Stair reaches the front edge of the rear mezzanine; leave a landing opening.
    if(axis==='x'&&Math.abs(fixed-p.back)<.001){const sx=p.stairX;if(d>sx-.6&&c<sx+.6){if(c<sx-.6)rail(axis,fixed-p.d/2,c-p.w/2,sx-.6-p.w/2);if(d>sx+.6)rail(axis,fixed-p.d/2,sx+.6-p.w/2,d-p.w/2);continue;}}
    rail(axis,fixed-(axis==='x'?p.d/2:p.w/2),c-(axis==='x'?p.w/2:p.d/2),d-(axis==='x'?p.w/2:p.d/2));
   }
  }}
  const stairG=new THREE.Group();levels[0].add(stairG);stairG.name='staircase';const run=p.d-p.back-.18,N=16,sx=p.stairX-p.w/2;
  for(let i=0;i<N;i++){const h=(i+1)*3/N,z=p.d/2-.12-(i+.5)*run/N;cube(stairG,1.08,.09,run/N+.025,sx,h-.045,z,wood);cube(stairG,.035,.85,.035,sx-.55,h+.42,z,metal);}
  const start=new THREE.Vector3(sx-.55,.9,p.d/2-.1),end=new THREE.Vector3(sx-.55,3.9,p.back-p.d/2);const dir=end.clone().sub(start),hand=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,dir.length(),8),metal);hand.position.copy(start).add(end).multiplyScalar(.5);hand.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());stairG.add(hand);
 }
 cube(root,p.w+.3,.15,p.d+.3,0,-.22,0,baseMat);
 return{root,floors,walls,levels,labels,ownTextures,cutaway(value){walls.forEach(m=>{const l=m.parent===levels[1]?1:0,base=m.userData.baseHeight,full=m.userData.fullHeight,h=value?Math.max(0,Math.min(full,.62-base)):full;m.visible=h>.001;m.scale.y=h/full;m.position.y=l*3+base+h/2;});},showLevel(value){levels.forEach((g,i)=>g.visible=value==='all'||String(i)===String(value));}};
}
