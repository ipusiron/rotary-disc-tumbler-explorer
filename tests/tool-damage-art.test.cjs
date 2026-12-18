'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../core.js');
require('../diagrams.js');
const D = globalThis.RotaryDiagrams;

// Small SVG tree to check layers and reference frames without a browser.
class Svg {
  constructor(tag='svg') { this.tag=tag; this.attrs={}; this.childNodes=[]; }
  setAttribute(k,v) { this.attrs[k]=String(v); }
  getAttribute(k) { return this.attrs[k]??null; }
  removeAttribute(k) { delete this.attrs[k]; }
  replaceChildren() { this.childNodes=[]; }
  appendChild(c) {
    if(c.parent) c.parent.childNodes.splice(c.parent.childNodes.indexOf(c),1);
    this.childNodes.push(c);
    c.parent=this;
    return c;
  }
  querySelector(selector) {
    const [,k,v]=selector.match(/^\[([\w-]+)="([^"]+)"\]$/);
    for(const child of this.childNodes) {
      if(child.attrs[k]===v) return child;
      const match=child.querySelector(selector);
      if(match) return match;
    }
    return null;
  }
  part(name) { return this.querySelector('[data-part="'+name+'"]'); }
}
globalThis.document={createElementNS:(_,tag)=>new Svg(tag)};

test('the two drill examples keep the full circle but clip the hatch to the affected part',()=>{
  const svg=new Svg();
  for(const [phase,sign,name,tag] of [[1,-1,'bar-loss','polygon'],[2,1,'housing-loss','path']]) {
    for(const amount of [25,100]) {
      D.renderDamage(svg,2,phase,'en','Title','Body',sign*amount);
      const band=svg.part(name), clip=svg.part(name+'-clip');
      const hole=band.part('bore-end'), ring=band.part('bore-outline');
      assert.equal(clip.tag,tag);
      assert.equal(hole.attrs['clip-path'],'url(#'+clip.parent.attrs.id+')');
      assert.match(hole.attrs.fill,/^url\(#loss-/);
      for(const k of ['cx','cy','r']) assert.equal(hole.attrs[k],ring.attrs[k]);
      assert.equal(ring.attrs.fill,'none');
      assert.ok(ring.attrs.stroke);
      assert.ok(!ring.attrs['clip-path']);
      assert.ok(clip.attrs.transform.includes('scale('+(100/amount)+')'));
    }
  }
});

test('the bar magnifier shares the exact hatch and follows partial cuts in both directions',()=>{
  const svg=new Svg();
  for (const value of [0,-15,-100,-42,0,100]) {
    const phase=value<0?1:value>0?2:0;
    D.renderDamage(svg,2,phase,'ja','Title','Body',value);
    const source=svg.part('bar-loss'), copy=svg.part('bore-detail-loss');
    assert.equal(svg.part('bore-detail').attrs.opacity,phase===1?'1':'0');
    assert.equal(copy.attrs.href,'#'+source.part('bore-end').attrs.id);
    assert.equal(copy.attrs.transform,source.attrs.transform);
    assert.match(copy.parent.attrs.transform,/scale\(3\)/);
  }
});

test('the detached plug label points to its front plate and stays clear of the bar',()=>{
  const svg=new Svg();
  D.renderForceSide(svg,1,2,'ja','Title','Body',100);
  const tip=svg.part('plug-label-point').attrs;
  const dx=Number(svg.part('moving-plug').attrs.transform.match(/translate\((-?\d+)/)[1]);
  const x=Number(tip.cx)-dx;
  assert.ok(x>0 && x<25 && Number(tip.cy)>203 && Number(tip.cy)<275);
  assert.ok(x<Number(svg.part('section-bar').attrs.x));
});

test('the magnifier, broken tip and section stay together when advancing or rewinding',()=>{
  const side=new Svg(), front=new Svg();
  for(const [phase,on] of [['stop',false],['slip',true],['end',true],['stop',false]]) {
    D.renderTurnDemo(side,front,{insertion:1,angle:0,cursor:0,phase},'ja',phase);
    const bar=side.part('section-bar'), loss=side.part('missing-section');
    for(const part of [loss,side.part('tip-detail'),front.part('missing-tip-outline')]) {
      assert.equal(part.attrs.opacity,on?'1':'0');
    }
    assert.equal(bar.parent,loss.parent);
    const rect=loss.childNodes[0].attrs;
    for(const k of ['x','width']) assert.equal(rect[k],bar.attrs[k]);
    if(on) assert.equal(Number(rect.y),Number(bar.attrs.y)+Number(bar.attrs.height));
  }
});
