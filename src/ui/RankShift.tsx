import { useEffect, type CSSProperties } from 'react'
import { standing, tierOrder } from '../domain/ranked'
import { useT } from '../i18n'
import { sound } from '../lib/sound'
import type { DuelRatingResult } from '../state/duel'
import { TierMark, tierText } from './League'
import { useTween } from './useCountUp'
import '../ranked.css'

const XP_MS = 1100
const XP_DELAY_MS = 300

/**
 * Ce que le classement a fait de mon rang, au bilan d'un duel classé comme
 * d'une file en différé — jamais l'Elo, qui reste le calcul du serveur : le
 * rang atteint, la jauge de sa division qui avance ou recule, et une promotion
 * ou une rétrogradation dite en clair. Le serveur règle un instant après la
 * fin — d'ici là, « le classement se règle » ; une table annulée le dit aussi.
 */
export function RankShift({ rating, show }: { rating: DuelRatingResult | null; show: boolean }) {
  const t = useT()
  const settled = !!rating?.settled && !rating.voided
  const from = rating?.before ?? 0
  const to = settled ? rating!.after : from
  const games = rating?.games ?? 0
  const value = useTween(show && settled ? to : from, XP_MS, from, XP_DELAY_MS)
  const before = standing({ rating: from, games: Math.max(0, games - 1) })
  const after = standing({ rating: to, games }, rating?.rank ?? null)
  const moved = tierOrder(after.tier) - tierOrder(before.tier)
  const shown = standing({ rating: Math.round(value), games }, rating?.rank ?? null)
  useEffect(() => {
    if (show && settled && moved > 0) sound.levelUp()
  }, [moved, settled, show])
  return (
    <section className={`duel-elo${show ? ' duel-elo--in' : ''}`} aria-label={t.ranked.overTitle}>
      <div className="spread">
        <p className="section-title">{t.ranked.overTitle}</p>
        {settled && to !== from ? (
          <p className={`duel-elo__delta${to < from ? ' duel-elo__delta--loss' : ''}`}>
            <span aria-hidden="true">{to > from ? '▲' : '▼'}</span> {to > from ? t.ranked.rising : t.ranked.falling}
          </p>
        ) : null}
      </div>
      {settled ? (
        <>
          <div className="duel-elo__row">
            <TierMark tier={shown.tier} className="duel-elo__mark" />
            <b className="duel-elo__value">{tierText(t, after.tier)}</b>
          </div>
          <div className="progress duel-elo__bar" aria-hidden="true">
            <span style={{ '--ratio': shown.progress } as CSSProperties} />
          </div>
          {moved > 0 ? (
            <p className="duel-elo__news">
              <b>{t.ranked.promoted(tierText(t, after.tier))}</b>
            </p>
          ) : moved < 0 ? (
            <p className="duel-elo__news duel-elo__news--down">
              <b>{t.ranked.demoted(tierText(t, after.tier))}</b>
            </p>
          ) : null}
        </>
      ) : (
        <p className="note" role="status">
          {rating?.voided ? t.ranked.overVoided : t.ranked.overSettling}
        </p>
      )}
    </section>
  )
}
