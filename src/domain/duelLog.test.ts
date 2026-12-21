import { describe, expect, it } from 'vitest'
import { NO_USAGE } from './rarity'
import { buildWordPack, commonWord, findWord, lettersWithEnough, type WordPack } from './words'
import type { Judge } from './run'
import { absentAt, duelCategories, duelPhase, duelRanking, duelRecap, runStartsAt, unfoundAnswers, voteEndsAt, type DuelWord } from './duel'
import {
  botRuns,
  castMove,
  driverMove,
  driverOf,
  endMove,
  eventOf,
  mergeJournal,
  powersMove,
  replay,
  silenceOf,
  skipMove,
  startDuel,
  voteMove,
  withBots,
  wordMove,
  DUEL_ANNOUNCE_SECONDS,
  DUEL_PAYLOAD_MAX,
  DUEL_READ_GRACE,
  DUEL_POST_TRIES,
  postMove,
  type DuelDeclaration,
  type DuelMove,
  type DuelPostOutcome,
  type DuelPoster,
  type DuelSetup,
} from './duelLog'

const IDS = ['animaux', 'pays', 'villes', 'metiers', 'sports', 'fruits', 'couleurs', 'objets']

function packOf(id: string): WordPack {
  return buildWordPack(
    id,
    ['A', 'B', 'C'].flatMap((letter) => Array.from({ length: 12 }, (_, i) => [`${letter}${id}${i}`, 50, 1] as const)),
  )
}

const packs = new Map(IDS.map((id) => [id, packOf(id)]))
const judge: Judge = {
  find: (id, word) => (packs.get(id) ? findWord(packs.get(id)!, word) : null),
  usage: () => NO_USAGE,
  known: () => 12,
  letters: (id) => (packs.get(id) ? lettersWithEnough(packs.get(id)!, 12) : []),
  common: (id, letter, played) => (packs.get(id) ? commonWord(packs.get(id)!, letter, played) : null),
}

const setup: DuelSetup = { seed: 42, players: [{ id: 'me' }, { id: 'lea' }, { id: 'max' }], catalog: IDS, startedAt: 100 }
const start = runStartsAt(startDuel(setup))

function journal(declarations: readonly (DuelDeclaration & { at: number })[]): DuelMove[] {
  return declarations.map((one, index) => ({ ...one, seq: index + 1 }))
}

const word = (round: number, display: string, points: number, at: number): DuelWord => ({
  round,
  prompt: { categoryId: 'pays', letter: display[0]! },
  word: display.toLowerCase(),
  display,
  points,
  tier: 'courant',
  at,
  marks: [],
})

describe('le vote', () => {
  it('s’ouvre après l’annonce et dure dix secondes', () => {
    const duel = startDuel(setup)
    expect(duel.voteAt).toBe(100 + DUEL_ANNOUNCE_SECONDS)
    expect(duelPhase(duel, duel.voteAt + 1)).toBe('vote')
    expect(duelPhase(duel, voteEndsAt(duel) + 0.1)).toBe('reveal')
    expect(duelPhase(duel, start - 1)).toBe('countdown')
    expect(duelPhase(duel, start)).toBe('play')
  })

  it('garde les plus votées, la graine départageant', () => {
    const pool = startDuel(setup).pool
    const [a, b, c] = [pool[4]!, pool[5]!, pool[6]!]
    const duel = replay(setup, journal([
      { ...voteMove(0, [a, b]), at: 104 },
      { ...voteMove(1, [a, c]), at: 105 },
      { ...voteMove(2, [b]), at: 106 },
      // Changer d’avis : la dernière déclaration compte.
      { ...voteMove(2, [a, b]), at: 107 },
    ]))
    expect(duelCategories(duel).slice(0, 3)).toEqual([a, b, c])
    expect(duelCategories(duel)).toHaveLength(4)
  })

  it('ignore une voix arrivée après le vote, ou hors du vote', () => {
    const duel = startDuel(setup)
    const late = replay(setup, journal([{ ...voteMove(0, [duel.pool[6]!]), at: voteEndsAt(duel) + 5 }]))
    expect(late.players[0]!.votes).toEqual([])
    const outside = replay(setup, journal([{ ...voteMove(0, ['inconnue', duel.pool[1]!, duel.pool[2]!, duel.pool[3]!]), at: 104 }]))
    expect(outside.players[0]!.votes).toEqual([duel.pool[1], duel.pool[2]])
  })

  it('joue les premières du vivier quand personne ne vote', () => {
    const duel = startDuel(setup)
    expect(duelCategories(duel)).toEqual(duel.pool.slice(0, 4))
  })
})

describe('la partie', () => {
  it('suit les scores déclarés et finit quand tous ont fini', () => {
    const duel = replay(setup, journal([
      { ...powersMove(0, ['joker', 'permutation']), at: 105 },
      { ...wordMove(0, word(0, 'Bhoutan', 24, 3), 24), at: start + 3 },
      { ...wordMove(1, word(0, 'Belgique', 12, 4), 12), at: start + 4 },
      { ...skipMove(2, 0, { categoryId: 'pays', letter: 'B' }, 6, 0), at: start + 6 },
      { ...endMove(0, 24, 1), at: start + 60 },
      { ...endMove(1, 30, 2), at: start + 61 },
    ]))
    expect(duel.players[0]!.powers).toEqual(['joker'])
    expect(duel.players.map((player) => player.score)).toEqual([24, 30, 0])
    expect(duelPhase(duel, start + 70)).toBe('play')
    const closed = replay(setup, journal([
      { ...endMove(0, 24, 1), at: start + 60 },
      { ...endMove(1, 30, 2), at: start + 61 },
      { ...endMove(2, 30, 3), at: start + 62.5 },
    ]))
    expect(duelPhase(closed, start + 63)).toBe('play')
    expect(duelPhase(closed, start + 64.2)).toBe('over')
  })

  it('ignore un coup de partie après la fin du joueur', () => {
    const duel = replay(setup, journal([
      { ...endMove(0, 10, 1), at: start + 60 },
      { ...wordMove(0, word(1, 'Chine', 12, 61), 22), at: start + 61 },
    ]))
    expect(duel.players[0]!.score).toBe(10)
    expect(duel.players[0]!.words).toEqual([])
  })

  it('classe au score, puis aux mots, et les partis derrière', () => {
    const duel = replay(setup, journal([
      { ...wordMove(0, word(0, 'Bhoutan', 20, 3), 20), at: start + 3 },
      { ...wordMove(1, word(0, 'Belgique', 10, 4), 10), at: start + 4 },
      { ...wordMove(1, word(1, 'Chine', 10, 5), 20), at: start + 5 },
      { ...wordMove(2, word(0, 'Brésil', 50, 2), 50), at: start + 2 },
      { seat: 2, kind: 'resign', payload: '', at: start + 9 },
    ]))
    expect(duelRanking(duel)).toEqual([1, 0, 2])
  })

  it('laisse le meneur clore un absent une fois son temps passé', () => {
    const duel = replay(setup, journal([
      { ...endMove(0, 10, 1), at: start + 60 },
      { ...endMove(1, 10, 1), at: start + 60 },
    ]))
    expect(driverMove(duel, absentAt(duel) - 1)).toBeNull()
    expect(driverMove(duel, absentAt(duel))).toEqual({ seat: 2, kind: 'timeout', payload: '' })
    const closed = replay(setup, journal([
      { ...endMove(0, 10, 1), at: start + 60 },
      { ...endMove(1, 10, 1), at: start + 60 },
      { seat: 2, kind: 'timeout', payload: '', at: absentAt(duel) + 0.2 },
    ]))
    expect(closed.players[2]!.timedOut).toBe(true)
    expect(duelPhase(closed, absentAt(duel) + 2)).toBe('over')
  })

  it('refuse une clôture avant l’heure', () => {
    const duel = replay(setup, journal([{ seat: 2, kind: 'timeout', payload: '', at: start + 20 }]))
    expect(duel.players[2]!.timedOut).toBe(false)
  })
})

describe('les déclarations', () => {
  it('se relisent telles qu’écrites', () => {
    const kept: DuelWord = { ...word(3, 'Ouzbékistan', 42, 17.26), tier: 'rare', marks: ['joker', 'chatter'] }
    expect(eventOf({ ...wordMove(1, kept, 120), seq: 1, at: 10 })).toEqual({ seat: 1, at: 10, event: { kind: 'word', word: { ...kept, at: 17.3 }, score: 120 } })
    expect(eventOf({ ...castMove(0, 2, kept.prompt, 'hush', 9, 40), seq: 2, at: 11 })?.event).toEqual({ kind: 'cast', cast: { round: 2, prompt: kept.prompt, power: 'hush', at: 9 }, score: 40 })
  })

  it('tiennent sous la limite du serveur, même pour un nom démesuré', () => {
    const long = word(0, 'Saint-Christophe-et-Niévès '.repeat(12), 10, 1)
    expect(wordMove(0, long, 10).payload.length).toBeLessThanOrEqual(DUEL_PAYLOAD_MAX)
  })

  it('ne cassent pas le rejeu quand elles sont illisibles', () => {
    expect(eventOf({ seq: 1, seat: 0, kind: 'word', payload: '{oops', at: 1 })).toBeNull()
    expect(eventOf({ seq: 1, seat: 0, kind: 'cast', payload: '{"p":"inconnu"}', at: 1 })).toBeNull()
  })
})

describe('le récapitulatif', () => {
  it('range les réponses de chacun par couple, les mains vides d’abord', () => {
    const duel = replay(setup, journal([
      { ...wordMove(0, word(0, 'Bhoutan', 24, 3), 24), at: start + 3 },
      { ...wordMove(1, word(0, 'Belgique', 12, 4), 12), at: start + 4 },
      { ...skipMove(2, 0, { categoryId: 'pays', letter: 'B' }, 6, 0, ['dodge']), at: start + 6 },
      { ...wordMove(0, word(1, 'Chine', 10, 8), 34), at: start + 8 },
      { ...wordMove(1, word(1, 'Chine', 10, 9), 22), at: start + 9 },
      { ...endMove(0, 34, 2), at: start + 60 },
      { ...endMove(1, 22, 2), at: start + 60 },
      { ...endMove(2, 0, 1), at: start + 60 },
    ]))
    const recap = duelRecap(duel)
    expect(recap.map((round) => round.round)).toEqual([0, 1])
    expect(recap[0]!.answers.map((answer) => answer.player)).toEqual([2, 1, 0])
    expect(recap[0]!.answers[0]!.skipped).toBe(true)
    expect(recap[0]!.answers[0]!.skipPowers).toEqual(['dodge'])
    expect(recap[1]!.answers.map((answer) => answer.player)).toEqual([2, 0, 1])
    expect(recap[1]!.answers[0]!.words).toEqual([])
    expect(recap[1]!.shared).toEqual(['chine'])
  })
})

describe('les couples que personne n’a trouvés', () => {
  it('gardent sous leur bande un mot que la table n’a pas joué', () => {
    const at = { categoryId: 'animaux', letter: 'A' }
    const duel = replay(setup, journal([
      { ...wordMove(0, { ...word(0, 'Bhoutan', 24, 3), prompt: { categoryId: 'pays', letter: 'B' } }, 24), at: start + 3 },
      { ...skipMove(1, 1, at, 5, 0), at: start + 5 },
      { ...skipMove(2, 1, at, 6, 0), at: start + 6 },
      { ...wordMove(0, { ...word(1, 'Aanimaux0', 10, 8), prompt: at, word: 'aanimaux0' }, 34), at: start + 8 },
      { ...skipMove(0, 2, at, 9, 34), at: start + 9 },
      { ...endMove(0, 34, 3), at: start + 60 },
      { ...endMove(1, 0, 2), at: start + 60 },
      { ...endMove(2, 0, 2), at: start + 60 },
    ]))
    const hidden = unfoundAnswers(duelRecap(duel), duel.players, judge)
    expect(hidden.map((one) => one.prompt)).toEqual([at])
    expect(hidden[0]!.display).not.toBe('Aanimaux0')
    expect(hidden[0]!.display.startsWith('Aanimaux')).toBe(true)
  })
})

describe('les joueurs ordinateur', () => {
  const botSetup: DuelSetup = { ...setup, players: [{ id: 'me' }, { id: 'maxitoon', bot: true }] }

  it('jouent la même partie sur chaque appareil, au fil de l’horloge', () => {
    const duel = startDuel(botSetup)
    const runs = botRuns(duel, judge)
    expect(botRuns(duel, judge)).toEqual(runs)
    const early = withBots(duel, runs, start + 1)
    const late = withBots(duel, runs, start + 90)
    expect(early.players[1]!.words.length).toBeLessThan(late.players[1]!.words.length)
    expect(late.players[1]!.endedAt).not.toBeNull()
    expect(late.players[1]!.score).toBe(late.players[1]!.words.reduce((sum, one) => sum + one.points, 0))
  })

  it('ne sont jamais clos par le meneur', () => {
    const duel = replay(botSetup, journal([{ ...endMove(0, 1, 1), at: start + 60 }]))
    expect(driverMove(duel, absentAt(duel) + 10)).toBeNull()
  })
})

describe('le meneur', () => {
  const seat = (id: string, extra: Partial<{ bot: boolean; gone: boolean; seen: number }> = {}) => ({
    id,
    bot: false,
    gone: false,
    seen: 100,
    ...extra,
  })
  const mine = { id: 'a', hidden: false }

  it('est le premier présent dans l’ordre des places', () => {
    expect(driverOf([seat('a'), seat('b')], 100, mine)).toBe('a')
  })

  it('passe au suivant quand le meneur quitte la table', () => {
    expect(driverOf([seat('a', { gone: true }), seat('b')], 100, mine)).toBe('b')
  })

  it('passe au suivant quand le meneur se tait plus de huit secondes', () => {
    expect(driverOf([seat('a', { seen: 91 }), seat('b')], 100, mine)).toBe('b')
  })

  it('saute les joueurs ordinateur', () => {
    expect(driverOf([seat('bot', { bot: true }), seat('b')], 100, mine)).toBe('b')
  })

  it('laisse ma main quand mon onglet est caché', () => {
    expect(driverOf([seat('a'), seat('b')], 100, { id: 'a', hidden: true })).toBe('b')
    expect(driverOf([seat('a'), seat('b')], 100, { id: 'b', hidden: true })).toBe('a')
  })

  it('ne mène personne quand la table est vide de joueurs présents', () => {
    expect(driverOf([seat('a', { gone: true }), seat('b', { seen: 0 })], 100, mine)).toBeNull()
    expect(driverOf([], 100, mine)).toBeNull()
  })

  it('juge le silence à la dernière relecture tant que le filet n’est pas passé', () => {
    // Lu à 100 avec un meneur vu à 98 : trois secondes plus tard, rien de neuf ne dit qu'il est parti.
    expect(driverOf([seat('a', { seen: 98 }), seat('b')], 103, mine, 100)).toBe('a')
    expect(driverOf([seat('a', { seen: 98 }), seat('b')], 103, mine)).toBe('b')
    // Lu déjà silencieux : il le reste.
    expect(driverOf([seat('a', { seen: 95 }), seat('b')], 100.5, mine, 100)).toBe('b')
  })
})

describe('le silence d’une place', () => {
  it('se fige entre deux relectures, puis vieillit passé le filet', () => {
    expect(silenceOf(98, 100, 100)).toBe(2)
    expect(silenceOf(98, 100, 100 + DUEL_READ_GRACE)).toBe(2)
    expect(silenceOf(98, 100, 100 + DUEL_READ_GRACE + 3)).toBe(5)
  })

  it('suit l’horloge sans relecture connue', () => {
    expect(silenceOf(98, null, 103)).toBe(5)
  })
})

describe('l’envoi d’un coup', () => {
  const mine = { seat: 0, kind: 'word', payload: 'Aanimaux0' } as const

  /** Un serveur de carton : le journal qu’il tient, les réponses qu’il donne, ce que sa relecture ajoute. */
  function serverOf(answers: readonly string[], grow: readonly DuelMove[] = []) {
    const journal: DuelMove[] = []
    const posted: DuelMove[] = []
    let reads = 0
    const poster: DuelPoster = {
      lastSeq: () => journal.reduce((max, move) => Math.max(max, move.seq), 0),
      movesAfter: (seq) => journal.filter((move) => move.seq > seq),
      post: async (move) => {
        posted.push(move)
        // La dernière réponse vaut pour les essais suivants : un serveur qui dit
        // « stale » le dit tant que le numéro reste pris.
        return (answers[Math.min(posted.length, answers.length) - 1] ?? 'ok') as DuelPostOutcome
      },
      read: async () => {
        reads += 1
        journal.push(...grow)
      },
    }
    return { poster, posted, reads: () => reads }
  }

  it('renvoie le coup au numéro suivant quand un autre a pris le sien', async () => {
    const other: DuelMove = { seq: 1, seat: 1, kind: 'vote', payload: 'pays', at: 4 }
    const { poster, posted, reads } = serverOf(['stale', 'ok'], [other])
    const done = await postMove(poster, { move: mine, mark: 0 })
    expect(done).toEqual({ outcome: 'ok', seq: 2 })
    expect(posted.map((move) => move.seq)).toEqual([1, 2])
    expect(reads()).toBe(1)
  })

  it('ne rejoue pas un coup dont la réponse s’est perdue', async () => {
    const inscribed: DuelMove = { ...mine, seq: 1, at: 7 }
    const { poster, posted } = serverOf(['unreachable'], [inscribed])
    const done = await postMove(poster, { move: mine, mark: 0 })
    expect(done).toEqual({ outcome: 'ok', seq: 1 })
    expect(posted).toHaveLength(1)
  })

  it('laisse le coup à l’appelant quand la table est injoignable', async () => {
    const { poster, posted } = serverOf(['unreachable'])
    const done = await postMove(poster, { move: mine, mark: 0 })
    expect(done.outcome).toBe('unreachable')
    expect(posted).toHaveLength(1)
  })

  it('renonce après quelques essais sur un numéro toujours pris', async () => {
    const { poster, posted } = serverOf(['stale'])
    const done = await postMove(poster, { move: mine, mark: 0 })
    expect(done.outcome).toBe('stale')
    expect(posted).toHaveLength(DUEL_POST_TRIES)
  })

  it('ne renvoie ni un coup refusé ni un coup dans une table fermée', async () => {
    for (const outcome of ['forbidden', 'closed'] as const) {
      const { poster, posted, reads } = serverOf([outcome])
      expect((await postMove(poster, { move: mine, mark: 0 })).outcome).toBe(outcome)
      expect(posted).toHaveLength(1)
      expect(reads()).toBe(0)
    }
  })
})

describe('le journal relu', () => {
  const one: DuelMove = { seq: 1, seat: 0, kind: 'vote', payload: 'pays', at: 4 }
  const two: DuelMove = { seq: 2, seat: 1, kind: 'vote', payload: 'animaux', at: 5 }
  const three: DuelMove = { seq: 3, seat: 0, kind: 'word', payload: 'Aanimaux0', at: 9 }

  it('garde la même référence quand la relecture n’apprend rien', () => {
    const moves = [one, two]
    expect(mergeJournal({ id: 't', moves }, { id: 't', moves: [...moves] }).moves).toBe(moves)
  })

  it('ajoute les coups nouveaux à la suite, sans doublon de numéro', () => {
    const merged = mergeJournal({ id: 't', moves: [one] }, { id: 't', moves: [two, three, one] })
    expect(merged.moves.map((move) => move.seq)).toEqual([1, 2, 3])
  })

  it('repart de zéro sur une autre table', () => {
    const merged = mergeJournal({ id: 'a', moves: [one, two] }, { id: 'b', moves: [one] })
    expect(merged).toEqual({ id: 'b', moves: [one] })
  })
})
