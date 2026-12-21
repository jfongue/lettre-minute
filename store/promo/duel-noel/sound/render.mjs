// The sound score of the Christmas duel promo, laid on the timings of
// ../index.html, then rendered by the game's own sound module (sfx.ts) on a
// driven clock: assets/sfx.wav with the music, assets/sfx-nomusic.wav without.
// cd sound && node render.mjs
import { execSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(new URL('../', import.meta.url))
const puppeteer = require('puppeteer-core')

const window = {}
new Function('window', readFileSync('../assets/race.js', 'utf8'))(window)
const RACE = window.RACE
const TIERS = { courant: 0, 'peu commun': 1, rare: 2, 'très rare': 3 }
const timbre = (shape) => (shape === 'square' ? 'wood' : shape === 'triangle' ? 'glass' : 'marimba')
const q = []

const S2 = 2.6, S3 = 9.6, S4 = 17.2, S5 = 19.9, S6 = 24.9, S7 = 30.3, S8 = 32.9, END = 35.5
const keys = (word, from, step) => [...word].forEach((_, i) => q.push([from + i * step, 'key']))

// Transitions: each wipe is a breath of air that lands.
for (const at of [S2, S4, S5, S6, S7, S8]) q.push([at - 0.2, 'drawer', true])

// 1 · the hook: three lines, then the letter in its shape.
q.push([0, 'music', 'menu'])
;[0.3, 0.6, 0.9].forEach((at, i) => q.push([at, 'tile', 'wood', i * 2, 0]))
q.push([1.3, 'tile', 'marimba', 7, 0], [1.6, 'recognized'])

// 2 · a solo run: typed, found, the next couple.
q.push([S2 + 0.2, 'music', 'pulse'], [S2 + 0.2, 'stage', 0], [3.0, 'category', 'pays', 0, 0])
const toi = RACE.Toi
keys('Zambie', 3.5, 0.17); q.push([4.6, 'found', TIERS[toi[0].tier], 0])
q.push([5.6, 'category', 'plantes', 1, 0]); keys('Ronce', 5.95, 0.17); q.push([7.0, 'found', TIERS[toi[1].tier], 1])
q.push([7.6, 'category', 'couleurs', 2, 0]); keys('Fuchsia', 7.95, 0.14); q.push([9.0, 'found', TIERS[toi[2].tier], 2])

// 3 · the powers, each with its own signature.
q.push([S3 + 0.35, 'category', 'pays', 3, 0])
q.push([10.15, 'click'], [10.45, 'power', 'divination'])
q.push([11.4, 'click']); keys('Chut', 11.75, 0.12); q.push([12.25, 'power', 'hush'], [12.25, 'hushed', true])
keys('Espagne', 12.7, 0.1); q.push([13.45, 'hushed', false], [13.45, 'unhush'], [13.45, 'found', TIERS[toi[3].tier], 3])
q.push([13.75, 'click'], [13.95, 'category', 'prenoms', 4, 0], [14.35, 'power', 'magic']); keys('Hugo', 14.55, 0.11); q.push([15.05, 'found', 0, 4])
q.push([15.35, 'click'], [15.4, 'category', 'couleurs', 5, 0]); keys('Joker', 15.6, 0.1); q.push([16.15, 'power', 'joker'], [16.55, 'found', 0, 5])
q.push([16.95, 'music', null])

// 4 · the table: the tree, the four phones one by one, the same Z.
q.push([S4 + 0.1, 'music', 'menu'], [S4 + 0.25, 'tile', 'wood', 0, 0])
;[0, 1, 2].forEach((i) => q.push([S4 + 0.45 + i * 0.09, 'tile', 'glass', 4 + i, 0]))
q.push([S4 + 0.75, 'plus'])
;['circle', 'arch', 'triangle', 'square'].forEach((shape, k) => q.push([S4 + 0.75 + k * 0.33 + 0.3, 'tile', timbre(shape), k + 1, 0]))
q.push([S4 + 2.25, 'recognized'])

// 5 · same second on four screens.
const G5 = (g) => S5 + 0.45 + (g - 3) * 0.27
q.push([S5, 'music', 'pulse'], [S5, 'stage', 0])
for (const id of ['M', 'T', 'L', 'Toi']) {
  RACE[id].forEach((e, i) => {
    if (e.at > 19) return
    const t = G5(e.at)
    if (e.pass) return q.push([t, 'skipped'])
    ;[0.36, 0.26, 0.16].forEach((d) => q.push([t - d, 'key']))
    q.push([t, 'found', TIERS[e.tier], i])
  })
}

// 6 · the race: a clock that speeds up, one note per word.
const T0 = S6 + 0.5, T1 = S6 + 4.9
const T6 = (g) => T0 + (g / 60) * (T1 - T0)
q.push([S6, 'stage', 1], [T0 + 2.6, 'stage', 2])
for (let t = T0, n = 10, gap = 0.45; t < T1 - 0.05; t += gap, gap *= 0.94) q.push([t, 'tick', Math.max(3, n--)])
for (const id of ['M', 'Toi', 'L', 'T']) {
  let step = 0
  for (const e of RACE[id]) {
    if (e.pass) { step = 0; continue }
    q.push([T6(e.at), 'found', TIERS[e.tier], step++])
  }
}
q.push([T1, 'music', null], [T1 + 0.05, 'timeUp'])

// 7 · the winner: the drum roll under the podium, then Mamie.
q.push([S7 + 0.1, 'suspense', 1.35])
;[[S7 + 0.5, 0], [S7 + 0.8, 1], [S7 + 1.1, 2]].forEach(([at, i]) => q.push([at, 'unveil', i]))
q.push([S7 + 1.5, 'crowned', true], [S7 + 1.85, 'plus'], [S7 + 2.3, 'music', 'menu'])

// 8 · the logo and its garland.
;['wood', 'glass', 'marimba', 'marimba', 'marimba'].forEach((tb, i) => q.push([S8 + 0.15 + i * 0.06, 'tile', tb, i + 2, 0]))
q.push([S8 + 0.3, 'levelUp'], [S8 + 1.05, 'click'], [S8 + 1.25, 'pop'])
for (let i = 0; i < 13; i++) q.push([S8 + 1.3 + i * 0.04, 'tile', i % 2 ? 'glass' : 'marimba', i, 0])
q.push([END - 0.5, 'music', null], [END - 0.5, 'drawer', true])

execSync("npx --prefix .. esbuild sfx.ts --bundle --format=iife --define:import.meta.env='{}' --outfile=.sfx.js --log-level=error")
writeFileSync('.sfx.html', '<!doctype html><script src=".sfx.js"></script>')
const chrome = process.env.CHROME ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : execSync('npx --prefix .. hyperframes browser path').toString().trim().split('\n').pop())
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
for (const [file, music] of [['sfx.wav', 1], ['sfx-nomusic.wav', 0]]) {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log('pageerror:', e.message))
  await page.goto(`file://${process.cwd()}/.sfx.html`)
  writeFileSync(`../assets/${file}`, Buffer.from(await page.evaluate((score, level) => window.renderPromo(score, level), q, music), 'base64'))
  await page.close()
  console.log(`${q.length} cues -> assets/${file}`)
}
await browser.close()
