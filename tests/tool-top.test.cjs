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
const round3 = v => Number(v.toFixed(3)) + 0;

const center = (node,axis='x') => num(node,axis) + num(node,axis==='x'?'width':'height')/2;
function drawTool(selected, overrides = {}) {
  return draw('renderStack', {
    model:C.sampleTool(C.createToolState()), selected, topView:true, crop:false,
    cue:{action:'push',index:selected}, ...overrides
  });
}

test('the upper disc, slot, cut, hint and drag target share a column in both layouts', () => {
  for (const compactStack of [false,true]) for (const lang of ['ja','en']) {
    for(let i=0;i<C.COUNT;i++){
      const svg=drawTool(i,{compactStack,lang});
      const pick=svg.parts('pick')[0], x=num(pick,'data-tip-x');
      for(const part of ['disc-above','disc-number','disc-cut-top']){
        const nodes=svg.parts(part);
        assert.equal(nodes.length,C.COUNT);
        assert.equal(round3(center(nodes[i])),x);
      }
      assert.equal(num(svg.parts('slot-number')[i],'x'),x);
      assert.equal(svg.parts('pick-side').length,0);
      assert.equal(svg.parts('tool-below')[0].parts('pick').length,0);
      assert.equal(svg.parts('wrench-inset')[0].parts('wrench').length,1);
      assert.equal(svg.querySelector('[data-tool-drag="pick"]').getAttribute('data-plane'),'above');
      const arrow=svg.parts('tool-hint')[0].all().find(node=>node.tag==='path');
      const up=pick.getAttribute('data-side')==='L';
      assert.ok(arrow.getAttribute('d').startsWith('M'+x+' '));
      assert.ok(arrow.getAttribute('d').includes('V'+(up?73:247)+'M'));
      const side=drawTool(i,{topView:false,compactStack,lang});
      assert.equal(side.getAttribute('viewBox'),svg.getAttribute('viewBox'));
      if(compactStack)assert.equal(svg.getAttribute('viewBox'),'350 0 740 664');
      assert.equal(side.querySelector('[data-tool-drag="pick"]').getAttribute('data-plane'),'below');
      assert.equal(side.parts('pick-side').length,1);
      assert.equal(side.parts('disc-above').length,0);
      assert.equal(num(side.parts('pick')[0],'data-tip-x'),x);
    }
  }
});

test('both faces of the slim hook keep a generous drag target centered on the shaft',()=>{
  for (const topView of [true,false]) for (const selected of [0,1,8]) {
    const svg=drawTool(selected,{topView});
    const pick=svg.parts('pick')[0];
    const hits=pick.all().filter(node=>node.dataset.toolDrag==='pick');
    const grip=hits.find(node=>node.tag==='rect'), hit=hits.find(node=>node.tag==='path');
    const face=svg.parts('pick-shaft')[0].childNodes[0];
    const shape=face.getAttribute('d').match(/H-29Q-12 (\d+) .* -29 (\d+)H/);
    const top=Number(shape[1]), bottom=Number(shape[2]);
    assert.equal(bottom-top,6);
    assert.equal((top+bottom)/2,center(grip,'y'));
    assert.ok(hit.getAttribute('d').includes(' '+center(grip,'y')+'H-29'));
    assert.equal(num(hit,'stroke-width'),40);
    assert.equal(hit.dataset.plane,topView?'above':'below');
  }
});

test('opposite projections mirror a moving hook while the lower cuts remain fixed',()=>{
  for (const i of [0,1,8]) {
    for (const gesture of [{kind:'pick',lift:.65},{kind:'pick',position:2.35}]) {
      const svg=drawTool(i,{gesture}), side=drawTool(i,{gesture,topView:false});
      const hook=svg.parts('pick')[0], below=side.parts('pick')[0];
      assert.equal(round3(num(hook,'data-tip-y')+num(below,'data-tip-y')),D.STACK.side.guide+D.STACK.top.keyY);
      assert.equal(num(hook,'data-tip-x'),num(below,'data-tip-x'));
      assert.equal(center(svg.parts('disc-cut-top')[i],'y'),center(side.parts('disc-cut-top')[i],'y'));
      const rest=drawTool(i).parts('pick')[0];
      if(gesture.lift)assert.ok((num(rest,'data-tip-y')-num(hook,'data-tip-y'))*C.sign(hook.getAttribute('data-side'))>0);
      if(gesture.position)assert.notEqual(num(hook,'data-tip-x'),num(rest,'data-tip-x'));
    }
  }
});

test('all horizontal sections meet the model tip at each represented depth',()=>{
  const st=C.createToolState();
  for (let depth=0;depth<=C.REST;depth++) {
    const model=C.sampleTool({...st,depths:st.depths.map(()=>depth)});
    for (const selected of [0,1]) {
      const svg=drawTool(selected,{model});
      const discs=svg.parts('disc-above');
      for (const rect of discs) {
        assert.ok(num(rect,'height')>0 && num(rect,'y')>=58);
        assert.ok(num(rect,'y')+num(rect,'height')<=263);
      }
      const edge=num(discs[selected],'y')+(model.discs[selected].side==='L'?num(discs[selected],'height'):0);
      assert.ok(Math.abs(edge-num(svg.parts('pick')[0],'data-tip-y'))<8);
    }
  }
});

test('the open view removes both controls and keeps nine cuts aligned on the reference line',()=>{
  const st=C.createToolState('trap');
  const model=C.sampleTool({...st,tension:true,tried:true,depths:C.sampleTool(st).discs.map(d=>d.step)});
  assert.ok(model.open);
  const svg=drawTool(3,{model,cue:{action:'open',index:3}});
  assert.equal(svg.parts('pick').length,0);
  assert.equal(svg.parts('wrench-inset').length,0);
  assert.equal(svg.parts('disc-above').length,9);
  for(const cut of svg.parts('disc-cut-top')) assert.equal(center(cut,'y'),num(svg.parts('bar-track')[0],'y1'));
});
