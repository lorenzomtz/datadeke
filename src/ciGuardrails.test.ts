import { describe, expect, it } from 'vitest';
import packageJson from '../package.json';
import hook from '../.githooks/pre-commit?raw';
import nvmrc from '../.nvmrc?raw';
import workflow from '../.github/workflows/ci.yml?raw';
import readme from '../README.md?raw';

describe('local and CI check guardrails', () => {
  it('defines an aggregate check command covering tests, typecheck, and build', () => {
    const scripts = packageJson.scripts as Record<string, string>;
    expect(scripts.check).toContain('pnpm test');
    expect(scripts.check).toContain('pnpm typecheck');
    expect(scripts.check).toContain('pnpm build');
  });

  it('runs CI on pull requests and pushes to main with frozen pnpm installs', () => {
    expect(workflow).toMatch(/^name: CI$/m);
    expect(workflow).toMatch(/^\s{2}pull_request:\s*$/m);
    expect(workflow).toMatch(/^\s{2}push:\s*\n\s{4}branches:\s*\[main\]/m);
    expect(workflow).toContain('pnpm/action-setup@v4');
    expect(workflow).toContain('actions/setup-node@v4');
    expect(workflow).toContain('pnpm install --frozen-lockfile');
    expect(workflow).toContain('run: pnpm check');
  });

  it('uses the pinned Node.js and pnpm expectations', () => {
    const pnpmVersion = packageJson.packageManager.replace(/^pnpm@/, '');

    expect(packageJson.engines.node).toContain('20');
    expect(nvmrc.trim()).toBe('20');
    expect(workflow).toContain('node-version-file: .nvmrc');
    expect(workflow).toContain(`version: ${pnpmVersion}`);
  });

  it('documents local and CI checks in the README', () => {
    expect(readme).toContain('pnpm check');
    expect(readme).toContain('.github/workflows/ci.yml');
    expect(readme).toContain('--frozen-lockfile');
  });

  it('provides an opt-in pre-commit hook that runs the same checks', () => {
    const scripts = packageJson.scripts as Record<string, string>;

    expect(scripts['hooks:install']).toBe('git config core.hooksPath .githooks');
    expect(hook).toContain('pnpm check');
  });
});
