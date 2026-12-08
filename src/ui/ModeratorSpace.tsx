import { useEffect, type CSSProperties } from 'react'
import { MODERATION_MIN_QUEUE, MODERATION_SESSION_SIZE } from '../domain/moderation'
import { categoryText, useT } from '../i18n'
import type { ModerationImpact, ModerationRewards, ModerationStatus } from '../lib/cloud'
import { sound } from '../lib/sound'
import { Burst, Figure } from './bauhaus'
import { CategoryIcon } from './CategoryIcon'
import { categoryMotif } from './motifs'
import { useCountUp, useTween } from './useCountUp'
import { VerdictMark } from './VerdictMark'

interface ModeratorSpaceProps {
  status: ModerationStatus
  /** What settled since the last visit, already added to the profile (0141). */
  rewards?: ModerationRewards | null
  /** What their votes changed (0143); null until the server answers. */
  impact?: ModerationImpact | null
  onModerate(): void
  onProfiles?(): void
}

/**
 * The moderator's space, at the head of « Mes demandes »: who they are, what
 * came back since their last visit, the session to launch, what their votes
 * changed, and the rules folded away. The call to judge is the one thing the
 * eye lands on; the rest rewards the work done, never its pace.
 */
export function ModeratorSpace({ status, rewards = null, impact = null, onModerate, onProfiles }: ModeratorSpaceProps) {
  const t = useT()
  const s = t.moderation.space
  const ready = status.queue >= MODERATION_MIN_QUEUE
  const size = Math.min(MODERATION_SESSION_SIZE, status.queue)
  const gained = rewards !== null && rewards.settled > 0 ? rewards : null
  const xp = useCountUp(gained?.xp ?? 0, 900, 0, 350)
  const score = useTween(status.score ?? 0, 1100, 0, 250)

  useEffect(() => {
    if (gained && gained.xp > 0) sound.xp(0.9, 0.35)
  }, [gained])

  return (
    <section className={`modspace${status.super ? ' modspace--super' : ''}`} aria-labelledby="modspace-title">
      <header className="modspace-head">
        <span className="modspace-badge" aria-hidden="true">
          <VerdictMark verdict="correct" />
        </span>
        <div className="modspace-who">
          <h2 id="modspace-title" className="modspace-title">
            {status.super ? t.moderation.superTitle : s.title}
          </h2>
          <p className="modspace-sub">{s.judged(status.judged)}</p>
        </div>
      </header>

      {gained && (
        <div className="modspace-reward" role="status">
          <span className="modspace-reward-xp">
            {gained.xp > 0 && <Burst />}+{xp}
            <small> XP</small>
          </span>
          <p className="modspace-reward-text">{s.reward(gained.agreed, gained.settled)}</p>
        </div>
      )}

      <div className={`modspace-cta${ready ? '' : ' modspace-cta--idle'}`}>
        {ready ? (
          <>
            <p className="modspace-queue">
              <span className="modspace-queue-count">{status.queue}</span>
              <span>{s.waiting(status.queue)}</span>
            </p>
            <button type="button" className="btn btn--block modspace-go" onClick={onModerate}>
              {s.go(size)}
            </button>
          </>
        ) : (
          <>
            <p className="modspace-queue-idle">{s.idleTitle}</p>
            <p className="modspace-queue-lead">{s.idleLead}</p>
          </>
        )}
      </div>

      {status.super && status.profiles > 0 && onProfiles && (
        <button type="button" className="btn btn--block btn--ghost" onClick={onProfiles}>
          {t.moderation.profiles.open(status.profiles)}
        </button>
      )}

      {impact !== null && (
        <div className="figures figures--three modspace-figures">
          <Figure tint="green" value={impact.entered} label={s.entered} />
          <Figure tint="red" value={impact.blocked} label={s.blocked} />
          <Figure tint="ink" value={impact.confirmed} label={s.confirmed} />
        </div>
      )}

      {impact?.best && (
        <p className="modspace-best">
          <CategoryIcon
            categoryId={impact.best.categoryId}
            tint={categoryMotif(impact.best.categoryId).tint}
            className="modspace-best-icon"
          />
          <span>{t.moderation.impact.played(impact.best.display, categoryText(t, impact.best.categoryId).label, impact.best.plays)}</span>
        </p>
      )}

      <div className="modspace-score">
        <div className="modspace-score-head">
          <span className="section-title">{s.scoreLabel}</span>
          {status.score !== null && <span className="modspace-score-value">{Math.round(score)}/100</span>}
        </div>
        {status.score === null ? (
          <p className="note">{t.moderation.scoreSoon}</p>
        ) : (
          <>
            <div className="progress" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={status.score}>
              <span style={{ '--ratio': score / 100 } as CSSProperties} />
            </div>
            <p className="note">{t.moderation.scoreLead}</p>
          </>
        )}
      </div>

      <details className="modspace-rules">
        <summary>{s.rules}</summary>
        <p className="note">{status.super ? t.moderation.superLead : t.moderation.lead}</p>
        <p className="note">{t.moderation.rewards.lead}</p>
      </details>
    </section>
  )
}
