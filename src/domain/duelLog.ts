/**
 * Une table de duel se résume à un journal de déclarations datées : chaque
 * appareil le rejoue par `duel.ts` et obtient le même duel. Ce fichier dit
 * comment une déclaration s'écrit et se lit (une charge courte, sous la limite
 * du serveur), comment le journal se rejoue, ce que le meneur doit déclarer —
 * la clôture d'un absent —, et comment la partie d'un joueur ordinateur se
 * rejoue de la graine sur chaque appareil, sans rien écrire au serveur.
 *
 * Les heures sont celles de l'horloge de la table, en secondes : celle du
 * serveur en ligne, celle de l'appareil seul.
 */
import { playBot } from './bot'
import {
  absentAt,
  applyEvent,
  createDuel,
  duelCategories,
  runStartsAt,
  type Duel,
  type DuelEvent,
  type DuelWord,
  type WordMark,
} from './duel'
import { isPowerId, type PowerId } from './powers'
import type { RarityTier } from './rarity'
import type { Judge, Prompt } from './run'
import type { DuelTuning } from './tuning'

/** Le temps de lire la règle du vote avant qu'il s'ouvre. */
export const DUEL_ANNOUNCE_SECONDS = 2.4

/** Le silence au-delà duquel un appareil ne relit plus la table : il ne mène plus. */
export const DRIVER_SILENCE = 4

/** La plus longue charge que le serveur garde (0165). */
export const DUEL_PAYLOAD_MAX = 240

export type DuelMoveKind = 'vote' | 'powers' | 'word' | 'skip' | 'cast' | 'end' | 'timeout' | 'resign' | 'react'

export interface DuelMove {
  seq: number
  /** La place du joueur que le coup concerne. */
  seat: number
  kind: DuelMoveKind
  payload: string
  at: number
}

export interface DuelSetup {
  seed: number
  /** Les joueurs dans l'ordre des places. */
  players: readonly { id: string; bot?: boolean }[]
  /** Ce que la table offre au vote. */
  catalog: readonly string[]
  /** L'heure où la table s'est lancée. */
  startedAt: number
  rules?: number
  tuning?: DuelTuning
}

/** La table au lancement : le vote s'ouvre après l'annonce de sa règle. */
export function startDuel(setup: DuelSetup): Duel {
  return createDuel({ seed: setup.seed, players: setup.players, catalog: setup.catalog, voteAt: setup.startedAt + DUEL_ANNOUNCE_SECONDS, rules: setup.rules, tuning: setup.tuning })
}

// ------------------------------------------------------- l'écriture d'un coup --

const TIERS: readonly RarityTier[] = ['courant', 'peu commun', 'rare', 'très rare']
const MARKS: Readonly<Record<WordMark, string>> = { joker: 'j', magic: 'm', chatter: 'c', approx: 'a', dyslexia: 'd', boost: 'b', latecomer: 'l', flawless: 'f' }
const round1 = (seconds: number) => Math.round(seconds * 10) / 10

/** Ce qu'un appareil déclare de sa propre partie, avant que le journal lui donne un numéro. */
export type DuelDeclaration = Omit<DuelMove, 'seq' | 'at'>

export function voteMove(seat: number, votes: readonly string[]): DuelDeclaration {
  return { seat, kind: 'vote', payload: votes.join(',') }
}

export function powersMove(seat: number, powers: readonly PowerId[]): DuelDeclaration {
  return { seat, kind: 'powers', payload: powers.join(',') }
}

/** Un mot : le couple, le mot rangé et affiché (tronqué si la charge déborde), ses points et le score qui suit. */
export function wordMove(seat: number, word: DuelWord, score: number): DuelDeclaration {
  const body = (key: string, display: string) =>
    JSON.stringify({
      r: word.round,
      c: word.prompt.categoryId,
      l: word.prompt.letter,
      w: key,
      d: display,
      p: word.points,
      t: TIERS.indexOf(word.tier),
      x: round1(word.at),
      f: word.marks.map((mark) => MARKS[mark]).join(''),
      s: score,
    })
  let payload = body(word.word, word.display)
  // Un nom démesuré passe tronqué : le récapitulatif n'en montre pas plus.
  if (payload.length > DUEL_PAYLOAD_MAX) payload = body(word.word.slice(0, 48), word.display.slice(0, 48))
  return { seat, kind: 'word', payload }
}

export function skipMove(seat: number, round: number, prompt: Prompt, at: number, score: number, powers: readonly PowerId[] = []): DuelDeclaration {
  return { seat, kind: 'skip', payload: JSON.stringify({ r: round, c: prompt.categoryId, l: prompt.letter, x: round1(at), s: score, u: powers }) }
}

export function castMove(seat: number, round: number, prompt: Prompt, power: PowerId, at: number, score: number): DuelDeclaration {
  return { seat, kind: 'cast', payload: JSON.stringify({ r: round, c: prompt.categoryId, l: prompt.letter, p: power, x: round1(at), s: score }) }
}

/** Une réaction sur un mot du récapitulatif ; `null` la retire. */
export function reactMove(seat: number, target: string, emoji: string | null): DuelDeclaration {
  return { seat, kind: 'react', payload: JSON.stringify({ t: target.slice(0, 160), e: emoji ?? '' }) }
}

export function endMove(seat: number, score: number, reached: number): DuelDeclaration {
  return { seat, kind: 'end', payload: JSON.stringify({ s: score, r: reached }) }
}

// -------------------------------------------------------- la lecture d'un coup --

type Fields = Record<string, unknown>
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const str = (value: unknown): string => (typeof value === 'string' ? value : '')

function parse(payload: string): Fields | null {
  try {
    const value: unknown = JSON.parse(payload)
    return value && typeof value === 'object' ? (value as Fields) : null
  } catch {
    return null
  }
}

const promptOf = (fields: Fields): Prompt => ({ categoryId: str(fields.c), letter: str(fields.l) })

/**
 * Un coup du journal tel que le domaine le rejoue. La charge vient d'un autre
 * appareil, par le serveur qui ne la lit pas : une charge illisible ne vaut
 * rien plutôt que de casser le rejeu.
 */
export function eventOf(move: DuelMove): DuelEvent | null {
  const base = { seat: move.seat, at: move.at }
  switch (move.kind) {
    case 'vote':
      return { ...base, event: { kind: 'vote', votes: move.payload ? move.payload.split(',') : [] } }
    case 'powers':
      return { ...base, event: { kind: 'powers', powers: move.payload.split(',').filter(isPowerId) } }
    case 'timeout':
      return { ...base, event: { kind: 'timeout' } }
    case 'resign':
      return { ...base, event: { kind: 'resign' } }
  }
  const fields = parse(move.payload)
  if (!fields) return null
  switch (move.kind) {
    case 'word': {
      const flags = str(fields.f)
      const word: DuelWord = {
        round: num(fields.r),
        prompt: promptOf(fields),
        word: str(fields.w),
        display: str(fields.d) || str(fields.w),
        points: num(fields.p),
        tier: TIERS[num(fields.t)] ?? 'courant',
        at: num(fields.x),
        marks: (Object.keys(MARKS) as WordMark[]).filter((mark) => flags.includes(MARKS[mark])),
      }
      return { ...base, event: { kind: 'word', word, score: num(fields.s) } }
    }
    case 'skip':
      return { ...base, event: { kind: 'skip', round: num(fields.r), prompt: promptOf(fields), at: num(fields.x), score: num(fields.s), powers: Array.isArray(fields.u) ? fields.u.filter((one): one is PowerId => typeof one === 'string' && isPowerId(one)) : [] } }
    case 'cast': {
      const power = str(fields.p)
      if (!isPowerId(power)) return null
      return { ...base, event: { kind: 'cast', cast: { round: num(fields.r), prompt: promptOf(fields), power, at: num(fields.x) }, score: num(fields.s) } }
    }
    case 'end':
      return { ...base, event: { kind: 'end', score: num(fields.s), reached: num(fields.r) } }
    case 'react':
      return str(fields.t) ? { ...base, event: { kind: 'react', target: str(fields.t), emoji: str(fields.e) || null } } : null
  }
}

// ------------------------------------------------------------------ le rejeu --

/** Rejoue le journal dans l'ordre, puis les parties des joueurs ordinateur jusqu'à cette heure. */
export function replay(setup: DuelSetup, moves: readonly DuelMove[], bots: BotRuns | null = null, at = Infinity): Duel {
  let duel = startDuel(setup)
  for (const move of moves) {
    const event = eventOf(move)
    if (event) duel = applyEvent(duel, event)
  }
  return bots ? withBots(duel, bots, at) : duel
}

/** Le seul coup qu'un meneur déclare : la clôture d'un joueur dont la partie aurait dû finir. */
export function driverMove(duel: Duel, at: number): DuelDeclaration | null {
  if (at < absentAt(duel)) return null
  const seat = duel.players.findIndex((player) => !player.bot && player.endedAt === null && !player.resigned && !player.timedOut)
  return seat < 0 ? null : { seat, kind: 'timeout', payload: '' }
}

// ----------------------------------------------------- les joueurs ordinateur --

/** La partie de chaque joueur ordinateur, rejouée de la graine : par place, ses coups datés depuis son départ. */
export type BotRuns = ReadonlyMap<number, readonly DuelEvent['event'][] & { readonly times: readonly number[] }>

/**
 * Les parties des joueurs ordinateur, une fois les catégories votées et leurs
 * dictionnaires chargés : `playBot` sur la graine du duel, comme pour un défi.
 * Chaque appareil les rejoue à l'identique — aucun ne les écrit au serveur.
 * Ils ne votent pas et ne portent aucun pouvoir.
 */
export function botRuns(duel: Duel, judge: Judge): BotRuns {
  const categories = duelCategories(duel)
  const runs = new Map<number, DuelEvent['event'][] & { times: number[] }>()
  duel.players.forEach((player, seat) => {
    if (!player.bot) return
    const run = playBot(duel.seed, categories, player.id, judge)
    const events = Object.assign([] as DuelEvent['event'][], { times: [] as number[] })
    let score = 0
    let words = 0
    run.settled.forEach((settled, round) => {
      if (settled.passed) {
        const at = run.found[words]?.at ?? run.found.at(-1)?.at ?? 0
        events.push({ kind: 'skip', round, prompt: settled.prompt, at, score, powers: [] })
        events.times.push(at)
        return
      }
      const found = run.found[words]
      words += 1
      if (!found) return
      score += found.points
      events.push({ kind: 'word', word: { round, prompt: found.prompt, word: found.word, display: found.display, points: found.points, tier: found.tier, at: found.at, marks: [] }, score })
      events.times.push(found.at)
    })
    events.push({ kind: 'end', score, reached: run.settled.length })
    events.times.push(run.tuning['run.seconds.solo'])
    runs.set(seat, events)
  })
  return runs
}

/** Le duel avec ce que les joueurs ordinateur avaient joué à cette heure de la table. */
export function withBots(duel: Duel, bots: BotRuns, at: number): Duel {
  const start = runStartsAt(duel)
  let next = duel
  for (const [seat, events] of bots) {
    events.forEach((event, index) => {
      const when = start + (events.times[index] ?? 0)
      if (when <= at) next = applyEvent(next, { seat, at: when, event })
    })
  }
  return next
}

// -------------------------------------------------------- l'envoi d'un coup --

/** Ce que le serveur répond d'un coup : le reste n'est pas de son ressort. */
export type DuelPostOutcome = 'ok' | 'stale' | 'closed' | 'forbidden' | 'unreachable'

export interface DuelPoster {
  /** Le dernier numéro du journal que cet appareil connaît. */
  lastSeq(): number
  /** Ce qui est inscrit après ce numéro : ce qui dit si un envoi sans réponse est passé. */
  movesAfter(seq: number): readonly DuelMove[]
  post(move: DuelMove): Promise<DuelPostOutcome>
  /** Relit la table : c'est elle qui donne le numéro suivant. */
  read(): Promise<void>
}

export interface DuelPost {
  /** Le coup, sans son numéro ni son heure : le serveur les pose. */
  move: Omit<DuelMove, 'seq' | 'at'>
  /** Le dernier numéro connu avant le premier envoi : ce qui vient après lui vient de cet envoi. */
  mark: number
}

export interface DuelPosted {
  outcome: DuelPostOutcome
  /** Le numéro visé par le dernier essai. */
  seq: number
}

/** Combien de fois un coup perdu à la course au numéro se renvoie. */
export const DUEL_POST_TRIES = 3

/**
 * Un coup part au numéro que la table attend, et deux appareils peuvent viser
 * le même : le second répond `stale` — le serveur n'a rien écrit —, on relit et
 * on renvoie au numéro suivant. Une réponse perdue en chemin, elle, laisse le
 * coup inscrit : la relecture le retrouve après la marque, et on ne le rejoue
 * pas. Un `unreachable` rend la main sans rien jeter : c'est à l'appelant de
 * garder le coup et de le renvoyer avec la même marque.
 */
export async function postMove(poster: DuelPoster, post: DuelPost, tries = DUEL_POST_TRIES): Promise<DuelPosted> {
  let seq = poster.lastSeq() + 1
  for (let attempt = 0; attempt < tries; attempt += 1) {
    seq = poster.lastSeq() + 1
    const outcome = await poster.post({ ...post.move, seq, at: 0 })
    if (outcome !== 'stale' && outcome !== 'unreachable') return { outcome, seq }
    await poster.read()
    if (poster.movesAfter(post.mark).some((one) => sameMove(one, post.move))) return { outcome: 'ok', seq }
    if (outcome === 'unreachable') return { outcome, seq }
  }
  return { outcome: 'stale', seq }
}

/** Deux coups du même siège, de même sorte et de même charge : le même coup. */
export function sameMove(one: Omit<DuelMove, 'seq' | 'at'>, move: Omit<DuelMove, 'seq' | 'at'>): boolean {
  return one.seat === move.seat && one.kind === move.kind && one.payload === move.payload
}

/**
 * Combien de temps sans relire avant que ce qu'on sait des places ne vieillisse :
 * le filet de Realtime en partie (3 s) et un aller-retour.
 */
export const DUEL_READ_GRACE = 4

/**
 * Depuis combien de temps une place se tait, vue d'un appareil : son silence à
 * la dernière relecture (`readAt`, heure du serveur), qui ne vieillit qu'une
 * fois `DUEL_READ_GRACE` passé sans relire. Entre deux relectures l'appareil
 * ne sait rien de neuf, et faire vieillir `seen` à l'horloge croirait partis
 * des joueurs qui battent toujours. Sans relecture connue, l'horloge seule.
 */
export function silenceOf(seen: number, readAt: number | null, at: number): number {
  if (readAt === null) return at - seen
  return readAt - seen + Math.max(0, at - readAt - DUEL_READ_GRACE)
}

/**
 * Le meneur : le premier joueur présent, dans l'ordre des places, qui relit
 * encore la table. La main passe au suivant dès que celui-ci part (`gone`) ou se
 * tait depuis `DRIVER_SILENCE` — donc dès que le meneur quitte la table. Un
 * onglet caché ne mène pas non plus : personne ne le regarde, il ne déclarerait
 * rien tant que le joueur est ailleurs.
 */
export function driverOf(
  seats: readonly { id: string; bot: boolean; gone: boolean; seen: number }[],
  at: number,
  mine: { id: string; hidden: boolean },
  readAt: number | null = null,
): string | null {
  const awake = seats.filter(
    (seat) => !seat.bot && !seat.gone && silenceOf(seat.seen, readAt, at) < DRIVER_SILENCE && !(mine.hidden && seat.id === mine.id),
  )
  return awake[0]?.id ?? null
}

/**
 * Le journal d'un appareil après une relecture : les coups nouveaux à la suite,
 * sans doublon de numéro, et la même référence quand rien n'est nouveau — c'est
 * ce qui évite de rejouer la partie à chaque battement de la relecture. Une
 * autre table (une revanche) rend son journal entier : ses numéros repartent
 * de un.
 */
export function mergeJournal(
  known: { id: string | null; moves: readonly DuelMove[] },
  fresh: { id: string | null; moves: readonly DuelMove[] },
): { id: string | null; moves: readonly DuelMove[] } {
  const same = known.id === fresh.id
  const seqs = new Set((same ? known.moves : []).map((move) => move.seq))
  const added = fresh.moves.filter((move) => !seqs.has(move.seq))
  if (added.length === 0 && same) return { id: fresh.id, moves: known.moves }
  return { id: fresh.id, moves: [...(same ? known.moves : []), ...added].sort((a, b) => a.seq - b.seq) }
}
