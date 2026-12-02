import { describe, expect, it } from 'vitest'
import { cardTree } from './card'
import { descriptionOf, inviteUrl, isCrawler, ogPage, routeOf, titleOf, type Preview } from './preview'

const preview: Preview = {
  code: 'ABC234',
  owner_name: 'Jérémy',
  lang: 'fr',
  category_ids: ['pays', 'couleurs'],
  owner_score: 1234,
  best_score: 1500,
  played: 3,
  finished: false,
}

describe('routeOf', () => {
  it('reads the code from every shape of link', () => {
    for (const path of ['/defi/ABC234', '/d/abc234', '/ABC234', '/?d=ABC234', '/?defi=abc234', '/defi/ABC234/'])
      expect(routeOf(new URL(`https://defi.example${path}`))).toEqual({ code: 'ABC234', image: false })
    expect(routeOf(new URL('https://defi.example/defi/ABC234.png?v=1'))).toEqual({ code: 'ABC234', image: true })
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

describe('the page', () => {
  it('names who challenges and the score to beat, in the challenge’s language', () => {
    expect(titleOf(preview, 'Lettre Minute')).toBe('Jérémy te défie · 1 234 pts à battre')
    expect(titleOf({ ...preview, lang: 'en', owner_name: 'Anonyme' }, 'Letter Minute')).toBe('A challenge awaits you · 1,234 pts to beat')
    expect(titleOf({ ...preview, owner_score: null, best_score: null }, 'Lettre Minute')).toBe('Jérémy te défie · Lettre Minute')
  })

  it('lists the categories, and says when the challenge is over', () => {
    expect(descriptionOf(preview, ['Pays', 'Couleurs'])).toBe('Pays · Couleurs — 3 joueurs l’ont déjà relevé')
    expect(descriptionOf({ ...preview, finished: true }, ['Pays'])).toBe('Ce défi est terminé.')
  })

  it('escapes a name typed by a player', () => {
    const html = ogPage({
      title: titleOf({ ...preview, owner_name: '<b>"x"</b>' }, 'Lettre Minute'),
      description: 'd',
      url: 'https://defi.example/defi/ABC234',
      image: 'https://defi.example/defi/ABC234.png',
      lang: 'fr',
      appName: 'Lettre Minute',
      invite: inviteUrl('https://example.org/invite.html', 'ABC234'),
    })
    expect(html).toContain('&lt;b&gt;&quot;x&quot;&lt;/b&gt;')
    expect(html).not.toContain('<b>')
    expect(html).toContain('<meta property="og:image:width" content="1200">')
    expect(html).toContain('href="https://example.org/invite.html?d=ABC234"')
  })
})

describe('the picture', () => {
  it('says who challenges, the score and the categories', () => {
    const text = JSON.stringify(
      cardTree({
        appName: ['Lettre', 'Minute'],
        lead: ['', ' te défie'],
        owner: 'Jérémy',
        leadAnonymous: 'Un défi t’attend',
        points: '1 234',
        pts: 'pts',
        inSeconds: 'à battre en 60 secondes',
        categories: ['Pays', 'Couleurs'],
        footer: '3 joueurs l’ont déjà relevé',
      }),
    )
    for (const part of ['LETTRE MINUTE', 'Jérémy', 'te défie', '1 234', 'Pays', 'Couleurs', '3 joueurs']) expect(text).toContain(part)
  })
})
