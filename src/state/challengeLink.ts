import { WEB_URL } from '../../supabase/functions/invite/mail'
import { isLocale } from '../i18n'

/**
 * An open challenge's code (0133), and every way it reaches the game: the
 * page its link opens (`invite.html?d=…`), which hands it on to the app by
 * Android's own address (`lettreminute://defi/…`), Play's install referrer
 * (`defi=…`) or the clipboard (`LM-D-…`); the portal's invitation parameter
 * (`defi`); the web version's address. Kept on the device until the player
 * answers its card: an install, a tutorial or a sign-in may stand between.
 */
const KEY = 'challenge-code'
const CODE = /^[A-HJ-NP-Z2-9]{6}$/

export function isChallengeCode(text: string): boolean {
  return CODE.test(text)
}

/** The code inside any of the texts that carry one, upper-cased; null when none does. */
export function challengeCodeIn(text: string | null | undefined): string | null {
  if (!text) return null
  const loose = (found: string | null | undefined) => {
    const code = (found ?? '').trim().toUpperCase()
    return CODE.test(code) ? code : null
  }
  const copied = /\bLM-D-([A-Za-z0-9]{6})\b/.exec(text)
  if (copied) return loose(copied[1])
  const path = /(?:^|[/:])defi\/([A-Za-z0-9]{6})(?:$|[/?#])/.exec(text)
  if (path) return loose(path[1])
  const query = text.includes('?') ? text.slice(text.indexOf('?') + 1) : text
  const params = new URLSearchParams(query.split('#')[0])
  return loose(params.get('defi')) ?? loose(params.get('d'))
}

/**
 * The invitation page's copy whose chat preview is in this language
 * (scripts/invite-pages.ts): crawlers run no script, only the address can tell
 * them. The page itself still speaks its visitor's language.
 */
function invitePageOf(lang: string | null | undefined): string {
  if (!lang || lang === 'fr') return 'invite.html'
  return `invite.${isLocale(lang) ? lang : 'en'}.html`
}

/**
 * The link a player shares: the invitation page, which sends each device its
 * own way — or, once deployed, the preview Worker in front of it
 * (`VITE_CHALLENGE_LINK_BASE`, worker/challenge-preview), whose card in a chat
 * app reads « Viens jouer à Lettre Minute avec <from> ». The Worker reads no
 * server: the sharer's name and the challenge's language ride in the link
 * (`de`, `l`), and the invitation page ignores them.
 */
export function challengeUrl(
  code: string,
  sharer: { from?: string | null; lang?: string | null } = {},
  base: string | undefined = import.meta.env.VITE_CHALLENGE_LINK_BASE,
): string {
  const preview = base?.trim().replace(/\/+$/, '')
  if (!preview) return `${WEB_URL}${invitePageOf(sharer.lang)}?d=${code}`
  const params = new URLSearchParams()
  const from = sharerName(sharer.from)
  if (from) params.set('de', from)
  if (sharer.lang && /^[a-z]{2}$/.test(sharer.lang)) params.set('l', sharer.lang)
  const query = params.toString()
  return `${preview}/defi/${code}${query ? `?${query}` : ''}`
}

/** A name fit for a link and a card's title; the Worker trims it the same way. */
export function sharerName(name: string | null | undefined): string | null {
  const clean = (name ?? '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim()
  return clean || null
}

/** What the clipboard keeps for an install that went round the store's link. */
export function clippedCode(code: string): string {
  return `LM-D-${code}`
}

export function loadChallengeCode(): string | null {
  try {
    const code = localStorage.getItem(KEY)
    return code && CODE.test(code) ? code : null
  } catch {
    return null
  }
}

/**
 * Keeps a code arrived inside a text that carries one (a link, a referrer, the
 * clipboard's `LM-D-…`); resolves to it when well formed. A bare code is not
 * read here: a six-letter word copied by chance (« bureau ») would pass for one.
 */
export function keepChallengeCode(text: string | null | undefined): string | null {
  return keepCode(challengeCodeIn(text))
}

/** Keeps a code already taken out of its link: the portal's invitation parameter. */
export function keepBareCode(code: string | null | undefined): string | null {
  const clean = (code ?? '').trim().toUpperCase()
  return keepCode(CODE.test(clean) ? clean : null)
}

function keepCode(code: string | null): string | null {
  if (!code) return null
  try {
    localStorage.setItem(KEY, code)
  } catch {
    // Lost with the storage: the card simply shows this once.
  }
  return code
}

export function clearChallengeCode(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing kept, nothing to forget.
  }
}

/** The web version's `?defi=` or `?d=`, taken off the address once kept. */
export function takeAddressCode(): string | null {
  const query = new URLSearchParams(window.location.search)
  const code = keepChallengeCode(window.location.search)
  if (!code) return null
  query.delete('defi')
  query.delete('d')
  const rest = query.toString()
  window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash)
  return code
}

const SEEN = 'challenge-seen-players'

/**
 * Who stood in a challenge's standings when the player last read them: the
 * others are new, and say so. Kept per challenge on the device, the last
 * twenty challenges only.
 */
export function seenPlayers(id: string): ReadonlySet<string> | null {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Record<string, string[]>
    return all[id] ? new Set(all[id]) : null
  } catch {
    return null
  }
}

export function rememberSeenPlayers(id: string, players: readonly string[]): void {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Record<string, string[]>
    delete all[id]
    const kept = Object.entries(all).slice(-19)
    localStorage.setItem(SEEN, JSON.stringify(Object.fromEntries([...kept, [id, [...players]]])))
  } catch {
    // Everyone reads as known next time: no badge rather than a wrong one.
  }
}

const GUEST_PLAYED = 'challenge-guest-played'

/** A portal's guest has no seat to hold their run: the device remembers they played, so the draw is not rehearsed. */
export function guestPlayed(id: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(GUEST_PLAYED) ?? '[]') as string[]).includes(id)
  } catch {
    return false
  }
}

export function rememberGuestPlayed(id: string): void {
  try {
    const played = (JSON.parse(localStorage.getItem(GUEST_PLAYED) ?? '[]') as string[]).filter((kept) => kept !== id)
    localStorage.setItem(GUEST_PLAYED, JSON.stringify([...played.slice(-29), id]))
  } catch {
    // Unremembered, the guest may try again: no worse than before.
  }
}

/**
 * The game's own page, for a result shared outside any challenge: the
 * invitation page, which leads each device to the game. Null on a portal,
 * whose players stay on its page.
 */
export function gameUrl(portal: boolean): string | null {
  return portal ? null : `${WEB_URL}invite.html`
}
