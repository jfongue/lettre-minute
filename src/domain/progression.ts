import { DEFAULT_TUNING, TUNING } from './tuning'
/** A run of 300 points is worth 300 XP — the first levels go by in a few runs. */
export const XP_PER_POINT = DEFAULT_TUNING['xp.perPoint']
/** Paid once a word the player proposed enters the dictionary. */
export const SUBMISSION_REWARD_XP = 150

/** What the first level up costs: half a decent run, so a newcomer levels up on their first try. */
export const FIRST_LEVEL_XP = 150

/**
 * Cumulative XP needed to reach a level. The first costs `FIRST_LEVEL_XP`,
 * then each one 50 more than the last, from 300: level 10 comes within a
 * couple of dozen modest runs.
 */
export function xpForLevel(level: number): number {
  const steps = Math.max(0, level - 1)
  if (steps === 0) return 0
  return 25 * steps * steps + 225 * steps - (250 - FIRST_LEVEL_XP)
}

/** Beating one's record under this score pays `RECORD_BONUS_XP` on top: past it, the runs pay enough. */
export const RECORD_BONUS_BELOW = DEFAULT_TUNING['xp.recordBonusBelow']
export const RECORD_BONUS_XP = DEFAULT_TUNING['xp.recordBonus']

/** The bonus a run's score earns by beating the player's record, for a player still scoring low. */
export function recordBonus(profile: Profile, score: number): number {
  return profile.bestScore > 0 && score > profile.bestScore && score < TUNING['xp.recordBonusBelow'] ? TUNING['xp.recordBonus'] : 0
}

export function levelFor(xp: number): number {
  let level = 1
  while (xp >= xpForLevel(level + 1)) level++
  return level
}

export interface LevelProgress {
  level: number
  /** XP earned inside the current level, and what the next one costs. */
  into: number
  span: number
  ratio: number
}

export function levelProgress(xp: number): LevelProgress {
  const level = levelFor(xp)
  const floor = xpForLevel(level)
  const span = xpForLevel(level + 1) - floor
  const into = xp - floor
  return { level, into, span, ratio: span > 0 ? into / span : 1 }
}

/**
 * Past this level, an account still called « Anonyme » stands on the boards
 * under that name: it must choose one before its next run.
 */
export const NAME_REQUIRED_LEVEL = 5

/** True when an account without a name of its own has played enough that its next run waits for one. */
export function nameRequired(xp: number, needsName: boolean): boolean {
  return needsName && levelFor(xp) >= NAME_REQUIRED_LEVEL
}

export interface Profile {
  xp: number
  runs: number
  bestScore: number
  wordsFound: number
  bestCombo: number
  /**
   * Words this player got into the dictionary, counted from their accepted
   * proposals. The server alone decides an acceptance, so the count is mirrored
   * from `my_submissions` whenever it is read; the profile keeps it so the
   * avatar unlocks it feeds still hold offline.
   */
  wordsAdded: number
  /** Normalized word → times answered, all runs. Feeds the rarity decay. */
  usage: Readonly<Record<string, number>>
  /** Categories picked at level ups, on top of the starters. */
  unlocked: readonly string[]
  /**
   * Categories owned without a pick, such as a new wave's gift to a player
   * who had already unlocked everything else — kept apart from `unlocked` so
   * `picksOwed` doesn't count one as a level-up pick spent.
   */
  gifted: readonly string[]
  /** The categories on the table while a pick is owed; empty otherwise. */
  offer: readonly string[]
  /** The previous offer, which the next one avoids repeating. */
  lastOffer: readonly string[]
  /** The prompts the last run dealt, locked for the next one (`promptKey`). */
  lastPrompts: readonly string[]
  /** Powers picked at level ups (`PowerId`), in the order they were made. */
  powers: readonly string[]
  /** The two powers on the table while a power pick is owed; empty otherwise. */
  powerOffer: readonly string[]
  /** The previous power offer, which the next one avoids repeating. */
  lastPowerOffer: readonly string[]
  /** The powers the player takes into a run, at most two. */
  equipped: readonly string[]
  /** `runs` when the game last asked for a rating (`ratingDue`); 0 before it ever did. */
  ratingAskedAt: number
  /** 1 for a player who opened the store page from the pop-up of before 1.15.2: never asked again. */
  ratingDone: number
  /** `runs` when the game last asked for an opinion (`feedbackDue`); 0 before it ever did. */
  feedbackAskedAt: number
  /** Owned categories the player keeps out of their solo runs (`bannedOf`), oldest first. */
  banned: readonly string[]
  /** 1 once the player has read what a ban does; the categories wear a dot until then. */
  banIntroSeen: number
  /** The day (Paris, `YYYY-MM-DD`) `revealsUsed` and `revealAds` count for; they restart with the next one. */
  revealDay: string
  /** Hidden answers uncovered on `revealDay` (`revealsLeft`). */
  revealsUsed: number
  /** Rewarded ads watched on `revealDay` for one more reveal each. */
  revealAds: number
  /** Submission ids that already paid a banked reveal (`creditRevealGifts`): a word pays once, on whichever device saw it first. */
  revealGifts: readonly string[]
  /** Banked reveals spent: `revealGifts.length - revealGiftsUsed` are left (`bankedReveals`). Both merge across devices without losing a gain or a spend. */
  revealGiftsUsed: number
  /** Level bonuses taken (`BonusId`), in the order they were made; a kind repeats up to its cap. */
  bonuses: readonly string[]
  /** How many of `bonuses` were given rather than won at a level (`catchUpPerks`): they never spend a level's reward. */
  bonusGifts: number
  /** The two bonuses on the table while one is owed; empty otherwise. */
  bonusOffer: readonly string[]
  /** The previous bonus offer. */
  lastBonusOffer: readonly string[]
  /** The rules the profile has been caught up to (`PERKS_VERSION`); 0 for a profile older than them. */
  perksVersion: number
  /** When the player went Premium; 0 if they never did. */
  plusSince: number
  /**
   * Premium offert par la table des fonctionnalités (`premiumGrant`) : il tient
   * tant que la ligne est ouverte, et se reprend en la fermant. Sur l'appareil
   * seulement — un achat, lui, se retrouve par `plusSince`.
   */
  plusGranted: boolean
  /**
   * Quand le Premium qu'un super modérateur a offert à ce compte (0091) a été
   * vu sur l'appareil ; 0 sans cadeau. À part de `plusSince`, que la
   * sauvegarde cloud recopie et que rien ne reprend : un cadeau se reprend.
   */
  plusOffered: number
  /** What Premium brought beyond the free limits, by `PlusStat` (`countPlus*`, `src/domain/perks.ts`). */
  plusStats: Readonly<Record<string, number>>
  /** 1 once the home screen has thanked the player for going Premium, and asked their opinion. */
  plusThanked: number
  /**
   * Les exploits qu'une partie seule sait mesurer, et que le serveur ne
   * recompte pas depuis ses lignes : la plus longue forme validée, en lettres,
   * et la plus vive frappe, en dixièmes de lettre par seconde.
   */
  longestWord: number
  bestSpeed: number
  /** Parties menées sans passer une seule question, ni passe ni trou vide. */
  cleanRuns: number
  /** Les pouvoirs qui ont réellement servi, un par un (`PowerId`). */
  powersUsed: readonly string[]
  /** Les catégories où un mot a été trouvé, un jour. */
  playedCategories: readonly string[]
  /** Le plus grand nombre de manches atteint dans un duel à quatre. */
  duelRounds4: number
  /** 1 le jour où le joueur a été premier du classement de la journée. */
  dailyFirst: number
  /** Mots jugés en modération, un verdict à la fois. */
  wordsReviewed: number
  /** Tentatives du défi du moment, que le serveur plafonne à cinq par semaine. */
  weeklyAttempts: number
  /** Défis entre amis dont la partie a été jouée. */
  challengesFinished: number
  /** Le plus de mots de moins de cinq lettres trouvés d'affilée dans une partie. */
  shortStreak: number
  /** Mots trouvés d'affilée sans passer une question, d'une partie à l'autre. */
  noPassStreak: number
  /**
  * Les mots que le Professeur a proposés au bilan et que le joueur n'a pas
  * encore repris (`compactWord`) : le premier qui est écrit se marque d'un
  * effet, puis sort de la mémoire.
  */
  professorWords: readonly string[]
  /** Mots du Professeur repris, un par un : ce que le succès « Élève » compte. */
  professorWordsPlayed: number
  /**
   * La plus haute marche jamais atteinte au duel classé (`leagueReached`) :
   * 0 sans partie classée, 1 Bronze… 5 Diamant, 6 Maître. Gardée ici parce que
   * le serveur ne retient pas qu'un joueur a été Maître, seulement son pic d'Elo.
   */
  peakLeague: number
}

/**
 * Bumped when a rule changes what an existing profile is owed. A new profile
 * starts at it; a stored one without the field reads 0, and is caught up once.
 */
export const PERKS_VERSION = 1

export const NEW_PROFILE: Profile = {
  xp: 0,
  runs: 0,
  bestScore: 0,
  wordsFound: 0,
  bestCombo: 0,
  wordsAdded: 0,
  usage: {},
  unlocked: [],
  gifted: [],
  offer: [],
  lastOffer: [],
  lastPrompts: [],
  powers: [],
  powerOffer: [],
  lastPowerOffer: [],
  equipped: [],
  ratingAskedAt: 0,
  ratingDone: 0,
  feedbackAskedAt: 0,
  banned: [],
  banIntroSeen: 0,
  revealDay: '',
  revealsUsed: 0,
  revealAds: 0,
  revealGifts: [],
  revealGiftsUsed: 0,
  bonuses: [],
  bonusGifts: 0,
  bonusOffer: [],
  lastBonusOffer: [],
  perksVersion: PERKS_VERSION,
  plusSince: 0,
  plusGranted: false,
  plusOffered: 0,
  plusStats: {},
  plusThanked: 0,
  longestWord: 0,
  bestSpeed: 0,
  cleanRuns: 0,
  powersUsed: [],
  playedCategories: [],
  duelRounds4: 0,
  dailyFirst: 0,
  wordsReviewed: 0,
  weeklyAttempts: 0,
  challengesFinished: 0,
  shortStreak: 0,
  noPassStreak: 0,
  professorWords: [],
  professorWordsPlayed: 0,
  peakLeague: 0,
}

export interface RunOutcome {
  score: number
  words: readonly string[]
  bestCombo: number
  /** Every prompt the run dealt, which the next run will not deal again. */
  prompts?: readonly string[]
  /** La plus longue forme validée, en lettres. */
  longest?: number
  /** Dixièmes de lettre par seconde de la frappe la plus vive de la partie. */
  speed?: number
  /** La partie n'a laissé passer aucune question. */
  clean?: boolean
  /** Les pouvoirs qui y ont servi. */
  powers?: readonly string[]
  /** Les catégories où elle a trouvé un mot. */
  categories?: readonly string[]
  /** Le plus de mots courts trouvés d'affilée dans la partie. */
  shortStreak?: number
  /** La partie n'a laissé passer aucune question ; `false` remet la suite à zéro. */
  noPass?: boolean
}

/**
 * How many times a word was counted, read as an own property only: « constructor »
 * is a Spanish job, and `{}['constructor']` is Object itself — the score turned NaN.
 * A count already corrupted in a saved profile reads as zero.
 */
export function countOf(counts: Readonly<Record<string, number>>, word: string): number {
  const value = Object.hasOwn(counts, word) ? counts[word] : 0
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

export function applyRun(profile: Profile, outcome: RunOutcome): Profile {
  const usage = { ...profile.usage }
  for (const word of outcome.words) usage[word] = countOf(usage, word) + 1
  const union = (kept: readonly string[], found?: readonly string[]) => [...new Set([...kept, ...(found ?? [])])]

  return {
    ...profile,
    xp: profile.xp + Math.round(outcome.score * TUNING['xp.perPoint']) + recordBonus(profile, outcome.score),
    runs: profile.runs + 1,
    bestScore: Math.max(profile.bestScore, outcome.score),
    wordsFound: profile.wordsFound + outcome.words.length,
    bestCombo: Math.max(profile.bestCombo, outcome.bestCombo),
    longestWord: Math.max(profile.longestWord, outcome.longest ?? 0),
    bestSpeed: Math.max(profile.bestSpeed, outcome.speed ?? 0),
    cleanRuns: profile.cleanRuns + (outcome.clean ? 1 : 0),
  shortStreak: Math.max(profile.shortStreak, outcome.shortStreak ?? 0),
  // Une partie qui passe une question remet la suite à zéro ; celle qui n'en
  // passe aucune ajoute ses mots à celle des parties d'avant.
  noPassStreak:
    outcome.noPass === false
      ? 0
      : profile.noPassStreak + (outcome.noPass === true ? outcome.words.length : 0),
    powersUsed: union(profile.powersUsed, outcome.powers),
    playedCategories: union(profile.playedCategories, outcome.categories),
    usage,
    lastPrompts: outcome.prompts ?? profile.lastPrompts,
  }
}

/**
 * Un duel en ligne fini : son XP seul (`duelReward`). Ni partie, ni record, ni
 * mot compté — le duel ne se joue pas au score. Un niveau franchi ici n'offre
 * rien sur le moment : son offre attend le bilan de la partie seule suivante,
 * qui montre `offer` dès qu'il n'est pas vide.
 */
export function applyDuel(profile: Profile, xp: number): Profile {
  return xp > 0 ? { ...profile, xp: profile.xp + Math.round(xp) } : profile
}

export function rewardSubmission(profile: Profile): Profile {
  return { ...profile, xp: profile.xp + SUBMISSION_REWARD_XP }
}

/** Les votes qu'un verdict final a suivis (0143) : l'XP que le serveur tenait à réclamer. */
export function rewardModeration(profile: Profile, xp: number): Profile {
  return xp > 0 ? { ...profile, xp: profile.xp + Math.round(xp) } : profile
}

/** Un verdict rendu en modération : le seul compteur qui ne vient pas d'une partie. */
export function settleReview(profile: Profile): Profile {
  return { ...profile, wordsReviewed: profile.wordsReviewed + 1 }
}

/**
 * Une tentative du défi du moment lancée. Le serveur les compte pour de bon et
 * les plafonne (`weekly_start`) ; celui-ci les suit pour la grille d'avatar, où
 * une tentative refusée ne compte pas.
 */
/**
* Ce que le serveur comptait déjà des deux pistes nées en 1.7.16 : le joueur
* qui a lancé son défi du moment ou terminé ses défis entre amis avant elles ne
* repart pas de zéro. La copie ne redescend jamais — un compteur plus haut sur
* l'appareil dit ce qu'il a fait depuis, et les deux ne font que monter.
*/
export function backfillCounters(
profile: Pick<Profile, 'weeklyAttempts' | 'challengesFinished'>,
counters: Partial<Pick<Profile, 'weeklyAttempts' | 'challengesFinished'>>,
): Pick<Profile, 'weeklyAttempts' | 'challengesFinished'> {
return {
weeklyAttempts: Math.max(profile.weeklyAttempts, counters.weeklyAttempts ?? 0),
challengesFinished: Math.max(profile.challengesFinished, counters.challengesFinished ?? 0),
}
}

export function recordWeeklyAttempt(profile: Profile): Profile {
  return { ...profile, weeklyAttempts: profile.weeklyAttempts + 1 }
}

/**
 * Premier du classement du jour : le seul succès que la partie ne peut pas
 * décider seule, sa place venant du serveur une fois la partie arrivée.
 */
export function markDailyFirst(profile: Profile): Profile {
  return profile.dailyFirst === 1 ? profile : { ...profile, dailyFirst: 1 }
}
