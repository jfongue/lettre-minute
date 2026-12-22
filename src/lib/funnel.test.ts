import { describe, expect, it } from 'vitest'
import { createFunnel, type FunnelEvent } from './funnel'

type Body = { meta: { sdk: unknown; session: { id: string; attributes: Record<string, string> } }; events: FunnelEvent[] }

function harness() {
  const bodies: Body[] = []
  let t = 0
  const funnel = createFunnel({
    app: { name: 'lettre-minute', version: '1.0.0', environment: 'test' },
    sessionId: 'abc',
    origin: 'https://games.crazygames.com',
    now: () => (t += 100),
    clock: () => new Date('2026-12-21T12:00:00Z'),
    send: (body) => bodies.push(JSON.parse(body) as Body),
  })
  const names = () => bodies.flatMap((body) => body.events.map((event) => event.name))
  return { funnel, bodies, names }
}

describe('funnel', () => {
  it('holds the boot steps until the home screen, then sends them together', () => {
    const { funnel, bodies } = harness()
    funnel.step('sdk')
    funnel.step('render')
    expect(bodies).toHaveLength(0)
    funnel.step('home', { newcomer: true })
    expect(bodies).toHaveLength(1)
    expect(bodies[0].events.map((event) => event.name)).toEqual(['sdk', 'render', 'home'])
    expect(bodies[0].events[2].attributes).toMatchObject({ newcomer: 'true', run: '0' })
  })

  it('sends each step once, but every run its own countdown, clock, first word and recap', () => {
    const { funnel, names, bodies } = harness()
    funnel.step('home')
    funnel.step('home')
    for (let run = 0; run < 2; run++) {
      funnel.step('countdown')
      funnel.step('playing')
      funnel.step('word')
      funnel.step('word')
      funnel.step('over', { score: 12 })
    }
    expect(names()).toEqual(['home', 'countdown', 'playing', 'word', 'over', 'countdown', 'playing', 'word', 'over'])
    expect(bodies.at(-1)!.events.at(-1)!.attributes).toMatchObject({ run: '2', score: '12' })
  })

  it('names the last step reached when the page hides', () => {
    const { funnel, bodies } = harness()
    funnel.step('home')
    funnel.step('lesson')
    funnel.step('leave')
    expect(bodies.at(-1)!.events.map((event) => [event.name, event.attributes.last])).toEqual([
      ['lesson', undefined],
      ['leave', 'lesson'],
    ])
  })

  it('names its SDK and carries the context it was given', () => {
    const { funnel, bodies } = harness()
    funnel.setContext({ platform: 'crazygames', lang: 'en' })
    funnel.step('home')
    expect(bodies[0].meta.sdk).toBeTruthy()
    expect(bodies[0].meta.session).toEqual({ id: 'abc', attributes: { platform: 'crazygames', lang: 'en' } })
  })

  it('sends every note at once, without moving the step a leave names', () => {
    const { funnel, names, bodies } = harness()
    funnel.step('home')
    funnel.note('offer', { what: 'spy' })
    funnel.note('offer', { what: 'spy' })
    funnel.step('leave')
    expect(names()).toEqual(['home', 'offer', 'offer', 'leave'])
    expect(bodies[1].events[0].attributes).toMatchObject({ what: 'spy' })
    expect(bodies.at(-1)!.events[0].attributes.last).toBe('home')
  })
})
