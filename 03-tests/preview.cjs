const {chromium}=require(process.env.JINGJU_PLAYWRIGHT || 'playwright');
const path=require('path');const {pathToFileURL}=require('url');const fs=require('fs');
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--no-sandbox','--disable-gpu-sandbox','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 const dir=path.resolve(__dirname,'../05-delivery');await page.goto(pathToFileURL(path.join(dir,'index.html')).href);
 await page.waitForFunction(()=>!!window.__studio,{timeout:30000});await page.waitForTimeout(1600);
 const out=path.resolve(__dirname,'../06-temp');fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,'desktop.png')});
 console.log(JSON.stringify({errors,items:await page.evaluate(()=>window.__studio.items.length),overflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),canvas:await page.locator('#viewport canvas').boundingBox()}));
 await browser.close();
}
main().catch(e=>{console.error(e);process.exit(1)});
