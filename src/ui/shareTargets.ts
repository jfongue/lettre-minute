/**
 * The messaging apps a challenge's link goes straight to. On the phone, an
 * app is reached by its package and shown only when installed; in a browser,
 * only those with a web address that carries the text.
 */
export type ShareTargetId = 'whatsapp' | 'messenger' | 'sms' | 'telegram' | 'discord'

interface ShareTarget {
  id: ShareTargetId
  /** The first installed one is used; `sms` is the phone's SMS app, whichever it is. */
  packages: readonly string[]
  web?(text: string, link: string): string
}

const encode = encodeURIComponent

export const SHARE_TARGETS: readonly ShareTarget[] = [
  { id: 'whatsapp', packages: ['com.whatsapp', 'com.whatsapp.w4b'], web: (text) => `https://wa.me/?text=${encode(text)}` },
  { id: 'messenger', packages: ['com.facebook.orca'] },
  { id: 'sms', packages: ['sms'] },
  {
    id: 'telegram',
    packages: ['org.telegram.messenger'],
    // Telegram puts the link above the text: the text goes without it.
    web: (text, link) => `https://t.me/share/url?url=${encode(link)}&text=${encode(text.replace(link, '').trim())}`,
  },
  { id: 'discord', packages: ['com.discord'] },
]

export const SHARE_PACKAGES: readonly string[] = SHARE_TARGETS.flatMap((target) => target.packages)

/** A target's way out: the package to send to on the phone, else its web address; null when it has neither. */
export type ShareRoute = { kind: 'app'; pkg: string } | { kind: 'web'; url: string }

/** `installed` is null off the phone. */
export function shareRoute(target: ShareTarget, installed: ReadonlySet<string> | null, text: string, link: string): ShareRoute | null {
  if (installed) {
    const pkg = target.packages.find((name) => installed.has(name))
    return pkg ? { kind: 'app', pkg } : null
  }
  return target.web ? { kind: 'web', url: target.web(text, link) } : null
}

export function availableTargets(installed: ReadonlySet<string> | null): ShareTarget[] {
  return SHARE_TARGETS.filter((target) => shareRoute(target, installed, '', '') !== null)
}
