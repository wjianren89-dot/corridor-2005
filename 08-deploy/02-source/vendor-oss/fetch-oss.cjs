'use strict';
/*
 * 取回联机版借鉴的开源源码，落盘到 02-source/vendor-oss/ 以便审计与复现。
 * 只用 curl + tar + Node 内置模块，不装任何 npm 包。
 *
 * 用法： node 02-source/vendor-oss/fetch-oss.cjs
 *
 * 走 codeload 整仓 tarball：一次请求拿到源码 + LICENSE + README，
 * 且不受 api.github.com 未认证 60 次/小时的限流影响。
 * Windows 注意：GNU tar 会把 "C:/..." 当成 host:path，所以所有 tar 参数
 * 都用不含盘符的相对路径并指定 cwd。
 *
 * 仓库清单（star / 许可证 / pushed_at 均经 2026-12-09 api.github.com 实取核对）：
 *   geckosio/snapshot-interpolation  318  BSD-3-Clause  2025-02-22
 *   Awaneesh03/pacify                  0  MIT            2026-09-25
 *   dani685322/Unknown-Hotel           1  MIT            2026-12-04
 *   ammaarreshi/argon-games            —  —              The Corridor 风格参考
 *
 * 这些文件只是「借鉴来源」，不直接参与构建。真正内联进产物的实现在
 * 02-source/maze-interp.js（按 BSD-3 保留版权声明的精简重写）、
 * 07-server/maze-net/maze-sim.js（按 MIT 借鉴的 tick / 感知结构）、
 * 02-source/game-maze-online.js（The Corridor 的 VHS / 光锥 / 碎片解谜改写）。
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const OUT = __dirname;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mzoss-'));

const REPOS = [
  {
    name: 'snapshot-interpolation', slug: 'geckosio/snapshot-interpolation',
    want: [
      'src/vault.ts', 'src/lerp.ts', 'src/slerp.ts', 'src/snapshot-interpolation.ts',
      'src/types.ts', 'bundle/snapshot-interpolation.js', 'LICENSE', 'README.md',
    ],
  },
  {
    name: 'pacify', slug: 'Awaneesh03/pacify',
    want: ['server/gameLoop.ts', 'shared/movement.ts', 'LICENSE', 'README.md'],
  },
  {
    name: 'Unknown-Hotel', slug: 'dani685322/Unknown-Hotel',
    want: ['src/entities/EntityManager.js', 'server/index.js', 'LICENSE', 'README.md'],
  },
  {
    // The Corridor：用户指定的风格参考。整目录收下（<2MB），便于逐项核对实现。
    name: 'argon-games', slug: 'ammaarreshi/argon-games', dir: 'the-corridor',
    want: null,
  },
];

function run(cmd, args) {
  return execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, cwd: TMP });
}

function tryBranches(slug) {
  for (const br of ['main', 'master']) {
    const file = slug.split('/')[1] + '-' + br + '.tar.gz';
    const url = `https://codeload.github.com/${slug}/tar.gz/refs/heads/${br}`;
    try {
      execFileSync('curl', ['-sS', '-m', '60', '-L', '-o', file, url], { cwd: TMP, stdio: 'pipe' });
      if (fs.existsSync(path.join(TMP, file)) && fs.statSync(path.join(TMP, file)).size > 1000) {
        run('tar', ['-tzf', file]);   // 校验是真 tarball
        return { file, br, url };
      }
    } catch (e) { /* 换分支重试 */ }
  }
  return null;
}

function walk(dir, base, acc) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, base, acc);
    else if (ent.isFile()) acc.push({ abs: p, rel: path.relative(base, p).replace(/\\/g, '/') });
  }
  return acc;
}

const report = [];
for (const repo of REPOS) {
  const got = tryBranches(repo.slug);
  if (!got) { report.push({ repo: repo.name, ok: false, error: 'tarball unavailable' }); continue; }
  const exDir = repo.name + '-src';
  fs.mkdirSync(path.join(TMP, exDir), { recursive: true });
  try { run('tar', ['-xzf', got.file, '-C', exDir]); } catch (e) {
    report.push({ repo: repo.name, ok: false, error: 'untar failed' }); continue;
  }
  const top = fs.readdirSync(path.join(TMP, exDir))[0];
  const root = path.join(TMP, exDir, top);

  let items;
  if (repo.want) {
    items = repo.want.map(rel => ({ rel, abs: path.join(root, rel) }));
  } else {
    const dir = path.join(root, repo.dir);
    items = fs.existsSync(dir) ? walk(dir, root, []) : [];
    // 顺手收 README / LICENSE（若存在）
    for (const f of ['README.md', 'LICENSE']) {
      const p = path.join(root, f);
      if (fs.existsSync(p)) items.push({ rel: f, abs: p });
    }
  }

  const files = [];
  let total = 0;
  for (const it of items) {
    if (!fs.existsSync(it.abs)) { files.push({ file: it.rel, ok: false }); continue; }
    const buf = fs.readFileSync(it.abs);
    if (total + buf.length > 4 * 1024 * 1024) continue;  // 防大仓
    total += buf.length;
    const dst = path.join(OUT, repo.name, it.rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, buf);
    files.push({ file: it.rel, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16) });
  }
  report.push({
    repo: repo.name, slug: repo.slug, branch: got.br, url: got.url,
    tarballSha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(TMP, got.file))).digest('hex'),
    copied: files.filter(f => f.ok !== false).length, bytes: total, files,
  });
}

fs.writeFileSync(path.join(OUT, 'fetch-report.json'), JSON.stringify({
  fetchedAt: new Date().toISOString(), source: 'https://codeload.github.com', repos: report,
}, null, 2));

for (const r of report) {
  console.log((r.ok === false ? 'MISS' : 'OK  ') + '  ' + r.repo + '  ' + (r.branch || r.error || '') +
    (r.copied !== undefined ? '  ' + r.copied + ' files / ' + r.bytes + 'B' : ''));
  if (r.ok === false) continue;
  for (const f of r.files || []) {
    if (f.ok === false) console.log('       missing  ' + f.file);
    else if (r.copied === undefined || r.repo !== 'argon-games') console.log('       ' + f.bytes + 'B  ' + f.file);
  }
}
