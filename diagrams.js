(function (root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const C = Object.freeze({
    bg: 'var(--diagram-bg, #ffffff)', text: 'var(--diagram-text, #172e36)',
    muted: 'var(--diagram-muted, #4b6169)', housing: 'var(--diagram-housing, #dce5e9)',
    plug: 'var(--diagram-plug, #f2f6f7)', chamber: 'var(--diagram-chamber, #ffffff)',
    stroke: 'var(--diagram-stroke, #637b86)',
    left: '#4788c2', leftEdge: '#245578', right: '#e49a4b', rightEdge: '#81501d',
    key: '#e6be5b', keyEdge: '#6f5010', keyPale: '#e9d8a6', hatch: '#8a9ba3', spring: '#6b7a82',
    // The spacers between the discs, and the rods (the pivot rod, the backup pin).
    spacer: '#b9c9d1', spacerEdge: '#6f8791', rod: '#5b6b73',
    // The locking bar: teal, unlike the purple dashes of the shear line.
    bar: '#13928c', barEdge: '#0a4f4c',
    shear: '#7753a3', good: '#087767', selected: '#075f76', blocked: '#a94025'
  });
  // The two views stacked: the side view (a section at the bar: the discs,
  // the bar below them) on top, the view from the bar side (the key and the
  // lower arms of the discs, seen from below with the bar taken off) below.
  // Both use the same x for each disc. Narrow layouts show the lock and the
  // tip of the key; wide ones the whole key as well.
  // Both windows leave a margin right of the lock (which ends at x 1064), so
  // the frames never reach the edge of the drawing.
  const STACK_VIEW = Object.freeze({ crop: '450 0 640 664', full: '20 0 1070 664' });
  const STACK = Object.freeze({
    x0: 560, sx: 3.6, end: 1064,
    side: Object.freeze({
      title: 32, housing: [52, 284], plug: [58, 262],
      // The line of the key (the middle of the plug): one unit of the front
      // view is (guide - plug[0]) / PLUG_RADIUS here. The width of a disc,
      // of a spacer, and the thickness of the key, in px.
      guide: 160, stripW: 20, spacerW: 8, keyThick: 6.375
    }),
    // The row of numbers between the two views: each circle has a ring in
    // the color of its side, and the side (左・右) written under it.
    numberY: 312, ring: 20, sideLabel: 366,
    // From the bar side: one model unit across the key is unit px.
    // The title sits between the side labels of the row of numbers and the
    // frame: the boxes of the text (up to 1.11 em above the baseline and
    // 0.49 em below it in the browsers) must not touch either.
    top: Object.freeze({ title: 406, housing: [420, 656], plug: [428, 644], keyY: 536, unit: 10, discW: 14 }),
    // Each disc is chosen by its whole column, from the top of the side view
    // to the bottom of the view from the bar side.
    hit: Object.freeze([52, 656])
  });
  const LABEL = 22;
  // The key and tool views use the same full-width projection. Leave
  // space for the handle by showing the entire drawing, including on phones.
  const TOOL_SIDE_SCALE = 1;
  const strip = Object.freeze({top:294, height:116, width:44, numberY:338, sideY:392});
  // How many coils a bar spring is drawn with (when seen straight on), and
  // half its width in px. The two springs stand at the ends of the bar,
  // before the first disc and after the last, where nothing else is drawn
  // between the key and the bar: SPRING_END units along the key out from
  // the disc at each end, which leaves them inside the span of the bar and
  // clear of the strip of the disc in the side view.
  const SPRING_COILS = 6, SPRING_HALF = 6, SPRING_END = 5.5;
  // The drag hint left of the lock: its row (y), where the label starts, and
  // where the arrow ends (at least 20 left of the frame at x 560).
  const HINT = Object.freeze({ x: 458, y: 452, end: 540 });
  let titleSequence = 0;

  function core() { return root.RotaryCore; }
  function n(value) { return Number(value.toFixed(3)) + 0; }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, Number(value) || 0)); }
  function el(parent, tag, attrs, content) {
    const node = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, String(attrs[key])); });
    if (content !== undefined) node.textContent = content;
    parent.appendChild(node);
    return node;
  }
  function text(parent, x, y, content, extra) {
    return el(parent, 'text', Object.assign({ x: n(x), y: n(y), fill: C.text, 'font-size': 18 }, extra), content);
  }
  function line(parent, x1, y1, x2, y2, extra) {
    return el(parent, 'line', Object.assign({ x1: n(x1), y1: n(y1), x2: n(x2), y2: n(y2), stroke: C.stroke, 'stroke-width': 2 }, extra));
  }
  const polar = function (r, deg) { const a = deg * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; };
  function points(list) { return list.map(function (p) { return n(p[0]) + ',' + n(p[1]); }).join(' '); }
  function reset(svg, width, height, title, description, preserved) {
    // preserved: a node kept in place (and so keeping its listeners, pointer
    // capture, and keyboard focus).
    if (preserved) Array.from(svg.childNodes).forEach(function (node) { if (node !== preserved) node.remove(); });
    else svg.replaceChildren();
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('role', 'img');
    svg.setAttribute('font-family', "Meiryo, 'Yu Gothic', sans-serif");
    const titleId = 'rotary-diagram-title-' + (++titleSequence);
    svg.setAttribute('aria-labelledby', titleId);
    el(svg, 'title', { id: titleId }, title);
    if (description) el(svg, 'desc', {}, description);
    el(svg, 'rect', { width: width, height: height, fill: C.bg });
  }
  // Diagonal lines that mark a groove in the housing.
  function hatch(svg, id) {
    const defs = el(svg, 'defs', {});
    const pattern = el(defs, 'pattern', { id: id, patternUnits: 'userSpaceOnUse', width: 9, height: 9 });
    el(pattern, 'rect', { width: 9, height: 9, fill: C.chamber });
    el(pattern, 'path', { d: 'M -1 10 L 10 -1 M -1 1 L 1 -1 M 8 10 L 10 8', stroke: C.hatch, 'stroke-width': 1.4 });
    return 'url(#' + id + ')';
  }
  function crossBadge(parent, x, y, radius, part) {
    const badge = el(parent, 'g', { 'data-part': part, 'aria-hidden': 'true' });
    const arm = radius * .45;
    el(badge, 'circle', { cx: n(x), cy: n(y), r: radius, fill: C.blocked, stroke: '#ffffff', 'stroke-width': 1.5 });
    line(badge, x - arm, y - arm, x + arm, y + arm, { stroke: '#ffffff', 'stroke-width': 2.4, 'stroke-linecap': 'round' });
    line(badge, x - arm, y + arm, x + arm, y - arm, { stroke: '#ffffff', 'stroke-width': 2.4, 'stroke-linecap': 'round' });
    return badge;
  }
  function sideColors(side) { return side === 'L' ? [C.left, C.leftEdge] : [C.right, C.rightEdge]; }
  function model(state) {
    if (state.model) return { sample: state.model, insertion: 0, bar: state.model.bar, tool: true, wrenchVisible: state.wrenchVisible !== false };
    const c = core();
    const insertion = clamp(state.insertion, 0, 1);
    const key = c.validateKey(state.key || c.KEYS.B);
    const bar = state.bar !== false;
    return { key: key, insertion: insertion, bar: bar, sample: c.sample(key, insertion, { bar: bar, lock: state.lock, dummy: state.dummy === true }) };
  }
  // How far the bar has gone into the cuts (0 to 1). It goes in only when
  // every cut is over it, while the first BAR_WEDGE degrees of the turn press
  // it inward along the slopes of the groove.
  // The same function of the angle of the plug in both drawings (core).
  // With a key that does not fit, the plug never turns past the angle where
  // the bar meets the lower edge of a disc (core stopAngle), so the same
  // function holds.
  function barDrop(m, angle) {
    return m.bar && (m.tool || m.insertion === 1) ? core().barDrop(angle) : 0;
  }
  // The swing of a disc from its far end (no key): its pose less the pose
  // at REST, in degrees, counterclockwise seen from the key side.
  function swingOf(disc) { return disc.pose - core().poseAngle(disc.side, core().REST); }
  function swingWords(swing, en) {
    const v = Math.round(swing);
    if (v === 0) return en ? 'Swing: 0°' : '振れ：0°';
    return en ? 'Swing: ' + Math.abs(v) + '° ' + (v < 0 ? 'clockwise' : 'counterclockwise') : '振れ：' + (v < 0 ? '時計回りに' : '反時計回りに') + Math.abs(v) + '°';
  }

  // A coil spring drawn as a zigzag between top and bottom (either order).
  function zigzag(parent, x, from, to, half, extra, count) {
    const pts = [[x, from]], turns = count || 8;
    for (let i = 1; i < turns; i += 1) pts.push([x + (i % 2 ? -half : half), from + (to - from) * i / turns]);
    pts.push([x, to]);
    return el(parent, 'polyline', Object.assign({ points: points(pts), fill: 'none', stroke: C.spring, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, extra || {}));
  }

  // The key seen from the bar side (from below, with the entrance on the
  // left): the right edge of the key is the upper side of the blade, the
  // left edge the lower side. A deeper cut (larger depth) takes the edge
  // further in. Every key in the tool (the view from the bar side, the
  // picture of the key you make, the small keys on the buttons) is drawn
  // here with the same shape, only scaled: x is the shoulder, center the
  // middle of the blade, scale the size of one unit along the key. In key
  // units the blade is KEY_HALF each side of the middle where uncut, and one
  // step of depth takes the edge KEY_STEP in (the key of the core, on the
  // scale of the view from the bar side).
  const SHOULDER = 1.35, NECK = .75;
  const KEY_HALF = root.RotaryCore.KEY.half * STACK.top.unit / STACK.sx, KEY_STEP = root.RotaryCore.KEY.step * STACK.top.unit / STACK.sx;
  function keyShape(parent, key, x, center, scale, options) {
    const sx = scale, half = KEY_HALF * scale, step = KEY_STEP * scale;
    const shape = options.existing || el(parent, 'g', { 'data-part': 'key-shape' });
    const part = function (tag, name, attributes) {
      const existing = shape.querySelector('[data-part="' + name + '"]');
      if (!existing) return el(shape, tag, Object.assign({ 'data-part': name }, attributes));
      Object.keys(attributes).forEach(function (k) { existing.setAttribute(k, String(attributes[k])); });
      return existing;
    };
    const c = core();
    const left = c.edgeProfile(key, 'left'), right = c.edgeProfile(key, 'right');
    const xAt = function (v) { return n(x + v * sx); };
    const top = function (d) { return n(center - (half - d * step)); };
    const bottom = function (d) { return n(center + (half - d * step)); };
    const upper = right.map(function (p, i) { return (i ? 'L ' : 'M ') + xAt(p.x) + ' ' + top(p.d); }).join(' ');
    const lower = left.slice().reverse().map(function (p) { return 'L ' + xAt(p.x) + ' ' + bottom(p.d); }).join(' ');
    const bowLeft = xAt(-62), bowRight = xAt(-12), bowHalf = 25 * sx, corner = 10 * sx;
    const outline = upper + ' L ' + xAt(c.TIP) + ' ' + bottom(c.REST) + ' ' + lower +
      ' L ' + xAt(0) + ' ' + n(center + half * SHOULDER) + ' L ' + xAt(-3) + ' ' + n(center + half * SHOULDER) +
      ' L ' + xAt(-3) + ' ' + n(center + half * NECK) + ' L ' + bowRight + ' ' + n(center + half * NECK) +
      ' L ' + bowRight + ' ' + n(center + bowHalf - corner) + ' Q ' + bowRight + ' ' + n(center + bowHalf) + ' ' + n(bowRight - corner) + ' ' + n(center + bowHalf) +
      ' L ' + n(bowLeft + corner) + ' ' + n(center + bowHalf) + ' Q ' + bowLeft + ' ' + n(center + bowHalf) + ' ' + bowLeft + ' ' + n(center + bowHalf - corner) +
      ' L ' + bowLeft + ' ' + n(center - bowHalf + corner) + ' Q ' + bowLeft + ' ' + n(center - bowHalf) + ' ' + n(bowLeft + corner) + ' ' + n(center - bowHalf) +
      ' L ' + n(bowRight - corner) + ' ' + n(center - bowHalf) + ' Q ' + bowRight + ' ' + n(center - bowHalf) + ' ' + bowRight + ' ' + n(center - bowHalf + corner) +
      ' L ' + bowRight + ' ' + n(center - half * NECK) + ' L ' + xAt(-3) + ' ' + n(center - half * NECK) +
      ' L ' + xAt(-3) + ' ' + n(center - half * SHOULDER) + ' L ' + xAt(0) + ' ' + n(center - half * SHOULDER) + ' Z';
    const blade = { d: outline, fill: C.key, stroke: C.keyEdge, 'stroke-width': options.small ? 1.1 : 2, 'stroke-linejoin': 'round', 'data-tip-x': xAt(c.TIP), 'data-origin-x': n(x), 'data-center-y': n(center), 'data-scale': n(scale) };
    // Under the discs the key is drawn pale, so that the arms over it stand out.
    if (options.pale) blade['fill-opacity'] = .55;
    part('path', 'key-blade', blade);
    part('circle', 'key-bow-hole', { cx: xAt(-48), cy: n(center), r: n(7 * sx), fill: C.bg, stroke: C.keyEdge, 'stroke-width': options.small ? .8 : 1.5 });
    if (options.draggable) {
      shape.setAttribute('class', 'key-drag-target');
      shape.setAttribute('data-key-drag', 'true');
      shape.setAttribute('data-key-interactive', String(Boolean(options.interactive)));
      shape.setAttribute('aria-disabled', String(!options.interactive));
      // The blade alone is thinner than a finger on a narrow screen: this
      // band covers the blade and a little above and below it.
      part('rect', 'key-hit-band', { x: xAt(-3), y: n(center - half - 14), width: n((c.TIP + 3) * sx), height: n(2 * half + 28), fill: 'transparent', 'pointer-events': 'all', 'data-key-drag': 'true', 'aria-hidden': 'true' });
    }
    return shape;
  }

  // The key seen edge-on in the side view: a thin strip (its thickness) at
  // the middle of the plug, with the head seen edge-on.
  function keyEdgeOn(parent, x, y, sx, thick, interactive) {
    const c = core();
    const g = el(parent, 'g', { 'data-part': 'key-edge-on', class: 'key-drag-target', 'data-key-drag': 'true', 'data-key-interactive': String(Boolean(interactive)), 'aria-hidden': 'true' });
    el(g, 'rect', { x: n(x - 62 * sx), y: n(y - thick * 1.6), width: n(50 * sx), height: n(thick * 3.2), rx: 3, fill: C.key, stroke: C.keyEdge, 'stroke-width': 1.4 });
    el(g, 'rect', { x: n(x - 12 * sx), y: n(y - thick), width: n((c.TIP + 12) * sx), height: n(thick * 2), fill: C.key, stroke: C.keyEdge, 'stroke-width': 1.4, 'data-part': 'key-thin' });
    el(g, 'rect', { x: n(x - 3 * sx), y: n(y - 18), width: n((c.TIP + 3) * sx), height: 36, fill: 'transparent', 'pointer-events': 'all', 'data-part': 'key-hit-thin' });
    return g;
  }

  // The two stacked views of the nine discs, with the same x for each disc.
  // Upper: seen from the side, cut at the bar (the plane through the middle
  // of the plug). The heads of the discs hang on the pivot rod at the top;
  // their lower arms end just over the locking bar, which lies along the
  // bottom of the plug, pressed outward by two coil springs; the cut of a
  // lined-up disc shows as a gap at the lower end of its arm. Lower: seen
  // from the bar side, from below with the bar taken off. The flat key lies
  // across the view; its right edge is the upper side of the blade, its left
  // edge the lower side. The lower arm of each disc lies across the key,
  // and its cut is a notch in the arm.
  // The side and front views share one cue, separate from the physical
  // parts of the model. Never put the cue inside the magnified <use>.
  function drawCue(svg, cue, en, column, side, compact, angle=0, above=false, focusLock=false) {
    const {action,index}=cue, num=index+1, front=column===undefined;
    const g=el(svg,'g',{'data-part':'tool-hint','data-action':action,'data-index':index,
      'pointer-events':'none','aria-hidden':'true'});
    const color='#ad155f';
    const words={
      tension:en?'Start':'レンチ', push:en?'Push':'押す', next:en?'Next':'選ぶ', turn:en?'Turn':'回す',
      restart:en?'Reset':'再開', compare:en?'Check':'比較', open:en?'Open':'開いた'
    };
    const point=(d)=>{
      shine(g,d,'#fff',11);
      shine(g,d,color,6);
    };
    const x=front?79:focusLock?422:110, y=front?614:610;
    const numbered=['push','next','restart','compare'].includes(action);
    const large=compact && !front && !focusLock;
    const w=focusLock?122:large?142:90, h=focusLock?82:large?92:66;
    el(g,'rect',{x:x-w/2,y:y-h/2,width:w,height:h,rx:12,fill:color,stroke:'#fff','stroke-width':3});
    const font={'text-anchor':'middle','font-size':focusLock?30:large?40:25,'font-weight':700,fill:'#fff'};
    if(numbered)text(g,x,y-5,en?'#'+num:num+'番',font);
    text(g,x,y+(focusLock?(numbered?29:11):large?(numbered?38:14):(numbered?23:9)),words[action],font);
    if(front){
      if(cue.cut) {
        const cut=cue.cut==='half' ? (en?'Half':'半分') : cue.cut==='B?' ? 'B?' : cue.cut+(en?'':'溝');
        el(g,'rect',{x:352,y:609,width:105,height:50,rx:10,fill:'#fff',stroke:ink,'stroke-width':2});
        text(g,404,644,cut,{...font,fill:ink,'data-part':'current-cut'});
      }
      if(action==='turn'||action==='tension')point('M201 207Q210 173 241 171M227 160L241 171L230 185');
      if(action==='compare'||action==='open')point('M136 606H192M176 590L192 606L176 622');
      if(action==='push'){
        const dir=-core().sign(side);
        const arrow=el(g,'g',{'data-part':'pick-direction',transform:`rotate(${n(angle)} ${FACE.cx} ${FACE.cy})`});
        const x=FACE.cx+dir*43, y=FACE.cy-32;
        const path=`M${FACE.cx} ${y}H${x}M${x-13*dir} ${y-12}L${x} ${y}L${x-13*dir} ${y+12}`;
        shine(arrow,path,'#fff',10);
        shine(arrow,path,color,5);
      }
      return;
    }
    if(numbered){
      // Keep the number and the left/right legend legible.
      if(above)el(g,'rect',{x:column-20,y:62,width:40,height:196,rx:10,fill:color,'fill-opacity':.07,stroke:color,'stroke-width':3});
      el(g,'rect',{x:column-20,y:429,width:40,height:214,rx:10,fill:color,'fill-opacity':.07,stroke:color,'stroke-width':4});
      // Keep the blue selection frame visible while the hint points to this disc.
      if (action==='next') el(g,'rect',{x:n(column-strip.width/2),y:strip.top,width:strip.width,height:strip.height,rx:7,fill:'none',stroke:color,'stroke-width':3});
      else el(g,'rect',{x:column-8,y:strip.top+strip.height+6,width:16,height:5,rx:2,fill:color});
    }
    if(action==='push'){
      const dir=core().sign(side)*(above?-1:1), y=above?STACK.side.guide+dir*87:STACK.top.keyY+dir*93;
      point(`M${column} ${y-dir*32}V${y}M${n(column-11)} ${y-dir*12}L${column} ${y}L${n(column+11)} ${y-dir*12}`);
    }
    if(action==='tension'||action==='turn')point(above?'M457 261V220M443 234L457 220L471 234':'M523 285V246M507 262L523 246L539 262');
  }

  // Intersect each disc with the plane through the key slot. The entrance
  // stays on the left in both drawings, so the two vertical axes are opposite.
  function upperSection(svg,m,selected,marked,X,spacerX,en,compact) {
    const c=core(), S=STACK, A=S.side, unit=S.top.unit;
    const section=el(svg,'g',{'data-part':'tool-above','pointer-events':'none'});
    el(section,'rect',{x:S.x0,y:52,width:S.end-S.x0,height:224,rx:12,fill:C.housing,stroke:C.stroke,'stroke-width':2,'data-part':'housing-above'});
    el(section,'rect',{x:S.x0,y:58,width:S.end-S.x0-6,height:205,fill:C.plug,stroke:C.stroke,'stroke-width':1.4,'data-part':'plug-above'});
    for(let i=0;i<c.COUNT-1;i++){
      for(const y of [60,210])el(section,'rect',{x:n(spacerX(i)),y,width:A.spacerW,height:51,fill:C.spacer,stroke:C.spacerEdge,'stroke-width':.8});
    }
    m.sample.discs.forEach((disc,i)=>{
      const x=X(disc.x), colors=sideColors(disc.side);
      const outline=c.discPose(disc.side,disc.step,disc.depth).points;
      const crossings=[];
      outline.forEach(([x0,y0],j)=>{
        const [x1,y1]=outline[(j+1)%outline.length];
        if((y0>0)!==(y1>0)) crossings.push(A.guide+unit*(x0-y0*(x1-x0)/(y1-y0)));
      });
      const y=Math.min(...crossings);
      const group=el(section,'g',{'data-disc':i+1,'data-side':disc.side,'data-aligned':String(disc.aligned)});
      if(marked && i===selected)el(group,'rect',{x:n(x-20),y:62,width:40,height:196,rx:7,fill:'none',stroke:C.selected,'stroke-width':2.6,'stroke-dasharray':'6 4','data-part':'disc-frame'});
      el(group,'rect',{x:n(x-A.stripW/2),y:n(y),width:A.stripW,height:n(Math.max(...crossings)-y),rx:3,
        fill:colors[0],stroke:colors[1],'stroke-width':1.8,'data-part':'disc-above'});
    });
    const label={'font-weight':700,'font-size':compact?30:25,'text-anchor':'end'};
    text(section,545,90,en?'↑L':'↑左',{...label,fill:C.leftEdge});
    text(section,545,253,en?'↓R':'↓右',{...label,fill:C.rightEdge});
  }

  function renderStack(svg, state) {
    const c = core(), S = STACK, A = STACK.side, B = STACK.top;
    const m = model(state), en = state.lang === 'en';
    const above = m.tool && state.topView===true;
    const focusLock = m.tool && state.compactStack && typeof state.topView==='boolean';
    const angle = clamp(state.angle, 0, c.TURN);
    const previousKey = svg.querySelector('[data-part="key-shape"]');
    const selected = Math.round(clamp(state.selected, 0, c.COUNT - 1));
    const marked = state.markSelected !== false;
    const X = function (x) { return S.x0 + x * S.sx; };
    reset(svg, 1070, 664,
      above ? (en?'Nine discs from above and below':'真上と真下から見た9枚のディスク') : en ? 'Nine discs from the side and below' : '9枚のディスクを真横と下から見た図',
      above ? (en?'The entrance is on the left. Move the hook in the upper drawing. Check the cuts from below.':'左が入口です。真上の図でピックを動かし、真下の図で切り欠きを確認します。') :
      m.tool ? (en ? 'The side view shows which disc is selected. In the view from below, the pick tip moves down for a left disc and up for a right disc.' : '真横の図でディスクの番号がわかります。下から見ると、ピックの先端は左のディスクでは下、右のディスクでは上へ動きます。') :
      !m.bar ? (en ? 'The bar is removed. Disc 1 is at the entrance. The key and discs are shown before rotation. See the front view for rotation.' : 'バーを外した断面です。入口が1番です。鍵と板は回す前の姿勢で描き、回転は正面図で示します。') : en ? 'Upper drawing, from the side, cut at the bar: the discs hang from the pivot rod at the top, and the locking bar lies along the bottom of the plug under their lower arms. The cut of a disc that is lined up shows as a gap at the lower end of its arm; when all nine have the gap, the bar can go into them. Lower drawing, from the bar side (from below, the bar taken off): the flat key enters from the left. The upper side of the blade is the right edge of the key and the lower side its left edge. The lower arm of each disc lies across the key, with its cut as a notch; blue discs are pushed by the left edge, orange discs by the right edge.' :
        '上の図は真横から見た図で、バーの位置で切った断面です。ディスクは上の回転軸の棒に掛かり、下の腕の下にロッキングバーが内筒の底に沿って横たわります。そろったディスクの切り欠きは、腕の下端のすき間として見えます。9枚ともすき間があると、バーが切り欠きに入れます。下の図はバーの側から見た図で、バーを外して下から見上げています。平たい鍵が左から入ります。刃の上の縁が鍵の右の縁、下の縁が左の縁です。各ディスクの下の腕が鍵をまたぎ、切り欠きが腕のくぼみとして見えます。青のディスクは左の縁に、橙のディスクは右の縁に押されます。', previousKey);
    svg.setAttribute('role', 'group');
    const cropped = !m.tool && state.crop !== false;
    const compact = m.tool && state.compactStack;
    svg.setAttribute('viewBox', focusLock ? '350 0 740 664' : cropped ? STACK_VIEW.crop : STACK_VIEW.full);
    svg.setAttribute('data-window', focusLock ? 'above-crop' : cropped ? 'crop' : 'full');
    const background = svg.querySelector(':scope > rect');
    background.setAttribute('x', '-170'); background.setAttribute('width', '1250');
    svg.setAttribute('data-key-scale-x', S.sx);
    // Everything drawn from here until the key goes under the key (moved
    // there afterwards, so that the key itself is never moved and keeps its
    // focus and pointer capture).
    const add = function (node) { return node; };
    const translation = c.TIP * (m.insertion - 1);
    const keyX = X(translation);
    const interactive = state.keyInteractive !== false && angle === 0;
    const left = focusLock ? 363 : cropped ? 462 : 40;
    // Narrow screens show the drawing small: larger text there.
    const big = cropped || m.tool, numberR = big ? 19 : 17;
    const title = { 'font-size': focusLock ? 30 : compact ? 40 : big ? 24 : 18, 'font-weight': 700, fill: C.muted, 'pointer-events': 'none' };
    if(!m.tool) text(svg, X(m.sample.discs[0].x)-34, S.numberY+8, en?'Entry':'入口', {
      'text-anchor':'end','font-size':big?26:20,'font-weight':700,fill:C.text,
      'pointer-events':'none','data-part':'key-entry'
    });
    // The columns cover both projections and the strip in between. They lie
    // under everything else, so a touch on the key still moves the key.
    // Until the model confirms all nine, a true cut and a half cut
    // produce the same cue. Keep the selected frame independent of it.
    const tentative = m.tool && !state.confirmed && !m.sample.open &&
      m.sample.discs.some(d => d.grooves.half);
    // Before the first turn with traps, the drawings stay true to the model
    // but leave out the marks that would tell a half cut from a full cut.
    const hideAnswers = tentative && !state.revealed;
    m.sample.discs.forEach(function (disc, i) {
      const x = X(disc.x);
      const blocked = Boolean(state.showBlockers) && m.bar && !disc.aligned;
      const feelsSet = disc.aligned || disc.under === 'half';
      const candidate = tentative && feelsSet;
      const confirmed = !tentative && disc.aligned;
      const note = candidate ? (en ? ' (some play, unconfirmed)' : '（手応えあり、未確認）') :
        confirmed ? (en ? ' (lined up)' : '（そろっている）') : blocked ? (en ? ' (holding up the bar)' : '（バーを受け止めている）') : '';
      const discName = en ? 'disc ' + (i + 1) + ' (' + (disc.side === 'L' ? 'left' : 'right') + ')' :
        (i + 1) + '番のディスク（' + (disc.side === 'L' ? '左' : '右') + '）';
      const action = m.tool ? (en ? 'Select ' + discName : discName + 'を選ぶ') :
        (en ? 'View ' + discName + ' from the front' : discName + 'を正面から見る');
      const target = add(el(svg, 'g', {
        'data-disc-select': i, role: 'button', tabindex: 0, 'aria-pressed': String(i === selected),
        'aria-label': action + note, class: 'disc-select-target'
      }));
      const lowerY = m.tool ? A.housing[1] : S.hit[0];
      const hit = { fill: 'transparent', 'pointer-events': 'all', 'aria-hidden': 'true' };
      el(target, 'rect', { ...hit, x: n(x - 25), y: lowerY, width: 50, height: S.hit[1] - lowerY, 'data-part': 'disc-column' });
      if (m.tool) {
        const pitch = (c.POSITIONS[1] - c.POSITIONS[0]) * S.sx;
        el(target, 'rect', { ...hit, x: n(x - pitch / 2), y: S.hit[0], width: n(pitch), height: lowerY - S.hit[0], 'data-part': 'disc-side-column' });
        const column=n(x), active=marked && selected===i;
        const [color,edge]=sideColors(disc.side);
        const base={x:n(column-strip.width/2),y:strip.top,width:strip.width,height:strip.height,rx:7};
        const label={'text-anchor':'middle','font-size':compact?40:25,'font-weight':700,'pointer-events':'none'};
        el(target,'rect',{...base,fill:confirmed?C.good:candidate?'#fff1cc':color,'fill-opacity':confirmed||candidate?1:.1,
          stroke:active?'#005eae':candidate?C.keyEdge:color,'stroke-width':active?5:1.5,
          'data-part':'disc-number','data-side':disc.side,'data-status':confirmed?'confirmed':candidate?'candidate':'idle'});
        if(candidate) line(target,column-17,349,column+17,349,{stroke:C.keyEdge,'stroke-width':5,
          'stroke-dasharray':'8 5','pointer-events':'none','data-part':'candidate-dashes'});
        text(target,column,strip.numberY,String(i+1),{...label,'font-size':compact?40:28,fill:confirmed?'#fff':C.text,'data-part':'slot-number'});
        text(target,column,strip.sideY,disc.side==='L'?(en?'L':'左'):(en?'R':'右'),{...label,fill:confirmed?'#fff':edge,'data-part':'side-label','data-side':disc.side});
        return;
      }
      const sideColor = sideColors(disc.side);
      el(target, 'circle', { cx: n(x), cy: S.numberY, r: big ? S.ring + 2 : S.ring, fill: 'none', stroke: sideColor[0], 'stroke-width': 3.5, 'data-part': 'side-ring', 'data-side': disc.side });
      el(target, 'circle', { cx: n(x), cy: S.numberY, r: numberR, fill: feelsSet ? C.good : C.bg, stroke: blocked ? C.blocked : feelsSet ? C.good : C.selected, 'stroke-width': blocked ? 3.5 : i === selected && marked ? 3 : 1.4, 'data-part': 'disc-number' });
      text(target, x, S.numberY + (big ? 9 : 8), String(i + 1), { 'text-anchor': 'middle', 'font-size': big ? 27 : LABEL, 'font-weight': 700, fill: feelsSet ? '#ffffff' : blocked ? C.blocked : C.text, 'pointer-events': 'none' });
      text(target, x, S.sideLabel, disc.side === 'L' ? (en ? 'L' : '左') : (en ? 'R' : '右'), { 'text-anchor': 'middle', 'font-size': big ? 25 : 18, 'font-weight': 700, fill: sideColor[1], 'pointer-events': 'none', 'data-part': 'side-label', 'data-side': disc.side });
    });
    // ---- Upper: from the side, a section at the bar. Page y = guide - (model y) x sideScale.
    const sideScale = (A.guide - A.plug[0]) / c.PLUG_RADIUS, barSize = c.BAR_SIZE;
    const Y = function (y) { return A.guide - y * sideScale; };
    const spanX = X(4), spanW = (c.TIP - 8) * S.sx;
    const sideTitle = above ? (focusLock ? en?'Top view':'真上・操作' : en?'Move the pick · View from above':'操作　真上の図（水平断面）') :
      focusLock ? (en?'Side view':'真横・断面') : m.tool ? (en ? 'Side section' : '真横から見た図（断面）') :
      m.bar ? (en ? 'Side section at the bar' : '真横から見た図（バーの位置での断面）') :
        (en ? 'Side section (bar removed)' : '真横から見た図（バーなし）');
    add(text(svg, left, compact ? 46 : A.title, sideTitle, Object.assign({ 'data-part': 'title-side' }, title)));
    const spacerX = function (i) { return X(c.POSITIONS[i] + 7) - A.spacerW / 2; };
    if (m.tool && marked) {
      const x = n(X(m.sample.discs[selected].x));
      const mark = el(svg, 'g', { 'data-part': 'side-index', 'pointer-events': 'none', 'aria-hidden': 'true' });
      line(mark, x, 42, x, A.plug[0], { stroke: C.selected, 'stroke-width': 4 });
      el(mark, 'circle', { cx: x, cy: 26, r: compact?24:20, fill: C.selected });
      text(mark, x, compact?40:35, String(selected + 1), { 'text-anchor': 'middle', 'font-size': compact?40:27, 'font-weight': 700, fill: '#fff' });
    }
    if(above) upperSection(svg,m,selected,marked,X,spacerX,en,focusLock);
    else {
      const side = m.tool ? el(svg, 'g', {'data-part': 'tool-section'}) : svg;
      add(el(side, 'rect', { x: S.x0, y: A.housing[0], width: S.end - S.x0, height: A.housing[1] - A.housing[0], rx: 12, fill: C.housing, stroke: C.stroke, 'stroke-width': 2, 'pointer-events': 'none', 'data-part': 'housing-side' }));
      add(el(side, 'rect', { x: S.x0, y: A.plug[0], width: S.end - S.x0 - 6, height: A.plug[1] - A.plug[0], fill: C.plug, stroke: C.stroke, 'stroke-width': 1.4, 'pointer-events': 'none', 'data-part': 'plug-side' }));
      // The groove of the housing below the plug, from the shear line out to the apex of the V.
      if (m.bar) add(el(side, 'rect', { x: n(spanX), y: n(Y(-c.PLUG_RADIUS)), width: n(spanW), height: n((c.BAR_TIP + .2) * sideScale), fill: hatch(svg, 'groove-hatch-side-' + titleSequence), stroke: C.hatch, 'stroke-width': 1, 'pointer-events': 'none', 'data-part': 'bar-groove-side' }));
      else add(text(side, X(6), Y(-9) + 18, en ? 'No locking bar' : 'ロッキングバーなし', { 'font-size': LABEL, fill: C.muted, 'pointer-events': 'none', 'data-part': 'no-bar-side' }));
      // The spacers between the discs: from the top of the plug down to the
      // slot of the bar (the section is at the bar).
      for (let i = 0; i < c.COUNT - 1; i += 1) add(el(side, 'rect', { x: n(spacerX(i)), y: n(Y(c.DISC.spacer.radius)), width: A.spacerW, height: n(Y(-c.DISC_BOTTOM) - Y(c.DISC.spacer.radius)), fill: C.spacer, stroke: C.spacerEdge, 'stroke-width': .8, 'pointer-events': 'none', 'data-part': 'spacer-side' }));
      // The pivot rod through the heads of the discs (the rods of the left and
      // the right discs are at the same height, so one line), and the backup
      // pin under the key.
      add(line(side, spanX, Y(c.DISC.pivot[1]), spanX + spanW, Y(c.DISC.pivot[1]), { stroke: C.rod, 'stroke-width': n(2 * c.DISC.rod * sideScale), 'stroke-linecap': 'round', 'pointer-events': 'none', 'data-part': 'rod-side' }));
      // The end of each tumbler spring: from the top of the head to the wall of the plug.
      m.sample.discs.forEach(function (disc) {
        const x = X(disc.x);
        add(line(side, x - 6, Y(c.DISC.section.head[1]), x - 11, Y(c.DISC.section.head[1]) - 13, { stroke: C.spring, 'stroke-width': 1.6, 'stroke-linecap': 'round', 'pointer-events': 'none', 'data-part': 'tumbler-spring-side' }));
      });
      add(el(side, 'rect', { x: n(spanX), y: n(Y(c.DISC.pin.at[1] + c.DISC.pin.r)), width: n(spanW), height: n(2 * c.DISC.pin.r * sideScale), rx: 3, fill: C.rod, opacity: .85, 'pointer-events': 'none', 'data-part': 'pin-side' }));
      if (!m.tool) add(keyEdgeOn(svg, keyX, A.guide, S.sx, A.keyThick, interactive));
      const w = A.stripW / 2;
      const headTop = Y(c.DISC.section.head[1]), headBottom = Y(c.DISC.section.head[0]), armTop = Y(c.DISC.section.arm[1]), armBottom = Y(c.DISC.section.arm[0]);
      const cutTop = Y(-(c.DISC_BOTTOM - c.CUT_DEPTH));
      m.sample.discs.forEach(function (disc, i) {
        const x = X(disc.x), colors = sideColors(disc.side);
        const blocked = Boolean(state.showBlockers) && m.bar && !disc.aligned;
        const group = add(el(side, 'g', { 'data-disc': i + 1, 'data-side': disc.side, 'data-offset': n(disc.offset), 'data-aligned': String(disc.aligned), 'data-blocked': String(blocked), 'pointer-events': 'none' }));
        // The frame of the chosen disc ends a little above the lower end of
        // the arm, so that it never lies on the bar (whose inner face rises
        // to the lower edges of the discs when a key that does not fit is tried).
        if (marked && i === selected) el(group, 'rect', { x: x - 20, y: n(headTop - 9), width: 40, height: n(armBottom - 2 - (headTop - 9)), rx: 7, fill: 'none', stroke: C.selected, 'stroke-width': 2, 'stroke-dasharray': '4 4', 'data-part': 'disc-frame' });
        // The head (on the rod) and the lower arm (over the bar), cut at the bar.
        el(group, 'rect', { x: x - w, y: n(headTop), width: A.stripW, height: n(headBottom - headTop), rx: 2, fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'data-part': 'disc-head' });
        el(group, 'rect', { x: x - w, y: n(armTop), width: A.stripW, height: n(armBottom - armTop), rx: 2, fill: colors[0], stroke: colors[1], 'stroke-width': 1.6, 'data-part': 'disc-arm' });
        // The cut: a gap at the lower end of the arm, only when it is over the bar.
        if (m.tool && !disc.aligned && disc.room) {
          el(group, 'rect', { x: x - w, y: n(armBottom - disc.room * sideScale), width: A.stripW, height: n(disc.room * sideScale), fill: C.chamber, 'data-part': 'shallow-cut' });
        }
        if (disc.aligned) el(group, 'rect', { x: x - w, y: n(cutTop), width: A.stripW, height: n(armBottom - cutTop), fill: C.chamber, 'data-part': 'disc-cut' });
        if (disc.aligned && !hideAnswers) [-1, 1].forEach(function (s) { line(group, x + s * (w + 2), cutTop - .6, x + s * (w + 2), armBottom + .3, { stroke: C.good, 'stroke-width': 3.5, 'data-part': 'aligned-mark' }); });
        // The mark of a disc that holds up the bar, beside the lower end of its arm, above the bar.
        if (blocked && state.lesson) {
          // The card reduces the entire section. Keep the cross on the
          // blocked arm, clear of its neighbours and the bar beneath.
          const mark = el(group,'g',{transform:'translate('+x+' '+(cutTop-13)+') scale(1.8)'});
          crossBadge(mark,0,0,9,'blocking-mark');
        } else if (blocked) crossBadge(group, x + w + 9, cutTop - 3, 9, 'blocking-mark');
      });
      // The line of the cuts, through the middle of the gaps.
      if (m.bar) add(line(side, spanX, Y(-(c.DISC_BOTTOM - c.CUT_DEPTH / 2)), spanX + spanW, Y(-(c.DISC_BOTTOM - c.CUT_DEPTH / 2)), { stroke: C.bar, 'stroke-width': 2, 'stroke-dasharray': '6 5', 'pointer-events': 'none', 'data-part': 'bar-line' }));
      if (m.bar) {
        // The bar turns with the plug: seen from the side, its middle is at the
        // height the front view gives (core barCenter), on the same scale as
        // the plug of this drawing. It goes up toward the discs while the plug
        // turns, and back down when it turns back.
        const drop = barDrop(m, angle), a = angle * Math.PI / 180, cos = Math.cos(a);
        const radius = c.BAR_REST_CENTER - drop * c.BAR_TRAVEL, height = radius * cos;
        const middle = A.guide + height * sideScale, size = barSize * sideScale;
        // The two springs between the seat and the bar, at the ends of the
        // bar (before disc 1 and after disc 9), where they hide no disc and
        // no spacer. Seen from the side they turn with the plug, like the bar.
        // Two separate things show on them. Pressed in by the bar (the first
        // BAR_WEDGE degrees), a spring is shorter with the same number of
        // coils, so its coils are closer. Turning away with the plug, it is
        // seen at a slant: shorter in the drawing with coils as far apart as
        // before (fewer of them show), and fainter, until it is gone at 90°.
        const seat = A.guide + c.SPRING_SEAT * cos * sideScale, face = A.guide + (radius - barSize / 2) * cos * sideScale;
        const length = radius - barSize / 2 - c.SPRING_SEAT, coils = Math.max(1, Math.round(SPRING_COILS * cos));
        const pitch = length / SPRING_COILS, fade = Math.max(0, Math.min(1, (cos - .05) / .95));
        if (fade > 0) [c.POSITIONS[0] - SPRING_END, c.POSITIONS[c.COUNT - 1] + SPRING_END].forEach(function (px) {
          const x = X(px), g = add(el(side, 'g', { 'data-part': 'bar-spring-side', 'data-length': n(length), 'data-pitch': n(pitch), 'data-coils': coils, opacity: n(fade), 'pointer-events': 'none' }));
          line(g, x - SPRING_HALF, seat, x + SPRING_HALF, seat, { stroke: C.spring, 'stroke-width': 3, 'stroke-linecap': 'round' });
          zigzag(g, x, face, seat, SPRING_HALF, { stroke: C.spring }, coils);
        });
        const bar = add(el(side, 'g', { 'data-part': 'bar-side', 'data-drop': n(drop), 'data-height': n(height), 'pointer-events': 'none' }));
        if (m.tool && m.sample.tilted && !m.sample.blocked) bar.setAttribute('transform', 'rotate(-0.7 810 ' + middle + ')');
        el(bar, 'rect', { x: n(spanX), y: n(middle - size / 2), width: n(spanW), height: n(size), rx: 4, fill: C.bar, stroke: C.barEdge, 'stroke-width': 1.6, opacity: angle > 0 ? .92 : 1 });
        // The name inside the bar (BAR_SIZE x sideScale = 32 px tall): larger on narrow screens, like the other texts.
        const barFont = big ? 24 : 17;
        // Preserve the label's aspect ratio. Near the end of a turn the
        // passing bar slides behind the shaft in this projection.
        if (!m.tool || m.sample.open || middle > A.guide + 32) {
          if(compact) {
            // On phones the bar is thinner than a readable text label.
            el(svg,'rect',{x:left,y:252,width:30,height:20,rx:3,fill:C.bar,stroke:C.barEdge,'stroke-width':2});
            text(svg,left+42,277,focusLock?(en?'Bar':'バー'):en?'Locking bar':'ロッキングバー',{...title,fill:C.barEdge,'data-part':'bar-name'});
          } else {
            text(bar, X(8), middle + barFont * .36, en ? 'Locking bar' : 'ロッキングバー', { 'font-size': barFont, 'font-weight': 700, fill: '#ffffff', 'data-part': 'bar-name' });
          }
        }
      }
    }
    // ---- Lower: from the bar side (from below, the bar taken off). Page y
    // = keyY - (model x) x unit: the right edge of the key is up on the page.
    const T = function (x) { return B.keyY - x * B.unit; };
    if(m.tool) {
      text(svg,left,strip.numberY,focusLock?(en?'No.':'番号'):en?'Disc number':'ディスクの番号',title);
      text(svg,left,strip.sideY,focusLock?(en?'Side':'左右'):en?'Disc side':'ディスクの種類',title);
      text(svg,555,strip.numberY,en?'Entry →':'入口 →',{...title,'text-anchor':'end','data-part':'tool-entry'});
      text(svg,left,448,focusLock?(en?'Below':'真下'):above?(en?'Check cuts · View from below':'確認　真下から見た図'):en?'View from below':'下から見た図',{...title,'data-part':'title-top'});
      text(svg,left,compact?490:484,focusLock?(en?'Bar off':'バーなし'):en?'Bar removed':'バーを外した状態',{...title,'font-weight':400});
      if(above){
        text(svg,left,545,focusLock?(en?'Bar':'バー'):en?'Bar position':'バーが入る位置',{...title,fill:C.barEdge});
        line(svg,focusLock?433:238,B.keyY,S.x0-5,B.keyY,{stroke:C.bar,'stroke-width':3,'stroke-dasharray':'8 5'});
      }
    } else add(text(svg, left, B.title, m.bar ? (en ? 'From the bar side (bar removed)' : 'バーの側から見た図（バーを外して下から）') : (en ? 'View from below' : '下から見た図'), Object.assign({ 'data-part': 'title-top' }, title)));
    const below=m.tool ? el(svg,'g',{'data-part':'tool-below'}) : svg;
    add(el(below, 'rect', { x: S.x0, y: B.housing[0], width: S.end - S.x0, height: B.housing[1] - B.housing[0], rx: 12, fill: C.housing, stroke: C.stroke, 'stroke-width': 2, 'pointer-events': 'none', 'data-part': 'housing-top' }));
    add(el(below, 'rect', { x: S.x0, y: B.plug[0], width: S.end - S.x0 - 6, height: B.plug[1] - B.plug[0], fill: C.plug, stroke: C.stroke, 'stroke-width': 1.4, 'pointer-events': 'none', 'data-part': 'plug-top' }));
    for (let i = 0; i < c.COUNT - 1; i += 1) add(el(below, 'rect', { x: n(spacerX(i)), y: B.plug[0] + 2, width: A.spacerW, height: B.plug[1] - B.plug[0] - 4, fill: C.spacer, opacity: .8, 'pointer-events': 'none', 'data-part': 'spacer-top' }));
    // Which side of the blade is which edge (the legend says it in full):
    // the right edge above the discs at the back of the lock, where the arm
    // of the last disc (a right disc) never reaches; the left edge below the
    // discs at the entrance, where the arm of the first disc (a left disc)
    // never reaches.
    // On the compact tool diagram both edge labels sit outside the housing.
    const edgeLabel = m.tool ? S.x0-15 : null;
    const edgeSize = focusLock ? 30 : m.tool ? (compact?40:25) : big ? 23 : 16;
    add(text(svg, edgeLabel ?? S.end-7, focusLock ? 448 : B.plug[0]+(compact?36:24), en?'↑R':'↑右', { 'font-size': edgeSize, 'font-weight': 700, fill: C.rightEdge, 'text-anchor': 'end', 'pointer-events': 'none', 'data-part': 'edge-name-right' }));
    add(text(svg, edgeLabel ?? S.x0+7, B.plug[1]-(compact?12:4), en?'↓L':'↓左', { 'font-size': edgeSize, 'font-weight': 700, fill: C.leftEdge, 'text-anchor': m.tool?'end':'start','pointer-events': 'none', 'data-part': 'edge-name-left' }));
    if (state.hint) {
      // The label, then the arrow, on one row well above the tip of the key
      // and left of the lock (HINT): clear of the key, the frame, and the title.
      const hint = add(el(svg, 'g', { 'data-part': 'drag-hint', 'aria-hidden': 'true', 'pointer-events': 'none' }));
      const words = en ? 'Drag' : '右へ', size = big ? 24 : 20, y = HINT.y;
      const width = en ? words.length * size * .6 : words.length * size;
      text(hint, HINT.x, y + size * .35, words, { 'font-size': size, fill: C.selected, 'font-weight': 700, 'data-part': 'drag-hint-label' });
      const from = HINT.x + width + 8, to = HINT.end;
      line(hint, from, y, to - 12, y, { stroke: C.selected, 'stroke-width': 4, 'data-part': 'drag-hint-arrow' });
      el(hint, 'polygon', { points: points([[to - 12, y - 8], [to - 12, y + 8], [to, y]]), fill: C.selected });
    }
    // The key (kept between draws).
    let contact;
    if (m.tool) {
      if (!m.sample.open) contact = tools(svg, X(m.sample.discs[selected].x), m.sample.discs[selected], en, state.gesture || {}, compact, below,above,focusLock);
    } else {
      if (previousKey) Array.from(svg.childNodes).forEach(function (node) { if (node !== previousKey) svg.insertBefore(node, previousKey); });
      keyShape(svg, m.key, keyX, B.keyY, S.sx, { existing: previousKey, draggable: true, interactive: interactive, pale: true });
      const percent = Math.round(m.insertion * 100);
      const slider = {
        role: 'slider', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent,
        'aria-valuetext': percent === 0 ? (en ? 'Outside the lock' : '錠前の外') : percent === 100 ? (en ? 'Fully inserted' : '奥まで入った') : percent + '%',
        'aria-label': en ? 'Key. Drag it, or use the left and right arrow keys.' : '鍵。ドラッグか、左右の矢印キーで動かす'
      };
      const keyGroup = svg.querySelector('[data-part="key-shape"]');
      Object.keys(slider).forEach(function (name) { keyGroup.setAttribute(name, String(slider[name])); });
    }
    // Where the bar lies (taken off here): straight under the middle of the key.
    if (m.bar) {
      const drop = barDrop(m, angle);
      el(below, 'line', { x1: n(spanX), y1: B.keyY, x2: n(spanX + spanW), y2: B.keyY, stroke: C.bar, 'stroke-width': drop > 0 ? 3 : 2, 'stroke-dasharray': drop > 0 ? 'none' : '6 5', opacity: drop > 0 ? 1 : .9, 'pointer-events': 'none', 'data-part': 'bar-track' });
    }
    // Over the key: the lower arm of each disc, across the key, with its
    // cut as a notch; a dot where the edge of the key pushes the disc.
    m.sample.discs.forEach(function (disc, i) {
      const x = X(disc.x), colors = sideColors(disc.side), dw = B.discW / 2;
      const g = el(below, 'g', { 'data-disc-top': i + 1, 'data-side': disc.side, 'pointer-events': 'none' });
      const arm = c.discPose(disc.side, disc.step, disc.depth).points.filter(function (p) { return p[1] < -5; }).map(function (p) { return p[0]; });
      const x0 = Math.min.apply(null, arm), x1 = Math.max.apply(null, arm);
      const top = T(x1), bottom = T(x0);
      el(g, 'rect', { x: n(x - dw), y: n(top), width: B.discW, height: n(bottom - top), rx: 3, fill: colors[0], stroke: colors[1], 'stroke-width': 1.4, 'data-part': 'disc-across', 'data-x0': n(x0), 'data-x1': n(x1) });
      const dx = c.cutCenter(disc.side, disc.step, disc.depth)[0];
      el(g, 'rect', { x: n(x - dw + 1), y: n(T(dx + c.CUT_HALF)), width: B.discW - 2, height: n(c.CUT_WIDTH * B.unit), fill: C.plug, 'data-part': 'disc-cut-top', 'data-dx': n(dx) });
      if (m.tool) {
        for (const [name, shift] of [['A', 1], ['half', 1], ['C', -1]]) {
          if (!disc.grooves[name]) continue;
          const at = c.cutCenter(disc.side, disc.step + shift, disc.depth);
          line(g, x - dw + 2, T(at[0]), x + dw - 2, T(at[0]), { stroke: C.keyEdge, 'stroke-width': 3, 'data-part': 'shallow-mark' });
        }
      }
      if (disc.touching) {
        const edgeY = T(c.keyEdgeX(disc.side, disc.depth));
        el(g, 'circle', { cx: n(x), cy: n(edgeY), r: 5, fill: colors[1], stroke: '#ffffff', 'stroke-width': 1.4, 'data-part': 'key-contact' });
      }
      if (marked && i === selected) el(g, 'rect', { x: x - 20, y: n(top - 8), width: 40, height: n(bottom - top + 16), rx: 7, fill: 'none', stroke: C.selected, 'stroke-width': 2, 'stroke-dasharray': '4 4', 'data-part': 'disc-frame-top' });
    });
    // Keys A and C: the cut that differs from key B, marked where it is now:
    // on the edge its disc reads (the lower side for a left disc, the upper
    // side for a right disc), the cut of key B drawn there as a dashed line,
    // and the number with lower or higher along the bottom of the plug.
    if (state.markCuts) {
      const right = c.KEYS.B, side = c.LOCK.sides;
      const keyHalf = c.KEY.half * B.unit, keyStep = c.KEY.step * B.unit;
      c.POSITIONS.forEach(function (px, i) {
        const edge = side[i] === 'L' ? 'left' : 'right';
        const own = m.key[edge][i], fit = right[edge][i];
        if (own === fit) return;
        const low = own > fit, x = X(px + translation);
        if (x < (cropped ? 450 : 20) + 40) return;
        const sign = edge === 'left' ? 1 : -1, edgeAt = function (d) { return B.keyY + sign * (keyHalf - d * keyStep); };
        const g = el(svg, 'g', { 'data-part': 'cut-mark', 'data-kind': low ? 'low' : 'high', 'data-disc': i + 1, 'data-edge': edge, 'pointer-events': 'none' });
        const x1 = X(px - c.CUT_FLAT + translation), x2 = X(px + c.CUT_FLAT + translation);
        line(g, x1, edgeAt(fit), x2, edgeAt(fit), { stroke: C.blocked, 'stroke-width': 3, 'stroke-dasharray': '5 3', 'data-part': 'cut-mark-fit' });
        line(g, x1, edgeAt(fit), x1, edgeAt(own), { stroke: C.blocked, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' });
        line(g, x2, edgeAt(fit), x2, edgeAt(own), { stroke: C.blocked, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' });
        const words = en ? (i + 1) + ': ' + (low ? 'lower' : 'higher') : (i + 1) + '番：' + (low ? '低い' : '高い');
        text(g, x, B.plug[1] - 6, words, { 'text-anchor': 'middle', 'font-size': big ? 26 : 17, 'font-weight': 700, fill: C.blocked, stroke: '#ffffff', 'stroke-width': 5, 'stroke-linejoin': 'round', 'paint-order': 'stroke', 'data-part': 'cut-mark-label' });
      });
    }
    // Mark the tip through the lower arm without covering the central row of cuts.
    if (contact) {
      const tip=el(svg,'g',{'data-part':'pick-contact','pointer-events':'none'});
      const {x,y}=contact;
      const dir=c.sign(m.sample.discs[selected].side)*(above?-1:1);
      const curve=`M${n(x-18)} ${n(y-24*dir)}Q${n(x-6)} ${n(y-18*dir)} ${x} ${y}`;
      shine(tip,curve,ink,6);
      shine(tip,curve,'#cedfe5',3);
      el(tip,'circle',{cx:x,cy:y,r:8,fill:C.key,stroke:ink,'stroke-width':2.5});
      el(tip,'circle',{cx:x,cy:y,r:3,fill:'#fff6cc'});
    }
    if (m.tool && state.cue) {
      const target=m.sample.discs[state.cue.index];
      drawCue(svg,state.cue,en,n(X(target.x)),target.side,compact,0,above,focusLock);
    }
    if (!m.tool && angle > 0 && !state.hideTurnNote) {
      // In the empty space left of the lock, in the side view: under the
      // title and above the bow of the key (whose top is at guide - 1.6 x
      // keyThick = 150), so that no row lies on the key.
      const note = el(svg, 'g', { 'pointer-events': 'none', 'data-part': 'turn-note' });
      const rows = en ? [
        'The discs and key are shown at rest.',
        m.bar ? 'Only the height of the bar changes.' : 'The locking bar has been removed.',
        'See the front view for rotation.'
      ] : [
        '板と鍵は回す前の姿勢で描いています。',
        m.bar ? '横の図ではバーの高さだけが変わります。' : 'ロッキングバーは外しています。',
        '回転は正面から見た図で確かめてください。'
      ];
      rows.forEach(function (row, i) {
        text(note, 40, 62 + i * 26, row, { 'font-size': 18, 'font-weight': i < 2 ? 400 : 700, fill: C.text });
      });
    }
  }

  // The chosen disc seen from the front (from the entrance): the housing
  // with the V-shaped groove for the bar below, the plug, the shear line,
  // the C-shaped disc hanging on its pivot rod with its cut in the lower
  // arm, the tumbler spring, the backup pin, the key cut across, and the
  // locking bar at the bottom.
  // The close-up under the front view: where it is, its size, and how much
  // it is enlarged. height: of the whole front drawing.
  const INSET = Object.freeze({ x: 20, y: 470, width: 460, height2: 220, zoom: 3, height: 708, below: .8 });
  const DUMMY_WIDTH = .64;
  const FACE = Object.freeze({ cx: 250, cy: 222, s: 8, housing: root.RotaryCore.HOUSING_RADIUS, plug: root.RotaryCore.PLUG_RADIUS });
  // The V-shaped groove for the bar in the housing (model units, y up). Its
  // walls are where the tip of the bar is while the plug turns from 0 to
  // BAR_WEDGE degrees: the tip slides along the wall as it goes into the cut.
  function barTipRadius(drop) { return core().DISC_BOTTOM + core().BAR_GAP + core().BAR_SIZE - drop * core().BAR_TRAVEL; }
  function grooveOutline() {
    const c = core(), right = [];
    for (let a = 0; a <= c.BAR_WEDGE; a += 1) {
      const r = barTipRadius(c.barDrop(a));
      if (r < FACE.plug) break;
      const rad = a * Math.PI / 180;
      right.push([r * Math.sin(rad), -r * Math.cos(rad)]);
    }
    const last = right[right.length - 1], edge = Math.asin(last[0] / FACE.plug) + .03;
    right.push([FACE.plug * Math.sin(edge), -(FACE.plug * Math.cos(edge) - .05)]);
    // From the apex (where the pointed tip of the bar rests), up one wall,
    // then down the other.
    const wall = right.slice(1);
    const left = wall.slice().reverse().map(function (p) { return [-p[0], p[1]]; });
    return [right[0]].concat(wall, left);
  }
  // A hole as a 16-sided polygon (model units).
  function ring(at, r) {
    const out = [];
    for (let k = 0; k < 16; k += 1) { const a = k * Math.PI / 8; out.push([at[0] + r * Math.cos(a), at[1] + r * Math.sin(a)]); }
    return out;
  }
  function frontCoordinates() {
    const F = FACE;
    const cx = F.cx, cy = F.cy, s = F.s;
    const FX = function (x) { return n(cx + x * s); };
    const FY = function (y) { return n(cy - y * s); };
    const at = function (p) { return [FX(p[0]), FY(p[1])]; };
    return {cx,cy,s,FX,FY,at};
  }

  // In the picking illustration, adjacent centers can be closer together
  // than the full width of a cut. Narrow only the drawn mouths and the
  // matching neck. Keep every center, depth, pivot and angle in model space.
  const FULL_MOUTH = .64, SHALLOW_MOUTH = .48, NECK_WIDTH = .4;
  function toolRim(disc) {
    const c=core(), side=disc.side, pivot=c.pivotOf(side);
    const slots=[];
    const rim=side==='L' ? c.DISC.points : c.DISC.points.map(([x,y])=>[-x,y]).reverse();
    for(const [name,delta] of [['B',0],['A',1],['half',1],['C',-1]]) {
      if(!disc.grooves[name])continue;
      const turn=c.poseAngle(side,disc.step+delta);
      const back=p=>c.rotateAbout(p,pivot,-turn);
      const posed=rim.map(p=>c.rotateAbout(p,pivot,turn));
      // Meet the actual outer edge on both sides of each recess. A slot
      // can straddle two facets, so intersect its two walls separately.
      const edge=x=>{
        let hit;
        posed.forEach(([ax,ay],i)=>{
          const [bx,by]=posed[(i+1)%posed.length];
          if(ax<=x && x<bx) {
            const y=ay+(by-ay)*(x-ax)/(bx-ax);
            if(!hit || y<hit.y)hit={i,y};
          }
        });
        return hit;
      };
      const full=name==='B', trap=name==='half';
      const r=(full||trap?FULL_MOUTH:SHALLOW_MOUTH)/2;
      const y=-c.DISC_BOTTOM+(full?c.CUT_DEPTH:trap?c.CUT_DEPTH/2:c.DUMMY_DEPTH);
      const lo=edge(-r), hi=edge(r);
      slots.push({name,start:lo.i,end:hi.i,points:[[-r,lo.y],[-r,y],[r,y],[r,hi.y]].map(back)});
    }
    // Both outlines run from left to right along the lower arm.
    slots.sort((a,b)=>a.points[0][0]-b.points[0][0]);
    const outline=[];
    let cursor=0;
    for(const slot of slots) {
      outline.push(...rim.slice(cursor,slot.start+1),...slot.points);
      cursor=slot.end+1;
    }
    outline.push(...rim.slice(cursor));
    return {outline,slots};
  }

  // The key, picking and damage views show the same bar at different scales.
  function drawBarFront(parent,at,drop=0,narrow=false) {
    const c=core();
    const profile=c.barSection(drop).map(([x,y])=>
      at([narrow && Math.abs(x)===c.BAR_NECK_HALF?Math.sign(x)*NECK_WIDTH/2:x,y]));
    return el(parent,'polygon',{points:points(profile),fill:C.bar,stroke:C.barEdge,
      'stroke-width':narrow?1:1.4,'stroke-linejoin':'round','data-part':'bar-front','data-drop':n(drop*c.BAR_TRAVEL)});
  }
  function drawBarGroove(svg,parent,at) {
    return el(parent,'polygon',{points:points(grooveOutline().map(at)),fill:hatch(svg,'groove-hatch-front-'+titleSequence),
      stroke:C.hatch,'stroke-width':1.2,'data-part':'bar-groove-front'});
  }
  // Shared by the live front view, its magnifier and the lesson cards.
  function drawFrontSection(svg,m,disc,angle,showGrooves=false,gesture) {
    const c=core(), F=FACE;
    const {cx,cy,s,FX,FY,at}=frontCoordinates();
    // Everything that the close-up shows again, in one group.
    const sceneId = 'front-scene-' + (++titleSequence);
    const scene = el(svg, 'g', { id: sceneId, 'data-part': 'front-scene' });
    el(scene, 'circle', { cx: cx, cy: cy, r: F.housing * s, fill: C.housing, stroke: C.stroke, 'stroke-width': 2, 'data-part': 'housing-front' });
    // The groove for the bar below the plug: two slopes like a V (narrower toward the bottom).
    if (m.bar) drawBarGroove(svg,scene,at);
    const moving = el(scene, 'g', { transform: 'rotate(' + n(angle) + ' ' + cx + ' ' + cy + ')', 'data-part': 'plug-turning' });
    el(moving, 'circle', { cx: cx, cy: cy, r: F.plug * s, fill: C.plug, stroke: C.stroke, 'stroke-width': 1.4, 'data-part': 'plug-front' });
    // The spacer behind the disc, and the slot of the bar in the wall of the plug.
    el(moving, 'circle', { cx: cx, cy: cy, r: n(c.DISC.spacer.radius * s), fill: C.spacer, 'data-part': 'spacer-front' });
    if (m.bar) el(moving, 'rect', { x: FX(-c.SLOT_HALF), y: FY(-c.DISC_BOTTOM), width: n(2 * c.SLOT_HALF * s), height: n((c.PLUG_RADIUS - c.DISC_BOTTOM) * s), fill: C.chamber, stroke: '#9aaeb7', 'stroke-width': 1, 'data-part': 'bar-slot' });
    const drop = barDrop(m, angle);
    if (m.bar) {
      // The springs of the bar sit between the discs, so here one is behind
      // the disc: dashed. It is shorter as the bar goes in.
      const face = -(c.DISC_BOTTOM + c.BAR_GAP) + drop * c.BAR_TRAVEL;
      const spring = el(moving, 'g', { 'data-part': 'bar-spring-front', 'data-length': n(-face - c.SPRING_SEAT) });
      line(spring, FX(-.8), FY(-c.SPRING_SEAT), FX(.8), FY(-c.SPRING_SEAT), { stroke: C.spring, 'stroke-width': 2.5, 'stroke-linecap': 'round' });
      zigzag(spring, FX(0), FY(face), FY(-c.SPRING_SEAT), .45 * s, { 'stroke-dasharray': '3 2', 'stroke-width': 1.8 });
    }
    // The disc, hanging on its pivot rod and turned about it into its pose.
    const colors = sideColors(disc.side), pivot = c.pivotOf(disc.side), shape = c.discShape(disc.side, disc.step);
    const swing = swingOf(disc);
    const discGroup = el(moving, 'g', { transform: 'rotate(' + n(-disc.pose) + ' ' + FX(pivot[0]) + ' ' + FY(pivot[1]) + ')', 'data-part': 'disc-turning', 'data-angle': n(disc.pose), 'data-swing': n(swing) });
    const path = function (pts) { return 'M ' + pts.map(function (p) { return at(p).join(' '); }).join(' L ') + ' Z'; };
    const profile=m.tool ? toolRim(disc) : null;
    const outline=profile ? profile.outline : shape.points;
    el(discGroup, 'path', { d: path(outline) + ' ' + shape.holes.map(function (h) { return path(ring(h.at, h.r)); }).join(' '), 'fill-rule': 'evenodd', fill: colors[0], stroke: colors[1], 'stroke-width': profile ? 1 : 1.6, 'stroke-linejoin': 'round', 'data-part': 'disc-front', 'data-offset': n(disc.offset) });
    if(profile) {
      // Keep the full and half cuts neutral during the trap exercise.
      const highlight=showGrooves && !m.sample.discs.some(d=>d.grooves.half);
      for(const {name,points:slot} of profile.slots) {
        const [a,b]=slot.slice(1,3).map(at);
        const stroke=highlight ? (name==='B'?C.good:C.blocked) : colors[1];
        line(discGroup,...a,...b,{stroke,'stroke-width':1.1,
          'data-part':name==='B'?'full-groove-front':'dummy-groove-front','data-groove':name});
      }
    } else {
      for(const [name,offset] of [['A',1],['C',-1]]) {
        if(!disc.grooves[name]) continue;
        const p=c.cutCenter(disc.side,disc.step+offset,0);
        el(discGroup, 'circle', { cx: FX(p[0]), cy: FY(p[1]), r: 1.6, fill: colors[1], opacity: .6, 'data-part': 'dummy-groove-front', 'data-groove': name });
      }
    }
    // The pivot rod (of this side) and the backup pin under the key.
    el(moving, 'circle', { cx: FX(pivot[0]), cy: FY(pivot[1]), r: n(c.DISC.rod * s), fill: C.rod, 'data-part': 'axis-rod' });
    el(moving, 'circle', { cx: FX(c.DISC.pin.at[0]), cy: FY(c.DISC.pin.at[1]), r: n(c.DISC.pin.r * s), fill: C.rod, 'data-part': 'backup-pin' });
    // The tumbler spring: a wire from its hole in the head, bending to the
    // wall of the plug and running along it (an arc), where its end pushes.
    const sign = c.sign(disc.side), hole = c.rotateAbout(disc.side === 'L' ? c.DISC.springHole.at : [-c.DISC.springHole.at[0], c.DISC.springHole.at[1]], pivot, disc.pose);
    const from = sign > 0 ? c.DISC.spring.from : 180 - c.DISC.spring.from, to = sign > 0 ? c.DISC.spring.to : 180 - c.DISC.spring.to;
    const start = polar(c.DISC.spring.radius, from), end = polar(c.DISC.spring.radius, to), R = n(c.DISC.spring.radius * s);
    el(moving, 'path', { d: 'M ' + at(hole).join(' ') + ' Q ' + FX(hole[0]) + ' ' + FY(start[1]) + ' ' + at(start).join(' ') + ' A ' + R + ' ' + R + ' 0 0 ' + (to > from ? 0 : 1) + ' ' + at(end).join(' '), fill: 'none', stroke: C.spring, 'stroke-width': 2.5, 'stroke-linecap': 'round', 'data-part': 'tumbler-spring' });
    // The key, cut across where this disc is. The edge this disc reads is dark.
    if (m.tool && !m.sample.open) {
      const tip = pickOffset(disc,gesture);
      // The section includes only the head of the wrench. The two ends
      // straddle the pick, in the same places as in the separate face view.
      if (m.wrenchVisible) forkFront(moving, cx, cy, finishes(svg), false);
      line(moving, cx, cy, FX(tip), cy, { stroke: C.keyEdge, 'stroke-width': 6.4, 'stroke-linecap': 'round', 'data-part': 'pick-front' });
      line(moving, cx, cy, FX(tip), cy, { stroke: C.key, 'stroke-width': 4, 'stroke-linecap': 'round' });
      line(moving, cx, cy - .8, FX(tip), cy - .8, { stroke: '#fff3c3', 'stroke-width': 1.1 });
      oval(moving, FX(tip), cy, 3.2, 3.2, C.key, C.keyEdge);
    }
    const along = disc.x - c.TIP * (m.insertion - 1);
    if (along >= 0 && along <= c.TIP) {
      const dl = c.depthAt(m.key, 'left', along), dr = c.depthAt(m.key, 'right', along);
      const xl = -c.keyEdge(dl), xr = c.keyEdge(dr);
      if (xr - xl > .2) {
        el(moving, 'rect', { x: FX(xl), y: FY(c.KEY.thick), width: n((xr - xl) * s), height: n(2 * c.KEY.thick * s), fill: C.key, stroke: 'none', 'data-part': 'key-section' });
        const own = disc.side === 'L' ? xl : xr, other = disc.side === 'L' ? xr : xl;
        line(moving, FX(other), FY(c.KEY.thick), FX(other), FY(-c.KEY.thick), { stroke: C.keyPale, 'stroke-width': 3, 'data-part': 'key-pass-edge' });
        line(moving, FX(own), FY(c.KEY.thick), FX(own), FY(-c.KEY.thick), { stroke: C.keyEdge, 'stroke-width': 4, 'data-part': 'key-contact-edge' });
        if (disc.touching) el(moving, 'circle', { cx: FX(own), cy: FY(0), r: 4.5, fill: colors[1], stroke: '#ffffff', 'stroke-width': 1.2, 'data-part': 'key-contact' });
      }
    }
    // The locking bar at the bottom: its neck under the lower edges of the
    // discs, its tip in the groove of the housing; it goes into the cut as
    // the plug starts to turn.
    let barPoint = null;
    if (m.bar) {
      drawBarFront(moving,at,drop,m.tool);
      barPoint = [-c.BAR_HALF, -(c.DISC_BOTTOM + c.BAR_GAP + c.BAR_NECK + (c.BAR_BODY - c.BAR_NECK) / 2) + drop * c.BAR_TRAVEL];
    }
    el(scene, 'circle', { cx: cx, cy: cy, r: F.plug * s, fill: 'none', stroke: C.shear, 'stroke-width': 2.4, 'stroke-dasharray': '4 4', 'pointer-events': 'none', 'data-part': 'shear-line-front' });
    return {scene,sceneId,from,pivot,colors,barPoint,along,swing,drop};
  }

  function renderFront(svg, state) {
    const c = core();
    const m = model(state), en = state.lang === 'en';
    const selected = Math.round(clamp(state.selected, 0, c.COUNT - 1));
    const disc = m.sample.discs[selected];
    const angle = clamp(state.angle, 0, c.TURN);
    const {cx,cy,FX,FY} = frontCoordinates();
    const sideName = disc.side === 'L' ? (en ? 'left' : '左') : (en ? 'right' : '右');
    reset(svg, 500, INSET.height,
      en ? 'Disc ' + (selected + 1) + ' seen from the front' : (selected + 1) + '番のディスクを正面から見た図',
      m.tool ? (en ? 'Watch the cut and the bar in the close-up.' : '拡大図で切り欠きとバーの位置を比べます。') :
      !m.bar ? (en ? 'The locking bar is absent. The discs stay inside the plug. The close-up follows the plug as it turns.' : 'バーはありません。ディスクは内筒に収まっています。拡大図は内筒と一緒に回る視点です。') : en ? 'The plug, the disc, the tumbler spring, the backup pin, and the key turn together. The housing and its groove do not move. The disc swings about its pivot rod inside the plug and never reaches the housing; the locking bar lies at the bottom of the plug, under the lower arm of the disc.' : '内筒・ディスク・タンブラーバネ・バックアップピン・鍵は一緒に回ります。外筒と溝は動きません。ディスクは内筒の中で回転軸のまわりに振れ、外筒には届きません。ロッキングバーは内筒の下、ディスクの下の腕の下にあります。');
    const tight = Boolean(state.tight);
    const labelSize = tight ? 24 : 22;
    const labelWidth = function (content) { return content.length * labelSize * (en ? .56 : 1); };
    if (tight) svg.setAttribute('viewBox', '0 4 500 ' + (INSET.height - 8));
    const {sceneId, from, pivot, colors, barPoint, along, swing, drop} = drawFrontSection(svg,m,disc,angle,Boolean(state.cue),state.gesture);
    text(svg, 20, 32, en ? 'Disc ' + (selected + 1) + ' (' + sideName + ')' : (selected + 1) + '番のディスク（' + sideName + '）', { 'font-size': labelSize, 'font-weight': 700, 'data-part': 'front-heading' });
    // How far the plug has turned: only while it is turned.
    if (angle > 0) text(svg, 484, 32, (en ? 'Plug: ' : '内筒：') + (state.displayAngle ?? Math.round(angle)) + '°', { 'font-size': labelSize, 'font-weight': 700, 'text-anchor': 'end', 'data-part': 'plug-angle' });
    if (state.showBlockers && m.bar && !disc.aligned) crossBadge(svg, FX(2.6), FY(-13.4), 11, 'blocking-mark');
    // Labels with leaders: on the left the tumbler spring, the shear line,
    // the disc, and the bar; on the right the housing, the pivot rod, the
    // plug, the key, and the backup pin.
    const turned = function (x, y) {
      const a = angle * Math.PI / 180, dx = FX(x) - cx, dy = FY(y) - cy;
      return [n(cx + dx * Math.cos(a) - dy * Math.sin(a)), n(cy + dx * Math.sin(a) + dy * Math.cos(a))];
    };
    const tag = function (x, y, content, part, fill, anchor) { text(svg, x, y, content, Object.assign({ 'font-size': labelSize, fill: fill || C.text, 'data-part': part }, anchor ? { 'text-anchor': anchor } : {})); };
    const lead = function (x1, y1, to, part, stroke) { line(svg, x1, y1, to[0], to[1], { stroke: stroke || C.stroke, 'stroke-width': 1.4, 'data-part': part }); };
    // The tumbler spring runs along the wall on the side of the back of the
    // disc, and the pivot rod is on the other side: for a left disc the
    // spring is at the left and the rod at the right, for a right disc the
    // other way round. Their two labels take the side of their part, so
    // that the two leaders stay short and never cross: one at the top left;
    // on the right, the rod's under the housing's, or the spring's (longer)
    // above it, where the housing is narrower.
    const springName = en ? 'Tumbler spring' : 'タンブラーバネ', rodName = en ? 'Pivot rod' : '回転軸';
    const upperLeft = function (name, part) { tag(16, 66, name, part); return [20 + labelWidth(name), 58]; };
    const atRight = function (y, name, part) { tag(484, y, name, part, null, 'end'); return [484 - labelWidth(name) - 6, y - 8]; };
    const springFrom = disc.side === 'L' ? upperLeft(springName, 'label-spring') : atRight(60, springName, 'label-spring');
    // To the bend of the spring, where it meets the wall of the plug near the top.
    const springBend = polar(c.DISC.spring.radius, from);
    lead(springFrom[0], springFrom[1], turned(springBend[0], springBend[1]), 'spring-leader');
    const rodFrom = disc.side === 'L' ? atRight(116, rodName, 'label-rod') : upperLeft(rodName, 'label-rod');
    lead(rodFrom[0], rodFrom[1], turned(pivot[0], pivot[1] + c.DISC.rod), 'rod-leader');
    const shear = en ? 'Shear line' : 'シアライン';
    tag(16, 104, shear, 'label-shear', C.shear);
    lead(20 + labelWidth(shear), 98, [FX(-8.6), FY(8.4)], 'shear-leader', C.shear);
    const discName = en ? 'Disc' : 'ディスク';
    tag(16, 330, discName, 'label-disc');
    // To the leftmost point of the disc in its pose.
    const posed = c.discPose(disc.side, disc.step, disc.depth).points;
    const leftmost = posed.reduce(function (a, b) { return b[0] < a[0] ? b : a; });
    lead(20 + labelWidth(discName), 322, turned(leftmost[0], leftmost[1]), 'disc-leader', colors[1]);
    if (m.bar) {
      const name = en ? 'Locking bar' : 'ロッキングバー';
      tag(16, 372, name, 'label-bar', C.barEdge);
      lead(20 + labelWidth(name), 364, turned(barPoint[0], barPoint[1]), 'bar-leader', C.barEdge);
    }
    const right = 484;
    // The leader of the housing ends high on the ring (at about 56 degrees),
    // above the leader of the pivot rod or the spring below it, so that the
    // two never cross.
    tag(right, 88, en ? 'Housing' : '外筒', 'label-housing', null, 'end');
    lead(right - labelWidth(en ? 'Housing' : '外筒') - 6, 80, [FX(9.4), FY(13.9)], 'housing-leader');
    // The plug is a ring all round: its leader ends at a fixed point of the
    // ring (a little above the line of the key, so that it stays above the
    // leader of the key), and does not sweep across the other leaders while
    // the plug turns.
    tag(right, 172, en ? 'Plug' : '内筒', 'label-plug', null, 'end');
    lead(right - labelWidth(en ? 'Plug' : '内筒') - 6, 164, [FX(11.7), FY(.5)], 'plug-leader');
    if (m.tool && !m.sample.open) {
      tag(right, 256, en ? 'Pick' : 'ピック', 'label-pick', null, 'end');
      lead(right - labelWidth(en ? 'Pick' : 'ピック') - 6, 248, turned(0, 0), 'pick-leader', C.keyEdge);
    }
    if (along >= 0 && along <= c.TIP) {
      tag(right, 256, en ? 'Key' : '鍵', 'label-key', null, 'end');
      lead(right - labelWidth(en ? 'Key' : '鍵') - 6, 248, turned(2.5, 0), 'key-leader', C.keyEdge);
    }
    const pinName = en ? 'Backup pin' : 'バックアップピン';
    tag(right, 384, pinName, 'label-pin', null, 'end');
    lead(right - labelWidth(pinName) - 6, 376, turned(c.DISC.pin.at[0] + c.DISC.pin.r, c.DISC.pin.at[1]), 'pin-leader');
    // The swing of the disc from its far end, in the lower left, as large as
    // the labels, on its own row under the labels of the bar and the pin
    // (whose English words reach far across); then the caption.
    text(svg, 16, tight ? 412 : 408, swingWords(swing, en), { 'font-size': labelSize, fill: C.muted, 'data-part': 'swing-angle' });
    if (!tight) text(svg, 250, 436, en ? 'Disc ' + (selected + 1) + ', seen from the key side' : (selected + 1) + '番のディスクを鍵の入口から見た図', { 'font-size': 20, 'text-anchor': 'middle', fill: C.muted, 'data-part': 'front-caption' });
    // Reuse the front view at 4x for the small picking grooves and 3x
    // elsewhere, centered on the bar at the bottom and turned back with the
    // plug, so the bar stays in the middle and the housing and its groove
    // move away as the plug turns.
    const middle = c.BAR_REST_CENTER - drop * c.BAR_TRAVEL;
    // Centered a little (INSET.below) toward the disc from the middle of the
    // bar, so the lower edge of the disc and the bottom of its cut are in the
    // close-up as well as the groove under the bar.
    const P = [cx, FY(-middle + INSET.below)], I = INSET, icx = I.x + I.width / 2, icy = I.y + I.height2 / 2;
    const zoom=m.tool?4:I.zoom;
    const clipId = 'inset-clip-' + titleSequence;
    const clip = el(el(svg, 'defs', {}), 'clipPath', { id: clipId });
    el(clip, 'rect', { x: I.x, y: I.y, width: I.width, height: I.height2, rx: 8 });
    const inset = el(svg, 'g', { 'data-part': 'front-inset', 'aria-hidden': 'true', 'pointer-events': 'none' });
    const subject = m.bar ? (en ? 'Bar' : 'バー') : (en ? 'Cut' : '切り欠き');
    const caption = en ? subject + ' close-up · turns with plug' : subject + 'の拡大（内筒と回る視点）';
    text(inset, I.x, I.y - 8, caption, { 'font-size': tight ? 24 : 20, 'font-weight': 700, fill: C.text, 'data-part': 'inset-title' });
    const view = el(inset, 'g', { 'clip-path': 'url(#' + clipId + ')' });
    el(view, 'rect', { x: I.x, y: I.y, width: I.width, height: I.height2, fill: C.bg });
    el(view, 'use', { href: '#' + sceneId, transform: 'translate(' + n(icx) + ' ' + n(icy) + ') scale(' + zoom + ') translate(' + n(-P[0]) + ' ' + n(-P[1]) + ') rotate(' + n(-angle) + ' ' + cx + ' ' + cy + ')', 'data-part': 'inset-use' });
    el(inset, 'rect', { x: I.x, y: I.y, width: I.width, height: I.height2, rx: 8, fill: 'none', stroke: C.stroke, 'stroke-width': 1.5, 'data-part': 'inset-frame' });
    if (m.tool && state.cue) drawCue(svg,state.cue,en,undefined,disc.side,false,angle);
  }

  // A key seen from the bar side, small: on the key buttons (icon) and in
  // the picture of the key you make.
  // The same shape as the key in the view from the bar side (keyShape),
  // smaller. icon: the whole key on a key button. Otherwise the picture of
  // the key you make, with the edges named as in the view from the bar side.
  function renderKey(svg, key, title, icon, lang) {
    const options = { small: true }, en = lang === 'en';
    if (icon) {
      reset(svg, 206, 58, title || 'Key', '');
      svg.setAttribute('viewBox', '-66 -29 206 58');
      const background = svg.querySelector(':scope > rect');
      background.setAttribute('x', '-66'); background.setAttribute('y', '-29');
      keyShape(svg, key, 0, 0, 1, options);
      return;
    }
    reset(svg, 214, 104, title || 'Key', '');
    keyShape(svg, key, 68, 52, 1, options);
    text(svg, 4, 15, en ? '↑ Upper side = right edge' : '↑ 上の縁＝鍵の右の縁', { 'font-size': 11, 'font-weight': 700, fill: C.rightEdge, 'data-part': 'edge-name-right' });
    text(svg, 4, 99, en ? '↓ Lower side = left edge' : '↓ 下の縁＝鍵の左の縁', { 'font-size': 11, 'font-weight': 700, fill: C.leftEdge, 'data-part': 'edge-name-left' });
  }

  // Brushed metal and the dark, moulded grips share a light source. Each
  // illustration owns its paint servers so it can be replaced independently.
  function finishes(svg, lesson=false) {
    const defs = el(svg, 'defs');
    const id = 'finish-' + (++titleSequence) + '-';
    function ramp(key, colors, diagonal) {
      const g = el(defs, 'linearGradient', { id:id+key, x1:0, y1:0, x2:diagonal?1:0, y2:1 });
      colors.forEach((color,i)=>el(g,'stop',{ offset:i/(colors.length-1), 'stop-color':'#'+color }));
      return 'url(#'+id+key+')';
    }
    return {
      ...(lesson ? {
        blue:ramp('blue',['295476','4d91c8','89bfe2','4788c2','316a97'],true),
        amber:ramp('amber',['95551f','e7a157','ffd29a','e49a4b','ae5a21'],true)
      } : {}),
      steel:ramp('steel',['435766','92a4ac','f7faf5','b7c7cf','657d8b','405665','2a404e','84979d']),
      face:ramp('face',['52696f','d4dbd8','fcfbef','afc0c6','647982','d8dcd3'],true),
      brass:ramp('brass',['6a4c2d','d39a49','fff4bc','e7bc68','b37638','714427','c08a3c']),
      bronze:ramp('bronze',['76502e','ffdb8b','d89a46','704024','edc267'],true),
      black:ramp('black',['0d1a23','42525a','24353e','15212c','07121a','263b48']),
      hollow:ramp('inside',['06131e','142831','263b47','54636a','192b33']),
      grip:ramp('grip',['603509','b97210','ffcf50','f9af20','ce7610','8c4b08','c07916']),
      green:ramp('green',['0c594f','3bc7bb','147b77','064944']),
      shadow:ramp('shadow',['e3eaeb','f7f9f8','ffffff'],true)
    };
  }
  const ink = '#263e4a';
  function metalPath(g,d,fill,stroke=ink,width=1.4) {
    return el(g,'path',{d,fill,stroke,'stroke-width':width,'stroke-linejoin':'round','stroke-linecap':'round'});
  }
  function oval(g,x,y,rx,ry,fill,stroke=ink,width=1.4) {
    return el(g,'ellipse',{cx:x,cy:y,rx,ry,fill,stroke,'stroke-width':width});
  }
  function shine(g,d,color='#fff',width=1) {
    return metalPath(g,d,'none',color,width);
  }
  function plate(svg,title,desc) {
    reset(svg,440,232,title,desc);
    const m=finishes(svg);
    el(svg,'rect',{width:440,height:232,fill:m.shadow});
    for(let y=1;y<12;y++)for(let x=1;x<22;x++)
      el(svg,'circle',{cx:20*x,cy:20*y,r:.85,fill:'#a4b4b6',opacity:.42});
    return m;
  }
  function castShadow(g,x,y,rx,ry) {
    for(let i=0;i<6;i++) {
      const shade=oval(g,x,y,rx*(1-i*.11),ry*(1-i*.12),'#132f39','none');
      shade.setAttribute('opacity',.035+i*.008);
    }
  }
  function nameplate(g,x,y,words) {
    text(g,x,y,words,{'text-anchor':'middle','font-size':19,'font-weight':700,fill:'#1b3540'});
  }

  // A hook pick with a flat grip, and a forked tension tool as seen
  // from outside. The instrument in the section below is foreshortened.
  function renderKit(svg,lang) {
    const en=lang==='en';
    reset(svg,440,186,en?'Two tools, two jobs':'2本の道具の役割',
      en?'The hook moves one disc. The forked wrench turns the plug slightly.':'フックピックはディスクを動かし、先が二股のテンションレンチは内筒に力をかけます。');
    const m=finishes(svg);
    el(svg,'rect',{width:440,height:186,fill:m.shadow});
    castShadow(svg,212,70,186,7);
    const pick=el(svg,'g',{'data-part':'hook-pick'});
    metalPath(pick,'M179 44H215L231 49H372Q388 49 398 37Q403 31 408 36Q400 56 375 57H231L215 62H179Z',m.face);
    metalPath(pick,'M194 56H373Q395 56 406 39Q396 58 375 58H231L215 63H194Z','#485f6e',ink,1);
    shine(pick,'M201 46H215L231 51H373Q387 51 400 38');
    shine(pick,'M207 53H368','#839ba6',1.3);
    toolGrip(pick,m,26,53,175,36,true);
    nameplate(svg,126,24,en?'Hook pick':'フックピック');

    castShadow(svg,214,168,183,9);
    const fork=el(svg,'g',{'data-part':'forked-wrench'});
    // Both tips project from the same face. Their rounded roots meet
    // the top edge of the plate on either side of the central notch.
    metalPath(fork,'M205 132H318V145H349V132H378L386 140V154L380 160H205Z',m.face);
    metalPath(fork,'M205 152H378L386 146V154L380 160H205Z',m.steel);
    for(const [x,sign] of [[318,-1],[349,1]]) {
      const jaw=el(fork,'g',{transform:'translate('+x+' 0) scale('+sign+' 1)'});
      metalPath(jaw,'M0 132V110H2V90L4 88H8L10 90V110H23V132Z',m.face);
      metalPath(jaw,'M0 132Q0 120 3 119H20Q23 120 23 132Z',m.steel);
      shine(jaw,'M3 125H20 M5 92V108','#f6faf9',1.5);
    }
    shine(fork,'M222 135H290 M322 147H345','#fff',1.6);
    toolGrip(fork,m,26,145,201,40,false);
    nameplate(svg,126,106,en?'Tension wrench':'テンションレンチ');
  }

  // Keep the eyelet, inset ribs and pick's gold band legible in both views.
  function toolGrip(parent,m,x,y,width,height,isPick) {
    const grip=el(parent,'g',{transform:'translate('+x+' '+y+') scale('+(height/36)+')'});
    const w=width*36/height;
    const neck=w-14;
    metalPath(grip,'M18 -18L'+(w-16)+' -16Q'+w+' -16 '+w+' -11V11Q'+w+' 16 '+(w-16)+' 16L18 18Q0 18 0 0T18 -18Z',m.black);
    shine(grip,'M5 -9Q9 -16 20 -15L'+(neck-2)+' -13','#95a5af',1.3);
    shine(grip,'M10 13L'+(neck-3)+' 12','#374c59',1.5);
    oval(grip,18,0,7,7,m.face,'#0b1a26');
    oval(grip,18,0,4,4,m.hollow,'#8b9fa9',.8);
    const spacing=isPick?6:10;
    for(let i=39;i<neck-5;i+=spacing) {
      const groove='M'+i+' -8l-5 16';
      shine(grip,groove,'#0d1821',3);
      shine(grip,'M'+(i+1.5)+' -8l-5 16','#51636f',1.3);
    }
    metalPath(grip,'M'+neck+' -16h10l3 3v26l-3 3h-10Z',isPick?m.brass:m.steel,'#1a2c37',1.4);
    shine(grip,'M'+(neck+2)+' -12v22',isPick?'#ffda7b':'#e7edf0',1.5);
    return grip;
  }

  // The hook lies across the keyway. Both projections use the same signed
  // displacement as the front section, in coordinates fixed to the plug.
  function pickOffset(disc,gesture) {
    const preview=gesture?.kind==='pick' && !gesture.previewed ? gesture.lift ?? 0 : 0;
    return -core().sign(disc.side)*core().keyEdge(Math.max(0,disc.depth-preview));
  }

  function tools(svg, x, disc, en, gesture, compact, below, above=false, focusLock=false) {
    const m=finishes(svg);
    const set=el(svg,'g',{'pointer-events':'none'});
    // Looking along the handle, the two bent tabs overlap. The grip
    // presents its end face, perpendicular to the axis of the cylinder.
    if (gesture) {
      // The wrench is outside the horizontal section. Keep its original
      // side projection in a separate control, apart from the plan view.
      const inset=above?el(set,'g',{'data-part':'wrench-inset',transform:'translate(-126 39)'}):set;
      if(above) {
        el(inset,'rect',{x:focusLock?485:260,y:158,width:focusLock?125:350,height:84,rx:9,
          fill:C.plug,stroke:C.stroke,'stroke-width':2});
        if(!focusLock)text(inset,275,220,en?'Wrench · Side':'レンチ・真横',{'font-size':24,fill:C.muted,'font-weight':700});
      } else {
        text(set,focusLock?363:40,219,focusLock?(en?'Grip':'柄'):en?'Wrench grip':'レンチの柄の端',{'font-size':focusLock?30:compact?40:24,fill:C.muted,'font-weight':700});
        line(set,focusLock?438:compact?340:225,210,498,210,{stroke:C.stroke,'stroke-width':1.8});
      }
      const wrench=el(inset,'g',{'data-part':'wrench'});
      if (gesture.kind==='wrench') wrench.setAttribute('transform',`rotate(${n(7*gesture.lift)} 568 167)`);
      metalPath(wrench,'M515 207V194Q515 174 535 174H549V186H535Q527 186 527 194V207Z',m.face);
      metalPath(wrench,'M523 207V194Q523 182 535 182H549V186H535Q527 186 527 194V207Z',m.steel);
      metalPath(wrench,'M549 176H553L564 166H568V171L556 184H549Z',m.steel).setAttribute('data-part','wrench-side-end');
      shine(wrench,'M518 195V194Q518 177 535 177H547M551 178H554L565 168','#fff',1.7);
      const grip=el(wrench,'g',{'data-part':'wrench-butt'});
      metalPath(grip,'M507 194L512 186H530L535 194V226L530 234H512L507 226Z',m.black);
      metalPath(grip,'M515 189H527L529 192V228L527 231H515L513 228V192Z','#1b2b35','#0f1f27');
      shine(grip,'M510 223V196L514 189H526','#92abb8',2);
      shine(grip,'M517 192H525M531 198V222','#465c68',1.5);
      el(wrench,'rect',{x:483,y:176,width:72,height:78,fill:'transparent','pointer-events':'all',
        'aria-hidden':'true','data-tool-drag':'wrench'});
    }
    const length=544, neck=90-length;
    if (gesture?.position!=null && !gesture.lift) {
      const slots=core().POSITIONS;
      x=STACK.x0+STACK.sx*(slots[0]+clamp(gesture.position,0,slots.length-1)*(slots[1]-slots[0]));
    }
    const tip=n(x), level=STACK.side.guide;
    if(!above) {
      // Edge on, the bend points into or out of the page. Only the reach
      // along the row of discs is visible here.
      const edge=el(set,'g',{'data-part':gesture?'pick-side':'pick',transform:`translate(${tip} ${level})`});
      metalPath(edge,`M${neck-22} -4H${neck-6}L${neck} -2.4H-2Q3 -2.4 3 0Q3 2.4 -2 2.4H${neck}l-6 1.6h-16Z`,m.face,ink,1.2);
      shine(edge,`M${neck-12} -1.6L${neck} -.8H-2`,'#fffbdd',1.1);
      metalPath(edge,`M${-length+6} -7H${neck-12}V7H${-length+6}q-10 -7 0 -14Z`,m.black).setAttribute('data-part','pick-side-grip');
      metalPath(edge,`M${neck-20} -7h9v14h-9Z`,m.brass);
      el(edge,'circle',{cx:0,cy:0,r:5,fill:C.key,stroke:ink,'stroke-width':2});
      if (!gesture) return;
      el(edge,'rect',{x:-length-4,y:-21,width:length+20,height:36,fill:'transparent',
        'pointer-events':'all','aria-hidden':'true','data-tool-drag':'slide'});
    }

    // In the view from below, positive x in the front section points up.
    // Mirror the entire tool around the contact, keeping its bend rigid.
    const y=n((above?level:STACK.top.keyY)+(above?1:-1)*STACK.top.unit*pickOffset(disc,gesture));
    // Keep the lower arms and their cuts in front of the long shaft.
    const facing=el(above?set:below,'g',{'pointer-events':'none',transform:disc.side===(above?'R':'L')
      ? `translate(0 ${n(2*y)}) scale(1 -1)` : 'translate(0 0)'});
    const pick=el(facing,'g',{'data-part':'pick','data-depth':disc.depth,'data-side':disc.side,
      'data-tip-x':tip,'data-tip-y':y,transform:`translate(${tip} ${y})`});
    const shaft=el(pick,'g',{'data-part':'pick-shaft'});
    metalPath(shaft,`M${neck-22} 23H${neck-6}l6 3H-29Q-12 26 -2.5 0Q1 -4 3 2Q-5 32 -29 32H${neck}l-6 3h-16Z`,m.face,ink,1.2);
    shine(shaft,`M${neck-9} 24.5l9 3H-29Q-11 27.5 -1 2`,'#fffbdd',1.2);
    shine(shaft,`M${neck-7} 33.5l7 -3H-29Q-9 30.5 1 4`,'#445c6d',1.8);
    toolGrip(pick,m,-length,29,80,30,true).setAttribute('data-part','pick-grip');
    const hit={fill:'transparent','aria-hidden':'true','data-tool-drag':'pick','data-plane':above?'above':'below'};
    el(pick,'rect',{...hit,x:-length-6,y:-1,width:96,height:60,'pointer-events':'all','data-handle':'true'});
    el(pick,'path',{...hit,d:`M${neck-10} 29H-29Q-10 29 0 0`,fill:'none',stroke:'transparent',
      'stroke-width':40,'stroke-linecap':'round','pointer-events':'stroke'});
    if (above && !focusLock) {
      const leader=el(svg,'g',{'pointer-events':'none'});
      const markX=n(Math.max(229,tip-length+9)), shaftY=n(y+core().sign(disc.side)*29);
      text(leader,40,88,en?'Hook pick':'フックピック',{'font-size':24,'font-weight':700,fill:C.muted});
      line(leader,205,79,markX,79,{stroke:C.stroke});
      line(leader,markX,79,markX,shaftY,{stroke:C.stroke});
      el(leader,'circle',{cx:markX,cy:shaftY,r:4,fill:ink});
    }
    return {x:tip,y};
  }

  // Only the oblique detail shows the broad face of the guide.
  function blade(g,x,y,length,m) {
    const b=el(g,'g',{'data-part':'guide-blade',transform:`translate(${x} ${y})`});
    // Both guides have a flat end and a channel along the broad face.
    const end=length-7;
    metalPath(b,`M0 -15H${end}L${length} -10V15H7L0 10Z`,m.brass,'#574226');
    metalPath(b,`M0 -7H${end}V0H0Z`,'#80531b','#704617',1);
    shine(b,`M0 1H${end}M1 -12H${end}`,'#ffefc3',1.6);
    const face=el(b,'g',{transform:`translate(${end} 0)`,'data-part':'guide-flat-end'});
    metalPath(face,'M0 -15L7 -10V15L0 10V0L3 2V-5L0 -7Z','#f5c36e','#694315',1.2);
    shine(b,`M8 11H${end-1}`,'#ffdb8b',1);
  }
  function turningTool(g,m,cutaway=false) {
    // The section enlarges the tip and shortens the exposed shank.
    // The tool moves as a unit, including the shoulder and both bevels.
    const shoulder=cutaway?236:344;
    metalPath(g,`M153 104H${shoulder}V128H153Z`,m.steel);
    shine(g,`M175 110H${shoulder-1}`,'#f7fcff',1.3);
    const blade=el(g,'g',{transform:`translate(${shoulder} 0) scale(${(406-shoulder)/62} 1) translate(-344 0)`});
    const taper=cutaway?358:375;
    const edge=[[344,104],[taper,111],[401,112],[406,114],[406,118],[401,120],[taper,121],[344,128]];
    el(blade,'polygon',{points:points(edge),fill:m.steel,stroke:ink,'stroke-width':1.2,
      'stroke-linejoin':'round','data-part':'turning-tip-side'});
    const collar=metalPath(blade,cutaway?'M346 104L350 103H354V129H350L346 128Z':'M350 104L357 103H362V129H357L350 128Z',m.face);
    collar.setAttribute('data-part','turning-shoulder');
    shine(blade,'M363 112H400L404 115','#f1fbff',1.5);
    shine(blade,'M364 119H400L404 117','#536874',1.5);
    metalPath(g,'M29 86Q36 73 52 73H130Q142 74 154 84L174 90V142L154 148Q142 158 130 159H52Q36 158 29 146Q20 118 29 86Z',m.grip,'#584324',2);
    for(const [y,h] of [[78,6],[98,10],[124,10],[148,6]]){
      metalPath(g,'M53 '+y+'h74l14 '+h/2+' -14 '+h/2+'H53q-10 -'+h/2+' 0 -'+h+'Z',y<116?'#db8827':'#955610','#7c500c',1);
      shine(g,'M54 '+(y+h)+'h72','#ffe39e',1);
    }
    metalPath(g,'M170 88H190L200 99V133L190 144H170Z',m.black);
    for(const x of [170,185])metalPath(g,'M'+x+' 89h4v54h-4Z',m.steel);
    metalPath(g,'M199 99H223L235 104V128L223 133H199Z',m.steel);
    shine(g,'M36 89Q40 77 60 77H125','#fff1c6',2);
  }
  function saw(g,m) {
    metalPath(g,'M23 104L31 99H111V133H31L23 128Z',m.black);
    shine(g,'M28 110H102','#8798a1',2);
    metalPath(g,'M92 75L112 59L186 50V182L112 173L92 157Z',m.black);
    for(const x of [103,112,165])shine(g,'M'+x+' 73v86','#748387',1);
    metalPath(g,'M166 50Q131 116 166 182H275V50Z',m.steel);
    for(let j=0;j<3;j++)shine(g,'M'+(175+j*4)+' 52q-30 64 0 128','#273f4a',1);
    metalPath(g,'M201 72H229Q237 72 237 79T229 86H201Q193 86 193 79T201 72Z',m.hollow);
    shine(g,'M203 87H229','#fff',1.5);
    metalPath(g,'M201 144H226Q234 144 234 150T226 156H201Q194 156 194 150T201 144Z',m.hollow);
    oval(g,275,116,28,66,m.face);
    oval(g,275,116,23,58,m.hollow);
    let rim=el(g,'g',{'data-part':'rear-teeth'});
    function tooth(angle) {
      const c=Math.cos(angle),s=Math.sin(angle);
      const pt=(a,b,k)=>[275+Math.cos(angle+a)*b+k,116+Math.sin(angle+a)*b*2.35];
      const outer=[pt(-.14,28,0),pt(-.16,28,12),pt(.05,28,12),pt(.12,28,0)];
      const edge=[outer[1],pt(-.16,24,12),pt(.05,24,12),outer[2]];
      el(rim,'polygon',{points:points(outer),fill:c<0?m.steel:'#98a6a9',stroke:ink,'stroke-width':1});
      el(rim,'polygon',{points:points(edge),fill:s<0?'#fffaf0':'#bcc7ca',stroke:ink,'stroke-width':1});
    }
    for(let i=-4;i<=4;i++)tooth(i*Math.PI/9);
    blade(g,271,116,140,m);
    const near=el(g,'g',{'data-part':'near-rim'});
    metalPath(near,'M276 50C237 50 237 182 276 182L276 174C245 174 245 58 276 58Z',m.steel);
    rim=el(g,'g',{'data-part':'saw-teeth'});
    for(let i=5;i<=13;i++)tooth(i*Math.PI/9);
  }
  function drill(g,m) {
    metalPath(g,'M22 140H149V158H22L17 153V145Z',m.steel);
    metalPath(g,'M129 52Q63 116 129 180H190V52Z',m.black);
    for(let x=131;x<159;x+=4)shine(g,'M'+x+' 55q-48 61 0 122','#53636a',1);
    oval(g,190,116,41,64,m.face);
    oval(g,190,116,36,59,m.black);
    oval(g,193,116,33,55,'#435559');
    oval(g,195,88,14,20,m.hollow);
    oval(g,184,149,13,17,m.hollow);
    blade(g,194,88,114,m);
    const bit=el(g,'g',{'data-part':'twist-bit'});
    metalPath(bit,'M185 139H395L411 149L395 159H185Z',m.steel);
    for(let x=211;x<382;x+=27){
      metalPath(bit,'M'+x+' 139q15 3 19 20h13q-4 -17 -20 -20Z',m.hollow,'#172832',.8);
      shine(bit,'M'+(x+1)+' 140q13 4 17 18','#eff5f3',1.2);
    }
    metalPath(bit,'M395 139L411 149L391 151Z',m.face);
  }
  function renderForce(svg,kind,lang) {
    const en=lang==='en';
    const name=en?['Turning tool','Hole saw','Guided drill']:['破壊用シリンダー回し','ホールソー','ガイド付きドリル'];
    const desc=en?['A molded handle with a short, grooved tip shaped like a key.','A toothed cup with a key-shaped guide in the center.','A round guide holds a guide blade and a spiral bit.']:
      ['金属の軸の先は短い鍵の形で、表と裏に溝があります。','筒の縁に刃が並び、中心に鍵の形をしたガイドがあります。','円形の金具にガイドとらせん状の刃が付いています。'];
    const m=plate(svg,name[kind],desc[kind]);
    castShadow(svg,215,194,179,13);
    const group=el(svg,'g',{'data-part':'force-'+kind,transform:'rotate(-10 220 116)'});
    [turningTool,saw,drill][kind](group,m);
  }

  function layer(parent,name) {
    return el(parent,'g',{'data-part':name});
  }
  // The top row compares the same lock in two projections. The bottom row
  // shows the attachment separately, at a scale suited to its silhouette.
  function onPhase(g,name,phases) {
    const a=layer(g,name);
    a.setAttribute('data-show',phases);
    return a;
  }
  function heading(g,x,y,label) {
    text(g,x,y,label,{'font-size':26,'font-weight':700,fill:C.muted});
  }
  function lossHatch(svg,scale=1) {
    const id='loss-'+(++titleSequence);
    const pattern=el(el(svg,'defs'),'pattern',{id,patternUnits:'userSpaceOnUse',width:13,height:13,patternTransform:`scale(${scale})`});
    el(pattern,'rect',{width:13,height:13,fill:'#ffcd92'});
    el(pattern,'path',{d:'M-2 15L15 -2M-2 2L2 -2M11 15L15 11',stroke:'#dc6c22','stroke-width':2.5});
    return 'url(#'+id+')';
  }
  function damage(g,d,fill='#ffebd5') {
    metalPath(g,d,fill,'#b64712',3).setAttribute('stroke-dasharray','6 4');
  }
  // The two examples are alternatives. A hole is circular in the end view
  // and a strip in the section. Only the affected metal is hatched.
  // One section for the turning-tool demo and both damage comparisons.
  // The lower part of the bar crosses the gap into the groove in the case.
  // Use the same aspect ratio as the key tab. The drawing of the case
  // is shorter here, but the tip still needs to meet the groove.
  const sectionWidth=217;
  const stackLength=(core().TIP-8)*STACK.sx;
  const stackThickness=core().BAR_SIZE*(STACK.side.guide-STACK.side.plug[0])/core().PLUG_RADIUS;
  const sectionHeight=Math.ceil(sectionWidth*stackThickness/stackLength);
  const sectionBarShape={x:30,y:283-sectionHeight,width:sectionWidth,height:sectionHeight};
  const remainingBarHeight=sectionHeight/2;
  const barLeaderY=sectionBarShape.y+remainingBarHeight/2;
  const barAtRadius=r=>([x,y])=>[x*r/core().PLUG_RADIUS,-y*r/core().PLUG_RADIUS];
  function barBreak() {
    const c=core();
    return -(c.DISC_BOTTOM+c.BAR_GAP+c.BAR_SIZE*remainingBarHeight/sectionHeight);
  }
  function brokenBar(at,lost) {
    const cut=barBreak();
    return points(core().barSection(0).map(([x,y])=>at([x,lost?Math.min(cut,y):Math.max(cut,y)])));
  }
  const bores = [
    {part:'bar-loss',phase:'1',cx:0,cy:101,y:sectionBarShape.y+remainingBarHeight,height:sectionBarShape.height-remainingBarHeight},
    {part:'housing-loss',phase:'2',cx:34,cy:110,y:284,height:31}
  ];
  function boreDetail(g,bar,loss) {
    // Magnify the original bar and its clipped hatch, including partial cuts.
    const id='bore-detail-'+(++titleSequence);
    bar.setAttribute('id',id+'-bar');
    loss.setAttribute('id',id+'-loss');
    const lens=el(g,'g',{'data-part':'bore-detail','aria-hidden':'true','pointer-events':'none'});
    shine(lens,'M-121 106L-19 101','#fff',6);
    shine(lens,'M-121 106L-19 101','#a33a0b',2);
    oval(lens,-174,107,53,53,'#f3f7f8',ink,2);
    const view=el(lens,'g',{transform:'translate(-174 107) scale(3) translate(0 -88)'});
    el(view,'use',{href:'#'+id+'-bar'});
    el(view,'use',{href:'#'+id+'-loss','data-part':'bore-detail-loss'});
  }
  function boreEnds(g,m,at,bar) {
    for(const {part,phase,cx,cy} of bores){
      // Keep the silhouette of the affected metal fixed as the circle grows.
      const id='loss-clip-'+(++titleSequence);
      const clip=el(el(g,'defs'),'clipPath',{id,clipPathUnits:'userSpaceOnUse'});
      const mask=part==='bar-loss'
        ? el(clip,'polygon',{points:brokenBar(at,true)})
        : el(clip,'path',{d:'M0 105A105 105 0 0 0 105 0H148V148H0Z'});
      mask.setAttribute('data-part',part+'-clip');
      const end=onPhase(g,part,phase);
      const loss=el(end,'circle',{cx,cy,r:18,fill:m.loss,'clip-path':'url(#'+id+')','data-part':'bore-end'});
      el(end,'circle',{cx,cy,r:18,fill:'none',stroke:'#b64712','stroke-width':2.5,'data-part':'bore-outline'});
      if(part==='bar-loss') boreDetail(g,bar,loss);
    }
  }
  function torque(g,x,y) {
    const path=el(g,'g',{transform:`translate(${x} ${y})`});
    for(const angle of [0,180]) {
      const arrow=el(path,'g',{transform:'rotate('+angle+')'});
      const d='M-57 -28Q-22 -78 49 -42L44 -55L67 -32L34 -29L43 -37Q-12 -65 -57 -28Z';
      metalPath(arrow,d,'#ba4510','#fff',2);
    }
  }
  function keySlot(g,x,y,m) {
    const slot=layer(g,'keyway');
    slot.setAttribute('transform',`translate(${x} ${y})`);
    el(slot,'rect',{x:-56,y:-12,width:112,height:24,rx:4,fill:m.hollow,stroke:ink,'stroke-width':3});
    shine(slot,'M-52 14H52','#fff',2);
    metalPath(slot,'M-33 -12h10v6h-10ZM23 12h10v-6H23Z',m.face);
  }
  function faceHousing(g,m) {
    const housing=layer(g,'housing');
    for(const [r,fill] of [[148,m.steel],[144,m.face],[137,'#dce6ea'],[105,m.hollow]]) {
      oval(housing,0,0,r,r,fill,ink,2);
    }
    for(const a of [45,135,225,315]) {
      const stud=el(housing,'g',{transform:'rotate('+a+')'});
      oval(stud,0,-121,8,8,m.steel);
      shine(stud,'M-5 -121H5','#203b44',2);
    }
  }
  function faceLock(svg,m,kind) {
    const g=el(svg,'g',{transform:'translate(235 205)'});
    faceHousing(g,m);
    const saw=kind===1;
    if(saw){
      const well=layer(g,'plug-window');
      oval(well,0,0,93,93,m.black);
      oval(well,0,0,71,71,m.hollow,'#7f929e',2);
      const rim=onPhase(g,'retainer','0');
      oval(rim,0,0,104,104,'none',m.steel,10);
      const cut=onPhase(g,'cut-ring','1 2');
      oval(cut,0,0,104,104,'none','#b64712',11);
      oval(cut,0,0,104,104,'none','#ffb267',5).setAttribute('stroke-dasharray','8 5');
    }
    const plug=saw?onPhase(g,'moving-plug','0 1'):layer(g,kind===2?'front-context':'plug');
    const face=saw?layer(plug,'plug-body'):plug;
    oval(face,0,0,97,97,m.face);
    oval(face,0,0,91,91,'none','#ffffff',1.5);
    keySlot(face,0,0,m);
    if(kind===0) {
      torque(onPhase(g,'torsion','1'),0,0);
      const bend=onPhase(g,'distortion','2');
      metalPath(bend,'M-61 -30L-39 -17L-9 -12L58 -12L63 29L40 15L10 13L-56 13Z',m.hollow,'#ba4510',5);
      shine(bend,'M-63 -35L-73 -50M-67 -24L-80 -27M67 34L79 46M65 21L80 24','#ba4510',4);
    }
    if(!saw) {
      const at=barAtRadius(97);
      drawBarGroove(svg,g,at);
      const bar=drawBarFront(g,at);
      if(kind===2)boreEnds(g,m,at,bar);
    }
  }

  // Both projections use the same centre line. Each end sits inside one
  // end of the 112-unit slot, leaving the centre of the opening visible.
  const gripReach=200;
  function forkFront(parent,x,y,m,withHandle) {
    const fork=el(parent,'g',{'data-part':'wrench-front',transform:`translate(${x} ${y})`});
    if(withHandle) {
      const width=120;
      metalPath(fork,'M-85 21H-46V37H-85Z',m.steel);
      toolGrip(fork,m,-gripReach,29,width,22,false).setAttribute('data-part','wrench-grip');
    }
    // Keep the projected bridge between the pick and the backup pin
    // in the section, where the pin is also visible.
    const bridge=withHandle ? fork : el(fork,'g',{transform:'scale(1 .32)'});
    metalPath(bridge,'M-57 5Q-57 -3 -49 -3H-45Q-38 -3 -38 5V19H38V5Q38 -3 45 -3H49Q57 -3 57 5V31L51 37H-51L-57 31Z',m.face,ink,2);
    metalPath(bridge,'M-57 26L-51 31H51L57 26V31L51 37H-51L-57 31Z',m.steel);
    shine(bridge,'M-54 6V25L-50 28H50L54 24V6','#f9feff',2);
    for(const dx of [-47,47]) {
      const end=el(fork,'g',{'data-part':'wrench-end',transform:`translate(${dx} 0)`});
      metalPath(end,'M-6 6V-5L-4 -7H4L6 -5V6Q0 10 -6 6Z',m.steel);
      shine(end,'M-3 4V-4H3','#fff',1.6);
    }
  }

  function renderToolFace(svg,state={}) {
    const en=state.lang==='en', visible=state.wrenchVisible!==false;
    const angle=n(clamp(state.angle,0,core().TURN));
    reset(svg,320,208,en?'Keyway from the front':'鍵穴を正面から見た図',
      visible ? (en?'The two tips of the wrench sit at opposite ends of the slot. The middle stays clear.':
        'レンチの二股の先が鍵穴の両端に重なり、中央は空いています。') :
        (en?'The keyway is a long, narrow slot. The wrench is hidden.':'細長い鍵穴だけが見えます。レンチは非表示です。'));
    const m=finishes(svg);
    el(svg,'rect',{width:320,height:208,fill:m.shadow});
    // Keep the keyway still when toggling the wrench. A rotated view
    // also needs vertical space for the far end of the grip.
    const rise=gripReach*Math.sin(angle*Math.PI/180);
    const scale=96/Math.max(96,rise);
    const face=el(svg,'g',{transform:`translate(212 104) scale(${scale})`});
    castShadow(face,0,93,93,10);
    faceHousing(el(face,'g',{transform:'scale(.635)'}),m);
    const plug=el(face,'g',{'data-part':'plug-turning',transform:`rotate(${angle})`});
    oval(plug,0,0,63,63,m.face);
    oval(plug,0,0,60,60,'none','#fff',1.3);
    keySlot(plug,0,0,m);
    if(visible) forkFront(plug,0,0,m,true);
  }

  function sideLock(svg,m,kind,en,cutaway=false,demo=false) {
    const saw=kind===1;
    const g=el(svg,'g',{transform:saw?'translate(290 0)':'translate(150 0)'});
    // The housing stays still when the plug separates.
    metalPath(g,'M0 86H310L320 96V307L310 317H0Z','#dce6ea',ink,2);
    metalPath(g,'M0 120H304V278H0Z',m.hollow);
    for(const y of [92,289]) {
      metalPath(g,`M0 ${y}h310v21H0Z`,m.steel);
      for(let i=0;i<6;i++)shine(g,`M${264+i*7} ${y}v21`,ink,1);
    }
    if(!saw)metalPath(g,'M27 278V287H250V278Z',m.hollow).setAttribute('data-part','case-groove');
    const body=layer(g,'moving-plug');
    metalPath(body,'M0 124H255L262 131V268L255 275H0Z','#f3f7f8',ink,2);
    metalPath(body,'M0 124H25V275H0Z',m.face);
    metalPath(body,'M25 127H255v9H25Z',m.steel);
    const c=core();
    // The separated plug carries its bar within the outline of the plug.
    const shape=saw?{...sectionBarShape,y:273-sectionHeight}:sectionBarShape;
    c.sample(c.KEYS.B,0).discs.forEach((d,i)=>{
      const x=37+24*i;
      const [fill,edge]=sideColors(d.side);
      if(i>0)metalPath(body,`M${x-9} 136h4v${shape.y-136}h-4Z`,C.spacer,C.spacerEdge);
      metalPath(body,`M${x} 141h14v37h-14ZM${x} 218h14v${shape.y-218-3}h-14Z`,fill,edge);
    });
    for(const y of [151,206])metalPath(body,`M27 ${y}H256v8H27Z`,m.steel);
    metalPath(body,'M-1 190H27V203H-1Z',m.hollow);
    const bar={x:sectionBarShape.x,width:sectionBarShape.width};
    for(const x of [shape.x+2,shape.x+shape.width-1]){
      zigzag(body,x,shape.y,shape.y-19,2.4,{'stroke-width':1.5},6);
    }
    const sectionBar=el(body,'rect',{...shape,rx:3,fill:C.bar,stroke:C.barEdge,'stroke-width':1.6,'data-part':'section-bar'});
    if(cutaway) {
      const missing=layer(body,'missing-section');
      el(missing,'rect',{...shape,y:shape.y+remainingBarHeight,height:shape.height-remainingBarHeight,
        fill:lossHatch(svg,.65),stroke:'#9d390c','stroke-width':2,'stroke-dasharray':'6 3'});
      return {bar:sectionBar,missing};
    }
    if(!saw && !demo) {
      heading(g,-127,205,en?'Slot':'鍵穴');
      shine(g,'M-62 197H-23',ink,2);
      if (kind===2) {
        heading(g,-127,barLeaderY+1,en?'Bar':'バー');
        const leader=`M-62 ${barLeaderY}H45`;
        shine(g,leader,'#fff',5);
        shine(g,leader,C.barEdge,2.2);
        oval(g,45,barLeaderY,2.8,2.8,'#fff',C.barEdge,1.6);
      } else {
        heading(g,121,354,en?'Bar':'バー');
        shine(g,`M113 346H86V${barLeaderY}`,C.barEdge,3);
        oval(g,86,barLeaderY,2.8,2.8,'#fff',C.barEdge,1.6);
      }
    }
    if(kind===0){
      // A rotation about the horizontal axis projects as a narrow arc here.
      const arc=onPhase(g,'torsion','1');
      const path='M18 254C-23 297 -25 104 17 140';
      shine(arc,path,'#fff',12);
      shine(arc,path,'#bd4612',7);
      metalPath(arc,'M7 122L31 150L-4 148L8 139Z','#bd4612','#fff',2);
      damage(onPhase(body,'distortion','2'),'M-3 173L26 188V215L-3 207Z');
    } else if(saw) {
      const rim=onPhase(g,'retainer','0');
      for(const y of [114,276])metalPath(rim,`M-1 ${y}h28v9h-28Z`,m.steel,ink,1);
      const ring=onPhase(g,'cut-ring','1 2');
      for(const y of [114,276])metalPath(ring,`M-1 ${y}h28v9h-28Z`,'#ffb267','#b64712',2);
      if(demo)return;
      const label=onPhase(g,'plug-label','0 1');
      heading(label,-236,205,en?'Plug':'内筒');
      shine(label,'M-161 197H-115L9 157',ink,2);
      oval(label,9,157,5,5,ink);
      heading(g,65,353,en?'Housing':'外筒');
      const loose=onPhase(g,'loose-label','2');
      heading(loose,-213,353,en?'Plug':'内筒');
      // The front plate leaves the housing with the plug. Keep the label
      // attached to its silver face, clear of the bar and the keyway.
      shine(loose,'M-180 325L-262 300V244','#fff',6);
      shine(loose,'M-180 325L-262 300V244',ink,2.5);
      oval(loose,-262,244,4,4,'#fff',ink,2).setAttribute('data-part','plug-label-point');
    } else {
      // The longitudinal cut through the bar leaves the upper edge visible.
      for(const {part,phase,y,height} of bores) {
        const section=onPhase(g,part,phase);
        el(section,'rect',{...bar,y,height,fill:m.loss,stroke:'#92360e','stroke-width':3,'data-part':'bore-section'});
        shine(section,`M${bar.x+2} ${y+height-2}h${bar.width-4}`,'#fff0d1',1.8);
      }
    }
  }
  // The horizontal guide shows only its thin edge in a strict side view.
  // Scale the end view to the side drawing using the two housing diameters.
  const guideCenterY=kind=>kind===1 ? 0 : -37;
  const endToSide=128/198, bitY=51, bitRadius=18;
  function guideEdgeOn(g,kind,x,length,m) {
    const y=116+guideCenterY(kind)*endToSide, half=11*endToSide;
    const edge=el(g,'g',{'data-part':'guide-blade',transform:`translate(${x} ${n(y)})`});
    el(edge,'rect',{x:0,y:n(-half),width:length,height:n(2*half),rx:1,
      fill:m.brass,stroke:'#574226','stroke-width':1.5,'data-part':'guide-edge-on'});
    shine(edge,`M0 -4H${length-2}`,'#ffefc3',1.4);
    shine(edge,`M${length-2} -4V4`,'#ffdb8b',1.2);
  }
  function attachmentSide(svg,m,kind,guideEnd) {
    const g=el(svg,'g',{'data-part':'attachment-side',transform:'translate(20 363) scale(1.36)'});
    if(kind===0) return turningTool(g,m);
    if(kind===1) {
      metalPath(g,'M29 103H128V129H29L23 124V108Z',m.black);
      metalPath(g,'M107 76L124 64H163V168H124L107 156Z',m.black);
      const start=guideEnd===undefined?228:279;
      guideEdgeOn(g,kind,start,(guideEnd??410)-start,m);
      metalPath(g,'M153 52H270V180H153L139 166V66Z',m.steel);
      for(let x=146;x<=160;x+=5)shine(g,`M${x} 62V170`,'#374c54',2);
      for(const y of [78,140])metalPath(g,`M188 ${y}h41a7 7 0 0 1 0 14h-41a7 7 0 0 1 0 -14Z`,m.hollow);
      for(let i=0;i<10;i++)metalPath(g,`M270 ${52+i*13}h14l-3 6l-11 5Z`,m.face);
    } else {
      let shaft=g;
      if(guideEnd!==undefined){
        // Keep the exterior opaque and let the hatching show through inside.
        const id='cut-bit-'+(++titleSequence);
        const mask=el(el(g,'defs'),'mask',{id,maskUnits:'userSpaceOnUse',x:-120,y:0,width:580,height:245});
        el(mask,'rect',{x:-120,y:0,width:311,height:245,fill:'#fff'});
        el(mask,'rect',{x:191,y:0,width:269,height:245,fill:'#fff',opacity:.22});
        shaft=el(g,'g',{mask:'url(#'+id+')'});
      }
      const bit=el(shaft,'g',{'data-part':'bit-side',transform:`translate(0 ${n(116+bitY*endToSide)}) scale(1 ${n(bitRadius*endToSide/9)})`});
      const rear=guideEnd===undefined?18:143, start=guideEnd===undefined?174:191;
      metalPath(bit,`M${rear} -9H401L413 0L401 9H${rear}Z`,m.steel);
      guideEdgeOn(g,kind,start,(guideEnd??301)-start,m);
      for(let i=0;i<7;i++){
        metalPath(bit,`M${203+27*i} -9q13 4 17 18h11q-6 -16 -18 -18Z`,m.hollow);
        shine(bit,`M${205+27*i} -9q12 4 17 17`,'#fff');
      }
      metalPath(g,'M99 52H191V180H99L91 172V60Z',m.black);
      for(let i=0;i<12;i++)shine(g,`M${105+i*5} 55v122`,'#5e737a',1.6);
      metalPath(g,'M173 52H191V180H173Z',m.steel);
    }
    return g;
  }
  function sawGuideEnd(guide,m) {
    // A recessed, flat mounting shoe and foreshortened flanks leave the
    // guide's full stepped profile in the foreground, above the dark cup.
    const foot=layer(guide,'guide-foot');
    oval(foot,4,31,49,15,'#071a20','none').setAttribute('opacity',.45);
    metalPath(foot,'M-38 -8H38L45 -1V27L35 36H-35L-45 27V-1Z',m.black,'#0c191f',2);
    shine(foot,'M-44 26L-34 34H34L44 26','#687c82',2);
    const shank=layer(guide,'guide-shank');
    metalPath(shank,'M-54 9L-32 28H32L54 9Z',m.bronze,'#583613',2);
    metalPath(shank,'M22 5H34L20 24H13Z','#824811','#512d0d',1.4);
    shine(shank,'M-51 11L-31 27M-34 11L-20 27M31 27L52 11','#ffe79b',2);
    const tip=metalPath(guide,'M-54 -11H-34V-5H-22V-11H54V11H34V5H22V11H-54Z','#f1b849','#593917',2.4);
    tip.setAttribute('data-part','guide-tip');
    shine(guide,'M-52 8V-9H-36V-3H-20V-9H52','#fff1bd',2.6);
    shine(guide,'M-51 9H20V3H36V9H52V-8','#b66c13',2);
    shine(guide,'M-15 -3H36','#ffdc85',2.5);
  }
  // Cross section of the short blade, shared by the end and motion views.
  function turningEnd(g,m) {
    const tip=metalPath(g,'M-28 -4H-22L-19 -1H-11L-8 -4H28L30 -2V2L28 4H22L19 1H11L8 4H-28L-30 2V-2Z',m.face,ink,1.2);
    tip.setAttribute('data-part','turning-tip-end');
  }
  // The section shows depth only. The end view shows rotation, with the
  // progress handle on a separate track outside the housing.
  const turnDrawings=new WeakMap();
  const TURN_TRAVEL=310+262/3-285;
  function motionDial(face) {
    const track=el(face,'g',{});
    shine(track,'M0 -158A158 158 0 0 1 158 0','#fff',12);
    shine(track,'M0 -158A158 158 0 0 1 158 0',ink,4);
    metalPath(track,'M145 -10L158 6L171 -10Z',ink);
    const handle=layer(track,'turn-handle');
    const dot=oval(handle,0,-157,18,18,'#b50e5d','#fff',3);
    shine(handle,'M-6 -163V-151M0 -163V-151M6 -163V-151','#fff',2);
    // Only the arc and the centre accept input. Leave room to scroll.
    shine(face,'M-16 -147A148 148 0 0 1 147 16','transparent',66).setAttribute('data-turn-drag','turn');
    oval(face,0,0,58,58,'transparent','none').setAttribute('data-turn-drag','turn');
    return {track,handle,dot};
  }
  function paintDial(v,insertion,cursor) {
    v.handle.setAttribute('transform',`rotate(${n(cursor)})`);
    v.track.setAttribute('opacity',insertion<1 ? .38 : 1);
    v.dot.setAttribute('fill',insertion<1?'#56666d':'#b50e5d');
  }
  function turnDrawing(side,front,en) {
    reset(side,640,354,en?'Tool travel in section':'断面で見る先端の位置',' ');
    const sm=finishes(side);
    const section=el(side,'g',{transform:'translate(160 -27)'});
    const {bar,missing}=sideLock(section,sm,0,en,true);
    const label={'font-size':26,'font-weight':700,'text-anchor':'middle'};
    const guide=el(side,'g',{});
    shine(guide,'M85 102H228M210 85L228 102L210 119','#b50e5d',8);
    text(guide,156,73,en?'Drag':'右にドラッグ',label);
    const depth=el(side,'g',{});
    shine(depth,'M310 49V28M310 39H397M397 49V28','#0a6864',4);
    text(depth,412,46,en?'About ⅓':'約1/3',{...label,'text-anchor':'start'});
    const slide=el(side,'g',{'data-turn-drag':'slide'});
    turningTool(slide,sm,true);
    el(slide,'rect',{x:3,y:34,width:410,height:164,fill:'transparent'});
    const anchorY=barLeaderY-27;
    shine(side,`M454 ${anchorY}V312H430`,C.text,3);
    oval(side,454,anchorY,2.8,2.8,'#fff',C.barEdge,1.6);
    text(side,418,322,en?'Locking bar':'ロッキングバー',{...label,'text-anchor':'end'});

    reset(front,380,354,en?'The plug and locking bar':'正面から見た内筒とバー',' ');
    const fm=finishes(front);
    const face=el(front,'g',{transform:'translate(190 177)'});
    faceHousing(face,fm);
    const at=barAtRadius(98);
    drawBarGroove(front,face,at);
    const plug=layer(face,'demo-plug');
    oval(plug,0,0,98,98,fm.face,ink,2);
    shine(plug,'M-6 -89H6L0 -76Z',ink,4);
    keySlot(plug,0,0,fm);
    const tip=el(plug,'g',{transform:'scale(1.66)'});
    turningEnd(tip,fm);
    const profile=drawBarFront(plug,at);
    // A single outline keeps the intact bar free of a seam at the break.
    const intact=profile.getAttribute('points');
    const c=core(),cut=barBreak();
    const shortened=brokenBar(at,false);
    const oldTip=el(plug,'polygon',{points:brokenBar(at,true),fill:'none',stroke:'#a33a0b','stroke-width':2,
      'stroke-dasharray':'3 2','data-part':'missing-tip-outline'});
    const [half,y]=at([c.BAR_HALF,cut]);
    const breakLine=shine(plug,`M${-half} ${y}l${half/2} -2l${half} 3l${half/2} -1`,'#bf4904',3);
    const dial=motionDial(face);
    const lens=layer(side,'tip-detail');
    const detail=([x,y])=>[115+x*27,277-27*(y-cut)];
    shine(lens,'M174 273L250 251H342','#fff',6);
    shine(lens,'M174 273L250 251H342','#a33a0b',2);
    oval(lens,115,277,66,66,'#f3f7f8',ink,2);
    el(lens,'polygon',{points:brokenBar(detail,false),fill:C.bar,stroke:C.barEdge,'stroke-width':2});
    el(lens,'polygon',{points:brokenBar(detail,true),fill:lossHatch(side),stroke:'#a33a0b','stroke-width':3,'stroke-dasharray':'7 4'});
    shine(lens,'M91 277l7 -3l14 5l14 -4l13 2','#a33a0b',4);
    const view={front,bar,slide,guide,depth,plug,tip,profile,intact,shortened,breakLine,oldTip,missing,lens,dial};
    turnDrawings.set(side,view);
    return view;
  }
  function renderTurnDemo(side,front,scene,lang,description) {
    if(scene.kind===1 || scene.kind===2)return renderCutting(side,front,scene,lang,description);
    let v=turnDrawings.get(side);
    if(!v || v.front!==front) v=turnDrawing(side,front,lang==='en');
    const {insertion,angle,cursor,phase}=scene;
    const holding=phase==='stop',lost=phase==='slip'||phase==='end';
    for(const svg of [side,front]) {
      const desc=svg.childNodes[1];
      if(desc.textContent!==description)desc.textContent=description;
    }
    const visible=(node,on)=>node.setAttribute('opacity',on?1:0);
    v.slide.setAttribute('transform',`translate(${n(285+TURN_TRAVEL*insertion-406*.69)} ${n(169.5-116*.69)}) scale(.69)`);
    visible(v.guide,insertion===0);
    visible(v.depth,insertion===1);
    visible(v.tip,insertion>25/TURN_TRAVEL);
    v.plug.setAttribute('transform',`rotate(${n(angle)})`);
    paintDial(v.dial,insertion,cursor);
    v.profile.setAttribute('points',lost?v.shortened:v.intact);
    for (const part of [v.breakLine,v.oldTip,v.missing,v.lens]) visible(part,lost);
    for(const part of [v.bar,v.profile]) {
      part.setAttribute('stroke',holding?'#be4500':C.barEdge);
      part.setAttribute('stroke-width',holding?3:part===v.bar?1.6:1.4);
    }
    v.bar.setAttribute('height',lost?remainingBarHeight:sectionBarShape.height);
  }
  function attachmentEnd(svg,m,kind) {
    const g=el(svg,'g',{'data-part':'attachment-end',transform:'translate(235 521)'});
    if(kind===0){
      // The ten shallow ridges surround the round handle. In this view
      // the short blade shows both channels in front of its shoulder.
      for(let i=0;i<10;i++){
        const grip=el(g,'g',{transform:'rotate('+i*36+')','data-part':'turning-ridge'});
        metalPath(grip,'M-14 -81L-10 -88H10L14 -81Z',m.grip,'#684322',1.5);
      }
      for(const [r,finish] of [[86,m.grip],[62,m.black],[34,m.steel]])oval(g,0,0,r,r,finish);
      metalPath(g,'M-46 -9L-38 -19H38L46 -9V9L38 19H-38L-46 9Z',m.steel);
      metalPath(g,'M-40 -10H-31L-24 -3H-15L-8 -10H40V10H31L24 3H15L8 10H-40Z',m.hollow);
      shine(g,'M-39 -11H-31L-24 -4H-15L-8 -11H39','#fff',1.5);
      turningEnd(g,m);
    } else {
      for(const [r,finish] of [[99,m.face],[93,m.black],[80,m.hollow]])oval(g,0,0,r,r,finish);
      if(kind===1){
        const rim=layer(g,'spinning-rim');
        for(let i=0;i<18;i++){
          const tooth=el(rim,'g',{transform:'rotate('+(20*i)+')'});
          metalPath(tooth,'M-13 -98L6 -100L13 -92L-9 -86Z',m.face);
          shine(tooth,'M-10 -96L5 -98','#fff',1.8);
        }
      } else {
        const tip=el(g,'g',{'data-part':'bit-end',transform:`translate(0 ${bitY})`});
        oval(tip,0,0,bitRadius,bitRadius,m.steel);
        const bit=layer(tip,'spinning-bit');
        metalPath(bit,'M-17 -3L-3 -17L2 1L17 3L3 17L-2 -1Z',m.hollow);
        shine(bit,'M-16 -3L-2 -1L3 16M16 3L2 1L-3 -16','#f6fbfb',1.4);
      }
      const y=guideCenterY(kind);
      const guide=el(g,'g',{'data-part':'guide-end',transform:'translate(0 '+y+')'});
      if(kind===1) return sawGuideEnd(guide,m);
      oval(guide,0,0,34,34,m.steel);
      metalPath(guide,'M-54 -11H-34V-5H-22V-11H54V11H34V5H22V11H-54Z',m.brass,'#593917',2);
      shine(guide,'M-52 0H52','#ffeeb7',2);
    }
  }

  // Horizontal movement is a playback control. It has no physical scale.
  // The plug, guides and shell keep their original local coordinates.
  const damageDrawings=new WeakMap();
  const travel=front=>front?210:220;
  function buildScrubber(svg,kind,front) {
    const w=front?470:640;
    const part=name=>svg.querySelector(`[data-part="${name}"]`);
    const carrier=layer(svg,'damage-carrier');
    const drawing=part(front?'attachment-end':'attachment-side');
    const tool=el(carrier,'g',{transform:front?'translate(0 -2)':'translate(95 140) scale(.72)'});
    tool.appendChild(drawing);
    const grip=el(carrier,'g',{transform:`translate(${w/2} 638)`});
    const left=metalPath(grip,'M-34 0L-21 -10V10Z','#096963','#096963');
    const right=metalPath(grip,'M34 0L21 -10V10Z','#096963','#096963');
    shine(grip,'M-8 -9V9M0 -9V9M8 -9V9','#096963',4);
    el(svg,'rect',{x:0,y:418,width:w,height:246,fill:'transparent','data-damage-drag':front?'front':'side'});
    const caption=text(svg,w-16,34,'',{'data-part':'damage-caption','font-weight':700,
      'text-anchor':'end','font-size':25,fill:'#974008'});
    const view={carrier,caption,left,right,...prepareChanges(svg,kind,front)};
    damageDrawings.set(svg,view);
    return view;
  }
  function prepareChanges(svg,kind,front) {
    const part=name=>svg.querySelector(`[data-part="${name}"]`);
    const view={};
    if(kind===1) {
      view.plug=part('moving-plug');
      view.rim=part('spinning-rim');
      const id='ring-progress-'+(++titleSequence);
      const mask=el(el(svg,'defs'),'clipPath',{id,clipPathUnits:'userSpaceOnUse'});
      view.reveal=front?el(mask,'path',{}):el(mask,'rect',{x:-3,y:100,height:200});
      view.ring=part('cut-ring');
      view.ring.setAttribute('clip-path','url(#'+id+')');
    } else {
      view.bit=part('spinning-bit');
      view.loss=bores.map(b=>part(b.part));
      if(front)view.detailLoss=part('bore-detail-loss');
      if(front)view.masks=bores.map(b=>part(b.part+'-clip'));
    }
    return view;
  }
  function drawScrubber(svg,kind,front,value,en) {
    const view=damageDrawings.get(svg)||buildScrubber(svg,kind,front);
    const partial=value!==0 && Math.abs(value)!==100;
    const label=kind===1 && value>0 ? (en?'Separating':'分離の途中') : (en?'Cutting':'削っている途中');
    view.caption.setAttribute('opacity',partial?1:0);
    const caption=partial?label:'';
    if(view.caption.textContent!==caption)view.caption.textContent=caption;
    view.left.setAttribute('opacity',value===-100 ? .2 : 1);
    view.right.setAttribute('opacity',value===100 ? .2 : 1);
    const x=n(value*travel(front)/200);
    view.carrier.setAttribute('transform',`translate(${x} 0)`);
    svg.setAttribute('data-position',value);
    paintChanges(svg,view,kind,front,value);
  }
  function paintChanges(svg,view,kind,front,value) {
    if(kind===1) {
      const cut=Math.min(1,(value+100)/100),out=Math.max(0,value)/100;
      if(front) {
        // Reveal the existing dashed ring without altering its outline.
        const a=2*Math.PI*cut;
        const path=cut===1?'M-120 -120H120V120H-120Z':
          `M0 0V-120A120 120 0 ${cut>.5?1:0} 1 ${n(Math.sin(a)*120)} ${n(-Math.cos(a)*120)}Z`;
        view.reveal.setAttribute('d',path);
        if(view.rim)view.rim.setAttribute('transform',`rotate(${n(cut*360)})`);
      } else {
        view.reveal.setAttribute('width',n(34*cut));
        view.plug.setAttribute('transform',`translate(${n(-275*out)} 0)`);
      }
      // Until the plug clears the housing, it still covers the opening.
      if(out>0 && out<.96)svg.setAttribute('data-separating','true');
      else svg.removeAttribute('data-separating');
    } else {
      const amount=Math.abs(value)/100;
      if(view.bit)view.bit.setAttribute('transform',`rotate(${n(360*amount)})`);
      for(const [i,b] of bores.entries()){
        const k=(i===0?value<0:value>0)?amount:1;
        const x=front?b.cx:sectionBarShape.x,y=front?b.cy:0;
        const transform=`translate(${x} ${y}) scale(${k} ${front?k:1}) translate(${-x} ${-y})`;
        view.loss[i].setAttribute('transform',transform);
        if(front && b.part==='bar-loss')view.detailLoss.setAttribute('transform',transform);
        if(front)view.masks[i].setAttribute('transform',`translate(${x} ${y}) scale(${1/k}) translate(${-x} ${-y})`);
      }
    }
  }
  // The side and front drawings share the same marks as the comparison.
  // The dot is a playback control, independent of the illustrated scale.
  const cuttingDrawings=new WeakMap();
  // Coordinates in the section illustration. The guide, cup and collar
  // move as one rigid assembly. The bit slides independently in the collar.
  const sawView={face:380,axis:172,scale:.73,back:256};
  const drillView={face:423,axis:172,scale:.63,back:256};
  function cuttingDrawing(side,front,kind,en) {
    const saw=kind===1;
    reset(side,640,354,en?'Side section and tool':'道具と錠前の断面図',' ');
    reset(front,380,354,en?'Front view of the changes':'正面から見た変化',' ');
    const sm=finishes(side),fm=finishes(front);
    if(!saw){sm.loss=lossHatch(side,.65);fm.loss=lossHatch(front,.55);}
    const {face:entry,axis,scale,back}=saw?sawView:drillView;
    const section=el(side,'g',{transform:`translate(${entry} ${axis}) scale(${scale}) translate(${saw?-290:-150} -196.5)`});
    sideLock(section,sm,kind,en,false,true);
    const unit=saw ? .92 : .85, nose=saw?284:191;
    const reach=scale*(saw?back*.8:back);
    const slide=el(side,'g',{'data-turn-drag':'slide'});
    const body=attachmentSide(slide,sm,kind,nose+reach/unit);
    const toolPose=`scale(${unit}) translate(${-nose} ${-116-guideCenterY(kind)*endToSide})`;
    body.setAttribute('transform',toolPose);
    const bit=body.querySelector('[data-part="bit-side"]');
    // Leave the seated guide visible when the bit fades to show the damage.
    const key=layer(side,'seated-guide');
    side.insertBefore(key,slide);
    key.setAttribute('pointer-events','none');
    const bladeHolder=el(key,'g',{transform:toolPose});
    bladeHolder.appendChild(body.querySelector('[data-part="guide-blade"]'));
    const hit=el(slide,'rect',{x:saw?-248:-236,y:-88,width:reach+(saw?248:236),height:181,fill:'transparent'});
    hit.setAttribute('data-part','guide-hit');
    const label={'font-size':25,'font-weight':700,'text-anchor':'middle'};
    const guide=el(side,'g',{});
    shine(guide,'M80 80H245M227 64L245 80L227 96','#b50e5d',7);
    text(guide,165,52,en?'Drag right':'右にドラッグ',label);
    const seated=layer(side,'guide-label');
    const leader=entry+reach-10;
    text(seated,entry+22,40,saw?(en?'Guide':'ガイド'):(en?'Fixed guide':'ガイドは固定'),label);
    const callout=`M${entry+106} 32H${leader}V${axis}`;
    shine(seated,callout,'#ffffff',6);
    shine(seated,callout,'#654617',2.4);
    oval(seated,leader,axis,4,4,'#fff','#654617',2);
    const pointer=layer(side,'bit-marker');
    metalPath(pointer,'M0 0L-10 15H10Z','#ad165a','#fff',1.6);
    const caption=text(side,319,326,'',label);
    const face=el(front,'g',{transform:'translate(190 177)'});
    const lock=el(face,'g',{transform:`scale(${saw?1:.80}) translate(-235 -205)`});
    faceLock(lock,fm,kind);
    const part=name=>front.querySelector('[data-part="'+name+'"]');
    const overlay=layer(face,'guide-in-slot');
    const blade=el(overlay,'g',{transform:saw?'scale(.94)':'scale(.75)'});
    metalPath(blade,'M-54 -11H-34V-5H-22V-11H54V11H34V5H22V11H-54Z',fm.brass,'#593917',2);
    shine(blade,'M-49 0H49','#ffeeb7',2);
    const edge=layer(face,'moving-edge');
    if(saw){
      oval(edge,0,0,104,104,'none',fm.steel,10);
      oval(edge,0,0,104,104,'none',ink,8).setAttribute('stroke-dasharray','5 13');
    }else{
      oval(edge,0,0,13,13,fm.steel,ink,1.5);
      metalPath(edge,'M-11 -3L-3 -11L2 1L11 3L3 11L-2 -1Z',fm.hollow);
    }
    const dial=motionDial(face);
    const effects=[prepareChanges(side,kind,false),prepareChanges(front,kind,true)];
    const view={kind,front,slide,guide,caption,dial,effects,overlay,edge,bit,unit,nose,
      key,reach,seated,pointer,detail:part('bore-detail')};
    cuttingDrawings.set(side,view);
    return view;
  }
  function renderCutting(side,front,scene,lang,description) {
    const {kind,wall,progress:p,insertion,cursor,cut,out}=scene;
    const en=lang==='en',saw=kind===1;
    let v=cuttingDrawings.get(side);
    if(!v || v.kind!==kind || v.front!==front)v=cuttingDrawing(side,front,kind,en);
    const phase=saw?(cut===0?0:out>0?2:1):(cut===0?0:wall?2:1);
    const value=saw?(out>0?100*out:100*(cut-1)):(wall?100:-100)*cut;
    const {face:entry,axis,scale}=saw?sawView:drillView;
    const x=entry-(v.reach+16)*(1-insertion);
    const active=insertion===1;
    const fade=saw?clamp((p-60)/10,0,1):clamp((p-92)/8,0,1);
    const guideOpacity=saw?1-fade:1;
    const pose=`translate(${n(x)} ${axis})`;
    v.slide.setAttribute('transform',pose);
    v.key.setAttribute('transform',pose);
    v.key.setAttribute('opacity',n(guideOpacity));
    v.seated.setAttribute('opacity',active?n(guideOpacity):0);
    v.overlay.setAttribute('opacity',n(clamp((x+v.reach-entry)/8,0,1)*guideOpacity));
    v.edge.setAttribute('opacity',active ? n(.85*(1-Math.min(1,cut*2))):0);
    v.pointer.setAttribute('opacity',!saw && active?n(1-fade):0);
    if(saw) {
      v.edge.setAttribute('transform',`rotate(${n(cut*360)})`);
    } else {
      const bore=bores[wall?1:0];
      v.edge.setAttribute('transform',`translate(${n(bore.cx*.8)} ${n(bore.cy*.8)}) rotate(${n(cut*360)})`);
      // The point remains flush with the collar until the guide stops.
      // Once the bit reaches the strip, its point follows the hatched edge.
      const approach=clamp((p-40)/4,0,1);
      const feed=scale*(sectionBarShape.x*approach+cut*sectionBarShape.width);
      const y=scale*(bore.y+bore.height/2-196.5);
      const tx=v.nose-413+feed/v.unit;
      const ty=y/v.unit+116+guideCenterY(kind)*endToSide;
      v.bit.setAttribute('transform',`translate(${n(tx)} ${n(ty)}) scale(1 ${n(bitRadius*endToSide/9)})`);
      v.pointer.setAttribute('transform',`translate(${n(x+feed)} ${n(axis+y+15)})`);
    }
    v.slide.setAttribute('opacity',n((1-(saw ? .52 : 0)*clamp((p-40)/10,0,1))*(1-fade)));
    v.guide.setAttribute('opacity',p===0?1:0);
    const caption=saw?
      (out>0?(en?'Plug separation':'内筒の分離'):(en?'Retaining ring':'内筒を支える輪')):
      wall?(en?'Groove wall':'外筒の溝の壁'):(en?'Locking bar':'ロッキングバー');
    if(v.caption.textContent!==caption)v.caption.textContent=caption;
    if(v.detail)v.detail.setAttribute('opacity',phase===1?1:0);
    paintDial(v.dial,insertion,cursor);
    for(const [i,svg] of [side,front].entries()){
      svg.setAttribute('data-phase',phase);
      svg.setAttribute('data-kind',kind);
      if(svg.childNodes[1].textContent!==description)svg.childNodes[1].textContent=description;
      paintChanges(svg,v.effects[i],kind,i===1,value);
    }
  }


  function projection(svg,kind,phase,lang,title,desc,front,value) {
    const key=kind+'-'+lang, en=lang==='en';
    if(svg.getAttribute('data-scene')!==key) {
      damageDrawings.delete(svg);
      svg.removeAttribute('data-position');
      svg.removeAttribute('data-separating');
      const w=front?470:640;
      reset(svg,w,664,title,desc);
      const m=finishes(svg);
      heading(svg,16,34,front?(en?'Lock · front':'錠前を正面から'):(en?'Lock · side section':'錠前を真横から（断面）'));
      if(kind===2)m.loss=lossHatch(svg,front ? .55 : 1);
      if(front)faceLock(svg,m,kind);
      else sideLock(svg,m,kind,en);
      el(svg,'rect',{x:0,y:373,width:w,height:291,fill:'#f3f7f8'});
      line(svg,0,373,w,373,{stroke:C.spacer,'stroke-width':2});
      heading(svg,16,408,front?(en?'Tool · end view':'道具を先端から'):(en?'Tool · side view':'道具を真横から'));
      if(front)attachmentEnd(svg,m,kind);
      else attachmentSide(svg,m,kind);
      svg.setAttribute('data-scene',key);
    }
    svg.setAttribute('data-phase',phase);
    if(front && kind===2)svg.querySelector('[data-part="bore-detail"]').setAttribute('opacity',phase===1?1:0);
    if(kind>0 && value!==undefined)drawScrubber(svg,kind,front,value,en);
    if(svg.childNodes[0].textContent!==title)svg.childNodes[0].textContent=title;
    svg.childNodes[1].textContent=(front ? (en?'Front. ':'正面。') : (en?'Side. ':'真横。'))+desc;
  }
  function renderDamage(svg,kind,phase,lang,title,desc,value) {
    projection(svg,kind,phase,lang,title,desc,true,value);
  }
  function renderForceSide(svg,kind,phase,lang,title,desc,value) {
    projection(svg,kind,phase,lang,title,desc,false,value);
  }
  // An enlarged profile: both grooves use exactly the same scale.
  function cutOutline(x,y,bottom,r,half,top) {
    return 'M'+(x-r)+' '+y+'h'+(2*r)+'V'+bottom+'H'+(x+half)+'V'+top+'H'+(x-half)+'V'+bottom+'H'+(x-r)+'Z';
  }

  // Use the same step-2 disc for all three profiles. Space the recesses
  // apart for legibility, keeping their widths and depths on one scale.
  function renderGrooveProfile(svg, mode, lang) {
    const c=core(), en=lang==='en';
    const disc=c.sampleTool(c.createToolState(mode)).discs.find(d=>d.step===2 && d.side==='R');
    const grooves=disc.grooves;
    // Seen from the front, a right disc has C on the left and A on the right.
    const names=[grooves.C?'C':null,'B',grooves.half?'half':grooves.A?'A':null];
    const label=name=>name==='half' ? (en?'Half cut':'半切り欠き') : (en?name:name+'溝');
    const caption=names.filter(Boolean).map(label).join(en?', ':'、');
    reset(svg,320,120,en?'Step 2, from left to right: '+caption:'段差2のディスク。左から'+caption);
    const m=finishes(svg,true), unit=56, edge=82;
    const ref=edge-c.CUT_DEPTH*unit;
    let outline='M10 9V'+edge;
    const recesses=[];
    names.forEach((name,i)=>{
      if(!name) return;
      const full=name==='B', trap=name==='half', x=58+i*102;
      const r=(full || trap ? c.CUT_WIDTH : DUMMY_WIDTH)*unit/2;
      const depth=full?c.CUT_DEPTH:trap?c.CUT_DEPTH/2:c.DUMMY_DEPTH;
      const top=edge-depth*unit;
      outline+=`H${x-r}V${top}H${x+r}V${edge}`;
      recesses.push({name,x,r,top});
    });
    outline+='H310V9Z';
    metalPath(svg,outline,C.rightEdge,C.rightEdge).setAttribute('transform','translate(0 4)');
    metalPath(svg,outline,m.amber,C.rightEdge,1.8);
    shine(svg,'M13 12H307','#fff0ca',1.5);
    line(svg,4,ref,316,ref,{stroke:ink,'stroke-width':2,'stroke-dasharray':'5 4'});
    for(const {name,x,r,top} of recesses) {
      const color=name==='B'?C.good:C.blocked;
      shine(svg,`M${x-r-2} 80V${top-2}H${x+r+2}V80`,'#fff0ca',1.5);
      line(svg,x-r,top,x+r,top,{stroke:color,'stroke-width':3,'data-groove':name});
      text(svg,x,109,label(name),{'text-anchor':'middle','font-size':18,'font-weight':700,fill:color});
    }
  }

  function renderCuts(svg, d, lang) {
    const en = lang === 'en', c = core();
    const title = en ? 'Compare the depth of the cut' : '溝の深さを比べる図';
    reset(svg, 310, 100, title, en ? 'The reference cut is on the left. The selected disc is on the right.' : '左が見本、右が選んだディスクです。');
    const unit=46, half=c.CUT_HALF*unit;
    for(const [x,h,name,[fill,stroke]] of [
      [77,c.CUT_DEPTH,en?'Full cut B':'見本のB溝',['#cdd3d5','#505f64']],
      [233,d.room,en?'Disc '+d.index:d.index+'番の溝',sideColors(d.side)]
    ]){
      const top=71-h*unit;
      el(svg,'path',{d:cutOutline(x,9,71,62,half,top),fill,stroke,'stroke-width':2});
      text(svg,x,93,name,{'font-size':17,'text-anchor':'middle','font-weight':700});
    }
    line(svg,25,71-unit*c.CUT_DEPTH,285,71-unit*c.CUT_DEPTH,{stroke:C.keyEdge,'stroke-width':2,'stroke-dasharray':'5 4'});
  }

  function lessonPins(g,m,label) {
    // Five key-pin lengths from Pin Tumbler Explorer. Change just one cut
    // so the same driver visibly bridges the boundary in the left section.
    const lengths = [7,5,8,6,7], unit = 5, shear = 79, floor = shear + 10*unit;
    const xs = lengths.map((_,i)=>56+21*i);
    for (const start of [0,170]) {
      const fits = start === 170;
      const side = el(g,'g',{transform:'translate('+start+' 0)','data-pin-state':fits?'aligned':'blocked'});
      const heights = lengths.map(len=>10-len);
      if (!fits) heights[1] = 2;
      const tips = heights.map(height=>floor-unit*height);
      castShadow(side,96,149,67,5);
      // Section through the housing, plug and keyway. Dark bores sit behind
      // the springs and pins, leaving a bright lip on the machined edges.
      metalPath(side,'M38 79V18L45 11H153L160 18V79Z',m.face);
      shine(side,'M40 76V19L46 13H152');
      metalPath(side,'M38 79H160V141L154 147H38Z',m.steel);
      metalPath(side,'M38 81H157V139H38Z','#bcd0d9',ink,1);
      metalPath(side,'M34 83L38 79V147L34 143Z',m.steel);
      for (const x of xs) {
        el(side,'rect',{x:x-8,y:16,width:16,height:87,rx:2,fill:m.hollow,stroke:ink});
        shine(side,'M'+(x+8.6)+' 18V76M'+(x+8.6)+' 82V101','#effaff');
      }
      metalPath(side,'M34 102H155V136H34Z',m.hollow);
      shine(side,'M35 137H156','#f6ffff');
      const cuts = xs.map((x,i)=>'L'+(x-3.5)+' '+tips[i]+'h7').join('');
      const key = 'M34 '+tips[0]+cuts+'L152 '+floor+'L148 135H34V139H30Q30 147 23 147H12Q5 147 5 140V107Q5 100 12 100H23Q30 100 30 108H34Z';
      metalPath(side,key,m.brass,C.keyEdge).setAttribute('data-part','pin-key');
      oval(side,16,123,5,6,C.bg,C.keyEdge,1.1);
      shine(side,'M8 112V107Q8 103 12 103H22M34 131H147','#fff0a6',1.3);
      shine(side,'M34 129H146','#805223',1.5);
      xs.forEach((x,i)=>{
        const split = tips[i]-unit*lengths[i], top = split-6*unit;
        const stack = el(side,'g',{transform:'translate('+x+' 0)','data-pin':i+1,'data-split':split});
        const pitch = (top-19)/5;
        let coil = 'M-5 19';
        for (let j=0;j<5;j++) coil+='l10 '+n(pitch*.66)+'q2 1 0 1.4l-10 '+n(pitch*.34-1.4);
        shine(stack,coil,'#8498a4',2.4).setAttribute('data-part','pin-spring');
        for (let j=0;j<5;j++) shine(stack,'M-5 '+n(19+j*pitch)+'l10 '+n(pitch*.66),'#eaf5fa',1.6);
        const upper = el(stack,'g',{transform:'translate(0 '+top+')','data-part':'driver-pin'});
        const driver = 'M-6 30V2L-4 0H4L6 2V30Z';
        metalPath(upper,driver,m.steel,C.leftEdge,1);
        metalPath(upper,driver,C.left,C.leftEdge,1).setAttribute('fill-opacity',.68);
        shine(upper,'M-3.5 3V27','#c1e4ff',1.7);
        shine(upper,'M4 3V27','#265676',1.5);
        const stem = tips[i]-split-11;
        const lower = el(stack,'g',{transform:'translate(0 '+split+')','data-part':'key-pin'});
        metalPath(lower,'M-6 0H6V'+stem+'L1 '+(stem+10)+'Q0 '+(stem+12)+' -1 '+(stem+10)+'L-6 '+stem+'Z',m.bronze,C.rightEdge,1.2);
        shine(lower,'M-3.5 3V'+stem+'l2.8 6','#ffecb1',1.5);
        shine(lower,'M4 2V'+stem,'#8d4b1b',1.6);
        line(lower,-6,0,6,0,{stroke:ink,'stroke-width':2});
        if (split!==shear) {
          el(stack,'rect',{x:-9,y:shear-6,width:18,height:split-shear+11,rx:4,fill:'none',stroke:C.blocked,'stroke-width':2.3,'data-part':'blocking-pin'});
          line(lower,-6,0,6,0,{stroke:'#ffeed5','stroke-width':3.5});
          line(lower,-6,0,6,0,{stroke:C.blocked,'stroke-width':1.8});
        }
      });
      // Leave a gap in the dashes at the centre of each pin.
      line(side,16.25,shear,160,shear,{stroke:'#fff','stroke-width':4,'stroke-dasharray':'6 4.5',opacity:.85});
      line(side,16.25,shear,160,shear,{stroke:C.shear,'stroke-width':2.6,'stroke-dasharray':'6 4.5','data-part':'pin-shear'});
      label(start+85,177,fits?'切れ目がそろう':'境目をまたぐ',fits?'Pins aligned':'Plug blocked',fits?C.good:C.blocked);
    }
  }

  function lessonDetainer(g,m,label) {
    // Section at disc 3 of Disc Detainer Explorer. The key takes up 36°
    // of play, then carries the disc through 54° before the sidebar enters.
    const radius = 105, gate = 18;
    const halfGate = 2*Math.asin(gate/(2*radius))*180/Math.PI;
    const point = (r,a)=>polar(r,a).map(n).join(' ');
    for (const cx of [85,255]) {
      const seated = cx===255, turn = seated ? 54 : 0, cut = turn-54;
      castShadow(g,cx,151,54,5);
      const face = el(g,'g',{transform:'translate('+cx+' 80) scale(.48)','data-detainer-state':seated?'seated':'offset'});
      const ring = (r,fill,edge=ink,width=2.5)=>oval(face,0,0,r,r,fill,edge,width);
      ring(151,m.face);
      ring(146,'none','#f8ffff',1.7);
      ring(137,'none','#657b84',1.3);
      ring(128,'#ccdee4');
      ring(123,'none','#f6ffff',2);
      ring(111,m.hollow);
      // The slot in the plug opens into a separate recess in the housing.
      metalPath(face,'M93 -16H136L145 -9V9L136 16H93Z',m.hollow,ink,2);
      shine(face,'M110 18H137L146 10','#ffffee',1.8);
      const rim = 'M'+point(radius,cut+halfGate)+'A105 105 0 1 1 '+point(radius,cut-halfGate)+'A18 18 0 0 0 '+point(radius,cut+halfGate)+'Z';
      const hole = 'M'+point(53,turn+180)+'A53 53 0 0 1 '+point(53,turn)+'Z';
      const disc = metalPath(face,rim+hole,m.bronze,'#68431a',2.6);
      disc.setAttribute('fill-rule','evenodd');
      disc.setAttribute('data-gate-angle',cut);
      disc.setAttribute('data-disc-angle',turn);
      shine(face,'M'+point(100,cut+12)+'A100 100 0 1 1 '+point(100,cut-12),'#ffe49d',2.3);
      shine(face,'M'+point(94,cut+13)+'A94 94 0 1 1 '+point(94,cut-13),'#9c641e',1.3);
      shine(face,'M'+point(105,cut-halfGate)+'A18 18 0 0 0 '+point(105,cut+halfGate),'#fff0ae',2);
      // A 144° key section in the semicircular opening. Its leading face
      // stays flush with the opening as both rotate around the same axis.
      const key = 'M0 0L'+point(51,turn-144)+'A51 51 0 0 1 '+point(51,turn)+'Z';
      metalPath(face,key,m.steel,C.leftEdge,2.2).setAttribute('data-key-angle',turn+36);
      metalPath(face,key,'#197bb0',C.leftEdge,2).setAttribute('fill-opacity',.66);
      shine(face,'M'+point(46,turn-140)+'A46 46 0 0 1 '+point(46,turn-4),'#bce9ff',2.5);
      shine(face,'M'+point(6,turn)+'L'+point(48,turn),'#fe861b',5);
      ring(4,ink,'none');
      oval(face,seated?105:131,0,13,13,m.green,C.barEdge,2.5).setAttribute('data-part','detainer-sidebar');
      oval(face,seated?102:128,-4,5,3,'#9deadd','none');
      ring(128,'none','#fff',5).setAttribute('stroke-dasharray','10 7');
      const shear = ring(128,'none',C.shear,3.8);
      shear.setAttribute('stroke-dasharray','10 7');
      if (!seated) {
        // The shaft ends at the base of the arrowhead, tangent to the arc.
        const arrow = el(face,'g',{transform:'rotate(7)'});
        shine(arrow,'M'+point(74,-144)+'A74 74 0 0 1 0 -74',ink,6);
        el(arrow,'polygon',{points:'0,-85 19,-74 0,-63',fill:ink});
      }
      label(cx,177,seated?'バーが入る':'切り欠きがずれる',seated?'Bar seated':'Gate offset',seated?C.good:C.blocked);
    }
  }

  // Use the same C-shaped plate and pivot as the key tab. The two examples
  // compare different key depths on ONE plate. They do not alter the lock.
  function renderGatePair(svg,kind,lang) {
    const en=lang==='en', wide=kind==='wide', second=wide?2:3;
    const title=wide ? (en?'One wide cut':'幅の広い切り欠きが1つ') :
      (en?'Two separate cuts':'深い切り欠きが2つ');
    reset(svg,360,272,title,en?
      `The same disc at key depths 1 and ${second}. The bar enters far enough in both views. The lower panels enlarge the framed area.`:
      `同じディスクを段差1と段差${second}で比較。下は枠の中の拡大図です。どちらもバーが必要な深さまで入ります。`);
    const m=finishes(svg,true);
    line(svg,180,9,180,264,{stroke:'#c6d4d8','stroke-width':1,'stroke-dasharray':'4 4'});
    for(const [k,depth] of [1,second].entries()){
      drawGateView(svg,m,1,second,wide,depth,90+180*k,en?'Depth '+depth:'段差'+depth);
    }
  }

  // One candidate plate for one contiguous group. The two end depths fix
  // its walls. Changing the key rotates this outline without recutting it.
  function renderGroupDisc(svg,group,depth,lang) {
    const low=group[0], high=group[group.length-1];
    const en=lang==='en', name=group.join(en?', ':'・');
    reset(svg,180,220,en?'Depth '+depth+' from ['+name+']':'段差'+depth+'（'+name+'の組）',
      en?'The lower view shows the cut and the seated bar at three times their size.':'下は切り欠きとバーを3倍に拡大した図です。');
    drawGateView(svg,finishes(svg,true),low,high,true,depth,90);
  }

  function drawGateView(svg,m,low,high,wide,depth,x,label) {
    const c=core(), pivot=c.DISC.pivot, angle=c.poseAngle('L',depth);
    const a=c.discShape('L',high), b=c.discShape('L',low);
    const i=a.parts.indexOf('cut'), j=b.parts.indexOf('cut');
    // For a continuous opening keep the two outside walls and join the
    // floors. For the separate cuts retain the intervening rim.
    const middle=wide?[]:a.points.slice(i+2,i+4).concat(b.points.slice(j,j+2));
    const outline=a.points.slice(0,i+2).concat(middle,b.points.slice(j+2));
    const floors=wide?[[a.points[i+1],b.points[j+2]]]:
      [a.points.slice(i+1,i+3),b.points.slice(j+1,j+3)];
    const panel=el(svg,'g',{'data-part':'gate-view','data-key-depth':depth,'data-angle':angle});
    const rotate=p=>c.rotateAbout(p,pivot,angle);
    if(label)text(panel,x,21,label,{'font-weight':700,'text-anchor':'middle','font-size':19});
    // The locking bar stays on the plug centerline as the plate swings.
    function draw(parent,scale,y,zoom) {
      const at=([px,py])=>[n(x+px*scale),n(y-py*scale)];
      const project=p=>at(rotate(p));
      const path='M'+points(outline.map(project))+'Z';
      metalPath(parent,path,m.blue,C.leftEdge,zoom?2:1.25)
        .setAttribute('data-part',zoom?'gate-detail':'gate-disc');
      for(const floor of floors){
        line(parent,...project(floor[0]),...project(floor[1]),
          {stroke:'#143c59','stroke-width':zoom?3:1.5,'data-part':'gate-floor'});
      }
      if(!zoom){
        for(const hole of a.holes){
          const center=project(hole.at);
          oval(parent,...center,hole.r*scale,hole.r*scale,'#f6fafb',C.leftEdge,1.15);
        }
        oval(parent,...at(pivot),c.DISC.rod*scale,c.DISC.rod*scale,m.steel,ink,1);
        const keyLeft=at([c.keyEdgeX('L',depth),c.KEY.thick]);
        metalPath(parent,'M'+keyLeft.join(' ')+'H'+(x+c.KEY.half*scale)+'v'+(2*c.KEY.thick*scale)+'H'+keyLeft[0]+'Z',m.brass,C.keyEdge,1);
      }
      drawBarFront(parent,at,1).setAttribute('fill',m.green);
    }
    const unit=6, y=label?87:69, top=label?170:152;
    // Keep the entire opening in frame, even at the extreme of a five-depth
    // group. In the live comparison all candidates use the same scale.
    const zoom=unit*(label?5:3), h=label?96:62, w=166;
    const focus=c.DISC_BOTTOM-(label ? .35 : .6);
    const center=y+unit*focus;
    draw(panel,unit,y,false);
    const box={x:x-w*unit/(2*zoom),y:center-h*unit/(2*zoom),width:w*unit/zoom,height:h*unit/zoom,rx:2};
    el(panel,'rect',{...box,fill:'none',stroke:'#fff','stroke-width':3});
    el(panel,'rect',{...box,fill:'none',stroke:C.selected,'stroke-width':1.6});
    for(const s of [-1,1])line(panel,x+s*w*unit/(2*zoom),center+h*unit/(2*zoom),x+s*w/2,top,
      {stroke:C.stroke,'stroke-width':1.2});
    const id='gate-lens-'+(++titleSequence);
    const rect={x:x-w/2,y:top,width:w,height:h,rx:6};
    const clip=el(el(panel,'defs'),'clipPath',{id});
    el(clip,'rect',rect);
    const lens=el(panel,'g',{'clip-path':'url(#'+id+')','data-part':'gate-lens'});
    el(lens,'rect',{...rect,fill:'#edf4f6'});
    draw(lens,zoom,top+h/2-focus*zoom,true);
    el(panel,'rect',{...rect,fill:'none',stroke:C.stroke,'stroke-width':1.4});
  }

  // Each enlarged opening is shown empty, at one common scale. The dashed
  // line is the full cut's floor, not the travel limit of the bar.
  function renderGateDepths(svg,lang) {
    const c=core(), en=lang==='en', scale=52, edge=70;
    reset(svg,360,104,en?'Groove depths':'溝の深さを比べる',en?
      'Only the full cut reaches the dashed line. The dummy groove and the half cut are shallower.':
      '破線に届くのは本物の切り欠きだけです。ダミーの溝と半切り欠きは浅く、破線に届きません。');
    const m=finishes(svg,true);
    const samples=[
      [60,c.CUT_WIDTH,c.CUT_DEPTH,en?'Full cut B':'本物のB溝'],
      [180,DUMMY_WIDTH,c.DUMMY_DEPTH,en?'Dummy':'ダミー溝'],
      [300,c.CUT_WIDTH,c.CUT_DEPTH/2,en?'Half cut':'半切り欠き']
    ];
    for(const [x,width,depth,name] of samples){
      const half=width*scale/2, top=edge-depth*scale;
      const group=el(svg,'g',{'data-part':'depth-sample','data-width':width,'data-depth':depth});
      metalPath(group,cutOutline(x,5,edge,50,half,top),m.blue,C.leftEdge);
      line(group,x-half,top,x+half,top,{stroke:depth===c.CUT_DEPTH?C.good:C.blocked,'stroke-width':4});
      text(group,x,94,name,{'font-size':18,'text-anchor':'middle','font-weight':700});
    }
    const ref=edge-c.CUT_DEPTH*scale;
    line(svg,3,ref,357,ref,{stroke:'#fff','stroke-width':2.5});
    line(svg,3,ref,357,ref,{stroke:ink,'stroke-width':2,'stroke-dasharray':'6 4','data-part':'depth-reference'});
  }

  // The illustrated fifth slot is the same in the key, lens and disc.
  function renderCountEdge(svg,{lang,side,depth=2}) {
    const c=core(), en=lang==='en', left=side==='L';
    const color=left?'#185789':'#984506';
    const name=en?(left?'Left edge of key':'Right edge of key'):(left?'鍵の左の縁':'鍵の右の縁');
    reset(svg,390,264,name,en?
      'The ring on the full key marks the edge shown in the magnifier. The matching dot on the front section is where the disc touches the key.':
      '鍵全体の丸で囲んだ縁を中央で拡大しています。正面の断面にも、ディスクが鍵に当たる位置に同じ色の点があります。');
    const metal=finishes(svg,true),slot=4,pos=c.POSITIONS[slot];
    // Leave both neighbors uncut so the highlighted slopes are easy to read.
    // The other cuts give the full key its familiar silhouette in both examples.
    const steps=c.LOCK.steps.slice(),sides=c.LOCK.sides.slice();
    steps[slot-1]=steps[slot+1]=0;
    steps[slot]=depth;
    sides[slot]=side;
    const key=c.keyFromCuts(steps.map((value,i)=>({side:sides[i],depth:value})));
    const lock={sides,steps};
    const m=model({key,lock,insertion:1,bar:false});
    const disc=m.sample.discs[slot];
    const x=298,y=132,unit=6.65,radius=unit*12.6;
    const clipId='count-plug-'+(++titleSequence);
    const clip=el(el(svg,'defs'),'clipPath',{id:clipId});
    el(clip,'circle',{cx:x,cy:y,r:radius});
    const frame=el(svg,'g',{'clip-path':'url(#'+clipId+')','data-part':'count-disc','data-side':side,'data-depth':depth});
    const view=el(frame,'g',{transform:'translate('+x+' '+y+') scale('+unit/FACE.s+') translate('+-FACE.cx+' '+-FACE.cy+')'});
    const {scene}=drawFrontSection(view,m,disc,0);
    const part=id=>scene.querySelector('[data-part="'+id+'"]');
    part('housing-front').setAttribute('fill',metal.face);
    part('spacer-front').setAttribute('fill','#f0f5f6');
    part('shear-line-front').setAttribute('stroke',C.stroke);
    part('shear-line-front').removeAttribute('stroke-dasharray');
    part('disc-front').setAttribute('fill',left?metal.blue:metal.amber);
    part('key-section').setAttribute('fill',metal.brass);
    part('key-contact-edge').setAttribute('stroke',color);
    part('key-contact').setAttribute('fill',color);
    part('tumbler-spring').setAttribute('stroke',ink);
    for(const id of ['backup-pin','axis-rod']){
      part(id).setAttribute('fill',metal.steel);
      part(id).setAttribute('stroke',ink);
      part(id).setAttribute('stroke-width',1.3);
    }
    // The lens uses the same outline as the full key. In this projection
    // the tip is up, and the left edge lies on the viewer's left.
    const keyX=40,keyY=91,scale=1,lensX=146,lensY=132,r=61,zoom=5.4;
    const sign=c.sign(side), edge=-sign*(KEY_HALF-depth*KEY_STEP);
    const focus=keyX+edge*scale, focusR=r*scale/zoom;
    const flatKey=(parent,cx,cy,size)=>{
      const g=el(parent,'g',{transform:'translate('+n(cx)+' '+cy+') rotate(-90) scale(1 -1)'});
      const body=keyShape(g,key,-pos*size,0,size,{small:true});
      body.querySelector('[data-part="key-blade"]').setAttribute('fill','#edc76b');
      // Reflections along the flat face and the rim of the bow.
      const h=(pos-c.TIP+10)*size, t=(pos-2)*size;
      line(g,h,-2*size,t,-2*size,{stroke:'#fff1bd','stroke-width':3*size});
      line(g,h,.4*size,t,.4*size,{stroke:'#c69332','stroke-width':1.2*size});
      el(g,'rect',{x:(-pos-58)*size,y:-21*size,width:42*size,height:42*size,rx:7*size,
        fill:'none',stroke:'#aa7729','stroke-width':1.3*size});
      line(g,(-pos-36)*size,-14*size,(-pos-36)*size,14*size,{stroke:'#fff1bd','stroke-width':3*size});
      line(g,(-pos-30)*size,-14*size,(-pos-30)*size,14*size,{stroke:'#fff1bd','stroke-width':3*size});
    };
    // Draw the two common tangents behind the glass and the smaller ring.
    const dx=lensX-focus,dy=lensY-keyY;
    const angle=Math.atan2(dy,dx), spread=Math.acos((focusR-r)/Math.hypot(dx,dy));
    const rays=[angle-spread,angle+spread].map(a=>[
      [focus+focusR*Math.cos(a),keyY+focusR*Math.sin(a)],
      [lensX+r*Math.cos(a),lensY+r*Math.sin(a)]
    ]);
    const guide=el(svg,'g',{'data-part':'count-zoom-guide'});
    el(guide,'polygon',{points:points([...rays[0],...rays[1].slice().reverse()]),fill:color,opacity:.09});
    for(const [a,b] of rays)line(guide,...a,...b,{stroke:color,'stroke-width':1.6});
    const full=el(svg,'g',{'data-part':'count-whole-key','data-slot':slot+1});
    flatKey(full,keyX,keyY,scale);
    oval(full,focus,keyY,focusR,focusR,'none','#fff',5);
    oval(full,focus,keyY,focusR,focusR,'none',color,2.5).setAttribute('data-part','count-source-ring');
    oval(full,focus,keyY,3.6,3.6,color,'#fff',1.4);

    const lensId='count-lens-'+(++titleSequence);
    const lensClip=el(el(svg,'defs'),'clipPath',{id:lensId});
    el(lensClip,'circle',{cx:lensX,cy:lensY,r});
    oval(svg,lensX,lensY,r+3,r+3,'#fff','#fff',1);
    const face=el(svg,'g',{'data-part':'count-flat-face','clip-path':'url(#'+lensId+')'});
    oval(face,lensX,lensY,r,r,left?'#edf6ff':'#fff4e6','none',0);
    const px=lensX-edge*zoom, inner=lensX, outer=px-sign*KEY_HALF*zoom, other=2*px-outer;
    flatKey(face,px,lensY,zoom);
    const flat=c.CUT_FLAT*zoom, ramp=(c.POSITIONS[slot+1]-pos-c.CUT_FLAT)*zoom;
    const profile=[[outer,lensY-ramp],[inner,lensY-flat],[inner,lensY+flat],[outer,lensY+ramp]];
    el(face,'rect',{x:n(Math.min(inner,other)),y:lensY-5,width:n(Math.abs(inner-other)),height:10,
      fill:color,'fill-opacity':.13,'data-part':'count-key-band'});
    if(depth)line(face,outer,lensY-ramp,outer,lensY+ramp,{stroke:'#687980','stroke-dasharray':'4 5'});
    el(face,'polyline',{points:points(profile),fill:'none',stroke:color,'stroke-width':5,'stroke-linejoin':'round','data-part':'count-edge-profile'});
    oval(svg,lensX,lensY,r,r,'none',color,3).setAttribute('data-part','count-lens-ring');
    const contact=x+unit*c.keyEdgeX(side,depth);
    for (const [tx,ty,start] of [[inner,lensY,185],[contact,y,249]]) {
      const d='M'+start+' 37 L'+n(tx)+' '+(ty-28)+' V'+ty;
      shine(svg,d,'#fff',5);
      shine(svg,d,color,2.3);
      oval(svg,n(tx),ty,7,7,color,'#fff',2);
      oval(svg,n(tx),ty,2,2,'#fff','none',0);
    }
    el(svg,'rect',{x:119,y:4,width:196,height:35,rx:9,fill:color});
    const center={'text-anchor':'middle','font-weight':700,'font-size':18};
    text(svg,217,28,name,{...center,fill:'#fff','data-part':'count-edge-name'});
    text(svg,45,248,en?'Full key':'鍵全体',center);
    text(svg,lensX,248,en?'Zoom':'縁を拡大',{...center,fill:color,'data-part':'count-zoom-label'});
    text(svg,x,248,en?'Front section':'正面から見た断面',center);
  }

  // Use the same front section as the key tab, without its callouts.
  // Each circular view is cropped just outside the plug to keep the disc large.
  function lessonFace(g, metal, x, y, radius, index, inserted, returning) {
    const c = core(), m = model({ key:c.KEYS.B, insertion:inserted ? 1 : 0 });
    const disc = m.sample.discs[index], unit = radius / 13.4;
    const at = ([a,b]) => [n(x+a*unit), n(y-b*unit)];
    const clipId = 'lesson-face-' + (++titleSequence);
    const clip = el(el(g,'defs'),'clipPath',{id:clipId});
    el(clip,'circle',{cx:x,cy:y,r:radius});
    oval(g,x,y,radius+1,radius+1,metal.face,C.stroke,1.5);
    const frame = el(g,'g',{'clip-path':'url(#'+clipId+')','data-part':returning?'spring-after':'disc-section','data-step':disc.step,'data-index':index});
    const view = el(frame,'g',{transform:'translate('+x+' '+y+') scale('+unit/FACE.s+') translate('+-FACE.cx+' '+-FACE.cy+')'});
    const {scene} = drawFrontSection(view,m,disc,0);
    const part = id => scene.querySelector('[data-part="'+id+'"]');
    part('housing-front').setAttribute('fill',metal.face);
    part('spacer-front').setAttribute('fill','#e0e8eb');
    part('disc-front').setAttribute('fill',disc.side === 'L' ? metal.blue : metal.amber);
    for (const id of ['backup-pin','axis-rod']) {
      part(id).setAttribute('fill',metal.steel);
      part(id).setAttribute('stroke',ink);
      part(id).setAttribute('stroke-width',1.8);
    }
    part('bar-front').setAttribute('fill',metal.green);
    if (inserted) part('key-section').setAttribute('fill',metal.brass);
    const wire = part('tumbler-spring');
    wire.setAttribute('stroke-width',4);
    wire.setAttribute('stroke',returning ? '#b21468' : ink);
    if (returning || inserted) {
      // The two comparisons start from opposite states: key in (03), key out (05).
      const before = c.discPose(disc.side,disc.step,returning ? 0 : c.REST);
      el(frame,'polygon',{points:points(before.points.map(at)),fill:'none',stroke:'#344f60','stroke-width':1.6,'stroke-dasharray':'4 3','data-part':returning?'spring-before':'before-insertion'});
    }
    if (returning) {
      wire.setAttribute('data-part','spring-wire');
      const tip = [[-48,-4],[-10,-4],[-10,-10],[5,0],[-10,10],[-10,4],[-48,4]];
      el(frame,'polygon',{points:points(tip.map(([dx,dy])=>[x+c.sign(disc.side)*dx,y+dy])),fill:'#c21d7d',stroke:'#fff','stroke-width':1.8,'stroke-linejoin':'round','data-part':'spring-return'});
    }
    return { at, cut:at(c.cutCenter(disc.side,disc.step,disc.depth)), pivot:at(c.pivotOf(disc.side)), disc };
  }

  function lessonParts(g,m,label) {
    const c=core(), face=lessonFace(g,m,162,95,88,0,false,false);
    const leader=(a,b,target)=>{
      line(g,a,b,...target,{stroke:'#fff','stroke-width':4});
      line(g,a,b,...target,{stroke:ink,'stroke-width':1.7});
      oval(g,...target,3,3,ink,'#fff',1);
    };
    leader(44,49,face.at(polar(c.DISC.spring.radius,143)));
    leader(262,39,face.pivot);
    leader(248,159,face.cut);
    label(43,40,'バネ','Spring');
    label(294,43,'回転軸','Pivot');
    label(289,165,'切り欠き','Cut');
  }

  function lessonPair(g,m,label,returning) {
    const c=core();
    for (const [x,index] of [[85,6],[255,returning ? 1 : 7]]) {
      const {cut,disc}=lessonFace(g,m,x,80,72,index,!returning,returning);
      if (returning) {
        const left=disc.side==='L';
        label(x,177,left?'左の背は右へ':'右の背は左へ',left?'Back moves right':'Back moves left');
      } else {
        const angle=Math.abs(c.swingAngle(disc.side,disc.depth))+'°';
        oval(g,...cut,9,9,'none','#fff',4.5);
        oval(g,...cut,9,9,'none','#b21468',2.5).setAttribute('data-part','aligned-cut');
        label(x,177,'段差'+disc.step+'　'+angle,'Step '+disc.step+' · '+angle);
      }
    }
  }

  function lessonCam(g,metal,label) {
    const c=core(), m=model({key:c.KEYS.B,insertion:1});
    // Keep the plug upright, as in the close-up on the key tab. The groove
    // of the housing moves away while the bar rises into the aligned cut.
    for (const [cx,angle] of [[81,0],[259,c.BAR_WEDGE]]) {
      const rect={x:cx-74,y:8,width:148,height:143,rx:9};
      const id='cam-window-'+(++titleSequence);
      el(el(el(g,'defs'),'clipPath',{id}),'rect',rect);
      const detail=el(g,'g',{'clip-path':'url(#'+id+')','data-part':'cam-detail'});
      const centerY=FACE.cy+10.15*FACE.s;
      const view=el(detail,'g',{transform:'translate('+cx+' 79) scale(2.45) translate('+-FACE.cx+' '+-centerY+') rotate('+-angle+' '+FACE.cx+' '+FACE.cy+')'});
      const {scene}=drawFrontSection(view,m,m.sample.discs[0],angle);
      for (const [id,fill] of [['housing-front',metal.face],['bar-front',metal.green],['disc-front',metal.blue]]) {
        const part=scene.querySelector('[data-part="'+id+'"]');
        part.setAttribute('fill',fill);
        part.setAttribute('stroke-width',.82);
      }
      scene.querySelector('[data-part="shear-line-front"]').setAttribute('stroke-width',1.1);
      // The coil sits behind this section. Avoid a dashed coil inside the empty cut.
      scene.querySelector('[data-part="bar-spring-front"]').remove();
      el(g,'rect',{...rect,fill:'none',stroke:C.stroke,'stroke-width':1.6});
      label(cx,177,angle?'切り欠きに入る':'回す前',angle?'Bar in the cut':'Before turning');
    }
    el(g,'polygon',{points:'158,76 168,76 168,69 182,79 168,89 168,82 158,82',fill:C.good});
  }

  // The keyhole faces down in the plan and left in the side section.
  // Keep the opening visible inside the same ring in both drawings.
  function lessonEntry(g,label,cx,cy,x,y) {
    const color='#ad155f', r=12.5;
    const leader=`M${cx} ${cy+r}V${y-21}H${x}V${y-18}`;
    shine(g,leader,'#fff',4);
    oval(g,cx,cy,r,r,'none','#fff',5);
    shine(g,leader,color,2);
    oval(g,cx,cy,r,r,'none',color,2.5).setAttribute('data-part','lesson-entry-ring');
    label(x,y,'入口','Entry',color).setAttribute('data-part','lesson-entry-label');
  }

  // Keep the same section, cuts and contact points as in the working model.
  // Take only the visible parts of one view, leaving its controls behind.
  function lessonStack(g,m,label,kind,en) {
    const c=core(), S=STACK, top=kind==='sides', clicks=kind==='clicks';
    const key=top?c.KEYS.B:c.KEYS.A;
    const stop=kind==='bar'?c.stopAngle(c.sample(key,1)):null;
    const source=document.createElementNS(NS,'svg');
    renderStack(source,{key,insertion:clicks?0:1,angle:stop?stop.angle:0,
      markSelected:false,showBlockers:!!stop,lesson:true,hideTurnNote:true,lang:en?'en':'ja'});

    // Show the whole bow from below. In the section, shorten the handle
    // outside the lock to leave room for all nine columns and the two coils.
    const view=top?S.top:S.side, left=top?108:61, y=top?42:32;
    const k=(332-left)/(S.end-S.x0), xAt=i=>left+k*S.sx*c.POSITIONS[i];
    const scene=el(g,'g',{'data-part':top?'lesson-underside':'lesson-section',
      transform:`translate(${left} ${y}) scale(${k}) translate(${-S.x0} ${-view.housing[0]})`});
    const parts=top?['housing-top','plug-top','spacer-top','bar-track']:
      ['housing-side','plug-side','bar-groove-side','spacer-side','rod-side',
       'tumbler-spring-side','pin-side','bar-line','bar-spring-side','bar-side'];
    for(const node of Array.from(source.childNodes)) {
      const part=node.getAttribute('data-part');
      if(parts.includes(part)||node.getAttribute(top?'data-disc-top':'data-disc')) {
        scene.appendChild(node);
        if(['housing-side','housing-top','spacer-side','spacer-top'].includes(part))node.setAttribute('fill',m.face);
        if(part==='bar-groove-side')node.setAttribute('fill',hatch(g,'lesson-groove-'+(++titleSequence)));
        if(part==='pin-side')node.setAttribute('fill',m.steel);
        if(node.getAttribute('data-disc')) {
          const finish=node.getAttribute('data-side')==='L'?m.blue:m.amber;
          for (const name of ['disc-head','disc-arm']) {
            node.querySelector('[data-part="'+name+'"]').setAttribute('fill',finish);
          }
        }
        if(node.getAttribute('data-blocked')==='true') {
          const arm=node.querySelector('[data-part="disc-arm"]');
          arm.setAttribute('stroke',C.blocked);
          arm.setAttribute('stroke-width',3.5);
        }
        if(part==='tumbler-spring-side')node.setAttribute('stroke','#ad155f');
        if(part==='bar-side') {
          node.querySelector('[data-part="bar-name"]').remove();
          const bar=node.querySelector(':scope > rect');
          bar.setAttribute('fill',m.green);
          bar.setAttribute('stroke-width',2.5);
        }
        if(part==='plug-side') {
          // The entrance in section, between the upper wall and the pin.
          metalPath(scene,'M560 59H573V148H560Z M560 174H573V261H560Z',m.face);
          metalPath(scene,'M560 148H573V174H560Z',m.hollow).setAttribute('data-part','lesson-slot');
        }
        if(node.getAttribute('data-disc-top')) {
          const dot=node.querySelector('[data-part="key-contact"]');
          dot.setAttribute('r',8);
          dot.setAttribute('stroke-width',3);
        }
      } else if(top&&part==='key-shape') {
        const shape=el(scene,'g',{'data-part':'key-shape'});
        const blade=node.querySelector('[data-part="key-blade"]');
        blade.setAttribute('fill',m.brass);
        blade.removeAttribute('fill-opacity');
        shape.appendChild(blade);
        shape.appendChild(node.querySelector('[data-part="key-bow-hole"]'));
      } else if(kind==='bar'&&part==='key-edge-on') {
        const shaft=node.querySelector('[data-part="key-thin"]');
        shaft.setAttribute('fill',m.brass);
        scene.appendChild(shaft);
        metalPath(scene,'M464 150H512L519 154V166L512 170H464Q458 170 458 164V156Q458 150 464 150Z',m.brass,C.keyEdge);
      }
    }
    if(clicks) {
      const pick=el(scene,'g',{'data-part':'lesson-pick','data-index':c.COUNT-1});
      tools(pick,S.x0+S.sx*c.POSITIONS[c.COUNT-1]);
      const x=xAt(c.COUNT-1), tip=y+k*(S.side.guide-S.side.housing[0]);
      for(const dx of [-9,0,9])shine(g,`M${x+dx/2} ${tip-5}L${x+dx} ${tip-12}`,'#ad155f',2.6);
    }

    c.LOCK.sides.forEach((side,i)=>{
      const x=xAt(i), color=sideColors(side)[1], num=String(i+1);
      const blocked=stop&&stop.discs.includes(i+1);
      const ring=el(g,'circle',{cx:x,cy:17,r:top?10:11,fill:blocked?C.blocked:C.bg,
        stroke:blocked?C.blocked:color,'stroke-width':1.8,'data-part':'lesson-number','data-side':side});
      label(x,23,num,num,blocked?'#fff':color);
      if(top)label(x,177,side==='L'?'左':'右',side,color);
      if(clicks) {
        const rank=String(c.COUNT-i);
        ring.setAttribute('data-click',rank);
        label(x,174,rank,rank,i>=c.COUNT-3?'#ad155f':C.muted);
      }
    });
    if(top) {
      // The right edge is above the centre line when viewed from the bar.
      const middle=y+k*(view.keyY-view.housing[0]), half=k*c.KEY.half*view.unit;
      for(const s of [-1,1]) {
        const color=s<0?C.rightEdge:C.leftEdge;
        const start=s<0?37:152, edge=middle+s*half;
        shine(g,`M107 ${start}H116V${edge}`,color,1.8);
        oval(g,116,edge,2.3,2.3,'#fff',color,1.6);
      }
      label(54,22,'入口','Entry');
      label(52,43,'右の縁','Right edge',C.rightEdge);
      label(52,158,'左の縁','Left edge',C.leftEdge);
      label(54,178,'鍵B','Key B',C.keyEdge);
    } else if(clicks) {
      label(33,23,'番号','Disc');
      label(33,69,'入口','Entry');
      label(33,174,'音','Click','#ad155f');
      const to=xAt(0)-10;
      line(g,xAt(c.COUNT-1)+10,183,to+11,183,{stroke:'#ad155f','stroke-width':2.5,'data-part':'click-direction'});
      el(g,'polygon',{points:points([[to,183],[to+11,178],[to+11,188]]),fill:'#ad155f'});
    } else {
      lessonEntry(g,label,left+k*6.5,y+k*(161-view.housing[0]),30,134);
      label(33,69,'鍵A','Key A',C.keyEdge);
      const x=xAt(stop.discs[0]-1);
      line(g,x,141,x,160,{stroke:C.barEdge,'stroke-width':2});
      oval(g,x,140,3,3,'#fff',C.barEdge,2);
      label(x,180,'ロッキングバー','Locking bar',C.barEdge);
    }
  }

  // Separate close-ups keep the relative cut depths, without implying a
  // distance between grooves. The full cut is the same reference as in Tools.
  function lessonGrooves(g,m,label) {
    const c=core(), scale=66, baseline=122, reference=baseline-c.CUT_DEPTH*scale;
    for (const [cx,name] of [[58,'A'],[170,'B'],[282,'C']]) {
      const full=name==='B', depth=full ? c.CUT_DEPTH : c.DUMMY_DEPTH;
      const half=(full ? c.CUT_WIDTH : DUMMY_WIDTH)*scale/2;
      const top=baseline-depth*scale;
      const group=el(g,'g',{'data-part':'groove-section','data-groove':name,'data-depth':depth});
      const outline=cutOutline(cx,35,baseline,50,half,top);
      metalPath(group,outline,C.leftEdge,C.leftEdge).setAttribute('transform','translate(0 5)');
      metalPath(group,outline,m.blue,C.leftEdge,1.8);
      shine(group,'M'+(cx-47)+' 38h94','#d8e6f4',1.5);
      shine(group,'M'+(cx-half-2)+' 120V'+(top-2)+'H'+(cx+half+2)+'V120','#d7edff',1.6);
      line(group,cx-half,top,cx+half,top,{stroke:full ? C.good : C.blocked,'stroke-width':3});
      label(cx,24,name+'溝',name);
      label(cx,166,full?'深い':'浅い',full?'Deep':'Shallow',full?C.good:C.blocked);
    }
    line(g,6,reference,334,reference,{stroke:'#78390e','stroke-width':2,'stroke-dasharray':'5 4','data-part':'groove-reference'});
  }

  function lessonEdges(g,m,label) {
    const c=core(), slot=4, pos=c.POSITIONS[slot], scale=.73, zoom=1.85;
    for (const [x,side] of [[58,'L'],[170,null],[282,'R']]) {
      // Only the fifth position changes. In this view the tip points up and
      // the edge read by a left disc is on the left of the illustration.
      const cuts=c.cutsOf(c.KEYS.B);
      cuts[slot]={ side, depth:side ? c.MAX_DEPTH : 0 };
      const key=c.keyFromCuts(cuts), stroke=side ? sideColors(side)[1] : C.keyEdge;
      const keyX=x-30, y=107-pos*scale, lensX=x+20;
      const draw=(parent,x,k)=>{
        const shape=el(parent,'g',{transform:'translate('+x+' '+y+') rotate(-90) scale(1 -1)'});
        const blade=keyShape(shape,key,-pos*k,0,k,{small:true});
        blade.querySelector('[data-part="key-blade"]').setAttribute('fill',m.brass);
      };
      draw(g,keyX,scale);
      const focus=keyX-(side?c.sign(side)*(KEY_HALF-cuts[slot].depth*KEY_STEP)*scale:0);
      oval(g,focus,y,8,8,'none','#fff',3.5);
      oval(g,focus,y,8,8,'none',stroke,2);
      line(g,focus+8,y,lensX-31,y,{stroke,'stroke-width':1.8});
      const id='key-lens-'+(++titleSequence);
      const clip=el(el(g,'defs'),'clipPath',{id});
      el(clip,'circle',{cx:lensX,cy:y,r:30});
      oval(g,lensX,y,32,32,m.face,stroke,1.6);
      oval(g,lensX,y,30,30,'#fff',ink,1);
      const lens=el(g,'g',{'clip-path':'url(#'+id+')','data-part':'key-lens','data-edge':side || '0'});
      draw(lens,lensX,zoom);
      // The dotted line is the uncut edge. Trace the flat of the actual cut.
      for (const s of side ? [side] : c.SIDES) {
        const base=lensX-c.sign(s)*KEY_HALF*zoom;
        const edge=base+c.sign(s)*cuts[slot].depth*KEY_STEP*zoom;
        if (side) line(lens,base,y-17,base,y+17,{stroke:C.muted,'stroke-width':1.6,'stroke-dasharray':'3 3'});
        line(lens,edge,y-c.CUT_FLAT*zoom,edge,y+c.CUT_FLAT*zoom,{stroke,'stroke-width':3.6,'stroke-linecap':'round','data-part':'key-edge-flat'});
      }
      oval(g,lensX,y,30,30,'none',stroke,1.4);
      label(x,177,side==='L'?'左を削る':side?'右を削る':'段差0',side==='L'?'Left cut':side?'Right cut':'Uncut',stroke);
    }
  }

  // Plan section through a closed door. The deadbolt crosses the gap
  // into the strike. The cylinder sits across the door thickness.
  function lessonDoor(g,m,label) {
    const detail = (name,d,fill,edge=ink,weight=1.4) => {
      const path=metalPath(g,d,fill,edge,weight);
      path.setAttribute('data-part','door-'+name);
    };
    const wood = '#edc694', edge = '#83572f';
    detail('leaf','M8 42 H202 V126 H8 Z',wood,edge);
    detail('frame','M230 36 H332 V133 H230 V110 H285 V59 H230 Z','#e2b77f',edge);
    for(const [x,y,w] of [[12,49,182],[14,57,34],[10,73,40],[14,96,33],[13,119,60],
        [237,43,90],[245,52,80],[289,70,37],[290,94,38],[238,119,86],[239,127,88]]){
      shine(g,'M'+x+' '+y+' q'+(w*.3)+' -3 '+(w*.55)+' 0 t'+(w*.45)+' 0','#bb8751',1);
    }
    // The pocket in the jamb is open toward the door. The case contains
    // the drive, so the cylinder does not look like an end of the bolt.
    detail('pocket','M227 59 H285 V110 H227 Z',m.hollow);
    detail('strike','M222 42 H230 V56 H288 V113 H230 V128 H222 V104 H277 V65 H222 Z',m.face);
    detail('case','M55 54 H202 V116 H55 Q51 116 51 112 V58 Q51 54 55 54 Z',m.face);
    detail('lining','M58 60 H201 V110 H58 Z','#52646c');
    detail('guide','M142 64 H202 V105 H142 Z',m.black);
    detail('plate','M201 43 H210 V69 H200 V100 H210 V125 H201 Z',m.steel);
    detail('bolt','M155 72 H264 L269 76 V93 L264 97 H155 Z',m.brass,'#6f451b',1.8);
    shine(g,'M160 75 H262 L266 78','#fff1bc',1.4);
    shine(g,'M157 94 H261 L266 91','#97602f',1.5);
    detail('tail','M93 77 H153 V92 H93 Z',m.steel);
    detail('cylinder','M83 74 Q83 68 89 68 H124 Q130 68 130 74 V144 H83 Z',m.steel);
    detail('plug','M94 76 H119 V142 H94 Z',m.brass);
    detail('keyway','M103 92 H110 V146 H103 Z',m.black);
    detail('collar','M73 127 H140 V135 L134 145 H79 L73 135 Z',m.face);
    detail('face','M81 138 H132 V147 H81 Z',m.steel);
    detail('opening','M98 143 H115 V148 H98 Z',m.black);
    for(const [x,y] of [[65,67],[65,103],[187,62],[187,108]]){
      oval(g,x,y,3,3,m.face,ink,.9);
      shine(g,'M'+(x-1.5)+' '+(y+1.5)+'l3 -3',ink,1);
    }
    const leader = (x,from,to) => {
      line(g,x,from,x,to,{stroke:'#fff','stroke-width':4});
      line(g,x,from,x,to,{stroke:ink,'stroke-width':1.6});
      oval(g,x,to,3.4,3.4,ink,'#fff',1.2);
    };
    leader(33,28,61); label(33,21,'扉','Door');
    leader(181,28,84); label(181,21,'かんぬき','Deadbolt','#774414');
    leader(301,28,54); label(301,21,'枠','Frame');
    leader(82,161,132); label(76,180,'シリンダー','Cylinder');
    lessonEntry(g,label,106.5,145.5,163,180);
    leader(256,161,110); label(256,180,'受け金具','Strike plate');
  }

  const LEARNING_FIGURES = Object.freeze(['pins','parts','spring','door','bar','steps','sides','cam','grooves','clicks','edges','detainer']);
  function renderLearning(svg, kind, lang) {
    const en = lang === 'en';
    reset(svg, 340, 190, svg.getAttribute('aria-label') || kind);
    const m = finishes(svg,true);
    const g = el(svg,'g',{'data-part':'lesson-' + kind});
    const label = (x,y,ja,english,fill=C.text) => text(g,x,y,en ? english : ja,{'text-anchor':'middle','font-size':17,'font-weight':700,fill});
    if (kind === 'door') lessonDoor(g,m,label);
    else if (kind === 'pins') lessonPins(g,m,label);
    else if (kind === 'parts') lessonParts(g,m,label);
    else if (kind === 'spring' || kind === 'steps') lessonPair(g,m,label,kind === 'spring');
    else if (kind === 'bar' || kind === 'sides' || kind === 'clicks') lessonStack(g,m,label,kind,en);
    else if (kind === 'cam') lessonCam(g,m,label);
    else if (kind === 'grooves') lessonGrooves(g,m,label);
    else if (kind === 'edges') lessonEdges(g,m,label);
    else if (kind === 'detainer') lessonDetainer(g,m,label);
  }

  root.RotaryDiagrams = Object.freeze({ renderGatePair, renderGroupDisc, renderGateDepths, renderCountEdge, renderKit, renderToolFace, renderTurnDemo, TURN_TRAVEL, damageTravel:travel, TOOL_SIDE_SCALE, renderDamage, renderForceSide, renderCuts, renderGrooveProfile, renderLearning, LEARNING_FIGURES, renderForce, renderStack: renderStack, renderFront: renderFront, renderKey: renderKey, STACK: STACK, FACE: FACE, STACK_VIEW: STACK_VIEW, HINT: HINT, INSET: INSET, SPRING_COILS: SPRING_COILS, barTipRadius: barTipRadius, grooveOutline: grooveOutline });
}(typeof globalThis === 'object' ? globalThis : this));
