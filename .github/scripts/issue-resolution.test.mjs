import { describe, expect, it } from 'vitest';
import workflow from '../workflows/issue-resolution.yml?raw';
import {
  NO_EVIDENCE_FALLBACK,
  extractEvidence,
  findMergedPullNumbersForCommit,
  formatResolutionComment,
  parseClosingIssueNumbers,
  postResolutionComments,
  resolutionMarker,
  runFromEnv,
} from './issue-resolution.mjs';

const REPOSITORY = 'lorenzomtz/datadeke';
const SERVER_URL = 'https://github.com';
const API_URL = 'https://api.github.com';
const silentLogger = { info() {}, warn() {}, error() {} };
const PR_42_MARKER = resolutionMarker(42);

const SAMPLE_PULL = {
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
};

const SAMPLE_COMMITS = [
  {
    sha: '4d3cd59c388b5fff6e670aaf4f74d64eb5bc7552',
    commit: { message: 'docs: add PR template with issue linkage (#41)\n\nBody' },
  },
  {
    sha: '84a22577cac88609044071f4e020318844364d0f',
    commit: { message: 'docs: align PR template placeholders with pr skill (#41)' },
  },
];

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
  commits = SAMPLE_COMMITS,
  closingIssueNumbers = [],
  graphqlError = false,
  issueComments = {},
  commitPulls = {},
} = {}) {
  const requests = [];
  const resolvedPull = { ...SAMPLE_PULL, ...pull };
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
      const nodes = closingIssueNumbers.map((entry) =>
        typeof entry === 'number'
          ? { number: entry, repository: { nameWithOwner: REPOSITORY } }
          : entry,
      );
      return jsonResponse({
        data: {
          repository: {
            pullRequest: {
              closingIssuesReferences: { nodes },
            },
          },
        },
      });
    }

    const commitPullsMatch = pathname.match(
      new RegExp(`^/repos/${REPOSITORY}/commits/([^/]+)/pulls$`),
    );
    if (commitPullsMatch && method === 'GET') {
      return jsonResponse(commitPulls[commitPullsMatch[1]] ?? []);
    }

    if (pathname === `/repos/${REPOSITORY}/pulls/42` && method === 'GET') {
      return jsonResponse(resolvedPull);
    }

    if (pathname === `/repos/${REPOSITORY}/pulls/42/commits` && method === 'GET') {
      return jsonResponse(commits);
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

function baseOptions(fake, overrides = {}) {
  return {
    token: 'test-token',
    repository: REPOSITORY,
    pullNumber: 42,
    merged: true,
    apiUrl: API_URL,
    serverUrl: SERVER_URL,
    fetchImpl: fake.fetchImpl,
    logger: silentLogger,
    ...overrides,
  };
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

  it('does not end Evidence at a level-two heading inside a code fence', () => {
    const body = [
      '## Evidence',
      '```yaml',
      '## not a heading',
      '```',
      '- after the fence',
      '## Merge Danger',
    ].join('\n');

    expect(extractEvidence(body)).toBe(
      ['```yaml', '## not a heading', '```', '- after the fence'].join('\n'),
    );
  });

  it('returns a fallback when Evidence is missing or empty', () => {
    expect(extractEvidence('## Summary\nNo evidence')).toBe(NO_EVIDENCE_FALLBACK);
    expect(extractEvidence('## Evidence\n\n## Merge Danger')).toBe(NO_EVIDENCE_FALLBACK);
  });
});

describe('formatResolutionComment', () => {
  it('formats merge metadata, stats, commits, and evidence with a hidden marker', () => {
    const comment = formatResolutionComment({
      repository: REPOSITORY,
      serverUrl: SERVER_URL,
      pull: SAMPLE_PULL,
      commits: SAMPLE_COMMITS,
    });

    expect(comment).toContain(PR_42_MARKER);
    expect(comment).toContain(
      `Resolved by [#42](${SERVER_URL}/${REPOSITORY}/pull/42) (merged into \`main\` on 2026-12-22, commit [\`84a2257\`](${SERVER_URL}/${REPOSITORY}/commit/84a22577cac88609044071f4e020318844364d0f)).`,
    );
    expect(comment).toContain(
      '- **2 files changed** (+43 / -0) across 2 commits on `feat/issue-41-pr-template`.',
    );
    expect(comment).toContain('  - `4d3cd59` docs: add PR template with issue linkage (#41)');
    expect(comment).toContain('  - `84a2257` docs: align PR template placeholders with pr skill (#41)');
    expect(comment).toContain('- **Before:** 39 tests\n  **After:** 40 tests');
  });
});

describe('postResolutionComments', () => {
  it('posts one comment for each linked issue on a merged PR', async () => {
    const fake = createFakeGitHub({ closingIssueNumbers: [41, 44] });

    const result = await postResolutionComments(baseOptions(fake));

    expect(result).toEqual({ posted: [41, 44], skipped: [] });
    expect(fake.comments.get(41)).toHaveLength(1);
    expect(fake.comments.get(44)).toHaveLength(1);
    expect(fake.comments.get(41)[0].body).toContain(PR_42_MARKER);
    expect(fake.comments.get(41)[0].body).toContain('- **Before:** 39 tests\n  **After:** 40 tests');
    expect(
      fake.requests.filter(
        (request) => request.method === 'POST' && request.path.endsWith('/comments'),
      ),
    ).toHaveLength(2);
  });

  it('ignores linked issues that belong to another repository', async () => {
    const fake = createFakeGitHub({
      closingIssueNumbers: [
        { number: 7, repository: { nameWithOwner: 'other/repo' } },
        { number: 41, repository: { nameWithOwner: REPOSITORY } },
      ],
    });

    const result = await postResolutionComments(baseOptions(fake));

    expect(result).toEqual({ posted: [41], skipped: [] });
    expect(fake.comments.has(7)).toBe(false);
  });

  it('falls back to parsing closing references from the PR body when GraphQL fails', async () => {
    const fake = createFakeGitHub({
      graphqlError: true,
      pull: { body: '## Summary\n\nCloses #43\nFixes #44\n\n## Evidence\n\n- Evidence' },
    });

    const result = await postResolutionComments(baseOptions(fake));

    expect(result).toEqual({ posted: [43, 44], skipped: [] });
    expect(fake.comments.get(43)).toHaveLength(1);
    expect(fake.comments.get(44)).toHaveLength(1);
  });

  it('skips issues that already have this PR resolution comment and is idempotent on rerun', async () => {
    const fake = createFakeGitHub({
      closingIssueNumbers: [41, 44],
      issueComments: { 41: [`${PR_42_MARKER}\nResolved earlier`] },
    });

    const firstRun = await postResolutionComments(baseOptions(fake));
    const secondRun = await postResolutionComments(baseOptions(fake));

    expect(firstRun).toEqual({ posted: [44], skipped: [41] });
    expect(secondRun).toEqual({ posted: [], skipped: [41, 44] });
    expect(fake.comments.get(41)).toHaveLength(1);
    expect(fake.comments.get(44)).toHaveLength(1);
  });

  it('still comments when only a different PR resolution marker exists', async () => {
    const fake = createFakeGitHub({
      closingIssueNumbers: [41],
      issueComments: { 41: [`${resolutionMarker(99)}\nResolved by another PR`] },
    });

    const result = await postResolutionComments(baseOptions(fake));

    expect(result).toEqual({ posted: [41], skipped: [] });
    expect(fake.comments.get(41)).toHaveLength(2);
  });

  it('does nothing for an unmerged PR', async () => {
    const fake = createFakeGitHub({ closingIssueNumbers: [41] });

    const result = await postResolutionComments(baseOptions(fake, { merged: false }));

    expect(result).toEqual({ posted: [], skipped: [] });
    expect(fake.requests).toHaveLength(0);
  });
});

describe('issue-resolution workflow', () => {
  it('runs on main pushes without depending on a PR head branch', () => {
    expect(workflow).toMatch(/push:/);
    expect(workflow).toMatch(/branches:\s*\[\s*main\s*\]/);
    expect(workflow).not.toMatch(/pull_request_target:/);
    expect(workflow).not.toMatch(/github\.event\.pull_request/);
    expect(workflow).toContain('contents: read');
    expect(workflow).toContain('pull-requests: read');
    expect(workflow).toContain('issues: write');
    expect(workflow).toContain('persist-credentials: false');
    expect(workflow).toContain('PUSH_AFTER: ${{ github.event.after }}');
  });
});

describe('findMergedPullNumbersForCommit', () => {
  it('returns only merged pull numbers associated with the pushed commit', async () => {
    const sha = '8a76b1681004d3367fa182dee4f46e88b1b2150f';
    const fake = createFakeGitHub({
      commitPulls: {
        [sha]: [
          { number: 42, merged_at: '2026-12-22T16:06:29Z' },
          { number: 43, merged_at: null },
          { merged_at: '2026-12-22T16:06:29Z' },
        ],
      },
    });

    await expect(
      findMergedPullNumbersForCommit({
        token: 'test-token',
        repository: REPOSITORY,
        commitSha: sha,
        apiUrl: API_URL,
        fetchImpl: fake.fetchImpl,
      }),
    ).resolves.toEqual([42]);
  });

  it('rejects an invalid commit sha', async () => {
    const fake = createFakeGitHub();
    await expect(
      findMergedPullNumbersForCommit({
        token: 'test-token',
        repository: REPOSITORY,
        commitSha: 'not-a-sha',
        apiUrl: API_URL,
        fetchImpl: fake.fetchImpl,
      }),
    ).rejects.toThrow(/commit sha/i);
  });
});

describe('runFromEnv push mode', () => {
  it('finds merged PRs for the pushed commit and posts resolution comments', async () => {
    const sha = '8a76b1681004d3367fa182dee4f46e88b1b2150f';
    const fake = createFakeGitHub({
      commitPulls: { [sha]: [{ number: 42, merged_at: '2026-12-22T16:06:29Z' }] },
      closingIssueNumbers: [41],
    });

    const result = await runFromEnv(
      {
        GITHUB_REPOSITORY: REPOSITORY,
        GITHUB_TOKEN: 'test-token',
        PUSH_AFTER: sha,
      },
      { fetchImpl: fake.fetchImpl, logger: silentLogger },
    );

    expect(result).toEqual({ posted: [41], skipped: [] });
    expect(fake.comments.get(41)).toHaveLength(1);
  });

  it('does nothing when the push commit has no merged PR', async () => {
    const sha = '0123456789abcdef0123456789abcdef01234567';
    const fake = createFakeGitHub({ commitPulls: { [sha]: [] } });

    const result = await runFromEnv(
      {
        GITHUB_REPOSITORY: REPOSITORY,
        GITHUB_TOKEN: 'test-token',
        PUSH_AFTER: sha,
      },
      { fetchImpl: fake.fetchImpl, logger: silentLogger },
    );

    expect(result).toEqual({ posted: [], skipped: [] });
    expect(fake.requests.some((request) => request.method === 'POST')).toBe(false);
  });
});
