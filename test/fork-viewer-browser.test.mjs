import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findChrome } from '../archify/bin/visual-check.mjs';
import { desktopBrowser } from './helpers/desktop-browser.mjs';

const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'archify');
const chrome = process.env.ARCHIFY_CHROME ? findChrome() : null;

const INK = 'rgb(30, 41, 59)';
const INK_DARK = 'rgb(226, 232, 240)';
const UPSTREAM_EMPHASIS = 'rgb(5, 150, 105)';

const paint = `(() => {
  const style = (selector) => getComputedStyle(document.querySelector(selector));
  return { emphasis: style('path.a-emphasis').stroke, defaultWidth: style('path.a-default').strokeWidth,
    backendFill: style('[data-node-id] rect.c-backend').fill };
})()`;

test('fork-style viewer pages on the web-app example; classic keeps upstream', {
  skip: chrome ? false : 'Set ARCHIFY_CHROME to run real-browser fork viewer checks.',
}, async (t) => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'archify-fork-viewer-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  // fork.css only reaches fork-style pages; the test runners pin classic for upstream tests
  const render = (name, style) => {
    const output = path.join(scratch, `${name}.html`);
    const env = { ...process.env };
    delete env.ARCHIFY_FORK_STYLE;
    if (style) env.ARCHIFY_FORK_STYLE = style;
    execFileSync(process.execPath, [path.join(skillRoot, 'bin/archify.mjs'), 'render', 'architecture',
      path.join(skillRoot, 'examples/web-app.architecture.json'), output], { env });
    return output;
  };
  const fork = render('fork');
  const classic = render('classic', 'classic');

  const browser = desktopBrowser(chrome);
  t.after(() => browser.close());
  const session = await browser.sessionPromise;
  const send = (method, params = {}) => browser.cdp.send(method, params, session);
  async function run(expression) {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert.equal(result.exceptionDetails, undefined, result.exceptionDetails?.exception?.description);
    return result.result?.value;
  }
  async function open(url) {
    const loaded = browser.cdp.waitFor('Page.loadEventFired', session);
    await send('Page.navigate', { url });
    await loaded;
  }
  await browser.cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' });
  // every page starts as a first-time reader, and every svg blob is kept so the raster path's intermediate svg is checked too
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    try { localStorage.clear(); } catch (_) {}
    window.svgBlobs = [];
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { if (blob.type.startsWith('image/svg')) svgBlobs.push(blob); return create(blob); };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) return; return click.call(this); };
  ` });

  await t.test('svg and png exports of a fork-style page keep the fork colours; classic exports carry no fork rules', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    async function exported(page, format) {
      await open(`${pathToFileURL(page).href}?theme=light`);
      await run('document.fonts.ready');
      const text = await run(`(async () => { svgBlobs.length = 0; await Archify.exportMenu.run(${JSON.stringify(format)}); return svgBlobs[0].text(); })()`);
      const file = path.join(scratch, `${path.basename(page, '.html')}-${format}.svg`);
      fs.writeFileSync(file, text);
      return { text, file };
    }
    async function standalone(file, scheme) {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
      await open(pathToFileURL(file).href);
      return run(paint);
    }

    await open(`${pathToFileURL(fork).href}?theme=light`);
    const page = await run(paint);
    assert.equal(page.emphasis, INK, 'the fork page itself draws the ink emphasis line');

    const light = await exported(fork, 'svg-light');
    assert.match(light.text, /<svg[^>]* data-fork-style=""/, 'the exported root keeps the fork marker');
    assert.deepEqual(await standalone(light.file, 'dark'), page, 'light svg matches the light page');
    const dark = await exported(fork, 'svg-dark');
    assert.equal((await standalone(dark.file, 'light')).emphasis, INK_DARK, 'dark svg uses the fork dark tokens');
    const auto = await exported(fork, 'svg');
    assert.equal((await standalone(auto.file, 'light')).emphasis, INK, 'auto svg follows the fork light tokens');
    assert.equal((await standalone(auto.file, 'dark')).emphasis, INK_DARK, 'auto svg follows the fork dark tokens');
    const raster = await exported(fork, 'png');
    assert.deepEqual(await standalone(raster.file, 'light'), page, 'the png is drawn from an svg that matches the page');

    for (const format of ['svg-light', 'svg', 'png']) {
      const exportedClassic = await exported(classic, format);
      assert.doesNotMatch(exportedClassic.text, /data-fork-style/, `classic ${format} export carries no fork rules`);
      assert.equal((await standalone(exportedClassic.file, 'light')).emphasis, UPSTREAM_EMPHASIS, `classic ${format} keeps the upstream colour`);
    }
    await send('Emulation.setEmulatedMedia', { features: [] });
  });

  async function load(file, { theme = 'light', live = false } = {}) {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await open(pathToFileURL(file).href + `?theme=${theme}`);
    await run('document.fonts.ready');
    await run('Archify.viewerChromeLayout.whenStable()');
    await run(live ? 'Archify.motionGovernor.resume()' : 'Archify.motionGovernor.pause()');
  }
  const style = (selector, property) => run(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).getPropertyValue(${JSON.stringify(property)})`);
  const token = (name) => run(`getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(name)}).trim()`);
  const rgb = (hex) => `rgb(${hex.match(/\w\w/g).map((pair) => parseInt(pair, 16)).join(', ')})`;
  const node = (id) => `.diagram-container svg [data-node-id="${id}"]`;
  const card = (id) => `${node(id)} > rect[data-animate]`;
  const edge = (from, to) => `.diagram-container svg path[data-edge-from="${from}"][data-edge-to="${to}"]`;

  await t.test('route hops carry numbered discs that follow the journey, beside their labels', async () => {
    await load(fork);
    await run(`Archify.routeProbe.begin({ source: 'users', focusNode: false }); Archify.routeProbe.choose('db')`);
    const chips = await run(`[...document.querySelectorAll('.fork-route-step')].map(chip => {
      const disc = chip.querySelector('circle').getBBox();
      const masks = [...document.querySelectorAll('[data-edge-from][data-edge-to] > rect.c-mask')].map(m => m.getBBox());
      const clear = masks.every(m => disc.x + disc.width <= m.x || disc.x >= m.x + m.width || disc.y + disc.height <= m.y || disc.y >= m.y + m.height);
      return { number: chip.textContent, clear };
    })`);
    assert.deepEqual(chips.map((chip) => chip.number), ['1', '2', '3', '4']);
    assert.ok(chips.every((chip) => chip.clear), `no disc sits on a label: ${JSON.stringify(chips)}`);
    assert.equal(await style('.fork-route-step circle', 'fill'), rgb(await token('--focus-ring')));
    assert.equal(await style(card('users'), 'outline-style'), 'solid', 'the start card carries the ink ring');
    assert.equal(await style(card('db'), 'outline-style'), 'solid', 'the end card carries the ink ring');
    assert.equal(await style(node('auth'), 'opacity'), '0.2');
    await run('Archify.routeProbe.selectJourneyIndex(2)');
    assert.deepEqual(await run(`[...document.querySelectorAll('.fork-route-step')].map(c => [c.getAttribute('data-route-journey-state'), getComputedStyle(c).opacity])`),
      [['past', '0.6'], ['current', '1'], ['future', '0.35'], ['future', '0.35']]);
    await run('Archify.routeProbe.showOverview()');
    assert.equal(await run(`document.querySelectorAll('.fork-route-step[data-route-journey-state]').length`), 0);
    await run('Archify.routeProbe.clear({ updateUrl: false })');
    assert.equal(await run(`document.querySelectorAll('.fork-route-step').length`), 0);
  });

  await t.test('reach tags its origin with the direction and count, rings it, and leaves exports clean', async () => {
    await load(fork);
    await run(`Archify.focus.set('lb'); Archify.focus.reach('downstream')`);
    const tag = await run(`(() => { const tag = document.querySelector('.fork-reach-tag'); const box = tag.getBBox(); const card = document.querySelector(${JSON.stringify(card('lb'))}).getBBox();
      return { text: tag.textContent, above: box.y + box.height <= card.y, centered: Math.abs((box.x + box.width / 2) - (card.x + card.width / 2)) < 0.5 }; })()`);
    assert.deepEqual(tag, { text: 'Downstream · 5', above: true, centered: true });
    assert.equal(await style(card('lb'), 'outline-style'), 'solid');
    assert.equal(await style(node('auth'), 'opacity'), '0.2', 'a click neighbour outside the reach still fades');
    assert.equal(await style(edge('lb', 'api'), 'stroke-width'), '2px', 'a reached line gains 1');
    const exported = await run(`(async () => {
      svgBlobs.length = 0;
      await Archify.exportMenu.run('svg');
      return !!new DOMParser().parseFromString(await svgBlobs[0].text(), 'image/svg+xml').querySelector('.fork-reach-tag');
    })()`);
    assert.equal(exported, false);
    await run('Archify.focus.clearReach()');
    assert.equal(await run(`document.querySelectorAll('.fork-reach-tag').length`), 0);
  });

  await t.test('comparing two kinds fades the way back to 0.6 instead of colouring it', async () => {
    await load(fork);
    await run(`Archify.semanticLens.select('backend'); Archify.semanticLens.select('messagebus')`);
    assert.equal(await style(edge('queue', 'worker'), 'opacity'), '0.6');
    assert.equal(await style(edge('api', 'queue'), 'opacity'), '1');
    await run('Archify.semanticLens.clear({ updateUrl: false })');
    assert.equal(await run(`document.querySelectorAll('[data-lens-reverse]').length`), 0);
  });

  await t.test('hover and click use one signal light, widened lines and an ink ring', async () => {
    await load(fork, { live: true });
    await run(`Archify.intentTrace.show('api')`);
    const lights = await run(`[...new Set([...document.querySelectorAll('.intent-trace-flow')].map(l => getComputedStyle(l).stroke))]`);
    assert.deepEqual(lights, [rgb(await token('--signal-head'))], 'in, out and loop lights share the signal colour');
    assert.match(await style(node('api'), 'filter'), /drop-shadow/, 'the traced node glows');
    assert.equal(await style(edge('lb', 'api'), 'stroke-width'), '2px');
    await run(`Archify.intentTrace.clear(); Archify.focus.set('api')`);
    assert.equal(await style(card('api'), 'outline-style'), 'solid');
    assert.equal(await style(node('api'), 'filter'), 'none', 'a selected node is ringed, not lit');
    assert.equal(await style(node('users'), 'opacity'), '0.2');
    await run(`Archify.focus.inspectRelationship(document.querySelector(${JSON.stringify(edge('lb', 'api'))}).getAttribute('data-edge-key'), { updateUrl: false })`);
    assert.equal(await run(`[...document.querySelectorAll('.semantic-flow-token')].filter(t => getComputedStyle(t).display !== 'none').length`), 0, 'no semantic token rides the line');
  });

  await t.test('still parks every light and keeps the widened line', async () => {
    await load(fork);
    await run(`Archify.intentTrace.show('api')`);
    assert.deepEqual(await run(`[...new Set([...document.querySelectorAll('.intent-trace-flow')].map(l => getComputedStyle(l).display))]`), ['none']);
    assert.equal(await style(edge('lb', 'api'), 'stroke-width'), '2px');
  });

  await t.test('classic keeps upstream highlights: no discs, tags, rings or reverse marks', async () => {
    await load(classic);
    await run(`Archify.routeProbe.begin({ source: 'users', focusNode: false }); Archify.routeProbe.choose('db')`);
    assert.equal(await run(`document.querySelectorAll('.fork-route-step').length`), 0);
    assert.equal(await style(card('users'), 'outline-style'), 'none');
    await run(`Archify.routeProbe.clear({ updateUrl: false }); Archify.focus.set('lb'); Archify.focus.reach('downstream')`);
    assert.equal(await run(`document.querySelectorAll('.fork-reach-tag').length`), 0);
    await run(`Archify.focus.clear({ updateUrl: false }); Archify.semanticLens.select('backend'); Archify.semanticLens.select('messagebus')`);
    assert.equal(await run(`document.querySelectorAll('[data-lens-reverse]').length`), 0);
  });

  await t.test('fork notes open in the right rail on a wide screen; classic keeps them below', async () => {
    const railState = () => run(`document.documentElement.getAttribute('data-reader-rail')`);
    async function loadAt(file, width, height) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await open(pathToFileURL(file).href + '?theme=light');
      await run('document.fonts.ready');
      await run('Archify.readerLayout.whenStable()');
      return railState();
    }
    assert.equal(await loadAt(fork, 1920, 961), 'true', 'a wide screen docks the notes open beside the diagram');
    assert.equal(await loadAt(fork, 1200, 900), 'bottom', 'below the rail floor the notes stay under the diagram');
    assert.equal(await loadAt(classic, 1920, 961), 'bottom', 'classic keeps the upstream default');
    await loadAt(fork, 1920, 961);
    await run(`document.getElementById('rail-placement').click()`);
    await run('Archify.readerLayout.whenStable()');
    assert.equal(await railState(), 'bottom', 'the reader can still move them below');
  });
});
