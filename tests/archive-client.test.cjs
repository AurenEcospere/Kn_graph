const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const BrowserArchive = require('../static/archive-client.js');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/graph.json'), 'utf8'));
const archive = new BrowserArchive(data, true, true);

test('full saved archive supports navigation and evidence without a running server', () => {
  assert.equal(archive.query('summary').nodes, data.nodes.length);
  const temple = archive.query('node', { id: 'maladevi' });
  assert.ok(temple.connections.some(item => item.relation === 'mentions'));
  const first = archive.query('related', { id: 'gyaraspur', limit: 12, offset: 0 });
  const second = archive.query('related', { id: 'gyaraspur', limit: 12, offset: 12 });
  assert.equal(first.edges.length, 12);
  assert.ok(!first.edges.some(edge => second.edges.some(other => other.id === edge.id)));
  for (const edge of first.edges) for (const id of edge.evidence) assert.ok(archive.query('node', { id }));
  assert.equal(archive.query('graph', { mode: 'facts' }).edges.length, data.summary.explicit_assertions);
  assert.equal(archive.query('timeline').items.length, data.summary.by_kind.event);
  assert.equal(archive.query('export').edges.length, data.edges.length);
});

test('saved search covers Hindi, English, media catalogs and paginated results', () => {
  assert.ok(archive.query('search', { q: 'मंदिर' }).total > 0);
  assert.ok(archive.query('search', { q: 'Chakreshvari' }).total > 0);
  assert.equal(archive.query('search', { kind: 'photo' }).total, data.summary.by_kind.photo);
  assert.equal(archive.query('search', { kind: 'video' }).total, data.summary.by_kind.video);
  const one = archive.query('search', { kind: 'photo', limit: 20 });
  const two = archive.query('search', { kind: 'photo', limit: 20, offset: 20 });
  assert.ok(!one.items.some(node => two.items.some(other => other.id === node.id)));
});

test('offline transcript passages keep parent sources, video links and timestamps', () => {
  const original = data.nodes.find(node => node.kind === 'passage' && node.meta.seconds > 0 && archive.nodes.get(node.meta.document)?.kind === 'transcript');
  const passage = archive.query('node', { id: original.id });
  assert.equal(passage.parent.kind, 'transcript');
  assert.equal(passage.video.kind, 'video');
  assert.ok(passage.video.meta.url.includes('youtube.com'));
  assert.equal(passage.meta.seconds, original.meta.seconds);
});

test('archive bootstrap restores its saved snapshot when network fetch fails', async () => {
  const savedFetch = global.fetch, savedCaches = global.caches;
  try {
    global.fetch = async () => { throw new Error('Server is not running'); };
    global.caches = { open: async () => ({ match: async () => new Response(JSON.stringify(data)) }) };
    const restored = await BrowserArchive.load();
    assert.equal(restored.offline, true);
    assert.equal(restored.persisted, true);
    assert.equal(restored.query('summary').nodes, data.summary.nodes);
    assert.ok(restored.query('node', { id: 'gyaraspur' }));
  } finally { global.fetch = savedFetch; global.caches = savedCaches; }
});
