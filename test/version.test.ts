import { describe, expect, it } from 'vitest';
import { isPrerelease, isValidVersion, parseVersion } from '../src/version';

describe('parseVersion', () => {
  it('should parse stable versions', () => {
    expect(parseVersion('v1.2.3')).toEqual({
      raw: 'v1.2.3',
      core: '1.2.3',
      stable: true,
      channel: '',
      seq: 0
    });
  });

  it('should parse versions without v prefix', () => {
    expect(parseVersion('1.2.3')).toEqual({
      raw: 'v1.2.3',
      core: '1.2.3',
      stable: true,
      channel: '',
      seq: 0
    });
  });

  it('should parse alpha versions', () => {
    expect(parseVersion('v1.0.0-alpha.1')).toMatchObject({
      raw: 'v1.0.0-alpha.1',
      core: '1.0.0',
      stable: false,
      channel: 'alpha',
      seq: 1
    });
  });

  it('should parse beta versions', () => {
    expect(parseVersion('v1.0.0-beta.2')).toMatchObject({
      core: '1.0.0',
      stable: false,
      channel: 'beta',
      seq: 2
    });
  });

  it('should parse rc versions', () => {
    expect(parseVersion('v1.0.0-rc.1')).toMatchObject({
      core: '1.0.0',
      stable: false,
      channel: 'rc',
      seq: 1
    });
  });

  it('should parse custom prerelease channels like canary', () => {
    expect(parseVersion('v1.0.0-canary.5')).toMatchObject({
      stable: false,
      channel: 'canary',
      seq: 5
    });
  });

  it('should handle prerelease without seq', () => {
    expect(parseVersion('v1.0.0-beta')).toMatchObject({
      stable: false,
      channel: 'beta',
      seq: 0
    });
  });

  it('should ignore build metadata for stable check', () => {
    expect(parseVersion('v1.2.3+build.1')).toMatchObject({
      stable: true,
      channel: '',
      core: '1.2.3'
    });
  });

  it('should return null for non-version strings', () => {
    expect(parseVersion('main')).toBeNull();
    expect(parseVersion('HEAD')).toBeNull();
    expect(parseVersion('')).toBeNull();
    expect(parseVersion('v1')).toBeNull();
    expect(parseVersion('latest')).toBeNull();
    expect(parseVersion('version')).toBeNull();
  });
});

describe('isValidVersion', () => {
  it('should return true for stable versions', () => {
    expect(isValidVersion('v1.2.3')).toBe(true);
    expect(isValidVersion('1.2.3')).toBe(true);
  });

  it('should return true for any prerelease channel', () => {
    expect(isValidVersion('v1.0.0-alpha.1')).toBe(true);
    expect(isValidVersion('v1.0.0-beta.1')).toBe(true);
    expect(isValidVersion('v1.0.0-rc.1')).toBe(true);
    expect(isValidVersion('v1.0.0-canary.1')).toBe(true);
    expect(isValidVersion('v1.0.0-next.2')).toBe(true);
  });

  it('should return false for non-version strings', () => {
    expect(isValidVersion('main')).toBe(false);
    expect(isValidVersion('')).toBe(false);
    expect(isValidVersion('v1')).toBe(false);
  });
});

describe('isPrerelease', () => {
  it('should return false for stable versions', () => {
    expect(isPrerelease('v0.1.0')).toBe(false);
    expect(isPrerelease('v1.0.0')).toBe(false);
    expect(isPrerelease('v10.20.30')).toBe(false);
  });

  it('should return true for prerelease versions of any channel', () => {
    expect(isPrerelease('v1.0.0-beta.1')).toBe(true);
    expect(isPrerelease('v1.0.0-alpha.1')).toBe(true);
    expect(isPrerelease('v1.0.0-rc.1')).toBe(true);
    expect(isPrerelease('v1.0.0-canary.1')).toBe(true);
    expect(isPrerelease('v1.0.0-next.1')).toBe(true);
  });

  it('should return true for non-version strings', () => {
    expect(isPrerelease('main')).toBe(true);
    expect(isPrerelease('HEAD')).toBe(true);
    expect(isPrerelease('')).toBe(true);
    expect(isPrerelease('v')).toBe(true);
  });
});
