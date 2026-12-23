import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  challengeCodeIn,
  challengeUrl,
  clippedCode,
  guestPlayed,
  rememberGuestPlayed,
  keepBareCode,
  keepChallengeCode,
  loadChallengeCode,
  rememberSeenPlayers,
  seenPlayers,
  sharerName,
} from './challengeLink'

describe('challengeCodeIn', () => {
  it('reads a code from every way it travels', () => {
    expect(challengeCodeIn('lettreminute://defi/K7X2Q9')).toBe('K7X2Q9')
    expect(challengeCodeIn('defi=K7X2Q9')).toBe('K7X2Q9')
    expect(challengeCodeIn('utm_source=x&defi=k7x2q9')).toBe('K7X2Q9')
    expect(challengeCodeIn('https://jfongue.github.io/lettre-minute/invite.html?d=K7X2Q9')).toBe('K7X2Q9')
    expect(challengeCodeIn('Défi Lettre Minute : LM-D-K7X2Q9')).toBe('K7X2Q9')
    expect(challengeCodeIn(challengeUrl('K7X2Q9'))).toBe('K7X2Q9')
    expect(challengeCodeIn(clippedCode('K7X2Q9'))).toBe('K7X2Q9')
  })

  it('leads through the preview Worker once its address is set, and reads back from it', () => {
    expect(challengeUrl('K7X2Q9', { from: 'Jérémy' }, '')).toBe('https://jfongue.github.io/lettre-minute/invite.html?d=K7X2Q9')
    expect(challengeUrl('K7X2Q9', {}, 'https://defi.example.org/')).toBe('https://defi.example.org/defi/K7X2Q9')
    expect(challengeUrl('K7X2Q9', { from: 'Jérémy D.', lang: 'fr' }, 'https://defi.example.org')).toBe(
      'https://defi.example.org/defi/K7X2Q9?de=J%C3%A9r%C3%A9my+D.&l=fr',
    )
    expect(challengeCodeIn(challengeUrl('K7X2Q9', { from: 'Jérémy', lang: 'fr' }, 'https://defi.example.org'))).toBe('K7X2Q9')
  })

  it('leads to the page whose preview speaks the challenge’s language', () => {
    const page = (lang: string) => challengeUrl('K7X2Q9', { lang }, '').split('/').pop()
    expect(page('fr')).toBe('invite.html?d=K7X2Q9')
    expect(page('de')).toBe('invite.de.html?d=K7X2Q9')
    expect(page('pl')).toBe('invite.en.html?d=K7X2Q9')
    expect(challengeCodeIn(challengeUrl('K7X2Q9', { lang: 'de' }, ''))).toBe('K7X2Q9')
  })

  it('keeps a sharer’s name short and harmless', () => {
    expect(sharerName('  <b>Jé\u0000rémy</b>  ')).toBe('bJérémy/b')
    expect(sharerName('x'.repeat(40))).toHaveLength(24)
    expect(sharerName('   ')).toBeNull()
  })

  it('refuses what a code cannot be', () => {
    expect(challengeCodeIn('defi=K7X2O9')).toBeNull()
    expect(challengeCodeIn('defi=K7X2Q')).toBeNull()
    expect(challengeCodeIn('ref=0123456789ab')).toBeNull()
    expect(challengeCodeIn('LM-0123456789ab')).toBeNull()
    expect(challengeCodeIn('BONJ23')).toBeNull()
    expect(challengeCodeIn('')).toBeNull()
    expect(challengeCodeIn(null)).toBeNull()
  })
})

const store = new Map<string, string>()
const memory = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
}

describe('kept codes', () => {
  beforeEach(() => {
    store.clear()
    Object.defineProperty(globalThis, 'localStorage', { value: memory, configurable: true })
  })
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'localStorage')
  })

  it('keeps a well-formed code only', () => {
    expect(keepChallengeCode('nonsense')).toBeNull()
    expect(loadChallengeCode()).toBeNull()
    expect(keepChallengeCode('defi=K7X2Q9')).toBe('K7X2Q9')
    expect(loadChallengeCode()).toBe('K7X2Q9')
  })

  it('keeps the code each way in hands over', () => {
    expect(keepChallengeCode('lettreminute://defi/k7x2q9')).toBe('K7X2Q9')
    expect(keepChallengeCode('?defi=M4R8T2&czy_invite=true')).toBe('M4R8T2')
    expect(keepChallengeCode('LM-D-H3W5Z6')).toBe('H3W5Z6')
    // The portal's parameter arrives already taken out of its link.
    expect(keepBareCode(' 8gfw5u ')).toBe('8GFW5U')
    expect(loadChallengeCode()).toBe('8GFW5U')
  })

  it('takes no bare word from the clipboard for a code', () => {
    expect(keepChallengeCode('bureau')).toBeNull()
    expect(keepBareCode('BUREAU!')).toBeNull()
    expect(loadChallengeCode()).toBeNull()
  })

  it('remembers a guest’s challenges, so that none is rehearsed', () => {
    expect(guestPlayed('a')).toBe(false)
    rememberGuestPlayed('a')
    expect(guestPlayed('a')).toBe(true)
    for (let index = 0; index < 30; index++) rememberGuestPlayed(`c${index}`)
    expect(guestPlayed('a')).toBe(false)
    expect(guestPlayed('c29')).toBe(true)
  })

  it('remembers who stood in a challenge, the latest twenty only', () => {
    expect(seenPlayers('a')).toBeNull()
    rememberSeenPlayers('a', ['p1', 'p2'])
    expect([...seenPlayers('a')!]).toEqual(['p1', 'p2'])
    for (let index = 0; index < 20; index++) rememberSeenPlayers(`c${index}`, ['x'])
    expect(seenPlayers('a')).toBeNull()
    expect(seenPlayers('c19')).not.toBeNull()
  })
})
