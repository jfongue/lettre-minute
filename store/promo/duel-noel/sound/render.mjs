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

// Transitions: each wipe is a breath of air that lands.
for (const at of [1.5, 4.0, 8.0, 16.0, 19.0]) q.push([at - 0.2, 'drawer', true])

// 1 · the hook: the phones land on the cloth, the tree, the star, the same Z.
q.push([0, 'music', 'menu'], [0.22, 'tile', 'wood', 0, 0])
;['circle', 'arch', 'triangle', 'quarter', 'square', 'diamond', 'half', 'domes'].forEach((shape, k) => q.push([0.34 + k * 0.055 + 0.26, 'tile', timbre(shape), k + 1, 0]))
;[0, 1, 2].forEach((i) => q.push([0.97 + i * 0.06, 'tile', 'glass', 4 + i, 0]))
q.push([1.15, 'plus'], [1.25, 'recognized'])

// 2 · the vote: the tiles turn, the clock counts, the votes land, four win.
;['circle', 'circle', 'arch', 'arch', 'square', 'circle', 'quarter'].forEach((shape, i) => q.push([1.74 + i * 0.055, 'tile', timbre(shape), i, 0]))
q.push([1.92, 'click'])
for (let n = 9; n >= 1; n--) q.push([2.0 + (9 - n) * 0.165, 'tick', n])
for (let k = 0; k < 16; k++) q.push([2.08 + k * 0.075 + 0.26, 'key'])
q.push([3.5, 'skipped'])
;[0, 1, 2, 3].forEach((i) => q.push([3.58 + i * 0.07, 'found', 1, i * 2]))
q.push([3.9, 'music', null])

// 3 · 3, 2, 1, the game's own count, then the run's pulse.
;[4.08, 4.58, 5.08].forEach((at) => q.push([at, 'beat']))
q.push([5.5, 'go'], [5.5, 'music', 'pulse'], [5.5, 'stage', 0])

// 4 · same second: every word found on the eight screens, typed first.
const G4 = (g) => 5.85 + (g - 2) / 6.3
for (const id of Object.keys(RACE)) {
  RACE[id].forEach((e, i) => {
    if (e.at > 14.6) return
    const t = G4(e.at)
    if (e.pass) return q.push([t - 0.1, 'skipped'])
    if (id === 'M' || id === 'Toi') [0.32, 0.26, 0.2].forEach((d) => q.push([t - d, 'key']))
    q.push([t, 'found', TIERS[e.tier], i])
  })
}

// 5 · the race: a clock that speeds up, one note per word, the slots that swap.
const T0 = 8.3, T1 = 11.2
const T5 = (g) => T0 + (g / 55) * (T1 - T0)
q.push([8.0, 'stage', 1], [9.9, 'stage', 2])
for (let t = 8.3, n = 10, gap = 0.34; t < T1 - 0.05; t += gap, gap *= 0.93) q.push([t, 'tick', Math.max(4, n--)])
for (const id of ['M', 'Toi', 'L', 'T']) {
  let step = 0
  for (const e of RACE[id]) {
    if (e.at > 55) break
    if (e.pass) { step = 0; continue }
    q.push([T5(e.at), 'found', TIERS[e.tier], step++])
  }
}
q.push([T1, 'music', null], [T1 + 0.18, 'dead'])
;[3, 2, 1].forEach((n, i) => q.push([T1 + 0.3 + i * 0.25, 'tick', n]))
q.push([11.92, 'timeUp'])

// 6 · the recap: each answer replayed, the same word, the pass, the reactions.
q.push([12.1, 'music', 'menu'])
;[2, 2, 2].forEach((tier, i) => q.push([12.52 + i * 0.36, 'recap', tier, i]))
q.push([13.36, 'recognized'], [13.68, 'skipped'])
for (let k = 0; k < 7; k++) q.push([13.92 + k * 0.17 + 0.24, 'react'])

// 7 · the winner: the drum roll, the name, the podium, the star.
q.push([15.9, 'music', null], [16.05, 'suspense', 1.45], [17.5, 'crowned', true])
;[17.8, 17.95, 18.1].forEach((at, i) => q.push([at, 'unveil', i * 2]))
q.push([18.45, 'plus'], [18.6, 'music', 'menu'])

// 8 · the rematch for everyone, then the logo and its garland.
q.push([19.6, 'click'], [19.64, 'news'])
for (let i = 0; i < 8; i++) q.push([19.72 + i * 0.035, 'tile', 'glass', i, 0])
q.push([20.12, 'skipped'])
;['wood', 'glass', 'marimba', 'marimba', 'marimba'].forEach((tb, i) => q.push([20.38 + i * 0.05, 'tile', tb, i + 2, 0]))
q.push([20.45, 'levelUp'], [20.8, 'click'], [21.0, 'pop'])
for (let i = 0; i < 13; i++) q.push([21.12 + i * 0.035, 'tile', i % 2 ? 'glass' : 'marimba', i, 0])
q.push([21.55, 'music', null], [21.62, 'drawer', true])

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
