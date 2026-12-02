import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readWeb = (name) => fs.readFileSync(path.join(ROOT, 'web', name), 'utf8');

test('homepage commits to the approved Black Signal product-page identity', () => {
  const html = readWeb('index.html');
  const css = readWeb('styles.css');
  assert.match(html, /class="product-hero"/);
  assert.match(html, /Keep your coding agent\.<br\s*\/> Route the work across models\./);
  assert.match(css, /--font:\s*-apple-system, BlinkMacSystemFont, system-ui,/);
  assert.match(css, /font-optical-sizing:\s*auto/);
  assert.match(html, /class="product-window"/);
  for (const token of ['--bg: #000000', '--surface: #101010', '--ink: #f3f3f2', '--ink-secondary: #bcbcbc', '--brand: #d4efbe']) {
    assert.ok(css.includes(token), `approved token ${token}`);
  }
  assert.match(css, /-apple-system[^;]*system-ui/);
  assert.doesNotMatch(html + css, /Switzer|Cobalt-Iris|Swiss|lattice-mesh|halftone|background-clip:\s*text|@font-face/i);
  assert.doesNotMatch(css, /font-size:\s*(?:[0-9]|1[01])px\b/);
  assert.doesNotMatch(html, /<canvas/);
  assert.equal((html.match(/data-chapter=/g) || []).length, 6, 'six distinct editorial chapters');
});

test('v5 safeguards use native progressive disclosure without losing caveats', () => {
  const html = readWeb('index.html');
  const section = html.match(/<section id="v5-engine"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  for (const text of [
    'Prefix-locked sessions', 'HTTP 409', 'not proof of a provider cache hit',
    'Strict routing &amp; adaptive harness', 'HTTP 503', '--simulate', '4,000-token',
    'Empirical routing', 'Five verified, priced observations', 'skipped-only',
    'AGENT_FUSION_ENABLE_CHECKS=1', 'Rule lock', 'sync-rules --check',
    'Adversarial verification', 'cross-family review', 'not an OS sandbox',
    'no live prices are bundled', 'additionalContext'
  ]) assert.ok(section.includes(text), `v5 must explain ${text}`);
  assert.equal((section.match(/<details\b/g) || []).length, 5);
  assert.equal((section.match(/<summary\b/g) || []).length, 5);
});

test('product demonstration distinguishes examples from live execution', () => {
  const html = readWeb('index.html');
  const js = readWeb('app.js');
  assert.match(html, /illustrative, not live host telemetry/i);
  assert.match(html, /does not generate or verify a project/);
  assert.match(html, /does not inspect your installed skills or execute hooks/);
  assert.match(html, /heuristic/i);
  assert.doesNotMatch(js, /\[PASS\]|Clarity 38% -> 97%|1,050 unique platform skills/);
  assert.match(html, /blueprint only/i);
  assert.match(js, /demoBlock\.hidden = !hasDemo/);
});

test('installer, navigation, routing, tools and two embedded demos remain addressable', () => {
  const html = readWeb('index.html');
  for (const id of [
    'site-navbar', 'nav-panel-capabilities', 'nav-panel-harnesses', 'mobile-nav-drawer',
    'drawer-open-btn', 'drawer-close-btn', 'theme-toggle-btn', 'install-section',
    'install-cmd-code', 'copy-install-btn', 'copy-status-live', 'model-orchestrator',
    'orch-action-logo', 'orch-cycle-btn', 'orch-active-model', 'super-tool-lab',
    'prompt-optimizer-console', 'optimizer-raw-input', 'optimizer-output-view',
    'hooks-pack-matrix', 'hook-trace-output', 'execution-flow', 'workbench',
    'workbench-live-demo', 'workbench-demo-frame', 'vision-spec', 'closing-cta', 'site-footer'
  ]) assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  for (const demo of ['pulseledger', 'kinetix']) {
    assert.ok(readWeb('app.js').includes(`./demos/${demo}/index.html`));
    assert.ok(fs.existsSync(path.join(ROOT, 'web/demos', demo, 'index.html')));
  }
  assert.equal((html.match(/data-orch-turn=/g) || []).length, 4);
  assert.equal((html.match(/data-orch-harness=/g) || []).length, 5);
  assert.equal((html.match(/data-layer=/g) || []).length, 6);
  assert.equal((html.match(/data-hook-id=/g) || []).length, 5);
});

test('accessibility covers keyboard, contrast, motion, transparency and useful copy errors', () => {
  const html = readWeb('index.html');
  const css = readWeb('styles.css');
  const js = readWeb('app.js');
  for (const query of ['prefers-reduced-motion: reduce', 'prefers-reduced-transparency: reduce', 'prefers-contrast: more', 'forced-colors: active']) assert.ok(css.includes(query), query);
  assert.match(css, /:focus-visible/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /class="skip-link"/);
  assert.match(js, /\.inert\s*=/);
  assert.match(js, /e\.key === 'Tab'/);
  assert.match(js, /ArrowLeft/);
  assert.match(js, /Clipboard unavailable/);
  assert.match(js, /querySelectorAll\('\[data-orch-turn\]'\)/, 'hook controls must not change orchestration phases');
  assert.doesNotMatch(js, /fibonacciSphere|initLatticeHeroMesh|initHalftoneWordmarkFooter|initBentoModules/);
});

test('vision heuristic handles empty, vague and elaborated input without treating it as real verification', () => {
  const context = vm.createContext({ document: { addEventListener() {} } });
  vm.runInContext(readWeb('app.js'), context);
  const score = (value) => vm.runInContext(`scoreVisionClarity(${JSON.stringify(value)})`, context);
  assert.equal(score('').ready, false);
  assert.equal(score('make an app').ready, false);
  const rich = score('Build a treasury dashboard for startup CFO teams with interactive cashflow forecast, Stripe webhook billing, PostgreSQL RLS API schema and a minimal white system interface.');
  assert.equal(rich.ready, true);
  for (const key of ['domainScore', 'workflowScore', 'aestheticScore']) assert.ok(rich[key] >= 0 && rich[key] <= 100);
});

test('homepage bootstrap initializes AMOLED dark theme even with no optional widgets', () => {
  let bootstrap;
  const document = {
    addEventListener(name, callback) { if (name === 'DOMContentLoaded') bootstrap = callback; },
    getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
    documentElement: { dataset: {} }, body: { style: {} }
  };
  const window = { location: { origin: 'http://localhost' }, matchMedia() { return { matches: false, addEventListener() {} }; } };
  vm.runInContext(readWeb('app.js'), vm.createContext({ document, window }));
  assert.equal(typeof bootstrap, 'function');
  assert.doesNotThrow(() => bootstrap());
  assert.equal(document.documentElement.dataset.theme, 'dark');
});

test('the first product section contains the routing trace and its fixed example task', () => {
  const html = readWeb('index.html');
  const hero = html.match(/<section class="product-hero"[\s\S]*?<\/section>/)?.[0] || '';
  assert.match(hero, /Simulation/);
  assert.match(hero, /Add CSV export to the dashboard/);
  assert.match(hero, /id="routing-detail"/);
  assert.match(hero, /id="orch-active-reason"/);
  assert.match(hero, /href="#install-section"[^>]*>Install VeloMesh/);
});

test('cycling a routing phase moves its keyboard tab stop with the selection', () => {
  const makeButton = (index) => ({
    dataset: { orchTurn: String(index) }, tabIndex: index === 0 ? 0 : -1,
    attributes: {}, handlers: {}, classList: { toggle() {} },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this.handlers[name] = callback; }
  });
  const turns = Array.from({ length: 4 }, (_, index) => makeButton(index));
  const cycle = makeButton(0);
  const reason = { textContent: '' };
  const model = { textContent: '' };
  const document = {
    addEventListener() {},
    getElementById(id) { return { 'orch-cycle-btn': cycle, 'orch-active-reason': reason, 'orch-active-model': model }[id] || null; },
    querySelectorAll(selector) { return selector === '[data-orch-turn]' ? turns : []; }
  };
  const context = vm.createContext({ document });
  vm.runInContext(readWeb('app.js'), context);
  vm.runInContext('initModelOrchestratorAction()', context);
  assert.match(reason.textContent, /columns/);
  const firstModel = model.textContent;
  cycle.handlers.click();
  assert.match(reason.textContent, /filter/);
  assert.notEqual(firstModel, model.textContent);
  assert.equal(turns[1].attributes['aria-selected'], 'true');
  assert.equal(turns[1].tabIndex, 0);
  assert.equal(turns[0].tabIndex, -1);
});

test('successful copy clears its transient feedback after the confirmation', async () => {
  const feedback = { id: 'global-copy-status', textContent: '' };
  const button = { textContent: 'Copy Spec' };
  let timeout;
  const context = vm.createContext({
    document: { addEventListener() {}, getElementById() { return feedback; } },
    navigator: { clipboard: { async writeText() {} } },
    setTimeout(callback) { timeout = callback; return 1; }, clearTimeout() {}
  });
  vm.runInContext(readWeb('app.js'), context);
  context.button = button;
  await vm.runInContext("copyText('example', button, 'Copy Spec', null, null)", context);
  assert.equal(button.textContent, 'Copied');
  assert.equal(feedback.textContent, 'Copied to clipboard.');
  timeout();
  assert.equal(button.textContent, 'Copy Spec');
  assert.equal(feedback.textContent, '');
});

test('SEO, real VeloMesh branding and existing Cloudflare protections remain intact', () => {
  const html = readWeb('index.html');
  assert.ok(html.includes('href="https://velomesh.pages.dev/"'));
  assert.ok(html.includes('content="https://velomesh.pages.dev/brand/og-card.png?v=black-signal-v1"'));
  assert.ok(html.includes('href="./styles.css?v=black-signal-v1"'));
  assert.ok(html.includes('src="./app.js?v=black-signal-v1"'));
  assert.ok(html.includes('src="./demos/pulseledger/index.html?v=apple-v5"'));
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'));
  assert.ok(html.includes('velomesh-icon-tile.svg'));
  assert.doesNotMatch(html, /fonts.googleapis.com|preload[^>]*as="font"/);
  for (const asset of ['velomesh-mark.svg', 'velomesh-icon-tile.svg', 'velomesh-wordmark.svg', 'favicon-64.png', 'apple-touch-icon.png', 'og-card.png']) assert.ok(fs.existsSync(path.join(ROOT, 'web/brand', asset)));
  for (const header of ['X-Content-Type-Options: nosniff', 'X-Frame-Options: SAMEORIGIN', 'Strict-Transport-Security:', 'Content-Security-Policy:', 'Cache-Control: public, max-age=31536000, immutable']) assert.ok(readWeb('_headers').includes(header));
  for (const demo of ['pulseledger', 'kinetix']) {
    assert.ok(readWeb('_redirects').includes(`/${demo} /demos/${demo}/ 301`));
    assert.ok(readWeb('sitemap.xml').includes(`https://velomesh.pages.dev/demos/${demo}/`));
  }
});

test('homepage is visible without motion and animates routing only after a phase change', () => {
  const html = readWeb('index.html');
  const css = readWeb('styles.css');
  const js = readWeb('app.js');
  assert.doesNotMatch(html + css + js, /vm-preloader|hero-motion-stage|scroll-progress-bar|magnetic-cta|data-reveal|initMotionChoreography/);
  assert.doesNotMatch(css, /animation:[^;{}]*infinite|transition:\s*all\b/i);
  assert.match(html, /data-route-pulse="architecture"/);
  assert.match(css, /\.routing-scene\.is-routing\[data-phase=/);
  assert.match(js, /pulseMotionClass\(scene, 'is-routing'/);
  assert.match(js, /prefers-reduced-motion: reduce/);
});

test('Pages and the docs fallback ship identical homepage assets', () => {
  for (const file of ['index.html', 'styles.css', 'app.js', 'brand/og-card.svg', 'brand/og-card.png']) {
    assert.deepEqual(fs.readFileSync(path.join(ROOT, 'web', file)), fs.readFileSync(path.join(ROOT, 'docs', file)));
  }
});
