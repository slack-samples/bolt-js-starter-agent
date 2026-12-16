import { AgentDeps, runAgent } from '../../agent/index.js';
import { conversationStore, stopStore } from '../../thread-context/index.js';
import { buildFeedbackBlocks } from '../views/feedback-builder.js';

/**
 * @param {import('@slack/types').MessageEvent} event
 * @returns {event is import('@slack/types').GenericMessageEvent}
 */
function isGenericMessageEvent(event) {
  return !('subtype' in event && event.subtype !== undefined);
}

/**
 * @param {import('@slack/types').GenericMessageEvent} event
 * @param {string | undefined} botUserId
 * @returns {boolean}
 */
function isAppMention(event, botUserId) {
  return event.text?.includes(`<@${botUserId}>`) ?? false;
}

/**
 * Handle messages sent to the agent via DM or in threads the bot is part of.
 * @param {import('@slack/bolt').AllMiddlewareArgs & import('@slack/bolt').SlackEventMiddlewareArgs<'message'>} args
 * @returns {Promise<void>}
 */
export async function handleMessage({ client, context, event, logger, say, sayStream }) {
  if (!isGenericMessageEvent(event)) return;

  if (event.bot_id) return;

  const isDm = event.channel_type === 'im';
  const isThreadReply = !!event.thread_ts;

  if (!isDm) {
    if (!isThreadReply) return;
    if (isAppMention(event, context.botUserId)) return;

    const hasOwnHistory =
      (await conversationStore.getHistory(
        event.channel,
        /** @type {string} */ (event.thread_ts),
        /** @type {string} */ (context.userId),
      )) !== null;
    if (!hasOwnHistory) return;
  }

  const isStopped = () => stopStore.isStopped(event.channel, event.thread_ts || event.ts, event.ts);
  try {
    const channelId = event.channel;
    const text = event.text || '';
    const threadTs = event.thread_ts || event.ts;
    const userId = /** @type {string} */ (context.userId);

    const history = await conversationStore.getHistory(channelId, threadTs, userId);

    await client.agents.sessions.setStatus({ channel_id: channelId, thread_ts: threadTs, status: 'processing' });

    /** @type {import('ai').ModelMessage[]} */
    const messages = history ? [...history, { role: 'user', content: text }] : [{ role: 'user', content: text }];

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
    logger.error(`Failed to handle message: ${e}`);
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
