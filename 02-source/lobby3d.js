/* ============================================================================
 * lobby3d.js — 《長廊 · 2005》联机等待大厅 3D 场景
 *
 * 由 HorrorLevel.fbx 转成 GLB 后内联为 base64 注入：
 *   window.__MZ_LOBBY_GLB__  /  window.__MZ_LOBBY_CFG__
 * 本模块只依赖 window.THREE 与 window.GLTFLoader，与主游戏共用同一个 WebGLRenderer，
 * 不产生任何外部网络请求；加载失败时静默回退到原有 2D 动态封面。
 *
 * 对游戏主模块暴露：
 *   window.MZLobby3D.init({ renderer, host })
 *   window.MZLobby3D.setActive(bool)
 *   window.MZLobby3D.tick(now)
 *   window.MZLobby3D.state()
 * ==========================================================================*/
(function () {
  'use strict';
  var THREE = window.THREE;
  if (!THREE) return;

  var L = {
    ready: false, active: true, tried: false, error: null,
    renderer: null, host: null, scene: null, camera: null,
    root: null, cfg: null, loadedBytes: 0, meshes: 0, tris: 0,
    t0: 0, clock: 0, lastT: 0, avatar: null, avatarSeq: 0,
    walk: null, keys: {}
  };

  function b64ToBuffer(b64) {
    var bin = atob(b64), len = bin.length, bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function defaultCfg() {
    return {
      camera: [0, 1.65, 6], target: [0, 1.5, 0],
      fov: 68, scale: 1, offset: [0, 0, 0],
      drift: 0.55, sway: 0.10
    };
  }

  function applyCfg() {
    if (!L.root || !L.cfg) return;
    var c = L.cfg;
    var sc = c.scale || 1;
    L.root.scale.setScalar(sc);
    L.root.position.set(c.offset ? c.offset[0] : 0, c.offset ? c.offset[1] : 0, c.offset ? c.offset[2] : 0);
    var cp = c.camera || [0, 1.65, 6], tp = c.target || [0, 1.5, 0];
    L.camera.fov = c.fov || 68;
    L.camera.position.set(cp[0], cp[1], cp[2]);
    L.camera.lookAt(tp[0], tp[1], tp[2]);
    L.camera.updateProjectionMatrix();
    L._baseCam = cp.slice();
    L._baseTgt = tp.slice();
  }

  function setupScene(gltf) {
    L.root = gltf.scene || gltf.scenes[0];
    L.scene = new THREE.Scene();
    L.scene.background = new THREE.Color(0x030405);
    L.scene.fog = new THREE.FogExp2(0x060807, 0.026);
    L.scene.add(L.root);
    L.camera = new THREE.PerspectiveCamera(70, (window.innerWidth || 1280) / (window.innerHeight || 720), 0.05, 160);
    window.addEventListener('resize', function () {
      if (!L.camera) return;
      L.camera.aspect = (window.innerWidth || 1280) / (window.innerHeight || 720);
      L.camera.updateProjectionMatrix();
    });

    var hemi = new THREE.HemisphereLight(0x9fb5a8, 0x241c16, 0.30);
    L.scene.add(hemi);
    var key = new THREE.PointLight(0xd8c39a, 24, 26, 1.5);
    key.position.set(-2.5, 3.0, 3.5);
    L.scene.add(key);
    var red = new THREE.PointLight(0x8f1c12, 12, 16, 1.8);
    red.position.set(3.5, 2.4, -4);
    L.scene.add(red);

    L.meshes = 0; L.tris = 0;
    L.root.traverse(function (o) {
      if (!o.isMesh) return;
      L.meshes++;
      var g = o.geometry;
      if (g && g.index) L.tris += g.index.count / 3;
      else if (g && g.attributes && g.attributes.position) L.tris += g.attributes.position.count / 3;
      // 大廳只做背景，關掉陰影開銷；貼圖色彩空間由 GLTFLoader 正確設定
      o.castShadow = false; o.receiveShadow = false;
      if (o.material) {
        var mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) { if (m.map) m.map.anisotropy = 4; });
      }
    });
    L.tris = Math.round(L.tris);

    applyCfg();
    L.ready = true;
    if (L.host) L.host.classList.add('mz-lobby3d-on');
    document.body.classList.add('mz-lobby3d-on');
    // 教室裡站著的學生＝玩家自己（讀取上次選擇；GLB 失敗時只是沒有角色，不影響大廳）
    if (window.MZAvatars) setAvatar(window.MZAvatars.selected());
  }

  /* ---------------- 玩家自己：站在教室裡的學生 ---------------- */
  /* 導航：window.__MZ_LOBBY_NAV__ 是 tools/lobby_nav.py 由 GLB 產生的可走位圖
   * （每格 1 bit，已按半身半徑膨脹）。執行期只查角色中心所在格，沒有導航資料時不限制。 */
  var WALK_SPEED = 1.3, RUN_SPEED = 3.2, TURN_RATE = 11, MOVE_STEP = 0.06;
  var NAV = null, NAV_BITS = null, NAV_TRIED = false;

  function navData() {
    if (NAV_TRIED) return NAV;
    NAV_TRIED = true;
    var n = window.__MZ_LOBBY_NAV__;
    if (!n || !n.data || !(n.cell > 0) || !(n.w > 0) || !(n.h > 0)) return null;
    var bin = atob(n.data), len = bin.length, bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    NAV_BITS = bytes; NAV = n;
    return NAV;
  }

  function walkable(x, z) {
    var n = navData();
    if (!n) return true;
    var gx = Math.floor((x - n.x0) / n.cell), gz = Math.floor((z - n.z0) / n.cell);
    if (gx < 0 || gz < 0 || gx >= n.w || gz >= n.h) return false;
    var i = gz * n.w + gx;
    return ((NAV_BITS[i >> 3] >> (i & 7)) & 1) === 1;
  }

  // 出生點若落在課桌裡（模型／配置改動後），就近吸附到可走格中心
  function snapWalkable(x, z) {
    if (walkable(x, z)) return [x, z];
    var n = navData();
    if (!n) return [x, z];
    var gx0 = Math.floor((x - n.x0) / n.cell), gz0 = Math.floor((z - n.z0) / n.cell);
    var best = null, bd = 1e9;
    for (var dz = -5; dz <= 5; dz++) {
      for (var dx = -5; dx <= 5; dx++) {
        var gx = gx0 + dx, gz = gz0 + dz;
        if (gx < 0 || gz < 0 || gx >= n.w || gz >= n.h) continue;
        var i = gz * n.w + gx;
        if (((NAV_BITS[i >> 3] >> (i & 7)) & 1) === 0) continue;
        var cx = n.x0 + (gx + 0.5) * n.cell, cz = n.z0 + (gz + 0.5) * n.cell;
        var d = (cx - x) * (cx - x) + (cz - z) * (cz - z);
        if (d < bd) { bd = d; best = [cx, cz]; }
      }
    }
    return best || [x, z];
  }

  /* 只在 3D 大廳啟用時接管走動鍵；輸入框打字、設定面板開啟時不接管。
   * 方向以監視器鏡頭為準：W／↑ 往教室前方（-Z），S／↓ 往後，A／D 左右。 */
  var MOVE_KEYS = {
    KeyW: 1, KeyS: 1, KeyA: 1, KeyD: 1,
    ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1,
    ShiftLeft: 1, ShiftRight: 1
  };

  function typingIn(e) {
    var t = e.target;
    if (!t || !t.tagName) return false;
    var tag = t.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || !!t.isContentEditable;
  }

  function modalOpen() {
    var st = document.getElementById('mz-settings');
    return !!(st && st.classList.contains('on'));
  }

  function onKey(e, down) {
    if (!MOVE_KEYS[e.code]) return;
    if (!down) { L.keys[e.code] = false; return; }
    if (!L.active || !L.ready || modalOpen() || typingIn(e)) return;
    if (!L.avatar || !L.avatar.ready) return;
    L.keys[e.code] = true;
    if (e.code.indexOf('Arrow') === 0) e.preventDefault();
  }
  window.addEventListener('keydown', function (e) { onKey(e, true); });
  window.addEventListener('keyup', function (e) { onKey(e, false); });
  window.addEventListener('blur', function () { L.keys = {}; });
  document.addEventListener('visibilitychange', function () { if (document.hidden) L.keys = {}; });

  function setAvatar(id) {
    if (!L.scene) return;
    if (L.avatar && L.avatar.id === id && L.avatar.ready) return;
    if (!id || !window.MZAvatars) return;
    var seq = (L.avatarSeq = (L.avatarSeq || 0) + 1);
    window.MZAvatars.instance(id, { mode: 'lobby' }, function (err, inst) {
      if (seq !== L.avatarSeq) return;      // 已切換到別的選擇，丟棄這次結果
      if (err || !inst) {
        L.avatar = { id: id, ready: false, error: String(err && err.message || err || 'err'), tris: 0 };
        return;
      }
      if (L.avatar && L.avatar.group) L.scene.remove(L.avatar.group);
      var spot = (window.__MZ_AVATARS__ && window.__MZ_AVATARS__.lobby) || {};
      var pos = spot.pos || [0.88, 0, 0.6];
      var yaw = spot.yaw == null ? 0 : spot.yaw;
      // 第一次進來用出生點；之後換人（或重新進入大廳）留在原地，不把人瞬移回原點
      var w = L.walk;
      if (!w) {
        var s0 = snapWalkable(pos[0], pos[2]);
        w = L.walk = { x: s0[0], z: s0[1], yaw: yaw, speed: 0, animSpeed: 0, anim: 'idle' };
      } else if (!walkable(w.x, w.z)) {
        var s1 = snapWalkable(w.x, w.z);
        w.x = s1[0]; w.z = s1[1];
      }
      inst.group.position.set(w.x, pos[1] || 0, w.z);
      inst.group.rotation.y = w.yaw;
      L.scene.add(inst.group);
      inst.play(w.anim || 'idle', 0);
      L.avatar = {
        id: id, ready: true, error: null, tris: inst.tris, name: inst.name || id,
        group: inst.group, mixer: inst.mixer, inst: inst
      };
      L.lastT = 0;
    });
  }

  /* 每幀：讀走動鍵 → 加減速 → 逐小步沿軸滑動（撞到課桌就停住該軸，可貼著桌子滑行）→
   * 面向移動方向 → 依實際速度切 Idle / Walk / Run */
  function moveAvatar(dt) {
    var a = L.avatar;
    if (!a || !a.ready || !a.group || !dt) return;
    var w = L.walk;
    if (!w) return;
    var k = modalOpen() ? {} : L.keys;
    var f = ((k.KeyW || k.ArrowUp) ? 1 : 0) - ((k.KeyS || k.ArrowDown) ? 1 : 0);
    var s = ((k.KeyD || k.ArrowRight) ? 1 : 0) - ((k.KeyA || k.ArrowLeft) ? 1 : 0);
    var run = !!(k.ShiftLeft || k.ShiftRight);
    var mx = s, mz = -f, len = Math.sqrt(mx * mx + mz * mz);
    if (len > 0) { mx /= len; mz /= len; }

    var target = len > 0 ? (run ? RUN_SPEED : WALK_SPEED) : 0;
    w.speed += (target - w.speed) * Math.min(1, dt * (len > 0 ? 9 : 12));
    if (len === 0 && w.speed < 0.03) w.speed = 0;

    var moved = 0;
    if (len > 0) {
      // 模型正面朝 +Z：rotation.y = atan2(dirX, dirZ)
      var want = Math.atan2(mx, mz);
      var d = want - w.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      var maxTurn = TURN_RATE * dt;
      w.yaw += Math.abs(d) <= maxTurn ? d : (d > 0 ? maxTurn : -maxTurn);
      if (w.yaw > Math.PI) w.yaw -= Math.PI * 2;
      else if (w.yaw < -Math.PI) w.yaw += Math.PI * 2;

      var dist = w.speed * dt;
      var steps = Math.max(1, Math.ceil(dist / MOVE_STEP));
      var sx = mx * dist / steps, sz = mz * dist / steps, x0 = w.x, z0 = w.z;
      for (var i = 0; i < steps; i++) {
        if (walkable(w.x + sx, w.z)) w.x += sx;
        if (walkable(w.x, w.z + sz)) w.z += sz;
      }
      moved = Math.sqrt((w.x - x0) * (w.x - x0) + (w.z - z0) * (w.z - z0));
    }
    // 實際速度（被課桌擋住時為 0）驅動動畫，才不會原地踏步
    var actual = dt > 0 ? moved / dt : 0;
    w.animSpeed += (actual - w.animSpeed) * Math.min(1, dt * 14);
    if (len === 0 && w.animSpeed < 0.02) w.animSpeed = 0;

    a.group.position.x = w.x;
    a.group.position.z = w.z;
    a.group.rotation.y = w.yaw;

    var next = w.animSpeed > 2.0 ? 'run' : (w.animSpeed > 0.22 ? 'walk' : 'idle');
    if (next !== w.anim) {
      w.anim = next;
      a.inst.play(next, next === 'idle' ? 0.2 : 0.14);
    }
    var acts = a.inst && a.inst.actions;
    if (next === 'walk' && acts && acts.walk) {
      acts.walk.timeScale = Math.max(0.6, Math.min(1.5, w.animSpeed / 1.0));   // 步伐節奏對上移動速度
    } else if (next === 'run' && acts && acts.run) {
      acts.run.timeScale = Math.max(0.75, Math.min(1.4, w.animSpeed / 2.8));
    }
  }

  function fail(err) {
    L.error = String(err && err.message || err || 'unknown');
    L.ready = false;
    document.body.classList.remove('mz-lobby3d-on');
    // 失敗時保留原有 2D 封面，不加 class
  }

  function init(opts) {
    if (L.tried) return L;
    L.tried = true;
    opts = opts || {};
    L.renderer = opts.renderer || null;
    L.host = opts.host || document.getElementById('mz-screen');
    L.cfg = window.__MZ_LOBBY_CFG__ || defaultCfg();
    L.t0 = performance.now();

    var b64 = window.__MZ_LOBBY_GLB__;
    if (!b64 || !window.GLTFLoader || !L.renderer) { fail('缺少 GLB / GLTFLoader / renderer'); return L; }
    try {
      var buf = b64ToBuffer(b64);
      L.loadedBytes = buf.byteLength;
      new window.GLTFLoader().parse(buf, '', setupScene, fail);
    } catch (e) { fail(e); }
    return L;
  }

  function setActive(on) {
    L.active = !!on;
    if (!L.active) L.keys = {};             // 大廳退場（開局／暫停）時放掉所有走動鍵
    if (!L.host) return;
    if (L.active && L.ready) {
      L.host.classList.add('mz-lobby3d-on');
      document.body.classList.add('mz-lobby3d-on');
    } else {
      L.host.classList.remove('mz-lobby3d-on');
      document.body.classList.remove('mz-lobby3d-on');
    }
  }

  function tick(now) {
    if (!L.ready || !L.active || !L.renderer || !L.scene) return false;
    L.clock = (now - L.t0) / 1000;
    var dt = L.lastT ? Math.min(0.1, Math.max(0, (now - L.lastT) / 1000)) : 0.016;
    // 玩家角色：鍵盤走動（WASD／方向鍵、Shift 奔跑）＋ Idle/Walk/Run 動畫
    if (L.avatar && L.avatar.ready) moveAvatar(dt);
    if (L.avatar && L.avatar.mixer) L.avatar.mixer.update(dt);
    L.lastT = now;
    var c = L.cfg, cp = L._baseCam, tp = L._baseTgt;
    var drift = c.drift == null ? 0.55 : c.drift;
    var sway = c.sway == null ? 0.10 : c.sway;
    // 緩慢前後推進 + 輕微左右搖擺，像監視器固定機位的呼吸感
    L.camera.position.set(
      cp[0] + Math.sin(L.clock * 0.21) * sway,
      cp[1] + Math.sin(L.clock * 0.17) * 0.035,
      cp[2] + Math.sin(L.clock * 0.13) * drift
    );
    L.camera.lookAt(tp[0] + Math.sin(L.clock * 0.11) * 0.18, tp[1], tp[2]);
    var prevExp = L.renderer.toneMappingExposure;
    L.renderer.toneMappingExposure = c.exposure || 0.72;
    L.renderer.render(L.scene, L.camera);
    L.renderer.toneMappingExposure = prevExp;
    return true;
  }

  function state() {
    return {
      ready: L.ready, active: L.active, tried: L.tried, error: L.error,
      bytes: L.loadedBytes, meshes: L.meshes, tris: L.tris,
      camera: L.camera ? L.camera.position.toArray().map(function (v) { return +v.toFixed(3); }) : null,
      avatar: L.avatar ? {
        id: L.avatar.id, ready: !!L.avatar.ready, error: L.avatar.error || null,
        tris: L.avatar.tris || 0,
        x: +(L.avatar.group ? L.avatar.group.position.x : 0).toFixed(3),
        z: +(L.avatar.group ? L.avatar.group.position.z : 0).toFixed(3),
        yaw: +(L.avatar.group ? L.avatar.group.rotation.y : 0).toFixed(3),
        anim: (L.walk && L.walk.anim) || 'idle',
        speed: L.walk ? +L.walk.speed.toFixed(2) : 0,
        walkable: L.avatar.group ? walkable(L.avatar.group.position.x, L.avatar.group.position.z) : false,
        nav: !!navData()
      } : null
    };
  }

  window.MZLobby3D = {
    init: init, setActive: setActive, tick: tick, state: state, setAvatar: setAvatar,
    // 除錯 / 回歸測試用：直接取場景與相機（不參與遊戲邏輯）
    scene: function () { return L.scene; },
    camera: function () { return L.camera; },
    setView: function (camera, target, fov) {
      if (!L.cfg) return;
      L.cfg.camera = camera; L.cfg.target = target;
      if (fov) L.cfg.fov = fov;
      applyCfg();
    }
  };
})();
