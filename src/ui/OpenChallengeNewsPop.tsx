import { useEffect, useState, type CSSProperties } from 'react'
import { useT } from '../i18n'
import { armSound, sound } from '../lib/sound'
import { Shape } from './bauhaus'
import { useBackDismiss } from './useBackDismiss'

// A row of players in shapes: the challenge's crowd, above the title, never behind it.
const CROWD = [
  ['circle', 'red'],
  ['triangle', 'blue'],
  ['square', 'yellow'],
  ['circle', 'green'],
  ['triangle', 'red'],
] as const

/**
 * The open challenge announced once (0133), at the summary of the first run
 * since the update: « Défier mes amis » launches one at once, as the button
 * under « Rejouer » does.
 */
export function OpenChallengeNewsPop({ onChallenge, onLater }: { onChallenge(): Promise<boolean>; onLater(): void }) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useBackDismiss(onLater)
  useEffect(() => sound.news(), [])
  return (
    <div className="offer-pop-layer" role="dialog" aria-modal="true" aria-labelledby="open-challenge-news-title">
      <div className="offer-pop-scrim" onClick={onLater} />
      <div className="offer-pop open-challenge-news">
        <p className="eyebrow">{t.openChallenge.newsEyebrow}</p>
        <ol className="open-challenge-news__crowd" aria-hidden="true">
          {CROWD.map(([kind, tint], index) => (
            <li key={index} style={{ '--i': index } as CSSProperties}>
              <Shape kind={kind} tint={tint} />
            </li>
          ))}
        </ol>
        <h2 id="open-challenge-news-title" className="offer-pop-title">
          {t.openChallenge.newsTitle}
        </h2>
        {failed && <p className="note note--warn">{t.openChallenge.fromRunFailed}</p>}
        <div className="offer-pop-actions">
          <button type="button" className="btn btn--ghost" onClick={onLater}>
            {t.openChallenge.later}
          </button>
          <button
            type="button"
            className="btn btn--blue"
            data-track="open-challenge-news"
            disabled={busy}
            onClick={async () => {
              armSound()
              sound.go()
              setBusy(true)
              setFailed(false)
              const ok = await onChallenge()
              setBusy(false)
              setFailed(!ok)
            }}
          >
            {busy ? t.wait : t.openChallenge.fromRun}
          </button>
        </div>
      </div>
    </div>
  )
}
