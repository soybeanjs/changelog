import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('execa');
vi.mock('node:fs/promises');
vi.mock('@soybeanjs/fetch', () => ({
  $fetch: vi.fn()
}));

import { readFile } from 'node:fs/promises';
import { $fetch } from '@soybeanjs/fetch';
import { execa } from 'execa';
import { getChangelogMarkdown, getTotalChangelogMarkdown } from '../src/index';

describe('Special scenario: prerelease lifecycle (alpha/beta/rc/stable)', () => {
  const mockCwd = '/fake/prerelease-repo';
  let originalCwd: () => string;

  function setupExecaResponses(responses: { stdout: string }[]) {
    let callIndex = 0;
    vi.mocked(execa).mockImplementation(async () => {
      const resp = responses[callIndex] || { stdout: '' };
      callIndex++;
      return { stdout: resp.stdout } as any;
    });
  }

  beforeEach(() => {
    originalCwd = process.cwd;
    process.cwd = () => mockCwd;
    vi.mocked(execa).mockReset();
    vi.mocked(readFile).mockReset();
    vi.mocked($fetch).mockReset();
    vi.mocked($fetch).mockResolvedValue({ items: [] } as any);
    delete process.env.GITHUB_TOKEN;
  });

  afterEach(() => {
    process.cwd = originalCwd;
    vi.resetAllMocks();
  });

  it('should generate incremental changelog for rc version', async () => {
    vi.mocked(readFile).mockResolvedValue(JSON.stringify({ version: '1.1.0-rc.1' }) as any);

    setupExecaResponses([
      { stdout: 'https://github.com/test/repo.git' },
      { stdout: 'v1.0.0\nv1.1.0-alpha.1\nv1.1.0-beta.1\nv1.1.0-rc.1' },
      { stdout: 'firstcommit' },
      { stdout: '2024-03-01 10:00:00 +0800  (tag: v1.1.0-rc.1)' },
      { stdout: 'v1.1.0-rc.1' },
      { stdout: 'main' },
      { stdout: '----\nfeat: rc feature|abc|Dev|dev@example.com\n\n' }
    ]);

    const result = await getChangelogMarkdown({ cwd: mockCwd });

    expect(result.options.to).toBe('v1.1.0-rc.1');
    expect(result.options.from).toBe('v1.1.0-beta.1');
    expect(result.options.prerelease).toBe(true);
    expect(result.markdown).toContain('## [v1.1.0-rc.1]');
    expect(result.markdown).toContain('🧪 Pre-release');
    expect(result.markdown).toContain('compare/v1.1.0-beta.1...v1.1.0-rc.1');
    expect(result.markdown).toContain('rc feature');
  });

  it('should roll up all prerelease changes into the stable release by default', async () => {
    vi.mocked(readFile).mockResolvedValue(JSON.stringify({ version: '1.1.0' }) as any);

    setupExecaResponses([
      { stdout: 'https://github.com/test/repo.git' },
      { stdout: 'v1.0.0\nv1.1.0-alpha.1\nv1.1.0-beta.1\nv1.1.0-rc.1\nv1.1.0' },
      { stdout: 'firstcommit' },
      { stdout: '2024-04-01 10:00:00 +0800  (tag: v1.1.0)' },
      { stdout: 'v1.1.0' },
      { stdout: 'main' },
      { stdout: '----\nfeat: stable feature|abc|Dev|dev@example.com\n\n' }
    ]);

    const result = await getChangelogMarkdown({ cwd: mockCwd });

    expect(result.options.to).toBe('v1.1.0');
    expect(result.options.from).toBe('v1.0.0');
    expect(result.options.prerelease).toBe(false);
    expect(result.markdown).not.toContain('Pre-release');
  });

  it('should only mark prerelease sections with badge in total generation', async () => {
    vi.mocked(readFile).mockResolvedValue(JSON.stringify({ version: '1.1.0' }) as any);

    setupExecaResponses([
      { stdout: 'https://github.com/test/repo.git' },
      { stdout: 'v1.0.0\nv1.1.0-beta.1\nv1.1.0' },
      { stdout: 'firstcommit' },
      { stdout: '' },
      { stdout: '----\nfeat: beta feature|abc|Dev|dev@example.com\n\n' },
      { stdout: '----\nfeat: stable feature|def|Dev|dev@example.com\n\n' }
    ]);

    const markdown = await getTotalChangelogMarkdown({ cwd: mockCwd }, false);

    const betaSection = markdown.split('## [v1.1.0-beta.1]')[1] || '';
    const stableSection = markdown.split('## [v1.1.0-beta.1]')[0].split('## [v1.1.0]')[1] || '';

    expect(betaSection).toContain('beta feature');
    expect(betaSection).toContain('🧪 Pre-release');
    expect(stableSection).toContain('stable feature');
    expect(stableSection).not.toContain('Pre-release');
    expect(markdown).toContain('## [v1.1.0](https://github.com/test/repo/compare/v1.0.0...v1.1.0)');
  });

  it('should only include changes since final rc when fromStrategy is last-prerelease', async () => {
    vi.mocked(readFile).mockResolvedValue(JSON.stringify({ version: '1.1.0' }) as any);

    setupExecaResponses([
      { stdout: 'https://github.com/test/repo.git' },
      { stdout: 'v1.0.0\nv1.1.0-alpha.1\nv1.1.0-beta.1\nv1.1.0-rc.1\nv1.1.0' },
      { stdout: 'firstcommit' },
      { stdout: '2024-04-01 10:00:00 +0800  (tag: v1.1.0)' },
      { stdout: 'v1.1.0' },
      { stdout: 'main' },
      { stdout: '----\nchore: finalize release|abc|Bot|bot@example.com\n\n' }
    ]);

    const result = await getChangelogMarkdown({ cwd: mockCwd, fromStrategy: 'last-prerelease' });

    expect(result.options.to).toBe('v1.1.0');
    expect(result.options.from).toBe('v1.1.0-rc.1');
    expect(result.options.prerelease).toBe(false);
  });
});
