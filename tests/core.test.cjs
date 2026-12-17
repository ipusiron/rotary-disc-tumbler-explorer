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
  assert.equal(C.DEGREES_PER_STEP, 8);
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
  assert.equal(m.discs[4].angle, 8);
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
  assert.equal(m.discs[4].angle, -8);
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

test('the swing angle is offset x 8 degrees, the other way for right-hand discs', () => {
  for (const p of [0, 0.3, 0.71, 1]) {
    for (const d of C.sample(C.KEYS.A, p).discs) {
      assert.ok(Math.abs(d.angle - d.offset * 8 * (d.side === 'L' ? 1 : -1)) < 1e-9);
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

test('a key that does not fit stops the plug where the bar meets a rim; it never enters the cut', () => {
  for (const name of ['A', 'C']) {
    // Open with a key: no dummy grooves, so the bar stops on the plain rim of disc 5.
    const model = C.sample(C.KEYS[name], 1);
    const stop = C.stopAngle(model);
    assert.ok(stop.angle > 0 && stop.angle < C.BAR_WEDGE / 2, name + ' ' + stop.angle);
    assert.deepEqual(stop.discs, [5]);
    assert.ok(Math.abs(stop.travel - C.BAR_GAP) < 1e-12);
    const at = C.barCenter(stop.angle);
    assert.ok(Math.abs(at.bottom - C.DISC_RADIUS) < 1e-9, 'the bar rests on the rim');
    // With dummy grooves (for later), disc 5 has one under the bar and the bar goes in that far.
    const dummy = C.stopAngle(C.sample(C.KEYS[name], 1, { dummy: true }));
    assert.ok(Math.abs(dummy.travel - (C.BAR_GAP + C.DUMMY_DEPTH)) < 1e-12);
    assert.ok(dummy.travel < C.BAR_TRAVEL && dummy.angle > stop.angle);
    assert.ok(at.bottom > C.DISC_RADIUS - C.CUT_DEPTH + 1e-9, 'the bar is not in the cut');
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
  // Once in the cuts, the tip of the bar is inside the shear line.
  assert.ok(C.barCenter(C.BAR_WEDGE).radius + C.BAR_SIZE / 2 <= C.PLUG_RADIUS);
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
