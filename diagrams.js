(function (root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const C = Object.freeze({
    bg: 'var(--diagram-bg, #ffffff)', text: 'var(--diagram-text, #172e36)',
    muted: 'var(--diagram-muted, #4b6169)', housing: 'var(--diagram-housing, #dce5e9)',
    plug: 'var(--diagram-plug, #f2f6f7)', chamber: 'var(--diagram-chamber, #ffffff)',
    stroke: 'var(--diagram-stroke, #637b86)',
    left: '#4788c2', leftEdge: '#245578', right: '#e49a4b', rightEdge: '#81501d',
    key: '#e6be5b', keyEdge: '#6f5010', keyPale: '#e9d8a6', hatch: '#8a9ba3', spring: '#6b7a82',
    // The spacers between the discs, and the rods (the pivot rod, the backup pin).
    spacer: '#b9c9d1', spacerEdge: '#6f8791', rod: '#5b6b73',
    // The locking bar: teal, unlike the purple dashes of the shear line.
    bar: '#13928c', barEdge: '#0a4f4c',
    shear: '#7753a3', good: '#087767', selected: '#075f76', blocked: '#a94025'
  });
  // The two views stacked: the side view (a section at the bar: the discs,
  // the bar below them) on top, the view from the bar side (the key and the
  // lower arms of the discs, seen from below with the bar taken off) below.
  // Both use the same x for each disc. Narrow layouts show the lock and the
  // tip of the key; wide ones the whole key as well.
  // Both windows leave a margin right of the lock (which ends at x 1064), so
  // the frames never reach the edge of the drawing.
  const STACK_VIEW = Object.freeze({ crop: '450 0 640 664', full: '20 0 1070 664' });
  const STACK = Object.freeze({
    x0: 560, sx: 3.6, end: 1064,
    side: Object.freeze({
      title: 32, housing: [52, 284], plug: [58, 262],
      // The line of the key (the middle of the plug): one unit of the front
      // view is (guide - plug[0]) / PLUG_RADIUS here. The width of a disc,
      // of a spacer, and the thickness of the key, in px.
      guide: 160, stripW: 20, spacerW: 8, keyThick: 6.375
    }),
    // The row of numbers between the two views: each circle has a ring in
    // the color of its side, and the side (左・右) written under it.
    numberY: 312, ring: 20, sideLabel: 366,
    // From the bar side: one model unit across the key is unit px.
    // The title sits between the side labels of the row of numbers and the
    // frame: the boxes of the text (up to 1.11 em above the baseline and
    // 0.49 em below it in the browsers) must not touch either.
    top: Object.freeze({ title: 406, housing: [420, 656], plug: [428, 644], keyY: 536, unit: 10, discW: 14 }),
    // Each disc is chosen by its whole column, from the top of the side view
    // to the bottom of the view from the bar side.
    hit: Object.freeze([52, 656])
  });
  const LABEL = 22;
  // How many coils a bar spring is drawn with (when seen straight on), and
  // half its width in px. The two springs stand at the ends of the bar,
  // before the first disc and after the last, where nothing else is drawn
  // between the key and the bar: SPRING_END units along the key out from
  // the disc at each end, which leaves them inside the span of the bar and
  // clear of the strip of the disc in the side view.
  const SPRING_COILS = 6, SPRING_HALF = 6, SPRING_END = 5.5;
  // The drag hint left of the lock: its row (y), where the label starts, and
  // where the arrow ends (at least 20 left of the frame at x 560).
  const HINT = Object.freeze({ x: 458, y: 452, end: 540 });
  let titleSequence = 0;

  function core() { return root.RotaryCore; }
  function n(value) { return Number(value.toFixed(3)) + 0; }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, Number(value) || 0)); }
  function el(parent, tag, attrs, content) {
    const node = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, String(attrs[key])); });
    if (content !== undefined) node.textContent = content;
    parent.appendChild(node);
    return node;
  }
  function text(parent, x, y, content, extra) {
    return el(parent, 'text', Object.assign({ x: n(x), y: n(y), fill: C.text, 'font-size': 18 }, extra), content);
  }
  function line(parent, x1, y1, x2, y2, extra) {
    return el(parent, 'line', Object.assign({ x1: n(x1), y1: n(y1), x2: n(x2), y2: n(y2), stroke: C.stroke, 'stroke-width': 2 }, extra));
  }
  function points(list) { return list.map(function (p) { return n(p[0]) + ',' + n(p[1]); }).join(' '); }
  function reset(svg, width, height, title, description, preserved) {
    // preserved: a node kept in place (and so keeping its listeners, pointer
    // capture, and keyboard focus).
    if (preserved) Array.from(svg.childNodes).forEach(function (node) { if (node !== preserved) node.remove(); });
    else svg.replaceChildren();
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('role', 'img');
    svg.setAttribute('font-family', "Meiryo, 'Yu Gothic', sans-serif");
    const titleId = 'rotary-diagram-title-' + (++titleSequence);
    svg.setAttribute('aria-labelledby', titleId);
    el(svg, 'title', { id: titleId }, title);
    if (description) el(svg, 'desc', {}, description);
    el(svg, 'rect', { width: width, height: height, fill: C.bg });
  }
  // Diagonal lines that mark a groove in the housing.
  function hatch(svg, id) {
    const defs = el(svg, 'defs', {});
    const pattern = el(defs, 'pattern', { id: id, patternUnits: 'userSpaceOnUse', width: 9, height: 9 });
    el(pattern, 'rect', { width: 9, height: 9, fill: C.chamber });
    el(pattern, 'path', { d: 'M -1 10 L 10 -1 M -1 1 L 1 -1 M 8 10 L 10 8', stroke: C.hatch, 'stroke-width': 1.4 });
    return 'url(#' + id + ')';
  }
  function crossBadge(parent, x, y, radius, part) {
    const badge = el(parent, 'g', { 'data-part': part, 'aria-hidden': 'true' });
    const arm = radius * .45;
    el(badge, 'circle', { cx: n(x), cy: n(y), r: radius, fill: C.blocked, stroke: '#ffffff', 'stroke-width': 1.5 });
    line(badge, x - arm, y - arm, x + arm, y + arm, { stroke: '#ffffff', 'stroke-width': 2.4, 'stroke-linecap': 'round' });
    line(badge, x - arm, y + arm, x + arm, y - arm, { stroke: '#ffffff', 'stroke-width': 2.4, 'stroke-linecap': 'round' });
    return badge;
  }
  function sideColors(side) { return side === 'L' ? [C.left, C.leftEdge] : [C.right, C.rightEdge]; }
  function model(state) {
    if (state.model) return { sample: state.model, insertion: 0, bar: state.model.bar, tool: true };
    const c = core();
    const insertion = clamp(state.insertion, 0, 1);
    const key = c.validateKey(state.key || c.KEYS.B);
    const bar = state.bar !== false;
    return { key: key, insertion: insertion, bar: bar, sample: c.sample(key, insertion, { bar: bar, lock: state.lock, dummy: state.dummy === true }) };
  }
  // How far the bar has gone into the cuts (0 to 1). It goes in only when
  // every cut is over it, while the first BAR_WEDGE degrees of the turn press
  // it inward along the slopes of the groove.
  // The same function of the angle of the plug in both drawings (core).
  // With a key that does not fit, the plug never turns past the angle where
  // the bar meets the lower edge of a disc (core stopAngle), so the same
  // function holds.
  function barDrop(m, angle) {
    return m.bar && (m.tool || m.insertion === 1) ? core().barDrop(angle) : 0;
  }
  // The swing of a disc from its far end (no key): its pose less the pose
  // at REST, in degrees, counterclockwise seen from the key side.
  function swingOf(disc) { return disc.pose - core().poseAngle(disc.side, core().REST); }
  function swingWords(swing, en) {
    const v = Math.round(swing);
    if (v === 0) return en ? 'Swing: 0°' : '振れ：0°';
    return en ? 'Swing: ' + Math.abs(v) + '° ' + (v < 0 ? 'clockwise' : 'counterclockwise') : '振れ：' + (v < 0 ? '時計回りに' : '反時計回りに') + Math.abs(v) + '°';
  }

  // A coil spring drawn as a zigzag between top and bottom (either order).
  function zigzag(parent, x, from, to, half, extra, count) {
    const pts = [[x, from]], turns = count || 8;
    for (let i = 1; i < turns; i += 1) pts.push([x + (i % 2 ? -half : half), from + (to - from) * i / turns]);
    pts.push([x, to]);
    return el(parent, 'polyline', Object.assign({ points: points(pts), fill: 'none', stroke: C.spring, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, extra || {}));
  }

  // The key seen from the bar side (from below, with the entrance on the
  // left): the right edge of the key is the upper side of the blade, the
  // left edge the lower side. A deeper cut (larger depth) takes the edge
  // further in. Every key in the tool (the view from the bar side, the
  // picture of the key you make, the small keys on the buttons) is drawn
  // here with the same shape, only scaled: x is the shoulder, center the
  // middle of the blade, scale the size of one unit along the key. In key
  // units the blade is KEY_HALF each side of the middle where uncut, and one
  // step of depth takes the edge KEY_STEP in (the key of the core, on the
  // scale of the view from the bar side).
  const SHOULDER = 1.35, NECK = .75;
  const KEY_HALF = root.RotaryCore.KEY.half * STACK.top.unit / STACK.sx, KEY_STEP = root.RotaryCore.KEY.step * STACK.top.unit / STACK.sx;
  function keyShape(parent, key, x, center, scale, options) {
    const sx = scale, half = KEY_HALF * scale, step = KEY_STEP * scale;
    const shape = options.existing || el(parent, 'g', { 'data-part': 'key-shape' });
    const part = function (tag, name, attributes) {
      const existing = shape.querySelector('[data-part="' + name + '"]');
      if (!existing) return el(shape, tag, Object.assign({ 'data-part': name }, attributes));
      Object.keys(attributes).forEach(function (k) { existing.setAttribute(k, String(attributes[k])); });
      return existing;
    };
    const c = core();
    const left = c.edgeProfile(key, 'left'), right = c.edgeProfile(key, 'right');
    const xAt = function (v) { return n(x + v * sx); };
    const top = function (d) { return n(center - (half - d * step)); };
    const bottom = function (d) { return n(center + (half - d * step)); };
    const upper = right.map(function (p, i) { return (i ? 'L ' : 'M ') + xAt(p.x) + ' ' + top(p.d); }).join(' ');
    const lower = left.slice().reverse().map(function (p) { return 'L ' + xAt(p.x) + ' ' + bottom(p.d); }).join(' ');
    const bowLeft = xAt(-62), bowRight = xAt(-12), bowHalf = 25 * sx, corner = 10 * sx;
    const outline = upper + ' L ' + xAt(c.TIP) + ' ' + bottom(c.REST) + ' ' + lower +
      ' L ' + xAt(0) + ' ' + n(center + half * SHOULDER) + ' L ' + xAt(-3) + ' ' + n(center + half * SHOULDER) +
      ' L ' + xAt(-3) + ' ' + n(center + half * NECK) + ' L ' + bowRight + ' ' + n(center + half * NECK) +
      ' L ' + bowRight + ' ' + n(center + bowHalf - corner) + ' Q ' + bowRight + ' ' + n(center + bowHalf) + ' ' + n(bowRight - corner) + ' ' + n(center + bowHalf) +
      ' L ' + n(bowLeft + corner) + ' ' + n(center + bowHalf) + ' Q ' + bowLeft + ' ' + n(center + bowHalf) + ' ' + bowLeft + ' ' + n(center + bowHalf - corner) +
      ' L ' + bowLeft + ' ' + n(center - bowHalf + corner) + ' Q ' + bowLeft + ' ' + n(center - bowHalf) + ' ' + n(bowLeft + corner) + ' ' + n(center - bowHalf) +
      ' L ' + n(bowRight - corner) + ' ' + n(center - bowHalf) + ' Q ' + bowRight + ' ' + n(center - bowHalf) + ' ' + bowRight + ' ' + n(center - bowHalf + corner) +
      ' L ' + bowRight + ' ' + n(center - half * NECK) + ' L ' + xAt(-3) + ' ' + n(center - half * NECK) +
      ' L ' + xAt(-3) + ' ' + n(center - half * SHOULDER) + ' L ' + xAt(0) + ' ' + n(center - half * SHOULDER) + ' Z';
    const blade = { d: outline, fill: C.key, stroke: C.keyEdge, 'stroke-width': options.small ? 1.1 : 2, 'stroke-linejoin': 'round', 'data-tip-x': xAt(c.TIP), 'data-origin-x': n(x), 'data-center-y': n(center), 'data-scale': n(scale) };
    // Under the discs the key is drawn pale, so that the arms over it stand out.
    if (options.pale) blade['fill-opacity'] = .55;
    part('path', 'key-blade', blade);
    part('circle', 'key-bow-hole', { cx: xAt(-48), cy: n(center), r: n(7 * sx), fill: C.bg, stroke: C.keyEdge, 'stroke-width': options.small ? .8 : 1.5 });
    if (options.draggable) {
      shape.setAttribute('class', 'key-drag-target');
      shape.setAttribute('data-key-drag', 'true');
      shape.setAttribute('data-key-interactive', String(Boolean(options.interactive)));
      shape.setAttribute('aria-disabled', String(!options.interactive));
      // The blade alone is thinner than a finger on a narrow screen: this
      // band covers the blade and a little above and below it.
      part('rect', 'key-hit-band', { x: xAt(-3), y: n(center - half - 14), width: n((c.TIP + 3) * sx), height: n(2 * half + 28), fill: 'transparent', 'pointer-events': 'all', 'data-key-drag': 'true', 'aria-hidden': 'true' });
    }
    return shape;
  }

  // The key seen edge-on in the side view: a thin strip (its thickness) at
  // the middle of the plug, with the head seen edge-on.
  function keyEdgeOn(parent, x, y, sx, thick, interactive) {
    const c = core();
    const g = el(parent, 'g', { 'data-part': 'key-edge-on', class: 'key-drag-target', 'data-key-drag': 'true', 'data-key-interactive': String(Boolean(interactive)), 'aria-hidden': 'true' });
    el(g, 'rect', { x: n(x - 62 * sx), y: n(y - thick * 1.6), width: n(50 * sx), height: n(thick * 3.2), rx: 3, fill: C.key, stroke: C.keyEdge, 'stroke-width': 1.4 });
    el(g, 'rect', { x: n(x - 12 * sx), y: n(y - thick), width: n((c.TIP + 12) * sx), height: n(thick * 2), fill: C.key, stroke: C.keyEdge, 'stroke-width': 1.4, 'data-part': 'key-thin' });
    el(g, 'rect', { x: n(x - 3 * sx), y: n(y - 18), width: n((c.TIP + 3) * sx), height: 36, fill: 'transparent', 'pointer-events': 'all', 'data-part': 'key-hit-thin' });
    return g;
  }

  // The two stacked views of the nine discs, with the same x for each disc.
  // Upper: seen from the side, cut at the bar (the plane through the middle
  // of the plug). The heads of the discs hang on the pivot rod at the top;
  // their lower arms end just over the locking bar, which lies along the
  // bottom of the plug, pressed outward by two coil springs; the cut of a
  // lined-up disc shows as a gap at the lower end of its arm. Lower: seen
  // from the bar side, from below with the bar taken off. The flat key lies
  // across the view; its right edge is the upper side of the blade, its left
  // edge the lower side. The lower arm of each disc lies across the key,
  // and its cut is a notch in the arm.
  function renderStack(svg, state) {
    const c = core(), S = STACK, A = STACK.side, B = STACK.top;
    const m = model(state), en = state.lang === 'en';
    const angle = clamp(state.angle, 0, c.TURN);
    const previousKey = svg.querySelector('[data-part="key-shape"]');
    const selected = Math.round(clamp(state.selected, 0, c.COUNT - 1));
    const marked = state.markSelected !== false;
    const X = function (x) { return S.x0 + x * S.sx; };
    reset(svg, 1070, 664,
      en ? 'The nine discs seen from the side and from the bar side' : '9枚のディスクを真横とバーの側から見た図',
      m.tool ? (en ? 'Choose a numbered disc. The pick moves to it. The upper drawing shows the locking bar beneath the discs.' : '番号を選ぶと金色のピックが移ります。上の図の緑の棒がロッキングバーです。') : en ? 'Upper drawing, from the side, cut at the bar: the discs hang from the pivot rod at the top, and the locking bar lies along the bottom of the plug under their lower arms. The cut of a disc that is lined up shows as a gap at the lower end of its arm; when all nine have the gap, the bar can go into them. Lower drawing, from the bar side (from below, the bar taken off): the flat key enters from the left. The upper side of the blade is the right edge of the key and the lower side its left edge. The lower arm of each disc lies across the key, with its cut as a notch; blue discs are pushed by the left edge, orange discs by the right edge.' :
        '上の図は真横から見た図で、バーの所で切った断面です。ディスクは上の回転軸の棒に掛かり、下の腕の下にロッキングバーが内筒の底に沿って横たわります。そろったディスクの切り欠きは、腕の下端のすき間として見えます。9枚ともすき間があると、バーが切り欠きに入れます。下の図はバーの側から見た図で、バーを外して下から見上げています。平たい鍵が左から入ります。刃の上の縁が鍵の右の縁、下の縁が左の縁です。各ディスクの下の腕が鍵をまたぎ、切り欠きが腕のくぼみとして見えます。青のディスクは左の縁に、橙のディスクは右の縁に押されます。', previousKey);
    svg.setAttribute('role', 'group');
    const cropped = state.crop !== false;
    svg.setAttribute('viewBox', cropped ? STACK_VIEW.crop : STACK_VIEW.full);
    svg.setAttribute('data-window', cropped ? 'crop' : 'full');
    const background = svg.querySelector(':scope > rect');
    background.setAttribute('x', '-170'); background.setAttribute('width', '1250');
    svg.setAttribute('data-key-scale-x', S.sx);
    // Everything drawn from here until the key goes under the key (moved
    // there afterwards, so that the key itself is never moved and keeps its
    // focus and pointer capture).
    const add = function (node) { return node; };
    const translation = c.TIP * (m.insertion - 1);
    const keyX = X(translation);
    const interactive = state.keyInteractive !== false && angle === 0;
    const left = cropped ? 462 : 40;
    // Narrow screens show the drawing small: larger text there.
    const big = cropped, numberR = big ? 19 : 17;
    const title = { 'font-size': big ? 24 : 18, 'font-weight': 700, fill: C.muted, 'pointer-events': 'none' };
    // The columns: one per disc, the whole height of both views. They lie
    // under everything else, so a touch on the key still moves the key.
    m.sample.discs.forEach(function (disc, i) {
      const x = X(disc.x);
      const blocked = Boolean(state.showBlockers) && m.bar && !disc.aligned;
      const feelsSet = disc.aligned || disc.under === 'half';
      const note = m.tool ? (feelsSet ? (en ? ' (some play)' : '（遊びあり）') : '') : disc.aligned ? (en ? ' (lined up)' : '（そろっている）') : blocked ? (en ? ' (holding up the bar)' : '（バーを受け止めている）') : '';
      const target = add(el(svg, 'g', {
        'data-disc-select': i, role: 'button', tabindex: 0, 'aria-pressed': String(i === selected),
        'aria-label': (en ? 'View disc ' + (i + 1) + ' (' + (disc.side === 'L' ? 'left' : 'right') + ') from the front' : (i + 1) + '番のディスク（' + (disc.side === 'L' ? '左' : '右') + '）を正面から見る') + note, class: 'disc-select-target'
      }));
      el(target, 'rect', { x: n(x - 25), y: S.hit[0], width: 50, height: S.hit[1] - S.hit[0], fill: 'transparent', 'pointer-events': 'all', 'data-part': 'disc-column', 'aria-hidden': 'true' });
      const sideColor = sideColors(disc.side);
      el(target, 'circle', { cx: n(x), cy: S.numberY, r: big ? S.ring + 2 : S.ring, fill: 'none', stroke: sideColor[0], 'stroke-width': 3.5, 'data-part': 'side-ring', 'data-side': disc.side });
      el(target, 'circle', { cx: n(x), cy: S.numberY, r: numberR, fill: feelsSet ? C.good : C.bg, stroke: blocked ? C.blocked : feelsSet ? C.good : C.selected, 'stroke-width': blocked ? 3.5 : i === selected && marked ? 3 : 1.4, 'data-part': 'disc-number' });
      text(target, x, S.numberY + (big ? 9 : 8), String(i + 1), { 'text-anchor': 'middle', 'font-size': big ? 27 : LABEL, 'font-weight': 700, fill: feelsSet ? '#ffffff' : blocked ? C.blocked : C.text, 'pointer-events': 'none' });
      text(target, x, S.sideLabel, disc.side === 'L' ? (en ? 'L' : '左') : (en ? 'R' : '右'), { 'text-anchor': 'middle', 'font-size': big ? 25 : 18, 'font-weight': 700, fill: sideColor[1], 'pointer-events': 'none', 'data-part': 'side-label', 'data-side': disc.side });
    });
    // ---- Upper: from the side, a section at the bar. Page y = guide - (model y) x sideScale.
    const sideScale = (A.guide - A.plug[0]) / c.PLUG_RADIUS, barSize = c.BAR_SIZE;
    const Y = function (y) { return A.guide - y * sideScale; };
    const spanX = X(4), spanW = (c.TIP - 8) * S.sx;
    add(text(svg, left, A.title, en ? 'Side view: the section at the bar' : '真横から見た図（バーの所の断面）', Object.assign({ 'data-part': 'title-side' }, title)));
    add(el(svg, 'rect', { x: S.x0, y: A.housing[0], width: S.end - S.x0, height: A.housing[1] - A.housing[0], rx: 12, fill: C.housing, stroke: C.stroke, 'stroke-width': 2, 'pointer-events': 'none', 'data-part': 'housing-side' }));
    add(el(svg, 'rect', { x: S.x0, y: A.plug[0], width: S.end - S.x0 - 6, height: A.plug[1] - A.plug[0], fill: C.plug, stroke: C.stroke, 'stroke-width': 1.4, 'pointer-events': 'none', 'data-part': 'plug-side' }));
    // The groove of the housing below the plug, from the shear line out to the apex of the V.
    if (m.bar) add(el(svg, 'rect', { x: n(spanX), y: n(Y(-c.PLUG_RADIUS)), width: n(spanW), height: n((c.BAR_TIP + .2) * sideScale), fill: hatch(svg, 'groove-hatch-side-' + titleSequence), stroke: C.hatch, 'stroke-width': 1, 'pointer-events': 'none', 'data-part': 'bar-groove-side' }));
    else add(text(svg, X(6), Y(-9) + 18, en ? 'No locking bar' : 'ロッキングバーなし', { 'font-size': LABEL, fill: C.muted, 'pointer-events': 'none', 'data-part': 'no-bar-side' }));
    // The spacers between the discs: from the top of the plug down to the
    // slot of the bar (the section is at the bar).
    const spacerX = function (i) { return X(c.POSITIONS[i] + 7) - A.spacerW / 2; };
    for (let i = 0; i < c.COUNT - 1; i += 1) add(el(svg, 'rect', { x: n(spacerX(i)), y: n(Y(c.DISC.spacer.radius)), width: A.spacerW, height: n(Y(-c.DISC_BOTTOM) - Y(c.DISC.spacer.radius)), fill: C.spacer, stroke: C.spacerEdge, 'stroke-width': .8, 'pointer-events': 'none', 'data-part': 'spacer-side' }));
    // The pivot rod through the heads of the discs (the rods of the left and
    // the right discs are at the same height, so one line), and the backup
    // pin under the key.
    add(line(svg, spanX, Y(c.DISC.pivot[1]), spanX + spanW, Y(c.DISC.pivot[1]), { stroke: C.rod, 'stroke-width': n(2 * c.DISC.rod * sideScale), 'stroke-linecap': 'round', 'pointer-events': 'none', 'data-part': 'rod-side' }));
    // The end of each tumbler spring: from the top of the head to the wall of the plug.
    m.sample.discs.forEach(function (disc) {
      const x = X(disc.x);
      add(line(svg, x - 6, Y(c.DISC.section.head[1]), x - 11, Y(c.DISC.section.head[1]) - 13, { stroke: C.spring, 'stroke-width': 1.6, 'stroke-linecap': 'round', 'pointer-events': 'none', 'data-part': 'tumbler-spring-side' }));
    });
    add(el(svg, 'rect', { x: n(spanX), y: n(Y(c.DISC.pin.at[1] + c.DISC.pin.r)), width: n(spanW), height: n(2 * c.DISC.pin.r * sideScale), rx: 3, fill: C.rod, opacity: .85, 'pointer-events': 'none', 'data-part': 'pin-side' }));
    if (!m.tool) add(keyEdgeOn(svg, keyX, A.guide, S.sx, A.keyThick, interactive));
    const w = A.stripW / 2;
    const headTop = Y(c.DISC.section.head[1]), headBottom = Y(c.DISC.section.head[0]), armTop = Y(c.DISC.section.arm[1]), armBottom = Y(c.DISC.section.arm[0]);
    const cutTop = Y(-(c.DISC_BOTTOM - c.CUT_DEPTH));
    m.sample.discs.forEach(function (disc, i) {
      const x = X(disc.x), colors = sideColors(disc.side);
      const blocked = Boolean(state.showBlockers) && m.bar && !disc.aligned;
      const group = add(el(svg, 'g', { 'data-disc': i + 1, 'data-side': disc.side, 'data-offset': n(disc.offset), 'data-aligned': String(disc.aligned), 'data-blocked': String(blocked), 'pointer-events': 'none' }));
      // The frame of the chosen disc ends a little above the lower end of
      // the arm, so that it never lies on the bar (whose inner face rises
      // to the lower edges of the discs when a key that does not fit is tried).
      if (marked && i === selected) el(group, 'rect', { x: x - 20, y: n(headTop - 9), width: 40, height: n(armBottom - 2 - (headTop - 9)), rx: 7, fill: 'none', stroke: C.selected, 'stroke-width': 2, 'stroke-dasharray': '4 4', 'data-part': 'disc-frame' });
      // The head (on the rod) and the lower arm (over the bar), cut at the bar.
      el(group, 'rect', { x: x - w, y: n(headTop), width: A.stripW, height: n(headBottom - headTop), rx: 2, fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'data-part': 'disc-head' });
      el(group, 'rect', { x: x - w, y: n(armTop), width: A.stripW, height: n(armBottom - armTop), rx: 2, fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'data-part': 'disc-arm' });
      // The cut: a gap at the lower end of the arm, only when it is over the bar.
      if (m.tool && !disc.aligned && disc.room) {
        el(group, 'rect', { x: x - w, y: n(armBottom - disc.room * sideScale), width: A.stripW, height: n(disc.room * sideScale), fill: C.chamber, 'data-part': 'shallow-cut' });
      }
      if (disc.aligned) el(group, 'rect', { x: x - w, y: n(cutTop), width: A.stripW, height: n(armBottom - cutTop), fill: C.chamber, 'data-part': 'disc-cut' });
      if (disc.aligned) [-1, 1].forEach(function (s) { line(group, x + s * (w + 2), cutTop - .6, x + s * (w + 2), armBottom + .3, { stroke: C.good, 'stroke-width': 3.5, 'data-part': 'aligned-mark' }); });
      // The mark of a disc that holds up the bar, beside the lower end of its arm, above the bar.
      if (blocked) crossBadge(group, x + w + 9, cutTop - 3, 9, 'blocking-mark');
    });
    // The line of the cuts, through the middle of the gaps.
    if (m.bar) add(line(svg, spanX, Y(-(c.DISC_BOTTOM - c.CUT_DEPTH / 2)), spanX + spanW, Y(-(c.DISC_BOTTOM - c.CUT_DEPTH / 2)), { stroke: C.bar, 'stroke-width': 2, 'stroke-dasharray': '6 5', 'pointer-events': 'none', 'data-part': 'bar-line' }));
    if (m.bar) {
      // The bar turns with the plug: seen from the side, its middle is at the
      // height the front view gives (core barCenter), on the same scale as
      // the plug of this drawing. It goes up toward the discs while the plug
      // turns, and back down when it turns back.
      const drop = barDrop(m, angle), a = angle * Math.PI / 180, cos = Math.cos(a);
      const radius = c.BAR_REST_CENTER - drop * c.BAR_TRAVEL, height = radius * cos;
      const middle = A.guide + height * sideScale, size = barSize * sideScale;
      // The two springs between the seat and the bar, at the ends of the
      // bar (before disc 1 and after disc 9), where they hide no disc and
      // no spacer. Seen from the side they turn with the plug, like the bar.
      // Two separate things show on them. Pressed in by the bar (the first
      // BAR_WEDGE degrees), a spring is shorter with the same number of
      // coils, so its coils are closer. Turning away with the plug, it is
      // seen at a slant: shorter in the drawing with coils as far apart as
      // before (fewer of them show), and fainter, until it is gone at 90°.
      const seat = A.guide + c.SPRING_SEAT * cos * sideScale, face = A.guide + (radius - barSize / 2) * cos * sideScale;
      const length = radius - barSize / 2 - c.SPRING_SEAT, coils = Math.max(1, Math.round(SPRING_COILS * cos));
      const pitch = length / SPRING_COILS, fade = Math.max(0, Math.min(1, (cos - .05) / .95));
      if (fade > 0) [c.POSITIONS[0] - SPRING_END, c.POSITIONS[c.COUNT - 1] + SPRING_END].forEach(function (px) {
        const x = X(px), g = add(el(svg, 'g', { 'data-part': 'bar-spring-side', 'data-length': n(length), 'data-pitch': n(pitch), 'data-coils': coils, opacity: n(fade), 'pointer-events': 'none' }));
        line(g, x - SPRING_HALF, seat, x + SPRING_HALF, seat, { stroke: C.spring, 'stroke-width': 3, 'stroke-linecap': 'round' });
        zigzag(g, x, face, seat, SPRING_HALF, { stroke: C.spring }, coils);
      });
      const bar = add(el(svg, 'g', { 'data-part': 'bar-side', 'data-drop': n(drop), 'data-height': n(height), 'pointer-events': 'none' }));
      if (m.tool && m.sample.tilted && !m.sample.blocked) bar.setAttribute('transform', 'rotate(-0.7 810 ' + middle + ')');
      el(bar, 'rect', { x: n(spanX), y: n(middle - size / 2), width: n(spanW), height: n(size), rx: 4, fill: C.bar, stroke: C.barEdge, 'stroke-width': 1.6, opacity: angle > 0 ? .92 : 1 });
      // The name inside the bar (BAR_SIZE x sideScale = 32 px tall): larger on narrow screens, like the other texts.
      const barFont = big ? 24 : 17;
      text(bar, X(8), middle + barFont * .36, en ? 'Locking bar' : 'ロッキングバー', { 'font-size': barFont, 'font-weight': 700, fill: '#ffffff', 'data-part': 'bar-name' });
    }
    // ---- Lower: from the bar side (from below, the bar taken off). Page y
    // = keyY - (model x) x unit: the right edge of the key is up on the page.
    const T = function (x) { return B.keyY - x * B.unit; };
    add(text(svg, left, B.title, en ? 'From the bar side (bar removed)' : 'バーの側から見た図（バーを外して下から）', Object.assign({ 'data-part': 'title-top' }, title)));
    add(el(svg, 'rect', { x: S.x0, y: B.housing[0], width: S.end - S.x0, height: B.housing[1] - B.housing[0], rx: 12, fill: C.housing, stroke: C.stroke, 'stroke-width': 2, 'pointer-events': 'none', 'data-part': 'housing-top' }));
    add(el(svg, 'rect', { x: S.x0, y: B.plug[0], width: S.end - S.x0 - 6, height: B.plug[1] - B.plug[0], fill: C.plug, stroke: C.stroke, 'stroke-width': 1.4, 'pointer-events': 'none', 'data-part': 'plug-top' }));
    for (let i = 0; i < c.COUNT - 1; i += 1) add(el(svg, 'rect', { x: n(spacerX(i)), y: B.plug[0] + 2, width: A.spacerW, height: B.plug[1] - B.plug[0] - 4, fill: C.spacer, opacity: .8, 'pointer-events': 'none', 'data-part': 'spacer-top' }));
    // Which side of the blade is which edge (the legend says it in full):
    // the right edge above the discs at the back of the lock, where the arm
    // of the last disc (a right disc) never reaches; the left edge below the
    // discs at the entrance, where the arm of the first disc (a left disc)
    // never reaches.
    add(text(svg, S.end - 7, B.plug[0] + 24, en ? '↑R' : '↑右', { 'font-size': big ? 23 : 16, 'font-weight': 700, fill: C.rightEdge, 'text-anchor': 'end', 'pointer-events': 'none', 'data-part': 'edge-name-right' }));
    add(text(svg, S.x0 + 7, B.plug[1] - 4, en ? '↓L' : '↓左', { 'font-size': big ? 23 : 16, 'font-weight': 700, fill: C.leftEdge, 'pointer-events': 'none', 'data-part': 'edge-name-left' }));
    if (state.hint) {
      // The label, then the arrow, on one row well above the tip of the key
      // and left of the lock (HINT): clear of the key, the frame, and the title.
      const hint = add(el(svg, 'g', { 'data-part': 'drag-hint', 'aria-hidden': 'true', 'pointer-events': 'none' }));
      const words = en ? 'Drag' : '右へ', size = big ? 24 : 20, y = HINT.y;
      const width = en ? words.length * size * .6 : words.length * size;
      text(hint, HINT.x, y + size * .35, words, { 'font-size': size, fill: C.selected, 'font-weight': 700, 'data-part': 'drag-hint-label' });
      const from = HINT.x + width + 8, to = HINT.end;
      line(hint, from, y, to - 12, y, { stroke: C.selected, 'stroke-width': 4, 'data-part': 'drag-hint-arrow' });
      el(hint, 'polygon', { points: points([[to - 12, y - 8], [to - 12, y + 8], [to, y]]), fill: C.selected });
    }
    // The key (kept between draws).
    if (m.tool) {
      if (!m.sample.open) tools(svg, X(m.sample.discs[selected].x), m.sample.discs[selected].depth, angle > 0);

    } else {
      if (previousKey) Array.from(svg.childNodes).forEach(function (node) { if (node !== previousKey) svg.insertBefore(node, previousKey); });
      keyShape(svg, m.key, keyX, B.keyY, S.sx, { existing: previousKey, draggable: true, interactive: interactive, pale: true });
      const percent = Math.round(m.insertion * 100);
      const slider = {
        role: 'slider', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent,
        'aria-valuetext': percent === 0 ? (en ? 'Outside the lock' : '錠前の外') : percent === 100 ? (en ? 'Fully inserted' : '奥まで入った') : percent + '%',
        'aria-label': en ? 'Key. Drag it, or use the left and right arrow keys.' : '鍵。ドラッグか、左右の矢印キーで動かす'
      };
      const keyGroup = svg.querySelector('[data-part="key-shape"]');
      Object.keys(slider).forEach(function (name) { keyGroup.setAttribute(name, String(slider[name])); });
    }
    // Where the bar lies (taken off here): straight under the middle of the key.
    if (m.bar) {
      const drop = barDrop(m, angle);
      el(svg, 'line', { x1: n(spanX), y1: B.keyY, x2: n(spanX + spanW), y2: B.keyY, stroke: C.bar, 'stroke-width': drop > 0 ? 3 : 2, 'stroke-dasharray': drop > 0 ? 'none' : '6 5', opacity: drop > 0 ? 1 : .9, 'pointer-events': 'none', 'data-part': 'bar-track' });
    }
    // Over the key: the lower arm of each disc, across the key, with its
    // cut as a notch; a dot where the edge of the key pushes the disc.
    m.sample.discs.forEach(function (disc, i) {
      const x = X(disc.x), colors = sideColors(disc.side), dw = B.discW / 2;
      const g = el(svg, 'g', { 'data-disc-top': i + 1, 'data-side': disc.side, 'pointer-events': 'none' });
      const arm = c.discPose(disc.side, disc.step, disc.depth).points.filter(function (p) { return p[1] < -5; }).map(function (p) { return p[0]; });
      const x0 = Math.min.apply(null, arm), x1 = Math.max.apply(null, arm);
      const top = T(x1), bottom = T(x0);
      el(g, 'rect', { x: n(x - dw), y: n(top), width: B.discW, height: n(bottom - top), rx: 3, fill: colors[0], stroke: colors[1], 'stroke-width': 1.4, 'data-part': 'disc-across', 'data-x0': n(x0), 'data-x1': n(x1) });
      const dx = c.cutCenter(disc.side, disc.step, disc.depth)[0];
      el(g, 'rect', { x: n(x - dw + 1), y: n(T(dx + c.CUT_HALF)), width: B.discW - 2, height: n(c.CUT_WIDTH * B.unit), fill: C.plug, 'data-part': 'disc-cut-top', 'data-dx': n(dx) });
      if (m.tool) {
        for (const [name, shift] of [['A', 1], ['half', 1], ['C', -1]]) {
          if (!disc.grooves[name]) continue;
          const at = c.cutCenter(disc.side, disc.step + shift, disc.depth);
          line(g, x - dw + 2, T(at[0]), x + dw - 2, T(at[0]), { stroke: C.keyEdge, 'stroke-width': 3, 'data-part': 'shallow-mark' });
        }
      }
      if (disc.touching) {
        const edgeY = T(c.keyEdgeX(disc.side, disc.depth));
        el(g, 'circle', { cx: n(x), cy: n(edgeY), r: 5, fill: colors[1], stroke: '#ffffff', 'stroke-width': 1.4, 'data-part': 'key-contact' });
      }
      if (marked && i === selected) el(g, 'rect', { x: x - 20, y: n(top - 8), width: 40, height: n(bottom - top + 16), rx: 7, fill: 'none', stroke: C.selected, 'stroke-width': 2, 'stroke-dasharray': '4 4', 'data-part': 'disc-frame-top' });
    });
    // Keys A and C: the cut that differs from key B, marked where it is now:
    // on the edge its disc reads (the lower side for a left disc, the upper
    // side for a right disc), the cut of key B drawn there as a dashed line,
    // and the number with lower or higher along the bottom of the plug.
    if (state.markCuts) {
      const right = c.KEYS.B, side = c.LOCK.sides;
      const keyHalf = c.KEY.half * B.unit, keyStep = c.KEY.step * B.unit;
      c.POSITIONS.forEach(function (px, i) {
        const edge = side[i] === 'L' ? 'left' : 'right';
        const own = m.key[edge][i], fit = right[edge][i];
        if (own === fit) return;
        const low = own > fit, x = X(px + translation);
        if (x < (cropped ? 450 : 20) + 40) return;
        const sign = edge === 'left' ? 1 : -1, edgeAt = function (d) { return B.keyY + sign * (keyHalf - d * keyStep); };
        const g = el(svg, 'g', { 'data-part': 'cut-mark', 'data-kind': low ? 'low' : 'high', 'data-disc': i + 1, 'data-edge': edge, 'pointer-events': 'none' });
        const x1 = X(px - c.CUT_FLAT + translation), x2 = X(px + c.CUT_FLAT + translation);
        line(g, x1, edgeAt(fit), x2, edgeAt(fit), { stroke: C.blocked, 'stroke-width': 3, 'stroke-dasharray': '5 3', 'data-part': 'cut-mark-fit' });
        line(g, x1, edgeAt(fit), x1, edgeAt(own), { stroke: C.blocked, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' });
        line(g, x2, edgeAt(fit), x2, edgeAt(own), { stroke: C.blocked, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' });
        const words = en ? (i + 1) + ': ' + (low ? 'lower' : 'higher') : (i + 1) + '番：' + (low ? '低い' : '高い');
        text(g, x, B.plug[1] - 6, words, { 'text-anchor': 'middle', 'font-size': big ? 26 : 17, 'font-weight': 700, fill: C.blocked, stroke: '#ffffff', 'stroke-width': 5, 'stroke-linejoin': 'round', 'paint-order': 'stroke', 'data-part': 'cut-mark-label' });
      });
    }
    if (angle > 0 && !state.hideTurnNote) {
      // In the empty space left of the lock, in the side view: under the
      // title and above the bow of the key (whose top is at guide - 1.6 x
      // keyThick = 150), so that no row lies on the key.
      const note = el(svg, 'g', { 'pointer-events': 'none', 'data-part': 'turn-note' });
      (en ? ['The bar turns with the plug; here it is', 'drawn at the height seen from the side.', 'See the front view for the turn.'] : ['バーは内筒と一緒に回ります。', 'この図では、横から見た高さで描いています。', '回る様子は正面から見た図で見てください。']).forEach(function (row, i) {
        text(note, 40, 62 + i * 26, row, { 'font-size': 18, 'font-weight': i < 2 ? 400 : 700, fill: C.text });
      });
    }
  }

  // The chosen disc seen from the front (from the entrance): the housing
  // with the V-shaped groove for the bar below, the plug, the shear line,
  // the C-shaped disc hanging on its pivot rod with its cut in the lower
  // arm, the tumbler spring, the backup pin, the key cut across, and the
  // locking bar at the bottom.
  // The close-up under the front view: where it is, its size, and how much
  // it is enlarged. height: of the whole front drawing.
  const INSET = Object.freeze({ x: 20, y: 470, width: 460, height2: 220, zoom: 3, height: 708, below: .8 });
  const FACE = Object.freeze({ cx: 250, cy: 222, s: 8, housing: root.RotaryCore.HOUSING_RADIUS, plug: root.RotaryCore.PLUG_RADIUS });
  // The V-shaped groove for the bar in the housing (model units, y up). Its
  // walls are where the tip of the bar is while the plug turns from 0 to
  // BAR_WEDGE degrees: the tip slides along the wall as it goes into the cut.
  function barTipRadius(drop) { return core().DISC_BOTTOM + core().BAR_GAP + core().BAR_SIZE - drop * core().BAR_TRAVEL; }
  function grooveOutline() {
    const c = core(), right = [];
    for (let a = 0; a <= c.BAR_WEDGE; a += 1) {
      const r = barTipRadius(c.barDrop(a));
      if (r < FACE.plug) break;
      const rad = a * Math.PI / 180;
      right.push([r * Math.sin(rad), -r * Math.cos(rad)]);
    }
    const last = right[right.length - 1], edge = Math.asin(last[0] / FACE.plug) + .03;
    right.push([FACE.plug * Math.sin(edge), -(FACE.plug * Math.cos(edge) - .05)]);
    // From the apex (where the pointed tip of the bar rests), up one wall,
    // then down the other.
    const wall = right.slice(1);
    const left = wall.slice().reverse().map(function (p) { return [-p[0], p[1]]; });
    return [right[0]].concat(wall, left);
  }
  // A hole as a 16-sided polygon (model units).
  function ring(at, r) {
    const out = [];
    for (let k = 0; k < 16; k += 1) { const a = k * Math.PI / 8; out.push([at[0] + r * Math.cos(a), at[1] + r * Math.sin(a)]); }
    return out;
  }
  function renderFront(svg, state) {
    const c = core(), F = FACE;
    const m = model(state), en = state.lang === 'en';
    const selected = Math.round(clamp(state.selected, 0, c.COUNT - 1));
    const disc = m.sample.discs[selected];
    const angle = clamp(state.angle, 0, c.TURN);
    const cx = F.cx, cy = F.cy, s = F.s;
    const FX = function (x) { return n(cx + x * s); };
    const FY = function (y) { return n(cy - y * s); };
    const at = function (p) { return [FX(p[0]), FY(p[1])]; };
    const polar = function (r, deg) { const a = deg * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; };
    const sideName = disc.side === 'L' ? (en ? 'left' : '左') : (en ? 'right' : '右');
    reset(svg, 500, INSET.height,
      en ? 'Disc ' + (selected + 1) + ' seen from the front' : (selected + 1) + '番のディスクを正面から見た図',
      m.tool ? (en ? 'Watch the cut and the bar in the close-up.' : '拡大図で切り欠きとバーの位置を比べます。') : en ? 'The plug, the disc, the tumbler spring, the backup pin, and the key turn together. The housing and its groove do not move. The disc swings about its pivot rod inside the plug and never reaches the housing; the locking bar lies at the bottom of the plug, under the lower arm of the disc.' : '内筒・ディスク・タンブラーバネ・バックアップピン・鍵は一緒に回ります。外筒と溝は動きません。ディスクは内筒の中で回転軸のまわりに振れ、外筒には届きません。ロッキングバーは内筒の下、ディスクの下の腕の下にあります。');
    const tight = Boolean(state.tight);
    const labelSize = tight ? 24 : 22;
    const labelWidth = function (content) { return content.length * labelSize * (en ? .56 : 1); };
    if (tight) svg.setAttribute('viewBox', '0 4 500 ' + (INSET.height - 8));
    // Everything that the close-up shows again, in one group.
    const sceneId = 'front-scene-' + (++titleSequence);
    const scene = el(svg, 'g', { id: sceneId, 'data-part': 'front-scene' });
    text(svg, 20, 32, en ? 'Disc ' + (selected + 1) + ' (' + sideName + ')' : (selected + 1) + '番のディスク（' + sideName + '）', { 'font-size': labelSize, 'font-weight': 700, 'data-part': 'front-heading' });
    // How far the plug has turned: only while it is turned.
    if (angle > 0) text(svg, 484, 32, (en ? 'Plug: ' : '内筒：') + Math.round(angle) + '°', { 'font-size': labelSize, 'font-weight': 700, 'text-anchor': 'end', 'data-part': 'plug-angle' });
    el(scene, 'circle', { cx: cx, cy: cy, r: F.housing * s, fill: C.housing, stroke: C.stroke, 'stroke-width': 2, 'data-part': 'housing-front' });
    // The groove for the bar below the plug: two slopes like a V (narrower toward the bottom).
    if (m.bar) el(scene, 'polygon', { points: points(grooveOutline().map(at)), fill: hatch(svg, 'groove-hatch-front-' + titleSequence), stroke: C.hatch, 'stroke-width': 1.2, 'data-part': 'bar-groove-front' });
    const moving = el(scene, 'g', { transform: 'rotate(' + n(angle) + ' ' + cx + ' ' + cy + ')', 'data-part': 'plug-turning' });
    el(moving, 'circle', { cx: cx, cy: cy, r: F.plug * s, fill: C.plug, stroke: C.stroke, 'stroke-width': 1.4, 'data-part': 'plug-front' });
    // The spacer behind the disc, and the slot of the bar in the wall of the plug.
    el(moving, 'circle', { cx: cx, cy: cy, r: n(c.DISC.spacer.radius * s), fill: C.spacer, 'data-part': 'spacer-front' });
    if (m.bar) el(moving, 'rect', { x: FX(-c.SLOT_HALF), y: FY(-c.DISC_BOTTOM), width: n(2 * c.SLOT_HALF * s), height: n((c.PLUG_RADIUS - c.DISC_BOTTOM) * s), fill: C.chamber, stroke: '#9aaeb7', 'stroke-width': 1, 'data-part': 'bar-slot' });
    const drop = barDrop(m, angle);
    if (m.bar) {
      // The springs of the bar sit between the discs, so here one is behind
      // the disc: dashed. It is shorter as the bar goes in.
      const face = -(c.DISC_BOTTOM + c.BAR_GAP) + drop * c.BAR_TRAVEL;
      const spring = el(moving, 'g', { 'data-part': 'bar-spring-front', 'data-length': n(-face - c.SPRING_SEAT) });
      line(spring, FX(-.8), FY(-c.SPRING_SEAT), FX(.8), FY(-c.SPRING_SEAT), { stroke: C.spring, 'stroke-width': 2.5, 'stroke-linecap': 'round' });
      zigzag(spring, FX(0), FY(face), FY(-c.SPRING_SEAT), .45 * s, { 'stroke-dasharray': '3 2', 'stroke-width': 1.8 });
    }
    // The disc, hanging on its pivot rod and turned about it into its pose.
    const colors = sideColors(disc.side), pivot = c.pivotOf(disc.side), shape = c.discShape(disc.side, disc.step);
    const swing = swingOf(disc);
    const discGroup = el(moving, 'g', { transform: 'rotate(' + n(-disc.pose) + ' ' + FX(pivot[0]) + ' ' + FY(pivot[1]) + ')', 'data-part': 'disc-turning', 'data-angle': n(disc.pose), 'data-swing': n(swing) });
    const path = function (pts) { return 'M ' + pts.map(function (p) { return at(p).join(' '); }).join(' L ') + ' Z'; };
    el(discGroup, 'path', { d: path(shape.points) + ' ' + shape.holes.map(function (h) { return path(ring(h.at, h.r)); }).join(' '), 'fill-rule': 'evenodd', fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'data-part': 'disc-front', 'data-offset': n(disc.offset) });
    // Dummy grooves (only when the discs have them): a step either side of the cut.
    [['A', 1], ['C', -1], ['half', 1]].forEach(function (g) {
      if (!disc.grooves[g[0]]) return;
      const p = c.cutCenter(disc.side, disc.step + g[1], 0);
      if (m.tool) {
        const w = g[0] === 'half' ? c.CUT_WIDTH : .64;
        const h = g[0] === 'half' ? c.CUT_DEPTH / 2 : c.DUMMY_DEPTH;
        const depth = disc.step + g[1];
        const slot = [[-w/2,-.14],[-w/2,h],[w/2,h],[w/2,-.14]].map(([x,y]) =>
          at(c.rotateAbout([x,y-c.DISC_BOTTOM],pivot,-c.poseAngle(disc.side,depth))));
        el(discGroup,'polyline',{points:points(slot),fill:C.chamber,stroke:C.keyEdge,'stroke-width':.7,'data-part':'dummy-groove-front','data-groove':g[0]});
        return;
      }
      el(discGroup, 'circle', { cx: FX(p[0]), cy: FY(p[1]), r: 1.6, fill: colors[1], opacity: .6, 'data-part': 'dummy-groove-front', 'data-groove': g[0] });
    });
    // The pivot rod (of this side) and the backup pin under the key.
    el(moving, 'circle', { cx: FX(pivot[0]), cy: FY(pivot[1]), r: n(c.DISC.rod * s), fill: C.rod, 'data-part': 'axis-rod' });
    el(moving, 'circle', { cx: FX(c.DISC.pin.at[0]), cy: FY(c.DISC.pin.at[1]), r: n(c.DISC.pin.r * s), fill: C.rod, 'data-part': 'backup-pin' });
    // The tumbler spring: a wire from its hole in the head, bending to the
    // wall of the plug and running along it (an arc), where its end pushes.
    const sign = c.sign(disc.side), hole = c.rotateAbout(disc.side === 'L' ? c.DISC.springHole.at : [-c.DISC.springHole.at[0], c.DISC.springHole.at[1]], pivot, disc.pose);
    const from = sign > 0 ? c.DISC.spring.from : 180 - c.DISC.spring.from, to = sign > 0 ? c.DISC.spring.to : 180 - c.DISC.spring.to;
    const start = polar(c.DISC.spring.radius, from), end = polar(c.DISC.spring.radius, to), R = n(c.DISC.spring.radius * s);
    el(moving, 'path', { d: 'M ' + at(hole).join(' ') + ' Q ' + FX(hole[0]) + ' ' + FY(start[1]) + ' ' + at(start).join(' ') + ' A ' + R + ' ' + R + ' 0 0 ' + (to > from ? 0 : 1) + ' ' + at(end).join(' '), fill: 'none', stroke: C.spring, 'stroke-width': 2.5, 'stroke-linecap': 'round', 'data-part': 'tumbler-spring' });
    // The key, cut across where this disc is. The edge this disc reads is dark.
    if (m.tool && !m.sample.open) {
      const tip = -c.sign(disc.side) * c.keyEdge(disc.depth);
      line(moving, cx, cy, FX(tip), cy, { stroke: C.keyEdge, 'stroke-width': 5, 'data-part': 'pick-front' });
      el(moving, 'circle', { cx: FX(tip), cy, r: 4, fill: C.key, stroke: C.keyEdge });
      el(moving, 'path', { d: 'M250 228h12v15', stroke: C.rod, 'stroke-width': 5, fill: 'none', 'data-part': 'wrench-front' });
    }
    const along = disc.x - c.TIP * (m.insertion - 1);
    if (along >= 0 && along <= c.TIP) {
      const dl = c.depthAt(m.key, 'left', along), dr = c.depthAt(m.key, 'right', along);
      const xl = -c.keyEdge(dl), xr = c.keyEdge(dr);
      if (xr - xl > .2) {
        el(moving, 'rect', { x: FX(xl), y: FY(c.KEY.thick), width: n((xr - xl) * s), height: n(2 * c.KEY.thick * s), fill: C.key, stroke: 'none', 'data-part': 'key-section' });
        const own = disc.side === 'L' ? xl : xr, other = disc.side === 'L' ? xr : xl;
        line(moving, FX(other), FY(c.KEY.thick), FX(other), FY(-c.KEY.thick), { stroke: C.keyPale, 'stroke-width': 3, 'data-part': 'key-pass-edge' });
        line(moving, FX(own), FY(c.KEY.thick), FX(own), FY(-c.KEY.thick), { stroke: C.keyEdge, 'stroke-width': 4, 'data-part': 'key-contact-edge' });
        if (disc.touching) el(moving, 'circle', { cx: FX(own), cy: FY(0), r: 4.5, fill: colors[1], stroke: '#ffffff', 'stroke-width': 1.2, 'data-part': 'key-contact' });
      }
    }
    // The locking bar at the bottom: its neck under the lower edges of the
    // discs, its tip in the groove of the housing; it goes into the cut as
    // the plug starts to turn.
    let barPoint = null;
    if (m.bar) {
      el(moving, 'polygon', { points: points(c.barSection(drop).map(at)), fill: C.bar, stroke: C.barEdge, 'stroke-width': 1.4, 'stroke-linejoin': 'round', 'data-part': 'bar-front', 'data-drop': n(drop * c.BAR_TRAVEL) });
      barPoint = [-c.BAR_HALF, -(c.DISC_BOTTOM + c.BAR_GAP + c.BAR_NECK + (c.BAR_BODY - c.BAR_NECK) / 2) + drop * c.BAR_TRAVEL];
    }
    el(scene, 'circle', { cx: cx, cy: cy, r: F.plug * s, fill: 'none', stroke: C.shear, 'stroke-width': 2.4, 'stroke-dasharray': '4 4', 'pointer-events': 'none', 'data-part': 'shear-line-front' });
    if (state.showBlockers && m.bar && !disc.aligned) crossBadge(svg, FX(2.6), FY(-13.4), 11, 'blocking-mark');
    // Labels with leaders: on the left the tumbler spring, the shear line,
    // the disc, and the bar; on the right the housing, the pivot rod, the
    // plug, the key, and the backup pin.
    const turned = function (x, y) {
      const a = angle * Math.PI / 180, dx = FX(x) - cx, dy = FY(y) - cy;
      return [n(cx + dx * Math.cos(a) - dy * Math.sin(a)), n(cy + dx * Math.sin(a) + dy * Math.cos(a))];
    };
    const tag = function (x, y, content, part, fill, anchor) { text(svg, x, y, content, Object.assign({ 'font-size': labelSize, fill: fill || C.text, 'data-part': part }, anchor ? { 'text-anchor': anchor } : {})); };
    const lead = function (x1, y1, to, part, stroke) { line(svg, x1, y1, to[0], to[1], { stroke: stroke || C.stroke, 'stroke-width': 1.4, 'data-part': part }); };
    // The tumbler spring runs along the wall on the side of the back of the
    // disc, and the pivot rod is on the other side: for a left disc the
    // spring is at the left and the rod at the right, for a right disc the
    // other way round. Their two labels take the side of their part, so
    // that the two leaders stay short and never cross: one at the top left;
    // on the right, the rod's under the housing's, or the spring's (longer)
    // above it, where the housing is narrower.
    const springName = en ? 'Tumbler spring' : 'タンブラーバネ', rodName = en ? 'Pivot rod' : '回転軸';
    const upperLeft = function (name, part) { tag(16, 66, name, part); return [20 + labelWidth(name), 58]; };
    const atRight = function (y, name, part) { tag(484, y, name, part, null, 'end'); return [484 - labelWidth(name) - 6, y - 8]; };
    const springFrom = disc.side === 'L' ? upperLeft(springName, 'label-spring') : atRight(60, springName, 'label-spring');
    // To the bend of the spring, where it meets the wall of the plug near the top.
    const springBend = polar(c.DISC.spring.radius, from);
    lead(springFrom[0], springFrom[1], turned(springBend[0], springBend[1]), 'spring-leader');
    const rodFrom = disc.side === 'L' ? atRight(116, rodName, 'label-rod') : upperLeft(rodName, 'label-rod');
    lead(rodFrom[0], rodFrom[1], turned(pivot[0], pivot[1] + c.DISC.rod), 'rod-leader');
    const shear = en ? 'Shear line' : 'シアライン';
    tag(16, 104, shear, 'label-shear', C.shear);
    lead(20 + labelWidth(shear), 98, [FX(-8.6), FY(8.4)], 'shear-leader', C.shear);
    const discName = en ? 'Disc' : 'ディスク';
    tag(16, 330, discName, 'label-disc');
    // To the leftmost point of the disc in its pose.
    const posed = c.discPose(disc.side, disc.step, disc.depth).points;
    const leftmost = posed.reduce(function (a, b) { return b[0] < a[0] ? b : a; });
    lead(20 + labelWidth(discName), 322, turned(leftmost[0], leftmost[1]), 'disc-leader', colors[1]);
    if (m.bar) {
      const name = en ? 'Locking bar' : 'ロッキングバー';
      tag(16, 372, name, 'label-bar', C.barEdge);
      lead(20 + labelWidth(name), 364, turned(barPoint[0], barPoint[1]), 'bar-leader', C.barEdge);
    }
    const right = 484;
    // The leader of the housing ends high on the ring (at about 56 degrees),
    // above the leader of the pivot rod or the spring below it, so that the
    // two never cross.
    tag(right, 88, en ? 'Housing' : '外筒', 'label-housing', null, 'end');
    lead(right - labelWidth(en ? 'Housing' : '外筒') - 6, 80, [FX(9.4), FY(13.9)], 'housing-leader');
    // The plug is a ring all round: its leader ends at a fixed point of the
    // ring (a little above the line of the key, so that it stays above the
    // leader of the key), and does not sweep across the other leaders while
    // the plug turns.
    tag(right, 172, en ? 'Plug' : '内筒', 'label-plug', null, 'end');
    lead(right - labelWidth(en ? 'Plug' : '内筒') - 6, 164, [FX(11.7), FY(.5)], 'plug-leader');
    if (m.tool && !m.sample.open) {
      tag(right, 256, en ? 'Pick' : 'ピック', 'label-pick', null, 'end');
      lead(right - labelWidth(en ? 'Pick' : 'ピック') - 6, 248, turned(0, 0), 'pick-leader', C.keyEdge);
    }
    if (along >= 0 && along <= c.TIP) {
      tag(right, 256, en ? 'Key' : '鍵', 'label-key', null, 'end');
      lead(right - labelWidth(en ? 'Key' : '鍵') - 6, 248, turned(2.5, 0), 'key-leader', C.keyEdge);
    }
    const pinName = en ? 'Backup pin' : 'バックアップピン';
    tag(right, 384, pinName, 'label-pin', null, 'end');
    lead(right - labelWidth(pinName) - 6, 376, turned(c.DISC.pin.at[0] + c.DISC.pin.r, c.DISC.pin.at[1]), 'pin-leader');
    // The swing of the disc from its far end, in the lower left, as large as
    // the labels, on its own row under the labels of the bar and the pin
    // (whose English words reach far across); then the caption.
    text(svg, 16, tight ? 412 : 408, swingWords(swing, en), { 'font-size': labelSize, fill: C.muted, 'data-part': 'swing-angle' });
    if (!tight) text(svg, 250, 436, en ? 'Disc ' + (selected + 1) + ', seen from the key side' : (selected + 1) + '番のディスクの所を、鍵を入れる側から見た図', { 'font-size': 20, 'text-anchor': 'middle', fill: C.muted, 'data-part': 'front-caption' });
    // The close-up: the same drawing (the group above, used again), INSET.zoom
    // times larger, centered on the bar at the bottom and turned back with the
    // plug, so the bar stays in the middle and the housing and its groove
    // move away as the plug turns.
    const middle = c.BAR_REST_CENTER - drop * c.BAR_TRAVEL;
    // Centered a little (INSET.below) toward the disc from the middle of the
    // bar, so the lower edge of the disc and the bottom of its cut are in the
    // close-up as well as the groove under the bar.
    const P = [cx, FY(-middle + INSET.below)], I = INSET, icx = I.x + I.width / 2, icy = I.y + I.height2 / 2;
    const clipId = 'inset-clip-' + titleSequence;
    const clip = el(el(svg, 'defs', {}), 'clipPath', { id: clipId });
    el(clip, 'rect', { x: I.x, y: I.y, width: I.width, height: I.height2, rx: 8 });
    const inset = el(svg, 'g', { 'data-part': 'front-inset', 'aria-hidden': 'true', 'pointer-events': 'none' });
    text(inset, I.x, I.y - 8, en ? 'Close-up at the bar below' : '拡大（下のバーの所）', { 'font-size': tight ? 24 : 20, 'font-weight': 700, fill: C.text, 'data-part': 'inset-title' });
    const view = el(inset, 'g', { 'clip-path': 'url(#' + clipId + ')' });
    el(view, 'rect', { x: I.x, y: I.y, width: I.width, height: I.height2, fill: C.bg });
    el(view, 'use', { href: '#' + sceneId, transform: 'translate(' + n(icx) + ' ' + n(icy) + ') scale(' + I.zoom + ') translate(' + n(-P[0]) + ' ' + n(-P[1]) + ') rotate(' + n(-angle) + ' ' + cx + ' ' + cy + ')', 'data-part': 'inset-use' });
    el(inset, 'rect', { x: I.x, y: I.y, width: I.width, height: I.height2, rx: 8, fill: 'none', stroke: C.stroke, 'stroke-width': 1.5, 'data-part': 'inset-frame' });
  }

  // A key seen from the bar side, small: on the key buttons (icon) and in
  // the picture of the key you make.
  // The same shape as the key in the view from the bar side (keyShape),
  // smaller. icon: the whole key on a key button. Otherwise the picture of
  // the key you make, with the edges named as in the view from the bar side.
  function renderKey(svg, key, title, icon, lang) {
    const options = { small: true }, en = lang === 'en';
    if (icon) {
      reset(svg, 206, 58, title || 'Key', '');
      svg.setAttribute('viewBox', '-66 -29 206 58');
      const background = svg.querySelector(':scope > rect');
      background.setAttribute('x', '-66'); background.setAttribute('y', '-29');
      keyShape(svg, key, 0, 0, 1, options);
      return;
    }
    reset(svg, 214, 104, title || 'Key', '');
    keyShape(svg, key, 68, 52, 1, options);
    text(svg, 4, 15, en ? '↑ Upper side = right edge' : '↑ 上の縁＝鍵の右の縁', { 'font-size': 11, 'font-weight': 700, fill: C.rightEdge, 'data-part': 'edge-name-right' });
    text(svg, 4, 99, en ? '↓ Lower side = left edge' : '↓ 下の縁＝鍵の左の縁', { 'font-size': 11, 'font-weight': 700, fill: C.leftEdge, 'data-part': 'edge-name-left' });
  }

  // The grey wrench and gold pick are separate from the nine discs.
  function tools(svg, x, depth, tension) {
    const set = el(svg, 'g', { 'pointer-events': 'none' });
    el(set, 'path', { d: 'M479 208V174H608', fill: 'none', stroke: C.rod, 'stroke-width': 9, 'stroke-linejoin': 'round', 'data-part': 'wrench' });
    if (tension) el(set, 'path', { d: 'M464 221Q481 237 504 214L507 225L519 199L490 201L499 207Q481 224 464 212Z', fill: C.barEdge });
    el(set, 'rect', { x: 457, y: 108, width: 96, height: 88, 'data-handle': 'true', fill: 'transparent', 'pointer-events': 'all' });
    const pick = el(set, 'g', { 'data-part': 'pick', 'data-depth': depth });
    el(pick, 'path', { d: 'M516 155H' + (x - 16) + 'l16 -' + (6 + 3 * (5 - depth)), fill: 'none', stroke: C.keyEdge, 'stroke-width': 7, 'stroke-linecap': 'round' });
    el(pick, 'rect', { x: 462, y: 142, width: 78, height: 26, rx: 8, fill: C.key, stroke: C.keyEdge, 'stroke-width': 2 });
    for (let i = 0; i < 5; i++) line(pick, 475 + i * 9, 148, 475 + i * 9, 162, { stroke: C.keyEdge, 'stroke-width': 2 });
  }

  function renderForce(svg, kind, lang) {
    const en = lang === 'en';
    const names = en ? ['Twisting force', 'Hole saw', 'Guided drill'] : ['強制回転', 'ホールソー', 'ガイド付きドリル'];
    reset(svg, 500, 254, names[kind]);
    const face = el(svg, 'g', { 'data-part': 'cylinder' });
    [96, 79, 59].forEach((r, i) => el(face, 'circle', { cx: 362, cy: 124, r, fill: [C.housing, C.spacer, C.plug][i], stroke: C.stroke, 'stroke-width': 2 }));
    el(face, 'path', { d: 'M353 86h18v28h10v16h-10v30h-18v-20h-9v-18h9Z', fill: C.rod });
    el(face, 'path', { d: 'M351 175h22v12l-11 6 -11 -6Z', fill: C.bar, stroke: C.barEdge, 'stroke-width': 2 });
    const instrument = el(svg, 'g', { 'data-part': 'force-' + kind, 'stroke-linejoin': 'round', 'stroke-width': 2, stroke: C.stroke, fill: C.spacer });
    if (kind === 0) {
      el(instrument, 'path', { d: 'M69 111H222V91H245V157H222V137H69Z' });
      el(instrument, 'rect', { x: 51, y: 43, width: 28, height: 164, rx: 10, fill: C.key, stroke: C.keyEdge });
      el(instrument, 'path', { d: 'M119 75C166 1 193 175 144 175', stroke: C.blocked, 'stroke-width': 6, fill: 'none' });
      el(instrument, 'path', { d: 'M129 175l22 -13v26Z', stroke: 'none', fill: C.blocked });
    } else {
      el(instrument, 'path', { d: 'M20 99H85V149H20Z' });
      if (kind === 1) {
        el(instrument, 'path', { d: 'M85 44H229V204H85Q62 124 85 44Z' });
        el(instrument, 'ellipse', { cx: 229, cy: 124, rx: 21, ry: 80, fill: C.rod });
        for (let y = 54; y <= 194; y += 14) {
          const x = 229 - 21 * Math.sqrt(1 - ((y - 124) / 80) ** 2);
          el(instrument, 'path', { d: 'M' + x + ' ' + y + 'l13 -4 -13 14Z', fill: C.plug });
        }
        el(face, 'circle', { cx: 362, cy: 124, r: 83, stroke: C.blocked, 'stroke-width': 4, 'stroke-dasharray': '8 6', fill: 'none' });
      } else {
        el(instrument, 'path', { d: 'M85 85H166V209H85Z M166 117H241V131H166Z' });
        el(instrument, 'path', { d: 'M166 175H237L253 184L237 193H166Z', fill: C.key, stroke: C.keyEdge });
        for (let i = 0; i < 5; i++) line(instrument, 176 + i * 13, 175, 169 + i * 13, 193, { stroke: C.keyEdge });
        line(instrument, 260, 184, 342, 184, { stroke: C.blocked, 'stroke-dasharray': '6 5' });
      }
    }
    text(svg, 136, 239, names[kind], { 'font-size': 21, 'font-weight': 700, 'text-anchor': 'middle' });
  }

  // An enlarged profile: both grooves use exactly the same scale.
  function renderCuts(svg, d, lang) {
    const en = lang === 'en', c = core();
    const title = en ? 'Compare the depth of the cut' : '溝の深さを比べる図';
    reset(svg, 310, 100, title, en ? 'The reference cut is on the left. The selected disc is on the right.' : '左が見本、右が選んだディスクです。');
    const unit=46, half=c.CUT_HALF*unit;
    for(const [x,h,name] of [[77,c.CUT_DEPTH,en?'Full cut B':'見本のB溝'],[233,d.room,en?'Disc '+d.index:d.index+'番の溝']]){
      const top=71-h*unit;
      el(svg,'path',{d:'M'+(x-62)+' 9h124V71H'+(x+half)+'V'+top+'H'+(x-half)+'V71H'+(x-62)+'Z',fill:C.left,stroke:C.leftEdge,'stroke-width':2});
      text(svg,x,93,name,{'font-size':17,'text-anchor':'middle','font-weight':700});
    }
    line(svg,25,71-unit*c.CUT_DEPTH,285,71-unit*c.CUT_DEPTH,{stroke:C.keyEdge,'stroke-width':2,'stroke-dasharray':'5 4'});
  }

  const LEARNING_FIGURES = Object.freeze(['pins','parts','bar','steps','sides','cam','grooves','clicks','edges','detainer']);
  function renderLearning(svg, kind, lang) {
    const c = core(), en = lang === 'en';
    reset(svg, 340, 168, svg.getAttribute('aria-label') || kind);
    const g = el(svg,'g',{'data-part':'lesson-' + kind});
    const box = (x,y,w,h,fill,stroke=C.stroke,r=3) => el(g,'rect',{x,y,width:w,height:h,fill,stroke,rx:r,'stroke-width':1.6});
    const circle = (cx,cy,r,fill,stroke=C.stroke) => el(g,'circle',{cx,cy,r,fill,stroke,'stroke-width':2});
    const label = (x,y,ja,english,fill=C.text) => text(g,x,y,en ? english : ja,{'text-anchor':'middle','font-size':17,'font-weight':700,fill});
    const path = (d,fill=C.plug,stroke=C.stroke) => el(g,'path',{d,fill,stroke,'stroke-width':2,'stroke-linejoin':'round'});
    const arrow = (x,y,end) => {
      const sign = Math.sign(end-x);
      line(g,x,y,end,y,{stroke:C.good,'stroke-width':3});
      path('M'+end+' '+y+'l'+(-sign*9)+' -6v12Z',C.good,C.good);
    };
    function disc(cx,cy,step,k) {
      const d = c.discPose('L',step,0);
      const at = p => [cx+k*p[0],cy-k*p[1]];
      el(g,'polygon',{points:points(d.points.map(at)),fill:C.left,stroke:C.leftEdge,'stroke-width':2});
      for (const h of d.holes) circle(...at(h.at),k*h.r,C.bg,C.leftEdge);
      circle(...at(d.pivot),k*c.DISC.rod,C.rod);
      return at(c.cutCenter('L',step,0));
    }

    if (kind === 'pins') {
      for (const [x,dy] of [[16,16],[186,0]]) {
        box(x,13,138,56,C.housing); box(x,69,138,57,C.plug);
        for (let i=0;i<3;i++) {
          const px=x+25+i*44, y=69+(i===1?dy:0);
          box(px-10,y-36,20,36,C.left,C.leftEdge);
          box(px-10,y,20,30,C.key,C.keyEdge);
        }
        line(g,x-5,69,x+143,69,{stroke:C.shear,'stroke-dasharray':'6 4'});
      }
      label(85,151,'境目をまたぐ','Blocked',C.blocked);
      label(255,151,'切れ目がそろう','Aligned',C.good);
    } else if (kind === 'parts') {
      disc(154,84,2,7.5);
      path('M154 28Q126 8 111 24L78 57','none',C.rod);
      line(g,180,24,249,24); line(g,89,46,62,89);
      label(285,30,'回転軸','Pivot');
      label(60,112,'バネ','Spring');
      label(266,119,'切り欠き','Cut');
      line(g,219,122,143,149);
    } else if (kind === 'steps') {
      for (const [x,step] of [[88,0],[263,4]]) {
        const pt = disc(x,65,step,6);
        line(g,x,65,x,133,{'stroke-dasharray':'4 3',stroke:C.shear});
        circle(...pt,7,'none',C.blocked);
        label(x,155,'段差'+step,'Step '+step);
      }
    } else if (kind === 'bar' || kind === 'sides' || kind === 'clicks') {
      box(9,36,322,98,C.plug);
      line(g,18,62,322,62,{stroke:C.rod,'stroke-width':7});
      c.LOCK.sides.forEach((side,i)=>{
        const x=30+35*i, colors=sideColors(side);
        box(x-9,44,18,58,...colors);
        circle(x,62,3,C.rod,C.rod);
        label(x,25,String(i+1),String(i+1));
        if(kind==='sides')label(x,124,side==='L'?'左':'右',side,colors[1]);
      });
      if(kind==='bar'){
        box(14,105,312,22,C.bar,C.barEdge);
        label(170,122,'ロッキングバー','Locking bar','#fff');
      } else if(kind==='clicks') arrow(309,118,24);
      label(50,156,'入口','Entrance'); label(297,156,'奥','Back');
    } else if (kind === 'cam') {
      for (const [x,dy] of [[82,0],[254,-20]]) {
        const group = el(g,'g',{transform:'translate('+x+' 75) scale(23 -23)'});
        el(group,'path',{d:'M-3 -1H-1.12L0 -1.82L1.12 -1H3V-2.4H-3Z',fill:C.housing,stroke:C.stroke,'stroke-width':.08});
        el(group,'polygon',{points:points(c.barSection(dy ? 1 : 0).map(([a,b])=>[a,b+11])),fill:C.bar,stroke:C.barEdge,'stroke-width':.08});
      }
      arrow(155,77,186);
      label(82,155,'回す前','At rest'); label(254,155,'バーが入る','Bar rises');
    } else if (kind === 'grooves') {
      path('M18 16H322V96H286V73H244V96H193V41H147V96H96V73H54V96H18Z',C.left,C.leftEdge);
      for (const [x,key] of [[75,'A'],[170,'B'],[265,'C']]) label(x,123,key+'溝',key);
      label(75,149,'浅い','Shallow',C.blocked); label(170,149,'深い','Deep',C.good); label(265,149,'浅い','Shallow',C.blocked);
    } else if (kind === 'edges') {
      for (const [x,s] of [[53,-1],[170,0],[287,1]]) {
        box(x-29,14,58,108,C.key,C.keyEdge);
        if (s) {
          const edge=x+29*s;
          path('M'+edge+' 36l'+(-s*18)+' 17v28l'+(s*18)+' 17',C.bg,s<0?C.leftEdge:C.rightEdge);
        }
        line(g,x,19,x,117,{stroke:C.keyEdge,'stroke-dasharray':'5 4'});
        label(x,150,s<0?'左':s?'右':'段差0',s<0?'Left':s?'Right':'Step 0');
      }
    } else if (kind === 'detainer') {
      for (const [x,angle] of [[81,38],[259,0]]) {
        const rotor=el(g,'g',{transform:'translate('+x+' 70) rotate('+angle+')'});
        el(rotor,'path',{d:'M-13 53A55 55 0 1 1 13 53V32H-13Z',fill:C.spacer,stroke:C.stroke,'stroke-width':2});
        el(rotor,'rect',{x:-32,y:-7,width:64,height:14,fill:C.key,stroke:C.keyEdge,'stroke-width':2});
        box(x-10,angle?127:105,20,13,C.bar,C.barEdge);
      }
      arrow(151,70,189);
      label(81,159,'ずれている','Offset'); label(259,159,'そろう','Aligned');
    }
  }

  root.RotaryDiagrams = Object.freeze({ renderCuts, renderLearning, LEARNING_FIGURES, renderForce, renderStack: renderStack, renderFront: renderFront, renderKey: renderKey, STACK: STACK, FACE: FACE, STACK_VIEW: STACK_VIEW, HINT: HINT, INSET: INSET, SPRING_COILS: SPRING_COILS, barTipRadius: barTipRadius, grooveOutline: grooveOutline });
}(typeof globalThis === 'object' ? globalThis : this));
