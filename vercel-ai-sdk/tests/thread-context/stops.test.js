import assert from 'node:assert';
import { describe, it, mock } from 'node:test';

import { StopStore } from '../../thread-context/stops.js';

describe('StopStore', () => {
  it('counts a cache that fails to read as not stopped', async () => {
    const error = mock.method(console, 'error', () => {});
    const store = new StopStore(
      {
        get: async () => {
          throw new Error('cache unavailable');
        },
      },
      3600,
    );

    assert.strictEqual(await store.isStopped('C123', '1.0', '2.0'), false);
    assert.strictEqual(error.mock.callCount(), 1);
    error.mock.restore();
  });
});
