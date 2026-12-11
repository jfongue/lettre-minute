import { useEffect } from 'react'
import { useT } from '../i18n'
import { tapFeedback } from '../lib/native'
import { sound } from '../lib/sound'
import { Burst, Shape } from './bauhaus'

interface LevelUpScreenProps {
  level: number
  /** A category, power or bonus waits behind this screen. */
  reward: boolean
  onDone(): void
}

/**
 * A level reached gets its own moment before anything is offered for it: the
 * number large, a burst, the level's sound and a knock of the phone. Any tap
 * moves on.
 */
export function LevelUpScreen({ level, reward, onDone }: LevelUpScreenProps) {
  const t = useT()
  useEffect(() => {
    sound.levelUp()
    tapFeedback('heavy')
  }, [])
  return (
    <div className="sheet level-up-screen" onClick={onDone} role="presentation">
      <div className="level-up-mark" aria-hidden="true">
        <Shape kind="sun" tint="yellow" className="level-up-sun" />
      </div>
      <p className="eyebrow">{t.over.levelUp}</p>
      <h1 className="level-up-number">
        <span className="level-up-word">{t.over.levelWord}</span>
        <span className="level-up-value">
          {level}
          <Burst />
        </span>
      </h1>
      {reward && <p className="level-up-lead">{t.over.levelReward}</p>}
      <button type="button" className="btn btn--play btn--block level-up-next" onClick={onDone}>
        <span>{t.over.next}</span>
      </button>
    </div>
  )
}
