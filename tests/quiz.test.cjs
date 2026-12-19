'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8');
const context = vm.createContext({});
vm.runInContext(read('content.js'), context);
const T = context.RotaryContent;
const pad = n => String(n).padStart(2, '0');
const textOf = html => html.replace(/<wbr>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&');
const cardsOf = html => [...html.matchAll(/<article class="card theory-card" id="theory-(\d\d)"[\s\S]*?<\/article>/g)];

for (const lang of ['ja', 'en']) {
  const answers = T.quiz(lang), html = T.quizPage(lang);
  test('Quiz has twenty three-choice questions in four sections: ' + lang, () => {
    assert.equal(answers.length, T.questionCount);
    assert.ok(answers.length >= 18 && answers.length <= 20);
    const items = [...html.matchAll(/<fieldset class="quiz-item" id="quiz-q-(\d+)"[^>]*>[\s\S]*?<\/fieldset>/g)];
    assert.equal(items.length, answers.length);
    assert.equal((html.match(/<section class="theory-group" aria-labelledby="quiz-group-\d"/g) || []).length, 4);
    const cards = new Set(cardsOf(T.learning(lang)).map(m => m[1]));
    answers.forEach(({ card, correct }, q) => {
      const [item, index] = items[q];
      assert.equal(Number(index), q);
      assert.ok(cards.has(card), 'review link for ' + q);
      assert.ok([0, 1, 2].includes(correct));
      assert.ok(item.includes('id="quiz-review-' + q + '" href="#theory-' + card + '"'));
      assert.match(item, /class="quiz-wrong"><span>[^<]{12,}<\/span>/);
      assert.match(item, /class="quiz-right"><b>[^<]+<\/b>[^<]+/);
      assert.match(item, /role="status" aria-live="polite"/);
      assert.equal((item.match(/class="quiz-option"/g) || []).length, 3);
      const choices = [...item.matchAll(/class="quiz-choice">(.*?)<\/span>/g)].map(m => textOf(m[1]).trim());
      assert.equal(new Set(choices).size, 3);
      assert.ok(choices.every(Boolean));
      for (let j = 0; j < 3; j++) assert.ok(item.includes('id="quiz-opt-' + q + '-' + j + '"'));
    });
    for (let i = 1; i <= T.cardCount; i++) assert.ok(answers.some(answer => answer.card === pad(i)));
  });

  test('Quiz distributes the correct answers without three of a kind: ' + lang, () => {
    const keys = answers.map(a => a.correct);
    for (let i = 2; i < keys.length; i++) assert.ok(!(keys[i] === keys[i - 1] && keys[i] === keys[i - 2]), 'question ' + (i + 1));
    for (const k of [0, 1, 2]) assert.ok(keys.filter(v => v === k).length >= 6, 'answer ' + k);
  });

  test('Quiz starts on one question and exposes at most ten controls: ' + lang, () => {
    const shown = html.replace(/<fieldset\b[^>]* hidden>[\s\S]*?<\/fieldset>/g, '');
    assert.equal((shown.match(/<fieldset class="quiz-item"/g) || []).length, 1);
    assert.match(shown, /id="quiz-q-0"/);
    const controls = shown.match(/<(button|input|select|summary)\b/g);
    assert.ok(controls.length <= 10);
  });
}

test('Quiz uses the same review cards and correct positions in both languages', () => {
  const key = list => list.map(({correct, card}) => ({correct, card}));
  assert.deepEqual(key(T.quiz('ja')), key(T.quiz('en')));
  const ja = T.quizPage('ja').replace(/<[^>]+>/g, ''), en = textOf(T.quizPage('en'));
  for (const term of ['5番の切り欠きだけ', '段差4', '半切り欠き', 'テンションを切ると', '7番', '超硬板', '5通り', '81通り', '公表された数']) {
    assert.ok(ja.includes(term), term);
  }
  assert.doesNotMatch(ja, /[ぁ-んァ-ヶー一-龠々（）、。] [A-Za-z0-9]|[A-Za-z0-9] [ぁ-んァ-ヶー一-龠々（）、。]/);
  assert.doesNotMatch(en, /[ぁ-んァ-ヶ一-龠]|colour|centre|behaviour|organis|recognis|metre\b|grey\b/i);
});

test('Quiz solutions for the model and the two counting exercises are verifiable', () => {
  const C = require('../core.js');
  const answers = T.quiz('ja');
  const items = [...T.quizPage('ja').matchAll(/<fieldset class="quiz-item"[^>]*>([\s\S]*?)<\/fieldset>/g)];
  const chosen = n => textOf([...items[n - 1][1].matchAll(/class="quiz-choice">(.*?)<\/span>/g)][answers[n - 1].correct][1]);
  const missed = C.sample(C.KEYS.A, 1).discs.filter(d => !d.aligned);
  assert.equal(missed.length, 1);
  assert.ok(chosen(4).includes(missed[0].index + '番'));
  assert.equal(chosen(5), '深さ' + C.LOCK.steps[4]);
  let state = C.updateTool(C.createToolState('all'), 'tension');
  const index = C.LOCK.steps.indexOf(4);
  for (let i = 0; i < 2; i++) state = C.updateTool(state, 'push', index);
  assert.equal(chosen(9), C.sampleTool(state).discs[index].under + '溝');
  assert.equal(chosen(12), (C.COUNT - 2) + '番');
  assert.equal(chosen(15), (2 * 3 - 1) + '通り');
  assert.equal(chosen(16), (9 ** 2) + '通り');
});

test('every second miss gives a distinct clue, with the same card and answer', () => {
  for(const lang of ['ja','en']){
    const html=T.quizPage(lang);
    const hints=[...html.matchAll(/class="quiz-wrong"><span>([^<]+)<\/span><\/p><p class="quiz-again">([^<]+)<\/p>/g)];
    assert.equal(hints.length,T.questionCount);
    assert.equal(new Set(hints.map(m=>m[2])).size,T.questionCount);
    for(const [,first,second] of hints) assert.notEqual(first,second);
    assert.match(hints[7][2],lang==='ja'?/「なし」/:/“No”/);
    assert.match(hints[8][2],lang==='ja'?/カード10の図/:/diagram on card 10/);
    assert.match(hints[16][2],lang==='ja'?/公表された数だけ/:/published figure alone/);
    assert.match(hints[4][1],/05/);
    assert.match(hints[4][2],/0.*4.*3/);
    assert.doesNotMatch(hints[4][1],/5番|disc 5/);
  }
});
