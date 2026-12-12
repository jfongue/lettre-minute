import { useEffect } from 'react'
import { useT } from '../i18n'
import type { DuelRatingInfo, fetchRankedHistory } from '../lib/cloud'
import { armSound, sound } from '../lib/sound'
import { useBackDismiss } from './useBackDismiss'
import { LeagueChip } from './League'
import { RankedHistory } from './RankedHistory'
import { Shape } from './bauhaus'

/**
 * L'entrée du classé : mon rang, mes parties passées, et « Jouer », qui
 * prend tout de suite une place dans une file en différé — celle d'un joueur
 * de mon niveau si le serveur en a une, une nouvelle sinon.
 */
export function RankedHub({
  rating,
  load,
  busy = false,
  refused = false,
  onPlay,
  onLadder,
  onClose,
}: {
  rating: DuelRatingInfo | null
  /** The planche's stub; the real history otherwise. */
  load?: typeof fetchRankedHistory
  busy?: boolean
  /** The server gave no seat to the last « Play ». */
  refused?: boolean
  onPlay(): void
  onLadder(): void
  onClose(): void
}) {
  const t = useT()
  useBackDismiss(onClose)
  useEffect(() => {
    sound.pop()
  }, [])

  const play = () => {
    if (busy) return
    armSound()
    sound.go()
    onPlay()
  }

  return (
    <div className="together ranked-hub" role="dialog" aria-label={t.ranked.eyebrow} data-no-swipe>
      <div className="together-sheet">
        <div className="together-head">
          <button type="button" className="btn btn--quiet btn--muted together-close" onClick={onClose}>
            ← {t.duel.errorBack}
          </button>
          <h1 className="together-title">{t.ranked.eyebrow}</h1>
          <div className="ranked-hub__rank">
            {rating && rating.games > 0 ? (
              <LeagueChip rating={rating.rating} games={rating.games} rank={rating.masterRank} />
            ) : (
              <p className="note">{t.ranked.meUnranked}</p>
            )}
            <button type="button" className="btn btn--quiet" onClick={onLadder}>
              {t.ranked.ladder}
            </button>
          </div>
          <p className="note together-lead">{t.ranked.hubLead}</p>
          <button type="button" className="btn btn--play btn--block" onClick={play} disabled={busy}>
            <span>{busy ? t.loading : t.ranked.promoPlay}</span>
            <span className="play-glyph" aria-hidden="true">
              <Shape kind="circle" tint="yellow" />
              <span className="motion play-triangle">
                <Shape kind="triangle" tint="red" />
              </span>
            </span>
          </button>
          {refused && (
            <p className="note ranked-hub__refused" role="status">
              {t.ranked.hubRefused}
            </p>
          )}
        </div>

        <div className="ranked-hub__history">
          <p className="section-title">{t.ranked.historyOpen}</p>
          <RankedHistory load={load} />
        </div>
      </div>
    </div>
  )
}
