(function(){
 'use strict';
 // 環境／背景強化：移植 three.js 官方 Sky 大氣散射（Preetham/Hosek）與 RoomEnvironment
 // 環境光照思路，改寫為遊戲側獨立模組（無 ES module、無外部依赖），與時間/天氣/千禧風格联动。
 // 所有新增天空球、後製與材質調整都能 restore()。
 function create(opts){
  const s=opts&&opts.studio;if(!s||!s.scene||!s.renderer||!s.camera)return null;
  const scene=s.scene,renderer=s.renderer,camera=s.camera;
  let Mesh=null,MatCtor=null,Group=null,Vector3=null,ColorCtor=null,SphereCtor=null,PlaneCtor=null,RT=null;
  const SceneCtor=scene.constructor;
  scene.traverse(o=>{
   if(!Mesh&&o.isMesh)Mesh=o.constructor;
   if(!MatCtor&&o.isMesh&&o.material&&!Array.isArray(o.material))MatCtor=o.material.constructor;
   if(!Vector3&&o.position&&o.position.constructor&&!o.isScene)Vector3=o.position.constructor;
   if(!ColorCtor&&o.material&&o.material.color)ColorCtor=o.material.color.constructor;
   if(!SphereCtor&&o.geometry&&o.geometry.type==='SphereGeometry')SphereCtor=o.geometry.constructor;
   if(!PlaneCtor&&o.geometry&&o.geometry.type==='PlaneGeometry')PlaneCtor=o.geometry.constructor;
  });
  if(!Vector3)Vector3=camera.position.constructor;
  if(!ColorCtor&&scene.background&&scene.background.isColor)ColorCtor=scene.background.constructor;
  Group=s.house&&s.house.root?s.house.root.constructor:(scene.children[0]&&scene.children[0].constructor);
  if(!Mesh||!MatCtor||!Vector3||!ColorCtor||!Group)return null;
  if(!SphereCtor||!PlaneCtor)return null;
  RT=window.__jingjuRT||null;
  const BackSide=1,LinearFilter=1006,RGBAFormat=1023;
  const V=(x,y,z)=>new Vector3(x,y,z);
  // 單文件打包後無法直接取得 ShaderMaterial 類別；改以 onBeforeCompile 完整替換著色器，
  // 並保留對外的 uniforms 物件參考，让 update() 可直接修改。
  let shaderSeq=0;
  function shaderMaterial(uniforms,vertex,fragment,opts){
   const m=new MatCtor({color:0xffffff});
   const key='jingju-atmosphere-'+(++shaderSeq);
   m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=vertex;shader.fragmentShader=fragment;
   };
   m.customProgramCacheKey=()=>key;
   m.atmUniforms=uniforms;
   for(const k in(opts||{}))m[k]=opts[k];
   m.needsUpdate=true;return m;
  }

  // three.js 官方 SkyShader 的精簡移植：大氣瑞利／米氏散射、天空太陽盤、程序雲層。
  const skyVertex=`
   uniform vec3 sunPosition;uniform float rayleigh;uniform float turbidity;uniform float mieCoefficient;
   varying vec3 vWorldPosition;varying vec3 vSunDirection;varying vec3 vBetaR;varying vec3 vBetaM;varying float vSunE;
   const vec3 totalRayleigh=vec3(5.804542996261093E-6,1.3562911419845635E-5,3.0265902468824876E-5);
   const float MieConst=4.0790479543861094E14;
   const float cutoffAngle=1.6110731556870734;const float steepness=1.5;const float EE=1000.0;
   float sunIntensity(float zenithAngleCos){zenithAngleCos=clamp(zenithAngleCos,-1.0,1.0);return EE*max(0.0,1.0-exp(-((cutoffAngle-acos(zenithAngleCos))/steepness)));}
   float totalMie(float T){float c=(0.2*T)*10E-18;return 0.434*c*MieConst;}
   void main(){
    vec4 wp=modelMatrix*vec4(position,1.0);vWorldPosition=wp.xyz;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);gl_Position.z=gl_Position.w;
    vSunDirection=normalize(sunPosition);
    float sunfade=1.0-clamp(1.0-exp(vSunDirection.y),0.0,1.0);
    float rayleighCoefficient=max(0.0,rayleigh-(1.0-sunfade));
    vBetaR=totalRayleigh*rayleighCoefficient;vBetaM=vec3(totalMie(turbidity)*mieCoefficient);
    vSunE=sunIntensity(vSunDirection.y);
   }`;
  const skyFragment=`
   uniform vec3 sunPosition;uniform float sunSize;uniform float mieDirectionalG;uniform float cloudCover;uniform float cloudWarmth;
   uniform float y2k;uniform float y2kTime;uniform vec3 y2kHorizon;uniform vec3 y2kZenith;uniform vec3 y2kHaze;uniform vec3 y2kSun;uniform vec3 y2kGrid;
   uniform float cityMode;uniform float cityTime;uniform vec3 cityHorizon;uniform vec3 cityZenith;uniform vec3 citySunTop;uniform vec3 citySunBot;uniform vec3 cityNeon;uniform vec3 cityBuilding;
   uniform float themeMode;uniform float themeType;uniform vec3 themeHorizon;uniform vec3 themeZenith;uniform vec3 themeGround;uniform vec3 themeAccent;uniform vec3 themeBuilding;
   uniform float summerMode;
   varying vec3 vWorldPosition;varying vec3 vSunDirection;varying vec3 vBetaR;varying vec3 vBetaM;varying float vSunE;
   const float rayleighZenithLength=8.4E3;const float mieZenithLength=1.25E3;
   const float sunAngularRadius=0.009308389071322325;const float THREE_OVER_SIXTEENPI=0.05968310365946075;const float ONE_OVER_FOURPI=0.07957747154594767;
   float rayleighPhase(float c){return THREE_OVER_SIXTEENPI*(1.0+c*c);}
   float hgPhase(float c,float g){float g2=g*g;float inv=inversesqrt(max(1e-4,1.0-2.0*g*c+g2));return ONE_OVER_FOURPI*(1.0-g2)*inv*inv*inv;}
   float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
   float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y);}
   float fbm(vec2 p){float v=0.0,a=.5;for(int i=0;i<3;i++){v+=a*noise(p);p=p*2.03+vec2(3.7,1.9);a*=.5;}return v;}
   // 1984 城市剪影：以方位角決定建築高度，並疊加三座地標（鐘樓、電視塔、雪山）。
   float chash(float n){return fract(sin(n*127.1)*43758.5453);}
   float adiff(float a,float b){float d=abs(a-b);return min(d,1.0-d);}
   float skyline(float a){
    float h=.014+.072*chash(floor(a*58.0)+4.0);
    h+=.028*chash(floor(a*13.0)+11.0);
    float clock=adiff(a,.17);h=max(h,.23*smoothstep(.010,.004,clock));
    float tower=adiff(a,.43);h=max(h,.27*smoothstep(.009,.003,tower));
    float fuji=adiff(a,.72);h=max(h,max(0.0,.15*(1.0-fuji/.075)));
    return h;
   }
   void main(){
    vec3 direction=normalize(vWorldPosition-cameraPosition);
    float cosZenith=max(0.0,direction.y);
    float inverse=1.0/(cosZenith+0.02739/(1.0+cosZenith*(18.6+26.0*cosZenith)));
    float sR=rayleighZenithLength*inverse,sM=mieZenithLength*inverse;
    vec3 Fex=exp(-(vBetaR*sR+vBetaM*1.1*sM));
    float cosTheta=dot(direction,vSunDirection);
    float horizonMask=smoothstep(-0.15,0.0,direction.y);
    vec3 betaRTheta=vBetaR*rayleighPhase((cosTheta*horizonMask)*.5+.5);
    vec3 betaMTheta=vBetaM*hgPhase(cosTheta,mieDirectionalG)*smoothstep(-0.06,0.0,direction.y);
    vec3 betaScatOverExt=(betaRTheta+betaMTheta)/(vBetaR+vBetaM*1.1+vec3(1e-8));
    vec3 Lin=max(vec3(0.0),vSunE*betaScatOverExt*(1.0-Fex));
    Lin*=sqrt(max(Lin,vec3(0.0)));
    vec3 L0=vec3(0.1)*Fex;
    vec3 texColor=Lin*.045+L0*.045+vec3(0.0,0.0003,0.00075);
    float sunRadius=sunAngularRadius*sunSize;
    float mu2=clamp(1.0-2.0*(1.0-cosTheta)/(sunRadius*sunRadius),0.0,1.0);
    vec3 sundisc=smoothstep(0.0,0.1,mu2)*(vec3(.561,.479,.3568)+vec3(.6585,.7815,.9648)*sqrt(mu2))*smoothstep(-0.002,0.002,direction.y);
    texColor+=sundisc*min(vSunE*Fex,80.0)*10.0;
    if(direction.y>0.02&&cloudCover>0.01){
     vec2 uv=direction.xz/(direction.y+0.22)*0.44;
     float n=fbm(uv*2.4)*.62+fbm(uv*5.6+17.0)*.28;
     float cloud=smoothstep(1.0-cloudCover*.86,1.0-cloudCover*.86+.22,n+direction.y*.25);
     float light=clamp(.55+.75*cosTheta,0.0,1.4);
     vec3 cloudCol=mix(vec3(.76,.80,.86),vec3(1.0,.96,.88)*light,cloudWarmth*.55+.35);
     cloudCol=mix(cloudCol,vec3(.94,.96,1.0),smoothstep(.22,.75,direction.y)*.28);
    texColor=mix(texColor,cloudCol,cloud*.82*smoothstep(.0,.14,direction.y)*(1.0-cityMode));
   }
   if(y2k>0.001){
    float y=clamp(cosZenith,0.0,1.0);
    vec3 ct=mix(y2kHorizon,y2kZenith,pow(y,.48));
    ct=mix(ct,y2kHaze,.34*exp(-y*6.0));
    float sd=max(dot(direction,vSunDirection),0.0);
    float disc=smoothstep(cos(.055),cos(.032),sd);
    float halo=pow(sd,220.0)*.55+pow(sd,14.0)*.16;
    ct+=y2kSun*(disc*.45+halo*.28);
    float band=smoothstep(.16,-.02,direction.y)*smoothstep(-.32,-.12,direction.y);
    vec2 g=direction.xz/(abs(direction.y)+.16)*1.7;
    g.y+=y2kTime*.035;
    vec2 gf=abs(fract(g)-.5);
    float lines=1.0-smoothstep(.018,.045,min(gf.x,gf.y));
    ct=mix(ct,y2kGrid,lines*band*.24);
    texColor=mix(texColor,ct,y2k*.72);
   }
   if(cityMode>.001){
    // neon-drift (MIT) 的復古落日：下半部條紋隨高度變粗，上方保持完整圓盤。
    float y=clamp(direction.y,-.55,1.0);
    vec3 ct=mix(cityHorizon,cityZenith,smoothstep(-.02,.52,y));
    // 地平線下方轉為深色電子地面，讓青色網格與房間輪廓分離。
    ct=mix(ct,cityZenith*.46+cityHorizon*.10,1.0-smoothstep(-.34,-.02,y));
    ct+=cityHorizon*.28*exp(-abs(y)*13.0);
    // 復古落日固定在鏡頭前方低仰角，俯視視角也能看見條紋圓盤。
    vec3 camFwd=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
    vec3 right=normalize(cross(vec3(camFwd.x,0.0,camFwd.z),vec3(0.0,1.0,0.0)));
    vec3 sunDir=normalize(vec3(camFwd.x,0.0,camFwd.z)-right*.75+vec3(0.0,-.35,0.0));
    float sd=max(dot(direction,sunDir),0.0);
    float disc=smoothstep(cos(.14),cos(.125),sd);
    float sy=clamp(.5+(direction.y-sunDir.y)/.19,0.0,1.0);
    float linePos=fract(sy*17.0),gap=smoothstep(.62,0.0,sy),slit=step(gap,linePos);
    float mask=sy>.5?1.0:slit;
    vec3 sunCol=mix(citySunBot,citySunTop,smoothstep(0.0,1.0,sy));
    ct=mix(ct,sunCol,disc*mask);
    ct+=cityHorizon*pow(sd,52.0)*.20;
    // 城市地標剪影：純黑輪廓 + 少量霓虹窗點。
    float az=atan(direction.z,direction.x)/6.2831853+.5;
    float topY=-.38+skyline(az)*.55;
    float sil=(1.0-smoothstep(topY-.002,topY+.002,direction.y))*smoothstep(-.52,-.48,direction.y);
    float wb=step(topY-.055,direction.y)*step(direction.y,topY-.006);
    float win=step(.93,chash(floor(az*320.0)+floor((direction.y+.38)*220.0)*7.0))*wb;
    ct=mix(ct,cityBuilding+cityNeon*win*.16,sil*.98);
    float roof=(1.0-smoothstep(topY,topY+.005,direction.y))*smoothstep(topY-.005,topY,direction.y);
    ct=mix(ct,cityNeon,roof*.62);
    // 地平線下方的電光青透視網格。
    float band=smoothstep(.045,-.025,direction.y)*smoothstep(-.34,-.14,direction.y);
    vec2 g=direction.xz/(abs(direction.y)+.13)*2.1;g.y+=cityTime*.025;
    vec2 gf=abs(fract(g)-.5);
    float lines=1.0-smoothstep(.018,.048,min(gf.x,gf.y));
    ct=mix(ct,cityNeon,lines*band*.48);
   texColor=mix(texColor,ct,cityMode);
  }
  if(themeMode>.001){
   float y=clamp(direction.y,-.6,1.0);
   vec3 tc=mix(themeHorizon,themeZenith,smoothstep(-.05,.75,y));
   vec3 cf=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
   float az2=atan(direction.z,direction.x)/6.2831853+.5;
   if(themeType<1.5){
    // 西部 1984：8mm 家庭錄影的暖調黃昏，淡粉高空與琥珀地平線。
    tc=mix(themeHorizon,themeZenith,smoothstep(-.10,.82,y));
    tc+=themeAccent*.42*exp(-abs(y)*9.0);
    float sd2=max(dot(direction,normalize(vec3(cf.x,-.10,cf.z))),0.0);
    tc+=themeAccent*pow(sd2,110.0)*.55;
   }else if(themeType<2.5){
    // 哥譚：墨黑藍紫夜空、病態琥珀霧光、冷雨絲（Dark Deco）。
    tc=mix(themeHorizon,themeZenith,smoothstep(-.12,.60,y));
    float moon=pow(max(dot(direction,normalize(vec3(cf.x,.62,cf.z))),0.0),80.0);
    tc+=themeAccent*moon*.45;
    tc=mix(tc,themeHorizon*.55,.45*exp(-abs(y)*9.0));
    float rain=step(.90,chash(floor((direction.x+direction.z)*190.0)+floor(y*60.0)*17.0));
    tc+=themeAccent*rain*.045*smoothstep(.02,.45,y);
   }else{
    // 復古未來：深空藍到青綠的樂觀漸層、星點與軌道環。
    tc=mix(themeHorizon,themeZenith,smoothstep(-.20,.92,y));
    float star=step(.9955,chash(floor(az2*880.0)+floor(y*540.0)*29.0));
    tc+=vec3(1.0,.95,.82)*star*.85*smoothstep(.04,.40,y);
    float orb=abs(length(direction.xz/(abs(y)+.22))-.58);
    tc=mix(tc,themeAccent,(1.0-smoothstep(.004,.014,orb))*.20*smoothstep(.02,.30,y));
   }
   texColor=mix(texColor,tc,themeMode);
  }
  // 夏日2005（PS2 早期 CG）：奶油色天空、暖陽暈、淡雲與輕微色帶，覆蓋在既有天空之上。
  if(summerMode>.001){
   float y=clamp(direction.y,-.45,1.0);
   vec3 sc=mix(vec3(1.0,.86,.64),vec3(.66,.84,.93),smoothstep(-.08,.88,y));
   sc=mix(sc,vec3(1.0,.92,.72),.42*exp(-abs(y)*7.0));
   float sd=max(dot(direction,vSunDirection),0.0);
   sc+=vec3(1.0,.90,.68)*pow(sd,90.0)*.70+vec3(1.0,.86,.62)*pow(sd,12.0)*.14;
   if(y>0.02){
    vec2 uv=direction.xz/(direction.y+.24)*.5;
    float n=fbm(uv*3.0)*.55+fbm(uv*6.2+9.0)*.28;
    float cl=smoothstep(.92,1.12,n+y*.28);
    sc=mix(sc,vec3(1.0,.97,.90),cl*.70*smoothstep(.0,.16,y));
   }
   texColor=mix(texColor,sc,summerMode);
  }
   texColor=pow(max(texColor,vec3(0.0)),vec3(.92));
    gl_FragColor=vec4(texColor,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`;

  // 輕量 full-screen 後製：亮度擷取 + 雙向模糊 + 光暈/暗角/暖色調（three.js postprocessing 思路簡化）。
  const quadVertex='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';
  const extractFragment=`uniform sampler2D tDiffuse;uniform float threshold;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);float l=dot(c.rgb,vec3(.2126,.7152,.0722));gl_FragColor=vec4(c.rgb*smoothstep(threshold,threshold+.35,l),1.0);}`;
  const blurFragment=`uniform sampler2D tDiffuse;uniform vec2 dir;varying vec2 vUv;void main(){vec3 s=texture2D(tDiffuse,vUv).rgb*.227;vec2 o=dir*1.3846153846,o2=dir*3.2307692308;s+=texture2D(tDiffuse,vUv+o).rgb*.3162162162;s+=texture2D(tDiffuse,vUv-o).rgb*.3162162162;s+=texture2D(tDiffuse,vUv+o2).rgb*.0702702703;s+=texture2D(tDiffuse,vUv-o2).rgb*.0702702703;gl_FragColor=vec4(s,1.0);}`;
  const composeFragment=`uniform sampler2D tDiffuse;uniform sampler2D tBloom;uniform float strength;uniform float vignette;uniform float warmth;uniform float y2k;uniform float time;uniform vec2 res;uniform float scan;uniform float aberration;uniform float grain;uniform float holo;uniform float cityMode;uniform float themeMode;uniform float themeType;uniform float contrast;varying vec2 vUv;
   float hash21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   void main(){
    vec2 uv=vUv;
    if(cityMode>.001){float j=sin(uv.y*res.y*.055+time*7.0)*sin(uv.y*31.0+time*2.0);uv.x+=j*.0016;}
    vec2 off=(uv-.5)*aberration*y2k*(cityMode>.5?1.6:1.0);
    vec3 c;
    if(y2k>0.001){
     c.r=texture2D(tDiffuse,uv+off).r;c.g=texture2D(tDiffuse,uv).g;c.b=texture2D(tDiffuse,uv-off).b;
    }else c=texture2D(tDiffuse,uv).rgb;
    vec3 b=texture2D(tBloom,uv).rgb;vec3 mixed=c+b*strength;
    // 對比曲線：千禧粉彩把中間調全推到 0.75 以上，牆與家具因此黏在一起。
    // 以 0.42 為軸拉開中間調並壓掉一點黑位浮起，讓明暗層次回來（1.0 = 不改變）。
    mixed=max(mixed-vec3(.010),vec3(0.0))/0.99;
    mixed=clamp((mixed-.42)*contrast+.42,0.0,1.0);
    float d=distance(uv,vec2(.5));mixed*=1.0-vignette*smoothstep(.34,.79,d);mixed=mix(mixed,mixed*vec3(1.06,1.01,.94),warmth);
    if(y2k>0.001){
     float line=.5+.5*sin(uv.y*res.y*1.7);mixed*=1.0-scan*y2k*line*(cityMode>.5?1.35:1.0);
     mixed+=(hash21(uv*res+time*37.0)-.5)*grain*y2k;
     vec3 hc=.5+.5*cos(6.28318*(vec3(0.0,.33,.67)+uv.x*.28+uv.y*.18+time*.04));
     mixed=mix(mixed,mixed*(.88+.24*hc),holo*y2k);
    }
    if(cityMode>.001)mixed=mix(mixed,mixed*vec3(1.07,.95,1.10),.34);
    if(themeMode>.001){
     if(themeType<1.5){
      // 西部 1984：Kodak Gold 暖高光、低對比、邊緣漏光與 8mm 顆粒。
      float lum=dot(mixed,vec3(.299,.587,.114));
      mixed=mix(vec3(lum),mixed,1.10);
      mixed=mix(mixed,mixed*vec3(1.22,.94,.72)+vec3(.06,.022,0.0),.85);
      float leak=smoothstep(.58,.98,uv.x)*smoothstep(.05,.90,uv.y);
      mixed+=vec3(.16,.075,.02)*leak;
      mixed+=(hash21(uv*res+time*13.0)-.5)*.048;
     }else if(themeType<2.5){
      // 哥譚：高對比冷調、深黑陰影、雨痕與強暗角。
      float lum=dot(mixed,vec3(.299,.587,.114));
      mixed=mix(vec3(lum),mixed,.34);
      mixed=pow(max(mixed,vec3(0.0)),vec3(1.16));
      mixed*=vec3(.80,.90,1.14);
      mixed*=1.0-.40*smoothstep(.30,.78,d);
      float rain=step(.95,hash21(vec2(floor(uv.x*res.x*.5),floor(uv.y*res.y*.5-time*52.0))));
      mixed+=vec3(.10,.16,.24)*rain*.30;
     }else{
      // 復古未來：半色調網點、暖色 pop 與鉻色邊緣反光。
      vec2 hp=fract(uv*res/5.0)-.5;
      float dotm=1.0-smoothstep(.30,.44,length(hp));
      mixed=mix(mixed,mixed*(.88+.22*dotm),.18);
      mixed=mix(mixed,mixed*vec3(1.09,1.0,.92)+vec3(.03,.02,0.0),.42);
      mixed+=vec3(.12,.07,.02)*pow(1.0-d,3.0);
     }
    }
    gl_FragColor=vec4(mixed,1.0);
    #include <colorspace_fragment>
   }`;

  // 1984 背景板：条纹落日 + 城市剪影，放在房间后方由相機帶動，房間幾何仍能正常遮擋。
  const backdropVertex='varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
  const backdropFragment=`uniform vec3 uTop;uniform vec3 uBot;uniform vec3 uNeon;uniform vec3 uBuilding;uniform vec3 uAccent;uniform vec3 uGround;uniform float uTheme;uniform float uTime;uniform float summerMode;varying vec2 vUv;
   float chash(float n){return fract(sin(n*127.1)*43758.5453);}
   void main(){
    vec2 p=vUv;
    vec3 outc=vec3(0.0);float alpha=0.0;
    if(uTheme<.5){
     vec2 sp=(p-vec2(.50,.67))*vec2(1.45,1.0);float d=length(sp);
     float sy=clamp((p.y-.45)/.44,0.0,1.0);
     float lp=fract(sy*17.0),gap=smoothstep(.62,0.0,sy),slit=step(gap,lp);
     float mask=sy>.5?1.0:slit;
     float sun=(1.0-smoothstep(.205,.218,d))*mask;
     outc=mix(uBot,uTop,sy);alpha=sun;
     float cell=floor(p.x*22.0);float h=.12+.24*chash(cell+4.0);
     float c1=abs(p.x-.17);h=max(h,.42*smoothstep(.020,.008,c1));
     float c2=abs(p.x-.61);h=max(h,.48*smoothstep(.014,.005,c2));
     float fuji=abs(p.x-.85);h=max(h,max(0.0,.26*(1.0-fuji/.12)));
     float b=1.0-smoothstep(h-.003,h+.004,p.y);
     float roof=(1.0-smoothstep(h,h+.006,p.y))*smoothstep(h-.006,h,p.y);
     float win=step(.92,chash(cell*7.0+floor(p.y*46.0)))*step(.02,p.y)*step(p.y,h-.02);
     vec3 bcol=uBuilding+uNeon*win*.45+uNeon*roof*.85;
     outc=mix(outc,bcol,b);alpha=max(alpha,b);
    }else if(uTheme<1.5){
     // 西部 1984：暖陽、沙漠山脊、棕櫚與消失點公路。
     float sy=clamp((p.y-.24)/.58,0.0,1.0);
     outc=mix(uBot,uTop,sy);
     float d=length((p-vec2(.57,.55))*vec2(1.32,1.0));
     float sun=1.0-smoothstep(.188,.205,d);
     outc=mix(outc,uAccent,sun);alpha=max(alpha,sun);
     float ridge=.27+.055*sin(p.x*5.2)+.035*chash(floor(p.x*15.0));
     float hill=1.0-smoothstep(ridge-.004,ridge+.004,p.y);
     outc=mix(outc,uGround*.72,hill);alpha=max(alpha,hill);
     float road=(1.0-smoothstep((1.0-p.y)*.30+.010,(1.0-p.y)*.30+.020,abs(p.x-.57)))*step(.01,p.y)*step(p.y,.29);
     outc=mix(outc,uGround*.48,road);alpha=max(alpha,road);
     float dash=step(.60,fract(p.y*30.0))*step(abs(p.x-.57),.005)*step(p.y,.29)*step(.03,p.y);
     outc=mix(outc,uAccent*.9,dash);alpha=max(alpha,dash);
     for(int i=0;i<2;i++){
      float px=i==0?.22:.86;
      vec2 lp=(p-vec2(px,.56))*vec2(1.0,1.75);
      float trunk=(1.0-smoothstep(.006,.013,abs(p.x-px-.038*sin(p.y*2.6))))*step(.06,p.y)*step(p.y,.56);
      float crown=(1.0-smoothstep(.050,.070,length(lp)))*.45;
      for(int j=0;j<6;j++){
       float a=float(j)*.5236;vec2 dir=vec2(cos(a),sin(a)*.55);
       float proj=dot(lp,dir);float perp=length(lp-dir*proj);
       crown=max(crown,(1.0-smoothstep(.003,.010,perp))*step(0.0,proj)*step(proj,.13)*.80);
      }
      float palm=max(trunk,crown);
      outc=mix(outc,uGround*.42,palm);alpha=max(alpha,palm);
     }
    }else if(uTheme<2.5){
     // 哥譚 Dark Deco：Art Deco 樓群、尖塔、滴水獸與琥珀窗光。
     float sy=clamp((p.y-.10)/.75,0.0,1.0);
     outc=mix(uBot,uTop,sy);
     float md=length(p-vec2(.74,.74));
     float moon=(1.0-smoothstep(.075,.090,md))*.85;
     outc=mix(outc,uAccent,moon);alpha=max(alpha,moon);
     float beam=(1.0-smoothstep(.006,.022,abs((p.x-.74)+(p.y-.74)*.48)))*step(.16,p.y)*step(p.y,.74);
     outc=mix(outc,uAccent,beam*.30);alpha=max(alpha,beam*.30);
     float cell=floor(p.x*20.0);float h=.20+.20*chash(cell+3.0);
     h+=step(.55,fract(p.x*20.0))*.045;
     float sp1=abs(p.x-.31);h=max(h,.66*smoothstep(.014,.004,sp1));
     float sp2=abs(p.x-.64);h=max(h,.74*smoothstep(.011,.003,sp2));
     h+=step(.86,chash(cell*3.0+9.0))*.035;
     float b=1.0-smoothstep(h-.004,h+.004,p.y);
     float roof=(1.0-smoothstep(h,h+.006,p.y))*smoothstep(h-.006,h,p.y);
     float win=step(.91,chash(cell*7.0+floor(p.y*44.0)))*step(.02,p.y)*step(p.y,h-.02);
     vec3 bcol=uBuilding+uNeon*win*.55+uAccent*roof*.55;
     outc=mix(outc,bcol,b);alpha=max(alpha,b);
    }else{
     // 復古未來 Raygun Gothic：星爆、軌道環、飛碟與火箭剪影。
     float sy=clamp((p.y-.18)/.72,0.0,1.0);
     outc=mix(uBot,uTop,sy);
     vec2 sp=(p-vec2(.50,.66))*vec2(1.0,1.25);float d=length(sp);
     float ang=atan(sp.y,sp.x);
     float ray=pow(abs(cos(ang*4.0)),16.0);
     float burst=(1.0-smoothstep(.15,.23,d))*ray;
     float core=1.0-smoothstep(.050,.062,d);
     outc=mix(outc,uAccent,burst*.75+core);alpha=max(alpha,max(burst*.75,core));
     float ring=abs(length(sp)-.215);
     float orbit=(1.0-smoothstep(.003,.010,ring))*.55;
     outc=mix(outc,uBuilding,orbit);alpha=max(alpha,orbit);
     vec2 sa=(p-vec2(.76,.42))*vec2(1.0,2.4);
     float saucer=(1.0-smoothstep(.070,.082,length(sa)))*.9;
     outc=mix(outc,uBuilding,saucer);alpha=max(alpha,saucer);
     float rocket=(1.0-smoothstep(.000,.010,abs(p.x-.28)-max(0.0,.42-p.y)*.10))*step(.10,p.y)*step(p.y,.42);
     outc=mix(outc,uBuilding,rocket);alpha=max(alpha,rocket);
    }
    if(summerMode>.001){alpha*=1.0-summerMode;outc=mix(outc,uAccent,summerMode*.35);}
    if(alpha<.01)discard;
    gl_FragColor=vec4(outc,alpha);
   }`;
  let root=null,sky=null,post=null,backdrop=null,backup=null,active=false,style='aero',y2k=true,city=true,theme='none',summer=false,lastSize='',lastKey='',bloomThreshold=.72,contrast=1.14;
  const presets={
   dawn:{rayleigh:2.5,turbidity:6,mie:.009,g:.86,cloud:.42,warm:1,sunScale:.5,exposure:.92,glow:.24,vignette:.14,pos:[-10,2.6,12]},
   morning:{rayleigh:2.0,turbidity:3.2,mie:.006,g:.82,cloud:.24,warm:.55,sunScale:.7,exposure:1.0,glow:.18,vignette:.11,pos:[-6,8,8]},
   noon:{rayleigh:1.6,turbidity:2.2,mie:.004,g:.78,cloud:.18,warm:.15,sunScale:.8,exposure:1.04,glow:.14,vignette:.09,pos:[-3,14,4]},
   afternoon:{rayleigh:2.2,turbidity:3.6,mie:.007,g:.82,cloud:.3,warm:.7,sunScale:.72,exposure:.99,glow:.2,vignette:.11,pos:[7,9,7]},
   golden:{rayleigh:3.0,turbidity:5.2,mie:.01,g:.86,cloud:.35,warm:1,sunScale:.6,exposure:.96,glow:.3,vignette:.15,pos:[11,2.2,10]},
   sunset:{rayleigh:3.8,turbidity:7,mie:.014,g:.88,cloud:.48,warm:1,sunScale:.5,exposure:.88,glow:.35,vignette:.18,pos:[12,1.6,5]},
   blue:{rayleigh:4.2,turbidity:8,mie:.016,g:.9,cloud:.5,warm:.1,sunScale:.4,exposure:.78,glow:.38,vignette:.2,pos:[-9,1.6,-6]},
   night:{rayleigh:5.0,turbidity:10,mie:.02,g:.9,cloud:.4,warm:0,sunScale:.3,exposure:.68,glow:.5,vignette:.24,pos:[-5,1.8,-8]}
  };
  const weatherMod={
   clear:{cloud:0,tint:'#ffffff',fog:null},cloudy:{cloud:.55,tint:'#dfe6ea',fog:[18,58]},overcast:{cloud:.82,tint:'#c6ced3',fog:[12,48]},
   mist:{cloud:.7,tint:'#dbe1df',fog:[6,28]},rain:{cloud:.88,tint:'#a5b5c1',fog:[8,34]},storm:{cloud:.98,tint:'#71808f',fog:[6,28]},
   snow:{cloud:.72,tint:'#e6eff7',fog:[12,42]},dust:{cloud:.62,tint:'#d9bf94',fog:[5,26]}
  };
  const styleSky={
   chrome:{bg:'#8fa4b8',fog:'#9fb3c4',cloud:.35,tint:'#b6cfeb',sun:'#ffffff',exposure:1.02,glow:.22},
   holo:{bg:'#9b7fd6',fog:'#b295e3',cloud:.3,tint:'#ffc9f2',sun:'#fff0fc',exposure:1.02,glow:.34},
   glass:{bg:'#8fdad2',fog:'#a7e6df',cloud:.28,tint:'#d6fff7',sun:'#ffffff',exposure:1.0,glow:.28},
   pearl:{bg:'#c8bce6',fog:'#d4c5ee',cloud:.38,tint:'#ffdcf0',sun:'#fff0f8',exposure:.96,glow:.26},
   aero:{bg:'#79c8e8',fog:'#a7dced',cloud:.36,tint:'#e6f9ff',sun:'#ffffff',exposure:1.0,glow:.24}
  };
  // Chrometide (MIT) 的千年最美學：地平線／天頂雙色漸層、低空 haze、單 pass 亮部暈開。
  // 這裡只移植 GLSL 思路，不引入 Fable/React/路徑追蹤，保持離線單文件與原有交互。
  const y2kPalettes={
   chrome:{horizon:'#d7ecff',zenith:'#8fb6d8',haze:'#ffffff',sun:'#d8f2ff',grid:'#bfe9ff'},
   holo:{horizon:'#ffc7ec',zenith:'#8f7ee0',haze:'#f6d9ff',sun:'#fff0fc',grid:'#ff9be8'},
   glass:{horizon:'#cffff4',zenith:'#79c7d8',haze:'#eafffb',sun:'#ffffff',grid:'#a8fff0'},
   pearl:{horizon:'#ffdcf0',zenith:'#b3a3e6',haze:'#fff5e8',sun:'#fff0f8',grid:'#e8c4ff'},
   aero:{horizon:'#ffd8ec',zenith:'#74cfe8',haze:'#fff4d8',sun:'#fff8e8',grid:'#b9f6e8'}
  };
  // 1984 城市 Logo / Synthwave 調色：熱粉→深紫漸層、電光青網格、鍍鉻落日。
  // 取自 Kostya Petrenko「1984 city logos」與 neon-drift (MIT) 的 SUN_FRAG / SKY_FRAG 配色紀律。
  const cityPalettes={
   dawn:{horizon:'#ff6b9d',zenith:'#1b0038',top:'#fff3a0',bot:'#ff2d95',neon:'#00e5ff'},
   morning:{horizon:'#ff5fa2',zenith:'#1a0140',top:'#fff0a0',bot:'#ff2b8f',neon:'#22e8ff'},
   noon:{horizon:'#ff7fb0',zenith:'#23065c',top:'#fff4c0',bot:'#ff4fa0',neon:'#3ae8ff'},
   afternoon:{horizon:'#ff4d91',zenith:'#140030',top:'#fff0a0',bot:'#ff1f7a',neon:'#00e5ff'},
   golden:{horizon:'#ff2d95',zenith:'#12002e',top:'#ffe66d',bot:'#ff146e',neon:'#00f0ff'},
   sunset:{horizon:'#ff1f80',zenith:'#0d0024',top:'#ffd166',bot:'#ff0066',neon:'#00f0ff'},
   blue:{horizon:'#b13cff',zenith:'#05001c',top:'#7df9ff',bot:'#ff2bd6',neon:'#00ffcc'},
   night:{horizon:'#7a1fff',zenith:'#03000f',top:'#4de8ff',bot:'#ff2bd6',neon:'#00ffd0'}
  };
  // 三組抖音參考風格：1984 美國西部（8mm 暖調）、哥譚 Dark Deco、復古未來 Raygun Gothic。
  const themePalettes={
   west:{horizon:'#f2a860',zenith:'#8fb8dc',ground:'#6b4526',accent:'#ffdba0',building:'#40301f',top:'#ffd79a',bot:'#e3774a',neon:'#ffe0a8',exposure:1.02,glow:.20,vignette:.16,fog:'#d9bb90',tint:'#f0b878',tintAmount:.52,light:'#ffcf98',lightFactor:.86},
   gotham:{horizon:'#1d2a3d',zenith:'#050713',ground:'#05070f',accent:'#58d8e4',building:'#03050b',top:'#2a3d52',bot:'#080d18',neon:'#f5a623',exposure:.86,glow:.24,vignette:.30,fog:'#1a2634',tint:'#2f4260',tintAmount:.62,light:'#6f8fb5',lightFactor:.40},
   retro:{horizon:'#40e0d0',zenith:'#0b0e2d',ground:'#0d1137',accent:'#ff6b35',building:'#d8e2e8',top:'#9be8ff',bot:'#ff9966',neon:'#ffd700',exposure:1.06,glow:.32,vignette:.14,fog:'#8fd8e0',tint:'#54d6c8',tintAmount:.34,light:'#b6f0ff',lightFactor:1.05}
  };
  const THEMES=['none','west','gotham','retro'];

  function sunPosition(){
   const t=s.state||{},p=presets[t.timePreset]||presets.morning;
   return V(p.pos[0],p.pos[1],p.pos[2]).normalize().multiplyScalar(420);
  }
  function targetFog(){
   const t=s.state||{},w=weatherMod[t.weatherPreset]||weatherMod.clear,st=styleSky[style]||styleSky.aero;
   const base=new ColorCtor(st.fog),tint=new ColorCtor(w.tint);base.lerp(tint,.55);
   return{color:base,fog:w.fog?{near:w.fog[0],far:w.fog[1]}:null};
  }
  function applyEnvLight(){
   const F=s.house&&s.house.root;if(!F||!F.traverse)return;
   F.traverse(o=>{
    const mats=o.material?(Array.isArray(o.material)?o.material:[o.material]):[];
    for(const m of mats){
     if(!m||!m.isMeshStandardMaterial||!m.userData)continue;
     if(m.userData.atmosphereTouched)continue;
     m.envMapIntensity=(m.envMapIntensity||1)*1.25;m.needsUpdate=true;m.userData.atmosphereTouched=true;
    }
   });
  }
  function clearEnvLight(){
   const F=s.house&&s.house.root;if(!F||!F.traverse)return;
   F.traverse(o=>{
    const mats=o.material?(Array.isArray(o.material)?o.material:[o.material]):[];
    for(const m of mats){if(m&&m.userData&&m.userData.atmosphereTouched){m.envMapIntensity=(m.envMapIntensity||1)/1.25;m.userData.atmosphereTouched=false;m.needsUpdate=true;}}
   });
  }
  // 場景主題不只換背景：室內家具材質與燈光也一併染色，讓三組風格真正融合進房間。
  let themeTinted=false;
  function clearThemeTint(){
   if(!themeTinted)return;
   const F=s.house&&s.house.root;
   if(F&&F.traverse)F.traverse(o=>{
    const mats=o.material?(Array.isArray(o.material)?o.material:[o.material]):[];
    for(const m of mats){if(!m||!m.userData||!m.userData.atmThemeColor)continue;
     if(m.color)m.color.copy(m.userData.atmThemeColor);
     if(m.emissive&&m.userData.atmThemeEmissive)m.emissive.copy(m.userData.atmThemeEmissive);
     delete m.userData.atmThemeColor;delete m.userData.atmThemeEmissive;m.needsUpdate=true;}
   });
   scene.traverse(o=>{if(!o.isLight||!o.userData||!o.userData.atmThemeIntensity)return;
    o.intensity=o.userData.atmThemeIntensity;
    if(o.color&&o.userData.atmThemeLightColor)o.color.copy(o.userData.atmThemeLightColor);
    delete o.userData.atmThemeIntensity;delete o.userData.atmThemeLightColor;});
   themeTinted=false;
  }
  function applyThemeTint(tp){
   clearThemeTint();if(!tp)return;
   const tint=new ColorCtor(tp.tint),lc=new ColorCtor(tp.light),F=s.house&&s.house.root;
   if(F&&F.traverse)F.traverse(o=>{
    const mats=o.material?(Array.isArray(o.material)?o.material:[o.material]):[];
    for(const m of mats){if(!m||!m.isMeshStandardMaterial||!m.color||m.userData.atmThemeColor)continue;
     m.userData.atmThemeColor=m.color.clone();
     if(m.emissive)m.userData.atmThemeEmissive=m.emissive.clone();
     m.color.lerp(tint,tp.tintAmount);
     if(m.emissive)m.emissive.lerp(tint,tp.tintAmount*.35);
     m.needsUpdate=true;}
   });
   scene.traverse(o=>{if(!o.isLight||!o.intensity||o.userData.atmThemeIntensity)return;
    o.userData.atmThemeIntensity=o.intensity;
    if(o.color)o.userData.atmThemeLightColor=o.color.clone();
    o.intensity*=tp.lightFactor;if(o.color)o.color.lerp(lc,.45);});
   themeTinted=true;
  }
  function makeSky(){
   const pal=y2kPalettes.aero,cpal=cityPalettes.morning;
   const u={sunPosition:{value:V(0,1,0)},sunSize:{value:.8},rayleigh:{value:2},turbidity:{value:3.2},mieCoefficient:{value:.006},mieDirectionalG:{value:.82},cloudCover:{value:.3},cloudWarmth:{value:.5},
    y2k:{value:y2k?1:0},y2kTime:{value:0},y2kHorizon:{value:new ColorCtor(pal.horizon)},y2kZenith:{value:new ColorCtor(pal.zenith)},y2kHaze:{value:new ColorCtor(pal.haze)},y2kSun:{value:new ColorCtor(pal.sun)},y2kGrid:{value:new ColorCtor(pal.grid)},
    cityMode:{value:city?1:0},cityTime:{value:0},cityHorizon:{value:new ColorCtor(cpal.horizon)},cityZenith:{value:new ColorCtor(cpal.zenith)},citySunTop:{value:new ColorCtor(cpal.top)},citySunBot:{value:new ColorCtor(cpal.bot)},cityNeon:{value:new ColorCtor(cpal.neon)},cityBuilding:{value:new ColorCtor('#05010f')},
    themeMode:{value:0},themeType:{value:0},themeHorizon:{value:new ColorCtor('#8fb8dc')},themeZenith:{value:new ColorCtor('#8fb8dc')},themeGround:{value:new ColorCtor('#6b4526')},themeAccent:{value:new ColorCtor('#ffdba0')},themeBuilding:{value:new ColorCtor('#40301f')},summerMode:{value:0}};
   const mat=shaderMaterial(u,skyVertex,skyFragment,{side:BackSide,depthWrite:false,fog:false,toneMapped:true});
   const m=new Mesh(new SphereCtor(460,48,32),mat);m.frustumCulled=false;m.renderOrder=-1000;m.userData.atmosphereSky=true;
   m.raycast=function(){}; // 天空球不参与家具拾取
   return m;
  }
  function makeBackdrop(){
   const cp=cityPalettes.morning;
   const u={uTop:{value:new ColorCtor(cp.top)},uBot:{value:new ColorCtor(cp.bot)},uNeon:{value:new ColorCtor(cp.neon)},uBuilding:{value:new ColorCtor('#05010f')},uAccent:{value:new ColorCtor('#ffdba0')},uGround:{value:new ColorCtor('#6b4526')},uTheme:{value:0},uTime:{value:0},summerMode:{value:0}};
   const mat=shaderMaterial(u,backdropVertex,backdropFragment,{transparent:true,depthTest:true,depthWrite:false,side:2,fog:false,toneMapped:false});
   const m=new Mesh(new PlaneCtor(1,1),mat);m.frustumCulled=false;m.renderOrder=-900;m.visible=city;m.userData.atmosphereBackdrop=true;m.raycast=function(){};
   return m;
  }
  function makePost(){
   if(!RT)return null;
   const opts={minFilter:LinearFilter,magFilter:LinearFilter,format:RGBAFormat,depthBuffer:true,stencilBuffer:false};
   const sceneRT=new RT(1,1,opts),brightRT=new RT(1,1,opts),blurRT=new RT(1,1,opts);
   const quad=new PlaneCtor(2,2),cam=camera; // 全屏四邊形直接使用主相機，避免額外相機在壓縮打包下失效
   const mk=(frag,uniforms)=>{const m=shaderMaterial(uniforms,quadVertex,frag,{depthTest:false,depthWrite:false,fog:false,toneMapped:false});const mesh=new Mesh(quad,m);mesh.frustumCulled=false;const sc=new SceneCtor();sc.add(mesh);return{sc,cam,m};};
   return{cam,sceneRT,brightRT,blurRT,ext:mk(extractFragment,{tDiffuse:{value:null},threshold:{value:bloomThreshold}}),blurH:mk(blurFragment,{tDiffuse:{value:null},dir:{value:V(1/512,0)}}),blurV:mk(blurFragment,{tDiffuse:{value:null},dir:{value:V(0,1/512)}}),comp:mk(composeFragment,{tDiffuse:{value:null},tBloom:{value:null},strength:{value:.2},vignette:{value:.12},warmth:{value:.3},y2k:{value:y2k?1:0},time:{value:0},res:{value:new Float32Array([1,1])},scan:{value:.07},aberration:{value:.0055},grain:{value:.012},holo:{value:.18},cityMode:{value:city?1:0},themeMode:{value:0},themeType:{value:0},contrast:{value:contrast}})};
  }
  function resizePost(){
   if(!post)return;const canvas=renderer.domElement,w=canvas.clientWidth||canvas.width||1,h=canvas.clientHeight||canvas.height||1,dpr=Math.min(renderer.getPixelRatio?renderer.getPixelRatio():1,1);
   const pw=Math.max(2,Math.floor(w*dpr)),ph=Math.max(2,Math.floor(h*dpr)),key=pw+'x'+ph;if(key===lastSize)return;lastSize=key;if(post.comp.m.atmUniforms.res){post.comp.m.atmUniforms.res.value[0]=pw;post.comp.m.atmUniforms.res.value[1]=ph;}
   post.sceneRT.setSize(pw,ph);post.brightRT.setSize(Math.max(2,Math.floor(pw/6)),Math.max(2,Math.floor(ph/6)));post.blurRT.setSize(Math.max(2,Math.floor(pw/6)),Math.max(2,Math.floor(ph/6)));
   post.blurH.m.atmUniforms.dir.value.set(1/Math.max(2,Math.floor(pw/6)),0);post.blurV.m.atmUniforms.dir.value.set(0,1/Math.max(2,Math.floor(ph/6)));
  }
  function renderPost(){
   if(!post)return;resizePost();const now=(performance.now()*.001)%1000;if(sky&&sky.material.atmUniforms.y2kTime)sky.material.atmUniforms.y2kTime.value=now;if(sky&&sky.material.atmUniforms.cityTime)sky.material.atmUniforms.cityTime.value=now;if(post.comp.m.atmUniforms.time)post.comp.m.atmUniforms.time.value=now;
   if(backdrop&&backdrop.visible){
    const cf=new Vector3();camera.getWorldDirection(cf);
    const rt=new Vector3().crossVectors(cf,new Vector3(0,1,0)).normalize();
    const up=new Vector3().crossVectors(rt,cf).normalize();
    const dist=Math.min(120,(camera.far||180)*.75),vh=dist*Math.tan((camera.fov||50)*Math.PI/360),hw=vh*(camera.aspect||1.4);
    backdrop.position.copy(camera.position).addScaledVector(cf,dist).addScaledVector(rt,-hw*.46).addScaledVector(up,vh*.62);
    backdrop.quaternion.copy(camera.quaternion);backdrop.scale.set(hw*.92,vh*.96,1);
    backdrop.material.atmUniforms.uTime.value=now;
   }
   const old=renderer.getRenderTarget();renderer.setRenderTarget(post.sceneRT);renderer.clear();renderer.render(scene,camera);
   renderer.setRenderTarget(post.brightRT);renderer.clear();post.ext.m.atmUniforms.tDiffuse.value=post.sceneRT.texture;renderer.render(post.ext.sc,post.cam);
   renderer.setRenderTarget(post.blurRT);renderer.clear();post.blurH.m.atmUniforms.tDiffuse.value=post.brightRT.texture;renderer.render(post.blurH.sc,post.cam);
   renderer.setRenderTarget(post.brightRT);renderer.clear();post.blurV.m.atmUniforms.tDiffuse.value=post.blurRT.texture;renderer.render(post.blurV.sc,post.cam);
   renderer.setRenderTarget(old);renderer.clear();post.comp.m.atmUniforms.tDiffuse.value=post.sceneRT.texture;post.comp.m.atmUniforms.tBloom.value=post.brightRT.texture;renderer.render(post.comp.sc,post.cam);
  }
  function update(){
   if(!active||!sky)return;
   const t=s.state||{},p=presets[t.timePreset]||presets.morning,st=styleSky[style]||styleSky.aero,w=weatherMod[t.weatherPreset]||weatherMod.clear;
   const themeOn=theme!=='none',tp=themePalettes[theme]||null,yEff=y2k&&!themeOn?1:0,cEff=city&&!themeOn?1:0;
   const su=sunPosition(),u=sky.material.atmUniforms;
   u.sunPosition.value.copy(su);u.sunSize.value=p.sunScale*(t.timePreset==='night'?.35:1);
   u.rayleigh.value=p.rayleigh;u.turbidity.value=p.turbidity+(w.cloud||0)*3;u.mieCoefficient.value=p.mie*(1+(w.cloud||0)*.8);u.mieDirectionalG.value=p.g;
   u.cloudCover.value=Math.min(.98,Math.max(p.cloud,w.cloud||0,st.cloud||0));u.cloudWarmth.value=p.warm;if(u.y2k){const pal=y2kPalettes[style]||y2kPalettes.aero;u.y2k.value=yEff;u.y2kHorizon.value.set(pal.horizon);u.y2kZenith.value.set(pal.zenith);u.y2kHaze.value.set(pal.haze);u.y2kSun.value.set(pal.sun);u.y2kGrid.value.set(pal.grid);}
   if(u.cityMode){const cp=cityPalettes[t.timePreset]||cityPalettes.morning;u.cityMode.value=cEff;u.cityHorizon.value.set(cp.horizon);u.cityZenith.value.set(cp.zenith);u.citySunTop.value.set(cp.top);u.citySunBot.value.set(cp.bot);u.cityNeon.value.set(cp.neon);}
   if(u.themeMode){
    u.themeMode.value=themeOn?1:0;u.themeType.value=themeOn?THEMES.indexOf(theme):0;
    if(tp){u.themeHorizon.value.set(tp.horizon);u.themeZenith.value.set(tp.zenith);u.themeGround.value.set(tp.ground);u.themeAccent.value.set(tp.accent);u.themeBuilding.value.set(tp.building);}
   }
   if(u.summerMode)u.summerMode.value=summer?1:0;
   if(backdrop){
    const bu=backdrop.material.atmUniforms;
    if(bu.summerMode)bu.summerMode.value=summer?1:0;
    if(tp){bu.uTop.value.set(tp.top);bu.uBot.value.set(tp.bot);bu.uNeon.value.set(tp.neon);bu.uAccent.value.set(tp.accent);bu.uGround.value.set(tp.ground);bu.uBuilding.value.set(tp.building);bu.uTheme.value=THEMES.indexOf(theme);}
    else{const cp=cityPalettes[t.timePreset]||cityPalettes.morning;bu.uTop.value.set(cp.top);bu.uBot.value.set(cp.bot);bu.uNeon.value.set(cp.neon);bu.uBuilding.value.set('#05010f');bu.uAccent.value.set('#ffdba0');bu.uGround.value.set('#6b4526');bu.uTheme.value=0;}
    backdrop.visible=themeOn||!!cEff;
   }
   const fog=targetFog();if(scene.fog){scene.fog.color.copy(fog.color);scene.fog.near=fog.fog?fog.fog.near:18;scene.fog.far=fog.fog?fog.fog.far:62;if(tp&&tp.fog){scene.fog.color.set(tp.fog);scene.fog.near=8;scene.fog.far=theme==='gotham'?30:52;}}
   renderer.toneMappingExposure=p.exposure*(tp?tp.exposure:st.exposure);
   if(post){const cu=post.comp.m.atmUniforms;cu.strength.value=tp?p.glow*tp.glow/.35:p.glow*st.glow/.35*(y2k?.72:1);cu.vignette.value=tp?tp.vignette:p.vignette;cu.warmth.value=p.warm*.3;if(cu.y2k)cu.y2k.value=yEff;if(cu.cityMode)cu.cityMode.value=cEff;
    // 主題本身已自帶調色曲線（西部刻意低對比、哥譚刻意高對比），避免二次疊加。
    if(cu.contrast)cu.contrast.value=themeOn?1.0:(yEff>.5?contrast:1.06);
    if(cu.themeMode){cu.themeMode.value=themeOn?1:0;cu.themeType.value=themeOn?THEMES.indexOf(theme):0;}}
   const key=[t.timePreset,t.weatherPreset,style,theme].join('|');if(key!==lastKey){lastKey=key;applyEnvLight();applyThemeTint(tp);}
  }
  function install(){
   if(active)return;
   backup={fog:scene.fog?scene.fog.clone():null,exposure:renderer.toneMappingExposure};
   root=new Group();root.userData.atmosphereRoot=true;
   sky=makeSky();sky.position.copy(camera.position);root.add(sky);backdrop=makeBackdrop();root.add(backdrop);scene.add(root);
   try{post=makePost();}catch(e){post=null;}
   active=true;update();
  }
  function restore(){
   if(!active)return false;
   clearThemeTint();clearEnvLight();scene.fog=backup.fog;renderer.toneMappingExposure=backup.exposure;
   if(root){scene.remove(root);root.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});}
   if(post){[post.brightRT,post.blurRT,post.sceneRT].forEach(rt=>rt&&rt.dispose());[post.ext,post.blurH,post.blurV,post.comp].forEach(p=>p&&p.m&&p.m.dispose());}
   clearEnvLight();root=null;sky=null;backdrop=null;post=null;active=false;lastSize='';lastKey='';backup=null;theme='none';
   return true;
  }
  function setStyle(id){if(styleSky[id])style=id;if(active)update();}
  function setY2K(on){y2k=!!on;if(active)update();return y2k;}
  function toggleY2K(){return setY2K(!y2k);}
  function setCity(on){city=!!on;if(backdrop)backdrop.visible=city||theme!=='none';if(active)update();return city;}
  function toggleCity(){return setCity(!city);}
  function setTheme(id){theme=THEMES.indexOf(id)>=0?id:'none';if(backdrop)backdrop.visible=city||theme!=='none';if(active)update();return theme;}
  function cycleTheme(){const i=THEMES.indexOf(theme);return setTheme(THEMES[(i+1)%THEMES.length]);}
  function setSummer(on){summer=!!on;if(active)update();return summer;}
  function toggleSummer(){return setSummer(!summer);}
  function setBloomThreshold(v){bloomThreshold=Math.max(0,Math.min(1,Number(v)||0));if(post&&post.ext.m.atmUniforms.threshold)post.ext.m.atmUniforms.threshold.value=bloomThreshold;return bloomThreshold;}
  // 對比曲線強度：1.0 為原樣，可調到 1.35。只在無主題時生效（主題自帶調色）。
  function setContrast(v){contrast=Math.max(.8,Math.min(1.4,Number(v)||1));if(active)update();return contrast;}
  const postDetailDefault={scan:.07,grain:.012,holo:.18,aberration:.0055};
  function setPostDetail(on){
   if(!post)return null;
   const u=post.comp.m.atmUniforms;
   const d=on?{scan:0,grain:0,holo:0,aberration:0}:postDetailDefault;
   for(const k in d)if(u[k])u[k].value=d[k];
   return Object.assign({},d);
  }
  function state(){
   const u=sky?sky.material.atmUniforms:null;
   const bu=backdrop?backdrop.material.atmUniforms:null;
   return{active,style,post:!!post,sky:!!sky,backdrop:!!backdrop,root:!!root,y2k,city,theme,summer,summerUniform:u&&u.summerMode?u.summerMode.value:0,themeTinted,preset:(s.state||{}).timePreset||'morning',size:lastSize,
    exposure:renderer.toneMappingExposure,
    fog:scene.fog?{near:scene.fog.near,far:scene.fog.far,color:scene.fog.color.getHexString()}:null,
    uniforms:u?{sun:[u.sunPosition.value.x,u.sunPosition.value.y,u.sunPosition.value.z],rayleigh:u.rayleigh.value,turbidity:u.turbidity.value,cloud:u.cloudCover.value,warmth:u.cloudWarmth.value}:null,
    y2kUniforms:u&&u.y2k?{enabled:u.y2k.value,horizon:u.y2kHorizon.value.getHexString(),zenith:u.y2kZenith.value.getHexString(),haze:u.y2kHaze.value.getHexString(),sun:u.y2kSun.value.getHexString(),grid:u.y2kGrid.value.getHexString()}:null,
    postY2K:post&&post.comp.m.atmUniforms.y2k?{enabled:post.comp.m.atmUniforms.y2k.value,scan:post.comp.m.atmUniforms.scan.value,aberration:post.comp.m.atmUniforms.aberration.value,grain:post.comp.m.atmUniforms.grain.value,holo:post.comp.m.atmUniforms.holo.value,res:[post.comp.m.atmUniforms.res.value[0],post.comp.m.atmUniforms.res.value[1]]}:null,
    cityUniforms:u&&u.cityMode?{enabled:u.cityMode.value,horizon:u.cityHorizon.value.getHexString(),zenith:u.cityZenith.value.getHexString(),sunTop:u.citySunTop.value.getHexString(),sunBot:u.citySunBot.value.getHexString(),neon:u.cityNeon.value.getHexString()}:null,
    postCity:post&&post.comp.m.atmUniforms.cityMode?{enabled:post.comp.m.atmUniforms.cityMode.value}:null,
    themeUniforms:u&&u.themeMode?{enabled:u.themeMode.value,type:u.themeType.value,horizon:u.themeHorizon.value.getHexString(),zenith:u.themeZenith.value.getHexString(),ground:u.themeGround.value.getHexString(),accent:u.themeAccent.value.getHexString(),building:u.themeBuilding.value.getHexString()}:null,
    themeBackdrop:bu?{type:bu.uTheme.value,top:bu.uTop.value.getHexString(),bot:bu.uBot.value.getHexString(),accent:bu.uAccent.value.getHexString(),ground:bu.uGround.value.getHexString(),visible:!!(backdrop&&backdrop.visible)}:null,
    postTheme:post&&post.comp.m.atmUniforms.themeMode?{enabled:post.comp.m.atmUniforms.themeMode.value,type:post.comp.m.atmUniforms.themeType.value}:null,
    bloom:post?post.comp.m.atmUniforms.strength.value:0,bloomThreshold,contrast:post&&post.comp.m.atmUniforms.contrast?post.comp.m.atmUniforms.contrast.value:contrast,contrastSetting:contrast,vignette:post?post.comp.m.atmUniforms.vignette.value:0};
  }
  return{install,restore,update,render:renderPost,setStyle,setY2K,toggleY2K,setCity,toggleCity,setTheme,cycleTheme,setSummer,toggleSummer,setBloomThreshold,setPostDetail,setContrast,state,get active(){return active;}};
 }
 window.JingjuAtmosphere={create};
})();
