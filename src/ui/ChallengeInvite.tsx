import { useEffect, type CSSProperties } from 'react'
import { categoryText, formatNumber, useT } from '../i18n'
import type { ChallengePreview } from '../lib/cloud'
import { sound } from '../lib/sound'
import { hoursLeft } from '../state/challenges'
import { Shape } from './bauhaus'
import { useBackDismiss } from './useBackDismiss'
import { useCountUp } from './useCountUp'

interface ChallengeInviteProps {
  preview: ChallengePreview
  /** The interface's language: a challenge in another is played in its own. */
  locale: string
  busy: boolean
  /** Why taking the seat failed, when it did. */
  message: string | null
  onAccept(): void
  onLater(): void
}

/**
 * What an open challenge's link opens to (0133), before anything else: who
 * challenges, the score to beat, and the way in. Shown to anyone, a guest
 * without an account included — they play first, and sign in to post it.
 */
export function ChallengeInvite({ preview, locale, busy, message, onAccept, onLater }: ChallengeInviteProps) {
  const t = useT()
  useBackDismiss(onLater)
  useEffect(() => sound.pop(), [])
  const owner = preview.ownerName && preview.ownerName !== 'Anonyme' ? preview.ownerName : null
  const target = preview.ownerScore ?? preview.bestScore
  // The score to beat climbs into place, as a run's score does on its recap.
  const shown = useCountUp(target ?? 0, 900, 0, 250)
  let language: string | null = null
  if (preview.lang !== locale) {
    try {
      language = new Intl.DisplayNames([locale], { type: 'language' }).of(preview.lang) ?? preview.lang
    } catch {
      language = preview.lang
    }
  }
  return (
    <div className="offer-pop-layer" role="dialog" aria-modal="true" aria-labelledby="challenge-invite-title">
      <div className="offer-pop-scrim" onClick={onLater} />
      <div className="offer-pop challenge-notice challenge-invite">
        <span className="offer-pop-art" aria-hidden="true">
          <span className="offer-pop-shape offer-pop-shape--circle">
            <Shape kind="triangle" tint="red" />
          </span>
        </span>
        <h2 id="challenge-invite-title" className="offer-pop-title">
          {owner ? t.openChallenge.inviteTitle(owner) : t.openChallenge.inviteTitleAnonymous}
        </h2>
        {preview.name && <p className="challenge-invite-name">{preview.name}</p>}
        {preview.finished ? (
          <p className="note note--warn">{t.openChallenge.joins.finished}</p>
        ) : (
          <>
            <p className="challenge-invite-score">
              {target !== null ? t.openChallenge.toBeat(formatNumber(t, shown)) : t.openChallenge.first}
            </p>
            <p className="note">{t.openChallenge.seats(preview.played, hoursLeft(preview.expiresAt))}</p>
          </>
        )}
        <p className="challenge-lineup">
          {preview.categoryIds.map((id, index) => (
            <span key={id} className="tag tag--plain" style={{ '--i': index } as CSSProperties}>
              {categoryText(t, id).label}
            </span>
          ))}
        </p>
        {language && <p className="note">{t.openChallenge.language(language)}</p>}
        {message && <p className="note note--warn">{message}</p>}
        <div className="offer-pop-actions">
          <button type="button" className="btn btn--ghost" onClick={onLater}>
            {preview.finished ? t.openChallenge.close : t.openChallenge.later}
          </button>
          {!preview.finished && (
            <button type="button" className="btn btn--blue" data-track="challenge-invite-accept" disabled={busy} onClick={onAccept}>
              {busy ? t.wait : t.openChallenge.accept}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
