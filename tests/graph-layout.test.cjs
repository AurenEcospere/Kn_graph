const { test } = require('node:test');
const assert = require('node:assert/strict');
const { project, layout, labels, branch } = require('../static/graph-layout.js');

test('source grouping preserves all underlying members and all conceptual nodes', () => {
  const source = { nodes: [{ id: 'maladevi', kind: 'monument' }, { id: 'place', kind: 'place' }], edges: [] };
  for (let i = 0; i < 30; i++) {
    source.nodes.push({ id: 'p' + i, kind: 'passage', expandedFrom: 'place' });
    source.edges.push({ id: 'e' + i, source: 'p' + i, target: 'place', relation: 'mentions', meta: {}, evidence: ['p' + i] });
  }
  const view = project(source);
  assert.equal(view.nodes.length, 3);
  assert.equal(view.loaded, 32);
  assert.equal(view.groups.get('group:place:passage').count, 30);
  assert.equal(view.edges[0].count, 30);
  assert.equal(source.nodes.length, 32);
  const opened = project(source, new Set(), new Set(['group:place:passage']));
  assert.equal(opened.nodes.length, 32);
  assert.equal(opened.edges.length, 30);
  assert.deepEqual(opened.edges[10].evidence, ['p10']);
  const active = project(source, new Set(['p0']));
  assert.ok(active.nodes.some(node => node.id === 'p0'));
});

test('multiple expanded hubs are separated even when initialized at the same point', () => {
  const nodes = [{ id: 'maladevi', kind: 'monument' }];
  const edges = [];
  for (let i = 0; i < 60; i++) {
    nodes.push({ id: 'n' + i, kind: i % 3 ? 'person' : 'source_group' });
    edges.push({ source: i < 20 ? 'maladevi' : 'n' + (i % 20), target: 'n' + i });
  }
  const previous = new Map(nodes.map(node => [node.id, { x: 0, y: 0 }]));
  const positions = layout(nodes, edges, previous);
  for (let i = 0; i < positions.length; i++) for (let j = i + 1; j < positions.length; j++) {
    const a = positions[i], b = positions[j];
    assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y));
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.radius + b.radius + 18, `${a.id} overlaps ${b.id}`);
  }
  assert.equal(positions.length, nodes.length);
});

test('labels never overlap, prioritize the selected node, and stay inside the canvas', () => {
  const candidates = [
    { id: 'background', x: 150, y: 100, width: 150, priority: 1 },
    { id: 'selected', x: 150, y: 100, width: 150, priority: 1000 },
    { id: 'separate', x: 380, y: 160, width: 120, priority: 10 },
    { id: 'clipped', x: 5, y: 60, width: 100, priority: 100 },
  ];
  const result = labels(candidates, 600, 400);
  assert.ok(result.has('selected'));
  assert.ok(result.has('separate'));
  assert.ok(!result.has('background'));
  assert.ok(!result.has('clipped'));
});

test('click focus persists on a node and its expansion while unrelated nodes are excluded', () => {
  const nodes = [{ id: 'temple' }, { id: 'place' }, { id: 'other' }, { id: 'group', expandedFrom: 'place' }];
  const edges = [{ source: 'temple', target: 'place' }, { source: 'group', target: 'place' }, { source: 'temple', target: 'other' }];
  const focus = { id: 'place' };
  assert.deepEqual([...branch(nodes, edges, focus)].sort(), ['group', 'place', 'temple']);
  assert.ok(!branch(nodes, edges, focus).has('other'));
  assert.equal(branch(nodes, edges, null), null);
});

test('opening a count bubble focuses its parent and every source, also after regrouping', () => {
  const descriptor = { id: 'place', members: ['p1', 'p2'] };
  const expanded = [{ id: 'place' }, { id: 'p1' }, { id: 'p2' }, { id: 'unrelated' }];
  assert.deepEqual([...branch(expanded, [], descriptor)].sort(), ['p1', 'p2', 'place']);
  const grouped = [{ id: 'place' }, { id: 'bundle', members: [{ id: 'p1' }, { id: 'p2' }] }, { id: 'unrelated' }];
  assert.deepEqual([...branch(grouped, [], descriptor)].sort(), ['bundle', 'place']);
});
