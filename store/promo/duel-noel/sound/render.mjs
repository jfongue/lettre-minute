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

const S2 = 2.6, S3 = 10.6, S4 = 20.2, S5 = 23.0, S6 = 30.0, S7 = 36.6, S8 = 39.4, END = 42.2
const SOLO = window.SOLO
const keys = (word, from, step) => [...word].forEach((_, i) => q.push([from + i * step, 'key']))

// Transitions: each wipe is a breath of air that lands.
for (const at of [S2, S4, S5, S6, S7, S8]) q.push([at - 0.2, 'drawer', true])

// 1 · the hook: three lines, then the letter in its shape.
q.push([0, 'music', 'menu'])
;[0.3, 0.6, 0.9].forEach((at, i) => q.push([at, 'tile', 'wood', i * 2, 0]))
q.push([1.3, 'tile', 'marimba', 7, 0], [1.6, 'recognized'])

// 2 · a solo run: three words that climb.
q.push([S2 + 0.2, 'music', 'pulse'], [S2 + 0.2, 'stage', 0], [3.0, 'category', 'pays', 0, 0])
keys(SOLO[0].word, 3.5, 0.14); q.push([5.0, 'found', 0, 0])
q.push([5.9, 'category', 'plantes', 1, 0]); keys(SOLO[1].word, 6.25, 0.17); q.push([7.3, 'found', 1, 1])
q.push([8.1, 'category', 'couleurs', 2, 0]); keys(SOLO[2].word, 8.45, 0.15); q.push([9.6, 'found', 2, 2])

// 3 · Magie on the O, Tricherie on the W.
q.push([S3 + 0.3, 'category', 'pays', 3, 0])
;[11.35, 11.6].forEach((at) => q.push([at, 'key']))
;[12.05, 12.2].forEach((at) => q.push([at, 'key', true]))
q.push([12.7, 'power', 'magic'], [13.5, 'click'])
keys(SOLO[3].word, 14.0, 0.13); q.push([15.1, 'found', 1, 3], [15.6, 'skipped'])
q.push([16.1, 'category', 'animaux', 4, 0])
;[16.65, 16.9].forEach((at) => q.push([at, 'key']))
;[17.35].forEach((at) => q.push([at, 'key', true]))
keys('Joker', 17.4, 0.14); q.push([18.2, 'power', 'joker'], [18.6, 'pop'], [19.0, 'found', 0, 4], [19.5, 'skipped'])
q.push([19.95, 'music', null])

// 4 · the table: the tree, the four phones one by one, the same Z.
q.push([S4 + 0.1, 'music', 'menu'], [S4 + 0.25, 'tile', 'wood', 0, 0])
;[0, 1, 2].forEach((i) => q.push([S4 + 0.45 + i * 0.09, 'tile', 'glass', 4 + i, 0]))
q.push([S4 + 0.75, 'plus'])
;['circle', 'arch', 'triangle', 'square'].forEach((shape, k) => q.push([S4 + 0.75 + k * 0.33 + 0.3, 'tile', timbre(shape), k + 1, 0]))
q.push([S4 + 2.25, 'recognized'])

// 5 · same second on four screens: one note per word, no typing noise.
const G5 = (g) => S5 + 0.6 + (g - 3) * 0.38
q.push([S5, 'music', 'pulse'], [S5, 'stage', 0])
for (const id of ['M', 'T', 'L', 'Toi']) {
  RACE[id].forEach((e, i) => {
    if (e.at > 19) return
    const t = G5(e.at)
    if (e.pass) return q.push([t, 'skipped'])
    q.push([t, 'found', TIERS[e.tier], i])
  })
}

// 6 · the race: a clock that speeds up, the leaders' words only.
const T0 = S6 + 0.5, T1 = S6 + 6.1
const T6 = (g) => T0 + (g / 60) * (T1 - T0)
q.push([S6, 'stage', 1], [T0 + 3.4, 'stage', 2])
for (let t = T0, n = 10, gap = 0.6; t < T1 - 0.05; t += gap, gap *= 0.93) q.push([t, 'tick', Math.max(3, n--)])
for (const id of ['M', 'Toi']) {
  let step = 0
  for (const e of RACE[id]) {
    if (e.pass) { step = 0; continue }
    q.push([T6(e.at), 'found', TIERS[e.tier], step++])
  }
}
q.push([T1, 'music', null], [T1 + 0.05, 'timeUp'])

// 7 · the winner: the drum roll under the podium, then Mamie.
q.push([S7 + 0.1, 'suspense', 1.5])
;[[S7 + 0.5, 0], [S7 + 0.85, 1], [S7 + 1.2, 2]].forEach(([at, i]) => q.push([at, 'unveil', i]))
q.push([S7 + 1.65, 'crowned', true], [S7 + 2.0, 'plus'], [S7 + 2.5, 'music', 'menu'])

// 8 · the logo and its garland.
;['wood', 'glass', 'marimba', 'marimba', 'marimba'].forEach((tb, i) => q.push([S8 + 0.15 + i * 0.06, 'tile', tb, i + 2, 0]))
q.push([S8 + 0.3, 'levelUp'], [S8 + 1.05, 'click'])
for (let i = 0; i < 13; i += 2) q.push([S8 + 1.3 + i * 0.04, 'tile', 'marimba', i, 0])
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
