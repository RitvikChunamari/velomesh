import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { appendRoutingRecord } from '../scripts/routing-ledger.mjs';

test('HUD is one line with observed cache savings, fallback count and empirical phases', async () => {
  const { renderLedgerHud } = await import('../scripts/routing-hud.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-hud-'));
  try {
    for (let i = 0; i < 5; i++) appendRoutingRecord(dir, { phase: 'fast', model: 'gpt-5-mini', toolset_tier: 'core', cache_hit: true, verification_passed: true, latency_ms: 10, post_cache_cost_usd: 0.01 });
    fs.writeFileSync(path.join(dir, '.velomesh/gateway-telemetry.jsonl'), JSON.stringify({ cache_savings_usd: 0.12, fallback_reason: 'upstream_failover' }) + '\n');
    const hud = renderLedgerHud(dir);
    assert.equal(hud.split('\n').length, 1);
    assert.match(hud, /cache=100.0%/);
    assert.match(hud, /saved=\$0.120000/);
    assert.match(hud, /fallbacks=1/);
    assert.match(hud, /fast:gpt-5-mini/);
    const child = spawnSync(process.execPath, [path.resolve('scripts/gateway.mjs'), '--hud'], { cwd: dir, encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr);
    assert.equal(child.stdout.trim().split('\n').length, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
