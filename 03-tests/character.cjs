const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');fs.mkdirSync(qa,{recursive:true});
const shots=process.env.JINGJU_SHOT_DIR||qa;fs.mkdirSync(shots,{recursive:true});
const checks=[],errors=[],requests=[];
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!/ERR_FILE_NOT_FOUND/.test(m.text()))errors.push('console:'+m.text());});
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  await page.addInitScript(()=>{if(!localStorage.getItem('jingju-studio-v1'))localStorage.setItem('jingju-studio-v1','editor-sentinel-do-not-touch');});
  const url=pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href;
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.explore&&!!window.JingjuCharacter);
  await page.locator('[data-quest-start="0"]').click();await page.waitForTimeout(700);
  await page.waitForFunction(()=>!!document.getElementById('questCharacterBtn'));
  if(await page.locator('#simpleGuide').isVisible())await page.locator('#simpleGuideStart').click();

  // 1. 角色視角按鈕直接進入第一人稱，攝影機在角色眼睛位置
  await page.locator('#questCharacterBtn').click();await page.waitForTimeout(350);
  let st=await page.evaluate(()=>({s:__game.explore.state(),cam:{x:__studio.camera.position.x,y:__studio.camera.position.y,z:__studio.camera.position.z}}));
  assert.equal(st.s.enabled,true);assert.equal(st.s.person,'first');
  assert(Math.hypot(st.cam.x-st.s.x,st.cam.z-st.s.z)<.02,'第一人稱相機不在角色位置');
  assert(st.cam.y>1.3&&st.cam.y<1.9,'眼睛高度不合理 '+st.cam.y);
  assert.equal(st.s.avatarVisible,false);
  checks.push('「角色視角」一鍵進入第一人稱，相機位置與眼睛高度吻合');
  await page.screenshot({path:path.join(shots,'80-character-first.png')});

  // 2. 人體模型：關節階層已建立，住戶也使用同一套模型
  assert.equal(st.s.model,'humanoid');
  assert(st.s.avatarParts>=20,'角色模型關節數不足：'+st.s.avatarParts);
  assert(st.s.residentParts>=20,'住戶模型關節數不足：'+st.s.residentParts);
  checks.push('程序式人體模型已套用：角色 '+st.s.avatarParts+' 個部件、住戶 '+st.s.residentParts+' 個部件');

  // 3. 第三人稱可看到完整人物，行走時關節會動
  await page.evaluate(()=>__game.explore.togglePerson());await page.waitForTimeout(200);
  st=await page.evaluate(()=>__game.explore.state());
  assert.equal(st.person,'third');assert.equal(st.avatarVisible,true);
  const idle=st.avatarPose;
  await page.keyboard.down('w');await page.waitForTimeout(320);
  const moving=await page.evaluate(()=>__game.explore.state().avatarPose);
  await page.keyboard.up('w');
  assert(idle&&moving&&Math.abs(moving.legL-idle.legL)>.01,'行走時腿部關節沒有動作 '+JSON.stringify([idle,moving]));
  await page.screenshot({path:path.join(shots,'81-character-third.png')});
  checks.push('第三人稱顯示完整人物，行走時腿部關節實際擺動（'+idle.legL+' → '+moving.legL+'）');

  // 4. 回到角色視角並結束，不破壞原本探索開關
  await page.locator('#questCharacterBtn').click();await page.waitForTimeout(150);
  assert.equal(await page.evaluate(()=>__game.explore.state().person),'first');
  assert.equal(await page.evaluate(()=>__game.explore.exit()),true);
  assert.equal(await page.evaluate(()=>__studio.controls.enabled),true);
  checks.push('角色視角按鈕可從第三人稱回到第一人稱，結束後恢復環繞控制');

  // 5. 無回歸
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('無 JavaScript 例外、無外部請求、原編輯器存檔未被覆寫');

  const report={date:'2026-12-07',browser:'Microsoft Edge headless',feature:'角色視角 + 程序式人體模型（GitHub MIT 借鑑）',checks,errors,externalRequests:requests,
   state:await page.evaluate(()=>({character:!!window.JingjuCharacter,explore:__game.explore.state()}))};
  const reportPath=process.env.JINGJU_SHOT_DIR?path.join(shots,'character-results.json'):path.join(__dirname,'character-results.json');
  fs.writeFileSync(reportPath,JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
