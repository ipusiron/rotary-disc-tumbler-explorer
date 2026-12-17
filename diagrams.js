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
  // The top view. Narrow layouts show the lock and the tip of the key;
  // wide ones the whole key as well. tall: on the narrowest screens the strip
  // of numbers is deeper, so each number is still a full-size tap target.
  const TOP_VIEW = Object.freeze({ crop: '440 14 640 396', tall: '440 14 640 416', full: '20 14 1060 396' });
  const TOP = Object.freeze({
    x0: 560, sx: 3.6, housing: [30, 344], plug: [64, 340], barY: 38, barH: 18,
    // The line under the bar where the cuts line up, and the height of one
    // step of offset in the drawing.
    guide: 164, unit: 15, stripHalf: 84, stripW: 22, notch: 12,
    keyY: 296, keyHalf: 26, keyStep: 4
  });
  const NUMBER_STRIP_TOP = 352, NUMBER_Y = 381;
  const LABEL = 22;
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
    return { key: key, insertion: insertion, bar: bar, sample: c.sample(key, insertion, { bar: bar, lock: state.lock }) };
  }
  // How far the bar has dropped into the cuts (0 to 1). It drops only when
  // every cut is under it, while the first 10 degrees of the turn press it
  // down the slopes of the groove.
  function barDrop(m, angle) {
    return m.bar && m.sample.allAligned && m.insertion === 1 ? clamp(angle / 10, 0, 1) : 0;
  }

  // The key seen from above: the left edge on the upper side of the blade,
  // the right edge on the lower side. A deeper cut (larger depth) takes the
  // edge further in. center: the middle of the blade; half: half its width
  // where uncut; step: how far in one step of depth goes.
  const SHOULDER = 1.35, NECK = .75;
  function keyShape(parent, key, x, center, sx, half, step, options) {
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
    part('path', 'key-blade', { d: outline, fill: C.key, stroke: C.keyEdge, 'stroke-width': options.small ? 1.1 : 2, 'stroke-linejoin': 'round', 'data-tip-x': xAt(c.TIP) });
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

  // The nine discs seen from above, in a row from the entrance (left) to
  // the back. Each disc is a strip; the gap in it is its cut, which moves
  // along the strip as the disc swings. The locking bar runs over the row;
  // the dashed line under it is where the cuts must line up.
  function renderTop(svg, state) {
    const c = core(), T = TOP;
    const m = model(state), en = state.lang === 'en';
    const angle = clamp(state.angle, 0, c.TURN);
    const previousKey = svg.querySelector('[data-part="key-shape"]');
    const selected = Math.round(clamp(state.selected, 0, c.COUNT - 1));
    const marked = state.markSelected !== false;
    const X = function (x) { return T.x0 + x * T.sx; };
    reset(svg, 1250, 430,
      en ? 'The nine discs seen from above' : '9枚のディスクを上から見た図',
      en ? 'The key enters from the left. Blue discs read the left edge of the key (the upper edge here), orange discs the right edge (the lower edge). The gap in each disc is its cut. When all nine gaps are on the dashed line under the locking bar, the bar can drop into them.' :
        '左から鍵が入ります。青のディスクは鍵の左の縁（図の上の縁）を、橙のディスクは右の縁（図の下の縁）を読みます。各ディスクのすき間が切り欠きです。9枚のすき間がロッキングバーの下の点線にそろうと、バーが切り欠きに落ちます。', previousKey);
    svg.setAttribute('role', 'group');
    const cropped = state.crop !== false, tall = cropped && Boolean(state.tall);
    svg.setAttribute('viewBox', tall ? TOP_VIEW.tall : cropped ? TOP_VIEW.crop : TOP_VIEW.full);
    svg.setAttribute('data-window', cropped ? 'crop' : 'full');
    const background = svg.querySelector(':scope > rect');
    background.setAttribute('x', '-170'); background.setAttribute('width', '1250');
    svg.setAttribute('data-key-scale-x', T.sx);
    svg.setAttribute('data-key-x', n(X(c.TIP * (m.insertion - 1))));
    svg.setAttribute('data-key-bottom', NUMBER_STRIP_TOP);
    const end = X(c.TIP + 4);
    el(svg, 'rect', { x: T.x0, y: T.housing[0], width: n(end - T.x0), height: T.housing[1] - T.housing[0], rx: 12, fill: C.housing, stroke: C.stroke, 'stroke-width': 2, 'data-part': 'housing-top' });
    el(svg, 'rect', { x: T.x0, y: T.plug[0], width: n(end - T.x0 - 6), height: T.plug[1] - T.plug[0], fill: C.plug, stroke: C.stroke, 'stroke-width': 1.4, 'data-part': 'plug-top' });
    const label = { 'font-size': LABEL, 'pointer-events': 'none' };
    // The groove in the housing that holds the bar, along the whole row.
    if (m.bar) el(svg, 'rect', { x: n(X(4)), y: T.barY - 4, width: n((c.TIP - 8) * T.sx), height: T.barH + 8, fill: hatch(svg, 'groove-hatch-top-' + titleSequence), stroke: C.hatch, 'stroke-width': 1, 'data-part': 'bar-groove-top' });
    else text(svg, X(6), T.barY + 15, en ? 'No locking bar' : 'ロッキングバーなし', Object.assign({ fill: C.muted, 'data-part': 'no-bar-top' }, label));
    if (state.hint) {
      const hint = el(svg, 'g', { 'data-part': 'drag-hint', 'aria-hidden': 'true', 'pointer-events': 'none' });
      text(hint, 520, T.keyY - 44, en ? 'Drag' : '右へ', { 'font-size': LABEL, 'text-anchor': 'end', fill: C.selected, 'font-weight': 700 });
      line(hint, 478, T.keyY - 36, 516, T.keyY - 36, { stroke: C.selected, 'stroke-width': 4 });
      el(hint, 'polygon', { points: points([[516, T.keyY - 45], [516, T.keyY - 27], [534, T.keyY - 36]]), fill: C.selected });
    }
    const keyX = X(c.TIP * (m.insertion - 1));
    const interactive = state.keyInteractive !== false && angle === 0;
    keyShape(svg, m.key, keyX, T.keyY, T.sx, T.keyHalf, T.keyStep, { existing: previousKey, draggable: true, interactive: interactive });
    if (previousKey) Array.from(svg.childNodes).forEach(function (node) { if (node !== previousKey) svg.insertBefore(node, previousKey); });
    const percent = Math.round(m.insertion * 100);
    const slider = {
      role: 'slider', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent,
      'aria-valuetext': percent === 0 ? (en ? 'Outside the lock' : '錠前の外') : percent === 100 ? (en ? 'Fully inserted' : '奥まで入った') : percent + '%',
      'aria-label': en ? 'Key. Drag it, or use the left and right arrow keys.' : '鍵。ドラッグか、左右の矢印キーで動かす'
    };
    const keyGroup = svg.querySelector('[data-part="key-shape"]');
    Object.keys(slider).forEach(function (name) { keyGroup.setAttribute(name, String(slider[name])); });

    const translation = c.TIP * (m.insertion - 1);
    const guide = T.guide, half = T.stripHalf, w = T.stripW / 2;
    if (m.bar) line(svg, X(4), guide, X(c.TIP - 4), guide, { stroke: C.bar, 'stroke-width': 2, 'stroke-dasharray': '6 5', 'pointer-events': 'none', 'data-part': 'bar-line' });
    m.sample.discs.forEach(function (disc, i) {
      const x = X(disc.x), colors = sideColors(disc.side);
      const sign = disc.side === 'L' ? 1 : -1;
      const group = el(svg, 'g', { 'data-disc': i + 1, 'data-side': disc.side, 'data-offset': n(disc.offset), 'data-aligned': String(disc.aligned), 'pointer-events': 'none' });
      const blocked = Boolean(state.showBlockers) && m.bar && !disc.aligned;
      group.setAttribute('data-blocked', String(blocked));
      if (marked && i === selected) el(group, 'rect', { x: x - 20, y: guide - half - 22, width: 40, height: 2 * half + 30, rx: 7, fill: 'none', stroke: C.selected, 'stroke-width': 2, 'stroke-dasharray': '4 4', 'data-part': 'disc-frame' });
      text(group, x, guide - half - 5, disc.side === 'L' ? (en ? 'L' : '左') : (en ? 'R' : '右'), { 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: colors[1] });
      // Where the key is under this disc: a dot on the edge the disc reads.
      const along = disc.x - translation;
      if (along >= 0 && along <= c.TIP) {
        const d = disc.depth, y = disc.side === 'L' ? T.keyY - (T.keyHalf - d * T.keyStep) : T.keyY + (T.keyHalf - d * T.keyStep);
        line(group, x, guide + half, x, y, { stroke: colors[1], 'stroke-width': 1.4, 'stroke-dasharray': '3 3', opacity: .8, 'data-part': 'reads-edge' });
        if (disc.touching) el(group, 'circle', { cx: x, cy: n(y), r: 4.5, fill: colors[1], stroke: '#ffffff', 'stroke-width': 1.2, 'data-part': 'key-contact' });
      }
      // The strip, cut where the cut (B) is. The dummy grooves (A, C) are
      // shallow dents one step either side of it.
      const top = guide - half, bottom = guide + half;
      const at = function (offset) { return guide + sign * offset * T.unit; };
      const cut = at(disc.offset);
      [[top, cut - T.notch / 2], [cut + T.notch / 2, bottom]].forEach(function (span) {
        if (span[1] - span[0] > 0.5) el(group, 'rect', { x: x - w, y: n(span[0]), width: T.stripW, height: n(span[1] - span[0]), rx: 2, fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'data-part': 'disc-strip' });
      });
      [['A', disc.offset - 1], ['C', disc.offset + 1]].forEach(function (g) {
        if (!disc.grooves[g[0]]) return;
        const y = at(g[1]);
        if (y < top + 4 || y > bottom - 4) return;
        el(group, 'rect', { x: x - w + 1.5, y: n(y - 3), width: T.stripW - 3, height: 6, fill: C.plug, opacity: .75, 'data-part': 'dummy-groove-top', 'data-groove': g[0] });
      });
      if (disc.aligned) [-1, 1].forEach(function (s) { line(group, x + s * (w + 2), guide - 7, x + s * (w + 2), guide + 7, { stroke: C.good, 'stroke-width': 3.5, 'data-part': 'aligned-mark' }); });
      if (blocked) crossBadge(group, x + w + 9, guide - 14, 9, 'blocking-mark');
      const note = disc.aligned ? (en ? ' (lined up)' : '（そろっている）') : blocked ? (en ? ' (stopping the bar)' : '（バーを止めている）') : '';
      const target = el(svg, 'g', {
        'data-disc-select': i, role: 'button', tabindex: 0, 'aria-pressed': String(i === selected),
        'aria-label': (en ? 'View disc ' + (i + 1) + ' from the front' : (i + 1) + '番のディスクを正面から見る') + note, class: 'disc-select-target'
      });
      el(target, 'rect', { x: x - 25, y: NUMBER_STRIP_TOP, width: 50, height: (tall ? 430 : 410) - NUMBER_STRIP_TOP, fill: 'transparent', 'pointer-events': 'all', 'aria-hidden': 'true' });
      el(target, 'circle', { cx: x, cy: NUMBER_Y, r: 17, fill: disc.aligned ? C.good : C.bg, stroke: blocked ? C.blocked : disc.aligned ? C.good : C.selected, 'stroke-width': blocked ? 3.5 : i === selected && marked ? 3 : 1.4, 'data-part': 'disc-number' });
      text(target, x, NUMBER_Y + 8, String(i + 1), { 'text-anchor': 'middle', 'font-size': LABEL, 'font-weight': 700, fill: disc.aligned ? '#ffffff' : blocked ? C.blocked : C.text });
    });
    // Keys A and C: the cut that differs from key B, marked where it is now.
    if (state.markCuts) {
      const right = c.KEYS.B;
      c.POSITIONS.forEach(function (px, i) {
        const ownL = m.key.left[i], ownR = m.key.right[i];
        if (ownL === right.left[i] && ownR === right.right[i]) return;
        const low = ownL + ownR > right.left[i] + right.right[i];
        const x = X(px + translation);
        if (x < (cropped ? 440 : 20) + 20) return;
        text(svg, x, 337, low ? (en ? 'Low' : '低い') : (en ? 'High' : '高い'), { 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 700, fill: C.blocked, 'data-part': 'cut-mark', 'data-kind': low ? 'low' : 'high', 'pointer-events': 'none' });
      });
    }
    // The bar: in the groove of the housing, or dropped onto the line of cuts.
    if (m.bar) {
      const drop = barDrop(m, angle);
      const y = T.barY + (guide - T.barH / 2 - T.barY) * drop;
      const bar = el(svg, 'g', { 'data-part': 'bar-top', 'data-drop': n(drop), 'pointer-events': 'none' });
      el(bar, 'rect', { x: n(X(4)), y: n(y), width: n((c.TIP - 8) * T.sx), height: T.barH, rx: 4, fill: C.bar, stroke: C.barEdge, 'stroke-width': 1.6, opacity: drop > 0 ? .92 : 1 });
      text(bar, X(8), y + 14, en ? 'Locking bar' : 'ロッキングバー', { 'font-size': 15, 'font-weight': 700, fill: '#ffffff' });
    }
    if (angle > 0 && !state.hideTurnNote) {
      // In the empty space left of the lock, above the bow of the key.
      text(svg, 40, 80, en ? 'See the front view for the turn.' : '回る様子は正面から見た図で見てください。', { 'font-size': 20, 'font-weight': 700, fill: C.text, 'data-part': 'turn-note' });
    }
  }

  // The chosen disc seen from the front (from the entrance): the housing
  // with the V-shaped groove for the bar, the plug, the shear line, the C-
  // shaped disc with its cut and its two dummy grooves, the leaf spring,
  // the key cut across, and the locking bar on top.
  const FACE = Object.freeze({ cx: 250, cy: 222, s: 8, housing: 18, plug: 12, outer: 11, inner: 7.9, cutDepth: 2, dummyDepth: .7, cutHalf: .65, dummyHalf: .55, gap: 26, barHalf: .55, barBody: 2, barTip: .9, keyHalf: 7, keyStep: 1.1, keyThick: 1.3 });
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
    reset(svg, 500, 440,
      en ? 'Disc ' + (selected + 1) + ' seen from the front' : (selected + 1) + '番のディスクを正面から見た図',
      en ? 'The plug, the disc, the leaf spring, and the key turn together. The housing and its groove do not move. The disc swings inside the plug and never reaches the housing.' : '内筒・ディスク・板バネ・鍵は一緒に回ります。外筒と溝は動きません。ディスクは内筒の中で振れ、外筒には届きません。');
    const tight = Boolean(state.tight);
    const labelSize = tight ? 24 : 22;
    const labelWidth = function (content) { return content.length * labelSize * (en ? .56 : 1); };
    if (tight) svg.setAttribute('viewBox', '0 4 500 400');
    text(svg, 20, 32, en ? 'Disc ' + (selected + 1) + ' (' + sideName + ') · ' + Math.round(angle) + '°' : (selected + 1) + '番のディスク（' + sideName + '）　' + Math.round(angle) + '°', { 'font-size': labelSize, 'font-weight': 700, 'data-part': 'front-heading' });
    el(svg, 'circle', { cx: cx, cy: cy, r: F.housing * s, fill: C.housing, stroke: C.stroke, 'stroke-width': 2, 'data-part': 'housing-front' });
    // The groove for the bar: two slopes like a V (narrower toward the top).
    if (m.bar) el(svg, 'polygon', { points: points([[FX(-1.6), FY(F.plug - .05)], [FX(1.6), FY(F.plug - .05)], [FX(.45), FY(14.1)], [FX(-.45), FY(14.1)]]), fill: hatch(svg, 'groove-hatch-front-' + titleSequence), stroke: C.hatch, 'stroke-width': 1.2, 'data-part': 'bar-groove-front' });
    const moving = el(svg, 'g', { transform: 'rotate(' + n(angle) + ' ' + cx + ' ' + cy + ')', 'data-part': 'plug-turning' });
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
      const drop = barDrop(m, angle) * F.cutDepth;
      const yb = F.outer - drop, h = F.barHalf;
      el(moving, 'polygon', { points: points([[FX(-h), FY(yb)], [FX(h), FY(yb)], [FX(h), FY(yb + F.barBody)], [FX(0), FY(yb + F.barBody + F.barTip)], [FX(-h), FY(yb + F.barBody)]]), fill: C.bar, stroke: C.barEdge, 'stroke-width': 1.4, 'stroke-linejoin': 'round', 'data-part': 'bar-front', 'data-drop': n(drop) });
      barPoint = [FX(-h), FY(yb + F.barBody)];
    }
    el(svg, 'circle', { cx: cx, cy: cy, r: F.plug * s, fill: 'none', stroke: C.shear, 'stroke-width': 2.4, 'stroke-dasharray': '4 4', 'pointer-events': 'none', 'data-part': 'shear-line-front' });
    if (state.showBlockers && m.bar && !disc.aligned && !angle) crossBadge(svg, FX(2.6), FY(13.4), 11, 'blocking-mark');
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
      const to = angle ? turned(-F.barHalf, F.outer + 1) : barPoint;
      lead(20 + labelWidth(name), 58, to, 'bar-leader', C.barEdge);
    }
    const shear = en ? 'Shear line' : 'シアライン';
    tag(16, 122, shear, 'label-shear', C.shear);
    lead(20 + labelWidth(shear), 116, [FX(-8.6), FY(8.4)], 'shear-leader', C.shear);
    const discName = en ? 'Disc' : 'ディスク';
    tag(16, 330, discName, 'label-disc');
    const discAt = [FX(-9.4 * Math.cos(20 * Math.PI / 180)), FY(-9.4 * Math.sin(20 * Math.PI / 180))];
    const discTo = turned((discAt[0] - cx) / s, (cy - discAt[1]) / s);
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
  }

  // A key seen from above, small: on the key buttons (icon) and in the
  // picture of the key you make.
  function renderKey(svg, key, title, icon) {
    const options = { small: true };
    if (icon) {
      reset(svg, 154, 40, title || 'Key', '');
      svg.setAttribute('viewBox', '-18 -20 154 40');
      svg.setAttribute('preserveAspectRatio', 'none');
      const background = svg.querySelector(':scope > rect');
      background.setAttribute('x', '-18'); background.setAttribute('y', '-20');
      keyShape(svg, key, 0, 0, 1, 12, 2.2, options);
      return;
    }
    reset(svg, 208, 72, title || 'Key', '');
    keyShape(svg, key, 68, 36, 1, 22, 3.6, options);
  }

  root.RotaryDiagrams = Object.freeze({ renderTop: renderTop, renderFront: renderFront, renderKey: renderKey, TOP: TOP, FACE: FACE, TOP_VIEW: TOP_VIEW });
}(typeof globalThis === 'object' ? globalThis : this));
