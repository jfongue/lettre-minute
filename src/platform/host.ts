import type { AchievementId } from '../domain/achievements'
import type { FeatureId } from '../domain/features'
import type { Locale } from '../i18n'

/** Where the game runs: the versions built from this one code (CLAUDE.md, « Plateformes »). */
export type Platform = 'android' | 'web' | 'crazygames' | 'playgama' | 'y8'

/**
 * What really differs from one version to the next, asked by the shared code
 * of whichever host it runs in (`host`, `src/platform/index.ts`). Like
 * `cloud.ts` and `native.ts`, nothing here ever throws: a host that fails
 * costs its own service, never a run.
 */
/** What a rewarded ad is watched for, as the funnel counts it. */
export type AdPlacement = 'spy' | 'reveal' | 'weekly'

export interface Host {
  /**
   * Closed whatever the feature table says (`enabledFeatures`): what this host
   * cannot carry — a server, an account, a link off its page — or forbids.
   */
  closedFeatures: ReadonlySet<FeatureId>
  /**
   * Opened whatever the table's defaults say: what this host is built around
   * while the phone still tries it out. Never one of `closedFeatures`.
   */
  openedFeatures: ReadonlySet<FeatureId>
  /**
   * Closed to players but open to a super moderator: the developer's tools and
   * the moderation, which this host can carry once its player is signed in to
   * the server. Never what leads off the page or asks for money.
   */
  superModeratorFeatures: ReadonlySet<FeatureId>
  /** The name the host lists the game under, shown in every language; null: the interface's own. */
  title: readonly [string, string] | null
  /** The host's languages, given before the device's (`loadLocale`). */
  languages(): readonly string[]
  /** The language when neither speaks one of the game's; null asks the player first. */
  fallbackLocale: Locale | null
  /** The host keeps the progress itself, wherever its player signs in: no « on this device only » note. */
  keepsProgress: boolean
  /** The host's frame has its own mute control: the game shows no mute button of its own. */
  ownMute: boolean
  /** A new player lands in the first lesson rather than on the home screen: the host wants play before any menu. */
  playFirst: boolean
  /**
   * The host can sell Premium for real money, and show rewarded ads: the phone
   * shell alone (`premiumStoreOpen`, `rewardedAdsOpen`, `src/platform/index.ts`).
   */
  premiumStore: boolean
  rewardedAds: boolean
  /** Some levels pay a bonus (`src/domain/bonus.ts`); false: every level pays a power or a category. */
  levelBonuses: boolean
  /** Every hidden answer of the summary can be uncovered: neither an ad nor Premium pays for more here. */
  unlimitedReveals: boolean
  /**
   * The server never hands this host's guests an anonymous account: a player
   * with no account of the host's own writes nothing, and reads the boards
   * with the public key alone.
   */
  anonymousAccounts: boolean
  /**
   * A player without an account reads the server's boards with their own best
   * placed on them as « Moi », counted from the device's history
   * (`src/ui/guestBoards.ts`); with the server out of reach, the boards are
   * those runs alone (`src/ui/localBoards.ts`).
   */
  guestBoards: boolean
  /**
   * The host's own signed-in player, as a token the server checks
   * (`accountService`): null for a guest. Absent where accounts are the
   * game's own (Android, the web).
   */
  account?(): Promise<string | null>
  /** The Edge function that checks `account`'s token and opens the game account linked to it. */
  accountService?: 'crazygames-auth' | 'playgama-auth'
  /** Called when the player signs in to the host without the page reloading. */
  onAccount?(listener: () => void): void
  /** The host's own sign-in prompt; true once the player is signed in. */
  promptAccount?(): Promise<boolean>
  /**
   * The host's own multiplayer rooms (CrazyGames): it lists the player's duel
   * table to their friends of the portal, lets them join it from its own
   * interface, and can launch the game straight into a table. Absent where
   * friends are the game's own.
   */
  rooms?: HostRooms
  /**
   * An open challenge's link on this host (0133): the code the host launched
   * the game with, and the link a player shares, which must stay the host's
   * own (CrazyGames: its invitation link). Absent: the game's own link, the
   * invitation page (`challengeUrl`), read back by Android, Play or the address.
   */
  challengeLinks?: HostChallengeLinks
  /** The code of whoever invited this player to the game, off the host's launch link; null when none did. */
  invitedBy?(): string | null
  /**
   * The host keeps its players on its page (Playgama): a challenge has no link
   * to share there, nor a « launch with nobody » to fill by link; it fills
   * with friends alone.
   */
  challengeLinksOff?: boolean
  /** In a run (countdown, clock, first lesson) or not; only the changes matter. */
  setGameplay(on: boolean): void
  /** A run that beats a record the player already had. */
  celebrate(): void
  /** The points of a run our own boards count, for the host's own board (the portal's weekly one); nothing on Android or the web. */
  submitScore(score: number): void
  /** Loads a rewarded ad ahead of the offer that carries it: one shown late is skipped. */
  prepareRewarded(): void
  /** A rewarded ad: `rewarded` only once watched to the end, never on an error or a skip. */
  showRewarded(placement?: AdPlacement): Promise<RewardedResult>
  /**
   * The host's break once a run's word recap is read, before its summary (an
   * ad, when the session's schedule says so, `src/domain/adBreaks.ts`);
   * resolves once it is over, failed or skipped. Each call counts one finished
   * run. `adFree` (Premium, or the `adBreaks` feature closed) keeps the count
   * but never shows the ad: `spared` says one was due. `afterAd` (the recap's
   * rewarded ad just played) skips a due break too: never two ads in a row.
   * `announce` says an ad is coming, and the ad waits for it to resolve.
   */
  breakAfterRecap(adFree: boolean, afterAd?: boolean, announce?: () => Promise<void>): Promise<AdBreak>
  /**
   * The host's midgame ad, asked by the button that leads to gameplay (Play,
   * Play again, a duel's rematch or its way out) and by nothing else; the host
   * keeps its own pace, so every call may ask. Resolves once it is over,
   * failed or skipped; `adFree` never shows it.
   */
  midgame(adFree: boolean): Promise<AdBreak>
  /** Called with true while the host wants silence — its own mute, an ad — and false once it lets go. */
  onMute(listener: (muted: boolean) => void): void
  /**
   * Called with true while a full-screen ad covers the game, whenever it came
   * — one that opens late, after the run started, included — and false once it
   * is gone: the run's clock holds meanwhile.
   */
  onAdBreak(listener: (covered: boolean) => void): void
  /**
   * Where a banner may show now: `run` during the countdown and the run,
   * `over` on the screens that close it (word recap and summary), null on
   * every other screen, which takes it away. Each host keeps the places its
   * portal allows; a host without banners ignores them all.
   */
  setBanner(screen: BannerScreen | null): void
  /** Every achievement the player holds, at launch and after each change; the host sends each new one once. */
  unlockAchievements(ids: readonly AchievementId[]): void
}

export interface HostRooms {
  /** Launched to play together (the portal's multiplayer page): a table opens at once, joinable by friends. */
  instant(): boolean
  /** The duel table an invitation launched the game for, read once at start; null otherwise. */
  invited(): string | null
  /** Each invitation the player accepts while the game already runs. */
  onJoin(listener: (table: string) => void): void
  /** The player's table, and whether friends may still sit at it; null once they leave it. */
  setRoom(room: { table: string; joinable: boolean } | null): void
}

export interface HostChallengeLinks {
  /** The code an invitation launched the game with, read once at start; null otherwise. */
  launched(): string | null
  /** The host's link to the game with this code; null when it cannot make one. */
  link(code: string): string | null
}

export type RewardedResult = 'rewarded' | 'skipped' | 'unavailable'

/** What the break after a recap did: nothing due, due but spared, or an ad asked for. */
export type AdBreak = 'none' | 'spared' | 'shown' | 'unavailable'

/** Everything that needs the game's server or a named account. */
export const SERVER_FEATURES: readonly FeatureId[] = [
  'challenges',
  'duel',
  'rankedPools',
  'realtime',
  'friends',
  'friendInvite',
  'rivalry',
  'reactions',
  'leaderboards',
  'proposeWord',
  'myRequests',
  'wordsNews',
  'moderation',
  'moderatorOffer',
  'electModerator',
  'wordFlag',
  'ideasBox',
  'feedback',
  'spyHistory',
]

/** The phone's own offers and the developer's tools, which a web portal has no use for. */
export const APP_ONLY_FEATURES: readonly FeatureId[] = [
  'premium',
  'gameModes',
  'support',
  'pushOffer',
  'storeUpdate',
  'playGames',
  'ads',
  'share',
  'wordsBoard',
  'ideasAdmin',
  'debugBoard',
]

/** The developer's tools and the word moderation: what a super moderator needs on any host with the server. */
export const SUPER_MODERATOR_FEATURES: readonly FeatureId[] = [
  'debugBoard',
  'spyHistory',
  'wordsBoard',
  'ideasAdmin',
  'gameModes',
  'moderation',
  'myRequests',
  'proposeWord',
  'wordFlag',
]

export type BannerScreen = 'run' | 'over'

export const quiet = {
  setGameplay(): void {},
  celebrate(): void {},
  submitScore(): void {},
  prepareRewarded(): void {},
  showRewarded: (): Promise<RewardedResult> => Promise.resolve('unavailable'),
  breakAfterRecap: (): Promise<AdBreak> => Promise.resolve('none'),
  midgame: (): Promise<AdBreak> => Promise.resolve('none'),
  onMute(): void {},
  onAdBreak(): void {},
  setBanner(): void {},
  unlockAchievements(): void {},
}
