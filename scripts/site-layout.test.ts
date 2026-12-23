import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { layOut } from './site-layout'

it('puts the invitation at the root and the game under /play, once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'site-layout-'))
  const read = (name: string) => readFileSync(join(dir, name), 'utf8')
  const game = readFileSync('index.html', 'utf8')
  writeFileSync(join(dir, 'index.html'), game)
  for (const [name, from] of [['invite.html', 'invite.html'], ['manifest.webmanifest', 'public/manifest.webmanifest']] as const)
    writeFileSync(join(dir, name), readFileSync(from))
  layOut(dir)
  expect(read('play.html')).toBe(game)
  expect(read('play/index.html')).toBe(game)
  expect(read('index.html')).toContain('id="invite"')
  expect(read('index.html')).toContain("location.replace('/play'")
  expect(read('invite.html')).not.toContain("'/play'")
  expect(JSON.parse(read('manifest.webmanifest')).start_url).toBe('/play')
  expect(() => layOut(dir)).toThrow()
})
