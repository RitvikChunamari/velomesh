import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const WEB_DIR = path.resolve(__dirname, '../web');

function readWeb(name) {
  return fs.readFileSync(path.join(WEB_DIR, name), 'utf8');
}

test('v5 engine explains safeguards, evidence and limitations', () => {
  const html = readWeb('index.html');
  const section = html.match(/<section id="v5-engine"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section, 'v5 section exists');
  for (const text of [
    'Prefix-locked sessions', 'HTTP 409', 'not proof of a provider cache hit',
    'Strict routing &amp; adaptive harness', 'HTTP 503', '--simulate', '4,000-token',
    'Empirical routing', 'Five verified, priced observations', 'skipped-only',
    'AGENT_FUSION_ENABLE_CHECKS=1', 'Rule lock', 'sync-rules --check',
    'Adversarial verification', 'cross-family review', 'not an OS sandbox',
    'no live prices are bundled', 'additionalContext'
  ]) assert.ok(section.includes(text), `v5 section must explain ${text}`);
  assert.equal((section.match(/<article>/g) || []).length, 5);
  assert.ok(html.includes('href="#v5-engine"'));
  assert.ok(html.includes('illustrative, not live host telemetry'));
  assert.ok(html.includes('does not generate or verify a project'));
  for (const file of ['index.html', 'brand/og-card.svg', 'brand/velomesh-wordmark.svg', 'demos/pulseledger/index.html', 'demos/kinetix/index.html']) {
    assert.ok(!readWeb(file).includes('v4.4'), `${file} must not show stale version`);
  }
});

test('website removes all Berger Fohr navbar primitives, floating dock, and geometric symbol grid', () => {
  const html = readWeb('index.html');
  const css = readWeb('styles.css');
  const js = readWeb('app.js');

  for (const forbidden of [
    'bf-floating-dock',
    'primitive-circle',
    'primitive-square',
    'works-index',
    'work-mark-svg',
    'bf-menu-drawer',
    'Open construction grid'
  ]) {
    assert.ok(!html.includes(forbidden), `index.html must not contain ${forbidden}`);
    assert.ok(!css.includes(forbidden), `styles.css must not contain ${forbidden}`);
    assert.ok(!js.includes(forbidden), `app.js must not contain ${forbidden}`);
  }
});

test('website uses curated Cobalt-Iris and semantic phase palette with zero AI-slop tokens', () => {
  const html = readWeb('index.html');
  const css = readWeb('styles.css');
  const js = readWeb('app.js');
  const plCss = readWeb('demos/pulseledger/styles.css');
  const kxCss = readWeb('demos/kinetix/styles.css');

  for (const requiredToken of [
    '--brand: #5b67f1',
    '--brand-solid: #4a55d6',
    '--phase-arch: #9aa5ff',
    '--phase-ui: #5cc8f8',
    '--phase-fast: #eab364',
    '--phase-ok: #4cc38a',
    '--phase-warn: #f07575',
    ".orch-emblem-frame[data-phase='architecture']"
  ]) {
    assert.ok(css.includes(requiredToken), `styles.css must define ${requiredToken}`);
  }

  for (const bannedPattern of [
    '#b8180d',
    '#9e1309',
    '#d97757',
    '#00ff00',
    'background-clip: text',
    'Plus Jakarta Sans',
    'Space Grotesk'
  ]) {
    assert.ok(!css.toLowerCase().includes(bannedPattern.toLowerCase()), `styles.css must not include AI-slop ${bannedPattern}`);
    assert.ok(!plCss.toLowerCase().includes(bannedPattern.toLowerCase()), `pulseledger/styles.css must not include AI-slop ${bannedPattern}`);
    assert.ok(!kxCss.toLowerCase().includes(bannedPattern.toLowerCase()), `kinetix/styles.css must not include AI-slop ${bannedPattern}`);
  }

  assert.ok(html.includes('velomesh-icon-tile.svg'), 'index.html must reference velomesh-icon-tile.svg brand mark');
  assert.ok(js.includes('[115, 126, 248]') && js.toLowerCase().includes('#5b67f1'), 'app.js hero/bento canvas must use curated Cobalt-Iris chroma');
});

test('website renders full 21st.dev Swiss visual sections and preserves workbench and vision clarity gate', () => {
  const html = readWeb('index.html');

  for (const sectionId of [
    'site-navbar',
    'nav-panel-capabilities',
    'nav-panel-harnesses',
    'lattice-mesh-canvas',
    'architecture-bento',
    'model-orchestrator',
    'orch-action-logo',
    'super-tool-lab',
    'prompt-optimizer-console',
    'optimizer-raw-input',
    'optimizer-output-view',
    'hooks-pack-matrix',
    'hook-trace-output',
    'execution-flow',
    'workbench',
    'workbench-live-demo',
    'workbench-demo-frame',
    'vision-spec',
    'closing-cta',
    'site-footer'
  ]) {
    assert.ok(html.includes(`id="${sectionId}"`), `index.html must include section #${sectionId}`);
  }

  assert.ok(html.includes('velomesh/auto'), 'index.html must showcase velomesh/auto virtual model selector');

  // Verify brand assets, favicons, OG image, and all skill thumbnail manifests exist
  for (const brandFile of [
    'velomesh-mark.svg',
    'velomesh-icon-tile.svg',
    'velomesh-wordmark.svg',
    'velomesh-action-badge.svg',
    'favicon-64.png',
    'apple-touch-icon.png',
    'og-card.png'
  ]) {
    assert.ok(fs.existsSync(path.join(WEB_DIR, 'brand', brandFile)), `brand asset ${brandFile} must exist`);
  }

  for (const rootAsset of [
    'assets/logo.svg',
    'assets/velomesh-icon-64.png',
    'assets/velomesh-icon-256.png',
    'assets/velomesh-icon-512.png',
    'agents/openai.yaml',
    'plugin.json',
    '.codex-plugin/plugin.json',
    '.claude-plugin/plugin.json'
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT_DIR, rootAsset)), `root branding file ${rootAsset} must exist`);
  }

  for (const skillName of [
    'prompt-architect',
    'rtk-token-diet',
    'supabase-rls-architect',
    'cloudflare-edge-workers',
    'stripe-webhooks-billing',
    'agent-hook-engineering'
  ]) {
    const skillDir = path.join(ROOT_DIR, 'skills', skillName);
    for (const rel of ['assets/logo.svg', 'assets/velomesh-icon-64.png', 'assets/velomesh-icon-256.png', 'agents/openai.yaml']) {
      assert.ok(fs.existsSync(path.join(skillDir, rel)), `skill ${skillName} must contain ${rel}`);
    }
  }

  // Verify embedded PulseLedger live demo assets exist and use Mercury Indigo + Emerald tokens
  const demoHtml = readWeb('demos/pulseledger/index.html');
  const demoCss = readWeb('demos/pulseledger/styles.css');
  const demoJs = readWeb('demos/pulseledger/app.js');
  for (const demoId of ['pl-navbar', 'pl-kpi-strip', 'pl-runway-canvas', 'pl-ledger-table', 'pl-btn-rls-attack']) {
    assert.ok(demoHtml.includes(`id="${demoId}"`), `PulseLedger demo must include #${demoId}`);
  }
  assert.ok(demoHtml.includes('velomesh-icon-tile.svg'), 'PulseLedger must include VeloMesh brand icon');
  assert.ok(demoCss.includes('--bg: #070a0f') && demoCss.includes('--pl-accent:') && demoCss.includes('--pl-pos:'), 'PulseLedger styles must use Navy-Slate + Mercury Indigo + Emerald palette');
  assert.ok(demoJs.includes('stepSpring') || demoJs.includes('tickSpring'), 'PulseLedger must implement damped spring cashflow physics');

  // Verify embedded Kinetix live demo assets exist and use Darkmatter Copper-Amber + Spectral Cyan tokens
  const kxHtml = readWeb('demos/kinetix/index.html');
  const kxCss = readWeb('demos/kinetix/styles.css');
  const kxJs = readWeb('demos/kinetix/app.js');
  for (const kxId of ['kx-navbar', 'kx-shader-canvas', 'kx-revision-table', 'kx-btn-r2-upload', 'kx-btn-crdt-conflict']) {
    assert.ok(kxHtml.includes(`id="${kxId}"`), `Kinetix demo must include #${kxId}`);
  }
  assert.ok(kxHtml.includes('velomesh-icon-tile.svg'), 'Kinetix must include VeloMesh brand icon');
  assert.ok(kxCss.includes('--bg: #09090c') && kxCss.includes('--kx-accent-solid:') && kxCss.includes('--kx-cyan:'), 'Kinetix styles must use Precision Carbon + Copper-Amber + Spectral Cyan palette');
  assert.ok(kxJs.includes('projectMomentum') && kxJs.includes('commitPostgresRevision'), 'Kinetix must implement momentum projection and revision commits');
});

test('website uses standalone velomesh.pages.dev domain, self-hosted fonts, and Cloudflare edge headers', () => {
  const html = readWeb('index.html');
  const plHtml = readWeb('demos/pulseledger/index.html');
  const kxHtml = readWeb('demos/kinetix/index.html');
  const headers = readWeb('_headers');
  const redirects = readWeb('_redirects');
  const robots = readWeb('robots.txt');
  const sitemap = readWeb('sitemap.xml');
  const ogSvg = readWeb('brand/og-card.svg');

  assert.ok(html.includes('href="https://velomesh.pages.dev/"'), 'index.html must set canonical URL to https://velomesh.pages.dev/');
  assert.ok(html.includes('content="https://velomesh.pages.dev/brand/og-card.png"'), 'index.html must point OG/Twitter image to velomesh.pages.dev');
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'), 'index.html must include summary_large_image Twitter card');
  assert.ok(ogSvg.includes('velomesh.pages.dev') && !ogSvg.includes('ritvikchunamari.github.io'), 'og-card.svg must display velomesh.pages.dev');

  // Zero render-blocking third-party Google Fonts stylesheets; self-hosted variable JetBrains Mono + Switzer
  for (const [label, doc] of [['index.html', html], ['pulseledger/index.html', plHtml], ['kinetix/index.html', kxHtml]]) {
    assert.ok(!doc.includes('fonts.googleapis.com'), `${label} must not depend on render-blocking fonts.googleapis.com`);
    assert.ok(doc.includes('JetBrainsMono-Variable-latin.woff2'), `${label} must preload self-hosted JetBrainsMono-Variable-latin.woff2`);
  }
  assert.ok(fs.existsSync(path.join(WEB_DIR, 'fonts', 'JetBrainsMono-Variable-latin.woff2')), 'JetBrainsMono-Variable-latin.woff2 must exist');

  // Cloudflare Pages edge headers & SEO routing
  for (const requiredHeader of [
    'X-Content-Type-Options: nosniff',
    'X-Frame-Options: SAMEORIGIN',
    'Strict-Transport-Security:',
    'Content-Security-Policy:',
    'Cache-Control: public, max-age=31536000, immutable'
  ]) {
    assert.ok(headers.includes(requiredHeader), `_headers must define ${requiredHeader}`);
  }
  assert.ok(redirects.includes('/pulseledger /demos/pulseledger/ 301'), '_redirects must map /pulseledger shortcut');
  assert.ok(redirects.includes('/kinetix /demos/kinetix/ 301'), '_redirects must map /kinetix shortcut');
  assert.ok(robots.includes('https://velomesh.pages.dev/sitemap.xml'), 'robots.txt must reference velomesh.pages.dev sitemap');
  assert.ok(sitemap.includes('https://velomesh.pages.dev/demos/pulseledger/'), 'sitemap.xml must include PulseLedger demo');
  assert.ok(sitemap.includes('https://velomesh.pages.dev/demos/kinetix/'), 'sitemap.xml must include Kinetix demo');
});
