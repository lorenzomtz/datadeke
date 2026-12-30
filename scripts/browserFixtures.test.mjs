// @vitest-environment node
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isolateFixtureData } from './browserFixtures.mjs';

const tempDirs = [];

async function makeRoot() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'datadeke-browser-fixtures-'));
  tempDirs.push(root);
  return root;
}

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('isolateFixtureData', () => {
  it('restores an existing public/data snapshot after fixture use', async () => {
    const root = await makeRoot();
    const publicData = path.join(root, 'public', 'data');
    const backup = path.join(root, '.public-data-backup');
    await mkdir(publicData, { recursive: true });
    await writeFile(path.join(publicData, 'current.json'), '{"snapshotId":"local"}\n');

    const isolation = await isolateFixtureData(publicData, backup);
    expect(await exists(publicData)).toBe(false);

    await mkdir(publicData, { recursive: true });
    await writeFile(path.join(publicData, 'current.json'), '{"snapshotId":"fixture"}\n');
    await isolation.restore();

    expect(await readFile(path.join(publicData, 'current.json'), 'utf8')).toBe(
      '{"snapshotId":"local"}\n',
    );
    expect(await exists(backup)).toBe(false);
  });

  it('removes generated fixture data when no local snapshot existed', async () => {
    const root = await makeRoot();
    const publicData = path.join(root, 'public', 'data');
    const backup = path.join(root, '.public-data-backup');

    const isolation = await isolateFixtureData(publicData, backup);
    await mkdir(publicData, { recursive: true });
    await writeFile(path.join(publicData, 'current.json'), '{"snapshotId":"fixture"}\n');
    await isolation.restore();

    expect(await exists(publicData)).toBe(false);
    expect(await exists(backup)).toBe(false);
  });

  it('is idempotent when restore runs more than once', async () => {
    const root = await makeRoot();
    const publicData = path.join(root, 'public', 'data');
    const backup = path.join(root, '.public-data-backup');
    await mkdir(publicData, { recursive: true });
    await writeFile(path.join(publicData, 'current.json'), '{"snapshotId":"local"}\n');

    const isolation = await isolateFixtureData(publicData, backup);
    await isolation.restore();
    await isolation.restore();

    expect(await readFile(path.join(publicData, 'current.json'), 'utf8')).toBe(
      '{"snapshotId":"local"}\n',
    );
  });
});
