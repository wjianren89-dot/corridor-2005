// 2005 街區實景層的回歸與取景：驗證入口、走位、四個地標視角與零外部請求
const {chromium}=require('playwright');
const path=require('path'),{pathToFileURL}=require('url'),fs=require('fs');
const root=path.resolve(__dirname,'..');
const shots=process.env.JINGJU_SHOT_DIR||'D:/42629/jingju-place05-qa';
fs.mkdirSync(shots,{recursive:true});
const rows=[];
function ok(name,cond,extra){rows.push({name,ok:!!cond,extra:extra||null});console.log((cond?'PASS ':'FAIL ')+name+(extra?'  '+JSON.stringify(extra):''));}

(async()=>{
 const b=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 const page=await b.newPage({viewport:{width:1440,height:900}});
 const errs=[],reqs=[];
 page.on('pageerror',e=>errs.push(e.message));
 page.on('request',r=>{const u=r.url();if(!u.startsWith('file:')&&!u.startsWith('data:')&&!u.startsWith('blob:'))reqs.push(u);});
 await page.goto(pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href,{waitUntil:'load'});
 await page.waitForFunction(()=>!!window.__game&&!!window.__game.place05,{timeout:60000});

 ok('掛載入口按鈕',await page.locator('#p05Open').isVisible());
 await page.evaluate(()=>{document.getElementById('questDialog')?.close&&document.getElementById('questDialog').open&&document.getElementById('questDialog').close();});
 await page.evaluate(()=>__game.place05.enter());
 await page.waitForTimeout(700);
 const s1=await page.evaluate(()=>__game.place05.state());
 ok('進入街區',s1.active,{room:s1.room,meshes:s1.meshes});
 ok('場景有足夠幾何',s1.meshes>260,{meshes:s1.meshes});
 ok('貓已就位',s1.cat);
 await page.addStyleTag({content:'#simpleGuide,#toast,.p05-pad,.p05-hint{display:none!important;}'});

 // 取景輔助：先到點、必要時平移、再對準目標
 const pose=(spot,x,z,lx,ly,lz)=>page.evaluate(a=>{
  __game.place05.teleport(a.spot);
  if(a.x!=null)__game.place05.setPos(a.x,a.z);
  __game.place05.lookAtPoint(a.lx,a.ly,a.lz);
 },{spot,x,z,lx,ly,lz});

 // ① 巷口看店面（對照 frame_9）
 await pose('alley',0,1.6,0,2.5,-2.7);
 await page.waitForTimeout(650);
 await page.screenshot({path:path.join(shots,'01-alley-store.png')});

 // ② 台階與貓（近景）
 await pose('steps',-.18,-.95,.44,.50,-2.10);
 await page.waitForTimeout(500);
 await page.screenshot({path:path.join(shots,'02-steps-cat.png')});

 // ③ 店內（售貨機）
 await pose('door',null,null,-.30,1.35,-3.95);
 await page.waitForTimeout(500);
 await page.screenshot({path:path.join(shots,'03-store-inside.png')});

 // ④ 二樓露台：碎花桌＋風扇（對照 frame_6）
 await pose('landing',-1.02,4.72,1.05,2.24,6.05);
 await page.waitForTimeout(650);
 await page.screenshot({path:path.join(shots,'04-landing-table.png')});

 // ⑤ 樓梯間塗鴉牆（對照 frame_27）
 await pose('stairs',null,null,-2.07,2.0,4.15);
 await page.waitForTimeout(500);
 await page.screenshot({path:path.join(shots,'05-graffiti.png')});

 // ⑥ 從露台回望巷口
 await pose('landing',0.15,5.62,0,.10,.30);
 await page.waitForTimeout(500);
 await page.screenshot({path:path.join(shots,'06-landing-lookdown.png')});

 // ⑦ 窗外街景（對照 frame_21）
 await pose('landing',0.2,5.0,0,3.0,6.72);
 await page.waitForTimeout(500);
 await page.screenshot({path:path.join(shots,'07-window-street.png')});

 // 走位與碰撞
 const walk=await page.evaluate(async()=>{
  const P=__game.place05;
  P.teleport('alley');
  const before=P.state();
  const inside=P.groundAt(0,-3.4);
  const landing=P.groundAt(0,5.9);
  P.teleport('landing');
  return{before:{x:before.x,z:before.z},storeFloor:+inside.toFixed(2),landingFloor:+landing.toFixed(2),blockedWall:!P.state?false:null};
 });
 ok('室內地板抬高 0.54',Math.abs(walk.storeFloor-.54)<.01,walk);
 ok('露台高度 1.52',Math.abs(walk.landingFloor-1.52)<.01);

 // 退出回工作室
 await page.evaluate(()=>__game.place05.exit());
 await page.waitForTimeout(500);
 const s2=await page.evaluate(()=>({active:__game.place05.state().active,ui:document.getElementById('place05').hidden,cls:document.body.classList.contains('place05-active')}));
 ok('退出還原',!s2.active&&s2.ui&&!s2.cls,s2);
 await page.screenshot({path:path.join(shots,'08-back-to-studio.png')});

 ok('無頁面例外',errs.length===0,{errs:errs.slice(0,3)});
 ok('無外部請求',reqs.length===0,{reqs:reqs.slice(0,3)});
 fs.writeFileSync(path.join(shots,'place05-results.json'),JSON.stringify({rows,errors:errs,requests:reqs},null,1));
 const bad=rows.filter(r=>!r.ok);
 console.log(`\n${rows.length-bad.length}/${rows.length} 項通過`);
 await b.close();
 process.exit(bad.length?1:0);
})().catch(e=>{console.error(e.message);process.exit(1);});
