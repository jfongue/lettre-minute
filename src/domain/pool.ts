import { UNIQUE_WORD_BONUS, type ChallengeWord } from './challenge'
import { expectedScore } from './ranked'

/**
 * Les files classées en différé (0130) : une graine que des joueurs de niveau
 * proche jouent tour à tour, chacun contre les parties déjà jouées des autres.
 * Chaque paire se règle une fois, sur ses deux parties seules. Ce module est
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

/** Ce que vaut un mot face à l'autre partie : ×1,25 si elle ne l'a pas trouvé. */
function settledPoints(word: PairWord, other: ReadonlySet<string>): number {
  return other.has(wordId(word)) ? word.points : roundAway(word.points * UNIQUE_WORD_BONUS)
}

/** Les scores réglés d'une paire, `[le mien, le sien]`. */
export function pairScores(mine: readonly PairWord[], theirs: readonly PairWord[]): [number, number] {
  const a = distinct(mine)
  const b = distinct(theirs)
  const ids = (words: readonly PairWord[]) => new Set(words.map(wordId))
  const aIds = ids(a)
  const bIds = ids(b)
  return [a.reduce((sum, word) => sum + settledPoints(word, bIds), 0), b.reduce((sum, word) => sum + settledPoints(word, aIds), 0)]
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

/** Le score d'un fantôme à cette seconde de la partie : ce que la course montre. */
export function ghostScoreAt(words: readonly Pick<ChallengeWord, 'points' | 'at'>[], seconds: number): number {
  let score = 0
  for (const word of words) if (word.at <= seconds) score += word.points
  return score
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
