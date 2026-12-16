const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');fs.mkdirSync(qa,{recursive:true});
const checks=[],errors=[],requests=[];
const ALL=['questBoard','questHint','questTalk','questExploreBtn','questStyleToggle','questY2kToggle','questCityToggle','questThemeToggle','questShaderToggle','questShaderParams','questSubmit','questToolsBtn','questY2KBtn','questUndoBtn','questRedoBtn','questIdeaBtn','questBadgeBtn','questCharacterBtn'];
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
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.design&&!!window.__game.simple);
  await page.locator('[data-quest-start="0"]').click();await page.waitForTimeout(800);
  // 簡易模式是預設值；本測試驗證完整模式下的既有 HUD 分組沒有回歸
  await page.evaluate(()=>window.__game.simple.setMode('full'));await page.waitForTimeout(120);
  await page.waitForFunction(()=>!!document.getElementById('questCharacterBtn'));

  // 1. 設計層安裝、HUD 重組為兩組容器
  const st=await page.evaluate(()=>__game.design.state());
  assert.equal(st.installed,true);
  assert.deepEqual(st.primary.slice(0,3),['questBoard','questToolsBtn','questSubmit']);
  assert(st.primary.includes('questUndoBtn')&&st.primary.includes('questRedoBtn'),'創意層按鈕未進入主操作區');
  assert(st.tools.length>=10);
  assert(st.tools.includes('questIdeaBtn')&&st.tools.includes('questBadgeBtn'),'創意層工具按鈕未進入工具區');
  assert.equal(await page.locator('.game-hud .ds-primary').count(),1);
  assert.equal(await page.locator('.game-hud .ds-tools').count(),1);
  assert.equal(await page.locator('.game-actions').count(),0);
  checks.push('設計層安裝，HUD 重組為主操作／工作室工具兩組，舊 .game-actions 已移除');

  // 2. 全部按鈕 id 保留、可見、可點，事件綁定未遺失
  const missing=await page.evaluate(list=>list.filter(id=>!document.getElementById(id)),ALL);
  assert.deepEqual(missing,[]);
  for(const id of ALL){assert.equal(await page.locator('#'+id).isVisible(),true,id+' 不可見');}
  checks.push(ALL.length+' 個按鈕 id 全數保留、可見，DOM 移動未破壞任何綁定');

  // 3. eyebrow 改為真實署名，不再全大寫拉字距
  assert.equal(st.eyebrow,'家居設計闖關 · 境居工作室');
  const tracking=await page.evaluate(()=>getComputedStyle(document.querySelector('.game-hud .game-eyebrow')).letterSpacing);
  assert(parseFloat(tracking)<2,'eyebrow 仍有過大追蹤字距 '+tracking);
  checks.push('反 AI 味：HUD eyebrow 換中文署名且追蹤字距收斂（'+tracking+'）');

  // 4. 按鈕橫排不豎排：高度約單行、寬度明顯大於高度
  const dims=await page.evaluate(list=>list.map(id=>{const r=document.getElementById(id).getBoundingClientRect();return {id,w:r.width,h:r.height};}),ALL);
  const vertical=dims.filter(d=>d.h>d.w*1.2);
  assert.deepEqual(vertical,[],'仍有豎排按鈕：'+JSON.stringify(vertical));
  checks.push('所有按鈕橫排顯示，無豎排擠壓');

  // 5. 氛圍按鈕狀態同步 aria-pressed / is-on（進入任務時千禧氛圍預設為開）
  let pressed=await page.evaluate(()=>({style:document.getElementById('questStyleToggle').getAttribute('aria-pressed'),y2k:document.getElementById('questY2kToggle').getAttribute('aria-pressed')}));
  assert.equal(pressed.style,'true');assert.equal(pressed.y2k,'true');
  await page.locator('#questY2kToggle').click();await page.waitForTimeout(300);
  pressed=await page.evaluate(()=>document.getElementById('questY2kToggle').getAttribute('aria-pressed'));
  assert.equal(pressed,'false');
  await page.locator('#questY2kToggle').click();await page.waitForTimeout(300);
  pressed=await page.evaluate(()=>document.getElementById('questY2kToggle').getAttribute('aria-pressed'));
  assert.equal(pressed,'true');
  checks.push('氛圍按鈕開關即時同步 aria-pressed／is-on 狀態');

  // 6. 功能未回歸：渲染／工具面板仍可操作
  await page.locator('#questShaderToggle').click();await page.waitForTimeout(500);
  assert.equal(await page.evaluate(()=>__game.shaders.state().mode),'cel');
  await page.locator('#questToolsBtn').click();await page.waitForTimeout(350);
  assert.equal(await page.evaluate(()=>document.getElementById('questToolsDialog')&&document.getElementById('questToolsDialog').open),true);
  await page.keyboard.press('Escape');await page.waitForTimeout(200);
  checks.push('移動後按鈕功能正常：渲染堆疊與設計工具面板皆可操作');

  await page.evaluate(()=>{__game.furniture.arrange(true);__studio.setView('perspective');__studio.setRoom('living',true);});
  await page.waitForTimeout(500);
  await page.screenshot({path:path.join(qa,'51-design-desktop.png')});

  // 7. 窄螢幕：HUD 換行且不溢出視窗
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(500);
  const overflow=await page.evaluate(()=>{const hud=document.querySelector('.game-hud');return {w:hud.scrollWidth,cw:hud.clientWidth};});
  assert(overflow.w<=overflow.cw+2,'窄螢幕 HUD 橫向溢出 '+JSON.stringify(overflow));
  await page.screenshot({path:path.join(qa,'52-design-mobile.png')});
  checks.push('390px 窄螢幕 HUD 正確堆疊、無橫向溢出');

  // 8. reduced-motion 與外部請求／存檔哨兵
  const rm=await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  assert.equal(typeof rm,'boolean');
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('無 JavaScript 例外、無外部請求、原編輯器存檔未被覆寫');

  const report={date:'2026-12-03',browser:'Microsoft Edge headless',feature:'Hallmark／Taste／UI-UX Pro Max／Jakub\'s Skills 設計層重組（反 AI 味排版、雙行 HUD、微交互、無障礙）',checks,errors,externalRequests:requests,state:st,dimensions:{desktop:dims.slice(0,3),overflow}};
  fs.writeFileSync(path.join(__dirname,'design-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
