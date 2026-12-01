import { createHash } from 'node:crypto';

// Canonical object keys, but preserve array order and every content/tool field.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

function staticPrefix({ messages = [], tools = [], system, developer, instructions } = {}) {
  return {
    messages: messages.filter((m) => m?.role === 'system' || m?.role === 'developer'),
    tools,
    ...(system !== undefined ? { system } : {}),
    ...(developer !== undefined ? { developer } : {}),
    ...(instructions !== undefined ? { instructions } : {})
  };
}

/** Append lower-priority dynamic context without rewriting any preceding payload. */
export function appendDynamicContext(messages, context) {
  if (!Array.isArray(messages)) throw new TypeError('messages must be an array');
  if (typeof context !== 'string') throw new TypeError('context must be a string');
  const output = [...messages];
  if (!context) return output;
  let index = messages.length - 1;
  while (index >= 0 && messages[index]?.role !== 'user') index--;
  const last = messages[index];
  if (last?.role === 'user' && (typeof last.content === 'string' || Array.isArray(last.content))) {
    const content = typeof last.content === 'string' ? `${last.content}\n\n${context}` : [...last.content, { type: 'text', text: context }];
    output[index] = { ...last, content };
  } else {
    // No user message exists: create one rather than touching system/tool payloads.
    output.push({ role: 'user', content: context });
  }
  return output;
}

const nonnegative = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/**
 * Prices are caller-configured USD/million: inputUsdPerMillion,
 * cachedInputUsdPerMillion, outputUsdPerMillion. No provider price defaults.
 * projectedTokens is output tokens, or { inputTokens, outputTokens } for the
 * remaining continuation (excluding the cached prefix). This is a projection,
 * never an actual-cost receipt. Unknown warm-cache economics retain the model.
 */
export function evaluateCacheSwitch({ previousModel, nextModel, warmCache, previousPrefixHash, nextPrefixHash, prefixTokens, projectedTokens, prices = {} } = {}) {
  const result = (keepPrevious, reason, estimatedUsdSaved = null, extra = {}) => ({ keepPrevious, reason, estimatedUsdSaved, ...extra });
  if (!previousModel) return result(false, 'Cold start; no previous model');
  if (previousModel === nextModel && warmCache !== true) return result(false, 'Model unchanged', 0);
  if (warmCache === false) return result(false, 'No warm cache to preserve');
  if (warmCache !== true) return result(true, 'Cache state unknown; retain previous model');
  const hash = /^[a-f0-9]{64}$/;
  if (!hash.test(previousPrefixHash || '') || !hash.test(nextPrefixHash || '')) return result(true, 'Warm prefix hash unknown; retain previous model');
  if (previousPrefixHash !== nextPrefixHash) return result(true, 'Warm prefix changed; retain previous model and original prefix');
  if (previousModel === nextModel) return result(false, 'Model and warm prefix unchanged', 0);
  // Short names have the same explicit USD-per-million units.
  const rate = (price) => price && ({
    inputUsdPerMillion: price.inputUsdPerMillion ?? price.input,
    cachedInputUsdPerMillion: price.cachedInputUsdPerMillion ?? price.cachedInput,
    outputUsdPerMillion: price.outputUsdPerMillion ?? price.output
  });
  const previous = rate(prices?.[previousModel]);
  const next = rate(prices?.[nextModel]);
  const inputTokens = typeof projectedTokens === 'number' ? 0 : projectedTokens?.inputTokens;
  const outputTokens = typeof projectedTokens === 'number' ? projectedTokens : projectedTokens?.outputTokens;
  if (!previous || !next || ![prefixTokens, inputTokens, outputTokens, previous.inputUsdPerMillion, previous.cachedInputUsdPerMillion, previous.outputUsdPerMillion, next.inputUsdPerMillion, next.outputUsdPerMillion].every(nonnegative)) {
    return result(true, 'Unknown prices or token counts; retain warm model');
  }
  const continuationSavingsUsd = (inputTokens * (previous.inputUsdPerMillion - next.inputUsdPerMillion) + outputTokens * (previous.outputUsdPerMillion - next.outputUsdPerMillion)) / 1e6;
  const reprefillPenaltyUsd = Math.max(0, prefixTokens * (next.inputUsdPerMillion - previous.cachedInputUsdPerMillion) / 1e6);
  const savings = continuationSavingsUsd - reprefillPenaltyUsd;
  if (![continuationSavingsUsd, reprefillPenaltyUsd, savings].every(Number.isFinite)) return result(true, 'Unknown economics after numeric overflow');
  return result(savings <= 0, savings > 0 ? 'Projected savings exceed re-prefill penalty' : 'Re-prefill penalty outweighs projected savings', savings, { continuationSavingsUsd, reprefillPenaltyUsd });
}

// Exact tool names only: descriptions and names that merely contain 'read' do
// not authorize additional capabilities. Keep schemas intact, never truncate.
const CORE_TOOLS = new Set(['read_file', 'read', 'search_files', 'search', 'grep', 'glob', 'list_files', 'list_directory', 'write_file', 'write', 'edit_file', 'edit', 'patch', 'apply_patch', 'run_tests', 'test', 'terminal', 'bash', 'exec_command', 'execute_command']);

export function isSmallModel(model) {
  return /(?:^|[\/_.:-])(mini|nano|small|flash(?:_lite)?|haiku|luna|fast)(?:$|[\/_.:-])|^(?:local|ollama|lmstudio)[\/:]/i.test(String(model || ''));
}

/**
 * Budget is the static harness, not conversation/history. UTF-8 byte count plus
 * framing is deliberately conservative; bytes/4 is not safe for Unicode.
 * All instructions and user/tool history are retained verbatim. If immutable
 * safety/schema content cannot fit, fail closed rather than silently truncate.
 */
export function slimHarness({ messages = [], tools = [], model, phase, maxTokens = 4000, ...extra } = {}) {
  const compact = isSmallModel(model);
  const selectedMessages = compact ? messages.map(message => {
    if (!['system', 'developer'].includes(message.role)) return message;
    const strip = text => text.replace(/<(available_skills|skills_catalog|mcp_catalog|optional_context)>[\s\S]*?<\/\1>/gi, '');
    const content = typeof message.content === 'string' ? strip(message.content) : Array.isArray(message.content) ? message.content.map(part => typeof part?.text === 'string' ? { ...part, text: strip(part.text) } : part) : message.content;
    return { ...message, content };
  }) : [...messages];
  const selectedTools = compact ? tools.filter((t) => CORE_TOOLS.has(t?.function?.name || t?.name)) : [...tools];
  const prefix = staticPrefix({ ...extra, messages: selectedMessages, tools: selectedTools });
  const estimatedTokens = Buffer.byteLength(JSON.stringify(prefix), 'utf8') + 64 + prefix.messages.length * 16 + selectedTools.length * 16;
  const budget = nonnegative(maxTokens) ? Math.min(4000, maxTokens) : 4000;
  if (compact && estimatedTokens > budget) {
    const error = new Error('Core harness exceeds safe token budget; use a frontier model or reduce explicit instructions without truncation');
    error.code = 'HARNESS_BUDGET_EXCEEDED';
    error.estimatedTokens = estimatedTokens;
    throw error;
  }
  return { messages: selectedMessages, tools: selectedTools, toolsetTier: compact ? 'core' : 'full', estimatedTokens };
}

/** Hash the static request only, after harness selection and before tail enrichment. */
export function computePrefixHash(request = {}) {
  return createHash('sha256').update(JSON.stringify(canonical(staticPrefix(request))), 'utf8').digest('hex');
}
