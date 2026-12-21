import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { ScreenBoundary } from './ScreenBoundary'
import { createPortal } from 'react-dom'
import type { AvatarChoice } from '../domain/avatar'
import type { PeriodId } from '../domain/leaderboards'
import { useT } from '../i18n'
import {
  blockPlayer,
  fetchFriends,
  requestFriend,
  type BlockOutcome,
  type Friend,
  type FriendRequestOutcome,
} from '../lib/cloud'
import { Avatar } from './Avatar'
import { lazyScreen } from './lazyScreen'
import type { SpyRunActions } from './SpiedRun'
import type { SpyActions } from './SpyHistory'
import { useBackDismiss } from './useBackDismiss'
import { useFeature } from './features'

// Un outil de super modérateur : il n'a rien à faire dans le premier bundle.
export const SpyHistory = lazyScreen(() => import('./SpyHistory').then((module) => module.SpyHistory))
const SpiedRunView = lazyScreen(() => import('./SpiedRun').then((module) => module.SpiedRunView))

/**
 * The period of the best-run board a name stands on: its sheet offers the run
 * that put it there (`spyRun`). Null on every other list of names.
 */
export const SpyPeriodContext = createContext<PeriodId | null>(null)

// Une pub regardée vaut pour la session : rouvrir la même fiche ne la redemande pas.
const paidSpies = new Set<string>()
const spyKey = (name: string, period: PeriodId) => `${period}:${name.toLowerCase()}`

/** What that name already is to this player, and its id when a challenge needs one. */
export interface PlayerRelation {
  id: string
  relation: Friend['relation']
}

export interface PlayerActions {
  befriend(name: string): Promise<FriendRequestOutcome>
  block(name: string): Promise<BlockOutcome>
  /** Null when that name is nothing to this player, or without a server. */
  relation(name: string): Promise<PlayerRelation | null>
  /** Opens a new challenge with that friend ticked; absent where none can start. */
  challenge?(friendId: string): void
  /** Another player's history, for a super moderator (`spyHistory`); absent for everyone else. */
  spy?: SpyActions
  /** The run behind a best-run board's line, against a rewarded ad; absent where neither an ad nor Premium opens it. */
  spyRun?: SpyRunActions
  /** The accounts of this player's accepted friends, kept in a folded list of standings; empty without a server. */
  friendIds?(): Promise<ReadonlySet<string>>
}

async function relationOf(name: string): Promise<PlayerRelation | null> {
  const friends = await fetchFriends()
  const lower = name.toLowerCase()
  const found = friends?.find((friend) => friend.name.toLowerCase() === lower)
  return found ? { id: found.id, relation: found.relation } : null
}

async function friendIdsOf(): Promise<ReadonlySet<string>> {
  const friends = await fetchFriends()
  return new Set((friends ?? []).filter((friend) => friend.relation === 'friend').map((friend) => friend.id))
}

export const DEFAULT_PLAYER_ACTIONS: PlayerActions = { befriend: requestFriend, block: blockPlayer, relation: relationOf, friendIds: friendIdsOf }

/** The app adds the way to a challenge; the debug board swaps in stand-ins, never writing to the server. */
export const PlayerActionsContext = createContext<PlayerActions>(DEFAULT_PLAYER_ACTIONS)

interface PlayerNameProps {
  name: string
  avatar: AvatarChoice
  className?: string
  children: ReactNode
}

/** A name on a board or in standings: a tap opens what one can do about that player. */
export function PlayerName({ name, avatar, className, children }: PlayerNameProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const friends = useFeature('friends')
  const boardPeriod = useContext(SpyPeriodContext)
  const actions = useContext(PlayerActionsContext)
  const spyRun = boardPeriod !== null && actions.spyRun !== undefined
  // Without friends (a host that closes them) and no run to spy the sheet
  // would offer only what cannot be done.
  if (!friends && !spyRun) return <>{children}</>
  return (
    <>
      <button
        type="button"
        className={`player-link${className ? ` ${className}` : ''}`}
        aria-label={t.player.open(name)}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {/* Out of the list: an animated ancestor would pin the layer to itself instead of the window. */}
      {open && createPortal(<PlayerSheet name={name} avatar={avatar} friends={friends} period={spyRun ? boardPeriod : null} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

type Step = 'idle' | 'confirm-block' | 'busy' | { said: string }

interface PlayerSheetProps {
  name: string
  avatar: AvatarChoice
  /** The friends' part of the sheet: befriend, challenge, block. */
  friends: boolean
  /** The best-run board the name was tapped on, whose run the sheet offers; null for none. */
  period: PeriodId | null
  onClose(): void
}

type SpyRunStep = 'idle' | 'watching' | 'no-ad' | 'open'

function PlayerSheet({ name, avatar, friends, period, onClose }: PlayerSheetProps) {
  const t = useT()
  const actions = useContext(PlayerActionsContext)
  const [step, setStep] = useState<Step>('idle')
  const [spying, setSpying] = useState(false)
  const [spyRunStep, setSpyRunStep] = useState<SpyRunStep>('idle')
  const spyRun = period !== null ? actions.spyRun : undefined
  const paid = spyRun !== undefined && (spyRun.free || paidSpies.has(spyKey(name, period!)))
  // Asked on opening: a friend is offered a challenge, one who already asked is not asked again.
  const [relation, setRelation] = useState<PlayerRelation | null | 'loading'>(friends ? 'loading' : null)
  useEffect(() => {
    if (!friends) return
    let live = true
    actions.relation(name).then((found) => live && setRelation(found))
    return () => {
      live = false
    }
  }, [actions, name, friends])
  // Loading an ad takes seconds: started with the sheet, it is ready by the tap.
  useEffect(() => {
    if (spyRun && !paid) spyRun.prepareAd()
  }, [spyRun, paid])

  useBackDismiss(onClose)

  if (spying && actions.spy) {
    return (
      <ScreenBoundary>
        <SpyHistory player={name} name={name} actions={actions.spy} onClose={onClose} />
      </ScreenBoundary>
    )
  }
  if (spyRunStep === 'open' && spyRun) {
    return (
      <ScreenBoundary>
        <SpiedRunView player={name} period={period!} actions={spyRun} onClose={onClose} />
      </ScreenBoundary>
    )
  }

  const openSpiedRun = async () => {
    if (!spyRun || spyRunStep === 'watching') return
    if (paid) {
      setSpyRunStep('open')
      return
    }
    setSpyRunStep('watching')
    const result = await spyRun.showAd()
    if (result === 'rewarded') {
      paidSpies.add(spyKey(name, period!))
      setSpyRunStep('open')
    } else setSpyRunStep(result === 'unavailable' ? 'no-ad' : 'idle')
  }

  const befriend = async () => {
    setStep('busy')
    const outcome = await actions.befriend(name)
    setStep({ said: t.social.requests[outcome](name) })
  }
  const block = async () => {
    setStep('busy')
    const outcome = await actions.block(name)
    setStep({ said: t.player.blocked[outcome](name) })
  }

  return (
    <div className="offer-pop-layer" role="dialog" aria-modal="true" aria-labelledby="player-sheet-title">
      <div className="offer-pop-scrim" onClick={onClose} />
      <div className="offer-pop player-sheet">
        <Avatar choice={avatar} size="md" />
        <h2 id="player-sheet-title" className="offer-pop-title">
          {name}
        </h2>
        {step === 'confirm-block' ? (
          <>
            <p>{t.player.blockWarning(name)}</p>
            <div className="offer-pop-actions">
              <button type="button" className="btn btn--ghost" onClick={() => setStep('idle')}>
                {t.cancel}
              </button>
              <button type="button" className="btn btn--red" onClick={block}>
                {t.player.blockConfirm}
              </button>
            </div>
          </>
        ) : typeof step === 'object' ? (
          <>
            <p>{step.said}</p>
            <button type="button" className="btn btn--ghost btn--block" onClick={onClose}>
              {t.player.close}
            </button>
          </>
        ) : (
          <div className="stack">
            {!friends ? null : relation === 'loading' ? (
              <button type="button" className="btn btn--blue btn--block" disabled>
                {t.wait}
              </button>
            ) : relation?.relation === 'friend' ? (
              actions.challenge && (
                <button
                  type="button"
                  className="btn btn--blue btn--block"
                  onClick={() => {
                    onClose()
                    actions.challenge!(relation.id)
                  }}
                >
                  {t.player.challenge}
                </button>
              )
            ) : relation?.relation === 'outgoing' ? (
              // The request is already on its way: offering to send it again says nothing but « already ».
              <p>{t.player.requestSent}</p>
            ) : (
              <button
                type="button"
                className="btn btn--blue btn--block"
                disabled={step === 'busy'}
                onClick={befriend}
              >
                {step === 'busy' ? t.wait : relation?.relation === 'incoming' ? t.social.accept : t.player.befriend}
              </button>
            )}
            {spyRun && (
              <button
                type="button"
                className={`btn ${friends ? 'btn--ghost' : 'btn--blue'} btn--block player-spy-run`}
                disabled={spyRunStep === 'watching'}
                onClick={openSpiedRun}
              >
                <span>{spyRunStep === 'watching' ? t.wait : t.player.spyRun[period!]}</span>
                {!paid && spyRunStep !== 'watching' && <small className="player-spy-run-ad">{t.player.spyRunAd}</small>}
              </button>
            )}
            {spyRunStep === 'no-ad' && <p className="note note--warn">{t.player.spyRunNoAd}</p>}
            {actions.spy && (
              <button type="button" className="btn btn--ghost btn--block" onClick={() => setSpying(true)}>
                {t.player.spy}
              </button>
            )}
            {friends && (
              <button
                type="button"
                className="btn btn--quiet btn--muted"
                disabled={step === 'busy'}
                onClick={() => setStep('confirm-block')}
              >
                {t.player.block}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
