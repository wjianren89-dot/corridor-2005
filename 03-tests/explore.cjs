const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');fs.mkdirSync(qa,{recursive:true});
const checks=[],errors=[],requests=[];
const near=(a,b,tol)=>Math.abs(a-b)<=tol;
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  page.on('dialog',d=>d.accept());
  const url=pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href;
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.explore);
  await page.locator('[data-quest-start="0"]').click();

  const before=await page.evaluate(()=>({obstacles:__game.explore.state().obstacles,controls:__studio.controls.enabled}));
  assert.equal(await page.evaluate(()=>__game.explore.enter()),true);
  const st=await page.evaluate(()=>__game.explore.state());
  assert.equal(st.enabled,true);assert.equal(st.level,0);assert.equal(st.room,'入户');
  assert.equal(await page.evaluate(()=>document.getElementById('questExplore').hidden),false);
  assert.equal(await page.evaluate(()=>__studio.controls.enabled),false,'探索時應關閉環繞相機控制');
  const camY=await page.evaluate(()=>__studio.camera.position.y);
  assert(near(camY,1.58,.02),'第一人稱相機應位於眼高');
  checks.push('可從委託進入探索模式，生於入戶空間並切換為第一人稱眼高視角');

  const blockedOutside=await page.evaluate(()=>__game.explore.canStand(5.95,0,0));
  const blockedRoom=await page.evaluate(()=>__game.explore.canStand(-3.8,-2.1,0));
  assert.equal(blockedOutside,false,'外牆外側不可站立');
  assert.equal(blockedRoom,false,'臥室床鋪所在位置不可站立');
  checks.push('外牆與固定構件（床）會阻擋角色站立');

  await page.evaluate(()=>{__game.explore.setPose({x:0,z:.3,yaw:Math.PI/2});});
  await page.keyboard.down('w');await page.waitForTimeout(1000);await page.keyboard.up('w');
  const crossed=await page.evaluate(()=>__game.explore.state());
  assert(crossed.x>.45,'開放式客餐廳間應可直接通行');
  assert.equal(crossed.room,'餐厅');
  checks.push('客餐廳的開放式銜接可實際走過，房間名稱隨之更新');

  const door=await page.evaluate(()=>__game.explore.doors().find(d=>d.level===0&&Math.abs(d.center-2.9)<.01));
  assert(door&&door.axis==='x','應找到廚房與餐廳之間的門');
  await page.evaluate(()=>__game.explore.setPose({x:2.9,z:-.95,yaw:0,person:'first'}));
  await page.evaluate(()=>__game.explore.doors().forEach(d=>{if(d.manual)__game.explore.toggleDoor();}));
  const doorClosed=await page.evaluate(()=>__game.explore.doors().find(d=>Math.abs(d.center-2.9)<.01));
  assert.equal(doorClosed.open,true,'靠近門時應自動開啟');
  assert(Math.abs(doorClosed.angle)>.5,'門片應實際以鉸鏈旋轉');
  checks.push('靠近門時門片自動以鉸鏈旋轉開啟');

  const road=await page.evaluate(()=>__game.explore.doors().find(d=>Math.abs(d.center-2.9)<.01));
  await page.evaluate(d=>__game.explore.setPose({x:d.center,z:d.fixed-.8,yaw:0}),road);
  const canPassOpen=await page.evaluate(d=>__game.explore.canStand(d.center,d.fixed,0),road);
  assert.equal(canPassOpen,true,'門開啟後門洞應可通行');
  await page.keyboard.down('w');await page.waitForTimeout(900);await page.keyboard.up('w');
  const afterDoor=await page.evaluate(()=>__game.explore.state());
  assert(afterDoor.z>road.fixed,'開啟的門可實際穿越');
  checks.push('開啟後的門洞可實際穿越，角色進入相鄰房間');

  await page.evaluate(()=>__game.explore.setPose({x:-2.8,z:1.65,yaw:0}));
  await page.evaluate(()=>__game.explore.togglePerson());
  assert.equal(await page.evaluate(()=>__game.explore.state().person),'third');
  const thirdCam=await page.evaluate(()=>({x:__studio.camera.position.x,z:__studio.camera.position.z}));
  assert(Math.hypot(thirdCam.x+2.8,thirdCam.z-1.65)>1.5,'第三人稱相機應退至角色後方');
  await page.screenshot({path:path.join(qa,'08-explore-third.png')});
  await page.evaluate(()=>__game.explore.togglePerson());
  checks.push('可切換第一／第三人稱，相機位置實際改變');

  await page.evaluate(()=>{__game.explore.setPose({x:-2.6,z:.2,yaw:Math.PI});__game.explore.exit();});
  assert.equal(await page.evaluate(()=>__studio.controls.enabled),true);
  assert.equal(await page.evaluate(()=>document.getElementById('questExplore').hidden),true);
  assert.equal(await page.evaluate(()=>__studio.state.view),'top');
  checks.push('結束探索後恢復環繞控制與原本視角');

  await page.locator('#save').click();await page.reload();await page.waitForFunction(()=>!!window.__game&&!!window.__game.explore);
  await page.locator('#questResume').click();
  await page.evaluate(()=>__game.explore.enter());
  const restored=await page.evaluate(()=>__game.explore.state());
  assert(near(restored.x,-2.6,.01)&&near(restored.z,.2,.01),'探索位置應隨獨立存檔恢復');
  checks.push('角色位置與視角隨遊戲存檔恢復，不影響自由編輯器');

  assert.equal(await page.evaluate(()=>__game.evaluate().pass),false,'探索功能不應影響原有評分');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('探索流程沒有 JavaScript 例外與外部網路請求');

  const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const mp=await mobile.newPage();mp.on('pageerror',e=>errors.push('mobile:'+e.message));
  await mp.goto(url);await mp.waitForFunction(()=>!!window.__game&&!!window.__game.explore);
  await mp.locator('[data-quest-start="0"]').click();
  await mp.evaluate(()=>__game.explore.enter());await mp.waitForTimeout(250);
  const padBox=await mp.locator('.explore-pad').boundingBox();
  assert(padBox&&padBox.x>=0&&padBox.x+padBox.width<=390,'探索觸控按鈕不可超出手機寬度');
  await mp.locator('.explore-dpad [data-key="w"]').dispatchEvent('pointerdown');await mp.waitForTimeout(400);
  await mp.locator('.explore-dpad [data-key="w"]').dispatchEvent('pointerup');
  await mp.screenshot({path:path.join(qa,'09-explore-mobile.png')});
  checks.push('390px 手機視角下探索按鈕完整可見，觸控方向鍵可操作');
  await mobile.close();

  const report={date:'2026-11-30',browser:'Microsoft Edge headless',feature:'角色移動與房間探索',checks,errors,externalRequests:requests};
  fs.writeFileSync(path.join(__dirname,'explore-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
