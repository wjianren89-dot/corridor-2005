const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');fs.mkdirSync(qa,{recursive:true});
const checks=[],errors=[],requests=[];
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});page.on('dialog',d=>d.accept());
  const url=pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href;
  await page.goto(url);await page.waitForFunction(()=>!!window.__game);
  await page.locator('[data-quest-start="0"]').click();
  const add=async kind=>{await page.locator(`.furniture-card[data-kind="${kind}"]`).click();await page.waitForTimeout(90);};
  await add('lamp');await add('nanyang-cabinet');
  assert.equal(await page.evaluate(()=>__game.interactions().length),2,'應辨識出一盞燈與一個邊櫃');
  checks.push('自動辨識燈具與邊櫃為可互動物件，並顯示於物件互動面板');

  const lampIndex=await page.evaluate(()=>__game.interactions().find(v=>v.kind==='lamp').index);
  assert.equal(await page.evaluate(i=>__game.toggle(i),lampIndex),true);
  assert.equal(await page.evaluate(i=>__game.interactions().find(v=>v.index===i).on,lampIndex),false);
  assert.equal(await page.evaluate(i=>__studio.items[i].userData.fixtureLight.visible,lampIndex),false);
  const dim=await page.evaluate(i=>{let v=1;__studio.items[i].traverse(o=>{if(o.isMesh&&o.material&&o.material.emissive&&o.material.emissiveIntensity>0)v=Math.min(v,o.material.emissiveIntensity);});return v;},lampIndex);
  assert(dim<=.031,'關閉燈具時自發光應調暗');
  checks.push('燈具開關同時關閉點光源並降低自發光，面板狀態同步更新');

  const cabIndex=await page.evaluate(()=>__game.interactions().find(v=>v.kind==='nanyang-cabinet').index);
  const zBefore=await page.evaluate(i=>__studio.items[i].children.filter(c=>c.isMesh&&Math.abs(c.position.z-.253)<.01).map(c=>c.position.z),cabIndex);
  assert(zBefore.length>=2,'應找到邊櫃的兩片藤門面板');
  assert.equal(await page.evaluate(i=>__game.toggle(i),cabIndex),true);
  const moved=await page.evaluate(i=>__studio.items[i].children.filter(c=>c.userData.questBaseZ!==undefined).map(c=>({base:c.userData.questBaseZ,now:c.position.z})),cabIndex);
  assert(moved.length>=4&&moved.every(v=>Math.abs(v.now-(v.base+.14))<.001),'櫃門開啟時各面板應相對原位移出 0.14');
  checks.push('邊櫃櫃門可開合，面板位置實際改變');
  await page.evaluate(()=>{__studio.select(null);document.querySelector('[data-quest-pane="inspector"]')?.click();});await page.waitForTimeout(300);
  await page.screenshot({path:path.join(qa,'07-interactions.png')});

  await page.evaluate(i=>{__studio.select(__studio.items[i]);__studio.renderer.domElement.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));},lampIndex);
  assert.equal(await page.evaluate(i=>__game.interactions().find(v=>v.index===i).on,lampIndex),true);
  checks.push('場景內雙擊已選取物件可切換開關');

  await page.evaluate(i=>__game.toggle(i),lampIndex);
  await page.selectOption('#artificialPreset','warm');await page.waitForTimeout(650);
  assert.equal(await page.evaluate(i=>__studio.items[i].userData.fixtureLight.visible,lampIndex),false,'切換照明模式後已關閉的燈具應維持關閉');
  checks.push('切換人工照明後仍保留個別燈具的開關狀態');

  await page.locator('#save').click();await page.reload();await page.waitForFunction(()=>!!window.__game);
  await page.locator('#questResume').click();
  assert.equal(await page.evaluate(i=>__game.interactions().find(v=>v.index===i).on,lampIndex),false);
  assert.equal(await page.evaluate(i=>__studio.items[i].userData.fixtureLight.visible,lampIndex),false);
  assert.equal(await page.evaluate(i=>__game.interactions().find(v=>v.index===i).on,cabIndex),true);
  checks.push('開關與櫃門狀態隨獨立遊戲存檔恢復');

  assert.equal(await page.evaluate(()=>__game.evaluate().pass),false,'關閉燈具不應直接影響原有任務判定');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('新增互動流程沒有 JavaScript 例外與外部網路請求');

  const report={date:'2026-11-30',browser:'Microsoft Edge headless',feature:'物件開關互動',checks,errors,externalRequests:requests};
  fs.writeFileSync(path.join(__dirname,'interaction-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
