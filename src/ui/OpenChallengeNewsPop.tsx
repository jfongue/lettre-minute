import { useEffect, useState, type CSSProperties } from 'react'
import { formatNumber, useT } from '../i18n'
import { armSound, sound } from '../lib/sound'
import { Burst, Shape } from './bauhaus'
import { useBackDismiss } from './useBackDismiss'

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
        <MiniBoard />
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

// Three players of a made-up group, the player last: their row climbs to the
// top as the pop-up opens. `from` is where each row starts, counted in rows
// from where it ends.
const ROWS = [
  { id: 'me', name: null, score: 291, kind: 'triangle', tint: 'blue', from: 2 },
  { id: 'lea', name: 'Léa', score: 284, kind: 'circle', tint: 'red', from: -1 },
  { id: 'tom', name: 'Tom', score: 236, kind: 'square', tint: 'yellow', from: -1 },
] as const

/** What a challenge's standings look like, in small: the player overtakes the group and takes first place. */
function MiniBoard() {
  const t = useT()
  return (
    <div className="mini-board" aria-hidden="true">
      <ol className="mini-board__ranks">
        {ROWS.map((_, index) => (
          <li key={index}>{index + 1}</li>
        ))}
      </ol>
      <ol className="mini-board__rows">
        {ROWS.map((row) => (
          <li
            key={row.id}
            className={`mini-board__row${row.name === null ? ' mini-board__row--me' : ''}`}
            style={{ '--from': row.from, '--from-ink': row.from === -1 && row.id === 'lea' ? 'var(--black)' : 'var(--ink)' } as CSSProperties}
          >
            <span className="mini-board__avatar">
              <Shape kind={row.kind} tint={row.tint} />
            </span>
            <span className="mini-board__name">{row.name ?? t.challenge.you}</span>
            <span className="mini-board__score">{formatNumber(t, row.score)}</span>
            {row.name === null && <Burst />}
          </li>
        ))}
      </ol>
    </div>
  )
}
