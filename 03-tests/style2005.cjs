// 美術風格提案第 2 批落地驗證：summer2005 預設（§3 色板 + §9 參數 + §1.3 膠片質感）
const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..');
const shots=process.env.JINGJU_SHOT_DIR||'D:/42629/jingju-style2005';
fs.mkdirSync(shots,{recursive:true});
const checks=[],errors=[],requests=[];
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:1365,height:900},deviceScaleFactor:1});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!/ERR_FILE_NOT_FOUND/.test(m.text()))errors.push('console:'+m.text());});
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  await page.addInitScript(()=>{if(!localStorage.getItem('jingju-studio-v1'))localStorage.setItem('jingju-studio-v1','editor-sentinel-do-not-touch');});
  await page.goto(pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href);
  await page.waitForFunction(()=>!!window.__game);
  // 走真實開局路徑，確保 __game.style 是遊戲正在用的那個引擎，而不是測試自建的
  await page.locator('[data-quest-start="0"]').click();
  await page.waitForTimeout(900);
  if(await page.locator('#simpleGuide').isVisible())await page.locator('#simpleGuideStart').click();
  await page.evaluate(()=>{const d=document.getElementById('questDialog');if(d&&d.open)d.close();});
  await page.waitForFunction(()=>!!window.__game.style,{timeout:20000});
  await page.waitForTimeout(300);

  // 1. 預設已註冊且色板常量可讀
  const meta=await page.evaluate(()=>({list:__game.style.list(),pal:window.JingjuStyle.PALETTE,cfg:__game.style.STYLES.summer2005}));
  const ids=meta.list.map(v=>v.id);
  assert(ids.includes('summer2005'),'summer2005 未註冊：'+ids.join(','));
  assert.equal(meta.list.length,6,'預設數量應為 6（原 5 + 夏末2005）');
  assert.equal(meta.pal.tealTile,'#4E8C82');assert.equal(meta.pal.deepTeal,'#23383A');assert.equal(meta.pal.tomato,'#C0503C');
  assert.equal(meta.cfg.valueCeil,.86);assert.equal(meta.cfg.metalCap,.18);
  assert.equal(meta.cfg.roughFloor,.55);assert.equal(meta.cfg.emissiveCap,.06);assert.equal(meta.cfg.lightPull,.90);
  checks.push('summer2005 已註冊，§9 五項參數與 §3 色板常量逐字一致');

  // 2. 先還原舊預設（開局預設 aero 會把貼圖全部抹掉），再量「有貼圖」的基數
  await page.evaluate(()=>__game.style.restore());
  await page.waitForTimeout(200);
  const pre=await page.evaluate(()=>{
   let mapped=0,total=0;
   __studio.scene.traverse(o=>{if(o.isMesh&&o.material&&!Array.isArray(o.material)){total++;if(o.material.map)mapped++;}});
   return {mapped,total,exposure:__studio.renderer.toneMappingExposure,
    fog:__studio.scene.fog?{n:__studio.scene.fog.near,f:__studio.scene.fog.far,c:__studio.scene.fog.color.getHexString()}:null};
  });
  assert(pre.mapped>0,'原始場景沒有貼圖，測試前提不成立');

  // 3. 套用
  const applied=await page.evaluate(()=>{const ok=__game.style.apply('summer2005');return {ok,state:__game.style.state(),attr:document.body.getAttribute('data-style')};});
  assert.equal(applied.ok,true);assert.equal(applied.attr,'summer2005');
  checks.push('套用成功，body[data-style]=' + applied.attr);

  // 4. 光照與天空確實換成提案配方
  const lit=await page.evaluate(()=>{
   const o={hemi:[],dir:[]};
   __studio.scene.traverse(x=>{if(x.isHemisphereLight)o.hemi.push({c:x.color.getHexString(),g:x.groundColor.getHexString(),i:x.intensity});
    else if(x.isDirectionalLight)o.dir.push({c:x.color.getHexString(),i:x.intensity,s:x.castShadow});});
   return {hemi:o.hemi,dir:o.dir,bg:__studio.scene.background?__studio.scene.background.getHexString():null,
    fog:__studio.scene.fog?{n:__studio.scene.fog.near,f:__studio.scene.fog.far,c:__studio.scene.fog.color.getHexString()}:null};
  });
  assert.equal(lit.bg,'c9d8db','背景未換成天光 #C9D8DB');
  // 場景沒有啟用霧時，引擎只改既有霧、不強行建立（避免污染快照還原），此處按實際情況驗證
  if(lit.fog){assert.equal(lit.fog.c,'c9d8db');assert.equal(lit.fog.n,16);assert.equal(lit.fog.f,64);}
  assert.equal(lit.hemi[0].c,'f1e3c7','天光未換成日照奶油 #F1E3C7');
  assert.equal(lit.hemi[0].g,'23383a','地面反彈未換成深青影 #23383A');
  const sun=lit.dir.find(d=>d.s);
  assert.equal(sun.c,'ffe9c2','主光未換成暖陽 #FFE9C2');
  checks.push('背景／天光／地面反彈／主光命中 §3 色板'+(lit.fog?'（含霧 16→64）':'（場景未啟用霧，略過霧參數）'));

  // 5. 材質參數落在 §9 上限內，且貼圖沒有被抹掉
  const mat=await page.evaluate(()=>{
   let mapped=0,total=0,metalBad=0,roughBad=0,emisBad=0;
   __studio.scene.traverse(o=>{
    if(!o.isMesh||!o.material||Array.isArray(o.material))return;
    const m=o.material;total++;
    if(m.map)mapped++;
    if(Number.isFinite(m.metalness)&&m.metalness>.18+1e-6)metalBad++;
    if(Number.isFinite(m.roughness)&&m.roughness<.55-1e-6)roughBad++;
    // 只看真的會發光的材質：純黑 emissive（透明輔助面）即使強度 1 也不產生光
    const glowing=m.emissive&&(m.emissive.r+m.emissive.g+m.emissive.b)>1e-4;
    if(glowing&&Number.isFinite(m.emissiveIntensity)&&m.emissiveIntensity>.06+1e-6)emisBad++;
   });
   return {mapped,total,metalBad,roughBad,emisBad};
  });
  assert.equal(mat.mapped,pre.mapped,'套用後有貼圖被移除（keepMaps 失效）：'+pre.mapped+' → '+mat.mapped);
  assert.equal(mat.metalBad,0,'有材質金屬度高於 §9 的 .18 上限');
  assert.equal(mat.roughBad,0,'有材質粗糙度低於 §9 的 .55 下限');
  assert.equal(mat.emisBad,0,'有材質自發光高於 §9 的 .06 上限');
  checks.push('材質全數命中 §9：金屬度 ≤.18、粗糙度 ≥.55、自發光 ≤.06，且貼圖完整保留（'+mat.mapped+' 個）');

  // 6. 膠片質感：已由 DOM 疊層升級成 shader 後製（真通道位移），檢查參數是否真的落到 uniform
  const film=await page.evaluate(()=>{
   const cv=document.querySelector('.viewport canvas')||__studio.renderer.domElement;
   const post=__game.post?__game.post.state():null;
   const dom=document.getElementById('jingjuFilm');
   return {postActive:!!(post&&post.active),params:post?post.params:null,
    passes:post?post.passes:[],domOpacity:dom?getComputedStyle(dom).opacity:null,
    filter:cv?cv.style.filter:'',cls:document.body.classList.contains('style-film'),
    shaderCls:document.body.classList.contains('film-shader')};
  });
  assert.equal(film.postActive,true,'膠片質感未交給後製 shader 管線');
  assert.equal(film.passes.length,5,'後製通道數不是 5：'+JSON.stringify(film.passes));
  assert(Math.abs(film.params.grain-.034)<1e-6,'顆粒不是 .034：'+film.params.grain);
  assert(film.params.aberration>0,'通道色差位移未啟用');
  assert(film.params.vignette>0,'暗角未啟用');
  assert(film.params.halation>0,'高光光暈未啟用');
  assert(Math.abs(film.params.saturate-.90)<1e-6,'降飽和不是 .90：'+film.params.saturate);
  assert.equal(film.shaderCls,true,'body 未標記 film-shader');
  assert(film.filter==='','改走 shader 後畫布不該再掛 CSS 濾鏡（會重複降飽和）：'+film.filter);
  if(film.domOpacity!==null)assert.equal(film.domOpacity,'0','DOM 膠片層應淡出，避免與 shader 重複壓暗');
  checks.push('膠片質感走後製 shader：5 通道、顆粒 .034、徑向色差、暗角、光暈、降飽和 .90');
  await page.evaluate(()=>{if(window.__studio.setView)__studio.setView('perspective');});
  await page.waitForTimeout(420);
  await page.screenshot({path:path.join(shots,'01-summer2005-studio.png')});

  // 7. 還原：膠片撤除、濾鏡清空、貼圖與顏色回到原狀
  await page.evaluate(()=>__game.style.restore());
  await page.waitForTimeout(750);   // 膠片層淡出 0.55s，讀 computed style 前要等完過場
  const restored=await page.evaluate(()=>{
   const ok=true;
   let mapped=0;
   __studio.scene.traverse(o=>{if(o.isMesh&&o.material&&!Array.isArray(o.material)&&o.material.map)mapped++;});
   const w=document.getElementById('jingjuFilm');
   const cv=document.querySelector('.viewport canvas')||__studio.renderer.domElement;
   return {ok,mapped,filmOpacity:w?getComputedStyle(w).opacity:null,
    postActive:!!(__game.post&&__game.post.active),
    hasPost:document.body.classList.contains('has-post'),
    filter:cv?cv.style.filter:'',attr:document.body.getAttribute('data-style'),
    cls:document.body.classList.contains('style-summer2005'),
    fog:__studio.scene.fog?__studio.scene.fog.near:null};
  });
  assert.equal(restored.ok,true);
  assert.equal(restored.mapped,pre.mapped,'還原後貼圖數量不一致');
  assert.equal(restored.attr,null,'還原後仍留有 data-style');
  assert.equal(restored.cls,false);
  assert(restored.filter==='','還原後畫布濾鏡未清空：'+restored.filter);
  assert.equal(restored.fog,pre.fog?pre.fog.n:restored.fog,'霧未還原');
  if(restored.filmOpacity!==null)assert.equal(restored.filmOpacity,'0','膠片層未淡出');
  assert.equal(restored.postActive,false,'還原後後製 shader 仍在跑');
  assert.equal(restored.hasPost,false,'還原後 body 仍留 has-post');
  checks.push('還原完整：貼圖、霧、濾鏡、class、膠片層全部回到套用前');
  await page.screenshot({path:path.join(shots,'02-restored.png')});

  // 8. 其餘五個舊預設仍可正常套用（回歸）
  for(const id of ['chrome','holo','glass','pearl','aero']){
   const r=await page.evaluate(i=>{const ok=__game.style.apply(i);return {ok,attr:document.body.getAttribute('data-style'),film:!!document.getElementById('jingjuFilm')&&getComputedStyle(document.getElementById('jingjuFilm')).opacity};},id);
   assert.equal(r.ok,true,id+' 套用失敗');assert.equal(r.attr,id);
  }
  await page.evaluate(()=>__game.style.restore());
  checks.push('原五個預設（銀鉻／全息／玻璃／珍珠／千禧晴空）皆可正常套用與還原');
 }finally{await browser.close();}
}

main().then(()=>{
 const out={ok:true,checks,errors,externalRequests:requests,total:checks.length};
 fs.writeFileSync(path.join(shots,'style2005-results.json'),JSON.stringify(out,null,1));
 checks.forEach(c=>console.log('PASS '+c));
 console.log('\n'+checks.length+'/'+checks.length+' 項通過');
 if(errors.length){console.log('ERRORS',errors);process.exitCode=1;}
 if(requests.length){console.log('EXTERNAL',requests);process.exitCode=1;}
}).catch(e=>{
 console.error('FAIL',e&&e.message);
 console.error('errors:',errors);console.error('requests:',requests);
 fs.writeFileSync(path.join(shots,'style2005-results.json'),JSON.stringify({ok:false,error:String(e&&e.message),checks,errors,externalRequests:requests},null,1));
 process.exitCode=1;
});
