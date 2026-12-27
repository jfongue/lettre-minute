/**
 * Builds the dictionaries of the categories written by hand, a draft's under
 * src/data/drafts and a played one's under src/data/words:
 * only the answers anyone would shout, the rare ones being left for the
 * players to propose. No dump sorts « everyday » from « exists somewhere »,
 * so the lists of scripts/common-words/<lang>.txt do, and this script adds
 * what the game needs to weigh a word: how often it is said (wordfreq) and
 * how much its article is read (the clickstream already in .cache).
 *
 *   npm run common:words              the seven languages, side by side
 *   npm run common:words -- --lang=de one of them
 *
 * A list holds one `# category` line, then its words split by commas; the
 * spellings after a slash (« chinois/chinoise ») are forms of the first. A
 * title is listed without its language's definite article (« Roi lion »), and
 * a foreign one that opens on an article answers with and without it
 * (« The Crown/Crown »).
 *
 * What the moderators settled since comes in on top (`applyReviews`), from the
 * snapshots `import:words` last committed.
 */
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'
import { categoryMeta } from '../src/domain/catalogue.ts'
import { compactWord, normalizeWord } from '../src/domain/text.ts'
import { isTitled } from '../src/domain/titles.ts'
import type { WordRow } from '../src/domain/words.ts'
import type { AmendedWords } from './amended-words.ts'
import type { BannedWords } from './banned-words.ts'
import type { CommunityAliases, CommunityWords } from './community-words.ts'
import { applyReviews } from './reviewed-words.ts'
import { loadFrequencies } from './wordfreq.ts'

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'nl', 'pt'] as const
const CLICKSTREAM_MONTH = '2026-11'
const DAYS = 30

/**
 * The fewest daily views the game holds a word for known at (`KNOWN_FAME`,
 * src/domain/words.ts; drafts.test.ts fails if that bar moves). Being on the
 * list already says a word is known: a homonym (« basse »), a nationality or a compound
 * has no article of its own, and would otherwise make its letter look empty.
 */
const LISTED_VIEWS = 21

/** What tells a film's or a series's article from its namesakes: « Titanic (film, 1997) », « Titanic (1997) ». */
const SCREEN = /_\((?:\d{4}|[^)]*(?:film|movie|pel[ií]cula|s[eé]rie|\btv\b|televis|télévis|fernseh|telenovela|franchise|saga|anime|sitcom)[^)]*)\)$/i
/** The definite article the list leaves out: « Roi lion » is read at « Le Roi lion ». */
const ARTICLE = /^(?:l['’]|(?:the|le|la|les|el|los|las|der|die|das|il|lo|i|gli|de|het|o|a|os|as)_)/i

/**
 * Compact title → its daily views, the most read of the articles that may be
 * its own. A namesake can only lift a title everyone knows anyway; the
 * reverse would pay « Titanic » as a rare find.
 */
async function titleViews(lang: string, titles: readonly string[]): Promise<Map<string, number>> {
  const wanted = new Set(titles.map(compactWord))
  const keys = new Map<string, readonly string[]>()
  const keysOf = (article: string) => {
    let found = keys.get(article)
    if (!found) {
      const bare = article.replace(SCREEN, '')
      found = bare.includes('_(') ? [] : [bare, bare.replace(ARTICLE, '')].map(compactWord).filter((key) => wanted.has(key))
      keys.set(article, found)
    }
    return found
  }
  const views = new Map<string, number>()
  for (const [article, count] of await visitsWhere(lang, (article) => keysOf(article).length > 0)) {
    for (const key of keysOf(article)) views.set(key, Math.max(views.get(key) ?? 0, Math.round(count / DAYS)))
  }
  return views
}

/**
 * The regular plural, where a language has one; German, Italian and most Dutch
 * ones are written in the list, which then settles the word alone. Checked
 * against wordfreq before it is kept.
 */
function pluralOf(lang: string, word: string): string | null {
  if (lang === 'fr') return /(?:eau|eu)$/.test(word) ? `${word}x` : /[sxz]$/.test(word) ? null : `${word}s`
  if (lang === 'en') {
    if (/^[A-Z].*(?:ese|sh|ch|ss)$/.test(word)) return null
    return /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : /(?:s|x|z|ch|sh)$/.test(word) ? `${word}es` : `${word}s`
  }
  if (lang === 'es' || lang === 'pt') {
    // « francés », « jamón » lose their accent with the extra syllable.
    if (/[áéíóú][ns]$/.test(word)) return `${word.slice(0, -2)}${word.at(-2)!.normalize('NFD')[0]}${word.at(-1)}es`
    if (/ão$/.test(word)) return `${word.slice(0, -2)}ões`
    return /(?:[aeiouáéóúã])$/.test(word) ? `${word}s` : /[rzsníl]$/.test(word) ? `${word}es` : null
  }
  if (lang === 'nl') return `${word}s`
  return null
}

function readLists(lang: string): Map<string, string[][]> {
  const lists = new Map<string, string[][]>()
  let id = ''
  for (const line of readFileSync(`scripts/common-words/${lang}.txt`, 'utf8').split('\n')) {
    if (line.startsWith('# ')) id = line.slice(2).trim()
    else if (line.trim()) lists.set(id, line.split(',').map((entry) => entry.trim().split('/')))
  }
  return lists
}

const titleOf = (word: string) => word[0]!.toUpperCase() + word.slice(1)

/** Article → visits in the month, for the wanted titles only: the English file unzips to gigabytes. */
async function visitsWhere(lang: string, wanted: (article: string) => boolean): Promise<Map<string, number>> {
  const path = `.cache/clickstream-${lang}wiki-${CLICKSTREAM_MONTH}.tsv.gz`
  if (!existsSync(path)) throw new Error(`${path} manque : npm run import:words -- --lang=${lang} le télécharge`)
  const visits = new Map<string, number>()
  for await (const line of createInterface({ input: createReadStream(path).pipe(createGunzip()) })) {
    const [, article, , count] = line.split('\t')
    if (article && wanted(article)) visits.set(article, (visits.get(article) ?? 0) + Number(count))
  }
  return visits
}

const snapshot = <T>(name: string): T => JSON.parse(readFileSync(`scripts/${name}.json`, 'utf8')) as T

async function build(lang: string): Promise<void> {
  const accepted = snapshot<CommunityWords>('community-words')[lang] ?? {}
  const aliases = snapshot<CommunityAliases>('community-aliases')[lang] ?? {}
  const amended = snapshot<AmendedWords>('amended-words')[lang] ?? {}
  const banned = snapshot<BannedWords>('banned-words')[lang] ?? {}
  const lists = readLists(lang)
  const frequencies = await loadFrequencies(lang)
  const proposed = [...lists.keys()].flatMap((id) => accepted[id] ?? [])
  const titles = new Set([...[...lists.values()].flat().map(([word]) => word!), ...proposed].map((word) => titleOf(word).replaceAll(' ', '_')))
  const names = [...lists.keys()].filter(isTitled).flatMap((id) => [...(lists.get(id) ?? []).flat(), ...(accepted[id] ?? [])])
  const [visits, screened] = await Promise.all([visitsWhere(lang, (article) => titles.has(article)), titleViews(lang, names)])
  const frequencyOf = (word: string) => Math.round((frequencies.get(word.toLowerCase()) ?? 0) * 100) / 100

  const readOf = (word: string) => Math.round((visits.get(titleOf(word).replaceAll(' ', '_')) ?? 0) / DAYS)

  for (const [id, entries] of lists) {
    // A title has no plural (« Aliens » is another film), and how often « Lost »
    // or « Her » is said tells nothing of it.
    const named = isTitled(id)
    const rows = new Map<string, WordRow>()
    for (const forms of entries) {
      const word = forms[0]
      const key = normalizeWord(word!)
      if (rows.has(key)) throw new Error(`${lang}/${id} : « ${word} » est écrit deux fois`)
      const views = named ? Math.max(...forms.map((form) => screened.get(compactWord(form)) ?? 0)) : readOf(word!)
      rows.set(key, [word!, 0, named ? 0 : frequencyOf(word!), '', Math.max(views, LISTED_VIEWS)])
    }
    for (const forms of entries) {
      const base = normalizeWord(forms[0]!)
      const written = named || (forms.length > 1 && (lang === 'nl' || forms[0]!.endsWith('ão')))
      const plurals = (written ? [] : forms).map((form) => pluralOf(lang, form)).filter((plural) => plural !== null)
      for (const form of [...forms.slice(1), ...plurals.filter((plural) => !plural.includes(' ') && frequencyOf(plural) > 0)]) {
        const key = normalizeWord(form)
        if (!rows.has(key)) rows.set(key, [form, 0, named ? 0 : frequencyOf(form), base])
      }
    }
    applyReviews(rows, { accepted: accepted[id], aliases: aliases[id], amended: amended[id], banned: banned[id] }, (word) =>
      named ? (screened.get(compactWord(word)) ?? 0) : readOf(word),
    )
    const folder = `src/data/${categoryMeta(id) ? 'words' : 'drafts'}/${lang}`
    mkdirSync(folder, { recursive: true })
    const sorted = [...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => JSON.stringify(row))
    writeFileSync(`${folder}/${id}.json`, `[\n${sorted.join(',\n')}\n]\n`)
    console.log(`${lang}/${id} : ${entries.length} mots, ${rows.size - entries.length} formes`)
  }
}

const only = process.argv.find((arg) => arg.startsWith('--lang='))?.slice('--lang='.length)
if (only) await build(only)
else {
  const codes = await Promise.all(
    LANGS.map((lang) => new Promise<number>((done) => {
      const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', import.meta.filename, `--lang=${lang}`], { stdio: 'inherit' })
      child.on('close', (code) => done(code ?? 1))
    })),
  )
  process.exitCode = Math.max(...codes)
}
