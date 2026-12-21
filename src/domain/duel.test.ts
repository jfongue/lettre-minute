import { describe, expect, it } from 'vitest'
import { applyEvent, createDuel, longestClock, runStartsAt, duelCategories, duelPhase, duelPowerOpen, duelVotes, voteEndsAt, DUEL_CATEGORIES, DUEL_VOTE_SECONDS, duelReward, recapTiming, RECAP_BUDGET_SECONDS, RECAP_INTRO_SECONDS, wordMarks, type RecapRound } from './duel'
import { createRun, type KeptWord } from './run'

describe('les pouvoirs au duel', () => {
  it('ferment seulement ce qui changerait la suite d’un joueur seul', () => {
    expect(duelPowerOpen('permutation')).toBe(false)
    expect(duelPowerOpen('professor')).toBe(false)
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

describe('le vote', () => {
  const players = [{ id: 'a' }, { id: 'b' }]
  const catalog = (count: number) => Array.from({ length: count }, (_, index) => `c${index}`)

  it('n’a pas lieu quand le vivier est trop court pour choisir', () => {
    const duel = createDuel({ seed: 3, players, catalog: catalog(5), voteAt: 100 })
    expect(duelVotes(duel)).toBe(false)
    expect(voteEndsAt(duel)).toBe(100)
    expect(duelPhase(duel, 100)).toBe('reveal')
    // L'annonce non plus ne montre pas d'écran de vote.
    expect(duelPhase(duel, 97)).toBe('reveal')
    expect([...duelCategories(duel)].sort()).toEqual(catalog(5))
  })

  it('garde les plus votées dès six catégories', () => {
    const duel = createDuel({ seed: 3, players, catalog: catalog(6), voteAt: 100 })
    expect(duelVotes(duel)).toBe(true)
    expect(voteEndsAt(duel)).toBe(100 + DUEL_VOTE_SECONDS)
    const voted = applyEvent(duel, { seat: 0, at: 101, event: { kind: 'vote', votes: [duel.pool[5]!] } })
    expect(duelCategories(voted)).toHaveLength(DUEL_CATEGORIES)
    expect(duelCategories(voted)[0]).toBe(duel.pool[5])
  })
})

describe('l’horaire du récapitulatif', () => {
  const round = (answers: number): RecapRound => ({
    round: 0,
    prompt: { categoryId: 'pays', letter: 'B' },
    answers: Array.from({ length: answers }, (_, player) => ({ player, words: [], skipped: false, skipPowers: [], casts: [] })),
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

  it('disent aussi Dyslexie et Challenge, là où ils ont joué', () => {
    expect(wordMarks(found({ approximate: true, edits: 2 }), run, { ...run, score: 10 })).toEqual(['approx', 'dyslexia'])
    expect(wordMarks(found({ boost: 1.5 }), run, { ...run, score: 10 })).toEqual(['boost'])
  })
})

describe('le chrono qu’on attend', () => {
  it('suit le joueur à qui il reste le plus, Silence compris', () => {
    const base = createDuel({ seed: 3, players: [{ id: 'a' }, { id: 'b' }], catalog: ['c0', 'c1', 'c2'], voteAt: 100 })
    const start = runStartsAt(base)
    const prompt = { categoryId: 'c0', letter: 'B' }
    const ended = applyEvent(base, { seat: 0, at: start + 60, event: { kind: 'end', score: 10, reached: 1 } })
    expect(longestClock(ended, start + 50)).toBeCloseTo(10)
    const hushed = applyEvent(ended, { seat: 1, at: start + 20, event: { kind: 'cast', cast: { round: 0, prompt, power: 'hush', at: 20 }, score: 0 } })
    expect(longestClock(hushed, start + 50)).toBeCloseTo(20)
    const resumed = applyEvent(hushed, { seat: 1, at: start + 24, event: { kind: 'skip', round: 0, prompt, at: 24, score: 0, powers: [] } })
    expect(longestClock(resumed, start + 50)).toBeCloseTo(14)
  })
})
