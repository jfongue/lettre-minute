import { describe, expect, it } from 'vitest'
import { NO_USAGE, type WordUsage } from './rarity'
import {
  arm,
  celerityDue,
  CLEAN_MIN_WORDS,
  createRun,
  EASY_ANSWERS,
  EASY_LETTERS,
  inspect,
  letterShares,
  letterWeight,
  markPowerUsed,
  promptOutcomes,
  raceSeconds,
  recall,
  remainingSeconds,
  RUN_SECONDS,
  runMilestones,
  runScore,
  SKIP_PENALTY_SECONDS,
  freeLetter,
  skip,
  submit,
  THIN_PROMPT_WORDS,
  nextPrompt,
  type Judge,
  type Run,
} from './run'
import { FLAWLESS_STREAK, type PowerId } from './powers'
import { buildWordPack, commonWord, findWord, lettersWithEnough, mirrorPack, type WordPack } from './words'
import { ENDURANCE_TIME_BONUS, MODE_SECONDS, RACE_WORDS, RECALL_SECONDS } from './modes'
import { compactWord } from './text'
import { runTuning } from './tuning'

/** A pack with enough words per letter that every letter can be prompted. */
function packOf(categoryId: string, words: readonly string[]): WordPack {
  return buildWordPack(categoryId, words.map((word) => [word, 50, 1] as const))
}

const LETTERS = 'ABCDEFGHIJLMNOPRSTV'.split('')
const PER_LETTER = 12
const animals = packOf(
  'animaux',
  LETTERS.flatMap((letter) => Array.from({ length: PER_LETTER }, (_, i) => `${letter}nimal${i}`)),
)
const countries = packOf(
  'pays',
  LETTERS.flatMap((letter) => Array.from({ length: PER_LETTER }, (_, i) => `${letter}ays${i}`)),
)

function judgeOf(usage: Record<string, WordUsage> = {}): Judge {
  const packs = new Map([
    ['animaux', animals],
    ['pays', countries],
  ])
  return {
    find: (categoryId, word) => {
      const pack = packs.get(categoryId)
      return pack ? findWord(pack, word) : null
    },
    usage: (word) => usage[word] ?? NO_USAGE,
    known: () => PER_LETTER,
    letters: (categoryId) => {
      const pack = packs.get(categoryId)
      return pack ? lettersWithEnough(pack, PER_LETTER) : []
    },
  }
}

const judge = judgeOf()

/**
 * Un dictionnaire où chaque lettre a douze mots de plus en plus connus : le
 * premier est peu commun, le dernier ne se fait jamais remarquer. De quoi faire
 * servir Complication, et de quoi mesurer une frappe.
 */
const rareAnimals = buildWordPack('animaux', [
  ...LETTERS.flatMap((letter) =>
    Array.from({ length: PER_LETTER }, (_, i) => [`${letter}nimal${i}`, 10 + i * 20, i] as const),
  ),
  ['Hippopotame', 5, 0] as const,
])
const rareJudge: Judge = {
  find: (_, word, tolerance) => findWord(rareAnimals, word, tolerance),
  usage: () => NO_USAGE,
  letters: () => lettersWithEnough(rareAnimals, PER_LETTER),
  known: () => PER_LETTER,
  spells: { joker: ['joker'], hush: ['chut'] },
  common: (_, letter, played) => commonWord(rareAnimals, letter, played),
}
const runWith = (...powers: PowerId[]): Run => createRun({ seed: 11, categoryIds: ['animaux'], powers }, rareJudge)
const onLetter = (run: Run, letter: string): Run => ({ ...run, prompt: { ...run.prompt, letter } })

function answerOf(run: Run): string {
  return `${run.prompt.letter}${run.prompt.categoryId === 'pays' ? 'ays' : 'nimal'}0`
}

describe('createRun', () => {
  it('opens on a prompt the dictionary can answer', () => {
    const run = createRun({ seed: 1, categoryIds: ['animaux', 'pays'] }, judge)

    expect(run.categoryIds).toContain(run.prompt.categoryId)
    expect(judge.letters(run.prompt.categoryId)).toContain(run.prompt.letter)
    expect(run.score).toBe(0)
  })

  it('deals the same run twice from the same seed', () => {
    const first = createRun({ seed: 12, categoryIds: ['animaux', 'pays'] }, judge)
    const second = createRun({ seed: 12, categoryIds: ['animaux', 'pays'] }, judge)

    expect(first.prompt).toEqual(second.prompt)
  })
})

describe('inspect', () => {
  const run = createRun({ seed: 3, categoryIds: ['animaux'] }, judge)

  it('says nothing about an empty field', () => {
    expect(inspect(run, '   ', judge).kind).toBe('empty')
  })

  it('refuses a word that does not start with the letter', () => {
    const other = run.prompt.letter === 'A' ? 'Bnimal0' : 'Animal0'

    expect(inspect(run, other, judge).kind).toBe('wrong-letter')
  })

  it('refuses a word the dictionary does not carry', () => {
    expect(inspect(run, `${run.prompt.letter}bracadabrantesque`, judge).kind).toBe('unknown')
  })

  it('accepts a known word and prices it before it is played', () => {
    const verdict = inspect(run, answerOf(run), judge)

    expect(verdict.kind).toBe('accepted')
    expect(verdict.found?.points).toBeGreaterThan(0)
    expect(verdict.found?.tier).toBeTruthy()
  })

  it('does not touch the run', () => {
    const before = { ...run }
    inspect(run, answerOf(run), judge)

    expect(run).toEqual(before)
  })
})

describe('submit', () => {
  it('banks the word, draws a new prompt and chains the combo', () => {
    const run = createRun({ seed: 5, categoryIds: ['animaux', 'pays'] }, judge)
    const played = submit(run, answerOf(run), judge)

    expect(played.verdict.kind).toBe('accepted')
    expect(played.run.score).toBeGreaterThan(0)
    expect(played.run.found).toHaveLength(1)
    expect(played.run.combo).toBe(1)
    expect(played.run.prompt).not.toEqual(run.prompt)
  })

  it('leaves the run untouched when the word is refused', () => {
    const run = createRun({ seed: 6, categoryIds: ['animaux'] }, judge)
    const played = submit(run, 'mot inconnu du dictionnaire', judge)

    expect(played.run).toBe(run)
  })

  it('refuses a word already given in this run', () => {
    let run = createRun({ seed: 7, categoryIds: ['animaux'] }, judge)
    const word = answerOf(run)
    run = submit(run, word, judge).run
    // The same word only comes up again if the letter comes up again.
    const again = { ...run, prompt: { ...run.prompt, letter: word[0]!.toUpperCase() } }

    expect(inspect(again, word, judge).kind).toBe('already')
  })

  it('pays a chained answer more than a cold one', () => {
    const run = createRun({ seed: 8, categoryIds: ['animaux'] }, judge)
    const cold = submit(run, answerOf(run), judge)
    const hot = submit({ ...run, combo: 5 }, answerOf(run), judge)

    expect(hot.run.score).toBeGreaterThan(cold.run.score)
  })
})

describe('formes fléchies', () => {
  it('refuses the plural of a word already answered', () => {
    const pack = buildWordPack('animaux', [['Canard', 50, 1], ['Canards', 50, 0.5, 'canard']])
    const only: Judge = {
      find: (_, word) => findWord(pack, word),
      usage: () => NO_USAGE,
      letters: () => ['C'],
      known: () => PER_LETTER,
    }
    let run = createRun({ seed: 1, categoryIds: ['animaux'] }, only)
    run = submit(run, 'canard', only).run

    expect(run.found[0]!.word).toBe('canard')
    expect(inspect({ ...run, prompt: { categoryId: 'animaux', letter: 'C' } }, 'canards', only).kind).toBe('already')
  })
})

describe('orthographe approchée', () => {
  const pack = buildWordPack('animaux', [['Libellule', 0, 2.16], ['Lynx', 60, 1]])
  const soft: Judge = {
    find: (_, word) => findWord(pack, word),
    usage: () => NO_USAGE,
    letters: () => ['L'],
    known: () => PER_LETTER,
  }

  it('accepts a one-letter slip and pays it the flat rate', () => {
    const run = { ...createRun({ seed: 1, categoryIds: ['animaux'] }, soft), prompt: { categoryId: 'animaux', letter: 'L' } }
    const exact = inspect(run, 'libellule', soft)
    const slipped = inspect(run, 'libelule', soft)

    expect(slipped.kind).toBe('accepted')
    expect(slipped.found?.display).toBe('Libellule')
    expect(slipped.found?.approximate).toBe(true)
    expect(slipped.found?.tier).toBe('courant')
    expect(slipped.found!.points).toBeLessThan(exact.found!.points)
  })

  it('counts a corrected answer as the word itself', () => {
    const run = { ...createRun({ seed: 2, categoryIds: ['animaux'] }, soft), prompt: { categoryId: 'animaux', letter: 'L' } }
    const played = submit(run, 'libelule', soft)

    expect(played.run.used).toEqual(['libellule'])
    expect(inspect(played.run, 'libellule', soft).kind).toBe('already')
  })

  it('times a word from the moment its prompt appeared, a skip included', () => {
    const run = createRun({ seed: 3, categoryIds: ['animaux'] }, soft)
    const skipped = { ...skip(run, soft, 7), prompt: { categoryId: 'animaux', letter: 'L' } }
    const played = submit(skipped, 'libellule', soft, 19)

    expect(played.run.found[0]?.seconds).toBe(12)
    expect(played.run.found[0]?.at).toBe(19)
    expect(played.run.promptAt).toBe(19)
  })
})

describe('skip', () => {
  it('costs clock, breaks the chain and moves on', () => {
    const run = { ...createRun({ seed: 9, categoryIds: ['animaux', 'pays'] }, judge), combo: 4 }
    const after = skip(run, judge)

    expect(after.penaltySeconds).toBe(SKIP_PENALTY_SECONDS)
    expect(after.combo).toBe(0)
    expect(after.skips).toBe(1)
    expect(after.prompt).not.toEqual(run.prompt)
    expect(after.score).toBe(run.score)
  })
})

describe('remainingSeconds', () => {
  it('takes the skips off the clock', () => {
    const run = createRun({ seed: 10, categoryIds: ['animaux'] }, judge)

    expect(remainingSeconds(run, 0)).toBe(RUN_SECONDS)
    expect(remainingSeconds(skip(run, judge), 10)).toBe(RUN_SECONDS - 10 - SKIP_PENALTY_SECONDS)
  })

  it('never goes below zero', () => {
    const run = createRun({ seed: 11, categoryIds: ['animaux'] }, judge)

    expect(remainingSeconds(run, 500)).toBe(0)
  })
})

describe('prompts locked from the previous run', () => {
  function playThrough(run: Run, steps: number): Run {
    let current = run
    for (let i = 0; i < steps; i++) current = skip(current, judge)
    return current
  }

  it('never deals a pair the previous run dealt', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const previous = playThrough(createRun({ seed, categoryIds: ['animaux', 'pays'] }, judge), 12)
      const next = playThrough(
        createRun({ seed: seed + 1000, categoryIds: ['animaux', 'pays'], avoid: previous.dealt }, judge),
        12,
      )
      for (const key of next.dealt) expect(previous.dealt).not.toContain(key)
    }
  })

  it('remembers every prompt it dealt, skipped ones included', () => {
    const run = createRun({ seed: 3, categoryIds: ['animaux', 'pays'] }, judge)
    const skipped = skip(run, judge)
    expect(skipped.dealt).toEqual([
      `${run.prompt.categoryId}:${run.prompt.letter}`,
      `${skipped.prompt.categoryId}:${skipped.prompt.letter}`,
    ])
  })

  it('gives way when a category has no other letter left', () => {
    const everything = LETTERS.map((letter) => `animaux:${letter}`)
    const run = createRun({ seed: 5, categoryIds: ['animaux'], avoid: everything }, judge)
    expect(LETTERS).toContain(run.prompt.letter)
  })
})

describe('odds of a pair', () => {
  /** Animals only: C has plenty of known words, Z and Q a handful. */
  function judgeKnowing(known: Record<string, number>): Judge {
    return {
      find: (_, word) => findWord(animals, word),
      usage: () => NO_USAGE,
      letters: () => Object.keys(known),
      known: (_, letter) => known[letter] ?? 0,
    }
  }

  it('deals a rare letter less often, but deals it', () => {
    const odds = judgeKnowing({ C: 300, Z: 3 })
    const counts = { C: 0, Z: 0 }
    for (let seed = 1; seed <= 2000; seed++) {
      counts[createRun({ seed, categoryIds: ['animaux'] }, odds).prompt.letter as 'C' | 'Z']++
    }

    expect(counts.Z).toBeGreaterThan(100)
    expect(counts.C).toBeGreaterThan(counts.Z * 2)
  })

  it('deals a thin pair rarer alone than in a shared run, which keeps its odds', () => {
    const odds = judgeKnowing({ C: 300, X: 2 })
    const thinDeals = (shared: boolean) => {
      let deals = 0
      for (let seed = 1; seed <= 2000; seed++) if (createRun({ seed, categoryIds: ['animaux'], shared, easyDraws: 0 }, odds).prompt.letter === 'X') deals++
      return deals
    }
    const [alone, shared] = [thinDeals(false), thinDeals(true)]

    expect(alone).toBeGreaterThan(0)
    expect(alone * 3).toBeLessThan(shared)
  })

  it('never deals a thin pair twice in a run while another is left', () => {
    const thin = judgeKnowing({ A: 1, B: 2, C: 3, D: THIN_PROMPT_WORDS - 1 })
    let run = createRun({ seed: 9, categoryIds: ['animaux'] }, thin)
    for (let i = 0; i < 3; i++) run = skip(run, thin)

    expect(new Set(run.dealt).size).toBe(4)
  })

  it('keeps a challenge in step whether Magie freed a letter or not', () => {
    const thin = judgeKnowing({ A: 1, B: 2, C: 3, D: 4, E: 5 })
    const seed = 21
    const plain = createRun({ seed, categoryIds: ['animaux'], powers: ['magic'], shared: true }, thin)
    const magic = freeLetter(plain)
    let [left, right] = [plain, magic]
    const prompts: [string, string][] = []
    for (let i = 0; i < 3; i++) {
      left = skip(left, thin)
      right = skip(right, thin)
      prompts.push([left.prompt.letter, right.prompt.letter])
    }

    expect(magic.letterFreed).toBe(true)
    expect(prompts.every(([a, b]) => a === b)).toBe(true)
  })

  it('deals a shared run the same pairs whatever powers it wears, and Divination shows them', () => {
    const stocked = judgeKnowing({ A: 50, B: 50, C: 2, D: 50, E: 1 })
    const worn: PowerId[] = ['divination', 'magic', 'dodge', 'double-skip', 'chatter', 'latecomer', 'flawless', 'complication']
    for (let seed = 1; seed <= 30; seed++) {
      let bare = createRun({ seed, categoryIds: ['animaux'], shared: true }, stocked)
      let armed = freeLetter(createRun({ seed, categoryIds: ['animaux'], powers: worn, shared: true }, stocked))
      for (let i = 0; i < 6; i++) {
        const shown = nextPrompt(armed, stocked)
        bare = skip(bare, stocked)
        armed = skip(armed, stocked)
        expect(armed.prompt).toEqual(shown)
        expect(armed.prompt).toEqual(bare.prompt)
      }
    }
  })

  it('never deals a passed pair again in a run played alone', () => {
    const stocked = judgeKnowing({ A: 50, B: 50, C: 50, D: 50, E: 50, F: 50 })
    for (let seed = 1; seed <= 50; seed++) {
      let run = createRun({ seed, categoryIds: ['animaux'] }, stocked)
      const letters = [run.prompt.letter]
      for (let i = 0; i < 5; i++) letters.push((run = skip(run, stocked)).prompt.letter)

      expect(new Set(letters).size).toBe(6)
    }
  })

  it('deals passed pairs again once nothing else is left', () => {
    const stocked = judgeKnowing({ A: 50, B: 50 })
    let run = createRun({ seed: 9, categoryIds: ['animaux'] }, stocked)
    for (let i = 0; i < 4; i++) run = skip(run, stocked)

    expect(['A', 'B']).toContain(run.prompt.letter)
  })

  it('shows through Divination the pair a skip deals', () => {
    const stocked = judgeKnowing({ A: 50, B: 50, C: 50 })
    let run = createRun({ seed: 4, categoryIds: ['animaux'] }, stocked)
    for (let i = 0; i < 4; i++) {
      const shown = nextPrompt(run, stocked)
      run = skip(run, stocked)
      expect(run.prompt).toEqual(shown)
    }
  })

  it('lets a well-stocked pair come back in a shared run, passed or not', () => {
    const stocked = judgeKnowing({ A: THIN_PROMPT_WORDS, B: THIN_PROMPT_WORDS })
    let run = createRun({ seed: 9, categoryIds: ['animaux'], shared: true }, stocked)
    const letters = [run.prompt.letter]
    for (let i = 0; i < 20; i++) letters.push((run = skip(run, stocked)).prompt.letter)

    expect(letters.filter((letter) => letter === 'A').length).toBeGreaterThan(1)
  })

  it('deals a pair alone by how often players succeed on it, whatever its known words', () => {
    // A a trente fois plus de mots connus, mais les joueurs le laissent vide.
    const base = judgeKnowing({ A: 300, B: 10 })
    const crowd: Judge = { ...base, success: (_, letter) => (letter === 'A' ? 0.2 : 0.8) }
    const deals = (shared: boolean) => {
      const counts = { A: 0, B: 0 }
      for (let seed = 1; seed <= 2000; seed++) counts[createRun({ seed, categoryIds: ['animaux'], shared }, crowd).prompt.letter as 'A' | 'B']++
      return counts
    }
    const alone = deals(false)

    expect(alone.B).toBeGreaterThan(alone.A * 20)
    expect(alone.A).toBeGreaterThan(0)
    // Un défi ne lit pas la foule : ses mots connus décident encore.
    const shared = deals(true)
    expect(shared.A).toBeGreaterThan(shared.B)
  })

  it('deals the hard pairs more often as the run answers more, and Divination still tells the truth', () => {
    const base = judgeKnowing({ A: 300, B: 10, C: 10 })
    const crowd: Judge = { ...base, success: (_, letter) => (letter === 'A' ? 0.2 : 0.8) }
    const hardDeals = (answered: number) => {
      let deals = 0
      for (let seed = 1; seed <= 2000; seed++) {
        const run = createRun({ seed, categoryIds: ['animaux'] }, crowd)
        const settled = Array.from({ length: answered }, () => ({ prompt: { categoryId: 'animaux', letter: 'B' }, passed: false }))
        const onScreen = { categoryId: 'animaux', letter: 'C' }
        if (nextPrompt({ ...run, prompt: onScreen, settled, avoid: [], dealt: [] }, crowd).letter === 'A') deals++
      }
      return deals
    }
    const [early, late] = [hardDeals(0), hardDeals(20)]

    expect(late).toBeGreaterThan(early * 4)
    // Le mot écrit sur la question à l'écran ne change pas ce qu'elle annonce.
    let run = createRun({ seed: 3, categoryIds: ['animaux'] }, crowd)
    for (let i = 0; i < 12; i++) {
      const foretold = nextPrompt(run, crowd)
      run = skip(run, crowd)
      expect(run.prompt).toEqual(foretold)
    }
  })

  it('multiplies the maintainer’s brake into the odds', () => {
    const base = judgeKnowing({ A: 50, B: 50 })
    const braked: Judge = { ...base, success: () => 0.8, pull: (_, letter) => (letter === 'A' ? 0.25 : 1) }
    const counts = { A: 0, B: 0 }
    for (let seed = 1; seed <= 2000; seed++) counts[createRun({ seed, categoryIds: ['animaux'] }, braked).prompt.letter as 'A' | 'B']++

    expect(counts.B).toBeGreaterThan(counts.A * 2)
    expect(counts.A).toBeGreaterThan(0)
  })
})

describe('promptOutcomes', () => {
  it('reports the pairs the run settled, and not the one still on screen', () => {
    const run = createRun({ seed: 9, categoryIds: ['animaux', 'pays'] }, judge)
    const answered = submit(run, answerOf(run), judge).run
    const skipped = skip(answered, judge)
    const outcomes = promptOutcomes(skipped)

    expect(outcomes).toEqual([
      { prompt: run.prompt, passed: false },
      { prompt: answered.prompt, passed: true },
    ])
  })

  it('says nothing of a run that left nothing behind', () => {
    expect(promptOutcomes(createRun({ seed: 4, categoryIds: ['animaux'] }, judge))).toEqual([])
  })
})

describe('celerityDue', () => {
  const accepted = (display: string, edits: number): Parameters<typeof celerityDue>[0] => ({
    kind: 'accepted',
    found: {
      prompt: { categoryId: 'animaux', letter: 'E' },
      word: display,
      display,
      points: 1,
      rarity: 0,
      tier: 'courant',
      approximate: edits > 0,
      edits,
      joker: false,
      taught: false,
      boost: 1,
    },
  })

  it('validates an exact word and a slip', () => {
    expect(celerityDue(accepted('éléphant', 0), 'Éléphant')).toBe(true)
    expect(celerityDue(accepted('éléphant', 1), 'elephamt')).toBe(true)
    expect(celerityDue(accepted('éléphant', 1), 'elephantt')).toBe(true)
    expect(celerityDue(accepted('éléphant', 2), 'elepant')).toBe(true)
  })

  it('waits for the last letter of a word spelled right so far', () => {
    expect(celerityDue(accepted('éléphant', 1), 'elephan')).toBe(false)
    expect(celerityDue(accepted('éléphant', 1), 'elepant')).toBe(false)
  })

  it('never validates what the dictionary did not accept', () => {
    expect(celerityDue({ kind: 'unknown', found: null }, 'xyz')).toBe(false)
    expect(celerityDue(null, '')).toBe(false)
  })
})

describe('letterShares', () => {
  // « Banane » est connue, « Cactus » ne l'est pas (aucun signal), et « Chats »
  // n'est qu'une forme fléchie de « Chat » : elle ne compte pas pour un mot de
  // plus sous son C.
  const pack = buildWordPack('animaux', [
    ...Array.from({ length: 3 }, (_, i) => [`Abeille${i}`, 50, 1] as const),
    ['Banane', 50, 1],
    ['Cactus', 0, 0],
    ['Chat', 50, 1],
    ['Chats', 50, 1, 'chat'],
  ])

  it('gives each letter its share of a run played alone', () => {
    const shares = letterShares(pack)
    const weight = (known: number) => letterWeight(known, 'first', true)
    const total = weight(3) + 2 * weight(1)
    expect(shares.get('A')).toBeCloseTo(weight(3) / total, 10)
    expect(shares.get('B')).toBeCloseTo(weight(1) / total, 10)
    expect(shares.get('C')).toBeCloseTo(weight(1) / total, 10)
    expect([...shares.values()].reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 10)
  })

  it('leaves out a letter the draw would never take', () => {
    expect(letterShares(pack).has('D')).toBe(false)
  })
})

describe('les modes de la réserve', () => {
  /** Une catégorie dont chaque lettre finit douze mots : de quoi tirer par la fin. */
  const endings = packOf(
    'animaux',
    LETTERS.flatMap((letter) => Array.from({ length: PER_LETTER }, (_, i) => `Animal${i}${letter}`)),
  )

  /** Le même dictionnaire jugé sur la dernière lettre, comme le fait `createJudge`. */
  function reversedJudgeOf(): Judge {
    const pack = mirrorPack(endings)
    return {
      find: (categoryId, word) =>
        categoryId === 'animaux' ? findWord(pack, [...compactWord(word)].reverse().join('')) : null,
      usage: () => NO_USAGE,
      known: () => PER_LETTER,
      letters: () => lettersWithEnough(pack, PER_LETTER),
    }
  }

  it('retard : la question affichée part sans réponse, et c’est elle qu’on joue ensuite', () => {
    const run = createRun({ seed: 5, mode: 'delayed', categoryIds: ['animaux'] }, judge)
    expect(run.armed).toBe(false)
    expect(inspect(run, '', judge)).toEqual({ kind: 'empty', found: null })
    // Le texte ne lance rien : la question part à vide, et le champ le dit.
    expect(inspect(run, 'Rien', judge)).toEqual({ kind: 'must-empty', found: null })
    expect(arm(run, judge, 'Rien')).toBe(run)
    expect(skip(run, judge)).toBe(run)

    const started = arm(run, judge)
    expect(started.armed).toBe(true)
    expect(started.answer).toEqual(run.prompt)
    expect(started.drawn).toBe(2)
    // Le champ répond à la question quittée, pas à celle de l'écran.
    expect(inspect(started, answerOf(run), judge).kind).toBe('accepted')
    expect(submit(started, answerOf(run), judge).run.score).toBeGreaterThan(0)
  })

  it('endurance : un mot rend des secondes selon sa rareté', () => {
    const run = createRun({ seed: 3, mode: 'endurance', categoryIds: ['animaux'] }, judge)
    expect(remainingSeconds(run, 0)).toBe(30)

    const played = submit(run, answerOf(run), judge)
    expect(played.verdict.kind).toBe('accepted')
    const bonus = played.verdict.found ? ENDURANCE_TIME_BONUS[played.verdict.found.tier] : 0
    expect(bonus).toBeGreaterThan(0)
    expect(played.run.bonusSeconds).toBe(bonus)
    expect(remainingSeconds(played.run, 1)).toBe(29 + bonus)
    // Le score du mode est le temps tenu, pas les points des mots.
    expect(runScore(played.run)).toBe(30 + bonus)
    expect(runScore(played.run)).not.toBe(played.run.score)
  })

  it('endurance : le score ne descend jamais sous zéro', () => {
    const run = { ...createRun({ seed: 4, mode: 'endurance', categoryIds: ['animaux'] }, judge), penaltySeconds: 40 }
    expect(runScore(run)).toBe(0)
  })

  /** Un mot juste encore jamais joué : la course en demande dix, souvent sur la même lettre. */
  const freshAnswer = (run: Run) =>
    Array.from({ length: PER_LETTER }, (_, i) => `${run.prompt.letter}nimal${i}`).find((word) => inspect(run, word, judge).kind === 'accepted')!

  it('course : la partie s’arrête au dixième mot, et son temps compte les passes', () => {
    let run = createRun({ seed: 6, mode: 'race', categoryIds: ['animaux'] }, judge)
    expect(remainingSeconds(run, 0)).toBe(MODE_SECONDS.race)
    run = skip(run, judge, 2)
    for (let n = 1; n < RACE_WORDS; n++) run = submit(run, freshAnswer(run), judge, 3 * n).run
    expect(run.found).toHaveLength(RACE_WORDS - 1)
    expect(raceSeconds(run)).toBeNull()
    expect(runScore(run)).toBe(0)
    expect(remainingSeconds(run, 30)).toBe(MODE_SECONDS.race - 30 - SKIP_PENALTY_SECONDS)

    run = submit(run, freshAnswer(run), judge, 41.25).run
    // Le dixième mot à 41,25 s, une passe à 5 s : 46,3 s, et l'arrivée vide le chrono.
    expect(raceSeconds(run)).toBe(46.3)
    expect(remainingSeconds(run, 41.25)).toBe(0)
    expect(runScore(run)).toBe(Math.round((MODE_SECONDS.race - 46.3) * 10) / 10)
  })

  it('course : un temps plus court rend un score plus grand', () => {
    const finish = (at: number) => {
      let run = createRun({ seed: 7, mode: 'race', categoryIds: ['animaux'] }, judge)
      for (let n = 1; n <= RACE_WORDS; n++) run = submit(run, freshAnswer(run), judge, (at * n) / RACE_WORDS).run
      return run
    }
    expect(runScore(finish(30))).toBeGreaterThan(runScore(finish(60)))
    expect(raceSeconds({ ...finish(30), mode: 'solo' })).toBeNull()
  })

  it('retard : revoir la question à remplir coûte trois secondes', () => {
    const run = createRun({ seed: 5, mode: 'delayed', categoryIds: ['animaux'] }, judge)
    // Rien à rappeler avant le premier mot.
    expect(recall(run)).toBe(run)

    const started = arm(run, judge)
    const recalled = recall(started)
    expect(recalled.penaltySeconds).toBe(RECALL_SECONDS)
    expect(remainingSeconds(recalled, 0)).toBe(60 - RECALL_SECONDS)
    // Seul le retard paie ce rappel.
    const solo: Run = { ...started, mode: 'solo' }
    expect(recall(solo)).toBe(solo)
  })

  it('renversé : le tirage pèse ses lettres droit, le mode normal en logarithme', () => {
    // Le E des pays revient souvent, la lettre qu'un seul mot connaît presque jamais.
    expect(letterWeight(90, 'last')).toBe(90)
    expect(letterWeight(90, 'last') / letterWeight(1, 'last')).toBe(90)
    expect(letterWeight(90) / letterWeight(1)).toBeLessThan(7)
  })

  it('une partie seule freine un couple maigre, une partie partagée garde son poids', () => {
    expect(letterWeight(4, 'first', true)).toBeCloseTo(letterWeight(4) * (4 / THIN_PROMPT_WORDS), 10)
    expect(letterWeight(1, 'first', true)).toBeGreaterThan(0)
    // Au-delà du seuil, rien ne change.
    expect(letterWeight(THIN_PROMPT_WORDS, 'first', true)).toBe(letterWeight(THIN_PROMPT_WORDS))
    expect(letterWeight(90, 'first', true)).toBe(letterWeight(90))
    expect(letterWeight(90, 'first', true) / letterWeight(1, 'first', true)).toBeGreaterThan(50)
  })

  describe('markPowerUsed', () => {
  it('marque un pouvoir une fois, dans l’ordre de sa première activation', () => {
    const run = runWith('joker', 'magic')
    const magic = markPowerUsed(run, 'magic')

    expect(markPowerUsed(magic, 'magic')).toBe(magic)
    expect(markPowerUsed(magic, 'joker').usedPowers).toEqual(['magic', 'joker'])
  })

  it('suit les pouvoirs qui ont réellement servi pendant la partie', () => {
    // Magie libère la lettre, Esquive et Passe-passe agissent au passage.
    const magic = freeLetter(runWith('magic', 'dodge'))
    expect(magic.usedPowers).toEqual(['magic'])
    expect(skip(magic, rareJudge, 6).usedPowers).toEqual(['magic', 'dodge'])

    // Silence et Tricherie se lancent depuis le champ.
    expect(submit(runWith('hush'), 'chut', rareJudge, 20).run.usedPowers).toEqual(['hush'])
    expect(submit(onLetter(runWith('joker'), 'M'), 'Joker', rareJudge, 3).run.usedPowers).toEqual(['joker'])

    // Bavardage se lance par un mot qui finit en « … », Retardataire dans les dix dernières secondes.
    expect(submit(onLetter(runWith('chatter'), 'A'), 'Animal0…', rareJudge, 1).run.usedPowers).toEqual(['chatter'])
    expect(submit(onLetter(runWith('latecomer'), 'A'), 'Animal0', rareJudge, 56).run.usedPowers).toEqual(['latecomer'])

    // Deux lettres corrigées n'existent que sous Dyslexie, un bonus de points que sous Complication.
    expect(submit(onLetter(runWith('dyslexia'), 'H'), 'Hipopotmae', rareJudge, 1).run.usedPowers).toEqual(['dyslexia'])
    expect(submit(onLetter(runWith('complication'), 'A'), 'Animal0', rareJudge, 1).run.usedPowers).toEqual(['complication'])

    // Sans faute ne sert qu'au troisième mot exact, celui où il paie.
    let flawless = onLetter(runWith('flawless'), 'A')
    for (let index = 0; index < FLAWLESS_STREAK; index++) {
      flawless = submit(
        { ...flawless, prompt: { ...flawless.prompt, letter: 'A' }, promptAt: index, used: [] },
        `Animal${index}`,
        rareJudge,
        index + 1,
      ).run
    }
    expect(flawless.usedPowers).toEqual(['flawless'])
  })
})

describe('runMilestones', () => {
  it('retient la plus longue forme et la frappe la plus vive', () => {
    // Huit lettres en deux secondes : 40 dixièmes de lettre par seconde.
    const run = onLetter(runWith(), 'A')
    const eight = submit({ ...run, promptAt: 0 }, 'Animal10', rareJudge, 2)

    expect(runMilestones(eight.run).longest).toBe(8)
    expect(runMilestones(eight.run).speed).toBe(40)

    // Le mot le plus vif l'emporte : sept lettres en une demi-seconde.
    const faster = submit(eight.run, `${eight.run.prompt.letter}nimal0`, rareJudge, 2.5)
    expect(runMilestones(faster.run).speed).toBe(140)
  })

  it('ne juge la frappe que sur les mots d’au moins cinq lettres trouvés en 0,4 s', () => {
    const run = onLetter(runWith(), 'A')
    const brief = submit({ ...run, promptAt: 0 }, 'Animal0', rareJudge, 0.3)

    expect(brief.run.found[0]!.display).toHaveLength(7)
    expect(runMilestones(brief.run).speed).toBe(0)
  })

  it('ne compte une partie propre qu’à dix mots trouvés, sans question laissée', () => {
    let run = runWith()
    for (let step = 0; step < CLEAN_MIN_WORDS; step++) {
      run = submit(run, `${run.prompt.letter}nimal${step}`, rareJudge, step + 1).run
    }

    expect(run.found).toHaveLength(CLEAN_MIN_WORDS)
    expect(runMilestones(run).clean).toBe(true)
    // Un mot de moins : la partie peut encore s'être arrêtée en route.
    expect(runMilestones({ ...run, found: run.found.slice(1) }).clean).toBe(false)
    // Une passe laisse une question derrière elle.
    expect(runMilestones(skip(run, rareJudge)).clean).toBe(false)
    // Le retard abandonne sa première question sans compter de passe.
    const delayed = createRun({ seed: 12, mode: 'delayed', categoryIds: ['animaux'] }, rareJudge)
    expect(runMilestones(arm(delayed, rareJudge)).clean).toBe(false)
    expect(runMilestones({ ...run, settled: [{ prompt: run.prompt, passed: true }] }).clean).toBe(false)
  })

  it('liste les pouvoirs servis et les catégories distinctes de la partie', () => {
    expect(runMilestones(freeLetter(runWith('magic'))).powers).toEqual(['magic'])

    const run = createRun({ seed: 4, categoryIds: ['animaux', 'pays'] }, judge)
    const first = submit(run, answerOf(run), judge, 1)
    const second = submit(first.run, answerOf(first.run), judge, 2)

    expect(runMilestones(second.run).categories).toEqual([run.prompt.categoryId, first.run.prompt.categoryId])
  })
})

it('renversé : la question contraint la dernière lettre, pas la première', () => {
    const reversed = reversedJudgeOf()
    const run = createRun({ seed: 8, mode: 'reversed', categoryIds: ['animaux'] }, reversed)
    const letter = run.prompt.letter

    expect(inspect(run, `Animal0${letter}`, reversed).kind).toBe('accepted')
    expect(inspect(run, `${letter}nimal0`, reversed).kind).toBe('wrong-letter')
  })
})

describe('les premières réponses faciles', () => {
  // La foule réussit les cinq dernières lettres, que le dictionnaire donne pour les plus pauvres.
  const praised = new Set(LETTERS.slice(-EASY_LETTERS))
  const crowd: Judge = {
    ...judge,
    known: (_id, letter) => 100 - LETTERS.indexOf(letter) * 4,
    success: (_id, letter) => (praised.has(letter) ? 0.9 : 0.6),
  }
  const answer = (run: Run, by: Judge, at: number) =>
    submit(run, `${run.prompt.letter}${run.prompt.categoryId === 'pays' ? 'ays' : 'nimal'}${at}`, by, at).run
  const start = (seed: number, by: Judge) => createRun({ seed, categoryIds: ['animaux', 'pays'], easyAnswers: EASY_ANSWERS }, by)

  it('tiennent les couples que la foule réussit jusqu’à la cinquième réponse, sans se répéter', () => {
    const later = new Set<string>()
    for (let seed = 1; seed <= 60; seed++) {
      let run = start(seed, crowd)
      const seen = new Set<string>()
      for (let at = 1; at <= EASY_ANSWERS; at++) {
        expect(praised.has(run.prompt.letter), `${seed}:${at} ${run.prompt.letter}`).toBe(true)
        seen.add(`${run.prompt.categoryId}:${run.prompt.letter}`)
        run = answer(run, crowd, at)
      }
      expect(seen.size).toBe(EASY_ANSWERS)
      run = answer(run, crowd, 6)
      later.add(run.prompt.letter)
    }
    expect([...later].some((letter) => !praised.has(letter))).toBe(true)
  })

  it('ne comptent pas une question passée', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let run = start(seed, crowd)
      for (let at = 1; at <= 4; at++) run = skip(run, crowd, at)
      for (let at = 5; at <= 8; at++) {
        expect(praised.has(run.prompt.letter)).toBe(true)
        run = answer(run, crowd, at)
      }
    }
  })

  it('suivent les mots connus sans le carnet de la foule', () => {
    const offline: Judge = { ...crowd, success: undefined }
    const known = new Set(LETTERS.slice(0, EASY_LETTERS))
    for (let seed = 1; seed <= 40; seed++) expect(known.has(start(seed, offline).prompt.letter)).toBe(true)
  })

  it('laissent Divination dire vrai', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let run = start(seed, crowd)
      for (let at = 1; at <= 8; at++) {
        const told = nextPrompt(run, crowd)
        run = at % 3 === 0 ? skip(run, crowd, at) : answer(run, crowd, at)
        expect(run.prompt).toEqual(told)
      }
    }
  })
})

describe('les couples faciles', () => {
  // Chaque lettre a d'autant plus de mots connus qu'elle vient tôt : A, B, C, D, E sont les cinq faciles.
  const known = (letter: string) => 100 - LETTERS.indexOf(letter) * 5
  const graded: Judge = { ...judge, known: (_id, letter) => known(letter) }
  const easy = new Set(LETTERS.slice(0, EASY_LETTERS))

  it('ouvrent un défi sur ses trois premiers couples, puis le tirage reprend', () => {
    const tuning = { ...runTuning({}), 'run.easyOpening': 3 }
    const later = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      let run = createRun({ seed, categoryIds: ['animaux', 'pays'], shared: true, tuning }, graded)
      for (let at = 1; at <= 3; at++) {
        expect(easy.has(run.prompt.letter), `${seed}:${at} ${run.prompt.letter}`).toBe(true)
        run = skip(run, graded, at)
      }
      later.add(run.prompt.letter)
    }
    expect([...later].some((letter) => !easy.has(letter))).toBe(true)
  })

  it('ne touchent ni une partie seule, ni un défi d’avant (sans la clé)', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 60; seed++) {
      seen.add(createRun({ seed, categoryIds: ['animaux'] }, graded).prompt.letter)
      seen.add(createRun({ seed, categoryIds: ['animaux'], shared: true, tuning: runTuning({}) }, graded).prompt.letter)
    }
    expect([...seen].some((letter) => !easy.has(letter))).toBe(true)
  })
})
