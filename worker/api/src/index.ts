import { DurableObject } from 'cloudflare:workers'
import { DEFAULT_TIMING, DuelCache, type Caller, type DuelBackend, type Reply } from './duelCache'
import { cacheKeyOf, claimsOf, needsBody, roleOf, routeOf } from './route'

export interface Env {
  /** The Supabase project everything not served here goes to, e.g. https://<ref>.supabase.co */
  SUPABASE_URL: string
  /** Optional overrides of `DEFAULT_TIMING`, in milliseconds. */
  DUEL_PULSE_MS?: string
  DUEL_FULL_MS?: string
  DUEL_TABLE: DurableObjectNamespace<DuelTable>
}

/** The request headers a call to Supabase on a player's behalf carries on. */
const FORWARDED = ['authorization', 'apikey', 'x-client-info', 'accept-profile', 'content-profile']

/** Hop-by-hop and Cloudflare headers that must not reach Supabase as they came. */
const DROPPED = ['host', 'cf-connecting-ip', 'cf-ipcountry', 'cf-ray', 'cf-visitor', 'x-forwarded-proto', 'x-real-ip']

function upstream(env: Env, url: URL): string {
  return env.SUPABASE_URL.replace(/\/+$/, '') + url.pathname + url.search
}

/**
 * Supabase sees the player's own address: its Auth rate limits (anonymous
 * sign-ins, OTP) count per address, and every request would otherwise come
 * from a handful of Cloudflare ones.
 */
function proxyHeaders(request: Request): Headers {
  const headers = new Headers(request.headers)
  for (const name of DROPPED) headers.delete(name)
  const ip = request.headers.get('cf-connecting-ip')
  if (ip) headers.set('x-forwarded-for', ip)
  return headers
}

function proxy(request: Request, env: Env, url: URL, body?: string): Promise<Response> {
  return fetch(upstream(env, url), {
    method: request.method,
    headers: proxyHeaders(request),
    body: body ?? (request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body),
    redirect: 'manual',
  })
}

/** What the façade answers itself carries the CORS headers Supabase would have sent. */
function withCors(response: Response, request: Request): Response {
  const out = new Response(response.body, response)
  out.headers.set('access-control-allow-origin', request.headers.get('origin') ?? '*')
  out.headers.append('vary', 'Origin')
  out.headers.delete('cache-control')
  return out
}

/** What a cached PostgREST answer keeps of its headers. */
const KEPT_HEADERS = ['content-type', 'content-range', 'content-profile', 'content-location']

async function cached(request: Request, env: Env, url: URL, body: string, seconds: number, ctx: ExecutionContext): Promise<Response> {
  const key = new Request(await cacheKeyOf(url, request.headers, body, roleOf(request.headers.get('authorization'))))
  const cache = caches.default
  const hit = await cache.match(key)
  if (hit) return withCors(hit, request)
  const response = await proxy(request, env, url, request.method === 'GET' ? undefined : body)
  if (response.status !== 200) return response
  // A fresh copy, body read whole: Supabase's own `content-encoding`, `vary`
  // and cookies would make the stored copy come back empty or never match.
  const bytes = await response.arrayBuffer()
  const headers = new Headers({ 'cache-control': `public, max-age=${seconds}` })
  for (const name of KEPT_HEADERS) {
    const value = response.headers.get(name)
    if (value) headers.set(name, value)
  }
  ctx.waitUntil(cache.put(key, new Response(bytes, { headers })))
  const out = new Response(bytes, response)
  out.headers.delete('content-encoding')
  out.headers.delete('content-length')
  return out
}

function callerOf(request: Request): Caller | null {
  const authorization = request.headers.get('authorization')
  const claims = claimsOf(authorization)
  if (!claims?.sub || claims.role !== 'authenticated' || typeof claims.exp !== 'number') return null
  return { token: authorization!.replace(/^Bearer\s+/i, ''), sub: claims.sub, exp: claims.exp }
}

function forwardedOf(request: Request): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const name of FORWARDED) {
    const value = request.headers.get(name)
    if (value) headers[name] = value
  }
  const ip = request.headers.get('cf-connecting-ip')
  if (ip) headers['x-forwarded-for'] = ip
  return headers
}

function replyResponse(reply: Reply): Response {
  if ('data' in reply) return new Response(JSON.stringify(reply.data), { headers: { 'content-type': 'application/json; charset=utf-8' } })
  return new Response(reply.text, { status: reply.status, headers: { 'content-type': reply.contentType } })
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/healthz') return new Response('ok')
    // WebSockets (Realtime), auth, functions, OPTIONS and every other call: as they came.
    if (!needsBody(request.method, url.pathname) && request.method !== 'GET') return proxy(request, env, url)

    const body = request.method === 'POST' ? await request.text() : ''
    let parsed: unknown = null
    if (body) {
      try {
        parsed = JSON.parse(body)
      } catch {
        return proxy(request, env, url, body)
      }
    }
    const route = routeOf(request.method, url.pathname, url.search, parsed)

    switch (route.kind) {
      case 'cached':
        return cached(request, env, url, body, route.seconds, ctx)
      case 'duel_sync':
      case 'duel_seen': {
        const caller = callerOf(request)
        if (!caller) return proxy(request, env, url, body)
        const table = env.DUEL_TABLE.get(env.DUEL_TABLE.idFromName(route.table))
        const reply =
          route.kind === 'duel_sync'
            ? await table.sync(route.table, caller, forwardedOf(request), route.after)
            : await table.seen(route.table, caller, forwardedOf(request))
        return withCors(replyResponse(reply), request)
      }
      case 'duel_write': {
        const response = await proxy(request, env, url, body)
        // Before answering: the writer's next read must see his own write.
        if (response.ok) await env.DUEL_TABLE.get(env.DUEL_TABLE.idFromName(route.table)).invalidate(route.moves)
        return response
      }
      default:
        return proxy(request, env, url, request.method === 'GET' ? undefined : body)
    }
  },
} satisfies ExportedHandler<Env>

/**
 * One duel table. Its copy lives in memory only: an evicted object starts
 * again from a full read, which is what every read cost before.
 */
export class DuelTable extends DurableObject<Env> {
  private cache: DuelCache | null = null
  /** The headers of each caller's last request, to call Supabase in his name. */
  private readonly headersOf = new Map<string, Record<string, string>>()

  private cacheFor(table: string): DuelCache {
    if (this.cache) return this.cache
    const env = this.env
    const base = env.SUPABASE_URL.replace(/\/+$/, '')
    const call = async (caller: Caller, name: string, args: Record<string, unknown>): Promise<Reply> => {
      const headers = { ...(this.headersOf.get(caller.token) ?? {}), 'content-type': 'application/json', authorization: `Bearer ${caller.token}` }
      const response = await fetch(`${base}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) })
      const text = await response.text()
      if (response.status === 200) return { status: 200, data: text ? JSON.parse(text) : null }
      // `duel_seen` returns void: 204, nothing to parse.
      if (response.status === 204) return { status: 200, data: null }
      return { status: response.status, text, contentType: response.headers.get('content-type') ?? 'application/json' }
    }
    const backend: DuelBackend = {
      sync: (caller, after) => call(caller, 'duel_sync', { p_table: table, p_after: after }),
      pulse: (caller, after) => call(caller, 'duel_pulse', { p_table: table, p_after: after }),
      seen: (caller) => call(caller, 'duel_seen', { p_table: table }),
    }
    const timing = {
      ...DEFAULT_TIMING,
      ...(Number(env.DUEL_PULSE_MS) > 0 ? { pulseMs: Number(env.DUEL_PULSE_MS) } : {}),
      ...(Number(env.DUEL_FULL_MS) > 0 ? { fullMs: Number(env.DUEL_FULL_MS) } : {}),
    }
    this.cache = new DuelCache(backend, () => Date.now(), timing, (work) => this.ctx.waitUntil(work))
    return this.cache
  }

  private remember(caller: Caller, headers: Record<string, string>): void {
    if (this.headersOf.size > 64) this.headersOf.clear()
    this.headersOf.set(caller.token, headers)
  }

  async sync(table: string, caller: Caller, headers: Record<string, string>, after: number): Promise<Reply> {
    this.remember(caller, headers)
    return this.cacheFor(table).sync(caller, after)
  }

  async seen(table: string, caller: Caller, headers: Record<string, string>): Promise<Reply> {
    this.remember(caller, headers)
    return this.cacheFor(table).seen(caller)
  }

  async invalidate(movesOnly: boolean): Promise<void> {
    this.cache?.invalidate(movesOnly)
  }
}
