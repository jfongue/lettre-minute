import type { ChallengeWord } from './challenge'
import { expectedScore } from './ranked'

/**
 * Les files classées en différé (0130, 0148) : une graine que des joueurs de
 * niveau proche jouent tour à tour, chacun contre une partie déjà jouée d'un
 * autre — un duel un contre un. Chaque paire se règle une fois, sur ses deux
 * parties seules. Ce module est
 * le double exact de `duel_pool_pair_scores` et `duel_pool_deltas` : le
 * serveur règle, l'écran rejoue — changer l'un sans l'autre fait mentir le bilan.
 */

type PairWord = Pick<ChallengeWord, 'categoryId' | 'key' | 'points'>

const wordId = (word: Pick<ChallengeWord, 'categoryId' | 'key'>) => `${word.categoryId}:${word.key}`

/** Une clé jouée deux fois ne paie qu'une fois : la première. */
function distinct<T extends PairWord>(words: readonly T[]): T[] {
  const seen = new Set<string>()
  return words.filter((word) => {
    const id = wordId(word)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

/** Postgres arrondit les numériques loin de zéro ; Math.round, lui, vers le haut. */
const roundAway = (value: number) => Math.sign(value) * Math.round(Math.abs(value))

const points = (words: readonly PairWord[]) => distinct(words).reduce((sum, word) => sum + word.points, 0)

/** Les scores d'une paire, `[le mien, le sien]` : chacun ses points, sans bonus pour un mot seul. */
export function pairScores(mine: readonly PairWord[], theirs: readonly PairWord[]): [number, number] {
  return [points(mine), points(theirs)]
}

export type PairOutcome = 'win' | 'draw' | 'loss'

export function pairOutcome(mine: number, theirs: number): PairOutcome {
  return mine > theirs ? 'win' : mine < theirs ? 'loss' : 'draw'
}

/**
 * Ce qu'une paire fait bouger, `[premier, second]` : `K × (résultat − attendu) / n`
 * pour chacun, `n` étant le nombre d'adversaires que la partie qui arrive
 * rencontre. `result` : 1 si le premier gagne, 0,5 à égalité, 0 s'il perd.
 */
export function poolDeltas(first: number, second: number, firstK: number, secondK: number, result: number, n: number): [number, number] {
  const share = Math.max(n, 1)
  return [roundAway((firstK * (result - expectedScore(first, second))) / share), roundAway((secondK * (1 - result - expectedScore(second, first))) / share)]
}

/** Une paire réglée, vue par moi. */
export interface PoolPair {
  player: string
  name: string
  mine: number
  theirs: number
  /** Mon Elo avant et après cette paire, que l'écran ne montre qu'en rang. */
  before: number
  after: number
}

/** Le bilan d'une file : victoires, nuls, défaites, et l'Elo de la première paire à la dernière. */
export function poolTally(pairs: readonly PoolPair[]): { wins: number; draws: number; losses: number; before: number | null; after: number | null } {
  const outcomes = pairs.map((pair) => pairOutcome(pair.mine, pair.theirs))
  return {
    wins: outcomes.filter((outcome) => outcome === 'win').length,
    draws: outcomes.filter((outcome) => outcome === 'draw').length,
    losses: outcomes.filter((outcome) => outcome === 'loss').length,
    before: pairs[0]?.before ?? null,
    after: pairs.at(-1)?.after ?? null,
  }
}
