const test = require('node:test');
const assert = require('node:assert');
const { parseSSE, waitForServer } = require('../chat-widget.js');

test('parseSSE reads tokens, errors and keeps the unfinished part', () => {
  const token = 'data: {"choices":[{"delta":{"content":"Hi"}}]}';
  const out = parseSSE(`${token}\n\n: ping\n\ndata: ERROR: busy\n\ndata: [DONE]\n\ndata: {"cho`);
  assert.deepStrictEqual(out.events, [{ token: 'Hi' }, { error: 'busy' }]);
  assert.strictEqual(out.rest, 'data: {"cho');
});

test('waitForServer retries while the server is asleep', async () => {
  let calls = 0;
  const fake = async () => {
    calls += 1;
    if (calls === 1) throw new TypeError('network');
    return { ok: calls === 3 };
  };
  assert.strictEqual(await waitForServer(fake, 'x', { tries: 5, delay: 0 }), true);
  assert.strictEqual(calls, 3);
});

test('waitForServer gives up', async () => {
  assert.strictEqual(await waitForServer(async () => ({ ok: false }), 'x', { tries: 2, delay: 0 }), false);
});
