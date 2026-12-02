import { describe, expect, it } from 'vitest'
import { ghostScoreAt, pairOutcome, pairScores, poolDeltas, poolTally } from './pool'

const word = (categoryId: string, key: string, points: number, at = 0) => ({ categoryId, key, points, at })

// Les mêmes cas que supabase/tests/52_ranked_pools.sql.
describe('pairScores', () => {
  it('pays a quarter more for a word the other did not find, rounded word by word', () => {
    expect(pairScores([word('a', 'x', 10), word('a', 'y', 4)], [word('a', 'x', 10), word('b', 'z', 8)])).toEqual([15, 20])
  })
  it('counts every word as unique against an empty run', () => {
    expect(pairScores([word('a', 'x', 3)], [])).toEqual([4, 0])
  })
  it('tells the same key in another category apart', () => {
    expect(pairScores([word('a', 'x', 10)], [word('b', 'x', 10)])).toEqual([13, 13])
  })
  it('pays a key played twice once', () => {
    expect(pairScores([word('a', 'x', 10), word('a', 'x', 10)], [])).toEqual([13, 0])
  })
  it('settles the flow of the SQL test', () => {
    expect(pairScores([word('animaux', 'chat', 10), word('animaux', 'lion', 20)], [word('animaux', 'chat', 10), word('pays', 'perou', 10)])).toEqual([35, 23])
  })
})

describe('poolDeltas', () => {
  it('moves equal players by half of K against one opponent', () => {
    expect(poolDeltas(1000, 1000, 60, 60, 1, 1)).toEqual([30, -30])
  })
  it('splits by the opponents the arriving run meets', () => {
    expect(poolDeltas(1000, 1000, 60, 60, 1, 2)).toEqual([15, -15])
  })
  it('moves nothing on a draw between equals', () => {
    expect(poolDeltas(1000, 1000, 40, 40, 0.5, 1)).toEqual([0, 0])
  })
  it('pays the underdog who wins', () => {
    expect(poolDeltas(1200, 1000, 20, 20, 0, 1)).toEqual([-15, 15])
  })
})

describe('the race and the recap', () => {
  it('shows a ghost’s score as its words came', () => {
    const words = [word('a', 'x', 10, 4), word('a', 'y', 5, 12)]
    expect(ghostScoreAt(words, 3)).toBe(0)
    expect(ghostScoreAt(words, 4)).toBe(10)
    expect(ghostScoreAt(words, 60)).toBe(15)
  })
  it('tallies a pool from its pairs', () => {
    expect(pairOutcome(3, 3)).toBe('draw')
    const pairs = [
      { player: 'a', name: 'A', mine: 30, theirs: 20, before: 1000, after: 1010 },
      { player: 'b', name: 'B', mine: 10, theirs: 20, before: 1010, after: 1002 },
    ]
    expect(poolTally(pairs)).toEqual({ wins: 1, draws: 0, losses: 1, before: 1000, after: 1002 })
  })
})
