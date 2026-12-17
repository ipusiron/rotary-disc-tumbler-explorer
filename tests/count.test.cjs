'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

test('key differs for nine discs with five depths', () => {
  const size = { steps:5, discs:9 };
  const either = C.countKeyDiffers({...size, both:true});
  const one = C.countKeyDiffers({...size, both:false});
  assert.deepEqual(either, {perPlace:9, total:387420489});
  assert.deepEqual(one, {perPlace:5, total:1953125});
  assert.equal(Math.round(either.total / one.total), 198);
});

test('counting distinct blade shapes removes only the duplicate at depth zero', () => {
  for (const both of [true,false]) {
    for (let steps=2; steps<=5; steps++) {
      const shapes = new Set();
      for (const side of both ? ['L','R'] : ['L']) {
        for (let i=0; i<steps; i++) {
          const l = C.keyEdgeX('L',side==='L' ? i : 0);
          const r = C.keyEdgeX('R',side==='R' ? i : 0);
          shapes.add(l + '/' + r);
        }
      }
      let total = 1;
      for (let discs=1; discs<=9; discs++) {
        total *= shapes.size;
        assert.deepEqual(C.countKeyDiffers({steps,discs,both}), {perPlace:shapes.size,total});
      }
    }
  }
});

test('reject counts outside the teaching model', () => {
  const valid = { steps:5, discs:9, both:true };
  for (const steps of [1,6,3.5,NaN,'5']) assert.throws(()=>C.countKeyDiffers({...valid,steps}),RangeError);
  for (const discs of [0,10,3.5,NaN,'9']) assert.throws(()=>C.countKeyDiffers({...valid,discs}),RangeError);
  for (const both of [0,'false',null,undefined]) assert.throws(()=>C.countKeyDiffers({...valid,both}),TypeError);
});
