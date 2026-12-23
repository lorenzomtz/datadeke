import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export class CacheMissError extends Error {
  constructor(url) {
    super(`Offline cache miss for ${url}. Populate the cache by running without --refresh=offline.`);
    this.name = 'CacheMissError';
    this.url = url;
  }
}

export function cacheFileForUrl(dir, url) {
  const digest = createHash('sha256').update(url).digest('hex').slice(0, 32);
  return path.join(dir, `${digest}.json`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getHeader(headers, name) {
  if (!headers) {
    return null;
  }
  if (typeof headers.get === 'function') {
    return headers.get(name);
  }
  const lowerName = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowerName) {
      return value;
    }
  }
  return null;
}

export function createCache({
  dir,
  refreshMode = 'auto',
  fetchImpl = fetch,
  logger = console,
  retryAttempts = 3,
  retryDelayMs = 250,
  maxRetryDelayMs = Number.POSITIVE_INFINITY,
  timeoutMs = 30000,
  now = () => new Date(),
}) {
  if (!dir) {
    throw new Error('Cache directory is required.');
  }

  async function readCache(url) {
    const file = cacheFileForUrl(dir, url);
    try {
      const raw = await readFile(file, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed?.url !== url || !Object.prototype.hasOwnProperty.call(parsed, 'body')) {
        throw new Error('cache entry does not match the requested URL');
      }
      return parsed;
    } catch (error) {
      if (error.code === 'ENOENT') {
        return null;
      }
      if (refreshMode === 'offline') {
        throw new Error(`Invalid offline cache entry for ${url}: ${error.message}`);
      }
      logger.warn?.(`Ignoring unreadable cache entry for ${url}: ${error.message}`);
      return null;
    }
  }

  async function writeCache(url, entry) {
    const file = cacheFileForUrl(dir, url);
    await mkdir(path.dirname(file), { recursive: true });
    const tempFile = `${file}.${process.pid}.tmp`;
    await writeFile(tempFile, `${JSON.stringify(entry)}\n`, 'utf8');
    await rename(tempFile, file);
  }

  async function requestOnce(url, headers) {
    return fetchImpl(url, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  async function fetchBody(
    url,
    {
      kind,
      accept,
      headers = {},
      readBody,
      writeBody = (body) => body,
      readCachedBody = (body) => body,
      invalidBodyLabel = 'response',
    },
  ) {
    const cachedRaw = refreshMode === 'force' ? null : await readCache(url);
    const cached =
      cachedRaw && (cachedRaw.kind ?? 'json') === kind ? cachedRaw : null;

    if (refreshMode === 'offline') {
      if (!cached) {
        if (cachedRaw) {
          throw new Error(
            `Offline cache entry for ${url} has incompatible kind "${cachedRaw.kind ?? 'json'}" (expected "${kind}").`,
          );
        }
        throw new CacheMissError(url);
      }
      return readCachedBody(cached.body);
    }

    const requestHeaders = {
      Accept: accept,
      'User-Agent': 'DataDeke/0.1 (+https://github.com/lorenzomtz/datadeke)',
      ...headers,
    };
    if (cached?.etag) {
      requestHeaders['If-None-Match'] = cached.etag;
    }
    if (cached?.lastModified) {
      requestHeaders['If-Modified-Since'] = cached.lastModified;
    }

    let lastError = null;
    for (let attempt = 1; attempt <= retryAttempts; attempt += 1) {
      let response;
      try {
        response = await requestOnce(url, requestHeaders);
      } catch (error) {
        if (error?.nonRetryable) {
          throw error;
        }
        lastError = new Error(`Request failed for ${url}: ${error.message}`, { cause: error });
        if (attempt < retryAttempts) {
          await sleep(retryDelayMs * attempt);
          continue;
        }
        throw lastError;
      }

      if (response.status === 304) {
        if (!cached) {
          throw new Error(`Received HTTP 304 without a cache entry for ${url}.`);
        }
        return readCachedBody(cached.body);
      }

      if ((response.status === 429 || response.status >= 500) && attempt < retryAttempts) {
        const rawRetryAfter = getHeader(response.headers, 'Retry-After');
        const retryAfterSeconds = Number(rawRetryAfter);
        let delay;
        if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
          delay = retryAfterSeconds * 1000;
        } else if (rawRetryAfter) {
          const retryAt = Date.parse(rawRetryAfter);
          delay = Number.isFinite(retryAt)
            ? Math.max(0, retryAt - now().getTime())
            : retryDelayMs * attempt;
        } else {
          delay = retryDelayMs * attempt;
        }
        if (!Number.isFinite(delay) || delay <= maxRetryDelayMs) {
          await sleep(delay);
          continue;
        }
      }

      if (!response.ok) {
        let details = '';
        try {
          details = String(await response.text()).slice(0, 240);
        } catch {
          details = '';
        }
        const error = new Error(
          `HTTP ${response.status} from ${url}${details ? `: ${details}` : ''}`,
        );
        error.status = response.status;
        const retryAfter = getHeader(response.headers, 'Retry-After');
        if (retryAfter !== null) {
          error.retryAfter = retryAfter;
        }
        throw error;
      }

      let body;
      try {
        body = await readBody(response);
      } catch (error) {
        throw new Error(`Invalid ${invalidBodyLabel} from ${url}: ${error.message}`, {
          cause: error,
        });
      }

      await writeCache(url, {
        url,
        kind,
        etag: getHeader(response.headers, 'ETag'),
        lastModified: getHeader(response.headers, 'Last-Modified'),
        fetchedAt: now().toISOString(),
        body: writeBody(body),
      });
      return body;
    }

    throw lastError ?? new Error(`Request failed for ${url}`);
  }

  async function fetchJson(url, { headers = {} } = {}) {
    return fetchBody(url, {
      kind: 'json',
      accept: 'application/json',
      headers,
      readBody: (response) => response.json(),
      invalidBodyLabel: 'JSON',
    });
  }

  async function fetchText(url, { headers = {} } = {}) {
    return fetchBody(url, {
      kind: 'text',
      accept: 'text/csv, text/plain, */*',
      headers,
      readBody: (response) => response.text(),
      invalidBodyLabel: 'text response',
    });
  }

  async function fetchBuffer(url, { headers = {} } = {}) {
    return fetchBody(url, {
      kind: 'binary',
      accept: 'application/zip, application/octet-stream, */*',
      headers,
      readBody: async (response) => Buffer.from(await response.arrayBuffer()),
      writeBody: (body) => body.toString('base64'),
      readCachedBody: (body) => Buffer.from(body, 'base64'),
      invalidBodyLabel: 'binary response',
    });
  }

  return {
    fetchJson,
    fetchText,
    fetchBuffer,
    readCache,
    cacheFileForUrl: (url) => cacheFileForUrl(dir, url),
  };
}
