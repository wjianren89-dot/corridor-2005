/* ============================================================================
 * game-maze-online.js — 《長廊 · 2005》10 人聯機客戶端
 *
 * 渲染與網路分層：
 *   - 服務端權威：位置 / 朝向 / 電量 / 手電 / 怪物 / 閘箱 / 物資 / 出口判定
 *   - 客戶端只發 input(10B@20Hz) 與低頻事件，快照走 3 幀 Vault 插值（100ms 緩衝）
 *   - 本機手電 = 2 盞真 SpotLight；遠端玩家 = 假光錐（additive mesh，0 真光源）
 *     這是為了守住「固定 3 盞 PointLight」的著色器鐵律（技術側 R1）
 *
 * The Corridor 風格移植（ammaarreshi/argon-games · the-corridor，僅借思路與參數）：
 *   1. 體積光錐：CylinderGeometry + Fresnel / axialFade / shaftNoise shader，AdditiveBlending
 *   2. 35mm 分級：chromaticAberration / filmGrain / scanline / vignette / redHell 五組參數
 *   3. 6 片撕碎照片：改造成「每人拾磁帶得 1 片、3m 內可見隊友那片」的聯機拼合
 *   4. 5 種變異走廊：everPowered 推進 LOOP 01..05，全房同步後處理 + 時間碼 + 場景道具
 * ==========================================================================*/
(function () {
  'use strict';
  var MZ = window.MZ, THREE = window.THREE;
  if (!MZ || !THREE) { document.body.innerHTML = '<p style="color:#fff;padding:40px">共享層或 Three.js 未載入</p>'; return; }
  var F = MZ.F, Q = function (s) { return document.querySelector(s); };
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- 狀態 ---------------- */
  var S = {
    phase: 'lobby', ws: null, id: 0, code: '', name: '勘查員', host: false,
    world: null, seed: 0, tier: 10, players: new Map(), monsters: new Map(),
    vault: new MZ.Vault(3), renderTime: 0, lastSnapAt: 0,
    px: 0, pz: 0, yaw: 0, predX: 0, predZ: 0,
    dragLook: false, dragCX: 0, dragCY: 0,   // 按住左鍵拖曳轉視角（Pointer Lock 失敗兜底）
    keys: {}, holding: false, rescueTarget: null, flashWanted: true,
    loopId: -1, loopFrozen: false, photos: [], mates: new Map(), clues: [],
    lastScareAt: 0, lastBubbleAt: 0, downedIds: new Set(),
    poweredZones: 0, everPowered: 0, doorMissing: 0,
  };

  /* ---------------- WebAudio（零音檔，全部合成） ---------------- */
  var AU = (function () {
    var ctx = null;
    function ac() { if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } } return ctx; }
    function tone(freq, dur, type, vol, slide) {
      var c = ac(); if (!c) return;
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, c.currentTime);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, c.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.06, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + dur + 0.02);
    }
    function noise(dur, vol, hp) {
      var c = ac(); if (!c) return;
      var n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      src.buffer = b; f.type = 'highpass'; f.frequency.value = hp || 1800;
      g.gain.value = vol || 0.08; src.connect(f); f.connect(g); g.connect(c.destination); src.start();
    }
    return {
      unlock: function () { ac(); },
      hum: function () { tone(95, 1.4, 'square', 0.045, 88); tone(190, 1.2, 'sawtooth', 0.018); },
      trip: function () { tone(220, 0.28, 'square', 0.09, 55); noise(0.22, 0.06, 900); },
      tape: function () { tone(420, 0.18, 'triangle', 0.05, 300); noise(0.4, 0.03, 2600); },
      bell: function () { tone(480, 0.35, 'sine', 0.06); tone(620, 0.35, 'sine', 0.05); },
      scare: function () { noise(0.32, 0.16, 2200); tone(3100, 0.3, 'sawtooth', 0.09, 700); },
      step: function () { noise(0.07, 0.018, 320); },
    };
  })();

  /* ---------------- Canvas 紋理 ---------------- */
  function cvTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  var _concrete = null;
  function texConcrete() {
    if (_concrete) return _concrete;          // 重開房間時復用，不重複建紋理
    _concrete = cvTex(256, 256, function (g, w, h) {
      g.fillStyle = '#4a4a45'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 2600; i++) {
        var v = 55 + Math.random() * 60;
        g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v - 4) + ',' + (0.05 + Math.random() * 0.22) + ')';
        g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
      }
      for (var j = 0; j < 9; j++) {
        g.strokeStyle = 'rgba(20,20,18,.16)'; g.lineWidth = 1;
        g.beginPath(); var x = Math.random() * w, y = Math.random() * h;
        g.moveTo(x, y);
        for (var k = 0; k < 5; k++) { x += (Math.random() - 0.5) * 40; y += Math.random() * 26; g.lineTo(x, y); }
        g.stroke();
      }
      g.fillStyle = 'rgba(20,22,18,.22)';
      for (var m = 0; m < 24; m++) g.fillRect(0, (m * 11 + Math.random() * 5) | 0, w, 1);
    });
    return _concrete;
  }
  function texPoster(txt) {
    return cvTex(200, 300, function (g, w, h) {
      g.fillStyle = '#c9c1a4'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#7a2b1e'; g.fillRect(10, 10, w - 20, 54);
      g.fillStyle = '#f0e6c8'; g.font = 'bold 21px sans-serif'; g.textAlign = 'center';
      g.fillText(txt || '千禧年', w / 2, 45);
      g.fillStyle = '#2b2a24'; g.font = '13px monospace';
      for (var i = 0; i < 9; i++) g.fillText('Y2K  ' + (2000 + i) + '  ' + (i * 7 + 3) + '%', w / 2, 92 + i * 20);
      g.strokeStyle = 'rgba(60,50,40,.5)'; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12);
    });
  }
  function texExit() {
    return cvTex(256, 96, function (g, w, h) {
      g.fillStyle = '#0a1a10'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#4fe07a'; g.lineWidth = 3; g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#8dffab'; g.font = 'bold 36px sans-serif'; g.textAlign = 'center';
      g.fillText('安全出口', w / 2, 62);
    });
  }

  /* ---------------- 體積光錐（The Corridor 的 _buildVolumetricCone 精簡移植） ---------------- */
  var CONE_LEN = 5.4;
  function coneGeometry() {
    var geo = new THREE.CylinderGeometry(0.033, 1.48, CONE_LEN, 32, 18, true);
    geo.rotateX(-Math.PI * 0.5);       // 細端在 -Z、粗端在 +Z
    geo.translate(0, 0, CONE_LEN * 0.5); // 頂點移到 (0,0,0)，遠端在 (0,0,+5.4)
    return geo;
  }
  var CONE_VERT = [
    'varying vec2 vUv; varying vec3 vNormalView; varying vec3 vViewPos; varying vec3 vLocalPos;',
    'void main(){ vUv=uv; vLocalPos=position;',
    '  vec4 mv=modelViewMatrix*vec4(position,1.0); vViewPos=-mv.xyz;',
    '  vNormalView=normalize(normalMatrix*normal); gl_Position=projectionMatrix*mv; }'
  ].join('\n');
  var CONE_FRAG = [
    'uniform vec3 uColor; uniform float uOpacity; uniform float uTime;',
    'varying vec2 vUv; varying vec3 vNormalView; varying vec3 vViewPos; varying vec3 vLocalPos;',
    'float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }',
    'float noise2D(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);',
    '  float a=hash21(i),b=hash21(i+vec2(1.,0.)),c=hash21(i+vec2(0.,1.)),d=hash21(i+vec2(1.,1.));',
    '  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }',
    'void main(){',
    '  float axial=clamp(vLocalPos.z/5.4,0.0,1.0);',
    '  float axialFade=smoothstep(0.0,0.028,axial)*pow(1.0-axial,2.05);',
    '  vec3 vd=normalize(vViewPos); float ndotv=abs(dot(normalize(vNormalView),vd));',
    '  float fresnel=pow(ndotv,1.65);',
    '  float angle=atan(vLocalPos.y,vLocalPos.x);',
    '  float shaft=noise2D(vec2(angle*3.5+uTime*0.08,axial*2.5-uTime*0.14));',
    '  float dust=0.78+0.34*shaft;',
    '  float bezel=exp(-axial*6.0)*0.42*smoothstep(0.0,0.015,axial);',
    '  float alpha=uOpacity*(axialFade*fresnel*dust+bezel*fresnel);',
    '  if(alpha<0.001) discard;',
    '  gl_FragColor=vec4(uColor,clamp(alpha,0.0,0.78)); }'
  ].join('\n');
  function coneMaterial(color, opacity) {
    return new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uTime: { value: 0 } },
      vertexShader: CONE_VERT, fragmentShader: CONE_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
  }
  var CONE_GEO = null;

  /* ---------------- Three 場景 ---------------- */
  var R = {
    renderer: null, scene: null, camera: null, cone: null, coneMat: null,
    flash: null, flashWide: null, target: null, lampPool: [],
    wallMesh: null, ghostGroup: new Map(), monGroup: new Map(),
    tapeMeshes: new Map(), battMeshes: new Map(), hatchMeshes: [],
    crtScreens: [], floorLamps: [], grain: null, grainCtx: null,
    grainTick: 0, clock: 0,
  };

  function initRenderer() {
    var canvas = $('mz-canvas');
    R.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' });
    R.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    R.renderer.setSize(window.innerWidth, window.innerHeight);
    R.renderer.outputColorSpace = THREE.SRGBColorSpace;
    R.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    R.renderer.toneMappingExposure = 1.0;
    R.scene = new THREE.Scene();
    R.scene.background = new THREE.Color(0x040506);
    R.scene.fog = new THREE.FogExp2(0x050607, 0.072);
    R.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 90);
    R.scene.add(R.camera);
    R.scene.add(new THREE.AmbientLight(0x1b2126, 0.42));
    // 每局重建的東西全放進同一個 Group，清場時一次 clear()，不會誤刪燈池與相機
    R.worldGroup = new THREE.Group();
    R.scene.add(R.worldGroup);

    // 手電：主光錐 + 泛光副燈（單機版實測參數：40 / decay 1.38）
    R.flash = new THREE.SpotLight(0xffe9c6, 40, 34, 0.46, 0.86, 1.38);
    R.flashWide = new THREE.SpotLight(0xdfe4e8, 11, 20, 1.24, 1.0, 1.75);
    R.target = new THREE.Object3D();
    R.scene.add(R.flash, R.flashWide, R.target);
    R.flash.target = R.target; R.flashWide.target = R.target;
    R.camera.add(R.flash, R.flashWide);
    R.flash.position.set(0.12, -0.14, 0); R.flashWide.position.set(-0.1, -0.12, 0);

    // 固定 3 盞 PointLight，逐幀移動，絕不增刪（避免著色器重編譯）
    for (var i = 0; i < 3; i++) {
      var pl = new THREE.PointLight(0xbfe0cc, 0, 6.2, 1.7);
      R.scene.add(pl); R.lampPool.push(pl);
    }

    // 本機體積光錐：掛在相機下，沿 +Z 建構後翻 180° 指向 -Z
    CONE_GEO = coneGeometry();
    R.coneMat = coneMaterial(0xfff1d4, 0.24);
    R.cone = new THREE.Mesh(CONE_GEO, R.coneMat);
    R.cone.rotation.y = Math.PI;
    R.cone.position.set(0.1, -0.14, -0.12);
    R.cone.renderOrder = 10;
    R.camera.add(R.cone);

    // 35mm 顆粒
    R.grain = $('mz-grain'); R.grain.width = 160; R.grain.height = 90;
    R.grainCtx = R.grain.getContext('2d');
    window.addEventListener('resize', function () {
      R.renderer.setSize(window.innerWidth, window.innerHeight);
      R.camera.aspect = window.innerWidth / window.innerHeight; R.camera.updateProjectionMatrix();
    });
  }

  function buildScene(w) {
    // 清掉上一局：只清 worldGroup，燈池／相機／target 全部保留
    R.worldGroup.clear();
    R.ghostGroup.clear(); R.monGroup.clear();
    R.tapeMeshes.clear(); R.battMeshes.clear();
    R.hatchMeshes = []; R.crtScreens = []; R.floorLamps = [];

    var n = w.n, cell = w.cell, H = 3.0, size = n * cell;
    var concrete = texConcrete();

    // 地面 / 天花板
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({ map: concrete, color: 0x6a6a62, roughness: 0.96 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0; R.worldGroup.add(floor);
    var ceil = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({ map: concrete, color: 0x24262a, roughness: 1 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = H; R.worldGroup.add(ceil);

    // 牆：一個 InstancedMesh 裝全部 AABB，1 次 draw call
    var boxes = w.boxes;
    var wallMat = new THREE.MeshStandardMaterial({ map: concrete, color: 0x8a8a80, roughness: 0.94 });
    var inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wallMat, boxes.length);
    var dummy = new THREE.Object3D();
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      dummy.position.set((b.minX + b.maxX) / 2, H / 2, (b.minZ + b.maxZ) / 2);
      dummy.scale.set(Math.max(0.02, b.maxX - b.minX), H, Math.max(0.02, b.maxZ - b.minZ));
      dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true; R.worldGroup.add(inst); R.wallMesh = inst;

    // 閘箱：本體自發光指示件（不加真光源，保住 3 盞池）
    for (var z = 0; z < w.hatches.length; z++) {
      var h = w.hatches[z], hx = MZ.wx(h[0], n, cell), hz = MZ.wz(h[1], n, cell);
      var g = new THREE.Group();
      var body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.12, 0.34),
        new THREE.MeshStandardMaterial({ color: 0x3a3d38, roughness: 0.8, metalness: 0.35 }));
      body.position.y = 1.05; g.add(body);
      var led = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.02),
        new THREE.MeshBasicMaterial({ color: 0x5c4a22 }));
      led.position.set(0, 1.42, 0.18); g.add(led);
      var bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.02),
        new THREE.MeshBasicMaterial({ color: 0xd8492c }));
      bar.position.set(0, 0.78, 0.18); g.add(bar);
      g.position.set(hx, 0, hz); g.userData = { zone: z, led: led, bar: bar };
      R.worldGroup.add(g); R.hatchMeshes.push(g);
    }

    // 磁帶 / 電池
    w.tapes.forEach(function (t, idx) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.17, 0.055),
        new THREE.MeshStandardMaterial({ color: t.fake ? 0x2b2620 : 0x26241e, emissive: 0x2a2318 }));
      m.position.set(MZ.wx(t.cx, n, cell), 1.05, MZ.wz(t.cy, n, cell));
      var strip = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.025, 0.06),
        new THREE.MeshBasicMaterial({ color: t.fake ? 0x7a3a2a : 0xb8432c }));
      strip.position.y = 0.1; m.add(strip);
      R.worldGroup.add(m); R.tapeMeshes.set(t.cx + ',' + t.cy, m); m.userData = { item: t, idx: idx };
    });
    w.batteries.forEach(function (b) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.19, 8),
        new THREE.MeshStandardMaterial({ color: 0x8a7b4e, emissive: 0x2a2318 }));
      m.position.set(MZ.wx(b.cx, n, cell), 0.16, MZ.wz(b.cy, n, cell));
      R.worldGroup.add(m); R.battMeshes.set(b.cx + ',' + b.cy, m);
    });

    // 出口：門框 + 紅縫 + 安全出口燈箱
    var ex = w.exitCell, exx = MZ.wx(ex[0], n, cell), exz = MZ.wz(ex[1], n, cell);
    var exitGroup = new THREE.Group();
    var frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.5, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x2a2c29, roughness: 0.9 }));
    frame.position.y = 1.25; exitGroup.add(frame);
    var slit = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 2.16),
      new THREE.MeshBasicMaterial({ color: 0xd8492c }));
    slit.position.set(0, 1.25, 0.09); exitGroup.add(slit);
    var sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.42),
      new THREE.MeshBasicMaterial({ map: texExit(), transparent: true }));
    sign.position.set(0, 2.72, 0.1); exitGroup.add(sign);
    exitGroup.position.set(exx, 0, exz);
    R.worldGroup.add(exitGroup); R.exitGroup = exitGroup;

    // 5 類線索錨點：CRT 綠光 / 海報 / 不亮的頂燈
    w.anchors.forEach(function (a, idx) {
      var ax = MZ.wx(a.cx, n, cell), az = MZ.wz(a.cy, n, cell);
      if (a.type === 'crt' || idx % 3 === 0) {
        var box = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.54, 0.5),
          new THREE.MeshStandardMaterial({ color: 0x2e312c, roughness: 0.85 }));
        box.position.set(ax, 1.35, az + 1.0); R.worldGroup.add(box);
        var scr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.42),
          new THREE.MeshBasicMaterial({ color: 0x0a1a0c }));
        scr.position.set(ax, 1.35, az + 1.26); R.worldGroup.add(scr);
        R.crtScreens.push(scr);
      } else if (a.type === 'poster') {
        var p = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 1.08),
          new THREE.MeshBasicMaterial({ map: texPoster('別回頭'), side: THREE.DoubleSide }));
        p.position.set(ax + 1.1, 1.65, az); p.rotation.y = -Math.PI / 2; R.worldGroup.add(p);
      } else {
        var lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.16),
          new THREE.MeshBasicMaterial({ color: 0x1c1e1a }));
        lamp.position.set(ax, 2.78, az); R.worldGroup.add(lamp);
        R.floorLamps.push({ mesh: lamp, x: ax, z: az, alive: idx % 2 === 0 });
      }
    });

    // 通電區地燈：自發光面（不是 PointLight），覆蓋 35% 走廊格
    for (var li = 0; li < w.zone.length; li++) {
      if (li % 7 !== 0) continue;
      var lx = li % n, ly = (li / n) | 0;
      if (MZ.degree(w.grid, n, lx, ly) !== 2) continue;
      var d = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.32),
        new THREE.MeshBasicMaterial({ color: 0x2e3a30, transparent: true, opacity: 0.35 }));
      d.rotation.x = -Math.PI / 2;
      d.position.set(MZ.wx(lx, n, cell), 0.02, MZ.wz(ly, n, cell));
      d.userData.zone = w.zone[li]; R.worldGroup.add(d); R.floorLamps.push({ mesh: d, decal: true, zone: w.zone[li] });
    }
  }

  /* 遠端玩家：黑剪影 + 紅眼 + 假光錐（0 真光源） */
  function makeGhost() {
    var g = new THREE.Group();
    var mat = new THREE.MeshBasicMaterial({ color: 0x0a0c0c });
    var torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.0, 0.26), mat);
    torso.position.y = 1.3; g.add(torso);
    var head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 0.25), mat);
    head.position.y = 1.98; g.add(head);
    var eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    eye.position.set(0, 2.0, 0.14); g.add(eye);
    var cm = coneMaterial(0xdfe4e8, 0.10);
    var cone = new THREE.Mesh(CONE_GEO, cm);
    cone.rotation.y = Math.PI; cone.position.set(0, 1.55, 0.05);
    cone.renderOrder = 9; g.add(cone);
    g.userData = { cone: cone, cm: cm };
    return g;
  }
  function makeMonster() {
    var g = new THREE.Group();
    var mat = new THREE.MeshBasicMaterial({ color: 0x050607 });
    var t = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.02, 0.26), mat); t.position.y = 1.32; g.add(t);
    var h = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.25), mat); h.position.y = 1.98; g.add(h);
    for (var s = -1; s <= 1; s += 2) {
      var e = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xff3020 }));
      e.position.set(s * 0.062, 2.02, 0.13); g.add(e);
    }
    return g;
  }

  /* ---------------- 後處理：35mm 顆粒 + 5 循環分級 ---------------- */
  function updateGrain() {
    R.grainTick++;
    if (R.grainTick % 3 !== 0) return;
    var w = R.grain.width, h = R.grain.height, im = R.grainCtx.createImageData(w, h), d = im.data;
    for (var i = 0; i < d.length; i += 4) {
      var v = Math.random() * 255;
      d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
    }
    R.grainCtx.putImageData(im, 0, 0);
  }
  function applyLoop(id) {
    if (id === S.loopId) return;
    S.loopId = id;
    var p = MZ.LOOP_PRESETS[MZ.clamp(id, 0, 4)];
    var root = document.documentElement.style;
    root.setProperty('--grain', p.grain);
    root.setProperty('--scan', p.scanline);
    root.setProperty('--ab', p.aberration);
    root.setProperty('--vig', p.vignette);
    root.setProperty('--red', p.redHell);
    root.setProperty('--exposure', p.exposure);
    root.setProperty('--tint-r', p.tint[0]); root.setProperty('--tint-g', p.tint[1]); root.setProperty('--tint-b', p.tint[2]);
    $('mz-loop').textContent = 'LOOP 0' + (id + 1) + ' / 05 — ' + p.name;
    if (id >= 2 && id !== 3) AU.bell();
    if (id === 4) $('mz-glitch').classList.add('on');
    // 場景側變異：CRT 綠光、頂燈、通電區地燈亮度
    R.crtScreens.forEach(function (s) { s.material.color.setHex(id === 3 ? 0x2a0a06 : id === 2 ? 0x1a3a10 : 0x0e2a12); });
    R.floorLamps.forEach(function (l) {
      if (l.decal) l.mesh.material.opacity = id === 3 ? 0.12 : 0.35;
      else l.mesh.material.color.setHex(id === 3 ? 0x080808 : (l.alive ? 0x3a3d33 : 0x101210));
    });
  }

  /* ---------------- 突臉（0.34s slam，冷卻 1.6s） ---------------- */
  function drawFace(variant) {
    var c = $('mz-face-c'), g = c.getContext('2d'), W = c.width, H = c.height;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    var face = document.createElement('canvas'); face.width = 80; face.height = 80;
    var f = face.getContext('2d');
    f.fillStyle = '#000'; f.fillRect(0, 0, 80, 80);
    f.fillStyle = variant === 1 ? '#c9c3ae' : '#b8b4a6';
    f.beginPath(); f.ellipse(40, 40, 22, 30, 0, 0, Math.PI * 2); f.fill();
    f.fillStyle = '#050505';
    if (variant === 2) {
      [[29, 33], [40, 29], [51, 33]].forEach(function (p) { f.beginPath(); f.arc(p[0], p[1], 5.2, 0, 7); f.fill(); });
      f.beginPath(); f.ellipse(40, 51, 5, 8, 0, 0, 7); f.fill();
    } else {
      [[29, 35], [51, 35]].forEach(function (p) {
        f.beginPath(); f.arc(p[0], p[1], 8, 0, 7); f.fill();
        f.fillStyle = variant === 0 ? '#e8e2d0' : '#1a1a16';
        f.beginPath(); f.arc(p[0], p[1], 2.4, 0, 7); f.fill(); f.fillStyle = '#050505';
      });
    }
    f.strokeStyle = '#080808'; f.lineWidth = 2.4;
    if (variant === 1) {
      f.beginPath(); f.moveTo(12, 54); f.quadraticCurveTo(40, 84, 68, 53); f.stroke();
      f.fillStyle = '#ddd8c6';
      for (var t = 0; t < 11; t++) f.fillRect(20 + t * 3.8, 58 + Math.sin(t) * 2, 3, 6);
    } else {
      f.beginPath(); f.moveTo(30, 60); f.lineTo(50, 60); f.stroke();
    }
    // 3 倍整數放大置中，徑向挖邊
    var sc = 2.7, fw = 80 * sc, dx = (W - fw) / 2, dy = 92 - 45 * sc;
    g.drawImage(face, dx, dy, fw, fw);
    var grd = g.createRadialGradient(W / 2, H / 2, 46, W / 2, H / 2, 170);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(0.62, 'rgba(0,0,0,.15)'); grd.addColorStop(1, '#000');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
  }
  function scare(variant) {
    var t = performance.now();
    if (t - S.lastScareAt < 1600) return;
    S.lastScareAt = t;
    drawFace(variant || 0);
    var el = $('mz-face');
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    AU.scare();
    setTimeout(function () { el.classList.remove('on'); }, 360);
  }

  /* ---------------- 大廳 / 連線 ---------------- */
  function lobbyMsg(s, bad) { $('mz-lobby-msg').textContent = s; $('mz-lobby-msg').style.color = bad ? '#c98a6c' : '#8fbf98'; }
  function wsURL(code, name) {
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return proto + '//' + location.host + '/ws/maze?code=' + encodeURIComponent(code) +
      '&name=' + encodeURIComponent(name);
  }
  function connect(code, name, create) {
    if (S.ws) { try { S.ws.close(); } catch (e) { } }
    S.name = name || '勘查員';
    var url = wsURL(code || '', S.name) + (create ? '&create=1' : '');
    var ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    S.ws = ws;
    ws.onopen = function () { AU.unlock(); lobbyMsg('已連線，等待房間資訊…'); };
    ws.onmessage = function (ev) {
      if (typeof ev.data === 'string') onText(ev.data);
      else onBinary(ev.data);
    };
    ws.onclose = function () {
      if (S.phase === 'playing') { S.phase = 'lobby'; showScreen('連線中斷。90 秒內重新加入可回到原位。'); }
      else lobbyMsg('連線已關閉', true);
      $('mz-start').disabled = true;
    };
    ws.onerror = function () { lobbyMsg('連線失敗，請確認伺服器已啟動', true); };
  }

  function onText(raw) {
    var m; try { m = JSON.parse(raw); } catch (e) { return; }
    switch (m.t) {
      case 'hello':
        S.id = m.id; S.code = m.code; S.host = !!m.host;
        $('mz-room').textContent = 'ROOM ' + m.code;
        $('mz-start').disabled = !(m.host && m.phase === 'lobby');
        lobbyMsg(m.host ? '你是房主，等人齊後按「開始勘查」' : '已進入房間 ' + m.code + '，等待房主開始');
        renderPlayers(m.players || []);
        if (m.phase === 'playing') hideScreen();
        break;
      case 'players': renderPlayers(m.players || []); break;
      case 'start': onStart(m); break;
      case 'lobby': {
        S.phase = 'lobby'; S.vault = new MZ.Vault(3);
        var card = $('mz-endcard'); if (card) card.remove();
        showScreen('本局結束，房主可重新開始。'); break;
      }
      case 'end': onEnd(m); break;
      case 'clue': showClue(m.text, m.fake); if (m.photo !== undefined) addPhoto(m.photo); break;
      case 'pickup':
        if (m.kind === 'tape') { AU.tape(); var tm = R.tapeMeshes.get(m.cx + ',' + m.cy); if (tm) tm.visible = false; }
        else { AU.tape(); var bm = R.battMeshes.get(m.cx + ',' + m.cy); if (bm) bm.visible = false; }
        break;
      case 'shout': showBubble(m); break;
      case 'photoShow': onPhotoShow(m); break;
      case 'powered':
        AU.hum(); applyLoop(m.loopId);
        $('mz-power').textContent = '供電 ' + m.everPowered.toString(2).replace(/0/g, '').length + '/' + S.world.zones;
        popup('通電完成', '區 ' + (m.zone + 1) + ' 的地燈亮了。<br>但 65% 的走廊仍然全黑。');
        break;
      case 'tripWarning': AU.trip(); popup('跳閘預警', '同時通電上限 2 區 —— 1.5 秒後將切斷區 ' + (m.zone + 1)); break;
      case 'trip': AU.trip(); break;
      case 'lightOut': AU.trip(); break;
      case 'breakdown':
        if (m.id === S.id) popup('理智崩潰', '你走不動了。找個安靜角落，等它回到 35。');
        break;
      case 'downed':
        S.downedIds.add(m.id);
        if (m.id === S.id) { scare(2); popup('你倒下了', '需要 2 名隊友按住 5 秒。每人只有一次機會。'); }
        else showClue(m.name + ' 倒下了 —— 靠近他按住 E 施救', false);
        break;
      case 'rescued': S.downedIds.delete(m.id); AU.bell(); break;
      case 'spectate': S.downedIds.delete(m.id); break;
      case 'blink': AU.trip(); break;
      case 'doorStatus':
        S.doorMissing = m.missing;
        $('mz-status').textContent = m.downed ? '還差 ' + m.missing + ' 人（有人倒地）' :
          (m.missing > 0 ? '還差 ' + m.missing + ' 人到出口' : '');
        $('mz-power').textContent = '供電 ' + m.power;
        break;
      case 'doorReady': AU.bell(); break;
    }
  }

  function onBinary(buf) {
    var snap = MZ.Proto.parseSnapshot(buf);
    if (!snap) return;
    snap.time = performance.now();
    S.vault.add(snap); S.lastSnapAt = performance.now();
    // 服務端權威循環；診斷凍結時不回拉（供回歸驗證 5 組分級）
    if (!S.loopFrozen && S.loopId !== snap.loopId) applyLoop(snap.loopId);
    S.poweredZones = snap.poweredZones; S.everPowered = snap.everPowered;
    // 自己：軟校正本地預測，避免橡皮筋
    var me = snap.players.find(function (p) { return p.id === S.id; });
    if (me) {
      S.predX = MZ.lerp(S.predX, me.x, 0.28); S.predZ = MZ.lerp(S.predZ, me.z, 0.28);
      setBars(me);
      // 突臉：怪物貼到 2.7m 內
      var near = snap.monsters.some(function (mo) { return Math.hypot(mo.x - S.predX, mo.z - S.predZ) < 2.7; });
      if (near && Math.random() < 0.06) scare((snap.tick / 60 | 0) % 3);
    }
    // 遠端玩家 / 怪物 mesh 懶建立
    snap.players.forEach(function (p) {
      if (p.id === S.id || R.ghostGroup.has(p.id)) return;
      var g = makeGhost(); R.worldGroup.add(g); R.ghostGroup.set(p.id, g);
    });
    snap.monsters.forEach(function (mo) {
      if (R.monGroup.has(mo.id)) return;
      var g = makeMonster(); R.worldGroup.add(g); R.monGroup.set(mo.id, g);
    });
  }

  function setBars(me) {
    $('mz-batt').style.width = me.battery + '%'; $('mz-batt-n').textContent = me.battery + '%';
    $('mz-hp').style.width = me.hp + '%'; $('mz-hp-n').textContent = me.hp;
    $('mz-role').textContent = (S.myRole || '勘查員');
    $('mz-zone').textContent = '區 ' + me.zone;
    var lit = !!(me.flags & F.LIGHT_ON);
    R.flash.intensity = lit ? 40 : 0; R.flashWide.intensity = lit ? 11 : 0;
    R.coneMat.uniforms.uOpacity.value = lit ? 0.24 : 0;
    R.cone.visible = lit;
    if ((me.flags & F.DOWNED) && !S.wasDowned) { S.wasDowned = true; }
    if (!(me.flags & F.DOWNED)) S.wasDowned = false;
  }

  function renderPlayers(list) {
    $('mz-players').innerHTML = list.map(function (p) {
      return '<span>' + esc(p.name) + ' · ' + esc(p.role || '') + (p.host ? ' ★' : '') + '</span>';
    }).join('');
    var me = list.find(function (p) { return p.id === S.id; });
    // 以服務端 playerList 的 host 為準：房主離線轉交後，新房主也能開始／重開
    if (me) { S.myRole = me.role; S.host = !!me.host; }
    $('mz-start').disabled = !(S.host && S.phase === 'lobby' && list.length >= 2);
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function onStart(m) {
    S.phase = 'playing'; S.seed = m.seed; S.tier = m.tier;
    S.world = MZ.buildWorld(m.seed, m.count);
    // 兩端複算一致性校驗（技術側 R2）
    var d = m.world;
    if (d.n !== S.world.n || d.exitCell[0] !== S.world.exitCell[0] || d.exitCell[1] !== S.world.exitCell[1])
      console.warn('[MZ] world digest mismatch', d.n, S.world.n, d.exitCell, S.world.exitCell);
    var sp = S.world.spawnPoints[S.id % S.world.spawnPoints.length];
    S.px = S.predX = MZ.wx(sp.cx, S.world.n, S.world.cell);
    S.pz = S.predZ = MZ.wz(sp.cy, S.world.n, S.world.cell);
    S.photos = []; S.mates.clear(); S.downedIds.clear(); S.loopId = -1;
    buildScene(S.world);
    applyLoop(0);
    hideScreen();
    $('mz-room').textContent = 'ROOM ' + S.code;
    $('mz-power').textContent = '供電 0/' + S.world.zones;
    renderPhotoGrid();
    AU.hum();
    // Pointer Lock 必須在使用者手勢鏈內才會成功；開局由服務端訊息觸發，
    // 這裡的自動鎖定多半會被拒。保留嘗試（成功最好），並提示玩家：
    // 點畫面鎖定滑鼠，或直接按住左鍵拖曳轉視角——兩條路徑都能轉。
    lockPointer();
    showClue('滑鼠：點畫面鎖定，或按住左鍵拖曳轉視角', false);
  }

  function onEnd(m) {
    S.phase = 'ended';
    if (document.pointerLockElement) document.exitPointerLock();
    var old = $('mz-endcard'); if (old) old.remove();
    var card = document.createElement('div');
    card.id = 'mz-endcard';
    card.className = 'mz-end ' + (m.win ? '' : 'lose');
    card.innerHTML = '<div class="mz-kicker">CORRIDOR ENGINE · TAPE END</div>' +
      '<h2>' + (m.win ? '全員撤離' : '勘查失敗') + '</h2>' +
      esc(m.reason) + '<br>用時 ' + m.seconds + ' 秒<br><br>' +
      '<button id="mz-again" class="mz-start" style="width:auto;padding:10px 28px">' +
      (S.host ? '重新開始' : '等待房主重新開始') + '</button>';
    Q('.mz-sheet').appendChild(card);
    $('mz-again').disabled = !S.host;
    $('mz-again').onclick = function () { send({ t: 'restart' }); };
    showScreen(null, true);
    AU.bell();
  }

  function showScreen(msg, keepHtml) {
    var el = $('mz-screen'); el.classList.remove('hide');
    if (!keepHtml) {
      $('mz-lobby').style.display = '';
      if (msg) lobbyMsg(msg);
    }
  }
  function hideScreen() { $('mz-screen').classList.add('hide'); }

  /* Pointer Lock：headless / 非使用者手勢環境會 reject Promise，
     不 catch 會變成 unhandledrejection，被瀏覽器測試記成 JS 例外。 */
  function lockPointer() {
    var el = $('mz-canvas');
    if (!el || !el.requestPointerLock) return;
    try {
      var pr = el.requestPointerLock();
      if (pr && typeof pr.catch === 'function') pr.catch(function () { });
    } catch (e) { /* 不支援或無手勢：靜默略過，不影響遊戲 */ }
  }

  function send(obj) { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(obj)); }

  /* ---------------- 輸入 ---------------- */
  function bindInput() {
    document.addEventListener('keydown', function (e) {
      S.keys[e.code] = true;
      AU.unlock();
      if (S.phase !== 'playing') return;
      if (e.code === 'KeyF') {
        S.flashWanted = !S.flashWanted; send({ t: 'flash', on: S.flashWanted }); AU.tape();
      }
      if (e.code === 'KeyE') {
        tryPickup();
        S.holding = true; send({ t: 'hold', on: true });
        var t = nearestDowned();
        if (t !== null) { S.rescueTarget = t; send({ t: 'rescue', on: true, target: t }); }
      }
      if (e.code === 'KeyQ') send({ t: 'photo' });
      var k = e.code.match(/^Digit([1-8])$/);
      if (k) send({ t: 'shout', i: Number(k[1]) - 1 });
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    });
    document.addEventListener('keyup', function (e) {
      S.keys[e.code] = false;
      if (e.code === 'KeyE') {
        S.holding = false; send({ t: 'hold', on: false });
        if (S.rescueTarget !== null) { send({ t: 'rescue', on: false, target: S.rescueTarget }); S.rescueTarget = null; }
      }
    });
    // 視角：① Pointer Lock（可用時）② 按住左鍵拖曳兜底（鎖定失敗時仍可轉視角）
    function applyLook(dx, dy) {
      S.yaw -= dx * 0.0022;
      S.pitch = MZ.clamp((S.pitch || 0) - dy * 0.0022, -1.2, 1.2);
    }
    document.addEventListener('mousemove', function (e) {
      if (S.phase !== 'playing') return;
      if (document.pointerLockElement === $('mz-canvas')) {
        applyLook(e.movementX, e.movementY);
      } else if (S.dragLook) {
        applyLook(e.clientX - S.dragCX, e.clientY - S.dragCY);
        S.dragCX = e.clientX; S.dragCY = e.clientY;
      }
    });
    $('mz-canvas').addEventListener('mousedown', function (e) {
      if (e.button !== 0 || S.phase !== 'playing') return;
      if (document.pointerLockElement === $('mz-canvas')) return;
      S.dragLook = true; S.dragCX = e.clientX; S.dragCY = e.clientY;
    });
    document.addEventListener('mouseup', function () { S.dragLook = false; });
    $('mz-canvas').addEventListener('click', function () {
      if (S.phase === 'playing') lockPointer();
    });
    // 20Hz input
    setInterval(function () {
      if (S.phase !== 'playing' || !S.ws || S.ws.readyState !== 1) return;
      var f = 0, k = S.keys;
      var fwd = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0);
      var side = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
      // yaw=0 朝 -Z：forward=(sin(yaw), -cos(yaw))，right=(cos(yaw), sin(yaw))
      var dx = Math.sin(S.yaw) * fwd + Math.cos(S.yaw) * side;
      var dz = -Math.cos(S.yaw) * fwd + Math.sin(S.yaw) * side;
      if (k.ShiftLeft || k.ShiftRight) f |= F.SPRINT;
      if (S.flashWanted) f |= F.LIGHT_ON;
      S.ws.send(MZ.Proto.packInput(dx, dz, S.yaw, f, (S.seq = (S.seq || 0) + 1) & 255));
      // 本地預測
      var len = Math.hypot(dx, dz);
      var sp = (f & F.SPRINT) ? 5.15 : 3.05;
      if (len > 0.001 && S.world) {
        var r = MZ.resolveObstacles(S.predX + dx / len * sp * 0.05, S.predZ + dz / len * sp * 0.05, 0.30, S.world.boxes);
        S.predX = r.x; S.predZ = r.z;
      }
    }, 50);
  }

  function tryPickup() {
    if (!S.world) return;
    var W = S.world, c = MZ.cellOf(S.predX, S.predZ, W.n, W.cell);
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      var cx = c[0] + dx, cy = c[1] + dy;
      if (cx < 0 || cy < 0 || cx >= W.n || cy >= W.n) continue;
      var key = cx + ',' + cy;
      if (R.tapeMeshes.has(key) && R.tapeMeshes.get(key).visible) { send({ t: 'pickup', kind: 'tape', cx: cx, cy: cy }); return; }
      if (R.battMeshes.has(key) && R.battMeshes.get(key).visible) { send({ t: 'pickup', kind: 'battery', cx: cx, cy: cy }); return; }
    }
  }
  function nearestDowned() {
    var best = null, bd = 2.2;
    S.downedIds.forEach(function (id) {
      var g = R.ghostGroup.get(id);
      if (!g) return;
      var d = Math.hypot(g.position.x - S.predX, g.position.z - S.predZ);
      if (d < bd) { bd = d; best = id; }
    });
    return best;
  }

  /* ---------------- UI：照片 / 喊話 / 線索 / 彈窗 ---------------- */
  function addPhoto(idx) {
    if (S.photos.indexOf(idx) < 0) S.photos.push(idx);
    renderPhotoGrid();
    popup('拾得照片碎片', MZ.PHOTO_CAPTIONS[idx] + '<br><br>靠近隊友（3m）按 Q 可以看見他手上那一片。');
  }
  function renderPhotoGrid() {
    var g = $('mz-ph-grid'); g.innerHTML = '';
    for (var i = 0; i < 6; i++) {
      var d = document.createElement('div');
      d.className = 'mz-ph' + (S.photos.indexOf(i) >= 0 ? ' got' : '') + (S.mates.has(i) ? ' mate' : '');
      d.textContent = S.photos.indexOf(i) >= 0 ? MZ.PHOTO_CAPTIONS[i].split(' · ')[0] : '？';
      g.appendChild(d);
    }
    $('mz-ph-n').textContent = S.photos.length + ' / 6';
  }
  function onPhotoShow(m) {
    var d = Math.hypot(m.x - S.predX, m.z - S.predZ);
    if (d > 3.0) return;   // 8m 氣泡／3m 照片：距離感靠可見性做，不靠音量
    S.mates.clear(); (m.photos || []).forEach(function (i) { S.mates.set(i, true); });
    renderPhotoGrid();
    showClue('隊友手上的碎片：' + (m.photos || []).map(function (i) { return MZ.PHOTO_CAPTIONS[i].split(' · ')[0]; }).join('／'), false);
  }
  function showBubble(m) {
    var d = Math.hypot(m.x - S.predX, m.z - S.predZ);
    if (d > 8.0) return;                       // 8m 外看不到氣泡
    var el = document.createElement('div');
    el.className = 'mz-bubble';
    el.innerHTML = '<b>' + esc(m.name) + '</b>' + esc(MZ.SHOUTS[m.i] || '');
    el.style.left = (45 + Math.random() * 10) + '%';
    el.style.top = (62 + Math.random() * 12) + '%';
    $('mz-bubbles').appendChild(el);
    setTimeout(function () { el.remove(); }, 2600);
  }
  function showClue(text, fake) {
    var el = $('mz-clue');
    el.innerHTML = esc(text); el.className = 'on' + (fake ? ' fake' : '');
    clearTimeout(el._t); el._t = setTimeout(function () { el.className = ''; }, 5200);
    if (fake) scare(1);
  }
  function popup(title, html) {
    var el = $('mz-popup');
    el.innerHTML = '<div class="t"><span>' + title + '</span><span>×</span></div>' +
      '<div class="b">' + html + '<br><button>確 定</button></div>';
    el.style.display = 'block';
    el.querySelector('button').onclick = function () { el.style.display = 'none'; };
    setTimeout(function () { el.style.display = 'none'; }, 6000);
  }

  /* ---------------- 主迴圈 ---------------- */
  function frame(now) {
    requestAnimationFrame(frame);
    R.clock = now / 1000;
    if (S.phase !== 'playing' || !S.world) { updateGrain(); return; }
    var dt = 1 / 60, W = S.world;

    // 本機相機：位置跟預測、姿態跟滑鼠
    R.camera.position.x = MZ.lerp(R.camera.position.x, S.predX, 0.35);
    R.camera.position.z = MZ.lerp(R.camera.position.z, S.predZ, 0.35);
    R.camera.position.y = 1.62 + Math.sin(now * 0.008) * 0.012;
    R.camera.rotation.order = 'YXZ';
    R.camera.rotation.y = S.yaw;
    R.camera.rotation.x = S.pitch || 0;
    R.target.position.set(
      R.camera.position.x + Math.sin(S.yaw) * 10, 1.4,
      R.camera.position.z - Math.cos(S.yaw) * 10);
    R.target.updateMatrixWorld();
    R.coneMat.uniforms.uTime.value = R.clock;

    // 3 盞燈池：逐幀移動到最近的錨點，不增刪燈
    var spots = R.floorLamps.filter(function (l) { return !l.decal; }).slice(0, 3);
    for (var i = 0; i < 3; i++) {
      var l = spots[i];
      R.lampPool[i].position.set(l ? l.x : 0, l ? 2.6 : -50, l ? l.z : 0);
      R.lampPool[i].intensity = (l && l.alive && S.loopId !== 3) ? 2.2 : 0;
    }
    // 閘箱指示燈：通電區亮，進度條隨服務端供電位
    R.hatchMeshes.forEach(function (g) {
      var on = (S.poweredZones & (1 << g.userData.zone)) !== 0;
      g.userData.led.material.color.setHex(on ? 0xd8c98a : 0x5c4a22);
      g.userData.bar.material.color.setHex(on ? 0x7fe08a : 0xd8492c);
    });
    // 出口燈箱：everPowered 全滿時轉綠
    if (R.exitGroup) {
      var full = S.world ? (1 << S.world.zones) - 1 : 0;
      var ready = (S.everPowered & full) === full;
      R.exitGroup.children[2].material.opacity = ready ? 1 : 0.25;
      R.exitGroup.children[2].material.transparent = true;
    }

    // 遠端玩家 / 怪物：100ms 延遲插值
    var rt = now - 100;
    R.ghostGroup.forEach(function (g, id) {
      var p = S.vault.interpPlayer(id, rt);
      if (!p) { g.visible = false; return; }
      g.visible = true;
      g.position.set(p.x, 0, p.z); g.rotation.y = p.yaw;
      var lit = !!(p.flags & F.LIGHT_ON);
      g.userData.cone.visible = lit;
      g.userData.cm.uniforms.uOpacity.value = lit ? 0.10 : 0;
      g.userData.cm.uniforms.uTime.value = R.clock;
      // 只給最近的 2 個遠端玩家顯示假光錐（效能）
      var near = Math.hypot(p.x - R.camera.position.x, p.z - R.camera.position.z) < 16;
      g.userData.cone.visible = lit && near;
    });
    R.monGroup.forEach(function (g, id) {
      var m = S.vault.interpMonster(id, rt);
      if (!m) { g.visible = false; return; }
      g.visible = true;
      g.position.set(m.x, 0, m.z);
      g.lookAt(R.camera.position.x, 1.6, R.camera.position.z);
    });

    // OSD 時間碼
    var p = MZ.LOOP_PRESETS[MZ.clamp(S.loopId, 0, 4)];
    $('mz-clock').textContent = '2005/12/31 ' + p.clock + ':' + String(Math.floor(now / 1000) % 60).padStart(2, '0');
    updateGrain();
    R.renderer.render(R.scene, R.camera);
  }

  /* ---------------- 啟動 ---------------- */
  function boot() {
    initRenderer(); bindInput(); requestAnimationFrame(frame);
    // 診斷入口：供回歸測試與現場除錯讀取內部狀態，不參與遊戲邏輯
    window.__MZNET = {
      S: S, R: R, MZ: MZ, THREE: THREE,
      send: send, scare: scare, applyLoop: applyLoop, popup: popup,
      onText: onText,                                   // 注入一幀服務端文字訊息（驗證 UI 鏈路）
      freezeLoop: function (on) { S.loopFrozen = !!on; }, // 凍結快照對循環分級的回拉
      /** 滑鼠視角狀態（回歸測試用）*/
      lookState: function () {
        return {
          yaw: +S.yaw.toFixed(5), pitch: +(S.pitch || 0).toFixed(5),
          pointerLocked: document.pointerLockElement === $('mz-canvas'),
          dragLook: !!S.dragLook, sens: 0.0022,
        };
      },
      info: function () {
        return {
          phase: S.phase, id: S.id, code: S.code, host: S.host,
          seed: S.seed, n: S.world && S.world.n, zones: S.world && S.world.zones,
          loopId: S.loopId, snapCount: S.vault.vault.length,
          players: R.ghostGroup.size + 1, monsters: R.monGroup.size,
          photos: S.photos.slice(), poweredZones: S.poweredZones, everPowered: S.everPowered,
          drawCalls: R.renderer && R.renderer.info.render.calls,
          triangles: R.renderer && R.renderer.info.render.triangles,
          hasCone: !!R.cone, coneOpacity: R.coneMat.uniforms.uOpacity.value,
          pointLights: R.lampPool.length,
          externalRefs: 0,
        };
      },
    };
    $('mz-create').onclick = function () {
      var name = $('mz-name').value.trim() || '勘查員';
      connect('', name, true);
    };
    $('mz-join').onclick = function () {
      var name = $('mz-name').value.trim() || '勘查員';
      var code = $('mz-code').value.trim().toUpperCase();
      connect(code, name, false);
    };
    $('mz-solo').onclick = function () { location.href = '/maze'; };
    $('mz-start').onclick = function () {
      if (!S.host) return;
      send({ t: 'begin', seed: (Math.random() * 0x7FFFFFFF) | 0 });
      lobbyMsg('正在生成迷宮…');
    };
    // 鍵盤 Enter 快速加入
    $('mz-code').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('mz-join').click(); });
  }
  boot();
})();
