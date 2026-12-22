import { isNativeApp, rewardedAdsConfigured } from '../lib/native'
import { appHost } from './app'
import { crazyGamesHost } from './crazygames'
import { countStat } from '../lib/clientStats'
import { funnel } from '../lib/funnel'
import type { AdBreak, AdPlacement, Host, Platform } from './host'
import { playgamaHost } from './playgama'
import { y8Host } from './y8'

export type { BannerScreen, Host, Platform } from './host'

/**
 * The build, fixed by Vite's `define` (`vite.config.ts`)
 * and compared as a literal, so the minifier drops the other hosts' code: the
 * Android and web bundle carries no CrazyGames SDK, and the reverse.
 */
const BUILD = import.meta.env.VITE_PLATFORM as 'app' | 'crazygames' | 'playgama' | 'y8'

/** Android and the web are one build: only the phone's shell tells them apart. */
export const PLATFORM: Platform =
  BUILD === 'crazygames'
    ? 'crazygames'
    : BUILD === 'playgama'
      ? 'playgama'
      : BUILD === 'y8'
        ? 'y8'
        : isNativeApp()
          ? 'android'
          : 'web'

const portalHost: Host =
  BUILD === 'crazygames'
    ? crazyGamesHost
    : BUILD === 'playgama'
      ? playgamaHost
      : BUILD === 'y8'
        ? y8Host
        : appHost

/**
 * The host, with what its ads did counted for the run that follows
 * (`src/lib/clientStats.ts`): no screen has to remember to say so, and every
 * version reports the same way.
 */
export const host: Host = Object.assign(Object.create(portalHost) as Host, {
  // Not a copy: Y8's `keepsProgress` is a getter that must keep reading the
  // live sign-in, so the host's own members stay reachable through the prototype.
  midgame: async (adFree: boolean) => {
    const done = await portalHost.midgame(adFree)
    countAd(done)
    return done
  },
  breakAfterRecap: async (adFree: boolean, afterAd?: boolean, announce?: () => Promise<void>) => {
    const done = await portalHost.breakAfterRecap(adFree, afterAd, announce)
    countAd(done)
    return done
  },
  showRewarded: async (placement?: AdPlacement) => {
    const ad = { kind: 'rewarded', place: placement ?? 'other' }
    funnel.note('ad', { ...ad, result: 'asked' })
    const result = await portalHost.showRewarded()
    funnel.note('ad', { ...ad, result })
    countStat(result === 'rewarded' ? 'r' : result === 'skipped' ? 'rs' : 'ru')
    return result
  },
})

function countAd(done: AdBreak): void {
  if (done !== 'none') funnel.note('ad', { kind: 'midgame', result: done })
  if (done === 'shown') countStat('m')
  else if (done === 'unavailable') countStat('mu')
}

/**
 * What the feature table opened, plus what this host opens itself, minus what
 * it cannot carry — save, for a super moderator, the tools it keeps for them.
 */
export function hostFeatures(features: ReadonlySet<string>, superModerator = false): ReadonlySet<string> {
  if (host.closedFeatures.size === 0 && host.openedFeatures.size === 0) return features
  const kept = superModerator ? host.superModeratorFeatures : new Set<string>()
  return new Set([...features, ...host.openedFeatures].filter((id) => !host.closedFeatures.has(id) || kept.has(id)))
}

/**
 * Real-money Premium: the phone's shell through Play Billing, or the web page
 * through its own merchant (`VITE_PREMIUM_WEB`, off unless the merchant is
 * ready — a debug publication must never ask for money by accident).
 * CrazyGames, Playgama and Y8 sell nothing.
 */
export const premiumStoreOpen =
  host.premiumStore && (PLATFORM === 'android' || (PLATFORM === 'web' && import.meta.env.VITE_PREMIUM_WEB === 'true'))

/**
* Rewarded ads: AdMob in the Android shell, the portal's SDK on CrazyGames once
* its build allows them, the Bridge on Playgama, Y8's once its game id is in the build; never the web page. The phone also needs a real AdMob
* unit: without one a release build shows no ad, so nothing is offered.
*/
export const rewardedAdsOpen =
  host.rewardedAds &&
  ((PLATFORM === 'android' && rewardedAdsConfigured()) || PLATFORM === 'crazygames' || PLATFORM === 'playgama' || PLATFORM === 'y8')
