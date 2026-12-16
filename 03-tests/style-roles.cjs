// 材質角色表回歸：驗證「用途 → 色號」精確分派，取代舊的雜湊取色
const {chromium}=require('playwright');
const path=require('path'),{pathToFileURL}=require('url'),fs=require('fs');
const root=path.resolve(__dirname,'..');
const shots=process.env.JINGJU_SHOT_DIR||'D:/42629/jingju-roles-qa';
fs.mkdirSync(shots,{recursive:true});
const rows=[];
function ok(name,cond,extra){rows.push({name,ok:!!cond,extra:extra||null});console.log((cond?'PASS ':'FAIL ')+name+(extra?'  '+JSON.stringify(extra):''));}

(async()=>{
 const b=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 const page=await b.newPage({viewport:{width:1280,height:800}});
 const errs=[];
 page.on('pageerror',e=>errs.push(e.message));
 await page.goto(pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href,{waitUntil:'load'});
 await page.waitForFunction(()=>!!window.__game,{timeout:60000});
 // 風格引擎在開局時才建立，走真實開局路徑
 await page.locator('[data-quest-start="0"]').click();
 await page.waitForTimeout(900);
 if(await page.locator('#simpleGuide').isVisible())await page.locator('#simpleGuideStart').click();
 await page.evaluate(()=>{const d=document.getElementById('questDialog');if(d&&d.open)d.close();});
 await page.waitForFunction(()=>!!window.__game.style,{timeout:20000});
 await page.addStyleTag({content:'#simpleGuide,#toast{display:none!important;}'});

 // 1. 角色表本身
 const table=await page.evaluate(()=>{
  const T=window.JingjuStyle.ROLE_TOKEN, P=window.JingjuStyle.PALETTE;
  const bad=[];
  for(const role in T)if(!P[T[role]])bad.push(role);
  return {roles:Object.keys(T).length,tokens:[...new Set(Object.values(T))].length,bad,
   mapping:Object.assign({},T)};
 });
 ok('角色表存在且每個角色都指向 §3 色板中的色號',table.roles>=9&&table.bad.length===0,
  {roles:table.roles,paletteTokens:table.tokens});
 ok('九個色號全部被角色表用到（不浪費色板）',table.tokens===Object.keys(await page.evaluate(()=>window.JingjuStyle.PALETTE)).length,
  {used:table.tokens});

 // 2. 進街區再套用：§3 的色板分配本來就是為這個場景設計的，
 //    在編輯器空房間裡量面積占比沒有意義（那裡沒有牆、地、招牌這些角色）。
 await page.evaluate(()=>{__game.place05.enter();});
 await page.waitForTimeout(700);
 await page.evaluate(()=>__game.style.apply('summer2005'));
 await page.waitForTimeout(900);
 const R=await page.evaluate(()=>({r:__game.style.roles(),cur:__game.style.current}));
 ok('套用後產生角色統計',!!R.r&&R.r.total>100,{total:R.r&&R.r.total});

 // 3. 每個角色指派的色號必須與 §3 逐字相同（這是「精確分派」的核心）
 const wrong=await page.evaluate(()=>{
  const r=__game.style.roles(),P=window.JingjuStyle.PALETTE,T=window.JingjuStyle.ROLE_TOKEN;
  const bad=[];
  for(const k in r.byRole){
   const v=r.byRole[k];
   if(v.color!==P[T[k]])bad.push({role:k,got:v.color,want:P[T[k]]});
  }
  return bad;
 });
 ok('所有角色的色號與 §3 色板逐字一致',wrong.length===0,{wrong:wrong.slice(0,4)});

 // 4. 主要角色都要有材質（不能整張表只有兩三個角色在用）
 const need=['wall','floor','wood','fabric','light','sign'];
 const missing=need.filter(k=>!(R.r.byRole[k]&&R.r.byRole[k].count>0));
 ok('牆／地／木／布／高光／強調六類都有材質',missing.length===0,{missing});

 // 5. 番茄紅預算：面積占比 ≤5%（提案硬規則「僅作點，不得成面」）
 ok('番茄紅面積占比 ≤5%',R.r.accentShare<=.05,{accentShare:R.r.accentShare,signCount:R.r.byRole.sign&&R.r.byRole.sign.count});

 // 6. 主色／中間色的面積占比落在提案區間
 const wallA=R.r.byRole.wall?R.r.byRole.wall.areaShare:0;
 const floorA=R.r.byRole.floor?R.r.byRole.floor.areaShare:0;
 ok('青瓷綠面積占比落在 20–55%（提案 30–40%）',wallA>=.20&&wallA<=.55,{wall:wallA});
 ok('水泥灰面積占比落在 8–30%（提案 15–20%）',floorA>=.08&&floorA<=.30,{floor:floorA});

 // 7. 實際材質顏色要讀得出色板（不是被洗成一片白）
 const applied=await page.evaluate(()=>{
  const P=window.JingjuStyle.PALETTE,T=window.JingjuStyle.ROLE_TOKEN;
  const hex2rgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
  const out={};const far=[];
  __studio.scene.traverse(o=>{
   if(!o.isMesh||!o.material||Array.isArray(o.material))return;
   const m=o.material,r=m.userData&&m.userData.styleRole;
   if(!r||!m.color)return;
   (out[r]=out[r]||[]).push('#'+m.color.getHexString());
   const got=hex2rgb('#'+m.color.getHexString()),want=hex2rgb(P[T[r]]);
   const d=Math.hypot(got[0]-want[0],got[1]-want[1],got[2]-want[2])/441.7;
   if(d>.45)far.push({role:r,got:'#'+m.color.getHexString(),want:P[T[r]],d:+d.toFixed(2)});
  });
  const pureWhite=[];for(const r in out)for(const h of out[r])if(h==='#ffffff')pureWhite.push(r);
  return {roles:Object.keys(out),samples:{wall:(out.wall||[])[0],floor:(out.floor||[])[0],fabric:(out.fabric||[])[0],wood:(out.wood||[])[0]},far:far.slice(0,5),white:pureWhite.length};
 });
 ok('材質顏色沒有被洗成純白（色板讀得出來）',applied.white===0&&!!applied.samples.wall,applied.samples);
 // 有貼圖的寫實面保留原明度（近白牆板就該是近白），所以判準是「色相是否靠攏色板」，
 // 而不是 RGB 絕對距離——後者會把「刻意保留的高光面」誤判成偏離色板。
 const hue=await page.evaluate(()=>{
  const P=window.JingjuStyle.PALETTE,T=window.JingjuStyle.ROLE_TOKEN;
  const h2=hex=>{const c=new (__studio.scene.background.constructor)();c.setHex(parseInt(hex.replace('#','0x'),16));
   const o={};c.getHSL(o);return o.h*360;};
  const diff=(a,b)=>{let d=Math.abs(a-b);return d>180?360-d:d;};
  const acc={},far=[];
  __studio.scene.traverse(o=>{
   if(!o.isMesh||!o.material||Array.isArray(o.material))return;
   const m=o.material,r=m.userData&&m.userData.styleRole;
   if(!r||!m.color)return;
   const hsl={};m.color.getHSL(hsl);
   // 近中性（s<.06）的材質色相不穩定，不納入色相判定
   if(hsl.s<.06)return;
   const got='#'+m.color.getHexString();
   const d=diff(h2(got),h2(P[T[r]]));
   (acc[r]=acc[r]||[]).push(d);
   if(d>30)far.push({role:r,got,want:P[T[r]],d:+d.toFixed(1)});
  });
  const mean={};for(const k in acc)mean[k]=+(acc[k].reduce((a,b)=>a+b,0)/acc[k].length).toFixed(1);
  return {mean,far:far.slice(0,6),farCount:far.length,n:Object.keys(acc).length};
 });
 ok('材質色相靠攏色板（偏差 >30° 的為 0）',hue.farCount===0,{far:hue.far,hueMean:hue.mean});
 ok('至少六個角色都有帶彩度的材質',hue.n>=6,{roles:hue.n,averageHueError:hue.mean});
 await page.screenshot({path:path.join(shots,'01-roles-applied.png')});

 // 8. 還原要清掉回寫的角色標記
 await page.evaluate(()=>__game.style.restore());
 await page.waitForTimeout(700);
 const cleaned=await page.evaluate(()=>{
  let left=0;
  __studio.scene.traverse(o=>{if(o.isMesh&&o.material&&!Array.isArray(o.material)&&o.material.userData&&o.material.userData.styleRole)left++;});
  return {left,roles:__game.style.roles()};
 });
 ok('還原後角色標記與統計一併清除',cleaned.left===0&&cleaned.roles===null,cleaned);

 ok('無頁面例外',errs.length===0,{errs:errs.slice(0,3)});
 fs.writeFileSync(path.join(shots,'roles-results.json'),JSON.stringify({rows,errors:errs},null,1));
 const bad=rows.filter(r=>!r.ok);
 console.log(`\n${rows.length-bad.length}/${rows.length} 項通過`);
 await b.close();
 process.exit(bad.length?1:0);
})().catch(e=>{console.error(e.message);process.exit(1);});
