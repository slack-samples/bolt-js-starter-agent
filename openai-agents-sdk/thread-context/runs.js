/**
 * In-flight agent runs, keyed by channel and thread, so the stop button can abort them.
 */
export class RunStore {
  constructor() {
    /** @private @type {Map<string, Map<AbortController, number>>} */
    this._runs = new Map();
  }

  /**
   * @param {string} channelId
   * @param {string} threadTs
   * @param {string} messageTs - The message the run answers.
   * @returns {AbortController}
   */
  start(channelId, threadTs, messageTs) {
    const key = `${channelId}:${threadTs}`;
    const controller = new AbortController();
    const runs = this._runs.get(key) ?? new Map();
    runs.set(controller, Number(messageTs));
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
   * Abort a thread's runs for messages from before the stop, so a run that started after it keeps going.
   * @param {string} channelId
   * @param {string} threadTs
   * @param {string} stoppedTs - When the stop button was pressed.
   * @returns {void}
   */
  stop(channelId, threadTs, stoppedTs) {
    const key = `${channelId}:${threadTs}`;
    const runs = this._runs.get(key);
    for (const [controller, messageTs] of runs ?? []) {
      if (messageTs < Number(stoppedTs)) {
        controller.abort();
        runs?.delete(controller);
      }
    }
    if (runs?.size === 0) {
      this._runs.delete(key);
    }
  }
}
