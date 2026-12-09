/* ==========================================================================
   境居任務所 · 角色模組 (game-character.js)
   以「畫中人物的眼睛」看房間：提供可動的低多邊形人體，供探索模式的第一／第三人稱使用。

   本版把參考影片（夏了個夏天《那個未渲染完的午後》《夏日生活模擬器》）裡的角色，
   做成遊戲內可用的 3D 模型（程序化幾何，離線單檔、零外部資源）：
     designer 主角設計師 · 米白針織衫＋淺藍牛仔＋帆布鞋＋齊瀏海短髮＋手上捲尺
     neighbor 鄰居女孩   · 齊瀏海短髮＋粉色碎花外套＋白T＋牛仔短褲＋掌機
     boy      少年       · 白色寬版T＋淺藍寬鬆牛仔＋深色背包
     cat      棕白貓     · 綠眼、長尾（四足骨架，可走動）

   骨架沿用 ground contract：腳底永遠落在 y=0，身高約 1.75m，眼高 1.58m。

   開源借鑑（MIT，僅移植概念與精簡結構，無執行期依賴）：
   1. SpaceChakra/humanoid-rig — buildHumanoid(spec) 的資料驅動角色、
      階層化關節、以及 HIP_Y 由腿長推導、腳底永遠落在 y=0 的 ground contract。
      https://github.com/SpaceChakra/humanoid-rig  (MIT © 2026 SpaceChakra)
   2. VicenteBarrientos/ossature — 以骨骼階層 (parent/length/axis) 建立人形、
      程序式 FK 姿勢的概念。
      https://github.com/VicenteBarrientos/ossature (MIT © 2026 Vicente Barrientos)
   3. JamesLMilner/threejs-fps-controls — 第一人稱攝影機跟隨角色朝向的概念。
      https://github.com/JamesLMilner/threejs-fps-controls
   4. mrdoob/three.js — 幾何／材質建構子沿用宿主頁面既有的 Three.js 實例。
      https://github.com/mrdoob/three.js (MIT © 2010-2026 three.js authors)

   只讀取 window.__studio 衍生既有 Three.js 建構子，不改原編輯器四核心檔案。
   ========================================================================== */
(function(){
 'use strict';
 function create(studio){
  if(!studio||!studio.scene)return null;
  let Mesh=null,Group=null,Mat=null,Box=null,Cyl=null,Sph=null;
  studio.scene.traverse(o=>{
   if(!o.isMesh||!o.geometry||!o.material||Array.isArray(o.material))return;
   if(!Mesh)Mesh=o.constructor;
   if(!Mat)Mat=o.material.constructor;
   const t=o.geometry.type;
   if(t==='BoxGeometry'&&!Box)Box=o.geometry.constructor;
   if(t==='CylinderGeometry'&&!Cyl)Cyl=o.geometry.constructor;
   if(t==='SphereGeometry'&&!Sph)Sph=o.geometry.constructor;
  });
  if(!Group&&studio.house&&studio.house.root)Group=studio.house.root.constructor;
  if(!Mesh||!Mat||!Box||!Cyl||!Sph||!Group)return null;

  // ---- 幾何小工具 --------------------------------------------------------
  function mat(color,extra){return new Mat(Object.assign({color,roughness:.74,metalness:.10},extra||{}));}
  function box(w,h,d,m){const o=new Mesh(new Box(w,h,d),m);o.castShadow=true;o.receiveShadow=true;return o;}
  function limb(w,h,d,m,taper){const g=new Cyl(d/2,(d*(taper==null?1:taper))/2,h,14,1);g.scale(w/d,1,1);const o=new Mesh(g,m);o.castShadow=true;return o;}
  function ball(w,h,d,m){const g=new Sph(.5,16,12);g.scale(w,h,d);const o=new Mesh(g,m);o.castShadow=true;return o;}
  function cone(r,h,m){const o=new Mesh(new Cyl(.004,r,h,10,1),m);o.castShadow=true;return o;}

  // PS2 / 早期 3D CG 質感：光滑皮膚（低粗糙度＋微弱自發光）、成片頭髮、布料略粗糙。
  const PS2={
   skin:{roughness:.34,metalness:.02,emissiveIntensity:.10},
   hair:{roughness:.28,metalness:.14},
   cloth:{roughness:.86,metalness:.02},
   denim:{roughness:.90,metalness:0},
   knit:{roughness:.95,metalness:0}
  };
  function hairClump(w,h,d,m,x,y,z,rz){const o=ball(w,h,d,m);o.position.set(x,y,z);if(rz)o.rotation.z=rz;return o;}

  // ---- 臉：PS2 CG 的大眼＋平光眼神＋淡腮紅 ---------------------------------
  function addFace(head,spec){
   const skin=spec.skin||'#f2d3b8';
   const eyeWhite=new Mat({color:'#fbf8f2',roughness:.20,metalness:0,emissive:'#ffffff',emissiveIntensity:.22});
   const iris=new Mat({color:spec.eyeColor||'#4b3526',roughness:.16,metalness:.06,emissive:spec.eyeColor||'#4b3526',emissiveIntensity:.24});
   const pupil=new Mat({color:'#120c09',roughness:.12,metalness:0});
   const glint=new Mat({color:'#ffffff',roughness:.08,metalness:0,emissive:'#ffffff',emissiveIntensity:1.0});
   const lash=new Mat({color:'#1b1411',roughness:.42});
   for(const sx of [-1,1]){
    const ew=ball(.078,.072,.040,eyeWhite);ew.position.set(sx*.058,.042,.118);head.add(ew);
    const ir=ball(.040,.046,.026,iris);ir.position.set(sx*.058,.040,.133);head.add(ir);
    const pu=ball(.020,.026,.015,pupil);pu.position.set(sx*.058,.038,.143);head.add(pu);
    const gl=ball(.013,.013,.008,glint);gl.position.set(sx*.058+.012,.054,.148);head.add(gl);
    const ul=box(.066,.013,.022,lash);ul.position.set(sx*.060,.075,.126);ul.rotation.z=sx*.05;head.add(ul);
    const br=box(.062,.011,.014,new Mat({color:spec.brow||'#3a2a20',roughness:.55}));br.position.set(sx*.058,.100,.118);br.rotation.z=sx*.10;head.add(br);
    const bl=ball(.058,.032,.010,new Mat({color:'#d98f7e',roughness:.7,transparent:true,opacity:.30,emissive:'#d98f7e',emissiveIntensity:.10}));
    bl.position.set(sx*.082,-.005,.114);head.add(bl);
    const ear=ball(.026,.050,.026,new Mat({color:skin,roughness:.40}));ear.position.set(sx*.126,.035,-.004);head.add(ear);
   }
   const mouthM=new Mat({color:spec.lip||'#b4705f',roughness:.48});
   const mo=box(.040,.010,.012,mouthM);mo.position.set(0,-.070,.116);head.add(mo);
   const mo2=box(.018,.007,.010,mouthM);mo2.position.set(.014,-.073,.117);mo2.rotation.z=.22;head.add(mo2);
   const nose=ball(.034,.050,.042,new Mat({color:skin,roughness:.36,metalness:.02,emissive:skin,emissiveIntensity:.06}));
   nose.position.set(0,-.012,.124);head.add(nose);
  }

  // ---- 髮型 --------------------------------------------------------------
  function addHair(head,style,mHair,mHairHi){
   const hi=mHairHi||mHair;
   if(style==='bob-fringe'){          // 主角／鄰居：齊瀏海、下擺到下巴的短髮
    head.add(hairClump(.282,.195,.300,mHair,0,.152,-.006));    // 頭頂
    head.add(hairClump(.266,.230,.195,mHair,0,.048,-.106));    // 後腦
    head.add(hairClump(.252,.176,.168,mHair,0,-.055,-.076));   // 枕骨下
    head.add(hairClump(.212,.106,.106,mHair,0,-.132,-.050));   // 頸後髮尾
    for(const sx of [-1,1]){
     head.add(hairClump(.100,.268,.132,mHair,sx*.123,-.020,-.024,sx*.05));   // 兩側髮片
     head.add(hairClump(.064,.160,.102,mHair,sx*.108,-.096,.026,sx*-.10));   // 臉旁髮絲
    }
    for(let i=0;i<6;i++){             // 齊瀏海：一片片排開，略微分高低
     const fx=-.103+i*.041;
     const c=hairClump(.052,.104,.069,hi,fx,.133,.103,-.10+Math.abs(fx)*1.3);
     c.rotation.x=.10;head.add(c);
    }
    head.add(hairClump(.137,.070,.119,mHair,0,.194,.055));    // 髮旋
   }else if(style==='shag-boy'){      // 少年：中長碎髮
    head.add(hairClump(.288,.210,.306,mHair,0,.160,-.010));
    head.add(hairClump(.276,.245,.218,mHair,0,.042,-.104));
    head.add(hairClump(.262,.188,.178,mHair,0,-.058,-.078));
    head.add(hairClump(.220,.115,.115,mHair,0,-.136,-.054));
    for(const sx of [-1,1]){
     head.add(hairClump(.092,.218,.130,mHair,sx*.134,-.008,-.016,sx*.08));
     head.add(hairClump(.064,.142,.092,mHair,sx*.122,-.108,.008,sx*-.06));
    }
    for(let i=0;i<5;i++){
     const c=hairClump(.072,.128,.082,hi,-.108+i*.054,.136,.092,-.16+i*.08);
     c.rotation.x=.14;head.add(c);
    }
    for(const sx of [-1,1])head.add(hairClump(.055,.082,.055,mHair,sx*.150,.120,.043,sx*.5));
   }
  }

  // ---- 上半身：四段錐形疊合（髖 → 腰 → 肋 → 肩），避免「硬錐體＋墊肩」 ----
  function buildTorso(upper,HIP,P){
   const mTop=P.mTop,mTopAlt=P.mTopAlt,mSkin=P.mSkin;
   const sh=P.shoulder||.170;
   const out={};
   const hips=limb(.352,.170,.252,mTop,1);hips.position.y=HIP+.010;upper.add(hips);
   const waist=limb(.318,.160,.226,mTop,1);waist.position.y=HIP+.165;upper.add(waist);
   const rib=limb(.352,.175,.246,mTop,.96);rib.position.y=HIP+.325;upper.add(rib);
   const yoke=limb(.408,.092,.256,mTop,.88);yoke.position.y=HIP+.428;upper.add(yoke);
   const neck=limb(.104,.120,.104,mSkin,.94);neck.position.y=HIP+.545;upper.add(neck);
   out.waist=waist;out.chest=rib;out.hips=hips;

   if(P.outfit==='knit'){
    // 下擺羅紋：整圈略深的針織帶，毛衣自然蓋住褲頭
    const hem=limb(.346,.058,.254,mTopAlt,1);hem.position.y=HIP+.052;upper.add(hem);
    const hemLine=limb(.348,.010,.256,mat('#cbb897',PS2.knit),1);hemLine.position.y=HIP+.024;upper.add(hemLine);
    const collar=limb(.134,.030,.134,mTopAlt,1);collar.position.y=HIP+.600;upper.add(collar);
    const collarLine=limb(.132,.009,.132,mat('#cbb897',PS2.knit),1);collarLine.position.y=HIP+.613;upper.add(collarLine);
    const placket=box(.012,.300,.012,mTopAlt);placket.position.set(0,HIP+.320,.126);upper.add(placket);   // 前中縫
   }else if(P.outfit==='jacket'){
    const tee=limb(.262,.110,.212,new Mat({color:'#f8f5ed',roughness:.9}));tee.position.y=HIP+.520;upper.add(tee);
    const zip=box(.012,.400,.016,new Mat({color:'#c9ced0',roughness:.45,metalness:.5}));zip.position.set(0,HIP+.300,.128);upper.add(zip);
    const pocketL=box(.008,.090,.010,new Mat({color:'#e0a8b7',roughness:.85}));pocketL.position.set(-.078,HIP+.180,.126);upper.add(pocketL);
    const pocketR=pocketL.clone();pocketR.position.x=.078;upper.add(pocketR);
    // 碎花：散落在胸／腹／袖上的小花（一片片小瓣，遠看是碎花布）
    const petal=new Mat({color:'#fffaf5',roughness:.85,emissive:'#fffaf5',emissiveIntensity:.12});
    const petal2=new Mat({color:'#e79fb4',roughness:.85,emissive:'#e79fb4',emissiveIntensity:.08});
    const core=new Mat({color:'#f0c85e',roughness:.8});
    const seeds=[[-.096,.400,.130],[.086,.352,.132],[-.028,.268,.136],[.116,.216,.120],[-.118,.196,.112],[.040,.128,.132],[-.052,.462,.126]];
    seeds.forEach(([x,y,z],i)=>{
     for(let k=0;k<5;k++){
      const a=k/5*Math.PI*2,pt=ball(.024,.024,.008,k%2?petal:petal2);
      pt.position.set(x+Math.sin(a)*.016,HIP+y+Math.cos(a)*.016,z+.004);upper.add(pt);
     }
     const c=ball(.011,.011,.008,core);c.position.set(x,HIP+y,z+.009);upper.add(c);
    });
   }else if(P.outfit==='tee'){
    const hem=limb(.386,.058,.256,mTop,1);hem.position.y=HIP+.026;upper.add(hem);
    // 胸前小印花：一輪紅太陽＋三道光，2000 年代樂團T 的味道
    const print=new Mat({color:'#c9553f',roughness:.82,emissive:'#c9553f',emissiveIntensity:.06});
    const badge=box(.086,.062,.010,print);badge.position.set(-.016,HIP+.296,.128);upper.add(badge);
    const band=box(.070,.010,.008,new Mat({color:'#f4e6c4',roughness:.8}));band.position.set(-.016,HIP+.300,.134);upper.add(band);
    const band2=box(.048,.008,.008,new Mat({color:'#f4e6c4',roughness:.8}));band2.position.set(-.016,HIP+.282,.134);upper.add(band2);
   }
   return out;
  }

  // ---- 手：肩球 → 上臂 → 肘 → 前臂 → 手掌 --------------------------------
  function buildArm(upper,HIP,P,sx){
   const sh=P.shoulder||.170;
   const shoulder=new Group();shoulder.position.set(sx*sh,HIP+.452,0);upper.add(shoulder);
   const sleeveLen=P.sleeve==='long'?.262:(P.sleeve==='short'?.120:.170);
   const up=limb(.128,sleeveLen,.132,P.mTop,.96);up.position.y=-sleeveLen/2;shoulder.add(up);
   const cap=ball(.142,.112,.146,P.mTop);cap.position.y=-.042;shoulder.add(cap);
   if(P.sleeve==='long'){const cuff=limb(.134,.036,.138,P.mTopAlt,1);cuff.position.y=-sleeveLen+.014;shoulder.add(cuff);}
   const restLen=.272-sleeveLen;
   const bareUp=limb(.112,restLen,.118,P.mSkin,.94);bareUp.position.y=-sleeveLen-restLen/2;shoulder.add(bareUp);
   const elbow=new Group();elbow.position.y=-.272;shoulder.add(elbow);
   const elbowBall=ball(.108,.100,.112,P.mSkin);elbow.add(elbowBall);
   const fore=limb(.104,.244,.110,P.mSkin,.90);fore.position.y=-.122;elbow.add(fore);
   const hand=box(.082,.098,.074,P.mSkin);hand.position.y=-.268;elbow.add(hand);
   const thumb=box(.026,.052,.034,P.mSkin);thumb.position.set(sx*-.040,-.246,.016);elbow.add(thumb);
   return {shoulder,elbow,hand};
  }

  // ---- 腿：髖 → 大腿 → 膝 → 小腿 → 踝 → 鞋 ---------------------------------
  const LEG={ankle:.10,shin:.36,thigh:.39};
  function buildLeg(body,HIP,P,sx){
   const hip=new Group();hip.position.set(sx*.108,HIP,0);body.add(hip);
   const short=P.legs==='shorts';
   if(short){
    const pant=limb(.172,.215,.182,P.mPants,.99);pant.position.y=-.100;hip.add(pant);
    const hemB=limb(.176,.032,.186,P.mPantsAlt||P.mPants,1);hemB.position.y=-.196;hip.add(hemB);
    const bare=limb(.146,LEG.thigh-.215,.152,P.mSkin,.95);bare.position.y=-.215-(LEG.thigh-.215)/2;hip.add(bare);
   }else{
    const thigh=limb(.160,LEG.thigh,.170,P.mPants,.90);thigh.position.y=-LEG.thigh/2;hip.add(thigh);
    const seam=box(.009,LEG.thigh-.080,.012,P.mPantsAlt||P.mPants);seam.position.set(sx*.080,-LEG.thigh/2,.014);hip.add(seam);
   }
   const knee=new Group();knee.position.y=-LEG.thigh;hip.add(knee);
   const kneeBall=ball(.128,.110,.136,short?P.mSkin:P.mPants);knee.add(kneeBall);
   const shin=limb(.132,LEG.shin,.140,short?P.mSkin:P.mPants,.86);shin.position.y=-LEG.shin/2;knee.add(shin);
   if(!short){const cuff=limb(.140,.030,.148,P.mPantsAlt||P.mPants,1);cuff.position.y=-LEG.shin+.030;knee.add(cuff);}
   const ankle=new Group();ankle.position.y=-LEG.shin;knee.add(ankle);
   const shaft=limb(.128,.075,.136,P.mShoe,.98);shaft.position.y=-.012;ankle.add(shaft);
   const foot=ball(.130,.104,.208,P.mShoe);foot.position.set(0,-.052,.046);ankle.add(foot);
   const sole=box(.132,.024,.214,P.mSole);sole.position.set(0,-.090,.048);ankle.add(sole);
   const toeCap=ball(.104,.058,.070,P.mSoleLight||P.mSole);toeCap.position.set(0,-.070,.112);ankle.add(toeCap);
   const lace=box(.062,.010,.072,new Mat({color:P.soleLight||'#f4efe2',roughness:.9}));lace.position.set(0,-.020,.072);ankle.add(lace);
   const heelTab=box(.030,.044,.012,new Mat({color:P.soleLight||'#f4efe2',roughness:.9}));heelTab.position.set(0,-.024,-.048);ankle.add(heelTab);
   return {hip,knee,ankle};
  }

  // ---- 配件 --------------------------------------------------------------
  function addProp(kind,parts,P){
   if(kind==='tape'&&parts.handR){
    // 捲尺：掌心的小盒子＋垂下的軟尺（設計師的職業符號）
    const g=new Group();g.position.set(0,-.048,.014);parts.handR.add(g);
    const casing=box(.070,.062,.046,new Mat({color:'#f3e7c8',roughness:.55}));g.add(casing);
    const win=box(.026,.022,.010,new Mat({color:'#2a2520',roughness:.5}));win.position.set(0,.010,.026);g.add(win);
    const clip=box(.022,.024,.016,new Mat({color:'#c9a24a',metalness:.6,roughness:.35}));clip.position.set(0,.038,-.008);g.add(clip);
    for(let i=0;i<6;i++){
     const t=box(.026,.050,.005,new Mat({color:i%2?'#e8c86a':'#f4f2e6',roughness:.6}));
     t.position.set(0,-.032-i*.050,.014);t.rotation.x=.06;g.add(t);
    }
    parts.tape=g;
   }else if(kind==='gba'&&parts.handL){
    // 掌機：紫色機身、綠色螢幕，握在左手、機身朝前
    const g=new Group();g.position.set(.010,-.050,.058);g.rotation.set(-.30,0,-.10);parts.handL.add(g);
    const body=box(.150,.092,.030,new Mat({color:'#7d60aa',roughness:.42,metalness:.20}));g.add(body);
    const screen=box(.076,.058,.008,new Mat({color:'#7fb27a',roughness:.25,emissive:'#9ad08f',emissiveIntensity:.30}));screen.position.set(.012,.008,.019);g.add(screen);
    const dpad=box(.030,.030,.010,new Mat({color:'#3a3350',roughness:.5}));dpad.position.set(-.048,-.012,.019);g.add(dpad);
    for(const[dx,dy]of[[.040,.014],[.054,.000]]){const b=ball(.015,.015,.008,new Mat({color:'#3a3350',roughness:.45}));b.position.set(dx,dy,.020);g.add(b);}
    parts.gba=g;
   }else if(kind==='pack'&&parts.torso){
    // 背包：深色方形書包＋兩條肩帶
    const y0=P.hipY||1.2;
    const pack=box(.264,.300,.130,new Mat({color:'#20242a',roughness:.72}));pack.position.set(0,y0+.255,-.176);parts.torso.add(pack);
    const lid=box(.254,.056,.042,new Mat({color:'#2b3138',roughness:.7}));lid.position.set(0,y0+.392,-.200);parts.torso.add(lid);
    const patch=box(.072,.056,.010,new Mat({color:'#d9c88f',roughness:.6}));patch.position.set(0,y0+.250,-.244);parts.torso.add(patch);
    for(const sx of [-1,1]){const st=box(.040,.300,.030,new Mat({color:'#2b3138',roughness:.7}));st.position.set(sx*.122,y0+.300,.140);st.rotation.x=-.10;parts.torso.add(st);}
    parts.pack=pack;
   }
  }

  // ---- 人形骨架 ----------------------------------------------------------
  const ANKLE=LEG.ankle,SHIN=LEG.shin,THIGH=LEG.thigh,HIP=ANKLE+SHIN+THIGH;   // ≈1.75m 身高、眼高 ≈1.6m

  const CAST={
   designer:{label:'設計師（主角）',skin:'#f3d5b9',hair:'#1d1714',hairHi:'#332722',eyeColor:'#4a3628',brow:'#3a2a20',lip:'#b87363',
    top:'#f2e6cf',topAlt:'#e3d4b8',pants:'#a9bfd2',pantsAlt:'#8ba4bb',shoe:'#f3ecd9',sole:'#d6c9ae',soleLight:'#fbf7ec',
    outfit:'knit',sleeve:'long',legs:'jeans',hairStyle:'bob-fringe',shoulder:.166,props:['tape'],build:'human'},
   neighbor:{label:'鄰居女孩',skin:'#f7ddc3',hair:'#171310',hairHi:'#2b221d',eyeColor:'#3f2c20',brow:'#2a1d16',lip:'#c07d6c',
    top:'#efc4d0',topAlt:'#f8dfe6',pants:'#b9cad9',pantsAlt:'#a2b6c8',shoe:'#f6f2e8',sole:'#d9d2c2',soleLight:'#fdfaf2',
    outfit:'jacket',sleeve:'long',legs:'shorts',hairStyle:'bob-fringe',shoulder:.160,props:['gba'],build:'human',scale:.98},
   boy:{label:'騎車少年',skin:'#eccdaa',hair:'#1a1512',hairHi:'#2e241d',eyeColor:'#3a2a1e',brow:'#241a14',lip:'#a96a58',
    top:'#f6f3e9',topAlt:'#e8e3d4',pants:'#9db3c6',pantsAlt:'#839db5',shoe:'#eae5d5',sole:'#cfc7b2',soleLight:'#f4f0e2',
    outfit:'tee',sleeve:'short',legs:'jeans',hairStyle:'shag-boy',shoulder:.180,props:['pack'],build:'human',scale:1.02},
   cat:{label:'棕白貓',build:'cat',fur:'#8a5a3b',furLight:'#f0e2cd',furDark:'#573723',eye:'#9ed36c'}
  };

  function buildHuman(id,spec){
   const P=Object.assign({},CAST[id]||CAST.designer,spec||{});
   const skin=P.skin,hair=P.hair;
   const P2={
    mSkin:mat(skin,Object.assign({emissive:skin},PS2.skin)),
    mTop:mat(P.top,Object.assign({emissive:P.top,emissiveIntensity:.07},P.outfit==='knit'?PS2.knit:PS2.cloth)),
    mTopAlt:mat(P.topAlt,Object.assign({emissive:P.topAlt,emissiveIntensity:.05},PS2.knit)),
    mPants:mat(P.pants,PS2.denim),
    mPantsAlt:mat(P.pantsAlt,PS2.denim),
    mShoe:mat(P.shoe,{roughness:.86,metalness:.02}),
    mSole:mat(P.sole,{roughness:.92}),
    mSoleLight:mat(P.soleLight,{roughness:.9}),
    mHair:mat(hair,PS2.hair),
    outfit:P.outfit,sleeve:P.sleeve,legs:P.legs,shoulder:P.shoulder
   };

   const root=new Group();
   const body=new Group();root.add(body);
   const upper=new Group();body.add(upper);

   // 褲頭／裙頭：把下半身接進上半身，避免腰線斷開
   const pelvis=limb(.336,.150,.244,P.legs==='shorts'?P2.mPants:P2.mPants,1);pelvis.position.y=HIP+.020;upper.add(pelvis);
   if(P.legs!=='shorts'){const wb=limb(.344,.038,.250,P2.mPantsAlt,1);wb.position.y=HIP+.088;upper.add(wb);}
   const torsoInfo=buildTorso(upper,HIP,P2);

   const headPivot=new Group();headPivot.position.y=HIP+.600;upper.add(headPivot);
   const head=ball(.255,.285,.265,P2.mSkin);head.position.y=.120;headPivot.add(head);
   addHair(head,P.hairStyle,P2.mHair,mat(P.hairHi||hair,PS2.hair));
   addFace(head,P);

   const armL=buildArm(upper,HIP,P2,-1),armR=buildArm(upper,HIP,P2,1);
   const legL=buildLeg(body,HIP,P2,-1),legR=buildLeg(body,HIP,P2,1);

   const parts={body,torso:upper,pelvis,waist:torsoInfo.waist,chest:torsoInfo.chest,headPivot,head,
    armL:armL.shoulder,armR:armR.shoulder,elbowL:armL.elbow,elbowR:armR.elbow,handL:armL.hand,handR:armR.hand,
    legL:legL.hip,legR:legR.hip,kneeL:legL.knee,kneeR:legL.knee,ankleL:legL.ankle,ankleR:legR.ankle};

   (P.props||[]).forEach(k=>addProp(k,parts,P2));

   const keys=['armL','armR','elbowL','elbowR','legL','legR','kneeL','kneeR'];
   // 待機呼吸 + 行走步態：關節由 state bag 驅動，玩法不直接寫骨骼。
   function update(t,moving,speed01){
    const sp=Math.max(0,Math.min(1,Number(speed01)||0));
    for(const k of keys)parts[k].rotation.set(0,0,0);
    parts.torso.rotation.set(0,0,0);parts.headPivot.rotation.set(0,0,0);
    if(!moving){
     const breath=Math.sin(t*2.0)*.011;
     parts.torso.rotation.x=.025+breath;
     parts.torso.rotation.z=Math.sin(t*.6)*.007;              // 重心左右微移，避免「立正」的僵硬感
     parts.headPivot.rotation.x=-parts.torso.rotation.x*.55;
     parts.headPivot.rotation.y=Math.sin(t*.55)*.075;
     parts.armL.rotation.set(-.09,0,-.130);parts.armR.rotation.set(-.07,0,.130);
     parts.elbowL.rotation.x=-.22;parts.elbowR.rotation.x=-.18;
     parts.kneeL.rotation.x=.02;parts.kneeR.rotation.x=.02;
     return;
    }
    const phase=t*(5.2+sp*3.4),s=Math.sin(phase),c=Math.cos(phase);
    const stride=.28+sp*.18;
    parts.legL.rotation.x=-s*stride;parts.legR.rotation.x=s*stride;
    parts.kneeL.rotation.x=Math.max(0,-c)*(.22+sp*.26);
    parts.kneeR.rotation.x=Math.max(0,c)*(.22+sp*.26);
    parts.armL.rotation.x=s*stride*.85;parts.armR.rotation.x=-s*stride*.85;
    parts.elbowL.rotation.x=-.30-sp*.24;parts.elbowR.rotation.x=-.30-sp*.24;
    parts.torso.rotation.x=.055+sp*.05;parts.torso.rotation.y=s*.05;
    parts.headPivot.rotation.y=-parts.torso.rotation.y*.5;
   }
   update(0,false,0);
   if(P.scale&&P.scale!==1)root.scale.setScalar(P.scale);
   root.userData.rig={parts,update,cast:id,kind:'human',
    source:'SpaceChakra/humanoid-rig (MIT) + VicenteBarrientos/ossature (MIT) + summer-2005 cast restyle'};
   root.name='cast-'+id;
   return root;
  }

  // ---- 貓：四足骨架 ------------------------------------------------------
  function buildCat(spec){
   const P=Object.assign({},CAST.cat,spec||{});
   const mFur=mat(P.fur,{roughness:.78,metalness:.02,emissive:P.fur,emissiveIntensity:.05});
   const mLight=mat(P.furLight,{roughness:.80,metalness:.02,emissive:P.furLight,emissiveIntensity:.06});
   const mDark=mat(P.furDark,{roughness:.76});
   const root=new Group();
   const bodyG=new Group();bodyG.position.y=.255;root.add(bodyG);
   const torso=ball(.248,.258,.680,mFur);torso.rotation.x=Math.PI/2;torso.position.z=-.030;bodyG.add(torso);
   const chestFur=ball(.198,.212,.268,mLight);chestFur.position.set(0,-.052,.176);bodyG.add(chestFur);
   const hipFur=ball(.232,.240,.262,mFur);hipFur.position.set(0,-.010,-.225);bodyG.add(hipFur);
   const headPivot=new Group();headPivot.position.set(0,.098,.298);bodyG.add(headPivot);
   const head=ball(.168,.162,.164,mFur);headPivot.add(head);
   const muzzle=ball(.080,.058,.068,mLight);muzzle.position.set(0,-.030,.068);headPivot.add(muzzle);
   const nose=ball(.026,.020,.020,new Mat({color:'#c98d86',roughness:.5}));nose.position.set(0,-.012,.112);headPivot.add(nose);
   const mouth=box(.030,.007,.008,new Mat({color:'#8a5c56',roughness:.6}));mouth.position.set(0,-.044,.104);headPivot.add(mouth);
   for(const sx of [-1,1]){
    const ear=cone(.046,.090,mFur);ear.position.set(sx*.050,.108,-.004);ear.rotation.z=sx*-.24;headPivot.add(ear);
    const earIn=cone(.028,.060,new Mat({color:'#d9a3a0',roughness:.6}));earIn.position.set(sx*.050,.110,.006);earIn.rotation.z=sx*-.24;headPivot.add(earIn);
    const ew=ball(.044,.038,.022,mLight);ew.position.set(sx*.046,.022,.062);headPivot.add(ew);
    const ir=ball(.022,.028,.014,new Mat({color:P.eye,roughness:.15,emissive:P.eye,emissiveIntensity:.35}));ir.position.set(sx*.046,.021,.072);headPivot.add(ir);
    const pu=ball(.008,.022,.008,mDark);pu.position.set(sx*.046,.020,.080);headPivot.add(pu);
    const gl=ball(.007,.007,.004,new Mat({color:'#ffffff',emissive:'#ffffff',emissiveIntensity:1.0,roughness:.1}));gl.position.set(sx*.046+.009,.030,.083);headPivot.add(gl);
    const stripe=box(.022,.044,.016,mDark);stripe.position.set(sx*.052,.090,.020);headPivot.add(stripe);
    for(let i=0;i<3;i++){const wh=box(.004,.080,.004,mLight);wh.position.set(sx*.072,-.008+i*.002,.048+i*-.010);wh.rotation.z=sx*.30;headPivot.add(wh);}
   }
   const legs={};
   for(const[name,sx,cz,front]of[['fl',-1,.150,1],['fr',1,.150,1],['bl',-1,-.205,0],['br',1,-.205,0]]){
    const hip=new Group();hip.position.set(sx*.078,-.052,cz);bodyG.add(hip);
    const upperLimb=limb(.062,.170,.070,front?mLight:mFur,.94);upperLimb.position.y=-.085;hip.add(upperLimb);
    const knee=new Group();knee.position.y=-.175;hip.add(knee);
    const kneeBall=ball(.066,.060,.070,front?mLight:mFur);knee.add(kneeBall);
    const lowerLimb=limb(.052,.150,.058,front?mLight:mFur,.92);lowerLimb.position.y=-.075;knee.add(lowerLimb);
    const paw=ball(.062,.042,.096,mLight);paw.position.set(0,-.168,.020);knee.add(paw);
    legs[name]={hip,knee};
   }
   const tail=new Group();tail.position.set(0,.050,-.240);bodyG.add(tail);
   const t1=limb(.060,.170,.062,mFur,.9);t1.rotation.x=Math.PI/2;t1.position.z=-.085;tail.add(t1);
   const tail2=new Group();tail2.position.z=-.170;tail.add(tail2);
   const t2=limb(.052,.140,.054,mFur,.88);t2.rotation.x=Math.PI/2;t2.position.z=-.070;tail2.add(t2);
   const tail3=new Group();tail3.position.z=-.140;tail2.add(tail3);
   const t3=limb(.044,.130,.046,mDark,.9);t3.rotation.x=Math.PI/2.4;t3.position.set(0,.030,-.060);tail3.add(t3);
   for(let i=0;i<3;i++){const sp=ball(.110,.048,.092,mDark);sp.position.set(0,.100,.120-i*.140);bodyG.add(sp);}

   const parts={body:bodyG,torso,headPivot,head,tail,
    legFL:legs.fl.hip,legFR:legs.fr.hip,legBL:legs.bl.hip,legBR:legs.br.hip,
    kneeFL:legs.fl.knee,kneeFR:legs.fr.knee,kneeBL:legs.bl.knee,kneeBR:legs.br.knee};
   const legKeys=['legFL','legFR','legBL','legBR'];
   function update(t,moving,speed01){
    const sp=Math.max(0,Math.min(1,Number(speed01)||0));
    for(const k of legKeys)parts[k].rotation.set(0,0,0);
    parts.headPivot.rotation.set(0,0,0);
    parts.tail.rotation.y=Math.sin(t*(moving?6.0:1.5))*(moving?.22:.30);
    parts.tail.rotation.x=Math.sin(t*1.1)*.08;
    if(!moving){
     parts.headPivot.rotation.y=Math.sin(t*.42)*.28;
     parts.headPivot.rotation.x=Math.sin(t*.31)*.06;
     return;
    }
    const phase=t*(6.4+sp*4.0),s=Math.sin(phase),c=Math.cos(phase);
    parts.legFL.rotation.x=s*.42;parts.legBR.rotation.x=s*.42;
    parts.legFR.rotation.x=-s*.42;parts.legBL.rotation.x=-s*.42;
    parts.kneeFL.rotation.x=Math.max(0,-c)*.30;parts.kneeBL.rotation.x=Math.max(0,c)*.30;
    parts.kneeFR.rotation.x=Math.max(0,c)*.30;parts.kneeBR.rotation.x=Math.max(0,-c)*.30;
    parts.body.position.y=.255+Math.abs(s)*.012;
    parts.headPivot.rotation.x=-.10+Math.sin(phase*2)*.04;
   }
   update(0,false,0);
   root.userData.rig={parts,update,cast:'cat',kind:'cat',source:'procedural quadruped rig（本專案原創）'};
   root.name='cast-cat';
   return root;
  }

  function build(spec){
   spec=spec||{};
   let id=spec.kind||'designer';
   if(id==='resident')id=spec.look||'neighbor';   // 舊介面相容
   if(!CAST[id])id='designer';
   if(CAST[id].build==='cat')return buildCat(spec.fur?Object.assign({},spec):spec);
   return buildHuman(id,spec);
  }

  function list(){return Object.keys(CAST).map(k=>({kind:k,label:CAST[k].label,
   human:CAST[k].build==='human',outfit:CAST[k].outfit||null,hair:CAST[k].hairStyle||null,props:CAST[k].props||[]}));}

  return {build,available:true,cast:CAST,list,
   groundContract:{ankle:ANKLE,shin:SHIN,thigh:THIGH,hipY:HIP},
   eyeHeight:1.58};
 }

 // ---- 角色視角按鈕：直接以畫中人物的眼睛進入探索 ----
 function installUI(){
  const primary=document.querySelector('.game-hud .ds-primary');
  if(!primary){if((installUI._try=(installUI._try||0)+1)<40)setTimeout(installUI,60);return;}
  if(document.getElementById('questCharacterBtn'))return;
  const b=document.createElement('button');
  b.type='button';b.id='questCharacterBtn';b.textContent='角色視角';
  b.title='以畫中人物的眼睛探索房間（第一人稱）';
  b.onclick=()=>{
   const X=window.__game&&window.__game.explore;if(!X)return;
   if(!X.enabled){X.enter();}
   else if(X.state().person!=='first')X.setPose({person:'first'});
  };
  primary.appendChild(b);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(installUI,80));
 else setTimeout(installUI,80);

 window.JingjuCharacter={create,installUI};
})();
