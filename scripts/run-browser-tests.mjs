#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolateFixtureData } from './browserFixtures.mjs';
import { DEFAULT_OUTPUT_DIR } from './data/config.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const publicData = path.resolve(repoRoot, DEFAULT_OUTPUT_DIR);
const backupDir = path.join(repoRoot, `.public-data-backup-${process.pid}`);
const extraArgs = process.argv.slice(2);

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: repoRoot, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (signal) {
        reject(new Error(`${command} ${args.join(' ')} terminated by ${signal}`));
      } else {
        resolve(code ?? 1);
      }
    });
  });
}

let isolation = null;
let restorePromise = null;
function restore() {
  if (!restorePromise) {
    restorePromise = isolation ? isolation.restore() : Promise.resolve();
  }
  return restorePromise;
}

const SIGNAL_EXIT_CODES = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
for (const [signal, exitCode] of Object.entries(SIGNAL_EXIT_CODES)) {
  process.once(signal, () => {
    restore().then(
      () => process.exit(exitCode),
      (error) => {
        console.error(error);
        process.exit(1);
      },
    );
  });
}

async function main() {
  isolation = await isolateFixtureData(publicData, backupDir);
  let exitCode = 0;
  try {
    exitCode = await run(process.execPath, [
      'scripts/sync-data.mjs',
      '--fixtures',
      '--output-dir',
      DEFAULT_OUTPUT_DIR,
    ]);
    if (exitCode === 0) {
      exitCode = await run('pnpm', ['build']);
    }
    if (exitCode === 0) {
      exitCode = await run('pnpm', ['exec', 'playwright', 'test', ...extraArgs]);
    }
  } finally {
    await restore();
  }
  process.exitCode = exitCode;
}

main().catch(async (error) => {
  console.error(error);
  await restore();
  process.exitCode = 1;
});
