'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core');
const { createToolState: start, updateTool: act, sampleTool: read } = C;
const push = (m, i) => act(m, 'push', i);
const begin = mode => act(start(mode), 'tension');
function set(state, i, depth) {
  while (state.depths[i] > depth) state = push(state, i);
  return state;
}
test('only tension holds positions and releasing it resets all nine', () => {
  const s = start();
  assert.equal(s.mode,'all');
  assert.equal(push(s, 0), s);
  assert.equal(act(s,'turn'), s);
  const partial = push(begin(), 0);
  assert.equal(read(partial).discs[0].depth,4);
  assert.deepEqual(act(partial,'tension'),s);
  assert.throws(()=>push(partial,9),RangeError);
  assert.throws(()=>start('extra'),RangeError);
});
test('seven A grooves, two exceptions, three full cuts to tip the bar', () => {
  let s = begin();
  for (const [i,step] of C.LOCK.steps.entries()) s = set(s,i,step+1);
  assert.equal(read(s).shallow,7);
  assert.equal(read(s).firstPass,false);
  assert.deepEqual(read(s).discs.filter(d=>!d.under).map(d=>d.index),[3,8]);
  s = push(push(s,1),0);
  assert.equal(read(s).tilted,false);
  assert.equal(read(push(s,2)).tilted,true);
  const over = read(push(push(s,2),2));
  assert.equal(over.over.under,'C');
  assert.equal(over.canTurn,false);
});
test('going past B without a C groove and reaching the limit', () => {
  const s = set(begin(),3,0);
  assert.equal(read(s).over.under,null);
  assert.equal(push(s,3),s);
  assert.equal(read(act(s,'turn')).open,false);
});
test('a half cut substitutes for A and stops the bar half a cut deep', () => {
  let s = begin('trap');
  for (const [i,step] of C.LOCK.steps.entries()) s = set(s,i,step+([3,5].includes(i)?1:0));
  const m = read(act(s,'turn'));
  assert.equal(m.apparent,9);
  assert.equal(m.blocked,true);
  assert.equal(m.canTurn,false);
  assert.ok(Math.abs(C.barDrop(m.angle)*C.BAR_TRAVEL-C.BAR_GAP-C.CUT_DEPTH/2)<1e-9);
  for (const i of [3,5]) {
    assert.equal(m.discs[i].under,'half');
    assert.equal(m.discs[i].grooves.A,false);
    s=push(s,i);
  }
  assert.equal(read(act(s,'turn')).open,true);
});
for (const mode of ['none','all','trap']) test('all nine align in any order with '+mode, () => {
  let s = begin(mode);
  for (let i=8;i>=0;i--) {
    assert.equal(read(s).canTurn,false);
    if (mode === 'none') assert.ok(read(s).discs.every(d=>!d.grooves.A&&!d.grooves.C));
    s=set(s,i,C.LOCK.steps[i]);
    assert.equal(read(s).discs[i].under,'B');
  }
  const open=act(s,'turn');
  assert.equal(read(open).angle,90);
  assert.equal(push(open,0),open);
  assert.equal(read(act(open,'turn')).open,false);
});
