import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const cli = path.resolve('scripts/velomesh.py');

test('CLI exposes rule sync and isolated verifier with nonzero failures', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-v5-cli-'));
  try {
    const help = spawnSync('python3', [cli, '--help'], { encoding: 'utf8' });
    assert.match(help.stdout, /sync-rules/);
    assert.match(help.stdout, /verify-diff/);
    const check = spawnSync('python3', [cli, 'sync-rules', '--check', '--repo', tmp], { encoding: 'utf8' });
    assert.notEqual(check.status, 0);
    assert.doesNotMatch(check.stderr, /invalid choice/);
    const apply = spawnSync('python3', [cli, 'sync-rules', '--apply', '--repo', tmp], { encoding: 'utf8' });
    assert.equal(apply.status, 0, apply.stdout + apply.stderr);
    const clean = spawnSync('python3', [cli, 'sync-rules', '--check', '--repo', tmp], { encoding: 'utf8' });
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
    const verify = spawnSync('python3', [cli, 'verify-diff', '--repo', tmp, '--author-model', 'gpt-5.4'], { encoding: 'utf8' });
    assert.notEqual(verify.status, 0);
    assert.doesNotMatch(verify.stderr, /invalid choice/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
