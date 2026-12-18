(function (root, factory) {
  'use strict';

  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.RotaryCore = api;
}(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  // Unitless teaching values; these are not the dimensions or the angles of
  // any product. The shapes follow the structure of the real parts.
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
  // With no key under it, the tumbler spring swings the disc to its far end.
  // It reads as a depth one past the deepest cut.
  const REST = 5;
  // How far a disc swings for one step of the key, in degrees.
  const DEGREES_PER_STEP = 3;
  // How far the plug turns, in degrees.
  const TURN = 90;
  // While the plug turns from 0 to BAR_WEDGE degrees, the slopes of the
  // V-shaped groove press the locking bar inward into the cuts (only when
  // every cut is over it). Past that the bar stays in the cuts.
  const BAR_WEDGE = 20;
  function barDrop(angle) {
    if (!Number.isFinite(angle)) throw new TypeError('The angle must be finite.');
    return Math.max(0, Math.min(1, angle / BAR_WEDGE));
  }
  // Seen from the key side, in units where the plug has radius PLUG_RADIUS
  // and the housing HOUSING_RADIUS (x right, y up, the center of the plug at
  // the origin). The locking bar lies straight below the plug's center, in a
  // slot of the plug's wall, and the discs hang over it: the lower edge of a
  // disc over the bar is DISC_BOTTOM from the center. The cut in the lower
  // arm of a disc is CUT_WIDTH wide and CUT_DEPTH deep; a dummy groove
  // DUMMY_DEPTH (not drawn in "Open with a key").
  const PLUG_RADIUS = 12, HOUSING_RADIUS = 18;
  const DISC_BOTTOM = 8.67, CUT_WIDTH = 1.2, CUT_HALF = CUT_WIDTH / 2, CUT_DEPTH = .95, DUMMY_DEPTH = .4;
  // The bar (seen end-on): a neck BAR_NECK high and 2 x BAR_NECK_HALF wide on
  // its inner side, which goes into the cuts; a body 2 x BAR_HALF wide; and
  // a pointed tip BAR_TIP long that rests in the groove of the housing. At
  // rest two coil springs (seated SPRING_SEAT from the center, between the
  // seat and the inner face of the bar) push it outward, its inner face
  // BAR_GAP outside the lower edges of the discs and its tip across the
  // shear line. While the plug turns it is pressed inward by BAR_TRAVEL,
  // and its tip comes inside the shear line.
  const BAR_GAP = .33, BAR_TRAVEL = .95;
  const BAR_NECK_HALF = .55, BAR_NECK = 1.0, BAR_HALF = .9, BAR_BODY = 3.0, BAR_TIP = .8, BAR_SIZE = BAR_BODY + BAR_TIP;
  const BAR_REST_CENTER = DISC_BOTTOM + BAR_GAP + BAR_SIZE / 2;
  const SLOT_HALF = 1.1, SPRING_SEAT = 6.2;
  // The bar turns with the plug, so seen from the side the height of its
  // middle from the center of the plug is its distance times cos(angle):
  // both drawings use this one function of the angle.
  function barCenter(angle) {
    const r = BAR_REST_CENTER - barDrop(angle) * BAR_TRAVEL, a = angle * Math.PI / 180;
    return { radius: r, inner: r - BAR_SIZE / 2, x: r * Math.sin(a), height: r * Math.cos(a), spring: r - BAR_SIZE / 2 - SPRING_SEAT };
  }
  // The bar seen end-on, in the pose where the cuts are lined up (y up), as
  // a counterclockwise polygon; drop (0 to 1) raises it toward the discs.
  function barSection(drop) {
    if (!Number.isFinite(drop) || drop < 0 || drop > 1) throw new RangeError('The drop must be a number from 0 to 1.');
    const face = -(DISC_BOTTOM + BAR_GAP) + drop * BAR_TRAVEL, neck = face - BAR_NECK, body = -(DISC_BOTTOM + BAR_GAP + BAR_BODY) + drop * BAR_TRAVEL, tip = body - BAR_TIP;
    return [[-BAR_HALF, body], [0, tip], [BAR_HALF, body], [BAR_HALF, neck], [BAR_NECK_HALF, neck], [BAR_NECK_HALF, face], [-BAR_NECK_HALF, face], [-BAR_NECK_HALF, neck], [-BAR_HALF, neck]]
      .map(function (p) { return [round(p[0]), round(p[1])]; });
  }
  // The flat key seen end-on: KEY.half each side of the middle where uncut,
  // one step of depth takes an edge KEY.step in, and it is 2 x KEY.thick
  // thick. It lies flat (the thickness is up and down), and its left edge
  // pushes the left discs, its right edge the right discs. The step is the
  // one that keeps the edge at the face of the disc at the height of the key
  // for every depth (within 0.05): the face tilts and sinks as the disc
  // turns, so the step is a little less than the sideways travel of the
  // middle of the face.
  const KEY = Object.freeze({ half: 4.4, step: .42, thick: .75 });
  function keyEdge(depth) {
    if (!Number.isFinite(depth) || depth < 0 || depth > REST) throw new RangeError('The depth must be a number from 0 to ' + REST + '.');
    return KEY.half - KEY.step * depth;
  }
  // Where the edge a disc of this side reads is (x, signed), or null when
  // nothing is under the disc (REST).
  function keyEdgeX(side, depth) {
    const s = sign(side);
    if (depth >= REST) return null;
    return -s * keyEdge(depth);
  }

  // ---- The disc. A thin C-shaped plate open to the side: to the right for
  // a left disc (its back on the left, where the left edge of the key pushes
  // it). Above, a head with two holes: the pivot rod, about which the disc
  // swings, and the root of the tumbler spring, a wire that runs along the
  // wall of the plug and swings the disc to its far end when no key pushes
  // it. Below, a lower arm whose outer edge carries the cut and whose inner
  // edge is scooped out to clear the backup pin under the key. A right disc
  // is the mirror image (x reversed).
  //
  // The outline of a left disc in the pose of depth 0 (a key with an uncut
  // edge all the way in), counterclockwise; the third value of each vertex
  // names the side from it to the next vertex. Three vertices of the outer
  // edge of the arm lie on an arc about the pivot (radius REACH), so that
  // the arm stays over the face of the bar in every pose.
  const PIVOT = Object.freeze([3.4, 8.16]);
  const OUTLINE = Object.freeze([
    // The outer edge of the back, from the top of the head down to the arm.
    [-2.975, 9.095, 'back'], [-4.76, 8.16, 'back'], [-6.63, 6.63, 'back'], [-7.905, 4.59, 'back'], [-8.585, 2.125, 'back'],
    [-8.67, -0.425, 'back'], [-8.16, -2.975, 'back'], [-7.14, -5.1, 'back'],
    // The outer edge of the lower arm (the cut goes in here), to its tip.
    [-5.525, -6.508, 'arm'], [-3.57, -7.532, 'arm'], [-1.275, -8.361, 'arm'], [1.275, -8.67, 'arm'], [3.825, -8.33, 'arm'],
    // The tip and the inner edge of the arm: the lower lip of the mouth.
    [6.12, -7.395, 'mouth'], [6.46, -6.12, 'mouth'], [5.78, -5.27, 'mouth'], [3.825, -4.93, 'mouth'],
    // The scoop that clears the backup pin.
    [2.04, -4.59, 'relief'], [0, -5.1, 'relief'],
    // The inside of the back, with the face the key pushes in the middle.
    [-1.87, -4.59, 'inner'], [-3.23, -3.74, 'inner'], [-4.165, -2.21, 'inner'],
    [-4.42, -1.02, 'push'],
    [-4.42, 1.02, 'inner'], [-4.08, 2.125, 'inner'], [-2.975, 4.25, 'inner'],
    // The underside of the head: the upper lip of the mouth.
    [-0.85, 5.525, 'mouth'], [1.7, 5.95, 'mouth'], [5.95, 6.12, 'mouth'],
    // The top of the head.
    [6.46, 7.31, 'head'], [5.1, 8.755, 'head'], [2.125, 9.605, 'head'], [-1.275, 9.435, 'head']
  ].map(Object.freeze));
  const REACH = Math.hypot(PIVOT[0], DISC_BOTTOM + PIVOT[1]);
  const DISC = Object.freeze({
    points: Object.freeze(OUTLINE.map(function (p) { return Object.freeze([p[0], p[1]]); })),
    parts: Object.freeze(OUTLINE.map(function (p) { return p[2]; })),
    pivot: PIVOT, pivotHole: .64, springHole: Object.freeze({ at: Object.freeze([.51, 8.16]), r: .81 }),
    // The backup pin under the key; the rod through the pivot hole; the plate.
    pin: Object.freeze({ at: Object.freeze([0, -2.55]), r: .85 }), rod: .5, thick: 1.0,
    // The tumbler spring: from its hole along the wall of the plug (an arc of
    // this radius, between these angles in degrees for a left disc; a right
    // disc uses 180 minus them).
    spring: Object.freeze({ radius: 11.3, from: 100, to: 160 }),
    // At x = 0 in the pose of depth 0: the head and the lower arm, from
    // bottom to top (for the view from the side).
    section: Object.freeze({ head: Object.freeze([5.67, 9.5]), arm: Object.freeze([-DISC_BOTTOM, -5.1]) }),
    // The spacer between two discs.
    spacer: Object.freeze({ radius: 11.4, thick: .5 }),
    reach: REACH
  });
  function round(v) { return Number(v.toFixed(4)) + 0; }
  function sign(side) {
    if (SIDES.indexOf(side) < 0) throw new RangeError('The side must be L or R.');
    return side === 'L' ? 1 : -1;
  }
  function pivotOf(side) { return [PIVOT[0] * sign(side) + 0, PIVOT[1]]; }
  // Turned about a center, counterclockwise by degrees.
  function rotateAbout(p, center, degrees) {
    const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = p[0] - center[0], dy = p[1] - center[1];
    return [center[0] + dx * c - dy * s, center[1] + dx * s + dy * c];
  }
  // The mirror image in x, still counterclockwise.
  function mirrorX(points) { return points.slice().reverse().map(function (p) { return [-p[0] + 0, p[1]]; }); }
  function checkDepth(depth, whole) {
    if (whole ? !Number.isInteger(depth) || depth < 0 || depth > MAX_DEPTH : !Number.isFinite(depth) || depth < 0 || depth > REST) {
      throw new RangeError(whole ? 'The depth must be an integer from 0 to 4.' : 'The depth must be a number from 0 to ' + REST + '.');
    }
  }
  // The pose of a disc under an edge of this depth: how far it is turned
  // about its pivot from the pose of depth 0, counterclockwise in degrees
  // (a left disc turns counterclockwise as the depth grows, its back moving
  // toward the middle; a right disc the other way). With no key (REST) the
  // tumbler spring holds it at the far end.
  function poseAngle(side, depth) {
    const s = sign(side);
    checkDepth(depth, false);
    return depth * DEGREES_PER_STEP * s + 0;
  }
  // How far one disc swings from its far end (no key, REST) when the edge
  // of the key under it is cut to this depth: degrees, counterclockwise.
  // An uncut edge (depth 0) swings it furthest; a deeper cut leaves it
  // nearer its far end. A left and a right disc swing opposite ways.
  function swingAngle(side, depth) {
    const s = sign(side);
    checkDepth(depth, true);
    return (depth - REST) * DEGREES_PER_STEP * s + 0;
  }
  // Where the middle of the cut of a disc of this step is, in the pose of
  // depth 0 (a left disc): the point straight over the bar, turned back
  // about the pivot by the step. A larger step puts the cut nearer the back.
  function notchLocal(step) {
    checkDepth(step, true);
    return rotateAbout([0, -DISC_BOTTOM], PIVOT, -step * DEGREES_PER_STEP);
  }
  // Where the middle of the cut is in the pose of this depth. At depth ==
  // step it is straight over the bar, (0, -DISC_BOTTOM).
  function cutCenter(side, step, depth) {
    const s = sign(side);
    checkDepth(depth, false);
    const p = rotateAbout(notchLocal(step), PIVOT, depth * DEGREES_PER_STEP);
    return [round(p[0] * s), round(p[1])];
  }
  // The outline of a left disc of this step, with its cut: in the pose
  // where it is lined up, the lowest side of the outline is notched
  // CUT_WIDTH wide down to CUT_DEPTH above the lower edge, straight over
  // the bar; then the outline is turned back to the pose of depth 0.
  function cutInto(step) {
    const turn = step * DEGREES_PER_STEP;
    const turned = DISC.points.map(function (p) { return rotateAbout(p, PIVOT, turn); });
    const n = turned.length;
    // The lowest side crossing x (traversed with x growing: the lower edge
    // of a counterclockwise outline), and where it crosses.
    const crossing = function (x) {
      let best = null;
      for (let i = 0; i < n; i += 1) {
        const a = turned[i], b = turned[(i + 1) % n];
        if (a[0] <= x && b[0] > x) {
          const y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
          if (!best || y < best.y) best = { i: i, y: y };
        }
      }
      return best;
    };
    const left = crossing(-CUT_HALF), right = crossing(CUT_HALF), floor = -(DISC_BOTTOM - CUT_DEPTH);
    const notch = [[-CUT_HALF, left.y], [-CUT_HALF, floor], [CUT_HALF, floor], [CUT_HALF, right.y]];
    const points = turned.slice(0, left.i + 1).concat(notch, turned.slice(right.i + 1));
    const parts = DISC.parts.slice(0, left.i + 1).concat(['cut', 'cut', 'cut', DISC.parts[right.i]], DISC.parts.slice(right.i + 1));
    return { points: points.map(function (p) { const q = rotateAbout(p, PIVOT, -turn); return [round(q[0]), round(q[1])]; }), parts: parts };
  }
  const shapes = {};
  // The disc of this side and step in the pose of depth 0: { points, parts,
  // holes } (holes: { at, r, part }, part 'head' for the pivot rod and
  // 'spring' for the root of the tumbler spring). Counterclockwise.
  function discShape(side, step) {
    const s = sign(side);
    checkDepth(step, true);
    const name = side + step;
    if (!shapes[name]) {
      const left = cutInto(step);
      const flip = function (p) { return [p[0] * s + 0, p[1]]; };
      const n = left.points.length;
      shapes[name] = Object.freeze({
        points: Object.freeze(s > 0 ? left.points : mirrorX(left.points)),
        parts: Object.freeze(s > 0 ? left.parts : left.parts.map(function (_, k) { return left.parts[(2 * n - 2 - k) % n]; })),
        holes: Object.freeze([
          Object.freeze({ at: Object.freeze(flip(PIVOT)), r: DISC.pivotHole, part: 'head' }),
          Object.freeze({ at: Object.freeze(flip(DISC.springHole.at)), r: DISC.springHole.r, part: 'spring' })
        ])
      });
    }
    return shapes[name];
  }
  // The same disc turned about its pivot into the pose of this depth.
  function discPose(side, step, depth) {
    const shape = discShape(side, step), pivot = pivotOf(side), angle = poseAngle(side, depth);
    const turn = function (p) { const q = rotateAbout(p, pivot, angle); return [round(q[0]), round(q[1])]; };
    return {
      points: shape.points.map(turn), parts: shape.parts,
      holes: shape.holes.map(function (h) { return { at: turn(h.at), r: h.r, part: h.part }; }),
      pivot: pivot, angle: angle
    };
  }

  // Along the key (shoulder 0, tip TIP): where each disc sits, half the width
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
      // The groove over the bar: the cut when lined up, a dummy groove one
      // step either way when the disc has it, otherwise none.
      const near = function (v) { return Math.abs(offset - v) < ALIGNMENT_EPSILON; };
      const under = aligned ? 'B' : near(1) && g.A ? 'A' : near(-1) && g.C ? 'C' : null;
      return {
        index: i + 1, x: x, side: side, step: step, edge: edge,
        reached: reached, touching: reached && depth < REST,
        depth: depth, offset: offset,
        // For the drawings: how far the disc is turned about its pivot from
        // the pose where its cut is lined up, in degrees, counterclockwise
        // seen from the key side (for a left disc, the way that moves the
        // cut to the right). Left and right discs swing the opposite way
        // for the same offset.
        angle: offset * DEGREES_PER_STEP * (side === 'L' ? 1 : -1) + 0,
        // Its pose: how far it is turned from the pose of depth 0.
        pose: poseAngle(side, depth),
        aligned: aligned, grooves: g, under: under,
        // Which way the bitting is off: too low (cut too deep) or too high.
        miss: aligned ? null : offset > 0 ? 'low' : 'high'
      };
    });
    const alignedCount = discs.filter(function (d) { return d.aligned; }).length;
    const allAligned = alignedCount === COUNT;
    return {
      discs: discs, alignedCount: alignedCount, allAligned: allAligned, bar: bar,
      // With the bar, the plug turns only with every cut over it; without
      // the bar nothing stops the plug once the key is all the way in.
      canTurn: p === 1 && (allAligned || !bar)
    };
  }

  // A key that does not fit, with the bar fitted and the key all the way in:
  // the plug can still turn a little. The slopes of the groove press the bar
  // in until it meets the lower edge of a disc whose cut is not over it (or
  // the bottom of a dummy groove that is). It cannot go further, so the plug
  // stops there. Returns null when nothing stops the plug.
  function stopAngle(model) {
    if (!model || !Array.isArray(model.discs)) throw new TypeError('A sample is required.');
    if (!model.bar || model.allAligned) return null;
    const room = function (d) { return BAR_GAP + (d.under === 'A' || d.under === 'C' ? DUMMY_DEPTH : 0); };
    const wrong = model.discs.filter(function (d) { return !d.aligned; });
    const travel = Math.min.apply(null, wrong.map(room));
    return {
      angle: BAR_WEDGE * travel / BAR_TRAVEL, travel: travel,
      // The discs whose lower edge holds up the bar.
      discs: wrong.filter(function (d) { return Math.abs(room(d) - travel) < ALIGNMENT_EPSILON; }).map(function (d) { return d.index; })
    };
  }
  // A discrete teaching model. A disc stays where it was pushed until
  // tension is released. The two half cuts are fixed for repeatable tests.
  const TRAPS = Object.freeze([4, 6]);
  const TILT_AT = 3;
  function createToolState(mode = 'all') {
    if (!['none', 'all', 'trap'].includes(mode)) throw new RangeError('Unknown groove setting.');
    return { mode, depths: Array(COUNT).fill(REST), tension: false, tried: false };
  }

  function sampleTool(state) {
    const discs = sample(KEYS.B, 0, { dummy: state.mode !== 'none' }).discs.map((d, i) => {
      const depth = state.depths[i], offset = depth - d.step;
      if (depth !== REST) checkDepth(depth, true);
      const trap = state.mode === 'trap' && TRAPS.includes(d.index);
      const g = { ...d.grooves, A: d.grooves.A && !trap, half: trap };
      const under = offset === 0 ? 'B' : offset === 1 && trap ? 'half' :
        offset === 1 && g.A ? 'A' : offset === -1 && g.C ? 'C' : null;
      const room = under === 'B' ? CUT_DEPTH : under === 'half' ? CUT_DEPTH / 2 : under ? DUMMY_DEPTH : 0;
      return { ...d, depth, offset, aligned: offset === 0, under, room, grooves: g,
        angle: offset * DEGREES_PER_STEP * sign(d.side) + 0, pose: poseAngle(d.side, depth),
        miss: offset === 0 ? null : offset > 0 ? 'low' : 'high' };
    });
    const alignedCount = discs.filter(d => d.aligned).length;
    const allAligned = alignedCount === COUNT;
    const canTurn = state.tension && allAligned;
    const apparent = discs.filter(d => d.aligned || d.under === 'half').length;
    const over = discs.find(d => d.offset < 0);
    const shallow = discs.filter(d => d.under === 'A').length;
    const blocked = state.tried && apparent === COUNT && !allAligned;
    const travel = Math.min(BAR_TRAVEL, BAR_GAP + Math.min(...discs.map(d => d.room)));
    const angle = !state.tension ? 0 : state.tried ? (canTurn ? TURN : BAR_WEDGE * travel / BAR_TRAVEL) : BAR_WEDGE * BAR_GAP / BAR_TRAVEL;
    const firstPass = state.mode !== 'none' && discs.some(d => d.offset > 1);
    return { discs, bar: true, alignedCount, allAligned, canTurn, apparent, over, shallow,
      tilted: alignedCount >= TILT_AT && !allAligned, blocked, angle, firstPass, open: canTurn && state.tried };
  }

  function updateTool(state, action, index) {
    if (action === 'tension') return state.tension ? createToolState(state.mode) : { ...state, tension: true };
    if (action === 'turn') return state.tension ? { ...state, tried: !state.tried } : state;
    if (action !== 'push') throw new RangeError('Unknown action.');
    if (!Number.isInteger(index) || index < 0 || index >= COUNT) throw new RangeError('Unknown disc.');
    if (!state.tension || state.depths[index] === 0 || sampleTool(state).open) return state;
    const depths = state.depths.slice();
    depths[index] -= 1;
    return { ...state, depths, tried: false };
  }

  // Count the canonical keys: at each position only the edge read by
  // that disc can be cut. At depth zero both edges are uncut, so the
  // left and right versions give the same key. Positions are independent.
  function countKeyDiffers({ steps, discs, both }) {
    if (!Number.isInteger(steps) || steps < 2 || steps > MAX_DEPTH + 1) throw new RangeError('Invalid number of depths.');
    if (!Number.isInteger(discs) || discs < 1 || discs > COUNT) throw new RangeError('Invalid number of discs.');
    if (typeof both !== 'boolean') throw new TypeError('Choose either edge or a single edge.');
    const perPlace = both ? 2 * steps - 1 : steps;
    return { perPlace, total: perPlace ** discs };
  }

  // Entry j joins depths j and j+1. The resulting groups are disjoint.
  // The group containing the uncut shape is shared by both edges.
  // At an empty position no disc reads either edge. All depths belong
  // to one group, but keep the user's joins for when the disc returns.
  function countGroupedKeys(settings, joins, empty=Array(COUNT).fill(false)) {
    const {steps,discs,both}=settings;
    const {total:original}=countKeyDiffers(settings);
    if (!Array.isArray(joins) || joins.length<discs || joins.length>COUNT) throw new RangeError('Invalid disc list.');
    if (!Array.isArray(empty) || empty.length<discs || empty.length>COUNT) throw new RangeError('Invalid position list.');
    for (const value of empty) {
      if (typeof value!=='boolean') throw new TypeError('Specify whether each position is empty.');
    }
    const groups=Array.from({length:discs},(_,i)=>{
      const row=joins[i];
      if (!Array.isArray(row) || row.length<steps-1 || row.length>MAX_DEPTH) throw new RangeError('Invalid depth list.');
      const sets=[[0]];
      for(let depth=1;depth<steps;depth++){
        const join=row[depth-1];
        if(typeof join!=='boolean') throw new TypeError('Choose which depths to group.');
        if(!empty[i] && !join) sets.push([]);
        sets[sets.length-1].push(depth);
      }
      return sets;
    });
    const factors=groups.map(sets=>both ? 2*sets.length-1 : sets.length);
    const total=factors.reduce((product,n)=>product*n,1);
    return {groups,factors,total,original};
  }

  return Object.freeze({
    countKeyDiffers, countGroupedKeys,
    createToolState, sampleTool, updateTool, TILT_AT,
    COUNT: COUNT, SIDES: SIDES, LOCK: LOCK, KEYS: KEYS, MAX_DEPTH: MAX_DEPTH, REST: REST,
    DEGREES_PER_STEP: DEGREES_PER_STEP, TURN: TURN, BAR_WEDGE: BAR_WEDGE, barDrop: barDrop, barCenter: barCenter, barSection: barSection, stopAngle: stopAngle,
    PLUG_RADIUS: PLUG_RADIUS, HOUSING_RADIUS: HOUSING_RADIUS, DISC_BOTTOM: DISC_BOTTOM, CUT_WIDTH: CUT_WIDTH, CUT_HALF: CUT_HALF, CUT_DEPTH: CUT_DEPTH, DUMMY_DEPTH: DUMMY_DEPTH,
    BAR_GAP: BAR_GAP, BAR_TRAVEL: BAR_TRAVEL, BAR_NECK_HALF: BAR_NECK_HALF, BAR_NECK: BAR_NECK, BAR_HALF: BAR_HALF, BAR_BODY: BAR_BODY, BAR_TIP: BAR_TIP, BAR_SIZE: BAR_SIZE, BAR_REST_CENTER: BAR_REST_CENTER,
    SLOT_HALF: SLOT_HALF, SPRING_SEAT: SPRING_SEAT, KEY: KEY, DISC: DISC,
    sign: sign, pivotOf: pivotOf, rotateAbout: rotateAbout, mirrorX: mirrorX, poseAngle: poseAngle, swingAngle: swingAngle,
    notchLocal: notchLocal, cutCenter: cutCenter, discShape: discShape, discPose: discPose, keyEdge: keyEdge, keyEdgeX: keyEdgeX,
    POSITIONS: POSITIONS, CUT_FLAT: CUT_FLAT, TIP_TAPER: TIP_TAPER, TIP: TIP, ALIGNMENT_EPSILON: ALIGNMENT_EPSILON,
    validateKey: validateKey, validateLock: validateLock, cutsOf: cutsOf, keyFromCuts: keyFromCuts,
    edgeProfile: edgeProfile, depthOnProfile: depthOnProfile, depthAt: depthAt,
    grooves: grooves, sample: sample
  });
}));
