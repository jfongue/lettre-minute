import { useEffect } from 'react'
import { MODERATION_MIN_QUEUE, MODERATION_SESSION_SIZE } from '../domain/moderation'
import { useT } from '../i18n'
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
        <h2 id="modspace-title" className="modspace-title">
          {status.super ? t.moderation.superTitle : s.title}
        </h2>
        <p className="modspace-score">
          <span className="modspace-score-value">{status.score === null ? '–' : Math.round(score)}</span>
          <span className="modspace-score-label">{s.scoreLabel}</span>
        </p>
      </header>

      {gained && (
        <div className="modspace-reward" role="status">
          <span className="modspace-reward-xp">
            {gained.xp > 0 && <Burst />}+{xp}
            <small> XP</small>
          </span>
          <span className="modspace-reward-ratio">{s.reward(gained.agreed, gained.settled)}</span>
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
          <p className="modspace-queue-idle">{s.idleTitle}</p>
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
          <strong>{impact.best.display}</strong>
          <span className="modspace-best-plays">{t.moderation.impact.played(impact.best.plays)}</span>
        </p>
      )}

      <details className="modspace-rules">
        <summary>{s.rules}</summary>
        <p className="note">{status.super ? t.moderation.superLead : t.moderation.lead}</p>
        <p className="note">{t.moderation.rewards.lead}</p>
        <p className="note">{status.score === null ? t.moderation.scoreSoon : t.moderation.scoreLead}</p>
      </details>
    </section>
  )
}
