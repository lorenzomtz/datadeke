#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolateFixtureData } from './browserFixtures.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const publicData = path.join(repoRoot, 'public', 'data');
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
let restoring = false;
async function restore() {
  if (!isolation || restoring) {
    return;
  }
  restoring = true;
  await isolation.restore();
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await restore();
    process.exit(130);
  });
}

async function main() {
  isolation = await isolateFixtureData(publicData, backupDir);
  let exitCode = 0;
  try {
    exitCode = await run('pnpm', ['data:fixtures']);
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
