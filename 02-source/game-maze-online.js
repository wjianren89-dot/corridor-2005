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
  var SET = window.MZSettings || null;
  var L3 = window.MZLobby3D || null;   // FBX 等待大廳（載入失敗時自動回退 2D 封面）
  var setShake = 1, setInvertY = false, setNoJumpscare = false, setReduceFlicker = false;
  var setSanFx = 1, setProximity = true;
  var KEYMAP_DEFAULT = {
    forward: 'KeyW', backward: 'KeyS', left: 'KeyA', right: 'KeyD',
    run: 'ShiftLeft', interact: 'KeyE', flashlight: 'KeyF',
    crouch: 'ControlLeft', pause: 'Escape'
  };
  function bound(name) {
    var c = SET ? SET.code(name) : KEYMAP_DEFAULT[name];
    return /^[A-Z]$/.test(c) ? 'Key' + c : c;
  }

  /* ---------------- 狀態 ---------------- */
  var S = {
    phase: 'lobby', ws: null, id: 0, code: '', name: '勘查員', host: false,
    profiles: new Map(),   // id -> { name, role, host, avatar }（來自 players 文字消息）
    world: null, seed: 0, tier: 10, players: new Map(), monsters: new Map(),
    vault: new MZ.Vault(3), renderTime: 0, lastSnapAt: 0,
    px: 0, pz: 0, yaw: 0, predX: 0, predZ: 0,
    dragLook: false, dragCX: 0, dragCY: 0,   // 保留舊狀態（左鍵按住）；轉視角已不依賴此旗標
    lookX: 0, lookY: 0, hasLookPos: false,   // 未鎖定時的免按鍵視角基準
    keys: {}, holding: false, rescueTarget: null, flashWanted: true,
    loopId: -1, loopFrozen: false, photos: [], mates: new Map(), clues: [],
    lastScareAt: 0, lastBubbleAt: 0, downedIds: new Set(),
    poweredZones: 0, everPowered: 0, doorMissing: 0,
    sensIdx: 2,   // 轉視角靈敏度檔位（0..4），預設第 3 檔 0.0030
    menu: false, menuView: 'menu',   // ESC 選單（聯機中：繼續 / 選項 / 操作說明 / 離開房間）
  };
  var SENS_STEPS = [0.0018, 0.0024, 0.0030, 0.0038, 0.0048];
  function setSens(idx) {
    var next = Math.max(0, Math.min(SENS_STEPS.length - 1, idx));
    if (next === S.sensIdx) return;
    S.sensIdx = next;
    var el = $('mz-sens');
    if (el) el.textContent = (S.sensIdx + 1) + '/' + SENS_STEPS.length;
  }

  /* ---------------- WebAudio（零音檔，全部合成） ---------------- */
  var AU = (function () {
    var ctx = null, master = null;
    var vols = { sfx: 1, music: 1, voice: 1, ambient: 1 };
    function ac() {
      if (!ctx) {
        try {
          ctx = new (window.AudioContext || window.webkitAudioContext)();
          master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
        } catch (e) { }
      }
      return ctx;
    }
    function tone(freq, dur, type, vol, slide) {
      var c = ac(); if (!c) return;
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, c.currentTime);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, c.currentTime + dur);
      g.gain.setValueAtTime((vol || 0.06) * vols.sfx, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      o.connect(g); g.connect(master); o.start(); o.stop(c.currentTime + dur + 0.02);
    }
    function noise(dur, vol, hp) {
      var c = ac(); if (!c) return;
      var n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      src.buffer = b; f.type = 'highpass'; f.frequency.value = hp || 1800;
      g.gain.value = (vol || 0.08) * vols.sfx; src.connect(f); f.connect(g); g.connect(master); src.start();
    }
    return {
      unlock: function () { ac(); },
      applyVolume: function (a) {
        if (!a) return;
        vols.sfx = a.sfx_volume; vols.music = a.music_volume;
        vols.voice = a.voice_volume; vols.ambient = a.ambient_volume;
        if (master) master.gain.value = 0.8 * a.master_volume;
      },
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
    exam: {
      wall: null, tubes: [], dust: null, ring: null, paperMat: null, boardMat: null, t: 0,
      glyphMat: null, glyphs: [], ceilingGrid: [], rails: [], crts: []
    }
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

    // 考場層：試卷牆 / 黑板 / 螢光燈 / 灰塵 / 霧環（2006 中式大學）
    buildExamLayer(w);
  }

  /* ==========================================================
     考場層（2006 中式大學教室）：試卷牆 / 黑板 / 螢光燈 / 灰塵 / 霧環
     程序化 CanvasTexture + 自發光材質，不增加真實光源。
     ========================================================== */
  var EXAM_NAME = '李秀蘭', EXAM_SCORE = 38, EXAM_LINE = '你被改寫了';

  function examPaperTex() {
    return cvTex(512, 512, function (g, w, h) {
      g.fillStyle = '#8e8259'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 120; i++) {
        g.save();
        g.translate(Math.random() * w, Math.random() * h);
        g.rotate((Math.random() - 0.5) * 0.7);
        var pw = 70 + Math.random() * 120, ph = 96 + Math.random() * 120;
        var y = 176 + Math.random() * 52;
        g.fillStyle = 'rgb(' + (y | 0) + ',' + ((y - 10) | 0) + ',' + ((y - 38) | 0) + ')';
        g.fillRect(-pw / 2, -ph / 2, pw, ph);
        g.fillStyle = 'rgba(60,48,28,.35)'; g.fillRect(-pw / 2, -ph / 2, 2, ph);
        g.textAlign = 'left'; g.fillStyle = 'rgba(146,24,18,.86)';
        g.font = 'bold ' + (10 + Math.random() * 4) + 'px sans-serif';
        g.fillText(EXAM_NAME, -pw / 2 + 7, -ph / 2 + 16);
        g.font = 'bold ' + (14 + Math.random() * 6) + 'px sans-serif';
        g.fillText(String(EXAM_SCORE), -pw / 2 + 7, -ph / 2 + 38);
        for (var k = 0; k < 4 + ((Math.random() * 4) | 0); k++) {
          g.fillStyle = 'rgba(150,26,20,' + (0.25 + Math.random() * 0.4) + ')';
          g.fillRect(-pw / 2 + 6, -ph / 2 + 48 + k * 9, pw * (0.4 + Math.random() * 0.5), 2);
        }
        if (Math.random() < 0.42) {
          g.strokeStyle = 'rgba(20,16,12,.75)'; g.lineWidth = 2 + Math.random() * 2;
          var cx = (Math.random() - 0.5) * pw, cy = (Math.random() - 0.5) * ph;
          g.beginPath(); g.moveTo(cx - 14, cy - 14); g.lineTo(cx + 14, cy + 14);
          g.moveTo(cx + 14, cy - 14); g.lineTo(cx - 14, cy + 14); g.stroke();
        }
        if (Math.random() < 0.3) {
          g.fillStyle = '#5c5236'; g.beginPath(); g.moveTo(pw / 2, -ph / 2);
          for (var q = 0; q <= 8; q++) {
            var notch = q % 2 === 0 ? 2 : 7 + Math.random() * 6;
            g.lineTo(pw / 2 - notch, -ph / 2 + q * ph / 8);
          }
          g.lineTo(pw / 2, ph / 2); g.closePath(); g.fill();
        }
        g.restore();
      }
    });
  }

  function examBoardTex() {
    return cvTex(512, 512, function (g, w, h) {
      g.fillStyle = '#0c1510'; g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      for (var i = 0; i < 200; i++) {
        g.save();
        g.translate(Math.random() * w, Math.random() * h);
        g.rotate((Math.random() - 0.5) * 0.5);
        g.fillStyle = 'rgba(222,226,208,' + (0.05 + Math.random() * 0.12) + ')';
        g.font = 'bold 22px sans-serif'; g.fillText(EXAM_LINE, 0, 0);
        g.restore();
      }
      for (var j = 0; j < 9; j++) {
        g.save();
        g.translate(w * (0.12 + Math.random() * 0.76), 40 + j * 52 + Math.random() * 18);
        g.rotate((Math.random() - 0.5) * 0.18);
        g.font = 'bold ' + (26 + Math.random() * 16) + 'px sans-serif';
        g.fillStyle = 'rgba(235,238,220,' + (0.5 + Math.random() * 0.45) + ')';
        g.fillText(EXAM_LINE, 0, 0);
        g.restore();
      }
    });
  }

  // 發光紅字：半透明粉紅手寫「38 / 李秀蘭」，懸浮在試卷牆前（透明底 Additive）
  function examGlyphTex() {
    return cvTex(512, 256, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      function line(txt, y, size, glow, a) {
        g.save();
        g.font = '900 ' + size + 'px "Noto Sans TC","Microsoft JhengHei",sans-serif';
        g.shadowColor = 'rgba(255,86,120,' + glow + ')'; g.shadowBlur = 26;
        g.fillStyle = 'rgba(255,196,214,' + a + ')'; g.fillText(txt, w / 2, y);
        g.shadowBlur = 8; g.fillText(txt, w / 2, y);
        g.restore();
      }
      line(String(EXAM_SCORE), h * 0.34, 108, 0.95, 0.96);
      line(EXAM_NAME, h * 0.72, 74, 0.85, 0.92);
    });
  }

  function buildExamLayer(w) {
    var n = w.n, cell = w.cell, size = n * cell, H = 3.0;
    var E = R.exam;
    E.t = 0;
    E.wall = null; E.tubes = []; E.dust = null; E.ring = null;
    E.glyphMat = null; E.glyphs = []; E.ceilingGrid = []; E.rails = []; E.crts = [];
    E.paperMat = new THREE.MeshStandardMaterial({
      map: examPaperTex(), roughness: 0.98, metalness: 0, color: 0xa89b70, side: THREE.DoubleSide
    });
    E.boardMat = new THREE.MeshStandardMaterial({
      map: examBoardTex(), roughness: 1, metalness: 0, color: 0x9aa08c, side: THREE.DoubleSide
    });

    // 深處牆面覆蓋試卷：起點方圓 4 格內保持原樣，保護亮度基線
    var sx = MZ.wx(w.spawnPoints[0].cx, n, cell), sz = MZ.wz(w.spawnPoints[0].cy, n, cell), cand = [];
    for (var i = 0; i < w.boxes.length; i++) {
      var b = w.boxes[i];
      var cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
      if (Math.hypot(cx - sx, cz - sz) < cell * 4) continue;
      cand.push({ b: b, cx: cx, cz: cz });
    }
    if (cand.length) {
      var inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), E.paperMat, cand.length * 2);
      var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      var pos = new THREE.Vector3(), scl = new THREE.Vector3(), ii = 0;
      for (var c = 0; c < cand.length; c++) {
        var bb = cand[c].b, alongX = (bb.maxX - bb.minX) > (bb.maxZ - bb.minZ);
        var len = alongX ? (bb.maxX - bb.minX) : (bb.maxZ - bb.minZ);
        for (var side = -1; side <= 1; side += 2) {
          if (alongX) {
            pos.set(cand[c].cx, H / 2, side < 0 ? bb.minZ - 0.012 : bb.maxZ + 0.012);
            q.setFromAxisAngle(up, side < 0 ? Math.PI : 0);
          } else {
            pos.set(side < 0 ? bb.minX - 0.012 : bb.maxX + 0.012, H / 2, cand[c].cz);
            q.setFromAxisAngle(up, side < 0 ? -Math.PI / 2 : Math.PI / 2);
          }
          scl.set(len * 0.98, H * 0.94, 1);
          m4.compose(pos, q, scl); inst.setMatrixAt(ii++, m4);
        }
      }
      inst.count = ii; inst.instanceMatrix.needsUpdate = true; inst.frustumCulled = false;
      R.worldGroup.add(inst); E.wall = inst;
    }

    // 4 間教室：黑板 + 舊木課桌 + 自發光螢光燈
    var wood = new THREE.MeshStandardMaterial({ color: 0x6b4f32, roughness: 0.88 });
    var used = {}, anchors = w.anchors || [];
    var slots = [];
    for (var ay = 2; ay < w.n - 2; ay++) for (var ax = 2; ax < w.n - 2; ax++) {
      var d = Math.abs(ax - w.spawnPoints[0].cx) + Math.abs(ay - w.spawnPoints[0].cy);
      if (d < w.n * 0.45 || d > w.n * 1.2) continue;
      var key = ax + ',' + ay;
      if (used[key]) continue;
      slots.push([ax, ay]);
    }
    for (var s = 0; s < 4 && slots.length; s++) {
      var pick = slots.splice((Math.random() * slots.length) | 0, 1)[0];
      var gx = MZ.wx(pick[0], w.n, w.cell), gz = MZ.wz(pick[1], w.n, w.cell);
      var board = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.05), E.boardMat);
      board.position.set(gx, 1.62, gz - 0.75); board.rotation.y = Math.random() * Math.PI * 2;
      R.worldGroup.add(board);
      var frame = new THREE.Mesh(new THREE.BoxGeometry(1.82, 1.16, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x2b2419, roughness: 0.9 }));
      frame.position.set(gx, 1.62, gz - 0.79); frame.rotation.y = board.rotation.y;
      R.worldGroup.add(frame);
      // 2×2 成排課桌 + 桌面泛黃試卷（參考圖的教室）
      var paperTop = new THREE.MeshStandardMaterial({ color: 0xa89b70, roughness: 1 });
      for (var row = 0; row < 2; row++) for (var col = 0; col < 2; col++) {
        var dg = new THREE.Group();
        var top = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.045, 0.44), wood);
        top.position.y = 0.72; dg.add(top);
        var sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.28), paperTop);
        sheet.rotation.x = -Math.PI / 2; sheet.position.y = 0.745; dg.add(sheet);
        [-0.28, 0.28].forEach(function (ox) {
          [-0.17, 0.17].forEach(function (oz) {
            var leg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.70, 0.035), wood);
            leg.position.set(ox, 0.35, oz); dg.add(leg);
          });
        });
        var seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.32), wood);
        seat.position.set(0, 0.44, 0.48); dg.add(seat);
        dg.position.set(gx + (col ? 0.5 : -0.62), 0, gz + (row ? 0.62 : -0.18));
        dg.rotation.y = (Math.random() - 0.5) * 0.12;
        R.worldGroup.add(dg);
      }

      // 礦棉板吊頂格柵（教室上方）
      var gridG = new THREE.Group();
      var gridMat = new THREE.MeshBasicMaterial({ color: 0x6b6a54, transparent: true, opacity: 0.30, depthWrite: false });
      for (var gi = -1; gi <= 1; gi++) {
        var bx = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.02, 0.03), gridMat);
        bx.position.set(0, 2.965, gi * 0.58); gridG.add(bx);
        var bz = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 1.75), gridMat);
        bz.position.set(gi * 0.58, 2.965, 0); gridG.add(bz);
      }
      gridG.position.set(gx, 0, gz); R.worldGroup.add(gridG); E.ceilingGrid.push(gridG);

      // 教室角落的老 CRT（綠光螢幕）
      var crt = new THREE.Group();
      var shell = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.36),
        new THREE.MeshStandardMaterial({ color: 0x3a3733, roughness: 0.85 }));
      crt.add(shell);
      var scr = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.22),
        new THREE.MeshBasicMaterial({ color: 0x7fe08a }));
      scr.position.z = 0.185; crt.add(scr);
      crt.position.set(gx + 0.86, 0.72, gz - 0.72);
      crt.rotation.y = (Math.random() - 0.5) * 0.6;
      R.worldGroup.add(crt); E.crts.push(crt);

      for (var tk = 0; tk < 2; tk++) {
        var tm = new THREE.MeshBasicMaterial({ color: 0x93a85e });
        var tube = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.045, 0.11), tm);
        tube.position.set(gx + (tk ? 0.5 : -0.5), 2.82, gz);
        tube.rotation.y = Math.random() * Math.PI;
        R.worldGroup.add(tube);
        E.tubes.push({ mat: tm, phase: Math.random() * 7 });
      }
    }

    // 大量漂浮灰塵
    var cnt = 600, arr = new Float32Array(cnt * 3);
    for (var q = 0; q < cnt; q++) {
      arr[q * 3] = (Math.random() - 0.5) * size;
      arr[q * 3 + 1] = 0.15 + Math.random() * 2.8;
      arr[q * 3 + 2] = (Math.random() - 0.5) * size;
    }
    var pgeo = new THREE.BufferGeometry();
    pgeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    E.dust = new THREE.Points(pgeo, new THREE.PointsMaterial({
      color: 0xd6cfae, size: 0.024, transparent: true, opacity: 0.5,
      depthWrite: false, sizeAttenuation: true
    }));
    E.dust.frustumCulled = false; R.worldGroup.add(E.dust);

    // 環繞動態霧環
    var ring = new THREE.Group(), rad = size * 0.52, seg = 10;
    for (var ri = 0; ri < seg; ri++) {
      var plane = new THREE.Mesh(
        new THREE.PlaneGeometry(2 * Math.PI * rad / seg * 1.25, 6.5),
        new THREE.MeshBasicMaterial({ color: 0x768341, transparent: true, opacity: 0.13,
          depthWrite: false, side: THREE.DoubleSide })
      );
      var ang = ri * Math.PI * 2 / seg;
      plane.position.set(Math.cos(ang) * rad, 2.8, Math.sin(ang) * rad);
      plane.rotation.y = -ang + Math.PI / 2;
      ring.add(plane);
    }
    R.worldGroup.add(ring); E.ring = ring;

    // 試卷牆上的發光紅字（透明底 Additive），避開出生點附近保護亮度基線
    E.glyphMat = new THREE.MeshBasicMaterial({
      map: examGlyphTex(), transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, fog: true
    });
    var glyphCand = [];
    for (var gb = 0; gb < w.boxes.length; gb++) {
      var bb = w.boxes[gb];
      var gcx = (bb.minX + bb.maxX) / 2, gcz = (bb.minZ + bb.maxZ) / 2;
      if (Math.hypot(gcx - sx, gcz - sz) < cell * 4) continue;
      glyphCand.push({ b: bb, cx: gcx, cz: gcz });
    }
    if (glyphCand.length) {
      var gstep = Math.max(1, Math.floor(glyphCand.length / 16));
      var gcount = 0;
      for (var gidx = 0; gidx < glyphCand.length && gcount < 16; gidx += gstep, gcount++) {
        var gt = glyphCand[gidx], tb2 = gt.b;
        var gAlongX = (tb2.maxX - tb2.minX) > (tb2.maxZ - tb2.minZ);
        var gm = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), E.glyphMat);
        if (gAlongX) {
          gm.position.set(gt.cx, 1.45 + (gcount % 3) * 0.32, tb2.minZ - 0.02);
          gm.rotation.y = Math.PI;
        } else {
          gm.position.set(tb2.minX - 0.02, 1.45 + (gcount % 3) * 0.32, gt.cz);
          gm.rotation.y = -Math.PI / 2;
        }
        R.worldGroup.add(gm); E.glyphs.push(gm);
      }
    }

    // 樓梯間扶手（出口格）：白色金屬欄杆
    var exx = MZ.wx(w.exitCell[0], n, cell), ezz = MZ.wz(w.exitCell[1], n, cell);
    var railMat = new THREE.MeshStandardMaterial({ color: 0xc9cbc0, roughness: 0.45, metalness: 0.4 });
    [-1, 1].forEach(function (side) {
      var rg = new THREE.Group();
      var bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.6), railMat);
      bar.rotation.x = -0.38; bar.position.set(side * 0.78, 1.0, 0); rg.add(bar);
      [-0.72, 0.72].forEach(function (pz) {
        var post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.95, 0.05), railMat);
        post.position.set(side * 0.78, 0.48, pz); rg.add(post);
      });
      rg.position.set(exx, 0, ezz); R.worldGroup.add(rg); E.rails.push(rg);
    });
  }

  function updateExamLayer(dt) {
    var E = R.exam;
    E.t += dt;
    for (var i = 0; i < E.tubes.length; i++) {
      var tb = E.tubes[i];
      var f = 0.55 + 0.45 * Math.sin(E.t * 23 + tb.phase) + (Math.random() < 0.06 ? -0.5 : 0);
      var k = MZ.clamp(f, 0.08, 1);
      tb.mat.color.setRGB(0.58 * k + 0.08, 0.66 * k + 0.08, 0.36 * k + 0.04);
    }
    if (E.dust) {
      var pos = E.dust.geometry.attributes.position;
      for (var p = 0; p < pos.count; p += 4) {
        var y = pos.getY(p) + dt * 0.055;
        if (y > 3.0) y = 0.12;
        pos.setY(p, y);
      }
      pos.needsUpdate = true;
      E.dust.rotation.y += dt * 0.004;
    }
    if (E.ring) E.ring.rotation.y += dt * 0.035;
    if (E.glyphMat) {
      var pulse = 0.62 + 0.30 * Math.sin(E.t * 1.9) + (Math.random() < 0.02 ? -0.28 : 0);
      var amp = setReduceFlicker ? 0.78 : 1;
      E.glyphMat.opacity = MZ.clamp(pulse, 0.18, 0.98) * amp;
    }
  }

  /* 遠端玩家：學生角色 GLB（Polyfork，Idle/Walk/Run 骨骼動畫）＋假光錐（0 真光源）。
     角色模型非同步載入；尚未就緒或解碼失敗時退回黑剪影，玩法完全不受影響。 */
  function makeGhost(avatarId) {
    var g = new THREE.Group();
    var cm = coneMaterial(0xdfe4e8, 0.10);
    var cone = new THREE.Mesh(CONE_GEO, cm);
    cone.rotation.y = Math.PI; cone.position.set(0, 1.28, 0.05);
    cone.renderOrder = 9; g.add(cone);
    g.userData = {
      cone: cone, cm: cm, avatarId: avatarId || '', model: null, anim: null,
      act: null, lastT: 0, lastX: null, lastZ: null, fallback: false
    };

    function silhouette() {
      var mat = new THREE.MeshBasicMaterial({ color: 0x0a0c0c });
      var torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.0, 0.26), mat);
      torso.position.y = 1.3; g.add(torso);
      var head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 0.25), mat);
      head.position.y = 1.98; g.add(head);
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xff3020 }));
      eye.position.set(0, 2.0, 0.14); g.add(eye);
      g.userData.fallback = true;
    }

    if (window.MZAvatars && avatarId) {
      window.MZAvatars.instance(avatarId, { mode: 'maze', tint: 0xb8b6aa }, function (err, inst) {
        if (err || !inst) { silhouette(); return; }
        g.add(inst.group);
        g.userData.model = inst;
        g.userData.anim = inst.mixer;
        inst.play('idle', 0);
        g.userData.act = 'idle';
      });
    } else {
      silhouette();
    }
    return g;
  }
  /* ---------------- 追擊實體：Backrooms × 中式千禧年夢核 ----------------
     和單機版共用同一套視覺語言：2.56m 瘦長校服人形、證件照笑臉、
     空洞黑眼、CRT 掃描線、相位故障。联机端只做表現，位置由服務端權威。 */
  var CHASE = { faceTex: null, skinTex: null, glitches: 0, height: 2.56 };

  function chaseFaceTex() {
    if (CHASE.faceTex) return CHASE.faceTex;
    var t = cvTex(128, 160, function (g, w, h) {
      g.fillStyle = '#b9b67f'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#c9c693'; g.fillRect(6, 16, w - 12, 96);
      g.strokeStyle = '#34361f'; g.lineWidth = 2; g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#292b1c'; g.fillRect(3, 3, w - 6, 13);
      g.fillStyle = '#dcd9a6'; g.font = '9px monospace';
      g.fillText('學生證 STUDENT ID 2005', 7, 11);
      var fx = 64, fy = 64;
      g.fillStyle = '#a09c80';
      g.beginPath(); g.ellipse(fx, fy, 33, 42, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(232,226,190,.18)';
      g.beginPath(); g.ellipse(fx, fy - 24, 17, 8, 0, 0, 7); g.fill();
      g.fillStyle = '#050506';
      g.beginPath(); g.ellipse(fx - 14, fy - 7, 9.5, 7.5, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(fx + 14, fy - 7, 9.5, 7.5, 0, 0, 7); g.fill();
      g.fillStyle = '#070506';
      g.beginPath();
      g.moveTo(fx - 34, fy + 13); g.quadraticCurveTo(fx, fy + 52, fx + 34, fy + 11);
      g.quadraticCurveTo(fx, fy + 29, fx - 34, fy + 13); g.fill();
      g.fillStyle = '#e8e3ca';
      for (var i = 0; i < 15; i++) g.fillRect(fx - 31 + i * 4.2, fy + 19 + Math.abs(Math.sin(i * 1.7)) * 3, 3, 5 + (i % 3));
      g.fillStyle = '#2b2d1e'; g.font = 'bold 14px monospace';
      g.fillText('李秀蘭', 10, 127); g.fillText('38', 105, 127);
      g.font = '8px monospace';
      g.fillText('機械工程系 2005 秋', 10, 145); g.fillText('NOT VALID', 82, 145);
      for (var y = 0; y < h; y += 2) { g.fillStyle = 'rgba(0,0,0,.24)'; g.fillRect(0, y, w, 1); }
      var im = g.getImageData(0, 0, w, h), d = im.data;
      for (var yy = 0; yy < h; yy++) {
        if (Math.random() < .07) {
          var sh = (Math.random() * 11 - 5) | 0;
          for (var x = 0; x < w; x++) {
            var sx = ((x - sh) % w + w) % w;
            for (var k = 0; k < 3; k++) d[(yy * w + x) * 4 + k] = d[(yy * w + sx) * 4 + k];
          }
        }
      }
      for (var q = 0; q < d.length; q += 4) {
        var n = (Math.random() - .5) * 28; d[q] += n; d[q + 1] += n; d[q + 2] += n;
      }
      g.putImageData(im, 0, 0);
    });
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
    CHASE.faceTex = t;
    return t;
  }

  function chaseUniformTex() {
    if (CHASE.skinTex) return CHASE.skinTex;
    var t = cvTex(64, 64, function (g, w, h) {
      g.fillStyle = '#8c8f68'; g.fillRect(0, 0, w, h);
      for (var y = 0; y < h; y += 2) { g.fillStyle = 'rgba(0,0,0,.20)'; g.fillRect(0, y, w, 1); }
      for (var i = 0; i < 320; i++) {
        var v = 110 + ((Math.random() * 70) | 0);
        g.fillStyle = 'rgba(' + v + ',' + (v + 4) + ',' + (v - 28) + ',.35)';
        g.fillRect((Math.random() * w) | 0, (Math.random() * h) | 0, 1, 1 + ((Math.random() * 3) | 0));
      }
    });
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
    CHASE.skinTex = t;
    return t;
  }

  function makeMonster() {
    var g = new THREE.Group();
    var uniform = chaseUniformTex();
    var shirt = new THREE.MeshBasicMaterial({ map: uniform, color: 0xa8aa84, fog: true });
    var pants = new THREE.MeshBasicMaterial({ map: uniform, color: 0x4a4d43, fog: true });
    var skin = new THREE.MeshBasicMaterial({ map: uniform, color: 0x8c8f72, fog: true });

    var torso = new THREE.Mesh(new THREE.BoxGeometry(0.30, 1.05, 0.17), shirt);
    torso.position.y = 1.66; g.add(torso);
    var hip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.17), pants);
    hip.position.y = 1.06; g.add(hip);
    var neck = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.09), skin);
    neck.position.y = 2.25; g.add(neck);
    var head = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.28, 0.19), skin);
    head.position.y = 2.42; g.add(head);

    var faceMat = new THREE.MeshBasicMaterial({ map: chaseFaceTex(), fog: true });
    var face = new THREE.Mesh(new THREE.PlaneGeometry(0.205, 0.255), faceMat);
    face.position.set(0, 2.42, 0.098); g.add(face);

    var eyeMat = new THREE.MeshBasicMaterial({ color: 0x050606 });
    var eyes = [];
    for (var s = -1; s <= 1; s += 2) {
      var e = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), eyeMat);
      e.position.set(s * 0.048, 2.47, 0.106); g.add(e); eyes.push(e);
    }
    var limb = function (w, hh, x, y, mat) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, w), mat);
      m.position.set(x, y, 0); m.geometry.translate(0, -hh / 2, 0); g.add(m); return m;
    };
    var armL = limb(0.075, 1.52, -0.21, 2.10, shirt);
    var armR = limb(0.075, 1.52, 0.21, 2.10, shirt);
    var legL = limb(0.095, 1.05, -0.075, 1.05, pants);
    var legR = limb(0.095, 1.05, 0.075, 1.05, pants);

    g.userData = {
      chase: { faceMat: faceMat, shirt: shirt, pants: pants, skin: skin, phase: 0 },
      parts: { torso: torso, head: head, armL: armL, armR: armR, legL: legL, legR: legR, face: face },
      eyes: eyes, height: CHASE.height
    };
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

  /* ---------------- 設定面板 → 客戶端執行期參數 ---------------- */
  function applySettings(s) {
    if (!s) return;
    var g = s.graphics, a = s.audio, c = s.controls, gm = s.gameplay, ac = s.accessibility;
    setShake = g.camera_shake && !ac.reduce_camera_shake ? 1 : 0;
    setInvertY = !!c.invert_y;
    setSanFx = gm.san_effect_intensity;
    setProximity = !!a.entity_proximity_sound;
    setNoJumpscare = !!ac.disable_jumpscare_closeup;
    setReduceFlicker = !!ac.reduce_flicker;
    if (R.camera) { R.camera.fov = Math.max(70, Math.min(100, g.fov)); R.camera.updateProjectionMatrix(); }
    if (R.renderer) {
      var q = { low: 0.75, medium: 1, high: Math.min(devicePixelRatio || 1, 1.5), custom: 1.15 };
      R.renderer.setPixelRatio(Math.max(0.6, Math.min(1.75, q[g.quality_preset] || 1)));
    }
    var grainEl = $('mz-grain'), crt = $('mz-crt'), scan = $('mz-scan');
    if (grainEl) grainEl.style.opacity = g.film_grain_scanline && !ac.reduce_flicker ? '' : '0';
    if (crt) crt.style.display = g.film_grain_scanline && !ac.reduce_flicker ? '' : 'none';
    if (scan) scan.style.display = ac.reduce_flicker ? 'none' : '';
    AU.applyVolume(a);
    S.sensIdx = Math.max(0, Math.min(SENS_STEPS.length - 1, Math.round(c.mouse_sensitivity * 5) - 1));
    var el = $('mz-sens'); if (el) el.textContent = (S.sensIdx + 1) + '/' + SENS_STEPS.length;
    document.body.classList.toggle('mzs-no-hints', !c.show_key_hints);
    document.body.classList.toggle('mzs-no-subs', !gm.subtitles);
    document.body.classList.toggle('mzs-sub-small', gm.subtitle_size === 'small');
    document.body.classList.toggle('mzs-sub-large', gm.subtitle_size === 'large');
    document.body.classList.toggle('mzs-high-contrast', !!ac.high_contrast_ui);
    document.body.classList.toggle('mzs-cb-protanopia', ac.colorblind_mode === 'protanopia');
    document.body.classList.toggle('mzs-cb-tritanopia', ac.colorblind_mode === 'tritanopia');
    document.documentElement.lang = gm.language === 'zh_CN' ? 'zh-CN' : 'zh-Hant';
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
    root.setProperty('--red', p.redHell * (setSanFx == null ? 1 : setSanFx));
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
    if (setNoJumpscare) return;
    var t = performance.now();
    if (t - S.lastScareAt < 1600) return;
    S.lastScareAt = t;
    drawFace(variant || 0);
    var el = $('mz-face');
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    if (setProximity) AU.scare();
    setTimeout(function () { el.classList.remove('on'); }, 360);
  }

  /* ---------------- 大廳 / 連線 ---------------- */
  function lobbyMsg(s, bad) { $('mz-lobby-msg').textContent = s; $('mz-lobby-msg').style.color = bad ? '#c98a6c' : '#8fbf98'; }
  function wsURL(code, name) {
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    var av = (window.MZAvatars && window.MZAvatars.selected()) || '';
    return proto + '//' + location.host + '/ws/maze?code=' + encodeURIComponent(code) +
      '&name=' + encodeURIComponent(name) + '&avatar=' + encodeURIComponent(av);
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
      if (S.menu) netMenuHide();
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
        if (S.menu) netMenuHide();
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
      var pr = S.profiles.get(p.id);
      var aid = (pr && pr.avatar) || (window.MZAvatars ? window.MZAvatars.defaultId() : '');
      var g = makeGhost(aid); R.worldGroup.add(g); R.ghostGroup.set(p.id, g);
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
    S.profiles = new Map();
    list.forEach(function (p) { S.profiles.set(p.id, p); });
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
    if (S.menu) netMenuHide();
    S.phase = 'playing'; S.seed = m.seed; S.tier = m.tier;
    S.hasLookPos = false; // 開局重建免按鍵視角基準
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
    // 這裡的自動鎖定多半會被拒。不必按鍵：移動滑鼠即可轉視角；
    // 點畫面鎖定只是額外的無邊界體驗，成功與否都不影響操作。
    lockPointer();
    showClue('滑鼠：移動即轉視角（免按鍵）；點畫面可鎖定無邊界轉向', false);
  }

  function onEnd(m) {
    if (S.menu) netMenuHide();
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
    if (L3) L3.setActive(true);
  }
  function hideScreen() {
    $('mz-screen').classList.add('hide');
    if (L3) L3.setActive(false);
  }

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

  /* ---------------- ESC 選單（聯機中：繼續 / 選項 / 操作說明 / 離開房間） ----------------
     聯機沒有「暫停世界」這回事：選單打開時角色原地站定（20Hz 持續送零輸入），
     其他人照常走。設定面板（z-index 9999）蓋在選單之上，關閉後把焦點還給選單。 */
  function netMenuShow(view) {
    var el = $('mz-pause'); if (!el) return;
    S.menu = true; S.menuView = view || 'menu';
    el.classList.add('on'); el.setAttribute('aria-hidden', 'false');
    Array.prototype.forEach.call(el.querySelectorAll('.mz-pause-view'), function (v) {
      v.classList.toggle('on', v.getAttribute('data-view') === S.menuView);
    });
    if (S.menuView === 'menu') { var d = $('mz-pause-desc'); if (d) d.textContent = '↑ ↓ 選擇 · Enter 確認 · Esc 繼續'; }
    netMenuFocus();
  }
  function netMenuFocus() {
    var el = $('mz-pause'); if (!el || !S.menu) return;
    var target = S.menuView === 'confirm' ? $('mz-pm-leave-no')
      : S.menuView === 'help' ? $('mz-pm-help-back') : $('mz-pm-resume');
    if (target) { try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); } }
  }
  function netMenuHide() {
    var el = $('mz-pause');
    S.menu = false; S.keys = {};
    if (el) { el.classList.remove('on'); el.setAttribute('aria-hidden', 'true'); }
  }
  function openNetMenu() {
    if (S.phase !== 'playing' || S.menu) return;
    S.keys = {};
    // 放開所有「按住」類輸入（合閘 / 救援），免得選單開著時還在幫別人按
    if (S.holding) { S.holding = false; send({ t: 'hold', on: false }); }
    if (S.rescueTarget !== null) { send({ t: 'rescue', on: false, target: S.rescueTarget }); S.rescueTarget = null; }
    if (document.pointerLockElement) document.exitPointerLock();
    netMenuShow('menu');
  }
  function closeNetMenu() {
    if (!S.menu) return;
    netMenuHide();
    if (S.phase === 'playing') { S.hasLookPos = false; lockPointer(); }
  }
  // 離開房間：主動關閉 WS 並回到大廳（不經過 onclose 的「連線中斷」分支）
  function leaveRoom() {
    netMenuHide();
    var wasHost = !!S.host;
    S.phase = 'lobby'; S.loopFrozen = false;
    var ws = S.ws; S.ws = null;
    if (ws) { try { ws.onclose = null; ws.close(); } catch (e) { } }
    if (document.pointerLockElement) document.exitPointerLock();
    var card = $('mz-endcard'); if (card) card.remove();
    S.vault = new MZ.Vault(3);
    S.holding = false; S.rescueTarget = null; S.downedIds.clear();
    $('mz-start').disabled = true;
    showScreen('已離開房間' + (wasHost ? '（房主已轉交給其他隊友）' : '') + '。可以重新建立或加入房間。');
  }
  function netMenuKey(e) {
    var el = $('mz-pause'); if (!el) return;
    var view = el.querySelector('.mz-pause-view.on');
    var items = view ? Array.prototype.slice.call(view.querySelectorAll('.mz-pm-item')) : [];
    if (!items.length) return;
    var cur = items.indexOf(document.activeElement);
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      e.preventDefault();
      var step = e.code === 'ArrowDown' ? 1 : -1;
      items[(cur + step + items.length) % items.length].focus();
      return;
    }
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
      e.preventDefault();
      (cur >= 0 ? items[cur] : items[0]).click();
      return;
    }
    if (e.code === bound('pause') || e.code === 'Escape') {
      e.preventDefault();
      if (S.menuView === 'menu') closeNetMenu(); else netMenuShow('menu');
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'Tab') e.preventDefault();
  }
  function bindNetMenu() {
    var el = $('mz-pause'); if (!el) return;
    var on = function (id, fn) { var b = $(id); if (b) b.onclick = fn; };
    on('mz-pm-resume', closeNetMenu);
    on('mz-pm-settings', function () { if (SET) SET.show(); });
    on('mz-pm-help', function () { netMenuShow('help'); });
    on('mz-pm-help-back', function () { netMenuShow('menu'); });
    on('mz-pm-leave', function () { netMenuShow('confirm'); });
    on('mz-pm-leave-no', function () { netMenuShow('menu'); });
    on('mz-pm-leave-yes', leaveRoom);
    var desc = $('mz-pause-desc');
    Array.prototype.forEach.call(el.querySelectorAll('.mz-pm-item[data-desc]'), function (b) {
      var set = function () { if (desc) desc.textContent = b.getAttribute('data-desc'); };
      b.addEventListener('mouseenter', set);
      b.addEventListener('focus', set);
    });
  }

  /* ---------------- 輸入 ---------------- */
  function bindInput() {
    var sensEl = $('mz-sens');
    if (sensEl) sensEl.textContent = (S.sensIdx + 1) + '/' + SENS_STEPS.length;
    document.addEventListener('keydown', function (e) {
      if (SET && SET.isOpen()) { S.keys[e.code] = false; return; }
      if (e.defaultPrevented) return;     // 已被設定面板（capture）處理掉的按鍵，不再進選單
      if (S.menu) { netMenuKey(e); return; }
      S.keys[e.code] = true;
      AU.unlock();
      // 轉視角靈敏度：[ ] 或 - = 增減檔位（同步回設定面板）
      if (e.code === 'BracketLeft' || e.code === 'Minus') {
        setSens(S.sensIdx - 1);
        if (SET) SET.set('controls.mouse_sensitivity', (S.sensIdx + 1) / 5);
      }
      if (e.code === 'BracketRight' || e.code === 'Equal') {
        setSens(S.sensIdx + 1);
        if (SET) SET.set('controls.mouse_sensitivity', (S.sensIdx + 1) / 5);
      }
      if (S.phase !== 'playing') return;
      if (e.code === bound('pause')) { e.preventDefault(); openNetMenu(); return; }
      if (e.code === bound('flashlight')) {
        S.flashWanted = !S.flashWanted; send({ t: 'flash', on: S.flashWanted }); AU.tape();
      }
      if (e.code === bound('interact')) {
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
      if (e.code === bound('interact')) {
        S.holding = false; send({ t: 'hold', on: false });
        if (S.rescueTarget !== null) { send({ t: 'rescue', on: false, target: S.rescueTarget }); S.rescueTarget = null; }
      }
    });
    // 視角：① Pointer Lock（移動即轉，無邊界）② 未鎖定時也直接用滑鼠位移轉視角（免按鍵）
    function applyLook(dx, dy) {
      var sens = SENS_STEPS[S.sensIdx];
      S.yaw -= dx * sens;
      S.pitch = MZ.clamp((S.pitch || 0) - (setInvertY ? -dy : dy) * sens, -1.2, 1.2);
    }
    document.addEventListener('mousemove', function (e) {
      if (S.phase !== 'playing' || S.menu) return;
      if (document.pointerLockElement === $('mz-canvas')) {
        S.hasLookPos = false;
        applyLook(e.movementX || 0, e.movementY || 0);
        return;
      }
      // movementX/Y 為相對於上一個滑鼠事件的位移；部分環境為 0，退回 client 座標差。
      // 兩個來源只取其一，避免重複累加。
      var dx = 0, dy = 0;
      if ((e.movementX || 0) !== 0 || (e.movementY || 0) !== 0) {
        dx = e.movementX || 0; dy = e.movementY || 0;
      } else if (S.hasLookPos) {
        dx = e.clientX - S.lookX; dy = e.clientY - S.lookY;
      }
      S.lookX = e.clientX; S.lookY = e.clientY; S.hasLookPos = true;
      if (dx || dy) applyLook(dx, dy);
    });
    $('mz-canvas').addEventListener('mousedown', function (e) {
      if (e.button !== 0 || S.phase !== 'playing') return;
      if (document.pointerLockElement === $('mz-canvas')) return;
      S.dragLook = true; S.dragCX = e.clientX; S.dragCY = e.clientY;
    });
    document.addEventListener('mouseup', function () { S.dragLook = false; });
    $('mz-canvas').addEventListener('click', function () {
      if (S.phase === 'playing' && !(SET && SET.isOpen())) lockPointer();
    });
    var setBtn = $('mz-set-open'), hudSet = $('mz-hud-set');
    if (setBtn && SET) setBtn.onclick = function () { SET.show(); };
    if (hudSet && SET) hudSet.onclick = function () { SET.show(); };
    // 20Hz input
    setInterval(function () {
      if (S.phase !== 'playing' || !S.ws || S.ws.readyState !== 1) return;
      if (S.menu) {
        // 選單開啟時：持續送「零輸入」讓服務端把角色停在原地（聯機不暫停世界，但人不會自己往前走）
        S.ws.send(MZ.Proto.packInput(0, 0, S.yaw, S.flashWanted ? F.LIGHT_ON : 0, (S.seq = (S.seq || 0) + 1) & 255));
        return;
      }
      var f = 0, k = S.keys;
      var fwd = (k[bound('forward')] ? 1 : 0) - (k[bound('backward')] ? 1 : 0);
      var side = (k[bound('right')] ? 1 : 0) - (k[bound('left')] ? 1 : 0);
      // yaw=0 朝 -Z：forward=(sin(yaw), -cos(yaw))，right=(cos(yaw), sin(yaw))
      var dx = Math.sin(S.yaw) * fwd + Math.cos(S.yaw) * side;
      var dz = -Math.cos(S.yaw) * fwd + Math.sin(S.yaw) * side;
      if (k[bound('run')] || k.ShiftRight) f |= F.SPRINT;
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
    if (S.phase !== 'playing' || !S.world) {
      if (L3) L3.tick(now);   // 等待／結算階段渲染 FBX 大廳；失敗時無動作，沿用 2D 封面
      updateGrain(); return;
    }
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
    updateExamLayer(dt);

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
      // 學生角色骨骼動畫：依實際位移在 Idle / Walk / Run 之間切換
      var U = g.userData;
      if (U.anim) {
        var gdt = U.lastT ? Math.min(0.1, Math.max(0, (now - U.lastT) / 1000)) : 0.016;
        U.lastT = now;
        var gm = (U.lastX == null) ? 0 : Math.hypot(p.x - U.lastX, p.z - U.lastZ);
        U.lastX = p.x; U.lastZ = p.z;
        var gsp = gm / gdt;
        if (gsp > 60) gsp = 0;                    // 重生瞬移：當作站定，不播跑步
        var want = (p.flags & F.DOWNED) ? 'idle' : (gsp > 4.0 ? 'run' : (gsp > 0.45 ? 'walk' : 'idle'));
        if (U.act !== want) { U.model.play(want, 0.16); U.act = want; }
        U.anim.update(gdt);
      }
    });
    R.monGroup.forEach(function (g, id) {
      var m = S.vault.interpMonster(id, rt);
      if (!m) { g.visible = false; return; }
      var U = g.userData, C = U && U.chase;
      if (C) {
        C.phase += 0.016;
        var t = R.clock;
        var glitch = Math.sin(t * 21) > 0.94 || Math.sin(t * 37) > 0.975;
        if (glitch) CHASE.glitches++;
        g.scale.x = glitch ? 1.07 : 1 + Math.sin(t * 14) * 0.018;
        g.scale.z = 1 + Math.sin(t * 19) * 0.02;
        U.parts.face.position.x = glitch ? (Math.random() * 0.05 - 0.025) : Math.sin(t * 26) * 0.005;
        C.faceMat.color.setRGB(glitch ? 1.5 : 1, glitch ? 0.82 : 1, glitch ? 0.45 : 1);
        var eyeV = glitch ? 0.32 : 0.02;
        for (var ei = 0; ei < U.eyes.length; ei++) U.eyes[ei].material.color.setRGB(eyeV * 0.4, eyeV, eyeV * 0.2);
        // 追擊中偶爾相位消失一幀：走廊忽然空了
        var near = Math.hypot(m.x - R.camera.position.x, m.z - R.camera.position.z) < 12;
        g.visible = !(near && m.state === 1 && Math.sin(C.phase * 2.7) > 0.994);
      } else {
        g.visible = true;
      }
      if (!g.visible) return;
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
    if (SET) SET.init({
      onChange: applySettings,
      onApply: applySettings,
      onOpen: function () { if (document.pointerLockElement) document.exitPointerLock(); },
      // 設定面板關閉後，若 ESC 選單還開著就把焦點還給它（鍵盤可繼續操作）
      onClose: function () { if (S.menu) netMenuFocus(); }
    });
    initRenderer(); bindInput(); bindNetMenu(); requestAnimationFrame(frame);
    if (L3) L3.init({ renderer: R.renderer, host: $('mz-screen') });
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
          dragLook: !!S.dragLook, freeLook: true, hasLookPos: !!S.hasLookPos,
          sens: SENS_STEPS[S.sensIdx], sensIdx: S.sensIdx, sensSteps: SENS_STEPS.slice(),
        };
      },
      setSens: function (idx) { setSens(idx); return SENS_STEPS[S.sensIdx]; },
      resetLookBaseline: function () { S.hasLookPos = false; },
      settings: function () { return SET ? JSON.parse(JSON.stringify(SET.state)) : null; },
      openSettings: function () { if (SET) SET.show(); },
      /** ESC 選單（回歸測試用）：開 / 關 / 切子頁 / 離開房間 */
      menu: {
        open: openNetMenu, close: closeNetMenu, show: netMenuShow, leave: leaveRoom,
        state: function () {
          var el = $('mz-pause'), view = el && el.querySelector('.mz-pause-view.on');
          return {
            open: !!S.menu, view: S.menuView || null,
            items: view ? Array.prototype.map.call(view.querySelectorAll('.mz-pm-item'), function (b) { return b.id; }) : [],
            focus: (document.activeElement && document.activeElement.id) || null
          };
        }
      },
      /** 考場層狀態（回歸測試用）*/
      examState: function () {
        var E = R.exam;
        return {
          name: EXAM_NAME, score: EXAM_SCORE, line: EXAM_LINE,
          wall: !!E.wall, tubes: E.tubes.length,
          dust: !!E.dust, dustCount: E.dust ? E.dust.geometry.attributes.position.count : 0,
          ring: !!E.ring,
          glyphObjs: E.glyphs.length, gridObjs: E.ceilingGrid.length,
          railObjs: E.rails.length, crtObjs: E.crts.length,
          tubeColor: E.tubes.length ? E.tubes[0].mat.color.getHexString() : null,
          paperSize: E.paperMat && E.paperMat.map ?
            E.paperMat.map.image.width + 'x' + E.paperMat.map.image.height : null
        };
      },
      /** 追擊實體狀態（回歸測試用）*/
      chaseState: function () {
        var first = R.monGroup.values().next().value;
        if (!first) return { built: false, monsters: 0 };
        var U = first.userData;
        return {
          built: true, monsters: R.monGroup.size, height: U.height,
          faceTex: CHASE.faceTex ? CHASE.faceTex.image.width + 'x' + CHASE.faceTex.image.height : null,
          skinTex: CHASE.skinTex ? CHASE.skinTex.image.width + 'x' + CHASE.skinTex.image.height : null,
          facePlane: !!U.parts.face, eyeCount: U.eyes.length,
          faceX: +U.parts.face.position.x.toFixed(4),
          armLen: +U.parts.armL.geometry.parameters.height.toFixed(2),
          legLen: +U.parts.legL.geometry.parameters.height.toFixed(2),
          shirtColor: U.chase.shirt.color.getHexString(),
          phase: +U.chase.phase.toFixed(2), glitches: CHASE.glitches,
          visible: first.visible, scaleX: +first.scale.x.toFixed(3)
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
          lobby3d: L3 ? L3.state() : null,
          menu: !!S.menu,
          avatar: window.MZAvatars ? window.MZAvatars.selected() : null,
          externalRefs: 0,
        };
      },
    };
    // 角色選擇列（與單機版共用同一份選擇，存 localStorage）
    if (window.MZAvatars) {
      window.MZAvatars.picker($('mz-avatars'), function (id) {
        if (L3) L3.setAvatar(id);
        if (S.ws && S.phase === 'lobby') send({ t: 'avatar', avatar: id });
      });
    }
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
