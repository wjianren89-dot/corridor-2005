(function(){
 'use strict';
 // 在游戏逻辑读取存档之前先注册千禧家具定义，保证旧进度中的新物件能通过有效性检查。
 const s=window.__studio;if(!s)return;
 const DEFS=[
  {kind:'y2k-cloud-sofa',name:'泡泡雲朵沙發',category:'seat',style:'y2k',meta:'Y2K · 2.2 m',en:'BUBBLE CLOUD SOFA',color:'#ffd2e6',ref:'y2k'},
  {kind:'y2k-bubble-chair',name:'透明泡泡椅',category:'seat',style:'y2k',meta:'Y2K · 0.9 m',en:'ACRYLIC BUBBLE CHAIR',color:'#bfeaff',ref:'y2k'},
  {kind:'y2k-cloud-table',name:'雲朵茶几',category:'table',style:'y2k',meta:'Y2K · 1.0 m',en:'CLOUD COFFEE TABLE',color:'#ffffff',ref:'y2k'},
  {kind:'y2k-chrome-cabinet',name:'鏡面鉻色邊櫃',category:'table',style:'y2k',meta:'Y2K · 1.5 m',en:'CHROME SIDEBOARD',color:'#dbeaf4',ref:'y2k'},
  {kind:'y2k-lava-lamp',name:'熔岩燈',category:'lighting',style:'y2k',meta:'Y2K · 1.1 m',en:'LAVA LAMP',color:'#ff8ec2',ref:'y2k'},
  {kind:'y2k-neon-lamp',name:'霓虹造型燈',category:'lighting',style:'y2k',meta:'Y2K · 1.4 m',en:'NEON SIGN LAMP',color:'#ff77d0',ref:'y2k'},
  {kind:'y2k-imac',name:'復古一體機',category:'decor',style:'y2k',meta:'Y2K · 0.7 m',en:'RETRO COMPUTER',color:'#7fd8e8',ref:'y2k'},
  {kind:'y2k-disco',name:'迪斯科球',category:'decor',style:'y2k',meta:'Y2K · 0.5 m',en:'DISCO BALL',color:'#e6f2ff',ref:'y2k'},
  {kind:'y2k-beaded-screen',name:'珠簾屏風',category:'decor',style:'y2k',meta:'Y2K · 1.4 m',en:'BEADED SCREEN',color:'#ffd6ec',ref:'y2k'},
  {kind:'y2k-rug',name:'全息雲朵地毯',category:'decor',style:'y2k',meta:'Y2K · 2.4 m',en:'HOLO CLOUD RUG',color:'#d8f0ff',ref:'y2k'},
  {kind:'y2k-gameboy',name:'復古掌機擺件',category:'decor',style:'y2k',meta:'Y2K · 0.3 m',en:'RETRO HANDHELD',color:'#b9c9d8',ref:'y2k'}
 ];
 window.JingjuY2KDefs=DEFS;
 if(!s.STYLE_INFO.y2k)s.STYLE_INFO.y2k={name:'千禧復古',en:'Y2K COLLECTION',description:'透明壓克力、鍍鉻鏡面、泡泡曲線與復古數位擺件。',floor:'oak',wall:'#e8f8f2'};
 for(const d of DEFS)if(!s.library.some(v=>v.kind===d.kind))s.library.push(d);
})();
