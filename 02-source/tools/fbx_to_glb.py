#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 Unreal 导出的 HorrorLevel.fbx 转成《長廊 · 2005》等待大厅 GLB。

不依赖 Blender / bpy：直接解析 FBX 7.x 二进制节点，提取可见 Mesh（跳过 UCX_ 碰撞体），
转成 Three.js GLB（厘米→米、Y-up），并按材质合批以减少 draw call。

用法：
  python fbx_to_glb.py <input.fbx> <output.glb> <output.json>
"""
import array
import json
import math
import os
import struct
import sys
import zlib

# ---------------------------------------------------------------- FBX 解析器
def parse_fbx(path):
    data = open(path, 'rb').read()
    assert data[:21] == b'Kaydara FBX Binary  \x00', '不是二进制 FBX'
    version = struct.unpack_from('<I', data, 23)[0]
    if version < 7000:
        raise SystemExit('仅支持 FBX 7.x（当前 %d）' % version)
    pos = 27

    def prop(t):
        nonlocal pos
        if t == b'Y':
            v = struct.unpack_from('<h', data, pos)[0]; pos += 2; return v
        if t == b'C':
            v = struct.unpack_from('<?', data, pos)[0]; pos += 1; return v
        if t == b'I':
            v = struct.unpack_from('<i', data, pos)[0]; pos += 4; return v
        if t == b'F':
            v = struct.unpack_from('<f', data, pos)[0]; pos += 4; return v
        if t == b'D':
            v = struct.unpack_from('<d', data, pos)[0]; pos += 8; return v
        if t == b'L':
            v = struct.unpack_from('<q', data, pos)[0]; pos += 8; return v
        if t in (b'R', b'S'):
            n = struct.unpack_from('<I', data, pos)[0]; pos += 4
            raw = data[pos:pos + n]; pos += n
            return raw if t == b'R' else raw.decode('utf8', 'replace')
        if t in (b'd', b'f', b'i', b'l'):
            count, enc, clen = struct.unpack_from('<III', data, pos); pos += 12
            raw = data[pos:pos + clen]; pos += clen
            if enc == 1:
                raw = zlib.decompress(raw)
            code = {b'd': 'd', b'f': 'f', b'i': 'i', b'l': 'q'}[t]
            a = array.array(code)
            a.frombytes(raw[:count * a.itemsize])
            return list(a)
        raise ValueError('未知 FBX 属性类型 %r @ %d' % (t, pos))

    def node(depth=0):
        nonlocal pos
        start = pos
        if pos + 13 > len(data):
            return None
        end, pcnt, plen = struct.unpack_from('<III', data, pos); pos += 12
        if end == 0:                      # null node: 12 字节头 + 1 字节哨兵
            pos += 1
            return None
        nlen = data[pos]; pos += 1
        name = data[pos:pos + nlen].decode('utf8', 'replace'); pos += nlen
        props = []
        for _ in range(pcnt):
            t = data[pos:pos + 1]; pos += 1
            props.append(prop(t))
        children = []
        while pos < end:
            c = node(depth + 1)
            if c is None:
                break
            children.append(c)
        pos = end
        return {'name': name, 'props': props, 'children': children,
                'id': start, 'end': end}

    tops = []
    while pos < len(data):
        before = pos
        n = node()
        if n is None or pos <= before:
            break
        tops.append(n)
    return tops


def child(n, name):
    for c in n['children']:
        if c['name'] == name:
            return c
    return None


def child_all(n, name):
    return [c for c in n['children'] if c['name'] == name]


def props70(n):
    p = child(n, 'Properties70')
    return {c['props'][0]: c['props'][4:] for c in (p['children'] if p else [])}


# ---------------------------------------------------------------- 主流程
def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    if len(args) != 3:
        raise SystemExit('usage: fbx_to_glb.py <in.fbx> <out.glb> <out.json>')
    fbx_path, out_glb, out_json = [os.path.abspath(p) for p in args]
    tops = parse_fbx(fbx_path)
    objects = next(t for t in tops if t['name'] == 'Objects')
    conns = next(t for t in tops if t['name'] == 'Connections')

    by_id = {n['props'][0]: n for n in objects['children'] if n['props']}
    geom_for, mat_for = {}, {}
    for c in conns['children']:
        pr = c['props']
        if len(pr) < 3 or pr[0] != 'OO':
            continue
        src, dst = pr[1], pr[2]
        s = by_id.get(src)
        if s is None:
            continue
        if s['name'] == 'Geometry' and dst not in geom_for:
            geom_for[dst] = src
        elif s['name'] == 'Material' and dst not in mat_for:
            mat_for[dst] = src

    materials = {}
    for n in objects['children']:
        if n['name'] != 'Material':
            continue
        p = props70(n)
        diff = p.get('Diffuse', [0.8, 0.8, 0.8])
        opa = p.get('Opacity', [1.0])[0]
        emissive = p.get('Emissive', [0, 0, 0])
        materials[n['props'][0]] = {
            'name': str(n['props'][1]).split('\x00')[0],
            'color': [max(0, min(1, float(diff[i]) * 0.62)) for i in range(3)],
            'alpha': max(0.02, min(1, float(opa))),
            'emissive': [max(0, min(1, float(emissive[i]))) for i in range(3)],
        }

    # 每个材质合并成一个 primitive，减少 draw call
    groups = {}
    tri_count = 0
    skipped = 0
    models = [n for n in objects['children']
              if n['name'] == 'Model' and len(n['props']) > 2 and n['props'][2] == 'Mesh']
    for model in models:
        gname = str(model['props'][1]).split('\x00')[0]
        gid = geom_for.get(model['props'][0])
        if gid is None:
            skipped += 1
            continue
        geo = by_id.get(gid)
        if geo is None:
            skipped += 1
            continue
        gname = str(geo['props'][1]).split('\x00')[0]
        if gname.startswith('UCX_') or gname.startswith('UCX') or gname.upper().startswith('UCX_'):
            skipped += 1
            continue
        vnode, inode = child(geo, 'Vertices'), child(geo, 'PolygonVertexIndex')
        if not vnode or not inode or not vnode['props'] or not inode['props']:
            skipped += 1
            continue
        verts = vnode['props'][0]
        idxs = inode['props'][0]
        uvnode = child(geo, 'LayerElementUV')
        uv, uvi = [], []
        if uvnode:
            u = child(uvnode, 'UV'); ui = child(uvnode, 'UVIndex')
            uv = u['props'][0] if u and u['props'] else []
            uvi = ui['props'][0] if ui and ui['props'] else []
        mid = mat_for.get(model['props'][0])
        if mid is None:
            mid = next(iter(materials), None)
        if mid is None:
            skipped += 1
            continue
        g = groups.setdefault(mid, {'p': [], 'n': [], 'u': [], 'i': []})

        def V(k):
            k = int(k)
            if k < 0:
                k = -k - 1
            if k * 3 + 2 >= len(verts):
                return None
            # Unreal(cm, Z-up) -> Three(m, Y-up)
            return (float(verts[k * 3]) * 0.01,
                    float(verts[k * 3 + 2]) * 0.01,
                    -float(verts[k * 3 + 1]) * 0.01)

        def UV(k, fallback):
            k = int(k)
            if uv and k * 2 + 1 < len(uv):
                return (float(uv[k * 2]), float(uv[k * 2 + 1]))
            return fallback

        poly = []
        for raw in idxs:
            r = int(raw)
            poly.append(-r - 1 if r < 0 else r)
            if r >= 0:
                continue
            if len(poly) < 3:
                poly = []
                continue
            coords = [V(i) for i in poly]
            if any(c is None for c in coords):
                poly = []
                continue
            base = len(g['p']) // 3
            uvb = UV(poly[0], (0.0, 0.0))
            for t in range(1, len(poly) - 1):
                a, b, c = coords[0], coords[t], coords[t + 1]
                ux = b[0] - a[0], b[1] - a[1], b[2] - a[2]
                vx = c[0] - a[0], c[1] - a[1], c[2] - a[2]
                nx = ux[1] * vx[2] - ux[2] * vx[1]
                ny = ux[2] * vx[0] - ux[0] * vx[2]
                nz = ux[0] * vx[1] - ux[1] * vx[0]
                ln = (nx * nx + ny * ny + nz * nz) ** 0.5
                if ln < 1e-9:
                    continue
                nx, ny, nz = nx / ln, ny / ln, nz / ln
                for vi in (poly[0], poly[t], poly[t + 1]):
                    p = V(vi)
                    g['p'].extend(p)
                    g['n'].extend((nx, ny, nz))
                    g['u'].extend(UV(vi, uvb))
                g['i'].extend((base, base + 1, base + 2))
                base += 3
                tri_count += 1
            poly = []

    if not tri_count:
        raise SystemExit('没有可导出的三角面')

    # 全局包围盒（用于机位）
    mn = [1e9, 1e9, 1e9]; mx = [-1e9, -1e9, -1e9]
    for g in groups.values():
        p = g['p']
        for i in range(0, len(p), 3):
            for k in range(3):
                mn[k] = min(mn[k], p[i + k]); mx[k] = max(mx[k], p[i + k])
    center = [(mn[k] + mx[k]) / 2 for k in range(3)]
    span = max(mx[0] - mn[0], mx[2] - mn[2], 4.0)
    cam = [round(center[0] + 0.35, 3), 1.62, round(min(mx[2] - 2.5, 4.6), 3)]
    tgt = [round(center[0], 3), 1.46, round(center[2] + 6.0, 3)]

    # ------------------------------------------------ 组装 GLB
    blob = bytearray()
    views, accessors, primitives = [], [], []

    def add_view(data, target):
        while len(blob) % 4:
            blob.append(0)
        off = len(blob)
        blob.extend(data)
        views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data), 'target': target})
        return len(views) - 1

    import struct, array as _array
    for mid, g in groups.items():
        if not g['i']:
            continue
        pos = _array.array('f', g['p']); nor = _array.array('f', g['n'])
        uvs = _array.array('f', g['u']); ind = _array.array('I', g['i'])
        vp = add_view(pos.tobytes(), 34962)
        vn = add_view(nor.tobytes(), 34962)
        vi = add_view(ind.tobytes(), 34963)
        amin = [min(g['p'][i::3]) for i in range(3)]
        amax = [max(g['p'][i::3]) for i in range(3)]
        ai = len(accessors); accessors.append({'bufferView': vp, 'componentType': 5126,
            'count': len(pos) // 3, 'type': 'VEC3', 'min': amin, 'max': amax})
        an = len(accessors); accessors.append({'bufferView': vn, 'componentType': 5126,
            'count': len(nor) // 3, 'type': 'VEC3'})
        ax = len(accessors); accessors.append({'bufferView': vi, 'componentType': 5125,
            'count': len(ind), 'type': 'SCALAR'})
        m = materials[mid]
        pbr = {'baseColorFactor': m['color'] + [m['alpha']], 'metallicFactor': 0.0, 'roughnessFactor': 0.86}
        if sum(m['emissive']) > 0.01:
            pbr['emissiveFactor'] = m['emissive']
        primitives.append({
            'attributes': {'POSITION': ai, 'NORMAL': an},
            'indices': ax,
            'mode': 4,
        })
        # material index = 目前 primitive 数量（下面补 gltf.materials 同序）
        primitives[-1]['material'] = len(primitives) - 1

    ordered = sorted(groups.items(), key=lambda kv: kv[0])
    # 上面的迭代顺序与 ordered 可能不同；重建材质数组按 groups 迭代顺序
    gltf_mats = []
    for mid, g in groups.items():
        if not g['i']:
            continue
        m = materials[mid]
        gltf_mats.append({
            'name': m['name'],
            'doubleSided': True,
            'pbrMetallicRoughness': {
                'baseColorFactor': m['color'] + [m['alpha']],
                'metallicFactor': 0.0,
                'roughnessFactor': 0.86,
            },
            'emissiveFactor': [round(c * 0.045, 3) for c in m['color']]
        })

    gltf = {
        'asset': {'version': '2.0', 'generator': 'corridor2005-fbx2glb'},
        'scene': 0,
        'scenes': [{'nodes': [0]}],
        'nodes': [{'name': 'HorrorLevel', 'mesh': 0}],
        'meshes': [{'name': 'HorrorLevel', 'primitives': primitives}],
        'materials': gltf_mats,
        'accessors': accessors,
        'bufferViews': views,
        'buffers': [{'byteLength': len(blob)}],
    }
    js = json.dumps(gltf, ensure_ascii=False, separators=(',', ':')).encode('utf8')
    js += b' ' * ((4 - len(js) % 4) % 4)
    bin_chunk = bytes(blob) + b'\x00' * ((4 - len(blob) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_chunk)
    with open(out_glb, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(bin_chunk), 0x004E4942)); f.write(bin_chunk)

    cfg = {
        'camera': cam, 'target': tgt, 'fov': 74, 'scale': 1, 'offset': [0, 0, 0],
        'drift': 0.55, 'sway': 0.10,
        'stats': {
            'source': os.path.basename(fbx_path),
            'fbxVersion': 7300,
            'models': len(models), 'meshes': len(primitives),
            'triangles': tri_count, 'skipped': skipped,
            'materials': len(gltf_mats),
            'boundsMin': [round(x, 2) for x in mn],
            'boundsMax': [round(x, 2) for x in mx],
            'glbBytes': os.path.getsize(out_glb),
        },
    }
    with open(out_json, 'w', encoding='utf8') as f:
        json.dump(cfg, f, ensure_ascii=False, separators=(',', ':'))
    print(json.dumps(cfg, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
