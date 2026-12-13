/* Read-only graph queries from a complete local archive snapshot. */
(function (root) {
  'use strict';
  const rank = { monument: 0, person: 1, place: 1, architecture: 1, event: 2, document: 3, transcript: 3, passage: 5 };
  class BrowserArchive {
    constructor(data, offline = false, persisted = false) {
      this.data = data; this.offline = offline; this.persisted = persisted;
      this.nodes = new Map(data.nodes.map(node => [node.id, node]));
      this.adjacency = new Map(data.nodes.map(node => [node.id, []]));
      for (const edge of data.edges) { this.adjacency.get(edge.source)?.push(edge); this.adjacency.get(edge.target)?.push(edge); }
    }
    short(node) {
      const { text, ...rest } = node;
      return { ...rest, excerpt: text.slice(0, 320) };
    }
    get(id) {
      const original = this.nodes.get(id);
      if (!original) throw new Error('Node not found');
      const node = { ...original }, edges = this.adjacency.get(id) || [], counts = new Map();
      for (const edge of edges) counts.set(edge.relation, (counts.get(edge.relation) || 0) + 1);
      node.connections = [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([relation, count]) => ({ relation, count }));
      if (['document', 'transcript'].includes(node.kind)) node.passage_count = edges.filter(edge => edge.source === id && edge.relation === 'has_passage').length;
      if (node.meta.document) {
        const parent = this.nodes.get(node.meta.document);
        if (parent) node.parent = this.short(parent);
        const video = this.adjacency.get(node.meta.document)?.find(edge => edge.target === node.meta.document && edge.relation === 'has_transcript');
        if (video) node.video = this.short(this.nodes.get(video.source));
      }
      return node;
    }
    related(id, relation = '', limit = 60, offset = 0) {
      const priority = edge => edge.meta.class === 'assertion' ? 0 : edge.relation === 'mentions' ? 2 : edge.relation === 'has_passage' ? 3 : 1;
      const all = (this.adjacency.get(id) || []).filter(edge => !relation || edge.relation === relation).slice().sort((a, b) => priority(a) - priority(b));
      const edges = all.slice(offset, offset + limit), ids = new Set(edges.map(edge => edge.source === id ? edge.target : edge.source));
      return { nodes: [...ids].map(key => this.short(this.nodes.get(key))), edges, total: all.length, offset };
    }
    search(q = '', kind = '', limit = 40, offset = 0) {
      const query = q.trim().toLocaleLowerCase(), terms = query.match(/[a-z0-9]+/g) || [];
      const ascii = /^[\x00-\x7F]*$/.test(query) && terms.length > 0;
      const matches = this.data.nodes.filter(node => {
        if (kind && node.kind !== kind) return false;
        if (!query) return true;
        const text = (node.label + '\n' + node.text).toLocaleLowerCase();
        return text.includes(query) || (ascii && terms.every(term => new RegExp('\\b' + term).test(text)));
      }).sort((a, b) => (rank[a.kind] ?? 4) - (rank[b.kind] ?? 4) || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0) || a.id.localeCompare(b.id));
      return { items: matches.slice(offset, offset + limit).map(node => this.short(node)), total: matches.length, offset, limit };
    }
    graph(focus = '', mode = 'overview', limit = 100) {
      if (focus) {
        const related = this.related(focus, '', limit - 1);
        return { nodes: [this.get(focus), ...related.nodes], edges: related.edges, total_connections: related.total, truncated: related.total > related.edges.length, focus };
      }
      const edges = this.data.edges.filter(edge => edge.meta.class === 'assertion');
      if (mode !== 'facts') {
        const excluded = new Set(['archive', 'passage', 'document', 'transcript', 'photo', 'video', 'event', 'reference', 'statement']);
        for (const entity of this.data.nodes.filter(node => !excluded.has(node.kind) && node.id !== 'maladevi').sort((a, b) => a.label.localeCompare(b.label))) {
          const mention = (this.adjacency.get(entity.id) || []).filter(edge => edge.target === entity.id && edge.relation === 'mentions' && this.nodes.get(edge.source)?.kind === 'passage').sort((a, b) => this.nodes.get(b.source).text.length - this.nodes.get(a.source).text.length)[0];
          if (!mention) continue;
          edges.push(mention);
          const parent = this.adjacency.get(mention.source).find(edge => edge.target === mention.source && edge.relation === 'has_passage');
          if (parent) edges.push(parent);
        }
      }
      const ids = new Set(['maladevi']), result = [];
      for (const edge of edges) {
        const additions = [edge.source, edge.target].filter(id => !ids.has(id));
        if (ids.size + additions.length > limit) continue;
        ids.add(edge.source); ids.add(edge.target); result.push(edge);
      }
      return { nodes: [...ids].map(id => this.short(this.nodes.get(id))), edges: result, focus: null, truncated: result.length < edges.length };
    }
    query(route, p = {}) {
      const limit = Math.max(1, Math.min(Number(p.limit) || (route === 'graph' ? 100 : route === 'related' ? 60 : 40), route === 'graph' ? 200 : 100)), offset = Math.max(0, Number(p.offset) || 0);
      switch (route) {
        case 'summary': return this.data.summary;
        case 'node': return this.get(p.id);
        case 'related': return this.related(p.id, p.relation, Number(p.limit) || 60, offset);
        case 'search': return this.search(p.q || '', p.kind || '', limit, offset);
        case 'graph': return this.graph(p.focus, p.mode, limit);
        case 'timeline': return { items: this.data.nodes.filter(node => node.kind === 'event').slice().sort((a, b) => a.meta.sort_year - b.meta.sort_year || a.meta.sort_date.localeCompare(b.meta.sort_date)) };
        case 'inventory': return this.data.inventory || [];
        case 'export': return this.data;
        default: throw new Error('Unknown archive query');
      }
    }
    static async load() {
      let cache = null;
      try { if (globalThis.caches) cache = await caches.open('maladevi-archive-v1'); } catch {}
      try {
        const response = await fetch('/api/export', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error('Archive download failed');
        const copy = response.clone(), data = await response.json();
        if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) throw new Error('Invalid archive snapshot');
        let persisted = false;
        if (cache) try { await cache.put('/api/export', copy); persisted = true; } catch {}
        return new BrowserArchive(data, response.headers.get('X-Maladevi-Offline') === '1', persisted);
      } catch (error) {
        const saved = cache && await cache.match('/api/export');
        if (!saved) return null;
        return new BrowserArchive(await saved.json(), true, true);
      }
    }
  }
  root.BrowserArchive = BrowserArchive;
  if (typeof module !== 'undefined' && module.exports) module.exports = BrowserArchive;
})(globalThis);
