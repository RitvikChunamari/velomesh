import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('MCP actual test receipt updates only its matching routing execution', async () => {
  const { call } = await import('../scripts/mcp-server.mjs');
  const { appendRoutingRecord, routingLedgerStats } = await import('../scripts/routing-ledger.mjs');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-mcp-outcome-'));
  const oldChecks = process.env.AGENT_FUSION_ENABLE_CHECKS, oldData = process.env.VELOMESH_DATA_DIR;
  try {
    process.env.AGENT_FUSION_ENABLE_CHECKS = '1'; process.env.VELOMESH_DATA_DIR = path.join(repo, 'receipts');
    fs.writeFileSync(path.join(repo, 'proof.test.mjs'), "import test from 'node:test'; import assert from 'node:assert/strict'; test('actual test',()=>assert.equal(2+2,4));");
    appendRoutingRecord(repo, { phase: 'implementation', model: 'gpt-5-mini', toolset_tier: 'core', cache_hit: true, verification_passed: null, latency_ms: 10, post_cache_cost_usd: 0.001 });
    const result = await call('verify_project', { workspacePath: repo, check: 'node-test', model: 'gpt-5-mini', phase: 'implementation' });
    assert.equal(result.passed, true, result.stdout + result.stderr);
    const stats = routingLedgerStats(repo);
    assert.equal(stats.verifiedRecords, 1);
    assert.equal(stats.totalCostUsd, 0.001);
    assert.equal(stats.samples, 1);
  } finally {
    if (oldChecks === undefined) delete process.env.AGENT_FUSION_ENABLE_CHECKS; else process.env.AGENT_FUSION_ENABLE_CHECKS = oldChecks;
    if (oldData === undefined) delete process.env.VELOMESH_DATA_DIR; else process.env.VELOMESH_DATA_DIR = oldData;
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('zero-test command does not create qualifying empirical evidence', async () => {
  const { call } = await import('../scripts/mcp-server.mjs');
  const { appendRoutingRecord, routingLedgerStats } = await import('../scripts/routing-ledger.mjs');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-empty-tests-'));
  const oldChecks = process.env.AGENT_FUSION_ENABLE_CHECKS, oldData = process.env.VELOMESH_DATA_DIR;
  try {
    process.env.AGENT_FUSION_ENABLE_CHECKS = '1'; process.env.VELOMESH_DATA_DIR = path.join(repo, 'receipts');
    appendRoutingRecord(repo, { phase: 'fast', model: 'gpt-5-mini', toolset_tier: 'core', verification_passed: null, post_cache_cost_usd: 0.001 });
    const result = await call('verify_project', { workspacePath: repo, check: 'node-test', model: 'gpt-5-mini', phase: 'fast' });
    assert.equal(result.qualifying, false);
    assert.equal(routingLedgerStats(repo).verifiedRecords, 0);
  } finally {
    if (oldChecks === undefined) delete process.env.AGENT_FUSION_ENABLE_CHECKS; else process.env.AGENT_FUSION_ENABLE_CHECKS = oldChecks;
    if (oldData === undefined) delete process.env.VELOMESH_DATA_DIR; else process.env.VELOMESH_DATA_DIR = oldData;
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('MCP advertises and executes repo-scoped routing ledger stats and verifier', async () => {
  const { tools, call } = await import('../scripts/mcp-server.mjs');
  for (const name of ['routing_ledger_stats', 'verify_diff_adversarial']) assert.ok(tools.some(t => t.name === name));
  const repoPath = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-mcp-v5-'));
  try {
    const stats = await call('routing_ledger_stats', { workspacePath: repoPath });
    assert.equal(stats.samples, 0);
    const verdict = await call('verify_diff_adversarial', { workspacePath: repoPath, authorModel: 'gpt-5.4' });
    assert.equal(verdict.verdict, 'BLOCK');
  } finally { fs.rmSync(repoPath, { recursive: true, force: true }); }
});
