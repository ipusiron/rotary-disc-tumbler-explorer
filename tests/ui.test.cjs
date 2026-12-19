'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

// app.js reads elements by id without null checks, so an id that is missing
// from the template stops the whole page. This runs the real script against
// a stand-in document, records every id it asks for, and compares that list
// with the ids in the markup it produced.
function standIn(extra) {
  const target = function () {};
  const node = new Proxy(target, {
    get(_, key) {
      if (extra && key in extra) return extra[key];
      if (key === Symbol.toPrimitive) return () => '';
      if (key === Symbol.iterator) return undefined;
      return node;
    },
    set(_, key, value) { if (extra && key in extra) extra[key] = value; return true; },
    apply() { return node; },
    construct() { return node; }
  });
  return node;
}

function boot(lang, options = {}) {
  const requested = new Set();
  const listeners = new Map();
  const saved = {};
  let markup = '';
  const element = id => {
    const own = {
      addEventListener(type, handler) { listeners.set(id + ':' + type, handler); },
      contains() { return false; },
      get innerHTML() { return id === 'app' ? markup : ''; },
      set innerHTML(value) { if (id === 'app') markup = String(value); },
      textContent: '', dataset: {}, hidden: false, disabled: false, value: '', tabIndex: -1, checked: false
    };
    if (options.onScroll) own.scrollIntoView = () => options.onScroll(id);
    if (options.rect) { own.id=id; own.getBoundingClientRect=()=>options.rect(id); }
    if (id==='tool-stack' && options.toolScale) own.getScreenCTM=()=>({a:options.toolScale});
    // The key drag reads the pointer in the units of the drawing (here 1:1).
    if (id==='stack' && options.keyStage) own.getScreenCTM=()=>({inverse(){return {};}});
    return standIn(own);
  };
  const elements = new Map();
  const document = standIn({
    getElementById(id) {
      requested.add(id);
      if (!elements.has(id)) elements.set(id, element(id));
      return elements.get(id);
    },
    querySelector(selector) { return options.rect ? options.rect(selector) : standIn(); },
    querySelectorAll() { return []; },
    addEventListener() {},
    hidden: false
  });
  const context = {
    document, URLSearchParams,
    location: { search: '?lang=' + lang },
    localStorage: { getItem() { return null; }, setItem(key, value) { saved[key] = value; } },
    // With reduce, movements jump straight to where they end.
    matchMedia(query) {
      if (options.motion && query.includes('reduced-motion')) return options.motion;
      return { matches: (Boolean(options.reduce) && query.includes('reduced-motion')) || (Boolean(options.wide) && query.includes('min-width: 1024px')), addEventListener() {} };
    },
    requestAnimationFrame(cb) { return options.frames ? options.frames.push(cb) : 0; },
    cancelAnimationFrame(id) { if (options.frames && id) options.frames[id - 1] = null; },
    setTimeout() { return 0; },
    addEventListener() {}, scrollTo() {}, scrollY: 0,
    DOMPoint: options.keyStage ? class { constructor(x,y){this.x=x;this.y=y;} matrixTransform(){return this;} } : standIn()
  };
  context.window = context;
  vm.createContext(context);
  for (const name of ['core.js', 'content.js', 'diagrams.js']) vm.runInContext(read(name), context, { filename: name });
  // Drawing is not under test here; the drawing functions only need to exist.
  const drawn = [];
  context.RotaryDiagrams = {
    STACK: context.RotaryDiagrams.STACK, TOOL_SIDE_SCALE: context.RotaryDiagrams.TOOL_SIDE_SCALE,
    renderToolFace() {}, renderKit() {}, renderCountEdge() {}, renderGatePair() {}, renderGateDepths() {},
    renderGroupDisc(svg,group,depth,lang) { svg.dataset.example={group:Array.from(group),depth,lang}; },
    renderStack(svg, state) { drawn.push(state); }, renderFront() {}, renderKey() {},
    renderCuts() {}, renderGrooveProfile() {}, renderForce() {}, renderForceSide() {}, renderDamage() {}, TURN_TRAVEL:context.RotaryDiagrams.TURN_TRAVEL,
    damageTravel:context.RotaryDiagrams.damageTravel,
    renderTurnDemo(side,front,scene) { drawn.push(scene); }
  };
  // The drawings of the disc tab: the real geometry, with the drawing
  // functions only recording what they are given.
  vm.runInContext(read('disc-views.js'), context, { filename: 'disc-views.js' });
  const discDrawn = [];
  const record = name => (svg, state) => { discDrawn.push({ name, state: JSON.parse(JSON.stringify(state)) }); };
  context.RotaryDiscViews = Object.assign({}, context.RotaryDiscViews, { renderDisc: record('disc'), renderStack: record('stack'), renderParts: record('parts'), renderSwing: record('swing') });
  vm.runInContext(read('app.js'), context, { filename: 'app.js' });
  return { viewport:context, requested, listeners, elements, saved, markup: () => markup, drawn, discDrawn, views: context.RotaryDiscViews };
}

const idsIn = markup => [...markup.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
const click = (page, id) => page.listeners.get(id + ':click')({ target: { closest() { return null; } } });
const text = (page, id) => page.elements.get(id).textContent;
const data = (page) => page.elements.get('panel-key').dataset;
const insert = page => { page.listeners.get('insertion:input')({ target: { value: '1000' } }); };
const keyPanel = markup => markup.slice(markup.indexOf('<section id="panel-key"'), markup.indexOf('<section id="panel-tool"'));
// Controls inside <details> are folded away: a fold counts once when it
// holds controls; one with only text is not counted. A radio group is one
// stop for the Tab key and counts once.
const shownControls = panel => {
  const controls = /<(button|input|select)\b/;
  const shown = panel.replace(/<details[\s\S]*?<\/details>/g, match => controls.test(match.slice(match.indexOf('</summary>'))) ? match.slice(match.indexOf('<summary'), match.indexOf('</summary>')) : '')
    .replace(/<div\b[^>]*role="radiogroup"[^>]*>[\s\S]*?<\/div>/g, '<button>');
  return (shown.match(/<(button|input|select|summary)\b/g) || []).length;
};

for (const lang of ['ja', 'en']) {
  test('every element id used by app.js exists in the ' + lang + ' template', () => {
    const page = boot(lang, { reduce: true });
    for (const tab of ['tool', 'count', 'learn', 'quiz', 'disc']) click(page, 'tab-' + tab);
    for (const id of ['disc-view-front', 'disc-view-side', 'disc-view-oblique', 'disc-view-reset', 'part-cut', 'part-cut', 'part-spring', 'part-spring', 'depth-4', 'stack-wrong', 'stack-turn', 'stack-turn', 'stack-fit', 'stack-reset']) click(page, id);
    click(page, 'tab-key');
    for (const name of ['A', 'B', 'C']) { click(page, 'key-' + name); insert(page); click(page, 'turn-action'); }
    click(page, 'bar-off'); click(page, 'bar-on'); click(page, 'view-front'); click(page, 'view-stack');
    const ids = new Set(idsIn(page.markup()));
    for (const id of page.requested) if (id !== 'app') assert.ok(ids.has(id), 'missing id ' + id);
    // No id appears twice.
    assert.equal(idsIn(page.markup()).length, ids.size);
  });

  test('the key tab shows at most ten controls (' + lang + ')', () => {
    const page = boot(lang);
    // Keys, the bar, the views, insert, turn, two folds with controls. The
    // key and the numbered circles in the drawing make two more.
    assert.equal(shownControls(keyPanel(page.markup())) + 2, 9);
  });

  test('three groove examples precede the simulator in step 4 ('+lang+')',()=>{
    const page=boot(lang);
    const html=page.markup();
    const pick=html.slice(html.indexOf('<div id="pick-lesson"'),html.indexOf('<div id="force-panel"'));
    assert.deepEqual([...pick.matchAll(/<h2[^>]*><span>(\d)<\/span>/g)].map(m=>m[1]),['1','2','3','4']);
    const section=pick.slice(pick.indexOf('id="groove-heading"'),pick.indexOf('<div id="pick-panel"'));
    assert.deepEqual([...section.matchAll(/id="groove-example-(\w+)"/g)].map(m=>m[1]),['none','all','trap']);
    assert.match(section,lang==='ja'?/トラップタンブラー/:/trap tumbler/);
    assert.ok(pick.includes('<span>4</span>'+(lang==='ja'?'シミュレーターで試そう':'Try the simulator')));
    click(page,'tab-tool');
    click(page,'tool-groove-trap');
    assert.match(text(page,'tool-intro'),lang==='ja'?/半切り欠き/:/half cuts/);
    click(page,'tool-groove-none');
    assert.doesNotMatch(text(page,'tool-intro'),/半切り欠き|half cuts/);
  });

  test('the tool tab offers two modes (' + lang + ')', () => {
    const markup = boot(lang).markup();
    assert.doesNotMatch(markup, /panel-compare|tab-compare/);
    const panel = markup.slice(markup.indexOf('<section id="panel-tool"'), markup.indexOf('<section id="panel-count"'));
    const lesson = panel.slice(panel.indexOf('<div id="pick-lesson"'), panel.indexOf('<div id="pick-panel"'));
    const pick = panel.slice(panel.indexOf('<div id="pick-panel"'), panel.indexOf('<div id="force-panel"'));
    assert.ok(lesson.indexOf('kit-heading') >= 0 && lesson.indexOf('kit-heading') < lesson.indexOf('approach-heading'));
    assert.match(lesson,/id="wrench-toggle" aria-pressed="true" aria-controls="tool-face tool-front"/);
    assert.equal(shownControls(lesson),1); // standalone illustration before the exercise
    const positions=['tool-steps','tool-status','tool-body','tool-why','tool-controls','tool-stage']
      .map(id=>pick.indexOf(`id="${id}"`));
    assert.ok(positions.every((pos,i)=>pos>=0 && (!i || pos>positions[i-1])));
    assert.match(pick, /tool-tension/);
    assert.match(panel, /force-kind/);
    const options=panel.slice(0,panel.indexOf('<div id="pick-panel"'));
    assert.equal(shownControls(options),3); // mode + either wrench display or attachment
    const shared=2;
    const stack=2; // numbered discs and drag
    const noMenu=pick.replace(/<select id="tool-disc"[^]*?<\/select>/,'');
    const noViews=pick.replace(/<div [^>]*id="tool-view"[^]*?<\/div>/,'');
    assert.ok(shared+shownControls(noMenu)+stack<=10); // phone, stack
    assert.ok(shared+shownControls(pick)<=10); // phone, front
    assert.ok(shared+shownControls(noViews)+stack<=10); // both views
    assert.ok(shared+shownControls(panel.slice(panel.indexOf('<div id="force-panel"')))<=10);
    const learn = markup.slice(markup.indexOf('<section id="panel-learn"'),markup.indexOf('<section id="panel-quiz"'));
    assert.equal((learn.match(/class="card theory-card"/g)||[]).length,18);
    assert.ok(shownControls(learn) <= 10);
    const quiz = markup.slice(markup.indexOf('<section id="panel-quiz"'),markup.indexOf('</main>'));
    const active = quiz.replace(/<fieldset[^>]* hidden>[\s\S]*?<\/fieldset>/g,'');
    assert.equal((active.match(/class="quiz-option"/g)||[]).length,3);
    assert.ok(shownControls(active) <= 10);
    assert.doesNotMatch(quiz,/準備中|in preparation/);
  });
}

test('a part keeps its highlight on the trip to the solid model and back', () => {
  for (const lang of ['ja','en']) {
    const page = boot(lang);
    click(page,'tab-disc');
    const hidden = id => page.elements.get(id).hidden;
    assert.equal(hidden('part-return'),true);
    for (const id of ['cut','mouth','push','head','spring','relief']) {
      click(page,'part-'+id);
      assert.equal(hidden('part-show-'+id),false);
      assert.equal(hidden('part-return'),false);
      click(page,'part-show-'+id);
      click(page,'part-return');
      assert.equal(lastDrawn(page,'disc').highlight,id);
      assert.equal(lastDrawn(page,'parts').highlight,id);
      click(page,'part-'+id);
      assert.equal(hidden('part-show-'+id),true);
      assert.equal(hidden('part-return'),true);
    }
  }
});

test('the open tool settings follow language changes, including a later close', () => {
  const page = boot('ja');
  click(page,'tab-tool');
  for (const open of [true,false]) {
    page.listeners.get('tool-settings:toggle')({target:{open}});
    click(page,'language');
    assert.equal(page.markup().includes('<details id="tool-settings" open>'),open);
  }
});

test('the plug stops before the bolt mechanism and the key cannot move until the plug returns', () => {
  for (const lang of ['ja','en']) {
    const page = boot(lang,{reduce:true});
    click(page,'tab-key');
    click(page,'key-B'); insert(page); click(page,'turn-action');
    assert.equal(page.elements.get('key-action').disabled,true);
    assert.match(text(page,'reason'),/かんぬき.*04|deadbolt.*04/);
    click(page,'turn-action');
    assert.equal(page.elements.get('key-action').disabled,false);
  }
});

test('the count explains design choices, empty slots and the comparison with a published figure', () => {
  for (const lang of ['ja','en']) {
    const page = boot(lang);
    click(page,'tab-count');
    assert.match(page.markup(),/組み上げた錠|assembled lock/);
    assert.match(page.markup(),/空の部屋の位置を固定|positions of the empty slots fixed/);
    assert.match(page.markup(),/座学15|card 15/);
  }
});

test('no key is chosen at first; the buttons say why nothing moves', () => {
  const page = boot('ja');
  assert.equal(text(page, 'alignment'), '鍵を選んでください');
  assert.equal(text(page, 'key-why'), 'まず鍵A・B・Cから1本選んでください。');
  for (const name of ['A', 'B', 'C']) assert.equal(text(page, 'key-result-' + name), 'まだ試して​いません');
});

test('key B: 9/9 cuts, the plug turns 90°, and the bar is in the cuts', () => {
  const page = boot('ja', { reduce: true });
  click(page, 'key-B'); insert(page);
  assert.equal(text(page, 'alignment'), 'そろった切り欠き：9/9枚');
  assert.match(text(page, 'reason'), /9枚とも、切り欠きがバーの真上に一列にそろいました。/);
  assert.equal(text(page, 'key-result-B'), '合う鍵');
  click(page, 'turn-action');
  assert.equal(data(page).angle, 90);
  assert.equal(text(page, 'alignment'), '開きました');
  assert.match(text(page, 'reason'), /ロッキングバーは切り欠きに入ったまま/);
  // Turned back: the key can come out again.
  click(page, 'turn-action');
  assert.equal(data(page).angle, 0);
  assert.equal(text(page, 'reason'), '元の位置に戻りました。鍵を抜けます。');
});

test('keys A and C stop at 8/9 with the bar, and say which way disc 5 is off', () => {
  const page = boot('ja', { reduce: true });
  click(page, 'key-A'); insert(page);
  assert.equal(text(page, 'alignment'), 'そろった切り欠き：8/9枚');
  assert.match(text(page, 'reason'), /^5番の鍵山が低く、ディスクを押し足りません。切り欠きがバーの真上から1段ずれているので、ロッキングバーは入れず、ほかの8枚がそろっていても、内筒は回りません。$/);
  assert.equal(text(page, 'key-result-A'), '5番が低い');
  assert.equal(text(page, 'key-why'), '切り欠きがそろっていません。押すと、内筒がどこで止まるかを見られます。');
  // The plug turns a little, stops where the bar meets the lower edge of disc 5, and comes back.
  click(page, 'turn-action');
  assert.equal(data(page).angle, 0);
  assert.equal(data(page).phase, 'inserted');
  assert.equal(text(page, 'reason'), '5番のディスクの下端がロッキングバーを受け止めたので、バーは切り欠きに入れず、内筒は少し回ったところで止まりました。');
  assert.equal(text(page, 'aha-text'), 'バーが切り欠きに入るには、9枚の切り欠きがそろっている必要があります。');
  assert.equal(text(page, 'turn-action'), '内筒を回す');
  // Moving the key clears it.
  page.listeners.get('insertion:input')({ target: { value: '900' } });
  assert.doesNotMatch(text(page, 'reason'), /受け止めた/);
  click(page, 'key-C'); insert(page);
  assert.match(text(page, 'reason'), /^5番の鍵山が高く、ディスクを押しすぎています。/);
  assert.equal(text(page, 'key-result-C'), '5番が高い');
});

test('without the bar, key A turns the plug and the text explains why', () => {
  for (const lang of ['ja', 'en']) {
    const page = boot(lang, { reduce: true });
    click(page, 'bar-off');
    assert.equal(data(page).bar, 'off');
    click(page, 'key-A'); insert(page);
    assert.equal(text(page, 'key-why'), '');
    click(page, 'turn-action');
    assert.equal(data(page).angle, 90);
    if (lang === 'ja') {
      assert.equal(text(page, 'reason'), 'バーがないので、切り欠きがそろっていなくても内筒が回りました。ディスクは内筒の中で振れるだけで、外筒には出ていません。');
      assert.equal(text(page, 'aha-text'), 'ディスクタンブラー錠では、板そのものが外筒の溝に入って回転を止めます。この錠前では、ロッキングバーがその役をします。');
    } else {
      assert.match(text(page, 'reason'), /With no bar, the plug turned even though the cuts are not lined up\./);
    }
    // The bar cannot be put back while the plug is turned.
    click(page, 'bar-on');
    assert.equal(data(page).bar, 'off');
  }
});

test('a key made by hand: 0 has no side, and a change takes the key out of the lock', () => {
  const page = boot('ja', { reduce: true });
  click(page, 'key-B'); insert(page);
  page.listeners.get('cut-4:change')({ target: { value: 'L4' } });
  assert.equal(data(page).preset, 'custom');
  assert.equal(data(page).insertion, 0);
  insert(page);
  assert.equal(text(page, 'alignment'), 'そろった切り欠き：8/9枚');
  page.listeners.get('cut-4:change')({ target: { value: 'L3' } });
  insert(page);
  assert.equal(text(page, 'alignment'), 'そろった切り欠き：9/9枚');
  // A value that is not one of the choices changes nothing.
  page.listeners.get('cut-4:change')({ target: { value: 'L9' } });
  assert.equal(data(page).insertion, 1);
  // Each place offers 0, left 1 to 4, and right 1 to 4.
  const select = page.markup().match(/<select id="cut-0">([\s\S]*?)<\/select>/)[1];
  assert.deepEqual([...select.matchAll(/value="([^"]+)">([^<]+)</g)].map(m => m[2]), ['0', '左1', '左2', '左3', '左4', '右1', '右2', '右3', '右4']);
});

test('narrow screens switch between the stacked views and the front view', () => {
  const page = boot('ja', { reduce: true });
  const markup = page.markup();
  assert.match(markup, /<button type="button" role="radio" id="view-stack"[^>]*>真横とバー側<\/button>/);
  assert.match(markup, /<button type="button" role="radio" id="view-front"[^>]*>正面から<\/button>/);
  assert.match(markup, /<svg id="stack" class="stage-stack"/);
  assert.doesNotMatch(markup, /key-mini/);
  assert.equal(page.elements.get('stage').dataset.view, 'stack');
  click(page, 'view-front');
  assert.equal(page.elements.get('stage').dataset.view, 'front');
  // Turning on a narrow screen shows the front view, and turning back the stacked views.
  click(page, 'view-stack');
  click(page, 'key-B'); insert(page); click(page, 'turn-action');
  assert.equal(page.elements.get('stage').dataset.view, 'front');
  click(page, 'turn-action');
  assert.equal(page.elements.get('stage').dataset.view, 'stack');
});

test('a click on a disc column selects that disc; a drag on the key does not', () => {
  const page = boot('ja', { reduce: true });
  click(page, 'key-B');
  const column = { dataset: { discSelect: '2' } };
  const onColumn = { closest(sel) { return sel === '[data-disc-select]' ? column : null; } };
  page.listeners.get('stack:click')({ target: onColumn });
  assert.equal(data(page).selected, 3);
  page.listeners.get('stack:keydown')({ target: onColumn, key: 'Enter', preventDefault() {} });
  assert.equal(data(page).selected, 3);
  // Keyboard on the key: the arrow keys move it.
  const onKey = { closest(sel) { return sel === '[data-key-drag]' ? {} : null; } };
  page.listeners.get('stack:keydown')({ target: onKey, key: 'End', preventDefault() {} });
  assert.equal(data(page).insertion, 1);
});

test('no text says that only one key fits', () => {
  const sources = read('app.js') + read('content.js') + read('README.md') + read('README.en.md');
  assert.doesNotMatch(sources, /1本だけ|only one (key|of them) fits|the only key/i);
});

test('the drawing gets the bar, the chosen disc, and the cuts to mark', () => {
  const page = boot('ja', { reduce: true });
  click(page, 'tab-key'); click(page, 'key-A'); insert(page);
  const last = page.drawn[page.drawn.length - 1];
  assert.equal(last.bar, true);
  assert.equal(last.selected, 4);
  assert.equal(last.markCuts, true);
  assert.equal(last.showBlockers, true);
  click(page, 'bar-off');
  assert.equal(page.drawn[page.drawn.length - 1].bar, false);
});

test('only the language and the theme are saved', () => {
  const page = boot('ja', { reduce: true });
  click(page, 'key-B'); insert(page); click(page, 'bar-off');
  click(page, 'theme');
  assert.deepEqual(Object.keys(page.saved), ['rotary-disc-theme']);
  click(page, 'language');
  assert.deepEqual(Object.keys(page.saved).sort(), ['rotary-disc-lang', 'rotary-disc-theme']);
});

test('Japanese text keeps the writing rules: no space between Japanese and ASCII, no words to avoid', () => {
  const sources = read('app.js') + read('content.js') + read('diagrams.js') + read('disc-views.js');
  const japanese = [...sources.matchAll(/'([^'\n]*[ぁ-んァ-ヶ一-龠][^'\n]*)'/g)].map(m => m[1]);
  assert.ok(japanese.length > 50);
  for (const s of japanese) {
    assert.doesNotMatch(s, /[ぁ-んァ-ヶ一-龠ー、。][ ][A-Za-z0-9]|[A-Za-z0-9][ ][ぁ-んァ-ヶ一-龠]/, s);
    assert.doesNotMatch(s, /効く|走る|照合|突き合わせ|断定|構図|落とし穴|潰す|向き|おすすめ/, s);
  }
});

test('the English page has no Japanese characters', () => {
  const markup = boot('en').markup();
  assert.doesNotMatch(markup, /[ぁ-んァ-ヶ一-龠]/);
});

test('a range of numbers (1〜4) is never broken after the wave dash: wrapped in nowrap in the template, written in words in the help', () => {
  // In the template every range is inside a nowrap span.
  const app = read('app.js');
  const spans = app.match(/<span class="nowrap">[^<]*<\/span>/g) || [];
  assert.ok(spans.length >= 3);
  for (const span of spans) assert.match(span, /[0-9]〜[0-9]|[0-9]番〜[0-9]/);
  assert.doesNotMatch(app.replace(/<span class="nowrap">[^<]*<\/span>/g, ''), /[0-9０-９]〜/);
  // The help is escaped text, so it says a range in words.
  assert.doesNotMatch(read('content.js'), /[0-9０-９]〜/);
  // The page carries the rule.
  assert.match(read('style.css'), /\.nowrap\{white-space:nowrap\}/);
  for (const lang of ['ja', 'en']) {
    const markup = boot(lang).markup();
    for (const span of markup.match(/<span class="nowrap">[^<]*<\/span>/g) || []) assert.match(span, /〜/);
  }
});

test('the legend and the help name the parts of the real structure: spacers, the backup pin, the tumbler spring, the pivot rod', () => {
  const markup = boot('ja').markup();
  const legend = markup.slice(markup.indexOf('<details id="key-legend"'), markup.indexOf('<details id="key-slow"'));
  for (const word of ['仕切板', 'バックアップピン', 'タンブラーバネ', '回転軸の棒', 'バーの側から見た図', '内筒の下']) assert.match(legend, new RegExp(word), word);
  assert.doesNotMatch(legend, /板バネ|上から見た図/);
  for (const word of ['タンブラーバネ：', '仕切板：', 'バックアップピン：', '回転軸：', '鍵の段差1段につき3°']) assert.match(markup, new RegExp(word), word);
  assert.doesNotMatch(read('app.js') + read('content.js') + read('README.md'), /板バネ|上から見た図|落ち(て|る|ら|込|ま)|8°/);
  // The help is opened from both tabs: its section on the controls covers both, and it says
  // where the dummy grooves can be switched on.
  assert.match(markup, /<h3>動かし方<\/h3>/);
  assert.doesNotMatch(markup, /鍵の動かし方|このタブのディスク/);
  assert.match(markup, /B溝の手前のA溝と、その先のC溝/);
  const en = boot('en').markup();
  assert.match(en, /<h3>Controls<\/h3>/);
  assert.doesNotMatch(en, /Moving the key|in this tab/);
  assert.match(en, /A and C are shallow dummy grooves/);
});

test('trying a key that does not fit: the drawings get the angle where the plug stops, in step', () => {
  // Without reduced motion the attempt is played frame by frame; here each
  // frame is stepped by hand through the stand-in animation clock.
  const frames = [];
  const page = boot('ja');
  click(page, 'tab-key'); click(page, 'key-A'); insert(page);
  const before = page.drawn.length;
  click(page, 'turn-action');
  assert.equal(data(page).phase, 'try');
  const C = require('../core.js');
  const stop = C.stopAngle(C.sample(C.KEYS.A, 1));
  // Every drawing of the attempt stays between 0 and the stop angle.
  for (const state of page.drawn.slice(before)) {
    assert.ok(state.angle >= 0 && state.angle <= stop.angle + 1e-9);
    frames.push(state.angle);
  }
  assert.ok(stop.angle > 0 && stop.angle < 15);
});

test('a wrong key that stops on the plain lower edge of a disc says so', () => {
  const page = boot('ja', { reduce: true });
  click(page, 'key-B'); insert(page);
  // Place 3 uncut: disc 3 (step 4) has no dummy groove under the bar at offset -4.
  page.listeners.get('cut-2:change')({ target: { value: '0' } });
  insert(page);
  click(page, 'turn-action');
  assert.equal(data(page).angle, 0);
  assert.equal(text(page, 'reason'), '3番のディスクの下端がロッキングバーを受け止めたので、バーは切り欠きに入れず、内筒は少し回ったところで止まりました。');
});

// ---- The tab "How a disc works".
const discData = page => page.elements.get('panel-disc').dataset;
const lastDrawn = (page, name) => page.discDrawn.filter(d => d.name === name).pop().state;

test('the tabs: How a disc works comes first and opens first; Compare keys is gone', () => {
  for (const lang of ['ja', 'en']) {
    const markup = boot(lang).markup();
    assert.deepEqual([...markup.matchAll(/role="tab" id="tab-(\w+)"/g)].map(m => m[1]), ['disc', 'key', 'tool', 'count', 'learn', 'quiz']);
    assert.match(markup, /id="tab-disc" aria-controls="panel-disc" aria-selected="true"/);
    assert.match(markup, lang === 'ja' ? /aria-label="ディスクのしくみ"/ : /aria-label="How a disc works"/);
    // The panels are in the order of the tabs.
    assert.deepEqual([...markup.matchAll(/<section id="panel-(\w+)"/g)].map(m => m[1]), ['disc', 'key', 'tool', 'count', 'learn', 'quiz']);
  }
  const page = boot('ja');
  assert.ok(page.discDrawn.length > 0);
  assert.equal(page.drawn.length, 0);
});

test('the four cards of the disc tab come in order, with the line about step 0 and a turn in place', () => {
  const markup = boot('ja').markup();
  const panel = markup.slice(markup.indexOf('<section id="panel-disc"'), markup.indexOf('<section id="panel-key"'));
  const heads = [...panel.matchAll(/<h2 class="disc-head">[\s\S]*?<\/span>([\s\S]*?)<\/h2>/g)].map(m => m[1].replace(/<wbr>/g, ''));
  assert.deepEqual(heads, ['ディスクを手に取って見る', 'ディスクの部分の名前', '左と右、鍵の深さで振れ方が変わる', '4枚のディスクで2本の鍵を試す']);
  assert.match(panel, /深さ0でも15°振れます。深さ0は刻んでいない縁なので、左のディスクも右のディスクも同じところまで押し戻されます。/);
  // The legend of the four discs names the spacers and the rods.
  assert.match(panel, /灰青：仕切板/);
  assert.match(panel, /濃い灰：回転軸の棒とバックアップピン/);
  assert.match(panel, /9枚のうち手前の4枚/);
  assert.match(panel, /id="stack-turn"/);
  assert.doesNotMatch(panel, /id="goto-key"|「鍵で開ける」へ進む/);
  // No dummy grooves in this tab.
  assert.doesNotMatch(panel, /ダミー/);
});

test('the view buttons turn the solid disc; the arrow keys and Home turn it too', () => {
  const page = boot('ja', { reduce: true });
  assert.equal(discData(page).view, 'oblique');
  for (const view of ['front', 'side', 'oblique']) {
    click(page, 'disc-view-' + view);
    assert.equal(discData(page).view, view);
    assert.equal(page.views.presetName(lastDrawn(page, 'disc').q), view);
  }
  const key = name => page.listeners.get('disc-solid:keydown')({ key: name, preventDefault() {} });
  key('ArrowRight');
  assert.equal(discData(page).view, 'custom');
  key('ArrowLeft');
  assert.equal(discData(page).view, 'oblique');
  key('ArrowUp');
  assert.equal(discData(page).view, 'custom');
  key('Home');
  assert.equal(discData(page).view, 'oblique');
  click(page, 'disc-view-side'); click(page, 'disc-view-reset');
  assert.equal(discData(page).view, 'oblique');
  // The four discs turn on their own.
  page.listeners.get('disc-stack:keydown')({ key: 'ArrowDown', preventDefault() {} });
  assert.equal(discData(page).stackView, 'custom');
  assert.equal(discData(page).view, 'oblique');
  click(page, 'stack-reset');
  assert.equal(discData(page).stackView, 'start');
});

test('a part name marks the part in both drawings, and a second press clears it', () => {
  const page = boot('ja', { reduce: true });
  for (const part of ['cut', 'mouth', 'push', 'head', 'spring', 'relief']) {
    click(page, 'part-' + part);
    assert.equal(discData(page).part, part);
    assert.equal(lastDrawn(page, 'disc').highlight, part);
    assert.equal(lastDrawn(page, 'parts').highlight, part);
  }
  click(page, 'part-relief');
  assert.equal(discData(page).part, '');
  assert.equal(lastDrawn(page, 'disc').highlight, null);
  assert.equal(lastDrawn(page, 'parts').highlight, null);
  const markup = page.markup();
  assert.equal((markup.match(/class="part-button"/g) || []).length, 6);
  assert.match(markup, /<button type="button" id="part-cut" class="part-button" aria-pressed="false"><span class="part-name">❶ 切り欠き<\/span>/);
  assert.match(markup, /❸ 鍵が押す面<\/span><span class="part-note">背の内側。左か右の片側だけ/);
  assert.match(markup, /❻ バックアップピンの逃げ<\/span>/);
});

test('the depth sets the swing of both discs: the angle and its direction in words', () => {
  const page = boot('ja', { reduce: true });
  assert.equal(discData(page).depth, 2);
  assert.equal(text(page, 'swing-text-L'), '左：時計回りに9°');
  assert.equal(text(page, 'swing-text-R'), '右：反時計回りに9°');
  click(page, 'depth-4');
  assert.equal(text(page, 'swing-text-L'), '左：時計回りに3°');
  assert.equal(text(page, 'swing-text-R'), '右：反時計回りに3°');
  assert.equal(discData(page).swingL, -3);
  assert.equal(discData(page).swingR, 3);
  const swings = page.discDrawn.filter(d => d.name === 'swing').slice(-2).map(d => d.state);
  assert.deepEqual(swings.map(s => [s.side, s.depth]), [['L', 4], ['R', 4]]);
  // Depth 0 (an uncut edge) swings the disc furthest from its far end: 15°.
  click(page, 'depth-0');
  assert.equal(text(page, 'swing-text-L'), '左：時計回りに15°');
  assert.equal(text(page, 'swing-text-R'), '右：反時計回りに15°');
  assert.doesNotMatch(page.markup() + text(page, 'swing-text-L'), /振れない/);
  // The arrow keys move along the depths.
  page.listeners.get('depth-0:keydown')({ key: 'ArrowRight', preventDefault() {} });
  assert.equal(discData(page).depth, 1);
  const en = boot('en', { reduce: true });
  assert.equal(text(en, 'swing-text-L'), 'Left: 9° clockwise');
  assert.equal(text(en, 'swing-text-R'), 'Right: 9° counterclockwise');
});

test('both keys can turn back from the observed position independently of the view', () => {
  for (const lang of ['ja', 'en']) {
    const page = boot(lang, { reduce: true });
    assert.doesNotMatch(page.markup(), /goto-key/);
    for (const key of ['fit', 'wrong']) {
      click(page, 'stack-' + key);
      click(page, 'stack-turn');
      const end = page.views.stackLimit(key);
      assert.equal(lastDrawn(page, 'stack').angle, end);
      assert.equal(text(page, 'stack-turn'), lang === 'ja' ? '鍵を戻す' : 'Turn back');
      assert.equal(text(page, 'stack-angle'), key === 'fit' ? '90°' : '7°');
      assert.match(text(page, 'stack-status'), key === 'fit' ? /90°/ : /3番|disc 3/);
      page.listeners.get('disc-stack:keydown')({ key: 'ArrowDown', preventDefault() {} });
      assert.equal(discData(page).stackView, 'custom');
      assert.equal(lastDrawn(page, 'stack').angle, end);
      click(page, 'stack-reset');
      assert.equal(lastDrawn(page, 'stack').angle, end);
      click(page, 'stack-turn');
      assert.equal(lastDrawn(page, 'stack').angle, 0);
      assert.equal(text(page, 'stack-turn'), lang === 'ja' ? '鍵を回す' : 'Turn key');
    }
    click(page, 'stack-turn');
    click(page, 'stack-fit');
    assert.equal(lastDrawn(page, 'stack').angle, 0);
    assert.equal(page.drawn.length, 0);
  }
});

test('each turn moves through intermediate angles, holds at the limit and cancels on a key change', () => {
  for (const key of ['fit', 'wrong']) {
    const frames = [], page = boot('ja', { frames });
    click(page, 'stack-' + key);
    const limit = page.views.stackLimit(key);
    for (const back of [false, true]) {
      const index = page.discDrawn.length;
      click(page, 'stack-turn');
      click(page, 'stack-turn');
      for (let i = 0; i < frames.length && i < 100; i++) if (frames[i]) {
        const run = frames[i]; frames[i] = null; run(i * 100);
      }
      const angles = page.discDrawn.slice(index).filter(d => d.name === 'stack').map(d => d.state.angle);
      assert.ok(angles.some(a => a > 0 && a < limit));
      assert.ok(angles.every((a, i) => !i || (back ? a < angles[i - 1] : a > angles[i - 1])));
      assert.equal(angles.at(-1), back ? 0 : limit);
    }
    click(page, 'stack-turn');
    const pending = frames.at(-1);
    click(page, key === 'fit' ? 'stack-wrong' : 'stack-fit');
    assert.equal(frames.at(-1), null);
    pending(20000);
    assert.equal(lastDrawn(page, 'stack').angle, 0);
  }
});

test('the four discs: the key that fits and the key off at one disc, then on to the key tab', () => {
  const page = boot('ja', { reduce: true });
  assert.equal(discData(page).stackKey, 'fit');
  assert.match(text(page, 'stack-status'), /^4枚とも、切り欠きがロッキングバーの真上に一列に並んでいます。/);
  click(page, 'stack-wrong');
  assert.equal(discData(page).stackKey, 'wrong');
  assert.equal(lastDrawn(page, 'stack').key, 'wrong');
  assert.match(text(page, 'stack-status'), /^3番のディスクだけ鍵の刻みが1段浅いので、切り欠きがバーの真上からずれています。内筒を回そうとすると、バーはこのディスクの下端に当たって、切り欠きに入れません。$/);
  // The bar is drawn at rest, so the text says what happens when the plug tries to turn, not that the bar is already against the disc.
  assert.doesNotMatch(text(page, 'stack-status'), /当たったまま/);
  click(page, 'stack-fit');
  assert.equal(lastDrawn(page, 'stack').key, 'fit');
  click(page, 'tab-key');
  assert.equal(page.elements.get('panel-key').dataset.phase, 'insert');
  assert.ok(page.drawn.length > 0, 'the key tab is drawn');
});

for (const lang of ['ja','en']) {
  test('counting key shapes has three basic controls, one fold and a shared zero ('+lang+')', () => {
    const page = boot(lang);
    click(page,'tab-count');
    const markup = page.markup();
    const start = markup.indexOf('<section id="panel-count"');
    const panel = markup.slice(start,markup.indexOf('</section>',start));
    assert.equal(shownControls(panel.split('<details')[0]),3);
    assert.equal(shownControls(panel),4);
    assert.equal(shownControls(panel.replace('<details','<div').replace('</details>','</div>')),10);
    assert.match(panel,/<details id="count-advanced">/);
    assert.match(panel,lang==='ja' ? /1億5千万/ : /150 million/);
    assert.match(panel,lang==='ja' ? /何通りの鍵が<wbr>作れる/ : /different keys/);
    assert.equal((panel.match(/class="count-cut"/g)||[]).length,9);
    assert.equal((panel.match(/id="count-cut-Z0"/g)||[]).length,1);
    assert.equal(text(page,'count-total'),'387,420,489');
    assert.match(text(page,'count-aha'),lang==='ja' ? /約198倍/ : /about 198 times/);
    click(page,'count-one');
    assert.equal(page.elements.get('count-edge-R').hidden,true);
    assert.equal(text(page,'count-total'),'1,953,125');
    page.listeners.get('count-steps:change')({target:{value:'2'}});
    page.listeners.get('count-discs:change')({target:{value:'1'}});
    assert.equal(page.elements.get('count-cut-L2').hidden,true);
    assert.equal(page.elements.get('count-cut-L1').hidden,false);
    assert.equal(text(page,'count-total'),'2');
    click(page,'count-both');
    assert.equal(text(page,'count-total'),'3');
    assert.equal(page.elements.get('count-edge-R').hidden,false);
    assert.equal(page.elements.get('count-cut-R2').hidden,true);
    page.listeners.get('count-steps:change')({target:{value:'7'}});
    assert.equal(text(page,'count-total'),'3');
    assert.deepEqual(Object.keys(page.saved),[]);
  });
}

test('a retry gives credit once and the review link returns to the same question', () => {
  const page = boot('ja');
  click(page,'tab-quiz');
  click(page,'quiz-opt-0-0');
  assert.equal(page.elements.get('quiz-q-0').dataset.result,'wrong');
  page.listeners.get('quiz-review-0:click')({preventDefault(){}});
  assert.equal(page.elements.get('theory-back-01').hidden,false);
  page.listeners.get('panel-learn:click')({target:{closest(){return true;}},preventDefault(){}});
  assert.equal(page.elements.get('quiz-q-0').hidden,false);
  click(page,'quiz-opt-0-1');
  click(page,'quiz-opt-0-1');
  assert.match(text(page,'quiz-score'),/初回で正解：0問.*解き直して正解：1問/);
  click(page,'quiz-next');
  assert.equal(page.elements.get('quiz-q-1').hidden,false);
  click(page,'quiz-opt-1-0');
  click(page,'language');
  assert.match(text(page,'quiz-score'),/first try: 1.*retry: 1/);
  click(page,'quiz-reset');
  assert.equal(text(page,'quiz-progress-text'),'0 solved');
});

test('tension, restart and turning keep the controls in place and preserve the selected view on reset', () => {
  for (const lang of ['ja','en']) {
    const scrolls=[];
    const options={reduce:true,onScroll:id=>scrolls.push(id)};
    const page=boot(lang,options);
    click(page,'tab-tool');
    click(page,'tool-view-front');
    const intro=text(page,'tool-intro');
    scrolls.length=0;
    click(page,'tool-tension');
    assert.equal(text(page,'tool-intro'),intro);
    for(let i=0;i<4;i++) click(page,'tool-push');
    click(page,'tool-next');
    assert.equal(page.elements.get('tool-stage').dataset.view,'front');
    click(page,'tool-tension');
    assert.equal(page.elements.get('tool-stage').dataset.view,'front');
    assert.deepEqual(scrolls,[]);
    const ready=preparedTools(lang,options);
    scrolls.length=0;
    click(ready,'tool-turn');
    assert.equal(ready.drawn.at(-1).model.open,true);
    assert.deepEqual(scrolls,[]);
  }
});

test('the first pass keeps credit for a full cut and a restart clears overshoot', () => {
  const page=boot('ja');
  click(page,'tab-tool'); click(page,'tool-tension');
  for(let i=0;i<2;i++)click(page,'tool-push');
  assert.equal(text(page,'tool-ready'),'準備：1/7枚');
  click(page,'tool-push');
  assert.equal(text(page,'tool-ready'),'準備：1/7枚');
  assert.match(text(page,'tool-title'),/B溝：1/);
  click(page,'tool-push');
  assert.equal(text(page,'tool-next'),'やり直す');
  click(page,'tool-next');
  assert.equal(text(page,'tool-ready'),'準備：0/7枚');
  assert.equal(page.elements.get('tool-push').disabled,false);
});

test('the first push gives feedback before reaching a groove in either language', () => {
  for(const lang of ['ja','en']){
    const page=boot(lang);
    click(page,'tab-tool'); click(page,'tool-tension');
    assert.match(text(page,'tool-body'),lang==='ja'?/「1段押す」/:/Press “Push once” to move disc 1/);
    click(page,'tool-push');
    assert.match(text(page,'tool-body'),lang==='ja'?/1段押しました/:/moved 1 step\./);
  }
});

test('switching hints changes both guides without resetting a disc', () => {
  for(const lang of ['ja','en']){
    const page=boot(lang), last=()=>page.drawn.at(-1);
    click(page,'tab-tool');
    assert.equal(last().cue.action,'tension');
    click(page,'tool-tension'); click(page,'tool-push');
    assert.equal(last().cue.action,'push');
    const before=last().model.discs[0].depth;
    click(page,'tool-hints');
    assert.equal(last().cue,null);
    assert.ok(page.elements.get('tool-steps').hidden);
    assert.equal(page.elements.get('tool-solo').hidden,false);
    assert.ok(page.elements.get('tool-why').hidden);
    assert.equal(last().model.discs[0].depth,before);
    assert.doesNotMatch(text(page,'tool-body'),/もう1段|Push once/);
    click(page,'tool-hints');
    assert.equal(last().model.discs[0].depth,before);
    assert.equal(last().cue.action,'push');
    assert.equal(page.elements.get('tool-solo').hidden,true);
    click(page,'tool-push');
    assert.equal(last().cue.action,'next');
    assert.equal(last().cue.index,1);
    assert.equal(last().cue.cut,'A');
    click(page,'tool-next');
    assert.equal(last().selected,1);
    assert.equal(last().cue.action,'push');
  }
});

test('attachment changes reset damage but keep view and hint preferences', () => {
  const page=boot('ja');
  click(page,'tab-tool'); click(page,'tool-hints');
  click(page,'tool-tension'); click(page,'tool-push');
  click(page,'tool-view-front'); click(page,'tool-kind-force');
  assert.equal(page.elements.get('force-stage').dataset.view,'front');
  click(page,'force-kind-1'); click(page,'force-phase-2');
  assert.match(text(page,'force-title'),/外れました/);
  click(page,'force-kind-2');
  assert.match(text(page,'force-title'),/またがっています/);
  click(page,'tool-kind-pick');
  assert.equal(page.elements.get('tool-stage').dataset.view,'front');
  assert.equal(page.drawn.at(-1).cue,null);
  assert.equal(page.drawn.at(-1).model.discs[0].depth,5);
  assert.ok(page.elements.get('tool-push').disabled);
});

for(const lang of ['ja','en']){
  test('the optional disc groups follow the main settings and preserve the original count ('+lang+')',()=>{
    const page=boot(lang);
    click(page,'tab-count');
    const change=(name,value)=>page.listeners.get('count-'+name+':change')({target:{value:String(value)}});
    const check=(i,checked)=>page.listeners.get('join-'+i+':change')({target:{checked}});
    assert.equal(text(page,'group-total'),'301,327,047');
    assert.equal(text(page,'group-original'),text(page,'count-total'));
    click(page,'group-disc-3');check(3,true);check(4,true);
    assert.equal(text(page,'group-total'),'167,403,915');
    assert.equal(text(page,'count-total'),'387,420,489');
    change('discs',1);change('steps',2);
    assert.equal(text(page,'group-total'),'3');
    assert.equal(page.elements.get('group-saved').hidden,false);
    assert.equal(page.elements.get('group-disc-1').tabIndex,0);
    assert.equal(page.elements.get('group-product').hidden,true);
    assert.equal(page.elements.get('join-1').checked,false);
    assert.equal(page.elements.get('group-disc-3').hidden,true);
    assert.equal(page.elements.get('join-label-2').hidden,true);
    change('discs',9);change('steps',5);
    assert.equal(text(page,'group-total'),'167,403,915');
    assert.equal(page.elements.get('group-saved').hidden,true);
    change('discs',3);change('steps',3);
    click(page,'group-reset');
    click(page,'group-disc-2');check(2,true);
    assert.equal(page.elements.get('group-product').hidden,false);
    assert.equal(text(page,'group-total'),'75');
    assert.equal(text(page,'count-total'),'125');
    click(page,'count-one');
    assert.equal(text(page,'group-total'),'18');
    assert.equal(text(page,'count-total'),'27');
    check(1,true);
    assert.equal(text(page,'group-total'),'9');
    click(page,'group-reset');
    change('steps',5);change('discs',9);
    assert.equal(text(page,'group-total'),'1,953,125');
  });
}

test('the two swing states compare the same key depth, with keyboard access in both languages', () => {
  for (const lang of ['ja','en']) {
    const page = boot(lang, { reduce:true });
    click(page,'depth-4');
    page.listeners.get('swing-in:keydown')({key:'ArrowRight',preventDefault(){}});
    assert.equal(page.elements.get('swing-out').tabIndex,0);
    assert.equal(page.elements.get('swing-in').tabIndex,-1);
    assert.equal(discData(page).depth,4);
    assert.equal(discData(page).swingL,3);
    assert.equal(discData(page).swingR,-3);
    assert.equal(text(page,'swing-back-L'), lang === 'ja' ? '背は右へ →' : 'Back moves right →');
    assert.equal(text(page,'swing-back-R'), lang === 'ja' ? '← 背は左へ' : '← Back moves left');
    assert.match(text(page,'swing-text-L'),lang === 'ja' ? /反時計回りに3°/ : /3° counterclockwise/);
    click(page,'depth-0');
    assert.equal(discData(page).swingL,15);
    click(page,'swing-in');
    assert.equal(discData(page).swingL,-15);
    assert.equal(discData(page).swingR,15);
  }
});

test('second clue, retry list, language change and undo restart preserve the attempt', () => {
  const page=boot('ja');
  click(page,'tab-quiz');
  const ctx=vm.createContext({});
  vm.runInContext(read('content.js'),ctx);
  const answers=ctx.RotaryContent.quiz('ja');
  for (const [i,{correct}] of answers.entries()) {
    if(i===4 || i===13){
      for(let j=1;j<=2;j++)click(page,'quiz-opt-'+i+'-'+((correct+j)%3));
      assert.equal(page.elements.get('quiz-q-'+i).dataset.result,'again');
    }
    click(page,'quiz-opt-'+i+'-'+correct);
    click(page,'quiz-next');
  }
  assert.match(text(page,'quiz-recap'),/問5・14/);
  click(page,'language');
  assert.equal(page.elements.get('quiz-recap').hidden,false);
  assert.match(text(page,'quiz-recap'),/5, 14/);
  click(page,'quiz-reset');
  assert.equal(text(page,'quiz-reset'),'Undo restart');
  assert.equal(text(page,'quiz-progress-text'),'0 solved');
  click(page,'quiz-reset');
  assert.equal(text(page,'quiz-progress-text'),'20 solved');
  assert.match(text(page,'quiz-score'),/first try: 18.*retry: 2/);
  assert.equal(page.elements.get('quiz-recap').hidden,false);
  assert.equal(page.elements.get('quiz-q-19').hidden,false);
  click(page,'quiz-reset');
  click(page,'quiz-opt-0-0');
  assert.equal(text(page,'quiz-reset'),'Restart quiz');
});

test('the room labels follow the design and the grouping example follows disc 1',()=>{
  for(const lang of ['ja','en']) {
    const page=boot(lang);
    click(page,'tab-count');
    const el=id=>page.elements.get(id);
    assert.equal(el('room-rack').dataset.either,'true');
    click(page,'count-one');
    assert.equal(el('room-rack').dataset.either,'false');
    click(page,'count-both');
    assert.equal(el('room-rack').dataset.either,'true');
    assert.equal(el('group-example').hidden,false);
    click(page,'group-disc-2');
    assert.equal(el('group-example').hidden,true);
    click(page,'group-disc-1');
    assert.equal(el('group-example').hidden,false);
  }
});

for(const lang of ['ja','en']){
  test(lang+' · the advanced count is a separate card with a heading outside the disclosure',()=>{
    const page=boot(lang);
    click(page,'tab-count');
    const panel=page.markup().split('<section id="panel-count"')[1].split('</section>')[0];
    const [basic,extension]=panel.split('<div class="card count-card count-extension">');
    assert.ok(extension);
    assert.equal((basic.match(/<div\b/g)||[]).length,(basic.match(/<\/div>/g)||[]).length);
    assert.equal((basic.match(/class="count-lesson"/g)||[]).length,4);
    assert.ok(basic.indexOf('class="small count-limit"')>basic.indexOf('id="count-compare"'));
    assert.equal((panel.match(/<h2>/g)||[]).length,2);
    const title=lang==='ja'?'発展':'Explore further';
    assert.ok(extension.trimStart().startsWith(`<h2>${title}</h2>`));
    assert.match(extension,/<\/h2>\s*<details id="count-advanced">\s*<summary>[^<]+[?？]<\/summary>/u);
    assert.ok(!extension.match(/<summary>([^<]+)<\/summary>/)[1].includes(title));
  });
}

test('a single grouped disc explains how its local loss scales to the whole key',()=>{
  for(const lang of ['ja','en']){
    const page=boot(lang);
    click(page,'tab-count');
    const discs=value=>page.listeners.get('count-discs:change')({target:{value}});
    const join=i=>page.listeners.get('join-'+i+':change')({target:{checked:true}});
    const loss=page.elements.get('group-loss');
    assert.match(page.markup(),lang==='ja'?/形の違う2本の鍵で、同じ錠が開く？/:/Can two different keys open the same lock/);
    assert.equal(loss.hidden,false);
    assert.match(text(page,'group-loss'),/^2 × 43,046,721 = 86,093,442/);
    click(page,'count-one');
    assert.match(text(page,'group-loss'),/^1 × 390,625 = 390,625/);
    discs('8');
    click(page,'group-disc-2');
    assert.match(text(page,'group-change'),lang==='ja'?/^1番/:/^Disc 1 /);
    assert.match(text(page,'group-loss'),/^1 × 78,125 = 78,125/);
    join(2);
    assert.equal(loss.hidden,true);
    assert.match(text(page,'group-change'),/140,625/);
    click(page,'group-reset');
    assert.equal(loss.hidden,true);
    click(page,'group-disc-2');
    join(1);
    assert.equal(loss.hidden,false);
    assert.match(text(page,'group-change'),lang==='ja'?/^2番/:/^Disc 2 /);
    discs('1');
    join(1);
    assert.equal(loss.hidden,true);
    discs('0');
    assert.equal(page.elements.get('group-experiment').hidden,true);
  }
});

test('the preset grouping is named only while that exact example applies', () => {
  const page=boot('ja');
  click(page,'tab-count');
  const example=page.elements.get('group-example');
  assert.equal(example.hidden,false);
  click(page,'group-reset');
  assert.equal(example.hidden,true);
  page.listeners.get('join-2:change')({target:{checked:true}});
  assert.equal(example.hidden,false);
  page.listeners.get('count-steps:change')({target:{value:'2'}});
  assert.equal(example.hidden,true);
});

test('the key status relates the height of the ridge to cut depth before a turn', () => {
  for(const lang of ['ja','en']) for(const preset of ['A','C']){
    const page=boot(lang,{reduce:true});
    click(page,'key-'+preset);
    insert(page);
    assert.match(text(page,'aha-text'),preset==='A'?/鍵Bより刻みが深い|deeper cut than on key B/:/鍵Bより刻みが浅い|shallower cut than on key B/);
  }
});

test('the English caption and the status agree with the bar rising from below', () => {
  const page=boot('en',{reduce:true});
  click(page,'key-B');
  insert(page);
  assert.match(text(page,'reason'),/slides up into the cuts/);
  assert.doesNotMatch(page.markup(),/locking bar drops/);
});

function toolGesturePage(lang='ja',plane) {
  const frames=[];
  const page=boot(lang,{toolScale:.5,frames});
  click(page,'tab-tool');
  const emit=(type,x=0,y=0,kind='pick',id=1)=>{
    const hit={dataset:{toolDrag:kind,plane},closest:()=>({dataset:{discSelect:'4'}})};
    page.listeners.get('tool-stack:'+type)({
      target:{closest:()=>hit}, isPrimary:true, button:0, buttons:1, pointerId:id,
      clientX:kind==='pick'? x*page.viewport.RotaryDiagrams.TOOL_SIDE_SCALE : x, clientY:y, preventDefault(){}
    });
    frames.splice(0).forEach(f=>f?.());
  };
  return {page,emit,draw:()=>page.drawn.at(-1)};
}

test('a horizontal tool drag selects a disc before a lift previews one reversible step',()=>{
  for(const lang of ['ja','en']){
    const {page,emit,draw}=toolGesturePage(lang);
    emit('pointerdown',0,0,'wrench');
    emit('pointermove',0,-22);
    assert.equal(draw().gesture.kind,'wrench');
    assert.equal(page.elements.get('tool-push').disabled,true);
    emit('pointerup',0,-22);
    assert.equal(page.elements.get('tool-push').disabled,false);
    emit('pointerdown');
    emit('pointermove',101,-6);
    assert.equal(draw().selected,4);
    assert.match(text(page,'tool-body'),lang==='ja'?/5番/:/disc 5/i);
    assert.equal(draw().model.discs[4].depth,5);
    emit('pointermove',102,-26);
    assert.equal(draw().model.discs[4].depth,4);
    emit('pointermove',101,-6);
    assert.equal(draw().model.discs[4].depth,5);
    emit('pointermove',105,-40);
    emit('pointermove',150,-90);
    emit('pointerup',150,-90);
    assert.equal(draw().selected,4);
    assert.equal(draw().model.discs[4].depth,4);
    assert.equal(draw().model.discs[0].depth,5);
    assert.equal(draw().gesture,undefined);
  }
});

test('short, cancelled, interrupted and secondary drags cannot commit a step',()=>{
  const {page,emit,draw}=toolGesturePage();
  emit('pointerdown');
  emit('pointerup',0,-60);
  assert.equal(draw().model.discs[0].depth,5);
  click(page,'tool-tension');
  emit('pointerdown');
  emit('pointerup',0,-7);
  for(const end of ['lostpointercapture','pointercancel']){
    emit('pointerdown');
    emit('pointermove',51,0);
    emit('pointermove',51,-29);
    assert.equal(draw().model.discs[2].depth,4);
    emit('pointerup',51,-29,'pick',2);
    assert.ok(draw().gesture);
    emit(end);
    emit('pointerup',51,-29);
    assert.equal(draw().selected,0);
    assert.ok(draw().model.discs.every(d=>d.depth===5));
  }
  emit('pointerdown');
  emit('pointermove',0,-22);
  click(page,'tool-hints');
  emit('pointerup',0,-22);
  assert.equal(draw().cue,null);
  assert.equal(draw().model.discs[0].depth,5);
});

test('dragging across the numbered strip follows the displayed column pitch',()=>{
  const {page,emit,draw}=toolGesturePage();
  const d=page.viewport.RotaryDiagrams;
  const pitch=.5*d.STACK.sx*(page.viewport.RotaryCore.POSITIONS[1]-page.viewport.RotaryCore.POSITIONS[0])*d.TOOL_SIDE_SCALE;
  emit('pointerdown',0,0,null);
  for(const offset of [1,2,3,-1,-2,-3,0]){
    emit('pointermove',offset*pitch,0,null);
    assert.equal(draw().selected,4+offset);
  }
  emit('pointerup',0,0,null);
});

test('number drags only select, clamp at both ends and never push',()=>{
  const {page,emit,draw}=toolGesturePage();
  click(page,'tool-tension');
  emit('pointerdown',0,0,null);
  assert.equal(draw().selected,4);
  emit('pointermove',500,-60);
  assert.equal(draw().selected,8);
  emit('pointerup',-500,-60);
  assert.equal(draw().selected,0);
  assert.ok(draw().model.discs.every(d=>d.depth===5));
});

test('drill options identify the bar first and the housing groove wall second',()=>{
  for (const lang of ['ja','en']) {
    const page=boot(lang);
    for (const id of ['tab-tool','tool-kind-force','force-kind-2']) click(page,id);
    const options=lang==='ja' ? [
      ['バーの破壊',/バーの先/],['外筒（バーを受ける溝の壁）の破壊',/溝の壁/]
    ] : [
      ['Bar damage',/end of the bar/],['Housing damage (groove wall)',/groove wall/]
    ];
    options.forEach(([label,part],i)=>{
      const id='force-phase-'+(i+1);
      assert.equal(text(page,id),label);
      click(page,id);
      assert.match(text(page,'force-title'),part);
      assert.match(text(page,'force-body'),part);
    });
  }
});

test('座学と実験の往復でカード内の位置を保ち、問題の復習では指定のカードを優先する', () => {
  const page = boot('ja',{rect(id){
    if(id==='header')return {offsetHeight:80};
    if(id==='.tabs')return {getBoundingClientRect:()=>({bottom:50,height:50})};
    if(id==='theory-04')return {top:-600,bottom:56};
    if(id==='theory-05')return {top:2500-win.scrollY,bottom:3200-win.scrollY};
    return {top:0,bottom:10};
  }});
  const win = page.viewport;
  const scrolls = [];
  win.scrollTo = (_, y) => { win.scrollY = y; scrolls.push(y); };
  win.document.querySelectorAll = selector => selector.includes('.theory-card') ?
    ['theory-04','theory-05'].map(id=>win.document.getElementById(id)) : [];
  click(page,'tab-learn');
  win.scrollY = 2670;
  click(page,'tab-key');
  win.scrollY = 0;
  click(page,'tab-learn');
  assert.equal(scrolls.at(-1),2670);
  click(page,'tab-quiz');
  win.scrollY = 0;
  scrolls.length = 0;
  page.listeners.get('quiz-review-0:click')({preventDefault(){}});
  assert.ok(!scrolls.includes(2670));
  assert.equal(page.elements.get('theory-back-01').hidden,false);
  assert.deepEqual(page.saved,{});
});


function preparedTools(lang,options) {
  const page=boot(lang,options);
  click(page,'tab-tool');
  click(page,'tool-groove-none');
  click(page,'tool-tension');
  for(let i=0;i<60;i++) {
    const action=page.drawn.at(-1).cue?.action;
    if (action==='turn') return page;
    assert.ok(action==='next'||action==='push');
    click(page,'tool-'+action);
  }
  assert.fail('The exercise did not reach the turn.');
}

test('the front wrench switch changes only the illustration in each language',()=>{
  for(const lang of ['ja','en']){
    const page=preparedTools(lang,{reduce:true});
    const before=page.drawn.at(-1);
    assert.equal(before.wrenchVisible,true);
    assert.match(text(page,'settings-caption'),lang==='ja'?/ヒント ON.*ダミーの溝：なし/:/Hints ON.*Dummy grooves: None/);
    click(page,'tool-hints');
    assert.match(text(page,'settings-caption'),/OFF/);
    click(page,'tool-hints');
    click(page,'wrench-toggle');
    const after=page.drawn.at(-1);
    assert.equal(after.wrenchVisible,false);
    assert.deepEqual(after.model,before.model);
    assert.equal(after.selected,before.selected);
    click(page,'wrench-toggle');
    assert.equal(page.drawn.at(-1).wrenchVisible,true);
    click(page,'tool-turn');
    assert.equal(page.drawn.at(-1).angle,90);
    assert.equal(page.drawn.at(-1).model.open,true);
  }
});

test('the plug turns and returns through intermediate frames without an early result',()=>{
  const frames=[];
  const page=preparedTools('ja',{frames});
  const draw=()=>page.drawn.at(-1);
  const start=draw().angle;
  let clock=0;
  function tick(){
    const cb=frames.at(-1);
    assert.equal(typeof cb,'function');
    frames[frames.length-1]=null;
    cb(clock+=50);
  }
  for (const forward of [true,false]) {
    const before=draw().angle;
    click(page,'tool-turn');
    const callback=frames.at(-1);
    click(page,'tool-turn');
    assert.equal(frames.at(-1),callback);
    assert.equal(draw().angle,before);
    for(let i=0;i<6;i++)tick();
    assert.ok(draw().angle>start && draw().angle<90);
    assert.equal(draw().model.open,false);
    assert.equal(draw().displayAngle,forward?Math.floor(draw().angle):Math.ceil(draw().angle));
    assert.equal(text(page,'tool-turn'),'回転中 '+draw().displayAngle+'°');
    assert.equal(page.elements.get('tool-push').disabled,true);
    for(let i=0;i<80 && frames.at(-1);i++)tick();
    assert.equal(draw().angle,forward?90:start);
    assert.equal(draw().model.open,forward);
  }
  click(page,'tool-turn');
  tick();
  const pending=frames.at(-1);
  click(page,'tab-disc');
  assert.equal(frames.at(-1),null);
  const n=page.drawn.length;
  pending(clock+100);
  assert.equal(page.drawn.length,n);
  click(page,'tab-tool');
  assert.equal(draw().angle,90);
  assert.equal(draw().model.open,true);
});

test('the force lesson starts with an unselected choice and reveals only the chosen subject',()=>{
  for(const lang of ['ja','en']){
    const page=boot(lang);
    click(page,'tab-tool');
    const markup=page.markup();
    assert.ok(markup.indexOf('id="force-choice"')<markup.indexOf('id="force-kind"'));
    assert.ok(markup.indexOf('id="force-question"')<markup.indexOf('id="damage-heading"'));
    assert.ok(page.elements.get('force-choice').hidden);
    click(page,'tool-kind-force');
    assert.equal(page.elements.get('force-choice').hidden,false);
    assert.equal(page.elements.get('force-panel').hidden,true);
    assert.equal(page.elements.get('force-observe').hidden,true);
    assert.equal(page.elements.get('force-kind-0').tabIndex,0);
    for(const i of [0,1,2]){
      click(page,'force-kind-'+i);
      assert.equal(page.elements.get('force-panel').hidden,false);
      assert.equal(page.elements.get('force-observe').hidden,false);
      assert.equal(page.elements.get('force-kind-'+i).tabIndex,0);
      assert.match(text(page,'force-concept'),(lang==='ja'?[/ロッキングバー/,/ガイド/,/橙色の円/]:[/locking bar/,/guide/,/orange circle/])[i]);
      assert.match(text(page,'force-phase-0'),lang==='ja'?/損傷前/:/Intact/);
      if(i===0) assert.match(text(page,'force-note'),lang==='ja'?/必ず折れるわけではありません/:/does not mean/);
      click(page,'force-phase-2');
    }
    click(page,'tool-kind-pick');click(page,'tool-kind-force');
    assert.equal(page.elements.get('force-panel').hidden,true);
    assert.equal(page.elements.get('force-observe').hidden,true);
  }
});

for (const lang of ['ja','en']) {
  test('an empty slot ignores every shape, including any saved grouping ('+lang+')',()=>{
    const page=boot(lang);
    click(page,'tab-count');
    const change=value=>page.listeners.get('count-discs:change')({target:{value}});
    const el=id=>page.elements.get(id);
    change('8');
    assert.equal(el('room-9').dataset.empty,'true');
    assert.equal(text(page,'count-total'),'43,046,721');
    assert.equal(text(page,'count-factors'),'9 × 9 × 9 × 9 × 9 × 9 × 9 × 9 × 1');
    assert.equal(text(page,'group-total'),'33,480,783');
    change('slot-1');
    assert.equal(text(page,'group-total'),'4,782,969');
    assert.equal(text(page,'group-original'),text(page,'count-total'));
    assert.equal(el('group-disc-1').hidden,true);
    assert.equal(el('group-disc-2').tabIndex,0);
    change('slot-3');
    page.listeners.get('group-disc-2:keydown')({key:'ArrowRight',preventDefault(){}});
    assert.equal(el('group-disc-4').tabIndex,0);
    change('0');
    assert.equal(el('group-experiment').hidden,true);
    assert.equal(el('group-no-disc').hidden,false);
    assert.equal(text(page,'count-total'),'1');
    assert.equal(text(page,'group-total'),'1');
    assert.match(text(page,'count-all'),/387,420,489/);
    click(page,'count-one');
    assert.equal(text(page,'count-total'),'1');
    change('slot-1');
    assert.equal(text(page,'count-total'),'5');
    assert.equal(text(page,'group-total'),'4');
    assert.equal(el('group-disc-1').tabIndex,0);
    change('9');
    click(page,'count-both');
    assert.equal(el('group-experiment').hidden,false);
    assert.equal(text(page,'group-total'),'301,327,047');
    assert.equal(text(page,'count-total'),'387,420,489');
  });
}

test('closed slot selector stops at zero and distinguishes a custom eight from the preset',()=>{
  const page=boot('ja');
  click(page,'tab-count');
  const control=page.elements.get('count-discs');
  const key=(key,altKey=false)=>{
    let handled=false;
    page.listeners.get('count-discs:keydown')({key,altKey,preventDefault(){handled=true;}});
    return handled;
  };
  page.listeners.get('count-discs:change')({target:{value:'slot-1'}});
  assert.equal(control.value,'custom');
  assert.equal(key('ArrowDown',true),false);
  assert.equal(key('8'),true);
  assert.equal(control.value,'8');
  assert.equal(page.elements.get('room-9').dataset.empty,'true');
  assert.equal(page.elements.get('room-1').dataset.empty,'false');
  for(let i=0;i<12;i++)key('ArrowDown');
  assert.equal(control.value,'0');
  assert.equal(text(page,'count-total'),'1');
  key('ArrowUp');
  assert.equal(control.value,'1');
  key('Home');
  assert.equal(control.value,'9');
});

test('a wrong answer enables Next without giving credit, and returning keeps both verdicts distinct', () => {
  const page=boot('ja');
  const el=id=>page.elements.get(id);
  click(page,'tab-quiz');
  assert.equal(el('quiz-next').disabled,true);
  click(page,'quiz-opt-0-0');
  assert.equal(el('quiz-next').disabled,false);
  assert.equal(text(page,'quiz-mark-0-0'),'×');
  assert.equal(text(page,'quiz-progress-text'),'0問正解');
  click(page,'quiz-next');
  assert.equal(el('quiz-q-1').hidden,false);
  assert.equal(el('quiz-next').disabled,true);
  click(page,'quiz-prev');
  assert.equal(el('quiz-q-0').dataset.result,'wrong');
  click(page,'quiz-opt-0-2');
  assert.equal(el('quiz-q-0').dataset.result,'again');
  assert.equal(el('quiz-next').disabled,false);
  click(page,'quiz-opt-0-1');
  assert.equal(el('quiz-opt-0-1').dataset.mark,'correct');
  assert.equal(text(page,'quiz-mark-0-1'),'✓');
  assert.equal(el('quiz-opt-0-0').dataset.mark,'wrong');
  assert.match(text(page,'quiz-score'),/初回で正解：0問.*解き直して正解：1問/);
});

test('a miss on question 20 opens results, with missed questions ahead of unanswered ones', () => {
  const page=boot('en');
  const el=id=>page.elements.get(id);
  click(page,'tab-quiz');
  page.listeners.get('quiz-index:change')({target:{value:'19'}});
  click(page,'quiz-opt-19-1');
  assert.equal(text(page,'quiz-next'),'See results');
  assert.equal(el('quiz-next').disabled,false);
  click(page,'quiz-next');
  assert.equal(el('quiz-recap').hidden,false);
  assert.doesNotMatch(text(page,'quiz-score'),/All solved/);
  assert.match(text(page,'quiz-recap'),/^Incorrect \(1\): 20\nUnanswered \(19\): 1–19$/);
  assert.doesNotMatch(text(page,'quiz-recap'),/after a retry/);
  click(page,'quiz-resume');
  assert.equal(el('quiz-q-19').hidden,false);
  assert.equal(el('quiz-recap').hidden,true);
  click(page,'quiz-opt-19-0');
  click(page,'quiz-next');
  assert.doesNotMatch(text(page,'quiz-recap'),/Incorrect/);
  assert.match(text(page,'quiz-recap'),/Correct after a retry \(1\): 20/);
  click(page,'quiz-resume');
  assert.equal(el('quiz-q-0').hidden,false);
  assert.equal(el('quiz-next').disabled,true);
});

test('twenty misses finish the quiz without trapping the learner or inflating the score', () => {
  const page=boot('ja');
  click(page,'tab-quiz');
  const ctx=vm.createContext({});
  vm.runInContext(read('content.js'),ctx);
  for (const [i,{correct}] of ctx.RotaryContent.quiz('ja').entries()) {
    click(page,'quiz-opt-'+i+'-'+((correct+1)%3));
    click(page,'quiz-next');
  }
  assert.equal(text(page,'quiz-progress-text'),'0問正解');
  assert.equal(text(page,'quiz-recap'),'不正解（20問）：問1〜20');
  assert.equal(text(page,'quiz-resume'),'問1を解き直す');
  click(page,'quiz-resume');
  click(page,'quiz-opt-0-1');
  assert.match(text(page,'quiz-score'),/初回で正解：0問.*解き直して正解：1問/);
});

function gradedQuiz(lang,missed) {
  const page=boot(lang);
  click(page,'tab-quiz');
  const answers=page.viewport.RotaryContent.quiz(lang);
  for (const [i,{correct}] of answers.entries()) {
    click(page,'quiz-opt-'+i+'-'+(missed.includes(i+1) ? (correct+1)%3 : correct));
    click(page,'quiz-next');
  }
  return page;
}

for (const lang of ['ja','en']) {
  test('review skips solved questions and returns to the updated score in '+lang,()=>{
    const numbers=[1,7,17,20], page=gradedQuiz(lang,numbers);
    const answers=page.viewport.RotaryContent.quiz(lang), ja=lang==='ja';
    const el=id=>page.elements.get(id);
    assert.match(page.markup().split('id="quiz-title"')[1].split('</p>')[0],ja?/比較.*ピンタンブラー錠/:/pin tumbler lock.*comparison/);
    assert.equal(text(page,'quiz-resume'),ja?'問1を解き直す':'Retry question 1');
    click(page,'quiz-resume');
    for (const [position,n] of numbers.entries()) {
      const q=n-1, next=numbers[position+1];
      assert.equal(el('quiz-q-'+q).hidden,false);
      assert.equal(el('quiz-remaining').hidden,false);
      assert.equal(el('quiz-picker').hidden,true);
      assert.ok(text(page,'quiz-remaining').includes(ja?'残り'+(4-position)+'問':(4-position)+' left'));
      if (next) {
        assert.equal(el('quiz-prev').disabled,false);
        assert.equal(text(page,'quiz-prev'),ja?'結果に戻る':'Back to results');
      }
      click(page,'quiz-opt-'+q+'-'+answers[q].correct);
      assert.equal(text(page,'quiz-next'),next
        ? (ja?'次の不正解へ（問'+next+'）':'Next missed question (Q'+next+')')
        : (ja?'結果に戻る':'Back to results'));
      click(page,'quiz-next');
    }
    assert.equal(el('quiz-recap').hidden,false);
    assert.equal(el('quiz-resume').hidden,true);
    assert.equal(el('quiz-remaining').hidden,true);
    assert.equal(el('quiz-picker').hidden,false);
    assert.match(text(page,'quiz-score'),ja?/全問正解.*初回で正解：16問.*解き直して正解：4問/:/All solved.*first try: 16.*retry: 4/);
    assert.equal(text(page,'quiz-recap'),ja?'解き直して正解（4問）：問1・7・17・20':'Correct after a retry (4): 1, 7, 17, 20');
  });
}

test('a second miss can be skipped, then retried without revisiting correct answers',()=>{
  const page=gradedQuiz('ja',[1,7,17]);
  click(page,'quiz-resume');
  click(page,'quiz-opt-0-0');
  assert.equal(page.elements.get('quiz-q-0').dataset.result,'again');
  assert.equal(text(page,'quiz-next'),'保留して問7へ');
  click(page,'quiz-next');
  click(page,'quiz-opt-6-0');
  assert.equal(text(page,'quiz-next'),'次の不正解へ（問17）');
  click(page,'quiz-next');
  assert.equal(text(page,'quiz-next'),'保留して結果に戻る');
  click(page,'quiz-next');
  assert.match(text(page,'quiz-recap'),/^不正解（2問）：問1・17\n解き直して正解（1問）：問7$/);
  click(page,'quiz-resume');
  assert.equal(page.elements.get('quiz-q-0').dataset.result,'again');
  click(page,'quiz-opt-0-1');
  click(page,'quiz-next');
  click(page,'quiz-opt-16-1');
  click(page,'quiz-next');
  assert.match(text(page,'quiz-score'),/全問正解.*初回で正解：17問.*解き直して正解：3問/);
});

test('review and results survive card visits, language changes and undoing a restart',()=>{
  const page=gradedQuiz('ja',[1,7,20]);
  const back=()=>page.listeners.get('panel-learn:click')({target:{closest(){return true;}},preventDefault(){}});
  page.listeners.get('quiz-review-19:click')({preventDefault(){}});
  assert.equal(text(page,'theory-back-18'),'← 結果に戻る');
  click(page,'language');
  assert.equal(text(page,'theory-back-18'),'← Back to results');
  back();
  assert.equal(page.elements.get('quiz-recap').hidden,false);
  assert.equal(text(page,'quiz-recap'),'Incorrect (3): 1, 7, 20');
  click(page,'quiz-resume');
  click(page,'quiz-opt-0-1');
  click(page,'quiz-next');
  page.listeners.get('quiz-review-6:click')({preventDefault(){}});
  assert.equal(text(page,'theory-back-06'),'← Back to question 7');
  back();
  assert.equal(text(page,'quiz-next'),'Skip to Q20');
  click(page,'quiz-reset');
  assert.equal(page.elements.get('quiz-remaining').hidden,true);
  assert.equal(text(page,'quiz-next'),'Next question →');
  click(page,'language');
  click(page,'quiz-reset');
  assert.equal(page.elements.get('quiz-q-6').hidden,false);
  assert.equal(text(page,'quiz-next'),'保留して問20へ');
  assert.match(text(page,'quiz-remaining'),/残り2問.*問7・20/);
  click(page,'quiz-prev');
  assert.equal(page.elements.get('quiz-recap').hidden,false);
  assert.equal(text(page,'quiz-resume'),'問7を解き直す');
  click(page,'quiz-reset');
  click(page,'quiz-opt-0-1');
  click(page,'quiz-next');
  assert.equal(page.elements.get('quiz-q-1').hidden,false);
  assert.equal(text(page,'quiz-reset'),'最初からやり直す');
});

test('results leave the next step to the summary, including after review',()=>{
  for(const lang of ['ja','en']) {
    const page=gradedQuiz(lang,[1]);
    const el=id=>page.elements.get(id);
    assert.equal(el('quiz-actions').hidden,true);
    assert.equal(el('quiz-results-title').hidden,false);
    assert.equal(el('quiz-storage').hidden,false);
    assert.equal(el('quiz-resume').hidden,false);
    click(page,'quiz-resume');
    assert.equal(el('quiz-actions').hidden,false);
    assert.equal(el('quiz-results-title').hidden,true);
    assert.equal(el('quiz-storage').hidden,true);
    click(page,'quiz-opt-0-1');
    click(page,'quiz-next');
    assert.equal(el('quiz-actions').hidden,true);
    assert.equal(el('quiz-title').hidden,true);
    assert.equal(el('quiz-resume').hidden,true);
    assert.equal(el('quiz-results-title').hidden,false);
    click(page,'quiz-reset');
    assert.equal(el('quiz-actions').hidden,false);
  }
});

test('resume skips solved questions between unanswered ones',()=>{
  const page=boot('en');
  click(page,'tab-quiz');
  for (const q of [1,19]) {
    page.listeners.get('quiz-index:change')({target:{value:String(q)}});
    click(page,'quiz-opt-'+q+'-0');
  }
  click(page,'quiz-next');
  assert.equal(text(page,'quiz-resume'),'Go to question 1');
  click(page,'quiz-resume');
  assert.equal(page.elements.get('quiz-remaining').hidden,true);
  click(page,'quiz-opt-0-1');
  assert.equal(text(page,'quiz-next'),'Next unanswered (Q3)');
  assert.equal(page.elements.get('quiz-next').disabled,false);
  click(page,'quiz-next');
  assert.equal(page.elements.get('quiz-q-2').hidden,false);
  assert.equal(page.elements.get('quiz-next').disabled,true);
});

test('the last outstanding answer goes straight to results even in the middle of the quiz',()=>{
  for (const lang of ['ja','en']) for(const correctLast of [true,false]) {
    const page=boot(lang), answers=page.viewport.RotaryContent.quiz(lang);
    click(page,'tab-quiz');
    for(const [i,a] of answers.entries()) {
      if(i===9) continue;
      page.listeners.get('quiz-index:change')({target:{value:String(i)}});
      click(page,'quiz-opt-'+i+'-'+a.correct);
    }
    click(page,'quiz-next');
    click(page,'quiz-resume');
    assert.equal(page.elements.get('quiz-q-9').hidden,false);
    assert.equal(text(page,'quiz-prev'),lang==='ja'?'あとで答える':'Answer later');
    click(page,'quiz-prev');
    assert.equal(page.elements.get('quiz-recap').hidden,false);
    click(page,'quiz-resume');
    assert.equal(page.elements.get('quiz-q-9').hidden,false);
    click(page,'quiz-opt-9-'+((answers[9].correct+(correctLast?0:1))%3));
    assert.equal(text(page,'quiz-next'),lang==='ja'?'結果を見る':'See results');
    click(page,'quiz-next');
    assert.equal(page.elements.get('quiz-recap').hidden,false);
    assert.equal(page.elements.get('quiz-resume').hidden,correctLast);
    assert.equal(page.elements.get('quiz-q-10').hidden,true);
  }
});

for(const lang of ['ja','en']) {
  test('short tool insertion, stop, separate outcome and reset ('+lang+')',()=>{
    const page=boot(lang,{reduce:true});
    const activate=id=>click(page,id);
    for(const id of ['tab-tool','tool-kind-force','force-kind-0']) activate(id);
    const phase=name=>assert.equal(page.elements.get('turn-demo').dataset.phase,name);
    const progress=value=>page.listeners.get('turn-progress:input')({target:{value}});
    phase('insert');
    progress(20);
    assert.equal(page.drawn.at(-1).insertion,.5);
    assert.equal(page.drawn.at(-1).angle,0);
    activate('turn-next'); phase('turn');
    assert.equal(page.drawn.at(-1).insertion,1);
    activate('turn-next'); phase('stop');
    const held=page.drawn.at(-1);
    progress(69);
    assert.ok(page.drawn.at(-1).cursor>held.cursor);
    assert.equal(page.drawn.at(-1).angle,held.angle);
    progress(80); phase('slip');
    assert.ok(page.drawn.at(-1).angle>held.angle && page.drawn.at(-1).angle<90);
    activate('turn-next'); phase('end');
    assert.equal(page.drawn.at(-1).angle,90);
    assert.ok(page.elements.get('force-comparison').hidden);
    activate('turn-compare');activate('force-phase-2');
    assert.equal(page.elements.get('force-comparison').hidden,false);
    phase('end');
    activate('turn-next');phase('stop');
    activate('turn-reset');phase('insert');
    progress(90);
    activate('force-kind-1');
    assert.ok(page.elements.get('turn-demo').hidden);
    activate('force-kind-0');phase('insert');
    assert.ok(page.elements.get('force-comparison').hidden);
    assert.equal(page.elements.get('turn-progress').value,'0');
  });
}
test('a rapid drag stops at the bar, cancellation rolls back and a tap never advances',()=>{
  const page=boot('ja',{rect:id=>({left:0,top:0,width:id==='turn-side'?640:380,height:354})});
  for(const id of ['tab-tool','tool-kind-force','force-kind-0'])click(page,id);
  const at=(id,type,clientX,clientY,pointerId=1)=>page.listeners.get('turn-'+id+':pointer'+type)({
    clientX,clientY,pointerId,button:0,preventDefault(){},target:{closest(){return true;}}
  });
  const position=()=>Number(page.elements.get('turn-progress').value);
  for(const [id,value] of [['side',39],['front',99]]) {
    page.listeners.get('turn-progress:input')({target:{value}});
    at(id,'down',170,30);at(id,'up',170,30);
    assert.equal(position(),value);
  }
  click(page,'turn-reset');
  at('front','down',190,20);at('front','up',347,177);
  assert.equal(position(),0);
  at('side','down',50,170);at('side','move',110,170,2);
  assert.equal(position(),0);
  at('side','move',110,170);
  assert.ok(position()>0 && position()<40);
  at('side','cancel',110,170);
  assert.equal(position(),0);
  at('side','down',50,170);at('side','up',200,170);
  assert.equal(position(),40);
  at('front','down',190,20);at('front','up',347,177);
  assert.equal(position(),60);
  at('front','down',268,41);at('front','move',313,82);
  assert.ok(position()>60 && position()<100);
  at('front','up',347,177);
  assert.equal(position(),100);
  at('front','down',347,177);at('front','up',190,20);
  assert.equal(position(),40);
});

for (const lang of ['ja','en']) {
  test('a bent keyway opens deformed, independently of the motion and other views ('+lang+')',()=>{
    const page=boot(lang,{reduce:true});
    const activate=id=>click(page,id);
    const el=id=>page.elements.get(id);
    for(const id of ['tab-tool','tool-kind-force','force-kind-0','turn-next','turn-next'])activate(id);
    const progress=el('turn-progress').value;
    assert.equal(el('turn-demo').dataset.phase,'stop');
    activate('turn-compare');
    assert.equal(el('force-stage').dataset.view,'front');
    assert.equal(el('force-phase-2').tabIndex,0);
    assert.match(text(page,'force-title'),lang==='ja'?/変形/:/bent/);
    assert.equal(el('turn-progress').value,progress);
    activate('turn-reset');
    assert.equal(el('turn-progress').value,'0');
    assert.equal(el('force-phase-2').tabIndex,0);
    activate('force-phase-0');
    activate('turn-compare');
    assert.ok(el('force-comparison').hidden);
    activate('turn-compare');
    assert.equal(el('force-phase-2').tabIndex,0);
    activate('force-kind-1');
    assert.equal(el('force-stage').dataset.view,'stack');
    assert.equal(el('force-phase-0').tabIndex,0);
    activate('tool-kind-pick');
    assert.equal(el('tool-stage').dataset.view,'stack');
  });
}
test('the slide cue ends when rotation begins and returns on rewind',()=>{
  const page=boot('ja');
  for(const id of ['tab-tool','tool-kind-force','force-kind-0'])click(page,id);
  for(const value of [0,40,41,54,71,100,40,1]){
    page.listeners.get('turn-progress:input')({target:{value}});
    assert.equal(page.elements.get('turn-demo').dataset.slide,String(value<=40));
  }
});

for(const lang of ['ja','en']) {
  test(lang+' · hole saw and drill stay in sync across views, keyboard and pointer input',()=>{
    const page=boot(lang,{rect:id=>({left:0,top:0,width:id==='force-model'?470:640,height:664})});
    const el=id=>page.elements.get('force-'+id);
    const choose=id=>click(page,'force-'+id);
    const position=()=>Number(el('progress').value);
    const at=(id,type,clientX,pointerId=1)=>page.listeners.get('force-'+id+':pointer'+type)({
      clientX,pointerId,button:0,preventDefault(){},target:{closest(){return true;}}
    });
    for(const id of ['tab-tool','tool-kind-force','force-kind-1'])click(page,id);
    assert.equal(position(),-100);
    at('side','down',120);at('side','move',175,2);
    assert.equal(position(),-100);
    at('side','move',175);
    assert.equal(position(),-50);
    at('side','cancel',175);
    assert.equal(position(),-100);
    at('side','down',130);at('side','up',241);
    assert.equal(position(),0);
    assert.equal(el('phase-1').tabIndex,0);
    choose('view-front');
    at('model','down',220);at('model','up',272.5);
    assert.equal(position(),50);
    assert.equal(el('phase').dataset.partial,'true');
    assert.match(text(page,'force-title'),lang==='ja'?/途中/:/sliding/);
    choose('view-stack');
    assert.equal(position(),50);
    choose('phase-2');
    assert.equal(position(),100);
    assert.equal(el('phase').dataset.partial,'false');
    choose('kind-2');
    assert.equal(position(),0);
    const key=(n,key)=>page.listeners.get('force-phase-'+n+':keydown')({key,preventDefault(){}});
    key(0,'ArrowLeft');
    assert.equal(position(),-100);
    key(1,'ArrowRight');
    assert.equal(position(),0);
    page.listeners.get('force-progress:input')({target:{value:'47'}});
    assert.equal(el('phase-2').tabIndex,0);
    assert.match(text(page,'force-title'),lang==='ja'?/外筒/:/groove/);
    at('side','down',300);at('side','up',200);
    assert.ok(position()<0);
    assert.equal(el('phase-1').tabIndex,0);
    assert.match(text(page,'force-title'),lang==='ja'?/バー/:/bar/);
    choose('kind-0');
    assert.equal(el('playback').hidden,true);
    choose('kind-2');
    assert.equal(position(),0);
  });
}

test('only the lower pick pushes, down on a left disc and up on a right disc',()=>{
  for(const lang of ['ja','en'])for(let i=0;i<9;i++){
    const {page,emit,draw}=toolGesturePage(lang,'below');
    click(page,'tool-groove-none');
    const sign=page.viewport.RotaryCore.LOCK.sides[i]==='L'?1:-1;
    const depth=()=>draw().model.discs[i].depth;
    click(page,'tool-tension');
    page.listeners.get('tool-disc:change')({target:{value:String(i)}});
    assert.ok(text(page,'tool-drag-note').endsWith(sign>0?'↓':'↑'));
    for (const [kind,travel] of [['slide',20],['slide',-20],['pick',-sign*20],['pick',sign*8]]){
      emit('pointerdown',0,0,kind);
      emit('pointermove',0,travel,kind);
      assert.equal(depth(),5);
      emit('pointerup',0,travel,kind);
      assert.equal(depth(),5);
    }
    emit('pointerdown');
    emit('pointermove',0,sign*20);
    assert.equal(depth(),4);
    assert.equal(draw().gesture.previewed,true);
    emit('pointermove',0,0);
    assert.equal(depth(),5);
    emit('pointerup',0,sign*20);
    assert.equal(depth(),4);
    assert.equal(draw().selected,i);
  }
});

test('the guide above the controls follows the active setting and the drawing',()=>{
  for (const lang of ['ja','en']) {
    const page=boot(lang,{reduce:true});
    click(page,'tab-tool');
    const el=id=>page.elements.get(id);
    const note=()=>text(page,'tool-drag-note');
    for (const mode of ['none','all','trap']) {
      click(page,'tool-groove-'+mode);
      for (const id of ['path-a','step-a']) assert.equal(el(id).hidden,mode==='none');
      for (const id of ['path-trap','step-trap']) assert.equal(el(id).hidden,mode!=='trap');
    }
    click(page,'tool-tension');
    for (let i=0;i<60;i++) {
      const {action,index}=page.drawn.at(-1).cue;
      if (action==='turn') break;
      assert.ok(action==='push'||action==='next');
      if (action==='next') assert.ok(note().includes(String(index+1)));
      click(page,'tool-'+action);
    }
    assert.equal(el('compare-cuts').hidden,true);
    click(page,'tool-turn');
    assert.equal(el('compare-cuts').hidden,false);
    for (let i=0;i<9;i++) {
      page.listeners.get('tool-disc:change')({target:{value:String(i)}});
      const compare=page.drawn.at(-1).cue.action==='compare';
      assert.equal(/別の番号|another disc/.test(text(page,'tool-body')),compare);
      if(compare) assert.match(note(),/溝を比較|compare cuts/);
    }
    click(page,'tool-hints');
    assert.ok(el('compare-cuts').hidden && el('tool-steps').hidden);
    assert.doesNotMatch(note(),/溝を比較|compare cuts/);
  }
});

test('the upper hint switches to restart when the drawing shows an overshoot',()=>{
  for (const lang of ['ja','en']) {
    const page=boot(lang);
    click(page,'tab-tool'); click(page,'tool-tension');
    for (let i=0;i<4;i++) click(page,'tool-push');
    assert.equal(page.drawn.at(-1).cue.action,'restart');
    assert.ok(text(page,'tool-drag-note').includes(text(page,'tool-next')));
  }
});

function demoPlayer(lang,mode,reduce=false) {
  const frames=[];
  const motion={matches:reduce,addEventListener(type,listener){ this[type]=listener; }};
  const page=boot(lang,{frames,motion});
  click(page,'tab-tool');
  click(page,'tool-groove-'+mode);
  let cursor=0,time=0;
  const draw=()=>page.drawn.at(-1);
  const button=page.elements.get('tool-next');
  const toggle=()=>{ assert.equal(button.disabled,false); click(page,'tool-next'); };
  function tick() {
    time+=80;
    const end=frames.length;
    while (cursor<end) frames[cursor++]?.(time);
  }
  function until(done) {
    for (let i=0;i<1000;i++) {
      if (done(draw())) return;
      tick();
    }
    assert.fail('Demo did not reach the expected state');
  }
  return {page,draw,button,toggle,tick,until,motion};
}

test('the demo plays all three settings through the normal model and stops at the open position',()=>{
  for (const [lang,mode,reduce] of [['ja','all',false],['en','none',true],['en','trap',false]]) {
    const {page,button,draw,toggle,tick,until}=demoPlayer(lang,mode,reduce);
    assert.equal(button.dataset.demo,'start');
    toggle();
    let compared=false;
    until(()=>{
      compared ||= !page.elements.get('compare-cuts').hidden;
      return button.dataset.demo==='replay';
    });
    assert.equal(compared,mode==='trap');
    const poses=page.drawn;
    assert.equal(poses.some(p=>p.model.blocked),mode==='trap');
    for (const kind of ['slide','pick','wrench']) assert.equal(poses.some(p=>p.gesture?.kind===kind),!reduce);
    assert.equal(poses.some(p=>p.angle>30 && p.angle<90),!reduce);
    assert.ok(poses.every(p=>!p.model.over));
    assert.ok(draw().model.open && draw().angle===90);
    assert.equal(draw().model.alignedCount,9);
    const end=poses.length;
    for (let i=0;i<40;i++) tick();
    assert.equal(poses.length,end);
    toggle();
    assert.equal(button.dataset.demo,'pause');
    assert.equal(draw().angle,0);
    assert.equal(draw().model.alignedCount,0);
  }
});

test('the demo can pause inside a gesture and inside the final rotation without skipping frames',()=>{
  const {button,draw,toggle,tick,until}=demoPlayer('ja','all');
  toggle();
  for (const wait of [p=>p.gesture?.kind==='pick' && p.gesture.lift>0, p=>p.angle>30 && p.angle<70]) {
    until(wait);
    const before=draw();
    toggle();
    assert.equal(button.dataset.demo,'resume');
    for (let i=0;i<100;i++) tick();
    assert.equal(draw().angle,before.angle);
    assert.deepEqual(draw().gesture,before.gesture);
    toggle();
    assert.equal(button.dataset.demo,'pause');
  }
  until(p=>p.model.open);
  assert.equal(button.dataset.demo,'replay');
});

test('the demo returns to the disc view after comparison and honors a change to reduced motion',()=>{
  const {page,button,draw,toggle,until,motion}=demoPlayer('ja','trap');
  toggle();
  until(p=>p.model.blocked);
  const view=()=>page.elements.get('tool-stage').dataset.view;
  assert.equal(view(),'front');
  until(p=>p.gesture?.kind==='slide');
  assert.equal(view(),'stack');
  motion.matches=true;
  motion.change();
  assert.equal(button.dataset.demo,'resume');
  assert.ok(!draw().gesture);
  const start=page.drawn.length;
  toggle();
  until(p=>p.model.open);
  assert.equal(view(),'front');
  assert.ok(page.drawn.slice(start).every(p=>!p.gesture && p.displayAngle===undefined));
});

test('manual control, tab changes and new settings cannot leave a demo running in the background',()=>{
  const {page,draw,button,toggle,tick,until}=demoPlayer('en','trap');
  click(page,'tool-hints');
  toggle();
  until(p=>p.selected>0);
  click(page,'tab-disc');
  for (let i=0;i<100;i++) tick();
  click(page,'tab-tool');
  assert.equal(button.dataset.demo,'resume');
  assert.equal(draw().cue,null);
  toggle();
  tick();
  page.listeners.get('tool-disc:change')({target:{value:'4'}});
  assert.equal(button.dataset.demo,'');
  const manual=draw();
  assert.equal(manual.selected,4);
  for (let i=0;i<100;i++) tick();
  assert.equal(draw(),manual);
  click(page,'tool-tension');
  toggle();
  until(p=>p.selected>0);
  click(page,'tool-groove-all');
  assert.equal(button.dataset.demo,'start');
  const reset=draw();
  for (let i=0;i<100;i++) tick();
  assert.equal(draw(),reset);
  assert.equal(reset.angle,0);
});

test('top and lower projections use opposite arrows and keep the same selected disc and depth',()=>{
  for (const lang of ['ja','en']) for (let i=0;i<9;i++) {
    const {page,emit,draw}=toolGesturePage(lang,'above');
    click(page,'tool-view-top');
    click(page,'tool-groove-none');
    click(page,'tool-tension');
    page.listeners.get('tool-disc:change')({target:{value:String(i)}});
    const sign=page.viewport.RotaryCore.LOCK.sides[i]==='L'?-1:1;
    const depth=()=>draw().model.discs[i].depth;
    click(page,'tool-view-stack');
    assert.ok(text(page,'tool-drag-note').endsWith(sign>0?'↑':'↓'));
    click(page,'tool-view-top');
    assert.equal(draw().topView,true);
    assert.ok(text(page,'tool-drag-note').endsWith(sign>0?'↓':'↑'));
    emit('pointerdown');
    emit('pointermove',0,-sign*20);
    emit('pointerup',0,-sign*20);
    assert.equal(depth(),5);
    emit('pointerdown');
    emit('pointermove',0,sign*20);
    assert.equal(draw().gesture.previewed,true);
    emit('pointerup',0,sign*20);
    click(page,'tool-view-stack');
    assert.equal(draw().topView,false);
    assert.equal(draw().selected,i);
    assert.equal(depth(),4);
  }
});

test('the demo respects the chosen view and a blocked turn never confirms all nine discs',()=>{
  for (const reduced of [false,true]) {
    const {page,draw,toggle,until,button}=demoPlayer('ja','trap',reduced);
    toggle();
    assert.equal(draw().topView,true);
    until(p=>p.model.blocked);
    assert.equal(draw().confirmed,false);
    until(p=>p.model.canTurn && !p.model.open);
    assert.equal(text(page,'tool-title'),'B溝の手応え：9/9枚');
    assert.equal(draw().confirmed,false);
    until(()=>button.dataset.demo==='replay');
    assert.equal(draw().confirmed,true);
    // The plug is turned: tension stays until it is turned back.
    click(page,'tool-tension');
    assert.equal(draw().model.open,true);
    click(page,'tool-turn');
    until(()=>page.elements.get('tool-tension').disabled===false);
    click(page,'tool-tension');
    assert.equal(draw().confirmed,false);
    click(page,'tool-view-stack');
    toggle();
    assert.equal(draw().topView,false);
  }
});

test('compact guide counts only the stages present for the selected setting',()=>{
  for (const [mode,count] of [['none',3],['all',4],['trap',5]]) {
    const {page,draw,toggle,until}=demoPlayer('en',mode,true);
    const stage=id=>page.elements.get('path-'+id).dataset.progress;
    assert.equal(stage('tension'),`1/${count}`);
    toggle();
    if (mode!=='none') {
      until(p=>p.model.firstPass && p.model.shallow>0);
      assert.equal(stage('a'),`2/${count}`);
    }
    until(()=>draw().model.apparent===9);
    assert.equal(stage('turn'),mode==='none'?'3/3':`4/${count}`);
    if (mode==='trap') {
      until(p=>p.model.blocked);
      assert.equal(stage('trap'),'5/5');
    }
  }
});

test('the fixed disc examples precede the adjacent-depth calculator in both languages',()=>{
  for(const lang of ['ja','en']){
    const page=boot(lang);
    click(page,'tab-count');
    const panel=page.markup().split('<details id="count-advanced">')[1].split('</details>')[0];
    const ids=['gate-wide','gate-double','gate-depths','group-example','group-experiment'];
    const pos=ids.map(id=>panel.indexOf('id="'+id+'"'));
    assert.ok(pos.every((n,i)=>n>=0 && (i===0 || n>pos[i-1])));
    assert.match(panel,lang==='ja'?/段差1と3/:/Depths 1 and 3/);
    assert.match(panel,lang==='ja'?/同じ幅でも深さは半分/:/as wide as B but only half as deep/);
    assert.match(panel,lang==='ja'?/隣り合う段差/:/adjacent depths/);
    assert.equal(text(page,'group-total'),'301,327,047');
  }
});

for(const lang of ['ja','en']){
  for(const [kind,name] of [[1,'hole saw'],[2,'drill']]){
    test(lang+' · '+name+' uses the main motion controls independently of the comparison',()=>{
      const page=boot(lang,{reduce:true});
      const el=id=>page.elements.get(id);
      const press=id=>click(page,id);
      const progress=()=>Number(el('turn-progress').value);
      for(const id of ['tab-tool','tool-kind-force','force-kind-'+kind])press(id);
      assert.equal(el('turn-demo').hidden,true);
      assert.equal(el('cut-demo').hidden,false);
      assert.equal(el('force-comparison').hidden,true);
      assert.equal(el('turn-progress').value,'0');
      for(const expected of [40,60,100,60]){
        const before=page.drawn.length;
        press('turn-next');
        assert.equal(progress(),expected);
        assert.ok(page.drawn.length>before);
        assert.ok(text(page,'turn-state').trim());
        assert.ok(text(page,'turn-next').trim());
        assert.equal(el('force-comparison').hidden,true);
      }
      press('turn-compare');
      assert.equal(el('force-comparison').hidden,false);
      assert.equal(progress(),60);
      press('force-phase-2');
      assert.equal(progress(),60);
      const comparison=el('force-progress').value;
      page.listeners.get('turn-progress:input')({target:{value:'83'}});
      assert.equal(progress(),83);
      assert.equal(el('force-progress').value,comparison);
      press('turn-reset');
      assert.equal(progress(),0);
      assert.equal(el('force-progress').value,comparison);
      press('turn-compare');
      assert.equal(el('force-comparison').hidden,true);
      press('turn-next');
      press('force-kind-0');
      assert.equal(el('turn-demo').hidden,false);
      assert.equal(el('cut-demo').hidden,true);
      assert.equal(progress(),0);
    });

    test(lang+' · '+name+' side and front drags respect the pause and restore cancelled moves',()=>{
      const page=boot(lang,{reduce:true,rect:id=>({left:0,top:0,width:id==='cut-side'?640:380,height:354})});
      for(const id of ['tab-tool','tool-kind-force','force-kind-'+kind])click(page,id);
      const at=(view,event,clientX,clientY,pointerId=1)=>page.listeners.get('cut-'+view+':pointer'+event)({
        clientX,clientY,pointerId,button:0,isPrimary:true,preventDefault(){},target:{closest(){return true;}}
      });
      const progress=()=>Number(page.elements.get('turn-progress').value);
      at('front','down',190,20);at('front','up',347,177);
      assert.equal(progress(),0);
      at('side','down',50,170);at('side','move',110,170,2);
      assert.equal(progress(),0);
      at('side','move',110,170);
      assert.ok(progress()>0 && progress()<40);
      at('side','cancel',110,170);
      assert.equal(progress(),0);
      at('side','down',50,170);at('side','up',200,170);
      assert.equal(progress(),40);
      at('front','down',190,20);at('front','up',347,177);
      assert.equal(progress(),60);
      at('front','down',268,41);at('front','move',313,82);
      assert.ok(progress()>60 && progress()<100);
      at('front','cancel',313,82);
      assert.equal(progress(),60);
      at('front','down',268,41);at('front','up',347,177);
      assert.equal(progress(),100);
      at('front','down',347,177);at('front','up',190,20);
      assert.equal(progress(),40);
    });
  }
  test(lang+' · changing the drill example restarts the main motion in both directions',()=>{
    const page=boot(lang,{reduce:true});
    for(const id of ['tab-tool','tool-kind-force','force-kind-2','drill-case-bar'])click(page,id);
    for(const target of ['wall','bar']){
      click(page,'turn-next');
      click(page,'turn-next');
      assert.equal(page.elements.get('turn-progress').value,'60');
      click(page,'drill-case-'+target);
      assert.equal(page.elements.get('turn-progress').value,'0');
      assert.equal(page.elements.get('cut-demo').hidden,false);
      assert.equal(page.elements.get('force-comparison').hidden,true);
    }
  });
}

for (const lang of ['ja','en']) {
  test(lang+' · each group has a different candidate and changing keys only tilts that candidate',()=>{
    const page=boot(lang),el=id=>page.elements.get(id);
    click(page,'tab-count');
    const join=(i,v)=>page.listeners.get('join-'+i+':change')({target:{checked:v}});
    const model=i=>el('candidate-disc-'+i).dataset.example;
    const candidates=()=>Array.from({length:5},(_,i)=>i).filter(i=>!el('candidate-'+i).hidden).map(model);
    join(4,true);
    assert.deepEqual(candidates(),[
      {group:[0],depth:0,lang},{group:[1,2],depth:1,lang},{group:[3,4],depth:3,lang}
    ]);
    assert.equal(text(page,'group-total'),'215,233,605');
    assert.equal(el('group-shape-0').tabIndex,-1);
    const fixed=model(0),last=model(2);
    click(page,'group-shape-2');
    assert.equal(model(0),fixed);
    assert.equal(model(2),last);
    assert.equal(model(1).depth,2);
    assert.equal(el('group-shape-2').tabIndex,0);
    assert.equal(el('group-shape-1').tabIndex,-1);
    const keyboard=(d,key)=>page.listeners.get('group-shape-'+d+':keydown')({key,preventDefault(){}});
    keyboard(3,'End');
    assert.equal(model(2).depth,4);
    keyboard(2,'ArrowRight');
    assert.deepEqual(candidates().map(v=>v.depth),[0,2,4]);
    assert.equal(text(page,'group-total'),'215,233,605');
    click(page,'group-disc-2');
    assert.equal(candidates().length,5);
    click(page,'group-disc-1');
    assert.deepEqual(candidates().map(v=>v.depth),[0,2,4]);
    click(page,'count-one');
    assert.equal(text(page,'group-total'),'1,171,875');
    click(page,'group-reset');
    assert.deepEqual(candidates().map(v=>v.group),[[0],[1],[2],[3],[4]]);
    join(2,true);join(4,true);
    assert.deepEqual(candidates().map(v=>v.depth),[0,1,3]);
  });

  test(lang+' · the list of candidates follows every split, depth limit and empty slot',()=>{
    const page=boot(lang),el=id=>page.elements.get(id);
    click(page,'tab-count');
    const set=(id,value)=>page.listeners.get(id+':change')({target:{value:String(value)}});
    for(let mask=0;mask<16;mask++){
      for(let i=1;i<5;i++)page.listeners.get('join-'+i+':change')({target:{checked:Boolean(mask & (1<<(i-1)))}});
      for(let n=2;n<=5;n++){
        set('count-steps',n);
        const keys=[[0]];
        for(let i=1;i<n;i++){
          if(mask & (1<<(i-1)))keys.at(-1).push(i);
          else keys.push([i]);
        }
        for(let i=0;i<5;i++){
          assert.equal(el('candidate-'+i).hidden,i>=keys.length);
          assert.equal(el('group-shape-'+i).hidden,i>=n);
          if(i>=keys.length)continue;
          const data=el('candidate-disc-'+i).dataset.example;
          assert.deepEqual(data.group,keys[i]);
          assert.ok(keys[i].includes(data.depth));
          assert.equal(keys[i].filter(d=>el('group-shape-'+d).tabIndex===0).length,keys[i].length>1?1:0);
        }
      }
    }
    click(page,'group-shape-4');
    set('count-steps',3);
    assert.equal(el('candidate-disc-0').dataset.example.depth,0);
    set('count-steps',5);
    assert.equal(el('candidate-disc-0').dataset.example.depth,4);
    set('count-discs',0);
    assert.equal(el('group-experiment').hidden,true);
    set('count-discs',9);
    assert.equal(el('candidate-disc-0').dataset.example.depth,4);
  });
}

for(const lang of ['ja','en']){
  test(lang+' · drill reaches the back before any loss appears and scrubs in both directions',()=>{
    const page=boot(lang,{reduce:true});
    for(const id of ['tab-tool','tool-kind-force','force-kind-2'])click(page,id);
    const seek=value=>{
      page.listeners.get('turn-progress:input')({target:{value:String(value)}});
      return page.drawn.at(-1);
    };
    for(const wall of [false,true]){
      if(wall)click(page,'drill-case-wall');
      const stages=[[20,0],[40,0],[42,0],[44,0],[52,1/6],[60,1/3],[80,2/3],[100,1]];
      for(const [p,loss] of [...stages,...stages.reverse()]){
        const state=seek(p);
        assert.equal(state.wall,wall);
        assert.equal(state.kind,2);
        assert.equal(state.cut,loss);
        assert.equal(state.insertion,Math.min(1,p/40));
        assert.equal(state.cursor,Math.max(0,p-40)*1.5);
        if(p===40)assert.match(text(page,'turn-state'),lang==='ja'?/ガイドが奥で止まり/:/stopped at the back/);
        if(p===52)assert.match(text(page,'turn-state'),lang==='ja'?/刃だけが進みます/:/bit advances/);
      }
    }
  });
}


// ---- Fixes from the review of 2026-12-19.

// Traps: every disc at B or at its half cut, ready to try turning.
function trapReady(lang,options={}) {
  const page=boot(lang,options);
  const C=page.viewport.RotaryCore;
  click(page,'tab-tool'); click(page,'tool-groove-trap'); click(page,'tool-tension');
  C.LOCK.steps.forEach((step,i)=>{
    page.listeners.get('tool-disc:change')({target:{value:String(i)}});
    const target=step+([4,6].includes(i+1)?1:0);
    for(let k=target;k<C.REST;k++) click(page,'tool-push');
  });
  return page;
}

test('a half cut is drawn like a full cut until the first turn reveals it',()=>{
  for(const lang of ['ja','en']){
    const page=trapReady(lang,{reduce:true}), draw=()=>page.drawn.at(-1);
    const C=page.viewport.RotaryCore;
    for(const i of [3,5]){
      const d=draw().model.discs[i];
      assert.equal(d.aligned,true);
      assert.equal(d.under,'B');
      assert.equal(d.depth,C.LOCK.steps[i]);
      assert.equal(d.offset,0);
      assert.equal(d.room,C.CUT_DEPTH);
    }
    assert.equal(draw().model.discs.filter(d=>d.aligned).length,9);
    // The feedback still reads the model: two discs are not lined up.
    assert.equal(draw().model.alignedCount,7);
    click(page,'tool-turn');
    assert.equal(draw().model.blocked,true);
    assert.equal(text(page,'tool-title'),lang==='ja'?'半切り欠きで停止':'Plug stopped at a half cut');
    for(const i of [3,5]){
      assert.equal(draw().model.discs[i].under,'half');
      assert.equal(draw().model.discs[i].aligned,false);
    }
  }
});

test('tension cannot be released while the plug is turned',()=>{
  for(const lang of ['ja','en']){
    const page=preparedTools(lang,{reduce:true}), draw=()=>page.drawn.at(-1);
    click(page,'tool-turn');
    assert.equal(draw().model.open,true);
    assert.equal(page.elements.get('tool-tension').disabled,true);
    assert.equal(page.elements.get('tool-tension-note').hidden,false);
    click(page,'tool-tension');
    assert.equal(draw().model.open,true);
    click(page,'tool-turn');
    assert.equal(page.elements.get('tool-tension').disabled,false);
    assert.equal(page.elements.get('tool-tension-note').hidden,true);
    click(page,'tool-tension');
    assert.ok(draw().model.discs.every(d=>d.depth===5));
  }
  const stopped=trapReady('ja',{reduce:true});
  click(stopped,'tool-turn');
  assert.equal(stopped.elements.get('tool-tension').disabled,true);
});

test('a push from a stopped plug first shows the plug turning back',()=>{
  const frames=[];
  const page=trapReady('ja',{frames}), draw=()=>page.drawn.at(-1);
  let clock=0;
  const tick=()=>{ const k=frames.findLastIndex(Boolean); const cb=frames[k]; frames[k]=null; cb(clock+=50); };
  const run=()=>{ for(let i=0;i<200 && frames.some(Boolean);i++) tick(); };
  click(page,'tool-turn'); run();
  const stop=draw().angle;
  assert.ok(stop>10);
  page.listeners.get('tool-disc:change')({target:{value:'3'}});
  click(page,'tool-push');
  for(let i=0;i<4;i++) tick();
  assert.ok(draw().angle<stop && draw().angle>7, String(draw().angle));
  assert.equal(draw().model.discs[3].depth,2);
  assert.equal(text(page,'tool-title'),'内筒が戻っています');
  run();
  assert.ok(Math.abs(draw().angle-6.947)<.01);
  assert.equal(draw().model.discs[3].depth,1);
});

test('a drag past either end moves back as soon as the pointer turns',()=>{
  // The key.
  const page=boot('ja',{keyStage:true});
  click(page,'tab-key'); click(page,'key-B');
  page.elements.get('stack').dataset.keyScaleX='1';
  const key=(type,x)=>page.listeners.get('stack:pointer'+type)({clientX:x,clientY:0,pointerId:1,button:0,isPrimary:true,preventDefault(){},target:{closest:s=>s==='[data-key-drag]'?{}:null}});
  key('down',0); key('move',500);
  assert.equal(Number(data(page).insertion),1);
  key('move',490);
  assert.ok(Number(data(page).insertion)<1);
  key('up',490);
  // The section and the arc of the hole saw.
  const saw=boot('ja',{reduce:true,rect:id=>({left:0,top:0,width:id==='cut-side'?640:380,height:354})});
  for(const id of ['tab-tool','tool-kind-force','force-kind-1'])click(saw,id);
  const at=(view,event,clientX,clientY)=>saw.listeners.get('cut-'+view+':pointer'+event)({
    clientX,clientY,pointerId:1,button:0,isPrimary:true,preventDefault(){},target:{closest(){return true;}}});
  const progress=()=>Number(saw.elements.get('turn-progress').value);
  at('side','down',50,170); at('side','move',2000,170);
  assert.equal(progress(),40);
  at('side','move',1970,170);
  assert.ok(progress()<40);
  at('side','up',2000,170);
  assert.equal(progress(),40);
  click(saw,'turn-next');
  assert.equal(progress(),60);
  // Around the circle, centre (190, 177): more than half a turn never jumps back.
  const point=deg=>[190+150*Math.cos(deg*Math.PI/180),177+150*Math.sin(deg*Math.PI/180)];
  at('front','down',...point(-90));
  for(const deg of [-45,0,45,90,135,180,225]) at('front','move',...point(deg));
  assert.equal(progress(),100);
  at('front','move',...point(195));
  assert.equal(progress(),80);
  at('front','up',...point(195));
  // The damage comparison.
  click(saw,'turn-compare');
  const damage=saw.viewport.RotaryCore && saw.elements.get('force-progress');
  const hit=(type,x)=>saw.listeners.get('force-side:pointer'+type)({clientX:x,clientY:0,pointerId:2,button:0,isPrimary:true,preventDefault(){},target:{closest(){return true;}}});
  hit('down',0); hit('move',5000);
  assert.equal(damage.value,'100');
  hit('move',4980);
  assert.ok(Number(damage.value)<100);
  hit('up',4980);
  // The pick along the row of discs.
  const {emit,draw}=toolGesturePage();
  const d=page.viewport.RotaryDiagrams;
  const pitch=.5*d.STACK.sx*(page.viewport.RotaryCore.POSITIONS[1]-page.viewport.RotaryCore.POSITIONS[0])*d.TOOL_SIDE_SCALE;
  emit('pointerdown',0,0,null);
  emit('pointermove',20*pitch,0,null);
  assert.equal(draw().selected,8);
  emit('pointermove',19*pitch,0,null);
  assert.equal(draw().selected,7);
});

test('the English feedback after a push counts the steps moved',()=>{
  const page=boot('en');
  click(page,'tab-tool'); click(page,'tool-hints'); click(page,'tool-tension'); click(page,'tool-push');
  assert.equal(text(page,'tool-body'),'Disc 1 has moved 1 step.');
});

test('a vertical swipe over a solid scrolls the page and leaves the solid as it was',()=>{
  const page=boot('ja',{rect:()=>({left:0,top:0,width:300,height:300})});
  assert.equal(page.listeners.has('disc-solid:touchstart'),false);
  let prevented=false;
  page.listeners.get('disc-solid:touchmove')({cancelable:true,touches:[{}],preventDefault(){prevented=true;}});
  assert.equal(prevented,false);
  assert.match(read('style.css'),/\.solid-view\{touch-action:pan-y pinch-zoom;/);
  const last=()=>page.discDrawn.filter(d=>d.name==='disc').at(-1).state.q;
  const start=last();
  const ev=(type,x)=>page.listeners.get('disc-solid:pointer'+type)({type:'pointer'+type,pointerType:'touch',button:0,pointerId:3,clientX:x,clientY:150,preventDefault(){}});
  ev('down',150); ev('move',250);
  assert.notDeepEqual(last(),start);
  ev('cancel',250);
  assert.deepEqual(last(),start);
  ev('down',150); ev('move',250); ev('up',250);
  assert.notDeepEqual(last(),start);
});

test('the spoken result of an answer comes back after an undo and a language change',()=>{
  const page=boot('ja');
  click(page,'tab-quiz');
  click(page,'quiz-opt-0-0');
  const wrong=text(page,'quiz-feedback-0');
  assert.match(wrong,/^不正解です。ピンは上下2本/);
  click(page,'quiz-reset');
  assert.equal(text(page,'quiz-feedback-0'),'');
  click(page,'quiz-reset');
  assert.equal(text(page,'quiz-feedback-0'),wrong);
  click(page,'language');
  assert.match(text(page,'quiz-feedback-0'),/^Incorrect\. Think of each pair of pins/);
});
