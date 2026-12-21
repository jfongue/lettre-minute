import { describe, expect, it } from 'vitest'
import { createDuel, duelPowerOpen, duelReward, recapTiming, RECAP_BUDGET_SECONDS, RECAP_INTRO_SECONDS, wordMarks, type RecapRound } from './duel'
import { createRun, type KeptWord } from './run'

describe('les pouvoirs au duel', () => {
  it('ferment seulement ce qui changerait la suite d’un joueur seul', () => {
    expect(duelPowerOpen('permutation')).toBe(false)
    for (const power of ['joker', 'magic', 'hush', 'chatter', 'latecomer', 'dodge', 'divination'] as const) expect(duelPowerOpen(power)).toBe(true)
  })
})

describe('la table', () => {
  it('va de deux à huit joueurs', () => {
    const players = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `p${index}` }))
    expect(() => createDuel({ seed: 1, players: players(1), catalog: ['a'], voteAt: 0 })).toThrow()
    expect(createDuel({ seed: 1, players: players(8), catalog: ['a'], voteAt: 0 }).players).toHaveLength(8)
    expect(() => createDuel({ seed: 1, players: players(9), catalog: ['a'], voteAt: 0 })).toThrow()
  })

  it('ne paie que qui a fini', () => {
    const duel = createDuel({ seed: 1, players: [{ id: 'a' }, { id: 'b' }], catalog: ['a'], voteAt: 0 })
    expect(duelReward(duel, 0)).toBeNull()
    const done = { ...duel, players: duel.players.map((player) => ({ ...player, endedAt: 80, score: 120 })) }
    expect(duelReward(done, 0)).toEqual({ xp: 120 + duel.tuning['duel.xpBonus'], words: 0, points: 120 })
  })
})

describe('l’horaire du récapitulatif', () => {
  const round = (answers: number): RecapRound => ({
    round: 0,
    prompt: { categoryId: 'pays', letter: 'B' },
    answers: Array.from({ length: answers }, (_, player) => ({ player, words: [], skipped: false, casts: [] })),
    shared: [],
  })

  it('pose les couples l’un après l’autre', () => {
    const timing = recapTiming([round(2), round(2)])
    expect(timing.cards[0]).toBe(RECAP_INTRO_SECONDS)
    expect(timing.cards[1]).toBeGreaterThan(timing.cards[0]!)
    expect(timing.podium).toBeGreaterThan(timing.cards[1]!)
  })

  it('tient dans son budget pour une grande table', () => {
    const timing = recapTiming(Array.from({ length: 30 }, () => round(8)))
    expect(timing.podium).toBeLessThanOrEqual(RECAP_BUDGET_SECONDS + 30 * 0.35)
  })
})

describe('les marques d’un mot', () => {
  const judgeLess = { find: () => null, usage: () => ({ own: 0, globalShare: 0 }), letters: () => ['B'], known: () => 20 }
  const run = createRun({ seed: 3, categoryIds: ['pays'], shared: true }, judgeLess)
  const found = (extra: Partial<KeptWord>): KeptWord => ({
    prompt: run.prompt,
    word: 'bhoutan',
    display: 'Bhoutan',
    points: 10,
    rarity: 0,
    tier: 'courant',
    approximate: false,
    edits: 0,
    joker: false,
    taught: false,
    boost: 1,
    at: 2,
    seconds: 1,
    ...extra,
  })

  it('disent le Joker, Magie et la faute rattrapée', () => {
    expect(wordMarks(found({ joker: true }), run, { ...run, score: 10 })).toEqual(['joker'])
    expect(wordMarks(found({}), { ...run, letterFreed: true }, { ...run, score: 10 })).toEqual(['magic'])
    expect(wordMarks(found({ approximate: true }), run, { ...run, score: 10 })).toEqual(['approx'])
    expect(wordMarks(found({}), run, { ...run, score: 40 })).toEqual(['flawless'])
  })
})
