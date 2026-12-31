import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { MAX_TABLE, useDuelTable, type Candidate, type DuelExit, type DuelMode, type DuelPayout, type DuelTable, type Seat } from '../state/duel'
import { duelWordTarget, longestClock, voteCounts, DUEL_CLOSED_POWERS, DUEL_RUN_TUNING, winners, DUEL_CATEGORIES, DUEL_VOTE_SECONDS, DUEL_VOTES_EACH, type DuelWord, type RecapAnswer, type RecapRound, type WordMark } from '../domain/duel'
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
import { funnel } from '../lib/funnel'
import { host } from '../platform'
import { Avatar } from './Avatar'
import { useFeature } from './features'
import { Burst, LetterMark, Shape, TierTag } from './bauhaus'
import { CategoryIcon } from './CategoryIcon'
import { achievementText } from './achievementText'
import { categoryMotif, motifAt, onTint, type Motif, type Tint } from './motifs'
import { PowerBadge } from './PowerIcon'
import { PowerSlots } from './PowerSlots'
import { HiddenAnswers } from './HiddenAnswers'
import { Reactable, type RecapReactions } from './Reactions'
import { REACTIONS, type ReactionEmoji } from '../lib/cloud'
import type { PowerId } from '../domain/powers'
import { RankShift } from './RankShift'
import { RunScreen } from './RunScreen'
import { ScoreRace } from './ScoreRace'
import { useFlip } from './useFlip'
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

/** Les dernières secondes de ma partie, la course des autres se cache : le suspense tient jusqu'au récap. */
const DUEL_VEIL_SECONDS = 5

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
  onPool,
  friendWaits = false,
}: {
  table: DuelTable
  onRules(): void
  /** Seul à la table : la partie classée en différé, qui n'attend personne. */
  onPool?(): void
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

  // Une invitation en route laisse « Prêt » à sa place : on attend quelqu'un.
  const alone = !!onPool && table.seats.length === 1 && !locked && !table.rematchOpen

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
          {table.rematchOpen ? <p className="note duel-lead">{t.duel.rematchLead}</p> : null}

          <ul className={`duel-seats${slots.length > 4 ? ' duel-seats--many' : ''}`} aria-label={t.duel.table}>
            {slots.map((seat, index) => {
              if (!seat) {
                // La place libre ouvre la table à tous : la touche l'ouvre ou la referme.
                const publishable = table.canPublish && !locked
                const open = table.isPublic
                const body = (
                  <>
                    <span className="duel-seatcard__face duel-seatcard__face--empty" aria-hidden="true">
                      +
                    </span>
                    <span className="duel-seatcard__text">
                      <b>{t.duel.emptySeat}</b>
                      {publishable ? <small>{open ? t.duelSync.seatPublic : t.duelSync.seatOpen}</small> : null}
                    </span>
                  </>
                )
                return (
                  <li key="empty" className={`duel-seatcard duel-seatcard--empty${publishable && open ? ' duel-seatcard--public' : ''}`} style={{ '--i': index } as CSSProperties}>
                    {publishable ? (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={open}
                        className="duel-seatcard__button"
                        onClick={() => {
                          armSound()
                          sound.tile('marimba', open ? 2 : 5)
                          table.setPublic(!open)
                        }}
                      >
                        {body}
                      </button>
                    ) : (
                      <div className="duel-seatcard__button">{body}</div>
                    )}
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
            {left.length > 0 ? t.duel.left(left.join(', '), left.length) : ' '}
          </p>
        </div>

        <div className="duel-lobby__side">
          <LobbyPowers table={table} locked={locked} />
          {onSignIn && !locked ? (
            <section className="duel-signin">
              <p className={friendWaits ? 'note note--warn' : 'note'}>{friendWaits ? t.duel.signInFriend : t.duel.signInLead}</p>
              <button type="button" className="btn btn--blue btn--block" onClick={onSignIn}>
                {t.duel.signIn}
              </button>
            </section>
          ) : null}
          {table.host && !locked && !full && table.candidates.length > 0 ? <InviteList table={table} /> : null}

          {table.pool.length === 0 ? (
            <p className="note note--warn">{t.duel.loadFailed}</p>
          ) : (
            <div className="stack duel-lobby__actions">
              {alone ? (
                <PoolButton onPlay={onPool} />
              ) : (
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
              )}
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

/** La partie classée en différé, offerte quand personne n'est en face : à la recherche comme au salon. */
function PoolButton({ onPlay }: { onPlay(): void }) {
  const t = useT()
  return (
    <button
      type="button"
      className="btn btn--play btn--block duel-cta duel-search__pool"
      onClick={() => {
        armSound()
        sound.go()
        onPlay()
      }}
    >
      <span className="duel-cta__label">
        <span>{t.ranked.poolCta}</span>
        <small>{t.ranked.poolCtaNote}</small>
      </span>
      <PlayGlyph />
    </button>
  )
}

/**
 * Les pouvoirs que j'emporte, réglés au salon comme sous « Jouer » : les
 * emplacements, déjà garnis de ce que je porte, et le même choix au toucher.
 * Échange n'y est pas proposé — il changerait ma suite de couples, plus celle
 * de la table.
 */
function LobbyPowers({ table, locked }: { table: DuelTable; locked: boolean }) {
  const t = useT()
  if (table.owned.length === 0) {
    return (
      <section className="duel-powers" aria-label={t.duelSync.powersTitle}>
        <p className="eyebrow">{t.duelSync.powersTitle}</p>
        <p className="note">{t.duelSync.powersNone}</p>
      </section>
    )
  }
  return (
    <div className="duel-powers">
      <PowerSlots profile={table.loadout} disabled={locked} onEquip={table.equip} barred={DUEL_CLOSED_POWERS} />
    </div>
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

/** Qui l'hôte peut asseoir à sa table : les joueurs ordinateur, et ses amis en ligne. */
function InviteList({ table }: { table: DuelTable }) {
  const t = useT()
  return (
    <section className="duel-invite">
      <p className="eyebrow">{t.duel.inviteTitle}</p>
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

/** Le même tempo que l'annonce d'une partie seule : chaque tuile sonne en se posant. */
const TILE_DELAY_S = 0.15
const TILE_STAGGER_S = 0.2

/**
 * Le départ, le même que celui d'une partie seule : les catégories que la
 * table a gardées, posées une à une, puis 3, 2, 1 en plein écran — à la même
 * heure chez tous, puisque l'horloge de la table le règle.
 */
export function Launch({ table }: { table: DuelTable }) {
  const t = useT()
  const counting = table.phase === 'countdown'
  const beat = counting ? Math.max(1, Math.ceil(table.countdown)) : null
  const lineup = table.categories.join(',')
  useEffect(() => {
    if (!lineup) return
    lineup.split(',').forEach((id, index) => {
      const kind = categoryMotif(id).kind
      sound.tile(kind === 'square' ? 'wood' : kind === 'triangle' ? 'glass' : 'marimba', index, TILE_DELAY_S + index * TILE_STAGGER_S)
    })
  }, [lineup])
  useEffect(() => {
    if (beat !== null) sound.beat()
  }, [beat])
  const motif = beat ? BEAT_MOTIFS[beat] : null
  return (
    <main className="stage stage--countdown stage--duel-sync">
      <Cut table={table} />
      {motif && beat ? (
        <div className="sheet countdown">
          <p className={`countdown-beat mark--${motif.kind}`} key={beat} aria-live="assertive" style={{ color: `var(--${onTint(motif.tint)})` }}>
            <Shape kind={motif.kind} tint={motif.tint} />
            <span className="countdown-number">{beat}</span>
          </p>
        </div>
      ) : (
        <div className="sheet countdown">
          <p className="eyebrow countdown-eyebrow">{t.countdown.lineup}</p>
          <ul className="dealt">
            {table.categories.map((id, index) => {
              const tint = categoryMotif(id).tint
              return (
                <li key={id} style={{ '--i': index, background: `var(--${tint})`, color: `var(--${onTint(tint)})` } as CSSProperties}>
                  <span className="dealt-tile">
                    <CategoryIcon categoryId={id} tint={onTint(tint)} className="dealt-shape" />
                    <span>{categoryText(t, id).label}</span>
                  </span>
                </li>
              )
            })}
          </ul>
          <ol className="race duel-launch__players" aria-label={t.duel.table}>
            {table.seats.map((seat, index) => (
              <li key={seat.id} className={`race-entry${index === table.myIndex ? ' race-entry--me' : ''}`} style={{ '--i': index, ...seatStyle(index) } as CSSProperties}>
                <Avatar choice={seat.avatar} size="sm" />
                <span className="race-name">{nameOf(seat, t.duel.you, index === table.myIndex)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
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
        raceVeiled={mine.remaining <= DUEL_VEIL_SECONDS}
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
 * Ma partie est finie, pas celle des autres : ni score ni classement, le
 * suspense tient jusqu'au récap — seulement les secondes qu'il reste aux
 * autres. Silence et Retardataire peuvent les prolonger un peu : passé zéro,
 * l'écran dit seulement que c'est presque fini.
 */
export function Waiting({ table }: { table: DuelTable }) {
  const t = useT()
  const duel = table.duel!
  // Le chrono de celui qui a le plus de temps : c'est lui que la table attend.
  const left = Math.ceil(longestClock(duel, table.at))
  useEffect(() => {
    if (left > 0 && left <= 3) sound.beat()
  }, [left])
  return (
    <main className="stage stage--duel">
      <Cut table={table} />
      <div className="sheet duel-waiting">
        <p className="eyebrow">{t.duel.title}</p>
        <h1 className="duel-title">{t.duelSync.waitingTitle}</h1>
        <p className="note">{left > 0 ? t.duelSync.waitingLead : t.duelSync.waitingLate}</p>
        <p className={`duel-waiting__clock${left <= 3 ? ' duel-waiting__clock--late' : ''}`} key={left <= 3 ? left : 'calm'} aria-live="polite">
          {left > 0 ? t.duelSync.secondsLeft(left) : null}
          {left > 0 ? null : (
            <span className="duel-notice__dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
        </p>
      </div>
    </main>
  )
}

/* ---------------------------------------------------- le récapitulatif - */

/** Le pouvoir derrière chaque marque d'un mot : le récap le nomme en clair. */
const MARK_POWER: Partial<Record<WordMark, PowerId>> = {
  joker: 'joker',
  magic: 'magic',
  chatter: 'chatter',
  dyslexia: 'dyslexia',
  boost: 'complication',
  latecomer: 'latecomer',
  flawless: 'flawless',
}

/** Un pouvoir qui a servi, son badge et son nom — et ce qu'il a rapporté quand le récap peut le dire. */
function PowerTag({ id, label, detail }: { id: PowerId; label?: string; detail?: string }) {
  const t = useT()
  const name = label ?? t.powers.names[id][0]
  return (
    <span className={`duel-answer__cast power--${id}`}>
      <PowerBadge id={id} />
      {detail ? `${name} · ${detail}` : name}
    </span>
  )
}

/** Une réponse du récapitulatif : le joueur, ses mots, leurs points, les pouvoirs qui les ont faits. */
function Answer({ answer, round, table, index, shared, waiting }: { answer: RecapAnswer; round: RecapRound; table: DuelTable; index: number; shared: ReadonlySet<string>; waiting: boolean }) {
  const t = useT()
  const reactions = useDuelReactions(table)
  const seat = table.seats[answer.player]
  // Magie se dit sur le mot qu'elle a fait passer ; lancée sans mot, elle se dit seule.
  const casts = answer.casts.filter((power) => power !== 'magic' || answer.words.length === 0)
  const points = answer.words.reduce((sum, word) => sum + word.points, 0)
  const best = answer.words.length > 0 && round.answers[round.answers.length - 1] === answer && round.answers.filter((one) => one.words.length > 0).length > 1
  const tags = [
    ...casts.map((power) => <PowerTag key={`cast-${power}`} id={power} label={power === 'hush' ? t.duelSync.hushed : undefined} />),
    ...(answer.words.length === 0
      ? answer.skipPowers.map((power) => (
          <PowerTag
            key={`skip-${power}`}
            id={power}
            detail={power === 'dodge' ? t.duelSync.costSeconds(DUEL_RUN_TUNING['run.dodgePenalty']) : power === 'double-skip' ? t.duelSync.free : undefined}
          />
        ))
      : []),
  ]
  return (
    <li
      className={`duel-answer${answer.player === table.myIndex ? ' duel-answer--me' : ''}${answer.words.length === 0 ? ' duel-answer--empty' : ''}${best ? ' duel-answer--best' : ''}${waiting ? ' duel-answer--waiting' : ''}`}
      style={{ '--i': index, ...seatStyle(answer.player) } as CSSProperties}
    >
      <span className="duel-answer__face">{seat ? <Avatar choice={seat.avatar} size="sm" /> : null}</span>
      <span className="duel-answer__body">
        <small className="duel-answer__who">{nameOf(seat, t.duel.you, answer.player === table.myIndex)}</small>
        {answer.words.length === 0 ? (
          <b className="duel-answer__none">{answer.skipped ? t.duelSync.passed : t.duelSync.nothing}</b>
        ) : (
          answer.words.map((word) => (
            <Reactable key={`${word.word}-${word.at}`} target={duelWordTarget(answer.player, word)} reactions={reactions} className="duel-answer__react">
              <WordLine word={word} shared={shared.has(word.word)} />
            </Reactable>
          ))
        )}
        {tags.length > 0 ? <span className="duel-answer__casts">{tags}</span> : null}
      </span>
      {answer.words.length > 0 ? <span className="duel-answer__points">+{formatNumber(t, points)}</span> : null}
    </li>
  )
}

/** Les pouvoirs qui ont fait un mot, une fois chacun. */
function markPowers(word: DuelWord): PowerId[] {
  return [...new Set(word.marks.flatMap((mark) => (MARK_POWER[mark] ? [MARK_POWER[mark]!] : [])))]
}

function WordLine({ word, shared }: { word: DuelWord; shared: boolean }) {
  const t = useT()
  const powers = markPowers(word)
  return (
    <span className="duel-answer__line">
      <span className="duel-answer__word">
        <b>{capitalized(word.display)}</b>
        <TierTag tier={word.tier} />
        {shared ? <em className="duel-answer__shared">{t.duelSync.sameWord}</em> : null}
        {word.marks.includes('approx') && !word.marks.includes('dyslexia') && !word.marks.includes('joker') ? <em className="duel-answer__mark">{t.duelSync.approx}</em> : null}
      </span>
      {powers.length > 0 ? (
        <span className="duel-answer__casts">
          {powers.map((power) => (
            <PowerTag key={power} id={power} detail={power === 'flawless' ? t.duelSync.bonusPoints(DUEL_RUN_TUNING['run.flawlessPoints']) : undefined} />
          ))}
        </span>
      ) : null}
    </span>
  )
}

/** Les points de chacun à ce point du récapitulatif : les couples passés, puis les réponses déjà tombées. */
function recapTotals(recap: readonly RecapRound[], current: number, revealed: number, count: number): readonly number[] {
  const totals = Array.from({ length: count }, () => 0)
  recap.forEach((round, index) => {
    if (index > current) return
    const answers = index < current ? round.answers : round.answers.slice(0, revealed)
    for (const answer of answers) totals[answer.player] = (totals[answer.player] ?? 0) + answer.words.reduce((sum, word) => sum + word.points, 0)
  })
  return totals
}

/**
 * Le classement qui bouge mot par mot pendant le récap : chacun glisse à sa
 * place quand une réponse le fait passer devant — la même course que pendant
 * la partie, rejouée cette fois avec les mots.
 */
function LiveRanking({ table, totals }: { table: DuelTable; totals: readonly number[] }) {
  const t = useT()
  const order = totals.map((score, index) => ({ score, index })).sort((a, b) => b.score - a.score || a.index - b.index)
  const list = useRef<HTMLOListElement>(null)
  useFlip(list, order.map((entry) => entry.index).join(' '), 420)
  return (
    <ol className="race duel-live" aria-label={t.duelSync.liveTitle} ref={list}>
      {order.map(({ score, index }, place) => {
        const seat = table.seats[index]
        if (!seat) return null
        return (
          <li
            key={seat.id}
            data-flip={seat.id}
            className={`race-entry${index === table.myIndex ? ' race-entry--me' : ''}${place === 0 && score > 0 ? ' race-entry--lead' : ''}`}
            style={seatStyle(index)}
          >
            <span className="duel-live__place">{place + 1}</span>
            <Avatar choice={seat.avatar} size="sm" />
            <span className="race-name">{nameOf(seat, t.duel.you, index === table.myIndex)}</span>
            <span className="race-score" key={score}>
              {formatNumber(t, score)}
            </span>
          </li>
        )
      })}
    </ol>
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

  const totals = useMemo(() => recapTotals(table.recap, current, revealed, table.seats.length), [table.recap, current, revealed, table.seats.length])
  if (!round) return <Notice text={t.duelSync.loading} />
  // « Même mot » ne se dit qu'une fois le deuxième tombé : il ne gâche pas la surprise.
  const told = round.answers.slice(0, revealed).flatMap((answer) => [...new Set(answer.words.map((word) => word.word))])
  const seen = new Set(told.filter((word, index) => told.indexOf(word) !== index))
  const motif = categoryMotif(round.prompt.categoryId)
  const category = categoryText(t, round.prompt.categoryId)
  const next = timing.cards[current + 1] ?? timing.podium
  return (
    <main className="stage stage--duel">
      <Cut table={table} />
      <RematchCall table={table} />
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
        <LiveRanking table={table} totals={totals} />
        <section className="duel-card" key={round.round} style={{ '--card': `var(--${motif.tint})`, '--card-ink': `var(--${onTint(motif.tint)})` } as CSSProperties}>
          <header className="duel-card__head">
            <LetterMark letter={round.prompt.letter} motif={motif} size="md" />
            <span className="duel-card__category">
              <CategoryIcon categoryId={round.prompt.categoryId} tint={onTint(motif.tint)} className="duel-card__icon" />
              <b>{category.label}</b>
            </span>
          </header>
          <ol className="duel-card__answers">
            {/* Toutes à leur place dès que la carte tombe : la carte ne grandit pas à chaque réponse. */}
            {round.answers.map((answer, index) => (
              <Answer key={answer.player} answer={answer} round={round} table={table} index={index} shared={seen} waiting={index >= revealed} />
            ))}
          </ol>
        </section>
        <div className="duel-recap__foot">
          <button
            type="button"
            className="btn btn--ghost duel-recap__next"
            onClick={() => {
              armSound()
              sound.click()
              setAhead((value) => value + Math.max(0, next - clock))
            }}
          >
            {t.duelSync.nextCard}
          </button>
          <button
            type="button"
            className="btn btn--quiet"
            onClick={() => {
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

/**
 * Les réactions du récap, comme celles d'un défi : une touche sur un mot ouvre
 * la barre des émojis, la bulle dit qui a réagi. Elles voyagent par le journal.
 */
function useDuelReactions(table: DuelTable): RecapReactions {
  const t = useT()
  const reacting = useFeature('reactions')
  return {
    list: table.reactions.flatMap((one) =>
      (REACTIONS as readonly string[]).includes(one.emoji) ? [{ target: one.target, emoji: one.emoji as ReactionEmoji, playerId: String(one.seat) }] : [],
    ),
    myId: String(table.myIndex),
    canReact: reacting && table.myIndex >= 0,
    name: (id) => nameOf(table.seats[Number(id)], t.duel.you, Number(id) === table.myIndex),
    react: (target, emoji) => table.react(target, emoji),
  }
}

/** Un autre a lancé la revanche : l'appel à le suivre, posé sur le récap comme sur le bilan. */
function RematchCall({ table }: { table: DuelTable }) {
  const t = useT()
  const adBreaks = useFeature('adBreaks')
  if (table.mode !== 'online' || !table.rematchOpen) return null
  return (
    <aside className="duel-rematch-call" role="status">
      <b>{t.duelSync.rematchCall}</b>
      <button
        type="button"
        className="btn btn--play"
        onClick={() => {
          armSound()
          sound.go()
          funnel.note('duel', { step: 'rematch_join' })
          void host.midgame(!adBreaks).then(() => table.joinRematch())
        }}
      >
        <span>{t.duelSync.rematchJoin}</span>
        <PlayGlyph />
      </button>
    </aside>
  )
}

/** Revanche, ou la rejoindre quand un autre l'a lancée : sous le classement, et en bas du bilan. */
function RematchButton({ table, disabled = false }: { table: DuelTable; disabled?: boolean }) {
  const t = useT()
  const adBreaks = useFeature('adBreaks')
  const someoneElse = table.mode === 'online' && table.rematchOpen
  return (
    <button
      type="button"
      className="btn btn--play btn--block"
      disabled={disabled}
      onClick={() => {
        armSound()
        sound.go()
        funnel.note('duel', { step: someoneElse ? 'rematch_join' : 'rematch_open' })
        void host.midgame(!adBreaks).then(() => (someoneElse ? table.joinRematch() : table.openRematch()))
      }}
    >
      <span>{someoneElse ? t.duel.joinRematch : t.duel.rematch}</span>
      <PlayGlyph />
    </button>
  )
}

/* -------------------------------------------------------- le podium - */

/** Le temps du roulement de tambour, avant que le nom du gagnant tombe. */
const DRUM_MS = 1600

/**
 * Le résultat : « Gagnant… », un temps, puis son nom. Viennent ensuite le
 * podium, le classement complet, la course des scores seconde par seconde,
 * le détail de chaque couple, l'XP et le rang.
 */
export function Podium({ table }: { table: DuelTable }) {
  const adBreaks = useFeature('adBreaks')
  const t = useT()
  const duel = table.duel!
  const order = table.ranking
  const crowned = useMemo(() => winners(duel), [duel])
  const win = crowned.includes(table.myIndex)
  const tie = crowned.length > 1
  const [named, setNamed] = useState(() => reducedMotion())
  const [shown, setShown] = useState(() => (reducedMotion() ? order.length : 0))

  useEffect(() => {
    if (named) return
    sound.suspense(DRUM_MS / 1000)
    const timer = setTimeout(() => setNamed(true), DRUM_MS)
    return () => clearTimeout(timer)
  }, [named])
  useEffect(() => {
    if (!named) return
    const timer = setTimeout(() => sound.crowned(win), 80)
    return () => clearTimeout(timer)
  }, [named, win])
  useEffect(() => {
    if (!named || shown >= order.length) return
    const timer = setTimeout(() => setShown((current) => current + 1), shown === 0 ? 700 : 360)
    return () => clearTimeout(timer)
  }, [named, order.length, shown])
  // Les places s'allument de la dernière à la première, en montant.
  useEffect(() => {
    if (shown > 0) sound.unveil(order.length - shown)
  }, [order.length, shown])

  const done = shown >= order.length
  const someoneElse = table.mode === 'online' && table.rematchOpen
  const me = table.seats[table.myIndex]
  const steps = order.slice(0, 3)
  const champions = crowned.map((index) => table.seats[index]?.name || t.duel.you).join(' & ')
  return (
    <main className="stage stage--duel">
      <Cut table={table} />
      <RematchCall table={table} />
      <div className="sheet reveal duel-over">
        <header className={`duel-poster${win && named ? ' duel-poster--win' : ''}`}>
          {win && named ? <Burst /> : null}
          <p className="eyebrow">{tie && named ? t.duelSync.tie : t.duelSync.podiumEyebrow}</p>
          <h1 className={`duel-winner${named ? ' duel-winner--named' : ' duel-winner--drum'}`} key={named ? 'named' : 'drum'}>
            {named ? t.duelSync.winnerName(champions) : t.duelSync.winnerDrum}
          </h1>
          {/* Sa ligne est là avant le nom : le podium et le classement ne descendent pas quand il tombe. */}
          {win ? <p className={`duel-winner__you${named ? '' : ' duel-winner__you--waiting'}`}>{t.duelSync.winnerYou}</p> : null}
          <ol className={`duel-podium duel-podium--${steps.length}${named ? ' duel-podium--in' : ''}`}>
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
                </li>
              )
            })}
          </ol>
          {done ? (
            <div className="duel-over__rematch">
              <RematchButton table={table} />
            </div>
          ) : null}
          {table.ranked ? <RankShift rating={table.rating} show={done} /> : null}
          {table.payout ? <DuelXp payout={table.payout} avatar={me?.avatar ?? null} show={done} /> : null}
          {done ? (
            <>
              <ScoreRace
                standings={order.flatMap((index) => {
                  const player = duel.players[index]
                  return player ? [{ playerId: String(index), score: player.score, words: player.words.map((word) => ({ at: word.at, settled: word.points })) }] : []
                })}
                me={String(table.myIndex)}
                name={(id) => nameOf(table.seats[Number(id)], t.duel.you, Number(id) === table.myIndex)}
              />
              {table.unfound.length > 0 ? <HiddenAnswers hidden={table.unfound} budget={table.reveals} onPeek={table.peek} onAd={table.revealAd} /> : null}
              <RoundDetail table={table} />
            </>
          ) : null}
        </div>
        <div className={`stack duel-actions${done ? ' duel-actions--in' : ''}`}>
          {someoneElse ? <p className="note">{t.duel.rematchWaiting}</p> : null}
          <RematchButton table={table} disabled={!done} />
          <button type="button" className="btn btn--ghost btn--block" disabled={!done} onClick={() => void host.midgame(!adBreaks).then(() => table.leave())}>
            {t.duel.quit}
          </button>
        </div>
      </div>
    </main>
  )
}

/** Chaque couple de la partie, et ce que chacun y a fait : le détail, sous le classement. */
function RoundDetail({ table }: { table: DuelTable }) {
  const t = useT()
  const reactions = useDuelReactions(table)
  return (
    <section className="panel duel-detail">
      <p className="section-title">{t.duelSync.detailTitle}</p>
      <ol className="duel-detail__rounds">
        {table.recap.map((round) => {
          const motif = categoryMotif(round.prompt.categoryId)
          const answers = [...round.answers].reverse()
          return (
            <li key={round.round} className="duel-detail__round">
              <header className="duel-detail__head">
                <LetterMark letter={round.prompt.letter} motif={motif} size="sm" />
                <b>{categoryText(t, round.prompt.categoryId).label}</b>
              </header>
              <ul className="duel-detail__answers">
                {answers.map((answer) => {
                  const seat = table.seats[answer.player]
                  const points = answer.words.reduce((sum, word) => sum + word.points, 0)
                  return (
                    <li key={answer.player} className={answer.player === table.myIndex ? 'duel-detail__answer duel-detail__answer--me' : 'duel-detail__answer'} style={seatStyle(answer.player)}>
                      <span className="duel-detail__who">{nameOf(seat, t.duel.you, answer.player === table.myIndex)}</span>
                      <span className="duel-detail__words">
                        {answer.words.length === 0 ? (
                          <em>{answer.skipped ? t.duelSync.passed : t.duelSync.nothing}</em>
                        ) : (
                          answer.words.map((word) => (
                            <Reactable key={`${word.word}-${word.at}`} target={duelWordTarget(answer.player, word)} reactions={reactions} className="duel-detail__react">
                              <span className="duel-detail__word">
                                {capitalized(word.display)}
                                {markPowers(word).map((power) => (
                                  <PowerBadge key={power} id={power} />
                                ))}
                              </span>
                            </Reactable>
                          ))
                        )}
                        {[...answer.casts.filter((power) => power !== 'magic' || answer.words.length === 0), ...(answer.words.length === 0 ? answer.skipPowers : [])].map((power) => (
                          <PowerBadge key={`used-${power}`} id={power} />
                        ))}
                      </span>
                      <span className="duel-detail__points">{answer.words.length > 0 ? `+${formatNumber(t, points)}` : '–'}</span>
                    </li>
                  )
                })}
              </ul>
            </li>
          )
        })}
      </ol>
    </section>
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
          {poolDue ? <PoolButton onPlay={onPool!} /> : null}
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
  /** La partie classée en différé, proposée au salon tant que l'on y est seul ; la table se quitte avant. */
  onPool?(): void
  /** La table d'un ami l'attend, qu'il n'a pas rejointe faute de compte. */
  friendWaits?: boolean
}

export function DuelScreen({ lang, mode = 'online', join = null, quick = false, room = false, resume = false, onExit, onProfile, onSignIn, onPool, onTable, friendWaits = false }: DuelScreenProps) {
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
  // How far an online duel goes: the funnel's only view of it.
  useEffect(() => {
    if (mode !== 'online' || (phase !== 'lobby' && phase !== 'vote' && phase !== 'play' && phase !== 'over')) return
    funnel.note('duel', { step: phase, players: table.seats.length })
    // The table's size is read as the step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, mode])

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
  if (phase === 'lobby') {
    const pool = onPool && mode === 'online' ? () => (table.leave(), onPool()) : undefined
    return <Lobby table={table} onRules={() => setRules(true)} onSignIn={onSignIn} onPool={pool} friendWaits={friendWaits} />
  }
  if (phase === 'vote' && table.duel) return <Vote table={table} />
  if ((phase === 'reveal' || phase === 'countdown') && table.duel) return <Launch table={table} />
  if (phase === 'play' && table.duel) return <Play table={table} avatar={avatar} />
  if (phase === 'waiting' && table.duel) return <Waiting table={table} />
  if (phase === 'over' && table.duel) return <Over table={table} />
  // Un état que l'écran n'attendait pas ne doit pas enfermer le joueur.
  return <Notice text={t.duel.connecting} onBack={back} />
}
