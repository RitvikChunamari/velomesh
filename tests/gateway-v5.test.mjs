import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import * as gateway from '../scripts/gateway.mjs';
import { selectModelForTurn } from '../scripts/model-router.mjs';

const unavailable = { selectedModel: 'claude-opus-4-6', upstreamModel: 'claude-opus-4-6', selectedFamily: 'anthropic', phase: 'architecture', transport: 'simulator', fallbackChain: [] };
test('unavailable upstream never returns fabricated execution success', async () => {
  assert.equal(typeof gateway.executeTurn, 'function');
  await assert.rejects(gateway.executeTurn(unavailable, [{ role: 'user', content: 'design' }], { env: {} }), /unavailable|fail.closed/i);
});

async function fixture(t, options = {}) {
  const repoPath = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-v5-gateway-'));
  const calls = [];
  const server = gateway.createGatewayServer({ repoPath, record: true, checkClis: false,
    selectRoute: () => ({ ...unavailable, virtualModel: 'velomesh/auto', selectedModel: 'gpt-5.4', transport: 'api' }),
    execute: async (decision, messages, opts) => { calls.push({ decision, messages, opts }); return { executedModel: decision.selectedModel, transport: 'api', text: 'ok', usage: { inputTokens: 100, outputTokens: 10, cachedTokens: 80, postCacheCostUsd: 0.001 } }; }, ...options });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); fs.rmSync(repoPath, { recursive: true, force: true }); });
  return { calls, repoPath, post: (body, headers = {}, endpoint = '/v1/chat/completions') => fetch(`http://127.0.0.1:${server.address().port}${endpoint}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }) };
}

test('gateway tail injection preserves static prefix, multimodal payload and tool calls', async t => {
  const f = await fixture(t);
  const messages = [{ role: 'system', content: 'Static safety rules' }, { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'read_file', arguments: '{}' } }] }, { role: 'tool', tool_call_id: 'call_1', content: 'ok' }, { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }, { type: 'text', text: 'patch' }] }];
  const res = await f.post({ messages, dynamic_context: 'run targeted tests' });
  assert.equal(res.status, 200);
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.calls[0].messages.slice(0, 3), messages.slice(0, 3));
  assert.deepEqual(f.calls[0].messages[3].content[0], messages[3].content[0]);
  assert.match(JSON.stringify(f.calls[0].messages.at(-1)), /run targeted tests/);
  assert.match(res.headers.get('x-velomesh-prefix-hash'), /^[a-f0-9]{64}$/);
  assert.equal(res.headers.get('x-velomesh-intended-tier'), 'architecture');
});

test('warm sessions preserve model and prefix and reject caller prefix drift', async t => {
  let turn = 0;
  const f = await fixture(t, { selectRoute: () => ({ ...unavailable, phase: turn++ ? 'fast' : 'architecture', virtualModel: 'velomesh/auto', selectedModel: turn > 1 ? 'gpt-5-mini' : 'gpt-5.4', transport: 'api' }) });
  const body = { messages: [{ role: 'system', content: 'Stable' }, { role: 'user', content: 'work' }], tools: [{ type: 'function', function: { name: 'deploy', parameters: { type: 'object' } } }] };
  const one = await f.post(body, { 'x-velomesh-session-id': 'warm' });
  assert.equal(one.status, 200);
  const two = await f.post({ ...body, dynamic_context: 'second turn' }, { 'x-velomesh-session-id': 'warm' });
  assert.equal(two.status, 200, await two.clone().text());
  assert.equal(two.headers.get('x-velomesh-model'), 'gpt-5.4');
  assert.equal(two.headers.get('x-velomesh-prefix-hash'), one.headers.get('x-velomesh-prefix-hash'));
  assert.equal(two.headers.get('x-velomesh-cache-preserved'), 'true');
  const drift = await f.post({ ...body, tools: [] }, { 'x-velomesh-session-id': 'warm' });
  assert.equal(drift.status, 409);
  assert.equal(drift.headers.get('x-velomesh-fallback-reason'), 'prefix_drift_blocked');
  const rows = fs.readFileSync(path.join(f.repoPath, '.velomesh/routing-ledger.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(rows.length, 2);
  assert.ok(rows.every(row => row.verification_passed === null && row.cache_hit === true));
});

test('gateway records actual cache-dollar savings and rejects oversized small-model context', async t => {
  const f = await fixture(t, { prices: { 'gpt-5.4': { input: 10, cachedInput: 1, output: 20 } } });
  const res = await f.post({ messages: [{ role: 'user', content: 'work' }] });
  assert.equal(res.status, 200);
  const audit = JSON.parse(fs.readFileSync(path.join(f.repoPath, '.velomesh/gateway-telemetry.jsonl'), 'utf8').trim());
  assert.equal(audit.cache_savings_usd, 0.00072);
  const small = await fixture(t, { selectRoute: () => ({ ...unavailable, phase: 'fast', virtualModel: 'velomesh/auto', selectedModel: 'gpt-5-mini', transport: 'api' }) });
  const blocked = await small.post({ messages: [{ role: 'system', content: 's'.repeat(2900) }, { role: 'user', content: 'patch' }], dynamic_context: 'x'.repeat(2000) });
  assert.equal(blocked.status, 413);
  assert.equal(small.calls.length, 0);
});

test('fail-closed execution rejects a weak mapped upstream even with a frontier alias', async () => {
  await assert.rejects(gateway.executeTurn({ ...unavailable, selectedModel: 'gpt-5.4', upstreamModel: 'gpt-5-mini', transport: 'simulator' }, [{ role: 'user', content: 'architecture' }], { env: {} }), /unavailable|fail.closed/);
});

test('real HTTP failover slims actual small-model tools without forwarding unrelated API credentials', async t => {
  const received = [];
  const upstream = http.createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw); received.push({ body, authorization: req.headers.authorization });
    if (body.model === 'gpt-5.4') { res.writeHead(503); res.end('{}'); return; }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: 'done' } }], usage: { prompt_tokens: 100, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 70 } } }));
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => upstream.close(resolve)));
  const endpoint = `http://127.0.0.1:${upstream.address().port}/v1`;
  const decision = { ...unavailable, phase: 'implementation', transport: 'local-router', selectedModel: 'gpt-5.4', upstreamModel: 'gpt-5.4', endpoint, fallbackChain: [{ model: 'gpt-5-mini', upstreamModel: 'gpt-5-mini', transport: 'local-router', endpoint }] };
  const tools = ['read_file', 'deploy_production'].map(name => ({ type: 'function', function: { name, parameters: { type: 'object' } } }));
  const result = await gateway.executeTurn(decision, [{ role: 'system', content: 'Static' }, { role: 'user', content: 'patch' }], { tools, env: { OPENAI_API_KEY: 'fixture-sensitive-value' } });
  assert.equal(result.executedModel, 'gpt-5-mini');
  assert.equal(result.usage.cachedTokens, 70);
  assert.deepEqual(received[1].body.tools.map(tool => tool.function.name), ['read_file']);
  assert.ok(received.every(row => !String(row.authorization).includes('fixture-sensitive-value')));
  assert.equal(result.toolsetTier, 'core');
  const blocked = { ...decision, phase: 'security', fallbackChain: [{ model: 'gpt-5.4', upstreamModel: 'gpt-5-mini', transport: 'local-router', endpoint }] };
  const before = received.length;
  await assert.rejects(gateway.executeTurn(blocked, [{ role: 'user', content: 'security' }], { env: {} }), /unavailable/);
  assert.equal(received.length, before + 1, 'weak mapped fallback never called');
});

test('route-only gateway responses audit the actual routing decision', async t => {
  const f = await fixture(t, { env: {}, homeDir: os.tmpdir(), simulate: true });
  const res = await f.post({ model: 'velomesh/architect', prompt: 'design architecture' }, {}, '/v1/route');
  const body = await res.json();
  assert.equal(res.headers.get('x-velomesh-intended-tier'), body.phase);
  assert.equal(res.headers.get('x-velomesh-selected-model'), body.selectedModel);
});

test('warm small orchestrator cannot absorb a vulnerability review escalation', async t => {
  const f = await fixture(t, { selectRoute: selectModelForTurn, env: { OPENAI_API_KEY: 'fixture-only' }, homeDir: os.tmpdir() });
  const first = await f.post({ model: 'gpt-5-mini', messages: [{ role: 'system', content: 'stable' }, { role: 'user', content: 'find files' }] }, { 'x-velomesh-session-id': 'protected' });
  assert.equal(first.status, 200);
  const next = await f.post({ model: 'velomesh/auto', messages: [{ role: 'system', content: 'stable' }, { role: 'user', content: 'Audit vulnerability' }] }, { 'x-velomesh-session-id': 'protected' });
  assert.equal(next.status, 409, await next.clone().text());
  assert.equal(next.headers.get('x-velomesh-fallback-reason'), 'tier_escalation_requires_new_session');
  assert.equal(f.calls.length, 1);
});

test('explicit simulation stays available and marked as simulation', async () => {
  const result = await gateway.executeTurn(unavailable, [{ role: 'user', content: 'design' }], { simulate: true });
  assert.equal(result.transport, 'simulator');
});
