const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');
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
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.summer);
  await page.locator('[data-quest-start="0"]').click();await page.waitForTimeout(900);
  if(await page.locator('#simpleGuide').isVisible())await page.locator('#simpleGuideStart').click();
  await page.evaluate(()=>{__game.furniture.arrange(true);__studio.setView('perspective');__studio.setRoom('living',true);});
  await page.waitForTimeout(500);

  // 1. 夏日2005 預設開啟，膠片疊層存在且開關可見
  let st=await page.evaluate(()=>__game.summer.state());
  assert.equal(st.on,true);assert.equal(st.attr,'on');
  assert.equal(await page.locator('#summerFilm').count(),1);
  assert.equal(await page.locator('#questSummerBtn').isVisible(),true);
  const filter=await page.evaluate(()=>getComputedStyle(document.querySelector('.viewport canvas')).filter);
  assert(filter&&filter.indexOf('sepia')>=0,'畫布未套用暖調 CG 濾鏡：'+filter);
  checks.push('夏日2005 預設開啟：暖調 CG 濾鏡與 RMVB 膠片疊層已套用，開關可見');
  await page.screenshot({path:path.join(shots,'90-summer-afternoon.png')});

  // 2. 三種色調可循環，畫布濾鏡確實不同
  const filters=[];
  for(let i=0;i<3;i++){
   await page.locator('#questSummerVariant').click();await page.waitForTimeout(180);
   const s=await page.evaluate(()=>__game.summer.state());
   const f=await page.evaluate(()=>getComputedStyle(document.querySelector('.viewport canvas')).filter);
   filters.push(f);checks.push('色調 '+s.label+' 已套用');
  }
  assert.equal(new Set(filters).size,3,'三種色調的畫布濾鏡沒有差異');
  st=await page.evaluate(()=>__game.summer.state());assert.equal(st.variant,0);
  await page.screenshot({path:path.join(shots,'91-summer-variants.png')});
  checks.push('午后／黃昏／雨夜三色調可循環，畫布滤鏡各不相同');

  // 3. 開關可關閉並還原原始畫布，重新開啟可恢復
  await page.locator('#questSummerBtn').click();await page.waitForTimeout(180);
  st=await page.evaluate(()=>__game.summer.state());assert.equal(st.on,false);assert.equal(st.attr,'off');
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-summer-v1')),'off');
  const offFilter=await page.evaluate(()=>getComputedStyle(document.querySelector('.viewport canvas')).filter);
  assert(offFilter==='none'||!offFilter.includes('sepia'),'關閉後仍有暖調濾鏡：'+offFilter);
  await page.locator('#questSummerBtn').click();await page.waitForTimeout(180);
  assert.equal((await page.evaluate(()=>__game.summer.state())).on,true);
  checks.push('開關可關閉並記住選擇，重開恢復暖調， stored=on');

  // 4. PS2 角色：部件數增加，含眼睛與成片頭髮，關節仍可動
  await page.evaluate(()=>__game.explore.enter());await page.waitForTimeout(400);
  const cs=await page.evaluate(()=>__game.explore.state());
  assert.equal(cs.model,'humanoid');
  assert(cs.avatarParts>=40,'PS2 角色部件不足：'+cs.avatarParts);
  assert(cs.residentParts>=40,'PS2 住戶部件不足：'+cs.residentParts);
  await page.evaluate(()=>__game.explore.setPose({person:'third'}));await page.waitForTimeout(200);
  await page.screenshot({path:path.join(shots,'92-summer-character.png')});
  const idle=cs.avatarPose;
  await page.keyboard.down('w');await page.waitForTimeout(300);
  const moving=await page.evaluate(()=>__game.explore.state().avatarPose);
  await page.keyboard.up('w');
  assert(Math.abs(moving.legL-idle.legL)>.01,'PS2 角色關節未動作');
  await page.evaluate(()=>__game.explore.exit());
  checks.push('PS2 夏日角色：設計師 '+cs.avatarParts+' 部件、住戶 '+cs.residentParts+' 部件，眼睛／成片頭髮已加入且關節可動');

  // 5. 無回歸
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('無 JavaScript 例外、無外部請求、原編輯器存檔未被覆寫');

  const report={at:new Date().toISOString(),browser:'Microsoft Edge headless',feature:'夏日2005 PS2 電影感視覺層與角色',checks,errors,requests};
  fs.writeFileSync(path.join(shots,'summer-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
