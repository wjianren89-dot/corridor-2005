/* 角色卡司 QA：四套 3D 模型的形體檢查（屋外攝影棚取景，避免家具遮擋）
   用法：NODE_OPTIONS="--require D:/42629/jingju-shot-shim.cjs" node 03-tests/character-cast.cjs */
const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..');
const shots=process.env.JINGJU_SHOT_DIR||'D:/42629/jingju-cast-qa';
fs.mkdirSync(shots,{recursive:true});
const STUDIO={x:80,z:80};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&!/ERR_FILE_NOT_FOUND/.test(m.text()))errors.push('console:'+m.text());});
 await page.addInitScript(()=>{if(!localStorage.getItem('jingju-studio-v1'))localStorage.setItem('jingju-studio-v1','editor-sentinel-do-not-touch');});
 await page.goto(pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href);
 await page.waitForFunction(()=>!!window.__game&&!!__game.explore&&!!window.JingjuCharacter);
 await page.locator('[data-quest-start="0"]').click();await page.waitForTimeout(600);
 if(await page.locator('#simpleGuide').isVisible())await page.locator('#simpleGuideStart').click();
 await page.locator('#questCharacterBtn').click();await page.waitForTimeout(450);
 await page.addStyleTag({content:'#questExplore,#toast,#simpleGuide,.game-hud{display:none!important;}'});

 const st=await page.evaluate(()=>__game.explore.state());
 console.log('state:',JSON.stringify({model:st.model,avatarParts:st.avatarParts,residentParts:st.residentParts,cast:st.cast,castParts:st.castParts}));

 // 屋內第三人稱（判斷角色在房間裡是否看得清）
 await page.evaluate(()=>{if(__game.explore.state().person!=='third')__game.explore.togglePerson();});
 await page.waitForTimeout(350);
 await page.screenshot({path:path.join(shots,'cast-00-in-room.png'),clip:{x:456,y:0,width:668,height:1000}});

 // 攝影棚：屋外空地，逐個角色正面／側 3/4
 const kinds=[['designer',3.9,2.10,.90],['neighbor',3.8,2.05,.86],['boy',3.95,2.15,.94],['cat',2.05,.46,.26]];
 for(const[kind,dist,cy,lookY]of kinds){
  for(const[tag,ry]of[['front',0],['three-quarter',.42]]){
   await page.evaluate(({kind,dist,lookY,ry,cy,STUDIO})=>{
    __game.explore.suspend(true);
    const three=window.__studio;
    // 環繞控制每幀會把相機拉回球座標，取景時先停掉
    if(three.controls&&!three.controls.__qaPatched){three.controls.__qaUpdate=three.controls.update;three.controls.update=()=>{};three.controls.__qaPatched=true;}
    if(window.__qaCast){three.scene.remove(window.__qaCast);window.__qaCast=null;}
    const CH=window.JingjuCharacter.create(three);
    const m=CH.build({kind});
    m.position.set(STUDIO.x,0,STUDIO.z);
    m.rotation.y=ry;
    if(m.userData.rig)m.userData.rig.update(1.6,false,0);
    three.scene.add(m);window.__qaCast=m;
    const cam=three.camera;
    cam.position.set(STUDIO.x+Math.sin(ry)*dist,cy,STUDIO.z+Math.cos(ry)*dist);
    cam.lookAt(STUDIO.x,lookY,STUDIO.z);
    if(!window.__qaLightClass){const f=[];three.scene.traverse(o=>{if(o.isLight)f.push(o);});
     const dl=f.find(l=>l.isDirectionalLight)||f[0];window.__qaLightClass=dl?dl.constructor:null;}
    if(window.__qaLight){three.scene.remove(window.__qaLight);window.__qaLight=null;}
    const C=window.__qaLightClass;
    if(C){const l=new C(0xfff3e4,1.5);l.position.set(cam.position.x,cy+1.3,cam.position.z);
     if(l.isDirectionalLight||l.isSpotLight){l.target.position.set(STUDIO.x,1.0,STUDIO.z);three.scene.add(l.target);}
     three.scene.add(l);window.__qaLight=l;}
   },{kind,dist,lookY,ry,cy,STUDIO});
   await page.waitForTimeout(380);
   await page.screenshot({path:path.join(shots,'cast-'+kind+'-'+tag+'.png'),clip:{x:456,y:0,width:668,height:1000}});
  }
 }
 // 並排卡司
 await page.evaluate(({STUDIO})=>{
  const three=window.__studio;
  if(three.controls&&!three.controls.__qaPatched){three.controls.__qaUpdate=three.controls.update;three.controls.update=()=>{};three.controls.__qaPatched=true;}
  if(window.__qaCast){three.scene.remove(window.__qaCast);window.__qaCast=null;}
  const CH=window.JingjuCharacter.create(three);
  window.__qaLine=['designer','neighbor','boy','cat'].map((k,i)=>{
   const m=CH.build({kind:k});
   m.position.set(STUDIO.x+(i-1.5)*.74,0,STUDIO.z);
   m.rotation.y=0;
   if(m.userData.rig)m.userData.rig.update(1.6,false,0);
   three.scene.add(m);return m;
  });
  const cam=three.camera;
  cam.position.set(STUDIO.x,1.12,STUDIO.z+4.6);
  cam.lookAt(STUDIO.x,.96,STUDIO.z);
 },{STUDIO});
 await page.waitForTimeout(380);
 await page.screenshot({path:path.join(shots,'cast-99-lineup.png'),clip:{x:456,y:0,width:668,height:1000}});
 console.log('errors:',JSON.stringify(errors));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
