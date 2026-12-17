import { useEffect, useRef } from 'react'
import { host } from '.'
import { quietRun } from '../domain/fairPlay'
import { loadBoardBan, saveBoardBan } from '../state/storage'

/**
 * Tells the host when the player is in a run (the clock, the first lesson: not
 * the countdown, which only announces the categories) and when they are not,
 * celebrates a run that beats a record the player already had, and hands the
 * host every finished run's points for its own board (`submitScore`). Only the
 * CrazyGames portal listens. A soft-banned player (0160) — a run no hand could
 * type, here or on the server — keeps playing, but sends the host nothing.
 */
export function usePlatformGameplay(phase: string, score: number | null, words: number, bestScore: number, lesson: boolean): void {
  const inRun = phase === 'playing' || lesson
  const bestAtStart = useRef(0)
  useEffect(() => {
    if (phase === 'countdown') bestAtStart.current = bestScore
    host.setGameplay(inRun)
    if (phase === 'over' && score !== null) {
      // A first run has no record to beat: the celebration would mean nothing.
      if (bestAtStart.current > 0 && score > bestAtStart.current) host.celebrate()
      if (quietRun(words)) saveBoardBan()
      // The host's own board keeps every run, record or not (`submitScore`).
      if (!loadBoardBan()) host.submitScore(score)
    }
    // Only a change of screen speaks; the score is read as it stands then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, inRun])
}
