/**
 * Lays the web build out as minute.fongue.net serves it (publish-web.sh): the
 * invitation page at the root, which leads to Android and to the portal, and
 * the game itself, for debugging, under /play. Done on the published copy only:
 * the Android app is the same build and opens its own index.html.
 *
 *   node --experimental-strip-types scripts/site-layout.ts <build folder>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// What used to land on the game at the root still does: the merchant's return
// (?premium), a challenge kept by the web version (?defi=), a mail's or the
// debug board's fragment. Before anything is drawn.
const FORWARD =
  "<script>if (location.hash || /[?&](defi|premium)\\b/.test(location.search)) location.replace('/play' + location.search + location.hash)</script>"

export function rootPage(invite: string): string {
  if (!invite.includes('</title>')) throw new Error('invite.html : </title> introuvable')
  return invite.replace('</title>', () => `</title>\n    ${FORWARD}`)
}

export function layOut(dir: string): void {
  const read = (name: string) => readFileSync(join(dir, name), 'utf8')
  const game = read('index.html')
  const invite = read('invite.html')
  // Laid out twice, the invitation page would take the game's place.
  if (!game.includes('id="root"')) throw new Error(`${dir}/index.html n'est pas la page du jeu`)
  // GitHub Pages answers /play with play.html and /play/ with the folder's page.
  writeFileSync(join(dir, 'play.html'), game)
  mkdirSync(join(dir, 'play'), { recursive: true })
  writeFileSync(join(dir, 'play/index.html'), game)
  writeFileSync(join(dir, 'index.html'), rootPage(invite))
  // Installed from the browser, the game opens on itself, not on the invitation.
  const manifest = JSON.parse(read('manifest.webmanifest')) as Record<string, unknown>
  writeFileSync(join(dir, 'manifest.webmanifest'), JSON.stringify({ ...manifest, start_url: '/play' }, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) layOut(process.argv[2]!)
