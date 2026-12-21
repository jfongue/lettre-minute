import { DEFAULT_TUNING, TUNING } from './tuning'

/**
 * When a host breaks between two runs for an ad: the `first` finished run of
 * the session, then after a gap of `gap` runs, each gap `growth` longer than
 * the last. The first run is never interrupted, and a player who keeps
 * playing is asked less and less often.
 */
export interface BreakSchedule {
  first: number
  gap: number
  growth: number
}

/** The phone's interstitial: the 3rd, 7th, 13th, 21st, 31st… run (gaps 4, 6, 8, 10…). */
export const INTERSTITIAL_BREAKS: BreakSchedule = { first: DEFAULT_TUNING['ads.first'], gap: DEFAULT_TUNING['ads.gap'], growth: DEFAULT_TUNING['ads.growth'] }

/**
 * CrazyGames' midgame: the 2nd finished run of the session, then every 3rd run
 * (2nd, 5th, 8th, 11th…). The portal still keeps its own pace, three minutes
 * apart, so a request it refuses is simply asked again at the next start.
 */
export const MIDGAME_BREAKS: BreakSchedule = { first: 2, gap: 3, growth: 0 }

/** The phone's interstitial schedule as this device's settings have it. */
export function interstitialBreaks(): BreakSchedule {
  return { first: TUNING['ads.first'], gap: TUNING['ads.gap'], growth: TUNING['ads.growth'] }
}

/** The first run past `finishedRuns` the schedule breaks after. */
export function nextBreak(finishedRuns: number, schedule: BreakSchedule): number {
  let due = schedule.first
  let gap = schedule.gap
  while (due <= finishedRuns) {
    due += gap
    gap += schedule.growth
  }
  return due
}

/** Whether the schedule breaks after a session's `finishedRuns`-th finished run. */
export function breakDue(finishedRuns: number, schedule: BreakSchedule): boolean {
  if (!Number.isInteger(finishedRuns) || finishedRuns < schedule.first) return false
  return nextBreak(finishedRuns - 1, schedule) === finishedRuns
}
