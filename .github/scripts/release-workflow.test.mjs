import { describe, expect, it } from 'vitest';
import workflow from '../workflows/release.yml?raw';

describe('release workflow guardrails', () => {
  it('runs only after successful CI pushes to main and checks out the tested commit', () => {
    expect(workflow).toMatch(/workflow_run:/);
    expect(workflow).toMatch(/workflows:\s*\[\s*CI\s*\]/);
    expect(workflow).toMatch(/types:\s*\[\s*completed\s*\]/);
    expect(workflow).not.toMatch(/^\s*push:/m);
    expect(workflow).not.toMatch(/^\s*pull_request:/m);
    expect(workflow).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(workflow).toContain("github.event.workflow_run.event == 'push'");
    expect(workflow).toContain("github.event.workflow_run.head_branch == 'main'");
    expect(workflow).toContain('ref: ${{ github.event.workflow_run.head_sha }}');
    expect(workflow).toContain('group: datadeke-release');
    expect(workflow).toContain('cancel-in-progress: false');
  });

  it('builds, smoke-tests, and pushes only immutable production GHCR tags', () => {
    expect(workflow).toMatch(/permissions:\s*\n\s*contents:\s*read\s*\n\s*packages:\s*write/);
    expect(workflow).toContain('docker/setup-buildx-action');
    expect(workflow).toContain('docker/login-action');
    expect(workflow).toContain('--platform linux/amd64');
    expect(workflow).toContain('--build-arg VITE_SITE_URL=https://datadeke.com');
    expect(workflow).toContain('--build-arg BUILD_SHA="${SHA}"');
    expect(workflow).toContain('org.opencontainers.image.revision');
    expect(workflow).toContain('org.opencontainers.image.source');
    expect(workflow).toContain('ghcr.io/lorenzomtz/datadeke:sha-${SHA}');
    expect(workflow).not.toMatch(/ghcr\.io\/lorenzomtz\/datadeke:(latest|main)/);
    const smokeIndex = workflow.indexOf('scripts/docker-smoke.sh');
    const pushIndex = workflow.indexOf('docker push');
    expect(smokeIndex).toBeGreaterThan(-1);
    expect(pushIndex).toBeGreaterThan(smokeIndex);
  });

  it('dispatches the homelab deploy with sha, image, and digest and fails clearly', () => {
    expect(workflow).toContain('HOMELAB_INFRA_DISPATCH_TOKEN');
    expect(workflow).toContain('https://api.github.com/repos/lorenzomtz/homelab-infra/dispatches');
    expect(workflow).toContain('event_type');
    expect(workflow).toContain('datadeke-release');
    expect(workflow).toContain('client_payload');
    expect(workflow).toContain('digest');
    expect(workflow).toContain('image=${IMAGE}');
    expect(workflow).toContain('digest=${DIGEST}');
    expect(workflow).toMatch(/HOMELAB_INFRA_DISPATCH_TOKEN:-?/);
    expect(workflow).toContain('204');
    expect(workflow).toMatch(/::error::/);
  });
});
