import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const FIELDS = ['timestamp', 'repo_hash', 'phase', 'model', 'toolset_tier', 'cache_hit', 'verification_passed', 'latency_ms', 'post_cache_cost_usd'];
const OPTIONAL_FIELDS = ['receipt_id', 'sample_id'];
const PHASES = new Set(['architecture', 'security', 'frontend', 'implementation', 'fast', 'review']);
const nonnegative = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function canonicalRepo(repoPath) {
  if (typeof repoPath !== 'string' || !path.isAbsolute(repoPath)) throw new TypeError('repoPath must be an existing absolute directory');
  const root = fs.realpathSync(repoPath);
  if (!fs.statSync(root).isDirectory()) throw new TypeError('repoPath must be a directory');
  return root;
}

export function repoHash(repoPath) {
  return createHash('sha256').update(canonicalRepo(repoPath), 'utf8').digest('hex');
}

function ledgerPath(repoPath, create = false) {
  const dir = path.join(canonicalRepo(repoPath), '.velomesh');
  if (create) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    const stat = fs.lstatSync(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Unsafe ledger directory');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return path.join(dir, 'routing-ledger.jsonl');
}

/** Strict metadata-only schema; null means not actually observed. */
export function validateRoutingRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return false;
  if (Object.keys(record).some((key) => !FIELDS.includes(key) && !OPTIONAL_FIELDS.includes(key)) || FIELDS.some((key) => !Object.hasOwn(record, key))) return false;
  if (OPTIONAL_FIELDS.some((key) => Object.hasOwn(record, key))) {
    if (typeof record.receipt_id !== 'string' || !/^[A-Za-z0-9._:-]{1,200}$/.test(record.receipt_id) || !/^[a-f0-9]{64}$/.test(record.sample_id) || typeof record.verification_passed !== 'boolean') return false;
  }
  if (typeof record.timestamp !== 'string' || !Number.isFinite(Date.parse(record.timestamp))) return false;
  if (new Date(record.timestamp).toISOString() !== record.timestamp) return false;
  if (!/^[a-f0-9]{64}$/.test(record.repo_hash) || !PHASES.has(record.phase)) return false;
  if (typeof record.model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,199}$/.test(record.model)) return false;
  if (!['core', 'full'].includes(record.toolset_tier)) return false;
  if (![null, true, false].includes(record.cache_hit) || ![null, true, false].includes(record.verification_passed)) return false;
  return ['latency_ms', 'post_cache_cost_usd'].every((key) => record[key] === null || nonnegative(record[key]));
}

/** Append one actual execution receipt. Never call this with projected costs. */
export function appendRoutingRecord(repoPath, record) {
  if (!record || typeof record !== 'object' || Array.isArray(record) || Object.keys(record).some((key) => !FIELDS.includes(key) && !OPTIONAL_FIELDS.includes(key))) throw new TypeError('Invalid routing record fields');
  const hash = repoHash(repoPath);
  const entry = {
    timestamp: new Date().toISOString(), repo_hash: hash,
    cache_hit: null, verification_passed: null, latency_ms: null, post_cache_cost_usd: null,
    ...record
  };
  if (!validateRoutingRecord(entry) || entry.repo_hash !== hash) throw new TypeError('Invalid routing record');
  const file = ledgerPath(repoPath, true);
  const fd = fs.openSync(file, fs.constants.O_APPEND | fs.constants.O_CREAT | fs.constants.O_RDWR | (fs.constants.O_NOFOLLOW || 0), 0o600);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('Unsafe ledger file');
    const tail = Buffer.alloc(1);
    if (stat.size) fs.readSync(fd, tail, 0, 1, stat.size - 1);
    // Recover a torn final append without rewriting any prior byte.
    const separator = stat.size && tail[0] !== 10 ? '\n' : '';
    fs.writeSync(fd, separator + JSON.stringify(entry) + '\n');
  } finally {
    fs.closeSync(fd);
  }
  return entry;
}

/**
 * Return a candidate model ID, or null for cold start. Candidates must already
 * be policy-qualified and reachable. Five verified, priced observations are
 * mandatory; observed failures disqualify a model instead of being hidden by
 * cherry-picking successful rows. Unknown outcomes/costs contribute no evidence.
 */
export function chooseEmpiricalModel(repoPath, phase, candidates = []) {
  const allowed = new Set(candidates.map((candidate) => typeof candidate === 'string' ? candidate : candidate?.model || candidate?.selectedModel || candidate?.id));
  const groups = new Map();
  for (const row of effectiveRows(readRoutingLedger(repoPath))) {
    if (row.phase !== phase || !allowed.has(row.model)) continue;
    if (!groups.has(row.model)) groups.set(row.model, { count: 0, total: 0, failed: false });
    const group = groups.get(row.model);
    if (row.verification_passed === false) group.failed = true;
    if (row.verification_passed === true && nonnegative(row.post_cache_cost_usd)) {
      group.count++;
      group.total += row.post_cache_cost_usd;
    }
  }
  const qualified = [...groups].filter(([, group]) => !group.failed && group.count >= 5 && Number.isFinite(group.total));
  qualified.sort(([a, x], [b, y]) => x.total / x.count - y.total / y.count || a.localeCompare(b));
  return qualified[0]?.[0] || null;
}

function sampleId(row, index) {
  return createHash('sha256').update(JSON.stringify([index, row])).digest('hex');
}

// A verification row is an append-only update, not another billed execution.
// Join only to a preceding, matching sample and retain its original telemetry.
function effectiveRows(rows) {
  const samples = new Map();
  const receipts = new Set();
  rows.forEach((row, index) => {
    if (!row.receipt_id) {
      samples.set(sampleId(row, index), { ...row });
      return;
    }
    const sample = samples.get(row.sample_id);
    if (!sample || sample.verification_passed !== null || sample.model !== row.model || sample.phase !== row.phase || receipts.has(row.receipt_id)) return;
    receipts.add(row.receipt_id);
    sample.verification_passed = row.verification_passed;
  });
  return [...samples.values()];
}

/**
 * Trusted verification integration only: caller must validate a real qualifying
 * receipt first. Joins the latest still-unverified execution; null if none.
 * receiptId is unique, and a sample cannot be verified twice. Actual execution
 * cost/cache/latency stay unchanged; latencyMs is accepted for validation only.
 */
export function recordVerificationOutcome(repoPath, { model, phase, verificationPassed, latencyMs, receiptId } = {}) {
  if (typeof verificationPassed !== 'boolean' || typeof receiptId !== 'string' || !/^[A-Za-z0-9._:-]{1,200}$/.test(receiptId) || (latencyMs !== undefined && latencyMs !== null && !nonnegative(latencyMs))) throw new TypeError('Invalid verification receipt');
  const lock = ledgerPath(repoPath, true) + '.verification.lock';
  const fd = fs.openSync(lock, 'wx', 0o600);
  try {
    const rows = readRoutingLedger(repoPath);
    if (rows.some((row) => row.receipt_id === receiptId)) throw new Error('Duplicate verification receipt');
    const consumed = new Set(rows.filter((row) => row.receipt_id).map((row) => row.sample_id));
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      const id = sampleId(row, i);
      if (row.receipt_id || row.verification_passed !== null || row.model !== model || row.phase !== phase || consumed.has(id)) continue;
      return appendRoutingRecord(repoPath, { ...row, timestamp: new Date().toISOString(), verification_passed: verificationPassed, receipt_id: receiptId, sample_id: id });
    }
    return null;
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}

/** HUD totals cover observed values only; denominators expose missing data. */
export function routingLedgerStats(repoPath) {
  const rows = effectiveRows(readRoutingLedger(repoPath));
  const costs = rows.filter((row) => nonnegative(row.post_cache_cost_usd));
  const latency = rows.filter((row) => nonnegative(row.latency_ms));
  const cache = rows.filter((row) => typeof row.cache_hit === 'boolean');
  return {
    totalRecords: rows.length,
    samples: rows.length,
    verifiedRecords: rows.filter((row) => row.verification_passed === true).length,
    knownCostRecords: costs.length,
    totalCostUsd: costs.length ? costs.reduce((sum, row) => sum + row.post_cache_cost_usd, 0) : null,
    cacheObservedRecords: cache.length,
    cacheHitRate: cache.length ? cache.filter((row) => row.cache_hit).length / cache.length : null,
    avgLatencyMs: latency.length ? latency.reduce((sum, row) => sum + row.latency_ms, 0) / latency.length : null,
    savingsUsd: null
  };
}

export function readRoutingLedger(repoPath) {
  const hash = repoHash(repoPath);
  const file = ledgerPath(repoPath);
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('Unsafe ledger file');
    const rows = [];
    for (const line of fs.readFileSync(fd, 'utf8').split('\n')) {
      try {
        const row = JSON.parse(line);
        if (validateRoutingRecord(row) && row.repo_hash === hash) rows.push(row);
      } catch { /* Ignore partial or corrupt lines, never treat them as evidence. */ }
    }
    return rows;
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}
