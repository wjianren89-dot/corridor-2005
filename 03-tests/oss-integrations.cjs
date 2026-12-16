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
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__studio);

  const geo=await page.evaluate(()=>{
   const G=window.JingjuGeometry;
   const a={cx:0,cz:0,hw:.5,hd:.5,yaw:0};
   const hit={cx:.2,cz:.2,hw:.5,hd:.5,yaw:0};
   const miss={cx:3,cz:3,hw:.5,hd:.5,yaw:0};
   const corners=G.footprintCorners({cx:0,cz:0,hw:1,hd:.1,yaw:Math.PI/4});
   const snap=G.calculateSnap({cx:0,cz:0,hw:.3,hd:.3,yaw:0},{x:.07,z:.05},[],
    [{a:{x:-2,z:-2},b:{x:2,z:-2},thickness:.12}],.12);
   const fake=[{kind:'sofa',room:'living',bounds:{min:{x:0,y:0,z:0},max:{x:1,y:1,z:1}},footprint:a},
    {kind:'chair',room:'living',bounds:{min:{x:.2,y:0,z:.2},max:{x:1.2,y:1,z:1.2}},footprint:hit}];
   const pairsNear=JingjuGameRules.overlaps(fake);
   fake[1].footprint=miss;
   const pairsFar=JingjuGameRules.overlaps(fake);
   const bom=G.bomCSV([{name:'沙發',kind:'sofa',room:'living',price:2400},{name:'沙發',kind:'sofa',room:'living',price:2400}]);
   return {overlap:G.obbOverlap(a,hit),far:G.obbOverlap(a,miss),corners:corners.length,
    snapZ:snap.z,guides:snap.guides.length,pairsNear:pairsNear.length,pairsFar:pairsFar.length,bom};
  });
  assert.equal(geo.overlap,true);assert.equal(geo.far,false);assert.equal(geo.corners,4);
  assert(geo.snapZ>-1.7&&geo.snapZ<-1.55,'靠牆吸附應把家具移到牆邊');
  assert(geo.guides>0);
  assert.equal(geo.pairsNear,1);assert.equal(geo.pairsFar,0,'評分應改用 OBB 而非世界軸包圍盒');
  assert(geo.bom.includes('"數量"')&&geo.bom.includes('2')&&geo.bom.includes('4800'));
  checks.push('開源 SAT／OBB、牆面吸附與 BOM 分組演算法在遊戲內可用，評分改採旋轉感知碰撞');

  await page.locator('[data-quest-start="0"]').click();
  await page.evaluate(()=>__game.furniture.arrange(true));await page.waitForTimeout(250);
  const assist=await page.evaluate(()=>{
   __studio.select(__studio.items[0]);
   const plan=__game.tools.snap(false),moved=__game.tools.snap(true),clear=__game.tools.clearance();
   return {plan,moved,clear:{count:clear.count,items:clear.items.slice(0,3)},ref:__game.tools.referenceLayouts().map(v=>v.id)};
  });
  assert.equal(assist.plan.error,undefined);assert.equal(assist.moved.applied,true);
  assert(Number.isFinite(assist.moved.x)&&Number.isFinite(assist.moved.z));
  assert(Array.isArray(assist.clear.items));assert.equal(assist.ref.length,5);
  assert.deepEqual(assist.ref,['ref-empty','ref-one','ref-two','ref-three','ref-four']);
  checks.push('擺放助手可吸附選取家具、檢查淨距，並提供五種開源布局參考');

  const exported=await page.evaluate(()=>{
   const j=JSON.parse(__game.tools.projectJSON()),c=__game.tools.bomCSV();
   return {version:j.version,layout:j.layoutId,items:j.items.length,rooms:j.rooms.length,
    hasDialogue:!!j.dialogue,hasExplore:!!j.explore,hasEnv:!!j.environment.spent||Number.isFinite(j.spent),csv:c.split('\n').length};
  });
  assert.equal(exported.version,1);assert.equal(exported.items,6);assert(exported.rooms>0);
  assert(exported.hasDialogue&&exported.hasExplore);assert(exported.csv>=3);
  checks.push('設計 JSON 匯出包含家具、環境、對話與探索記憶；BOM CSV 可產生');

  const walk=await page.evaluate(()=>{__game.explore.enter();const s=__game.explore.state();__game.explore.exit();return s.walk;});
  assert.equal(walk.radius,.26);assert.equal(walk.doorGapMargin,.08);assert(walk.obb>0);
  checks.push('探索採 26cm 角色半徑、8cm 門洞餘量與 OBB 家具碰撞體');

  const script=await page.evaluate(()=>__game.dialogue.script());
  assert.equal(script.version,2);assert.equal(script.nodes.length>=9,true);
  await page.evaluate(()=>__game.dialogue.open());
  await page.locator('#residentTalk [data-choice]').filter({hasText:'有沒有偏好的風格？'}).click();
  await page.locator('#residentTalk [data-choice]').filter({hasText:'回到話題'}).click();
  await page.locator('#residentTalk [data-choice]').filter({hasText:'現還缺什麼？'}).click();
  await page.evaluate(()=>__game.dialogue.close());
  await page.evaluate(()=>__game.dialogue.open());
  let labels=await page.evaluate(()=>__game.dialogue.state().choices);
  assert(labels.includes('上次提到的缺項，現在補上了嗎？'),'第二次交談應出現條件對話');
  await page.locator('#residentTalk [data-choice]').filter({hasText:'上次提到的缺項'}).click();
  assert.equal(await page.evaluate(()=>__game.dialogue.state().node),'review');
  await page.evaluate(()=>__game.dialogue.close());
  await page.evaluate(()=>__game.dialogue.open());
  labels=await page.evaluate(()=>__game.dialogue.state().choices);
  assert(labels.includes('還記得我喜歡的風格嗎？'),'第三次交談應觸發風格記憶話題');
  await page.locator('#residentTalk [data-choice]').filter({hasText:'還記得我喜歡的風格'}).click();
  assert((await page.locator('#residentTalk .talk-text').textContent()).includes('你還記得'));
  await page.evaluate(()=>__game.dialogue.close());
  const flags=await page.evaluate(()=>__game.dialogue.state().flags);
  assert.equal(flags.askedGaps,1);assert.equal(flags.askedStyle,1);
  checks.push('對話腳本 v2 支援 when 條件、set 變數與跨對話記憶');

  await page.locator('#save').click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem(__game.storageKey)).scene.dialogue);
  assert.equal(saved.scriptVersion,2);assert.equal(saved.flags.askedGaps,1);
  await page.reload();await page.waitForFunction(()=>!!window.__game&&!!window.__game.tools);
  await page.locator('#questResume').click();
  const restored=await page.evaluate(()=>__game.dialogue.state());
  assert.equal(restored.scriptVersion,2);assert.equal(restored.flags.askedGaps,1);
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
  checks.push('腳本變數隨獨立存檔恢復，原編輯器存檔未被覆寫');

  await page.evaluate(()=>{__studio.select(__studio.items[0]);__game.tools.open('tools');});
  await page.locator('[data-jt-action="snap"]').click();
  assert((await page.locator('#jtSnapResult').textContent()).includes('吸附'));
  await page.locator('[data-jt-action="clearance"]').click();
  assert((await page.locator('#jtSnapResult').textContent()).includes('淨距'));
  await page.locator('[data-jt-tool="template"]').click();
  assert.equal(await page.locator('.jt-ref-card').count(),5);
  await page.screenshot({path:path.join(qa,'30-oss-reference.png')});
  await page.locator('[data-jt-tool="list"]').click();
  assert.equal(await page.locator('[data-jt-export="bom"]').count(),1);
  assert.equal(await page.locator('[data-jt-export="json"]').count(),1);
  checks.push('工具面板實際呈現吸附結果、淨距提示、五套布局與兩種新匯出');

  const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const mp=await mobile.newPage();mp.on('pageerror',e=>errors.push('mobile:'+e.message));
  await mp.goto(url);await mp.waitForFunction(()=>!!window.__game&&!!window.__game.tools);
  await mp.locator('[data-quest-start="0"]').click();
  await mp.locator('#questToolsMobile').click();await mp.locator('[data-jt-tool="template"]').click();
  await mp.waitForTimeout(250);
  assert.equal(await mp.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await mp.locator('.jt-ref-card').count(),5);
  await mp.screenshot({path:path.join(qa,'31-oss-mobile.png')});
  await mobile.close();
  checks.push('390px 手機的工具箱新面板無橫向溢出，布局參考完整可見');

  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('開源移植流程無 JavaScript 例外與外部網路請求');
  const report={date:'2026-12-01',browser:'Microsoft Edge headless',feature:'開源演算法與對話腳本移植',checks,errors,externalRequests:requests};
  fs.writeFileSync(path.join(__dirname,'oss-integrations-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
