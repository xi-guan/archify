import {
  escapeHtml as esc,
  localizeTemplate,
  resolveLocale,
  translateMessage,
  viewerCatalog,
} from './i18n.mjs';

export { esc };

// fork: ARCHIFY_FORK_STYLE=classic keeps the pre-redesign look that upstream tests and derived files pin; read per call so a test can change it after import
export function isClassicStyle() {
  return process.env.ARCHIFY_FORK_STYLE === 'classic';
}

// `extra` appends type-owned definitions (the entity renderer's cardinality
// markers) inside the same <defs>. Callers that pass nothing keep the exact
// bytes the five longer-standing renderers already emit. `fixedArrowheads`
// keeps arrowheads 10 units long whatever the stroke, so a bend just before
// the target stays visible.
export function renderDefinitions(extra = '', { fixedArrowheads = false } = {}) {
  // fork: every type draws its arrowhead at one fixed size instead of scaling with the line
  const units = fixedArrowheads || !isClassicStyle() ? ' markerUnits="userSpaceOnUse"' : '';
  // fork: an open chevron in upstream's 10x7 box; ARCHIFY_FORK_STYLE=classic keeps upstream's solid triangle
  const head = isClassicStyle()
    ? '0 0, 10 3.5, 0 7'
    : '6.42 0.08, 9.85 3.5, 6.42 6.92, 5.58 6.08, 8.15 3.5, 5.58 0.92';
  // fork: the chevron is drawn in the 10x7 box and shown ARROW_SCALE larger
  const box = isClassicStyle()
    ? 'markerWidth="10" markerHeight="7"'
    : `markerWidth="${Math.round(100 * ARROW_SCALE) / 10}" markerHeight="${Math.round(70 * ARROW_SCALE) / 10}" viewBox="0 0 10 7"`;
  return `        <!-- Definitions -->
        <defs>
          <marker id="arrowhead" ${box} refX="9" refY="3.5" orient="auto"${units}>
            <polygon points="${head}" class="m-default" />
          </marker>
          <marker id="arrowhead-emphasis" ${box} refX="9" refY="3.5" orient="auto"${units}>
            <polygon points="${head}" class="m-emphasis" />
          </marker>
          <marker id="arrowhead-security" ${box} refX="9" refY="3.5" orient="auto"${units}>
            <polygon points="${head}" class="m-security" />
          </marker>
          <marker id="arrowhead-dashed" ${box} refX="9" refY="3.5" orient="auto"${units}>
            <polygon points="${head}" class="m-dashed" />
          </marker>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" class="c-grid" stroke-width="0.5"/>
          </pattern>${extra}
        </defs>`;
}

const SIGIL_TONE = {
  frontend: 'frontend',
  start: 'frontend',
  backend: 'backend',
  active: 'frontend',
  database: 'database',
  success: 'backend',
  cloud: 'cloud',
  waiting: 'cloud',
  security: 'security',
  decision: 'database',
  failure: 'security',
  messagebus: 'messagebus',
  external: 'external',
  neutral: 'external',
};

const SIGIL_SHAPE = {
  calendar: `<rect x="2" y="3.5" width="12" height="10.5" rx="2"/><path d="M5 2v3M11 2v3M2 7h12M5 10h2M9 10h2"/>`,
  clock: `<circle cx="8" cy="8" r="6"/><path d="M8 4v4l3 2"/>`,
  person: `<circle cx="8" cy="4.5" r="2.5"/><path d="M3 14v-2a5 5 0 0 1 10 0v2"/>`,
  briefcase: `<rect x="2" y="5" width="12" height="9" rx="2"/><path d="M5 5V2h6v3M2 9h12M7 9v2h2V9"/>`,
  flag: `<path d="M3 14V2h10l-2 3 2 3H3"/>`,
  moon: `<path d="M13.5 10A6 6 0 0 1 6 2.5 6 6 0 1 0 13.5 10Z"/>`,
  frontend: `<rect x="2" y="3" width="12" height="10" rx="2"/>
            <path d="M2 6.5h12"/>
            <circle cx="4.1" cy="4.8" r=".7" class="sigil-fill"/>
            <circle cx="6.3" cy="4.8" r=".7" class="sigil-fill"/>`,
  backend: `<path d="M6 3 3 8l3 5M10 3l3 5-3 5"/>`,
  database: `<ellipse cx="8" cy="4" rx="5" ry="2"/>
            <path d="M3 4v8c0 1.1 2.2 2 5 2s5-.9 5-2V4M3 8c0 1.1 2.2 2 5 2s5-.9 5-2"/>`,
  cloud: `<path d="M4.3 12.5h7.3a2.4 2.4 0 0 0 .2-4.8 4 4 0 0 0-7.5-1.3A3.1 3.1 0 0 0 4.3 12.5Z"/>`,
  security: `<path d="M8 2.2 13 4v3.5c0 3.1-1.8 5.4-5 6.5-3.2-1.1-5-3.4-5-6.5V4Z"/>
            <path d="m5.8 8 1.5 1.5 3-3"/>`,
  messagebus: `<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>
            <circle cx="5" cy="4.5" r="1" class="sigil-fill"/>
            <circle cx="10.5" cy="8" r="1" class="sigil-fill"/>
            <circle cx="7" cy="11.5" r="1" class="sigil-fill"/>`,
  external: `<rect x="2.5" y="5" width="8.5" height="8" rx="1.5"/>
            <path d="M8 2.5h5.5V8M13.5 2.5 7.5 8.5"/>`,
  start: `<circle cx="8" cy="8" r="5"/>
            <path d="m7 5.4 3.6 2.6L7 10.6Z" class="sigil-fill"/>`,
  active: `<path d="M2 8h3l1.5-3.5L9 12l1.6-4H14"/>`,
  waiting: `<path d="M4 2.5h8M4 13.5h8M5 3c0 2.8 2 3.2 3 5-1 1.8-3 2.2-3 5M11 3c0 2.8-2 3.2-3 5 1 1.8 3 2.2 3 5"/>`,
  decision: `<path d="M8 2.2 13.8 8 8 13.8 2.2 8Z"/>`,
  success: `<circle cx="8" cy="8" r="5.3"/>
            <path d="m5.2 8 1.8 1.8 3.8-4"/>`,
  failure: `<circle cx="8" cy="8" r="5.3"/>
            <path d="m5.7 5.7 4.6 4.6m0-4.6-4.6 4.6"/>`,
  stop: `<circle cx="8" cy="8" r="5.3"/>
            <rect x="6.1" y="6.1" width="3.8" height="3.8" rx=".5" class="sigil-fill"/>`,
  neutral: `<rect x="3" y="3" width="10" height="10" rx="2"/>
            <circle cx="8" cy="8" r="1.2" class="sigil-fill"/>`,
};

// A quiet, renderer-owned corner symbol (type default or authored icon). It is
// SVG content rather than a
// viewer overlay, so it survives canonical export while adding no focus target,
// accessible name, layout box, or interaction state of its own.
// Shared with label clearance so the reserved rail matches the actual icon.
export const SEMANTIC_SIGIL_INSET = 6;
export const SEMANTIC_SIGIL_SIZE = 11;
export const SEMANTIC_SIGIL_FOOTPRINT = SEMANTIC_SIGIL_INSET + SEMANTIC_SIGIL_SIZE;
// The viewer installs a runtime "sources" beacon on the node's top-right
// rail, just left of the brand mark. Layout must reserve the same footprint
// so labels never sit under the badge.
export const SOURCE_BADGE_FOOTPRINT = 38;

export function renderSemanticSigil(kind, { x, y, size = SEMANTIC_SIGIL_SIZE, icon } = {}) {
  if (icon === 'none') return '';
  const selected = icon ?? kind;
  const normalized = Object.hasOwn(SIGIL_SHAPE, selected) ? selected : 'neutral';
  const tone = SIGIL_TONE[kind] || 'external';
  const scale = size / 16;
  return `<g aria-hidden="true" data-semantic-sigil="${esc(normalized)}" class="semantic-sigil s-${tone}" transform="translate(${x} ${y}) scale(${scale})">
            ${SIGIL_SHAPE[normalized]}
          </g>`;
}

export function renderCards(cards) {
  const list = Array.isArray(cards) ? cards : [];
  return `    <!-- Info Cards -->
    <div class="cards">
${list.map((card) => `      <div class="card">
        <div class="card-header">
          <div class="card-dot ${esc(card.dot)}"></div>
          <h3>${esc(card.title)}</h3>
        </div>
        <ul>
${card.items.map((item) => `          <li>${esc(item)}</li>`).join('\n')}
        </ul>
      </div>`).join('\n\n')}
    </div>`;
}

const SVG_SLOT_RE = /      <!-- ARCHIFY:SVG_SLOT_START -->[\s\S]*?      <!-- ARCHIFY:SVG_SLOT_END -->/;
const CARDS_SLOT_RE = /    <!-- ARCHIFY:CARDS_SLOT_START -->[\s\S]*?    <!-- ARCHIFY:CARDS_SLOT_END -->/;
const FEEDBACK_SECTION_RE = /^ *<!-- ARCHIFY:FEEDBACK_START -->\r?\n([\s\S]*?)^ *<!-- ARCHIFY:FEEDBACK_END -->\r?\n/gm;
const DIAGNOSIS_SECTION_RE = /^ *<!-- ARCHIFY:DIAGNOSIS_START -->\r?\n([\s\S]*?)^ *<!-- ARCHIFY:DIAGNOSIS_END -->\r?\n/gm;
const SUBTITLE_SLOT_RE = /^([ \t]*)<p class="subtitle">\[Subtitle description\]<\/p>[ \t]*(\r?\n)?/m;
const SOURCE_EVIDENCE_PLACEHOLDER = '    <!-- ARCHIFY:SOURCE_EVIDENCE_DATA -->';
const I18N_PLACEHOLDER = '    <!-- ARCHIFY:I18N_DATA -->';
const EXPLANATIONS_PLACEHOLDER = '    <!-- ARCHIFY:EXPLANATIONS_DATA -->';
const PAYLOADS_PLACEHOLDER = '    <!-- ARCHIFY:PAYLOADS_DATA -->';

function serializeScriptJson(value) {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');
}

const TEMPLATE_PLACEHOLDERS = [
  '<html lang="en" data-theme="dark" data-preset="[VISUAL PRESET]">',
  '<title>[PROJECT NAME] Architecture Diagram</title>',
  '<h1>[PROJECT NAME] Architecture</h1>',
  I18N_PLACEHOLDER,
];

// fork: viewer/fork.css as inlined by generate-viewer; classic pages can never match it, so they drop it
const FORK_CSS_RE = /[ \t]*\/\* fork style \(archify-design v3\)[\s\S]*?\/\* fork style end \*\/\r?\n/;

// fork: 1.4 keeps the chevron as large as upstream's triangle on a 1.4-wide line
const ARROW_SCALE = 1.4;
// fork: the fixed chevron tip reaches 0.85 box units past the line end and fork.css draws card borders 1.25 wide
const ARROW_TIP_TRIM = 0.85 * ARROW_SCALE + 1.25 / 2;
// fork: the chevron's arms start 3.42 box units back from its tip
const ARROW_HEAD_DEPTH = 3.42 * ARROW_SCALE;

// fork: lines ended on the card border's centre so the card hid the chevron tip; end them where the tip meets the border's outer edge, comet where the chevron starts
function clearArrowTips(svg) {
  const round = (value) => Math.round(value * 100) / 100;
  const trimmed = new Map();
  const edges = svg.replace(/<path\b[^>]*\bmarker-end="url\(#arrowhead(?:-emphasis|-security|-dashed)?\)"[^>]*>/g, (tag) => {
    const d = / d="([^"]*)"/.exec(tag);
    if (!d || tag.includes('data-motion-path=') || /[a-z]/.test(d[1].replace(/e[-+]?\d/g, ''))) return tag;
    const end = /L\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*$/.exec(d[1]);
    if (!end) return tag;
    const head = d[1].slice(0, end.index);
    const previous = /([A-Z])[^A-Z]*$/.exec(head);
    const numbers = head.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/g);
    if (!previous || 'HVZ'.includes(previous[1]) || !numbers || numbers.length < 2) return tag;
    const [px, py] = numbers.slice(-2).map(Number);
    const [tx, ty] = [Number(end[1]), Number(end[2])];
    const length = Math.hypot(tx - px, ty - py);
    if (!(length > 8)) return tag;
    // the delivery check wants every visible straight segment at least 8 long; the comet path is not checked
    const cut = (trim, floor) => {
      const amount = Math.min(trim, Math.max(0, length - floor));
      return `${head}L ${round(tx - (tx - px) / length * amount)} ${round(ty - (ty - py) / length * amount)}`;
    };
    trimmed.set(d[1], cut(ARROW_TIP_TRIM, 8));
    return tag.replace(d[0], ` d="${cut(ARROW_TIP_TRIM, 8)}" data-motion-path="${cut(ARROW_TIP_TRIM + ARROW_HEAD_DEPTH, 1)}"`);
  });
  // the delivery check only credits a crossover halo whose d matches its edge's d
  return edges.replace(/<path\b[^>]*\bdata-graph-role="automatic-crossover-underlay"[^>]*>/g, (tag) => {
    const d = / d="([^"]*)"/.exec(tag);
    return d && trimmed.has(d[1]) ? tag.replace(d[0], ` d="${trimmed.get(d[1])}"`) : tag;
  });
}

export function applyTemplate(template, {
  title,
  subtitle,
  svg,
  cards,
  locale,
  visualPreset = 'classic',
  diagramButton = false,
  feedbackLinks = true,
  sourceEvidence = null,
  explanations = null,
  payloads = null,
}) {
  if (!SVG_SLOT_RE.test(template)) {
    throw new Error('applyTemplate: template missing ARCHIFY:SVG_SLOT sentinel');
  }
  if (!CARDS_SLOT_RE.test(template)) {
    throw new Error('applyTemplate: template missing ARCHIFY:CARDS_SLOT sentinel');
  }
  if (!SUBTITLE_SLOT_RE.test(template)) {
    throw new Error('applyTemplate: template missing subtitle placeholder');
  }
  for (const ph of TEMPLATE_PLACEHOLDERS) {
    if (!template.includes(ph)) {
      throw new Error(`applyTemplate: template missing placeholder ${JSON.stringify(ph)}`);
    }
  }
  // Keep existing custom templates compatible when evidence is not requested.
  // Silently dropping verified evidence would be misleading, so the new slot
  // becomes mandatory only for the opt-in evidence path.
  if (sourceEvidence && !template.includes(SOURCE_EVIDENCE_PLACEHOLDER)) {
    throw new Error(`applyTemplate: repository evidence requires placeholder ${JSON.stringify(SOURCE_EVIDENCE_PLACEHOLDER)}`);
  }
  // Authored explanations are prose for the Semantic Passport only. They ride
  // in a JSON block outside the SVG so canonical exports never carry them, and
  // silently dropping authored prose would mislead, so the slot is mandatory
  // only when a document actually authors one.
  const hasExplanations = explanations && Object.keys(explanations).length > 0;
  if (hasExplanations && !template.includes(EXPLANATIONS_PLACEHOLDER)) {
    throw new Error(`applyTemplate: node explanations require placeholder ${JSON.stringify(EXPLANATIONS_PLACEHOLDER)}`);
  }
  // Message/flow payloads follow the same reader-only contract: one JSON block
  // outside the SVG, emitted only when a document authors at least one payload.
  const hasPayloads = payloads && Object.keys(payloads).length > 0;
  if (hasPayloads && !template.includes(PAYLOADS_PLACEHOLDER)) {
    throw new Error(`applyTemplate: relationship payloads require placeholder ${JSON.stringify(PAYLOADS_PLACEHOLDER)}`);
  }
  // Function replacers: a literal `$&`, `$'`, `$\`` or `$$` in titles, labels,
  // or rendered SVG must not be interpreted as a replacement pattern.
  const sourceEvidenceJson = serializeScriptJson(sourceEvidence);
  const explanationsJson = serializeScriptJson(hasExplanations ? explanations : null);
  const payloadsJson = serializeScriptJson(hasPayloads ? payloads : null);
  const resolvedLocale = resolveLocale(locale);
  const i18nJson = serializeScriptJson({ locale: resolvedLocale, messages: viewerCatalog(resolvedLocale) });
  const renderedSubtitle = typeof subtitle === 'string' && subtitle.trim()
    ? `<p class="subtitle">${esc(subtitle)}</p>`
    : '';
  const i18nData = `    <script id="archify-i18n-data" type="application/json">${i18nJson}</script>`;
  // viewer/fork.css and the fork branches in the viewer scripts key off this; classic keeps upstream's bytes
  const forkStyle = isClassicStyle() ? '' : ' data-fork-style=""';
  return localizeTemplate((forkStyle ? template : template.replace(FORK_CSS_RE, '')).replace(DIAGNOSIS_SECTION_RE, (_match, section) => diagramButton ? section : '').replace(FEEDBACK_SECTION_RE, (_match, section) => feedbackLinks ? section : ''), resolvedLocale)
    .replace(I18N_PLACEHOLDER, () => i18nData)
    .replace(TEMPLATE_PLACEHOLDERS[0], () => `<html lang="${esc(resolvedLocale)}" data-theme="dark" data-preset="${esc(visualPreset)}"${forkStyle}>`)
    .replace(TEMPLATE_PLACEHOLDERS[1], () => `<title>${esc(translateMessage(resolvedLocale, 'page.title', { title }))}</title>`)
    .replace(TEMPLATE_PLACEHOLDERS[2], () => `<h1>${esc(title)}</h1>`)
    .replace(SUBTITLE_SLOT_RE, (_match, indent, newline = '') => renderedSubtitle
      ? `${indent}${renderedSubtitle}${newline}`
      : '')
    .replace(SVG_SLOT_RE, () => (forkStyle ? clearArrowTips(svg) : svg))
    .replace(CARDS_SLOT_RE, () => cards)
    .replace(SOURCE_EVIDENCE_PLACEHOLDER, () => sourceEvidence
      ? `    <script id="archify-source-evidence-data" type="application/json">${sourceEvidenceJson}</script>`
      : '')
    .replace(EXPLANATIONS_PLACEHOLDER, () => hasExplanations
      ? `    <script id="archify-explanations-data" type="application/json">${explanationsJson}</script>`
      : '')
    .replace(PAYLOADS_PLACEHOLDER, () => hasPayloads
      ? `    <script id="archify-payloads-data" type="application/json">${payloadsJson}</script>`
      : '');
}

// CJK and other wide/fullwidth glyphs render at roughly twice the advance
// width of ASCII in the monospace stacks the template uses. Keep halfwidth
// forms (notably U+FF61–U+FF9F Katakana) out of this set. The explicit ranges
// also cover vertical punctuation and supplementary East Asian scripts that
// literal glyph ranges made difficult to audit.
// Code points that take two columns of advance width: East Asian Wide and
// Fullwidth per UAX #11, tracking Unicode 17.0. That takes in the BMP symbols
// carrying emoji presentation (U+2705, U+2B50, U+26A1, U+231B, ...), which
// render at the same square advance as the supplementary-plane emoji already
// listed here, and Hangul Jamo Extended-A. Two boundary calls worth naming:
// Unicode 16.0 reclassified the trigrams (U+2630-U+2637) and the monogram /
// digram symbols (U+268A-U+268F) from Neutral to Wide, so both are in; and
// Hangul Jamo Extended-A stops at U+A97C, its last assigned jamo, because
// U+A97D-U+A97F are unassigned, and unassigned code points outside the CJK
// ranges UAX #11 names default to Neutral rather than Wide. Spelled out as
// ranges because V8 has no \p{East_Asian_Width=W} property escape.
const FULLWIDTH_RE = /[\u1100-\u115F\u231A-\u231B\u2329-\u232A\u23E9-\u23EC\u23F0\u23F3\u25FD-\u25FE\u2614-\u2615\u2630-\u2637\u2648-\u2653\u267F\u268A-\u268F\u2693\u26A1\u26AA-\u26AB\u26BD-\u26BE\u26C4-\u26C5\u26CE\u26D4\u26EA\u26F2-\u26F3\u26F5\u26FA\u26FD\u2705\u270A-\u270B\u2728\u274C\u274E\u2753-\u2755\u2757\u2795-\u2797\u27B0\u27BF\u2B1B-\u2B1C\u2B50\u2B55\u2E80-\uA4CF\uA960-\uA97C\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF01-\uFF60\uFFE0-\uFFE6\u{16FE0}-\u{18DFF}\u{1AFF0}-\u{1AFFF}\u{1B000}-\u{1B2FF}\u{1F000}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u;

// Variation selectors contribute no separate unit. This is a conservative
// width estimate, not a measurement of the selected glyph: its actual advance
// depends on the font and presentation (Unicode UAX #11).
// VS16 requests emoji presentation, so reserve two units for the sequence.
// VS15 retains the base's width estimate; forcing every text-presentation
// sequence to one unit undercounts wide bases, including CJK characters whose
// font ignores that selector. Neutral bases remain one unit. Some selected
// text glyphs can be narrower than this estimate; prefer extra space to overflow.
const VARIATION_SELECTOR_FIRST = 0xfe00;
const VARIATION_SELECTOR_LAST = 0xfe0f;
const VARIATION_SELECTOR_EMOJI = 0xfe0f;

// Width measurement is pure and the same labels are measured many times per
// compile, so the unit count is memoized by its input string.
const TEXT_UNITS_CACHE = new Map();
const MAX_TEXT_UNITS_CACHE_ENTRIES = 4096;
const MAX_CACHED_TEXT_LENGTH = 1024;

export function textUnits(text) {
  const cacheKey = String(text ?? '');
  const cachedUnits = TEXT_UNITS_CACHE.get(cacheKey);
  if (cachedUnits !== undefined) return cachedUnits;
  const chars = Array.from(cacheKey);
  let units = 0;
  for (let i = 0; i < chars.length; i += 1) {
    const codePoint = chars[i].codePointAt(0);
    if (codePoint >= VARIATION_SELECTOR_FIRST && codePoint <= VARIATION_SELECTOR_LAST) continue;
    const next = i + 1 < chars.length ? chars[i + 1].codePointAt(0) : -1;
    if (next === VARIATION_SELECTOR_EMOJI) units += 2;
    else units += FULLWIDTH_RE.test(chars[i]) ? 2 : 1;
  }
  // Keep repeated in-process compiles bounded, including unusually long labels.
  if (cacheKey.length <= MAX_CACHED_TEXT_LENGTH) {
    if (TEXT_UNITS_CACHE.size >= MAX_TEXT_UNITS_CACHE_ENTRIES) {
      TEXT_UNITS_CACHE.delete(TEXT_UNITS_CACHE.keys().next().value);
    }
    TEXT_UNITS_CACHE.set(cacheKey, units);
  }
  return units;
}
