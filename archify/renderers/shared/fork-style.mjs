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

// fork: 1.4 keeps the chevron as large as upstream's triangle on a 1.4-wide line
export const ARROW_SCALE = 1.4;
export const FORK_CHEVRON = Object.freeze([[6.42, 0.08], [9.85, 3.5], [6.42, 6.92], [5.58, 6.08], [8.15, 3.5], [5.58, 0.92]]);

export function forkInitialMarker(dotX, tipX, y) {
  if (isClassicStyle()) return null;
  const round = (value) => Math.round(value * 100) / 100;
  const chevron = FORK_CHEVRON.map(([px, py]) => `${round(tipX + (px - 9.85) * ARROW_SCALE)} ${round(y + (py - 3.5) * ARROW_SCALE)}`).join(', ');
  return `<circle cx="${dotX}" cy="${y}" r="4.5" style="fill: var(--arrow-emphasis)"/><path d="M ${dotX + 4.5} ${y} L ${round(tipX - 0.85 * ARROW_SCALE)} ${y}" class="a-emphasis" stroke-width="1.4"/><polygon points="${chevron}" style="fill: var(--arrow-emphasis)"/>`;
}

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
