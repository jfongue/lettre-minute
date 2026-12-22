import { parseAvatar, type AvatarChoice } from '../domain/avatar'
import type { BoardId, BoardRow, Boards } from '../domain/boards'
import type { WordsAnswer, WordsReport } from '../debug/words'
import { parseRecord, RECENT_MIN_DAYS, RECENT_MIN_RUNS, unsentRecords, type RunRecord } from '../domain/history'
import { parseProgress, progressOf, type Progress } from '../domain/progress'
import type { Leaderboard, PeriodId, PlacedRow, StatId } from '../domain/leaderboards'
import { challengeWordsOf, type ChallengeEntry, type ChallengeWord } from '../domain/challenge'
import type { DuelMove } from '../domain/duelLog'
import type { Audience, FlagRow, FlagValue } from '../domain/features'
import { MODERATION_SESSION_SIZE, type ModeratorOfferReason, type Verdict } from '../domain/moderation'
import type { PlusOrigin } from '../domain/perks'
import { backfillCounters, type Profile } from '../domain/progression'
import type { PromptRecord } from '../domain/prompts'
import type { RarityTier } from '../domain/rarity'
import { promptKey, promptOutcomes, type Run } from '../domain/run'
import type { PoolPair } from '../domain/pool'
import { isPowerId, type PowerId } from '../domain/powers'
import { acceptable } from '../domain/wordShape'
import { parseMetric, weeklyValue, type WeeklyMeasures, type WeeklyMetric } from '../domain/weekly'
import { withBotRuns } from '../state/botRuns'
import {
  loadRunsBackfilled,
  loadSubmissions,
  loadUnsentChallengeRuns,
  loadUnsentRuns,
  saveRunsBackfilled,
  saveSubmissions,
  saveUnsentChallengeRuns,
  saveUnsentRuns,
  type PendingSubmission,
  type UnsentChallengeRun,
  type UnsentRun,
} from '../state/storage'
import { host } from '../platform'
import { countStat, restoreStats, takeStats, watchClientErrors } from './clientStats'
import { googleIdToken } from './native'
import { anonKey, connect, forgetSession, heldPlayer, projectUrl, supabase } from './supabase'
import { testClient } from './testClient'

watchClientErrors()

export interface CrowdUsage {
  /** Normalized word → share of recent runs that contained it. */
  shares: Record<string, number>
}

export interface CommunityWord {
  categoryId: string
  display: string
  sitelinks: number
  frequency: number
  /** The word this one is another spelling of (0146): a form, not a word of its own. */
  of?: string
}

/**
 * The server knows nothing of languages: a word and a category are written
 * with their language in front — `de:animaux`, `de:katze` — so rarity,
 * discoveries and community words stay within one dictionary. French, the
 * first, keeps the bare names its rows were stored under.
 */
function scoped(lang: string, value: string): string {
  return lang === 'fr' ? value : `${lang}:${value}`
}

/** The value as the given language wrote it, or null when another language did. */
function unscoped(lang: string, value: string): string | null {
  const at = value.indexOf(':')
  if (lang === 'fr') return at === -1 ? value : null
  return value.startsWith(`${lang}:`) ? value.slice(at + 1) : null
}

/**
 * Every call here answers with a fallback instead of throwing: a failed sync
 * must cost the player nothing more than a stale leaderboard.
 */
async function guard<T>(work: () => Promise<T>, fallback: T): Promise<T> {
  if (!supabase) return fallback
  try {
    const identity = await connect()
    if (!identity) return fallback
    return await work()
  } catch {
    return fallback
  }
}

/**
 * For what anyone may read, the boards: a guest of a host that gives no
 * anonymous account (CrazyGames) asks with the public key alone.
 */
async function openGuard<T>(work: () => Promise<T>, fallback: T): Promise<T> {
  if (!supabase) return fallback
  try {
    await connect()
    return await work()
  } catch {
    return fallback
  }
}

export function fetchCrowdUsage(lang: string): Promise<CrowdUsage> {
  return guard(async () => {
    // The view carries each word's language since 0142, read page by page:
    // the API hands out 1 000 rows at most, and before it a random thousand of
    // every language's words came back. A server without 0142 refuses the
    // column, and keeps the old read.
    const data: { word: unknown; share: unknown }[] = []
    for (let from = 0; ; from += COMMUNITY_PAGE) {
      const page = await supabase!.from('word_popularity').select('word, share').eq('lang', lang).order('word').range(from, from + COMMUNITY_PAGE - 1)
      if (page.error) {
        if (from === 0) data.push(...((await supabase!.from('word_popularity').select('word, share').limit(5000)).data ?? []))
        break
      }
      data.push(...(page.data ?? []))
      if ((page.data?.length ?? 0) < COMMUNITY_PAGE) break
    }
    const shares: Record<string, number> = {}
    for (const row of data) {
      const word = unscoped(lang, row.word as string)
      if (word !== null) shares[word] = Number(row.share) || 0
    }
    return { shares }
  }, { shares: {} })
}

/**
 * What the players' runs said of each pair (`promptKey`), which bends the
 * draw. Empty without a server, or before anyone has played: the draw then
 * follows the dictionaries alone.
 */
export function fetchPromptStats(lang: string): Promise<Record<string, PromptRecord>> {
  return guard(async () => {
    const { data } = await supabase!.from('prompt_stats').select('category_id, letter, dealt, passed').eq('lang', lang)
    const records: Record<string, PromptRecord> = {}
    for (const row of data ?? []) {
      records[promptKey({ categoryId: row.category_id as string, letter: row.letter as string })] = {
        dealt: Number(row.dealt) || 0,
        passed: Number(row.passed) || 0,
      }
    }
    return records
  }, {})
}

const COMMUNITY_PAGE = 1000

/** Words the community added since the bundled dictionaries were built. */
export function fetchCommunityWords(lang: string): Promise<Record<string, CommunityWord[]>> {
  return guard(async () => {
    // The API hands out 1 000 rows at most: past that, the words accepted last
    // went missing in play, while the review screens still showed them added.
    // Only the language's own rows are asked for, page by page.
    const rows: { category_id: unknown; display: unknown; sitelinks: unknown; frequency: unknown; of?: unknown }[] = []
    // A server without 0146 has no `of`: its words still come, without forms.
    let columns = 'category_id, word, display, sitelinks, frequency, of'
    for (let from = 0; ; from += COMMUNITY_PAGE) {
      const query = supabase!.from('dictionary_words').select(columns).eq('source', 'community')
      const { data, error } = await (lang === 'fr' ? query.not('category_id', 'like', '%:%') : query.like('category_id', `${lang}:%`))
        .order('category_id')
        .order('word')
        .range(from, from + COMMUNITY_PAGE - 1)
      if (error && from === 0 && columns.endsWith(', of') && MISSING_COLUMN.has(error.code)) {
        columns = 'category_id, word, display, sitelinks, frequency'
        from -= COMMUNITY_PAGE
        continue
      }
      if (error) throw error
      rows.push(...((data ?? []) as unknown as typeof rows))
      if ((data?.length ?? 0) < COMMUNITY_PAGE) break
    }

    const byCategory: Record<string, CommunityWord[]> = {}
    for (const row of rows) {
      const categoryId = unscoped(lang, row.category_id as string)
      if (categoryId === null) continue
      const list = (byCategory[categoryId] ??= [])
      const of = typeof row.of === 'string' ? unscoped(lang, row.of) : null
      list.push({
        categoryId,
        display: row.display as string,
        sitelinks: Number(row.sitelinks) || 0,
        frequency: Number(row.frequency) || 0,
        ...(of ? { of } : {}),
      })
    }
    return byCategory
  }, {})
}

/** Where a run stands once offered to the server. */
type Shipped = { sent: true; id: string } | { sent: false; again: boolean }

// The column a project too old for it does not know: the run goes without it.
const MISSING_COLUMN = new Set(['PGRST204', '42703'])

/**
 * The server did not answer, answered that it was too busy, or did not take
 * the session it was sent (401, the token lapsed on the way): the run is
 * worth sending again. Anything else — a rule refused it — is final.
 */
function busy(error: { code?: string } | null, status: number): boolean {
  const waiting = status === 0 || status === 401 || status === 408 || status === 429 || status >= 500 || !error?.code || error.code === '57014'
  if (waiting) countStat('nf')
  return waiting
}

/**
 * Sends one run and its words. `dated` sends the moment it was played, for a
 * run that comes late (0112): a fresh one leaves it to the server's clock, so
 * a phone whose clock runs ahead never has its run refused.
 *
 * Ce que le profil ne garde pas (les pouvoirs restent sur l'appareil) : la
 * partie dit avec quoi elle a été jouée (0025), emporte son relevé (0033), que
 * la page des statistiques relit sur un autre appareil, et l'étiquette d'un
 * client d'agent (0040). Aucune de ces trois colonnes n'existe sur un projet
 * plus ancien : elles tombent l'une après l'autre quand il les refuse — et
 * seulement alors : retenter sur une base saturée ne faisait que la charger.
 */
/** False once the server has refused `stats` (a project before 0163). */
let statsAccepted = true

async function shipRun(entry: UnsentRun, dated: boolean): Promise<Shipped> {
  const { record } = entry
  const stats = takeStats()
  const fields: [string, () => unknown][] = [
    ['record', () => record],
    ['powers', () => [...entry.powers]],
    ['test', () => testClient()],
    // Last, so a project before 0163 drops it first (the fields fall off from
    // the end), and sent only when something was counted: a run with nothing
    // to say adds nothing.
    ...(statsAccepted && stats ? [['stats', () => stats] as [string, () => unknown]] : []),
  ]
  let late = dated
  const payload = () => ({
    player_id: entry.player,
    seed: entry.seed,
    score: record.score,
    words: record.words.length,
    best_combo: record.bestCombo,
    skips: record.skips,
    ...(late ? { created_at: new Date(record.at).toISOString() } : {}),
    ...Object.fromEntries(fields.map(([name, value]) => [name, value()])),
  })
  let id: string | undefined
  for (;;) {
    const answer = await supabase!.from('runs').insert(payload()).select('id').single()
    if (!answer.error && answer.data?.id) {
      id = answer.data.id as string
      break
    }
    if (busy(answer.error, answer.status)) {
      restoreStats(stats)
      return { sent: false, again: true }
    }
    if (fields.length > 0 && MISSING_COLUMN.has(answer.error?.code ?? '')) {
      // A server before 0163 refuses `stats` once; the next runs do not ask again.
      if (fields.pop()?.[0] === 'stats') statsAccepted = false
      continue
    }
    // A late run the server will not date (a project before 0112, a clock
    // that runs ahead): it still counts, dated now.
    if (late) {
      late = false
      continue
    }
    restoreStats(stats)
    return { sent: false, again: false }
  }

  if (record.words.length > 0) {
    const shots = record.words.map((found) => ({
      run_id: id,
      word: scoped(record.lang, found.word),
      category_id: scoped(record.lang, found.categoryId),
      points: found.points,
      // Un mot que le dictionnaire a corrigé : l'écran des mots le compte à
      // part (0043), la rareté ne le paie déjà pas.
      approximate: found.approximate === true,
    }))
    // La colonne n'existe pas sur un projet d'avant 0043 : la partie passe
    // sans elle plutôt que d'être perdue.
    const { error: missed } = await supabase!.from('run_words').insert(shots)
    if (missed) {
      await supabase!.from('run_words').insert(
        shots.map((shot) => ({
          run_id: shot.run_id,
          word: shot.word,
          category_id: shot.category_id,
          points: shot.points,
        })),
      )
    }
  }
  return { sent: true, id }
}

/** Keeps a run the server could not take, to be sent with the next one. */
function keepUnsent(entry: UnsentRun): void {
  const kept = loadUnsentRuns()
  if (kept.some((run) => run.player === entry.player && run.record.at === entry.record.at)) return
  saveUnsentRuns([...kept, entry])
}

/**
 * The finished run, to the server. Played by an account, it is never lost to
 * a server that does not answer: it waits on the device (`keepUnsent`) and
 * leaves with the next run that gets through, or the next launch.
 */
export async function pushRun(run: Run, record: RunRecord, profile: Profile): Promise<boolean> {
  if (!supabase) return false
  const identity = await connect()
  // A session that lapsed and could not be renewed yet: the run waits for
  // its account rather than leaving under the public key.
  const player = identity?.userId ?? heldPlayer()
  if (!player) return false
  let entry: UnsentRun | null = null
  let shipped: Shipped
  try {
    entry = { player, seed: run.seed, powers: [...run.powers], record }
    if (!identity) {
      countStat('nf')
      keepUnsent(entry)
      return false
    }
    shipped = await shipRun(entry, false)
  } catch {
    if (entry) keepUnsent(entry)
    return false
  }
  if (!shipped.sent) {
    if (shipped.again) keepUnsent(entry)
    return false
  }
  // The run is in: what follows only adds to it, and never sends it twice.
  try {
    // What the run says of the pairs it left: the seed never replays server
    // side, so the client is the only one who knows what it was dealt. A
    // challenge reports nothing — its draw follows the seed and the embedded
    // dictionaries alone, whatever the crowd does.
    const outcomes = promptOutcomes(run)
    if (outcomes.length > 0) {
      // Ce que chaque couple a rendu : les points et les mots de ses réponses.
      // Un couple tiré deux fois dans la partie ne les compte qu'une fois, sur
      // son premier passage — la somme reste celle de la partie.
      const scored = new Map<string, { points: number; words: number }>()
      for (const found of run.found) {
        const key = promptKey(found.prompt)
        const tally = scored.get(key) ?? { points: 0, words: 0 }
        tally.points += found.points
        tally.words += 1
        scored.set(key, tally)
      }
      const counted = new Set<string>()
      await supabase!.rpc('report_prompts', {
        p_seed: run.seed,
        p_lang: record.lang,
        p_prompts: outcomes.map((outcome) => {
          const key = promptKey(outcome.prompt)
          const first = !counted.has(key)
          counted.add(key)
          const tally = scored.get(key)
          return {
            category: outcome.prompt.categoryId,
            letter: outcome.prompt.letter,
            passed: outcome.passed,
            points: first ? (tally?.points ?? 0) : 0,
            words: first ? (tally?.words ?? 0) : 0,
          }
        }),
      })
    }

    await pushProfile(identity.userId, profile)
    void flushUnsentRuns()
    return true
  } catch {
    return true
  }
}

let flushingRuns: Promise<number> | null = null

/**
 * Sends the runs waiting on the device, oldest first, dated when they were
 * played; stops at the first the server cannot take yet. Those of another
 * account than the one on the device wait for it. The count sent.
 */
export function flushUnsentRuns(): Promise<number> {
  if (flushingRuns) return flushingRuns
  flushingRuns = (async () => {
    if (!supabase || (loadUnsentRuns().length === 0 && loadUnsentChallengeRuns().length === 0)) return 0
    const identity = await connect()
    if (!identity) return 0
    await flushUnsentChallengeRuns(identity.userId)
    let sent = 0
    for (const entry of loadUnsentRuns()) {
      if (entry.player !== identity.userId) continue
      const shipped = await shipRun(entry, true)
      if (!shipped.sent && shipped.again) break
      saveUnsentRuns(loadUnsentRuns().filter((run) => !(run.player === entry.player && run.record.at === entry.record.at)))
      if (shipped.sent) sent += 1
    }
    return sent
  })()
    .catch(() => 0)
    .finally(() => {
      flushingRuns = null
    })
  return flushingRuns
}

/** Since when the device looks for runs the server lost: the outage of 23 November 2026, Paris time. */
const LOST_RUNS_SINCE = Date.parse('2026-11-23T00:00:00+01:00')
// A day short of the server's fortnight (0112), so a run on the edge is not refused.
const LOST_RUNS_MAX_AGE = 13 * 86_400_000

/**
 * Once per device: the runs of its history played since the outage of
 * 23 November that the server never received join the waiting ones. Done only
 * when the server said which runs it holds, so a busy server does not make
 * every run look lost.
 */
export async function catchUpLostRuns(readHistory: () => readonly RunRecord[]): Promise<number> {
  if (!supabase || loadRunsBackfilled()) return 0
  try {
    const identity = await connect()
    if (!identity) return 0
    const now = Date.now()
    const from = new Date(Math.max(LOST_RUNS_SINCE, now - LOST_RUNS_MAX_AGE) - 86_400_000).toISOString()
    const { data, error } = await supabase
      .from('runs')
      .select('record')
      .eq('player_id', identity.userId)
      .gte('created_at', from)
      .limit(2000)
    if (error || !data) return 0
    const held = new Set(
      data.flatMap((row) => {
        const at = (row.record as { at?: unknown } | null)?.at
        return typeof at === 'number' ? [at] : []
      }),
    )
    for (const record of loadUnsentRuns()) held.add(record.record.at)
    const lost = unsentRecords(readHistory(), held, LOST_RUNS_SINCE, now, LOST_RUNS_MAX_AGE)
    // The history does not keep a run's seed: a run caught up says 0, which no
    // board reads.
    for (const record of lost) keepUnsent({ player: identity.userId, seed: 0, powers: [], record })
    saveRunsBackfilled()
    return lost.length
  } catch {
    return 0
  }
}

async function pushProfile(userId: string, profile: Profile): Promise<void> {
  await supabase!
    .from('profiles')
    .update({
      xp: profile.xp,
      runs: profile.runs,
      best_score: profile.bestScore,
      words_found: profile.wordsFound,
      best_combo: profile.bestCombo,
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId)
}

/** A run as `runs` holds it: the totals, its record (0033) and, for older ones, only its words. */
interface StoredRun {
  id: string
  created_at: string
  score: number
  best_combo: number
  skips: number
  record?: unknown
  run_words?: { word: string; category_id: string; points: number }[]
}

// Les mots viennent avec la partie : une liste d'identifiants passée à `.in()`
// ferait une adresse de plusieurs kilo-octets, que le serveur refuse.
const RUN_COLUMNS = 'id, created_at, score, best_combo, skips, record, run_words(word, category_id, points)'
const RUN_COLUMNS_WITHOUT_RECORD = 'id, created_at, score, best_combo, skips, run_words(word, category_id, points)'

/** The language the server filed a run's words under: their prefix, French's rows staying bare. */
function langOf(values: readonly string[]): string {
  for (const value of values) {
    const at = value.indexOf(':')
    if (at !== -1) return value.slice(0, at)
  }
  return 'fr'
}

function recordOfRow(row: StoredRun): RunRecord | null {
  const record = parseRecord(row.record)
  if (record) return record
  const played = (row.run_words ?? []).map((word) => ({ word: word.word, categoryId: word.category_id, points: Number(word.points) || 0 }))
  const lang = langOf(played.map((entry) => entry.categoryId))
  const category = (value: string) => unscoped(lang, value) ?? value
  return {
    at: Date.parse(row.created_at) || 0,
    lang,
    score: Number(row.score) || 0,
    bestCombo: Number(row.best_combo) || 0,
    skips: Number(row.skips) || 0,
    categoryIds: [...new Set(played.map((entry) => category(entry.categoryId)))],
    words: played.map((entry) => ({ categoryId: category(entry.categoryId), word: category(entry.word), display: category(entry.word), points: entry.points })),
  }
}

/**
 * One page of the account's runs older than `before`, newest first: the
 * statistics' history reaches back through every device, thirty at a time.
 * Null when the server does not answer, and for a player without an account.
 */
export function fetchRunsBefore(before: number, limit: number): Promise<RunRecord[] | null> {
  return guard(async () => {
    const identity = await connect()
    if (!identity) return null
    const read = (columns: string) =>
      supabase!
        .from('runs')
        .select(columns)
        .eq('player_id', identity.userId)
        .lt('created_at', new Date(before).toISOString())
        .order('created_at', { ascending: false })
        .limit(limit)
    let page = await read(RUN_COLUMNS)
    if (page.error) page = await read(RUN_COLUMNS_WITHOUT_RECORD)
    if (page.error) return null
    return ((page.data ?? []) as unknown as StoredRun[]).map(recordOfRow).filter((record): record is RunRecord => record !== null)
  }, null)
}

/** Another player's runs, as a super moderator reads them (`spy_runs`, 0079). */
export interface SpiedRuns {
  id: string
  name: string
  avatar: AvatarChoice
  /** All the runs the account ever pushed, and its record: the page holds only some. */
  runsCount: number
  best: number
  runs: RunRecord[]
}

/**
 * One page of another player's runs older than `before`, newest first —
 * `player` is an account id or a name. Null for anyone but a super moderator,
 * for a name nobody holds, and without a server.
 */
export function fetchSpiedRuns(player: string, before: number | null, limit: number): Promise<SpiedRuns | null> {
  return guard(async () => {
    if (!(await connect())) return null
    const { data, error } = await supabase!.rpc('spy_runs', {
      p_player: player,
      p_before: before === null ? null : new Date(before).toISOString(),
      p_limit: limit,
    })
    if (error || !data) return null
    const found = data as { id: string; name: string; avatar: unknown; runs_count: number; best: number; runs: StoredRun[] }
    return {
      id: found.id,
      name: found.name,
      avatar: parseAvatar(found.avatar),
      runsCount: Number(found.runs_count) || 0,
      best: Number(found.best) || 0,
      runs: (found.runs ?? []).map(recordOfRow).filter((record): record is RunRecord => record !== null),
    }
  }, null)
}

/** The run that puts a player on a best-run board, as anyone reads it (`spy_best_run`, 0167). */
export interface SpiedRun {
  name: string
  avatar: AvatarChoice
  run: RunRecord
}

/**
 * A player's best run of the period, with its words — `player` is the name a
 * board row carries. Null for a name nobody holds, a period without a run,
 * and without a server.
 */
export function fetchSpiedRun(player: string, period: PeriodId): Promise<SpiedRun | null> {
  return openGuard(async () => {
    const { data, error } = await supabase!.rpc('spy_best_run', { p_player: player, p_period: period })
    if (error || !data) return null
    const found = data as { name: string; avatar: unknown; run: StoredRun }
    const run = recordOfRow(found.run)
    return run ? { name: found.name, avatar: parseAvatar(found.avatar), run } : null
  }, null)
}

/** A player's whole account, as a super moderator reads it above their runs (`spy_profile`, 0092). */
export interface SpiedProfile {
  id: string
  name: string
  avatar: AvatarChoice
  anonymous: boolean
  /** How the account signs in: `email`, `google`, `anonymous`… */
  providers: string[]
  createdAt: string | null
  xp: number
  runsCount: number
  best: number
  wordsFound: number
  bestCombo: number
  bot: boolean
  lastRunAt: string | null
  /** Runs on each platform (0072), most recent first. */
  platforms: { platform: string; runs: number; last: string | null }[]
  premium: {
    purchases: { provider: string; state: string; at: string }[]
    grant: { at: string; by: string | null } | null
    /** `plusSince` in the account's cloud save; 0 without one. */
    savedSince: number
  }
  moderator: { since: string; super: boolean; lang: string; invitedBy: string | null } | null
  friends: number
  powers: { power: string; runs: number; points: number }[]
  withoutPowers: { runs: number; points: number }
  moderation: {
    sessions: number
    lastSession: string | null
    votes: Record<string, number>
    lastVote: string | null
    proposed: Record<string, number>
  }
  /** The last ninety days, Paris time, oldest first; `best` and `avg` are null on a day without a run. */
  daily: { day: string; runs: number; best: number | null; avg: number | null }[]
}

/** What a super moderator's grant or revoke answered (0091). */
export type RoleOutcome = 'ok' | 'forbidden' | 'missing' | 'anonymous' | 'super' | 'error'

type Raw = Record<string, unknown>
const rawOf = (value: unknown): Raw => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {})
const listOf = (value: unknown): Raw[] => (Array.isArray(value) ? value.map(rawOf) : [])
const countOf = (value: unknown) => Number(value) || 0
const textOf = (value: unknown) => (typeof value === 'string' ? value : null)
const tallyOf = (value: unknown) => Object.fromEntries(Object.entries(rawOf(value)).map(([key, n]) => [key, countOf(n)]))

/** What `spy_profile` returned, field by field; null when it is not a profile. */
export function spiedProfileOf(data: unknown): SpiedProfile | null {
  const found = rawOf(data)
  if (typeof found.id !== 'string') return null
  const premium = rawOf(found.premium)
  const grant = premium.grant ? rawOf(premium.grant) : null
  const moderator = found.moderator ? rawOf(found.moderator) : null
  const moderation = rawOf(found.moderation)
  const without = rawOf(found.without_powers)
  return {
    id: found.id,
    name: textOf(found.name) ?? '',
    avatar: parseAvatar(found.avatar),
    anonymous: found.anonymous === true,
    providers: Array.isArray(found.providers) ? found.providers.filter((one): one is string => typeof one === 'string') : [],
    createdAt: textOf(found.created_at),
    xp: countOf(found.xp),
    runsCount: countOf(found.runs_count),
    best: countOf(found.best),
    wordsFound: countOf(found.words_found),
    bestCombo: countOf(found.best_combo),
    bot: found.bot === true,
    lastRunAt: textOf(found.last_run_at),
    platforms: listOf(found.platforms).map((one) => ({ platform: textOf(one.platform) ?? '?', runs: countOf(one.runs), last: textOf(one.last) })),
    premium: {
      purchases: listOf(premium.purchases).map((one) => ({ provider: textOf(one.provider) ?? '?', state: textOf(one.state) ?? '?', at: textOf(one.at) ?? '' })),
      grant: grant && { at: textOf(grant.at) ?? '', by: textOf(grant.by) },
      savedSince: countOf(premium.saved_since),
    },
    moderator: moderator && { since: textOf(moderator.since) ?? '', super: moderator.super === true, lang: textOf(moderator.lang) ?? 'fr', invitedBy: textOf(moderator.invited_by) },
    friends: countOf(found.friends),
    powers: listOf(found.powers).map((one) => ({ power: textOf(one.power) ?? '?', runs: countOf(one.runs), points: countOf(one.points) })),
    withoutPowers: { runs: countOf(without.runs), points: countOf(without.points) },
    moderation: {
      sessions: countOf(moderation.sessions),
      lastSession: textOf(moderation.last_session),
      votes: tallyOf(moderation.votes),
      lastVote: textOf(moderation.last_vote),
      proposed: tallyOf(moderation.proposed),
    },
    daily: listOf(found.daily).map((one) => ({
      day: textOf(one.day) ?? '',
      runs: countOf(one.runs),
      best: one.best == null ? null : countOf(one.best),
      avg: one.avg == null ? null : countOf(one.avg),
    })),
  }
}

/** Another player's account, for a super moderator; null for anyone else, a name nobody holds, or without a server. */
export function fetchSpiedProfile(player: string): Promise<SpiedProfile | null> {
  return guard(async () => {
    if (!(await connect())) return null
    const { data, error } = await supabase!.rpc('spy_profile', { p_player: player })
    return error ? null : spiedProfileOf(data)
  }, null)
}

function roleCall(fn: 'grant_premium' | 'set_moderator', player: string, on: boolean): Promise<RoleOutcome> {
  return guard(async (): Promise<RoleOutcome> => {
    if (!(await connect())) return 'error'
    const { data, error } = await supabase!.rpc(fn, { p_player: player, p_on: on })
    if (error) return 'error'
    return (['ok', 'forbidden', 'missing', 'anonymous', 'super'] as const).find((known) => known === data) ?? 'error'
  }, 'error')
}

/** Offers Premium to an account, or takes the gift back — never a purchase (`grant_premium`, 0091). */
export function grantPremium(player: string, on: boolean): Promise<RoleOutcome> {
  return roleCall('grant_premium', player, on)
}

/** Names an account moderator, or removes it; a super moderator stays one (`set_moderator`, 0091). */
export function setModerator(player: string, on: boolean): Promise<RoleOutcome> {
  return roleCall('set_moderator', player, on)
}

/**
 * Les parties du joueur telles que le serveur les garde : au moins les vingt
 * dernières ou les trois derniers jours, la plus large des deux, pour que la
 * page des statistiques dise la même chose sur un téléphone qui vient de se
 * connecter que sur celui qui a joué. Une partie poussée depuis 0033 emporte
 * son relevé entier ; les plus anciennes, qui n'ont gardé que leurs mots, se
 * recomposent sans leur orthographe ni leur chrono.
 */
export function fetchMyRuns(): Promise<RunRecord[] | null> {
  return guard(async () => {
    const identity = await connect()
    const read = (columns: string) => {
      const since = new Date(Date.now() - RECENT_MIN_DAYS * 24 * 60 * 60 * 1000).toISOString()
      const newest = supabase!.from('runs').select(columns).eq('player_id', identity!.userId).order('created_at', { ascending: false }).limit(RECENT_MIN_RUNS)
      const windowed = supabase!.from('runs').select(columns).eq('player_id', identity!.userId).gte('created_at', since).order('created_at', { ascending: false }).limit(500)
      return Promise.all([newest, windowed])
    }
    let [newest, windowed] = await read(RUN_COLUMNS)
    // 0033 pas encore appliquée : `record` n'existe pas, on relit ce qui existe.
    if (newest.error || windowed.error) [newest, windowed] = await read(RUN_COLUMNS_WITHOUT_RECORD)
    const rows = [
      ...new Map(
        [...((newest.data ?? []) as unknown as StoredRun[]), ...((windowed.data ?? []) as unknown as StoredRun[])].map((row) => [row.id, row]),
      ).values(),
    ]

    return rows
      .map(recordOfRow)
      .filter((record): record is RunRecord => record !== null)
      .sort((one, other) => other.at - one.at)
  }, null)
}

/**
 * What the server still takes today (`proposal_room`, 0116): a daily cap set by
 * how many of the player's words were accepted, and a ban that refuses them
 * all. Null before 0116 is applied: nothing is capped.
 */
async function proposalRoom(): Promise<{ banned: boolean; room: number } | null> {
  const { data, error } = await supabase!.rpc('proposal_room')
  if (error || !data) return null
  const row = data as Record<string, unknown>
  return { banned: row.banned === true, room: Math.max(0, Number(row.room) || 0) }
}

/**
 * Sends the words proposed while offline; returns those the device may forget.
 * Past the day's cap the newest wait on the device for the next day. A banned
 * player's words are all returned without being sent: the server would refuse
 * them on every attempt, and « Mes demandes » says why.
 */
export function pushSubmissions(pending: readonly PendingSubmission[]): Promise<PendingSubmission[]> {
  if (pending.length === 0) return Promise.resolve([])

  return guard(async () => {
    const identity = await connect()
    const room = await proposalRoom()
    if (room?.banned) return [...pending]
    const sending = room ? [...pending].sort((one, other) => one.at - other.at).slice(0, room.room) : [...pending]
    if (sending.length === 0) return []
    const { error } = await supabase!.from('word_submissions').upsert(
      sending.map((submission) => ({
        player_id: identity!.userId,
        category_id: scoped(submission.lang ?? 'fr', submission.categoryId),
        word: scoped(submission.lang ?? 'fr', submission.word.trim().toLowerCase()),
        display: submission.word.trim(),
      })),
      { onConflict: 'player_id, category_id, word', ignoreDuplicates: true },
    )
    return error ? [] : sending
  }, [])
}

/**
 * Un mot proposé hors d'une partie — depuis l'écran des mots, ouvert par cinq
 * tapes sur « Mes catégories » : il attend dans la file de l'appareil quand le
 * serveur ne répond pas, puis rejoint la modération comme n'importe quelle
 * proposition. Rien n'est validé ici, pas même d'un modérateur.
 *
 * `false` : le mot est gardé sur l'appareil, il partira au prochain envoi.
 */
export function proposeWord(lang: string, categoryId: string, word: string): Promise<boolean> {
  const trimmed = word.trim()
  // Une forme qu'aucun dictionnaire ne peut porter — « M », « C&A » — ne part
  // pas : cinq modérateurs la valideraient pour rien, 150 XP seraient versés,
  // et l'import la jetterait. Le serveur la refuse aussi (`word_shape_ok`, 0051).
  if (categoryId === '' || !acceptable(trimmed)) return Promise.resolve(false)

  const entry: PendingSubmission = { word: trimmed, categoryId, at: Date.now(), lang }
  // La file de l'appareil est une frontière comme le réseau : sans elle, rien
  // ne s'écrit — et rien ne lève.
  try {
    const pending = loadSubmissions()
    const known = (item: PendingSubmission) =>
      item.categoryId === categoryId &&
      (item.lang ?? 'fr') === lang &&
      item.word.trim().toLowerCase() === trimmed.toLowerCase()
    if (pending.some(known)) return Promise.resolve(true)
    saveSubmissions([...pending, entry])
  } catch {
    return Promise.resolve(false)
  }

  return pushSubmissions([entry]).then((sent) => {
    if (sent.length === 0) return false
    try {
      saveSubmissions(loadSubmissions().filter((item) => item.at !== entry.at))
    } catch {
      // Le mot est parti ; une file qu'on ne peut pas relire ne le rappellera pas.
    }
    return true
  })
}

export type SubmissionStatus = 'pending' | 'accepted' | 'rejected'

/** A word this player proposed, as the server holds it. */
export interface Submission {
  id: string
  lang: string
  categoryId: string
  display: string
  status: SubmissionStatus
  at: number
  /** A moderator has voted on it: its spelling no longer changes. */
  locked: boolean
  /** Accepted since the player last opened « Mes demandes ». */
  fresh: boolean
  /** How many times an accepted word has been played since; 0 otherwise, or from a server without 0149. */
  plays: number
}

/** The language a scoped value was written in, and the value itself. */
function split(value: string): { lang: string; value: string } {
  const match = /^([a-z]{2}):(.*)$/.exec(value)
  return match ? { lang: match[1]!, value: match[2]! } : { lang: 'fr', value }
}

/** Newest first; null without a server, which the page tells apart from an empty list. */
export function fetchMySubmissions(): Promise<Submission[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('my_submissions')
    if (error) return null
    return ((data ?? []) as Record<string, unknown>[]).map((row) => {
      const { lang, value } = split(row.category_id as string)
      return {
        id: row.id as string,
        lang,
        categoryId: value,
        display: row.display as string,
        status: row.status as SubmissionStatus,
        at: Date.parse(row.created_at as string) || 0,
        locked: row.locked === true,
        fresh: row.fresh === true,
        plays: Number(row.plays) || 0,
      }
    })
  }, null)
}

/** Clears the badge: the accepted words have been seen. */
export function markRequestsSeen(): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('mark_requests_seen')
    return !error
  }, false)
}

export interface ModerationStatus {
  moderator: boolean
  /** Their « correct » is enough on its own, and they alone settle special cases. */
  super: boolean
  /** The game's owner (0028): the only one whose changes reach every player (0170). */
  admin: boolean
  /** Words they validated that entered without a single « incorrect ». */
  validated: number
  /** Words waiting for them in the interface's language. */
  queue: number
  /** Les sessions de modération terminées, gardées par le serveur (0068, 0071) : le compte ne repart pas de zéro d'un appareil à l'autre. */
  sessions: number
  /** What to offer this player, if anything: the reason picks the wording. */
  offer: ModeratorOfferReason | null
  /** The friend who asked, for an offer made by a friend. */
  invitedBy: string | null
  /** A moderator whose queue is short while the server could still pour reserve words into it (0100). */
  topUp: boolean
  /** Their words accepted since they last looked. */
  news: number
  /**
   * How often the file's final verdict agreed with theirs, from 0 to 100 (0116):
   * a shared refusal counts double, a validation the others refused costs
   * double. Null until one of their votes is settled.
   */
  score: number | null
  /** Their settled « correct » and « incorrect » votes, which the score reads. */
  judged: number
  /** For a super moderator: players whose proposals wait for a verdict on their profile. */
  profiles: number
  /** This player may no longer propose words. */
  banned: boolean
}

/** Null without a server, which hides everything moderation shows. */
export function fetchModerationStatus(lang: string): Promise<ModerationStatus | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('moderation_status', { p_lang: lang })
    if (error || !data) return null
    const row = data as Record<string, unknown>
    return {
      moderator: row.moderator === true,
      super: row.super === true,
      admin: row.admin === true,
      validated: Number(row.validated) || 0,
      queue: Number(row.queue) || 0,
      sessions: Number(row.sessions) || 0,
      offer: (row.offer as ModeratorOfferReason | null) ?? null,
      invitedBy: (row.invited_by as string | null) ?? null,
      topUp: row.topup === true,
      news: Number(row.news) || 0,
      score: row.score === null || row.score === undefined ? null : Number(row.score),
      judged: Number(row.judged) || 0,
      profiles: Number(row.profiles) || 0,
      banned: row.banned === true,
    }
  }, null)
}

/** A word settled among a moderator's votes, as the claim names it (0147). */
export interface ClaimedWord {
  display: string
  categoryId: string
  kind: 'add' | 'ban'
  /** What the word became: `accepted` let an addition in, or took a flagged word out. */
  status: 'accepted' | 'rejected'
  /** The verdict followed the moderator's vote. */
  agreed: boolean
  xp: number
}

/** What settled among a moderator's votes since their last claim (0143): `xp` is theirs to add. */
export interface ModerationRewards {
  settled: number
  agreed: number
  xp: number
  /** The words themselves, oldest first, fifty at most; only a claim names them (0147). */
  words?: ClaimedWord[]
  /** Where the Paris day stands (0147); absent from a server without it. */
  day?: {
    /** Decisive votes on words still pending: their XP comes with the verdict. */
    waiting: number
    /** Votes cast today already paid, against the daily cap. */
    paidToday: number
    cap: number
    /** The XP of a confirmed vote. */
    per: number
  }
}

function rewardsOf(row: Record<string, unknown>): ModerationRewards {
  const words = Array.isArray(row.words)
    ? (row.words as Record<string, unknown>[]).map(
        (word): ClaimedWord => ({
          display: String(word.display),
          categoryId: split(String(word.category)).value,
          kind: word.kind === 'ban' ? 'ban' : 'add',
          status: word.status === 'accepted' ? 'accepted' : 'rejected',
          agreed: word.agreed === true,
          xp: Number(word.xp) || 0,
        }),
      )
    : undefined
  return {
    settled: Number(row.settled) || 0,
    agreed: Number(row.agreed) || 0,
    xp: Number(row.xp) || 0,
    ...(words ? { words } : {}),
    ...(typeof row.cap === 'number'
      ? {
          day: {
            waiting: Number(row.waiting) || 0,
            paidToday: Number(row.paid_today) || 0,
            cap: row.cap,
            per: Number(row.per) || 0,
          },
        }
      : {}),
  }
}

/**
 * What waits to be claimed, marking nothing (0147). A server without it
 * answers null, and the screen claims at once as it did before.
 */
export function peekModerationRewards(): Promise<ModerationRewards | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('peek_moderation_rewards')
    return error || !data ? null : rewardsOf(data as Record<string, unknown>)
  }, null)
}

/** Marks the rewards claimed on the server: a lost answer loses them, never doubles them. */
export function claimModerationRewards(): Promise<ModerationRewards | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('claim_moderation_rewards')
    return error || !data ? null : rewardsOf(data as Record<string, unknown>)
  }, null)
}

/** What a moderator's votes changed (0145): words let in and blocked with them, and the most played this week. */
export interface ModerationImpact {
  entered: number
  blocked: number
  /** Their votes the final verdict followed (0143). */
  confirmed: number
  /** The word let in with their vote that players wrote most over seven days; null when none was played. */
  best: { display: string; categoryId: string; plays: number } | null
}

export function fetchModerationImpact(lang: string): Promise<ModerationImpact | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('moderation_impact', { p_lang: lang })
    if (error || !data) return null
    const row = data as Record<string, unknown>
    const plays = Number(row.plays) || 0
    return {
      entered: Number(row.entered) || 0,
      blocked: Number(row.blocked) || 0,
      confirmed: Number(row.confirmed) || 0,
      best:
        typeof row.word === 'string' && typeof row.category === 'string' && plays > 0
          ? { display: row.word, categoryId: split(row.category).value, plays }
          : null,
    }
  }, null)
}

/**
 * On opening « Mes demandes »: a moderator who finished his queue last time
 * gets it topped up from the server's reserve (0019). How many words came in.
 */
export function topUpModeration(lang: string): Promise<number> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('top_up_moderation', { p_lang: lang })
    return error ? 0 : Number(data) || 0
  }, 0)
}

/** A word waiting for a moderator's verdict. */
export interface ReviewCard {
  id: string
  categoryId: string
  /** `ban` is a word of the dictionary a moderator flagged: `correct` means remove it. */
  kind: 'add' | 'ban'
  display: string
  /** Players who asked for it, or moderators who agreed to remove it. */
  proposals: number
  special: boolean
  /** Why a moderator sent it to the super moderators. */
  note: string | null
  /** An addition that is no special case: its spellings can be fixed, added to or dropped (0146). */
  canRespell: boolean
  /** The other spellings the word would enter with, as forms of it (0146). */
  spellings: string[]
  /** The moderator's friends among those who asked: their words come first. */
  friends: string[]
  /** What the moderators before them wrote with their vote, oldest first, unsigned (0116). */
  reasons: { verdict: Verdict; note: string }[]
  /** A word already settled, judged only to tell the moderator's score (0144): never shown as such. */
  witness?: true
}

const VERDICTS: readonly Verdict[] = ['correct', 'unsure', 'incorrect', 'special']

function reasonsOf(raw: unknown): ReviewCard['reasons'] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    const row = item as Record<string, unknown>
    const verdict = VERDICTS.find((known) => known === row.verdict)
    return verdict && typeof row.note === 'string' && row.note.trim() ? [{ verdict, note: row.note }] : []
  })
}

function reviewCardOf(row: Record<string, unknown>): ReviewCard {
  return {
    id: row.id as string,
    categoryId: split(row.category_id as string).value,
    kind: row.kind === 'ban' ? 'ban' : 'add',
    display: row.display as string,
    proposals: Number(row.proposals) || 1,
    special: row.special === true,
    note: (row.note as string | null) ?? null,
    canRespell: row.can_respell === true,
    spellings: Array.isArray(row.spellings) ? (row.spellings as string[]) : [],
    friends: (row.friends as string[] | null) ?? [],
    reasons: reasonsOf(row.reasons),
  }
}

/**
 * Null when the server could not be reached, which the screen tells apart from
 * nothing to judge. About one session in two carries a witness (0144): a word
 * already settled unanimously, slipped in at random among the others and
 * judged like them, whose vote only tells the moderator's score.
 */
export function fetchModerationQueue(lang: string): Promise<ReviewCard[] | null> {
  return guard(async () => {
    const [queue, witness] = await Promise.all([
      supabase!.rpc('moderation_queue', { p_lang: lang, p_limit: MODERATION_SESSION_SIZE }),
      supabase!.rpc('moderation_witness', { p_lang: lang }),
    ])
    if (queue.error) return null
    const cards = ((queue.data ?? []) as Record<string, unknown>[]).map(reviewCardOf)
    const found = witness.error ? undefined : ((witness.data ?? []) as Record<string, unknown>[])[0]
    if (!found || cards.length === 0) return cards
    if (cards.length >= MODERATION_SESSION_SIZE) cards.pop()
    cards.splice(Math.floor(Math.random() * (cards.length + 1)), 0, { ...reviewCardOf(found), witness: true })
    return cards
  }, null)
}

/** What became of the word: `gone` when the vote could not be taken, `unreachable` when it never arrived. */
export type VoteOutcome = 'pending' | 'special' | 'accepted' | 'rejected' | 'gone' | 'unreachable'

/** A word flagged for removal: counted, already settled, settled by this vote, or refused. */
export type BanOutcome = 'sent' | 'accepted' | 'rejected' | 'known' | 'forbidden' | 'unreachable'

/**
 * A moderator flags a word of the dictionary he was just given: his word counts
 * for one vote, and the others judge it in « Mes demandes » — with his reason,
 * which they read on the card. The word only leaves the game at the next
 * dictionary build (`scripts/banned-words.ts`).
 *
 * `p_wait` est toujours posé : signaler, c'est demander l'avis des autres, même
 * pour un super modérateur — sa voix ne règle pas la revue seule (0048). Le
 * retrait d'office n'a plus d'écran : la file seule décide.
 */
export function proposeBan(
  lang: string,
  categoryId: string,
  word: string,
  display: string,
  reason: string,
): Promise<BanOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('propose_ban', {
      p_category: scoped(lang, categoryId),
      p_word: word,
      p_display: display,
      p_note: reason.trim() || null,
      p_wait: true,
    })
    return error ? 'unreachable' : (data as BanOutcome)
  }, 'unreachable')
}

export function castVote(
  card: ReviewCard,
  verdict: Verdict,
  extra: { note?: string } = {},
): Promise<VoteOutcome> {
  return guard(async () => {
    if (card.witness) {
      const { data, error } = await supabase!.rpc('cast_witness_vote', {
        p_review: card.id,
        p_verdict: verdict === 'special' ? 'unsure' : verdict,
      })
      if (error) return 'unreachable'
      // A special case answers as one would, sent on to the super moderators.
      return data === 'pending' && verdict === 'special' ? 'special' : (data as VoteOutcome)
    }
    const { data, error } = await supabase!.rpc('cast_vote', {
      p_review: card.id,
      p_verdict: verdict,
      p_note: extra.note?.trim() || null,
    })
    return error ? 'unreachable' : (data as VoteOutcome)
  }, 'unreachable')
}

/** What became of a review's spellings: `known` is a word of the dictionary, `taken` one another review waits on. */
export type SpellingsOutcome = 'ok' | 'gone' | 'taken' | 'known' | 'invalid' | 'unreachable'

/**
 * Every spelling of an addition, its own first (0146). A witness is a word
 * already settled: its spellings are never written, and the answer is the one
 * a real card would give, so that nothing tells it apart.
 */
export function editSpellings(card: ReviewCard, lang: string, spellings: readonly string[]): Promise<SpellingsOutcome> {
  if (card.witness) return Promise.resolve('ok')
  return guard(async () => {
    const { data, error } = await supabase!.rpc('edit_review_spellings', {
      p_review: card.id,
      p_spellings: spellings.map((display) => ({ word: scoped(lang, display.trim().toLowerCase()), display: display.trim() })),
    })
    return error ? 'unreachable' : (data as SpellingsOutcome)
  }, 'unreachable')
}

/** A proposal of a player whose profile waits for a super moderator. */
export interface ProfileWord {
  display: string
  lang: string
  categoryId: string
  status: SubmissionStatus
  at: number
  /** The reasons moderators gave when they refused it. */
  reasons: string[]
}

/** A player whose proposals were too often refused (0116): banned on the spot, or in doubt. */
export interface ProfileReview {
  id: string
  name: string
  /** Banned on the spot: the super moderator confirms the ban or lifts it. */
  banned: boolean
  accepted: number
  rejected: number
  pending: number
  /** Newest first, at most twenty. */
  words: ProfileWord[]
}

/** Null when the server could not be reached; empty for anyone but a super moderator. */
export function fetchProfileQueue(): Promise<ProfileReview[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('profile_queue')
    if (error) return null
    return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      name: (row.name as string | null) ?? '',
      banned: row.banned === true,
      accepted: Number(row.accepted) || 0,
      rejected: Number(row.rejected) || 0,
      pending: Number(row.pending) || 0,
      words: ((row.words as Record<string, unknown>[] | null) ?? []).map((word) => {
        const { lang, value } = split(word.category_id as string)
        return {
          display: word.display as string,
          lang,
          categoryId: value,
          status: word.status as SubmissionStatus,
          at: Date.parse(word.at as string) || 0,
          reasons: ((word.reasons as unknown[] | null) ?? []).filter((note): note is string => typeof note === 'string'),
        }
      }),
    }))
  }, null)
}

export type ProfileOutcome = 'banned' | 'cleared' | 'gone' | 'unreachable'

/** A super moderator bans the player from proposing — their waiting words go too — or lets them be. */
export function judgeProfile(player: string, ban: boolean): Promise<ProfileOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('judge_profile', { p_player: player, p_ban: ban })
    return error ? 'unreachable' : (data as ProfileOutcome)
  }, 'unreachable')
}

/** Une session de modération terminée (0068) : le classement des sessions la compte. */
export function reportModerationSession(): Promise<void> {
  return guard(async () => {
    await supabase!.rpc('report_moderation_session')
    return undefined
  }, undefined)
}

/** False when the offer had expired, or when an anonymous player tried to accept it. */
export function answerModeratorOffer(reason: ModeratorOfferReason, accept: boolean): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('answer_moderator_offer', { p_reason: reason, p_accept: accept })
    return !error && data === true
  }, false)
}

export type InviteOutcome = 'sent' | 'already' | 'not-friend' | 'forbidden' | 'unreachable'

/** A moderator puts a friend forward; the friend is asked, not appointed. */
export function inviteModerator(friend: string): Promise<InviteOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('invite_moderator', { p_friend: friend })
    return error ? 'unreachable' : (data as InviteOutcome)
  }, 'unreachable')
}

/**
 * Un mot que ce joueur a signalé pour retrait, tant que les autres modérateurs
 * ne l'ont pas jugé : c'est ce que « Mes demandes » liste pour le laisser
 * annuler son propre signalement.
 */
export interface Removal {
  id: string
  lang: string
  categoryId: string
  display: string
  at: number
}

/** Newest first; null without a server, which the page tells apart from an empty list. */
export function fetchMyRemovals(): Promise<Removal[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('my_removals')
    if (error) return null
    return ((data ?? []) as Record<string, unknown>[]).map((row) => {
      const { lang, value } = split(row.category_id as string)
      return {
        id: row.id as string,
        lang,
        categoryId: value,
        display: row.display as string,
        at: Date.parse(row.created_at as string) || 0,
      }
    })
  }, null)
}

/** Withdraws a removal still waiting; false once it was settled, or offline. */
export function cancelRemoval(id: string): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('cancel_removal', { p_review: id })
    return !error && data === true
  }, false)
}

/** Withdraws a word still waiting; false once it was accepted or refused, or offline. */
export function cancelSubmission(id: string): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!
      .from('word_submissions')
      .delete()
      .eq('id', id)
      .eq('status', 'pending')
      .select('id')
    return !error && (data ?? []).length > 0
  }, false)
}

/** Replaces a waiting word by its corrected spelling. */
export function correctSubmission(submission: Submission, display: string): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('amend_submission', {
      p_id: submission.id,
      p_word: scoped(submission.lang, display.trim().toLowerCase()),
      p_display: display.trim(),
    })
    return !error && data === true
  }, false)
}

/** Null without a server, which hides the boards rather than showing them empty. */
export function fetchBoards(): Promise<Boards | null> {
  return openGuard(async () => {
    const board = async (id: BoardId): Promise<BoardRow[]> => {
      const { data, error } = await supabase!.rpc('leaderboard_board', { p_board: id })
      if (error) throw error
      return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        name: row.display_name as string,
        avatar: parseAvatar(row.avatar),
        value: Number(row.value) || 0,
      }))
    }
    const [day, week, discoveries] = await Promise.all([board('day'), board('week'), board('discoveries')])
    return { day, week, discoveries }
  }, null)
}

/**
 * Null without a server or when it does not answer: the page says so rather than
 * showing it empty. With a language, only the runs played in it count (0168).
 */
export function fetchLeaderboard(stat: StatId, period: PeriodId, lang: string | null = null): Promise<Leaderboard | null> {
  return openGuard(async () => {
    const { data, error } = lang
      ? await supabase!.rpc('leaderboard_lang_stat', { p_stat: stat, p_period: period, p_lang: lang })
      : await supabase!.rpc('leaderboard_stat', { p_stat: stat, p_period: period })
    if (error) return null
    const rows = ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      extra: row.extra === true,
      row: {
        name: row.display_name as string,
        avatar: parseAvatar(row.avatar),
        value: Number(row.value) || 0,
        place: Number(row.place) || 0,
        mine: row.mine === true,
      } satisfies PlacedRow,
    }))
    return {
      rows: rows.filter((entry) => !entry.extra).map((entry) => entry.row),
      me: rows.find((entry) => entry.extra)?.row ?? null,
    }
  }, null)
}

/**
 * The place a value of the player's own would take among the named accounts
 * (`leaderboard_rank`, 0073): a guest's best, past the rows of the board.
 * Null when the server does not answer, or for a measure it does not place.
 */
export function fetchLeaderboardRank(stat: StatId, period: PeriodId, value: number, lang: string | null = null): Promise<number | null> {
  return openGuard(async () => {
    const { data, error } = lang
      ? await supabase!.rpc('leaderboard_lang_rank', { p_stat: stat, p_period: period, p_lang: lang, p_value: value })
      : await supabase!.rpc('leaderboard_rank', { p_stat: stat, p_period: period, p_value: value })
    return error || typeof data !== 'number' ? null : data
  }, null)
}

/**
 * La sauvegarde cloud du joueur connecté (0032) : null sans serveur, sans
 * sauvegarde encore, ou quand le serveur ne répond pas — le profil de
 * l'appareil reste alors tel quel.
 */

export function fetchProgress(): Promise<Progress | null> {
  return guard(async () => {
    const identity = await connect()
    const { data, error } = await supabase!.from('player_progress').select('progress').eq('id', identity!.userId).maybeSingle()
    if (error || !data) return null
    const saved = parseProgress(data.progress)
    if (!saved) return null
    // Les deux pistes nées en 1.7.16 comptent ce que le serveur tenait déjà
    // (0066) : `withProgress` garde le plus haut des deux, donc un joueur qui
    // avait joué ses défis entre amis avant elles ne repart pas de zéro. Sans
    // la migration, l'appel échoue et la sauvegarde reste telle quelle.
    const { data: counted } = await supabase!.rpc('my_achievement_counters')
    const row = (Array.isArray(counted) ? counted[0] : counted) as Record<string, unknown> | undefined
    return row
      ? {
          ...saved,
          ...backfillCounters(saved, {
            weeklyAttempts: Number(row.weekly_attempts ?? 0),
            challengesFinished: Number(row.challenges_finished ?? 0),
          }),
        }
      : saved
  }, null)
}

export function pushProgress(profile: Profile): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('save_progress', { p_progress: progressOf(profile) })
    return !error && data === true
  }, false)
}

/**
 * Les découvertes du joueur depuis toujours, telles que le classement du même
 * nom les compte : pour le succès Play Games des quinze découvertes. Null sans
 * serveur ou pour un joueur anonyme, que ce classement ne range pas.
 */
export async function fetchMyDiscoveries(): Promise<number | null> {
  const board = await fetchLeaderboard('discoveries', 'all')
  if (!board) return null
  return (board.rows.find((row) => row.mine) ?? board.me)?.value ?? null
}

/**
 * Le tableau des mots (`admin_words`, 0043) : ce que le tirage a donné à
 * chaque couple lettre + catégorie, ce que les joueurs ont écrit, et ce que la
 * modération a ajouté, retiré ou garde. `null` hors administrateur, ou sans
 * serveur.
 */
/** Longer than the server's own limit (8 s for a signed-in player): past it, nothing is coming. */
const ADMIN_WORDS_TIMEOUT_MS = 25_000

export function fetchAdminWords(lang: string, category: string | null): Promise<WordsAnswer> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const silence = new Promise<WordsAnswer>((resolve) => {
    timer = setTimeout(() => resolve('error'), ADMIN_WORDS_TIMEOUT_MS)
  })
  const answer = guard<WordsAnswer>(async () => {
    const { data, error } = await supabase!.rpc('admin_words', { p_lang: lang, p_category: category })
    if (error) return 'error'
    return data ? (data as WordsReport) : 'denied'
  }, 'error')
  return Promise.race([answer, silence]).finally(() => clearTimeout(timer))
}

export type DirectWordOutcome = 'added' | 'known' | 'invalid' | 'forbidden' | 'unreachable'

/**
 * A super moderator adds a word on the spot (`add_word_direct`, 0102): no
 * votes, the review is written settled. The embedded dictionaries still only
 * learn it at the next import.
 */
export function addWordDirect(lang: string, categoryId: string, word: string): Promise<DirectWordOutcome> {
  const trimmed = word.trim()
  if (categoryId === '' || !acceptable(trimmed)) return Promise.resolve('invalid')
  return guard<DirectWordOutcome>(async () => {
    const { data, error } = await supabase!.rpc('add_word_direct', {
      p_category: scoped(lang, categoryId),
      p_display: trimmed,
    })
    return error ? 'unreachable' : (data as DirectWordOutcome)
  }, 'unreachable')
}

export type AmendOutcome = 'amended' | 'known' | 'invalid' | 'forbidden' | 'unreachable'

/**
 * A super moderator corrects the spelling of a dictionary word
 * (`amend_word`, 0102): kept for the next import, and served meanwhile as a
 * community word. `key` is the word's bare key, `from` the spelling it had.
 */
export function amendWord(lang: string, categoryId: string, key: string, from: string, to: string): Promise<AmendOutcome> {
  const trimmed = to.trim()
  if (categoryId === '' || !acceptable(trimmed)) return Promise.resolve('invalid')
  return guard<AmendOutcome>(async () => {
    const { data, error } = await supabase!.rpc('amend_word', {
      p_category: scoped(lang, categoryId),
      p_word: key,
      p_old: from,
      p_display: trimmed,
    })
    return error ? 'unreachable' : (data as AmendOutcome)
  }, 'unreachable')
}

export interface Friend {
  id: string
  name: string
  avatar: AvatarChoice
  xp: number
  bestScore: number
  weekBest: number
  moderator: boolean
  /** `incoming` waits for this player's answer, `outgoing` for the other's. */
  relation: 'friend' | 'incoming' | 'outgoing'
}

/** Null without a server or for an anonymous player, who has no name to be found by. */
export function fetchFriends(): Promise<Friend[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('my_friends')
    if (error) return null
    return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      name: row.display_name as string,
      avatar: parseAvatar(row.avatar),
      xp: Number(row.xp) || 0,
      bestScore: Number(row.best_score) || 0,
      weekBest: Number(row.week_best) || 0,
      moderator: row.moderator === true,
      relation: row.relation as Friend['relation'],
    }))
  }, null)
}

export type FriendRequestOutcome = 'sent' | 'accepted' | 'already' | 'self' | 'unknown' | 'anonymous' | 'unreachable'

export function requestFriend(name: string): Promise<FriendRequestOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('request_friend', { p_name: name.trim() })
    return error ? 'unreachable' : (data as FriendRequestOutcome)
  }, 'unreachable')
}

export type TesterInviteOutcome = 'sent' | 'already' | 'invalid' | 'limit' | 'anonymous' | 'unreachable'

/**
 * Invites someone by e-mail (0034): the server mails them at once and makes
 * them the inviter's friend when an account takes that address. An address
 * that already plays gets a friend request and the same `sent`.
 */
export function inviteTester(email: string, lang: string): Promise<TesterInviteOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('invite_tester', { p_email: email.trim(), p_lang: lang })
    return error ? 'unreachable' : (data as TesterInviteOutcome)
  }, 'unreachable')
}

/** The code a shared invitation carries (0034); null without a named account or a server. */
export function fetchInviteCode(): Promise<string | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('my_invite_code')
    return error || typeof data !== 'string' ? null : data
  }, null)
}

/**
 * Befriends whoever shared the code: their name once done, null when the code
 * leads nowhere (unknown, one's own, a block), `unreachable` to try again.
 */
export function acceptInvite(code: string): Promise<string | null | 'unreachable'> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('accept_invite', { p_code: code })
    return error ? 'unreachable' : typeof data === 'string' ? data : null
  }, 'unreachable')
}

export function respondFriend(from: string, accept: boolean): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('respond_friend', { p_from: from, p_accept: accept })
    return !error
  }, false)
}

/** Removes a friend, or withdraws a request sent to them. */
export function removeFriend(other: string): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('remove_friend', { p_other: other })
    return !error
  }, false)
}

export type BlockOutcome = 'blocked' | 'self' | 'unknown' | 'anonymous' | 'unreachable'

/** By name, as a board shows a player: ends the friendship, and their next requests vanish. */
export function blockPlayer(name: string): Promise<BlockOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('block_player', { p_name: name.trim() })
    return error ? 'unreachable' : (data as BlockOutcome)
  }, 'unreachable')
}

export function unblockPlayer(id: string): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('unblock_player', { p_other: id })
    return !error
  }, false)
}

export interface BlockedPlayer {
  id: string
  name: string
  avatar: AvatarChoice
}

export function fetchBlocks(): Promise<BlockedPlayer[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('my_blocks')
    if (error) return null
    return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      name: row.display_name as string,
      avatar: parseAvatar(row.avatar),
    }))
  }, null)
}

/** Where an idea was written: the box of « Mes demandes », or the question asked on the way home. */
export type IdeaSource = 'box' | 'prompt'

/** Sent as typed; the server trims it and turns away a flood. */
export function submitIdea(body: string, lang: string, source: IdeaSource = 'box'): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('submit_idea', { p_body: body, p_lang: lang, p_source: source })
    if (!error) return data === true
    // A project without 0028 knows only the two-argument form: the idea still goes, its source untold.
    if (error.code !== 'PGRST202') return false
    const fallback = await supabase!.rpc('submit_idea', { p_body: body, p_lang: lang })
    return !fallback.error && fallback.data === true
  }, false)
}

/** An idea as the admin reads it (0028). */
export interface AdminIdea {
  id: string
  body: string
  lang: string | null
  source: IdeaSource
  author: string
  /** The author's runs when read: how far into the game they wrote it, roughly. */
  authorRuns: number
  createdAt: string
  archivedAt: string | null
}

/** Null for whoever is not an admin, or without a server; the list otherwise, newest first. */
export function fetchAdminIdeas(): Promise<AdminIdea[] | null> {
  return guard(async () => {
    const { data: admin } = await supabase!.rpc('is_admin')
    if (admin !== true) return null
    const { data, error } = await supabase!.rpc('admin_ideas')
    if (error) return null
    return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      body: row.body as string,
      lang: (row.lang as string | null) ?? null,
      source: row.source === 'prompt' ? 'prompt' : 'box',
      author: row.author as string,
      authorRuns: Number(row.author_runs) || 0,
      createdAt: row.created_at as string,
      archivedAt: (row.archived_at as string | null) ?? null,
    }))
  }, null)
}

export function archiveIdea(id: string, archived: boolean): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('archive_idea', { p_id: id, p_archived: archived })
    return !error && data === true
  }, false)
}

export function deleteIdea(id: string): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('delete_idea', { p_id: id })
    return !error && data === true
  }, false)
}

/**
 * Erases the player's account and everything tied to it on the server. Answers
 * false only when an existing account could not be erased: without a server
 * or an account, there is nothing to erase.
 */
export async function deleteAccount(): Promise<boolean> {
  if (!supabase) return true
  try {
    // No session means nothing to erase: connecting here would create an
    // account only to delete it.
    const { data } = await supabase.auth.getSession()
    if (!data.session) return true
    const { error } = await supabase.rpc('delete_my_account')
    if (error) return false
    await supabase.auth.signOut({ scope: 'local' })
    forgetSession()
    return true
  } catch {
    return false
  }
}

export interface Account {
  name: string
  email: string | null
  /** An anonymous player has played without registering: the end screen offers to keep their runs. */
  anonymous: boolean
  /** Signed in with Google, not yet named: friends and boards need a name to show. */
  needsName: boolean
  stats: Pick<Profile, 'xp' | 'runs' | 'bestScore' | 'wordsFound' | 'bestCombo'>
  avatar: AvatarChoice | null
}

/**
 * Null only when the device holds no session. A server that cannot be reached
 * is not the same answer: the player is still signed in, and the interface
 * keeps showing the account it knew.
 */
export async function fetchAccount(): Promise<Account | null | 'unreachable'> {
  // A guest of a host without anonymous accounts has no session to connect
  // with, which `guard` would read as a server out of reach.
  if (supabase && !host.anonymousAccounts) {
    try {
      if (!(await supabase.auth.getSession()).data.session) return null
    } catch {
      return 'unreachable'
    }
  }
  return guard(async (): Promise<Account | null | 'unreachable'> => {
    const { data, error } = await supabase!.auth.getSession()
    if (error) return 'unreachable'
    const user = data.session?.user
    if (!user) return null
    const { data: row, error: rowError } = await supabase!
      .from('profiles')
      .select('display_name, xp, runs, best_score, words_found, best_combo, avatar')
      .eq('id', user.id)
      .single()
    if (rowError || !row) return 'unreachable'
    const name = typeof row.display_name === 'string' ? row.display_name : 'Anonyme'
    const anonymous = user.is_anonymous === true
    return {
      name,
      email: user.email || null,
      anonymous,
      needsName: !anonymous && name === 'Anonyme',
      stats: {
        xp: Number(row.xp) || 0,
        runs: Number(row.runs) || 0,
        bestScore: Number(row.best_score) || 0,
        wordsFound: Number(row.words_found) || 0,
        bestCombo: Number(row.best_combo) || 0,
      },
      avatar: row.avatar ? parseAvatar(row.avatar) : null,
    }
  }, 'unreachable')
}

/** Why an account could not be made or reached; the interface words it in the player's language. */
export type AuthError =
  | 'unreachable'
  | 'email-taken'
  | 'weak-password'
  | 'short-password'
  | 'wrong-credentials'
  | 'invalid-email'
  | 'wrong-code'
  | 'rate-limited'
  | 'name-length'
  | 'name-reserved'
  | 'name-taken'

/** `warning`: signed in all the same, but part of the request did not go through. */
export type AuthOutcome = { ok: true; account: Account; warning?: AuthError } | { ok: false; error: AuthError }

function refuse(error: AuthError): AuthOutcome {
  return { ok: false, error }
}

/** Supabase answers in English with a code; the player reads their own language. */
function authError(error: { code?: string; message: string }): AuthError {
  switch (error.code) {
    case 'email_exists':
    case 'user_already_exists':
      return 'email-taken'
    case 'weak_password':
      return 'weak-password'
    case 'invalid_credentials':
      return 'wrong-credentials'
    case 'email_address_invalid':
      return 'invalid-email'
    case 'otp_expired':
    case 'otp_disabled':
      return 'wrong-code'
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'rate-limited'
    default:
      return 'unreachable'
  }
}

/** The friend field reads such an entry as someone to invite, not a name. */
export const isEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)

function checkCredentials(email: string, password: string): AuthError | null {
  if (!isEmail(email)) return 'invalid-email'
  if (password.length < 6) return 'short-password'
  return null
}

function checkName(name: string): AuthError | null {
  if (name.length < 2 || name.length > 24) return 'name-length'
  if (name.toLowerCase() === 'anonyme' || isEmail(name)) return 'name-reserved'
  return null
}

async function signedInAccount(): Promise<AuthOutcome> {
  const account = await fetchAccount()
  return account && account !== 'unreachable' ? { ok: true, account } : refuse('unreachable')
}

/**
 * Turns the anonymous player into a permanent account. Nothing moves: the run
 * they just finished already belongs to this user.
 */
export async function register(name: string, email: string, password: string): Promise<AuthOutcome> {
  const trimmed = name.trim()
  const invalid = checkName(trimmed) ?? checkCredentials(email.trim(), password)
  if (invalid) return refuse(invalid)
  if (!supabase) return refuse('unreachable')

  try {
    const identity = await connect()
    if (!identity) return refuse('unreachable')

    // The name goes first: the unique index is the cheapest availability check.
    const { error: nameError } = await supabase
      .from('profiles')
      .update({ display_name: trimmed })
      .eq('id', identity.userId)
    if (nameError) return refuse(nameError.code === '23505' ? 'name-taken' : 'unreachable')

    const { error } = await supabase.auth.updateUser({ email: email.trim(), password })
    if (error) {
      await supabase.from('profiles').update({ display_name: 'Anonyme' }).eq('id', identity.userId)
      return refuse(authError(error))
    }

    return await signedInAccount()
  } catch {
    return refuse('unreachable')
  }
}

/**
 * Signs into another user and pours the anonymous player's runs into it. The
 * merge token is taken while the anonymous session still exists: once signed
 * in, nothing else proves the two players are the same person.
 */
async function switchAccount(signIn: () => Promise<{ error: { code?: string; message: string } | null }>): Promise<AuthOutcome> {
  const { data: current } = await supabase!.auth.getSession()
  const token = current.session?.user.is_anonymous ? (await supabase!.rpc('prepare_merge')).data : null

  const { error } = await signIn()
  if (error) return refuse(authError(error))
  forgetSession()

  if (token) await supabase!.rpc('complete_merge', { p_token: token })
  return signedInAccount()
}

export async function logIn(email: string, password: string): Promise<AuthOutcome> {
  const invalid = checkCredentials(email.trim(), password)
  if (invalid) return refuse(invalid)
  if (!supabase) return refuse('unreachable')

  try {
    return await switchAccount(() => supabase!.auth.signInWithPassword({ email: email.trim(), password }))
  } catch {
    return refuse('unreachable')
  }
}

/**
 * Mails a recovery code rather than a link: a link would open the browser,
 * and the app could not be brought back to the form it came from. The mail
 * template must print `{{ .Token }}` (see supabase/README.md).
 */
export async function requestPasswordReset(email: string): Promise<AuthError | null> {
  if (!isEmail(email.trim())) return 'invalid-email'
  if (!supabase) return 'unreachable'
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim())
    return error ? authError(error) : null
  } catch {
    return 'unreachable'
  }
}

/**
 * The code signs the player in; the new password is set afterwards, from
 * inside the account. Were that second step to fail, they stay signed in and
 * can simply ask for another code.
 */
export async function resetPassword(email: string, code: string, password: string): Promise<AuthOutcome> {
  const invalid = checkCredentials(email.trim(), password)
  if (invalid) return refuse(invalid)
  const token = code.replace(/\s/g, '')
  if (!/^\d{6,10}$/.test(token)) return refuse('wrong-code')
  if (!supabase) return refuse('unreachable')

  try {
    const outcome = await switchAccount(() => supabase!.auth.verifyOtp({ email: email.trim(), token, type: 'recovery' }))
    if (!outcome.ok) return outcome
    const { error } = await supabase.auth.updateUser({ password })
    return error ? { ...outcome, warning: authError(error) } : outcome
  } catch {
    return refuse('unreachable')
  }
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Null when the player closed the Google picker: nothing to tell them. Google
 * signs the hashed nonce into the token, Supabase checks it against the raw
 * one, so a token lifted from another app cannot be replayed here. `ready` is
 * awaited only once the picker has answered: in a browser the picker is a
 * popup, which must open while the tap still counts as the player's.
 */
export async function logInWithGoogle(ready: Promise<unknown>, quiet = false): Promise<AuthOutcome | null> {
  if (!supabase) return refuse('unreachable')
  try {
    const nonce = crypto.randomUUID()
    const idToken = await googleIdToken(await sha256(nonce), quiet)
    if (!idToken) return null
    await ready
    return await switchAccount(() => supabase!.auth.signInWithIdToken({ provider: 'google', token: idToken, nonce }))
  } catch {
    return refuse('unreachable')
  }
}

/** Names an account that came from Google without one. */
export async function chooseName(name: string): Promise<AuthOutcome> {
  const trimmed = name.trim()
  const invalid = checkName(trimmed)
  if (invalid) return refuse(invalid)
  if (!supabase) return refuse('unreachable')

  try {
    const identity = await connect()
    if (!identity) return refuse('unreachable')
    const { error } = await supabase.from('profiles').update({ display_name: trimmed }).eq('id', identity.userId)
    if (error) return refuse(error.code === '23505' ? 'name-taken' : 'unreachable')
    return await signedInAccount()
  } catch {
    return refuse('unreachable')
  }
}

export async function logOut(): Promise<void> {
  if (!supabase) return
  try {
    await supabase.auth.signOut({ scope: 'local' })
  } catch {
    /* the local session is dropped either way */
  }
  forgetSession()
}

/**
 * Follows the host's own account (CrazyGames, Playgama): its token opens the
 * game account linked to it (`crazygames-auth`, 0073; `playgama-auth`, 0114),
 * and no token — a guest, or a player who signed out of the portal, which
 * reloads the page — drops the session left on the device, so a guest never
 * plays under someone else's name. True once a session is opened or dropped: the account is read again,
 * its name following the portal's (0074). Null when the server could not open
 * it — busy or out of reach —, so the caller can try again.
 */
export async function followHostAccount(token: string | null, service: 'crazygames-auth' | 'playgama-auth'): Promise<boolean | null> {
  if (!supabase) return false
  try {
    const held = (await supabase.auth.getSession()).data.session
    if (!token) {
      if (!held) return false
      await logOut()
      return true
    }
    const base = projectUrl
    const key = anonKey!
    const response = await fetch(`${base}/functions/v1/${service}`, {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
    })
    // Null when the server did not open the account: the caller tries again,
    // where false only says nothing changed.
    if (!response.ok) return response.status === 401 ? false : null
    const { tokenHash } = await response.json()
    if (typeof tokenHash !== 'string') return null
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' })
    if (error || !data.session) return null
    forgetSession()
    return true
  } catch {
    return null
  }
}

export function pushAvatar(avatar: AvatarChoice): Promise<boolean> {
  return guard(async () => {
    const identity = await connect()
    const { error } = await supabase!.from('profiles').update({ avatar }).eq('id', identity!.userId)
    return !error
  }, false)
}

// --------------------------------------------------------------- défis --

/**
 * A challenge carries its language in a column of its own: its category ids
 * and word keys are written bare, unlike the rest of the server.
 */
export interface ChallengeSummary {
  id: string
  ownerName: string
  owned: boolean
  lang: string
  categoryIds: readonly string[]
  createdAt: number
  players: number
  played: number
  mePlayed: boolean
  myScore: number | null
  finished: boolean
  expiresAt: number
  seenInvite: boolean
  seenRecap: boolean
  nextId: string | null
  /** Chosen by the owner, or null: the challenge is then named after them. */
  name: string | null
  /**
   * What the challenge looked like when its player set it aside; null while it
   * is not. Kept by the account, not the device, so the same challenges stay
   * out of the list on the phone and in the browser.
   */
  hiddenStamp: string | null
  /** Joined by its link (0133): thirty seats, and no closing before a day without a run. */
  open: boolean
  /** The link's code, once someone asked for it. */
  code: string | null
}

export interface ChallengePlayer extends ChallengeEntry {
  name: string
  avatar: AvatarChoice
  me: boolean
  /** A house bot: its run is played on this device (`withBotRuns`). */
  bot: boolean
  /** No named account yet: shown as « Anonyme » to everyone (0133). */
  anonymous: boolean
  /** Launched their run less than two minutes ago and not sent it yet (0140); false before it. */
  playing: boolean
}

export const REACTIONS = ['👏', '😂', '😮', '🔥', '❤️', '🏆'] as const
export type ReactionEmoji = (typeof REACTIONS)[number]

/** A reaction on the recap: `target` is `trophy:<id>` or `word:<category>:<key>`. */
export interface Reaction {
  target: string
  emoji: ReactionEmoji
  playerId: string
}

export interface ChallengeDetail {
  id: string
  ownerName: string
  owned: boolean
  lang: string
  seed: number
  categoryIds: readonly string[]
  createdAt: number
  expiresAt: number
  finished: boolean
  nextId: string | null
  /** The owner may bar powers: everyone then plays bare-handed. */
  powersAllowed: boolean
  name: string | null
  players: readonly ChallengePlayer[]
  reactions: readonly Reaction[]
  /** The run settings the server froze at creation (0125); null for an older challenge, played on the defaults. */
  tuning?: Record<string, unknown> | null
  /** Joined by its link (0133). */
  open: boolean
  /** The link's code, once someone asked for it. */
  code: string | null
}

const time = (value: unknown) => (typeof value === 'string' ? Date.parse(value) || 0 : 0)
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const TIERS: readonly RarityTier[] = ['courant', 'peu commun', 'rare', 'très rare']

/**
 * Rivals' words arrive as their time and points only until the player has
 * played: the rest is filled with blanks the race never reads.
 */
function challengeWord(raw: unknown): ChallengeWord {
  const row = (raw ?? {}) as Record<string, unknown>
  return {
    categoryId: text(row.categoryId),
    letter: text(row.letter),
    key: text(row.key),
    display: text(row.display),
    points: Number(row.points) || 0,
    tier: TIERS.includes(row.tier as RarityTier) ? (row.tier as RarityTier) : 'courant',
    approximate: row.approximate === true,
    seconds: Number(row.seconds) || 0,
    at: Number(row.at) || 0,
  }
}

/** Null without a server or an account; the home screen then shows no challenge at all. */
export function fetchChallenges(): Promise<ChallengeSummary[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('my_challenges')
    if (error) return null
    return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      ownerName: text(row.owner_name),
      owned: row.owned === true,
      lang: text(row.lang) || 'fr',
      categoryIds: (row.category_ids as string[] | null) ?? [],
      createdAt: time(row.created_at),
      players: Number(row.players) || 0,
      played: Number(row.played) || 0,
      mePlayed: row.me_played === true,
      myScore: row.my_score === null || row.my_score === undefined ? null : Number(row.my_score),
      finished: row.finished === true,
      expiresAt: time(row.expires_at),
      seenInvite: row.seen_invite === true,
      seenRecap: row.seen_recap === true,
      nextId: (row.next_id as string | null) ?? null,
      name: text(row.name) || null,
      hiddenStamp: (row.hidden_stamp as string | null) ?? null,
      open: row.open === true,
      code: text(row.code) || null,
    }))
  }, null)
}

/** A challenge the player shared with an accepted friend, newest first. */
export interface FriendChallenge {
  friendId: string
  challengeId: string
}

/** Null offline, or before 0027: the friends' pages then show no history. */
export function fetchFriendChallenges(): Promise<FriendChallenge[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('friend_challenges')
    if (error) return null
    return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      friendId: row.friend_id as string,
      challengeId: row.challenge_id as string,
    }))
  }, null)
}

export function fetchChallenge(id: string): Promise<ChallengeDetail | null> {
  return guard(async () => {
    const [{ data, error }, reacted] = await Promise.all([
      supabase!.rpc('challenge_detail', { p_challenge: id }),
      // Before 0014 the call fails: the recap simply shows no reactions.
      supabase!.rpc('reactions_of_challenge', { p_challenge: id }),
    ])
    if (error || !data) return null
    const row = data as Record<string, unknown>
    const reactions = ((reacted.data ?? []) as Record<string, unknown>[]).flatMap((reaction): Reaction[] =>
      REACTIONS.includes(reaction.emoji as ReactionEmoji)
        ? [{ target: text(reaction.target), emoji: reaction.emoji as ReactionEmoji, playerId: text(reaction.player_id) }]
        : [],
    )
    return withBotRuns({
      id: row.id as string,
      ownerName: text(row.owner_name),
      owned: row.owned === true,
      lang: text(row.lang) || 'fr',
      seed: Number(row.seed) >>> 0,
      categoryIds: (row.category_ids as string[] | null) ?? [],
      createdAt: time(row.created_at),
      expiresAt: time(row.expires_at),
      finished: row.finished === true,
      nextId: (row.next_id as string | null) ?? null,
      powersAllowed: row.powers_allowed !== false,
      tuning: row.tuning && typeof row.tuning === 'object' && !Array.isArray(row.tuning) ? (row.tuning as Record<string, unknown>) : null,
      name: text(row.name) || null,
      open: row.open === true,
      code: text(row.code) || null,
      players: ((row.players ?? []) as Record<string, unknown>[]).map((player) => ({
        playerId: player.id as string,
        name: text(player.name),
        avatar: parseAvatar(player.avatar),
        me: player.me === true,
        bot: player.bot === true,
        anonymous: player.anonymous === true,
        playedAt: player.played_at ? time(player.played_at) : null,
        playing: player.playing === true,
        score: Number(player.score) || 0,
        skips: Number(player.skips) || 0,
        bestCombo: Number(player.best_combo) || 0,
        words: ((player.words ?? []) as unknown[]).map(challengeWord),
      })).map((player) => {
        // A run of the player's own still on the device: the challenge holds it as played.
        const held = player.me && player.playedAt === null ? loadUnsentChallengeRuns().find((run) => run.challenge === id && run.player === player.playerId) : undefined
        return held
          ? { ...player, playedAt: held.at, playing: false, score: held.score, skips: held.skips, bestCombo: held.bestCombo, words: held.words.map(challengeWord) }
          : player
      }),
      reactions,
    })
  }, null)
}

/** The new challenge's id, or null when it could not open: no friend left to invite, or offline. */
export function createChallenge(
  lang: string,
  seed: number,
  categoryIds: readonly string[],
  friends: readonly string[],
  powersAllowed: boolean,
  name: string,
): Promise<string | null> {
  return guard(async () => {
    const args = { p_lang: lang, p_seed: seed, p_categories: categoryIds, p_friends: friends, p_powers: powersAllowed }
    const named = name.trim()
    let { data, error } = await supabase!.rpc('create_challenge', named ? { ...args, p_name: named } : args)
    // Before 0017 the server knows no name: the challenge opens without one rather than not at all.
    if (error && named) ({ data, error } = await supabase!.rpc('create_challenge', args))
    return error ? null : ((data as string | null) ?? null)
  }, null)
}

/** A challenge opened without anyone to invite, joined by its link (0133); null offline or over the day's twenty. */
export function createOpenChallenge(
  lang: string,
  seed: number,
  categoryIds: readonly string[],
  powersAllowed: boolean,
  name: string,
): Promise<{ id: string; code: string } | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('create_open_challenge', {
      p_lang: lang,
      p_seed: seed,
      p_categories: categoryIds,
      p_powers: powersAllowed,
      p_name: name.trim() || null,
    })
    const row = (data ?? null) as { id?: unknown; code?: unknown } | null
    if (error || typeof row?.id !== 'string' || typeof row.code !== 'string') return null
    return { id: row.id, code: row.code }
  }, null)
}

/** Tells the challenge's lobby the player's run is under way (0140); nothing happens before it. */
export function beginChallenge(id: string): Promise<void> {
  return guard(async () => {
    await supabase!.rpc('challenge_begin', { p_challenge: id })
  }, undefined)
}

/** The challenge's link code, which opens it to whoever has the link; null once it is over, or offline. */
export function shareChallenge(id: string): Promise<string | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('share_challenge', { p_challenge: id })
    return error || typeof data !== 'string' ? null : data
  }, null)
}

/** What an invitation card shows, and what a guest of a portal needs to play before signing in. */
export interface ChallengePreview {
  id: string
  code: string
  ownerName: string
  name: string | null
  lang: string
  seed: number
  categoryIds: readonly string[]
  powersAllowed: boolean
  tuning: Record<string, unknown> | null
  expiresAt: number
  finished: boolean
  players: number
  played: number
  capacity: number
  /** The owner's points once they played, else null. */
  ownerScore: number | null
  bestScore: number | null
  /** This account already sits in it. */
  member: boolean
}

/** Read under the `anon` role too: a portal's guest has no account yet. Null for an unknown code, or offline. */
export function fetchChallengePreview(code: string): Promise<ChallengePreview | null> {
  return openGuard(async () => {
    const { data, error } = await supabase!.rpc('challenge_preview', { p_code: code })
    if (error || !data) return null
    const row = data as Record<string, unknown>
    const score = (value: unknown) => (value === null || value === undefined ? null : Number(value) || 0)
    return {
      id: row.id as string,
      code: text(row.code),
      ownerName: text(row.owner_name),
      name: text(row.name) || null,
      lang: text(row.lang) || 'fr',
      seed: Number(row.seed) >>> 0,
      categoryIds: (row.category_ids as string[] | null) ?? [],
      powersAllowed: row.powers_allowed !== false,
      tuning: row.tuning && typeof row.tuning === 'object' && !Array.isArray(row.tuning) ? (row.tuning as Record<string, unknown>) : null,
      expiresAt: time(row.expires_at),
      finished: row.finished === true,
      players: Number(row.players) || 0,
      played: Number(row.played) || 0,
      capacity: Number(row.capacity) || 30,
      ownerScore: score(row.owner_score),
      bestScore: score(row.best_score),
      member: row.member === true,
    }
  }, null)
}

/** One line of a challenge's standings as anyone may read them: no word, no name for an anonymous player. */
export interface ChallengeBoardRow {
  rank: number
  name: string | null
  score: number
}

/** The standings by the link's code (`challenge_board`, 0135), under the `anon` role too; null offline or before 0135. */
export function fetchChallengeBoard(code: string): Promise<ChallengeBoardRow[] | null> {
  return openGuard(async () => {
    const { data, error } = await supabase!.rpc('challenge_board', { p_code: code })
    if (error || !data) return null
    const rows = ((data as { players?: unknown }).players ?? []) as Record<string, unknown>[]
    return rows.map((row) => ({ rank: Number(row.rank) || 0, name: typeof row.name === 'string' ? row.name : null, score: Number(row.score) || 0 }))
  }, null)
}

export type JoinOutcome = 'joined' | 'already' | 'finished' | 'full' | 'unknown' | 'forbidden' | 'unreachable'

/** Takes a seat by the link's code; `id` names the challenge whenever the code did. */
export function joinChallenge(code: string): Promise<{ status: JoinOutcome; id: string | null }> {
  return guard(
    async () => {
      const { data, error } = await supabase!.rpc('join_challenge', { p_code: code })
      if (error || !data) return { status: 'unreachable' as const, id: null }
      const row = data as { status?: unknown; id?: unknown }
      const known: readonly JoinOutcome[] = ['joined', 'already', 'finished', 'full', 'unknown', 'forbidden']
      const status = known.includes(row.status as JoinOutcome) ? (row.status as JoinOutcome) : 'unreachable'
      return { status, id: typeof row.id === 'string' ? row.id : null }
    },
    { status: 'unreachable', id: null },
  )
}

export type ChallengeInviteOutcome = 'sent' | 'full' | 'finished' | 'forbidden' | 'unreachable'

export function inviteToChallenge(id: string, friends: readonly string[]): Promise<ChallengeInviteOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('invite_to_challenge', { p_challenge: id, p_friends: friends })
    return error ? 'unreachable' : (data as ChallengeInviteOutcome)
  }, 'unreachable')
}

/**
 * Sends the run to its challenge, never to `runs`: it stays off the boards and
 * out of the rarity counts. The profile's totals go up all the same.
 */
/** Where a challenge run stands: in, waiting on the device for the server, or refused for good. */
export type ChallengeRunSent = 'sent' | 'waiting' | 'refused'

async function shipChallengeRun(entry: UnsentChallengeRun): Promise<Shipped> {
  const { data, error, status } = await supabase!.rpc('submit_challenge_run', {
    p_challenge: entry.challenge,
    p_score: entry.score,
    p_skips: entry.skips,
    p_best_combo: entry.bestCombo,
    p_words: entry.words,
  })
  if (!error) return data === true ? { sent: true, id: entry.challenge } : { sent: false, again: false }
  return { sent: false, again: busy(error, status) }
}

function keepUnsentChallengeRun(entry: UnsentChallengeRun): void {
  const kept = loadUnsentChallengeRuns()
  if (kept.some((run) => run.player === entry.player && run.challenge === entry.challenge)) return
  saveUnsentChallengeRuns([...kept, entry])
}

/**
 * A challenge run, to its challenge. Like a solo run, it is never lost to a
 * server that does not answer: it waits on the device and leaves with the
 * next launch or the next run that gets through — and until then the
 * challenge reads it as played (`fetchChallenge`), so it is not played twice.
 */
export async function pushChallengeRun(id: string, run: Run, profile: Profile): Promise<ChallengeRunSent> {
  if (!supabase) return 'refused'
  let entry: UnsentChallengeRun | null = null
  try {
    const identity = await connect()
    const player = identity?.userId ?? heldPlayer()
    if (!player) return 'refused'
    entry = { player, challenge: id, score: run.score, skips: run.skips, bestCombo: run.bestCombo, words: challengeWordsOf(run), at: Date.now() }
    if (!identity) {
      keepUnsentChallengeRun(entry)
      return 'waiting'
    }
    const shipped = await shipChallengeRun(entry)
    if (!shipped.sent) {
      if (!shipped.again) return 'refused'
      keepUnsentChallengeRun(entry)
      return 'waiting'
    }
    await pushProfile(identity.userId, profile).catch(() => undefined)
    return 'sent'
  } catch {
    if (entry) keepUnsentChallengeRun(entry)
    return entry ? 'waiting' : 'refused'
  }
}

/** The challenge runs waiting on the device; one the server refuses (a closed challenge) is dropped. */
async function flushUnsentChallengeRuns(player: string): Promise<void> {
  for (const entry of loadUnsentChallengeRuns()) {
    if (entry.player !== player) continue
    const shipped = await shipChallengeRun(entry)
    if (!shipped.sent && shipped.again) return
    saveUnsentChallengeRuns(loadUnsentChallengeRuns().filter((run) => !(run.player === entry.player && run.challenge === entry.challenge)))
  }
}

/** A null emoji takes the player's reaction back. */
export function reactInChallenge(id: string, target: string, emoji: ReactionEmoji | null): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('react_in_challenge', { p_challenge: id, p_target: target, p_emoji: emoji })
    return !error && data === true
  }, false)
}

export function markChallengeSeen(id: string, what: 'invite' | 'recap'): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('mark_challenge_seen', { p_challenge: id, p_what: what })
    return !error
  }, false)
}

/** Sets a challenge aside for this account, or brings it back with a null stamp. */
export function markChallengeHidden(id: string, stamp: string | null): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('mark_challenge_hidden', { p_challenge: id, p_stamp: stamp })
    return !error
  }, false)
}

/** The rematch's id: this player's own, or the one somebody launched first. */
export function rematchChallenge(id: string, seed: number, categoryIds: readonly string[]): Promise<string | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('rematch_challenge', {
      p_challenge: id,
      p_seed: seed,
      p_categories: categoryIds,
    })
    return error ? null : ((data as string | null) ?? null)
  }, null)
}

/** Where the server sends this phone's pushes, and in which language. */
export function savePushToken(token: string, lang: string): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('save_push_token', { p_token: token, p_platform: 'android', p_lang: lang })
    return !error && data === true
  }, false)
}

/** Before signing out: the phone stops receiving this account's pushes. */
export function forgetPushToken(token: string): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('forget_push_token', { p_token: token })
    return !error
  }, false)
}

// --------------------------------------------------- réglages du jeu (0125) --

/**
 * Les réglages que le serveur tient (`game_config`), lisibles par tous — un
 * invité du portail compris ; null s'il ne répond pas, et l'appareil garde
 * alors ceux qu'il avait.
 */
export function fetchGameConfig(): Promise<Record<string, unknown> | null> {
  return openGuard(async () => {
    const { data, error } = await supabase!.from('game_config').select('key, value')
    if (error || !data) return null
    const values: Record<string, unknown> = {}
    for (const row of data as Record<string, unknown>[]) if (typeof row.key === 'string') values[row.key] = row.value
    return values
  }, null)
}

// -------------------------------------------------- fonctionnalités (0045) --

/** La table des fonctionnalités telle que le serveur la tient ; null s'il ne répond pas. */
export function fetchFeatureFlags(): Promise<Record<string, FlagRow> | null> {
  return guard(async () => {
    const { data, error } = await supabase!.from('feature_flags').select('feature, everyone, moderator, premium, super_moderator')
    if (error || !data) return null
    const rows: Record<string, FlagRow> = {}
    for (const row of data as Record<string, unknown>[]) {
      rows[row.feature as string] = {
        everyone: flagValue(row.everyone),
        moderator: flagValue(row.moderator),
        premium: flagValue(row.premium),
        superModerator: flagValue(row.super_moderator),
      }
    }
    return rows
  }, null)
}

const flagValue = (value: unknown): FlagValue => (value === 'on' || value === 'off' ? value : 'neutral')

export type FlagOutcome = 'saved' | 'forbidden' | 'invalid' | 'unreachable'

const AUDIENCE_COLUMNS: Record<Audience, string> = {
  everyone: 'everyone',
  moderator: 'moderator',
  premium: 'premium',
  superModerator: 'super_moderator',
}

/** Une case du tableau, réglée par un super modérateur. */
export function setFeatureFlag(feature: string, audience: Audience, value: FlagValue): Promise<FlagOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('set_feature_flag', { p_feature: feature, p_audience: AUDIENCE_COLUMNS[audience], p_value: value })
    return error ? 'unreachable' : (data as FlagOutcome)
  }, 'unreachable')
}

// ------------------------------------------------------- duel en ligne (0046) --

export interface DuelCandidate {
  id: string
  name: string
  avatar: AvatarChoice
  bot: boolean
}

/** Qui l'hôte peut inviter : ses amis, et les joueurs ordinateur. */
export function fetchDuelCandidates(): Promise<DuelCandidate[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_candidates')
    if (error) return null
    return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      name: row.display_name as string,
      avatar: parseAvatar(row.avatar),
      bot: row.bot === true,
    }))
  }, null)
}

/** Ouvre une table dont le joueur est l'hôte ; null sans serveur ou sans compte nommé. */
export function createDuelTable(lang: string, categories: readonly string[], owned: number): Promise<string | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_create', { p_lang: lang, p_categories: categories, p_owned: owned })
    return error ? null : (data as string)
  }, null)
}

/** Where a player stands in the matchmaking queue: still waiting, or seated at a table opened for them. */
export type DuelMatch = { status: 'waiting' } | { status: 'matched'; table: string }

/**
 * Queues for a duel against whoever of the same language is waiting, and reads
 * the answer on every call. Null without a server or for an anonymous player.
 */
export function duelMatchmake(lang: string, categories: readonly string[], owned: number): Promise<DuelMatch | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_matchmake', { p_lang: lang, p_categories: categories, p_owned: owned })
    if (error || !data) return null
    const answer = data as { status?: string; table?: string }
    if (answer.status === 'matched' && typeof answer.table === 'string') {
      return { status: 'matched', table: answer.table }
    }
    return answer.status === 'waiting' ? { status: 'waiting' } : null
  }, null)
}

export function cancelDuelMatchmaking(): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('duel_matchmake_cancel')
    return !error
  }, false)
}

export type DuelInviteOutcome = 'sent' | 'seated' | 'full' | 'closed' | 'forbidden' | 'unreachable'

export function inviteToDuel(table: string, player: string): Promise<DuelInviteOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_invite', { p_table: table, p_player: player })
    return error ? 'unreachable' : (data as DuelInviteOutcome)
  }, 'unreachable')
}

export interface DuelInvitation {
  table: string
  host: string
  avatar: AvatarChoice
  players: number
  at: number
}

/** Les invitations qui attendent le joueur ; null s'il n'y a pas de serveur. */
export function fetchDuelInvites(): Promise<DuelInvitation[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_my_invites')
    if (error) return null
    return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
      table: row.table_id as string,
      host: row.host_name as string,
      avatar: parseAvatar(row.host_avatar),
      players: Number(row.players) || 0,
      at: Date.parse(row.created_at as string) || 0,
    }))
  }, null)
}

export type DuelJoinOutcome = 'joined' | 'full' | 'closed' | 'kicked' | 'forbidden' | 'unreachable'

export function joinDuel(table: string, owned: number): Promise<DuelJoinOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_join', { p_table: table, p_owned: owned })
    return error ? 'unreachable' : (data as DuelJoinOutcome)
  }, 'unreachable')
}

/**
 * Une table rejointe par la salle d'un hôte (CrazyGames) : sans invitation,
 * sauf blocage (`duel_join_room`, 0104). Un serveur d'avant 0104 répond par
 * une erreur : l'invitation ordinaire prend le relais.
 */
export function joinDuelRoom(table: string, owned: number): Promise<DuelJoinOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_join_room', { p_table: table, p_owned: owned })
    if (error) return joinDuel(table, owned)
    return data as DuelJoinOutcome
  }, 'unreachable')
}

export function declineDuel(table: string): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('duel_decline', { p_table: table })
    return !error
  }, false)
}

export type DuelReadyOutcome = 'waiting' | 'started' | 'closed' | 'outdated' | 'unreachable'

export function setDuelReady(table: string, ready: boolean): Promise<DuelReadyOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_ready', { p_table: table, p_ready: ready })
    return error ? 'unreachable' : (data as DuelReadyOutcome)
  }, 'unreachable')
}

export type DuelUnstartOutcome = 'back' | 'started' | 'closed' | 'unreachable'

/** Renoncer au départ : la table revient au salon tant que personne n'a choisi. */
export function unstartDuel(table: string): Promise<DuelUnstartOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_unstart', { p_table: table })
    return error ? 'unreachable' : (data as DuelUnstartOutcome)
  }, 'unreachable')
}

export function kickFromDuel(table: string, player: string): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_kick', { p_table: table, p_player: player })
    return !error && data === 'kicked'
  }, false)
}

export function leaveDuel(table: string): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('duel_leave', { p_table: table })
    return !error
  }, false)
}

export type DuelMoveOutcome = 'ok' | 'stale' | 'closed' | 'forbidden' | 'unreachable'

export function postDuelMove(table: string, move: DuelMove): Promise<DuelMoveOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_move', {
      p_table: table,
      p_seq: move.seq,
      p_seat: move.seat,
      p_kind: move.kind,
      p_payload: move.payload,
    })
    return error ? 'unreachable' : (data as DuelMoveOutcome)
  }, 'unreachable')
}

export type DuelPublicOutcome = 'public' | 'private' | 'full' | 'closed' | 'forbidden' | 'unreachable'

/** L'hôte ouvre son salon au public, ou le referme : la file du matchmaking y assoit ses joueurs (0097). */
export function setDuelPublic(table: string, open: boolean): Promise<DuelPublicOutcome> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_set_public', { p_table: table, p_public: open })
    return error ? 'unreachable' : (data as DuelPublicOutcome)
  }, 'unreachable')
}

/** Le profil après l'XP d'un duel : ses totaux montent comme après une partie, sans partie à envoyer. */
export function pushDuelProfile(profile: Profile): Promise<boolean> {
  return guard(async () => {
    const identity = await connect()
    if (!identity) return false
    await pushProfile(identity.userId, profile)
    return true
  }, false)
}

export function finishDuel(table: string): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('duel_finish', { p_table: table })
    return !error
  }, false)
}

export function openDuelRematch(table: string, owned: number): Promise<string | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_rematch', { p_table: table, p_owned: owned })
    return error ? null : (data as string)
  }, null)
}

export interface DuelSeatRow {
  /** Vide quand le compte du joueur s'est effacé en pleine partie : la place reste. */
  player: string | null
  name: string | null
  avatar: AvatarChoice
  bot: boolean
  owned: number
  ready: boolean
  seat: number | null
  left: boolean
  kicked: boolean
  /** La dernière lecture de cet appareil, à l'horloge du serveur. */
  seen: number
  /** Son Elo de duel classé (0122), null s'il n'en a jamais joué ou pour un serveur d'avant. */
  rating: number | null
  games: number
  /** Sa place au classement du duel, une fois placé : les dix premiers sont Maîtres. */
  rank: number | null
  /** Les Maîtres existent (0123) : sans eux, le top 10 garde sa ligue. */
  masters: boolean
}

/** Ce que le règlement d'une table classée a changé à un joueur. */
export interface DuelRatingChange {
  player: string
  place: number
  before: number
  after: number
}

export interface DuelSnapshot {
  /** L'heure du serveur à la réponse, en secondes. */
  now: number
  table: {
    id: string
    host: string
    lang: string
    seed: number
    categories: readonly string[]
    status: 'lobby' | 'playing' | 'over' | 'closed'
    startedAt: number | null
    rematch: string | null
    /** Le salon est ouvert au public (0097) ; faux pour un serveur d'avant. */
    public: boolean
    /** La table compte pour le classement (0122). */
    ranked: boolean
    /** Les règles du duel que la table joue : 2 avec les mots trouvés hors de son tour. */
    rules: number
    /** The duel settings the server froze when the table started (0125); null before rules 3. */
    tuning: Record<string, unknown> | null
    settled: boolean
    voided: boolean
    ratings: readonly DuelRatingChange[]
  }
  seats: readonly DuelSeatRow[]
  invites: readonly { player: string; name: string; avatar: AvatarChoice }[]
  moves: readonly DuelMove[]
}

/**
 * Le battement de présence à une table (0141), sans relecture. `missing` pour
 * un serveur qui ne le connaît pas encore : la relecture doit alors garder sa
 * cadence, seule à rafraîchir la présence.
 */
export function beatDuel(table: string): Promise<'ok' | 'missing' | 'unreachable'> {
  return guard<'ok' | 'missing' | 'unreachable'>(async () => {
    const { error } = await supabase!.rpc('duel_seen', { p_table: table })
    if (!error) return 'ok'
    return missingFunction(error) ? 'missing' : 'unreachable'
  }, 'unreachable')
}

/** La table et les coups après `after` ; null si le joueur n'y est pas, 'unreachable' si le serveur se tait. */
export function syncDuel(table: string, after: number): Promise<DuelSnapshot | null | 'unreachable'> {
  return guard<DuelSnapshot | null | 'unreachable'>(async () => {
    const { data, error } = await supabase!.rpc('duel_sync', { p_table: table, p_after: after })
    if (error) return 'unreachable'
    if (!data) return null
    const row = data as Record<string, unknown>
    const info = row.table as Record<string, unknown>
    return {
      now: Number(row.now) || 0,
      table: {
        id: info.id as string,
        host: info.host as string,
        lang: info.lang as string,
        seed: Number(info.seed) >>> 0,
        categories: (info.categories as string[]) ?? [],
        status: info.status as DuelSnapshot['table']['status'],
        startedAt: info.started_at === null || info.started_at === undefined ? null : Number(info.started_at),
        rematch: (info.rematch as string | null) ?? null,
        public: info.public === true,
        ranked: info.ranked === true,
        rules: Number(info.rules) || 1,
        tuning: info.tuning && typeof info.tuning === 'object' && !Array.isArray(info.tuning) ? (info.tuning as Record<string, unknown>) : null,
        settled: info.settled === true,
        voided: info.voided === true,
        ratings: ((info.ratings as Record<string, unknown>[] | undefined) ?? []).map((change) => ({
          player: change.player as string,
          place: Number(change.place) || 0,
          before: Number(change.before) || 0,
          after: Number(change.after) || 0,
        })),
      },
      seats: ((row.seats as Record<string, unknown>[]) ?? []).map((seat) => ({
        player: (seat.player as string | null) ?? null,
        name: (seat.name as string | null) ?? null,
        avatar: parseAvatar(seat.avatar),
        bot: seat.bot === true,
        owned: Number(seat.owned) || 0,
        ready: seat.ready === true,
        seat: seat.seat === null || seat.seat === undefined ? null : Number(seat.seat),
        left: seat.left === true,
        kicked: seat.kicked === true,
        seen: Number(seat.seen) || 0,
        rating: seat.rating === null || seat.rating === undefined ? null : Number(seat.rating),
        games: Number(seat.games) || 0,
        rank: seat.rank === null || seat.rank === undefined ? null : Number(seat.rank),
        masters: seat.masters !== false,
      })),
      invites: ((row.invites as Record<string, unknown>[]) ?? []).map((invite) => ({
        player: invite.player as string,
        name: invite.name as string,
        avatar: parseAvatar(invite.avatar),
      })),
      moves: ((row.moves as Record<string, unknown>[]) ?? []).map((move) => ({
        seq: Number(move.seq),
        seat: Number(move.seat),
        kind: move.kind as DuelMove['kind'],
        payload: (move.payload as string) ?? '',
        at: Number(move.at),
      })),
    }
  }, 'unreachable')
}

// ---------------------------------------------------------- duel classé (0122) --

export interface DuelRatingInfo {
  rating: number
  games: number
  wins: number
  peak: number
  /** Sa place au classement, dès une partie classée jouée. */
  rank: number | null
  /** Sa place quand elle fait de lui un Maître : le top 10, une fois dix joueurs Diamant ; null sinon. */
  masterRank: number | null
}

export interface DuelOpponent extends DuelRatingInfo {
  player: string
  name: string
  avatar: AvatarChoice
  accepted: boolean
}

/** Ce que la file classée répond à chaque lecture. Les heures sont celles du serveur, en secondes. */
export type DuelQueueAnswer =
  | {
      status: 'waiting'
      now: number
      joined: number | null
      /** L'attente probable, en secondes ; null faute d'exemples. */
      estimate: number | null
      /** Les autres qui cherchent dans cette langue, et ceux qui jouent un duel. */
      searching: number
      playing: number
      /** Une table publique qui attend du monde, à rejoindre d'un geste. */
      publicTable: { id: string; seats: number } | null
      me: DuelRatingInfo
    }
  | {
      status: 'found'
      table: string
      ranked: boolean
      deadline: number
      now: number
      accepted: boolean
      me: DuelRatingInfo
      opponent: DuelOpponent | null
    }
  | { status: 'matched'; table: string }
  | { status: 'missed' }
  | { status: 'declined' }
  | { status: 'gone' }
  | { status: 'cooldown'; until: number; now: number }

const NEW_RATING: DuelRatingInfo = { rating: 950, games: 0, wins: 0, peak: 950, rank: null, masterRank: null }

export function parseRatingInfo(value: unknown): DuelRatingInfo {
  if (!value || typeof value !== 'object') return NEW_RATING
  const row = value as Record<string, unknown>
  return {
    rating: Number(row.rating) || NEW_RATING.rating,
    games: Number(row.games) || 0,
    wins: Number(row.wins) || 0,
    peak: Number(row.peak) || NEW_RATING.peak,
    rank: row.rank === null || row.rank === undefined ? null : Number(row.rank),
    // Le serveur dit si les Maîtres existent (0123) ; un serveur d'avant les ouvrait toujours.
    masterRank: row.masters === false || row.rank === null || row.rank === undefined ? null : Number(row.rank),
  }
}

/** Lit une réponse de la file ; null pour ce qu'aucune version du serveur ne répond. */
export function parseQueueAnswer(data: unknown): DuelQueueAnswer | null {
  if (!data || typeof data !== 'object') return null
  const row = data as Record<string, unknown>
  const num = (value: unknown): number | null => (value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value))
  switch (row.status) {
    case 'waiting': {
      const open = row.publicTable as Record<string, unknown> | null | undefined
      return {
        status: 'waiting',
        now: num(row.now) ?? 0,
        joined: num(row.joined),
        estimate: num(row.estimate),
        searching: num(row.searching) ?? 0,
        playing: num(row.playing) ?? 0,
        publicTable: open && typeof open.id === 'string' ? { id: open.id, seats: num(open.seats) ?? 1 } : null,
        me: parseRatingInfo(row.me),
      }
    }
    case 'found': {
      if (typeof row.table !== 'string') return null
      const other = row.opponent as Record<string, unknown> | null | undefined
      return {
        status: 'found',
        table: row.table,
        ranked: row.ranked === true,
        deadline: num(row.deadline) ?? 0,
        now: num(row.now) ?? 0,
        accepted: row.accepted === true,
        me: parseRatingInfo(row.me),
        opponent: other
          ? {
              ...parseRatingInfo(other),
              player: String(other.player ?? ''),
              name: String(other.name ?? ''),
              avatar: parseAvatar(other.avatar),
              accepted: other.accepted === true,
            }
          : null,
      }
    }
    case 'matched':
      return typeof row.table === 'string' ? { status: 'matched', table: row.table } : null
    case 'cooldown':
      return { status: 'cooldown', until: num(row.until) ?? 0, now: num(row.now) ?? 0 }
    case 'missed':
    case 'declined':
    case 'gone':
      return { status: row.status }
    default:
      return null
  }
}

/**
 * Relit sa place dans la file classée, y entre au besoin. `busy` : une partie
 * seule en cours, la place se garde sans être appariée. Null sans serveur.
 */
export function duelQueuePoll(lang: string, categories: readonly string[], owned: number, busy: boolean): Promise<DuelQueueAnswer | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_queue_poll', { p_lang: lang, p_categories: categories, p_owned: owned, p_busy: busy })
    if (error && missingFunction(error)) return legacyQueuePoll(lang, categories, owned, busy)
    return error ? null : parseQueueAnswer(data)
  }, null)
}

/** PostgREST ne connaît pas la fonction : un serveur d'avant la migration qui l'apporte. */
function missingFunction(error: { code?: string }): boolean {
  return error.code === 'PGRST202' || error.code === '42883'
}

/**
 * La file d'avant 0122, pour un serveur qui ne l'a pas encore : elle assoit
 * sans proposer, sur une table non classée. Une partie seule en cours y reste
 * hors de la file plutôt que d'y être appariée.
 */
async function legacyQueuePoll(lang: string, categories: readonly string[], owned: number, busy: boolean): Promise<DuelQueueAnswer | null> {
  if (busy) {
    await supabase!.rpc('duel_matchmake_cancel')
    return { status: 'waiting', now: Date.now() / 1000, joined: null, estimate: null, searching: 0, playing: 0, publicTable: null, me: NEW_RATING }
  }
  const match = await duelMatchmake(lang, categories, owned)
  if (!match) return null
  if (match.status === 'matched') return match
  return { status: 'waiting', now: Date.now() / 1000, joined: null, estimate: null, searching: 0, playing: 0, publicTable: null, me: NEW_RATING }
}

/** Accepter ou refuser l'adversaire proposé. */
export function answerDuelOffer(accept: boolean): Promise<DuelQueueAnswer | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_offer_answer', { p_accept: accept })
    return error ? null : parseQueueAnswer(data)
  }, null)
}

/**
 * L'app passe derrière pendant la recherche : la place tient dix minutes si
 * une notification peut rappeler le joueur. Faux sinon, ou sans serveur.
 */
export function awayFromDuelQueue(): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_queue_away')
    return !error && data === true
  }, false)
}

export function leaveDuelQueue(): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('duel_queue_leave')
    if (error && missingFunction(error)) return cancelDuelMatchmaking()
    return !error
  }, false)
}

/** Abandonner une partie en cours : un coup du journal, puis la place quittée. */
export function resignDuel(table: string): Promise<'resigned' | 'left' | 'unreachable'> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_resign', { p_table: table })
    return error ? 'unreachable' : data === 'resigned' ? 'resigned' : 'left'
  }, 'unreachable' as const)
}

/** Reprendre sa place à une partie en cours, après une coupure ou une app fermée. */
export function rejoinDuel(table: string): Promise<'back' | 'over' | 'closed' | 'unreachable'> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_rejoin', { p_table: table })
    if (error) return 'unreachable'
    return data === 'back' || data === 'over' ? data : 'closed'
  }, 'unreachable' as const)
}

/** La fin d'une partie, avec l'ordre d'arrivée rejoué : c'est lui que le classement règle. */
export function reportDuel(table: string, ranking: readonly number[]): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('duel_report', { p_table: table, p_ranking: ranking })
    return !error
  }, false)
}

export function fetchDuelRating(): Promise<DuelRatingInfo | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_my_rating')
    return error || !data ? null : parseRatingInfo(data)
  }, null)
}

/** Une partie déjà jouée d'une file classée, que la mienne affronte (0130). */
export interface PoolGhost {
  player: string
  name: string
  avatar: AvatarChoice
  score: number
  /** Ses mots sans leurs lettres : la course n'en montre que les points, à leur heure. */
  words: Pick<ChallengeWord, 'points' | 'at'>[]
  /** Les pouvoirs que sa partie a joués (0155) ; aucun d'un serveur ou d'une version d'avant. */
  powers: PowerId[]
}

export interface PoolSeat {
  pool: string
  seed: number
  lang: string
  categories: string[]
  ghosts: PoolGhost[]
  /** Je n'ai jamais joué cette grille : la partie compte aussi aux classements solo (0154). Faux sur un serveur d'avant. */
  fresh: boolean
}

/** `refused` : pas de place à prendre (pause, trop tôt, fermé) — l'écran retombe sur le bot sans enjeu. */
export type PoolJoinAnswer = { status: 'joined'; seat: PoolSeat } | { status: 'refused' }

/** Un duel en différé : l'adversaire, nos scores, mon Elo avant et après, ses mots et l'heure du règlement. */
export interface PoolDuel extends PoolPair {
  avatar: AvatarChoice
  words: ChallengeWord[]
  /** Les pouvoirs que sa partie a joués (0155). */
  powers: PowerId[]
  /** Secondes depuis l'époque. */
  at: number
}

export interface PoolResult {
  pool: string
  score: number
  /** Chaque adversaire rencontré, avec ses mots, lettres comprises : ma partie est jouée. */
  pairs: PoolDuel[]
  /** Un règlement que je n'ai pas encore lu. */
  unseen: boolean
  rating: DuelRatingInfo
}

/** Les pouvoirs d'une partie que le serveur rend : ceux que cette version connaît. */
function powersOf(value: unknown): PowerId[] {
  return Array.isArray(value) ? [...new Set(value.filter(isPowerId))] : []
}

function parsePoolResult(value: unknown): PoolResult {
  const row = (value ?? {}) as Record<string, unknown>
  return {
    pool: text(row.pool),
    score: Number(row.score) || 0,
    pairs: ((row.pairs ?? []) as Record<string, unknown>[]).map((pair) => ({
      player: text(pair.player),
      name: text(pair.name),
      avatar: parseAvatar(pair.avatar),
      mine: Number(pair.mine) || 0,
      theirs: Number(pair.theirs) || 0,
      before: Number(pair.before) || 0,
      after: Number(pair.after) || 0,
      words: ((pair.words ?? []) as unknown[]).map(challengeWord),
      powers: powersOf(pair.powers),
      at: Number(pair.at) || 0,
    })),
    unseen: row.unseen === true,
    rating: parseRatingInfo(row),
  }
}

/** Prendre une place dans une file de mon niveau, ou en ouvrir une sur cette graine. Null sans serveur. */
export function joinRankedPool(lang: string, seed: number, categories: readonly string[]): Promise<PoolJoinAnswer | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_pool_join', { p_lang: lang, p_seed: seed, p_categories: categories })
    const row = data as Record<string, unknown> | null
    if (error || !row) return null
    if (row.status !== 'joined') return { status: 'refused' as const }
    return {
      status: 'joined' as const,
      seat: {
        pool: text(row.pool),
        seed: Number(row.seed) || 0,
        lang: text(row.lang),
        categories: ((row.categories ?? []) as unknown[]).map(text),
        ghosts: ((row.ghosts ?? []) as Record<string, unknown>[]).map((ghost) => ({
          player: text(ghost.player),
          name: text(ghost.name),
          avatar: parseAvatar(ghost.avatar),
          score: Number(ghost.score) || 0,
          words: ((ghost.words ?? []) as Record<string, unknown>[]).map((word) => ({ points: Number(word.points) || 0, at: Number(word.at) || 0 })),
          powers: powersOf(ghost.powers),
        })),
        fresh: row.fresh === true,
      },
    }
  }, null)
}

/** La partie jouée dans sa file : le serveur la règle contre chaque partie déjà là et rend mon bilan. */
export function submitPoolRun(pool: string, run: Run): Promise<PoolResult | null> {
  return guard(async () => {
    const args = { p_pool: pool, p_score: run.score, p_words: challengeWordsOf(run) }
    let { data, error } = await supabase!.rpc('duel_pool_submit', { ...args, p_powers: [...run.powers] })
    // Un serveur d'avant 0155 ne garde pas les pouvoirs : la partie part sans.
    if (error && missingFunction(error)) ({ data, error } = await supabase!.rpc('duel_pool_submit', args))
    const row = data as Record<string, unknown> | null
    return error || !row || row.status !== 'settled' ? null : parsePoolResult(row)
  }, null)
}

/** Mes files dont un règlement attend d'être lu : ceux qui ont joué après moi. */
export function fetchPoolResults(): Promise<PoolResult[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_pool_results')
    return error ? null : ((data ?? []) as unknown[]).map(parsePoolResult)
  }, null)
}

/** The score of my delayed grid someone is playing right now, or null (0152); null too offline. */
export function fetchPoolWatched(): Promise<number | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_pool_watched')
    return error || typeof data !== 'number' ? null : data
  }, null)
}

export function markPoolSeen(pool: string): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('duel_pool_seen', { p_pool: pool })
    return !error
  }, false)
}

/**
 * Une partie de mon historique classé : une table en direct (ma place, mes
 * adversaires), un duel en différé, ou une grille qui attend son adversaire.
 * `at` en secondes depuis l'époque ; l'Elo n'est montré qu'en rang.
 */
export type RankedGame =
  | { kind: 'live'; id: string; at: number; place: number; players: number; before: number; after: number; opponents: { player: string; name: string; avatar: AvatarChoice; place: number }[] }
  | ({ kind: 'pool'; id: string } & PoolDuel)
  /** `playing`: someone took the seat against this grid minutes ago and is on it now (0152). */
  | { kind: 'waiting'; id: string; at: number; score: number; playing: boolean }

function parseRankedGame(value: unknown): RankedGame | null {
  const row = (value ?? {}) as Record<string, unknown>
  const id = text(row.id)
  const at = Number(row.at) || 0
  if (row.kind === 'live') {
    return {
      kind: 'live',
      id,
      at,
      place: Number(row.place) || 0,
      players: Number(row.players) || 0,
      before: Number(row.before) || 0,
      after: Number(row.after) || 0,
      opponents: ((row.opponents ?? []) as Record<string, unknown>[]).map((one) => ({ player: text(one.player), name: text(one.name), avatar: parseAvatar(one.avatar), place: Number(one.place) || 0 })),
    }
  }
  if (row.kind === 'pool') {
    return {
      kind: 'pool',
      id,
      at,
      player: text(row.player),
      name: text(row.name),
      avatar: parseAvatar(row.avatar),
      mine: Number(row.mine) || 0,
      theirs: Number(row.theirs) || 0,
      before: Number(row.before) || 0,
      after: Number(row.after) || 0,
      words: ((row.words ?? []) as unknown[]).map(challengeWord),
      powers: powersOf(row.powers),
    }
  }
  if (row.kind === 'waiting') return { kind: 'waiting', id, at, score: Number(row.score) || 0, playing: row.playing === true }
  return null
}

/** Mes dernières parties classées, en direct et en différé ; null sans serveur. */
export function fetchRankedHistory(limit = 30): Promise<RankedGame[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_ranked_history', { p_limit: limit })
    if (error) return null
    return ((data ?? []) as unknown[]).map(parseRankedGame).filter((game): game is RankedGame => game !== null)
  }, null)
}

export interface DuelLadderRow extends DuelRatingInfo {
  player: string
  name: string
  avatar: AvatarChoice
}

export function fetchDuelLadder(limit = 50): Promise<{ rows: DuelLadderRow[]; me: DuelRatingInfo | null } | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_ladder', { p_limit: limit })
    if (error || !data) return null
    const row = data as { rows?: Record<string, unknown>[]; me?: unknown }
    return {
      rows: (row.rows ?? []).map((one) => ({
        ...parseRatingInfo(one),
        player: String(one.player ?? ''),
        name: String(one.name ?? ''),
        avatar: parseAvatar(one.avatar),
      })),
      me: row.me ? parseRatingInfo(row.me) : null,
    }
  }, null)
}

/** Le rang de duel classé des noms qu'un classement montre : seuls les joueurs placés y sont. */
export function fetchDuelBadges(names: readonly string[]): Promise<ReadonlyMap<string, DuelRatingInfo> | null> {
  return openGuard(async () => {
    const { data, error } = await supabase!.rpc('duel_badges', { p_names: names.slice(0, 120) })
    if (error || !data || typeof data !== 'object') return null
    return new Map(Object.entries(data as Record<string, unknown>).map(([name, row]) => [name, parseRatingInfo(row)]))
  }, null)
}

/** Une vue du classement du duel : le haut, les Maîtres, une ligue, ou ma place. */
export type DuelLadderView = 'top' | 'master' | 'diamond' | 'platinum' | 'gold' | 'silver' | 'bronze' | 'me'

export function fetchDuelLadderView(view: DuelLadderView, limit = 50): Promise<{ rows: DuelLadderRow[]; me: DuelRatingInfo | null; masters: boolean } | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('duel_ladder_view', { p_view: view, p_limit: limit })
    if (error || !data) return null
    const row = data as { rows?: Record<string, unknown>[]; me?: unknown; masters?: unknown }
    return {
      masters: row.masters !== false,
      rows: (row.rows ?? []).map((one) => ({ ...parseRatingInfo(one), player: String(one.player ?? ''), name: String(one.name ?? ''), avatar: parseAvatar(one.avatar) })),
      me: row.me ? parseRatingInfo(row.me) : null,
    }
  }, null)
}

/** L'identifiant du joueur sur le serveur : c'est sous lui que le duel range sa place. */
export function fetchPlayerId(): Promise<string | null> {
  return guard(async () => (await connect())?.userId ?? null, null)
}

/**
 * Tells the server a store purchase happened (`record_purchase`, 0063), then
 * has `premium-verify` check its token with Google. The purchase stays valid
 * if either step fails: the store is the authority, this is only the copy
 * another device finds through `fetchMyPremium`.
 */
export function recordPurchase(product: string, token: string, orderId: string): Promise<boolean> {
  return guard(async () => {
    const { error } = await supabase!.rpc('record_purchase', { p_product: product, p_token: token, p_order_id: orderId })
    if (error) return false
    const session = (await supabase!.auth.getSession()).data.session
    const base = projectUrl
    if (session && base) {
      await fetch(`${base}/functions/v1/premium-verify`, {
        method: 'POST',
        headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ product, token }),
      }).catch(() => {})
    }
    return true
  }, false)
}

/**
 * Where this account's Premium comes from (`my_premium_origin`, 0091): a
 * purchase, a super moderator's gift, or nothing; undefined when the server
 * does not answer, so that a gift is never taken back offline.
 */
export function fetchPremiumOrigin(): Promise<PlusOrigin | undefined> {
  return guard(async (): Promise<PlusOrigin | undefined> => {
    if (!(await connect())) return undefined
    const { data, error } = await supabase!.rpc('my_premium_origin')
    if (error) return undefined
    return data === 'purchase' || data === 'grant' ? data : null
  }, undefined)
}

/** Whether this account bought Premium on some device (a refused purchase does not count). */
export function fetchMyPremium(): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('my_premium')
    return !error && data === true
  }, false)
}

/** Whether this account is soft-banned from the boards (0160); false when the server is silent or older. */
export function fetchBoardBan(): Promise<boolean> {
  return guard(async () => {
    if (!(await connect())) return false
    const { data, error } = await supabase!.rpc('my_board_ban')
    return !error && data === true
  }, false)
}

/**
 * Whether the web page's merchant is configured and can take an order: the
 * Edge function holds the keys, so only it knows. Asked before the Premium
 * sheet offers its price, as `billingSupported` answers on the phone.
 */
export function webCheckoutReady(): Promise<boolean> {
  return guard(async () => {
    const session = (await supabase!.auth.getSession()).data.session
    const base = projectUrl
    if (!session || !base) return false
    const response = await fetch(`${base}/functions/v1/premium-checkout`, {
      headers: { authorization: `Bearer ${session.access_token}` },
    })
    if (!response.ok) return false
    return (await response.json()).ready === true
  }, false)
}

/**
 * Opens a checkout at the merchant for this account and hands back the page to
 * send the player to. The account rides in the order's custom data, which is
 * how `premium-webhook` knows whom to credit (0069). Null without a session or
 * an answer: a purchase nobody could be credited for is worse than none.
 */
export function openWebCheckout(product: string): Promise<string | null> {
  return guard(async () => {
    const session = (await supabase!.auth.getSession()).data.session
    const base = projectUrl
    if (!session || !base) return null
    const response = await fetch(`${base}/functions/v1/premium-checkout`, {
      method: 'POST',
      headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ product }),
    })
    if (!response.ok) return null
    const { url } = await response.json()
    return typeof url === 'string' && url.startsWith('https://') ? url : null
  }, null)
}

// --------------------------------------------------------- défi du moment --
// Les tables du défi portent leur langue dans une colonne : ni mots ni
// catégories n'y sont préfixés, contrairement au reste de ce fichier.

export type WeeklyStart = { attemptId: string; n: number } | 'refused' | 'unreachable'

/**
 * Enregistre une tentative au lancement : le serveur fait foi du compte. `refused`
 * dit un quota atteint ou une fenêtre périmée, `unreachable` qu'il faut se
 * rabattre sur le compteur local (`src/state/weekly.ts`).
 */
export function weeklyStart(weekId: string, lang: string, day: string, quota: number): Promise<WeeklyStart> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('weekly_start', { p_week_id: weekId, p_lang: lang, p_day: day, p_quota: quota })
    if (error) return 'unreachable'
    const row = (data as { attempt_id: string; n: number }[] | null)?.[0]
    return row ? { attemptId: row.attempt_id, n: Number(row.n) } : 'refused'
  }, 'unreachable' as WeeklyStart)
}

/** Rend la partie d'une tentative : sa valeur, ses mots et sa plus longue série. */
export function weeklyFinish(attemptId: string, run: Run, metric: WeeklyMetric): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('weekly_finish', {
      p_attempt: attemptId,
      p_value: weeklyValue(run, metric),
      p_words: challengeWordsOf(run),
      p_metric: metric,
      p_combo: run.bestCombo,
      // Seul le spécialiste se nomme (0134) : un serveur sans `p_mode` refuserait sinon chaque résultat.
      ...(run.mode === 'specialist' ? { p_mode: run.mode } : {}),
    })
    return !error && data === true
  }, false)
}

export interface WeeklyBoardRow {
  rank: number
  playerId: string
  name: string
  avatar: AvatarChoice
  value: number
  attempts: number
  me: boolean
}

export function fetchWeeklyBoard(weekId: string, lang: string, limit = 50): Promise<WeeklyBoardRow[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('weekly_board', { p_week_id: weekId, p_lang: lang, p_lim: limit })
    if (error) return null
    return ((data as Record<string, unknown>[]) ?? []).map((row) => ({
      rank: Number(row.rank),
      playerId: row.player_id as string,
      name: row.display_name as string,
      avatar: parseAvatar(row.avatar),
      value: Number(row.value),
      attempts: Number(row.attempts),
      me: row.me === true,
    }))
  }, null)
}

export interface WeeklyWinnerRow {
  /** Le dimanche d'ouverture de la semaine close. */
  weekId: string
  name: string
  avatar: AvatarChoice
  /** La métrique de cette semaine-là : les points et les secondes ne se mêlent pas. */
  metric: WeeklyMetric
  value: number
}

/** Le gagnant de chaque défi passé, la semaine la plus récente d'abord ; null sans serveur. */
export function fetchWeeklyWinners(lang: string, limit = 50): Promise<WeeklyWinnerRow[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('weekly_winners', { p_lang: lang, p_lim: limit })
    if (error) return null
    return ((data as Record<string, unknown>[]) ?? []).map((row) => ({
      weekId: row.week_id as string,
      name: row.display_name as string,
      avatar: parseAvatar(row.avatar),
      metric: parseMetric(row.metric),
      value: Number(row.value) || 0,
    }))
  }, null)
}

export interface WeeklyRecapAttempt {
  n: number
  day: string
  value: number | null
  metric: WeeklyMetric
  finished: boolean
}

export interface WeeklyRecap {
  attempts: WeeklyRecapAttempt[]
  best: number | null
  /** Mon rang final, null sans tentative terminée. */
  rank: number | null
  players: number
  /** Mon rang à la fin de chaque jour de Paris où j'ai joué, dans l'ordre. */
  ranks: WeeklyRecapRank[]
}

export interface WeeklyRecapRank {
  day: string
  rank: number
  players: number
}

export function fetchWeeklyRecap(weekId: string, lang: string): Promise<WeeklyRecap | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('weekly_recap', { p_week_id: weekId, p_lang: lang })
    if (error || !data) return null
    const row = data as Record<string, unknown>
    return {
      attempts: ((row.attempts as Record<string, unknown>[]) ?? []).map((attempt) => ({
        n: Number(attempt.n),
        day: attempt.day as string,
        value: attempt.value === null || attempt.value === undefined ? null : Number(attempt.value),
        metric: parseMetric(attempt.metric),
        finished: attempt.finished === true,
      })),
      best: row.best === null || row.best === undefined ? null : Number(row.best),
      rank: row.rank === null || row.rank === undefined ? null : Number(row.rank),
      players: Number(row.players) || 0,
      ranks: ((row.ranks as Record<string, unknown>[] | null) ?? []).map((entry) => ({
        day: entry.day as string,
        rank: Number(entry.rank) || 1,
        players: Number(entry.players) || 1,
      })),
    }
  }, null)
}

/** La dernière semaine close où j'ai rendu une partie, pour décider d'un récap. */
export function fetchWeeklyLastPlayed(lang: string): Promise<string | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('weekly_last_played', { p_lang: lang })
    return error ? null : ((data as string | null) ?? null)
  }, null)
}

/** Une ligne de mesures par joueur : de quoi attribuer les trophées sans lire un mot. */
export function fetchWeeklyMeasures(weekId: string, lang: string): Promise<WeeklyMeasures[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('weekly_measures', { p_week_id: weekId, p_lang: lang })
    if (error) return null
    const maybe = (value: unknown) => (value === null || value === undefined ? null : Number(value))
    return ((data as Record<string, unknown>[]) ?? []).map((row) => ({
      playerId: row.player_id as string,
      reachedAt: Date.parse(row.reached_at as string) || 0,
      attempts: Number(row.attempts) || 0,
      climb: Number(row.climb) || 0,
      bestCombo: Number(row.best_combo) || 0,
      original: Number(row.original) || 0,
      sheep: Number(row.sheep) || 0,
      rarestTier: Number(row.rarest_tier) || 0,
      rarestPoints: Number(row.rarest_points) || 0,
      rarestWord: (row.rarest_word as string | null) ?? null,
      fastest: maybe(row.fastest),
      fastestWord: (row.fastest_word as string | null) ?? null,
      longest: Number(row.longest) || 0,
      longestWord: (row.longest_word as string | null) ?? null,
    }))
  }, null)
}

/** Un emoji nul reprend la réaction ; faux si le joueur n'a pas joué la semaine. */
export function reactInWeekly(weekId: string, lang: string, target: string, emoji: ReactionEmoji | null): Promise<boolean> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('react_in_weekly', {
      p_week_id: weekId,
      p_lang: lang,
      p_target: target,
      p_emoji: emoji,
    })
    return !error && data === true
  }, false)
}

export interface WeeklyReactionCount {
  target: string
  emoji: ReactionEmoji
  count: number
  mine: boolean
}

export function fetchWeeklyReactionCounts(weekId: string, lang: string): Promise<WeeklyReactionCount[] | null> {
  return guard(async () => {
    const { data, error } = await supabase!.rpc('weekly_reaction_counts', { p_week_id: weekId, p_lang: lang })
    if (error) return null
    return ((data as Record<string, unknown>[]) ?? []).map((row) => ({
      target: row.target as string,
      emoji: row.emoji as ReactionEmoji,
      count: Number(row.n) || 0,
      mine: row.mine === true,
    }))
  }, null)
}
