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
  // Key A turns the plug only to where the bar meets the rim of disc 5.
  const stop = C.stopAngle(C.sample(C.KEYS.A, 1));
  assert.equal(Number(draw('renderStack', { key: C.KEYS.A, angle: stop.angle }).parts('bar-side')[0].getAttribute('data-drop')), Number((stop.travel / C.BAR_TRAVEL).toFixed(3)));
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
  assert.equal(Number(svg.parts('bar-front')[0].getAttribute('data-drop')), C.BAR_TRAVEL);
  assert.equal(Number(draw('renderFront', {}).parts('bar-front')[0].getAttribute('data-drop')), 0);
  // The dropped bar stays inside the shear line (its tip at the radius of the plug or less).
  const F = D.FACE;
  assert.ok(F.outer - F.cutDepth + F.barBody + F.barTip <= F.plug);
  assert.ok(F.outer + F.barBody + F.barTip > F.plug);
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
    const bx = -F.barHalf, by = C.DISC_RADIUS + C.BAR_GAP - C.barDrop(angle) * C.BAR_TRAVEL + F.barBody / 2;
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
    assert.equal(Number(front.getAttribute('data-drop')), Number((drop * C.BAR_TRAVEL).toFixed(3)));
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
  assert.ok(Math.abs(F.outer + C.BAR_GAP + (F.barBody + F.barTip) / 2 - C.BAR_REST_CENTER) < 1e-12);
  assert.equal(F.barBody + F.barTip, C.BAR_SIZE);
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

test('the side of each disc is shown in the row of numbers: a ring in its colour and 左・右 under it, clear of everything', () => {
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
  // Step-0 discs (2 and 7) are labelled by their side too.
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

test('every key in the tool has the same shape: the view from above, the picture of the key you make, and the key buttons', () => {
  for (const name of ['A', 'B', 'C']) {
    const key = C.KEYS[name];
    const top = keyOutline(draw('renderStack', { key, insertion: .3 }));
    const preview = new Node('svg'); D.renderKey(preview, key, '', false, 'ja');
    const icon = new Node('svg'); D.renderKey(icon, key, '', true);
    for (const other of [keyOutline(preview), keyOutline(icon)]) {
      assert.equal(other.length, top.length);
      other.forEach((p, i) => { assert.ok(Math.abs(p[0] - top[i][0]) < .01 && Math.abs(p[1] - top[i][1]) < .01, name + ' point ' + i); });
    }
    // Both long edges carry the cuts: the upper side is the left edge, the lower side the right edge.
    const S = D.STACK, half = S.top.keyHalf / S.sx, step = S.top.keyStep / S.sx;
    C.POSITIONS.forEach((px, i) => {
      assert.ok(top.some(p => Math.abs(p[0] - (px - C.CUT_FLAT)) < .01 && Math.abs(p[1] + (half - key.left[i] * step)) < .01));
      assert.ok(top.some(p => Math.abs(p[0] - (px - C.CUT_FLAT)) < .01 && Math.abs(p[1] - (half - key.right[i] * step)) < .01));
    });
    // The icon shows the whole key, head included, without stretching.
    assert.equal(icon.getAttribute('preserveAspectRatio'), null);
  }
  // The picture of the key you make names the edges as the view from above does.
  const preview = new Node('svg'); D.renderKey(preview, C.KEYS.B, '', false, 'ja');
  assert.equal(preview.parts('edge-name-left')[0].textContent, '↑ 上の縁＝鍵の左の縁');
  assert.equal(preview.parts('edge-name-right')[0].textContent, '↓ 下の縁＝鍵の右の縁');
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
    for (const part of ['title-top', 'edge-name-left']) {
      const other = textBox(svg.parts(part)[0]);
      const grown = { left: box.left - 8, right: box.right + 8, top: box.top - 8, bottom: box.bottom + 8 };
      assert.ok(!meet(grown, other), lang + ' ' + part);
    }
    // Inside the narrow window as well.
    assert.ok(box.left >= Number(D.STACK_VIEW.crop.split(' ')[0]) + 8);
  }
});

test('during an attempt with key A both drawings show the same bar, and the springs follow it', () => {
  const stop = C.stopAngle(C.sample(C.KEYS.A, 1)), A = D.STACK.side, F = D.FACE;
  for (const angle of [0, stop.angle / 3, stop.angle * 2 / 3, stop.angle]) {
    const side = draw('renderStack', { key: C.KEYS.A, angle });
    const front = draw('renderFront', { key: C.KEYS.A, angle });
    const height = Number(side.parts('bar-side')[0].getAttribute('data-height'));
    assert.ok(Math.abs(height - Number(frontHeight(angle).toFixed(3))) < 2e-3);
    assert.ok(Math.abs(Number(front.parts('bar-front')[0].getAttribute('data-drop')) - Number((C.barDrop(angle) * C.BAR_TRAVEL).toFixed(3))) < 1e-9);
    // Two springs in the side view, one (dashed) in the front view, all as long as the core says.
    const springs = side.parts('bar-spring-side');
    assert.equal(springs.length, 2);
    for (const s of [...springs, front.parts('bar-spring-front')[0]]) assert.ok(Math.abs(Number(s.getAttribute('data-length')) - Number(C.barCenter(angle).spring.toFixed(3))) < 2e-3);
  }
  // The springs sit between discs, so they hide no cut.
  const svg = draw('renderStack', {});
  const S = D.STACK;
  for (const spring of svg.parts('bar-spring-side')) {
    const x = Number(spring.childNodes[0].getAttribute('x1')) + 8;
    for (const px of C.POSITIONS) assert.ok(Math.abs(x - (S.x0 + px * S.sx)) > A.stripW / 2 + 6);
  }
  // No bar, no springs.
  assert.equal(draw('renderStack', { bar: false }).parts('bar-spring-side').length, 0);
  assert.equal(draw('renderFront', { bar: false }).parts('bar-spring-front').length, 0);
});

test('keys A and C: the differing cut is marked on the edge its disc reads, with its number, and moves with the key', () => {
  const B = D.STACK.top, S = D.STACK;
  for (const [name, kind, ja, en] of [['A', 'low', '5番：低い', '5: lower'], ['C', 'high', '5番：高い', '5: higher']]) {
    for (const p of [1, .8]) for (const crop of [true, false]) {
      const svg = draw('renderStack', { key: C.KEYS[name], insertion: p, markCuts: true, crop });
      const mark = svg.parts('cut-mark')[0];
      assert.equal(mark.getAttribute('data-kind'), kind);
      assert.equal(mark.getAttribute('data-edge'), 'left');
      assert.equal(svg.parts('cut-mark-label')[0].textContent, ja);
      // The dashed line is where key B's cut is, on the upper side (the left edge).
      const fit = svg.parts('cut-mark-fit')[0];
      const x = S.x0 + (C.POSITIONS[4] + C.TIP * (p - 1)) * S.sx;
      assert.ok(Math.abs(num(fit, 'x1') - (x - C.CUT_FLAT * S.sx)) < 1e-6);
      assert.ok(Math.abs(num(fit, 'y1') - (B.keyY - (B.keyHalf - C.KEYS.B.left[4] * B.keyStep))) < 1e-6);
      // The label is clear of the contact dots, the notes on the edges, and the frame.
      const label = textBox(svg.parts('cut-mark-label')[0]);
      for (const dot of svg.parts('key-contact')) assert.ok(!meet(label, circleBox(dot)));
      for (const part of ['edge-name-left', 'edge-name-right']) assert.ok(!meet(label, textBox(svg.parts(part)[0])));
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

test('the close-up under the front view shows the same drawing, larger, centred on the bar in the frame of the plug', () => {
  const I = D.INSET, F = D.FACE;
  for (const [key, angle] of [['B', 0], ['B', 10], ['B', 45], ['B', 90], ['A', 0], ['A', C.stopAngle(C.sample(C.KEYS.A, 1)).angle]]) {
    for (const tight of [false, true]) {
      const svg = draw('renderFront', { key: C.KEYS[key], angle, tight });
      const use = svg.parts('inset-use')[0], scene = svg.parts('front-scene')[0];
      assert.equal(use.getAttribute('href'), '#' + scene.getAttribute('id'));
      // The bar, the groove, the plug, the disc, the spring, and the shear line are in the scene used again.
      for (const part of ['bar-front', 'bar-groove-front', 'plug-front', 'disc-front', 'bar-spring-front', 'shear-line-front']) assert.equal(scene.parts(part).length, 1, part);
      // Turned back by the angle of the plug and centred on the middle of the bar.
      const m = use.getAttribute('transform').match(/translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\) translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+) /).slice(1).map(Number);
      assert.equal(m[2], I.zoom);
      assert.equal(m[5], -Number(angle.toFixed(3)) || 0);
      const middle = C.DISC_RADIUS + C.BAR_GAP - C.barDrop(angle) * C.BAR_TRAVEL + C.BAR_SIZE / 2;
      assert.ok(Math.abs(-m[4] - (F.cy - (middle - I.below) * F.s)) < 1e-3);
      assert.equal(m[0], I.x + I.width / 2);
      // Up and down, the close-up holds the tip of the bar and the groove above it, and
      // the rim of the disc with the bottom of its cut below it.
      const half = I.height2 / (I.zoom * F.s) / 2, centre = middle - I.below;
      assert.ok(centre + half >= middle + C.BAR_SIZE / 2 + .5);
      assert.ok(centre - half <= F.outer - F.cutDepth - .5);
      // At least ±1.5 units around the bar fit (the cut and both dummy grooves) and 3 units up and down.
      assert.ok(I.width / (I.zoom * F.s) / 2 >= 1.5 + C.DEGREES_PER_STEP * Math.PI / 180 * F.outer);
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

test('the springs of the bar: pressed in, the coils get closer; turned away, they fade with the same coil spacing', () => {
  const A = D.STACK.side;
  const at = angle => {
    const svg = draw('renderStack', { angle });
    const springs = svg.parts('bar-spring-side');
    return springs.length ? { n: springs.length, pitch: Number(springs[0].getAttribute('data-pitch')), coils: Number(springs[0].getAttribute('data-coils')), fade: Number(springs[0].getAttribute('opacity')) } : null;
  };
  const rest = at(0), pressed = at(C.BAR_WEDGE), turned = at(60);
  assert.equal(rest.n, 2);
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
  // The front view: one spring that turns with the plug; its coils get closer only while the bar is pressed in.
  const len = angle => Number(draw('renderFront', { angle }).parts('bar-spring-front')[0].getAttribute('data-length'));
  assert.ok(len(C.BAR_WEDGE) < len(0));
  assert.equal(len(45), len(C.BAR_WEDGE));
  // Drawn behind the bar.
  const svg = draw('renderStack', { angle: 10 }), order = svg.all();
  assert.ok(order.indexOf(svg.parts('bar-spring-side')[0]) < order.indexOf(svg.parts('bar-side')[0]));
});
