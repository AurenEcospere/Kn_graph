/* View-only grouping and collision-aware layout. Original graph data is unchanged. */
(function (root) {
  'use strict';
  const evidence = new Set(['passage', 'document', 'transcript', 'reference', 'statement', 'photo', 'video', 'event']);
  const names = { passage: 'Passages', document: 'Documents', transcript: 'Transcripts', reference: 'References', statement: 'Statements', photo: 'Photos', video: 'Videos', event: 'Events' };

  function project(data, expanded = new Set(), open = new Set(), grouped = true) {
    const buckets = new Map(), remap = new Map(), groups = new Map();
    if (grouped) for (const node of data.nodes) {
      if (!evidence.has(node.kind) || !node.expandedFrom || expanded.has(node.id)) continue;
      const key = 'group:' + node.expandedFrom + ':' + node.kind;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(node);
    }
    for (const [id, members] of buckets) {
      if (members.length < 3) continue;
      const kind = members[0].kind, parent = members[0].expandedFrom;
      const group = { id, kind: 'source_group', label: names[kind], count: members.length, members, expandedFrom: parent, sourceKind: kind };
      groups.set(id, group);
      if (!open.has(id)) for (const member of members) remap.set(member.id, id);
    }
    const nodes = data.nodes.filter(node => !remap.has(node.id));
    nodes.push(...[...groups.values()].filter(group => !open.has(group.id)));
    const merged = new Map();
    for (const edge of data.edges) {
      const source = remap.get(edge.source) || edge.source, target = remap.get(edge.target) || edge.target;
      if (source === target) continue;
      const groupedEdge = source !== edge.source || target !== edge.target;
      const key = groupedEdge ? source + '|' + target + '|' + edge.relation : edge.id;
      if (merged.has(key)) merged.get(key).count++;
      else merged.set(key, { ...edge, id: key, source, target, count: 1, grouped: groupedEdge });
    }
    return { nodes, edges: [...merged.values()], groups, loaded: data.nodes.length, focus: data.focus };
  }

  function layout(nodes, edges, previous = new Map(), center = 'maladevi') {
    const degree = new Map(nodes.map(node => [node.id, 0]));
    for (const edge of edges) {
      degree.set(edge.source, (degree.get(edge.source) || 0) + 1);
      degree.set(edge.target, (degree.get(edge.target) || 0) + 1);
    }
    const positioned = nodes.map((node, i) => {
      const old = previous.get(node.id), parent = previous.get(node.expandedFrom);
      const angle = i * 2.3999632297, radius = 380 + Math.sqrt(i) * 48;
      return { ...node, x: old?.x ?? (node.id === center ? 0 : (parent?.x || 0) + Math.cos(angle) * radius),
        y: old?.y ?? (node.id === center ? 0 : (parent?.y || 0) + Math.sin(angle) * radius),
        vx: 0, vy: 0, radius: node.id === center ? 28 : node.kind === 'source_group' ? 25 : evidence.has(node.kind) ? 10 : 17 };
    });
    const map = new Map(positioned.map(node => [node.id, node]));
    const links = edges.map(edge => ({ a: map.get(edge.source), b: map.get(edge.target) })).filter(edge => edge.a && edge.b);
    for (let tick = 0; tick < 340; tick++) {
      const alpha = .65 * (1 - tick / 400);
      for (const node of positioned) { node.vx = -node.x * .0008; node.vy = -node.y * .0008; }
      for (let i = 0; i < positioned.length; i++) for (let j = i + 1; j < positioned.length; j++) {
        const a = positioned[i], b = positioned[j];
        let dx = b.x - a.x || .01, dy = b.y - a.y || .01;
        const distance = Math.hypot(dx, dy) || 1;
        const charge = Math.min(28, 45000 / (distance * distance));
        a.vx -= dx / distance * charge; a.vy -= dy / distance * charge;
        b.vx += dx / distance * charge; b.vy += dy / distance * charge;
        // Reserve room for labels around concepts, and for evidence hit targets.
        const compact = evidence.has(a.kind) && evidence.has(b.kind);
        const gapX = compact ? 48 : 160, gapY = compact ? 48 : 68;
        const overlapX = gapX - Math.abs(dx), overlapY = gapY - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          if (overlapX < overlapY) { const push = Math.sign(dx) * overlapX * .3; a.vx -= push; b.vx += push; }
          else { const push = Math.sign(dy) * overlapY * .3; a.vy -= push; b.vy += push; }
        }
      }
      for (const { a, b } of links) {
        const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy) || 1;
        const desired = a.kind === 'source_group' || b.kind === 'source_group' ? 240 : 290;
        const strength = (distance - desired) * .018 / Math.sqrt(Math.max(degree.get(a.id), degree.get(b.id), 1));
        a.vx += dx / distance * strength; a.vy += dy / distance * strength;
        b.vx -= dx / distance * strength; b.vy -= dy / distance * strength;
      }
      for (const node of positioned) if (node.id !== center) {
        node.x += Math.max(-24, Math.min(24, node.vx)) * alpha;
        node.y += Math.max(-24, Math.min(24, node.vy)) * alpha;
      }
    }
    // Hard node collision pass: hubs must never sit on top of each other.
    for (let pass = 0; pass < 40; pass++) for (let i = 0; i < positioned.length; i++) for (let j = i + 1; j < positioned.length; j++) {
      const a = positioned[i], b = positioned[j], dx = b.x - a.x || .001, dy = b.y - a.y || .001;
      const distance = Math.hypot(dx, dy), minimum = a.radius + b.radius + 24;
      if (distance >= minimum) continue;
      const amount = (minimum - distance) / 2 + .1, x = dx / distance * amount, y = dy / distance * amount;
      if (a.id !== center) { a.x -= x; a.y -= y; }
      if (b.id !== center) { b.x += x; b.y += y; }
    }
    return positioned;
  }

  function labels(candidates, width, height) {
    const occupied = [], visible = new Set();
    for (const item of [...candidates].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))) {
      const rectangle = { x: item.x - item.width / 2, y: item.y, width: item.width, height: 22 };
      if (rectangle.x < 4 || rectangle.x + rectangle.width > width - 4 || rectangle.y < 4 || rectangle.y + rectangle.height > height - 4) continue;
      if (occupied.some(other => rectangle.x < other.x + other.width + 5 && rectangle.x + rectangle.width + 5 > other.x && rectangle.y < other.y + other.height + 4 && rectangle.y + rectangle.height + 4 > other.y)) continue;
      occupied.push(rectangle); visible.add(item.id);
    }
    return visible;
  }
  function branch(nodes, edges, focus) {
    if (!focus) return null;
    const active = new Set([focus.id]);
    if (focus.members) {
      const members = new Set(focus.members);
      for (const node of nodes) if (members.has(node.id) || node.members?.some(member => members.has(member.id))) active.add(node.id);
    } else {
      for (const edge of edges) if (edge.source === focus.id || edge.target === focus.id) { active.add(edge.source); active.add(edge.target); }
      for (const node of nodes) if (node.expandedFrom === focus.id) active.add(node.id);
    }
    return active;
  }
  root.GraphLayout = { project, layout, labels, branch };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GraphLayout;
})(globalThis);
