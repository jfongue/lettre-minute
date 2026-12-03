import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SOON } from '../domain/catalogue'
import { THIN_PROMPT_WORDS } from '../domain/run'
import { compactWord, initialOf, normalizeWord } from '../domain/text'
import { buildWordPack, findWord, knownByLetter, type WordRow } from '../domain/words'

/**
 * The categories prepared but not shipped (`DRAFT_SOURCES`, `SOON`): their
 * dictionaries wait under src/data/drafts, which the game never loads. Before
 * one moves to src/data/words, it must hold the answers a table would shout
 * in each of the seven languages, and enough known letters to be drawn.
 */
const DIR = join(import.meta.dirname, 'drafts')
const LANGS = ['de', 'en', 'es', 'fr', 'it', 'nl', 'pt']
const DRAFTS = SOON.map((category) => category.id)

const rowsOf = new Map<string, readonly WordRow[]>()
const packOf = new Map<string, ReturnType<typeof buildWordPack>>()
for (const lang of existsSync(DIR) ? readdirSync(DIR) : []) {
  for (const file of readdirSync(join(DIR, lang))) {
    if (!file.endsWith('.json')) continue
    const name = `${lang}/${file.replace('.json', '')}`
    const rows = JSON.parse(readFileSync(join(DIR, lang, file), 'utf8')) as WordRow[]
    rowsOf.set(name, rows)
    packOf.set(name, buildWordPack(name, rows))
  }
}

/**
 * Drafts no letter of which holds THIN_PROMPT_WORDS known words yet: not
 * ready to ship as they stand — a run would deal the same few pairs —, and
 * held below the bar here so that the day an import lifts one, this list has
 * to shrink with it.
 */
const THIN_YET: string[] = []

/** The first answers a table would shout, per language. */
const OBVIOUS: Record<string, Record<string, readonly string[]>> = {
  fr: {
    geographie: [
      'Seine', 'Loire', 'Rhône', 'Rhin', 'Garonne', 'Danube', 'Nil', 'Amazone', 'Tamise', 'Mississippi', 'Méditerranée',
      'mer du Nord', 'mer Noire', 'Atlantique', 'Pacifique', 'Everest', 'mont Blanc', 'Kilimandjaro', 'Alpes', 'Pyrénées',
      'Himalaya', 'Andes', 'Vosges', 'Cervin', 'Vésuve', 'Etna',
    ],
  },
  en: {
    geographie: [
      'Thames', 'Rhine', 'Danube', 'Nile', 'Amazon', 'Mississippi', 'Seine', 'Mediterranean', 'North Sea', 'Black Sea',
      'Atlantic', 'Pacific', 'Everest', 'Mont Blanc', 'Kilimanjaro', 'Alps', 'Pyrenees', 'Himalayas', 'Andes', 'Matterhorn',
      'Vesuvius', 'Etna',
    ],
  },
  de: {
    geographie: [
      'Rhein', 'Donau', 'Elbe', 'Main', 'Mosel', 'Nil', 'Amazonas', 'Themse', 'Seine', 'Mittelmeer', 'Nordsee', 'Ostsee',
      'Schwarzes Meer', 'Atlantik', 'Pazifik', 'Zugspitze', 'Everest', 'Montblanc', 'Kilimandscharo', 'Alpen', 'Pyrenäen',
      'Himalaya', 'Anden', 'Matterhorn', 'Vesuv', 'Ätna',
    ],
  },
  es: {
    geographie: [
      'Ebro', 'Tajo', 'Duero', 'Guadalquivir', 'Danubio', 'Nilo', 'Amazonas', 'Támesis', 'Rin', 'Mediterráneo',
      'mar del Norte', 'mar Negro', 'Atlántico', 'Pacífico', 'Everest', 'Mont Blanc', 'Kilimanjaro', 'Alpes', 'Pirineos',
      'Himalaya', 'Andes', 'Teide', 'Vesubio', 'Etna',
    ],
  },
  it: {
    geographie: [
      'Po', 'Tevere', 'Arno', 'Adige', 'Danubio', 'Nilo', 'Rio delle Amazzoni', 'Tamigi', 'Reno', 'Mediterraneo',
      'mare del Nord', 'mar Nero', 'Atlantico', 'Pacifico', 'Adriatico', 'Everest', 'Monte Bianco', 'Kilimangiaro', 'Alpi',
      'Pirenei', 'Himalaya', 'Ande', 'Appennini', 'Cervino', 'Vesuvio', 'Etna',
    ],
  },
  nl: {
    geographie: [
      'Rijn', 'Maas', 'Schelde', 'Donau', 'Nijl', 'Amazone', 'Theems', 'Seine', 'Middellandse Zee', 'Noordzee', 'Zwarte Zee',
      'Atlantische Oceaan', 'Grote Oceaan', 'Mount Everest', 'Mont Blanc', 'Kilimanjaro', 'Alpen', 'Pyreneeën', 'Himalaya',
      'Andes', 'Matterhorn', 'Vesuvius', 'Etna',
    ],
  },
  pt: {
    geographie: [
      'Tejo', 'Douro', 'Amazonas', 'São Francisco', 'Danúbio', 'Nilo', 'Tâmisa', 'Reno', 'Mediterrâneo', 'mar do Norte',
      'mar Negro', 'Atlântico', 'Pacífico', 'Everest', 'Monte Branco', 'Kilimanjaro', 'Alpes', 'Pirenéus', 'Himalaia',
      'Andes', 'Vesúvio', 'Etna',
    ],
  },
}

/** A slip anyone makes at speed: no accents, no capital, no hyphen. */
const hurried = (word: string) =>
  word
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-’']/g, ' ')

describe('draft dictionaries', () => {
  it('prepares each announced category in every language, and nothing else', () => {
    for (const lang of LANGS) {
      // With nothing announced, git keeps no empty folder: a missing one holds no draft.
      const folder = join(DIR, lang)
      const ids = (existsSync(folder) ? readdirSync(folder) : [])
        .filter((file) => file.endsWith('.json'))
        .map((file) => file.replace('.json', ''))
      expect(ids.sort(), lang).toEqual([...DRAFTS].sort())
    }
  })

  for (const [name, rows] of rowsOf) {
    describe(name, () => {
      it('holds well-formed rows, one per word, sorted as the import writes them', () => {
        const keys = rows.map(([display]) => normalizeWord(display))
        expect(new Set(keys).size).toBe(keys.length)
        expect([...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))).toEqual(keys)

        const bad: string[] = []
        for (const row of rows) {
          const [display, sitelinks, frequency, canonical, views] = row
          const wrong = (why: string) => bad.push(`${display}: ${why}`)
          if (row.length < 3 || row.length > 5) wrong('width')
          if (display !== display.trim() || /\s{2}/.test(display)) wrong('spacing')
          if (!/^\p{L}[\p{L}'’ -]*$/u.test(display)) wrong('characters')
          if (initialOf(display) === '' || compactWord(display).length < 2) wrong('too short')
          if (!Number.isInteger(sitelinks) || sitelinks < 0) wrong('sitelinks')
          if (!Number.isFinite(frequency) || frequency < 0) wrong('frequency')
          if (views !== undefined && (!Number.isInteger(views) || views < 0)) wrong('views')
          if (views !== undefined && canonical !== '') wrong('form with views')
        }
        expect(bad).toEqual([])
      })

      it('finds every word under its own key', () => {
        const pack = packOf.get(name)!
        const clashes: string[] = []
        for (const [display, , , canonical] of rows) {
          const key = canonical || normalizeWord(display)
          const found = findWord(pack, display, 0)?.entry
          if (found?.key !== key && found?.key !== normalizeWord(display)) clashes.push(`${display} → ${found?.display}`)
        }
        expect(clashes).toEqual([])
      })

      it('has known words on enough letters to be drawn', () => {
        const known = knownByLetter(packOf.get(name)!)
        expect(known.size, name).toBeGreaterThanOrEqual(12)
        const best = Math.max(...known.values())
        if (THIN_YET.includes(name)) expect(best, name).toBeLessThan(THIN_PROMPT_WORDS)
        else expect(best, name).toBeGreaterThanOrEqual(THIN_PROMPT_WORDS)
      })
    })
  }

  for (const [lang, categories] of Object.entries(OBVIOUS)) {
    for (const [id, words] of Object.entries(categories)) {
      it(`${lang}/${id} knows ${words.length} obvious answers`, () => {
        const pack = packOf.get(`${lang}/${id}`)!
        const missing = words.filter((word) => findWord(pack, word, 0) === null)
        expect(missing).toEqual([])
        const lost = words.filter((word) => findWord(pack, hurried(word), 0) === null)
        expect(lost).toEqual([])
      })
    }
  }
})
