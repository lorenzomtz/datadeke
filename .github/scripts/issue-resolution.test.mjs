import { describe, expect, it } from 'vitest';
import workflow from '../workflows/issue-resolution.yml?raw';
import {
  RESOLUTION_MARKER,
  extractEvidence,
  formatResolutionComment,
  parseClosingIssueNumbers,
  postResolutionComments,
} from './issue-resolution.mjs';

const REPOSITORY = 'lorenzomtz/datadeke';
const SERVER_URL = 'https://github.com';
const API_URL = 'https://api.github.com';
const silentLogger = { info() {}, warn() {}, error() {} };

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data),
  };
}

function createFakeGitHub({
  pull = {},
  commits = [],
  closingIssueNumbers = [],
  graphqlError = false,
  issueComments = {},
} = {}) {
  const requests = [];
  const comments = new Map(
    Object.entries(issueComments).map(([issueNumber, bodies]) => [
      Number(issueNumber),
      bodies.map((body) => ({ body })),
    ]),
  );

  const fetchImpl = async (url, init = {}) => {
    const { pathname, search } = new URL(url);
    const method = init.method ?? 'GET';
    const requestBody = init.body ? JSON.parse(init.body) : undefined;
    requests.push({ method, path: `${pathname}${search}`, body: requestBody });

    if (pathname === '/graphql') {
      if (graphqlError) {
        return jsonResponse({ errors: [{ message: 'GraphQL unavailable' }] });
      }
      return jsonResponse({
        data: {
          repository: {
            pullRequest: {
              closingIssuesReferences: {
                nodes: closingIssueNumbers.map((number) => ({ number })),
              },
            },
          },
        },
      });
    }

    if (pathname === `/repos/${REPOSITORY}/pulls/42` && method === 'GET') {
      return jsonResponse({
        number: 42,
        html_url: `${SERVER_URL}/${REPOSITORY}/pull/42`,
        body: '## Summary\n\nCloses #41\n\n## Evidence\n\n- **Before:** 39 tests\n  **After:** 40 tests',
        merged: true,
        merged_at: '2026-12-22T16:06:29Z',
        merge_commit_sha: '84a22577cac88609044071f4e020318844364d0f',
        head: { ref: 'feat/issue-41-pr-template' },
        base: { ref: 'main' },
        additions: 43,
        deletions: 0,
        changed_files: 2,
        ...pull,
      });
    }

    if (pathname === `/repos/${REPOSITORY}/pulls/42/commits` && method === 'GET') {
      return jsonResponse(
        commits.length > 0
          ? commits
          : [
              {
                sha: '4d3cd59c388b5fff6e670aaf4f74d64eb5bc7552',
                commit: { message: 'docs: add PR template with issue linkage (#41)\n\nBody' },
              },
              {
                sha: '84a22577cac88609044071f4e020318844364d0f',
                commit: { message: 'docs: align PR template placeholders with pr skill (#41)' },
              },
            ],
      );
    }

    const commentsMatch = pathname.match(
      new RegExp(`^/repos/${REPOSITORY}/issues/(\\d+)/comments$`),
    );
    if (commentsMatch) {
      const issueNumber = Number(commentsMatch[1]);
      const issueCommentList = comments.get(issueNumber) ?? [];
      if (method === 'GET') {
        return jsonResponse(issueCommentList);
      }
      if (method === 'POST') {
        const comment = { body: requestBody.body };
        issueCommentList.push(comment);
        comments.set(issueNumber, issueCommentList);
        return jsonResponse(comment, 201);
      }
    }

    return jsonResponse({ message: 'Not Found' }, 404);
  };

  return { fetchImpl, requests, comments };
}

describe('parseClosingIssueNumbers', () => {
  it('collects unique issue numbers from closing keywords', () => {
    const body = 'Closes #41\nFixes #42, resolves lorenzomtz/datadeke#43 and close #41';

    expect(parseClosingIssueNumbers(body, REPOSITORY)).toEqual([41, 42, 43]);
  });

  it('ignores template placeholders and references to other repositories', () => {
    const body = 'Closes #<issue-number>\nFixes other/repo#7\nResolves #12';

    expect(parseClosingIssueNumbers(body, REPOSITORY)).toEqual([12]);
  });
});

describe('extractEvidence', () => {
  it('extracts the Evidence section up to the next level-two heading', () => {
    const body = [
      '## Summary',
      'Summary text',
      '',
      '## Evidence',
      '',
      '- **Before:** old',
      '  **After:** new',
      '',
      '```text',
      '40 passed',
      '```',
      '',
      '## Merge Danger',
      'Danger text',
    ].join('\n');

    expect(extractEvidence(body)).toBe(
      ['- **Before:** old', '  **After:** new', '', '```text', '40 passed', '```'].join('\n'),
    );
  });

  it('returns a fallback when Evidence is missing or empty', () => {
    expect(extractEvidence('## Summary\nNo evidence')).toBe('_No evidence section provided._');
    expect(extractEvidence('## Evidence\n\n## Merge Danger')).toBe('_No evidence section provided._');
  });
});

describe('formatResolutionComment', () => {
  it('formats merge metadata, stats, commits, and evidence with a hidden marker', () => {
    const comment = formatResolutionComment({
      repository: REPOSITORY,
      serverUrl: SERVER_URL,
      pull: {
        number: 42,
        html_url: `${SERVER_URL}/${REPOSITORY}/pull/42`,
        body: '## Summary\n\nCloses #41\n\n## Evidence\n\n- **Before:** old\n  **After:** new\n\n## Merge Danger',
        merged_at: '2026-12-22T16:06:29Z',
        merge_commit_sha: '84a22577cac88609044071f4e020318844364d0f',
        head: { ref: 'feat/issue-41-pr-template' },
        base: { ref: 'main' },
        additions: 43,
        deletions: 0,
        changed_files: 2,
      },
      commits: [
        {
          sha: '4d3cd59c388b5fff6e670aaf4f74d64eb5bc7552',
          commit: { message: 'docs: add PR template with issue linkage (#41)\n\nBody' },
        },
        {
          sha: '84a22577cac88609044071f4e020318844364d0f',
          commit: { message: 'docs: align PR template placeholders with pr skill (#41)' },
        },
      ],
    });

    expect(comment).toContain(RESOLUTION_MARKER);
    expect(comment).toContain(
      `Resolved by [#42](${SERVER_URL}/${REPOSITORY}/pull/42) (merged into \`main\` on 2026-12-22, commit [\`84a2257\`](${SERVER_URL}/${REPOSITORY}/commit/84a22577cac88609044071f4e020318844364d0f)).`,
    );
    expect(comment).toContain(
      '- **2 files changed** (+43 / -0) across 2 commits on `feat/issue-41-pr-template`.',
    );
    expect(comment).toContain('  - `4d3cd59` docs: add PR template with issue linkage (#41)');
    expect(comment).toContain('  - `84a2257` docs: align PR template placeholders with pr skill (#41)');
    expect(comment).toContain('- **Before:** old\n  **After:** new');
  });
});

describe('postResolutionComments', () => {
  it('posts one comment for each linked issue on a merged PR', async () => {
    const fake = createFakeGitHub({ closingIssueNumbers: [41, 44] });

    const result = await postResolutionComments({
      token: 'test-token',
      repository: REPOSITORY,
      pullNumber: 42,
      merged: true,
      apiUrl: API_URL,
      serverUrl: SERVER_URL,
      fetchImpl: fake.fetchImpl,
      logger: silentLogger,
    });

    expect(result).toEqual({ posted: [41, 44], skipped: [] });
    expect(fake.comments.get(41)).toHaveLength(1);
    expect(fake.comments.get(44)).toHaveLength(1);
    expect(fake.comments.get(41)[0].body).toContain(RESOLUTION_MARKER);
    expect(fake.comments.get(41)[0].body).toContain('- **Before:** 39 tests\n  **After:** 40 tests');
    expect(fake.requests.filter((request) => request.method === 'POST' && request.path.endsWith('/comments'))).toHaveLength(2);
  });

  it('falls back to parsing closing references from the PR body when GraphQL fails', async () => {
    const fakeWithBodyIssues = createFakeGitHub({
      graphqlError: true,
      pull: { body: '## Summary\n\nCloses #43\nFixes #44\n\n## Evidence\n\n- Evidence' },
    });

    const result = await postResolutionComments({
      token: 'test-token',
      repository: REPOSITORY,
      pullNumber: 42,
      merged: true,
      apiUrl: API_URL,
      serverUrl: SERVER_URL,
      fetchImpl: fakeWithBodyIssues.fetchImpl,
      logger: silentLogger,
    });

    expect(result).toEqual({ posted: [43, 44], skipped: [] });
    expect(fakeWithBodyIssues.comments.get(43)).toHaveLength(1);
    expect(fakeWithBodyIssues.comments.get(44)).toHaveLength(1);
  });

  it('skips issues that already have a resolution comment and is idempotent on rerun', async () => {
    const fake = createFakeGitHub({
      closingIssueNumbers: [41, 44],
      issueComments: { 41: [`${RESOLUTION_MARKER}\nResolved earlier`] },
    });
    const options = {
      token: 'test-token',
      repository: REPOSITORY,
      pullNumber: 42,
      merged: true,
      apiUrl: API_URL,
      serverUrl: SERVER_URL,
      fetchImpl: fake.fetchImpl,
      logger: silentLogger,
    };

    const firstRun = await postResolutionComments(options);
    const secondRun = await postResolutionComments(options);

    expect(firstRun).toEqual({ posted: [44], skipped: [41] });
    expect(secondRun).toEqual({ posted: [], skipped: [41, 44] });
    expect(fake.comments.get(41)).toHaveLength(1);
    expect(fake.comments.get(44)).toHaveLength(1);
  });

  it('does nothing for an unmerged PR', async () => {
    const fake = createFakeGitHub({ closingIssueNumbers: [41] });

    const result = await postResolutionComments({
      token: 'test-token',
      repository: REPOSITORY,
      pullNumber: 42,
      merged: false,
      apiUrl: API_URL,
      serverUrl: SERVER_URL,
      fetchImpl: fake.fetchImpl,
      logger: silentLogger,
    });

    expect(result).toEqual({ posted: [], skipped: [] });
    expect(fake.requests).toHaveLength(0);
  });
});

describe('issue-resolution workflow', () => {
  it('runs on merged PR close with least privilege and checks out only base code', () => {
    expect(workflow).toMatch(/pull_request_target:/);
    expect(workflow).toMatch(/types:\s*\[\s*closed\s*\]/);
    expect(workflow).not.toMatch(/^\s{2}pull_request:/m);
    expect(workflow).toContain('if: github.event.pull_request.merged == true');
    expect(workflow).toContain('contents: read');
    expect(workflow).toContain('pull-requests: read');
    expect(workflow).toContain('issues: write');
    expect(workflow).toContain('ref: ${{ github.event.pull_request.base.sha }}');
    expect(workflow).toContain('persist-credentials: false');
    expect(workflow).not.toContain('github.event.pull_request.head');
  });
});
