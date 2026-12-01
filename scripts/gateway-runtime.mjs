// Stateful gateway policy; provider execution remains in gateway.mjs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { computePrefixHash, appendDynamicContext, evaluateCacheSwitch, slimHarness } from './cache-economics.mjs';
import { appendRoutingRecord } from './routing-ledger.mjs';
import { isModelAllowedForTier } from './model-router.mjs';

export const RECEIPT_FIELDS = ['intended_tier', 'selected_model', 'fallback_reason', 'escalation_event', 'cache_preserved', 'estimated_usd_saved'];
export function setReceiptHeaders(res, receipt) {
  for (const key of RECEIPT_FIELDS) res.setHeader(`X-VeloMesh-${key.replaceAll('_', '-')}`, String(receipt[key] ?? 'unknown').replace(/[^\x20-\x7e]/g, '').slice(0, 180));
}

export function appendAudit(repoPath, receipt) {
  const dir = path.join(repoPath, '.velomesh');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (fs.lstatSync(dir).isSymbolicLink()) throw new Error('Unsafe telemetry directory');
  const file = path.join(dir, 'gateway-telemetry.jsonl');
  const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | (fs.constants.O_NOFOLLOW || 0), 0o600);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('Unsafe telemetry file');
    fs.writeSync(fd, JSON.stringify(receipt) + '\n');
  } finally { fs.closeSync(fd); }
}

function costFromUsage(usage, model, prices) {
  if (Number.isFinite(usage?.postCacheCostUsd) && usage.postCacheCostUsd >= 0) return usage.postCacheCostUsd;
  const p = prices?.[model];
  if (usage?.cacheCreationTokens > 0 && !Number.isFinite(p?.cacheWrite)) return null;
  if (!p || !['input', 'cachedInput', 'output'].every(k => Number.isFinite(p[k]) && p[k] >= 0) || !Number.isFinite(usage?.inputTokens) || !Number.isFinite(usage?.outputTokens) || !Number.isFinite(usage?.cachedTokens)) return null;
  return (Math.max(0, usage.inputTokens - usage.cachedTokens) * p.input + usage.cachedTokens * p.cachedInput + usage.outputTokens * p.output + (usage.cacheCreationTokens || 0) * ((p.cacheWrite ?? p.input) - p.input)) / 1e6;
}

export function createTurnRuntime(options, selectRoute, execute) {
  const sessions = new Map();
  const busy = new Set();
  const repoPath = path.resolve(options.repoPath || process.cwd());
  const env = options.env || process.env;
  const failClosedTiers = [...new Set(['architecture', 'security', ...(options.failClosedTiers || [])])];
  const prices = options.prices || (env.VELOMESH_MODEL_PRICES ? JSON.parse(env.VELOMESH_MODEL_PRICES) : {});
  return async function run(body, messages, req, res) {
    const start = Date.now();
    const sessionId = String(req.headers['x-velomesh-session-id'] || body.session_id || crypto.randomUUID());
    if (sessionId.length > 256) throw Object.assign(new Error('Session identifier too long'), { statusCode: 400 });
    if (busy.has(sessionId)) throw Object.assign(new Error('Concurrent turn in session; retry after completion'), { statusCode: 409 });
    busy.add(sessionId);
    try {
      for (const [key, value] of sessions) if (Date.now() - value.updated > 3600000) sessions.delete(key);
      const previous = sessions.get(sessionId);
      const originalHash = computePrefixHash({ messages, tools: body.tools || [] });
      if (previous?.warm && previous.originalHash !== originalHash) throw Object.assign(new Error('Warm session static prefix changed; start a new session explicitly'), { statusCode: 409, fallbackReason: 'prefix_drift_blocked' });
      const forceSim = Boolean(options.simulate);
      let decision = selectRoute({ messages, prompt: typeof body.prompt === 'string' ? body.prompt : '', requestedModel: body.model || 'velomesh/auto', previousModel: previous?.model || req.headers['x-velomesh-previous-model'] || body.previousModel || null, previousFamily: previous?.family || req.headers['x-velomesh-previous-family'] || body.previousFamily || null, checkClis: options.checkClis ?? !forceSim, env, homeDir: options.homeDir, repoPath, record: options.record !== false });
      const intendedTier = decision.phase;
      const protectedPhase = decision.policyPhase || (/\b(security|vulnerabilities|credential|authentication|rls)\b/i.test(JSON.stringify(messages)) && decision.phase === 'review' ? 'security' : intendedTier);
      res.routingReceipt.intended_tier = intendedTier;
      res.routingReceipt.selected_model = decision.selectedModel;
      if (!isModelAllowedForTier(decision.selectedModel, protectedPhase, failClosedTiers)) throw Object.assign(new Error('Fail-closed tier refuses weak model'), { statusCode: 503, fallbackReason: 'tier_downgrade_blocked' });
      let harness = slimHarness({ messages, tools: body.tools || [], model: decision.selectedModel, phase: decision.phase });
      let prefixHash = computePrefixHash(harness);
      let economics = { estimatedUsdSaved: 0, reason: null };
      if (previous?.warm) {
        economics = evaluateCacheSwitch({ previousModel: previous.model, nextModel: decision.selectedModel, warmCache: true, previousPrefixHash: previous.prefixHash, nextPrefixHash: prefixHash, prefixTokens: previous.prefixTokens, projectedTokens: Number.isFinite(body.max_tokens) ? body.max_tokens : 4096, prices });
        if (economics.keepPrevious) {
          if (!isModelAllowedForTier(previous.model, protectedPhase, failClosedTiers)) throw Object.assign(new Error('Protected tier requires fresh isolated session; warm orchestrator is not qualified'), { statusCode: 409, fallbackReason: 'tier_escalation_requires_new_session' });
          decision = { ...decision, ...previous.route, phase: intendedTier, switched: false, switchReason: economics.reason || 'Warm prefix retained' };
          harness = slimHarness({ messages, tools: body.tools || [], model: previous.model, phase: previous.harnessPhase });
          prefixHash = computePrefixHash(harness);
        }
        if (prefixHash !== previous.prefixHash) throw Object.assign(new Error('Warm transmitted prefix mutation blocked'), { statusCode: 409, fallbackReason: 'prefix_drift_blocked' });
        // Failover to a different model cannot silently consume a warm prefix.
        if (decision.selectedModel === previous.model) decision = { ...decision, fallbackChain: [] };
      }
      const dynamic = [body.dynamic_context, body.hook_context, body.optimizer_context].filter(x => typeof x === 'string' && x.trim()).join('\n');
      if ((harness.toolsetTier === 'core' && harness.estimatedTokens + Buffer.byteLength(dynamic) > 4000) || Buffer.byteLength(dynamic) > 4000) throw Object.assign(new Error('Dynamic context exceeds 4000-byte tail budget'), { statusCode: 413 });
      const enriched = dynamic ? appendDynamicContext(harness.messages, dynamic) : harness.messages;
      const chosenTool = body.tool_choice?.function?.name || body.tool_choice?.name;
      if (chosenTool && !harness.tools.some(t => (t.function?.name || t.name) === chosenTool)) throw Object.assign(new Error('Requested tool was excluded by harness policy'), { statusCode: 400 });
      res.setHeader('X-VeloMesh-Prefix-Hash', prefixHash);
      res.setHeader('X-VeloMesh-Session-Id', sessionId);
      res.setHeader('X-VeloMesh-Toolset-Tier', harness.toolsetTier || 'full');
      Object.assign(res.routingReceipt, { selected_model: decision.selectedModel, fallback_reason: economics.reason || null, escalation_event: decision.switched ? 'model_switch' : null, cache_preserved: !previous || prefixHash === previous.prefixHash, estimated_usd_saved: economics.estimatedUsdSaved || 0 });
      setReceiptHeaders(res, res.routingReceipt);
      const execution = await execute({ ...decision, policyPhase: protectedPhase }, enriched, { simulate: forceSim, tools: harness.tools, toolChoice: body.tool_choice, temperature: body.temperature, topP: body.top_p, maxTokens: body.max_tokens || body.max_output_tokens, env, homeDir: options.homeDir, cwd: repoPath, failClosedTiers, harnessContextBytes: Buffer.byteLength(dynamic) });
      const simulated = execution.transport === 'simulator';
      const actualModel = execution.executedModel || decision.selectedModel;
      if (!isModelAllowedForTier(actualModel, protectedPhase, failClosedTiers)) throw Object.assign(new Error('Executor violated fail-closed model tier'), { statusCode: 503, fallbackReason: 'tier_downgrade_blocked' });
      const actualUpstream = execution.upstreamModel || actualModel;
      if (!isModelAllowedForTier(actualUpstream, protectedPhase, failClosedTiers)) throw Object.assign(new Error('Mapped upstream violates fail-closed tier'), { statusCode: 503, fallbackReason: 'tier_downgrade_blocked' });
      if (execution.prefixHash) prefixHash = execution.prefixHash;
      if (execution.toolsetTier) harness.toolsetTier = execution.toolsetTier;
      res.setHeader('X-VeloMesh-Prefix-Hash', prefixHash);
      res.setHeader('X-VeloMesh-Toolset-Tier', harness.toolsetTier);
      const cachedTokens = execution.usage?.cachedTokens;
      const cacheHit = simulated || !Number.isFinite(cachedTokens) ? null : cachedTokens > 0;
      const cost = simulated ? null : costFromUsage(execution.usage, actualUpstream, prices);
      const rate = prices[actualUpstream];
      const savings = !simulated && Number.isFinite(cachedTokens) && Number.isFinite(rate?.input) && Number.isFinite(rate?.cachedInput) ? Math.max(0, cachedTokens * (rate.input - rate.cachedInput) / 1e6) : null;
      Object.assign(res.routingReceipt, { cache_savings_usd: savings, selected_model: actualModel, fallback_reason: simulated ? 'explicit_simulation' : execution.failoverCount ? 'upstream_failover' : res.routingReceipt.fallback_reason, cache_preserved: !previous || (actualModel === previous.model && prefixHash === previous.prefixHash), cache_hit: cacheHit, post_cache_cost_usd: cost });
      setReceiptHeaders(res, res.routingReceipt);
      if (options.record !== false && !simulated) appendRoutingRecord(repoPath, { timestamp: new Date().toISOString(), phase: intendedTier, model: actualUpstream, toolset_tier: harness.toolsetTier || 'full', cache_hit: cacheHit, verification_passed: null, latency_ms: Date.now() - start, post_cache_cost_usd: cost });
      if (!simulated) {
        const actualRoute = actualModel === decision.selectedModel ? decision : (decision.fallbackChain || []).find(x => x.model === actualModel);
        if (actualRoute) sessions.set(sessionId, { originalHash, prefixHash, model: actualModel, family: actualRoute.selectedFamily || actualRoute.family, warm: cacheHit === true || execution.usage?.cacheCreationTokens > 0 || (previous?.warm && actualModel === previous.model), prefixTokens: Buffer.byteLength(JSON.stringify({ messages: harness.messages.filter(m => ['system', 'developer'].includes(m.role)), tools: harness.tools })), harnessPhase: previous?.warm && actualModel === previous.model ? previous.harnessPhase : intendedTier, route: { selectedModel: actualModel, upstreamModel: actualRoute.upstreamModel || actualModel, selectedFamily: actualRoute.selectedFamily || actualRoute.family, transport: actualRoute.transport, endpoint: actualRoute.endpoint, cliProvider: actualRoute.cliProvider }, updated: Date.now() });
        while (sessions.size > 1000) sessions.delete(sessions.keys().next().value);
      }
      return { decision: { ...decision, prefixHash, ...res.routingReceipt }, execution };
    } finally { busy.delete(sessionId); }
  };
}
