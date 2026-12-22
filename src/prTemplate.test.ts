import { describe, expect, it } from 'vitest';
import template from '../.github/pull_request_template.md?raw';

describe('pull request template', () => {
  it('prompts for an issue closing reference', () => {
    expect(template).toMatch(/^Closes #<issue-number>$/m);
  });

  it('includes the Summary, Evidence, and Merge Danger sections in order', () => {
    const summary = template.indexOf('## Summary');
    const evidence = template.indexOf('## Evidence');
    const mergeDanger = template.indexOf('## Merge Danger');

    expect(summary).toBeGreaterThanOrEqual(0);
    expect(evidence).toBeGreaterThan(summary);
    expect(mergeDanger).toBeGreaterThan(evidence);
  });

  it('includes Door and Blast Radius prompts under Merge Danger', () => {
    expect(template).toContain('**Door:**');
    expect(template).toContain('**Blast Radius:**');
  });
});
