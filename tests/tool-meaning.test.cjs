'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

class Element {
  constructor(tag){this.tag=tag;this.attrs={};this.childNodes=[];}
  setAttribute(k,v){this.attrs[k]=String(v);}
  getAttribute(k){return this.attrs[k]??null;}
  appendChild(node){node.parent=this; this.childNodes.push(node);}
  replaceChildren(){this.childNodes.length=0;}
  all(){return this.childNodes.flatMap(child=>[child,...child.all()]);}
  parts(part){return this.all().filter(node=>node.attrs['data-part']===part);}
  querySelector(q){
    if(q===':scope > rect')return this.childNodes.find(node=>node.tag==='rect');
    const match=q.match(/^\[data-part="([^"]+)"\]$/);
    return match?this.parts(match[1])[0]:null;
  }
}
const context=vm.createContext({document:{createElementNS:(_,tag)=>new Element(tag)}});
for(const name of ['core.js','diagrams.js']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',name),'utf8'),context);
}
const {RotaryCore:C,RotaryDiagrams:D}=context;
function diagram(model,lang,extra={}){
  const svg=new Element('svg');
  D.renderStack(svg,{lang,model,angle:model.angle,selected:0,...extra});
  return svg;
}

test('the selected number has an outline, independently of its status',()=>{
  for (const lang of ['ja','en']){
    const model=C.sampleTool(C.createToolState());
    const [active,other]=diagram(model,lang).parts('disc-number');
    assert.equal(active.attrs.fill,diagram(model,lang,{selected:1}).parts('disc-number')[0].attrs.fill);
    assert.ok(+active.attrs['stroke-width']>+other.attrs['stroke-width']);
    assert.equal(active.attrs['data-status'],'idle');
    assert.match(other.parent.attrs['aria-label'],lang==='ja'?/2番.*を選ぶ/:/Select disc 2/);
  }
});

test('a half cut and a full cut receive identical provisional marks until the model opens',()=>{
  const state=C.createToolState('trap');
  state.tension=true;
  state.tried=true;
  const base=C.sampleTool(state);
  state.depths=base.discs.map(d=>d.step+Number(d.grooves.half));
  const blocked=C.sampleTool(state);
  assert.ok(blocked.blocked && blocked.alignedCount<C.COUNT);
  const before=diagram(blocked,'ja');
  assert.equal(before.parts('candidate-dashes').length,C.COUNT);
  const candidates=before.parts('disc-number');
  assert.ok(candidates.every(e=>e.attrs['data-status']==='candidate' && e.parent.attrs['aria-label'].includes('未確認')));
  assert.equal(new Set(candidates.map(e=>e.attrs.fill)).size,1);
  state.depths=base.discs.map(d=>d.step);
  const open=C.sampleTool(state);
  assert.ok(open.open);
  const after=diagram(open,'ja');
  assert.equal(after.parts('candidate-dashes').length,0);
  const key=new Element('svg');
  D.renderStack(key,{lang:'ja',selected:0,angle:0,key:C.KEYS.B,insertion:1,bar:true});
  const green=key.parts('disc-number')[0].attrs.fill;
  assert.notEqual(candidates[0].attrs.fill,green);
  assert.ok(after.parts('disc-number').every(e=>e.attrs.fill===green && e.attrs['data-status']==='confirmed'));
  assert.match(key.parts('disc-number')[0].parent.attrs['aria-label'],/正面から見る/);
});

test('the reference stays neutral and the comparison uses the chosen disc color',()=>{
  const model=C.sampleTool(C.createToolState('trap'));
  const stack=diagram(model,'en');
  const reference=new Set(), selected=new Set();
  for(const disc of model.discs){
    const svg=new Element('svg');
    D.renderCuts(svg,disc,'en');
    const [sample,current]=svg.all().filter(e=>e.tag==='path');
    reference.add(sample.attrs.fill);
    selected.add(current.attrs.fill);
    assert.notEqual(sample.attrs.fill,current.attrs.fill);
    assert.equal(current.attrs.fill,stack.parts('disc-number')[disc.index-1].attrs.fill);
  }
  assert.equal(reference.size,1);
  assert.equal(selected.size,2);
});

test('with traps, no green alignment marks appear until the first turn reveals the half cuts',()=>{
  const state=C.createToolState('trap');
  state.tension=true;
  const base=C.sampleTool(state);
  state.depths=base.discs.map(d=>d.step+Number(d.grooves.half));
  const ready=C.sampleTool(state);
  assert.equal(ready.alignedCount,7);
  for(const lang of ['ja','en']){
    const before=diagram(ready,lang,{confirmed:false,revealed:false});
    // The gaps stay true to the model: seven full cuts and two half cuts.
    assert.equal(before.parts('disc-cut').length,7);
    assert.equal(before.parts('shallow-cut').length,2);
    assert.equal(before.parts('aligned-mark').length,0);
    const after=diagram(ready,lang,{confirmed:false,revealed:true});
    assert.equal(after.parts('aligned-mark').length,14);
  }
  // Without traps nothing is hidden.
  const plain=C.createToolState('all');
  plain.tension=true;
  plain.depths=base.discs.map(d=>d.step);
  assert.equal(diagram(C.sampleTool(plain),'ja',{confirmed:false,revealed:false}).parts('aligned-mark').length,18);
});
