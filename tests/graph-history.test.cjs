const { test } = require('node:test');
const assert = require('node:assert/strict');
const GraphHistory = require('../static/graph-history.js');
const GraphModel = require('../static/graph-model.js');
const seed = { nodes: [{ id: 'root', kind: 'monument' }, { id: 'place', kind: 'place' }], edges: [{ id: 'root-place', source: 'root', target: 'place', relation: 'located_in' }] };

function checkpoint(model, extra = {}) {
  return { graph: model.checkpoint(), positions: [{ id: 'root', x: 13, y: 24, radius: 28 }], box: { x: 40, y: 60, w: 700, h: 500 },
    branchFocus: null, openGroups: [], selected: null, grouped: true, readerGroup: null, ...extra };
}

test('Back and Forward restore graph contents, exact viewport, positions, and focus', async () => {
  const history = new GraphHistory(), model = new GraphModel(); model.reset(seed);
  const start = checkpoint(model);
  history.record(start, 'Expand place');
  await model.expand('place', async () => ({ nodes: [{ id: 'passage' }], edges: [{ id: 'source', source: 'passage', target: 'place' }], total: 1 }));
  const expanded = checkpoint(model, { box: { x: 90, y: 100, w: 300, h: 200 }, branchFocus: { id: 'place' }, positions: [{ id: 'root', x: 100, y: 120, radius: 28 }] });
  const back = history.back(expanded);
  assert.deepEqual(back, start);
  model.restore(back.graph);
  assert.equal(model.nodes.size, 2);
  assert.equal(model.progress.size, 0);
  assert.ok(history.canForward);
  const forward = history.forward(start);
  assert.deepEqual(forward, expanded);
  model.restore(forward.graph);
  assert.equal(model.nodes.size, 3);
  assert.equal(model.progress.get('place').offset, 1);
});

test('Back recloses a source group and restores the previous source selection', () => {
  const history = new GraphHistory(), model = new GraphModel(); model.reset(seed);
  const grouped = checkpoint(model, { selected: { id: 'place' }, branchFocus: { id: 'place' } });
  history.record(grouped, 'Open 23 passages');
  const open = checkpoint(model, { selected: { id: 'p1' }, readerGroup: ['p1', 'p2'], openGroups: ['group:place:passage'], branchFocus: { id: 'place', members: ['p1', 'p2'] } });
  assert.deepEqual(history.back(open), grouped);
  assert.deepEqual(history.forward(grouped), open);
});

test('restored pagination resumes at the correct page and never restores a busy lock', async () => {
  const model = new GraphModel(); model.reset(seed);
  model.progress.set('place', { offset: 12, total: 24, busy: true });
  const saved = model.checkpoint();
  const restored = new GraphModel(); restored.restore(saved);
  await restored.expand('place', async (id, offset) => {
    assert.equal(offset, 12);
    return { nodes: [{ id: 'next' }], edges: [{ id: 'next-place', source: 'next', target: 'place' }], total: 13 };
  });
  assert.equal(restored.progress.get('place').busy, false);
  assert.equal(restored.progress.get('place').offset, 13);
});

test('snapshots are isolated and a new expansion after Back clears forward history', () => {
  const history = new GraphHistory(), model = new GraphModel(); model.reset(seed);
  const first = checkpoint(model); history.record(first, 'First expansion');
  first.graph.nodes[0].kind = 'mutated';
  const restored = history.back(checkpoint(model));
  assert.equal(restored.graph.nodes[0].kind, 'monument');
  assert.ok(history.canForward);
  history.record(restored, 'Different branch');
  assert.equal(history.canForward, false);
  assert.equal(history.forward(restored), null);
});

test('navigation is bounded without corrupting recent snapshots', () => {
  const history = new GraphHistory(3);
  for (let index = 0; index < 5; index++) history.record({ index }, 'View ' + index);
  assert.equal(history.past.length, 3);
  assert.deepEqual(history.back({ index: 5 }), { index: 4 });
  assert.deepEqual(history.back({ index: 4 }), { index: 3 });
  assert.deepEqual(history.back({ index: 3 }), { index: 2 });
  assert.equal(history.back({ index: 2 }), null);
});
