import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderDefinitions } from '../archify/renderers/shared/utils.mjs';
import { createScratchDirectory } from './helpers/scratch-directory.mjs';

// the test runners pin the classic look for upstream tests; this file checks the fork's default one
delete process.env.ARCHIFY_FORK_STYLE;
const { compileWorkflow } = await import('../archify/renderers/workflow/workflow-compiler.mjs');

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const cli = path.join(repoRoot, 'archify/bin/archify.mjs');
const classic = { ...process.env, ARCHIFY_FORK_STYLE: 'classic' };
const example = (name) => JSON.parse(fs.readFileSync(path.join(repoRoot, 'archify/examples', name), 'utf8'));
// the chevron shows 1.4x its 10x7 box: its tip reaches 0.85 box units past the line end, and fork.css draws card borders 1.25 wide
const ARROW_SCALE = 1.4;
const TIP_TRIM = 0.85 * ARROW_SCALE + 1.25 / 2;
const HEAD_DEPTH = 3.42 * ARROW_SCALE;
const lineEnd = (tag, attr) => tag.match(new RegExp(` ${attr}="[^"]* L ([\\d.]+) ([\\d.]+)"`)).slice(1).map(Number);
const near = (point, expected) => point.every((value, index) => Math.abs(value - expected[index]) < 0.01);

function render(diagram, env = process.env, type = 'workflow') {
  const cwd = createScratchDirectory(path.join(os.tmpdir(), 'archify-fork-style-'));
  const input = path.join(cwd, 'source.json');
  const output = path.join(cwd, 'diagram.html');
  fs.writeFileSync(input, JSON.stringify(diagram));
  const result = spawnSync(process.execPath, [cli, 'render', type, input, output], { cwd, env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return fs.readFileSync(output, 'utf8');
}

const diagram = (meta = {}, extra = {}) => ({
  schema_version: 2, diagram_type: 'workflow',
  meta: { title: 'Fork style', output: 'diagram.html', ...meta },
  lanes: [{ id: 'top', label: 'Top' }, { id: 'bottom', label: 'Bottom' }],
  nodes: [
    { id: 'a', lane: 'top', col: 0, type: 'backend', label: 'A', tag: 'tall tag' },
    { id: 'b', lane: 'top', col: 1, type: 'backend', label: 'B' },
    { id: 'c', lane: 'top', col: 3, type: 'backend', label: 'C' },
    { id: 'd', lane: 'bottom', col: 1, type: 'backend', label: 'D' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'bc', from: 'b', to: 'c' },
    { id: 'ca', from: 'c', to: 'a', label: 'again', fromSide: 'bottom', toSide: 'bottom', route: 'bottom-channel' },
    { id: 'bd', from: 'b', to: 'd' },
  ],
  ...extra,
});

const lanes = (html) => [...html.matchAll(/<rect [^>]*data-composition-frame-kind="lane"[^>]*y="([\d.]+)"[^>]*height="([\d.]+)"/g)]
  .map(([, y, height]) => ({ y: Number(y), height: Number(height) }));
const laneTitles = (html) => [...html.matchAll(/<text x="([\d.]+)" y="([\d.]+)" class="t-muted" font-size="([\d.]+)"[^>]*>\d\d \//g)]
  .map(([, x, y, size]) => ({ x: Number(x), y: Number(y), size: Number(size) }));
const nodeBox = (html, id) => {
  const [, y, height] = html.match(new RegExp(`data-node-id="${id}"[^>]*>\\s*(?:<title>[^<]*</title>\\s*)?<rect [^>]*y="([\\d.]+)"[^>]*height="([\\d.]+)"`));
  return { y: Number(y), height: Number(height) };
};

test('default workflow style centers nodes, keeps lane names small and leaves tags out of the card', () => {
  const html = render(diagram());
  const [top, bottom] = lanes(html);
  // no phases, so the first lane starts at a margin instead of under an empty phase band
  assert.equal(top.y, 28);
  assert.deepEqual([top.height, bottom.height], [118, 118]);
  for (const [id, lane] of [['a', top], ['d', bottom]]) {
    const node = nodeBox(html, id);
    assert.equal(node.y + node.height / 2, lane.y + lane.height / 2, `node ${id} sits mid-lane`);
  }
  assert.deepEqual(laneTitles(html), [{ x: 50, y: top.y + 15, size: 8 }, { x: 50, y: bottom.y + 15, size: 8 }]);
  assert.equal(nodeBox(html, 'a').height, 52, 'a tag no longer makes its node taller');
  assert.match(html, /data-node-tag="tall tag"/, 'Passport and finder still read the tag');
  assert.doesNotMatch(html, /<text[^>]*>tall tag</, 'the card does not draw the tag');
});

test('a loop-back channel runs mid-way under the nodes with its label on the line, and lines stop short of the card', () => {
  const html = render(diagram());
  const tag = html.match(/<path [^>]*data-edge-id="ca"[^>]*>/)[0];
  const points = tag.match(/data-composition-points="([^"]+)"/)[1].split(';').map((pair) => pair.split(',').map(Number));
  const nodeBottom = nodeBox(html, 'a').y + nodeBox(html, 'a').height;
  const channelY = points[1][1];
  assert.equal(channelY, nodeBottom + 17);
  // labels draw from y - 10 to y + 4, so a label centered on the line has its baseline 3 below it
  const [, labelY] = html.match(/<text x="[\d.]+" y="([\d.]+)"[^>]*>again</);
  assert.equal(Number(labelY) - 3, channelY);
  const [endX, endY] = points.at(-1);
  assert.ok(near(lineEnd(tag, 'd'), [endX, endY + TIP_TRIM]), 'the drawn line ends where the arrowhead tip meets the border');
  assert.ok(near(lineEnd(tag, 'data-motion-path'), [endX, endY + TIP_TRIM + HEAD_DEPTH]), 'the comet lands where the arrowhead begins');
});

test('a group frame keeps the same room around its nodes on every side', () => {
  const groups = [{ id: 'g', label: 'Group', lane: 'top', fromCol: 0, toCol: 1 }];
  const html = render(diagram({}, { groups }));
  const [, x, y, width, height] = html.match(/<rect [^>]*data-composition-frame-kind="group"[^>]*x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/).map(Number);
  const box = (id) => {
    const [, nx, ny, nw, nh] = html.match(new RegExp(`data-node-id="${id}"[^>]*>\\s*<rect x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)" height="([\\d.]+)"`)).map(Number);
    return { x: nx, y: ny, right: nx + nw, bottom: ny + nh };
  };
  const [a, b] = [box('a'), box('b')];
  const gaps = [a.x - x, x + width - b.right, a.y - y, y + height - a.bottom].map((gap) => Math.round(gap * 100) / 100);
  assert.deepEqual(gaps, [10, 10, 10, 10]);
});

test('centered_lanes false and authored phases bring back the old bands', () => {
  assert.deepEqual(lanes(render(diagram({ centered_lanes: false }))).map(({ height }) => height), [96, 96]);
  const phases = [{ id: 'p', label: 'Phase', fromCol: 0, toCol: 3 }];
  assert.equal(lanes(render(diagram({}, { phases })))[0].y, 52);
});

test('ARCHIFY_FORK_STYLE=classic draws upstream readable-v2 and arrowheads', () => {
  const html = render(diagram(), classic);
  const [top] = lanes(html);
  assert.equal(top.y, 52);
  assert.equal(nodeBox(html, 'a').height, 68);
  assert.match(html, /<text[^>]*>tall tag</);
  assert.match(html, /<text x="54" y="74" class="t-muted" font-size="10"[^>]*>01 \/ Top/);
  assert.match(html, /<polygon points="0 0, 10 3.5, 0 7" class="m-default"/);
});

test('cards put every title on one row beside the icon at fixed sizes and wrap a long sublabel', () => {
  const nodes = [
    { id: 'a', lane: 'top', col: 0, type: 'security', label: 'Task fails' },
    { id: 'b', lane: 'top', col: 1, type: 'backend', label: 'Read the page as text', sublabel: 'numbered elements + visible text' },
    { id: 'c', lane: 'top', col: 3, type: 'frontend', label: 'C', sublabel: 'short' },
    { id: 'd', lane: 'bottom', col: 1, type: 'backend', label: 'D' },
  ];
  const html = render(diagram({}, { nodes }));
  const card = (id) => {
    const [, x, y, rest] = html.match(new RegExp(`data-node-id="${id}"[^>]*>\\s*<rect x="([\\d.]+)" y="([\\d.]+)"([\\s\\S]*?)</g>\\s*(?=<g |</g>)`));
    const [, tx, ty, size] = rest.match(/<text data-node-label="" x="([\d.]+)" y="([\d.]+)" class="t-primary" font-size="([\d.]+)"/);
    return { dx: Number(tx) - Number(x), dy: Number(ty) - Number(y), size: Number(size), rest };
  };
  for (const id of ['a', 'b', 'c']) {
    const { dx, dy, size } = card(id);
    assert.deepEqual({ dx, dy, size }, { dx: 28, dy: 19, size: 12 }, `node ${id} title sits on the shared row`);
  }
  const sub = card('b').rest.match(/<text data-detail="context"[^>]*font-size="([\d.]+)">([\s\S]*?)<\/text>/);
  assert.equal(sub[1], '9');
  assert.deepEqual([...sub[2].matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map(([, line]) => line.trim()).length, 2, 'the long sublabel wraps to two lines');
  assert.doesNotMatch(html, /<text [^>]*data-detail-anchor/, 'titles no longer shift when the sublabel hides');
});

test('pages carry data-fork-style for the viewer and the template inlines fork.css; classic pages do not', () => {
  const htmlTag = (page) => page.match(/<html [^>]*>/)[0];
  const forkPage = render(diagram());
  const classicPage = render(diagram(), classic);
  assert.match(htmlTag(forkPage), /data-fork-style=""/);
  assert.doesNotMatch(htmlTag(classicPage), /data-fork-style/);
  // classic pages drop fork.css whole, so upstream tests that search the page text never see its selectors
  assert.ok(forkPage.includes('/* fork style end */'));
  assert.ok(!classicPage.includes('[data-fork-style][data-preset="classic"][data-theme="light"] {') && !classicPage.includes('fork style end'));
  // the FORK_CSS marker is optional in generate-viewer, so this is what notices a lost marker
  const template = fs.readFileSync(path.join(repoRoot, 'archify/assets/template.html'), 'utf8');
  assert.ok(template.includes('[data-fork-style][data-preset="classic"][data-theme="light"] {'), 'template carries fork.css');
  // clearArrowTips (shared/utils.mjs) ends lines against this card border width
  assert.match(template, /\[data-node-id\] > rect:is\([^)]*\):not\(\.tree-root\) \{ stroke-width: 1\.25; \}/);
});

test('other diagram types end lines where the arrowhead tip meets the card border, and the comet stops before the arrowhead', () => {
  const source = example('web-app.architecture.json');
  const edge = (env) => render(source, env, 'architecture').match(/<path [^>]*data-edge-id="users-to-cdn"[^>]*>/)[0];
  // the cdn card's left border sits at x 250
  const fork = edge();
  assert.ok(near(lineEnd(fork, 'd'), [250 - TIP_TRIM, 330]), fork);
  assert.ok(near(lineEnd(fork, 'data-motion-path'), [250 - TIP_TRIM - HEAD_DEPTH, 330]), fork);
  const upstream = edge(classic);
  assert.match(upstream, / d="M 160 330 L 250 330"/);
  assert.doesNotMatch(upstream, /data-motion-path/);
});

test('sequence message labels sit clear of the arrowhead wing under them', () => {
  const source = example('async-job-roundtrip.sequence.json');
  const gaps = (env) => [...render(source, env, 'sequence').matchAll(/ d="M [\d.]+ ([\d.]+) L [\d.]+ \1"[^>]*\/>\s*<g data-detail="context">\s*<rect [^>]*y="([\d.]+)" width="[\d.]+" height="([\d.]+)"/g)]
    .map(([, line, top, height]) => Number(line) - Number(top) - Number(height));
  // the chevron wing reaches 3.42 box units above the line
  const fork = gaps();
  assert.ok(fork.length >= 8, `found ${fork.length} labelled messages`);
  assert.ok(fork.every((gap) => gap >= 3.42 * ARROW_SCALE + 0.5), fork.join(','));
  assert.ok(gaps(classic).every((gap) => gap === 2));
});

test('a sequence note hint names a y that clears the lifted label under it; classic keeps the upstream hint', () => {
  const cwd = createScratchDirectory(path.join(os.tmpdir(), 'archify-fork-style-'));
  const source = (replyY) => ({
    schema_version: 1, diagram_type: 'sequence',
    meta: { title: 'Fork note room', output: 'diagram.html', quality_profile: 'showcase' },
    participants: [{ id: 'a', type: 'frontend', label: 'A' }, { id: 'b', type: 'backend', label: 'B' }],
    messages: [
      { id: 'ask', from: 'a', to: 'b', y: 180, label: 'ask', note: 'a note long enough to wrap onto a few lines under its message' },
      { id: 'reply', from: 'b', to: 'a', y: replyY, label: 'reply' },
    ],
  });
  const run = (diagram, env) => {
    const input = path.join(cwd, 'source.json');
    fs.writeFileSync(input, JSON.stringify(diagram));
    return spawnSync(process.execPath, [cli, 'render', 'sequence', input, path.join(cwd, 'diagram.html')], { cwd, env, encoding: 'utf8' });
  };
  for (const env of [process.env, classic]) {
    const blocked = run(source(190), env);
    const hint = (blocked.stdout + blocked.stderr).match(/sits at y=(\d+) or below/);
    assert.ok(hint, blocked.stdout + blocked.stderr);
    const moved = run(source(Number(hint[1])), env);
    assert.equal(moved.status, 0, moved.stdout + moved.stderr);
  }
});

test('arrowheads are open chevrons of one fixed size inside the shared 10x7 marker box', () => {
  const definitions = renderDefinitions();
  const polygons = [...definitions.matchAll(/<polygon points="([^"]+)"/g)].map(([, points]) => points.split(',').map((pair) => pair.trim().split(' ').map(Number)));
  assert.equal(polygons.length, 4);
  for (const polygon of polygons) {
    assert.equal(polygon.length, 6);
    assert.ok(polygon.every(([x, y]) => x >= 0 && x <= 10 && y >= 0 && y <= 7));
  }
  // every diagram type gets the same arrowhead size, whatever the line width
  assert.equal(definitions.match(/<marker [^>]*markerUnits="userSpaceOnUse"/g).length, 4);
  assert.equal(definitions.match(/<marker [^>]*markerWidth="14" markerHeight="9.8" viewBox="0 0 10 7"/g).length, 4);
});

test('dataflow lines drawn differently into one node never share a trunk; classic still bundles them', () => {
  const source = {
    schema_version: 1, diagram_type: 'dataflow',
    meta: { title: 'Fork trunks', output: 'diagram.html', quality_profile: 'showcase' },
    stages: [{ label: 'In' }, { label: 'Out' }],
    nodes: [
      { id: 'a', type: 'backend', label: 'A', stage: 0, row: 0 },
      { id: 'b', type: 'backend', label: 'B', stage: 0, row: 1 },
      { id: 't', type: 'database', label: 'T', stage: 1, row: 2 },
    ],
    flows: [
      { id: 'at', from: 'a', to: 't', label: 'plain' },
      { id: 'bt', from: 'b', to: 't', label: 'secret', variant: 'security' },
    ],
  };
  const trunks = (env) => {
    const html = render(source, env, 'dataflow');
    return ['at', 'bt'].map((id) => html.match(new RegExp(`data-edge-id="${id}" data-composition-points="[\\d.]+,[\\d.]+;([\\d.]+),`))[1]);
  };
  const [plain, secret] = trunks();
  assert.notEqual(plain, secret);
  const [classicPlain, classicSecret] = trunks(classic);
  assert.equal(classicPlain, classicSecret);
});

test('dataflow examples whose authored routes join unlike lines on one trunk still render', () => {
  for (const name of ['product-analytics.dataflow.json', 'event-stream.dataflow.json']) render(example(name), process.env, 'dataflow');
});

const flowRoutes = (html) => Object.fromEntries([...html.matchAll(/data-edge-id="([\w-]+)" data-composition-points="([^"]+)"/g)]
  .map(([, id, points]) => [id, points.split(';').map((point) => point.split(',').map(Number))]));
// parallel runs of two differently drawn lines closer than 4px for 8px or more read as one line
function closeRuns(routes, flows) {
  const runs = [];
  const segments = (points) => points.slice(1).map((end, index) => [points[index], end]);
  for (const [i, a] of flows.entries()) for (const b of flows.slice(i + 1)) {
    if ((a.variant || 'default') === (b.variant || 'default')) continue;
    for (const [p, q] of segments(routes[a.id])) for (const [r, s] of segments(routes[b.id])) {
      for (const axis of [0, 1]) {
        const across = 1 - axis;
        if (p[across] !== q[across] || r[across] !== s[across] || Math.abs(p[across] - r[across]) >= 4) continue;
        const overlap = Math.min(Math.max(p[axis], q[axis]), Math.max(r[axis], s[axis])) - Math.max(Math.min(p[axis], q[axis]), Math.min(r[axis], s[axis]));
        if (overlap >= 8) runs.push(`${a.id} ~ ${b.id}`);
      }
    }
  }
  return runs;
}

test('dataflow lines along one row stay straight when lines from other rows reach the same nodes; classic bends them', () => {
  const source = {
    schema_version: 1, diagram_type: 'dataflow',
    meta: { title: 'Fork row sides', output: 'diagram.html', quality_profile: 'showcase' },
    stages: [{ label: 'Senders' }, { label: 'Mailbox' }, { label: 'Reader' }, { label: 'Files' }, { label: 'Read by' }],
    nodes: [
      { id: 'senders', type: 'external', label: 'Report senders', sublabel: 'mail servers', tag: 'reports', stage: 0, row: 0 },
      { id: 'others', type: 'external', label: 'Anyone else', sublabel: 'any mail to the box', tag: 'may hold PII', stage: 0, row: 2 },
      { id: 'inbox', type: 'messagebus', label: 'Inbox', sublabel: 'unread mail', tag: 'mail', stage: 1, row: 1 },
      { id: 'archive', type: 'database', label: 'Archive', sublabel: 'every mail read', tag: 'never deleted', stage: 1, row: 3 },
      { id: 'reader', type: 'backend', label: 'Mailbox pass', sublabel: 'every 30 min', tag: 'reader', stage: 2, row: 1 },
      { id: 'raw', type: 'database', label: 'raw files', sublabel: 'new: original', tag: 'NEW', stage: 3, row: 0 },
      { id: 'parsed', type: 'database', label: 'parsed.json', sublabel: 'existing: parsed', tag: 'existing', stage: 3, row: 1 },
      { id: 'log', type: 'database', label: 'log.json', sublabel: 'new: line per mail', tag: 'NEW', stage: 3, row: 2 },
      { id: 'check', type: 'backend', label: 'check', sublabel: 'new: compare', tag: 'NEW', stage: 4, row: 0 },
      { id: 'page', type: 'frontend', label: 'Page', sublabel: 'figures + 2 new cards', tag: 'web', stage: 4, row: 1 },
    ],
    flows: [
      { id: 'reports', from: 'senders', to: 'inbox', label: 'reports', classification: 'xml, gz or zip', variant: 'emphasis' },
      { id: 'other-mail', from: 'others', to: 'inbox', label: 'other mail', classification: 'anyone can write', variant: 'security' },
      { id: 'read', from: 'inbox', to: 'reader', label: 'mail + files', classification: 'API', variant: 'emphasis' },
      { id: 'move', from: 'reader', to: 'archive', label: 'move when saved', classification: 'failed mail stays' },
      { id: 'backfill', from: 'archive', to: 'reader', label: 'proposed backfill', classification: 'once, read-only', variant: 'dashed' },
      { id: 'save-raw', from: 'reader', to: 'raw', label: 'file per report', classification: 'written 1st', variant: 'emphasis' },
      { id: 'store', from: 'reader', to: 'parsed', label: 'new reports', classification: 'written 2nd', variant: 'emphasis' },
      { id: 'save-log', from: 'reader', to: 'log', label: 'line per mail', classification: 'written 3rd', variant: 'security' },
      { id: 'compare', from: 'raw', to: 'check', label: 'copy, compare', classification: 'temp dir, deleted' },
      { id: 'raw-link', from: 'raw', to: 'page', label: 'file link', classification: 'text/plain' },
      { id: 'figures', from: 'parsed', to: 'page', label: 'figures + list', classification: '7 and 30 days', variant: 'emphasis' },
      { id: 'log-lines', from: 'log', to: 'page', label: 'mail lines', classification: 'last 30 days', variant: 'security' },
    ],
  };
  const rowFlows = ['read', 'store', 'figures', 'compare'];
  const routes = flowRoutes(render(source, process.env, 'dataflow'));
  for (const id of rowFlows) assert.equal(routes[id].length, 2, `${id} bends: ${JSON.stringify(routes[id])}`);
  assert.deepEqual(closeRuns(routes, source.flows), []);
  const upstream = flowRoutes(render(source, classic, 'dataflow'));
  assert.ok(rowFlows.some((id) => upstream[id].length > 2));
});

test('dataflow lines that run under 4px apart fail with the close run instead of a port retry; classic renders them', () => {
  const cwd = createScratchDirectory(path.join(os.tmpdir(), 'archify-fork-style-'));
  const input = path.join(repoRoot, 'test/fixtures/dataflow-first-draft/mixed-port-recovery.dataflow.json');
  const run = (env) => spawnSync(process.execPath, [cli, 'render', 'dataflow', input, path.join(cwd, 'diagram.html')], { cwd, env, encoding: 'utf8' });
  const result = run(process.env);
  assert.notEqual(result.status, 0);
  const problems = (result.stdout + result.stderr).split('\n').filter((line) => line.startsWith('- ['));
  assert.ok(problems.length > 0 && problems.every((line) => line.startsWith('- [composition/close-parallel-run]')), problems.join('\n'));
  assert.equal(run(classic).status, 0);
});

test('the corridor check counts lines a few px apart as one corridor only when asked', async () => {
  const { collectAmbiguousCorridors } = await import('../archify/renderers/shared/geometry.mjs');
  const routedRelations = [
    { relation: { from: 'a', to: 'p' }, points: [[0, 100], [100, 100]] },
    { relation: { from: 'b', to: 'p' }, points: [[40, 101], [140, 101]] },
  ];
  const sharedEndpoints = () => true;
  assert.equal(collectAmbiguousCorridors({ routedRelations, includeSharedEndpoints: sharedEndpoints }).length, 0);
  assert.equal(collectAmbiguousCorridors({ routedRelations, includeSharedEndpoints: sharedEndpoints, nearPx: 4 }).length, 1);
  assert.equal(collectAmbiguousCorridors({ routedRelations: [routedRelations[0], { ...routedRelations[1], points: [[40, 104], [140, 104]] }],
    includeSharedEndpoints: sharedEndpoints, nearPx: 4 }).length, 0);
});

test('dataflow labels show their second line at any zoom and cut only the flow lines under them; classic hides the line until full zoom and keeps the plate', () => {
  const source = {
    schema_version: 1, diagram_type: 'dataflow',
    meta: { title: 'Fork label cut', output: 'diagram.html' },
    stages: [{ label: 'In' }, { label: 'Out' }],
    nodes: [
      { id: 'a', type: 'backend', label: 'A', stage: 0, row: 0 },
      { id: 'b', type: 'database', label: 'B', stage: 1, row: 0 },
    ],
    flows: [{ id: 'ab', from: 'a', to: 'b', label: 'a long flow label', classification: 'every 3 minutes' }],
  };
  const secondLine = (page) => page.match(/<text [^>]*>every 3 minutes<\/text>/)[0];
  const html = render(source, process.env, 'dataflow');
  const upstream = render(source, classic, 'dataflow');
  assert.doesNotMatch(secondLine(html), /data-detail/);
  assert.match(secondLine(upstream), /data-detail="fine"/);
  const plate = html.match(/data-edge-id="ab">\s*<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/).slice(1).join(',');
  const cut = html.match(/<mask id="fork-label-cut"[^>]*>([\s\S]*?)<\/mask>/)[1];
  const holes = [...cut.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*fill="#000"/g)].map((hole) => hole.slice(1).join(','));
  assert.deepEqual(holes, [plate]);
  // one mask on the group: a mask per line re-rasterized the canvas for every moving light and blanked the page on a loaded machine
  assert.match(html, /<g mask="url\(#fork-label-cut\)">\s*<path [^>]*data-edge-id="ab"/);
  assert.equal(html.match(/mask="url\(#fork-label-cut\)"/g).length, 1);
  const template = fs.readFileSync(path.join(repoRoot, 'archify/assets/template.html'), 'utf8');
  assert.match(template, /svg:has\(mask#fork-label-cut\) \[data-edge-from\] > rect\.c-mask \{ fill: transparent; \}/);
  assert.doesNotMatch(upstream, /fork-label-cut/);
});

test('the viewer template keeps the frameless mode, safe back link, relay hold and comet wrap', () => {
  const html = fs.readFileSync(path.join(repoRoot, 'archify/assets/template.html'), 'utf8');
  // ?frameless=1 drops the frame and load zoom, and only then honours a safe back link
  assert.match(html, /get\('frameless'\) === '1'\) \{\s*document\.documentElement\.setAttribute\('data-frameless', 'true'\)/);
  assert.match(html, /html\[data-frameless="true"\] \.diagram-container \{ border: 0; border-radius: 0; box-shadow: none; \}/);
  assert.match(html, /html\[data-frameless="true"\] \.diagram-container svg \{ transition: none; \}/);
  assert.match(html, /setAttribute\('data-frameless', 'true'\);\s*document\.addEventListener\('DOMContentLoaded'/);
  assert.match(html, /if \(!relative && \(!\/\^https\?:\$\/\.test\(url\.protocol\) \|\| url\.origin !== window\.location\.origin\)\) return;/);
  assert.match(html, /link\.textContent = /);
  // a relay hop holds on the lit node ~500ms (0.34 x tempo 1.5) before the next light leaves
  assert.match(html, /handoff: 0\.34,/);
  assert.match(html, /tempo: 1\.5/);
  // a comet gap shorter than the path wraps a second copy in at the source on arrival
  assert.doesNotMatch(html, /calc\(var\(--flow-len, 0px\) - var\(--flow-dash/);
  assert.match(html, /stroke-dasharray: var\(--flow-dash, 6px\) calc\(var\(--flow-len, 0px\) \* 2\);/);
});

test('every checked-in v2 workflow still compiles in the default style', () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.json')) files.push(full);
    }
  };
  for (const dir of ['archify/examples', 'docs/gallery/sources', 'test/fixtures']) walk(path.join(repoRoot, dir));
  // a first draft that upstream keeps failing on purpose
  const expectedFailures = new Set(['test/fixtures/workflow-first-draft/release-luna.workflow.json',
    // the fork's short lane titles free a straight return line, and its short title band leaves the other return no detour
    'test/fixtures/workflow-return-arrival.json']);
  let compiled = 0;
  for (const file of files) {
    const relative = path.relative(repoRoot, file);
    let document;
    try { document = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
    if (document?.diagram_type !== 'workflow' || document.schema_version !== 2 || expectedFailures.has(relative)) continue;
    const result = compileWorkflow({ workflow: document });
    assert.equal(result.ok, true, `${relative}: ${result.error}`);
    compiled += 1;
  }
  assert.ok(compiled >= 20, `compiled ${compiled} v2 workflows`);
});

test('no diagram type puts a native title tooltip in the svg; names stay in aria-label; classic keeps the titles', () => {
  const examples = [
    ['architecture', 'web-app.architecture.json'], ['workflow', 'agent-tool-call.workflow.json'],
    ['sequence', 'cache-miss-request.sequence.json'], ['dataflow', 'event-stream.dataflow.json'],
    ['lifecycle', 'agent-run.lifecycle.json'], ['erd', 'orders.erd.json'], ['class', 'payments.class.json'],
    ['tree', 'payment-platform.tree.json'], ['timeline', 'payment-incident.timeline.json'],
    ['waterfall', 'checkout-request.waterfall.json'],
  ];
  const primarySvg = (html) => html.match(/<svg\b[\s\S]*?<\/svg>/g).reduce((a, b) => (b.length > a.length ? b : a));
  for (const [type, name] of examples) {
    const source = { ...example(name), meta: { ...example(name).meta, output: 'diagram.html' } };
    const svg = primarySvg(render(source, process.env, type));
    assert.doesNotMatch(svg, /<title\b/, type);
    assert.match(svg, /^<svg[^>]* aria-label="[^"]+" aria-describedby="archify-diagram-description"/, type);
    assert.match(svg, /<g id="node-[^"]+"[^>]*aria-label="[^"]+"/, type);
    assert.match(primarySvg(render(source, classic, type)), /<title id="archify-diagram-title">/, type);
  }
});

test('sequence returns use a shorter dash than async messages, so the two legend entries differ', () => {
  const source = { ...example('cache-miss-request.sequence.json'), meta: { ...example('cache-miss-request.sequence.json').meta, output: 'diagram.html' } };
  const html = render(source, process.env, 'sequence');
  const dash = (selector) => html.match(new RegExp(`${selector} \\{[^}]*stroke-dasharray: ([^;]+);`))?.[1];
  const returns = dash('> path\\.a-default\\[stroke-dasharray\\]');
  const async = dash('\\.diagram-container svg :is\\(path, line, polyline\\)\\.a-dashed  ');
  assert.ok(returns && async, JSON.stringify({ returns, async }));
  assert.notEqual(returns, async);
});

test('the lifecycle start arrow is an open chevron like every other arrowhead; classic keeps the filled triangle', () => {
  const source = { ...example('agent-run.lifecycle.json'), meta: { ...example('agent-run.lifecycle.json').meta, output: 'diagram.html' } };
  const marker = (html) => html.match(/<g aria-hidden="true" data-lifecycle-initial-marker="">([\s\S]*?)<\/g>/)[1];
  const fork = marker(render(source, process.env, 'lifecycle'));
  assert.match(fork, /<polygon points="[^"]+"/);
  assert.equal(fork.match(/<polygon points="([^"]+)"/)[1].split(', ').length, 6);
  assert.doesNotMatch(fork, / Z"/);
  assert.match(marker(render(source, classic, 'lifecycle')), /L [\d.]+ [\d.]+ Z" style="fill: var\(--arrow-emphasis\)"/);
});

test('v1 group titles sit on the frame edge above the lines and clear of every line crossing that edge', () => {
  const source = { ...example('incident-response.workflow.json'), meta: { ...example('incident-response.workflow.json').meta, output: 'diagram.html' } };
  const svg = render(source).match(/<svg\b[\s\S]*?<\/svg>/g).reduce((a, b) => (b.length > a.length ? b : a));
  const afterLabels = svg.slice(svg.indexOf('<!-- Edge labels -->'));
  const titles = [...afterLabels.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="3" class="c-mask"\/>\s*<text[^>]*font-size="7"[^>]*>([^<]+)<\/text>/g)]
    .map(([, x, y, width, height, label]) => ({ x: Number(x), y: Number(y), width: Number(width), height: Number(height), label }));
  assert.deepEqual(titles.map((title) => title.label), ['Incident command', 'If impact persists']);
  const lines = [...svg.matchAll(/data-composition-points="([^"]+)"/g)].map(([, value]) => value.split(';').map((point) => point.split(',').map(Number)));
  for (const title of titles) {
    for (const points of lines) {
      for (let index = 1; index < points.length; index += 1) {
        const [start, end] = [points[index - 1], points[index]];
        if (Math.abs(start[0] - end[0]) > 0.01) continue;
        const crosses = start[0] > title.x && start[0] < title.x + title.width
          && Math.min(start[1], end[1]) < title.y + title.height && Math.max(start[1], end[1]) > title.y;
        assert.equal(crosses, false, `${title.label} is crossed at x=${start[0]}`);
      }
    }
  }
});

test('a bottom-channel dataflow line leaves and enters through the bottom of its cards, not along their borders', () => {
  const baseline = JSON.parse(fs.readFileSync(path.join(repoRoot, 'test/fixtures/v1-baseline/event-stream.dataflow.json'), 'utf8'));
  const html = render(baseline, process.env, 'dataflow');
  const points = html.match(/data-edge-from="enrich" data-edge-to="dlq"[^>]*data-composition-points="([^"]+)"/)[1]
    .split(';').map((point) => point.split(',').map(Number));
  const card = (id) => {
    const [, x, y, width, height] = html.match(new RegExp(`data-node-id="${id}"[^>]*>\\s*<rect x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)" height="([\\d.]+)"`)).map(Number);
    return { x, y, width, height };
  };
  const [enrich, dlq] = [card('enrich'), card('dlq')];
  assert.deepEqual(points[0], [enrich.x + enrich.width / 2, enrich.y + enrich.height]);
  assert.deepEqual(points.at(-1), [dlq.x + dlq.width / 2, dlq.y + dlq.height]);
});

test('a title that reaches the corner icon stays centred instead of shifting sideways', async () => {
  const { nodeLabelLayout } = await import('../archify/renderers/shared/text-fit.mjs');
  const rows = [{ text: 'tele-analytics', font: 10, y: 21 }, { text: '最新值和日汇总', font: 7, y: 37 }, { text: 'ClickHouse', font: 7, y: 47 }];
  for (const width of [112, 120]) {
    const layout = nodeLabelLayout({ width, height: 58, rows });
    assert.equal(layout.x, width / 2);
    assert.equal(layout.sigilSize, 11);
    assert.ok(layout.ys[0] - 10 >= 17 && layout.ys[2] + 7 * 0.3 <= 58);
  }
});
