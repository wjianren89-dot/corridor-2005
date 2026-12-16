/* ============================================================================
 * maze-shared.js — 联机版《長廊 · 2005》共享层
 *
 * 同一份代码同时被 Node 服务端（require）与浏览器单档客户端（内联）使用。
 * 只包含纯 JS：无 THREE、无 DOM、无网络。
 *
 * 开源借鉴与许可证：
 *  - Vault / lerp 算法结构来自 geckosio/snapshot-interpolation（BSD-3-Clause）
 *      Copyright (c) 2021, Yannick Deharre / geckos.io — 见 vendor-oss/…/LICENSE
 *      此处为精简重写，保留 3 帧延迟插值与角度环绕处理。
 *  - stepPhysics / resolveObstacles / 20Hz latestInput 累加器结构来自
 *      Awaneesh03/pacify（MIT），见 vendor-oss/pacify/LICENSE
 *  - 实体感知 context={hidden,lampOn,hazardGrace} 思路来自
 *      dani685322/Unknown-Hotel（MIT），见 vendor-oss/Unknown-Hotel/LICENSE
 *  - 体积光锥 / 35mm 分级 / 撕碎照片 / 5 循环状态机思路来自
 *      ammaarreshi/argon-games · the-corridor（用户指定风格参考，仅借鉴思路）
 * ==========================================================================*/
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MZ = Object.assign(root.MZ || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * 1. 确定性随机（S1：联机第一步不是网络，是加种子）
   * ------------------------------------------------------------------ */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function wx(cx, n, cell) { return (cx - (n - 1) / 2) * cell; }
  function wz(cy, n, cell) { return (cy - (n - 1) / 2) * cell; }
  function cellOf(x, z, n, cell) {
    return [clamp(Math.round(x / cell + (n - 1) / 2), 0, n - 1),
            clamp(Math.round(z / cell + (n - 1) / 2), 0, n - 1)];
  }

  /* ------------------------------------------------------------------ *
   * 2. 迷宫生成（递推回溯 + 0.17 打环），全部走 simRng
   * ------------------------------------------------------------------ */
  function genMaze(n, rng) {
    var g = [];
    for (var y = 0; y < n; y++) {
      var row = [];
      for (var x = 0; x < n; x++) row.push({ n: true, s: true, e: true, w: true, v: false });
      g.push(row);
    }
    var stack = [[0, 0]];
    g[0][0].v = true;
    var D = [[0, -1, 'n', 's'], [1, 0, 'e', 'w'], [0, 1, 's', 'n'], [-1, 0, 'w', 'e']];
    while (stack.length) {
      var cur = stack[stack.length - 1], cx = cur[0], cy = cur[1];
      var opts = [];
      for (var d = 0; d < 4; d++) {
        var nx = cx + D[d][0], ny = cy + D[d][1];
        if (nx >= 0 && ny >= 0 && nx < n && ny < n && !g[ny][nx].v)
          opts.push([nx, ny, D[d][2], D[d][3]]);
      }
      if (!opts.length) { stack.pop(); continue; }
      var p = opts[(rng() * opts.length) | 0];
      g[cy][cx][p[2]] = false;
      g[p[1]][p[0]][p[3]] = false;
      g[p[1]][p[0]].v = true;
      stack.push([p[0], p[1]]);
    }
    // 打环：n² × 0.17（关卡侧实测：这是每区独立环数 ≥3 的下限，不可下压）
    var loops = Math.round(n * n * 0.17);
    for (var k = 0; k < loops * 4 && loops > 0; k++) {
      var x2 = (rng() * n) | 0, y2 = (rng() * n) | 0;
      var dir = (rng() * 2) | 0 ? 'e' : 's';
      var ax = x2 + (dir === 'e' ? 1 : 0), ay = y2 + (dir === 's' ? 1 : 0);
      if (ax >= n || ay >= n) continue;
      if (g[y2][x2][dir]) {
        g[y2][x2][dir] = false;
        g[ay][ax][dir === 'e' ? 'w' : 'n'] = false;
        loops--;
      }
    }
    return g;
  }

  /* 1F 循環殘留層：固定走廊 / 房間拓撲（與單機版 genLoopMaze 同源）。
   * 共享層用小寫方向 n/s/e/w；只在 genMaze 連通底圖上「拆牆、不築牆」，
   * 因此 529/529（或對應 n²）全連通不會被破壞。以 23×23 為基準等比映射到
   * 本檔 n（15/19/23/27），讓四個人數分檔共享同一套關卡骨架。 */
  function carveLoopLayout(g, n) {
    var sc = function (v) { return Math.round(v * (n - 1) / 22); };
    function openH(y, x0, x1) {
      y = sc(y); x0 = sc(x0); x1 = sc(x1);
      for (var x = x0; x < x1; x++) {
        g[y][x].e = false;
        g[y][x + 1].w = false;
      }
    }
    function openV(x, y0, y1) {
      x = sc(x); y0 = sc(y0); y1 = sc(y1);
      for (var y = y0; y < y1; y++) {
        g[y][x].s = false;
        g[y + 1][x].n = false;
      }
    }
    function room(x0, y0, x1, y1) {
      for (var y = y0; y <= y1; y++) openH(y, x0, x1);
      for (var x = x0; x <= x1; x++) openV(x, y0, y1);
    }

    /* 主走廊（雙排）→ 側走廊 → 循環轉角走廊 */
    openH(10, 2, 20); openH(11, 2, 20);
    openH(6, 4, 18);
    openH(18, 4, 18);
    openV(4, 6, 18);
    openV(18, 6, 16);
    openV(11, 5, 20);

    /* 教室A(上) / 教室B(左) / 儲藏室(中) / 教室C(右) / 樓梯間(下) */
    room(9, 2, 13, 5);
    room(2, 13, 6, 16);
    room(10, 13, 12, 15);
    room(16, 13, 20, 16);
    room(10, 20, 12, 22);
    return g;
  }

  function neighbors(g, n, x, y) {
    var c = g[y][x], out = [];
    if (!c.n && y > 0) out.push([x, y - 1]);
    if (!c.s && y < n - 1) out.push([x, y + 1]);
    if (!c.e && x < n - 1) out.push([x + 1, y]);
    if (!c.w && x > 0) out.push([x - 1, y]);
    return out;
  }
  function degree(g, n, x, y) { return neighbors(g, n, x, y).length; }

  function bfsDist(g, n, sx, sy) {
    var d = new Int32Array(n * n).fill(-1), q = [sy * n + sx];
    d[sy * n + sx] = 0;
    for (var h = 0; h < q.length; h++) {
      var id = q[h], x = id % n, y = (id / n) | 0;
      var nb = neighbors(g, n, x, y);
      for (var i = 0; i < nb.length; i++) {
        var j = nb[i][1] * n + nb[i][0];
        if (d[j] < 0) { d[j] = d[id] + 1; q.push(j); }
      }
    }
    return d;
  }
  function bfsPath(g, n, sx, sy, tx, ty) {
    var prev = new Int32Array(n * n).fill(-1), q = [sy * n + sx];
    prev[sy * n + sx] = sy * n + sx;
    for (var h = 0; h < q.length; h++) {
      var id = q[h];
      if (id === ty * n + tx) break;
      var x = id % n, y = (id / n) | 0, nb = neighbors(g, n, x, y);
      for (var i = 0; i < nb.length; i++) {
        var j = nb[i][1] * n + nb[i][0];
        if (prev[j] < 0) { prev[j] = id; q.push(j); }
      }
    }
    var end = ty * n + tx;
    if (prev[end] < 0) return null;
    var path = [], cur = end;
    while (cur !== sy * n + sx) { path.push([cur % n, (cur / n) | 0]); cur = prev[cur]; if (path.length > n * n) return null; }
    path.push([sx, sy]); path.reverse();
    return path;
  }

  /* 确定性视线 DDA：单机版 losClear 的等价实现（不含 FOV / pitch） */
  function losClear(g, n, cell, ax, az, bx, bz) {
    var steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * 0.04));
    if (steps < 1) steps = 1;
    var px = ax, pz = az, dx = (bx - ax) / steps, dz = (bz - az) / steps;
    var ocx = -999, ocy = -999;
    for (var s = 0; s <= steps; s++) {
      var c = cellOf(px, pz, n, cell), cx = c[0], cy = c[1];
      if (cx !== ocx || cy !== ocy) {
        if (ocx >= 0) {
          var ddx = cx - ocx, ddy = cy - ocy, cc = g[ocy][ocx];
          if (ddx === 1 && cc.e) return false;
          if (ddx === -1 && cc.w) return false;
          if (ddy === 1 && cc.s) return false;
          if (ddy === -1 && cc.n) return false;
        }
        ocx = cx; ocy = cy;
      }
      px += dx; pz += dz;
    }
    return true;
  }

  /* ------------------------------------------------------------------ *
   * 3. Voronoi 分区 + 区界封堵 + 3×3 集结厅（关卡侧 48/48 实测方案）
   * ------------------------------------------------------------------ */
  function partition(g, n, K, rng) {
    // 象限只用来放种子；归属用多源 BFS，连通性由构造保证
    var seeds = [], q = [];
    var c = (n - 1) / 2;
    for (var z = 0; z < K; z++) {
      var qx = (z === 0 || z === 2) ? 0 : n - 1;
      var qy = (z === 0 || z === 1) ? 0 : n - 1;
      if (K === 2) { qx = z === 0 ? 0 : n - 1; qy = 0; }
      if (K === 3) { qx = z === 0 ? 0 : (z === 1 ? n - 1 : 0); qy = z === 2 ? n - 1 : 0; }
      var best = null, bd = 1e9;
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
        if (degree(g, n, x, y) < 3) continue;
        var d = Math.hypot(x - (qx < 0 ? 0 : qx), y - (qy < 0 ? 0 : qy));
        if (d < bd) { bd = d; best = [x, y]; }
      }
      if (!best) best = [clamp(qx, 0, n - 1), clamp(qy, 0, n - 1)];
      seeds.push(best);
    }
    var zone = new Int8Array(n * n).fill(-1);
    var dist = new Int32Array(n * n).fill(1 << 30);
    for (var s = 0; s < seeds.length; s++) {
      var id = seeds[s][1] * n + seeds[s][0];
      zone[id] = s; dist[id] = 0; q.push(id);
    }
    // 多源 BFS：按「走过的」距离，平票归小区号
    var order = [];
    for (var h = 0; h < q.length; h++) {
      var cur = q[h], x0 = cur % n, y0 = (cur / n) | 0;
      order.push(cur);
      var nb = neighbors(g, n, x0, y0);
      for (var i = 0; i < nb.length; i++) {
        var j = nb[i][1] * n + nb[i][0];
        if (dist[cur] + 1 < dist[j]) { dist[j] = dist[cur] + 1; zone[j] = zone[cur]; q.push(j); }
      }
    }
    // 走廊缝合：deg2 极大路径整体归多数区，避免「一条走廊半亮半黑」
    for (var pass = 0; pass < 3; pass++) {
      var used = new Uint8Array(n * n);
      for (var yy = 0; yy < n; yy++) for (var xx = 0; xx < n; xx++) {
        var sid = yy * n + xx;
        if (used[sid] || degree(g, n, xx, yy) !== 2) continue;
        var chain = [sid], front = sid, back = sid;
        used[sid] = 1;
        for (var dir = 0; dir < 2; dir++) {
          var node = dir === 0 ? front : back;
          for (var step = 0; step < n * 2; step++) {
            var nx0 = node % n, ny0 = (node / n) | 0, ns = neighbors(g, n, nx0, ny0);
            var nxt = null;
            for (var t = 0; t < ns.length; t++) {
              var jd = ns[t][1] * n + ns[t][0];
              if (!used[jd] && degree(g, n, ns[t][0], ns[t][1]) === 2) { nxt = jd; break; }
            }
            if (nxt === null) break;
            used[nxt] = 1; chain.push(nxt); node = nxt;
          }
        }
        var votes = {}, win = 0, winZ = 99;
        for (var ci = 0; ci < chain.length; ci++) {
          var zz = zone[chain[ci]];
          votes[zz] = (votes[zz] || 0) + 1;
          if (votes[zz] > win || (votes[zz] === win && zz < winZ)) { win = votes[zz]; winZ = zz; }
        }
        for (var cj = 0; cj < chain.length; cj++) zone[chain[cj]] = winZ;
      }
    }
    return { zone: zone, seeds: seeds };
  }

  function zoneSizes(zone, n, K) {
    var a = new Array(K).fill(0);
    for (var i = 0; i < n * n; i++) if (zone[i] >= 0) a[zone[i]]++;
    return a;
  }

  /* 区界封堵：每对相邻区只留 1–2 个口，其余加墙（关卡侧实测必须做） */
  function sealZones(g, n, zone, rng) {
    var pairs = {}, cuts = [], seen = {};
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      var z0 = zone[y * n + x];
      if (z0 < 0) continue;
      var nb = neighbors(g, n, x, y);
      for (var i = 0; i < nb.length; i++) {
        var nx = nb[i][0], ny = nb[i][1], z1 = zone[ny * n + nx];
        if (z1 === z0 || z1 < 0) continue;
        var key = Math.min(z0, z1) + '-' + Math.max(z0, z1);
        /* 同一個物理開口會被兩端各掃到一次；去重後 keep 2 才是「兩個真開口」，
         * 否則可能保留同一開口的兩個方向、把該區對外其餘開口全封死。 */
        var a0 = y * n + x, b0 = ny * n + nx;
        var ekey = key + ':' + Math.min(a0, b0) + '-' + Math.max(a0, b0);
        if (seen[ekey]) continue;
        seen[ekey] = 1;
        (pairs[key] = pairs[key] || []).push([x, y, nx, ny]);
      }
    }
    for (var k in pairs) {
      var list = pairs[k];
      // 确定性洗牌后保留 2 个口
      for (var s = list.length - 1; s > 0; s--) { var r = (rng() * (s + 1)) | 0, t = list[s]; list[s] = list[r]; list[r] = t; }
      var keep = Math.min(2, list.length);
      for (var p = keep; p < list.length; p++) {
        var e = list[p], ax = e[0], ay = e[1], bx = e[2], by = e[3];
        var c = g[ay][ax];
        if (bx > ax) { c.e = true; g[by][bx].w = true; }
        else if (bx < ax) { c.w = true; g[by][bx].e = true; }
        else if (by > ay) { c.s = true; g[by][bx].n = true; }
        else { c.n = true; g[by][bx].s = true; }
        cuts.push([ax, ay, bx, by]);
      }
    }
    return cuts;
  }

  /* 3×3 集结厅：拆掉出口周围 9 格之间的内墙（10 人挤在 2.32m 走廊会卡死） */
  function carveHall(g, n, ex, ey) {
    var cells = [];
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      var x = ex + dx, y = ey + dy;
      if (x > 0 && y > 0 && x < n - 2 && y < n - 2) cells.push([x, y]);
    }
    for (var i = 0; i < cells.length; i++) {
      var a = cells[i];
      for (var j = i + 1; j < cells.length; j++) {
        var b = cells[j], ddx = b[0] - a[0], ddy = b[1] - a[1];
        if (Math.abs(ddx) + Math.abs(ddy) !== 1) continue;
        var ca = g[a[1]][a[0]], cb = g[b[1]][b[0]];
        if (ddx === 1) { ca.e = false; cb.w = false; }
        else if (ddx === -1) { ca.w = false; cb.e = false; }
        else if (ddy === 1) { ca.s = false; cb.n = false; }
        else { ca.n = false; cb.s = false; }
      }
    }
    return cells;
  }

  /* 闸箱：degree≥3 + 离出口远 + 两两路径 ≥M + 区界不可见优先。
   * 2026-12-14：代入固定 1F 循環殘留層後，.carve 出的短路會讓部分分檔兩兩
   * 距離門檻 M 無解；此處按「原門檻 → 半距 → 只 degree≥3 → 區內可達格」
   * 逐級確定性降級，避免返回假的 [0,0] 閘箱。第一級命中時行為與舊版完全一致。 */
  function pickHatches(g, n, zone, K, exitCell, rng) {
    var d = bfsDist(g, n, exitCell[0], exitCell[1]);
    var maxD = 0;
    for (var i = 0; i < n * n; i++) if (d[i] > maxD) maxD = d[i];
    var M = Math.ceil(n * 0.65);
    var out = [];
    for (var z = 0; z < K; z++) {
      var passes = [
        { minFrac: 0.22, minPath: M, minDeg: 3 },
        { minFrac: 0.10, minPath: Math.ceil(M / 2), minDeg: 3 },
        { minFrac: 0, minPath: 0, minDeg: 3 },
        { minFrac: 0, minPath: 0, minDeg: 0 },
      ];
      var picked = null;
      for (var pi = 0; pi < passes.length && !picked; pi++) {
        var ps = passes[pi], cand = [];
        for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
          if (zone[y * n + x] !== z || degree(g, n, x, y) < ps.minDeg) continue;
          if (x === exitCell[0] && y === exitCell[1]) continue;
          var di = d[y * n + x];
          if (di < 0 || di < ps.minFrac * maxD) continue;
          var ok = true;
          for (var o = 0; o < out.length; o++) {
            if (!out[o]) continue;
            var pth = bfsPath(g, n, x, y, out[o][0], out[o][1]);
            if (pth && pth.length < ps.minPath) { ok = false; break; }
          }
          if (!ok) continue;
          cand.push({ x: x, y: y, score: di / (maxD || 1) + 0.001 * rng() });
        }
        cand.sort(function (a, b) { return b.score - a.score; });
        if (cand.length) picked = [cand[0].x, cand[0].y];
      }
      out.push(picked);
    }
    return out;
  }

  /* 物资按区面积加权分摊（最大余数法） */
  function apportion(sizes, total) {
    var sum = sizes.reduce(function (a, b) { return a + b; }, 0) || 1;
    var raw = sizes.map(function (s) { return s * total / sum; });
    var base = raw.map(Math.floor), left = total - base.reduce(function (a, b) { return a + b; }, 0);
    var frac = raw.map(function (v, i) { return [v - base[i], i]; }).sort(function (a, b) { return b[0] - a[0]; });
    for (var i = 0; i < left; i++) base[frac[i][1]]++;
    return base;
  }

  function pickItems(g, n, zone, K, counts, rng, taken) {
    var out = [];
    for (var z = 0; z < K; z++) {
      var pool = [];
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
        if (zone[y * n + x] !== z) continue;
        var key = x + ',' + y;
        if (taken[key]) continue;
        pool.push([x, y]);
      }
      for (var s = pool.length - 1; s > 0; s--) { var r = (rng() * (s + 1)) | 0, t = pool[s]; pool[s] = pool[r]; pool[r] = t; }
      for (var i = 0; i < counts[z] && i < pool.length; i++) {
        var p = pool[i]; taken[p[0] + ',' + p[1]] = 1; out.push({ cx: p[0], cy: p[1], zone: z });
      }
    }
    return out;
  }

  /* 墙 AABB：客户端渲染与服务端碰撞共用 */
  function wallBoxes(g, n, cell, wallT) {
    var boxes = [], h = cell / 2, t = wallT / 2;
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      var cx = wx(x, n, cell), cz = wz(y, n, cell), c = g[y][x];
      if (c.n) boxes.push({ minX: cx - h - t, maxX: cx + h + t, minZ: cz - h - t, maxZ: cz - h + t });
      if (c.s) boxes.push({ minX: cx - h - t, maxX: cx + h + t, minZ: cz + h - t, maxZ: cz + h + t });
      if (c.w) boxes.push({ minX: cx - h - t, maxX: cx - h + t, minZ: cz - h - t, maxZ: cz + h + t });
      if (c.e) boxes.push({ minX: cx + h - t, maxX: cx + h + t, minZ: cz - h - t, maxZ: cz + h + t });
    }
    return boxes;
  }

  /* pacify 的 resolveObstacles（AABB 版），只做推出，不假设速度 */
  function resolveObstacles(px, pz, radius, boxes) {
    var x = px, z = pz;
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      var qx = clamp(x, b.minX, b.maxX), qz = clamp(z, b.minZ, b.maxZ);
      var dx = x - qx, dz = z - qz, dist = Math.hypot(dx, dz);
      if (dist >= radius) continue;
      if (dist < 1e-6) {
        var dl = x - b.minX, dr = b.maxX - x, dt = z - b.minZ, db = b.maxZ - z;
        var m = Math.min(dl, dr, dt, db);
        if (m === dl) x = b.minX - radius; else if (m === dr) x = b.maxX + radius;
        else if (m === dt) z = b.minZ - radius; else z = b.maxZ + radius;
      } else {
        var push = radius - dist;
        x += dx / dist * push; z += dz / dist * push;
      }
    }
    return { x: x, z: z };
  }

  /* ------------------------------------------------------------------ *
   * 4. 构建完整世界（服务端算一次，把 seed 发给客户端复算）
   * ------------------------------------------------------------------ */
  var TIERS = {
    3:  { players: 3,  monsters: 1, tapes: 3,  fakes: 1, zones: 2, batteries: 2, n: 15, sanityMul: 1.00, huntSpeed: 2.95, holdSec: 6 },
    5:  { players: 5,  monsters: 2, tapes: 5,  fakes: 1, zones: 3, batteries: 3, n: 19, sanityMul: 1.15, huntSpeed: 3.20, holdSec: 6 },
    8:  { players: 8,  monsters: 3, tapes: 8,  fakes: 2, zones: 4, batteries: 4, n: 23, sanityMul: 1.35, huntSpeed: 3.45, holdSec: 6 },
    10: { players: 10, monsters: 3, tapes: 10, fakes: 2, zones: 4, batteries: 5, n: 27, sanityMul: 1.60, huntSpeed: 3.60, holdSec: 6 },
  };
  function tierFor(count) {
    var keys = [3, 5, 8, 10];
    for (var i = 0; i < keys.length; i++) if (count <= keys[i]) return Object.assign({ key: keys[i] }, TIERS[keys[i]]);
    return Object.assign({ key: 10 }, TIERS[10]);
  }

  function buildWorld(seed, playerCount) {
    var t = tierFor(playerCount), n = t.n, cell = 2.6, wallT = 0.28;
    var world = null;
    // 外层重采样只有服务器跑；内层确定性算法两端一致（seed 决定一切）
    for (var attempt = 0; attempt < 40; attempt++) {
      var rng = mulberry32((seed + attempt * 0x9E3779B9) >>> 0);
      var g = genMaze(n, rng);
      carveLoopLayout(g, n);          // 1F 循環殘留層：固定教室/走廊/樓梯間骨架
      var p = partition(g, n, t.zones, rng);
      // 出口先用距离最远格（起点 0,0），再挖 3×3 集结厅
      var d0 = bfsDist(g, n, 0, 0), far = 0, fid = 0;
      for (var i = 0; i < n * n; i++) if (d0[i] > far) { far = d0[i]; fid = i; }
      var ex = fid % n, ey = (fid / n) | 0;
      carveHall(g, n, ex, ey);
      sealZones(g, n, p.zone, rng);
      var sizes = zoneSizes(p.zone, n, t.zones);
      var mn = Math.min.apply(null, sizes), mx = Math.max.apply(null, sizes);
      if (mn < Math.max(24, Math.floor(0.5 * n * n / t.zones)) || mx / (mn || 1) > 2.0) continue;
      // 封堵后必须重跑 bfsDist 再定 exitCell
      var d = bfsDist(g, n, 0, 0), best = -1, bid = -1;
      for (var j = 0; j < n * n; j++) if (d[j] > best && p.zone[j] >= 0) { best = d[j]; bid = j; }
      if (bid < 0) continue;
      ex = bid % n; ey = (bid / n) | 0;
      carveHall(g, n, ex, ey);
      var hatches = pickHatches(g, n, p.zone, t.zones, [ex, ey], rng);
      if (hatches.some(function (h) { return !h; })) continue;
      var taken = {};
      hatches.forEach(function (h) { taken[h[0] + ',' + h[1]] = 1; });
      taken[ex + ',' + ey] = 1;
      var tapeQ = apportion(sizes, t.tapes), fakeQ = apportion(sizes, t.fakes), battQ = apportion(sizes, t.batteries);
      var tapes = pickItems(g, n, p.zone, t.zones, tapeQ, rng, taken).map(function (o) { o.fake = false; return o; });
      var fakes = pickItems(g, n, p.zone, t.zones, fakeQ, rng, taken).map(function (o) { o.fake = true; return o; });
      var batteries = pickItems(g, n, p.zone, t.zones, battQ, rng, taken);
      // 5 类线索锚点（The Corridor 风格 + 玩法侧要求提升到 sim 层）
      var anchors = [];
      for (var a = 0; a < 12; a++) {
        var ax = (rng() * n) | 0, ay = (rng() * n) | 0;
        anchors.push({ type: ['lamp', 'junction', 'crt', 'poster', 'fakeExit'][(rng() * 5) | 0], cx: ax, cy: ay, idx: a });
      }
      var spawnPoints = [];
      for (var z2 = 0; z2 < t.zones; z2++) {
        var sx = clamp(hatches[z2][0] + ((rng() * 5) | 0) - 2, 0, n - 1);
        var sy = clamp(hatches[z2][1] + ((rng() * 5) | 0) - 2, 0, n - 1);
        spawnPoints.push({ cx: sx, cy: sy });
      }
      world = {
        seed: seed >>> 0, attempt: attempt, tier: t, n: n, cell: cell, wallT: wallT,
        grid: g, zone: Array.from(p.zone), hatches: hatches, exitCell: [ex, ey],
        hallCells: carveHall(g, n, ex, ey), tapes: tapes.concat(fakes), batteries: batteries,
        anchors: anchors, spawnPoints: spawnPoints, boxes: wallBoxes(g, n, cell, wallT),
        minTapes: t.tapes, zones: t.zones,
      };
      break;
    }
    if (!world) throw new Error('world generation failed after 40 resamples');
    return world;
  }

  /* ------------------------------------------------------------------ *
   * 5. 二进制协议（10 人房 <1.5KB/s）
   *    快照二进制帧；握手 / 事件 / 喊话走文本帧，便于调试。
   * ------------------------------------------------------------------ */
  var SNAP = 1, INPUT = 2, EVENT = 3;
  var Proto = {
    SNAP: SNAP, INPUT: INPUT, EVENT: EVENT,
    /* 客户端 → 服务端：type, dx(i16/1000), dz(i16/1000), yaw(u16), flags(u8), seq(u8) */
    packInput: function (dx, dz, yaw, flags, seq) {
      var hasBuf = typeof Buffer !== 'undefined' && Buffer.alloc;
      var b = hasBuf ? Buffer.alloc(10) : new Uint8Array(10);
      var dv = new DataView(b.buffer, b.byteOffset, 10);
      dv.setUint8(0, INPUT);
      dv.setInt16(1, Math.round(clamp(dx, -1, 1) * 1000), true);
      dv.setInt16(3, Math.round(clamp(dz, -1, 1) * 1000), true);
      dv.setUint16(5, ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2) * 65535, true);
      dv.setUint8(7, flags); dv.setUint8(8, seq); dv.setUint8(9, 0);
      return b;
    },
    parseInput: function (buf) {
      var dv = new DataView(buf.buffer || buf, buf.byteOffset || 0, buf.byteLength);
      if (dv.getUint8(0) !== INPUT) return null;
      return {
        dx: dv.getInt16(1, true) / 1000, dz: dv.getInt16(3, true) / 1000,
        yaw: dv.getUint16(5, true) / 65535 * Math.PI * 2,
        flags: dv.getUint8(7), seq: dv.getUint8(8),
      };
    },
    /* 服务端 → 客户端：紧凑快照 */
    packSnapshot: function (s) {
      var pc = s.players.length, mc = s.monsters.length;
      var len = 12 + pc * 11 + mc * 8;
      var hasBuf = typeof Buffer !== 'undefined' && Buffer.alloc;
      var b = hasBuf ? Buffer.alloc(len) : new Uint8Array(len);
      var dv = new DataView(b.buffer, b.byteOffset, len), o = 0;
      dv.setUint8(o++, SNAP); dv.setUint8(o++, pc); dv.setUint8(o++, mc); dv.setUint8(o++, s.loopId);
      dv.setUint32(o, s.tick >>> 0, true); o += 4;
      dv.setUint16(o, s.poweredZones, true); o += 2;
      dv.setUint16(o, s.everPowered, true); o += 2;
      for (var i = 0; i < pc; i++) {
        var p = s.players[i];
        dv.setUint8(o++, p.id);
        dv.setInt16(o, Math.round(p.x * 100), true); o += 2;
        dv.setInt16(o, Math.round(p.z * 100), true); o += 2;
        dv.setUint16(o, ((p.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2) * 65535, true); o += 2;
        dv.setUint8(o++, p.flags);
        dv.setUint8(o++, Math.round(clamp(p.hp, 0, 100)));
        dv.setUint8(o++, Math.round(clamp(p.battery, 0, 100)));
        dv.setUint8(o++, p.zone || 0);
      }
      for (var j = 0; j < mc; j++) {
        var m = s.monsters[j];
        dv.setUint8(o++, m.id);
        dv.setInt16(o, Math.round(m.x * 100), true); o += 2;
        dv.setInt16(o, Math.round(m.z * 100), true); o += 2;
        dv.setUint8(o++, m.state); dv.setUint8(o++, m.targetId); dv.setUint8(o++, 0);
      }
      return b;
    },
    parseSnapshot: function (buf) {
      var dv = new DataView(buf.buffer || buf, buf.byteOffset || 0, buf.byteLength);
      if (dv.getUint8(0) !== SNAP) return null;
      var o = 1, pc = dv.getUint8(o++), mc = dv.getUint8(o++), loopId = dv.getUint8(o++);
      var tick = dv.getUint32(o, true); o += 4;
      var poweredZones = dv.getUint16(o, true); o += 2;
      var everPowered = dv.getUint16(o, true); o += 2;
      var players = [], monsters = [];
      for (var i = 0; i < pc; i++) {
        var id = dv.getUint8(o++);
        var x = dv.getInt16(o, true) / 100; o += 2;
        var z = dv.getInt16(o, true) / 100; o += 2;
        var yaw = dv.getUint16(o, true) / 65535 * Math.PI * 2; o += 2;
        var flags = dv.getUint8(o++), hp = dv.getUint8(o++), battery = dv.getUint8(o++), zone = dv.getUint8(o++);
        players.push({ id: id, x: x, z: z, yaw: yaw, flags: flags, hp: hp, battery: battery, zone: zone });
      }
      for (var j = 0; j < mc; j++) {
        var mid = dv.getUint8(o++);
        var mx2 = dv.getInt16(o, true) / 100; o += 2;
        var mz2 = dv.getInt16(o, true) / 100; o += 2;
        var st = dv.getUint8(o++), tid = dv.getUint8(o++); o++;
        monsters.push({ id: mid, x: mx2, z: mz2, state: st, targetId: tid });
      }
      return { tick: tick, loopId: loopId, poweredZones: poweredZones, everPowered: everPowered, players: players, monsters: monsters };
    },
  };

  /* flags 位排布（正好 8 bit，技术侧锁表） */
  var F = {
    FLASH: 1, SPRINT: 2, ALIVE: 4, DOWNED: 8, LIGHT_ON: 16,
    DOWNED_CAUSE: 32, ALONE: 64, CARRYING: 128,
  };

  /* ------------------------------------------------------------------ *
   * 6. Vault：3 帧延迟插值（借 geckosio/snapshot-interpolation，BSD-3）
   *    精简重写：只保留 newest/older 环绕插值 + 角度最短路。
   * ------------------------------------------------------------------ */
  function lerp(a, b, t) { return a + (b - a) * t; }
  function angleLerp(a, b, t) {
    var d = b - a;
    if (d > Math.PI) b -= Math.PI * 2;
    else if (d < -Math.PI) b += Math.PI * 2;
    return lerp(a, b, t);
  }
  function Vault(maxSize) {
    this.vault = [];
    this.maxSize = maxSize || 3;   // 3 帧：100ms @20Hz + 一帧余量
  }
  Vault.prototype.add = function (snap) {
    this.vault.push(snap);
    if (this.vault.length > this.maxSize) this.vault.shift();
  };
  Vault.prototype.latest = function () { return this.vault[this.vault.length - 1]; };
  Vault.prototype.at = function (time) {
    var v = this.vault;
    if (!v.length) return null;
    // 注意：time 合法值为 0，不能用 !v[0].time 判「没有时间戳」
    if (v.length === 1 || typeof v[0].time !== 'number') return v[v.length - 1];
    for (var i = v.length - 1; i >= 0; i--) {
      if (v[i].time <= time) {
        var older = v[i], newer = v[Math.min(i + 1, v.length - 1)];
        if (older === newer) return older;
        var span = newer.time - older.time;
        var t = span > 0 ? clamp((time - older.time) / span, 0, 1) : 1;
        return { time: time, older: older, newer: newer, t: t };
      }
    }
    return v[0];
  };
  Vault.prototype.interpPlayer = function (id, time) {
    var r = this.at(time);
    if (!r) return null;
    if (!r.older) return null;
    var a = r.older.players.find(function (p) { return p.id === id; });
    var b = r.newer.players.find(function (p) { return p.id === id; });
    if (!a) return null;
    if (!b) return a;
    return {
      id: id, x: lerp(a.x, b.x, r.t), z: lerp(a.z, b.z, r.t),
      yaw: angleLerp(a.yaw, b.yaw, r.t), flags: b.flags, hp: b.hp,
      battery: b.battery, zone: b.zone,
    };
  };
  Vault.prototype.interpMonster = function (id, time) {
    var r = this.at(time);
    if (!r || !r.older) return null;
    var a = r.older.monsters.find(function (m) { return m.id === id; });
    var b = r.newer.monsters.find(function (m) { return m.id === id; });
    if (!a) return null;
    if (!b) return a;
    return { id: id, x: lerp(a.x, b.x, r.t), z: lerp(a.z, b.z, r.t), state: b.state, targetId: b.targetId };
  };

  /* ------------------------------------------------------------------ *
   * 7. The Corridor 风格：5 组 35mm 分级 + 6 片撕碎照片 + 5 循环
   *    参数取自 PRESET_POST_GRADING / CORRIDOR_LOOPS_CONFIG，按联机版改写。
   * ------------------------------------------------------------------ */
  var LOOP_PRESETS = [
    { name: 'FOYER / 配电前',     exposure: 1.08, grain: 0.035, scanline: 0.025, aberration: 0.0020, vignette: 0.64, redHell: 0.00, clock: '23:56', tint: [1.01, 0.98, 0.93] },
    { name: 'RADIO / 广播中',     exposure: 1.06, grain: 0.035, scanline: 0.025, aberration: 0.0020, vignette: 0.62, redHell: 0.00, clock: '23:57', tint: [1.00, 0.98, 0.95] },
    { name: 'RED HELL / 红廊',    exposure: 1.06, grain: 0.036, scanline: 0.045, aberration: 0.0032, vignette: 0.58, redHell: 0.92, clock: '23:59', tint: [1.06, 0.90, 0.88] },
    { name: 'BLACKOUT / 熄灯',    exposure: 1.04, grain: 0.042, scanline: 0.035, aberration: 0.0065, vignette: 0.62, redHell: 0.00, clock: '23:59', tint: [0.96, 0.99, 0.98] },
    { name: '00:00 / 已被选中',   exposure: 1.08, grain: 0.035, scanline: 0.025, aberration: 0.0020, vignette: 0.56, redHell: 0.00, clock: '00:00', tint: [1.00, 0.98, 0.95] },
  ];
  // 撕碎照片：联机版每人拾磁带得 1 片，3m 内可看见对方手里的那片
  var PHOTO_CAPTIONS = [
    '左边缘 · 门牌 204863 的前两位',
    '上缘 · 走廊尽头的红色安全灯',
    '中央 · 一张被挖去眼睛的合影',
    '右缘 · CRT 屏幕上的雪花',
    '下缘 · 磁带上写着「別回頭」',
    '背面 · 用铅笔补上去的第六个人',
  ];
  var SHOUTS = ['这边有东西', '帮我按住', '我断电了', '需要电池', '我灯灭了', '来这边', '别过来', '出口在这'];

  return {
    mulberry32: mulberry32, hashSeed: hashSeed, clamp: clamp,
    wx: wx, wz: wz, cellOf: cellOf, genMaze: genMaze, carveLoopLayout: carveLoopLayout,
    neighbors: neighbors, degree: degree,
    bfsDist: bfsDist, bfsPath: bfsPath, losClear: losClear,
    partition: partition, sealZones: sealZones, carveHall: carveHall, pickHatches: pickHatches,
    wallBoxes: wallBoxes, resolveObstacles: resolveObstacles,
    buildWorld: buildWorld, tierFor: tierFor, TIERS: TIERS,
    Proto: Proto, F: F, Vault: Vault, lerp: lerp, angleLerp: angleLerp,
    LOOP_PRESETS: LOOP_PRESETS, PHOTO_CAPTIONS: PHOTO_CAPTIONS, SHOUTS: SHOUTS,
  };
});
