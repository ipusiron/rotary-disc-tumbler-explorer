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
const round3 = v => Number(v.toFixed(3)) + 0;
// The scale of the side view: one model unit in px.
const sideScale = () => (D.STACK.side.guide - D.STACK.side.plug[0]) / C.PLUG_RADIUS;
const sideY = y => D.STACK.side.guide - y * sideScale();
const polygon = node => node.getAttribute('points').split(' ').map(p => p.split(',').map(Number));

test('the side view draws nine discs with the offsets of the core', () => {
  for (const [name, p] of [['A', 1], ['B', 1], ['C', 1], ['B', 0], ['A', .43]]) {
    const svg = draw('renderStack', { key: C.KEYS[name], insertion: p });
    const groups = svg.all().filter(n => n.getAttribute('data-disc'));
    assert.equal(groups.length, 9);
    const model = C.sample(C.KEYS[name], p);
    groups.forEach((g, i) => {
      assert.equal(Number(g.getAttribute('data-offset')), Number(model.discs[i].offset.toFixed(3)));
      assert.equal(g.getAttribute('data-side'), C.LOCK.sides[i]);
    });
  }
});

test('in the side view each disc is a head on the rod and a lower arm over the bar; only a lined-up disc has the gap of its cut', () => {
  const A = D.STACK.side;
  for (const [name, cuts] of [['A', 8], ['B', 9], ['C', 8]]) {
    const svg = draw('renderStack', { key: C.KEYS[name] });
    const model = C.sample(C.KEYS[name], 1);
    assert.equal(svg.parts('disc-head').length, 9);
    assert.equal(svg.parts('disc-arm').length, 9);
    assert.equal(svg.parts('disc-cut').length, cuts);
    assert.equal(svg.parts('disc-strip').length, 0);
    svg.all().filter(n => n.getAttribute('data-disc')).forEach((g, i) => {
      const head = g.parts('disc-head')[0], arm = g.parts('disc-arm')[0], cut = g.parts('disc-cut');
      // The head from the top of the disc to the upper lip of the mouth; the arm from the relief to the lower edge.
      assert.ok(Math.abs(num(head, 'y') - sideY(C.DISC.section.head[1])) < 1e-6);
      assert.ok(Math.abs(num(head, 'y') + num(head, 'height') - sideY(C.DISC.section.head[0])) < 1e-6);
      assert.ok(Math.abs(num(arm, 'y') - sideY(C.DISC.section.arm[1])) < 1e-6);
      assert.ok(Math.abs(num(arm, 'y') + num(arm, 'height') - sideY(-C.DISC_BOTTOM)) < 1e-6);
      // The key passes through the mouth, between the head and the arm.
      assert.ok(num(head, 'y') + num(head, 'height') < A.guide - A.keyThick && num(arm, 'y') > A.guide + A.keyThick);
      assert.equal(cut.length, model.discs[i].aligned ? 1 : 0);
      if (cut.length) {
        assert.ok(Math.abs(num(cut[0], 'y') - sideY(-(C.DISC_BOTTOM - C.CUT_DEPTH))) < 1e-6);
        assert.ok(Math.abs(num(cut[0], 'y') + num(cut[0], 'height') - sideY(-C.DISC_BOTTOM)) < 1e-6);
        assert.ok(Math.abs(num(cut[0], 'y') - 225.6) < .1 && Math.abs(num(cut[0], 'y') + num(cut[0], 'height') - 233.7) < .1);
      }
      assert.equal(g.parts('aligned-mark').length, model.discs[i].aligned ? 2 : 0);
    });
  }
  // The line of the cuts runs through the middle of the gaps.
  const line = draw('renderStack', {}).parts('bar-line')[0];
  assert.ok(Math.abs(num(line, 'y1') - sideY(-(C.DISC_BOTTOM - C.CUT_DEPTH / 2))) < 1e-3);
});

test('the side view is a section at the bar: spacers, the pivot rod, the tumbler springs, the backup pin, the two coil springs, and the bar below the discs', () => {
  const A = D.STACK.side, S = D.STACK;
  const svg = draw('renderStack', {});
  assert.equal(svg.parts('spacer-side').length, 8);
  assert.equal(svg.parts('rod-side').length, 1);
  assert.equal(svg.parts('pin-side').length, 1);
  assert.equal(svg.parts('tumbler-spring-side').length, 9);
  assert.equal(svg.parts('bar-spring-side').length, 2);
  // The spacers sit between the discs, from the top of the plug down to the slot of the bar.
  svg.parts('spacer-side').forEach((r, i) => {
    assert.ok(Math.abs(num(r, 'x') + num(r, 'width') / 2 - (S.x0 + (C.POSITIONS[i] + 7) * S.sx)) < 1e-6);
    assert.ok(Math.abs(num(r, 'y') - sideY(C.DISC.spacer.radius)) < 1e-6);
    assert.ok(Math.abs(num(r, 'y') + num(r, 'height') - sideY(-C.DISC_BOTTOM)) < 1e-6);
    assert.ok(num(r, 'y') > A.plug[0]);
  });
  // The rod at the height of the pivot, through the heads; the pin under the key.
  const rod = svg.parts('rod-side')[0];
  assert.ok(Math.abs(num(rod, 'y1') - sideY(C.DISC.pivot[1])) < 1e-6 && num(rod, 'y1') === num(rod, 'y2'));
  const head = svg.parts('disc-head')[0];
  assert.ok(num(rod, 'y1') > num(head, 'y') && num(rod, 'y1') < num(head, 'y') + num(head, 'height'));
  const pin = svg.parts('pin-side')[0];
  assert.ok(num(pin, 'y') > A.guide + A.keyThick && num(pin, 'y') + num(pin, 'height') < num(svg.parts('disc-arm')[0], 'y'));
  // The bar lies below the discs (the lower half of the plug), its inner face BAR_GAP under the lower edges.
  const bar = svg.parts('bar-side')[0].childNodes[0];
  assert.ok(num(bar, 'y') > A.guide);
  assert.ok(Math.abs(num(bar, 'y') - sideY(-(C.DISC_BOTTOM + C.BAR_GAP))) < 1e-6);
  assert.ok(Math.abs(num(bar, 'y') + num(bar, 'height') - sideY(-(C.DISC_BOTTOM + C.BAR_GAP + C.BAR_SIZE))) < 1e-6);
  // The groove of the housing is beyond the plug, under the tip of the bar.
  const groove = svg.parts('bar-groove-side')[0];
  assert.equal(num(groove, 'y'), A.plug[1]);
  assert.ok(num(groove, 'y') + num(groove, 'height') <= A.housing[1]);
  // The coil springs stand between the arms and the bar.
  for (const spring of svg.parts('bar-spring-side')) {
    const seat = num(spring.childNodes[0], 'y1');
    assert.ok(Math.abs(seat - sideY(-C.SPRING_SEAT)) < 1e-6 && seat > A.guide && seat < num(bar, 'y'));
  }
  // Without the bar: no bar, no groove, no springs, no line, a note instead.
  const off = draw('renderStack', { bar: false });
  assert.equal(off.parts('bar-spring-side').length, 0);
  assert.equal(off.parts('spacer-side').length, 8);
  assert.equal(off.parts('no-bar-side').length, 1);
});

test('the bar and the groove of the housing are drawn only with the bar; the bar goes in only when the cuts are lined up', () => {
  const on = draw('renderStack', {});
  assert.equal(on.parts('bar-side').length, 1);
  assert.equal(on.parts('bar-groove-side').length, 1);
  assert.equal(on.parts('bar-side')[0].getAttribute('data-drop'), '0');
  assert.equal(draw('renderStack', { angle: C.BAR_WEDGE / 2 }).parts('bar-side')[0].getAttribute('data-drop'), '0.5');
  assert.equal(draw('renderStack', { angle: 90 }).parts('bar-side')[0].getAttribute('data-drop'), '1');
  // Key A turns the plug only to where the bar meets the lower edge of disc 5.
  const stop = C.stopAngle(C.sample(C.KEYS.A, 1));
  assert.equal(Number(draw('renderStack', { key: C.KEYS.A, angle: stop.angle }).parts('bar-side')[0].getAttribute('data-drop')), Number((stop.travel / C.BAR_TRAVEL).toFixed(3)));
  const off = draw('renderStack', { bar: false });
  assert.equal(off.parts('bar-side').length, 0);
  assert.equal(off.parts('bar-groove-side').length, 0);
  assert.equal(off.parts('bar-line').length, 0);
  assert.equal(off.parts('bar-track').length, 0);
  assert.equal(off.parts('no-bar-side').length, 1);
  const front = draw('renderFront', { bar: false });
  assert.equal(front.parts('bar-front').length, 0);
  assert.equal(front.parts('bar-groove-front').length, 0);
  assert.equal(front.parts('bar-slot').length, 0);
  assert.equal(draw('renderFront', {}).parts('bar-groove-front').length, 1);
});

test('the front view turns the disc about its pivot into its pose and shows the swing from the far end', () => {
  const F = D.FACE;
  for (const [name, pose, words] of [['B', 9, '振れ：時計回りに6°'], ['A', 12, '振れ：時計回りに3°'], ['C', 6, '振れ：時計回りに9°']]) {
    const svg = draw('renderFront', { key: C.KEYS[name] });
    const turning = svg.parts('disc-turning')[0];
    assert.equal(Number(turning.getAttribute('data-angle')), pose);
    assert.equal(Number(turning.getAttribute('data-swing')), pose - 15);
    // Turned about the pivot of a left disc (screen rotation is clockwise, so the sign turns around).
    assert.equal(turning.getAttribute('transform'), 'rotate(' + (-pose) + ' ' + round3(F.cx + C.pivotOf('L')[0] * F.s) + ' ' + round3(F.cy - C.pivotOf('L')[1] * F.s) + ')');
    assert.equal(svg.parts('swing-angle')[0].textContent, words);
  }
  // No key: disc 2 (right, step 0) rests at its far end, 15 degrees the other way, and swings 0.
  const rest = draw('renderFront', { insertion: 0, selected: 1 });
  assert.equal(Number(rest.parts('disc-turning')[0].getAttribute('data-angle')), -15);
  assert.equal(rest.parts('swing-angle')[0].textContent, '振れ：0°');
  assert.equal(rest.parts('key-section').length, 0);
  assert.match(rest.parts('disc-turning')[0].getAttribute('transform'), new RegExp('^rotate\\(15 ' + round3(F.cx + C.pivotOf('R')[0] * F.s) + ' '));
  // English words.
  assert.equal(draw('renderFront', { lang: 'en' }).parts('swing-angle')[0].textContent, 'Swing: 6° clockwise');
});

test('the front view draws the disc as a C with two holes, on its rod, with the spring, the pin, the spacer, and the slot', () => {
  for (let i = 0; i < 9; i += 1) {
    const svg = draw('renderFront', { selected: i });
    for (const part of ['axis-rod', 'backup-pin', 'tumbler-spring', 'spacer-front', 'bar-slot', 'disc-front', 'plug-front', 'housing-front', 'shear-line-front']) assert.equal(svg.parts(part).length, 1, part);
    const F = D.FACE, side = C.LOCK.sides[i], pivot = C.pivotOf(side);
    const disc = svg.parts('disc-front')[0];
    assert.equal(disc.getAttribute('fill-rule'), 'evenodd');
    // The outline and the two holes: three closed subpaths.
    assert.equal((disc.getAttribute('d').match(/Z/g) || []).length, 3);
    // The rod is at the pivot of this side; the pin under the key; the slot straight below.
    const rod = svg.parts('axis-rod')[0];
    assert.ok(Math.abs(num(rod, 'cx') - (F.cx + pivot[0] * F.s)) < 1e-6 && Math.abs(num(rod, 'cy') - (F.cy - pivot[1] * F.s)) < 1e-6);
    const pin = svg.parts('backup-pin')[0];
    assert.ok(Math.abs(num(pin, 'cx') - F.cx) < 1e-6 && Math.abs(num(pin, 'cy') - (F.cy + 2.55 * F.s)) < 1e-6);
    const slot = svg.parts('bar-slot')[0];
    assert.ok(Math.abs(num(slot, 'x') + num(slot, 'width') / 2 - F.cx) < 1e-6 && num(slot, 'y') > F.cy);
    assert.ok(Math.abs(num(slot, 'y') - (F.cy + C.DISC_BOTTOM * F.s)) < 1e-6 && Math.abs(num(slot, 'y') + num(slot, 'height') - (F.cy + C.PLUG_RADIUS * F.s)) < 1e-6);
    // The spring runs along the wall on the side of the back of the disc (left for a left disc).
    const spring = svg.parts('tumbler-spring')[0].getAttribute('d').match(/-?\d+(\.\d+)?/g).map(Number);
    const endX = spring[spring.length - 2];
    assert.ok(side === 'L' ? endX < F.cx : endX > F.cx, 'spring of disc ' + (i + 1));
  }
});

test('the front view turns the plug, and the bar goes into the cuts by BAR_TRAVEL from its rest at the bottom', () => {
  const F = D.FACE;
  const svg = draw('renderFront', { angle: 90 });
  assert.equal(svg.parts('plug-turning')[0].getAttribute('transform'), 'rotate(90 250 222)');
  assert.equal(Number(svg.parts('bar-front')[0].getAttribute('data-drop')), C.BAR_TRAVEL);
  const rest = draw('renderFront', {});
  assert.equal(Number(rest.parts('bar-front')[0].getAttribute('data-drop')), 0);
  // At rest the tip of the bar is at the apex of the groove, below the shear line; it is the lowest point.
  const pts = polygon(rest.parts('bar-front')[0]);
  assert.ok(Math.abs(Math.max(...pts.map(p => p[1])) - (F.cy + (C.DISC_BOTTOM + C.BAR_GAP + C.BAR_SIZE) * F.s)) < 1e-6);
  assert.ok(Math.abs(Math.max(...pts.map(p => p[1])) - (F.cy + 12.8 * F.s)) < 1e-6);
  assert.ok(Math.abs(Math.min(...pts.map(p => p[1])) - (F.cy + (C.DISC_BOTTOM + C.BAR_GAP) * F.s)) < 1e-6);
  // The bar in the cuts stays inside the shear line; at rest its tip is across it.
  assert.ok(C.DISC_BOTTOM + C.BAR_GAP + C.BAR_SIZE - C.BAR_TRAVEL <= C.PLUG_RADIUS);
  assert.ok(C.DISC_BOTTOM + C.BAR_GAP + C.BAR_SIZE > C.PLUG_RADIUS);
  // The groove of the housing opens downward, under the bar: all of it near or beyond the shear line below the center.
  const groove = polygon(rest.parts('bar-groove-front')[0]);
  assert.ok(groove.every(p => p[1] > F.cy + (C.PLUG_RADIUS - 1) * F.s));
  assert.ok(Math.abs(Math.max(...groove.map(p => p[1])) - (F.cy + 12.8 * F.s)) < 1e-6, 'the apex is where the tip of the bar rests');
});

test('the dummy grooves follow the steps of the disc (only when they are switched on)', () => {
  for (let i = 0; i < 9; i += 1) {
    assert.equal(draw('renderFront', { selected: i }).parts('dummy-groove-front').length, 0);
    assert.equal(draw('renderStack', { selected: i }).parts('dummy-groove-side').length, 0);
    const svg = draw('renderFront', { selected: i, dummy: true });
    const names = svg.parts('dummy-groove-front').map(n => n.getAttribute('data-groove')).sort();
    const g = C.grooves(C.LOCK.steps[i]);
    assert.deepEqual(names, ['A', 'C'].filter(x => g[x]));
  }
});

test('from the bar side, the key is the profile of the core with the right edge on the upper side, and works as a slider', () => {
  const svg = draw('renderStack', { insertion: .5 });
  const key = svg.querySelector('[data-part="key-shape"]');
  assert.equal(key.getAttribute('role'), 'slider');
  assert.equal(key.getAttribute('aria-valuenow'), '50');
  const S = D.STACK, B = S.top, x = S.x0 + C.TIP * (.5 - 1) * S.sx;
  const keyHalf = C.KEY.half * B.unit, keyStep = C.KEY.step * B.unit;
  const d = svg.parts('key-blade')[0].getAttribute('d');
  C.POSITIONS.forEach((px, i) => {
    const at = Number((x + (px - C.CUT_FLAT) * S.sx).toFixed(3));
    const up = Number((B.keyY - (keyHalf - C.KEYS.B.right[i] * keyStep)).toFixed(3));
    const down = Number((B.keyY + (keyHalf - C.KEYS.B.left[i] * keyStep)).toFixed(3));
    assert.ok(d.includes(at + ' ' + up), 'right edge (upper side) at ' + (i + 1));
    assert.ok(d.includes(at + ' ' + down), 'left edge (lower side) at ' + (i + 1));
  });
  // The blade is wide: wider than the pitch of the discs. Under the discs it is pale.
  assert.ok(2 * keyHalf > 14 * S.sx);
  assert.equal(svg.parts('key-blade')[0].getAttribute('fill-opacity'), '0.55');
  // The key is also seen edge-on in the side view, as a thin strip that can be dragged.
  const thin = svg.parts('key-edge-on')[0];
  assert.equal(thin.getAttribute('data-key-drag'), 'true');
  assert.ok(Number(svg.parts('key-thin')[0].getAttribute('height')) <= 2 * S.side.keyThick);
  assert.ok(Math.abs(Number(svg.parts('key-thin')[0].getAttribute('height')) - 2 * C.KEY.thick * sideScale()) < 1e-6);
});

test('from the bar side, the lower arm of each disc lies across the key with its cut where the core puts it, and a dot on the edge it reads', () => {
  const B = D.STACK.top;
  for (const [name, p] of [['A', 0], ['A', .6], ['A', 1], ['B', 1]]) {
    const svg = draw('renderStack', { key: C.KEYS[name], insertion: p });
    const model = C.sample(C.KEYS[name], p);
    svg.all().filter(n => n.getAttribute('data-disc-top')).forEach((g, i) => {
      const disc = model.discs[i];
      const across = g.parts('disc-across')[0], cut = g.parts('disc-cut-top')[0];
      assert.equal(g.parts('disc-tab').length, 0);
      // The band spans the arm (the part of the outline below the pin) in the pose of this depth.
      const arm = C.discPose(disc.side, disc.step, disc.depth).points.filter(q => q[1] < -5).map(q => q[0]);
      const x0 = Math.min(...arm), x1 = Math.max(...arm);
      assert.ok(Math.abs(num(across, 'data-x0') - x0) < 1e-3 && Math.abs(num(across, 'data-x1') - x1) < 1e-3);
      assert.ok(Math.abs(num(across, 'y') - (B.keyY - x1 * B.unit)) < 1e-3);
      assert.ok(Math.abs(num(across, 'y') + num(across, 'height') - (B.keyY - x0 * B.unit)) < 1e-3);
      // Inside the plug.
      assert.ok(num(across, 'y') > B.plug[0] && num(across, 'y') + num(across, 'height') < B.plug[1], name + ' ' + p + ' disc ' + (i + 1));
      // The cut: a notch CUT_WIDTH wide at the x the core gives (up on the page is +x).
      const dx = C.cutCenter(disc.side, disc.step, disc.depth)[0];
      assert.ok(Math.abs(num(cut, 'data-dx') - dx) < 1e-3);
      assert.ok(Math.abs(num(cut, 'y') - (B.keyY - (dx + C.CUT_HALF) * B.unit)) < 1e-3);
      assert.ok(Math.abs(num(cut, 'height') - C.CUT_WIDTH * B.unit) < 1e-6);
      if (disc.aligned) assert.ok(Math.abs(num(cut, 'y') + num(cut, 'height') / 2 - B.keyY) < 1e-3, 'a lined-up cut is on the line of the bar');
      // The dot where the key pushes: on the lower side for a left disc, the upper side for a right disc.
      assert.equal(g.parts('key-contact').length, disc.touching ? 1 : 0);
      if (disc.touching) {
        const dot = g.parts('key-contact')[0];
        assert.ok(Math.abs(num(dot, 'cy') - (B.keyY + (disc.side === 'L' ? 1 : -1) * C.keyEdge(disc.depth) * B.unit)) < 1e-3);
      }
    });
    // The line of the bar is the middle of the key; with key B every cut is on it.
    const track = svg.parts('bar-track')[0];
    assert.equal(num(track, 'y1'), B.keyY);
    if (name === 'B' && p === 1) for (const cut of svg.parts('disc-cut-top')) assert.equal(num(cut, 'data-dx'), 0);
  }
  // The notes on the edges: the right edge above the key (at the back), the left edge below (at the entrance).
  const svg = draw('renderStack', {});
  assert.ok(num(svg.parts('edge-name-right')[0], 'y') < B.keyY && num(svg.parts('edge-name-left')[0], 'y') > B.keyY);
  assert.ok(num(svg.parts('edge-name-right')[0], 'x') > D.STACK.x0 + 400 && num(svg.parts('edge-name-left')[0], 'x') < D.STACK.x0 + 20);
  assert.equal(svg.parts('edge-name-right')[0].textContent, '↑右');
  assert.equal(svg.parts('edge-name-left')[0].textContent, '↓左');
  assert.equal(svg.parts('spacer-top').length, 8);
  // Turning the plug: the line of the bar is drawn solid.
  assert.equal(draw('renderStack', { angle: 45 }).parts('bar-track')[0].getAttribute('stroke-dasharray'), 'none');
});

test('the two views share the x of each disc, and each disc column is a tall hit area', () => {
  const svg = draw('renderStack', {});
  const S = D.STACK;
  const columns = svg.parts('disc-column');
  assert.equal(columns.length, 9);
  C.POSITIONS.forEach((px, i) => {
    const x = S.x0 + px * S.sx;
    const head = svg.all().filter(n => n.getAttribute('data-disc') === String(i + 1))[0].parts('disc-head')[0];
    assert.ok(Math.abs(num(head, 'x') + num(head, 'width') / 2 - x) < 1e-6);
    const across = svg.all().filter(n => n.getAttribute('data-disc-top') === String(i + 1))[0].parts('disc-across')[0];
    assert.ok(Math.abs(num(across, 'x') + num(across, 'width') / 2 - x) < 1e-6);
    assert.ok(Math.abs(num(columns[i], 'x') + num(columns[i], 'width') / 2 - x) < 1e-6);
    // From the top of the side view to the bottom of the view from the bar side.
    assert.equal(num(columns[i], 'y'), S.hit[0]);
    assert.equal(num(columns[i], 'y') + num(columns[i], 'height'), S.hit[1]);
    assert.equal(columns[i].parent.getAttribute('data-disc-select'), String(i));
    assert.equal(columns[i].parent.getAttribute('role'), 'button');
  });
  // The columns lie under the key, so the key is drawn after them.
  const order = svg.all();
  assert.ok(order.indexOf(columns[8]) < order.indexOf(svg.querySelector('[data-part="key-shape"]')));
  assert.ok(order.indexOf(columns[8]) < order.indexOf(svg.parts('key-edge-on')[0]));
  // Narrow and wide windows.
  assert.equal(svg.getAttribute('viewBox'), D.STACK_VIEW.crop);
  assert.equal(draw('renderStack', { crop: false }).getAttribute('viewBox'), D.STACK_VIEW.full);
});

test('the front view names the disc once, shows the swing once, and the plug angle only while turned', () => {
  const still = draw('renderFront', { key: C.KEYS.A });
  assert.equal(still.parts('plug-angle').length, 0);
  assert.equal(still.all().filter(n => /°/.test(n.textContent)).length, 1);
  const turned = draw('renderFront', { angle: 90 });
  assert.equal(turned.parts('plug-angle')[0].textContent, '内筒：90°');
  assert.equal(turned.parts('swing-angle')[0].textContent, '振れ：時計回りに6°');
  // The leader to the bar ends on the body of the bar, turned with the plug.
  for (const angle of [0, 45, 90]) {
    const svg = draw('renderFront', { angle });
    const leader = svg.parts('bar-leader')[0];
    const F = D.FACE, a = angle * Math.PI / 180;
    const bx = -C.BAR_HALF, by = -(C.DISC_BOTTOM + C.BAR_GAP + C.BAR_NECK + (C.BAR_BODY - C.BAR_NECK) / 2) + C.barDrop(angle) * C.BAR_TRAVEL;
    const dx = bx * F.s, dy = -by * F.s;
    assert.ok(Math.abs(num(leader, 'x2') - (F.cx + dx * Math.cos(a) - dy * Math.sin(a))) < .01);
    assert.ok(Math.abs(num(leader, 'y2') - (F.cy + dx * Math.sin(a) + dy * Math.cos(a))) < .01);
  }
});

test('labels switch with the language', () => {
  const en = draw('renderFront', { lang: 'en' });
  assert.equal(en.parts('front-heading')[0].textContent, 'Disc 5 (left)');
  assert.equal(draw('renderFront', {}).parts('front-heading')[0].textContent, '5番のディスク（左）');
  for (const svg of [en, draw('renderStack', { lang: 'en' })]) {
    for (const node of svg.all()) assert.doesNotMatch(node.textContent, /[ぁ-んァ-ヶ一-龠]/);
  }
});

// The front view: the middle of the bar polygon (drawn in the turning plug),
// turned by the angle, as a distance below the center of the plug in model
// units (the bar lies at the bottom).
const frontDepth = angle => {
  const F = D.FACE, svg = draw('renderFront', { angle });
  const pts = polygon(svg.parts('bar-front')[0]);
  const ys = pts.map(p => p[1]), xs = pts.map(p => p[0]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2 - F.cx, my = (Math.min(...ys) + Math.max(...ys)) / 2 - F.cy;
  const rot = svg.parts('plug-turning')[0].getAttribute('transform');
  assert.equal(rot, 'rotate(' + Number(angle.toFixed(3)) + ' ' + F.cx + ' ' + F.cy + ')');
  const a = angle * Math.PI / 180;
  const y = mx * Math.sin(a) + my * Math.cos(a);
  return y / F.s;
};

test('turning: the bar in the side view and in the front view follow the same angle of the plug', () => {
  const A = D.STACK.side, F = D.FACE;
  assert.equal(C.BAR_WEDGE, 20);
  const outline = D.grooveOutline();
  // Distance from a point to the outline of the groove (its walls).
  const toWall = (x, y) => Math.min(...outline.map((p, i) => {
    const q = outline[(i + 1) % outline.length], dx = q[0] - p[0], dy = q[1] - p[1];
    const k = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - p[0] - k * dx, y - p[1] - k * dy);
  }));
  let lastSide = Infinity;
  for (let angle = 0; angle <= 90; angle += 0.5) {
    const drop = C.barDrop(angle);
    assert.ok(Math.abs(drop - Math.min(1, angle / C.BAR_WEDGE)) < 1e-12);
    const side = draw('renderStack', { angle }).parts('bar-side')[0];
    const front = draw('renderFront', { angle }).parts('bar-front')[0];
    assert.equal(Number(side.getAttribute('data-drop')), Number(drop.toFixed(3)));
    assert.equal(Number(front.getAttribute('data-drop')), Number((drop * C.BAR_TRAVEL).toFixed(3)));
    // The side view shows the depth of the middle of the bar below the line of
    // the key that the front view draws (proportional, each on the scale of its own plug).
    const y = num(side.childNodes[0], 'y') + num(side.childNodes[0], 'height') / 2;
    const sideDepth = (y - A.guide) / sideScale();
    assert.ok(Math.abs(sideDepth - frontDepth(angle)) < 1e-3, 'depths at ' + angle);
    assert.ok(Math.abs(sideDepth - C.barCenter(angle).height) < 1e-3);
    // Going forward the bar in the side view only rises toward the line of the key, and keeps rising to 90 degrees.
    assert.ok(y <= lastSide + 1e-9);
    if (angle > 0) assert.ok(y < lastSide, 'still moving at ' + angle);
    lastSide = y;
    // In the front view the tip of the bar slides along the wall of the V-shaped
    // groove (it does not jump): while it is still in the groove, it is on the wall.
    const r = D.barTipRadius(drop), a = angle * Math.PI / 180;
    if (angle > 0 && r >= F.plug) assert.ok(toWall(-r * Math.sin(a), -r * Math.cos(a)) < .02, 'tip on the wall at ' + angle);
  }
  // The tip of the bar comes inside the shear line where its radius equals the radius of the plug:
  // at 0.842 of the travel, 16.84 degrees of the wedge. Half a degree before that it is still
  // across the shear line, half a degree after it is inside, and at the end of the wedge too.
  const crossing = C.BAR_WEDGE * (C.DISC_BOTTOM + C.BAR_GAP + C.BAR_SIZE - C.PLUG_RADIUS) / C.BAR_TRAVEL;
  assert.ok(Math.abs(crossing - 16.842) < .01, crossing);
  assert.ok(Math.abs(D.barTipRadius(C.barDrop(crossing)) - F.plug) < 1e-9);
  assert.ok(D.barTipRadius(C.barDrop(crossing - .5)) > F.plug);
  assert.ok(D.barTipRadius(C.barDrop(crossing + .5)) < F.plug);
  assert.ok(D.barTipRadius(1) <= F.plug);
  // Turning back retraces the same positions, in both drawings.
  for (let angle = 90; angle >= 0; angle -= 2.5) {
    const side = draw('renderStack', { angle }).parts('bar-side')[0];
    assert.ok(Math.abs(Number(side.getAttribute('data-height')) - Number(frontDepth(angle).toFixed(3))) < 2e-3);
  }
  // At 90 degrees the bar is level with the middle of the plug (the line of the key) in both.
  assert.ok(Math.abs(frontDepth(90)) < 1e-9);
  // The bar of the front view has its middle at BAR_REST_CENTER at rest.
  assert.ok(Math.abs(frontDepth(0) - C.BAR_REST_CENTER) < 1e-9);
  assert.ok(Math.abs(C.DISC_BOTTOM + C.BAR_GAP + C.BAR_SIZE / 2 - C.BAR_REST_CENTER) < 1e-12);
  assert.equal(C.BAR_BODY + C.BAR_TIP, C.BAR_SIZE);
});

test('geometry of the stacked drawing: titles, frames, numbers, and the margin on the right', () => {
  const S = D.STACK, A = S.side, B = S.top;
  const box = view => { const v = view.split(' ').map(Number); return { x: v[0], y: v[1], right: v[0] + v[2], bottom: v[1] + v[3] }; };
  assert.deepEqual(JSON.parse(JSON.stringify([A.title, A.housing, B.title, B.housing, S.numberY])), [32, [52, 284], 406, [420, 656], 312]);
  // The title of the lower view keeps apart from the side labels above it and the frame below it, with the boxes the
  // browsers give the text (up to 1.11 em above the baseline, 0.49 em below; the frame's stroke counts too).
  const titleSize = Number(draw('renderStack', {}).parts('title-top')[0].getAttribute('font-size')), labelSize = Number(draw('renderStack', {}).parts('side-label')[0].getAttribute('font-size'));
  assert.ok(B.title - titleSize * 1.11 > S.sideLabel + labelSize * .49 + 1);
  assert.ok(B.title + titleSize * .49 < B.housing[0] - 1 - 1);
  for (const name of ['crop', 'full']) {
    const v = box(D.STACK_VIEW[name]);
    // Both lock frames sit inside the window with a margin on every side.
    for (const frame of [A.housing, B.housing]) {
      assert.ok(S.x0 - v.x >= 10, name + ' left');
      assert.ok(v.right - S.end >= 10, name + ' right');
      assert.ok(frame[0] - v.y >= 10 && v.bottom - frame[1] >= 4, name + ' vertical');
    }
    // The titles have their own row inside the window, clear of the top edge.
    assert.ok(A.title - 18 - v.y >= 6, name + ' title of the side view');
  }
  // Titles above their frames, clear of them; the numbers between the two frames.
  assert.ok(A.housing[0] - A.title >= 12);
  assert.ok(B.housing[0] - B.title >= 10);
  assert.ok(S.numberY - 17 - A.housing[1] >= 8);
  assert.ok(B.title - 18 - (S.numberY + 17) >= 8);
  // The hit columns cover both frames, no more.
  assert.deepEqual([...S.hit], [A.housing[0], B.housing[1]]);
  // The plug of the side view holds the whole bar and the groove beyond it.
  assert.ok(sideY(-(C.DISC_BOTTOM + C.BAR_GAP + C.BAR_SIZE)) <= A.housing[1]);
  assert.ok(Math.abs(sideY(-C.PLUG_RADIUS) - A.plug[1]) < 1e-9 && Math.abs(sideY(C.PLUG_RADIUS) - A.plug[0]) < 1e-9);
  // In the drawing: the frames end where the constants say.
  const svg = draw('renderStack', { crop: false });
  for (const part of ['housing-side', 'housing-top']) {
    const r = svg.parts(part)[0];
    assert.equal(num(r, 'x') + num(r, 'width'), S.end);
    assert.ok(box(D.STACK_VIEW.full).right - (num(r, 'x') + num(r, 'width')) >= 10);
  }
});

// A rough box for a text in the drawing (Japanese characters are square,
// others about 0.6 of the size), and for a circle or a rect.
const textBox = node => {
  const size = Number(node.getAttribute('font-size')), s = node.textContent;
  const width = [...s].reduce((w, ch) => w + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? size : size * .6), 0);
  const x = num(node, 'x'), anchor = node.getAttribute('text-anchor');
  const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
  return { left, right: left + width, top: num(node, 'y') - size * .85, bottom: num(node, 'y') + size * .2 };
};
const rectBox = node => ({ left: num(node, 'x'), right: num(node, 'x') + num(node, 'width'), top: num(node, 'y'), bottom: num(node, 'y') + num(node, 'height') });
const circleBox = node => { const r = num(node, 'r') + Number(node.getAttribute('stroke-width') || 0) / 2; return { left: num(node, 'cx') - r, right: num(node, 'cx') + r, top: num(node, 'cy') - r, bottom: num(node, 'cy') + r }; };
const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
// Whether a box reaches into a circle (the nearest point of the box is inside it).
const inCircle = (box, node) => {
  const cx = num(node, 'cx'), cy = num(node, 'cy'), r = num(node, 'r');
  const x = Math.max(box.left, Math.min(cx, box.right)), y = Math.max(box.top, Math.min(cy, box.bottom));
  return Math.hypot(x - cx, y - cy) < r;
};
const inside = (node, part) => { for (let p = node.parent; p; p = p.parent) if (p.getAttribute('data-part') === part) return true; return false; };

test('no text in the side view lies on the locking bar at any angle from 0 to 90 degrees', () => {
  const A = D.STACK.side;
  for (const lang of ['ja', 'en']) for (const crop of [true, false]) for (const key of ['A', 'B']) {
    for (let angle = 0; angle <= 90; angle += 2.5) {
      if (key === 'A' && angle > 0) break;
      const svg = draw('renderStack', { key: C.KEYS[key], angle, lang, crop, hideTurnNote: crop });
      const bar = rectBox(svg.parts('bar-side')[0].childNodes[0]);
      const texts = svg.all().filter(n => n.tag === 'text' && !inside(n, 'bar-side') && num(n, 'y') < A.housing[1]);
      for (const node of texts) assert.ok(!meet(textBox(node), bar), `${lang} ${key} ${angle}°: “${node.textContent}” on the bar`);
    }
  }
  // The side view has no 左・右 labels any more.
  const svg = draw('renderStack', {});
  assert.equal(svg.all().filter(n => n.tag === 'text' && /^(左|右)$/.test(n.textContent) && num(n, 'y') < A.housing[1]).length, 0);
});

test('the side of each disc is shown in the row of numbers: a ring in its color and 左・右 under it, clear of everything', () => {
  const S = D.STACK;
  for (const lang of ['ja', 'en']) for (const crop of [true, false]) {
    const svg = draw('renderStack', { lang, crop });
    const labels = svg.parts('side-label'), rings = svg.parts('side-ring'), numbers = svg.parts('disc-number');
    assert.equal(labels.length, 9); assert.equal(rings.length, 9);
    labels.forEach((label, i) => {
      const side = C.LOCK.sides[i];
      assert.equal(label.getAttribute('data-side'), side);
      assert.equal(label.textContent, lang === 'ja' ? (side === 'L' ? '左' : '右') : side);
      assert.equal(rings[i].getAttribute('stroke'), side === 'L' ? '#4788c2' : '#e49a4b');
      // In the column of its disc, so a press on it selects that disc.
      assert.equal(label.parent.getAttribute('data-disc-select'), String(i));
      assert.match(label.parent.getAttribute('aria-label'), lang === 'ja' ? new RegExp((i + 1) + '番のディスク（' + (side === 'L' ? '左' : '右') + '）') : new RegExp('disc ' + (i + 1) + ' \\(' + (side === 'L' ? 'left' : 'right') + '\\)'));
      const box = textBox(label);
      for (const ring of rings) assert.ok(!meet(box, circleBox(ring)), 'label ' + (i + 1) + ' on a ring');
      for (const n of numbers) assert.ok(!meet(box, circleBox(n)));
      for (const other of labels) if (other !== label) assert.ok(!meet(box, textBox(other)));
      for (const part of ['housing-side', 'housing-top']) assert.ok(!meet(box, rectBox(svg.parts(part)[0])));
      assert.ok(!meet(box, textBox(svg.parts('title-top')[0])));
    });
    // The rings do not touch each other or the frames.
    rings.forEach((ring, i) => {
      if (i) assert.ok(!meet(circleBox(ring), circleBox(rings[i - 1])));
      for (const part of ['housing-side', 'housing-top']) assert.ok(!meet(circleBox(ring), rectBox(svg.parts(part)[0])));
    });
  }
  // Step-0 discs (2 and 7) are labeled by their side too.
  const svg = draw('renderStack', {});
  assert.equal(svg.parts('side-label')[1].textContent, '右');
  assert.equal(svg.parts('side-label')[6].textContent, '左');
});

// The outline of a key as drawn, in key units: (x - shoulder) / scale and
// (y - middle of the blade) / scale, for every point of the path.
const keyOutline = svg => {
  const blade = svg.parts('key-blade')[0];
  const x0 = Number(blade.getAttribute('data-origin-x')), y0 = Number(blade.getAttribute('data-center-y')), s = Number(blade.getAttribute('data-scale'));
  const nums = blade.getAttribute('d').match(/-?\d+(\.\d+)?/g).map(Number);
  const out = [];
  for (let i = 0; i < nums.length; i += 2) out.push([(nums[i] - x0) / s, (nums[i + 1] - y0) / s]);
  return out;
};

test('every key in the tool has the same shape: the view from the bar side, the picture of the key you make, and the key buttons', () => {
  for (const name of ['A', 'B', 'C']) {
    const key = C.KEYS[name];
    const top = keyOutline(draw('renderStack', { key, insertion: .3 }));
    const preview = new Node('svg'); D.renderKey(preview, key, '', false, 'ja');
    const icon = new Node('svg'); D.renderKey(icon, key, '', true);
    for (const other of [keyOutline(preview), keyOutline(icon)]) {
      assert.equal(other.length, top.length);
      other.forEach((p, i) => { assert.ok(Math.abs(p[0] - top[i][0]) < .01 && Math.abs(p[1] - top[i][1]) < .01, name + ' point ' + i); });
    }
    // Both long edges carry the cuts: the upper side is the right edge, the lower side the left edge.
    const S = D.STACK, half = C.KEY.half * S.top.unit / S.sx, step = C.KEY.step * S.top.unit / S.sx;
    C.POSITIONS.forEach((px, i) => {
      assert.ok(top.some(p => Math.abs(p[0] - (px - C.CUT_FLAT)) < .01 && Math.abs(p[1] + (half - key.right[i] * step)) < .01));
      assert.ok(top.some(p => Math.abs(p[0] - (px - C.CUT_FLAT)) < .01 && Math.abs(p[1] - (half - key.left[i] * step)) < .01));
    });
    // The icon shows the whole key, head included, without stretching.
    assert.equal(icon.getAttribute('preserveAspectRatio'), null);
    // Only the key under the discs is pale.
    assert.equal(preview.parts('key-blade')[0].getAttribute('fill-opacity'), null);
  }
  // The picture of the key you make names the edges as the view from the bar side does.
  const preview = new Node('svg'); D.renderKey(preview, C.KEYS.B, '', false, 'ja');
  assert.equal(preview.parts('edge-name-right')[0].textContent, '↑ 上の縁＝鍵の右の縁');
  assert.equal(preview.parts('edge-name-left')[0].textContent, '↓ 下の縁＝鍵の左の縁');
  assert.ok(num(preview.parts('edge-name-right')[0], 'y') < num(preview.parts('edge-name-left')[0], 'y'));
});

test('the drag hint keeps clear of the key, the frame, the title, and the note on the edges', () => {
  const S = D.STACK;
  // About 12px at 1280px wide, where one unit of the drawing is about 0.69px.
  const GAP = 18;
  for (const lang of ['ja', 'en']) for (const crop of [true, false]) {
    const svg = draw('renderStack', { insertion: 0, hint: true, lang, crop });
    const label = textBox(svg.parts('drag-hint-label')[0]), arrow = svg.parts('drag-hint-arrow')[0];
    const head = svg.parts('drag-hint')[0].childNodes.find(n => n.tag === 'polygon').getAttribute('points').split(' ').map(p => p.split(',').map(Number));
    const box = { left: label.left, right: Math.max(...head.map(p => p[0])), top: Math.min(label.top, num(arrow, 'y1') - 8), bottom: Math.max(label.bottom, num(arrow, 'y1') + 8) };
    // The label comes before the arrow, with a small gap.
    assert.ok(num(arrow, 'x1') - label.right >= 6);
    const frame = rectBox(svg.parts('housing-top')[0]);
    assert.ok(frame.left - box.right >= GAP, lang + ' frame');
    // The blade below the hint (from the shoulder to the tip, where it is now).
    const blade = svg.parts('key-blade')[0], nums = blade.getAttribute('d').match(/-?\d+(\.\d+)?/g).map(Number);
    const shoulder = Number(blade.getAttribute('data-origin-x'));
    let top = Infinity;
    for (let i = 0; i < nums.length; i += 2) if (nums[i] >= shoulder && nums[i] >= box.left - GAP && nums[i] <= box.right + GAP) top = Math.min(top, nums[i + 1]);
    assert.ok(top - box.bottom >= GAP, lang + ' key ' + (top - box.bottom));
    for (const part of ['title-top', 'edge-name-right']) {
      const other = textBox(svg.parts(part)[0]);
      const grown = { left: box.left - 8, right: box.right + 8, top: box.top - 8, bottom: box.bottom + 8 };
      assert.ok(!meet(grown, other), lang + ' ' + part);
    }
    // Inside the narrow window as well.
    assert.ok(box.left >= Number(D.STACK_VIEW.crop.split(' ')[0]) + 8);
  }
});

test('during an attempt with key A both drawings show the same bar, and the springs follow it', () => {
  const stop = C.stopAngle(C.sample(C.KEYS.A, 1)), A = D.STACK.side;
  for (const angle of [0, stop.angle / 3, stop.angle * 2 / 3, stop.angle]) {
    const side = draw('renderStack', { key: C.KEYS.A, angle });
    const front = draw('renderFront', { key: C.KEYS.A, angle });
    const height = Number(side.parts('bar-side')[0].getAttribute('data-height'));
    assert.ok(Math.abs(height - Number(frontDepth(angle).toFixed(3))) < 2e-3);
    assert.ok(Math.abs(Number(front.parts('bar-front')[0].getAttribute('data-drop')) - Number((C.barDrop(angle) * C.BAR_TRAVEL).toFixed(3))) < 1e-9);
    // Two springs in the side view, one (dashed) in the front view, all as long as the core says.
    const springs = side.parts('bar-spring-side');
    assert.equal(springs.length, 2);
    for (const s of [...springs, front.parts('bar-spring-front')[0]]) assert.ok(Math.abs(Number(s.getAttribute('data-length')) - Number(C.barCenter(angle).spring.toFixed(3))) < 2e-3);
  }
  // The springs stand at the ends of the bar, before disc 1 and after disc 9: clear of every
  // disc (so they hide no cut), of every spacer, and inside the span of the bar.
  const svg = draw('renderStack', {});
  const S = D.STACK;
  const bar = rectBox(svg.parts('bar-side')[0].childNodes[0]), spacers = svg.parts('spacer-side').map(rectBox);
  const springs = svg.parts('bar-spring-side');
  springs.forEach((spring, i) => {
    const seat = spring.childNodes[0], coil = spring.childNodes[1];
    const x = (num(seat, 'x1') + num(seat, 'x2')) / 2;
    const pts = coil.getAttribute('points').split(' ').map(p => p.split(',').map(Number));
    const box = { left: Math.min(num(seat, 'x1'), ...pts.map(p => p[0])) - 1.5, right: Math.max(num(seat, 'x2'), ...pts.map(p => p[0])) + 1.5, top: Math.min(...pts.map(p => p[1])) - 1.5, bottom: Math.max(...pts.map(p => p[1])) + 1.5 };
    for (const px of C.POSITIONS) assert.ok(Math.abs(x - (S.x0 + px * S.sx)) > A.stripW / 2 + 6);
    for (const spacer of spacers) assert.ok(!meet(box, spacer), 'spring ' + i + ' on a spacer');
    assert.ok(box.left >= bar.left && box.right <= bar.right, 'spring ' + i + ' inside the span of the bar');
    // One before the first disc, one after the last.
    assert.ok(i === 0 ? box.right < S.x0 + C.POSITIONS[0] * S.sx - A.stripW / 2 : box.left > S.x0 + C.POSITIONS[8] * S.sx + A.stripW / 2);
    // Six full coils, as wide as before.
    assert.ok(Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0])) >= 12);
  });
  // No bar, no springs.
  assert.equal(draw('renderStack', { bar: false }).parts('bar-spring-side').length, 0);
  assert.equal(draw('renderFront', { bar: false }).parts('bar-spring-front').length, 0);
});

test('keys A and C: the differing cut is marked on the edge its disc reads, with its number, and moves with the key', () => {
  const B = D.STACK.top, S = D.STACK;
  const keyHalf = C.KEY.half * B.unit, keyStep = C.KEY.step * B.unit;
  for (const [name, kind, ja, en] of [['A', 'low', '5番：低い', '5: lower'], ['C', 'high', '5番：高い', '5: higher']]) {
    for (const p of [1, .8]) for (const crop of [true, false]) {
      const svg = draw('renderStack', { key: C.KEYS[name], insertion: p, markCuts: true, crop });
      const mark = svg.parts('cut-mark')[0];
      assert.equal(mark.getAttribute('data-kind'), kind);
      assert.equal(mark.getAttribute('data-edge'), 'left');
      assert.equal(svg.parts('cut-mark-label')[0].textContent, ja);
      // The dashed line is where key B's cut is, on the lower side (the left edge).
      const fit = svg.parts('cut-mark-fit')[0];
      const x = S.x0 + (C.POSITIONS[4] + C.TIP * (p - 1)) * S.sx;
      assert.ok(Math.abs(num(fit, 'x1') - (x - C.CUT_FLAT * S.sx)) < 1e-6);
      assert.ok(Math.abs(num(fit, 'y1') - (B.keyY + (keyHalf - C.KEYS.B.left[4] * keyStep))) < 1e-6);
      assert.ok(num(fit, 'y1') > B.keyY);
      // The label stands along the bottom of the plug, clear of the contact dots, the notes on the edges, the arms, and the frame.
      const label = textBox(svg.parts('cut-mark-label')[0]);
      assert.equal(num(svg.parts('cut-mark-label')[0], 'y'), B.plug[1] - 6);
      for (const dot of svg.parts('key-contact')) assert.ok(!meet(label, circleBox(dot)));
      for (const part of ['edge-name-left', 'edge-name-right']) assert.ok(!meet(label, textBox(svg.parts(part)[0])));
      for (const arm of svg.parts('disc-across')) assert.ok(!meet(label, rectBox(arm)), 'label on an arm');
      const frame = rectBox(svg.parts('plug-top')[0]);
      assert.ok(label.top > frame.top && label.bottom < frame.bottom);
    }
    const svg = draw('renderStack', { key: C.KEYS[name], markCuts: true, lang: 'en' });
    assert.equal(svg.parts('cut-mark-label')[0].textContent, en);
  }
});

test('the titles of the stacked drawing start inside the narrow window', () => {
  const x = Number(D.STACK_VIEW.crop.split(' ')[0]);
  for (const lang of ['ja', 'en']) {
    const svg = draw('renderStack', { lang });
    for (const part of ['title-side', 'title-top']) assert.ok(textBox(svg.parts(part)[0]).left >= x + 8, part);
  }
});

test('the labels of the front view stay clear of the housing and of each other, and the texts of the bar side view clear the arms', () => {
  for (const lang of ['ja', 'en']) for (const [key, selected] of [['B', 4], ['B', 1], ['A', 4], ['B', 2]]) for (const insertion of [1, 0]) for (const tight of [false, true]) for (const angle of [0, 90]) {
    const svg = draw('renderFront', { key: C.KEYS[key], selected, insertion, lang, tight, angle });
    const housing = svg.parts('housing-front')[0];
    const labels = svg.all().filter(n => n.tag === 'text' && /^label-/.test(n.getAttribute('data-part') || ''));
    assert.ok(labels.length >= 8);
    for (const label of labels) {
      const box = textBox(label);
      assert.ok(box.right <= 484 + 1e-6 && box.left >= 16 - 1e-6, label.textContent);
      assert.ok(!inCircle(box, housing), lang + ' ' + label.textContent + ' on the housing');
      for (const other of labels) if (other !== label) assert.ok(!meet(box, textBox(other)), label.textContent + ' / ' + other.textContent);
      for (const part of ['swing-angle', 'front-caption', 'front-heading', 'plug-angle']) for (const t of svg.parts(part)) assert.ok(!meet(box, textBox(t)), label.textContent + ' / ' + part);
    }
    // The swing and the caption keep clear of each other and of the labels.
    const swing = textBox(svg.parts('swing-angle')[0]);
    for (const t of svg.parts('front-caption')) assert.ok(!meet(swing, textBox(t)));
  }
  // The texts of the bar side view (the notes on the edges, the hint, the label of a cut) are clear of the arms of the
  // discs and of the key, at every position of the key.
  for (const key of ['A', 'B', 'C']) for (let insertion = 0; insertion <= 1; insertion += .05) for (const crop of [true, false]) {
    const svg = draw('renderStack', { key: C.KEYS[key], insertion, hint: insertion === 0, markCuts: key !== 'B', crop });
    const arms = svg.parts('disc-across').map(rectBox);
    const blade = svg.parts('key-blade')[0], nums = blade.getAttribute('d').match(/-?\d+(\.\d+)?/g).map(Number);
    const shoulder = Number(blade.getAttribute('data-origin-x'));
    for (const part of ['edge-name-right', 'edge-name-left', 'drag-hint-label', 'cut-mark-label']) for (const t of svg.parts(part)) {
      const box = textBox(t);
      for (const arm of arms) assert.ok(!meet(box, arm), part + ' on an arm at ' + insertion);
      // No point of the blade (from the shoulder on) inside the box of the note.
      for (let i = 0; i < nums.length; i += 2) if (nums[i] >= shoulder) assert.ok(!(nums[i] > box.left && nums[i] < box.right && nums[i + 1] > box.top && nums[i + 1] < box.bottom), part + ' on the key at ' + insertion);
    }
  }
});

test('the close-up under the front view shows the same drawing, larger, centered on the bar at the bottom in the frame of the plug', () => {
  const I = D.INSET, F = D.FACE;
  for (const [key, angle] of [['B', 0], ['B', 10], ['B', 45], ['B', 90], ['A', 0], ['A', C.stopAngle(C.sample(C.KEYS.A, 1)).angle]]) {
    for (const tight of [false, true]) {
      const svg = draw('renderFront', { key: C.KEYS[key], angle, tight });
      const use = svg.parts('inset-use')[0], scene = svg.parts('front-scene')[0];
      assert.equal(use.getAttribute('href'), '#' + scene.getAttribute('id'));
      // The bar, the groove, the plug, the disc, the spring, and the shear line are in the scene used again.
      for (const part of ['bar-front', 'bar-groove-front', 'plug-front', 'disc-front', 'bar-spring-front', 'shear-line-front', 'bar-slot']) assert.equal(scene.parts(part).length, 1, part);
      // Turned back by the angle of the plug and centered on the middle of the bar, below the center of the plug.
      const m = use.getAttribute('transform').match(/translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\) translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+) /).slice(1).map(Number);
      assert.equal(m[2], I.zoom);
      assert.equal(m[5], -Number(angle.toFixed(3)) || 0);
      const middle = C.BAR_REST_CENTER - C.barDrop(angle) * C.BAR_TRAVEL;
      assert.ok(Math.abs(-m[4] - (F.cy + (middle - I.below) * F.s)) < 1e-3);
      assert.ok(-m[4] > F.cy);
      assert.equal(m[0], I.x + I.width / 2);
      // Up and down, the close-up holds the tip of the bar and the groove under it, and
      // the lower edge of the disc with the bottom of its cut above it.
      const half = I.height2 / (I.zoom * F.s) / 2, center = -middle + I.below;
      assert.ok(center - half <= -(middle + C.BAR_SIZE / 2) - .2);
      assert.ok(center + half >= -(C.DISC_BOTTOM - C.CUT_DEPTH) + .5);
      // Across, at least the width of the bar and the cut each side fit, and 3 units up and down.
      assert.ok(I.width / (I.zoom * F.s) / 2 >= 1.5 + C.BAR_HALF * 2);
      assert.ok(I.height2 / (I.zoom * F.s) / 2 >= 3);
      // The close-up is below every label and leader of the front view, and inside the drawing.
      const frame = rectBox(svg.parts('inset-frame')[0]);
      const title = textBox(svg.parts('inset-title')[0]);
      for (const node of svg.all()) {
        const part = node.getAttribute('data-part') || '';
        if (node.tag === 'text' && part !== 'inset-title') assert.ok(!meet(textBox(node), frame) && !meet(textBox(node), title), part);
        if (node.tag === 'line' && /leader/.test(part)) assert.ok(Math.max(num(node, 'y1'), num(node, 'y2')) < title.top, part);
      }
      const view = svg.getAttribute('viewBox').split(' ').map(Number);
      assert.ok(frame.bottom <= view[1] + view[3] && title.top >= view[1]);
      // Big enough to read at 320px wide (the narrow drawing is drawn at about half size).
      if (tight) assert.ok(Number(svg.parts('inset-title')[0].getAttribute('font-size')) >= 22);
    }
  }
});

test('the note on the turn, the frame of the chosen disc, and the mark of a disc that holds up the bar lie on neither the key nor the bar', () => {
  const stop = C.stopAngle(C.sample(C.KEYS.A, 1)).angle;
  for (const lang of ['ja', 'en']) for (const [key, angle] of [['B', 90], ['B', 45], ['B', 10], ['A', stop], ['A', stop / 2]]) {
    const svg = draw('renderStack', { key: C.KEYS[key], angle, lang, crop: false, hideTurnNote: false, showBlockers: true, markSelected: true, selected: 4 });
    // The three rows of the note on the turn, in the side view left of the lock, never lie on the key seen
    // edge-on (its bow or its blade), nor on the title of the side view.
    const rows = svg.parts('turn-note')[0].childNodes.filter(n => n.tag === 'text');
    assert.equal(rows.length, 3);
    const keyRects = svg.parts('key-edge-on')[0].childNodes.filter(n => n.tag === 'rect' && n.getAttribute('fill') !== 'transparent').map(rectBox);
    assert.equal(keyRects.length, 2);
    const title = textBox(svg.parts('title-side')[0]);
    for (const row of rows) {
      const box = textBox(row);
      for (const r of keyRects) assert.ok(!meet(box, r), lang + ' ' + key + ' ' + angle + '°: “' + row.textContent + '” on the key');
      assert.ok(!meet(box, title), 'on the title');
      assert.ok(box.right < D.STACK.x0, 'inside the space left of the lock');
    }
    // The frame of the chosen disc and the mark beside a disc that holds up the bar stay above the
    // bar, also while the bar rests on the lower edge of disc 5 (key A at its stop angle).
    const bar = rectBox(svg.parts('bar-side')[0].childNodes[0]);
    const frame = svg.parts('disc-frame')[0];
    const frameBox = rectBox(frame);
    frameBox.bottom += 1;
    if (angle <= stop) assert.ok(!meet(frameBox, bar), lang + ' ' + key + ' ' + angle + '°: the frame on the bar');
    for (const mark of svg.parts('blocking-mark')) {
      const circle = mark.childNodes[0];
      assert.ok(!meet(circleBox(circle), bar), 'the mark on the bar at ' + angle);
      assert.ok(num(circle, 'cy') + num(circle, 'r') < num(frame, 'y') + num(frame, 'height') + 2);
    }
    if (key === 'A') assert.equal(svg.parts('blocking-mark').length, 1);
  }
  // At rest too.
  const rest = draw('renderStack', { key: C.KEYS.A, showBlockers: true, markSelected: true, selected: 4 });
  const bar = rectBox(rest.parts('bar-side')[0].childNodes[0]);
  const frameBox = rectBox(rest.parts('disc-frame')[0]);
  frameBox.bottom += 1;
  assert.ok(!meet(frameBox, bar));
  assert.ok(!meet(circleBox(rest.parts('blocking-mark')[0].childNodes[0]), bar));
});

// Whether two segments cross (sharing an end does not count).
const cross = (a, b) => {
  const d = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = d(a[0], a[1], b[0]), d2 = d(a[0], a[1], b[1]), d3 = d(b[0], b[1], a[0]), d4 = d(b[0], b[1], a[1]);
  return d1 * d2 < 0 && d3 * d4 < 0;
};

test('the leaders of the front view do not cross one another, with the plug at rest or stopped by a key that does not fit', () => {
  const stop = C.stopAngle(C.sample(C.KEYS.A, 1)).angle;
  for (const lang of ['ja', 'en']) for (const tight of [false, true]) for (let selected = 0; selected < C.COUNT; selected += 1) {
    for (const [key, insertion, angle] of [['B', 1, 0], ['B', 0, 0], ['A', 1, 0], ['A', 1, stop], ['C', 1, stop]]) {
      const svg = draw('renderFront', { key: C.KEYS[key], insertion, angle, selected, lang, tight });
      const leaders = svg.all().filter(n => n.tag === 'line' && /-leader$/.test(n.getAttribute('data-part') || ''));
      assert.ok(leaders.length >= 8);
      const segments = leaders.map(n => [[num(n, 'x1'), num(n, 'y1')], [num(n, 'x2'), num(n, 'y2')]]);
      segments.forEach((a, i) => segments.forEach((b, j) => {
        if (j > i) assert.ok(!cross(a, b), `${lang} ${tight} disc ${selected + 1} ${key} ${angle}°: ${leaders[i].getAttribute('data-part')} crosses ${leaders[j].getAttribute('data-part')}`);
      }));
    }
  }
  // The leader of the housing ends high on the ring, the leader of the plug at a fixed point of the plug.
  const svg = draw('renderFront', { angle: 90 }), F = D.FACE;
  const housing = svg.parts('housing-leader')[0], plug = svg.parts('plug-leader')[0];
  assert.ok(Math.abs(Math.hypot(num(housing, 'x2') - F.cx, num(housing, 'y2') - F.cy) / F.s - 16.8) < .1);
  assert.ok(num(housing, 'y2') < F.cy - 12 * F.s);
  assert.ok(Math.abs(num(plug, 'x2') - F.cx - 11.7 * F.s) < 1e-6 && Math.abs(num(plug, 'y2') - F.cy + .5 * F.s) < 1e-6);
});

test('the texts of the stacked drawing are large on narrow screens: the name in the bar, the hint, and the label of a cut', () => {
  for (const lang of ['ja', 'en']) {
    const crop = draw('renderStack', { lang, crop: true, hint: true, insertion: 0 });
    const wide = draw('renderStack', { lang, crop: false, hint: true, insertion: 0 });
    assert.equal(Number(crop.parts('bar-name')[0].getAttribute('font-size')), 24);
    assert.equal(Number(wide.parts('bar-name')[0].getAttribute('font-size')), 17);
    assert.equal(Number(crop.parts('drag-hint-label')[0].getAttribute('font-size')), 24);
    assert.equal(Number(wide.parts('drag-hint-label')[0].getAttribute('font-size')), 20);
    // The name fits inside the bar.
    for (const svg of [crop, wide]) {
      const bar = rectBox(svg.parts('bar-side')[0].childNodes[0]), name = textBox(svg.parts('bar-name')[0]);
      assert.ok(name.top >= bar.top && name.bottom <= bar.bottom && name.left >= bar.left && name.right <= bar.right, lang);
    }
    // The arrow of the hint still has a shaft and a head in both languages.
    for (const svg of [crop, wide]) {
      const arrow = svg.parts('drag-hint-arrow')[0];
      assert.ok(num(arrow, 'x2') - num(arrow, 'x1') >= 4, lang + ' shaft');
    }
    const marks = draw('renderStack', { key: C.KEYS.A, markCuts: true, lang, crop: true });
    assert.equal(Number(marks.parts('cut-mark-label')[0].getAttribute('font-size')), 26);
    assert.equal(Number(draw('renderStack', { key: C.KEYS.A, markCuts: true, lang, crop: false }).parts('cut-mark-label')[0].getAttribute('font-size')), 17);
  }
  // The swing in the front view is as large as the labels.
  assert.equal(Number(draw('renderFront', { tight: true }).parts('swing-angle')[0].getAttribute('font-size')), 24);
  assert.equal(Number(draw('renderFront', { tight: false }).parts('swing-angle')[0].getAttribute('font-size')), 22);
});

test('the springs of the bar: pressed in, the coils get closer; turned away, they fade with the same coil spacing', () => {
  const at = angle => {
    const svg = draw('renderStack', { angle });
    const springs = svg.parts('bar-spring-side');
    return springs.length ? { n: springs.length, pitch: Number(springs[0].getAttribute('data-pitch')), coils: Number(springs[0].getAttribute('data-coils')), fade: Number(springs[0].getAttribute('opacity')) } : null;
  };
  const rest = at(0), pressed = at(C.BAR_WEDGE), turned = at(60);
  assert.equal(rest.n, 2);
  assert.equal(D.SPRING_COILS, 6);
  assert.equal(rest.coils, D.SPRING_COILS);
  assert.equal(rest.fade, 1);
  // The wedge presses the bar in: the same coils, closer together.
  assert.ok(pressed.pitch < rest.pitch);
  assert.equal(pressed.coils, Math.round(D.SPRING_COILS * Math.cos(C.BAR_WEDGE * Math.PI / 180)));
  // Turning: the spacing stays, fewer coils show, and the springs fade.
  assert.equal(turned.pitch, pressed.pitch);
  assert.ok(turned.coils < pressed.coils && turned.fade < pressed.fade);
  for (let angle = C.BAR_WEDGE; angle < 90; angle += 5) { const s = at(angle); if (s) assert.equal(s.pitch, pressed.pitch); }
  assert.equal(at(90), null);
  // The front view: one spring that turns with the plug, from the seat to the inner face of the bar;
  // its coils get closer only while the bar is pressed in.
  const len = angle => Number(draw('renderFront', { angle }).parts('bar-spring-front')[0].getAttribute('data-length'));
  assert.ok(Math.abs(len(0) - (C.DISC_BOTTOM + C.BAR_GAP - C.SPRING_SEAT)) < 1e-9);
  assert.ok(len(C.BAR_WEDGE) < len(0));
  assert.equal(len(45), len(C.BAR_WEDGE));
  // Drawn behind the bar.
  const svg = draw('renderStack', { angle: 10 }), order = svg.all();
  assert.ok(order.indexOf(svg.parts('bar-spring-side')[0]) < order.indexOf(svg.parts('bar-side')[0]));
});

test('a supplied model draws the tools and leaves ordinary key views alone', () => {
  const state = { model: C.sampleTool(C.createToolState('trap')), selected: 3 };
  const stack = draw('renderStack',state), front = draw('renderFront',state);
  for (const part of ['wrench','pick']) {
    assert.equal(stack.parts(part).length,1);
    assert.equal(front.parts(part+'-front').length,1);
    assert.equal(draw('renderStack').parts(part).length,0);
    assert.equal(draw('renderFront').parts(part+'-front').length,0);
  }
  assert.equal(front.parts('dummy-groove-front')[0].getAttribute('data-groove'),'half');
  assert.equal(stack.parts('key-shape').length,0);
  assert.equal(draw('renderStack').parts('key-shape').length,1);
  assert.equal(draw('renderFront').parts('dummy-groove-front').length,0);
  for(let i=0;i<3;i++){
    const scene=new Node('svg');
    D.renderForce(scene,i,'en');
    assert.equal(scene.parts('force-'+i).length,1);
  }
});

test('each learning figure has its own drawing in both languages', () => {
  assert.equal(D.LEARNING_FIGURES.length,12);
  for (const kind of D.LEARNING_FIGURES) for (const lang of ['ja','en']) {
    const svg=new Node('svg');
    D.renderLearning(svg,kind,lang);
    assert.equal(svg.parts('lesson-'+kind).length,1);
    assert.ok(svg.parts('lesson-'+kind)[0].all().length>4);
    for (const e of svg.all()) for (const value of e.attrs.values()) assert.doesNotMatch(value,/NaN|undefined/);
  }
});

test('picking grooves are distinct recesses in the disc outline at every step',()=>{
  const {cx,cy,s}=D.FACE;
  const near=(a,b)=>assert.ok(Math.abs(a-b)<.002,`${a} vs ${b}`);
  for(const mode of ['none','all','trap']) for(let selected=0;selected<C.COUNT;selected++) {
    const model=C.sampleTool(C.createToolState(mode)), disc=model.discs[selected];
    const svg=draw('renderFront',{model,selected});
    const shape=svg.parts('disc-front')[0].getAttribute('d').split('Z')[0];
    const rim=Array.from(shape.matchAll(/([\d.]+) ([\d.]+)/g),m=>[+m[1],+m[2]]);
    const floors=svg.parts('dummy-groove-front').concat(svg.parts('full-groove-front'));
    assert.deepEqual(floors.map(e=>e.dataset.groove).sort(),
      Object.keys(disc.grooves).filter(k=>disc.grooves[k]).sort());
    const cuts=floors.map(line=>{
      assert.equal(line.tag,'line');
      const name=line.dataset.groove;
      const index=rim.findIndex(([x,y])=>x===num(line,'x1') && y===num(line,'y1'));
      assert.ok(index>0 && index+2<rim.length);
      assert.deepEqual(rim[index+1],[num(line,'x2'),num(line,'y2')]);
      const step=disc.step+({A:1,B:0,C:-1,half:1})[name];
      const project=([x,y])=>C.rotateAbout([(x-cx)/s,(cy-y)/s],C.pivotOf(disc.side),C.poseAngle(disc.side,step));
      const pts=rim.slice(index-1,index+3);
      const [left,a,b,right]=pts.map(project);
      near(left[0],a[0]); near(right[0],b[0]); near(a[0]+b[0],0);
      assert.ok(a[0]<-0.2 && b[0]>0.2 && left[1]<a[1] && right[1]<b[1]);
      const depth=name==='B'?C.CUT_DEPTH:name==='half'?C.CUT_DEPTH/2:C.DUMMY_DEPTH;
      near(a[1]+C.DISC_BOTTOM,depth); near(b[1],a[1]);
      return pts.map(p=>p[0]);
    }).sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<cuts.length;i++) assert.ok(Math.max(...cuts[i-1])<Math.min(...cuts[i]));
    assert.match(svg.parts('inset-use')[0].getAttribute('transform'),/scale\(4\)/);
  }
});

test('the picking bar stays centered under each groove without crossing its sides',()=>{
  const {cx,cy,s}=D.FACE;
  for(const mode of ['none','all','trap']) for(let selected=0;selected<C.COUNT;selected++){
    for(let depth=0;depth<=C.REST;depth++){
      const depths=[...C.LOCK.steps]; depths[selected]=depth;
      const model=C.sampleTool({...C.createToolState(mode),tension:true,tried:true,depths});
      const disc=model.discs[selected], svg=draw('renderFront',{model,selected,angle:model.angle});
      const points=polygon(svg.parts('bar-front')[0]);
      const top=Math.min(...points.map(p=>p[1]));
      const tip=points.filter(p=>p[1]===top).map(p=>p[0]);
      assert.equal(tip.length,2);
      if(!disc.under) continue;
      const line=svg.all().find(node=>node.dataset.groove===disc.under);
      const floor=[1,2].map(i=>C.rotateAbout([(num(line,'x'+i)-cx)/s,(cy-num(line,'y'+i))/s],
        C.pivotOf(disc.side),disc.pose));
      assert.ok(cx+s*floor[0][0]<Math.min(...tip) && cx+s*floor[1][0]>Math.max(...tip));
      assert.ok(Math.abs(floor[0][0]+floor[1][0])<.002);
      assert.ok(top>=cy-s*floor[0][1]-.01);
    }
  }
});

test('the depth comparison keeps the reference fixed and draws the second cut to scale', () => {
  const svg = new Node('svg');
  D.renderCuts(svg,{ index:4, room:C.CUT_DEPTH/2 },'ja');
  const profiles = svg.all().filter(e=>e.tag==='path');
  assert.equal(profiles.length,2);
  const depths = profiles.map(e=>71-Number(e.getAttribute('d').match(/V71H[.0-9]+V([.0-9]+)/)[1]));
  assert.ok(Math.abs(depths[0]-2*depths[1])<1e-6);
});

test('the two picking tools and the three attachments have independent drawings', () => {
  for (const lang of ['ja','en']) {
    const kit=new Node('svg');
    D.renderKit(kit,lang);
    for (const name of ['hook-pick','forked-wrench']) assert.equal(kit.parts(name).length,1);
    const svg=new Node('svg');
    for (let i=0;i<3;i++) {
      D.renderForce(svg,i,lang);
      assert.equal(svg.parts('force-'+i).length,1);
      assert.equal(svg.parts('saw-teeth').length,Number(i===1));
      assert.equal(svg.parts('twist-bit').length,Number(i===2));
      if(i===1) {
        const parts=svg.all();
        const rear=parts.indexOf(svg.parts('rear-teeth')[0]);
        const near=parts.indexOf(svg.parts('saw-teeth')[0]);
        const guide=parts.indexOf(svg.parts('guide-blade')[0]);
        assert.ok(rear<guide && guide<near);
      }
    }
  }
});

test('the plug can separate and the two types of material loss remain independent', () => {
  const svg=new Node('svg');
  for(const lang of ['ja','en']) for(let kind=0;kind<3;kind++){
    let moving;
    for(const phase of [0,1,2,0]){
      D.renderDamage(svg,kind,phase,lang,'Example '+phase,'View '+phase);
      assert.equal(svg.getAttribute('data-scene'),kind+'-'+lang);
      assert.equal(svg.getAttribute('data-phase'),String(phase));
      assert.equal(svg.childNodes[0].textContent,'Example '+phase);
      for(const [i,names] of ['torsion distortion','cut-ring plug-body plug-window','front-context bar-loss housing-loss'].entries()){
        for(const name of names.split(' ')) assert.equal(svg.parts(name).length,Number(i===kind));
      }
      if(kind===1){
        const body=svg.parts('moving-plug')[0];
        if(moving)assert.equal(body,moving);
        moving=body;
      }
      const ids=svg.all().map(x=>x.getAttribute('id')).filter(Boolean);
      assert.equal(ids.length,new Set(ids).size);
      for(const node of svg.all()) for(const value of node.attrs.values()) {
        assert.doesNotMatch(value,/NaN|undefined/);
        const link=value.match(/^url\(#([^)]+)\)$/);
        if(link)assert.ok(ids.includes(link[1]));
      }
    }
  }
});

test('tool cues are opt-in overlays and never change the key drawings', () => {
  const model=C.sampleTool(C.createToolState());
  for(const lang of ['ja','en']) for(const name of ['renderStack','renderFront']){
    const cue={action:'next',index:1,cut:'A'};
    assert.equal(draw(name,{lang,model}).parts('tool-hint').length,0);
    assert.equal(draw(name,{lang,cue}).parts('tool-hint').length,0);
    const svg=draw(name,{lang,model,cue});
    const mark=svg.parts('tool-hint')[0];
    assert.equal(mark.dataset.index,'1');
    assert.equal(mark.dataset.action,'next');
    assert.equal(mark.getAttribute('pointer-events'),'none');
    if(name==='renderFront') assert.equal(mark.parts('current-cut')[0].textContent,lang==='ja'?'A溝':'A');
  }
});

test('both projections show the selected attachment and the same damage state', () => {
  const front=new Node('svg'),side=new Node('svg');
  for(const lang of ['ja','en']) for(const kind of [0,1,2]){
    let moving;
    for(const phase of [0,1,2,0]){
      D.renderDamage(front,kind,phase,lang,'Front','Test');
      D.renderForceSide(side,kind,phase,lang,'Side','Test');
      for(const svg of [side,front]){
        assert.equal(svg.dataset.scene,kind+'-'+lang);
        assert.equal(svg.dataset.phase,String(phase));
        const effects=[['torsion','distortion'],['cut-ring'],['housing-loss','bar-loss']][kind];
        for(const effect of effects) assert.equal(svg.parts(effect).length,1);
        for(const node of svg.all()) for(const value of node.attrs.values()) assert.doesNotMatch(value,/NaN|undefined/);
      }
      const slot=front.parts('keyway')[0].childNodes[0];
      assert.ok(num(slot,'width')>num(slot,'height'));
      assert.equal(side.parts('attachment-side').length,1);
      assert.equal(front.parts('attachment-end').length,1);
      assert.equal(front.parts('guide-end').length,Number(kind!==0));
      if(kind===1){
        const plug=side.parts('moving-plug')[0];
        if(moving)assert.equal(plug,moving);
        moving=plug;
        assert.equal(front.parts('guide-end')[0].getAttribute('transform'),'translate(0 0)');
        assert.equal(front.parts('moving-plug')[0].getAttribute('data-show'),'0 1');
      }
    }
  }
});

test('the lesson shows two wires and inward return arrows in the front view', () => {
  const svg = new Node('svg');
  D.renderLearning(svg,'spring','ja');
  for (const part of ['spring-wire','spring-before','spring-after','spring-return']) assert.equal(svg.parts(part).length,2);
  const tips = svg.parts('spring-return').map(e=>e.getAttribute('points').split(' ').map(p=>Number(p.split(',')[0])));
  assert.ok(tips[0][3] > tips[0][0] && tips[1][3] < tips[1][0]);
});

function lesson(kind,lang='ja') {
  const svg=new Node('svg');
  D.renderLearning(svg,kind,lang);
  return svg;
}

test('the lesson and the front view share the poses of discs 7/8 with key B and the two positions of the bar', () => {
  const steps=lesson('steps');
  for (const name of ['before-insertion','aligned-cut','disc-section','key-section','tumbler-spring','backup-pin','axis-rod']) {
    assert.equal(steps.parts(name).length,2,name);
  }
  [6,7].forEach((selected,i)=>{
    const model=draw('renderFront',{selected});
    assert.equal(num(steps.parts('disc-section')[i],'data-index'),selected);
    for (const [part,attr] of [['disc-front','d'],['disc-turning','transform'],['key-section','width'],['key-section','x']]) {
      assert.equal(steps.parts(part)[i].getAttribute(attr),model.parts(part)[0].getAttribute(attr));
    }
    assert.equal(num(steps.parts('disc-turning')[i],'data-swing'),i===0?-15:-3);
  });
  const cam=lesson('cam');
  [0,C.BAR_WEDGE].forEach((angle,i)=>{
    const front=draw('renderFront',{angle,selected:0});
    for (const name of ['bar-front','bar-groove-front']) {
      assert.deepEqual(polygon(cam.parts(name)[i]),polygon(front.parts(name)[0]));
    }
    assert.equal(num(cam.parts('bar-front')[i],'data-drop'),i ? C.BAR_TRAVEL : 0);
  });
});

test('the side lessons keep the correct blocker, the contacts and the reverse order of the clicks', () => {
  const side=lesson('bar'), underside=lesson('sides'), clicks=lesson('clicks');
  for (const svg of [side,clicks]) {
    assert.equal(svg.parts('spacer-side').length,C.COUNT-1);
    assert.equal(svg.parts('bar-spring-side').length,2);
    assert.equal(svg.parts('bar-side').length,1);
    assert.equal(svg.parts('lesson-slot').length,1);
    assert.equal(svg.parts('disc-arm').length,C.COUNT);
    assert.deepEqual(svg.parts('lesson-number').map(e=>e.getAttribute('data-side')),[...C.LOCK.sides]);
  }
  assert.equal(side.parts('disc-cut').length,C.COUNT-1);
  assert.deepEqual(side.all().filter(e=>e.getAttribute('data-blocked')==='true').map(e=>num(e,'data-disc')),[5]);
  assert.equal(underside.parts('key-contact').length,C.COUNT);
  assert.equal(underside.parts('key-blade')[0].getAttribute('d'),draw('renderStack').parts('key-blade')[0].getAttribute('d'));
  assert.deepEqual(clicks.parts('lesson-number').map(e=>num(e,'data-click')),[9,8,7,6,5,4,3,2,1]);
  assert.equal(num(clicks.parts('lesson-pick')[0],'data-index'),8);
  assert.equal(clicks.parts('pick').length,1);
});

test('the three step-2 profiles keep B and replace only A with a half cut',()=>{
  for(const lang of ['ja','en']){
    const profiles={};
    for(const [mode,names] of [['none',['B']],['all',['C','B','A']],['trap',['C','B','half']]]){
      const svg=new Node('svg');
      D.renderGrooveProfile(svg,mode,lang);
      const lines=svg.all().filter(node=>node.dataset.groove);
      assert.deepEqual(lines.map(node=>node.dataset.groove),names);
      const reference=svg.all().find(node=>node.tag==='line' && node.getAttribute('stroke-dasharray'));
      const result=profiles[mode]={};
      for(const line of lines) {
        result[line.dataset.groove]={x:(num(line,'x1')+num(line,'x2'))/2,
          width:round3(num(line,'x2')-num(line,'x1')),y:num(line,'y1')};
      }
      assert.equal(result.B.y,num(reference,'y1'));
      if(mode==='trap') assert.match(svg.all().find(n=>n.tag==='title').textContent,lang==='ja'?/半切り欠き/:/Half cut/);
    }
    const {A,B,C:other}=profiles.all, trap=profiles.trap;
    assert.deepEqual(profiles.none.B,B);
    assert.deepEqual(trap.B,B);
    assert.deepEqual(trap.C,other);
    // The front view uses step - 1 for C and step + 1 for A.
    const xs=[1,2,3].map(step=>C.cutCenter('R',step,2)[0]);
    assert.ok(xs[0]<xs[1] && xs[1]<xs[2]);
    assert.ok(other.x<B.x && B.x<A.x);
    assert.equal(trap.half.x,A.x);
    assert.equal(trap.half.width,B.width);
    assert.ok(A.width<B.width && A.y===other.y);
    const unit=B.width/C.CUT_WIDTH;
    assert.equal(round3(trap.half.y-B.y),round3(unit*C.CUT_DEPTH/2));
    assert.equal(round3(A.y-B.y),round3(unit*(C.CUT_DEPTH-C.DUMMY_DEPTH)));
  }
});

test('the enlarged grooves and keys compare the dimensions used in the model', () => {
  const grooves=lesson('grooves'), keys=lesson('edges');
  assert.deepEqual(grooves.parts('groove-section').map(e=>num(e,'data-depth')),[C.DUMMY_DEPTH,C.CUT_DEPTH,C.DUMMY_DEPTH]);
  assert.deepEqual(keys.parts('key-lens').map(e=>e.getAttribute('data-edge')),['L','0','R']);
  assert.equal(keys.parts('key-blade').length,6);
  assert.equal(keys.parts('key-bow-hole').length,6);
  const flats=keys.parts('key-lens').map(lens=>lens.parts('key-edge-flat').length);
  assert.deepEqual(flats,[1,2,1]);
});

test('pin stacks and round discs distinguish the blocked and released sections', () => {
  const pins=lesson('pins'), discs=lesson('detainer');
  for(const part of ['pin-spring','driver-pin','key-pin'])assert.equal(pins.parts(part).length,10);
  assert.equal(pins.parts('blocking-pin').length,1);
  for(const group of pins.all().filter(e=>e.getAttribute('data-pin-state'))) {
    const shear=num(group.parts('pin-shear')[0],'y1');
    const off=group.all().filter(e=>e.getAttribute('data-pin') && num(e,'data-split')!==shear);
    assert.deepEqual(off.map(e=>num(e,'data-pin')),group.getAttribute('data-pin-state')==='blocked'?[2]:[]);
  }
  assert.equal(discs.parts('detainer-sidebar').length,2);
  assert.deepEqual(discs.all().filter(e=>e.getAttribute('data-gate-angle')).map(e=>num(e,'data-gate-angle')),[-54,0]);
});

test('all lesson SVG references are local and unique, and no draggable key controls leak into the diagrams', () => {
  const used=new Set();
  for (const lang of ['ja','en']) for (const name of D.LEARNING_FIGURES) {
    const svg=lesson(name,lang);
    const ids=new Set();
    for(const el of svg.all()) {
      const id=el.getAttribute('id');
      if (id) {assert.ok(!used.has(id),id);used.add(id);ids.add(id);}
      for (const attr of ['data-handle','data-key-drag','tabindex','data-key-interactive']) assert.equal(el.getAttribute(attr),null,name+' '+attr);
    }
    for(const el of svg.all()) for(const value of el.attrs.values()) {
      const match=value.match(/^url\(#(.+)\)$/);
      if(match)assert.ok(ids.has(match[1]),name+' '+value);
    }
  }
});

test('turn notes, accessible descriptions and close-ups follow the bar switch', () => {
  for (const lang of ['ja','en']) for (const name of ['A','B','C']) for (const bar of [false,true]) {
    const state={lang,key:C.KEYS[name],angle:90,insertion:1,bar,selected:4};
    const stack=draw('renderStack',state), front=draw('renderFront',state);
    const note=stack.parts('turn-note')[0].childNodes.map(n=>n.textContent).join(' ');
    const caption=front.parts('inset-title')[0].textContent;
    assert.match(note,bar?/高さだけ|Only the height/:/外しています|has been removed/);
    assert.match(caption,bar?/バーの拡大|Bar close-up/:/切り欠きの拡大|Cut close-up/);
    assert.match(caption,/内筒と回る視点|turns with plug/);
    if(!bar) for (const view of [stack,front]) {
      const desc=view.all().find(n=>n.tag==='desc').textContent;
      assert.match(desc,/外した|ありません|removed|absent/);
      assert.doesNotMatch(desc,/lies along|lies at the bottom|横たわり/);
    }
  }
});

test('the door has a separate cylinder and a bolt extending across the gap into the strike', () => {
  for(const lang of ['ja','en']){
    const svg=lesson('door',lang);
    for(const name of ['leaf','frame','cylinder','bolt','strike','pocket']) assert.equal(svg.parts('door-'+name).length,1);
    const box=name=>{
      const nums=svg.parts('door-'+name)[0].getAttribute('d').match(/[0-9]+/g).map(Number);
      return [Math.min(nums[0],nums[2]),Math.max(nums[0],nums[2])];
    };
    const leaf=box('leaf'), frame=box('frame'), bolt=box('bolt');
    assert.ok(leaf[1]<frame[0] && bolt[0]<leaf[1] && bolt[1]>frame[0] && bolt[1]<frame[1]);
    assert.equal(svg.parts('bar-side').length,0);
  }
});

test('tool hit areas follow the moving grip, shaft, tip and wrench above the disc columns',()=>{
  const model=C.sampleTool(C.createToolState());
  const frame=gesture=>draw('renderStack',{model,selected:8,gesture});
  const idle=frame(), held=frame({kind:'pick',position:8,lift:1});
  const pick=held.parts('pick')[0], wrench=held.parts('wrench')[0];
  assert.notEqual(pick.getAttribute('transform'),idle.parts('pick')[0].getAttribute('transform'));
  assert.deepEqual(pick.all().filter(n=>n.dataset.toolDrag==='pick').map(n=>n.tag),['rect','path']);
  assert.equal(wrench.querySelector('[data-tool-drag="wrench"]').getAttribute('pointer-events'),'all');
  assert.ok(held.all().indexOf(pick)>held.all().indexOf(held.parts('disc-column').at(-1)));
  assert.match(frame({kind:'wrench',lift:1}).parts('wrench')[0].getAttribute('transform'),/^rotate/);
  assert.equal(draw('renderStack',{}).all().some(n=>n.dataset.toolDrag),false);
});

test('the tool stack preserves the key view housing proportions in both layouts',()=>{
  const model=C.sampleTool(C.createToolState());
  const key=draw('renderStack',{crop:false});
  const size=rect=>['x','width','height'].map(attr=>num(rect,attr));
  for(const lang of ['ja','en']) for(const compactStack of [false,true]){
    const tool=draw('renderStack',{model,lang,compactStack,crop:true});
    assert.equal(tool.getAttribute('viewBox'),key.getAttribute('viewBox'));
    for(const part of ['housing-side','housing-top']){
      const housing=tool.parts(part)[0];
      assert.deepEqual(size(housing),size(key.parts(part)[0]));
      for(let g=housing;g!==tool;g=g.parent) assert.ok(!g.getAttribute('transform'));
    }
  }
});

test('one rigid pick moves between all nine stops without shrinking the numbered strip',()=>{
  const model=C.sampleTool(C.createToolState());
  const project=x=>round3(D.STACK.end+(x-D.STACK.end)*D.TOOL_SIDE_SCALE);
  const frame=(selected,gesture)=>draw('renderStack',{model,selected,gesture});
  const view=frame(0).getAttribute('viewBox');
  assert.equal(view,D.STACK_VIEW.full);
  const [left,,width]=view.split(' ').map(Number);
  let geometry;
  for(let i=0;i<C.COUNT;i++) {
    const svg=frame(i), pick=svg.parts('pick')[0];
    const side=svg.parts('disc-side-column')[i], below=svg.parts('disc-column')[i];
    const center=rect=>round3(num(rect,'x')+num(rect,'width')/2);
    const expected=round3(D.STACK.x0+C.POSITIONS[i]*D.STACK.sx);
    assert.equal(center(below),expected);
    assert.equal(center(side),project(expected));
    assert.equal(side.parent,below.parent);
    assert.equal(num(side,'y')+num(side,'height'),num(below,'y'));
    assert.equal(num(pick,'data-tip-x'),center(side));
    assert.equal(svg.parts('side-index')[0].childNodes.at(-1).textContent,String(i+1));
    assert.equal(num(svg.parts('side-index')[0].childNodes.at(-1),'x'),center(side));
    const handle=pick.querySelector('[data-handle="true"]');
    const x0=center(side)+num(handle,'x');
    assert.ok(x0>left && x0+num(handle,'width')<project(D.STACK.x0));
    assert.ok(center(side)+23<left+width);
    for(const gesture of [null,{kind:'pick',position:i,lift:1},{kind:'pick',position:Math.max(0,i-.25),lift:0}]) {
      const group=gesture?frame(i,gesture).parts('pick')[0]:pick;
      const pos=gesture?.position??i;
      const along=C.POSITIONS[0]+(C.POSITIONS[1]-C.POSITIONS[0])*pos;
      const x=project(D.STACK.x0+along*D.STACK.sx);
      assert.equal(group.getAttribute('transform'),`translate(${x} ${num(group,'data-tip-y')})`);
      // Include grip details and both touch areas, ignoring unique gradient IDs.
      const shape=group.all().map(node=>[node.tag,...['d','transform','x','y','width','height','stroke-width'].map(k=>node.getAttribute(k))]);
      if(!geometry)geometry=shape;
      assert.deepEqual(shape,geometry);
    }
  }
});

test('each tool column stays aligned across views, numbers, hit areas and hints after projection',()=>{
  const model=C.sampleTool(C.createToolState());
  // Compare displayed centres, including any scale on a parent group.
  const centre=node=>{
    let x=num(node,'x')+num(node,'width')/2;
    for(let g=node;g;g=g.parent){
      const transform=g.getAttribute('transform');
      if(!transform)continue;
      const [,dx,sx]=transform.match(/^translate\(([\d.]+) 0\) scale\(([\d.]+) 1\)$/);
      x=x*Number(sx)+Number(dx);
    }
    return round3(x);
  };
  for(const lang of ['ja','en'])for(let i=0;i<C.COUNT;i++){
    const svg=draw('renderStack',{model,lang,selected:i,cue:{action:'push',index:i}});
    const slot=svg.parts('slot-number')[i];
    assert.equal(slot.textContent,String(i+1));
    const x=centre(slot);
    for(const name of ['disc-head','disc-arm','disc-across','disc-cut-top','disc-number','side-label','disc-column','disc-side-column']){
      assert.equal(centre(svg.parts(name)[i]),x,name+' '+(i+1));
    }
    const markers=svg.parts('tool-hint')[0].childNodes.filter(n=>n.tag==='rect');
    for(const rect of markers.slice(-2))assert.equal(centre(rect),x);
    assert.equal(num(svg.parts('pick')[0],'data-tip-x'),x);
  }
});

test('the wrench is end-on from the side and its two tips remain distinct from the front',()=>{
  const model=C.sampleTool(C.createToolState());
  for(const lang of ['ja','en']){
    const view=draw('renderStack',{model,lang});
    const wrench=view.parts('wrench')[0];
    assert.equal(wrench.parts('wrench-side-end').length,1);
    assert.equal(wrench.parts('wrench-butt').length,1);
    const box=wrench.querySelector('[data-tool-drag="wrench"]');
    const entry=num(view.parts('disc-side-column')[0],'x');
    assert.ok(num(box,'x')+num(box,'width')<entry);
    assert.ok(num(box,'y')>D.STACK.side.guide);
    assert.equal(draw('renderFront',{model,lang}).parts('wrench-end').length,2);
  }
});

test('the wrench grip extends past the housing without clipping or shifting the keyway',()=>{
  const projection=node=>node.getAttribute('transform').match(/^translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\)$/).slice(1).map(Number);
  for(const angle of [0,7,12,30,32.5,45,60,90]) {
    const face=draw('renderToolFace',{angle});
    const bare=draw('renderToolFace',{angle,wrenchVisible:false});
    const frame=scene=>projection(scene.parts('plug-turning')[0].parent);
    assert.deepEqual(frame(face),frame(bare));
    assert.equal(bare.parts('wrench-grip').length,0);
    const [cx,cy,scale]=frame(face);
    const [x,y,s]=projection(face.parts('wrench-grip')[0]);
    const [,,width,height]=face.getAttribute('viewBox').split(' ').map(Number);
    const rad=angle*Math.PI/180;
    // Check the two corners at the far end of the grip.
    for(const edge of [y-18*s,y+18*s]) {
      const left=cx+scale*(x*Math.cos(rad)-edge*Math.sin(rad));
      const top=cy+scale*(x*Math.sin(rad)+edge*Math.cos(rad));
      assert.ok(left>2 && left<width-2 && top>2 && top<height-2);
    }
    if(angle===0) {
      assert.equal(scale,1);
      assert.ok(-x>width*.6);
    }
  }
});

test('the face and the cutaway share both ends of the fork and turn together',()=>{
  const model=C.sampleTool(C.createToolState());
  for(const lang of ['ja','en'])for(const angle of [0,32.5,90])for(const wrenchVisible of [false,true]) {
    const state={lang,angle,wrenchVisible};
    const face=draw('renderToolFace',state);
    const section=draw('renderFront',{...state,model});
    const slot=face.parts('keyway')[0].childNodes[0];
    assert.equal(num(slot,'x'),-num(slot,'width')/2);
    assert.ok(num(slot,'width')>4*num(slot,'height'));
    assert.equal(face.parts('keyway')[0].parent,face.parts('plug-turning')[0]);
    assert.equal(face.parts('plug-turning')[0].getAttribute('transform'),`rotate(${angle})`);
    assert.ok(face.childNodes[0].textContent.includes(lang==='ja'?'鍵穴':'Keyway'));
    assert.equal(section.parts('pick-front').length,1);
    for(const scene of [face,section]) {
      assert.equal(scene.parts('wrench-front').length,Number(wrenchVisible));
      const ends=scene.parts('wrench-end');
      assert.equal(ends.length,wrenchVisible?2:0);
      if(!wrenchVisible)continue;
      assert.equal(scene.parts('wrench-front')[0].parent,scene.parts('plug-turning')[0]);
      const x=ends.map(end=>Number(end.getAttribute('transform').match(/^translate\((-?[\d.]+) 0\)$/)[1]));
      assert.equal(x[0],-x[1]);
      assert.ok(x[1]+6<num(slot,'width')/2 && x[1]-6>C.KEY.half*D.FACE.s+4);
    }
  }
});

test('side and front drill views mark the same part for each option',()=>{
  for (const render of [D.renderForceSide,D.renderDamage]) {
    const svg=new Node('svg');
    for (const phase of [0,1,2,0]) {
      render(svg,2,phase,'ja','Title','Description');
      const visible=svg.all().filter(n=>n.dataset.show===svg.dataset.phase).map(n=>n.dataset.part);
      assert.deepEqual(visible,[[],['bar-loss'],['housing-loss']][phase]);
    }
  }
});

test('the two hatched strips span the bar and stay on their own parts in section',()=>{
  const svg=new Node('svg');
  D.renderForceSide(svg,2,2,'ja','Title','Description');
  const bar=svg.parts('section-bar')[0];
  const tip=svg.parts('bar-loss')[0].childNodes[0];
  const wall=svg.parts('housing-loss')[0].childNodes[0];
  const bottom=r=>num(r,'y')+num(r,'height');
  for (const area of [tip,wall]) {
    assert.equal(num(area,'x'),num(bar,'x'));
    assert.equal(num(area,'width'),num(bar,'width'));
    assert.match(area.getAttribute('fill'),/^url\(#loss-/);
  }
  assert.ok(num(tip,'y')>num(bar,'y'));
  assert.equal(bottom(tip),bottom(bar));
  assert.ok(num(wall,'y')>bottom(bar));
  assert.ok(num(wall,'height')>=num(bar,'height'));
  assert.ok(bottom(wall)<317);
});

test('horizontal guides show only their thin edge in the side projection',()=>{
  for(const kind of [0,1,2]){
    const side=new Node('svg'),end=new Node('svg'),detail=new Node('svg');
    D.renderForceSide(side,kind,0,'ja','Side','Test');
    D.renderDamage(end,kind,0,'ja','End','Test');
    D.renderForce(detail,kind,'ja');
    assert.equal(side.parts('guide-edge-on').length,Number(kind!==0));
    assert.equal(detail.parts('guide-edge-on').length,0);
    if(kind===0) continue;
    const edge=side.parts('guide-edge-on')[0], group=side.parts('guide-blade')[0];
    const front=end.parts('guide-end')[0];
    const center=node=>Number(node.getAttribute('transform').match(/ ([-.\d]+)\)$/)[1]);
    assert.equal(edge.tag,'rect');
    assert.ok(num(edge,'width')>6*num(edge,'height'));
    assert.ok(Math.abs(num(edge,'height')/128-22/198)<.001);
    assert.ok(Math.abs((center(group)-116)/128-center(front)/198)<.001);
    assert.equal(group.childNodes.filter(node=>node.getAttribute('fill')!=='none').length,1);
  }
});

test('the saw guide projects above its recessed foot and has a stepped, flat end',()=>{
  const svg=new Node('svg');
  D.renderDamage(svg,1,0,'ja','Title','Description');
  const guide=svg.parts('guide-end')[0];
  const [foot,shank,tip]=guide.childNodes;
  assert.deepEqual([foot,shank,tip].map(n=>n.dataset.part),['guide-foot','guide-shank','guide-tip']);
  assert.ok(foot.childNodes.length && shank.childNodes.length);
  assert.equal(tip.tag,'path');
  assert.match(tip.getAttribute('d'),/V-5H-22V-11.*V5H22V11/);
  assert.ok(!guide.childNodes.some(n=>n.tag==='circle'||n.tag==='ellipse'));
  const slot=svg.parts('keyway')[0].childNodes[0];
  assert.ok(num(slot,'width')>108 && num(slot,'height')>22);
});

test('each drill example has a circular end and a matching, separate hatched strip',()=>{
  const front=new Node('svg'),side=new Node('svg');
  D.renderDamage(front,2,0,'ja','Title','Description');
  D.renderForceSide(side,2,0,'ja','Title','Description');
  const ends=[];
  for (const part of ['bar-loss','housing-loss']){
    const [a,b]=[front,side].map(svg=>svg.parts(part)[0]);
    const circle=a.parts('bore-end')[0], strip=b.parts('bore-section')[0];
    assert.equal(a.dataset.show,b.dataset.show);
    assert.equal(circle.tag,'circle');
    assert.ok(num(circle,'r')>0);
    assert.equal(strip.tag,'rect');
    assert.ok(num(strip,'width')>num(strip,'height'));
    for(const n of [circle,strip]) assert.match(n.getAttribute('fill'),/^url\(#loss-/);
    ends.push(circle);
  }
  assert.equal(num(ends[0],'cx'),0);
  assert.equal(num(ends[0],'r'),num(ends[1],'r'));
  assert.ok(num(ends[1],'cx')>num(ends[0],'r'));
  assert.notEqual(ends[0].parent.dataset.show,ends[1].parent.dataset.show);
});

test('side and end views of the drill bit have the same center and diameter relative to the body',()=>{
  const side=new Node('svg'),front=new Node('svg');
  D.renderForceSide(side,2,0,'en','Title','Description');
  D.renderDamage(front,2,0,'en','Title','Description');
  const section=side.parts('bit-side')[0], tip=front.parts('bit-end')[0];
  const [,y,scale]=section.getAttribute('transform').match(/translate\(0 ([-.\d]+)\) scale\(1 ([.\d]+)\)/).map(Number);
  const yEnd=Number(tip.getAttribute('transform').match(/translate\(0 ([-.\d]+)\)/)[1]);
  assert.ok(Math.abs((y-116)/128-yEnd/198)<.001);
  assert.ok(Math.abs(9*scale/128-num(tip.childNodes[0],'ry')/198)<.001);
});

test('the key count diagrams use the same C-disc, pivot and contact as the live front view', () => {
  for (const side of ['L','R']) for (let depth=0;depth<=C.MAX_DEPTH;depth++) {
    const key=C.keyFromCuts(Array.from({ length:C.COUNT },()=>({side,depth})));
    const lock={sides:Array(C.COUNT).fill(side),steps:Array(C.COUNT).fill(depth)};
    const live=draw('renderFront',{selected:0,key,lock,bar:false});
    const svg=draw('renderCountEdge',{side,depth});
    for (const [id,attr] of [['disc-front','d'],['disc-turning','transform'],['axis-rod','cx'],
      ['backup-pin','cy'],['tumbler-spring','d'],['key-section','width']]) {
      const value=svg.parts(id)[0].getAttribute(attr);
      assert.ok(value);
      assert.equal(value,live.parts(id)[0].getAttribute(attr));
    }
    assert.equal(num(svg.parts('key-contact-edge')[0],'x1'),round3(D.FACE.cx+D.FACE.s*C.keyEdgeX(side,depth)));
    assert.equal(num(svg.parts('key-pass-edge')[0],'x1'),round3(D.FACE.cx+D.FACE.s*C.sign(side)*C.KEY.half));
  }
});

test('key counting keeps the same highlighted left or right edge in both projections, including depth zero', () => {
  for (const lang of ['ja','en']) for (const side of ['L','R']) {
    const left=side==='L', color=left?'#185789':'#984506';
    const title=lang==='ja'?(left?'鍵の左の縁':'鍵の右の縁'):(left?'Left edge of key':'Right edge of key');
    for (let depth=0;depth<=C.MAX_DEPTH;depth++) {
      const svg=draw('renderCountEdge',{lang,side,depth});
      assert.equal(svg.parts('count-edge-name')[0].textContent,title);
      const profile=svg.parts('count-edge-profile')[0];
      assert.equal(profile.getAttribute('stroke'),color);
      assert.equal(svg.parts('key-contact-edge')[0].getAttribute('stroke'),color);
      const [a,b,c,d]=polygon(profile);
      const band=svg.parts('count-key-band')[0];
      const width=num(band,'width');
      assert.equal(a[0],d[0]);
      assert.equal(b[0],c[0]);
      assert.equal(b[0],round3(num(band,'x')+(left?0:width)));
      assert.equal(round3((b[0]-a[0])*C.sign(side)/width),round3(C.KEY.step*depth/(C.KEY.half+C.keyEdge(depth))));
    }
  }
});

test('the count lens magnifies exactly the spot circled on the full key',()=>{
  for(const lang of ['ja','en']) for(const side of ['L','R']) for(let depth=0;depth<=C.MAX_DEPTH;depth++){
    const svg=draw('renderCountEdge',{lang,side,depth});
    const full=svg.parts('count-whole-key')[0], detail=svg.parts('count-flat-face')[0];
    const ring=svg.parts('count-source-ring')[0], lens=svg.parts('count-lens-ring')[0];
    assert.equal(svg.parts('count-zoom-label')[0].textContent,lang==='ja'?'縁を拡大':'Zoom');
    assert.ok(num(lens,'rx')>4*num(ring,'rx'));
    assert.equal(full.parts('key-bow-hole').length,1);
    assert.equal(ring.getAttribute('stroke'),lens.getAttribute('stroke'));
    const slot=num(full,'data-slot')-1;
    const profile=polygon(svg.parts('count-edge-profile')[0]);
    const cuts=C.cutsOf(C.KEYS.B);
    cuts[slot-1]=cuts[slot+1]={side:null,depth:0};
    cuts[slot]={side,depth};
    const ref=keyOutline(draw('renderStack',{key:C.keyFromCuts(cuts),insertion:.25}));
    for(const [view,circle] of [[full,ring],[detail,lens]]){
      const blade=view.parts('key-blade')[0],k=num(blade,'data-scale');
      const transform=blade.parent.parent.getAttribute('transform');
      assert.match(transform,/rotate\(-90\) scale\(1 -1\)$/);
      const [x,y]=transform.match(/-?[0-9.]+/g).map(Number);
      const offset=C.keyEdgeX(side,depth)*D.STACK.top.unit/D.STACK.sx*k;
      assert.ok(Math.abs(x+offset-num(circle,'cx'))<.001);
      assert.equal(y,num(circle,'cy'));
      assert.equal(num(blade,'data-origin-x'),round3(-C.POSITIONS[slot]*k));
      const shape=keyOutline(view);
      assert.equal(shape.length,ref.length);
      shape.forEach(([a,b],i)=>{
        assert.ok(Math.abs(a-ref[i][0])<.01 && Math.abs(b-ref[i][1])<.01);
      });
    }
    assert.equal(profile[1][0],num(lens,'cx'));
    assert.equal((profile[1][1]+profile[2][1])/2,num(lens,'cy'));
    const refId=detail.getAttribute('clip-path').slice(5,-1);
    const clip=svg.all().find(e=>e.tag==='clipPath'&&e.getAttribute('id')===refId);
    assert.equal(num(clip.childNodes[0],'r'),num(lens,'rx'));
  }
});

test('the turning tool tapers as in the 3D side view and has ten grip ridges at the end',()=>{
  const side=new Node('svg'), end=new Node('svg'), thumb=new Node('svg');
  D.renderForceSide(side,0,0,'ja','Side','Test');
  D.renderDamage(end,0,0,'en','End','Test');
  D.renderForce(thumb,0,'ja');
  const tip=polygon(side.parts('turning-tip-side')[0]);
  assert.deepEqual(polygon(thumb.parts('turning-tip-side')[0]),tip);
  assert.equal(end.parts('turning-ridge').length,10);
  const top=tip.slice(0,4), bottom=tip.slice(4).reverse();
  // Section heights of the flat tip in turning() at yaw 0 and pitch 0.
  const heights=top.map(([x,y],i)=>{
    assert.equal(x,bottom[i][0]);
    assert.equal((y+bottom[i][1])/2,116);
    if(i) assert.ok(x>top[i-1][0]);
    return bottom[i][1]-y;
  });
  assert.deepEqual(heights,[24,10,8,4]);
  // The end drawing uses twice the scale of the side drawing.
  const path=end.parts('turning-tip-end')[0].getAttribute('d');
  const ys=[...path.matchAll(/(?:[ML]-?\d+ |V)(-?\d+)/g)].map(m=>Number(m[1]));
  assert.equal(Math.max(...ys)-Math.min(...ys),2*heights.at(-1));
  const xs=[...path.matchAll(/[MLH](-?\d+)/g)].map(m=>Number(m[1]));
  assert.ok(Math.max(...xs)-Math.min(...xs)>2*heights.at(-1));
  assert.ok(ys.includes(-1) && ys.includes(1),'channels on opposite faces');
});

test('lesson 04 marks the same entry in the door plan and side section in both languages',()=>{
  for(const lang of ['ja','en']){
    const door=lesson('door',lang), bar=lesson('bar',lang);
    const scale=(332-61)/(D.STACK.end-D.STACK.x0);
    const centers=[[106.5,145.5],[61+6.5*scale,32+(161-D.STACK.side.housing[0])*scale]];
    for(const [i,svg] of [door,bar].entries()){
      const [ring]=svg.parts('lesson-entry-ring'), [label]=svg.parts('lesson-entry-label');
      assert.equal(label.textContent,lang==='ja'?'入口':'Entry');
      assert.equal(label.getAttribute('fill'),ring.getAttribute('stroke'));
      assert.equal(ring.getAttribute('fill'),'none');
      assert.equal(ring.getAttribute('stroke'),door.parts('lesson-entry-ring')[0].getAttribute('stroke'));
      assert.ok(Math.abs(num(ring,'cx')-centers[i][0])<.001);
      assert.ok(Math.abs(num(ring,'cy')-centers[i][1])<.001);
      assert.ok(num(ring,'rx')>9 && num(ring,'ry')>9);
    }
  }
});

test('short tip travels a third of the plug depth as a unit while the housing stays fixed',()=>{
  const side=new Node('svg'),front=new Node('svg');
  const update=(insertion,angle,cursor,phase)=>D.renderTurnDemo(side,front,{insertion,angle,cursor,phase},'ja',phase);
  update(0,0,0,'insert');
  const slide=side.querySelector('[data-turn-drag="slide"]');
  const plug=front.parts('demo-plug')[0],casePart=front.parts('housing')[0];
  const pos=()=>Number(slide.getAttribute('transform').match(/translate\(([-.0-9]+)/)[1]);
  const tip=()=>pos()+406*.69;
  assert.ok(tip()<310);
  const first=pos();
  const blade=side.parts('turning-tip-side')[0];
  update(.5,0,0,'insert');
  assert.ok(Math.abs((pos()-first)-D.TURN_TRAVEL/2)<.01);
  update(1,6,30,'stop');
  assert.ok(Math.abs((tip()-310)/262-1/3)<.001);
  assert.ok(pos()+(236+10*170/62)*.69<310,'the shoulder remains outside');
  assert.equal(side.parts('turning-tip-side')[0],blade);
  assert.equal(plug.getAttribute('transform'),'rotate(6)');
  const depth=tip();
  update(1,90,90,'end');
  assert.equal(tip(),depth);
  assert.equal(front.parts('housing')[0],casePart);
  assert.equal(casePart.getAttribute('transform'),null);
  assert.equal(plug.getAttribute('transform'),'rotate(90)');
  assert.equal(front.parts('keyway')[0].parent,plug);
  assert.equal(front.parts('turning-tip-end')[0].parent.parent,plug);
});

test('the bar crosses into the housing groove before damage in both sections',()=>{
  for(const kind of [0,2]){
    const side=new Node('svg');
    D.renderForceSide(side,kind,0,'ja','Title','Description');
    const bar=side.parts('section-bar')[0], groove=side.parts('case-groove')[0];
    assert.ok(groove && groove.parent!==bar.parent);
    const [,top,bottom]=groove.getAttribute('d').match(/M\d+ (\d+)V(\d+)/).map(Number);
    const end=num(bar,'y')+num(bar,'height');
    assert.ok(num(bar,'y')<top && end>top && end<bottom);
    if(kind===2){
      const loss=side.parts('bar-loss')[0].childNodes[0];
      assert.ok(num(loss,'y')<top,'the remaining bar stops short of the groove');
    }
  }
});
test('the two guide thumbnails have flat ends and the ring has two section marks',()=>{
  for(const kind of [1,2]){
    const thumb=new Node('svg');
    D.renderForce(thumb,kind,'en');
    const face=thumb.parts('guide-flat-end')[0];
    assert.equal(face.parent,thumb.parts('guide-blade')[0]);
    assert.match(face.childNodes[0].getAttribute('d'),/L7 -10V15/);
  }
  const side=new Node('svg'),front=new Node('svg');
  D.renderForceSide(side,1,0,'ja','Title','Description');
  D.renderDamage(front,1,0,'ja','Title','Description');
  for(const part of ['retainer','cut-ring']){
    assert.equal(side.parts(part)[0].childNodes.length,2);
    assert.equal(front.parts(part)[0].childNodes[0].tag,'ellipse');
    assert.equal(side.parts(part)[0].dataset.show,front.parts(part)[0].dataset.show);
  }
  assert.equal(side.parts('loose-label')[0].dataset.show,'2');
});

test('hole saw scrubs the ring, then moves the plug, and reverses both in place',()=>{
  const side=new Node('svg'),front=new Node('svg');
  function show(phase,value){
    D.renderForceSide(side,1,phase,'ja','Title','Body',value);
    D.renderDamage(front,1,phase,'ja','Title','Body',value);
    for(const svg of [side,front])assert.equal(svg.dataset.position,String(value));
  }
  show(1,-50);
  const plug=side.parts('moving-plug')[0];
  const ring=front.parts('cut-ring')[0];
  assert.match(ring.getAttribute('clip-path'),/^url\(#ring-progress-/);
  assert.equal(front.parts('spinning-rim')[0].getAttribute('transform'),'rotate(180)');
  assert.equal(plug.getAttribute('transform'),'translate(0 0)');
  show(2,50);
  assert.equal(side.parts('moving-plug')[0],plug);
  assert.equal(front.parts('cut-ring')[0],ring);
  assert.equal(front.dataset.separating,'true');
  assert.equal(front.parts('damage-caption')[0].textContent,'分離の途中');
  assert.equal(plug.getAttribute('transform'),'translate(-137.5 0)');
  show(2,100);
  assert.equal(front.dataset.separating,undefined);
  assert.equal(plug.getAttribute('transform'),'translate(-275 0)');
  show(0,-100);
  assert.equal(plug.getAttribute('transform'),'translate(0 0)');
  assert.equal(side.parts('damage-caption')[0].textContent,'');
});

test('drill examples scale a strip in section and a circle in the front view',()=>{
  const side=new Node('svg'),front=new Node('svg');
  for(const [phase,value,part] of [[1,-25,'bar-loss'],[2,25,'housing-loss']]){
    D.renderForceSide(side,2,phase,'en','Title','Body',value);
    D.renderDamage(front,2,phase,'en','Title','Body',value);
    assert.match(side.parts(part)[0].getAttribute('transform'),/scale\(0\.25 1\)/);
    assert.match(front.parts(part)[0].getAttribute('transform'),/scale\(0\.25 0\.25\)/);
    assert.equal(front.parts('damage-caption')[0].textContent,'Cutting');
    assert.equal(front.parts('damage-carrier').length,1);
  }
});

test('all damage sections match the key view bar color, edge and aspect ratio',()=>{
  const reference=draw('renderStack',{}).parts('bar-side')[0].childNodes[0];
  const ratio=num(reference,'height')/num(reference,'width');
  const sections=[];
  for(const kind of [0,1,2]){
    const svg=new Node('svg');
    D.renderForceSide(svg,kind,0,'ja','Side','Description');
    sections.push(svg);
  }
  const turn=new Node('svg');
  D.renderTurnDemo(turn,new Node('svg'),{insertion:0,angle:0,cursor:0,phase:'insert'},'en','Test');
  for(const svg of [...sections,turn]){
    assert.equal(svg.parts('section-bar').length,1);
    const bar=svg.parts('section-bar')[0];
    for(const attr of ['fill','stroke','stroke-width'])assert.equal(bar.getAttribute(attr),reference.getAttribute(attr));
    assert.ok(num(bar,'rx')>0);
    assert.ok(Math.abs(num(bar,'height')-num(bar,'width')*ratio)<1);
  }
});

test('the intact bar in the front comparisons has the same neck, shoulders and tip as the key view',()=>{
  const ref=draw('renderFront',{}),{cx,cy,s,plug}=D.FACE;
  const turn=new Node('svg');
  D.renderTurnDemo(new Node('svg'),turn,{insertion:0,angle:0,cursor:0,phase:'insert'},'ja','Test');
  const projections=[[turn,98]];
  for(const kind of [0,2]){
    const svg=new Node('svg');
    D.renderDamage(svg,kind,0,'en','Front','Description');
    projections.push([svg,97]);
  }
  for(const [svg,radius] of projections){
    for(const name of ['bar-front','bar-groove-front']){
      const current=svg.parts(name)[0],source=ref.parts(name)[0];
      const expected=polygon(source),actual=polygon(current);
      assert.equal(actual.length,expected.length);
      for(const [index,[x,y]] of actual.entries()){
        const [u,v]=expected[index];
        assert.ok(Math.abs(x-(u-cx)*radius/(s*plug))<.002);
        assert.ok(Math.abs(y-(v-cy)*radius/(s*plug))<.002);
      }
      if(name==='bar-front')assert.equal(current.getAttribute('fill'),source.getAttribute('fill'));
      assert.equal(current.getAttribute('stroke'),source.getAttribute('stroke'));
    }
  }
});

test('reversing the turning demo restores the bar outline and height together',()=>{
  const side=new Node('svg'),front=new Node('svg');
  const update=(phase,angle)=>D.renderTurnDemo(side,front,{insertion:1,angle,cursor:angle,phase},'ja',phase);
  update('insert',0);
  const bar=side.parts('section-bar')[0],profile=front.parts('bar-front')[0];
  const height=num(bar,'height'),shape=profile.getAttribute('points'),edge=profile.getAttribute('stroke');
  const tip=()=>Math.max(...polygon(profile).map(p=>p[1]));
  const initialTip=tip();
  update('stop',6);
  assert.equal(profile.getAttribute('points'),shape);
  assert.notEqual(profile.getAttribute('stroke'),edge);
  update('end',90);
  assert.ok(num(bar,'height')<height);
  assert.ok(tip()<initialTip);
  update('insert',0);
  assert.equal(num(bar,'height'),height);
  assert.equal(profile.getAttribute('points'),shape);
  assert.equal(profile.getAttribute('stroke'),edge);
});

test('the gold tip moves across the keyway, with matching front and lower projections',()=>{
  const {side,top,x0,sx}=D.STACK;
  for (let i=0;i<C.COUNT;i++) {
    let state=C.updateTool(C.createToolState('all'),'tension');
    const sign=C.LOCK.sides[i]==='L'?1:-1;
    const x=round3(x0+sx*C.POSITIONS[i]);
    for(let step=0;step<=C.REST;step++) {
      const model=C.sampleTool(state);
      const source={model,selected:i,angle:model.angle,cue:{action:'push',index:i}};
      const stack=draw('renderStack',source),front=draw('renderFront',source);
      const edge=stack.parts('pick-side')[0],pick=stack.parts('pick')[0],spot=stack.parts('pick-contact')[0].childNodes.find(el=>el.tag==='circle');
      assert.equal(edge.getAttribute('transform'),`translate(${x} ${side.guide})`);
      const order=stack.all();
      assert.ok(order.indexOf(pick)<order.indexOf(stack.parts('disc-across')[0]));
      assert.ok(order.indexOf(spot)>order.indexOf(stack.parts('disc-across').at(-1)));
      assert.equal(num(spot,'cx'),x);
      assert.equal(num(spot,'cy'),num(pick,'data-tip-y'));
      const offset=sign*C.keyEdge(C.REST-step);
      assert.equal(num(spot,'cy'),round3(top.keyY+offset*top.unit));
      assert.equal(pick.dataset.side,model.discs[i].side);
      const line=front.parts('pick-front')[0];
      assert.equal(num(line,'y1'),num(line,'y2'));
      assert.equal(round3(num(line,'x2')-num(line,'x1')),round3(-offset*D.FACE.s));
      const arrow=front.parts('pick-direction')[0].childNodes[0];
      assert.ok(arrow.getAttribute('d').includes('H'+(D.FACE.cx-43*sign)+'M'));
      const last=stack.parts('tool-hint')[0].childNodes.at(-1);
      assert.ok(last.getAttribute('d').includes('V'+(top.keyY+sign*93)+'M'));
      if (step<C.REST) state=C.updateTool(state,'push',i);
    }
  }
});

test('the two key depths tilt one plate over a fixed bar with one or two deep cuts',()=>{
  for(const lang of ['ja','en']) for(const [kind,last,number] of [['wide',2,1],['double',3,2]]){
    const svg=new Node('svg');
    D.renderGatePair(svg,kind,lang);
    const panels=svg.parts('gate-view');
    assert.deepEqual(panels.map(p=>num(p,'data-key-depth')),[1,last]);
    for(const [i,panel] of panels.entries()){
      assert.equal(num(panel,'data-angle'),C.poseAngle('L',i?last:1));
      const [lens]=panel.parts('gate-lens');
      const floors=lens.parts('gate-floor');
      assert.equal(floors.length,number);
      const bars=panel.parts('bar-front');
      assert.equal(bars.length,2);
      const [bar]=lens.parts('bar-front');
      assert.equal(num(bar,'data-drop'),C.BAR_TRAVEL);
      const top=bar.getAttribute('points').split(' ').map(v=>v.split(',').map(Number)).slice(5,7);
      assert.equal((top[0][0]+top[1][0])/2,90+180*i);
      const [frame]=lens.childNodes;
      for(const f of floors) for(const end of [1,2]) {
        assert.ok(num(f,'x'+end)>num(frame,'x') && num(f,'x'+end)<num(frame,'x')+num(frame,'width'));
        assert.ok(num(f,'y'+end)>num(frame,'y') && num(f,'y'+end)<num(frame,'y')+num(frame,'height'));
      }
      const [fit]=floors.filter(f=>num(f,'x1')<=top[0][0] && num(f,'x2')>=top[1][0]);
      assert.ok(fit && Math.max(num(fit,'y1'),num(fit,'y2'))<top[0][1]);
      if(number===2)assert.equal(fit,floors[1-i]);
    }
  }
});

test('the full cut, dummy and half cut use one scale and the correct reference line',()=>{
  for(const lang of ['ja','en']){
    const svg=new Node('svg');
    D.renderGateDepths(svg,lang);
    const samples=svg.parts('depth-sample');
    assert.deepEqual(samples.map(s=>num(s,'data-depth')),[C.CUT_DEPTH,C.DUMMY_DEPTH,C.CUT_DEPTH/2]);
    assert.equal(num(samples[0],'data-width'),num(samples[2],'data-width'));
    const [ref]=svg.parts('depth-reference');
    for(const [i,s] of samples.entries()){
      const floor=s.all().find(c=>c.tag==='line');
      assert.equal(num(floor,'y1')===num(ref,'y1'),i===0);
      assert.equal(num(s,'data-depth')>=C.BAR_TRAVEL-C.BAR_GAP,i===0);
    }
  }
});

test('the saw and drill use the same slide and dial with synchronized, reversible views',()=>{
  const side=new Node('svg'),front=new Node('svg');
  for(const [kind,wall] of [[1,false],[2,false],[2,true],[1,false]]){
    const update=p=>D.renderTurnDemo(side,front,{
      kind,wall,progress:p,insertion:Math.min(1,p/40),cursor:Math.max(0,p-40)*1.5,
      cut:Math.min(1,Math.max(0,p-40)/(kind===1?20:60)),
      out:kind===1?Math.max(0,p-70)/30:0
    },'ja',String(p));
    update(0);
    const slide=side.querySelector('[data-turn-drag="slide"]');
    const handle=front.parts('turn-handle')[0];
    const pos=()=>parseFloat(slide.getAttribute('transform').split('(')[1]);
    const initial=pos();
    assert.ok(front.querySelector('[data-turn-drag="turn"]'));
    assert.equal(side.parts('attachment-side').length,1);
    assert.equal(side.parts('section-bar').length,1);
    assert.equal(front.parts('guide-in-slot')[0].getAttribute('opacity'),'0');
    update(40);
    assert.ok(pos()>initial);
    assert.equal(front.parts('guide-in-slot')[0].getAttribute('opacity'),'1');
    assert.equal(side.dataset.phase,'0');
    assert.equal(front.dataset.phase,'0');
    update(60);
    assert.equal(side.dataset.phase,wall?'2':'1');
    assert.equal(front.dataset.phase,side.dataset.phase);
    assert.equal(handle.getAttribute('transform'),'rotate(30)');
    if(kind===1){
      assert.equal(side.parts('moving-plug')[0].getAttribute('transform'),'translate(0 0)');
      update(85);
      assert.equal(front.getAttribute('data-separating'),'true');
    }else{
      assert.equal(front.parts('bore-detail')[0].getAttribute('opacity'),wall?'0':'1');
      const id=wall?'housing-loss':'bar-loss';
      assert.match(side.parts(id)[0].getAttribute('transform'),/scale\(0\.33/);
      assert.match(front.parts(id)[0].getAttribute('transform'),/scale\(0\.33/);
    }
    update(100);
    assert.equal(front.getAttribute('data-separating'),null);
    assert.equal(handle.getAttribute('transform'),'rotate(90)');
    assert.equal(slide.getAttribute('opacity'),'0');
    update(0);
    assert.equal(pos(),initial);
    assert.equal(side.dataset.phase,'0');
    assert.equal(front.dataset.phase,'0');
    assert.equal(slide.getAttribute('opacity'),'1');
    assert.equal(handle.getAttribute('transform'),'rotate(0)');
  }
});

// Exercise all fifteen contiguous groups and all thirty-five key positions.
function visitGroupDiscs(check) {
  const svg=new Node('svg');
  for(const lang of ['ja','en']) for(let low=0;low<=C.MAX_DEPTH;low++){
    for(let high=low;high<=C.MAX_DEPTH;high++){
      const group=Array.from({length:high-low+1},(_,i)=>low+i);
      for(const depth of group){
        D.renderGroupDisc(svg,group,depth,lang);
        const id=lang+' ['+group+'] depth '+depth;
        const panels=svg.parts('gate-view');
        assert.equal(panels.length,1,id);
        const [panel]=panels;
        assert.equal(num(panel,'data-key-depth'),depth,id);
        assert.equal(num(panel,'data-angle'),C.poseAngle('L',depth),id);
        assert.equal(panel.parts('gate-floor').length,2,id);
        const [lens]=panel.parts('gate-lens');
        assert.equal(lens.parts('gate-floor').length,1,id);
        for(const view of [panel,lens]){
          const frame=view.querySelector(':scope > rect');
          const [bar]=view.parts('bar-front'), [floor]=view.parts('gate-floor');
          const ends=[1,2].map(i=>[num(floor,'x'+i),num(floor,'y'+i)]);
          check({low,high,depth,frame,bar,floor,ends,view,zoom:view===lens,id:id+(view===lens?' detail':' overview')});
        }
      }
    }
  }
}

test('every grouped cut fits both frames and clears the full top edge of the bar',()=>{
  visitGroupDiscs(({frame,bar,floor,ends,zoom,id})=>{
    const radius=num(floor,'stroke-width')/2;
    for(const [x,y] of ends){
      assert.ok(x-radius>=num(frame,'x') && x+radius<=num(frame,'x')+num(frame,'width'),id+' x='+x);
      assert.ok(y-radius>=num(frame,'y') && y+radius<=num(frame,'y')+num(frame,'height'),id+' y='+y);
    }
    const [[x1,y1],[x2,y2]]=ends;
    const top=polygon(bar).slice(5,7);
    assert.equal((top[0][0]+top[1][0])/2,90,id);
    // A sloping floor need only clear the bar where they overlap.
    // At full size check the outlines, and in the lens include both strokes.
    const margin=zoom?radius+num(bar,'stroke-width')/2:0;
    for(const [x,y] of top){
      assert.ok(x1<x && x<x2,id);
      const floorY=y1+(x-x1)*(y2-y1)/(x2-x1);
      assert.ok(y-floorY>margin,id+' gap='+(y-floorY));
    }
  });
});

test('the two walls of a grouped cut rotate with the same left disc at every depth',()=>{
  visitGroupDiscs(({low,high,depth,bar,ends,view,zoom,id})=>{
    const scale=zoom?18:6;
    const yOrigin=polygon(bar)[5][1]+C.barSection(1)[5][1]*scale;
    const [plate]=view.parts(zoom?'gate-detail':'gate-disc');
    const rim=plate.getAttribute('d').slice(1,-1).split(' ').map(p=>p.split(',').map(Number));
    // The left wall belongs to the highest depth, the right to the lowest.
    // Undo the rotation and compare both ends of each wall in disc space.
    const k=rim.findIndex(([x,y])=>x===ends[0][0] && y===ends[0][1]);
    assert.ok(k>0,id);
    assert.deepEqual(rim.slice(k,k+2),ends,id);
    for(const [step,offset,at] of [[high,0,k-1],[low,2,k+1]]){
      const ref=C.discShape('L',step);
      for(let j=0;j<2;j++){
        const [x,y]=rim[at+j];
        const point=C.rotateAbout([(x-90)/scale,(yOrigin-y)/scale],C.DISC.pivot,-C.poseAngle('L',depth));
        const [a,b]=ref.points[ref.parts.indexOf('cut')+offset+j];
        assert.ok(Math.hypot(point[0]-a,point[1]-b)<.0002,id+' wall '+step);
      }
    }
  });
});

for(const [label,kind,wall] of [['saw',1,false],['drill (bar)',2,false],['drill (wall)',2,true]]){
  test(label+' keeps the seated guide in place and rewinds both views',()=>{
    const side=new Node('svg'),front=new Node('svg');
    const transform=node=>node.getAttribute('transform');
    const x=pose=>parseFloat(pose.split('(')[1]);
    const frame=p=>{
      D.renderTurnDemo(side,front,{
        kind,wall,progress:p,insertion:Math.min(1,p/40),cursor:Math.max(0,p-40)*1.5,
        cut:kind===1?Math.min(1,Math.max(0,p-40)/20):Math.max(0,p<60?(p-44)/48:(p-40)/60),
        out:kind===1?Math.max(0,p-70)/30:0
      },'ja',String(p));
      const slide=side.querySelector('[data-turn-drag="slide"]');
      const guide=side.parts('seated-guide')[0];
      const edge=guide.parts('guide-edge-on')[0];
      assert.equal(side.parts('guide-edge-on').length,1);
      assert.equal(slide.parts('guide-edge-on').length,0);
      assert.equal(transform(guide),transform(slide));
      const path=[edge.getAttribute('x'),edge.getAttribute('width')];
      for(let node=edge;node!==side;node=node.parent)path.push(transform(node));
      return {
        path,slide:transform(slide),bit:kind===2?transform(slide.parts('bit-side')[0]):null,
        sideOpacity:guide.getAttribute('opacity'),
        frontOpacity:front.parts('guide-in-slot')[0].getAttribute('opacity')
      };
    };
    const steps=[0,20,40,44,60,65,70,80,92,100];
    const frames=new Map(steps.map(p=>[p,frame(p)]));
    const seated=frames.get(40);
    assert.ok(x(frames.get(0).slide)<x(frames.get(20).slide));
    assert.ok(x(frames.get(20).slide)<x(seated.slide));
    for(const [p,f] of frames){
      if(p<=40)assert.equal(f.bit,seated.bit);
      if(p<40)continue;
      assert.deepEqual(f.path,seated.path,'guide at '+p);
      assert.equal(f.slide,seated.slide);
      assert.equal(f.frontOpacity,f.sideOpacity);
      if(kind===2 || p<=60)assert.equal(f.frontOpacity,'1');
      else if(p>=70)assert.equal(f.frontOpacity,'0');
      else assert.ok(+f.frontOpacity>0 && +f.frontOpacity<1);
    }
    if(kind===2){
      let previous=x(seated.bit);
      for(const p of [44,60,80,92]){
        const current=x(frames.get(p).bit);
        assert.ok(current>previous,'bit advances at '+p);
        previous=current;
      }
    }
    for(const p of steps.reverse())assert.deepEqual(frame(p),frames.get(p),'rewind to '+p);
  });
}
