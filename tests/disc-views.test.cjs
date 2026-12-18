'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

// A small stand-in for the SVG DOM: enough for the drawing code.
class Node {
  constructor(tag) { this.tag = tag; this.attrs = new Map(); this.childNodes = []; this.parent = null; this.textContent = ''; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  appendChild(c) { c.parent = this; this.childNodes.push(c); return c; }
  replaceChildren() { this.childNodes = []; }
  all() { return this.childNodes.flatMap(c => [c, ...c.all()]); }
  parts(name) { return this.all().filter(c => c.getAttribute('data-part') === name); }
  partsLike(prefix) { return this.all().filter(c => (c.getAttribute('data-part') || '').startsWith(prefix)); }
}
const context = { document: { createElementNS: (_, tag) => new Node(tag) } };
context.globalThis = context;
vm.createContext(context);
for (const name of ['core.js', 'diagrams.js', 'disc-views.js']) vm.runInContext(read(name), context);
const C = context.RotaryCore, V = context.RotaryDiscViews;
const draw = (fn, state) => { const svg = new Node('svg'); V[fn](svg, state); return svg; };
const num = (node, k) => Number(node.getAttribute(k));

test('the drawings use the disc, the key, and the bar of the core', () => {
  assert.equal(V.DISC, C.DISC);
  assert.equal(V.KEY, C.KEY);
  assert.deepEqual([...V.PARTS], ['cut', 'mouth', 'push', 'head', 'spring', 'relief']);
  // A thin plate.
  assert.ok(C.DISC.thick / C.PLUG_RADIUS < .1);
  // The four discs with three spacers between them, and the bar below them along the key.
  assert.deepEqual([...V.STACK.z], [9, 3, -3, -9]);
  assert.deepEqual([...V.STACK.spacers], [6, 0, -6]);
  assert.ok(V.STACK.bar[0] < V.STACK.z[3] && V.STACK.bar[1] > V.STACK.z[0]);
});

test('the outline is a C open to the side, with the cut in the lower arm and two holes in the head', () => {
  for (const side of ['L', 'R']) for (let step = 0; step <= 4; step += 1) {
    const f = C.discShape(side, step);
    assert.equal(f.points.length, f.parts.length);
    assert.ok(V.area(f.points) > 0, 'counterclockwise');
    assert.deepEqual([...new Set(f.parts)].sort(), ['arm', 'back', 'cut', 'head', 'inner', 'mouth', 'push', 'relief']);
    // The cut: in the pose where the disc is lined up, a notch each side of x = 0 at the bottom.
    const lined = C.discPose(side, step, step), i = lined.parts.indexOf('cut');
    const notch = lined.points.slice(i, i + 4);
    assert.ok(Math.abs(Math.min(...notch.map(p => p[0])) + C.CUT_HALF) < 1e-3 && Math.abs(Math.max(...notch.map(p => p[0])) - C.CUT_HALF) < 1e-3);
    assert.ok(notch.every(p => p[1] < -7.5), 'at the bottom');
    // The mouth is open to the side at the height of the key: the push face is on one side, nothing on the other.
    const sign = side === 'L' ? 1 : -1;
    const push = f.points[f.parts.indexOf('push')];
    assert.ok(Math.abs(push[0] + sign * 4.42) < 1e-6);
    for (const p of f.points) if (Math.abs(p[1]) < 1) assert.ok(p[0] * sign < -4 || p[0] * sign > 6);
    // The two holes in the head, above the key.
    assert.deepEqual([...f.holes.map(h => h.part)], ['head', 'spring']);
    for (const h of f.holes) assert.ok(h.at[1] > 7 && h.r < 1);
  }
  // The right disc is the mirror image of the left one.
  const l = C.discShape('L', 2).points.map(p => [-p[0] + 0, p[1]].join()).sort(), r = C.discShape('R', 2).points.map(p => p.join()).sort();
  assert.deepEqual(r, l);
});

test('the swing of a disc: from its far end by (depth - 5) x 3 degrees, left and right opposite, 15 degrees at depth 0', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(d => C.swingAngle('L', d)), [-15, -12, -9, -6, -3]);
  assert.deepEqual([0, 1, 2, 3, 4].map(d => C.swingAngle('R', d)), [15, 12, 9, 6, 3]);
  // The same rule as sample: a disc whose step is 0 turns from its rest (no key) to under an edge of this depth.
  for (const side of ['L', 'R']) for (let d = 0; d <= 4; d += 1) {
    const key = { left: Array(9).fill(0), right: Array(9).fill(0) };
    key[side === 'L' ? 'left' : 'right'][0] = d;
    const lock = { sides: Array(9).fill(side), steps: Array(9).fill(0) };
    assert.ok(Math.abs(C.swingAngle(side, d) - (C.sample(key, 1, { lock }).discs[0].angle - C.sample(key, 0, { lock }).discs[0].angle)) < 1e-9);
    assert.ok(Math.abs(C.swingAngle(side, d) - (C.poseAngle(side, d) - C.poseAngle(side, C.REST))) < 1e-9);
  }
  assert.throws(() => C.swingAngle('X', 1), { name: 'RangeError' });
  assert.throws(() => C.swingAngle('L', 5), { name: 'RangeError' });
  assert.throws(() => C.swingAngle('L', C.REST), { name: 'RangeError' });
});

test('the views: three named ones, a turn or a drag leaves them', () => {
  for (const name of ['oblique', 'front', 'side']) assert.equal(V.presetName(V.PRESETS[name]), name);
  const turned = V.turn(V.PRESETS.front, [0, 1, 0], 10);
  assert.equal(V.presetName(turned), 'custom');
  assert.equal(V.presetName(V.turn(turned, [0, 1, 0], -10)), 'front');
  // A drag that ends where it began changes nothing; a drag to the right turns the front to the right.
  const p = V.ballPoint(.2, .1);
  assert.equal(V.presetName(V.arcball(V.PRESETS.side, p, p)), 'side');
  const q = V.arcball(V.PRESETS.front, V.ballPoint(0, 0), V.ballPoint(.5, 0));
  assert.ok(V.rotate([0, 0, 1], q)[0] > .3);
  // Halfway between two views, and both ends.
  assert.equal(V.presetName(V.slerp(V.PRESETS.front, V.PRESETS.side, 0)), 'front');
  assert.equal(V.presetName(V.slerp(V.PRESETS.front, V.PRESETS.side, 1)), 'side');
  assert.equal(V.presetName(V.slerp(V.PRESETS.front, V.PRESETS.side, .5)), 'custom');
});

test('the solid disc: from the front only its face shows, as one path with the holes left open; at an angle its thickness and the walls of the holes show', () => {
  const front = draw('renderDisc', { q: V.PRESETS.front, lang: 'ja' });
  assert.equal(front.getAttribute('data-view'), 'front');
  assert.equal(front.partsLike('wall-').length, 0);
  const caps = front.partsLike('cap-');
  assert.equal(caps.length, 1);
  assert.equal(caps[0].tag, 'path');
  assert.equal(caps[0].getAttribute('fill-rule'), 'evenodd');
  assert.equal((caps[0].getAttribute('d').match(/Z/g) || []).length, 3, 'the outline and two holes');
  assert.equal(front.parts('spring-wire').length, 1);
  for (const view of ['oblique', 'side']) {
    const svg = draw('renderDisc', { q: V.PRESETS[view], lang: 'en' });
    assert.equal(svg.getAttribute('data-view'), view);
    assert.equal(svg.partsLike('cap-').length, 1);
    // The cut, the mouth, and the two holes show their walls; the back from above at an angle, the arm from the side.
    for (const part of ['cut', 'mouth', 'head', 'spring', view === 'oblique' ? 'back' : 'arm']) assert.ok(svg.parts('wall-' + part).length > 0, view + ' ' + part);
  }
  // A turned view is drawn as it is.
  const custom = draw('renderDisc', { q: V.turn(V.PRESETS.oblique, [1, 0, 0], 30), lang: 'ja' });
  assert.equal(custom.getAttribute('data-view'), 'custom');
});

test('a part chosen by name is marked on the solid and the rest is pale', () => {
  for (const part of V.PARTS) {
    const svg = draw('renderDisc', { q: V.PRESETS.oblique, highlight: part, lang: 'ja' });
    assert.equal(svg.getAttribute('data-highlight'), part);
    assert.equal(svg.parts('mark-' + part).length, 1);
    for (const face of svg.all().filter(n => (n.tag === 'polygon' || n.tag === 'path') && /^(wall|cap)-/.test(n.getAttribute('data-part') || ''))) {
      const own = face.getAttribute('data-part').endsWith('-' + part);
      assert.equal(face.getAttribute('opacity'), own ? null : '0.3', face.getAttribute('data-part'));
    }
    // The wire of the tumbler spring is marked with the spring, and pale otherwise.
    const wire = svg.parts('spring-wire')[0];
    assert.equal(wire.getAttribute('opacity'), part === 'spring' ? '1' : '0.3');
    assert.equal(wire.getAttribute('stroke'), part === 'spring' ? '#c21d7d' : '#6b7a82');
  }
  const plain = draw('renderDisc', { q: V.PRESETS.oblique, highlight: null, lang: 'ja' });
  assert.equal(plain.all().filter(n => n.getAttribute('opacity') === '0.3').length, 0);
});

test('the parts drawing numbers six parts and marks the chosen one', () => {
  const plain = draw('renderParts', { lang: 'ja' });
  assert.deepEqual(plain.parts('part-badge').map(b => b.getAttribute('data-name')), ['cut', 'mouth', 'push', 'head', 'spring', 'relief']);
  assert.deepEqual(plain.parts('part-badge').map(b => b.childNodes[1].textContent), ['1', '2', '3', '4', '5', '6']);
  assert.equal(plain.parts('parts-mark').length, 0);
  // Around the disc: the wall of the plug, the key cut across, the backup pin, the spring, and the pivot.
  for (const part of ['parts-plug', 'parts-key', 'parts-pin', 'parts-spring', 'parts-axis', 'parts-outline']) assert.equal(plain.parts(part).length, 1, part);
  assert.equal(plain.parts('parts-outline')[0].getAttribute('fill-rule'), 'evenodd');
  for (const part of V.PARTS) {
    const marked = draw('renderParts', { lang: 'en', highlight: part });
    assert.equal(marked.parts('parts-mark')[0].getAttribute('data-name'), part);
    assert.deepEqual(marked.parts('part-badge').map(b => b.getAttribute('data-on')), [...V.PARTS].map(p => String(p === part)));
  }
  // The cut is marked where the core puts it on a disc of step 2 (toward the back).
  assert.ok(V.PART_MARKS.cut.to[0] < -1 && V.PART_MARKS.cut.to[1] < -8);
  // Every badge is inside the drawing.
  for (const b of plain.parts('part-badge')) {
    const c = b.childNodes[0];
    assert.ok(num(c, 'cx') - num(c, 'r') >= 0 && num(c, 'cx') + num(c, 'r') <= 400 && num(c, 'cy') - num(c, 'r') >= 0 && num(c, 'cy') + num(c, 'r') <= 350);
  }
});

test('the mouth follows the full inner rim in one open stroke in both drawings', () => {
  const pose = C.discPose('L', 2, 0);
  const rim = pose.points.slice(pose.parts.indexOf('mouth'), pose.parts.lastIndexOf('mouth') + 2);
  const check = (mark, cx, cy, scale) => {
    const d = mark.getAttribute('d');
    assert.equal(d.match(/M/g).length, 1, 'one stroke');
    assert.doesNotMatch(d, /z/i, 'leave the opening clear');
    const expected = Array.from(rim, ([x, y]) => [cx + x * scale, cy - y * scale]).flat().map(n => +n.toFixed(2));
    assert.deepEqual(d.match(/-?[\d.]+/g).map(Number), expected);
  };
  const parts = draw('renderParts', { highlight: 'mouth' });
  const mark = parts.parts('parts-mark')[0];
  check(mark, 200, 184, 12);
  assert.equal(parts.parts('parts-area')[0].getAttribute('d').replace(/ Z$/, ''), mark.getAttribute('d'));
  const solid = draw('renderDisc', { q: V.PRESETS.front, highlight: 'mouth' });
  check(solid.parts('mark-mouth')[0], 180, 152, 11.2);
  for (const q of [V.PRESETS.oblique, V.PRESETS.side, [0, 1, 0, 0]]) {
    const d = draw('renderDisc', { q, highlight: 'mouth' }).parts('mark-mouth')[0].getAttribute('d');
    assert.equal(d.match(/M/g).length, 1);
    assert.equal(d.match(/L/g).length, rim.length - 1);
    assert.doesNotMatch(d, /z/i);
  }
});

test('the swing drawings turn each disc about its pivot by the angle of the core, from the dashed rest, with the key and an arrow at every depth', () => {
  for (const side of ['L', 'R']) for (let depth = 0; depth <= 4; depth += 1) {
    const svg = draw('renderSwing', { side, depth, lang: 'ja' });
    assert.equal(Number(svg.getAttribute('data-angle')), C.swingAngle(side, depth));
    assert.equal(Number(svg.parts('swing-disc')[0].getAttribute('data-angle')), C.swingAngle(side, depth));
    assert.equal(Number(svg.parts('swing-disc')[0].getAttribute('data-pose')), C.poseAngle(side, depth));
    assert.equal(svg.parts('swing-arc').length, 1);
    assert.equal(svg.parts('swing-head').length, 1);
    assert.equal(svg.parts('swing-rest').length, 1);
    assert.equal(svg.parts('swing-key').length, 1);
    assert.equal(svg.parts('swing-contact').length, 1);
    // The pivot is drawn at the pivot of this side.
    const pivot = svg.parts('swing-pivot')[0], at = C.pivotOf(side);
    assert.ok(Math.abs(num(pivot, 'cx') - (150 + at[0] * 10)) < .01 && Math.abs(num(pivot, 'cy') - (158 - at[1] * 10)) < .01);
    // The dot sits on the edge of the key this disc reads.
    const dot = svg.parts('swing-contact')[0];
    assert.ok(Math.abs(num(dot, 'cx') - (150 + C.keyEdgeX(side, depth) * 10)) < .01);
    // The arrow spans the swing: its ends are |angle| apart about the pivot.
    const arc = svg.parts('swing-arc')[0].getAttribute('points').split(' ').map(p => p.split(',').map(Number));
    const first = arc[0], head = svg.parts('swing-head')[0].getAttribute('points').split(' ')[0].split(',').map(Number);
    const px = 150 + at[0] * 10, py = 158 - at[1] * 10;
    const a0 = Math.atan2(-(first[1] - py), first[0] - px), a1 = Math.atan2(-(head[1] - py), head[0] - px);
    let turn = (a1 - a0) * 180 / Math.PI; while (turn > 180) turn -= 360; while (turn < -180) turn += 360;
    assert.ok(Math.abs(turn - C.swingAngle(side, depth)) < .5, side + ' ' + depth + ' ' + turn);
    // Everything stays inside the drawing.
    for (const p of arc.concat([head])) assert.ok(p[0] > 0 && p[0] < 300 && p[1] > 0 && p[1] < 300);
  }
});

test('four discs with spacers, two rods, the pin, and the bar below: the key that fits lines up all four cuts, the other leaves disc 3 off', () => {
  const plain = v => JSON.parse(JSON.stringify(v));
  const fit = plain(V.stackDiscs('fit')), wrong = plain(V.stackDiscs('wrong'));
  assert.deepEqual(fit.map(d => d.side), ['L', 'R', 'R', 'L']);
  assert.ok(fit.every(d => d.aligned && d.angle === 0));
  assert.deepEqual(fit.map(d => d.pose), [6, 0, -12, 3]);
  assert.deepEqual(wrong.map(d => d.aligned), [true, true, false, true]);
  assert.equal(wrong[2].offset, -1);
  assert.equal(wrong[2].angle, 3);
  assert.equal(wrong[2].pose, -9);
  for (const key of ['fit', 'wrong']) {
    const svg = draw('renderStack', { q: V.STACK_START, key, lang: 'ja' });
    assert.equal(svg.getAttribute('data-key'), key);
    assert.equal(svg.getAttribute('data-view'), 'start');
    // Each disc is drawn once, nearest the viewer last (disc 1 is at the entrance).
    const order = svg.parts('stack-disc').map(g => Number(g.getAttribute('data-disc')));
    assert.deepEqual(order, [4, 3, 2, 1]);
    svg.parts('stack-disc').forEach(g => {
      const d = (key === 'fit' ? fit : wrong)[Number(g.getAttribute('data-disc')) - 1];
      assert.equal(Number(g.getAttribute('data-angle')), d.angle);
      assert.equal(Number(g.getAttribute('data-pose')), d.pose);
      assert.equal(g.getAttribute('data-aligned'), String(d.aligned));
      // Through each disc: the key, both rods, and the pin.
      assert.ok(g.parts('stack-key').length === 1 && g.parts('stack-rod').length === 2 && g.parts('stack-pin').length === 1);
    });
    assert.equal(svg.parts('stack-spacer').length, 3);
    assert.deepEqual([...new Set(svg.parts('stack-rod').map(g => g.getAttribute('data-rod')))].sort(), ['L', 'R']);
    assert.ok(svg.parts('stack-pin').length > 0 && svg.parts('stack-bar').length > 0 && svg.parts('stack-key').length > 0);
    assert.deepEqual(svg.parts('stack-blocked').map(g => g.getAttribute('data-disc')), key === 'fit' ? [] : ['3']);
    // The numbers stand above the discs and the mark below the bar: they do not meet.
    const numbers = svg.parts('stack-number');
    assert.equal(numbers.length, 4);
    for (const n of numbers) for (const x of svg.parts('stack-blocked')) {
      const a = n.childNodes[0], b = x.childNodes[0];
      assert.ok(Math.hypot(num(a, 'cx') - num(b, 'cx'), num(a, 'cy') - num(b, 'cy')) > num(a, 'r') + num(b, 'r'));
    }
    // Seen a little from below, the bar is drawn after the discs of its slab.
    const all = svg.all();
    assert.ok(all.indexOf(svg.parts('stack-bar').pop()) > all.indexOf(svg.parts('stack-disc').pop()));
  }
  // Seen from the back, the order turns around.
  const back = draw('renderStack', { q: V.turn(V.STACK_START, [0, 1, 0], 180), key: 'fit', lang: 'en' });
  assert.deepEqual(back.parts('stack-disc').map(g => Number(g.getAttribute('data-disc'))), [1, 2, 3, 4]);
  assert.equal(back.getAttribute('data-view'), 'custom');
  // Seen from above, the bar is drawn first.
  const above = draw('renderStack', { q: V.view(-58, 30), key: 'fit', lang: 'en' });
  const all = above.all();
  assert.ok(all.indexOf(above.parts('stack-bar')[0]) < all.indexOf(above.parts('stack-disc')[0]));
});

test('the key turns about its own axis and the locking bar moves inward up to contact', () => {
  const xy = node => node.getAttribute('points').split(' ').map(p => p.split(',').map(Number));
  const center = points => [0, 1].map(i => points.reduce((sum, p) => sum + p[i], 0) / points.length);
  for (const key of ['fit', 'wrong']) {
    const stop = C.stopAngle(C.sample(V.stackKey(key), 1));
    const limit = stop ? stop.angle : C.TURN;
    assert.equal(V.stackLimit(key), limit);
    for (const requested of [-1, 0, 3, 10, 20, 45, 90, 180]) {
      const angle = Math.min(limit, Math.max(0, requested));
      const svg = draw('renderStack', { q: V.PRESETS.front, key, angle });
      assert.equal(num(svg, 'data-angle'), angle);
      assert.equal(num(svg.parts('stack-bar')[0], 'data-drop'), C.barDrop(angle));
      const bar = xy(svg.parts('cap-bar')[0]);
      const top = center(bar.slice(5, 7));
      const radius = C.DISC_BOTTOM + C.BAR_GAP - C.BAR_TRAVEL * C.barDrop(angle);
      const a = angle * Math.PI / 180;
      const px = 10.2;
      assert.ok(Math.abs(top[0] - (238 - radius * px * Math.sin(a))) < .01);
      assert.ok(Math.abs(top[1] - (170 + radius * px * Math.cos(a))) < .01);
      const bow = xy(svg.parts('cap-key').at(-1));
      const edge = Math.atan2(bow[1][1] - bow[0][1], bow[1][0] - bow[0][0]);
      assert.ok(Math.abs(edge - a) < .001);
      const contact = svg.parts('stack-contact');
      assert.equal(contact.length, Number(key === 'wrong' && angle === limit));
      if (contact.length) {
        assert.equal(num(contact[0], 'data-disc'), 3);
        assert.equal(radius, C.DISC_BOTTOM);
      }
    }
  }
});

test('the long parts of the four discs are drawn without seams: a cap only at a real end, steps on the key, a see-through bar, and faint spacers', () => {
  // A piece keeps a cap only at an end of the part.
  const section = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  assert.equal(V.piece(section, -3, -1, [0, 0, 0], 'bar', [-3, 3]).caps.map(c => c.normal[2]).join(), '-1');
  assert.equal(V.piece(section, -1, 1, [0, 0, 0], 'bar', [-3, 3]).caps.length, 0);
  assert.equal(V.piece(section, 1, 3, [0, 0, 0], 'bar', [-3, 3]).caps.map(c => c.normal[2]).join(), '1');
  // A step of the key: the wider section owns the face, which faces the narrower one.
  const wide = [[-4.4, -.75], [4.4, -.75], [4.4, .75], [-4.4, .75]], cut = [[-3.44, -.75], [4.4, -.75], [4.4, .75], [-3.44, .75]];
  const steps = V.stepFaces(wide, cut, 2, [0, 0, 0], 'key');
  assert.equal(steps.length, 1);
  assert.equal(steps[0].normal.join(), '0,0,1');
  assert.equal(steps[0].points.map(p => p[0] + ':' + p[2]).join(), '-4.4:2,-3.44:2,-3.44:2,-4.4:2');
  assert.equal(V.stepFaces(cut, wide, 2, [0, 0, 0], 'key')[0].normal.join(), '0,0,-1');
  assert.equal(V.stepFaces(wide, wide, 2, [0, 0, 0], 'key').length, 0);
  assert.equal(V.stepFaces(wide, [[-5, -.75], [5, -.75], [5, .75], [-5, .75]], 2, [0, 0, 0], 'key').length, 2);
  for (const key of ['fit', 'wrong']) for (const q of [V.STACK_START, V.view(-58, 30), V.turn(V.STACK_START, [0, 1, 0], 180), V.PRESETS.oblique]) {
    const svg = draw('renderStack', { q, key, lang: 'ja' });
    // The bar, each rod, and the pin end twice at most (only the end that faces the viewer is drawn).
    assert.ok(svg.parts('cap-bar').length <= 1, 'bar caps ' + svg.parts('cap-bar').length);
    assert.ok(svg.parts('cap-rod').length <= 2, 'rod caps');
    assert.ok(svg.parts('cap-pin').length <= 1, 'pin caps');
    // The key: its tip, its bow, and the steps at its cuts (five changes of section, seven faces), one side of each at most.
    assert.ok(svg.parts('cap-key').length <= 9, 'key caps ' + svg.parts('cap-key').length);
    for (const cap of svg.parts('cap-bar')) assert.equal(cap.getAttribute('stroke'), '#0a4f4c');
    // The bar is see-through, walls and all; the spacers are faint; the discs and the key are not.
    assert.equal(V.BAR_OPACITY, .5);
    assert.equal(V.SPACER_OPACITY, .35);
    for (const f of svg.partsLike('wall-bar').concat(svg.parts('cap-bar'))) assert.equal(f.getAttribute('fill-opacity'), '0.5', f.getAttribute('data-part'));
    for (const f of svg.partsLike('wall-bar')) assert.equal(f.getAttribute('stroke-opacity'), '0.5');
    for (const f of svg.partsLike('wall-spacer').concat(svg.parts('cap-spacer'))) assert.equal(f.getAttribute('fill-opacity'), '0.35');
    for (const f of svg.partsLike('wall-face').concat(svg.parts('cap-face'), svg.partsLike('wall-key'), svg.parts('cap-key'))) assert.equal(f.getAttribute('fill-opacity'), null, f.getAttribute('data-part'));
    assert.ok(svg.partsLike('wall-bar').length > 0 && svg.partsLike('wall-spacer').length > 0);
    // The bar is one piece: drawn once, before the slabs or after them all.
    assert.equal(svg.parts('stack-bar').length, 1);
    // The cut of every disc is outlined in the color that marks a part (on its face and on its walls).
    assert.equal(V.CUT_OUTLINE.color, '#c21d7d');
    const outlines = svg.parts('outline-cut');
    assert.ok(outlines.length >= 1 && outlines.length <= 8, 'outlines ' + outlines.length);
    for (const o of outlines) assert.equal(o.getAttribute('stroke'), '#c21d7d');
    for (const w of svg.parts('wall-cut')) assert.equal(w.getAttribute('stroke'), '#c21d7d');
    assert.ok(svg.parts('wall-cut').length > 0);
  }
  // From the start every disc shows its face toward the entrance, with its cut outlined on it.
  assert.equal(draw('renderStack', { q: V.STACK_START, key: 'fit', lang: 'ja' }).parts('outline-cut').length, 4);
});

test('the plate: the walls of a hole face into it, and a cap with holes is one even-odd path', () => {
  const solid = V.plate(C.discShape('L', 0), -.5, .5, [0, 0, 0], 'face');
  const n = C.discShape('L', 0).points.length;
  assert.equal(solid.walls.length, n + 32);
  // The outer walls face outward from the center of the outline; the walls of a hole face toward its center.
  const hole = C.discShape('L', 0).holes[0];
  for (const w of solid.walls.slice(n, n + 16)) {
    const mid = [(w.points[0][0] + w.points[1][0]) / 2, (w.points[0][1] + w.points[1][1]) / 2];
    assert.ok((hole.at[0] - mid[0]) * w.normal[0] + (hole.at[1] - mid[1]) * w.normal[1] > 0, 'into the hole');
    assert.equal(w.part, 'head');
  }
  assert.equal(solid.caps[0].holes.length, 2);
  assert.equal(solid.caps[0].holes[0].length, 16);
});

test('removing the key reverses each arc about its pivot and brings the back inward at every depth', () => {
  for (const side of C.SIDES) for (let depth = 0; depth <= C.MAX_DEPTH; depth++) {
    const svg = draw('renderSwing', { side, depth, withdrawn:true, lang:'en' });
    assert.equal(Number(svg.getAttribute('data-angle')), -C.swingAngle(side,depth));
    assert.equal(Number(svg.parts('swing-disc')[0].getAttribute('data-pose')), C.poseAngle(side,C.REST));
    for (const part of ['swing-key','swing-contact','swing-rest']) assert.equal(svg.parts(part).length,0);
    for (const part of ['swing-wire','swing-inserted','swing-return']) assert.equal(svg.parts(part).length,1);
    const xs = svg.parts('swing-return')[0].getAttribute('points').split(' ').map(p=>Number(p.split(',')[0]));
    assert.equal(Math.sign(xs[3]-xs[0]), side === 'L' ? 1 : -1);
    const arcStart = s => s.parts('swing-arc')[0].getAttribute('points').split(' ')[0];
    const arcEnd = s => s.parts('swing-head')[0].getAttribute('points').split(' ')[0];
    const keyed = draw('renderSwing',{side,depth,lang:'en'});
    const push = keyed.parts('swing-push')[0].getAttribute('points').split(' ').map(p=>Number(p.split(',')[0]));
    assert.equal(Math.sign(push[3]-push[0]), -Math.sign(xs[3]-xs[0]));
    assert.equal(arcStart(svg),arcEnd(keyed));
    assert.equal(arcEnd(svg),arcStart(keyed));
    assert.equal(svg.parts('swing-inserted')[0].getAttribute('d'),keyed.parts('swing-disc')[0].getAttribute('d'));
  }
});

test('spacers leave passages for both rods, the key and the pin, and a notch for the bar', () => {
  for (const key of ['fit','wrong']) for (const angle of [0,4,90]) {
    const svg=draw('renderStack',{key,angle,q:V.STACK_START});
    const caps=svg.parts('cap-spacer');
    assert.equal(caps.length,3);
    for (const cap of caps) {
      assert.equal(cap.getAttribute('fill-rule'),'evenodd');
      const rims=cap.getAttribute('d').split('M ').slice(1);
      assert.deepEqual(rims.map(path=>path.split(' L ').length),[27,16,16,16,4]);
    }
    for (const part of ['axle','pin','key']) assert.ok(svg.parts('wall-spacer-'+part).length);
    assert.equal(svg.parts('stack-key').length>4,true);
    assert.ok(svg.parts('cap-key').length<=4,'no steps between successive cuts');
  }
});

test('cutaway leaves the opposite pivot rod clear through the full swing without changing the disc model', () => {
  for(const side of ['L','R']) for(let step=0;step<=4;step++) for(let depth=0;depth<=5;depth++){
    const [x,y]=C.pivotOf(side==='L'?'R':'L');
    const model=C.discPose(side,step,depth);
    const {points,parts,holes}=V.stackCutaway(side,step,depth);
    assert.equal(points.length,parts.length);
    assert.equal(parts.filter(p=>p==='shaft-clearance').length,10);
    assert.deepEqual(holes,model.holes);
    assert.deepEqual(C.discPose(side,step,depth),model);
    assert.deepEqual(points.filter((_,i)=>parts[i]==='cut'),model.points.filter((_,i)=>model.parts[i]==='cut'));
    let inside=false;
    points.forEach(([a,b],i)=>{
      const [u,v]=points[(i+1)%points.length], dx=u-a,dy=v-b;
      if((b>y)!==(v>y) && x<a+(y-b)*dx/dy)inside=!inside;
      const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)));
      assert.ok(Math.hypot(a+t*dx-x,b+t*dy-y)>C.DISC.rod);
    });
    assert.equal(inside,false);
  }
});

test('four separate numbers and the entry stay readable as the stack turns', () => {
  const modes = new Set();
  for (const axis of [[0,1,0],[1,0,0],[0,0,1]]) for (let i=0; i<36; i++) {
    const q = V.turn(V.STACK_START,axis,i*10);
    const svg = draw('renderStack',{q,lang:i%2?'en':'ja',key:'wrong',angle:7});
    const mode = svg.parts('stack-index')[0].getAttribute('data-order');
    modes.add(mode);
    assert.equal(svg.parts('stack-entry').length,1);
    const numbers = svg.parts('stack-number');
    assert.deepEqual(numbers.map(n=>num(n,'data-disc')),[1,2,3,4]);
    const centers = numbers.map(n=>n.childNodes[0]);
    for (const a of centers) {
      assert.ok(num(a,'cx')>=20 && num(a,'cx')<=460);
      assert.ok(num(a,'cy')>=-28 && num(a,'cy')<=320);
      for (const b of centers) if (a!==b) {
        assert.ok(Math.hypot(num(a,'cx')-num(b,'cx'),num(a,'cy')-num(b,'cy'))>40);
      }
    }
    assert.equal(svg.parts('stack-guide').length,mode==='depth'?0:4);
  }
  assert.deepEqual([...modes].sort(),['depth','horizontal','vertical']);
});

test('the rear discs do not get pointers through the front disc after a quarter turn', () => {
  const q = V.turn(V.STACK_START,[0,1,0],90);
  const svg = draw('renderStack',{q,key:'fit',lang:'en',angle:90});
  assert.equal(svg.parts('stack-guide').length,0);
  assert.equal(svg.parts('stack-entry')[0].textContent,'Entry (far)');
  assert.equal(svg.parts('stack-near')[0].textContent,'Near');
});

test('the head detail shows the two holes at the same scale only when needed', () => {
  for (const lang of ['ja','en']) {
    const state={q:V.PRESETS.side,highlight:'head',lang};
    const svg=draw('renderDisc',state);
    const detail=svg.parts('pivot-detail')[0];
    assert.equal(detail.getAttribute('pointer-events'),'none');
    assert.equal(detail.all().find(n=>n.tag==='text').textContent,lang==='ja'?'正面・拡大':'Front detail');
    const holes=C.discPose('L',2,0).holes;
    const [pivot,spring]=holes.map(h=>detail.parts('detail-'+h.part)[0]);
    const zoom=num(pivot,'r')/holes[0].r;
    assert.ok(zoom>11.2);
    assert.ok(Math.abs(zoom*holes[1].r-num(spring,'r'))<.001);
    assert.ok(Math.abs(zoom*(holes[0].at[0]-holes[1].at[0])-num(pivot,'cx')+num(spring,'cx'))<.001);
    assert.equal(pivot.getAttribute('fill'),'#ffffff');
    assert.equal(pivot.getAttribute('stroke'),'#c21d7d');
    assert.notEqual(spring.getAttribute('stroke'),pivot.getAttribute('stroke'));
    for (const other of [{highlight:null},{highlight:'spring'},{q:V.PRESETS.front}])
      assert.equal(draw('renderDisc',{...state,...other}).parts('pivot-detail').length,0);
  }
});

test('only the offset disc has a double rim and the cut pointer gives way to the contact ring', () => {
  const svg=new Node('svg');
  for (const [key,angle] of [['wrong',0],['wrong',V.stackLimit('wrong')],['wrong',0],['fit',0]]) {
    V.renderStack(svg,{key,angle,lang:'ja'});
    const before=key==='wrong' && !angle;
    assert.equal(svg.parts('misaligned-number').length,Number(before));
    assert.equal(svg.parts('cut-guide').length,Number(before));
    assert.equal(svg.parts('stack-blocked').length,Number(before));
    assert.equal(svg.parts('stack-contact').length,Number(angle>0));
    if (!before) continue;
    assert.equal(num(svg.parts('misaligned-number')[0].parent,'data-disc'),3);
    const guide=svg.parts('cut-guide')[0];
    assert.equal(num(guide,'data-disc'),3);
    const line=guide.childNodes[0], mark=svg.parts('stack-blocked')[0].childNodes[0];
    assert.equal(num(line,'x1'),num(mark,'cx'));
    assert.equal(num(line,'y1'),num(mark,'cy'));
    assert.ok(num(line,'y2') < num(mark,'cy')-num(mark,'r'));
  }
});
