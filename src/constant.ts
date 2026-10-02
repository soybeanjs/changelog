/**
 * Matches version tags with any semver prerelease channel
 *
 * @example
 *   matches `v1.2.3`, `v1.2.3-alpha.1`, `v1.2.3-beta.2`, `v1.2.3-rc.1`, `v1.2.3-canary.1`
 */
export const VERSION_REG = /^v\d+\.\d+\.\d+(?:-[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?/;

/**
 * Matches version section titles in markdown, with any semver prerelease channel
 */
export const VERSION_REG_OF_MARKDOWN = /## \[v\d+\.\d+\.\d+(?:-[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?]/g;

/**
 * Matches release commits like `chore: release v1.2.3-rc.1`, with any semver prerelease channel
 */
export const VERSION_WITH_RELEASE = /release\sv\d+\.\d+\.\d+(?:-[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?/;
