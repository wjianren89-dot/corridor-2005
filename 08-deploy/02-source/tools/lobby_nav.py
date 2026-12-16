#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
lobby_nav.py — 由 horror-lobby.glb 生成《長廊 · 2005》待機大廳的可走動導航網格

輸出 02-source/lobby-nav.json：
  cell    網格邊長（公尺）
  x0, z0  原點（格 (0,0) 的中心在 x0+cell/2, z0+cell/2）
  w, h    欄數 / 列數
  radius  預先膨脹的半身半徑（公尺）：障礙格向外膨脹到這個距離，執行期只查中心點
  data    base64 位元圖（每格 1 bit，1 = 可走）

障礙判定：三角形在高度 0.28–1.72m 之間有幾何（課桌、椅子、講台、牆、門框…），
且它的 2D 投影覆蓋到格子（每格 2×2 超取樣，任一點落在三角形內即算）。
地板（ymax<0.28）與天花板/吊頂（ymin>1.72）不算障礙；每格 15cm，細於格點的椅腳
不會擋路（大廳只是待機場景，允許擦過）。之後把障礙格向外膨脹 RADIUS + 半格（歐氏距離），
執行期角色只查自己所在格是否可走，因此貼牆時不會穿進課桌。

走廊盡頭 z<-23 是樓梯，直接截斷；z>7.0、|x|>5.6 為邊界。

用法： python lobby_nav.py [horror-lobby.glb] [lobby-nav.json]
"""
import base64
import json
import math
import os
import struct
import sys

CELL = 0.15
X0, X1 = -5.8, 5.8
Z0, Z1 = -23.4, 7.2
Y_LO, Y_HI = 0.28, 1.72
RADIUS = 0.20
SUB = 2          # 每格 2×2 超取樣

COMP = {5121: ("B", 1), 5123: ("H", 2), 5125: ("I", 4)}


def load_glb(path):
    raw = open(path, "rb").read()
    off, j, binc = 12, None, None
    while off < len(raw):
        clen, ctype = struct.unpack("<II", raw[off:off + 8])
        data = raw[off + 8:off + 8 + clen]
        if ctype == 0x4E4F534A:
            j = json.loads(data.decode("utf-8"))
        elif ctype == 0x004E4942:
            binc = data
        off += 8 + clen
    return j, binc


def read_vec3(j, binc, ai):
    a = j["accessors"][ai]
    bv = j["bufferViews"][a["bufferView"]]
    base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride") or 12
    n = a["count"]
    if stride == 12:
        return list(struct.iter_unpack("<fff", binc[base:base + n * 12]))
    return [struct.unpack_from("<fff", binc, base + i * stride) for i in range(n)]


def read_idx(j, binc, ai):
    a = j["accessors"][ai]
    bv = j["bufferViews"][a["bufferView"]]
    base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    fmt, size = COMP[a["componentType"]]
    return [v[0] for v in struct.iter_unpack("<" + fmt, binc[base:base + a["count"] * size])]


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "..", "horror-lobby.glb")
    dst = sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, "..", "lobby-nav.json")
    j, binc = load_glb(src)

    W = int(math.ceil((X1 - X0) / CELL))
    H = int(math.ceil((Z1 - Z0) / CELL))
    obs = bytearray(W * H)
    tri_count = 0

    for mesh in j["meshes"]:
        for prim in mesh["primitives"]:
            pos = read_vec3(j, binc, prim["attributes"]["POSITION"])
            idx = read_idx(j, binc, prim["indices"]) if "indices" in prim else list(range(len(pos)))
            for k in range(0, len(idx) - 2, 3):
                a, b, c = pos[idx[k]], pos[idx[k + 1]], pos[idx[k + 2]]
                ymin = min(a[1], b[1], c[1])
                ymax = max(a[1], b[1], c[1])
                if ymax < Y_LO or ymin > Y_HI:
                    continue
                tri_count += 1
                ax, az = a[0], a[2]
                bx, bz = b[0], b[2]
                cx, cz = c[0], c[2]
                area2 = (bx - ax) * (cz - az) - (cx - ax) * (bz - az)
                if abs(area2) < 1e-9:
                    continue                      # 直立的牆邊（投影成線）不佔格
                cxs = max(0, int((min(ax, bx, cx) - X0) / CELL))
                cxe = min(W - 1, int((max(ax, bx, cx) - X0) / CELL))
                czs = max(0, int((min(az, bz, cz) - Z0) / CELL))
                cze = min(H - 1, int((max(az, bz, cz) - Z0) / CELL))
                for gz in range(czs, cze + 1):
                    for gx in range(cxs, cxe + 1):
                        if obs[gz * W + gx]:
                            continue
                        hit = False
                        for sy in range(SUB):
                            pz = Z0 + (gz + (sy + 0.5) / SUB) * CELL
                            for sx in range(SUB):
                                px = X0 + (gx + (sx + 0.5) / SUB) * CELL
                                s1 = (bx - ax) * (pz - az) - (px - ax) * (bz - az)
                                s2 = (cx - bx) * (pz - bz) - (px - bx) * (cz - bz)
                                s3 = (ax - cx) * (pz - cz) - (px - cx) * (az - cz)
                                if (s1 >= 0 and s2 >= 0 and s3 >= 0) or (s1 <= 0 and s2 <= 0 and s3 <= 0):
                                    hit = True
                                    break
                            if hit:
                                break
                        if hit:
                            obs[gz * W + gx] = 1

    # 硬邊界：走廊盡頭樓梯不進、外框外不進
    for gz in range(H):
        z = Z0 + (gz + 0.5) * CELL
        for gx in range(W):
            x = X0 + (gx + 0.5) * CELL
            if z < -23.0 or z > 7.0 or abs(x) > 5.6:
                obs[gz * W + gx] = 1

    # 障礙格向外膨脹：玩家半徑 + 半格（對角以歐氏距離計）
    r_cells = int(math.ceil((RADIUS + CELL * 0.5) / CELL))
    offs = []
    for dz in range(-r_cells, r_cells + 1):
        for dx in range(-r_cells, r_cells + 1):
            if dx == 0 and dz == 0:
                continue
            if math.hypot(dx * CELL, dz * CELL) <= RADIUS + CELL * 0.5:
                offs.append((dx, dz))
    dil = bytearray(obs)
    for gz in range(H):
        for gx in range(W):
            if obs[gz * W + gx]:
                for dx, dz in offs:
                    nx, nz = gx + dx, gz + dz
                    if 0 <= nx < W and 0 <= nz < H:
                        dil[nz * W + nx] = 1

    walk = bytearray(1 if dil[i] == 0 else 0 for i in range(W * H))
    bits = bytearray((W * H + 7) // 8)
    for i, v in enumerate(walk):
        if v:
            bits[i >> 3] |= 1 << (i & 7)

    nav = {
        "cell": CELL, "x0": X0, "z0": Z0, "w": W, "h": H,
        "radius": RADIUS, "yRange": [Y_LO, Y_HI],
        "walkable": sum(walk), "total": W * H, "obstacleTris": tri_count,
        "data": base64.b64encode(bytes(bits)).decode("ascii"),
    }
    open(dst, "w", encoding="utf-8").write(json.dumps(nav, separators=(",", ":")))
    print("nav: %dx%d cells, obstacle cells %d, walkable %d/%d, obstacle tris %d, bytes %d" % (
        W, H, sum(obs), nav["walkable"], nav["total"], tri_count, len(json.dumps(nav))))

    # 文字地圖（每 3 格取樣，給人眼檢查教室／走廊）
    step = 3
    for gz in range(H - 1, -1, -step):
        row = ""
        for gx in range(0, W, step):
            row += "." if walk[gz * W + gx] else "#"
        print("%+6.1f %s" % (Z0 + gz * CELL, row))

    # 出生點檢查
    for (sx, sz) in [(1.15, 1.55)]:
        gx = int((sx - X0) / CELL)
        gz = int((sz - Z0) / CELL)
        print("check (%+.2f,%+.2f) cell (%d,%d) walkable=%d" % (sx, sz, gx, gz, walk[gz * W + gx]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
