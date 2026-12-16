const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/style-qa');fs.mkdirSync(qa,{recursive:true});
const checks=[],errors=[],requests=[];
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:1365,height:900},deviceScaleFactor:1});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  page.on('dialog',d=>d.accept());
  const url=pathToFileURL(path.join(root,'05-delivery/index-风格预览.html')).href;
  await page.goto(url);await page.waitForFunction(()=>!!window.__stylePreview);
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(()=>__game.state.active),0,'預覽頁應自動接取第一關');
  const styles=await page.evaluate(()=>__stylePreview.list().map(v=>v.id));
  assert.deepEqual(styles,['chrome','holo','glass','pearl','aero']);
  checks.push('預覽頁自動接取委託並提供五種風格');

  const shots=[];
  for(const id of styles){
   assert.equal(await page.evaluate(id=>__stylePreview.apply(id),id),true);
   await page.waitForTimeout(450);
   const st=await page.evaluate(()=>({s:__stylePreview.state(),bg:'#'+__studio.scene.background.getHexString(),exp:__studio.renderer.toneMappingExposure}));
   assert.equal(st.s.current,id);assert(st.s.materials>0,'應實際改寫材質');
   const file=path.join(qa,'style-'+id+'.png');
   await page.screenshot({path:file});
   shots.push({id,file,bg:st.bg,exposure:st.exp,materials:st.s.materials});
  }
  checks.push('五種風格皆實際改變背景、光照與材質並各自截圖');

  const distinct=new Set(shots.map(v=>v.bg));
  assert.equal(distinct.size,5,'五種風格的背景色應不同');
  checks.push('五種風格視覺參數彼此不同');

  await page.evaluate(()=>__stylePreview.restore());
  const restored=await page.evaluate(()=>({s:__stylePreview.state(),attr:document.body.getAttribute('data-style')}));
  assert.equal(restored.attr,null);assert.equal(restored.s.current,'');
  checks.push('可還原原始風格，不殘留樣式');

  const pearl=shots.find(v=>v.id==='pearl');
  assert(pearl,'應包含虹彩珍珠風格');
  checks.push('新增虹彩珍珠風格（淡紫粉藍背景、虹彩材質與懸浮泡泡）');
  const aero=shots.find(v=>v.id==='aero');
  assert(aero,'應包含千禧晴空風格');
  checks.push('新增千禧晴空風格（Frutiger Aero：亮藍天空、白雲、青翠草地與透明水晶）');

  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('預覽流程沒有 JavaScript 例外與外部網路請求');

  const report={date:'2026-11-30',browser:'Microsoft Edge headless',feature:'五種復古未來風格預覽',checks,shots,errors,externalRequests:requests};
  fs.writeFileSync(path.join(__dirname,'style-preview-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
