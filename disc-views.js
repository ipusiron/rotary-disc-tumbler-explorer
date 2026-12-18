(function (root) {
  'use strict';

  // The drawings of the tab "How a disc works": one disc as a solid you can
  // turn, the disc from the front with the names of its parts, a left and a
  // right disc swung by the same depth, and four discs with spacers, the
  // pivot rods, the backup pin, and the locking bar below. The solids are
  // drawn without a library: each face is a polygon, turned and projected
  // here, and the faces are drawn into the SVG from the back to the front,
  // shaded by the way they face the light.
  const NS = 'http://www.w3.org/2000/svg';
  const PI = Math.PI, DEG = PI / 180, EPS = 1e-9;
  function core() { return root.RotaryCore; }

  // The colors of the key tab: left disc blue, right disc orange, locking
  // bar teal, key gold, spacers gray-blue, rods dark gray. The drawings sit
  // on white in both themes.
  const COLOR = Object.freeze({
    bg: '#ffffff', text: '#172e36', muted: '#4b6169', ghost: '#8fa3ab',
    left: '#4788c2', leftEdge: '#245578', right: '#e49a4b', rightEdge: '#81501d',
    key: '#e6be5b', keyEdge: '#6f5010', keyPale: '#f3e6bf', bar: '#13928c', barEdge: '#0a4f4c',
    spacer: '#b9c9d1', spacerEdge: '#6f8791', rod: '#5b6b73', wire: '#6b7a82', pinPale: '#c9d2d6', plugLine: '#9aaeb7',
    mark: '#c21d7d', good: '#087767', blocked: '#a94025'
  });
  const RGB = Object.freeze({ L: [71, 136, 194], R: [228, 154, 75], key: [230, 190, 91], bar: [19, 146, 140], spacer: [185, 201, 209], rod: [91, 107, 115] });

  // The disc, the key, and the bar are those of the core (the structure of
  // the real parts in the values of the teaching model); the drawings here
  // only project them.
  const DISC = root.RotaryCore.DISC, KEY = root.RotaryCore.KEY;
  // The names of the parts, in the order of their numbers.
  const PARTS = Object.freeze(['cut', 'mouth', 'push', 'head', 'spring', 'relief']);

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
  // toward the viewer (positive pitch shows the top, negative the bottom).
  function view(yaw, pitch) { return unit(multiply(axisAngle([1, 0, 0], pitch * DEG), axisAngle([0, 1, 0], yaw * DEG))); }
  // In model units the disc lies in x (right) and y (up); z runs along the
  // key, toward the entrance (the viewer of the front view).
  const PRESETS = Object.freeze({
    oblique: Object.freeze(view(-42, 30)),
    front: Object.freeze(view(0, 0)),
    side: Object.freeze(view(-76, 10))
  });
  // Look up from the side the bar turns toward, so it stays in view.
  const STACK_START = Object.freeze(view(58, -22));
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

  // ---- Plane figures.
  const polar = (r, deg) => [r * Math.cos(deg * DEG), r * Math.sin(deg * DEG)];
  // A circle as a polygon of this many sides about a center (counterclockwise).
  function circle(at, r, sides) { return Array.from({ length: sides }, (_, k) => [at[0] + r * Math.cos(2 * PI * k / sides), at[1] + r * Math.sin(2 * PI * k / sides)]); }
  function area(points) { return points.reduce((s, p, i) => { const q = points[(i + 1) % points.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2; }
  // The wire of the tumbler spring of a disc in a pose (model units): from
  // its hole in the head, up to the wall of the plug and along it.
  function springWire(pose) {
    const s = core().sign(pose.side), hole = pose.holes[1].at, from = s > 0 ? DISC.spring.from : 180 - DISC.spring.from, to = s > 0 ? DISC.spring.to : 180 - DISC.spring.to;
    const points = [hole];
    for (let i = 0; i <= 6; i += 1) points.push(polar(DISC.spring.radius, from + (to - from) * i / 6));
    return points;
  }

  // ---- Solids: lists of faces { points (3D), normal, rgb, part }.
  // A plate: the outline (counterclockwise) between z0 and z1, with holes
  // (figure.holes: { at, r, part }) through it. The walls of a hole are
  // built from its ring taken clockwise, so that the same rule gives them
  // normals that face into the hole: the far side of a hole shows through it.
  function plate(figure, z0, z1, rgb, capPart) {
    const walls = [];
    const wallsOf = (pts, parts) => {
      const n = pts.length;
      for (let i = 0; i < n; i += 1) {
        const a = pts[i], b = pts[(i + 1) % n];
        const normal = unit([b[1] - a[1], a[0] - b[0], 0]);
        walls.push({ points: [[a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], [a[0], a[1], z0]], normal, rgb, part: parts[i], wall: true });
      }
    };
    wallsOf(figure.points, figure.parts);
    const holes = (figure.holes || []).map(h => ({ points: (h.points || circle(h.at, h.r, 16)).slice().reverse(), part: h.part }));
    holes.forEach(h => wallsOf(h.points, h.points.map(() => h.part)));
    const cap = (z, sign) => ({ points: figure.points.map(p => [p[0], p[1], z]), holes: holes.map(h => h.points.map(p => [p[0], p[1], z])), normal: [0, 0, sign], rgb, part: capPart, outline: figure, cap: true });
    return { walls, caps: [cap(z1, 1), cap(z0, -1)] };
  }
  // A prism: a cross-section (counterclockwise) from z0 to z1.
  function prism(section, z0, z1, rgb, part) {
    return plate({ points: section, parts: section.map(() => part) }, z0, z1, rgb, part);
  }
  // One piece of a long part (the bar, a rod, the pin, the key) between z0
  // and z1: its walls, and a cap only where the part really ends (ends: the
  // z of its two ends). Where the next piece carries the part on, a cap
  // would only show as a seam across it.
  function piece(section, z0, z1, rgb, part, ends) {
    const solid = prism(section, z0, z1, rgb, part);
    solid.caps = solid.caps.filter(cap => (cap.normal[2] > 0 ? z1 === ends[1] : z0 === ends[0]));
    return solid;
  }
  // The faces of a step in the key at z, where its section changes from
  // one rectangle (before: toward -z) to another (after: toward +z): the
  // part of the wider one not covered by the narrower one, on each side,
  // facing the narrower one.
  function stepFaces(before, after, z, rgb, part) {
    const faces = [], t = KEY.thick;
    // The left side of a section is its vertex 0, the right side its vertex 1.
    [0, 1].forEach(side => {
      const a = before[side][0], b = after[side][0];
      if (Math.abs(a - b) < EPS) return;
      // The section that reaches further out on this side (on the left the
      // smaller x, on the right the larger) owns the step, which faces the other.
      const beforeWider = side === 0 ? a < b : a > b;
      const lo = Math.min(a, b), hi = Math.max(a, b);
      faces.push({ points: [[lo, -t, z], [hi, -t, z], [hi, t, z], [lo, t, z]], normal: [0, 0, beforeWider ? 1 : -1], rgb, part, cap: true });
    });
    return faces;
  }

  // ---- Projection and drawing.
  const LIGHT = unit([-.45, .62, .64]), HALF = unit([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);
  function shade(rgb, normal) {
    const d = Math.max(0, dot(normal, LIGHT)), s = Math.pow(Math.max(0, dot(normal, HALF)), 24) * .4;
    return 'rgb(' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v * (.52 + .55 * d) + 255 * s)))).join(',') + ')';
  }
  function darker(rgb) { return 'rgb(' + rgb.map(v => Math.round(v * .5)).join(',') + ')'; }
  const r3 = v => Number(v.toFixed(2)) + 0;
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
  const pathOf = (outer, holes) => [outer].concat(holes || []).map(ring => 'M ' + ring.map(p => r3(p[0]) + ' ' + r3(p[1])).join(' L ') + ' Z').join(' ');
  // One face, if it faces the viewer. Walls are drawn without a dark edge so
  // the curved edges read as one surface; caps get the edge color. A cap
  // with holes is a path (the holes left open by the even-odd rule). A
  // see-through solid (options.opacity) has its walls' strokes see-through
  // as well, so that no opaque mesh of edges shows.
  function face(parent, f, cam, options) {
    const normal = cam.normal(f.normal);
    if (normal[2] <= 1e-6) return null;
    const pts = f.points.map(cam.point), fill = shade(f.rgb, normal);
    const holed = f.cap && f.holes && f.holes.length;
    const attrs = { fill, 'stroke-linejoin': 'round', 'data-part': (f.cap ? 'cap-' : 'wall-') + f.part };
    if (holed) Object.assign(attrs, { d: pathOf(pts, f.holes.map(h => h.map(cam.point))), 'fill-rule': 'evenodd' });
    else attrs.points = list(pts);
    if (f.cap) Object.assign(attrs, { stroke: options.edge || darker(f.rgb), 'stroke-width': options.capStroke || 1.3 });
    else Object.assign(attrs, { stroke: fill, 'stroke-width': .7 });
    // The walls of one part outlined in a color (options.outline: { part, color, width }).
    if (!f.cap && options.outline && f.part === options.outline.part) Object.assign(attrs, { stroke: options.outline.color, 'stroke-width': options.outline.width });
    if (options.highlight && f.part !== options.highlight) attrs.opacity = .3;
    if (options.opacity !== undefined) {
      attrs['fill-opacity'] = options.opacity;
      if (!f.cap) attrs['stroke-opacity'] = options.opacity;
    }
    const node = el(parent, holed ? 'path' : 'polygon', attrs);
    // A soft sheen across a cap, as on a sheet of metal.
    if (f.cap && options.sheen) {
      const gloss = { fill: options.sheen, stroke: 'none', 'pointer-events': 'none', opacity: attrs.opacity === undefined ? 1 : attrs.opacity, 'data-part': 'sheen' };
      if (holed) Object.assign(gloss, { d: attrs.d, 'fill-rule': 'evenodd' }); else gloss.points = attrs.points;
      el(parent, holed ? 'path' : 'polygon', gloss);
    }
    return node;
  }
  // The two lips enclose a single rim, including the relief and push face.
  // Fill the space up to the opening, but never draw a line across it.
  function partPath(fig, part, project) {
    const points = fig.points, parts = fig.parts;
    if (part === 'mouth') {
      const rim = points.slice(parts.indexOf('mouth'), parts.lastIndexOf('mouth') + 2);
      return 'M ' + rim.map(project).map(p => r3(p[0]) + ' ' + r3(p[1])).join(' L ');
    }
    let d = '';
    parts.forEach((name, i) => {
      if (name !== part) return;
      const a = project(points[i]), b = project(points[(i + 1) % points.length]);
      d += 'M ' + r3(a[0]) + ' ' + r3(a[1]) + ' L ' + r3(b[0]) + ' ' + r3(b[1]) + ' ';
    });
    return d;
  }
  // The sides of a cap that belong to one part (and the rim of a hole of
  // that part), drawn over it in a color (the mark of a chosen part when
  // none is given), named name (mark-part when none is given).
  function partLines(parent, f, cam, part, width, color, name) {
    const fig = f.outline, z = f.points[0][2];
    const seg = (a, b) => 'M ' + r3(a[0]) + ' ' + r3(a[1]) + ' L ' + r3(b[0]) + ' ' + r3(b[1]) + ' ';
    let d = partPath(fig, part, p => cam.point([...p, z]));
    (f.holes || []).forEach((ring, k) => {
      if (fig.holes[k].part !== part) return;
      ring.forEach((p, i) => { d += seg(cam.point(p), cam.point(ring[(i + 1) % ring.length])); });
    });
    if (d) el(parent, 'path', { d: d.trim(), fill: 'none', stroke: color || COLOR.mark, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-part': name || 'mark-' + part });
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
      if (options.outline) partLines(parent, cap, cam, options.outline.part, options.outline.width + .5, options.outline.color, 'outline-' + options.outline.part);
    }
  }
  function badge(parent, x, y, radius, label, attrs, ring, filled) {
    const g = el(parent, 'g', Object.assign({ 'pointer-events': 'none' }, attrs || {}));
    el(g, 'circle', { cx: r3(x), cy: r3(y), r: radius, fill: filled ? ring : COLOR.bg, stroke: ring || COLOR.text, 'stroke-width': 2.5 });
    el(g, 'text', { x: r3(x), y: r3(y + radius * .36), 'text-anchor': 'middle', 'font-size': r3(radius * 1.05), 'font-weight': 700, fill: filled ? '#ffffff' : COLOR.text }, label);
    return g;
  }
  // A wire (a polyline in the model) drawn through the camera.
  function wire(parent, points, cam, attrs) {
    return el(parent, 'polyline', Object.assign({ points: list(points.map(p => cam.point(p))), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, attrs));
  }

  // At a shallow angle the projected hole is narrower than its outline.
  // Keep the plate to scale and show the same two holes from the front.
  function pivotDetail(svg, cam, pose, en) {
    if (Math.abs(cam.toward([0,0,1])) > .45) return;
    const xs = pose.points.concat(springWire({...pose,side:'L'}))
      .flatMap(p => [-1,1].map(sign => cam.point([...p,sign*DISC.thick/2])[0]));
    const right = Math.max(...xs) < 224;
    if (!right && Math.min(...xs) < 136) return;
    const pivot = pose.holes.find(h => h.part==='head');
    const [px,py] = cam.point([...pivot.at,0]);
    const x = right ? 234 : 8, y = Math.max(8, Math.min(198,py-58));
    const g = el(svg, 'g', {'data-part':'pivot-detail','pointer-events':'none'});
    el(g,'line',{x1:r3(px),y1:r3(py),x2:x+(right?0:118),y2:r3(y+58),
      stroke:COLOR.mark,'stroke-width':2,'stroke-dasharray':'5 3'});
    el(g,'rect',{x,y:r3(y),width:118,height:94,rx:10,fill:COLOR.bg,stroke:COLOR.ghost,'stroke-width':1.5});
    el(g,'text',{x:x+59,y:r3(y+21),'font-size':16,'font-weight':700,'text-anchor':'middle',fill:COLOR.text},
      en?'Front detail':'正面・拡大');
    const id = 'pivot-crop-' + sequence;
    const clip = el(el(g,'defs',{}),'clipPath',{id});
    el(clip,'rect',{x:x+6,y:r3(y+26),width:106,height:61,rx:5});
    const crop = el(g,'g',{'clip-path':'url(#'+id+')'});
    const zoom = 18;
    const project = ([u,v]) => [x+85+(u-pivot.at[0])*zoom, y+59-(v-pivot.at[1])*zoom];
    el(crop,'polygon',{points:list(pose.points.map(project)),fill:'#c3d9eb',stroke:COLOR.leftEdge,'stroke-width':2});
    for (const hole of pose.holes) {
      const [cx,cy] = project(hole.at);
      el(crop,'circle',{cx:r3(cx),cy:r3(cy),r:r3(hole.r*zoom),fill:COLOR.bg,
        stroke:hole===pivot?COLOR.mark:COLOR.leftEdge,'stroke-width':hole===pivot?4:2,
        'data-part':'detail-'+hole.part});
    }
    el(crop,'polyline',{points:list(springWire({...pose,side:'L'}).map(project)),
      fill:'none',stroke:COLOR.wire,'stroke-linecap':'round','stroke-width':3});
  }

  // ---- 1. One disc in your hand: a left disc of step 2 (disc 1 of the
  // key tab), with its holes and its tumbler spring.
  function renderDisc(svg, state) {
    const en = state.lang === 'en', q = validQuaternion(state.q) ? unit(state.q) : PRESETS.oblique.slice();
    const highlight = PARTS.includes(state.highlight) ? state.highlight : null;
    reset(svg, 360, 300, en ? 'One disc, as a solid you can turn' : '手に取ったディスク1枚の立体',
      en ? 'A thin C-shaped plate, open to the side. Its head has two holes, and the cut is a notch in the outer edge of its lower arm. A wire, the tumbler spring, comes out of the head.' : '横に口が開いたC字の薄い板です。頭に穴が2つあり、下の腕の外側に切り欠きがあります。頭からタンブラーバネの針金が出ています。');
    svg.setAttribute('data-view', presetName(q));
    svg.setAttribute('data-q', q.map(v => v.toFixed(4)).join(','));
    svg.setAttribute('data-highlight', highlight || '');
    const cam = camera(q, 180, 152, 11.2);
    const pose = core().discPose('L', 2, 0), t = DISC.thick / 2;
    const solid = plate(pose, -t, t, RGB.L, 'face');
    const g = el(svg, 'g', { 'data-part': 'disc-solid', 'data-side': 'L' });
    drawPlate(g, solid, cam, { highlight, edge: COLOR.leftEdge, markWidth: 4.5, sheen: sheen(svg) });
    // The tumbler spring, in the middle plane of the plate.
    const on = highlight === 'spring';
    wire(g, springWire(Object.assign({ side: 'L' }, pose)).map(p => [p[0], p[1], 0]), cam, { stroke: on ? COLOR.mark : COLOR.wire, 'stroke-width': on ? 4.5 : 2.2, opacity: highlight && !on ? .3 : 1, 'data-part': 'spring-wire' });
    if (highlight==='head') pivotDetail(svg,cam,pose,en);
  }

  // ---- 4. Four discs with spacers, the pivot rods, the backup pin, and
  // the locking bar below. Discs 1 to 4 of the lock of the key tab (left,
  // right, right, left), on key B (fit) or on key B with place 3 one step
  // higher (wrong: disc 3 is one step off). Disc 1 is at the entrance.
  const STACK = Object.freeze({
    z: Object.freeze([9, 3, -3, -9]), wrong: 2, spacers: Object.freeze([6, 0, -6]),
    // Along the key: the bar, the rods, and the pin run from bar[0] to bar[1]; the key from its tip to the bow.
    bar: Object.freeze([-11.5, 11.5]), tip: -12.5, blade: 14, bow: 17
  });
  // How much of what lies behind them the spacers and the bar let through:
  // the spacers are faint, so the discs behind them keep their colors; the
  // bar is half see-through, so the cuts over it show. The cuts are outlined
  // in the color that marks a part in the drawings above (the cut is part 1).
  const SPACER_OPACITY = .35, BAR_OPACITY = .5;
  const CUT_OUTLINE = Object.freeze({ part: 'cut', color: COLOR.mark, width: 1.6 });
  function stackKey(name) {
    if (name !== 'fit' && name !== 'wrong') throw new RangeError('The key must be fit or wrong.');
    const c = core(), right = c.KEYS.B.right.slice();
    if (name === 'wrong') right[STACK.wrong] -= 1;
    return { left: c.KEYS.B.left.slice(), right };
  }
  // Only these four discs can obstruct the bar in this drawing.
  function stackLimit(name, discs = stackDiscs(name)) {
    const c = core();
    const stop = c.stopAngle({ bar: true, discs, allAligned: discs.every(d => d.aligned) });
    return stop ? stop.angle : c.TURN;
  }
  function stackDiscs(name) {
    const key = stackKey(name), model = core().sample(key, 1);
    return STACK.z.map((z, i) => {
      const d = model.discs[i];
      return { index: i + 1, side: d.side, step: d.step, depth: d.depth, offset: d.offset, angle: d.angle, pose: d.pose, aligned: d.aligned, under: d.under, z };
    });
  }
  function keySection(left, right) {
    const xl = -(KEY.half - left * KEY.step), xr = KEY.half - right * KEY.step;
    return [[xl, -KEY.thick], [xr, -KEY.thick], [xr, KEY.thick], [xl, KEY.thick]];
  }
  // Schematic clearances in a stationary spacer. The bar enters through
  // the rim. The other passages are closed loops in the face of the plate.
  function stackSpacer() {
    const c = core(), radius = DISC.spacer.radius;
    const points = circle([0, 0], radius, 24);
    const side = c.BAR_HALF + .3, bottom = -Math.sqrt(radius * radius - side * side);
    const top = Math.max(...c.barSection(1).map(p=>p[1])) + .35;
    points.splice(18, 1, [-side, bottom], [-side, top], [side, top], [side, bottom]);
    const holes = ['L','R'].map(hand => ({at:c.pivotOf(hand), r:DISC.rod + .28, part:'spacer-axle'}));
    holes.push({at:DISC.pin.at, r:DISC.pin.r + .22, part:'spacer-pin'});
    const half = KEY.half + .35, height = KEY.thick + .33;
    holes.push({points:[[-half,-height],[half,-height],[half,height],[-half,height]], part:'spacer-key'});
    return {points, parts:points.map(()=>'spacer'), holes};
  }
  // Cutaway for the four-disc illustration only. Trace the upper shoulder
  // in the disc's local frame so the opening turns with the plate. Neither
  // the core silhouette nor the contact and alignment calculations change.
  function stackCutaway(side, step, depth) {
    const c = core(), pose = c.discPose(side,step,depth);
    const outline = c.discPose(side,step,0).points;
    const [x,y] = c.pivotOf(side === 'L' ? 'R' : 'L');
    const r = DISC.rod + .36;
    const at = outline.findIndex(([u,v])=>Math.abs(u-x)<r && v>y);
    if(at<0) return pose;
    const count = outline.length;
    const shoulder = (u,neighbor) => {
      const [a,b]=outline[at], [d,e]=outline[(at+neighbor+count)%count];
      return [u,b+(e-b)*(u-a)/(d-a)];
    };
    const arc = Array.from({length:9},(_,i)=>[x+r*Math.cos(i*PI/8),y-r*Math.sin(i*PI/8)]);
    const rim = [shoulder(x+r,-1),...arc,shoulder(x-r,1)];
    const points = rim.map(p=>c.rotateAbout(p,pose.pivot,pose.angle));
    const parts = rim.map(()=> 'shaft-clearance');
    parts[parts.length-1] = pose.parts[at];
    pose.points.splice(at,1,...points);
    return {...pose,parts:[...pose.parts.slice(0,at), ...parts, ...pose.parts.slice(at+1)]};
  }
  // Join flat contacts with slopes. Each face is a planar quadrilateral.
  function bladeSlab(a, b, z0, z1) {
    const solid = piece(a, z0, z1, RGB.key, 'key', [STACK.tip, STACK.bow]);
    solid.walls.forEach((wall, i) => {
      const j = (i+1)%4;
      wall.points[0] = [...b[i], z1];
      wall.points[1] = [...b[j], z1];
      const dx = a[j][0]-a[i][0], dy = a[j][1]-a[i][1];
      wall.normal = unit([dy,-dx,-dy*(b[i][0]-a[i][0])/(z1-z0)]);
    });
    return solid;
  }
  // Point at the edge facing the labels. Clip to a strip along the
  // projected disc so that even an open C gets a tip close to its own
  // number. In an edge-on view the entire rim fits inside this strip.
  function rimPoint(rim,center,nx,ny,limit) {
    const along = p => (p[0]-center[0])*ny-(p[1]-center[1])*nx;
    const toward = p => p[0]*nx+p[1]*ny;
    let best = null;
    const consider = p => { if (!best || toward(p)>toward(best)) best = p; };
    let a = rim[rim.length-1], u = along(a);
    for (const b of rim) {
      const v = along(b);
      if (Math.abs(v)<=limit) consider(b);
      for (const edge of [-limit,limit]) {
        if ((v-edge)*(u-edge) >= 0) continue;
        const t = (edge-u)/(v-u);
        consider([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
      }
      a = b;
      u = v;
    }
    return best || rim[0];
  }

  // Keep the index outside the swept silhouette. Looking down the
  // shaft, the nearer discs obscure the others. Show depth order instead.
  function stackIndex(svg,cam,discs,rims,scale,axis,blocked,en) {
    const [x,y,z] = axis, row = -23;
    const end = Math.hypot(x,y) < .72;
    const middle = end ? (z>0 ? 270 : 210) : 240;
    const vertical = !end && Math.abs(y)>Math.abs(x);
    const direction = end ? (z>0 ? -1 : 1) : Math.sign(vertical ? -y : x);
    const pitch = end ? 48 : Math.max(48,6*scale*Math.abs(vertical?y:x));
    const mode = end ? 'depth' : vertical ? 'vertical' : 'horizontal';
    const rail = el(svg,'g',{'data-part':'stack-index','data-order':mode,'pointer-events':'none'});
    const title = (part,words,cx,cy,anchor='middle') => {
      const t = el(rail,'text',{x:r3(cx),y:r3(cy+7),'data-part':part,
        'font-size':21,'font-weight':700,fill:COLOR.text,'text-anchor':anchor});
      t.textContent=words;
    };
    const entry = en?'Entry':'入口';
    if (end) {
      title(z>0?'stack-entry':'stack-near',z>0?(en?'Entry (near)':'入口・手前'):(en?'Near':'手前'),middle-104,row,'end');
      title(z>0?'stack-far':'stack-entry',z>0?(en?'Far':'奥'):(en?'Entry (far)':'入口・奥'),middle+104,row,'start');
    }
    discs.forEach((d,i)=>{
      const offset = (2.5-d.index)*pitch*direction;
      const cx = vertical ? 37 : middle+offset;
      const cy = vertical ? 170+offset : row;
      const hit = blocked && !d.aligned;
      const ink = !d.aligned?COLOR.blocked:d.side==='L'?COLOR.leftEdge:COLOR.rightEdge;
      if (!end) {
        const center = cam.point([0,0,d.z]);
        const len = Math.hypot(x,y);
        const nx = (vertical ? -Math.abs(y) : -y*Math.sign(x))/len;
        const ny = (vertical ? -x*Math.sign(y) : -Math.abs(x))/len;
        const [tx,ty] = rimPoint(rims[i],center,nx,ny,2*scale*len);
        const attrs = {x1:r3(cx),y1:r3(cy),x2:r3(tx),y2:r3(ty),'stroke-linecap':'round'};
        el(rail,'line',{...attrs,stroke:COLOR.bg,'stroke-width':4});
        el(rail,'line',{...attrs,stroke:ink,'stroke-width':1.8,'data-part':'stack-guide'});
        el(rail,'circle',{cx:r3(tx),cy:r3(ty),r:3.6,fill:ink,stroke:COLOR.bg,'stroke-width':1.3});
        if(d.index===1){
          if(vertical) title('stack-entry',entry,cx,cy+direction*43);
          else title('stack-entry',entry,cx+direction*30,cy,direction<0?'end':'start');
        }
      }
      const number=badge(rail,cx,cy,20,String(d.index),{'data-part':'stack-number','data-disc':d.index},ink,hit);
      if (!d.aligned && !hit) el(number,'circle',{cx:r3(cx),cy:r3(cy),r:16,fill:'none',
        stroke:ink,'stroke-width':2,'data-part':'misaligned-number'});
    });
  }

  function renderStack(svg, state) {
    const c = core(), en = state.lang === 'en', name = state.key === 'wrong' ? 'wrong' : 'fit';
    const q = validQuaternion(state.q) ? unit(state.q) : STACK_START.slice();
    const discs = stackDiscs(name), key = stackKey(name), t = DISC.thick / 2, ts = DISC.spacer.thick / 2;
    const limit = stackLimit(name, discs);
    const angle = Number.isFinite(state.angle) ? Math.max(0, Math.min(state.angle, limit)) : 0;
    const drop = c.barDrop(angle), blocked = name === 'wrong' && angle === limit;
    reset(svg, 480, 340, en ? 'Four discs, key and locking bar' : '鍵を通した4枚のディスクとロッキングバー',
      blocked ? (en ? 'The bar has stopped against disc 3.' : 'バーが3番のディスクに当たって止まりました。') :
      name === 'wrong' ? (en ? 'The cut on disc 3 is out of line with the locking bar.' : '3番のディスクの切り欠きがバーからずれています。') :
      drop === 1 ? (en ? 'The bar is inside all four cuts.' : 'バーが4枚の切り欠きに入っています。') :
        (en ? 'All four cuts line up with the locking bar.' : '4枚の切り欠きがロッキングバーとそろっています。'));
    // The index has its own margin. Leave the original camera and the
    // center of rotation unchanged, including in the head-on view.
    svg.setAttribute('viewBox','0 -48 480 388');
    svg.setAttribute('data-key', name);
    svg.setAttribute('data-view', same(q, STACK_START) ? 'start' : 'custom');
    svg.setAttribute('data-angle', angle);
    // Turn clockwise about the key's own axis before applying the user's view.
    // Leave a row above the mechanism for numbers and an unobstructed
    // margin below the teeth, including the mark for the mismatched disc.
    const axis = rotate([0,0,1],q);
    const zY = Math.abs(axis[1]), radialY = Math.sqrt(Math.max(0,1-zY*zY));
    const extent = Math.max(STACK.bow*zY + Math.hypot(5,KEY.thick)*radialY,
      STACK.bar[1]*zY + (c.DISC_BOTTOM+c.BAR_GAP+c.BAR_SIZE)*radialY);
    const scale = Math.min(10.2,166/extent);
    const cam = camera(multiply(q, axisAngle([0, 0, 1], -angle * DEG)), 238, 170, scale);
    // The pieces along the key, cut where anything begins or ends, so that
    // the pieces never overlap along the key: then the slab nearer the viewer
    // is drawn later. The key, the rods, and the pin go between the walls
    // and the cap of a plate (they pass through it). The bar lies below
    // everything, so it is one piece, drawn before all the slabs, or after
    // them when the viewer is below (then everything shows through it).
    const cuts = new Set([STACK.tip, STACK.blade, STACK.bow, STACK.bar[0], STACK.bar[1]]);
    STACK.z.forEach(z => { cuts.add(z - t); cuts.add(z + t); });
    STACK.spacers.forEach(z => { cuts.add(z - ts); cuts.add(z + ts); });
    const bounds = [...cuts].sort((a, b) => a - b);
    const slabs = bounds.slice(1).map((z1, i) => ({ z0: bounds[i], z1, mid: (bounds[i] + z1) / 2 }));
    const fromAbove = cam.toward([0, 1, 0]) > 0, fromBelow = cam.toward([0, -1, 0]) > 0;
    const toward = cam.toward([0, 0, 1]) > 0;
    const order = toward ? slabs : slabs.slice().reverse();
    const barSection = c.barSection(drop);
    const gloss = sheen(svg);
    const scene = el(svg, 'g', { 'data-part': 'stack-scene' });
    const along = (slab, span) => slab.mid >= span[0] && slab.mid <= span[1];
    // Keep the original depths across the thickness of each disc.
    const contacts = [{z:STACK.tip, section:keySection(0,0)}];
    for(let i=STACK.z.length-1;i>=0;i--){
      const section=keySection(key.left[i],key.right[i]);
      contacts.push({z:STACK.z[i]-t,section},{z:STACK.z[i]+t,section});
    }
    contacts.push({z:STACK.blade,section:keySection(0,0)});
    const bladeAt = z => {
      const hi = contacts.findIndex(p=>p.z>=z);
      if(hi===0) return contacts[0].section;
      const a=contacts[hi-1], b=contacts[hi], ratio=(z-a.z)/(b.z-a.z);
      return a.section.map(([x,y],i)=>[x+(b.section[i][0]-x)*ratio,y]);
    };
    const bow=[[-5,-KEY.thick],[5,-KEY.thick],[5,KEY.thick],[-5,KEY.thick]];
    const spacer=stackSpacer();
    // The bar is see-through (BAR_OPACITY), so that the cuts of the discs
    // over it, and the lower edge of a disc that is off, show through it;
    // the cut of each disc is outlined (CUT_OUTLINE) so that the row of cuts
    // over the bar, or the one that is off, is easy to find.
    const drawBar = () => {
      const g = el(scene, 'g', { 'data-part': 'stack-bar', 'data-drop': drop });
      drawPlate(g, prism(barSection, STACK.bar[0], STACK.bar[1], RGB.bar, 'bar'), cam, { edge: COLOR.barEdge, capStroke: 1, opacity: BAR_OPACITY });
    };
    if (!fromBelow) drawBar();
    const rims = [];
    for (const slab of order) {
      const discIndex = STACK.z.findIndex(z => Math.abs(z - slab.mid) < t);
      const spacerIndex = STACK.spacers.findIndex(z => Math.abs(z - slab.mid) < ts);
      const keyPiece = parent => {
        if (slab.mid < STACK.tip || slab.mid > STACK.bow) return;
        const grip = slab.mid > STACK.blade;
        const start = grip ? bow : bladeAt(slab.z0), end = grip ? bow : bladeAt(slab.z1);
        const g = el(parent || scene, 'g', { 'data-part': 'stack-key' });
        const options = { edge: COLOR.keyEdge, capStroke: 1 };
        drawPlate(g, bladeSlab(start, end, slab.z0, slab.z1), cam, options);
        if (slab.z0 === STACK.blade) {
          stepFaces(keySection(0,0), bow, STACK.blade, RGB.key, 'key').forEach(f=>face(g,f,cam,options));
        }
      };
      const rodPieces = parent => {
        if (!along(slab, STACK.bar)) return;
        for (const side of ['L', 'R']) {
          const g = el(parent || scene, 'g', { 'data-part': 'stack-rod', 'data-rod': side });
          drawPlate(g, piece(circle(c.pivotOf(side), DISC.rod, 8), slab.z0, slab.z1, RGB.rod, 'rod', STACK.bar), cam, { edge: darker(RGB.rod), capStroke: .8 });
        }
      };
      const pinPiece = parent => {
        if (!along(slab, STACK.bar)) return;
        const g = el(parent || scene, 'g', { 'data-part': 'stack-pin' });
        drawPlate(g, piece(circle(DISC.pin.at, DISC.pin.r, 8), slab.z0, slab.z1, RGB.rod, 'pin', STACK.bar), cam, { edge: darker(RGB.rod), capStroke: .8 });
      };
      // Inside a plate, or in the open: what is higher is nearer when seen from above.
      const through = parent => { if (fromAbove) { pinPiece(parent); keyPiece(parent); rodPieces(parent); } else { rodPieces(parent); keyPiece(parent); pinPiece(parent); } };
      if (discIndex >= 0) {
        const d = discs[discIndex];
        const g = el(scene, 'g', { 'data-part': 'stack-disc', 'data-disc': d.index, 'data-side': d.side, 'data-angle': r3(d.angle), 'data-pose': r3(d.pose), 'data-aligned': String(d.aligned) });
        const pose = stackCutaway(d.side, d.step, d.depth);
        rims[discIndex] = pose.points.map(([x,y])=>cam.point([x,y,d.z]));
        drawPlate(g, plate(pose, slab.z0, slab.z1, RGB[d.side], 'face'), cam, { edge: d.side === 'L' ? COLOR.leftEdge : COLOR.rightEdge, capStroke: 1.1, sheen: gloss, outline: CUT_OUTLINE }, () => through(g));
      } else if (spacerIndex >= 0) {
        const g = el(scene, 'g', { 'data-part': 'stack-spacer', 'data-spacer': spacerIndex + 1 });
        drawPlate(g, plate(spacer, slab.z0, slab.z1, RGB.spacer, 'spacer'), cam, { edge: COLOR.spacerEdge, capStroke: .9, opacity: SPACER_OPACITY }, () => through(g));
      } else through();
    }
    if (fromBelow) drawBar();
    stackIndex(svg,cam,discs,rims,scale,axis,blocked,en);
    discs.filter(d => !d.aligned).forEach(d => {
      if (blocked) {
        const contact = cam.point([0, -c.DISC_BOTTOM, d.z + (toward ? t : -t)]);
        const ring = el(svg, 'g', { 'data-part': 'stack-contact', 'data-disc': d.index });
        for (const [stroke, width] of [['#ffffff', 5], [COLOR.blocked, 2.6]]) {
          el(ring, 'circle', { cx: r3(contact[0]), cy: r3(contact[1]), r: 10, fill: 'none', stroke, 'stroke-width': width });
        }
        return;
      }
      const p = cam.point([0, -15, d.z]);
      // Point at the actual cut on the near face, leaving its outline visible.
      const cut = cam.point([...c.cutCenter(d.side,d.step,d.depth),d.z+(toward?t:-t)]);
      const length = Math.hypot(cut[0]-p[0],cut[1]-p[1]);
      if (length > 24) {
        const guide = el(svg,'g',{'data-part':'cut-guide','data-disc':d.index,'pointer-events':'none'});
        const end = cut.map((v,i)=>r3(v+(p[i]-v)*7/length));
        for (const [stroke,width] of [[COLOR.bg,5],[COLOR.blocked,2.5]]) {
          el(guide,'line',{x1:r3(p[0]),y1:r3(p[1]),x2:end[0],y2:end[1],stroke,
            'stroke-width':width,'stroke-linecap':'round'});
        }
      }
      const g = el(svg, 'g', { 'data-part': 'stack-blocked', 'data-disc': d.index, 'pointer-events': 'none' });
      el(g, 'circle', { cx: r3(p[0]), cy: r3(p[1]), r: 13, fill: COLOR.blocked, stroke: '#ffffff', 'stroke-width': 2.2 });
      const a = 5.6;
      el(g, 'path', { d: `M ${r3(p[0] - a)} ${r3(p[1] - a)} L ${r3(p[0] + a)} ${r3(p[1] + a)} M ${r3(p[0] - a)} ${r3(p[1] + a)} L ${r3(p[0] + a)} ${r3(p[1] - a)}`, stroke: '#ffffff', 'stroke-width': 2.6, 'stroke-linecap': 'round' });
    });
  }

  // ---- Plane drawings of the disc seen from the front.
  function figurePath(points) { return 'M ' + points.map(p => r3(p[0]) + ' ' + r3(p[1])).join(' L ') + ' Z'; }
  // The disc with its two holes, as one path (even-odd).
  function discPath(pose, P) { return pathOf(pose.points.map(P), pose.holes.map(h => circle(h.at, h.r, 24).map(P))); }
  // ---- 2. The parts of a disc, numbered 1 to 6.
  // Where each number sits and the point of the part it marks (model units,
  // y up); the mouth carries its number inside it.
  const PART_MARKS = Object.freeze({
    cut: Object.freeze({ badge: [-4.5, -11.8], to: root.RotaryCore.cutCenter('L', 2, 0) }),
    mouth: Object.freeze({ badge: [6.0, 2.8], to: null }),
    push: Object.freeze({ badge: [-13.4, 0], to: [-4.42, 0] }),
    head: Object.freeze({ badge: [3.4, 13.0], to: [3.4, 8.8] }),
    spring: Object.freeze({ badge: [-12.5, 8.0], to: polar(DISC.spring.radius, (DISC.spring.from + DISC.spring.to) / 2).map(v => Number(v.toFixed(3))) }),
    relief: Object.freeze({ badge: [4.6, -2.6], to: [0.6, -5.05] })
  });
  function renderParts(svg, state) {
    const c = core(), en = state.lang === 'en', highlight = PARTS.includes(state.highlight) ? state.highlight : null;
    reset(svg, 400, 350, en ? 'The parts of a disc' : 'ディスクの部分の名前',
      en ? 'A left disc from the front, in the plug: 1 the cut, 2 the mouth of the C, 3 the face the key pushes, 4 the head and the pivot hole, 5 the tumbler spring, 6 the relief for the backup pin.' : '左のディスクを正面から見た図です。1切り欠き、2C字の口、3鍵が押す面、4頭と回転軸の穴、5タンブラーバネ、6バックアップピンの逃げ。');
    svg.setAttribute('data-highlight', highlight || '');
    const cx = 200, cy = 184, s = 12;
    const P = p => [cx + p[0] * s, cy - p[1] * s];
    const pose = c.discPose('L', 2, 0);
    // Around the disc, faintly: the wall of the plug, the key cut across, and the backup pin.
    el(svg, 'circle', { cx, cy, r: c.PLUG_RADIUS * s, fill: 'none', stroke: COLOR.plugLine, 'stroke-width': 1, 'stroke-dasharray': '4 4', 'data-part': 'parts-plug' });
    el(svg, 'rect', { x: r3(cx - KEY.half * s), y: r3(cy - KEY.thick * s), width: r3(2 * KEY.half * s), height: r3(2 * KEY.thick * s), fill: COLOR.keyPale, stroke: COLOR.keyEdge, 'stroke-width': .8, 'stroke-dasharray': '3 3', 'data-part': 'parts-key' });
    el(svg, 'circle', { cx: r3(P(DISC.pin.at)[0]), cy: r3(P(DISC.pin.at)[1]), r: r3(DISC.pin.r * s), fill: COLOR.pinPale, stroke: COLOR.rod, 'stroke-width': .8, 'data-part': 'parts-pin' });
    const g = el(svg, 'g', { 'data-part': 'parts-disc' });
    el(g, 'path', { d: discPath(pose, P), 'fill-rule': 'evenodd', fill: COLOR.left, 'fill-opacity': highlight ? .32 : 1, stroke: COLOR.leftEdge, 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'data-part': 'parts-outline' });
    // The tumbler spring from its hole along the wall.
    const spring = springWire(Object.assign({ side: 'L' }, pose)).map(P);
    el(g, 'polyline', { points: list(spring), fill: 'none', stroke: highlight === 'spring' ? COLOR.mark : COLOR.wire, 'stroke-width': highlight === 'spring' ? 5 : 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: highlight && highlight !== 'spring' ? .35 : 1, 'data-part': 'parts-spring' });
    if (highlight) {
      // A pale fill for the space a part is about, then its sides.
      const cutIndex = pose.parts.indexOf('cut');
      const areas = {
        cut: pose.points.slice(cutIndex, cutIndex + 4),
        // The relief: the scoop and the pin it clears.
        relief: [[-1.87, -4.59], [0, -5.1], [2.04, -4.59], [0, DISC.pin.at[1] - DISC.pin.r]]
      };
      let d = partPath(pose, highlight, P);
      const areaPath = highlight === 'mouth' ? d : areas[highlight] && figurePath(areas[highlight].map(P));
      if (areaPath) el(g, 'path', { d: areaPath, fill: COLOR.mark, 'fill-opacity': .18, stroke: 'none', 'data-part': 'parts-area' });
      pose.holes.forEach(h => {
        if (h.part !== highlight) return;
        const ring = circle(h.at, h.r, 24).map(P);
        d += 'M ' + ring.map(p => r3(p[0]) + ' ' + r3(p[1])).join(' L ') + ' Z ';
      });
      if (d) {
        el(g, 'path', { d: d.trim(), fill: 'none', stroke: '#ffffff', 'stroke-width': 10, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
        el(g, 'path', { d: d.trim(), fill: 'none', stroke: COLOR.mark, 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-part': 'parts-mark', 'data-name': highlight });
      } else if (highlight === 'spring') el(g, 'polyline', { points: list(spring), fill: 'none', stroke: COLOR.mark, 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-part': 'parts-mark', 'data-name': highlight });
    }
    // The pivot the disc swings about.
    const axis = P(DISC.pivot);
    el(svg, 'circle', { cx: r3(axis[0]), cy: r3(axis[1]), r: 3, fill: COLOR.muted, 'data-part': 'parts-axis' });
    PARTS.forEach((part, i) => {
      const m = PART_MARKS[part], b = P(m.badge), on = part === highlight;
      if (m.to) {
        const to = P(m.to);
        // Keep the two dark leader dots clear of the selected rim.
        if (highlight === 'mouth') {
          if (part === 'push') to[0] -= 10;
          if (part === 'relief') to[1] -= 10;
        }
        el(svg, 'line', { x1: r3(b[0]), y1: r3(b[1]), x2: r3(to[0]), y2: r3(to[1]), stroke: on ? COLOR.mark : COLOR.text, 'stroke-width': 2, 'data-part': 'parts-leader' });
        el(svg, 'circle', { cx: r3(to[0]), cy: r3(to[1]), r: 3.2, fill: on ? COLOR.mark : COLOR.text });
      }
      badge(svg, b[0], b[1], 19, String(i + 1), { 'data-part': 'part-badge', 'data-name': part, 'data-on': String(on) }, on ? COLOR.mark : COLOR.text, on);
    });
  }

  // ---- 3. A step 0 disc, pushed by the key or returned by its spring.
  function renderSwing(svg, state) {
    const c = core(), en = state.lang === 'en', side = state.side === 'R' ? 'R' : 'L';
    const depth = Number.isInteger(state.depth) && state.depth >= 0 && state.depth <= c.MAX_DEPTH ? state.depth : 0;
    const withdrawn = Boolean(state.withdrawn);
    const angle = c.swingAngle(side, depth) * (withdrawn ? -1 : 1);
    const name = side === 'L' ? (en ? 'Left disc' : '左のディスク') : (en ? 'Right disc' : '右のディスク');
    const action = withdrawn ? (en ? 'spring return' : 'バネで戻る') : (en ? 'key insertion' : '鍵が押す');
    const direction = angle > 0 ? (en ? 'right' : '右') : (en ? 'left' : '左');
    reset(svg, 300, 300, en ? name + ', ' + action + ', depth ' + depth : name + '（' + action + '、深さ' + depth + '）',
      en ? 'From the dashed outline, the back swings ' + direction + ' around the pivot at the top.' : '点線の位置から、頭の回転軸を中心に背が' + direction + 'へ振れます。');
    svg.setAttribute('data-withdrawn', String(withdrawn));
    svg.setAttribute('data-side', side);
    svg.setAttribute('data-depth', depth);
    svg.setAttribute('data-angle', angle);
    const cx = 150, cy = 158, s = 10;
    const P = p => [cx + p[0] * s, cy - p[1] * s];
    const pivot = c.pivotOf(side), start = withdrawn ? depth : c.REST;
    const before = c.discPose(side, 0, start), now = c.discPose(side, 0, withdrawn ? c.REST : depth);
    el(svg, 'path', { d: discPath(before, P), 'fill-rule': 'evenodd', fill: 'none', stroke: COLOR.ghost, 'stroke-width': 1.6, 'stroke-dasharray': '5 4', 'data-part': withdrawn ? 'swing-inserted' : 'swing-rest' });
    // The key cut across, with the edge this disc reads at its depth.
    const edge = c.keyEdgeX(side, depth), xl = side === 'L' ? edge : -KEY.half, xr = side === 'L' ? KEY.half : edge;
    if (!withdrawn) el(svg, 'rect', { x: r3(P([xl, 0])[0]), y: r3(cy - KEY.thick * s), width: r3((xr - xl) * s), height: r3(2 * KEY.thick * s), fill: COLOR.keyPale, stroke: COLOR.keyEdge, 'stroke-width': 1, 'data-part': 'swing-key' });
    const colors = side === 'L' ? [COLOR.left, COLOR.leftEdge] : [COLOR.right, COLOR.rightEdge];
    el(svg, 'path', { d: discPath(now, P), 'fill-rule': 'evenodd', fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'data-part': 'swing-disc', 'data-angle': angle, 'data-pose': now.angle });
    const dotAt = P([edge, 0]);
    if (!withdrawn) el(svg, 'circle', { cx: r3(dotAt[0]), cy: r3(dotAt[1]), r: 4.5, fill: colors[1], stroke: '#ffffff', 'stroke-width': 1.2, 'data-part': 'swing-contact' });
    // The pivot.
    const axis = P(pivot);
    el(svg, 'circle', { cx: r3(axis[0]), cy: r3(axis[1]), r: 3, fill: COLOR.text, 'data-part': 'swing-pivot' });
    const spring = springWire({ side, holes: now.holes }).map(P);
    const ink = withdrawn ? COLOR.mark : COLOR.text;
    el(svg, 'polyline', { points: list(spring), fill: 'none', stroke: withdrawn ? ink : COLOR.wire, 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-part': 'swing-wire' });
    // Show the direction at the back even when the arc is only 3 degrees.
    // Keep the insertion arrow outside the key so the contact remains visible.
    const arrow = [[-74,-6],[-22,-6],[-22,-17],[0,0],[-22,17],[-22,6],[-74,6]];
    const tipX = withdrawn ? cx : cx - c.sign(side) * 138;
    el(svg, 'polygon', { points: list(arrow.map(([x,y]) => [tipX + Math.sign(angle)*x, cy + y])), fill: ink, stroke: COLOR.bg, 'stroke-width': 3, 'stroke-linejoin': 'round', 'data-part': withdrawn ? 'swing-return' : 'swing-push' });
    // Arc of the cut, starting at the dashed outline in either direction.
    const r = DISC.reach + 1.0;
    const angleOf = p => Math.atan2(p[1] - pivot[1], p[0] - pivot[0]) / DEG;
    const a0 = angleOf(c.cutCenter(side, 0, start)), a1 = a0 + angle;
    const steps = Math.max(2, Math.round(Math.abs(angle) / 2)), arc = [];
    for (let i = 0; i <= steps; i += 1) arc.push(P([pivot[0] + r * Math.cos((a0 + angle * i / steps) * DEG), pivot[1] + r * Math.sin((a0 + angle * i / steps) * DEG)]));
    el(svg, 'polyline', { points: list(arc.slice(0, -1)), fill: 'none', stroke: ink, 'stroke-width': 3, 'stroke-linecap': 'round', 'data-part': 'swing-arc' });
    const dir = Math.sign(angle), back = a1 - dir * Math.min(3.2, Math.abs(angle));
    const tip = P([pivot[0] + r * Math.cos(a1 * DEG), pivot[1] + r * Math.sin(a1 * DEG)]);
    const inner = P([pivot[0] + (r - .8) * Math.cos(back * DEG), pivot[1] + (r - .8) * Math.sin(back * DEG)]), outer = P([pivot[0] + (r + .8) * Math.cos(back * DEG), pivot[1] + (r + .8) * Math.sin(back * DEG)]);
    el(svg, 'polygon', { points: list([tip, inner, outer]), fill: ink, 'data-part': 'swing-head' });
  }

  root.RotaryDiscViews = Object.freeze({
    DISC, KEY, PARTS, PRESETS, STACK, STACK_START, PART_MARKS, SPACER_OPACITY, BAR_OPACITY, CUT_OUTLINE,
    area, plate, prism, piece, stepFaces, circle, springWire, stackKey, stackDiscs, stackLimit, stackCutaway,
    multiply, rotate, axisAngle, view, unit, turn, arcball, ballPoint, slerp, presetName, validQuaternion, same,
    renderDisc, renderStack, renderParts, renderSwing
  });
}(typeof globalThis === 'object' ? globalThis : this));

// Independent, rotatable illustrations for the tool gallery. All proportions
// are in drawing units. +x runs along the shaft, +y is up and +z faces us.
(function (root) {
  'use strict';

  const TAU = 2 * Math.PI;
  const steel = [157, 180, 190], bright = [206, 220, 222], dark = [61, 82, 94];
  const grip = [29, 47, 59], hollow = [15, 26, 34], brass = [219, 150, 54], amber = [194, 110, 26];
  const models = new Map(), buffers = new WeakMap();

  function build(kind) {
    const faces = [], vertices = new Map();
    function quad(a, b, c, d, material) {
      const points=[a,b,c,d].map(v=>{
        if(!vertices.has(v)) vertices.set(v,[0,0,0]);
        return vertices.get(v);
      });
      faces.push({points,material});
    }

    // Sweep a section around the shaft. Reverse the path to line a hollow cup.
    function lathe(profile, mat, offset=0, n=64) {
      const ring = (x,r,t) => [x,offset+r*Math.cos(t),r*Math.sin(t)];
      const rows=profile.map(([x,r])=>Array.from({length:n},(_,i)=>ring(x,r,TAU*i/n)));
      for(let p=1;p<rows.length;p++) {
        const a=rows[p-1], b=rows[p];
        for(let i=0;i<n;i++) quad(a[i],b[i],b[(i+1)%n],a[(i+1)%n],mat);
      }
    }

    // Join corresponding edges of adjacent cross sections. Two bevels along
    // each edge catch the light even when the shaft is viewed edge on.
    function bar(profile,mat,flat=false,y0=0) {
      const sections=profile.map(([x,lo,hi,half])=>{
        const e=Math.min(half*.34,(hi-lo)*.22,2.8);
        return [[hi,half-e],[hi-e,half],[lo+e,half],[lo,half-e],
          [lo,-half+e],[lo+e,-half],[hi-e,-half],[hi,-half+e]]
          .map(([a,b])=>flat ? [x,y0+b,a] : [x,y0+a,b]);
      });
      sweep(sections,mat);
    }

    function sweep(sections,mat) {
      for(let i=0;i<8;i++) {
        const next=(i+1)%8;
        for(let j=1;j<sections.length;j++) {
          const a=sections[j-1], b=sections[j];
          quad(a[i],a[next],b[next],b[i],mat);
        }
        const a=sections[0], b=sections[sections.length-1];
        for(const ring of [a,b]) {
          const center=ring[i].map((v,k)=>(v+ring[(i+4)%8][k])/2);
          quad(ring[i],ring[next],center,center,mat);
        }
      }
    }
    function smallHandle(end,hook) {
      bar([[0,-3,3,3],[3,-10,10,5],[8,-15,15,8],[16,-18,18,9],
        [end-15,-17,17,9],[end-4,-15,15,7]],grip);
      const neck=end-12;
      bar([[neck,-17.4,17.4,9.4],[end-3,-17.4,17.4,9.4],[end,-14,14,8]],hook?brass:steel);
      for (const side of [-1,1]) {
        for (let x=34;x<neck-9;x+=hook?7:10) {
          const at=(dx,h,z)=>[x+dx+(h+9)*.32,h,side*z];
          quad(at(0,-9,9.1),at(0,9,9.1),at(2,9,10.2),at(2,-9,10.2),hollow);
          quad(at(2,-9,10.2),at(2,9,10.2),at(3,9,9.1),at(3,-9,9.1),dark);
        }
        for(let i=0;i<32;i++) {
          const eye=(j,r,h)=>[19+r*Math.cos(j*TAU/32),r*Math.sin(j*TAU/32),side*h];
          quad(eye(i,7,9.1),eye(i+1,7,9.1),eye(i+1,5,10.4),eye(i,5,10.4),steel);
          quad(eye(i,5,10.4),eye(i+1,5,10.4),eye(i+1,0,9.2),eye(i,0,9.2),hollow);
        }
      }
    }
    function hook() {
      smallHandle(173,true);
      // Narrow the metal around its centerline without moving the tip.
      bar([[165,-8,8,3],[188,-8,8,3],[207,-3.75,3.75,2.4],
        [345,-3.75,3.75,2.4],[357,-2.75,4.75,2.4],[367,.25,7.75,2.4],[375,5.25,13.75,2.4],
        [381,12.5,18.5,2.3],[384,17,18.8,1.6]],steel);
    }
    function wrench() {
      smallHandle(194,false);
      // The broad face is in the XY plane. The notch is open at the top.
      bar([[188,-17,15,3.2],[277,-17,15,3.2],[280,-17,11,3.2],
        [299,-17,11,3.2],[300,-17,-2,3.2],[326,-17,-2,3.2],
        [327,-17,11,3.2],[346,-17,11,3.2],[349,-17,11,3.2],
        [355,-17,10,3.2],[358,-14,7,3]],steel);
      // Both shoulders curve out of the broad face toward -Z. Keep the
      // same thickness through each bend, with a narrower flat tip.
      for (const side of [-1,1]) {
        const sections=[];
        function section(y,z,angle,inner,outer,half) {
          const e=Math.min(1.1,half*.34,(outer-inner)/5);
          const cos=Math.cos(angle), sin=Math.sin(angle);
          sections.push([[inner+e,half],[outer-e,half],[outer,half-e],[outer,-half+e],
            [outer-e,-half],[inner+e,-half],[inner,-half+e],[inner,half-e]]
            .map(([x,t])=>[313+side*x,y+t*sin,z+t*cos]));
        }
        section(8,0,0,14,33,3.2);
        for(let i=0;i<=12;i++) {
          const a=i*TAU/48;
          section(11+6*Math.sin(a),6*(Math.cos(a)-1),a,14,33,3.2);
        }
        const upright=(z,lo,hi,t)=>section(17,-z,TAU/4,lo,hi,t);
        upright(17,14,33,3.2);
        upright(19,12,33,3.2);
        upright(21,12,32,3.2);
        upright(21.4,15,21,2.6);
        upright(39,15,21,2.6);
        upright(40.5,15.8,20.2,2);
        sweep(sections,steel);
      }
    }
    function turning() {
      lathe([[0,0],[0,27],[3,33],[9,39],[21,43],[100,43],[113,40],[128,31],[151,27]],brass);
      for(let i=0;i<10;i++) {
        const ridge=(x,r,b)=>[x,r*Math.cos(i*TAU/10+b),r*Math.sin(i*TAU/10+b)];
        const rows=[[14,40,.02],[27,43.7,.12],[98,43.7,.12],[112,40,.02]];
        for(let j=1;j<rows.length;j++) {
          const [a,r,u]=rows[j-1], [b,s,v]=rows[j];
          quad(ridge(a,r,-u),ridge(b,s,-v),ridge(b,s,v),ridge(a,r,u),amber);
          for(const sign of [-1,1])quad(ridge(a,r,sign*u),ridge(b,s,sign*v),
            ridge(b,s-2,sign*v*1.4),ridge(a,r-2,sign*u*1.4),amber);
        }
      }
      lathe([[141,27],[141,31],[164,31],[175,17]],grip);
      for(const x of [143,158]) lathe([[x,31],[x,31.5],[x+4,31.5],[x+4,31]],steel);
      lathe([[170,17],[195,17],[211,12],[326,12]],steel);
      // Keep the side taper continuous through the short shoulder.
      const taper=x=>12-(x-319)*7/31;
      bar([[319,-12,12,12],[328,-12,12,taper(328)],
        [331,-23,23,taper(331)],[339,-23,23,taper(339)]],steel,true);

      // Each broad face has an offset channel. Close the end in strips
      // down to the middle of the blade so the recesses stay open.
      for(const side of [-1,1]) {
        const row=(x,w,h)=>[[-w,h-1],[-w+1,h],[4,h],[5.5,h/4],
          [9.5,h/4],[11,h],[w-1,h],[w,h-1]].map(([z,y])=>[x,side*y,side*z]);
        const rows=[row(339,20,taper(339)),row(350,20,5),row(376,20,4),row(381,15,2)];
        const mid=([x,y,z])=>[x,0,z];
        const end=rows[rows.length-1];
        for(let i=1;i<end.length;i++) {
          const finish=i===4?dark:i===3||i===5?bright:steel;
          for(let j=1;j<rows.length;j++) {
            const a=rows[j-1], b=rows[j];
            quad(a[i-1],a[i],b[i],b[i-1],finish);
          }
          quad(end[i-1],end[i],mid(end[i]),mid(end[i-1]),steel);
        }
        for(let j=1;j<rows.length;j++) {
          const a=rows[j-1][0], b=rows[j][0];
          quad(a,b,[b[0],-b[1],b[2]],[a[0],-a[1],a[2]],steel);
        }
      }
    }
    // Channels along the broad faces of a flat guide leave a stepped
    // outline at the end. The guide and its low seat have no round boss.
    function guide(y,end,wide) {
      const w=wide?27:18, h=wide?5.8:4.5;
      bar([[146,-w-3,w+3,h+3],[169,-w-3,w+3,h+3],[177,-w-1,w+1,h+1]],grip,true,y);
      const section=[[w,h-1],[w-1,h],[w*.69,h],[w*.69,h*.38],
        [w*.45,h*.38],[w*.45,h],[-w+1,h],[-w,h-1],[-w,-h+1],[-w+1,-h],
        [-w*.69,-h],[-w*.69,-h*.38],[-w*.41,-h*.38],[-w*.41,-h],[w-1,-h],[w,-h+1]];
      const pt=(i,x)=>[x,y+section[i][1],section[i][0]];
      for(let i=0;i<section.length;i++) {
        const j=(i+1)%section.length;
        quad(pt(i,176),pt(i,end),pt(j,end),pt(j,176),i%8===3?amber:brass);
      }
      const ranges=[-w,-w+1,-w*.69,-w*.41,w*.45,w*.69,w-1,w];
      for(let i=1;i<ranges.length;i++) {
        const left=ranges[i-1], right=ranges[i];
        const face=(z,t)=>[end,y+t,z];
        const height=(z,dir)=>{
          const step=(i===3&&dir<0)||(i===5&&dir>0);
          return step ? dir*h*.38 : dir*(h-(Math.abs(z)===w?1:0));
        };
        const edge=(z,lower)=>face(z,height(z,1)-(lower?1.5:0));
        const foot=(z,upper)=>face(z,height(z,-1)+(upper ? 1.25 : 0));
        quad(edge(left,false),edge(right,false),edge(right,true),edge(left,true),[255,232,151]);
        quad(edge(left,true),edge(right,true),foot(right,true),foot(left,true),[255,179,61]);
        quad(foot(left,true),foot(right,true),foot(right,false),foot(left,false),amber);
      }
    }
    function saw() {
      lathe([[0,0],[0,13],[6,18],[94,18],[94,45],[111,58],[141,65]],dark);
      lathe([[140,65],[147,69],[253,69],[253,60],[246,59]],steel);
      lathe([[247,59],[147,59],[147,0]],grip);
      for(const x of [149,154,159]) lathe([[x,69.1],[x+2,69.1]],dark);
      const pt=(a,r,x)=>[x,r*Math.cos(a),r*Math.sin(a)];
      for(let j=0;j<6;j++) {
        const a=j*TAU/6;
        for(let i=-4;i<4;i++) {
          const hole=(k,side)=>pt(a+k*.033,69.2,205+side*(15+9*Math.sqrt(1-k*k/16)));
          quad(hole(i,-1),hole(i,1),hole(i+1,1),hole(i+1,-1),hollow);
        }
      }
      for(let j=0;j<18;j++) {
        const a=j*TAU/18;
        const rows=[[a,252],[a+.04,267],[a+.16,267],[a+.30,252]];
        for(let i=1;i<rows.length;i++) {
          const [u,r]=rows[i-1], [v,s]=rows[i];
          quad(pt(u,69,r),pt(u,60,r),pt(v,60,s),pt(v,69,s),i===2?bright:dark);
          for(const rad of [60,69])quad(pt(u,rad,252),pt(u,rad,r),pt(v,rad,s),pt(v,rad,252),steel);
        }
      }
      guide(0,396,true);
    }
    function drill() {
      lathe([[0,0],[0,8],[85,8]],steel,-33);
      lathe([[80,0],[80,56],[86,64],[148,64],[153,59],[153,0]],grip);
      for(let x=90;x<132;x+=5) lathe([[x,64],[x+1,65],[x+2,64]],dark);
      lathe([[152,60],[156,59],[156,0]],dark);
      lathe([[155,59],[158,59],[158,56],[155,56]],steel);
      lathe([[155,16],[159,16],[159,14],[157,14]],steel,-33);
      lathe([[157,14],[157,0]],hollow,-33);
      guide(26,283,false);
      const radius=[11,11,11,11,11,10,6,4,4,5,8,11];
      function spiral(i,j) {
        const a=j*TAU/24-i*.153, r=radius[j%12]*(i===84 ? .07 : 1);
        return [i===84?389:156+i*2.6,-33+r*Math.cos(a),r*Math.sin(a)];
      }
      const turns=Array.from({length:85},(_,i)=>Array.from({length:24},(_,j)=>spiral(i,j)));
      for(let i=0;i<84;i++) for(let j=0;j<24;j++) {
        quad(turns[i][j],turns[i+1][j],turns[i+1][(j+1)%24],turns[i][(j+1)%24],
          j%12<4?steel:j%12===4?bright:dark);
      }
    }

    ({pick:hook,wrench,twist:turning,saw,drill})[kind]();
    return {faces,vertices};
  }

  // Rasterize into a shared depth buffer so the ring obscures only the
  // appropriate part of the guide, even when looking straight into the cup.
  function triangle(a,b,c,mat,frame) {
    const [x,y,z]=a, u=b[0]-x, v=b[1]-y, w=b[2]-z;
    const p=c[0]-x, q=c[1]-y, r=c[2]-z, area=u*q-v*p;
    if(Math.abs(area)<.0001) return;
    const {width,height,pixels,depth}=frame;
    const left=Math.max(0,Math.ceil(Math.min(x,b[0],c[0])));
    const right=Math.min(width-1,Math.floor(Math.max(x,b[0],c[0])));
    const top=Math.max(0,Math.ceil(Math.min(y,b[1],c[1])));
    const bottom=Math.min(height-1,Math.floor(Math.max(y,b[1],c[1])));
    const dzdx=(q*w-v*r)/area, dzdy=(u*r-p*w)/area;
    const nz=1/Math.hypot(dzdx,dzdy,1), nx=-dzdx*nz, ny=-dzdy*nz;
    const illumination=.53+.62*Math.max(0,nz*.52-nx*.28-ny*.8);
    const gloss=mat===hollow ? .08 : mat===grip ? .32 : mat===amber ? .48 : 1;
    const highlight=gloss*(148*Math.exp(-90*(ny+.42)**2)
      +85*Math.exp(-120*(ny-.73)**2)+52*Math.exp(-90*(ny+.18)**2));
    const red=illumination*mat[0]+highlight;
    const green=illumination*mat[1]+highlight;
    const blue=illumination*mat[2]+highlight;
    for(let j=top;j<=bottom;j++) {
      for(let i=left;i<=right;i++) {
        const s=((i-x)*q-(j-y)*p)/area;
        const t=((j-y)*u-(i-x)*v)/area;
        if(s<-.000001 || t<-.000001 || s+t>1.000001)continue;
        const at=j*width+i, h=z+s*w+t*r;
        if(h<=depth[at])continue;
        depth[at]=h;
        const shine=((i+j*.45)/width-.57);
        const shade=(1.06-.15*j/height)*(1+.16*gloss/(1+180*shine*shine));
        pixels[at*4]=red*shade;
        pixels[at*4+1]=green*shade;
        pixels[at*4+2]=blue*shade;
        pixels[at*4+3]=255;
      }
    }
  }

  function draw(canvas,kind,yaw=0,pitch=0) {
    const ctx=canvas.getContext('2d'), {width,height}=canvas;
    if(!ctx || !width || !height) return;
    if(!models.has(kind)) models.set(kind,build(kind));
    const a=yaw*TAU/360, b=pitch*TAU/360;
    const ca=Math.cos(a), sa=Math.sin(a), cb=Math.cos(b), sb=Math.sin(b);
    let left=Infinity,right=-Infinity,bottom=-Infinity,top=Infinity;
    const {faces,vertices}=models.get(kind);
    const lens=kind==='saw' ? 755 : 1160;
    vertices.forEach((p,[x,y,z])=>{
      const d=(x-190)*sa+z*ca, distance=d*cb+y*sb;
      const zoom=lens/(lens-distance);
      const u=((x-190)*ca-z*sa)*zoom, v=(d*sb-y*cb)*zoom;
      left=Math.min(left,u); right=Math.max(right,u);
      top=Math.min(top,v); bottom=Math.max(bottom,v);
      p[0]=u; p[1]=v; p[2]=distance*zoom;
    });
    const scale=.90*Math.min(width/(right-left),height/(bottom-top));
    const tx=(width-(left+right)*scale)/2, ty=(height-(top+bottom)*scale)/2;
    let frame=buffers.get(canvas);
    if(!frame || frame.width!==width || frame.height!==height) {
      const image=ctx.createImageData(width,height);
      frame={width,height,image,pixels:image.data,depth:new Float32Array(width*height)};
      buffers.set(canvas,frame);
    }
    const {image,pixels,depth}=frame;
    depth.fill(-Infinity);
    pixels.fill(0);
    vertices.forEach(p=>{
      p[0]=p[0]*scale+tx;
      p[1]=p[1]*scale+ty;
      p[2]*=scale;
    });
    for(const {points,material} of faces) {
      triangle(points[0],points[1],points[2],material,frame);
      triangle(points[0],points[2],points[3],material,frame);
    }
    // A fine edge at depth discontinuities makes overlapping parts legible.
    for(let j=1;j<height-1;j++) for(let i=1;i<width-1;i++) {
      const k=j*width+i;
      if(depth[k]===-Infinity)continue;
      const front=Math.max(depth[k-1],depth[k+1],depth[k-width],depth[k+width]);
      const back=Math.min(depth[k-1],depth[k+1],depth[k-width],depth[k+width]);
      const m=back===-Infinity ? .45 : front-depth[k]>4 ? .65 : 1;
      if(m<1) for(let q=0;q<3;q++)pixels[k*4+q]*=m;
    }
    ctx.putImageData(image,0,0);
  }

  root.RotaryToolViews=Object.freeze({draw});
}(typeof globalThis === 'object' ? globalThis : this));
