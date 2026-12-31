import { describe, expect, it } from 'vitest'
import { NEW_PROFILE } from '../domain/progression'
import { NO_USAGE } from '../domain/rarity'
import { chargesLeft, EASY_ANSWERS, EASY_RUNS, type Judge } from '../domain/run'
import { buildWordPack, findWord, lettersWithEnough } from '../domain/words'
import { initialSession, ranksOnBoards, sessionReducer, type Session } from './session'

const LETTERS = 'ABCDEFGHIJLMNOPRSTV'.split('')
const PER_LETTER = 12
const animals = buildWordPack(
  'animaux',
  LETTERS.flatMap((letter) =>
    Array.from({ length: PER_LETTER }, (_, i) => [`${letter}nimal${i}`, 50, 1] as const),
  ),
)
const judge: Judge = {
  find: (_, word) => findWord(animals, word),
  usage: () => NO_USAGE,
  letters: () => lettersWithEnough(animals, PER_LETTER),
  known: () => PER_LETTER,
}

function playing(): Session {
  const ready = sessionReducer(initialSession(NEW_PROFILE), {
    type: 'ready',
    judge,
    seed: 7,
    categoryIds: ['animaux'],
    reserve: [],
  })
  return sessionReducer(ready, { type: 'start' })
}

describe('time-up', () => {
  it('scores a correct word left in the field', () => {
    const session = playing()
    const typed = sessionReducer(session, { type: 'type', draft: `${session.run!.prompt.letter}nimal0` })

    const over = sessionReducer(typed, { type: 'time-up', at: 60 })

    expect(over.phase).toBe('over')
    expect(over.run!.found).toHaveLength(1)
    expect(over.profile.wordsFound).toBe(1)
    expect(over.profile.bestScore).toBe(over.run!.score)
  })

  it('drops a wrong word left in the field', () => {
    const typed = sessionReducer(playing(), { type: 'type', draft: 'zzz' })

    const over = sessionReducer(typed, { type: 'time-up', at: 60 })

    expect(over.run!.found).toHaveLength(0)
    expect(over.profile.wordsFound).toBe(0)
  })
})

describe('les premières parties faciles', () => {
  const run = (runs: number, extra: object = {}) =>
    sessionReducer(initialSession({ ...NEW_PROFILE, runs }), { type: 'ready', judge, seed: 7, categoryIds: ['animaux'], reserve: ['animaux'], ...extra })

  it('valent pour les trois premières parties seules', () => {
    for (let runs = 0; runs < EASY_RUNS; runs++) expect(run(runs).run!.easyAnswers).toBe(EASY_ANSWERS)
    expect(run(EASY_RUNS).run!.easyAnswers).toBeUndefined()
  })

  it('jamais pour une partie partagée ni un mode de la réserve', () => {
    for (const extra of [{ challenge: { id: 'c1', powers: [] } }, { pool: { id: 'p1' } }, { weekly: true }, { mode: 'endurance' }])
      expect(run(0, extra).run!.easyAnswers).toBeUndefined()
  })

  it('survivent à une permutation', () => {
    const swapped = sessionReducer({ ...run(0), swapsLeft: 1 }, { type: 'swapped', judge, categoryIds: ['animaux'], reserve: [] })
    expect(swapped.swapsLeft).toBe(0)
    expect(swapped.run!.easyAnswers).toBe(EASY_ANSWERS)
  })
})

describe('challenge runs', () => {
  const veteran = { ...NEW_PROFILE, bestScore: 999, lastPrompts: ['animaux:A'], powers: ['permutation', 'magic'], equipped: ['permutation', 'magic'], bonuses: ['slot'] }
  const ready = (profile = veteran) =>
    sessionReducer(initialSession(profile), {
      type: 'ready',
      judge,
      seed: 7,
      categoryIds: ['animaux'],
      reserve: ['pays'],
      challenge: { id: 'c1', powers: [] },
    })

  it('draws from the seed alone, with the powers picked for it and nothing to swap', () => {
    const session = ready()
    const solo = sessionReducer(initialSession({ ...NEW_PROFILE, runs: EASY_RUNS }), { type: 'ready', judge, seed: 7, categoryIds: ['animaux'], reserve: [] })

    expect(session.run!.avoid).toEqual([])
    expect(session.run!.prompt).toEqual(solo.run!.prompt)
    expect(session.run!.powers).toEqual([])
    expect(session.swapsLeft).toBe(0)
    expect(session.reserve).toEqual([])
    expect(session.challengeId).toBe('c1')
  })

  it('pays the challenge bonus and leaves the record alone', () => {
    const started = sessionReducer(ready(), { type: 'start' })
    const typed = sessionReducer(started, { type: 'type', draft: `${started.run!.prompt.letter}nimal0` })
    const over = sessionReducer(typed, { type: 'time-up', at: 60 })

    expect(over.profile.bestScore).toBe(999)
    expect(over.profile.xp).toBeGreaterThan(over.run!.score)
    expect(over.profile.lastPrompts).toEqual(['animaux:A'])
  })
})

describe('ranked pool runs', () => {
  const veteran = { ...NEW_PROFILE, bestScore: 999, lastPrompts: ['animaux:A'], powers: ['permutation', 'magic'], equipped: ['permutation', 'magic'], bonuses: ['slot'] }
  const ready = () =>
    sessionReducer(initialSession(veteran), { type: 'ready', judge, seed: 7, categoryIds: ['animaux'], reserve: ['pays'], pool: { id: 'p1' } })

  it('plays the pool’s seed alone, with the powers the player wears but Permutation (0155)', () => {
    const session = ready()
    const solo = sessionReducer(initialSession({ ...NEW_PROFILE, runs: EASY_RUNS }), { type: 'ready', judge, seed: 7, categoryIds: ['animaux'], reserve: [] })

    expect(session.poolId).toBe('p1')
    expect(session.challengeId).toBeNull()
    expect(session.run!.avoid).toEqual([])
    expect(session.run!.prompt).toEqual(solo.run!.prompt)
    expect(session.run!.powers).toEqual(['magic'])
    expect(session.swapsLeft).toBe(0)
    expect(session.reserve).toEqual([])
  })

  it('plays bare-handed when powers are closed to the player', () => {
    const session = sessionReducer(initialSession(veteran), { type: 'ready', judge, seed: 7, categoryIds: ['animaux'], reserve: [], pool: { id: 'p1' }, noPowers: true })

    expect(session.run!.powers).toEqual([])
  })

  it('pays like a challenge and leaves the record alone', () => {
    const started = sessionReducer(ready(), { type: 'start' })
    const typed = sessionReducer(started, { type: 'type', draft: `${started.run!.prompt.letter}nimal0` })
    const over = sessionReducer(typed, { type: 'time-up', at: 60 })

    expect(over.profile.bestScore).toBe(999)
    expect(over.profile.xp).toBeGreaterThan(over.run!.score)
  })

  it('counts for the record on a grid played for the first time (0154)', () => {
    const fresh = { ...NEW_PROFILE, lastPrompts: ['animaux:A'] }
    const countdown = sessionReducer(initialSession(fresh), { type: 'ready', judge, seed: 7, categoryIds: ['animaux'], reserve: [], pool: { id: 'p1', counts: true } })
    const started = sessionReducer(countdown, { type: 'start' })
    const typed = sessionReducer(started, { type: 'type', draft: `${started.run!.prompt.letter}nimal0` })
    const over = sessionReducer(typed, { type: 'time-up', at: 60 })

    expect(countdown.poolCounts).toBe(true)
    expect(over.run!.score).toBeGreaterThan(0)
    expect(over.profile.bestScore).toBe(over.run!.score)
    expect(over.profile.lastPrompts).toEqual(['animaux:A'])
  })
})

describe('ranksOnBoards', () => {
  const played = (extra: object) =>
    sessionReducer(initialSession(NEW_PROFILE), { type: 'ready', judge, seed: 7, categoryIds: ['animaux'], reserve: [], ...extra })

  it('keeps the runs the server ranks: a solo run, a pool grid played for the first time', () => {
    expect(ranksOnBoards(played({}))).toBe(true)
    expect(ranksOnBoards(played({ pool: { id: 'p1', counts: true } }))).toBe(true)
  })

  it('leaves out every run that never reaches `runs`', () => {
    expect(ranksOnBoards(initialSession(NEW_PROFILE))).toBe(false)
    expect(ranksOnBoards(played({ pool: { id: 'p1' } }))).toBe(false)
    expect(ranksOnBoards(played({ weekly: true, mode: 'specialist' }))).toBe(false)
    expect(ranksOnBoards(played({ weekly: true }))).toBe(false)
    expect(ranksOnBoards(played({ mode: 'reversed' }))).toBe(false)
    expect(ranksOnBoards(played({ challenge: { id: 'c1', powers: [] } }))).toBe(false)
  })
})

describe('permutation', () => {
  const swapper = { ...NEW_PROFILE, powers: ['permutation'], equipped: ['permutation'] }
  const countdown = sessionReducer(initialSession(swapper), {
    type: 'ready',
    judge,
    seed: 7,
    categoryIds: ['animaux'],
    reserve: ['pays'],
  })

  it('marque Permutation sur la partie qu’elle recrée', () => {
    expect(countdown.swapsLeft).toBe(2)
    expect(countdown.run!.usedPowers).toEqual([])

    const traded = sessionReducer(countdown, { type: 'swapped', judge, categoryIds: ['pays'], reserve: ['animaux'] })

    expect(traded.swapsLeft).toBe(1)
    expect(traded.run!.usedPowers).toEqual(['permutation'])
    // Un échange ne change pas la graine : c'est la liste de catégories qui bouge.
    expect(traded.run!.seed).toBe(countdown.run!.seed)
  })

  it('ne marque rien quand il n’y a plus d’échange', () => {
    const spent = { ...countdown, swapsLeft: 0 }

    expect(sessionReducer(spent, { type: 'swapped', judge, categoryIds: ['pays'], reserve: ['animaux'] })).toBe(spent)
  })
})

describe('proposals', () => {
  const proposal = (word: string, at: number) => ({ word, categoryId: 'animaux', at, lang: 'fr' })
  const proposed = (word: string, at: number) => sessionReducer(playing(), { type: 'propose', proposal: proposal(word, at) })

  it('keeps one proposal per word, however it was spelled', () => {
    const twice = sessionReducer(proposed('Axolotl', 1), { type: 'propose', proposal: proposal(' axolotl ', 2) })

    expect(twice.proposals).toEqual([proposal('Axolotl', 1)])
  })

  it('respells the word the summary hands back, and leaves the others alone', () => {
    const both = sessionReducer(proposed('axolotl', 1), { type: 'propose', proposal: proposal('narval', 2) })

    const amended = sessionReducer(both, { type: 'proposal-amended', at: 2, display: 'Narval' })

    expect(amended.proposals).toEqual([proposal('axolotl', 1), proposal('Narval', 2)])
  })

  it('drops the request taken back, and the next run starts with none', () => {
    const both = sessionReducer(proposed('axolotl', 1), { type: 'propose', proposal: proposal('narval', 2) })
    const withdrawn = sessionReducer(both, { type: 'proposal-withdrawn', at: 1 })

    expect(withdrawn.proposals).toEqual([proposal('narval', 2)])
    expect(sessionReducer(withdrawn, { type: 'ready', judge, seed: 7, categoryIds: ['animaux'], reserve: [] }).proposals).toEqual([])
  })

  it('ignores an empty word, and a respelling of no proposal at all', () => {
    expect(proposed(' ', 1).proposals).toEqual([])
    expect(sessionReducer(proposed('axolotl', 1), { type: 'proposal-amended', at: 9, display: 'x' }).proposals).toEqual([
      proposal('axolotl', 1),
    ])
  })
})

describe('Tricherie', () => {
  const spelling: Judge = { ...judge, spells: { joker: ['joker'], hush: ['chut'] }, common: (_, letter) => `${letter}nimal0` }
  const ready = () =>
    sessionReducer(initialSession({ ...NEW_PROFILE, powers: ['joker'], equipped: ['joker'] }), {
      type: 'ready',
      judge: spelling,
      seed: 7,
      categoryIds: ['animaux'],
      reserve: [],
    })

    it('écrit son mot dès que « Joker » est reconnu, sans valider', () => {
      const started = sessionReducer(ready(), { type: 'start' })
      const typed = sessionReducer(started, { type: 'type', draft: 'Joker' })

      expect(typed.run!.joker?.display).toBe(`${started.run!.prompt.letter}nimal0`)
      expect(typed.draft).toBe(typed.run!.joker!.display)
      expect(typed.live!.found?.joker).toBe(true)
      expect(chargesLeft(typed.run!, 'joker')).toBe(0)
    })

    it('ne se déclenche pas sans le pouvoir, ni sur un autre mot', () => {
      const starting = sessionReducer(
        sessionReducer(initialSession(NEW_PROFILE), { type: 'ready', judge: spelling, seed: 7, categoryIds: ['animaux'], reserve: [] }),
        { type: 'start' },
      )
      const typed = sessionReducer(starting, { type: 'type', draft: 'Joker' })
      expect(typed.run!.joker).toBeNull()
      expect(typed.live!.kind).not.toBe('spell')
    })
  })

  describe('le mot du Professeur', () => {
    const suggesting: Judge = { ...judge, suggest: (_, letter) => `${letter}nimal0` }
    const professing = { ...NEW_PROFILE, powers: ['professor'], equipped: ['professor'] }
    const ready = (profile = professing) =>
      sessionReducer(initialSession(profile), { type: 'ready', judge: suggesting, seed: 7, categoryIds: ['animaux'], reserve: [] })

      it('retient les mots proposés, puis marque leur première écriture une fois', () => {
        const started = sessionReducer(ready(), { type: 'start' })
        const proposed = `${started.run!.prompt.letter}nimal0`
        const skipped = sessionReducer(started, { type: 'skip', at: 5 })
        const over = sessionReducer(skipped, { type: 'time-up', at: 60 })
        expect(over.profile.professorWords).toEqual([proposed.toLowerCase()])
        expect(over.profile.professorWordsPlayed).toBe(0)

        const next = sessionReducer(ready({ ...professing, professorWords: over.profile.professorWords }), { type: 'start' })
        expect(next.run!.taught).toEqual([proposed.toLowerCase()])

        const typed = sessionReducer(next, { type: 'type', draft: proposed })
        expect(typed.live!.kind).toBe('accepted')
        const submitted = sessionReducer(typed, { type: 'submit', at: 10 })
        expect(submitted.cheer?.taught).toBe(true)

        const done = sessionReducer(submitted, { type: 'time-up', at: 60 })
        expect(done.profile.professorWordsPlayed).toBe(1)
        expect(done.profile.professorWords).toEqual([])
      })

      it('ne retient rien ni ne marque rien sans le pouvoir', () => {
        const plain = sessionReducer(initialSession(NEW_PROFILE), { type: 'ready', judge: suggesting, seed: 7, categoryIds: ['animaux'], reserve: [] })
        const skipped = sessionReducer(sessionReducer(plain, { type: 'start' }), { type: 'skip', at: 5 })
        const over = sessionReducer(skipped, { type: 'time-up', at: 60 })

        expect(over.profile.professorWords).toEqual([])
        expect(over.profile.professorWordsPlayed).toBe(0)
        expect(over.run!.taught).toEqual([])
      })
    })

describe('plus-ad-skipped', () => {
  it('counts the ad a Premium member was spared, and nothing for a free player', () => {
    const free = initialSession(NEW_PROFILE)
    expect(sessionReducer(free, { type: 'plus-ad-skipped' })).toBe(free)
    const plus = initialSession({ ...NEW_PROFILE, plusSince: 1 })
    expect(sessionReducer(plus, { type: 'plus-ad-skipped' }).profile.plusStats.adsSkipped).toBe(1)
  })
})
