import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SOON } from '../domain/catalogue'
import { THIN_PROMPT_WORDS } from '../domain/run'
import { compactWord, initialOf, normalizeWord } from '../domain/text'
import { isTitled, withoutArticle } from '../domain/titles'
import { buildWordPack, findWord, knownByLetter, type WordRow } from '../domain/words'

/**
 * The categories prepared but not shipped (`SOON`, built from
 * scripts/common-words or `DRAFT_SOURCES`): their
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
    plats: ['pizza', 'bière', 'pâtes', 'crêpes', 'frites', 'gâteau', 'café', 'eau', 'soupe', 'hamburger'],
    musique: ['guitare', 'piano', 'rock', 'rap', 'valse', 'jazz', 'tambour', 'violon', 'flûte', 'tango'],
    langues: ['français', 'anglaise', 'espagnol', 'chinois', 'italienne', 'belge', 'russe', 'latin', 'arabe', 'marocain'],
    films: ['Titanic', 'Roi lion', 'Friends', 'Intouchables', 'Harry Potter', 'Star Wars', 'Simpson', 'Reine des neiges', 'Kaamelott', 'Moi, moche et méchant', 'E.T.', 'OSS 117', '101 Dalmatiens'],
  },
  en: {
    plats: ['pizza', 'beer', 'pasta', 'pancakes', 'fries', 'cake', 'coffee', 'water', 'soup', 'burger'],
    musique: ['guitar', 'piano', 'rock', 'rap', 'waltz', 'jazz', 'drums', 'violin', 'flute', 'tango'],
    langues: ['French', 'English', 'Spanish', 'Chinese', 'Italian', 'Belgian', 'Russian', 'Latin', 'Arabic', 'German'],
    films: ['Titanic', 'Lion King', 'Friends', 'Jaws', 'Harry Potter', 'Star Wars', 'Simpsons', 'Frozen', 'Crown', 'Spider-Man'],
  },
  es: {
    plats: ['pizza', 'cerveza', 'paella', 'tortilla', 'tacos', 'tarta', 'café', 'agua', 'sopa', 'hamburguesa'],
    musique: ['guitarra', 'piano', 'rock', 'rap', 'vals', 'jazz', 'tambor', 'violín', 'flauta', 'tango'],
    langues: ['francés', 'inglesa', 'español', 'chino', 'italiana', 'belga', 'ruso', 'latín', 'árabe', 'mexicano'],
    films: ['Titanic', 'Rey León', 'Friends', 'Tiburón', 'Harry Potter', 'Star Wars', 'Simpson', 'Casa de papel', 'Campeones', 'Spiderman'],
  },
  de: {
    plats: ['Pizza', 'Bier', 'Nudeln', 'Pfannkuchen', 'Pommes', 'Kuchen', 'Kaffee', 'Wasser', 'Suppe', 'Schnitzel'],
    musique: ['Gitarre', 'Klavier', 'Rock', 'Rap', 'Walzer', 'Jazz', 'Trommel', 'Geige', 'Flöte', 'Tango'],
    langues: ['Französisch', 'Englisch', 'Spanier', 'Chinese', 'Italiener', 'Belgier', 'Russe', 'Latein', 'Arabisch', 'Deutsch'],
    films: ['Titanic', 'König der Löwen', 'Friends', 'Tatort', 'Harry Potter', 'Star Wars', 'Simpsons', 'Eiskönigin', 'Dark', 'Spiderman'],
  },
  it: {
    plats: ['pizza', 'birra', 'pasta', 'lasagne', 'patatine', 'torta', 'caffè', 'acqua', 'zuppa', 'gelato'],
    musique: ['chitarra', 'pianoforte', 'rock', 'rap', 'valzer', 'jazz', 'tamburo', 'violino', 'flauto', 'tango'],
    langues: ['francese', 'inglese', 'spagnola', 'cinese', 'italiano', 'belga', 'russo', 'latino', 'arabo', 'tedesco'],
    films: ['Titanic', 'Re Leone', 'Friends', 'Squalo', 'Harry Potter', 'Star Wars', 'Simpson', 'Gomorra', 'Fantozzi', 'Casa di carta'],
  },
  nl: {
    plats: ['pizza', 'bier', 'pasta', 'pannenkoek', 'friet', 'taart', 'koffie', 'water', 'soep', 'stroopwafel'],
    musique: ['gitaar', 'piano', 'rock', 'rap', 'wals', 'jazz', 'trommel', 'viool', 'fluit', 'tango'],
    langues: ['Frans', 'Engels', 'Spanjaard', 'Chinees', 'Italiaan', 'Belg', 'Rus', 'Latijn', 'Arabisch', 'Nederlands'],
    films: ['Titanic', 'Lion King', 'Friends', 'Jaws', 'Harry Potter', 'Star Wars', 'Simpsons', 'Flodder', 'Zwartboek', 'Spiderman'],
  },
  pt: {
    plats: ['pizza', 'cerveja', 'feijoada', 'panqueca', 'coxinha', 'bolo', 'café', 'água', 'sopa', 'hambúrguer'],
    musique: ['guitarra', 'piano', 'rock', 'rap', 'valsa', 'jazz', 'tambor', 'violino', 'flauta', 'samba'],
    langues: ['francês', 'inglesa', 'espanhol', 'chinês', 'italiana', 'belga', 'russo', 'latim', 'árabe', 'brasileiro'],
    films: ['Titanic', 'Rei Leão', 'Friends', 'Tubarão', 'Harry Potter', 'Star Wars', 'Simpsons', 'Tropa de Elite', 'Chaves', 'Homem-Aranha'],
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
        const titled = isTitled(name.split('/')[1]!)
        for (const row of rows) {
          const [display, sitelinks, frequency, canonical, views] = row
          const wrong = (why: string) => bad.push(`${display}: ${why}`)
          if (row.length < 3 || row.length > 5) wrong('width')
          if (display !== display.trim() || /\s{2}/.test(display)) wrong('spacing')
          // A title may hold a number, « OSS 117 »; a word never does.
          if (!(titled ? /^[\p{L}\d][\p{L}\d'’ -]*$/u : /^\p{L}[\p{L}'’ -]*$/u).test(display)) wrong('characters')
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

  it('files a title under its first word, its own language’s article left out', () => {
    // « La La Land » : what reads like an article is the title's own word.
    const OWN = ['La La Land', 'Lo chiamavano Trinità']
    const filed = LANGS.flatMap((lang) =>
      rowsOf.get(`${lang}/films`)!
        .filter(([title, , , canonical]) => canonical === '' && !OWN.includes(title) && withoutArticle(lang, 'films', title) !== null)
        .map(([title]) => `${lang}/${title}`),
    )
    expect(filed).toEqual([])
  })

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
