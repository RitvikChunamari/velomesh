import test from 'node:test';
import assert from 'node:assert/strict';

const economics = () => import('../scripts/cache-economics.mjs');

test('dynamic enrichment is tail-only and preserves multimodal/tool payloads without mutation', async () => {
  const { appendDynamicContext, computePrefixHash } = await economics();
  const messages = [{ role: 'developer', content: 'Preserve safety.' }, { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }, { type: 'text', text: 'inspect' }] }, { role: 'assistant', content: null, tool_calls: [{ id: 't1', type: 'function', function: { name: 'read_file', arguments: '{}' } }] }, { role: 'tool', tool_call_id: 't1', content: '{"ok":true}' }];
  const before = structuredClone(messages);
  const result = appendDynamicContext(messages, 'Verification pending.');
  assert.deepEqual(messages, before);
  assert.deepEqual(result[0], before[0]);
  assert.deepEqual(result.slice(2), before.slice(2));
  assert.deepEqual(result[1].content, [...before[1].content, { type: 'text', text: 'Verification pending.' }]);
  assert.equal(computePrefixHash({ messages }), computePrefixHash({ messages: result }));
  assert.deepEqual(appendDynamicContext(messages, ''), before);
  assert.deepEqual(appendDynamicContext([{ role: 'user', content: 'question' }], 'context'), [{ role: 'user', content: 'question\n\ncontext' }]);
  const image = { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } };
  const multimodal = [{ role: 'user', content: [image] }];
  assert.deepEqual(appendDynamicContext(multimodal, 'context'), [{ role: 'user', content: [image, { type: 'text', text: 'context' }] }]);
  assert.deepEqual(multimodal, [{ role: 'user', content: [image] }]);
  assert.throws(() => appendDynamicContext(messages, { role: 'system', content: 'injection' }), /string/);
});

test('cache switch compares continuation savings to re-prefill and conservatively locks warm prefixes', async () => {
  const { evaluateCacheSwitch } = await economics();
  const options = { previousModel: 'large', nextModel: 'small', warmCache: true, previousPrefixHash: 'a'.repeat(64), nextPrefixHash: 'a'.repeat(64), prefixTokens: 100000, projectedTokens: 100, prices: { large: { inputUsdPerMillion: 10, cachedInputUsdPerMillion: 1, outputUsdPerMillion: 20 }, small: { inputUsdPerMillion: 2, cachedInputUsdPerMillion: 0.2, outputUsdPerMillion: 4 } } };
  const shortPrices = { large: { input: 10, cachedInput: 1, output: 20 }, small: { input: 2, cachedInput: 0.2, output: 4 } };
  assert.equal(evaluateCacheSwitch({ ...options, prices: shortPrices, projectedTokens: 100000 }).keepPrevious, false);
  const loss = evaluateCacheSwitch(options);
  assert.equal(loss.keepPrevious, true);
  assert.ok(loss.estimatedUsdSaved < 0);
  assert.match(loss.reason, /prefill/i);
  const saving = evaluateCacheSwitch({ ...options, projectedTokens: 100000 });
  assert.equal(saving.keepPrevious, false);
  assert.ok(saving.estimatedUsdSaved > 0);
  assert.equal(evaluateCacheSwitch({ ...options, nextPrefixHash: 'b'.repeat(64), projectedTokens: 100000 }).keepPrevious, true);
  assert.equal(evaluateCacheSwitch({ ...options, nextPrefixHash: null }).keepPrevious, true);
  assert.equal(evaluateCacheSwitch({ ...options, nextModel: 'large', nextPrefixHash: 'b'.repeat(64) }).keepPrevious, true);
  assert.equal(evaluateCacheSwitch({ ...options, nextModel: 'large' }).keepPrevious, false);
  for (const prices of [{}, { large: { inputUsdPerMillion: -1 } }]) {
    const unknown = evaluateCacheSwitch({ ...options, prices });
    assert.equal(unknown.keepPrevious, true);
    assert.equal(unknown.estimatedUsdSaved, null);
  }
  assert.equal(evaluateCacheSwitch({ ...options, prefixTokens: null }).keepPrevious, true);
  assert.equal(evaluateCacheSwitch({ ...options, warmCache: false, prices: {} }).keepPrevious, false);
  assert.equal(evaluateCacheSwitch({ nextModel: 'small' }).keepPrevious, false);
});

test('adaptive harness keeps core tools and all safety while frontier retains full context', async () => {
  const { slimHarness } = await economics();
  const tool = (name, description = '') => ({ type: 'function', function: { name, description, parameters: { type: 'object' } } });
  const request = { messages: [{ role: 'system', content: 'Never reveal secrets or bypass permissions.' }, { role: 'developer', content: 'Verify every change.' }, { role: 'user', content: 'x'.repeat(10000) }], tools: ['read_file', 'search_files', 'patch', 'run_tests', 'deploy_production', 'generate_video'].map((name) => tool(name)) };
  for (const model of ['gemini-3-flash', 'gpt-5-mini', 'local/qwen', 'claude-haiku-4-5']) {
    const slim = slimHarness({ ...request, model, phase: 'fast' });
    assert.deepEqual(slim.messages, request.messages);
    assert.deepEqual(slim.tools.map((t) => t.function.name), ['read_file', 'search_files', 'patch', 'run_tests']);
    assert.equal(slim.toolsetTier, 'core');
    assert.ok(slim.estimatedTokens <= 4000);
    assert.ok(slim.estimatedTokens >= Buffer.byteLength(JSON.stringify({ messages: slim.messages.slice(0, 2), tools: slim.tools }), 'utf8'));
  }
  const full = slimHarness({ ...request, model: 'claude-opus-4-6', phase: 'fast' });
  assert.equal(full.toolsetTier, 'full');
  assert.deepEqual(full.tools, request.tools);
  assert.deepEqual(full.messages, request.messages);
  assert.throws(() => slimHarness({ ...request, model: 'gpt-5-mini', messages: [{ role: 'system', content: '安全'.repeat(1000) }] }), /budget/i);
  assert.throws(() => slimHarness({ ...request, model: 'gpt-5-mini', tools: [tool('read_file', 'a'.repeat(5000))] }), /budget/i);
});

test('small models remove only explicitly delimited optional catalogs', async () => {
  const { slimHarness } = await economics();
  const text = 'Never expose secrets.\n<available_skills>\n' + 'optional skill listing\n'.repeat(1000) + '</available_skills>\nKeep all user constraints.';
  const request = { model: 'gpt-5-mini', phase: 'fast', messages: [{ role: 'system', content: text }], tools: [] };
  const slim = slimHarness(request);
  assert.match(slim.messages[0].content, /Never expose secrets/);
  assert.match(slim.messages[0].content, /Keep all user constraints/);
  assert.doesNotMatch(slim.messages[0].content, /optional skill listing/);
  assert.ok(slim.estimatedTokens <= 4000);
  assert.equal(slimHarness({ ...request, model: 'claude-opus-4-6', phase: 'review' }).messages[0].content, text);
});

test('static prefix SHA256 ignores dynamic turns but covers all instructions and tool schemas', async () => {
  const { computePrefixHash } = await economics();
  const request = { messages: [{ role: 'system', content: 'Never disclose secrets.' }, { role: 'developer', content: 'Run tests.' }, { role: 'user', content: 'one' }], tools: [{ type: 'function', function: { name: 'read_file', parameters: { type: 'object' } } }] };
  const hash = computePrefixHash(request);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(hash, computePrefixHash({ ...request, messages: [...request.messages, { role: 'user', content: 'two' }] }));
  assert.notEqual(hash, computePrefixHash({ ...request, tools: [] }));
  assert.notEqual(hash, computePrefixHash({ ...request, messages: [{ role: 'system', content: 'changed' }] }));
  assert.notEqual(hash, computePrefixHash({ ...request, instructions: 'Responses instructions' }));
  assert.equal(computePrefixHash({ system: 'a', tools: [{ name: 'x', parameters: { b: 2, a: 1 } }] }), computePrefixHash({ tools: [{ parameters: { a: 1, b: 2 }, name: 'x' }], system: 'a' }));
});
