import { useEffect, useState, type ReactNode } from 'react'
import { CHALLENGE_MAX_PLAYERS } from '../domain/challenge'
import { useT } from '../i18n'
import { inviteToChallenge, type ChallengeDetail } from '../lib/cloud'
import { installedApps, sendToApp, shareText } from '../lib/native'
import { sound } from '../lib/sound'
import { host } from '../platform'
import { useFeature } from './features'
import { FriendPicker } from './FriendPicker'
import { challengeMessage, copyText, shareChallengeLink, type ChallengeMessage } from './share'
import { availableTargets, SHARE_PACKAGES, shareRoute, type ShareTargetId } from './shareTargets'
import { useBackDismiss } from './useBackDismiss'

interface ChallengeShareProps {
  detail: ChallengeDetail
  /** Opened on a challenge just made: it says so, and offers its lobby or the run. */
  fresh?: boolean
  onClose(): void
  onPlay?(): void
  /** Friends were invited: the caller reads the challenge again. */
  onChanged?(): void
  /** The debug board's stand-in for the server. */
  message?: ChallengeMessage
}

/**
 * Everything that brings a player into a challenge, on one sheet: its link to
 * copy, the messaging apps it goes straight to, a QR code for whoever sits
 * nearby, the player's friends, and the share sheet for the rest. A portal
 * that keeps its players on its page gets its own link to copy and the
 * friends alone.
 */
export function ChallengeShare({ detail, fresh = false, onClose, onPlay, onChanged, message: given }: ChallengeShareProps) {
  const t = useT()
  const friendsOpen = useFeature('friends')
  const portal = host.challengeLinks !== undefined
  // A host that keeps its players on its page has no link to ask for: friends alone.
  const linksOff = host.challengeLinksOff === true
  const [message, setMessage] = useState<ChallengeMessage | 'loading' | 'closed' | 'failed' | 'none'>(given ?? (linksOff ? 'none' : 'loading'))
  const [installed, setInstalled] = useState<ReadonlySet<string> | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [qr, setQr] = useState(false)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  useBackDismiss(onClose)

  useEffect(() => {
    if (given || linksOff) return
    let live = true
    challengeMessage(t, detail).then((next) => live && setMessage(next))
    return () => {
      live = false
    }
    // The link is asked once per opening: a poll of the board must not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.id])

  useEffect(() => {
    let live = true
    installedApps(SHARE_PACKAGES).then((found) => live && setInstalled(found))
    return () => {
      live = false
    }
  }, [])

  const ready = typeof message === 'object' ? message : null
  const link = ready?.link ?? null
  const played = detail.players.some((player) => player.me && player.playedAt !== null)
  const seats = CHALLENGE_MAX_PLAYERS - detail.players.length
  const canInvite = friendsOpen && detail.owned && seats > 0
  const targets = portal || !ready ? [] : availableTargets(installed)

  const sendTo = async (id: ShareTargetId) => {
    if (!ready || !link) return
    const target = targets.find((one) => one.id === id)
    const route = target && shareRoute(target, installed, ready.text, link)
    if (!route) return
    if (route.kind === 'web') {
      window.open(route.url, '_blank', 'noopener')
      return
    }
    // An app that refused the text: the phone's own sheet still reaches it.
    if (!(await sendToApp(route.pkg, ready.text))) await shareText(ready.text)
  }

  const copy = async () => {
    if (!link) return
    const feedback = await copyText(link)
    if (feedback === 'copied') sound.sent()
    setNote(feedback === 'copied' ? t.openChallenge.copied : t.openChallenge.shareFailed)
  }

  const more = async () => {
    setBusy(true)
    const feedback = await shareChallengeLink(t, detail, played)
    setBusy(false)
    setNote(feedback === 'copied' ? t.openChallenge.copied : feedback === 'failed' ? t.openChallenge.shareFailed : null)
  }

  if (qr && link) return <ChallengeQr link={link} onClose={() => setQr(false)} />

  return (
    <div className="challenge-share-layer" role="dialog" aria-modal="true" aria-labelledby="challenge-share-title">
      <div className="challenge-share-scrim" onClick={onClose} />
      <div className="challenge-share">
        <div className="stack challenge-share-head">
          {fresh && <p className="eyebrow challenge-share-ready">{t.openChallenge.sheet.ready}</p>}
          <h2 id="challenge-share-title" className="challenge-share-title">
            {fresh ? t.openChallenge.sheet.title : t.openChallenge.sheet.invite}
          </h2>
        </div>

        {message === 'loading' && <p className="note" role="status">{t.loading}</p>}
        {message === 'closed' && <p className="note note--warn">{t.openChallenge.joins.finished}</p>}
        {message === 'failed' && <p className="note note--warn">{t.openChallenge.shareFailed}</p>}

        {link && (
          <div className="challenge-share-link">
            <LinkGlyph />
            <span className="challenge-share-url" aria-label={t.openChallenge.sheet.link}>
              {link.replace(/^https?:\/\//, '')}
            </span>
            <button type="button" className="btn challenge-share-copy" onClick={copy}>
              {t.openChallenge.sheet.copy}
            </button>
          </div>
        )}
        {note && (
          <p className="note" role="status">
            {note}
          </p>
        )}

        {(ready || canInvite) && (
          <div className="challenge-share-targets">
            {targets.map((target) => (
              <Target key={target.id} id={target.id} label={t.openChallenge.sheet.apps[target.id]} onClick={() => void sendTo(target.id)} />
            ))}
            {link && !portal && <Target id="qr" label={t.openChallenge.sheet.qr} onClick={() => setQr(true)} />}
            {canInvite && <Target id="friends" label={t.openChallenge.sheet.friends} onClick={() => setPicking(true)} />}
            {ready && !portal && <Target id="more" label={busy ? t.openChallenge.sharing : t.openChallenge.sheet.more} onClick={() => void more()} />}
          </div>
        )}

        {fresh && (
          <div className="challenge-share-actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              {t.openChallenge.sheet.lobby}
            </button>
            {onPlay && (
              <button type="button" className="btn btn--play" onClick={onPlay}>
                {t.openChallenge.sheet.play}
              </button>
            )}
          </div>
        )}
      </div>

      {picking && (
        <InvitePicker
          detail={detail}
          seats={seats}
          onClose={() => setPicking(false)}
          onSent={() => {
            setPicking(false)
            onChanged?.()
          }}
        />
      )}
    </div>
  )
}

function InvitePicker({ detail, seats, onClose, onSent }: { detail: ChallengeDetail; seats: number; onClose(): void; onSent(): void }) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  return (
    <FriendPicker
      title={t.challenge.inviteTitle}
      exclude={detail.players.map((player) => player.playerId)}
      max={seats}
      busy={busy}
      message={message}
      confirmLabel={t.challenge.inviteSend}
      onClose={onClose}
      onConfirm={async (ids) => {
        setBusy(true)
        const outcome = await inviteToChallenge(detail.id, ids)
        setBusy(false)
        setMessage(t.challenge.invites[outcome])
        if (outcome === 'sent') {
          sound.sent()
          onSent()
        }
      }}
    />
  )
}

type TargetId = ShareTargetId | 'qr' | 'friends' | 'more'

function Target({ id, label, onClick }: { id: TargetId; label: string; onClick(): void }) {
  return (
    <button type="button" className={`challenge-target challenge-target--${id}`} onClick={onClick}>
      <span className="challenge-target-mark" aria-hidden="true">
        {GLYPHS[id]}
      </span>
      <span className="challenge-target-label">{label}</span>
    </button>
  )
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/** Plain strokes in the game's own hand, not the apps' logos: their colours say which is which. */
const GLYPHS: Record<TargetId, ReactNode> = {
  whatsapp: (
    <svg viewBox="0 0 24 24" {...stroke}>
      <path d="M4 20l1.3-4A8 8 0 1 1 12 20a8 8 0 0 1-4-1z" />
    </svg>
  ),
  messenger: (
    <svg viewBox="0 0 24 24" {...stroke}>
      <path d="M12 3C7 3 3 6.7 3 11.3c0 2.6 1.3 4.9 3.3 6.4V21l3-1.7c.9.3 1.8.4 2.7.4 5 0 9-3.7 9-8.4S17 3 12 3z" />
      <path d="M7 13l3.3-3.4 2.4 2.2L17 9.5" />
    </svg>
  ),
  sms: (
    <svg viewBox="0 0 24 24" {...stroke}>
      <rect x="3" y="5" width="18" height="13" rx="2" />
      <path d="M8 18l-2 3M7 10h10M7 13h6" />
    </svg>
  ),
  telegram: (
    <svg viewBox="0 0 24 24" {...stroke}>
      <path d="M21 4L3 11l6 2 2 6 3-4 5 3z" />
      <path d="M9 13l8-6" />
    </svg>
  ),
  discord: (
    <svg viewBox="0 0 24 24" {...stroke}>
      <path d="M7 7c3-1.3 7-1.3 10 0l2 9c-2 1.6-4 2.3-5 2.5l-1-2h-2l-1 2c-1-.2-3-.9-5-2.5z" />
      <circle cx="9.5" cy="12.5" r="1" />
      <circle cx="14.5" cy="12.5" r="1" />
    </svg>
  ),
  qr: (
    <svg viewBox="0 0 24 24" {...stroke} strokeLinecap="square" strokeLinejoin="miter">
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <path d="M14 14h3v3h-3zM20 14v7h-3" />
    </svg>
  ),
  friends: (
    <svg viewBox="0 0 24 24" {...stroke}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M19 8v6M16 11h6" />
    </svg>
  ),
  more: (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  ),
}

function LinkGlyph() {
  return (
    <svg className="challenge-share-glyph" viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  )
}

/** The link as a QR code, full screen, for a friend's camera: the encoder loads only now. */
export function ChallengeQr({ link, onClose }: { link: string; onClose(): void }) {
  const t = useT()
  const [modules, setModules] = useState<{ size: number; path: string } | null>(null)
  useBackDismiss(onClose)

  useEffect(() => {
    let live = true
    import('qrcode-generator').then(({ default: qrcode }) => {
      const code = qrcode(0, 'M')
      code.addData(link)
      code.make()
      const size = code.getModuleCount()
      let path = ''
      for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) if (code.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`
      if (live) setModules({ size, path })
    })
    return () => {
      live = false
    }
  }, [link])

  return (
    <div className="challenge-qr" role="dialog" aria-modal="true" aria-labelledby="challenge-qr-title">
      <button type="button" className="challenge-qr-close" onClick={onClose} aria-label={t.openChallenge.sheet.close}>
        <svg viewBox="0 0 24 24" {...stroke} aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <h2 id="challenge-qr-title" className="challenge-qr-title">
        {t.openChallenge.sheet.qrTitle}
      </h2>
      <div className="challenge-qr-code">
        {modules ? (
          <svg viewBox={`-2 -2 ${modules.size + 4} ${modules.size + 4}`} shapeRendering="crispEdges" role="img" aria-label={t.openChallenge.sheet.link}>
            <path d={modules.path} fill="#151515" />
          </svg>
        ) : (
          <p className="note" role="status">
            {t.loading}
          </p>
        )}
      </div>
      {/* Breaks only between the address's parts, never inside the code. */}
      <p className="challenge-qr-link">
        {link
          .replace(/^https?:\/\//, '')
          .split(/(?<=\/)|(?=\?)/)
          .map((part, index) => (
            <span key={index}>
              {index > 0 && <wbr />}
              {part}
            </span>
          ))}
      </p>
    </div>
  )
}
