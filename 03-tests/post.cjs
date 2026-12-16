// 膠片後製 shader 的回歸：五通道、neutral 嚴格恆等、暗角／顆粒／色差實際生效
const {chromium}=require('playwright');
const path=require('path'),{pathToFileURL}=require('url'),fs=require('fs');
const root=path.resolve(__dirname,'..');
const shots=process.env.JINGJU_SHOT_DIR||'D:/42629/jingju-post-qa';
fs.mkdirSync(shots,{recursive:true});
const rows=[];
function ok(name,cond,extra){rows.push({name,ok:!!cond,extra:extra||null});console.log((cond?'PASS ':'FAIL ')+name+(extra?'  '+JSON.stringify(extra):''));}

// 頁內取樣工具：把 WebGL 畫布縮到 96×60 統計亮度，並可回傳原始像素做差分
const SAMPLER=`(()=>{
 window.__px=(x,y,w,h)=>{const cv=__studio.renderer.domElement;const c=document.createElement('canvas');
  c.width=96;c.height=60;const g=c.getContext('2d');g.drawImage(cv,0,0,96,60);return g.getImageData(0,0,96,60).data;};
 window.__mean=(d)=>{let s=0;for(let i=0;i<d.length;i+=4)s+=(d[i]+d[i+1]+d[i+2])/3;return s/(d.length/4);};
 window.__lum=(d,x,y)=>{const i=((y|0)*96+(x|0))*4;return (d[i]+d[i+1]+d[i+2])/3;};
})()`;

(async()=>{
 const b=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 const page=await b.newPage({viewport:{width:1280,height:800}});
 const errs=[],reqs=[];
 page.on('pageerror',e=>errs.push(e.message));
 page.on('request',r=>{const u=r.url();if(!u.startsWith('file:')&&!u.startsWith('data:')&&!u.startsWith('blob:'))reqs.push(u);});
 await page.goto(pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href,{waitUntil:'load'});
 await page.waitForFunction(()=>!!window.__game&&!!window.__game.post,{timeout:60000});
 await page.evaluate(()=>{const d=document.getElementById('questDialog');if(d&&d.open)d.close();});
 await page.addStyleTag({content:'#simpleGuide,#toast{display:none!important;}'});
 await page.waitForTimeout(600);
 await page.evaluate(SAMPLER);

 // 1. 模組掛載且預設不啟用（不能偷偷改變既有渲染）
 const boot=await page.evaluate(()=>({active:__game.post.active,state:__game.post.state(),hasPost:document.body.classList.contains('has-post')}));
 ok('後製模組已掛載且預設關閉',boot.active===false&&boot.hasPost===false,{active:boot.active});

 // 2. neutral 必須是嚴格恆等：後製是調色層，不是換一套渲染
 const base=await page.evaluate(()=>__mean(__px()));
 const neu=await page.evaluate(()=>{const on=__game.post.enable('neutral');return{on,passes:__game.post.state().passes};});
 await page.waitForTimeout(500);
 const neuMean=await page.evaluate(()=>__mean(__px()));
 ok('neutral 啟用成功且五通道齊備',neu.on&&neu.passes.length===5,{passes:neu.passes});
 ok('neutral 與原始渲染亮度一致（±3%）',Math.abs(neuMean-base)/Math.max(1,base)<.03,{base:+base.toFixed(1),neutral:+neuMean.toFixed(1)});
 await page.screenshot({path:path.join(shots,'01-neutral.png')});

 // 3. summer2005：參數落到 uniform
 const s05=await page.evaluate(()=>{__game.post.enable('summer2005');return __game.post.state();});
 await page.waitForTimeout(600);
 ok('summer2005 參數落到 uniform',
  Math.abs(s05.uniforms.grain-.055)<1e-6&&Math.abs(s05.uniforms.vignette-.30)<1e-6&&
  Math.abs(s05.uniforms.halation-.14)<1e-6&&Math.abs(s05.uniforms.saturate-.88)<1e-6&&
  s05.uniforms.aberration>0,
  s05.uniforms);
 ok('材質分區染色色號取自 §3 色板',s05.uniforms.shadowTint==='23383a'&&s05.uniforms.highTint==='f1e3c7',{s:s05.uniforms.shadowTint,h:s05.uniforms.highTint});
 const p05Mean=await page.evaluate(()=>__mean(__px()));
 ok('畫面確實被後製改變',Math.abs(p05Mean-base)/Math.max(1,base)>.01,{base:+base.toFixed(1),post:+p05Mean.toFixed(1)});
 await page.screenshot({path:path.join(shots,'02-summer2005.png')});

 // 4. 暗角：同一個角落像素，在暗角開與關下比較（畫面內容不同不能直接比中心與四角）
 const vigOn=await page.evaluate(()=>{
  __game.post.set('vignette',.30);
  const d=__px();
  return {corner:+__lum(d,5,4).toFixed(1),center:+__lum(d,48,30).toFixed(1)};
 });
 await page.waitForTimeout(420);
 await page.evaluate(()=>__game.post.set('vignette',0));
 await page.waitForTimeout(420);
 const vigOff=await page.evaluate(()=>{
  const d=__px();
  return {corner:+__lum(d,5,4).toFixed(1),center:+__lum(d,48,30).toFixed(1)};
 });
 const vig={on:vigOn,off:vigOff};
 ok('暗角生效：角落被壓暗、中心幾乎不動',
  vigOn.corner<vigOff.corner*.9&&Math.abs(vigOn.center-vigOff.center)<Math.max(6,vigOff.center*.06),vig);

 // 5. 顆粒：關掉與打開各取兩幀做差分（studio 沒有會動的東西，差異只可能來自顆粒）
 await page.evaluate(()=>__game.post.set('grain',0));
 await page.waitForTimeout(400);
 const g0=await page.evaluate(async()=>{
  const a=__px();
  await new Promise(r=>setTimeout(r,140));
  const c=__px();
  let s=0;for(let i=0;i<a.length;i+=4)s+=Math.abs(a[i]-c[i]);
  return +(s/(a.length/4)).toFixed(3);
 });
 await page.evaluate(()=>__game.post.set('grain',.22));
 await page.waitForTimeout(400);
 const g1=await page.evaluate(async()=>{
  const a=__px();
  await new Promise(r=>setTimeout(r,140));
  const c=__px();
  let s=0;for(let i=0;i<a.length;i+=4)s+=Math.abs(a[i]-c[i]);
  return +(s/(a.length/4)).toFixed(3);
 });
 ok('顆粒確實逐幀抖動（grain 0 時無差異）',g1>g0&&g1>.4,{grain0:g0,grain22:g1});

 // 6. set() 可調且 state 同步
 const setr=await page.evaluate(()=>{const v=__game.post.set('vignette',.12);return{v,now:__game.post.state().uniforms.vignette,preset:__game.post.state().preset};});
 ok('set() 可動態調整參數',Math.abs(setr.now-.12)<1e-6&&setr.preset==='custom',setr);

 // 7. 關閉後回到基線
 await page.evaluate(()=>__game.post.disable());
 await page.waitForTimeout(500);
 const off=await page.evaluate(()=>({mean:__mean(__px()),active:__game.post.active,hasPost:document.body.classList.contains('has-post')}));
 ok('關閉後畫面回到基線且狀態清除',!off.active&&!off.hasPost&&Math.abs(off.mean-base)/Math.max(1,base)<.03,
  {base:+base.toFixed(1),off:+off.mean.toFixed(1)});
 await page.screenshot({path:path.join(shots,'03-off.png')});

 ok('無頁面例外',errs.length===0,{errs:errs.slice(0,3)});
 ok('無外部請求',reqs.length===0,{reqs:reqs.slice(0,3)});
 fs.writeFileSync(path.join(shots,'post-results.json'),JSON.stringify({rows,errors:errs,requests:reqs},null,1));
 const bad=rows.filter(r=>!r.ok);
 console.log(`\n${rows.length-bad.length}/${rows.length} 項通過`);
 await b.close();
 process.exit(bad.length?1:0);
})().catch(e=>{console.error(e.message);process.exit(1);});
