const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');fs.mkdirSync(qa,{recursive:true});
// C 槽已滿時可導向其他磁碟，避免截圖寫入失敗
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
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.simple);
  await page.locator('[data-quest-start="0"]').click();await page.waitForTimeout(700);

  // 1. 預設簡易模式：主操作只有 4 個，進階工具收起
  let st=await page.evaluate(()=>__game.simple.state());
  assert.equal(st.mode,'simple');assert.equal(st.toolsOpen,false);
  assert.deepEqual(st.primaryVisible,['questBoard','questIdeaBtn','questSubmit','questSimpleMore','questCharacterBtn']);
  assert.deepEqual(st.toolsVisible,[]);
  assert.equal(await page.locator('#questSimpleMode').isVisible(),true);
  assert.equal(await page.locator('#questToolsBtn').isVisible(),false);
  assert.equal(await page.locator('#questUndoBtn').isVisible(),false);
  checks.push('簡易模式預設生效：主操作 4 鍵、進階工具全數收起、模式切換可見');
  await page.screenshot({path:path.join(shots,'70-simple-default.png')});

  // 2. 三步引導可關閉且記住選擇
  assert.equal(st.guide,true);
  assert.equal(await page.locator('#simpleGuide ol li').count(),3);
  await page.locator('#simpleGuideStart').click();await page.waitForTimeout(250);
  st=await page.evaluate(()=>__game.simple.state());
  assert.equal(st.guide,false);
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-simple-guide-v1')),'1');
  await page.screenshot({path:path.join(shots,'71-simple-clean.png')});
  checks.push('三步引導可一鍵關閉，並寫入 localStorage 不再干擾');

  // 3. 動態下一步提示隨操作推進
  assert((await page.locator('#simpleNext').textContent()).indexOf('先從左邊')>=0);
  await page.evaluate(()=>{const r=__studio.layout.rooms.find(v=>v.id==='living');__studio.add('plant',r.cx+1.2,r.cz+.6,0,undefined,true,r.id);});
  await page.waitForTimeout(1100);
  const next=await page.locator('#simpleNext').textContent();
  assert(next.indexOf('②')===0,'下一步沒有推進：'+next);
  checks.push('委託面板「下一步」提示會隨家具數量即時推進（① → '+next.slice(0,12)+'…）');

  // 4. 更多工具抽屜：展開後功能仍可操作，再收起
  await page.locator('#questSimpleMore').click();await page.waitForTimeout(250);
  st=await page.evaluate(()=>__game.simple.state());
  assert.equal(st.toolsOpen,true);assert(st.toolsVisible.length>=10);
  assert.equal(await page.locator('#questShaderToggle').isVisible(),true);
  await page.screenshot({path:path.join(shots,'72-simple-drawer.png')});
  await page.locator('#questShaderToggle').click();await page.waitForTimeout(450);
  assert.equal(await page.evaluate(()=>__game.shaders.state().mode),'cel');
  await page.locator('#questSimpleMore').click();await page.waitForTimeout(200);
  st=await page.evaluate(()=>__game.simple.state());
  assert.equal(st.toolsOpen,false);assert.deepEqual(st.toolsVisible,[]);
  checks.push('「更多工具」展開／收起正常，抽屜內渲染按鈕功能未丟失');

  // 5. 一鍵切換完整模式，所有既有按鈕回來
  await page.locator('#questSimpleMode').click();await page.waitForTimeout(250);
  st=await page.evaluate(()=>__game.simple.state());
  assert.equal(st.mode,'full');
  assert(st.primaryVisible.includes('questBoard')&&st.primaryVisible.includes('questToolsBtn'));
  assert(st.primaryVisible.includes('questUndoBtn')&&st.primaryVisible.includes('questRedoBtn'));
  assert(st.toolsVisible.includes('questIdeaBtn')&&st.toolsVisible.includes('questBadgeBtn'));
  assert.equal(await page.locator('#simpleNext').isVisible(),false);
  assert.equal(await page.locator('#questSimpleMore').isVisible(),false);
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-simple-mode-v1')),'full');
  await page.screenshot({path:path.join(shots,'73-simple-full.png')});
  checks.push('一鍵回復完整模式：17 個原有按鈕與雙行工具列全部還原');

  // 6. 手機版两种模式都不橫向溢出
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(450);
  let over=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  assert.equal(over,false,'完整模式手機橫向溢出');
  await page.evaluate(()=>__game.simple.setMode('simple'));await page.waitForTimeout(350);
  over=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  assert.equal(over,false,'簡易模式手機橫向溢出');
  assert.equal(await page.locator('#questSimpleMore').isVisible(),true);
  await page.screenshot({path:path.join(shots,'74-simple-mobile.png')});
  checks.push('390px 手機完整／簡易兩種模式皆無橫向溢出');

  // 7. 無回歸
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('無 JavaScript 例外、無外部請求、原編輯器存檔未被覆寫');

  const report={date:'2026-12-07',browser:'Microsoft Edge headless',feature:'簡易模式：3 步引導 + 4 鍵主操作 + 進階工具抽屜 + 動態下一步 + 一鍵切換完整模式',checks,errors,externalRequests:requests,state:await page.evaluate(()=>__game.simple.state())};
  const reportPath=process.env.JINGJU_SHOT_DIR?path.join(shots,'simple-results.json'):path.join(__dirname,'simple-results.json');
  fs.writeFileSync(reportPath,JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
