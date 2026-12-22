import { describe, expect, it } from 'vitest'
import { parseBackend } from './backend'

const KEY = 'eyJhbGciOiJIUzI1NiJ9.anon-key-long-enough'

describe('parseBackend', () => {
  it("reads an empty page as the build's own server", () => {
    expect(parseBackend({})).toBeNull()
  })
  it('reads a moved server, without its trailing slash', () => {
    expect(parseBackend({ url: 'https://api.fongue.net/', anonKey: KEY })).toEqual({ url: 'https://api.fongue.net', anonKey: KEY })
  })
  it('refuses what would leak the session or break the client', () => {
    expect(parseBackend({ url: 'http://api.fongue.net', anonKey: KEY })).toBeUndefined()
    expect(parseBackend({ url: 'not a url', anonKey: KEY })).toBeUndefined()
    expect(parseBackend({ url: 'https://api.fongue.net' })).toBeUndefined()
    expect(parseBackend({ url: 'https://api.fongue.net', anonKey: 'short' })).toBeUndefined()
    expect(parseBackend({ url: 'https://api.example.org', anonKey: KEY })).toBeUndefined()
    expect(parseBackend({ url: 'https://evilfongue.net', anonKey: KEY })).toBeUndefined()
    expect(parseBackend({ url: 'https://fongue.net.example.org', anonKey: KEY })).toBeUndefined()
    expect(parseBackend({ url: 'https://fongue.net@example.org', anonKey: KEY })).toBeUndefined()
    expect(parseBackend(null)).toBeUndefined()
    expect(parseBackend([])).toBeUndefined()
  })
})
