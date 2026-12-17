/**
 * What the façade does with a request, decided from its method, path and
 * body alone. Pure: the Worker glue (`index.ts`) and the tests share it.
 */

/** Reads that answer the same to every caller of a role, cached at the edge this many seconds. */
export const CACHED_READS: readonly { path: string; seconds: number; query?: RegExp }[] = [
  // Read once per launch by every device, changed by hand or by migration.
  { path: '/rest/v1/game_config', seconds: 300 },
  { path: '/rest/v1/feature_flags', seconds: 300 },
  // Rebuilt hourly by the server (0142), read page by page at each launch.
  { path: '/rest/v1/word_popularity', seconds: 1800 },
  { path: '/rest/v1/prompt_stats', seconds: 600 },
  // Only the community words: a moderator's view of the other sources is not cached.
  { path: '/rest/v1/dictionary_words', seconds: 600, query: /(^|&)source=eq\.community(&|$)/ },
]

/** RPCs whose answer depends on their arguments only, never on `auth.uid()`. */
export const CACHED_RPCS: Readonly<Record<string, number>> = {
  // `board_cache` is rebuilt every five minutes (0110); `leaderboard_board` drops the caller's own row.
  leaderboard_board: 60,
}

/** Duel RPCs that only read or beat: everything else naming a table writes it. */
const DUEL_READS = new Set(['duel_sync', 'duel_seen', 'duel_pulse'])

export type Route =
  | { kind: 'proxy' }
  | { kind: 'cached'; seconds: number }
  | { kind: 'duel_sync'; table: string; after: number }
  | { kind: 'duel_seen'; table: string }
  | { kind: 'duel_write'; table: string; moves: boolean }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function rpcName(path: string): string | null {
  const match = /^\/rest\/v1\/rpc\/([a-z_0-9]+)$/.exec(path)
  return match ? match[1] : null
}

/** Whether a request's body has to be read to route it: only RPCs that might be cached or concern a duel. */
export function needsBody(method: string, path: string): boolean {
  if (method !== 'POST') return false
  const name = rpcName(path)
  return name !== null && (name in CACHED_RPCS || name.startsWith('duel_'))
}

export function routeOf(method: string, path: string, search: string, body: unknown): Route {
  if (method === 'GET') {
    const query = search.replace(/^\?/, '')
    const read = CACHED_READS.find((r) => r.path === path && (!r.query || r.query.test(query)))
    return read ? { kind: 'cached', seconds: read.seconds } : { kind: 'proxy' }
  }
  if (method !== 'POST') return { kind: 'proxy' }
  const name = rpcName(path)
  if (!name) return { kind: 'proxy' }
  if (name in CACHED_RPCS) return { kind: 'cached', seconds: CACHED_RPCS[name] }
  if (!name.startsWith('duel_') || !body || typeof body !== 'object') return { kind: 'proxy' }
  const args = body as Record<string, unknown>
  const table = args.p_table
  if (typeof table !== 'string' || !UUID.test(table)) return { kind: 'proxy' }
  if (name === 'duel_sync') {
    const after = Number(args.p_after)
    return { kind: 'duel_sync', table: table.toLowerCase(), after: Number.isFinite(after) && after > 0 ? Math.floor(after) : 0 }
  }
  if (name === 'duel_seen') return { kind: 'duel_seen', table: table.toLowerCase() }
  if (DUEL_READS.has(name)) return { kind: 'proxy' }
  return { kind: 'duel_write', table: table.toLowerCase(), moves: name === 'duel_move' }
}

/** The claims of a JWT, unverified: Supabase checks the signature of every token the façade relies on. */
export function claimsOf(authorization: string | null): { sub?: string; role?: string; exp?: number } | null {
  const token = authorization?.replace(/^Bearer\s+/i, '')
  const part = token?.split('.')[1]
  if (!part) return null
  try {
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))
    const claims = JSON.parse(json) as unknown
    return claims && typeof claims === 'object' ? (claims as { sub?: string; role?: string; exp?: number }) : null
  } catch {
    return null
  }
}

/**
 * The role a cached answer is filed under. A forged token could only claim
 * `authenticated`, which any anonymous sign-in gets for real: the cached reads
 * are those every account may read.
 */
export function roleOf(authorization: string | null): 'anon' | 'authenticated' {
  return claimsOf(authorization)?.role === 'authenticated' ? 'authenticated' : 'anon'
}

/** The headers that change what PostgREST answers, and so belong to the cache key. */
const KEYED_HEADERS = ['accept', 'accept-profile', 'content-profile', 'prefer', 'range']

/** A GET-able key for the Cache API, which keys on URL alone. */
export async function cacheKeyOf(url: URL, headers: Headers, body: string, role: string): Promise<string> {
  const parts = [role, ...KEYED_HEADERS.map((h) => `${h}=${headers.get(h) ?? ''}`), body]
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('\n')))
  const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `https://edge-cache.invalid${url.pathname}?${url.searchParams.toString()}&__k=${hash}`
}
