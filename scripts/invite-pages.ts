/**
 * The invitation page's copies, one per language but French, which invite.html
 * itself is: the same page, its Open Graph tags in the challenge's language.
 * A challenge's link names the copy (`challengeUrl`); the visitor still reads
 * the page in their own language (src/invite.ts).
 */
import { cardPath, escapeHtml, TEXTS } from '../worker/challenge-preview/src/preview.ts'

export const INVITE_LANGS = Object.keys(TEXTS).filter((lang) => lang !== 'fr')

export function invitePageIn(html: string, lang: string): string {
  const t = TEXTS[lang]!
  // A tag reworded in invite.html must fail the build, not leave French behind.
  const swap = (page: string, tag: RegExp, value: string) => {
    if (!tag.test(page)) throw new Error(`invite.html : ${tag} introuvable`)
    return page.replace(tag, (_, before: string, after: string) => before + escapeHtml(value) + after)
  }
  const og = (name: string) => new RegExp(`(<meta property="og:${name}" content=")[^"]*(")`)
  let page = swap(html, /(<html lang=")[^"]*(")/, lang)
  page = swap(page, /(<title>)[^<]*(<\/title>)/, t.appName)
  page = swap(page, og('site_name'), t.appName)
  page = swap(page, og('title'), t.inviteAlone(t.appName))
  page = swap(page, og('description'), t.description)
  return swap(page, /(<meta property="og:image" content="[^"]*\/)invite-card\.png(")/, cardPath(lang))
}
