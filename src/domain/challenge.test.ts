import { describe, expect, it } from 'vitest'
import {
  answersTo,
  applyChallengeRun,
  challengeCapacity,
  nextReveal,
  openChallengeNewsDue,
  OPEN_CHALLENGE_MAX_PLAYERS,
  racedPlayers,
  tallyAnswers,
  awardTrophies,
  challengeXp,
  defaultChallengePowers,
  mostSharedWords,
  needsPowerPick,
  scoreAt,
  settledScoreAt,
  settleChallenge,
  uniqueWords,
  type ChallengeEntry,
  type ChallengeWord,
  waitingSeats,
  type WaitingSeat,
} from './challenge'
import { NEW_PROFILE } from './progression'

function word(key: string, points: number, extra: Partial<ChallengeWord> = {}): ChallengeWord {
  return {
    categoryId: 'animaux',
    letter: key[0]!.toUpperCase(),
    key,
    display: key,
    points,
    tier: 'courant',
    approximate: false,
    seconds: 3,
    at: 10,
    ...extra,
  }
}

function entry(playerId: string, playedAt: number | null, words: ChallengeWord[], extra: Partial<ChallengeEntry> = {}): ChallengeEntry {
  return {
    playerId,
    playedAt,
    score: words.reduce((sum, found) => sum + found.points, 0),
    skips: 0,
    bestCombo: 1,
    words,
    ...extra,
  }
}

describe('settleChallenge', () => {
  it('keeps a word someone else also found whole, and pays a unique one a quarter more', () => {
    const standings = settleChallenge([
      entry('ana', 1, [word('chat', 10), word('lynx', 25)]),
      entry('bob', 2, [word('chat', 14), word('zebre', 12)]),
    ])

    const ana = standings.find((standing) => standing.playerId === 'ana')!
    expect(ana.score).toBe(10 + 31)
    expect(ana.unique).toBe(1)
    expect(ana.shared).toBe(1)
    expect(standings.find((standing) => standing.playerId === 'bob')!.score).toBe(14 + 15)
    expect(standings[0]!.playerId).toBe('ana')
  })

  it('leaves out who has not played, and ranks a tie by raw score then by who played first', () => {
    const standings = settleChallenge([
      entry('late', 5, [word('ane', 10)]),
      entry('early', 2, [word('ours', 10)]),
      entry('rich', 9, [word('ane', 20)]),
      entry('away', null, []),
    ])

    expect(standings.map((standing) => standing.playerId)).toEqual(['rich', 'early', 'late'])
  })

  it('tells words apart by category: « Mars » the planet is not « Mars » the fish', () => {
    const standings = settleChallenge([
      entry('ana', 1, [word('mars', 10, { categoryId: 'planetes' })]),
      entry('bob', 2, [word('mars', 10, { categoryId: 'poissons' })]),
    ])
    expect(standings.every((standing) => standing.unique === 1)).toBe(true)
  })
})

describe('recap words', () => {
  const entries = [
    entry('ana', 1, [word('chat', 10), word('lynx', 25, { tier: 'rare' })]),
    entry('bob', 2, [word('chat', 10), word('zebre', 12, { tier: 'peu commun' })]),
    entry('cyd', 3, [word('chat', 10), word('zebre', 12)]),
  ]

  it('names the most shared words, with who found them', () => {
    expect(mostSharedWords(entries).map((found) => [found.key, found.players])).toEqual([
      ['chat', ['ana', 'bob', 'cyd']],
      ['zebre', ['bob', 'cyd']],
    ])
  })

  it('names the words only one player found, rarest first', () => {
    expect(uniqueWords(entries).map((found) => found.key)).toEqual(['lynx'])
  })
})

describe('answersTo', () => {
  it('gives each player who played their words on that letter and category, in play order', () => {
    const entries = [
      entry('b', 20, [word('chat', 10), word('canada', 12, { categoryId: 'pays' })]),
      entry('a', 10, [word('chameau', 20), word('cheval', 15), word('lynx', 30)]),
      entry('c', 30, [word('lynx', 30)]),
      entry('d', null, []),
    ]
    const answers = answersTo(entries, { categoryId: 'animaux', letter: 'C' })
    expect(answers.map((answer) => [answer.playerId, answer.words.map((found) => found.key)])).toEqual([
      ['a', ['chameau', 'cheval']],
      ['b', ['chat']],
      ['c', []],
    ])
  })
})

describe('awardTrophies', () => {
  it('needs two runs to compare', () => {
    expect(awardTrophies([entry('ana', 1, [word('chat', 10)])])).toEqual([])
  })

  it('awards the slowest and fastest answers with their word, and skips an award nobody earned', () => {
    const trophies = awardTrophies([
      entry('ana', 1, [word('chat', 10, { seconds: 2 }), word('lynx', 25, { seconds: 19 })]),
      entry('bob', 2, [word('ours', 10, { seconds: 1.5 })], { skips: 3 }),
    ])
    const byId = Object.fromEntries(trophies.map((trophy) => [trophy.id, trophy]))

    expect(byId.slowest).toMatchObject({ playerId: 'ana', value: 19, word: 'lynx' })
    expect(byId.fastest).toMatchObject({ playerId: 'bob', value: 1.5, word: 'ours' })
    expect(byId.skipper).toMatchObject({ playerId: 'bob', value: 3 })
    expect(byId.typos).toBeUndefined()
    expect(byId.sheep).toBeUndefined()
  })

  it('gives a tie to whoever played first', () => {
    const trophies = awardTrophies([
      entry('late', 8, [word('ane', 10)], { skips: 2 }),
      entry('early', 1, [word('ours', 10)], { skips: 2 }),
    ])
    expect(trophies.find((trophy) => trophy.id === 'skipper')?.playerId).toBe('early')
  })
})

describe('scoreAt', () => {
  it('replays a rival: only the words validated by that second count', () => {
    const words = [word('chat', 10, { at: 4 }), word('lynx', 25, { at: 30 })]
    expect(scoreAt(words, 3)).toBe(0)
    expect(scoreAt(words, 4)).toBe(10)
    expect(scoreAt(words, 60)).toBe(35)
  })
})

describe('settledScoreAt', () => {
  it('draws the race on settled points: a unique word counts a quarter more', () => {
    const [mine] = settleChallenge([
      entry('a', 1, [word('chat', 10, { at: 4 }), word('lynx', 30, { at: 20 })]),
      entry('b', 2, [word('chat', 10, { at: 9 })]),
    ]).filter((standing) => standing.playerId === 'a')
    expect(settledScoreAt(mine!.words, 5)).toBe(10)
    expect(settledScoreAt(mine!.words, 20)).toBe(10 + 38)
    expect(settledScoreAt(mine!.words, 60)).toBe(mine!.score)
  })
})

describe('challenge progression', () => {
  it('pays a quarter more XP, and leaves the record and the locked prompts alone', () => {
    const profile = { ...NEW_PROFILE, bestScore: 50, lastPrompts: ['animaux:C'] }
    const after = applyChallengeRun(profile, { score: 200, words: ['chat'], bestCombo: 3, prompts: ['pays:F'] })

    expect(challengeXp(200)).toBe(250)
    expect(after.xp).toBe(250)
    expect(after.bestScore).toBe(50)
    expect(after.runs).toBe(1)
    expect(after.lastPrompts).toEqual(['animaux:C'])
  })

  it('bars Permutation, and asks for a pick only past two allowed powers', () => {
    const three = { ...NEW_PROFILE, bonuses: ['slot'], powers: ['permutation', 'joker', 'dodge'], equipped: ['permutation', 'dodge'] }
    expect(needsPowerPick(three)).toBe(false)
    expect(defaultChallengePowers(three)).toEqual(['dodge', 'joker'])
    expect(needsPowerPick({ ...three, powers: [...three.powers, 'magic'] })).toBe(true)
  })
})

describe('open challenges', () => {
  it('seats thirty when open, eight otherwise', () => {
    expect(challengeCapacity(true)).toBe(OPEN_CHALLENGE_MAX_PLAYERS)
    expect(challengeCapacity(false)).toBe(8)
  })

  it('lifts the tail of a long reveal at once, then the last five one by one', () => {
    const steps = [0]
    while (steps.at(-1)! < 30) steps.push(nextReveal(steps.at(-1)!, 30))
    expect(steps).toEqual([0, 25, 26, 27, 28, 29, 30])
    const short = [0]
    while (short.at(-1)! < 4) short.push(nextReveal(short.at(-1)!, 4))
    expect(short).toEqual([0, 1, 2, 3, 4])
  })

  it('colours the leaders and the player in a crowded race', () => {
    const standings = settleChallenge(
      Array.from({ length: 10 }, (_, index) => entry(`p${index}`, index + 1, [word(`w${index}`, 100 - index)])),
    )
    const raced = racedPlayers(standings, 'p9')
    expect([...raced].sort()).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p9'])
  })

  it('tallies answers word by word, the most found first', () => {
    const { words, silent } = tallyAnswers([
      { playerId: 'a', words: [word('brésil', 10)] },
      { playerId: 'b', words: [word('belgique', 10), word('brésil', 10)] },
      { playerId: 'c', words: [word('brésil', 10, { approximate: true })] },
      { playerId: 'd', words: [] },
    ])
    expect(words.map((tallied) => [tallied.key, tallied.players.length])).toEqual([
      ['brésil', 3],
      ['belgique', 1],
    ])
    expect(words[0]!.approximate).toBe(false)
    expect(silent).toBe(1)
  })
})

describe('openChallengeNewsDue', () => {
  it('announces open challenges once, to whoever played before the run', () => {
    expect(openChallengeNewsDue(0, false)).toBe(false)
    expect(openChallengeNewsDue(1, false)).toBe(true)
    expect(openChallengeNewsDue(40, true)).toBe(false)
  })
})

describe('waitingSeats', () => {
  const seat = (playerId: string, extra: Partial<WaitingSeat> = {}): WaitingSeat => ({ playerId, playedAt: null, playing: false, me: false, ...extra })

  it('lists who plays, then the player, then the others as they sat, and leaves out who played', () => {
    const seats = [seat('a'), seat('b', { playedAt: 1 }), seat('me', { me: true }), seat('c', { playing: true }), seat('d')]
    expect(waitingSeats(seats).shown.map((one) => one.playerId)).toEqual(['c', 'me', 'a', 'd'])
  })

  it('counts the rest past the limit, never the player nor those playing', () => {
    const seats = [seat('a'), seat('b'), seat('c', { playing: true }), seat('d', { playing: true }), seat('me', { me: true })]
    const { shown, hidden } = waitingSeats(seats, 2)
    expect(shown.map((one) => one.playerId)).toEqual(['c', 'd', 'me'])
    expect(hidden).toBe(2)
  })
})
