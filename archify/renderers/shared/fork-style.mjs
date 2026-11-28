export function isClassicStyle() {
  return process.env.ARCHIFY_FORK_STYLE === 'classic';
}

const CLASSIC = Object.freeze({
  nativeTooltips: true,
  fixedArrowheads: false,
  minimumArrowheadWidth: 0,
  arrowheadEdgeWidth: Object.freeze({ default: 1.5, emphasis: 1.8 }),
  architecture: Object.freeze({
    cornerRadius: 8,
    cardRadius: 8,
    frameRadius: (kind) => (kind === 'security-group' ? 8 : 12),
    edgeWidth: Object.freeze({ default: 1.5, emphasis: 1.8 }),
  }),
  workflow: Object.freeze({
    cornerRadius: 8,
    cardRadius: 8,
    laneRadius: 10,
    groupRadius: 9,
    edgeWidth: Object.freeze({ default: 1.4, emphasis: 1.8 }),
  }),
});

const FORK = Object.freeze({
  nativeTooltips: false,
  fixedArrowheads: true,
  minimumArrowheadWidth: 1,
  arrowheadEdgeWidth: Object.freeze({ default: 1, emphasis: 1.3 }),
  architecture: Object.freeze({
    cornerRadius: 5,
    cardRadius: 5,
    frameRadius: () => 8,
    edgeWidth: Object.freeze({ default: 1, emphasis: 1.3 }),
  }),
  workflow: Object.freeze({
    cornerRadius: 5,
    cardRadius: 5,
    laneRadius: 8,
    groupRadius: 8,
    edgeWidth: Object.freeze({ default: 1, emphasis: 1.3 }),
  }),
});

export function forkStyle() {
  return isClassicStyle() ? CLASSIC : FORK;
}

export function edgeWidth(edge, widths) {
  return edge.width || (edge.variant === 'emphasis' ? widths.emphasis : widths.default);
}

export function forkCardCss(all, node) {
  if (isClassicStyle()) return '';
  const lane = `${all} .c-lane[data-composition-frame-kind="lane"]`;
  const odd = [1, 3, 5, 7, 9].map((digit) => `[data-composition-frame-id$="${digit}"]`).join(', ');
  return [
    `${all} ${node} { stroke-width: 0.8px; }`,
    `${all}[data-animation][data-preset] { --node-pulse-stroke: 0.8px; --node-glow-name: none; }`,
    `${lane} { rx: 3px; stroke: none; fill: color-mix(in srgb, var(--text) 3%, var(--lane-fill)); }`,
    `${lane}:is(${odd}) { fill: color-mix(in srgb, var(--text) 6%, var(--lane-fill)); }`,
    `${lane}:has(+ [data-composition-frame-kind="exception-lane"]) { fill: color-mix(in srgb, var(--security-stroke) 9%, transparent); }`,
    `${all} [data-composition-frame-kind="exception-lane"] { fill: none; stroke: none; }`,
  ].map((rule) => `          ${rule}\n`).join('');
}
