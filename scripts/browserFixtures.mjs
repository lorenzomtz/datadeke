import { access, rename, rm } from 'node:fs/promises';

async function pathExists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

export async function isolateFixtureData(publicDataDir, backupDir) {
  const hadExisting = await pathExists(publicDataDir);
  if (hadExisting) {
    await rm(backupDir, { recursive: true, force: true });
    await rename(publicDataDir, backupDir);
  }

  let restored = false;
  return {
    async restore() {
      if (restored) {
        return;
      }
      restored = true;
      await rm(publicDataDir, { recursive: true, force: true });
      if (hadExisting) {
        await rename(backupDir, publicDataDir);
      }
    },
  };
}
