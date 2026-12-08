import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { availableCategoryIds, loadPacks } from '../data/packs'
import type { AvatarChoice } from '../domain/avatar'
import {
  draftComplete,
  draftPlayer,
  drawnShownAt,
  duelPrompt,
  duelRanking,
  duelRound,
  inspectFor,
  onlyChoice,
  openingAt,
  pickDeadline,
  reserveSeconds,
  DUEL_DEATH_PAUSE_SECONDS,
  DUEL_MAX_PLAYERS,
  DUEL_MIN_PLAYERS,
  DUEL_OPENING_SECONDS,
  duelReward,
  DUEL_RULES,
  DUEL_TUNED_RULES,
  tuningOf,
  passCost,
  type BotProfile,
  type Duel,
  type DuelReward,
} from '../domain/duel'
import { DUEL_ANNOUNCE_SECONDS, driverMove, driverOf, mergeJournal, postMove, replay, sameMove, settle, silenceOf, type DuelFact, type DuelMove, type DuelPost, type DuelSetup } from '../domain/duelLog'
import { createRng } from '../domain/rng'
import { botLevel } from '../domain/ranked'
import { sharedCategoryIds } from '../domain/catalogue'
import { playableCategoryIds } from '../domain/perks'
import { liveTransport, type LiveRing } from '../lib/live'
import { onAppActive } from '../lib/native'
import { host } from '../platform'
import { applyDuel, type Profile } from '../domain/progression'
import type { Judge, Prompt, Verdict } from '../domain/run'
import { ownedCategoryIds } from '../domain/unlocks'
import {
  createDuelTable,
  fetchDuelCandidates,
  fetchPlayerId,
  finishDuel,
  reportBotDuel,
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
import { duelPaid, loadAccount, loadAvatar, loadProfile, markDuelPaid, saveActiveDuel, saveProfile } from './storage'
import { DEFAULT_DUEL_TUNING, duelTuning, type DuelTuning } from '../domain/tuning'

/**
 * La table de duel vue d'un appareil. La partie elle-même n'est qu'un journal
 * de coups que le domaine rejoue (`src/domain/duelLog.ts`) : ce fichier tient
 * ce journal, l'horloge de la table et ce que l'appareil doit déclarer de
 * lui-même — ses propres coups, le temps écoulé de son tour, et, quand il mène
 * la table, les coups des joueurs ordinateur et les choix que le temps tranche.
 *
 * Deux sources pour le même déroulé :
 * - `online` : la table vit sur le serveur (0046), relue plusieurs fois par
 *   seconde, l'horloge est la sienne ;
 * - `local` : la table vit ici, contre les joueurs ordinateur, sans serveur — la
 *   page `duel.html`, et le repli de l'app hors ligne. Le serveur y est
 *   simulé au plus près : les robots se déclarent prêts, partent d'une
 *   revanche, le journal se numérote.
 *
 * Toute phase de l'écran se déduit de la table et de l'heure : deux appareils
 * à la même table montrent le même écran au même moment.
 */

export interface HouseBot extends BotProfile {
  name: string
  avatar: AvatarChoice
  /** Le trait du joueur, lu dans le salon : le texte vient de l'i18n. */
  trait: 'fast' | 'steady' | 'sharp'
}

const avatarOf = (design: number, ground: string, shape: string, accent: string): AvatarChoice => ({ design, ground, shape, accent })

/** Les trois joueurs ordinateur de la table locale ; en ligne, ceux du serveur (`bots`) prennent leur profil par leur nom. */
export const HOUSE_BOTS: readonly HouseBot[] = [
  { id: 'maxitoon', name: 'Maxitoon', avatar: avatarOf(47, 'vert', 'creme', 'rose'), trait: 'fast', think: [2.6, 6.5], answerChance: 0.72 },
  { id: 'terretciel', name: 'Terretciel', avatar: avatarOf(12, 'rouge', 'jaune', 'bleu'), trait: 'steady', think: [3.4, 9], answerChance: 0.8 },
  { id: 'demontoon', name: 'Demontoon', avatar: avatarOf(73, 'bleu', 'creme', 'jaune'), trait: 'sharp', think: [2.4, 7.5], answerChance: 0.88 },
]

/**
 * Le bot que la file classée lance faute d'adversaire : il ne porte que son
 * nom de bot, et joue au niveau du joueur (`botLevel`, src/domain/ranked.ts).
 */
export const LEVEL_BOT_ID = 'level-bot'
const LEVEL_BOT = { name: 'Bot', avatar: avatarOf(2, 'bleu', 'creme', 'jaune') }

/** La place d'un joueur ordinateur de la table locale : l'un des trois de la maison, ou le bot de niveau. */
function localBotSeat(id: string): Seat & { seat: null; gone: false; kicked: false; seen: number } {
  const house = HOUSE_BOTS.find((one) => one.id === id)
  const bot = house ?? LEVEL_BOT
  return { id, name: bot.name, avatar: bot.avatar, bot: true, trait: house?.trait, owned: 999, ready: false, seat: null, gone: false, kicked: false, seen: wall() }
}

/** Un joueur ordinateur du serveur qui n'a pas d'homologue local joue posément. */
const STEADY: Omit<BotProfile, 'id'> = { think: [3, 8], answerChance: 0.8 }

export const MIN_TABLE = DUEL_MIN_PLAYERS
export const MAX_TABLE = DUEL_MAX_PLAYERS

export type TablePhase = 'connecting' | 'lobby' | 'announcing' | 'draft' | 'opening' | 'play' | 'deaths' | 'over' | 'gone'
export type DuelMode = 'local' | 'online'
/** Pourquoi la table a renvoyé le joueur : l'accueil le lui dit. */
export type DuelExit = 'kicked' | 'closed' | null

/** Le draft complet reste à l'écran le temps de lire ce que le sort a ajouté. */
export const DRAFT_HOLD_SECONDS = 1.8
/** Combien de fois le chargement des dictionnaires du pool se relance avant de rendre la main au joueur. */
const DRAFT_LOAD_RETRIES = 2
/** Un juge qui manque encore ce long après l'heure d'ouverture : le chargement est perdu, on le relance. */
const OPENING_STALL_SECONDS = 6
/** Le tirage de l'ouvreur, puis son nom posé, puis trois temps : `DUEL_OPENING_SECONDS` en tout. */
export const OPENING_SPIN_SECONDS = 2.1
export const OPENING_LAND_SECONDS = 1.1
export const BEAT_SECONDS = 0.8
export const BEATS = 3
/** La dernière mort laisse lire le nom du gagnant avant le bilan. */
const LAST_DEATH_SECONDS = 3.2
const READY_GAP = 0.6
const FEED_SIZE = 3
/** Le temps qu'un conseil de draft fait frémir sa catégorie, et combien s'affichent à la fois. */
export const CHEER_SECONDS = 2.4
export const CHEERS_SHOWN = 3

export interface Seat {
  id: string
  name: string
  avatar: AvatarChoice
  bot: boolean
  trait?: HouseBot['trait']
  /** Combien de catégories il possède : le plus petit catalogue ouvre le draft. */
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
  /** L'hôte peut ouvrir ou refermer son salon : en ligne, au salon, une place libre. */
  canPublish: boolean
  setPublic(open: boolean): void
  /** L'XP que ce duel a payée à la fin, une seule fois par table ; null sinon. */
  payout: DuelPayout | null
  /** La table compte pour le classement du duel (0122). */
  ranked: boolean
  /**
   * Ce que le classement a fait de moi : null tant que la table n'est pas
   * réglée, `voided` quand les rapports ne concordaient pas.
   */
  rating: DuelRatingResult | null
  /** Les places, dans l'ordre de la partie, dont l'appareil ne relit plus la table. */
  away: readonly number[]
  /** La table joue les mots trouvés hors de son tour, et combien j'en ai encore ce tour-ci. */
  echoes: boolean
  echoesLeft: number
  /** Valider un mot pendant le tour d'un autre. */
  echo(raw: string): void
  ready: Readonly<Record<string, boolean>>
  markReady(): void
  unready(): void
  /** Renoncer au départ : la table revient au salon tant que personne n'a choisi. */
  cancelStart(): void
  duel: Duel | null
  judge: Judge | null
  pool: readonly string[]
  prompt: Prompt | null
  picker: Seat | null
  pickLeft: number
  forced: string | null
  myTurn: boolean
  myPickTurn: boolean
  /** Le draft se regarde depuis le salon : un aller-retour, pas un départ. */
  draftLobby: boolean
  showLobby(): void
  hideLobby(): void
  watching: boolean
  event: DuelFact | null
  feed: readonly DuelFact[]
  facts: readonly DuelFact[]
  /** Les catégories que d'autres conseillent au draft, la plus fraîche en tête. */
  cheers: readonly DuelFact[]
  error: boolean
  /** La table en ligne n'a pas pu s'ouvrir : pas de compte nommé, ou pas de serveur. */
  offline: boolean
  /** La table est prise sur le serveur : une coupure se dit alors sans quitter la partie. */
  joined: boolean
  /** Dans l'app : quitter la table rend l'accueil, au lieu d'en rouvrir une. */
  embedded: boolean
  /** La mise en scène d'une mort : qui est tombé, et quand elle a commencé. */
  fallen: number | null
  fallenAt: number
  /** L'heure où le tirage de l'ouvreur commence. */
  openingAt: number
  /** Combien des catégories tirées au sort sont déjà posées sur le draft. */
  drawnShown: number
  rematchOpen: boolean
  /** La table est une revanche (ou un matchmaking) : mêmes joueurs, ni place libre ni invitation. */
  kept: boolean
  leavers: readonly string[]
  openRematch(): void
  joinRematch(): void
  backToRecap(): void
  inspect(raw: string): Verdict
  /** Ce que mon champ tient : à zéro, il se valide tout seul s'il est juste. */
  hold(raw: string): void
  pick(categoryId: string): void
  /** Conseiller une catégorie à celui qui choisit, quand ce n'est pas mon tour. */
  cheer(categoryId: string): void
  play(raw: string): void
  pass(): void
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

/**
 * Les conseils encore frais d'un journal : le dernier reçu par catégorie, le
 * plus récent en tête, trois au plus. Le journal les garde tous ; c'est ici
 * que l'écran choisit ce qu'il montre.
 */
export function activeCheers(facts: readonly DuelFact[], at: number): readonly DuelFact[] {
  const byCategory = new Map<string, DuelFact>()
  for (const fact of facts) {
    if (fact.kind !== 'cheered' || !fact.cheer || at - fact.at >= CHEER_SECONDS) continue
    byCategory.set(fact.cheer, fact)
  }
  return [...byCategory.values()].sort((a, b) => b.at - a.at).slice(0, CHEERS_SHOWN)
}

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
    // Une table d'avant les règles 3, ou d'un joueur plus ancien, joue les réglages par défaut.
    tuning: snapshot.table.rules >= DUEL_TUNED_RULES && snapshot.table.tuning ? duelTuning(snapshot.table.tuning) : DEFAULT_DUEL_TUNING,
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
        // Un joueur ordinateur n'a pas de catalogue : il choisit après les joueurs.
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
  /** Le profil vient de gagner un compteur de duel : l'appelant le range à l'écran. */
  onProfile?(profile: Profile): void
  /** Table ouverte par le matchmaking : les deux joueurs sont assis, chacun se déclare prêt dès qu'il la voit. */
  quick?: boolean
  /** La table vient de la salle d'un hôte (CrazyGames) : on s'y assoit sans invitation. */
  room?: boolean
  /** Une partie en cours qu'on reprend après une coupure : la place est déjà reprise (`duel_rejoin`). */
  resume?: boolean
  /** La table locale contre le bot de niveau, lancée sans salon : l'Elo du joueur qu'il imite. */
  levelBot?: number | null
  /** Le temps des tests : la partie contre le bot de niveau compte au classement (`rankedBots`). */
  rankedBot?: boolean
  /** La table où l'on est assis, à chaque changement : l'app la quitte quand la file classée trouve mieux. */
  onTable?(table: string | null): void
  /** La table sonne par Realtime (`realtime`) : le relevé ne reste que son filet. */
  realtime?: boolean
}

export { duelPool } from './duelPool'

export function useDuelTable({ lang, mode, join = null, onExit, onProfile, quick = false, room = false, resume = false, levelBot = null, rankedBot = false, onTable, realtime = false }: DuelTableOptions): DuelTable {
  const profile = useMemo(() => loadProfile(), [])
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

  const firstBots = levelBot !== null ? [LEVEL_BOT_ID] : [HOUSE_BOTS[0]!.id]
  const [table, setTable] = useState<TableData | null>(() => (mode === 'local' ? freshLocal(lang, meSeat, firstBots, mine) : null))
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
  const pending = useRef('')
  const readyMarks = useRef<Record<string, number>>({})
  /** Le salon de revanche local garde la table finie pour y revenir. */
  const finished = useRef<TableData | null>(null)
  /** Le draft se regarde depuis le salon : un aller-retour, pas un départ. */
  const [draftLobby, setDraftLobby] = useState(false)

  // -------------------------------------------------- la source en ligne --

  const [tableId, setTableId] = useState<string | null>(null)
  /** La table où l'on est passé par une revanche : le serveur ne le dit pas sur la table neuve. */
  const [rematchId, setRematchId] = useState<string | null>(null)
  const kept = !!tableId && (rematchId === tableId || quick)
  const syncing = useRef(false)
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
      setOffline(true)
      return
    }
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
      if (rows) setCandidates(rows.map((row) => ({ ...row, trait: row.bot ? botByName(row.name)?.trait : undefined })))
    })
  }, [mode])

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
      if (table.id) void setDuelReady(table.id, ready).then(() => void sync())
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
  // Le bot de niveau n'a pas de salon : la partie part aussitôt.
  useEffect(() => {
    if (levelBot === null || mode !== 'local' || !table || table.status !== 'lobby' || table.rematch || !me || me.ready) return
    const key = `local:${table.seed}`
    if (quickReady.current === key) return
    quickReady.current = key
    setMyReady(true)
  }, [levelBot, me, mode, setMyReady, table])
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
  const fresh: DuelSetup | null =
    !table || table.startedAt === null || players.length < MIN_TABLE
      ? null
      : { seed: table.seed, playerIds: players.map((seat) => seat.id), categories: table.categories, owned: players.map((seat) => seat.owned), startedAt: table.startedAt, rules: table.rules, tuning: table.tuning }
  // Every poll (450 ms) rebuilds the table and its seats: keyed on what the
  // setup says, the whole journal is replayed only when a move or a seat changes.
  const setupKey = fresh && JSON.stringify(fresh)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const setup = useMemo(() => fresh, [setupKey])
  const moves = table?.moves
  const replayed = useMemo(() => (setup && moves ? replay(setup, moves, judge) : null), [judge, moves, setup])
  const myIndex = players.findIndex((seat) => seat.id === myId)
  const bots = useMemo(() => {
    const map: Record<number, BotProfile> = {}
    players.forEach((seat, index) => {
      if (!seat.bot) return
      if (seat.id === LEVEL_BOT_ID) {
        map[index] = { ...botLevel(levelBot ?? 800), id: seat.id }
        return
      }
      const house = mode === 'local' ? HOUSE_BOTS.find((bot) => bot.id === seat.id) : botByName(seat.name)
      map[index] = { ...(house ?? STEADY), id: seat.id }
    })
    return map
  }, [levelBot, mode, players])

  // Les dictionnaires du pool, chargés dès qu'il est complet : le tirage de
  // l'ouvreur leur laisse le temps d'arriver.
  const picks = replayed && draftComplete(replayed.duel) ? replayed.duel.picks.join(',') : replayed && replayed.duel.phase !== 'draft' ? replayed.duel.picks.join(',') : ''
  const loadingFor = useRef('')
  const [loadTry, setLoadTry] = useState(0)
  const tries = useRef(0)
  useEffect(() => {
    tries.current = loadTry
  })
  const packsLang = table?.lang
  // Pas de nettoyage qui jette la réponse : la table se relit toutes les
  // secondes, et un chargement un peu long voyait son résultat périmé sans
  // jamais être relancé — le juge n'arrivait pas, le décompte restait à 1.
  // La réponse se juge à la clé qu'elle porte, pas à l'effet qui l'a lancée.
  useEffect(() => {
    if (!picks || !packsLang) return
    const key = `${packsLang}:${picks}:${loadTry}`
    if (loadingFor.current === key) return
    loadingFor.current = key
    loadPacks(packsLang, picks.split(','))
      .then((packs) => {
        if (loadingFor.current === key) setJudge(createJudge(packs, { own: {}, crowd: {} }))
      })
      .catch(() => {
        if (loadingFor.current !== key) return
        if (loadTry < DRAFT_LOAD_RETRIES) setLoadTry((n) => n + 1)
        else setFailed(true)
      })
  }, [picks, packsLang, loadTry])

  // Le garde-fou du flux : le pool est complet, l'ouverture est passée de
  // plusieurs secondes et il n'y a toujours pas de juge — on relance le
  // chargement, puis on rend la main au joueur plutôt que de le laisser devant
  // un décompte figé.
  const stuckSince = replayed && draftComplete(replayed.duel) && !judge && replayed.duel.draftedAt !== null ? openingAt(replayed.duel) : null
  useEffect(() => {
    if (stuckSince === null) return
    const timer = setInterval(() => {
      if (now() < stuckSince + OPENING_STALL_SECONDS) return
      if (tries.current >= DRAFT_LOAD_RETRIES) setFailed(true)
      else setLoadTry(tries.current + 1)
    }, OPENING_STALL_SECONDS * 1000)
    return () => clearInterval(timer)
  }, [now, stuckSince])

  const duel = replayed ? settle(replayed.duel, judge, at) : null
  const facts = replayed?.facts ?? []

  // Les conseils encore frais : le journal les garde tous, l'écran n'en montre
  // que les derniers, une catégorie une seule fois — c'est le dernier reçu qui
  // la fait frémir.
  const cheers = useMemo(() => activeCheers(replayed?.facts ?? [], at), [at, replayed])

  const post = useCallback(
    async (move: Omit<DuelMove, 'seq' | 'at'>) => {
      if (!table) return
      if (mode === 'local') {
        setTable((current) => current && { ...current, moves: [...current.moves, { ...move, seq: (current.moves.at(-1)?.seq ?? 0) + 1, at: wall() }] })
        return
      }
      // Le coup part par la file : une table injoignable le garde au lieu de le
      // jeter, et la relecture suivante l'emporte. Le battement redemande le
      // même coup tant que la relecture ne l'a pas inscrit : il n'attend qu'une fois.
      if (!table.id || table.id !== tableId) return
      const id = table.id
      if (outbox.current.some((queued) => queued.table === id && sameMove(queued.post.move, move))) return
      outbox.current.push({ table: id, post: { move, mark: table.moves.at(-1)?.seq ?? 0 } })
      await flush()
    },
    [flush, mode, table, tableId],
  )

  // Celui qui mène la table déclare ce que personne d'autre ne déclarera : le
  // premier joueur présent, dans l'ordre des places, qui relit encore la table.
  const driver = useMemo(
    () => (mode === 'local' ? true : driverOf(players, at, { id: myId, hidden }, table?.readAt ?? null) === myId),
    [at, hidden, mode, myId, players, table?.readAt],
  )

  useEffect(() => {
    if (!replayed || !duel || table?.status !== 'playing') return
    // Mon tour vide : mon mot s'il est juste, sinon ma mort, déclarés par moi.
    const turn = duel.turn
    if (judge && duel.phase === 'play' && turn && turn.player === myIndex && at >= turn.startedAt && reserveSeconds(duel, myIndex, at) <= 0) {
      const verdict = inspectFor(duel, myIndex, pending.current, judge)
      void post(verdict.kind === 'accepted' ? { seat: myIndex, kind: 'word', payload: pending.current } : { seat: myIndex, kind: 'timeout', payload: '' })
      return
    }
    if (!driver) return
    const due = driverMove(duel, judge, at, bots)
    if (due) void post(due)
  }, [at, bots, driver, duel, judge, myIndex, post, replayed, table?.status])

  // La partie rejouée est finie : la table le sait, et ne se relit plus qu'au ralenti.
  const ended = duel?.phase === 'over'
  useEffect(() => {
    if (!ended || !table || table.status !== 'playing') return
    if (mode === 'local') setTable((current) => current && { ...current, status: 'over' })
    else if (table.id && duel) {
      // L'ordre d'arrivée rejoué part avec la fin : c'est lui que le classement
      // règle. Un serveur d'avant 0122 ne connaît que la fin seule.
      const id = table.id
      void reportDuel(id, duelRanking(duel)).then((sent) => sent || finishDuel(id))
    }
  }, [duel, ended, mode, table])

  // La partie où je suis encore vivant se garde sur l'appareil : fermer l'app
  // en plein duel ne la perd pas, l'accueil propose de la reprendre.
  const aliveHere = mode === 'online' && table?.status === 'playing' && !!duel && duel.phase !== 'over' && duel.players[myIndex]?.alive === true
  const activeId = aliveHere ? (table?.id ?? null) : null
  useEffect(() => {
    if (mode !== 'online' || !table) return
    saveActiveDuel(activeId)
  }, [activeId, mode, table])

  // La fin d'une table se garde au profil, une fois : le plus grand nombre de
  // manches tenues à quatre, que la table seule connaît, et l'XP d'un duel fini —
  // joueurs ordinateur et table d'invité comprises —, payée une seule fois par
  // table sur cet appareil (`duelPaid`) — la fin se relit à chaque battement.
  const [payout, setPayout] = useState<(DuelPayout & { table: string }) | null>(null)
  const tableKey = table ? `${table.id ?? 'local'}:${table.seed}` : ''
  const closedFor = useRef('')
  const mineAtTable = players[myIndex]
  useEffect(() => {
    if (!ended || !duel || !table || closedFor.current === tableKey) return
    closedFor.current = tableKey
    const before = loadProfile()
    let after = before
    const rounds = duelRound(duel)
    if (table.seats.length >= 4 && rounds > before.duelRounds4) after = { ...after, duelRounds4: rounds }
    const earned =
      !duelPaid(tableKey)
        ? duelReward(duel, myIndex, { present: !!mineAtTable && !mineAtTable.gone })
        : null
    if (earned) {
      markDuelPaid(tableKey)
      after = applyDuel(after, earned.xp)
      setPayout({ ...earned, before, after, table: tableKey })
    }
    if (after === before) return
    saveProfile(after)
    onProfile?.(after)
    if (earned) void pushDuelProfile(after)
  }, [ended, duel, table, tableKey, myIndex, mineAtTable, onProfile])

  // ------------------------------------------------------ les phases --

  const lastDeath = [...facts].reverse().find((fact) => fact.kind === 'dead')
  const phase: TablePhase = (() => {
    if (!table) return failed || offline ? 'gone' : 'connecting'
    if (table.status === 'closed') return 'gone'
    if (table.status === 'lobby') return 'lobby'
    if (!duel || table.startedAt === null) return 'connecting'
    // Une table du matchmaking passe l'annonce : le draft est la première chose qu'on y voit.
    if (!quick && at < table.startedAt + DUEL_ANNOUNCE_SECONDS) return 'announcing'
    if (duel.phase === 'draft') {
      if (!draftComplete(duel) || duel.draftedAt === null || at < duel.draftedAt + DRAFT_HOLD_SECONDS) return 'draft'
      return 'opening'
    }
    if (lastDeath) {
      const until = lastDeath.at + (duel.phase === 'over' ? LAST_DEATH_SECONDS : DUEL_DEATH_PAUSE_SECONDS)
      if (at < until) return 'deaths'
    }
    return duel.phase === 'over' ? 'over' : 'play'
  })()

  // La musique suit les écrans, comme autour d'une partie seule : le menu
  // autour, le pouls pendant la partie, et l'heure sonne à la fin.
  useEffect(() => {
    const around = phase === 'lobby' || phase === 'announcing' || phase === 'over' || phase === 'connecting'
    setMusic(around ? 'menu' : phase === 'play' || phase === 'deaths' ? 'pulse' : null)
    if (phase === 'over') sound.timeUp()
  }, [phase])
  // Quitter la table, par n'importe quelle sortie, rend la musique du menu : le
  // pouls de la partie (son tic-tac) ne doit pas survivre à l'écran qui l'a lancé.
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

  // ------------------------------------------------------ mes gestes --

  const myTurn = phase === 'play' && duel?.turn?.player === myIndex
  const pick = useCallback(
    (categoryId: string) => {
      if (!duel || duel.phase !== 'draft' || draftComplete(duel) || draftPlayer(duel) !== myIndex) return
      if (!duel.categories.includes(categoryId) || duel.picks.includes(categoryId)) return
      void post({ seat: myIndex, kind: 'pick', payload: categoryId })
    },
    [duel, myIndex, post],
  )

  const lastCheer = useRef({ categoryId: '', at: 0 })
  const cheer = useCallback(
    (categoryId: string) => {
      if (!duel || duel.phase !== 'draft' || draftComplete(duel) || draftPlayer(duel) === myIndex) return
      if (!duel.categories.includes(categoryId) || duel.picks.includes(categoryId)) return
      // Le même conseil répété sous le doigt ne part qu'une fois par seconde :
      // c'est un geste, pas un vote.
      if (lastCheer.current.categoryId === categoryId && at - lastCheer.current.at < 1) return
      lastCheer.current = { categoryId, at }
      void post({ seat: myIndex, kind: 'cheer', payload: categoryId })
    },
    [at, duel, myIndex, post],
  )

  const inspect = useCallback(
    (raw: string): Verdict => (duel && judge && myIndex >= 0 ? inspectFor(duel, myIndex, raw, judge) : { kind: 'empty', found: null }),
    [duel, judge, myIndex],
  )

  const echoes = !!table && table.rules >= 2
  const echoesLeft = duel?.turn ? tuningOf(duel)['duel.echoMax'] - (duel.turn.echoes ?? []).filter((one) => one === myIndex).length : 0
  const echo = useCallback(
    (raw: string) => {
      if (!duel || !judge || !echoes || phase !== 'play' || !duel.turn || duel.turn.player === myIndex || echoesLeft <= 0) return
      if (duel.players[myIndex]?.alive !== true || inspectFor(duel, myIndex, raw, judge).kind !== 'accepted') return
      void post({ seat: myIndex, kind: 'echo', payload: raw })
    },
    [duel, echoes, echoesLeft, judge, myIndex, phase, post],
  )

  const play = useCallback(
    (raw: string) => {
      if (!duel || !judge || !myTurn) return
      if (inspectFor(duel, myIndex, raw, judge).kind !== 'accepted') return
      void post({ seat: myIndex, kind: 'word', payload: raw })
    },
    [duel, judge, myIndex, myTurn, post],
  )

  const pass = useCallback(() => {
    if (!duel || !myTurn) return
    if (reserveSeconds(duel, myIndex, at) < passCost(duel, at)) return
    void post({ seat: myIndex, kind: 'pass', payload: '' })
  }, [at, duel, myIndex, myTurn, post])

  const hold = useCallback((raw: string) => {
    pending.current = raw
  }, [])

  // Le raccourci de développement `#auto` (table locale) : la table s'ouvre
  // avec les trois joueurs ordinateur, je me déclare prêt, je choisis et je valide
  // comme un robot — de quoi regarder chaque écran sans jouer trois minutes.
  const auto = useMemo(() => mode === 'local' && typeof location !== 'undefined' && /auto/.test(location.hash), [mode])
  useEffect(() => {
    if (!auto || !table) return
    if (table.status === 'lobby' && !me?.ready) {
      const missing = HOUSE_BOTS.find((bot) => !present.some((seat) => seat.id === bot.id) && !leavers.includes(bot.id))
      if (missing && !table.rematch) invite(missing.id)
      else setMyReady(true)
      return
    }
    if (!duel || myIndex < 0) return
    if (duel.phase === 'draft' && !draftComplete(duel) && draftPlayer(duel) === myIndex && !onlyChoice(duel) && at > duel.pickSince + 1.2) {
      const choice = duel.categories.find((id) => !duel.picks.includes(id))
      if (choice) pick(choice)
      return
    }
    const turn = duel.turn
    if (judge && duel.phase === 'play' && turn?.player === myIndex && at >= turn.startedAt + 1.4) {
      const word = judge.common?.(turn.prompt.categoryId, turn.prompt.letter, duel.players[myIndex]?.used ?? [])
      if (word) play(word)
      else pass()
    }
  }, [at, auto, duel, invite, judge, leavers, me?.ready, myIndex, pass, pick, play, present, setMyReady, table])

  // ------------------------------------------------------ ce que l'écran lit --

  const lobbySeats: readonly Seat[] = table?.status === 'lobby' ? [...present, ...(table.invites ?? [])] : players
  const drafting = duel && duel.phase === 'draft' && !draftComplete(duel)
  const picker = drafting && phase === 'draft' ? (players[draftPlayer(duel)] ?? null) : null
  // Le salon ne retient personne : dès que c'est à moi de choisir, le draft
  // reprend l'écran — et un draft qui n'est plus là referme la vue.
  useEffect(() => {
  if (!draftLobby) return
  if (phase !== 'draft' || (picker && picker.id === myId)) setDraftLobby(false)
  }, [draftLobby, myId, phase, picker])
  const showLobby = useCallback(() => setDraftLobby(true), [])
  const hideLobby = useCallback(() => setDraftLobby(false), [])
  const feed = facts.filter((fact) => fact.kind !== 'picked' && fact.kind !== 'cheered').slice(-FEED_SIZE).reverse()
  const ready: Record<string, boolean> = {}
  for (const seat of present) ready[seat.id] = seat.ready
  const takenIds = new Set([...present.map((seat) => seat.id), ...(table?.invites ?? []).map((seat) => seat.id)])
  const offered: readonly Candidate[] =
    mode === 'local'
      ? HOUSE_BOTS.filter((bot) => !takenIds.has(bot.id) && !leavers.includes(bot.id)).map((bot) => ({ id: bot.id, name: bot.name, avatar: bot.avatar, bot: true, trait: bot.trait }))
      : candidates.filter((candidate) => !takenIds.has(candidate.id))
  const opensAt = duel ? openingAt(duel) : null
  const drawnShown = duel ? drawnShownAt(duel, at) : 0
  // La partie contre le bot de niveau : son issue part au classement une fois, à la fin.
  const botRanked = mode === 'local' && levelBot !== null && rankedBot
  const [botResult, setBotResult] = useState<{ table: string; rating: DuelRatingResult | null } | null>(null)
  const botReported = useRef('')
  const reportBot = useCallback(
    (won: boolean, key: string) => {
      if (!botRanked || botReported.current === key) return
      botReported.current = key
      setBotResult({ table: key, rating: null })
      void reportBotDuel(won).then((result) =>
        setBotResult(
          result
            ? { table: key, rating: { settled: true, voided: false, before: result.before, after: result.after, games: result.games, rank: result.masterRank } }
            : { table: key, rating: { settled: true, voided: true, before: 0, after: 0, games: 0, rank: null } },
        ),
      )
    },
    [botRanked],
  )
  useEffect(() => {
    if (!botRanked || !ended || !duel) return
    reportBot(duelRanking(duel)[0] === myIndex, tableKey)
  }, [botRanked, duel, ended, myIndex, reportBot, tableKey])
  const botRating = botResult && botResult.table === tableKey ? botResult : null
  // Quitter la partie contre le bot avant la fin, c'est la perdre : sinon on fuirait chaque défaite.
  const runningBot = useRef({ playing: false, key: '' })
  runningBot.current = { playing: botRanked && table?.status === 'playing' && !ended, key: tableKey }
  useEffect(
    () => () => {
      const running = runningBot.current
      if (running.playing && botReported.current !== running.key) {
        botReported.current = running.key
        void reportBotDuel(false)
      }
    },
    [],
  )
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
    ranked: !!table?.ranked || (botRanked && !!botRating && !(botRating.rating?.voided ?? false)),
    rating: botRating ? botRating.rating : rating,
    away,
    echoes,
    echoesLeft,
    echo,
    ready,
    markReady: () => setMyReady(true),
    unready: () => setMyReady(false),
    cancelStart,
    draftLobby,
    showLobby,
    hideLobby,
    duel,
    judge,
    pool: table?.categories ?? mine,
    prompt: (duel ? duelPrompt(duel) : null) ?? replayed?.lastPrompt ?? null,
    picker,
    pickLeft: picker && duel ? Math.max(0, Math.min(pickDeadline(duel) - at, tuningOf(duel)['duel.pickSeconds'])) : 0,
    forced: drafting ? onlyChoice(duel) : null,
    myTurn,
    myPickTurn: !!picker && picker.id === myId,
    watching: phase === 'play' && !!duel?.turn && duel.turn.player !== myIndex,
    event: feed[0] ?? null,
    feed,
    facts,
    cheers,
    error: failed,
    offline,
    joined: tableId !== null,
    embedded: !!onExit,
    fallen: phase === 'deaths' && lastDeath ? lastDeath.player : null,
    fallenAt: lastDeath?.at ?? 0,
    openingAt: opensAt === null ? 0 : opensAt - DUEL_OPENING_SECONDS + DRAFT_HOLD_SECONDS,
    drawnShown,
    rematchOpen: mode === 'local' ? table?.rematch === 'open' : !!table?.rematch,
    kept,
    leavers,
    openRematch,
    joinRematch,
    backToRecap,
    inspect,
    hold,
    pick,
    cheer,
    play,
    pass,
    leave,
  }
}
