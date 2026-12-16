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
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  page.on('dialog',d=>d.accept());
  await page.addInitScript(()=>{if(!localStorage.getItem('jingju-studio-v1'))localStorage.setItem('jingju-studio-v1','editor-sentinel-do-not-touch');});
  const url=pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href;
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.tools);

  const api=await page.evaluate(()=>({tools:!!__game.tools,guide:__game.tools.guide.list().length,cats:__game.tools.guide.categories().length,templates:__game.tools.templates().length,hud:!!document.getElementById('questToolsBtn'),mobile:!!document.getElementById('questToolsMobile'),dialog:!!document.getElementById('questToolsDialog')}));
  assert(api.tools&&api.dialog&&api.hud&&api.mobile);assert.equal(api.guide,12);assert.equal(api.cats,6);assert.equal(api.templates,6);
  checks.push('設計工具 API 就緒：12 款軟件、6 類篩選、6 個戶型模板，桌面與手機入口皆存在');

  const entries=await page.evaluate(()=>__game.tools.guide.list().map(v=>({id:v.id,name:v.name,cat:v.cat,points:v.points.length,summary:v.summary.length,fit:v.fit.length,caution:v.caution.length,url:v.url,lesson:v.lesson})));
  const names=['Homestyler','酷家樂','Planner 5D','Sweet Home 3D','三維家','RoomSketcher','Floorplanner','SketchUp','Roomstyler','Live Home 3D','IKEA Home Planner','Cedreo'];
  assert.deepEqual(entries.map(v=>v.name),names);
  for(const v of entries){assert(v.points>=3);assert(v.summary>10);assert(v.fit>10);assert(v.caution>10);assert(/^https:\/\//.test(v.url));assert(v.lesson.includes('遊戲對應'));}
  checks.push('12 款軟件資料完整：亮點、適合對象、注意事項、官網與遊戲對應說明皆齊全');

  await page.evaluate(()=>__game.tools.open('guide'));await page.waitForTimeout(250);
  assert.equal(await page.locator('.jt-guide-card').count(),12);
  const width=await page.evaluate(()=>document.getElementById('questToolsDialog').getBoundingClientRect().width);
  assert(width>700,'工具彈窗應為寬版而非預設 470px，實得 '+width);
  await page.screenshot({path:path.join(qa,'27-tools-guide.png')});
  await page.locator('#jtSearch').fill('渲染');assert((await page.locator('.jt-guide-card').count())<12);assert((await page.locator('.jt-guide-card').count())>0);
  await page.locator('#jtSearch').fill('');await page.locator('[data-jt-cat="cloud"]').click();assert.equal(await page.locator('.jt-guide-card').count(),2);
  await page.locator('[data-jt-cat="all"]').click();await page.locator('[data-jt-detail="homestyler"]').click();
  assert.equal(await page.locator('.jt-guide-detail').count(),1);assert.equal(await page.locator('.jt-guide-detail li').count(),3);
  assert((await page.locator('.jt-guide-detail').textContent()).includes('1,000 萬'));
  const link=page.locator('.jt-guide-card[data-jt-guide="homestyler"] a');
  assert.equal(await link.getAttribute('target'),'_blank');assert((await link.getAttribute('rel')).includes('noopener'));
  assert((await page.locator('#jtGuideStat').textContent()).includes('online-interior-design-main/README.md'));
  checks.push('圖鑑搜尋、分類與詳情可用，外部官網使用安全連結，並標註資料來源');

  await page.locator('[data-jt-tab="tools"]').click();await page.waitForTimeout(200);
  assert.equal(await page.locator('.jt-tool').count(),4);
  const plan=await page.evaluate(()=>__game.tools.plan());
  assert(plan.rooms.length>=6&&plan.w>0&&plan.d>0);
  assert.equal(await page.locator('#jtPlanSvg [data-jt-room]').count(),plan.rooms.length);
  await page.screenshot({path:path.join(qa,'25-tools-plan.png')});
  const target=plan.rooms.find(r=>r.kind==='bedroom')||plan.rooms[0];
  await page.locator(`#jtPlanRooms [data-jt-room="${target.id}"]`).click();await page.waitForTimeout(150);
  assert.equal(await page.evaluate(()=>__studio.state.activeRoom),target.id);
  assert((await page.locator(`#jtPlanSvg [data-jt-room="${target.id}"]`).getAttribute('class')).includes('is-active'));
  checks.push('2D 平面圖標出全部房間，點選房間即切換 3D 目前空間並同步高亮');

  await page.evaluate(()=>__game.start(0));await page.evaluate(()=>__game.furniture.arrange(true));await page.waitForTimeout(200);
  const list=await page.evaluate(()=>({list:__game.tools.shoppingList(),score:__game.evaluate().spent,csv:__game.tools.shoppingCSV()}));
  assert.equal(list.list.rows.length,6);assert.equal(list.list.total,list.score);assert.equal(list.list.budget,6500);
  assert(list.csv.includes('"品項","類型","房間","設計點數"'));assert(list.csv.includes('"總計"'));
  await page.locator('[data-jt-tool="list"]').click();assert.equal(await page.locator('.jt-table tbody tr').count(),6);
  assert((await page.locator('.jt-table tfoot').textContent()).includes(list.list.total.toLocaleString('zh-TW')));
  await page.locator('[data-jt-copy="csv"]').click();assert(await page.locator('#jtCsv').isVisible());
  await page.screenshot({path:path.join(qa,'26-tools-shopping.png')});
  checks.push('購物清單即時彙整 6 件家具，總額與任務評分一致，並可產生 CSV');

  await page.locator('[data-jt-tool="shot"]').click();await page.locator('[data-jt-shot="render"]').click();
  const shot=await page.evaluate(()=>{const img=document.querySelector('.jt-shot');return {ok:!!img,src:img?img.src.slice(0,24):'',len:img?img.src.length:0,download:document.querySelector('.jt-download')?.getAttribute('download')};});
  assert(shot.ok&&shot.src.startsWith('data:image/png;base64,'));assert(shot.len>20000);assert(shot.download.includes('.png'));
  checks.push('一鍵效果圖由 WebGL 畫布輸出有效 PNG，並提供下載連結');

  await page.locator('[data-jt-tool="plan"]').click();await page.waitForTimeout(150);
  const dots=await page.evaluate(()=>({api:__game.tools.plan().items.length,svg:document.querySelectorAll('#jtPlanSvg .jt-dot').length}));
  assert.deepEqual(dots,{api:6,svg:6});
  checks.push('平面圖家具圓點與目前布置同步，數量完全一致');

  await page.evaluate(()=>__game.tools.close());
  await page.locator('#save').click();await page.reload();await page.waitForFunction(()=>!!window.__game&&!!window.__game.tools);
  await page.locator('#questResume').click();await page.waitForTimeout(200);
  assert.equal(await page.evaluate(()=>__studio.items.length),6);
  assert.equal(await page.evaluate(()=>__game.state.active),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
  checks.push('使用工具後重新載入仍可恢復原有遊戲進度，原編輯器存檔未被覆寫');

  await page.evaluate(()=>{const k='jingju-design-quests-v1',d=JSON.parse(localStorage.getItem(k));d.best=[3,0,0];localStorage.setItem(k,JSON.stringify(d));});
  await page.reload();await page.waitForFunction(()=>!!window.__game&&!!window.__game.tools);await page.locator('#questResume').click();
  await page.evaluate(()=>__game.tools.open('tools'));await page.locator('[data-jt-tool="template"]').click();
  const tpl=await page.evaluate(()=>({api:__game.tools.templates(),cards:document.querySelectorAll('.jt-template').length,btns:document.querySelectorAll('[data-jt-mission]').length}));
  assert.equal(tpl.cards,6);assert.equal(tpl.btns,3);
  assert.deepEqual(tpl.api.map(v=>v.missionIndex).filter(v=>v>=0),[0,1,2]);
  await page.screenshot({path:path.join(qa,'28-tools-templates.png')});
  await page.locator('[data-jt-mission="1"]').click();await page.waitForTimeout(250);
  assert.equal(await page.evaluate(()=>__game.state.active),1);
  assert.equal(await page.evaluate(()=>__studio.state.layoutId),'loft120');
  assert.equal(await page.evaluate(()=>document.getElementById('questToolsDialog').open),false);
  checks.push('戶型模板列出 6 種戶型，僅 3 個委託模板可開啟，點擊後切換關卡與戶型');

  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(400);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert(await page.locator('#questToolsMobile').isVisible());assert(await page.locator('#questToolsBtn').isHidden());
  await page.locator('#questToolsMobile').click();await page.waitForTimeout(250);
  const mobile=await page.evaluate(()=>{const d=document.getElementById('questToolsDialog'),r=d.getBoundingClientRect();return {w:r.width,vw:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,tabs:document.querySelectorAll('.jt-tabs button').length,tools:document.querySelectorAll('.jt-tool').length};});
  assert(mobile.w<=mobile.vw);assert.equal(mobile.overflow,false);assert.equal(mobile.tabs,2);assert.equal(mobile.tools,4);
  await page.screenshot({path:path.join(qa,'29-tools-mobile.png')});
  await page.locator('[data-jt-tab="guide"]').click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('.jt-close').click();assert.equal(await page.evaluate(()=>document.getElementById('questToolsDialog').open),false);
  checks.push('390px 手機可從分頁進入工具箱與圖鑑，無橫向溢出，彈窗可正常關閉');

  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('全流程無 JavaScript 例外，離線頁面無外部網路請求');

  const report={date:'2026-12-01',browser:'Microsoft Edge headless',feature:'設計工具箱與 12 款軟件圖鑑',checks,errors,externalRequests:requests};
  fs.writeFileSync(path.join(__dirname,'tools-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
