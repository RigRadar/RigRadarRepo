const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { extractCriteria, MAX_REQUEST_LENGTH } = require('../src/extract');

const REQUEST = 'Find a CPU under €200.';
const CANDIDATE = {
  reason: 'none',
  criteria: {
    category: 'CPU',
    budget: { amount: 200, currency: 'EUR', inclusive: false, evidence: 'under €200' },
    requirements: [], preferences: [],
  },
};

function reply(candidate = CANDIDATE) {
  return { done: true, done_reason: 'stop', message: { content: JSON.stringify(candidate) } };
}

async function serve(t, handler) {
  const server = http.createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test('uses the Ollama chat endpoint and validates the HTTP response', async (t) => {
  let sent;
  const baseUrl = await serve(t, async (req, res) => {
    assert.equal(req.url, '/api/chat');
    assert.equal(req.method, 'POST');
    let body = '';
    for await (const chunk of req) body += chunk;
    sent = JSON.parse(body);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(reply()));
  });
  const result = await extractCriteria(REQUEST, { baseUrl, model: 'test-model' });
  assert.equal(result.status, 'ready');
  assert.equal(result.criteria.category, 'CPU');
  assert.deepEqual(result.extraction, { provider: 'ollama', model: 'test-model' });
  assert.equal(sent.model, 'test-model');
  assert.equal(sent.stream, false);
  assert.equal(sent.think, false);
  assert.equal(sent.format.additionalProperties, false);
  assert.equal(sent.messages.at(-1).content, REQUEST);
});

for (const request of [undefined, null, 42, {}, '', '   ', 'x'.repeat(MAX_REQUEST_LENGTH + 1)]) {
  test(`invalid input ${typeof request}/${String(request).length} is rejected before model access`, async () => {
    const result = await extractCriteria(request, {
      fetchImpl: () => { throw new Error('Must not call the model'); },
    });
    assert.equal(result.code, 'INVALID_REQUEST');
    assert.equal(result.criteria, null);
  });
}

for (const [name, body] of [
  ['invalid JSON content', { done: true, message: { content: '{invalid}' } }],
  ['absent model content', { done: true, message: {} }],
  ['unfinished response', { ...reply(), done: false }],
  ['truncated output', { ...reply(), done_reason: 'length' }],
  ['schema-invalid JSON', reply({ ...CANDIDATE, products: [] })],
]) {
  test(`rejects ${name}`, async (t) => {
    const baseUrl = await serve(t, (req, res) => res.end(JSON.stringify(body)));
    const result = await extractCriteria(REQUEST, { baseUrl });
    assert.equal(result.code, 'INVALID_MODEL_OUTPUT');
    assert.equal(result.criteria, null);
  });
}

test('model HTTP failures return a safe error', async (t) => {
  const baseUrl = await serve(t, (req, res) => {
    res.writeHead(503);
    res.end('private internal error');
  });
  const result = await extractCriteria(REQUEST, { baseUrl });
  assert.equal(result.code, 'MODEL_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(result), /private internal error/);
});

test('network failures return a safe error', async () => {
  const result = await extractCriteria(REQUEST, {
    fetchImpl: async () => { throw new Error('private network details'); },
  });
  assert.equal(result.code, 'MODEL_UNAVAILABLE');
  assert.equal(result.criteria, null);
  assert.doesNotMatch(JSON.stringify(result), /private network details/);
});

test('timeout covers waiting for the full response body', async (t) => {
  const baseUrl = await serve(t, (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.write('{');
  });
  const result = await extractCriteria(REQUEST, { baseUrl, timeoutMs: 50 });
  assert.equal(result.code, 'MODEL_TIMEOUT');
  assert.equal(result.criteria, null);
});
