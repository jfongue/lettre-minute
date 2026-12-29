import type { Profile } from './progression'
import { DEFAULT_TUNING, TUNING } from './tuning'

/** Runs before the game first asks for a rating, and between two asks. */
export const RATING_FIRST_RUNS = DEFAULT_TUNING['asks.ratingFirst']
export const RATING_EVERY_RUNS = DEFAULT_TUNING['asks.ratingEvery']

/**
 * Whether the next return home asks for a rating: after the tenth run, then
 * every twenty. Google caps how often its sheet shows and never says whether
 * the player rated, so the asks go on; only a player who opened the store page
 * from the old pop-up is left alone for good (`ratingDone`).
 */
export function ratingDue(profile: Profile): boolean {
  if (profile.ratingDone > 0) return false
  if (profile.ratingAskedAt === 0) return profile.runs >= TUNING['asks.ratingFirst']
  return profile.runs - profile.ratingAskedAt >= TUNING['asks.ratingEvery']
}

export function markRatingAsked(profile: Profile): Profile {
  return profile.ratingAskedAt === profile.runs ? profile : { ...profile, ratingAskedAt: profile.runs }
}
