/* Incremental exploration state; also usable from Node for interaction tests. */
(function (root) {
  'use strict';
  class GraphModel {
    constructor(maxNodes = 250) { this.maxNodes = maxNodes; this.reset({ nodes: [], edges: [] }); }
    reset(data) {
      this.nodes = new Map(data.nodes.map(node => [node.id, { ...node }]));
      this.edges = new Map(data.edges.map(edge => [edge.id, { ...edge }]));
      this.progress = new Map();
    }
    snapshot() { return { nodes: [...this.nodes.values()], edges: [...this.edges.values()] }; }
    checkpoint() {
      return structuredClone({ ...this.snapshot(), progress: [...this.progress].map(([id, progress]) => [id, { ...progress, busy: false }]) });
    }
    restore(snapshot) {
      this.reset(structuredClone(snapshot));
      this.progress = new Map((snapshot.progress || []).map(([id, progress]) => [id, { ...progress, busy: false }]));
    }
    async expand(id, fetchPage, batch = 12) {
      const prior = this.progress.get(id) || { offset: 0, total: null, busy: false };
      if (prior.busy) return { busy: true };
      if (prior.total !== null && prior.offset >= prior.total) return { added: 0, complete: true, ...prior };
      if (this.nodes.size >= this.maxNodes) return { added: 0, limited: true, ...prior };
      prior.busy = true;
      this.progress.set(id, prior);
      let added = 0, limited = false;
      try {
        do {
          const data = await fetchPage(id, prior.offset, batch);
          const found = new Map(data.nodes.map(node => [node.id, node]));
          for (const edge of data.edges) {
            const missing = [edge.source, edge.target].filter(key => !this.nodes.has(key));
            if (this.nodes.size + missing.length > this.maxNodes) { limited = true; break; }
            for (const key of missing) {
              if (!found.has(key)) throw new Error('The expansion response is missing a connected node.');
              this.nodes.set(key, { ...found.get(key), expandedFrom: id });
              added++;
            }
            this.edges.set(edge.id, { ...edge });
          }
          prior.total = data.total;
          // At the display limit, do not advance past edges we could not add.
          if (!limited) prior.offset += data.edges.length;
          if (!data.edges.length) prior.offset = data.total;
        } while (!limited && added < batch && prior.offset < prior.total);
        return { added, limited, offset: prior.offset, total: prior.total, complete: prior.offset >= prior.total };
      } finally { prior.busy = false; }
    }
  }
  root.GraphModel = GraphModel;
  if (typeof module !== 'undefined' && module.exports) module.exports = GraphModel;
})(globalThis);
