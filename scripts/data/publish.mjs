import { createHash, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const POINTER_CACHE_CONTROL = 'no-cache';
export const SNAPSHOT_ROOT_PREFIX = 'snapshots/';
export const CURRENT_KEY = 'current.json';
const DEFAULT_RETENTION = 3;
const DEFAULT_UPLOAD_CONCURRENCY = 6;
const DEFAULT_VERIFY_CONCURRENCY = 16;

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

function md5Hex(value) {
  return createHash('md5').update(value).digest('hex');
}

function hmac(key, value) {
  return createHmac('sha256', key).update(value).digest();
}

function awsUriEncode(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) => {
    return `%${character.charCodeAt(0).toString(16).toUpperCase()}`;
  });
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

const FETCH_ATTEMPTS = 3;
const FETCH_RETRY_BASE_MS = 250;

async function fetchWithRetry(fetchImpl, url, init) {
  let lastError;
  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt += 1) {
    try {
      return await fetchImpl(url, init);
    } catch (error) {
      lastError = error;
      if (attempt === FETCH_ATTEMPTS) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, FETCH_RETRY_BASE_MS * attempt));
    }
  }
  const cause = lastError?.cause;
  const detail =
    cause?.code ?? cause?.message ?? lastError?.message ?? 'network error';
  throw new Error(`R2 ${init.method} request failed: ${detail}`, { cause: lastError });
}

function normalizeEtag(etag) {
  return typeof etag === 'string' ? etag.replace(/^"|"$/g, '').toLowerCase() : null;
}

function assertSafeSnapshotId(snapshotId) {
  if (typeof snapshotId !== 'string' || !/^[A-Za-z0-9._-]+$/.test(snapshotId)) {
    throw new Error(`Invalid snapshot id "${snapshotId}".`);
  }
}

export function createMemoryObjectStore() {
  const objects = new Map();
  const store = {
    putCount: 0,
    failPut: null,
    failGet: null,
    async putObject(key, body, options = {}) {
      if (store.failPut?.(key)) {
        throw new Error(`Simulated upload failure for ${key}.`);
      }
      const buffer = Buffer.isBuffer(body) ? Buffer.from(body) : Buffer.from(String(body));
      store.putCount += 1;
      objects.set(key, {
        body: buffer,
        contentType: options.contentType ?? null,
        cacheControl: options.cacheControl ?? null,
      });
      return { etag: `"${md5Hex(buffer)}"` };
    },
    async getObject(key) {
      if (store.failGet?.(key)) {
        throw new Error(`Simulated read failure for ${key}.`);
      }
      const entry = objects.get(key);
      if (!entry) {
        return null;
      }
      return { body: Buffer.from(entry.body), etag: `"${md5Hex(entry.body)}"` };
    },
    async getJson(key) {
      const response = await store.getObject(key);
      return response ? JSON.parse(response.body.toString('utf8')) : null;
    },
    async listKeys(prefix = '') {
      return [...objects.keys()].filter((key) => key.startsWith(prefix)).sort();
    },
    async deleteObject(key) {
      objects.delete(key);
    },
    cacheControlFor(key) {
      return objects.get(key)?.cacheControl ?? null;
    },
    setObjectRaw(key, body, options = {}) {
      const buffer = Buffer.isBuffer(body) ? Buffer.from(body) : Buffer.from(String(body));
      objects.set(key, {
        body: buffer,
        contentType: options.contentType ?? null,
        cacheControl: options.cacheControl ?? null,
      });
    },
  };
  return store;
}

export function createR2ObjectStore({
  accountId,
  accessKeyId,
  secretAccessKey,
  bucket,
  fetchImpl = fetch,
  now = () => new Date(),
  region = 'auto',
} = {}) {
  for (const [name, value] of Object.entries({
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
  })) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error(`R2 configuration is missing ${name}.`);
    }
  }
  const host = `${accountId.trim()}.r2.cloudflarestorage.com`;
  const bucketName = bucket.trim();

  async function request(method, key, { body, contentType, cacheControl, query } = {}) {
    const encodedKey = key
      ? key
          .split('/')
          .map(awsUriEncode)
          .join('/')
      : '';
    const canonicalUri = key ? `/${bucketName}/${encodedKey}` : `/${bucketName}`;
    const queryEntries = query
      ? Object.entries(query).filter(([, value]) => value !== undefined && value !== null)
      : [];
    const canonicalQuery = queryEntries
      .map(([name, value]) => `${awsUriEncode(name)}=${awsUriEncode(String(value))}`)
      .sort()
      .join('&');
    const payload = body === undefined ? Buffer.alloc(0) : Buffer.from(body);
    const payloadHash = sha256Hex(payload);
    const date = now();
    const amzDate = date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const dateStamp = amzDate.slice(0, 8);

    const signedHeaderEntries = [
      ['host', host],
      ['x-amz-content-sha256', payloadHash],
      ['x-amz-date', amzDate],
      ...(contentType ? [['content-type', contentType]] : []),
      ...(cacheControl ? [['cache-control', cacheControl]] : []),
    ].sort(([left], [right]) => left.localeCompare(right));
    const canonicalHeaders = signedHeaderEntries
      .map(([name, value]) => `${name}:${value}\n`)
      .join('');
    const signedHeaders = signedHeaderEntries.map(([name]) => name).join(';');
    const canonicalRequest = [
      method,
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');
    const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');
    const signingKey = hmac(
      hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), region), 's3'),
      'aws4_request',
    );
    const signature = hmac(signingKey, stringToSign).toString('hex');

    const headers = {};
    if (contentType) {
      headers['content-type'] = contentType;
    }
    if (cacheControl) {
      headers['cache-control'] = cacheControl;
    }
    headers['x-amz-content-sha256'] = payloadHash;
    headers['x-amz-date'] = amzDate;
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const url = `https://${host}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`;
    const init = { method, headers };
    if (method !== 'GET' && method !== 'HEAD' && method !== 'DELETE' && body !== undefined) {
      init.body = payload;
    }

    const response = await fetchWithRetry(fetchImpl, url, init);
    const text =
      method === 'GET' || method === 'HEAD'
        ? null
        : await response.text().catch(() => '');
    return { response, text };
  }

  return {
    async putObject(key, body, options = {}) {
      const { response, text } = await request('PUT', key, {
        body,
        contentType: options.contentType,
        cacheControl: options.cacheControl,
      });
      if (!response.ok) {
        throw new Error(
          `R2 upload failed for ${key}: HTTP ${response.status}${text ? ` ${text}` : ''}`,
        );
      }
      return { etag: response.headers.get('etag') };
    },
    async getObject(key) {
      const { response } = await request('GET', key);
      if (response.status === 404) {
        return null;
      }
      if (!response.ok) {
        throw new Error(`R2 read failed for ${key}: HTTP ${response.status}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      return {
        body: Buffer.from(arrayBuffer),
        etag: response.headers.get('etag'),
      };
    },
    async getJson(key) {
      const response = await this.getObject(key);
      return response ? JSON.parse(response.body.toString('utf8')) : null;
    },
    async listKeys(prefix = '') {
      const keys = [];
      let continuationToken;
      do {
        const { response, text } = await request('GET', null, {
          query: {
            'list-type': '2',
            prefix,
            ...(continuationToken ? { 'continuation-token': continuationToken } : {}),
          },
        });
        if (!response.ok) {
          const errorBody = await response.text().catch(() => '');
          throw new Error(
            `R2 list failed for prefix ${prefix}: HTTP ${response.status}${
              errorBody ? ` ${errorBody}` : ''
            }`,
          );
        }
        const body = await response.text();
        for (const match of body.matchAll(/<Key>([\s\S]*?)<\/Key>/g)) {
          keys.push(
            match[1]
              .replace(/&amp;/g, '&')
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&quot;/g, '"')
              .replace(/&apos;/g, "'"),
          );
        }
        const truncated = /<IsTruncated>true<\/IsTruncated>/i.test(body);
        const tokenMatch = /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/i.exec(body);
        continuationToken = truncated && tokenMatch ? tokenMatch[1] : undefined;
      } while (continuationToken);
      return keys.sort();
    },
    async deleteObject(key) {
      const { response, text } = await request('DELETE', key);
      if (!response.ok && response.status !== 404) {
        throw new Error(
          `R2 delete failed for ${key}: HTTP ${response.status}${text ? ` ${text}` : ''}`,
        );
      }
    },
  };
}

export function createR2StoreFromEnv(env = process.env, options = {}) {
  return createR2ObjectStore({
    accountId: env.R2_ACCOUNT_ID,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    bucket: env.R2_BUCKET,
    ...options,
  });
}

async function runWithConcurrency(items, limit, worker) {
  let index = 0;
  let firstError = null;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (firstError === null) {
      const currentIndex = index;
      index += 1;
      if (currentIndex >= items.length) {
        return;
      }
      try {
        await worker(items[currentIndex]);
      } catch (error) {
        if (firstError === null) {
          firstError = error;
        }
        return;
      }
    }
  });
  await Promise.all(workers);
  if (firstError !== null) {
    throw firstError;
  }
}

async function readLocalSnapshot(outputDir) {
  const current = JSON.parse(await readFile(path.join(outputDir, CURRENT_KEY), 'utf8'));
  if (current?.schemaVersion !== 1 || typeof current.snapshotId !== 'string') {
    throw new Error('Local current.json is malformed.');
  }
  const snapshotDir = path.join(outputDir, 'snapshots', current.snapshotId);
  const manifest = JSON.parse(await readFile(path.join(snapshotDir, 'manifest.json'), 'utf8'));
  if (manifest?.snapshotId !== current.snapshotId) {
    throw new Error('Local manifest snapshotId does not match current.json.');
  }
  if (!manifest?.slices || Object.keys(manifest.slices).length === 0) {
    throw new Error('Local manifest does not list any slices.');
  }
  return { current, manifest, snapshotDir };
}

export async function verifyLocalSnapshot(outputDir) {
  const { current, manifest, snapshotDir } = await readLocalSnapshot(outputDir);
  for (const [relativePath, expected] of Object.entries(manifest.slices)) {
    let body;
    try {
      body = await readFile(path.join(snapshotDir, relativePath));
    } catch {
      throw new Error(`Local snapshot slice is missing: ${relativePath}.`);
    }
    if (body.length !== expected.bytes) {
      throw new Error(`Local snapshot slice size mismatch for ${relativePath}.`);
    }
    if (sha256Hex(body) !== expected.sha256) {
      throw new Error(`Local snapshot slice checksum mismatch for ${relativePath}.`);
    }
  }
  return { current, manifest, snapshotDir };
}

export async function verifyRemoteSnapshot(
  store,
  snapshotId,
  { logger = null, concurrency = DEFAULT_VERIFY_CONCURRENCY } = {},
) {
  assertSafeSnapshotId(snapshotId);
  const prefix = `${SNAPSHOT_ROOT_PREFIX}${snapshotId}/`;
  const manifestEntry = await store.getObject(`${prefix}manifest.json`);
  if (!manifestEntry) {
    throw new Error(`Cannot roll back: snapshot ${snapshotId} is missing from storage.`);
  }
  let manifest;
  try {
    manifest = JSON.parse(manifestEntry.body.toString('utf8'));
  } catch {
    throw new Error(`Snapshot ${snapshotId} has a malformed manifest.`);
  }
  if (manifest?.snapshotId !== snapshotId) {
    throw new Error(`Snapshot ${snapshotId} manifest has a mismatched snapshotId.`);
  }
  const sliceEntries = Object.entries(manifest?.slices ?? {});
  if (sliceEntries.length === 0) {
    throw new Error(`Snapshot ${snapshotId} manifest lists no slices.`);
  }
  let totalBytes = 0;
  for (const [relativePath, expected] of sliceEntries) {
    if (!expected || typeof expected.sha256 !== 'string' || typeof expected.bytes !== 'number') {
      throw new Error(`Snapshot ${snapshotId} manifest slice ${relativePath} is malformed.`);
    }
    totalBytes += expected.bytes;
  }

  const total = sliceEntries.length;
  const progressStep = Math.max(1, Math.ceil(total / 10));
  let completed = 0;
  let leagueBody = null;
  logger?.info?.(
    `Verifying snapshot ${snapshotId}: ${total} slices (${(totalBytes / 1048576).toFixed(1)} MB).`,
  );
  await runWithConcurrency(
    sliceEntries,
    Math.max(1, concurrency),
    async ([relativePath, expected]) => {
      const entry = await store.getObject(`${prefix}${relativePath}`);
      if (!entry) {
        throw new Error(`Snapshot ${snapshotId} is missing slice ${relativePath}.`);
      }
      if (entry.body.length !== expected.bytes) {
        throw new Error(`Snapshot ${snapshotId} slice ${relativePath} size mismatch.`);
      }
      if (sha256Hex(entry.body) !== expected.sha256) {
        throw new Error(`Snapshot ${snapshotId} slice ${relativePath} checksum mismatch.`);
      }
      if (relativePath === 'league.json') {
        leagueBody = entry.body;
      }
      completed += 1;
      if (completed === total || completed % progressStep === 0) {
        logger?.info?.(
          `Verifying snapshot ${snapshotId}: ${completed}/${total} slices (${Math.round(
            (completed / total) * 100,
          )}%).`,
        );
      }
    },
  );
  if (!leagueBody) {
    throw new Error(`Snapshot ${snapshotId} is missing league.json.`);
  }
  const league = JSON.parse(leagueBody.toString('utf8'));
  if (!sameJson(league.counts, manifest.counts)) {
    throw new Error(`Snapshot ${snapshotId} counts do not match league.json.`);
  }
  return manifest;
}

function slicesMatch(leftManifest, rightManifest) {
  if (!leftManifest?.slices || !rightManifest?.slices) {
    return false;
  }
  const leftKeys = Object.keys(leftManifest.slices);
  const rightKeys = Object.keys(rightManifest.slices);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }
  return leftKeys.every((key) => {
    const left = leftManifest.slices[key];
    const right = rightManifest.slices[key];
    return (
      right &&
      left.sha256 === right.sha256 &&
      left.bytes === right.bytes
    );
  });
}

function snapshotIdsFromKeys(keys) {
  const ids = new Set();
  for (const key of keys) {
    const match = /^snapshots\/([^/]+)\//.exec(key);
    if (match) {
      ids.add(match[1]);
    }
  }
  return ids;
}

export async function publishSnapshot({
  outputDir,
  store,
  logger = console,
  keep = DEFAULT_RETENTION,
}) {
  const { current, manifest, snapshotDir } = await verifyLocalSnapshot(outputDir);
  if (!Number.isInteger(keep) || keep < 1) {
    throw new Error('Retention keep count must be a positive integer.');
  }
  if (!store) {
    throw new Error('A storage target is required to publish a snapshot.');
  }

  const remoteCurrent = await store.getJson(CURRENT_KEY);
  if (remoteCurrent?.snapshotId) {
    const remoteManifest = await store
      .getJson(`${SNAPSHOT_ROOT_PREFIX}${remoteCurrent.snapshotId}/manifest.json`)
      .catch(() => null);
    const sameFingerprint =
      typeof manifest.contentFingerprint === 'string' &&
      typeof remoteManifest?.contentFingerprint === 'string' &&
      manifest.contentFingerprint === remoteManifest.contentFingerprint;
    if (sameFingerprint || slicesMatch(manifest, remoteManifest)) {
      logger.info?.(
        `Published snapshot content is unchanged from ${remoteCurrent.snapshotId}; skipping publish.`,
      );
      return {
        published: false,
        reason: 'unchanged',
        snapshotId: remoteCurrent.snapshotId,
        localSnapshotId: current.snapshotId,
      };
    }
  }

  const prefix = `${SNAPSHOT_ROOT_PREFIX}${current.snapshotId}/`;
  const uploadedKeys = [];
  let flipped = false;

  try {
    await runWithConcurrency(
      Object.entries(manifest.slices),
      DEFAULT_UPLOAD_CONCURRENCY,
      async ([relativePath, expected]) => {
        const body = await readFile(path.join(snapshotDir, relativePath));
        if (body.length !== expected.bytes || sha256Hex(body) !== expected.sha256) {
          throw new Error(`Local snapshot slice changed during publish: ${relativePath}.`);
        }
        const key = `${prefix}${relativePath}`;
        const { etag } = await store.putObject(key, body, {
          contentType: 'application/json',
          cacheControl: IMMUTABLE_CACHE_CONTROL,
        });
        uploadedKeys.push(key);
        const normalized = normalizeEtag(etag);
        if (normalized && /^[a-f0-9]{32}$/.test(normalized) && normalized !== md5Hex(body)) {
          throw new Error(`Upload verification failed for ${relativePath}: ETag mismatch.`);
        }
      },
    );

    const manifestBody = await readFile(path.join(snapshotDir, 'manifest.json'));
    const manifestKey = `${prefix}manifest.json`;
    await store.putObject(manifestKey, manifestBody, {
      contentType: 'application/json',
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    });
    uploadedKeys.push(manifestKey);
    const remoteManifestEntry = await store.getObject(manifestKey);
    if (!remoteManifestEntry || !remoteManifestEntry.body.equals(manifestBody)) {
      throw new Error('Upload verification failed for manifest.json.');
    }

    const latestCurrent = await store.getJson(CURRENT_KEY);
    if ((latestCurrent?.snapshotId ?? null) !== (remoteCurrent?.snapshotId ?? null)) {
      throw new Error('The current pointer changed while publishing; publish aborted.');
    }

    const pointerBody = `${JSON.stringify(current, null, 2)}\n`;
    const { etag } = await store.putObject(CURRENT_KEY, pointerBody, {
      contentType: 'application/json',
      cacheControl: POINTER_CACHE_CONTROL,
    });
    const normalizedPointerEtag = normalizeEtag(etag);
    if (
      normalizedPointerEtag &&
      /^[a-f0-9]{32}$/.test(normalizedPointerEtag) &&
      normalizedPointerEtag !== md5Hex(pointerBody)
    ) {
      throw new Error('Upload verification failed for current.json.');
    }
    flipped = true;

    const keys = await store.listKeys(SNAPSHOT_ROOT_PREFIX);
    const ids = [...snapshotIdsFromKeys(keys)];
    const older = ids
      .filter((id) => id !== current.snapshotId)
      .sort()
      .reverse();
    const keepIds = new Set([current.snapshotId, ...older.slice(0, keep - 1)]);
    const pruned = new Set();
    const pruneKeys = keys.filter((key) => {
      const match = /^snapshots\/([^/]+)\//.exec(key);
      return match && !keepIds.has(match[1]);
    });
    for (const key of pruneKeys) {
      await store.deleteObject(key);
      const match = /^snapshots\/([^/]+)\//.exec(key);
      if (match) {
        pruned.add(match[1]);
      }
    }

    logger.info?.(
      `Published snapshot ${current.snapshotId} (${uploadedKeys.length} objects)${
        pruned.size > 0 ? `; pruned ${[...pruned].sort().join(', ')}` : ''
      }.`,
    );
    return {
      published: true,
      snapshotId: current.snapshotId,
      objectsUploaded: uploadedKeys.length,
      prunedSnapshots: [...pruned].sort(),
    };
  } catch (error) {
    if (!flipped) {
      await Promise.allSettled(uploadedKeys.map((key) => store.deleteObject(key)));
    }
    throw error;
  }
}

export async function rollbackSnapshot({ store, snapshotId, logger = console }) {
  if (!store) {
    throw new Error('A storage target is required to roll back a snapshot.');
  }
  assertSafeSnapshotId(snapshotId);
  const previousEntry = await store.getObject(CURRENT_KEY);
  let previousSnapshotId = null;
  if (previousEntry) {
    try {
      previousSnapshotId =
        JSON.parse(previousEntry.body.toString('utf8'))?.snapshotId ?? null;
    } catch {
      previousSnapshotId = null;
    }
  }
  const manifest = await verifyRemoteSnapshot(store, snapshotId, { logger });
  const pointer = {
    schemaVersion: manifest.schemaVersion ?? 1,
    snapshotId,
    season: manifest.season,
    generatedAt: manifest.generatedAt,
  };
  const saved = await store.putObject(CURRENT_KEY, `${JSON.stringify(pointer, null, 2)}\n`, {
    contentType: 'application/json',
    cacheControl: POINTER_CACHE_CONTROL,
  });
  const action =
    previousSnapshotId === snapshotId
      ? `Current pointer already at snapshot ${snapshotId}.`
      : `Rolled back the current pointer from ${previousSnapshotId ?? 'unknown'} to ${snapshotId}.`;
  const etags =
    previousEntry?.etag && saved?.etag ? ` ETag ${previousEntry.etag} → ${saved.etag}.` : '';
  logger.info?.(`${action}${etags}`);
  return { snapshotId, current: pointer };
}
