/**
 * The pop-ups the home screen may raise, most pressing first. The store update
 * leads: an outdated build may play a dictionary or rules the others no longer
 * share, and every pop-up after it would be asked again once updated.
 */
export const POP_ORDER = [
  'update',
  'challenge',
  'poolNews',
  'weeklyRecap',
  'weeklyPrize',
  'name',
  'push',
  'openChallengeNews',
  'moderator',
  'wordsNews',
  'gift',
  'thanks',
  'feedback',
  'shareNews',
  'rankedNews',
  'avatarNudge',
  'premieres',
  'rating',
] as const

export type PopId = (typeof POP_ORDER)[number]

/**
 * What the game has to say rather than what concerns the player: news shown
 * once, and the asks. One of them per stay at home, the next waiting for the
 * player's return from a run — on the first launch after an update, they used
 * to come four or five in a row before the player could play.
 */
export const ANNOUNCEMENTS: ReadonlySet<PopId> = new Set([
  'openChallengeNews',
  'thanks',
  'feedback',
  'shareNews',
  'rankedNews',
  'avatarNudge',
  'premieres',
  'rating',
])

/** The pause between one pop-up closing and the next one opening, so they never chain on top of each other. */
export const POP_GAP_MS = 700

/** How long the other pop-ups wait for the store to say whether an update is out, before going ahead without it. */
export const UPDATE_WAIT_MS = 4000

/**
 * The pop-up to show, one at a time. Nothing opens before the store has
 * answered about an update (`updateKnown`), so the update is never preceded
 * by another; a pop-up already open stays until answered, even when a more
 * pressing one becomes due behind it — that one comes next. Once an
 * announcement has been shown (`announced`), the others wait for the next stay.
 */
export function nextPop(due: ReadonlySet<PopId>, shown: PopId | null, updateKnown: boolean, announced = false): PopId | null {
  if (shown !== null && due.has(shown)) return shown
  if (!updateKnown) return null
  return POP_ORDER.find((id) => due.has(id) && !(announced && ANNOUNCEMENTS.has(id))) ?? null
}
