import { useEffect, useState, type CSSProperties } from 'react'
import { categoryText, formatNumber, useT } from '../i18n'
import { fetchChallengeBoard, type ChallengeBoardRow, type ChallengePreview } from '../lib/cloud'
import { sound } from '../lib/sound'
import { hoursLeft } from '../state/challenges'
import { Shape } from './bauhaus'
import { ChallengePodium, PODIUM_ROWS } from './ChallengePodium'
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
  /**
   * A challenge of the player's own on the same categories, played at once,
   * when this one is full or over; absent without an account to open it with.
   */
  onOwn?(): void
  /** For a player without a named account, who may have one elsewhere. */
  onSignIn?(): void
  /** The debug board's standings, read from no server. */
  board?: readonly ChallengeBoardRow[]
}

/**
 * What an open challenge's link opens to (0133), before anything else: who
 * challenges, the score to beat, and the way in. Shown to anyone, a guest
 * without an account included — they play first, and sign in to post it.
 */
export function ChallengeInvite({ preview, locale, busy, message, onAccept, onLater, onOwn, onSignIn, board: given }: ChallengeInviteProps) {
  const t = useT()
  useBackDismiss(onLater)
  useEffect(() => sound.pop(), [])
  const [board, setBoard] = useState<readonly ChallengeBoardRow[] | null>(given ?? null)
  useEffect(() => {
    if (given || preview.played === 0) return
    let live = true
    fetchChallengeBoard(preview.code).then((rows) => live && setBoard(rows))
    return () => {
      live = false
    }
  }, [given, preview.code, preview.played])
  const owner = preview.ownerName && preview.ownerName !== 'Anonyme' ? preview.ownerName : null
  const target = preview.ownerScore ?? preview.bestScore
  const full = !preview.finished && preview.players >= preview.capacity
  const closed = preview.finished || full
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
      <div className={`offer-pop challenge-notice challenge-invite${closed ? '' : ' challenge-invite--board'}`}>
        <span className="offer-pop-art" aria-hidden="true">
          <span className="offer-pop-shape offer-pop-shape--circle">
            <Shape kind="triangle" tint="red" />
          </span>
        </span>
        <h2 id="challenge-invite-title" className="offer-pop-title">
          {owner ? t.openChallenge.inviteTitle(owner) : t.openChallenge.inviteTitleAnonymous}
        </h2>
        {preview.name && <p className="challenge-invite-name">{preview.name}</p>}
        {closed ? (
          <>
            <p className="note note--warn">{full ? t.openChallenge.joins.full : t.openChallenge.joins.finished}</p>
            {onOwn && <p className="challenge-invite-own">{t.openChallenge.ownLead}</p>}
          </>
        ) : (
          <>
            <ChallengePodium
              eyebrow={t.openChallenge.seats(preview.players, hoursLeft(preview.expiresAt))}
              title={
                // Once the standings are read, the line names who leads them, as the board does:
                // the owner's score alone would sit under a higher one.
                board?.[0] && board[1]?.score === board[0].score
                  ? t.openChallenge.lobby.tied(formatNumber(t, board[0].score))
                  : board?.[0]
                  ? t.openChallenge.lobby.leads(board[0].name ?? t.openChallenge.anonymous, formatNumber(t, board[0].score))
                  : target !== null
                    ? t.openChallenge.toBeat(formatNumber(t, shown))
                    : t.openChallenge.first
              }
              rows={(board ?? []).slice(0, PODIUM_ROWS).map((row) => ({
                key: `${row.rank}-${row.name ?? ''}`,
                rank: row.rank,
                name: row.name ?? t.openChallenge.anonymous,
                score: row.score,
              }))}
              more={Math.max(0, (board?.length ?? 0) - PODIUM_ROWS)}
            />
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
            {closed ? t.openChallenge.close : t.openChallenge.later}
          </button>
          {closed && onOwn && (
            <button type="button" className="btn btn--blue" data-track="challenge-invite-own" disabled={busy} onClick={onOwn}>
              {busy ? t.wait : t.openChallenge.own}
            </button>
          )}
          {!closed && (
            <button type="button" className="btn btn--blue" data-track="challenge-invite-accept" disabled={busy} onClick={onAccept}>
              {busy ? t.wait : t.openChallenge.accept}
            </button>
          )}
        </div>
        {onSignIn && (
          <button type="button" className="btn btn--quiet btn--block" data-track="challenge-invite-sign-in" disabled={busy} onClick={onSignIn}>
            {t.home.haveAccount}
          </button>
        )}
      </div>
    </div>
  )
}
