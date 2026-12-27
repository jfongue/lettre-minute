/** Categories of titles: as in any Petit Bac, « Le Roi lion » answers on R, its article not counting. */
const TITLED: ReadonlySet<string> = new Set(['films'])

/**
 * What a title may open on without being filed there, per language. The
 * article of another language stays part of the name: « The Crown » answers on
 * T outside English.
 */
const ARTICLES: Readonly<Record<string, RegExp>> = {
  fr: /^(?:(?:le|la|les)\s+|l['’\s]\s*)/i,
  en: /^(?:the|an?)\s+/i,
  es: /^(?:el|la|los|las)\s+/i,
  de: /^(?:der|die|das)\s+/i,
  it: /^(?:(?:il|lo|la|i|gli|le)\s+|l['’\s]\s*)/i,
  nl: /^(?:de|het|['’]t)\s+/i,
  pt: /^(?:o|a|os|as)\s+/i,
}

export const isTitled = (categoryId: string): boolean => TITLED.has(categoryId)

/**
 * The title without its article: '' when nothing follows it yet, null when it
 * opens on none — or when the category holds words, where « la » is a mistake.
 */
export function withoutArticle(lang: string | undefined, categoryId: string, raw: string): string | null {
  const article = lang !== undefined && isTitled(categoryId) ? ARTICLES[lang] : undefined
  // The space added lets « Le » alone read as an article still waiting for its title.
  const typed = `${raw.trim()} `
  return article?.test(typed) ? typed.replace(article, '').trim() : null
}
