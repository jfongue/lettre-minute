import { describe, expect, it } from 'vitest'
import { edgeSeconds, originUrl, siteLocation } from './site'

const ORIGIN = 'https://jfongue.github.io/lettre-minute'
const SITE = new URL('https://minute.fongue.net/invite.html?d=ABC')

describe('site relay', () => {
  it('asks GitHub Pages for the same file under the project path', () => {
    expect(originUrl(ORIGIN, SITE)).toBe('https://jfongue.github.io/lettre-minute/invite.html?d=ABC')
    expect(originUrl(ORIGIN + '/', new URL('https://minute.fongue.net/'))).toBe('https://jfongue.github.io/lettre-minute/')
    expect(originUrl(ORIGIN, new URL('https://minute.fongue.net/backend.json'))).toBe('https://jfongue.github.io/lettre-minute/backend.json')
  })

  it('sends GitHub’s own redirects back to the site', () => {
    expect(siteLocation(ORIGIN, SITE, 'https://jfongue.github.io/lettre-minute/invite/')).toBe('https://minute.fongue.net/invite/')
    expect(siteLocation(ORIGIN, SITE, '/lettre-minute/invite/')).toBe('https://minute.fongue.net/invite/')
    expect(siteLocation(ORIGIN, SITE, 'https://jfongue.github.io/lettre-minute')).toBe('https://minute.fongue.net/')
  })

  it('leaves other redirects alone', () => {
    expect(siteLocation(ORIGIN, SITE, 'https://play.google.com/store')).toBe('https://play.google.com/store')
    expect(siteLocation(ORIGIN, SITE, 'https://jfongue.github.io/other/')).toBe('https://jfongue.github.io/other/')
    expect(siteLocation(ORIGIN, SITE, null)).toBeNull()
  })

  it('keeps a publication visible within a minute', () => {
    expect(edgeSeconds(200)).toBe(60)
    expect(edgeSeconds(404)).toBe(10)
    expect(edgeSeconds(301)).toBe(0)
  })
})
