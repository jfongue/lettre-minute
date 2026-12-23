import { cardPath, inviteUrl, isCrawler, langOf, ogPage, routeOf, textOf, titleOf } from './preview'

export interface Env {
  /** The invitation page people are sent on to; its picture is the card every link shows. */
  INVITE_URL: string
}

// Everything a page says comes from its own address: cached a day at the edge.
const PAGE_SECONDS = 86400

function page(env: Env, url: URL, code: string): Response {
  const lang = langOf(url)
  const t = textOf(lang)
  const html = ogPage({
    title: titleOf(url),
    description: t.description,
    url: url.toString(),
    image: new URL(cardPath(lang), env.INVITE_URL).toString(),
    lang,
    appName: t.appName,
    invite: inviteUrl(env.INVITE_URL, code),
  })
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': `public, max-age=${PAGE_SECONDS}` },
  })
}

export default {
  fetch(request: Request, env: Env): Response {
    const url = new URL(request.url)
    const route = routeOf(url)
    if (!route) return Response.redirect(env.INVITE_URL.replace(/invite\.html$/, ''), 302)
    // A person goes straight on: the invitation page sends each device its own way.
    if (!isCrawler(request.headers.get('user-agent'))) return Response.redirect(inviteUrl(env.INVITE_URL, route.code), 302)
    return page(env, url, route.code)
  },
}
