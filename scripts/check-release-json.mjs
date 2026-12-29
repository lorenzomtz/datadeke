#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function validateReleaseJson(text, expectedSha = '') {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('release.json is not valid JSON.');
  }
  if (
    parsed === null ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    typeof parsed.sha !== 'string' ||
    !parsed.sha.trim() ||
    parsed.sha !== parsed.sha.trim()
  ) {
    throw new Error('release.json must contain a non-empty sha string.');
  }
  if (expectedSha && parsed.sha !== expectedSha) {
    throw new Error(
      `release.json sha does not match expected sha ${expectedSha} (got ${parsed.sha}).`,
    );
  }
  return parsed.sha;
}

function main() {
  const [file, expectedSha = ''] = process.argv.slice(2);
  if (!file) {
    console.error('usage: check-release-json.mjs <file> [expected-sha]');
    process.exitCode = 2;
    return;
  }
  try {
    validateReleaseJson(readFileSync(file, 'utf8'), expectedSha);
  } catch (error) {
    console.error(`FAIL: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

const isMain =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === pathToFileURL(fileURLToPath(import.meta.url)).href;
if (isMain) {
  main();
}
