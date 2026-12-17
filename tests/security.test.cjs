'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const scripts = ['core.js', 'diagrams.js', 'disc-views.js', 'content.js', 'app.js'];

test('the page keeps its Content Security Policy and sends no referrer', () => {
  const html = read('index.html');
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  // Only local scripts and the local style sheet.
  for (const [, src] of html.matchAll(/<script[^>]*src="([^"]+)"/g)) assert.ok(scripts.includes(src), src);
  assert.doesNotMatch(html, /<script>(?!\s*<\/script>)|<style\b|\sstyle=|\son[a-z]+=/i);
  assert.doesNotMatch(html, /https?:\/\/(?!ipusiron\.github\.io)[^"]+\.(js|css)/);
});

test('no randomness, no network requests, and no new ways to inject HTML', () => {
  for (const name of scripts) {
    const source = read(name);
    assert.doesNotMatch(source, /Math\.random|fetch\(|XMLHttpRequest|WebSocket|sendBeacon|eval\(|new Function|document\.write|insertAdjacentHTML|outerHTML/, name);
    // No inline styles in the drawings either (the CSP allows only the style sheet).
    assert.doesNotMatch(source, /\.style\.|'style'/, name);
  }
  // The page is built once from a template; everything that changes later
  // goes in with textContent.
  const app = read('app.js');
  assert.equal((app.match(/\.innerHTML\s*=/g) || []).length, 1);
  for (const name of ['core.js', 'diagrams.js', 'disc-views.js', 'content.js']) assert.doesNotMatch(read(name), /innerHTML/, name);
});

test('only the language and the theme go into localStorage, under the rotary-disc- prefix', () => {
  const app = read('app.js');
  assert.deepEqual([...app.matchAll(/localStorage\.(\w+)\('([^']+)'/g)].map(m => m[1] + ' ' + m[2]), ['getItem rotary-disc-', 'setItem rotary-disc-']);
  assert.deepEqual([...new Set([...app.matchAll(/save\('(\w+)'\)/g)].map(m => m[1]))].sort(), ['lang', 'theme']);
  assert.deepEqual([...app.matchAll(/read\('(\w+)'/g)].map(m => m[1]), ['lang', 'theme']);
  // Every read and write is guarded.
  assert.match(app, /try \{ const value = localStorage\.getItem/);
  assert.match(app, /try \{ localStorage\.setItem/);
});

test('external links open safely', () => {
  const app = read('app.js');
  const links = [...app.matchAll(/<a href="(https:[^"]+)"([^>]*)>/g)];
  assert.ok(links.length >= 2);
  for (const [, href, rest] of links) assert.match(rest, /target="_blank" rel="noopener noreferrer"/, href);
});

test('help text is escaped before it goes into the template', () => {
  const content = read('content.js');
  assert.match(content, /function escape\(value\)/);
  assert.match(content, /'<li>' \+ pieces\(item\)\.map\(escape\)/);
  assert.match(content, /'<p>' \+ escape\(piece\)/);
});
