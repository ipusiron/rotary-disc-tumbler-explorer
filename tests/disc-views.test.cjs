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
const C = context.RotaryCore, D = context.RotaryDiagrams, V = context.RotaryDiscViews;
const draw = (fn, state) => { const svg = new Node('svg'); V[fn](svg, state); return svg; };

test('the disc has the proportions of the front view of the key tab', () => {
  assert.equal(V.DISC.outer, D.FACE.outer);
  assert.equal(V.DISC.cutDepth, D.FACE.cutDepth);
  assert.equal(V.DISC.cutHalf, D.FACE.cutHalf);
  assert.equal(V.DISC.gap, D.FACE.gap);
  assert.equal(V.DISC.free, D.FACE.inner);
  // The hole is a little larger than the key cut across.
  assert.ok(V.DISC.push > D.FACE.keyHalf && V.DISC.holeHalf > D.FACE.keyThick);
  assert.equal(V.KEY.half, D.FACE.keyHalf);
  assert.equal(V.KEY.step, D.FACE.keyStep);
  assert.equal(V.KEY.thick, D.FACE.keyThick);
  assert.equal(V.BAR.half, D.FACE.barHalf);
  // A thin plate.
  assert.ok(V.DISC.thick / V.DISC.outer < .15);
});

test('the outline is a C open at the bottom, with the cut at the top and the hole in the middle', () => {
  for (const side of ['L', 'R']) {
    const f = V.outline(side);
    assert.equal(f.points.length, f.parts.length);
    assert.ok(V.area(f.points) > 0, 'counterclockwise');
    assert.deepEqual([...new Set(f.parts)].sort(), ['cut', 'hole', 'opening', 'push', 'rim']);
    // The cut: the bottom of the notch at the top, CUT_DEPTH below the rim.
    const cut = f.points.filter((p, i) => f.parts[i] === 'cut' || f.parts[(i + f.points.length - 1) % f.points.length] === 'cut');
    assert.ok(cut.some(p => Math.abs(p[1] - (V.DISC.outer - V.DISC.cutDepth) * Math.cos(Math.asin(V.DISC.cutHalf / V.DISC.outer))) < 1e-3));
    // Nothing below the hole between the sides of the opening.
    assert.ok(!f.points.some(p => p[1] < -V.DISC.holeHalf - 1e-6 && Math.abs(p[0]) < 1));
    // The push side: left for a left disc, right for a right disc.
    const i = f.parts.indexOf('push'), a = f.points[i], b = f.points[(i + 1) % f.points.length];
    assert.equal(a[0], b[0]);
    assert.equal(a[0], side === 'L' ? -V.DISC.push : V.DISC.push);
  }
  // The right disc is the mirror image of the left one.
  const l = V.outline('L').points.map(p => [-p[0], p[1]].join()).sort(), r = V.outline('R').points.map(p => p.join()).sort();
  assert.deepEqual(r, l);
});

test('the swing of a disc: deeper swings further, left and right opposite, none at depth 0', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(d => C.swingAngle('L', d)), [0, 8, 16, 24, 32]);
  assert.deepEqual([0, 1, 2, 3, 4].map(d => C.swingAngle('R', d)), [0, -8, -16, -24, -32]);
  assert.ok(Object.is(C.swingAngle('R', 0), 0));
  // The same rule as sample: a disc whose step is 0, under an edge of this depth.
  for (const side of ['L', 'R']) for (let d = 0; d <= 4; d += 1) {
    const key = { left: Array(9).fill(0), right: Array(9).fill(0) };
    key[side === 'L' ? 'left' : 'right'][0] = d;
    const lock = { sides: Array(9).fill(side), steps: Array(9).fill(0) };
    assert.equal(C.swingAngle(side, d), C.sample(key, 1, { lock }).discs[0].angle);
  }
  assert.throws(() => C.swingAngle('X', 1), { name: 'RangeError' });
  assert.throws(() => C.swingAngle('L', 5), { name: 'RangeError' });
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

test('the solid disc: from the front only its face shows; at an angle and from the side its thickness does', () => {
  const front = draw('renderDisc', { q: V.PRESETS.front, lang: 'ja' });
  assert.equal(front.getAttribute('data-view'), 'front');
  assert.equal(front.partsLike('wall-').length, 0);
  assert.equal(front.partsLike('cap-').length, 1);
  for (const view of ['oblique', 'side']) {
    const svg = draw('renderDisc', { q: V.PRESETS[view], lang: 'en' });
    assert.equal(svg.getAttribute('data-view'), view);
    assert.equal(svg.partsLike('cap-').length, 1);
    // The rim, the cut, the hole, and the opening show their walls.
    for (const part of ['rim', 'cut', 'hole', 'opening']) assert.ok(svg.parts('wall-' + part).length > 0, view + ' ' + part);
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
    for (const face of svg.all().filter(n => n.tag === 'polygon' && /^(wall|cap)-/.test(n.getAttribute('data-part') || ''))) {
      const own = face.getAttribute('data-part').endsWith('-' + part);
      assert.equal(face.getAttribute('opacity'), own ? null : '0.3', face.getAttribute('data-part'));
    }
  }
  const plain = draw('renderDisc', { q: V.PRESETS.oblique, highlight: null, lang: 'ja' });
  assert.equal(plain.all().filter(n => n.getAttribute('opacity') === '0.3').length, 0);
});

test('the parts drawing numbers five parts and marks the chosen one', () => {
  const plain = draw('renderParts', { lang: 'ja' });
  assert.deepEqual(plain.parts('part-badge').map(b => b.getAttribute('data-name')), ['cut', 'hole', 'rim', 'opening', 'push']);
  assert.deepEqual(plain.parts('part-badge').map(b => b.childNodes[1].textContent), ['1', '2', '3', '4', '5']);
  assert.equal(plain.parts('parts-mark').length, 0);
  const marked = draw('renderParts', { lang: 'en', highlight: 'push' });
  assert.equal(marked.parts('parts-mark')[0].getAttribute('data-name'), 'push');
  assert.deepEqual(marked.parts('part-badge').map(b => b.getAttribute('data-on')), ['false', 'false', 'false', 'false', 'true']);
});

test('the swing drawings turn each disc by the angle of the core, with an arrow only when it swings', () => {
  for (const side of ['L', 'R']) for (let depth = 0; depth <= 4; depth += 1) {
    const svg = draw('renderSwing', { side, depth, lang: 'ja' });
    assert.equal(Number(svg.getAttribute('data-angle')), C.swingAngle(side, depth));
    assert.equal(Number(svg.parts('swing-disc')[0].getAttribute('data-angle')), C.swingAngle(side, depth));
    assert.equal(svg.parts('swing-arc').length, depth ? 1 : 0);
    assert.equal(svg.parts('swing-rest').length, 1);
  }
});

test('four discs: two left and two right; the key that fits lines up all four cuts, the other leaves disc 3 off', () => {
  const plain = v => JSON.parse(JSON.stringify(v));
  const fit = plain(V.stackDiscs('fit')), wrong = plain(V.stackDiscs('wrong'));
  assert.deepEqual(fit.map(d => d.side), ['L', 'R', 'R', 'L']);
  assert.ok(fit.every(d => d.aligned && d.angle === 0));
  assert.deepEqual(wrong.map(d => d.aligned), [true, true, false, true]);
  assert.equal(wrong[2].offset, -1);
  assert.equal(wrong[2].angle, 8);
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
      assert.equal(g.getAttribute('data-aligned'), String(d.aligned));
    });
    assert.ok(svg.parts('stack-bar').length > 0 && svg.parts('stack-key').length > 0);
    assert.deepEqual(svg.parts('stack-blocked').map(g => g.getAttribute('data-disc')), key === 'fit' ? [] : ['3']);
  }
  // Seen from the back, the order turns around.
  const back = draw('renderStack', { q: V.turn(V.STACK_START, [0, 1, 0], 180), key: 'fit', lang: 'en' });
  assert.deepEqual(back.parts('stack-disc').map(g => Number(g.getAttribute('data-disc'))), [1, 2, 3, 4]);
  assert.equal(back.getAttribute('data-view'), 'custom');
});
