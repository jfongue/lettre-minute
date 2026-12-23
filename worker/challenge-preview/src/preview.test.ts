import { describe, expect, it } from 'vitest'
import { fr } from '../../../src/i18n/fr'
import { en } from '../../../src/i18n/en'
import { de } from '../../../src/i18n/de'
import { es } from '../../../src/i18n/es'
import { it as italian } from '../../../src/i18n/it'
import { nl } from '../../../src/i18n/nl'
import { pt } from '../../../src/i18n/pt'
import { challengeUrl } from '../../../src/state/challengeLink'
import { fromOf, inviteUrl, isCrawler, ogPage, routeOf, TEXTS, titleOf } from './preview'

const link = (query: string) => new URL(`https://defi.example/defi/ABC234${query}`)

describe('routeOf', () => {
  it('reads the code from every shape of link', () => {
    for (const path of ['/defi/ABC234', '/d/abc234', '/ABC234', '/?d=ABC234', '/?defi=abc234', '/defi/ABC234/', '/defi/ABC234?de=X&l=en'])
      expect(routeOf(new URL(`https://defi.example${path}`))).toEqual({ code: 'ABC234' })
  })

  it('refuses what no challenge could be called', () => {
    for (const path of ['/', '/defi/ABC10O', '/defi/ABC2345', '/favicon.ico']) expect(routeOf(new URL(`https://defi.example${path}`))).toBeNull()
  })
})

describe('isCrawler', () => {
  it('knows the chat apps’ preview robots and lets people through', () => {
    expect(isCrawler('WhatsApp/2.23.20.0 A')).toBe(true)
    expect(isCrawler('Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)')).toBe(true)
    expect(isCrawler('facebookexternalhit/1.1;line/13.21.0')).toBe(true)
    expect(isCrawler('TelegramBot (like TwitterBot)')).toBe(true)
    expect(isCrawler('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBe(false)
    expect(isCrawler(null)).toBe(false)
  })
})

describe('the title', () => {
  it('invites to play with the sharer, in the challenge’s language', () => {
    expect(titleOf(link('?de=J%C3%A9r%C3%A9my&l=fr'))).toBe('Viens jouer à Lettre Minute avec Jérémy')
    expect(titleOf(link('?de=Sam&l=en'))).toBe('Come play Letter Minute with Sam')
    expect(titleOf(link('?de=Sam&l=xx'))).toBe('Come play Letter Minute with Sam')
  })

  it('reads the link the game builds', () => {
    const url = new URL(challengeUrl('ABC234', { from: 'Jérémy D.', lang: 'it' }, 'https://defi.example'))
    expect(routeOf(url)).toEqual({ code: 'ABC234' })
    expect(titleOf(url)).toBe('Vieni a giocare a Lettera Minuto con Jérémy D.')
  })

  it('invites alone without a name, or with the anonymous one', () => {
    expect(titleOf(link('?l=fr'))).toBe('Viens jouer à Lettre Minute')
    expect(titleOf(link(''))).toBe('Come play Letter Minute')
    expect(titleOf(link('?de=Anonyme&l=fr'))).toBe('Viens jouer à Lettre Minute')
    expect(fromOf(link(`?de=${'x'.repeat(60)}`))).toHaveLength(24)
  })

  it('names the game as the game does', () => {
    const names = { fr, en, de, es, it: italian, nl, pt }
    for (const [lang, messages] of Object.entries(names)) expect(TEXTS[lang]!.appName).toBe(messages.appName.join(' '))
  })
})

describe('the page', () => {
  it('escapes a name typed by a player', () => {
    const html = ogPage({
      title: titleOf(link('?de=%22x%22%20%26%20<b>&l=fr')),
      description: 'd',
      url: 'https://defi.example/defi/ABC234',
      image: 'https://example.org/invite-card.png',
      lang: 'fr',
      appName: 'Lettre Minute',
      invite: inviteUrl('https://example.org/invite.html', 'ABC234'),
    })
    expect(html).toContain('avec &quot;x&quot; &amp; b')
    expect(html).not.toContain('<b>')
    expect(html).toContain('<meta property="og:image:width" content="1200">')
    expect(html).toContain('href="https://example.org/invite.html?d=ABC234"')
  })
})
