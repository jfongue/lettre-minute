/**
 * Where players leave, session by session, straight to Grafana Cloud's
 * Frontend Observability (app « lettre-minute », fongue.grafana.net), never
 * through the game's database: 0115 removed the `events` table that exhausted
 * its disk, and `runs.stats` (`clientStats.ts`) only speaks for players who
 * finish a run — the ones who leave before are exactly the ones to count.
 *
 * Steps only, each first one once per page load, with its time since the page
 * opened: no word, name, account or address. The session id is drawn at
 * random per page load. A handful of requests per session, sent at the
 * moments a player may leave right after, and once more when the page hides.
 */

// Public by design: the collector only accepts the origins listed in Grafana.
const COLLECTOR = 'https://faro-collector-prod-eu-west-8.aws-eu-west-3-0.grafana.net/collect/f8027879bb846d04dbedca2e9dd8eed4'

export type FunnelStep =
  | 'sdk' // the portal's SDK answered (or gave up)
  | 'render' // the app's first render was asked for
  | 'home' // the home screen, profile read
  | 'lesson' // the first lesson opened
  | 'countdown' // a run's countdown
  | 'playing' // the clock runs
  | 'word' // the run's first word was taken
  | 'over' // the run's recap
  | 'leave' // the page was hidden or closed

/** Steps after which a player is likely to leave: their batch goes out at once. */
const FLUSH_AFTER: ReadonlySet<FunnelStep> = new Set(['home', 'playing', 'over', 'leave'])

/** Every run counts these: the second run is what tells whether the first one kept the player. */
const PER_RUN: ReadonlySet<FunnelStep> = new Set(['countdown', 'playing', 'over', 'leave'])

/**
 * What happens beside the steps, every time it happens: an ad offered to the
 * player, one asked for and how it ended, why the portal refused one, and how
 * far a duel went. An `ad` asked with no answer is a player who left during it.
 */
export type FunnelNote = 'offer' | 'ad' | 'ad_refused' | 'duel'

/** A page stops noting past this: a loop must not turn into a flood. */
const MAX_NOTES = 200

export type FunnelEvent = {
  name: FunnelStep | FunnelNote
  domain: 'funnel'
  attributes: Record<string, string>
  timestamp: string
}

export type FunnelContext = Record<string, string>

export type Funnel = {
  step(name: FunnelStep, attributes?: Record<string, string | number | boolean>): void
  note(name: FunnelNote, attributes?: Record<string, string | number | boolean>): void
  setContext(values: FunnelContext): void
}

/**
 * The funnel itself, apart from the page so tests drive it: `now` is the time
 * since the page opened, `send` posts a body.
 */
export function createFunnel(options: {
  app: { name: string; version: string; environment: string }
  sessionId: string
  origin: string
  now: () => number
  clock: () => Date
  send: (body: string) => void
}): Funnel {
  const context: FunnelContext = {}
  const seen = new Set<FunnelStep>()
  let pending: FunnelEvent[] = []
  let last: FunnelStep | null = null
  let runs = 0
  let wordRun = -1
  let notes = 0

  const flush = () => {
    if (pending.length === 0) return
    const events = pending
    pending = []
    options.send(
      JSON.stringify({
        meta: {
          // The collector refuses a batch that names no SDK.
          sdk: { name: 'lettre-minute-funnel', version: '1' },
          app: options.app,
          session: { id: options.sessionId, attributes: { ...context } },
          page: { url: options.origin },
        },
        events,
      }),
    )
  }

  const push = (name: FunnelEvent['name'], attrs: Record<string, string>, attributes: Record<string, string | number | boolean>) => {
    for (const [key, value] of Object.entries(attributes)) attrs[key] = String(value)
    pending.push({ name, domain: 'funnel', attributes: attrs, timestamp: options.clock().toISOString() })
  }
  const stamp = (): Record<string, string> => ({ ms: String(Math.round(options.now())), run: String(runs) })

  return {
    note(name, attributes = {}) {
      if (notes >= MAX_NOTES) return
      notes += 1
      push(name, stamp(), attributes)
      flush()
    },
    setContext(values) {
      Object.assign(context, values)
    },
    step(name, attributes = {}) {
      if (name === 'countdown') runs += 1
      if (name === 'word' ? wordRun === runs : !PER_RUN.has(name) && seen.has(name)) return
      if (name === 'word') wordRun = runs
      seen.add(name)
      const attrs = stamp()
      if (name === 'leave' && last) attrs.last = last
      push(name, attrs, attributes)
      if (name !== 'leave') last = name
      if (FLUSH_AFTER.has(name)) flush()
    },
  }
}

const off: Funnel = { step() {}, note() {}, setContext() {} }

function randomId(): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function pageFunnel(): Funnel {
  if (typeof window === 'undefined' || typeof fetch !== 'function' || import.meta.env.MODE === 'test') return off
  const sessionId = randomId()
  const funnel = createFunnel({
    app: {
      name: 'lettre-minute',
      version: import.meta.env.VITE_APP_VERSION ?? 'dev',
      environment: import.meta.env.DEV ? 'development' : 'production',
    },
    sessionId,
    origin: location.origin,
    now: () => performance.now(),
    clock: () => new Date(),
    send: (body) => {
      // keepalive lets the last batch leave with a closing page.
      void fetch(COLLECTOR, {
        method: 'POST',
        body,
        keepalive: true,
        headers: { 'Content-Type': 'application/json', 'X-Faro-Session-Id': sessionId },
      }).catch(() => undefined)
    },
  })
  funnel.setContext({ build: import.meta.env.VITE_BUILD ?? 'dev', touch: String(matchMedia('(pointer: coarse)').matches) })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') funnel.step('leave')
  })
  return funnel
}

export const funnel: Funnel = pageFunnel()
