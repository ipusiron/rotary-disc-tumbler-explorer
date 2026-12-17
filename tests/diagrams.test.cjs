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
  removeAttribute(k) { this.attrs.delete(k); }
  appendChild(c) { if (c.parent) c.remove(); c.parent = this; this.childNodes.push(c); return c; }
  insertBefore(c, ref) { if (c.parent) c.remove(); c.parent = this; this.childNodes.splice(this.childNodes.indexOf(ref), 0, c); return c; }
  remove() { if (this.parent) { const list = this.parent.childNodes; list.splice(list.indexOf(this), 1); this.parent = null; } }
  replaceChildren() { this.childNodes.slice().forEach(c => c.remove()); }
  get dataset() { const out = {}; for (const [k, v] of this.attrs) if (k.startsWith('data-')) out[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v; return out; }
  all() { return this.childNodes.flatMap(c => [c, ...c.all()]); }
  querySelector(selector) {
    if (selector === ':scope > rect') return this.childNodes.find(c => c.tag === 'rect') || null;
    const m = selector.match(/^\[([\w-]+)="([^"]+)"\]$/);
    return this.all().find(c => c.getAttribute(m[1]) === m[2]) || null;
  }
  parts(name) { return this.all().filter(c => c.getAttribute('data-part') === name); }
}
const context = { document: { createElementNS: (_, tag) => new Node(tag) } };
context.globalThis = context;
vm.createContext(context);
vm.runInContext(read('core.js'), context);
vm.runInContext(read('diagrams.js'), context);
const C = context.RotaryCore, D = context.RotaryDiagrams;
const base = { key: C.KEYS.B, insertion: 1, angle: 0, selected: 4, lang: 'ja', bar: true };
const draw = (fn, state) => { const svg = new Node('svg'); D[fn](svg, Object.assign({}, base, state)); return svg; };
const num = (node, k) => Number(node.getAttribute(k));

test('the top view draws nine discs with the offsets of the core', () => {
  for (const [name, p] of [['A', 1], ['B', 1], ['C', 1], ['B', 0], ['A', .43]]) {
    const svg = draw('renderTop', { key: C.KEYS[name], insertion: p });
    const groups = svg.all().filter(n => n.getAttribute('data-disc'));
    assert.equal(groups.length, 9);
    const model = C.sample(C.KEYS[name], p);
    groups.forEach((g, i) => {
      assert.equal(Number(g.getAttribute('data-offset')), Number(model.discs[i].offset.toFixed(3)));
      assert.equal(g.getAttribute('data-side'), C.LOCK.sides[i]);
    });
  }
});

test('in the top view the gap of each disc sits one unit per step from the line under the bar', () => {
  const T = D.TOP;
  for (const name of ['A', 'B', 'C']) {
    const svg = draw('renderTop', { key: C.KEYS[name] });
    const model = C.sample(C.KEYS[name], 1);
    svg.all().filter(n => n.getAttribute('data-disc')).forEach((g, i) => {
      const strips = g.parts('disc-strip');
      assert.equal(strips.length, 2);
      const gapTop = num(strips[0], 'y') + num(strips[0], 'height'), gapBottom = num(strips[1], 'y');
      const sign = C.LOCK.sides[i] === 'L' ? 1 : -1;
      assert.ok(Math.abs((gapTop + gapBottom) / 2 - (T.guide + sign * model.discs[i].offset * T.unit)) < 1e-6);
      assert.ok(Math.abs(gapBottom - gapTop - T.notch) < 1e-6);
    });
  }
});

test('the bar and the groove of the housing are drawn only with the bar; the bar drops only into lined-up cuts', () => {
  const on = draw('renderTop', {});
  assert.equal(on.parts('bar-top').length, 1);
  assert.equal(on.parts('bar-groove-top').length, 1);
  assert.equal(on.parts('bar-top')[0].getAttribute('data-drop'), '0');
  assert.equal(draw('renderTop', { angle: 5 }).parts('bar-top')[0].getAttribute('data-drop'), '0.5');
  assert.equal(draw('renderTop', { angle: 90 }).parts('bar-top')[0].getAttribute('data-drop'), '1');
  // Key A cannot turn with the bar, so the bar never drops for it.
  assert.equal(draw('renderTop', { key: C.KEYS.A, angle: 90 }).parts('bar-top')[0].getAttribute('data-drop'), '0');
  const off = draw('renderTop', { bar: false });
  assert.equal(off.parts('bar-top').length, 0);
  assert.equal(off.parts('bar-groove-top').length, 0);
  assert.equal(off.parts('bar-line').length, 0);
  assert.equal(off.parts('no-bar-top').length, 1);
  const front = draw('renderFront', { bar: false });
  assert.equal(front.parts('bar-front').length, 0);
  assert.equal(front.parts('bar-groove-front').length, 0);
  assert.equal(draw('renderFront', {}).parts('bar-groove-front').length, 1);
});

test('the front view swings the disc by offset x 8 degrees and shows the swing', () => {
  for (const [name, angle, words] of [['B', 0, '振れ：0°'], ['A', 8, '振れ：時計回りに8°'], ['C', -8, '振れ：反時計回りに8°']]) {
    const svg = draw('renderFront', { key: C.KEYS[name] });
    assert.equal(Number(svg.parts('disc-turning')[0].getAttribute('data-angle')), angle);
    assert.equal(svg.parts('swing-angle')[0].textContent, words);
  }
  // No key: disc 2 (right, step 0) swings 40 degrees the other way.
  const rest = draw('renderFront', { insertion: 0, selected: 1 });
  assert.equal(Number(rest.parts('disc-turning')[0].getAttribute('data-angle')), -40);
  assert.equal(rest.parts('key-section').length, 0);
});

test('the front view turns the plug, and the bar drops by the depth of the cut', () => {
  const svg = draw('renderFront', { angle: 90 });
  assert.equal(svg.parts('plug-turning')[0].getAttribute('transform'), 'rotate(90 250 222)');
  assert.equal(Number(svg.parts('bar-front')[0].getAttribute('data-drop')), D.FACE.cutDepth);
  assert.equal(Number(draw('renderFront', {}).parts('bar-front')[0].getAttribute('data-drop')), 0);
  // The dropped bar stays inside the shear line (its tip at the radius of the plug or less).
  const F = D.FACE;
  assert.ok(F.outer - F.cutDepth + F.barBody + F.barTip <= F.plug);
  assert.ok(F.outer + F.barBody + F.barTip > F.plug);
});

test('the dummy grooves follow the steps of the disc', () => {
  for (let i = 0; i < 9; i += 1) {
    const svg = draw('renderFront', { selected: i });
    const names = svg.parts('dummy-groove-front').map(n => n.getAttribute('data-groove')).sort();
    const g = C.grooves(C.LOCK.steps[i]);
    assert.deepEqual(names, ['A', 'C'].filter(x => g[x]));
  }
});

test('the key in the top view is the profile of the core and works as a slider', () => {
  const svg = draw('renderTop', { insertion: .5 });
  const key = svg.querySelector('[data-part="key-shape"]');
  assert.equal(key.getAttribute('role'), 'slider');
  assert.equal(key.getAttribute('aria-valuenow'), '50');
  const blade = svg.parts('key-blade')[0];
  const T = D.TOP, x = T.x0 + C.TIP * (.5 - 1) * T.sx;
  const d = blade.getAttribute('d');
  // The left edge (upper side) passes through each flat of the key.
  C.POSITIONS.forEach((px, i) => {
    const y = Number((T.keyY - (T.keyHalf - C.KEYS.B.left[i] * T.keyStep)).toFixed(3));
    assert.ok(d.includes(Number((x + (px - C.CUT_FLAT) * T.sx).toFixed(3)) + ' ' + y), 'left flat ' + (i + 1));
  });
  assert.equal(svg.all().filter(n => n.getAttribute('data-disc-select') !== null).length, 9);
});

test('labels switch with the language', () => {
  const en = draw('renderFront', { lang: 'en' });
  assert.equal(en.parts('front-heading')[0].textContent, 'Disc 5 (left) · 0°');
  assert.equal(draw('renderFront', {}).parts('front-heading')[0].textContent, '5番のディスク（左）　0°');
  for (const svg of [en, draw('renderTop', { lang: 'en' })]) {
    for (const node of svg.all()) assert.doesNotMatch(node.textContent, /[ぁ-んァ-ヶ一-龠]/);
  }
});
