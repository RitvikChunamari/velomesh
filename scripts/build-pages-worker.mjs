import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.ico': 'image/x-icon' };
const digest = value => createHash('sha256').update(value).digest('hex');

/** Build only; deployment remains an explicitly authorized external action. */
export function buildPagesWorker({ repoPath = process.cwd(), commit } = {}) {
  if (!/^[a-f0-9]{40}$/.test(commit || '')) throw new Error('An exact 40-character commit SHA is required');
  const git = args => execFileSync('git', args, { cwd: repoPath, maxBuffer: 32 * 1024 * 1024 });
  git(['cat-file', '-e', `${commit}^{commit}`]);
  const entries = git(['ls-tree', '-r', '-z', commit, '--', 'web/']).toString('utf8').split('\0').filter(Boolean);
  const manifest = {};
  for (const entry of entries) {
    const match = entry.match(/^(\d+) blob ([a-f0-9]+)\t(web\/.*)$/);
    if (!match) throw new Error('Unexpected public asset tree entry');
    const [, mode, objectId, file] = match;
    if (!['100644', '100755'].includes(mode)) throw new Error('Public symlinks are not supported');
    const assetPath = file.slice(3);
    if (path.posix.basename(file).startsWith('_')) continue; // Pages controls live in preserved Worker logic.
    const ct = TYPES[path.posix.extname(file).toLowerCase()];
    if (!ct || /(?:^|\/)(?:\.|.*(?:secret|credential|private[_-]?key))/i.test(assetPath)) throw new Error(`Unexpected public asset: ${assetPath}`);
    const bytes = git(['cat-file', 'blob', objectId]);
    manifest[assetPath] = { sha256: digest(bytes), ct, size: bytes.length };
  }
  if (!manifest['/index.html']) throw new Error('Public index.html is required');
  const template = fs.readFileSync(new URL('./pages-worker.template.mjs', import.meta.url), 'utf8');
  const worker = template.replace('"__VELOMESH_COMMIT__"', JSON.stringify(commit)).replace('/*__VELOMESH_MANIFEST__*/{}', JSON.stringify(manifest));
  if (worker.includes('__VELOMESH_')) throw new Error('Unresolved Worker template token');
  return { commit, manifest, worker, sha256: digest(worker) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2 || args[0] !== '--commit') throw new Error('Usage: node scripts/build-pages-worker.mjs --commit EXACT_SHA > worker.mjs');
    process.stdout.write(buildPagesWorker({ commit: args[1] }).worker);
  } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
