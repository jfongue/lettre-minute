import { useEffect, useRef } from 'react'
import { funnel } from '../lib/funnel'
import { PLATFORM } from '../platform'
import type { Phase } from '../state/session'

/**
 * Hands the session's steps to the funnel (`src/lib/funnel.ts`): the home
 * screen once the stored profile is read, the first lesson, then each run's
 * countdown, clock, first word and recap. Only changes speak.
 */
export function useFunnel(state: {
  ready: boolean
  phase: Phase
  lesson: boolean
  words: number
  score: number | null
  runs: number
  lang: string
}): void {
  const { ready, phase, lesson, words, score, runs, lang } = state
  const homeSent = useRef(false)

  useEffect(() => {
    funnel.setContext({ platform: PLATFORM, lang })
  }, [lang])

  useEffect(() => {
    if (!ready || homeSent.current || phase !== 'home') return
    homeSent.current = true
    funnel.step('home', { newcomer: runs === 0 })
    // Read once, as the session opens: a run played later must not turn the
    // session into a regular's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, phase])

  useEffect(() => {
    if (lesson) funnel.step('lesson')
  }, [lesson])

  useEffect(() => {
    if (phase === 'countdown' || phase === 'playing') funnel.step(phase)
    if (phase === 'over') funnel.step('over', { score: score ?? 0, words })
    // The recap's score and words are read as they stand when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  useEffect(() => {
    if (phase === 'playing' && words > 0) funnel.step('word')
  }, [phase, words])
}
