import semver from 'semver';

/** The parsed semantic version info */
export interface ParsedVersion {
  /** The normalized version with `v` prefix, e.g. `v1.2.3-beta.1` */
  raw: string;
  /** The core version without prerelease part, e.g. `1.2.3` */
  core: string;
  /** Whether it is a stable version (no prerelease identifier) */
  stable: boolean;
  /** The prerelease channel, e.g. `alpha`, `beta`, `rc`, empty for stable versions */
  channel: string;
  /** The prerelease sequence number, `0` for stable versions */
  seq: number;
}

/**
 * Parse a version tag into structured info
 *
 * Supports any semver prerelease channel (`alpha`, `beta`, `rc`, `canary`, `next`, ...)
 *
 * @param version The version tag, with or without `v` prefix
 * @returns The parsed version info, or null if the input is not a valid semver version
 *
 * @example
 *   parseVersion('v1.2.3-rc.1');
 *   // => { raw: 'v1.2.3-rc.1', core: '1.2.3', stable: false, channel: 'rc', seq: 1 }
 */
export function parseVersion(version: string): ParsedVersion | null {
  const cleaned = version.trim().replace(/^v/i, '');

  if (!semver.valid(cleaned)) return null;

  const prerelease = semver.prerelease(cleaned) || [];
  const [channel, seq] = prerelease;

  return {
    raw: `v${cleaned}`,
    core: `${semver.major(cleaned)}.${semver.minor(cleaned)}.${semver.patch(cleaned)}`,
    stable: prerelease.length === 0,
    channel: prerelease.length ? String(channel) : '',
    seq: typeof seq === 'number' ? seq : 0
  };
}

/**
 * Check whether the input is a valid semver version
 *
 * @param version The version tag, with or without `v` prefix
 */
export function isValidVersion(version: string) {
  return parseVersion(version) !== null;
}

/**
 * Check whether the version is a prerelease
 *
 * Non-version strings (e.g. branch names like `main`) are treated as prereleases
 *
 * @param version The version tag or ref name
 */
export function isPrerelease(version: string) {
  const parsed = parseVersion(version);

  return parsed ? !parsed.stable : true;
}

/**
 * Check whether two versions belong to the same release line
 *
 * Two versions are in the same release line when they share the same core version
 * and at least one of them is a prerelease of that line
 *
 * @example
 *   isSameReleaseLine('v1.1.0-rc.1', 'v1.1.0'); // true
 *   isSameReleaseLine('v1.1.0-beta.1', 'v1.2.0'); // false
 */
export function isSameReleaseLine(version: string, other: string) {
  const parsed = parseVersion(version);
  const otherParsed = parseVersion(other);

  if (!parsed || !otherParsed) return false;
  if (parsed.stable && otherParsed.stable) return false;

  return parsed.core === otherParsed.core;
}
