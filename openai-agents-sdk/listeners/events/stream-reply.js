import { buildFeedbackBlocks } from '../views/feedback-builder.js';

/** The most markdown text that one streamed message can hold. */
export const MAX_REPLY_LENGTH = 12000;

/**
 * Stream a reply into the thread with feedback buttons. A reply too long for one message
 * streams as several, split at paragraph breaks, then line breaks, with the buttons on the last.
 * @param {import('@slack/bolt').SayStreamFn} sayStream
 * @param {string} text
 * @returns {Promise<void>}
 */
export async function streamReply(sayStream, text) {
  const pieces = splitReply(text);
  for (const [index, piece] of pieces.entries()) {
    const streamer = sayStream();
    await streamer.append({ markdown_text: piece });
    await streamer.stop(index === pieces.length - 1 ? { blocks: buildFeedbackBlocks() } : undefined);
  }
}

/**
 * Split text into pieces of at most `MAX_REPLY_LENGTH` characters.
 * @param {string} text
 * @returns {string[]}
 */
export function splitReply(text) {
  const pieces = [];
  let rest = text;
  while (rest.length > MAX_REPLY_LENGTH) {
    const window = rest.slice(0, MAX_REPLY_LENGTH);
    const paragraphBreak = window.lastIndexOf('\n\n');
    const lineBreak = window.lastIndexOf('\n');
    const cut = paragraphBreak > 0 ? paragraphBreak : lineBreak > 0 ? lineBreak : MAX_REPLY_LENGTH;
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n+/, '');
  }
  pieces.push(rest);
  return pieces;
}
