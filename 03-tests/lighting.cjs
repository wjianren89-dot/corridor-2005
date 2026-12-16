const {chromium}=require(process.env.JINGJU_PLAYWRIGHT||'playwright');
const path=require('path'),assert=require('assert'),{pathToFileURL}=require('url');
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--no-sandbox','--disable-gpu-sandbox','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:960}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('dialog',d=>d.accept());
 await page.goto(pathToFileURL(path.resolve(__dirname,'../05-delivery/index.html')).href);await page.waitForFunction(()=>!!window.__studio);
 assert.equal(await page.locator('#timePreset option').count(),8);assert.equal(await page.locator('#weatherPreset option').count(),8);assert.equal(await page.locator('#artificialPreset option').count(),7);
 await page.locator('#timePreset').selectOption('golden');await page.locator('#weatherPreset').selectOption('rain');await page.locator('#artificialPreset').selectOption('mixed');await page.locator('#fixtureIntensity').fill('120');
 const rain=await page.evaluate(()=>({state:__studio.state,lights:__studio.scene.children.filter(o=>o.isLight).length,weather:__studio.scene.children.some(o=>o.isGroup&&o.children.length>0),fixtureLights:__studio.items.reduce((n,i)=>{let k=0;i.traverse(o=>{if(o.isLight)k++});return n+k},0),bg:__studio.scene.background.getHexString()}));
 assert.equal(rain.state.timePreset,'golden');assert.equal(rain.state.weatherPreset,'rain');assert.equal(rain.state.artificialPreset,'mixed');assert.equal(rain.state.fixtureIntensity,120);assert(rain.weather&&rain.fixtureLights>=1&&rain.bg!=='eeeae3');
 await page.locator('[data-filter=lighting]').click();for(const name of ['暖光台灯','云朵吊灯','轨道射灯'])await page.getByRole('button',{name:'添加'+name,exact:true}).click();assert(await page.evaluate(()=>__studio.items.some(o=>o.userData.kind==='table-lamp')));assert(await page.evaluate(()=>__studio.items.some(o=>o.userData.kind==='pendant-lamp')));assert(await page.evaluate(()=>__studio.items.some(o=>o.userData.kind==='spot-light')));
 await page.locator('#save').click();const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('jingju-studio-v1')));assert.equal(saved.version,4);assert.equal(saved.layoutRevision,2);assert.equal(saved.weatherPreset,'rain');
 await page.locator('#weatherPreset').selectOption('snow');await page.locator('#restore').click();assert.deepEqual(await page.evaluate(()=>[__studio.state.timePreset,__studio.state.weatherPreset,__studio.state.artificialPreset,__studio.state.fixtureIntensity]),['golden','rain','mixed',120]);assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,checks:['8种时间','8种天气','7种人工照明','雨幕与实际灯具光源','光影方案保存恢复'],errors},null,2));await browser.close();
}
main().catch(e=>{console.error(e);process.exit(1)});
