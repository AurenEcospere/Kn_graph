const { test } = require('node:test');
const assert = require('node:assert/strict');
const GraphModel = require('../static/graph-model.js');
const node = id => ({ id, label: id, kind: 'place' });
const edge = (source, target) => ({ id: source + target, source, target, relation: 'mentions', evidence: ['original-source'], meta: {} });
const seed = { nodes: [node('A'), node('B')], edges: [edge('A', 'B')] };

test('click expansion retains existing context, skips known neighbors, and keeps evidence', async () => {
  const model = new GraphModel(); model.reset(seed);
  const pages = [
    { nodes: [node('A')], edges: [edge('A', 'B')], total: 4 },
    { nodes: [node('C')], edges: [edge('B', 'C')], total: 4 },
    { nodes: [node('D')], edges: [edge('B', 'D')], total: 4 },
    { nodes: [node('E')], edges: [edge('B', 'E')], total: 4 },
  ];
  const calls = [];
  const fetchPage = async (id, offset) => { calls.push(offset); return pages[offset]; };
  const first = await model.expand('B', fetchPage, 2);
  assert.equal(first.added, 2);
  assert.deepEqual(calls, [0, 1, 2]);
  assert.deepEqual([...model.nodes.keys()], ['A', 'B', 'C', 'D']);
  assert.deepEqual(model.edges.get('BC').evidence, ['original-source']);
  const second = await model.expand('B', fetchPage, 2);
  assert.equal(second.added, 1);
  assert.equal(second.complete, true);
  await model.expand('B', fetchPage, 2);
  assert.deepEqual(calls, [0, 1, 2, 3]);
  assert.equal(model.nodes.size, 5);
});

test('a failed request can be retried without losing graph context or skipping a page', async () => {
  const model = new GraphModel(); model.reset(seed);
  await assert.rejects(model.expand('B', async () => { throw new Error('offline'); }), /offline/);
  assert.equal(model.progress.get('B').busy, false);
  assert.equal(model.progress.get('B').offset, 0);
  assert.equal(model.nodes.size, 2);
  await model.expand('B', async (id, offset) => {
    assert.equal(offset, 0);
    return { nodes: [node('C')], edges: [edge('B', 'C')], total: 1 };
  });
  assert.equal(model.nodes.size, 3);
});

test('display limit preserves every existing node and introduces no dangling edges', async () => {
  const model = new GraphModel(3); model.reset(seed);
  const result = await model.expand('B', async () => ({ nodes: [node('C'), node('D')], edges: [edge('B', 'C'), edge('B', 'D')], total: 2 }));
  assert.equal(result.limited, true);
  assert.equal(model.nodes.size, 3);
  for (const connection of model.edges.values()) {
    assert.ok(model.nodes.has(connection.source));
    assert.ok(model.nodes.has(connection.target));
  }
});

test('double clicks cannot request the same expansion page concurrently', async () => {
  const model = new GraphModel(); model.reset(seed);
  let resolve, count = 0;
  const first = model.expand('B', () => { count++; return new Promise(done => { resolve = done; }); });
  const second = await model.expand('B', () => { count++; throw new Error('duplicate request'); });
  assert.equal(second.busy, true);
  resolve({ nodes: [node('C')], edges: [edge('B', 'C')], total: 1 });
  await first;
  assert.equal(count, 1);
});

test('reset clears prior expansion history and restores the initial graph', async () => {
  const model = new GraphModel(); model.reset(seed);
  await model.expand('B', async () => ({ nodes: [node('C')], edges: [edge('B', 'C')], total: 1 }));
  model.reset(seed);
  assert.equal(model.nodes.size, 2);
  assert.equal(model.edges.size, 1);
  assert.equal(model.progress.size, 0);
});
