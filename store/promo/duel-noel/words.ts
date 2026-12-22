// The duel the promo shows, checked against the shipped French dictionaries:
// every word must be accepted in its category, its tier and points come from
// the game's own scale (a duel deals four categories, plays the solo scale,
// with no usage wear). Writes assets/race.js. npm run words
import { readFileSync, writeFileSync } from 'node:fs'
import { buildWordPack, commonWord, findWord, type WordPack } from '../../../src/domain/words'
import { bonusWeight, pointsFor, pointsForApproximate, rarityScore, tierOf } from '../../../src/domain/rarity'

// The couples every player is dealt, in the same order.
const COUPLES: [string, string][] = [
  ['Z', 'pays'], ['R', 'plantes'], ['F', 'couleurs'], ['E', 'pays'], ['J', 'prenoms'], ['B', 'couleurs'], ['M', 'pays'],
  ['L', 'plantes'], ['K', 'prenoms'], ['N', 'couleurs'], ['C', 'pays'], ['S', 'plantes'], ['A', 'prenoms'], ['V', 'couleurs'],
]
// Each player's answers, couple after couple: [second of the run, word or null for a pass].
const PLAYERS: Record<string, [number, string | null][]> = {
  M: [[4, 'Zimbabwe'], [8, 'Renoncule'], [12, 'Fauve'], [17, 'Érythrée'], [22, 'Jules'], [27, 'Beige'], [33, 'Mali'], [39, 'Lilas'], [43, 'Kenza'], [47, 'Noisette'], [51, 'Chili'], [54, 'Sapin'], [57, 'Anne']],
  Toi: [[9, 'Zambie'], [13, 'Ronce'], [18, 'Fuchsia'], [21, 'Espagne'], [23, 'Julie'], [24, 'Brique'], [28, 'Malawi'], [33, null], [37, 'Karim'], [44, 'Noir'], [48, 'Cuba'], [53, 'Sauge'], [58, 'Arthur']],
  L: [[6, 'Zambie'], [11, 'Romarin'], [15, 'Framboise'], [21, 'Estonie'], [26, 'Jeanne'], [30, 'Bordeaux'], [35, 'Maroc'], [41, 'Lavande'], [46, 'Kevin'], [51, 'Noir'], [57, 'Canada']],
  T: [[10, null], [15, 'Rose'], [22, 'Fuchsia'], [29, 'Équateur'], [36, 'Jean'], [44, 'Bleu'], [52, 'Mexique']],
  P: [[8, 'Zimbabwe'], [16, 'Rose'], [25, 'Fuchsia'], [33, 'Espagne'], [41, 'Jean'], [50, 'Bleu'], [58, 'Maroc']],
  J: [[6, 'Zambie'], [12, 'Radis'], [19, 'Framboise'], [24, null], [28, 'Jules'], [34, 'Beige'], [40, 'Mexique'], [47, 'Lavande'], [55, 'Kevin']],
  S: [[7, 'Zimbabwe'], [14, 'Romarin'], [22, 'Framboise'], [30, 'Espagne'], [37, 'Julie'], [45, 'Bordeaux'], [53, 'Maroc']],
  A: [[9, 'Zambie'], [18, 'Rose'], [27, 'Fuchsia'], [36, 'Estonie'], [45, 'Jean'], [56, 'Beige']],
}

const packs = new Map<string, WordPack>()
const pack = (id: string) => {
  if (!packs.has(id)) packs.set(id, buildWordPack(id, JSON.parse(readFileSync(`../../../src/data/words/fr/${id}.json`, 'utf8'))))
  return packs.get(id)!
}
const weight = bonusWeight(4)
const initial = (word: string) => word.normalize('NFD')[0].toUpperCase()
const race: Record<string, unknown[]> = {}
let failed = false
for (const [player, answers] of Object.entries(PLAYERS)) {
  let combo = 0
  let score = 0
  race[player] = answers.map(([at, word], couple) => {
    const [letter, category] = COUPLES[couple]
    if (word === null) {
      combo = 0
      return { at, couple, letter, category, pass: true, score }
    }
    const match = findWord(pack(category), word, 0)
    if (!match || initial(match.entry.display) !== letter) {
      console.error(`refused: ${word} (${letter} · ${category})`)
      failed = true
      return null
    }
    const points = pointsFor(match.entry, undefined, combo, 1, weight)
    combo++
    score += points
    return { at, couple, letter, category, word, tier: tierOf(rarityScore(match.entry)), points, score }
  })
  if (failed) continue
  console.log(player.padEnd(4), String(score).padStart(4), (race[player] as { word?: string; tier?: string; points?: number }[]).map((e) => (e.word ? `${e.word}:${e.points}${e.tier === 'courant' ? '' : '*'.repeat(['peu commun', 'rare', 'très rare'].indexOf(e.tier!) + 1)}` : 'passe')).join(' '))
}
// The solo run before the duel: three words that climb, then two hard
// couples. Magie frees the O, so Belgique answers it; Tricherie writes the
// best-known word of the W, at the flat rate of a word handed over.
// Fuchsia is shown RARE on purpose (it is peu commun): the owner's call.
const SOLO: [string, string, string | null, string][] = [
  ['A', 'pays', 'Allemagne', 'word'], ['R', 'plantes', 'Radis', 'word'], ['F', 'couleurs', 'Fuchsia', 'word'],
  ['O', 'pays', 'Belgique', 'magic'], ['W', 'animaux', null, 'joker'],
]
const solo: unknown[] = []
{
  let score = 0
  SOLO.forEach(([letter, category, word, how], combo) => {
    if (how === 'joker') {
      const given = commonWord(pack(category), letter, [])
      if (!given) { console.error(`no joker word on ${letter} · ${category}`); failed = true; return }
      const points = pointsForApproximate(combo, weight)
      score += points
      return solo.push({ letter, category, word: given, how, points, score })
    }
    const match = findWord(pack(category), word!, 0)
    if (!match || (how === 'word' && initial(match.entry.display) !== letter)) { console.error(`refused: ${word} (${letter} · ${category})`); failed = true; return }
    const points = pointsFor(match.entry, undefined, combo, 1, weight)
    score += points
    solo.push({ letter, category, word: match.entry.display, how, tier: tierOf(rarityScore(match.entry)), points, score })
  })
  console.log('solo', JSON.stringify(solo))
}
if (failed) process.exit(1)
writeFileSync('assets/race.js', `// Written by words.ts: do not edit.\nwindow.RACE = ${JSON.stringify(race)}\nwindow.SOLO = ${JSON.stringify(solo)}\n`)
