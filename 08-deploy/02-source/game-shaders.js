(function(){
 'use strict';
 // 風格化渲染堆疊：移植 David Lettier《3D Game Shaders For Beginners》(MIT GLSL) 的
 // Cel Shading / Outlining / Posterization / Pixelization / Dilation / Sharpen /
 // Flow Mapping / Foam / LUT 思路，改寫成 three.js 可離線單檔運行的多通道後製。
 // 完全遊戲側新增，不碰原編輯器；所有通道皆可 restore()。
 function create(opts){
  const s=opts&&opts.studio,atm=opts&&opts.atmosphere;
  if(!s||!s.scene||!s.renderer||!s.camera||!atm)return null;
  const scene=s.scene,renderer=s.renderer,camera=s.camera;
  const SceneCtor=scene.constructor;
  let Mesh=null,MatCtor=null,PlaneCtor=null,ColorCtor=null;
  scene.traverse(o=>{
   if(!Mesh&&o.isMesh)Mesh=o.constructor;
   if(!MatCtor&&o.isMesh&&o.material&&!Array.isArray(o.material))MatCtor=o.material.constructor;
   if(!ColorCtor&&o.material&&o.material.color)ColorCtor=o.material.color.constructor;
   if(!PlaneCtor&&o.geometry&&o.geometry.type==='PlaneGeometry')PlaneCtor=o.geometry.constructor;
  });
  if(!Mesh||!MatCtor||!PlaneCtor)return null;
  if(!ColorCtor&&scene.background&&scene.background.isColor)ColorCtor=scene.background.constructor;
  if(!ColorCtor)return null;
  const RT=window.__jingjuRT||null;if(!RT)return null;
  const BackSide=1,LinearFilter=1006,RGBAFormat=1023;
  const MODES=['off','cel','pixel','hd2d','water'];
  const LABELS={off:'原味',cel:'卡通',pixel:'像素',hd2d:'HD-2D',water:'水景'};
  const NOTES={
   off:'已回到原始渲染',
   cel:'已套用三階 Cel 漫反射、菲涅爾邊光與深度／法線描邊',
   pixel:'已套用像素網格採樣、灰階色階分離、形態學膨脹與鏡頭色差',
   hd2d:'已套用 HD-2D 堆疊：Cel＋描邊＋色階＋銳化＋LUT＋泛光',
   water:'已套用 UV 流向圖水面、深度交界泡沫與輕微折射'
  };
  const PRESETS={
   off:{lut:0,pixelSize:5,posterize:6,outline:0,sharpen:0,flow:1,foam:.12,aberration:0,bloomThreshold:.72},
   cel:{lut:.12,pixelSize:5,posterize:6,outline:.9,sharpen:0,flow:1,foam:.12,aberration:0,bloomThreshold:.72},
   pixel:{lut:.3,pixelSize:7,posterize:8,outline:.35,sharpen:.2,flow:1,foam:.12,aberration:.012,bloomThreshold:.72},
   hd2d:{lut:.55,pixelSize:5,posterize:10,outline:1,sharpen:.35,flow:1,foam:.12,aberration:.004,bloomThreshold:.68},
   water:{lut:.2,pixelSize:5,posterize:6,outline:.35,sharpen:0,flow:1.6,foam:.18,aberration:.006,bloomThreshold:.72}
  };
  let shaderSeq=0;
  function shaderMaterial(uniforms,vertex,fragment,opts){
   const m=new MatCtor({color:0xffffff});
   const key='jingju-shaders-'+(++shaderSeq);
   m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=vertex;shader.fragmentShader=fragment;
   };
   m.customProgramCacheKey=()=>key;
   m.atmUniforms=uniforms;
   for(const k in(opts||{}))m[k]=opts[k];
   m.needsUpdate=true;return m;
  }

  // 全屏 quad：與環境模組一致，忽略相機矩陣直接輸出裁剪空間座標。
  const quadVertex='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';

  // 法線／線性深度預通道：把 view-space normal 編碼到 RGB、深度編碼到 A。
  // 對應 Lettier 的 positionTexture／normalTexture，作為描邊、泡沫與 cel 邊光的輸入。
  const normalVertex=`
   varying vec3 vN;varying float vD;
   void main(){
    vec4 mv=modelViewMatrix*vec4(position,1.0);
    vN=normalize(normalMatrix*normal);
    vD=-mv.z;
    gl_Position=projectionMatrix*mv;
   }`;
  const normalFragment=`
   uniform float uFar;varying vec3 vN;varying float vD;
   void main(){
    gl_FragColor=vec4(normalize(vN)*0.5+0.5,clamp(vD/uFar,0.0,1.0));
   }`;

  // 風格化合成通道：依序組合像素化、色階、膨脹、cel、描邊、銳化、流向水面與 LUT。
  const stylizeFragment=`
   uniform sampler2D tDiffuse;uniform sampler2D tNormal;
   uniform vec2 uRes;uniform float uMode;uniform float uCelBands;uniform float uOutline;
   uniform float uPixelSize;uniform float uPosterize;uniform float uLut;uniform float uSharpen;
   uniform float uFlow;uniform float uFoam;uniform float uAberration;uniform float uTime;
   varying vec2 vUv;
   float lum(vec3 c){return dot(c,vec3(0.299,0.587,0.114));}
   float hash21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   // Lettier Posterization：先取 max(r,g,b) 當灰階，量化後用比例還原 RGB。
   vec3 posterize(vec3 c,float levels){
    float g=max(c.r,max(c.g,c.b));
    if(g<0.0001)return c;
    float lower=floor(g*levels)/levels,upper=ceil(g*levels)/levels;
    float ld=abs(g-lower),ud=abs(upper-g);
    float level=ld<=ud?lower:upper;
    return clamp(c*(level/g),0.0,1.0);
   }
   // Lettier LUT 的程序中版本：以 3D LUT 的色調曲線取代離線查找貼圖。
   vec3 applyLut(vec3 c,float amt){
    float g=lum(c);
    vec3 graded=mix(vec3(g),c,1.14);
    graded*=vec3(1.05,1.0,0.93);
    graded+=vec3(0.018,0.010,-0.012)*smoothstep(0.32,0.92,g);
    graded=clamp(graded,0.0,1.0);
    return mix(c,graded,amt);
   }
   // Lettier Flow Mapping：RG 通道視為 -1..1 的流向向量，这里以程序場取代貼圖。
   vec2 flowField(vec2 uv,float t){
    float a=sin(uv.y*10.0+t*0.7)*0.5+cos(uv.x*8.0-t*0.5)*0.5;
    float b=cos(uv.y*7.0-t*0.6)*0.5+sin(uv.x*12.0+t*0.4)*0.5;
    return vec2(a,b)*0.5;
   }
   void main(){
    vec2 uv=vUv;
    vec3 col=texture2D(tDiffuse,uv).rgb;
    vec2 texel=1.0/uRes;
    if(uMode>0.5){
     if(uMode>1.5&&uMode<2.5){
      // ---- Pixelization（Lettier：映射到像素窗口中心） ----
      float ps=max(1.0,uPixelSize);
      vec2 center=floor(gl_FragCoord.xy/ps)*ps+ps*0.5;
      uv=clamp(center/uRes,vec2(0.0),vec2(1.0));
      col=texture2D(tDiffuse,uv).rgb;
      // ---- Posterization ----
      col=posterize(col,uPosterize);
      // ---- Chromatic Aberration（徑向錯位） ----
      vec2 d=(uv-0.5)*uAberration;
      col.r=texture2D(tDiffuse,clamp(uv+d,vec2(0.0),vec2(1.0))).r;
      col.b=texture2D(tDiffuse,clamp(uv-d,vec2(0.0),vec2(1.0))).b;
      // ---- Dilation（3x3 亮度極大值） ----
      vec3 mx=col;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
       vec3 sv=texture2D(tDiffuse,clamp(uv+vec2(float(i),float(j))*texel,vec2(0.0),vec2(1.0))).rgb;
       if(lum(sv)>lum(mx))mx=sv;
      }
      col=mix(col,mx,0.34);
     }else{
      vec4 ns=texture2D(tNormal,uv);
      vec3 N=normalize(ns.xyz*2.0-1.0);
      float d0=ns.a;
      // ---- Outlining：深度與法線雙重不連續偵測（Lettier） ----
      float edgeD=0.0,edgeN=0.0,foamDepth=0.0;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
       if(i==0&&j==0)continue;
       vec4 nb=texture2D(tNormal,clamp(uv+vec2(float(i),float(j))*texel,vec2(0.0),vec2(1.0)));
       edgeD=max(edgeD,abs(d0-nb.a));
       edgeN=max(edgeN,1.0-max(dot(N,normalize(nb.xyz*2.0-1.0)),0.0));
       foamDepth=max(foamDepth,nb.a-d0);
      }
      // 深度不連續是主要描邊來源；法線差異需足夠大才計入，避免透明玻璃多層網格產生交叉陰影。
      float edge=smoothstep(0.010,0.045,edgeD)*0.78+smoothstep(0.62,0.97,edgeN)*0.22;
      edge=clamp(edge,0.0,1.0);
      if(uMode<1.5||uMode>2.5&&uMode<3.5){
       // ---- Cel Shading：三階階梯漫反射 + 菲涅爾邊光 ----
       float g=lum(col);
       float lit=step(0.24,g)*0.33+step(0.54,g)*0.34+step(0.82,g)*0.33;
       float bands=max(1.0,uCelBands);
       lit=floor(lit*bands)/max(1.0,bands-1.0);
       float rim=pow(1.0-abs(N.z),3.0);
       col*=0.46+0.54*clamp(lit,0.0,1.0);
       col+=vec3(0.72,0.86,1.0)*rim*0.13;
      }
      if(uMode>2.5&&uMode<3.5){
       // ---- HD-2D：更細色階 + Lettier Sharpen ----
       col=posterize(col,max(2.0,uPosterize));
       vec3 nb=texture2D(tDiffuse,uv+vec2(texel.x,0.0)).rgb
              +texture2D(tDiffuse,uv-vec2(texel.x,0.0)).rgb
              +texture2D(tDiffuse,uv+vec2(0.0,texel.y)).rgb
              +texture2D(tDiffuse,uv-vec2(0.0,texel.y)).rgb;
       col=clamp(col*(1.0+4.0*uSharpen)-nb*uSharpen,0.0,1.0);
      }
      if(uMode>3.5){
       // ---- Foam + Flow Mapping：地面以流向圖扰动取樣，深度交界生成泡沫 ----
       float floorMask=smoothstep(0.42,0.86,N.y);
       vec2 flow=flowField(uv,uTime*uFlow);
       vec2 fuv=clamp(uv+flow*0.007,vec2(0.0),vec2(1.0));
       vec3 refr=texture2D(tDiffuse,fuv).rgb;
       float amount=clamp(foamDepth/max(0.02,uFoam),0.0,1.0);
       amount=1.0-amount;
       amount=amount*amount/(2.0*(amount*amount-amount)+1.0);
       float pat=hash21(floor(fuv*uRes*0.25));
       amount*=0.55+0.45*pat;
       vec3 water=mix(refr,vec3(0.82,0.90,0.94),amount*0.72);
       col=mix(col,water,floorMask*0.78);
      }
      col=mix(col,col*vec3(0.05,0.04,0.07),edge*uOutline);
     }
     col=applyLut(col,uLut);
    }
    gl_FragColor=vec4(col,1.0);
    #include <colorspace_fragment>
   }`;

  let active=false,mode='off',lastKey='',lastSize='';
  const params=Object.assign({},PRESETS.off);
  let inputRT=null,normalRT=null,stylize=null,normalMat=null,quad=null;
  const clearColor=new ColorCtor(0.5,0.5,1.0);
  const prevColor=new ColorCtor();
  const on=()=>active;

  function makePasses(){
   if(!RT)return false;
   const opts={minFilter:LinearFilter,magFilter:LinearFilter,format:RGBAFormat,depthBuffer:true,stencilBuffer:false};
   inputRT=new RT(2,2,opts);normalRT=new RT(2,2,opts);
   quad=new PlaneCtor(2,2);
   const u={tDiffuse:{value:null},tNormal:{value:null},uRes:{value:new Float32Array([2,2])},
    uMode:{value:0},uCelBands:{value:3},uOutline:{value:0},uPixelSize:{value:5},uPosterize:{value:6},
    uLut:{value:0},uSharpen:{value:0},uFlow:{value:1},uFoam:{value:.12},uAberration:{value:0},uTime:{value:0}};
   stylize=shaderMaterial(u,quadVertex,stylizeFragment,{depthTest:false,depthWrite:false,fog:false,toneMapped:false});
   const mesh=new Mesh(quad,stylize);mesh.frustumCulled=false;
   const sc=new SceneCtor();sc.add(mesh);
   stylize.scene=sc;
   normalMat=shaderMaterial({uFar:{value:camera.far||180}},normalVertex,normalFragment,
    {side:0,depthTest:true,depthWrite:true,fog:false,toneMapped:false});
   return true;
  }

  function resize(){
   if(!inputRT||!normalRT)return;
   const cv=renderer.domElement,w=cv.clientWidth||cv.width||1,h=cv.clientHeight||cv.height||1;
   const dpr=Math.min(renderer.getPixelRatio?renderer.getPixelRatio():1,1);
   const pw=Math.max(2,Math.floor(w*dpr)),ph=Math.max(2,Math.floor(h*dpr)),key=pw+'x'+ph;
   if(key===lastSize)return;lastSize=key;
   inputRT.setSize(pw,ph);normalRT.setSize(pw,ph);
   if(stylize&&stylize.atmUniforms.uRes){stylize.atmUniforms.uRes.value[0]=pw;stylize.atmUniforms.uRes.value[1]=ph;}
   if(normalMat&&normalMat.atmUniforms.uFar)normalMat.atmUniforms.uFar.value=camera.far||180;
  }

  function syncParams(){
   if(!stylize)return;
   const u=stylize.atmUniforms;
   u.uMode.value=Math.max(0,MODES.indexOf(mode));
   u.uCelBands.value=3;
   u.uOutline.value=params.outline;
   u.uPixelSize.value=params.pixelSize;
   u.uPosterize.value=params.posterize;
   u.uLut.value=params.lut;
   u.uSharpen.value=params.sharpen;
   u.uFlow.value=params.flow;
   u.uFoam.value=params.foam;
   u.uAberration.value=params.aberration;
   if(atm.setBloomThreshold)atm.setBloomThreshold(params.bloomThreshold);
   // 風格化模式下關閉底層 CRT 全息條紋／掃描線，避免與 cel 色階量化交織成摩爾格紋。
   if(atm.setPostDetail)atm.setPostDetail(mode!=='off');
   lastKey=JSON.stringify([mode,params]);
  }

  function render(){
   if(!active||!stylize||!atm||!atm.active)return;
   resize();
   const old=renderer.getRenderTarget();
   // pass 1：讓環境後製把最終畫面寫入 inputRT（atmosphere 會自動回到 old）。
   try{
    renderer.setRenderTarget(inputRT);renderer.clear();atm.render();
   }catch(e){renderer.setRenderTarget(old);throw e;}
   // pass 2：法線／深度預通道。
   if(mode!=='pixel'){
    const prevMat=scene.overrideMaterial;
    const prevAlpha=renderer.getClearAlpha?renderer.getClearAlpha():1;
    renderer.getClearColor(prevColor);
    const hidden=[];
    scene.traverse(o=>{
     if(!o.visible)return;
     if(o.userData&&(o.userData.atmosphereSky||o.userData.atmosphereBackdrop)){o.visible=false;hidden.push(o);return;}
     if(o.isMesh&&o.material){
      const mats=Array.isArray(o.material)?o.material:[o.material];
      // 透明玻璃／全息外殼有多層混疊，會在法線緩衝交織成格紋，故只保留不透明幾何 participates。
      if(mats.every(m=>m&&m.transparent)){o.visible=false;hidden.push(o);}
     }
    });
    try{
     scene.overrideMaterial=normalMat;
     renderer.setRenderTarget(normalRT);
     renderer.setClearColor(clearColor,1);renderer.clear();
     renderer.render(scene,camera);
    }finally{
     scene.overrideMaterial=prevMat;
     renderer.setClearColor(prevColor,prevAlpha);
     hidden.forEach(o=>o.visible=true);
    }
   }
   // pass 3：風格化合成到畫面。
   const u=stylize.atmUniforms;
   u.tDiffuse.value=inputRT.texture;u.tNormal.value=normalRT.texture;
   u.uTime.value=(performance.now()*0.001)%1000;
   renderer.setRenderTarget(old);renderer.clear();
   renderer.render(stylize.scene,camera);
  }

  function install(){
   if(active)return true;
   if(!atm.active)return false;
   if(!stylize&&!makePasses())return false;
   active=true;resize();syncParams();return true;
  }
  function restore(){
   if(!active)return false;
   active=false;mode='off';Object.assign(params,PRESETS.off);
   if(inputRT)inputRT.dispose();if(normalRT)normalRT.dispose();
   if(stylize){if(stylize.scene)stylize.scene.clear();stylize.dispose();}
   if(normalMat)normalMat.dispose();
   inputRT=null;normalRT=null;stylize=null;normalMat=null;quad=null;lastSize='';lastKey='';
   if(atm.setBloomThreshold)atm.setBloomThreshold(.72);
   if(atm.setPostDetail)atm.setPostDetail(false);
   return true;
  }
  function update(){
   if(!active)return;
   const key=JSON.stringify([mode,params]);
   if(key!==lastKey)syncParams();
  }
  function setMode(id){
   const next=MODES.indexOf(id)>=0?id:'off';
   if(next==='off'){restore();return mode;}
   if(!active&&!install())return 'off';
   mode=next;Object.assign(params,PRESETS[mode]);syncParams();return mode;
  }
  function cycleMode(){
   const i=MODES.indexOf(mode);
   return setMode(MODES[(i+1)%MODES.length]);
  }
  function setParam(name,value){
   if(!(name in params))return params[name];
   const n=Number(value);
   if(!isFinite(n))return params[name];
   params[name]=Math.max(0,Math.min(name==='pixelSize'?16:name==='posterize'?16:2,n));
   syncParams();return params[name];
  }
  function state(){
   const u=stylize?stylize.atmUniforms:null;
   return{active,mode,label:LABELS[mode],note:NOTES[mode],params:Object.assign({},params),
    passes:active?(mode==='pixel'?['atmosphere','stylize']:['atmosphere','normal-depth','stylize']):[],
    size:lastSize,
    uniforms:u?{mode:u.uMode.value,outline:u.uOutline.value,pixelSize:u.uPixelSize.value,
     posterize:u.uPosterize.value,lut:u.uLut.value,sharpen:u.uSharpen.value,
     flow:u.uFlow.value,foam:u.uFoam.value,aberration:u.uAberration.value}:null,
    bloomThreshold:atm&&atm.state?atm.state().bloomThreshold:null};
  }
  return{install,restore,update,render,setMode,cycleMode,setParam,state,on,get active(){return active;}};
 }
 window.JingjuShaders={create,MODES:['off','cel','pixel','hd2d','water'],LABELS:{off:'原味',cel:'卡通',pixel:'像素',hd2d:'HD-2D',water:'水景'}};
})();
