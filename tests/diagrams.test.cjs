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

test('in the side view the gap of each disc sits one unit per step from the line under the bar', () => {
  const T = D.STACK.side;
  for (const name of ['A', 'B', 'C']) {
    const svg = draw('renderStack', { key: C.KEYS[name] });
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
  const on = draw('renderStack', {});
  assert.equal(on.parts('bar-side').length, 1);
  assert.equal(on.parts('bar-groove-side').length, 1);
  assert.equal(on.parts('bar-side')[0].getAttribute('data-drop'), '0');
  assert.equal(draw('renderStack', { angle: C.BAR_WEDGE / 2 }).parts('bar-side')[0].getAttribute('data-drop'), '0.5');
  assert.equal(draw('renderStack', { angle: 90 }).parts('bar-side')[0].getAttribute('data-drop'), '1');
  // Key A cannot turn with the bar, so the bar never drops for it.
  assert.equal(draw('renderStack', { key: C.KEYS.A, angle: 90 }).parts('bar-side')[0].getAttribute('data-drop'), '0');
  const off = draw('renderStack', { bar: false });
  assert.equal(off.parts('bar-side').length, 0);
  assert.equal(off.parts('bar-groove-side').length, 0);
  assert.equal(off.parts('bar-line').length, 0);
  assert.equal(off.parts('no-bar-side').length, 1);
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

test('from above, the key is the profile of the core with the left edge on the upper side, and works as a slider', () => {
  const svg = draw('renderStack', { insertion: .5 });
  const key = svg.querySelector('[data-part="key-shape"]');
  assert.equal(key.getAttribute('role'), 'slider');
  assert.equal(key.getAttribute('aria-valuenow'), '50');
  const S = D.STACK, B = S.top, x = S.x0 + C.TIP * (.5 - 1) * S.sx;
  const d = svg.parts('key-blade')[0].getAttribute('d');
  C.POSITIONS.forEach((px, i) => {
    const at = Number((x + (px - C.CUT_FLAT) * S.sx).toFixed(3));
    const up = Number((B.keyY - (B.keyHalf - C.KEYS.B.left[i] * B.keyStep)).toFixed(3));
    const down = Number((B.keyY + (B.keyHalf - C.KEYS.B.right[i] * B.keyStep)).toFixed(3));
    assert.ok(d.includes(at + ' ' + up), 'left edge (upper side) at ' + (i + 1));
    assert.ok(d.includes(at + ' ' + down), 'right edge (lower side) at ' + (i + 1));
  });
  // The blade is wide: wider than the pitch of the discs.
  assert.ok(2 * B.keyHalf > 14 * S.sx);
  // The key is also seen edge-on in the side view, as a thin strip that can be dragged.
  const thin = svg.parts('key-edge-on')[0];
  assert.equal(thin.getAttribute('data-key-drag'), 'true');
  assert.ok(Number(svg.parts('key-thin')[0].getAttribute('height')) <= 2 * S.side.keyThick);
});

test('each disc rests on the edge on its own side: left discs on the upper side, right discs on the lower side', () => {
  const B = D.STACK.top;
  for (const p of [0, .6, 1]) {
    const svg = draw('renderStack', { key: C.KEYS.A, insertion: p });
    const model = C.sample(C.KEYS.A, p);
    svg.all().filter(n => n.getAttribute('data-disc-top')).forEach((g, i) => {
      const disc = model.discs[i];
      const tab = g.parts('disc-tab')[0];
      const edgeY = Number(tab.getAttribute('data-edge-y'));
      if (disc.side === 'L') { assert.ok(edgeY < B.keyY); assert.ok(Math.abs(num(tab, 'y') - (B.keyY - B.discHalf)) < 1e-6); }
      else { assert.ok(edgeY > B.keyY); assert.ok(Math.abs(num(tab, 'y') + num(tab, 'height') - (B.keyY + B.discHalf)) < 1e-6); }
      assert.ok(Math.abs(edgeY - (B.keyY + (disc.side === 'L' ? -1 : 1) * (B.keyHalf - disc.depth * B.keyStep))) < 1e-3);
      assert.equal(g.parts('key-contact').length, disc.touching ? 1 : 0);
    });
  }
});

test('the two views share the x of each disc, and each disc column is a tall hit area', () => {
  const svg = draw('renderStack', {});
  const S = D.STACK;
  const columns = svg.parts('disc-column');
  assert.equal(columns.length, 9);
  C.POSITIONS.forEach((px, i) => {
    const x = S.x0 + px * S.sx;
    const strips = svg.all().filter(n => n.getAttribute('data-disc') === String(i + 1))[0].parts('disc-strip');
    assert.ok(Math.abs(num(strips[0], 'x') + num(strips[0], 'width') / 2 - x) < 1e-6);
    const across = svg.all().filter(n => n.getAttribute('data-disc-top') === String(i + 1))[0].parts('disc-across')[0];
    assert.ok(Math.abs(num(across, 'x') + num(across, 'width') / 2 - x) < 1e-6);
    assert.ok(Math.abs(num(columns[i], 'x') + num(columns[i], 'width') / 2 - x) < 1e-6);
    // From the top of the side view to the bottom of the view from above.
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
  assert.equal(turned.parts('swing-angle')[0].textContent, '振れ：0°');
  // The leader to the bar ends on the bar, turned with the plug.
  for (const angle of [0, 45, 90]) {
    const svg = draw('renderFront', { angle });
    const leader = svg.parts('bar-leader')[0];
    const F = D.FACE, a = angle * Math.PI / 180;
    const bx = -F.barHalf, by = F.outer - C.barDrop(angle) * F.cutDepth + F.barBody / 2;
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
// turned by the angle, as a height above the centre of the plug in model units.
const frontHeight = angle => {
  const F = D.FACE, svg = draw('renderFront', { angle });
  const pts = svg.parts('bar-front')[0].getAttribute('points').split(' ').map(p => p.split(',').map(Number));
  const ys = pts.map(p => p[1]), xs = pts.map(p => p[0]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2 - F.cx, my = (Math.min(...ys) + Math.max(...ys)) / 2 - F.cy;
  const rot = svg.parts('plug-turning')[0].getAttribute('transform');
  assert.equal(rot, 'rotate(' + Number(angle.toFixed(3)) + ' ' + F.cx + ' ' + F.cy + ')');
  const a = angle * Math.PI / 180;
  const y = mx * Math.sin(a) + my * Math.cos(a);
  return -y / F.s;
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
  let lastSide = -Infinity, lastFront = -Infinity;
  for (let angle = 0; angle <= 90; angle += 0.5) {
    const drop = C.barDrop(angle);
    assert.ok(Math.abs(drop - Math.min(1, angle / C.BAR_WEDGE)) < 1e-12);
    const side = draw('renderStack', { angle }).parts('bar-side')[0];
    const front = draw('renderFront', { angle }).parts('bar-front')[0];
    assert.equal(Number(side.getAttribute('data-drop')), Number(drop.toFixed(3)));
    assert.equal(Number(front.getAttribute('data-drop')), Number((drop * F.cutDepth).toFixed(3)));
    // The side view shows the height of the middle of the bar that the front
    // view draws (proportional, each on the scale of its own plug).
    const sideScale = (A.guide - A.plug[0]) / F.plug;
    const y = num(side.childNodes[0], 'y') + num(side.childNodes[0], 'height') / 2;
    const sideHeight = (A.guide - y) / sideScale;
    assert.ok(Math.abs(sideHeight - frontHeight(angle)) < 1e-3, 'heights at ' + angle);
    assert.ok(Math.abs(sideHeight - C.barCenter(angle).height) < 1e-3);
    // Going forward both only go down, and they keep going down to 90 degrees.
    assert.ok(y >= lastSide - 1e-9);
    if (angle > 0) assert.ok(y > lastSide, 'still moving at ' + angle);
    lastSide = y; lastFront = drop * F.cutDepth;
    // In the front view the tip of the bar slides down the wall of the V-shaped
    // groove (it does not jump): while it is still in the groove, it is on the wall.
    const r = D.barTipRadius(drop), a = angle * Math.PI / 180;
    if (angle > 0 && r >= F.plug) assert.ok(toWall(r * Math.sin(a), r * Math.cos(a)) < .02, 'tip on the wall at ' + angle);
  }
  // At the end of the wedge the tip is inside the shear line; before that it is not.
  assert.ok(D.barTipRadius(1) <= F.plug);
  assert.ok(D.barTipRadius(C.barDrop(C.BAR_WEDGE - 2)) > F.plug);
  // Turning back retraces the same positions, in both drawings.
  for (let angle = 90; angle >= 0; angle -= 2.5) {
    const side = draw('renderStack', { angle }).parts('bar-side')[0];
    assert.ok(Math.abs(Number(side.getAttribute('data-height')) - Number(frontHeight(angle).toFixed(3))) < 2e-3);
  }
  // At 90 degrees the bar is level with the middle of the plug (the line of the key) in both.
  assert.ok(Math.abs(frontHeight(90)) < 1e-9);
  // The bar of the front view has its middle at BAR_REST_CENTER at rest.
  assert.ok(Math.abs(F.outer + (F.barBody + F.barTip) / 2 - C.BAR_REST_CENTER) < 1e-12);
  assert.equal(F.cutDepth, C.CUT_DEPTH);
});

test('geometry of the stacked drawing: titles, frames, numbers, and the margin on the right', () => {
  const S = D.STACK, A = S.side, B = S.top;
  const box = view => { const v = view.split(' ').map(Number); return { x: v[0], y: v[1], right: v[0] + v[2], bottom: v[1] + v[3] }; };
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
  // In the drawing: the frames end where the constants say.
  const svg = draw('renderStack', { crop: false });
  for (const part of ['housing-side', 'housing-top']) {
    const r = svg.parts(part)[0];
    assert.equal(num(r, 'x') + num(r, 'width'), S.end);
    assert.ok(box(D.STACK_VIEW.full).right - (num(r, 'x') + num(r, 'width')) >= 10);
  }
});
