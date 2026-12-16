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
  await page.addInitScript(()=>{if(!localStorage.getItem('jingju-studio-v1'))localStorage.setItem('jingju-studio-v1','editor-sentinel-do-not-touch');localStorage.setItem('jingju-simple-mode-v1','full');});
  const url=pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href;
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.atmosphere);
  assert.equal(await page.evaluate(()=>__game.atmosphere.state().active),false);
  await page.locator('[data-quest-start="0"]').click();await page.waitForTimeout(700);
  const base=await page.evaluate(()=>__game.atmosphere.state());
  assert.equal(base.active,true);assert.equal(base.sky,true);assert.equal(base.post,true);
  assert(base.size&&base.size.includes('x'));assert(base.uniforms&&base.uniforms.cloud>0);
  assert.equal(base.y2k,true);assert.equal(base.y2kUniforms.enabled,1);assert.equal(base.postY2K.enabled,1);
  assert.equal(base.city,true);assert.equal(base.backdrop,true);assert.equal(base.cityUniforms.enabled,1);assert.equal(base.postCity.enabled,1);
  checks.push('進入任務後自動安裝天空球、1984 背景板與後製，預設開啟 Chrometide 漸層天空／CRT 質感');

  await page.evaluate(()=>{__game.furniture.arrange(true);__studio.setView('perspective');__studio.setRoom('living',true);});
  await page.waitForTimeout(650);
  await page.screenshot({path:path.join(qa,'33-atmosphere-morning.png')});
  const morning=await page.evaluate(()=>__game.atmosphere.state());
  await page.locator('#questY2kToggle').click();await page.waitForTimeout(450);
  const y2kOff=await page.evaluate(()=>__game.atmosphere.state());
  assert.equal(y2kOff.y2k,false);assert.equal(y2kOff.y2kUniforms.enabled,0);assert.equal(y2kOff.postY2K.enabled,0);
  assert.equal(await page.locator('#questY2kToggle').textContent(),'Y2K氛圍：關');
  await page.screenshot({path:path.join(qa,'38-y2k-off.png')});
  await page.locator('#questY2kToggle').click();await page.waitForTimeout(450);
  const y2kOn=await page.evaluate(()=>__game.atmosphere.state());
  assert.equal(y2kOn.y2k,true);assert.equal(y2kOn.y2kUniforms.enabled,1);assert.equal(y2kOn.postY2K.enabled,1);
  await page.screenshot({path:path.join(qa,'39-y2k-on.png')});
  checks.push('Y2K 氛圍開關可完整切換天空漸層 uniform 與 CRT 後製，按鈕文案同步');
  await page.selectOption('#timePreset','golden');await page.selectOption('#weatherPreset','cloudy');await page.waitForTimeout(650);
  const golden=await page.evaluate(()=>__game.atmosphere.state());
  assert.notEqual(golden.uniforms.sun[0],morning.uniforms.sun[0]);
  assert(golden.uniforms.warmth>morning.uniforms.warmth);
  assert(golden.uniforms.cloud>morning.uniforms.cloud);
  assert.notEqual(golden.exposure,morning.exposure);
  await page.screenshot({path:path.join(qa,'34-atmosphere-golden.png')});
  checks.push('黃金時刻＋多雲即時改變太陽方向、雲量、暖度與曝光');

  await page.locator('#questCityToggle').click();await page.waitForTimeout(450);
  const cityOff=await page.evaluate(()=>__game.atmosphere.state());
  assert.equal(cityOff.city,false);assert.equal(cityOff.cityUniforms.enabled,0);assert.equal(cityOff.postCity.enabled,0);
  assert.equal(await page.locator('#questCityToggle').textContent(),'1984：關');
  await page.screenshot({path:path.join(qa,'41-city-1984-off.png')});
  await page.locator('#questCityToggle').click();await page.waitForTimeout(450);
  const cityOn=await page.evaluate(()=>__game.atmosphere.state());
  assert.equal(cityOn.city,true);assert.equal(cityOn.cityUniforms.enabled,1);assert.equal(cityOn.postCity.enabled,1);
  assert.equal(await page.locator('#questCityToggle').textContent(),'1984：開');
  await page.screenshot({path:path.join(qa,'40-city-1984-on.png')});
  checks.push('1984 城市氛圍開關可切換條紋落日背景板、剪影 uniform 與 CRT 色差，按鈕文案同步');

  // 三組抖音參考風格：1984 美國西部、哥譚 Dark Deco、復古未來主義。
  await page.selectOption('#timePreset','morning');await page.selectOption('#weatherPreset','clear');await page.waitForTimeout(250);
  const themes=[];
  for(const t of ['west','gotham','retro']){
   await page.evaluate(x=>__game.atmosphere.setTheme(x),t);await page.waitForTimeout(550);
   const st=await page.evaluate(()=>__game.atmosphere.state()),idx=['west','gotham','retro'].indexOf(t)+1;
   assert.equal(st.theme,t);assert.equal(st.themeTinted,true);
   assert.equal(st.themeUniforms.enabled,1);assert.equal(st.themeUniforms.type,idx);
   assert.equal(st.themeBackdrop.type,idx);assert.equal(st.themeBackdrop.visible,true);
   assert.equal(st.postTheme.enabled,1);assert.equal(st.postTheme.type,idx);
   assert.equal(st.y2kUniforms.enabled,0);assert.equal(st.cityUniforms.enabled,0);
   await page.screenshot({path:path.join(qa,'42-theme-'+t+'.png')});
   themes.push(st);
  }
  assert(themes[0].exposure>themes[1].exposure);
  assert(themes[1].bloom<themes[2].bloom);
  await page.locator('#questThemeToggle').click();await page.waitForTimeout(350);
  assert.equal(await page.evaluate(()=>__game.atmosphere.state().theme),'none');
  assert.equal(await page.locator('#questThemeToggle').textContent(),'場景：原味');
  await page.locator('#questThemeToggle').click();await page.waitForTimeout(350);
  assert.equal(await page.evaluate(()=>__game.atmosphere.state().theme),'west');
  assert.equal(await page.locator('#questThemeToggle').textContent(),'場景：西部1984');
  await page.evaluate(()=>__game.atmosphere.setTheme('none'));await page.waitForTimeout(300);
  const themeBack=await page.evaluate(()=>__game.atmosphere.state());
  assert.equal(themeBack.cityUniforms.enabled,1);assert.equal(themeBack.themeUniforms.enabled,0);
  checks.push('三組場景主題可切換天空、背景剪影、室內染色與後製，並與 Y2K／1984 圖層互斥，按鈕循環同步');

  await page.selectOption('#timePreset','night');await page.selectOption('#weatherPreset','rain');await page.waitForTimeout(650);
  const night=await page.evaluate(()=>__game.atmosphere.state());
  assert(night.uniforms.cloud>=golden.uniforms.cloud);
  assert(night.fog&&night.fog.near<golden.fog.near);
  assert(night.vignette>golden.vignette);
  await page.screenshot({path:path.join(qa,'35-atmosphere-night.png')});
  checks.push('夜間雨天增加雲量與暗角，並縮短霧距，氣氛分層正常');

  await page.selectOption('#timePreset','morning');await page.selectOption('#weatherPreset','clear');await page.waitForTimeout(250);
  await page.locator('#questStyleToggle').click();await page.waitForTimeout(250);
  const off=await page.evaluate(()=>__game.atmosphere.state());
  assert.equal(off.active,false);
  await page.screenshot({path:path.join(qa,'36-atmosphere-style-off.png')});
  await page.locator('#questStyleToggle').click();await page.waitForTimeout(450);
  const on=await page.evaluate(()=>__game.atmosphere.state());
  assert.equal(on.active,true);assert.equal(on.post,true);
  checks.push('千禧風格開關可完整還原與重新安裝環境，不會殘留天空或後製');

  const pixels=await page.evaluate(()=>{
   const c=document.querySelector('canvas'),gl=c.getContext('webgl2')||c.getContext('webgl');
   const p=new Uint8Array(4);gl.readPixels(Math.floor(c.width/2),Math.floor(c.height/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);
   return Array.from(p);
  });
  assert(pixels[3]>0&&pixels.slice(0,3).some(v=>v>0));
  checks.push('WebGL 後製輸出非空像素，畫面正常顯示');

  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('環境流程無 JavaScript 例外、無外部請求，原編輯器存檔未被覆寫');
  const report={date:'2026-12-01',browser:'Microsoft Edge headless',feature:'GitHub 開源環境與背景設計移植 + 千禧年 Y2K + 1984 城市 Logo + 西部1984／哥譚／復古未來三組場景主題',checks,errors,externalRequests:requests,themes,states:{morning,golden,night,y2kOff,y2kOn,cityOff,cityOn}};
  fs.writeFileSync(path.join(__dirname,'environment-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
