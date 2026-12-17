(function (root, factory) {
  'use strict';

  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.RotaryCore = api;
}(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  // Fictional, unitless teaching values; these are not the dimensions or the
  // angles of any product.
  //
  // Nine discs, numbered 1 to 9 from the entrance. Each disc sits on the left
  // (L) or the right (R) and reads only the edge of the key on its own side.
  // Each disc has a step from 0 to 4: the depth of the cut that lines it up.
  // A larger depth is a deeper cut, that is, a lower bitting on the key.
  const COUNT = 9;
  const SIDES = Object.freeze(['L', 'R']);
  const LOCK = Object.freeze({
    sides: Object.freeze(['L', 'R', 'R', 'L', 'L', 'R', 'L', 'L', 'R']),
    steps: Object.freeze([2, 0, 4, 1, 3, 2, 0, 4, 1])
  });
  const MAX_DEPTH = 4;
  // With no key under it, a spring swings the disc to its far end. It reads
  // as a depth one past the deepest cut.
  const REST = 5;
  // How far a disc swings for one step of offset, for the drawings (degrees).
  const DEGREES_PER_STEP = 8;
  // How far the plug turns, in degrees.
  const TURN = 90;
  // While the plug turns from 0 to BAR_WEDGE degrees, the slopes of the
  // V-shaped groove press the locking bar down into the cuts (only when every
  // cut is under it). Past that the bar stays in the cuts.
  const BAR_WEDGE = 20;
  function barDrop(angle) {
    if (!Number.isFinite(angle)) throw new TypeError('The angle must be finite.');
    return Math.max(0, Math.min(1, angle / BAR_WEDGE));
  }
  // Seen from the front, in units where the plug has radius PLUG_RADIUS. The
  // rim of each disc is at DISC_RADIUS; its cut is CUT_DEPTH deep, the dummy
  // grooves DUMMY_DEPTH. The bar is BAR_SIZE high; at rest two springs push
  // it out into the groove of the housing, BAR_GAP above the rims. While the
  // plug turns it is pressed in by BAR_TRAVEL in all (the gap and the cut).
  // It turns with the plug, so seen from the side the height of its middle
  // above the centre of the plug is its distance times cos(angle): both
  // drawings use this one function of the angle.
  const PLUG_RADIUS = 12, DISC_RADIUS = 11, CUT_DEPTH = 2, DUMMY_DEPTH = .7;
  const BAR_SIZE = 2.9, BAR_GAP = .45, BAR_TRAVEL = BAR_GAP + CUT_DEPTH;
  const BAR_REST_CENTER = DISC_RADIUS + BAR_GAP + BAR_SIZE / 2;
  // Where the springs of the bar sit (their other end pushes on the bar).
  const SPRING_SEAT = 7.2;
  function barCenter(angle) {
    const r = BAR_REST_CENTER - barDrop(angle) * BAR_TRAVEL, a = angle * Math.PI / 180;
    return { radius: r, bottom: r - BAR_SIZE / 2, x: r * Math.sin(a), height: r * Math.cos(a), spring: r - BAR_SIZE / 2 - SPRING_SEAT };
  }  // Along the key (shoulder 0, tip TIP): where each disc sits, half the width
  // of the flat bottom of every cut, and the length over which the blade
  // narrows to its tip.
  const POSITIONS = Object.freeze(Array.from({ length: COUNT }, function (_, i) { return 12 + 14 * i; }));
  const CUT_FLAT = 4;
  const TIP_TAPER = 8;
  const TIP = POSITIONS[COUNT - 1] + CUT_FLAT + TIP_TAPER;
  const ALIGNMENT_EPSILON = 1e-9;

  // The three keys to try. B fits; A has the bitting for disc 5 one step
  // lower (cut one step deeper); C has it one step higher.
  const KEY_B = Object.freeze({ left: Object.freeze([2, 0, 0, 1, 3, 0, 0, 4, 0]), right: Object.freeze([0, 0, 4, 0, 0, 2, 0, 0, 1]) });
  const KEYS = Object.freeze({
    A: Object.freeze({ left: Object.freeze([2, 0, 0, 1, 4, 0, 0, 4, 0]), right: KEY_B.right }),
    B: KEY_B,
    C: Object.freeze({ left: Object.freeze([2, 0, 0, 1, 2, 0, 0, 4, 0]), right: KEY_B.right })
  });

  function validateDepths(list, name) {
    if (!Array.isArray(list) || list.length !== COUNT) throw new TypeError('The ' + name + ' list must have nine depths.');
    list.forEach(function (d) {
      if (!Number.isInteger(d) || d < 0 || d > MAX_DEPTH) throw new RangeError('Each depth must be an integer from 0 to 4.');
    });
    return list.slice();
  }

  // A key: { left, right }, nine depths each. At one place only one edge may
  // be cut (one disc per place).
  function validateKey(key) {
    if (!key || typeof key !== 'object') throw new TypeError('A key must be an object.');
    const left = validateDepths(key.left, 'left'), right = validateDepths(key.right, 'right');
    for (let i = 0; i < COUNT; i += 1) {
      if (left[i] !== 0 && right[i] !== 0) throw new RangeError('Only one edge may be cut at each place.');
    }
    return { left: left, right: right };
  }

  // A lock: { sides, steps } (both optional; this model's lock when not given).
  function validateLock(lock) {
    if (lock === undefined) return { sides: LOCK.sides.slice(), steps: LOCK.steps.slice() };
    if (!lock || typeof lock !== 'object') throw new TypeError('A lock must be an object.');
    const sides = lock.sides === undefined ? LOCK.sides.slice() : lock.sides;
    if (!Array.isArray(sides) || sides.length !== COUNT || sides.some(function (s) { return SIDES.indexOf(s) < 0; })) {
      throw new RangeError('The sides must be nine of L or R.');
    }
    const steps = lock.steps === undefined ? LOCK.steps.slice() : validateDepths(lock.steps, 'step');
    return { sides: sides.slice(), steps: steps };
  }

  // The cuts of a key, one per place: { side: 'L' | 'R' | null, depth }.
  // Depth 0 leaves both edges uncut, so it has no side.
  function cutsOf(key) {
    const k = validateKey(key);
    return k.left.map(function (l, i) {
      const r = k.right[i];
      if (l) return { side: 'L', depth: l };
      if (r) return { side: 'R', depth: r };
      return { side: null, depth: 0 };
    });
  }
  function keyFromCuts(cuts) {
    if (!Array.isArray(cuts) || cuts.length !== COUNT) throw new TypeError('A key needs nine cuts.');
    const left = [], right = [];
    cuts.forEach(function (c) {
      if (!c || !Number.isInteger(c.depth) || c.depth < 0 || c.depth > MAX_DEPTH) throw new RangeError('Each cut must have a depth from 0 to 4.');
      if (c.depth === 0) { left.push(0); right.push(0); return; }
      if (SIDES.indexOf(c.side) < 0) throw new RangeError('A cut deeper than 0 must be on the left or the right.');
      left.push(c.side === 'L' ? c.depth : 0);
      right.push(c.side === 'R' ? c.depth : 0);
    });
    return { left: left, right: right };
  }

  // One edge of the key as points { x, d } (d: depth). From the shoulder
  // (depth 0) to the flat bottom of each cut (CUT_FLAT each side of its disc),
  // straight lines between the flats; then the blade narrows to its tip,
  // where it no longer touches a disc (REST).
  function edgeProfile(key, edge) {
    const k = validateKey(key);
    if (edge !== 'left' && edge !== 'right') throw new RangeError('The edge must be left or right.');
    const depths = k[edge];
    const points = [{ x: 0, d: 0 }];
    POSITIONS.forEach(function (x, i) {
      points.push({ x: x - CUT_FLAT, d: depths[i] }, { x: x + CUT_FLAT, d: depths[i] });
    });
    points.push({ x: TIP, d: REST });
    return points;
  }

  // The depth of one edge at x along the key. Past the ends of the blade,
  // nothing touches: REST.
  function depthOnProfile(points, x) {
    if (!Number.isFinite(x)) throw new TypeError('The position must be finite.');
    if (x < points[0].x || x > points[points.length - 1].x) return REST;
    for (let i = 1; i < points.length; i += 1) {
      const b = points[i];
      if (x <= b.x) {
        const a = points[i - 1];
        if (b.x === a.x) return b.d;
        return a.d + (b.d - a.d) * (x - a.x) / (b.x - a.x);
      }
    }
    return REST;
  }
  function depthAt(key, edge, x) { return depthOnProfile(edgeProfile(key, edge), x); }

  // Which grooves a disc of this step has: the cut (B) always; a shallow
  // dummy groove A for steps 0 to 3, and C for steps 2 to 4.
  function grooves(step) {
    if (!Number.isInteger(step) || step < 0 || step > MAX_DEPTH) throw new RangeError('The step must be an integer from 0 to 4.');
    return { A: step <= 3, B: true, C: step >= 2 };
  }

  // The discs with the key inserted by the fraction p (0 = outside the lock,
  // 1 = all the way in). options: { lock, bar, dummy } (bar: whether the
  // locking bar is fitted, true when not given; dummy: whether the discs have
  // the dummy grooves A and C, false when not given, as in "Open with a key").
  function sample(key, p, options) {
    const o = options === undefined ? {} : options;
    if (!o || typeof o !== 'object') throw new TypeError('The options must be an object.');
    if (!Number.isFinite(p) || p < 0 || p > 1) throw new RangeError('Insertion must be a finite number from 0 to 1.');
    const built = validateLock(o.lock);
    const bar = o.bar === undefined ? true : o.bar;
    const dummy = o.dummy === undefined ? false : o.dummy;
    if (typeof dummy !== 'boolean') throw new TypeError('Dummy must be true or false.');
    if (typeof bar !== 'boolean') throw new TypeError('The bar must be true or false.');
    const profiles = { left: edgeProfile(key, 'left'), right: edgeProfile(key, 'right') };
    // The whole key moves under the discs, which stay in place. Each disc
    // reads the edge on its own side where the key is under it now.
    const translation = TIP * (p - 1);
    const discs = POSITIONS.map(function (x, i) {
      const side = built.sides[i], step = built.steps[i];
      const along = x - translation;
      const reached = along <= TIP;
      const edge = side === 'L' ? 'left' : 'right';
      const depth = reached ? depthOnProfile(profiles[edge], along) : REST;
      const offset = depth - step;
      const aligned = Math.abs(offset) < ALIGNMENT_EPSILON;
      const g = dummy ? grooves(step) : { A: false, B: true, C: false };
      // The groove under the bar: the cut when lined up, a dummy groove one
      // step either way when the disc has it, otherwise none.
      const near = function (v) { return Math.abs(offset - v) < ALIGNMENT_EPSILON; };
      const under = aligned ? 'B' : near(1) && g.A ? 'A' : near(-1) && g.C ? 'C' : null;
      return {
        index: i + 1, x: x, side: side, step: step, edge: edge,
        reached: reached, touching: reached && depth < REST,
        depth: depth, offset: offset,
        // For the drawings: degrees, clockwise on screen. Left and right
        // discs swing the opposite way for the same offset.
        angle: offset * DEGREES_PER_STEP * (side === 'L' ? 1 : -1) + 0,
        aligned: aligned, grooves: g, under: under,
        // Which way the bitting is off: too low (cut too deep) or too high.
        miss: aligned ? null : offset > 0 ? 'low' : 'high'
      };
    });
    const alignedCount = discs.filter(function (d) { return d.aligned; }).length;
    const allAligned = alignedCount === COUNT;
    return {
      discs: discs, alignedCount: alignedCount, allAligned: allAligned, bar: bar,
      // With the bar, the plug turns only with every cut under it; without
      // the bar nothing stops the plug once the key is all the way in.
      canTurn: p === 1 && (allAligned || !bar)
    };
  }

  // How far one disc swings from where an uncut edge (depth 0) holds it,
  // when the edge of the key under it is cut to this depth: degrees,
  // clockwise on screen. The same rule as the angle of sample (a disc whose
  // step is 0): a deeper cut swings it further, and a left and a right disc
  // swing the opposite way. At depth 0 neither swings.
  function swingAngle(side, depth) {
    if (SIDES.indexOf(side) < 0) throw new RangeError('The side must be L or R.');
    if (!Number.isInteger(depth) || depth < 0 || depth > MAX_DEPTH) throw new RangeError('The depth must be an integer from 0 to 4.');
    return depth * DEGREES_PER_STEP * (side === 'L' ? 1 : -1) + 0;
  }

  // A key that does not fit, with the bar fitted and the key all the way in:
  // the plug can still turn a little. The slopes of the groove press the bar
  // in until it touches the rim of a disc whose cut is not under it (or the
  // bottom of a dummy groove that is). It cannot go further, so the plug
  // stops there. Returns null when nothing stops the plug.
  function stopAngle(model) {
    if (!model || !Array.isArray(model.discs)) throw new TypeError('A sample is required.');
    if (!model.bar || model.allAligned) return null;
    const room = function (d) { return BAR_GAP + (d.under === 'A' || d.under === 'C' ? DUMMY_DEPTH : 0); };
    const wrong = model.discs.filter(function (d) { return !d.aligned; });
    const travel = Math.min.apply(null, wrong.map(room));
    return {
      angle: BAR_WEDGE * travel / BAR_TRAVEL, travel: travel,
      // The discs whose rim holds up the bar.
      discs: wrong.filter(function (d) { return Math.abs(room(d) - travel) < ALIGNMENT_EPSILON; }).map(function (d) { return d.index; })
    };
  }
  return Object.freeze({
    COUNT: COUNT, SIDES: SIDES, LOCK: LOCK, KEYS: KEYS, MAX_DEPTH: MAX_DEPTH, REST: REST,
    DEGREES_PER_STEP: DEGREES_PER_STEP, TURN: TURN, BAR_WEDGE: BAR_WEDGE, barDrop: barDrop, barCenter: barCenter, stopAngle: stopAngle, PLUG_RADIUS: PLUG_RADIUS, DISC_RADIUS: DISC_RADIUS, BAR_REST_CENTER: BAR_REST_CENTER, CUT_DEPTH: CUT_DEPTH, DUMMY_DEPTH: DUMMY_DEPTH, BAR_SIZE: BAR_SIZE, BAR_GAP: BAR_GAP, BAR_TRAVEL: BAR_TRAVEL, SPRING_SEAT: SPRING_SEAT, POSITIONS: POSITIONS,
    CUT_FLAT: CUT_FLAT, TIP_TAPER: TIP_TAPER, TIP: TIP, ALIGNMENT_EPSILON: ALIGNMENT_EPSILON,
    validateKey: validateKey, validateLock: validateLock, cutsOf: cutsOf, keyFromCuts: keyFromCuts,
    edgeProfile: edgeProfile, depthOnProfile: depthOnProfile, depthAt: depthAt,
    grooves: grooves, sample: sample, swingAngle: swingAngle
  });
}));
