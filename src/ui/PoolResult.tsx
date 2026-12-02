import { useEffect, useState, type CSSProperties } from 'react'
import { pairOutcome, poolTally, type PairOutcome } from '../domain/pool'
import { formatNumber, useT } from '../i18n'
import type { PoolResult } from '../lib/cloud'
import { sound } from '../lib/sound'
import { Avatar } from './Avatar'
import { RankShift } from './RankShift'
import { useBackDismiss } from './useBackDismiss'

/**
 * Le bilan d'une partie classée en différé : le rang que les paires ont fait
 * bouger, puis chaque adversaire de la file, son score réglé contre le mien et
 * l'issue. Jamais l'Elo : `RankShift` le traduit en rang.
 */
export function PoolBoard({ result, show = true }: { result: PoolResult; show?: boolean }) {
  const t = useT()
  const tally = poolTally(result.pairs)
  const label: Record<PairOutcome, string> = { win: t.ranked.poolWin, draw: t.ranked.poolDraw, loss: t.ranked.poolLoss }
  if (result.pairs.length === 0) return <p className="note pool-alone">{t.ranked.poolAlone}</p>
  return (
    <div className="pool-board">
      <RankShift
        rating={{
          settled: true,
          voided: false,
          before: tally.before ?? result.rating.rating,
          after: tally.after ?? result.rating.rating,
          games: result.rating.games,
          rank: result.rating.masterRank,
        }}
        show={show}
      />
      <ol className="pool-pairs">
        {result.pairs.map((pair, index) => {
          const outcome = pairOutcome(pair.mine, pair.theirs)
          return (
            <li key={pair.player} className={`pool-pair pool-pair--${outcome}`} style={{ '--i': index } as CSSProperties}>
              <Avatar choice={pair.avatar} size="sm" />
              <b className="pool-pair__name">{pair.name}</b>
              <span className="pool-pair__score">
                {formatNumber(t, pair.mine)} – {formatNumber(t, pair.theirs)}
              </span>
              <span className="pool-pair__outcome">{label[outcome]}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** Au bilan de la partie : l'envoi, son échec, ou le bilan de la file. */
export function PoolSummary({ result }: { result: PoolResult | 'sending' | 'failed' }) {
  const t = useT()
  return (
    <section className="pool-summary" aria-label={t.ranked.poolTitle}>
      <p className="section-title">{t.ranked.poolTitle}</p>
      {result === 'sending' ? (
        <p className="note" role="status">
          {t.ranked.poolSending}
        </p>
      ) : result === 'failed' ? (
        <p className="note note--warn">{t.ranked.poolFailed}</p>
      ) : (
        <PoolBoard result={result} />
      )}
    </section>
  )
}

/**
 * À l'accueil, le bilan d'une file que d'autres ont jouée après moi, une à la
 * fois : chacune se marque lue en passant à la suivante.
 */
export function PoolNewsPop({ results, onSeen, onClose }: { results: readonly PoolResult[]; onSeen(pool: string): void; onClose(): void }) {
  const t = useT()
  const [index, setIndex] = useState(0)
  const result = results[index]
  const next = () => {
    if (result) onSeen(result.pool)
    if (index + 1 < results.length) setIndex(index + 1)
    else onClose()
  }
  useBackDismiss(next)
  useEffect(() => sound.news(), [])
  if (!result) return null
  return (
    <div className="offer-pop-layer" role="dialog" aria-modal="true" aria-labelledby="pool-news-title">
      <div className="offer-pop-scrim" onClick={next} />
      <div className="offer-pop pool-news">
        <p className="eyebrow">{t.ranked.eyebrow}</p>
        <h2 id="pool-news-title" className="offer-pop-title">
          {t.ranked.poolNewsTitle(result.pairs.length)}
        </h2>
        <p className="note">{t.ranked.poolNewsLead}</p>
        <PoolBoard key={result.pool} result={result} />
        <div className="offer-pop-actions">
          <button type="button" className="btn btn--blue" onClick={next}>
            {t.ranked.poolNewsOk}
          </button>
        </div>
      </div>
    </div>
  )
}
