(function(){
 'use strict';
 // 掃描級寫實管線：glTF 2.0 / GLB 的解析與回寫，加上程序化 IBL 環境光。
 //
 // 為什麼要有這條管線：先前的「寫實」只到「程序化貼圖 + 法線 + 粗糙度」，
 // 材質缺少真實的環境反射（IBL），金屬與玻璃永遠像塑膠；
 // 而且外部掃描資產（.glb）沒有入口。這個模組補上這兩件事：
 //   ① parse/build：讀寫 GLB 2.0（POSITION/NORMAL/TEXCOORD_0/indices、
 //      PBR 金屬粗糙度、baseColor/normal 內嵌貼圖、節點 TRS 階層）
 //   ② makeEnvironment：程序化等距柱狀全景（天光＋太陽＋地面反彈）當 IBL
 //   ③ roundtrip：把場景內的網格匯出成 GLB 再讀回來，證明管線可用、
 //      也代表「換上真實掃描資產」只需把 base64 丟進 load()
 //
 // 全部離線、零外部請求（貼圖用 canvas.toBlob 產生，不走網路）。
 function create(opts){
  const s=opts&&opts.studio;
  if(!s||!s.scene)return null;
  const scene=s.scene;
  const G={Mesh:null,Mat:null,Geo:null,Attr:null,Tex:null,Group:null,Matrix4:null};
  scene.traverse(o=>{
   if(!G.Mesh&&o.isMesh)G.Mesh=o.constructor;
   if(!G.Mat&&o.isMesh&&o.material&&!Array.isArray(o.material))G.Mat=o.material.constructor;
   if(!G.Geo&&o.geometry)G.Geo=o.geometry.constructor;
   if(!G.Attr&&o.geometry&&o.geometry.attributes&&o.geometry.attributes.position)G.Attr=o.geometry.attributes.position.constructor;
   if(!G.Tex&&o.material&&(o.material.map||o.material.normalMap))G.Tex=(o.material.map||o.material.normalMap).constructor;
  });
  if(s.house&&s.house.root)G.Group=s.house.root.constructor;
  if(!G.Group)scene.traverse(o=>{if(!G.Group&&o.isGroup)G.Group=o.constructor;});
  if(G.Group)G.Matrix4=new G.Group().matrix.constructor;
  if(!G.Mesh||!G.Mat||!G.Geo||!G.Attr||!G.Group||!G.Matrix4)return null;
  // Vector2 無法直接取得建構子，從材質的 normalScale 偷一個（只做一次）。
  let V2=null;
  try{V2=new G.Mat({}).normalScale.constructor;}catch(e){V2=null;}

  const CT={5120:['Int8',1],5121:['Uint8',1],5122:['Int16',2],5123:['Uint16',2],5125:['Uint32',4],5126:['Float32',4]};
  const TYPED={Int8:typeof Int8Array!=='undefined'?Int8Array:null,Uint8:Uint8Array,Int16:Int16Array,Uint16:Uint16Array,Uint32:Uint32Array,Float32:Float32Array};
  const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};
  const GLB_MAGIC=0x46546C67,CHUNK_JSON=0x4E4F534A,CHUNK_BIN=0x004E4942;

  function b64ToArrayBuffer(b64){
   const clean=String(b64).replace(/^data:[^,]*,/,'').replace(/\s+/g,'');
   const bin=atob(clean);
   const u8=new Uint8Array(bin.length);
   for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
   return u8.buffer;
  }
  function arrayBufferToB64(buf){
   const u8=new Uint8Array(buf);
   let str='';
   const CH=0x8000;
   for(let i=0;i<u8.length;i+=CH)str+=String.fromCharCode.apply(null,u8.subarray(i,i+CH));
   return btoa(str);
  }

  // ---------- 解析 ----------
  function readGLB(buf){
   const dv=new DataView(buf);
   if(buf.byteLength<12)throw new Error('GLB 太短');
   if(dv.getUint32(0,true)!==GLB_MAGIC)throw new Error('不是 GLB（magic 不符）');
   const version=dv.getUint32(4,true);
   const total=Math.min(dv.getUint32(8,true),buf.byteLength);
   let off=12,json=null,bin=null;
   while(off+8<=total){
    const len=dv.getUint32(off,true),type=dv.getUint32(off+4,true),start=off+8;
    if(type===CHUNK_JSON)json=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,start,len)));
    else if(type===CHUNK_BIN)bin=buf.slice(start,start+len);
    if(len<=0)break;
    off=start+len;   // GLB 規格保證 chunk 已對齊 4 bytes
   }
   if(!json)throw new Error('GLB 缺少 JSON chunk');
   return{json,bin,version};
  }

  function makeAccessorReader(gltf,bin){
   return function readAccessor(idx){
    const a=gltf.accessors[idx];
    if(!a)throw new Error('accessor 不存在: '+idx);
    const comp=CT[a.componentType];
    if(!comp)throw new Error('未知 componentType: '+a.componentType);
    const Arr=TYPED[comp[0]],bytes=comp[1],n=NC[a.type]||1;
    const bv=gltf.bufferViews[a.bufferView]||{};
    const base=(bv.byteOffset||0)+(a.byteOffset||0);
    const stride=bv.byteStride&&bv.byteStride>0?bv.byteStride:n*bytes;
    const out=new Arr(a.count*n);
    const dv=new DataView(bin);
    for(let k=0;k<a.count;k++){
     const off=base+k*stride;
     for(let j=0;j<n;j++){
      const p=off+j*bytes;
      let v=0;
      switch(a.componentType){
       case 5126:v=dv.getFloat32(p,true);break;
       case 5125:v=dv.getUint32(p,true);break;
       case 5123:v=dv.getUint16(p,true);break;
       case 5122:v=dv.getInt16(p,true);break;
       case 5121:v=dv.getUint8(p);break;
       case 5120:v=dv.getInt8(p);break;
      }
      out[k*n+j]=v;
     }
    }
    return out;
   };
  }

  async function decodeImage(gltf,bin,imgIdx){
   const img=gltf.images&&gltf.images[imgIdx];
   if(!img||!G.Tex)return null;
   let bytes=null,mime=img.mimeType||'image/png';
   if(img.bufferView!=null){
    const bv=gltf.bufferViews[img.bufferView];
    const start=bv.byteOffset||0;
    bytes=bin.slice(start,start+bv.byteLength);
   }else if(img.uri&&img.uri.startsWith('data:')){
    const m=img.uri.match(/^data:([^;]+);base64,(.*)$/);
    if(m){mime=m[1];bytes=b64ToArrayBuffer(m[2]);}
   }
   if(!bytes)return null;
   const blob=new Blob([bytes],{type:mime});
   let source=null;
   try{
    if(typeof createImageBitmap==='function')source=await createImageBitmap(blob);
   }catch(e){source=null;}
   if(!source){
    source=await new Promise(res=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src=URL.createObjectURL(blob);});
   }
   if(!source)return null;
   const t=new G.Tex();
   t.image=source;
   t.flipY=false;
   t.needsUpdate=true;
   try{t.colorSpace='srgb';}catch(e){}
   return t;
  }

  async function parse(src){
   const buf=typeof src==='string'?b64ToArrayBuffer(src):src;
   const{json:gltf,bin,version}=readGLB(buf);
   const binBuf=bin||new ArrayBuffer(0);
   const read=makeAccessorReader(gltf,binBuf);
   const texCache=new Map(),matCache=new Map();
   const stats={meshes:0,primitives:0,vertices:0,triangles:0,materials:0,textures:0,version,bytes:buf.byteLength};

   async function material(idx){
    if(idx==null)return new G.Mat({color:0xcccccc});
    if(matCache.has(idx))return matCache.get(idx);
    const md=(gltf.materials||[])[idx]||{};
    const pbr=md.pbrMetallicRoughness||{};
    const o={color:0xffffff,metalness:pbr.metallicFactor!=null?pbr.metallicFactor:1,
             roughness:pbr.roughnessFactor!=null?pbr.roughnessFactor:1};
    const mat=new G.Mat(o);
    if(pbr.baseColorFactor){mat.color.setRGB(pbr.baseColorFactor[0],pbr.baseColorFactor[1],pbr.baseColorFactor[2]);}
    if(pbr.baseColorTexture&&pbr.baseColorTexture.index!=null){
     const ti=pbr.baseColorTexture.index;
     if(!texCache.has(ti)){
      const tx=(gltf.textures||[])[ti]||{};
      texCache.set(ti,tx.source!=null?await decodeImage(gltf,binBuf,tx.source):null);
     }
     const t=texCache.get(ti);
     if(t){mat.map=t;stats.textures++;}
    }
    if(md.normalTexture&&md.normalTexture.index!=null){
     const ti=md.normalTexture.index;
     if(!texCache.has('n'+ti)){
      const tx=(gltf.textures||[])[ti]||{};
      const nt=tx.source!=null?await decodeImage(gltf,binBuf,tx.source):null;
      if(nt){try{nt.colorSpace='';}catch(e){}}
      texCache.set('n'+ti,nt);
     }
     const nt=texCache.get('n'+ti);
     if(nt){mat.normalMap=nt;const sc=md.normalTexture.scale!=null?md.normalTexture.scale:1;if(V2)mat.normalScale=new V2(sc,sc);}
    }
    if(md.emissiveFactor){
     if(mat.emissive)mat.emissive.setRGB(md.emissiveFactor[0],md.emissiveFactor[1],md.emissiveFactor[2]);
     if(Number.isFinite(mat.emissiveIntensity))mat.emissiveIntensity=1;
    }
    if(md.alphaMode==='BLEND'||md.alphaMode==='MASK'){
     mat.transparent=md.alphaMode==='BLEND';
     if(md.alphaMode==='MASK'&&Number.isFinite(mat.alphaTest))mat.alphaTest=md.alphaTest!=null?md.alphaTest:.5;
    }
    mat.name=md.name||('mat'+idx);
    stats.materials++;
    matCache.set(idx,mat);
    return mat;
   }

   async function primitive(p){
    const geo=new G.Geo();
    const attrs=p.attributes||{};
    if(attrs.POSITION!=null){
     const pos=read(attrs.POSITION);
     geo.setAttribute('position',new G.Attr(pos,3));
     stats.vertices+=pos.length/3;
    }
    if(attrs.NORMAL!=null)geo.setAttribute('normal',new G.Attr(read(attrs.NORMAL),3));
    if(attrs.TEXCOORD_0!=null)geo.setAttribute('uv',new G.Attr(read(attrs.TEXCOORD_0),2));
    if(p.indices!=null){
     const idx=read(p.indices);
     geo.setIndex(Array.prototype.slice.call(idx));
     stats.triangles+=idx.length/3;
    }else if(attrs.POSITION!=null){
     const n=geo.attributes.position.count;
     stats.triangles+=n/3;
     const arr=new Array(n);for(let i=0;i<n;i++)arr[i]=i;geo.setIndex(arr);
    }
    if(!attrs.NORMAL&&geo.computeVertexNormals)geo.computeVertexNormals();
    const mat=await material(p.material);
    const mesh=new G.Mesh(geo,mat);
    mesh.castShadow=true;mesh.receiveShadow=true;
    stats.primitives++;
    return mesh;
   }

   async function node(idx){
    const nd=(gltf.nodes||[])[idx]||{};
    const o=new G.Group();
    if(nd.name)o.name=nd.name;
    if(nd.matrix)o.applyMatrix4(new G.Matrix4().fromArray(nd.matrix));
    else{
     if(nd.translation)o.position.fromArray(nd.translation);
     if(nd.rotation)o.quaternion.fromArray(nd.rotation);
     if(nd.scale)o.scale.fromArray(nd.scale);
    }
    if(nd.mesh!=null){
     const md=(gltf.meshes||[])[nd.mesh];
     if(md&&md.primitives){
      stats.meshes++;
      for(const p of md.primitives)o.add(await primitive(p));
     }
    }
    for(const c of nd.children||[])o.add(await node(c));
    return o;
   }

   const root=new G.Group();
   root.name='gltf-root';
   const sc0=(gltf.scenes||[])[gltf.scene||0]||{nodes:[]};
   for(const n of sc0.nodes||[])root.add(await node(n));
   return{root,stats,gltf:gltf};
  }

  // ---------- 回寫 ----------
  function canvasOf(tex){
   const img=tex&&tex.image;
   if(!img)return null;
   if(img.toBlob)return img;                                    // HTMLCanvasElement
   if(img.getContext&&img.getContext('2d'))return img;           // OffscreenCanvas
   if(img.source&&img.source.toBlob)return img.source;           // CanvasTexture 內部
   return null;
  }
  function canvasToPng(canvas){
   return new Promise(res=>{
    if(!canvas.toBlob)return res(null);
    try{canvas.toBlob(b=>{if(!b)return res(null);const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=()=>res(null);fr.readAsArrayBuffer(b);},'image/png');}
    catch(e){res(null);}
   });
  }

  async function build(root,opt){
   const o=opt||{};
   root.updateMatrixWorld(true);
   const binParts=[];let binLen=0;
   const bufferViews=[],accessors=[],meshes=[],materials=[],nodes=[],images=[],textures=[],samplers=[];
   const matIndex=new Map();

   function pushBytes(u8){
    while(binLen%4){binParts.push(new Uint8Array([0]));binLen++;}
    const off=binLen;
    binParts.push(u8);binLen+=u8.length;
    return off;
   }
   function pushAccessor(typedArr,type,target){
    const u8=new Uint8Array(typedArr.buffer,typedArr.byteOffset,typedArr.byteLength);
    const off=pushBytes(u8);
    bufferViews.push({buffer:0,byteOffset:off,byteLength:u8.length,target:target});
    const compType=typedArr instanceof Float32Array?5126:typedArr instanceof Uint32Array?5125:typedArr instanceof Uint16Array?5123:5121;
    accessors.push({bufferView:bufferViews.length-1,componentType:compType,count:typedArr.length/(NC[type]||1),type});
    return accessors.length-1;
   }

   const list=[];
   root.traverse(m=>{if(m.isMesh&&m.geometry&&m.geometry.attributes&&m.geometry.attributes.position)list.push(m);});

   for(const m of list){
    const geo=m.geometry,mat=Array.isArray(m.material)?m.material[0]:m.material;
    const pa=geo.attributes.position,na=geo.attributes.normal,ua=geo.attributes.uv;
    const mw=m.matrixWorld,e=mw.elements;
    const pos=new Float32Array(pa.count*3),nor=new Float32Array(pa.count*3),uv=new Float32Array(pa.count*2);
    for(let i=0;i<pa.count;i++){
     const x=pa.getX(i),y=pa.getY(i),z=pa.getZ(i);
     pos[i*3]=e[0]*x+e[4]*y+e[8]*z+e[12];
     pos[i*3+1]=e[1]*x+e[5]*y+e[9]*z+e[13];
     pos[i*3+2]=e[2]*x+e[6]*y+e[10]*z+e[14];
     // 法線：用矩陣的上 3×3（此管線的資產皆為等比例縮放）
     if(na){
      const nx=na.getX(i),ny=na.getY(i),nz=na.getZ(i);
      let tx=e[0]*nx+e[4]*ny+e[8]*nz,ty=e[1]*nx+e[5]*ny+e[9]*nz,tz=e[2]*nx+e[6]*ny+e[10]*nz;
      const len=Math.hypot(tx,ty,tz)||1;
      nor[i*3]=tx/len;nor[i*3+1]=ty/len;nor[i*3+2]=tz/len;
     }
     uv[i*2]=ua?ua.getX(i):0;uv[i*2+1]=ua?ua.getY(i):0;
    }
    const attributes={POSITION:pushAccessor(pos,'VEC3',34962)};
    if(na)attributes.NORMAL=pushAccessor(nor,'VEC3',34962);
    if(ua)attributes.TEXCOORD_0=pushAccessor(uv,'VEC2',34962);
    let indices;
    if(geo.index){
     const n=geo.index.count;
     const arr=n>65535?new Uint32Array(n):new Uint16Array(n);
     for(let i=0;i<n;i++)arr[i]=geo.index.getX(i);
     indices=pushAccessor(arr,'SCALAR',34963);
    }else{
     const n=pa.count;const arr=n>65535?new Uint32Array(n):new Uint16Array(n);
     for(let i=0;i<n;i++)arr[i]=i;
     indices=pushAccessor(arr,'SCALAR',34963);
    }
    // 材質（含內嵌貼圖）
    let mi=-1;
    if(mat){
     const key=mat.uuid;
     if(matIndex.has(key))mi=matIndex.get(key);
     else{
      const pbr={baseColorFactor:[mat.color?mat.color.r:1,mat.color?mat.color.g:1,mat.color?mat.color.b:1,1],
       metallicFactor:Number.isFinite(mat.metalness)?mat.metalness:0,
       roughnessFactor:Number.isFinite(mat.roughness)?mat.roughness:1};
      const md={name:mat.name||('mat'+materials.length),pbrMetallicRoughness:pbr};
      const addTex=async(tex,isNormal)=>{
       const cv=canvasOf(tex);
       if(!cv)return null;
       const png=await canvasToPng(cv);
       if(!png)return null;
       const off=pushBytes(new Uint8Array(png));
       bufferViews.push({buffer:0,byteOffset:off,byteLength:png.byteLength});
       images.push({bufferView:bufferViews.length-1,mimeType:'image/png'});
       const rep=tex.repeat?[tex.repeat.x,tex.repeat.y]:[1,1];
       samplers.push({wrapS:10497,wrapT:10497,magFilter:9729,minFilter:9987});
       textures.push({sampler:samplers.length-1,source:images.length-1});
       return{index:textures.length-1,repeat:rep,isNormal:!!isNormal};
      };
      const bt=mat.map?await addTex(mat.map,false):null;
      if(bt)pbr.baseColorTexture={index:bt.index};
      if(mat.normalMap){
       const nt=await addTex(mat.normalMap,true);
       if(nt){md.normalTexture={index:nt.index};if(mat.normalScale)md.normalTexture.scale=mat.normalScale.x;}
      }
      if(mat.emissive&&(mat.emissive.r+mat.emissive.g+mat.emissive.b)>1e-4&&mat.emissiveIntensity>.02)
       md.emissiveFactor=[mat.emissive.r,mat.emissive.g,mat.emissive.b];
      if(mat.transparent)md.alphaMode='BLEND';
      materials.push(md);mi=materials.length-1;matIndex.set(key,mi);
     }
    }
    meshes.push({primitives:[{attributes,indices,material:mi>=0?mi:undefined,mode:4}]});
    nodes.push({name:m.name||('mesh'+nodes.length),mesh:meshes.length-1});
   }

   const gltf={asset:{version:'2.0',generator:'境居任務所 GLTF 管線'},
    scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,materials,
    accessors,bufferViews};
   if(images.length)gltf.images=images;
   if(textures.length)gltf.textures=textures;
   if(samplers.length)gltf.samplers=samplers;

   // 組 BIN
   while(binLen%4){binParts.push(new Uint8Array([0]));binLen++;}
   const bin=new Uint8Array(binLen);
   let p=0;for(const part of binParts){bin.set(part,p);p+=part.length;}
   if(binLen)gltf.buffers=[{byteLength:binLen}];

   // 組 GLB
   const jsonStr=JSON.stringify(gltf);
   const enc=new TextEncoder().encode(jsonStr);
   const jsonPad=(4-(enc.length%4))%4;
   const jsonLen=enc.length+jsonPad;
   const binPad=(4-(bin.length%4))%4;
   const binLenP=bin.length+binPad;
   const total=12+8+jsonLen+(binLen?8+binLenP:0);
   const out=new ArrayBuffer(total);
   const dv=new DataView(out),u8=new Uint8Array(out);
   dv.setUint32(0,GLB_MAGIC,true);dv.setUint32(4,2,true);dv.setUint32(8,total,true);
   dv.setUint32(12,jsonLen,true);dv.setUint32(16,CHUNK_JSON,true);
   u8.set(enc,20);for(let i=0;i<jsonPad;i++)u8[20+enc.length+i]=0x20;
   let off=20+jsonLen;
   if(binLen){
    dv.setUint32(off,binLenP,true);dv.setUint32(off+4,CHUNK_BIN,true);
    u8.set(bin,off+8);off+=8+binLenP;
   }
   return{glb:out,json:gltf,stats:{meshes:nodes.length,primitives:nodes.length,
    vertices:accessors.filter(a=>a.type==='VEC3').reduce((n,a)=>n+a.count,0),
    materials:materials.length,textures:textures.length,bytes:total}};
  }

  // ---------- IBL：程序化等距柱狀全景 ----------
  let envTex=null;
  function makeEnvironment(cfg){
   if(!G.Tex)return null;
   const c=Object.assign({zenith:'#8fb4c4',horizon:'#F1E3C7',ground:'#B7B1A4',floor:'#23383A',sun:'#fff4d8',size:1024},cfg||{});
   const w=c.size,h=Math.max(2,Math.floor(w/2));
   const cv=document.createElement('canvas');cv.width=w;cv.height=h;
   const g=cv.getContext('2d');
   // 上半：天頂→地平線；下半：地面→底
   const sky=g.createLinearGradient(0,0,0,h*0.5);
   sky.addColorStop(0,c.zenith);sky.addColorStop(.72,'#d9dfd8');sky.addColorStop(1,c.horizon);
   g.fillStyle=sky;g.fillRect(0,0,w,h*0.5);
   const gd=g.createLinearGradient(0,h*0.5,0,h);
   gd.addColorStop(0,c.ground);gd.addColorStop(.55,c.ground);gd.addColorStop(1,c.floor);
   g.fillStyle=gd;g.fillRect(0,h*0.5,w,h*0.5);
   // 太陽：位置對應主光方向（方位 40°、仰角 52°），帶柔和光暈
   const sx=w*(.5+.62*Math.sin(2.4)*.5),sy=h*(.5-.5*Math.cos(.72));
   const glow=g.createRadialGradient(sx,sy,0,sx,sy,w*.16);
   glow.addColorStop(0,'rgba(255,246,224,.95)');
   glow.addColorStop(.28,'rgba(255,236,196,.42)');
   glow.addColorStop(1,'rgba(255,232,188,0)');
   g.fillStyle=glow;g.beginPath();g.arc(sx,sy,w*.16,0,7);g.fill();
   // 幾層薄雲：只為讓粗糙面的反射有東西可反，不是寫實雲層
   for(let i=0;i<26;i++){
    const cx=Math.random()*w,cy=h*(.10+Math.random()*.34),r=w*(.02+Math.random()*.05);
    const cl=g.createRadialGradient(cx,cy,0,cx,cy,r);
    cl.addColorStop(0,'rgba(255,255,255,.20)');cl.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=cl;g.beginPath();g.ellipse(cx,cy,r*2.2,r*.7,0,0,7);g.fill();
   }
   const t=new G.Tex(cv);
   try{t.mapping=303;}catch(e){}          // EquirectangularReflectionMapping
   try{t.colorSpace='srgb';}catch(e){}
   if(t.needsUpdate!==undefined)t.needsUpdate=true;
   envTex=t;
   return t;
  }

  // ---------- 對外 API ----------
  // load() 直接回 Group（最順手的用法：scene.add(await gltf.load(b64))）；
  // 需要三角形數、材質數等統計時用 parse()，它回 {root,stats,gltf}。
  async function load(src){const r=await parse(src);return r.root;}
  async function roundtrip(mesh,opt){
   const built=await build(mesh,opt);
   const back=await parse(built.glb);
   return{...back,glb:built.glb,built:built.stats,base64:arrayBufferToB64(built.glb)};
  }
  function state(){
   return{available:true,env:!!envTex,envMapping:envTex?envTex.mapping:null,
    api:['parse','load','build','roundtrip','makeEnvironment','base64','state']};
  }
  return{parse,load,build,roundtrip,makeEnvironment,base64:{encode:arrayBufferToB64,decode:b64ToArrayBuffer},state,
   get envTexture(){return envTex;}};
 }
 window.JingjuGLTF={create};

 function boot(){
  const g=window.__game;
  if(!g||!window.__studio||!window.__studio.scene){setTimeout(boot,60);return;}
  if(g.gltf)return;
  const inst=create({studio:window.__studio});
  if(!inst){setTimeout(boot,200);return;}
  g.gltf=inst;
 }
 setTimeout(boot,0);
})();
