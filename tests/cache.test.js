import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheRemember, cacheGet, cachePut, cacheForget, cacheFlush } from '../src/helpers/cache.js';

test('cachePut then cacheGet returns the value', () => {
  cacheFlush();
  cachePut('key', { hello: 'world' }, 60);
  assert.deepEqual(cacheGet('key'), { hello: 'world' });
});

test('cacheGet returns undefined after TTL expiry', async () => {
  cacheFlush();
  cachePut('key', 'value', 0.05); // 50ms
  assert.equal(cacheGet('key'), 'value');
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(cacheGet('key'), undefined);
});

test('cacheForget removes the value', () => {
  cacheFlush();
  cachePut('key', 'value', 60);
  cacheForget('key');
  assert.equal(cacheGet('key'), undefined);
});

test('cacheRemember produces and caches the value', async () => {
  cacheFlush();
  let calls = 0;
  const producer = async () => {
    calls++;
    return 'token';
  };

  assert.equal(await cacheRemember('key', 60, producer), 'token');
  assert.equal(await cacheRemember('key', 60, producer), 'token');
  assert.equal(calls, 1, 'producer should only run once');
});

test('cacheRemember deduplicates concurrent producers', async () => {
  cacheFlush();
  let calls = 0;
  const producer = async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 30));
    return 'token';
  };

  const [a, b, c] = await Promise.all([
    cacheRemember('key', 60, producer),
    cacheRemember('key', 60, producer),
    cacheRemember('key', 60, producer),
  ]);

  assert.deepEqual([a, b, c], ['token', 'token', 'token']);
  assert.equal(calls, 1, 'concurrent calls should share one producer invocation');
});
