const AD_LENGTH_MS = 60_000
const AD_LONGEST_MS = 180_000

/**
 * Gives up on an ad that started and never says it ended. Some portal ads run
 * past a minute: dropped on the clock alone, they had a run start under them,
 * its first seconds lost. Past that minute, a touch that reaches the game
 * proves nothing covers it any more; without one, the longest wait settles it.
 * Returns what cancels the wait.
 */
export function afterAdLength(giveUp: () => void): () => void {
  const target = typeof window === 'undefined' ? null : window
  const stop = () => {
    clearTimeout(length)
    clearTimeout(longest)
    target?.removeEventListener?.('pointerdown', end, true)
  }
  const end = () => {
    stop()
    giveUp()
  }
  const length = setTimeout(() => target?.addEventListener?.('pointerdown', end, true), AD_LENGTH_MS)
  const longest = setTimeout(end, AD_LONGEST_MS)
  return stop
}
