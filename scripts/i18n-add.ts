/**
 * Adds one text to the seven languages at once. Seven `edit`s on files the
 * agent has not all read were a fifth of the failed edits on this repository,
 * and a key forgotten in one language breaks `tsc -b`.
 *
 *   npm run i18n:add -- home.newKey --fr='Jouer' --en='Play' --es=… --de=… --it=… --nl=… --pt=…
 *   npm run i18n:add -- weekly.intro.title …      (a path under weekly goes to weekly.<lang>.ts)
 *
 * The key goes last in the object its path names, which must exist. A value is
 * a string literal; one that starts with `=` is code, written as is:
 * --en='=(count: number) => `${count} words`'. A comment for fr.ts alone:
 * --doc='Ce que le joueur lit là.'
 */
import { readFileSync, writeFileSync } from 'node:fs'

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'nl', 'pt'] as const

const args = process.argv.slice(2)
const path = args.find((arg) => !arg.startsWith('--'))
const option = (name: string) => {
  const prefix = `--${name}=`
  return args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length)
}
if (!path || !path.includes('.')) {
  console.error('usage: npm run i18n:add -- <objet.clé> --fr=… --en=… --es=… --de=… --it=… --nl=… --pt=…')
  process.exit(1)
}
const missing = LANGS.filter((lang) => option(lang) === undefined)
if (missing.length > 0) {
  console.error(`Il manque : ${missing.map((lang) => `--${lang}`).join(' ')}`)
  process.exit(1)
}

const segments = path.split('.')
const key = segments.pop()!
const weekly = segments[0] === 'weekly'
if (weekly) segments.shift()

const literal = (value: string) => (value.startsWith('=') ? value.slice(1) : `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`)

/** The [open, close] line indexes of the object a path names, from the file's exported object. */
function locate(lines: string[], file: string): [number, number] {
  let open = lines.findIndex((line) => /^export const \w+(: \w+)? = \{\s*$/.test(line))
  let indent = ''
  const close = (from: number, at: string) => {
    const end = lines.findIndex((line, index) => index > from && new RegExp(`^${at}\\},?\\s*$`).test(line))
    if (end < 0) throw new Error(`${file} : fin d'objet introuvable après la ligne ${from + 1}`)
    return end
  }
  let end = close(open, indent)
  for (const segment of segments) {
    const inner = `${indent}  `
    const start = lines.findIndex((line, index) => index > open && index < end && line === `${inner}${segment}: {`)
    if (start < 0) throw new Error(`${file} : objet « ${segment} » introuvable (ligne exacte « ${inner}${segment}: { »)`)
    open = start
    indent = inner
    end = close(open, indent)
  }
  return [open, end]
}

function plan(lang: (typeof LANGS)[number]) {
  const file = weekly ? `src/i18n/weekly.${lang}.ts` : `src/i18n/${lang}.ts`
  const lines = readFileSync(file, 'utf8').split('\n')
  const [open, end] = locate(lines, file)
  const inner = `${lines[end].match(/^\s*/)![0]}  `
  if (lines.slice(open + 1, end).some((line) => line.startsWith(`${inner}${key}:`))) {
    throw new Error(`${file} : « ${path} » existe déjà`)
  }
  const last = end - 1
  if (!/[,{]\s*$/.test(lines[last])) lines[last] = `${lines[last]},`
  const doc = lang === 'fr' && option('doc') ? [`${inner}/** ${option('doc')} */`] : []
  lines.splice(end, 0, ...doc, `${inner}${key}: ${literal(option(lang)!)},`)
  return { file, text: lines.join('\n') }
}

let edits: { file: string; text: string }[]
try {
  edits = LANGS.map(plan)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}

// Every file is located before any is written: a path missing in one language
// leaves all seven untouched.
for (const { file, text } of edits) writeFileSync(file, text)
console.log(`${path} ajouté aux sept langues. Vérifier : npx tsc -b && npx vitest run src/i18n`)
