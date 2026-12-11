import type { AvatarChoice } from '../domain/avatar'
import { challengeWordsOf, type ChallengeWord } from '../domain/challenge'
import { pairScores, poolDeltas } from '../domain/pool'
import { kFactor } from '../domain/ranked'
import type { RarityTier } from '../domain/rarity'
import type { PowerId } from '../domain/powers'
import type { Run } from '../domain/run'
import type { PoolResult, PoolSeat } from '../lib/cloud'

/**
 * Une file inventée, pour jouer le parcours en différé de bout en bout depuis
 * la planche debug sans rien écrire sur le serveur : un adversaire qui court
 * avec ses pouvoirs, puis un bilan réglé sur l'appareil par les règles de
 * `pool.ts`, ses mots compris.
 */
export const FAKE_POOL_ID = 'fake-pool'

const MY_RATING = 1100
const MY_GAMES = 24

const word = (categoryId: string, display: string, points: number, tier: RarityTier, at: number): ChallengeWord => ({
  categoryId,
  letter: display[0]!.toUpperCase(),
  key: display.toLowerCase(),
  display,
  points,
  tier,
  approximate: false,
  seconds: 4,
  at,
})

/** Les mots d'un adversaire inventé, à leur heure. */
export const FAKE_GHOST_WORDS: readonly ChallengeWord[] = [
  word('animaux', 'chameau', 10, 'courant', 4),
  word('pays', 'Pérou', 15, 'peu commun', 9),
  word('capitales', 'Lyon', 10, 'courant', 17),
  word('objets', 'briquet', 20, 'rare', 25),
  word('animaux', 'tapir', 15, 'peu commun', 33),
  word('pays', 'Malte', 10, 'courant', 44),
  word('objets', 'gomme', 10, 'courant', 55),
]

const GHOST = {
  player: 'fake-aubin',
  name: 'Aubin',
  avatar: { design: 12, ground: 'vert', shape: 'rouge', accent: 'creme' } as AvatarChoice,
  rating: 1090,
  games: 41,
  powers: ['divination', 'complication'] as PowerId[],
}

/** La place prise dans la fausse file, sur la graine et le tirage que le joueur offrait. */
export function fakePoolSeat(lang: string, seed: number, categories: readonly string[]): PoolSeat {
  return {
    pool: FAKE_POOL_ID,
    seed,
    lang,
    categories: [...categories],
    ghosts: [
      {
        player: GHOST.player,
        name: GHOST.name,
        avatar: GHOST.avatar,
        score: FAKE_GHOST_WORDS.reduce((sum, one) => sum + one.points, 0),
        words: FAKE_GHOST_WORDS.map(({ points, at }) => ({ points, at })),
        powers: GHOST.powers,
      },
    ],
    // Elle n'écrit rien : ni aux classements, ni aux records.
    fresh: false,
  }
}

/** Le bilan que le serveur rendrait : un duel, chacun ses points, l'Elo d'une paire. */
export function fakePoolResult(run: Run): PoolResult {
  const [mine, theirs] = pairScores(challengeWordsOf(run), FAKE_GHOST_WORDS)
  const result = mine > theirs ? 1 : mine < theirs ? 0 : 0.5
  const [, delta] = poolDeltas(GHOST.rating, MY_RATING, kFactor(GHOST.games), kFactor(MY_GAMES), 1 - result, 1)
  const after = MY_RATING + delta
  return {
    pool: FAKE_POOL_ID,
    score: run.score,
    pairs: [{ player: GHOST.player, name: GHOST.name, avatar: GHOST.avatar, mine, theirs, before: MY_RATING, after, words: [...FAKE_GHOST_WORDS], powers: GHOST.powers, at: Date.now() / 1000 }],
    unseen: false,
    rating: { rating: after, games: MY_GAMES + 1, wins: 13 + (result === 1 ? 1 : 0), peak: Math.max(after, 1160), rank: null, masterRank: null },
  }
}
