import assert from 'node:assert';
import { beforeEach, describe, it, mock } from 'node:test';

import { handleAgentSessionStopped } from '../../../listeners/events/agent-session-stopped.js';
import { handleAppMentioned } from '../../../listeners/events/app-mentioned.js';
import { stopStore } from '../../../thread-context/index.js';

describe('handleAgentSessionStopped', () => {
  let client;

  beforeEach(() => {
    client = {
      agents: { sessions: { setStatus: mock.fn(async () => {}) } },
      chat: { postMessage: mock.fn(async () => {}) },
    };
  });

  /** @param {string} threadTs */
  async function stop(threadTs) {
    await handleAgentSessionStopped({
      client,
      event: { channel: 'C123', thread_ts: threadTs, event_ts: '3.0', streaming_message_ts: [] },
    });
  }

  it('stops runs from before the stop, confirms it, and leaves processing', async () => {
    await stop('1.0');

    assert.strictEqual(await stopStore.isStopped('C123', '1.0', '2.0'), true);
    assert.strictEqual(await stopStore.isStopped('C123', '1.0', '4.0'), false);
    assert.deepStrictEqual(client.chat.postMessage.mock.calls[0].arguments[0], {
      channel: 'C123',
      thread_ts: '1.0',
      text: 'Stopped.',
    });
    assert.deepStrictEqual(client.agents.sessions.setStatus.mock.calls[0].arguments[0], {
      channel_id: 'C123',
      thread_ts: '1.0',
      status: 'active',
    });
  });

  it('confirms it and leaves processing when the stop cannot be saved', async (t) => {
    t.mock.method(stopStore, 'stop', async () => {
      throw new Error('cache down');
    });

    await assert.rejects(stop('1.0'), /cache down/);

    assert.deepStrictEqual(client.agents.sessions.setStatus.mock.calls[0].arguments[0], {
      channel_id: 'C123',
      thread_ts: '1.0',
      status: 'active',
    });
    assert.deepStrictEqual(client.chat.postMessage.mock.calls[0].arguments[0], {
      channel: 'C123',
      thread_ts: '1.0',
      text: 'Stopped.',
    });
  });

  it('a stopped run posts nothing more', async () => {
    const say = mock.fn(async () => {});
    client.agents.sessions.setStatus.mock.mockImplementationOnce(async () => {
      await stop('2.5');
      throw new Error('stop before running the agent');
    });
    await handleAppMentioned({
      client,
      context: { botUserId: 'UBOT', userId: 'U123' },
      event: { channel: 'C123', text: '<@UBOT> hello', ts: '2.5', user: 'U123' },
      logger: { error: mock.fn() },
      say,
      sayStream: mock.fn(),
    });

    assert.strictEqual(say.mock.callCount(), 0);
    assert.strictEqual(client.chat.postMessage.mock.callCount(), 1);
  });
});
