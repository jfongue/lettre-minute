import { useState } from 'react'
import { sound } from '../lib/sound'
import { Burst } from './bauhaus'
import type { ShareFeedback } from './share'

/**
 * A share that went out — sheet opened, or link copied — answers with a burst
 * of shapes from its button and the « sent » chime: the player sees it left.
 */
export function useShareCheer(): [number, (feedback: ShareFeedback) => void] {
  const [cheer, setCheer] = useState(0)
  return [
    cheer,
    (feedback) => {
      if (feedback !== 'shared' && feedback !== 'copied') return
      sound.sent()
      setCheer((count) => count + 1)
    },
  ]
}

/** The burst itself, new at each share; behind the label, as every confetti of the game. */
export function ShareCheer({ cheer }: { cheer: number }) {
  return cheer > 0 ? <Burst key={cheer} /> : null
}
