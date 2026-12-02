import { AgentDeps, runAgent } from '../../agent/index.js';
import { conversationStore, runStore } from '../../thread-context/index.js';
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
  // Skip message subtypes (edits, deletes, etc.)
  if (!isGenericMessageEvent(event)) return;

  // Skip bot messages
  if (event.bot_id) return;

  const isDm = event.channel_type === 'im';
  const isThreadReply = !!event.thread_ts;

  if (isDm) {
    // DMs are always handled
  } else if (isThreadReply) {
    if (isAppMention(event, context.botUserId)) return;

    const hasOwnHistory =
      conversationStore.getHistory(
        event.channel,
        /** @type {string} */ (event.thread_ts),
        /** @type {string} */ (context.userId),
      ) !== null;
    if (!hasOwnHistory) return;
  } else {
    // Top-level channel messages are handled by app_mentioned
    return;
  }

  const run = runStore.start(event.channel, event.thread_ts || event.ts, event.ts);
  try {
    const channelId = event.channel;
    const text = event.text || '';
    const threadTs = event.thread_ts || event.ts;
    const userId = /** @type {string} */ (context.userId);

    // Get conversation history
    const history = conversationStore.getHistory(channelId, threadTs, userId);

    // Mark the session processing, which shows the stop button
    await client.agents.sessions.setStatus({ channel_id: channelId, thread_ts: threadTs, status: 'processing' });

    // Build input for the agent
    /** @type {string | import('@openai/agents').AgentInputItem[]} */
    const inputItems = history ? [...history, { role: 'user', content: text }] : text;

    // Run the agent
    const deps = new AgentDeps(client, userId, channelId, threadTs, event.ts, context.userToken);
    const result = await runAgent(inputItems, deps, run.signal);
    if (run.signal.aborted) return;

    // Stream response in thread with feedback buttons
    const streamer = sayStream();
    await streamer.append({ markdown_text: result.finalOutput });
    const feedbackBlocks = buildFeedbackBlocks();
    await streamer.stop({ blocks: feedbackBlocks });

    // Store conversation history
    conversationStore.setHistory(channelId, threadTs, userId, result.history);
  } catch (e) {
    if (run.signal.aborted) return;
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
  } finally {
    runStore.finish(event.channel, event.thread_ts || event.ts, run);
  }
}
