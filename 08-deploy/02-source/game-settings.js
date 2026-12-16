/* ============================================================================
 * game-settings.js — 《長廊 · 2005》共用設定面板
 * 零外部依賴 / 零外部請求；由 build-maze*.cjs 內聯進兩版單檔。
 * 對外：window.MZSettings
 * ==========================================================================*/
(function () {
  'use strict';

  var KEY = 'corridor2005.settings.v1';
  var DEFAULTS = {
    graphics: {
      resolution: '1920x1080', display_mode: 'fullscreen', vsync: true,
      quality_preset: 'high', volumetric_fog_quality: 'medium',
      dust_particles: true, paper_flutter: true,
      fluorescent_flicker_intensity: 0.7, film_grain_scanline: true,
      camera_shake: true, fov: 85
    },
    audio: {
      master_volume: 0.8, sfx_volume: 0.9, ambient_volume: 0.7,
      music_volume: 0.5, voice_volume: 0.8,
      entity_proximity_sound: true, spatial_audio: true
    },
    controls: {
      mouse_sensitivity: 0.6, invert_y: false, show_key_hints: true,
      key_bindings: {
        forward: 'W', backward: 'S', left: 'A', right: 'D', run: 'Left Shift',
        interact: 'E', flashlight: 'F', crouch: 'Left Ctrl', pause: 'Esc'
      }
    },
    gameplay: {
      difficulty: 'normal', san_effect_intensity: 0.75, entity_aggression: 0.7,
      auto_save: true, hint_frequency: 'medium', language: 'zh_TW',
      subtitles: true, subtitle_size: 'medium'
    },
    accessibility: {
      colorblind_mode: 'off', reduce_flicker: false, reduce_camera_shake: false,
      high_contrast_ui: false, disable_jumpscare_closeup: false
    }
  };

  var CODE = {
    W: 'KeyW', S: 'KeyS', A: 'KeyA', D: 'KeyD', E: 'KeyE', F: 'KeyF', Q: 'KeyQ',
    'Left Shift': 'ShiftLeft', 'Right Shift': 'ShiftRight',
    'Left Ctrl': 'ControlLeft', 'Right Ctrl': 'ControlRight',
    Esc: 'Escape', Escape: 'Escape', Space: 'Space'
  };
  var LABEL = {};
  Object.keys(CODE).forEach(function (k) { LABEL[CODE[k]] = k; });

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function merge(base, saved) {
    if (!saved || typeof saved !== 'object') return clone(base);
    var out = clone(base);
    Object.keys(out).forEach(function (k) {
      if (saved[k] == null) return;
      if (typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = merge(out[k], saved[k]);
      else out[k] = saved[k];
    });
    return out;
  }
  function load() {
    try { return merge(DEFAULTS, JSON.parse(localStorage.getItem(KEY) || 'null')); }
    catch (e) { return clone(DEFAULTS); }
  }
  function get(path) { return path.split('.').reduce(function (o, k) { return o[k]; }, API.state); }
  function set(path, v) {
    var a = path.split('.'), o = API.state;
    while (a.length > 1) o = o[a.shift()];
    o[a[0]] = v;
  }
  function fmt(v, f) {
    if (f === 'pct') return Math.round(v * 100) + '%';
    if (f === 'deg') return v + '°';
    if (f === 'fixed2') return Number(v).toFixed(2);
    return String(v);
  }

  var DEFS = [
    { id: 'gfx', tab: '【畫面】', title: '畫面設定', rows: [
      { l: '解析度：', p: 'graphics.resolution', t: 'select', o: '1920x1080,1600x900,1366x768,1280x720' },
      { l: '顯示模式：', p: 'graphics.display_mode', t: 'radio', o: 'fullscreen:全螢幕,windowed:視窗,borderless:無邊框視窗' },
      { l: '垂直同步：', p: 'graphics.vsync', t: 'toggle' },
      { l: '畫質預設：', p: 'graphics.quality_preset', t: 'select', o: 'low:低,medium:中,high:高,custom:自訂' },
      { l: '體積霧品質：', p: 'graphics.volumetric_fog_quality', t: 'select', o: 'low:低,medium:中,high:高' },
      { l: '灰塵與粒子效果：', p: 'graphics.dust_particles', t: 'toggle' },
      { l: '試卷飄動效果：', p: 'graphics.paper_flutter', t: 'toggle' },
      { l: '螢光燈閃爍強度：', p: 'graphics.fluorescent_flicker_intensity', t: 'slider', min: 0, max: 1, step: 0.01, f: 'fixed2', ext: '弱 ←→ 強' },
      { l: '畫面噪點與掃描線：', p: 'graphics.film_grain_scanline', t: 'toggle' },
      { l: '攝影機晃動：', p: 'graphics.camera_shake', t: 'toggle' },
      { l: '視野（FOV）：', p: 'graphics.fov', t: 'slider', min: 70, max: 100, step: 1, f: 'deg', ext: '70° ←→ 100°' }
    ]},
    { id: 'audio', tab: '【聲音】', title: '聲音設定', rows: [
      { l: '主音量：', p: 'audio.master_volume', t: 'slider', min: 0, max: 1, step: 0.01, f: 'pct' },
      { l: '音效音量：', p: 'audio.sfx_volume', t: 'slider', min: 0, max: 1, step: 0.01, f: 'pct' },
      { l: '環境音量：', p: 'audio.ambient_volume', t: 'slider', min: 0, max: 1, step: 0.01, f: 'pct' },
      { l: '音樂音量：', p: 'audio.music_volume', t: 'slider', min: 0, max: 1, step: 0.01, f: 'pct' },
      { l: '語音音量：', p: 'audio.voice_volume', t: 'slider', min: 0, max: 1, step: 0.01, f: 'pct' },
      { l: '實體接近提示音：', p: 'audio.entity_proximity_sound', t: 'toggle' },
      { l: '3D音效：', p: 'audio.spatial_audio', t: 'toggle' }
    ]},
    { id: 'ctrl', tab: '【操作】', title: '操作設定', rows: [
      { l: '前進：', p: 'controls.key_bindings.forward', t: 'key' },
      { l: '後退：', p: 'controls.key_bindings.backward', t: 'key' },
      { l: '左移：', p: 'controls.key_bindings.left', t: 'key' },
      { l: '右移：', p: 'controls.key_bindings.right', t: 'key' },
      { l: '跑步：', p: 'controls.key_bindings.run', t: 'key' },
      { l: '互動 / 拾取：', p: 'controls.key_bindings.interact', t: 'key' },
      { l: '手電筒：', p: 'controls.key_bindings.flashlight', t: 'key' },
      { l: '蹲下 / 隱藏：', p: 'controls.key_bindings.crouch', t: 'key' },
      { l: '暫停：', p: 'controls.key_bindings.pause', t: 'key' },
      { l: '滑鼠靈敏度：', p: 'controls.mouse_sensitivity', t: 'slider', min: 0, max: 1, step: 0.01, f: 'fixed2' },
      { l: '反轉Y軸：', p: 'controls.invert_y', t: 'toggle' },
      { l: '顯示按鍵提示：', p: 'controls.show_key_hints', t: 'toggle' }
    ]},
    { id: 'game', tab: '【遊戲】', title: '遊戲設定', rows: [
      { l: '難度：', p: 'gameplay.difficulty', t: 'select', o: 'easy:簡單,normal:普通,hard:困難,nightmare:噩夢' },
      { l: 'San值效果強度：', p: 'gameplay.san_effect_intensity', t: 'slider', min: 0, max: 1, step: 0.01, f: 'fixed2' },
      { l: '實體追擊激烈程度：', p: 'gameplay.entity_aggression', t: 'slider', min: 0, max: 1, step: 0.01, f: 'fixed2' },
      { l: '自動儲存：', p: 'gameplay.auto_save', t: 'toggle' },
      { l: '提示頻率：', p: 'gameplay.hint_frequency', t: 'select', o: 'high:高,medium:中,low:低,off:無' },
      { l: '語言：', p: 'gameplay.language', t: 'select', o: 'zh_TW:繁體中文,zh_CN:簡體中文' },
      { l: '字幕：', p: 'gameplay.subtitles', t: 'toggle' },
      { l: '字幕大小：', p: 'gameplay.subtitle_size', t: 'select', o: 'small:小,medium:中,large:大' }
    ]},
    { id: 'a11y', tab: '【無障礙】', title: '無障礙設定', rows: [
      { l: '色盲模式：', p: 'accessibility.colorblind_mode', t: 'select', o: 'off:關,protanopia:紅綠色盲,tritanopia:藍黃色盲' },
      { l: '減少畫面閃爍：', p: 'accessibility.reduce_flicker', t: 'toggle' },
      { l: '減少攝影機晃動：', p: 'accessibility.reduce_camera_shake', t: 'toggle' },
      { l: '高對比介面：', p: 'accessibility.high_contrast_ui', t: 'toggle' },
      { l: '關閉突臉特寫效果：', p: 'accessibility.disable_jumpscare_closeup', t: 'toggle' }
    ]}
  ];

  var API = {
    state: load(), opts: {}, open: false, root: null, status: null, waiting: null,

    init: function (opts) {
      this.opts = opts || {};
      this.build();
      this.renderAll();
      this.apply(true);
      return this;
    },
    build: function () {
      if (this.root) return;
      var self = this, root = document.createElement('div');
      root.id = 'mz-settings'; root.className = 'mzs';
      var tabs = DEFS.map(function (d, i) {
        return '<button class="mzs-tab' + (i === 0 ? ' on' : '') + '" data-tab="' + d.id + '">' + d.tab + '</button>';
      }).join('');
      var panels = DEFS.map(function (d, i) {
        var rows = d.rows.map(function (r) {
          var ctl = '';
          if (r.t === 'select') ctl = '<span class="mzs-wrap"><select data-p="' + r.p + '"></select></span>';
          else if (r.t === 'toggle') ctl = '<span class="mzs-seg" data-p="' + r.p + '"></span>';
          else if (r.t === 'radio') ctl = '<span class="mzs-radios" data-p="' + r.p + '"></span>';
          else if (r.t === 'slider') ctl = '<span class="mzs-slider" data-p="' + r.p + '" data-min="' + r.min + '" data-max="' + r.max + '" data-step="' + r.step + '" data-f="' + r.f + '"><span class="mzs-track"><i class="mzs-fill"></i><b class="mzs-thumb"></b></span><em class="mzs-val"></em>' + (r.ext ? '<small class="mzs-ext">' + r.ext + '</small>' : '') + '</span>';
          else if (r.t === 'key') ctl = '<span class="mzs-key" data-p="' + r.p + '" tabindex="0"></span>';
          return '<div class="mzs-row"><label>' + r.l + '</label><span class="mzs-ctl">' + ctl + '</span></div>';
        }).join('');
        return '<div class="mzs-panel' + (i === 0 ? ' on' : '') + '" data-panel="' + d.id + '"><fieldset><legend>' + d.title + '</legend>' + rows + '</fieldset></div>';
      }).join('');
      root.innerHTML =
        '<div class="mzs-win">' +
          '<div class="mzs-title"><b>設　置</b><span>長廊 · 2005 / SYSTEM CONFIGURATION</span><button class="mzs-x" data-act="close">×</button></div>' +
          '<div class="mzs-tabs">' + tabs + '</div>' +
          '<div class="mzs-body">' + panels + '</div>' +
          '<div class="mzs-foot">' +
            '<button class="mzs-btn" data-act="reset">恢復預設值</button>' +
            '<button class="mzs-btn" data-act="apply">套用</button>' +
            '<button class="mzs-btn primary" data-act="ok">確定</button>' +
            '<button class="mzs-btn" data-act="cancel">取消</button>' +
            '<span class="mzs-status">設定已載入 · <b>2005/12/31 05:41</b></span>' +
          '</div>' +
        '</div>';
      document.body.appendChild(root);
      this.root = root;
      this.status = root.querySelector('.mzs-status');

      root.addEventListener('click', function (e) {
        var tab = e.target.closest('.mzs-tab');
        if (tab) {
          root.querySelectorAll('.mzs-tab').forEach(function (x) { x.classList.remove('on'); });
          root.querySelectorAll('.mzs-panel').forEach(function (x) { x.classList.remove('on'); });
          tab.classList.add('on');
          root.querySelector('[data-panel="' + tab.dataset.tab + '"]').classList.add('on');
          root.querySelector('.mzs-body').scrollTop = 0;
          return;
        }
        var act = e.target.closest('[data-act]');
        if (act) { self.action(act.dataset.act); return; }
        if (e.target === root) self.hide();
      });
      document.addEventListener('keydown', function (e) {
        if (!self.open) return;
        if (self.waiting) {
          e.preventDefault(); e.stopPropagation();
          var k;
          if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
          else if (/^Digit[0-9]$/.test(e.code)) k = e.code.slice(5);
          else k = e.key === ' ' ? 'Space' : (LABEL[e.code] || e.key);
          if (e.code !== 'Escape') set(self.waiting.dataset.p, k);
          self.waiting.classList.remove('wait');
          self.waiting.textContent = get(self.waiting.dataset.p);
          self.waiting = null;
          self.changed();
          return;
        }
        if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); self.hide(); }
        else if (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD' || e.code === 'Space') {
          e.stopPropagation();
        }
      }, true);
    },

    action: function (a) {
      if (a === 'close' || a === 'cancel') {
        if (a === 'cancel') { this.state = load(); this.renderAll(); this.apply(true); }
        this.hide(); return;
      }
      if (a === 'reset') {
        this.state = clone(DEFAULTS); this.renderAll(); this.apply(true);
        this.say('已恢復出廠設定 · <b>2005/12/31</b>'); return;
      }
      if (a === 'apply' || a === 'ok') {
        this.save(); this.apply(true);
        this.say(a === 'ok' ? '設定已寫入 · <b>重新啟動後生效</b>' : '設定已套用至目前工作階段 · <b>OK</b>');
      }
    },
    say: function (html) { if (this.status) this.status.innerHTML = html; },
    changed: function () { if (this.opts.onChange) this.opts.onChange(this.state); },
    apply: function (save) {
      if (save) { try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch (e) { } }
      if (this.opts.onApply) this.opts.onApply(this.state);
    },
    save: function () { try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch (e) { } },

    renderAll: function () {
      var self = this;
      this.root.querySelectorAll('[data-p]').forEach(function (el) {
        var p = el.dataset.p, v = get(p);
        if (el.tagName === 'SELECT') {
          var opts = DEFS.reduce(function (a, d) { return a.concat(d.rows); }, []).filter(function (r) { return r.p === p; })[0];
          el.innerHTML = '';
          (opts.o || String(v)).split(',').forEach(function (s) {
            var kv = s.split(':'), o = document.createElement('option');
            o.value = kv[0]; o.textContent = kv[1] || kv[0]; el.appendChild(o);
          });
          el.value = v;
          el.onchange = function () { set(p, el.value); self.changed(); };
        } else if (el.classList.contains('mzs-seg')) {
          el.innerHTML = '';
          [['開', true], ['關', false]].forEach(function (kv) {
            var b = document.createElement('button');
            b.textContent = kv[0]; b.className = v === kv[1] ? 'on' : '';
            b.onclick = function () {
              set(p, kv[1]);
              Array.prototype.forEach.call(el.children, function (x) { x.classList.remove('on'); });
              b.classList.add('on'); self.changed();
            };
            el.appendChild(b);
          });
        } else if (el.classList.contains('mzs-radios')) {
          el.innerHTML = '';
          var def = DEFS.reduce(function (a, d) { return a.concat(d.rows); }, []).filter(function (r) { return r.p === p; })[0];
          (def.o || '').split(',').forEach(function (s) {
            var kv = s.split(':'), b = document.createElement('button');
            b.className = 'mzs-radio' + (v === kv[0] ? ' on' : '');
            b.textContent = (v === kv[0] ? '● ' : '○ ') + kv[1];
            b.onclick = function () {
              set(p, kv[0]);
              Array.prototype.forEach.call(el.children, function (x) { x.classList.remove('on'); x.textContent = x.textContent.replace(/^●/, '○'); });
              b.classList.add('on'); b.textContent = '● ' + kv[1]; self.changed();
            };
            el.appendChild(b);
          });
        } else if (el.classList.contains('mzs-slider')) {
          var min = +el.dataset.min, max = +el.dataset.max, step = +el.dataset.step, f = el.dataset.f;
          var fill = el.querySelector('.mzs-fill'), thumb = el.querySelector('.mzs-thumb'), val = el.querySelector('.mzs-val');
          function paint() {
            var q = (+get(p) - min) / (max - min);
            fill.style.width = (q * 100) + '%'; thumb.style.left = (q * 100) + '%';
            val.textContent = fmt(get(p), f);
          }
          function move(ev) {
            var r = el.querySelector('.mzs-track').getBoundingClientRect();
            var q = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
            var nv = Math.round((min + q * (max - min)) / step) * step;
            set(p, +Math.max(min, Math.min(max, nv)).toFixed(4)); paint(); self.changed();
          }
          var tr = el.querySelector('.mzs-track');
          tr.onpointerdown = function (e) { tr.setPointerCapture(e.pointerId); move(e); };
          tr.onpointermove = function (e) { if (tr.hasPointerCapture(e.pointerId)) move(e); };
          paint();
        } else if (el.classList.contains('mzs-key')) {
          el.textContent = v;
          el.onclick = function () {
            if (self.waiting) self.waiting.classList.remove('wait');
            self.waiting = el; el.classList.add('wait'); el.textContent = '按下按鍵…';
          };
        }
      });
    },

    show: function () {
      this.renderAll();
      this.root.classList.add('on');
      this.open = true;
      if (this.opts.onOpen) this.opts.onOpen();
    },
    hide: function () {
      this.root.classList.remove('on');
      this.open = false;
      this.waiting = null;
      if (this.opts.onClose) this.opts.onClose();
    },
    toggle: function () { if (this.open) this.hide(); else this.show(); },
    isOpen: function () { return !!this.open; },
    get: get,
    set: function (p, v) { set(p, v); this.renderAll(); this.changed(); this.apply(true); },
    code: function (name) {
      var b = get('controls.key_bindings')[name];
      return CODE[b] || b;
    },
    defaults: function () { return clone(DEFAULTS); }
  };

  window.MZSettings = API;
})();
