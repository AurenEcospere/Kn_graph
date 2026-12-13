/* Graph navigation snapshots are independent of the browser's page history. */
(function (root) {
  'use strict';
  class GraphHistory {
    constructor(limit = 40) { this.limit = limit; this.past = []; this.future = []; }
    get canBack() { return this.past.length > 0; }
    get canForward() { return this.future.length > 0; }
    record(snapshot, action) {
      this.past.push({ snapshot: structuredClone(snapshot), action });
      if (this.past.length > this.limit) this.past.shift();
      this.future = [];
    }
    back(current) {
      if (!this.canBack) return null;
      const entry = this.past.pop();
      this.future.push({ snapshot: structuredClone(current), action: entry.action });
      return structuredClone(entry.snapshot);
    }
    forward(current) {
      if (!this.canForward) return null;
      const entry = this.future.pop();
      this.past.push({ snapshot: structuredClone(current), action: entry.action });
      return structuredClone(entry.snapshot);
    }
  }
  root.GraphHistory = GraphHistory;
  if (typeof module !== 'undefined' && module.exports) module.exports = GraphHistory;
})(globalThis);
