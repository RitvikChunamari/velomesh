import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const moduleUrl = new URL('../scripts/rule-sync.mjs', import.meta.url);
const SPEC = '.velomesh/rules.spec.md';
const LOCK = '.velomesh/rules.lock.json';
const TARGETS = ['CLAUDE.md', '.cursorrules', 'AGENTS.md', '.github/copilot-instructions.md', '.agent/rules/velomesh.md'];
const START = '<!-- VELOMESH:START -->';
const END = '<!-- VELOMESH:END -->';
const BODY = '# Routing\nUse existing skills.\n## Safety\nKeep user files.\n';
const hash = (value) => createHash('sha256').update(value).digest('hex');
function put(repo, rel, value) {
  fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
  fs.writeFileSync(path.join(repo, rel), value);
}
function fixture(t, body = BODY) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'velomesh-rule-test-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  put(repo, SPEC, body);
  return repo;
}
const read = (repo, rel) => fs.readFileSync(path.join(repo, rel), 'utf8');
const block = (body) => `${START}\n${body}${END}\n`;
function snapshot(repo) {
  const files = {};
  function walk(dir, prefix = '') {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix + entry.name;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), rel + '/');
      else files[rel] = fs.readFileSync(path.join(dir, entry.name)).toString('base64');
    }
  }
  walk(repo);
  return files;
}

test('one edited harness flows back to canonical while preserving every outside byte', async (t) => {
  const { syncRules } = await import(moduleUrl);
  const repo = fixture(t);
  const prefix = Buffer.from([0xff, 0x00, 0x0d, 0x0a]);
  const suffix = Buffer.from('\r\n\r\nUser trailing spaces  \r\n');
  put(repo, 'CLAUDE.md', Buffer.concat([prefix, Buffer.from(block(BODY).trimEnd()), suffix]));
  put(repo, 'AGENTS.md', 'User file without final newline  ');
  syncRules({ repoPath: repo, apply: true });
  assert.ok(fs.readFileSync(path.join(repo, 'AGENTS.md')).subarray(0, Buffer.byteLength('User file without final newline  ')).equals(Buffer.from('User file without final newline  ')));
  const edited = BODY.replace('Keep user files.', 'Preserve local edits.');
  put(repo, 'CLAUDE.md', Buffer.concat([prefix, Buffer.from(block(edited).trimEnd()), suffix]));
  const before = snapshot(repo);
  assert.equal(syncRules({ repoPath: repo, check: true }).status, 'drift');
  assert.deepEqual(snapshot(repo), before);
  syncRules({ repoPath: repo, apply: true });
  assert.equal(read(repo, SPEC), edited);
  assert.deepEqual(fs.readFileSync(path.join(repo, 'CLAUDE.md')), Buffer.concat([prefix, Buffer.from(block(edited).trimEnd()), suffix]));
  for (const target of TARGETS) assert.ok(read(repo, target).includes(edited));
  assert.equal(syncRules({ repoPath: repo, check: true }).status, 'clean');
});

test('divergent edits fail with exact per-section diffs and zero writes', async (t) => {
  const { syncRules } = await import(moduleUrl);
  const repo = fixture(t);
  syncRules({ repoPath: repo, apply: true });
  put(repo, 'CLAUDE.md', block(BODY.replace('Keep user files.', 'Claude edit.')));
  put(repo, 'AGENTS.md', block(BODY.replace('Keep user files.', 'Codex edit.')));
  const before = snapshot(repo);
  for (const options of [{ check: true }, { apply: true }]) {
    assert.throws(() => syncRules({ repoPath: repo, ...options }), (error) => {
      assert.equal(error.code, 'RULE_CONFLICT');
      assert.match(error.message, /CLAUDE.md/);
      assert.match(error.message, /AGENTS.md/);
      assert.match(error.message, /-Keep user files\./);
      assert.match(error.message, /\+Claude edit\./);
      assert.match(error.message, /\+Codex edit\./);
      assert.equal(error.diffs.length, 2);
      assert.equal(error.diffs[0].section, '## Safety');
      assert.equal(error.diffs[0].before, '## Safety\nKeep user files.\n');
      assert.equal(error.diffs[0].after, '## Safety\nClaude edit.\n');
      return true;
    });
    assert.deepEqual(snapshot(repo), before);
  }
});

for (const malformed of [START, END, `${END}\n${START}\n`, block(BODY) + block(BODY),
  `${START}\n${START}\n${BODY}${END}\n`, '<!-- VELOMESH:START-->\n',
  `prefix ${START}\n${BODY}${END}\n`, `${START}\n${BODY}${END} suffix`, '<!-- VELOMESH:STOP -->\n']) {
  test(`rejects malformed or duplicate markers: ${JSON.stringify(malformed)}`, async (t) => {
    const { syncRules } = await import(moduleUrl);
    const repo = fixture(t);
    put(repo, '.agent/rules/velomesh.md', malformed);
    const before = snapshot(repo);
    for (const options of [{ check: true }, { apply: true }]) {
      assert.throws(() => syncRules({ repoPath: repo, ...options }), { code: 'RULE_MARKERS' });
      assert.deepEqual(snapshot(repo), before);
    }
  });
}

for (const rel of ['CLAUDE.md', '.github', '.agent/rules', '.velomesh', LOCK, SPEC]) {
  test(`rejects symlink components before any writes: ${rel}`, async (t) => {
    const { syncRules } = await import(moduleUrl);
    const repo = fixture(t);
    const outside = fixture(t);
    const destination = path.join(repo, rel);
    fs.rmSync(destination, { force: true, recursive: true });
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.symlinkSync(rel.endsWith('.md') || rel.endsWith('.json') ? path.join(outside, 'missing-file') : outside, destination);
    const externalBefore = snapshot(outside);
    for (const options of [{ check: true }, { apply: true }]) {
      assert.throws(() => syncRules({ repoPath: repo, ...options }), { code: 'RULE_UNSAFE_PATH' });
      assert.deepEqual(snapshot(outside), externalBefore);
      assert.equal(fs.existsSync(path.join(repo, 'AGENTS.md')), false);
    }
  });
}

for (const invalidLock of ['{', '{}', JSON.stringify({ version: 1, algorithm: 'sha256', baseline: BODY, sha256: '0'.repeat(64) })]) {
  test(`rejects invalid baseline lock without writes: ${invalidLock.slice(0, 30)}`, async (t) => {
    const { syncRules } = await import(moduleUrl);
    const repo = fixture(t);
    put(repo, LOCK, invalidLock);
    const before = snapshot(repo);
    assert.throws(() => syncRules({ repoPath: repo, apply: true }), { code: 'RULE_LOCK_INVALID' });
    assert.deepEqual(snapshot(repo), before);
  });
}

test('bootstrap adopts existing managed content, but never guesses among divergent initial sources', async (t) => {
  const { syncRules } = await import(moduleUrl);
  const repo = fixture(t);
  fs.unlinkSync(path.join(repo, SPEC));
  put(repo, 'CLAUDE.md', block(BODY));
  const before = snapshot(repo);
  assert.equal(syncRules({ repoPath: repo, check: true }).status, 'drift');
  assert.deepEqual(snapshot(repo), before);
  syncRules({ repoPath: repo, apply: true });
  assert.equal(read(repo, SPEC), BODY);
  const divergent = fixture(t);
  put(divergent, 'AGENTS.md', block('An incompatible original.\n'));
  const unchanged = snapshot(divergent);
  assert.throws(() => syncRules({ repoPath: divergent, apply: true }), { code: 'RULE_CONFLICT' });
  assert.deepEqual(snapshot(divergent), unchanged);
  const empty = fixture(t);
  fs.unlinkSync(path.join(empty, SPEC));
  assert.throws(() => syncRules({ repoPath: empty, apply: true }), { code: 'RULE_SOURCE_MISSING' });
});

test('standalone CLI returns JSON, check exit 1 on drift, apply/clean exit 0, errors exit 2', (t) => {
  const repo = fixture(t);
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(moduleUrl), ...args], { encoding: 'utf8' });
  const before = snapshot(repo);
  const check = run('--check', '--repo', repo);
  assert.equal(check.status, 1);
  assert.equal(JSON.parse(check.stdout).status, 'drift');
  assert.deepEqual(snapshot(repo), before);
  assert.equal(run('--apply', '--repo', repo).status, 0);
  assert.equal(JSON.parse(run('--check', '--repo', repo).stdout).status, 'clean');
  assert.equal(run('--repo', repo).status, 0);
  for (const args of [['--apply', '--check'], ['--repo'], ['--repo', '--apply'], ['--unknown']]) {
    const invalid = run(...args);
    assert.equal(invalid.status, 2);
    assert.equal(JSON.parse(invalid.stdout).ok, false);
  }
  put(repo, 'CLAUDE.md', block('First divergent edit.\n'));
  put(repo, 'AGENTS.md', block('Second divergent edit.\n'));
  const conflict = run('--apply', '--repo', repo);
  assert.equal(conflict.status, 2);
  assert.equal(JSON.parse(conflict.stdout).code, 'RULE_CONFLICT');
  assert.ok(JSON.parse(conflict.stdout).diffs.length > 0);
});

test('apply replaces a hardlinked target without mutating its external alias and preserves file mode', async (t) => {
  const { syncRules } = await import(moduleUrl);
  const repo = fixture(t);
  const outside = fixture(t);
  put(outside, 'shared.md', 'Outside instructions.\n');
  fs.chmodSync(path.join(outside, 'shared.md'), 0o640);
  fs.linkSync(path.join(outside, 'shared.md'), path.join(repo, 'CLAUDE.md'));
  syncRules({ repoPath: repo, apply: true });
  assert.equal(read(outside, 'shared.md'), 'Outside instructions.\n');
  assert.equal(fs.statSync(path.join(repo, 'CLAUDE.md')).mode & 0o777, 0o640);
  assert.ok(read(repo, 'CLAUDE.md').includes(BODY));
});

test('canonical edits with missing final newline converge and identical concurrent edits are accepted', async (t) => {
  const { syncRules } = await import(moduleUrl);
  const repo = fixture(t);
  syncRules({ repoPath: repo, apply: true });
  const edited = '# Routing\nUpdated canonical rules.';
  put(repo, SPEC, edited);
  syncRules({ repoPath: repo, apply: true });
  assert.equal(read(repo, SPEC), edited + '\n');
  assert.equal(syncRules({ repoPath: repo, check: true }).status, 'clean');
  for (const target of ['AGENTS.md', 'CLAUDE.md']) put(repo, target, block(BODY));
  syncRules({ repoPath: repo, apply: true });
  assert.equal(read(repo, SPEC), BODY);
  put(repo, SPEC, '');
  syncRules({ repoPath: repo, apply: true });
  assert.equal(read(repo, 'AGENTS.md'), block(''));
  assert.equal(syncRules({ repoPath: repo, check: true }).status, 'clean');
});

for (const invalidBody of [`${BODY}${START}\n`, Buffer.from([0xff, 0x0a])]) {
  test('rejects reserved markers and invalid UTF8 in canonical content', async (t) => {
    const { syncRules } = await import(moduleUrl);
    const repo = fixture(t, invalidBody);
    const before = snapshot(repo);
    assert.throws(() => syncRules({ repoPath: repo, apply: true }), { code: 'RULE_SPEC_INVALID' });
    assert.deepEqual(snapshot(repo), before);
  });
}

test('missing canonical after initialization fails closed instead of writing null content', async (t) => {
  const { syncRules } = await import(moduleUrl);
  const repo = fixture(t);
  syncRules({ repoPath: repo, apply: true });
  fs.unlinkSync(path.join(repo, SPEC));
  const before = snapshot(repo);
  assert.throws(() => syncRules({ repoPath: repo, apply: true }), { code: 'RULE_SOURCE_MISSING' });
  assert.deepEqual(snapshot(repo), before);
});

test('conflicts include exact text even when an edit only reorders sections', async (t) => {
  const { syncRules } = await import(moduleUrl);
  const repo = fixture(t);
  syncRules({ repoPath: repo, apply: true });
  const reordered = '## Safety\nKeep user files.\n# Routing\nUse existing skills.\n';
  put(repo, 'CLAUDE.md', block(reordered));
  put(repo, 'AGENTS.md', block(BODY.replace('Keep user files.', 'Other edit.')));
  assert.throws(() => syncRules({ repoPath: repo, apply: true }), (error) => {
    assert.equal(error.code, 'RULE_CONFLICT');
    const diff = error.diffs.find((d) => d.path === 'CLAUDE.md');
    assert.ok(diff, 'reorder must not disappear from diagnostics');
    assert.equal(diff.before, BODY);
    assert.equal(diff.after, reordered);
    return true;
  });
});

test('preserves a UTF8 BOM and CRLF user text around a managed block', async (t) => {
  const { syncRules } = await import(moduleUrl);
  const repo = fixture(t);
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  put(repo, 'CLAUDE.md', Buffer.concat([bom, Buffer.from(block(BODY))]));
  syncRules({ repoPath: repo, apply: true });
  const changed = BODY.replace('Keep user files.', 'Keep Unicode café 字 files.');
  put(repo, SPEC, changed);
  syncRules({ repoPath: repo, apply: true });
  assert.deepEqual(fs.readFileSync(path.join(repo, 'CLAUDE.md')), Buffer.concat([bom, Buffer.from(block(changed))]));
  assert.equal(syncRules({ repoPath: repo, check: true }).status, 'clean');
});

test('API rejects non-boolean write flags instead of treating strings as consent', async (t) => {
  const { syncRules } = await import(moduleUrl);
  const repo = fixture(t);
  const before = snapshot(repo);
  for (const options of [{ apply: 'false' }, { check: 'false' }, { apply: 1 }, { check: true, apply: true }]) {
    assert.throws(() => syncRules({ repoPath: repo, ...options }), { code: 'RULE_ARGUMENT' });
    assert.deepEqual(snapshot(repo), before);
  }
});

test('canonical bootstrap is read-only by default and apply creates five managed blocks and SHA256 baseline', async (t) => {
  assert.ok(fs.existsSync(fileURLToPath(moduleUrl)), 'rule sync module must exist');
  const { syncRules } = await import(moduleUrl);
  const repo = fixture(t);
  const before = snapshot(repo);
  const preview = syncRules({ repoPath: repo, check: true });
  assert.equal(preview.status, 'drift');
  assert.equal(preview.ok, false);
  assert.deepEqual(snapshot(repo), before);
  assert.equal(syncRules({ repoPath: repo }).status, 'drift');
  assert.deepEqual(snapshot(repo), before);
  const applied = syncRules({ repoPath: repo, apply: true });
  assert.equal(applied.status, 'applied');
  for (const target of TARGETS) assert.equal(read(repo, target), block(BODY));
  const lock = JSON.parse(read(repo, LOCK));
  assert.equal(lock.sha256, hash(BODY));
  assert.equal(lock.baseline, BODY);
  const after = snapshot(repo);
  assert.equal(syncRules({ repoPath: repo, check: true }).status, 'clean');
  assert.deepEqual(syncRules({ repoPath: repo, apply: true }).changedFiles, []);
  assert.deepEqual(snapshot(repo), after);
  assert.equal(fs.existsSync(path.join(repo, '.github/workflows')), false);
});
