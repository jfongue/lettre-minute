import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LOCALES } from '../src/i18n'
import { INVITE_LANGS, invitePageIn } from './invite-pages'

const source = readFileSync('invite.html', 'utf8')

describe('invitePageIn', () => {
  it('covers every language of the game, each with its picture', () => {
    expect(['fr', ...INVITE_LANGS].sort()).toEqual(LOCALES.map((locale) => locale.id).sort())
    for (const lang of ['fr', ...INVITE_LANGS]) expect(existsSync(`public/invite/card-${lang}.png`)).toBe(true)
  })

  it('puts the preview in the language and leaves the rest of the page alone', () => {
    const page = invitePageIn(source, 'de')
    expect(page).toContain('<html lang="de">')
    expect(page).toContain('og:title" content="Spiel Letter Minute"')
    expect(page).toContain('/lettre-minute/invite/card-de.png"')
    expect(page).not.toMatch(/content="[^"]*(Viens|Lettre Minute|lettre, un)/)
    expect(page.slice(page.indexOf('<style>'))).toBe(source.slice(source.indexOf('<style>')))
  })
})
