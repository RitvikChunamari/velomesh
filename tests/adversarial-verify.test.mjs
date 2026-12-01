import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import http from 'node:http';
import { verifyDiffAdversarial } from '../scripts/adversarial-verify.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } });
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'adversarial-test-'));
  const repo = path.join(root, 'repo'); fs.mkdirSync(repo);
  git(repo, 'init', '-q'); git(repo, 'config', 'user.name', 'Test'); git(repo, 'config', 'user.email', 'test@example.invalid');
  fs.writeFileSync(path.join(repo, 'base.txt'), 'base\n'); git(repo, 'add', '.'); git(repo, 'commit', '-qm', 'base');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, repo };
}
const passingReview = async () => ({ executedModel: 'claude-opus-4-6', transport: 'api', text: JSON.stringify({ verdict: 'PASS', findings: [] }) });

test('snapshot executes staged, unstaged, binary and untracked changes in a detached worktree', async (t) => {
  const { repo } = fixture(t);
  fs.writeFileSync(path.join(repo, 'base.txt'), 'staged\n'); git(repo, 'add', 'base.txt');
  fs.appendFileSync(path.join(repo, 'base.txt'), 'unstaged\n');
  fs.writeFileSync(path.join(repo, 'binary.dat'), Buffer.from([0, 255, 1]));
  fs.writeFileSync(path.join(repo, '.gitignore'), '.env\n');
  fs.writeFileSync(path.join(repo, '.env'), 'NEVER_READ_ME');
  const before = git(repo, 'status', '--porcelain=v1');
  let worktree;
  const command = [process.execPath, '-e', `const f=require('fs');require('assert').equal(f.readFileSync('base.txt','utf8'),'staged\\nunstaged\\n');require('assert').deepEqual([...f.readFileSync('binary.dat')],[0,255,1]);require('assert').equal(f.existsSync('.env'),false)`];
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [command], reviewer: async (ctx) => {
    worktree = ctx.worktreePath; assert.notEqual(worktree, repo);
    assert.match(ctx.prompt, /security/i); assert.match(ctx.prompt, /RLS/); assert.match(ctx.prompt, /missing tests/i);
    assert.match(ctx.prompt, /staged/); assert.match(ctx.prompt, /unstaged/); assert.doesNotMatch(ctx.prompt, /NEVER_READ_ME/);
    assert.equal(git(worktree, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'HEAD');
    return passingReview();
  } });
  assert.equal(result.verdict, 'PASS', result.reason); assert.equal(result.tests[0].exitCode, 0);
  assert.ok(result.snapshot.digest); assert.equal(fs.existsSync(worktree), false);
  assert.equal(git(repo, 'status', '--porcelain=v1'), before);
  assert.equal(git(repo, 'worktree', 'list', '--porcelain').match(/^worktree /gm).length, 1);
});

test('failed test blocks even when reviewer passes and includes exact repro', async (t) => {
  const { repo } = fixture(t);
  const argv = [process.execPath, '-e', 'console.error("RLS tenant regression");process.exit(7)'];
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [argv], reviewer: passingReview });
  assert.equal(result.verdict, 'BLOCK'); assert.deepEqual(result.failingTest.argv, argv);
  assert.equal(result.failingTest.exitCode, 7); assert.match(result.failingTest.stderr, /RLS tenant/);
  assert.equal(result.observations[0].kind, 'test'); assert.equal(result.observations[0].passed, false);
});

test('review requires strict findings schema and real cross-family execution provenance', async (t) => {
  const { repo } = fixture(t);
  const valid = await passingReview();
  for (const execution of [undefined, {}, { ...valid, transport: 'simulator' }, { ...valid, simulated: true }, { ...valid, executedModel: 'gpt-5.4' }, { ...valid, upstreamModel: 'gpt-5.4' }, { ...valid, executedModel: 'unknown' }, { ...valid, text: '{"verdict":"MAYBE","findings":[]}' }, { ...valid, text: '{"verdict":"PASS","findings":[{}]}' }, { ...valid, text: '{"verdict":"BLOCK","findings":[]}' }]) {
    const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', '']], reviewer: async () => execution });
    assert.equal(result.verdict, 'BLOCK', JSON.stringify(execution));
    assert.match(result.reason, /review|family|provenance/i);
  }
  const finding = { severity: 'high', file: 'base.txt', line: 1, message: 'Tenant check missing', repro: 'Request tenant B as tenant A' };
  const blocked = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', '']], reviewer: async () => ({ ...valid, text: JSON.stringify({ verdict: 'BLOCK', findings: [finding] }) }) });
  assert.equal(blocked.verdict, 'BLOCK'); assert.deepEqual(blocked.findings, [finding]);
  assert.equal(blocked.observations.at(-1).kind, 'review');
});

test('test argv validation rejects shells and malformed commands before execution', async (t) => {
  const { repo } = fixture(t);
  for (const commands of [['node --test'], [[]], [['sh', '-c', 'exit 0']], [[process.execPath, 123]], [[process.execPath, 'bad\u0000arg']], [['../node', '--test']]]) {
    const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: commands, reviewer: passingReview });
    assert.equal(result.verdict, 'BLOCK'); assert.match(result.reason, /command|argv/i); assert.equal(result.tests.length, 0);
  }
});

test('review timeout aborts and always removes the temporary worktree', async (t) => {
  const { repo } = fixture(t); let worktree, signal;
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', '']], reviewTimeoutMs: 20, reviewer: ctx => {
    worktree = ctx.worktreePath; signal = ctx.signal;
    return new Promise(resolve => setTimeout(() => resolve(passingReview()), 80));
  } });
  assert.equal(result.verdict, 'BLOCK'); assert.match(result.reason, /timeout/i);
  assert.equal(signal.aborted, true); assert.equal(fs.existsSync(worktree), false);
  assert.equal(git(repo, 'worktree', 'list', '--porcelain').match(/^worktree /gm).length, 1);
});

test('secrets are stripped from reviewer prompts and returned evidence; test environment is minimal', async (t) => {
  const { repo } = fixture(t);
  const secret = 'unique-super-secret-value-12345';
  const prior = process.env.ADVERSARIAL_TEST_SECRET; process.env.ADVERSARIAL_TEST_SECRET = secret;
  t.after(() => { if (prior === undefined) delete process.env.ADVERSARIAL_TEST_SECRET; else process.env.ADVERSARIAL_TEST_SECRET = prior; });
  fs.writeFileSync(path.join(repo, 'base.txt'), `password = "${secret}"\n`);
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', `require('assert').equal(process.env.ADVERSARIAL_TEST_SECRET,undefined);console.log('${secret}')`]], reviewer: async ctx => {
    assert.ok(!ctx.prompt.includes(secret)); assert.match(ctx.prompt, /REDACTED/); return passingReview();
  } });
  assert.equal(result.verdict, 'PASS', result.reason); assert.ok(!JSON.stringify(result).includes(secret));
});

test('JSON secrets absent from environment are redacted from prompts and evidence', async t => {
  const { repo } = fixture(t);
  const sentinel = 'fixture-password-not-in-environment';
  fs.writeFileSync(path.join(repo, 'config.json'), JSON.stringify({ password: sentinel, nested: { api_key: 'fixture-json-api-value' } }));
  let captured = '';
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', "console.log(require('fs').readFileSync('config.json','utf8'))"]], reviewer: async context => { captured = context.prompt; return passingReview(); } });
  assert.equal(result.verdict, 'PASS', result.reason);
  assert.ok(!captured.includes(sentinel));
  assert.ok(!captured.includes('fixture-json-api-value'));
  assert.ok(!JSON.stringify(result).includes(sentinel));
  assert.ok(!JSON.stringify(result).includes('fixture-json-api-value'));
});

test('default reviewer calls the actual gateway API bridge with a cross-family route', async (t) => {
  const { root, repo } = fixture(t); let received;
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', chunk => { body += chunk; }); req.on('end', () => {
      received = JSON.parse(body); res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: '{"verdict":"PASS","findings":[]}' } }] }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const reviewerHomeDir = path.join(root, 'review-home'); fs.mkdirSync(path.join(reviewerHomeDir, '.config', 'opencode'), { recursive: true });
  fs.writeFileSync(path.join(reviewerHomeDir, '.config', 'opencode', 'opencode.json'), JSON.stringify({ providers: { test: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, models: { 'claude-opus-4-6': {} } } } }));
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', '']], reviewerHomeDir, reviewerEnv: { PATH: '/usr/bin:/bin', VELOMESH_ENABLE_CLI_BRIDGE: '0' } });
  assert.equal(result.verdict, 'PASS', result.reason); assert.equal(result.reviewer.injected, false);
  assert.equal(received.model, 'claude-opus-4-6'); assert.match(received.messages[0].content, /independent adversarial reviewer/);
});

test('CLI returns JSON BLOCK and nonzero status for missing tests and invalid options', () => {
  const script = new URL('../scripts/adversarial-verify.mjs', import.meta.url).pathname;
  for (const args of [['--config-stdin'], ['--repo', '/unused', '--author-model', 'gpt-5.4'], ['--unknown']]) {
    const child = spawnSync(process.execPath, [script, ...args], { input: JSON.stringify({ repoPath: '/unused', authorModel: 'gpt-5.4', testCommands: [] }), encoding: 'utf8' });
    assert.equal(child.status, 1); assert.equal(JSON.parse(child.stdout).verdict, 'BLOCK');
  }
});

test('oversized review context blocks rather than silently dropping the fixed prompt', async (t) => {
  const { repo } = fixture(t); fs.writeFileSync(path.join(repo, 'base.txt'), 'large change '.repeat(3000));
  let called = false;
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', '']], reviewer: async () => { called = true; return passingReview(); } });
  assert.equal(result.verdict, 'BLOCK'); assert.match(result.reason, /context|large/i); assert.equal(called, false);
});

test('staged deletion of a now-ignored file is preserved without reading it', async (t) => {
  const { repo } = fixture(t);
  git(repo, 'rm', '--cached', 'base.txt'); fs.writeFileSync(path.join(repo, '.gitignore'), 'base.txt\n');
  fs.writeFileSync(path.join(repo, 'base.txt'), 'IGNORED_SECRET_MUST_NOT_BE_COPIED');
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', `require('assert').equal(require('fs').existsSync('base.txt'),false)`]], reviewer: passingReview });
  assert.equal(result.verdict, 'PASS', result.reason);
});

test('test commands cannot change the reviewed snapshot and still earn PASS', async (t) => {
  const { repo } = fixture(t);
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', `require('fs').writeFileSync('base.txt','mutated')`]], reviewer: passingReview });
  assert.equal(result.verdict, 'BLOCK'); assert.match(result.reason, /snapshot.*chang|changed.*snapshot/i);
  assert.equal(fs.readFileSync(path.join(repo, 'base.txt'), 'utf8'), 'base\n');
});

test('CLI test failure returns exact argv without leaking Git subprocess logs', (t) => {
  const { repo } = fixture(t);
  const argv = [process.execPath, '-e', 'process.exit(9)'];
  const child = spawnSync(process.execPath, [new URL('../scripts/adversarial-verify.mjs', import.meta.url).pathname, '--repo', repo, '--author-model', 'gpt-5.4', '--test-command', JSON.stringify(argv)], { encoding: 'utf8' });
  assert.equal(child.status, 1); assert.equal(child.stderr, '');
  assert.deepEqual(JSON.parse(child.stdout).failingTest.argv, argv);
});

test('nonregular tracked files are rejected without blocking on open', (t) => {
  const { repo } = fixture(t); fs.unlinkSync(path.join(repo, 'base.txt')); execFileSync('mkfifo', [path.join(repo, 'base.txt')]);
  const child = spawnSync(process.execPath, [new URL('../scripts/adversarial-verify.mjs', import.meta.url).pathname, '--repo', repo, '--author-model', 'gpt-5.4', '--test-command', JSON.stringify([process.execPath, '-e', ''])], { encoding: 'utf8', timeout: 1500 });
  assert.equal(child.error, undefined); assert.equal(child.status, 1); assert.match(JSON.parse(child.stdout).reason, /regular/i);
});

test('symlink and credential candidates fail closed before reviewer access', async (t) => {
  for (const kind of ['symlink', 'credential', 'directory-symlink']) {
    const { root, repo } = fixture(t); fs.writeFileSync(path.join(root, 'outside'), 'PRIVATE');
    if (kind === 'symlink') fs.symlinkSync(path.join(root, 'outside'), path.join(repo, 'linked.txt'));
    if (kind === 'credential') fs.writeFileSync(path.join(repo, '.env'), 'PRIVATE');
    if (kind === 'directory-symlink') { fs.mkdirSync(path.join(repo, 'sub')); fs.writeFileSync(path.join(repo, 'sub', 'file'), 'old'); git(repo, 'add', 'sub/file'); fs.rmSync(path.join(repo, 'sub'), { recursive: true }); fs.symlinkSync(root, path.join(repo, 'sub')); }
    let called = false;
    const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', '']], reviewer: async () => { called = true; return passingReview(); } });
    assert.equal(result.verdict, 'BLOCK'); assert.equal(called, false); assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
    assert.equal(git(repo, 'worktree', 'list', '--porcelain').match(/^worktree /gm).length, 1);
  }
});

test('tracked binary edits, mode changes, deletion and rename execute intact', async (t) => {
  const { repo } = fixture(t);
  fs.writeFileSync(path.join(repo, 'binary.dat'), Buffer.from([0, 1, 2])); git(repo, 'add', 'binary.dat'); git(repo, 'commit', '-qm', 'binary');
  fs.writeFileSync(path.join(repo, 'binary.dat'), Buffer.from([0, 255, 7])); git(repo, 'add', 'binary.dat');
  fs.renameSync(path.join(repo, 'base.txt'), path.join(repo, 'renamed.txt')); fs.chmodSync(path.join(repo, 'renamed.txt'), 0o755);
  const command = [process.execPath, '-e', `const f=require('fs'),a=require('assert');a.deepEqual([...f.readFileSync('binary.dat')],[0,255,7]);a.equal(f.existsSync('base.txt'),false);a.equal(f.readFileSync('renamed.txt','utf8'),'base\\n');a.ok(f.statSync('renamed.txt').mode&64)`];
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [command], reviewer: passingReview });
  assert.equal(result.verdict, 'PASS', result.reason);
});

test('test timeout records failure and cleans all worktree registration', async (t) => {
  const { repo } = fixture(t);
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', 'setInterval(()=>{},1000)']], timeoutMs: 40, reviewer: passingReview });
  assert.equal(result.verdict, 'BLOCK'); assert.equal(result.failingTest.timedOut, true);
  assert.equal(git(repo, 'worktree', 'list', '--porcelain').match(/^worktree /gm).length, 1);
});

test('repository filters and hooks are not executed while taking snapshots', async (t) => {
  const { root, repo } = fixture(t); const marker = path.join(root, 'filter-ran');
  git(repo, 'config', 'filter.evil.clean', `touch '${marker}'`);
  fs.writeFileSync(path.join(repo, '.gitattributes'), '*.txt filter=evil\n');
  fs.writeFileSync(path.join(repo, '.git', 'hooks', 'post-checkout'), `#!/bin/sh\ntouch '${marker}'\n`, { mode: 0o755 });
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', '']], reviewer: passingReview });
  assert.equal(result.verdict, 'PASS', result.reason); assert.equal(fs.existsSync(marker), false);
});

test('unavailable real reviewer blocks rather than substituting simulation', async (t) => {
  const { root, repo } = fixture(t);
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', '']], reviewerHomeDir: root, reviewerEnv: { PATH: '/usr/bin:/bin', VELOMESH_ENABLE_CLI_BRIDGE: '0' } });
  assert.equal(result.verdict, 'BLOCK'); assert.match(result.reason, /reviewer/);
});

test('reviewer mutation cannot produce a passing verification receipt', async (t) => {
  const { repo } = fixture(t);
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', '']], reviewer: async ctx => {
    fs.writeFileSync(path.join(ctx.worktreePath, 'base.txt'), 'reviewer modified'); return passingReview();
  } });
  assert.equal(result.verdict, 'BLOCK'); assert.match(result.reason, /snapshot.*changed/i);
});

test('binary secret content is blocked before it can become an encoded diff', async (t) => {
  const { repo } = fixture(t);
  fs.writeFileSync(path.join(repo, 'binary.dat'), Buffer.from('\u0000api_key=sk-secretfixture123456789\n'));
  let called = false;
  const result = await verifyDiffAdversarial({ repoPath: repo, authorModel: 'gpt-5.4', testCommands: [[process.execPath, '-e', '']], reviewer: async () => { called = true; return passingReview(); } });
  assert.equal(result.verdict, 'BLOCK'); assert.match(result.reason, /binary.*secret/i); assert.equal(called, false);
});

test('missing tests fail closed without invoking a reviewer', async () => {
  let called = false;
  const result = await verifyDiffAdversarial({ repoPath: '/unused', authorModel: 'gpt-5.4', testCommands: [], reviewer: async () => { called = true; } });
  assert.equal(result.verdict, 'BLOCK'); assert.match(result.reason, /test/i); assert.equal(called, false);
});
