/**
 * minute.fongue.net as a relay of GitHub Pages, which serves the same files
 * under jfongue.github.io/lettre-minute once the custom domain is gone. Pure:
 * `site.test.ts` checks the addresses both ways.
 */

/** The GitHub Pages address of a request to the site. */
export function originUrl(origin: string, url: URL): string {
  return origin.replace(/\/+$/, '') + url.pathname + url.search
}

/**
 * A redirect GitHub answers (a folder without its slash) names its own host:
 * the visitor is sent back to the site's.
 */
export function siteLocation(origin: string, site: URL, location: string | null): string | null {
  if (!location) return null
  const base = origin.replace(/\/+$/, '')
  const absolute = new URL(location, base + '/').href
  if (absolute === base || absolute.startsWith(base + '/')) return site.origin + (absolute.slice(base.length) || '/')
  return location
}

/** How long the edge keeps an answer: short, so that a publication shows within a minute. */
export function edgeSeconds(status: number): number {
  if (status >= 200 && status < 300) return 60
  if (status === 404) return 10
  return 0
}
