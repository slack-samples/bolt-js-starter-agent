import assert from 'node:assert';
import { afterEach, describe, it, mock } from 'node:test';

import { handleAppMentioned } from '../../../listeners/events/app-mentioned.js';
import { conversationStore } from '../../../thread-context/index.js';

describe('handleAppMentioned', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('looks up a separate session for a second person who mentions the agent in a thread', async () => {
    await conversationStore.setHistory('C123', '1.0', 'U123', [{ role: 'user', content: 'first' }]);
    const lookup = mock.method(conversationStore, 'getHistory', () => {
      throw new Error('stop before running the agent');
    });
    await handleAppMentioned({
      client: {
        agents: { sessions: { setStatus: mock.fn(async () => {}) } },
        reactions: { add: mock.fn(async () => {}) },
      },
      context: { botUserId: 'UBOT', userId: 'U456' },
      event: { channel: 'C123', text: '<@UBOT> what did you find?', thread_ts: '1.0', ts: '3.0', user: 'U456' },
      logger: { error: mock.fn() },
      say: mock.fn(async () => {}),
      sayStream: mock.fn(),
    });
    assert.deepStrictEqual(lookup.mock.calls[0].arguments, ['C123', '1.0', 'U456']);
    mock.restoreAll();
    assert.deepStrictEqual(await conversationStore.getHistory('C123', '1.0', 'U123'), [
      { role: 'user', content: 'first' },
    ]);
  });

  it('ignores mentions from bots', async () => {
    const say = mock.fn(async () => {});
    const sayStream = mock.fn();
    const setStatus = mock.fn(async () => {});
    await handleAppMentioned(
      /** @type {any} */ ({
        client: { agents: { sessions: { setStatus } }, reactions: { add: mock.fn(async () => {}) } },
        context: { botUserId: 'UBOT', userId: 'U456' },
        event: { bot_id: 'B456', channel: 'C123', text: '<@UBOT> hello', ts: '3.0', user: 'U456' },
        logger: { error: mock.fn() },
        say,
        sayStream,
      }),
    );
    assert.strictEqual(say.mock.callCount(), 0);
    assert.strictEqual(sayStream.mock.callCount(), 0);
    assert.strictEqual(setStatus.mock.callCount(), 0);
  });
});
