// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createCache } from './cache.mjs';

const tempDirs = [];

async function makeTempDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-cache-'));
  tempDirs.push(dir);
  return dir;
}

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  const responseBody = status === 204 || status === 304 ? null : JSON.stringify(body);
  return new Response(responseBody, { status, headers });
}

function byteResponse(body, { status = 200, headers = {} } = {}) {
  const responseBody = status === 204 || status === 304 ? null : body;
  return new Response(responseBody, { status, headers });
}

const silentLogger = { info() {}, warn() {}, error() {} };

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('createCache', () => {
  it('fetches JSON, writes cache metadata, and reuses it with a conditional 304', async () => {
    const dir = await makeTempDir();
    const requests = [];
    let calls = 0;
    const fetchImpl = async (url, init) => {
      calls += 1;
      requests.push({ url, headers: init.headers });
      if (calls === 1) {
        return jsonResponse({ ok: 1 }, { headers: { ETag: '"abc"', 'Last-Modified': 'Mon, 21 Dec 2026 00:00:00 GMT' } });
      }
      expect(init.headers['If-None-Match']).toBe('"abc"');
      expect(init.headers['If-Modified-Since']).toBe('Mon, 21 Dec 2026 00:00:00 GMT');
      return jsonResponse(null, { status: 304 });
    };
    const cache = createCache({ dir, refreshMode: 'auto', fetchImpl, logger: silentLogger });

    expect(await cache.fetchJson('https://example.test/a')).toEqual({ ok: 1 });
    expect(await cache.fetchJson('https://example.test/a')).toEqual({ ok: 1 });

    expect(requests).toHaveLength(2);
    expect(requests[0].headers.Accept).toBe('application/json');
  });

  it('force mode bypasses cached headers and overwrites changed data', async () => {
    const dir = await makeTempDir();
    let calls = 0;
    const fetchImpl = async (_url, init) => {
      calls += 1;
      expect(init.headers['If-None-Match']).toBeUndefined();
      return jsonResponse({ version: calls }, { headers: { ETag: `"v${calls}"` } });
    };

    const autoCache = createCache({ dir, refreshMode: 'auto', fetchImpl, logger: silentLogger });
    expect(await autoCache.fetchJson('https://example.test/a')).toEqual({ version: 1 });

    const forceCache = createCache({ dir, refreshMode: 'force', fetchImpl, logger: silentLogger });
    expect(await forceCache.fetchJson('https://example.test/a')).toEqual({ version: 2 });
    expect(calls).toBe(2);
  });

  it('offline mode reads cached data without calling fetch and reports cache misses clearly', async () => {
    const dir = await makeTempDir();
    const fetchImpl = async () => jsonResponse({ cached: true });
    const autoCache = createCache({ dir, refreshMode: 'auto', fetchImpl, logger: silentLogger });
    await autoCache.fetchJson('https://example.test/cached');

    let offlineCalls = 0;
    const offlineCache = createCache({
      dir,
      refreshMode: 'offline',
      fetchImpl: async () => {
        offlineCalls += 1;
        throw new Error('should not fetch');
      },
      logger: silentLogger,
    });

    expect(await offlineCache.fetchJson('https://example.test/cached')).toEqual({ cached: true });
    expect(offlineCalls).toBe(0);
    await expect(offlineCache.fetchJson('https://example.test/missing')).rejects.toThrow(
      /Offline cache miss.*example\.test\/missing/,
    );
  });

  it('caches text downloads with conditional requests and offline reuse', async () => {
    const dir = await makeTempDir();
    const requests = [];
    let calls = 0;
    const csv = 'team,season\nANA,2026\n';
    const fetchImpl = async (url, init) => {
      calls += 1;
      requests.push({ url, headers: init.headers });
      if (calls === 1) {
        return new Response(csv, {
          status: 200,
          headers: { 'Content-Type': 'text/csv', ETag: '"csv-v1"' },
        });
      }
      expect(init.headers['If-None-Match']).toBe('"csv-v1"');
      return new Response(null, { status: 304, headers: { ETag: '"csv-v1"' } });
    };
    const cache = createCache({ dir, refreshMode: 'auto', fetchImpl, logger: silentLogger });

    expect(await cache.fetchText('https://example.test/teams.csv')).toBe(csv);
    expect(await cache.fetchText('https://example.test/teams.csv')).toBe(csv);
    expect(requests).toHaveLength(2);
    expect(requests[0].headers.Accept).toMatch(/text\/csv/);

    const offlineCache = createCache({
      dir,
      refreshMode: 'offline',
      fetchImpl: async () => {
        throw new Error('offline mode should not call fetch');
      },
      logger: silentLogger,
    });
    expect(await offlineCache.fetchText('https://example.test/teams.csv')).toBe(csv);
    await expect(offlineCache.fetchText('https://example.test/missing.csv')).rejects.toThrow(
      /Offline cache miss/,
    );
  });

  it('caches binary downloads and returns the exact bytes from cache', async () => {
    const dir = await makeTempDir();
    const bytes = Buffer.from([0, 1, 2, 3, 127, 128, 255]);
    let calls = 0;
    const fetchImpl = async (_url, init) => {
      calls += 1;
      if (calls === 1) {
        return byteResponse(bytes, {
          headers: { 'Content-Type': 'application/zip', ETag: '"zip-v1"' },
        });
      }
      expect(init.headers['If-None-Match']).toBe('"zip-v1"');
      return byteResponse(null, { status: 304, headers: { ETag: '"zip-v1"' } });
    };
    const cache = createCache({ dir, refreshMode: 'auto', fetchImpl, logger: silentLogger });

    const first = await cache.fetchBuffer('https://example.test/shots.zip');
    expect(Buffer.isBuffer(first)).toBe(true);
    expect(first.equals(bytes)).toBe(true);
    const second = await cache.fetchBuffer('https://example.test/shots.zip');
    expect(second.equals(bytes)).toBe(true);
    expect(calls).toBe(2);

    const offlineCache = createCache({
      dir,
      refreshMode: 'offline',
      fetchImpl: async () => {
        throw new Error('offline mode should not call fetch');
      },
      logger: silentLogger,
    });
    const offline = await offlineCache.fetchBuffer('https://example.test/shots.zip');
    expect(offline.equals(bytes)).toBe(true);
  });

  it('retries retryable responses and non-retryable failures include context', async () => {
    const dir = await makeTempDir();
    let calls = 0;
    const flakyCache = createCache({
      dir,
      refreshMode: 'auto',
      retryAttempts: 3,
      retryDelayMs: 0,
      logger: silentLogger,
      fetchImpl: async () => {
        calls += 1;
        return calls === 1
          ? jsonResponse({ message: 'rate limit' }, { status: 429 })
          : jsonResponse({ ok: true });
      },
    });
    await expect(flakyCache.fetchJson('https://example.test/flaky')).resolves.toEqual({ ok: true });
    expect(calls).toBe(2);

    const failingCache = createCache({
      dir,
      refreshMode: 'auto',
      retryAttempts: 1,
      retryDelayMs: 0,
      logger: silentLogger,
      fetchImpl: async () => jsonResponse({ message: 'missing' }, { status: 404 }),
    });
    await expect(failingCache.fetchJson('https://example.test/404')).rejects.toThrow(
      /404.*example\.test\/404/,
    );
  });
});
