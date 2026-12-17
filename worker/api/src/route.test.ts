import { describe, expect, it } from 'vitest'
import { cacheKeyOf, claimsOf, needsBody, roleOf, routeOf } from './route'

const TABLE = '0b7f6d2e-3c1a-4e5b-9a8d-1f2e3d4c5b6a'

function jwt(claims: object): string {
  const part = btoa(JSON.stringify(claims)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `Bearer xx.${part}.sig`
}

describe('routeOf', () => {
  it('caches the reads every device makes at launch', () => {
    expect(routeOf('GET', '/rest/v1/game_config', '?select=key,value', null)).toEqual({ kind: 'cached', seconds: 300 })
    expect(routeOf('GET', '/rest/v1/word_popularity', '?select=word&lang=eq.de', null).kind).toBe('cached')
    expect(routeOf('POST', '/rest/v1/rpc/leaderboard_board', '', { p_board: 'day' })).toEqual({ kind: 'cached', seconds: 60 })
  })

  it('caches the community words only', () => {
    expect(routeOf('GET', '/rest/v1/dictionary_words', '?select=word&source=eq.community&limit=10', null).kind).toBe('cached')
    expect(routeOf('GET', '/rest/v1/dictionary_words', '?select=word', null).kind).toBe('proxy')
  })

  it('never caches what depends on the caller', () => {
    expect(routeOf('GET', '/rest/v1/profiles', '?select=*', null).kind).toBe('proxy')
    expect(routeOf('POST', '/rest/v1/rpc/leaderboard_stat', '', { p_stat: 'best' }).kind).toBe('proxy')
    expect(routeOf('POST', '/rest/v1/rpc/challenge_preview', '', { p_code: 'ABC' }).kind).toBe('proxy')
    expect(routeOf('POST', '/rest/v1/game_config', '', {}).kind).toBe('proxy')
  })

  it('sends a duel table’s reads to its object, and marks its writes', () => {
    expect(routeOf('POST', '/rest/v1/rpc/duel_sync', '', { p_table: TABLE, p_after: 4 })).toEqual({ kind: 'duel_sync', table: TABLE, after: 4 })
    expect(routeOf('POST', '/rest/v1/rpc/duel_seen', '', { p_table: TABLE })).toEqual({ kind: 'duel_seen', table: TABLE })
    expect(routeOf('POST', '/rest/v1/rpc/duel_move', '', { p_table: TABLE })).toEqual({ kind: 'duel_write', table: TABLE, moves: true })
    expect(routeOf('POST', '/rest/v1/rpc/duel_ready', '', { p_table: TABLE })).toEqual({ kind: 'duel_write', table: TABLE, moves: false })
    expect(routeOf('POST', '/rest/v1/rpc/duel_pulse', '', { p_table: TABLE }).kind).toBe('proxy')
  })

  it('leaves alone a duel call without a table', () => {
    expect(routeOf('POST', '/rest/v1/rpc/duel_sync', '', { p_table: 'nope' }).kind).toBe('proxy')
    expect(routeOf('POST', '/rest/v1/rpc/duel_queue_poll', '', { p_lang: 'fr' }).kind).toBe('proxy')
  })

  it('reads a body only when it may route the request', () => {
    expect(needsBody('POST', '/rest/v1/rpc/duel_move')).toBe(true)
    expect(needsBody('POST', '/rest/v1/rpc/leaderboard_board')).toBe(true)
    expect(needsBody('POST', '/rest/v1/rpc/push_run')).toBe(false)
    expect(needsBody('POST', '/auth/v1/token')).toBe(false)
  })
})

describe('claims', () => {
  it('reads the role and subject of a token', () => {
    expect(claimsOf(jwt({ sub: 'u', role: 'authenticated', exp: 9 }))).toEqual({ sub: 'u', role: 'authenticated', exp: 9 })
    expect(roleOf(jwt({ role: 'anon' }))).toBe('anon')
    expect(roleOf(null)).toBe('anon')
    expect(roleOf('Bearer garbage')).toBe('anon')
  })
})

describe('cacheKeyOf', () => {
  it('keys on role, PostgREST headers and body', async () => {
    const url = new URL('https://api.example/rest/v1/word_popularity?lang=eq.fr')
    const a = await cacheKeyOf(url, new Headers(), '', 'anon')
    expect(await cacheKeyOf(url, new Headers(), '', 'authenticated')).not.toBe(a)
    expect(await cacheKeyOf(url, new Headers({ range: '0-999' }), '', 'anon')).not.toBe(a)
    expect(await cacheKeyOf(url, new Headers({ 'x-client-info': 'other' }), '', 'anon')).toBe(a)
  })
})
