// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createMemoryObjectStore,
  createR2ObjectStore,
  publishSnapshot,
  rollbackSnapshot,
  verifyRemoteSnapshot,
} from './publish.mjs';
import { syncLeagueData } from './pipeline.mjs';
import { createFixtureFetch, createFixtureProviderSnapshot, createNhlFixture } from './test-fixtures.mjs';

const silentLogger = { info() {}, warn() {}, error() {} };
const tempDirs = [];

async function makeTempDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-publish-'));
  tempDirs.push(dir);
  return dir;
}

async function writeSnapshotAt(nowIso, variant = 0) {
  const workDir = await makeTempDir();
  const fixture = createNhlFixture();
  fixture.standings.standings[0].points = 39 + variant;
  const fixtureFetch = createFixtureFetch(fixture);
  const outputDir = path.join(workDir, 'public/data');
  const { delivery } = await syncLeagueData({
    season: '20262027',
    providers: ['moneypuck'],
    refreshMode: 'auto',
    cacheDir: path.join(workDir, 'cache'),
    outputDir,
    fetchImpl: fixtureFetch.fetchImpl,
    providerAdapters: { moneypuck: async () => createFixtureProviderSnapshot(fixture) },
    logger: silentLogger,
    now: () => new Date(nowIso),
    discoverAdapters: false,
  });
  return { outputDir, snapshotId: delivery.snapshotId };
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('publishSnapshot', () => {
  it('uploads slices and manifest, then flips the current pointer', async () => {
    const { outputDir, snapshotId } = await writeSnapshotAt('2026-12-29T13:00:00Z');
    const store = createMemoryObjectStore();

    const result = await publishSnapshot({ outputDir, store, logger: silentLogger });
    expect(result.published).toBe(true);
    expect(result.snapshotId).toBe(snapshotId);

    const current = await store.getJson('current.json');
    expect(current).toMatchObject({ snapshotId, schemaVersion: 1 });
    const manifest = await store.getJson(`snapshots/${snapshotId}/manifest.json`);
    expect(manifest.snapshotId).toBe(snapshotId);
    expect(Object.keys(manifest.slices).length).toBeGreaterThan(30);

    const sliceKey = `snapshots/${snapshotId}/league.json`;
    const league = await store.getJson(sliceKey);
    expect(league.teams).toHaveLength(32);
    expect(store.cacheControlFor(sliceKey)).toBe('public, max-age=31536000, immutable');
    expect(store.cacheControlFor('current.json')).toBe('no-cache');

    const bytes = await store.getObject(sliceKey).then((entry) => entry.body);
    const local = await store.getJson(sliceKey);
    expect(Buffer.isBuffer(bytes)).toBe(true);
    expect(local.schemaVersion).toBe(1);
  });

  it('skips a publish when every slice hash already matches current', async () => {
    const { outputDir } = await writeSnapshotAt('2026-12-29T13:00:00Z');
    const store = createMemoryObjectStore();
    await publishSnapshot({ outputDir, store, logger: silentLogger });
    const putsAfterFirst = store.putCount;

    const second = await publishSnapshot({ outputDir, store, logger: silentLogger });
    expect(second.published).toBe(false);
    expect(second.reason).toBe('unchanged');
    expect(store.putCount).toBe(putsAfterFirst);
  });

  it('reports unchanged when only volatile timestamps differ', async () => {
    const first = await writeSnapshotAt('2026-12-28T13:00:00Z');
    const second = await writeSnapshotAt('2026-12-29T13:00:00Z');
    const store = createMemoryObjectStore();
    await publishSnapshot({ outputDir: first.outputDir, store, logger: silentLogger });

    const result = await publishSnapshot({
      outputDir: second.outputDir,
      store,
      logger: silentLogger,
    });
    expect(result).toMatchObject({
      published: false,
      reason: 'unchanged',
      snapshotId: first.snapshotId,
      localSnapshotId: second.snapshotId,
    });
    expect((await store.getJson('current.json')).snapshotId).toBe(first.snapshotId);
  });

  it('prunes snapshots beyond current plus two prior', async () => {
    const { outputDir, snapshotId } = await writeSnapshotAt('2026-12-29T13:00:00Z');
    const store = createMemoryObjectStore();
    await store.putObject('snapshots/20261201T000000Z/x.json', '{}', {
      contentType: 'application/json',
    });
    await store.putObject('snapshots/20261202T000000Z/x.json', '{}', {
      contentType: 'application/json',
    });
    await store.putObject('snapshots/20261203T000000Z/x.json', '{}', {
      contentType: 'application/json',
    });

    await publishSnapshot({ outputDir, store, logger: silentLogger });
    const keys = await store.listKeys('snapshots/');
    expect(keys.some((key) => key.startsWith('snapshots/20261201T000000Z/'))).toBe(false);
    expect(keys.some((key) => key.startsWith('snapshots/20261202T000000Z/'))).toBe(true);
    expect(keys.some((key) => key.startsWith('snapshots/20261203T000000Z/'))).toBe(true);
    expect(keys.some((key) => key.startsWith(`snapshots/${snapshotId}/`))).toBe(true);
  });

  it('does not move the current pointer when an upload fails', async () => {
    const { outputDir, snapshotId } = await writeSnapshotAt('2026-12-29T13:00:00Z');
    const store = createMemoryObjectStore();
    const previous = {
      schemaVersion: 1,
      snapshotId: '20261201T000000Z',
      season: '20262027',
      generatedAt: '2026-12-01T00:00:00.000Z',
    };
    await store.putObject('current.json', `${JSON.stringify(previous)}\n`, {
      contentType: 'application/json',
      cacheControl: 'no-cache',
    });
    store.failPut = (key) => key.endsWith('shots-for.json') || key.includes('/shots-for');

    await expect(publishSnapshot({ outputDir, store, logger: silentLogger })).rejects.toThrow(
      /upload|failed/i,
    );
    expect(await store.getJson('current.json')).toEqual(previous);
    expect(await store.listKeys(`snapshots/${snapshotId}/`)).toEqual([]);
  });
});

describe('verifyRemoteSnapshot', () => {
  it('verifies slices concurrently and logs progress', async () => {
    const { outputDir, snapshotId } = await writeSnapshotAt('2026-12-29T13:00:00Z');
    const store = createMemoryObjectStore();
    await publishSnapshot({ outputDir, store, logger: silentLogger });

    let active = 0;
    let maxActive = 0;
    const slowStore = {
      async getObject(key) {
        active += 1;
        maxActive = Math.max(maxActive, active);
        try {
          await new Promise((resolve) => setTimeout(resolve, 1));
          return await store.getObject(key);
        } finally {
          active -= 1;
        }
      },
    };
    const lines = [];
    const logger = { info: (message) => lines.push(message) };

    const manifest = await verifyRemoteSnapshot(slowStore, snapshotId, {
      logger,
      concurrency: 8,
    });

    expect(manifest.snapshotId).toBe(snapshotId);
    expect(maxActive).toBeGreaterThan(1);
    expect(maxActive).toBeLessThanOrEqual(8);
    expect(lines[0]).toContain(`Verifying snapshot ${snapshotId}:`);
    expect(lines.some((line) => /\/\d+ slices \(100%\)/.test(line))).toBe(true);
  });
});

describe('rollbackSnapshot', () => {
  it('verifies the target manifest and flips the pointer', async () => {
    const first = await writeSnapshotAt('2026-12-28T13:00:00Z');
    const second = await writeSnapshotAt('2026-12-29T13:00:00Z', 1);
    const store = createMemoryObjectStore();
    await publishSnapshot({ outputDir: first.outputDir, store, logger: silentLogger });
    await publishSnapshot({ outputDir: second.outputDir, store, logger: silentLogger });
    expect((await store.getJson('current.json')).snapshotId).toBe(second.snapshotId);

    const result = await rollbackSnapshot({
      store,
      snapshotId: first.snapshotId,
      logger: silentLogger,
    });
    expect(result.snapshotId).toBe(first.snapshotId);
    expect(await store.getJson('current.json')).toMatchObject({
      snapshotId: first.snapshotId,
      generatedAt: '2026-12-28T13:00:00.000Z',
    });
  });

  it('logs the previous and target snapshot when flipping the pointer', async () => {
    const first = await writeSnapshotAt('2026-12-28T13:00:00Z');
    const second = await writeSnapshotAt('2026-12-29T13:00:00Z', 1);
    const store = createMemoryObjectStore();
    await publishSnapshot({ outputDir: first.outputDir, store, logger: silentLogger });
    await publishSnapshot({ outputDir: second.outputDir, store, logger: silentLogger });
    const lines = [];
    const logger = { ...silentLogger, info: (message) => lines.push(message) };

    await rollbackSnapshot({ store, snapshotId: first.snapshotId, logger });

    const output = lines.join('\n');
    expect(output).toContain(`current pointer: ${second.snapshotId} → ${first.snapshotId}`);
    expect(output).toMatch(/ETag .* → .*\./);
  });

  it('logs when the current pointer already targets the requested snapshot', async () => {
    const { outputDir, snapshotId } = await writeSnapshotAt('2026-12-29T13:00:00Z');
    const store = createMemoryObjectStore();
    await publishSnapshot({ outputDir, store, logger: silentLogger });
    const lines = [];
    const logger = { ...silentLogger, info: (message) => lines.push(message) };

    await rollbackSnapshot({ store, snapshotId, logger });

    expect(lines.join('\n')).toContain(`already at ${snapshotId}`);
  });

  it('rejects a missing snapshot and leaves current unchanged', async () => {
    const { outputDir, snapshotId } = await writeSnapshotAt('2026-12-29T13:00:00Z');
    const store = createMemoryObjectStore();
    await publishSnapshot({ outputDir, store, logger: silentLogger });

    await expect(
      rollbackSnapshot({ store, snapshotId: '20261201T000000Z', logger: silentLogger }),
    ).rejects.toThrow(/missing|not found|unknown/i);
    expect((await store.getJson('current.json')).snapshotId).toBe(snapshotId);
  });

  it('rejects a corrupted target slice and leaves current unchanged', async () => {
    const first = await writeSnapshotAt('2026-12-28T13:00:00Z');
    const second = await writeSnapshotAt('2026-12-29T13:00:00Z', 1);
    const store = createMemoryObjectStore();
    await publishSnapshot({ outputDir: first.outputDir, store, logger: silentLogger });
    await publishSnapshot({ outputDir: second.outputDir, store, logger: silentLogger });

    const key = `snapshots/${first.snapshotId}/league.json`;
    await store.putObject(key, '{"tampered":true}\n', { contentType: 'application/json' });

    await expect(
      rollbackSnapshot({ store, snapshotId: first.snapshotId, logger: silentLogger }),
    ).rejects.toThrow(/checksum|hash|mismatch/i);
    expect((await store.getJson('current.json')).snapshotId).toBe(second.snapshotId);
  });
});

describe('createR2ObjectStore', () => {
  it('lists keys from a ListObjectsV2 XML response without double-reading the body', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <IsTruncated>false</IsTruncated>
  <Contents><Key>snapshots/20261224T184123Z/league.json</Key></Contents>
  <Contents><Key>snapshots/20261224T184123Z/manifest.json</Key></Contents>
</ListBucketResult>`;
    let requestedUrl = '';
    const store = createR2ObjectStore({
      accountId: 'acct123',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'secret',
      bucket: 'datadeke-data',
      now: () => new Date('2026-12-29T13:00:00Z'),
      fetchImpl: async (url) => {
        requestedUrl = url;
        return new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } });
      },
    });

    await expect(store.listKeys('snapshots/')).resolves.toEqual([
      'snapshots/20261224T184123Z/league.json',
      'snapshots/20261224T184123Z/manifest.json',
    ]);
    expect(requestedUrl).toContain('list-type=2');
    expect(requestedUrl).toContain('prefix=snapshots%2F');
  });

  it('retries a transient network failure before giving up', async () => {
    let calls = 0;
    const store = createR2ObjectStore({
      accountId: 'acct123',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'secret',
      bucket: 'datadeke-data',
      now: () => new Date('2026-12-29T13:00:00Z'),
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          const error = new TypeError('fetch failed');
          error.cause = {
            code: 'ERR_SSL_TLS_ALERT_BAD_RECORD_MAC',
            message: 'tls alert bad record mac',
          };
          throw error;
        }
        return new Response('', { status: 200, headers: { etag: '"abc"' } });
      },
    });

    await expect(store.putObject('x.json', '{}')).resolves.toEqual({ etag: '"abc"' });
    expect(calls).toBe(2);
  });

  it('reports a contextual error when network failures persist', async () => {
    const store = createR2ObjectStore({
      accountId: 'acct123',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'secret',
      bucket: 'datadeke-data',
      fetchImpl: async () => {
        const error = new TypeError('fetch failed');
        error.cause = { code: 'ERR_SSL_TLS_ALERT_BAD_RECORD_MAC', message: 'tls alert' };
        throw error;
      },
    });

    await expect(store.putObject('x.json', '{}')).rejects.toThrow(
      /R2 PUT request failed: ERR_SSL_TLS_ALERT_BAD_RECORD_MAC/,
    );
  });

  it('sends a SigV4-signed PUT to the R2 S3 endpoint', async () => {
    const calls = [];
    const store = createR2ObjectStore({
      accountId: 'acct123',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'secret',
      bucket: 'datadeke-data',
      now: () => new Date('2026-12-29T13:00:00Z'),
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return new Response('', { status: 200, headers: { etag: '""' } });
      },
    });

    const body = '{"schemaVersion":1}\n';
    await store.putObject('current.json', body, {
      contentType: 'application/json',
      cacheControl: 'no-cache',
    });

    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe('https://acct123.r2.cloudflarestorage.com/datadeke-data/current.json');
    expect(init.method).toBe('PUT');
    expect(init.headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/20261229\/auto\/s3\/aws4_request, SignedHeaders=/,
    );
    expect(init.headers['x-amz-content-sha256']).toBe(
      createHash('sha256').update(body).digest('hex'),
    );
    expect(init.headers['cache-control']).toBe('no-cache');
    expect(init.headers['content-type']).toBe('application/json');
  });
});
