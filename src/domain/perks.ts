import { premiereCategoryIds } from './catalogue'
import type { Profile } from './progression'
import { hasPower, promptKey, type Judge, type Prompt, type Run, type SettledPrompt } from './run'
import { compactWord } from './text'
import { DEFAULT_TUNING, TUNING } from './tuning'

/** Bans a player holds without Premium at most, each one a « filter » level bonus; none to begin with. */
export const FREE_BANS_MAX = DEFAULT_TUNING['bans.freeMax']

/** Where Premium is sold, the bonuses stop short of the third: Premium's six are the way past two. */
export const FREE_BANS_WHERE_SOLD = 2

/** Bans Premium holds. */
export const PLUS_BANS = DEFAULT_TUNING['bans.plus']

/** Playable categories a ban never goes under: a run of five still has one to spare. */
export const MIN_PLAYABLE_CATEGORIES = DEFAULT_TUNING['bans.minPlayable']

/** Hidden answers uncovered per day: the base, then what bonuses add, then as many ads as the player will watch. */
export const BASE_REVEALS = DEFAULT_TUNING['reveals.base']
export const REVEAL_BONUS_MAX = DEFAULT_TUNING['reveals.bonusMax']
/** What each ad pays: three reveals at a time, with no cap on the day's ads. */
export const REVEALS_PER_AD = DEFAULT_TUNING['reveals.perAd']

/** What Premium gave beyond the free limits, as the Premium page counts it. */
export type PlusStat = 'reveals' | 'attempts' | 'filterRuns' | 'premiereRuns' | 'adsSkipped'

export const PLUS_STATS: readonly PlusStat[] = ['reveals', 'attempts', 'filterRuns', 'premiereRuns', 'adsSkipped']

export function plusStat(profile: Profile, stat: PlusStat): number {
  return profile.plusStats[stat] ?? 0
}

function bumped(profile: Profile, ...stats: PlusStat[]): Profile {
  const plusStats: Record<string, number> = { ...profile.plusStats }
  for (const stat of stats) plusStats[stat] = (plusStats[stat] ?? 0) + 1
  return { ...profile, plusStats }
}

/** One ad a free player would have watched, and a Premium member did not. */
export function countPlusAdSkipped(profile: Profile): Profile {
  return isPlus(profile) ? bumped(profile, 'adsSkipped') : profile
}

/**
 * A reveal a Premium member took: counted when it goes beyond what the free
 * day allows, and the first of every `REVEALS_PER_AD` beyond it skips the ad
 * that would have paid for them. Free players spend theirs with `spendReveal`.
 */
export function countPlusReveal(profile: Profile, day: string): Profile {
  if (!isPlus(profile)) return profile
  const today = revealsOn(profile, day)
  const used = today.revealsUsed + 1
  const free = TUNING['reveals.base'] + Math.min(TUNING['reveals.bonusMax'], profile.bonuses.filter((id) => id === 'reveal').length)
  const beyond = used - free
  const next = { ...today, revealsUsed: used }
  if (beyond <= 0) return next
  return bumped(next, 'reveals', ...((beyond - 1) % Math.max(1, TUNING['reveals.perAd']) === 0 ? (['adsSkipped'] as const) : []))
}

/** What a finished run shows of Premium: filters past the free maximum, and an avant-première dealt. */
export interface PlusRunInfo {
  filtersActive: number
  premiereDealt: boolean
}

export function countPlusRun(profile: Profile, info: PlusRunInfo): Profile {
  if (!isPlus(profile)) return profile
  const stats: PlusStat[] = []
  if (info.filtersActive > FREE_BANS_WHERE_SOLD) stats.push('filterRuns')
  if (info.premiereDealt) stats.push('premiereRuns')
  return stats.length === 0 ? profile : bumped(profile, ...stats)
}

/** Weekly attempt number `n` (1-based) played: past the free one it is Premium's, and the second spares the ad. */
export function countPlusAttempt(profile: Profile, n: number): Profile {
  if (!isPlus(profile) || n <= TUNING['weekly.freeAttempts']) return profile
  return bumped(profile, 'attempts', ...(n === TUNING['weekly.freeAttempts'] + 1 ? (['adsSkipped'] as const) : []))
}

/** Runs before the game first asks for the player's opinion, then between two asks. */
export const FEEDBACK_FIRST_RUNS = DEFAULT_TUNING['asks.feedbackFirst']
export const FEEDBACK_EVERY_RUNS = DEFAULT_TUNING['asks.feedbackEvery']

export function isPlus(profile: Profile): boolean {
  return profile.plusSince > 0 || profile.plusGranted || profile.plusOffered > 0
}

/**
 * Ouvre Premium à un compte sans achat, ou le lui retire : le super modérateur
 * que la table des fonctionnalités sert porte les avantages tant que la ligne
 * `premiumGrant` est ouverte, et les rend en la fermant. Un achat déjà fait, lui,
 * ne se reprend pas.
 */
export function grantPlus(profile: Profile, granted: boolean): Profile {
  return profile.plusGranted === granted ? profile : { ...profile, plusGranted: granted }
}

/** D'où le serveur dit que vient le Premium du compte (`my_premium_origin`, 0091). */
export type PlusOrigin = 'purchase' | 'grant' | null

/**
 * Le Premium offert par un super modérateur suit le serveur : il s'ouvre quand
 * le compte en a un, se referme quand il ne l'a plus — sans jamais toucher à
 * `plusSince`, la trace d'un achat ou d'une victoire. Un achat l'emporte sur le
 * cadeau, et le cadeau, devenu inutile, s'efface.
 */
export function adoptOfferedPlus(profile: Profile, origin: PlusOrigin, now: number): Profile {
  if (origin === 'grant') return profile.plusOffered > 0 ? profile : { ...profile, plusOffered: now }
  return profile.plusOffered === 0 ? profile : { ...profile, plusOffered: 0 }
}

/** Premium costs nothing for now: joining is a date written down. */
export function joinPlus(profile: Profile, now: number): Profile {
  return isPlus(profile) ? profile : { ...profile, plusSince: now }
}

/** The home screen thanks a new Premium member once, and asks what they think of the game. */
export function plusThanksDue(profile: Profile): boolean {
  return profile.plusSince > 0 && profile.plusThanked === 0
}

export function markPlusThanked(profile: Profile): Profile {
  return profile.plusThanked > 0 ? profile : { ...profile, plusThanked: 1 }
}

/** Bans the player's bonuses allow, Premium aside. */
export function freeBans(profile: Profile): number {
  return Math.min(TUNING['bans.freeMax'], profile.bonuses.filter((id) => id === 'filter').length)
}

/** Bans anyone can hold: Premium's, or the bonuses'. */
export function bansAllowed(profile: Profile): number {
  return isPlus(profile) ? TUNING['bans.plus'] : freeBans(profile)
}

/** Filtering exists once a ban is possible: a bonus taken, or Premium. */
export function banUnlocked(profile: Profile): boolean {
  return bansAllowed(profile) > 0
}

/**
 * What a ban asks for: `ok` bans at once, `plus` the bans the bonuses give
 * all laid (Premium holds more), `max` Premium's all laid, `floor` would
 * leave fewer than six categories in play, `locked` filtering not earned.
 */
export type BanVerdict = 'ok' | 'plus' | 'max' | 'floor' | 'locked'

export function banVerdict(profile: Profile, ownedIds: readonly string[], categoryId: string): BanVerdict {
  if (!banUnlocked(profile) || !ownedIds.includes(categoryId)) return 'locked'
  const banned = bannedOf(profile, ownedIds)
  if (banned.includes(categoryId)) return 'ok'
  if (ownedIds.length - banned.length - 1 < TUNING['bans.minPlayable']) return 'floor'
  if (banned.length >= bansAllowed(profile)) return isPlus(profile) ? 'max' : 'plus'
  return 'ok'
}

export function ban(profile: Profile, ownedIds: readonly string[], categoryId: string): Profile {
  if (banVerdict(profile, ownedIds, categoryId) !== 'ok' || profile.banned.includes(categoryId)) return profile
  return { ...profile, banned: [...profile.banned, categoryId] }
}

export function unban(profile: Profile, categoryId: string): Profile {
  return profile.banned.includes(categoryId)
    ? { ...profile, banned: profile.banned.filter((id) => id !== categoryId) }
    : profile
}

/**
 * The bans that still hold: on owned categories, within what the bonuses or
 * Premium allow — the latest ones give way first.
 */
export function bannedOf(profile: Profile, ownedIds: readonly string[]): string[] {
  const held = profile.banned.filter((id) => ownedIds.includes(id))
  return held.slice(0, Math.max(0, Math.min(bansAllowed(profile), ownedIds.length - MIN_PLAYABLE_CATEGORIES)))
}

/**
 * The categories a solo run deals from. A challenge ignores bans: every
 * player must draw from the same categories.
 */
export function playableCategoryIds(profile: Profile, ownedIds: readonly string[]): string[] {
  const banned = new Set(bannedOf(profile, ownedIds))
  return ownedIds.filter((id) => !banned.has(id))
}

/** The ban is there to be learnt: a dot on the categories until the player has read what it does. */
export function banNews(profile: Profile): boolean {
  return banUnlocked(profile) && profile.banIntroSeen === 0
}

export function markBanIntroSeen(profile: Profile): Profile {
  return profile.banIntroSeen > 0 ? profile : { ...profile, banIntroSeen: 1 }
}

/** The profile's reveal count, restarted if it was kept for another day. */
function revealsOn(profile: Profile, day: string): Profile {
  return profile.revealDay === day ? profile : { ...profile, revealDay: day, revealsUsed: 0, revealAds: 0 }
}

/** Reveals the day allows: the base, the reveal bonuses, what the ads paid. Premium has no count. */
export function revealsAllowed(profile: Profile, day: string): number {
  const bonus = Math.min(TUNING['reveals.bonusMax'], profile.bonuses.filter((id) => id === 'reveal').length)
  return TUNING['reveals.base'] + bonus + TUNING['reveals.perAd'] * revealsOn(profile, day).revealAds
}

/** Reveals a proposed word paid that the player has not spent yet. Premium has no use for them. */
export function bankedReveals(profile: Profile): number {
  return Math.max(0, profile.revealGifts.length - profile.revealGiftsUsed)
}

/** The day's reveals still to spend, without the banked ones. */
function dailyRevealsLeft(profile: Profile, day: string): number {
  return Math.max(0, revealsAllowed(profile, day) - revealsOn(profile, day).revealsUsed)
}

/**
 * Hidden answers still to uncover on `day` (Paris, `YYYY-MM-DD`): the day's
 * share plus the banked ones; infinite for Premium.
 */
export function revealsLeft(profile: Profile, day: string): number {
  if (isPlus(profile)) return Infinity
  return dailyRevealsLeft(profile, day) + bankedReveals(profile)
}

/** The day's reveals go first, so a banked one is only ever spent when the day has none left. */
export function spendReveal(profile: Profile, day: string): Profile {
  if (revealsLeft(profile, day) <= 0 || isPlus(profile)) return profile
  const today = revealsOn(profile, day)
  if (dailyRevealsLeft(profile, day) > 0) return { ...today, revealsUsed: today.revealsUsed + 1 }
  return { ...today, revealGiftsUsed: today.revealGiftsUsed + 1 }
}

/**
 * One banked reveal per word the moderators let in, once per submission id.
 * Premium takes nothing: its reveals are already unlimited, and an id left
 * unrecorded costs nothing since Premium is never lost.
 */
export function creditRevealGifts(profile: Profile, submissionIds: readonly string[]): Profile {
  if (isPlus(profile)) return profile
  const fresh = [...new Set(submissionIds)].filter((id) => !profile.revealGifts.includes(id))
  return fresh.length === 0 ? profile : { ...profile, revealGifts: [...profile.revealGifts, ...fresh] }
}

/** Rewarded ads that can still pay a reveal today: no end to them, none for Premium, who needs none. */
export function revealAdsLeft(profile: Profile): number {
  return isPlus(profile) ? 0 : Infinity
}

/** `REVEALS_PER_AD` more reveals for a watched ad. */
export function grantRevealAd(profile: Profile, day: string): Profile {
  if (revealAdsLeft(profile) <= 0) return profile
  const today = revealsOn(profile, day)
  return { ...today, revealAds: today.revealAds + 1 }
}

/** What a screen shows of the day's reveals: `left` of `allowed`, the ads still to watch, or no count for Premium. */
export interface RevealBudget {
  left: number
  allowed: number
  adsLeft: number
  unlimited: boolean
}

/**
 * `open`: the version gives every reveal away — a host where neither the ad
 * nor Premium can pay for more (`Host.unlimitedReveals`).
 */
export function revealBudget(profile: Profile, day: string, open = false): RevealBudget {
  return {
    left: revealsLeft(profile, day),
    // A banked reveal can lift `left` above the day's share: the chip never reads « 7 / 5 ».
    allowed: Math.max(revealsAllowed(profile, day), revealsLeft(profile, day)),
    adsLeft: revealAdsLeft(profile),
    unlimited: open || isPlus(profile),
  }
}

/** A prompt the run left empty, and the word it could have taken. */
export interface HiddenAnswer {
  prompt: Prompt
  display: string
}

/**
 * The prompts the player skipped, each with the word the game still had — what
 * the summary hides under a bar. A pair skipped twice is shown once; a pair
 * with nothing left is left out. Professeur (`rare`) hands over uncommon words
 * instead of the crowd's favourite.
 */
export function hiddenAnswers(run: Run, judge: Judge): HiddenAnswer[] {
  return hiddenAnswersOf(run.settled, run.used, judge, hasPower(run, 'professor'))
}

/** `common` only stands in for a judge without `suggest`: after it, it would bring back the word `suggest` kept quiet. */
export function proposedWord(judge: Judge, prompt: Prompt, used: readonly string[], rare = false): string | null {
  if (judge.suggest) return judge.suggest(prompt.categoryId, prompt.letter, used, rare)
  return judge.common?.(prompt.categoryId, prompt.letter, used) ?? null
}

/** The same, from what a run left behind: its settled prompts and the keys it played. */
export function hiddenAnswersOf(
  settled: readonly SettledPrompt[],
  used: readonly string[],
  judge: Judge,
  rare = false,
): HiddenAnswer[] {
  const seen = new Set<string>()
  const answers: HiddenAnswer[] = []
  for (const { prompt, passed } of settled) {
    const key = promptKey(prompt)
    if (!passed || seen.has(key)) continue
    seen.add(key)
    const display = proposedWord(judge, prompt, used, rare)
    if (display) answers.push({ prompt, display })
  }
  return answers
}

/** A hidden answer already paid for, in the run played at `at` (`RunRecord.at`). */
export interface UncoveredAnswer {
  at: number
  /** `promptKey` of the pair it answered. */
  prompt: string
  display: string
}

/** What a device remembers of them: the oldest go first. */
export const UNCOVERED_MEMORY = 300

/**
 * A reveal is paid once: the history reads a past run with today's dictionaries
 * and crowd, which may even suggest another word, so the word itself is kept.
 */
export function rememberUncovered(kept: readonly UncoveredAnswer[], at: number, answer: HiddenAnswer): UncoveredAnswer[] {
  const prompt = promptKey(answer.prompt)
  const others = kept.filter((entry) => entry.at !== at || entry.prompt !== prompt)
  return [...others, { at, prompt, display: answer.display }].slice(-UNCOVERED_MEMORY)
}

/** The words already uncovered in one run, by `promptKey`. */
export function uncoveredIn(kept: readonly UncoveredAnswer[], at: number | null): ReadonlyMap<string, string> {
  return new Map(kept.flatMap((entry) => (entry.at === at ? [[entry.prompt, entry.display] as const] : [])))
}

/** Les mots du Professeur qu'un profil garde en tête d'une partie à l'autre. */
export const PROFESSOR_MEMORY = 40

/**
 * Ce qu'une partie finie retient du Professeur : les mots qu'il vient de
 * proposer restent en mémoire pour la prochaine fois, et ceux que le joueur a
 * réellement repris en sortent — leur première écriture a porté son effet.
 */
export function learnFromProfessor(profile: Profile, run: Run, judge: Judge): Profile {
  const played = new Set(run.found.filter((word) => word.taught).map((word) => compactWord(word.word)))
  const proposed = hasPower(run, 'professor')
    ? hiddenAnswers(run, judge).map((answer) => compactWord(answer.display))
    : []
  if (played.size === 0 && proposed.length === 0) return profile
  const kept = profile.professorWords.filter((word) => !played.has(word))
  const remembered = [...new Set([...kept, ...proposed.filter((word) => !played.has(word))])]
  return {
    ...profile,
    professorWords: remembered.slice(-PROFESSOR_MEMORY),
    professorWordsPlayed: profile.professorWordsPlayed + played.size,
  }
}

/** Whether the next return home asks for the player's opinion: after ten runs, then every thirty. */
export function feedbackDue(profile: Profile): boolean {
  if (profile.feedbackAskedAt === 0) return profile.runs >= TUNING['asks.feedbackFirst']
  return profile.runs - profile.feedbackAskedAt >= TUNING['asks.feedbackEvery']
}

export function markFeedbackAsked(profile: Profile): Profile {
  return profile.feedbackAskedAt === profile.runs ? profile : { ...profile, feedbackAskedAt: profile.runs }
}

/**
 * Les avant-premières qu'un envoi vient de livrer : celles du catalogue que la
 * langue courante sait jouer, et que la pop-up n'a pas encore annoncées. Une
 * catégorie nouvelle les fait toutes repasser, une fois.
 */
export function premiereNews(seen: readonly string[], available: readonly string[]): string[] {
  const premieres = new Set(premiereCategoryIds())
  return available.filter((id) => premieres.has(id) && !seen.includes(id))
}

/**
 * Le prix d'un défi hebdomadaire : finir premier de la semaine offre Premium à
 * qui ne l'a pas. Le rang ne vient que du serveur (`recap.rank`), et le drapeau
 * d'appareil empêche la pop-up de revenir — le Premium, lui, reste au profil,
 * donc le prix ne se donne jamais deux fois.
 */
export function weeklyWinPrizeDue(profile: Profile, rank: number | null, given: boolean): boolean {
  return rank === 1 && !given && !isPlus(profile)
}
