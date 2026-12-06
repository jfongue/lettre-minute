import { equippedPowers, ownedPowers, slotsOf, type PowerId } from './powers'
import { applyRun, type Profile, type RunOutcome } from './progression'
import { DEFAULT_TUNING, TUNING } from './tuning'
import type { RarityTier } from './rarity'
import type { Run } from './run'

/**
 * A challenge between friends: one seed, one lineup, played by each in turn
 * within a day. Everyone draws the same prompts in the same order, since a
 * run's n-th prompt depends only on the seed, the lineup and what it avoids.
 * The scores are then settled like a Petit Bac, the other way round: nothing
 * is taken from a shared word, and a word nobody else found pays a quarter more.
 */

export const CHALLENGE_MAX_PLAYERS = 8
/**
 * An open challenge, joined by its link (0133): a WhatsApp group fills more
 * than eight seats. It closes a day after its last run rather than once
 * everyone has played, since the link may still bring someone in.
 */
export const OPEN_CHALLENGE_MAX_PLAYERS = 30

export function challengeCapacity(open: boolean): number {
  return open ? OPEN_CHALLENGE_MAX_PLAYERS : CHALLENGE_MAX_PLAYERS
}
/** The XP a challenge run pays on top of its points: playing with friends is worth a little more. */
export const CHALLENGE_XP_BONUS = DEFAULT_TUNING['xp.challengeBonus']
/** What a word no other player found is worth, against its points. */
export const UNIQUE_WORD_BONUS = 1.25
/**
 * Permutation trades a category for one of the player's own: the lineup
 * would no longer be the one everyone else plays.
 */
export const BARRED_POWERS: readonly PowerId[] = ['permutation']

/** The powers a player may take into a challenge. */
export function challengePowers(profile: Profile): PowerId[] {
  return ownedPowers(profile).filter((id) => !BARRED_POWERS.includes(id))
}

/** More allowed powers than slots: the player picks before the run. */
export function needsPowerPick(profile: Profile): boolean {
  return challengePowers(profile).length > slotsOf(profile)
}

/** What the run carries unless the player picks: the worn powers that are allowed, topped up with the others. */
export function defaultChallengePowers(profile: Profile): PowerId[] {
  const allowed = challengePowers(profile)
  const worn = equippedPowers(profile).filter((id) => allowed.includes(id))
  return [...worn, ...allowed.filter((id) => !worn.includes(id))].slice(0, slotsOf(profile))
}

/** A word as a challenge keeps it: enough to settle, rank and replay a run, nothing of the player's history. */
export interface ChallengeWord {
  categoryId: string
  letter: string
  /** `WordEntry.key`: two players who wrote « chats » and « chat » found the same word. */
  key: string
  display: string
  points: number
  tier: RarityTier
  approximate: boolean
  /** Seconds its prompt stayed up before it came. */
  seconds: number
  /** The run clock when it was validated. */
  at: number
}

export function challengeWordsOf(run: Run): ChallengeWord[] {
  return run.found.map((found) => ({
    categoryId: found.prompt.categoryId,
    letter: found.prompt.letter,
    key: found.word,
    display: found.display,
    points: found.points,
    tier: found.tier,
    approximate: found.approximate,
    seconds: found.seconds,
    at: found.at,
  }))
}

/** One player's run in a challenge; `playedAt` is null while they have not played. */
export interface ChallengeEntry {
  playerId: string
  playedAt: number | null
  score: number
  skips: number
  bestCombo: number
  words: readonly ChallengeWord[]
}

const wordId = (word: Pick<ChallengeWord, 'categoryId' | 'key'>) => `${word.categoryId}:${word.key}`

function played(entries: readonly ChallengeEntry[]): ChallengeEntry[] {
  return entries
    .filter((entry) => entry.playedAt !== null)
    .sort((a, b) => (a.playedAt ?? 0) - (b.playedAt ?? 0))
}

/** How many players found each word, by category and key. */
function finders(entries: readonly ChallengeEntry[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const entry of entries) {
    for (const id of new Set(entry.words.map(wordId))) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

export interface SettledWord extends ChallengeWord {
  /** Other players who found it too. */
  sharedWith: number
  /** What it pays once settled. */
  settled: number
}

export interface Standing {
  playerId: string
  /** The run's own score, before settling. */
  raw: number
  score: number
  unique: number
  shared: number
  words: readonly SettledWord[]
}

/**
 * The Petit Bac rule, over the runs played so far: settled again each time a
 * player joins, so a word unique this morning — and paid its bonus — may be
 * shared tonight. Ties go
 * to the higher raw score, then to whoever played first.
 */
export function settleChallenge(entries: readonly ChallengeEntry[]): Standing[] {
  const runs = played(entries)
  const counts = finders(runs)
  // Alone so far, a player has nobody to be original against.
  const bonus = runs.length > 1 ? UNIQUE_WORD_BONUS : 1
  return runs
    .map((entry, order) => {
      const words = entry.words.map((word) => {
        const sharedWith = (counts.get(wordId(word)) ?? 1) - 1
        return { ...word, sharedWith, settled: sharedWith > 0 ? word.points : Math.round(word.points * bonus) }
      })
      return {
        order,
        standing: {
          playerId: entry.playerId,
          raw: entry.score,
          score: words.reduce((sum, word) => sum + word.settled, 0),
          unique: words.filter((word) => word.sharedWith === 0).length,
          shared: words.filter((word) => word.sharedWith > 0).length,
          words,
        },
      }
    })
    .sort((a, b) => b.standing.score - a.standing.score || b.standing.raw - a.standing.raw || a.order - b.order)
    .map(({ standing }) => standing)
}

export interface TalliedWord {
  categoryId: string
  letter: string
  key: string
  display: string
  tier: RarityTier
  /** Who found it, in the order they played. */
  players: readonly string[]
}

function tally(entries: readonly ChallengeEntry[]): TalliedWord[] {
  const words = new Map<string, TalliedWord>()
  for (const entry of played(entries)) {
    for (const word of entry.words) {
      const id = wordId(word)
      const known = words.get(id)
      if (!known) {
        words.set(id, { ...word, players: [entry.playerId] })
      } else if (!known.players.includes(entry.playerId)) {
        words.set(id, {
          ...known,
          // An exact spelling beats a corrected one as the word the recap names.
          tier: word.approximate ? known.tier : word.tier,
          players: [...known.players, entry.playerId],
        })
      }
    }
  }
  return [...words.values()]
}

export interface Answer {
  playerId: string
  /** What they found on that letter and category; empty when they skipped it or never got there. */
  words: readonly ChallengeWord[]
}

/**
 * What every player who has played answered on one letter and category, in
 * the order they played. Everyone draws the same prompts, but not at the same
 * pace: a fast player reaches prompts a slow one never sees.
 */
export function answersTo(entries: readonly ChallengeEntry[], prompt: Pick<ChallengeWord, 'categoryId' | 'letter'>): Answer[] {
  return played(entries).map((entry) => ({
    playerId: entry.playerId,
    words: entry.words.filter((word) => word.categoryId === prompt.categoryId && word.letter === prompt.letter),
  }))
}

/** The words the most players found, two at least. */
export function mostSharedWords(entries: readonly ChallengeEntry[], limit = 5): TalliedWord[] {
  return tally(entries)
    .filter((word) => word.players.length > 1)
    .sort((a, b) => b.players.length - a.players.length || a.display.localeCompare(b.display))
    .slice(0, limit)
}

const TIER_RANK: Record<RarityTier, number> = { courant: 0, 'peu commun': 1, rare: 2, 'très rare': 3 }

/** Words only one player found, the rarest first. */
export function uniqueWords(entries: readonly ChallengeEntry[], limit = 5): TalliedWord[] {
  return tally(entries)
    .filter((word) => word.players.length === 1)
    .sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.display.localeCompare(b.display))
    .slice(0, limit)
}

export type TrophyId = 'slowest' | 'fastest' | 'skipper' | 'original' | 'sheep' | 'rarest' | 'streak' | 'typos'

export interface Trophy {
  id: TrophyId
  playerId: string
  /** Seconds, a count, or a series, depending on the trophy. */
  value: number
  /** The word that won it, for those a single word wins. */
  word?: string
}

interface Measure {
  /** Null when the run has nothing to measure. */
  value: number | null
  word?: string
}

/**
 * The fun awards of the recap. Each goes to one player — the first to have
 * played on a tie — and only when there is something to award: no « Zappeur »
 * in a challenge nobody skipped.
 */
export function awardTrophies(entries: readonly ChallengeEntry[]): Trophy[] {
  const runs = played(entries)
  if (runs.length < 2) return []
  const counts = finders(runs)
  const exact = (entry: ChallengeEntry) => entry.words.filter((word) => !word.approximate)

  const extreme = (pick: (entry: ChallengeEntry) => Measure, lowest = false): Omit<Trophy, 'id'> | null => {
    let best: (Omit<Trophy, 'id'>) | null = null
    for (const entry of runs) {
      const { value, word } = pick(entry)
      if (value === null) continue
      if (best === null || (lowest ? value < best.value : value > best.value)) {
        best = { playerId: entry.playerId, value, ...(word !== undefined && { word }) }
      }
    }
    return best
  }
  const longest = (words: readonly ChallengeWord[], sign: 1 | -1): Measure => {
    const word = [...words].sort((a, b) => sign * (b.seconds - a.seconds))[0]
    return word ? { value: word.seconds, word: word.display } : { value: null }
  }
  const count = (value: number): Measure => ({ value: value > 0 ? value : null })

  const awards: [TrophyId, Omit<Trophy, 'id'> | null][] = [
    ['original', extreme((entry) => count(entry.words.filter((word) => counts.get(wordId(word)) === 1).length))],
    ['rarest', extreme((entry) => {
      const word = exact(entry).sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || b.points - a.points)[0]
      return word && TIER_RANK[word.tier] > 0 ? { value: TIER_RANK[word.tier], word: word.display } : { value: null }
    })],
    ['fastest', extreme((entry) => longest(entry.words, -1), true)],
    ['slowest', extreme((entry) => longest(entry.words, 1))],
    ['streak', extreme((entry) => count(entry.bestCombo > 1 ? entry.bestCombo : 0))],
    ['sheep', extreme((entry) => count(entry.words.filter((word) => (counts.get(wordId(word)) ?? 0) > 1).length))],
    ['skipper', extreme((entry) => count(entry.skips))],
    ['typos', extreme((entry) => count(entry.words.filter((word) => word.approximate).length))],
  ]
  return awards.flatMap(([id, award]) => (award ? [{ id, ...award }] : []))
}

/** A rival's score at this second of their run: the race replays them as if they were playing now. */
export function scoreAt(words: readonly Pick<ChallengeWord, 'points' | 'at'>[], seconds: number): number {
  let score = 0
  for (const word of words) if (word.at <= seconds) score += word.points
  return score
}

/** A settled score at this second of the run: what the recap's race draws. */
export function settledScoreAt(words: readonly SettledWord[], seconds: number): number {
  let score = 0
  for (const word of words) if (word.at <= seconds) score += word.settled
  return score
}

export function challengeXp(score: number): number {
  return Math.round(score * TUNING['xp.perPoint'] * (1 + TUNING['xp.challengeBonus']))
}

/**
 * A challenge run counts for the level, not for the records: its seed is
 * known in advance, so a score from it proves less than one from a fresh
 * draw. Nor does it lock its prompts for the next solo run.
 */
export function applyChallengeRun(profile: Profile, outcome: RunOutcome): Profile {
  const after = applyRun(profile, { ...outcome, prompts: undefined })
  // Un défi terminé compte même s'il ne compte pas pour le record : c'est la
  // piste que la grille d'avatar demande pour les défis entre amis.
  return {
    ...after,
    xp: profile.xp + challengeXp(outcome.score),
    bestScore: profile.bestScore,
    challengesFinished: profile.challengesFinished + 1,
  }
}

/** Up to this many standings, the list shows them all. */
export const FOLD_ABOVE = 8
/** The podium and two more always show in a folded list. */
export const FOLDED_TOP = 5

export type StandingRow = { kind: 'row'; index: number } | { kind: 'gap'; hidden: number }

/**
 * A long list of standings, folded to what a player reads: the top five, the
 * player with one neighbour on each side, and their friends; each run of
 * standings left out becomes one gap that says how many. `me` is the player's
 * index, or -1 when they have not played.
 */
export function foldStandings(count: number, me: number, friends: readonly number[] = []): StandingRow[] {
  if (count <= FOLD_ABOVE) return Array.from({ length: count }, (_, index) => ({ kind: 'row', index }))
  const kept = new Set<number>()
  for (let index = 0; index < Math.min(FOLDED_TOP, count); index++) kept.add(index)
  if (me >= 0) for (const index of [me - 1, me, me + 1]) if (index >= 0 && index < count) kept.add(index)
  for (const index of friends) if (index >= 0 && index < count) kept.add(index)
  const rows: StandingRow[] = []
  let hidden = 0
  for (let index = 0; index < count; index++) {
    if (!kept.has(index)) {
      hidden++
      continue
    }
    if (hidden > 0) rows.push({ kind: 'gap', hidden })
    hidden = 0
    rows.push({ kind: 'row', index })
  }
  if (hidden > 0) rows.push({ kind: 'gap', hidden })
  return rows
}

/** A seat whose run is not in yet, as the lobby reads it. */
export interface WaitingSeat {
  playerId: string
  playedAt: number | null
  /** Their run is under way. */
  playing: boolean
  me: boolean
}

/** How many seats still to play a lobby lists before counting the rest. */
export const WAITING_SHOWN = 6

/**
 * The seats still to play, under the standings: whoever is playing first,
 * then the player, then the others in the order they sat; past `max`, the
 * rest is a count — and the player and those playing are never in it.
 */
export function waitingSeats<S extends WaitingSeat>(seats: readonly S[], max = WAITING_SHOWN): { shown: S[]; hidden: number } {
  const rank = (seat: S) => (seat.playing ? 0 : seat.me ? 1 : 2)
  const waiting = seats
    .map((seat, order) => ({ seat, order }))
    .filter(({ seat }) => seat.playedAt === null)
    .sort((a, b) => rank(a.seat) - rank(b.seat) || a.order - b.order)
    .map(({ seat }) => seat)
  const kept = Math.max(max, waiting.filter((seat) => rank(seat) < 2).length)
  return { shown: waiting.slice(0, kept), hidden: Math.max(0, waiting.length - kept) }
}

/** Where the player's friends stand, for `foldStandings` to keep them in sight. */
export function friendStandings(standings: readonly { playerId: string }[], friends: ReadonlySet<string>): number[] {
  return standings.flatMap((standing, index) => (friends.has(standing.playerId) ? [index] : []))
}

/** The standings the reveal lifts one at a time, the winner's last: the rest lift together first. */
export const REVEALED_ONE_BY_ONE = 5

/**
 * How many standings show after the next step of the reveal, from the last:
 * thirty players lifted one by one would hold the recap half a minute.
 */
export function nextReveal(shown: number, count: number): number {
  return shown < count - REVEALED_ONE_BY_ONE ? count - REVEALED_ONE_BY_ONE : shown + 1
}

/** The players a race draws in colour: the leaders and the player; the others are drawn faint. */
export function racedPlayers(standings: readonly Standing[], me: string | null, limit = FOLDED_TOP): Set<string> {
  const raced = new Set(standings.slice(0, limit).map((standing) => standing.playerId))
  if (me) raced.add(me)
  return raced
}

export interface AnswerTally {
  key: string
  display: string
  approximate: boolean
  /** Who found it, in the order they played. */
  players: readonly string[]
}

/**
 * What the others answered on one prompt, word by word, the most found first:
 * thirty players' answers read as « Brésil ×12 », not thirty lines. `silent`
 * counts who found nothing there.
 */
export function tallyAnswers(answers: readonly Answer[]): { words: AnswerTally[]; silent: number } {
  const words = new Map<string, AnswerTally>()
  let silent = 0
  for (const answer of answers) {
    if (answer.words.length === 0) silent++
    for (const word of answer.words) {
      const known = words.get(word.key)
      if (!known) words.set(word.key, { key: word.key, display: word.display, approximate: word.approximate, players: [answer.playerId] })
      else if (!known.players.includes(answer.playerId)) {
        words.set(word.key, { ...known, approximate: known.approximate && word.approximate, players: [...known.players, answer.playerId] })
      }
    }
  }
  const sorted = [...words.values()].sort((a, b) => b.players.length - a.players.length || a.display.localeCompare(b.display))
  return { words: sorted, silent }
}

/**
 * The open challenge announced once, at the summary of the first run since the
 * update, to whoever played before it: a new player meets it from a link, or
 * from « Défier mes amis » under « Rejouer ».
 */
export function openChallengeNewsDue(runsBefore: number, seen: boolean): boolean {
  return !seen && runsBefore >= 1
}
