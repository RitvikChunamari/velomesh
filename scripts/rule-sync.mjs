#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const RULE_TARGETS = Object.freeze([
  'CLAUDE.md', '.cursorrules', 'AGENTS.md',
  '.github/copilot-instructions.md', '.agent/rules/velomesh.md'
]);
export const RULE_SPEC = '.velomesh/rules.spec.md';
export const RULE_LOCK = '.velomesh/rules.lock.json';
const START = '<!-- VELOMESH:START -->';
const END = '<!-- VELOMESH:END -->';
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function safePath(root, relative) {
  const parts = relative.split('/');
  let current = root;
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]);
    let st;
    try { st = fs.lstatSync(current); } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    if (st.isSymbolicLink() || (i < parts.length - 1 ? !st.isDirectory() : !st.isFile())) {
      fail('RULE_UNSAFE_PATH', `${relative}: symlink or non-regular path component: ${path.relative(root, current)}`);
    }
  }
  return current;
}

function decodeBody(bytes, source) {
  const text = bytes.toString('utf8');
  if (!Buffer.from(text).equals(bytes) || /<!--\s*VELOMESH\b/i.test(text)) {
    fail('RULE_SPEC_INVALID', `${source}: rule content must be valid UTF8 without reserved VELOMESH markers`);
  }
  return text;
}

function parseBlock(before, target) {
  // latin1 keeps string offsets identical to byte offsets, including non-UTF8 user text.
  const raw = before?.toString('latin1') || '';
  const bomLength = raw.startsWith('\xef\xbb\xbf') ? 3 : 0;
  const text = raw.slice(bomLength);
  const tokens = [...text.matchAll(/<!--\s*VELOMESH\b/gi)];
  if (!tokens.length) return { start: -1, end: -1, managed: null };
  const starts = [...text.matchAll(/^<!-- VELOMESH:START -->\r?\n/gm)];
  const ends = [...text.matchAll(/^<!-- VELOMESH:END -->(?=\r?\n|$)/gm)];
  if (tokens.length !== 2 || starts.length !== 1 || ends.length !== 1 || starts[0].index >= ends[0].index) {
    fail('RULE_MARKERS', `${target}: malformed, duplicate, or out-of-order VELOMESH markers; expected one standalone START/END pair`);
  }
  const start = starts[0].index + bomLength, end = ends[0].index + bomLength;
  return { start, end, managed: decodeBody(before.subarray(start + starts[0][0].length, end), target) };
}

function sections(text) {
  const result = new Map();
  const seen = new Map();
  let key = '(preamble)';
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) || []) {
    if (/^#{1,6} /.test(line)) {
      const heading = line.replace(/\r?\n$/, '');
      const count = (seen.get(heading) || 0) + 1;
      seen.set(heading, count);
      key = count === 1 ? heading : `${heading} [${count}]`;
    }
    result.set(key, (result.get(key) || '') + line);
  }
  return result;
}

// Full section hunks retain exact before/after strings; no abbreviated/confusing diffs.
function sectionDiffs(before, after, source) {
  const a = sections(before), b = sections(after);
  const changes = [...new Set([...a.keys(), ...b.keys()])].filter((key) => a.get(key) !== b.get(key))
    .map((section) => ({ section, oldText: a.get(section) || '', newText: b.get(section) || '' }));
  if (JSON.stringify([...a.keys()]) !== JSON.stringify([...b.keys()]) && before !== after) {
    changes.push({ section: '(section order)', oldText: before, newText: after });
  }
  return changes.map(({ section, oldText, newText }) => {
    const lines = (text, prefix) => (text.match(/[^\n]*\n|[^\n]+$/g) || []).map((line) => prefix + line).join('');
    return { path: source, section, before: oldText, after: newText,
      diff: `--- baseline/${source}\n+++ ${source}\n@@ ${section} @@\n${lines(oldText, '-')}${lines(newText, '+')}` };
  });
}

/**
 * Synchronous, stdlib-only bidirectional sync; read-only unless apply=true.
 * Returns {ok,status:'clean'|'drift'|'applied',changedFiles,sha256}.
 * Throws errors with .code; RULE_CONFLICT includes .diffs containing exact
 * {path,section,before,after,diff} records. Different edits fail conservatively,
 * even in disjoint sections; identical edits converge. The checksum detects
 * accidental corruption, not authorship. Missing blocks are restored, not votes
 * to delete rules. Spec bodies gain a terminal LF when needed for valid markers.
 * All paths are preflighted; writes replace files atomically, lock last. A crash
 * can interrupt the multi-file batch (rerun to converge); no project code runs.
 */
export function syncRules({ repoPath = process.cwd(), check = false, apply = false, initialRules = null } = {}) {
  if (typeof repoPath !== 'string' || !repoPath || typeof check !== 'boolean' || typeof apply !== 'boolean' || (check && apply)) {
    fail('RULE_ARGUMENT', 'repoPath must be a nonempty string; check/apply must be booleans and mutually exclusive');
  }
  const root = fs.realpathSync(repoPath);
  for (const relative of [RULE_SPEC, RULE_LOCK, ...RULE_TARGETS]) safePath(root, relative);
  let body = fs.existsSync(path.join(root, RULE_SPEC)) ? decodeBody(fs.readFileSync(path.join(root, RULE_SPEC)), RULE_SPEC) : null;
  const originalBody = body;
  const baselinePath = path.join(root, RULE_LOCK);
  let savedLock = null;
  if (fs.existsSync(baselinePath)) {
    try { savedLock = JSON.parse(fs.readFileSync(baselinePath, 'utf8')); }
    catch { fail('RULE_LOCK_INVALID', `${RULE_LOCK}: invalid JSON`); }
    if (!savedLock || savedLock.version !== 1 || savedLock.algorithm !== 'sha256' ||
      typeof savedLock.baseline !== 'string' || savedLock.sha256 !== sha256(savedLock.baseline)) {
      fail('RULE_LOCK_INVALID', `${RULE_LOCK}: invalid schema or SHA256 baseline checksum`);
    }
  }
  if (savedLock && body === null) fail('RULE_SOURCE_MISSING', `${RULE_SPEC}: missing canonical spec; restore it before syncing`);
  const baseline = savedLock ? savedLock.baseline : '';
  const states = RULE_TARGETS.map((target) => {
    const dest = path.join(root, target);
    const before = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
    return { target, before, ...parseBlock(before, target) };
  });
  const edits = [{ path: RULE_SPEC, body }, ...states.map((s) => ({ path: s.target, body: s.managed }))]
    .filter((s) => s.body !== null && (!savedLock || s.body !== baseline));
  if (!savedLock && !edits.length && typeof initialRules === 'string') edits.push({ path: RULE_SPEC, body: decodeBody(Buffer.from(initialRules), RULE_SPEC) });
  if (!savedLock && !edits.length) fail('RULE_SOURCE_MISSING', `Initialize ${RULE_SPEC} from existing rule_body content, or supply an existing managed block`);
  if (new Set(edits.map((s) => s.body)).size > 1) {
    const diffs = edits.flatMap((s) => sectionDiffs(baseline, s.body, s.path));
    const error = new Error(`Rule sync conflict: divergent edits; resolve the sections before applying.\n${diffs.map((d) => d.diff).join('\n')}`);
    error.code = 'RULE_CONFLICT';
    error.diffs = diffs;
    throw error;
  }
  if (edits.length) body = edits[0].body;
  if (body && !body.endsWith('\n')) body += '\n';
  const plan = [];
  if (body !== originalBody) plan.push({ path: RULE_SPEC, after: Buffer.from(body) });
  for (const { target, before, start, end } of states) {
    const managed = Buffer.from(`${START}\n${body}${END}`);
    const after = start >= 0 && end > start
      ? Buffer.concat([before.subarray(0, start), managed, before.subarray(end + END.length)])
      : Buffer.concat([before || Buffer.alloc(0), Buffer.from(before?.length ? '\n\n' : ''), managed, Buffer.from('\n')]);
    if (!before?.equals(after)) plan.push({ path: target, after });
  }
  const lock = JSON.stringify({ version: 1, algorithm: 'sha256', sha256: sha256(body), baseline: body }, null, 2) + '\n';
  const lockPath = path.join(root, RULE_LOCK);
  if (!fs.existsSync(lockPath) || fs.readFileSync(lockPath, 'utf8') !== lock) plan.push({ path: RULE_LOCK, after: Buffer.from(lock) });
  const diffs = plan.flatMap(item => {
    const before = fs.existsSync(path.join(root, item.path)) ? fs.readFileSync(path.join(root, item.path), 'utf8') : '';
    return sectionDiffs(before, item.after.toString('utf8'), item.path);
  });
  if (apply) for (const item of plan) {
    const dest = safePath(root, item.path);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const mode = fs.existsSync(dest) ? fs.statSync(dest).mode & 0o777 : 0o644;
    const tmp = `${dest}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
    try {
      fs.writeFileSync(tmp, item.after, { flag: 'wx', mode });
      fs.chmodSync(tmp, mode);
      safePath(root, item.path);
      fs.renameSync(tmp, dest);
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    }
  }
  return { ok: apply || !plan.length, status: plan.length ? (apply ? 'applied' : 'drift') : 'clean', changedFiles: plan.map((item) => item.path), sha256: sha256(body), diffs };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const options = {};
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--check') options.check = true;
      else if (args[i] === '--apply') options.apply = true;
      else if (args[i] === '--repo' && args[i + 1] && !args[i + 1].startsWith('--')) options.repoPath = args[++i];
      else fail('RULE_ARGUMENT', 'Usage: node scripts/rule-sync.mjs [--check | --apply] [--repo PATH]');
    }
    const result = syncRules(options);
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    process.exitCode = result.ok ? 0 : 1;
  } catch (error) {
    process.stdout.write(JSON.stringify({ ok: false, status: 'error', code: error.code || 'RULE_ERROR', error: error.message, diffs: error.diffs || [] }, null, 2) + '\n');
    process.exitCode = 2;
  }
}
