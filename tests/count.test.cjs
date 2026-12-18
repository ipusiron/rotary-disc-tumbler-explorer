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

const separate=()=>Array.from({length:9},()=>Array(4).fill(false));

test('grouping changes only the positions selected and leaves the basic count intact',()=>{
  const options={steps:5,discs:9,both:true},joins=separate();
  joins[0][1]=true;
  const first=C.countGroupedKeys(options,joins);
  assert.deepEqual(first.groups[0],[[0],[1,2],[3],[4]]);
  assert.deepEqual(first.factors,[7,9,9,9,9,9,9,9,9]);
  assert.equal(first.total,301327047);
  assert.equal(first.original,387420489);
  joins[2][2]=joins[2][3]=true;
  const next=C.countGroupedKeys(options,joins);
  assert.deepEqual(next.groups[2],[[0],[1],[2,3,4]]);
  assert.equal(next.total,7*5*9**7);
  assert.equal(C.countGroupedKeys({...options,both:false},joins).total,4*3*5**7);
  assert.equal(C.countKeyDiffers(options).total,first.original);
  assert.equal(C.countGroupedKeys({...options,steps:2,discs:2},joins).total,9);
  assert.equal(C.countGroupedKeys(options,joins).total,next.total);
});

test('enumerating the distinct shapes agrees for every set of adjacent pairs',()=>{
  for(const both of [false,true]) for(let steps=2;steps<=5;steps++){
    for(let mask=0;mask<2**(steps-1);mask++){
      const row=Array.from({length:steps-1},(_,i)=>Boolean(mask & (1<<i)));
      // Reduce each signed depth to the smallest depth it is linked to.
      const labels=new Set();
      for(let i=both?1-steps:0;i<steps;i++){
        let depth=Math.abs(i);
        while(depth>0 && row[depth-1])depth--;
        labels.add(Math.sign(i)*depth);
      }
      for(let discs=1;discs<=9;discs++){
        const r=C.countGroupedKeys({steps,discs,both},Array(discs).fill(row));
        assert.equal(r.total,labels.size**discs);
        assert.ok(r.total>=1 && r.total<=r.original);
        assert.deepEqual(r.groups[0].flat(),Array.from({length:steps},(_,i)=>i));
      }
    }
  }
});

test('a group containing zero is shared and a chain can merge every depth',()=>{
  const opts={steps:5,discs:1,both:true};
  const row=[true,false,true,false];
  const r=C.countGroupedKeys(opts,[row]);
  assert.deepEqual(r.groups[0],[[0,1],[2,3],[4]]);
  assert.equal(r.total,5);
  assert.equal(C.countGroupedKeys(opts,[row.fill(true)]).total,1);
  assert.equal(C.countGroupedKeys(opts,[row.fill(false)]).total,9);
});

test('invalid grouping inputs are rejected',()=>{
  const opts={steps:3,discs:1,both:false};
  for(const bad of [null,[],[[true]],[[false,false,false,false,false]],Array(10).fill([true,true])]){
    assert.throws(()=>C.countGroupedKeys(opts,bad),RangeError);
  }
  for(const bad of ['false',0,null,undefined])assert.throws(()=>C.countGroupedKeys(opts,[[false,bad]]),TypeError);
  assert.throws(()=>C.countGroupedKeys({...opts,steps:6},separate()),RangeError);
});

test('one empty position accepts every depth on either edge as a single pattern',()=>{
  const settings={steps:5,discs:9,both:true},joins=separate(),empty=Array(9).fill(false);
  assert.deepEqual(C.countGroupedKeys(settings,joins,empty),C.countGroupedKeys(settings,joins));
  empty[2]=true;
  const r=C.countGroupedKeys(settings,joins,empty);
  assert.deepEqual(r.groups[2],[[0,1,2,3,4]]);
  assert.deepEqual(r.factors,[9,9,1,9,9,9,9,9,9]);
  assert.equal(r.original,387420489);
  assert.equal(r.total,43046721);
  assert.equal(C.countGroupedKeys({...settings,both:false},joins,empty).total,5**8);
});

test('only occupied positions multiply the count in all 512 fixed layouts',()=>{
  const joins=separate();
  for(const both of [false,true]) for(let mask=0;mask<512;mask++){
    const empty=Array.from({length:9},(_,i)=>Boolean(mask & (1<<i)));
    const active=empty.filter(x=>!x).length;
    const r=C.countGroupedKeys({steps:3,discs:9,both},joins,empty);
    assert.equal(r.total,(both?5:3)**active);
    assert.equal(r.original,(both?5:3)**9);
  }
});

test('removing and restoring a disc preserves its depth groups and other positions',()=>{
  const settings={steps:5,discs:3,both:true},joins=separate();
  joins[0][1]=true;
  joins[2][2]=joins[2][3]=true;
  const saved=joins.map(row=>row.slice());
  const empty=Object.freeze([false,true,true]);
  const r=C.countGroupedKeys(settings,joins,empty);
  assert.deepEqual(r.factors,[7,1,1]);
  assert.equal(C.countGroupedKeys({...settings,steps:2,discs:2},joins,empty).total,3);
  assert.deepEqual(C.countGroupedKeys(settings,joins,empty),r);
  assert.deepEqual(C.countGroupedKeys(settings,joins,[false,true,false]).factors,[7,1,5]);
  assert.deepEqual(joins,saved);
});

test('empty flags must cover all positions and cannot conceal invalid depth inputs',()=>{
  const settings={steps:3,discs:2,both:true};
  for(const bad of [null,'xx',[],[false],Array(10).fill(false)]){
    assert.throws(()=>C.countGroupedKeys(settings,separate(),bad),RangeError);
  }
  for(const bad of [[0,false],[true,'false'],[true,null],Array(2)]){
    assert.throws(()=>C.countGroupedKeys(settings,separate(),bad),TypeError);
  }
  const joins=separate();
  joins[0][0]=1;
  assert.throws(()=>C.countGroupedKeys(settings,joins,[true,false]),TypeError);
});
