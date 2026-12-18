'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
require('../core.js');
require('../disc-views.js');

function render(kind, yaw, pitch, width=180, height=100) {
  let result;
  const context={
    createImageData(w,h) {
      assert.equal(w,width);
      assert.equal(h,height);
      return {data:new Uint8ClampedArray(w*h*4)};
    },
    putImageData(frame,x,y) {
      assert.equal(x,0);
      assert.equal(y,0);
      result=frame.data;
    }
  };
  const canvas={width,height,getContext(type){
    assert.equal(type,'2d');
    return context;
  }};
  globalThis.RotaryToolViews.draw(canvas,kind,yaw,pitch);
  return result;
}

test('all five tool solids can turn past the end view and stay inside the canvas',()=>{
  for(const kind of ['pick','wrench','twist','saw','drill']) {
    for(const [angle,elevation] of [[0,0],[46,23],[90,0],[144,-56],[193,20],[-83,77]]) {
      const w=180, h=angle===46 ? 100 : 124;
      const image=render(kind,angle,elevation,w,h);
      let x0=w, y0=h, x1=0, y1=0, area=0;
      for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
        if(image[(y*w+x)*4+3]===0) continue;
        x0=Math.min(x0,x); x1=Math.max(x1,x);
        y0=Math.min(y0,y); y1=Math.max(y1,y);
        area++;
      }
      assert.ok(area>200,kind);
      assert.ok(x0>1 && x1<w-2 && y0>1 && y1<h-2,kind);
      assert.ok(x1-x0>w*.8 || y1-y0>h*.8,kind);
    }
    assert.notDeepEqual(render(kind,0,0),render(kind,0,27));
  }
});

test('the hook has a slim, uniform shaft in the top and edge views',()=>{
  const width=760, height=412;
  for(const [pitch,thickness] of [[0,14],[90,9],[-90,9]]) {
    const frame=render('pick',0,pitch,width,height);
    function span(x) {
      let pixels=0;
      for(let y=0;y<height;y++) if(frame[4*(width*y+x)+3]) pixels++;
      return pixels;
    }
    assert.ok(span(150)>3*thickness);
    for(const x of [450,500,550,600,650]) {
      assert.ok(Math.abs(span(x)-thickness)<=1, 'unexpected shaft width at '+x);
    }
  }
});

test('the turning blade has a short shoulder, clipped corners and offset channels',()=>{
  const width=760, height=412;
  for(const pitch of [90,-90]) {
    const image=render('twist',0,pitch,width,height);
    const span=x=>{
      let n=0;
      for(let y=0;y<height;y++) if(image[4*(y*width+x)+3]) n++;
      return n;
    };
    const shaft=span(610), shoulder=span(640), blade=span(660), tip=span(720);
    assert.ok(shoulder>blade && blade>tip && tip>shaft);
    assert.equal(span(700),blade);
    // Flipping the blade puts the opposite channel on the same side.
    const light=(x,y)=>image[4*(y*width+x)+1];
    for(let x=655;x<=715;x+=5) {
      assert.ok(light(x,219)<light(x,193)*.7);
      assert.ok(light(x,219)<light(x,231)*.7);
    }
  }
});

test('the saw has a flat gold guide in front of the cup, with two stepped edges',()=>{
  const width=320, image=render('saw',90,0,width,200);
  const gold=(x,y)=>{
    const i=4*(y*width+x);
    return image[i+3]>0 && image[i]>image[i+2]+55;
  };
  const span=x=>Array.from({length:200},(_,i)=>i).filter(y=>gold(x,y));
  const row=Array.from({length:width},(_,i)=>i).filter(x=>gold(x,100));
  const center=span(160);
  assert.ok(row.length>center.length*3 && center.length>8);
  const left=span(row[Math.floor(row.length*.21)]);
  const right=span(row[Math.floor(row.length*.79)]);
  assert.ok(left[0]>center[0]);
  assert.ok(right.at(-1)<center.at(-1));
  assert.equal(gold(160,60),false);
  assert.equal(gold(160,140),false);
});

test('changing the view clears the old silhouette and resizing reallocates the buffer',()=>{
  let image;
  const context={
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
    putImageData(frame){image=frame.data;}
  };
  const canvas={width:180,height:100,getContext:()=>context};
  const draw=globalThis.RotaryToolViews.draw;
  draw(canvas,'drill',28,14);
  const first=image.slice();
  draw(canvas,'saw',90,-5);
  draw(canvas,'drill',28,14);
  assert.deepEqual(image,first);
  canvas.width=120;
  canvas.height=80;
  draw(canvas,'drill',28,14);
  assert.deepEqual(image,render('drill',28,14,120,80));
});

test('the two bent tips stand clear of the plate and overlap along the handle',()=>{
  const width=620, height=216;
  function silhouette(yaw,pitch) {
    const data=render('wrench',yaw,pitch,width,height);
    const solid=(x,y)=>data[(y*width+x)*4+3]>0;
    const runs=y=>{
      const intervals=[];
      for(let x=0;x<width;x++) {
        if(!solid(x,y)) continue;
        const start=x;
        while(x+1<width && solid(x+1,y)) x++;
        intervals.push([start,x]);
      }
      return intervals;
    };
    return {runs,solid};
  }
  const edge=silhouette(0,90);
  const tips=edge.runs(82), shoulders=edge.runs(110), plate=edge.runs(132);
  assert.equal(tips.length,2);
  assert.equal(shoulders.length,2);
  assert.equal(plate.length,1);
  for(const [i,[l,r]] of tips.entries()) {
    assert.ok(r-l>=5 && r-l<shoulders[i][1]-shoulders[i][0]);
    const x=Math.floor((l+r)/2);
    for(let y=82;y<=132;y++) assert.ok(edge.solid(x,y),'connected to the plate');
  }
  const gap=Math.floor((tips[0][1]+tips[1][0])/2);
  assert.ok(!edge.solid(gap,110) && edge.solid(gap,132));
  // From the end, only one arm extends beyond the narrow upright.
  const end=silhouette(90,0);
  assert.equal(end.runs(28).length,1);
  assert.ok(end.solid(380,28) && !end.solid(380,100));
  assert.ok(end.solid(230,28) && end.solid(230,100));
});
