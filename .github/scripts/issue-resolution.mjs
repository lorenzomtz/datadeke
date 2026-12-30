import { pathToFileURL } from 'node:url';

export const NO_EVIDENCE_FALLBACK = '_No evidence section provided._';

export function resolutionMarker(pullNumber) {
  return `<!-- datadeke:issue-resolution-comment pr=${pullNumber} -->`;
}

const CLOSING_KEYWORD_PATTERN =
  /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+(?:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+))?#(\d+)\b/gi;

export function parseRepository(repository) {
  const parts = String(repository ?? '').split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error('Repository must be in owner/repo format.');
  }
  return { owner: parts[0], repo: parts[1] };
}

export function parseClosingIssueNumbers(body = '', repository = '') {
  let repoOwner = '';
  let repoName = '';
  if (repository) {
    const parsedRepository = parseRepository(repository);
    repoOwner = parsedRepository.owner.toLowerCase();
    repoName = parsedRepository.repo.toLowerCase();
  }

  const issueNumbers = [];
  const seen = new Set();

  for (const match of String(body).matchAll(CLOSING_KEYWORD_PATTERN)) {
    const referencedOwner = match[1]?.toLowerCase();
    const referencedRepo = match[2]?.toLowerCase();
    if (
      repoOwner &&
      repoName &&
      referencedOwner &&
      (referencedOwner !== repoOwner || referencedRepo !== repoName)
    ) {
      continue;
    }

    const issueNumber = Number.parseInt(match[3], 10);
    if (!seen.has(issueNumber)) {
      seen.add(issueNumber);
      issueNumbers.push(issueNumber);
    }
  }

  return issueNumbers;
}

export function extractEvidence(body = '') {
  const lines = String(body).split(/\r?\n/);
  const headingIndex = lines.findIndex((line) => /^##\s+Evidence\s*#*\s*$/i.test(line));
  if (headingIndex === -1) {
    return NO_EVIDENCE_FALLBACK;
  }

  let endIndex = lines.length;
  let inFence = false;
  for (let index = headingIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
    } else if (!inFence && /^##\s+\S/.test(line)) {
      endIndex = index;
      break;
    }
  }

  const evidence = lines.slice(headingIndex + 1, endIndex).join('\n').trim();
  return evidence || NO_EVIDENCE_FALLBACK;
}

function shortSha(sha) {
  return sha ? sha.slice(0, 7) : 'unknown';
}

export function formatResolutionComment({ repository, pull, commits, serverUrl = 'https://github.com' }) {
  const mergeDate = pull.merged_at ? pull.merged_at.slice(0, 10) : 'unknown date';
  const mergeCommitSha = pull.merge_commit_sha ?? '';
  const pullUrl = pull.html_url ?? `${serverUrl}/${repository}/pull/${pull.number}`;
  const commitReference = mergeCommitSha
    ? `[\`${shortSha(mergeCommitSha)}\`](${serverUrl}/${repository}/commit/${mergeCommitSha})`
    : '`unknown`';
  const baseRef = pull.base?.ref ?? 'main';
  const headRef = pull.head?.ref ?? 'unknown';
  const commitCount = commits.length || pull.commits || 0;
  const commitLabel = commitCount === 1 ? 'commit' : 'commits';

  const lines = [
    resolutionMarker(pull.number),
    `Resolved by [#${pull.number}](${pullUrl}) (merged into \`${baseRef}\` on ${mergeDate}, commit ${commitReference}).`,
    '',
    `## Status of PR #${pull.number}`,
    `- **${pull.changed_files ?? 0} files changed** (+${pull.additions ?? 0} / -${pull.deletions ?? 0}) across ${commitCount} ${commitLabel} on \`${headRef}\`.`,
  ];

  if (commits.length > 0) {
    lines.push('- Commits:');
    for (const commit of commits) {
      const summary = String(commit.commit?.message ?? '').split(/\r?\n/)[0].trim();
      lines.push(`  - \`${shortSha(commit.sha)}\` ${summary}`.trimEnd());
    }
  }

  lines.push('', '## Evidence', '', extractEvidence(pull.body));
  return lines.join('\n');
}

function createGitHubRequest({ token, apiUrl, fetchImpl }) {
  const baseUrl = apiUrl.replace(/\/$/, '');

  return async function request(path, { method = 'GET', body } = {}) {
    const url = path.startsWith('http') ? path : `${baseUrl}${path}`;
    const response = await fetchImpl(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'datadeke-issue-resolution',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (!response.ok) {
      let details = '';
      try {
        details = await response.text();
      } catch {
        details = '';
      }
      throw new Error(
        `GitHub API ${method} ${url} failed with ${response.status}: ${String(details).slice(0, 300)}`,
      );
    }

    if (response.status === 204) {
      return null;
    }
    return response.json();
  };
}

async function getAllPages(request, path) {
  const items = [];
  const separator = path.includes('?') ? '&' : '?';

  for (let page = 1; ; page += 1) {
    const batch = await request(`${path}${separator}per_page=100&page=${page}`);
    if (!Array.isArray(batch)) {
      throw new Error(`Expected a list response from GitHub for ${path}`);
    }
    items.push(...batch);
    if (batch.length < 100) {
      return items;
    }
  }
}

async function fetchClosingIssueNumbers(request, owner, repo, pullNumber) {
  const query = `query($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        closingIssuesReferences(first: 100) {
          nodes {
            number
            repository { nameWithOwner }
          }
        }
      }
    }
  }`;

  const response = await request('/graphql', {
    method: 'POST',
    body: { query, variables: { owner, name: repo, number: pullNumber } },
  });

  if (response.errors?.length) {
    throw new Error(
      `GitHub GraphQL failed: ${response.errors.map((error) => error.message).join('; ')}`,
    );
  }

  const expectedRepository = `${owner}/${repo}`.toLowerCase();
  const nodes = response.data?.repository?.pullRequest?.closingIssuesReferences?.nodes ?? [];
  return nodes
    .filter((node) => {
      const nodeRepository = node.repository?.nameWithOwner;
      return (
        Number.isInteger(node.number) &&
        (!nodeRepository || nodeRepository.toLowerCase() === expectedRepository)
      );
    })
    .map((node) => node.number);
}

function emptyResolutionResult() {
  return { posted: [], skipped: [] };
}

export async function findMergedPullNumbersForCommit({
  token,
  repository,
  commitSha,
  apiUrl = 'https://api.github.com',
  fetchImpl = fetch,
}) {
  const { owner, repo } = parseRepository(repository);
  const sha = String(commitSha ?? '').trim();
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) {
    throw new Error('commit sha must be a 7-40 character hex string.');
  }
  const request = createGitHubRequest({ token, apiUrl, fetchImpl });
  const pulls = await getAllPages(
    request,
    `/repos/${owner}/${repo}/commits/${sha}/pulls`,
  );
  const numbers = [];
  for (const pull of pulls) {
    if (!pull || typeof pull !== 'object') {
      continue;
    }
    if (!Number.isInteger(pull.number) || pull.number <= 0 || !pull.merged_at) {
      continue;
    }
    numbers.push(pull.number);
  }
  return [...new Set(numbers)];
}

export async function postResolutionComments({
  token,
  repository,
  pullNumber,
  merged,
  apiUrl = 'https://api.github.com',
  serverUrl = 'https://github.com',
  fetchImpl = fetch,
  logger = console,
}) {
  if (!merged) {
    return emptyResolutionResult();
  }

  const { owner, repo } = parseRepository(repository);
  const request = createGitHubRequest({ token, apiUrl, fetchImpl });
  const pull = await request(`/repos/${owner}/${repo}/pulls/${pullNumber}`);
  if (!pull.merged) {
    return emptyResolutionResult();
  }

  let issueNumbers = [];
  try {
    issueNumbers = await fetchClosingIssueNumbers(request, owner, repo, pullNumber);
  } catch (error) {
    logger.warn(`Falling back to PR body issue references: ${error.message}`);
  }
  if (issueNumbers.length === 0) {
    issueNumbers = parseClosingIssueNumbers(pull.body, repository);
  }
  issueNumbers = [...new Set(issueNumbers)];

  if (issueNumbers.length === 0) {
    logger.info(`PR #${pullNumber} has no linked issues to comment on.`);
    return emptyResolutionResult();
  }

  const commits = await getAllPages(request, `/repos/${owner}/${repo}/pulls/${pullNumber}/commits`);
  const commentBody = formatResolutionComment({ repository, pull, commits, serverUrl });
  const marker = resolutionMarker(pullNumber);
  const posted = [];
  const skipped = [];

  for (const issueNumber of issueNumbers) {
    const existingComments = await getAllPages(
      request,
      `/repos/${owner}/${repo}/issues/${issueNumber}/comments`,
    );
    if (existingComments.some((comment) => String(comment.body ?? '').includes(marker))) {
      skipped.push(issueNumber);
      logger.info(`Skipping issue #${issueNumber}: resolution comment already exists.`);
      continue;
    }

    await request(`/repos/${owner}/${repo}/issues/${issueNumber}/comments`, {
      method: 'POST',
      body: { body: commentBody },
    });
    posted.push(issueNumber);
    logger.info(`Posted resolution comment to issue #${issueNumber}.`);
  }

  return { posted, skipped };
}

export async function runFromEnv(env = process.env, { fetchImpl = fetch, logger = console } = {}) {
  const repository = env.GITHUB_REPOSITORY;
  parseRepository(repository);
  if (!env.GITHUB_TOKEN) {
    throw new Error('GITHUB_TOKEN must be set.');
  }
  const apiUrl = env.GITHUB_API_URL || 'https://api.github.com';
  const serverUrl = env.GITHUB_SERVER_URL || 'https://github.com';
  const pushAfter = String(env.PUSH_AFTER ?? '').trim();

  if (pushAfter) {
    const pullNumbers = await findMergedPullNumbersForCommit({
      token: env.GITHUB_TOKEN,
      repository,
      commitSha: pushAfter,
      apiUrl,
      fetchImpl,
    });
    if (pullNumbers.length === 0) {
      logger.info(`No merged pull requests associated with pushed commit ${pushAfter}.`);
      return emptyResolutionResult();
    }
    const result = emptyResolutionResult();
    for (const pullNumber of pullNumbers) {
      const outcome = await postResolutionComments({
        token: env.GITHUB_TOKEN,
        repository,
        pullNumber,
        merged: true,
        apiUrl,
        serverUrl,
        fetchImpl,
        logger,
      });
      result.posted.push(...outcome.posted);
      result.skipped.push(...outcome.skipped);
    }
    return result;
  }

  const pullNumber = Number(env.PR_NUMBER);
  const merged = String(env.PR_MERGED).toLowerCase() === 'true';
  if (!Number.isInteger(pullNumber) || pullNumber <= 0) {
    throw new Error('PR_NUMBER must be a positive integer.');
  }

  return postResolutionComments({
    token: env.GITHUB_TOKEN,
    repository,
    pullNumber,
    merged,
    apiUrl,
    serverUrl,
    fetchImpl,
    logger,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runFromEnv().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
