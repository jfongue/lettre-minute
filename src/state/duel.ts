import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { availableCategoryIds, loadPacks } from '../data/packs'
import type { AvatarChoice } from '../domain/avatar'
import {
  duelCategories,
  duelPhase,
  duelPowerOpen,
  duelRanking,
  duelRecap,
  unfoundAnswers,
  duelReward,
  duelWordOf,
  overAt,
  recapTiming,
  roundOf,
  runStartsAt,
  voteEndsAt,
  DUEL_COUNTDOWN_SECONDS,
  DUEL_MAX_PLAYERS,
  DUEL_MIN_PLAYERS,
  DUEL_RULES,
  DUEL_RUN_TUNING,
  DUEL_SYNC_RULES,
  DUEL_VOTES_EACH,
  type Duel,
  type DuelReward,
  type DuelReaction,
  type RecapRound,
  type RecapTiming,
} from '../domain/duel'
import {
  botRuns,
  castMove,
  reactMove,
  driverMove,
  driverOf,
  endMove,
  mergeJournal,
  postMove,
  powersMove,
  replay,
  sameMove,
  silenceOf,
  skipMove,
  voteMove,
  withBots,
  wordMove,
  type DuelDeclaration,
  type DuelMove,
  type DuelPost,
  type DuelSetup,
} from '../domain/duelLog'
import { createRng } from '../domain/rng'
import { sharedCategoryIds } from '../domain/catalogue'
import { countPlusReveal, grantRevealAd, isPlus, playableCategoryIds, revealBudget, spendReveal, type HiddenAnswer, type RevealBudget } from '../domain/perks'
import { todayKey } from '../lib/today'
import { equipPower, equippedPowers, ownedPowers, slotsOf, type PowerId, type Spell } from '../domain/powers'
import { liveTransport, retryDelay, type LiveRing } from '../lib/live'
import { onAppActive } from '../lib/native'
import { host } from '../platform'
import { applyDuel, type Profile } from '../domain/progression'
import { hasPower, isHushed, nextPrompt, remainingSeconds, skipPenalty, submit, type Judge, type Prompt, type Run, type Verdict } from '../domain/run'
import { ownedCategoryIds } from '../domain/unlocks'
import { DEFAULT_DUEL_TUNING, duelTuning, type DuelTuning } from '../domain/tuning'
import {
  createDuelTable,
  fetchDuelCandidates,
  fetchPlayerId,
  finishDuel,
  reportDuel,
  resignDuel,
  type DuelRatingChange,
  inviteToDuel,
  joinDuel,
  joinDuelRoom,
  kickFromDuel,
  leaveDuel,
  openDuelRematch,
  postDuelMove,
  pushDuelProfile,
  setDuelPublic,
  setDuelReady,
  syncDuel,
  beatDuel,
  unstartDuel,
  type DuelSnapshot,
} from '../lib/cloud'
import { setMusic, sound } from '../lib/sound'
import { createJudge } from './judge'
import { initialSession, sessionReducer, type Cheer, type Session, type SessionAction } from './session'
import { duelPaid, loadAccount, loadAvatar, loadProfile, markDuelPaid, saveActiveDuel, saveProfile } from './storage'

/**
 * La table de duel vue d'un appareil. Le duel n'est qu'un journal de
 * déclarations que le domaine rejoue (`src/domain/duelLog.ts`) : ce fichier
 * tient ce journal, l'horloge de la table, et ma partie — la partie solo
 * partagée que chacun joue de son côté, dont chaque geste se déclare à la
 * table (`src/domain/duel.ts`).
 *
 * Deux sources pour le même déroulé :
 * - `online` : la table vit sur le serveur (0046, 0165), relue plusieurs fois
 *   par seconde, l'horloge est la sienne ;
 * - `local` : la table vit ici, contre les joueurs ordinateur, sans serveur —
 *   la page `duel.html` et la planche debug. Les joueurs ordinateur ne
 *   s'invitent plus ailleurs.
 *
 * Toute phase de l'écran se déduit de la table et de l'heure : deux appareils
 * à la même table montrent le même écran au même moment, récapitulatif compris.
 */

export interface HouseBot {
  id: string
  name: string
  avatar: AvatarChoice
  /** Le trait du joueur, lu dans le salon : le texte vient de l'i18n. */
  trait: 'fast' | 'steady' | 'sharp'
}

const avatarOf = (design: number, ground: string, shape: string, accent: string): AvatarChoice => ({ design, ground, shape, accent })

/** Les trois joueurs ordinateur de la table locale ; en ligne, ceux du serveur (`bots`) prennent leur profil par leur nom. */
export const HOUSE_BOTS: readonly HouseBot[] = [
  { id: 'maxitoon', name: 'Maxitoon', avatar: avatarOf(47, 'vert', 'creme', 'rose'), trait: 'fast' },
  { id: 'terretciel', name: 'Terretciel', avatar: avatarOf(12, 'rouge', 'jaune', 'bleu'), trait: 'steady' },
  { id: 'demontoon', name: 'Demontoon', avatar: avatarOf(73, 'bleu', 'creme', 'jaune'), trait: 'sharp' },
]

/** La place d'un joueur ordinateur de la table locale : l'un des trois de la maison. */
function localBotSeat(id: string): Seat & { seat: null; gone: false; kicked: false; seen: number } {
  const bot = HOUSE_BOTS.find((one) => one.id === id) ?? HOUSE_BOTS[0]!
  return { id, name: bot.name, avatar: bot.avatar, bot: true, trait: bot.trait, owned: 999, ready: false, seat: null, gone: false, kicked: false, seen: wall() }
}

export const MIN_TABLE = DUEL_MIN_PLAYERS
export const MAX_TABLE = DUEL_MAX_PLAYERS

/**
 * Ce que l'écran montre : le salon, le vote, les catégories gagnantes, le
 * compte à rebours, ma partie, l'attente des autres une fois la mienne finie,
 * puis le récapitulatif et le podium.
 */
export type TablePhase = 'connecting' | 'lobby' | 'vote' | 'reveal' | 'countdown' | 'play' | 'waiting' | 'over' | 'gone'
export type DuelMode = 'local' | 'online'
/** Pourquoi la table a renvoyé le joueur : l'accueil le lui dit. */
export type DuelExit = 'kicked' | 'closed' | null

const READY_GAP = 0.6
/** Une table qu'un client d'avant le duel synchro a lancée ne se rejoue plus : on la quitte. */
const OUTDATED = 'outdated'

export interface Seat {
  id: string
  name: string
  avatar: AvatarChoice
  bot: boolean
  trait?: HouseBot['trait']
  /** Combien de catégories il possède. */
  owned: number
  ready: boolean
  /** Invité, pas encore assis. */
  pending?: boolean
  /** Son Elo de duel classé et ses parties, quand le serveur les connaît. */
  rating?: number | null
  games?: number
  rank?: number | null
}

export interface Candidate {
  id: string
  name: string
  avatar: AvatarChoice
  bot: boolean
  trait?: HouseBot['trait']
}

/** Ce que le duel fini vient de rapporter au joueur, et son profil avant et après : le bilan en tire ses succès. */
export interface DuelPayout extends DuelReward {
  before: Profile
  after: Profile
}

/** Un autre joueur pendant la partie : son score, jamais ses mots. */
export interface DuelRacer {
  id: string
  name: string
  avatar: AvatarChoice
  score: number
  /** Il a fini sa partie. */
  done: boolean
}

/** Ma partie : la partie solo partagée, avec ce que son écran lit. */
export interface MyRun {
  run: Run
  draft: string
  live: Verdict | null
  cheer: Cheer | null
  /** Les secondes qu'il me reste. */
  remaining: number
  hushed: boolean
  /** Le couple suivant, sous Divination. */
  next: Prompt | null
}

export interface DuelTable {
  mode: DuelMode
  phase: TablePhase
  at: number
  /** Les joueurs de la partie, dans l'ordre des places ; au salon, ceux qui sont assis, puis les invités. */
  seats: readonly Seat[]
  myIndex: number
  host: boolean
  /** Qui l'hôte peut encore inviter. */
  candidates: readonly Candidate[]
  invite(id: string): void
  /** L'hôte retire quelqu'un du salon : joueur, joueur ordinateur ou invitation. */
  kick(id: string): void
  /** Le salon est ouvert au public : la file du matchmaking peut y asseoir ses joueurs. */
  isPublic: boolean
  canPublish: boolean
  setPublic(open: boolean): void
  /** L'XP que ce duel a payée à la fin, une seule fois par table ; null sinon. */
  payout: DuelPayout | null
  /** La table compte pour le classement du duel (0122). */
  ranked: boolean
  rating: DuelRatingResult | null
  /** Les places, dans l'ordre de la partie, dont l'appareil ne relit plus la table. */
  away: readonly number[]
  ready: Readonly<Record<string, boolean>>
  markReady(): void
  unready(): void
  /** Renoncer au départ : la table revient au salon tant que le vote n'est pas fini. */
  cancelStart(): void
  duel: Duel | null
  judge: Judge | null
  /** Ce que la table offre au vote. */
  pool: readonly string[]

  /** Mes pouvoirs, choisis au salon : ceux que je possède, ceux que je porte, combien je peux en porter. */
  owned: readonly PowerId[]
  worn: readonly PowerId[]
  slots: number
  /** Mon profil tel que le salon le montre : sans les pouvoirs fermés en duel. */
  loadout: Profile
  /** Met un pouvoir dans un emplacement, ou le vide : le même équipement que la partie seule. */
  equip(slot: number, power: PowerId | null): void

  /** Le vote : mes voix, et le temps qu'il reste. */
  votes: readonly string[]
  vote(categoryId: string): void
  voteLeft: number
  /** Les catégories que la partie joue, une fois le vote fini. */
  categories: readonly string[]
  /** Les secondes avant le départ, pendant le compte à rebours. */
  countdown: number

  mine: MyRun | null
  type(draft: string): void
  submit(auto?: boolean): void
  skip(): void
  freeLetter(): void
  /** Les autres, leur score à cette heure. */
  racers: readonly DuelRacer[]

  /** Le récapitulatif : les couples, leur horaire, et le temps écoulé depuis son ouverture — le même sur chaque appareil. */
  recap: readonly RecapRound[]
  /** Les couples que personne n'a trouvés, et le mot que le jeu y avait, sous sa bande. */
  unfound: readonly HiddenAnswer[]
  /** Les réactions sur les mots du récap, les miennes dès que je les pose. */
  reactions: readonly DuelReaction[]
  /** Réagit à un mot (`duelWordTarget`), ou retire ma réaction. */
  react(target: string, emoji: string | null): void
  /** Les révélations du jour, les mêmes qu'en fin de partie seule. */
  reveals: RevealBudget
  /** Une bande arrachée : une révélation dépensée. */
  peek(): void
  /** Une pub regardée jusqu'au bout : des révélations de plus aujourd'hui. */
  revealAd(): void
  timing: RecapTiming
  recapAt: number
  /** Les places dans l'ordre du classement. */
  ranking: readonly number[]

  error: boolean
  /** Une place de la table joue une version d'avant le duel synchro. */
  outdated: boolean
  /** La table en ligne n'a pas pu s'ouvrir : pas de compte nommé, ou pas de serveur. */
  offline: boolean
  /** La table est prise sur le serveur : une coupure se dit alors sans quitter la partie. */
  joined: boolean
  /** Dans l'app : quitter la table rend l'accueil, au lieu d'en rouvrir une. */
  embedded: boolean
  rematchOpen: boolean
  /** La table est une revanche (ou un matchmaking) : mêmes joueurs, ni place libre ni invitation. */
  kept: boolean
  leavers: readonly string[]
  openRematch(): void
  joinRematch(): void
  backToRecap(): void
  leave(): void
}

export interface DuelRatingResult {
  settled: boolean
  voided: boolean
  before: number
  after: number
  /** Mes parties classées, celle-ci comprise une fois réglée. */
  games: number
  /** Ma place au classement après la table : les dix premiers sont Maîtres. */
  rank: number | null
}

/** Une place qui ne relit plus la table depuis ce temps a perdu sa connexion. */
export const AWAY_SECONDS = 6

/** Le battement de présence en partie sous Realtime : `duel_seen` n'écrit pas plus d'une fois par seconde (0141). */
const DUEL_BEAT_MS = 2000

interface TableData {
  id: string | null
  hostId: string
  seed: number
  lang: string
  categories: readonly string[]
  status: 'lobby' | 'playing' | 'over' | 'closed'
  startedAt: number | null
  rematch: string | null
  public: boolean
  ranked: boolean
  rules: number
  /** Les réglages que la table joue, figés au lancement : chaque appareil rejoue les mêmes. */
  tuning: DuelTuning
  settled: boolean
  voided: boolean
  ratings: readonly DuelRatingChange[]
  seats: readonly (Seat & { seat: number | null; gone: boolean; kicked: boolean; seen: number })[]
  invites: readonly Seat[]
  moves: readonly DuelMove[]
  /** L'heure du serveur à la dernière relecture : la présence des places se juge à elle (`silenceOf`). */
  readAt: number | null
}

const wall = () => Date.now() / 1000

const botByName = (name: string): HouseBot | undefined => HOUSE_BOTS.find((bot) => bot.name.toLowerCase() === name.toLowerCase())

/** Les joueurs qui quittent une revanche locale : jamais tous les robots, sinon il n'y a plus de duel. */
function leaversOf(seed: number, bots: readonly string[]): readonly string[] {
  const drawn = bots.filter((_, index) => createRng((seed ^ Math.imul(index + 1, 0x6c656176)) >>> 0).next() < 0.34)
  return drawn.length >= bots.length ? drawn.slice(1) : drawn
}

function freshLocal(lang: string, me: Seat, bots: readonly string[], categories: readonly string[]): TableData {
  return {
    id: null,
    hostId: me.id,
    seed: Date.now() >>> 0,
    lang,
    categories,
    status: 'lobby',
    startedAt: null,
    rematch: null,
    public: false,
    ranked: false,
    rules: DUEL_RULES,
    tuning: duelTuning(),
    settled: false,
    voided: false,
    ratings: [],
    seats: [
      { ...me, ready: false, seat: null, gone: false, kicked: false, seen: wall() },
      ...bots.map(localBotSeat),
    ],
    invites: [],
    moves: [],
    readAt: null,
  }
}

function fromSnapshot(snapshot: DuelSnapshot): TableData {
  return {
    id: snapshot.table.id,
    hostId: snapshot.table.host,
    seed: snapshot.table.seed,
    lang: snapshot.table.lang,
    categories: snapshot.table.categories,
    status: snapshot.table.status,
    startedAt: snapshot.table.startedAt,
    rematch: snapshot.table.rematch,
    public: snapshot.table.public,
    ranked: snapshot.table.ranked,
    rules: snapshot.table.rules,
    tuning: snapshot.table.tuning ? duelTuning(snapshot.table.tuning) : DEFAULT_DUEL_TUNING,
    settled: snapshot.table.settled,
    voided: snapshot.table.voided,
    ratings: snapshot.table.ratings,
    seats: snapshot.seats.map((row) => {
      const house = row.bot && row.name ? botByName(row.name) : undefined
      return {
        id: row.player ?? '',
        name: row.name ?? '',
        avatar: row.avatar,
        bot: row.bot,
        trait: house?.trait,
        owned: row.bot ? 999 : row.owned,
        ready: row.ready,
        seat: row.seat,
        // La place d'un compte effacé reste à son rang : elle est partie, pas disparue.
        gone: row.left || row.kicked || row.player === null,
        kicked: row.kicked,
        seen: row.seen,
        rating: row.rating,
        games: row.games,
        // Le rang ne fait un Maître que si les Maîtres existent (0123).
        rank: row.masters ? row.rank : null,
      }
    }),
    invites: snapshot.invites.map((invite) => ({ id: invite.player, name: invite.name, avatar: invite.avatar, bot: false, owned: 0, ready: false, pending: true })),
    moves: snapshot.moves,
    readAt: snapshot.now || null,
  }
}

export interface DuelTableOptions {
  lang: string
  mode: DuelMode
  /** Une table où l'on a été invité ; sans elle, l'appareil en ouvre une dont il est l'hôte. */
  join?: string | null
  /** La table renvoie le joueur : expulsé, table fermée, ou départ de lui-même. */
  onExit?(reason: DuelExit): void
  /** Le profil vient de changer (XP, pouvoirs portés) : l'appelant le range à l'écran. */
  onProfile?(profile: Profile): void
  /** Table ouverte par le matchmaking : les deux joueurs sont assis, chacun se déclare prêt dès qu'il la voit. */
  quick?: boolean
  /** La table vient de la salle d'un hôte (CrazyGames) : on s'y assoit sans invitation. */
  room?: boolean
  /** Une partie en cours qu'on reprend après une coupure : la place est déjà reprise (`duel_rejoin`). */
  resume?: boolean
  /** La table où l'on est assis, à chaque changement : l'app la quitte quand la file classée trouve mieux. */
  onTable?(table: string | null): void
  /** La table sonne par Realtime (`realtime`) : le relevé ne reste que son filet. */
  realtime?: boolean
  /** Ce qui lance les pouvoirs écrits dans le champ, dans la langue du joueur. */
  spells?: Readonly<Record<Spell, readonly string[]>>
  /** Les joueurs ordinateur s'invitent : un outil de développeur, plus une offre au joueur. */
  bots?: boolean
}

export { duelPool } from './duelPool'

export function useDuelTable({ lang, mode, join = null, onExit, onProfile, quick = false, room = false, resume = false, onTable, realtime = false, spells, bots: botsOpen = false }: DuelTableOptions): DuelTable {
  const [profile, setProfile] = useState(() => loadProfile())
  const account = useMemo(() => loadAccount(), [])
  const shipped = useMemo(() => availableCategoryIds(lang), [lang])
  // A table deals what every seat can: the avant-premières stay out.
  const mine = useMemo(() => sharedCategoryIds(playableCategoryIds(profile, ownedCategoryIds(profile))).filter((id) => shipped.includes(id)), [profile, shipped])
  const [playerId, setPlayerId] = useState<string | null>(null)
  useEffect(() => {
    if (mode === 'online') void fetchPlayerId().then(setPlayerId)
  }, [mode])
  const meSeat: Seat = useMemo(
    () => ({ id: mode === 'local' ? 'me' : (playerId ?? 'me'), name: account?.name?.trim() || '', avatar: account?.avatar ?? loadAvatar(), bot: false, owned: mine.length, ready: false }),
    [account, mine.length, mode, playerId],
  )
  const myId = meSeat.id
  const exit = useRef(onExit)
  useEffect(() => {
    exit.current = onExit
  })

  const [table, setTable] = useState<TableData | null>(() => (mode === 'local' ? freshLocal(lang, meSeat, [HOUSE_BOTS[0]!.id], mine) : null))
  const [failed, setFailed] = useState(false)
  const [offline, setOffline] = useState(false)
  /** L'onglet est passé derrière : il ne mène plus la table tant qu'on ne le regarde pas. */
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden)
  const [leavers, setLeavers] = useState<readonly string[]>([])
  const [candidates, setCandidates] = useState<readonly Candidate[]>([])
  const [judge, setJudge] = useState<Judge | null>(null)
  const [at, setAt] = useState(wall)
  /** L'écart entre l'horloge du serveur et celle de l'appareil, mesuré sur l'aller-retour le plus court. */
  const offset = useRef({ value: 0, rtt: Infinity })
  const now = useCallback(() => wall() + (mode === 'online' ? offset.current.value : 0), [mode])
  const readyMarks = useRef<Record<string, number>>({})
  /** Le salon de revanche local garde la table finie pour y revenir. */
  const finished = useRef<TableData | null>(null)
  /** Un joueur du salon a une app trop ancienne pour le duel synchro. */
  const [outdated, setOutdated] = useState(false)

  // -------------------------------------------------- la source en ligne --

  const [tableId, setTableId] = useState<string | null>(null)
  /** La table où l'on est passé par une revanche : le serveur ne le dit pas sur la table neuve. */
  const [rematchId, setRematchId] = useState<string | null>(null)
  const kept = !!tableId && (rematchId === tableId || quick)
  const syncing = useRef(false)
  /** Un serveur qui ne répond plus se relit de moins en moins souvent (`retryDelay`). */
  const silence = useRef({ failures: 0, until: 0 })
  /** Un renoncement au départ périme la relecture en vol : sa réponse décrit une table qui n'existe plus. */
  const epoch = useRef(0)
  // Le journal que l'appareil connaît, lisible hors du rendu : un coup renvoyé
  // après un `stale` doit partir du journal que la relecture vient d'inscrire,
  // pas de la copie d'où l'envoi est parti.
  const journal = useRef<{ id: string | null; moves: readonly DuelMove[] }>({ id: table?.id ?? null, moves: table?.moves ?? [] })
  useEffect(() => {
    journal.current = { id: table?.id ?? null, moves: table?.moves ?? [] }
  }, [table?.id, table?.moves])

  /** Un réveil arrivé pendant une relecture : sa réponse peut précéder le coup qui a sonné. */
  const again = useRef(false)
  const sync = useCallback(async (): Promise<void> => {
    if (mode !== 'online' || !tableId) return
    if (syncing.current) {
      again.current = true
      return
    }
    syncing.current = true
    again.current = false
    const sent = wall()
    // Le journal plutôt que le rendu : une relecture enchaînée part avant que la précédente ne soit rendue.
    const after = journal.current.id === tableId ? (journal.current.moves.at(-1)?.seq ?? 0) : 0
    const seen = epoch.current
    const snapshot = await syncDuel(tableId, after)
    const back = wall()
    syncing.current = false
    if (seen !== epoch.current) return
    if (again.current && snapshot !== 'unreachable' && snapshot !== null) queueMicrotask(() => void sync())
    if (snapshot === 'unreachable') {
      const failures = silence.current.failures + 1
      silence.current = { failures, until: back + retryDelay(failures, Math.random()) }
      setOffline(true)
      return
    }
    silence.current = { failures: 0, until: 0 }
    setOffline(false)
    if (snapshot === null) {
      exit.current?.('closed')
      return
    }
    const rtt = back - sent
    if (rtt < offset.current.rtt * 1.5 || offset.current.rtt === Infinity) {
      offset.current = { value: snapshot.now - (sent + back) / 2, rtt: Math.min(rtt, offset.current.rtt) }
    }
    const fresh = fromSnapshot(snapshot)
    const merged = mergeJournal(journal.current, fresh)
    journal.current = merged
    setTable((current) => (!current || current.id !== fresh.id ? fresh : { ...fresh, moves: merged.moves }))
  }, [mode, tableId])

  // Les coups que la table n'a pas encore pris : une coupure les garde au lieu
  // de les jeter, et le retour du serveur les emporte dans l'ordre. Chacun
  // reste attaché à sa table : un « temps écoulé » resté là quand la partie
  // finissait ouvrait le journal de la revanche, en plein draft, et la figeait.
  const outbox = useRef<{ table: string; post: DuelPost }[]>([])
  const flushing = useRef(false)

  const flush = useCallback(async () => {
    if (flushing.current || mode !== 'online' || !tableId) return
    outbox.current = outbox.current.filter((queued) => queued.table === tableId)
    if (outbox.current.length === 0) return
    flushing.current = true
    const poster = {
      lastSeq: () => journal.current.moves.at(-1)?.seq ?? 0,
      movesAfter: (seq: number) => journal.current.moves.filter((one) => one.seq > seq),
      post: (one: DuelMove) => postDuelMove(tableId, one),
      read: () => sync(),
    }
    while (outbox.current.length > 0) {
      const { outcome } = await postMove(poster, outbox.current[0]!.post)
      if (outcome === 'unreachable') {
        setOffline(true)
        break
      }
      outbox.current.shift()
      // Une table close ne prendra plus rien : ce qui l'attendait part avec elle.
      if (outcome === 'closed') {
        outbox.current = outbox.current.filter((queued) => queued.table !== tableId)
        break
      }
    }
    flushing.current = false
  }, [mode, sync, tableId])

  useEffect(() => {
    if (!offline) void flush()
  }, [flush, offline])

  // Revenir à l'onglet, c'est reprendre la table : ce qu'on a manqué se relit
  // tout de suite, sans attendre le prochain battement — qui, onglet caché, est
  // étalé par le navigateur.
  useEffect(() => {
    if (mode !== 'online') return
    const look = () => {
      setHidden(document.hidden)
      if (!document.hidden) void sync()
    }
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [mode, sync])

  // Sur téléphone, l'app dit elle-même qu'elle passe derrière : la WebView ne
  // transmet pas toujours la page cachée (`onAppActive`). C'est ce qui rend la
  // règle du meneur vraie sur la plateforme du jeu, pas seulement au navigateur.
  useEffect(() => {
    if (mode !== 'online') return
    return onAppActive((active) => setHidden(!active))
  }, [mode])

  // La page s'en va pour de bon : la place se libère tout de suite, et le meneur
  // suivant n'attend pas huit secondes. Une page mise de côté (bfcache) n'est
  // pas un départ.
  useEffect(() => {
    if (mode !== 'online' || !tableId) return
    const gone = (event: PageTransitionEvent) => {
      if (!event.persisted) void leaveDuel(tableId)
    }
    window.addEventListener('pagehide', gone)
    return () => window.removeEventListener('pagehide', gone)
  }, [mode, tableId])

  // Une table neuve dont je suis l'hôte, ou celle où l'on m'a invité.
  const opened = useRef(false)
  useEffect(() => {
    if (mode !== 'online' || opened.current) return
    opened.current = true
    if (join && resume) {
      setTableId(join)
      return
    }
    if (join) {
      // Une invitation : la place se prend d'abord, la table se lit ensuite.
      void (room ? joinDuelRoom : joinDuel)(join, mine.length).then((outcome) => {
        if (outcome === 'joined') setTableId(join)
        else if (outcome === 'unreachable') setOffline(true)
        else exit.current?.(outcome === 'kicked' ? 'kicked' : 'closed')
      })
      return
    }
    void createDuelTable(lang, mine, mine.length).then((id) => {
      if (id) setTableId(id)
      else setOffline(true)
    })
  }, [join, lang, mine, mode, room, resume])

  const tableReport = useRef(onTable)
  useEffect(() => {
    tableReport.current = onTable
  })
  useEffect(() => {
    if (mode === 'online') tableReport.current?.(tableId)
  }, [mode, tableId])
  useEffect(() => () => tableReport.current?.(null), [])

  useEffect(() => {
    if (mode !== 'online') return
    void fetchDuelCandidates().then((rows) => {
      // Les joueurs ordinateur du serveur ne s'invitent plus que pour tester.
      if (rows) setCandidates(rows.filter((row) => botsOpen || !row.bot).map((row) => ({ ...row, trait: row.bot ? botByName(row.name)?.trait : undefined })))
    })
  }, [botsOpen, mode])

  // Un serveur sans `duel_seen` (0141) : la relecture reste seule à dire qui est là.
  const [beatless, setBeatless] = useState(false)
  const status = table?.status ?? 'lobby'
  useEffect(() => {
    if (mode !== 'online' || !tableId) return
    void sync()
    const every = status === 'playing' ? 450 : status === 'over' ? 2500 : 1000
    // In play `seen` must stay under DRIVER_SILENCE: the beat keeps it fresh
    // while the net stretches to 3 s; without the beat, only a read does.
    const net = status !== 'playing' ? 2500 : beatless ? 1000 : 3000
    const wake = (ring?: LiveRing) => {
      // A ring comes from a server that is back: only the plain poll waits.
      if (ring?.seq === undefined && wall() < silence.current.until) return
      // A ring for a move this device has already read costs nothing.
      if (ring?.seq && journal.current.id === tableId && ring.seq <= (journal.current.moves.at(-1)?.seq ?? 0)) return
      void sync()
    }
    const beat = () =>
      void beatDuel(tableId).then((answer) => {
        if (answer === 'missing') setBeatless(true)
      })
    return liveTransport(realtime).watch({ kind: 'duelTable', table: tableId }, wake, {
      every,
      net,
      beat: status === 'playing' && !beatless ? { run: beat, every: DUEL_BEAT_MS } : undefined,
    })
  }, [beatless, mode, realtime, status, sync, tableId])

  // L'horloge de l'écran : un battement de 100 ms, la finesse de ce que la réserve affiche.
  useEffect(() => {
    const beat = () => {
      // Ce battement ne nourrit que l'affichage : caché, ce ne sont que des réveils.
      if (!document.hidden) setAt(now())
    }
    beat()
    const timer = setInterval(beat, 100)
    return () => clearInterval(timer)
  }, [now])

  // ------------------------------------------------------- le salon --

  const me = table?.seats.find((seat) => seat.id === myId)
  const isHost = !!table && table.hostId === myId
  const present = useMemo(() => (table?.seats ?? []).filter((seat) => !seat.gone), [table?.seats])

  // La salle de l'hôte (CrazyGames) : la table où l'on est assis, que ses amis
  // du portail rejoignent tant que le salon garde une place libre.
  const roomOpen = !!table && table.id === tableId && !kept && table.status === 'lobby' && present.length + table.invites.length < MAX_TABLE
  useEffect(() => {
    if (mode === 'online' && tableId) host.rooms?.setRoom({ table: tableId, joinable: roomOpen })
  }, [mode, roomOpen, tableId])
  useEffect(() => () => host.rooms?.setRoom(null), [])

  // Expulsé, ou table fermée par son hôte : l'appareil rentre à l'accueil.
  useEffect(() => {
    if (mode !== 'online' || !table) return
    if (me?.kicked) exit.current?.('kicked')
    else if (table.status === 'closed') exit.current?.('closed')
  }, [me?.kicked, mode, table])

  // Le serveur local : les joueurs ordinateur se déclarent prêts l'un après
  // l'autre — après mon « prêt » à une table neuve, dès l'ouverture d'une
  // revanche —, et la partie part quand toute la table présente est prête.
  useEffect(() => {
    if (mode !== 'local' || !table || table.status !== 'lobby') return
    const due = !!table.rematch || !!me?.ready
    if (due) {
      let last = Math.max(at, ...Object.values(readyMarks.current))
      for (const seat of present) {
        if (!seat.bot || readyMarks.current[seat.id] !== undefined) continue
        last += READY_GAP
        readyMarks.current[seat.id] = last
      }
    }
    const late = present.find((seat) => seat.bot && !seat.ready && at >= (readyMarks.current[seat.id] ?? Infinity))
    if (late) {
      setTable((current) => current && { ...current, seats: current.seats.map((seat) => (seat.id === late.id ? { ...seat, ready: true } : seat)) })
      return
    }
    if (present.length >= MIN_TABLE && present.every((seat) => seat.ready)) {
      setTable((current) => {
        if (!current) return current
        let place = 0
        const seats = current.seats.filter((seat) => !seat.gone).map((seat) => ({ ...seat, seat: place++ }))
        return { ...current, status: 'playing', startedAt: at, rematch: null, seats }
      })
    }
  }, [at, me?.ready, mode, present, table])

  const invite = useCallback(
    (id: string) => {
      if (!table || !isHost || table.status !== 'lobby' || me?.ready || present.length + table.invites.length >= MAX_TABLE) return
      if (mode === 'local') {
        const bot = HOUSE_BOTS.find((one) => one.id === id)
        if (!bot || leavers.includes(id) || present.some((seat) => seat.id === id)) return
        delete readyMarks.current[id]
        setTable(
          (current) =>
            current && {
              ...current,
              seats: [
                ...current.seats.filter((seat) => seat.id !== id),
                { id, name: bot.name, avatar: bot.avatar, bot: true, trait: bot.trait, owned: 999, ready: false, seat: null, gone: false, kicked: false, seen: wall() },
              ],
            },
        )
        return
      }
      if (!table.id) return
      void inviteToDuel(table.id, id).then(() => void sync())
    },
    [isHost, leavers, me?.ready, mode, present, sync, table],
  )

  const kick = useCallback(
    (id: string) => {
      if (!table || !isHost || table.status !== 'lobby' || id === myId) return
      if (mode === 'local') {
        if (present.filter((seat) => seat.bot).length <= 1) return
        setTable((current) => current && { ...current, seats: current.seats.filter((seat) => seat.id !== id) })
        return
      }
      if (!table.id) return
      void kickFromDuel(table.id, id).then(() => void sync())
    },
    [isHost, mode, myId, present, sync, table],
  )

  const setMyReady = useCallback(
    (ready: boolean) => {
      if (!table || table.status !== 'lobby') return
      setTable((current) => current && { ...current, seats: current.seats.map((seat) => (seat.id === myId ? { ...seat, ready } : seat)) })
      if (mode === 'local') {
        // Une table neuve rend leur liberté aux robots ; une revanche garde ceux qui attendaient.
        if (!ready && !table.rematch) {
          readyMarks.current = {}
          setTable((current) => current && { ...current, seats: current.seats.map((seat) => (seat.bot ? { ...seat, ready: false } : seat)) })
        }
        return
      }
      if (table.id)
        void setDuelReady(table.id, ready).then((outcome) => {
          // Un joueur de la table a une app d'avant le duel synchro : elle ne partira pas.
          if (outcome === OUTDATED) setOutdated(true)
          void sync()
        })
    },
    [mode, myId, sync, table],
  )

  const canPublish = mode === 'online' && isHost && !!table?.id && table.status === 'lobby' && present.length < MAX_TABLE
  const setPublic = useCallback(
    (open: boolean) => {
      if (!canPublish || !table?.id) return
      const id = table.id
      setTable((current) => current && current.id === id ? { ...current, public: open } : current)
      void setDuelPublic(id, open).then(() => void sync())
    },
    [canPublish, sync, table?.id],
  )

  // Un adversaire trouvé par le matchmaking attend déjà : pas de salon à régler, chacun se déclare prêt une fois.
  // Une revanche de matchmaking est une table neuve : chacune reçoit son « prêt ».
  const quickReady = useRef<string | null>(null)
  useEffect(() => {
    if (!quick || mode !== 'online' || !table?.id || quickReady.current === table.id) return
    if (table.status !== 'lobby' || !me || me.ready || present.length < MIN_TABLE) return
    quickReady.current = table.id
    setMyReady(true)
  }, [me, mode, present.length, quick, setMyReady, table])

  /**
   * Renoncer au départ : la table revient au salon, personne n'a encore choisi.
   * Le serveur efface alors son journal (`duel_unstart`), et l'appareil doit
   * oublier le sien du même coup — une relecture numérotée au-delà des coups
   * neufs attendrait indéfiniment des choix qui repartent de un.
   */
  const cancelStart = useCallback(() => {
    if (!table || table.status !== 'playing') return
    if (mode === 'local') {
      readyMarks.current = {}
      setTable((current) =>
        current && { ...current, status: 'lobby', startedAt: null, moves: [], seats: current.seats.map((seat) => ({ ...seat, ready: false, seat: null })) },
      )
      return
    }
    if (!table.id) return
    const id = table.id
    void unstartDuel(id).then((outcome) => {
      if (outcome !== 'back') {
        sound.refused()
        return
      }
      epoch.current += 1
      journal.current = { id, moves: [] }
      setTable((current) => (current && current.id === id ? { ...current, moves: [] } : current))
      void sync()
    })
  }, [mode, sync, table])


  // -------------------------------------------------------- la partie --

  const players = useMemo(
    () => (table?.status === 'lobby' ? [] : (table?.seats ?? []).filter((seat) => seat.seat !== null).sort((a, b) => a.seat! - b.seat!)),
    [table?.seats, table?.status],
  )
  // Une table lancée par un client d'avant le duel synchro ne se rejoue pas : elle est perdue pour ce client.
  const stale = !!table && table.status !== 'lobby' && table.rules < DUEL_SYNC_RULES
  const fresh: DuelSetup | null =
    !table || table.startedAt === null || players.length < MIN_TABLE || stale
      ? null
      : {
          seed: table.seed,
          players: players.map((seat) => ({ id: seat.id, bot: seat.bot })),
          catalog: table.categories,
          startedAt: table.startedAt,
          rules: table.rules,
          tuning: table.tuning,
        }
  // Every poll (450 ms) rebuilds the table and its seats: keyed on what the
  // setup says, the whole journal is replayed only when a move or a seat changes.
  const setupKey = fresh && JSON.stringify(fresh)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const setup = useMemo(() => fresh, [setupKey])
  const moves = table?.moves
  const base = useMemo(() => (setup && moves ? replay(setup, moves) : null), [moves, setup])
  const myIndex = players.findIndex((seat) => seat.id === myId)
  const tableKey = table ? `${table.id ?? 'local'}:${table.seed}` : ''

  // Les dictionnaires des catégories votées, chargés dès la fin du vote : les
  // catégories montrées et le compte à rebours leur laissent le temps d'arriver.
  const voted = !!base && at >= voteEndsAt(base)
  const categoriesKey = base && voted ? duelCategories(base).join(',') : ''
  const loadingFor = useRef('')
  const [loadTry, setLoadTry] = useState(0)
  const packsLang = table?.lang
  useEffect(() => {
    if (!categoriesKey || !packsLang) return
    const key = `${packsLang}:${categoriesKey}:${loadTry}`
    if (loadingFor.current === key) return
    loadingFor.current = key
    loadPacks(packsLang, categoriesKey.split(','))
      .then((packs) => {
        if (loadingFor.current === key) setJudge(createJudge(packs, { own: {}, crowd: {} }, spells))
      })
      .catch(() => {
        if (loadingFor.current !== key) return
        if (loadTry < 2) setLoadTry((n) => n + 1)
        else setFailed(true)
      })
  }, [categoriesKey, packsLang, loadTry, spells])

  // Les parties des joueurs ordinateur, rejouées de la graine une fois les dictionnaires là.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const bots = useMemo(() => (base && judge && categoriesKey ? botRuns(base, judge) : null), [judge, categoriesKey, setupKey])
  const duel = base && bots ? withBots(base, bots, at) : base
  const gamePhase = duel ? duelPhase(duel, at) : null
  const runStart = duel ? runStartsAt(duel) : 0

  const post = useCallback(
    async (move: DuelDeclaration) => {
      if (!table) return
      if (mode === 'local') {
        setTable((current) => current && { ...current, moves: [...current.moves, { ...move, seq: (current.moves.at(-1)?.seq ?? 0) + 1, at: wall() }] })
        return
      }
      // Le coup part par la file : une table injoignable le garde au lieu de le
      // jeter, et la relecture suivante l'emporte.
      if (!table.id || table.id !== tableId) return
      const id = table.id
      if (outbox.current.some((queued) => queued.table === id && sameMove(queued.post.move, move))) return
      outbox.current.push({ table: id, post: { move, mark: table.moves.at(-1)?.seq ?? 0 } })
      await flush()
    },
    [flush, mode, table, tableId],
  )

  // Ma réaction se montre tout de suite ; le journal la confirme au battement suivant.
  const [myReactions, setMyReactions] = useState<ReadonlyMap<string, string | null>>(() => new Map())
  const react = useCallback(
    (target: string, emoji: string | null) => {
      if (myIndex < 0) return
      setMyReactions((current) => new Map(current).set(target, emoji))
      void post(reactMove(myIndex, target, emoji))
    },
    [myIndex, post],
  )
  const reactions = useMemo(() => {
    const logged = duel?.reactions ?? []
    const others = logged.filter((one) => one.seat !== myIndex || !myReactions.has(one.target))
    const mine = [...myReactions].flatMap(([target, emoji]) => (emoji ? [{ seat: myIndex, target, emoji }] : []))
    return [...others, ...mine]
  }, [duel?.reactions, myIndex, myReactions])

  // --------------------------------------------------- mes pouvoirs --

  const owned = useMemo(() => ownedPowers(profile), [profile])
  const myPowers = useMemo(() => equippedPowers(profile).filter(duelPowerOpen), [profile])
  const loadout = useMemo(() => withoutClosedPowers(profile), [profile])
  /**
   * Le salon règle les pouvoirs portés, ceux de la partie seule aussi : le même
   * équipement partout. Un pouvoir fermé en duel ne garde pas sa place quand on
   * touche aux emplacements : les numéros d'emplacement sont ceux que le salon montre.
   */
  const equip = useCallback(
    (slot: number, power: PowerId | null) => {
      if (power !== null && !duelPowerOpen(power)) return
      const next = equipPower(withoutClosedPowers(loadProfile()), slot, power)
      saveProfile(next)
      setProfile(next)
      onProfile?.(next)
    },
    [onProfile],
  )
  const powersSent = useRef('')
  useEffect(() => {
    // Une table au vivier court ne vote pas : les pouvoirs partent avant le départ, quel qu'en soit le temps.
    if ((gamePhase !== 'vote' && gamePhase !== 'reveal' && gamePhase !== 'countdown') || myIndex < 0 || powersSent.current === tableKey) return
    powersSent.current = tableKey
    if (myPowers.length > 0) void post(powersMove(myIndex, myPowers))
  }, [gamePhase, myIndex, myPowers, post, tableKey])

  // --------------------------------------------------------- le vote --

  const [myVotes, setMyVotes] = useState<{ table: string; votes: readonly string[] }>({ table: '', votes: [] })
  const declaredVotes = duel?.players[myIndex]?.votes
  const votes = useMemo(() => (myVotes.table === tableKey ? myVotes.votes : (declaredVotes ?? [])), [declaredVotes, myVotes, tableKey])
  const vote = useCallback(
    (categoryId: string) => {
      if (!duel || gamePhase !== 'vote' || myIndex < 0 || !duel.pool.includes(categoryId)) return
      const next = votes.includes(categoryId)
        ? votes.filter((id) => id !== categoryId)
        : [...(votes.length >= DUEL_VOTES_EACH ? votes.slice(1) : votes), categoryId]
      setMyVotes({ table: tableKey, votes: next })
      void post(voteMove(myIndex, next))
    },
    [duel, gamePhase, myIndex, post, tableKey, votes],
  )

  // ------------------------------------------------------- ma partie --

  const [session, dispatch] = useReducer((state: Session, action: SessionAction) => sessionReducer(state, action), profile, initialSession)
  const runFor = useRef('')
  const mineHere = runFor.current === tableKey && session.run !== null
  const elapsed = Math.max(0, at - runStart)
  const elapsedRef = useRef(elapsed)
  elapsedRef.current = elapsed
  const myPlayer = duel?.players[myIndex]
  const endedHere = useRef('')
  const myEnded = !!myPlayer && (myPlayer.endedAt !== null || myPlayer.resigned || myPlayer.timedOut || endedHere.current === tableKey)

  // Ma partie se crée au compte à rebours, dès que les dictionnaires sont là :
  // la même graine, les mêmes catégories et les mêmes réglages que tous, mes pouvoirs.
  useEffect(() => {
    if (!duel || !judge || myIndex < 0 || runFor.current === tableKey) return
    if (gamePhase !== 'countdown' && gamePhase !== 'play') return
    runFor.current = tableKey
    const declared = (myPlayer?.words.length ?? 0) + (myPlayer?.skipped.length ?? 0) + (myPlayer?.casts.length ?? 0)
    // Une partie reprise après une coupure ne se rejoue pas : ce qu'elle avait
    // déclaré reste, et elle finit là.
    if (declared > 0 && !myEnded) {
      endedHere.current = tableKey
      void post(endMove(myIndex, myPlayer?.score ?? 0, myPlayer?.reached ?? 0))
      return
    }
    lastRun.current = null
    dispatch({ type: 'ready', judge, seed: duel.seed, categoryIds: duelCategories(duel), reserve: [], challenge: { id: tableKey, powers: myPowers, tuning: DUEL_RUN_TUNING } })
    dispatch({ type: 'start' })
  }, [duel, gamePhase, judge, myEnded, myIndex, myPlayer, myPowers, post, tableKey])

  // Chaque geste de ma partie se déclare à la table : un mot, un passe, un pouvoir lancé.
  const lastRun = useRef<Run | null>(null)
  useEffect(() => {
    const before = lastRun.current
    const after = session.run
    lastRun.current = after
    if (!before || !after || before === after || myIndex < 0 || endedHere.current === tableKey) return
    for (const move of declarationsOf(myIndex, before, after, elapsedRef.current)) void post(move)
  }, [myIndex, post, session.run, tableKey])
  useEffect(() => {
    if (mineHere && lastRun.current === null) lastRun.current = session.run
  }, [mineHere, session.run])

  const run = mineHere ? session.run : null
  const remaining = run ? remainingSeconds(run, elapsed) : 0
  const hushed = !!run && gamePhase === 'play' && isHushed(run, elapsed)

  // Le zéro : un mot juste encore dans le champ compte — il a été écrit à
  // temps —, puis la fin se déclare avec le score.
  useEffect(() => {
    if (!run || !judge || gamePhase !== 'play' || remaining > 0 || endedHere.current === tableKey || myIndex < 0) return
    endedHere.current = tableKey
    let final = run
    if (session.live?.kind === 'accepted') {
      const played = submit(run, session.draft, judge, elapsed)
      if (played.verdict.kind === 'accepted') {
        for (const move of declarationsOf(myIndex, run, played.run, elapsed)) void post(move)
        final = played.run
      }
    }
    lastRun.current = null
    sound.timeUp()
    void post(endMove(myIndex, final.score, roundOf(final)))
  }, [elapsed, gamePhase, judge, myIndex, post, remaining, run, session.draft, session.live, tableKey])

  const playing = !!run && gamePhase === 'play' && !myEnded
  const type = useCallback((draft: string) => playing && dispatch({ type: 'type', draft }), [playing])
  const submitWord = useCallback((auto?: boolean) => playing && dispatch({ type: 'submit', at: elapsedRef.current, auto }), [playing])
  const skip = useCallback(() => playing && dispatch({ type: 'skip', at: elapsedRef.current }), [playing])
  const freeLetter = useCallback(() => playing && dispatch({ type: 'free-letter' }), [playing])
  const next = useMemo(() => (run && judge && hasPower(run, 'divination') ? nextPrompt(run, judge) : null), [run, judge])
  const myRun: MyRun | null = run ? { run, draft: session.draft, live: session.live, cheer: session.cheer, remaining, hushed, next } : null

  // Celui qui mène la table clôt les absents : le premier joueur présent, dans
  // l'ordre des places, qui relit encore la table.
  const driver = useMemo(
    () => (mode === 'local' ? true : driverOf(players, at, { id: myId, hidden }, table?.readAt ?? null) === myId),
    [at, hidden, mode, myId, players, table?.readAt],
  )
  useEffect(() => {
    if (!driver || !duel || table?.status !== 'playing' || gamePhase !== 'play') return
    const due = driverMove(duel, at)
    if (due) void post(due)
  }, [at, driver, duel, gamePhase, post, table?.status])

  // Tout le monde a fini : la table le sait, et ne se relit plus qu'au ralenti.
  const ended = gamePhase === 'over'
  useEffect(() => {
    if (!ended || !table || table.status !== 'playing' || !duel) return
    if (mode === 'local') setTable((current) => current && { ...current, status: 'over' })
    else if (table.id) {
      // L'ordre d'arrivée part avec la fin : c'est lui que le classement règle.
      const id = table.id
      void reportDuel(id, duelRanking(duel)).then((sent) => sent || finishDuel(id))
    }
  }, [duel, ended, mode, table])

  // La partie que je joue encore se garde sur l'appareil : fermer l'app en
  // plein duel ne la perd pas, l'accueil propose de revenir à la table.
  const activeId = mode === 'online' && table?.status === 'playing' && gamePhase !== 'over' && !!myPlayer && !myPlayer.resigned ? (table?.id ?? null) : null
  useEffect(() => {
    if (mode !== 'online' || !table) return
    saveActiveDuel(activeId)
  }, [activeId, mode, table])

  // La fin d'une table se garde au profil, une fois : l'XP d'un duel fini,
  // payée une seule fois par table sur cet appareil (`duelPaid`), et le plus
  // de couples tenus à une table de quatre ou plus.
  const [payout, setPayout] = useState<(DuelPayout & { table: string }) | null>(null)
  const closedFor = useRef('')
  useEffect(() => {
    if (!ended || !duel || !table || closedFor.current === tableKey || myIndex < 0) return
    closedFor.current = tableKey
    const before = loadProfile()
    let after = before
    const rounds = duel.players[myIndex]?.reached ?? 0
    if (duel.players.length >= 4 && rounds > before.duelRounds4) after = { ...after, duelRounds4: rounds }
    const earned = !duelPaid(tableKey) ? duelReward(duel, myIndex) : null
    if (earned) {
      markDuelPaid(tableKey)
      after = applyDuel(after, earned.xp)
      setPayout({ ...earned, before, after, table: tableKey })
    }
    if (after === before) return
    saveProfile(after)
    setProfile(after)
    onProfile?.(after)
    if (earned) void pushDuelProfile(after)
  }, [ended, duel, table, tableKey, myIndex, onProfile])

  // ------------------------------------------------------ les phases --

  const phase: TablePhase = (() => {
    if (!table) return failed || offline ? 'gone' : 'connecting'
    if (table.status === 'closed' || stale) return 'gone'
    if (table.status === 'lobby') return 'lobby'
    if (!duel || !gamePhase) return 'connecting'
    if (gamePhase === 'play' && myEnded) return 'waiting'
    return gamePhase
  })()

  // La musique suit les écrans, comme autour d'une partie seule : le menu
  // autour, le pouls pendant la partie.
  useEffect(() => {
    setMusic(phase === 'play' || phase === 'countdown' ? 'pulse' : phase === 'gone' ? null : 'menu')
  }, [phase])
  // Quitter la table, par n'importe quelle sortie, rend la musique du menu.
  useEffect(() => () => setMusic('menu'), [])
  // ------------------------------------------------------ la revanche --

  const openRematch = useCallback(() => {
    if (!table) return
    if (mode === 'local') {
      const fresh = Date.now() >>> 0
      const stayed = present.filter((seat) => seat.bot).map((seat) => seat.id)
      const gone = leaversOf(fresh, stayed)
      finished.current = table
      readyMarks.current = {}
      setLeavers(gone)
      setJudge(null)
      loadingFor.current = ''
      setTable({ ...freshLocal(lang, meSeat, stayed.filter((id) => !gone.includes(id)), mine), seed: fresh, rematch: 'open' })
      return
    }
    if (!table.id) return
    // Une seule revanche par table : qui la demande après un autre la rejoint.
    void openDuelRematch(table.id, mine.length).then(async (id) => {
      if (!id || (await joinDuel(id, mine.length)) !== 'joined') return
      setJudge(null)
      loadingFor.current = ''
      setRematchId(id)
      setTableId(id)
    })
  }, [lang, meSeat, mine, mode, present, table])

  const joinRematch = useCallback(() => {
    if (!table) return
    if (mode === 'local') return
    const next = table.rematch
    if (!next) return
    void joinDuel(next, mine.length).then((outcome) => {
      if (outcome !== 'joined') return
      setJudge(null)
      loadingFor.current = ''
      setRematchId(next)
      setTableId(next)
    })
  }, [mine.length, mode, table])

  /** Le salon de revanche locale rend la table finie, telle qu'elle était. */
  const backToRecap = useCallback(() => {
    if (mode !== 'local' || !finished.current || me?.ready) return
    setTable(finished.current)
    finished.current = null
  }, [me?.ready, mode])

  const currentId = table?.id ?? null
  const leave = useCallback(() => {
    if (mode === 'online') {
      saveActiveDuel(null)
      // En pleine partie, partir c'est abandonner : la table le sait tout de
      // suite et l'adversaire n'attend pas que ma réserve s'épuise.
      if (currentId && activeId === currentId) void resignDuel(currentId).then((outcome) => outcome === 'unreachable' && leaveDuel(currentId))
      else if (currentId) void leaveDuel(currentId)
      exit.current?.(null)
      return
    }
    if (exit.current) {
      exit.current(null)
      return
    }
    finished.current = null
    readyMarks.current = {}
    setLeavers([])
    setJudge(null)
    loadingFor.current = ''
    setTable(freshLocal(lang, meSeat, [HOUSE_BOTS[0]!.id], mine))
  }, [activeId, currentId, lang, meSeat, mine, mode])


  // Le raccourci de développement `#auto` (table locale) : la table s'ouvre
  // avec les trois joueurs ordinateur, je me déclare prêt, je vote et je joue
  // comme un robot — de quoi regarder chaque écran sans jouer une minute.
  const auto = useMemo(() => mode === 'local' && typeof location !== 'undefined' && /auto/.test(location.hash), [mode])
  const autoAt = useRef(0)
  useEffect(() => {
    if (!auto || !table) return
    if (table.status === 'lobby' && !me?.ready) {
      const missing = HOUSE_BOTS.find((bot) => !present.some((seat) => seat.id === bot.id) && !leavers.includes(bot.id))
      if (missing && !table.rematch) invite(missing.id)
      else setMyReady(true)
      return
    }
    if (!duel || myIndex < 0) return
    if (gamePhase === 'vote' && votes.length === 0 && at > duel.voteAt + 1.5) {
      vote(duel.pool[myIndex % duel.pool.length]!)
      return
    }
    if (gamePhase !== 'play' || !run || !judge || at < autoAt.current) return
    autoAt.current = at + 1.6
    const word = judge.common?.(run.prompt.categoryId, run.prompt.letter, run.used)
    if (!word) {
      skip()
      return
    }
    type(word)
    queueMicrotask(() => submitWord())
  }, [at, auto, duel, gamePhase, invite, judge, leavers, me?.ready, myIndex, present, run, setMyReady, skip, submitWord, table, type, vote, votes.length])

  // ------------------------------------------------------ ce que l'écran lit --

  const lobbySeats: readonly Seat[] = table?.status === 'lobby' ? [...present, ...(table.invites ?? [])] : players
  const ready: Record<string, boolean> = {}
  for (const seat of present) ready[seat.id] = seat.ready
  const takenIds = new Set([...present.map((seat) => seat.id), ...(table?.invites ?? []).map((seat) => seat.id)])
  const offered: readonly Candidate[] =
    mode === 'local'
      ? HOUSE_BOTS.filter((bot) => !takenIds.has(bot.id) && !leavers.includes(bot.id)).map((bot) => ({ id: bot.id, name: bot.name, avatar: bot.avatar, bot: true, trait: bot.trait }))
      : candidates.filter((candidate) => !takenIds.has(candidate.id))
  const ratingChange = table?.ratings.find((change) => change.player === myId) ?? null
  const myRow = table?.seats.find((seat) => seat.id === myId)
  const rating: DuelRatingResult | null =
    table?.ranked && (table.settled || ratingChange)
      ? {
          settled: table.settled,
          voided: table.voided,
          before: ratingChange?.before ?? myRow?.rating ?? 1000,
          after: ratingChange?.after ?? myRow?.rating ?? 1000,
          games: myRow?.games ?? 0,
          rank: myRow?.rank ?? null,
        }
      : null
  const away =
    mode === 'online' && table?.status === 'playing'
      ? players.flatMap((seat, index) => (!seat.bot && seat.id !== myId && (seat.gone || silenceOf(seat.seen, table.readAt, at) > AWAY_SECONDS) ? [index] : []))
      : []
  const racers: readonly DuelRacer[] = duel
    ? players.flatMap((seat, index) => {
        const player = duel.players[index]
        if (index === myIndex || !player) return []
        return [{ id: seat.id, name: seat.name, avatar: seat.avatar, score: player.score, done: player.endedAt !== null || player.resigned || player.timedOut }]
      })
    : []
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recap = useMemo(() => (duel && ended ? duelRecap(duel) : []), [ended, duel && ended ? duel : null])
  const unfound = useMemo(() => (duel && judge && recap.length > 0 ? unfoundAnswers(recap, duel.players, judge) : []), [recap, judge])
  const changeProfile = useCallback(
    (change: (profile: Profile, day: string) => Profile) => {
      const next = change(loadProfile(), todayKey())
      saveProfile(next)
      setProfile(next)
      onProfile?.(next)
    },
    [onProfile],
  )
  const peek = useCallback(() => changeProfile((one, day) => (isPlus(one) ? countPlusReveal(one, day) : spendReveal(one, day))), [changeProfile])
  const revealAd = useCallback(() => changeProfile(grantRevealAd), [changeProfile])
  const timing = useMemo(() => recapTiming(recap), [recap])
  const opensAt = duel ? overAt(duel) : null

  return {
    mode,
    phase,
    at,
    seats: lobbySeats,
    myIndex: table?.status === 'lobby' ? lobbySeats.findIndex((seat) => seat.id === myId) : myIndex,
    host: isHost,
    candidates: offered,
    invite,
    kick,
    isPublic: !!table?.public && table.status === 'lobby',
    canPublish,
    setPublic,
    payout: payout && payout.table === tableKey ? payout : null,
    ranked: !!table?.ranked,
    rating,
    away,
    ready,
    markReady: () => setMyReady(true),
    unready: () => setMyReady(false),
    cancelStart: () => gamePhase === 'vote' && cancelStart(),
    duel,
    judge,
    pool: table?.categories ?? mine,
    owned,
    worn: myPowers,
    slots: slotsOf(profile),
    loadout,
    equip,
    votes,
    vote,
    voteLeft: duel ? Math.max(0, voteEndsAt(duel) - at) : 0,
    categories: duel && voted ? duelCategories(duel) : [],
    countdown: duel ? Math.max(0, Math.min(DUEL_COUNTDOWN_SECONDS, runStart - at)) : 0,
    mine: myRun,
    type,
    submit: submitWord,
    skip,
    freeLetter,
    racers,
    recap,
    unfound,
    reactions,
    react,
    reveals: revealBudget(profile, todayKey(), host.unlimitedReveals),
    peek,
    revealAd,
    timing,
    recapAt: opensAt === null ? 0 : at - opensAt,
    ranking: duel ? duelRanking(duel) : [],
    error: failed || outdated,
    outdated,
    offline,
    joined: tableId !== null,
    embedded: !!onExit,
    rematchOpen: mode === 'local' ? table?.rematch === 'open' : !!table?.rematch,
    kept,
    leavers,
    openRematch,
    joinRematch,
    backToRecap,
    leave,
  }
}

/**
 * Ce qu'un geste de ma partie déclare à la table : un mot encaissé, un couple
 * passé, Silence ou Magie lancés. Le score qui suit voyage avec chacun : c'est
 * lui que la course des autres affiche.
 */
function declarationsOf(seat: number, before: Run, after: Run, at: number): DuelDeclaration[] {
  const moves: DuelDeclaration[] = []
  const found = after.found.length > before.found.length ? after.found.at(-1) : undefined
  if (after.hush && !before.hush) moves.push(castMove(seat, roundOf(before), before.prompt, 'hush', at, after.score))
  if (after.letterFreed && !before.letterFreed) moves.push(castMove(seat, roundOf(before), before.prompt, 'magic', at, after.score))
  if (found) moves.push(wordMove(seat, duelWordOf(found, before, after), after.score))
  else if (after.drawn > before.drawn) moves.push(skipMove(seat, roundOf(before), before.prompt, at, after.score, skipPowersOf(before)))
  return moves
}

/** Ce qui allège un passage, dit au récapitulatif : la sortie d'un Bavardage, la passe offerte, ou Esquive. */
function skipPowersOf(before: Run): PowerId[] {
  if (before.chatter > 0) return ['chatter']
  if (before.freeSkipReady) return ['double-skip']
  return hasPower(before, 'dodge') && skipPenalty(before) > 0 ? ['dodge'] : []
}

function withoutClosedPowers(profile: Profile): Profile {
  return { ...profile, equipped: equippedPowers(profile).filter(duelPowerOpen) }
}
