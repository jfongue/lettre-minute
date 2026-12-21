/**
 * Le duel en direct, règles 5 : deux à huit joueurs lancent la même partie
 * solo à la même seconde. Même graine, mêmes catégories — votées par la table
 * —, donc la même suite de couples : le couple n° k de l'un est celui de tous,
 * et chacun y avance à son rythme, ses pouvoirs avec lui. Le barème est celui
 * du solo, sans érosion — le juge du duel ne connaît ni l'usage du joueur ni
 * celui de la foule —, et le plus haut score gagne.
 *
 * Le domaine ne joue pas les parties : chaque appareil joue la sienne avec les
 * règles de `run.ts` et déclare ce qu'elle a fait (un mot, un passe, un
 * pouvoir, la fin), avec le numéro du couple et son score. Le duel n'est que
 * le recueil de ces déclarations, rejouable sans dictionnaire : la course des
 * scores, le classement et le récapitulatif en découlent. Toutes ses heures —
 * vote, départ, fin, révélation du récapitulatif — sont celles de l'horloge
 * de la table, passées de l'extérieur : rejouer les mêmes coups aux mêmes
 * heures redonne le même duel sur chaque appareil.
 */
import type { PowerId } from './powers'
import { BARRED_POWERS } from './challenge'
import type { RarityTier } from './rarity'
import { createRng, shuffled } from './rng'
import { promptKey, type Judge, type KeptWord, type Prompt, type Run } from './run'
import type { HiddenAnswer } from './perks'
import { DEFAULT_DUEL_TUNING as D, DEFAULT_RUN_TUNING, type DuelTuning, type RunTuning } from './tuning'

export const DUEL_MIN_PLAYERS = 2
export const DUEL_MAX_PLAYERS = 8
/**
 * Les règles que ce client joue. Le serveur ne lance une table que si chaque
 * joueur assis les connaît, et refuse depuis 0165 tout client d'avant les
 * règles 5 : le duel tour à tour est fermé.
 */
export const DUEL_RULES = 5
/** Les premières règles du duel synchro : une table plus ancienne ne se rejoue plus. */
export const DUEL_SYNC_RULES = 5

/** Les catégories que la table met au vote. */
export const DUEL_VOTE_POOL = 7
/** Combien chacun en coche, au plus. */
export const DUEL_VOTES_EACH = 2
/** Les catégories que la partie joue : les plus votées. */
export const DUEL_CATEGORIES = 4
/** Le temps du vote, que tout le monde fait en même temps. */
export const DUEL_VOTE_SECONDS = 10
/** Sous ce vivier, le vote ne choisirait presque rien : la table joue tout le vivier, sans voter. */
export const DUEL_VOTE_FROM = 6
/** Les catégories gagnantes restent à l'écran, puis trois temps sonnent. */
export const DUEL_REVEAL_SECONDS = 2.6
export const DUEL_COUNTDOWN_SECONDS = 3
/**
 * Le silence après lequel un joueur qui n'a pas déclaré sa fin est clos : son
 * zéro le plus tardif — la partie, Silence et Retardataire au plus — plus
 * cette marge. Son score est le dernier qu'il a déclaré.
 */
export const DUEL_ABSENT_SECONDS = 15
/** Le dernier joueur fini, la table souffle avant le récapitulatif. */
export const DUEL_GATHER_SECONDS = 1.6

/**
 * Les pouvoirs que le duel ferme : ceux qui changeraient la suite de couples
 * d'un joueur seul, et Professeur, qui n'agit que sur les mots suggérés au
 * bilan d'une partie seule — le duel n'en a pas.
 */
export const DUEL_CLOSED_POWERS: readonly PowerId[] = [...BARRED_POWERS, 'professor']

/** Ce qu'un pouvoir fait au duel : fermé, ou ouvert avec ou sans trace au récapitulatif. */
export function duelPowerOpen(power: PowerId): boolean {
  return !DUEL_CLOSED_POWERS.includes(power)
}

/** Les réglages de la partie de chacun : ceux par défaut, comme pour tous ceux qui la jouent. */
export const DUEL_RUN_TUNING: RunTuning = DEFAULT_RUN_TUNING

/** Le forfait d'un duel en ligne joué jusqu'au bout, en plus des points de ses mots. */
export const DUEL_XP_BONUS = D['duel.xpBonus']

/** Ce qui distingue un mot au récapitulatif : un pouvoir, une faute rattrapée. */
export type WordMark = 'joker' | 'magic' | 'chatter' | 'approx' | 'dyslexia' | 'boost' | 'latecomer' | 'flawless'

export interface DuelWord {
  /** Le numéro du couple dans la suite commune (0 pour le premier). */
  round: number
  prompt: Prompt
  /** Le mot tel que le dictionnaire le range, puis tel qu'il s'affiche. */
  word: string
  display: string
  points: number
  tier: RarityTier
  /** L'heure de la partie du joueur, en secondes depuis son départ. */
  at: number
  marks: readonly WordMark[]
}

export interface DuelCast {
  round: number
  prompt: Prompt
  power: PowerId
  at: number
}

export interface DuelPlayer {
  id: string
  /** Un joueur ordinateur : sa partie se rejoue de la graine sur chaque appareil. */
  bot: boolean
  /** Les pouvoirs qu'il a pris au salon. */
  powers: readonly PowerId[]
  /** Ses catégories cochées au vote, la dernière déclaration faisant foi. */
  votes: readonly string[]
  words: readonly DuelWord[]
  /** Les couples qu'il a passés, et les pouvoirs qui ont allégé le passage (Esquive, Passe-passe, Bavardage). */
  skipped: readonly { round: number; prompt: Prompt; at: number; powers: readonly PowerId[] }[]
  casts: readonly DuelCast[]
  score: number
  /** Le dernier couple qu'il a eu en main. */
  reached: number
  /** L'heure de la table où sa partie s'est finie, ou null tant qu'elle court. */
  endedAt: number | null
  /** Il a quitté la table : classé derrière ceux qui ont fini. */
  resigned: boolean
  /** Clos par la table, faute de nouvelles. */
  timedOut: boolean
}

export type DuelPhase = 'vote' | 'reveal' | 'countdown' | 'play' | 'over'

export interface Duel {
  seed: number
  rules: number
  /** Ce que la table offre : le vivier du vote. */
  catalog: readonly string[]
  /** Les catégories mises au vote, tirées de la graine. */
  pool: readonly string[]
  /** L'heure où le vote s'ouvre. */
  voteAt: number
  players: readonly DuelPlayer[]
  tuning: DuelTuning
  /** Les réactions posées sur les mots du récapitulatif : une par joueur et par mot au plus. */
  reactions: readonly DuelReaction[]
}

export interface DuelReaction {
  seat: number
  /** Le mot visé : `duelWordTarget`. */
  target: string
  emoji: string
}

/** Ce qu'une réaction vise : un mot d'un joueur sur un couple. */
export function duelWordTarget(player: number, word: Pick<DuelWord, 'round' | 'word'>): string {
  return `word:${word.round}:${player}:${word.word}`
}

export interface CreateDuelInput {
  seed: number
  players: readonly { id: string; bot?: boolean }[]
  catalog: readonly string[]
  /** L'heure de la table où le vote s'ouvre. */
  voteAt: number
  rules?: number
  tuning?: DuelTuning
}

export function createDuel({ seed, players, catalog, voteAt, rules = DUEL_RULES, tuning = D }: CreateDuelInput): Duel {
  if (players.length < DUEL_MIN_PLAYERS || players.length > DUEL_MAX_PLAYERS) {
    throw new Error(`duel: ${players.length} players, expected ${DUEL_MIN_PLAYERS} to ${DUEL_MAX_PLAYERS}`)
  }
  return {
    seed,
    rules,
    catalog,
    pool: shuffled(createRng(mix(seed, 0x706f6f6c)), catalog).slice(0, Math.min(DUEL_VOTE_POOL, catalog.length)),
    voteAt,
    reactions: [],
    players: players.map((player) => ({
      id: player.id,
      bot: player.bot === true,
      powers: [],
      votes: [],
      words: [],
      skipped: [],
      casts: [],
      score: 0,
      reached: 0,
      endedAt: null,
      resigned: false,
      timedOut: false,
    })),
    tuning,
  }
}

function mix(seed: number, salt: number): number {
  return (seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0
}

// ------------------------------------------------------------- l'horaire --

/** La table vote-t-elle ? Pas quand son vivier est trop court pour qu'un choix compte. */
export function duelVotes(duel: Duel): boolean {
  return duel.pool.length >= DUEL_VOTE_FROM
}

export function voteEndsAt(duel: Duel): number {
  return duel.voteAt + (duelVotes(duel) ? DUEL_VOTE_SECONDS : 0)
}

/** L'heure où tout le monde part : le vote, les catégories montrées, trois temps. */
export function runStartsAt(duel: Duel): number {
  return voteEndsAt(duel) + DUEL_REVEAL_SECONDS + DUEL_COUNTDOWN_SECONDS
}

/** La durée d'une partie de duel, sans les secondes que Silence et Retardataire ajoutent. */
export function runSeconds(tuning: RunTuning = DUEL_RUN_TUNING): number {
  return tuning['run.seconds.solo']
}

/** L'heure où la table clôt un joueur qui n'a pas dit sa fin. */
export function absentAt(duel: Duel): number {
  const t = DUEL_RUN_TUNING
  return runStartsAt(duel) + runSeconds(t) + t['run.hushSeconds'] + t['run.latecomerCap'] + DUEL_ABSENT_SECONDS
}

/** Tous ont fini — ou sont partis, ou clos — : le duel est joué. */
export function everyoneDone(duel: Duel): boolean {
  return duel.players.every((player) => player.endedAt !== null || player.resigned || player.timedOut)
}

/**
 * L'heure où le récapitulatif s'ouvre, la même pour tous : quand le dernier a
 * fini, plus un souffle. Null tant qu'un joueur joue encore.
 */
export function overAt(duel: Duel): number | null {
  if (!everyoneDone(duel)) return null
  const ends = duel.players.map((player) => player.endedAt ?? runStartsAt(duel))
  return Math.max(runStartsAt(duel), ...ends) + DUEL_GATHER_SECONDS
}

/**
 * Les secondes qu'il reste au joueur le plus en retard sur la fin : son chrono,
 * avec ce que Silence a gelé et ce que Retardataire a rendu. Les déclarations
 * comptent en secondes de sa partie, depuis le départ commun.
 */
export function longestClock(duel: Duel, at: number): number {
  const t = DUEL_RUN_TUNING
  const start = runStartsAt(duel)
  const now = at - start
  const clocks = duel.players
    .filter((player) => player.endedAt === null && !player.resigned && !player.timedOut)
    .map((player) => {
      const late = Math.min(t['run.latecomerCap'], player.words.filter((word) => word.marks.includes('latecomer')).length * t['run.latecomerSeconds'])
      const moves = [...player.words.map((word) => word.at), ...player.skipped.map((skip) => skip.at)]
      const frozen = player.casts
        .filter((cast) => cast.power === 'hush')
        .reduce((sum, cast) => {
          const next = Math.min(...moves.filter((one) => one > cast.at), Math.max(cast.at, now))
          return sum + Math.min(t['run.hushSeconds'], next - cast.at)
        }, 0)
      return runSeconds(t) + late + frozen - now
    })
  return Math.max(0, ...clocks)
}

export function duelPhase(duel: Duel, at: number): DuelPhase {
  const over = overAt(duel)
  if (over !== null && at >= over) return 'over'
  // Sans vote, l'annonce montre déjà le programme : aucun écran de vote ne passe.
  if (at < voteEndsAt(duel)) return duelVotes(duel) ? 'vote' : 'reveal'
  if (at < voteEndsAt(duel) + DUEL_REVEAL_SECONDS) return 'reveal'
  if (at < runStartsAt(duel)) return 'countdown'
  return 'play'
}

// ---------------------------------------------------------------- le vote --

/** Les voix de chaque catégorie du vote, dans l'ordre du vote. */
export function voteCounts(duel: Duel): ReadonlyMap<string, number> {
  const counts = new Map(duel.pool.map((id) => [id, 0]))
  for (const player of duel.players) {
    for (const id of player.votes) if (counts.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

/**
 * Les catégories de la partie : les plus votées, la graine départageant les
 * égalités — l'ordre du vivier, qu'elle a tiré. Sans voix, les premières du
 * vivier : une table qui ne vote pas joue quand même. Un vivier trop court ne
 * se vote pas : il se joue tout entier.
 */
export function duelCategories(duel: Duel): readonly string[] {
  if (!duelVotes(duel)) return duel.pool
  const counts = voteCounts(duel)
  return [...duel.pool]
    .map((id, index) => ({ id, index, votes: counts.get(id) ?? 0 }))
    .sort((a, b) => b.votes - a.votes || a.index - b.index)
    .slice(0, Math.min(DUEL_CATEGORIES, duel.pool.length))
    .map((one) => one.id)
}

/** Garde les voix valables : des catégories du vote, sans double, au plus `DUEL_VOTES_EACH`. */
export function cleanVotes(duel: Duel, votes: readonly string[]): readonly string[] {
  return [...new Set(votes)].filter((id) => duel.pool.includes(id)).slice(0, DUEL_VOTES_EACH)
}

// ------------------------------------------------------------ la partie --

export interface DuelEvent {
  seat: number
  /** L'heure de la table. */
  at: number
  event:
    | { kind: 'vote'; votes: readonly string[] }
    | { kind: 'powers'; powers: readonly PowerId[] }
    | { kind: 'word'; word: DuelWord; score: number }
    | { kind: 'skip'; round: number; prompt: Prompt; at: number; score: number; powers: readonly PowerId[] }
    | { kind: 'react'; target: string; emoji: string | null }
    | { kind: 'cast'; cast: DuelCast; score: number }
    | { kind: 'end'; score: number; reached: number }
    | { kind: 'timeout' }
    | { kind: 'resign' }
}

/**
 * Une déclaration rejouée. Elle ne vaut qu'à son heure : un vote après la fin
 * du vote, des pouvoirs après le départ, un coup de partie avant le départ ou
 * après la fin du joueur ne changent rien — deux appareils qui l'ont lue
 * voient le même duel.
 */
export function applyEvent(duel: Duel, { seat, at, event }: DuelEvent): Duel {
  const player = duel.players[seat]
  if (!player) return duel
  const done = player.endedAt !== null || player.resigned || player.timedOut
  const playing = at >= runStartsAt(duel) - DUEL_COUNTDOWN_SECONDS && !done
  const set = (next: Partial<DuelPlayer>) => ({ ...duel, players: duel.players.map((one, index) => (index === seat ? { ...one, ...next } : one)) })
  switch (event.kind) {
    case 'vote':
      return at <= voteEndsAt(duel) + 1 ? set({ votes: cleanVotes(duel, event.votes) }) : duel
    case 'powers':
      return at < runStartsAt(duel) && player.words.length === 0 ? set({ powers: event.powers.filter(duelPowerOpen) }) : duel
    case 'word':
      return playing ? set({ words: [...player.words, event.word], score: event.score, reached: Math.max(player.reached, event.word.round) }) : duel
    case 'skip':
      return playing
        ? set({ skipped: [...player.skipped, { round: event.round, prompt: event.prompt, at: event.at, powers: event.powers }], score: event.score, reached: Math.max(player.reached, event.round + 1) })
        : duel
    case 'cast':
      return playing ? set({ casts: [...player.casts, event.cast], score: event.score, reached: Math.max(player.reached, event.cast.round) }) : duel
    case 'end':
      return done ? duel : set({ endedAt: Math.max(at, runStartsAt(duel)), score: event.score, reached: Math.max(player.reached, event.reached) })
    case 'timeout':
      return done || at < absentAt(duel) ? duel : set({ timedOut: true, endedAt: absentAt(duel) })
    case 'resign':
      return player.resigned ? duel : set({ resigned: true })
    case 'react': {
      // La dernière réaction d'un joueur sur un mot remplace la précédente ; vide, elle la retire.
      const others = duel.reactions.filter((one) => !(one.seat === seat && one.target === event.target))
      return { ...duel, reactions: event.emoji ? [...others, { seat, target: event.target, emoji: event.emoji }] : others }
    }
  }
}

/**
 * Le score de chacun à cette heure : ce qu'il a déclaré, et pour un joueur
 * ordinateur, ce que sa partie rejouée avait marqué à cette seconde.
 */
export function liveScores(duel: Duel): readonly number[] {
  return duel.players.map((player) => player.score)
}

/**
 * Le classement : ceux qui ont joué jusqu'au bout, au score, puis au nombre de
 * mots, puis au premier arrivé à son score ; les partis derrière, le dernier
 * parti d'abord ; la place à table départage le reste.
 */
export function duelRanking(duel: Duel): readonly number[] {
  const reachedAt = (player: DuelPlayer) => player.words.at(-1)?.at ?? Infinity
  return duel.players
    .map((player, index) => ({ player, index }))
    .sort(
      (a, b) =>
        Number(a.player.resigned) - Number(b.player.resigned) ||
        b.player.score - a.player.score ||
        b.player.words.length - a.player.words.length ||
        reachedAt(a.player) - reachedAt(b.player) ||
        a.index - b.index,
    )
    .map((one) => one.index)
}

/** Ceux qui partagent la première place : même score, mêmes mots, sans abandon. */
export function winners(duel: Duel): readonly number[] {
  const ranking = duelRanking(duel)
  const first = duel.players[ranking[0] ?? 0]
  if (!first || first.resigned) return ranking.slice(0, 1)
  return ranking.filter((index) => {
    const one = duel.players[index]!
    return !one.resigned && one.score === first.score && one.words.length === first.words.length
  })
}

// -------------------------------------------------------- le récapitulatif --

export interface RecapAnswer {
  player: number
  /** Ses mots sur ce couple : plusieurs sous Bavardage, aucun s'il a passé ou n'a rien trouvé. */
  words: readonly DuelWord[]
  skipped: boolean
  /** Ce qui a allégé son passage : Esquive, Passe-passe, ou la sortie d'un Bavardage. */
  skipPowers: readonly PowerId[]
  /** Les pouvoirs qu'il y a lancés (Silence, Magie). */
  casts: readonly PowerId[]
}

export interface RecapRound {
  round: number
  prompt: Prompt
  /** Dans l'ordre de la révélation : les mains vides d'abord, puis du mot qui vaut le moins à celui qui vaut le plus. */
  answers: readonly RecapAnswer[]
  /** Les mots que plusieurs ont donnés sur ce couple, par leur forme rangée. */
  shared: readonly string[]
}

/**
 * Le récapitulatif, couple par couple : ce que chacun y a répondu. Un couple
 * n'y entre que si quelqu'un l'a eu en main ; un joueur n'y figure que s'il y
 * est arrivé.
 */
export function duelRecap(duel: Duel): readonly RecapRound[] {
  const prompts = new Map<number, Prompt>()
  for (const player of duel.players) {
    for (const word of player.words) prompts.set(word.round, word.prompt)
    for (const skip of player.skipped) prompts.set(skip.round, skip.prompt)
    for (const cast of player.casts) prompts.set(cast.round, cast.prompt)
  }
  const value = (answer: RecapAnswer) => (answer.words.length === 0 ? -1 : answer.words.reduce((sum, word) => sum + word.points, 0))
  return [...prompts.entries()]
    .sort(([a], [b]) => a - b)
    .map(([round, prompt]) => {
      const answers = duel.players
        .map((player, index): RecapAnswer | null => {
          if (player.reached < round) return null
          const words = player.words.filter((word) => word.round === round)
          // Magie libère une lettre : son mot le dit déjà ; Silence se dit à part.
          const casts = player.casts.filter((cast) => cast.round === round).map((cast) => cast.power)
          const skips = player.skipped.filter((skip) => skip.round === round)
          return { player: index, words, skipped: skips.length > 0, skipPowers: [...new Set(skips.flatMap((skip) => skip.powers))], casts }
        })
        .filter((answer): answer is RecapAnswer => answer !== null)
        .sort((a, b) => value(a) - value(b) || a.player - b.player)
      const seen = new Map<string, number>()
      for (const answer of answers) for (const word of new Set(answer.words.map((one) => one.word))) seen.set(word, (seen.get(word) ?? 0) + 1)
      return { round, prompt, answers, shared: [...seen].filter(([, count]) => count > 1).map(([word]) => word) }
    })
    .filter((round) => round.answers.length > 0)
}

/** Le récapitulatif tient en ce temps au plus, quelle que soit la table. */
export const RECAP_BUDGET_SECONDS = 42
export const RECAP_INTRO_SECONDS = 1.4
const ANSWER_MOST = 0.55
const ANSWER_LEAST = 0.14
const PAUSE_MOST = 1.2
const PAUSE_LEAST = 0.35

export interface RecapTiming {
  /** L'heure, depuis l'ouverture du récapitulatif, où chaque couple apparaît. */
  cards: readonly number[]
  /** Le pas entre deux réponses d'un couple. */
  step: number
  /** L'heure où le podium prend la place des couples. */
  podium: number
}

/**
 * L'horaire du récapitulatif, le même sur chaque appareil : chaque couple
 * tombe à son heure, ses réponses une à une. Une table de huit sur trente
 * couples serait longue à ce pas : il raccourcit pour tenir dans le budget.
 */
export function recapTiming(rounds: readonly RecapRound[]): RecapTiming {
  const answers = rounds.reduce((sum, round) => sum + round.answers.length, 0)
  const room = RECAP_BUDGET_SECONDS - RECAP_INTRO_SECONDS
  const pause = rounds.length === 0 ? 0 : Math.max(PAUSE_LEAST, Math.min(PAUSE_MOST, (room * 0.35) / rounds.length))
  const step = answers === 0 ? 0 : Math.max(ANSWER_LEAST, Math.min(ANSWER_MOST, (room - pause * rounds.length) / answers))
  const cards: number[] = []
  let clock = RECAP_INTRO_SECONDS
  for (const round of rounds) {
    cards.push(clock)
    clock += round.answers.length * step + pause
  }
  return { cards, step, podium: clock }
}

// ----------------------------------------------------- ce que le duel paie --

export interface DuelReward {
  xp: number
  words: number
  points: number
}

/**
 * Ce qu'un duel joué jusqu'au bout rapporte : les points de la partie et le
 * forfait de la table. Rien à qui l'a quitté.
 */
export function duelReward(duel: Duel, index: number): DuelReward | null {
  const player = duel.players[index]
  if (!player || player.resigned || player.endedAt === null) return null
  return { xp: player.score + duel.tuning['duel.xpBonus'], words: player.words.length, points: player.score }
}

// -------------------------------------------- d'une partie à ses déclarations --

/** Le numéro du couple qu'une partie a en main : la suite commune le compte. */
export function roundOf(run: Pick<Run, 'drawn'>): number {
  return run.drawn - 1
}

/** Les marques d'un mot gardé, lues de la partie qui vient de l'encaisser. */
export function wordMarks(found: KeptWord, before: Run, after: Run): readonly WordMark[] {
  const marks: WordMark[] = []
  if (found.joker) marks.push('joker')
  if (before.letterFreed) marks.push('magic')
  if (after.chatter > 0 || (before.chatter > 0 && after.drawn === before.drawn)) marks.push('chatter')
  if (found.approximate && !found.joker) marks.push('approx')
  if (found.edits >= 2) marks.push('dyslexia')
  if (found.boost > 1) marks.push('boost')
  if (after.latecomerSeconds > before.latecomerSeconds) marks.push('latecomer')
  if (after.score - before.score > found.points) marks.push('flawless')
  return marks
}

/** Le mot que la partie vient d'encaisser, tel que le duel le garde. */
export function duelWordOf(found: KeptWord, before: Run, after: Run): DuelWord {
  return {
    round: roundOf(before),
    prompt: found.prompt,
    word: found.word,
    display: found.display,
    points: after.score - before.score,
    tier: found.tier,
    at: found.at,
    marks: wordMarks(found, before, after),
  }
}

export { promptKey }

/**
 * Les couples que personne n'a trouvés, chacun avec un mot que le jeu y
 * acceptait : ce que le bilan cache sous une bande, à révéler comme en fin de
 * partie seule. Le mot n'est aucun de ceux que la table a joués.
 */
export function unfoundAnswers(recap: readonly RecapRound[], players: readonly DuelPlayer[], judge: Judge): HiddenAnswer[] {
  const used = players.flatMap((player) => player.words.map((word) => word.word))
  const seen = new Set<string>()
  const answers: HiddenAnswer[] = []
  for (const round of recap) {
    const key = promptKey(round.prompt)
    if (seen.has(key) || round.answers.some((answer) => answer.words.length > 0)) continue
    seen.add(key)
    const display = judge.suggest?.(round.prompt.categoryId, round.prompt.letter, used, false) ?? judge.common?.(round.prompt.categoryId, round.prompt.letter, used) ?? null
    if (display) answers.push({ prompt: round.prompt, display })
  }
  return answers
}
