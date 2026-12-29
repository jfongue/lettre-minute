import { afterAdLength } from './adPatience'
import { fitHistory, HISTORY_KEY, SAVED_KEYS } from './saves'
import { MIDGAME_BREAKS, nextBreak } from '../domain/adBreaks'
import { funnel } from '../lib/funnel'
import { APP_ONLY_FEATURES, SERVER_FEATURES, SUPER_MODERATOR_FEATURES, type AdBreak, type BannerScreen, type Host, type HostChallengeLinks, type HostRooms, type RewardedResult } from './host'

/**
 * The CrazyGames shell, as `native.ts` is the phone's: everything the portal's
 * SDK (HTML5 v3) is asked goes through here, and nothing here ever throws.
 * Only the CrazyGames build reaches it (`host`, `src/platform/index.ts`); a
 * page of that build served anywhere but the portal or localhost finds the SDK
 * `disabled` (or not loaded at all) and stays quiet.
 *
 * The SDK script is added by `initCrazyGames`, never by a blocking tag; the build is
 * `npm run crazygames:build`, documented in `crazygames/README.md`.
 */

interface AdCallbacks {
  adStarted?(): void
  adFinished?(): void
  adError?(error: unknown): void
}

interface CrazySdk {
  init(): Promise<void>
  environment: 'local' | 'crazygames' | 'disabled'
  game: {
    gameplayStart(): void
    gameplayStop(): void
    loadingStart(): void
    loadingStop(): void
    happytime(): void
    settings?: { muteAudio?: boolean }
    addSettingsChangeListener?(listener: (settings: { muteAudio?: boolean }) => void): void
    isInstantMultiplayer?: boolean
    inviteParams?: Record<string, string> | null
    getInviteParam?(key: string): string | null
    inviteLink?(params: Record<string, string>): string
    addJoinRoomListener?(listener: (inviteParams: Record<string, string> | null) => void): void
    updateRoom?(room: { roomId?: string; isJoinable?: boolean; inviteParams?: Record<string, string> }): void
    leftRoom?(): void
  }
  // Answers by its callbacks, but may also throw or hand back a rejected promise.
  ad: { requestAd(type: 'midgame' | 'rewarded', callbacks: AdCallbacks): void | Promise<void> }
  // Rejects with { code } when it shows nothing: unfilled, bannerCooldown,
  // bannersDisabled (the portal's mobile app, Kids mode)…
  banner?: {
    requestBanner(banner: { id: string; width: number; height: number }): Promise<void>
    clearBanner(id: string): void
  }
  data?: {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
    removeItem(key: string): void
  }
  user?: {
    systemInfo?: { locale?: string }
    /** False where the page is embedded by anyone but the portal. */
    isUserAccountAvailable?: boolean
    submitScore?(score: { encryptedScore: string; score: number }): void
    getUser?(): Promise<{ username: string } | null>
    getUserToken?(): Promise<string>
    addAuthListener?(listener: (user: unknown) => void): void
    showAuthPrompt?(): Promise<unknown>
  }
}

declare global {
  interface Window {
    CrazyGames?: { SDK?: CrazySdk }
  }
}

// Set once `init` has answered on the portal or on localhost; null everywhere else.
let sdk: CrazySdk | null = null

function safely(call: (sdk: CrazySdk) => void): void {
  if (!sdk) return
  try {
    call(sdk)
  } catch {
    /* the portal's shell is a guest: a failure there never reaches the game */
  }
}

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'
/**
 * How long the game waits for the SDK, script and init each, before starting
 * without it. On the portal (or localhost, where the SDK runs in its local
 * mode) the SDK holds the saved progress, so the wait is long; anywhere else
 * — a test server, a mirror — the SDK can only end up `disabled`, after an
 * init that takes seconds, and a short wait keeps the page from staying blank.
 */
function sdkPatience(): number {
  const hostOf = (address: string) => {
    try {
      return new URL(address).hostname
    } catch {
      return ''
    }
  }
  const hosts = [location.hostname, hostOf(document.referrer), ...Array.from(location.ancestorOrigins ?? [], hostOf)]
  return hosts.some((host) => /(^|\.)crazygames\.[a-z.]+$|^localhost$|^127\.0\.0\.1$/.test(host)) ? 8000 : 1500
}

function within<T>(promise: Promise<T>, ms: number): Promise<T | 'timeout'> {
  return Promise.race([promise, new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), ms))])
}

/**
 * Added by script rather than written in the page: a blocking `<script>` tag
 * whose host never answers would leave the page blank for good.
 */
function loadSdkScript(): Promise<boolean> {
  if (window.CrazyGames?.SDK) return Promise.resolve(true)
  return new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = SDK_URL
    script.async = true
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.head.append(script)
  })
}

/** Wakes the SDK; resolves in every case. */
export async function initCrazyGames(): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    const patience = sdkPatience()
    if ((await within(loadSdkScript(), patience)) !== true) return
    const candidate = window.CrazyGames?.SDK
    // Anywhere but the portal and localhost the SDK is `disabled` from the
    // start, and its init there takes seconds for nothing.
    if (!candidate || candidate.environment === 'disabled') return
    if ((await within(candidate.init().then(() => 'ready' as const), patience)) !== 'ready') return
    // Read again: the SDK settles its environment while it inits.
    if ((candidate.environment as string) === 'disabled') return
    sdk = candidate
  } catch {
    /* left as null: the game runs as it would anywhere */
  }
}

export function loadingStart(): void {
  safely((s) => s.game.loadingStart())
}

export function loadingStop(): void {
  safely((s) => s.game.loadingStop())
}

let inGameplay = false
// Runs this session has ended, for the midgame's schedule (`MIDGAME_BREAKS`).
let finishedRuns = 0

/** In gameplay or not: only the changes reach the SDK. */
function setGameplay(on: boolean): void {
  if (on === inGameplay) return
  inGameplay = on
  if (!on) finishedRuns += 1
  safely((s) => (on ? s.game.gameplayStart() : s.game.gameplayStop()))
}

/** A new record: the portal's celebration, kept for the rare moment it is. */
function happytime(): void {
  safely((s) => s.game.happytime())
}

/**
 * The portal's leaderboard wants the score encrypted with a key its own
 * settings generate: AES-GCM, the IV in front of the ciphertext, the whole
 * thing base64. Kept as the portal's snippet writes it, so a score it decrypts
 * is a score it ranks.
 */
export async function encryptScore(score: number, key: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const algorithm = { name: 'AES-GCM', iv }
  const keyBytes = Uint8Array.from(atob(key), (character) => character.charCodeAt(0))
  const cryptoKey = await crypto.subtle.importKey('raw', keyBytes, algorithm, false, ['encrypt'])
  const cipher = new Uint8Array(await crypto.subtle.encrypt(algorithm, cryptoKey, new TextEncoder().encode(String(score))))
  const combined = new Uint8Array(iv.length + cipher.length)
  combined.set(iv)
  combined.set(cipher, iv.length)
  return btoa(String.fromCharCode(...combined))
}

/**
 * A run's points, for the portal's own board — one per game, a weekly season,
 * ranked by the portal (`crazygames/README.md`). Nothing without the key its
 * settings generated (`VITE_CRAZYGAMES_LEADERBOARD_KEY`), nothing for a player
 * the portal does not rank, and a refusal costs a rank rather than a run.
 */
function submitScore(score: number): void {
  const key = import.meta.env.VITE_CRAZYGAMES_LEADERBOARD_KEY
  const portal = sdk?.user
  if (!portal?.submitScore || portal.isUserAccountAvailable === false || !key) return
  const submit = portal.submitScore.bind(portal)
  encryptScore(score, key)
    .then((encryptedScore) => submit({ encryptedScore, score }))
    .catch(() => {
      /* a score the portal refuses costs a rank, never the run that made it */
    })
}

/** The portal's account, where it has one: the page embedded anywhere else plays as a guest. */
function portalUser(): NonNullable<CrazySdk['user']> | null {
  const user = sdk?.user
  return user && user.isUserAccountAvailable !== false ? user : null
}

// The SDK answers fast on the portal; one that hangs must not hold the boards.
const ACCOUNT_TIMEOUT_MS = 5000

/**
 * The signed-in player's token, for `crazygames-auth` to check: null for a
 * guest, for a page off the portal, and for an SDK that refuses or hangs. The
 * SDK refreshes the token itself, so it is asked for each time, never kept.
 */
async function portalAccount(): Promise<string | null> {
  const user = portalUser()
  if (!user?.getUser || !user.getUserToken) return null
  try {
    const signedIn = await within(user.getUser(), ACCOUNT_TIMEOUT_MS)
    if (!signedIn || signedIn === 'timeout') return null
    const token = await within(user.getUserToken(), ACCOUNT_TIMEOUT_MS)
    return typeof token === 'string' && token !== 'timeout' ? token : null
  } catch {
    return null
  }
}

const accountListeners: (() => void)[] = []

/** A sign-in on the portal: with the Data module on, the portal reloads the page instead. */
function onPortalAccount(listener: () => void): void {
  accountListeners.push(listener)
  safely(() => portalUser()?.addAuthListener?.(() => listener()))
}

/**
 * The portal's own sign-in window; false once closed without signing in, or
 * anywhere it cannot open. A player already signed in to the portal, whose
 * game account could not be opened when the page loaded (the server did not
 * answer), gets no window — the portal refuses it — but a second try at
 * opening the account: before this, « Sign in » did nothing for them.
 */
async function promptPortalAccount(): Promise<boolean> {
  const user = portalUser()
  if (!user?.showAuthPrompt) return false
  try {
    const signedIn = user.getUser ? await within(user.getUser(), ACCOUNT_TIMEOUT_MS) : null
    if (signedIn && signedIn !== 'timeout') {
      for (const listener of accountListeners) listener()
      return true
    }
    return Boolean(await user.showAuthPrompt())
  } catch {
    return false
  }
}

/** The portal's language first (`en-US`), then the browser's. */
function platformLanguages(): readonly string[] {
  const locale = sdk?.user?.systemInfo?.locale
  return locale ? [locale] : []
}

const muteListeners = new Set<(muted: boolean) => void>()
let adPlaying = false
let portalMuted = false

const adBreakListeners = new Set<(covered: boolean) => void>()

/** An ad starts or ends, even one that started after the game gave up on it. */
function setAdPlaying(playing: boolean): void {
  if (playing === adPlaying) return
  adPlaying = playing
  announceMute()
  for (const listener of adBreakListeners) listener(playing)
}

/** True while a portal ad covers the game: the run's clock holds. */
function onAdBreak(listener: (covered: boolean) => void): void {
  adBreakListeners.add(listener)
  listener(adPlaying)
}

function announceMute(): void {
  for (const listener of muteListeners) listener(adPlaying || portalMuted)
}

/**
 * Called with true while the portal wants silence — its own mute setting, or
 * an ad on screen — and false once it lets go. The setting outranks the game's
 * own volume: the in-game mute button cannot bring the sound back.
 */
function onPlatformMute(listener: (muted: boolean) => void): void {
  muteListeners.add(listener)
  if (!sdk) return
  safely((s) => {
    portalMuted = s.game.settings?.muteAudio === true
    s.game.addSettingsChangeListener?.((settings) => {
      portalMuted = settings.muteAudio === true
      announceMute()
    })
  })
  listener(adPlaying || portalMuted)
}

/**
 * An ad that never calls back must not hold the next run forever. A failing
 * SDK may answer nothing at all, so the wait for the ad to start is short —
 * the player sees the button do nothing meanwhile —, and only an ad that
 * actually plays gets the length of one (`afterAdLength`).
 */
const AD_START_MS = 10_000

/**
 * Asks the portal for an ad; true once it was watched to the end, false on
 * `adError`, a throw, a rejected answer or silence. The sound is cut only
 * while one actually plays, even one that starts after the game gave up on it.
 */
function requestPortalAd(type: 'midgame' | 'rewarded'): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false
    const stopPlaying = () => {
      setAdPlaying(false)
    }
    // `refusal` is the SDK's own error code (adCooldown, unfilled, adblock…), or what failed instead.
    const finish = (shown: boolean, refusal?: string) => {
      stopPlaying()
      if (done) return
      done = true
      clearTimeout(timer)
      stopWaiting?.()
      if (!shown) funnel.note('ad_refused', { kind: type, reason: refusal ?? 'other' })
      resolve(shown)
    }
    let stopWaiting: (() => void) | null = null
    const timer = setTimeout(() => finish(false, 'no_start'), AD_START_MS)
    if (!sdk) return finish(false, 'no_sdk')
    try {
      const answer: unknown = sdk.ad.requestAd(type, {
        adStarted: () => {
          setAdPlaying(true)
          if (done) return
          clearTimeout(timer)
          stopWaiting ??= afterAdLength(() => finish(false, 'no_end'))
        },
        adFinished: () => finish(true),
        adError: (error) => finish(false, (error as { code?: string } | null)?.code),
      })
      if (answer && typeof (answer as Promise<void>).then === 'function') {
        ;(answer as Promise<void>).then(undefined, () => finish(false, 'rejected'))
      }
    } catch {
      finish(false, 'exception')
    }
  })
}

/**
 * The midgame ad, asked by a button that leads to gameplay, on the session's
 * schedule (`MIDGAME_BREAKS`): the start after the 2nd finished run, then
 * after every 3rd. The portal also paces its ads itself (three minutes apart,
 * an early request answers `adError`), so a refused ad stays due and is asked
 * again at the next start. A rewarded ad watched since the last start spares
 * this one — never two ads in a row — and the schedule moves on. Resolves once
 * the ad is over, failed or skipped. A second tap while the ad is pending
 * joins it. The recap itself has no break on this host.
 */
let pendingBreak: Promise<AdBreak> | null = null
let nextBreakRun = MIDGAME_BREAKS.first
let rewardedSinceStart = false
function midgame(adFree: boolean): Promise<AdBreak> {
  if (pendingBreak) return pendingBreak
  const afterReward = rewardedSinceStart
  rewardedSinceStart = false
  if (!sdk || adFree || finishedRuns < nextBreakRun) return Promise.resolve('none')
  if (afterReward) {
    nextBreakRun = nextBreak(finishedRuns, MIDGAME_BREAKS)
    return Promise.resolve('none')
  }
  const asked = requestPortalAd('midgame')
    .then((shown): AdBreak => {
      if (shown) nextBreakRun = nextBreak(finishedRuns, MIDGAME_BREAKS)
      return shown ? 'shown' : 'unavailable'
    })
    .finally(() => {
      pendingBreak = null
    })
  pendingBreak = asked
  return asked
}

/**
 * A rewarded ad from the portal: the reward only on `adFinished`, nothing on
 * `adError` (an ad blocker included, which must never cost more than the
 * reward) and nothing for an ad that never answers.
 */
function showRewarded(): Promise<RewardedResult> {
  if (!sdk) return Promise.resolve('unavailable')
  return requestPortalAd('rewarded').then((shown) => {
    if (shown) rewardedSinceStart = true
    return shown ? 'rewarded' : 'unavailable'
  })
}

/**
 * Rewarded ads are refused during a Basic Launch, and a rewarded button that
 * pays nothing would be refused with them. The Full Launch allows them, so
 * they are on unless a build turns them off
 * (`VITE_CRAZYGAMES_REWARDED=false npm run crazygames:build`).
 */
const REWARDED = import.meta.env.VITE_CRAZYGAMES_REWARDED !== 'false'

// Set once this browser's saves from before the Data module have been handed
// to it: from then on a key the module lacks is a key the player lacks.
const HANDED_OVER_KEY = 'lettre-minute.crazygames-data.v1'
// Whose progress this browser holds: the portal's username, or nothing for a
// guest. A start under anyone else finds it foreign.
const OWNER_KEY = 'lettre-minute.crazygames-owner.v1'
// The device's, not the player's: a language, a theme, a lesson already
// taken stay through a sign-in and a sign-out.
const DEVICE_KEYS: ReadonlySet<string> = new Set([
  'lettre-minute.theme.v1',
  'lettre-minute.sound.v1',
  'lettre-minute.locale.v1',
  'lettre-minute.tutorial.v1',
  'lettre-minute.weekly-intro.v1',
])
// What a change of player leaves in the browser, with the device's keys: the
// two markers above, the lessons already seen and the usage queue, which name
// no one.
const KEPT_KEYS: ReadonlySet<string> = new Set([
  ...DEVICE_KEYS,
  // The duel's rules, shown once per device like the first lesson.
  'lettre-minute.duel-rules.v1',
  // The server's game settings: a sign-in must not drop a duel back to the defaults.
  'lettre-minute.tuning.v1',
  HANDED_OVER_KEY,
  OWNER_KEY,
  'lettre-minute.device.v1',
  'lettre-minute.events.v2',
  'lettre-minute.alive.v1',
  'lettre-minute.track-dev',
])
// The SDK's cache of a signed-in player's save: its presence says an account
// has played in this browser.
const CLOUD_CACHE_PREFIX = 'SDK_DATA_CLOUD_CACHE_'
// The game account's session (`src/lib/supabase.ts`).
const SESSION_KEY = /^sb-.+-auth-token/
// The SDK swaps its Data module within seconds of a sign-in (it waits 10 s for
// the portal's copy at most).
const SWITCH_PATIENCE_MS = 15_000

/** The portal's signed-in username, '' for a guest, null when the SDK would not say. */
async function portalOwner(): Promise<string | null> {
  const user = sdk?.user
  if (!user || user.isUserAccountAvailable === false || !user.getUser) return ''
  try {
    const signedIn = await within(user.getUser(), ACCOUNT_TIMEOUT_MS)
    if (signedIn === 'timeout') return null
    return signedIn?.username ?? ''
  } catch {
    return null
  }
}

/**
 * Before the first render, the portal's copy replaces the browser's: it is the
 * signed-in player's, whichever device they come from. The browser's own saves
 * from before the module are handed to it once only.
 *
 * A sign-out never leaves the account's progress to the guest (portal review,
 * twice), and gives the guest back their own (review of 1.7.2): the browser
 * remembers whose progress it holds (`OWNER_KEY`), and a start as a guest
 * after an account erases what the account left — its progress, its caches,
 * the game account's session —, then reads the guest's save from the module,
 * which the SDK kept apart while the account played. A browser from before
 * that marker that has held an account's save also loses its guest's save,
 * once: earlier builds may have copied an account's progress into it.
 *
 * From then on every write to one of these keys is mirrored to the module —
 * the one the SDK holds at that moment: it swaps it on a sign-in without
 * reloading the page, and writing to the one read at the start put the
 * account's progress in the guest's save. Without the Data module, the first
 * refusal turns the mirror off and the game keeps localStorage alone.
 */
export async function restoreSavedProgress(): Promise<void> {
  // The SDK's own getter throws where the portal gave it nothing to work with.
  const module = (): NonNullable<CrazySdk['data']> | null => {
    try {
      return sdk?.data ?? null
    } catch {
      return null
    }
  }
  const atStart = module()
  if (!atStart) return
  let mirroring = true
  const store = window.localStorage
  const { setItem, removeItem } = Storage.prototype
  const local = (key: string) => {
    try {
      return store.getItem(key)
    } catch {
      return null
    }
  }
  const stored = (): string[] => {
    try {
      return Array.from({ length: store.length }, (_, index) => store.key(index) ?? '')
    } catch {
      return []
    }
  }
  const othersSize = () => SAVED_KEYS.reduce((size, key) => size + (key === HISTORY_KEY ? 0 : (local(key)?.length ?? 0)), 0)
  const mirror = (key: string, value: string | null) => {
    if (!mirroring) return
    try {
      const data = module()
      if (!data) return
      if (value === null) data.removeItem(key)
      else data.setItem(key, key === HISTORY_KEY ? fitHistory(value, othersSize()) : value)
    } catch {
      mirroring = false
    }
  }
  const own = (username: string) => {
    try {
      setItem.call(store, OWNER_KEY, username)
    } catch {
      /* the next start asks the portal again */
    }
  }

  const owner = await portalOwner()
  const previous = local(OWNER_KEY)
  const signedOut = owner === '' && previous !== null && previous !== ''
  // A browser from before the owner marker that has held an account's save:
  // earlier builds may have written that account's progress into the guest's.
  const tainted = owner === '' && previous === null && stored().some((key) => key.startsWith(CLOUD_CACHE_PREFIX))
  const changed = owner !== null && (signedOut || tainted || (previous !== null && previous !== owner))
  if (changed) {
    for (const key of stored()) {
      if ((key.startsWith('lettre-minute.') && !KEPT_KEYS.has(key)) || SESSION_KEY.test(key)) {
        try {
          store.removeItem(key)
        } catch {
          /* a storage that refuses keeps the key: the module below still decides the saved ones */
        }
      }
    }
  }
  if (owner !== null) own(owner)

  // A sign-in while the game runs: the SDK swaps its module for the account's.
  // An account that had no save has just been given the guest's by the SDK,
  // and the game goes on; one that had its own takes the guest's place the way
  // it does at a start, by starting again — the owner left as it was, so that
  // start clears what the guest leaves behind.
  safely(() =>
    portalUser()?.addAuthListener?.((user) => {
      const username = (user as { username?: string } | null)?.username
      if (!username || username === local(OWNER_KEY)) return
      const since = Date.now()
      const settle = () => {
        const data = module()
        if (data === atStart && Date.now() - since < SWITCH_PATIENCE_MS) {
          setTimeout(settle, 250)
          return
        }
        try {
          if (data && data !== atStart && SAVED_KEYS.some((key) => !DEVICE_KEYS.has(key) && data.getItem(key) !== local(key))) {
            window.location.reload()
            return
          }
        } catch {
          /* a module that is off holds no save to make way for */
        }
        own(username)
      }
      settle()
    }),
  )

  try {
    const handingOver = !changed && local(HANDED_OVER_KEY) === null
    for (const key of SAVED_KEYS) {
      const device = DEVICE_KEYS.has(key)
      if (tainted && !device) {
        atStart.removeItem(key)
        continue
      }
      const saved = atStart.getItem(key)
      if (saved !== null) store.setItem(key, saved)
      else if (handingOver || device) {
        const found = local(key)
        if (found !== null) mirror(key, found)
      } else store.removeItem(key)
    }
    // A module that is off threw at its first answer: nothing is marked.
    if (mirroring) store.setItem(HANDED_OVER_KEY, '1')
  } catch {
    return
  }
  // Patched on the prototype, not the instance: a property set on
  // localStorage itself would be stored as an item named « setItem ».
  const saved = new Set(SAVED_KEYS)
  Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
    setItem.call(this, key, value)
    if (this === store && saved.has(key)) mirror(key, String(value))
  }
  Storage.prototype.removeItem = function (this: Storage, key: string) {
    removeItem.call(this, key)
    if (this === store && saved.has(key)) mirror(key, null)
  }
}

// The one invite parameter the game writes: the duel table, a uuid only the
// portal passes on (`duel_join_room`, 0104).
const ROOM_PARAM = 'duel'
const TABLE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function tableOf(params: Record<string, string> | null | undefined): string | null {
  const table = params?.[ROOM_PARAM]
  return typeof table === 'string' && TABLE_ID.test(table) ? table : null
}

/**
 * The portal's banner, on the screens that close a run only: its rules forbid
 * one during play, and a tap on it there would cost the run. A fixed box at
 * the bottom of the frame, 320×50 on every screen — the portal's review asked
 * for it on the results, where a wider strip ate the summary —, that lets no tap through
 * until the ad is in; only then does the page keep its band free below the
 * game (`data-portal-banner`, `--portal-banner`, `crazygames.css`), so a
 * banner the portal does not fill leaves no empty strip.
 */
const BANNER_ID = 'portal-banner'
// The SDK refuses a refresh within 20 s; a minute keeps well clear of its
// per-session cap on a summary someone lingers over.
const BANNER_REFRESH_MS = 60_000
const BANNER_GAP = 6
let bannerShown = false
let bannerTurn = 0
let bannerRefresh: ReturnType<typeof setInterval> | null = null

const BANNER_SIZE = { width: 320, height: 50 } as const

function bannerBox(size: { width: number; height: number }): HTMLElement {
  let box = document.getElementById(BANNER_ID)
  if (!box) {
    box = document.createElement('div')
    box.id = BANNER_ID
    document.body.appendChild(box)
  }
  Object.assign(box.style, {
    position: 'fixed',
    left: '50%',
    bottom: `${BANNER_GAP}px`,
    transform: 'translateX(-50%)',
    width: `${size.width}px`,
    height: `${size.height}px`,
    zIndex: '1',
    pointerEvents: 'none',
    display: 'block',
  })
  return box
}

function reserveBand(height: number | null): void {
  const root = document.documentElement
  if (height === null) {
    delete root.dataset.portalBanner
    root.style.removeProperty('--portal-banner')
  } else {
    root.style.setProperty('--portal-banner', `${height + BANNER_GAP}px`)
    root.dataset.portalBanner = ''
  }
}

async function showBanner(turn: number): Promise<void> {
  const banners = sdk?.banner
  if (!banners) return
  try {
    const size = BANNER_SIZE
    const box = bannerBox(size)
    await banners.requestBanner({ id: BANNER_ID, ...size })
    if (turn !== bannerTurn) return
    box.style.pointerEvents = 'auto'
    reserveBand(size.height)
    bannerRefresh = setInterval(() => {
      // A refresh the portal leaves unfilled keeps the banner already there.
      banners.requestBanner({ id: BANNER_ID, ...size }).catch(() => {})
    }, BANNER_REFRESH_MS)
  } catch {
    if (turn === bannerTurn) hideBanner()
  }
}

function hideBanner(): void {
  if (bannerRefresh !== null) clearInterval(bannerRefresh)
  bannerRefresh = null
  safely((s) => s.banner?.clearBanner(BANNER_ID))
  try {
    const box = document.getElementById(BANNER_ID)
    if (box) box.style.display = 'none'
    reserveBand(null)
  } catch {
    /* no document: nothing laid out */
  }
}

function setBanner(screen: BannerScreen | null): void {
  const wanted = screen === 'over'
  if (wanted === bannerShown) return
  bannerShown = wanted
  bannerTurn += 1
  if (wanted) void showBanner(bannerTurn)
  else hideBanner()
}

/**
 * The table the launch's invitation names. The SDK's `inviteParams` can be
 * empty where the portal's page still carries the invitation (the QA preview),
 * so `getInviteParam` and the page's own `czy_invite_params` (`duel=<uuid>`,
 * on the frame's address or its parent's) are read too.
 */
function launchTable(): string | null {
  const game = sdk?.game
  let found = tableOf(game?.inviteParams)
  if (found) return found
  try {
    found = tableOf({ [ROOM_PARAM]: String(game?.getInviteParam?.(ROOM_PARAM) ?? '') })
    if (found) return found
  } catch {
    /* the SDK's reading is a guest: the address is still there */
  }
  const addresses = [location.search]
  try {
    if (window.parent !== window) addresses.push(new URL(document.referrer).search)
  } catch {
    /* a referrer the page cannot read */
  }
  for (const search of addresses) {
    const raw = new URLSearchParams(search).get('czy_invite_params')
    if (raw) {
      const table = tableOf({ [ROOM_PARAM]: new URLSearchParams(raw).get(ROOM_PARAM) ?? '' })
      if (table) return table
    }
  }
  return null
}

// An open challenge's code (0133), the portal's other invitation parameter.
const CHALLENGE_PARAM = 'defi'

// Whoever invited this player to the game (`my_invite_code`, 0034): the invitation page's link.
const REF_PARAM = 'ref'

/** Every value a portal link gave a parameter at launch, wherever the portal left it. */
function launchValues(param: string): string[] {
  const game = sdk?.game
  const found = [game?.inviteParams?.[param]]
  try {
    found.push(game?.getInviteParam?.(param) ?? undefined)
  } catch {
    /* the address is still there */
  }
  const addresses = [location.search]
  try {
    if (window.parent !== window) addresses.push(new URL(document.referrer).search)
  } catch {
    /* a referrer the page cannot read */
  }
  for (const search of addresses) {
    const raw = new URLSearchParams(search).get('czy_invite_params')
    if (raw) found.push(new URLSearchParams(raw).get(param) ?? undefined)
    found.push(new URLSearchParams(search).get(param) ?? undefined)
  }
  return found.map((value) => (value ?? '').trim())
}

function launchChallengeCode(): string | null {
  return launchValues(CHALLENGE_PARAM).map((code) => code.toUpperCase()).find((code) => /^[A-HJ-NP-Z2-9]{6}$/.test(code)) ?? null
}

function launchInviteRef(): string | null {
  return launchValues(REF_PARAM).find((ref) => /^[0-9a-f]{12}$/.test(ref)) ?? null
}

const portalChallengeLinks: HostChallengeLinks = {
  launched: launchChallengeCode,
  link(code) {
    try {
      return sdk?.game?.inviteLink?.({ [CHALLENGE_PARAM]: code }) ?? null
    } catch {
      return null
    }
  },
}

type Room = { table: string; joinable: boolean } | null

// The SDK refuses a room call within 250 ms of the last one, and throws: each
// change waits for a quiet moment, and only the latest state is sent.
const ROOM_PAUSE_MS = 300
let room: Room = null
let sentRoom: Room = null
let roomTimer: ReturnType<typeof setTimeout> | null = null

function sendRoom(): void {
  roomTimer = null
  const next = room
  if (next?.table === sentRoom?.table && next?.joinable === sentRoom?.joinable) return
  const game = sdk?.game
  if (!game) return
  try {
    if (next) game.updateRoom?.({ roomId: next.table, isJoinable: next.joinable, inviteParams: { [ROOM_PARAM]: next.table } })
    else game.leftRoom?.()
    sentRoom = next
  } catch {
    roomTimer = setTimeout(sendRoom, ROOM_PAUSE_MS)
  }
}

/**
 * The portal's « play with friends » (multiplayer requirements): the table the
 * player sits at is their room, joinable while its lobby has a free seat;
 * friends who accept the portal's invitation come in with its id, at launch
 * (`inviteParams`) or while the game already runs (the join listener).
 */
const portalRooms: HostRooms = {
  instant: () => sdk?.game.isInstantMultiplayer === true || launchTable() !== null,
  invited: launchTable,
  onJoin(listener) {
    safely((s) =>
      s.game.addJoinRoomListener?.((params) => {
        const table = tableOf(params)
        if (table) listener(table)
      }),
    )
  },
  setRoom(next) {
    room = next
    if (roomTimer) clearTimeout(roomTimer)
    roomTimer = setTimeout(sendRoom, ROOM_PAUSE_MS)
  },
}

/**
 * The server a portal player may reach: the boards a guest reads, and — since
 * `crazygames-auth` (0073) gives a named account to whoever is signed in to the
 * portal — the friends, the face-off with them and the duel, matchmaking
 * included, plus the words he proposes and the moderation those words feed: the
 * offer to become a moderator, the queue of words to judge, his own requests,
 * the words a moderator flags and the election of a friend moderator. A guest
 * of the portal has no session, so the friends tab offers the portal's own
 * sign-in, the duel falls back on the house players, and proposing a word does
 * nothing. The twenty-four-hour challenges with friends are open too, with their
 * rematch and reactions, all played on the page. What stays closed: inviting a
 * friend by e-mail or by a shared link (both lead off the portal's page), and
 * the ideas box, which is not moderation.
 */
const OPEN_FEATURES = new Set([
  // An open challenge's link is the portal's own invitation link, and its
  // guest plays before signing in to post the score (0133). A signed-in
  // player has the 24-hour challenges too, as on Playgama: their friends,
  // their rematches and the reactions on a recap all stay on the page.
  'challenges',
  'reactions',
  'leaderboards',
  'friends',
  'rivalry',
  'duel',
  // Ranked with nobody in front falls back to the pools played in turn (0130).
  'rankedPools',
  'realtime',
  'proposeWord',
  'myRequests',
  'wordsNews',
  'moderation',
  'moderatorOffer',
  'electModerator',
  'wordFlag',
])

/**
 * The portal hosts the game nearly alone: the server for the boards, the
 * friends, the duel and the words a signed-in player brings to the moderation,
 * the portal's own account as the only one, nothing that leads off its page (it
 * refuses a button that does nothing, such as « share — soon »), none of the
 * phone's offers. It lists the game as « Letter Minute » in every language.
 * The portal's language, then the browser's, decide the first screen's; the
 * language picker comes first only when neither is one of the game's, and the
 * first lesson follows it (`playFirst`).
 */
export const crazyGamesHost: Host = {
  // Filtering stays open: with no Premium to sell, the level bonuses give up
  // to three padlocks, from their own levels (`FILTER_LEVELS`).
  closedFeatures: new Set([...SERVER_FEATURES, ...APP_ONLY_FEATURES].filter((id) => !OPEN_FEATURES.has(id))),
  // A portal game lives on players coming back: the challenge of the moment,
  // which the app opens to everyone, needs no server — attempts are counted
  // on the device, the progress they pay is saved by the Data module.
  // Its players come back between two runs rather than to a menu: the powers
  // are picked on a screen of their own before each run, not under « Play ».
  openedFeatures: new Set(['weekly', 'powerLoadout']),
  // The developer plays here too, under a CrazyGames account the server made a super moderator.
  superModeratorFeatures: new Set(SUPER_MODERATOR_FEATURES),
  title: ['Letter', 'Minute'],
  languages: platformLanguages,
  fallbackLocale: null,
  keepsProgress: true,
  // The portal's bar under the frame has its mute button, which the game
  // already obeys (`onMute`): a second one in the corner only duplicated it.
  ownMute: true,
  // The portal's review wants a newcomer playing before they meet a menu.
  playFirst: true,
  premiumStore: false,
  rewardedAds: REWARDED,
  // Level bonuses too, the second slot first; the cards that would give a
  // guest nothing — moderating without an account, a reveal while they are
  // free — are never dealt here
  // (`barredBonuses`).
  levelBonuses: true,
  // Until the portal allows the ad that pays for them, the reveals are free.
  unlimitedReveals: !REWARDED,
  // A guest of the portal plays without any account: nothing of theirs
  // reaches the server, which they read as anyone may.
  anonymousAccounts: false,
  guestBoards: true,
  account: portalAccount,
  accountService: 'crazygames-auth',
  onAccount: onPortalAccount,
  promptAccount: promptPortalAccount,
  rooms: portalRooms,
  challengeLinks: portalChallengeLinks,
  invitedBy: launchInviteRef,
  setGameplay,
  celebrate: happytime,
  submitScore,
  prepareRewarded(): void {},
  showRewarded,
  breakAfterRecap: () => Promise.resolve('none'),
  midgame,
  onMute: onPlatformMute,
  onAdBreak,
  setBanner,
  // The portal's achievements are the game's own, shown in the game.
  unlockAchievements(): void {},
}
