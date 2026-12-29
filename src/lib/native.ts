import {
  AdMob,
  AdmobConsentStatus,
  InterstitialAdPluginEvents,
  RewardAdPluginEvents,
} from '@capacitor-community/admob'
import { AppUpdate, AppUpdateAvailability } from '@capawesome/capacitor-app-update'
import { App as NativeApp } from '@capacitor/app'
import { Clipboard } from '@capacitor/clipboard'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { Preferences } from '@capacitor/preferences'
import { PushNotifications } from '@capacitor/push-notifications'
import { Share } from '@capacitor/share'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { NativePurchases, PURCHASE_TYPE } from '@capgo/native-purchases'

/**
 * The bridge to the phone when the game runs inside the Android or iOS shell.
 * In a browser every call is a no-op, and like `cloud.ts` nothing here may
 * throw into the run loop: a missing plugin costs a vibration, not a run.
 */
const native = Capacitor.isNativePlatform()

function quietly(work: () => Promise<unknown>): void {
  if (!native) return
  work().catch(() => {})
}

/** Whether the game runs inside the phone shell rather than a browser. */
export function isNativeApp(): boolean {
  return native
}

/**
 * Whether the game has the screen: Android and iOS say when the app leaves
 * the foreground, which the WebView does not always pass on as a hidden page,
 * and an interstitial covers it without hiding it at all.
 */
export function onAppActive(onChange: (active: boolean) => void): () => void {
  if (!native) return () => {}
  const handles: Promise<{ remove(): Promise<void> }>[] = [
    NativeApp.addListener('appStateChange', ({ isActive }) => onChange(isActive)),
    AdMob.addListener(InterstitialAdPluginEvents.Showed, () => onChange(false)),
    AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => onChange(true)),
    AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => onChange(true)),
    AdMob.addListener(RewardAdPluginEvents.Showed, () => onChange(false)),
    AdMob.addListener(RewardAdPluginEvents.Dismissed, () => onChange(true)),
    AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => onChange(true)),
  ]
  for (const handle of handles) handle.catch(() => {})
  return () => {
    for (const handle of handles) handle.then((listener) => listener.remove()).catch(() => {})
  }
}

/** Each return of the app to the foreground, until the returned cleanup runs. */
export function onAppResume(onResume: () => void): () => void {
  if (!native) return () => {}
  const handle = NativeApp.addListener('appStateChange', ({ isActive }) => isActive && onResume())
  return () => {
    handle.then((listener) => listener.remove()).catch(() => {})
  }
}

/** Hides the launch screen once React has painted. */
export function startNativeShell(): void {
  if (!native) return
  requestAnimationFrame(() => quietly(() => SplashScreen.hide({ fadeOutDuration: 200 })))
}

/** Keeps the status bar legible over the page: light icons on a dark theme. */
export function setStatusBarDark(dark: boolean): void {
  quietly(() => StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }))
}

/**
 * Android's back gesture: `onBack` answers whether it handled it; if not, the
 * app closes, as on any home screen.
 */
export function onBackButton(onBack: () => boolean): () => void {
  if (!native) return () => {}
  const listener = NativeApp.addListener('backButton', () => {
    if (!onBack()) quietly(() => NativeApp.exitApp())
  })
  return () => {
    listener.then((handle) => handle.remove()).catch(() => {})
  }
}

const IMPACT = { light: ImpactStyle.Light, medium: ImpactStyle.Medium, heavy: ImpactStyle.Heavy }

export function tapFeedback(strength: keyof typeof IMPACT = 'light'): void {
  quietly(() => Haptics.impact({ style: IMPACT[strength] }))
}

// Google's sample units serve test ads only and earn nothing: a development
// build falls back to them so the flow can still be tried, a release build
// without a real unit shows no ad at all rather than serving test ads to
// players in production.
const TESTING_UNITS = !import.meta.env.PROD
const TEST_INTERSTITIAL = 'ca-app-pub-3940256099942544/1033173712'
const interstitialId = import.meta.env.VITE_ADMOB_INTERSTITIAL_ID || (TESTING_UNITS ? TEST_INTERSTITIAL : '')

let adsStarted: Promise<boolean> | null = null
let interstitialLoaded = false
let interstitialLoading = false

/** Whether this build can show an interstitial: the phone shell, with a real unit (a test one in development). */
export function adsSupported(): boolean {
  return native && Boolean(interstitialId)
}

/**
 * Starts the ad SDK, asks for consent where the law requires it (the UMP
 * form, in the EU), and loads an interstitial ahead of the break that shows
 * it: consent and loading take seconds, and one still loading when its break
 * comes is skipped, never shown late. Called between runs, never mid-run,
 * where the consent form would cover the clock.
 */
export function prepareInterstitial(): void {
  if (!native || !interstitialId || interstitialLoaded || interstitialLoading) return
  interstitialLoading = true
  startAds()
    .then(async (ready) => {
      if (!ready) return
      await AdMob.prepareInterstitial({ adId: interstitialId, isTesting: interstitialId === TEST_INTERSTITIAL })
      interstitialLoaded = true
    })
    .catch(() => {})
    .finally(() => {
      interstitialLoading = false
    })
}

/** The SDK and the consent, shared by every ad format; resolves whether ads may be requested. */
function startAds(): Promise<boolean> {
  if (!native) return Promise.resolve(false)
  adsStarted ??= (async () => {
    await AdMob.initialize()
    let consent = await AdMob.requestConsentInfo()
    if (consent.status === AdmobConsentStatus.REQUIRED && consent.isConsentFormAvailable) {
      consent = await AdMob.showConsentForm()
    }
    return consent.canRequestAds
  })().catch(() => false)
  return adsStarted
}

const TEST_REWARDED = 'ca-app-pub-3940256099942544/5224354917'
const rewardedId = import.meta.env.VITE_ADMOB_REWARDED_ID || (TESTING_UNITS ? TEST_REWARDED : '')

/**
* Whether this build carries a rewarded unit. Without one, the offer shows no
* ad at all: `rewardedAdsOpen` (`src/platform/index.ts`) leaves the button out
* rather than serving Google's sample ad to a player.
*/
export function rewardedAdsConfigured(): boolean {
  return Boolean(rewardedId)
}

let rewardedLoaded = false
let rewardedLoading = false

/**
 * Loads a rewarded ad ahead of the offer that shows it: consent and loading
 * take seconds, and an ad still loading at the tap is `unavailable`, not late.
 */
export function prepareRewardedAd(): void {
  if (!native || !rewardedId || rewardedLoaded || rewardedLoading) return
  rewardedLoading = true
  startAds()
    .then(async (ready) => {
      if (!ready) return
      await AdMob.prepareRewardVideoAd({ adId: rewardedId, isTesting: rewardedId === TEST_REWARDED })
      rewardedLoaded = true
    })
    .catch(() => {})
    .finally(() => {
      rewardedLoading = false
    })
}

/**
 * Plays the loaded rewarded ad. `rewarded` only once the SDK says the player
 * earned it; closing it early is `skipped`; no loaded ad (or a failure) is
 * `unavailable`, and the next one is loaded either way.
 */
export async function showRewardedAd(): Promise<'rewarded' | 'skipped' | 'unavailable'> {
  if (!native || !rewardedId || !rewardedLoaded) {
    prepareRewardedAd()
    return 'unavailable'
  }
  rewardedLoaded = false
  const handles: Promise<{ remove(): Promise<void> }>[] = []
  try {
    return await new Promise<'rewarded' | 'skipped' | 'unavailable'>((resolve) => {
      let earned = false
      handles.push(
        AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
          earned = true
        }),
        AdMob.addListener(RewardAdPluginEvents.Dismissed, () => resolve(earned ? 'rewarded' : 'skipped')),
        AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => resolve('unavailable')),
      )
      AdMob.showRewardVideoAd().then(
        () => {
          earned = true
        },
        () => resolve(earned ? 'rewarded' : 'unavailable'),
      )
    })
  } catch {
    return 'unavailable'
  } finally {
    for (const handle of handles) handle.then((listener) => listener.remove()).catch(() => {})
    prepareRewardedAd()
  }
}

/** What the store says about a purchase: the token Google's API verifies, and its order. */
export interface StorePurchase {
  token: string
  orderId: string
}

/** Whether Google Play Billing answers on this phone. */
export async function billingSupported(): Promise<boolean> {
  if (!native) return false
  try {
    return (await NativePurchases.isBillingSupported()).isBillingSupported
  } catch {
    return false
  }
}

/** The store's formatted price for a one-time product, in the player's currency. */
export async function storePrice(productId: string): Promise<string | null> {
  if (!native) return null
  try {
    const { product } = await NativePurchases.getProduct({ productIdentifier: productId, productType: PURCHASE_TYPE.INAPP })
    return product.priceString || null
  } catch {
    return null
  }
}

/** Buys a one-time product; the plugin acknowledges it, or Google refunds after three days. */
export async function storeBuy(productId: string): Promise<StorePurchase | 'cancel' | 'owned' | 'error'> {
  if (!native) return 'error'
  try {
    const transaction = await NativePurchases.purchaseProduct({
      productIdentifier: productId,
      productType: PURCHASE_TYPE.INAPP,
      isConsumable: false,
      autoAcknowledgePurchases: true,
    })
    if (!transaction.purchaseToken) return 'error'
    return { token: transaction.purchaseToken, orderId: transaction.orderId ?? '' }
  } catch (failure) {
    const text = String((failure as { message?: unknown })?.message ?? failure).toLowerCase()
    // ITEM_ALREADY_OWNED: paid on another install of this Google account; the caller restores.
    if (text.includes('already_owned') || text.includes('already owned')) return 'owned'
    return text.includes('cancel') ? 'cancel' : 'error'
  }
}

/** The purchases of a product the store still lists for this Google account; null when it cannot say. */
export async function storeOwned(productId: string): Promise<StorePurchase[] | null> {
  if (!native) return null
  try {
    const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP })
    return purchases
      .filter((purchase) => purchase.productIdentifier === productId && purchase.purchaseToken)
      .filter((purchase) => purchase.purchaseState === undefined || purchase.purchaseState === '1')
      .map((purchase) => ({ token: purchase.purchaseToken!, orderId: purchase.orderId ?? '' }))
  } catch {
    return null
  }
}

// An interstitial that never calls back must not hold the summary forever.
const INTERSTITIAL_TIMEOUT_MS = 90_000

/**
 * Plays the loaded interstitial and resolves once it is closed. Never waits
 * for one to load: an ad still loading at its break is `unavailable`, not
 * shown late over whatever screen came next.
 */
export async function playInterstitial(): Promise<'shown' | 'unavailable'> {
  if (!native || !interstitialLoaded) return 'unavailable'
  interstitialLoaded = false
  const handles: Promise<{ remove(): Promise<void> }>[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<'shown' | 'unavailable'>((resolve) => {
      let shown = false
      timer = setTimeout(() => resolve(shown ? 'shown' : 'unavailable'), INTERSTITIAL_TIMEOUT_MS)
      handles.push(
        AdMob.addListener(InterstitialAdPluginEvents.Showed, () => {
          shown = true
        }),
        AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => resolve('shown')),
        AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => resolve('unavailable')),
      )
      Promise.all(handles)
        .then(() => AdMob.showInterstitial())
        .catch(() => resolve('unavailable'))
    })
  } catch {
    return 'unavailable'
  } finally {
    clearTimeout(timer)
    for (const handle of handles) handle.then((listener) => listener.remove()).catch(() => {})
  }
}

/** The category offer's interstitial (`pickShowsAd`, off): shown if loaded, without waiting for it to close. */
export function showInterstitial(): boolean {
  if (!interstitialLoaded) return false
  void playInterstitial()
  return true
}

/**
 * Whether the player must be able to reopen the consent form (EU law). Asked
 * of the consent SDK, which remembers an answer given in an earlier session —
 * not of `prepareInterstitial`, which may not have run yet in this one.
 */
export async function adPrivacyOptionsRequired(): Promise<boolean> {
  if (!native) return false
  try {
    const consent = await AdMob.requestConsentInfo()
    // The plugin declares this enum but does not export it.
    return consent.privacyOptionsRequirementStatus === 'REQUIRED'
  } catch {
    return false
  }
}

export function showAdPrivacyOptions(): void {
  quietly(() => AdMob.showPrivacyOptionsForm())
}

/**
 * Push needs Firebase in the build (`android/app/google-services.json`): without
 * it, `register()` crashes the app natively instead of failing. The build says
 * it has one with `VITE_PUSH_ENABLED=true`.
 */
const pushReady = native && import.meta.env.VITE_PUSH_ENABLED === 'true'

export function pushSupported(): boolean {
  return pushReady
}

/** Our own plugin (`NotificationSettingsPlugin.java`), Android only. */
const NotificationSettings = registerPlugin<{
  enabled(): Promise<{ enabled: boolean }>
  open(): Promise<void>
}>('NotificationSettings')

let pushChannel: string | null = null

/** Registers if the phone lets the game notify; never asks. */
async function registerIfAllowed(): Promise<void> {
  if (pushChannel === null || (await PushNotifications.checkPermissions()).receive !== 'granted') return
  // The channel the server's messages name: its label is what Android's settings show.
  await PushNotifications.createChannel({ id: 'challenges', name: pushChannel, importance: 4, visibility: 1 })
  await PushNotifications.register()
}

/**
 * Registers when the phone already lets the game notify: `onToken` gets the
 * device's token now and whenever it changes. It never asks — the question
 * comes after a new friendship (`askPush`), with the game's own word first.
 * A refusal is final for the system, and only the phone's settings bring it
 * back, so each return to the game checks again.
 */
export function enablePush(channelName: string, onToken: (token: string) => void): () => void {
  if (!pushReady) return () => {}
  pushChannel = channelName
  const listener = PushNotifications.addListener('registration', (token) => onToken(token.value))
  const stopResume = onAppResume(() => quietly(registerIfAllowed))
  quietly(registerIfAllowed)
  return () => {
    pushChannel = null
    stopResume()
    listener.then((handle) => handle.remove()).catch(() => {})
  }
}

/**
 * `ask`: the system has not asked yet. `off`: refused, or silenced in the
 * phone's settings — which the push plugin misses before Android 13.
 */
export type PushState = 'on' | 'off' | 'ask'

export async function pushState(): Promise<PushState> {
  if (!pushReady) return 'off'
  try {
    const status = await PushNotifications.checkPermissions()
    if (status.receive === 'prompt' || status.receive === 'prompt-with-rationale') return 'ask'
    if (status.receive !== 'granted') return 'off'
    return (await NotificationSettings.enabled().catch(() => ({ enabled: true }))).enabled ? 'on' : 'off'
  } catch {
    return 'off'
  }
}

export async function askPush(): Promise<PushState> {
  if (!pushReady) return 'off'
  try {
    await PushNotifications.requestPermissions()
    await registerIfAllowed()
  } catch {
    // The state read below says what came of it.
  }
  return pushState()
}

/** The game's page in the phone's notification settings. */
export function openPushSettings(): void {
  quietly(() => NotificationSettings.open())
}

/** What a push carries: which challenge, or which duel table, and what it wants. */
export type PushData =
  | { kind: 'invite' | 'recap' | 'joined' | 'passed'; challenge: string }
  | { kind: 'duel' | 'duel_cancel' | 'match'; table: string }
  /** A delayed ranked game the player waited on was played and settled (0152). */
  | { kind: 'pool' }

function pushData(data: unknown): PushData | null {
  const row = (data ?? {}) as Record<string, unknown>
  if ((row.kind === 'invite' || row.kind === 'recap' || row.kind === 'joined' || row.kind === 'passed') && typeof row.challenge === 'string') {
    return { kind: row.kind, challenge: row.challenge }
  }
  if ((row.kind === 'duel' || row.kind === 'duel_cancel' || row.kind === 'match') && typeof row.table === 'string') {
    return { kind: row.kind, table: row.table }
  }
  if (row.kind === 'pool') return { kind: 'pool' }
  return null
}

/**
 * `onOpen`: a notification was tapped, the app opening or coming back for it.
 * Capacitor keeps the tap that launched the app until this listener is added.
 * `onReceived`: one arrived while the game was open, where Android shows nothing.
 */
export function onPush(onOpen: (data: PushData) => void, onReceived: (data: PushData) => void): () => void {
  if (!pushReady) return () => {}
  const opened = PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
    const data = pushData(action.notification.data)
    if (data) onOpen(data)
  })
  const received = PushNotifications.addListener('pushNotificationReceived', (notification) => {
    const data = pushData(notification.data)
    if (data) onReceived(data)
  })
  return () => {
    for (const handle of [opened, received]) handle.then((listener) => listener.remove()).catch(() => {})
  }
}

/** Takes down the game's notifications still shown under these tags; the others stay. */
export function clearPushes(tags: readonly string[]): void {
  if (!pushReady || tags.length === 0) return
  quietly(async () => {
    const { notifications } = await PushNotifications.getDeliveredNotifications()
    const settled = notifications.filter((notification) => notification.tag && tags.includes(notification.tag))
    if (settled.length > 0) await PushNotifications.removeDeliveredNotifications({ notifications: settled })
  })
}

/** The handle Android files a table's invitation under — and cancels it by. */
export const duelPushTag = (table: string) => `duel:${table}`

/**
 * Takes down the duel notifications whose table no longer waits. The server
 * sends a silent message for that (`duel_cancel`), but a phone that was off, or
 * an app that missed it, would keep a dead invitation in its tray: this redraws
 * the line every time the game reads its invitations, or wakes up.
 */
export function clearDuelPushes(open: readonly string[]): void {
  if (!pushReady) return
  const kept = new Set(open.map(duelPushTag))
  quietly(async () => {
    const { notifications } = await PushNotifications.getDeliveredNotifications()
    const stale = notifications.filter((notification) => {
      const tag = notification.tag
      return tag !== undefined && tag.startsWith('duel:') && !kept.has(tag)
    })
    if (stale.length > 0) await PushNotifications.removeDeliveredNotifications({ notifications: stale })
  })
}

/**
 * Where the sign-in session lives on the phone. A WebView's localStorage is a
 * cache the system may reclaim, and losing it silently turns a player back
 * into a fresh anonymous one; the app's own preferences are kept until
 * uninstall. In a browser, undefined leaves Supabase on localStorage.
 */
export function authStorage(): {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
} | undefined {
  if (!native) return undefined
  const legacy = {
    get: (key: string) => {
      try {
        return localStorage.getItem(key)
      } catch {
        return null
      }
    },
    drop: (key: string) => {
      try {
        localStorage.removeItem(key)
      } catch {
        /* nothing to drop */
      }
    },
  }
  return {
    async getItem(key) {
      try {
        const { value } = await Preferences.get({ key })
        if (value !== null) return value
        // Builds before 1.3 kept the session in localStorage: carried over once.
        const old = legacy.get(key)
        if (old !== null) await Preferences.set({ key, value: old })
        return old
      } catch {
        return legacy.get(key)
      }
    },
    async setItem(key, value) {
      try {
        await Preferences.set({ key, value })
      } catch {
        /* the session stays in memory until the next launch */
      }
    },
    // The legacy copy goes too: otherwise it would bring a signed-out session back.
    async removeItem(key) {
      legacy.drop(key)
      try {
        await Preferences.remove({ key })
      } catch {
        /* nothing stored, nothing to remove */
      }
    },
  }
}

const googleClientId = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID
let googleStarted: Promise<void> | null = null

/**
 * Google refuses its sign-in page inside a WebView: the phone asks the system
 * account picker. A browser opens Google's page in a popup that comes back to
 * `google.html` rather than to Supabase, whose project domain Google would
 * otherwise name on its consent screen. Both need the web client id, and its
 * redirect URIs must list that page for every origin the game is served from.
 */
export function googleSignInSupported(): boolean {
  return Boolean(googleClientId)
}

/**
 * The ID token of the Google account the player picks, bound to `nonce` (the
 * hash Supabase will check against the raw nonce). Null when they close the
 * picker, have no account on the phone, or the plugin fails.
 */
export async function googleIdToken(nonce: string, quiet = false): Promise<string | null> {
  if (!googleSignInSupported()) return null
  try {
    // Fetched at the first sign-in: its providers weigh 40 kB the home screen never needs.
    const { SocialLogin } = await import('@capgo/capacitor-social-login')
    googleStarted ??= SocialLogin.initialize({
      google: {
        webClientId: googleClientId,
        mode: 'online',
        ...(native ? {} : { redirectUrl: new URL('google.html', location.origin + import.meta.env.BASE_URL).href }),
      },
    }).catch(
      (error: unknown) => {
        googleStarted = null
        throw error
      },
    )
    await googleStarted
    // No `scopes`: email and profile are already the defaults, and on Android
    // any scope at all is refused before the picker opens unless MainActivity
    // is rewritten for the plugin.
    // Quiet: the system's small sheet, which picks the phone's only account by itself.
    const options = quiet ? { nonce, style: 'bottom' as const, autoSelectEnabled: true } : { nonce }
    const { result } = await SocialLogin.login({ provider: 'google', options })
    return 'idToken' in result ? result.idToken : null
  } catch {
    return null
  }
}

export type ShareOutcome = 'shared' | 'copied' | 'failed'

/**
 * The phone's share sheet. A browser without the Web Share API gets the text
 * on its clipboard instead; a sheet closed without choosing counts as shared,
 * since nothing is left to tell the player.
 */
export async function shareText(text: string): Promise<ShareOutcome> {
  try {
    if (native) {
      await Share.share({ text }).catch(() => {})
      return 'shared'
    }
    if (navigator.share) {
      await navigator.share({ text }).catch(() => {})
      return 'shared'
    }
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}

/** Our own plugin (`ShareImagePlugin.java`), Android only. */
const ShareImage = registerPlugin<{
  share(options: { png: string; text: string; title: string }): Promise<void>
  apps(options: { packages: string[] }): Promise<{ installed: string[] }>
  send(options: { package: string; text: string }): Promise<void>
}>('ShareImage')

/**
 * Which of these Android packages the phone has (`sms` for its SMS app);
 * null off the phone, where no app is reached by its package.
 */
export async function installedApps(packages: readonly string[]): Promise<ReadonlySet<string> | null> {
  if (!native) return null
  try {
    const { installed } = await ShareImage.apps({ packages: [...packages] })
    return new Set(installed)
  } catch {
    return null
  }
}

/** A line of text straight into one app, without the share sheet; false when it could not open. */
export async function sendToApp(pkg: string, text: string): Promise<boolean> {
  if (!native) return false
  try {
    await ShareImage.send({ package: pkg, text })
    return true
  } catch {
    return false
  }
}

/**
 * A result card and its line of text, to the share sheet: the phone's own,
 * or a browser's Web Share when it takes files. Null where neither can carry
 * a picture, so the caller shares the text alone.
 */
export async function shareImage(png: Blob, text: string, title: string): Promise<ShareOutcome | null> {
  try {
    if (native) {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(png)
      })
      await ShareImage.share({ png: data, text, title })
      return 'shared'
    }
    const file = new File([png], 'lettre-minute.png', { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text, title }).catch(() => {})
      return 'shared'
    }
    return null
  } catch {
    return null
  }
}

/**
 * Each address Android opens the game by — an open challenge's link,
 * `lettreminute://defi/<code>` — the one that launched it included.
 */
export function onAppLink(onLink: (url: string) => void): () => void {
  if (!native) return () => {}
  let live = true
  NativeApp.getLaunchUrl()
    .then((launch) => live && launch?.url && onLink(launch.url))
    .catch(() => {})
  const handle = NativeApp.addListener('appUrlOpen', ({ url }) => live && onLink(url))
  return () => {
    live = false
    handle.then((listener) => listener.remove()).catch(() => {})
  }
}

/** Our own plugin (`InstallReferrerPlugin.java`), Android only. */
const InstallReferrer = registerPlugin<{ read(): Promise<{ referrer: string }> }>('InstallReferrer')
const REFERRER_READ = 'install-referrer-read'

const CLIPBOARD_READ = 'invite-clipboard-read'

/**
 * What an install keeps of the invitation page, read once each: the Play
 * referrer its store link carried (`ref=…`), and the clipboard its buttons
 * filled (`LM-…`), which survives an install that went round the store link.
 */
export function onInstallTraces(onTrace: (text: string) => void): () => void {
  if (!native) return () => {}
  let live = true
  const once = (key: string, read: () => Promise<string>) =>
    Preferences.get({ key })
      .then(async ({ value }) => {
        if (value) return
        const text = await read()
        await Preferences.set({ key, value: '1' })
        if (live && text) onTrace(text)
      })
      .catch(() => {})
  if (Capacitor.getPlatform() === 'android') once(REFERRER_READ, async () => (await InstallReferrer.read()).referrer)
  once(CLIPBOARD_READ, async () => (await Clipboard.read()).value)
  return () => {
    live = false
  }
}

/** Our own plugin (`ReviewPlugin.java`), Android only. */
const Review = registerPlugin<{ prepare(): Promise<{ ready: boolean }>; show(): Promise<void> }>('Review')

/** Readies Google's in-app review sheet; false wherever there is none to show. */
export async function prepareReview(): Promise<boolean> {
  if (!native || Capacitor.getPlatform() !== 'android') return false
  try {
    return (await Review.prepare()).ready
  } catch {
    return false
  }
}

/** Opens the sheet readied by `prepareReview`. Google may show nothing, and never says which. */
export async function showReview(): Promise<void> {
  if (!native) return
  await Review.show().catch(() => {})
}

/**
 * Whether the Play Store has a newer build than the one running. Both checks
 * matter: `updateAvailability` can lag `availableVersionCode` right after a
 * release, before the store has finished flagging installs as outdated.
 */
export async function storeUpdateAvailable(): Promise<boolean> {
  if (!native) return false
  try {
    const info = await AppUpdate.getAppUpdateInfo()
    if (info.updateAvailability === AppUpdateAvailability.UPDATE_AVAILABLE) return true
    if (!info.availableVersionCode) return false
    return Number(info.availableVersionCode) > Number(info.currentVersionCode)
  } catch {
    return false
  }
}

/** Sends the player to the Play Store listing to install the pending update. */
export function openStoreUpdate(): Promise<void> {
  if (!native) return Promise.resolve()
  return AppUpdate.openAppStore().catch(() => {})
}

/**
 * Our own plugin (`PlayGamesPlugin.java`): Play Games achievements and events.
 * Android only, and silent for a player the SDK did not sign in — the calls
 * then do nothing, and the next run tries again.
 */
const PlayGames = registerPlugin<{
  unlock(options: { ids: string[] }): Promise<{ signedIn: boolean }>
  increment(options: { id: string; steps: number }): Promise<{ signedIn: boolean }>
  showAchievements(): Promise<{ signedIn: boolean }>
  player(): Promise<{ signedIn: boolean; name?: string }>
}>('PlayGames')

const playGamesReady = native && Capacitor.getPlatform() === 'android'

export function playGamesUnlock(ids: readonly string[]): void {
  if (playGamesReady && ids.length > 0) quietly(() => PlayGames.unlock({ ids: [...ids] }))
}

export function playGamesIncrement(id: string, steps: number): void {
  if (playGamesReady && steps > 0) quietly(() => PlayGames.increment({ id, steps }))
}

/** The Play Games gamer name of the player the SDK signed in, or null. */
export async function playGamesPlayer(): Promise<string | null> {
  if (!playGamesReady) return null
  try {
    const { signedIn, name } = await PlayGames.player()
    return signedIn ? (name ?? '') : null
  } catch {
    return null
  }
}
