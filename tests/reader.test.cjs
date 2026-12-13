const { test } = require('node:test');
const assert = require('node:assert/strict');
const reader = require('../static/reader.js');

test('source headings, emphasis, lists, and blockquotes become readable markup', () => {
  const html = reader.render('# Architecture\n\n**Monument:** *Maladevi*\n\n- Sandstone\n- Nagara\n\n> Source statement');
  assert.match(html, /<h3>Architecture<\/h3>/);
  assert.match(html, /<strong>Monument:<\/strong>/);
  assert.match(html, /<em>Maladevi<\/em>/);
  assert.match(html, /<ul><li>/);
  assert.match(html, /<blockquote><p>Source statement/);
});

test('complete tables and chunked table excerpts retain every value', () => {
  const complete = reader.render('| Feature | Dimension |\n| --- | --- |\n| **Hall** | 10 m |\n| Sanctum | 3 pillars |');
  assert.match(complete, /<thead>/);
  assert.match(complete, /<strong>Hall<\/strong>/);
  assert.match(complete, /<td>10 m<\/td>/);
  const partial = reader.render('| Shikhara | **Navandaka** |\n| Site | Gyaraspur |');
  assert.match(partial, /Source table excerpt/);
  assert.match(partial, /<td><strong>Navandaka<\/strong><\/td>/);
  assert.match(partial, /<td>Gyaraspur<\/td>/);
});

test('raw HTML and unsafe links cannot execute in the reading pane', () => {
  const html = reader.render('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[Unsafe](javascript:alert)\n\n[Safe](https://example.com/source)\n\n![Image](https://example.com/photo.jpg)');
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('href="javascript:'));
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /href="https:\/\/example.com\/source"/);
  assert.match(html, /rel="noopener noreferrer"/);
});

test('code and Hindi source text are preserved without interpreting embedded markup', () => {
  const html = reader.render('## माला देवी मंदिर\n\n`**raw code**`\n\n```\n<unsafe>\n  | temple |\n```');
  assert.match(html, /माला देवी मंदिर/);
  assert.match(html, /<code>\*\*raw code\*\*<\/code>/);
  assert.match(html, /&lt;unsafe&gt;/);
  assert.match(html, /  \| temple \|/);
});
