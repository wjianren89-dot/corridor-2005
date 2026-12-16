/* ============================================================
   長廊 · 2005  ─  恐怖迷宮
   離線單檔：three.js 內聯、貼圖全部 Canvas 程序化、音效全部 WebAudio 合成。
   美術延續 2005 夏日街區的色板（青瓷綠 / 水泥灰 / 褪色粉 / 番茄紅），
   只把「夏天」抽掉，換成夜。
   ============================================================ */
(function () {
  'use strict';
  const THREE = window.THREE;
  if (!THREE) throw new Error('three.js 未載入');

  /* ==========================================================
     0 · 常數
     ========================================================== */
  const N = 23;                    // 迷宮邊長（格）
  const CELL = 2.6;                // 每格 2.6 米 → 走廊淨寬 2.32m，壓迫感足夠
  const WALL_H = 3.0;
  const WALL_T = 0.28;
  const BODY_R = 0.30;             // 玩家碰撞半徑
  const EYE_H = 1.62;
  const TAPE_TOTAL = 5;
  const Q = new URLSearchParams(location.search);
  const SAFE = Q.get('safe') === '1';   // 截圖／低配模式

  // 色板（延續提案 §3，全部壓暗版本）
  const C = {
    tealTile: 0x6f8d83,
    tealDeep: 0x2f4a45,
    concrete: 0x6b6862,
    concreteDark: 0x3c3a36,
    fadedPink: 0xb98b90,
    tomato: 0xb4442f,
    cream: 0xe6dcc2,
    ink: 0x05070a,
    lampWarm: 0xffd9a0,
    lampCold: 0xbcd6cc
  };

  /* ==========================================================
     1 · 工具
     ========================================================== */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const $ = id => document.getElementById(id);

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  /* ==========================================================
     2 · 程序化音效（WebAudio，零外部檔案）
     ========================================================== */
  const AU = {
    ctx: null, master: null, ready: false, muted: false,
    drone: null, wind: null, heartT: 0, unwatch: [],
    ch: { sfx: 1, music: 1, voice: 1 },
    vol: 1, ducked: false,     // vol=主音量；ducked=暫停時把總音量壓低（選單裡只剩悶響）

    applyVolume(a) {
      if (!a) return;
      this.ch = { sfx: a.sfx_volume, music: a.music_volume, voice: a.voice_volume };
      this.vol = a.master_volume;
      if (!this.ctx) return;
      if (this.master) this.master.gain.value = 0.85 * a.master_volume * (this.ducked ? 0.12 : 1);
      if (this.drone) this.drone.gain.value = 0.055 * a.ambient_volume;
      if (this.wind) this.wind.gain.value = 0.05 * a.ambient_volume;
    },

    // 暫停選單：底噪壓到 12%，回到走廊再恢復（不直接切斷，保留「走廊在等你」的壓迫感）
    duck(on) {
      this.ducked = !!on;
      if (!this.ctx || !this.master) return;
      const v = 0.85 * (this.vol == null ? 1 : this.vol) * (this.ducked ? 0.12 : 1);
      try { this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.06); }
      catch (e) { this.master.gain.value = v; }
    },

    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      const m = this.master = ctx.createGain();
      m.gain.value = 0.85;
      m.connect(ctx.destination);

      // 低頻嗡鳴：兩個微失諧鋸齒 → 低通，營造「空氣在震」的壓迫感
      const g1 = ctx.createGain(); g1.gain.value = 0.055;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.value = 190; lp.Q.value = 0.9;
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 41.2;
      const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 41.75;
      o1.connect(lp); o2.connect(lp); lp.connect(g1); g1.connect(m); o1.start(); o2.start();
      this.drone = g1;

      // 風／空調底噪：棕噪音 → 低通
      const buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 420;
      const g2 = ctx.createGain(); g2.gain.value = 0.05;
      src.connect(f2); f2.connect(g2); g2.connect(m); src.start();
      this.wind = g2;
      this.noiseBuf = buf;
      this.ready = true;
    },

    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },

    // 回到主標題：整條音訊掛起，下次開局由 resume() 喚醒
    suspend() {
      if (!this.ctx || this.ctx.state !== 'running') return;
      try { const p = this.ctx.suspend(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    },

    // 一次性噪音爆破（腳步、撞擊、抓扯）
    burst(o) {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      src.playbackRate.value = o.rate || 1;
      const bp = ctx.createBiquadFilter();
      bp.type = o.type || 'bandpass';
      bp.frequency.value = o.freq || 900;
      bp.Q.value = o.q || 1.2;
      const g = ctx.createGain();
      const peak = (o.gain == null ? 0.22 : o.gain) * (this.ch[o.ch || 'sfx'] == null ? 1 : this.ch[o.ch || 'sfx']);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + (o.atk || 0.006));
      g.gain.exponentialRampToValueAtTime(0.0001, t + (o.dur || 0.16));
      src.connect(bp); bp.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + (o.dur || 0.16) + 0.05);
    },

    tone(o) {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
      const osc = ctx.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.f0, t);
      if (o.f1 != null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + (o.dur || 0.3));
      const g = ctx.createGain();
      const peak = (o.gain == null ? 0.15 : o.gain) * (this.ch[o.ch || 'sfx'] == null ? 1 : this.ch[o.ch || 'sfx']);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + (o.atk || 0.01));
      g.gain.exponentialRampToValueAtTime(0.0001, t + (o.dur || 0.3));
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + (o.dur || 0.3) + 0.06);
    },

    step(sprint) {
      this.burst({ freq: sprint ? 380 : 520, q: 0.8, gain: sprint ? 0.15 : 0.09, dur: 0.10, rate: rnd(0.85, 1.15) });
    },
    heartbeat(intensity) {
      const t = this.ctx ? this.ctx.currentTime : 0;
      this.tone({ type: 'sine', f0: 62, f1: 34, dur: 0.20, gain: 0.10 + intensity * 0.16, atk: 0.008 });
      this.tone({ type: 'sine', f0: 48, f1: 28, dur: 0.24, gain: 0.06 + intensity * 0.10, atk: 0.01, delay: 0.20 });
    },
    pickup() {
      this.tone({ type: 'triangle', f0: 720, f1: 1180, dur: 0.20, gain: 0.10 });
      this.tone({ type: 'sine', f0: 1180, f1: 1580, dur: 0.26, gain: 0.06, delay: 0.10 });
    },
    growl() {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(78, t);
      osc.frequency.linearRampToValueAtTime(52, t + 0.9);
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 7.5;
      const lg = ctx.createGain(); lg.gain.value = 16;
      lfo.connect(lg); lg.connect(osc.frequency);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.22);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
      osc.connect(lp); lp.connect(g); g.connect(this.master);
      osc.start(t); lfo.start(t); osc.stop(t + 1.1); lfo.stop(t + 1.1);
    },
    slam() {
      this.burst({ type: 'lowpass', freq: 240, gain: 0.5, dur: 0.42, atk: 0.002 });
      this.tone({ type: 'sine', f0: 120, f1: 36, dur: 0.55, gain: 0.30, atk: 0.003 });
    },
    sting() {
      this.burst({ type: 'highpass', freq: 2200, gain: 0.34, dur: 0.5, atk: 0.004 });
      this.tone({ type: 'sawtooth', f0: 900, f1: 180, dur: 0.75, gain: 0.13 });
      this.tone({ type: 'sawtooth', f0: 913, f1: 170, dur: 0.75, gain: 0.10 });
    },
    distThud() { this.burst({ type: 'lowpass', freq: 160, gain: 0.16, dur: 0.5, atk: 0.01, rate: 0.7 }); },
    scrape() { this.burst({ type: 'bandpass', freq: 1700, q: 3.5, gain: 0.10, dur: 0.55, atk: 0.12, rate: 0.6 }); },
    whisper() { this.burst({ type: 'highpass', freq: 1500, gain: 0.055, dur: 1.5, atk: 0.5, rate: 0.45 }); },

    /* ---------------- 千禧年音效 ---------------- */

    // 突臉 stinger。設計依據：
    // · 2–4kHz 落在耳道共振峰上，最容易觸發驚嚇反射（不是靠「大聲」）
    // · 必須同時有低頻衝擊，否則只會刺耳、不會「嚇到胸口」
    // · 死亡級多一段磁帶停轉的長尾，讓尖叫之後有「東西壞掉了」的殘響
    scare(big) {
      if (!this.ready) return;
      const k = big ? 1 : 0.62;
      this.tone({ type: 'sawtooth', f0: big ? 2680 : 1980, f1: big ? 430 : 320, dur: big ? 0.46 : 0.28, gain: 0.30 * k, atk: 0.002 });
      this.tone({ type: 'square',   f0: big ? 2910 : 2120, f1: big ? 455 : 335, dur: big ? 0.46 : 0.28, gain: 0.15 * k, atk: 0.002 });
      this.tone({ type: 'sine',     f0: 96, f1: 24, dur: big ? 0.62 : 0.38, gain: 0.40 * k, atk: 0.003 });
      this.burst({ type: 'highpass', freq: 1900, gain: 0.30 * k, dur: big ? 0.22 : 0.13, atk: 0.002 });
      if (big) {
        this.burst({ type: 'lowpass', freq: 250, gain: 0.20, dur: 1.3, atk: 0.07, rate: 0.3 });
        this.tone({ type: 'sawtooth', f0: 320, f1: 34, dur: 1.5, gain: 0.10, atk: 0.30 });
      }
    },

    hiss(dur) { this.burst({ type: 'highpass', freq: 3400, gain: 0.055, dur: dur || 1.4, atk: 0.25, rate: 1.4 }); },

    // 拖行：低頻摩擦 + 不規則金屬刮。空間線索，比叫聲有效
    drag() {
      this.burst({ type: 'lowpass', freq: 220, gain: 0.13, dur: 1.1, atk: 0.18, rate: 0.55 });
      this.burst({ type: 'bandpass', freq: 1650, q: 4.2, gain: 0.045, dur: 1.0, atk: 0.22, rate: 0.7 });
    },

    // 撥號上網。2000 年的入場音樂，放在迷宮裡就是最怪的東西
    modem() {
      if (!this.ready) return;
      const seq = [[697, 1209], [770, 1336], [852, 1477], [941, 1633]];
      seq.forEach(([a, b], i) => {
        const t0 = i * 0.17;
        this.tone({ type: 'sine', f0: a, dur: 0.14, gain: 0.075, atk: 0.01, delay: t0 });
        this.tone({ type: 'sine', f0: b, dur: 0.14, gain: 0.060, atk: 0.01, delay: t0 });
      });
      this.tone({ type: 'square', f0: 2100, f1: 1180, dur: 0.9, gain: 0.045, atk: 0.12, delay: 0.70 });
      this.burst({ type: 'bandpass', freq: 2400, q: 0.8, gain: 0.05, dur: 1.6, atk: 0.5, rate: 1.2, delay: 0.7 });
    },

    // 磁帶停轉：音高一路塌下去
    tapeStop() {
      this.tone({ type: 'sawtooth', f0: 240, f1: 12, dur: 1.7, gain: 0.12, atk: 0.05 });
      this.burst({ type: 'lowpass', freq: 420, gain: 0.07, dur: 1.7, atk: 0.1, rate: 0.25 });
    },

    // 老式電話鈴（金屬鈴鐺，兩個頻率打架）
    ring() {
      for (let i = 0; i < 2; i++) {
        this.tone({ type: 'sine', f0: 1050, dur: 0.09, gain: 0.08, atk: 0.004, delay: i * 0.11 });
        this.tone({ type: 'sine', f0: 1320, dur: 0.09, gain: 0.06, atk: 0.004, delay: i * 0.11 + 0.01 });
      }
    }
  };

  /* ==========================================================
     3 · Canvas 程序化貼圖
     ========================================================== */
  function canvasTex(w, h, draw, rx, ry) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (rx) t.repeat.set(rx, ry || rx);
    t.needsUpdate = true;
    return t;
  }

  function stains(g, w, h, count, alpha) {
    for (let i = 0; i < count; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      const r = 12 + Math.random() * 78;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      const a = alpha * (0.25 + Math.random() * 0.75);
      grd.addColorStop(0, `rgba(28,24,20,${a})`);
      grd.addColorStop(1, 'rgba(28,24,20,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  }

  function cracks(g, w, h, count) {
    g.strokeStyle = 'rgba(18,16,14,.42)';
    for (let i = 0; i < count; i++) {
      g.lineWidth = 0.6 + Math.random() * 1.4;
      let x = Math.random() * w, y = Math.random() * h;
      g.beginPath(); g.moveTo(x, y);
      const steps = 3 + (Math.random() * 4 | 0);
      for (let k = 0; k < steps; k++) {
        x += (Math.random() - 0.5) * 46; y += (Math.random() - 0.5) * 46;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }

  // 青瓷綠方磚（便利店後場）
  function txTile() {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#3f4d48'; g.fillRect(0, 0, w, h);      // 勾縫
      const n = 4, s = w / n, gap = 4;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const l = 0.80 + Math.random() * 0.34;
        const r = Math.round(126 * l), gg = Math.round(154 * l), b = Math.round(144 * l);
        g.fillStyle = `rgb(${r},${gg},${b})`;
        g.fillRect(x * s + gap / 2, y * s + gap / 2, s - gap, s - gap);
        // 釉面反光
        const lg = g.createLinearGradient(x * s, y * s, x * s + s, y * s + s);
        lg.addColorStop(0, 'rgba(255,255,255,.10)');
        lg.addColorStop(0.45, 'rgba(255,255,255,0)');
        lg.addColorStop(1, 'rgba(0,0,0,.14)');
        g.fillStyle = lg;
        g.fillRect(x * s + gap / 2, y * s + gap / 2, s - gap, s - gap);
      }
      stains(g, w, h, 18, 0.5);
      cracks(g, w, h, 8);
      // 泛黃水痕
      g.fillStyle = 'rgba(150,132,86,.09)'; g.fillRect(0, h * 0.72, w, h * 0.28);
    });
  }

  // 水泥牆（深處）
  function txConcrete() {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#57554f'; g.fillRect(0, 0, w, h);
      // 細骨料
      for (let i = 0; i < 9000; i++) {
        const a = Math.random() * 0.075;
        g.fillStyle = Math.random() > .5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
        g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
      }
      // 模板接縫（灌漿留下的水平線）
      for (let i = 0; i < 3; i++) {
        const y = (i + 0.5) * h / 3 + (Math.random() - .5) * 8;
        g.fillStyle = 'rgba(28,26,23,.34)'; g.fillRect(0, y, w, 2.5);
        g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, y + 2.5, w, 1.5);
      }
      // 模板拉桿孔
      for (let i = 0; i < 4; i++) {
        const x = 70 + Math.random() * (w - 140), y = 90 + Math.random() * (h - 180);
        const rr = 4 + Math.random() * 3;
        g.fillStyle = 'rgba(22,20,18,.55)';
        g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill();
        g.fillStyle = 'rgba(140,130,110,.16)';
        g.beginPath(); g.arc(x - 1, y - 1, rr * 0.5, 0, 7); g.fill();
      }
      // 潮濕的軟斑（邊緣羽化，不要硬多邊形）
      for (let i = 0; i < 14; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 26 + Math.random() * 92;
        const grd = g.createRadialGradient(x, y, r * 0.12, x, y, r);
        grd.addColorStop(0, `rgba(26,24,21,${0.10 + Math.random() * 0.16})`);
        grd.addColorStop(0.62, `rgba(30,28,24,${0.05 + Math.random() * 0.10})`);
        grd.addColorStop(1, 'rgba(30,28,24,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      }
      // 泛白的水鹼（牆面滲出的鹽）
      for (let i = 0; i < 6; i++) {
        const x = Math.random() * w, y = h * (0.3 + Math.random() * 0.6), r = 18 + Math.random() * 46;
        const grd = g.createRadialGradient(x, y, 0, x, y, r);
        grd.addColorStop(0, 'rgba(198,192,174,.13)');
        grd.addColorStop(1, 'rgba(198,192,174,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      }
      // 垂直滲水
      for (let i = 0; i < 6; i++) {
        const x = Math.random() * w;
        const grd = g.createLinearGradient(x, 0, x, h);
        grd.addColorStop(0, 'rgba(26,24,21,.26)');
        grd.addColorStop(0.75, 'rgba(26,24,21,.10)');
        grd.addColorStop(1, 'rgba(26,24,21,0)');
        g.fillStyle = grd; g.fillRect(x, 0, 5 + Math.random() * 20, h);
      }
      cracks(g, w, h, 9);
      stains(g, w, h, 16, 0.42);
      // 牆腳積灰
      const foot = g.createLinearGradient(0, h * 0.86, 0, h);
      foot.addColorStop(0, 'rgba(20,18,16,0)');
      foot.addColorStop(1, 'rgba(20,18,16,.42)');
      g.fillStyle = foot; g.fillRect(0, h * 0.86, w, h * 0.14);
    });
  }

  // 地磚（髒污、缺口）
  function txFloor() {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#2f2e2a'; g.fillRect(0, 0, w, h);
      const n = 2, s = w / n, gap = 5;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const l = 0.78 + Math.random() * 0.42;
        g.fillStyle = `rgb(${Math.round(112 * l)},${Math.round(108 * l)},${Math.round(98 * l)})`;
        g.fillRect(x * s + gap / 2, y * s + gap / 2, s - gap, s - gap);
      }
      stains(g, w, h, 30, 0.6);
      cracks(g, w, h, 10);
      g.fillStyle = 'rgba(18,16,14,.28)'; g.fillRect(0, 0, w, h);
    });
  }

  // 天花板（礦纖板 ＋ 水漬）
  function txCeiling() {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#4b4842'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3000; i++) {
        g.fillStyle = `rgba(0,0,0,${Math.random() * 0.13})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      stains(g, w, h, 22, 0.75);
      // 板縫
      g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 3;
      for (let i = 1; i < 4; i++) {
        g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke();
        g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke();
      }
    });
  }

  // 舊海報（褪色粉 / 番茄紅，延續街區語彙）
  function txPoster() {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#7b7468'; g.fillRect(0, 0, w, h);
      const cols = ['#b98b90', '#b4442f', '#4e7f8c', '#b39a4e', '#6f8d83'];
      for (let i = 0; i < 22; i++) {
        const pw = 90 + Math.random() * 120, ph = 120 + Math.random() * 150;
        const x = Math.random() * (w - pw), y = Math.random() * (h - ph);
        g.save(); g.translate(x + pw / 2, y + ph / 2); g.rotate((Math.random() - .5) * .16);
        g.fillStyle = '#d8cfba'; g.fillRect(-pw / 2, -ph / 2, pw, ph);
        g.fillStyle = cols[i % cols.length]; g.fillRect(-pw / 2 + 5, -ph / 2 + 5, pw - 10, ph * 0.48);
        g.fillStyle = 'rgba(232,224,206,.85)'; g.fillRect(-pw / 2 + 5, -ph / 2 + ph * 0.52, pw - 10, ph * 0.30);
        g.fillStyle = 'rgba(40,34,28,.6)';
        for (let k = 0; k < 3; k++) g.fillRect(-pw / 2 + 10, -ph / 2 + ph * (0.58 + k * 0.07), (pw - 20) * (0.4 + Math.random() * 0.55), 4);
        g.restore();
      }
      stains(g, w, h, 20, 0.6);
    });
  }

  /* ==========================================================
     4 · 迷宮生成
     ========================================================== */
  const DIRS = [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]];
  const OPP = { N: 'S', E: 'W', S: 'N', W: 'E' };

  function genMaze(n) {
    const g = [];
    for (let y = 0; y < n; y++) {
      const row = [];
      for (let x = 0; x < n; x++) row.push({ N: 1, E: 1, S: 1, W: 1, v: 0, visits: 0 });
      g.push(row);
    }
    // 遞歸回溯
    const stack = [[0, 0]];
    g[0][0].v = 1;
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const cand = [];
      for (const [d, dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        if (g[ny][nx].v) continue;
        cand.push([d, nx, ny]);
      }
      if (!cand.length) { stack.pop(); continue; }
      const [d, nx, ny] = cand[(Math.random() * cand.length) | 0];
      g[y][x][d] = 0; g[ny][nx][OPP[d]] = 0; g[ny][nx].v = 1;
      stack.push([nx, ny]);
    }
    // 打通環路：純樹狀迷宮只有一條路，恐怖遊戲需要「可以逃」
    const loops = Math.round(n * n * 0.17);
    for (let i = 0; i < loops; i++) {
      const x = (Math.random() * n) | 0, y = (Math.random() * n) | 0;
      const d = DIRS[(Math.random() * 4) | 0];
      const nx = x + d[1], ny = y + d[2];
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      g[y][x][d[0]] = 0; g[ny][nx][OPP[d[0]]] = 0;
    }
    return g;
  }

  /* ----------------------------------------------------------
     4b · 固定關卡：1F 循環殘留層
     ----------------------------------------------------------
     把使用者提供的 ASCII 關卡「刻」進迷宮：教室 A/B/C、儲藏室、
     主走廊、兩條側走廊、循環轉角走廊、樓梯間，以及三條循環路線。
     做法：先拿 genMaze 的連通底圖（保證 529 格全可達 + 有環路），
     再把上述區域的牆「拆掉」——只減牆、不增牆，連通性因此只增不減。
     ---------------------------------------------------------- */
  function genLoopMaze(n) {
    const g = genMaze(n);
    const openH = (y, x0, x1) => {
      for (let x = x0; x < x1; x++) { g[y][x].E = 0; g[y][x + 1].W = 0; }
    };
    const openV = (x, y0, y1) => {
      for (let y = y0; y < y1; y++) { g[y][x].S = 0; g[y + 1][x].N = 0; }
    };
    const room = (x0, y0, x1, y1) => {
      for (let y = y0; y <= y1; y++) openH(y, x0, x1);
      for (let x = x0; x <= x1; x++) openV(x, y0, y1);
    };

    // ---- 走廊 ----
    openH(10, 2, 20); openH(11, 2, 20);   // 主走廊（東西橫貫，雙向循環）
    openH(6, 4, 18);                       // 北側橫廊（連教室C / 兩側走廊頂）
    openH(18, 4, 18);                      // 循環轉角走廊（南橫廊，可繞回）
    openV(4, 6, 18);                       // 側走廊1（西，一路向下到轉角）
    openV(18, 6, 16);                      // 側走廊2（東，含教室B支線）
    openV(11, 5, 20);                      // 短走廊→主走廊→中豎→轉角→樓梯間

    // ---- 房間 ----
    room(9, 2, 13, 5);     // 教室C（高污染核心）
    room(2, 13, 6, 16);    // 教室A（起始）
    room(10, 13, 12, 15);  // 儲藏室（小）
    room(16, 13, 20, 16);  // 教室B
    room(10, 20, 12, 22);  // 樓梯間（出口，往 2F / B1）

    return g;
  }

  const wx = cx => (cx - (N - 1) / 2) * CELL;
  const wz = cy => (cy - (N - 1) / 2) * CELL;
  const cellOf = (x, z) => [
    clamp(Math.round(x / CELL + (N - 1) / 2), 0, N - 1),
    clamp(Math.round(z / CELL + (N - 1) / 2), 0, N - 1)
  ];

  function bfsDist(sx, sy) {
    const dist = [];
    for (let y = 0; y < N; y++) dist.push(new Array(N).fill(-1));
    dist[sy][sx] = 0;
    const q = [[sx, sy]];
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i];
      const c = mazeGrid[y][x];
      for (const [d, dx, dy] of DIRS) {
        if (c[d]) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        if (dist[ny][nx] !== -1) continue;
        dist[ny][nx] = dist[y][x] + 1;
        q.push([nx, ny]);
      }
    }
    return dist;
  }

  // 回傳格路徑（含起點終點）
  function bfsPath(sx, sy, tx, ty) {
    if (sx === tx && sy === ty) return [[sx, sy]];
    const prev = new Map(), seen = new Set();
    const key = (x, y) => y * N + x;
    const q = [[sx, sy]];
    seen.add(key(sx, sy));
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i];
      for (const [d, dx, dy] of DIRS) {
        if (mazeGrid[y][x][d]) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const k = key(nx, ny);
        if (seen.has(k)) continue;
        seen.add(k); prev.set(k, [x, y]);
        if (nx === tx && ny === ty) {
          const path = [[tx, ty]];
          let cur = [x, y];
          while (cur) { path.push(cur); cur = prev.get(key(cur[0], cur[1])); }
          return path.reverse();
        }
        q.push([nx, ny]);
      }
    }
    return null;
  }

  // 視線：沿線段以 10cm 步進，跨格時檢查該格對應方向的牆。
  // 完全確定性（不用隨機），否則怪物的「看不看得見」會逐幀抖動。
  function losClear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    if (d < 1e-4) return true;
    const steps = Math.ceil(d / 0.10);
    let px, py;
    [px, py] = cellOf(ax, az);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const [cx, cy] = cellOf(x, z);
      if (cx === px && cy === py) continue;
      if (cx < 0 || cy < 0 || cx >= N || cy >= N) return false;
      const c = mazeGrid[py][px];
      if (cx !== px && cy !== py) {
        // 斜向跨角：兩側牆任一存在就視為遮擋（保守）
        if (c[cx > px ? 'E' : 'W'] || c[cy > py ? 'S' : 'N']) return false;
      } else if (cx !== px) {
        if (c[cx > px ? 'E' : 'W']) return false;
      } else {
        if (c[cy > py ? 'S' : 'N']) return false;
      }
      px = cx; py = cy;
    }
    return true;
  }

  /* ==========================================================
     5 · 場景
     ========================================================== */
  let renderer, scene, camera, flash, flashWide, flashTarget, flashSpill, aoLampLights = [];
  let wallMeshes = [], doorSlam = null, exitDoor = null, exitLight = null;
  let tapeObjs = [], batteryObjs = [], lampObjs = [];
  let mazeGrid = null;
  let wallBoxes = [];             // 碰撞 AABB
  let clock = null;

  const canvas = $('mz-canvas');
  const SET = window.MZSettings || null;
  const L3 = window.MZLobby3D || null;   // 與聯機版共用的 FBX 待機大廳

  // 設定面板映射出的執行期開關（舊行為為預設值）
  let setShake = 1, setInvertY = false, setPaperFlutter = true, setFlicker = 0.7;
  let setSanFx = 1, setAggro = 1, setDifficulty = 1, setHintMul = 1;
  let setProximity = true, setNoJumpscare = false, setReduceFlicker = false;
  const KEYMAP_DEFAULT = {
    forward: 'KeyW', backward: 'KeyS', left: 'KeyA', right: 'KeyD',
    run: 'ShiftLeft', interact: 'KeyE', flashlight: 'KeyF',
    crouch: 'ControlLeft', pause: 'Escape'
  };
  function bound(name) {
    const c = SET ? SET.code(name) : KEYMAP_DEFAULT[name];
    return /^[A-Z]$/.test(c) ? 'Key' + c : c;
  }

  function initRenderer() {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: !SAFE, powerPreference: 'high-performance', stencil: false,
      preserveDrawingBuffer: SAFE   // safe 模式保留緩衝，讓回歸測試能讀像素
    });
    renderer.setPixelRatio(SAFE ? 1 : Math.min(devicePixelRatio || 1, 1.75));
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = !SAFE;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(C.ink);
    scene.fog = new THREE.FogExp2(C.ink, 0.072);

    camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.05, 120);
    camera.rotation.order = 'YXZ';
    scene.add(camera);

    // 環境光：幾乎全黑，只留「能分辨輪廓」的一點冷光
    // 環境光抬到「能摸黑看清輪廓」的下限：純黑畫面在迷宮裡等於不能玩。
    scene.add(new THREE.AmbientLight(0x243240, 1.25));

    // 手電筒
    flash = new THREE.SpotLight(0xffe9c6, 0, 34, 0.46, 0.86, 1.38);
    flash.position.set(0.16, -0.12, 0.05);
    flash.castShadow = !SAFE;
    if (!SAFE) {
      flash.shadow.mapSize.set(1024, 1024);
      flash.shadow.bias = -0.0016;
      flash.shadow.camera.near = 0.2;
      flash.shadow.camera.far = 26;
    }
    flashTarget = new THREE.Object3D();
    flashTarget.position.set(0.16, -0.12, -1);
    camera.add(flash); camera.add(flashTarget);
    flash.target = flashTarget;

    // 泛光副燈：主光錐只有 26°，筆直長廊裡兩側牆全在錐外，
    // 不加這盞就會出現「站在走廊中間卻什麼都看不見」。衰減快、亮度低，只負責牆面輪廓。
    flashWide = new THREE.SpotLight(0xdfe4e8, 0, 20, 1.24, 1.0, 1.75);
    flashWide.position.set(0.16, -0.12, 0.05);
    flashWide.target = flashTarget;
    camera.add(flashWide);

    // 近身補光：模擬牆面回彈，讓腳邊不至於純黑（不然會撞牆）
    flashSpill = new THREE.PointLight(0xffe2b8, 0, 3.4, 2);
    flashSpill.position.set(0, -0.35, 0.1);
    camera.add(flashSpill);

    // 三盞「游動」的緊急照明：固定數量，避免著色器重編譯
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight(C.lampCold, 0, 9, 2);
      pl.castShadow = false;
      scene.add(pl);
      aoLampLights.push(pl);
    }
  }

  function buildMazeGeometry() {
    // 依「離起點多遠」決定牆面材質：近處像便利店後場（青瓷綠方磚），深處是裸水泥
    const dist = bfsDist(startCell[0], startCell[1]);

    const tileList = [], concList = [];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const c = mazeGrid[y][x];
        const deep = dist[y][x] < 0 ? true : dist[y][x] > 3;
        const bucket = deep ? concList : tileList;
        if (c.N) bucket.push({ cx: wx(x), cz: wz(y) - CELL / 2, sx: CELL + WALL_T, sz: WALL_T });
        if (c.W) bucket.push({ cx: wx(x) - CELL / 2, cz: wz(y), sx: WALL_T, sz: CELL + WALL_T });
      }
    }
    for (let x = 0; x < N; x++) {
      if (mazeGrid[N - 1][x].S) concList.push({ cx: wx(x), cz: wz(N - 1) + CELL / 2, sx: CELL + WALL_T, sz: WALL_T });
    }
    for (let y = 0; y < N; y++) {
      if (mazeGrid[y][N - 1].E) concList.push({ cx: wx(N - 1) + CELL / 2, cz: wz(y), sx: WALL_T, sz: CELL + WALL_T });
    }

    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mk = (list, map, rough, metal) => {
      if (!list.length) return null;
      const mat = new THREE.MeshStandardMaterial({
        map, roughness: rough, metalness: metal || 0,
        bumpMap: map, bumpScale: 0.022, color: 0xffffff
      });
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
      const p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
      list.forEach((w, i) => {
        p.set(w.cx, WALL_H / 2, w.cz);
        s.set(w.sx, WALL_H, w.sz);
        m4.compose(p, q, s);
        im.setMatrixAt(i, m4);
        const k = 0.74 + Math.random() * 0.30;
        col.setRGB(k, k * (0.98 + Math.random() * 0.05), k * 0.97);
        im.setColorAt(i, col);
        // 碰撞盒
        wallBoxes.push({
          x0: w.cx - w.sx / 2, x1: w.cx + w.sx / 2,
          z0: w.cz - w.sz / 2, z1: w.cz + w.sz / 2
        });
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = true; im.receiveShadow = true;
      im.frustumCulled = false;
      scene.add(im);
      wallMeshes.push(im);
      return im;
    };

    mk(tileList, txTile(), 0.52, 0.03);
    mk(concList, txConcrete(), 0.94, 0.0);

    // 地面
    const fw = N * CELL + 4;
    const ft = txFloor();
    ft.repeat.set(fw / 1.7, fw / 1.7);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(fw, fw),
      new THREE.MeshStandardMaterial({
        map: ft, roughness: 0.86, metalness: 0.02, bumpMap: ft, bumpScale: 0.03, color: 0xb9b5aa
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // 天花板
    const ct = txCeiling();
    ct.repeat.set(fw / 3.6, fw / 3.6);
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(fw, fw),
      new THREE.MeshStandardMaterial({
        map: ct, roughness: 1, metalness: 0, color: 0x8d8a82
      })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = WALL_H;
    scene.add(ceil);
  }

  const LAMP_SPOTS = [];
  function buildLamps() {
    const tubeGeo = new THREE.BoxGeometry(1.22, 0.06, 0.14);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0x0c0f10, emissive: C.lampCold, emissiveIntensity: 1.5, roughness: 0.5
    });
    // 隨機挑走廊節點放燈
    const picks = [];
    for (let i = 0; i < 16; i++) picks.push([(Math.random() * N) | 0, (Math.random() * N) | 0]);
    picks.forEach(([cx, cy]) => {
      const m = new THREE.Mesh(tubeGeo, tubeMat.clone());
      m.position.set(wx(cx), WALL_H - 0.22, wz(cy));
      m.rotation.y = Math.random() > 0.5 ? 0 : Math.PI / 2;
      scene.add(m);
      LAMP_SPOTS.push({ x: wx(cx), z: wz(cy), mesh: m, base: 1.1 + Math.random() * 1.1, flick: 0, alive: Math.random() > 0.28 });
      lampObjs.push(m);
    });
  }

  /* ---------- 起點的門（會自己關上） ---------- */
  let doorLight = null;
  function buildStartDoor() {
    const [sx, sy] = startCell;
    // 放在起點格 N 側的牆上
    const px = wx(sx), pz = wz(sy) - CELL / 2;
    const g = new THREE.Group();
    g.position.set(px, 0, pz);
    g.rotation.y = Math.PI / 2;
    scene.add(g);

    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffe0b0, transparent: true, opacity: 0.95 });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 2.16), glowMat);
    glow.position.set(0, 1.12, 0.02);
    g.add(glow);

    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 2.16, 0.06),
      new THREE.MeshStandardMaterial({ map: txPoster(), roughness: 0.8, color: 0x8e8378 })
    );
    leaf.position.set(-0.60, 1.08, -0.06);
    leaf.castShadow = true;
    g.add(leaf);

    doorLight = new THREE.PointLight(C.lampWarm, 8, 7, 2);
    doorLight.position.set(0, 1.6, 0.7);
    g.add(doorLight);

    doorSlam = { g, leaf, glow, t: 0, done: false };
  }

  /* ---------- 出口 ---------- */
  function buildExit() {
    const [ex, ey] = exitCell;
    const cell = mazeGrid[ey][ex];

    // 門要「貼在出口格的一面牆上」，不能斜插在走廊中央。
    // 優先用 N，其次 W / E / S —— 一定有牆（出口在角落居多）。
    let side = cell.N ? 'N' : cell.W ? 'W' : cell.E ? 'E' : 'S';
    const off = CELL / 2 - WALL_T / 2 - 0.03;
    const place = {
      N: { x: 0, z: -off, ry: 0 },
      S: { x: 0, z: off, ry: Math.PI },
      W: { x: -off, z: 0, ry: Math.PI / 2 },
      E: { x: off, z: 0, ry: -Math.PI / 2 }
    }[side];

    const g = new THREE.Group();
    g.position.set(wx(ex) + place.x, 0, wz(ey) + place.z);
    g.rotation.y = place.ry;
    scene.add(g);

    // 門板：深色金屬，微微透出後面的紅
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 2.14, 0.08),
      new THREE.MeshStandardMaterial({
        color: 0x241c18, roughness: 0.68, metalness: 0.22,
        emissive: 0x3a0f0a, emissiveIntensity: 0.5
      })
    );
    leaf.position.set(0, 1.07, 0.05);
    g.add(leaf);

    // 門縫的紅光：一條發光窄面，遠看就是「那邊有門」
    const gapMat = new THREE.MeshBasicMaterial({ color: 0xd8492c });
    const gap = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 2.02), gapMat);
    gap.position.set(-0.60, 1.02, 0.098);
    g.add(gap);
    const gap2 = gap.clone(); gap2.position.x = 0.60; g.add(gap2);
    const gap3 = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.05), gapMat);
    gap3.position.set(0, 2.10, 0.098); g.add(gap3);
    const gap4 = gap3.clone(); gap4.position.y = 0.03; g.add(gap4);

    // 門框
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x4a443c, roughness: 0.8, metalness: 0.1 });
    const fr = 0.075;
    [[-0.64, 1.06, fr, 2.20], [0.64, 1.06, fr, 2.20]].forEach(([x, y, w, h]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.11), frameMat);
      m.position.set(x, y, 0.045); g.add(m);
    });
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.36, fr, 0.11), frameMat);
    top.position.set(0, 2.16, 0.045); g.add(top);

    // 安全出口 燈箱（貼在門楣上，只朝走廊這一面）
    const signTex = canvasTex(256, 96, (c, w, h) => {
      c.fillStyle = '#a83a26'; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, h - 8, w, 8);
      c.fillStyle = '#f4ead4';
      c.font = '700 50px "Noto Sans TC","Microsoft JhengHei",sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('安全出口', w / 2, h / 2 + 2);
    });
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 0.36),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    sign.position.set(0, 2.44, 0.14);
    g.add(sign);
    // 燈箱外殼（讓它看起來有厚度）
    const boxShell = new THREE.Mesh(
      new THREE.BoxGeometry(1.04, 0.42, 0.10),
      new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.9 })
    );
    boxShell.position.set(0, 2.44, 0.08);
    g.add(boxShell);

    exitLight = new THREE.PointLight(0xff5a34, 3.6, 7.5, 2);
    exitLight.position.set(0, 1.5, 0.85);
    g.add(exitLight);

    exitDoor = { g, leaf, open: false, side };
  }

  /* ---------- 磁帶 / 電池 ---------- */
  function makeTapeMesh() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.22, 0.07),
      new THREE.MeshStandardMaterial({
        color: 0x35322c, roughness: 0.5, metalness: 0.28,
        emissive: 0x2a2318, emissiveIntensity: 0.55
      })
    );
    g.add(body);
    // 標籤貼兩面：磁帶會自轉，只貼一面就會出現「轉到背面只剩黑磚」
    const labelMat = new THREE.MeshBasicMaterial({ color: 0xf2e6c8 });
    for (const z of [0.037, -0.037]) {
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.14), labelMat);
      label.position.z = z;
      if (z < 0) label.rotation.y = Math.PI;
      g.add(label);
      // 標籤上的紅邊，遠看就是一個亮點
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.026), new THREE.MeshBasicMaterial({ color: 0xb4442f }));
      strip.position.set(0, 0.038, z * 1.02);
      if (z < 0) strip.rotation.y = Math.PI;
      g.add(strip);
    }
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.9),
      new THREE.MeshBasicMaterial({ color: 0xffb877, transparent: true, opacity: 0.20, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    halo.position.z = -0.02;
    g.add(halo);
    const lt = new THREE.PointLight(0xffb877, 2.8, 4.2, 2);
    g.add(lt);
    g.userData.halo = halo;
    g.userData.light = lt;
    return g;
  }

  function makeBatteryMesh() {
    const g = new THREE.Group();
    const b = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: 0x2b2a26, roughness: 0.4, metalness: 0.5, emissive: 0x3a4a3a, emissiveIntensity: 0.4 })
    );
    g.add(b);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.03, 8),
      new THREE.MeshStandardMaterial({ color: 0x9a8e74, metalness: 0.8, roughness: 0.35 })
    );
    cap.position.y = 0.09; g.add(cap);
    return g;
  }

  /* ==========================================================
     6 · 遊戲狀態
     ========================================================== */
  const state = {
    mode: 'title',       // title | playing | paused | dead | won
    tapes: 0,
    batt: 1,
    sanity: 100,
    time: 0,
    walking: 0,
    closest: 99,
    deaths: 0,
    flashOn: true,
    hintCooldown: 0
  };

  const player = { x: 0, z: 0, yaw: 0, pitch: 0, bob: 0, stepPhase: 0, vx: 0, vz: 0 };
  const mon = { x: 0, z: 0, cx: 0, cy: 0, path: null, pi: 0, repath: 0, state: 'idle', alert: 0, bob: 0, growlT: 0, mesh: null, lostT: 0 };
  let startCell = [0, 0], exitCell = [N - 1, N - 1];

  /* ==========================================================
     7 · HUD
     ========================================================== */
  const hud = {
    root: $('mz-hud'), tapeN: $('mz-tape-n'), battFill: $('mz-batt-fill'),
    batt: $('mz-batt'), sub: $('mz-sub'), cross: $('mz-cross'),
    red: $('mz-red'), vignette: $('mz-vignette'), grain: $('mz-grain'),
    flash: $('mz-flash'), screen: $('mz-screen'),
    glitch: $('mz-glitch'), osd: $('mz-osd'), tc: $('mz-tc'),
    crt: $('mz-crt'), popup: $('mz-popup'), face: $('mz-face'),
    sens: $('mz-sens')
  };

  let subTimer = 0;
  function say(html, dur) {
    hud.sub.innerHTML = html;
    hud.sub.classList.add('on');
    subTimer = dur || 3.6;
  }

  function grainTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const d = g.createImageData(128, 128);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.random() * 255 | 0;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
      d.data[i + 3] = 30;
    }
    g.putImageData(d, 0, 0);
    return c.toDataURL();
  }

  /* ---------------- 設定面板 → 執行期參數 ---------------- */
  function applySettings(s) {
    if (!s) return;
    const g = s.graphics, a = s.audio, c = s.controls, gm = s.gameplay, ac = s.accessibility;

    setShake = g.camera_shake && !ac.reduce_camera_shake ? 1 : 0;
    setInvertY = !!c.invert_y;
    setPaperFlutter = !!g.paper_flutter;
    setFlicker = ac.reduce_flicker ? 0 : g.fluorescent_flicker_intensity;
    setSanFx = gm.san_effect_intensity;
    setProximity = !!a.entity_proximity_sound;
    setNoJumpscare = !!ac.disable_jumpscare_closeup;
    setReduceFlicker = !!ac.reduce_flicker;
    const diff = { easy: 0.82, normal: 1, hard: 1.14, nightmare: 1.28 };
    setDifficulty = diff[gm.difficulty] || 1;
    setAggro = 0.7 + gm.entity_aggression * 0.6;
    const hint = { high: 0.5, medium: 1, low: 1.8, off: 99999 };
    setHintMul = hint[gm.hint_frequency] || 1;

    if (camera) { camera.fov = clamp(g.fov, 70, 100); camera.updateProjectionMatrix(); }
    if (renderer && !SAFE) {
      const q = { low: 0.75, medium: 1, high: Math.min(devicePixelRatio || 1, 1.5), custom: 1.15 };
      const res = { '1920x1080': 1, '1600x900': 0.94, '1366x768': 0.86, '1280x720': 0.8 };
      renderer.setPixelRatio(Math.max(0.6, Math.min(1.75, (q[g.quality_preset] || 1) * (res[g.resolution] || 1))));
      if (renderer.setSize) renderer.setSize(innerWidth, innerHeight, false);
    }
    if (scene && scene.fog && scene.fog.density != null) {
      const f = { low: 0.72, medium: 1, high: 1.28 };
      scene.fog.density = (scene.userData.baseFogDensity || scene.fog.density) * (f[g.volumetric_fog_quality] || 1);
      if (!scene.userData.baseFogDensity) scene.userData.baseFogDensity = scene.fog.density / (f[g.volumetric_fog_quality] || 1);
    }
    if (hud.grain) hud.grain.style.opacity = g.film_grain_scanline && !ac.reduce_flicker ? '' : '0';
    if (hud.crt) hud.crt.style.display = g.film_grain_scanline && !ac.reduce_flicker ? '' : 'none';
    if (EXAM.dust) EXAM.dust.visible = !!g.dust_particles;
    AU.applyVolume(a);

    const idx = clamp(Math.round(c.mouse_sensitivity * 5) - 1, 0, SENS_STEPS.length - 1);
    sensIdx = idx;
    if (hud.sens) hud.sens.textContent = (sensIdx + 1) + '/' + SENS_STEPS.length;
    document.body.classList.toggle('mzs-no-hints', !c.show_key_hints);
    document.body.classList.toggle('mzs-no-subs', !gm.subtitles);
    document.body.classList.toggle('mzs-sub-small', gm.subtitle_size === 'small');
    document.body.classList.toggle('mzs-sub-large', gm.subtitle_size === 'large');
    document.body.classList.toggle('mzs-high-contrast', !!ac.high_contrast_ui);
    document.body.classList.toggle('mzs-cb-protanopia', ac.colorblind_mode === 'protanopia');
    document.body.classList.toggle('mzs-cb-tritanopia', ac.colorblind_mode === 'tritanopia');
    document.documentElement.lang = gm.language === 'zh_CN' ? 'zh-CN' : 'zh-Hant';
  }

  /* ==========================================================
     7.5 · 千禧年怪誕：程序化低解析度人臉
     ----------------------------------------------------------
     刻意不做寫實。2000 年前後的「恐怖畫面」是 160×120 的
     RealPlayer 影片、是貼圖錯誤、是壓縮失真 —— 所以這些臉
     只有 80×80，靠 nearest-neighbor 拉到全螢幕才會露出塊狀。
     三張臉分三種「不對」：
       0 不該在這裡（比例正常，但眼睛太開、嘴太長）
       1 笑（嘴角超出臉緣、牙齒太整齊）
       2 錯位（兩眼一高一低，中間多一隻）
     ========================================================== */
  const FACE_S = 80;

  function faceCanvas(variant) {
    const c = document.createElement('canvas');
    c.width = c.height = FACE_S;
    const S = FACE_S;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;

    // 底：只有正中一點冷光，四角吃掉
    g.fillStyle = '#04050a';
    g.fillRect(0, 0, S, S);
    const gl = g.createRadialGradient(S * .5, S * .42, 2, S * .5, S * .52, S * .60);
    gl.addColorStop(0, '#7d7362');
    gl.addColorStop(.42, '#3b362f');
    gl.addColorStop(1, '#05060b');
    g.fillStyle = gl;
    g.fillRect(0, 0, S, S);

    /* 頭顱：上寬下窄。
       眼睛放在「頭高的 41%」處 —— 這是人的比例。
       第一版我把眼睛畫在 13%，結果是一顆巨大的額頭加一張長臉，
       遠看像骷髏、近看不像人。恐怖要來自「幾乎是人」。 */
    g.beginPath();
    g.moveTo(13, 36);
    g.bezierCurveTo(13, 13, 67, 13, 67, 36);
    g.bezierCurveTo(69, 56, 56, 72, 40, 78);
    g.bezierCurveTo(24, 72, 11, 56, 13, 36);
    g.closePath();
    g.fillStyle = variant === 2 ? '#4a4439' : '#5a5344';
    g.fill();

    // 顴骨陰影 + 額頭反光：讓臉不是一塊平的色塊
    g.fillStyle = 'rgba(0,0,0,.36)';
    g.beginPath(); g.ellipse(23, 51, 8, 14, .22, 0, 7); g.fill();
    g.beginPath(); g.ellipse(57, 51, 8, 14, -.22, 0, 7); g.fill();
    g.fillStyle = 'rgba(228,216,192,.15)';
    g.beginPath(); g.ellipse(40, 24, 13, 7, 0, 0, 7); g.fill();

    const eye = (x, y, rx, ry, red) => {
      g.fillStyle = '#07070b';
      g.beginPath(); g.ellipse(x, y, rx + 3.2, ry + 3.0, 0, 0, 7); g.fill();
      g.fillStyle = '#eae7db';
      g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
      // 瞳孔刻意做得極小 —— 大瞳孔像貓，小瞳孔才像人
      g.fillStyle = red ? '#8d1208' : '#0a0a0c';
      g.beginPath(); g.arc(x, y + .6, rx * .30, 0, 7); g.fill();
      g.fillStyle = red ? 'rgba(255,130,96,.92)' : 'rgba(255,255,255,.84)';
      g.beginPath(); g.arc(x - rx * .34, y - ry * .34, .9, 0, 7); g.fill();
    };

    if (variant === 0) {
      // 不該在這裡：五官位置都對，但每一項比例都差一點
      eye(28, 38, 6.4, 5.4, false);
      eye(52, 39, 6.0, 6.2, false);
      // 鼻：一個很窄的三角
      g.fillStyle = 'rgba(0,0,0,.62)';
      g.beginPath(); g.moveTo(40, 44); g.lineTo(37.5, 58); g.lineTo(42.5, 58); g.closePath(); g.fill();
      // 嘴：橫貫整張臉的一條縫，沒有任何厚度
      g.fillStyle = '#08070a';
      g.beginPath();
      g.moveTo(23, 65); g.quadraticCurveTo(40, 68, 57, 64);
      g.quadraticCurveTo(40, 71.5, 23, 65);
      g.fill();
      g.strokeStyle = 'rgba(196,176,156,.30)'; g.lineWidth = .8;
      g.beginPath(); g.moveTo(24, 64.4); g.quadraticCurveTo(40, 67.2, 56, 63.4); g.stroke();
    } else if (variant === 1) {
      // 追擊實體的學生證笑臉：沒有眼白、沒有瞳孔的兩個黑洞，
      // 配一條嘴角超出臉緣、牙齒多到數不清的固定笑。
      const voidEye = (x, y, rx, ry) => {
        g.fillStyle = 'rgba(176,184,112,.34)';
        g.beginPath(); g.ellipse(x, y, rx + 2.4, ry + 2.2, 0, 0, 7); g.fill();
        g.fillStyle = '#030305';
        g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
      };
      voidEye(28, 37, 7.6, 5.6);
      voidEye(52, 37, 7.6, 5.6);
      g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.2;
      g.beginPath(); g.arc(28, 35, 9.0, .5, 2.6); g.stroke();
      g.beginPath(); g.arc(52, 35, 9.0, .5, 2.6); g.stroke();
      // 嘴：寬到幾乎超出臉緣
      g.fillStyle = '#07060a';
      g.beginPath();
      g.moveTo(12, 56); g.quadraticCurveTo(40, 82, 68, 55);
      g.quadraticCurveTo(40, 68, 12, 56);
      g.fill();
      // 口腔內緣：一條很暗的血色。沒有這層，牙齒會像飄在黑布上的白條，
      // 看起來像拉鍊而不是嘴。
      const mg = g.createLinearGradient(0, 56, 0, 78);
      mg.addColorStop(0, 'rgba(96,14,16,.92)');
      mg.addColorStop(0.55, 'rgba(44,7,9,.95)');
      mg.addColorStop(1, 'rgba(10,3,4,1)');
      g.fillStyle = mg;
      g.beginPath();
      g.moveTo(16, 59); g.quadraticCurveTo(40, 79, 64, 58);
      g.quadraticCurveTo(40, 66, 16, 59);
      g.fill();
      // 牙：15 顆，多到不像人的齒列
      g.fillStyle = '#ded6c2';
      for (let i = 0; i < 15; i++) {
        const x = 12.5 + i * 3.7;
        const top = 56 + Math.abs(Math.sin(i / 14 * Math.PI)) * 4.2;
        g.fillRect(x, top, 2.4 + (i % 2) * 0.8, 4.0 + (i % 2) * 1.8);
      }
      // 證件照的上下裁切邊 + 不及格分數：提醒你它是從學生證上撕下來的
      g.fillStyle = 'rgba(42,44,28,.82)';
      g.fillRect(0, 0, FACE_S, 4);
      g.fillRect(0, FACE_S - 4, FACE_S, 4);
      g.fillStyle = '#c9c693'; g.font = '6px monospace';
      g.fillText('38', 68, 8);
    } else {
      // 錯位：三隻眼、黑洞鼻、歪嘴
      eye(26, 35, 6.8, 5.4, false);
      eye(54, 43, 5.2, 6.8, false);
      eye(40, 50, 3.4, 3.0, true);
      g.fillStyle = '#030307';
      g.beginPath(); g.ellipse(40, 61, 5.2, 4.0, 0, 0, 7); g.fill();
      g.fillStyle = '#08070a';
      g.beginPath();
      g.moveTo(24, 68); g.quadraticCurveTo(41, 76, 57, 69);
      g.quadraticCurveTo(41, 73, 24, 68);
      g.fill();
    }

    // 顆粒 + 逐行錯位：這就是「2000 年的畫質」
    const img = g.getImageData(0, 0, S, S);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - .5) * 22;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    const rowShift = new Int8Array(S);
    for (let y = 0; y < S; y++) {
      if (Math.random() < .10) rowShift[y] = (Math.random() * 7 - 3) | 0;
    }
    for (let y = 0; y < S; y++) {
      const sh = rowShift[y];
      if (!sh) continue;
      const row = d.slice(y * S * 4, (y + 1) * S * 4);
      for (let x = 0; x < S; x++) {
        const sx = ((x - sh) % S + S) % S;
        for (let k = 0; k < 4; k++) d[(y * S + x) * 4 + k] = row[sx * 4 + k];
      }
    }
    g.putImageData(img, 0, 0);

    /* ---- 合成到 16:9 ----
       直接用 80×80 貼滿整個視窗會被橫向拉寬 2.4 倍，
       臉會變成一張扁平的餅。改成：
         · 畫布固定 320×180（16:9），CSS 再 4 倍放大到 1280 → 整數倍，塊邊乾淨
         · 臉以 3 倍整數放大（240×240）置中，額頭與下巴被裁掉 ——
           這是突臉該有的取景：只留眼睛與嘴
         · 徑向挖邊：四角吃掉成純黑，讓臉「從黑裡浮出來」，
           而不是一張矩形貼紙貼在螢幕上
         · 最後壓一條 S 曲線拉對比：暗的更暗，眼白更刺
    ---- */
    const W = 320, H = 180;
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    const G = out.getContext('2d');
    G.imageSmoothingEnabled = false;
    G.fillStyle = '#000';
    G.fillRect(0, 0, W, H);

    // 等比放大，不做橫向拉伸：16:9 的畫框要塞一顆正臉，
    // 臉最多只能佔到 46% 寬 —— 硬拉寬就會變成一張餅。
    // 所以讓「頭高」剛好填滿畫面高度，左右留黑，靠聲壓與震動補衝擊力。
    const sc = 2.7, fw = 80 * sc;
    const dx = (W - fw) / 2;
    const dy = 92 - 45 * sc;                    // 頭的中心略高於畫面中線
    G.drawImage(c, dx, dy, fw, fw);

    // 徑向挖邊
    const rg = G.createRadialGradient(W / 2, H * 0.47, 34, W / 2, H * 0.5, W * 0.50);
    rg.addColorStop(0, 'rgba(0,0,0,0)');
    rg.addColorStop(0.58, 'rgba(0,0,0,.28)');
    rg.addColorStop(0.86, 'rgba(0,0,0,.90)');
    rg.addColorStop(1, 'rgba(0,0,0,1)');
    G.fillStyle = rg;
    G.fillRect(0, 0, W, H);

    // S 曲線拉對比（逐像素，320×180 成本可忽略）
    const im2 = G.getImageData(0, 0, W, H);
    const dd = im2.data;
    for (let i = 0; i < dd.length; i += 4) {
      for (let k = 0; k < 3; k++) {
        let v = dd[i + k] / 255;
        v = v * v * (3 - 2 * v);            // smoothstep：中間拉開、兩端壓死
        v = clamp((v - 0.10) * 1.42, 0, 1); // 抬黑場，讓純黑保持純黑
        dd[i + k] = v * 255;
      }
    }
    G.putImageData(im2, 0, 0);
    return out;
  }

  /* ==========================================================
     7.6 · 突臉系統
     ----------------------------------------------------------
     規範（不是感覺，是可以驗的數字）：
       · 占屏 ≥ 60%，滿屏更好 —— 否則只是「畫面上出現一張圖」
       · 4% 以內完成從無到滿屏（≈14ms），遠快於 100ms 的
         驚嚇反應潛伏期：眼睛還沒看清，杏仁核已經跳了
       · 總時長 0.34s。再長就變成「展示」，恐怖感會掉
       · 每一幀錯位 1–2px：它必須是「一段壞掉的畫面」，
         不是一張靜止的圖
       · 冷卻 1.6s 起：突臉連續出現會立刻變成喜劇
     ========================================================== */
  let shakeAmt = 0, shakeT = 0;

  function shake(amt, dur) {
    shakeAmt = Math.max(shakeAmt, amt * setShake);
    shakeT = Math.max(shakeT, dur || 0.3);
  }

  const SCARE = {
    el: null, ctx: null, cache: [], cool: 0, busy: 0, count: 0, last: null,

    init() {
      this.el = $('mz-face');
      if (!this.el) return;
      this.ctx = this.el.getContext('2d');
      this.ctx.imageSmoothingEnabled = false;
      this.cache = [0, 1, 2].map(faceCanvas);
    },

    slam(variant, opt) {
      opt = opt || {};
      if (!this.el || !this.ctx) return false;
      if (setNoJumpscare && !opt.force) return false;
      if (!opt.force && (this.busy > 0 || this.cool > 0)) return false;
      this.cool = opt.cooldown == null ? 1.6 : opt.cooldown;
      this.busy = 0.34;
      this.count++;
      this.last = { variant: (variant | 0), big: !!opt.big, t: Date.now() };

      const n = this.cache.length;
      const src = this.cache[((variant | 0) % n + n) % n];
      const W = this.el.width, H = this.el.height;
      const paint = () => {
        // 每次重畫都錯位 1–4px：它必須是「一段壞掉的畫面」，不是一張靜止圖
        const jx = (Math.random() * 9 - 4) | 0;
        const jy = (Math.random() * 5 - 2) | 0;
        this.ctx.fillStyle = '#000';
        this.ctx.fillRect(0, 0, W, H);
        this.ctx.drawImage(src, jx, jy);
      };
      paint();

      const el = this.el;
      el.classList.remove('on');
      void el.offsetWidth;
      el.classList.add('on');

      const iv = setInterval(paint, 72);
      setTimeout(() => clearInterval(iv), 340);

      AU.scare(!!opt.big);
      shake(opt.shake == null ? 1 : opt.shake, opt.big ? 0.55 : 0.30);
      return true;
    },

    glitch() {
      const g = hud.glitch;
      if (!g || setReduceFlicker) return;
      g.classList.remove('on');
      void g.offsetWidth;
      g.classList.add('on');
    },

    popup(text, dur) {
      const p = hud.popup;
      if (!p) return;
      const t = $('mz-popup-txt');
      if (t && text) t.textContent = text;
      p.classList.add('on');
      clearTimeout(this.popT);
      this.popT = setTimeout(() => p.classList.remove('on'), dur || 1700);
    },

    tick(dt) {
      if (this.cool > 0) this.cool -= dt;
      if (this.busy > 0) this.busy -= dt;
    }
  };

  /* ==========================================================
     7.7 · 千禧年道具（CRT / 盜版光碟牆 / 假出口 / 白影）
     ========================================================== */
  const Y2K = {
    props: [], frames: [], lights: [], ghosts: [],
    t: 0, modemT: 0, ringT: 0, ghostT: 0, screenT: 0
  };

  /* ==========================================================
     7.8 · 考場層：被紅筆改寫的試卷 / 教室（2006 中式大學）
     提示詞落地：層層疊疊的發黃試卷、重複的名字與不及格分數、
     黑板瘋狂粉筆字、舊木課桌、閃爍螢光燈、漂浮灰塵、霧環。
     全部程序化 CanvasTexture + 自發光材質，不新增真實光源。
     ========================================================== */
  var EXAM = {
    name: '李秀蘭', score: 38, line: '你被改寫了',
    paperMat: null, boardMat: null, wallMesh: null,
    desks: [], tubes: [], dust: null, ring: null, cellList: [],
    glyphMat: null, glyphs: [], ceilingGrid: [], rails: [], crts: [],
    t: 0, cells: 0
  };

  // 數千張發黃試卷：層疊、紅筆重複同一名字與分數、塗改到破裂
  function txExamPaper() {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#8e8259'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 120; i++) {
        g.save();
        g.translate(Math.random() * w, Math.random() * h);
        g.rotate((Math.random() - 0.5) * 0.7);
        const pw = 70 + Math.random() * 120, ph = 96 + Math.random() * 120;
        const y = 176 + Math.random() * 52;
        g.fillStyle = `rgb(${y},${y - 10},${y - 38})`;
        g.fillRect(-pw / 2, -ph / 2, pw, ph);
        g.fillStyle = 'rgba(60,48,28,.35)';
        g.fillRect(-pw / 2, -ph / 2, 2, ph);
        g.textAlign = 'left';
        g.fillStyle = 'rgba(146,24,18,.86)';
        g.font = `bold ${10 + Math.random() * 4}px sans-serif`;
        g.fillText(EXAM.name, -pw / 2 + 7, -ph / 2 + 16);
        g.font = `bold ${14 + Math.random() * 6}px sans-serif`;
        g.fillText(String(EXAM.score), -pw / 2 + 7, -ph / 2 + 38);
        for (let k = 0; k < 4 + (Math.random() * 4 | 0); k++) {
          g.fillStyle = `rgba(150,26,20,${0.25 + Math.random() * 0.4})`;
          g.fillRect(-pw / 2 + 6, -ph / 2 + 48 + k * 9, pw * (0.4 + Math.random() * 0.5), 2);
        }
        if (Math.random() < 0.42) {
          g.strokeStyle = 'rgba(20,16,12,.75)'; g.lineWidth = 2 + Math.random() * 2;
          const cx = (Math.random() - 0.5) * pw, cy = (Math.random() - 0.5) * ph;
          g.beginPath();
          g.moveTo(cx - 14, cy - 14); g.lineTo(cx + 14, cy + 14);
          g.moveTo(cx + 14, cy - 14); g.lineTo(cx - 14, cy + 14);
          g.stroke();
        }
        // 撕口：用細鋸齒缺口 + 深色紙纖維，避免大三角貼紙感
        if (Math.random() < 0.3) {
          g.fillStyle = '#5c5236'; g.beginPath();
          g.moveTo(pw / 2, -ph / 2);
          for (let s = 0; s <= 8; s++) {
            const notch = s % 2 === 0 ? 2 : 7 + Math.random() * 6;
            g.lineTo(pw / 2 - notch, -ph / 2 + s * ph / 8);
          }
          g.lineTo(pw / 2, ph / 2); g.closePath(); g.fill();
        }
        g.restore();
      }
      stains(g, w, h, 30, 0.75);
      cracks(g, w, h, 14);
    });
  }

  // 黑板：瘋狂重疊、不斷重複同一句話的粉筆字
  function txExamBoard() {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#0c1510'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 400; i++) {
        g.fillStyle = `rgba(205,210,190,${Math.random() * 0.05})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 20, 1);
      }
      g.textAlign = 'center';
      g.font = 'bold 22px sans-serif';
      for (let i = 0; i < 200; i++) {
        g.save();
        g.translate(Math.random() * w, Math.random() * h);
        g.rotate((Math.random() - 0.5) * 0.5);
        g.fillStyle = `rgba(222,226,208,${0.05 + Math.random() * 0.12})`;
        g.fillText(EXAM.line, 0, 0);
        g.restore();
      }
      for (let i = 0; i < 9; i++) {
        g.save();
        g.translate(w * (0.12 + Math.random() * 0.76), 40 + i * 52 + Math.random() * 18);
        g.rotate((Math.random() - 0.5) * 0.18);
        g.font = `bold ${26 + Math.random() * 16}px sans-serif`;
        g.fillStyle = `rgba(235,238,220,${0.5 + Math.random() * 0.45})`;
        g.fillText(EXAM.line, 0, 0);
        g.restore();
      }
      stains(g, w, h, 8, 0.25);
    });
  }

  // 發光紅字：半透明粉紅手寫「38 / 李秀蘭」，懸浮在試卷牆前（參考圖最醒目元素）
  // 透明底 + Additive 混合，不滿張鋪色，只讓字本身發光，像被紅筆改寫的幽靈分數。
  function txExamGlyph() {
    return canvasTex(512, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const line = (txt, y, size, glow, a) => {
        g.save();
        g.font = `900 ${size}px "Noto Sans TC","Microsoft JhengHei",sans-serif`;
        g.shadowColor = `rgba(255,86,120,${glow})`;
        g.shadowBlur = 26;
        g.fillStyle = `rgba(255,196,214,${a})`;
        g.fillText(txt, w / 2, y);
        g.shadowBlur = 8;
        g.fillText(txt, w / 2, y);
        g.restore();
      };
      line(String(EXAM.score), h * 0.34, 108, 0.95, 0.96);
      line(EXAM.name, h * 0.72, 74, 0.85, 0.92);
    });
  }

  function buildExamHall() {
    EXAM.t = 0; EXAM.cells = 0; EXAM.cellList = [];
    EXAM.desks = []; EXAM.tubes = [];
    const dist = bfsDist(startCell[0], startCell[1]);
    const maxD = dist[exitCell[1]][exitCell[0]] || 1;
    const span = N * CELL;
    const sx = wx(startCell[0]), sz = wz(startCell[1]);

    EXAM.paperMat = new THREE.MeshStandardMaterial({
      map: txExamPaper(), roughness: 0.98, metalness: 0, color: 0xa89b70, side: THREE.DoubleSide
    });
    EXAM.boardMat = new THREE.MeshStandardMaterial({
      map: txExamBoard(), roughness: 1, metalness: 0, color: 0x9aa08c, side: THREE.DoubleSide
    });

    // 1) 深處牆面全部覆蓋試卷（一個 InstancedMesh，1 draw call）
    const cand = [];
    for (const b of wallBoxes) {
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      if (Math.hypot(cx - sx, cz - sz) < CELL * 4) continue;
      cand.push({ b, cx, cz });
    }
    if (cand.length) {
      const inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), EXAM.paperMat, cand.length * 2);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      const pos = new THREE.Vector3(), scl = new THREE.Vector3();
      let ii = 0;
      for (const it of cand) {
        const b = it.b, alongX = (b.x1 - b.x0) > (b.z1 - b.z0);
        const len = alongX ? (b.x1 - b.x0) : (b.z1 - b.z0);
        for (let side = -1; side <= 1; side += 2) {
          if (alongX) {
            pos.set(it.cx, WALL_H / 2, side < 0 ? b.z0 - 0.012 : b.z1 + 0.012);
            q.setFromAxisAngle(up, side < 0 ? Math.PI : 0);
          } else {
            pos.set(side < 0 ? b.x0 - 0.012 : b.x1 + 0.012, WALL_H / 2, it.cz);
            q.setFromAxisAngle(up, side < 0 ? -Math.PI / 2 : Math.PI / 2);
          }
          scl.set(len * 0.98, WALL_H * 0.94, 1);
          m4.compose(pos, q, scl);
          inst.setMatrixAt(ii++, m4);
        }
      }
      inst.count = ii;
      inst.instanceMatrix.needsUpdate = true;
      inst.frustumCulled = false;
      scene.add(inst);
      EXAM.wallMesh = inst;
    }

    // 2) 選 4 個深處教室格：黑板 + 舊木課桌 + 自發光螢光燈
    const taken = new Set();
    tapeCells.forEach(t => taken.add(t.join(',')));
    taken.add(startCell.join(',')); taken.add(exitCell.join(','));
    const pool = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = dist[y][x];
      if (d < maxD * 0.5 || d > maxD * 0.94 || taken.has(x + ',' + y)) continue;
      pool.push([x, y]);
    }
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b4f32, roughness: 0.88 });
    for (let k = 0; k < 4 && pool.length; k++) {
      const c = pool.splice((Math.random() * pool.length) | 0, 1)[0];
      const gx = wx(c[0]), gz = wz(c[1]);
      EXAM.cells++; EXAM.cellList.push([c[0], c[1]]);

      const bg = new THREE.Group();
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.05), EXAM.boardMat);
      board.position.y = 1.62; bg.add(board);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.82, 1.16, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x2b2419, roughness: 0.9 }));
      frame.position.set(0, 1.62, -0.04); bg.add(frame);
      bg.position.set(gx, 0, gz - 0.75);
      bg.rotation.y = Math.random() * Math.PI * 2;
      scene.add(bg); EXAM.desks.push(bg);

      // 2×2 成排課桌（參考圖的教室）：兩列兩排，桌面放一張泛黃試卷
      const paperTop = new THREE.MeshStandardMaterial({ color: 0xa89b70, roughness: 1 });
      for (let row = 0; row < 2; row++) for (let col = 0; col < 2; col++) {
        const dg = new THREE.Group();
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.045, 0.44), wood);
        top.position.y = 0.72; dg.add(top);
        const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.28), paperTop);
        sheet.rotation.x = -Math.PI / 2; sheet.position.y = 0.745; dg.add(sheet);
        for (const ox of [-0.28, 0.28]) for (const oz of [-0.17, 0.17]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.70, 0.035), wood);
          leg.position.set(ox, 0.35, oz); dg.add(leg);
        }
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.32), wood);
        seat.position.set(0, 0.44, 0.48); dg.add(seat);
        dg.position.set(gx + (col ? 0.5 : -0.62), 0, gz + (row ? 0.62 : -0.18));
        dg.rotation.y = (Math.random() - 0.5) * 0.12;
        scene.add(dg); EXAM.desks.push(dg);
      }

      // 礦棉板吊頂格柵（教室上方 0.9×0.9 淺框）：參考圖天花板格線
      const gridG = new THREE.Group();
      const gridMat = new THREE.MeshBasicMaterial({ color: 0x6b6a54, transparent: true, opacity: 0.30, depthWrite: false });
      for (let gi = -1; gi <= 1; gi++) {
        const bx = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.02, 0.03), gridMat);
        bx.position.set(0, 2.965, gi * 0.58); gridG.add(bx);
        const bz = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 1.75), gridMat);
        bz.position.set(gi * 0.58, 2.965, 0); gridG.add(bz);
      }
      gridG.position.set(gx, 0, gz); scene.add(gridG); EXAM.ceilingGrid.push(gridG);

      // 教室角落的老 CRT（參考圖 3/4）：綠光螢幕
      const crt = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.36),
        new THREE.MeshStandardMaterial({ color: 0x3a3733, roughness: 0.85 }));
      crt.add(shell);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.22),
        new THREE.MeshBasicMaterial({ color: 0x7fe08a }));
      scr.position.z = 0.185; crt.add(scr);
      crt.position.set(gx + 0.86, 0.72, gz - 0.72);
      crt.rotation.y = (Math.random() - 0.5) * 0.6;
      scene.add(crt); EXAM.crts.push(crt);

      for (let t = 0; t < 2; t++) {
        const tm = new THREE.MeshBasicMaterial({ color: 0x93a85e });
        const tube = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.045, 0.11), tm);
        tube.position.set(gx + (t ? 0.5 : -0.5), 2.82, gz);
        tube.rotation.y = Math.random() * Math.PI;
        const halo = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.16, 0.28),
          new THREE.MeshBasicMaterial({ color: 0x8fa356, transparent: true, opacity: 0.16, depthWrite: false }));
        tube.add(halo);
        scene.add(tube);
        EXAM.tubes.push({ mat: tm, phase: Math.random() * 7 });
      }
    }

    // 3) 大量漂浮灰塵
    const cnt = 700, arr = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      arr[i * 3] = (Math.random() - 0.5) * span;
      arr[i * 3 + 1] = 0.15 + Math.random() * 2.8;
      arr[i * 3 + 2] = (Math.random() - 0.5) * span;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    EXAM.dust = new THREE.Points(pg, new THREE.PointsMaterial({
      color: 0xd6cfae, size: 0.024, transparent: true, opacity: 0.5,
      depthWrite: false, sizeAttenuation: true
    }));
    EXAM.dust.frustumCulled = false;
    scene.add(EXAM.dust);

    // 4) 環繞持續動態的霧環（窗外與走廊外側）
    const ring = new THREE.Group(), rad = span * 0.52, seg = 10;
    for (let i = 0; i < seg; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(2 * Math.PI * rad / seg * 1.25, 6.5),
        new THREE.MeshBasicMaterial({ color: 0x768341, transparent: true, opacity: 0.13,
          depthWrite: false, side: THREE.DoubleSide })
      );
      const a = i * Math.PI * 2 / seg;
      m.position.set(Math.cos(a) * rad, 2.8, Math.sin(a) * rad);
      m.rotation.y = -a + Math.PI / 2;
      ring.add(m);
    }
    scene.add(ring); EXAM.ring = ring;

    // 5) 試卷牆上的發光紅字：沿牆面貼「38 / 李秀蘭」幽靈分數（透明底 Additive）
    EXAM.glyphMat = new THREE.MeshBasicMaterial({
      map: txExamGlyph(), transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, fog: true
    });
    const glyphCand = [];
    for (const b of wallBoxes) {
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      if (Math.hypot(cx - sx, cz - sz) < CELL * 4) continue;
      glyphCand.push({ b, cx, cz });
    }
    if (glyphCand.length) {
      const step = Math.max(1, Math.floor(glyphCand.length / 16));
      let gi = 0;
      for (let idx = 0; idx < glyphCand.length && gi < 16; idx += step, gi++) {
        const it = glyphCand[idx], b = it.b;
        const alongX = (b.x1 - b.x0) > (b.z1 - b.z0);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), EXAM.glyphMat);
        if (alongX) {
          m.position.set(it.cx, 1.45 + (gi % 3) * 0.32, b.z0 - 0.02);
          m.rotation.y = Math.PI;
        } else {
          m.position.set(b.x0 - 0.02, 1.45 + (gi % 3) * 0.32, it.cz);
          m.rotation.y = -Math.PI / 2;
        }
        scene.add(m); EXAM.glyphs.push(m);
      }
    }

    // 6) 樓梯間扶手（參考圖 1/2）：出口格的白色金屬欄杆
    const ex = wx(exitCell[0]), ez = wz(exitCell[1]);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xc9cbc0, roughness: 0.45, metalness: 0.4 });
    for (const side of [-1, 1]) {
      const rg = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.6), railMat);
      bar.rotation.x = -0.38; bar.position.set(side * 0.78, 1.0, 0); rg.add(bar);
      for (const pz of [-0.72, 0.72]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.95, 0.05), railMat);
        post.position.set(side * 0.78, 0.48, pz); rg.add(post);
      }
      rg.position.set(ex, 0, ez); scene.add(rg); EXAM.rails.push(rg);
    }
  }

  function updateExamHall(dt) {
    if (!EXAM.tubes.length && !EXAM.dust) return;
    EXAM.t += dt;
    const t = EXAM.t;
    for (const tb of EXAM.tubes) {
      const f = 0.55 + 0.45 * Math.sin(t * 23 + tb.phase) + (Math.random() < 0.06 ? -0.5 : 0);
      const k = clamp(0.55 + (f - 0.55) * (0.25 + setFlicker * 0.75), 0.08, 1);
      tb.mat.color.setRGB(0.58 * k + 0.08, 0.66 * k + 0.08, 0.36 * k + 0.04);
    }
    if (EXAM.dust) {
      const p = EXAM.dust.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 4) {
        let y = p.getY(i) + dt * 0.055;
        if (y > 3.0) y = 0.12;
        p.setY(i, y);
      }
      p.needsUpdate = true;
      EXAM.dust.rotation.y += dt * 0.004;
    }
    if (EXAM.ring) EXAM.ring.rotation.y += dt * 0.035;
    // 發光紅字呼吸：像被反覆改寫的分數，忽明忽暗
    if (EXAM.glyphMat) {
      const pulse = 0.62 + 0.30 * Math.sin(t * 1.9) + (Math.random() < 0.02 ? -0.28 : 0);
      EXAM.glyphMat.opacity = clamp(pulse, 0.18, 0.98) * (0.25 + setFlicker * 0.75);
    }
  }

  // 四張不同的雪花：輪播，不做即時重繪（避免每幀上傳貼圖）
  function staticFrames() {
    const out = [];
    for (let k = 0; k < 5; k++) {
      out.push(canvasTex(64, 64, (g, w, h) => {
        const d = g.createImageData(w, h);
        for (let i = 0; i < d.data.length; i += 4) {
          const v = Math.random() * 255 | 0;
          // 偏綠的靜電：老電視的螢光粉是 P22，暗部本來就發綠
          d.data[i] = v * 0.72;
          d.data[i + 1] = v;
          d.data[i + 2] = v * 0.78;
          d.data[i + 3] = 255;
        }
        g.putImageData(d, 0, 0);
      }));
    }
    return out;
  }

  // 1999→2000 的三張牆上海報
  function y2kPoster(idx) {
    return canvasTex(256, 384, (g, w, h) => {
      if (idx === 0) {
        // 千禧蟲警告：黑黃斜紋 + 大字
        g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, w, h);
        g.save();
        g.beginPath(); g.rect(0, 0, w, 54); g.clip();
        for (let x = -h; x < w + h; x += 26) {
          g.fillStyle = '#1a1a18';
          g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 13, 0); g.lineTo(x + 13 + 54, 54); g.lineTo(x + 54, 54); g.closePath(); g.fill();
        }
        g.restore();
        g.fillStyle = '#14120f';
        g.font = '900 40px "Noto Sans TC","Microsoft JhengHei",sans-serif';
        g.textAlign = 'center';
        g.fillText('千禧蟲', w / 2, 118);
        g.fillText('Y2K', w / 2, 166);
        g.font = '700 21px "Noto Sans TC",sans-serif';
        g.fillText('電腦會停止嗎？', w / 2, 206);
        g.fillStyle = 'rgba(20,18,15,.55)';
        g.fillRect(24, 226, w - 48, 2);
        g.font = '400 15px "Noto Sans TC",sans-serif';
        g.fillStyle = 'rgba(20,18,15,.7)';
        ['一九九九年十二月', '所有電器都可能失效', '請儲備水與蠟燭'].forEach((t, i) => g.fillText(t, w / 2, 258 + i * 26));
        g.fillStyle = '#a83a26';
        g.fillRect(0, h - 34, w, 34);
        g.fillStyle = '#f2e8d0';
        g.font = '700 16px "Noto Sans TC",sans-serif';
        g.fillText('本店不負責', w / 2, h - 12);
      } else if (idx === 1) {
        // 尋人啟事：一張太模糊的證件照
        g.fillStyle = '#dcd2ba'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#2a2620';
        g.font = '900 30px "Noto Sans TC",sans-serif';
        g.textAlign = 'center';
        g.fillText('尋 人', w / 2, 46);
        // 照片框
        g.fillStyle = '#8e8878'; g.fillRect(48, 68, w - 96, 152);
        g.fillStyle = '#3b3a35'; g.fillRect(54, 74, w - 108, 140);
        // 照片裡的人：簡筆，臉被刮花
        g.fillStyle = '#6d6a5f';
        g.beginPath(); g.ellipse(w / 2, 126, 27, 34, 0, 0, 7); g.fill();
        g.fillRect(w / 2 - 42, 168, 84, 52);
        g.fillStyle = 'rgba(18,16,14,.82)';
        g.fillRect(w / 2 - 34, 120, 68, 4);
        g.fillRect(w / 2 - 30, 132, 60, 3);
        g.fillStyle = 'rgba(226,220,200,.5)';
        g.font = '400 11px "Courier New",monospace';
        g.fillText('PHOTO LOST', w / 2, 206);
        g.fillStyle = '#2a2620';
        g.font = '700 17px "Noto Sans TC",sans-serif';
        g.fillText('最後見於 后里 便利商店', w / 2, 254);
        g.font = '400 14px "Noto Sans TC",sans-serif';
        g.fillText('穿藍色制服 · 沒有影子', w / 2, 280);
        g.fillStyle = '#a83a26';
        g.font = '900 24px "Noto Sans TC",sans-serif';
        g.fillText('0 9 X X - 4 2 1 8', w / 2, 322);
        g.font = '400 12px "Noto Sans TC",sans-serif';
        g.fillStyle = 'rgba(20,18,15,.5)';
        g.fillText('（號碼已被停用）', w / 2, 348);
      } else {
        // 盜版光碟封面
        g.fillStyle = '#0d1420'; g.fillRect(0, 0, w, h);
        const gr = g.createLinearGradient(0, 0, w, h);
        gr.addColorStop(0, 'rgba(60,120,180,.55)');
        gr.addColorStop(.5, 'rgba(20,40,70,.2)');
        gr.addColorStop(1, 'rgba(120,60,140,.45)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        g.fillStyle = '#ffd23a';
        g.font = '900 34px "Noto Sans TC",sans-serif';
        g.textAlign = 'center';
        g.fillText('極速賽車', w / 2, 120);
        g.fillStyle = '#e8e2cc';
        g.font = '900 56px Impact,"Arial Black",sans-serif';
        g.fillText('2000', w / 2, 182);
        g.strokeStyle = 'rgba(255,210,58,.7)'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(30, 206); g.lineTo(w - 30, 206); g.stroke();
        g.fillStyle = '#7fd4e8';
        g.font = '700 22px "Noto Sans TC",sans-serif';
        g.fillText('100 合 1 超值包', w / 2, 246);
        g.fillStyle = 'rgba(232,226,204,.6)';
        g.font = '400 14px "Courier New",monospace';
        g.fillText('CD-ROM  ·  FOR WIN 98/ME', w / 2, 278);
        g.fillStyle = '#a83a26';
        g.fillRect(0, h - 52, w, 52);
        g.fillStyle = '#f4ead4';
        g.font = '700 15px "Noto Sans TC",sans-serif';
        g.fillText('本片不含任何遊戲', w / 2, h - 22);
      }
      // 一律壓舊、壓髒
      g.fillStyle = 'rgba(20,18,16,.14)'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(30,26,22,${Math.random() * .10})`;
        g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
      }
    });
  }

  // 找一面可以貼東西的牆，回傳「站在格中央時，靠牆的位移與朝向」
  function wallSpot(cx, cy) {
    const c = mazeGrid[cy][cx];
    const off = CELL / 2 - WALL_T / 2 - 0.06;
    if (c.N) return { dx: 0, dz: -off, ry: 0 };
    if (c.S) return { dx: 0, dz: off, ry: Math.PI };
    if (c.W) return { dx: -off, dz: 0, ry: Math.PI / 2 };
    if (c.E) return { dx: off, dz: 0, ry: -Math.PI / 2 };
    return null;
  }

  function buildCRT(cx, cy) {
    const spot = wallSpot(cx, cy);
    if (!spot) return null;
    const g = new THREE.Group();
    g.position.set(wx(cx) + spot.dx, 0, wz(cy) + spot.dz);
    g.rotation.y = spot.ry;

    const shell = new THREE.MeshStandardMaterial({ color: 0x3a3733, roughness: 0.82, metalness: 0.12 });
    // 紙箱墊高：老電視不會直接放地上
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, 0.40, 0.66),
      new THREE.MeshStandardMaterial({ color: 0x2a2419, roughness: 1.0 })
    );
    crate.position.y = 0.20;
    g.add(crate);

    const front = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.62, 0.40), shell);
    front.position.y = 0.72;
    g.add(front);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.44, 0.34), shell);
    back.position.set(0, 0.72, -0.36);
    g.add(back);

    const scrMat = new THREE.MeshBasicMaterial({ map: Y2K.frames[0], toneMapped: false });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.42), scrMat);
    scr.name = 'crtScreen';
    scr.position.set(0, 0.73, 0.206);
    g.add(scr);

    // 螢幕上突然出現的臉（平時 opacity 0）
    const faceMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(faceCanvas(1)),
      toneMapped: false, transparent: true, opacity: 0, depthWrite: false
    });
    const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.42), faceMat);
    facePlane.position.set(0, 0.73, 0.212);
    g.add(facePlane);

    // 螢光綠是走廊裡唯一的冷光，也是唯一「不屬於這棟樓」的光
    const lt = new THREE.PointLight(0x7fe08a, 3.4, 6.2, 1.7);
    lt.position.set(0, 0.80, 0.52);
    g.add(lt);

    g.name = 'crt';
    scene.add(g);
    return { g, scr, facePlane, lt, cx, cy, k: Y2K.props.length };
  }

  function buildPoster(cx, cy, idx) {
    const spot = wallSpot(cx, cy);
    if (!spot) return null;
    const g = new THREE.Group();
    g.position.set(wx(cx) + spot.dx * 1.02, 0, wz(cy) + spot.dz * 1.02);
    g.rotation.y = spot.ry;
    const h = idx === 2 ? 0.46 : 0.60;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(h * 0.667, h),
      new THREE.MeshStandardMaterial({ map: y2kPoster(idx), roughness: 0.95, metalness: 0 })
    );
    m.position.set(0, 1.62, 0.02);
    g.add(m);
    scene.add(g);
    return { g };
  }

  // 白影：不反光、不受霧影響的純色人形，一閃就沒
  function buildGhost() {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x8e8a7e, transparent: true, opacity: 0.78, fog: true, depthWrite: false });
    const add = (w, h, d, x, y) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, 0); g.add(m); return m;
    };
    // 比例照人體：肩 1.78 / 頸 1.74 / 髖 0.86 / 手垂到 0.66 / 腳底 0.02。
    // 第一版把頭放在 1.94、軀幹只到 1.78，中間留了一段空隙 ——
    // 遠看像一顆浮著的頭，近看像薑餅人。
    add(0.32, 0.92, 0.22, 0, 1.32);            // 軀幹
    add(0.28, 0.24, 0.21, 0, 0.86);            // 髖
    add(0.13, 0.10, 0.14, 0, 1.79);            // 頸
    add(0.20, 0.26, 0.21, 0, 1.96);            // 頭
    add(0.075, 1.06, 0.085, -0.20, 1.20);      // 左臂
    add(0.075, 1.06, 0.085, 0.20, 1.20);       // 右臂
    add(0.095, 0.84, 0.10, -0.09, 0.42);       // 左腿
    add(0.095, 0.84, 0.10, 0.09, 0.42);        // 右腿
    g.name = 'ghost';
    g.visible = false;
    scene.add(g);
    return { g, mat };
  }

  /* ---- 假出口：門後面是磚 ---- */
  function buildFakeExit(cx, cy) {
    const spot = wallSpot(cx, cy);
    if (!spot) return null;
    const g = new THREE.Group();
    g.position.set(wx(cx) + spot.dx, 0, wz(cy) + spot.dz);
    g.rotation.y = spot.ry;

    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(1.10, 2.06, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.78, metalness: 0.12 })
    );
    leaf.position.set(0, 1.03, 0.04);
    g.add(leaf);
    // 門框
    const fm = new THREE.MeshStandardMaterial({ color: 0x4a443c, roughness: 0.85 });
    [[-0.60, 1.03], [0.60, 1.03]].forEach(([x, y]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.14, 0.10), fm);
      m.position.set(x, y, 0.04); g.add(m);
    });

    // 燈箱：冷白，跟真出口的番茄紅是刻意的一組對照
    const tex = canvasTex(256, 96, (c, w, h) => {
      c.fillStyle = '#2b3330'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#cfe4d4';
      c.font = '700 50px "Noto Sans TC","Microsoft JhengHei",sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('安全出口', w / 2, h / 2 + 2);
      // 印歪的燈箱：字有一條錯位
      c.save(); c.globalAlpha = .45;
      c.fillText('安全出口', w / 2 + 4, h / 2 + 2);
      c.restore();
    });
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.94, 0.34),
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
    );
    sign.position.set(0, 2.36, 0.10);
    g.add(sign);

    const lt = new THREE.PointLight(0xbfe0cc, 2.0, 4.4, 1.9);
    lt.position.set(0, 2.05, 0.55);
    g.add(lt);

    scene.add(g);
    return { g, sign, lt, cx, cy, tripped: false };
  }

  /* ---- 把道具撒進迷宮 ---- */
  function buildY2K() {
    Y2K.frames = staticFrames();
    Y2K.props = []; Y2K.lights = []; Y2K.ghosts = [];

    const dist = bfsDist(startCell[0], startCell[1]);
    const maxD = dist[exitCell[1]][exitCell[0]] || 1;
    const taken = new Set();
    tapeCells.forEach(t => taken.add(t.join(',')));
    taken.add(startCell.join(','));
    taken.add(exitCell.join(','));

    // 候選格：離起點 25%–95%
    const pool = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = dist[y][x];
      if (d < maxD * 0.22) continue;
      if (taken.has(x + ',' + y)) continue;
      pool.push([x, y, d]);
    }
    const pick = (fn) => {
      for (let k = 0; k < 60; k++) {
        const c = pool[(Math.random() * pool.length) | 0];
        if (!c) break;
        if (taken.has(c[0] + ',' + c[1])) continue;
        taken.add(c[0] + ',' + c[1]);
        return c;
      }
      return null;
    };

    // 兩台 CRT：固定在走廊裡，是唯一的綠光
    for (let i = 0; i < 2; i++) {
      const c = pick();
      if (!c) break;
      const p = buildCRT(c[0], c[1]);
      if (p) Y2K.props.push(p);
    }
    // 三張海報
    for (let i = 0; i < 3; i++) {
      const c = pick();
      if (!c) break;
      buildPoster(c[0], c[1], i);
    }
    // 假出口：放在遠離真出口的角落
    const cand = pool
      .filter(c => !taken.has(c[0] + ',' + c[1]))
      .filter(c => Math.hypot(c[0] - exitCell[0], c[1] - exitCell[1]) > 8)
      .sort((a, b) => b[2] - a[2]);
    if (cand.length) {
      const c = cand[0];
      taken.add(c[0] + ',' + c[1]);
      const f = buildFakeExit(c[0], c[1]);
      if (f) Y2K.fakeExit = f;
    }

    Y2K.ghosts.push(buildGhost());
    Y2K.ghostT = rnd(18, 34);
    Y2K.modemT = rnd(24, 46);
    Y2K.ringT = rnd(34, 62);
    Y2K.screenT = 0;      // 0 → 開局第一幀就開始滾，不要靜止十幾秒
    Y2K.t = 0;
  }

  /* ---- 每幀更新千禧年層 ---- */
  function updateY2K(dt) {
    if (!Y2K.props.length && !Y2K.ghosts.length) return;
    Y2K.t += dt;
    const t = Y2K.t;

    // CRT：雪花輪播 + 綠光呼吸；玩家靠近且它在追你時，螢幕閃一張臉
    Y2K.screenT -= dt;
    for (const p of Y2K.props) {
      const d = Math.hypot(p.g.position.x - player.x, p.g.position.z - player.z);
      if (d > 16) continue;
      if (Y2K.screenT <= 0) {
        p.scr.material.map = Y2K.frames[(Math.random() * Y2K.frames.length) | 0];
      }
      p.lt.intensity = 2.9 + Math.sin(t * 6.3 + p.k) * 0.55 + (Math.random() < 0.025 ? -2.0 : 0);
      // 臉：只在 4.5m 內、且它正在追你的時候
      const want = (d < 4.5 && mon.state === 'hunt') ? 0.9 : 0;
      p.facePlane.material.opacity = lerp(p.facePlane.material.opacity, want, Math.min(1, dt * 6));
    }
    if (Y2K.screenT <= 0) Y2K.screenT = rnd(0.09, 0.16);

    // 白影：低理智時，走廊盡頭會站一個不該站著的東西
    Y2K.ghostT -= dt;
    if (Y2K.ghostT <= 0 && state.mode === 'playing') {
      Y2K.ghostT = rnd(20, 38);
      if (state.sanity < 68 && flashFigure()) {
        AU.hiss(1.1);
        shake(0.55, 0.4);
      }
    }
    for (const gh of Y2K.ghosts) {
      if (!gh.g.visible) continue;
      gh.hideT -= dt;
      // 它不退場，它只是被發現了 —— 慢慢淡掉
      gh.mat.opacity = clamp(gh.hideT / 0.42, 0, 1) * 0.78;
      if (gh.hideT <= 0) { gh.g.visible = false; gh.mat.opacity = 0.78; }
    }

    // 環境音：撥號上網 / 老電話。放在深夜的走廊裡，是最不對勁的東西
    Y2K.modemT -= dt;
    if (Y2K.modemT <= 0) {
      Y2K.modemT = rnd(38, 72);
      if (state.mode === 'playing' && state.batt > 0) AU.modem();
    }
    Y2K.ringT -= dt;
    if (Y2K.ringT <= 0) {
      Y2K.ringT = rnd(42, 80);
      if (state.mode === 'playing') AU.ring();
    }
  }

  // 在視線內、4–10m 處放一個白影
  function flashFigure() {
    const gh = Y2K.ghosts[0];
    if (!gh || gh.g.visible) return false;
    // 三段退讓：先在正前方的小錐角、中距離找（最嚇人），
    // 找不到就放寬角度，再找不到就放寬距離。
    // 只做一輪的話，站在短走廊或死巷裡會一直失敗 ——
    // 等於這條機制在最需要它的地方（狹窄死角）永遠不觸發。
    const tries = [
      { n: 45, spread: 0.55, dmin: 4.2, dmax: 9.5 },
      { n: 45, spread: Math.PI, dmin: 4.2, dmax: 9.5 },
      { n: 45, spread: Math.PI, dmin: 2.6, dmax: 12.5 }
    ];
    for (const T of tries) {
      for (let k = 0; k < T.n; k++) {
        const ang = player.yaw + rnd(-T.spread, T.spread);
        const dist = rnd(T.dmin, T.dmax);
        const x = player.x - Math.sin(ang) * dist;
        const z = player.z - Math.cos(ang) * dist;
        const [cx, cy] = cellOf(x, z);
        if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue;
        const px = wx(cx), pz = wz(cy);
        if (Math.hypot(px - player.x, pz - player.z) < 2.2) continue;
        if (!losClear(player.x, player.z, px, pz)) continue;
        gh.g.position.set(px, 0, pz);
        gh.g.rotation.y = Math.atan2(player.x - px, player.z - pz);
        gh.g.visible = true;
        gh.showT = 0.42;
        gh.hideT = 0.42;
        return true;
      }
    }
    return false;
  }

  const SCREENS = {
    title: () => `
      <div class="mz-panel mz-title-panel">
        <div class="mz-kicker">CORRIDOR ENGINE　FROM SURVEILLANCE　·　2005</div>
        <h1>長廊<span>·</span>2005</h1>
        <div class="mz-subtitle">二〇〇五 · 十人聯機恐怖闖關 · 你們必須分開，才能一起出去</div>
        <div class="mz-sep"></div>
        <p class="mz-lead">二〇〇五年，凌晨四點。你推開便利店的後門，想抄近路回家。<br>
        門在身後合上。走廊裡沒有窗，也沒有盡頭。<br>
        牆上貼著一九九九年的千禧蟲警告，紙還是新的。</p>
        <ul class="mz-how">
          <li><b>WASD</b> 移動 · <b>Shift</b> 奔跑 · <b>滑鼠</b> 環視 · <b>F</b> 手電筒</li>
          <li>找齊 <b>5 支磁帶</b>，再回到那扇<b>亮著紅燈的門</b>。</li>
          <li>走廊裡有電視、有撥號上網的聲音。<b>那些都不是這棟樓該有的東西</b>。</li>
          <li>不要盯著它看。你看它越久，它離你越近。</li>
          <li>聽見磁帶在轉，就表示有人在錄。<b>錄的是你。</b></li>
        </ul>
        <div class="mz-avatar-pick">
          <div class="mz-avatar-cap">你 的 角 色</div>
          <div class="mz-avatars" id="mz-avatars" role="radiogroup" aria-label="選擇你的學生角色"></div>
          <div class="mz-movehint"><b>WASD</b>／方向鍵 在教室走動 · 按住 <b>Shift</b> 奔跑</div>
        </div>
        <button id="mz-start">推 門 進 去</button>
        <button id="mz-set-open" class="mz-set-link">設　置</button>
        <p class="mz-tip">建議戴耳機 · 請在安靜的房間裡玩</p>
        <p class="mz-credit">學生角色模型：Polyfork（CC BY 4.0）· 所選角色會站在教室裡（聯機時也是隊友看到的你）</p>
      </div>`,
    dead: (s) => `
      <div class="mz-panel mz-end mz-death">
        <h1>你停在這裡</h1>
        <div class="mz-sep"></div>
        <p class="mz-lead">走廊把聲音收走了。<br>你聽見自己的呼吸，然後連呼吸也沒有了。</p>
        <div class="mz-stat">
          <div>存活<b>${s.time}</b></div>
          <div>磁帶<b>${s.tapes} / ${TAPE_TOTAL}</b></div>
        </div>
        <div class="mz-end-btns">
          <button class="mz-again" id="mz-again">再 走 一 次</button>
          <button class="mz-again mz-again-ghost" id="mz-to-title">返 回 主 標 題</button>
        </div>
      </div>`,
    won: (s) => `
      <div class="mz-panel mz-end mz-win">
        <h1>你出來了</h1>
        <div class="mz-sep"></div>
        <p class="mz-lead">門外是凌晨四點的街。<br>路燈亮著，蟬聲早就停了。<br>你手裡有五支磁帶，你不記得自己是什麼時候錄的。</p>
        <div class="mz-stat">
          <div>耗時<b>${s.time}</b></div>
          <div>理智<b>${Math.round(s.sanity)}</b></div>
        </div>
        <div class="mz-end-btns">
          <button class="mz-again" id="mz-again">再 走 一 次</button>
          <button class="mz-again mz-again-ghost" id="mz-to-title">返 回 主 標 題</button>
        </div>
      </div>`,
    // ── ESC 暫停選單（恐怖遊戲慣例：縱向清單＋說明列＋二次確認）──
    // view: menu（主選單）| help（操作說明）| confirm（重新開始 / 返回主標題 的二次確認）
    paused: (s) => {
      const view = s.view || 'menu';
      const head = `
        <div class="mz-pause-tag"><i></i>PAUSED<span>·</span>錄影暫停</div>
        <h1>暫 停</h1>
        <div class="mz-sep"></div>
        <div class="mz-pause-stat">
          <div>存活<b>${s.time}</b></div>
          <div>磁帶<b>${s.tapes} / ${TAPE_TOTAL}</b></div>
          <div>理智<b>${Math.round(s.sanity)}</b></div>
        </div>`;
      if (view === 'help') {
        return `
        <div class="mz-panel mz-pause mz-pause-sub mz-pause-help">
          ${head}
          <div class="mz-pause-cap">操 作 說 明</div>
          <ul class="mz-how mz-pause-keys">
            <li><b>W A S D</b> 移動 · <b>Shift</b> 奔跑 · <b>滑鼠</b> 移動即轉視角</li>
            <li><b>F</b> 手電筒 · <b>[ ]</b> 或 <b>- =</b> 調整視角靈敏度</li>
            <li><b>Esc</b> 暫停；暫停時再按一次 <b>Esc</b> 回到走廊</li>
            <li>方向鍵 <b>↑ ↓</b> 選擇 · <b>Enter</b> 確認 · <b>Esc</b> 返回上一層</li>
            <li>找齊 <b>5 支磁帶</b>，回到那扇<b>亮著紅燈的門</b>。</li>
            <li>不要盯著它看。你看它越久，它離你越近。</li>
          </ul>
          <div class="mz-pause-menu">
            <button class="mz-pm-item mz-pm-primary" id="mz-pm-help-back"><i>←</i><span>返 回 暫 停 選 單</span></button>
          </div>
        </div>`;
      }
      if (view === 'confirm') {
        const toTitle = s.action === 'title';
        return `
        <div class="mz-panel mz-pause mz-pause-sub mz-pause-confirm" data-confirm="${toTitle ? 'title' : 'restart'}">
          ${head}
          <p class="mz-pause-warn">${toTitle
            ? '返回主標題？<br><b>本局進度不會保存</b>，你將回到便利店的後門。'
            : '重新開始？<br><b>已收集的磁帶與存活時間</b>都會清空。'}</p>
          <div class="mz-pause-menu mz-pause-menu-row">
            <button class="mz-pm-item mz-pm-primary" id="mz-pm-confirm-no"><i>←</i><span>取 消</span></button>
            <button class="mz-pm-item ${toTitle ? 'mz-pm-danger' : ''}" id="mz-pm-confirm-yes"><span>${toTitle ? '確 認 返 回' : '確 認 重 開'}</span></button>
          </div>
        </div>`;
      }
      return `
      <div class="mz-panel mz-pause">
        ${head}
        <p class="mz-lead">走廊在等你。<span class="mz-pause-blink">●</span></p>
        <div class="mz-pause-menu" role="menu" aria-label="暫停選單">
          <button class="mz-pm-item mz-pm-primary" id="mz-resume" role="menuitem" data-desc="回到走廊。手電筒還亮著。"><i>01</i><span>繼 續 遊 戲</span><em>Esc</em></button>
          <button class="mz-pm-item" id="mz-pm-restart" role="menuitem" data-desc="從便利店後門重新開始。本局進度會清空。"><i>02</i><span>重 新 開 始</span></button>
          <button class="mz-pm-item" id="mz-set-open" role="menuitem" data-desc="調整畫面、聲音、操作、遊戲與無障礙設定。"><i>03</i><span>選 項 設 置</span></button>
          <button class="mz-pm-item" id="mz-pm-help" role="menuitem" data-desc="查看操作按鍵與通關提示。"><i>04</i><span>操 作 說 明</span></button>
          <button class="mz-pm-item mz-pm-danger" id="mz-pm-title" role="menuitem" data-desc="回到主標題畫面。本局進度不會保存。"><i>05</i><span>返 回 主 標 題</span></button>
        </div>
        <p class="mz-pause-desc" id="mz-pause-desc">↑ ↓ 選擇 · Enter 確認 · Esc 繼續</p>
        <p class="mz-pause-foot">本作不會自動存檔 · 返回主標題後本局進度將會遺失</p>
      </div>`;
    }
  };

  function pauseData(view, action) {
    return {
      view: view || 'menu', action: action || '',
      time: fmtTime(state.time), tapes: state.tapes, sanity: state.sanity
    };
  }

  // 暫停面板的預設焦點：主選單停在「繼續遊戲」；二次確認停在「取消」（防手滑）；說明頁停在「返回」
  function focusPauseDefault() {
    if (state.mode !== 'paused') return;
    const box = hud.screen.querySelector('.mz-pause');
    if (!box) return;
    const el = box.classList.contains('mz-pause-confirm') ? $('mz-pm-confirm-no')
      : box.classList.contains('mz-pause-help') ? $('mz-pm-help-back')
      : $('mz-resume');
    if (el) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
  }

  // 切換暫停面板的子頁（menu / help / confirm），不改變 state.mode
  function showPause(view, action) {
    if (state.mode !== 'paused') return;
    showScreen('paused', pauseData(view, action));
  }

  function bindPause() {
    const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    on('mz-pm-restart', () => showPause('confirm', 'restart'));
    on('mz-pm-title', () => showPause('confirm', 'title'));
    on('mz-pm-help', () => showPause('help'));
    on('mz-pm-help-back', () => showPause('menu'));
    on('mz-pm-confirm-no', () => showPause('menu'));
    on('mz-pm-confirm-yes', () => {
      const box = hud.screen.querySelector('.mz-pause-confirm');
      const act = box && box.getAttribute('data-confirm');
      if (act === 'title') toTitle(); else beginRun();
    });
    // 滑鼠移到／鍵盤移到哪一項，說明列就跟著換
    const desc = $('mz-pause-desc');
    hud.screen.querySelectorAll('.mz-pm-item[data-desc]').forEach(el => {
      const set = () => { if (desc) desc.textContent = el.getAttribute('data-desc'); };
      el.addEventListener('mouseenter', set);
      el.addEventListener('focus', set);
    });
    focusPauseDefault();
  }

  function showScreen(kind, data) {
    if (!kind) { hud.screen.classList.remove('on'); hud.screen.innerHTML = ''; if (L3) L3.setActive(false); return; }
    let d = data || {};
    if (kind === 'paused') d = Object.assign(pauseData(), d);
    hud.screen.innerHTML = SCREENS[kind](d);
    hud.screen.classList.add('on');
    if (L3) L3.setActive(kind === 'title');
    const s = $('mz-start'), a = $('mz-again'), r = $('mz-resume'), o = $('mz-set-open'), t = $('mz-to-title');
    if (s) s.onclick = () => beginRun();
    if (a) a.onclick = () => beginRun();
    if (r) r.onclick = () => resumeRun();
    if (o && SET) o.onclick = () => SET.show();
    if (t) t.onclick = () => toTitle();
    if (kind === 'paused') bindPause();
    // 標題面板：學生角色選擇（存 localStorage，與聯機版共用；3D 教室裡即時換人）
    if (kind === 'title' && window.MZAvatars) {
      window.MZAvatars.picker($('mz-avatars'), function (id) { if (L3) L3.setAvatar(id); });
    }
  }

  function fmtTime(t) {
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ':' + String(s).padStart(2, '0');
  }

  /* ==========================================================
     8 · 佈局：磁帶 / 電池位置
     ========================================================== */
  // 固定關卡（1F 循環殘留層）的語意座標 → 格座標
  //   教室A=起點  教室C=高污染核心  樓梯間=出口
  const LOOP = {
    start: [3, 14],                 // 教室A（西南）
    exit: [11, 22],                 // 樓梯間（最南，出口門貼 S 外牆）
    // 5 支磁帶：動線上的關鍵點——教室C(重要線索)/教室B/儲藏室/轉角/主走廊東
    tapes: [[11, 3], [18, 14], [11, 14], [6, 18], [16, 10]],
    batteries: [[4, 8], [18, 8]],   // 兩側走廊各一顆
    fake: [13, 10]                  // 主走廊中段
  };

  function layoutWorld() {
    // 固定循環關卡：只拆牆、不築牆，連通性與環路由 genLoopMaze 保證
    mazeGrid = genLoopMaze(N);
    startCell = [LOOP.start[0], LOOP.start[1]];
    exitCell = [LOOP.exit[0], LOOP.exit[1]];
    tapeCells = LOOP.tapes.map(t => [t[0], t[1]]);
    batteryCells = LOOP.batteries.map(b => [b[0], b[1]]);
    fakeTapeCell = [LOOP.fake[0], LOOP.fake[1]];
  }

  let tapeCells = [], batteryCells = [], fakeTapeCell = null, fakeTape = null;

  function populate() {
    tapeObjs = tapeCells.map(([x, y], i) => {
      const m = makeTapeMesh();
      m.position.set(wx(x), 1.05, wz(y));
      m.userData.kind = 'tape';
      m.userData.index = i;
      scene.add(m);
      return m;
    });
    if (fakeTapeCell) {
      fakeTape = makeTapeMesh();
      fakeTape.scale.setScalar(0.94);
      fakeTape.position.set(wx(fakeTapeCell[0]), 1.05, wz(fakeTapeCell[1]));
      fakeTape.userData.kind = 'tape';
      fakeTape.userData.fake = true;
      scene.add(fakeTape);
    }
    batteryObjs = batteryCells.map(([x, y]) => {
      const m = makeBatteryMesh();
      m.position.set(wx(x), 0.16, wz(y));
      m.userData.kind = 'batt';
      scene.add(m);
      return m;
    });
  }

  /* ==========================================================
     9 · 追擊實體 —— Backrooms × 中式千禧年夢核
     ----------------------------------------------------------
     設計意圖：不是「一團黑的怪物」，而是「一張被印壞的學生證
     長出了手腳」。它必須高到不正常（2.56m）、瘦到不像人、
     穿著褪色的 2005 校服，臉永遠是同一張證件照：
       · 兩個空洞的黑眼窩（沒有眼白，手電照進去也沒有反射）
       · 一條固定過寬的笑，牙齒多到數不清
       · CRT 掃描線、靜電噪點、逐行相位錯位
     它會「相位跳動」：偶爾橫向拉寬一幀、笑臉左右滑一格，
     在霧裡看起來像訊號壞掉，而不是生物在走路。
     ========================================================== */
  const CHASE = {
    faceTex: null, skinTex: null, phase: 0, glitches: 0, built: false,
    height: 2.56, huntSpeed: 3.05
  };

  /** 學生證證件照：128×160，裡面的臉是被印壞的「李秀蘭 / 38」 */
  function chaseIdTex(variant) {
    const W = 128, H = 160;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;

    // 病態黃綠的證件底 + 過曝，像被日光燈曬了十年的塑膠卡
    g.fillStyle = '#b9b67f'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c9c693'; g.fillRect(6, 16, W - 12, 96);
    g.strokeStyle = '#34361f'; g.lineWidth = 2;
    g.strokeRect(3, 3, W - 6, H - 6);
    g.fillStyle = '#292b1c'; g.fillRect(3, 3, W - 6, 13);
    g.fillStyle = '#dcd9a6'; g.font = '9px monospace';
    g.fillText('學生證 STUDENT ID 2005', 7, 11);

    // 證件照：橢圓臉 + 空洞眼 + 過寬笑臉
    const fx = 64, fy = 64 + (variant ? 2 : 0);
    g.fillStyle = variant ? '#8e8a70' : '#a09c80';
    g.beginPath(); g.ellipse(fx, fy, 33, 42, 0, 0, 7); g.fill();
    // 額頭反光：保留了「幾乎是真人證件照」的最小線索
    g.fillStyle = 'rgba(232,226,190,.18)';
    g.beginPath(); g.ellipse(fx, fy - 24, 17, 8, 0, 0, 7); g.fill();
    // 眼：純黑，沒有眼白、沒有瞳孔 —— 洞
    g.fillStyle = '#050506';
    g.beginPath(); g.ellipse(fx - 14, fy - 7, 9.5, 7.5, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(fx + 14, fy + (variant ? -3 : -7), 9.5, 7.5, 0, 0, 7); g.fill();
    // 固定過寬的笑：嘴角超出臉緣，牙齒數不清
    g.fillStyle = '#070506';
    g.beginPath();
    g.moveTo(fx - 34, fy + 13);
    g.quadraticCurveTo(fx, fy + 52, fx + 34, fy + 11);
    g.quadraticCurveTo(fx, fy + 29, fx - 34, fy + 13);
    g.fill();
    g.fillStyle = '#e8e3ca';
    for (let i = 0; i < 15; i++) {
      g.fillRect(fx - 31 + i * 4.2, fy + 19 + Math.abs(Math.sin(i * 1.7)) * 3, 3, 5 + (i % 3));
    }

    // 資料欄：重複的名字與不及格的分數 —— 和考場層同一個夢
    g.fillStyle = '#2b2d1e'; g.font = 'bold 14px monospace';
    g.fillText('李秀蘭', 10, 127);
    g.fillText('38', 105, 127);
    g.font = '8px monospace';
    g.fillText('機械工程系 2005 秋', 10, 145);
    g.fillText('NOT VALID', 82, 145);

    // CRT 掃描線（每 2px 一條暗線）
    for (let y = 0; y < H; y += 2) {
      g.fillStyle = 'rgba(0,0,0,.24)'; g.fillRect(0, y, W, 1);
    }

    // 靜電噪點 + 逐行相位錯位
    const im = g.getImageData(0, 0, W, H), d = im.data;
    for (let y = 0; y < H; y++) {
      if (Math.random() < .07) {
        const sh = (Math.random() * 11 - 5) | 0;
        for (let x = 0; x < W; x++) {
          const sx = ((x - sh) % W + W) % W;
          for (let k = 0; k < 3; k++) d[(y * W + x) * 4 + k] = d[(y * W + sx) * 4 + k];
        }
      }
    }
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - .5) * 28;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    g.putImageData(im, 0, 0);

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    return t;
  }

  /** 校服布料：褪色黃綠底 + 掃描線，被手電照到也不會變白紙板 */
  function chaseUniformTex() {
    const W = 64, H = 64;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#8c8f68'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 2) {
      g.fillStyle = 'rgba(0,0,0,.20)'; g.fillRect(0, y, W, 1);
    }
    for (let i = 0; i < 320; i++) {
      const v = 110 + ((Math.random() * 70) | 0);
      g.fillStyle = 'rgba(' + v + ',' + (v + 4) + ',' + (v - 28) + ',.35)';
      g.fillRect((Math.random() * W) | 0, (Math.random() * H) | 0, 1, 1 + ((Math.random() * 3) | 0));
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    return t;
  }

  function buildMonster() {
    const g = new THREE.Group();
    if (!CHASE.faceTex) CHASE.faceTex = chaseIdTex(0);
    if (!CHASE.skinTex) CHASE.skinTex = chaseUniformTex();

    // 校服：上衣褪色黃綠，褲子深灰綠。MeshBasic 不被光烘白，維持夢核的平。
    const shirt = new THREE.MeshBasicMaterial({ map: CHASE.skinTex, color: 0xa8aa84, fog: true });
    const pants = new THREE.MeshBasicMaterial({ map: CHASE.skinTex, color: 0x4a4d43, fog: true });
    const skin = new THREE.MeshBasicMaterial({ map: CHASE.skinTex, color: 0x8c8f72, fog: true });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.30, 1.05, 0.17), shirt);
    torso.position.y = 1.66; g.add(torso);
    const hip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.17), pants);
    hip.position.y = 1.06; g.add(hip);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.09), skin);
    neck.position.y = 2.25; g.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.28, 0.19), skin);
    head.position.y = 2.42; g.add(head);

    // 證件照貼在臉前：玩家看到的就是那張不會變的笑臉
    const faceMat = new THREE.MeshBasicMaterial({ map: CHASE.faceTex, fog: true });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.205, 0.255), faceMat);
    face.position.set(0, 2.42, 0.098); g.add(face);

    // 眼窩：黑洞。手電照上去沒有反光，比紅眼更像「裡沒有人」。
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x050606 });
    const eyeGeo = new THREE.SphereGeometry(0.028, 8, 6);
    const e1 = new THREE.Mesh(eyeGeo, eyeMat); e1.position.set(-0.048, 2.47, 0.106); g.add(e1);
    const e2 = new THREE.Mesh(eyeGeo, eyeMat); e2.position.set(0.048, 2.47, 0.106); g.add(e2);

    // 四肢過長：手臂垂到膝蓋以下，走路時幾乎不甩，像被拉長的紙人
    const limb = (w, h, x, y, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
      m.position.set(x, y, 0); m.geometry.translate(0, -h / 2, 0);
      g.add(m); return m;
    };
    const armL = limb(0.075, 1.52, -0.21, 2.10, shirt);
    const armR = limb(0.075, 1.52, 0.21, 2.10, shirt);
    const legL = limb(0.095, 1.05, -0.075, 1.05, pants);
    const legR = limb(0.095, 1.05, 0.075, 1.05, pants);

    g.traverse(o => { if (o.isMesh) { o.castShadow = !SAFE; o.receiveShadow = false; } });
    g.userData.parts = { torso, head, armL, armR, legL, legR, e1, e2, face, neck, hip };
    g.userData.eyes = [e1, e2];
    g.userData.chase = { faceMat, shirt, pants, skin, phase: 0, glitches: 0 };
    g.userData.height = CHASE.height;
    CHASE.built = true;
    return g;
  }

  function monsterReset() {
    // 起點：離玩家最遠的格（出口附近）
    mon.cx = exitCell[0]; mon.cy = exitCell[1];
    mon.x = wx(mon.cx); mon.z = wz(mon.cy);
    mon.state = 'wander'; mon.alert = 0; mon.path = null; mon.lostT = 0;
    if (!mon.mesh) { mon.mesh = buildMonster(); scene.add(mon.mesh); }
    mon.mesh.position.set(mon.x, 0, mon.z);
    mon.mesh.visible = true;
  }

  let monFrozen = false;

  function monsterThink(dt) {
    if (monFrozen) { mon.mesh.position.set(mon.x, 0, mon.z); return; }
    const dx = player.x - mon.x, dz = player.z - mon.z;
    const dist = Math.hypot(dx, dz);
    const see = losClear(mon.x, mon.z, player.x, player.z);

    // 感知：手電筒關著時只能看到很近
    const sightRange = state.flashOn ? 17 : 7.5;
    const sees = see && dist < sightRange;

    if (sees || (dist < 6 && player.speed > 4.2)) {
      mon.alert = Math.min(1, mon.alert + dt * 1.6 * setAggro);
    } else {
      mon.alert = Math.max(0, mon.alert - dt * 0.32);
    }
    if (mon.alert > 0.55 && mon.state !== 'hunt') {
      mon.state = 'hunt'; mon.repath = 0;
      if (dist < 15) AU.growl();
    }
    if (mon.state === 'hunt' && mon.alert <= 0.02) {
      mon.lostT += dt;
      if (mon.lostT > 5) { mon.state = 'wander'; mon.path = null; mon.lostT = 0; }
    } else mon.lostT = 0;

    // 尋路
    mon.repath -= dt;
    const [px, py] = cellOf(player.x, player.z);
    const [mcx, mcy] = cellOf(mon.x, mon.z);
    if (mon.repath <= 0 || !mon.path) {
      mon.repath = mon.state === 'hunt' ? 0.42 : 1.6;
      let target;
      if (mon.state === 'hunt') target = [px, py];
      else {
        // 遊蕩：偏向玩家所在方位，讓它「總在附近」
        for (let k = 0; k < 12; k++) {
          const nx = clamp(px + ((Math.random() * 9) | 0) - 4, 0, N - 1);
          const ny = clamp(py + ((Math.random() * 9) | 0) - 4, 0, N - 1);
          if (nx !== px || ny !== py) { target = [nx, ny]; break; }
        }
        if (!target) target = [px, py];
      }
      const p = bfsPath(mcx, mcy, target[0], target[1]);
      if (p && p.length > 1) { mon.path = p; mon.pi = 1; }
    }

    // 沿路徑移動：追擊時明顯快於玩家慢走，貼近時再加速撲上來
    let speed = (mon.state === 'hunt' ? CHASE.huntSpeed : 1.15) * setDifficulty * setAggro;
    if (mon.state === 'hunt' && dist < 6) speed *= 1.18;
    if (mon.path && mon.pi < mon.path.length) {
      const [tx, ty] = mon.path[mon.pi];
      const gx = wx(tx), gz = wz(ty);
      const vx = gx - mon.x, vz = gz - mon.z;
      const d = Math.hypot(vx, vz) || 1;
      if (d < 0.10) { mon.pi++; }
      else {
        mon.x += vx / d * speed * dt;
        mon.z += vz / d * speed * dt;
        // 平滑轉向
        const want = Math.atan2(vx, vz);
        let diff = ((want - mon.mesh.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI;
        mon.mesh.rotation.y += diff * Math.min(1, dt * 7);
      }
    } else {
      mon.path = null;
    }

    // 追上了
    if (dist < 0.95) killPlayer();
    state.closest = Math.min(state.closest, dist);

    // 擺肢：長手臂甩得很大，但小腿幾乎不彎 —— 像被拖著走的紙人
    const t = performance.now() / 1000;
    const sw = mon.state === 'hunt' ? 11.5 : 4.2;
    const amp = mon.state === 'hunt' ? 1.05 : 0.30;
    const p = mon.mesh.userData.parts;
    p.armL.rotation.x = Math.sin(t * sw) * amp;
    p.armR.rotation.x = -Math.sin(t * sw) * amp;
    p.legL.rotation.x = -Math.sin(t * sw) * amp * 0.45;
    p.legR.rotation.x = Math.sin(t * sw) * amp * 0.45;
    p.torso.position.y = 1.66 + Math.abs(Math.sin(t * sw)) * 0.035;
    p.head.rotation.z = Math.sin(t * sw * 0.5) * 0.05;

    /* ---- 相位故障：它不是生物，是一段壞掉的訊號 ----
       偶爾橫向拉寬一幀、證件笑臉左右滑一格、整隻不見一幀。
       在濃霧與閃爍日光燈下，玩家會以為是自己的眼睛壞了。 */
    const U = mon.mesh.userData, ch = U.chase;
    ch.phase += dt;
    const glitch = Math.sin(t * 21) > 0.94 || Math.sin(t * 37) > 0.975;
    if (glitch) { ch.glitches++; CHASE.glitches++; }
    mon.mesh.scale.x = glitch ? 1.07 : 1 + Math.sin(t * 14) * 0.018;
    mon.mesh.scale.z = 1 + Math.sin(t * 19) * 0.02;
    p.face.position.x = glitch ? (Math.random() * 0.05 - 0.025) : Math.sin(t * 26) * 0.005;
    ch.faceMat.color.setRGB(glitch ? 1.5 : 1, glitch ? 0.82 : 1, glitch ? 0.45 : 1);
    // 黑洞眼：被注視時根本不發光；故障那一幀才泛起病態的黃綠
    const eyeV = glitch ? 0.32 : 0.02;
    U.eyes.forEach(e => e.material.color.setRGB(eyeV * 0.4, eyeV, eyeV * 0.2));
    // 追擊中偶爾「相位消失」一幀：走廊忽然空了，下一幀它更近
    const phaseBlink = mon.state === 'hunt' && Math.sin(ch.phase * 2.7) > 0.994;
    mon.mesh.visible = !phaseBlink;

    if (mon.state === 'hunt' && dist < 11) {
      mon.growlT -= dt;
      if (mon.growlT <= 0) { mon.growlT = rnd(2.2, 4.5); if (setProximity) AU.growl(); }
    }

    /* ---- 它在黑暗裡換位置 ----
       只在「你看不到它」時發生：你轉身，走廊是空的；
       再轉回來，它近了四格。比一直看它走過來有效得多。 */
    if (!sees && dist > 8 && mon.state === 'wander') {
      mon.blinkT = (mon.blinkT == null ? rnd(10, 18) : mon.blinkT) - dt;
      if (mon.blinkT <= 0) {
        mon.blinkT = rnd(20, 38);
        const [bpx, bpy] = cellOf(player.x, player.z);
        for (let k = 0; k < 44; k++) {
          const nx = clamp(bpx + ((Math.random() * 13) | 0) - 6, 0, N - 1);
          const ny = clamp(bpy + ((Math.random() * 13) | 0) - 6, 0, N - 1);
          if (nx === bpx && ny === bpy) continue;
          const nxp = wx(nx), nyp = wz(ny);
          const nd = Math.hypot(nxp - player.x, nyp - player.z);
          if (nd < 5.5 || nd > 13) continue;
          if (losClear(player.x, player.z, nxp, nyp)) continue;   // 一定要在你的視野外
          mon.x = nxp; mon.z = nyp; mon.cx = nx; mon.cy = ny;
          mon.path = null; mon.pi = 1;
          AU.drag();
          shake(0.32, 0.5);
          break;
        }
      }
    } else {
      mon.blinkT = rnd(13, 24);
    }

    /* ---- 貼臉：證件笑臉直接懟到鏡頭前 ----
       2.7m 內必觸發；1.7m 內用「大突臉」——整張笑臉填滿畫面。 */
    if (mon.state === 'hunt' && sees && dist < 2.7 && dist > 1.05) {
      mon.faceCD = (mon.faceCD || 0) - dt;
      if (mon.faceCD <= 0) {
        mon.faceCD = dist < 1.7 ? 7 : 9;
        SCARE.slam(1, { big: dist < 1.7, shake: 1.7, cooldown: 5 });
      }
    } else {
      mon.faceCD = 0;
    }

    mon.mesh.position.set(mon.x, 0, mon.z);
  }

  /* ==========================================================
     10 · 玩家
     ========================================================== */
  const keys = Object.create(null);
  let pointerLocked = false;
  let dragLook = false;          // 保留舊狀態（左鍵按住）；轉視角已不依賴此旗標
  let wasPointerLocked = false;  // 只有「鎖定成功後再釋放」才暫停；從未鎖定成功不誤暫停
  let lastCX = 0, lastCY = 0;
  let lookX = 0, lookY = 0, hasLookPos = false; // 未鎖定時的免按鍵視角基準

  // 滑鼠靈敏度：5 檔可調，預設第 3 檔（0.0030，比舊版 0.0022 更跟手）
  const SENS_STEPS = [0.0018, 0.0024, 0.0030, 0.0038, 0.0048];
  let sensIdx = 2;
  // 套用視角增量（pointer lock 與未鎖定直接移動共用同一檔位）
  function applyLook(dx, dy) {
    const s = SENS_STEPS[sensIdx];
    player.yaw -= dx * s;
    player.pitch = clamp(player.pitch - (setInvertY ? -dy : dy) * s, -1.15, 1.15);
  }
  function setSens(idx) {
    const next = clamp(idx, 0, SENS_STEPS.length - 1);
    if (next === sensIdx) return;
    sensIdx = next;
    say('轉視角靈敏度　<b>' + (sensIdx + 1) + '/' + SENS_STEPS.length + '</b>　' + SENS_STEPS[sensIdx].toFixed(4), 1.6);
    if (hud.sens) hud.sens.textContent = (sensIdx + 1) + '/' + SENS_STEPS.length;
  }

  // 暫停選單的鍵盤操作：↑ ↓ 選擇、Enter / Space 確認、Esc（或自訂的暫停鍵）繼續遊戲 / 退回上一層
  function pauseMenuKey(e) {
    const items = Array.from(hud.screen.querySelectorAll('.mz-pm-item'));
    if (!items.length) return;
    const cur = items.indexOf(document.activeElement);
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      e.preventDefault();
      const step = e.code === 'ArrowDown' ? 1 : -1;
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
      // 主選單：再按一次 Esc = 繼續遊戲；子頁（說明 / 確認）：Esc = 退回主選單
      if ($('mz-resume')) resumeRun(); else showPause('menu');
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'Tab') e.preventDefault();
  }

  function bindInput() {
    addEventListener('keydown', e => {
      if (SET && SET.isOpen()) { keys[e.code] = false; return; }
      if (e.defaultPrevented) return;                       // 已被設定面板攔下的按鍵，不再進暫停選單
      keys[e.code] = true;
      if (state.mode === 'paused') { keys[e.code] = false; pauseMenuKey(e); return; }
      if (e.code === bound('flashlight') && state.mode === 'playing') toggleFlash();
      if (e.code === bound('pause') && state.mode === 'playing') pauseRun();
      // 轉視角靈敏度：[ ] 或 - = 增減檔位（同步回設定面板）
      if (e.code === 'BracketLeft' || e.code === 'Minus') {
        setSens(sensIdx - 1);
        if (SET) SET.set('controls.mouse_sensitivity', (sensIdx + 1) / 5);
      }
      if (e.code === 'BracketRight' || e.code === 'Equal') {
        setSens(sensIdx + 1);
        if (SET) SET.set('controls.mouse_sensitivity', (sensIdx + 1) / 5);
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', e => { keys[e.code] = false; });
    addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

    // 視角：① Pointer Lock（移動即轉，無邊界）② 未鎖定時也直接用滑鼠位移轉視角（免按鍵）
    addEventListener('mousemove', e => {
      if (state.mode !== 'playing') return;
      if (pointerLocked) {
        hasLookPos = false;
        applyLook(e.movementX || 0, e.movementY || 0);
        return;
      }
      // movementX/Y 是相對於上一個滑鼠事件的位移；部分環境為 0，退回 client 座標差。
      // 兩個來源只取其一，避免重複累加。
      let dx = 0, dy = 0;
      if ((e.movementX || 0) !== 0 || (e.movementY || 0) !== 0) {
        dx = e.movementX || 0; dy = e.movementY || 0;
      } else if (hasLookPos) {
        dx = e.clientX - lookX; dy = e.clientY - lookY;
      }
      lookX = e.clientX; lookY = e.clientY; hasLookPos = true;
      if (dx || dy) applyLook(dx, dy);
    });
    document.addEventListener('pointerlockchange', () => {
      pointerLocked = document.pointerLockElement === canvas;
      if (pointerLocked) wasPointerLocked = true;
      // 只有曾成功鎖定後再被釋放才暫停；從未鎖定成功（file://、無頭、被拒）不誤暫停
      if (!pointerLocked && wasPointerLocked && state.mode === 'playing') {
        wasPointerLocked = false;
        pauseRun();
      }
    });
    // 保留舊的按住拖曳狀態（免按鍵已可轉視角；此路徑仍相容既有操作習慣）
    canvas.addEventListener('mousedown', e => {
      if (e.button !== 0 || state.mode !== 'playing') return;
      if (pointerLocked) return;
      dragLook = true; lastCX = e.clientX; lastCY = e.clientY;
    });
    document.addEventListener('mouseup', () => { dragLook = false; });
    canvas.addEventListener('click', () => {
      if (state.mode === 'playing' && !pointerLocked) lockPointer();
    });
    if (hud.sens) hud.sens.textContent = (sensIdx + 1) + '/' + SENS_STEPS.length;
    addEventListener('resize', () => {
      if (!renderer) return;
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight, false);
    });
  }

  // 指针锁定在无头/被拒绝时会回传被 reject 的 Promise，必须吃掉
  function lockPointer() {
    try {
      const p = canvas.requestPointerLock && canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  }

  function toggleFlash() {
    state.flashOn = !state.flashOn;
    if (state.batt <= 0) state.flashOn = false;
    AU.burst({ freq: 1400, gain: 0.05, dur: 0.05 });
    say(state.flashOn ? '手電筒　開' : '手電筒　關', 1.3);
  }

  function resolveCollision(px, pz) {
    for (let i = 0; i < wallBoxes.length; i++) {
      const b = wallBoxes[i];
      if (px < b.x0 - BODY_R || px > b.x1 + BODY_R) continue;
      if (pz < b.z0 - BODY_R || pz > b.z1 + BODY_R) continue;
      const nx = clamp(px, b.x0, b.x1);
      const nz = clamp(pz, b.z0, b.z1);
      let dx = px - nx, dz = pz - nz;
      let d2 = dx * dx + dz * dz;
      if (d2 > BODY_R * BODY_R) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2), push = (BODY_R - d) / d;
        px += dx * push; pz += dz * push;
      } else {
        // 罕見：卡進牆內 → 往最近的一邊推出去
        const l = px - b.x0, r = b.x1 - px, t = pz - b.z0, bo = b.z1 - pz;
        const m = Math.min(l, r, t, bo);
        if (m === l) px = b.x0 - BODY_R;
        else if (m === r) px = b.x1 + BODY_R;
        else if (m === t) pz = b.z0 - BODY_R;
        else pz = b.z1 + BODY_R;
      }
    }
    return [px, pz];
  }

  function updatePlayer(dt) {
    let ix = 0, iz = 0;
    if (keys[bound('forward')] || keys.ArrowUp) iz -= 1;
    if (keys[bound('backward')] || keys.ArrowDown) iz += 1;
    if (keys[bound('left')] || keys.ArrowLeft) ix -= 1;
    if (keys[bound('right')] || keys.ArrowRight) ix += 1;

    const len = Math.hypot(ix, iz);
    if (len > 0) { ix /= len; iz /= len; }

    const sprintKey = (keys[bound('run')] || keys.ShiftRight);
    const wantRun = sprintKey && len > 0 && state.sanity > 8;
    const speed = wantRun ? 5.15 : 3.05;
    player.speed = len > 0 ? speed : 0;

    // 世界方向（yaw 繞 Y）
    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    const dx = (ix * cos + iz * sin) * speed * dt;
    const dz = (-ix * sin + iz * cos) * speed * dt;

    const acc = Math.min(1, dt * 12);
    player.vx = lerp(player.vx, dx, acc);
    player.vz = lerp(player.vz, dz, acc);

    let nx = player.x + player.vx;
    let nz = player.z + player.vz;
    [nx, nz] = resolveCollision(nx, nz);
    player.x = nx; player.z = nz;

    // 步伐 / 音效
    const moving = len > 0;
    player.stepPhase += dt * (wantRun ? 11.5 : 7.4) * (moving ? 1 : 0);
    if (moving && player.stepPhase > Math.PI) {
      player.stepPhase -= Math.PI;
      AU.step(wantRun);
    }

    const bobAmt = moving ? (wantRun ? 0.055 : 0.032) : 0;
    player.bob = lerp(player.bob, moving ? Math.sin(performance.now() / 1000 * (wantRun ? 11 : 7.4)) * bobAmt : 0, 0.3);

    // 低理智：鏡頭眩暈
    const insane = clamp((55 - state.sanity) / 55, 0, 1);
    const sway = insane * 0.012;
    const t = performance.now() / 1000;

    // 相機震動：突臉 / 它貼上來 / 白影閃現共用同一組偏移
    let sh = 0;
    if (shakeT > 0) {
      shakeT = Math.max(0, shakeT - dt);
      sh = shakeAmt * clamp(shakeT / 0.28, 0, 1);
      if (shakeT <= 0) shakeAmt = 0;
    }

    camera.position.set(
      player.x + Math.sin(t * 0.7) * sway + Math.sin(t * 61) * sh * 0.055,
      EYE_H + player.bob + Math.sin(t * 1.1) * sway * 0.6 + Math.sin(t * 47) * sh * 0.065,
      player.z + Math.cos(t * 0.9) * sway + Math.cos(t * 53) * sh * 0.055
    );
    camera.rotation.set(
      player.pitch + Math.sin(t * 1.3) * insane * 0.008 + Math.sin(t * 71) * sh * 0.045,
      player.yaw + Math.sin(t * 0.6) * insane * 0.006 + Math.cos(t * 67) * sh * 0.045,
      Math.sin(t * 0.8) * insane * 0.020 + Math.sin(t * 59) * sh * 0.075
    );

    // 走過幾次 → 提示「重複」
    const [cx, cy] = cellOf(player.x, player.z);
    const cell = mazeGrid[cy][cx];
    if (moving) {
      state.walkTimer = (state.walkTimer || 0) + dt;
      if (state.walkTimer > 0.6) {
        state.walkTimer = 0;
        cell.visits++;
        if (cell.visits === 3 && state.hintCooldown <= 0) {
          state.hintCooldown = 22 * setHintMul;
          say('<span class="q">這裡</span>你確定剛剛走過這個轉角。', 3.2);
          AU.distThud();
        }
      }
    }
    state.hintCooldown -= dt;
  }

  /* ==========================================================
     11 · 拾取 / 勝負
     ========================================================== */
  function updatePickups(dt) {
    const t = performance.now() / 1000;

    for (let i = tapeObjs.length - 1; i >= 0; i--) {
      const m = tapeObjs[i];
      if (!m.userData.taken) {
        m.position.y = 1.05 + Math.sin(t * 1.6 + i) * 0.06;
        m.rotation.y += dt * 1.1;
        const s = 1 + Math.sin(t * 2.2 + i) * 0.06;
        m.userData.halo.scale.setScalar(s);
        m.userData.light.intensity = 2.4 + Math.sin(t * 3.1 + i) * 0.7;
        if (Math.hypot(player.x - m.position.x, player.z - m.position.z) < 1.15) {
          m.userData.taken = true;
          scene.remove(m);
          state.tapes++;
          AU.pickup();
          hud.tapeN.textContent = state.tapes;
          say(state.tapes >= TAPE_TOTAL
            ? '<span class="q">最後一支</span>全部找到了。回那扇紅色的門。'
            : `磁帶 ${state.tapes} / ${TAPE_TOTAL}　<span style="opacity:.5">還差 ${TAPE_TOTAL - state.tapes} 支</span>`, 3.4);
          if (state.tapes === 1) setTimeout(() => AU.distThud(), 500);
          // 偶爾：拿起磁帶的瞬間，它就在你臉前
          const p2 = 0.10 + clamp((70 - state.sanity) / 70, 0, 1) * 0.34;
          if (state.tapes < TAPE_TOTAL && Math.random() < p2) {
            setTimeout(() => SCARE.slam(Math.random() < 0.5 ? 1 : 2, { shake: 1.3, cooldown: 4 }), 260);
          }
        }
      }
    }

    for (let i = batteryObjs.length - 1; i >= 0; i--) {
      const m = batteryObjs[i];
      if (!m.userData.taken) {
        m.rotation.y += dt * 1.6;
        if (Math.hypot(player.x - m.position.x, player.z - m.position.z) < 1.2) {
          m.userData.taken = true;
          scene.remove(m);
          state.batt = clamp(state.batt + 0.38, 0, 1);
          AU.tone({ type: 'square', f0: 320, f1: 620, dur: 0.16, gain: 0.07 });
          say('電池　+38%', 1.8);
        }
      }
    }

    // 假磁帶：拿到的是「一盤空的」
    if (fakeTape && !fakeTape.userData.taken) {
      const m = fakeTape;
      m.position.y = 1.05 + Math.sin(t * 1.6) * 0.06;
      m.rotation.y += dt * 1.1;
      if (Math.hypot(player.x - m.position.x, player.z - m.position.z) < 1.15) {
        m.userData.taken = true;
        scene.remove(m);
        state.sanity = clamp(state.sanity - 26, 0, 100);
        SCARE.slam(2, { shake: 1.7, cooldown: 3 });
        SCARE.glitch();
        AU.tapeStop();
        say('<span class="q">空的</span>這盤磁帶裡沒有聲音。只有你剛才的呼吸。', 4.4);
      }
    }

    // 假出口：門後面是磚
    const fe = Y2K.fakeExit;
    if (fe && !fe.tripped &&
        Math.hypot(player.x - fe.g.position.x, player.z - fe.g.position.z) < 1.75) {
      fe.tripped = true;
      SCARE.slam(2, { big: true, force: true, cooldown: 0, shake: 2.0 });
      SCARE.glitch();
      SCARE.popup('長廊.exe 執行了一個非法操作，即將關閉。', 2400);
      AU.slam();
      state.sanity = clamp(state.sanity - 20, 0, 100);
      say('<span class="q">門後面</span>是磚。砌得很新，水泥還沒乾。', 4.8);
    }

    // 出口
    const ex = wx(exitCell[0]), ez = wz(exitCell[1]);
    const dEx = Math.hypot(player.x - ex, player.z - ez);
    if (dEx < 1.6) {
      if (state.tapes >= TAPE_TOTAL && !exitDoor.open) {
        exitDoor.open = true;
        AU.slam();
        setTimeout(() => winGame(), 700);
      } else if (!exitDoor.open) {
        if (state.hintCooldown <= 1) {
          state.hintCooldown = 7 * setHintMul;
          say(`<span class="q">門鎖著</span>還差 ${TAPE_TOTAL - state.tapes} 支磁帶。`, 2.8);
          AU.burst({ type: 'lowpass', freq: 300, gain: 0.14, dur: 0.2 });
        }
      }
    }
  }

  function killPlayer() {
    if (state.mode !== 'playing') return;
    state.mode = 'dead';
    // 死亡的突臉必須是滿屏、且蓋掉整個畫面：
    // 這是整局唯一一次「它真的到了你面前」。
    SCARE.slam(Math.random() < 0.55 ? 2 : 0, { big: true, force: true, cooldown: 0, shake: 2.8 });
    SCARE.glitch();
    AU.sting();
    AU.slam();
    hud.flash.classList.remove('on');
    void hud.flash.offsetWidth;
    hud.flash.classList.add('on');
    document.exitPointerLock && document.exitPointerLock();
    setTimeout(() => {
      hud.root.classList.remove('on');
      hud.osd.classList.remove('on');
      showScreen('dead', { time: fmtTime(state.time), tapes: state.tapes });
    }, 980);
  }

  function winGame() {
    if (state.mode !== 'playing') return;
    state.mode = 'won';
    AU.tone({ type: 'sine', f0: 220, f1: 440, dur: 1.4, gain: 0.09 });
    document.exitPointerLock && document.exitPointerLock();
    hud.root.classList.remove('on');
    hud.osd.classList.remove('on');
    showScreen('won', { time: fmtTime(state.time), sanity: state.sanity });
  }

  /* ==========================================================
     12 · 燈光 / 氣氛更新
     ========================================================== */
  let flickerT = 0, flickerOn = true;

  function updateLights(dt) {
    // 手電筒
    const battOk = state.batt > 0;
    const target = (state.flashOn && battOk) ? 40 : 0;
    // 低電量閃爍
    let fl = 1;
    if (state.batt < 0.16 && state.flashOn) {
      flickerT -= dt;
      if (flickerT <= 0) { flickerT = rnd(0.05, 0.5); flickerOn = Math.random() > 0.35; }
      fl = flickerOn ? 1 : 0.18;
    }
    flash.intensity = lerp(flash.intensity, target * fl, Math.min(1, dt * 18));
    flashSpill.intensity = lerp(flashSpill.intensity, (state.flashOn && battOk ? 1.5 : 0) * fl, Math.min(1, dt * 18));
    flashWide.intensity = lerp(flashWide.intensity, (state.flashOn && battOk ? 11 : 0) * fl, Math.min(1, dt * 18));
    if (state.flashOn && battOk) state.batt = clamp(state.batt - dt * 0.0042, 0, 1);
    if (state.batt <= 0 && state.flashOn) {
      state.flashOn = false;
      say('<span class="q">啪</span>手電筒沒電了。', 3.2);
      AU.burst({ freq: 900, gain: 0.06, dur: 0.06 });
    }

    // 最近的三盞緊急燈（移動既有燈，避免重編譯）
    const sorted = LAMP_SPOTS
      .map(l => ({ l, d: Math.hypot(l.x - player.x, l.z - player.z) }))
      .filter(o => o.l.alive && o.d < 15)
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);

    for (let i = 0; i < aoLampLights.length; i++) {
      const pl = aoLampLights[i], o = sorted[i];
      if (!o) { pl.intensity = 0; continue; }
      pl.position.set(o.l.x, WALL_H - 0.3, o.l.z);
      // 日光燈的抖動
      const t = performance.now() / 1000;
      const flutter = 0.72 + (setPaperFlutter ? Math.sin(t * 37 + i * 2.1) * 0.06 + Math.sin(t * 11.3 + i) * 0.10 : 0);
      const rarity = (Math.random() < 0.0016) ? 0.15 : 1;   // 偶發的熄滅
      pl.intensity = o.l.base * 9.0 * flutter * rarity * clamp(1 - o.d / 16, 0, 1);
      o.l.mesh.material.emissiveIntensity = 1.1 * flutter * rarity;
    }

    // 起點那道門：3.5 秒後自動關上
    if (doorSlam && !doorSlam.done) {
      doorSlam.t += dt;
      const k = clamp((doorSlam.t - 3.2) / 0.55, 0, 1);
      const e = k * k * (3 - 2 * k);
      doorSlam.leaf.rotation.y = -e * 1.35;
      doorSlam.leaf.position.x = lerp(-0.60, 0.02, e);
      doorSlam.glow.material.opacity = 0.95 * (1 - e);
      doorLight.intensity = 8 * (1 - e);
      if (k >= 1) {
        doorSlam.done = true;
        AU.slam();
        say('<span class="q">身後</span>門關上了。你沒有聽見上鎖的聲音。', 4.6);
      }
    }

    // 出口紅燈呼吸
    if (exitLight) {
      const t = performance.now() / 1000;
      exitLight.intensity = 2.6 + Math.sin(t * 2.4) * 1.0;
    }
  }

  /* ==========================================================
     13 · 理智
     ========================================================== */
  function updateSanity(dt) {
    const dx = mon.x - player.x, dz = mon.z - player.z;
    const dist = Math.hypot(dx, dz);
    const visible = losClear(player.x, player.z, mon.x, mon.z);

    // 是否正對著它
    let looking = 0;
    if (visible && dist < 18) {
      // 相機 forward = (-sin(yaw), -cos(yaw))，所以「看向某方向」對應 atan2(-dx,-dz)。
      // 這裡若寫成 atan2(dx,dz) 會反向 180°，導致「盯著它看」永遠判定不成立。
      const ang = Math.atan2(-dx, -dz);
      let diff = ((ang - player.yaw) + Math.PI * 2) % (Math.PI * 2);
      if (diff > Math.PI) diff -= Math.PI * 2;
      looking = clamp(1 - Math.abs(diff) / 0.7, 0, 1);
    }

    let drain = 0;
    if (!state.flashOn) drain += 0.55;
    if (state.batt <= 0) drain += 0.7;
    if (mon.state === 'hunt') drain += 1.35;
    if (looking > 0.15) drain += 6.5 * looking * clamp(1 - dist / 18, 0, 1);

    let regen = 0;
    const nearLamp = LAMP_SPOTS.some(l => l.alive && Math.hypot(l.x - player.x, l.z - player.z) < 4.2);
    if (nearLamp && drain < 1) regen += 0.9;
    if (state.flashOn && dist > 16) regen += 0.35;

    state.sanity = clamp(state.sanity + (regen - drain) * dt, 0, 100);

    // 歸零：不直接死，但開始嚴重失真＋心跳狂飆
    const insane = clamp((70 - state.sanity) / 70, 0, 1);
    hud.red.style.opacity = String(insane * 0.82 * setSanFx);
    hud.vignette.style.opacity = String(0.62 + insane * 0.34);

    // 心跳
    state.heartT = (state.heartT || 0) - dt;
    if (state.heartT <= 0) {
      state.heartT = lerp(1.35, 0.42, insane);
      if (insane > 0.08) AU.heartbeat(insane);
    }

    // 幻聽
    if (insane > 0.45) {
      state.whisperT = (state.whisperT || 0) - dt;
      if (state.whisperT <= 0) { state.whisperT = rnd(6, 14); AU.whisper(); }
    }

    // 低理智時，怪物感知更靈敏
    if (insane > 0.6 && mon.alert > 0) mon.alert = Math.min(1, mon.alert + dt * 0.4);
  }

  /* ==========================================================
     14 · HUD 更新
     ========================================================== */
  function updateHUD(dt) {
    hud.battFill.style.width = (state.batt * 100).toFixed(1) + '%';
    hud.batt.classList.toggle('low', state.batt < 0.3);
    hud.batt.classList.toggle('dead', state.batt <= 0);

    if (subTimer > 0) {
      subTimer -= dt;
      if (subTimer <= 0) hud.sub.classList.remove('on');
    }
    hud.cross.style.opacity = state.flashOn ? '0.34' : '0.12';

    // VHS 時間碼：讓整局看起來像一盤來源不明的錄影帶
    if (hud.tc) {
      const tt = state.time;
      hud.tc.textContent = '00:' + String(Math.floor(tt / 60) % 60).padStart(2, '0')
        + ':' + String(Math.floor(tt % 60)).padStart(2, '0');
    }
    SCARE.tick(dt);
  }

  /* ==========================================================
     15 · 主循環
     ========================================================== */
  let raf = 0, lastT = 0;

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;

    // 標題待機：FBX 大廳載入成功時由它接管畫布，失敗時沿用原本迷宮鏡頭
    if (state.mode === 'title' && L3 && L3.tick(now)) return;

    if (state.mode === 'playing') {
      state.time += dt;
      updatePlayer(dt);
      monsterThink(dt);
      updatePickups(dt);
      updateLights(dt);
      updateSanity(dt);
      updateY2K(dt);
      updateExamHall(dt);
      updateHUD(dt);
    } else if (state.mode === 'title') {
      updateLights(dt);
      // 標題畫面：鏡頭輕輕漂移
      const t = now / 1000;
      camera.position.set(wx(startCell[0]) + Math.sin(t * 0.14) * 0.5, EYE_H, wz(startCell[1]) + 1.2);
      camera.rotation.set(-0.04 + Math.sin(t * 0.2) * 0.02, Math.sin(t * 0.11) * 0.35, 0);
    }

    renderer.render(scene, camera);
  }

  /* ==========================================================
     16 · 流程
     ========================================================== */
  function resetWorld() {
    // 清掉舊場景
    if (scene) {
      while (scene.children.length) {
        const o = scene.children.pop();
        o.traverse && o.traverse(c => {
          if (c.isMesh) {
            c.geometry && c.geometry.dispose && c.geometry.dispose();
            if (c.material) {
              const mats = Array.isArray(c.material) ? c.material : [c.material];
              mats.forEach(mm => { if (mm.dispose) mm.dispose(); });
            }
          }
        });
      }
    }
    wallBoxes = []; wallMeshes = []; tapeObjs = []; batteryObjs = []; lampObjs = [];
    LAMP_SPOTS.length = 0; aoLampLights = [];
    doorSlam = null; exitDoor = null; exitLight = null; doorLight = null;
    mon.mesh = null; mon.path = null;
    fakeTape = null; Y2K.fakeExit = null; Y2K.props = []; Y2K.ghosts = [];
    EXAM.wallMesh = null; EXAM.dust = null; EXAM.ring = null; EXAM.glyphMat = null;
    EXAM.desks = []; EXAM.tubes = []; EXAM.glyphs = [];
    EXAM.ceilingGrid = []; EXAM.rails = []; EXAM.crts = [];
    shakeAmt = 0; shakeT = 0; SCARE.busy = 0; SCARE.cool = 0;

    layoutWorld();
    buildScene();
    buildMazeGeometry();
    buildLamps();
    buildStartDoor();
    buildExit();
    populate();
    buildY2K();
    buildExamHall();
    monsterReset();

    player.x = wx(startCell[0]);
    player.z = wz(startCell[1]) + 0.55;
    player.yaw = Math.PI;          // 面向走廊深處
    player.pitch = 0;
    player.vx = player.vz = 0;
    hasLookPos = false;            // 重新開局時重建免按鍵視角基準

    state.tapes = 0; state.batt = 1; state.sanity = 100; state.time = 0;
    state.closest = 99; state.flashOn = true; state.hintCooldown = 0;
    hud.tapeN.textContent = '0';
  }

  function beginRun() {
    AU.init(); AU.resume(); AU.duck(false);
    resetWorld();
    state.mode = 'playing';
    showScreen(null);
    hud.root.classList.add('on');
    hud.osd.classList.add('on');
    setTimeout(() => {
      say('<span class="q">05:41</span>你在便利店後門，手裡有一支快沒電的手電筒。', 4.2);
    }, 300);
    lockPointer();
  }

  function pauseRun() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    for (const k in keys) keys[k] = false;
    if (document.exitPointerLock) document.exitPointerLock();
    wasPointerLocked = false;
    if (AU.duck) AU.duck(true);          // 底噪壓低，像被隔在門外
    showPause('menu');
  }

  function resumeRun() {
    if (state.mode !== 'paused') return;
    state.mode = 'playing';
    if (AU.duck) AU.duck(false);
    if (AU.resume) AU.resume();
    showScreen(null);
    lockPointer();
  }

  // 返回主標題：從暫停選單（經二次確認）或死亡 / 勝利畫面呼叫。
  // 本作沒有自動存檔，這裡把世界、數值、音訊、HUD 全部復位回 boot() 後的標題狀態。
  function toTitle() {
    if (state.mode !== 'paused' && state.mode !== 'dead' && state.mode !== 'won') return;
    if (document.exitPointerLock) document.exitPointerLock();
    for (const k in keys) keys[k] = false;
    wasPointerLocked = false;
    if (AU.duck) AU.duck(false);
    if (AU.suspend) AU.suspend();
    resetWorld();
    subTimer = 0;
    hud.sub.classList.remove('on');
    hud.red.style.opacity = '';
    hud.vignette.style.opacity = '';
    hud.flash.classList.remove('on');
    hud.glitch.classList.remove('on');
    hud.popup.classList.remove('on');
    hud.face.classList.remove('on');
    hud.root.classList.remove('on');
    hud.osd.classList.remove('on');
    state.mode = 'title';
    showScreen('title');
  }

  /* ==========================================================
     17 · 啟動
     ========================================================== */
  function boot() {
    initRenderer();
    if (L3) L3.init({ renderer: renderer, host: $('mz-screen') });
    hud.grain.style.backgroundImage = `url(${grainTexture()})`;
    SCARE.init();
    if (SET) SET.init({
      onChange: applySettings,
      onApply: applySettings,
      onOpen: () => { if (state.mode === 'playing') pauseRun(); },
      // 設定面板關閉（Esc / × / 取消 / 確定）後，若仍在暫停選單就把焦點還給它
      onClose: () => { if (state.mode === 'paused') focusPauseDefault(); }
    });
    layoutWorld();
    buildScene();
    buildMazeGeometry();
    buildLamps();
    buildStartDoor();
    buildExit();
    populate();
    buildY2K();
    buildExamHall();
    monsterReset();

    player.x = wx(startCell[0]);
    player.z = wz(startCell[1]) + 0.55;
    player.yaw = Math.PI;

    bindInput();
    renderer.compile && renderer.compile(scene, camera);
    showScreen('title');
    lastT = performance.now();
    raf = requestAnimationFrame(loop);

  }

  boot();

  /* ==========================================================
     18 · 對外 API（回歸測試用）
     ========================================================== */
  window.__MZ = {
    version: '1.0.0',
    lobby3d() { return L3 ? L3.state() : null; },
    get state() { return state; },
    get maze() { return mazeGrid; },
    get tapeCells() { return tapeCells; },
    get batteryCells() { return batteryCells; },
    get exitCell() { return exitCell; },
    get startCell() { return startCell; },
    monster() { return mon; },
    player() { return player; },
    wallCount() { return wallBoxes.length; },
    renderer() { return renderer; },
    scene() { return scene; },
    camera() { return camera; },
    /** 連通性：每一格都必須可達 */
    connected() {
      const d = bfsDist(startCell[0], startCell[1]);
      let ok = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (d[y][x] >= 0) ok++;
      return { reachable: ok, total: N * N, all: ok === N * N };
    },
    start() { beginRun(); },
    /** ESC 暫停選單（回歸測試用） */
    pause() { pauseRun(); },
    resume() { resumeRun(); },
    toTitle() { toTitle(); },
    pauseState() {
      const box = hud.screen.querySelector('.mz-pause');
      return {
        on: hud.screen.classList.contains('on'),
        view: box ? (box.classList.contains('mz-pause-confirm') ? 'confirm' : box.classList.contains('mz-pause-help') ? 'help' : 'menu') : null,
        confirm: box ? (box.getAttribute('data-confirm') || null) : null,
        items: box ? Array.from(box.querySelectorAll('.mz-pm-item')).map(b => b.id) : [],
        focus: (document.activeElement && document.activeElement.id) || null,
        desc: (hud.screen.querySelector('#mz-pause-desc') || {}).textContent || null,
        audioDucked: !!AU.ducked,
        screen: hud.screen.className
      };
    },
    go(cx, cy) { player.x = wx(cx); player.z = wz(cy); },
    look(yaw, pitch) { player.yaw = yaw; if (pitch != null) player.pitch = pitch; },
    /** 滑鼠視角狀態（回歸測試用）：yaw/pitch、輸入路徑與免按鍵旗標 */
    lookState() {
      return {
        yaw: +player.yaw.toFixed(5), pitch: +player.pitch.toFixed(5),
        pointerLocked: pointerLocked, dragLook: dragLook, wasPointerLocked: wasPointerLocked,
        freeLook: true, hasLookPos: hasLookPos,
        sens: SENS_STEPS[sensIdx], sensIdx: sensIdx, sensSteps: SENS_STEPS.slice(),
      };
    },
    resetLookBaseline() { hasLookPos = false; },
    setSens(idx) { setSens(idx); return SENS_STEPS[sensIdx]; },
    settings() { return SET ? JSON.parse(JSON.stringify(SET.state)) : null; },
    openSettings() { if (SET) SET.show(); },
    moveMonster(cx, cy) { mon.x = wx(cx); mon.z = wz(cy); mon.path = null; mon.cx = cx; mon.cy = cy; mon.mesh.position.set(mon.x, 0, mon.z); },
    freezeMonster(on) { monFrozen = !!on; },
    setSanity(v) { state.sanity = clamp(v, 0, 100); },
    // ---- 千禧年層 / 突臉（回歸測試用） ----
    scare(v, o) { return SCARE.slam(v == null ? 0 : v, Object.assign({ force: true, cooldown: 0 }, o || {})); },
    scareTry(v, o) { return SCARE.slam(v == null ? 0 : v, o || {}); },
    ghostVisible() { const g = Y2K.ghosts[0]; return !!(g && g.g.visible); },
    crtCells() { return Y2K.props.map(p => [p.cx, p.cy]); },
    /** 考場層狀態（回歸測試用）：試卷牆 / 黑板 / 螢光燈 / 灰塵 / 霧環 */
    examState() {
      return {
        name: EXAM.name, score: EXAM.score, line: EXAM.line,
        cells: EXAM.cells, cellList: EXAM.cellList.slice(), wallMesh: !!EXAM.wallMesh,
        deskObjs: EXAM.desks.length, tubeObjs: EXAM.tubes.length,
        dust: !!EXAM.dust, dustCount: EXAM.dust ? EXAM.dust.geometry.attributes.position.count : 0,
        ring: !!EXAM.ring,
        glyphObjs: EXAM.glyphs.length, gridObjs: EXAM.ceilingGrid.length,
        railObjs: EXAM.rails.length, crtObjs: EXAM.crts.length,
        tubeColor: EXAM.tubes.length ? EXAM.tubes[0].mat.color.getHexString() : null,
        paperSize: EXAM.paperMat && EXAM.paperMat.map ?
          EXAM.paperMat.map.image.width + 'x' + EXAM.paperMat.map.image.height : null,
        boardSize: EXAM.boardMat && EXAM.boardMat.map ?
          EXAM.boardMat.map.image.width + 'x' + EXAM.boardMat.map.image.height : null
      };
    },
    scareState() { return { cool: +SCARE.cool.toFixed(2), busy: +SCARE.busy.toFixed(2), faces: SCARE.cache.length, count: SCARE.count, last: SCARE.last }; },
    faceSizes() { return SCARE.cache.map(c => c.width + 'x' + c.height); },
    /** 追擊實體狀態（回歸測試用）：證件臉 / 校服 / CRT / 相位 / 追擊 */
    chaseState() {
      const m = mon.mesh;
      if (!m) return null;
      const u = m.userData, p = u.parts;
      return {
        built: CHASE.built, height: u.height,
        state: mon.state, alert: +mon.alert.toFixed(2),
        huntSpeed: CHASE.huntSpeed,
        faceTex: CHASE.faceTex ? CHASE.faceTex.image.width + 'x' + CHASE.faceTex.image.height : null,
        skinTex: CHASE.skinTex ? CHASE.skinTex.image.width + 'x' + CHASE.skinTex.image.height : null,
        facePlane: !!p.face,
        eyeCount: u.eyes.length,
        eyeColor: u.eyes.length ? u.eyes[0].material.color.getHexString() : null,
        faceX: p.face ? +p.face.position.x.toFixed(4) : null,
        armLen: +p.armL.geometry.parameters.height.toFixed(2),
        legLen: +p.legL.geometry.parameters.height.toFixed(2),
        shirtColor: u.chase ? u.chase.shirt.color.getHexString() : null,
        phase: +(u.chase ? u.chase.phase : 0).toFixed(2),
        glitches: CHASE.glitches,
        visible: m.visible,
        scaleX: +m.scale.x.toFixed(3)
      };
    },
    fakeTapeCell() { return fakeTapeCell; },
    fakeTapeTaken() { return !!(fakeTape && fakeTape.userData.taken); },
    fakeExit() { const f = Y2K.fakeExit; return f ? { cx: f.cx, cy: f.cy, tripped: !!f.tripped } : null; },
    y2kInfo() { return { crt: Y2K.props.length, ghosts: Y2K.ghosts.length, frames: Y2K.frames.length }; },
    popup(t, d) { SCARE.popup(t, d); },
    flashFigure() { return flashFigure(); },
    setBattery(v) { state.batt = clamp(v, 0, 1); },
    pathLen(a, b) { const p = bfsPath(a[0], a[1], b[0], b[1]); return p ? p.length : -1; },
    // 直接造一個一致但雜湊的迷宮（測試可重現）
    _genMaze(n) { return genMaze(n || N); }
  };
})();
