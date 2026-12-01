import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as router from '../scripts/model-router.mjs';
import { appendRoutingRecord } from '../scripts/routing-ledger.mjs';

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'router-v5-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, options: { homeDir: root, repoPath: root, env: {}, checkClis: false, checkNetwork: false, record: false } };
}

test('router learns cheapest verified candidate per repository/phase while preserving cold start and explicit pins', (t) => {
  const { root, options } = setup(t);
  const env = { GEMINI_API_KEY: 'test-only', OPENAI_API_KEY: 'test-only' };
  const route = (extra = {}) => router.selectModelForTurn({ ...options, env, prompt: 'find files', ...extra });
  const initial = route();
  assert.equal(initial.selectedModel, 'gemini-3-flash');
  for (let i = 0; i < 4; i++) appendRoutingRecord(root, { phase: 'fast', model: 'gpt-5-mini', toolset_tier: 'core', verification_passed: true, post_cache_cost_usd: 0.001 });
  assert.equal(route().selectedModel, initial.selectedModel);
  appendRoutingRecord(root, { phase: 'fast', model: 'gpt-5-mini', toolset_tier: 'core', verification_passed: true, post_cache_cost_usd: 0.001 });
  assert.equal(route().selectedModel, 'gpt-5-mini');
  assert.equal(route().empirical, true);
  assert.equal(route({ repoPath: null }).selectedModel, initial.selectedModel);
  assert.equal(route({ requestedModel: 'gemini-3-flash' }).selectedModel, initial.selectedModel);
  assert.equal(route({ prompt: 'write parser', turnIndex: 1 }).phase, 'implementation');
  appendRoutingRecord(root, { phase: 'fast', model: 'gpt-5-mini', toolset_tier: 'core', verification_passed: false, post_cache_cost_usd: 0.001 });
  assert.equal(route().selectedModel, initial.selectedModel);
});

test('routing telemetry persists metadata only and strips legacy prompt snippets', (t) => {
  const { root, options } = setup(t);
  const prior = process.env.VELOMESH_DATA_DIR;
  process.env.VELOMESH_DATA_DIR = root;
  t.after(() => { if (prior === undefined) delete process.env.VELOMESH_DATA_DIR; else process.env.VELOMESH_DATA_DIR = prior; });
  const file = path.join(root, 'routing-telemetry.json');
  fs.writeFileSync(file, JSON.stringify([{ phase: 'fast', selectedModel: 'gpt-5-mini', promptSnippet: 'legacy-private-marker', arbitraryPayload: 'legacy-private-marker' }]));
  assert.ok(!JSON.stringify(router.getRoutingTelemetry()).includes('legacy-private-marker'));
  router.selectModelForTurn({ ...options, prompt: 'find private-marker files', record: true });
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(!text.includes('private-marker'));
  assert.ok(!text.includes('promptSnippet'));
});

test('architecture and security have a strict frontier predicate including mapped fallback models', (t) => {
  const { root, options } = setup(t);
  assert.equal(router.isModelAllowedForTier('gpt-5-mini', 'architecture'), false);
  assert.equal(router.isModelAllowedForTier('local/qwen', 'security'), false);
  assert.equal(router.isModelAllowedForTier('unknown-powerful-model', 'architecture'), false);
  assert.equal(router.isModelAllowedForTier('claude-opus-4-6', 'architecture'), true);
  assert.equal(router.isModelAllowedForTier('gpt-5-mini', 'fast'), true);
  assert.equal(router.isModelAllowedForTier('gpt-5-mini', 'architecture', []), true);
  assert.equal(router.classifyTurnIntent({ requestedModel: 'security', prompt: 'list files' }).phase, 'security');
  assert.equal(router.classifyTurnIntent({ prompt: 'Audit and review security vulnerabilities' }).phase, 'review');
  fs.mkdirSync(path.join(root, '.config', 'opencode'), { recursive: true });
  fs.writeFileSync(path.join(root, '.config', 'opencode', 'opencode.json'), JSON.stringify({ providers: { local: { baseURL: 'http://127.0.0.1:19191/v1', models: { 'gpt-5-mini': {}, 'auto': {} } } } }));
  for (const prompt of ['Design distributed database architecture', 'Review security vulnerabilities']) {
    const route = router.selectModelForTurn({ ...options, env: { ANTHROPIC_API_KEY: 'test-only' }, prompt });
    assert.equal(route.policyPhase, prompt.includes('security') ? 'security' : 'architecture');
    for (const step of [{ model: route.selectedModel, upstreamModel: route.upstreamModel }, ...route.fallbackChain]) {
      assert.equal(router.isModelAllowedForTier(step.model, route.policyPhase), true);
      assert.equal(router.isModelAllowedForTier(step.upstreamModel, route.policyPhase), true);
    }
  }
  assert.throws(() => router.selectModelForTurn({ ...options, prompt: 'security vulnerability exploit', requestedModel: 'gpt-5-mini' }), /policy/i);
});
