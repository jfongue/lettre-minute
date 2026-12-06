import { describe, expect, it } from 'vitest'
import { availableTargets, SHARE_TARGETS, shareRoute } from './shareTargets'

const target = (id: string) => SHARE_TARGETS.find((one) => one.id === id)!
const LINK = 'https://lettreminute.app/defi/ABC234'
const TEXT = `Je te défie ! ${LINK}`

describe('shareTargets', () => {
  it('shows on the phone only the apps it has, SMS included', () => {
    const ids = availableTargets(new Set(['com.whatsapp.w4b', 'sms'])).map((one) => one.id)
    expect(ids).toEqual(['whatsapp', 'sms'])
  })

  it('sends to the first installed package of an app', () => {
    expect(shareRoute(target('whatsapp'), new Set(['com.whatsapp.w4b']), TEXT, LINK)).toEqual({ kind: 'app', pkg: 'com.whatsapp.w4b' })
  })

  it('keeps in a browser only the apps a web address reaches', () => {
    expect(availableTargets(null).map((one) => one.id)).toEqual(['whatsapp', 'telegram'])
  })

  it('carries the whole text to WhatsApp, and the link apart to Telegram', () => {
    expect(shareRoute(target('whatsapp'), null, TEXT, LINK)).toEqual({ kind: 'web', url: `https://wa.me/?text=${encodeURIComponent(TEXT)}` })
    expect(shareRoute(target('telegram'), null, TEXT, LINK)).toEqual({
      kind: 'web',
      url: `https://t.me/share/url?url=${encodeURIComponent(LINK)}&text=${encodeURIComponent('Je te défie !')}`,
    })
  })
})
