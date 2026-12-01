/**
 * In-flight agent runs, keyed by channel and thread, so the stop button can abort them.
 */
export class RunStore {
  constructor() {
    /** @private @type {Map<string, Set<AbortController>>} */
    this._runs = new Map();
  }

  /**
   * @param {string} channelId
   * @param {string} threadTs
   * @returns {AbortController}
   */
  start(channelId, threadTs) {
    const key = `${channelId}:${threadTs}`;
    const controller = new AbortController();
    const runs = this._runs.get(key) ?? new Set();
    runs.add(controller);
    this._runs.set(key, runs);
    return controller;
  }

  /**
   * @param {string} channelId
   * @param {string} threadTs
   * @param {AbortController} controller
   * @returns {void}
   */
  finish(channelId, threadTs, controller) {
    const key = `${channelId}:${threadTs}`;
    const runs = this._runs.get(key);
    runs?.delete(controller);
    if (runs?.size === 0) {
      this._runs.delete(key);
    }
  }

  /**
   * Abort every run in a thread.
   * @param {string} channelId
   * @param {string} threadTs
   * @returns {void}
   */
  stop(channelId, threadTs) {
    const key = `${channelId}:${threadTs}`;
    for (const controller of this._runs.get(key) ?? []) {
      controller.abort();
    }
    this._runs.delete(key);
  }
}
