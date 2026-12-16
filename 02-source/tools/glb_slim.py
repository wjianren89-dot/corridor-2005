#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
glb_slim.py — 把 Polyfork 角色的 GLB 压到适合單檔內聯的大小（不改變幾何/骨絡/動畫語義）

只做「核心 glTF 2.0 允許的型別轉換」，不引入任何擴充套件：
  * WEIGHTS_0 : FLOAT VEC4  -> normalized UNSIGNED_BYTE VEC4（逐頂點歸一化到 255）
  * JOINTS_0  : UNSIGNED_SHORT -> UNSIGNED_BYTE（骨骼數 < 256 時）
  * COLOR_0   : FLOAT VEC3/VEC4 -> normalized UNSIGNED_BYTE（乘 255 四捨五入）
  * indices   : UNSIGNED_INT -> UNSIGNED_SHORT（頂點數 < 65536 時）
  * NORMAL    : 刪除（執行期以 computeVertexNormals() 重建平面法線；MeshBasic 不需要）
  * extras    : 刪除（Polyfork 參數快照，上百 KB 的 JSON，執行期用不到）
重新打包 buffer / bufferView / accessor，其餘（nodes/skins/animations/materials）原樣保留。

用法： python glb_slim.py <in.glb> <out.glb>
"""
import json
import struct
import sys

COMP = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}

GLB_MAGIC = 0x46546C67
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942


def load_glb(path):
    raw = open(path, "rb").read()
    magic, ver, total = struct.unpack("<III", raw[:12])
    if magic != GLB_MAGIC:
        raise ValueError("not a GLB: " + path)
    off, j, binc = 12, None, None
    while off < total:
        clen, ctype = struct.unpack("<II", raw[off:off + 8])
        data = raw[off + 8:off + 8 + clen]
        if ctype == CHUNK_JSON:
            j = json.loads(data.decode("utf-8"))
        elif ctype == CHUNK_BIN:
            binc = data
        off += 8 + clen
    if j is None or binc is None:
        raise ValueError("GLB missing JSON/BIN chunk")
    return j, binc


def read_accessor(j, binc, ai):
    a = j["accessors"][ai]
    bv = j["bufferViews"][a["bufferView"]]
    fmt, size = COMP[a["componentType"]]
    n = NCOMP[a["type"]]
    count = a["count"]
    stride = bv.get("byteStride") or (size * n)
    base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    if stride == size * n:
        return a, list(struct.iter_unpack("<" + fmt * n, binc[base:base + count * size * n]))
    out = []
    for i in range(count):
        out.append(struct.unpack_from("<" + fmt * n, binc, base + i * stride))
    return a, out


def pack_rows(rows, fmt, n):
    pat = "<" + fmt * n
    return b"".join(struct.pack(pat, *r) for r in rows)


def slim(j, binc):
    # ---------- 1. 角色判定 ----------
    roles = {}
    for mesh in j.get("meshes", []):
        for prim in mesh["primitives"]:
            for name, ai in list(prim.get("attributes", {}).items()):
                if name == "NORMAL":
                    continue  # 直接拋棄，執行期重建
                roles.setdefault(ai, name)
            if "indices" in prim:
                roles.setdefault(prim["indices"], "indices")
    for skin in j.get("skins", []):
        if "inverseBindMatrices" in skin:
            roles.setdefault(skin["inverseBindMatrices"], "ibm")
    for anim in j.get("animations", []):
        for s in anim.get("samplers", []):
            roles.setdefault(s["input"], "anim:time")
            roles.setdefault(s["output"], "anim:out")

    # ---------- 2. 移除 NORMAL 屬性引用 ----------
    for mesh in j.get("meshes", []):
        for prim in mesh["primitives"]:
            prim.get("attributes", {}).pop("NORMAL", None)

    # ---------- 3. 逐 accessor 轉換 ----------
    used = sorted(roles)
    converted = {}
    meta = {}
    for ai in used:
        a, rows = read_accessor(j, binc, ai)
        role = roles[ai]
        ctype = a["componentType"]
        atype = a["type"]
        n = NCOMP[atype]
        normalized = bool(a.get("normalized"))
        new_ctype = ctype
        data = None

        if role == "WEIGHTS_0" and ctype == 5126:
            # 每一列歸一化到 0..255，最大分量吸收捨入誤差，和恰為 255
            out = []
            for r in rows:
                v = [max(0.0, float(x)) for x in r[:4]]
                s = sum(v) or 1.0
                v = [x / s for x in v]
                ints = [int(round(x * 255)) for x in v]
                diff = 255 - sum(ints)
                if diff:
                    k = max(range(4), key=lambda i: ints[i])
                    ints[k] += diff
                out.append(tuple(ints))
            data = pack_rows(out, "B", 4)
            new_ctype, normalized = 5121, True

        elif role == "JOINTS_0" and ctype == 5123:
            mx = max((max(r) for r in rows), default=0)
            if mx < 256:
                data = pack_rows(rows, "B", 4)
                new_ctype = 5121

        elif role == "COLOR_0" and ctype == 5126:
            out = []
            for r in rows:
                out.append(tuple(max(0, min(255, int(round(float(x) * 255)))) for x in r))
            data = pack_rows(out, "B", n)
            new_ctype, normalized = 5121, True

        elif role == "indices" and ctype == 5125:
            mx = max((r[0] for r in rows), default=0)
            if mx < 65535:
                data = pack_rows(rows, "H", 1)
                new_ctype = 5123

        if data is None:
            fmt, size = COMP[ctype]
            data = pack_rows(rows, fmt, n)

        converted[ai] = data
        meta[ai] = {
            "componentType": new_ctype,
            "normalized": normalized,
            "type": atype,
            "count": a["count"],
            # POSITION 的 min/max 必須保留；轉型後的其他 min/max 已無意義，一律不寫
            "min": a.get("min") if role == "POSITION" else None,
            "max": a.get("max") if role == "POSITION" else None,
            "role": role,
        }

    # ---------- 4. 重建 buffer ----------
    out_bin = bytearray()
    out_views, out_acc = [], []
    acc_map = {}
    for ai in used:
        data = converted[ai]
        while len(out_bin) % 4:
            out_bin.append(0)
        m = meta[ai]
        view = {"buffer": 0, "byteOffset": len(out_bin), "byteLength": len(data)}
        orig_bv = j["bufferViews"][j["accessors"][ai]["bufferView"]]
        if orig_bv.get("target"):
            view["target"] = orig_bv["target"]
        out_views.append(view)
        out_bin.extend(data)
        acc = {"bufferView": len(out_views) - 1, "componentType": m["componentType"],
               "count": m["count"], "type": m["type"]}
        if m["normalized"]:
            acc["normalized"] = True
        if m["min"] is not None:
            acc["min"], acc["max"] = m["min"], m["max"]
        acc_map[ai] = len(out_acc)
        out_acc.append(acc)

    # 重新映射引用
    for mesh in j.get("meshes", []):
        for prim in mesh["primitives"]:
            for k, v in list(prim.get("attributes", {}).items()):
                prim["attributes"][k] = acc_map[v]
            if "indices" in prim:
                prim["indices"] = acc_map[prim["indices"]]
    for skin in j.get("skins", []):
        if "inverseBindMatrices" in skin:
            skin["inverseBindMatrices"] = acc_map[skin["inverseBindMatrices"]]
    for anim in j.get("animations", []):
        for s in anim.get("samplers", []):
            s["input"] = acc_map[s["input"]]
            s["output"] = acc_map[s["output"]]

    # 清掉 Polyfork 寫在 node 上的參數快照（extras），能省下幾十 KB JSON
    for node in j.get("nodes", []):
        if "extras" in node:
            node.pop("extras", None)

    while len(out_bin) % 4:
        out_bin.append(0)
    j["buffers"] = [{"byteLength": len(out_bin)}]
    j["bufferViews"] = out_views
    j["accessors"] = out_acc
    return j, bytes(out_bin)


def write_glb(path, j, binc):
    jb = json.dumps(j, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    while len(jb) % 4:
        jb += b" "
    bb = bytearray(binc)
    while len(bb) % 4:
        bb.append(0)
    total = 12 + 8 + len(jb) + 8 + len(bb)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", GLB_MAGIC, 2, total))
        f.write(struct.pack("<II", len(jb), CHUNK_JSON))
        f.write(jb)
        f.write(struct.pack("<II", len(bb), CHUNK_BIN))
        f.write(bytes(bb))


def main():
    if len(sys.argv) != 3:
        print("usage: glb_slim.py <in.glb> <out.glb>")
        return 2
    src, dst = sys.argv[1], sys.argv[2]
    j, binc = load_glb(src)
    oj, ob = slim(j, binc)
    write_glb(dst, oj, ob)
    print("%s -> %s : %d -> %d bytes (json %d, bin %d)" % (
        src, dst, len(binc), len(ob),
        len(json.dumps(oj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")), len(ob)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
