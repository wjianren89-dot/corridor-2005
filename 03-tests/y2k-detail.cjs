const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const fs=require('fs'),path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
const root=path.resolve(__dirname,'..'),qa=path.join(root,'06-temp/game-qa');fs.mkdirSync(qa,{recursive:true});
const checks=[],errors=[],requests=[];
const png=(dataUrl,file)=>fs.writeFileSync(file,Buffer.from(String(dataUrl).split(',')[1],'base64'));
async function bigShot(page,kind){
 return page.evaluate(async(k)=>{
  const s=window.__studio,Scene=s.scene.constructor,Cam=s.camera.constructor,Color=s.scene.background.constructor;
  let Hemi=null,Dir=null;
  s.scene.traverse(o=>{if(o.isHemisphereLight&&!Hemi)Hemi=o.constructor;if(o.isDirectionalLight&&!Dir)Dir=o.constructor;});
  const ts=new Scene();ts.background=new Color('#eaf7f3');
  if(Hemi)ts.add(new Hemi('#ffffff','#b8d8d0',2.6));
  if(Dir){const d=new Dir('#ffffff',3);d.position.set(3,6,4);ts.add(d);}
  const obj=s.makeFurniture(k);ts.add(obj);
  const cam=new Cam(35,512/384,.01,50);cam.position.set(2.05,1.35,2.25);cam.lookAt(0,.52,0);
  const r=s.renderer,sz={w:0,h:0,set(a,b){this.w=a;this.h=b;}},pr=r.getPixelRatio();r.getSize(sz);
  r.setPixelRatio(1);r.setSize(512,384,false);r.render(ts,cam);
  const url=r.domElement.toDataURL('image/png');r.setPixelRatio(pr);r.setSize(sz.w,sz.h,false);
  obj.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});
  return url;
 },kind);
}
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{if(/^https?:/.test(req.url()))requests.push(req.url());});
  const url=pathToFileURL(path.join(root,'05-delivery/index-設計闖關版.html')).href;
  await page.goto(url);await page.waitForFunction(()=>!!window.__game&&!!window.__game.furniture&&!!window.__game.furniture.stats);

  const stats=await page.evaluate(()=>__game.furniture.stats());
  const kinds=Object.keys(stats);
  assert.equal(kinds.length,11,'应仍是 11 款千禧家具');
  checks.push('11 款千禧家具全部可独立建模并输出几何统计');

  for(const k of kinds){
   const v=stats[k];
   assert(v.meshes>=15,k+' 部件数 '+v.meshes+' 过少');
   assert(v.tris>=4000,k+' 三角面 '+v.tris+' 过少');
   assert(v.custom>=2,k+' 缺少自绘曲面几何');
   assert(v.types.includes('BufferGeometry'),k+' 未使用旋转体/扫掠管/合并几何');
   assert(v.custom+v.rounded+v.blob>=v.meshes*0.4,k+' 曲面与圆角部件占比不足');
   assert.equal(v.plainBox,0,k+' 仍存在裸立方体');
  }
  checks.push('每件家具均含旋转体/扫掠管/合并曲面，且完全不含裸立方体');

  const total=kinds.reduce((a,k)=>{const v=stats[k];return {meshes:a.meshes+v.meshes,tris:a.tris+v.tris,custom:a.custom+v.custom,rounded:a.rounded+v.rounded,blob:a.blob+v.blob,plainBox:a.plainBox+v.plainBox};},{meshes:0,tris:0,custom:0,rounded:0,blob:0,plainBox:0});
  assert(total.meshes>=260&&total.tris>=90000,'整体细节量不足');
  assert(total.custom>=100&&total.rounded>=25&&total.blob>=35,'曲面种类不足');
  assert.equal(total.plainBox,0,'整体不应出现裸立方体');
  checks.push('合计 '+total.meshes+' 个部件 / '+total.tris+' 三角面 / '+total.custom+' 个自绘曲面 / '+total.rounded+' 个圆角盒 / '+total.blob+' 个有机曲面');

  assert(stats['y2k-bubble-chair'].tris>=7000,'透明泡泡椅应含开口车削壳体');
  assert(stats['y2k-beaded-screen'].tris>=25000,'珠帘应含大量合并珠体');
  assert(stats['y2k-disco'].tris>=5000,'迪斯科球应含密集镜面瓦片');
  assert(stats['y2k-rug'].meshes>=40,'全息地毯应含云片、光环与流苏');
  checks.push('泡泡椅开口壳、珠帘合并珠串、迪斯科镜片、云朵地毯等专项细节达标');

  // 家具图鉴：11 张缩略图拼成一张
  const catalogue=await page.evaluate(async(ks)=>{
   const names={};__game.furniture.defs.forEach(d=>names[d.kind]=d.name);
   const C=document.createElement('canvas'),cw=248,ch=196,cols=3,rows=4;
   C.width=cols*cw;C.height=52+rows*ch;
   const ctx=C.getContext('2d'),bg=ctx.createLinearGradient(0,0,0,C.height);
   bg.addColorStop(0,'#eaf8f3');bg.addColorStop(1,'#d8eefb');ctx.fillStyle=bg;ctx.fillRect(0,0,C.width,C.height);
   ctx.fillStyle='#186f72';ctx.font='bold 20px "Microsoft YaHei",sans-serif';ctx.fillText('千禧年家具 · 精細曲面圖鑑',18,32);
   const imgs=await Promise.all(ks.map(k=>new Promise(res=>{const im=new Image();im.onload=()=>res(im);im.src=__game.furniture.thumb(k);})));
   ks.forEach((k,i)=>{
    const cx=(i%cols)*cw,cy=52+Math.floor(i/cols)*ch;
    ctx.fillStyle='#ffffff';ctx.fillRect(cx+8,cy+6,cw-16,ch-10);
    ctx.strokeStyle='#b8e6dc';ctx.strokeRect(cx+8,cy+6,cw-16,ch-10);
    ctx.drawImage(imgs[i],cx+12,cy+10,224,160);
    ctx.fillStyle='#234a52';ctx.font='12px "Microsoft YaHei",sans-serif';ctx.fillText(names[k]||k,cx+14,cy+186);
   });
   return C.toDataURL('image/png');
  },kinds);
  const catalogPath=path.join(qa,'17-y2k-catalogue.png');png(catalogue,catalogPath);
  assert(fs.statSync(catalogPath).size>30000,'图鉴应包含实际渲染内容');
  checks.push('导出 11 款家具细节图鉴 17-y2k-catalogue.png');

  // 高分辨率单件特写
  const shots={'y2k-cloud-sofa':'18-detail-sofa.png','y2k-bubble-chair':'19-detail-bubble.png','y2k-lava-lamp':'20-detail-lava.png','y2k-disco':'21-detail-disco.png','y2k-imac':'22-detail-imac.png','y2k-chrome-cabinet':'23-detail-cabinet.png'};
  for(const [k,f] of Object.entries(shots)){
   const data=await bigShot(page,k),fpath=path.join(qa,f);png(data,fpath);
   assert(fs.statSync(fpath).size>12000,f+' 应为有效渲染图');
  }
  checks.push('导出 6 张 512x384 单件高分辨率特写');

  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  checks.push('精细建模与离线渲染无 JavaScript 例外、无外部请求');
  const report={date:'2026-11-30',browser:'Microsoft Edge headless',feature:'遊戲版千禧家具精細曲面建模',totals:total,perKind:stats,checks,errors,externalRequests:requests};
  fs.writeFileSync(path.join(__dirname,'y2k-detail-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({totals:total,checks,errors,externalRequests:requests},null,2));
 }catch(e){console.error(e);throw e;}finally{await browser.close();}
}
main().catch(()=>process.exit(1));
