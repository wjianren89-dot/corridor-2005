/* ============================================================================
 * avatars.js — 《長廊 · 2005》學生角色選擇與 GLB 實例化（單機 / 聯機共用）
 *
 * 資產由 build-lobby3d.cjs 以 base64 內聯進 window.__MZ_AVATARS__：
 *   { default, license, lobby:{pos,yaw}, list:[{id,name,sub,height,source,b64}] }
 * 每個 GLB 都是 Polyfork 的低多邊形角色（CC BY 4.0），帶 Idle / Walk / Run 骨骼動畫，
 * 已由 tools/glb_slim.py 壓縮並移除 NORMAL（大廳材質執行期 computeVertexNormals）。
 *
 * 對外（window.MZAvatars）：
 *   list() / get(id) / selected() / select(id)
 *   instance(id, opts, cb) → { group, mixer, actions:{idle,walk,run}, play(name), tris, height }
 *   picker(el, onChange)  → 在大廳/標題面板渲染角色選擇列
 * ==========================================================================*/
(function () {
  'use strict';
  var THREE = window.THREE;
  var RAW = window.__MZ_AVATARS__ || { list: [], default: '' };
  var LIST = (RAW.list || []).filter(function (m) { return m && m.id && m.b64; });
  var BY_ID = {};
  LIST.forEach(function (m) { BY_ID[m.id] = m; });
  var STORE_KEY = RAW.storeKey || 'mz_avatar_v1';
  var DEFAULT_ID = BY_ID[RAW.default] ? RAW.default : (LIST[0] && LIST[0].id) || '';
  var buffers = {};      // id -> ArrayBuffer（base64 只解一次）

  function getMeta(id) { return BY_ID[id] || null; }
  function list() {
    return LIST.map(function (m) {
      return { id: m.id, name: m.name, sub: m.sub || '', height: m.height, source: m.source || '' };
    });
  }
  function readSaved() {
    try { return window.localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }
  function selected() {
    var s = readSaved();
    return BY_ID[s] ? s : DEFAULT_ID;
  }
  function select(id) {
    if (!BY_ID[id]) return false;
    try { window.localStorage.setItem(STORE_KEY, id); } catch (e) { }
    return true;
  }

  function bufferOf(id) {
    if (buffers[id]) return buffers[id];
    var b64 = BY_ID[id].b64;
    var bin = atob(b64), len = bin.length, bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    buffers[id] = bytes.buffer;
    return buffers[id];
  }

  function parse(id, cb) {
    if (!BY_ID[id]) { cb(new Error('unknown avatar: ' + id)); return; }
    if (!window.GLTFLoader) { cb(new Error('GLTFLoader 未載入')); return; }
    var buf;
    try { buf = bufferOf(id); } catch (e) { cb(e); return; }
    try {
      new window.GLTFLoader().parse(buf, '', function (gltf) { cb(null, gltf); }, function (err) {
        cb(err || new Error('parse failed: ' + id));
      });
    } catch (e) { cb(e); }
  }

  /* 建立一個可獨立驅動的實例。opts:
   *   mode: 'maze'（預設，暗處用無光照 Basic） | 'lobby'（受光大廳，Standard）
   *   tint: Basic 模式的整體明暗（預設 0x9a9a8e）
   *   height: 覆蓋目標身高（公尺） */
  function instance(id, opts, cb) {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    opts = opts || {};
    parse(id, function (err, gltf) {
      if (err) { if (cb) cb(err); return; }
      try {
        var root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        if (!root) throw new Error('empty gltf scene');

        // 依綁定姿勢的包圍盒把人形縮到目標身高，腳底貼 y=0
        var box = new THREE.Box3().setFromObject(root);
        var h0 = Math.max(0.01, box.max.y - box.min.y);
        var target = opts.height || BY_ID[id].height || 1.66;
        var sc = target / h0;
        root.scale.setScalar(sc);
        root.position.y = -box.min.y * sc;

        var lobby = opts.mode === 'lobby';
        var tint = (opts.tint == null) ? 0x9a9a8e : opts.tint;
        var tris = 0;
        root.traverse(function (o) {
          if (!o.isMesh) return;
          o.frustumCulled = false;                 // 骨骼動畫的包圍球不可靠
          o.castShadow = false; o.receiveShadow = false;
          var g = o.geometry;
          if (g) {
            if (g.index) tris += g.index.count / 3;
            else if (g.attributes && g.attributes.position) tris += g.attributes.position.count / 3;
            if (lobby && !g.attributes.normal) g.computeVertexNormals();
          }
          var hasColor = !!(g && g.attributes && g.attributes.color);
          var mat;
          if (lobby) {
            mat = new THREE.MeshStandardMaterial({
              vertexColors: hasColor, color: hasColor ? 0xffffff : 0x8a8a80,
              roughness: 0.92, metalness: 0, fog: true
            });
          } else {
            mat = new THREE.MeshBasicMaterial({
              vertexColors: hasColor, color: hasColor ? tint : 0x8a8a80,
              fog: true
            });
          }
          o.material = mat;
        });

        var mixer = new THREE.AnimationMixer(root);
        var actions = {};
        var clips = (gltf.animations || []);
        for (var i = 0; i < clips.length; i++) {
          var key = String(clips[i].name || '').toLowerCase();
          if (key === 'idle' || key === 'walk' || key === 'run') {
            var act = mixer.clipAction(clips[i]);
            act.enabled = true;
            actions[key] = act;
          }
        }
        var cur = null;
        function play(name, fade) {
          var next = actions[name] || actions.idle || actions.walk || actions.run;
          if (!next || next === cur) return;
          var m = Math.max(0, fade == null ? 0.18 : fade);
          if (cur) cur.fadeOut(m);
          next.reset();
          if (m > 0) next.fadeIn(m);
          next.play();
          cur = next;
        }
        if (actions.idle) play('idle', 0);
        else if (actions.walk) play('walk', 0);

        var inst = {
          group: root, mixer: mixer, actions: actions, play: play,
          tris: Math.round(tris), height: target, scale: sc,
          anims: clips.map(function (c) { return c.name; })
        };
        if (cb) cb(null, inst);
      } catch (e) { if (cb) cb(e); }
    });
  }

  /* 角色選擇列：把 chips 灌進 el，點擊即選取並回呼 onChange(id) */
  function picker(el, onChange) {
    if (!el) return null;
    function paint() {
      var cur = selected();
      el.innerHTML = '';
      LIST.forEach(function (m) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'mz-av' + (m.id === cur ? ' on' : '');
        b.setAttribute('data-avatar', m.id);
        b.title = (m.sub ? m.sub + ' · ' : '') + m.name;
        b.textContent = m.name;
        b.onclick = function (ev) {
          ev.preventDefault();
          select(m.id);
          Array.prototype.forEach.call(el.children, function (c) {
            c.classList.toggle('on', c.getAttribute('data-avatar') === m.id);
          });
          if (onChange) onChange(m.id);
        };
        el.appendChild(b);
      });
    }
    paint();
    return { refresh: paint, el: el };
  }

  function credit() { return RAW.license || '角色模型：Polyfork（CC BY 4.0）'; }

  window.MZAvatars = {
    list: list, get: getMeta, selected: selected, select: select,
    instance: instance, picker: picker, credit: credit, defaultId: function () { return DEFAULT_ID; }
  };
})();
