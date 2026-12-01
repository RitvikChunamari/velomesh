import fs from 'node:fs';
import path from 'node:path';
import { routingLedgerStats, readRoutingLedger, chooseEmpiricalModel } from './routing-ledger.mjs';

export function renderLedgerHud(repoPath = process.cwd()) {
  const stats = routingLedgerStats(repoPath);
  const rows = readRoutingLedger(repoPath);
  const phases = [...new Set(rows.map(row => row.phase))].sort();
  const top = phases.map(phase => `${phase}:${chooseEmpiricalModel(repoPath, phase, rows.filter(row => row.phase === phase).map(row => row.model)) || 'cold-start'}`);
  let fallbackCount = 0, savings = 0, known = false, fd;
  try {
    const dir = path.join(fs.realpathSync(repoPath), '.velomesh');
    if (fs.lstatSync(dir).isSymbolicLink()) throw new Error('Unsafe telemetry path');
    fd = fs.openSync(path.join(dir, 'gateway-telemetry.jsonl'), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('Unsafe telemetry file');
    for (const line of fs.readFileSync(fd, 'utf8').split('\n')) {
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      if (row && Number.isFinite(row.cache_savings_usd) && row.cache_savings_usd >= 0) { savings += row.cache_savings_usd; known = true; }
      if (row && ['upstream_failover', 'upstream_unavailable', 'tier_downgrade_blocked', 'prefix_drift_blocked'].includes(row.fallback_reason)) fallbackCount++;
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  finally { if (fd !== undefined) fs.closeSync(fd); }
  const hit = stats.cacheHitRate === null ? 'n/a' : `${(stats.cacheHitRate * 100).toFixed(1)}%`;
  return `VeloMesh v5.0 | cache=${hit} | post-cache saved=${known ? '$' + savings.toFixed(6) : 'n/a'} | fallbacks=${fallbackCount} | top=${top.join(',') || 'cold-start'} | samples=${stats.samples}`;
}
