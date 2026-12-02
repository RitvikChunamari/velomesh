import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (demo, file) => readFileSync(new URL(`../web/demos/${demo}/${file}`, import.meta.url), 'utf8');

for (const [demo, prefix] of [['pulseledger', 'pl'], ['kinetix', 'kx']]) {
  test(`${demo} provides a native system-font operating surface with accessible fallbacks`, () => {
    const html = read(demo, 'index.html');
    const css = read(demo, 'styles.css');
    assert.match(html, /<html[^>]*data-theme="light"/);
    assert.equal((html.match(/<h1[^>]*>/g) || []).length, 1);
    assert.match(html, /styles\.css\?v=apple-v5/);
    assert.match(html, /app\.js\?v=apple-v5/);
    assert.match(html, /Illustrative data/);
    assert.doesNotMatch(html + css, /Switzer|JetBrainsMono|Swiss|Polarity|text-transform:\s*uppercase/);
    assert.match(css, /-apple-system/);
    for (const color of ['#fff', '#f5f5f7', '#1d1d1f', '#6e6e73', '#0071e3']) assert.ok(css.includes(color), `${demo} uses ${color}`);
    for (const preference of ['prefers-reduced-motion', 'prefers-reduced-transparency', 'prefers-contrast']) assert.ok(css.includes(preference));
    assert.match(css, /:focus-visible/);
    assert.match(css, /min-width:\s*0/);
    assert.match(css, /overflow-x:\s*auto/);
    assert.match(html, new RegExp(`class="${prefix}-table-scroll"[^>]*tabindex="0"`));
    assert.match(html, new RegExp(`id="${prefix}-theme-toggle"[^>]*aria-pressed="false"`));
    assert.match(read(demo, 'app.js'), /event\.origin !== window\.location\.origin/);
    assert.match(read(demo, 'app.js'), /velomesh-theme/);
  });
}

test('treasury chart exposes its month readout to keyboard and assistive technology', () => {
  const html = read('pulseledger', 'index.html');
  const js = read('pulseledger', 'app.js');
  assert.match(html, /id="pl-runway-canvas"[^>]*tabindex="0"[^>]*role="slider"/);
  assert.ok(js.includes("canvas?.addEventListener('keydown'"));
  assert.ok(js.includes("canvas?.setAttribute('aria-valuenow'"));
});

test('Kinetix revisions expose a native keyboard action and redraw when motion is reduced', () => {
  const js = read('kinetix', 'app.js');
  assert.ok(js.includes('class="kx-revision-button"'), 'revision restore must be a native button');
  assert.match(js, /aria-pressed="\$\{r\.id === state\.activeRevId\}"/);
  assert.match(js, /renderUI\(\);\s+if \(reduced\) drawShaderFrame\(\);/);
});

test('shader field shaping offers bounded keyboard-equivalent spatial movement', () => {
  const html = read('kinetix', 'index.html');
  const js = read('kinetix', 'app.js');
  assert.match(html, /id="kx-shader-canvas"[^>]*tabindex="0"[^>]*aria-describedby="kx-field-help"/);
  assert.match(html, /id="kx-field-position"[^>]*aria-live="polite"/);
  assert.ok(js.includes("canvas?.addEventListener('keydown'"));
  const context = vm.createContext({ document: { addEventListener() {} } });
  vm.runInContext(js, context);
  const move = context.shapeFieldByKey;
  assert.equal(typeof move, 'function');
  const start = { x: .5, y: .5, active: false, vx: 0, vy: 0 };
  assert.equal(move(start, 'ArrowRight').x, .55);
  assert.equal(move(start, 'ArrowUp').y, .45);
  assert.equal(move(start, 'ArrowLeft', true).x, .35);
  assert.equal(move({ ...start, x: 1 }, 'ArrowRight').x, 1);
  assert.equal(move({ ...start, y: 0 }, 'ArrowUp').y, 0);
  assert.equal(move({ ...start, x: .9, y: .2 }, 'Home').x, .5);
  assert.equal(move(start, 'Tab'), null);
  assert.equal(start.active, false, 'do not mutate caller state');
});

test('segmented controls support arrow navigation and appearance state is announced', () => {
  for (const [demo, p] of [['pulseledger', 'pl'], ['kinetix', 'kx']]) {
    const js = read(demo, 'app.js');
    assert.match(js, /ArrowRight/);
    assert.match(js, /ArrowLeft/);
    assert.match(js, /setAttribute\('aria-pressed', String\(mode !== 'light'\)\)/);
    assert.ok(js.includes(`${p}-theme-toggle`));
  }
});
