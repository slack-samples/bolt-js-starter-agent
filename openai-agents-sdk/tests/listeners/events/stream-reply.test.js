import assert from 'node:assert';
import { describe, it, mock } from 'node:test';

import { MAX_REPLY_LENGTH, streamReply } from '../../../listeners/events/stream-reply.js';

describe('streamReply', () => {
  it('streams a reply over the limit as several messages with the feedback buttons on the last', async () => {
    const paragraphs = ['a'.repeat(5000), 'b'.repeat(5000), 'c'.repeat(5000)];
    const streamers = [];
    const sayStream = mock.fn(() => {
      const streamer = { append: mock.fn(async () => {}), stop: mock.fn(async () => {}) };
      streamers.push(streamer);
      return streamer;
    });

    await streamReply(sayStream, paragraphs.join('\n\n'));

    const texts = streamers.map((streamer) => streamer.append.mock.calls[0].arguments[0].markdown_text);
    assert.deepStrictEqual(texts, [`${paragraphs[0]}\n\n${paragraphs[1]}`, paragraphs[2]]);
    assert.ok(texts.every((text) => text.length <= MAX_REPLY_LENGTH));
    assert.strictEqual(streamers[0].stop.mock.calls[0].arguments[0], undefined);
    assert.strictEqual(streamers[1].stop.mock.calls[0].arguments[0].blocks[0].type, 'context_actions');
  });
});
