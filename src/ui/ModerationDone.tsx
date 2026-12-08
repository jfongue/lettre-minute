import { useEffect } from 'react'
import { MODERATION_MIN_QUEUE, MODERATION_SESSION_SIZE } from '../domain/moderation'
import { useT } from '../i18n'
import type { ModerationRewards } from '../lib/cloud'
import { sound } from '../lib/sound'
import { Burst, Figure } from './bauhaus'
import { useCountUp, useTween } from './useCountUp'
import { VerdictMark } from './VerdictMark'

export interface ChainTally {
  correct: number
  unsure: number
  incorrect: number
  special: number
  entered: number
}

interface ModerationDoneProps {
  /** Sessions played back to back, this one included. */
  sessions: number
  /** Every session of the chain added up. */
  tally: ChainTally
  /** XP collected over the chain before the last claim, then after it. */
  xpBefore: number
  xpAfter: number
  /** What waits to be collected; null when the server did not answer. */
  pending: ModerationRewards | null | 'loading'
  claiming: boolean
  /** The words waiting for the next session; null when the server did not answer. */
  next: number | null | 'loading'
  onClaim(): void
  onMore(): void
  onFinish(): void
}

/**
 * The end of a moderation session, and the door to the next one. The XP
 * shown is only what the verdicts already paid and the moderator collected,
 * added up over the sessions played in a row; what waits for its verdict, and
 * the daily cap, are said plainly beside it, so a chain is never sold on XP it
 * will not bring.
 */
export function ModerationDone({
  sessions,
  tally,
  xpBefore,
  xpAfter,
  pending,
  claiming,
  next,
  onClaim,
  onMore,
  onFinish,
}: ModerationDoneProps) {
  const t = useT()
  const s = t.moderation.screen
  const c = s.chain
  const judged = tally.correct + tally.unsure + tally.incorrect + tally.special
  const xp = useCountUp(xpAfter, 1000, xpBefore, 200)
  const waiting = pending !== 'loading' && pending !== null && pending.settled > 0 ? pending : null
  const day = pending !== 'loading' && pending !== null ? pending.day : undefined
  const capped = day !== undefined && day.paidToday >= day.cap
  const fill = useTween(day ? Math.min(1, day.paidToday / Math.max(1, day.cap)) : 0, 900, 0, 400)
  const more = typeof next === 'number' && next >= MODERATION_MIN_QUEUE ? Math.min(MODERATION_SESSION_SIZE, next) : 0

  useEffect(() => {
    if (xpAfter > xpBefore) sound.xp(1, 0.2)
  }, [xpBefore, xpAfter])

  return (
    <div className="sheet moderation cascade">
      <div className="moderation-done">
        <span className="moderation-done-art" aria-hidden="true">
          <VerdictMark verdict="correct" />
          <Burst />
        </span>
        <h1 className="section-title">{sessions > 1 ? c.streak(sessions) : s.done}</h1>
        {sessions > 1 && (
          <p className="chain-dots" aria-hidden="true">
            {Array.from({ length: sessions }, (_, at) => (
              <span key={at} className={at === sessions - 1 ? 'is-new' : ''} />
            ))}
          </p>
        )}
        <p>{s.judged(judged)}</p>
        {tally.entered > 0 && <p className="moderation-entered">{s.entered(tally.entered)}</p>}
      </div>

      {xpAfter > 0 && (
        <div className="chain-xp" role="status">
          <p className="chain-xp-value">
            {xpAfter > xpBefore && <Burst key={xpAfter} />}+{xp}
            <small> XP</small>
          </p>
          {sessions > 1 && <p className="chain-xp-session">{c.collected}</p>}
        </div>
      )}

      {waiting && (
        <button type="button" className="modspace-claim" onClick={onClaim} disabled={claiming}>
          <span className="modspace-claim-xp">{t.moderation.claim.button(waiting.xp)}</span>
          <span className="modspace-claim-count">{t.moderation.claim.pending(waiting.settled)}</span>
        </button>
      )}

      {day && (day.waiting > 0 || day.paidToday > 0) && (
        <div className={`chain-day${capped ? ' chain-day--capped' : ''}`}>
          <p className="chain-day-label">
            <span>{c.today}</span>
            <span>{c.todayCount(Math.min(day.paidToday, day.cap), day.cap)}</span>
          </p>
          <span className="chain-day-bar" aria-hidden="true">
            <span style={{ transform: `scaleX(${fill})` }} />
          </span>
          {capped ? (
            <p className="note">{c.capped}</p>
          ) : (
            day.waiting > 0 && <p className="note">{c.waiting(day.waiting)}</p>
          )}
        </div>
      )}

      <div className="figures">
        <Figure tint="green" value={tally.correct} label={s.gestures.correct} />
        <Figure tint="yellow" value={tally.unsure} label={s.gestures.unsure} />
        <Figure tint="red" value={tally.incorrect} label={s.gestures.incorrect} />
        <Figure tint="blue" value={tally.special} label={s.gestures.special} />
      </div>

      {more > 0 ? (
        <button type="button" className="btn btn--block chain-more" onClick={onMore}>
          {c.more(more)}
        </button>
      ) : next === 'loading' ? (
        <p className="chain-idle" aria-busy="true">
          …
        </p>
      ) : (
        next !== null && <p className="chain-idle">{t.moderation.space.idleTitle}</p>
      )}
      <button type="button" className="btn btn--block btn--ghost" onClick={onFinish}>
        {s.finish}
      </button>
    </div>
  )
}
