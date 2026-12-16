'use strict';
/* ============================================================================
 * maze-room.js — 《長廊 · 2005》联机房间（服务器权威）
 *
 * 借鉴 Awaneesh03/pacify (MIT) 的 TICK_RATE=20 / latestInput / progress 累加器结构，
 * 与 dani685322/Unknown-Hotel (MIT) 的感知 context={hidden,lampOn,hazardGrace} 思路。
 *
 * 权威范围：位置 / 朝向 / 电量 / 手电 / 怪物 / 闸箱 / 物资 / 出口判定 / 循环状态。
 * 客户端只发 input（10B@20Hz）与低频事件，不参与任何判定。
 * ==========================================================================*/
const path = require('path');
const MZ = require(path.resolve(__dirname, '../../02-source/maze-shared.js'));
const { Proto, F } = MZ;

const TICK_MS = 50;                 // 20Hz
const MAX_PLAYERS = 10;
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const WALK = 3.05, RUN = 5.15, CRAWL = 0.5, BODY_R = 0.30;
const DRAIN = 0.0042;              // 每秒电量（归一化 0–1 的百分比制见下）
const HOLD_SEC = 6.0;
const RESCUE_HOLD_SEC = 5.0;
const BLEEDOUT_SEC = 90;
const KILL_DIST = 0.95;
const BLINK_MIN_GLOBAL_GAP = 2.5;

function cleanAvatar(v) {
  const s = String(v || '').toLowerCase();
  return /^[a-z0-9-]{1,24}$/.test(s) ? s : '';
}
function nowMs() { return Date.now(); }
function randCode() {
  let s = '';
  for (let i = 0; i < 6; i++) s += ROOM_CODE_CHARS[(Math.random() * ROOM_CODE_CHARS.length) | 0];
  return s;
}

class Room {
  constructor(code, hostName) {
    this.code = code;
    this.hostName = hostName;          // 僅供顯示／稽核，權限判定一律用 hostId
    this.hostId = 0;                  // 首位進房者的 id；同名玩家不再被誤判為房主
    this.players = new Map();       // id -> player
    this.nextId = 1;
    this.phase = 'lobby';           // lobby | playing | ended
    this.world = null;
    this.seed = 0;
    this.tick = 0;
    this.startedAt = 0;
    this.tapesTaken = new Set();
    this.batteriesTaken = new Set();
    this.photos = new Map();        // playerId -> [photo index]
    this.holding = new Set();       // 正在合闸的 playerId
    this.rescuing = new Map();      // downedId -> Set(rescuerId)
    this.breakerProgress = [];      // 每区 0..1
    this.poweredZones = 0;          // bit mask
    this.everPowered = 0;
    this.powerOrder = [];
    this.loopId = 0;
    this.monsters = [];
    this.lastBlinkAt = -1e9;
    this.timer = null;
    this.inputRate = new Map();
    this.endedAt = 0;
  }

  add(conn, name, reconnectId, avatar) {
    if (this.players.size >= MAX_PLAYERS && !reconnectId) return null;
    let id = reconnectId && this.players.has(reconnectId) ? reconnectId : this.nextId++;
    let p = this.players.get(id);
    const av = cleanAvatar(avatar);
    if (!p) {
      const sp = this.world && this.world.spawnPoints.length
        ? this.world.spawnPoints[this.players.size % this.world.spawnPoints.length]
        : { cx: 0, cy: 0 };
      const W0 = this.world;
      const sp0 = W0 && W0.spawnPoints.length
        ? W0.spawnPoints[this.players.size % W0.spawnPoints.length] : { cx: 0, cy: 0 };
      p = {
        id, name: String(name || '勘查員').slice(0, 12),
        avatar: av,                        // 學生角色 id（外觀，不影響任何判定）
        role: ['掌燈', '走線', '錄音'][this.players.size % 3],
        x: W0 ? MZ.wx(sp0.cx, W0.n, W0.cell) : 0,
        z: W0 ? MZ.wz(sp0.cy, W0.n, W0.cell) : 0,
        yaw: 0, hp: 100, battery: 45,
        flags: F.ALIVE | F.LIGHT_ON,
        spawn: sp, zone: 0, downedAt: 0, downedCause: 0,
        rescueCharges: 1, staggerUntil: 0, crawlDist: 0,
        lastInput: { dx: 0, dz: 0, yaw: 0, flags: F.ALIVE | F.LIGHT_ON, seq: 0 },
        conn: null, connected: true, lastSeen: nowMs(), photos: [],
      };
      this.players.set(id, p);
    }
    // 房主身份只認 id，不認名字（兩個「勘查員」同時在房也不會雙房主）
    if (!this.hostId) this.hostId = id;
    if (av) p.avatar = av;                 // 重連／改選角色時一併更新
    p.conn = conn; p.connected = true; p.lastSeen = nowMs();
    return p;
  }

  start(seed) {
    if (this.phase !== 'lobby') return false;
    const count = Math.max(2, this.players.size);
    this.worldCount = count;                 // 中途加入補發時必須用同一個值，否則複算出不同迷宮
    this.seed = (seed >>> 0) || Math.floor(Math.random() * 0x7FFFFFFF);
    this.world = MZ.buildWorld(this.seed, count);
    const W = this.world;
    for (const p of this.players.values()) {
      const sp = W.spawnPoints[p.id % W.spawnPoints.length];
      p.x = MZ.wx(sp.cx, W.n, W.cell); p.z = MZ.wz(sp.cy, W.n, W.cell);
      p.spawn = sp; p.zone = W.zone[sp.cy * W.n + sp.cx];
      p.battery = 45; p.hp = 100; p.flags = F.ALIVE | F.LIGHT_ON;
      p.downedAt = 0; p.rescueCharges = 1; p.photos = [];
    }
    this.breakerProgress = new Array(W.zones).fill(0);
    this.poweredZones = 0; this.everPowered = 0; this.loopId = 0;
    // 怪物出生：選離所有玩家出生點最遠的格，並給 3s 落地寬限。
    // 實測：原本固定在 hatches[(i+1)] 會與 spawnPoints[1] 重合，開局 1.2s 就有人被貼臉擊倒，
    // 進而讓 flash / 供電 / 移動等事件全被「倒地」守衛擋掉。
    const spawns = [...this.players.values()].map(p => MZ.cellOf(p.x, p.z, W.n, W.cell));
    const lair = [];
    for (let cy = 1; cy < W.n - 1; cy++) for (let cx = 1; cx < W.n - 1; cx++) {
      let dmin = Infinity;
      for (const s of spawns) dmin = Math.min(dmin, Math.hypot(cx - s[0], cy - s[1]));
      lair.push({ cx: cx, cy: cy, d: dmin });
    }
    lair.sort((a, b) => b.d - a.d || a.cx - b.cx || a.cy - b.cy);
    this.monsters = [];
    for (let i = 0; i < W.tier.monsters; i++) {
      const c = lair[i % lair.length];
      this.monsters.push({
        id: i, x: MZ.wx(c.cx, W.n, W.cell), z: MZ.wz(c.cy, W.n, W.cell),
        state: 0, targetId: 0, path: null, pi: 0, repath: 0,
        blinkAt: nowMs() + (20 + Math.random() * 18) * 1000,
        grace: 3.0, killT: 0,
      });
    }
    this.phase = 'playing'; this.startedAt = nowMs(); this.tick = 0;
    this.timer = setInterval(() => this.step(TICK_MS / 1000), TICK_MS);
    this.broadcast({ t: 'start', seed: this.seed, count: count, tier: W.tier.key, world: this.worldDigest() });
    return true;
  }

  worldDigest() {
    const W = this.world;
    return {
      n: W.n, cell: W.cell, wallT: W.wallT, zones: W.zones,
      exitCell: W.exitCell, hatches: W.hatches, spawnPoints: W.spawnPoints,
      tapes: W.tapes, batteries: W.batteries, anchors: W.anchors,
      hallCells: W.hallCells,
    };
  }

  /** 事件入口（文本帧） */
  onEvent(p, msg) {
    if (!p) return;
    switch (msg.t) {
      case 'flash': {
        // 服务器权威：合闸期间强制熄灯，改客户端无效（作弊自罚：怪物按全黑算感知）
        const forced = this.holding.has(p.id);
        if (!forced && (p.flags & F.ALIVE) && !(p.flags & F.DOWNED))
          p.flags = msg.on ? (p.flags | F.LIGHT_ON) : (p.flags & ~F.LIGHT_ON);
        break;
      }
      case 'hold': {
        if (this.phase !== 'playing' || !(p.flags & F.ALIVE) || (p.flags & F.DOWNED)) break;
        if (msg.on) this.holding.add(p.id); else this.holding.delete(p.id);
        break;
      }
      case 'rescue': {
        if (this.phase !== 'playing') break;
        const key = Number(msg.target);
        if (!this.rescuing.has(key)) this.rescuing.set(key, new Set());
        const set = this.rescuing.get(key);
        if (msg.on) set.add(p.id); else set.delete(p.id);
        break;
      }
      case 'pickup': {
        if (this.phase !== 'playing') break;
        this.tryPickup(p, msg);
        break;
      }
      case 'shout': {
        const idx = Number(msg.i) | 0;
        if (idx >= 0 && idx < MZ.SHOUTS.length)
          this.broadcast({ t: 'shout', id: p.id, i: idx, x: p.x, z: p.z, name: p.name });
        break;
      }
      case 'photo': {
        // 3m 内展示自己手里的照片碎片（The Corridor 撕碎照片 → 联机口述拼合）
        this.broadcast({ t: 'photoShow', id: p.id, x: p.x, z: p.z, photos: p.photos.slice() });
        break;
      }
      case 'restart': {
        if (this.phase === 'ended' && p.id === this.hostId) {
          clearInterval(this.timer); this.timer = null;
          this.phase = 'lobby'; this.tapesTaken.clear(); this.batteriesTaken.clear();
          this.photos.clear(); this.holding.clear(); this.rescuing.clear();
          this.broadcast({ t: 'lobby' });
        }
        break;
      }
    }
  }

  tryPickup(p, msg) {
    const W = this.world, cx = Number(msg.cx), cy = Number(msg.cy), kind = String(msg.kind);
    const key = cx + ',' + cy + ',' + kind;
    const dist = Math.hypot(p.x - MZ.wx(cx, W.n, W.cell), p.z - MZ.wz(cy, W.n, W.cell));
    if (dist > 1.6) return;                       // 服务端复核拾取半径
    if (kind === 'tape') {
      if (this.tapesTaken.has(key)) return;
      const item = W.tapes.find(t => t.cx === cx && t.cy === cy);
      if (!item) return;
      this.tapesTaken.add(key);
      if (item.fake) {
        p.hp = Math.max(0, p.hp - 15);
        this.broadcast({ t: 'clue', id: p.id, fake: true, text: '磁帶裡只有雜訊。你確定剛才那句話是誰說的？' });
      } else {
        const idx = this.photos.size % MZ.PHOTO_CAPTIONS.length;
        if (!p.photos.includes(idx)) p.photos.push(idx);
        this.photos.set(p.id, p.photos);
        const a = W.anchors[idx % W.anchors.length];
        const clue = MZ.PHOTO_CAPTIONS[idx] + ' · 錨點：' + ['不亮的燈', '岔口', 'CRT', '海報', '假出口'][a.type === 'lamp' ? 0 : a.type === 'junction' ? 1 : a.type === 'crt' ? 2 : a.type === 'poster' ? 3 : 4];
        p.conn && p.conn.send(JSON.stringify({ t: 'clue', id: p.id, fake: false, text: clue, photo: idx }));
        this.broadcast({ t: 'pickup', id: p.id, kind: 'tape', cx, cy, fake: false, total: this.tapesTaken.size });
      }
    } else if (kind === 'battery') {
      if (this.batteriesTaken.has(key)) return;
      if (!W.batteries.find(b => b.cx === cx && b.cy === cy)) return;
      this.batteriesTaken.add(key);
      p.battery = Math.min(100, p.battery + 30);
      this.broadcast({ t: 'pickup', id: p.id, kind: 'battery', cx, cy });
    }
  }

  onInput(p, buf) {
    if (!p || this.phase !== 'playing') return;
    const t = nowMs(), w = this.inputRate.get(p.id) || { t, n: 0 };
    if (t - w.t >= 1000) { w.t = t; w.n = 0; }
    if (++w.n > 30) { p.conn && p.conn.close(1008); return; }   // 速率限制
    this.inputRate.set(p.id, w);
    const inp = Proto.parseInput(buf);
    if (!inp) return;
    // 只采信方向 / 朝向 / sprint 位；lightOn 由服务端权威
    p.lastInput = {
      dx: inp.dx, dz: inp.dz, yaw: inp.yaw,
      sprint: !!(inp.flags & F.SPRINT), seq: inp.seq,
    };
  }

  /* ---------------------------------------------------------------- *
   * 20Hz 权威步进
   * ---------------------------------------------------------------- */
  step(dt) {
    if (this.phase !== 'playing') return;
    const W = this.world;
    this.tick++;

    for (const p of this.players.values()) {
      if (!p.connected) continue;
      if (p.flags & F.DOWNED) { this.stepDowned(p, dt); continue; }
      if (!(p.flags & F.ALIVE)) continue;
      this.stepPlayer(p, dt);
      this.stepSanity(p, dt);
    }

    this.stepBreakers(dt);
    this.stepMonsters(dt);
    this.stepLights(dt);
    this.stepEndCondition();

    // 20Hz 二进制快照（兴趣管理：同组 20Hz、他组降频在客户端做插值即可）
    const snap = {
      tick: this.tick, loopId: this.loopId,
      poweredZones: this.poweredZones, everPowered: this.everPowered,
      players: [...this.players.values()].map(p => ({
        id: p.id, x: p.x, z: p.z, yaw: p.lastInput.yaw || p.yaw,
        flags: p.flags, hp: Math.round(p.hp), battery: Math.round(p.battery), zone: p.zone,
      })),
      monsters: this.monsters.map(m => ({ id: m.id, x: m.x, z: m.z, state: m.state, targetId: m.targetId })),
    };
    const packed = Proto.packSnapshot(snap);
    for (const p of this.players.values()) if (p.conn && p.connected) p.conn.sendBinary(packed);
  }

  stepPlayer(p, dt) {
    const W = this.world, i = p.lastInput;
    let speed = WALK;
    if (p.downedAt === 0 && i.sprint && p.hp > 3 && nowMs() > p.staggerUntil) speed = RUN;
    if (p.hp <= 0) speed = 2.20;                         // 崩溃走速
    let dx = i.dx, dz = i.dz;
    const len = Math.hypot(dx, dz);
    if (len > 0.001) { dx /= len; dz /= len; }
    else { dx = 0; dz = 0; }
    const r = MZ.resolveObstacles(p.x + dx * speed * dt, p.z + dz * speed * dt, BODY_R, W.boxes);
    p.x = r.x; p.z = r.z;
    p.yaw = i.yaw || p.yaw;
    const c = MZ.cellOf(p.x, p.z, W.n, W.cell);
    p.zone = W.zone[c[1] * W.n + c[0]];
    if (i.sprint) p.flags |= F.SPRINT; else p.flags &= ~F.SPRINT;
    // 落单：路径距离 4 格内无队友（服务器算，客户端读同一位）
    const alone = ![...this.players.values()].some(q => q.id !== p.id && (q.flags & F.ALIVE) &&
      Math.hypot(q.x - p.x, q.z - p.z) <= 4 * W.cell);
    if (alone) p.flags |= F.ALONE; else p.flags &= ~F.ALONE;
  }

  stepSanity(p, dt) {
    const W = this.world;
    let raw = 0.55;                                        // 基础：熄灯
    if (!(p.flags & F.LIGHT_ON)) raw += 0.70;
    else raw -= 0.55;
    const nearMon = this.monsters.some(m => Math.hypot(m.x - p.x, m.z - p.z) < 8);
    if (nearMon) raw += 1.35;
    const powered = (this.poweredZones & (1 << p.zone)) !== 0;
    const scene = powered ? 0.75 : 1.25;
    const alone = (p.flags & F.ALONE) ? 1.45 : 1.0;
    let drain = raw * W.tier.sanityMul * scene * alone;
    // 门判定用未乘 buff 的 drain（掌灯 buff 若先进门会造成「被追还在回血」）
    const mateLit = [...this.players.values()].some(q => q.id !== p.id &&
      (q.flags & F.LIGHT_ON) && Math.hypot(q.x - p.x, q.z - p.z) < 3);
    const lantern = [...this.players.values()].some(q => q.id !== p.id && q.role === '掌燈' &&
      Math.hypot(q.x - p.x, q.z - p.z) < 4);
    const buff = lantern ? 0.5 : 1.0;
    if (drain < 1 && (mateLit || powered)) {
      // 三层回复取最高，不叠加
      let regen = 0, cap = 60;
      if (mateLit) { regen = 0.85; cap = 70; }
      if (powered) { regen = Math.max(regen, 1.20); cap = 85; }
      p.hp = Math.min(cap, p.hp + regen * dt);
    }
    p.hp = Math.max(0, Math.min(100, p.hp - drain * buff * dt + (p.hp < 35 ? 0.6 * dt : 0)));
    // 电量：服务器权威，合闸期间手电强制熄灭但继续耗电
    const forced = this.holding.has(p.id);
    if (forced) p.flags &= ~F.LIGHT_ON;
    if (p.flags & F.LIGHT_ON) p.battery = Math.max(0, p.battery - DRAIN * 100 * dt);
    if (p.battery <= 0) p.flags &= ~F.LIGHT_ON;
    // 崩溃：理智归零，不减员、不用人救、尖叫吸引 8m 内怪物
    if (p.hp <= 0 && p.downedAt === 0) {
      p.downedAt = nowMs(); p.downedCause = 0;
      p.flags = (p.flags | F.DOWNED) & ~F.DOWNED_CAUSE;
      this.broadcast({ t: 'breakdown', id: p.id, name: p.name });
    }
  }

  stepDowned(p, dt) {
    const W = this.world, i = p.lastInput;
    const elapsed = (nowMs() - p.downedAt) / 1000;
    if (p.downedCause === 0) {
      // 崩溃：可以缓慢移动，理智回 35 自解
      const r = MZ.resolveObstacles(p.x + i.dx * 2.20 * dt, p.z + i.dz * 2.20 * dt, BODY_R, W.boxes);
      p.x = r.x; p.z = r.z;
      p.hp = Math.min(100, p.hp + 0.6 * dt);
      if (p.hp >= 35) { p.flags &= ~F.DOWNED; p.downedAt = 0; p.hp = 35; }
      return;
    }
    // 倒地：可爬 0.5m/s、最多 5m，90 秒 bleedout → 观战
    const len = Math.hypot(i.dx, i.dz);
    if (len > 0.01 && p.crawlDist < 5) {
      const r = MZ.resolveObstacles(p.x + i.dx / len * CRAWL * dt, p.z + i.dz / len * CRAWL * dt, BODY_R, W.boxes);
      p.crawlDist += Math.hypot(r.x - p.x, r.z - p.z);
      p.x = r.x; p.z = r.z;
    }
    if (p.flags & F.LIGHT_ON) p.battery = Math.max(0, p.battery - DRAIN * 100 * dt);
    // 救援：2 人按住 5 秒，复用闸箱累加器
    const set = this.rescuing.get(p.id);
    if (set && set.size >= 2 && p.rescueCharges > 0) {
      p._rescueProgress = (p._rescueProgress || 0) + dt / RESCUE_HOLD_SEC;
      if (p._rescueProgress >= 1) {
        p._rescueProgress = 0; p.rescueCharges--;
        p.flags = (p.flags & ~F.DOWNED) | F.ALIVE;
        p.downedAt = 0; p.hp = 40; p.staggerUntil = nowMs() + 6000;
        this.rescuing.delete(p.id);
        this.broadcast({ t: 'rescued', id: p.id, name: p.name });
      }
    } else p._rescueProgress = Math.max(0, (p._rescueProgress || 0) - dt * 0.22);
    if (elapsed > BLEEDOUT_SEC) {
      p.flags = (p.flags & ~F.ALIVE) | F.DOWNED;
      p.downedCause = 2;
      this.broadcast({ t: 'spectate', id: p.id, name: p.name });
    }
  }

  stepBreakers(dt) {
    const W = this.world;
    for (let z = 0; z < W.zones; z++) {
      const h = W.hatches[z];
      const hx = MZ.wx(h[0], W.n, W.cell), hz = MZ.wz(h[1], W.n, W.cell);
      const holders = [...this.holding].filter(id => {
        const p = this.players.get(id);
        return p && (p.flags & F.ALIVE) && !(p.flags & F.DOWNED) &&
          Math.hypot(p.x - hx, p.z - hz) < 1.8;
      });
      if (holders.length) {
        // 只有「走線」能操作闸箱；按住期间自己的手电被强制熄灭
        const valid = holders.filter(id => this.players.get(id).role !== '錄音');
        if (valid.length) {
          this.breakerProgress[z] = Math.min(1, this.breakerProgress[z] + dt / (this.players.get(valid[0]).role === '走線' ? 3 : HOLD_SEC));
          for (const id of holders) this.players.get(id).flags &= ~F.LIGHT_ON;
        } else this.breakerProgress[z] = Math.max(0, this.breakerProgress[z] - dt * 0.22);
      } else this.breakerProgress[z] = Math.max(0, this.breakerProgress[z] - dt * 0.22);
      if (this.breakerProgress[z] >= 1 && !(this.everPowered & (1 << z))) {
        this.everPowered |= (1 << z);
        this.powerOrder.push(z);
        // 同时通电上限 2（3 人档上限 1）：顶掉最早通电那区，1.5s 预警
        const cap = W.tier.key === 3 ? 1 : 2;
        if (this.powerOrder.length > cap) {
          const kicked = this.powerOrder.shift();
          this.broadcast({ t: 'tripWarning', zone: kicked });
          setTimeout(() => {
            this.poweredZones &= ~(1 << kicked);
            this.broadcast({ t: 'trip', zone: kicked });
          }, 1500);
        }
        this.poweredZones |= (1 << z);
        // The Corridor 风格：每点亮一个区，全房推进一档变异循环
        this.loopId = Math.min(4, Math.floor(this.popcount(this.everPowered) / W.zones * 5));
        this.broadcast({ t: 'powered', zone: z, loopId: this.loopId, everPowered: this.everPowered });
      }
    }
    // 充电桩：通电区可用，0.5 单人秒/s，2m 内
    for (const p of this.players.values()) {
      if (!(p.flags & F.ALIVE) || (p.flags & F.DOWNED)) continue;
      if (!(this.poweredZones & (1 << p.zone))) continue;
      const h = W.hatches[p.zone];
      if (h && Math.hypot(p.x - MZ.wx(h[0], W.n, W.cell), p.z - MZ.wz(h[1], W.n, W.cell)) < 2.2)
        p.battery = Math.min(100, p.battery + 0.5 * dt);
    }
  }
  popcount(v) { let c = 0; while (v) { c += v & 1; v >>= 1; } return c; }

  /* 怪物：服务器权威。可见三件套 losClear && dist<=sight && dot>cos(13°) */
  visibleByAnyone(x, z) {
    const W = this.world;
    for (const p of this.players.values()) {
      if (!(p.flags & F.ALIVE) || (p.flags & F.DOWNED)) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      const sight = (p.flags & F.LIGHT_ON) ? 17 : 7.5;
      if (d > sight) continue;
      const fx = Math.sin(p.lastInput.yaw || 0), fz = -Math.cos(p.lastInput.yaw || 0);
      const vx = (x - p.x) / (d || 1), vz = (z - p.z) / (d || 1);
      if (fx * vx + fz * vz < Math.cos(13 * Math.PI / 180)) continue;
      if (MZ.losClear(W.grid, W.n, W.cell, p.x, p.z, x, z)) return true;
    }
    return false;
  }

  stepMonsters(dt) {
    const W = this.world, t = nowMs();
    for (const m of this.monsters) {
      if (m.grace > 0) { m.grace -= dt; continue; }     // 落地 1.5s 不进攻
      // 目标选择：距离主导 + 落单 + 持灯 + 合闸（数值侧第五波 wLightOn）
      let best = null, bestScore = -1e9;
      for (const p of this.players.values()) {
        if (!(p.flags & F.ALIVE) || (p.flags & F.DOWNED)) continue;
        const d = Math.hypot(p.x - m.x, p.z - m.z);
        const wAlone = (p.flags & F.ALONE) ? 0.9 : 0;
        const wLight = (p.flags & F.LIGHT_ON) ? 0.55 : 0;
        const wHold = this.holding.has(p.id) ? 0.7 : 0;
        const score = 1.0 * (1 - Math.min(1, d / 60)) + wAlone + wLight + wHold;
        if (score > bestScore) { bestScore = score; best = p; }
      }
      if (!best) { m.state = 0; continue; }
      m.targetId = best.id;
      const d = Math.hypot(best.x - m.x, best.z - m.z);
      m.state = d < 17 ? 1 : 0;
      // repath 0.65s：怪物追的是 0.65 秒前的玩家位置（关卡侧 200 局实测）
      m.repath -= dt;
      if (m.repath <= 0 || !m.path) {
        m.repath = 0.65;
        const mc = MZ.cellOf(m.x, m.z, W.n, W.cell), pc = MZ.cellOf(best.x, best.z, W.n, W.cell);
        const pth = MZ.bfsPath(W.grid, W.n, mc[0], mc[1], pc[0], pc[1]);
        if (pth && pth.length > 1) { m.path = pth; m.pi = 1; }
      }
      const speed = m.state === 1 ? W.tier.huntSpeed : 1.15;
      if (m.path && m.pi < m.path.length) {
        const c = m.path[m.pi], tx = MZ.wx(c[0], W.n, W.cell), tz = MZ.wz(c[1], W.n, W.cell);
        const dx = tx - m.x, dz = tz - m.z, dd = Math.hypot(dx, dz);
        if (dd < 0.12) m.pi++;
        else {
          const stepLen = Math.min(dd, speed * dt);
          const r = MZ.resolveObstacles(m.x + dx / dd * stepLen, m.z + dz / dd * stepLen, 0.25, W.boxes);
          m.x = r.x; m.z = r.z;
        }
      }
      // 瞬移：出发格与目标格都无人可见；全局最小间隔 2.5s 消除双闪
      if (t >= m.blinkAt && t - this.lastBlinkAt >= BLINK_MIN_GLOBAL_GAP * 1000) {
        const srcVisible = this.visibleByAnyone(m.x, m.z);
        if (!srcVisible && d > 8) {
          let dest = null;
          for (let k = 0; k < 24; k++) {
            const cx = (Math.random() * W.n) | 0, cy = (Math.random() * W.n) | 0;
            const nx = MZ.wx(cx, W.n, W.cell), nz = MZ.wz(cy, W.n, W.cell);
            if (Math.hypot(best.x - nx, best.z - nz) < 5.5) continue;
            if (this.visibleByAnyone(nx, nz)) continue;
            dest = [nx, nz]; break;
          }
          if (dest) {
            m.x = dest[0]; m.z = dest[1]; m.grace = 1.5; m.path = null;
            this.lastBlinkAt = t;
            this.broadcast({ t: 'blink', id: m.id });
          }
        }
        m.blinkAt = t + (20 + Math.random() * 18) * 1000;
      }
      // 贴脸 0.95m 持续 0.35s → 倒地（不是直接死亡）
      if (d < KILL_DIST) {
        m.killT += dt;
        if (m.killT >= 0.35 && best.downedAt === 0) {
          m.killT = 0;
          best.downedAt = nowMs(); best.downedCause = 1;
          best.flags |= F.DOWNED | F.DOWNED_CAUSE;
          best.crawlDist = 0;
          this.broadcast({ t: 'downed', id: best.id, name: best.name });
        }
      } else m.killT = 0;
    }
  }

  stepLights(dt) {
    // 5 循环状态由 everPowered 推进；同时保证熄灯广播（队伍收缩的唯一信号）
    for (const p of this.players.values()) {
      if (this.holding.has(p.id) && (p.flags & F.LIGHT_ON)) {
        p.flags &= ~F.LIGHT_ON;
        this.broadcast({ t: 'lightOut', id: p.id });
      }
    }
  }

  stepEndCondition() {
    const W = this.world;
    const alive = [...this.players.values()].filter(p => p.flags & F.ALIVE);
    // 规则 5/6：存活集合为空，或全员皆 downed（无人可行动）→ 判负
    if (!alive.length || alive.every(p => p.flags & F.DOWNED)) return this.end(false, '全隊倒下');
    const ex = W.exitCell, exx = MZ.wx(ex[0], W.n, W.cell), exz = MZ.wz(ex[1], W.n, W.cell);
    const atExit = alive.filter(p => Math.hypot(p.x - exx, p.z - exz) < 3.2).length;
    const anyDowned = alive.some(p => p.flags & F.DOWNED);
    const allPowered = this.popcount(this.everPowered) >= W.zones;
    const tapesOk = this.tapesTaken.size >= W.minTapes;
    if (!anyDowned && atExit === alive.length && allPowered && tapesOk) {
      this.broadcast({ t: 'doorReady', missing: 0 });
      return this.end(true, '全員撤離');
    }
    if (this.tick % 20 === 0)
      this.broadcast({ t: 'doorStatus', missing: alive.length - atExit, downed: anyDowned ? 1 : 0,
                       power: this.popcount(this.everPowered) + '/' + W.zones,
                       tapes: this.tapesTaken.size + '/' + W.minTapes });
  }

  end(win, reason) {
    if (this.phase === 'ended') return;
    this.phase = 'ended'; this.endedAt = nowMs();
    clearInterval(this.timer); this.timer = null;
    this.loopId = 4;
    this.broadcast({ t: 'end', win: win, reason: reason, seconds: Math.round((nowMs() - this.startedAt) / 1000) });
    // 30 秒后自动回到大厅，房间可复用
    setTimeout(() => {
      if (this.phase !== 'ended') return;
      this.phase = 'lobby';
      this.broadcast({ t: 'lobby' });
    }, 30000);
  }

  broadcast(obj) {
    const s = JSON.stringify(obj);
    for (const p of this.players.values()) if (p.conn && p.connected) p.conn.send(s);
  }

  onDisconnect(conn) {
    for (const p of this.players.values()) {
      if (p.conn === conn) {
        p.connected = false; p.conn = null; p.lastSeen = nowMs();
        this.holding.delete(p.id);
        // 房主離線：轉交給仍在線的最小 id 玩家，避免房間無法開局／重開
        if (this.hostId === p.id) {
          const next = [...this.players.values()]
            .filter(q => q.connected && q.id !== p.id)
            .sort((a, b) => a.id - b.id)[0];
          if (next) this.hostId = next.id;
        }
        // 90 秒重连窗口；超时转观战
        setTimeout(() => {
          if (!p.connected && this.phase === 'playing') {
            p.flags &= ~F.ALIVE;
            this.broadcast({ t: 'spectate', id: p.id, name: p.name });
          }
        }, 90000);
      }
    }
  }

  destroy() { clearInterval(this.timer); this.timer = null; }
}

/* ------------------------------------------------------------------ *
 * 房间管理
 * ------------------------------------------------------------------ */
class RoomHub {
  constructor() { this.rooms = new Map(); }

  create(name) {
    let code;
    do { code = randCode(); } while (this.rooms.has(code));
    const r = new Room(code, name);
    this.rooms.set(code, r);
    return r;
  }
  get(code) { return this.rooms.get(String(code || '').toUpperCase()); }
  findAny() {
    for (const r of this.rooms.values()) if (r.phase === 'lobby' && r.players.size < MAX_PLAYERS) return r;
    return null;
  }
  sweep() {
    for (const [code, r] of this.rooms) {
      const active = [...r.players.values()].some(p => p.connected);
      if (!active && nowMs() - r.endedAt > 10 * 60 * 1000) { r.destroy(); this.rooms.delete(code); }
    }
  }
}

module.exports = { Room, RoomHub, MAX_PLAYERS, TICK_MS };
