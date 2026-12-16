const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),out=process.env.JINGJU_OUTPUT||path.resolve(root,'../../../../outputs/project004-三维家居软装交互展示');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--no-sandbox','--disable-gpu-sandbox','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto(pathToFileURL(path.join(root,'05-delivery/index.html')).href);await page.waitForFunction(()=>!!window.__studio);
 const checks=[];const check=(n,fn)=>{assert(fn,n);checks.push(n);};
 check('15 layouts / 6 distinct lofts',await page.evaluate(()=>__studio.FLOORPLANS.length===15&&__studio.FLOORPLANS.filter(p=>p.category==='Loft').length===6));
 const data=await page.evaluate(()=>__studio.FLOORPLANS.map(p=>({id:p.id,w:p.w,d:p.d,area:p.area,ground:p.groundArea,upper:p.upperArea,rooms:p.rooms})));
 for(const p of data){
  check(p.id+' area 60—200',p.area>=60&&p.area<=200);
  const area=p.rooms.reduce((s,r)=>s+r.w*r.d,0);check(p.id+' area matches rooms',Math.abs(area-p.area)<.001);
  check(p.id+' complete ground',Math.abs(p.rooms.filter(r=>!r.level).reduce((s,r)=>s+r.w*r.d,0)-p.ground)<.001);
  for(const r of p.rooms){assert(r.w>0&&r.d>0&&r.x>=0&&r.z>=0&&r.x+r.w<=p.w+.001&&r.z+r.d<=p.d+.001);for(const q of p.rooms){if(q===r||q.level!==r.level)continue;const overlap=Math.min(r.x+r.w,q.x+q.w)-Math.max(r.x,q.x)>1e-6&&Math.min(r.z+r.d,q.z+q.d)-Math.max(r.z,q.z)>1e-6;assert(!overlap,p.id+' overlap '+r.id+'/'+q.id);}}
  await page.evaluate(id=>__studio.switchLayout(id,false),p.id);await page.waitForTimeout(90);
  const state=await page.evaluate(()=>{const s=__studio,ps=s.renderer.domElement;let nonfinite=0,meshes=0,stair=false;s.house.root.traverse(o=>{if(o.isMesh){meshes++;const a=o.geometry.attributes.position.array;if(!Array.from(a).every(Number.isFinite))nonfinite++;}if(o.name==='staircase')stair=true;});return{layout:s.state.layoutId,items:s.items.length,nonfinite,meshes,stair,pixels:ps.toDataURL().length,roomCount:document.querySelectorAll('#roomSelect option').length};});
  check(p.id+' real scene geometry',state.layout===p.id&&state.meshes>p.rooms.length*5&&state.nonfinite===0&&state.pixels>10000&&state.roomCount===p.rooms.length);
  if(p.upper)check(p.id+' staircase & mezzanine',state.stair);
  await page.evaluate(()=>{__studio.select(null);__studio.controls.update();});
  await page.screenshot({path:path.join(root,'06-temp','layout-'+p.id+'.png')});
 }
 const topology=await page.evaluate(()=>__studio.FLOORPLANS.map(p=>{const levels=[...new Set(p.rooms.map(r=>r.level))],unconnected=[];for(const level of levels){const rr=p.rooms.filter(r=>r.level===level),adj=new Map(rr.map(r=>[r.id,[]]));for(const e of p.connections.filter(e=>e.level===level)){adj.get(e.a)?.push(e.b);adj.get(e.b)?.push(e.a);}const start=level===0?p.entry?.room:p.stairLanding,seen=new Set(),stack=start?[start]:[];while(stack.length){const id=stack.pop();if(seen.has(id))continue;seen.add(id);stack.push(...(adj.get(id)||[]));}unconnected.push(...rr.filter(r=>!seen.has(r.id)).map(r=>r.id));}return{id:p.id,unconnected,entry:p.entry,windows:p.windows,connections:p.connections,rooms:p.rooms,upperArea:p.upperArea,stairLanding:p.stairLanding};}));
 for(const p of topology){check(p.id+' rooms reachable from entrance/stair',p.unconnected.length===0);check(p.id+' single defined entrance',!!p.entry?.room&&p.rooms.some(r=>r.id===p.entry.room&&r.level===0));check(p.id+' exterior daylight windows',p.windows.length>0);check(p.id+' no bedroom-to-bedroom doors',!p.connections.some(e=>e.type==='door'&&p.rooms.find(r=>r.id===e.a)?.kind==='bedroom'&&p.rooms.find(r=>r.id===e.b)?.kind==='bedroom'));if(p.upperArea)check(p.id+' stair lands on upper room',p.rooms.some(r=>r.id===p.stairLanding&&r.level===1));}
 // All current furniture and style presets must still build within the new room boundaries.
 for(const theme of ['warm','tropical','nanyang','bauhaus','japanese','mediterranean']){
  await page.evaluate(theme=>{__studio.switchLayout('apt90',false);__studio.applyTheme(theme,false);},theme);
  check(theme+' preset fits',await page.evaluate(()=>__studio.items.length>=7&&__studio.items.every(o=>__studio.constrain(o))));
 }
 check('all 33 furniture render',await page.evaluate(()=>{let ok=true;for(const d of __studio.library){const g=__studio.makeFurniture(d.kind);g.updateMatrixWorld(true);ok&&=g.children.length>0;g.traverse(o=>{if(o.isMesh){ok&&=Array.from(o.geometry.attributes.position.array).every(Number.isFinite);o.geometry.dispose();}});}return ok;}));
 await page.evaluate(()=>{__studio.switchLayout('loft180',false);__studio.setRoom('bed1');__studio.setLevel('1');__studio.add('chair');});
 check('add furniture on upper floor at y=3',await page.evaluate(()=>__studio.selected.position.y===3&&__studio.selected.userData.room==='bed1'&&__studio.selected.visible));
 await page.locator('#transferRoom').selectOption('living');
 check('transfer floor and room',await page.evaluate(()=>__studio.selected.position.y===0&&__studio.selected.userData.room==='living'&&__studio.state.activeRoom==='living'));
 // Inputs clamp in the assigned room, maintaining actual furniture dimensions.
 await page.locator('#posX').fill('24');await page.locator('#posX').dispatchEvent('change');
 check('clamp furniture to room',await page.evaluate(()=>{const o=__studio.selected,r=__studio.layout.rooms.find(r=>r.id===o.userData.room);return o.position.x<r.cx+r.w/2&&o.position.x>r.cx-r.w/2;}));
 await page.locator('#rotation').fill('45');await page.locator('#rotation').dispatchEvent('input');
 check('rotation still works',await page.evaluate(()=>Math.abs(__studio.selected.rotation.y-Math.PI/4)<.001));
 await page.evaluate(()=>{__studio.setRoom('study');__studio.setLevel('1');__studio.save();});
 const expected=await page.evaluate(()=>JSON.parse(localStorage.getItem('jingju-studio-v1')));
 check('layout geometry revision saved',expected.version===4&&expected.layoutRevision===2);
 check('old geometry save blocked for reworked plan',await page.evaluate(()=>{const d=JSON.parse(localStorage.getItem('jingju-studio-v1'));d.version=3;delete d.layoutRevision;d.layoutId='flat160';return !__studio.validSave(d);}));
 await page.evaluate(()=>{__studio.switchLayout('apt60',false);__studio.restore();});
 check('layout + floor + room + furniture restore',await page.evaluate(e=>{const s=__studio;return s.state.layoutId===e.layoutId&&s.state.activeRoom===e.activeRoom&&s.state.levelView===e.levelView&&s.items.length===e.items.length&&s.items.every((o,i)=>o.userData.room===e.items[i].room&&Math.abs(o.position.x-e.items[i].x)<.001);},expected));
 await page.evaluate(()=>{const d={version:1,items:[{kind:'sofa',color:'#e2d9c9',x:.1,z:-1.7,angle:0}],floor:'oak',wall:'#e6e1d8',light:80,shadows:true,theme:'warm'};localStorage.setItem('jingju-studio-v1',JSON.stringify(d));__studio.restore();});
 check('v1 legacy scene migrates',await page.evaluate(()=>__studio.state.layoutId==='apt90'&&__studio.items.length===1&&__studio.items[0].userData.room==='living'));
 await page.evaluate(()=>{localStorage.setItem('jingju-studio-v1','{"version":2}');__studio.restore();});
 check('bad save preserves scene',await page.evaluate(()=>__studio.items.length===1));
 await page.evaluate(()=>__studio.switchLayout('loft100',false));
 await page.locator('#levelSelect').selectOption('0');
 check('ground view hides mezzanine',await page.evaluate(()=>__studio.house.levels[0].visible&&!__studio.house.levels[1].visible));
 await page.locator('#levelSelect').selectOption('1');
 check('upper view hides ground',await page.evaluate(()=>!__studio.house.levels[0].visible&&__studio.house.levels[1].visible));
 await page.locator('#cutaway').uncheck();
 check('full wall height',await page.evaluate(()=>__studio.house.walls.every(w=>w.visible&&Math.abs(w.scale.y-1)<.001)));
 await page.locator('#cutaway').check();
 check('cutaway restores low walls',await page.evaluate(()=>__studio.house.walls.every(w=>w.visible?Math.abs(w.geometry.parameters.height*w.scale.y-.62)<.001:w.scale.y<.001)));
 await page.locator('#chooseLayoutStage').click();await page.locator('[data-plan-filter="Loft"]').click();
 check('loft gallery has six cards',await page.locator('#layoutGallery .layout-card').count()===6);
 await page.screenshot({path:path.join(root,'06-temp','loft-gallery.png')});
 await page.locator('[data-layout="loft150"]').click();
 check('gallery switches actual layout',await page.evaluate(()=>__studio.state.layoutId==='loft150'&&!document.getElementById('layoutsDialog').open));
 await page.evaluate(()=>{__studio.setLevel('1');__studio.setRoom('bed1');__studio.add('chair');__studio.setView('top');});
 await page.locator('[data-mode="move"]').click();await page.waitForTimeout(250);
 const before=await page.evaluate(()=>({x:__studio.selected.position.x,y:__studio.selected.position.y,z:__studio.selected.position.z,point:__studio.projectItem(__studio.items.indexOf(__studio.selected))}));
 await page.mouse.move(before.point.x,before.point.y);await page.mouse.down();await page.mouse.move(before.point.x+18,before.point.y+10,{steps:8});await page.mouse.up();
 check('upper floor drag respects y=3',await page.evaluate(b=>{const o=__studio.selected;return o&&o.position.y===3&&Math.hypot(o.position.x-b.x,o.position.z-b.z)>.02;},before));
 await page.evaluate(()=>{__studio.switchLayout('loft120',false);__studio.select(null);__studio.setView('perspective');});await page.waitForTimeout(350);
 await page.screenshot({path:path.join(out,'界面预览.png')});
 for(const size of [{width:390,height:844},{width:820,height:1050}]){
  await page.setViewportSize(size);await page.waitForTimeout(350);
  check('no horizontal overflow '+size.width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.locator('#chooseLayoutStage').click();check('mobile loft cards accessible '+size.width,await page.locator('#layoutGallery .layout-card').count()===6);await page.locator('#closeLayouts').click();
  await page.screenshot({path:path.join(root,'06-temp','mobile-layout-'+size.width+'.png'),fullPage:false});
 }
 check('no page exceptions',!errors.length);
 fs.writeFileSync(path.join(root,'03-tests/layout-results.json'),JSON.stringify({passed:checks.length,checks,errors},null,2));
 console.log(JSON.stringify({passed:checks.length,errors}));await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
