// Missing usage remains unknown: do not fabricate billable token counts.
const count = value => Number.isFinite(value) && value >= 0 ? value : null;
export function normalizeUsage(usage = {}, provider = 'openai') {
  if (provider === 'anthropic') {
    const uncached = count(usage.input_tokens);
    const cached = count(usage.cache_read_input_tokens);
    const created = count(usage.cache_creation_input_tokens);
    return { inputTokens: uncached === null ? null : uncached + (cached || 0) + (created || 0), outputTokens: count(usage.output_tokens), cachedTokens: cached, cacheCreationTokens: created || 0 };
  }
  return { inputTokens: count(usage.prompt_tokens ?? usage.input_tokens), outputTokens: count(usage.completion_tokens ?? usage.output_tokens), cachedTokens: count(usage.prompt_tokens_details?.cached_tokens ?? usage.input_tokens_details?.cached_tokens), cacheCreationTokens: count(usage.input_tokens_details?.cache_write_tokens) || 0 };
}
