import { AgentDeps, runAgent } from '../../agent/index.js';
import { conversationStore, stopStore } from '../../thread-context/index.js';
import { buildFeedbackBlocks } from '../views/feedback-builder.js';

/**
 * Handle app_mention events and run the agent.
 * @param {import('@slack/bolt').AllMiddlewareArgs & import('@slack/bolt').SlackEventMiddlewareArgs<'app_mention'>} args
 * @returns {Promise<void>}
 */
export async function handleAppMentioned({ client, context, event, logger, say, sayStream }) {
  if (event.bot_id) return;

  const isStopped = () => stopStore.isStopped(event.channel, event.thread_ts || event.ts, event.ts);
  try {
    const channelId = event.channel;
    const text = event.text || '';
    const threadTs = event.thread_ts || event.ts;
    const userId = /** @type {string} */ (context.userId);

    const cleanedText = text.replace(/<@[A-Z0-9]+>/g, '').trim();

    if (!cleanedText) {
      await say({
        text: "Hey there! How can I help you? Ask me anything and I'll do my best.",
        thread_ts: threadTs,
      });
      return;
    }

    await client.agents.sessions.setStatus({ channel_id: channelId, thread_ts: threadTs, status: 'processing' });

    const history = await conversationStore.getHistory(channelId, threadTs, userId);
    /** @type {import('ai').ModelMessage[]} */
    const messages = history
      ? [...history, { role: 'user', content: cleanedText }]
      : [{ role: 'user', content: cleanedText }];

    const deps = new AgentDeps(client, userId, channelId, threadTs, event.ts, context.userToken);
    const result = await runAgent(messages, deps, isStopped);
    if (await isStopped()) return;

    const streamer = sayStream();
    await streamer.append({ markdown_text: result.text });
    const feedbackBlocks = buildFeedbackBlocks();
    await streamer.stop({ blocks: feedbackBlocks });

    try {
      await conversationStore.setHistory(channelId, threadTs, userId, result.messages);
    } catch (e) {
      logger.error(`Failed to save the conversation history: ${e}`);
    }
  } catch (e) {
    if (await isStopped()) return;
    logger.error(`Failed to handle app mention: ${e}`);
    try {
      await say({
        text: `:warning: Something went wrong! (${e})`,
        thread_ts: event.thread_ts || event.ts,
      });
    } finally {
      await client.agents.sessions.setStatus({
        channel_id: event.channel,
        thread_ts: event.thread_ts || event.ts,
        status: 'active',
      });
    }
  }
}
