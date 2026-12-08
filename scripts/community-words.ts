import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { acceptable } from './word-shape.ts'

/**
 * The words the moderators accepted, as the import last read them from
 * Supabase. Committed, so that a rebuild off the project — no CLI, not
 * linked, or a day it is down — still ships them rather than losing them.
 */
const SNAPSHOT = 'scripts/community-words.json'

/**
 * The other spellings the moderators accepted with a word (0146), as the same
 * import read them: forms of it, which the import adds as aliases.
 */
const ALIASES_SNAPSHOT = 'scripts/community-aliases.json'

/** lang → category → spellings, as the players proposed them. */
export type CommunityWords = Record<string, Record<string, string[]>>

/** lang → category → other spelling → the word it spells. */
export type CommunityAliases = Record<string, Record<string, Record<string, string>>>

function readSnapshot(): CommunityWords {
  return existsSync(SNAPSHOT) ? (JSON.parse(readFileSync(SNAPSHOT, 'utf8')) as CommunityWords) : {}
}

/** The accepted spellings, as the last import kept them. */
export function readCommunityAliases(): CommunityAliases {
  return existsSync(ALIASES_SNAPSHOT) ? (JSON.parse(readFileSync(ALIASES_SNAPSHOT, 'utf8')) as CommunityAliases) : {}
}

interface CommunityRow {
  category_id: string
  display: string
  /** The word this row is another spelling of (0146); null for a word. */
  of: string | null
  /** That word's display; null when it left the dictionary. */
  label: string | null
}

function query(sql: string, stderr: 'ignore' | 'inherit'): CommunityRow[] {
  const output = execFileSync('supabase', ['db', 'query', '--linked', '-o', 'json', sql], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', stderr],
    timeout: 120_000,
  })
  // `supabase db query -o json` answers the rows as a bare array; the
  // destructuring read an empty one for as long as the wrapper was assumed,
  // so no accepted word ever reached the dictionaries.
  const parsed = JSON.parse(output) as CommunityRow[] | { rows: CommunityRow[] }
  return Array.isArray(parsed) ? parsed : parsed.rows
}

/**
 * Every community row of `dictionary_words`, each spelling with the word it
 * spells. A project without 0146 has no `of`: its rows are all words.
 */
export function communityRows(stderr: 'ignore' | 'inherit' = 'ignore'): CommunityRow[] {
  try {
    return query(
      `select d.category_id, d.display, d.of, w.display as label
         from public.dictionary_words d
         left join public.dictionary_words w on w.category_id = d.category_id and w.word = d.of
        where d.source = 'community'
        order by d.category_id, d.word`,
      'ignore',
    )
  } catch {
    return query(
      "select category_id, display, null as of, null as label from public.dictionary_words where source = 'community' order by category_id, word",
      stderr,
    )
  }
}

function split(categoryId: string): [string, string] {
  // cloud.ts prefixes every language but French, which keeps its bare names.
  const match = /^([a-z]{2}):(.*)$/.exec(categoryId)
  return match ? [match[1]!, match[2]!] : ['fr', categoryId]
}

/**
 * Refreshes the snapshots from `dictionary_words`, then answers with the
 * words. The table is only readable by a signed-in player; the linked
 * Supabase CLI reads it as the project's owner, so no service key has to be
 * copied by hand.
 */
export async function loadCommunityWords(): Promise<CommunityWords> {
  try {
    const rows = communityRows()
    const words: CommunityWords = {}
    const aliases: CommunityAliases = {}
    let kept = 0
    for (const row of rows) {
      // A word the dictionaries would never hold — « M » for a colour, « C&A »
      // for a brand, both vouched for by three moderators — is left out of the
      // snapshot: kept, it would make the shipped-words test fail for ever.
      if (!acceptable(row.display)) continue
      const [lang, categoryId] = split(row.category_id)
      if (row.of === null) {
        ;((words[lang] ??= {})[categoryId] ??= []).push(row.display.trim())
        kept++
      } else if (row.label !== null && acceptable(row.label)) {
        ;((aliases[lang] ??= {})[categoryId] ??= {})[row.display.trim()] = row.label.trim()
      }
    }
    writeFileSync(SNAPSHOT, `${JSON.stringify(words, null, 2)}\n`)
    writeFileSync(ALIASES_SNAPSHOT, `${JSON.stringify(aliases, null, 2)}\n`)
    console.log(`→ mots de la communauté : ${kept}/${rows.length}`)
    return words
  } catch (error) {
    console.warn(`! mots de la communauté : ${(error as Error).message.split('\n')[0]}, relus depuis ${SNAPSHOT}`)
    return readSnapshot()
  }
}
