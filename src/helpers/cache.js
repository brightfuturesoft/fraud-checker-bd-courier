/**
 * Minimal in-memory cache with TTL + in-flight request de-duplication.
 * Port of Laravel's Cache::remember().
 */

const store = new Map();

/**
 * Get a cached value, or produce and store it.
 *
 * Concurrent calls with the same key while the producer is pending share
 * a single producer invocation.
 *
 * @param {string} key
 * @param {number} ttlSeconds
 * @param {() => Promise<any>} producer
 * @returns {Promise<any>}
 */
export async function cacheRemember(key, ttlSeconds, producer) {
  const entry = store.get(key);

  // Fresh value
  if (entry && entry.expiresAt > Date.now()) {
    return entry.value;
  }

  // Another call already producing this value
  if (entry && entry.pending) {
    return entry.pending;
  }

  const pending = (async () => {
    const value = await producer();
    store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    return value;
  })();

  store.set(key, { pending });

  try {
    return await pending;
  } finally {
    const current = store.get(key);
    if (current && current.pending === pending) {
      store.delete(key);
    }
  }
}

/**
 * Get a cached value if present and not expired.
 *
 * @param {string} key
 * @returns {any}
 */
export function cacheGet(key) {
  const entry = store.get(key);
  if (entry && entry.expiresAt > Date.now()) {
    return entry.value;
  }
  store.delete(key);
  return undefined;
}

/**
 * Store a value with a TTL in seconds.
 *
 * @param {string} key
 * @param {any} value
 * @param {number} ttlSeconds
 */
export function cachePut(key, value, ttlSeconds) {
  store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

/**
 * Remove a cached value (port of Cache::forget).
 *
 * @param {string} key
 */
export function cacheForget(key) {
  store.delete(key);
}

/**
 * Clear cached values (useful for tests).
 */
export function cacheFlush() {
  store.clear();
}
