(function(){
 'use strict';
 // 電影膠片後製管線：把提案 §1.3「膠片質感」從 DOM 疊層升級成真正的多通道 shader。
 //
 // 為什麼要自己寫 ACES：打包的 three 只有在「渲染到畫布」時才套用色調映射
 // （原始碼判定 `material.toneMapped && (renderTarget===null || isXRRenderTarget)`），
 // 一旦渲染到 RenderTarget 就退回 NoToneMapping、輸出線性 HDR。
 // 因此合成通道必須自己接上「曝光 → ACES → sRGB」這一段，否則畫面會整片泛白。
 //
 // 通道順序（每格）：
 //   ① 場景 → sceneRT（線性 HDR，半浮點優先）
 //   ② 高光提取 → brightRT（1/4 解析度）
 //   ③ 水平模糊 → blurRT ④ 垂直模糊 → brightRT
 //   ⑤ 合成 → 畫布：徑向色差／光暈／ACES／分區染色／降飽和／對比／顆粒／暗角
 //
 // 全部離線、零外部資源；渲染時序由 build-game.cjs 的 renderHook 驅動，
 // 不覆寫 renderer.render，也不影響原編輯器四核心檔案。
 function create(opts){
  const s=opts&&opts.studio,atm=opts&&opts.atmosphere;
  if(!s||!s.scene||!s.renderer||!s.camera)return null;
  const scene=s.scene,renderer=s.renderer,camera=s.camera;
  const RT=window.__jingjuRT||null;if(!RT)return null;
  const SceneCtor=scene.constructor;
  let Mesh=null,MatCtor=null,PlaneCtor=null,ColorCtor=null;
  scene.traverse(o=>{
   if(!Mesh&&o.isMesh)Mesh=o.constructor;
   if(!MatCtor&&o.isMesh&&o.material&&!Array.isArray(o.material))MatCtor=o.material.constructor;
   if(!ColorCtor&&o.material&&o.material.color)ColorCtor=o.material.color.constructor;
   if(!PlaneCtor&&o.geometry&&o.geometry.type==='PlaneGeometry')PlaneCtor=o.geometry.constructor;
  });
  if(!ColorCtor&&scene.background&&scene.background.clone)ColorCtor=scene.background.constructor;
  if(!Mesh||!MatCtor||!PlaneCtor||!ColorCtor)return null;

  const LinearFilter=1006,RGBAFormat=1023,HalfFloatType=1016;
  // 預設參數：neutral 用來做「後製前後畫面必須一致」的回歸基準，
  // summer2005 對應提案 §1.3（顆粒 .06／暗角／降飽和／通道位移）。
  const PRESETS={
   neutral:{aberration:0,grain:0,vignette:0,halation:0,exposure:1,saturate:1,contrast:1,warmth:0,tint:0,
    shadowTint:'#23383A',highTint:'#F1E3C7'},
   summer2005:{aberration:.0016,grain:.055,vignette:.30,halation:.14,exposure:1,saturate:.88,contrast:1.06,warmth:.42,tint:.24,
    shadowTint:'#23383A',highTint:'#F1E3C7'}
  };
  const params=Object.assign({},PRESETS.neutral);
  let presetName='neutral';

  let seq=0;
  function shaderMaterial(uniforms,vertex,fragment,extra){
   const m=new MatCtor({color:0xffffff});
   const key='jingju-post-'+(++seq);
   m.onBeforeCompile=shader=>{Object.assign(shader.uniforms,uniforms);shader.vertexShader=vertex;shader.fragmentShader=fragment;};
   m.customProgramCacheKey=()=>key;
   m.atmUniforms=uniforms;
   for(const k in(extra||{}))m[k]=extra[k];
   m.needsUpdate=true;return m;
  }

  // 全屏四邊形：直接輸出裁剪空間座標，繞過相機矩陣（與環境模組同一手法）。
  const quadVertex='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';
  // 公用：ACES 用 three 內建 ACESFilmicToneMapping 的同一條擬合曲線（含前後矩陣）。
  // 一開始用 Narkowicz 近似，實測 neutral 前後亮度差 8%（136.4 vs 126.6），
  // 那會讓「後製只是調色層」這件事不成立，所以改成逐字對齊 three 的實作。
  const ACES=`
   uniform float uExposure;
   const mat3 ACESIn=mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777);
   const mat3 ACESOut=mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602);
   vec3 rrtOdt(vec3 v){vec3 a=v*(v+0.0245786)-0.000090537;vec3 b=v*(0.983729*v+0.4329510)+0.238081;return a/b;}
   vec3 aces(vec3 c){c*=max(.05,uExposure)/0.6;c=ACESIn*c;c=rrtOdt(c);c=ACESOut*c;return clamp(c,0.0,1.0);}
  `;
  const HASH='float hash21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n';

  // ② 高光提取：軟膝 threshold，避免硬切造成光暈邊界跳變。
  const brightFragment=`
   uniform sampler2D tDiffuse;uniform float threshold;varying vec2 vUv;
   void main(){
    vec3 c=texture2D(tDiffuse,vUv).rgb;
    float l=max(c.r,max(c.g,c.b));
    float knee=max(.0001,1.0-threshold);
    float w=clamp((l-threshold)/knee,0.0,1.0);
    w=w*w*(3.0-2.0*w);
    gl_FragColor=vec4(c*w,1.0);
   }`;
  // ③④ 分離式高斯（9 taps），用於光暈柔化。
  const blurFragment=`
   uniform sampler2D tDiffuse;uniform vec2 dir;varying vec2 vUv;
   void main(){
    vec3 c=texture2D(tDiffuse,vUv).rgb*.227027;
    c+=(texture2D(tDiffuse,vUv+dir*1.3846154).rgb+texture2D(tDiffuse,vUv-dir*1.3846154).rgb)*.3162162;
    c+=(texture2D(tDiffuse,vUv+dir*3.2307692).rgb+texture2D(tDiffuse,vUv-dir*3.2307692).rgb)*.0702702;
    gl_FragColor=vec4(c,1.0);
   }`;
  // ⑤ 合成：這是整個管線的主體。
  const composeFragment=ACES+HASH+`
   uniform sampler2D tScene;uniform sampler2D tBloom;
   uniform vec2 uRes;uniform float uTime;
   uniform float uAberration,uGrain,uVignette,uHalation;
   uniform float uSaturate,uContrast,uWarmth,uTint;
   uniform vec3 uShadowTint,uHighTint;
   varying vec2 vUv;
   void main(){
    vec2 uv=vUv;
    vec2 d=uv-vec2(.5);
    float r2=dot(d,d);
    // 徑向色差：真實鏡頭是「中心幾乎為零、邊緣位移最大」，用 r² 加權而不是全域平移。
    vec2 off=d*uAberration*(.35+1.65*r2);
    vec3 col;
    col.r=texture2D(tScene,clamp(uv+off,vec2(0.0),vec2(1.0))).r;
    col.g=texture2D(tScene,uv).g;
    col.b=texture2D(tScene,clamp(uv-off,vec2(0.0),vec2(1.0))).b;
    // 光暈（halation）：膠片在強光邊緣的暖色溢光，偏紅橙而不是純白。
    vec3 bl=texture2D(tBloom,uv).rgb;
    col+=bl*uHalation*vec3(1.0,.72,.52);
    // 曝光 + ACES：補上 three 在 RenderTarget 路徑省略的那一段。
    col=aces(col);
    // 分區染色：暗部往深青、高光往日照奶油（提案 §3 色板），只做輕微偏移。
    float l1=dot(col,vec3(.299,.587,.114));
    // 極暗處先抬一點點，否則對比一拉、暗部染色一上，室內會直接壓成純黑
    // 抬升量跟著 uTint 走：neutral（tint=0）必須是嚴格恆等，不能偷改亮度
    col+=vec3(.010,.013,.014)*clamp(uTint*6.0,0.0,1.0)*(1.0-smoothstep(.02,.30,l1));
    float l1b=dot(col,vec3(.299,.587,.114));
    vec3 sh=mix(vec3(l1b),uShadowTint,.42);
    col=mix(col,col*.80+sh*.20,uTint*(1.0-smoothstep(.02,.45,l1b)));
    vec3 hi=mix(vec3(l1),uHighTint,.55);
    col=mix(col,col*.84+hi*.16,uTint*smoothstep(.62,.98,l1));
    // 降飽和 → 對比 → 暖偏移
    float l2=dot(col,vec3(.299,.587,.114));
    col=mix(vec3(l2),col,uSaturate);
    col=clamp((col-.5)*uContrast+.5,0.0,1.0);
    col*=mix(vec3(1.0),vec3(1.045,1.005,.955),uWarmth);
    // 顆粒：暗部更明顯（真膠片的顆粒在陰影裡才看得見），並隨時戳抖動。
    float l3=dot(col,vec3(.299,.587,.114));
    float g=hash21(uv*uRes+fract(uTime)*137.0)-.5;
    col+=g*uGrain*(1.35-.75*l3);
    // 暗角：徑向、帶一點冷調，模擬鏡頭邊緣失光。
    float v=smoothstep(.30,.95,length(d)*1.30);
    col*=1.0-uVignette*v;
    gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);
    #include <colorspace_fragment>
   }`;

  let active=false,built=false;
  let sceneRT=null,brightRT=null,blurRT=null;
  let bright=null,blur=null,comp=null;
  let lastSize='';

  function canHalfFloat(){
   try{
    const gl=renderer.getContext&&renderer.getContext();
    if(!gl)return false;
    return !!(gl.getExtension('EXT_color_buffer_half_float')||gl.getExtension('EXT_color_buffer_float')||gl.getExtension('WEBGL_color_buffer_float'));
   }catch(e){return false;}
  }

  function makePasses(){
   if(!RT)return false;
   const half=canHalfFloat();
   const mkOpts=hf=>({minFilter:LinearFilter,magFilter:LinearFilter,format:RGBAFormat,depthBuffer:!!hf,
    stencilBuffer:false,type:hf?HalfFloatType:1009 /* UnsignedByteType */});
   try{
    sceneRT=new RT(2,2,mkOpts(true));
    brightRT=new RT(2,2,mkOpts(false));
    blurRT=new RT(2,2,mkOpts(false));
   }catch(e){
    try{sceneRT=new RT(2,2,mkOpts(false));}catch(e2){return false;}
   }
   const quad=new PlaneCtor(2,2);
   const mk=(frag,uniforms)=>{
    const m=shaderMaterial(uniforms,quadVertex,frag,{depthTest:false,depthWrite:false,fog:false,toneMapped:false});
    const mesh=new Mesh(quad,m);mesh.frustumCulled=false;
    const sc=new SceneCtor();sc.add(mesh);
    return{sc,m};
   };
   bright=mk(brightFragment,{tDiffuse:{value:null},threshold:{value:.62}});
   blur=mk(blurFragment,{tDiffuse:{value:null},dir:{value:new Float32Array([.002,0])}});
   comp=mk(composeFragment,{
    tScene:{value:null},tBloom:{value:null},
    uRes:{value:new Float32Array([2,2])},uTime:{value:0},
    uAberration:{value:params.aberration},uGrain:{value:params.grain},uVignette:{value:params.vignette},
    uHalation:{value:params.halation},uExposure:{value:1},
    uSaturate:{value:params.saturate},uContrast:{value:params.contrast},uWarmth:{value:params.warmth},
    uTint:{value:params.tint},
    uShadowTint:{value:new ColorCtor(params.shadowTint)},
    uHighTint:{value:new ColorCtor(params.highTint)}
   });
   built=true;return true;
  }

  function resize(){
   if(!sceneRT)return;
   const cv=renderer.domElement,w=cv.clientWidth||cv.width||1,h=cv.clientHeight||cv.height||1;
   const dpr=Math.min(renderer.getPixelRatio?renderer.getPixelRatio():1,1);
   const pw=Math.max(2,Math.floor(w*dpr)),ph=Math.max(2,Math.floor(h*dpr)),key=pw+'x'+ph;
   if(key===lastSize)return;lastSize=key;
   sceneRT.setSize(pw,ph);
   const bw=Math.max(2,Math.floor(pw/4)),bh=Math.max(2,Math.floor(ph/4));
   if(brightRT)brightRT.setSize(bw,bh);
   if(blurRT)blurRT.setSize(bw,bh);
   if(comp){
    const u=comp.m.atmUniforms;
    u.uRes.value[0]=pw;u.uRes.value[1]=ph;
   }
   if(blur)blur.m.atmUniforms.dir.value[0]=1/bw;
  }

  function syncParams(){
   if(!comp)return;
   const u=comp.m.atmUniforms;
   u.uAberration.value=params.aberration;
   u.uGrain.value=params.grain;
   u.uVignette.value=params.vignette;
   u.uHalation.value=params.halation;
   u.uSaturate.value=params.saturate;
   u.uContrast.value=params.contrast;
   u.uWarmth.value=params.warmth;
   u.uTint.value=params.tint;
   if(u.uShadowTint&&params.shadowTint)u.uShadowTint.value.set(params.shadowTint);
   if(u.uHighTint&&params.highTint)u.uHighTint.value.set(params.highTint);
  }

  function render(){
   if(!active||!built||!comp)return false;
   resize();
   const u=comp.m.atmUniforms;
   u.uExposure.value=(renderer.toneMappingExposure||1)*params.exposure;
   u.uTime.value=(performance.now()*.001)%1000;
   const old=renderer.getRenderTarget();
   // ① 場景：氣氛層若已啟用，讓它先把天光／泛光鏈畫進 sceneRT（與 shaders 模組同一作法）。
   try{
    renderer.setRenderTarget(sceneRT);renderer.clear();
    if(atm&&atm.active&&atm.render)atm.render();else renderer.render(scene,camera);
   }catch(e){renderer.setRenderTarget(old);throw e;}
   // ② 高光提取 → ③④ 分離式模糊
   renderer.setRenderTarget(brightRT);renderer.clear();
   bright.m.atmUniforms.tDiffuse.value=sceneRT.texture;
   renderer.render(bright.sc,camera);
   renderer.setRenderTarget(blurRT);renderer.clear();
   blur.m.atmUniforms.tDiffuse.value=brightRT.texture;
   blur.m.atmUniforms.dir.value[0]=1/Math.max(2,brightRT.width);
   blur.m.atmUniforms.dir.value[1]=0;
   renderer.render(blur.sc,camera);
   renderer.setRenderTarget(brightRT);renderer.clear();
   blur.m.atmUniforms.tDiffuse.value=blurRT.texture;
   blur.m.atmUniforms.dir.value[0]=0;
   blur.m.atmUniforms.dir.value[1]=1/Math.max(2,brightRT.height);
   renderer.render(blur.sc,camera);
   // ⑤ 合成到畫布
   u.tScene.value=sceneRT.texture;
   u.tBloom.value=brightRT.texture;
   renderer.setRenderTarget(old);renderer.clear();
   renderer.render(comp.sc,camera);
   return true;
  }

  function enable(arg){
   if(typeof arg==='string'){presetName=arg in PRESETS?arg:'summer2005';Object.assign(params,PRESETS[presetName]);}
   else if(arg&&typeof arg==='object'){Object.assign(params,arg);presetName='custom';}
   if(!built&&!makePasses())return false;
   active=true;resize();syncParams();
   document.body.classList.add('has-post');
   return true;
  }
  function disable(){
   if(!active)return false;
   active=false;
   document.body.classList.remove('has-post');
   return true;
  }
  function set(k,v){
   if(!(k in params))return params[k];
   if(k==='shadowTint'||k==='highTint'){params[k]=String(v);syncParams();return params[k];}
   const n=Number(v);
   if(!isFinite(n))return params[k];
   params[k]=n;presetName='custom';syncParams();return params[k];
  }
  function state(){
   const u=comp?comp.m.atmUniforms:null;
   return{active,preset:presetName,built,size:lastSize,
    params:Object.assign({},params),
    exposure:u?+u.uExposure.value.toFixed(3):null,
    passes:active&&built?['scene-hdr','bright','blur-h','blur-v','compose']:[],
    uniforms:u?{aberration:u.uAberration.value,grain:u.uGrain.value,vignette:u.uVignette.value,
     halation:u.uHalation.value,saturate:u.uSaturate.value,contrast:u.uContrast.value,
     tint:u.uTint.value,shadowTint:u.uShadowTint.value.getHexString(),highTint:u.uHighTint.value.getHexString()}:null};
  }
  return{enable,disable,set,render,state,PRESETS,get active(){return active;},get params(){return params;}};
 }
 window.JingjuPost={create,PRESETS:['neutral','summer2005']};

 // 掛載：等 __game 出現後把實例掛上去（與 game-place05.js 相同的自掛載手法）。
 function boot(){
  const g=window.__game;
  if(!g||!window.__studio||!window.__studio.renderer){setTimeout(boot,60);return;}
  if(g.post)return;
  const inst=create({studio:window.__studio,atmosphere:g.atmosphere});
  if(!inst){setTimeout(boot,200);return;}
  g.post=inst;
 }
 setTimeout(boot,0);
})();
