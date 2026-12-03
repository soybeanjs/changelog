import { $fetch } from '@soybeanjs/fetch';
import dayjs from 'dayjs';
import semver from 'semver';
import { VERSION_REG } from './constant';
import { execCommand, notNullish } from './shared';
import type {
  FromStrategy,
  GitCommit,
  GitCommitAuthor,
  GithubConfig,
  RawGitCommit,
  Reference,
  ResolvedAuthor
} from './types';
import { isPrerelease, isSameReleaseLine, parseVersion } from './version';

export { isPrerelease, parseVersion };

/** Get the total git tags */
export async function getTotalGitTags() {
  const tagStr = await execCommand('git', ['--no-pager', 'tag', '-l', '--sort=v:refname']);

  const tags = tagStr.split('\n');

  const filtered = tags.filter(tag => VERSION_REG.test(tag));

  return semver.sort(filtered);
}

/** Get map of the git tag and date */
export async function getTagDateMap() {
  const tagDateStr = await execCommand('git', [
    '--no-pager',
    'log',
    '--tags',
    '--simplify-by-decoration',
    '--pretty=format:%ci %d'
  ]);

  const TAG_MARK = 'tag: ';

  const map = new Map<string, string>();

  const dates = tagDateStr.split('\n').filter(item => item.includes(TAG_MARK));

  dates.forEach(item => {
    const [dateStr, tagStr] = item.split(TAG_MARK);

    const date = dayjs(dateStr).format('YYYY-MM-DD');

    const tag = tagStr.match(VERSION_REG)?.[0];
    if (tag && date) {
      map.set(tag.trim(), date);
    }
  });

  return map;
}

/**
 * Resolve the `from` tag of a stable release by the given strategy
 *
 * @param to The stable release tag
 * @param previousTags Tags before `to` in descending order (newest first)
 * @param fromStrategy The aggregation strategy of the stable release
 */
function resolveStableFrom(to: string, previousTags: string[], fromStrategy: FromStrategy) {
  // `last-tag`: only the final delta since the previous tag, no duplication with prerelease sections
  if (fromStrategy === 'last-tag') {
    return previousTags[0] || '';
  }

  if (fromStrategy === 'last-prerelease') {
    // the nearest prerelease of the same release line, e.g. the final rc
    const prereleaseFrom = previousTags.find(tag => isSameReleaseLine(tag, to));
    if (prereleaseFrom) return prereleaseFrom;
  }

  // `last-stable` (default) and the fallback of `last-prerelease`:
  // aggregate all changes since the previous stable release
  const previousStable = previousTags.find(tag => !isPrerelease(tag));

  return previousStable || '';
}

/**
 * Get the git tags by formatting from-to style
 *
 * For prerelease tags, the `from` tag is always the previous tag (incremental diff), so each
 * prerelease section (alpha, beta, rc...) only contains the changes since the last tag.
 *
 * For stable release tags, the `from` tag is resolved by `fromStrategy`:
 * - `last-stable` (default): the previous stable release, aggregating all prerelease changes
 * - `last-tag`: the previous tag, only the final delta without duplication
 * - `last-prerelease`: the final same-line prerelease (e.g. rc), falls back to `last-stable`
 *
 * @param tags Git tags sorted in ascending order
 * @param fromStrategy How to resolve the `from` tag of stable releases
 */
export function getFromToTags(tags: string[], fromStrategy: FromStrategy = 'last-stable') {
  const result: { from: string; to: string }[] = [];

  if (tags.length < 2) {
    return result;
  }

  const reversedTags = [...tags].reverse();

  reversedTags.forEach((tag, index) => {
    if (index < reversedTags.length - 1) {
      const to = tag;

      let from = reversedTags[index + 1];

      if (!isPrerelease(to)) {
        from = resolveStableFrom(to, reversedTags.slice(index + 1), fromStrategy);
      }

      result.push({ from, to });
    }
  });

  return result.reverse();
}

export async function getGitMainBranchName() {
  const main = await execCommand('git', ['rev-parse', '--abbrev-ref', 'HEAD']);

  return main;
}

export async function getCurrentGitTag() {
  const tag = await execCommand('git', ['tag', '--points-at', 'HEAD']);

  return tag;
}

export async function getCurrentGitBranch() {
  const tag = await getCurrentGitTag();
  const main = await getGitMainBranchName();

  return tag || main;
}

export async function getGitHubRepo() {
  const url = await execCommand('git', ['config', '--get', 'remote.origin.url']);
  const match = url.match(/github\.com[/:]([\w\d._-]+?)\/([\w\d._-]+?)(\.git)?$/i);
  if (!match) {
    throw new Error(`Can not parse GitHub repo from url ${url}`);
  }
  return `${match[1]}/${match[2]}`;
}

export function getFirstGitCommit() {
  return execCommand('git', ['rev-list', '--max-parents=0', 'HEAD']);
}

async function getGitDiff(from?: string, to = 'HEAD'): Promise<RawGitCommit[]> {
  // https://git-scm.com/docs/pretty-formats
  const rawGit = await execCommand('git', [
    '--no-pager',
    'log',
    `${from ? `${from}...` : ''}${to}`,
    '--pretty="----%n%s|%h|%an|%ae%n%b"',
    '--name-status'
  ]);

  const rwaGitLines = rawGit.split('----\n').splice(1);

  const gitCommits = rwaGitLines.map(line => {
    const [firstLine, ...body] = line.split('\n');
    const [message, shortHash, authorName, authorEmail] = firstLine.split('|');
    const gitCommit: RawGitCommit = {
      message,
      shortHash,
      author: { name: authorName, email: authorEmail },
      body: body.join('\n')
    };
    return gitCommit;
  });

  return gitCommits;
}

function parseGitCommit(commit: RawGitCommit): GitCommit | null {
  // https://www.conventionalcommits.org/en/v1.0.0/
  // https://regex101.com/r/FSfNvA/1
  const ConventionalCommitRegex = /^(?<type>[a-z]+)(\((?<scope>.+)\))?(?<breaking>!)?: (?<description>.+)$/i;
  const BreakingChangeFooterRegex = /^BREAKING[ -]CHANGE:/m;
  const CoAuthoredByRegex = /co-authored-by:\s*(?<name>.+)(<(?<email>.+)>)/gim;
  const PullRequestRE = /\([a-z]*(#\d+)\s*\)/gm;
  const IssueRE = /(#\d+)/gm;

  const match = commit.message.match(ConventionalCommitRegex);

  if (!match?.groups) {
    return null;
  }

  const type = match.groups.type;

  const scope = match.groups.scope || '';

  const isBreaking = Boolean(match.groups.breaking) || BreakingChangeFooterRegex.test(commit.body);
  let description = match.groups.description;

  // Extract references from message
  const references: Reference[] = [];
  for (const m of description.matchAll(PullRequestRE)) {
    references.push({ type: 'pull-request', value: m[1] });
  }
  for (const m of description.matchAll(IssueRE)) {
    if (!references.some(i => i.value === m[1])) {
      references.push({ type: 'issue', value: m[1] });
    }
  }
  references.push({ value: commit.shortHash, type: 'hash' });

  // Remove references and normalize
  description = description.replace(PullRequestRE, '').trim();

  // Find all authors
  const authors: GitCommitAuthor[] = [commit.author];

  const matches = commit.body.matchAll(CoAuthoredByRegex);

  for (const $match of matches) {
    const { name = '', email = '' } = $match.groups || {};

    const author: GitCommitAuthor = {
      name: name.trim(),
      email: email.trim()
    };

    authors.push(author);
  }

  return {
    ...commit,
    authors,
    resolvedAuthors: [],
    description,
    type,
    scope,
    references,
    isBreaking
  };
}

export async function getGitCommits(from?: string, to = 'HEAD') {
  const rwaGitCommits = await getGitDiff(from, to);
  const commits = rwaGitCommits.map(commit => parseGitCommit(commit)).filter(notNullish);

  return commits;
}

function getHeaders(githubToken: string) {
  return {
    accept: 'application/vnd.github.v3+json',
    authorization: `token ${githubToken}`
  };
}

async function getResolvedAuthorLogin(github: GithubConfig, commitHashes: string[], email: string) {
  const { repo, token } = github;

  let login = '';

  try {
    const data = await $fetch(`https://api.github.com/search/users?q=${encodeURIComponent(email)}`, {
      headers: getHeaders(token)
    });
    login = data.items[0].login;
  } catch {}

  if (login) {
    return login;
  }

  try {
    const data = await $fetch(`https://ungh.cc/users/find/${email}`);
    login = data?.user?.username || '';
  } catch {}

  if (login) {
    return login;
  }

  // token not provided, skip github resolving
  if (!token) {
    return login;
  }

  if (commitHashes.length) {
    try {
      const data = await $fetch(`https://api.github.com/repos/${repo}/commits/${commitHashes[0]}`, {
        headers: getHeaders(token)
      });
      login = data?.author?.login || '';
    } catch {}
  }

  return login;
}

export async function getGitCommitsAndResolvedAuthors(
  commits: GitCommit[],
  github: GithubConfig,
  resolvedLogins?: Map<string, string>
) {
  const resultCommits: GitCommit[] = [];

  const map = new Map<string, ResolvedAuthor>();

  for await (const commit of commits) {
    const resolvedAuthors: ResolvedAuthor[] = [];

    for await (const [index, author] of commit.authors.entries()) {
      const { email, name } = author;

      if (email && name) {
        const commitHashes: string[] = [];

        if (index === 0) {
          commitHashes.push(commit.shortHash);
        }

        const resolvedAuthor: ResolvedAuthor = {
          name,
          email,
          commits: commitHashes,
          login: ''
        };

        if (!resolvedLogins?.has(email)) {
          const login = await getResolvedAuthorLogin(github, commitHashes, email);
          resolvedAuthor.login = login;

          resolvedLogins?.set(email, login);
        } else {
          const login = resolvedLogins?.get(email) || '';
          resolvedAuthor.login = login;
        }

        resolvedAuthors.push(resolvedAuthor);

        if (!map.has(email)) {
          map.set(email, resolvedAuthor);
        }
      }
    }

    const resultCommit = { ...commit, resolvedAuthors };

    resultCommits.push(resultCommit);
  }

  return {
    commits: resultCommits,
    contributors: Array.from(map.values())
  };
}
