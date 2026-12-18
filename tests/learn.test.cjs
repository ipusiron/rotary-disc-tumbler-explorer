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

const figures = ['pins', 'parts', 'spring', 'bar', 'steps', 'sides', 'cam', '', '', 'grooves', 'clicks', '', '', 'edges', '', '', '', 'detainer'];
for (const lang of ['ja', 'en']) {
  const html = T.learning(lang);
  const cards = cardsOf(html);
  test('Learn has the same eighteen illustrated lessons in four sections: ' + lang, () => {
    assert.equal(T.cardCount, 18);
    assert.equal(cards.length, T.cardCount);
    const groups = [...html.matchAll(/<section class="theory-group" aria-labelledby="theory-group-\d"[\s\S]*?<\/section>/g)];
    assert.deepEqual(groups.map(group => cardsOf(group[0]).length), [7, 6, 4, 1]);
    cards.forEach(([body, number], i) => {
      assert.equal(number, pad(i + 1));
      assert.match(body, new RegExp('id="theory-back-' + number + '" href="#panel-quiz" hidden'));
      if (figures[i]) {
        assert.match(body, /<svg class="theory-svg" data-example="[a-z]+" role="img" aria-label="[^"]+"><\/svg>/);
        assert.ok(body.includes('data-example="' + figures[i] + '"'));
      } else {
        assert.match(body, /<table class="card-table"><caption>[^<]+<\/caption>/);
        assert.match(body, /<th scope="row">/);
      }
    });
    const comparison = cards[16][0];
    assert.equal((comparison.match(/scope="rowgroup"/g) || []).length, 4);
    assert.equal((comparison.match(/scope="row"/g) || []).length, 16);
  });

  test('Learn links to each companion and all four public sources safely: ' + lang, () => {
    const links = [...html.matchAll(/<a href="(https?:[^"]+)"([^>]*)>/g)];
    assert.equal(links.length, 10);
    for (const [, url, attrs] of links) {
      assert.match(url, /^https:\/\/(ipusiron\.github\.io|www\.npa\.go\.jp|patents\.google\.com)\//);
      assert.match(attrs, /target="_blank" rel="noopener noreferrer"/);
    }
    assert.match(cards[0][0], /pin-tumbler-explorer\//);
    assert.match(cards[17][0], /disc-detainer-explorer\//);
    for (const id of ['pin-tumbler', 'disc-detainer', 'wafer-tumbler', 'master-keying']) {
      assert.ok(cards[16][0].includes('https://ipusiron.github.io/' + id + '-explorer/'));
    }
    for (const part of ['JP6282399B2/ja', 'b_b_1_main.html', 'tokkaihoubouhanseinouhyouji.pdf', 'pckokuji.pdf']) assert.ok(html.includes(part));
    assert.match(html, /IPUSIRON/);
    assert.match(html, lang === 'en' ? /Draft notice/ : /告示の試案/);
  });

  test('Learn reflects the groove pattern and the model counts: ' + lang, () => {
    const C = require('../core.js');
    const rows = [...cards[7][0].matchAll(/<tr><th scope="row">[^<]+<\/th>(.*?)<\/tr>/g)];
    assert.equal(rows.length, 3);
    for (const step of [0, 1, 2, 3, 4]) {
      const row = rows[step < 2 ? 0 : step < 4 ? 1 : 2];
      const cells = [...row[1].matchAll(/<td>([^<]+)<\/td>/g)].map(cell => cell[1]);
      const values = C.grooves(step);
      assert.deepEqual(cells, ['A', 'B', 'C'].map(key => values[key] ? (lang === 'en' ? 'Yes' : 'あり') : (lang === 'en' ? 'No' : 'なし')));
    }
    for (const k of [5, 9]) assert.ok(cards[14][0].includes((k ** C.COUNT).toLocaleString('en-US')));
    assert.match(cards[14][0], lang === 'en' ? /about 150 million/ : /約1億5千万通り/);
    assert.match(cards[14][0], lang === 'en' ? /unpublished/ : /公表されていません/);
  });
}

test('Learn explains the test ratings, ordinary terms and limits of the model', () => {
  const ja = textOf(T.learning('ja')), en = textOf(T.learning('en'));
  for (const term of ['シアライン', '閂（かんぬき）', 'ハの字', 'コイルバネ', '仕切板', '半切り欠き', '破錠（はじょう）', '超硬板',
    '耐かぎ穴壊し性能', '5分未満', '5分以上', '10分以上', '耐ピッキング性能は別', '動く方向', '内筒を止める部品']) assert.ok(ja.includes(term), term);
  assert.match(ja, /9枚とバー1本[\s\S]*上下に2本/);
  assert.match(ja, /3枚がB溝/);
  assert.match(en, /three discs line up at B/);
  assert.doesNotMatch(en, /[ぁ-んァ-ヶ一-龠]|colour|centre|behaviour|organis|recognis|metre\b|grey\b/i);
  assert.doesNotMatch(ja, /[ぁ-んァ-ヶー一-龠々（）、。] [A-Za-z0-9]|[A-Za-z0-9] [ぁ-んァ-ヶー一-龠々（）、。]/);
});

test('the spring question reviews the return of both discs on card 03, and the bar location is on 02', () => {
  for (const lang of ['ja','en']) {
    const cards = cardsOf(T.learning(lang)), quiz = T.quiz(lang);
    assert.equal(quiz[1].card, '03');
    assert.equal(quiz[2].card, '02');
    assert.match(cards[1][0], lang === 'ja' ? /内筒の下を手前から奥/ : /front to back under the plug/);
    assert.match(cards[2][0], lang === 'ja'
      ? /左のディスクは反時計回りに振れて背が右へ、右のディスクは時計回りに振れて背が左へ/
      : /left disc swings counterclockwise.*to the right.*right disc swings clockwise.*to the left/);
  }
});

test('lesson 04 moves from the bolt in the door to the separate bar in the cylinder', () => {
  for(const lang of ['ja','en']){
    const card=cardsOf(T.learning(lang))[3][0];
    assert.deepEqual([...card.matchAll(/data-example="([a-z]+)"/g)].map(m=>m[1]),['door','bar']);
    assert.match(card,lang==='ja'?/上から見る.*受け金具.*横から見る.*ロッキングバー/:/from above.*strike plate.*from the side.*locking bar/);
  }
});

for (const lang of ['ja','en']) {
  test('card 13 distinguishes lab ratings, cumulative survey answers and a determined intruder: ' + lang, () => {
    const card = cardsOf(T.learning(lang))[12][0];
    assert.match(card,lang==='ja' ? /5分から10分未満.*保証する表示ではありません/ : /less than 10 minutes.*cannot guarantee/);
    const survey = card.match(/<figure class="time-survey">(.+?)<\/figure>/)[1];
    assert.deepEqual([...survey.matchAll(/<meter [^>]*value="(\d+)"><\/meter><b>([\d.]+)%/g)].map(m=>[m[1],m[2]]),
      [['685','68.5'],['914','91.4']]);
    assert.match(survey,lang==='ja' ? /5分以内.*10分以内.*警察庁.*元泥棒.*5分以内の回答も含みます/ : /By 5 min.*By 10 min.*Former burglars.*National Police Agency.*includes the first 5/);
    assert.match(card,lang==='ja' ? /約7割.*5分が目安.*別の家.*時間稼ぎ/ : /7 in 10.*5-minute benchmark.*move on.*only buy time/);
    assert.equal(T.quiz(lang).filter(q=>q.card==='13').length,1);
  });
}

for (const lang of ['ja','en']) {
  test('tool links name their destination and announce a new tab on the button: ' + lang, () => {
    const html = T.learning(lang), cards = cardsOf(html);
    const notice = lang==='ja' ? '新しいタブで開く' : 'Open in a new tab';
    const groups = [[1,[133]],[17,[133,134,135,136]],[18,[134]]];
    assert.equal(html.split(notice).length-1,6);
    for (const [number,days] of groups) {
      const links = [...cards[number-1][0].matchAll(/<a href="https:\/\/ipusiron\.github\.io\/[^"]+"[^>]*>(.*?)<\/a>/g)];
      assert.equal(links.length,days.length);
      links.forEach(([link,body],i)=>{
        assert.match(link,/target="_blank" rel="noopener noreferrer"/);
        assert.ok(textOf(body).trim().startsWith('Day'+days[i]+' '));
        assert.ok(textOf(body).trim().endsWith(notice));
        assert.match(body,/<svg [^>]*aria-hidden="true"[^>]*focusable="false"/);
      });
    }
  });
}

for (const lang of ['ja','en']) {
  test('lesson menu shows the first and last card in each section, or one number for a single card: ' + lang, () => {
    const html = T.learning(lang);
    const menu = html.match(/<select id="lesson-menu"[^>]*>(.*?)<\/select>/)[1];
    const options = [...menu.matchAll(/<option value="(\d+)">([^<]+)<\/option>/g)];
    const sections = [...html.matchAll(/<section class="theory-group"[^>]*>(.*?)<\/section>/g)];
    assert.equal(options.length,sections.length);
    sections.forEach(([,body],i)=>{
      const [,id,label] = options[i];
      const title = body.match(/<h2 [^>]*id="theory-group-(\d+)">([^<]+)<\/h2>/);
      assert.equal(id,title[1]);
      const numbers = cardsOf(body).map(([,number])=>number);
      const ends = numbers.length===1 ? numbers : [numbers[0],numbers.at(-1)];
      assert.equal(label,ends.join(lang==='ja'?'〜':'–')+(lang==='ja'?'　':' ')+title[2]);
    });
  });
}
