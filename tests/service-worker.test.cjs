const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

test('offline app shell is served from cache while health remains a real network check', async () => {
  const handlers = {}, cache = new Map([['http://127.0.0.1:8765/app.js', new Response('cached application code')]]);
  const context = { URL, Headers, Response, self: { location: { origin: 'http://127.0.0.1:8765' }, addEventListener: (name, callback) => { handlers[name] = callback; } },
    caches: { open: async () => ({ match: async request => cache.get(request.url)?.clone(), put: async () => {} }) },
    fetch: async () => { throw new Error('Local server stopped'); } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../static/sw.js'), 'utf8'), context);
  let result;
  handlers.fetch({ request: new Request('http://127.0.0.1:8765/app.js'), respondWith: promise => { result = promise; } });
  const response = await result;
  assert.equal(await response.text(), 'cached application code');
  assert.equal(response.headers.get('X-Maladevi-Offline'), '1');
  let intercepted = false;
  handlers.fetch({ request: new Request('http://127.0.0.1:8765/api/health'), respondWith: () => { intercepted = true; } });
  assert.equal(intercepted, false);
});
