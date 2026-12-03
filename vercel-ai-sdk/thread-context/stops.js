import { getCache } from '@vercel/functions';

/**
 * Stop button presses, keyed by channel and thread.
 *
 * On Vercel the stop arrives in a different function invocation than the run it stops, so
 * runs check this shared cache instead of memory.
 */
export class StopStore {
  /**
   * @param {import('@vercel/functions').RuntimeCache} [cache]
   * @param {number} [ttlSeconds=3600]
   */
  constructor(cache = getCache({ namespace: 'stops' }), ttlSeconds = 3600) {
    /** @private @type {import('@vercel/functions').RuntimeCache} */
    this._cache = cache;
    /** @private @type {number} */
    this._ttlSeconds = ttlSeconds;
  }

  /**
   * @param {string} channelId
   * @param {string} threadTs
   * @param {string} stoppedTs - When the stop button was pressed.
   * @returns {Promise<void>}
   */
  async stop(channelId, threadTs, stoppedTs) {
    await this._cache.set(`${channelId}:${threadTs}`, stoppedTs, { ttl: this._ttlSeconds });
  }

  /**
   * Whether the thread was stopped after the message at `messageTs`, so a later message starts fresh.
   * A cache that can't be read counts as not stopped, so the run's own reply or error still posts.
   * @param {string} channelId
   * @param {string} threadTs
   * @param {string} messageTs
   * @returns {Promise<boolean>}
   */
  async isStopped(channelId, threadTs, messageTs) {
    try {
      const stoppedTs = await this._cache.get(`${channelId}:${threadTs}`);
      return typeof stoppedTs === 'string' && Number(stoppedTs) > Number(messageTs);
    } catch (e) {
      console.error('Failed to read the stop marker', e);
      return false;
    }
  }
}
