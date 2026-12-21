/**
 * What the client says about its own health, folded into the run it sends
 * anyway (`runs.stats`, 0163): a few small counters, never a request of their
 * own, so the server carries no more writes than before. Counts only — no
 * message, address or word ever leaves the device through here.
 *
 * m / mu   midgame ads shown / asked but unavailable
 * r / rs / ru  rewarded ads earned / skipped / unavailable
 * nf       calls the server did not answer (offline, 5xx, a lapsed session)
 * je       uncaught JavaScript errors
 *
 * A player who never reaches the server sends no run and stays invisible;
 * only the ones who get through later tell how many tries it took.
 */
export type StatKey = 'm' | 'mu' | 'r' | 'rs' | 'ru' | 'nf' | 'je'

export type Stats = Partial<Record<StatKey, number>>

/** A key never counts past this: a loop that fails in a tight cycle stays a small number. */
const CAP = 99

let tally: Stats = {}

export function countStat(key: StatKey): void {
  tally[key] = Math.min(CAP, (tally[key] ?? 0) + 1)
}

/** Hands over what was counted since the last run left, or null when nothing happened. */
export function takeStats(): Stats | null {
  const taken = tally
  tally = {}
  return Object.keys(taken).length > 0 ? taken : null
}

/** A run the server did not take keeps its counters for the next one. */
export function restoreStats(back: Stats | null): void {
  if (!back) return
  for (const key of Object.keys(back) as StatKey[]) tally[key] = Math.min(CAP, (tally[key] ?? 0) + (back[key] ?? 0))
}

let watching = false

/** Counts the errors nobody caught; once per page, and only where there is a window. */
export function watchClientErrors(): void {
  if (watching || typeof window === 'undefined') return
  watching = true
  window.addEventListener('error', () => countStat('je'))
  window.addEventListener('unhandledrejection', () => countStat('je'))
}
