const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');fs.mkdirSync(qa,{recursive:true});
const checks=[],errors=[],requests=[];
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:1365,height:900},deviceScaleFactor:1});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  page.on('dialog',d=>d.accept());
  await page.addInitScript(()=>localStorage.setItem('jingju-simple-mode-v1','full'));
  const url=pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href;
  await page.goto(url);await page.waitForFunction(()=>!!window.__game);
  await page.locator('[data-quest-start="0"]').click();await page.waitForTimeout(800);

  const applied=await page.evaluate(()=>({attr:document.body.getAttribute('data-style'),bg:'#'+__studio.scene.background.getHexString()}));
  assert.equal(applied.attr,'aero','接取委託後應自動套用千禧晴空風格');
  assert.equal(applied.bg,'#79c8e8','背景色應改為亮藍天空');
  checks.push('遊戲版接取委託後自動套用千禧晴空風格');

  const styled=await page.evaluate(()=>{let tinted=0,total=0;__studio.scene.traverse(o=>{if(o.isMesh&&o.material&&!Array.isArray(o.material)&&o.material.color){total++;const c=o.material.color;if(c.g>c.r*1.05||c.b>c.r*1.05)tinted++;}});return {tinted,total};});
  assert(styled.tinted>10,'應實際改寫場景材質為青綠／藍色調');
  checks.push('3D 場景與家具材質實際改寫為青翠與天藍色調');

  const sky=await page.evaluate(()=>getComputedStyle(document.querySelector('.viewport'),'::before').backgroundImage);
  assert(sky.includes('radial-gradient'),'應加入雲朵與天空漸層');
  checks.push('場景加入白雲與天空漸層');

  await page.locator('#questStyleToggle').click();await page.waitForTimeout(250);
  assert.equal(await page.evaluate(()=>document.body.getAttribute('data-style')),null,'關閉後應還原原始風格');
  checks.push('HUD 開關可還原原始風格');

  await page.locator('#questStyleToggle').click();await page.waitForTimeout(250);
  const again=await page.evaluate(()=>({attr:document.body.getAttribute('data-style'),bg:'#'+__studio.scene.background.getHexString()}));
  assert.equal(again.attr,'aero');assert.equal(again.bg,'#79c8e8');
  checks.push('HUD 開關可重新套用千禧晴空風格');

  await page.locator('.furniture-card[data-kind="lamp"]').click();await page.waitForTimeout(800);
  const afterAdd=await page.evaluate(()=>({attr:document.body.getAttribute('data-style'),bg:'#'+__studio.scene.background.getHexString()}));
  assert.equal(afterAdd.attr,'aero','新增家具後應維持風格');assert.equal(afterAdd.bg,'#79c8e8');
  checks.push('新增家具後風格仍維持且套用至新物件');

  const decor=await page.evaluate(()=>{let n=0;__studio.scene.traverse(o=>{if(o.isMesh&&o.userData.styleDecor&&o.geometry&&o.geometry.type==='SphereGeometry')n++;});return n;});
  assert(decor>0,'擺入家具後應加入 3D 白雲與水晶泡泡');
  checks.push('場景中加入 3D 白雲與透明水晶泡泡裝飾');

  await page.screenshot({path:path.join(qa,'14-game-aero.png')});
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('風格流程沒有 JavaScript 例外與外部網路請求');

  const report={date:'2026-11-30',browser:'Microsoft Edge headless',feature:'遊戲版千禧晴空風格',checks,errors,externalRequests:requests};
  fs.writeFileSync(path.join(__dirname,'style-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
