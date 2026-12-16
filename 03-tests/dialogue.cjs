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
  // 本測試直接操作進階按鈕，先固定為完整模式
  await page.addInitScript(()=>localStorage.setItem('jingju-simple-mode-v1','full'));
  const url=pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href;
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.dialogue);
  await page.locator('[data-quest-start="0"]').click();

  const people=await page.evaluate(()=>__game.dialogue.RESIDENTS.map(p=>({id:p.id,name:p.name,role:p.role})));
  assert.deepEqual(people.map(p=>p.id),['first-home','rainy-loft','coastal-gathering']);
  checks.push('三位委託住戶各有獨立資料與身份');

  assert.equal(await page.evaluate(()=>__game.dialogue.state().resident),'小安');
  const opened=await page.evaluate(()=>__game.dialogue.open());
  assert.equal(opened,true);
  assert.equal(await page.evaluate(()=>document.getElementById('residentTalk').open),true);
  const firstText=await page.locator('#residentTalk .talk-text').textContent();
  assert(firstText.includes('搬進來'),'第一次對話應有自我介紹');
  const choices=await page.locator('#residentTalk [data-choice]').allTextContents();
  assert(choices.includes('聊聊你想要的家')&&choices.includes('有沒有偏好的風格？')&&choices.includes('說說你的生活'));
  assert(choices.includes('現還缺什麼？')&&choices.includes('帶我去房間看看'));
  checks.push('可由 HUD 開啟對話，首頁提供需求、風格、生活、缺口等多條分支');

  await page.locator('#residentTalk [data-choice]').filter({hasText:'有沒有偏好的風格？'}).click();
  const styleText=await page.locator('#residentTalk .talk-text').textContent();
  assert(styleText.includes('暖木現代'),'風格分支應回應該委託的加分風格');
  assert.equal(await page.evaluate(()=>__game.dialogue.state().node),'style');
  checks.push('對話樹可進入風格分支，內容與該關卡的風格需求一致');

  await page.locator('#residentTalk [data-choice]').filter({hasText:'返回'}).click();
  await page.locator('#residentTalk [data-choice]').filter({hasText:'現還缺什麼？'}).click();
  const gapText=await page.locator('#residentTalk .talk-text').textContent();
  assert(gapText.includes('還需要')&&gapText.includes('座椅'),'缺口分支應依目前未完成需求生成');
  assert.equal(await page.locator('#residentTalk .talk-gaps li').count(),4,'第一關四項需求都未完成時應列出四項');
  checks.push('缺口分支依實際評分狀態動態列出未完成需求與建議');

  const beforeScore=await page.evaluate(()=>__game.evaluate().score);
  await page.locator('#residentTalk [data-choice]').filter({hasText:'謝謝，我知道了'}).click();
  await page.locator('#residentTalk [data-choice]').filter({hasText:'帶我去房間看看'}).click();
  assert.equal(await page.evaluate(()=>document.getElementById('residentTalk').open),false,'帶我去房間後應關閉對話');
  assert.equal(await page.evaluate(()=>__game.evaluate().score),beforeScore,'對話過程不應影響評分');
  const note=await page.locator('#questNotice').textContent();
  assert(note.includes('探索模式'),'未進入探索時應提示先進入探索');
  checks.push('對話不改變評分，場景導引會給出正確提示');

  await page.locator('#save').click();
  const savedDialogue=await page.evaluate(()=>JSON.parse(localStorage.getItem(__game.storageKey)).scene.dialogue);
  assert(savedDialogue&&savedDialogue.talks>=1&&savedDialogue.seen.includes('style'),'對話記憶應寫入獨立存檔');
  await page.reload();await page.waitForFunction(()=>!!window.__game&&!!window.__game.dialogue);
  await page.locator('#questResume').click();
  const restored=await page.evaluate(()=>__game.dialogue.state());
  assert(restored.talks>=1&&restored.seen.includes('style'),'對話記憶應隨存檔恢復');
  await page.evaluate(()=>__game.dialogue.open());
  const againText=await page.locator('#residentTalk .talk-text').textContent();
  assert(againText.includes('又見面'),'再次對話應有不同開場問候');
  await page.evaluate(()=>__game.dialogue.close());
  checks.push('對話次數與話題記憶隨存檔恢復，再次交談有不同問候');

  await page.evaluate(()=>__game.explore.enter());
  const resident=await page.evaluate(()=>__game.explore.state().resident);
  assert(resident&&resident.visible,'探索模式应出现住户模型');
  assert.equal(await page.evaluate(()=>__game.explore.talk()),false,'遠離住戶時不可交談');
  await page.evaluate(r=>__game.explore.setPose({x:r.x,z:r.z,yaw:0}),resident);
  assert.equal(await page.evaluate(()=>__game.explore.nearResident()),true);
  await page.keyboard.press('t');
  assert.equal(await page.evaluate(()=>document.getElementById('residentTalk').open),true,'靠近住戶按 T 應開啟對話');
  assert.equal(await page.evaluate(()=>__game.explore.state().suspended),true,'對話時應暫停角色移動');
  const posBefore=await page.evaluate(()=>__game.explore.state());
  await page.keyboard.down('w');await page.waitForTimeout(400);await page.keyboard.up('w');
  const posAfter=await page.evaluate(()=>__game.explore.state());
  assert(Math.abs(posBefore.x-posAfter.x)<.001&&Math.abs(posBefore.z-posAfter.z)<.001,'對話時按移動鍵不應位移');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.getElementById('residentTalk').open),false);
  assert.equal(await page.evaluate(()=>__game.explore.state().suspended),false,'關閉對話後應恢復移動');
  assert.equal(await page.evaluate(()=>__game.explore.state().enabled),true,'關閉對話不應結束探索');
  await page.screenshot({path:path.join(qa,'12-dialogue-explore.png')});
  checks.push('探索中靠近住戶按 T 可交談，對話時暫停移動且 Escape 正確返回');

  await page.evaluate(()=>__game.explore.exit());
  assert.equal(await page.evaluate(()=>__game.evaluate().pass),false,'住戶對話不應影響過關判定');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('對話流程沒有 JavaScript 例外與外部網路請求');

  const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const mp=await mobile.newPage();mp.on('pageerror',e=>errors.push('mobile:'+e.message));
  await mp.addInitScript(()=>localStorage.setItem('jingju-simple-mode-v1','full'));
  await mp.goto(url);await mp.waitForFunction(()=>!!window.__game&&!!window.__game.dialogue);
  await mp.locator('[data-quest-start="0"]').click();
  await mp.locator('#questTalk').click();
  const box=await mp.locator('#residentTalk').boundingBox();
  assert(box&&box.x>=0&&box.x+box.width<=390,'對話框不可超出手機寬度');
  await mp.locator('#residentTalk [data-choice]').first().click();
  await mp.screenshot({path:path.join(qa,'13-dialogue-mobile.png')});
  checks.push('390px 手機寬度下對話框與選項完整可見且可操作');
  await mobile.close();

  const report={date:'2026-11-30',browser:'Microsoft Edge headless',feature:'住戶對話樹',checks,errors,externalRequests:requests};
  fs.writeFileSync(path.join(__dirname,'dialogue-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
