'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const offsets = model => model.discs.map(d => d.offset);
const steps = Array.from({ length: 1001 }, (_, i) => i / 1000);

test('the lock and the three keys have the values of the model', () => {
  assert.equal(C.COUNT, 9);
  assert.deepEqual(C.LOCK.sides, ['L', 'R', 'R', 'L', 'L', 'R', 'L', 'L', 'R']);
  assert.deepEqual(C.LOCK.steps, [2, 0, 4, 1, 3, 2, 0, 4, 1]);
  assert.deepEqual(C.KEYS.B.left, [2, 0, 0, 1, 3, 0, 0, 4, 0]);
  assert.deepEqual(C.KEYS.B.right, [0, 0, 4, 0, 0, 2, 0, 0, 1]);
  // A: disc 5 one step lower (cut deeper); C: one step higher.
  assert.equal(C.KEYS.A.left[4], 4);
  assert.equal(C.KEYS.C.left[4], 2);
  for (const name of ['A', 'C']) {
    C.KEYS[name].left.forEach((d, i) => { if (i !== 4) assert.equal(d, C.KEYS.B.left[i]); });
    assert.deepEqual(C.KEYS[name].right, C.KEYS.B.right);
  }
  assert.equal(C.REST, 5);
  assert.equal(C.DEGREES_PER_STEP, 3);
  assert.equal(C.TURN, 90);
});

test('no key: every disc is swung to its far end (expected values)', () => {
  const m = C.sample(C.KEYS.B, 0);
  assert.deepEqual(offsets(m), [3, 5, 1, 4, 2, 3, 5, 1, 4]);
  assert.equal(m.alignedCount, 0);
  assert.equal(m.canTurn, false);
  assert.equal(C.sample(C.KEYS.B, 0, { bar: false }).canTurn, false);
  for (const d of m.discs) { assert.equal(d.depth, C.REST); assert.equal(d.reached, false); assert.equal(d.touching, false); }
});

test('key B lines up all nine discs and the plug turns, with or without the bar', () => {
  const m = C.sample(C.KEYS.B, 1);
  assert.deepEqual(offsets(m), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(m.alignedCount, 9);
  assert.equal(m.allAligned, true);
  assert.equal(m.canTurn, true);
  assert.equal(C.sample(C.KEYS.B, 1, { bar: false }).canTurn, true);
  for (const d of m.discs) { assert.equal(d.under, 'B'); assert.equal(d.angle, 0); }
});

test('key A: only disc 5 is off by +1 (bitting too low); it turns only without the bar', () => {
  const m = C.sample(C.KEYS.A, 1);
  assert.deepEqual(offsets(m), [0, 0, 0, 0, 1, 0, 0, 0, 0]);
  assert.equal(m.alignedCount, 8);
  assert.equal(m.canTurn, false);
  assert.equal(C.sample(C.KEYS.A, 1, { bar: false }).canTurn, true);
  assert.equal(m.discs[4].miss, 'low');
  // Without dummy grooves (Open with a key) nothing is under the bar; with them, A is.
  assert.equal(m.discs[4].under, null);
  assert.equal(C.sample(C.KEYS.A, 1, { dummy: true }).discs[4].under, 'A');
  assert.equal(m.discs[4].angle, 3);
});

test('key C: only disc 5 is off by -1 (bitting too high); it turns only without the bar', () => {
  const m = C.sample(C.KEYS.C, 1);
  assert.deepEqual(offsets(m), [0, 0, 0, 0, -1, 0, 0, 0, 0]);
  assert.equal(m.alignedCount, 8);
  assert.equal(m.canTurn, false);
  assert.equal(C.sample(C.KEYS.C, 1, { bar: false }).canTurn, true);
  assert.equal(m.discs[4].miss, 'high');
  assert.equal(m.discs[4].under, null);
  assert.equal(C.sample(C.KEYS.C, 1, { dummy: true }).discs[4].under, 'C');
  assert.equal(m.discs[4].angle, -3);
});

test('a step-0 disc moved to the other side still lines up with key B (both edges are uncut there)', () => {
  const sides = C.LOCK.sides.slice(); sides[1] = 'L';
  const m = C.sample(C.KEYS.B, 1, { lock: { sides } });
  assert.deepEqual(offsets(m), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(m.alignedCount, 9);
  assert.equal(m.canTurn, true);
});

test('disc 3 moved to the left reads the uncut left edge: offset -4 and the plug stays shut', () => {
  const sides = C.LOCK.sides.slice(); sides[2] = 'L';
  const m = C.sample(C.KEYS.B, 1, { lock: { sides } });
  assert.equal(m.discs[2].depth, 0);
  assert.equal(m.discs[2].offset, -4);
  assert.deepEqual(offsets(m), [0, 0, -4, 0, 0, 0, 0, 0, 0]);
  assert.equal(m.alignedCount, 8);
  assert.equal(m.canTurn, false);
});

test('each disc reads only the edge on its own side', () => {
  const key = { left: [4, 4, 0, 4, 4, 0, 4, 4, 0], right: [0, 0, 4, 0, 0, 4, 0, 0, 4] };
  const m = C.sample(key, 1);
  m.discs.forEach((d, i) => assert.equal(d.depth, d.side === 'L' ? key.left[i] : key.right[i]));
});

test('grooves: A for steps 0 to 3, C for steps 2 to 4, B always', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(s => C.grooves(s)), [
    { A: true, B: true, C: false }, { A: true, B: true, C: false },
    { A: true, B: true, C: true }, { A: true, B: true, C: true },
    { A: false, B: true, C: true }]);
  assert.throws(() => C.grooves(5), RangeError);
  // Disc 3 (step 4) has no A groove: an offset of +1 leaves no groove under the bar.
  const key = { left: [...C.KEYS.B.left], right: [...C.KEYS.B.right] };
  key.right[2] = 3;
  assert.equal(C.sample(key, 1, { dummy: true }).discs[2].under, 'C');
  key.right[2] = 0;
  assert.equal(C.sample(key, 1, { dummy: true }).discs[2].under, null);
});

test('the angle of a disc is offset x 3 degrees about its pivot, the other way for right-hand discs, and its pose is depth x 3', () => {
  for (const p of [0, 0.3, 0.71, 1]) {
    for (const d of C.sample(C.KEYS.A, p).discs) {
      const s = d.side === 'L' ? 1 : -1;
      assert.ok(Math.abs(d.angle - d.offset * 3 * s) < 1e-9);
      assert.ok(Math.abs(d.pose - d.depth * 3 * s) < 1e-9);
      // The angle is the pose less the pose in which the cut is lined up.
      assert.ok(Math.abs(d.angle - (d.pose - C.poseAngle(d.side, d.step))) < 1e-9);
      assert.ok(Math.abs(d.pose - C.poseAngle(d.side, d.depth)) < 1e-9);
    }
  }
});

test('during insertion: offsets stay within -4 to +5, unreached discs rest, and the plug never turns before p = 1', () => {
  for (const name of ['A', 'B', 'C']) {
    for (const bar of [true, false]) {
      for (const p of steps) {
        const m = C.sample(C.KEYS[name], p, { bar });
        if (p < 1) assert.equal(m.canTurn, false, name + ' ' + p);
        for (const d of m.discs) {
          assert.ok(d.depth >= 0 && d.depth <= C.REST, 'depth ' + d.depth);
          assert.ok(d.offset >= -4 - 1e-9 && d.offset <= 5 + 1e-9);
          assert.equal(d.offset, d.depth - d.step);
          if (!d.reached) assert.equal(d.depth, C.REST);
          assert.equal(d.aligned, Math.abs(d.offset) < 1e-9);
        }
        assert.equal(m.alignedCount, m.discs.filter(d => d.aligned).length);
      }
    }
  }
});

test('the key reaches the discs from the entrance first, and the tip enters at depth REST', () => {
  let lastReached = 0;
  for (const p of steps) {
    const reached = C.sample(C.KEYS.B, p).discs.map(d => d.reached);
    // Reached discs are always a run from disc 1.
    const count = reached.filter(Boolean).length;
    assert.deepEqual(reached, reached.map((_, i) => i < count));
    assert.ok(count >= lastReached);
    lastReached = count;
  }
  assert.equal(lastReached, 9);
  // The depth is continuous as the key slides in (no jump at the tip).
  for (const edge of ['left', 'right']) {
    const profile = C.edgeProfile(C.KEYS.B, edge);
    assert.equal(profile[profile.length - 1].d, C.REST);
    assert.equal(profile[profile.length - 1].x, C.TIP);
    for (let x = 0; x < C.TIP; x += 0.5) assert.ok(Math.abs(C.depthOnProfile(profile, x + 0.5) - C.depthOnProfile(profile, x)) <= 0.5 * 5 / 6 + 1e-9);
  }
});

test('the flat of each cut is CUT_FLAT each side of its disc', () => {
  const key = C.KEYS.B;
  C.POSITIONS.forEach((x, i) => {
    for (const dx of [-C.CUT_FLAT, 0, C.CUT_FLAT]) {
      assert.equal(C.depthAt(key, 'left', x + dx), key.left[i]);
      assert.equal(C.depthAt(key, 'right', x + dx), key.right[i]);
    }
  });
  assert.equal(C.depthAt(key, 'left', -1), C.REST);
  assert.equal(C.depthAt(key, 'left', C.TIP + 1), C.REST);
});

test('every key made of one cut per place: only the cuts that match line up, and the bar decides', () => {
  // All 9 choices at each place, one place at a time on key B.
  const choices = [{ side: null, depth: 0 }];
  for (const side of ['L', 'R']) for (let depth = 1; depth <= 4; depth += 1) choices.push({ side, depth });
  assert.equal(choices.length, 9);
  for (let i = 0; i < 9; i += 1) {
    for (const choice of choices) {
      const cuts = C.cutsOf(C.KEYS.B); cuts[i] = choice;
      const key = C.keyFromCuts(cuts);
      const m = C.sample(key, 1);
      const side = C.LOCK.sides[i];
      const read = choice.side === side ? choice.depth : 0;
      const fits = read === C.LOCK.steps[i];
      assert.equal(m.discs[i].aligned, fits);
      assert.equal(m.canTurn, fits);
      assert.equal(C.sample(key, 1, { bar: false }).canTurn, true);
      assert.deepEqual(C.cutsOf(key)[i], choice.depth ? choice : { side: null, depth: 0 });
    }
  }
});

test('keys and locks are checked', () => {
  assert.throws(() => C.validateKey({ left: [1, 0, 0, 0, 0, 0, 0, 0, 0], right: [1, 0, 0, 0, 0, 0, 0, 0, 0] }), RangeError);
  assert.throws(() => C.validateKey({ left: [5, 0, 0, 0, 0, 0, 0, 0, 0], right: [0, 0, 0, 0, 0, 0, 0, 0, 0] }), RangeError);
  assert.throws(() => C.validateKey({ left: [0], right: [0] }), TypeError);
  assert.throws(() => C.validateKey(null), TypeError);
  assert.throws(() => C.sample(C.KEYS.B, 1.5), RangeError);
  assert.throws(() => C.sample(C.KEYS.B, NaN), RangeError);
  assert.throws(() => C.sample(C.KEYS.B, 1, { bar: 'yes' }), TypeError);
  assert.throws(() => C.sample(C.KEYS.B, 1, { lock: { sides: ['L'] } }), RangeError);
  assert.throws(() => C.keyFromCuts(Array(9).fill({ side: null, depth: 2 })), RangeError);
  assert.deepEqual(C.keyFromCuts(C.cutsOf(C.KEYS.A)), { left: [...C.KEYS.A.left], right: [...C.KEYS.A.right] });
  // The frozen values cannot be changed by a caller.
  assert.ok(Object.isFrozen(C.KEYS.B.left) && Object.isFrozen(C.LOCK.steps) && Object.isFrozen(C.POSITIONS));
});

test('a key that does not fit stops the plug where the bar meets the lower edge of a disc; it never enters the cut', () => {
  for (const name of ['A', 'C']) {
    // Open with a key: no dummy grooves, so the bar stops on the plain lower edge of disc 5.
    const model = C.sample(C.KEYS[name], 1);
    const stop = C.stopAngle(model);
    assert.ok(stop.angle > 0 && stop.angle < C.BAR_WEDGE / 2, name + ' ' + stop.angle);
    assert.deepEqual(stop.discs, [5]);
    assert.ok(Math.abs(stop.travel - C.BAR_GAP) < 1e-12);
    const at = C.barCenter(stop.angle);
    assert.ok(Math.abs(at.inner - C.DISC_BOTTOM) < 1e-9, 'the inner face of the bar rests on the lower edge of the disc');
    // The plug stops at 20 x 0.33 / 0.95 degrees.
    assert.ok(Math.abs(stop.angle - C.BAR_WEDGE * C.BAR_GAP / C.BAR_TRAVEL) < 1e-9 && Math.abs(stop.angle - 6.947) < .01);
    // With dummy grooves (for later), disc 5 has one over the bar and the bar goes in that far.
    const dummy = C.stopAngle(C.sample(C.KEYS[name], 1, { dummy: true }));
    assert.ok(Math.abs(dummy.travel - (C.BAR_GAP + C.DUMMY_DEPTH)) < 1e-12);
    assert.ok(dummy.travel < C.BAR_TRAVEL && dummy.angle > stop.angle);
    assert.ok(at.inner > C.DISC_BOTTOM - C.CUT_DEPTH + 1e-9, 'the bar is not in the cut');
    // Its tip is still in the groove of the housing, so the plug cannot turn on.
    assert.ok(at.radius + C.BAR_SIZE / 2 > C.PLUG_RADIUS);
    // The springs are shorter while the bar is pressed in, and as long again at 0.
    assert.ok(at.spring < C.barCenter(0).spring);
  }
  // A disc with no dummy groove under the bar lets the bar in only by the gap.
  const key = { left: [...C.KEYS.B.left], right: [...C.KEYS.B.right] };
  key.right[2] = 0;
  const stop = C.stopAngle(C.sample(key, 1));
  assert.ok(Math.abs(stop.travel - C.BAR_GAP) < 1e-12);
  assert.deepEqual(stop.discs, [3]);
  // Nothing to stop: the right key, or no bar.
  assert.equal(C.stopAngle(C.sample(C.KEYS.B, 1)), null);
  assert.equal(C.stopAngle(C.sample(C.KEYS.A, 1, { bar: false })), null);
  // Once in the cuts, the tip of the bar is inside the shear line; at rest it is across it.
  assert.ok(C.barCenter(C.BAR_WEDGE).radius + C.BAR_SIZE / 2 <= C.PLUG_RADIUS);
  assert.ok(Math.abs(C.barCenter(C.BAR_WEDGE).radius + C.BAR_SIZE / 2 - 11.85) < 1e-9);
  assert.ok(Math.abs(C.barCenter(0).radius + C.BAR_SIZE / 2 - 12.8) < 1e-9);
});

// ---- The shape of the disc and the bar (the structure of the real parts,
// in the values of the teaching model).
const DEG = Math.PI / 180;
const area = pts => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
// Points along every side of a polygon, 20 to a side.
const alongSides = pts => pts.flatMap((a, i) => { const b = pts[(i + 1) % pts.length]; return Array.from({ length: 20 }, (_, k) => [a[0] + (b[0] - a[0]) * k / 20, a[1] + (b[1] - a[1]) * k / 20]); });
const near = (a, b, tol) => Math.abs(a - b) < (tol === undefined ? 1e-9 : tol);

test('the bar: its sizes fit the cut and the shear line, and the section is a counterclockwise polygon', () => {
  assert.ok(C.BAR_GAP < C.BAR_TRAVEL && C.BAR_TRAVEL <= C.BAR_GAP + C.CUT_DEPTH);
  assert.ok(C.BAR_NECK_HALF < C.CUT_HALF, 'the neck goes into the cut');
  assert.ok(C.BAR_NECK >= C.BAR_TRAVEL - C.BAR_GAP, 'the neck is taller than the part that goes in');
  assert.equal(C.BAR_BODY + C.BAR_TIP, C.BAR_SIZE);
  assert.ok(near(C.DISC_BOTTOM + C.BAR_GAP + C.BAR_SIZE / 2, C.BAR_REST_CENTER));
  assert.ok(C.BAR_GAP + C.DUMMY_DEPTH < C.BAR_TRAVEL, 'a dummy groove never lets the bar all the way in');
  assert.ok(C.SPRING_SEAT < C.DISC_BOTTOM + C.BAR_GAP, 'the springs sit between the seat and the inner face of the bar');
  assert.ok(C.BAR_HALF < C.SLOT_HALF, 'the bar fits the slot of the plug');
  for (const drop of [0, .5, 1]) {
    const section = C.barSection(drop);
    assert.equal(section.length, 9);
    assert.ok(area(section) > 0, 'counterclockwise');
    const ys = section.map(p => p[1]), xs = section.map(p => p[0]);
    // The inner face BAR_GAP over the lower edges of the discs at rest, rising by BAR_TRAVEL.
    assert.ok(near(Math.max(...ys), -(C.DISC_BOTTOM + C.BAR_GAP) + drop * C.BAR_TRAVEL));
    assert.ok(near(Math.min(...ys), -(C.DISC_BOTTOM + C.BAR_GAP + C.BAR_SIZE) + drop * C.BAR_TRAVEL));
    assert.ok(near(Math.max(...xs), C.BAR_HALF) && near(Math.min(...xs), -C.BAR_HALF));
    // The neck is the only part above the shoulders.
    const neckTop = -(C.DISC_BOTTOM + C.BAR_GAP) + drop * C.BAR_TRAVEL;
    for (const p of section) if (p[1] > neckTop - C.BAR_NECK + 1e-9) assert.ok(Math.abs(p[0]) <= C.BAR_NECK_HALF + 1e-9);
  }
  // At rest the tip is across the shear line; pressed in it is inside.
  assert.ok(Math.min(...C.barSection(0).map(p => p[1])) < -C.PLUG_RADIUS);
  assert.ok(Math.min(...C.barSection(1).map(p => p[1])) > -C.PLUG_RADIUS);
  assert.throws(() => C.barSection(1.5), RangeError);
});

test('the cut of each disc comes straight over the bar at depth == step, and moves about the pivot by 3 degrees a step', () => {
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1;
    for (let step = 0; step <= 4; step += 1) for (let depth = 0; depth <= 4; depth += 1) {
      const c = C.cutCenter(side, step, depth), turn = (depth - step) * 3 * s;
      // Always at the same distance from the pivot (REACH).
      assert.ok(near(Math.hypot(c[0] - C.pivotOf(side)[0], c[1] - C.pivotOf(side)[1]), C.DISC.reach, 1e-3));
      if (depth === step) { assert.ok(Math.abs(c[0]) < .05 && Math.abs(c[1] + C.DISC_BOTTOM) < .05); continue; }
      // How far it has moved from straight over the bar: a chord about the pivot.
      assert.ok(near(Math.hypot(c[0], c[1] + C.DISC_BOTTOM), 2 * C.DISC.reach * Math.sin(Math.abs(turn) * DEG / 2), 1e-3));
      // Sideways by about REACH x sin(turn): 0.885 a step near the bar, a little less than the chord further away,
      // because the pivot sits to one side (x 3.4) of the bar.
      assert.ok(Math.sign(c[0]) === Math.sign(turn), side + ' ' + step + ' ' + depth);
      assert.ok(Math.abs(c[0] - C.DISC.reach * Math.sin(turn * DEG)) < .15, side + ' ' + step + ' ' + depth + ' ' + c[0]);
      if (Math.abs(depth - step) === 1) assert.ok(Math.abs(Math.abs(c[0]) - .885) < .01);
    }
    // The cut in the outline: three sides named cut, CUT_WIDTH apart, CUT_DEPTH above the lower edge in the lined-up pose.
    for (let step = 0; step <= 4; step += 1) {
      const pose = C.discPose(side, step, step), i = pose.parts.indexOf('cut');
      assert.deepEqual(pose.parts.slice(i, i + 3), ['cut', 'cut', 'cut']);
      const p = pose.points.slice(i, i + 4);
      const xs = p.map(q => q[0]).sort((a, b) => a - b);
      assert.ok(near(xs[0], -C.CUT_HALF, 1e-3) && near(xs[3], C.CUT_HALF, 1e-3));
      assert.ok(near(p[1][1], -(C.DISC_BOTTOM - C.CUT_DEPTH), 1e-3) && near(p[2][1], -(C.DISC_BOTTOM - C.CUT_DEPTH), 1e-3));
      assert.ok(p[0][1] < p[1][1] && p[3][1] < p[2][1], 'the notch opens downward');
      // Its middle is where cutCenter says.
      const c = C.cutCenter(side, step, step);
      assert.ok(near((p[1][0] + p[2][0]) / 2, c[0], 1e-3));
    }
  }
});

test('in every pose from 0 to 15 degrees (half a degree at a time) the disc stays inside the plug, clear of the backup pin, and over the face of the bar', () => {
  let maxRadius = 0, pinRoom = Infinity, lowest = Infinity;
  // A depth of 1/6 is half a degree of pose.
  for (const side of ['L', 'R']) for (let step = 0; step <= 4; step += 1) for (let k = 0; k <= 6 * C.REST; k += 1) {
    const depth = k / 6;
    const pose = C.discPose(side, step, depth);
    assert.ok(area(pose.points) > 0, 'counterclockwise');
    for (const p of alongSides(pose.points)) {
      maxRadius = Math.max(maxRadius, Math.hypot(p[0], p[1]));
      pinRoom = Math.min(pinRoom, Math.hypot(p[0] - C.DISC.pin.at[0], p[1] - C.DISC.pin.at[1]) - C.DISC.pin.r);
      if (Math.abs(p[0]) <= C.BAR_NECK_HALF) lowest = Math.min(lowest, p[1]);
    }
    for (const h of pose.holes) assert.ok(Math.hypot(h.at[0], h.at[1]) + h.r < C.PLUG_RADIUS - .5);
  }
  assert.ok(maxRadius <= C.PLUG_RADIUS, 'inside the wall of the plug: ' + maxRadius);
  assert.ok(Math.abs(maxRadius - 11.79) < .01, maxRadius);
  assert.ok(pinRoom > .5 && Math.abs(pinRoom - .815) < .01, 'clear of the backup pin: ' + pinRoom);
  // The lowest point of the arm over the neck of the bar stays above the inner face of the bar.
  assert.ok(lowest >= -(C.DISC_BOTTOM + C.BAR_GAP) + .1, 'over the face of the bar: ' + lowest);
  assert.ok(lowest >= -8.77 && lowest <= -8.57, lowest);
});

test('a right disc is the mirror image of the left one, and the outline keeps its parts', () => {
  for (let step = 0; step <= 4; step += 1) {
    const l = C.discShape('L', step), r = C.discShape('R', step);
    assert.equal(l.points.length, r.points.length);
    assert.equal(l.points.length, l.parts.length);
    assert.deepEqual(r.points.map(p => [-p[0] + 0, p[1]].join()).sort(), l.points.map(p => p.join()).sort());
    assert.deepEqual([...r.parts].sort(), [...l.parts].sort());
    assert.deepEqual([...new Set(l.parts)].sort(), ['arm', 'back', 'cut', 'head', 'inner', 'mouth', 'push', 'relief']);
    assert.ok(area(l.points) > 0 && area(r.points) > 0);
    // The two holes in the head: the pivot rod and the root of the tumbler spring.
    assert.deepEqual(l.holes.map(h => h.part), ['head', 'spring']);
    assert.deepEqual(l.holes[0].at, [3.4, 8.16]);
    assert.deepEqual(r.holes[0].at, [-3.4, 8.16]);
    assert.deepEqual(r.holes[1].at, [-l.holes[1].at[0], l.holes[1].at[1]]);
    assert.deepEqual(C.pivotOf('R'), [-3.4, 8.16]);
    // The face the key pushes: one upright side at x = -4.42 for a left disc, +4.42 for a right one.
    const i = l.parts.indexOf('push'), a = l.points[i], b = l.points[(i + 1) % l.points.length];
    assert.ok(near(a[0], -4.42) && near(b[0], -4.42) && a[1] < b[1]);
    const j = r.parts.indexOf('push');
    assert.ok(near(r.points[j][0], 4.42) && near(r.points[(j + 1) % r.points.length][0], 4.42));
    // Open to the side: at the height of the key nothing of a left disc lies to the right of its push face.
    for (const p of l.points) if (Math.abs(p[1]) < 1) assert.ok(p[0] < -4 || p[0] > 6, 'the mouth is open at ' + p);
  }
  assert.throws(() => C.discShape('X', 1), RangeError);
  assert.throws(() => C.discShape('L', 5), RangeError);
  assert.throws(() => C.cutCenter('L', 1, 6), RangeError);
});

test('the edge of the key meets the face the disc reads, and the swing from the far end is (depth - 5) x 3 degrees', () => {
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1;
    assert.deepEqual([0, 1, 2, 3, 4].map(d => C.swingAngle(side, d)), [-15, -12, -9, -6, -3].map(v => v * s + 0));
    assert.deepEqual([0, 1, 2, 3, 4, 5].map(d => C.poseAngle(side, d)), [0, 3, 6, 9, 12, 15].map(v => v * s + 0));
    for (let d = 0; d <= 4; d += 1) {
      assert.ok(near(C.swingAngle(side, d), C.poseAngle(side, d) - C.poseAngle(side, C.REST)));
      // Where the inside of the back crosses the height of the key (y = 0) in the pose of this
      // depth: of the sides of the outline that cross y = 0 on the side of the back, the one
      // nearest the middle. At depths 0 to 2 it is the face the key pushes; at 3 and 4 that
      // face has turned below the key, and the side above it crosses.
      const pose = C.discPose(side, 0, d), n = pose.points.length;
      let x = null, crossed = null;
      for (let i = 0; i < n; i += 1) {
        const a = pose.points[i], b = pose.points[(i + 1) % n];
        if ((a[1] <= 0) === (b[1] <= 0)) continue;
        const at = a[0] + (b[0] - a[0]) * (0 - a[1]) / (b[1] - a[1]);
        if (Math.sign(at) === -s && (x === null || Math.abs(at) < Math.abs(x))) { x = at; crossed = pose.parts[i]; }
      }
      assert.equal(crossed, d <= 2 ? 'push' : 'inner', side + ' ' + d);
      const edge = C.keyEdgeX(side, d);
      assert.ok(Math.sign(edge) === -s && Math.sign(x) === -s);
      // The key never reaches into the disc: its edge is at the face (depth 0) or a little short of
      // it, since the face tilts as the disc turns and the step of the key (KEY.step) follows the
      // middle of the face, which sinks below the key as the disc turns: 0.08, 0.17, 0.23, and 0.24
      // short of the outline at the height of the key for depths 1 to 4.
      const gap = Math.abs(x) - Math.abs(edge);
      assert.ok(gap >= -.05 && gap <= .25, side + ' ' + d + ' ' + gap);
      assert.ok(Math.abs(gap - [.02, .083, .165, .23, .244][d]) < .005, side + ' ' + d + ' ' + gap);
      if (d === 0) assert.ok(Math.abs(gap) < .05);
    }
    assert.equal(C.keyEdgeX(side, C.REST), null);
    assert.throws(() => C.swingAngle(side, 5), RangeError);
    assert.throws(() => C.swingAngle(side, 1.5), RangeError);
    assert.throws(() => C.poseAngle(side, 6), RangeError);
  }
  assert.equal(C.keyEdge(0), C.KEY.half);
  assert.ok(near(C.keyEdge(4), 2.48));
  // With no key the back of a left disc reaches about x = -2 at the height of the key.
  const rest = C.discPose('L', 0, C.REST), i = rest.parts.indexOf('push');
  assert.ok(Math.abs((rest.points[i][0] + rest.points[(i + 1) % rest.points.length][0]) / 2 + 2.04) < .02);
});

test('with keys A, B, and C at every position, poses stay within 0 to 15 degrees and lined-up cuts are over the bar', () => {
  for (const name of ['A', 'B', 'C']) for (const p of steps) {
    for (const d of C.sample(C.KEYS[name], p).discs) {
      assert.ok(Math.abs(d.pose) >= 0 && Math.abs(d.pose) <= 15 + 1e-9);
      if (d.aligned) {
        const c = C.cutCenter(d.side, d.step, d.depth);
        assert.ok(Math.abs(c[0]) < 1e-6 && near(c[1], -C.DISC_BOTTOM, 1e-6));
      }
    }
  }
});

test('Open with a key uses discs without dummy grooves; the option keeps them for later', () => {
  for (const p of [0, .5, 1]) for (const name of ['A', 'B', 'C']) {
    for (const d of C.sample(C.KEYS[name], p).discs) {
      assert.deepEqual(d.grooves, { A: false, B: true, C: false });
      assert.ok(d.under === 'B' || d.under === null);
    }
    C.sample(C.KEYS[name], p, { dummy: true }).discs.forEach(d => assert.deepEqual(d.grooves, C.grooves(d.step)));
  }
  // Offsets and turning do not depend on the dummy grooves.
  for (const name of ['A', 'B', 'C']) {
    const a = C.sample(C.KEYS[name], 1), b = C.sample(C.KEYS[name], 1, { dummy: true });
    assert.deepEqual(a.discs.map(d => d.offset), b.discs.map(d => d.offset));
    assert.equal(a.canTurn, b.canTurn);
  }
  assert.throws(() => C.sample(C.KEYS.B, 1, { dummy: 'yes' }), TypeError);
});
