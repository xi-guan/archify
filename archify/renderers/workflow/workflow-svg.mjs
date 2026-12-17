import { brandLabelFitWidth, brandMarkFor, brandMetadataFor, renderBrandMark } from '../shared/brand-marks.mjs';
import {
  centredTextBox, changeEdgeAttrs, changeFrameAttrs, changeMarkerDefinitions, changeMarkerFor,
  changeNodeAttrs, frameChangeBadgePos, frameTitleBox, nodeChangeBadgePos, renderChangeBadge,
  renderChangeEdgePrefix, renderChangeLegendSwatch,
} from '../shared/change-marks.mjs';
import {
  animateAttr, focusEdgeAttrs, focusNodeAttrs, focusNodeTitle, renderDrilldownMark,
  resolveNodeDrilldowns, svgAccessibleText, svgRootAttrs, wrapSingleChildAnchor,
} from '../shared/svg-semantics.mjs';
import { predictedFixedWidthOverflow } from '../shared/desktop-readability.mjs';
import {
  arrowClassMap, asArray, componentFill, componentText, edgeLabelAccent, roundedPath,
  routePointsValue, variantAccent,
} from '../shared/geometry.mjs';
import { relationshipLegendObstacles, renderLegend as renderResolvedLegend } from '../shared/legend.mjs';
import { NODE_CARD_ATTR, nodeCardStyle } from '../shared/node-card-style.mjs';
import { fittedNodeFontSize, nodeLabelLayout } from '../shared/text-fit.mjs';
import { esc, renderDefinitions, renderSemanticSigil, SOURCE_BADGE_FOOTPRINT, textUnits } from '../shared/utils.mjs';
import {
  CLASSIC_WORKFLOW_STYLE, EDGE_LABEL_ASCENT, EDGE_LABEL_FONT, EDGE_LABEL_HEIGHT, GROUP_FRAME_BOTTOM_INSET,
  GROUP_FRAME_TOP_INSET, GROUP_LABEL_BASELINE_OFFSET, TIDY_CARD, WORKFLOW, groupFrame, hasVerticalStack, laneFrame,
  laneTitle, tidySublabelFits, tidySublabelLines, workflowEdgeStrokeWidth, workflowLabelWidth,
} from './workflow-layout.mjs';

// Rounded corners must leave every visible straight segment above the
// artifact check's 8px floor, including short arrow attachment stubs.
export function workflowCornerRadius(points) {
  let radius = WORKFLOW.cornerRadius;
  for (let index = 1; index < points.length; index += 1) {
    const length = Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
    const corners = (index > 1 ? 1 : 0) + (index < points.length - 1 ? 1 : 0);
    if (corners) radius = Math.min(radius, Math.max(0, (length - 8) / corners));
  }
  return radius;
}

export function groupCaptionAdvisories(scene) {
  const {
    qualityResolvedWorkflow, workflow, layout, laneTop, nodes, groupSpan, groupCaptionBox,
  } = scene;
  const groups = asArray(qualityResolvedWorkflow.groups);
  if (!groups.length) return [];
  const nodeIndexes = new Map(qualityResolvedWorkflow.nodes.map(({ id }, index) => [id, index]));
  return groups.flatMap((group, index) => {
    const frameY = laneTop(group.lane) + layout.laneTitleH + GROUP_FRAME_TOP_INSET;
    const baseline = frameY + (workflow.schema_version === 2 || !CLASSIC_WORKFLOW_STYLE ? GROUP_LABEL_BASELINE_OFFSET : 14);
    const caption = groupCaptionBox(group, groupSpan(group), baseline);
    const obscuringNodes = [];
    // Node cards are painted after group captions.
    for (const node of nodes.values()) {
      const overlapWidth = Math.min(caption.x + caption.width, node.x + node.width) - Math.max(caption.x, node.x);
      const overlapHeight = Math.min(caption.y + caption.height, node.y + node.height) - Math.max(caption.y, node.y);
      if (overlapWidth > 2 && overlapHeight > 2) {
        obscuringNodes.push({ id: node.id, path: `/nodes/${nodeIndexes.get(node.id)}`, overlapWidth, overlapHeight });
      }
    }
    if (!obscuringNodes.length) return [];
    return [{
      code: 'workflow/group-caption-obscured',
      severity: 'warning',
      message: `Workflow group "${group.id}" caption "${group.label}" may be obscured by node cards: ${obscuringNodes.map(({ id }) => JSON.stringify(id)).join(', ')}.`,
      subject: { diagramType: 'workflow', path: `/groups/${index}`, group: group.id, label: group.label },
      evidence: { caption, obscuringNodes, coordinateUnit: 'svg' },
      supportedFixes: ['If the group and its steps allow it, shift the group\'s fromCol/toCol or adjust lane or column placement so the caption clears the node cards.'],
    }];
  });
}

export function renderWorkflowSvg(scene, router, readableSublabelMinimum) {
  const {
    sourceEvidence, resolvedQualityProfile, workflow, layout, changeReview,
    workflowLegendEntries, nodeContext, laneHeight, laneTop, workflowLegendLayout, nodeTextFit,
    nodes, edgeSteps, nodeStep, phaseSpan, groupSpan, groupCaptionBox,
  } = scene;
  const { pathFor, labelRectFor, independentAutomaticRoute, workflowEdgeLabelPoint } = router;

  function renderLane(lane, index) {
    const renderedLaneWidth = scene.renderedLaneWidth;
    const y = laneTop(lane.id);
    const height = laneHeight(index);
    const exception = lane.variant === 'exception'
      ? `\n        <rect data-graph-role="structural-frame" data-composition-frame-kind="exception-lane" data-composition-frame-id="lane-${index}-exception" x="${layout.laneX + 6}" y="${y + 6}" width="${renderedLaneWidth - 12}" height="${height - 12}" rx="8" class="c-security-group" stroke-width="1"/>`
      : '';
    const labelClass = lane.variant === 'exception' ? 't-security' : 't-muted';
    const prefix = lane.variant === 'exception' ? 'EX' : String(index + 1).padStart(2, '0');
    const title = laneTitle(workflow);
    const changeAttrs = changeFrameAttrs(changeReview, laneFrame(workflow, lane));
    const laneRect = { x: layout.laneX, y, width: renderedLaneWidth, height };
    const badge = renderChangeBadge(lane, frameChangeBadgePos(
      frameTitleBox(layout.laneX + title.x, y + title.baseline, title.fontSize, `${prefix} / ${lane.label}`),
      { maxRight: laneRect.x + laneRect.width - 8, fallback: nodeChangeBadgePos(laneRect, { rx: WORKFLOW.laneRadius }) },
    ));
    return `        <rect data-graph-role="structural-frame" data-composition-frame-kind="lane" data-composition-frame-id="lane-${index}"${changeAttrs} x="${layout.laneX}" y="${y}" width="${renderedLaneWidth}" height="${height}" rx="${WORKFLOW.laneRadius}" class="c-lane" stroke-width="1"/>${exception}
        <text${changeAttrs} x="${layout.laneX + title.x}" y="${y + title.baseline}" class="${labelClass}" font-size="${title.fontSize}" font-weight="600">${prefix} / ${esc(lane.label)}</text>${badge ? `\n        ${badge}` : ''}`;
  }

  function renderPhase(phase) {
    const span = phaseSpan(phase);
    const accent = variantAccent(phase.variant);
    const [lineClass] = arrowClassMap[phase.variant || 'default'] || arrowClassMap.default;
    // A hairline spans the phase's columns; only the label is masked, so the
    // span itself stays visible.
    const labelW = Math.min(span.width - 12, workflowLabelWidth(phase.label) + 10);
    const x1 = span.x + 8;
    const x2 = span.x + span.width - 8;
    return `        <path d="M ${x1} 35 H ${x2}" class="${lineClass} phase-rule" stroke-width="1" stroke-linecap="round" fill="none"/>
        <rect x="${span.cx - labelW / 2}" y="27" width="${labelW}" height="16" rx="8" class="c-mask phase-chip"/>
        <text x="${span.cx}" y="38.5" class="${accent}" font-size="8" font-weight="600" text-anchor="middle" letter-spacing=".04em">${esc(phase.label)}</text>`;
  }

  function renderGroup(group, index) {
    const span = groupSpan(group);
    const y = laneTop(group.lane) + layout.laneTitleH + GROUP_FRAME_TOP_INSET;
    const height = workflow.schema_version === 2
      ? laneHeight(group.lane) - layout.laneTitleH - (layout.laneFootH || 0)
        - GROUP_FRAME_TOP_INSET - GROUP_FRAME_BOTTOM_INSET
      : layout.laneH - layout.laneTitleH - 16;
    const cls = group.variant === 'security' ? 'c-security-group' : 'c-lane';
    const textClass = variantAccent(group.variant);
    const labelY = workflow.schema_version === 2 || !CLASSIC_WORKFLOW_STYLE ? y + GROUP_LABEL_BASELINE_OFFSET : y + 14;
    const labelX = groupTitleX(group, labelY);
    const changeAttrs = changeFrameAttrs(changeReview, groupFrame(workflow, group));
    const badge = renderChangeBadge(group, frameChangeBadgePos(
      frameTitleBox(labelX, labelY, 7, group.label),
      { maxRight: span.x + span.width - 6, fallback: nodeChangeBadgePos({ x: span.x, y, width: span.width, height }, { rx: WORKFLOW.groupRadius }) },
    ));
    const title = `<text${changeAttrs} x="${labelX}" y="${labelY}" class="${textClass}" font-size="7" font-weight="600">${esc(group.label)}</text>`;
    return `        <rect data-graph-role="structural-frame" data-composition-frame-kind="group" data-composition-frame-id="group-${index}"${changeAttrs} x="${span.x}" y="${y}" width="${span.width}" height="${height}" rx="${WORKFLOW.groupRadius}" class="${cls}" stroke-width="1"/>${CLASSIC_WORKFLOW_STYLE ? `
        ${title}` : ''}${badge ? `\n        ${badge}` : ''}`;
  }

  function groupTitleX(group, labelY) {
    const span = groupSpan(group);
    const { x } = groupCaptionBox(group, span, labelY);
    if (CLASSIC_WORKFLOW_STYLE) return x;
    const box = frameTitleBox(x, labelY, 7, group.label);
    const crossings = workflow.edges.map((edge) => pathFor(edge))
      .flatMap(({ points }) => points.slice(1).map((end, index) => [points[index], end]))
      .filter(([start, end]) => Math.abs(start[0] - end[0]) < 0.01
        && Math.min(start[1], end[1]) < box.y + box.height + 3 && Math.max(start[1], end[1]) > box.y - 3)
      .map(([start]) => start[0])
      .sort((a, b) => a - b);
    let left = x;
    for (const crossing of crossings) {
      if (crossing > left - 6 && crossing < left + box.width + 6) left = crossing + 8;
    }
    return left + box.width <= span.x + span.width - 6 ? left : x;
  }

  function renderGroupTitle(group) {
    const labelY = laneTop(group.lane) + layout.laneTitleH + GROUP_FRAME_TOP_INSET + GROUP_LABEL_BASELINE_OFFSET;
    const x = groupTitleX(group, labelY);
    const box = frameTitleBox(x, labelY, 7, group.label);
    const changeAttrs = changeFrameAttrs(changeReview, groupFrame(workflow, group));
    return `        <rect x="${box.x - 3}" y="${box.y}" width="${box.width + 6}" height="${box.height}" rx="3" class="c-mask"/>
        <text${changeAttrs} x="${x}" y="${labelY}" class="${variantAccent(group.variant)}" font-size="7" font-weight="600">${esc(group.label)}</text>`;
  }

  function renderNode(node) {
    const fill = componentFill[node.type] || 'c-external';
    const accent = componentText[node.type] || 't-muted';
    const hasSub = node.sublabel != null && node.sublabel !== '';
    if (workflow.schema_version === 2 && !CLASSIC_WORKFLOW_STYLE) return renderTidyNode(node, fill, hasSub);
    const labelFontSize = fittedNodeFontSize(node.label, brandLabelFitWidth(node, node.width), nodeTextFit.labelPreferred, nodeTextFit.labelMinimum);
    const sublabelMinimum = Math.min(nodeTextFit.sublabelPreferred, readableSublabelMinimum());
    const sublabelFontSize = fittedNodeFontSize(node.sublabel, node.width, nodeTextFit.sublabelPreferred, sublabelMinimum);
    const tagFontSize = fittedNodeFontSize(node.tag, node.width, nodeTextFit.tagPreferred, nodeTextFit.tagMinimum);
    const textRows = [{ text: node.label, font: labelFontSize, y: 21 }];
    if (hasSub) textRows.push({ text: node.sublabel, font: sublabelFontSize, y: 38 });
    if (node.tag) textRows.push({ text: node.tag, font: tagFontSize, y: node.height - 12 });
    const labelLayout = nodeLabelLayout({ width: node.width, height: node.height, rows: textRows,
      brand: Boolean(brandMarkFor(node)), source: Boolean(sourceEvidence?.nodes?.[node.id]?.length) });
    const sub = hasSub
      ? `\n          <text data-detail="context" x="${node.cx}" y="${node.y + labelLayout.ys[1]}" class="t-muted" font-size="${sublabelFontSize}" text-anchor="middle">${esc(node.sublabel)}</text>`
      : '';
    const tag = node.tag
      ? `\n        <text data-detail="fine" x="${node.cx}" y="${node.y + labelLayout.ys[hasSub ? 2 : 1]}" class="${accent}" font-size="${tagFontSize}" text-anchor="middle">${esc(node.tag)}</text>`
      : '';
    const brand = renderBrandMark(node, { x: node.x + node.width - 22, y: node.y + 6 });
    // drilldowns / href 简写一并解析：单目标会包 <a> + 角标，多目标只写 Passport 属性
    const drilldowns = resolveNodeDrilldowns(node);
    const passport = { kind: node.type, sublabel: node.sublabel, tag: node.tag, context: nodeContext(node), drilldowns, href: node.href, ...brandMetadataFor(node) };
    const mark = drilldowns.length ? `\n          ${renderDrilldownMark(node)}` : '';
    const textBoxes = [
      centredTextBox(node.x + labelLayout.x, node.y + labelLayout.ys[0], labelFontSize, node.label),
      hasSub && centredTextBox(node.cx, node.y + labelLayout.ys[1], sublabelFontSize, node.sublabel),
      node.tag && centredTextBox(node.cx, node.y + labelLayout.ys[hasSub ? 2 : 1], tagFontSize, node.tag),
    ];
    const changeBadge = renderChangeBadge(node, nodeChangeBadgePos(node, { rx: WORKFLOW.cardRadius, rightInset: brand ? 26 : 0, avoid: textBoxes }));
    const badge = changeBadge ? `\n          ${changeBadge}` : '';
    return wrapSingleChildAnchor(`        <g ${focusNodeAttrs(node.id, node.label, passport, workflow.meta.locale)}${changeNodeAttrs(changeReview, node)}>
          ${focusNodeTitle(node.label, passport)}
          <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="${WORKFLOW.cardRadius}" class="c-mask"/>
          <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="${WORKFLOW.cardRadius}" class="${fill}"${animateAttr(workflow.meta, 'node', nodeStep(node))} stroke-width="1.5"/>
          ${renderSemanticSigil(node.type, { icon: node.icon, x: node.x + 6, y: node.y + labelLayout.sigilY, size: labelLayout.sigilSize })}${brand ? `\n          ${brand}` : ''}
          <text data-node-label=""${hasSub ? ' data-detail-anchor=""' : ''} x="${node.x + labelLayout.x}" y="${node.y + labelLayout.ys[0]}" class="t-primary" font-size="${labelFontSize}" font-weight="600" text-anchor="middle">${esc(node.label)}</text>${sub}${tag}${mark}${badge}
        </g>`, drilldowns);
  }

  // every card puts its title on the same row, so a lane reads as one line of titles; text only shrinks when an authored width forces it
  function renderTidyNode(node, fill, hasSub) {
    const brand = renderBrandMark(node, { x: node.x + node.width - 22, y: node.y + 6 });
    const source = Boolean(sourceEvidence?.nodes?.[node.id]?.length);
    const x = node.x + TIDY_CARD.textX;
    const titleRoom = node.width - TIDY_CARD.textX - (brand ? 26 : TIDY_CARD.padRight) - (source ? SOURCE_BADGE_FOOTPRINT : 0);
    const fitted = (text, room, preferred, minimum) => Math.max(minimum,
      Math.min(preferred, Math.floor(room / (Math.max(1, textUnits(text)) * 0.6) * 10) / 10));
    const labelFontSize = fitted(node.label, titleRoom, TIDY_CARD.title, TIDY_CARD.titleMinimum);
    const subRoom = node.width - TIDY_CARD.textX - TIDY_CARD.padRight;
    let sub = '';
    if (hasSub && tidySublabelFits(node.sublabel, subRoom)) {
      const lines = tidySublabelLines(node.sublabel, subRoom);
      // the trailing space keeps textContent readable when the two lines are joined
      sub = `\n          <text data-detail="context" x="${x}" y="${node.y + TIDY_CARD.subY}" class="t-muted" font-size="${TIDY_CARD.sub}">${lines.map((line, index) => `<tspan x="${x}" y="${node.y + TIDY_CARD.subY + index * TIDY_CARD.subLine}">${esc(line)}${index < lines.length - 1 ? ' ' : ''}</tspan>`).join('')}</text>`;
    } else if (hasSub) {
      const size = fitted(node.sublabel, subRoom, TIDY_CARD.sub, Math.min(TIDY_CARD.sub, readableSublabelMinimum()));
      sub = `\n          <text data-detail="context" x="${x}" y="${node.y + TIDY_CARD.subY}" class="t-muted" font-size="${size}">${esc(node.sublabel)}</text>`;
    }
    const passport = { kind: node.type, sublabel: node.sublabel, tag: node.tag, context: nodeContext(node), ...brandMetadataFor(node) };
    return `        <g ${focusNodeAttrs(node.id, node.label, passport, workflow.meta.locale)}>
          <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="5" class="c-mask"/>
          <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="5" class="${fill}"${animateAttr(workflow.meta, 'node', nodeStep(node))} stroke-width="1.5"/>
          ${renderSemanticSigil(node.type, { icon: node.icon, x: node.x + TIDY_CARD.iconX, y: node.y + TIDY_CARD.iconY })}${brand ? `\n          ${brand}` : ''}
          <text data-node-label="" x="${x}" y="${node.y + TIDY_CARD.titleY}" class="t-primary" font-size="${labelFontSize}" font-weight="600">${esc(node.label)}</text>${sub}
        </g>`;
  }

  function renderEdgePath(edge, index) {
    const [cls, marker] = arrowClassMap[edge.variant || 'default'] || arrowClassMap.default;
    const routed = pathFor(edge);
    const strokeWidth = workflowEdgeStrokeWidth(edge);
    const routing = independentAutomaticRoute(edge) ? ' data-composition-routing="workflow-v2-auto"' : '';
    const role = workflow.schema_version === 2 ? ` data-edge-role="${esc(edge.role || '')}"` : '';
    return `        <path ${focusEdgeAttrs(edge.from, edge.to, edge.label, index, edge.id)}${changeEdgeAttrs(changeReview, edge)}${routing}${role} data-composition-points="${routePointsValue(routed.points)}" d="${roundedPath(routed.points, workflowCornerRadius(routed.points))}" class="${cls}"${animateAttr(workflow.meta, 'edge', edgeSteps.get(edge))} stroke-width="${strokeWidth}" marker-end="url(#${changeMarkerFor(edge, marker, changeReview)})"/>`;
  }

  function renderEdgeLabel(edge, index) {
    if (!edge.label) return '';
    const routed = pathFor(edge);
    const [lx, ly] = workflowEdgeLabelPoint(edge, routed.points);
    const labelW = workflowLabelWidth(edge.label, edge);
    return `        <g data-detail="context" ${focusEdgeAttrs(edge.from, edge.to, edge.label, index, edge.id)}${changeEdgeAttrs(changeReview, edge)}>
          <rect x="${lx - labelW / 2}" y="${ly - EDGE_LABEL_ASCENT}" width="${labelW}" height="${EDGE_LABEL_HEIGHT}" rx="3" class="c-mask"/>
          <text x="${lx}" y="${ly}" class="${!edge.variant || edge.variant === 'default' ? 't-muted' : edgeLabelAccent(edge.variant)}" font-size="${EDGE_LABEL_FONT}" text-anchor="middle">${renderChangeEdgePrefix(edge)}${esc(edge.label)}</text>
        </g>`;
  }

  function renderLegend() {
    const obstacles = workflow.schema_version === 2
      ? relationshipLegendObstacles(workflow.edges, {
          pointsFor: (edge) => pathFor(edge).points,
          labelRectFor,
        })
      : [];
    return renderResolvedLegend({
      entries: workflowLegendEntries,
      locale: workflow.meta.locale,
      layout: workflowLegendLayout(obstacles),
      renderSwatch: (entry) => renderChangeLegendSwatch(entry)
        || `<rect x="${entry.x}" y="${entry.baseline - 8}" width="14" height="9" rx="2" class="${componentFill[entry.kind] || 'c-external'}" stroke-width="1"/>`,
    });
  }

  const viewBox = scene.viewBox;
  // A renderer-sized canvas that would overflow the desktop page at full
  // width reads at page width with vertical scroll, like a tall stack.
  const readerFit = workflow.schema_version === 2
    && !workflow.meta?.viewBox
    && (((layout.nodeOffsets || hasVerticalStack(workflow)) && asArray(layout.laneHeights)
      .some((height) => height > layout.laneTitleH + 74 + (layout.laneFootH || 0)))
      || predictedFixedWidthOverflow({ viewBoxWidth: viewBox[0], viewBoxHeight: viewBox[1], diagramType: 'workflow' }))
    ? ' data-reader-fit="width-first"'
    : '';
  const contract = workflow.schema_version === 2 ? ' data-layout-contract="readable-v2"' : '';
  return `      <svg viewBox="0 0 ${viewBox[0]} ${viewBox[1]}"${readerFit}${contract} ${svgRootAttrs(workflow.meta, resolvedQualityProfile, process.env.ARCHIFY_QUALITY_PROFILE)} ${NODE_CARD_ATTR}>
${svgAccessibleText(workflow.meta, 'workflow')}
${renderDefinitions(changeMarkerDefinitions(changeReview))}
${nodeCardStyle()}

        <!-- Background Grid -->
        <rect width="100%" height="100%" fill="url(#grid)" />

        <!-- Swimlanes -->
${workflow.lanes.map(renderLane).join('\n\n')}

        <!-- Phase headers -->
${asArray(workflow.phases).map(renderPhase).join('\n')}

        <!-- Workflow groups -->
${asArray(workflow.groups).map(renderGroup).join('\n')}

        <!-- Edge paths -->
${workflow.edges.map(renderEdgePath).join('\n')}

        <!-- Nodes -->
${[...nodes.values()].map(renderNode).join('\n\n')}

        <!-- Edge labels -->
${workflow.edges.map(renderEdgeLabel).join('\n')}${CLASSIC_WORKFLOW_STYLE ? '' : `\n${asArray(workflow.groups).map(renderGroupTitle).join('\n')}`}

        <!-- Legend -->
${renderLegend()}
      </svg>`;
}
