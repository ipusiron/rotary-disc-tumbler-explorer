(function (root) {
  'use strict';

  // The drawings of the tab "How a disc works": one disc as a solid you can
  // turn, the disc from the front with the names of its parts, a left and a
  // right disc swung by the same depth, and four discs on a key under the
  // locking bar. The solids are drawn without a library: each face is a
  // polygon, turned and projected here, and the faces are drawn into the SVG
  // from the back to the front, shaded by the way they face the light.
  const NS = 'http://www.w3.org/2000/svg';
  const PI = Math.PI, DEG = PI / 180, EPS = 1e-9;
  function core() { return root.RotaryCore; }

  // The colours of the key tab: left disc blue, right disc orange, locking
  // bar teal, key gold. The drawings sit on white in both themes.
  const COLOR = Object.freeze({
    bg: '#ffffff', text: '#172e36', muted: '#4b6169', ghost: '#8fa3ab',
    left: '#4788c2', leftEdge: '#245578', right: '#e49a4b', rightEdge: '#81501d',
    key: '#e6be5b', keyEdge: '#6f5010', bar: '#13928c', barEdge: '#0a4f4c',
    mark: '#c21d7d', good: '#087767', blocked: '#a94025'
  });
  const RGB = Object.freeze({ L: [71, 136, 194], R: [228, 154, 75], key: [230, 190, 91], bar: [19, 146, 140] });

  // The disc, in the units of the front view of the key tab (FACE in
  // diagrams.js): the same rim, cut, and opening of the C. The hole for the
  // key is a little larger than the key cut across (keyHalf, keyThick): on
  // the side of the edge the disc reads (push) it ends just past the edge of
  // an uncut key; on the other side it reaches the inner circle of the
  // front view (free). The plate is thin, like sheet metal.
  const DISC = Object.freeze({ outer: 11, cutDepth: 2, cutHalf: .65, gap: 26, push: 7.25, free: 7.9, holeHalf: 2.3, thick: 1.2 });
  // The key cut across and the bar seen end-on, as in the front view.
  const KEY = Object.freeze({ half: 7, step: 1.1, thick: 1.3 });
  const BAR = Object.freeze({ half: .55, body: 2, tip: .9 });
  // The names of the parts, in the order of their numbers.
  const PARTS = Object.freeze(['cut', 'hole', 'rim', 'opening', 'push']);

  // ---- Small vector and quaternion helpers ([x, y, z, w]).
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => { const l = Math.hypot(...a); return l > EPS ? a.map(v => v / l) : a.map(() => 0); };
  function multiply(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ];
  }
  function rotate(p, q) {
    const t = cross(q.slice(0, 3), p).map(v => v * 2);
    const c = cross(q.slice(0, 3), t);
    return p.map((v, i) => v + q[3] * t[i] + c[i]);
  }
  function axisAngle(axis, angle) { return [...unit(axis).map(v => v * Math.sin(angle / 2)), Math.cos(angle / 2)]; }
  // A view: turned by yaw about the vertical axis, then tipped by pitch
  // toward the viewer (positive pitch shows the top).
  function view(yaw, pitch) { return unit(multiply(axisAngle([1, 0, 0], pitch * DEG), axisAngle([0, 1, 0], yaw * DEG))); }
  // In model units the disc lies in x (right) and y (up); z runs along the
  // key, toward the entrance (the viewer of the front view).
  const PRESETS = Object.freeze({
    oblique: Object.freeze(view(-42, 30)),
    front: Object.freeze(view(0, 0)),
    side: Object.freeze(view(-76, 10))
  });
  const STACK_START = Object.freeze(view(-58, 30));
  function same(a, b) { return Math.abs(dot(a, b)) > 1 - 1e-9; }
  function presetName(q) { return Object.keys(PRESETS).find(name => same(q, PRESETS[name])) || 'custom'; }
  function validQuaternion(q) { return Array.isArray(q) && q.length === 4 && q.every(Number.isFinite) && Math.hypot(...q) > EPS; }
  // Turned about an axis of the screen (x right, y up) by degrees.
  function turn(q, axis, degrees) { return unit(multiply(axisAngle(axis, degrees * DEG), q)); }
  // A drag on a ball: from one point on the ball to another (both unit
  // vectors in screen space, z toward the viewer).
  function arcball(q, from, to) {
    const axis = cross(from, to);
    let delta = [...axis, 1 + Math.max(-1, Math.min(1, dot(from, to)))];
    if (Math.hypot(...delta) < EPS) delta = axisAngle(unit(cross(from, Math.abs(from[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), PI);
    return unit(multiply(unit(delta), q));
  }
  // A point of the screen on the ball (x, y from -1 to 1 across it).
  function ballPoint(x, y) {
    const s = x * x + y * y;
    return s <= 1 ? [x, y, Math.sqrt(1 - s)] : unit([x, y, 0]);
  }
  function slerp(a, b, t) {
    let c = dot(a, b), end = b;
    if (c < 0) { c = -c; end = b.map(v => -v); }
    if (c > 1 - 1e-6) return unit(a.map((v, i) => v + (end[i] - v) * t));
    const o = Math.acos(c), s = Math.sin(o);
    return unit(a.map((v, i) => v * Math.sin((1 - t) * o) / s + end[i] * Math.sin(t * o) / s));
  }

  // ---- The disc as a plane figure.
  const polar = (r, deg) => [r * Math.cos(deg * DEG), r * Math.sin(deg * DEG)];
  // The outline of one disc seen from the front, before it swings: a C open
  // at the bottom, the cut at the top of the rim, and the hole for the key in
  // the middle, joined to the opening of the C. Counterclockwise; parts[i]
  // names the side from points[i] to the next point. A left disc reads the
  // left edge of the key, so its push side is on the left; a right disc is
  // the mirror image.
  function outline(side) {
    if (side !== 'L' && side !== 'R') throw new RangeError('The side must be L or R.');
    const D = DISC, points = [], parts = [];
    const add = (p, part) => { points.push(p.map(v => Number(v.toFixed(6)) + 0)); parts.push(part); };
    const a0 = -90 + D.gap, a1 = 270 - D.gap, half = Math.asin(D.cutHalf / D.outer) / DEG;
    for (let a = a0; a < 90 - half - 1e-9; a += 3) add(polar(D.outer, a), 'rim');
    add(polar(D.outer, 90 - half), 'cut');
    add(polar(D.outer - D.cutDepth, 90 - half), 'cut');
    add(polar(D.outer - D.cutDepth, 90 + half), 'cut');
    for (let a = 90 + half; a < a1 - 1e-9; a += 3) add(polar(D.outer, a), 'rim');
    add(polar(D.outer, a1), 'opening');
    // Where the sides of the opening meet the bottom of the hole.
    const r = D.holeHalf / Math.sin(-a1 * DEG);
    add(polar(r, a1), 'hole');
    add([-D.push, -D.holeHalf], 'push');
    add([-D.push, D.holeHalf], 'hole');
    add([D.free, D.holeHalf], 'hole');
    add([D.free, -D.holeHalf], 'hole');
    add(polar(r, a0), 'opening');
    if (side === 'L') return { points, parts };
    const n = points.length;
    return { points: points.slice().reverse().map(p => [-p[0] + 0, p[1]]), parts: points.map((_, k) => parts[(2 * n - 2 - k) % n]) };
  }
  // Turned clockwise on the screen by degrees (as the angles of the core).
  function swing(p, degrees) {
    const a = -degrees * DEG, c = Math.cos(a), s = Math.sin(a);
    return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
  }
  function area(points) { return points.reduce((s, p, i) => { const q = points[(i + 1) % points.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2; }

  // ---- Solids: lists of faces { points (3D), normal, rgb, part }.
  // A plate: the outline (counterclockwise) between z0 and z1.
  function plate(figure, z0, z1, rgb, capPart) {
    const pts = figure.points, n = pts.length, walls = [];
    for (let i = 0; i < n; i += 1) {
      const a = pts[i], b = pts[(i + 1) % n];
      const normal = unit([b[1] - a[1], a[0] - b[0], 0]);
      walls.push({ points: [[a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], [a[0], a[1], z0]], normal, rgb, part: figure.parts[i], wall: true });
    }
    const cap = (z, sign) => ({ points: pts.map(p => [p[0], p[1], z]), normal: [0, 0, sign], rgb, part: capPart, outline: figure, cap: true });
    return { walls, caps: [cap(z1, 1), cap(z0, -1)] };
  }
  function discFigure(side, angle) {
    const f = outline(side);
    return { points: f.points.map(p => swing(p, angle)), parts: f.parts };
  }
  // A prism: a convex cross-section (counterclockwise) from z0 to z1.
  function prism(section, z0, z1, rgb, part) {
    return plate({ points: section, parts: section.map(() => part) }, z0, z1, rgb, part);
  }

  // ---- Projection and drawing.
  const LIGHT = unit([-.45, .62, .64]), HALF = unit([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);
  function shade(rgb, normal) {
    const d = Math.max(0, dot(normal, LIGHT)), s = Math.pow(Math.max(0, dot(normal, HALF)), 24) * .4;
    return 'rgb(' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v * (.52 + .55 * d) + 255 * s)))).join(',') + ')';
  }
  function darker(rgb) { return 'rgb(' + rgb.map(v => Math.round(v * .5)).join(',') + ')'; }
  const r3 = v => Number(v.toFixed(2));
  function el(parent, tag, attrs, content) {
    const node = root.document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(k => node.setAttribute(k, String(attrs[k])));
    if (content !== undefined) node.textContent = content;
    parent.appendChild(node);
    return node;
  }
  let sequence = 0;
  function reset(svg, width, height, title, description) {
    svg.replaceChildren();
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('font-family', "Meiryo, 'Yu Gothic', sans-serif");
    const id = 'disc-view-title-' + (++sequence);
    svg.setAttribute('aria-labelledby', id);
    el(svg, 'title', { id }, title);
    if (description) el(svg, 'desc', {}, description);
    el(svg, 'rect', { width, height, fill: COLOR.bg });
  }
  // The sheen: light at the upper left of a cap, a little shade at the lower right.
  function sheen(svg) {
    const id = 'disc-sheen-' + sequence;
    const g = el(el(svg, 'defs', {}), 'linearGradient', { id, x1: 0, y1: 0, x2: 1, y2: 1 });
    el(g, 'stop', { offset: 0, 'stop-color': '#ffffff', 'stop-opacity': .34 });
    el(g, 'stop', { offset: .45, 'stop-color': '#ffffff', 'stop-opacity': .04 });
    el(g, 'stop', { offset: 1, 'stop-color': '#000000', 'stop-opacity': .16 });
    return 'url(#' + id + ')';
  }
  function camera(q, cx, cy, s) {
    return {
      q,
      point: p => { const r = rotate(p, q); return [cx + r[0] * s, cy - r[1] * s, r[2]]; },
      normal: n => rotate(n, q),
      // How much an axis of the model points toward the viewer.
      toward: axis => rotate(axis, q)[2]
    };
  }
  const list = pts => pts.map(p => r3(p[0]) + ',' + r3(p[1])).join(' ');
  // One face, if it faces the viewer. Walls are drawn without a dark edge so
  // the curved rim reads as one surface; caps get the edge colour.
  function face(parent, f, cam, options) {
    const normal = cam.normal(f.normal);
    if (normal[2] <= 1e-6) return null;
    const pts = f.points.map(cam.point), fill = shade(f.rgb, normal);
    const attrs = { points: list(pts), fill, 'stroke-linejoin': 'round', 'data-part': (f.cap ? 'cap-' : 'wall-') + f.part };
    if (f.cap) Object.assign(attrs, { stroke: options.edge || darker(f.rgb), 'stroke-width': options.capStroke || 1.3 });
    else Object.assign(attrs, { stroke: fill, 'stroke-width': .7 });
    if (options.highlight && f.part !== options.highlight) attrs.opacity = .3;
    if (options.opacity !== undefined) attrs['fill-opacity'] = options.opacity;
    const node = el(parent, 'polygon', attrs);
    // A soft sheen across a cap, as on a sheet of metal.
    if (f.cap && options.sheen) el(parent, 'polygon', { points: attrs.points, fill: options.sheen, stroke: 'none', 'pointer-events': 'none', opacity: attrs.opacity === undefined ? 1 : attrs.opacity, 'data-part': 'sheen' });
    return node;
  }
  // The sides of a cap that belong to one part, drawn over it.
  function partLines(parent, f, cam, part, width) {
    const fig = f.outline, n = fig.points.length, z = f.points[0][2];
    let d = '';
    for (let i = 0; i < n; i += 1) {
      if (fig.parts[i] !== part) continue;
      const a = cam.point([...fig.points[i], z]), b = cam.point([...fig.points[(i + 1) % n], z]);
      d += 'M ' + r3(a[0]) + ' ' + r3(a[1]) + ' L ' + r3(b[0]) + ' ' + r3(b[1]) + ' ';
    }
    if (d) el(parent, 'path', { d: d.trim(), fill: 'none', stroke: COLOR.mark, 'stroke-width': width, 'stroke-linecap': 'round', 'data-part': 'mark-' + part });
  }
  function depthOf(f, cam) { return f.points.reduce((s, p) => s + cam.point(p)[2], 0) / f.points.length; }
  // A plate: the walls that face the viewer (back to front), then what is
  // inside it (between), then the cap that faces the viewer.
  function drawPlate(parent, solid, cam, options, between) {
    solid.walls.filter(f => cam.normal(f.normal)[2] > 1e-6).map(f => [depthOf(f, cam), f])
      .sort((a, b) => a[0] - b[0]).forEach(([, f]) => face(parent, f, cam, options));
    if (between) between();
    for (const cap of solid.caps) {
      if (!face(parent, cap, cam, options)) continue;
      if (options.highlight) partLines(parent, cap, cam, options.highlight, options.markWidth || 4);
    }
  }
  function badge(parent, x, y, radius, label, attrs, ring, filled) {
    const g = el(parent, 'g', Object.assign({ 'pointer-events': 'none' }, attrs || {}));
    el(g, 'circle', { cx: r3(x), cy: r3(y), r: radius, fill: filled ? ring : COLOR.bg, stroke: ring || COLOR.text, 'stroke-width': 2.5 });
    el(g, 'text', { x: r3(x), y: r3(y + radius * .36), 'text-anchor': 'middle', 'font-size': r3(radius * 1.05), 'font-weight': 700, fill: filled ? '#ffffff' : COLOR.text }, label);
    return g;
  }

  // ---- 1. One disc in your hand.
  function renderDisc(svg, state) {
    const en = state.lang === 'en', q = validQuaternion(state.q) ? unit(state.q) : PRESETS.oblique.slice();
    const highlight = PARTS.includes(state.highlight) ? state.highlight : null;
    reset(svg, 360, 300, en ? 'One disc, as a solid you can turn' : '手に取ったディスク1枚の立体',
      en ? 'A thin C-shaped plate, open at the bottom. The cut is a notch at the top of the rim, and the flat key passes through the oblong hole in the middle.' : '下が開いたC字の薄い板です。外周の上に切り欠きがあり、真ん中の長方形の穴を平たい鍵が通ります。');
    svg.setAttribute('data-view', presetName(q));
    svg.setAttribute('data-q', q.map(v => v.toFixed(4)).join(','));
    svg.setAttribute('data-highlight', highlight || '');
    const cam = camera(q, 180, 152, 11.2);
    const t = DISC.thick / 2, solid = plate(discFigure('L', 0), -t, t, RGB.L, 'face');
    const g = el(svg, 'g', { 'data-part': 'disc-solid', 'data-side': 'L' });
    drawPlate(g, solid, cam, { highlight, edge: COLOR.leftEdge, markWidth: 4.5, sheen: sheen(svg) });
  }

  // ---- 4. Four discs on a key, under the locking bar.
  // Discs 1 to 4 of the lock of the key tab (two left, two right), on key B
  // (fit) or on key B with place 3 one step higher (wrong: disc 3 is one
  // step off). Disc 1 is at the entrance.
  const STACK = Object.freeze({ z: Object.freeze([9, 3, -3, -9]), wrong: 2, bar: Object.freeze([-11.5, 11.5]), tip: -12.5, blade: 14, bow: 17 });
  function stackKey(name) {
    if (name !== 'fit' && name !== 'wrong') throw new RangeError('The key must be fit or wrong.');
    const c = core(), right = c.KEYS.B.right.slice();
    if (name === 'wrong') right[STACK.wrong] -= 1;
    return { left: c.KEYS.B.left.slice(), right };
  }
  function stackDiscs(name) {
    const key = stackKey(name), model = core().sample(key, 1);
    return STACK.z.map((z, i) => {
      const d = model.discs[i];
      return { index: i + 1, side: d.side, step: d.step, depth: d.depth, offset: d.offset, angle: d.angle, aligned: d.aligned, z };
    });
  }
  function keySection(left, right) {
    const xl = -(KEY.half - left * KEY.step), xr = KEY.half - right * KEY.step;
    return [[xl, -KEY.thick], [xr, -KEY.thick], [xr, KEY.thick], [xl, KEY.thick]];
  }
  function renderStack(svg, state) {
    const c = core(), en = state.lang === 'en', name = state.key === 'wrong' ? 'wrong' : 'fit';
    const q = validQuaternion(state.q) ? unit(state.q) : STACK_START.slice();
    reset(svg, 480, 340, en ? 'Four discs on a key, under the locking bar' : '鍵を通した4枚のディスクとロッキングバー',
      name === 'fit' ? (en ? 'With the key that fits, the cuts of all four discs are in one line under the locking bar.' : '合う鍵では、4枚の切り欠きがロッキングバーの下に一列に並びます。') :
        (en ? 'With the key that does not fit, disc 3 swings one step too little, and its rim is under the locking bar.' : '合わない鍵では、3枚目のディスクの切り欠きがずれ、バーの下にこのディスクの外周があります。'));
    svg.setAttribute('data-key', name);
    svg.setAttribute('data-view', same(q, STACK_START) ? 'start' : 'custom');
    const cam = camera(q, 238, 170, 10.2);
    const discs = stackDiscs(name), key = stackKey(name), t = DISC.thick / 2;
    // The pieces along the key, cut where anything begins or ends, so that
    // the pieces never overlap along the key: then the slab nearer the viewer
    // is drawn later. Within a slab the bar is above the rest.
    const cuts = new Set([STACK.tip, STACK.blade, STACK.bow, STACK.bar[0], STACK.bar[1]]);
    STACK.z.forEach((z, i) => { cuts.add(z - t); cuts.add(z + t); if (i) cuts.add((z + STACK.z[i - 1]) / 2); });
    const bounds = [...cuts].sort((a, b) => a - b);
    const slabs = bounds.slice(1).map((z1, i) => ({ z0: bounds[i], z1, mid: (bounds[i] + z1) / 2 }));
    const nearest = z => STACK.z.reduce((best, d, i) => Math.abs(d - z) < Math.abs(STACK.z[best] - z) ? i : best, 0);
    const fromAbove = cam.toward([0, 1, 0]) > 0;
    const order = cam.toward([0, 0, 1]) > 0 ? slabs : slabs.slice().reverse();
    const yb = c.DISC_RADIUS + c.BAR_GAP;
    const barSection = [[-BAR.half, yb], [BAR.half, yb], [BAR.half, yb + BAR.body], [0, yb + BAR.body + BAR.tip], [-BAR.half, yb + BAR.body]];
    const gloss = sheen(svg);
    const scene = el(svg, 'g', { 'data-part': 'stack-scene' });
    for (const slab of order) {
      const discIndex = STACK.z.findIndex(z => Math.abs(z - slab.mid) < t);
      const keyPiece = parent => {
        if (slab.mid < STACK.tip || slab.mid > STACK.bow) return;
        let section;
        if (slab.mid > STACK.blade) section = [[-5, -KEY.thick], [5, -KEY.thick], [5, KEY.thick], [-5, KEY.thick]];
        else {
          const i = nearest(slab.mid), near = Math.abs(STACK.z[i] - slab.mid) <= 3.0001;
          section = near ? keySection(key.left[i], key.right[i]) : keySection(0, 0);
        }
        const solid = prism(section, slab.z0, slab.z1, RGB.key, 'key');
        const g = el(parent || scene, 'g', { 'data-part': 'stack-key' });
        drawPlate(g, solid, cam, { edge: COLOR.keyEdge, capStroke: 1 });
      };
      const barPiece = () => {
        if (slab.mid < STACK.bar[0] || slab.mid > STACK.bar[1]) return;
        const g = el(scene, 'g', { 'data-part': 'stack-bar' });
        drawPlate(g, prism(barSection, slab.z0, slab.z1, RGB.bar, 'bar'), cam, { edge: COLOR.barEdge, capStroke: 1 });
      };
      if (!fromAbove) barPiece();
      if (discIndex >= 0) {
        const d = discs[discIndex];
        const g = el(scene, 'g', { 'data-part': 'stack-disc', 'data-disc': d.index, 'data-side': d.side, 'data-angle': r3(d.angle) + 0, 'data-aligned': String(d.aligned) });
        drawPlate(g, plate(discFigure(d.side, d.angle), slab.z0, slab.z1, RGB[d.side], 'face'), cam, { edge: d.side === 'L' ? COLOR.leftEdge : COLOR.rightEdge, capStroke: 1.1, sheen: gloss }, () => keyPiece(g));
      } else keyPiece();
      if (fromAbove) barPiece();
    }
    // The numbers of the discs below them, where they do not crowd; the
    // disc that holds up the bar is marked above the bar.
    const placed = [];
    discs.forEach(d => {
      const p = cam.point([0, -DISC.outer - 2.6, d.z]);
      if (placed.some(o => Math.hypot(o[0] - p[0], o[1] - p[1]) < 38) || p[1] > 320 || p[1] < 20 || p[0] < 20 || p[0] > 460) return;
      placed.push(p);
      badge(svg, p[0], p[1], 20, String(d.index), { 'data-part': 'stack-number', 'data-disc': d.index }, d.side === 'L' ? COLOR.left : COLOR.right);
    });
    discs.filter(d => !d.aligned).forEach(d => {
      const p = cam.point([0, yb + BAR.body + BAR.tip + 2.2, d.z]);
      const g = el(svg, 'g', { 'data-part': 'stack-blocked', 'data-disc': d.index, 'pointer-events': 'none' });
      el(g, 'circle', { cx: r3(p[0]), cy: r3(p[1]), r: 11, fill: COLOR.blocked, stroke: '#ffffff', 'stroke-width': 1.6 });
      const a = 4.6;
      el(g, 'path', { d: `M ${r3(p[0] - a)} ${r3(p[1] - a)} L ${r3(p[0] + a)} ${r3(p[1] + a)} M ${r3(p[0] - a)} ${r3(p[1] + a)} L ${r3(p[0] + a)} ${r3(p[1] - a)}`, stroke: '#ffffff', 'stroke-width': 2.6, 'stroke-linecap': 'round' });
    });
  }

  // ---- Plane drawings of the disc seen from the front.
  function figurePath(points) { return 'M ' + points.map(p => r3(p[0]) + ' ' + r3(p[1])).join(' L ') + ' Z'; }
  // ---- 2. The parts of a disc, numbered 1 to 5.
  // Where each number sits and the point of the part it marks (model units,
  // y up); the hole and the opening carry their number inside them.
  const PART_MARKS = Object.freeze({
    cut: Object.freeze({ badge: [0, 13.4], to: [0, 9.6] }),
    hole: Object.freeze({ badge: [3.2, 0], to: null }),
    rim: Object.freeze({ badge: polar(13.6, 140).map(v => Number(v.toFixed(3))), to: polar(11, 140).map(v => Number(v.toFixed(3))) }),
    opening: Object.freeze({ badge: [0, -7.6], to: null }),
    push: Object.freeze({ badge: [-13.4, -3.6], to: [-DISC.push, -.8] })
  });
  function renderParts(svg, state) {
    const en = state.lang === 'en', highlight = PARTS.includes(state.highlight) ? state.highlight : null;
    reset(svg, 400, 350, en ? 'The parts of a disc' : 'ディスクの部分の名前',
      en ? 'A left disc from the front: 1 the cut, 2 the hole for the key, 3 the rim, 4 the opening of the C, 5 the edge the key pushes.' : '左のディスクを正面から見た図です。1切り欠き、2鍵の穴、3外周、4C字の開き、5鍵が押す縁。');
    svg.setAttribute('data-highlight', highlight || '');
    const cx = 200, cy = 184, s = 12;
    const P = p => [cx + p[0] * s, cy - p[1] * s];
    const fig = outline('L'), pts = fig.points.map(P);
    const g = el(svg, 'g', { 'data-part': 'parts-disc' });
    el(g, 'path', { d: figurePath(pts), fill: COLOR.left, 'fill-opacity': highlight ? .32 : 1, stroke: COLOR.leftEdge, 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'data-part': 'parts-outline' });
    if (highlight) {
      // A pale fill for the space a part is about, then its sides.
      const hole = [[-DISC.push, -DISC.holeHalf], [DISC.free, -DISC.holeHalf], [DISC.free, DISC.holeHalf], [-DISC.push, DISC.holeHalf]];
      const a0 = -90 + DISC.gap, a1 = 270 - DISC.gap, r = DISC.holeHalf / Math.sin(-a1 * DEG);
      const opening = [polar(r, a0)];
      for (let a = a0; a >= -90 - DISC.gap - 1e-9; a -= 2) opening.push(polar(DISC.outer, a));
      opening.push(polar(r, a1));
      const half = Math.asin(DISC.cutHalf / DISC.outer) / DEG;
      const notch = [polar(DISC.outer, 90 - half), polar(DISC.outer - DISC.cutDepth, 90 - half), polar(DISC.outer - DISC.cutDepth, 90 + half), polar(DISC.outer, 90 + half)];
      const area = { hole, opening, cut: notch }[highlight];
      if (area) el(g, 'path', { d: figurePath(area.map(P)), fill: COLOR.mark, 'fill-opacity': .18, stroke: 'none', 'data-part': 'parts-area' });
      let d = '';
      fig.parts.forEach((part, i) => {
        if (part !== highlight) return;
        const a = pts[i], b = pts[(i + 1) % pts.length];
        d += 'M ' + r3(a[0]) + ' ' + r3(a[1]) + ' L ' + r3(b[0]) + ' ' + r3(b[1]) + ' ';
      });
      el(g, 'path', { d: d.trim(), fill: 'none', stroke: '#ffffff', 'stroke-width': 10, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      el(g, 'path', { d: d.trim(), fill: 'none', stroke: COLOR.mark, 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-part': 'parts-mark', 'data-name': highlight });
    }
    // The axis the disc swings about.
    el(svg, 'circle', { cx, cy, r: 3, fill: COLOR.muted, 'data-part': 'parts-axis' });
    PARTS.forEach((part, i) => {
      const m = PART_MARKS[part], b = P(m.badge), on = part === highlight;
      if (m.to) {
        const to = P(m.to);
        el(svg, 'line', { x1: r3(b[0]), y1: r3(b[1]), x2: r3(to[0]), y2: r3(to[1]), stroke: on ? COLOR.mark : COLOR.text, 'stroke-width': 2, 'data-part': 'parts-leader' });
        el(svg, 'circle', { cx: r3(to[0]), cy: r3(to[1]), r: 3.2, fill: on ? COLOR.mark : COLOR.text });
      }
      badge(svg, b[0], b[1], 19, String(i + 1), { 'data-part': 'part-badge', 'data-name': part, 'data-on': String(on) }, on ? COLOR.mark : COLOR.text, on);
    });
  }

  // ---- 3. A disc swung by a depth of the edge of the key.
  function renderSwing(svg, state) {
    const en = state.lang === 'en', side = state.side === 'R' ? 'R' : 'L';
    const depth = Number.isInteger(state.depth) && state.depth >= 0 && state.depth <= core().MAX_DEPTH ? state.depth : 0;
    const angle = core().swingAngle(side, depth);
    const name = side === 'L' ? (en ? 'Left disc' : '左のディスク') : (en ? 'Right disc' : '右のディスク');
    reset(svg, 300, 300, en ? name + ', edge of the key cut to depth ' + depth : name + '（鍵の縁の深さ' + depth + '）',
      en ? 'The dashed outline is the disc where an uncut edge holds it. The arrow shows how far the cut has moved.' : '点線の輪郭は、削っていない縁で止まる位置のディスクです。矢印は切り欠きが動いた量です。');
    svg.setAttribute('data-side', side);
    svg.setAttribute('data-depth', depth);
    svg.setAttribute('data-angle', angle);
    const cx = 150, cy = 158, s = 10;
    const P = p => [cx + p[0] * s, cy - p[1] * s];
    el(svg, 'path', { d: figurePath(outline(side).points.map(P)), fill: 'none', stroke: COLOR.ghost, 'stroke-width': 1.6, 'stroke-dasharray': '5 4', 'data-part': 'swing-rest' });
    const colors = side === 'L' ? [COLOR.left, COLOR.leftEdge] : [COLOR.right, COLOR.rightEdge];
    el(svg, 'path', { d: figurePath(discFigure(side, angle).points.map(P)), fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'data-part': 'swing-disc', 'data-angle': angle });
    el(svg, 'circle', { cx, cy, r: 3, fill: COLOR.text });
    // Where the cut is with an uncut edge: straight up.
    const top = P([0, 13.6]);
    el(svg, 'line', { x1: cx, y1: cy, x2: r3(top[0]), y2: r3(top[1]), stroke: COLOR.muted, 'stroke-width': 1.6, 'stroke-dasharray': '4 4', 'data-part': 'swing-zero' });
    if (angle !== 0) {
      // An arc from straight up to where the cut is now, with its head.
      const r = 13, steps = Math.max(2, Math.round(Math.abs(angle) / 2)), arc = [];
      for (let i = 0; i <= steps; i += 1) arc.push(P(polar(r, 90 - angle * i / steps)));
      el(svg, 'polyline', { points: list(arc.slice(0, -1)), fill: 'none', stroke: COLOR.text, 'stroke-width': 3, 'stroke-linecap': 'round', 'data-part': 'swing-arc' });
      const end = 90 - angle, dir = Math.sign(angle);
      const tip = P(polar(r, end));
      const inner = P(polar(r - 1, end + dir * 7)), outer = P(polar(r + 1, end + dir * 7));
      el(svg, 'polygon', { points: list([tip, inner, outer]), fill: COLOR.text, 'data-part': 'swing-head' });
    }
  }

  root.RotaryDiscViews = Object.freeze({
    DISC, KEY, BAR, PARTS, PRESETS, STACK, STACK_START, PART_MARKS,
    outline, swing, area, plate, prism, discFigure, stackKey, stackDiscs,
    multiply, rotate, axisAngle, view, unit, turn, arcball, ballPoint, slerp, presetName, validQuaternion, same,
    renderDisc, renderStack, renderParts, renderSwing
  });
}(typeof globalThis === 'object' ? globalThis : this));
