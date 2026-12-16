const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');fs.mkdirSync(qa,{recursive:true});
const checks=[],errors=[],requests=[];
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});page.on('dialog',d=>d.accept());
 await page.addInitScript(()=>{if(!localStorage.getItem('jingju-studio-v1'))localStorage.setItem('jingju-studio-v1','editor-sentinel-do-not-touch');});
 const url=pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href;
 await page.goto(url);await page.waitForFunction(()=>!!window.__game);await page.screenshot({path:path.join(qa,'01-mission-board.png')});
 assert.equal(await page.locator('[data-quest-start]').count(),3);assert(await page.locator('[data-quest-start="1"]').isDisabled());assert.equal(await page.evaluate(()=>__game.start(2)),false);checks.push('關卡一開放、後續委託鎖定，無法直接開始未解鎖關卡');
 await page.locator('[data-quest-start="0"]').click();assert.equal(await page.evaluate(()=>__studio.items.length),0);
 const add=async(kind)=>{await page.locator(`.furniture-card[data-kind="${kind}"]`).click();await page.waitForTimeout(70);};
 await add('sofa');await add('sofa');await add('sofa');assert.equal(await page.evaluate(()=>__studio.items.length),2);await page.locator('#duplicate').click();assert.equal(await page.evaluate(()=>__studio.items.length),2);
 await page.locator('#remove').click();assert.equal(await page.evaluate(()=>__game.evaluate().spent),2400);checks.push('購買與複製遵守預算上限，刪除家具全額退回設計點');
 await page.locator('#questSubmit').click();assert.equal(await page.locator('#questDialog h2').textContent(),'還差一點，一起調整');assert.deepEqual(await page.evaluate(()=>__game.state.best),[0,0,0]);await page.locator('#questImprove').click();checks.push('未達任務條件時顯示具體修改需求，不會錯誤解鎖');
 await page.evaluate(()=>{__studio.setView('top');__studio.select(__studio.items[0]);});await page.waitForTimeout(400);
 const point=await page.evaluate(()=>__studio.projectItem(0));const before=await page.evaluate(()=>[__studio.items[0].position.x,__studio.items[0].position.z]);
 await page.mouse.move(point.x,point.y);await page.mouse.down();await page.mouse.move(point.x+35,point.y+22,{steps:10});await page.mouse.up();
 const after=await page.evaluate(()=>[__studio.items[0].position.x,__studio.items[0].position.z]);
 assert(Math.hypot(after[0]-before[0],after[1]-before[1])>.05,'拖曳須實際改變已知家具的位置');assert(await page.evaluate(()=>__studio.selected===__studio.items[0]));assert(await page.evaluate(()=>__studio.controls.enabled));checks.push('射線命中已知家具，拖曳產生實際位移，釋放後相機控制恢復');
 await add('coffee');await add('lamp');await add('plant');assert((await page.evaluate(()=>__game.evaluate().pairs.length))>0);
 await page.locator('#questSubmit').click();assert((await page.locator('#questDialog').textContent()).includes('重疊家具'));await page.locator('#questImprove').click();checks.push('任務家具齊全但互相重疊時，仍須調整才能過關');
 async function arrange(){
  return page.evaluate(()=>{
   const bounds=o=>{let b=null;o.updateMatrixWorld(true);o.traverse(v=>{if(!v.isMesh)return;v.geometry.computeBoundingBox();const n=v.geometry.boundingBox.clone().applyMatrix4(v.matrixWorld);if(b)b.union(n);else b=n;});return b;};
   const placed=[];for(const item of __studio.items){const r=__studio.layout.rooms.find(r=>r.id===item.userData.room);let found=false;
    for(let x=r.cx-r.w/2+.2;x<r.cx+r.w/2&&!found;x+=.28)for(let z=r.cz-r.d/2+.2;z<r.cz+r.d/2&&!found;z+=.28){item.position.set(x,r.y,z);__studio.constrain(item);const a=bounds(item);const collision=placed.some(other=>{if(other.userData.room!==item.userData.room)return false;const b=bounds(other);return ['x','y','z'].every(k=>Math.min(a.max[k],b.max[k])-Math.max(a.min[k],b.min[k])>.04);});if(!collision){placed.push(item);found=true;}}
    if(!found)throw Error('無法在指定房間排下測試家具：'+item.userData.kind);
   }return __game.evaluate();
  });
 }
 let evaluation=await arrange();assert(evaluation.pass);assert.equal(evaluation.score,100);await page.evaluate(()=>{__studio.select(null);document.querySelector('.catalog').scrollTop=0;});await page.waitForTimeout(3700);
 await page.screenshot({path:path.join(qa,'02-playable-room.png')});await page.locator('#questSubmit').click();assert.equal(await page.evaluate(()=>__game.state.best[0]),3);assert(await page.locator('#questNext').isVisible());checks.push('第一關可由現有家具完成，計算100分與三星並解鎖第二關');
 await page.locator('#questNext').click();assert.equal(await page.evaluate(()=>__studio.layout.id),'loft120');assert.equal(await page.evaluate(()=>__studio.items.length),0);
 for(const kind of ['japan-sofa','japan-table'])await add(kind);
 await page.selectOption('#roomSelect','study');for(const kind of ['japan-chair','japan-lamp'])await add(kind);
 assert.equal(await page.evaluate(()=>__studio.items.filter(o=>o.userData.room==='study'&&o.position.y===3).length),2);
 await page.selectOption('#timePreset','blue');await page.selectOption('#weatherPreset','rain');await page.selectOption('#artificialPreset','warm');evaluation=await arrange();assert(evaluation.pass);
 await page.locator('#save').click();assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
 await page.reload();await page.waitForFunction(()=>!!window.__game);await page.locator('#questResume').click();assert.equal(await page.evaluate(()=>__studio.items.length),4);assert.equal(await page.evaluate(()=>__studio.state.weatherPreset),'rain');assert.equal(await page.evaluate(()=>__game.state.active),1);assert.equal(await page.evaluate(()=>__game.state.best[0]),3);checks.push('Loft跨樓層任務、雨夜暖光與獨立遊戲存檔，重新載入可完整繼續');
 await page.locator('#questSubmit').click();assert.equal(await page.evaluate(()=>__game.state.best[1]),3);await page.locator('#questNext').click();
 for(const kind of ['med-sofa','med-chair','med-table','med-lamp','plant'])await add(kind);
 await page.selectOption('#timePreset','afternoon');await page.selectOption('#weatherPreset','clear');evaluation=await arrange();assert(evaluation.pass);assert.equal(evaluation.score,100);
 await page.locator('#questSubmit').click();assert.deepEqual(await page.evaluate(()=>__game.state.best),[3,3,3]);assert((await page.locator('#questDialog').textContent()).includes('生活設計師'));await page.screenshot({path:path.join(qa,'03-all-quests-complete.png')});checks.push('三關均可完成，風格與環境條件有效，結業結果與稱號正常');
 await page.locator('#questImprove').click();await page.setViewportSize({width:390,height:844});await page.waitForTimeout(450);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert(await page.locator('#questSubmit').isVisible());assert(await page.locator('#viewport canvas').isVisible());
 assert((await page.locator('.catalog').boundingBox()).width>=380);assert(await page.evaluate(()=>document.documentElement.scrollHeight<1600));
 await page.evaluate(()=>{__studio.select(null);document.querySelector('.catalog').scrollTop=0;scrollTo(0,0);});await page.waitForTimeout(3700);
 // This Edge build changes computed colours after fullPage capture; use actual viewport captures.
 await page.screenshot({path:path.join(qa,'04-mobile-game.png')});await page.evaluate(()=>scrollTo(0,560));await page.screenshot({path:path.join(qa,'06-mobile-shop.png')});
 await page.locator('button[data-quest-pane="inspector"]').click();assert(await page.locator('#questPanel').isVisible());assert(await page.locator('.catalog').isHidden());assert((await page.locator('.inspector').boundingBox()).width>=380);
 await page.screenshot({path:path.join(qa,'05-mobile-tasks.png')});await page.locator('button[data-quest-pane="catalog"]').click();assert(await page.locator('.catalog').isVisible());
 await page.locator('#questBoard').click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(await page.locator('[data-quest-start]:disabled').count(),0);await page.locator('#questClose').click();assert.equal(await page.evaluate(()=>__game.state.phase),'playing');checks.push('390px手機雙面板滿寬切換，內部捲動且頁高受控，場景與提交可操作');
 await page.evaluate(()=>localStorage.setItem('jingju-design-quests-v1','{"version":1,"best":[99],"active":9}'));await page.reload();await page.waitForFunction(()=>!!window.__game);assert(await page.locator('[data-quest-start="1"]').isDisabled());assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');checks.push('損壞存檔安全回到第一關，未覆寫原編輯器存檔');
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);checks.push('全流程無JavaScript例外，離線頁面無外部網路請求');
 const pixels=await page.evaluate(()=>{const gl=__studio.renderer.getContext(),v=new Uint8Array(4);gl.readPixels(Math.floor(gl.drawingBufferWidth/2),Math.floor(gl.drawingBufferHeight/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,v);return {pixel:Array.from(v),error:gl.getError()};});assert.equal(pixels.error,0);assert(pixels.pixel.some(v=>v!==0));checks.push('WebGL實際輸出非空像素，圖形介面無錯誤');
 const report={date:'2026-11-30',browser:'Microsoft Edge headless',checks,errors,externalRequests:requests,webgl:pixels};fs.writeFileSync(path.join(__dirname,'game-results.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
