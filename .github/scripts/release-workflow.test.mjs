import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import workflowText from '../workflows/release.yml?raw';

const workflow = parse(workflowText);
const releaseJob = workflow.jobs.release;
const steps = releaseJob.steps;
const step = (name) => steps.find((entry) => entry.name === name);
const stepIndex = (name) => steps.findIndex((entry) => entry.name === name);

describe('release workflow guardrails', () => {
  it('runs only after successful CI pushes to main and checks out the tested commit', () => {
    expect(workflow.on).toEqual({
      workflow_run: {
        workflows: ['CI'],
        types: ['completed'],
      },
    });
    expect(workflow.on.push).toBeUndefined();
    expect(workflow.on.pull_request).toBeUndefined();
    expect(releaseJob.if).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(releaseJob.if).toContain("github.event.workflow_run.event == 'push'");
    expect(releaseJob.if).toContain("github.event.workflow_run.head_branch == 'main'");
    expect(step('Check out tested commit').with.ref).toBe(
      '${{ github.event.workflow_run.head_sha }}',
    );
    expect(workflow.concurrency).toEqual({
      group: 'datadeke-release',
      'cancel-in-progress': false,
    });
  });

  it('builds, smoke-tests, and pushes only immutable production GHCR tags', () => {
    expect(workflow.permissions).toEqual({
      contents: 'read',
      packages: 'write',
    });
    expect(releaseJob.env).toEqual({
      SHA: '${{ github.event.workflow_run.head_sha }}',
      IMAGE:
        'ghcr.io/lorenzomtz/datadeke:sha-${{ github.event.workflow_run.head_sha }}',
    });
    expect(step('Set up Docker Buildx').uses).toContain('docker/setup-buildx-action');
    expect(step('Log in to GHCR').uses).toContain('docker/login-action');

    const buildRun = step('Build production image').run;
    expect(buildRun).toContain('--platform linux/amd64');
    expect(buildRun).toContain('--build-arg VITE_SITE_URL=https://datadeke.com');
    expect(buildRun).toContain('--build-arg BUILD_SHA="${SHA}"');
    expect(buildRun).toContain('org.opencontainers.image.revision="${SHA}"');
    expect(buildRun).toContain(
      'org.opencontainers.image.source="https://github.com/${GITHUB_REPOSITORY}"',
    );
    expect(buildRun).not.toMatch(/ghcr\.io\/lorenzomtz\/datadeke:(latest|main)/);

    const smokeRun = step('Smoke test production image').run;
    expect(smokeRun).toContain(
      'scripts/docker-smoke.sh "${IMAGE}" https://datadeke.com "${SHA}"',
    );
    expect(stepIndex('Smoke test production image')).toBeLessThan(
      stepIndex('Push immutable image and resolve digest'),
    );

    const pushRun = step('Push immutable image and resolve digest').run;
    expect(pushRun).toContain('docker push "${IMAGE}"');
    expect(pushRun).toContain('::error::Failed to push');
    expect(pushRun).toContain('digest=${DIGEST}');
    expect(pushRun).toContain('GITHUB_OUTPUT');

    const publicRun = step('Verify GHCR package is public-read').run;
    expect(publicRun).toContain('DOCKER_CONFIG="${AUTH_DIR}"');
    expect(publicRun).toContain('docker manifest inspect "${IMAGE}"');
    expect(publicRun).toContain('must be public-read');
    expect(stepIndex('Push immutable image and resolve digest')).toBeLessThan(
      stepIndex('Verify GHCR package is public-read'),
    );
  });

  it('dispatches the homelab deploy with sha, image, and digest and fails clearly', () => {
    expect(step('Validate release configuration').env).toEqual({
      HOMELAB_INFRA_DISPATCH_TOKEN: '${{ secrets.HOMELAB_INFRA_DISPATCH_TOKEN }}',
    });
    const dispatch = step('Dispatch homelab deploy');
    expect(dispatch.env.DIGEST).toBe('${{ steps.image.outputs.digest }}');
    expect(dispatch.env.HOMELAB_INFRA_DISPATCH_TOKEN).toBe(
      '${{ secrets.HOMELAB_INFRA_DISPATCH_TOKEN }}',
    );
    expect(stepIndex('Verify GHCR package is public-read')).toBeLessThan(
      stepIndex('Dispatch homelab deploy'),
    );
    expect(dispatch.run).toContain(
      'https://api.github.com/repos/lorenzomtz/homelab-infra/dispatches',
    );
    expect(dispatch.run).toContain('event_type');
    expect(dispatch.run).toContain('datadeke-release');
    expect(dispatch.run).toContain('client_payload');
    expect(dispatch.run).toContain('process.argv[1]');
    expect(dispatch.run).toContain('process.argv[2]');
    expect(dispatch.run).toContain('process.argv[3]');
    expect(dispatch.run).toContain('"204"');
    expect(dispatch.run).toContain('::error::');

    const summary = step('Publish release summary');
    expect(stepIndex('Dispatch homelab deploy')).toBeLessThan(
      stepIndex('Publish release summary'),
    );
    expect(summary.run).toContain('Production release');
    expect(summary.env.DIGEST).toBe('${{ steps.image.outputs.digest }}');
  });
});
