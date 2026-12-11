import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { pairOutcome, poolTally, type PairOutcome } from '../domain/pool'
import { capitalized } from '../domain/text'
import { categoryText, formatNumber, useT } from '../i18n'
import type { ChallengeWord } from '../domain/challenge'
import type { PoolDuel, PoolResult } from '../lib/cloud'
import { sound } from '../lib/sound'
import { Avatar } from './Avatar'
import { LetterMark } from './bauhaus'
import { categoryMotif } from './motifs'
import { RankShift } from './RankShift'
import { RivalPowers } from './RivalPowers'
import { useBackDismiss } from './useBackDismiss'

/**
 * Le bilan d'une partie classée en différé : le rang que le duel a fait
 * bouger, puis l'adversaire, son score contre le mien, l'issue et ses mots.
 * Jamais l'Elo : `RankShift` le traduit en rang.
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
              <span className="pool-pair__name">
                <span className="pool-pair__who">
                  <b>{pair.name}</b>
                  <RivalPowers name={pair.name} powers={pair.powers} />
                </span>
              </span>
              <span className="pool-pair__score">
                {formatNumber(t, pair.mine)} – {formatNumber(t, pair.theirs)}
              </span>
              <span className="pool-pair__outcome">{label[outcome]}</span>
            </li>
          )
        })}
      </ol>
      {result.pairs.map((pair) =>
        pair.words.length === 0 ? null : (
          <div key={pair.player} className="pool-words">
            <p className="section-title">{t.ranked.poolTheirWords(pair.name)}</p>
            <PoolWords words={pair.words} />
          </div>
        ),
      )}
    </div>
  )
}

/** Les mots d'un adversaire, comme au récap : lettre, mot, catégorie, points. */
export function PoolWords({ words }: { words: readonly ChallengeWord[] }) {
  const t = useT()
  return (
    <ol className="reveal-words">
      {words.map((word) => (
        <li key={`${word.categoryId}:${word.key}`}>
          <span className="reveal-word">
            <LetterMark letter={word.letter} motif={categoryMotif(word.categoryId)} size="sm" />
            <span className="reveal-word-text">
              {word.approximate && <span className="note">≈ </span>}
              {capitalized(word.display)}
              <span className="reveal-word-category">{categoryText(t, word.categoryId).label}</span>
            </span>
            <span className="reveal-word-points">+{word.points}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/**
 * Une ligne de duel en différé qui s'ouvre sur les mots de l'adversaire :
 * plusieurs bilans tiennent ainsi dans une seule liste, repliés.
 */
export function PoolDuelRow({ pair, index = 0, open, onToggle, extra }: { pair: PoolDuel; index?: number; open: boolean; onToggle(): void; extra?: ReactNode }) {
  const t = useT()
  const outcome = pairOutcome(pair.mine, pair.theirs)
  const label: Record<PairOutcome, string> = { win: t.ranked.poolWin, draw: t.ranked.poolDraw, loss: t.ranked.poolLoss }
  const fold = pair.words.length > 0
  return (
    <li className={`pool-duel${open ? ' pool-duel--open' : ''}`} style={{ '--i': index } as CSSProperties}>
      <button type="button" className={`pool-pair pool-pair--${outcome} pool-pair--fold`} aria-expanded={fold ? open : undefined} disabled={!fold} onClick={onToggle}>
        <Avatar choice={pair.avatar} size="sm" />
        <span className="pool-pair__name">
          <span className="pool-pair__who">
            <b>{pair.name}</b>
            <RivalPowers name={pair.name} powers={pair.powers} />
          </span>
          {extra}
        </span>
        <span className="pool-pair__score">
          {formatNumber(t, pair.mine)} – {formatNumber(t, pair.theirs)}
        </span>
        <span className="pool-pair__outcome">{label[outcome]}</span>
      </button>
      {open && fold ? (
        <div className="pool-duel__words">
          <p className="section-title">{t.ranked.poolTheirWords(pair.name)}</p>
          <PoolWords words={pair.words} />
        </div>
      ) : null}
    </li>
  )
}

/**
 * Plusieurs bilans d'un coup, à l'accueil : le rang bougé de bout en bout,
 * le compte des victoires, puis un duel par ligne, repliée sur ses mots.
 * Une seule carte, lue d'un geste, au lieu d'une pop-up
 * par file.
 */
function PoolDigest({ results }: { results: readonly PoolResult[] }) {
  const t = useT()
  const pairs = results.flatMap((result) => result.pairs).sort((a, b) => a.at - b.at)
  const latest = results.reduce((best, result) => (result.rating.games >= best.rating.games ? result : best), results[0]!)
  const tally = poolTally(pairs)
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="pool-board">
      <RankShift
        rating={{
          settled: true,
          voided: false,
          before: tally.before ?? latest.rating.rating,
          after: tally.after ?? latest.rating.rating,
          games: latest.rating.games,
          rank: latest.rating.masterRank,
        }}
        show
      />
      <p className="pool-tally">{t.ranked.poolTally(tally.wins, tally.draws, tally.losses)}</p>
      <ol className="pool-duels">
        {[...pairs].reverse().map((pair, index) => {
          const id = `${pair.player}:${pair.at}`
          return <PoolDuelRow key={id} pair={pair} index={index} open={open === id} onToggle={() => setOpen(open === id ? null : id)} />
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
 * À l'accueil, les bilans des grilles que d'autres ont jouées après moi : un
 * seul s'affiche en entier, plusieurs se rassemblent en une carte
 * (`PoolDigest`), toutes marquées lues d'un geste.
 */
export function PoolNewsPop({ results, onSeen, onClose, onHistory }: { results: readonly PoolResult[]; onSeen(pool: string): void; onClose(): void; onHistory?(): void }) {
  const t = useT()
  const shown = results.filter((result) => result.pairs.length > 0)
  const duels = shown.reduce((sum, result) => sum + result.pairs.length, 0)
  const close = () => {
    for (const result of results) onSeen(result.pool)
    onClose()
  }
  useBackDismiss(close)
  useEffect(() => sound.news(), [])
  if (shown.length === 0) return null
  return (
    <div className="offer-pop-layer" role="dialog" aria-modal="true" aria-labelledby="pool-news-title">
      <div className="offer-pop-scrim" onClick={close} />
      <div className={`offer-pop pool-news${duels > 1 ? ' pool-news--digest' : ''}`}>
        <p className="eyebrow">{t.ranked.eyebrow}</p>
        <h2 id="pool-news-title" className="offer-pop-title">
          {t.ranked.poolNewsTitle(duels)}
        </h2>
        <p className="note">{t.ranked.poolNewsLead(duels)}</p>
        {duels > 1 ? <PoolDigest results={shown} /> : <PoolBoard result={shown[0]!} />}
        <div className="offer-pop-actions">
          <button type="button" className="btn btn--blue" onClick={close}>
            {t.ranked.poolNewsOk}
          </button>
          {onHistory ? (
            <button
              type="button"
              className="btn btn--quiet"
              onClick={() => {
                close()
                onHistory()
              }}
            >
              {t.ranked.historyOpen}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
