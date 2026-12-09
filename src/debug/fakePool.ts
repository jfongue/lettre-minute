import type { AvatarChoice } from '../domain/avatar'
import { challengeWordsOf } from '../domain/challenge'
import { pairScores, poolDeltas } from '../domain/pool'
import { kFactor } from '../domain/ranked'
import type { Run } from '../domain/run'
import type { PoolResult, PoolSeat } from '../lib/cloud'

/**
 * Une file inventée, pour jouer le parcours en différé de bout en bout depuis
 * la planche debug sans rien écrire sur le serveur : quatre fantômes qui
 * courent, puis un bilan réglé sur l'appareil par les règles de `pool.ts`.
 */
export const FAKE_POOL_ID = 'fake-pool'

const MY_RATING = 1100
const MY_GAMES = 24

interface FakeGhost {
  player: string
  name: string
  avatar: AvatarChoice
  rating: number
  games: number
  /** Ses mots à leur heure ; les premiers `shared` sont aussi les miens au règlement. */
  words: { points: number; at: number }[]
  shared: number
}

const GHOSTS: FakeGhost[] = [
  { player: 'fake-ondine', name: 'Ondine', avatar: { design: 21, ground: 'bleu', shape: 'jaune', accent: 'rouge' }, rating: 1040, games: 30, shared: 2, words: timed([10, 10, 15, 10, 20], [6, 14, 23, 35, 49]) },
  { player: 'fake-aubin', name: 'Aubin', avatar: { design: 12, ground: 'vert', shape: 'rouge', accent: 'creme' }, rating: 1090, games: 41, shared: 3, words: timed([10, 15, 10, 20, 10, 15, 10], [4, 9, 17, 25, 33, 44, 55]) },
  { player: 'fake-selma', name: 'Selma', avatar: { design: 30, ground: 'jaune', shape: 'bleu', accent: 'noir' }, rating: 1130, games: 52, shared: 4, words: timed([15, 10, 20, 10, 15, 20, 10, 15], [3, 8, 12, 19, 27, 36, 44, 52]) },
  { player: 'fake-maelle', name: 'Maëlle', avatar: { design: 7, ground: 'rouge', shape: 'creme', accent: 'bleu' }, rating: 1180, games: 63, shared: 4, words: timed([20, 15, 10, 25, 15, 20, 10, 15, 20], [3, 7, 12, 17, 23, 30, 38, 47, 56]) },
]

function timed(points: number[], at: number[]): { points: number; at: number }[] {
  return points.map((value, index) => ({ points: value, at: at[index] ?? 59 }))
}

const total = (words: readonly { points: number }[]) => words.reduce((sum, word) => sum + word.points, 0)

/** La place prise dans la fausse file, sur la graine et le tirage que le joueur offrait. */
export function fakePoolSeat(lang: string, seed: number, categories: readonly string[]): PoolSeat {
  return {
    pool: FAKE_POOL_ID,
    seed,
    lang,
    categories: [...categories],
    ghosts: GHOSTS.map((ghost) => ({ player: ghost.player, name: ghost.name, avatar: ghost.avatar, score: total(ghost.words), words: ghost.words })),
  }
}

/**
 * Le bilan que le serveur rendrait : chaque fantôme partage ses premiers mots
 * avec les miens (ni l'un ni l'autre n'y gagne le quart de plus), le reste
 * lui est propre ; l'Elo bouge paire après paire, divisé par quatre.
 */
export function fakePoolResult(run: Run): PoolResult {
  const mine = challengeWordsOf(run)
  let rating = MY_RATING
  const pairs = GHOSTS.map((ghost) => {
    const theirs = ghost.words.map((word, index) => {
      const same = index < ghost.shared ? mine[index] : undefined
      return { categoryId: same?.categoryId ?? 'fake', key: same?.key ?? `${ghost.player}-${index}`, points: word.points }
    })
    const [mineScore, theirScore] = pairScores(mine, theirs)
    const result = mineScore > theirScore ? 1 : mineScore < theirScore ? 0 : 0.5
    const [, delta] = poolDeltas(ghost.rating, rating, kFactor(ghost.games), kFactor(MY_GAMES), 1 - result, GHOSTS.length)
    const before = rating
    rating += delta
    return { player: ghost.player, name: ghost.name, avatar: ghost.avatar, mine: mineScore, theirs: theirScore, before, after: rating }
  })
  return {
    pool: FAKE_POOL_ID,
    score: run.score,
    pairs,
    unseen: false,
    rating: { rating, games: MY_GAMES + 1, wins: 13 + (rating > MY_RATING ? 1 : 0), peak: Math.max(rating, 1160), rank: null, masterRank: null },
  }
}

