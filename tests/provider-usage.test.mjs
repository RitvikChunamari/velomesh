import test from 'node:test';
import assert from 'node:assert/strict';

test('provider usage keeps unknown costs unknown and counts real cache tokens', async () => {
  const { normalizeUsage } = await import('../scripts/provider-usage.mjs');
  assert.deepEqual(normalizeUsage({ prompt_tokens: 100, completion_tokens: 0, prompt_tokens_details: { cached_tokens: 80 } }, 'openai'), { inputTokens: 100, outputTokens: 0, cachedTokens: 80, cacheCreationTokens: 0 });
  assert.deepEqual(normalizeUsage({ input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 80, cache_creation_input_tokens: 20 }, 'anthropic'), { inputTokens: 110, outputTokens: 5, cachedTokens: 80, cacheCreationTokens: 20 });
  assert.equal(normalizeUsage({}, 'openai').cachedTokens, null);
  assert.equal(normalizeUsage({}, 'openai').inputTokens, null);
});
