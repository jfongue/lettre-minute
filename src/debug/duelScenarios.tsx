/**
 * Les planches du duel synchro : le salon et ses pouvoirs, le vote, le départ,
 * la partie avec la course des scores, l'attente des derniers, le
 * récapitulatif couple par couple à deux, quatre et huit joueurs, et le
 * podium. Les tables sont bâties d'un vrai journal (`replay`), avec des mots
 * inventés : la planche montre ce que le jeu montrerait, sans dictionnaire ni
 * serveur.
 */
import { useEffect, useMemo, useState } from 'react'
import type { AvatarChoice } from '../domain/avatar'
import { DEFAULT_AVATAR } from '../domain/avatar'
import {
  DUEL_RUN_TUNING,
  DUEL_XP_BONUS,
  duelCategories,
  duelPhase,
  duelRanking,
  duelRecap,
  duelWordTarget,
  overAt,
  recapTiming,
  runSeconds,
  runStartsAt,
  voteEndsAt,
  type Duel,
  type DuelReaction,
  type DuelWord,
  type WordMark,
} from '../domain/duel'
import { castMove, endMove, powersMove, replay, skipMove, voteMove, wordMove, type DuelDeclaration, type DuelMove, type DuelSetup } from '../domain/duelLog'
import { equipPower, equippedPowers, type PowerId } from '../domain/powers'
import { NEW_PROFILE, xpForLevel, type Profile } from '../domain/progression'
import type { RarityTier } from '../domain/rarity'
import { createRun, type Prompt } from '../domain/run'
import { HOUSE_BOTS, type DuelPayout, type DuelTable, type Seat, type TablePhase } from '../state/duel'
import { Launch, Lobby, Notice, Over, Play, Vote, Waiting } from '../ui/DuelScreen'
import { useT } from '../i18n'
import { BOARD_JUDGE } from './boardJudge'

const noop = () => {}

const AVATARS: readonly AvatarChoice[] = [
  { design: 5, ground: 'rose', shape: 'vert', accent: 'creme' },
  { design: 21, ground: 'bleu', shape: 'jaune', accent: 'rouge' },
  HOUSE_BOTS[0]!.avatar,
  HOUSE_BOTS[1]!.avatar,
  { design: 47, ground: 'vert', shape: 'creme', accent: 'rose' },
  HOUSE_BOTS[2]!.avatar,
  { design: 12, ground: 'jaune', shape: 'bleu', accent: 'rouge' },
  { design: 33, ground: 'creme', shape: 'rouge', accent: 'bleu' },
]
const NAMES = ['Jérémy', 'Ondine', 'Maxitoon', 'Terretciel', 'Lucie', 'Pipelette', 'Bastien', 'Nour'] as const
/** Les pouvoirs que chacun emporte : de quoi voir chaque badge au récapitulatif. */
const POWERS: readonly (readonly PowerId[])[] = [['joker', 'dodge'], ['hush', 'dyslexia'], ['magic', 'double-skip'], ['chatter', 'complication'], ['latecomer'], [], ['joker'], ['flawless']]

export const DUEL_CATALOG = ['animaux', 'pays', 'couleurs', 'metiers', 'sports', 'fruits-legumes', 'instruments'] as const

type Entry = readonly [display: string, points: number, tier: RarityTier]
/** Les couples de la suite commune, et ce qu'on peut y répondre. */
const ROUNDS: readonly { prompt: Prompt; words: readonly Entry[] }[] = [
  { prompt: { categoryId: 'animaux', letter: 'C' }, words: [['Chat', 10, 'courant'], ['Caribou', 24, 'peu commun'], ['Chameau', 12, 'courant'], ['Cachalot', 46, 'rare'], ['Coati', 88, 'très rare']] },
  { prompt: { categoryId: 'pays', letter: 'B' }, words: [['Brésil', 10, 'courant'], ['Belgique', 10, 'courant'], ['Bhoutan', 64, 'rare'], ['Bolivie', 22, 'peu commun'], ['Burundi', 48, 'rare']] },
  { prompt: { categoryId: 'couleurs', letter: 'V' }, words: [['Vert', 10, 'courant'], ['Violet', 10, 'courant'], ['Vermillon', 38, 'peu commun'], ['Vanille', 26, 'peu commun']] },
  { prompt: { categoryId: 'metiers', letter: 'P' }, words: [['Plombier', 10, 'courant'], ['Pilote', 10, 'courant'], ['Potier', 30, 'peu commun'], ['Paludier', 92, 'très rare']] },
  { prompt: { categoryId: 'animaux', letter: 'L' }, words: [['Lion', 10, 'courant'], ['Lama', 14, 'peu commun'], ['Loutre', 22, 'peu commun'], ['Lamantin', 58, 'rare']] },
  { prompt: { categoryId: 'pays', letter: 'M' }, words: [['Maroc', 10, 'courant'], ['Mali', 12, 'courant'], ['Mongolie', 44, 'rare'], ['Malawi', 52, 'rare']] },
  { prompt: { categoryId: 'couleurs', letter: 'O' }, words: [['Orange', 10, 'courant'], ['Ocre', 18, 'peu commun'], ['Outremer', 54, 'rare']] },
]

export const DUEL_ME: Seat = { id: 'me', name: '', avatar: DEFAULT_AVATAR, bot: false, owned: 7, ready: false }

/** Les places de la planche : la première est la mienne. */
export function boardSeats(count: number, ready = true): readonly Seat[] {
  return NAMES.slice(0, count).map((name, index) => ({ id: index === 0 ? 'me' : name.toLowerCase(), name, avatar: AVATARS[index]!, bot: false, owned: 9, ready }))
}

/** La table que la planche donne à chaque écran du duel : rien n'y écrit. */
export const BOARD_TABLE: DuelTable = {
  mode: 'online',
  phase: 'lobby',
  at: 0,
  seats: boardSeats(2, false),
  myIndex: 0,
  host: true,
  candidates: [],
  invite: noop,
  kick: noop,
  isPublic: false,
  canPublish: false,
  setPublic: noop,
  payout: null,
  ranked: false,
  rating: null,
  away: [],
  ready: {},
  markReady: noop,
  unready: noop,
  cancelStart: noop,
  duel: null,
  judge: null,
  pool: DUEL_CATALOG,
  owned: ['joker', 'hush', 'permutation', 'magic', 'chatter'],
  worn: ['joker', 'hush'],
  slots: 2,
  loadout: { ...NEW_PROFILE, xp: xpForLevel(8), powers: ['joker', 'hush', 'permutation', 'magic', 'chatter'], equipped: ['joker', 'hush'], bonuses: ['slot'] },
  equip: noop,
  reactions: [],
  react: noop,
  // Deux couples que personne n'a trouvés : la bande à arracher du bilan.
  unfound: [
    { prompt: { categoryId: 'pays', letter: 'Z' }, display: 'Zambie' },
    { prompt: { categoryId: 'animaux', letter: 'Y' }, display: 'Yack' },
  ],
  reveals: { left: 2, allowed: 3, adsLeft: 1, unlimited: false },
  peek: noop,
  revealAd: noop,
  votes: [],
  vote: noop,
  voteLeft: 0,
  categories: [],
  countdown: 0,
  mine: null,
  type: noop,
  submit: noop,
  skip: noop,
  freeLetter: noop,
  racers: [],
  recap: [],
  timing: { cards: [], step: 0, podium: 0 },
  recapAt: 0,
  ranking: [],
  error: false,
  outdated: false,
  offline: false,
  joined: true,
  embedded: true,
  rematchOpen: false,
  kept: false,
  leavers: [],
  openRematch: noop,
  joinRematch: noop,
  backToRecap: noop,
  leave: noop,
}

/** Ce que la place `seat` répond au couple `round` : un mot, une passe, ou rien — de quoi varier la table. */
function answerOf(seat: number, round: number): { kind: 'word'; entry: Entry; marks: WordMark[] } | { kind: 'skip' } | null {
  if ((seat + round) % 5 === 4) return { kind: 'skip' }
  if (seat === 5 && round === 2) return null
  const words = ROUNDS[round]!.words
  const entry = words[(seat * 3 + round * 2) % words.length]!
  const marks: WordMark[] = []
  if (seat === 0 && round === 1) marks.push('joker')
  if (seat === 2 && round === 2) marks.push('magic')
  if (seat === 4 && round === 4) marks.push('latecomer')
  if (seat === 7 && round === 3) marks.push('flawless')
  if (seat === 1 && round === 0) marks.push('approx', 'dyslexia')
  if (seat === 3 && round === 0) marks.push('boost')
  return { kind: 'word', entry, marks }
}

/**
 * Une table de `count` joueurs, jouée jusqu'au bout : le vote, puis chacun sa
 * suite à son rythme — les plus lents n'atteignent pas les derniers couples —,
 * avec des pouvoirs qui laissent leur trace.
 */
export function boardDuel(count: number, seed = 7): { setup: DuelSetup; moves: readonly DuelMove[] } {
  const setup: DuelSetup = { seed, players: boardSeats(count).map((seat) => ({ id: seat.id })), catalog: DUEL_CATALOG, startedAt: 0, tuning: undefined }
  const probe = replay(setup, [])
  const start = runStartsAt(probe)
  const end = start + runSeconds(DUEL_RUN_TUNING)
  const timed: { at: number; move: DuelDeclaration }[] = []
  for (let seat = 0; seat < count; seat++) {
    timed.push({ at: 1, move: powersMove(seat, POWERS[seat] ?? []) })
    const votes = [DUEL_CATALOG[(seat * 2) % 4]!, DUEL_CATALOG[(seat * 2 + 1) % 4]!]
    timed.push({ at: probe.voteAt + 2 + seat * 0.7, move: voteMove(seat, votes) })
    const reached = ROUNDS.length - 1 - (seat % 3)
    let score = 0
    for (let round = 0; round <= reached; round++) {
      const prompt = ROUNDS[round]!.prompt
      const at = round * 8 + seat * 0.9 + 2
      if (seat === 1 && round === 1) timed.push({ at: start + at - 1, move: castMove(seat, round, prompt, 'hush', at - 1, score) })
      const answer = answerOf(seat, round)
      if (!answer) continue
      if (answer.kind === 'skip') {
        // Esquive allège la passe de la place 0, Passe-passe offre la suivante à la place 2.
        const eased = seat === 0 ? (['dodge'] as const) : seat === 2 ? (['double-skip'] as const) : []
        timed.push({ at: start + at, move: skipMove(seat, round, prompt, at, score, eased) })
        continue
      }
      const [display, points, tier] = answer.entry
      const word: DuelWord = { round, prompt, word: display.toLowerCase(), display, points, tier, at, marks: answer.marks }
      score += points
      timed.push({ at: start + at, move: wordMove(seat, word, score) })
      // Bavardage : la même lettre accepte un deuxième mot.
      if (seat === 3 && round === 3) {
        const second = ROUNDS[round]!.words[0]!
        const extra: DuelWord = { round, prompt, word: second[0].toLowerCase(), display: second[0], points: second[1], tier: second[2], at: at + 2, marks: ['chatter'] }
        score += extra.points
        timed.push({ at: start + at + 2, move: wordMove(seat, extra, score) })
      }
    }
    timed.push({ at: end - seat * 0.3, move: endMove(seat, score, reached) })
  }
  const moves = timed
    .sort((a, b) => a.at - b.at)
    .map(({ at, move }, index): DuelMove => ({ ...move, seq: index + 1, at }))
  return { setup, moves }
}

/** La table telle qu'un appareil la lirait à l'heure `at`. */
export function boardTable(count: number, at: number, overrides: Partial<DuelTable> = {}): DuelTable {
  const { setup, moves } = boardDuel(count)
  const duel: Duel = replay(setup, moves.filter((move) => move.at <= at))
  const full = replay(setup, moves)
  const seats = boardSeats(count)
  const phase: TablePhase = duelPhase(duel, at)
  const recap = duelRecap(full)
  const opens = overAt(full) ?? 0
  const me = duel.players[0]!
  return {
    ...BOARD_TABLE,
    phase,
    at,
    seats,
    duel,
    votes: me.votes,
    voteLeft: Math.max(0, voteEndsAt(duel) - at),
    categories: duelCategories(duel),
    countdown: Math.max(0, Math.min(3, runStartsAt(duel) - at)),
    racers: seats.slice(1).map((seat, index) => {
      const player = duel.players[index + 1]!
      return { id: seat.id, name: seat.name, avatar: seat.avatar, score: player.score, done: player.endedAt !== null }
    }),
    recap,
    timing: recapTiming(recap),
    recapAt: at - opens,
    ranking: duelRanking(full),
    ...overrides,
  }
}

/** L'horloge de la planche : les secondes depuis l'ouverture, à partir de `from`. */
function useBoardTime(from: number, step = 0.1): number {
  const [at, setAt] = useState(from)
  useEffect(() => {
    const begun = performance.now()
    const timer = setInterval(() => setAt(from + (performance.now() - begun) / 1000), step * 1000)
    return () => clearInterval(timer)
  }, [from, step])
  return at
}

/** Le salon, mes pouvoirs déjà portés dans leurs emplacements : une touche ouvre le choix, Échange n'y est pas. */
export function SyncLobbyScenario({ count = 3 }: { count?: number }) {
  const [loadout, setLoadout] = useState<Profile>(BOARD_TABLE.loadout)
  const seats = boardSeats(count, false).map((seat, index) => (index === 0 ? { ...seat, name: '' } : { ...seat, ready: index % 2 === 1 }))
  const table: DuelTable = {
    ...BOARD_TABLE,
    seats,
    loadout,
    worn: equippedPowers(loadout),
    equip: (slot, power) => setLoadout((current) => equipPower(current, slot, power)),
  }
  return <Lobby table={table} onRules={noop} onPool={noop} />
}

/** Le vote, ses dix secondes qui coulent, et mes voix qui se posent pour de vrai. */
export function SyncVoteScenario({ count = 4 }: { count?: number }) {
  const { setup } = boardDuel(count)
  const voteAt = replay(setup, []).voteAt
  const at = useBoardTime(voteAt + 1)
  const [mine, setMine] = useState<readonly string[]>([])
  const looped = voteAt + ((at - voteAt) % 10)
  const table = boardTable(count, looped)
  const players = table.duel!.players.map((player, index) => (index === 0 ? { ...player, votes: mine } : player))
  return (
    <Vote
      table={{
        ...table,
        phase: 'vote',
        duel: { ...table.duel!, players },
        votes: mine,
        vote: (id) => setMine((current) => (current.includes(id) ? current.filter((one) => one !== id) : [...current, id].slice(-2))),
      }}
    />
  )
}

/** Les catégories gardées, puis trois temps : le départ de toute la table. */
export function SyncLaunchScenario({ count = 4 }: { count?: number }) {
  const { setup } = boardDuel(count)
  const reveal = voteEndsAt(replay(setup, []))
  const at = useBoardTime(reveal)
  const looped = reveal + ((at - reveal) % 6)
  return <Launch table={boardTable(count, looped)} />
}

/** La partie : mon écran d'une partie seule, la course des autres en tête. */
export function SyncPlayScenario({ count = 4 }: { count?: number }) {
  const [draft, setDraft] = useState('')
  const table = boardTable(count, 40)
  const categories = table.categories
  const run = useMemo(() => {
    const fresh = createRun({ seed: 7, categoryIds: categories, shared: true, powers: ['joker', 'hush'], tuning: DUEL_RUN_TUNING }, BOARD_JUDGE)
    return { ...fresh, score: 74 }
  }, [categories])
  return (
    <Play
      table={{ ...table, phase: 'play', mine: { run, draft, live: null, cheer: null, remaining: 38, hushed: false, next: null }, type: setDraft }}
      avatar={AVATARS[0]!}
    />
  )
}

/** Ma partie est finie, pas celle des autres : leurs scores montent encore. */
export function SyncWaitingScenario({ count = 4 }: { count?: number }) {
  const { setup, moves } = boardDuel(count)
  const end = (moves.find((move) => move.kind === 'end' && move.seat === 0)?.at ?? 70) + 0.1
  const start = runStartsAt(replay(setup, []))
  const at = useBoardTime(start + 40)
  const looped = start + 40 + ((at - start - 40) % (end - start - 40))
  const table = boardTable(count, looped)
  const players = table.duel!.players.map((player, index) => (index === 0 ? { ...player, endedAt: looped } : player))
  return <Waiting table={{ ...table, phase: 'waiting', duel: { ...table.duel!, players } }} />
}

const PROFILE_BEFORE: Profile = { ...NEW_PROFILE, xp: xpForLevel(4) - 120 }

/** La fin de la table : le récapitulatif couple par couple, puis le podium, l'XP et la revanche. */
export function SyncOverScenario({ count, podium = false, overrides = {} }: { count: number; podium?: boolean; overrides?: Partial<DuelTable> }) {
  const final = boardTable(count, 1e6)
  const opens = 1e6 - final.recapAt
  const at = useBoardTime(podium ? opens + final.timing.podium + 1 : opens)
  const me = final.duel!.players[0]!
  const points = me.score
  const payout: DuelPayout = {
    xp: points + DUEL_XP_BONUS,
    words: me.words.length,
    points,
    before: PROFILE_BEFORE,
    after: { ...PROFILE_BEFORE, xp: PROFILE_BEFORE.xp + points + DUEL_XP_BONUS },
  }
  // Deux voisins ont déjà réagi à mon premier mot ; les miennes s'ajoutent à la touche.
  const first = me.words[0]
  const [reactions, setReactions] = useState<readonly DuelReaction[]>(() =>
    first
      ? [
          { seat: 1, target: duelWordTarget(0, first), emoji: '🔥' },
          { seat: 2, target: duelWordTarget(0, first), emoji: '👏' },
        ]
      : [],
  )
  const react = (target: string, emoji: string | null) =>
    setReactions((current) => [...current.filter((one) => !(one.seat === 0 && one.target === target)), ...(emoji ? [{ seat: 0, target, emoji }] : [])])
  return <Over table={{ ...final, phase: 'over', at, recapAt: at - opens, payout, reactions, react, ...overrides }} />
}

/** Une place de la table joue une version d'avant le duel synchro : la table ne part pas. */
export function SyncOutdatedScenario({ onBack }: { onBack(): void }) {
  const t = useT()
  return <Notice text={t.duelSync.outdated} onBack={onBack} />
}
