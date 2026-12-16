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
  // 原有家具縮圖在載入時會對 undefined 發出一次 ERR_FILE_NOT_FOUND（既有行為，與本模組無關）。
  page.on('console',m=>{if(m.type()==='error'&&!/ERR_FILE_NOT_FOUND/.test(m.text()))errors.push('console:'+m.text());});
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  await page.addInitScript(()=>{if(!localStorage.getItem('jingju-studio-v1'))localStorage.setItem('jingju-studio-v1','editor-sentinel-do-not-touch');localStorage.setItem('jingju-simple-mode-v1','full');});
  const url=pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href;
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.shaders);
  assert.equal(await page.evaluate(()=>__game.shaders.state().active),false);
  await page.locator('[data-quest-start="0"]').click();await page.waitForTimeout(700);
  await page.evaluate(()=>{__game.furniture.arrange(true);__studio.setView('perspective');__studio.setRoom('living',true);});
  await page.waitForTimeout(600);
  const base=await page.evaluate(()=>({atm:__game.atmosphere.state(),sh:__game.shaders.state()}));
  assert.equal(base.atm.active,true);assert.equal(base.sh.active,false);
  checks.push('進入任務後風格化堆疊待命，環境後製正常運行');

  const modes=['cel','pixel','hd2d','water'];
  for(const mode of modes){
   await page.evaluate(m=>__game.shaders.setMode(m),mode);
   await page.waitForTimeout(700);
   const st=await page.evaluate(()=>__game.shaders.state());
   assert.equal(st.active,true);assert.equal(st.mode,mode);
   assert.deepEqual(st.passes,mode==='pixel'?['atmosphere','stylize']:['atmosphere','normal-depth','stylize']);
   assert.equal(st.uniforms.mode,['off','cel','pixel','hd2d','water'].indexOf(mode));
   assert.equal(await page.locator('#questShaderToggle').count(),1);
   await page.screenshot({path:path.join(qa,'43-shader-'+mode+'.png')});
  }
  checks.push('Cel／像素／HD-2D／水景四種模式皆可切換，通道與 uniform 同步');

  await page.evaluate(()=>__game.shaders.setMode('hd2d'));
  await page.waitForTimeout(500);
  await page.evaluate(()=>{__game.shaders.setParam('pixelSize',11);__game.shaders.setParam('posterize',5);__game.shaders.setParam('lut',.8);__game.shaders.setParam('bloomThreshold',.45);});
  await page.waitForTimeout(500);
  const tuned=await page.evaluate(()=>({sh:__game.shaders.state(),atm:__game.atmosphere.state()}));
  assert.equal(tuned.sh.params.pixelSize,11);assert.equal(tuned.sh.uniforms.pixelSize,11);
  assert.equal(tuned.sh.params.posterize,5);assert.equal(tuned.sh.uniforms.posterize,5);
  assert.equal(tuned.sh.uniforms.lut,.8);assert.equal(tuned.atm.bloomThreshold,.45);
  await page.screenshot({path:path.join(qa,'44-shader-params.png')});
  checks.push('LUT／像素網格／泛光閾值等 uniform 可即時調整並反映到狀態');

  await page.locator('#questShaderParams').click();await page.waitForTimeout(350);
  assert.equal(await page.evaluate(()=>document.getElementById('questShaderDialog').open),true);
  assert.equal(await page.locator('[data-shader-param]').count(),9);
  const lutOut=await page.locator('[data-shader-out="lut"]').textContent();
  assert.equal(lutOut,'0.80');
  await page.locator('[data-shader-param="pixelSize"]').fill('9');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(()=>__game.shaders.state().params.pixelSize),9);
  await page.locator('#shaderParamsClose').click();await page.waitForTimeout(250);
  assert.equal(await page.evaluate(()=>document.getElementById('questShaderDialog').open),false);
  checks.push('渲染參數面板可開啟、顯示目前 uniform 值、滑桿即時調整並關閉');

  await page.evaluate(()=>__game.shaders.setMode('off'));await page.waitForTimeout(400);
  const off=await page.evaluate(()=>({sh:__game.shaders.state(),atm:__game.atmosphere.state()}));
  assert.equal(off.sh.active,false);assert.equal(off.sh.mode,'off');
  assert.equal(off.atm.bloomThreshold,.72);
  await page.screenshot({path:path.join(qa,'45-shader-off.png')});
  checks.push('關閉渲染風格可完整釋放通道並還原泛光閾值');

  await page.locator('#questStyleToggle').click();await page.waitForTimeout(250);
  const styled=await page.evaluate(()=>({atm:__game.atmosphere.state(),sh:__game.shaders.state()}));
  assert.equal(styled.atm.active,false);assert.equal(styled.sh.active,false);
  assert.equal(await page.locator('#questShaderToggle').textContent(),'渲染：原味');
  await page.locator('#questStyleToggle').click();await page.waitForTimeout(450);
  await page.locator('#questShaderToggle').click();await page.waitForTimeout(550);
  assert.equal(await page.evaluate(()=>__game.shaders.state().mode),'cel');
  await page.locator('#questStyleToggle').click();await page.waitForTimeout(450);
  assert.equal(await page.evaluate(()=>__game.shaders.state().active),false);
  checks.push('千禧風格開關會連動重置渲染堆疊，重新安裝後按鈕狀態一致');

  const pixels=await page.evaluate(()=>{
   const c=document.querySelector('canvas'),gl=c.getContext('webgl2')||c.getContext('webgl');
   const p=new Uint8Array(4);gl.readPixels(Math.floor(c.width/2),Math.floor(c.height/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);
   return Array.from(p);
  });
  assert(pixels[3]>0&&pixels.slice(0,3).some(v=>v>0));
  checks.push('WebGL 後製輸出非空像素，畫面正常顯示');

  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('渲染流程無 JavaScript 例外、無外部請求，原編輯器存檔未被覆寫');
  const report={date:'2026-12-03',browser:'Microsoft Edge headless',feature:'3D Game Shaders For Beginners 多通道 GLSL 移植（Cel/Outlining/Pixel/Posterize/Dilation/Sharpen/Flow/Foam/LUT）',checks,errors,externalRequests:requests,states:{base,tuned,off}};
  fs.writeFileSync(path.join(__dirname,'shader-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
