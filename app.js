(function () {
  'use strict';
  const C = globalThis.RotaryCore, D = globalThis.RotaryDiagrams, T = globalThis.RotaryContent, DV = globalThis.RotaryDiscViews;
  const $ = (id) => document.getElementById(id);
  const presets = C.KEYS;
  const copy = key => ({ left: [...key.left], right: [...key.right] });
  // The tabs: id, name (Japanese, English), and the short name shown below
  // 415px wide (Japanese, English). The full name is always read aloud.
  const TABS = [['disc','ディスクの<wbr>しくみ','How a disc works','しくみ','Disc'],['key','鍵で<wbr>開ける','Open with a&nbsp;key','鍵','Key'],['tool','道具で<wbr>開ける','Open with tools','道具','Tools'],['count','鍵違いを<wbr>数える','How many keys?','数える','Count'],['learn','座学','Learn','座学','Learn'],['quiz','確認問題','Quiz','問題','Quiz']];
  // The views of the drawing: id, name (Japanese, English). From 1024px both
  // are shown side by side and the switch is not offered.
  const VIEWS = [['stack','真横とバー側','Side & bar side'],['front','正面から','Front']];
  // The locking bar: fitted or taken out.
  const BAR = [['on','あり','With'],['off','なし','Without']];
  // The tab "How a disc works". The views of the solid disc: id, name
  // (Japanese, English).
  const DISC_VIEWS = [['oblique','斜めから','At an angle'],['front','正面から','From the front'],['side','横から（厚み）','From the side (thickness)']];
  // The parts of a disc, numbered: id, name, and what it does (Japanese, English).
  const PART_NAMES = [
    ['cut','切り欠き','Cut','下の腕の外側のくぼみ。バーが入るところ','A notch in the outer edge of the lower arm, where the bar goes in'],
    ['mouth','C字の口','Mouth of the C','鍵が通るところ','Where the key passes'],
    ['push','鍵が押す面','Face the key pushes','背の内側。左か右の片側だけ','Inside the back; on one side only, left or right'],
    ['head','頭と回転軸の穴','Head and pivot hole','この穴を通る棒のまわりに振れる','The disc swings about the rod through this hole'],
    ['spring','タンブラーバネ','Tumbler spring','内筒の壁を押す針金。鍵を抜くと、この板の背は右へ戻る','A wire that presses against the plug wall. It swings the back of this disc to the right when the key comes out.'],
    ['relief','バックアップピンの逃げ','Relief for the backup pin','下の腕の内側のえぐれ。ピンを避ける','The scoop inside the lower arm that clears the pin']
  ];
  const NUMBERS = ['❶','❷','❸','❹','❺','❻'];
  // The two keys for the four discs: id, name (Japanese, English).
  const STACK_KEYS = [['fit','合う鍵','Key that fits'],['wrong','1枚だけ合わない鍵','Key off at one disc']];
  // The choices for one place of a key you make: no cut, or a cut on the
  // left or the right edge from 1 to 4 deep.
  const CUT_CHOICES = [['0','0','0']].concat(['L','R'].flatMap(side => [1,2,3,4].map(d => [side + d, (side === 'L' ? '左' : '右') + d, (side === 'L' ? 'L' : 'R') + d])));
  const cutValue = cut => cut.depth === 0 ? '0' : cut.side + cut.depth;
  // Only the language and the theme are saved.
  const read = (key, allowed, fallback) => {
    try { const value = localStorage.getItem('rotary-disc-' + key); return allowed.includes(value) ? value : fallback; }
    catch (_) { return fallback; }
  };
  const query = new URLSearchParams(location.search).get('lang');
  const state = {
    lang: ['ja', 'en'].includes(query) ? query : read('lang', ['ja', 'en'], 'ja'),
    theme: read('theme', ['light', 'dark'], matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
    speed: 'normal', tab: 'disc',
    quiz:T.quiz('ja').map(()=>({wrong:[],right:false,first:false})), q:0, quizBack:null, quizMode:'all', beforeReset:null,
    count: {
      steps:C.MAX_DEPTH+1,discs:C.COUNT,both:true,selected:0,empty:Array(C.COUNT).fill(false),
      trials:Array.from({length:C.COUNT},()=>Array.from({length:C.MAX_DEPTH+1},(_,d)=>d)),
      joins:Array.from({length:C.COUNT},(_,i)=>Array.from({length:C.MAX_DEPTH},(_,j)=>i===0 && j===1))
    },
    // The tab "How a disc works": how the solid disc and the four discs are
    // turned, the part whose name is pressed, the depth of the edge, and the
    // key through the four discs. Not saved.
    disc: { q: [...DV.PRESETS.oblique], part: null, depth: 2, withdrawn: false, stackKey: 'fit', stackAngle: 0, stackQ: [...DV.STACK_START] },
    // No key is chosen at first: the three keys are there to try. Disc 5
    // (where keys A and C differ from B) is shown from the front at first.
    key: copy(presets.B), preset: null, insertion: 0, angle: 0, selected: 4,
    phase: 'insert', playing: false, bar: true,
    view: 'stack', frontSeen: false, tried: { A: false, B: false, C: false },
    // A key that does not fit was tried with the bar (the plug turned a
    // little and came back): which discs held up the bar. Not saved.
    stopped: null,
    open: { edit: false, slow: false, legend: false, groups: false, toolSettings: false, toolSteps: false }
  };
  let raf = 0, last = null, keyDrag = null;
  // A drag has just ended: the click that may follow must not choose a disc.
  let keyGesture = false;
  // The front view was opened by "Turn the plug", so turning back returns
  // to the stacked views.
  let autoFront = false;
  let previewKey = '', iconsDrawn = false;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // From this width the top and front views sit next to each other.
  const wide = matchMedia('(min-width: 1024px)');
  // Below this width the front view leaves out its caption.
  const narrow = matchMedia('(max-width: 389px)');
  const compactStack = matchMedia('(max-width: 549px)');
  const U = (ja, en) => state.lang === 'ja' ? ja : en;
  const save = (name) => { try { localStorage.setItem('rotary-disc-' + name, state[name]); } catch (_) {} };
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const on = (id, event, fn) => $(id).addEventListener(event, fn);
  const button = (id, ja, en, cls = '') => `<button type="button" id="${id}" class="${cls}">${U(ja, en)}</button>`;
  const svg = (id, cls = '') => `<svg id="${id}" class="${cls}" role="img"></svg>`;
  const setText = (id, value) => { const node = $(id); if (node.textContent !== value) node.textContent = value; };
  const discNames = (indexes) => {
    const numbers = indexes.map(i => i + 1);
    if (state.lang === 'ja') return numbers.map(v => v + '番').join(numbers.length > 2 ? '、' : 'と');
    if (numbers.length === 1) return 'disc ' + numbers[0];
    if (numbers.length === 2) return 'discs ' + numbers.join(' and ');
    return 'discs ' + numbers.slice(0, -1).join(', ') + ', and ' + numbers[numbers.length - 1];
  };
  const TURN_TIME = {slow:3200,normal:1600,fast:800};
  const tool = { mech: C.createToolState(), selected: 0, kind: 'pick', force: -1, phase: 0, damage: 0, progress: 0, wall: false, compare: false, compareView: 'front', view: 'stack', topView: false, viewChosen: false, confirmed: false, revealed: false, hints: true, wrenchVisible: true };
  const toolKinds = [['pick','ピッキング','Picking'],['force','破錠','Forced entry']];
  const grooveKinds = [['none','なし','None'],['all','全部','All'],['trap','トラップ数枚','Some traps']];
  function grooveExamples() {
    const notes = {
      none: U('深いB溝だけがあります。バーが奥まで入る深さを見てください。',
        'Only the full cut B is present. Notice how far the bar can enter.'),
      all: U('右のディスクでは左からC溝、B溝、A溝の順です。左のディスクでは左右が逆です。浅いA溝とC溝には、バーの先が少しだけ入ります。',
        'From the front, the right disc reads C, B, A from left to right. The left disc reverses this order. Only the tip of the bar fits into shallow cuts A and C.'),
      trap: U('9枚のうち2枚で、A溝が半切り欠きに替わります。幅はB溝と同じで、深さは半分です。',
        'On two of the nine discs, a half cut replaces A. It is as wide as B but only half as deep.')
    };
    return grooveKinds.map(([mode,ja,en]) => `
      <figure>
        <figcaption>${U(ja,en)}</figcaption>
        ${svg('groove-example-'+mode)}
        <p>${notes[mode]}</p>
      </figure>`).join('');
  }
  const forceKinds = [['0','強制回転具','Turning tool'],['1','ホールソー','Hole saw'],['2','ドリル','Drill']];
  const pickViews = [['stack','真横','Side'],['top','真上','Top'],['front','正面','Front']];
  const forceViews = [['stack','真横から','Side'],['front','正面から','Front']];
  const forcePhases = [['0','',''],['1','',''],['2','','']];
  function toolGroup(group, title, choices) {
    return `<div class="view-switch" id="${group}" role="radiogroup" aria-label="${title}">${choices.map(([id,ja,en]) =>
      `<button type="button" id="${group}-${id}" role="radio" aria-checked="false" tabindex="-1">${U(ja,en)}</button>`).join('')}</div>`;
  }
  const specimenKeys=['twist','saw','drill'];
  const specimenCanvas = (id, label) => `<div class="specimen">
    <canvas id="${id}" width="760" height="412" tabindex="0" role="button" aria-label="${label}" aria-describedby="${id==='force-canvas'?id:'pick-canvas'}-guide" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home"></canvas>
    <span class="specimen-label" id="${id}-view" aria-hidden="true">3D</span>
    <span class="specimen-angle" id="${id}-angle" aria-hidden="true"></span>
  </div>`;
  const specimenGuide = id => `<p id="${id}-guide" class="small model-guide">${U('3Dの図はドラッグか矢印キーで回せます。クリックやタップで角度を切り替え、Homeキーで元に戻せます。','Drag a 3D view or use the arrow keys to rotate it. Click or tap to cycle views. Home resets the view.')}</p>`;
  const specimenAngles = {pick:[24,18],wrench:[-14,53],twist:[32,45],saw:[46,23],drill:[46,23]};
  function specimenLabel(kind,yaw,pitch) {
    if(kind==='pick' && yaw===0) {
      if(pitch===0)return U('広い面（④の真上）','Broad face (④ top)');
      if(pitch===90)return U('薄い側（④の真横）','Edge (④ side)');
    }
    if(kind==='wrench') {
      if(yaw===0 && pitch===90)return U('板の薄い側','Edge of the plate');
      if(yaw===90 && pitch===0)return U('柄に沿って','Along the handle');
      if(yaw===0 && pitch===0)return U('板の広い面','Broad face');
    }
    if(yaw===0 && pitch===0)return U('真横','Side');
    if(kind==='saw' && yaw===90 && pitch===-5)return U('先端側・斜め','Angled tip view');
    if(yaw===90 && pitch===0)return U('先端から','Tip end');
    const [x,y]=specimenAngles[kind];
    return yaw===x && pitch===y ? U('斜め','Oblique') : U('自由回転','Free view');
  }
  const studies = new WeakMap();
  // A language change rebuilds the canvases. Keep only angles, per model,
  // for this page visit. Pointer capture stays with the original canvas.
  const specimenPositions = new Map();
  function showSpecimen(id,kind) {
    const canvas=$(id);
    if(canvas.nodeName!=='CANVAS')return;
    let view=studies.get(canvas);
    if(!view){
      view={kind:null,yaw:0,pitch:0,pointer:null,frame:0};
      studies.set(canvas,view);
      const wrap=deg=>((deg+180)%360+360)%360-180;
      function paint(){
        view.frame=0;
        if(!canvas.isConnected)return;
        globalThis.RotaryToolViews.draw(canvas,view.kind,view.yaw,view.pitch);
        const yaw=Math.round(view.yaw), pitch=Math.round(view.pitch);
        canvas.dataset.kind=view.kind;
        canvas.dataset.yaw=yaw;
        canvas.dataset.pitch=pitch;
        const ang=yaw+'° / '+pitch+'°';
        setText(id+'-angle',ang);
        const label=specimenLabel(view.kind,yaw,pitch);
        setText(id+'-view','3D · '+label);
        canvas.setAttribute('aria-description',label+U('。左右 '+yaw+'度、上下 '+pitch+'度','. Yaw '+yaw+' degrees, pitch '+pitch+' degrees'));
      }
      function move(yaw,pitch){
        view.yaw=wrap(yaw);
        view.pitch=clamp(pitch,-90,90);
        specimenPositions.set(view.kind,[view.yaw,view.pitch]);
        if(!view.frame)view.frame=requestAnimationFrame(paint);
      }
      function cycle(){
        const [yaw,pitch]=specimenAngles[view.kind];
        const angles=view.kind==='pick' ? [[0,0],[0,90],[90,0]] :
          view.kind==='wrench' ? [[0,90],[90,0],[0,0]] : [[0,0],[90,view.kind==='saw'?-5:0]];
        const views=[[yaw,pitch],...angles];
        const at=views.findIndex(([x,y])=>Math.round(view.yaw)===x && Math.round(view.pitch)===y);
        move(...views[(at+1)%views.length]);
      }
      function end(){
        const point=view.pointer;
        view.pointer=null;
        if(point && canvas.hasPointerCapture(point.id))canvas.releasePointerCapture(point.id);
        canvas.classList.remove('turning');
      }
      canvas.addEventListener('pointerdown',e=>{
        if(!e.isPrimary || e.button!==0 || view.pointer)return;
        view.suppressClick=false;
        view.pointer={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:view.yaw,pitch:view.pitch,moved:false};
        canvas.setPointerCapture(e.pointerId);
        canvas.classList.add('turning');
      });
      function drag(e){
        const start=view.pointer;
        if(!start||e.pointerId!==start.id)return;
        const dx=e.clientX-start.x,dy=e.clientY-start.y;
        if(!start.moved && Math.hypot(dx,dy)<4)return;
        start.moved=true;
        const scale=270/Math.max(220,canvas.clientWidth);
        move(start.yaw+dx*scale,start.pitch-dy*scale);
      }
      canvas.addEventListener('pointermove',drag);
      canvas.addEventListener('pointerup',e=>{
        if(view.pointer?.id!==e.pointerId)return;
        drag(e);
        view.suppressClick=view.pointer.moved;
        end();
      });
      for (const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{
        if(e.pointerId===view.pointer?.id)end();
      });
      canvas.addEventListener('click',e=>{
        if(!view.suppressClick || !e.detail)cycle();
        view.suppressClick=false;
      });
      canvas.addEventListener('keydown',e=>{
        if(e.ctrlKey||e.metaKey||e.altKey)return;
        const step=e.shiftKey?30:10;
        switch(e.key){
          case 'ArrowLeft':move(view.yaw-step,view.pitch);break;
          case 'ArrowRight':move(view.yaw+step,view.pitch);break;
          case 'ArrowUp':move(view.yaw,view.pitch+step);break;
          case 'ArrowDown':move(view.yaw,view.pitch-step);break;
          case 'Home':case 'Escape':end();move(...specimenAngles[view.kind]);break;
          case ' ':case 'Enter':if(!e.repeat)cycle();break;
          default:return;
        }
        e.preventDefault();
      });
      view.select=next=>{
        end();
        if(view.frame)cancelAnimationFrame(view.frame);
        view.suppressClick=false;
        view.kind=next;
        [view.yaw,view.pitch]=specimenPositions.get(next) || specimenAngles[next];
        paint();
      };
    }
    if(view.kind!==kind)view.select(kind);
  }

  const pickSteps = [
    ['tension','テンション','Tension'], ['a','7枚の準備','First pass'],
    ['b','B溝','Groove B'], ['turn','回転','Turn'], ['trap','溝の比較','Compare']
  ];

  function toolPanel() {
    return `<div class="card flow">
      <div class="tool-row tool-options">${toolGroup('tool-kind',U('道具','Tool'),toolKinds)}
        <p class="guide" id="tool-reset-note">${U('「破錠」に切り替えると、9枚のディスクは元の位置に戻ります。','Switching to Forced entry resets all nine discs.')}</p>
      </div>
      <section id="force-choice" class="kit-lesson" aria-labelledby="force-heading" hidden>
        <h2 id="force-heading"><span>1</span>${U('道具を選んで立体で見よう','Choose a tool to explore in 3D')}</h2>
        <p class="guide">${U('錠前を壊して開けることを破錠（はじょう）といいます。道具を1つ選ぶと、下に立体図と解説が出ます。','Forced entry damages the lock. Choose one of the three tools to reveal its 3D view and the explanation below.')}</p>
        <div id="force-kind" role="radiogroup" aria-labelledby="force-heading">
          ${forceKinds.map(([id,ja,en],i)=>`<button type="button" role="radio" id="force-kind-${id}" aria-checked="false" aria-controls="force-observe force-panel" tabindex="${i?-1:0}">
            <span aria-hidden="true">${svg('force-thumb-'+id)}</span><span class="choice-name">${U(ja,en)}</span>
          </button>`).join('')}
        </div>
        <div id="force-observe" hidden>
          ${specimenCanvas('force-canvas',U('選んだ道具を回す','Rotate selected tool'))}
          <div class="specimen-info"><h3 id="force-name"></h3>
            <p id="force-feature"></p>${specimenGuide('force-canvas')}
          </div>
        </div>
      </section>
      <div id="pick-lesson">
        <section class="kit-lesson" aria-labelledby="kit-heading">
          <h2 id="kit-heading"><span>1</span>${U('2本の道具を見比べよう','Meet the two tools')}</h2>
          ${specimenGuide('pick-canvas')}
          <div class="kit-views">
            <figure class="pick-specimen">
              <figcaption>${U('フックピック','Hook pick')}</figcaption>
              ${specimenCanvas('pick-canvas',U('フックピックを回す','Rotate hook pick'))}
              <p>${U('曲がった先で、選んだディスクを1枚ずつ動かします。','The curved tip moves one disc at a time.')}</p>
            </figure>
            <figure class="pick-specimen">
              <figcaption>${U('テンションレンチ','Tension wrench')}</figcaption>
              ${specimenCanvas('wrench-canvas',U('テンションレンチを回す','Rotate tension wrench'))}
              <p>${U('内筒を回すための道具です。2本の爪は板の同じ側に出ています。柄に沿って見ると、2本が重なってL字形に見えます。','The wrench applies torque to the plug. Both tips bend to the same side of the plate. Look along the handle to see them overlap in an L shape.')}</p>
            </figure>
            <figure class="keyway-study">
              <figcaption>${U('鍵穴を正面から見る','The keyway from the front')}</figcaption>
              ${svg('tool-face')}
              <button type="button" id="wrench-toggle" aria-pressed="true" aria-controls="tool-face tool-front">${U('レンチを表示','Show wrench')} <span id="wrench-state" aria-hidden="true"></span></button>
              <p class="small">${U('鍵穴と二股の先を見比べてください。下の実験の正面図も切り替わります。','Compare the fork with the keyway. This also changes the front view in the simulator.')}</p>
            </figure>
          </div>
        </section>
        <section class="kit-lesson" aria-labelledby="approach-heading">
          <h2 id="approach-heading"><span>2</span>${U('9枚を少しずつそろえる','Bring the nine cuts into line gradually')}</h2>
          <p>${U('シアラインは、内筒と外筒の境目です。ピンタンブラー錠ではピンの切れ目をこの境目に合わせます。この模型では、9枚のディスクの下端にある切り欠きに注目します。','The shear line is the boundary between the plug and the housing. In a pin tumbler lock, the gaps between pins line up with that boundary. Here, watch the cuts along the bottom of the nine discs.')}</p>
          <p>${U('<strong>コツは、バーの側から9枚を見比べ、少しずつそろえることです。</strong>この模型では、1回押しても切り欠きがバーの真上に来ないことがあります。','<strong>Compare the disc you move with the other eight.</strong> In this model, some discs need more than one step. Watch from the bar side as the nine cuts gradually form a line.')}</p>
          <p class="kit-result">${U('9枚の本物の切り欠きが一列に並ぶと、回転に伴ってロッキングバーがそこに入ります。バーがシアラインをまたがなくなり、内筒が回ります。','When all nine full cuts line up, the bar can slide into them as the plug turns. Once it clears the shear line, the plug can keep turning.')}</p>
        </section>
        <section class="kit-lesson" aria-labelledby="groove-heading">
          <h2 id="groove-heading"><span>3</span>${U('ダミーの溝とトラップを見比べよう','Compare dummy grooves and traps')}</h2>
          <p>${U('④の「ダミーの溝」で選べる3つのパターンを比べます。図は段差2の右のディスクを正面から見たものです。下端の溝の間隔を広げ、破線で本物の切り欠き（B溝）の深さを示しています。④で「全部」を選び、6番の正面図と見比べてください。','Compare the three dummy groove settings in step 4. Each diagram shows the lower edge of a right disc at step 2, seen from the front. The grooves are spaced farther apart for clarity. The dashed line marks the depth of the full cut B. In step 4, choose “All” and compare the front view of disc 6.')}</p>
          <div class="groove-examples">${grooveExamples()}</div>
          <p class="small">${U('「全部」でも、ダミーの溝は段差によって違います。段差0・1ではA溝だけ、2・3ではA溝とC溝、4ではC溝だけです。','With “All” selected, the dummy grooves depend on the step. Steps 0 and 1 have A only, steps 2 and 3 have A and C, and step 4 has C only.')}</p>
          <p class="kit-result">${U('半切り欠きのあるディスクを<strong>トラップタンブラー</strong>と呼びます。半切り欠きにバーが入ると、手応えはB溝に入ったときと似ています。ところが、バーの先は外筒の溝に残り、内筒は途中で止まります。「鍵違いを数える」の発展では、2つの切り欠きがどちらも深い例と比べられます。','A disc with a half cut is called a <strong>trap tumbler</strong>. The half cut can feel like B, but the tip of the bar stays in the housing groove and stops the plug from turning farther. Compare this with the two deep cuts under “Explore further” on the “How many keys?” tab.')}</p>
        </section>
      </div>
      <div id="pick-panel">
        <div class="practice-head">
          <h2><span>4</span>${U('シミュレーターで試そう','Try the simulator')}</h2>
          <details id="tool-settings"${state.open.toolSettings?' open':''}>
            <summary>${U('実験の設定','Settings')}<span id="settings-caption"></span></summary>
            <div class="settings-body">
              <button type="button" id="tool-hints" aria-pressed="true" aria-controls="tool-steps tool-status tool-stage"></button>
              <div id="tool-dummies" class="tool-row"><b>${U('ダミーの溝','Dummy grooves')}</b>${toolGroup('tool-groove',U('ダミーの溝','Dummy grooves'),grooveKinds)}</div>
              <p class="guide">${U('ダミーの溝を変えると9枚が最初の位置に戻ります。','Changing the dummy grooves resets all nine discs.')}</p>
            </div>
          </details>
        </div>
        <p class="guide" id="tool-intro"></p>
        <div class="tool-work">
          <div class="tool-machine">
            <aside class="tool-guide">
              <details id="tool-steps"${state.open.toolSteps?' open':''}>
                <summary>
                  <span>${U('9枚をそろえるには','Line up all nine discs')}</span>
                  <span class="tool-path">${pickSteps.map(([id,ja,en])=>`<span id="path-${id}">${U(ja,en)}</span>`).join('')}</span>
                </summary>
                <p class="small" id="tool-demo-help"></p>
                <ol>${pickSteps.map(([id])=>`<li id="step-${id}"></li>`).join('')}</ol>
                <p class="small">${U('番号の上下は同じ板です。「真上」では上の図でピックを動かし、下の図で切り欠きの並びを確かめます。「真横」では先端が奥や手前に動くため、高さは変わりません。ピックは下の図で動かせます。上と下から見た図では左右が逆に見えます。','Each number identifies the same disc in both views. In Top, move the pick above and compare the cuts below. In Side, the tip moves into or out of the screen, so its height stays the same. Move the pick in the lower drawing. Left and right swap places when you look from below.')}</p>
              </details>
              <p class="small" id="tool-solo" hidden>${U('ヒントOFF　自分で試そう','Hints off · Try on your own')}</p>
            </aside>
            <div id="tool-status" class="status tool-status" aria-live="polite" aria-atomic="true">
              <div class="tool-message">
                <div class="tool-progress"><span id="tool-ready"></span><strong id="tool-title"></strong></div>
                <p id="tool-body"></p>
                <p id="tool-why"><span class="aha-label">${U('なるほど','Why')}</span><span id="tool-aha"></span></p>
              </div>
              <div id="compare-cuts" hidden>${svg('cut-example')}</div>
            </div>
            <div class="tool-marks" id="tool-marks">
              <span class="marker-active">${U('選択中','Selected')}</span>
              <span class="marker-possible">${U('手応えあり・未確認','Feels right · unverified')}</span>
              <span class="marker-aligned">${U('整列を確認','Confirmed')}</span>
            </div>
            <div id="tool-controls">
              <button type="button" id="tool-tension" aria-pressed="false"></button>
              ${toolGroup('tool-view',U('図を切り替える','Choose a view'),pickViews)}
              <div class="tool-actions">
                <label>${U('番号','Disc')}<select id="tool-disc">${Array.from({length:C.COUNT},(_,i)=>`<option value="${i}">${i+1}</option>`).join('')}</select></label>
                ${button('tool-push','1段押す','Push once','primary')}
                ${button('tool-next','次の1枚','Next disc')}
                ${button('tool-turn','内筒を回す','Turn plug')}
              </div>
              <p id="tool-drag-note" class="guide"></p>
              <p id="tool-tension-note" class="guide" hidden>${U('内筒を回している間は、テンションを切れません。先に「内筒を戻す」を押します。','You cannot release tension while the plug is turned. Press “Return plug” first.')}</p>
            </div>
            <div class="stage" id="tool-stage" data-view="stack">${svg('tool-stack','stage-stack')}${svg('tool-front','stage-front')}</div>
            <p class="small" id="tool-orientation">${U('入口は左の1番です。正面図では内筒の回転を、上下の図では回す前の配置を示します。真横の図ではバーの高さだけが変わります。','Disc 1 is at the entrance on the left. The front view shows the plug turning. The other views keep the discs in their original positions. Only the bar height changes in the side view.')}</p>
          </div>
        </div>
      </div>
      <div id="force-panel" hidden>
        <section class="kit-lesson" aria-labelledby="force-question">
          <h2 id="force-question"><span>2</span><b id="force-point"></b></h2>
          <p id="force-concept"></p>
          <p id="force-note" class="kit-result"></p>
        </section>
        <section class="kit-lesson" aria-labelledby="damage-heading">
          <h2 id="damage-heading"><span>3</span><b id="damage-action"></b></h2>
          <div id="motion-demo">
            <div id="drill-options" hidden>
              <strong>${U('損傷の例','Damage example')}</strong>
              ${toolGroup('drill-case',U('損傷の例','Damage example'),[['bar','バー','Bar'],['wall','外筒の溝の壁','Groove wall']])}
            </div>
            ${['turn','cut'].map(prefix=>`<div class="turn-views" id="${prefix}-demo" hidden>
              <figure><figcaption>${U('真横から（断面）','Side · section')}</figcaption>${svg(prefix+'-side')}</figure>
              <figure><figcaption>${U('正面から','Front')}</figcaption>${svg(prefix+'-front')}</figure>
            </div>`).join('')}
            <div class="turn-actions">
              <input type="range" id="turn-progress" min="0" max="100" value="0" aria-label="${U('挿入から回転までの動きを追う','Review insertion and rotation')}" aria-describedby="turn-tip">
              ${button('turn-next','','','primary')}
              ${button('turn-reset','動きを戻す','Reset motion')}
            </div>
            <div class="turn-status" role="status" aria-atomic="true">
              <strong id="turn-state"></strong> <span id="turn-tip"></span>
            </div>
            <p class="small" id="motion-note"></p>
            <button type="button" id="turn-compare" aria-expanded="false" aria-controls="force-comparison"></button>
          </div>
          <div id="force-comparison" class="tool-work">
            <div class="tool-machine">
              <div class="tool-row" id="force-controls">
                <strong id="force-caption"></strong>
                ${toolGroup('force-view',U('見る方向','View'),forceViews)}
              </div>
              ${toolGroup('force-phase',U('損傷の比較','Compare damage'),forcePhases)}
              <div class="stage" id="force-stage" data-view="stack">${svg('force-side','stage-stack')}${svg('force-model','stage-front')}</div>
              <div id="force-playback" hidden>
                <input type="range" min="-100" max="100" step="1" value="0" id="force-progress" list="force-stops" aria-label="${U('損傷の変化を追う','Review the damage')}" aria-describedby="force-caption">
                <datalist id="force-stops"><option value="-100"></option><option value="0"></option><option value="100"></option></datalist>
              </div>
            </div>
            <div class="status tool-status" aria-live="polite" aria-atomic="true">
              <strong id="force-title"></strong><p id="force-body"></p>
              <p><span class="aha-label">${U('なるほど','Why')}</span><span id="force-aha"></span></p>
            </div>
          </div>
        </section>
      </div>
    </div>`;
  }
  // This is a reversible timeline, not a force or dimensional scale.
  // While the marker travels from 55 to 70 the plug rests against the bar.
  function turnScene(p) {
    const insertion=Math.min(p/40,1);
    const cursor=Math.max(0,p-40)*1.5;
    const angle=clamp((p-40)/15,0,1)*6 + Math.max(0,p-70)*84/30;
    const phase=p<40?'insert':p<55?'turn':p<=70?'stop':p<100?'slip':'end';
    return {insertion,cursor,angle,phase};
  }
  // In all three demonstrations the first gesture positions the object.
  // The dot then scrubs an illustration. Its travel is not a tool angle.
  function cuttingScene(p) {
    const saw=tool.force===1;
    const phase=p<40?'insert':p===40?'ready':p<60?'cut':p===60?'pause':p<100?'finish':'end';
    const cut=saw?(p-40)/20:p<60?(p-44)/48:(p-40)/60;
    return {kind:tool.force,wall:tool.wall,phase,insertion:Math.min(p/40,1),
      cursor:Math.max(0,p-40)*1.5,cut:clamp(cut,0,1),
      out:saw?clamp((p-70)/30,0,1):0,progress:p};
  }
  function cuttingInstructions(scene) {
    const {phase,kind,wall}=scene, saw=kind===1;
    const part=wall?U('外筒の溝の壁','the groove wall'):U('バーの先','the bar tip');
    const start=saw?U('ホールソー','hole saw'):U('ドリル','drill');
    const arc=U('正面図の赤紫の丸を弧に沿って右へドラッグします。','Drag the magenta dot clockwise along the arc in the front view.');
    const more=U('いったん離し、丸を右下へ動かします。','Release the dot, then drag it down and right.');
    if(phase==='insert')return [
      U('道具を動かそう','Move the tool'),
      U(`断面図の${start}を右へドラッグします。`,`Drag the ${start} to the right in the side view.`),U('道具を合わせる','Position tool')];
    if(phase==='ready')return [
      saw?U('ガイドが入り、筒の縁が届きました','The guide is in place and the rim has reached the face'):
        U('金色のガイドが奥で止まりました','The gold guide has stopped at the back'),arc,
      saw?U('輪の変化を見る','Watch the ring'):U('刃の動きを見る','Watch the bit')];
    if(phase==='cut')return [
      saw?U('輪ができる途中です','A ring is forming'):U('ガイドは止まったまま、刃だけが進みます','The guide stays still as the bit advances'),
      arc,U('変化を確かめる','Pause and check')];
    if(phase==='pause')return [
      saw?U('輪ができました','The ring is complete'):U(`${part}に斜線が現れました`,`Hatching appears on ${part}`),
      saw?U('正面の輪が、断面では上下2か所に見えます。','The ring appears as two marks in the side view. ')+more:
        U('赤紫の三角が刃先、斜線が削れた部分です。','The triangle marks the tip. Hatching shows missing metal. ')+more,
      saw?U('内筒の分離を見る','See plug separate'):U('最後まで見る','Finish')];
    if(phase==='finish')return [
      saw?U('内筒が外れる途中です','The plug is sliding out'):U(`${part}の斜線が広がります`,`More of ${part} is hatched`),
      U('正面図の丸を弧の端まで動かします。','Drag the dot to the end of the arc.'),U('最後まで見る','Finish')];
    return [
      saw?U('内筒が外れました','The plug has separated'):U(`${part}が壊れた例です`,`Damage to ${part}`),
      saw?U('外筒の中が空になりました。正面図と断面図を見比べましょう。','The housing is empty. Compare the front and side views.'):
        U('上の「損傷の例」で、もう一方の変化も見てみましょう。','Switch examples above to see what changes in the other case.'),
      saw?U('輪ができた場面へ','Review the ring'):U('途中に戻る','Review midpoint')];
  }

  function renderTurn() {
    const p=tool.progress, cutting=tool.force>0, prefix=cutting?'cut':'turn';
    const scene=cutting?cuttingScene(p):turnScene(p);
    const [title,tip,next]=cutting?cuttingInstructions(scene):{
      insert:[U('先端を差し込む','Insert the tip'),
        U('断面図のオレンジ色の柄を右へドラッグします。','Drag the orange handle to the right in the side view.'),U('差し込む','Insert')],
      turn:[U('約3分の1まで入りました','One third of the way in'),
        U('正面図の赤紫の丸を弧に沿って右へドラッグします。','Drag the magenta dot clockwise along the arc.'),U('止まるまで回す','Turn to the stop')],
      stop:[U('バーが引っかかりました','The bar catches'),
        U('バーが外筒の溝に当たり、内筒が止まりました。もう一度、丸を右下へ動かします。','The bar catches in the groove and stops the plug. Drag the dot down and right again.'),U('さらに回す','Continue')],
      slip:[U('かみ合わせが壊れました','The joint gives way'),
        U('この例ではバーの先が壊れ、切り欠きがそろわないまま内筒が回ります。','The tip of the bar breaks. The plug turns even with the cuts out of line.'),U('最後まで回す','Finish turning')],
      end:[U('内筒が回りました','The plug has turned'),
        U('バーの先が壊れた例です（拡大図の斜線）。扉が開くかどうかは判定しません（座学04）。','The hatched tip of the bar broke off. This model does not test whether the door opens (card 04).'),U('止まった瞬間へ','Review the stop')]
    }[scene.phase];
    const demo=$(prefix+'-demo'),range=$('turn-progress');
    demo.dataset.phase=scene.phase;
    demo.dataset.slide=String(p<=40);
    setText('turn-state',title);
    setText('turn-tip',tip);
    setText('turn-next',next);
    range.value=String(p);
    range.setAttribute('aria-valuetext',title+' ('+p+'%)');
    $('turn-compare').setAttribute('aria-expanded',String(tool.compare));
    setText('turn-compare',tool.compare?U('比較図を閉じる','Hide comparison'):
      cutting?U('損傷前後の比較図を見る','Compare before and after'):U('別の例を見る（鍵穴の変形）','Compare another outcome · bent keyway'));
    D.renderTurnDemo($(prefix+'-side'),$(prefix+'-front'),scene,state.lang,title+' '+tip);
  }
  let turnDrag=null,turnFrame=0;
  function setTurn(value) {
    const p=clamp(Math.round(value),0,100);
    if(p!==tool.progress){ tool.progress=p; renderTurn(); }
  }
  function cancelTurn() {
    if(turnFrame){cancelAnimationFrame(turnFrame);turnFrame=0;}
    const d=turnDrag;
    if(!d)return;
    turnDrag=null;
    if(d.svg.hasPointerCapture(d.id))d.svg.releasePointerCapture(d.id);
    setTurn(d.start);
  }
  function advanceTurn() {
    cancelTurn();
    const start=tool.progress;
    const pauseAt=tool.force===0?55:60;
    const end=start<40?40:(start<pauseAt || start===100)?60:100;
    if(reducedMotion.matches)return setTurn(end);
    const duration=tool.force===2 && start>=40 ? Math.max(650,(end-start)*38) : 650;
    let first;
    function step(t) {
      if(first===undefined)first=t;
      const u=Math.min(1,(t-first)/duration);
      setTurn(start+(end-start)*(1-Math.cos(Math.PI*u))/2);
      turnFrame=u<1?requestAnimationFrame(step):0;
    }
    turnFrame=requestAnimationFrame(step);
  }
  const drillIds=['drill-case-bar','drill-case-wall'];
  function bindTurnDemo() {
    radioKeys(drillIds,id=>{
      const wall=id===drillIds[1];
      if(tool.force!==2 || wall===tool.wall)return;
      cancelTurn();
      endDamageDrag();
      tool.wall=wall;
      tool.progress=0;
      renderForce();
    });
    on('turn-progress','input',e=>{
      const p=Number(e.target.value);
      cancelTurn(); setTurn(p);
    });
    on('turn-next','click',advanceTurn);
    on('turn-reset','click',()=>{cancelTurn();setTurn(0);});
    on('turn-compare','click',()=>{
      tool.compare=!tool.compare;
      if(tool.compare && tool.force===0) {
        tool.phase=2;
        tool.compareView='front';
      }
      renderTool();
      if(tool.compare)$('turn-compare').scrollIntoView({block:'start'});
    });
    for(const prefix of ['turn','cut']) for(const side of [true,false]) {
      const id=prefix+(side?'-side':'-front'),svg=$(id);
      // Some touch browsers use the SVG viewport for gesture arbitration.
      // Keep vertical scrolling outside the active arc and centre.
      if(!side)svg.addEventListener('touchmove',e=>{
        if(turnDrag?.svg===svg && e.touches.length===1 && e.cancelable)e.preventDefault();
      },{passive:false});
      on(id,'pointerdown',e=>{
        if((tool.force>0)!==(prefix==='cut') || tool.force<0)return;
        if(turnDrag || e.isPrimary===false || e.button!==0 || !e.target.closest('[data-turn-drag]'))return;
        if(side?tool.progress>40:tool.progress<40)return;
        e.preventDefault();
        cancelTurn();
        const r=svg.getBoundingClientRect();
        const x=r.left+r.width/2, y=r.top+r.height/2;
        // start: restored on cancel. value: follows the pointer, kept within
        // range, so that a pointer turning back past an end moves it at once.
        turnDrag={svg,id:e.pointerId,start:tool.progress,value:tool.progress,lastX:e.clientX,width:r.width,x,y,
          central:Math.hypot(e.clientY-y,e.clientX-x)<r.width*.16,
          angle:Math.atan2(e.clientY-y,e.clientX-x)};
        svg.setPointerCapture(e.pointerId);
      });
      function move(e) {
        const d=turnDrag;
        if(!d || d.svg!==svg || e.pointerId!==d.id)return;
        const dx=e.clientX-d.lastX;
        d.lastX=e.clientX;
        if(side){
          d.value=clamp(d.value+dx*40*640/(d.width*D.TURN_TRAVEL),0,40);
          if(dx>0 && d.value>=38)d.value=40;
          setTurn(d.value);
        } else {
          // Add the change since the last move, so crossing the far side of
          // the circle never makes the value jump.
          const angle=Math.atan2(e.clientY-d.y,e.clientX-d.x), a=angle-d.angle;
          d.angle=angle;
          if(!d.central && Math.hypot(e.clientY-d.y,e.clientX-d.x)<d.width*.16)return;
          const delta=d.central ? dx*150/d.width : Math.atan2(Math.sin(a),Math.cos(a))*120/Math.PI;
          // A quick sweep must not skip the checkpoint. A fresh gesture can
          // cross it. The slider can scrub the entire sequence directly.
          const limit=d.start<(tool.force===0?55:60)?60:100;
          d.value=clamp(d.value+delta,40,limit);
          if(delta>0 && d.value>=98)d.value=100;
          setTurn(d.value);
        }
      }
      on(id,'pointermove',move);
      on(id,'pointerup',e=>{
        if(turnDrag?.svg!==svg || e.pointerId!==turnDrag.id)return;
        move(e); turnDrag=null;
        if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
      });
      for(const name of ['pointercancel','lostpointercapture'])on(id,name,e=>{
        if(turnDrag?.svg===svg && e.pointerId===turnDrag.id)cancelTurn();
      });
    }
  }

  // The saw follows one sequence. The two drill examples branch from
  // an intact centre, never from each other. Buttons jump to the landmarks.
  const damageMarks=kind=>kind===2?[0,-100,100]:[-100,0,100];
  const damageOrder=()=> (tool.force===2?[1,0,2]:[0,1,2]).map(i=>'force-phase-'+i);
  function damageScene(kind,value) {
    const phase=kind===1 ? (value===-100?0:value<=0?1:2) : (value===0?0:value<0?1:2);
    const percent=phase===0?0:kind===1 && phase===1?value+100:Math.abs(value);
    return {phase,percent,partial:percent>0 && percent<100};
  }
  let damageDrag=null;
  function seekDamage(value) {
    if(tool.force<1)return;
    const next=clamp(Math.round(value),-100,100);
    if(next===tool.damage)return;
    tool.damage=next;
    tool.phase=damageScene(tool.force,next).phase;
    $('force-stage').dataset.scrub='true';
    renderForce();
  }
  function endDamageDrag(restore=true) {
    const d=damageDrag;
    if(!d)return;
    damageDrag=null;
    if(d.svg.hasPointerCapture(d.id))d.svg.releasePointerCapture(d.id);
    if(restore && d.kind===tool.force)seekDamage(d.start);
  }
  function bindDamage() {
    on('force-progress','input',e=>{
      const v=Number(e.target.value);
      endDamageDrag();
      seekDamage(v);
    });
    for(const id of ['force-side','force-model']){
      const svg=$(id),front=id==='force-model';
      on(id,'pointerdown',e=>{
        if(tool.force<1 || damageDrag || e.button!==0 || e.isPrimary===false ||
           !e.target.closest('[data-damage-drag]'))return;
        const width=svg.getBoundingClientRect().width;
        if(!width)return;
        e.preventDefault();
        const travel=width*D.damageTravel(front)/(front?470:640);
        damageDrag={svg,id:e.pointerId,kind:tool.force,x:e.clientX,start:tool.damage,base:tool.damage,travel};
        svg.setPointerCapture(e.pointerId);
      });
      function move(e) {
        const d=damageDrag;
        if(!d || d.svg!==svg || d.id!==e.pointerId)return;
        const dx=e.clientX-d.x;
        if(!d.moved && Math.abs(dx)<3)return;
        d.moved=true;
        const v=d.base+dx*200/d.travel;
        seekDamage(Math.abs(v)<5?0:v>96?100:v< -96?-100:v);
        // Past an end, start again from here (start is kept for a cancel).
        if(Math.abs(v)>100){d.base=clamp(v,-100,100);d.x=e.clientX;}
      }
      on(id,'pointermove',move);
      on(id,'pointerup',e=>{
        if(damageDrag?.svg!==svg || damageDrag.id!==e.pointerId)return;
        move(e);endDamageDrag(false);
      });
      for(const name of ['pointercancel','lostpointercapture'])on(id,name,e=>{
        if(damageDrag?.svg===svg && damageDrag.id===e.pointerId)endDamageDrag();
      });
    }
  }
  function showDamageProgress(data) {
    const saw=tool.force===1;
    const {phase,percent,partial}=damageScene(tool.force,tool.damage);
    $('force-phase').dataset.partial=String(partial);
    const label=saw ? (phase===2?U('内筒の分離','Separation'):U('輪','Ring')) :
      (phase===1?U('バー','Bar'):U('外筒','Housing'));
    const position=phase===0 ? data.labels[0] : label+' '+percent+'%';
    const slider=$('force-progress');
    slider.value=String(tool.damage);
    slider.setAttribute('aria-valuetext',position);
    if(!partial)return;
    if(saw && phase===2) {
      data.titles[phase]=U('内筒が外れる途中です','The plug is sliding out');
      data.bodies[phase]=U('横の図で内筒が左へ動きます。外筒から抜けると、正面に空洞が見えます。','In the side view, the plug moves left. The opening appears in the front view as the plug clears the housing.');
    } else if(saw) {
      data.titles[phase]=U('輪ができる途中です','A ring is forming');
      data.bodies[phase]=U('横の図では上下の2か所に、正面の図では輪に沿って、オレンジ色の跡が広がります。','Watch the two orange marks grow in the side view and the arc extend in the front view.');
    } else {
      data.titles[phase]=phase===1?U('バーの先が削れています','The end of the bar is being cut'):U('外筒の溝の壁が削れています','The groove wall is being cut');
      data.bodies[phase]=U('正面の円は刃が通る範囲です。正面図と断面図の斜線が、削れた金属を表します。中央に戻すと損傷前の図になります。','The circle shows the path of the bit. In both views, hatching marks the missing metal. Return to the center to see the intact lock.');
    }
  }

  // Opening the bent-keyway example should not change the view chosen
  // in the other comparisons or the picking simulator.
  const forceView=()=>tool.force===0?tool.compareView:tool.view;
  function renderForce() {
    const {force,phase}=tool;
    $('force-stage').dataset.view=forceView();
    for (let i=0;i<forceKinds.length;i++) {
      const thumbnail=$('force-thumb-'+i);
      if (!thumbnail.childElementCount) D.renderForce(thumbnail,i,state.lang);
    }
    if (force<0) return;
    setText('damage-action',U('道具を動かして変化を見よう','Move the tool and see what changes'));
    $('turn-demo').hidden=force!==0;
    $('cut-demo').hidden=force===0;
    $('drill-options').hidden=force!==2;
    for(const [i,id] of drillIds.entries()){
      const current=tool.wall===(i===1);
      $(id).setAttribute('aria-checked',String(current));
      $(id).tabIndex=current?0:-1;
    }
    $('force-comparison').hidden=!tool.compare;
    $('force-playback').hidden=force===0;
    if(force===0)$('force-phase').dataset.partial='false';
    $('turn-progress').setAttribute('aria-label',force===0?U('挿入から回転までの動きを追う','Review insertion and rotation'):U('道具の動きと損傷の変化を追う','Review movement and damage'));
    setText('motion-note',force===0?
      U('断面図は先端の深さを、正面図は回転を示します。深さや角度はこの模型での例です。','The side view shows depth. The front view shows rotation. Depth and angles are illustrative.'):
      U('弧の丸は再生位置を示します。変化が見えるように道具を透かしています。扉が開くかどうかは判定しません。','The dot controls playback. The tool fades to reveal the changes underneath. This model does not test whether the door opens.'));
    renderTurn();
    showSpecimen('force-canvas',specimenKeys[force]);
    const examples=[
      {
        name:U('強制回転具（破壊用シリンダー回し）','Cylinder turning tool'),
        point:U('何が内筒の回転を止めている？','What keeps the plug from turning?'),
        concept:U('切り欠きがそろわないと、ロッキングバーが外筒の溝に引っかかります。鍵穴に入った工具が内筒をねじろうとすると、バーと溝の壁がその力を受け止めます。','When the cuts are out of line, the locking bar engages a groove in the housing. Twisting a tool in the keyway puts a load on that joint.'),
        note:U('かみ合わせが失われると、切り欠きがそろわなくても内筒が回ることがあります。ロッキングバーが必ず折れるわけではありません。','If the joint fails, the plug may turn even with the cuts out of line. This does not mean the locking bar always breaks.'),
        feature:U('先端は鍵の形に似ています。溝のある短い部分だけが鍵穴に入ります。','The tip resembles a short key. Only the short, grooved end enters the keyway.'),
        caption:U('別の例　鍵穴の変形','Another outcome · bent keyway'),
        labels:[U('損傷前','Intact'),U('ねじる力','Torque'),U('変形の例','Deformation')],
        titles:[U('内筒は回らない状態です','The plug is locked'),U('軸を中心にねじる力がかかります','The tool applies torque'),U('鍵穴の縁が変形した例です','The edge of the keyway has bent')],
        bodies:[
          U('中央の鍵穴がある部分が内筒です。正しい鍵なら、ディスクの切り欠きがそろって内筒が回ります。','The plug is the central part with the keyway. A matching key lines up the cuts so the plug can turn.'),
          U('矢印は内筒を回そうとする力を示します。この時点では、バーが回転を止めています。','The arrows show torque on the plug. The bar is still holding the plug in place.'),
          U('強い力で金属が変形した状態を描いています。どこが壊れるかは錠前の構造によって違います。','This example shows deformed metal. Which parts give way depends on the design of the lock.')
        ],
        why:U('鍵穴が壊れても、必ずしも錠前が開くとは限りません。','A damaged keyway can still leave a lock closed.')
      },
      {
        name:U('ホールソー','Hole saw'),
        point:U('なぜ削った跡が輪になる？','Why does the cut form a ring?'),
        concept:U('金属を削るのは筒の縁に並んだ刃です。中央の金色のガイドは刃より手前に突き出しています。横から見ると、ガイドと刃の長さの違いが分かります。','Teeth around the rim cut a ring. The flat gold guide projects beyond the teeth. The side view shows how far the two parts extend.'),
        note:U('正面から見た輪を真ん中で切ると、横の断面では離れた2か所に削った跡が現れます。','A slice through the center of the ring shows two separate cuts in the side view.'),
        feature:U('筒の縁に刃が並んでいます。この模型では、中央の金色の部品が鍵の形をしたガイドです。鍵穴に収まり、筒の中心がずれるのを防ぎます。','Teeth line the rim of the cup. In this model, the gold key-shaped guide fits the keyway to keep the cup centered.'),
        caption:U('下のホールソーを左右にドラッグします。正面図の橙色の弧は、輪を削る作業の進み具合を表します。','Drag the saw right to advance or left to rewind. The orange arc in the front view shows progress as the ring is cut.'),
        labels:[U('損傷前','Intact'),U('削れた輪','Ring cut'),U('内筒の分離','Plug out')],
        titles:[U('外筒の中に内筒が収まっています','The plug sits inside the housing'),U('内筒を留める部分が輪の形に削れました','A ring of metal has been cut away'),U('外筒を残して内筒が外れました','The plug has separated from the housing')],
        bodies:[
          U('鍵穴があるのが内筒です。合う鍵を使うと回りますが、手前に抜けないように留めてあります。','The part with the keyway is the plug. It can turn with the right key, but a retaining feature keeps it from sliding out.'),
          U('横の断面で入口の上下にある橙色の短い線を見てください。正面から見ると、2本の線は1つの輪の一部です。中央の鍵穴は元の形のままです。','Look for the short orange lines above and below the entrance in the side view. Both belong to the same ring in the front view. The keyway is intact.'),
          U('この例では内筒を留めていた部分がなくなりました。横の図では左に内筒、右に外筒が見えます。正面図の中央は空洞です。','The retaining material is gone. The side view shows the plug on the left and the housing on the right. The front view shows the empty housing.')
        ],
        why:U('内筒が外れても、ドアを留めるかんぬきが動いたとは限りません。','Removing the plug does not necessarily retract the bolt that holds the door shut.')
      },
      {
        name:U('ガイド付きドリル','Guided drill'),
        point:U('丸い穴と輪の違いは？','How does a hole differ from a ring?'),
        concept:U('ドリルは円の内側も削ります。正面から見た橙色の円は刃が通った範囲です。同じ穴を横から切って見ると、帯の形に見えます。','The drill removes material across the circle. The orange circle marks the path of the bit from the front. A lengthwise section of the same hole looks like a strip.'),
        note:U('③の斜線は、金属が削れた範囲です。バーが壊れた場合と、バーを受ける外筒の溝の壁が壊れた場合を、別々の例として比べます。','Hatching in step 3 marks missing metal. Compare two separate examples of damage, one to the bar and one to the groove wall in the housing.'),
        feature:U('金色の部品は鍵穴の形に合うガイドです。らせん状の溝がある刃は、ガイドとは別に動きます。','The gold guide matches the shape of the keyway. The spiral bit moves independently of the guide.'),
        caption:U('下のドリルを左右にドラッグします。左はバー、右は外筒の例です。中央に戻すと損傷前です。','Drag the drill left for damage to the bar or right for damage to the housing. Return to the center to reset.'),
        labels:[U('損傷前','Intact'),U('バーの破壊','Bar damage'),U('外筒（バーを受ける溝の壁）の破壊','Housing damage (groove wall)')],
        titles:[U('バーが内筒と外筒にまたがっています','The bar bridges the two parts'),U('バーの先が壊れています','The end of the bar is broken'),U('バーを受ける溝の壁が壊れています','The groove wall in the housing is broken')],
        bodies:[
          U('青緑のロッキングバーが外筒の溝に引っかかり、内筒の回転を止めています。バーと外筒のどちらが壊れたか、2つの例を見比べましょう。','The teal locking bar sits in a groove in the housing and keeps the plug from turning. Compare the two examples to see which part is damaged.'),
          U('正面図の左下にバーの先を拡大しました。斜線の部分が削れ、外筒の溝に届かなくなりました。溝は元のままです。','The inset at the lower left of the front view magnifies the end of the bar. Hatching marks the missing part. The bar no longer reaches the intact groove.'),
          U('斜線で示した外筒の溝の壁が削れ、バーを受け止められなくなりました。バーの形は変わっていません。','Hatching marks the missing part of the groove wall. The wall can no longer stop the bar. The bar itself is intact.')
        ],
        why:U('座学12で紹介する超硬板は、刃の進みを妨げて中の部品を守ります。','The carbide plate in card 12 helps protect the parts inside by resisting the drill bit.')
      }
    ];
    const data=examples[force];
    if(force>0)showDamageProgress(data);
    const group=$('force-phase'),first=$(damageOrder()[0]);
    if(group.firstElementChild!==first)group.insertBefore(first,group.firstElementChild);
    for(const [id] of forcePhases) {
      const b=$('force-phase-'+id),active=Number(id)===phase;
      b.tabIndex=active?0:-1;
      b.setAttribute('aria-checked',String(active));
    }
    for(const [id,value] of [['name',data.name],['point',data.point],['concept',data.concept],['note',data.note],['caption',data.caption],['feature',data.feature],
      ['title',data.titles[phase]],['body',data.bodies[phase]],['aha',data.why]]) setText('force-'+id,value);
    $('force-phase').dataset.kind=String(force);
    data.labels.forEach((label,i)=>setText('force-phase-'+i,label));
    // In a narrow row the parenthetical explanation moves out of view.
    // Keep the complete name available to assistive technology.
    const wall=$('force-phase-2');
    wall.setAttribute('aria-label',data.labels[2]);
    const parts=force===2 && wall.childNodes.length===1 && data.labels[2].match(/^(.*?)( ?[（(].*?[）)])(.*)$/);
    if(parts){
      const [,start,detail,end]=parts;
      const note=document.createElement('span');
      note.className='wall-detail';
      note.textContent=detail;
      wall.replaceChildren(start,note,end);
    }
    $('force-canvas').setAttribute('aria-label',data.name+U('を回す',' · Rotate'));
    D.renderForceSide($('force-side'),force,phase,state.lang,U('断面図　','Side section · ')+data.titles[phase],data.bodies[phase],tool.damage);
    D.renderDamage($('force-model'),force,phase,state.lang,U('正面図　','Front view · ')+data.titles[phase],data.bodies[phase],tool.damage);
  }


  function showPickStep(step) {
    const shown=pickSteps.map(([id])=>id).filter(id=>!$('path-'+id).hidden);
    for (const [id] of pickSteps) {
      const current=id===step?'step':'false';
      $('step-'+id).setAttribute('aria-current',current);
      $('path-'+id).setAttribute('aria-current',current);
      if (id===step) $('path-'+id).dataset.progress=`${shown.indexOf(id)+1}/${shown.length}`;
    }
  }

  function nextToolDisc(m, selected) {
    const needsPush = x => m.firstPass ? x.offset > 1 : x.offset > 0 && x.under !== 'half';
    const d = m.discs[selected];
    return needsPush(d) ? d : m.discs.find(needsPush);
  }

  function toolFeedback(m, selected=tool.selected, mech=tool.mech) {
    const { mode, tension, tried } = mech;
    const d = m.discs[selected], num = d.index, trap = mode === 'trap', simple = mode === 'none';
    const prep = m.discs.filter(x => x.step < C.MAX_DEPTH && x.offset <= 1).length;
    const preparing = tool.hints && tension && !simple && !m.over && !m.open && !m.blocked && !tool.revealed;
    $('tool-ready').hidden = !preparing || !m.firstPass;
    const compare = Boolean(tool.revealed && !m.canTurn && !m.over);
    $('compare-cuts').hidden = !compare || !tool.hints;
    if (compare && tool.hints) D.renderCuts($('cut-example'),d,state.lang);
    setText('tool-ready',U(`準備：${prep}/7枚`,`First pass: ${prep}/7`));
    const next = nextToolDisc(m,selected);
    const go = next === d ? U(`${num}番をもう1段押します。`,`Push disc ${num} once more.`) : next ? U(`次は${next.index}番です。`,`Try disc ${next.index} next.`) : U('内筒を回してみましょう。','Try turning the plug.');
    let title = m.firstPass ? U(`A溝：${m.shallow}枚`,`At A: ${m.shallow}`) :
      U(`B溝にそろった：${m.apparent}/9枚`,`At B: ${m.apparent}/9 discs`);
    if (m.firstPass && m.apparent) title += U(`　B溝：${m.apparent}枚`,` · B: ${m.apparent}`);
    if (trap && !tool.confirmed) title = m.firstPass
      ? U(`手応えあり：${m.shallow + m.apparent}/9枚`,`Felt a change: ${m.shallow + m.apparent}/9`)
      : U(`B溝の手応え：${m.apparent}/9枚`,`Feels like B: ${m.apparent}/9 discs`);
    let step = m.firstPass ? 'a' : 'b';
    let body, why = m.firstPass ? U('A溝は浅いので、バーが奥まで入りません。','Groove A is too shallow for the bar to enter fully.') :
      U('B溝ではディスクが少し動きます。これを遊びといいます。','At B, the disc can wiggle a little. This is called play.');
    if (!tension) {
      step = 'tension'; title = U('まずテンションをかけます','Start by applying tension');
      body = U('レンチで内筒を少し回すと、押した位置にディスクを保てます。','A slight turn with the wrench holds each disc where you push it.');
      why = trap ? U('この模型の決まりで、2枚に本物とよく似た半切り欠きがあります。','In this model, two discs have a half cut that feels like a full cut.') :
        U('テンションを切ると、9枚とも元の位置に戻ります。','Release tension to reset all nine discs.');
    } else if (m.open) {
      step = 'turn'; title = U('開きました。9枚ともB溝です','Open! All nine discs are at B');
      body = U('バーが9枚の切り欠きに入り、内筒が90°回りました。','The bar entered all nine cuts and the plug turned 90°.');
      why = U('鍵で開けたときと同じように、バーが外筒の溝を抜けました。','Just as with a matching key, the bar has cleared the housing.');
    } else if (m.over) {
      const x = m.over;
      title = U(`${x.index}番を押しすぎました`,`Disc ${x.index} went past B`);
      body = (x.under === 'C' ? U('C溝で止まりました。','It reached C. ') : U('B溝を通り過ぎました。','It went beyond the cut. ')) +
        U('「やり直す」で9枚を元に戻し、テンションをかけ直します。','Restart resets all nine discs and reapplies tension.');
      why = U('この模型では、1枚だけ戻すことはできません。','In this model, you cannot reset just one disc.');
    } else if (m.blocked || (tool.revealed && !m.canTurn)) {
      step = 'trap';
      const remaining = m.discs.filter(x => x.under === 'half').length;
      title = m.blocked ? U('半切り欠きで停止','Plug stopped at a half cut') :
        remaining === 1 ? U('浅い溝はあと1枚です','One shallow cut left') :
        U('浅い溝を2枚探しましょう','Find the two shallow cuts');
      body = d.under === 'half'
        ? U(`${num}番は見本の半分の深さです。`,`The cut on disc ${num} is half as deep as B.`)
        : U(`${num}番は見本と同じです。別の番号を選びます。`,`The cut on disc ${num} matches B. Compare another disc.`);
      why = d.under === 'half'
        ? U(`${num}番をもう1段押します。`,`Push disc ${num} once more.`)
        : U(`浅い溝はほかに${remaining}枚です。`,remaining===1?'One other cut is shallow.':'Two other cuts are shallow.');
    } else if (m.apparent === C.COUNT) {
      step = 'turn';
      body = U('9枚とも少し遊びがあります。内筒を回して確かめましょう。','All nine discs have some play. Try turning the plug.');
      why = trap && !tool.confirmed ? U('手応えが同じでも、深さが違う溝があります。','Two cuts can feel alike but have different depths.') :
        U('切り欠きが一列になると、バーが中に入れます。','The bar can enter once the cuts form a single channel.');
    } else {
      const which = U(`${num}番`,`Disc ${num}`);
      if (d.under === 'A') body = which + U('がフッと軽くなりました。', ' feels lighter. ') + (m.firstPass ? go : U('もう1段でB溝です。','Push once more for B.'));
      else if (d.under) body = which + U('には少しだけ動く余裕（遊び）があります。',' can wiggle a little. This is called play. ') + go;
      else if (!simple && d.step === 4) body = which + U('にはA溝がありません。',' has no A groove. ') + (m.firstPass ? go : U('1段だけ押します。','Push just once.'));
      else if (d.depth === C.REST) body = U(`${num}番です。「1段押す」を選びます。`,`Press “Push once” to move disc ${num}.`);
      else body = U(`${num}番を${C.REST-d.depth}段押しました。もう1段押します。`,
        `Disc ${num} moved ${C.REST-d.depth} ${C.REST-d.depth === 1 ? 'step' : 'steps'}. Push once more.`);
      if (m.firstPass) why = U('A溝のない3番と8番を除き、A溝かB溝まで進んだ枚数を「準備」に数えます。','The first pass counts discs at A or B, except discs 3 and 8, which have no A groove.');
      if (d.under === 'A' && !m.firstPass && !m.apparent) why = U('7枚の準備ができました。今度は9枚全部をB溝にそろえます。','Seven discs are ready. Now line up all nine at B.');
      if (tried) body = U('バーが止まりました。','The bar stopped. ') + go;
      if (m.tilted) why = U('カクンとバーが傾きました。まだ全部はそろっていません。','The bar tipped slightly. Some discs are still out of line.');
    }
    if (!tool.hints) {
      // Keep the model's feedback, including the deceptive feel of a half cut.
      if (!tension) {
        title=U('テンションなし','No tension');
        body=U('9枚とも元の位置です。','All nine discs are at rest.');
      } else if (m.over) {
        body=m.over.under==='C' ? U('C溝で止まりました。','It reached C.') : U('B溝を通り過ぎました。','It went beyond B.');
      } else if (!m.open) {
        if (m.blocked) title=U('バーが途中で止まりました','The bar stopped partway');
        else if (compare) title=U('内筒は回りません','The plug is locked');
        body = d.under==='A' ? U(`${num}番が軽くなりました。`,`Disc ${num} feels lighter.`) :
          d.under ? U(`${num}番には少しだけ動く余裕（遊び）があります。`,`Disc ${num} has a little room to move (play).`) :
          U(`${num}番を${C.REST-d.depth}段押した状態です。`,`Disc ${num} has moved ${C.REST-d.depth} ${C.REST-d.depth === 1 ? 'step' : 'steps'}.`);
        if (tried && !m.blocked) body += U('バーが止まりました。',' The bar stopped.');
      }
    }
    if (demo?.playing && tool.hints && tension && !m.open && d.depth===C.REST && !tool.revealed && (simple || d.step!==4)) {
      body=U(`${num}番の切り欠きとバーの位置に注目してください。`,`Watch the cut on disc ${num} as it moves toward the bar.`);
    }
    setText('tool-title', title); setText('tool-body', body); setText('tool-aha', why);
    showPickStep(step);
    $('tool-status').classList.toggle('warn', Boolean(m.over || m.blocked));
    return next;
  }

  // Navigation and both drawings use the same cue. A false cut is never
  // singled out until the learner has tried turning and selected that disc.
  function toolCue(m, next) {
    const index=tool.selected, d=m.discs[index];
    if (!tool.mech.tension) return {action:'tension',index};
    if (m.open) return {action:'open',index};
    if (m.over) return {action:'restart',index:m.over.index-1};
    if (tool.revealed && !m.canTurn) return {action:d.under==='half'?'push':'compare',index};
    if (m.apparent===C.COUNT) return {action:'turn',index};
    return next && next.index!==d.index ? {action:'next',index:next.index-1} : {action:'push',index};
  }

  // A demonstration uses the same cues and actions as the manual controls.
  // Only completed gestures change the model. Pausing keeps the preview.
  let demo = null;
  function stopDemo() {
    if (demo) cancelAnimationFrame(demo.frame);
    demo=null;
  }
  function pauseDemo() {
    if (!demo?.playing) return;
    cancelAnimationFrame(demo.frame);
    demo.playing=false;
    if (toolMotion) {
      cancelAnimationFrame(toolMotion.frame);
      toolMotion.last=null;
    }
    renderTool();
  }

  function demoMove(m) {
    const {action,index}=toolCue(m,nextToolDisc(m,tool.selected));
    if (m.blocked) return {action:'turn',ms:2200};
    if (action==='compare') return {action:'next',index:(index+1)%C.COUNT,ms:1050};
    if (action==='next') return {action,index,ms:600+60*Math.abs(index-tool.selected)};
    return {action,ms:action==='turn'?1600:tool.revealed?1450:800};
  }

  function playDemo(act,select) {
    const run=demo={elapsed:0,...demo,playing:true,last:null};
    if (toolMotion) toolMotion.frame=requestAnimationFrame(toolMotion.step);
    function tick(time) {
      if (demo!==run || !run.playing) return;
      if (!toolMotion) {
        if (!run.move) {
          run.model=C.sampleTool(tool.mech);
          run.move=demoMove(run.model);
        }
        const {action,index,ms}=run.move;
        if (run.last!==null) run.elapsed+=clamp(time-run.last,0,80);
        const progress=1-(ms-run.elapsed)/Math.min(ms*.55,500);
        if (run.elapsed>=ms) {
          run.elapsed=0;
          run.move=run.gesture=null;
          if (action==='next') select(index,true);
          else act(action,true);
        } else if (!reducedMotion.matches && progress>0) {
          const f=progress*progress*(3-2*progress);
          run.gesture=action==='next'
            ? {kind:'slide',position:tool.selected+f*(index-tool.selected),lift:0}
            : {kind:action==='push'?'pick':'wrench',position:tool.selected,lift:f};
          drawTools(run.model,null,tool.selected,run.gesture);
        }
      }
      run.last=time;
      if (demo===run && run.playing) run.frame=requestAnimationFrame(tick);
    }
    run.frame=requestAnimationFrame(tick);
    renderTool();
  }

  function demoControls(m) {
    const button=$('tool-next');
    const id=demo ? (demo.playing?'pause':'resume') :
      toolMotion ? '' : m.open ? 'replay' : !tool.mech.tension ? 'start' : '';
    button.dataset.demo=id;
    if (!id) return;
    button.classList.remove('primary');
    setText('tool-next',{
      start:U('▶ 自動で見る','▶ Watch demo'), pause:U('Ⅱ 一時停止','Ⅱ Pause'),
      resume:U('▶ 再開','▶ Resume'), replay:U('↻ もう一度','↻ Replay')
    }[id]);
    if (!demo) return;
    if (demo.playing) {
      $('tool-push').classList.remove('primary');
      $('tool-turn').classList.remove('primary');
    }
    if (!demo.playing) {
      setText('tool-drag-note',toolMotion ? U('一時停止中　再開で続きを見る','Paused · Resume to finish the turn') :
        U('一時停止中　番号を選ぶと手動に戻ります','Paused · Select a disc to take over'));
      return;
    }
    const move=demoMove(m);
    const n=tool.selected+1;
    setText('tool-drag-note',U('自動再生中　','Demo · ')+(
      toolMotion ? U('内筒の回転に注目','Watch the plug turn') :
      m.blocked ? U('半切り欠きで止まりました','Stopped at a half cut') :
      move.action==='tension' ? U('レンチに注目','Watch the wrench') :
      move.action==='turn' ? U('9枚がそろったか確認','Check all nine discs') :
      move.action==='next' ? U(`${n}番 → ${move.index+1}番`,`Disc ${n} → ${move.index+1}`) :
      U(`${n}番を1段押します`,`Push disc ${n} once`)));
  }

  // The mechanical model has two end states. Draw intermediate angles for
  // the trip between them and only announce the result at the end.
  let toolMotion = null;
  function finishToolTurn() {
    if (!toolMotion) return;
    if (demo && toolMotion.to<toolMotion.from) tool.view='stack';
    cancelAnimationFrame(toolMotion.frame);
    toolMotion=null;
  }
  function startToolTurn(from, target) {
    const distance=Math.abs(target.angle-from);
    if (distance<.001 || reducedMotion.matches) return;
    const motion=toolMotion={
      frame:0, last:null, elapsed:0, from, to:target.angle,
      duration:Math.max(300,TURN_TIME[state.speed]*distance/C.TURN),
      drawing:{...target, open:false, blocked:false, angle:from}
    };
    function step(time) {
      if (motion!==toolMotion) return;
      if (motion.last!==null) motion.elapsed+=clamp(time-motion.last,0,80);
      motion.last=time;
      if (motion.elapsed>=motion.duration) {
        finishToolTurn();
        renderTool();
        return;
      }
      motion.drawing.angle=motion.from+(motion.to-motion.from)*motion.elapsed/motion.duration;
      drawTools(motion.drawing,null,tool.selected);
      motion.frame=requestAnimationFrame(step);
    }
    motion.step=step;
    motion.frame=requestAnimationFrame(step);
  }
  function renderToolFace() {
    D.renderToolFace($('tool-face'),{lang:state.lang,angle:0,wrenchVisible:tool.wrenchVisible});
  }
  function renderTool() {
    cancelTurn();
    endToolDrag();
    const { mode, tension, tried } = tool.mech;
    const force = tool.kind === 'force', simple = mode === 'none', trap = mode === 'trap';
    const projection=!wide.matches && tool.view==='front' ? 'front' : tool.topView ? 'top' : 'stack';
    for (const [name, choices, value] of [['tool-kind',toolKinds,tool.kind],['tool-groove',grooveKinds,mode],['tool-view',pickViews,projection],['force-view',forceViews,forceView()],['force-kind',forceKinds,String(tool.force)]]) {
      for (const [id] of choices) {
        const b = $(name+'-'+id);
        b.tabIndex = id === (value==='-1' ? '0' : value) ? 0 : -1;
        b.setAttribute('aria-checked', String(id === value));
      }
    }
    $('tool-reset-note').hidden = $('pick-lesson').hidden = $('pick-panel').hidden = $('tool-dummies').hidden = force;
    $('force-choice').hidden = !force;
    $('force-observe').hidden = $('force-panel').hidden = !force || tool.force<0;
    if (force) return renderForce();
    if (state.tab==='tool') {
      showSpecimen('pick-canvas','pick');
      showSpecimen('wrench-canvas','wrench');
      for (const [kind] of grooveKinds) {
        const figure = $('groove-example-'+kind);
        if (figure.childElementCount===0) D.renderGrooveProfile(figure,kind,state.lang);
      }
    }
    if (state.tab==='tool' && $('tool-face').childElementCount===0) renderToolFace();
    setText('wrench-state',tool.wrenchVisible?'ON':'OFF');
    $('wrench-toggle').setAttribute('aria-pressed',String(tool.wrenchVisible));
    const m = C.sampleTool(tool.mech);
    const intro = simple ? U('9枚とも切り欠きはB溝だけです。','Each disc has only groove B.') :
      trap ? U('2枚に半切り欠きがあります。','Two discs have half cuts.') :
      U('段差によってダミーの溝の数が変わります。','The step determines which dummy grooves appear.');
    setText('tool-intro', U('ばねの力と摩擦を省いた模型です。','This model omits spring force and friction. ') + intro);
    setText('tool-demo-help',U('「自動で見る」で、ピックの動きを真上から見られます。真横にも切り替えられます。一時停止して番号を選ぶと、そこから自分で試せます。','Choose “Watch demo” to follow the pick from above. Switch to Side for a cross section. Pause and select a disc to take over.'));
    $('step-a').hidden = $('path-a').hidden = simple;
    $('step-trap').hidden = $('path-trap').hidden = !trap;
    setText('step-tension',U('レンチで内筒を少し回します。','Apply tension to hold the discs in place.'));
    setText('step-a',trap ? U('3番と8番は後で押します。手応えが変わったら次の1枚に移ります。','Skip 3 and 8. Stop at the first change in feel.') :
      U('3番と8番を除く7枚を、浅いA溝まで押します。','Move seven discs to A. Leave 3 and 8 for later.'));
    setText('step-b',simple ? U('少しだけ動く余裕（遊び）が出たら、次の1枚に移ります。','Move to the next disc when you feel a little play.') :
      U('A溝からもう1段でB溝です。3番と8番は最初から1段だけ押します。','Move all nine to B. Include 3 and 8 this time.'));
    setText('step-turn',U('9枚そろったら、内筒を回します。','Turn the plug when all nine line up.'));
    setText('step-trap',U('途中で止まったら、溝の深さを見比べます。','If it stops, compare the cut depths.'));

    const turning=Boolean(toolMotion);
    if (m.open && !turning) { tool.confirmed=true; stopDemo(); }
    $('tool-status').setAttribute('aria-live',demo?.playing?'off':'polite');
    // Releasing tension would let the discs fall back while the bar is in the cuts.
    const held=turning || (tension && tried);
    $('tool-tension').disabled=held;
    $('tool-tension-note').hidden=!held || turning;
    if (held) $('tool-tension').setAttribute('aria-describedby','tool-tension-note');
    else $('tool-tension').removeAttribute('aria-describedby');
    $('tool-disc').disabled=turning;
    $('tool-turn').setAttribute('aria-disabled',String(turning || !tension));
    $('tool-turn').disabled=!tension;
    $('tool-stage').dataset.view = tool.view;
    $('tool-marks').querySelector('.marker-possible').hidden=!trap;
    $('tool-stack').setAttribute('aria-describedby','tool-marks tool-orientation');
    $('tool-stage').setAttribute('aria-busy',String(turning));
    $('tool-hints').setAttribute('aria-pressed', String(tool.hints));
    const hintLabel=U('ヒント','Hints') + (tool.hints ? ' ON' : ' OFF');
    const [,jaGrooves,enGrooves]=grooveKinds.find(([id])=>id===mode);
    setText('tool-hints',hintLabel);
    setText('settings-caption',hintLabel + U('　ダミーの溝：'+jaGrooves,' · Dummy grooves: '+enGrooves));
    $('tool-steps').hidden = $('tool-why').hidden = !tool.hints;
    $('tool-solo').hidden = tool.hints;
    setText('tool-solo',demo ? U('ヒントOFF','Hints off') : U('ヒントOFF　自分で試そう','Hints off · Try on your own'));
    if (turning) {
      const forward=toolMotion.to>toolMotion.from;
      $('tool-push').disabled=true;
      $('tool-next').disabled=!demo;
      if (!demo) setText('tool-next',U('次の1枚','Next disc'));
      $('compare-cuts').hidden=$('tool-ready').hidden=true;
      $('tool-drag-note').classList.remove('ready');
      $('tool-status').classList.remove('warn');
      setText('tool-drag-note',U('正面図のバーに注目 ↓','Watch the bar in the front view ↓'));
      setText('tool-title',demo && !demo.playing ? U('内筒の回転を一時停止しました','Plug rotation paused') :
        forward?U('内筒が回っています','The plug is turning'):U('内筒が戻っています','The plug is turning back'));
      setText('tool-body',U('青緑のバーと紫のシアラインの位置を見比べてください。','Compare the teal bar with the purple shear line.'));
      setText('tool-aha',U('回転は正面図で、板の並びは回す前の図で見ます。','The front shows rotation. The other views keep the original layout.'));
      showPickStep('turn');
      drawTools(toolMotion.drawing,null,tool.selected);
      demoControls(m);
      return;
    }
    const next = toolFeedback(m);
    const cue = tool.hints ? toolCue(m,next) : null;
    const target = tool.hints ? (next ? next.index-1 : null) : (tool.selected+1)%C.COUNT;
    const move = target!==null && target!==tool.selected;
    $('tool-next').disabled = !demo && !m.over && !move && tension && !m.open;
    $('tool-next').classList.toggle('primary',cue?.action==='restart'||cue?.action==='next');
    const compare = tool.hints && tool.revealed && !m.canTurn && !m.over;
    $('tool-disc').classList.toggle('compare-disc',cue?.action==='compare');
    $('tool-push').classList.toggle('primary',cue?.action==='push');
    $('tool-turn').classList.toggle('primary',cue?.action==='turn');
    $('tool-next').dataset.index = target ?? '';
    if (!demo && tension && !m.open) setText('tool-next',m.over ? U('やり直す','Restart') : move && tension && !m.open && tool.hints ? U(`${target+1}番へ`,`Go to ${target+1}`) : U('次の1枚','Next disc'));
    $('tool-push').disabled = !tension || m.open || m.discs[tool.selected].depth === 0;
    $('tool-tension').setAttribute('aria-pressed',String(tension));
    setText('tool-tension',tension ? U('テンションを切る','Release tension') : U('テンションをかける','Apply tension'));
    setText('tool-turn',tried ? U('内筒を戻す','Return plug') : U('内筒を回す','Turn plug'));
    $('tool-disc').value = tool.selected;
    if(compare) $('tool-disc').setAttribute('aria-describedby','tool-body');
    else $('tool-disc').removeAttribute('aria-describedby');
    const cut=m.discs[tool.selected].under;
    // Do not give away a deceptive cut before the comparison.
    if(cue && cut) cue.cut=trap && !tool.confirmed && !tool.revealed && !m.open && (cut==='B'||cut==='half') ? 'B?' : cut;
    const note=$('tool-drag-note');
    note.classList.remove('ready');
    setText('tool-drag-note',m.open ? U('内筒が回りました。','The plug has turned.') :
      cue?.action==='restart' ? U('「やり直す」で最初の位置へ','Choose Restart to reset all nine') :
      cue?.action==='compare' ? U('番号を変えて溝を比較','Select a disc to compare cuts') :
      cue?.action==='next' ? U(`次は${cue.index+1}番を選択`,`Select disc ${cue.index+1} next`) :
      !wide.matches && tool.view==='front' ? U('正面からバーの動きを見てみましょう。','Watch the bar in the front view.') :
      !tension ? U('レンチの柄を上へドラッグ ↑','Drag the wrench handle up ↑') :
      (cue?.action==='turn' || (!cue && m.apparent===C.COUNT && !tried)) ? U('レンチの柄を上へドラッグして回す ↑','Drag the wrench handle up to turn ↑') :
      pushDirection(tool.selected));
    demoControls(m);
    drawTools(m,demo?.gesture ? null : cue,tool.selected,demo?.gesture);
  }

  // Dragging has its own view of the model. Only pointerup may commit a step.
  let toolDrag = null;
  // Until the first turn reveals it, a half cut looks like a full cut in
  // every drawing, just as it feels like one. The model itself is unchanged.
  function shownTools(model) {
    if (tool.mech.mode!=='trap' || tool.revealed || tool.confirmed || model.open) return model;
    if (!model.discs.some(d=>d.under==='half')) return model;
    return {...model, discs:model.discs.map(d=>d.under!=='half' ? d : {...d,
      depth:d.step, offset:0, aligned:true, under:'B', room:C.CUT_DEPTH, angle:0,
      pose:C.poseAngle(d.side,d.step), miss:null})};
  }
  function drawTools(model, cue, selected, gesture) {
    model = shownTools(model);
    const draw = { model, cue, topView:tool.topView, confirmed:tool.confirmed, angle:model.angle, wrenchVisible:tool.wrenchVisible, lang:state.lang, selected, gesture, crop:false, compactStack:compactStack.matches, tight:true, hideTurnNote:true };
    const angle=String(model.angle);
    $('tool-stack').setAttribute('data-turn-angle',angle);
    $('tool-front').setAttribute('data-turn-angle',angle);
    if (toolMotion) {
      const degrees=toolMotion.from<toolMotion.to?Math.floor(model.angle):Math.ceil(model.angle);
      draw.displayAngle=degrees;
      setText('tool-turn',(demo && !demo.playing ? U('停止中 ','Paused ') : U('回転中 ','Turning '))+degrees+'°');
    }
    D.renderStack($('tool-stack'),draw);
    D.renderFront($('tool-front'),draw);
  }

  function endToolDrag() {
    const drag=toolDrag;
    if (!drag) return;
    toolDrag=null;
    cancelAnimationFrame(drag.frame);
    drag.stack.classList.remove('is-dragging');
    $('tool-status').removeAttribute('aria-busy');
    if (drag.stack.hasPointerCapture(drag.id)) drag.stack.releasePointerCapture(drag.id);
    return drag;
  }
  function cancelToolDrag() {
    if (endToolDrag()) renderTool();
  }

  function pushDirection(index) {
    if (tool.topView) return C.LOCK.sides[index]==='L'
      ? U('真上の図　左のディスクは上へ ↑','Top view · Left disc · Drag up ↑')
      : U('真上の図　右のディスクは下へ ↓','Top view · Right disc · Drag down ↓');
    return C.LOCK.sides[index]==='L'
      ? U('下の図　左のディスクは下へ ↓','Lower view · Left disc · Drag down ↓')
      : U('下の図　右のディスクは上へ ↑','Lower view · Right disc · Drag up ↑');
  }

  function bindToolDrag(stack,act,select) {
    const target='[data-tool-drag], [data-part="disc-number"]';
    const belongs=e=>toolDrag && toolDrag.id===e.pointerId;
    function move(d,e) {
      const dx=e.clientX-d.x;
      if (Math.abs(dx)>4 || Math.abs(e.clientY-d.y)>4) d.tapIndex=undefined;
      const side=C.sign(C.LOCK.sides[Math.round(d.position)]);
      const sign=d.plane==='above' ? -side : d.plane==='below' ? side : -1;
      let travel=sign*(e.clientY-d.y);
      // A sideways slide selects a disc. Once a push starts, keep that
      // disc selected until the pointer returns to the start of the push.
      if (d.kind!=='wrench' && !d.lifting) {
        if (Math.abs(dx-d.slide)>4 && Math.abs(dx-d.slide)>Math.abs(travel)) {
          d.slide=dx;
          d.y=e.clientY;
          travel=0;
        } else if (travel>4 && d.kind==='pick') d.lifting=true;
        if (!d.lifting) {
          const raw=d.start+(dx-d.shift)/d.pitch;
          d.position=clamp(raw,0,C.COUNT-1);
          // Past the first or last disc, start again from here.
          if(raw!==d.position)d.shift+=(raw-d.position)*d.pitch;
        }
      }
      if (travel<=3) d.lifting=false;
      d.index=Math.round(d.position);
      d.lift=d.lifting || d.kind==='wrench' ? clamp(travel/14,0,1) : 0;
      d.action=d.kind==='wrench' ? (tool.mech.tension?'turn':'tension') :
        d.kind==='pick' && tool.mech.tension && tool.mech.depths[d.index]>0 ? 'push' : null;
      d.ready=d.lift===1 && !!d.action;
    }
    function preview(d) {
      if (d!==toolDrag) return;
      d.frame=0;
      const num=d.index+1;
      const message=d.kind==='wrench' ?
        (d.ready ? (d.action==='tension' ? U('離すとテンションがかかります','Release to apply tension') :
          tool.mech.tried ? U('離すと内筒が戻ります','Release to return the plug') : U('離すと回せるか試します','Release to try turning')) :
          U('レンチを上へドラッグ ↑','Drag the wrench up ↑')) :
        d.kind==='number' || d.kind==='slide' ? U(`${num}番を選択　↔ 番号を変更`,`Disc ${num} · Slide to select ↔`) :
        !tool.mech.tension ? U(`${num}番　先にレンチの柄を上へ ↑`,`Disc ${num} · Lift the wrench handle first`) :
        !d.action ? U(`${num}番　これ以上押せません`,`Disc ${num} · No more steps`) :
        d.ready ? U(`${num}番　離すと1段押します`,`Disc ${num} · Release to push once`) :
        pushDirection(d.index);
      setText('tool-drag-note',message);
      $('tool-drag-note').classList.toggle('ready',d.ready);
      $('tool-disc').value=d.index;
      const sample=d.ready && d.action==='push' ? C.updateTool(tool.mech,'push',d.index) : tool.mech;
      const model=C.sampleTool(sample);
      if (d.lastIndex!==d.index || d.lastReady!==d.ready) {
        toolFeedback(model,d.index,sample);
        if (d.ready && d.action==='push') setText('tool-body',U(
          `${num}番のプレビューです。元の位置に戻すと取り消せます。`,
          `Previewing disc ${num}. Drag back to cancel.`));
        d.lastIndex=d.index;
        d.lastReady=d.ready;
      }
      drawTools(model,null,d.index,{kind:d.kind,position:d.position,
        lift:d.action ? d.lift : 0,previewed:d.ready});
    }
    // Leave the original target in place through touchstart. Swapping SVG
    // nodes earlier lets a browser start scrolling and cancel the pointer.
    stack.addEventListener('touchstart',e=>{
      if (toolDrag && e.cancelable && e.touches.length===1 && e.target.closest(target)) e.preventDefault();
    },{passive:false});
    on('tool-stack','pointerdown',e=>{
      if (toolMotion || toolDrag || !e.isPrimary || e.button!==0 || C.sampleTool(tool.mech).open) return;
      const hit=e.target.closest(target);
      if (!hit) return;
      const kind=hit.dataset.toolDrag || 'number';
      const start=kind==='number' ? Number(hit.closest('[data-disc-select]').dataset.discSelect) : tool.selected;
      // Both the pick and the numbered strip now use the same projection.
      const matrix=stack.getScreenCTM();
      const pitch=matrix.a*D.STACK.sx*D.TOOL_SIDE_SCALE*(C.POSITIONS[1]-C.POSITIONS[0]);
      if (!(pitch>0)) return;
      stopDemo();
      e.preventDefault();
      stack.setPointerCapture(e.pointerId);
      stack.classList.add('is-dragging');
      $('tool-status').setAttribute('aria-busy','true');
      const d=toolDrag={id:e.pointerId,stack,kind,start,pitch,plane:hit.dataset.plane,
        position:start,x:e.clientX,y:e.clientY,slide:0,shift:0,frame:0};
      // The shaft crosses other discs. A tap still belongs to that column.
      if (kind==='slide' || d.plane==='below' || d.plane==='above') {
        const first=D.STACK.x0+D.STACK.sx*C.POSITIONS[0];
        const col=Math.round((e.clientX-matrix.e-matrix.a*first)/pitch);
        if (col>=0 && col<C.COUNT) d.tapIndex=col;
      }
      move(d,e);
      d.frame=requestAnimationFrame(()=>preview(d));
    });
    on('tool-stack','pointermove',e=>{
      if (!belongs(e)) return;
      if (!(e.buttons&1)) return cancelToolDrag();
      const d=toolDrag;
      move(d,e);
      if (!d.frame) d.frame=requestAnimationFrame(()=>preview(d));
    });
    on('tool-stack','pointerup',e=>{
      if (!belongs(e)) return;
      const d=endToolDrag();
      move(d,e);
      if (!d.ready) return select(d.tapIndex ?? d.index);
      tool.selected=d.index;
      act(d.action);
    });
    for(const name of ['pointercancel','lostpointercapture']) on('tool-stack',name,e=>{
      if(belongs(e)) cancelToolDrag();
    });
  }

  function bindTool() {
    bindTurnDemo();
    bindDamage();
    on('tool-steps','toggle',e=>{
      state.open.toolSteps=e.target.open;
      if (!e.target.open || state.tab!=='tool' || tool.kind!=='pick') return;
      const summary=e.target.querySelector('summary').getBoundingClientRect();
      const top=document.querySelector('.tabs').getBoundingClientRect().bottom;
      if (summary.top<top && summary.bottom>top-e.target.offsetHeight) {
        window.scrollBy(0,summary.top-top-6);
      }
    });
    on('tool-settings','toggle',e=>{state.open.toolSettings=e.target.open;});
    function reset(mode) {
      stopDemo();
      finishToolTurn();
      tool.confirmed=false;
      tool.mech = C.createToolState(mode); tool.selected = 0; tool.revealed = false;
    }
    function act(action,automatic=false) {
      if (toolMotion) return;
      // The bar holds the discs while the plug is turned: turn it back first.
      if (action==='tension' && tool.mech.tension && tool.mech.tried) return;
      if (!automatic) stopDemo();
      const before=tool.mech;
      const from=C.sampleTool(before).angle;
      tool.mech = C.updateTool(before,action,tool.selected);
      const m = C.sampleTool(tool.mech);
      if (!m.canTurn) tool.confirmed=false;
      if (m.blocked) tool.revealed = true;
      if (action === 'tension' && !tool.mech.tension) reset(tool.mech.mode);
      if (action==='turn' && tool.mech.tension) startToolTurn(from,m);
      // A push from a stopped plug: show the plug turning back, then the push.
      else if (action==='push' && before.tried && tool.mech!==before) startToolTurn(from,C.sampleTool({...before,tried:false}));
      if (m.open || m.blocked || (toolMotion && action==='turn')) tool.view = 'front';
      else if (automatic && action==='turn') tool.view='stack';
      renderTool();
    }
    function select(index,automatic=false) {
      if (toolMotion) return;
      if (!automatic) stopDemo();
      tool.selected=index;
      renderTool();
    }
    radioKeys(toolKinds.map(([id])=>'tool-kind-'+id),id=>{
      if (tool.kind === id.slice(10)) return;
      endDamageDrag();
      tool.kind = id.slice(10); tool.force = -1; tool.phase = 0;
      reset(tool.mech.mode);
      renderTool();
    });
    on('wrench-toggle','click',()=>{
      tool.wrenchVisible=!tool.wrenchVisible;
      renderToolFace();
      renderTool();
    });
    on('tool-hints','click',()=>{tool.hints=!tool.hints; renderTool();});
    radioKeys(forceViews.map(([id])=>'force-view-'+id),id=>{
      endDamageDrag();
      if(tool.force===0) tool.compareView=id.slice(11);
      else tool.view=id.slice(11);
      renderTool();
    });
    radioKeys(forceKinds.map(([id])=>'force-kind-'+id),id=>{
      const next=Number(id.slice(11));
      if(next!==tool.force) {
        cancelTurn();
        endDamageDrag();
        tool.force=next; tool.phase=0; tool.progress=0; tool.wall=false; tool.compare=false;
        tool.damage=damageMarks(next)[0];
        $('force-stage').dataset.scrub='false';
        renderTool();
      }
    });
    radioKeys(damageOrder,id=>{
      endDamageDrag();
      tool.phase=Number(id.slice(12));
      tool.damage=damageMarks(tool.force)[tool.phase];
      $('force-stage').dataset.scrub='false';
      renderTool();
    });
    radioKeys(grooveKinds.map(([id])=>'tool-groove-'+id),id=>{
      if (tool.mech.mode !== id.slice(12)) { reset(id.slice(12)); renderTool(); }
    });
    radioKeys(pickViews.map(([id])=>'tool-view-'+id),id=>{
      const choice=id.slice(10);
      tool.view=choice==='front'?'front':'stack';
      if (tool.view==='stack') {
        tool.topView=choice==='top';
        tool.viewChosen=true;
      }
      renderTool();
    },()=>wide.matches?2:3);
    for (const action of ['push','turn','tension']) on('tool-'+action,'click',()=>act(action));
    on('tool-disc','change',event=>select(Number(event.target.value)));
    on('tool-next','click',()=>{
      if ($('tool-next').dataset.demo) {
        if (demo?.playing) return pauseDemo();
        if (!demo) {
          reset(tool.mech.mode);
          tool.view='stack';
          if (!tool.viewChosen) tool.topView=true;
        }
        return playDemo(act,select);
      }
      if(toolMotion)return;
      if(C.sampleTool(tool.mech).over){
        reset(tool.mech.mode);
        act('tension');
      } else select(Number($('tool-next').dataset.index));
      $('tool-push').focus({preventScroll:true});
    });
    const stack = $('tool-stack');
    on('tool-stack','click',event=>{
      const hit = event.target.closest('[data-disc-select]');
      if (hit) select(Number(hit.dataset.discSelect));
    });
    on('tool-stack','keydown',event=>{
      const hit = event.target.closest('[data-disc-select]');
      if (!hit || !['Enter',' '].includes(event.key)) return;
      event.preventDefault();
      select(Number(hit.dataset.discSelect));
      stack.querySelector(`[data-disc-select="${tool.selected}"]`).focus({preventScroll:true});
    });
    bindToolDrag(stack,act,select);
  }

  // Zoom in on just the edge being compared. Depth zero shows both
  // straight edges together, since there is only one uncut shape.
  function cutPicture(side, depth, prefix='count') {
    const clip=prefix+'-lens-'+side+depth;
    const x=12+(C.keyEdge(0)-C.keyEdge(depth))*12;
    return `<svg viewBox="0 0 60 60" aria-hidden="true">
      <defs><clipPath id="${clip}"><circle cx="30" cy="30" r="28"/></clipPath></defs>
      <circle cx="30" cy="30" r="28" fill="#fff"/>
      <g clip-path="url(#${clip})">
        <g transform="${side==='R'?'translate(60 0) scale(-1 1)':'translate(0 0)'}">
          <path d="M12 0H${depth?65:48}V60H12V49L${x} 38V22L12 11Z" fill="#edc76b" stroke="#6f5010" stroke-width="1.6"/>
          <path d="M${depth?51:39} 0V60" stroke="#fff0b3" stroke-width="3"/>
          ${depth ? `<path d="M12 11V49" stroke="#687980" stroke-dasharray="3 3" stroke-width="1.8"/>
          <path d="M12 11L${x} 22V38L12 49" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>` : ''}
        </g>
      </g>
      <circle cx="30" cy="30" r="28" fill="none" stroke="currentColor" stroke-width="2"/>
    </svg>`;
  }

  function countCut(side, depth) {
    return `<span class="count-cut" id="count-cut-${side}${depth}">${cutPicture(side,depth)}<b>${depth}</b></span>`;
  }

  function countExtension() {
    const discs=Array.from({length:C.COUNT},(_,i)=>`<button type="button" role="radio"
      id="group-disc-${i+1}" aria-checked="false" tabindex="-1">
      <span>${U((i+1)+'番','Slot '+(i+1))}</span><b id="group-ways-${i+1}"></b>
    </button>`).join('');
    const pairs=Array.from({length:C.MAX_DEPTH},(_,i)=>`<label id="join-label-${i+1}">
      <input id="join-${i+1}" type="checkbox">${U(i+'と'+(i+1),i+' &amp; '+(i+1))}
    </label>`).join('');
    const candidates=Array.from({length:C.MAX_DEPTH+1},(_,i)=>`<figure class="group-candidate" id="candidate-${i}" hidden>
      <figcaption id="candidate-label-${i}"></figcaption>
      ${svg('candidate-disc-'+i)}
      <span id="candidate-key-${i}" class="candidate-key"></span>
      <div id="candidate-choices-${i}" class="group-pieces">
        <span class="group-shape" id="group-shape-${i}" tabindex="-1">${cutPicture('L',i,'group')}<b>${i}</b></span>
      </div>
    </figure>`).join('');
    return `<details id="count-advanced"${state.open.groups?' open':''}>
      <summary>${U('形の違う2本の鍵で、同じ錠が開く？','Can two different keys open the same lock?')}</summary>
      <div class="group-lab">
        <p>${U('刻みが1か所だけ違う2本の鍵を比べます。各図の左右は、同じディスクにそれぞれの鍵を差した様子です。段差が違うと、ディスクの傾きも変わります。','Compare two keys that differ at just one position. Each pair of pictures shows the same disc at two angles, one for each key.')}</p>
        <p>${U('下の枠は、青いディスクの下端を5倍に拡大した図です。青緑のロッキングバーが外筒の溝から抜けるまで入れば十分です。切り欠きの底に触れる必要はありません。','The 5× close-ups show the lower edge of the blue disc. The teal locking bar only needs to move far enough to clear the housing groove. It can leave a gap at the bottom of the cut.')}</p>
        <div class="gate-pairs">
          <figure>
            <figcaption>${U('幅の広い切り欠きが1つ','One wide cut')}</figcaption>
            ${svg('gate-wide')}
            <p>${U('段差1と2では、同じ切り欠きの中でバーが入る位置が変わります。','At depths 1 and 2, the bar fits into different parts of the same opening.')}</p>
          </figure>
          <figure>
            <figcaption>${U('深い切り欠きが2つ','Two separate deep cuts')}</figcaption>
            ${svg('gate-double')}
            <p>${U('角度がもっと離れた例です。段差1と3で別々の切り欠きにバーが入ります。','Here the angles are farther apart. Depths 1 and 3 bring different openings over the bar.')}</p>
          </figure>
        </div>
        <p><strong>${U('どちらの例も、ほかの8枚がそろえば、2本の鍵で同じ錠が開きます。','In both examples, either key opens the same lock if the other eight discs line up.')}</strong></p>
        <figure class="gate-depths">
          <figcaption>${U('ダミーの溝とは何が違う？','How do dummy grooves differ?')}</figcaption>
          ${svg('gate-depths')}
          <p>${U('破線は本物の切り欠き（B溝）の深さです。「道具で開ける」のダミーの溝（A溝・C溝）やトラップの半切り欠きは浅く、バーが途中で止まります。この模型の半切り欠きは、B溝と同じ幅でも深さは半分です。','The dashed line marks the depth of the full cut B. In “Open with tools,” dummy grooves A and C and the half cut on a trap tumbler stop the bar partway in. In this model the half cut is as wide as B but only half as deep.')}</p>
        </figure>
        <p class="small">${U('図は仕組みを示す例です。下の計算では隣り合う段差だけをまとめます。1と3を同じ組にすると、間の2も含まれます。ほかのタブの錠前は変わりません。','The pictures illustrate the principle. The calculator below groups adjacent depths only, so grouping 1 and 3 also includes 2. The lock on the other tabs stays the same.')}</p>
        <p><strong>${U('作れる鍵の種類が変わらなくても、錠が区別できる組み合わせは減ります。','The number of key shapes stays the same, but the lock can distinguish fewer patterns.')}</strong></p>
        <p id="group-example" class="note">${U('最初の設定では、1番の部屋だけ段差1と2を1組にします。これだけで、全体の組み合わせは何通り減るでしょうか。','In the starting example, only slot 1 groups depths 1 and 2. How many patterns does this one change eliminate in total?')}</p>
        <p id="group-no-disc" class="note" hidden>${U('今は9部屋とも空です。④でディスクを1枚以上入れると、段差を選べます。','All slots are empty. Fit at least one disc in step 4 to explore depth groups.')}</p>
        <div id="group-experiment">
          <div class="group-heading">
            <h3 id="group-select">${U('ディスクが入っている部屋を選ぶ','Choose an occupied slot')}</h3>
            ${button('group-reset','すべての組を解除','Clear all groups')}
          </div>
          <div class="group-discs" role="radiogroup" aria-labelledby="group-select">${discs}</div>
          <div class="group-editor">
            <fieldset>
              <legend id="group-label"></legend>
              <div class="group-pairs" role="toolbar" aria-labelledby="group-label" id="group-pairs">${pairs}</div>
              <p class="small" id="group-chain"></p>
              <p id="group-names"></p>
            </fieldset>
            <div class="group-demo">
              <h3 id="candidate-title"></h3>
              <p id="candidate-action"></p>
              <div class="group-candidates" id="group-candidates">${candidates}</div>
              <p id="candidate-note" class="small"></p>
            </div>
            <div class="group-results" role="status" aria-atomic="true">
              <p id="group-rule"></p>
              <p id="group-product"></p>
              <div class="group-totals" id="group-totals">
                <div>${U('④の組み合わせ','Count in step 4')}<b id="group-original"></b></div>
                <div>${U('段差をまとめた後','Distinct patterns')}<strong id="group-total"></strong></div>
              </div>
              <p id="group-change"></p>
              <strong id="group-loss" hidden></strong>
            </div>
          </div>
        </div>
        <p class="small" id="group-saved" hidden>${U('空の部屋や、選んだ範囲を超える段差の設定は計算に入りません。元に戻すと、前の設定を使えます。','Groups outside the selected range are ignored. They return when you restore those discs or depths.')}</p>
        <p class="small">${U('④で空にした部屋は、ここでも1通りです。ほかの部屋の設定はそのまま残ります。','Each empty slot from step 4 still contributes a factor of 1. The settings for the other slots stay in place.')}</p>
      </div>
    </details>`;
  }

  function countPanel() {
    const edge=(side,label)=>`<div id="count-edge-${side}" class="count-edge">
      <b>${label}</b><div>${Array.from({length:C.MAX_DEPTH},(_,i)=>countCut(side,i+1)).join('')}</div></div>`;
    const figure=(side,label)=>`<figure class="disc-reading edge-${side}">
      <figcaption>${label}</figcaption>${svg('count-disc-'+side)}
    </figure>`;
    const positions=Array.from({length:C.COUNT},(_,i)=>i+1);
    return `<div class="card count-card">
      <h2>${U('何通りの鍵が<wbr>作れる？','How many different keys can we make?')}</h2>
      <p class="guide">${U('この模型には、ディスクを1枚ずつ入れる「部屋」が9つあります。まず、1部屋だけを見てみましょう。','This lock has nine slots, each with room for one disc. Start with just one slot.')}</p>
      <div class="count-lesson">
        <h3><span>1</span>${U('ディスクは鍵のどこに当たる？','Where does the disc touch the key?')}</h3>
        <p>${U('鍵の左右の端を「縁（ふち）」と呼びます。鍵全体の図で小さな丸を探して、隣の拡大図と見比べましょう。','The two long sides of the key are its edges. Find the ring on the full key. The magnifier beside it shows that part of the edge in detail.')}</p>
        <div class="count-diagrams">
          ${figure('L',U('左のディスク','Left disc'))}
          ${figure('R',U('右のディスク','Right disc'))}
        </div>
        <p class="edge-takeaway">${U('C字のディスクが当たるのは、鍵の左の縁（青）か右の縁（オレンジ）のどちらか一方です。点線は刻む前の縁です。','Blue dots mark the left edge and orange dots mark the right. The C-shaped disc touches only one edge. The dashed line shows where that edge was before cutting.')}</p>
      </div>
      <div class="count-lesson">
        <h3><span>2</span>${U('1部屋分の鍵の形を数えよう','Count the shapes at one slot')}</h3>
        <p>${U('ここでは、ディスクが当たる側だけを刻みます。刻みの深さを「段差」と呼びます。段差0は左右とも刻まない形です。数字が大きいほど、点線から深く刻みます。','Compare the magnified edges. Only the edge the disc reads can have a cut here. Larger numbers mean deeper cuts. Zero means both edges are uncut.')}</p>
        <div class="count-controls">
          <div class="count-sizes">
            <label>${U('段差の数','Depths')}<select id="count-steps">${Array.from({length:C.MAX_DEPTH},(_,i)=>`<option value="${i+2}">${i+2} (0–${i+1})</option>`).join('')}</select></label>
          </div>
          <div class="count-side"><span id="count-side-label">${U('刻む縁','Key edge')}</span>
            <div class="view-switch" role="radiogroup" aria-labelledby="count-side-label">
              <button type="button" role="radio" id="count-both" aria-checked="false" tabindex="-1">${U('左右を選ぶ','Either side')}</button>
              <button type="button" role="radio" id="count-one" aria-checked="false" tabindex="-1">${U('左だけ','Left only')}</button>
            </div>
          </div>
        </div>
        <figure class="count-chart">
          <div class="count-pieces">
            ${edge('L',U('左の縁','Left edge'))}
            <div class="count-edge count-zero"><b>${U('刻まない','Uncut')}</b><div>${countCut('Z',0)}</div></div>
            ${edge('R',U('右の縁','Right edge'))}
          </div>
          <figcaption><strong id="count-formula"></strong><p id="count-body"></p></figcaption>
        </figure>
      </div>
      <div class="count-lesson">
        <h3><span>3</span>${U('9部屋すべてにディスクを入れたら？','What if all nine slots hold discs?')}</h3>
        <p id="count-twice"></p>
        <div class="count-example">
          <p id="count-all-factors"></p><strong id="count-all"></strong>
        </div>
        <dl class="count-def">
          <dt>${U('鍵違い','Key differs')}</dt><dd>${U('ここで数えるのは、錠を設計するときに選べる鍵の形です。「左右を選ぶ」では、部屋ごとにディスクの左右と段差を選べます。組み上げた錠では、各ディスクが読むのは片方の縁だけです。','We count the key shapes available when designing a lock. With “Either side,” you can choose the disc side and depth for each slot. In an assembled lock, each disc reads just one edge.')}</dd>
        </dl>
      </div>
      <div class="count-lesson">
        <h3><span>4</span>${U('部屋を空にするとどうなる？','What changes if a slot is empty?')}</h3>
        <p>${U('空の部屋には鍵の縁を読むディスクがないので、どの段差でも通ります。空の部屋の位置を固定し、そこは1通りと数えます。','An empty slot accepts every depth. We keep the positions of the empty slots fixed and count each as one choice.')}</p>
        <div class="room-options">
          <label for="count-discs">${U('入れるディスク','Discs to fit')}</label>
          <select id="count-discs" aria-describedby="count-task">
            <option id="count-custom" value="custom" disabled hidden></option>
            <optgroup label="${U('手前から順に入れる','Fill from the first slot')}">
              ${[...positions,0].sort((a,b)=>b-a).map(i=>`<option value="${i}">${U(i+'枚',i===1?'1 disc':i+' discs')}</option>`).join('')}
            </optgroup>
            <optgroup label="${U('1部屋だけ変える','Change one slot')}">
              ${positions.map(i=>`<option id="room-action-${i}" value="slot-${i}"></option>`).join('')}
            </optgroup>
          </select>
          <span id="count-task" class="small"></span>
        </div>
        <ol class="room-rack" id="room-rack" aria-label="${U('鍵を差す側から順に並んだ9部屋','Nine slots in order from the entrance')}">
          ${positions.map(i=>`<li id="room-${i}"><b>${U(i+'番','Slot '+i)}</b>
            <span class="room-icon"><span class="room-left">${U('左','L')}</span><span class="room-either">${U('か','or')}</span><span class="room-right">${U('右','R')}</span></span>
            <span class="room-empty-text">${U('空','Empty')}</span><strong id="room-value-${i}"></strong>
          </li>`).join('')}
        </ol>
        <div id="count-status" class="status" role="status" aria-atomic="true">
          <strong id="count-title"></strong>
          <p id="count-multiply"></p>
          <div class="count-sum">
            <p id="count-factors"></p>
            <p><span id="count-power"></span><sup id="count-exponent"></sup> = <strong id="count-total"></strong>${U('通り','')}</p>
          </div>
          <p id="room-explain"></p>
        </div>
        <p class="small" id="count-compare"><span id="count-single"></span><span id="count-aha"></span></p>
      </div>
      <p class="small count-limit">${U('この模型では部屋ごとに段差を自由に選べます。ある製品の理論上の鍵違い数は約1億5千万通りです。出典と比較するときの注意点は座学15をご覧ください。鍵違いの数だけで防犯性能は比べられません。','This model allows independent choices at every slot. A manufacturer reports about 150 million theoretical key differs for one lock. See card 15 for the source and the limits of this comparison. The count alone cannot tell you how well a lock resists attack.')}</p>
    </div>
    <div class="card count-card count-extension">
      <h2>${U('発展','Explore further')}</h2>
      ${countExtension()}
    </div>`;
  }

  function renderCandidates(groups) {
    const {selected,steps,both,trials}=state.count;
    const trial=trials[selected];
    $('group-candidates').dataset.size=String(groups.length);
    setText('candidate-title',U(`${selected+1}番の候補（左のディスク）`,`Left discs for slot ${selected+1}`));
    const multiple=groups.length!==steps;
    setText('candidate-action',multiple?
      U('図の下で鍵を切り替えてみましょう。同じ組なら、ディスクの傾きが変わっても同じ切り欠きにバーが入ります。','Switch keys within a group. The disc tilts, but the bar still fits the same cut.'):
      U('今は段差ごとに別のディスクです。上で段差をまとめると、切り欠きが広がります。','Each depth has its own disc. Group two depths above to see a wider cut.'));
    setText('candidate-note',U('下の枠は切り欠きとバーの3倍拡大図です。','The lower panels show the cut and bar at 3× magnification.')+
      (both?U('右の縁を読む場合も同じ組に分けます。',' The same groups apply to the right edge.'):''));
    for(let i=0;i<=C.MAX_DEPTH;i++){
      $('candidate-'+i).hidden=i>=groups.length;
      $('group-shape-'+i).hidden=i>=steps;
    }
    for(const [index,group] of groups.entries()){
      const first=group[0], selectable=group.length>1;
      const depth=group.includes(trial[first])?trial[first]:first;
      const label='['+group.join(U('・',', '))+']';
      const box=$('candidate-choices-'+index);
      setText('candidate-label-'+index,label);
      setText('candidate-key-'+index,U('段差'+depth,'Depth '+depth));
      box.setAttribute('role',selectable?'listbox':'group');
      box.setAttribute('aria-label',U(label+'の鍵', 'Keys for '+label));
      if(selectable)box.setAttribute('aria-orientation','horizontal');
      else box.removeAttribute('aria-orientation');
      // Keep each key and its listeners when boundaries change. Put the
      // choices in depth order even after joining and splitting a group.
      if(group.some(d=>$('group-shape-'+d).parentElement!==box)){
        for(const d of group)box.append($('group-shape-'+d));
      }
      for(const d of group){
        const key=$('group-shape-'+d);
        key.tabIndex=selectable && d===depth?0:-1;
        if(selectable){
          key.setAttribute('role','option');
          key.setAttribute('aria-selected',String(d===depth));
          key.setAttribute('aria-label',U('段差'+d,'Depth '+d));
        }else{
          key.removeAttribute('role');
          key.removeAttribute('aria-selected');
          key.removeAttribute('aria-label');
        }
      }
      const plate=$('candidate-disc-'+index);
      const frame=group.join(',')+':'+depth+':'+state.lang;
      if(plate.dataset.frame!==frame){
        D.renderGroupDisc(plate,group,depth,state.lang);
        plate.dataset.frame=frame;
      }
    }
  }

  function renderGroups() {
    const {discs,steps,both,joins,empty}=state.count;
    if(empty[state.count.selected] || state.count.selected<0)state.count.selected=empty.indexOf(false);
    const selected=state.count.selected;
    const settings={steps,discs:C.COUNT,both};
    const {groups,factors,total}=C.countGroupedKeys(settings,joins,empty);
    const {perPlace}=C.countKeyDiffers(settings);
    const original=perPlace**discs;
    $('group-no-disc').hidden=discs!==0;
    $('group-experiment').hidden=!discs;
    const current=groups[selected]||[], n=selected+1, size=current.length;
    const fmt=value=>value.toLocaleString('en-US');
    for(let i=0;i<C.COUNT;i++){
      const b=$('group-disc-'+(i+1));
      b.hidden=empty[i];
      b.tabIndex=i===selected?0:-1;
      b.setAttribute('aria-checked',String(i===selected));
      b.classList.toggle('group-changed',!empty[i] && groups[i].length<steps);
      if(!empty[i]) setText('group-ways-'+(i+1),U(factors[i]+'通り',factors[i]===1?'1 way':factors[i]+' ways'));
    }
    $('group-saved').hidden=!joins.some((r,i)=>r.some((v,j)=>v && (empty[i] || j+1>=steps)));
    $('group-example').hidden=true;
    setText('group-original',fmt(original));
    setText('group-total',fmt(total));
    if(!discs)return;
    setText('group-label',U(`${n}番で同じ組にする段差を選ぶ`,`Select depths to group in slot ${n}`));
    $('group-example').hidden=selected!==0 || empty[0] || steps<3 || !joins.every((row,i)=>row.every((joined,j)=>joined===(i===0 && j===1)));
    const row=joins[selected];
    const stop=Math.min(Number($('group-pairs').dataset.stop)||1,steps-1);
    for(let i=1;i<=C.MAX_DEPTH;i++){
      $('join-label-'+i).hidden=i>=steps;
      $('join-'+i).checked=row[i-1];
      $('join-'+i).tabIndex=i===stop?0:-1;
    }
    renderCandidates(current);
    setText('group-chain',steps>2 ?
      U('隣り合う項目を続けて選ぶと、3つ以上の段差を1組にできます。','Select consecutive pairs to put three or more depths in one group.') :
      U('選ぶと、段差0と1を区別しません。','Select the pair to count both depths as one.'));
    const names=current.map(group=>'['+group.join(U('・',', '))+']').join(' ');
    setText('group-names',names+U(`　${size}組`,size===1?' · 1 group':` · ${size} groups`));
    const rule=both ? U(`左右にそれぞれ${size}組で、合わせて${2*size}通り。段差0を含む組は左右共通なので、1つ引きます。`,`Each edge has ${size} ${size===1?'group':'groups'}, giving ${2*size} in total. Subtract one because both edges share the group containing 0.`):
      U('片側だけなので、組の数がそのまま通り数になります。','With one edge, each group counts once.');
    const expression=both ? `2 × ${size} − 1 = ${factors[selected]}` : String(size);
    setText('group-rule',rule+U(`${n}番の部屋では${expression}通りです。`,` Slot ${n} contributes ${expression} ${size===1?'choice':'choices'}.`));
    $('group-product').hidden=discs===1;
    setText('group-product',factors.join(' × '));
    const changedSlots=factors.flatMap((factor,i)=>!empty[i] && factor<perPlace ? [i] : []);
    const changed=changedSlots.length;
    const explainLoss=changed===1 && discs>1;
    $('group-loss').hidden=!explainLoss;
    if(explainLoss){
      const i=changedSlots[0], fewer=perPlace-factors[i], rest=fmt(original/perPlace);
      setText('group-change',U(
        `${i+1}番では${perPlace}通りが${factors[i]}通りに減りました。残り${discs-1}枚の組み合わせは${rest}通りあります。どの組み合わせでも、${i+1}番で${fewer}通りずつ減ります。`,
        `Disc ${i+1} now contributes ${factors[i]} ${factors[i]===1?'choice':'choices'} instead of ${perPlace}. That costs ${fewer} ${fewer===1?'pattern':'patterns'} for each of the ${rest} combinations on the other ${discs===2?'disc':'discs'}.`));
      const loss=`${fewer} × ${rest} = ${fmt(original-total)}`;
      setText('group-loss',U(loss+'通り減少',loss+' fewer patterns'));
      return;
    }
    setText('group-change',changed ?
      U(`${changed}枚のディスクで段差をまとめると、④より${fmt(original-total)}通り減ります。`,
        `Grouping depths on ${changed} ${changed===1?'disc':'discs'} gives ${fmt(original-total)} fewer ${original-total===1?'pattern':'patterns'}.`) :
      U('すべての段差を区別すると、④と同じ数になります。','All depths are distinct. The two totals match.'));
  }

  // After a deliberate action on a small screen, reveal just the missing
  // portion. Keep the control on screen, even on a short landscape display.
  const compact = matchMedia('(max-width: 759px)');
  function showResult(control, result, start=control) {
    if (!compact.matches) return;
    const top = document.querySelector('.tabs').getBoundingClientRect().bottom + 6;
    const bottom = window.innerHeight - 8;
    const first = start.getBoundingClientRect().top;
    const last = result.getBoundingClientRect().bottom;
    const current = control.getBoundingClientRect();
    const keep = last-first <= bottom-top ? first : current.top;
    const delta = last>bottom ? Math.min(last-bottom,keep-top)
      : first<top && keep===first ? Math.max(first-top,last-bottom) : 0;
    if (delta>0) window.scrollBy(0,Math.ceil(delta));
    else if (delta<0 && last<=bottom) window.scrollBy(0,Math.floor(delta));
  }

  function bindGroups() {
    for(const kind of ['wide','double']) D.renderGatePair($('gate-'+kind),kind,state.lang);
    D.renderGateDepths($('gate-depths'),state.lang);
    const count=state.count;
    on('count-advanced','toggle',e=>{state.open.groups=e.target.open;});
    const ids=count.joins.map((_,i)=>'group-disc-'+(i+1));
    // Empty slots can be anywhere, so keyboard navigation must skip gaps.
    // The introductory example above the editor may appear or disappear.
    // Keep the control in place while the diagrams and totals change.
    function refreshAt(id){
      const target=$(id), top=target.getBoundingClientRect().top;
      renderGroups();
      const shift=target.getBoundingClientRect().top-top;
      if(Math.abs(shift)>=1)window.scrollBy(0,shift);
    }
    function choose(i){
      if(!count.empty[i]){count.selected=i;refreshAt(ids[i]);}
    }
    ids.forEach((id,i)=>{
      on(id,'click',()=>choose(i));
      on(id,'keydown',e=>{
        const available=ids.filter((_,j)=>!count.empty[j]);
        const n=available.length;
        if(!n)return;
        const k=available.indexOf(id);
        const dest={Home:0,End:n-1,ArrowLeft:(k+n-1)%n,ArrowUp:(k+n-1)%n,ArrowRight:(k+1)%n,ArrowDown:(k+1)%n}[e.key];
        if(!Number.isInteger(dest))return;
        e.preventDefault();
        choose(ids.indexOf(available[dest]));
        $(available[dest]).focus();
      });
    });
    function tryDepth(d,event){
      const {steps,selected,joins,trials}=count;
      if(d>=steps || selected<0)return;
      const row=joins[selected];
      let first=d,last=d;
      while(first>0 && row[first-1])first--;
      while(last+1<steps && row[last])last++;
      if(first===last)return;
      const next=event?{Home:first,End:last,ArrowLeft:Math.max(d-1,first),ArrowRight:Math.min(d+1,last),
        ArrowUp:Math.max(d-1,first),ArrowDown:Math.min(d+1,last),' ':d,Enter:d}[event.key]:d;
      if(!Number.isInteger(next))return;
      if(event)event.preventDefault();
      trials[selected][first]=next;
      renderGroups();
      $('group-shape-'+next).focus({preventScroll:true});
    }
    for(let i=0;i<=C.MAX_DEPTH;i++){
      on('group-shape-'+i,'click',()=>tryDepth(i));
      on('group-shape-'+i,'keydown',e=>tryDepth(i,e));
    }
    for(let i=1;i<=C.MAX_DEPTH;i++){
      on('join-'+i,'focus',()=>{
        $('group-pairs').dataset.stop=String(i);
        for(let j=1;j<count.steps;j++)$('join-'+j).tabIndex=i===j?0:-1;
      });
      on('join-'+i,'keydown',e=>{
        const last=count.steps-1;
        const next={Home:1,End:last,ArrowLeft:i===1?last:i-1,ArrowRight:i===last?1:i+1,
          ArrowUp:i===1?last:i-1,ArrowDown:i===last?1:i+1}[e.key];
        if(!Number.isInteger(next))return;
        e.preventDefault();
        $('join-'+next).focus();
      });
      on('join-'+i,'change',e=>{
        if(count.selected>=0 && i<count.steps) count.joins[count.selected][i-1]=e.target.checked;
        refreshAt('join-label-'+i);
      });
    }
    on('group-reset','click',()=>{
      count.joins.forEach(row=>row.fill(false));
      count.trials.forEach(row=>row.forEach((_,d)=>{row[d]=d;}));
      refreshAt('group-reset');
    });
  }

  function renderCount() {
    const {steps,discs,both,empty}=state.count;
    const {perPlace,total:all}=C.countKeyDiffers({steps,discs:C.COUNT,both});
    const format = n => n.toLocaleString('en-US');
    const total=perPlace**discs;
    $('count-steps').value=String(steps);
    // Keep a hand-picked arrangement distinct from a preset of the same size.
    const custom=empty.some((absent,i)=>absent!==(i>=discs));
    setText('count-custom',U(`指定の${discs}枚`,`Custom (${discs})`));
    $('count-discs').value=custom?'custom':String(discs);
    for(const id of ['count-both','count-one']) {
      const active=both===(id==='count-both');
      $(id).setAttribute('aria-checked',String(active));
      $(id).tabIndex=active?0:-1;
    }
    for(const side of C.SIDES) {
      const figure=$('count-disc-'+side);
      const depth=Math.min(2,steps-1);
      if(figure.dataset.depth!==String(depth)){
        D.renderCountEdge(figure,{lang:state.lang,side,depth});
        figure.dataset.depth=String(depth);
      }
      for(let i=1;i<=C.MAX_DEPTH;i++)$('count-cut-'+side+i).hidden=i>=steps;
    }
    $('count-edge-R').hidden=!both;
    const cuts=steps-1;
    setText('count-formula',both
      ? U(`左${cuts}通り ＋ 刻まない1通り ＋ 右${cuts}通り ＝ ${perPlace}通り`,`${cuts} left + 1 uncut + ${cuts} right = ${perPlace} shapes`)
      : U(`左${cuts}通り ＋ 刻まない1通り ＝ ${perPlace}通り`,`${cuts} left + 1 uncut = ${perPlace} shapes`));
    setText('count-body',both
      ? U(`左右どちらも段差0は同じ形なので、真ん中に1つだけ置きます。${steps} ＋ ${steps} − 1 ＝ ${perPlace} です。`,`Depth 0 is the same on both edges, so it appears just once in the center. ${steps} + ${steps} − 1 = ${perPlace}.`)
      : U('右の縁は刻みません。左の縁を刻まない形も1通りです。','The right edge stays uncut. Include one shape with the left edge uncut too.'));
    setText('count-twice',U(`1番の形を1つ決めても、2番の形は${perPlace}通りから選べます。2部屋なら ${perPlace} × ${perPlace} ＝ ${perPlace*perPlace}通り。9部屋なら、${perPlace}を9個並べて掛けます。`,
      `Each of the ${perPlace} shapes in slot 1 can go with any of the ${perPlace} shapes in slot 2. Two slots give ${perPlace} × ${perPlace} = ${perPlace*perPlace} patterns. For nine slots, multiply nine factors of ${perPlace}.`));
    setText('count-all-factors',Array(C.COUNT).fill(perPlace).join(' × '));
    setText('count-all',U(`${perPlace}⁹ ＝ ${format(all)}通り`,`${perPlace}⁹ = ${format(all)} patterns`));
    $('room-rack').dataset.either=String(both);
    const factors=empty.map((absent,i)=>{
      const n=i+1, factor=absent?1:perPlace;
      $('room-'+n).dataset.empty=String(absent);
      setText('room-value-'+n,U(factor+'通り',absent?'1 way':factor+' ways'));
      setText('room-action-'+n,absent?U(`入れる（${n}番）`,`Fill slot ${n}`):U(`空にする（${n}番）`,`Empty slot ${n}`));
      return factor;
    });
    setText('count-task',discs===C.COUNT?
      U('メニューで「8枚」を選び、9番を見てみましょう。部屋を指定するには「1部屋だけ変える」を使います。','Choose 8 discs and look at slot 9. Open the menu and use “Change one slot” to pick a specific slot.'):
      U('枚数を選ぶと1番から順に入ります。同じメニューの「1部屋だけ変える」では、部屋を指定できます。','Choose a count to fill from slot 1, or use “Change one slot” in the same menu to add or remove a single disc.'));
    const blanks=C.COUNT-discs;
    setText('count-title',U(`ディスク${discs}枚・空き${blanks}部屋`,`${discs} ${discs===1?'disc':'discs'} in 9 slots · ${blanks} empty`));
    setText('count-multiply',!blanks?
      U(`今はどの部屋でも${perPlace}通りの形から選べます。`,`There are ${perPlace} possible shapes per slot.`):
      U(`空の部屋では${perPlace}通りの形を区別できず、全部を1通りと数えます。`,`An empty slot treats all ${perPlace} shapes alike, so its factor is 1.`));
    setText('count-factors',factors.join(' × '));
    setText('count-power',String(perPlace));
    setText('count-exponent',String(discs));
    setText('count-total',format(total));
    const first=empty.indexOf(true)+1;
    setText('room-explain',!discs?
      U(`9部屋とも空なので、${format(all)}通りの鍵をすべて同じものとして扱います。区別できるのは1通りです。`,
        `All nine slots are empty. All ${format(all)} shapes count as one pattern.`):
      blanks?
      U(`ほかの8か所が同じなら、${first}番の段差が0でも${cuts}でも、この錠は2本の鍵を区別できません。鍵の形は${format(all)}通りのままです。`,
        `Two keys that differ only in slot ${first}, one at depth 0 and one at depth ${cuts}, count as the same pattern. There are still ${format(all)} possible key shapes.`):
      U('ディスクを外しても、作れる鍵の形は減りません。変わるのは錠が区別できる数です。','Removing a disc changes how many patterns the lock can distinguish. The physical key shapes stay the same.'));
    const single=steps**discs, double=(2*steps-1)**discs;
    const ratio=double/single, rounded=Number(ratio.toFixed(ratio<10?1:0));
    const approx=rounded===ratio?'':U('約','about ');
    setText('count-single',discs?U(`${discs}枚で、左だけなら${format(single)}通り。`,`Left only gives ${format(single)} patterns. `):'');
    setText('count-aha',discs?U(`左右を選べると${format(double)}通りで、${approx}${rounded}倍です。`,`Either side gives ${format(double)} patterns, ${approx}${rounded} times as many.`):'');
    $('count-compare').hidden=!discs;
    renderGroups();
  }

  function bindCount() {
    bindGroups();
    const count=state.count;
    on('count-steps','change',e=>{
      const n=Number(e.target.value);
      if(Number.isInteger(n) && n>=2 && n<=C.MAX_DEPTH+1)count.steps=n;
      renderCount();
    });
    function setRooms(choice){
      if(choice.startsWith('slot-')){
        const i=Number(choice.slice(5))-1;
        if(Number.isInteger(i) && i>=0 && i<C.COUNT)count.empty[i]=!count.empty[i];
      }else{
        const n=Number(choice);
        if(choice!=='' && Number.isInteger(n) && n>=0 && n<=C.COUNT)count.empty=count.empty.map((_,i)=>i>=n);
      }
      count.discs=count.empty.filter(absent=>!absent).length;
      renderCount();
    }
    on('count-discs','change',e=>setRooms(e.target.value));
    // A closed select commits each arrow immediately. Stop at 0 discs
    // instead of running the individual slot actions while browsing counts.
    on('count-discs','keydown',e=>{
      if(e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing)return;
      if(typeof CSS!=='undefined' && CSS.supports('selector(:open)') && e.currentTarget.matches(':open'))return;
      const n=count.discs;
      const presets={ArrowDown:n-1,ArrowRight:n-1,ArrowUp:n+1,ArrowLeft:n+1,
        Home:C.COUNT,End:0,PageUp:C.COUNT,PageDown:0};
      const next=/^[0-9]$/.test(e.key)?Number(e.key):presets[e.key];
      if(!Number.isInteger(next))return;
      e.preventDefault();
      setRooms(String(Math.max(0,Math.min(C.COUNT,next))));
    });
    radioKeys(['count-both','count-one'],id=>{
      count.both=id==='count-both';
      renderCount();
    });
    renderCount();
  }

  function quizPanel() {
    return `<div class="quiz-nav">
      <label id="quiz-picker">${U('問題','Question')} <select id="quiz-index">${state.quiz.map((_,i)=>`<option value="${i}">${i+1} / ${T.questionCount}</option>`).join('')}</select></label>
      <span class="quiz-remaining" id="quiz-remaining" role="status" hidden></span>
      <progress id="quiz-progress" max="${T.questionCount}" value="0" aria-label="${U('正解数','Solved')}"></progress>
      <span id="quiz-progress-text"></span></div>
      ${T.quizPage(state.lang)}`;
  }

  function showQuestion(index, mode='all') {
    state.q = index;
    state.quizMode = mode;
    state.quizBack = null;
    if (state.tab !== 'quiz') switchTab('quiz');
    renderQuiz();
    if (mode==='results') {
      $('quiz-score').focus({preventScroll:true});
      $('quiz-summary').scrollIntoView({block:'nearest'});
      return;
    }
    showPanelTop();
    $('quiz-q-'+index).focus({preventScroll:true});
  }
  function quizNumbers(numbers) {
    const ranges=[];
    for (let i=0;i<numbers.length;i++) {
      const start=numbers[i];
      while (numbers[i+1]===numbers[i]+1) i++;
      const end=numbers[i];
      if (end===start) ranges.push(start);
      else if (end===start+1) ranges.push(start,end);
      else ranges.push(start+U('〜','–')+end);
    }
    return ranges.join(U('・',', '));
  }
  function quizSummary() {
    const missed=[], pending=[], retried=[];
    state.quiz.forEach((r,i)=>{
      if (!r.right) (r.wrong.length ? missed : pending).push(i+1);
      else if (!r.first) retried.push(i+1);
    });
    // Leave skipped questions in the results for another pass.
    return {missed,pending,retried,next:missed.find(n=>n>state.q+1),nextPending:pending.find(n=>n>state.q+1)};
  }
  function bindQuiz() {
    const answers = T.quiz(state.lang);
    on('quiz-index','change',e=>showQuestion(Number(e.target.value)));
    on('quiz-prev','click',()=>{
      if (state.quizMode==='review' || state.quizMode==='pending') showQuestion(state.q,'results');
      else if (state.q>0) showQuestion(state.q-1);
    });
    on('quiz-next','click',()=>{
      const record=state.quiz[state.q];
      if (!record.right && !record.wrong.length) return;
      if (state.quizMode==='review') {
        const {next}=quizSummary();
        if (next) return showQuestion(next-1,'review');
      } else if (state.quizMode==='pending') {
        const {nextPending}=quizSummary();
        if (nextPending) return showQuestion(nextPending-1,'pending');
      } else if (state.q < answers.length-1 && !state.quiz.every(r=>r.right)) return showQuestion(state.q+1);
      showQuestion(state.q,'results');
    });
    on('quiz-resume','click',()=>{
      const {missed,pending}=quizSummary();
      if (missed.length) showQuestion(missed[0]-1,'review');
      else if (pending.length) showQuestion(pending[0]-1,'pending');
    });
    answers.forEach((answer,q)=>{
      for(let j=0;j<3;j++) on('quiz-opt-'+q+'-'+j,'click',()=>{
        const record = state.quiz[q];
        if(record.right || record.wrong.includes(j)) return;
        state.beforeReset=null;
        if(j===answer.correct) { record.right=true; record.first=record.wrong.length===0; }
        else record.wrong.push(j);
        renderQuiz();
        const choice=$('quiz-opt-'+q+'-'+j);
        showResult(choice,$('quiz-next'),$('quiz-q-'+q));
      });
      on('quiz-review-'+q,'click',event=>{
        event.preventDefault();
        state.quizBack = {card:answer.card,q};
        switchTab('learn',false,true);
        renderQuiz();
        const card=$('theory-'+answer.card);
        selectedLesson=card.id;
        card.focus({preventScroll:true});
        card.scrollIntoView({block:'start'});
      });
    });
    on('lesson-menu','change',event=>{
      const section=$('theory-group-'+event.target.value);
      section.focus({preventScroll:true});
      section.scrollIntoView({block:'start'});
      event.target.selectedIndex=0;
    });
    on('panel-learn','click',event=>{
      const card=event.target.closest('.theory-card');
      if (card) selectedLesson=card.id;
      const link=event.target.closest('.quiz-back,.quiz-jump');
      if(!link)return;
      event.preventDefault();
      showQuestion(state.quizBack ? state.quizBack.q : state.q,state.quizMode);
    });
    on('quiz-reset','click',()=>{
      if(state.beforeReset){
        const saved=state.beforeReset;
        state.beforeReset=null;
        state.quiz=saved.records;
        showQuestion(saved.q,saved.mode);
        return;
      }
      // Preserve just one attempt, in memory, until the next answer.
      state.beforeReset={records:state.quiz,q:state.q,mode:state.quizMode};
      state.quiz=answers.map(()=>({wrong:[],right:false,first:false}));
      for(let i=0;i<answers.length;i++)setText('quiz-feedback-'+i,'');
      showQuestion(0);
    });
    renderQuiz();
  }

  function renderQuiz() {
    const records=state.quiz, answers=T.quiz(state.lang), total=records.length;
    const solved=records.filter(r=>r.right).length, first=records.filter(r=>r.first).length;
    const q = state.q;
    const review=state.quizMode==='review', recap=state.quizMode==='results';
    const filling=state.quizMode==='pending';
    const {missed,pending,retried,next,nextPending}=quizSummary();
    $('quiz-index').value=q;
    $('quiz-picker').hidden=review;
    $('quiz-remaining').hidden=!review;
    if (review) {
      const count=missed.length, numbers=quizNumbers(missed);
      setText('quiz-remaining', count
        ? U(`復習中　残り${count}問（問${numbers}）`,`Review · ${count} left (${numbers})`)
        : U('復習完了','Review complete'));
    }
    $('quiz-title').hidden=q!==0 || review || filling || recap;
    $('quiz-actions').hidden=recap;
    $('quiz-results-title').hidden=!recap;
    $('quiz-storage').hidden=!recap;
    $('quiz-progress').value=solved;
    setText('quiz-progress-text',U(`${solved}問正解`,`${solved} solved`));
    for(const section of document.querySelectorAll('#panel-quiz .theory-group'))
      section.hidden=!section.contains($('quiz-q-'+q));
    records.forEach((r,i)=>{
      const box=$('quiz-q-'+i);
      box.hidden=i!==q;
      if(box.hidden)return;
      box.dataset.result=r.right?'right':r.wrong.length>1?'again':r.wrong.length?'wrong':'none';
      // Rebuilt after an undo or a language change as well as after an answer.
      setText('quiz-feedback-'+i,r.right?answers[i].right:r.wrong.length>1?answers[i].again:r.wrong.length?answers[i].wrong:'');
      for(let j=0;j<3;j++){
        const wrong=r.wrong.includes(j), correct=r.right&&j===answers[i].correct;
        const option=$('quiz-opt-'+i+'-'+j);
        option.dataset.mark=wrong?'wrong':correct?'correct':'none';
        option.setAttribute('aria-disabled',String(wrong||r.right));
        option.setAttribute('aria-pressed',String(correct));
        setText('quiz-mark-'+i+'-'+j,wrong?'×':correct?'✓':String(j+1));
        setText('quiz-note-'+i+'-'+j,wrong?U('（不正解）',' (incorrect)'):correct?U('（正解）',' (correct)'):'');
      }
    });
    const back=U('結果に戻る','Back to results');
    const answered=records[q].right || records[q].wrong.length>0;
    $('quiz-prev').hidden=(review && !next) || (filling && !nextPending && answered);
    $('quiz-prev').disabled=!review && !filling && q===0;
    setText('quiz-prev',filling && !answered ? U('あとで答える','Answer later')
      : review || filling ? back : U('← 前の問題へ','← Previous'));
    $('quiz-next').disabled=!answered;
    const resultsLabel=U('結果を見る','See results');
    if (filling) setText('quiz-next',nextPending?U(`次の未回答へ（問${nextPending}）`,`Next unanswered (Q${nextPending})`):resultsLabel);
    else if (!review) setText('quiz-next',q<total-1 && solved<total?U('次の問題へ →','Next question →'):resultsLabel);
    else if (!next) setText('quiz-next',records[q].right ? back : U('保留して結果に戻る','Skip and return to results'));
    else setText('quiz-next',records[q].right
      ? U(`次の不正解へ（問${next}）`,`Next missed question (Q${next})`)
      : U(`保留して問${next}へ`,`Skip to Q${next}`));
    for(let i=1;i<=T.cardCount;i++) {
      const num=String(i).padStart(2,'0'), link=$('theory-back-'+num);
      link.hidden=state.quizBack?.card!==num;
      if(!link.hidden)setText('theory-back-'+num,recap ? '← '+back : U(`← 問${q+1}に戻る`,`← Back to question ${q+1}`));
    }
    const done=solved===total;
    setText('quiz-score', (done?U('全問正解！','All solved! '):'')+
      U(`初回で正解：${first}問　解き直して正解：${solved-first}問`,`Correct on the first try: ${first}. After a retry: ${solved-first}.`));
    $('quiz-recap').hidden=!recap;
    $('quiz-resume').hidden=!recap || done;
    if(recap){
      const lines=[];
      function list(numbers,ja,en) {
        if (!numbers.length) return;
        const range=quizNumbers(numbers);
        lines.push(U(`${ja}（${numbers.length}問）：問${range}`,`${en} (${numbers.length}): ${range}`));
      }
      list(missed,'不正解','Incorrect');
      list(pending,'未回答','Unanswered');
      list(retried,'解き直して正解','Correct after a retry');
      setText('quiz-recap',lines.join('\n') ||
        U('20問とも初回で正解しました。','You answered all 20 questions correctly on the first try.'));
      if (!done) {
        const number=missed[0] || pending[0];
        setText('quiz-resume',missed.length ? U(`問${number}を解き直す`,`Retry question ${number}`)
          : U(`問${number}に進む`,`Go to question ${number}`));
      }
    }
    setText('quiz-reset',state.beforeReset?U('やり直しを取り消す','Undo restart'):U('最初からやり直す','Restart quiz'));
    $('quiz-reset').disabled=!state.beforeReset && !records.some(r=>r.right||r.wrong.length);
  }

  function shell() {
    document.documentElement.lang = state.lang;
    document.title = 'Rotary Disc Tumbler Explorer — ' + U('左右に振れるディスクとロッキングバーでわかるロータリーディスクタンブラー錠の仕組み', 'How a key lines up the cuts for the locking bar');
    document.querySelector('meta[name="description"]').content = U('ロータリーディスクタンブラー錠の仕組みを、左右に振れるディスクとロッキングバーの動きで確かめるシミュレーターです。図の中の鍵を自分で動かせます。', 'Move the key in a rotary disc tumbler lock. Watch the discs swing and the locking bar slide into the cuts as you turn the key.');
    document.documentElement.dataset.theme = state.theme;
    $('app').innerHTML = `
      <header><div class="header-inner"><div class="header-copy"><h1>Rotary Disc Tumbler Explorer</h1><p class="subtitle">${U('左右に振れるディスクと<wbr>ロッキングバーでわかる<wbr>ロータリーディスク<wbr>タンブラー錠の仕組み', 'How a key lines up the cuts for the locking bar')}</p></div><div class="header-actions">${button('language', state.lang === 'ja' ? 'EN' : 'JA', state.lang === 'ja' ? 'EN' : 'JA')}${button('theme', state.theme === 'dark' ? '☀' : '☾', state.theme === 'dark' ? '☀' : '☾', 'icon-button')}${button('help-open', '?', '?', 'icon-button')}</div></div></header>
      <main>
      <nav class="tabs" role="tablist" aria-label="${U('学習内容', 'Explore')}">${TABS.map(([id,ja,en,shortJa,shortEn])=>`<button role="tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="${state.tab===id}" tabindex="${state.tab===id?0:-1}" aria-label="${U(ja,en).replace(/<wbr>/g,'').replace(/&nbsp;/g,' ')}"><span class="tab-long" aria-hidden="true">${U(ja,en)}</span><span class="tab-short" aria-hidden="true">${U(shortJa,shortEn)}</span></button>`).join('')}</nav>
      <section id="panel-disc" class="panel" role="tabpanel" aria-labelledby="tab-disc">
        <div class="card disc-card">
          <h2 class="disc-head"><span class="disc-step" aria-hidden="true">1</span>${U('ディスクを<wbr>手に取って<wbr>見る','Hold a disc in your hand')}</h2>
          <p class="guide">${U('ロータリーディスクタンブラー錠の中には、薄い金属の板が何枚も並んでいます。これがディスクです。横に口が開いたC字で、頭に穴が2つ（回転軸の棒とタンブラーバネ）、下の腕の外側に切り欠きがあります。平たい鍵はC字の口を通ります。図をドラッグして、いろいろな方向から見てください。','Inside a rotary disc tumbler lock, thin metal plates stand in a row. These are the discs. Each is a C open to the side, with two holes in its head (for the pivot rod and the tumbler spring) and a cut in the outer edge of its lower arm. The flat key passes through the mouth of the C. Drag the drawing to look at it from any side.')}</p>
          <div class="disc-inspect">
            <button type="button" id="part-return" hidden></button>
            <div class="figure figure-solid">${svg('disc-solid','solid-view')}</div>
          </div>
          <p id="disc-solid-hint" class="small">${U('ドラッグか矢印キーで回せます。Homeキーで最初の見え方に戻ります。寸法と角度は教材用です。','Drag it, or use the arrow keys. Home goes back to the start. Dimensions and angles are for illustration.')}</p>
          <div class="preset-row" role="group" aria-label="${U('見る方向','View from')}">${DISC_VIEWS.map(([id,ja,en])=>button('disc-view-'+id,ja,en)).join('')}${button('disc-view-reset','最初の見え方に戻す','Back to the start')}</div>
        </div>
        <div class="card disc-card">
          <h2 class="disc-head"><span class="disc-step" aria-hidden="true">2</span>${U('ディスクの<wbr>部分の<wbr>名前','The parts of a disc')}</h2>
          <p class="guide">${U('名前を押すと、下の図と①の立体の両方で、その部分に色が付きます。もう一度押すと元に戻ります。','Press a name to color that part in the drawing below and in the 3D model in step 1. Press it again to clear it.')}</p>
          <div class="figure figure-parts">${svg('disc-parts')}</div>
          <div class="part-list">${PART_NAMES.map(([id,ja,en,noteJa,noteEn],i)=>`
            <div class="part-entry">
              <button type="button" id="part-${id}" class="part-button" aria-pressed="false"><span class="part-name">${NUMBERS[i]} ${U(ja,en)}</span><span class="part-note">${U(noteJa,noteEn)}</span></button>
              <button type="button" id="part-show-${id}" class="part-show" hidden aria-controls="disc-solid" aria-label="${U(ja+'を立体で見る','View in 3D: '+en)}">${U('立体で見る','View in 3D')} ↑</button>
            </div>`).join('')}</div>
          <p class="small">${U('図は左のディスクです。右のディスクは左右が逆で、口が左、鍵が押す面が右にあります。','The drawing shows a left disc. A right disc is its mirror image: its mouth opens to the left and the face the key pushes is on the right.')}</p>
        </div>
        <div class="card disc-card">
          <h2 class="disc-head"><span class="disc-step" aria-hidden="true">3</span>${U('左と右、<wbr>鍵の深さで<wbr>振れ方が<wbr>変わる','Left and right: how key depth affects the swing')}</h2>
          <p class="guide">${U('鍵を差す側から見ます。C字の口と反対の側が「背」です。鍵を抜くと、タンブラーバネの働きで、左のディスクの背は右へ、右のディスクの背は左へ戻ります。どちらも頭の回転軸を中心に振れます。','Look in from the keyhole. The back of the C is opposite its opening. When you remove the key, the spring swings the back of the left disc to the right and the back of the right disc to the left. Each disc pivots at the top.')}</p>
          <div class="swing-switch view-switch" role="radiogroup" aria-label="${U('比べる動き','Compare movements')}">
            <button type="button" role="radio" id="swing-in" aria-checked="true">${U('鍵を差す','Insert key')}</button>
            <button type="button" role="radio" id="swing-out" aria-checked="false" tabindex="-1">${U('鍵を抜く','Remove key')}</button>
          </div>
          <div class="depth-row"><span id="depth-name" class="bar-name">${U('鍵の縁の深さ','Depth of the edge')}</span><div class="view-switch" role="radiogroup" aria-labelledby="depth-name">${[0,1,2,3,4].map(d=>`<button type="button" role="radio" id="depth-${d}" aria-checked="false" tabindex="-1">${d}</button>`).join('')}</div></div>
          <div class="swing-pair">${['L','R'].map(side=>`<figure class="swing-one"><div class="figure">${svg('swing-'+side)}</div><figcaption><span class="swing-name ${side==='L'?'left':'right'}">${side==='L'?U('左のディスク（青）','Left disc (blue)'):U('右のディスク（橙）','Right disc (orange)')}</span><strong class="swing-back" id="swing-back-${side}"></strong><strong id="swing-text-${side}" class="swing-text"></strong></figcaption></figure>`).join('')}</div>
          <p class="small" id="swing-guide" aria-live="polite"></p>
          <p class="note">${U('左右の図を鏡に映したように重ねて比べましょう。深さ0でも15°振れます。深さ0は刻んでいない縁なので、左のディスクも右のディスクも同じところまで押し戻されます。振れる方向は左右で逆です。鍵の両縁は削らず、形は1通りです。深さが1増えるごとに振れは3°ずつ小さくなり、深さ4では3°です。','Each step deeper reduces the swing by 3°, from 15° at depth 0 to 3° at depth 4. At depth 0 the discs swing through equal angles in opposite directions. Both edges are uncut, so there is only one key shape.')}</p>
        </div>
        <div class="card disc-card">
          <h2 class="disc-head"><span class="disc-step" aria-hidden="true">4</span>${U('4枚のディスクで<wbr>2本の鍵を試す','Try two keys with four discs')}</h2>
          <p class="guide">${U('9枚のうち手前の4枚です。最初の視点では右が入口です。入口から1番、2番と数えます。鍵を回して、青緑のバーが赤紫の切り欠きに入るか見てください。','Here are the first four of nine discs. Count from the entrance, on the right in the initial view. Try both keys and watch whether the teal bar enters the cuts outlined in magenta.')}</p>
          <div id="stack-key-switch" class="view-switch stack-switch" role="radiogroup" aria-label="${U('鍵','Key')}">${STACK_KEYS.map(([id,ja,en])=>`<button type="button" role="radio" id="stack-${id}" aria-checked="false" tabindex="-1">${U(ja,en)}</button>`).join('')}</div>
          <div class="figure figure-stack">${svg('disc-stack','solid-view')}</div>
          <div class="preset-row stack-actions">
            ${button('stack-turn','鍵を回す','Turn key','primary')}
            <span class="stack-reading"><svg viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
              <circle cx="18" cy="18" r="16" stroke="currentColor" stroke-width="1.5" fill="none"/>
              <path d="M18 2v4 M34 18h-4 M18 34v-4 M2 18h4" stroke="currentColor" stroke-width="2"/>
              <rect id="stack-dial" x="7" y="15" width="22" height="6" rx="1.5" fill="#e6be5b" stroke="#6f5010" stroke-width="1.3"/>
            </svg><span id="stack-angle" dir="ltr">0°</span></span>
            ${button('stack-reset','視点を戻す','Reset view')}
          </div>
          <p id="stack-status" class="status stack-status" role="status" aria-atomic="true"></p>
          <p class="small" id="stack-detail">${U('灰青の仕切板には鍵や棒が通る穴があり、下端のくぼみをバーが通ります。この立体では板の間隔を広げ、反対側の軸が通る空間を見せるために板の肩を一部切り取って描いています。','The gray-blue spacers have openings for the key and rods and a notch for the bar. This cutaway spreads the four discs apart and cuts away part of each shoulder to show the space around the opposite pivot rod.')}</p>
          <p class="small" id="stack-hint">${U('入口から奥へ<span class="nowrap">1〜4番</span>です。ドラッグか矢印キーで回せます。板が重なると、番号は手前から奥の順に並びます。角度計は鍵を正面から見た図です。','Disc 1 is at the entrance and disc 4 is at the back. Drag or use the arrow keys to rotate. When the discs overlap, the numbers run from nearest to farthest. The dial shows the key from the front.')}</p>
          <div class="legend"><span class="left">${U('青：左のディスク','Blue: left disc')}</span><span class="right">${U('橙：右のディスク','Orange: right disc')}</span><span class="bar">${U('青緑：ロッキングバー','Teal: locking bar')}</span><span class="key">${U('金：鍵','Gold: key')}</span><span class="spacer">${U('灰青：仕切板','Gray-blue: spacers')}</span><span class="rod">${U('濃い灰：回転軸の棒とバックアップピン','Dark gray: pivot rods and backup pin')}</span><span class="cut-mark">${U('赤紫の縁取り：切り欠き','Magenta outline: cut')}</span></div>
        </div>
      </section>
      <section id="panel-key" class="panel" role="tabpanel" aria-labelledby="tab-key">
        <div class="card flow">
          <p class="guide">${U('鍵を差すときと、回すときで、何が動くでしょうか。入口が1番、奥が9番です。平たい鍵がC字の口を通ると、鍵の縁がディスクの背を押します。合う鍵なら9枚の切り欠きがバーの真上にそろいます。鍵を回し始めると、バーが切り欠きに入って内筒が回ります。', 'What moves when you insert the key? What moves when you turn it? Disc 1 is at the entrance and disc 9 is at the back. As the key passes through each C, its edge pushes the back of the disc. The right key lines up all nine cuts over the bar. As you turn the key, the bar slides into the cuts and the plug turns.')}</p>
          <div class="key-grid" role="radiogroup" aria-label="${U('試す鍵', 'Key to try')}">${Object.keys(presets).map(name=>`<button type="button" role="radio" id="key-${name}" class="key-choice" aria-checked="${state.preset===name}" tabindex="-1"><span class="key-choice-top">${svg('key-shape-'+name)}<span>${U('鍵','Key ')}${name}</span></span><small id="key-result-${name}"></small></button>`).join('')}</div>
          <div class="view-row"><div class="bar-row"><span id="bar-name" class="bar-name">${U('ロッキングバー','Locking bar')}</span><div id="bar-switch" class="view-switch" role="radiogroup" aria-labelledby="bar-name">${BAR.map(([id,ja,en])=>`<button type="button" role="radio" id="bar-${id}" aria-checked="false" tabindex="-1">${U(ja,en)}</button>`).join('')}</div></div><div id="view-switch" class="view-switch" role="radiogroup" aria-label="${U('表示する図', 'Drawing')}">${VIEWS.map(([id,ja,en])=>`<button type="button" role="radio" id="view-${id}" aria-checked="false" tabindex="-1">${U(ja,en)}</button>`).join('')}</div></div>
          <div id="stage" class="stage" data-view="${state.view}">
            ${svg('stack','stage-stack')}${svg('front','stage-front')}
          </div>
          <p class="small" id="fixed-view" hidden>${U('横と下の図では板と鍵を回す前の姿勢で描き、バーがあるときは高さだけを変えます。回転は「正面から」で見られます。','The side and lower views hold the discs and key still. Only the height of the bar changes when present. Choose Front to see rotation.')}</p>
          <div id="key-status" class="status status-fixed" role="status"><div class="status-head"><strong id="alignment"></strong><span id="key-custom" class="custom-key" hidden></span></div><p id="reason"></p><p id="aha" class="aha"><b class="aha-label">${U('なるほど', 'Aha')}</b><span id="aha-text"></span></p></div>
          <div class="actions">${button('key-action','鍵を入れる','Insert key')}<button type="button" id="turn-action" aria-describedby="key-why">${U('内筒を回す','Turn the plug')}</button></div>
          <p id="key-why" class="why"></p>
          <details id="key-legend"${state.open.legend?' open':''}><summary>${U('凡例（色と印）', 'Legend (colors and marks)')}</summary><div class="fold">
            <div class="legend"><span class="left">${U('青：左のディスク（鍵の左の縁を読む。バーの側から見た図では下の縁。番号の丸の青い輪と、番号の下の「左」）','Blue: left disc (reads the left edge of the key, the lower side in the view from the bar side; blue ring around its number, and “L” under it)')}</span><span class="right">${U('橙：右のディスク（鍵の右の縁を読む。バーの側から見た図では上の縁。番号の丸の橙の輪と、番号の下の「右」）','Orange: right disc (reads the right edge of the key, the upper side in the view from the bar side; orange ring around its number, and “R” under it)')}</span><span class="bar">${U('青緑：ロッキングバー（内筒の下）','Teal: locking bar (at the bottom of the plug)')}</span><span class="key">${U('金：鍵（バーの側から見た図では、下から見上げるので刃の上の縁が鍵の右の縁、下の縁が左の縁。真横から見た図では厚みだけの細い帯）','Gold: key (in the view from the bar side you look up from below, so the upper side of the blade is the right edge of the key and the lower side its left edge. In the side view the key is a thin strip, its thickness)')}</span><span class="spring">${U('灰色のコイルバネ（2本）：ロッキングバーを外筒の溝へ押しつけるバネ（ディスクのタンブラーバネとは別のもの。正面から見た図ではディスクの奥にあるので点線）','Gray coil springs (two): push the locking bar out into the groove of the housing (not the tumbler spring of a disc; in the front view they are behind the disc, so dashed)')}</span><span class="spacer">${U('灰青：仕切板（ディスクの間の薄い板）','Gray-blue: spacers (thin plates between the discs)')}</span><span class="rod">${U('濃い灰：回転軸の棒（上。ディスクの頭を通る）とバックアップピン（鍵の下）','Dark gray: pivot rod (above, through the heads of the discs) and backup pin (under the key)')}</span><span class="wire">${U('細い灰色の針金：タンブラーバネ（頭から出て内筒の壁を押す）','Thin gray wire: tumbler spring (from the head, pressing on the wall of the plug)')}</span><span class="fit-mark">${U('赤茶の点線：合う鍵（鍵B）の刻みの位置。「5番：低い」は、5番の刻みが鍵Bより深い（鍵山が低い）こと','Red-brown dashes: where the cut of the key that fits (key B) is. “5: lower” means cut 5 is deeper than on key B (a lower bitting)')}</span><span class="groove">${U('灰色の網掛け：外筒の溝（バーが入る）','Gray hatching: groove in the housing (holds the bar)')}</span><span class="shear">${U('紫の点線：シアライン（内筒と外筒の境目）','Purple dashes: shear line (where the plug meets the housing)')}</span><span class="aligned-mark">${U('緑：切り欠きがバーの真上にそろったディスク','Green: disc with its cut over the bar')}</span><span class="blocked-mark">${U('赤茶の×：バーを受け止めて、切り欠きに入れないようにしているディスク','Red-brown ×: disc preventing the bar from entering the cuts')}</span></div>
            <p class="small">${U('番号の下の左・右は、ディスクが入っている側です。','L and R under the numbers: the side each disc sits on.')}</p>
            <p class="small">${U('真横から見た図は、バーのところで切った断面です。切り欠きは、そろったディスクの下端のすき間として見えます。','The side view is a section at the bar. A cut shows as a gap at the lower end of a lined-up disc.')}</p>
          </div></details>
          <details id="key-slow"${state.open.slow?' open':''}><summary>${U('鍵の位置と速さ', 'Key position and speed')}</summary><div class="fold">
            <div class="progress-control"><label class="progress-label" for="insertion"><span>${U('鍵の位置','Key position')}</span><output id="insertion-value">0%</output></label><input id="insertion" type="range" min="0" max="1000" step="1" value="0"></div>
            <div class="speed-row"><label for="speed">${U('動きの速さ','Speed')}</label><select id="speed"><option value="slow">${U('ゆっくり（奥まで4秒）','Slow (4 seconds)')}</option><option value="normal">${U('ふつう（奥まで1.5秒）','Normal (1.5 seconds)')}</option><option value="fast">${U('はやい（奥まで0.7秒）','Fast (0.7 seconds)')}</option></select>${button('reset','最初に戻す','Start over')}</div>
          </div></details>
          <details id="key-edit"${state.open.edit?' open':''}><summary>${U('自分で鍵を作る', 'Make your own key')}</summary><div class="fold">
            <p class="small">${U('青のディスクは左の縁だけ、橙のディスクは右の縁だけを読みます。9か所で刻む縁と深さ（<span class="nowrap">1〜4</span>）を選びます。数字が大きいほど深く削り、鍵山が低くなります。0はどちらの縁も削りません。番号は、鍵を入れる側から<span class="nowrap">1番〜9番</span>です。','Blue discs read only the left edge, orange discs only the right. Choose an edge and depth (1 to 4) at each of the nine places. A larger number is a deeper cut, that is, a lower bitting. 0 leaves both edges uncut. The places are numbered 1 to 9 from the side where the key goes in.')}</p>
            <div class="edit-preview">${svg('key-edit-shape')}</div>
            <div class="edit-grid">${C.cutsOf(state.key).map((cut,i)=>`<label><span>${U(`${i+1}番`,`Place ${i+1}`)}</span><select id="cut-${i}">${CUT_CHOICES.map(([value,ja,en])=>`<option value="${value}">${U(ja,en)}</option>`).join('')}</select></label>`).join('')}</div>
            <p class="small">${U('刻みを変えると、鍵は錠前の外に戻ります。上の「鍵を入れる」で試せます。','Changing a cut moves the key back out of the lock. Select “Insert key” above to try it.')}</p>
          </div></details>
          <p class="small">${U('図のディスクの列か番号の丸を押すと、そのディスクを正面から見た図に替わります。','Select a column of discs or a numbered circle in the drawing to see that disc from the front.')}</p>
        </div>
      </section>
      ${TABS.filter(([id])=>id!=='disc'&&id!=='key').map(([id])=>`<section id="panel-${id}" class="panel" role="tabpanel" aria-labelledby="tab-${id}">${id==='tool'?toolPanel():id==='count'?countPanel():id==='learn'?T.learning(state.lang):quizPanel()}</section>`).join('')}
      </main><footer><p>© 2026 IPUSIRON</p><div class="footer-links"><a href="https://hackinglab.online/" target="_blank" rel="noopener noreferrer">${U('ハッキング・ラボ・オンライン','Hacking Lab Online')}</a><span class="footer-separator" aria-hidden="true"></span><a href="https://github.com/ipusiron/rotary-disc-tumbler-explorer" target="_blank" rel="noopener noreferrer">GitHub</a></div></footer>
      <dialog id="help" aria-labelledby="help-title"><div class="dialog-head"><h2 id="help-title">${U('使い方','Help')}</h2><button id="help-close" type="button" class="icon-button" aria-label="${U('ヘルプを閉じる','Close help')}">×</button></div>${T.help(state.lang)}</dialog>`;
    $('theme').setAttribute('aria-label', U(state.theme==='dark'?'ライトモードに切り替える':'ダークモードに切り替える',state.theme==='dark'?'Switch to light mode':'Switch to dark mode'));
    $('help-open').setAttribute('aria-label', U('ヘルプを開く','Open help'));
    $('language').setAttribute('aria-label',state.lang==='ja'?'Switch to English':'日本語に切り替える');
    $('speed').value = state.speed;previewKey = '';iconsDrawn = false;
    // The button already says which key it is; the small picture adds nothing to read aloud.
    for (const name of Object.keys(presets)) $('key-shape-'+name).setAttribute('aria-hidden','true');
    // The two solids take a drag and the arrow keys.
    for (const id of ['disc-solid','disc-stack']) $(id).setAttribute('tabindex','0');
    $('disc-solid').setAttribute('aria-describedby','disc-solid-hint');
    $('disc-stack').setAttribute('aria-describedby','stack-hint stack-detail stack-status');
    bind(); render();
  }

  function pause() {
    pauseDemo();
    endDamageDrag();
    cancelTurn();
    cancelToolDrag();
    if (!demo) finishToolTurn();
    finishStackTurn();
    finishKeyDrag();cancelAnimationFrame(raf); raf=0; last=null;
    // An attempt with a key that does not fit never stays partway.
    if(state.playing&&['try','tryHold','tryBack'].includes(state.phase)){state.angle=0;state.phase='inserted';}
    state.playing=false;
  }
  function start(phase) {
    pause(); state.phase=phase; state.playing=true;
    if (reducedMotion.matches) { advance(100000); render(); return; }
    render(); raf=requestAnimationFrame(tick);
  }
  function tick(time) {
    if (!state.playing) return;
    const dt=last===null?0:Math.min(time-last,80); last=time;
    advance(dt); render();
    if(state.playing) raf=requestAnimationFrame(tick); else last=null;
  }
  function advance(dt) {
    const duration={slow:4000,normal:1500,fast:700}[state.speed], turnDuration=TURN_TIME[state.speed];
    if(state.phase==='insert') {
      state.insertion=clamp(state.insertion+dt/duration,0,1);
      if(state.insertion===1) { pause();state.phase='inserted';markTried(); }
    } else if(state.phase==='withdraw') {
      state.insertion=clamp(state.insertion-dt/duration,0,1);
      if(state.insertion===0){pause();state.phase='insert';}
    } else if(state.phase==='rotate') {
      state.angle=clamp(state.angle+C.TURN*dt/turnDuration,0,C.TURN);
      if(state.angle===C.TURN) pause();
    } else if(state.phase==='return') {
      state.angle=clamp(state.angle-C.TURN*dt/turnDuration,0,C.TURN);
      if(state.angle===0){pause();state.phase='ready';if(autoFront)state.view='stack';autoFront=false;}
    } else if(state.phase==='try') {
      // A key that does not fit: the plug turns until the bar meets the lower
      // edge of a disc, holds there a moment, then springs back.
      const stop=C.stopAngle(sampled());
      state.angle=clamp(state.angle+C.TURN*dt/turnDuration,0,stop.angle);
      if(state.angle===stop.angle){state.phase='tryHold';state.hold={slow:1400,normal:800,fast:400}[state.speed];}
    } else if(state.phase==='tryHold') {
      state.hold-=dt;
      if(state.hold<=0)state.phase='tryBack';
    } else if(state.phase==='tryBack') {
      state.angle=clamp(state.angle-C.TURN*dt/turnDuration,0,C.TURN);
      if(state.angle===0){state.stopped=C.stopAngle(sampled());pause();state.phase='inserted';if(autoFront)state.view='stack';autoFront=false;}
    }
    if(reducedMotion.matches&&state.playing) advance(dt);
  }
  const TRY=['try','tryHold','tryBack'];
  function resetKey() { pause();state.insertion=0;state.angle=0;state.phase='insert';state.view='stack';autoFront=false;state.stopped=null; }
  // A preset counts as tried once it has reached the back of the lock.
  function markTried() { if(state.insertion===1&&Object.hasOwn(state.tried,state.preset))state.tried[state.preset]=true; }
  function canMoveKey() { return state.angle===0&&!(state.playing&&['rotate','return'].concat(TRY).includes(state.phase)); }
  // A key is chosen (A, B, C, or one made by hand).
  const keyChosen=()=>state.preset!==null;
  function finishKeyDrag() {
    if(!keyDrag)return;
    const drag=keyDrag;keyDrag=null;
    // The click that ends this gesture arrives before the timer; later
    // clicks, such as one from assistive technology, are let through.
    setTimeout(()=>{keyGesture=false;},0);
    drag.svg.classList.remove('is-dragging');
    if(drag.svg.hasPointerCapture(drag.pointerId))drag.svg.releasePointerCapture(drag.pointerId);
  }
  function setKeyInsertion(value) {
    state.stopped=null;
    state.insertion=clamp(Math.round(value*1000)/1000,0,1);
    state.phase=state.insertion===1?'inserted':'insert';
    markTried();
  }
  function selectDisc(index) {
    if(!Number.isInteger(index)||index<0||index>=C.COUNT)return;
    state.selected=index;
    if(!wide.matches){state.view='front';state.frontSeen=true;}
    render();
    if(state.view==='front'&&!wide.matches)$('view-front').focus({preventScroll:true});
  }
  function svgPoint(target,event) {
    const matrix=target.getScreenCTM();
    return matrix?new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()):null;
  }
  function bindKeyDiagram() {
    const top=$('stack');
    top.setAttribute('tabindex','-1');
    // The key (from the bar side, or edge-on in the side view) takes a drag. The
    // columns of the discs lie under the key, so a touch on the key is never
    // taken for a disc.
    const onKey=target=>Boolean(target.closest('[data-key-drag]'));
    top.addEventListener('click',event=>{
      if(keyGesture){keyGesture=false;return;}
      const target=event.target.closest('[data-disc-select]');
      if(target)selectDisc(Number(target.dataset.discSelect));
    });
    top.addEventListener('keydown',event=>{
      const disc=event.target.closest('[data-disc-select]');
      if(disc){
        if(event.key==='Enter'||event.key===' '){event.preventDefault();selectDisc(Number(disc.dataset.discSelect));}
        return;
      }
      if(!event.target.closest('[data-key-drag]')||!canMoveKey()||!keyChosen())return;
      // The key works as a slider: 5% per arrow key, Home and End for the ends.
      const twentieths=state.insertion*20;
      const value=event.key==='ArrowRight'?(Math.floor(twentieths+1e-7)+1)/20:
        event.key==='ArrowLeft'?(Math.ceil(twentieths-1e-7)-1)/20:
        event.key==='Home'?0:event.key==='End'?1:null;
      if(value===null)return;
      event.preventDefault();pause();setKeyInsertion(value);render();
    });
    top.addEventListener('touchstart',event=>{
      if(event.cancelable&&canMoveKey()&&keyChosen()&&event.touches.length===1&&onKey(event.target))event.preventDefault();
    },{passive:false});
    top.addEventListener('pointerdown',event=>{
      keyGesture=false;
      if(keyDrag||!canMoveKey()||!keyChosen()||event.button!==0||event.isPrimary===false)return;
      const point=svgPoint(top,event);if(!point||!onKey(event.target))return;
      event.preventDefault();pause();keyGesture=true;
      setKeyInsertion(state.insertion);
      keyDrag={svg:top,pointerId:event.pointerId,startX:point.x,startInsertion:state.insertion};
      top.setPointerCapture(event.pointerId);top.focus({preventScroll:true});render();
    });
    top.addEventListener('pointermove',event=>{
      const drag=keyDrag;if(!drag||drag.pointerId!==event.pointerId)return;
      if(!canMoveKey()){finishKeyDrag();render();return;}
      const point=svgPoint(top,event);if(!point)return;
      event.preventDefault();
      // Only the horizontal movement of the pointer moves the key.
      const travel=C.TIP*Number(top.dataset.keyScaleX);
      if(!Number.isFinite(travel)||travel<=0)return;
      const raw=drag.startInsertion+(point.x-drag.startX)/travel, value=clamp(raw,0,1);
      setKeyInsertion(value);
      // Past either end, start again from here, so that turning back moves the key at once.
      if(raw!==value){drag.startInsertion=value;drag.startX=point.x;}
      render();
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])top.addEventListener(type,event=>{
      if(keyDrag&&keyDrag.pointerId===event.pointerId){finishKeyDrag();render();}
    });
  }

  // A group of radio buttons: a click chooses one; the arrow keys (and Home
  // and End) move to another and choose it.
  function radioKeys(choices,choose,visibleCount) {
    const ordered=typeof choices==='function'?choices:()=>choices;
    ordered().forEach(id=>{
      on(id,'click',()=>choose(id));
      on(id,'keydown',e=>{
        const step=['ArrowRight','ArrowDown'].includes(e.key)?1:['ArrowLeft','ArrowUp'].includes(e.key)?-1:0;
        const ids=ordered(),i=ids.indexOf(id);
        const length=visibleCount?visibleCount():ids.length;
        const target=e.key==='Home'?0:e.key==='End'?length-1:step?(i+step+length)%length:null;
        if(target===null)return;
        e.preventDefault();
        if($(ids[target]).disabled)return;
        choose(ids[target]);$(ids[target]).focus();
      });
    });
  }
  function selectKey(name,key) { if(!canMoveKey())return;resetKey();state.key=copy(key);state.preset=name;render(); }
  // After a tab change, start reading from the top of the new panel. The tab
  // row is sticky, so only a page scrolled past the header needs to move.
  function showPanelTop() {
    const top=document.querySelector('header').offsetHeight;
    if(window.scrollY>top)window.scrollTo(0,top);
  }
  // Keep a place within the card for this page visit only. Changing the
  // language or layout can move a card by several screens.
  let lessonPlace = null, selectedLesson = null;
  function currentLessonPlace() {
    if (!window.scrollY || window.scrollY <= document.querySelector('header').offsetHeight) return null;
    const top = document.querySelector('.tabs').getBoundingClientRect().bottom;
    // Ignore a sliver of the preceding row below the sticky tabs. In a
    // multi-column row prefer the last card the reader selected.
    let first = null;
    for (const card of document.querySelectorAll('#panel-learn .theory-card')) {
      const rect = card.getBoundingClientRect();
      if (rect.bottom <= top + 24) continue;
      if (first && rect.top > first.top) break;
      if (!first || card.id===selectedLesson) first={id:card.id, top:rect.top};
    }
    return first && {id:first.id, offset:first.top-top, width:window.innerWidth, lang:state.lang};
  }
  // Preserve the experiment, not a page offset that depends on the language.
  let experimentPlace=null;
  function currentExperiment() {
    const pick=tool.kind==='pick';
    if (!pick && tool.force<0) return null;
    const panel=$(pick?'pick-panel':'force-panel');
    const r=panel.getBoundingClientRect();
    if (demo?.playing || (r.top<window.innerHeight*.5 && r.bottom>0)) {
      return pick?'tool-status':'force-stage';
    }
    return null;
  }
  function restoreExperiment(id) {
    const top=document.querySelector('.tabs').getBoundingClientRect().height+8;
    const includeSteps=id==='tool-status' && tool.hints && !$('tool-steps').open;
    const target=$(includeSteps?'tool-steps':id).getBoundingClientRect();
    const end=id==='tool-status' ? $('tool-controls').getBoundingClientRect().bottom : target.top;
    const y=Math.max(target.top-top,end-window.innerHeight+8);
    window.scrollTo(0,window.scrollY+y);
  }
  function switchTab(tab,focus=false,review=false) {
    if (state.tab==='tool' && tab!=='tool') experimentPlace=currentExperiment();
    const experiment=tab==='tool' && state.tab!=='tool' && experimentPlace;
    if (state.tab==='learn' && tab!=='learn') lessonPlace=currentLessonPlace();
    const resume = tab==='learn' && state.tab!=='learn' && !review && lessonPlace;
    pause();state.tab=tab;
    render();
    if (experiment) restoreExperiment(experiment);
    else if (resume) {
      const card = $(resume.id);
      if (resume.width===window.innerWidth && resume.lang===state.lang) {
        const y = window.scrollY + card.getBoundingClientRect().top;
        window.scrollTo(0, y - document.querySelector('.tabs').getBoundingClientRect().height - resume.offset);
      } else card.scrollIntoView({block:'start'});
    } else showPanelTop();
    if(focus)$('tab-'+tab).focus({preventScroll:true});
  }
  function fullInsertion() { if(!canMoveKey())return;pause();setKeyInsertion(state.insertion);render(); }
  function keyDirection() {
    // Which way the left button moves the key when it is not moving.
    return state.insertion===1||(state.phase==='withdraw'&&state.insertion>0)?'withdraw':'insert';
  }
  function moveKey() {
    if(!canMoveKey())return;
    // No key yet: the button says why, and the first key takes the focus.
    if(!keyChosen()){render();$('key-A').focus();return;}
    if(state.playing){pause();render();return;}
    state.view='stack';autoFront=false;start(keyDirection());
  }
  const sampled=()=>C.sample(state.key,state.insertion,{bar:state.bar});
  // With the bar and the key all the way in, a key that does not fit can be
  // tried: the plug turns a little and comes back (core stopAngle).
  const canTry=model=>state.bar&&state.insertion===1&&!model.canTurn&&!!C.stopAngle(model);
  function turnPlug() {
    if(state.playing){if(['rotate','return'].includes(state.phase)){pause();render();}return;}
    const model=sampled();
    if(state.insertion===1&&canTry(model)){
      state.stopped=null;
      if(state.view==='stack'&&!wide.matches){state.view='front';state.frontSeen=true;autoFront=true;}
      start('try');return;
    }
    if(state.insertion!==1||!model.canTurn)return;
    const back=state.angle===C.TURN||(state.angle>0&&state.phase==='return');
    // The turn is seen from the front.
    if(state.view==='stack'&&!wide.matches){state.view='front';state.frontSeen=true;autoFront=true;}
    start(back?'return':'rotate');
  }
  function setBar(value) {
    if(!canMoveKey()||state.bar===value)return;
    pause();state.bar=value;state.stopped=null;
    if(state.phase==='ready')state.phase=state.insertion===1?'inserted':'insert';
    render();
  }
  // ---- The tab "How a disc works".
  // which: 'q' (the solid disc) or 'stackQ' (the four discs).
  const tweens = { q: 0, stackQ: 0 };
  function drawSolid(which) {
    if (which === 'q') {
      DV.renderDisc($('disc-solid'), { q: state.disc.q, highlight: state.disc.part, lang: state.lang });
      const view = DV.presetName(state.disc.q);
      DISC_VIEWS.forEach(([id]) => $('disc-view-' + id).setAttribute('aria-pressed', String(view === id)));
      $('panel-disc').dataset.view = view;
    } else {
      const d = state.disc;
      DV.renderStack($('disc-stack'), { q: d.stackQ, key: d.stackKey, angle: d.stackAngle, lang: state.lang });
      $('stack-dial').setAttribute('transform', 'rotate(' + d.stackAngle + ' 18 18)');
      setText('stack-angle', Math.round(d.stackAngle) + '°');
      $('panel-disc').dataset.stackView = DV.same(state.disc.stackQ, DV.STACK_START) ? 'start' : 'custom';
    }
  }
  function setOrbit(which, q) { state.disc[which] = q; drawSolid(which); }
  function stopTween(which) { if (tweens[which]) { cancelAnimationFrame(tweens[which]); tweens[which] = 0; } }
  // A button for a view turns the solid there in a little under half a
  // second; with reduced motion it is there at once.
  function tweenTo(which, target) {
    stopTween(which);
    if (reducedMotion.matches) { setOrbit(which, [...target]); return; }
    const from = [...state.disc[which]];
    let begin = null;
    const step = time => {
      if (begin === null) begin = time;
      const t = Math.min(1, (time - begin) / 450), eased = t < .5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
      setOrbit(which, t >= 1 ? [...target] : DV.slerp(from, target, eased));
      tweens[which] = t >= 1 ? 0 : requestAnimationFrame(step);
    };
    tweens[which] = requestAnimationFrame(step);
  }
  // A drag turns the solid like a ball under the pointer; the arrow keys turn
  // it 10° at a time, and Home goes back to the start.
  function bindOrbit(id, which, home) {
    const target = $(id);
    let drag = null;
    const ball = event => {
      const box = target.getBoundingClientRect(), radius = Math.min(box.width, box.height) * .55 || 1;
      return DV.ballPoint((event.clientX - box.left - box.width / 2) / radius, (box.top + box.height / 2 - event.clientY) / radius);
    };
    // A touch that starts mostly up or down scrolls the page (CSS pan-y);
    // the browser then cancels the pointer and the solid goes back to where
    // the touch began. Once a turn has started, the page stays put.
    target.addEventListener('touchmove', event => {
      if (drag && drag.moved && event.cancelable && event.touches.length === 1) event.preventDefault();
    }, { passive: false });
    target.addEventListener('pointerdown', event => {
      if (drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
      stopTween(which); event.preventDefault(); target.focus({ preventScroll: true });
      target.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, from: ball(event), q: [...state.disc[which]] };
      target.classList.add('is-dragging');
    });
    target.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      drag.moved = true;
      event.preventDefault(); setOrbit(which, DV.arcball(drag.q, drag.from, ball(event)));
    });
    const end = event => {
      if (!drag || event.pointerId !== drag.id) return;
      const start = drag.q;
      drag = null; target.classList.remove('is-dragging');
      if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
      // The page took the touch to scroll: undo the start of the turn.
      if (event.type === 'pointercancel') setOrbit(which, start);
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) target.addEventListener(type, end);
    target.addEventListener('keydown', event => {
      const turns = { ArrowLeft: [[0, 1, 0], -10], ArrowRight: [[0, 1, 0], 10], ArrowUp: [[1, 0, 0], -10], ArrowDown: [[1, 0, 0], 10] };
      if (event.key === 'Home') { event.preventDefault(); tweenTo(which, home); return; }
      if (!turns[event.key]) return;
      event.preventDefault(); stopTween(which); setOrbit(which, DV.turn(state.disc[which], turns[event.key][0], turns[event.key][1]));
    });
  }
  // "Left: 9° clockwise": the swing from the far end (no key) to under an
  // edge of this depth. The angles of the core are counterclockwise, so a
  // negative one is clockwise on the screen.
  function swingText(side, angle) {
    const name = side === 'L' ? U('左', 'Left') : U('右', 'Right');
    if (angle === 0) return U(`${name}：0°`, `${name}: 0°`);
    return U(`${name}：${angle < 0 ? '時計回り' : '反時計回り'}に${Math.abs(angle)}°`, `${name}: ${Math.abs(angle)}° ${angle < 0 ? 'clockwise' : 'counterclockwise'}`);
  }
  // The viewing angle and the physical turn are independent. Hold the
  // final position, including a blocked turn, until the learner turns back.
  let stackMotion = null;
  function finishStackTurn(reset = false) {
    if (stackMotion) {
      cancelAnimationFrame(stackMotion.frame);
      state.disc.stackAngle = stackMotion.to;
      stackMotion = null;
    }
    if (reset) state.disc.stackAngle = 0;
  }
  function updateStackControls() {
    const back = state.disc.stackAngle > 0;
    const label = stackMotion ? (stackMotion.to ? U('回転中…', 'Turning…') : U('戻しています', 'Returning…')) :
      back ? U('鍵を戻す', 'Turn back') : U('鍵を回す', 'Turn key');
    setText('stack-turn', label);
    $('stack-turn').setAttribute('aria-disabled', String(!!stackMotion));
    $('stack-status').classList.toggle('warn', !stackMotion && back && state.disc.stackKey === 'wrong');
    setText('stack-status', stackText());
  }
  function turnStack() {
    if (stackMotion) return;
    const d = state.disc, from = d.stackAngle;
    const to = from === 0 ? DV.stackLimit(d.stackKey) : 0;
    const duration = d.stackKey === 'wrong' ? 620 : 1450;
    if (reducedMotion.matches) {
      d.stackAngle = to;
      drawSolid('stackQ'); updateStackControls();
      return;
    }
    const motion = { to, frame: 0 };
    stackMotion = motion;
    updateStackControls();
    let begin = null;
    const step = time => {
      if (stackMotion !== motion) return;
      if (begin === null) begin = time;
      const t = Math.min(1, (time - begin) / duration);
      // The wrong key comes to a hard stop at the first contact.
      const progress = to && d.stackKey === 'wrong' ? t * t : t * t * (3 - 2 * t);
      d.stackAngle = t === 1 ? to : from + (to - from) * progress;
      drawSolid('stackQ');
      if (t < 1) motion.frame = requestAnimationFrame(step);
      else { stackMotion = null; updateStackControls(); }
    };
    motion.frame = requestAnimationFrame(step);
  }
  function stackText() {
    const n = DV.STACK.wrong + 1;
    if (stackMotion) return stackMotion.to ?
      U('青緑のバーに注目してください。鍵と一緒に内筒が回ります。', 'Watch the teal bar as the plug turns with the key.') :
      U('鍵と内筒を元の位置に戻しています。', 'The key and plug are turning back.');
    if (state.disc.stackAngle > 0) return state.disc.stackKey === 'fit' ?
      U('バーが4枚すべての切り欠きに入り、鍵と内筒が90°回りました。', 'The bar entered all four cuts. The key and plug turned 90°.') :
      U(`約${Math.round(state.disc.stackAngle)}°で止まりました。赤い丸のところでバーが${n}番のディスクに当たり、それ以上回せません。`,
        `Stopped at about ${Math.round(state.disc.stackAngle)}°. The red circle shows where the bar hits disc ${n} and stops the turn.`);
    return state.disc.stackKey === 'fit' ?
      U('4枚とも、切り欠きがロッキングバーの真上に一列に並んでいます。内筒を回せば、バーは切り欠きに入れます。', 'All four cuts line up above the locking bar. Turn the key to see the bar enter them.') :
      U(`${n}番のディスクだけ鍵の刻みが1段浅いので、切り欠きがバーの真上からずれています。内筒を回そうとすると、バーはこのディスクの下端に当たって、切り欠きに入れません。`, `At disc ${n}, the key is cut one step too shallow. The disc is out of line. Try turning the key to see where the bar stops.`);
  }
  function renderDiscTab() {
    const d = state.disc;
    drawSolid('q'); drawSolid('stackQ');
    DV.renderParts($('disc-parts'), { highlight: d.part, lang: state.lang });
    for (const id of ['swing-in', 'swing-out']) {
      const active = (id === 'swing-out') === d.withdrawn;
      $(id).setAttribute('aria-checked', String(active));
      $(id).tabIndex = active ? 0 : -1;
    }
    const angles = {};
    for (const side of C.SIDES) {
      const angle = C.swingAngle(side, d.depth) * (d.withdrawn ? -1 : 1);
      angles[side] = angle;
      DV.renderSwing($('swing-' + side), { side, depth: d.depth, withdrawn: d.withdrawn, lang: state.lang });
      setText('swing-back-' + side, angle > 0 ? U('背は右へ →', 'Back moves right →') : U('← 背は左へ', '← Back moves left'));
      setText('swing-text-' + side, swingText(side, angle));
    }
    setText('swing-guide', d.withdrawn
      ? U('点線は鍵を差していたときの位置です。バネで背が矢印の方向に戻ります。鍵の深さで出発点は変わりますが、戻る位置は同じです。','The dashed outline shows the starting position with the key in. The arrows show the spring return. The depth changes the starting position, but the disc always returns to the same place.')
      : U('点線は鍵がないときの位置です。鍵の縁が背を外側へ押します。深さ0で「鍵を抜く」に切り替えると、戻る動きがよくわかります。','The dashed outline shows the position without the key. The edge pushes the back outward. Try depth 0 and select “Remove key” to see the largest return.'));
    $('part-return').hidden=!d.part;
    PART_NAMES.forEach(([id,ja,en],i) => {
      const active=d.part===id;
      $('part-' + id).setAttribute('aria-pressed', String(active));
      $('part-show-'+id).hidden=!active;
      if(active) setText('part-return',NUMBERS[i]+' '+U(ja+'の説明に戻る ↓','Back to '+en+' ↓'));
    });
    for (let depth = 0; depth <= C.MAX_DEPTH; depth += 1) { $('depth-' + depth).setAttribute('aria-checked', String(d.depth === depth)); $('depth-' + depth).tabIndex = d.depth === depth ? 0 : -1; }
    STACK_KEYS.forEach(([id]) => { $('stack-' + id).setAttribute('aria-checked', String(d.stackKey === id)); $('stack-' + id).tabIndex = d.stackKey === id ? 0 : -1; });
    updateStackControls();
    Object.assign($('panel-disc').dataset, { part: d.part || '', depth: d.depth, stackKey: d.stackKey, withdrawn: d.withdrawn, swingL: angles.L, swingR: angles.R });
  }
  function bindDiscTab() {
    DISC_VIEWS.forEach(([id]) => on('disc-view-' + id, 'click', () => tweenTo('q', DV.PRESETS[id])));
    on('disc-view-reset', 'click', () => tweenTo('q', DV.PRESETS.oblique));
    PART_NAMES.forEach(([id]) => on('part-' + id, 'click', () => {
      state.disc.part = state.disc.part === id ? null : id;
      renderDiscTab();
      if (state.disc.part && $('part-show-'+id).offsetWidth) {
        $('part-'+id).parentElement.scrollIntoView({block:'nearest'});
      }
    }));
    PART_NAMES.forEach(([id])=>on('part-show-'+id,'click',()=>{
      $('disc-solid').focus({preventScroll:true});
      $('part-return').scrollIntoView({block:'start'});
    }));
    on('part-return','click',()=>{
      if(!state.disc.part)return;
      const current=$('part-'+state.disc.part);
      current.focus({preventScroll:true});
      current.scrollIntoView({block:'center'});
    });
    radioKeys(['swing-in', 'swing-out'], id => { state.disc.withdrawn = id === 'swing-out'; renderDiscTab(); });
    radioKeys([0, 1, 2, 3, 4].map(depth => 'depth-' + depth), id => { state.disc.depth = Number(id.slice(6)); renderDiscTab(); });
    radioKeys(STACK_KEYS.map(([id]) => 'stack-' + id), id => {
      const key = id.slice(6);
      if (state.disc.stackKey === key) return;
      finishStackTurn(true);
      state.disc.stackKey = key;
      renderDiscTab();
      showResult($('stack-key-switch'),$('stack-status'));
    });
    on('stack-reset', 'click', () => tweenTo('stackQ', DV.STACK_START));
    on('stack-turn', 'click', () => {
      turnStack();
      showResult($('stack-turn'),$('stack-status'),$('stack-key-switch'));
    });
    bindOrbit('disc-solid', 'q', DV.PRESETS.oblique);
    bindOrbit('disc-stack', 'stackQ', DV.STACK_START);
  }
  function bind() {
    bindDiscTab();
    bindCount();
    bindQuiz();
    for (const fig of document.querySelectorAll('.theory-svg')) D.renderLearning(fig,fig.dataset.example,state.lang);
    bindTool();
    on('language','click',()=>{pause();state.lang=state.lang==='ja'?'en':'ja';save('lang');shell();$('language').focus();});
    on('theme','click',()=>{if(keyDrag){finishKeyDrag();render();}state.theme=state.theme==='light'?'dark':'light';save('theme');document.documentElement.dataset.theme=state.theme;$('theme').textContent=state.theme==='dark'?'☀':'☾';$('theme').setAttribute('aria-label',U(state.theme==='dark'?'ライトモードに切り替える':'ダークモードに切り替える',state.theme==='dark'?'Switch to light mode':'Switch to dark mode'));});
    on('help-open','click',()=>{pause();render();$('help').showModal();$('help-close').focus();});
    on('help-close','click',()=>$('help').close());on('help','close',()=>$('help-open').focus());
    // A press on the dimmed page around the help closes it as well.
    on('help','click',e=>{const box=$('help').getBoundingClientRect();if(e.target===$('help')&&(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom))$('help').close();});
    const tabs=TABS.map(tab=>tab[0]);
    tabs.forEach((tab,i)=>{on('tab-'+tab,'click',()=>switchTab(tab));on('tab-'+tab,'keydown',e=>{let target;if(e.key==='ArrowRight')target=tabs[(i+1)%tabs.length];if(e.key==='ArrowLeft')target=tabs[(i+tabs.length-1)%tabs.length];if(e.key==='Home')target=tabs[0];if(e.key==='End')target=tabs[tabs.length-1];if(target){e.preventDefault();switchTab(target,true);}});});
    // Keys A, B, C are one group: one stop for the Tab key, and the arrow
    // keys move to the next key and choose it.
    radioKeys(Object.keys(presets).map(name=>'key-'+name),id=>selectKey(id.slice(4),presets[id.slice(4)]));
    radioKeys(BAR.map(([id])=>'bar-'+id),id=>setBar(id==='bar-on'));
    for(let i=0;i<C.COUNT;i++){
      on('cut-'+i,'focus',()=>{if(state.playing){pause();render();}});
      on('cut-'+i,'change',e=>{
        const value=String(e.target.value),choice=CUT_CHOICES.find(([v])=>v===value);
        if(!choice||!canMoveKey()){e.target.value=cutValue(C.cutsOf(state.key)[i]);return;}
        const cuts=C.cutsOf(state.key);
        cuts[i]=value==='0'?{side:null,depth:0}:{side:value[0],depth:Number(value[1])};
        selectKey('custom',C.keyFromCuts(cuts));
      });
    }
    on('key-action','click',moveKey);
    on('turn-action','click',turnPlug);
    // One stop for the Tab key; the arrow keys move between the two views.
    radioKeys(VIEWS.map(([id])=>'view-'+id),id=>{state.view=id.slice(5);autoFront=false;if(state.view==='front')state.frontSeen=true;render();});
    on('insertion','input',e=>{if(!canMoveKey()||!keyChosen())return;pause();setKeyInsertion(Number(e.target.value)/1000);render();});
    on('insertion','change',fullInsertion);
    on('reset','click',()=>{resetKey();render();});
    // The speed is not saved.
    on('speed','change',e=>{state.speed=e.target.value;});
    on('key-edit','toggle',e=>{state.open.edit=e.target.open;});
    on('key-slow','toggle',e=>{state.open.slow=e.target.open;});
    on('key-legend','toggle',e=>{state.open.legend=e.target.open;});
    bindKeyDiagram();
  }

  // What a key did when it was tried (with the bar fitted).
  function keyResult(key) {
    const wrong=C.sample(key,1).discs.filter(d=>!d.aligned);
    if(!wrong.length)return U('合う鍵','Fits');
    const low=wrong.filter(d=>d.miss==='low').map(d=>d.index-1),high=wrong.filter(d=>d.miss==='high').map(d=>d.index-1);
    if(!high.length)return U(`${discNames(low)}が低い`,`Low at ${low.map(i=>i+1).join(', ')}`);
    if(!low.length)return U(`${discNames(high)}が高い`,`High at ${high.map(i=>i+1).join(', ')}`);
    return U('合わない鍵','Does not fit');
  }
  const stepWord=(k)=>U(`${k}段`,`${k} ${k===1?'step':'steps'}`);
  const contrast=()=>U('ディスクタンブラー錠では、板そのものが外筒の溝に入って回転を止めます。この錠前では、ロッキングバーがその役をします。','In a wafer tumbler lock, the wafers themselves go into the grooves of the housing and stop the plug. In this lock, the locking bar does that job.');
  // Title, body, and an optional "aha" note for the key tab.
  function keyStatus(model) {
    const title=U(`そろった切り欠き：${model.alignedCount}/9枚`,`Cuts lined up: ${model.alignedCount}/9`);
    if(!keyChosen())return {tone:'',title:U('鍵を選んでください','Choose a key'),
      body:U('鍵A・B・Cの3本を試して、合う鍵を探します。まず上の3本から1本選んでください。','Try keys A, B, and C to find the one that fits. First choose one of the three above.'),aha:''};
    if(state.angle===C.TURN){
      if(!state.bar)return {tone:'open',title:U('回りました','The plug has turned'),
        body:model.allAligned?U('バーがないので、内筒を止める部品はありません。ディスクは内筒の中で振れるだけで、外筒には出ていません。','With no bar, nothing stops the plug. The discs only swing inside the plug and never reach the housing.'):
          U('バーがないので、切り欠きがそろっていなくても内筒が回りました。ディスクは内筒の中で振れるだけで、外筒には出ていません。','With no bar, the plug turned even though the cuts are not lined up. The discs only swing inside the plug and never reach the housing.'),
        aha:contrast()};
      return {tone:'open',title:U('開きました','The plug has turned'),
        body:U('この模型で「開く」とは、内筒が90°回ることです。ロッキングバーは切り欠きに入ったまま回ります。扉のかんぬきに動きを伝える部分は省いています（座学04）。','The plug has turned 90°. The locking bar turns with it in the cuts. The model stops here and omits the mechanism that moves the door’s deadbolt (card 04).'),
        aha:U('いまは鍵を抜けません。バーが切り欠きに入っていて、ディスクが振れないからです。','The key cannot come out now. The bar is in the cuts, so the discs cannot swing.')};
    }
    if(state.playing&&TRY.includes(state.phase))return {tone:'warn',title:U('内筒を回そうとしています','Trying to turn the plug'),
      body:U('ロッキングバーが外筒の溝の斜面に押されて内側へ上がりかけますが、切り欠きがそろっていないディスクの下端に当たります。','The slopes of the groove push the locking bar inward, but it meets the lower edge of a disc whose cut is not over it.'),aha:''};
    if(state.angle>0)return {tone:'',title:state.playing?U('内筒が回っています','The plug is turning'):U('内筒を途中で止めました','The plug is stopped partway'),
      body:state.bar?U('回し始めると、ロッキングバーが外筒の溝の斜面に押されて、切り欠きへ上がります。そのあとは、バー・ディスク・鍵が内筒と一緒に回ります。','As the plug starts to turn, the slopes of the groove in the housing push the locking bar inward into the cuts. Then the bar, the discs, and the key turn with the plug.'):
        U('ディスクと鍵は、内筒と一緒に回ります。','The discs and the key turn with the plug.'),aha:''};
    if(state.insertion===0)return {tone:'',title,
      body:state.bar?U('鍵がないとき、9枚のディスクはタンブラーバネに押されて端まで振れ、背が鍵穴の中まで入っています。切り欠きがバーの真上にないので、ロッキングバーは外筒の溝に入ったままで、内筒は回りません。','With no key, the tumbler springs swing all nine discs to their far ends, their backs reaching into the keyway. No cut is over the bar, so the locking bar stays in the groove of the housing and the plug cannot turn.'):
        U('ロッキングバーを外しています。ディスクはタンブラーバネに押されて端まで振れていますが、内筒の中で振れているだけです。','The locking bar is taken out. The tumbler springs swing the discs to their far ends, but they only swing inside the plug.'),
      aha:state.bar?U('ディスクは外筒には出ません。内筒を止めているのはロッキングバーです。','The discs never reach the housing. What stops the plug is the locking bar.'):
        U('鍵を奥まで入れると、どの鍵でも内筒を回せます。','With any key all the way in, the plug can turn.')};
    if(state.insertion<1)return {tone:'',title,
      body:U('鍵の縁に沿って、ディスクが左右に振れています。切り欠きもバーの真上を行き来します。','The discs swing left and right along the edges of the key. Their cuts move back and forth over the bar.'),
      aha:U('青のディスクは鍵の左の縁を、橙のディスクは右の縁を読みます。','The blue discs read the left edge of the key, and the orange discs the right edge.')};
    if(model.allAligned){
      if(state.phase==='ready'){
        const rest=['A','C'].filter(name=>!state.tried[name]);
        return {tone:'',title,body:U('元の位置に戻りました。鍵を抜けます。','The plug is back where it started. You can pull the key out.'),
          aha:!rest.length?(state.bar?U('3本とも試しました。「ロッキングバー：なし」にして、鍵Aや鍵Cでも回してみてください。','You have tried all three keys. Switch the locking bar to “Without” and turn the plug with key A or C.'):U('「自分で鍵を作る」で、刻みを変えて確かめられます。','Under “Make your own key,” you can change the cuts and check.')):
            U(`次は${rest.map(name=>'鍵'+name).join('と')}を試してください。どのディスクがバーを支えるでしょうか。`,`Try ${rest.map(name=>'key '+name).join(' and ')} next. Which disc will hold up the bar?`)};
      }
      if(!state.bar)return {tone:'',title,
        body:U('9枚とも切り欠きがそろっています。いまはバーがないので、そろっていなくても内筒を回せます。','All nine cuts are lined up. With no bar, the plug would turn even if they were not.'),
        aha:U('「ロッキングバー：なし」のまま、鍵Aや鍵Cでも回してみてください。','Keep the bar out and try turning the plug with key A or C.')};
      return {tone:'',title,
        body:U('9枚とも、切り欠きがバーの真上に一列にそろいました。内筒を回すと、ロッキングバーが切り欠きに入って、内筒が回ります。','All nine cuts are in one line right over the bar. As you start turning the key, the bar slides up into the cuts, freeing the plug.'),
        aha:U('切り欠きが1枚でもずれていると、バーは切り欠きに入れません。','One misaligned cut can block the entire bar.')};
    }
    const wrong=model.discs.filter(d=>!d.aligned);
    if(!state.bar)return {tone:'',title,
      body:U(`${discNames(wrong.map(d=>d.index-1))}の切り欠きがずれていますが、バーがないので内筒を回せます。`,`The ${wrong.length>1?'cuts':'cut'} of ${discNames(wrong.map(d=>d.index-1))} ${wrong.length>1?'are':'is'} off, but with no bar the plug can turn.`),
      aha:contrast()};
    if(state.stopped){
      const held=discNames(state.stopped.discs.map(n=>n-1));
      return {tone:'warn',title,
        body:U(`${held}のディスクの下端がロッキングバーを受け止めたので、バーは切り欠きに入れず、内筒は少し回ったところで止まりました。`,`The lower edge of ${held} blocked the bar from entering the cuts. The plug stopped after a slight turn.`),
        aha:U('バーが切り欠きに入るには、9枚の切り欠きがそろっている必要があります。','The bar can only enter the cuts when all nine line up.')};
    }
    const count=model.alignedCount;
    const still=count>1?U(`ほかの${count}枚がそろっていても、内筒は回りません。`,`The plug cannot turn, even with the other ${['','one','two','three','four','five','six','seven','eight'][count]} lined up.`):U('内筒は回りません。','The plug cannot turn.');
    let body,aha;
    if(wrong.length===1){
      const d=wrong[0],n=d.index,k=Math.round(Math.abs(d.offset));
      body=d.miss==='low'?U(`${n}番の鍵山が低く、ディスクを押し足りません。切り欠きがバーの真上から${stepWord(k)}ずれているので、ロッキングバーは入れず、${still}`,`Cut ${n} is too low and does not push the disc far enough. The disc is ${stepWord(k)} out of line, blocking the bar. ${still}`):
        U(`${n}番の鍵山が高く、ディスクを押しすぎています。切り欠きがバーの真上から${stepWord(k)}ずれているので、ロッキングバーは入れず、${still}`,`Cut ${n} is too high and pushes the disc too far. The disc is ${stepWord(k)} out of line, blocking the bar. ${still}`);
      if(state.preset==='A'||state.preset==='C'){
        aha=d.miss==='low'?
          U('鍵Bより刻みが深いと、鍵山は低くなります。','A deeper cut than on key B leaves a lower ridge.') :
          U('鍵Bより刻みが浅いと、鍵山は高くなります。','A shallower cut than on key B leaves a higher ridge.');
      } else aha=d.miss==='low'?U(`${n}番のディスクは、あと${stepWord(k)}押すとそろいます。`,`Disc ${n} lines up if it is pushed ${stepWord(k)} further.`):
        U('押しすぎても、切り欠きはバーの真上からずれます。','Pushed too far, the cut also moves away from over the bar.');
    }else{
      body=U(`${discNames(wrong.map(d=>d.index-1))}の切り欠きがバーの真上からずれています。ロッキングバーは入れず、${still}`,`The cuts on ${discNames(wrong.map(d=>d.index-1))} are out of line and block the bar. ${still}`);
      aha=U('鍵山が低くても高くても、切り欠きがずれてバーは入れません。','If the key pushes too little or too far, the disc blocks the bar.');
    }
    return {tone:'warn',title,body,aha};
  }
  function render() {
    const model=sampled(), turning=state.angle>0, keyMovable=canMoveKey();
    const draw={key:state.key,insertion:state.insertion,angle:state.angle,selected:state.selected,lang:state.lang,bar:state.bar,keyInteractive:keyMovable&&keyChosen(),
      crop:!wide.matches,tight:narrow.matches,markSelected:wide.matches||state.frontSeen,showBlockers:state.insertion===1,markCuts:state.preset==='A'||state.preset==='C',hint:state.insertion===0&&keyMovable&&keyChosen()&&!state.playing,hideTurnNote:!wide.matches};
    const panel=$('panel-key');
    Object.assign(panel.dataset,{insertion:state.insertion,angle:state.angle,phase:state.phase,playing:state.playing,aligned:model.alignedCount,bar:state.bar?'on':'off',preset:state.preset||'',selected:state.selected+1});
    TABS.forEach(([tab])=>{$('panel-'+tab).hidden=tab!==state.tab;$('tab-'+tab).setAttribute('aria-selected',state.tab===tab);$('tab-'+tab).tabIndex=state.tab===tab?0:-1;});
    // Keys A, B, C: one is chosen (none for a key made by hand, and then
    // the first one takes the Tab key).
    for(const name of Object.keys(presets)){
      $('key-'+name).setAttribute('aria-checked',String(state.preset===name));$('key-'+name).disabled=!keyMovable;
      $('key-'+name).tabIndex=state.preset===name||((state.preset==='custom'||state.preset===null)&&name==='A')?0:-1;
      setText('key-result-'+name,state.tried[name]?keyResult(presets[name]):U('まだ試して​いません','Not tried yet'));
      $('key-'+name).dataset.tried=state.tried[name];
    }
    if(!iconsDrawn){iconsDrawn=true;for(const name of Object.keys(presets))D.renderKey($('key-shape-'+name),presets[name],'',true);}
    $('key-custom').hidden=state.preset!=='custom';setText('key-custom',state.preset==='custom'?U('作った鍵','Your key'):'');
    const shape=state.key.left.join()+'/'+state.key.right.join();
    if(previewKey!==shape){previewKey=shape;D.renderKey($('key-edit-shape'),state.key,U('いまの鍵の形','The shape of the key now'),false,state.lang);
}
    C.cutsOf(state.key).forEach((cut,i)=>{$('cut-'+i).value=cutValue(cut);$('cut-'+i).disabled=!keyMovable;});
    BAR.forEach(([id])=>{const chosen=(id==='on')===state.bar;$('bar-'+id).setAttribute('aria-checked',String(chosen));$('bar-'+id).tabIndex=chosen?0:-1;$('bar-'+id).disabled=!keyMovable;});
    $('insertion').value=Math.round(state.insertion*1000);$('insertion').disabled=!keyMovable||!keyChosen();
    $('insertion-value').textContent=Math.round(state.insertion*100)+'%';
    $('speed').value=state.speed;
    const status=keyStatus(model);
    // While the key or the plug is moving the text changes many times; it is
    // read aloud once, when the movement has stopped.
    $('key-status').setAttribute('aria-live',state.playing||keyDrag?'off':'polite');
    setText('alignment',status.title);setText('reason',status.body);setText('aha-text',status.aha);$('aha').hidden=!status.aha;
    $('key-status').classList.toggle('warn',status.tone==='warn');$('key-status').classList.toggle('open',status.tone==='open');
    // Two buttons carry the whole sequence. While something moves, the button
    // that started it becomes "Stop"; the next step is the filled button.
    const moving=state.playing&&['insert','withdraw'].includes(state.phase),rotating=state.playing&&['rotate','return'].includes(state.phase),trying=state.playing&&TRY.includes(state.phase);
    const turnBack=state.angle===C.TURN||(turning&&state.phase==='return');
    setText('key-action',moving?U('止める','Stop'):keyDirection()==='withdraw'?U('鍵を抜く','Pull key out'):U('鍵を入れる','Insert key'));
    $('key-action').disabled=!keyMovable;
    // Before a key is chosen the button stays focusable and says why under it.
    $('key-action').setAttribute('aria-disabled',String(!keyMovable || !keyChosen()));
    setText('turn-action',rotating?U('止める','Stop'):trying?U('内筒を回す','Turn the plug'):turnBack?U('元に戻す','Turn back'):U('内筒を回す','Turn the plug'));
    // The button stays focusable while it cannot be used, so the reason
    // under it is read together with its name.
    const turnLocked=(!model.canTurn&&!canTry(model))||moving||trying;
    $('turn-action').setAttribute('aria-disabled',String(turnLocked));$('turn-action').dataset.locked=turnLocked;
    const turnNext=turning||rotating||(model.canTurn&&state.phase!=='ready');
    $('turn-action').classList.toggle('primary',turnNext);$('key-action').classList.toggle('primary',!turnNext);
    setText('key-why',!keyChosen()?U('まず鍵A・B・Cから1本選んでください。','First choose key A, B, or C.'):trying?U('合わない鍵で回そうとしています。','Trying to turn with a key that does not fit.'):!keyMovable?(turnBack||state.angle===0?U('元に戻すと、鍵を抜けます。','Turn the plug back to pull the key out.'):U('最後まで回してから元に戻すと、鍵を抜けます。','Finish turning, then turn back to pull the key out.')):state.insertion<1?U('鍵を奥まで入れると回せます。','Insert the key all the way to turn the plug.'):!model.canTurn?U('切り欠きがそろっていません。押すと、内筒がどこで止まるかを見られます。','The cuts are not lined up. Press to see where the plug stops.'):'');
    $('stage').dataset.view=state.view;
    $('fixed-view').hidden=!turning || wide.matches || state.view!=='stack';
    VIEWS.forEach(([id])=>{$('view-'+id).setAttribute('aria-checked',String(state.view===id));$('view-'+id).tabIndex=state.view===id?0:-1;});
    $('stack').classList.toggle('is-dragging',!!keyDrag);$('stack').dataset.keyInteractive=keyMovable;
    if(state.tab==='tool')renderTool();
    if(state.tab==='disc')renderDiscTab();
    if(state.tab==='key'){
      // Number circles are rebuilt on each draw; keep keyboard focus on them.
      const active=document.activeElement,focused=$('stack').contains(active)?active.closest('[data-disc-select]'):null;
      D.renderStack($('stack'),draw);D.renderFront($('front'),draw);
      if(focused&&(wide.matches||state.view==='stack'))$('stack').querySelector(`[data-disc-select="${focused.dataset.discSelect}"]`).focus({preventScroll:true});
    }
  }

  document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();render();}});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&keyDrag){event.preventDefault();finishKeyDrag();render();}});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && damageDrag){ event.preventDefault(); endDamageDrag(); }
    if(event.key==='Escape' && (turnDrag || turnFrame)) { event.preventDefault(); cancelTurn(); }
    if(event.key==='Escape' && toolDrag) { event.preventDefault(); cancelToolDrag(); }
    if(event.key==='Escape' && demo?.playing) { event.preventDefault(); pauseDemo(); }
  });
  window.addEventListener('resize',cancelToolDrag);
  window.addEventListener('resize',cancelTurn);
  window.addEventListener('blur',cancelTurn);
  window.addEventListener('blur',pauseDemo);
  window.addEventListener('resize',()=>endDamageDrag());
  window.addEventListener('blur',()=>endDamageDrag());
  window.addEventListener('blur',()=>{cancelToolDrag();if(keyDrag){finishKeyDrag();render();}});
  reducedMotion.addEventListener('change',()=>{
    if (state.playing || stackMotion || toolMotion || turnFrame || demo) {
      pause();
      if (reducedMotion.matches && demo) {
        demo.gesture=null;
        finishToolTurn();
      }
      render();
    }
  });
  // Switching between narrow and wide layouts redraws the windows of the drawings.
  for(const media of [wide,narrow,compactStack])media.addEventListener('change',()=>{finishKeyDrag();render();});
  shell();
})();
