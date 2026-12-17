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
    // The locking bar: teal, unlike the purple dashes of the shear line.
    bar: '#13928c', barEdge: '#0a4f4c',
    shear: '#7753a3', good: '#087767', selected: '#075f76', blocked: '#a94025'
  });
  // The two views stacked: the side view (the bar and the row of cuts) on
  // top, the key seen from above (with the left and right discs) below.
  // Both use the same x for each disc. Narrow layouts show the lock and the
  // tip of the key; wide ones the whole key as well.
  // Both windows leave a margin right of the lock (which ends at x 1064), so
  // the frames never reach the edge of the drawing.
  const STACK_VIEW = Object.freeze({ crop: '450 0 640 664', full: '20 0 1070 664' });
  const STACK = Object.freeze({
    x0: 560, sx: 3.6, end: 1064,
    side: Object.freeze({
      title: 32, housing: [52, 284], plug: [92, 278], barY: 62, barH: 18,
      // The line under the bar where the cuts line up (also the middle of the
      // plug, where the key passes), and the height of one step of offset.
      guide: 185, unit: 13, stripHalf: 72, stripW: 22, notch: 12, keyThick: 4
    }),
    // The row of numbers between the two views: each circle has a ring in
    // the colour of its side, and the side (左・右) written under it.
    numberY: 312, ring: 20, sideLabel: 366,
    top: Object.freeze({ title: 412, housing: [428, 656], plug: [440, 644], keyY: 542, keyHalf: 40, keyStep: 6, discHalf: 62, discW: 14 }),
    // Each disc is chosen by its whole column, from the top of the side view
    // to the bottom of the view from above.
    hit: Object.freeze([52, 656])
  });
  const LABEL = 22;
  // How many coils a bar spring is drawn with (when seen straight on).
  const SPRING_COILS = 8;
  // The drag hint left of the lock: its row (y), where the label starts, and
  // where the arrow ends (at least 20 left of the frame at x 560).
  const HINT = Object.freeze({ x: 458, y: 462, end: 540 });
  let titleSequence = 0;

  function core() { return root.RotaryCore; }
  function n(value) { return Number(value.toFixed(3)); }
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
    const c = core();
    const insertion = clamp(state.insertion, 0, 1);
    const key = c.validateKey(state.key || c.KEYS.B);
    const bar = state.bar !== false;
    return { key: key, insertion: insertion, bar: bar, sample: c.sample(key, insertion, { bar: bar, lock: state.lock, dummy: state.dummy === true }) };
  }
  // How far the bar has dropped into the cuts (0 to 1). It drops only when
  // every cut is under it, while the first 10 degrees of the turn press it
  // down the slopes of the groove.
  // The same function of the angle of the plug in both drawings (core).
  // With a key that does not fit, the plug never turns past the angle where
  // the bar meets a rim (core stopAngle), so the same function holds.
  function barDrop(m, angle) {
    return m.bar && m.insertion === 1 ? core().barDrop(angle) : 0;
  }

  // A coil spring drawn as a zigzag between top and bottom (either order).
  function zigzag(parent, x, from, to, half, extra, count) {
    const pts = [[x, from]], turns = count || 8;
    for (let i = 1; i < turns; i += 1) pts.push([x + (i % 2 ? -half : half), from + (to - from) * i / turns]);
    pts.push([x, to]);
    return el(parent, 'polyline', Object.assign({ points: points(pts), fill: 'none', stroke: C.spring, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, extra || {}));
  }

  // The key seen from above: the left edge on the upper side of the blade,
  // the right edge on the lower side. A deeper cut (larger depth) takes the
  // edge further in. Every key in the tool (the view from above, the picture
  // of the key you make, the small keys on the buttons) is drawn here with
  // the same shape, only scaled: x is the shoulder, center the middle of the
  // blade, scale the size of one unit along the key. In key units the blade
  // is KEY_HALF each side of the middle where uncut, and one step of depth
  // takes the edge KEY_STEP in.
  const SHOULDER = 1.35, NECK = .75;
  const KEY_HALF = STACK.top.keyHalf / STACK.sx, KEY_STEP = STACK.top.keyStep / STACK.sx;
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
    const upper = left.map(function (p, i) { return (i ? 'L ' : 'M ') + xAt(p.x) + ' ' + top(p.d); }).join(' ');
    const lower = right.slice().reverse().map(function (p) { return 'L ' + xAt(p.x) + ' ' + bottom(p.d); }).join(' ');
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
    part('path', 'key-blade', { d: outline, fill: C.key, stroke: C.keyEdge, 'stroke-width': options.small ? 1.1 : 2, 'stroke-linejoin': 'round', 'data-tip-x': xAt(c.TIP), 'data-origin-x': n(x), 'data-center-y': n(center), 'data-scale': n(scale) });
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
  // Upper: seen from the side. The locking bar runs over the row; each disc
  // is a strip and the gap in it is its cut, which moves along the strip as
  // the disc swings; the dashed line under the bar is where the cuts must
  // line up. Lower: seen from above. The flat key passes through the middle
  // of the discs; its left edge is the upper side of the blade, its right
  // edge the lower side. Each disc spans the blade and rests on the edge on
  // its own side.
  function renderStack(svg, state) {
    const c = core(), S = STACK, A = STACK.side, B = STACK.top;
    const m = model(state), en = state.lang === 'en';
    const angle = clamp(state.angle, 0, c.TURN);
    const previousKey = svg.querySelector('[data-part="key-shape"]');
    const selected = Math.round(clamp(state.selected, 0, c.COUNT - 1));
    const marked = state.markSelected !== false;
    const X = function (x) { return S.x0 + x * S.sx; };
    reset(svg, 1070, 620,
      en ? 'The nine discs seen from the side and from above' : '9枚のディスクを真横と上から見た図',
      en ? 'Upper drawing, from the side: the locking bar runs over the row of discs, and the gap in each disc is its cut. When all nine gaps are on the dashed line under the bar, the bar can drop into them. Lower drawing, from above: the flat key enters from the left and passes through the middle of the discs. The upper side of the blade is the left edge of the key and the lower side its right edge. Blue discs rest on the left edge, orange discs on the right edge.' :
        '上の図は真横から見た図です。ロッキングバーがディスクの列の上を通り、各ディスクのすき間が切り欠きです。9枚のすき間がバーの下の点線にそろうと、バーが切り欠きに落ちます。下の図は上から見た図です。平たい鍵が左から入り、ディスクの真ん中を通ります。刃の上の縁が鍵の左の縁、下の縁が右の縁です。青のディスクは左の縁に、橙のディスクは右の縁に当たります。', previousKey);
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
    const title = { 'font-size': big ? 25 : 18, 'font-weight': 700, fill: C.muted, 'pointer-events': 'none' };
    // The columns: one per disc, the whole height of both views. They lie
    // under everything else, so a touch on the key still moves the key.
    m.sample.discs.forEach(function (disc, i) {
      const x = X(disc.x);
      const blocked = Boolean(state.showBlockers) && m.bar && !disc.aligned;
      const note = disc.aligned ? (en ? ' (lined up)' : '（そろっている）') : blocked ? (en ? ' (holding up the bar)' : '（バーを支えている）') : '';
      const target = add(el(svg, 'g', {
        'data-disc-select': i, role: 'button', tabindex: 0, 'aria-pressed': String(i === selected),
        'aria-label': (en ? 'View disc ' + (i + 1) + ' (' + (disc.side === 'L' ? 'left' : 'right') + ') from the front' : (i + 1) + '番のディスク（' + (disc.side === 'L' ? '左' : '右') + '）を正面から見る') + note, class: 'disc-select-target'
      }));
      el(target, 'rect', { x: n(x - 25), y: S.hit[0], width: 50, height: S.hit[1] - S.hit[0], fill: 'transparent', 'pointer-events': 'all', 'data-part': 'disc-column', 'aria-hidden': 'true' });
      const sideColor = sideColors(disc.side);
      el(target, 'circle', { cx: n(x), cy: S.numberY, r: big ? S.ring + 2 : S.ring, fill: 'none', stroke: sideColor[0], 'stroke-width': 3.5, 'data-part': 'side-ring', 'data-side': disc.side });
      el(target, 'circle', { cx: n(x), cy: S.numberY, r: numberR, fill: disc.aligned ? C.good : C.bg, stroke: blocked ? C.blocked : disc.aligned ? C.good : C.selected, 'stroke-width': blocked ? 3.5 : i === selected && marked ? 3 : 1.4, 'data-part': 'disc-number' });
      text(target, x, S.numberY + (big ? 9 : 8), String(i + 1), { 'text-anchor': 'middle', 'font-size': big ? 27 : LABEL, 'font-weight': 700, fill: disc.aligned ? '#ffffff' : blocked ? C.blocked : C.text, 'pointer-events': 'none' });
      text(target, x, S.sideLabel, disc.side === 'L' ? (en ? 'L' : '左') : (en ? 'R' : '右'), { 'text-anchor': 'middle', 'font-size': big ? 25 : 18, 'font-weight': 700, fill: sideColor[1], 'pointer-events': 'none', 'data-part': 'side-label', 'data-side': disc.side });
    });
    // ---- Upper: from the side.
    add(text(svg, left, A.title, en ? 'Side view: the bar and the cuts' : '真横から見た図（バーと切り欠きの列）', Object.assign({ 'data-part': 'title-side' }, title)));
    add(el(svg, 'rect', { x: S.x0, y: A.housing[0], width: S.end - S.x0, height: A.housing[1] - A.housing[0], rx: 12, fill: C.housing, stroke: C.stroke, 'stroke-width': 2, 'pointer-events': 'none', 'data-part': 'housing-side' }));
    add(el(svg, 'rect', { x: S.x0, y: A.plug[0], width: S.end - S.x0 - 6, height: A.plug[1] - A.plug[0], fill: C.plug, stroke: C.stroke, 'stroke-width': 1.4, 'pointer-events': 'none', 'data-part': 'plug-side' }));
    // One unit of the front view in this drawing: the plug of the side view is
    // the same plug (radius PLUG_RADIUS), from the line of the key to its top.
    const sideScale = (A.guide - A.plug[0]) / c.PLUG_RADIUS, barSize = c.BAR_SIZE;
    // The groove of the housing, from the shear line out to the apex of the V.
    if (m.bar) add(el(svg, 'rect', { x: n(X(4)), y: n(A.guide - (c.BAR_REST_CENTER + barSize / 2 + .2) * sideScale), width: n((c.TIP - 8) * S.sx), height: n((c.BAR_REST_CENTER + barSize / 2 + .2 - c.PLUG_RADIUS) * sideScale), fill: hatch(svg, 'groove-hatch-side-' + titleSequence), stroke: C.hatch, 'stroke-width': 1, 'pointer-events': 'none', 'data-part': 'bar-groove-side' }));
    else add(text(svg, X(6), A.barY + 15, en ? 'No locking bar' : 'ロッキングバーなし', { 'font-size': LABEL, fill: C.muted, 'pointer-events': 'none', 'data-part': 'no-bar-side' }));
    add(keyEdgeOn(svg, keyX, A.guide, S.sx, A.keyThick, interactive));
    const guide = A.guide, half = A.stripHalf, w = A.stripW / 2;
    m.sample.discs.forEach(function (disc, i) {
      const x = X(disc.x), colors = sideColors(disc.side);
      const sign = disc.side === 'L' ? 1 : -1;
      const blocked = Boolean(state.showBlockers) && m.bar && !disc.aligned;
      const group = add(el(svg, 'g', { 'data-disc': i + 1, 'data-side': disc.side, 'data-offset': n(disc.offset), 'data-aligned': String(disc.aligned), 'data-blocked': String(blocked), 'pointer-events': 'none' }));
      if (marked && i === selected) el(group, 'rect', { x: x - 20, y: guide - half - 22, width: 40, height: 2 * half + 30, rx: 7, fill: 'none', stroke: C.selected, 'stroke-width': 2, 'stroke-dasharray': '4 4', 'data-part': 'disc-frame' });
      const top = guide - half, bottom = guide + half;
      const at = function (offset) { return guide + sign * offset * A.unit; };
      const cut = at(disc.offset);
      [[top, cut - A.notch / 2], [cut + A.notch / 2, bottom]].forEach(function (span) {
        if (span[1] - span[0] > 0.5) el(group, 'rect', { x: x - w, y: n(span[0]), width: A.stripW, height: n(span[1] - span[0]), rx: 2, fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'data-part': 'disc-strip' });
      });
      // The gap itself: the key behind it does not show through.
      el(group, 'rect', { x: x - w, y: n(cut - A.notch / 2), width: A.stripW, height: A.notch, fill: C.chamber, 'data-part': 'disc-cut' });
      [['A', disc.offset - 1], ['C', disc.offset + 1]].forEach(function (g) {
        if (!disc.grooves[g[0]]) return;
        const y = at(g[1]);
        if (y < top + 4 || y > bottom - 4) return;
        el(group, 'rect', { x: x - w + 1.5, y: n(y - 3), width: A.stripW - 3, height: 6, fill: C.plug, opacity: .75, 'data-part': 'dummy-groove-side', 'data-groove': g[0] });
      });
      if (disc.aligned) [-1, 1].forEach(function (s) { line(group, x + s * (w + 2), guide - 7, x + s * (w + 2), guide + 7, { stroke: C.good, 'stroke-width': 3.5, 'data-part': 'aligned-mark' }); });
      if (blocked) crossBadge(group, x + w + 9, guide - 14, 9, 'blocking-mark');
    });
    if (m.bar) add(line(svg, X(4), guide, X(c.TIP - 4), guide, { stroke: C.bar, 'stroke-width': 2, 'stroke-dasharray': '6 5', 'pointer-events': 'none', 'data-part': 'bar-line' }));
    if (m.bar) {
      // The bar turns with the plug: seen from the side, its middle is at the
      // height the front view gives (core barCenter), on the same scale as
      // the plug of this drawing. It goes down over the discs toward the line
      // of the key while the plug turns, and back up when it turns back.
      const drop = barDrop(m, angle), a = angle * Math.PI / 180, cos = Math.cos(a);
      const radius = c.BAR_REST_CENTER - drop * c.BAR_TRAVEL, height = radius * cos;
      const middle = guide - height * sideScale, size = barSize * sideScale;
      // The two springs under the bar, in holes in the plug between discs
      // (about a quarter and three quarters along the bar). Seen from the
      // side they turn with the plug, like the bar.
      // Two separate things show on them. Pressed in by the bar (the first
      // BAR_WEDGE degrees), a spring is shorter with the same number of
      // coils, so its coils are closer. Turning away with the plug, it is
      // seen at a slant: shorter in the drawing with coils as far apart as
      // before (fewer of them show), and fainter, until it is gone at 90°.
      const seat = guide - c.SPRING_SEAT * cos * sideScale, under = guide - (radius - barSize / 2) * cos * sideScale;
      const length = radius - barSize / 2 - c.SPRING_SEAT, coils = Math.max(1, Math.round(SPRING_COILS * cos));
      const pitch = length / SPRING_COILS, fade = Math.max(0, Math.min(1, (cos - .05) / .95));
      if (fade > 0) [(c.POSITIONS[1] + c.POSITIONS[2]) / 2, (c.POSITIONS[6] + c.POSITIONS[7]) / 2].forEach(function (px) {
        const x = X(px), g = add(el(svg, 'g', { 'data-part': 'bar-spring-side', 'data-length': n(length), 'data-pitch': n(pitch), 'data-coils': coils, opacity: n(fade), 'pointer-events': 'none' }));
        line(g, x - 8, seat, x + 8, seat, { stroke: C.spring, 'stroke-width': 3, 'stroke-linecap': 'round' });
        zigzag(g, x, under, seat, 6, { stroke: C.spring }, coils);
      });
      const bar = add(el(svg, 'g', { 'data-part': 'bar-side', 'data-drop': n(drop), 'data-height': n(height), 'pointer-events': 'none' }));
      el(bar, 'rect', { x: n(X(4)), y: n(middle - size / 2), width: n((c.TIP - 8) * S.sx), height: n(size), rx: 4, fill: C.bar, stroke: C.barEdge, 'stroke-width': 1.6, opacity: angle > 0 ? .92 : 1 });
      text(bar, X(8), middle + 5.5, en ? 'Locking bar' : 'ロッキングバー', { 'font-size': 15, 'font-weight': 700, fill: '#ffffff' });
    }
    // ---- Lower: from above.
    add(text(svg, left, B.title, en ? 'Top view: the key and the discs' : '上から見た図（鍵と左右のディスク）', Object.assign({ 'data-part': 'title-top' }, title)));
    add(el(svg, 'rect', { x: S.x0, y: B.housing[0], width: S.end - S.x0, height: B.housing[1] - B.housing[0], rx: 12, fill: C.housing, stroke: C.stroke, 'stroke-width': 2, 'pointer-events': 'none', 'data-part': 'housing-top' }));
    add(el(svg, 'rect', { x: S.x0, y: B.plug[0], width: S.end - S.x0 - 6, height: B.plug[1] - B.plug[0], fill: C.plug, stroke: C.stroke, 'stroke-width': 1.4, 'pointer-events': 'none', 'data-part': 'plug-top' }));
    // Which side of the blade is which edge: at the back of the lock, above
    // and below the discs (the legend says it in full).
    add(text(svg, S.end - 10, B.plug[0] + 24, en ? '↑ left edge' : '↑ 左の縁', { 'font-size': big ? 20 : 16, 'font-weight': 700, fill: C.leftEdge, 'text-anchor': 'end', 'pointer-events': 'none', 'data-part': 'edge-name-left' }));
    add(text(svg, S.end - 10, B.plug[1] - 4, en ? '↓ right edge' : '↓ 右の縁', { 'font-size': big ? 20 : 16, 'font-weight': 700, fill: C.rightEdge, 'text-anchor': 'end', 'pointer-events': 'none', 'data-part': 'edge-name-right' }));
    if (state.hint) {
      // The label, then the arrow, on one row well above the tip of the key
      // and left of the lock (HINT): clear of the key, the frame, and the title.
      const hint = add(el(svg, 'g', { 'data-part': 'drag-hint', 'aria-hidden': 'true', 'pointer-events': 'none' }));
      const words = en ? 'Drag' : '右へ', size = 20, y = HINT.y;
      const width = en ? words.length * size * .6 : words.length * size;
      text(hint, HINT.x, y + size * .35, words, { 'font-size': size, fill: C.selected, 'font-weight': 700, 'data-part': 'drag-hint-label' });
      const from = HINT.x + width + 8, to = HINT.end;
      line(hint, from, y, to - 12, y, { stroke: C.selected, 'stroke-width': 4, 'data-part': 'drag-hint-arrow' });
      el(hint, 'polygon', { points: points([[to - 12, y - 8], [to - 12, y + 8], [to, y]]), fill: C.selected });
    }
    // The key (kept between draws).
    if (previousKey) Array.from(svg.childNodes).forEach(function (node) { if (node !== previousKey) svg.insertBefore(node, previousKey); });
    keyShape(svg, m.key, keyX, B.keyY, S.sx, { existing: previousKey, draggable: true, interactive: interactive });
    const percent = Math.round(m.insertion * 100);
    const slider = {
      role: 'slider', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent,
      'aria-valuetext': percent === 0 ? (en ? 'Outside the lock' : '錠前の外') : percent === 100 ? (en ? 'Fully inserted' : '奥まで入った') : percent + '%',
      'aria-label': en ? 'Key. Drag it, or use the left and right arrow keys.' : '鍵。ドラッグか、左右の矢印キーで動かす'
    };
    const keyGroup = svg.querySelector('[data-part="key-shape"]');
    Object.keys(slider).forEach(function (name) { keyGroup.setAttribute(name, String(slider[name])); });
    // Over the key: each disc spans the blade (pale, so the key shows
    // through), with a solid tab that rests on the edge on its own side.
    m.sample.discs.forEach(function (disc, i) {
      const x = X(disc.x), colors = sideColors(disc.side), dw = B.discW / 2;
      const g = el(svg, 'g', { 'data-disc-top': i + 1, 'data-side': disc.side, 'pointer-events': 'none' });
      const top = B.keyY - B.discHalf, bottom = B.keyY + B.discHalf;
      el(g, 'rect', { x: n(x - dw), y: top, width: B.discW, height: bottom - top, rx: 3, fill: colors[0], 'fill-opacity': .28, stroke: colors[1], 'stroke-width': 1.4, 'data-part': 'disc-across' });
      const edgeY = disc.side === 'L' ? B.keyY - (B.keyHalf - disc.depth * B.keyStep) : B.keyY + (B.keyHalf - disc.depth * B.keyStep);
      const from = disc.side === 'L' ? top : bottom;
      el(g, 'rect', { x: n(x - dw), y: n(Math.min(from, edgeY)), width: B.discW, height: n(Math.abs(edgeY - from)), rx: 2, fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'data-part': 'disc-tab', 'data-edge-y': n(edgeY) });
      if (disc.touching) el(g, 'circle', { cx: n(x), cy: n(edgeY), r: 5, fill: colors[1], stroke: '#ffffff', 'stroke-width': 1.4, 'data-part': 'key-contact' });
      if (marked && i === selected) el(g, 'rect', { x: x - 20, y: top - 8, width: 40, height: bottom - top + 16, rx: 7, fill: 'none', stroke: C.selected, 'stroke-width': 2, 'stroke-dasharray': '4 4', 'data-part': 'disc-frame-top' });
    });
    // Keys A and C: the cut that differs from key B, marked where it is now:
    // on the edge its disc reads (upper side for a left disc, lower side for
    // a right disc), the cut of key B drawn there as a dashed line, and the
    // number with lower or higher just outside the discs on that side.
    if (state.markCuts) {
      const right = c.KEYS.B, side = c.LOCK.sides;
      c.POSITIONS.forEach(function (px, i) {
        const edge = side[i] === 'L' ? 'left' : 'right';
        const own = m.key[edge][i], fit = right[edge][i];
        if (own === fit) return;
        const low = own > fit, x = X(px + translation);
        if (x < (cropped ? 450 : 20) + 40) return;
        const sign = edge === 'left' ? -1 : 1, edgeAt = function (d) { return B.keyY + sign * (B.keyHalf - d * B.keyStep); };
        const g = el(svg, 'g', { 'data-part': 'cut-mark', 'data-kind': low ? 'low' : 'high', 'data-disc': i + 1, 'data-edge': edge, 'pointer-events': 'none' });
        const x1 = X(px - c.CUT_FLAT + translation), x2 = X(px + c.CUT_FLAT + translation);
        line(g, x1, edgeAt(fit), x2, edgeAt(fit), { stroke: C.blocked, 'stroke-width': 3, 'stroke-dasharray': '5 3', 'data-part': 'cut-mark-fit' });
        line(g, x1, edgeAt(fit), x1, edgeAt(own), { stroke: C.blocked, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' });
        line(g, x2, edgeAt(fit), x2, edgeAt(own), { stroke: C.blocked, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' });
        const words = en ? (i + 1) + ': ' + (low ? 'lower' : 'higher') : (i + 1) + '番：' + (low ? '低い' : '高い');
        text(g, x, edge === 'left' ? B.keyY - B.discHalf - 10 : B.keyY + B.discHalf + 26, words, { 'text-anchor': 'middle', 'font-size': big ? 22 : 17, 'font-weight': 700, fill: C.blocked, stroke: '#ffffff', 'stroke-width': 5, 'stroke-linejoin': 'round', 'paint-order': 'stroke', 'data-part': 'cut-mark-label' });
      });
    }
    if (angle > 0 && !state.hideTurnNote) {
      // In the empty space left of the lock, in the side view.
      const note = el(svg, 'g', { 'pointer-events': 'none', 'data-part': 'turn-note' });
      (en ? ['The bar turns with the plug; here it is', 'drawn at the height seen from the side.', 'See the front view for the turn.'] : ['バーは内筒と一緒に回ります。', 'この図では、横から見た高さで描いています。', '回る様子は正面から見た図で見てください。']).forEach(function (row, i) {
        text(note, 40, 112 + i * 26, row, { 'font-size': 18, 'font-weight': i < 2 ? 400 : 700, fill: C.text });
      });
    }
  }

  // The chosen disc seen from the front (from the entrance): the housing
  // with the V-shaped groove for the bar, the plug, the shear line, the C-
  // shaped disc with its cut and its two dummy grooves, the leaf spring,
  // the key cut across, and the locking bar on top.
  // The close-up under the front view: where it is, its size, and how much
  // it is enlarged. height: of the whole front drawing.
  const INSET = Object.freeze({ x: 20, y: 470, width: 460, height2: 220, zoom: 3, height: 708, below: .8 });
  const FACE = Object.freeze({ cx: 250, cy: 222, s: 8, housing: 18, plug: 12, outer: 11, inner: 7.9, cutDepth: root.RotaryCore.CUT_DEPTH, dummyDepth: .7, cutHalf: .65, dummyHalf: .55, gap: 26, barHalf: .55, barBody: 2, barTip: .9, keyHalf: 7, keyStep: 1.1, keyThick: 1.3 });
  // The V-shaped groove for the bar in the housing (model units, y up). Its
  // walls are where the tip of the bar is while the plug turns from 0 to
  // BAR_WEDGE degrees: the tip slides down the wall as it drops into the cut.
  function barTipRadius(drop) { return core().DISC_RADIUS + core().BAR_GAP + core().BAR_SIZE - drop * core().BAR_TRAVEL; }
  function grooveOutline() {
    const c = core(), right = [];
    for (let a = 0; a <= c.BAR_WEDGE; a += 1) {
      const r = barTipRadius(c.barDrop(a));
      if (r < FACE.plug) break;
      const rad = a * Math.PI / 180;
      right.push([r * Math.sin(rad), r * Math.cos(rad)]);
    }
    const last = right[right.length - 1], edge = Math.asin(last[0] / FACE.plug) + .03;
    right.push([FACE.plug * Math.sin(edge), FACE.plug * Math.cos(edge) - .05]);
    // From the apex (where the pointed tip of the bar rests), down the right
    // wall, then up the left wall.
    const wall = right.slice(1);
    const left = wall.slice().reverse().map(function (p) { return [-p[0], p[1]]; });
    return [right[0]].concat(wall, left);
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
    const polar = function (r, deg) { const a = deg * Math.PI / 180; return [FX(r * Math.cos(a)), FY(r * Math.sin(a))]; };
    const sideName = disc.side === 'L' ? (en ? 'left' : '左') : (en ? 'right' : '右');
    reset(svg, 500, INSET.height,
      en ? 'Disc ' + (selected + 1) + ' seen from the front' : (selected + 1) + '番のディスクを正面から見た図',
      en ? 'The plug, the disc, the leaf spring, and the key turn together. The housing and its groove do not move. The disc swings inside the plug and never reaches the housing.' : '内筒・ディスク・板バネ・鍵は一緒に回ります。外筒と溝は動きません。ディスクは内筒の中で振れ、外筒には届きません。');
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
    // The groove for the bar: two slopes like a V (narrower toward the top).
    if (m.bar) el(scene, 'polygon', { points: points(grooveOutline().map(function (p) { return [FX(p[0]), FY(p[1])]; })), fill: hatch(svg, 'groove-hatch-front-' + titleSequence), stroke: C.hatch, 'stroke-width': 1.2, 'data-part': 'bar-groove-front' });
    const moving = el(scene, 'g', { transform: 'rotate(' + n(angle) + ' ' + cx + ' ' + cy + ')', 'data-part': 'plug-turning' });
    el(moving, 'circle', { cx: cx, cy: cy, r: F.plug * s, fill: C.plug, stroke: C.stroke, 'stroke-width': 1.4, 'data-part': 'plug-front' });
    if (m.bar) el(moving, 'rect', { x: FX(-F.barHalf - .15), y: FY(F.plug), width: n((F.barHalf + .15) * 2 * s), height: n((F.plug - F.outer + F.cutDepth) * s), fill: C.chamber, stroke: '#9aaeb7', 'stroke-width': 1, 'data-part': 'bar-slot' });
    // The disc: a ring open at the bottom (a C), with its cut (B) at the top
    // and the dummy grooves at one step either side. It swings by its angle.
    const sign = disc.side === 'L' ? 1 : -1;
    const notches = [{ at: 90, half: F.cutHalf, depth: F.cutDepth, name: 'B' }];
    if (disc.grooves.A) notches.push({ at: 90 + sign * c.DEGREES_PER_STEP, half: F.dummyHalf, depth: F.dummyDepth, name: 'A' });
    if (disc.grooves.C) notches.push({ at: 90 - sign * c.DEGREES_PER_STEP, half: F.dummyHalf, depth: F.dummyDepth, name: 'C' });
    const outerAt = function (deg) {
      for (const g of notches) {
        const halfDeg = Math.asin(g.half / F.outer) * 180 / Math.PI;
        if (Math.abs(deg - g.at) <= halfDeg) return F.outer - g.depth;
      }
      return F.outer;
    };
    const ring = [];
    for (let deg = -90 + F.gap; deg <= 270 - F.gap + 1e-9; deg += .5) ring.push(polar(outerAt(deg), deg));
    for (let deg = 270 - F.gap; deg >= -90 + F.gap - 1e-9; deg -= 2) ring.push(polar(F.inner, deg));
    const colors = sideColors(disc.side);
    const discGroup = el(moving, 'g', { transform: 'rotate(' + n(disc.angle) + ' ' + cx + ' ' + cy + ')', 'data-part': 'disc-turning', 'data-angle': n(disc.angle) });
    el(discGroup, 'polygon', { points: points(ring), fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'data-part': 'disc-front', 'data-offset': n(disc.offset) });
    notches.slice(1).forEach(function (g) {
      const p = polar(F.outer - g.depth / 2, g.at);
      el(discGroup, 'circle', { cx: p[0], cy: p[1], r: 1.6, fill: colors[1], opacity: .6, 'data-part': 'dummy-groove-front', 'data-groove': g.name });
    });
    // The leaf spring: from a post in the plug to one end of the C.
    const post = [FX(0), FY(-9.4)];
    const endDeg = (disc.side === 'L' ? -90 - F.gap : -90 + F.gap) - disc.angle;
    const springEnd = polar((F.outer + F.inner) / 2, endDeg);
    el(moving, 'rect', { x: n(post[0] - 6), y: n(post[1] - 6), width: 12, height: 12, rx: 2, fill: C.stroke, 'data-part': 'spring-post' });
    const mid = [n((post[0] + springEnd[0]) / 2), n(Math.max(post[1], springEnd[1]) + 14)];
    el(moving, 'path', { d: 'M ' + post[0] + ' ' + post[1] + ' Q ' + mid[0] + ' ' + mid[1] + ' ' + springEnd[0] + ' ' + springEnd[1], fill: 'none', stroke: C.spring, 'stroke-width': 3, 'stroke-linecap': 'round', 'data-part': 'leaf-spring' });
    // The key, cut across where this disc is. The edge this disc reads is dark.
    const along = disc.x - c.TIP * (m.insertion - 1);
    if (along >= 0 && along <= c.TIP) {
      const dl = c.depthAt(m.key, 'left', along), dr = c.depthAt(m.key, 'right', along);
      const xl = -(F.keyHalf - dl * F.keyStep), xr = F.keyHalf - dr * F.keyStep;
      if (xr - xl > .2) {
        el(moving, 'rect', { x: FX(xl), y: FY(F.keyThick), width: n((xr - xl) * s), height: n(2 * F.keyThick * s), fill: C.key, stroke: 'none', 'data-part': 'key-section' });
        const own = disc.side === 'L' ? xl : xr, other = disc.side === 'L' ? xr : xl;
        line(moving, FX(other), FY(F.keyThick), FX(other), FY(-F.keyThick), { stroke: C.keyPale, 'stroke-width': 3, 'data-part': 'key-pass-edge' });
        line(moving, FX(own), FY(F.keyThick), FX(own), FY(-F.keyThick), { stroke: C.keyEdge, 'stroke-width': 4, 'data-part': 'key-contact-edge' });
        if (disc.touching) el(moving, 'circle', { cx: FX(own), cy: FY(0), r: 4.5, fill: colors[1], stroke: '#ffffff', 'stroke-width': 1.2, 'data-part': 'key-contact' });
      }
    }
    // The locking bar: on the rim of the disc and in the groove of the
    // housing; it drops into the cut as the plug starts to turn.
    let barPoint = null;
    if (m.bar) {
      const drop = barDrop(m, angle) * c.BAR_TRAVEL;
      const yb = c.DISC_RADIUS + c.BAR_GAP - drop, h = F.barHalf;
      // The spring under the bar sits in a hole between the discs, so here it
      // is behind the disc: dashed. It is shorter as the bar goes in.
      const spring = el(moving, 'g', { 'data-part': 'bar-spring-front', 'data-length': n(yb - c.SPRING_SEAT) });
      line(spring, FX(-.8), FY(c.SPRING_SEAT), FX(.8), FY(c.SPRING_SEAT), { stroke: C.spring, 'stroke-width': 2.5, 'stroke-linecap': 'round' });
      zigzag(spring, FX(0), FY(yb), FY(c.SPRING_SEAT), .45 * s, { 'stroke-dasharray': '3 2', 'stroke-width': 1.8 });
      el(moving, 'polygon', { points: points([[FX(-h), FY(yb)], [FX(h), FY(yb)], [FX(h), FY(yb + F.barBody)], [FX(0), FY(yb + F.barBody + F.barTip)], [FX(-h), FY(yb + F.barBody)]]), fill: C.bar, stroke: C.barEdge, 'stroke-width': 1.4, 'stroke-linejoin': 'round', 'data-part': 'bar-front', 'data-drop': n(drop) });
      barPoint = [-h, yb + F.barBody / 2];
    }
    el(scene, 'circle', { cx: cx, cy: cy, r: F.plug * s, fill: 'none', stroke: C.shear, 'stroke-width': 2.4, 'stroke-dasharray': '4 4', 'pointer-events': 'none', 'data-part': 'shear-line-front' });
    if (state.showBlockers && m.bar && !disc.aligned) crossBadge(svg, FX(2.6), FY(13.4), 11, 'blocking-mark');
    // Labels with leaders: on the left the bar, the shear line, and the
    // disc; on the right the housing, the plug, the key, and the spring.
    const turned = function (x, y) {
      const a = angle * Math.PI / 180, dx = FX(x) - cx, dy = FY(y) - cy;
      return [n(cx + dx * Math.cos(a) - dy * Math.sin(a)), n(cy + dx * Math.sin(a) + dy * Math.cos(a))];
    };
    const tag = function (x, y, content, part, fill) { text(svg, x, y, content, { 'font-size': labelSize, fill: fill || C.text, 'data-part': part }); };
    const lead = function (x1, y1, to, part, stroke) { line(svg, x1, y1, to[0], to[1], { stroke: stroke || C.stroke, 'stroke-width': 1.4, 'data-part': part }); };
    if (m.bar) {
      const name = en ? 'Locking bar' : 'ロッキングバー';
      tag(16, 66, name, 'label-bar', C.barEdge);
      const to = turned(barPoint[0], barPoint[1]);
      lead(20 + labelWidth(name), 58, to, 'bar-leader', C.barEdge);
    }
    const shear = en ? 'Shear line' : 'シアライン';
    tag(16, 122, shear, 'label-shear', C.shear);
    lead(20 + labelWidth(shear), 116, [FX(-8.6), FY(8.4)], 'shear-leader', C.shear);
    const discName = en ? 'Disc' : 'ディスク';
    tag(16, 330, discName, 'label-disc');
    // A point on the ring of the disc where it is now (the ring is round,
    // so only the gap of the C and the cut must be avoided).
    const away = function (a, b) { return Math.abs(((a - b) % 360 + 540) % 360 - 180); };
    const gapAt = -90 - disc.angle - angle, cutAt = 90 - disc.angle - angle;
    const discDeg = [200, 160, 235, 135, 250].find(function (d) { return away(d, gapAt) > F.gap + 12 && away(d, cutAt) > 20; }) || 200;
    const discTo = polar((F.outer + F.inner) / 2, discDeg);
    lead(20 + labelWidth(discName), 322, discTo, 'disc-leader', colors[1]);
    const right = 404;
    tag(right, 96, en ? 'Housing' : '外筒', 'label-housing');
    lead(right - 6, 88, [FX(13.2), FY(10.4)], 'housing-leader');
    tag(right, 176, en ? 'Plug' : '内筒', 'label-plug');
    lead(right - 6, 168, turned(11.6, -1.5), 'plug-leader');
    if (along >= 0 && along <= c.TIP) {
      tag(right, 256, en ? 'Key' : '鍵', 'label-key');
      lead(right - 6, 248, turned(2.5, 0), 'key-leader', C.keyEdge);
    }
    const springName = en ? 'Leaf spring' : '板バネ';
    tag(en ? 360 : 404, 352, springName, 'label-spring');
    // To the middle of the curve of the spring (drawn before the turn).
    const springMid = [(post[0] + 2 * mid[0] + springEnd[0]) / 4, (post[1] + 2 * mid[1] + springEnd[1]) / 4];
    lead((en ? 360 : 404) - 6, 344, turned((springMid[0] - cx) / s, (cy - springMid[1]) / s), 'spring-leader');
    // The swing of the disc, small, in the lower left.
    const swing = Math.round(disc.angle);
    const swingText = swing === 0 ? (en ? 'Swing: 0°' : '振れ：0°') : en ? 'Swing: ' + Math.abs(swing) + '° ' + (swing > 0 ? 'clockwise' : 'counterclockwise') : '振れ：' + (swing > 0 ? '時計回りに' : '反時計回りに') + Math.abs(swing) + '°';
    text(svg, 16, 392, swingText, { 'font-size': 18, fill: C.muted, 'data-part': 'swing-angle' });
    if (!tight) text(svg, 250, 428, en ? 'Disc ' + (selected + 1) + ', seen from the key side' : (selected + 1) + '番のディスクの所を、鍵を入れる側から見た図', { 'font-size': 20, 'text-anchor': 'middle', fill: C.muted, 'data-part': 'front-caption' });
    // The close-up: the same drawing (the group above, used again), INSET.zoom
    // times larger, centred on the bar and turned back with the plug, so the
    // bar stays in the middle and the housing and its groove move away as
    // the plug turns.
    const middle = m.bar ? c.DISC_RADIUS + c.BAR_GAP - barDrop(m, angle) * c.BAR_TRAVEL + c.BAR_SIZE / 2 : F.outer;
    // Centred a little (INSET.below) below the bar, so the rim of the disc and
    // its cut are in the close-up as well as the groove above the bar.
    const P = [cx, FY(middle - INSET.below)], I = INSET, icx = I.x + I.width / 2, icy = I.y + I.height2 / 2;
    const clipId = 'inset-clip-' + titleSequence;
    const clip = el(el(svg, 'defs', {}), 'clipPath', { id: clipId });
    el(clip, 'rect', { x: I.x, y: I.y, width: I.width, height: I.height2, rx: 8 });
    const inset = el(svg, 'g', { 'data-part': 'front-inset', 'aria-hidden': 'true', 'pointer-events': 'none' });
    text(inset, I.x, I.y - 8, en ? 'Close-up at the bar' : '拡大（バーの所）', { 'font-size': tight ? 24 : 20, 'font-weight': 700, fill: C.text, 'data-part': 'inset-title' });
    const view = el(inset, 'g', { 'clip-path': 'url(#' + clipId + ')' });
    el(view, 'rect', { x: I.x, y: I.y, width: I.width, height: I.height2, fill: C.bg });
    el(view, 'use', { href: '#' + sceneId, transform: 'translate(' + n(icx) + ' ' + n(icy) + ') scale(' + I.zoom + ') translate(' + n(-P[0]) + ' ' + n(-P[1]) + ') rotate(' + n(-angle) + ' ' + cx + ' ' + cy + ')', 'data-part': 'inset-use' });
    el(inset, 'rect', { x: I.x, y: I.y, width: I.width, height: I.height2, rx: 8, fill: 'none', stroke: C.stroke, 'stroke-width': 1.5, 'data-part': 'inset-frame' });
  }

  // A key seen from above, small: on the key buttons (icon) and in the
  // picture of the key you make.
  // The same shape as the key in the view from above (keyShape), smaller.
  // icon: the whole key on a key button. Otherwise the picture of the key you
  // make, with the edges named as in the view from above.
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
    text(svg, 4, 15, en ? '↑ Upper side = left edge' : '↑ 上の縁＝鍵の左の縁', { 'font-size': 11, 'font-weight': 700, fill: C.leftEdge, 'data-part': 'edge-name-left' });
    text(svg, 4, 99, en ? '↓ Lower side = right edge' : '↓ 下の縁＝鍵の右の縁', { 'font-size': 11, 'font-weight': 700, fill: C.rightEdge, 'data-part': 'edge-name-right' });
  }

  root.RotaryDiagrams = Object.freeze({ renderStack: renderStack, renderFront: renderFront, renderKey: renderKey, STACK: STACK, FACE: FACE, STACK_VIEW: STACK_VIEW, HINT: HINT, INSET: INSET, SPRING_COILS: SPRING_COILS, barTipRadius: barTipRadius, grooveOutline: grooveOutline });
}(typeof globalThis === 'object' ? globalThis : this));
