const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');fs.mkdirSync(qa,{recursive:true});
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
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.creative&&!!window.__game.simple);
  await page.locator('[data-quest-start="0"]').click();await page.waitForTimeout(900);
  // 创意按钮在预设简易模式下仍可見（灵感盲盒在主操作区）；此处切到完整模式验证原始分组
  await page.evaluate(()=>window.__game.simple.setMode('full'));await page.waitForTimeout(120);

  // 1. 創意層安裝，四個新按钮都在 HUD 上
  const st=await page.evaluate(()=>__game.creative.state());
  assert.equal(st.installed,true);
  for(const id of ['questUndoBtn','questRedoBtn','questIdeaBtn','questBadgeBtn'])assert.equal(await page.locator('#'+id).isVisible(),true,id+' 不可見');
  checks.push('創意層安裝，撤銷／重做／靈感盲盒／成就四個按鈕可見');
  await page.screenshot({path:path.join(qa,'60-creative-hud.png')});

  // 2. 撤銷／重做：新增家具 → 撤回 → 重做
  const before=await page.evaluate(()=>__studio.items.length);
  await page.evaluate(()=>{const r=__studio.layout.rooms.find(v=>v.id==='living');__studio.add('plant',r.cx+1.2,r.cz+.6,0,undefined,true,r.id);__game.creative.capture();});
  await page.waitForTimeout(250);
  const afterAdd=await page.evaluate(()=>__studio.items.length);
  assert.equal(afterAdd,before+1,'新增家具失敗');
  await page.locator('#questUndoBtn').click();await page.waitForTimeout(650);
  const afterUndo=await page.evaluate(()=>__studio.items.length);
  assert.equal(afterUndo,before,'撤銷未回到上一狀態 '+afterUndo);
  await page.locator('#questRedoBtn').click();await page.waitForTimeout(650);
  const afterRedo=await page.evaluate(()=>__studio.items.length);
  assert.equal(afterRedo,before+1,'重做未恢復家具');
  checks.push('快照式撤銷／重做正確還原家具數量（'+before+' → '+afterAdd+' → '+afterUndo+' → '+afterRedo+'）');

  // 3. 每日靈感盲盒：種子可重現、換一張會換卡、一鍵套用新增家具
  await page.locator('#questIdeaBtn').click();await page.waitForTimeout(250);
  assert.equal(await page.evaluate(()=>document.getElementById('creativeDialog').open),true);
  await page.screenshot({path:path.join(qa,'61-creative-dialog.png')});
  const card1=await page.evaluate(()=>__game.creative.state().card);
  assert(card1&&card1.seed>=20260101,'盲盒沒有種子');
  await page.locator('#creativeNext').click();await page.waitForTimeout(200);
  const card2=await page.evaluate(()=>__game.creative.state().card);
  assert.equal(card2.seed,card1.seed+1,'換一張沒有推進種子');
  const preApply=await page.evaluate(()=>__studio.items.length);
  await page.locator('#creativeApply').click();await page.waitForTimeout(500);
  const postApply=await page.evaluate(()=>__studio.items.length);
  assert(postApply>preApply,'一鍵套用沒有新增家具');
  checks.push('每日靈感盲盒：可重現種子、換卡、一鍵套用新增 '+(postApply-preApply)+' 件家具');
  await page.screenshot({path:path.join(qa,'61-creative-idea.png')});

  // 4. 成就面板
  await page.locator('#questBadgeBtn').click();await page.waitForTimeout(250);
  assert.equal(await page.evaluate(()=>document.getElementById('badgeDialog').open),true);
  assert.equal(await page.locator('#badgeList li').count(),5);
  const unlocked=await page.evaluate(()=>Object.keys(__game.creative.state().badges));
  assert(unlocked.includes('idea')&&unlocked.includes('apply'),'靈感成就未解鎖 '+JSON.stringify(unlocked));
  await page.keyboard.press('Escape');await page.waitForTimeout(200);
  checks.push('成就面板列出 5 枚徽章，灵感与套用成就正確解鎖');

  // 5. 無回歸：原編輯器存檔、外部請求、JS 例外
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('無 JavaScript 例外、無外部請求、原編輯器存檔未被覆寫');

  const report={date:'2026-12-07',browser:'Microsoft Edge headless',feature:'GitHub 開源機制移植：有界撤銷／重做 + 每日種子靈感盲盒 + 成就徽章',checks,errors,externalRequests:requests,state:await page.evaluate(()=>__game.creative.state())};
  fs.writeFileSync(path.join(__dirname,'creative-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
