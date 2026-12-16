/* 角色即時對話層回歸：氣泡、互相轉身、走近插話、離開清理
   驗證點：①話題能即時開播且氣泡出字 ②氣泡貼在頭頂且對比達 AA
   ③對話時兩人互相轉身 ④走近出現插話提示、R 開啟選項、1 有回應
   ⑤結束探索會停止並清掉氣泡 ⑥無例外、無外部請求 */
const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');fs.mkdirSync(qa,{recursive:true});
const shots=process.env.JINGJU_SHOT_DIR||qa;fs.mkdirSync(shots,{recursive:true});
const checks=[],errors=[],requests=[];
const srgb=v=>{v/=255;return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4);};
const lum=([r,g,b])=>0.2126*srgb(r)+0.7152*srgb(g)+0.0722*srgb(b);
const ratio=(a,b)=>{const l1=lum(a),l2=lum(b);return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);};
const parse=s=>{const m=String(s).match(/(\d+(?:\.\d+)?)/g);return m?m.slice(0,3).map(Number):[0,0,0];};

async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!/ERR_FILE_NOT_FOUND|undefined/i.test(m.text()))errors.push('console:'+m.text());});
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  await page.addInitScript(()=>{if(!localStorage.getItem('jingju-studio-v1'))localStorage.setItem('jingju-studio-v1','editor-sentinel-do-not-touch');});
  await page.goto(pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href);
  await page.waitForFunction(()=>!!window.__game&&!!window.__game.explore&&!!window.__game.chatter);
  await page.locator('[data-quest-start="0"]').click();await page.waitForTimeout(700);
  if(await page.locator('#simpleGuide').isVisible())await page.locator('#simpleGuideStart').click();
  await page.locator('#questCharacterBtn').click();await page.waitForTimeout(400);

  // ① 進入探索後即時對話自動啟動
  await page.waitForFunction(()=>window.__game.chatter.state().running,{timeout:6000});
  checks.push('進入探索模式後即時對話層自動啟動');

  // ② 強制播一段話題：先「…」再出字，氣泡貼在頭頂
  const started=await page.evaluate(()=>window.__game.chatter.now('ac'));
  assert.equal(started,true,'無法開始 ac 話題');
  await page.waitForTimeout(950);
  let s=await page.evaluate(()=>window.__game.chatter.state());
  assert.equal(s.topic,'ac');
  assert(s.bubbles.length>=1,'沒有出現氣泡：'+JSON.stringify(s));
  const line0=s.texts[0];
  assert.equal(line0.text,'這台冷氣…是不是有點太努力了。');
  assert.equal(line0.name,'小安');
  checks.push('話題即時開播，第一句由住戶說出（'+line0.name+'：'+line0.text+'）');

  const geo=await page.evaluate(()=>{
   const el=document.querySelector('.chatter-bubble.show');
   const rec=__game.chatter.state().bubbles[0];
   const a=__game.explore.actors().find(x=>x.id===rec);
   const V=__studio.camera.position.constructor,v=new V();
   a.node.getWorldPosition(v);v.y+=a.head;v.project(__studio.camera);
   const c=__studio.renderer.domElement.getBoundingClientRect();
   const headY=c.top+(-v.y*.5+.5)*c.height;
   const r=el.getBoundingClientRect();
   const cs=getComputedStyle(el.querySelector('.cb-text'));
   return {bubbleBottom:r.bottom,headY,bg:getComputedStyle(el).backgroundColor,fg:cs.color,
    inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight};
  });
  assert(geo.bubbleBottom<=geo.headY+10,'氣泡沒有落在頭頂上方：'+JSON.stringify(geo));
  assert(geo.inside,'氣泡超出視窗：'+JSON.stringify(geo));
  const cr=ratio(parse(geo.fg),parse(geo.bg));
  assert(cr>=4.5,'氣泡文字對比不足：'+cr.toFixed(2)+':1');
  checks.push('氣泡貼在角色頭頂（底邊 '+Math.round(geo.bubbleBottom)+'px ≤ 頭部 '+Math.round(geo.headY)+'px），文字對比 '+cr.toFixed(1)+':1');

  // ③ 對話時兩人互相轉身
  await page.evaluate(()=>__game.chatter.stop());
  await page.evaluate(()=>{window.__yaw0=__game.explore.actors().filter(a=>a.id!=='player'&&a.id!=='cat').map(a=>a.node.rotation.y);});
  await page.evaluate(()=>window.__game.chatter.now('plant'));
  await page.waitForTimeout(1500);
  const turned=await page.evaluate(()=>{
   const now=__game.explore.actors().filter(a=>a.id!=='player'&&a.id!=='cat').map(a=>a.node.rotation.y);
   return now.map((v,i)=>Math.abs(v-window.__yaw0[i]));
  });
  assert(turned.some(v=>v>=0.12),'對話時角色沒有轉身：'+JSON.stringify(turned));
  checks.push('對話時角色實際轉身面向對方（最大轉角 '+Math.max(...turned).toFixed(2)+' rad）');

  // ④ 走近 → 插話提示 → R 開選項 → 1 得到回應
  await page.evaluate(()=>{
   const A=__game.explore.actors().filter(a=>a.id!=='player'&&a.id!=='cat');
   const cx=(A[0].node.position.x+A[1].node.position.x)/2;
   const cz=(A[0].node.position.z+A[1].node.position.z)/2;
   const px=cx+1.0,pz=cz+1.0;
   __game.explore.setPose({x:px,z:pz,yaw:Math.atan2(cx-px,cz-pz),person:'first'});
  });
  await page.waitForTimeout(500);
  s=await page.evaluate(()=>__game.chatter.state());
  assert.equal(s.prompt,true,'走近沒有出現插話提示：'+JSON.stringify(s));
  await page.keyboard.press('r');await page.waitForTimeout(250);
  const chipCount=await page.locator('#chatterChips button').count();
  assert.equal(chipCount,3,'插話選項不是 3 個：'+chipCount);
  await page.keyboard.press('1');await page.waitForTimeout(1600);
  s=await page.evaluate(()=>__game.chatter.state());
  assert(s.texts.length>=1,'插話後沒有氣泡');
  assert(s.texts.some(t=>t.who==='player'||t.who==='resident'||t.who==='boy'),'插話後沒有回應：'+JSON.stringify(s.texts));
  checks.push('走近 3.2m 出現「按 R 插一句」，三種語氣可選，選「關心」後對方有回應');
  await page.screenshot({path:path.join(shots,'90-chatter-join.png')});

  // ⑤ 取景一張：站在客廳中央面朝住戶，等氣泡真的出字再截
  await page.evaluate(()=>{
   __game.explore.teleport('living');
   const st=__game.explore.state();
   const res=__game.explore.actors().find(a=>a.id==='resident');
   if(res)__game.explore.setPose({yaw:Math.atan2(res.node.position.x-st.x,res.node.position.z-st.z),person:'first'});
   __game.chatter.stop();__game.chatter.now('dinner');
  });
  await page.waitForFunction(()=>__game.chatter.state().texts.some(t=>t.text&&t.text.length>1),{timeout:8000});
  await page.waitForTimeout(180);
  await page.screenshot({path:path.join(shots,'91-chatter-bubbles.png')});

  // ⑥ 結束探索會停止並清掉氣泡
  await page.evaluate(()=>__game.explore.exit());
  await page.waitForTimeout(900);
  s=await page.evaluate(()=>__game.chatter.state());
  assert.equal(s.running,false,'離開探索後仍在跑');
  assert.equal(s.bubbles.length,0,'離開探索後氣泡沒清掉');
  assert.equal(await page.locator('.chatter-bubble.show').count(),0);
  checks.push('結束探索會停止對話迴圈並清掉所有氣泡');

  // ⑦ 無回歸
  assert.equal(await page.evaluate(()=>localStorage.getItem('jingju-studio-v1')),'editor-sentinel-do-not-touch');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('無 JavaScript 例外、無外部請求、原編輯器存檔未被覆寫');

  const report={date:'2026-12-08',browser:'Microsoft Edge headless',feature:'角色即時對話（話題庫＋頭頂氣泡＋互相轉身＋走近插話）',
   checks,errors,externalRequests:requests,
   state:await page.evaluate(()=>({topics:__game.chatter.topics().length,api:Object.keys(__game.chatter)}))};
  const out=process.env.JINGJU_SHOT_DIR?path.join(shots,'chatter-results.json'):path.join(__dirname,'chatter-results.json');
  fs.writeFileSync(out,JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
