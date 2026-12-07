import { describe, expect, it } from 'vitest'
import { dayOf, isDay } from './calendar'

describe('the calendar', () => {
  it('turns over at midnight UTC', () => {
    expect(dayOf(Date.parse('2026-10-08T23:59:59Z'))).toBe('2026-10-08')
    expect(dayOf(Date.parse('2026-10-09T00:00:00Z'))).toBe('2026-10-09')
  })

  it('names every day of two centuries as the platform calendar does', () => {
    const DAY = 24 * 60 * 60 * 1000
    for (let at = Date.parse('1950-01-01T12:00:00Z'); at < Date.parse('2150-01-01Z'); at += DAY) {
      const day = new Date(at).toISOString().slice(0, 10)
      expect(dayOf(at)).toBe(day)
      expect(isDay(day)).toBe(true)
    }
    expect(isDay('2026-02-29')).toBe(false)
    expect(isDay('2028-02-29')).toBe(true)
  }, 30_000)

  it('only takes real days', () => {
    expect(isDay('2026-10-08')).toBe(true)
    expect(isDay('2026-02-30')).toBe(false)
    expect(isDay('2026-10-8')).toBe(false)
    expect(isDay(20261008)).toBe(false)
  })
})
