const fs=require('fs');
const path=require('path');
const esbuild=require(process.env.JINGJU_ESBUILD || 'esbuild');
async function main(){
 const result=await esbuild.build({stdin:{contents:fs.readFileSync(path.join(__dirname,'app.js'),'utf8'),sourcefile:'app.js'},bundle:true,write:false,format:'iife',target:'es2020',minify:true,legalComments:'inline',plugins:[{name:'local-three',setup(b){b.onResolve({filter:/^\.\/(style-furniture|floorplans)\.js$/},args=>({path:args.path.slice(2),namespace:'source'}));b.onLoad({filter:/.*/,namespace:'source'},args=>({contents:fs.readFileSync(path.join(__dirname,args.path),'utf8'),loader:'js'}));b.onResolve({filter:/^three$/},()=>({path:'three.module.js',namespace:'vendor'}));b.onResolve({filter:/^three\/addons\//},args=>({path:args.path.replace('three/addons/',''),namespace:'vendor'}));b.onLoad({filter:/.*/,namespace:'vendor'},args=>({contents:fs.readFileSync(path.join(__dirname,'vendor',args.path),'utf8'),loader:'js'}));}}]});
 const css=fs.readFileSync(path.join(__dirname,'styles.css'),'utf8')+fs.readFileSync(path.join(__dirname,'layouts.css'),'utf8');
 const script=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
 const html=fs.readFileSync(path.join(__dirname,'index.template.html'),'utf8').replace('/* STYLES */',()=>css).replace('/* APP_SCRIPT */',()=>script);
 const delivery=path.resolve(__dirname,'../05-delivery');fs.mkdirSync(delivery,{recursive:true});fs.writeFileSync(path.join(delivery,'index.html'),html);
 if(process.env.JINGJU_OUTPUT){fs.mkdirSync(process.env.JINGJU_OUTPUT,{recursive:true});fs.writeFileSync(path.join(process.env.JINGJU_OUTPUT,'index.html'),html);fs.copyFileSync(path.join(__dirname,'vendor/THREE-LICENSE.txt'),path.join(process.env.JINGJU_OUTPUT,'THREE-LICENSE.txt'));}
 console.log('Built standalone offline HTML:',html.length,'characters');
}
main().catch(e=>{console.error(e);process.exit(1)});
