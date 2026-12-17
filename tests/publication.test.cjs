'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const published = ['index.html', 'app.js', 'core.js', 'diagrams.js', 'disc-views.js', 'content.js', 'style.css', 'README.md', 'README.en.md', 'package.json', 'scripts/capture-screenshots.py', 'scripts/capture-disc-tab.py'];

test('the page names the project and its planned address', () => {
  const html = read('index.html');
  assert.match(html, /<link rel="canonical" href="https:\/\/ipusiron\.github\.io\/rotary-disc-tumbler-explorer\/">/);
  assert.match(html, /<meta property="og:title" content="Rotary Disc Tumbler Explorer">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/ipusiron\.github\.io\/rotary-disc-tumbler-explorer\/">/);
  assert.match(read('app.js'), /https:\/\/github\.com\/ipusiron\/rotary-disc-tumbler-explorer/);
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'rotary-disc-tumbler-explorer');
  assert.equal(pkg.scripts.test, 'node --test tests/*.test.cjs');
  assert.deepEqual(Object.keys(pkg).filter(key => /dependencies/i.test(key)), []);
});

test('the meta description is the same Japanese sentence that app.js puts back on a language change', () => {
  const html = read('index.html');
  const meta = html.match(/<meta name="description" content="([^"]+)">/)[1];
  assert.ok(read('app.js').includes("U('" + meta + "'"), meta);
  const title = html.match(/<title>([^<]+)<\/title>/)[1];
  assert.equal(title, 'Rotary Disc Tumbler Explorer — 左右に振れるディスクとロッキングバーでわかるロータリーディスクタンブラー錠の仕組み');
  assert.ok(read('app.js').includes(title.split(' — ')[1]));
});

test('the help says what the model leaves out', () => {
  const content = read('content.js');
  for (const sentence of [
    '9枚のディスクを持つ架空の錠前です。',
    '寸法と角度は教材上の値で、実在の製品のものではありません。',
    '左右の並びと鍵は、この模型のために決めたものです。',
    '回る角度の90°は一例です。',
    'ばねの力と摩擦は計算していません。',
    '製品名、実物の鍵の値、分解の手順、道具の寸法、特定の錠前の開け方の練習法は扱いません。'
  ]) assert.ok(content.includes(sentence), sentence);
});

test('no name of the earlier tool is left behind', () => {
  for (const name of published) {
    assert.doesNotMatch(read(name), /WaferCore|WaferDiagrams|WaferContent/, name);
  }
});

test('no local paths or working notes in the published files', () => {
  for (const name of published.concat(fs.readdirSync(path.join(root, 'tests')).map(f => 'tests/' + f))) {
    const source = read(name);
    assert.doesNotMatch(source, /[A-Z]:[\\/](?:Users|try200|Dropbox|ipusiron)/i, name);
    // Words of the working notes, built from code points so that this file does not contain them.
    const words = [[0x55,0x39], [0x4d,0x49,0x57,0x41], [0x7f8e,0x548c], [0x6e1a], [0x672c, 0x4eba], [0x8a66, 0x4f5c], [0x30d7, 0x30ed, 0x30c8, 0x30bf, 0x30a4, 0x30d7], [0x751f, 0x5f92, 0x5f79]].map(c => String.fromCharCode(...c));
    assert.doesNotMatch(source, new RegExp(words.join('|')), name);
  }
});
