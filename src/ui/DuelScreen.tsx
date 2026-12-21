import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { MAX_TABLE, useDuelTable, type Candidate, type DuelExit, type DuelMode, type DuelPayout, type DuelTable, type Seat } from '../state/duel'
import { duelPowerOpen, voteCounts, winners, DUEL_CATEGORIES, DUEL_VOTE_SECONDS, DUEL_VOTES_EACH, type DuelWord, type RecapAnswer, type RecapRound, type WordMark } from '../domain/duel'
import { achievementIcon, achievementReward, newlyEarnedAchievements } from '../domain/achievements'
import { inGround, type AvatarChoice } from '../domain/avatar'
import { levelFor, levelProgress, type Profile } from '../domain/progression'
import { categoryText, formatNumber, useT } from '../i18n'
import { botMatchAfter, overdue } from '../domain/ranked'
import { clockOf, estimateText } from './rankedText'
import type { DuelQueue } from '../state/duelQueue'
import { LeagueChip, LeagueMark } from './League'
import { capitalized } from '../domain/text'
import { armSound, sound, tierSound } from '../lib/sound'
import { host } from '../platform'
import { Avatar } from './Avatar'
import { useFeature } from './features'
import { Burst, LetterMark, Shape, TierTag } from './bauhaus'
import { CategoryIcon } from './CategoryIcon'
import { achievementText } from './achievementText'
import { categoryMotif, motifAt, onTint, type Motif, type Tint } from './motifs'
import { PowerBadge } from './PowerIcon'
import type { PowerId } from '../domain/powers'
import { RankShift } from './RankShift'
import { RunScreen } from './RunScreen'
import { reducedMotion, useTween } from './useCountUp'
import { useLongPress } from './useLongPress'
import { DuelTutorial } from './DuelTutorial'
import { loadAccount, loadAvatar, loadDuelRulesSeen, saveDuelRulesSeen } from '../state/storage'
// Le duel ne charge ses styles qu'avec son écran : l'accueil n'en paie rien.
import '../duel.css'
import '../ranked.css'

/**
 * L'écran du duel synchro : le salon et ses pouvoirs, le vote des catégories,
 * le compte à rebours, la partie — l'écran de la partie seule, avec la course
 * des scores des autres —, l'attente des derniers, puis le récapitulatif couple
 * par couple et le podium. Il reprend les écrans et les classes du mode solo —
 * `.stage`, `.sheet`, `.run`, `.dealt`, `.countdown-beat` — et n'ajoute que ce
 * que le multijoueur demande.
 */

const BEAT_MOTIFS: Record<number, Motif> = {
  3: { kind: 'circle', tint: 'red' },
  2: { kind: 'square', tint: 'blue' },
  1: { kind: 'arch', tint: 'yellow' },
}

/** La couleur de chaque place, au salon comme au récapitulatif : la table se lit d'un coup d'œil. */
const SEAT_TINTS: readonly Tint[] = ['yellow', 'blue', 'red', 'green']
const seatTint = (index: number): Tint => SEAT_TINTS[index % SEAT_TINTS.length]!
const seatStyle = (index: number): CSSProperties => ({ '--seat': `var(--${seatTint(index)})`, '--seat-ink': `var(--${onTint(seatTint(index))})` }) as CSSProperties

const nameOf = (seat: Seat | Candidate | undefined, you: string, mine = false): string => (mine || !seat ? you : seat.name)

/* ------------------------------------------------------------- le salon - */

/**
 * Le salon, en un écran : les places de la table, chacune de sa couleur, les
 * pouvoirs que j'emporte, les joueurs qu'on peut y inviter, l'ouverture au
 * public et le bouton « prêt ». L'hôte retire quelqu'un par un appui long sur
 * sa place, jamais d'une touche : un geste qui renvoie un ami chez lui ne se
 * fait pas par mégarde.
 */
export function Lobby({
  table,
  onRules,
  onSignIn,
  friendWaits = false,
}: {
  table: DuelTable
  onRules(): void
  /** Un joueur sans compte nommé, à la table locale : la connexion lui ouvre les vrais joueurs. */
  onSignIn?(): void
  /** Il venait rejoindre la table d'un ami : le salon dit que ce n'est pas celle-ci, et comment y aller. */
  friendWaits?: boolean
}) {
  const t = useT()
  const me = table.seats[table.myIndex]
  const locked = !!me?.ready
  const [kicking, setKicking] = useState<Seat | null>(null)
  const seated = table.seats.filter((seat) => !seat.pending).length
  const left = table.leavers.map((id) => id.charAt(0).toUpperCase() + id.slice(1))
  const press = useLongPress<Seat>((seat) => {
    if (!table.host || locked || seat.id === me?.id) return
    sound.pop()
    setKicking(seat)
  })

  // Une place qui se déclare prête s'entend, chacune sur sa note.
  const readyCount = table.seats.filter((seat) => seat.ready).length
  const heard = useRef(readyCount)
  useEffect(() => {
    if (readyCount > heard.current) sound.tile('marimba', 2 + readyCount)
    heard.current = readyCount
  }, [readyCount])

  // Une revanche, ce sont les mêmes joueurs : ni place libre, ni personne à ajouter.
  const sameTable = table.rematchOpen || table.kept
  const full = table.seats.length >= MAX_TABLE || sameTable
  // Huit places vides ne tiendraient pas dans le cadre du portail : une seule
  // dit qu'il en reste.
  const slots: readonly (Seat | null)[] = full ? table.seats : [...table.seats, null]

  return (
    <main className="stage stage--duel">
      <Cut table={table} />
      <div className="sheet duel-lobby">
        <div className="duel-lobby__table">
          <header className="duel-head">
            <div className="duel-head__top">
              {!locked && (table.mode === 'online' || table.rematchOpen || table.embedded) ? (
                <button type="button" className="subpage-back duel-back" onClick={() => table.leave()} aria-label={t.duel.quit}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M15 5l-7 7 7 7" />
                  </svg>
                </button>
              ) : null}
              <p className="eyebrow">{table.rematchOpen ? t.duel.revenging : t.duel.title}</p>
            </div>
            <h1 className="duel-title duel-title--poster">{table.rematchOpen ? t.duel.rematchTitle : t.duel.leadTitle}</h1>
            {table.isPublic ? <span className="duel-chip duel-chip--public">{t.duel.publicChip}</span> : null}
          </header>
          <p className="note duel-lead">{table.rematchOpen ? t.duel.rematchLead : t.duelSync.lead}</p>

          <ul className={`duel-seats${slots.length > 4 ? ' duel-seats--many' : ''}`} aria-label={t.duel.table}>
            {slots.map((seat, index) => {
              if (!seat) {
                return (
                  <li key="empty" className="duel-seatcard duel-seatcard--empty" style={{ '--i': index } as CSSProperties}>
                    <div className="duel-seatcard__button">
                      <span className="duel-seatcard__face duel-seatcard__face--empty" aria-hidden="true">
                        +
                      </span>
                      <span className="duel-seatcard__text">
                        <b>{t.duel.emptySeat}</b>
                      </span>
                    </div>
                  </li>
                )
              }
              const mine = index === table.myIndex
              const state = seat.ready ? 'ready' : seat.pending ? 'pending' : 'seated'
              const stamp = seat.ready ? t.duel.ready : seat.pending ? t.duel.pendingStamp : seat.bot ? t.duel.invited : t.duel.notReady
              const kickable = table.host && !locked && !mine
              return (
                <li
                  key={seat.id}
                  className={`duel-seatcard duel-seatcard--${state}${mine ? ' duel-seatcard--me' : ''}${kickable ? ' duel-seatcard--kickable' : ''}`}
                  style={{ '--i': index, ...seatStyle(index) } as CSSProperties}
                  {...(kickable ? press(seat) : {})}
                >
                  <div className="duel-seatcard__button">
                    <span className="duel-seatcard__face">
                      <Avatar choice={seat.avatar} size="md" />
                    </span>
                    <span className="duel-seatcard__text">
                      <b>{mine ? seat.name || t.duel.you : seat.name}</b>
                      <small>{seat.bot && seat.trait ? t.duel.trait[seat.trait] : mine ? t.duel.you : table.mode === 'online' && index === 0 ? t.duel.hostStamp : ' '}</small>
                    </span>
                    <span className="duel-seatcard__stamp" key={stamp}>
                      {seat.ready ? <span aria-hidden="true">✓</span> : null}
                      {stamp}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="note duel-hint" aria-live="polite">
            {left.length > 0 ? t.duel.left(left.join(', '), left.length) : table.host && !locked && table.seats.length > 1 ? t.duel.kickHint : ' '}
          </p>
        </div>

        <div className="duel-lobby__side">
          <PowerPicker table={table} locked={locked} />
          {table.canPublish && !locked ? <PublicSwitch table={table} /> : null}
          {onSignIn && !locked ? (
            <section className="duel-signin">
              <p className={friendWaits ? 'note note--warn' : 'note'}>{friendWaits ? t.duel.signInFriend : t.duel.signInLead}</p>
              <button type="button" className="btn btn--blue btn--block" onClick={onSignIn}>
                {t.duel.signIn}
              </button>
            </section>
          ) : null}
          {table.host && !locked && !full ? <InviteList table={table} /> : null}

          {table.pool.length === 0 ? (
            <p className="note note--warn">{t.duel.loadFailed}</p>
          ) : (
            <div className="stack duel-lobby__actions">
              <button
                type="button"
                className="btn btn--play btn--block duel-cta"
                disabled={locked || seated < 2}
                onClick={() => {
                  armSound()
                  sound.go()
                  table.markReady()
                }}
              >
                <span className="duel-cta__label">
                  {locked ? t.duel.waitingOthers : t.duel.readyButton}
                  {locked ? null : <small>{t.duel.tableSize(seated)}</small>}
                </span>
                <PlayGlyph />
              </button>
              {locked ? (
                <button type="button" className="btn btn--ghost btn--block" onClick={() => table.unready()}>
                  {t.duel.cancel}
                </button>
              ) : null}
              {!locked && table.mode === 'local' && table.rematchOpen ? (
                <button type="button" className="btn btn--ghost btn--block" onClick={() => table.backToRecap()}>
                  {t.duel.back}
                </button>
              ) : null}
              {locked ? null : (
                <span className="duel-lobby__links">
                  <button
                    type="button"
                    className="btn btn--quiet"
                    onClick={() => {
                      armSound()
                      onRules()
                    }}
                  >
                    {t.duel.tutorial.again}
                  </button>
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {kicking ? (
        <div className="duel-sheet" role="dialog" aria-label={t.duel.kick(kicking.name)} onClick={() => setKicking(null)}>
          <div className="duel-sheet__card" onClick={(event) => event.stopPropagation()}>
            <span className="duel-sheet__face">
              <Avatar choice={kicking.avatar} size="md" />
            </span>
            <b>{kicking.name}</b>
            <button
              type="button"
              className="btn btn--block duel-kick"
              onClick={() => {
                armSound()
                sound.refused()
                table.kick(kicking.id)
                setKicking(null)
              }}
            >
              {kicking.pending ? t.duel.kickInvite : t.duel.kick(kicking.name)}
            </button>
            <button type="button" className="btn btn--ghost btn--block" onClick={() => setKicking(null)}>
              {t.duel.cancel}
            </button>
          </div>
        </div>
      ) : null}
    </main>
  )
}

/**
 * Les pouvoirs que j'emporte, réglés au salon : les mêmes emplacements que
 * pour une partie seule. Échange y reste grisé — il changerait mes catégories
 * et ma suite de couples, plus celles de la table.
 */
function PowerPicker({ table, locked }: { table: DuelTable; locked: boolean }) {
  const t = useT()
  const text = t.duelSync
  return (
    <section className="duel-powers" aria-label={text.powersTitle}>
      <div className="spread">
        <p className="eyebrow">{text.powersTitle}</p>
        {table.owned.length > 0 ? <p className="note">{table.worn.length}/{table.slots}</p> : null}
      </div>
      {table.owned.length === 0 ? (
        <p className="note">{text.powersNone}</p>
      ) : (
        <>
          <ul className="duel-powers__list">
            {table.owned.map((id) => {
              const open = duelPowerOpen(id)
              const worn = table.worn.includes(id)
              const name = t.powers.names[id][0]
              return (
                <li key={id}>
                  <button
                    type="button"
                    className={`duel-power${worn ? ' duel-power--worn' : ''}`}
                    aria-pressed={worn}
                    disabled={!open || locked}
                    title={open ? t.powers.names[id][1] : text.powerClosed(name)}
                    onClick={() => {
                      armSound()
                      sound.tile('marimba', worn ? 2 : 5)
                      table.wear(id)
                    }}
                  >
                    <PowerBadge id={id} />
                    <span>{open ? name : text.powerClosed(name)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {locked ? null : <p className="note">{text.powersLead(table.slots)}</p>}
        </>
      )}
    </section>
  )
}

/** Le rond jaune et son triangle rouge : le même départ que « Jouer » à l'accueil. */
function PlayGlyph() {
  return (
    <span className="play-glyph" aria-hidden="true">
      <Shape kind="circle" tint="yellow" />
      <span className="motion play-triangle">
        <Shape kind="triangle" tint="red" />
      </span>
    </span>
  )
}

/**
 * L'ouverture au public : un interrupteur, pour l'hôte d'une table en ligne qui
 * a encore une place. Ouverte, la file du matchmaking y assoit les joueurs de
 * sa langue avant de les apparier entre eux.
 */
function PublicSwitch({ table }: { table: DuelTable }) {
  const t = useT()
  const open = table.isPublic
  return (
    <button
      type="button"
      role="switch"
      aria-checked={open}
      className={`duel-public${open ? ' duel-public--on' : ''}`}
      onClick={() => {
        armSound()
        sound.tile('marimba', open ? 2 : 5)
        table.setPublic(!open)
      }}
    >
      <span className="duel-public__text">
        <b>{t.duel.publicTitle}</b>
        <small>{t.duel.publicNote}</small>
      </span>
      <span className="duel-public__state">
        <span className="duel-public__track" aria-hidden="true">
          <i />
        </span>
        <small>{open ? t.duel.publicOn : t.duel.publicOff}</small>
      </span>
    </button>
  )
}

/** Qui l'hôte peut asseoir à sa table : les joueurs ordinateur, et ses amis en ligne. */
function InviteList({ table }: { table: DuelTable }) {
  const t = useT()
  return (
    <section className="duel-invite">
      <p className="eyebrow">{t.duel.inviteTitle}</p>
      {table.candidates.length === 0 ? (
        <p className="note">{t.duel.inviteEmpty}</p>
      ) : (
        <ul className="duel-invite__list">
          {table.candidates.map((candidate, index) => (
            <li key={candidate.id} style={{ '--i': index } as CSSProperties}>
              <button
                type="button"
                className="duel-invite__row"
                onClick={() => {
                  armSound()
                  sound.tile('marimba', 5)
                  table.invite(candidate.id)
                }}
              >
                <Avatar choice={candidate.avatar} size="sm" />
                <span className="duel-invite__name">
                  <b>{candidate.name}</b>
                  <small>{candidate.bot && candidate.trait ? t.duel.trait[candidate.trait] : candidate.bot ? t.duel.houseBot : t.duel.friend}</small>
                </span>
                <span className="duel-invite__plus" aria-hidden="true">
                  +
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* -------------------------------------------------------------- le draft - */

/* -------------------------------------------------------------- le vote - */

/**
 * Le vote : toute la table coche en même temps ses catégories préférées, dix
 * secondes, et voit monter les voix des autres sur chaque tuile. Les plus
 * votées font la partie ; la graine départage, pareil sur chaque appareil.
 */
export function Vote({ table }: { table: DuelTable }) {
  const t = useT()
  const duel = table.duel!
  const counts = useMemo(() => voteCounts(duel), [duel])
  const left = Math.ceil(table.voteLeft)

  // Les dernières secondes battent, une fois chacune.
  useEffect(() => {
    if (left > 0 && left <= 3) sound.beat()
  }, [left])
  // Une voix des autres s'entend, sur une note qui monte avec le total.
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0)
  const heard = useRef(total)
  useEffect(() => {
    if (total > heard.current) sound.tile('marimba', 2 + (total % 6))
    heard.current = total
  }, [total])

  return (
    <main className="stage stage--duel">
      <Cut table={table} />
      <div className="sheet duel-vote">
        <div className="spread">
          <p className="eyebrow">{t.duelSync.voteTitle}</p>
          <p className={`duel-vote__left${left <= 3 ? ' duel-vote__left--late' : ''}`} key={left <= 3 ? left : 'calm'}>
            {t.duelSync.voteLeft(left)}
          </p>
        </div>
        <p className="note">{t.duelSync.voteLead(DUEL_VOTES_EACH, DUEL_CATEGORIES)}</p>
        <span className={`duel-fuse duel-fuse--mine${left <= 3 ? ' duel-fuse--late' : ''}`} aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, table.voteLeft / DUEL_VOTE_SECONDS))})` }} />
        </span>
        <ul className="dealt dealt--pick duel-vote__pool">
          {table.pool.map((id, index) => {
            const mine = table.votes.includes(id)
            const count = counts.get(id) ?? 0
            const motif = categoryMotif(id)
            const voters = duel.players.flatMap((player, seat) => (player.votes.includes(id) ? [seat] : []))
            return (
              <li key={id} style={{ '--i': index, background: `var(--${motif.tint})`, color: `var(--${onTint(motif.tint)})` } as CSSProperties} className={mine ? 'dealt--chosen' : ''}>
                <button
                  type="button"
                  className={`dealt-tile dealt-tile--open${mine ? ' duel-vote__tile--mine' : ''}`}
                  aria-pressed={mine}
                  onClick={() => {
                    armSound()
                    sound.tile('glass', mine ? 1 : 3)
                    table.vote(id)
                  }}
                >
                  <CategoryIcon categoryId={id} tint={onTint(motif.tint)} className="dealt-shape" />
                  <span>{categoryText(t, id).label}</span>
                  <span className="duel-vote__count" aria-label={t.duelSync.votes(count)} key={count}>
                    {voters.map((seat) => (
                      <i key={seat} style={seatStyle(seat)} />
                    ))}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <Quit table={table} />
      </div>
    </main>
  )
}

/* ----------------------------------------------------------- le départ - */

/** Les catégories que le vote a gardées, puis trois temps : le même départ pour toute la table. */
export function Launch({ table }: { table: DuelTable }) {
  const t = useT()
  const counting = table.phase === 'countdown'
  const beat = counting ? Math.max(1, Math.ceil(table.countdown)) : null
  useEffect(() => {
    if (!counting) sound.news()
  }, [counting])
  useEffect(() => {
    if (beat !== null) sound.beat()
  }, [beat])
  const motif = beat ? BEAT_MOTIFS[beat] : null
  return (
    <main className="stage stage--duel">
      <Cut table={table} />
      <div className="sheet duel-opening">
        <p className="eyebrow">{t.duelSync.revealTitle}</p>
        <ul className="duel-pool" aria-label={t.duelSync.revealTitle}>
          {table.categories.map((id, index) => {
            const tint = categoryMotif(id).tint
            return (
              <li key={id} style={{ '--i': index, background: `var(--${tint})`, color: `var(--${onTint(tint)})` } as CSSProperties}>
                <CategoryIcon categoryId={id} tint={onTint(tint)} className="duel-pool__icon" />
                <span>{categoryText(t, id).label}</span>
              </li>
            )
          })}
        </ul>
        <ol className="duel-wheel duel-wheel--all">
          {table.seats.map((seat, index) => (
            <li key={seat.id} className="duel-wheel__seat duel-wheel__seat--lit" style={{ '--i': index, ...seatStyle(index) } as CSSProperties}>
              <Avatar choice={seat.avatar} size="sm" />
              <b>{nameOf(seat, t.duel.you, index === table.myIndex)}</b>
            </li>
          ))}
        </ol>
        <div className="duel-opening__stage" aria-live="assertive">
          {motif && beat ? (
            <p className={`countdown-beat duel-beat mark--${motif.kind}`} key={beat} style={{ color: `var(--${onTint(motif.tint)})` }}>
              <Shape kind={motif.kind} tint={motif.tint} />
              <span className="countdown-number">{beat}</span>
            </p>
          ) : (
            <p className="note">{t.duelSync.sameGame}</p>
          )}
        </div>
        <Quit table={table} />
      </div>
    </main>
  )
}

/* --------------------------------------------------------- la partie - */

/**
 * La partie : l'écran d'une partie seule, tel quel, avec la course des scores
 * des autres en tête. Leurs mots ne se montrent jamais avant le récapitulatif.
 */
export function Play({ table, avatar }: { table: DuelTable; avatar: AvatarChoice }) {
  const t = useT()
  const mine = table.mine
  const [proposed, setProposed] = useState<readonly string[]>([])
  if (!mine) return <Notice text={t.duelSync.loading} />
  return (
    <main className="stage stage--playing stage--duel-sync">
      <Cut table={table} />
      <RunScreen
        run={mine.run}
        draft={mine.draft}
        live={mine.live}
        cheer={mine.cheer}
        remaining={mine.remaining}
        hushed={mine.hushed}
        next={mine.next}
        proposed={proposed}
        rivals={table.racers.map((racer) => ({ id: racer.id, name: racer.name, avatar: racer.avatar, score: racer.score }))}
        avatar={avatar}
        onType={table.type}
        onSubmit={table.submit}
        onSkip={table.skip}
        onFreeLetter={table.freeLetter}
        onRecall={() => undefined}
        onPropose={(word) => {
          // Un mot proposé en duel ne compte pas pour la partie : il rejoint
          // la file de la communauté comme en partie seule, sans rien changer
          // au juge de la table.
          sound.sent()
          setProposed((current) => [...current, word.trim().toLowerCase()])
        }}
      />
      <Quit table={table} />
    </main>
  )
}

/**
 * Ma partie est finie, pas celle des autres : mon score figé, et les leurs qui
 * montent encore, jusqu'à ce que le dernier ait fini et que le récapitulatif
 * s'ouvre au même instant chez tous.
 */
export function Waiting({ table }: { table: DuelTable }) {
  const t = useT()
  const duel = table.duel!
  const me = duel.players[table.myIndex]
  const order = useMemo(
    () => duel.players.map((player, index) => ({ player, index })).sort((a, b) => b.player.score - a.player.score || a.index - b.index),
    [duel],
  )
  const done = (index: number) => {
    const player = duel.players[index]!
    return player.endedAt !== null || player.resigned || player.timedOut
  }
  return (
    <main className="stage stage--duel">
      <Cut table={table} />
      <div className="sheet duel-waiting">
        <p className="eyebrow">{t.duel.title}</p>
        <h1 className="duel-title">{t.duelSync.waitingTitle}</h1>
        <p className="note">{t.duelSync.waitingLead(formatNumber(t, me?.score ?? 0))}</p>
        <ol className="duel-board">
          {order.map(({ player, index }, place) => {
            const seat = table.seats[index]
            if (!seat) return null
            const finished = done(index)
            return (
              <li
                key={seat.id}
                className={`duel-board__row${index === table.myIndex ? ' duel-board__row--me' : ''}${finished ? '' : ' duel-board__row--live'}`}
                style={{ '--i': place, ...seatStyle(index) } as CSSProperties}
              >
                <span className="duel-board__place">{place + 1}</span>
                <Avatar choice={seat.avatar} size="sm" />
                <span className="duel-board__who">
                  <b>{nameOf(seat, t.duel.you, index === table.myIndex)}</b>
                  <small>{finished ? t.duelSync.finished : t.duelSync.playing}</small>
                </span>
                <span className="duel-board__score" key={player.score}>
                  {formatNumber(t, player.score)}
                </span>
              </li>
            )
          })}
        </ol>
        <span className="duel-notice__dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </div>
    </main>
  )
}

/* ---------------------------------------------------- le récapitulatif - */

const MARK_POWER: Partial<Record<WordMark, PowerId>> = {
  joker: 'joker',
  magic: 'magic',
  chatter: 'chatter',
  latecomer: 'latecomer',
  flawless: 'flawless',
}

/** Une réponse du récapitulatif : le joueur, ses mots, leurs points, les pouvoirs qui les ont faits. */
function Answer({ answer, round, table, index, shared }: { answer: RecapAnswer; round: RecapRound; table: DuelTable; index: number; shared: ReadonlySet<string> }) {
  const t = useT()
  const seat = table.seats[answer.player]
  const casts = answer.casts.filter((power) => power !== 'magic')
  const points = answer.words.reduce((sum, word) => sum + word.points, 0)
  const best = answer.words.length > 0 && round.answers[round.answers.length - 1] === answer && round.answers.filter((one) => one.words.length > 0).length > 1
  return (
    <li
      className={`duel-answer${answer.player === table.myIndex ? ' duel-answer--me' : ''}${answer.words.length === 0 ? ' duel-answer--empty' : ''}${best ? ' duel-answer--best' : ''}`}
      style={{ '--i': index, ...seatStyle(answer.player) } as CSSProperties}
    >
      <span className="duel-answer__face">{seat ? <Avatar choice={seat.avatar} size="sm" /> : null}</span>
      <span className="duel-answer__body">
        <small className="duel-answer__who">{nameOf(seat, t.duel.you, answer.player === table.myIndex)}</small>
        {answer.words.length === 0 ? (
          <b className="duel-answer__none">{answer.skipped ? t.duelSync.passed : t.duelSync.nothing}</b>
        ) : (
          answer.words.map((word) => <WordLine key={`${word.word}-${word.at}`} word={word} shared={shared.has(word.word)} />)
        )}
        {casts.length > 0 ? (
          <span className="duel-answer__casts">
            {casts.map((power) => (
              <span key={power} className="duel-answer__cast">
                <PowerBadge id={power} />
                {power === 'hush' ? t.duelSync.hushed : t.powers.names[power][0]}
              </span>
            ))}
          </span>
        ) : null}
      </span>
      {answer.words.length > 0 ? <span className="duel-answer__points">+{formatNumber(t, points)}</span> : null}
    </li>
  )
}

function WordLine({ word, shared }: { word: DuelWord; shared: boolean }) {
  const t = useT()
  const powers = word.marks.flatMap((mark) => (MARK_POWER[mark] ? [MARK_POWER[mark]!] : []))
  return (
    <span className="duel-answer__word">
      <b>{capitalized(word.display)}</b>
      <TierTag tier={word.tier} />
      {shared ? <em className="duel-answer__shared">{t.duelSync.sameWord}</em> : null}
      {word.marks.includes('approx') ? <em className="duel-answer__mark">{t.duelSync.approx}</em> : null}
      {powers.map((power) => (
        <PowerBadge key={power} id={power} className="duel-answer__power" />
      ))}
    </span>
  )
}

/**
 * Le récapitulatif, couple par couple, à la même heure chez tous : chaque carte
 * tombe, ses réponses une à une, de la main vide au meilleur mot. Une touche
 * avance d'une carte, chez soi seulement ; le podium suit.
 */
export function Recap({ table, onPodium }: { table: DuelTable; onPodium(): void }) {
  const t = useT()
  const { recap, timing } = table
  const [ahead, setAhead] = useState(0)
  const clock = reducedMotion() ? timing.podium : table.recapAt + ahead
  const shown = timing.cards.filter((at) => at <= clock).length
  const current = Math.max(0, shown - 1)
  const round = recap[current]
  const revealed = round ? Math.max(0, Math.min(round.answers.length, Math.floor((clock - (timing.cards[current] ?? 0)) / Math.max(0.01, timing.step)) + 1)) : 0

  useEffect(() => {
    if (clock >= timing.podium) onPodium()
  }, [clock, onPodium, timing.podium])

  // Chaque réponse tombe sur sa note : plus le mot est rare, plus elle sonne.
  const heard = useRef('')
  useEffect(() => {
    if (!round || revealed === 0 || reducedMotion()) return
    const key = `${current}:${revealed}`
    if (heard.current === key) return
    heard.current = key
    const answer = round.answers[revealed - 1]
    const word = answer?.words[answer.words.length - 1]
    if (word) sound.found(tierSound(word.tier, word.marks.includes('approx')), revealed)
    else sound.tile('wood', 1)
  }, [current, revealed, round])

  if (!round) return <Notice text={t.duelSync.loading} />
  // « Même mot » ne se dit qu'une fois le deuxième tombé : il ne gâche pas la surprise.
  const told = round.answers.slice(0, revealed).flatMap((answer) => [...new Set(answer.words.map((word) => word.word))])
  const seen = new Set(told.filter((word, index) => told.indexOf(word) !== index))
  const motif = categoryMotif(round.prompt.categoryId)
  const category = categoryText(t, round.prompt.categoryId)
  const next = timing.cards[current + 1] ?? timing.podium
  return (
    <main
      className="stage stage--duel"
      onClick={() => {
        armSound()
        setAhead((value) => value + Math.max(0, next - clock))
      }}
    >
      <Cut table={table} />
      <div className="sheet duel-recap">
        <div className="spread">
          <p className="eyebrow">{t.duelSync.recapEyebrow}</p>
          <p className="note">{t.duelSync.round(current + 1, recap.length)}</p>
        </div>
        <ol className="duel-recap__dots" aria-hidden="true">
          {recap.map((one, index) => (
            <li key={one.round} className={index < current ? 'duel-recap__dot--done' : index === current ? 'duel-recap__dot--now' : ''} />
          ))}
        </ol>
        <section className="duel-card" key={round.round} style={{ '--card': `var(--${motif.tint})`, '--card-ink': `var(--${onTint(motif.tint)})` } as CSSProperties}>
          <header className="duel-card__head">
            <LetterMark letter={round.prompt.letter} motif={motif} size="md" />
            <span className="duel-card__category">
              <CategoryIcon categoryId={round.prompt.categoryId} tint={onTint(motif.tint)} className="duel-card__icon" />
              <b>{category.label}</b>
            </span>
          </header>
          <ol className="duel-card__answers">
            {round.answers.slice(0, revealed).map((answer, index) => (
              <Answer key={answer.player} answer={answer} round={round} table={table} index={index} shared={seen} />
            ))}
          </ol>
        </section>
        <div className="duel-recap__foot">
          <p className="note">{t.duelSync.faster}</p>
          <button
            type="button"
            className="btn btn--quiet"
            onClick={(event) => {
              event.stopPropagation()
              armSound()
              onPodium()
            }}
          >
            {t.duelSync.toPodium}
          </button>
        </div>
      </div>
    </main>
  )
}

/* -------------------------------------------------------- le podium - */

/** Le podium, puis le tableau complet, l'XP et le rang : la fin de la table. */
export function Podium({ table }: { table: DuelTable }) {
  const adBreaks = useFeature('adBreaks')
  const t = useT()
  const duel = table.duel!
  const order = table.ranking
  const crowned = useMemo(() => winners(duel), [duel])
  const win = crowned.includes(table.myIndex)
  const tie = crowned.length > 1
  const [shown, setShown] = useState(() => (reducedMotion() ? order.length : 0))

  useEffect(() => {
    const timer = setTimeout(() => sound.crowned(win), 280)
    return () => clearTimeout(timer)
  }, [win])
  useEffect(() => {
    if (shown >= order.length) return
    const timer = setTimeout(() => setShown((current) => current + 1), shown === 0 ? 700 : 360)
    return () => clearTimeout(timer)
  }, [order.length, shown])
  // Les places s'allument de la dernière à la première, en montant.
  useEffect(() => {
    if (shown > 0) sound.unveil(order.length - shown)
  }, [order.length, shown])

  const done = shown >= order.length
  const champion = order[0] ?? 0
  const seat = table.seats[champion]
  const someoneElse = table.mode === 'online' && table.rematchOpen
  const me = table.seats[table.myIndex]
  const steps = order.slice(0, 3)
  return (
    <main className="stage stage--duel">
      <Cut table={table} />
      <div className="sheet reveal duel-over">
        <header className={`duel-poster${win ? ' duel-poster--win' : ''}`}>
          {win ? <Burst /> : null}
          <p className="eyebrow">{t.duelSync.podiumEyebrow}</p>
          <h1 className="duel-winner">{tie ? t.duelSync.tie : win ? t.duel.youWin : t.duel.overTitle(nameOf(seat, t.duel.you))}</h1>
          <ol className={`duel-podium duel-podium--${steps.length}`}>
            {steps.map((index, place) => {
              const row = table.seats[index]
              const player = duel.players[index]
              if (!row || !player) return null
              return (
                <li key={row.id} className={`duel-podium__step duel-podium__step--${place + 1}`} style={{ '--i': place, ...seatStyle(index) } as CSSProperties}>
                  <Avatar choice={row.avatar} size="md" />
                  <b>{nameOf(row, t.duel.you, index === table.myIndex)}</b>
                  <span className="duel-podium__block">
                    <span>{place + 1}</span>
                    <small>{formatNumber(t, player.score)}</small>
                  </span>
                </li>
              )
            })}
          </ol>
        </header>
        <div className="duel-over__side">
          <ol className="duel-ranking">
            {order.map((index, place) => {
              const row = table.seats[index]
              const player = duel.players[index]
              if (!row || !player) return null
              const visible = order.length - 1 - place < shown
              const best = [...player.words].sort((a, b) => b.points - a.points).slice(0, 3)
              return (
                <li
                  key={row.id}
                  className={`duel-rank${place === 0 ? ' duel-rank--first' : ''}${player.resigned ? ' duel-rank--dead' : ''}${visible ? ' duel-rank--in' : ''}${index === table.myIndex ? ' duel-rank--me' : ''}`}
                  style={seatStyle(index)}
                  aria-hidden={!visible}
                >
                  <span className="duel-rank__place">{place + 1}</span>
                  <Avatar choice={row.avatar} size="sm" />
                  <span className="duel-rank__who">
                    <b>{nameOf(row, t.duel.you, index === table.myIndex)}</b>
                    <small>{t.duelSync.scoreLine(player.words.length, formatNumber(t, player.score))}</small>
                  </span>
                  <span className="duel-rank__words">
                    {best.map((word) => (
                      <em key={`${word.word}-${word.at}`} className={word.tier === 'courant' ? '' : 'duel-rank__word--rare'}>
                        {capitalized(word.display)}
                      </em>
                    ))}
                  </span>
                </li>
              )
            })}
          </ol>
          {table.ranked ? <RankShift rating={table.rating} show={done} /> : null}
          {table.payout ? <DuelXp payout={table.payout} avatar={me?.avatar ?? null} show={done} /> : null}
        </div>
        <div className={`stack duel-actions${done ? ' duel-actions--in' : ''}`}>
          {someoneElse ? <p className="note">{t.duel.rematchWaiting}</p> : null}
          <button
            type="button"
            className="btn btn--play btn--block"
            disabled={!done}
            onClick={() => {
              armSound()
              sound.go()
              void host.midgame(!adBreaks).then(() => (someoneElse ? table.joinRematch() : table.openRematch()))
            }}
          >
            <span>{someoneElse ? t.duel.joinRematch : t.duel.rematch}</span>
            <PlayGlyph />
          </button>
          <button type="button" className="btn btn--ghost btn--block" disabled={!done} onClick={() => void host.midgame(!adBreaks).then(() => table.leave())}>
            {t.duel.quit}
          </button>
        </div>
      </div>
    </main>
  )
}

/** La fin de la table : le récapitulatif, puis le podium, chacun à son heure ; revenir de la revanche rouvre le podium. */
export function Over({ table }: { table: DuelTable }) {
  const [podium, setPodium] = useState(() => table.recapAt >= table.timing.podium || table.recap.length === 0)
  const open = useMemo(() => () => setPodium(true), [])
  return podium ? <Podium table={table} /> : <Recap table={table} onPodium={open} />
}

const XP_MS = 1100
const XP_DELAY_MS = 300

/**
 * Ce que le duel m'a rapporté, comme au bilan d'une partie seule : l'XP qui
 * monte dans la barre du niveau, ce qui l'a faite, et les succès qu'elle
 * débloque. Un niveau franchi le dit, mais son offre attend la prochaine
 * partie seule : le duel ne s'interrompt pas pour un choix de catégorie.
 */
function DuelXp({ payout, avatar, show }: { payout: DuelPayout; avatar: AvatarChoice | null; show: boolean }) {
  const t = useT()
  const from = payout.before.xp
  const to = payout.after.xp
  const xp = useTween(show ? to : from, XP_MS, from, XP_DELAY_MS)
  const progress = levelProgress(xp)
  const levelled = progress.level > levelFor(from)
  const achievements = useMemo(() => newlyEarnedAchievements(payout.before, payout.after), [payout])

  useEffect(() => {
    if (show && to > from && !reducedMotion()) sound.xp(XP_MS / 1000, XP_DELAY_MS / 1000)
  }, [from, show, to])
  useEffect(() => {
    if (levelled) sound.levelUp()
  }, [levelled])

  return (
    <section className={`duel-xp${show ? ' duel-xp--in' : ''}`} aria-label={t.duel.xpTitle}>
      <div className="spread">
        <p className="section-title">{t.over.level(progress.level)}</p>
        <p className="xp-gain-amount">+{formatNumber(t, payout.xp)} XP</p>
      </div>
      <div className="progress">
        <span style={{ '--ratio': progress.ratio } as CSSProperties} />
      </div>
      <p className="note">{t.duel.xpLine(payout.words, payout.points, payout.xp - payout.points)}</p>
      {levelled ? (
        <p className="duel-xp__level" key={progress.level}>
          <b>{t.over.levelReached(progress.level)}</b>
          <span>{t.duel.xpLater}</span>
        </p>
      ) : null}
      {achievements.length > 0 ? (
        <ul className="earned-list duel-xp__earned" aria-label={t.over.earned(achievements.length)}>
          {achievements.map((achievement, index) => {
            const { design, colour } = achievementReward(achievement)
            const base = avatar ?? achievementIcon(achievement.id)
            const tile = design !== null ? { ...base, design } : colour ? inGround(base, colour.id) : achievementIcon(achievement.id)
            return (
              <li key={achievement.id} className="earned-line" style={{ '--i': index } as CSSProperties}>
                <Avatar choice={tile} size="sm" />
                {colour ? <span className="swatch-dot" style={{ background: colour.hex }} /> : null}
                <span className="earned-line-name">{achievementText(t, achievement).name}</span>
                <span className="earned-line-how">{t.ach.how(achievement.goal)}</span>
              </li>
            )
          })}
        </ul>
      ) : null}
    </section>
  )
}

/** Un écran d'attente ou d'erreur, dans la feuille du duel. */
/**
 * Quitter en pleine partie : la porte reste ouverte à tous les moments, mais
 * elle demande confirmation — sa réserve coule sans lui jusqu'à sa mort.
 */
function Quit({ table }: { table: DuelTable }) {
  const t = useT()
  const [asking, setAsking] = useState(false)
  return (
    <>
      <button type="button" className="btn btn--quiet duel-quit" onClick={() => setAsking(true)}>
        {t.duel.quit}
      </button>
      {asking ? (
        <div className="duel-sheet" role="dialog" aria-label={t.duel.quit} onClick={() => setAsking(false)}>
          <div className="duel-sheet__card" onClick={(event) => event.stopPropagation()}>
            <b className="duel-quitask">{table.mode === 'online' ? (table.ranked ? t.ranked.resignAskRanked : t.ranked.resignAsk) : t.duel.quitAsk}</b>
            <button
              type="button"
              className="btn btn--block duel-kick"
              onClick={() => {
                armSound()
                sound.refused()
                table.leave()
              }}
            >
              {table.mode === 'online' ? t.ranked.resign : t.duel.quit}
            </button>
            <button type="button" className="btn btn--ghost btn--block" onClick={() => setAsking(false)}>
              {t.duel.cancel}
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}

/**
 * Une coupure ne quitte pas la table : le dernier état connu reste à l'écran,
 * et le joueur sait pourquoi plus rien ne bouge.
 */
function Cut({ table }: { table: DuelTable }) {
  const t = useT()
  if (!table.offline || !table.joined) return null
  return (
    <p className="duel-cut" role="status">
      {t.duel.cutLead}
    </p>
  )
}

export function Notice({
  title,
  text,
  onBack,
  back,
  onSignIn,
}: {
  title?: string
  text: string
  onBack?: () => void
  back?: string
  onSignIn?: () => void
}) {
  const t = useT()
  return (
    <main className="stage stage--duel">
      <div className="sheet duel-notice">
        <p className="eyebrow">{t.duel.title}</p>
        {title ? <h1 className="duel-title">{title}</h1> : null}
        <p className="note">{text}</p>
        {onSignIn ? (
          <button
            type="button"
            className="btn btn--blue btn--block"
            onClick={() => {
              armSound()
              onSignIn()
            }}
          >
            {t.duel.signIn}
          </button>
        ) : null}
        {onBack ? (
          <button type="button" className="btn btn--ghost btn--block" onClick={onBack}>
            {back ?? t.duel.errorBack}
          </button>
        ) : (
          <span className="duel-notice__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
      </div>
    </main>
  )
}

/**
 * La file du duel classé, telle que l'app la tient (`useDuelQueue`) : ma place
 * et ma ligue, en face une place qui change de forme, et l'attente dite en
 * clair — le temps passé, le temps estimé, combien cherchent et jouent.
 * L'adversaire trouvé s'annonce par-dessus. Revenir à l'accueil n'arrête pas
 * la recherche ; seul « Annuler » le fait.
 */
export function DuelMatchmaking({
  queue,
  onPool,
  onPublic,
  onHome,
  onLadder,
}: {
  queue: DuelQueue
  /**
   * Les files classées en différé (0130) : à l'heure où le bot partait, la
   * recherche propose une partie contre ceux de ton niveau qui ont déjà joué,
   * sans quitter la file tant que le joueur n'a pas choisi. Absent, le bot.
   */
  onPool?(): void
  /** Une table publique attend du monde : on s'y assoit d'un geste, hors classement. */
  onPublic(table: string): void
  /** Revenir à l'accueil en gardant sa place dans la file. */
  onHome(): void
  onLadder(): void
}) {
  const t = useT()
  const [beat, setBeat] = useState(0)
  const me = useMemo(() => ({ avatar: loadAccount()?.avatar ?? loadAvatar(), name: loadAccount()?.name?.trim() || '' }), [])
  const { state, now } = queue
  // La place d'en face change de forme et de couleur, au pas d'une recherche.
  useEffect(() => {
    if (reducedMotion() || state.kind !== 'searching') return
    const timer = setInterval(() => setBeat((current) => current + 1), SEARCH_BEAT_MS)
    return () => clearInterval(timer)
  }, [state.kind])
  const motif = motifAt(beat)
  const searching = state.kind === 'searching' || state.kind === 'found' ? state : null
  const info = state.kind === 'searching' ? state.info : null
  const waited = searching ? Math.max(0, now - searching.since) : 0
  const estimate = info?.estimate ?? null
  const rating = info?.me ?? (state.kind === 'found' ? state.offer.me : null)
  const late = overdue(waited, estimate)
  // Sans adversaire, la file en différé s'offre à cette heure-là.
  const poolIn = Math.max(0, botMatchAfter(estimate) - waited)
  const poolDue = !!onPool && state.kind === 'searching' && !state.offline && poolIn <= 0

  return (
    <main className="stage stage--duel">
      <div className="sheet duel-search">
        <header className="duel-head">
          <div className="duel-head__top">
            <button type="button" className="subpage-back duel-back" aria-label={t.duel.errorBack} onClick={onHome}>
              ←
            </button>
            <p className="eyebrow">{t.ranked.eyebrow}</p>
          </div>
          <h1 className="duel-title duel-title--poster">
            {state.kind === 'cooldown' ? t.ranked.cooldownTitle : state.kind === 'idle' ? t.duel.matchCard : t.duel.matchTitle}
          </h1>
        </header>
        <div className="duel-search__stage">
        <div className="duel-versus" aria-hidden="true">
          <span className="duel-versus__seat duel-versus__seat--me">
            <Avatar choice={me.avatar} size="lg" />
            <b>{me.name || t.duel.you}</b>
            {rating ? <LeagueChip rating={rating.rating} games={rating.games} rank={rating.masterRank} compact /> : null}
          </span>
          <span className="duel-versus__dots">
            <i />
            <i />
            <i />
          </span>
          <span className="duel-versus__seat duel-versus__seat--them">
            <span className="duel-versus__shape" key={beat}>
              <Shape kind={motif.kind} tint={motif.tint} />
            </span>
            <b> </b>
          </span>
        </div>

        {state.kind === 'cooldown' ? (
          <section className="duel-wait duel-wait--cooldown" role="status">
            <p className="note">{t.ranked.cooldownLead}</p>
            <span className="duel-wait__clock clock">{clockOf(state.until - now)}</span>
          </section>
        ) : state.kind === 'idle' ? (
          <section className="duel-wait duel-wait--stopped" role="status">
            <p className="note">{state.notice === 'missed' ? t.ranked.missed : t.duel.matchLead}</p>
            <button type="button" className="btn btn--blue btn--block" onClick={queue.start}>
              {t.ranked.retry}
            </button>
          </section>
        ) : (
          <section className="duel-wait" aria-label={t.ranked.waited}>
            <div className="duel-wait__row">
              <span className="duel-wait__cell">
                <small>{t.ranked.waited}</small>
                <span className="duel-wait__clock clock">{clockOf(waited)}</span>
              </span>
              <span className={`duel-wait__cell duel-wait__cell--estimate${late ? ' duel-wait__cell--late' : ''}`}>
                <small>{late ? t.ranked.overdue : t.ranked.estimated}</small>
                <b>{estimateText(t, estimate)}</b>
              </span>
            </div>
            <p className="note duel-wait__crowd" role="status" aria-atomic="true">
              {searching && state.kind === 'searching' && state.offline
                ? t.duel.matchOffline
                : info
                  ? info.searching > 0
                    ? t.ranked.crowd(info.searching, info.playing)
                    : t.ranked.crowdNone(info.playing)
                  : t.duel.matchLead}
            </p>
            {state.kind === 'searching' && state.bounced ? <p className="duel-wait__bounced">{t.ranked.bounced}</p> : null}
            {onPool && state.kind === 'searching' && !state.offline && !poolDue ? (
              <p className="note duel-wait__bot">{t.ranked.poolSoon(clockOf(poolIn))}</p>
            ) : null}
            {poolDue ? <p className="note duel-wait__bot">{t.ranked.poolReady}</p> : null}
          </section>
        )}
        </div>

        <div className="stack duel-search__actions">
          {poolDue ? (
            <button
              type="button"
              className="btn btn--play btn--block duel-cta duel-search__pool"
              onClick={() => {
                armSound()
                sound.go()
                onPool!()
              }}
            >
              <span className="duel-cta__label">
                <span>{t.ranked.poolCta}</span>
                <small>{t.ranked.poolCtaNote}</small>
              </span>
              <PlayGlyph />
            </button>
          ) : null}
          {info?.publicTable ? (
            <button type="button" className="btn btn--ghost btn--block duel-search__public" onClick={() => onPublic(info.publicTable!.id)}>
              <span>{t.ranked.publicTable(info.publicTable.seats)}</span>
              <small>{t.ranked.publicNote}</small>
            </button>
          ) : null}
          {searching ? (
            <button type="button" className="btn btn--ghost btn--block" onClick={queue.cancel}>
              {t.duel.matchCancel}
            </button>
          ) : null}
          <button type="button" className="btn btn--quiet duel-search__ladder" onClick={onLadder}>
            <LeagueMark league="gold" />
            {t.ranked.ladder}
          </button>
        </div>
      </div>
    </main>
  )
}

const SEARCH_BEAT_MS = 650

export interface DuelScreenProps {
  lang: string
  mode?: DuelMode
  /** La table où l'on a été invité ; sans elle, l'écran ouvre une table neuve. */
  join?: string | null
  /** La table vient du matchmaking : chacun s'y déclare prêt dès qu'il y est assis. */
  quick?: boolean
  /** La table vient de la salle d'un hôte (CrazyGames) : on s'y assoit sans invitation, et sans les règles devant. */
  room?: boolean
  /** Une partie en cours reprise après une coupure : la place est déjà reprise. */
  resume?: boolean
  /** La table où l'on est assis : l'app la quitte quand la file classée trouve un adversaire. */
  onTable?(table: string | null): void
  onExit?(reason: DuelExit): void
  /** Le profil vient de gagner l'XP du duel, ou un compteur : l'appelant le range à l'écran. */
  onProfile?(profile: Profile): void
  /** Sans compte nommé : la connexion qui ouvre les vrais joueurs. */
  onSignIn?(): void
  /** La table d'un ami l'attend, qu'il n'a pas rejointe faute de compte. */
  friendWaits?: boolean
}

export function DuelScreen({ lang, mode = 'online', join = null, quick = false, room = false, resume = false, onExit, onProfile, onSignIn, onTable, friendWaits = false }: DuelScreenProps) {
  const t = useT()
  const realtime = useFeature('realtime')
  // Les joueurs ordinateur ne s'invitent plus que pour le développeur.
  const bots = useFeature('debugBoard')
  const table = useDuelTable({ lang, mode, join, quick, room, resume, onExit, onProfile, onTable, realtime, spells: t.powers.spells, bots })
  const { phase } = table
  // Les règles s'ouvrent au premier lancement de la table, puis se revoient du
  // salon. Pas devant l'ami qu'une salle du portail amène : une table l'attend
  // déjà, et le portail veut qu'il y arrive sans passer par une leçon.
  const [rules, setRules] = useState(() => !room && !resume && !loadDuelRulesSeen())
  const me = table.seats[table.myIndex]
  const avatar = useMemo(() => me?.avatar ?? loadAvatar(), [me?.avatar])
  // Gameplay is the table where words are typed, not the lobby, the vote, the
  // rules or the recap; leaving the screen ends it as well.
  const playing = !(rules && me) && phase === 'play' && !!table.mine
  useEffect(() => {
    host.setGameplay(playing)
    return () => host.setGameplay(false)
  }, [playing])

  const back = () => (onExit ? onExit(null) : table.leave())
  // Sans compte nommé, plus de table contre les joueurs ordinateur : ils ne
  // restent qu'au développeur. La connexion ouvre les vrais joueurs.
  if (mode === 'local' && !bots) {
    return <Notice title={t.duel.title} text={friendWaits ? t.duel.signInFriend : t.duel.signInLead} onBack={back} onSignIn={onSignIn} />
  }
  if (rules && me && phase === 'lobby') {
    return (
      <main className="stage stage--duel">
        <DuelTutorial
          me={me}
          onDone={() => {
            saveDuelRulesSeen()
            setRules(false)
          }}
        />
      </main>
    )
  }

  if (table.offline && !table.joined) return <Notice title={t.duel.offlineTitle} text={t.duel.offlineLead} onBack={() => onExit?.(null)} />
  if (table.error) return <Notice text={table.outdated ? t.duelSync.outdated : t.duel.loadFailed} onBack={back} />
  if (phase === 'connecting') return <Notice text={t.duel.connecting} onBack={back} />
  if (phase === 'gone') return <Notice text={t.duel.gone} onBack={back} />
  // Un adversaire trouvé par le matchmaking : pas de salon, la table s'ouvre sur le vote.
  if (quick && phase === 'lobby' && !table.rematchOpen) return <Notice text={t.duel.connecting} onBack={back} />
  if (phase === 'lobby') return <Lobby table={table} onRules={() => setRules(true)} onSignIn={onSignIn} friendWaits={friendWaits} />
  if (phase === 'vote' && table.duel) return <Vote table={table} />
  if ((phase === 'reveal' || phase === 'countdown') && table.duel) return <Launch table={table} />
  if (phase === 'play' && table.duel) return <Play table={table} avatar={avatar} />
  if (phase === 'waiting' && table.duel) return <Waiting table={table} />
  if (phase === 'over' && table.duel) return <Over table={table} />
  // Un état que l'écran n'attendait pas ne doit pas enfermer le joueur.
  return <Notice text={t.duel.connecting} onBack={back} />
}
