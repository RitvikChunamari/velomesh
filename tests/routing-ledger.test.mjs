import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ledger = () => import('../scripts/routing-ledger.mjs');
function repo(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'routing-ledger-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('empirical choice requires five verified priced samples and rejects foreign or poisoned rows', async (t) => {
  const { appendRoutingRecord, chooseEmpiricalModel, readRoutingLedger } = await ledger();
  const root = repo(t);
  const other = repo(t);
  const add = (model, cost, extra = {}, target = root) => appendRoutingRecord(target, { phase: 'fast', model, toolset_tier: 'core', verification_passed: true, post_cache_cost_usd: cost, ...extra });
  const candidates = ['good', 'cheap', 'unverified', 'failed', 'foreign'];
  for (let i = 0; i < 4; i++) add('good', 0.1);
  assert.equal(chooseEmpiricalModel(root, 'fast', candidates), null);
  add('good', 0.1);
  for (let i = 0; i < 5; i++) {
    add('cheap', 0.01);
    add('unverified', 0, { verification_passed: null });
    add('failed', 0);
    add('foreign', 0, {}, other);
    add('good', 0, { phase: 'review' });
  }
  add('failed', 0, { verification_passed: false });
  const file = path.join(root, '.velomesh', 'routing-ledger.jsonl');
  fs.appendFileSync(file, fs.readFileSync(path.join(other, '.velomesh', 'routing-ledger.jsonl')));
  fs.appendFileSync(file, 'not json\n' + JSON.stringify({ ...readRoutingLedger(root)[0], model: 'unverified', verification_passed: true, post_cache_cost_usd: -1 }) + '\n');
  assert.equal(chooseEmpiricalModel(root, 'fast', candidates), 'cheap');
  assert.equal(chooseEmpiricalModel(root, 'fast', ['good']), 'good');
  assert.equal(chooseEmpiricalModel(other, 'review', candidates), null);
  assert.equal(chooseEmpiricalModel(root, 'architecture', candidates), null);
  assert.equal(chooseEmpiricalModel(root, 'fast', ['failed', 'unverified', 'foreign']), null);
});

test('HUD stats report measured totals and never invent unknown telemetry', async (t) => {
  const { appendRoutingRecord, routingLedgerStats } = await ledger();
  const root = repo(t);
  assert.equal(routingLedgerStats(root).totalCostUsd, null);
  appendRoutingRecord(root, { phase: 'fast', model: 'small', toolset_tier: 'core' });
  appendRoutingRecord(root, { phase: 'fast', model: 'small', toolset_tier: 'core', post_cache_cost_usd: 0.25, cache_hit: true, latency_ms: 20, verification_passed: true });
  const stats = routingLedgerStats(root);
  assert.equal(stats.totalRecords, 2);
  assert.equal(stats.samples, 2);
  assert.equal(stats.knownCostRecords, 1);
  assert.equal(stats.totalCostUsd, 0.25);
  assert.equal(stats.verifiedRecords, 1);
  assert.equal(stats.cacheHitRate, 1);
  assert.equal(stats.avgLatencyMs, 20);
  assert.equal(stats.savingsUsd, null);
});

test('ledger refuses symlinked storage and recovers a torn append without deleting bytes', async (t) => {
  const { appendRoutingRecord, readRoutingLedger } = await ledger();
  const root = repo(t);
  const outside = repo(t);
  fs.symlinkSync(outside, path.join(root, '.velomesh'));
  const row = { phase: 'fast', model: 'small', toolset_tier: 'core' };
  assert.throws(() => appendRoutingRecord(root, row), /Unsafe/);
  assert.deepEqual(fs.readdirSync(outside), []);
  fs.unlinkSync(path.join(root, '.velomesh'));
  fs.mkdirSync(path.join(root, '.velomesh'));
  const file = path.join(root, '.velomesh', 'routing-ledger.jsonl');
  fs.writeFileSync(file, '{"torn":');
  appendRoutingRecord(root, row);
  assert.ok(fs.readFileSync(file, 'utf8').startsWith('{"torn":\n'));
  assert.equal(readRoutingLedger(root).length, 1);
});

test('verification receipts join one unverified execution without inventing costs or double counting', async (t) => {
  const { appendRoutingRecord, recordVerificationOutcome, routingLedgerStats, chooseEmpiricalModel } = await ledger();
  const root = repo(t);
  const row = { phase: 'fast', model: 'small', toolset_tier: 'core', cache_hit: true, post_cache_cost_usd: 0.02, latency_ms: 7 };
  for (let i = 0; i < 5; i++) {
    appendRoutingRecord(root, row);
    const receipt = recordVerificationOutcome(root, { model: 'small', phase: 'fast', verificationPassed: true, receiptId: `receipt-${i}` });
    assert.equal(receipt.post_cache_cost_usd, 0.02);
    assert.equal(receipt.cache_hit, true);
    assert.equal(receipt.verification_passed, true);
    assert.equal(receipt.latency_ms, 7);
  }
  assert.equal(chooseEmpiricalModel(root, 'fast', ['small']), 'small');
  assert.equal(routingLedgerStats(root).totalRecords, 5);
  assert.equal(routingLedgerStats(root).verifiedRecords, 5);
  assert.equal(routingLedgerStats(root).totalCostUsd, 0.1);
  assert.throws(() => recordVerificationOutcome(root, { model: 'small', phase: 'fast', verificationPassed: true, receiptId: 'receipt-0' }), /duplicate/i);
  assert.equal(recordVerificationOutcome(root, { model: 'small', phase: 'fast', verificationPassed: true, receiptId: 'receipt-no-sample' }), null);
  appendRoutingRecord(root, { phase: 'review', model: 'large', toolset_tier: 'full' });
  const unknown = recordVerificationOutcome(root, { model: 'large', phase: 'review', verificationPassed: true, receiptId: 'receipt-unknown' });
  assert.equal(unknown.post_cache_cost_usd, null);
  assert.equal(unknown.cache_hit, null);
  assert.equal(chooseEmpiricalModel(root, 'review', ['large']), null);
});

test('ledger appends strictly validated repo-scoped metadata and leaves unknown actuals null', async (t) => {
  const { appendRoutingRecord, readRoutingLedger, repoHash } = await ledger();
  const root = repo(t);
  const first = appendRoutingRecord(root, { phase: 'fast', model: 'test-mini', toolset_tier: 'core' });
  assert.match(first.timestamp, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(first.repo_hash, repoHash(root));
  assert.equal(first.cache_hit, null);
  assert.equal(first.verification_passed, null);
  assert.equal(first.post_cache_cost_usd, null);
  assert.equal(first.latency_ms, null);
  const file = path.join(root, '.velomesh', 'routing-ledger.jsonl');
  const before = fs.readFileSync(file, 'utf8');
  const second = appendRoutingRecord(root, { phase: 'fast', model: 'test-mini', toolset_tier: 'core', cache_hit: false, verification_passed: true, post_cache_cost_usd: 0, latency_ms: 5 });
  assert.equal(fs.readFileSync(file, 'utf8'), before + JSON.stringify(second) + '\n');
  assert.deepEqual(readRoutingLedger(root), [first, second]);
  for (const bad of [{ prompt: 'never store prompts' }, { post_cache_cost_usd: -1 }, { post_cache_cost_usd: '0.1' }, { latency_ms: Infinity }, { verification_passed: 'true' }, { cache_hit: 1 }, { repo_hash: '0'.repeat(64) }, { timestamp: 'yesterday' }, { phase: 'unknown' }]) {
    assert.throws(() => appendRoutingRecord(root, { phase: 'fast', model: 'test-mini', toolset_tier: 'core', ...bad }));
  }
  assert.equal(readRoutingLedger(root).length, 2);
});
